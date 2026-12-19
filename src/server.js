#!/usr/bin/env node
'use strict';
/*
 * SYNTH.APPBUILDER — turn a Shopify (or any https) store URL into an installable,
 * signed Android APK. Uses src/synth-kit.js (config/token/auth/HTTP/health/status/static).
 * The heavy lifting (template -> gradle build -> sign -> verify -> export) runs in the
 * bundled bash engine bin/appbuild, which this server spawns and streams via SSE.
 *
 * Requires an Android toolchain on the device (JDK, Android SDK, build-tools, aapt2).
 * See docs/REQUIREMENTS.md. Release signing uses a local keystore created via keygen;
 * keystores/passwords live under ~/.synth/secrets and are never part of the repo.
 */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const kit = require('./synth-kit');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'appbuild');
const HOME = process.env.HOME || '';

const app = kit.create({ slug: 'appbuilder', name: 'SYNTH.APPBUILDER', version: '0.1.1', defaultPort: 4912, webDir: path.join(ROOT, 'web') });

const DATA_DIR = app.DATA_DIR;
const PROJECTS = path.join(DATA_DIR, 'projects');
const OUTPUTS = path.join(DATA_DIR, 'outputs');
const DOWNLOADS = process.env.SYNTH_APPBUILDER_DOWNLOADS || path.join(HOME, 'storage/downloads/SYNTH.AppBuilder');
const SECRETS = process.env.SYNTH_APPBUILDER_SECRETS || path.join(HOME, '.synth/secrets/appbuilder');
for (const p of [PROJECTS, OUTPUTS]) { try { fs.mkdirSync(p, { recursive: true }); } catch (e) {} }

const CLI_ENV = Object.assign({}, process.env, {
  SYNTH_APPBUILDER_DATA_DIR: DATA_DIR,
  SYNTH_APPBUILDER_DOWNLOADS: DOWNLOADS,
  SYNTH_APPBUILDER_SECRETS: SECRETS,
  FORCE_COLOR: '0'
});

const CONF_VARS = ['APP_NAME','APP_ID','BASE_URL','HOME_URL','SHOP_URL','CART_URL','ACCOUNT_URL','CONTACT_URL','PRIVACY_URL','BRAND_PRIMARY','BRAND_SECONDARY','SPLASH_BACKGROUND','ICON_BACKGROUND','MIN_SDK','COMPILE_SDK','TARGET_SDK','VERSION_CODE','VERSION_NAME'];

