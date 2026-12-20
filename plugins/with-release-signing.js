/**
 * Signs the Android release build with the app's own key, so every APK handed out carries the
 * same signature and installs over the previous one (an APK signed with another key cannot).
 *
 * The key and its password stay outside the repo, in ~/.config/botany-sync/android/. The build
 * reads them as Gradle properties (botanyStoreFile, botanyStorePassword, botanyKeyAlias,
 * botanyKeyPassword), which scripts/build-android.sh loads from signing.env there.
 * Without them the release APK comes out unsigned, so it cannot be installed by mistake with the
 * shared debug key that the generated project uses otherwise.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// Botany release key (plugins/with-release-signing.js)';

const SIGNING_CONFIG = `
        ${MARKER}
        release {
            if (project.hasProperty('botanyStoreFile')) {
                storeFile file(project.property('botanyStoreFile'))
                storePassword project.property('botanyStorePassword')
                keyAlias project.property('botanyKeyAlias')
                keyPassword project.property('botanyKeyPassword')
            }
        }`;

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let gradle = mod.modResults.contents;
    if (gradle.includes(MARKER)) return mod;

    const signingConfigs = /signingConfigs\s*\{/;
    if (!signingConfigs.test(gradle)) throw new Error('with-release-signing: no signingConfigs block in android/app/build.gradle');
    gradle = gradle.replace(signingConfigs, (match) => match + SIGNING_CONFIG);

    const releaseSigning = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (!releaseSigning.test(gradle)) throw new Error('with-release-signing: release build type no longer signs with signingConfigs.debug');
    gradle = gradle.replace(releaseSigning, "$1signingConfig project.hasProperty('botanyStoreFile') ? signingConfigs.release : null");

    mod.modResults.contents = gradle;
    return mod;
  });
}

module.exports = withReleaseSigning;
