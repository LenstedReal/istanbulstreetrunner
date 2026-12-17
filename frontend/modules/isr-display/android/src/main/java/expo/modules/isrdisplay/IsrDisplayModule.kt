package expo.modules.isrdisplay

import android.app.Activity
import android.os.Build
import android.view.Display
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS side: src/display.ts. Android draws an app at the rate of the display mode its window
 * asks for; many 90/120 Hz phones keep apps at 60 Hz unless the window prefers a faster mode.
 * Every function catches everything and returns a neutral value: it must never crash the game.
 */
class IsrDisplayModule : Module() {
  private fun display(activity: Activity): Display? = try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display
    else @Suppress("DEPRECATION") activity.windowManager.defaultDisplay
  } catch (e: Throwable) {
    null
  }

  /** Modes with the current resolution (a refresh change must not change the resolution). */
  private fun sameSizeModes(d: Display): List<Display.Mode> {
    val cur = d.mode
    return d.supportedModes.filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
  }

  private fun rates(): List<Double> {
    val activity = appContext.currentActivity ?: return emptyList()
    return try {
      val d = display(activity) ?: return emptyList()
      sameSizeModes(d).map { it.refreshRate.toDouble() }.distinct().sorted()
    } catch (e: Throwable) {
      emptyList()
    }
  }

  /** hz <= 0 gives the choice back to the system. Returns the refresh rate asked for (0 = system). */
  private fun prefer(hz: Double): Double {
    val activity = appContext.currentActivity ?: return 0.0
    return try {
      val window = activity.window ?: return 0.0
      val attrs = window.attributes
      var chosen = 0.0
      if (hz <= 0.0) {
        attrs.preferredDisplayModeId = 0
        attrs.preferredRefreshRate = 0f
      } else {
        val d = display(activity) ?: return 0.0
        val modes = sameSizeModes(d)
        // The slowest mode that reaches the target (90 on a 60/90/120 Hz phone), else the fastest.
        val pick = modes.filter { it.refreshRate >= hz - 1.0 }.minByOrNull { it.refreshRate }
          ?: modes.maxByOrNull { it.refreshRate }
        attrs.preferredDisplayModeId = pick?.modeId ?: 0
        attrs.preferredRefreshRate = pick?.refreshRate ?: 0f
        chosen = pick?.refreshRate?.toDouble() ?: 0.0
      }
      window.attributes = attrs
      chosen
    } catch (e: Throwable) {
      0.0
    }
  }

  override fun definition() = ModuleDefinition {
    Name("IsrDisplay")

    AsyncFunction("refreshRates") {
      rates()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("preferRefreshRate") { hz: Double ->
      prefer(hz)
    }.runOnQueue(Queues.MAIN)
  }
}
