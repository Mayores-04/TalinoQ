const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// talinoq-release-signing';

// Settings come from .env (git-ignored) or ~/.gradle/gradle.properties, and are never written here.
// Without TALINOQ_STORE_FILE, release builds keep using the debug key, which is only for testing.
const READ_SETTINGS = `${MARKER}
def talinoqEnv = new Properties()
def talinoqEnvFile = rootProject.file('../.env')
if (talinoqEnvFile.exists()) {
    talinoqEnvFile.withReader('UTF-8') { talinoqEnv.load(it) }
}
def talinoqSetting = { name ->
    talinoqEnv.getProperty(name, '').trim().replaceAll(/^["']|["']$/, '') ?: findProperty(name)
}

`;

const SIGNING_CONFIG = `
        if (talinoqSetting('TALINOQ_STORE_FILE')) {
            release {
                storeFile file(talinoqSetting('TALINOQ_STORE_FILE'))
                storePassword talinoqSetting('TALINOQ_STORE_PASSWORD')
                keyAlias talinoqSetting('TALINOQ_KEY_ALIAS')
                keyPassword talinoqSetting('TALINOQ_STORE_PASSWORD')
            }
        }`;

function addReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) {
    return gradle;
  }

  const withConfig = gradle
    .replace(/^android \{/m, (match) => `${READ_SETTINGS}${match}`)
    .replace(/signingConfigs \{/, (match) => `${match}${SIGNING_CONFIG}`);
  const signed = withConfig.replace(
    /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
    "$1signingConfig talinoqSetting('TALINOQ_STORE_FILE') ? signingConfigs.release : signingConfigs.debug"
  );

  if (!withConfig.includes(SIGNING_CONFIG) || signed === withConfig) {
    throw new Error('withReleaseSigning: android/app/build.gradle has an unexpected layout.');
  }

  return signed;
}

module.exports = (config) =>
  withAppBuildGradle(config, (gradleConfig) => {
    gradleConfig.modResults.contents = addReleaseSigning(gradleConfig.modResults.contents);
    return gradleConfig;
  });
module.exports.addReleaseSigning = addReleaseSigning;
