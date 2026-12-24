package expo.modules.isrinmobi

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS side: src/ads/inmobi.ts. Every call settles its promise exactly once and never throws. */
class IsrInMobiModule : Module() {
  private fun context() = appContext.currentActivity ?: appContext.reactContext

  override fun definition() = ModuleDefinition {
    Name("IsrInMobi")

    AsyncFunction("initialize") { accountId: String, ageRestricted: Boolean, promise: Promise ->
      val ctx = context()
      if (ctx == null || accountId.isBlank()) {
        promise.resolve(false)
      } else {
        InMobiBridge.init(ctx, accountId.trim(), ageRestricted) { ok -> promise.resolve(ok) }
      }
    }

    Function("status") {
      InMobiBridge.status()
    }

    Function("isReady") { kind: String ->
      InMobiBridge.isReady(kind)
    }

    AsyncFunction("load") { kind: String, placementId: String, promise: Promise ->
      val ctx = context()
      val id = placementId.trim().toLongOrNull()
      if (ctx == null || id == null) {
        promise.resolve(false)
      } else {
        InMobiBridge.load(ctx, kind, id) { ok -> promise.resolve(ok) }
      }
    }

    AsyncFunction("show") { kind: String, promise: Promise ->
      InMobiBridge.show(kind) { displayed, rewarded ->
        promise.resolve(mapOf("displayed" to displayed, "rewarded" to rewarded))
      }
    }
  }
}
