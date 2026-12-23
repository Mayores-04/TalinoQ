const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const googleServicesFile = path.join(__dirname, 'google-services.json');

  // google-services.json is git-ignored, so only reference it when it exists locally.
  if (config.android && !fs.existsSync(googleServicesFile)) {
    delete config.android.googleServicesFile;
  }

  return config;
};
