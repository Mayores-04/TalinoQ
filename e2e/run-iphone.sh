#!/bin/bash
# Starts a simulator, installs the app and runs one test. Called inside the Firebase emulators.
# Usage: bash e2e/run-iphone.sh iphone | iphone-delete
set -euo pipefail

test=$1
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

# Maestro can hang when the simulator stops answering, so it gets a time limit. On a busy Mac
# it sometimes cannot start at all, and only then is it started again.
for attempt in 1 2; do
  status=0
  perl -e 'alarm shift; exec @ARGV' 900 maestro --device "$id" test --test-output-dir "$results" \
    --debug-output "$results/debug" --flatten-debug-output "$root/e2e/$test.yaml" 2>&1 \
    | tee "$results/maestro-$attempt.txt" || status=$?
  grep -q "iOS driver not ready in time" "$results/maestro-$attempt.txt" || break
done
if [ "$status" = 0 ] && [ "$test" = iphone-delete ]; then
  node e2e/firebase.mjs check-deleted || status=$?
fi
xcrun simctl io "$id" screenshot "$results/last-screen.png" || true
cp ~/Library/Logs/DiagnosticReports/TalinoQ* "$results" 2>/dev/null || true
exit $status
