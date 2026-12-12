# Security — SYNTH.APPBUILDER

## Network & auth
- Binds **127.0.0.1** only; never exposed to the network.
- Every mutating request (`POST`/`PUT`) requires the access token (`X-Synth-Token`
  or `?token=`) **and** a matching local Origin. Read/SSE routes are loopback-only.
- The token is minted by the setup wizard and stored in
  `~/.config/synth/appbuilder/config.json` (mode 0600, git-ignored).

## Signing keys — local only, never in the repo
- Keystores and `signing.env` (passwords) live under
  `~/.synth/secrets/appbuilder/<slug>/` with mode 0600, outside the project tree.
- The repository ships **no** keystores, passwords or customer data — only the neutral
  WebView template (package `tech.synth.appbuilder`, `example.com` defaults) and the engine.
- Debug builds are self-signed by Gradle's debug key. Release APK/AAB use the keystore
  **you** create via `keygen`. Back it up: losing it blocks future updates of a
  published app.

## Input validation
- Project `slug` must match `^[a-z0-9][a-z0-9-]{1,40}$` (no path traversal).
- Store URLs must start with `https://`; Android applicationId is regex-validated.
- Icon uploads accept PNG/JPEG only, size-capped; artifact downloads are basename-
  sanitised and restricted to the `outputs/` directory.

## Build isolation
- Each build runs in a throwaway work dir (`work/<slug>/`) copied from the template;
  no global Gradle install is used (bundled wrapper).
- The engine reads only the project's `app.conf` and `assets/`, and writes only under
  the configured DATA/DOWNLOADS/SECRETS roots.

## Reporting
This is a private blueprint. Report issues via the internal SYNTH.UNIVERSE channel.
