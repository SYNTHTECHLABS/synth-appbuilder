# SYNTH.APPBUILDER — Device requirements

This tool builds a **real, signed Android APK/AAB on the device itself**. The
Node control server has **zero npm dependencies**, but the *build* step drives a
full Android toolchain through the bundled bash engine (`bin/appbuild`). You must
install that toolchain once. Run `GET /api/v1/doctor` (the dashboard shows this as
a banner) to see what is missing.

Target platform: **Termux on Android** (this is where the SYNTH universe runs).

## 1. Node.js (control server)
```bash
pkg install nodejs        # Node >= 18
```

## 2. JDK 17 (Gradle + Android build)
```bash
pkg install openjdk-17
java -version             # must report 17
```
Make sure `JAVA_HOME` points at the JDK 17 prefix (Termux usually sets this; if
not: `export JAVA_HOME=$PREFIX/opt/openjdk` or wherever `pkg` installed it).

## 3. aapt2 (Android asset packaging)
```bash
pkg install aapt2
```
The template pins `android.aapt2FromMavenOverride` to the Termux-native `aapt2`,
because the one AGP downloads from Maven is a glibc binary that does not run on
Android/Termux. The engine auto-detects `aapt2`; override with `SYNTH_AAPT2=/path/to/aapt2`.

## 4. Android SDK (command-line tools, platform, build-tools)
Install the SDK under `~/android-sdk` (or set `ANDROID_SDK_ROOT` / `ANDROID_HOME`):

```
~/android-sdk/cmdline-tools/latest/
~/android-sdk/platform-tools/
~/android-sdk/platforms/android-35/
~/android-sdk/build-tools/35.0.0/
```

Install the pieces with `sdkmanager`:
```bash
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"
```
`COMPILE_SDK` / `TARGET_SDK` default to 35; change them per project if you install
a different platform.

### Termux shebang note
`apksigner` (and some other SDK wrappers) ship with a `#!/bin/bash` shebang that
does not exist on Android. If signature verification logs
`bad interpreter: No such file or directory`, fix the wrappers once:
```bash
termux-fix-shebang ~/android-sdk/build-tools/35.0.0/*
```
Debug builds are self-signed by Gradle and work without this; it only affects the
extra `apksigner`-based verification step.

## 5. Gradle — bundled, nothing to install
A Gradle **8.7** wrapper ships inside `template/` (`gradlew`, `gradle/wrapper/`).
The engine always uses the bundled wrapper, so you do **not** install Gradle
globally. First build downloads the Gradle distribution once (needs network).

## 6. Storage access (for exported APKs)
```bash
termux-setup-storage
```
Finished APK/AAB files are copied to
`~/storage/downloads/SYNTH.AppBuilder/<domain>/` with `LATEST` symlinks, so you can
install or share them from the Android Downloads folder. Override the location with
`SYNTH_APPBUILDER_DOWNLOADS`.

## 7. Release signing key (optional, local only)
Debug builds need no key. For **release** APK/AAB, create a keystore from the
dashboard ("Create signing key") or the CLI:
```bash
appbuild keygen <project>
```
The keystore + `signing.env` live under `~/.synth/secrets/appbuilder/<project>/`
(mode 0600) and are **never** part of this repo. Override with
`SYNTH_APPBUILDER_SECRETS`. Keep a backup of the keystore — losing it means you can
no longer ship updates to an already-published app.

## Quick check
```bash
appbuild doctor
```
Reports Node, Java, aapt2, SDK platform/build-tools and the bundled wrapper. The
dashboard turns green when all of these are present.

## 8. Low-memory phones
Gradle asks for a 2 GB heap (`template/gradle.properties`). If the phone has little free RAM, pass smaller limits to every Gradle run:

```bash
export SYNTH_APPBUILDER_GRADLE_ARGS="-Dorg.gradle.jvmargs=-Xmx1100m -Dkotlin.daemon.jvm.options=-Xmx512m -Dorg.gradle.workers.max=2"
appbuild build <project> debug
```
A debug build of the template succeeded on a Galaxy Fold 7 with these values while other services kept running.
