#!/usr/bin/env node
// EAS Build hook: runs after npm install, before expo prebuild + pod install.
// Patches RNIap.podspec to remove the RCT-Folly dependency which no longer
// exists as a standalone pod in React Native 0.76+ New Architecture.
const fs = require('fs');
const path = require('path');

const rniapPodspecPath = path.join(__dirname, 'node_modules', 'react-native-iap', 'RNIap.podspec');

console.log('[eas-build-post-install] Checking RNIap.podspec at:', rniapPodspecPath);
console.log('[eas-build-post-install] File exists:', fs.existsSync(rniapPodspecPath));

if (!fs.existsSync(rniapPodspecPath)) {
  console.error('[eas-build-post-install] ERROR: RNIap.podspec not found — skipping patch');
  process.exit(0);
}

const original = fs.readFileSync(rniapPodspecPath, 'utf8');
console.log('[eas-build-post-install] RNIap.podspec length:', original.length);
console.log('[eas-build-post-install] RNIap.podspec content:\n' + original);

// Remove all lines containing RCT-Folly
const patched = original.replace(/^[^\n]*['"]RCT-Folly['"][^\n]*\n?/gm, '');

if (patched === original) {
  console.warn('[eas-build-post-install] WARNING: No RCT-Folly line found in RNIap.podspec');
  console.warn('[eas-build-post-install] Trying broader search...');
  const lines = original.split('\n');
  lines.forEach((line, i) => {
    if (line.toLowerCase().includes('folly')) {
      console.log(`  Line ${i + 1}: ${line}`);
    }
  });
} else {
  fs.writeFileSync(rniapPodspecPath, patched, 'utf8');
  console.log('[eas-build-post-install] SUCCESS: Patched RNIap.podspec — removed RCT-Folly dependency');
  console.log('[eas-build-post-install] Patched content:\n' + patched);
}
