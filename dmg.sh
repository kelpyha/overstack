#!/bin/sh
# Packages build/Overstack-<version>.dmg for people who don't want to build it.
# Only files tracked by git go in, so local-only extras are never distributed.
set -eu
cd "$(dirname "$0")"
VERSION=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' mac/Info.plist)
DMG="build/Overstack-$VERSION.dmg"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/source" "$WORK/disk"
git ls-files -z | xargs -0 -I{} rsync -R "{}" "$WORK/source/"
(cd "$WORK/source" && ./build.sh)
cp -R "$WORK/source/build/Overstack.app" "$WORK/disk/"
ln -s /Applications "$WORK/disk/Applications"
cp LICENSE "$WORK/disk/License.txt"
cat > "$WORK/disk/Read me first.txt" <<'TXT'
1. Drag Overstack onto the Applications folder.
2. Open it. macOS will block it the first time, because it is not notarized by Apple.
3. Open System Settings > Privacy & Security, scroll down, and click "Open Anyway".
   (On macOS 13 or 14 you can instead right-click the app and choose Open.)

Source code: https://github.com/kelpyha/overstack
TXT
mkdir -p build
rm -f "$DMG"
hdiutil create -quiet -volname Overstack -srcfolder "$WORK/disk" -format UDZO "$DMG"
echo "Packaged $DMG"
