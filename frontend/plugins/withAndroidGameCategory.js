// Declares the app as a game (android:appCategory="game") on the <application> element.
// Apps that target Android 16 lose their portrait lock on tablets and foldables (screens
// 600 dp and wider); games are exempt, so the runner keeps its portrait screen there,
// as it does on phones. Phones are not affected either way.
const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withAndroidGameCategory(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application && mod.modResults.manifest.application[0];
    if (app) {
      app.$ = app.$ || {};
      app.$["android:appCategory"] = "game";
    }
    return mod;
  });
};
