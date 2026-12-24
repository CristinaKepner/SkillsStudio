#!/bin/bash
# Run from the repository root after npm run build:ios on a macOS runner.
set -euo pipefail
: "${RUNNER_TEMP:?Set RUNNER_TEMP to an empty output directory}"
derived="$RUNNER_TEMP/DerivedData"
test -s ios/Web/index.html
plutil -lint ios/Info.plist ios/PrivacyInfo.xcprivacy

verify_app() {
  local app="$1"
  test -x "$app/SceneStudio"
  cmp ios/Web/index.html "$app/Web/index.html"
  plutil -lint "$app/PrivacyInfo.xcprivacy"
  test -s "$app/Assets.car"
}

step="${1:-all}"
case "$step" in
  all|archive|simulator|launch) ;;
  *) echo 'Expected archive, simulator, launch or all' >&2; exit 2 ;;
esac
if [[ "$step" == archive || "$step" == all ]]; then
  # Check the actual archive layout without reading any team's signing state.
  archive="$RUNNER_TEMP/SceneStudio.xcarchive"
  xcodebuild -quiet -project ios/SceneStudio.xcodeproj -scheme SceneStudio \
    -derivedDataPath "$derived" -configuration Release -sdk iphoneos \
    -destination 'generic/platform=iOS' -archivePath "$archive" \
    CODE_SIGNING_ALLOWED=NO archive
  verify_app "$archive/Products/Applications/SceneStudio.app"
  test -s "$archive/Info.plist"
  if [[ "$step" == archive ]]; then exit 0; fi
fi

# Choose an installed runtime. Never download another simulator in CI.
udid=$(xcrun simctl list devices available --json | python3 -c '
import json, re, sys
devices = json.load(sys.stdin)["devices"]
for runtime in sorted(devices, key=lambda s: tuple(map(int, re.findall(r"\d+", s))), reverse=True):
    if not runtime.endswith(".iOS-26") and ".iOS-26-" not in runtime:
        continue
    for device in devices[runtime]:
        if device["name"].startswith("iPhone") and device["isAvailable"]:
            print(device["udid"])
            sys.exit(0)
sys.exit("No iOS 26 iPhone simulator installed")
')
# The simulator uses Xcode's local ad-hoc signature without a development team.
sim_app="$derived/Build/Products/Debug-iphonesimulator/SceneStudio.app"
if [[ "$step" == simulator || "$step" == all ]]; then
  xcodebuild -quiet -project ios/SceneStudio.xcodeproj -scheme SceneStudio \
    -derivedDataPath "$derived" -configuration Debug -sdk iphonesimulator \
    -destination "platform=iOS Simulator,id=$udid" build
  verify_app "$sim_app"
  if [[ "$step" == simulator ]]; then exit 0; fi
fi
bundle_id=$(plutil -extract CFBundleIdentifier raw -o - "$sim_app/Info.plist")
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$sim_app"
launch=$(xcrun simctl launch "$udid" "$bundle_id")
pid=${launch##*: }
if ! [[ "$pid" =~ ^[1-9][0-9]*$ ]]; then
  echo "Simulator did not return an app PID" >&2
  exit 1
fi
# simctl launch can succeed even if the app crashes during startup.
sleep 6
kill -0 "$pid"
xcrun simctl io "$udid" screenshot "$RUNNER_TEMP/SceneStudio.png"
kill -0 "$pid"
test -s "$RUNNER_TEMP/SceneStudio.png"
ditto -c -k --keepParent "$sim_app" "$RUNNER_TEMP/SceneStudio-simulator.zip"
