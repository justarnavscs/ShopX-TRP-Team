# Android and Windows qualification (candidate only)

The January candidate prioritizes Windows x64 and Android 8+ (API 26), with Linux improvements paused. These build recipes are not distribution or independent release approval. Never use real company data in qualification.

## Windows

On a disposable Windows 10/11 x64 machine, use Inno Setup 6 and the pinned runtime from the workflow. Build with `packaging/windows/build.ps1`, supplying the exact runtime, compiler and new output directory outside the checkout. The EXE installs application binaries per user, adds a Start Menu shortcut, does not start a background process, and keeps business data separate from program files. The unsigned candidate is not trusted for commercial distribution. The pipeline builds, checks SHA-256, installs the EXE, exercises accounting and encrypted recovery on synthetic records, verifies the shortcut and uninstalls application files. It does not verify an installed previous-release upgrade, rollback, native scan/print, enterprise policy or Authenticode signature. Require these separate checks before clearance.

## Android

Build from an exact clean commit with JDK 21, official Android build-tools 35.0.0/API 35, and externally held signing credentials. Set `JAVA_HOME`, `ANDROID_BUILD_TOOLS`, `ANDROID_PLATFORM_JAR`, `SHOPX_ANDROID_KEYSTORE`, `SHOPX_ANDROID_KEY_ALIAS`, and `SHOPX_ANDROID_PASSWORD_FILE`. Use:

    bash scripts/release/android/build-candidate.sh owner VERSION_CODE PUBLIC_CERT_SHA256 /absolute/new/candidate.apk

Version code must increase for updates. The owner mode uses the intended non-preview application ID; review that ID and the public certificate fingerprint against the approved release identity before signing. CI uses only the separate preview package ID, a disposable generated QA key and two increasing QA version codes. These are not production APKs, and cannot update any previously installed preview signed by a different key. New production IDs do not automatically migrate an old preview profile: export and verify a recovery backup first. Never uninstall or wipe an existing app to test a migration.

The emulator test is only a preliminary installed-runtime gate, with an exact APK digest and same-QA-key upgrade. Physical-device document providers, large backup recovery, printer/camera, real network conditions, and the owner-signed upgrade remain open. Team requires a separately configured trusted HTTPS host; Solo works offline. The Team Android client does not replace the host's full-browser encrypted backup workflow. Play distribution may require additional SDK and policy changes beyond the direct Android APK candidate. No signing secrets, generated APK, EXE or synthetic records are committed or published.

**Release remains NO-GO until independent exact-artifact qualification and owner signing are complete.**
