// react-native-libsodium 1.7 installs itself through the old React Native bridge (RCTCxxBridge),
// which no longer exists on iOS in Expo SDK 58 (New Architecture, bridgeless), so the iOS build
// fails to compile. iOS uses the pure-JS libsodium-compatible crypto instead (see src/lib/crypto.ts).
// Android keeps the native module.
module.exports = {
  dependencies: {
    'react-native-libsodium': { platforms: { ios: null } },
  },
};
