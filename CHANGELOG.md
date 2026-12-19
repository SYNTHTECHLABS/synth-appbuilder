# Changelog — SYNTH.APPBUILDER

All notable changes to this blueprint. Versioning is pre-1.0; expect breaking changes.

## [0.1.2] — 2026-12-19

### Fixed
- **Signature report no longer says PASS when verification did not run.** `appbuild-mirror` printed `SIGNATURE_VERIFY: PASS` unconditionally; on Termux `apksigner` (shebang `/bin/bash`) could not even start and the report still claimed success. Verification now runs `apksigner` via `bash`, reports `FAIL` on a non-zero exit and returns a non-zero status. Same fix for AAB (`jarsigner`).

### Added
- `SYNTH_APPBUILDER_GRADLE_ARGS` to pass extra Gradle arguments (e.g. a smaller heap on low-memory phones), documented in `docs/REQUIREMENTS.md`.
- Verified: a debug APK of the template builds end-to-end on a Galaxy Fold 7.

## [0.1.1] — 2026-12-19

### Fixed
- **Finishing the setup wizard now takes effect immediately.** The shared server core read the config only once at start, so after the wizard the app stayed in setup mode (all routes answered "Setup required") until a manual restart. Config is now re-read per request (a port change still needs a restart). New regression test `tests/setup-live.sh`, run in CI.
- Server messages are English (the shared kit still had German strings).
- README status now states what was actually tested.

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
