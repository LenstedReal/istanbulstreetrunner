// Play Console's "DEX code optimization" recommendation: release builds go through R8
// (unused code removed, dex optimized). Enabled through the template's own gradle flag
// (`android.enableMinifyInReleaseBuilds`), so nothing in build.gradle is patched.
// Resource shrinking stays off: it saves little here and can drop assets that are only
// referenced at runtime.
//
// To make sure nothing the game relies on gets renamed or stripped, the SDKs that are
// reached by reflection or from native code are kept whole. React Native already keeps
// every NativeModule; these rules are belt and braces for the rest.
const { withDangerousMod, withGradleProperties } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const MINIFY_KEY = "android.enableMinifyInReleaseBuilds";
const SHRINK_KEY = "android.enableShrinkResourcesInReleaseBuilds";

const RULES = `
# --- Istanbul Street Runner: keep everything the game talks to (added by plugins/withAndroidR8.js)
# RevenueCat (subscription, welcome keys)
-keep class com.revenuecat.** { *; }
-dontwarn com.revenuecat.**
# Google Mobile Ads + User Messaging Platform (ads, consent)
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.android.ump.** { *; }
-dontwarn com.google.android.gms.**
# Expo modules (audio, gl, secure store, image, font, splash, router) and the module registry
-keep class expo.modules.** { *; }
-keep class versioned.host.exp.exponent.** { *; }
# Community modules used by the game
-keep class io.invertase.googlemobileads.** { *; }
-keep class com.reactnativekeyboardcontroller.** { *; }
-keep class com.reactnativecommunity.asyncstorage.** { *; }
-keep class com.swmansion.** { *; }
-keep class com.th3rdwave.safeareacontext.** { *; }
-keep class com.reactnativevectoricons.** { *; }
# Hermes, JSI and the React bridge
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.react.** { *; }
-dontwarn com.facebook.**
# Kotlin metadata used by reflection-based module loading
-keep class kotlin.Metadata { *; }
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, SourceFile, LineNumberTable
# Optional classes some libraries reference but never ship (R8 would otherwise stop the build)
-dontwarn org.bouncycastle.**
-dontwarn org.conscrypt.**
-dontwarn org.openjsse.**
-dontwarn javax.annotation.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
-dontwarn com.google.errorprone.annotations.**
-dontwarn java.lang.invoke.StringConcatFactory
`;

function withR8Flags(config) {
  return withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter((item) => !(item.type === "property" && (item.key === MINIFY_KEY || item.key === SHRINK_KEY)));
    mod.modResults.push({ type: "property", key: MINIFY_KEY, value: "true" });
    mod.modResults.push({ type: "property", key: SHRINK_KEY, value: "false" });
    return mod;
  });
}

function withKeepRules(config) {
  return withDangerousMod(config, [
    "android",
    (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      if (!current.includes("withAndroidR8.js")) fs.writeFileSync(file, `${current.trimEnd()}\n${RULES}`);
      return mod;
    },
  ]);
}

module.exports = function withAndroidR8(config) {
  return withKeepRules(withR8Flags(config));
};
