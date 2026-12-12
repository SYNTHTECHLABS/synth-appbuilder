# Changelog — SYNTH.APPBUILDER

All notable changes to this blueprint. Versioning is pre-1.0; expect breaking changes.

## [0.1.0] — 2026-12-12 — BETA
### Added
- Local control server (synth-kit core, zero npm deps) on 127.0.0.1:4912.
- Real build engine (`bin/appbuild`, 3 layers): template render → Gradle → sign →
  verify → export, with a bundled Gradle 8.7 wrapper.
- Neutral WebView wrapper template (Material 3), `android.aapt2FromMavenOverride` to
  the Termux-native aapt2.
- Dashboard: create project from a store URL, edit branding, upload app/splash icons,
  create a signing keystore, build Debug/Release APK or Release AAB with a live SSE
  log + progress bar, and download artifacts.
- `/api/v1` API: projects CRUD, icon uploads, keygen/build/verify jobs, artifact
  listing/download, `doctor` toolchain check.
- `docs/REQUIREMENTS.md` documenting the device toolchain (JDK 17, Android SDK,
  aapt2, storage, keystore).

### Security
- Token + Origin on all mutating routes; keystores/passwords kept under
  `~/.synth/secrets`, never in the repo; slug/URL/package validation; download path guard.

### Validated
- `appbuild doctor` green on device; real debug APK built, signed and verified
  end-to-end, including a server-written project profile. Not yet run on a clean
  second device → BETA.
