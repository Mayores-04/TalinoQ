#!/bin/bash
# Starts a simulator, installs the app and runs the test. Called inside the Firebase emulators.
set -euo pipefail

root=$PWD
app="$root/build/ios/Build/Products/Release-iphonesimulator/TalinoQ.app"
results="$root/e2e/results"
mkdir -p "$results"

# iOS 18 simulators can run Intel apps on Apple silicon.
id=$(xcrun simctl list devices available -j | node -p '
  const { devices } = JSON.parse(require("fs").readFileSync(0));
  const runtime = Object.keys(devices).filter((name) => name.includes("iOS-18") && devices[name].length).sort().at(-1);
  devices[runtime].find((device) => device.name === "iPhone 16").udid')
echo "Simulator $id"
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b > /dev/null
xcrun simctl install "$id" "$app"

node e2e/firebase.mjs seed

# Maestro can hang when the simulator stops answering, so each run gets a time limit.
run() {
  perl -e 'alarm shift; exec @ARGV' 900 maestro --device "$id" test \
    --test-output-dir "$results" --debug-output "$results/debug" --flatten-debug-output "$root/e2e/$1"
}

status=0
{ run iphone.yaml && run iphone-delete.yaml && node e2e/firebase.mjs check-deleted; } || status=$?
xcrun simctl io "$id" screenshot "$results/last-screen.png" || true
cp ~/Library/Logs/DiagnosticReports/TalinoQ* "$results" 2>/dev/null || true
exit $status
