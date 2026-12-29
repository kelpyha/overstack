#!/bin/sh
# Builds build/Overstack.app. Needs only the Xcode command line tools.
set -eu
cd "$(dirname "$0")"
APP=build/Overstack.app
rm -rf "$APP" build/Overstack.iconset
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web/src" "$APP/Contents/Resources/web/assets"
# one binary for Apple silicon and Intel, running back to the version Info.plist promises
for arch in arm64 x86_64; do
  swiftc -O -target "$arch-apple-macos13.0" mac/main.swift -o "build/Overstack-$arch"
done
lipo -create build/Overstack-arm64 build/Overstack-x86_64 -output "$APP/Contents/MacOS/Overstack"
rm build/Overstack-arm64 build/Overstack-x86_64
cp mac/Info.plist "$APP/Contents/Info.plist"
cp src/index.html src/style.css src/theme.js src/engine.js src/solver.js src/fourwide.js src/fourwide-panel.js src/drills.js src/practice.js src/effects.js src/ui.js "$APP/Contents/Resources/web/src/"
cp -R src/manual "$APP/Contents/Resources/web/src/"
cp assets/skin.png assets/logo.svg "$APP/Contents/Resources/web/assets/"
swift mac/icon.swift assets/logo.svg build/Overstack.iconset
iconutil -c icns build/Overstack.iconset -o "$APP/Contents/Resources/Overstack.icns"
rm -rf build/Overstack.iconset
cp LICENSE BRAND.md "$APP/Contents/Resources/"
codesign --force --sign - "$APP"
echo "Built $APP"