function safeSlug(slug) { return typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{1,40}$/.test(slug); }
function shellQuote(v) { return "'" + String(v == null ? '' : v).replace(/'/g, "'\\''") + "'"; }
function projectDir(slug) { return path.join(PROJECTS, slug); }
function projectConf(slug) { return path.join(projectDir(slug), 'app.conf'); }

function findProjectAsset(slug, stem) {
  const base = path.join(projectDir(slug), 'assets');
  for (const ext of ['png', 'jpg', 'jpeg']) { const f = path.join(base, stem + '.' + ext); if (fs.existsSync(f) && fs.statSync(f).isFile()) return f; }
  return null;
}
function imageExt(data, hint) {
  if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return 'png';
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg';
  if (/jpe?g/i.test(hint || '')) return 'jpg';
  if (/png/i.test(hint || '')) return 'png';
  return '';
}
function saveProjectImage(slug, stem, dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/s);
  if (!m) throw new Error('Please choose a PNG or JPG/JPEG image.');
  const data = Buffer.from(m[2], 'base64');
  if (data.length < 16 || data.length > 12 * 1024 * 1024) throw new Error('Invalid image size (max 12 MB).');
  const ext = imageExt(data, m[1]);
  if (!ext) throw new Error('File is not a valid PNG or JPEG.');
  const dir = path.join(projectDir(slug), 'assets');
  fs.mkdirSync(dir, { recursive: true });
  for (const e of ['png', 'jpg', 'jpeg']) { try { fs.unlinkSync(path.join(dir, stem + '.' + e)); } catch (x) {} }
  const target = path.join(dir, stem + '.' + ext);
  fs.writeFileSync(target, data);
  return { ext, size: data.length };
}
function domainFromUrl(value) {
  try { const u = new URL(value); return u.hostname.replace(/^www\./i, '').toLowerCase(); }
  catch (e) { return String(value || 'unknown-domain').replace(/^https?:\/\//i, '').split('/')[0].replace(/^www\./i, '') || 'unknown-domain'; }
}
function readConfig(slug) {
  if (!safeSlug(slug)) return null;
  const conf = projectConf(slug);
  if (!fs.existsSync(conf)) return null;
  const script = 'set -a; source ' + shellQuote(conf) + "; printf '%s\\0' " + CONF_VARS.map(v => '"${' + v + ':-}"').join(' ');
  const out = spawnSync('bash', ['-lc', script]);
  if (out.status !== 0) throw new Error('Config could not be read: ' + out.stderr.toString());
  const vals = out.stdout.toString('utf8').split('\0');
  const cfg = { slug };
  CONF_VARS.forEach((v, i) => cfg[v] = vals[i] || '');
  cfg.hasAppIcon = Boolean(findProjectAsset(slug, 'app-icon') || findProjectAsset(slug, 'icon'));
  cfg.hasSplashIcon = Boolean(findProjectAsset(slug, 'splash-icon'));
  cfg.hasSigning = fs.existsSync(path.join(SECRETS, slug, 'signing.env'));
  cfg.domain = domainFromUrl(cfg.BASE_URL);
  return cfg;
}
function listProjects() {
  if (!fs.existsSync(PROJECTS)) return [];
  return fs.readdirSync(PROJECTS, { withFileTypes: true })
    .filter(d => d.isDirectory() && safeSlug(d.name) && fs.existsSync(path.join(PROJECTS, d.name, 'app.conf')))
    .map(d => { try { return readConfig(d.name); } catch (e) { return { slug: d.name, APP_NAME: d.name, invalid: true }; } })
    .sort((a, b) => String(a.APP_NAME || a.slug).localeCompare(String(b.APP_NAME || b.slug)));
}
function writeConfig(slug, body) {
  if (!safeSlug(slug)) throw new Error('Invalid project slug.');
  const dir = projectDir(slug);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  const current = fs.existsSync(projectConf(slug)) ? (readConfig(slug) || {}) : {};
  const get = (k, fb = '') => (body[k] != null ? body[k] : (current[k] != null ? current[k] : fb));
  const base = get('BASE_URL', 'https://example.com');
  const lines = [
    '# SYNTH.AppBuilder project profile',
    'APP_NAME=' + shellQuote(get('APP_NAME', slug)),
    'APP_ID=' + shellQuote(get('APP_ID', 'com.example.' + slug.replace(/-/g, ''))),
    '',
    'BASE_URL=' + shellQuote(base),
    'HOME_URL=' + shellQuote(get('HOME_URL', base + '/')),
    'SHOP_URL=' + shellQuote(get('SHOP_URL', base + '/')),
    'CART_URL=' + shellQuote(get('CART_URL', base + '/cart')),
    'ACCOUNT_URL=' + shellQuote(get('ACCOUNT_URL', base + '/account')),
    'CONTACT_URL=' + shellQuote(get('CONTACT_URL', base + '/pages/contact')),
    'PRIVACY_URL=' + shellQuote(get('PRIVACY_URL', base + '/policies/privacy-policy')),
    '',
    'BRAND_PRIMARY=' + shellQuote(get('BRAND_PRIMARY', '#111827')),
    'BRAND_SECONDARY=' + shellQuote(get('BRAND_SECONDARY', '#2563EB')),
    'SPLASH_BACKGROUND=' + shellQuote(get('SPLASH_BACKGROUND', '#FFFFFF')),
    'ICON_BACKGROUND=' + shellQuote(get('ICON_BACKGROUND', '#111827')),
    '',
    'MIN_SDK=' + shellQuote(get('MIN_SDK', '26')),
    'COMPILE_SDK=' + shellQuote(get('COMPILE_SDK', '35')),
    'TARGET_SDK=' + shellQuote(get('TARGET_SDK', '35')),
    '',
    'VERSION_CODE=' + shellQuote(get('VERSION_CODE', '1')),
    'VERSION_NAME=' + shellQuote(get('VERSION_NAME', '1.0.0')),
    ''
  ];
  fs.writeFileSync(projectConf(slug), lines.join('\n'), { mode: 0o600 });
  return readConfig(slug);
}
function listArtifacts(slug) {
  if (!safeSlug(slug) || !fs.existsSync(OUTPUTS)) return [];
  const files = [];
  for (const name of fs.readdirSync(OUTPUTS)) {
    if (!name.startsWith(slug + '-')) continue;
    const full = path.join(OUTPUTS, name);
    let st; try { st = fs.lstatSync(full); } catch (e) { continue; }
    if (!st.isFile()) continue; // skip the -latest symlinks
    files.push({ name, size: st.size, mtime: st.mtime.toISOString(), type: (path.extname(name).slice(1) || 'file').toUpperCase() });
  }
  return files.sort((a, b) => b.mtime.localeCompare(a.mtime));
}

// ---- jobs (spawn the bash engine, stream via SSE) ----
const jobs = new Map(); const sse = new Map(); let jobSeq = 0;
function emit(job, ev) { const set = sse.get(job.id); if (!set) return; const p = 'data: ' + JSON.stringify(ev) + '\n\n'; for (const res of set) { try { res.write(p); } catch (e) {} } }
const STAGES = [
  ['preparing ', 10, 'Preparing project'], ['custom app icon', 18, 'Branding & resources'], ['custom splash', 18, 'Branding & resources'],
  ['bundled gradle wrapper', 25, 'Build engine'], ['building android app', 32, 'Gradle started'],
  [':app:mergeresources', 45, 'Android resources'], [':app:process', 45, 'Android resources'], [':app:compile', 58, 'Compiling Java'],
  [':app:dex', 68, 'Building DEX'], ['dexbuilder', 68, 'Building DEX'], [':app:package', 79, 'Packaging'],
  [':app:assemble', 87, 'Finalizing APK/AAB'], [':app:bundle', 87, 'Finalizing APK/AAB'],
  ['apk ready:', 93, 'Checking artifact'], ['aab ready:', 93, 'Checking artifact'], ['sha256:', 96, 'Checksum'],
  ['signature_verify: pass', 97, 'Signature verified'], ['synth_download_export', 99, 'Exporting downloads']
];
function setProgress(job, pct, stage) { const n = Math.max(job.progress || 0, Math.min(100, pct)); const ch = n !== job.progress || (stage && stage !== job.stage); job.progress = n; if (stage) job.stage = stage; if (ch) emit(job, { type: 'progress', progress: job.progress, stage: job.stage }); }
function append(job, line, stream) {
  line = String(line).replace(/\r/g, '').replace(/\x1B(?:[@-Z\\-_]|\[[0-?]*[ -\/]*[@-~])/g, '');
  if (!line) return;
  const item = { ts: new Date().toISOString(), line, stream: stream || 'stdout' };
  job.lines.push(item); if (job.lines.length > 3000) job.lines.shift();
  const s = line.toLowerCase();
  for (const [needle, pct, stage] of STAGES) if (s.includes(needle)) setProgress(job, pct, stage);
  emit(job, Object.assign({ type: 'line' }, item, { progress: job.progress, stage: job.stage }));
}
function jobPublic(job) { return { id: job.id, kind: job.kind, slug: job.slug, status: job.status, progress: job.progress, stage: job.stage, startedAt: job.startedAt, endedAt: job.endedAt, exitCode: job.exitCode, lines: job.lines }; }
function createJob(kind, slug, args, inputLines) {
  const id = Date.now().toString(36) + '-' + (++jobSeq).toString(36);
  const job = { id, kind, slug, args, status: 'queued', progress: 2, stage: 'Queued', startedAt: new Date().toISOString(), endedAt: null, exitCode: null, lines: [] };
  jobs.set(id, job);
  setTimeout(() => runJob(job, inputLines || []), 30);
  return job;
}
function runJob(job, inputLines) {
  job.status = 'running'; setProgress(job, 5, 'Start');
  append(job, 'SYNTH.APPBUILDER // ' + job.kind.toUpperCase() + ' // ' + job.slug);
  append(job, 'COMMAND: appbuild ' + job.args.join(' '));
  const child = spawn(CLI, job.args, { cwd: ROOT, env: CLI_ENV, stdio: ['pipe', 'pipe', 'pipe'] });
  let ob = '', eb = '';
  const pump = (chunk, stream) => {
    let buf = (stream === 'stderr' ? eb : ob) + chunk.toString('utf8');
    const parts = buf.split('\n'); buf = parts.pop();
    for (const l of parts) append(job, l, stream);
    if (stream === 'stderr') eb = buf; else ob = buf;
  };
  child.stdout.on('data', c => pump(c, 'stdout'));
  child.stderr.on('data', c => pump(c, 'stderr'));
  for (const l of inputLines) { try { child.stdin.write(String(l) + '\n'); } catch (e) {} }
  try { child.stdin.end(); } catch (e) {}
  child.on('error', e => append(job, 'PROCESS ERROR: ' + e.message, 'stderr'));
  child.on('close', code => {
    if (ob) append(job, ob, 'stdout'); if (eb) append(job, eb, 'stderr');
    job.exitCode = code; job.endedAt = new Date().toISOString(); job.status = code === 0 ? 'success' : 'failed';
    setProgress(job, 100, code === 0 ? 'Done' : 'Failed');
    append(job, code === 0 ? 'BUILD JOB COMPLETE' : 'BUILD JOB FAILED (exit ' + code + ')', code === 0 ? 'stdout' : 'stderr');
    emit(job, { type: 'done', status: job.status, exitCode: code, progress: job.progress, stage: job.stage });
  });
}
function busy(slug) { return [...jobs.values()].some(j => j.slug === slug && (j.status === 'running' || j.status === 'queued')); }

const APP_DEF = {
  onSetup() { return {}; },
  async status() {
    return { projects: listProjects().length, activeJobs: [...jobs.values()].filter(j => j.status === 'running' || j.status === 'queued').length, dataDir: DATA_DIR, downloads: DOWNLOADS };
  },
  async routes(ctx) {
    const { req, res, url, method, pathname, json, readBody } = ctx;

    if (method === 'GET' && pathname === '/api/v1/doctor') {
      const r = spawnSync(CLI, ['doctor'], { env: CLI_ENV, encoding: 'utf8' });
      json(res, 200, { ok: r.status === 0, exitCode: r.status, output: (r.stdout || '') + (r.stderr || '') }); return true;
    }
    if (method === 'GET' && pathname === '/api/v1/projects') { json(res, 200, { ok: true, projects: listProjects() }); return true; }
    if (method === 'GET' && pathname === '/api/v1/project-asset') {
      const slug = String(url.searchParams.get('slug') || ''); const kind = String(url.searchParams.get('kind') || '');
      if (!safeSlug(slug) || !['app-icon', 'splash-icon'].includes(kind)) { json(res, 400, { ok: false, message: 'bad request' }); return true; }
      let f = findProjectAsset(slug, kind); if (!f && kind === 'app-icon') f = findProjectAsset(slug, 'icon');
      if (!f) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      const data = fs.readFileSync(f); res.writeHead(200, { 'content-type': path.extname(f) === '.png' ? 'image/png' : 'image/jpeg', 'content-length': data.length, 'cache-control': 'no-store' }); res.end(data); return true;
    }
    let m;
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)$/)) && method === 'GET') { const c = readConfig(m[1]); c ? json(res, 200, { ok: true, project: c }) : json(res, 404, { ok: false, message: 'not found' }); return true; }
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)\/artifacts$/)) && method === 'GET') { json(res, 200, { ok: true, artifacts: listArtifacts(m[1]) }); return true; }
    if ((m = pathname.match(/^\/api\/v1\/jobs\/([A-Za-z0-9-]+)$/)) && method === 'GET') { const j = jobs.get(m[1]); j ? json(res, 200, { ok: true, job: jobPublic(j) }) : json(res, 404, { ok: false, message: 'not found' }); return true; }
    if ((m = pathname.match(/^\/api\/v1\/jobs\/([A-Za-z0-9-]+)\/events$/)) && method === 'GET') {
      const j = jobs.get(m[1]); if (!j) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('data: ' + JSON.stringify({ type: 'snapshot', job: jobPublic(j) }) + '\n\n');
      if (!sse.has(j.id)) sse.set(j.id, new Set()); sse.get(j.id).add(res);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 15000);
      req.on('close', () => { clearInterval(ping); const set = sse.get(j.id); if (set) set.delete(res); });
      return true;
    }
    if (method === 'GET' && pathname === '/api/v1/artifact') {
      const file = path.basename(String(url.searchParams.get('file') || ''));
      const full = path.join(OUTPUTS, file);
      if (!file || !fs.existsSync(full) || !fs.statSync(full).isFile()) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      const ext = path.extname(full).toLowerCase();
      const ct = ext === '.apk' ? 'application/vnd.android.package-archive' : ext === '.aab' ? 'application/octet-stream' : 'text/plain; charset=utf-8';
      const st = fs.statSync(full);
      res.writeHead(200, { 'Content-Type': ct, 'Content-Length': st.size, 'Content-Disposition': 'attachment; filename="' + file.replace(/"/g, '') + '"', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res); return true;
    }

    // ---- mutating (token + origin already checked by the kit) ----
    if (method === 'POST' && pathname === '/api/v1/projects') {
      const b = await readBody(req) || {};
      const slug = String(b.slug || '').trim().toLowerCase();
      if (!safeSlug(slug)) { json(res, 400, { ok: false, message: 'Slug: only a-z, 0-9 and hyphen.' }); return true; }
      if (!/^https:\/\//i.test(String(b.BASE_URL || ''))) { json(res, 400, { ok: false, message: 'The store URL must start with https://' }); return true; }
      if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(String(b.APP_ID || ''))) { json(res, 400, { ok: false, message: 'Invalid Android package id.' }); return true; }
      if (fs.existsSync(projectDir(slug))) { json(res, 409, { ok: false, message: 'Project already exists.' }); return true; }
      fs.mkdirSync(path.join(projectDir(slug), 'assets'), { recursive: true });
      json(res, 201, { ok: true, project: writeConfig(slug, b) }); return true;
    }
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)$/)) && method === 'PUT') {
      if (!readConfig(m[1])) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      const b = await readBody(req) || {};
      if (b.BASE_URL && !/^https:\/\//i.test(String(b.BASE_URL))) { json(res, 400, { ok: false, message: 'BASE_URL must use https://' }); return true; }
      json(res, 200, { ok: true, project: writeConfig(m[1], b) }); return true;
    }
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)\/(app-icon|splash-icon)$/)) && method === 'POST') {
      const slug = m[1]; if (!readConfig(slug)) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      const b = await readBody(req) || {};
      try { const saved = saveProjectImage(slug, m[2], b.data); json(res, 200, { ok: true, kind: m[2], ext: saved.ext, size: saved.size, project: readConfig(slug) }); }
      catch (e) { json(res, 400, { ok: false, message: e.message }); }
      return true;
    }
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)\/keygen$/)) && method === 'POST') {
      const slug = m[1]; if (!readConfig(slug)) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      const b = await readBody(req) || {};
      const pass = String(b.password || '');
      if (pass.length < 8) { json(res, 400, { ok: false, message: 'Keystore password needs at least 8 characters.' }); return true; }
      if (pass !== String(b.password2 || '')) { json(res, 400, { ok: false, message: 'Passwords do not match.' }); return true; }
      if (busy(slug)) { json(res, 409, { ok: false, message: 'A job is already running for this project.' }); return true; }
      json(res, 202, { ok: true, job: jobPublic(createJob('keygen', slug, ['keygen', slug], [pass, pass])) }); return true;
    }
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)\/build$/)) && method === 'POST') {
      const slug = m[1]; if (!readConfig(slug)) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      const b = await readBody(req) || {};
      const mode = String(b.mode || 'debug');
      let args, kind;
      if (mode === 'debug' || mode === 'release') { args = ['build', slug, mode]; kind = 'build-' + mode; }
      else if (mode === 'bundle') { args = ['bundle', slug]; kind = 'bundle-release'; }
      else { json(res, 400, { ok: false, message: 'Unknown build mode.' }); return true; }
      if (busy(slug)) { json(res, 409, { ok: false, message: 'A job is already running for this project.' }); return true; }
      json(res, 202, { ok: true, job: jobPublic(createJob(kind, slug, args)) }); return true;
    }
    if ((m = pathname.match(/^\/api\/v1\/projects\/([a-z0-9-]+)\/verify$/)) && method === 'POST') {
      const slug = m[1]; if (!readConfig(slug)) { json(res, 404, { ok: false, message: 'not found' }); return true; }
      if (busy(slug)) { json(res, 409, { ok: false, message: 'A job is already running for this project.' }); return true; }
      json(res, 202, { ok: true, job: jobPublic(createJob('verify-signature', slug, ['verify', slug])) }); return true;
    }
    return false;
  }
};

if (require.main === module) app.serve(APP_DEF);
module.exports = { APP_DEF, safeSlug, domainFromUrl, writeConfig, readConfig, listArtifacts };
