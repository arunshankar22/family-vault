// Adds Firebase (needed for push notifications on Android) when google-services.json is present.
// Everything else lives in app.json.
// Also asks Google Play services to download the on-device text recognition model when the
// app is installed, so the first scan can be read straight away (the text never leaves the phone).
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withGradleProperties, AndroidConfig } = require('expo/config-plugins');

// Gemini Nano (ML Kit GenAI Prompt API, modules/on-device-ai) needs Android 8.0 (API 26) or later.
const withMinSdk26 = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === 'android.minSdkVersion'));
    c.modResults.push({ type: 'property', key: 'android.minSdkVersion', value: '26' });
    return c;
  });

const withOnDeviceTextModel = (config) =>
  withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'com.google.mlkit.vision.DEPENDENCIES', 'ocr');
    return c;
  });

// Google sign-in on iPhone needs the iOS client ID's reversed form as a URL scheme.
// Added only once the client IDs are in app.json (extra.auth), so builds work before that.
const withGoogleSignIn = (config) => {
  const iosClientId = config.extra?.auth?.googleIosClientId;
  if (!iosClientId) return config;
  const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace(/\.apps\.googleusercontent\.com$/, '')}`;
  return { ...config, plugins: [...(config.plugins ?? []), ['@react-native-google-signin/google-signin', { iosUrlScheme }]] };
};

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : null);
  const withFirebase = file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
  return withMinSdk26(withOnDeviceTextModel(withGoogleSignIn(withFirebase)));
};
