# Third-party notices — SYNTH.APPBUILDER

The SYNTH.APPBUILDER source (Node control server, bash engine, web UI) has **no
bundled third-party source code and no npm dependencies**. It does, however, generate
and drive Android projects that use the components below. These run on the user's
device and are **not redistributed** by this repository; they are fetched/installed by
the user per `docs/REQUIREMENTS.md`.

- **Gradle** (Apache-2.0) — build tool. A Gradle **wrapper** (`gradlew`,
  `gradle/wrapper/gradle-wrapper.jar`, 8.7) is bundled under `template/` to pin the
  build version; the Gradle distribution itself is downloaded on first build.
- **Android Gradle Plugin / AGP** (Apache-2.0) — Android build integration.
- **Android SDK, build-tools, aapt2, apksigner** (Android Software Development Kit
  License) — installed by the user via `sdkmanager`.
- **OpenJDK 17** (GPL-2.0 with Classpath Exception) — Java runtime for Gradle.
- **AndroidX / Material Components** (Apache-2.0) — referenced by the generated app
  as Gradle dependencies, resolved from Google's Maven repository at build time.

The generated WebView wrapper template is original SYNTH work (Apache-2.0). Trademarks
and brand assets of any store packaged with this tool belong to their respective owners.
