package expo.modules.isrdisplay

import android.app.Activity
import android.os.Build
import android.view.Display
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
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
        // 3.0.1: only a mode at the asked rate (90 on a 60/90/120 Hz phone). A faster mode would
        // not help: the game paces whole fractions of the refresh rate (see evenFps in
        // timestep.ts), so 90 FPS on a 120 Hz mode would run at 60 and only cost battery.
        val pick = modes.filter { Math.abs(it.refreshRate - hz) <= 2.0 }.minByOrNull { it.refreshRate }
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

  /**
   * 3.0.0 (17): full-screen game. Hides the status bar (notifications) and the navigation
   * buttons / gesture bar; a swipe from the edge shows them for a moment, then they hide again.
   * Platform APIs only (no extra libraries). Returns false when it could not be applied.
   */
  private fun immersive(on: Boolean): Boolean {
    val activity = appContext.currentActivity ?: return false
    return try {
      val window = activity.window ?: return false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val c = window.insetsController ?: return false
        val bars = WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars()
        if (on) {
          c.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          c.hide(bars)
        } else {
          c.show(bars)
        }
      } else {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = if (on) {
          View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        } else {
          View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        }
      }
      true
    } catch (e: Throwable) {
      false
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

    AsyncFunction("setImmersive") { on: Boolean ->
      immersive(on)
    }.runOnQueue(Queues.MAIN)
  }
}
