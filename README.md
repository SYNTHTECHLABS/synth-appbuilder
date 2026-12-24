<p align="left"><a href="https://synthtechlabs.github.io/"><img src="docs/logo.png" width="84" alt="SYNTH Tech Labs"></a></p>

# SYNTH.APPBUILDER

**Project page:** [synthtechlabs.github.io/projects/appbuilder](https://synthtechlabs.github.io/projects/appbuilder/) · **All SYNTH.UNIVERSE tools:** [synthtechlabs.github.io](https://synthtechlabs.github.io/) · **Help:** [support](https://synthtechlabs.github.io/support/)

> Part of **SYNTH.UNIVERSE** · Status: **ALPHA** — installed and set up through the SYNTH.CONTROL launcher on a Galaxy Fold 7 (Termux, Node 24, JDK 21, Android SDK 35). A real debug APK of the neutral template was built end-to-end on the device (~1 minute, 5.6 MB, signature verified). Release signing/AAB and store-specific apps are covered by the ported engine but were not re-run in this test round. Screenshots to follow.

Turn a store URL (Shopify or any https site) into an **installable, signed Android
APK** — guided and fully local. A small zero-dependency Node control server drives a
bundled bash build engine that renders a WebView wrapper app, runs Gradle, signs the
APK/AAB and exports it to your Downloads folder.

```bash
bash install.sh && synth-appbuilder start   # then open http://127.0.0.1:4912/ to set up
```

The server binds **127.0.0.1** only; every change (create project, build, signing key)
requires the access token minted during setup plus a matching local Origin.

## ⚠ This builds a real APK — install the toolchain first
The control server has no npm dependencies, but the **build** needs an Android
toolchain on the device: **JDK 17, Android SDK (platform + build-tools), aapt2**, plus
`termux-setup-storage` for exports. Gradle 8.7 is bundled (nothing to install). The
dashboard shows a green/▲ banner from `GET /api/v1/doctor`. Full list and install
commands: **[docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)**.

## Workflow
1. **Create project** — project id, app name, `https://` store URL, Android package id.
2. **Branding** — edit URLs, version, brand colours; upload an app icon and splash icon.
3. **Signing key** (release only) — create a keystore from the UI or `appbuild keygen`.
   Keys live under `~/.synth/secrets/appbuilder/<project>/` (0600) and never enter the repo.
4. **Build** — Debug APK (self-signed), Release APK, or Release AAB. Live log + progress
   stream over SSE; the signature is verified automatically.
5. **Download** — finished APK/AAB appears under Artifacts and in
   `~/storage/downloads/SYNTH.AppBuilder/<domain>/` with `LATEST` symlinks.

## API (`/api/v1`)
| Method | Path | Auth |
|---|---|---|
| GET | `/health`, `/status`, `/doctor`, `/projects`, `/projects/:slug`, `/projects/:slug/artifacts`, `/project-asset`, `/jobs/:id`, `/jobs/:id/events` (SSE), `/artifact?file=` | open (read, loopback) |
| POST | `/projects` `{slug,APP_NAME,BASE_URL,APP_ID}` | token + Origin |
| PUT | `/projects/:slug` | token + Origin |
| POST | `/projects/:slug/app-icon` · `/splash-icon` (base64) | token + Origin |
| POST | `/projects/:slug/keygen` · `/build` `{mode}` · `/verify` | token + Origin |

## CLI
```bash
appbuild doctor                 # check the toolchain
appbuild new <slug> "<Name>" https://shop.com com.shop.app
appbuild icon <slug> icon.png
appbuild keygen <slug>
appbuild build <slug> debug|release
appbuild bundle <slug>          # release AAB
appbuild verify <slug>
```

## Scope / limits
- Ships a **neutral** WebView wrapper template (package `tech.synth.appbuilder`,
  `example.com` defaults) and the build engine. No customer data, no keystores.
- The generated app is a WebView around your site plus basic branding — not a native
  rewrite of your storefront.
- Release signing requires a keystore **you** create and back up; losing it blocks
  future updates of a published app.
- Not yet run end-to-end on a clean second device → labelled **ALPHA**.

See `BLUEPRINT.md`, `SECURITY.md`, `docs/REQUIREMENTS.md`, `CHANGELOG.md`. Licensed under Apache-2.0.

<!-- credits -->
## Credits

SYNTH.APPBUILDER builds on the work of these projects. Thank you!

- [Termux](https://termux.dev/) — Termux contributors
- [Node.js](https://nodejs.org/) — OpenJS Foundation
- [Gradle and the Android SDK](https://gradle.org/) — Gradle Inc. and Google
- [Shopify Admin API](https://shopify.dev/) — Shopify

All credits: [synthtechlabs.github.io/credits/](https://synthtechlabs.github.io/credits/). Names and logos belong to their owners; this project is independent and not affiliated with them.
<!-- /credits -->
