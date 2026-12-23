#!/bin/bash
# Starts a simulator, installs the app and runs the test. Called inside the Firebase emulators.
set -euo pipefail

app="$PWD/build/ios/Build/Products/Release-iphonesimulator/TalinoQ.app"
results="$PWD/e2e/results"
device="${IPHONE:-iPhone 16}"
mkdir -p "$results"

xcrun simctl boot "$device" || true
xcrun simctl bootstatus "$device" -b
id=$(xcrun simctl list devices booted -j | node -p 'Object.values(JSON.parse(require("fs").readFileSync(0)).devices).flat()[0].udid')
xcrun simctl install "$id" "$app"

node e2e/firebase.mjs seed

root=$PWD
cd "$results"
status=0
run() { maestro --device "$id" test --debug-output "$results/debug" "$root/e2e/$1"; }
{ run iphone.yaml && run iphone-delete.yaml && node "$root/e2e/firebase.mjs" check-deleted; } || status=$?
xcrun simctl io "$id" screenshot last-screen.png || true
xcrun simctl spawn "$id" log show --last 10m --predicate 'process == "TalinoQ" AND messageType >= 16' > app.log 2>&1 || true
cp ~/Library/Logs/DiagnosticReports/TalinoQ* . 2>/dev/null || true
exit $status
