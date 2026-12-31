const { withAppBuildGradle } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * EVE release signing.
 *
 * `expo prebuild` regenerates `apps/mobile/android`, so the release keystore cannot live only in
 * the generated `build.gradle`. This plugin re-injects the signing config on every prebuild:
 *
 *  1. it looks for `keystore.properties` next to the generated `android/` directory
 *     (gitignored; not in the repo — see the maintainer's local docs/RELEASE-SIGNING.md),
 *  2. when the file exists it adds a `release` signing config and points
 *     `buildTypes.release.signingConfig` at it,
 *  3. when it does not exist the build stays on the debug keystore (safe for CI/contributors).
 *
 * The keystore and its password never enter git: `.gitignore` covers `*.keystore`, `keystore/`
 * and `keystore.properties`.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    const androidDir = path.join(cfg.modRequest.projectRoot, 'apps', 'mobile', 'android');
    const propsPath = path.join(androidDir, 'keystore.properties');
    if (!fs.existsSync(propsPath)) return cfg;

    let gradle = cfg.modContents;
    if (gradle.includes('eveKeystoreProps')) return cfg;

    const injection = `
    // EVE release signing (injected by apps/mobile/plugins/withReleaseSigning.js)
    def eveKeystoreProps = rootProject.file('keystore.properties')
    if (eveKeystoreProps.exists()) {
        def props = new Properties()
        eveKeystoreProps.withInputStream { props.load(it) }
        android.signingConfigs.create('release') {
            storeFile rootProject.file(props.getProperty('storeFile'))
            storePassword props.getProperty('storePassword')
            keyAlias props.getProperty('keyAlias')
            keyPassword props.getProperty('keyPassword')
        }
    }
`;

    // Add the release signing config right after the existing signingConfigs block …
    gradle = gradle.replace(
      /(    signingConfigs \{[\s\S]*?\n    \}\n)/,
      (_match, block) => `${block}${injection}`,
    );
    // … and make the release build type use it when the keystore is present.
    gradle = gradle.replace(
      /(\n        release \{\n)([^}]*?signingConfig signingConfigs\.debug)/,
      (_match, head, body) =>
        `${head}${body.replace(
          'signingConfig signingConfigs.debug',
          'signingConfig eveKeystoreProps.exists() ? signingConfigs.release : signingConfigs.debug',
        )}`,
    );

    cfg.modContents = gradle;
    return cfg;
  });
};
