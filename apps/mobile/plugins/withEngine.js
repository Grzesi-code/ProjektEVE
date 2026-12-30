const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * EVE engine packaging tweaks:
 *  1. android:extractNativeLibs="true" — the OpenCode binary is shipped as
 *     jniLibs/arm64-v8a/libopencode.so and must be extracted to nativeLibraryDir
 *     so the app is allowed to exec it (Android 10+ W^X rule).
 *  2. android:usesCleartextTraffic="true" — the engine API is plain HTTP on
 *     127.0.0.1 (loopback only). No other cleartext host is used by EVE.
 */
module.exports = function withEngine(config) {
  return withAndroidManifest(config, (cfg) => {
    const application = cfg.modResults.manifest.application && cfg.modResults.manifest.application[0];
    if (application) {
      application.$['android:extractNativeLibs'] = 'true';
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });
};
