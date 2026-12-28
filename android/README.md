# KeepIt for Android

A small app that shows the KeepIt site full screen in Chrome's engine (a Trusted Web Activity) and
adds KeepIt to Android's share menu. The notes, sign-in and offline storage are the site's own, so
site updates reach the app without reinstalling it.

- **Share menu:** `app/src/main/AndroidManifest.xml` lists what KeepIt accepts (text, links,
  pictures). Text up to about 4,000 characters opens `/?action=create`; longer text and pictures are
  posted to `/share-target`, which `public/sw.js` handles.
- **No address bar:** Chrome checks `/.well-known/assetlinks.json` on the site
  (`public/assetlinks.json`) against the key the app was signed with.
- **Site address:** `app/src/main/res/values/strings.xml`.

## Build

Needs the Android SDK and Gradle 8.13 or newer (8.x).

    KEEPIT_SIGNING=/path/to/signing.properties gradle assembleRelease
    gradle testReleaseUnitTest

The signing key is not in this repository. Android only installs an update signed with the same key
as the installed app, so keep it safe. Raise `versionCode` in `app/build.gradle` for each update.
