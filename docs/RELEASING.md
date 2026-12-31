# Releasing the Android app

Every push builds a test APK and tries it out on an emulated phone. A release is the same app signed with your own key.

## The signing key, once

Android only accepts an update signed with the same key as the installed app. If the key is lost, nobody can update: they'd have to uninstall, and lose their progress unless they saved a backup first. Keep a copy of the key file and its password somewhere safe, and never commit either.

1. Make the key. This needs Java, and asks for a password and some details that can be left blank.

   ```sh
   keytool -genkeypair -v -keystore openfile.jks -alias openfile -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Turn it into text: `base64 -w0 openfile.jks` on Linux, `base64 -i openfile.jks` on a Mac.
3. In the repository, go to Settings → Secrets and variables → Actions, and add:

   | Secret | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | the text from step 2 |
   | `ANDROID_KEYSTORE_PASSWORD` | the password |
   | `ANDROID_KEY_ALIAS` | `openfile` |
   | `ANDROID_KEY_PASSWORD` | the same password |

## Each release

1. Set `version` in `package.json`, such as `1.0.0`. Android's version number is worked out from it.
2. Merge to `main`, then push a matching tag: `git tag v1.0.0 && git push origin v1.0.0`.

The Android workflow builds, tries out and signs the app, then attaches the APK to a GitHub release.

Test builds install next to a release as Openfile Test, with their own data. To move over, save a backup in one and restore it in the other. They're signed with `android/app/test.keystore`, which is public on purpose and must never sign a release.
