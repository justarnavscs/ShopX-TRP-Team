# ShopX TRP Team Android preview

This is a small **Team server client**, not the Team server, not the account-free Solo app, and not a store release. The server owner must first set up the company on the host. With Android 8.0 or newer on a device that can reach the host, open the client and enter the exact server origin, for example `https://shop.example.com:8787`. Use the existing Team login. A cleartext URL, untrusted certificate, or unfinished owner setup is blocked. Staff invitation links can be opened in a trusted full browser before signing in here.

The app only requests Internet permission and accepts navigation to the configured trusted HTTPS origin. It never embeds or runs the shared SQLite server, bypasses HTTPS verification, or creates a company. The preview uses the separate package ID `in.arnx.shopxteam.preview`.

## Build a private test APK

Install an official local JDK, Android SDK Platform 35, Android SDK Build Tools 35, Python 3 and Zip. On a development computer with a POSIX shell, set:

- `JAVA_HOME`: the JDK directory.
- `ANDROID_BUILD_TOOLS`: the Android build-tools version directory.
- `ANDROID_PLATFORM_JAR`: the exact Android 35 `android.jar` path.
- `SHOPX_ANDROID_KEYSTORE`: an **existing** test signing keystore file kept outside this repo.
- `SHOPX_ANDROID_KEY_ALIAS`: the key alias.

Run `./android-preview/build-test-apk.sh /path/outside/checkout/ShopX-TRP-Team-Android-Test.apk`. The script runs the JVM URL safety tests, builds the package, prompts via Android’s signer, and verifies alignment and signing before producing the APK. Use the same test key for upgrades of the same preview package. Never commit your private signing key or password. A store listing, publisher signing and physical-device testing are separate.

This source has been build- and signature-checked, not physically tested. Native file-picker, backup download, camera, print and payment intents are not implemented or verified in this Android wrapper. Use the host’s full web browser for encrypted company backups, imports and printing.
