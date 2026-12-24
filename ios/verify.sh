#!/bin/bash
# Run from the repository root after npm run build:ios on a macOS runner.
set -euo pipefail
: "${RUNNER_TEMP:?Set RUNNER_TEMP to an empty output directory}"
derived="$RUNNER_TEMP/DerivedData"
test -s ios/Web/index.html
plutil -lint ios/Info.plist ios/PrivacyInfo.xcprivacy

build_app() {
  local configuration="$1" sdk="$2" destination="$3"
  shift 3
  xcodebuild -quiet -project ios/SceneStudio.xcodeproj -scheme SceneStudio \
    -derivedDataPath "$derived" -configuration "$configuration" \
    -sdk "$sdk" -destination "$destination" "$@" build
  local app="$derived/Build/Products/$configuration-$sdk/SceneStudio.app"
  test -x "$app/SceneStudio"
  cmp ios/Web/index.html "$app/Web/index.html"
  plutil -lint "$app/PrivacyInfo.xcprivacy"
  test -s "$app/Assets.car"
}

build_app Release iphoneos 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO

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
build_app Debug iphonesimulator "platform=iOS Simulator,id=$udid"
sim_app="$derived/Build/Products/Debug-iphonesimulator/SceneStudio.app"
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
