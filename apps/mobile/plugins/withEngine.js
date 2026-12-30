const { withAndroidManifest, withGradleProperties } = require('@expo/config-plugins');

/**
 * EVE engine packaging tweaks:
 *  1. expo.useLegacyPackaging=true — AGP then extracts native libraries (including
 *     jniLibs/arm64-v8a/libopencode.so) into nativeLibraryDir so the app is allowed
 *     to exec the OpenCode binary (Android 10+ W^X rule). Setting extractNativeLibs
 *     directly in the manifest is rejected by AGP 9.
 *  2. android:usesCleartextTraffic="true" — the engine API is plain HTTP on
 *     127.0.0.1 (loopback only). No other cleartext host is used by EVE.
 */
module.exports = function withEngine(config) {
  config = withAndroidManifest(config, (cfg) => {
    const application = cfg.modResults.manifest.application && cfg.modResults.manifest.application[0];
    if (application) {
      delete application.$['android:extractNativeLibs'];
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });

  config = withGradleProperties(config, (cfg) => {
    const key = 'expo.useLegacyPackaging';
    const props = cfg.modResults;
    const existing = props.find((p) => p.type === 'property' && p.key === key);
    if (existing) existing.value = 'true';
    else props.push({ type: 'property', key, value: 'true' });
    return cfg;
  });

  return config;
};
