#!/bin/bash
# Makes the App Store version. "archive" builds it for real phones; "upload" signs it and sends it to TestFlight.
# Signing happens in Apple's cloud with an App Store Connect key, so no certificate is kept anywhere.
set -eo pipefail
cd "$(dirname "$0")/.."
A=build/Bookbao.xcarchive APP=$A/Products/Applications/Bookbao.app
if [ "$1" = archive ]; then
  xcodebuild -project Bookbao.xcodeproj -scheme Bookbao -configuration Release -destination 'generic/platform=iOS' -derivedDataPath build/release \
    -archivePath $A CURRENT_PROJECT_VERSION="${BUILD:-1}" CODE_SIGNING_ALLOWED=NO archive | tee archive.log | grep -E 'error:|warning:|ARCHIVE'
  /usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' -c 'Print CFBundleShortVersionString' -c 'Print CFBundleVersion' $APP/Info.plist
  if grep -aq BAO_TEST_SERVER $APP/Bookbao; then echo 'error: the test sign-in is in the App Store version'; exit 1; fi
  exit
fi
: "${ASC_KEY_ID:?missing}" "${ASC_ISSUER_ID:?missing}" "${ASC_KEY_P8:?missing}" "${APPLE_TEAM_ID:?missing}"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
umask 077; printf '%s\n' "$ASC_KEY_P8" > "$W/key.p8"
# the permissions the app asks for have to be inside before Apple's cloud signs it for real
ID=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' $APP/Info.plist)
cp Config/Bookbao.entitlements "$W/app.entitlements"
/usr/libexec/PlistBuddy -c "Add :application-identifier string $APPLE_TEAM_ID.$ID" -c "Add :com.apple.developer.team-identifier string $APPLE_TEAM_ID" "$W/app.entitlements"
codesign --force --sign - --entitlements "$W/app.entitlements" $APP
cat > "$W/options.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string><key>destination</key><string>upload</string>
<key>signingStyle</key><string>automatic</string><key>teamID</key><string>$APPLE_TEAM_ID</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
P
xcodebuild -exportArchive -archivePath $A -exportPath "$W/out" -exportOptionsPlist "$W/options.plist" -allowProvisioningUpdates \
  -authenticationKeyPath "$W/key.p8" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
