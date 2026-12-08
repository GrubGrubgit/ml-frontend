# ML Hockey Android APK (aapt2 direct route, no Gradle, no network past the SDK)

Builds an installable WebView APK from dist/www (offline bundle made by
tools/packaging/make-www.py). Same pattern as the BM frontend apk_build.sh:
aapt2 link + javac + d8 + apksigner, fully on-device.

Prereqs (one time): Android SDK with platforms/android-36 + build-tools,
e.g. under work/android-sdk (gitignored). Java 17 in Termux.

Steps:
1. python3 tools/packaging/make-www.py [--version X.Y.Z]
2. sh android/apk_build.sh   (outputs android/release/ML-Hockey.apk)

The APK serves dist/www locally (MainActivity + LocalServer + ServerService
under android/src, package dev.mlweb.frontend) and opens the game with
?inapp=1, so the service worker stays off inside the wrapper. ROM/pack bytes
are never bundled: the user picks their ROM in-page, cached in IndexedDB.
