# BLUEPRINT — SYNTH.APPBUILDER

> Part of **SYNTH.UNIVERSE** · Status: **BETA** — not yet device-tested; screenshots to follow.

## Purpose
Store URL → installable, **signed** Android APK/AAB. A local, zero-dependency Node
control server on the shared synth-kit core, driving a bundled bash build engine.

## Architecture
- `src/synth-kit.js` — shared core (paths, config + token, auth, HTTP, health/status, static assets).
- `src/server.js` — domain logic under `/api/v1`: project CRUD, icon uploads, keygen,
  build/bundle/verify as streamed jobs (SSE), artifact listing/download. Spawns the engine.
- `bin/appbuild` — build engine, three layers:
  - `appbuild` (signing-doctor): after a release build, checks the signer cert SHA-256
    against the project keystore and writes `SIGNING-CHAIN.txt`.
  - `appbuild-mirror`: logs, exports APK/AAB + checksums + `SIGNATURE.txt` to Downloads
    with `LATEST` symlinks.
  - `appbuild-core`: the real engine — `doctor/new/edit/icon/keygen/build/bundle/verify/info`.
    Copies the template into a work dir, renames the package, writes `synth-app.properties`,
    runs the bundled Gradle wrapper, copies the output to `outputs/`, hashes and verifies it.
- `template/` — neutral WebView wrapper Android app (Material 3) + **bundled Gradle 8.7
  wrapper**. `android.aapt2FromMavenOverride` points at the Termux-native aapt2.
- `web/` — dashboard (create, brand, upload icons, keygen, build with live log, download)
  and setup wizard; dark, mobile-first.

## Data & secrets layout
- Projects: `~/.local/share/synth/appbuilder/projects/<slug>/` (`app.conf` + `assets/`).
- Build work + outputs: `.../appbuilder/work/<slug>/`, `.../appbuilder/outputs/`.
- Exports: `~/storage/downloads/SYNTH.AppBuilder/<domain>/`.
- Keystores + `signing.env`: `~/.synth/secrets/appbuilder/<slug>/` (0600) — **never** in the repo.
- Config/token: `~/.config/synth/appbuilder/config.json` (0600).
- All overridable via `SYNTH_APPBUILDER_{DATA_DIR,DOWNLOADS,SECRETS,CONFIG_DIR,PORT}`.

## External prerequisites (device)
JDK 17, Android SDK (platform `android-35`, build-tools `35.0.0`), native aapt2,
`termux-setup-storage`. Gradle wrapper is bundled. See `docs/REQUIREMENTS.md`.

## Build pipeline (per job)
`prepare_project` (template copy, package rename, properties, icons) → `gradlew
assembleDebug|assembleRelease|bundleRelease` → copy to `outputs/` → sha256 → signature
verify (apksigner/jarsigner) → export + `LATEST` symlinks. Progress is derived from
Gradle task lines and streamed to the UI.

## Security model
- Loopback bind; token + Origin on every mutating route (enforced by the kit).
- Server validates `slug` (`^[a-z0-9][a-z0-9-]{1,40}$`), requires `https://` store URLs
  and a valid Android applicationId; artifact download is basename-sanitised to `outputs/`.
- The engine touches keystores only under `SYNTH_APPBUILDER_SECRETS`; the repo ships the
  neutral template and example.com demo only.

## Definition of Done
- [x] `node --check` green; engine `bash -n` green; `appbuild doctor` green on a real device.
- [x] Real end-to-end build validated (debug APK built, signed, verified) incl. a
      server-written project profile.
- [x] Smoke test green (health, token gate, project create/validation, doctor, path guard) —
      without invoking Gradle.
- [ ] Standalone install on a clean second device; release build with a fresh keystore.
- [ ] Screenshots; promote to STABLE.
