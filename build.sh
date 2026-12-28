#!/bin/sh
# Builds build/Overstack.app. Needs only the Xcode command line tools.
set -eu
cd "$(dirname "$0")"
APP=build/Overstack.app
rm -rf "$APP" build/Overstack.iconset
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web/src" "$APP/Contents/Resources/web/assets"
swiftc -O mac/main.swift -o "$APP/Contents/MacOS/Overstack"
cp mac/Info.plist "$APP/Contents/Info.plist"
cp src/index.html src/style.css src/theme.js src/engine.js src/solver.js src/fourwide.js src/fourwide-panel.js src/drills.js src/practice.js src/effects.js src/ui.js "$APP/Contents/Resources/web/src/"
cp -R src/manual "$APP/Contents/Resources/web/src/"
cp assets/skin.png assets/logo.svg "$APP/Contents/Resources/web/assets/"
swift mac/icon.swift assets/logo.svg build/Overstack.iconset
iconutil -c icns build/Overstack.iconset -o "$APP/Contents/Resources/Overstack.icns"
rm -rf build/Overstack.iconset
codesign --force --sign - "$APP"
echo "Built $APP"
