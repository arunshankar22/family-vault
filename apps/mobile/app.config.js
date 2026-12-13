// Adds Firebase (needed for push notifications on Android) when google-services.json is present.
// Everything else lives in app.json.
// Also asks Google Play services to download the on-device text recognition model when the
// app is installed, so the first scan can be read straight away (the text never leaves the phone).
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

const withOnDeviceTextModel = (config) =>
  withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'com.google.mlkit.vision.DEPENDENCIES', 'ocr');
    return c;
  });

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : null);
  const withFirebase = file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
  return withOnDeviceTextModel(withFirebase);
};
