package expo.modules.isrinmobi;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.inmobi.ads.AdMetaInfo;
import com.inmobi.ads.InMobiAdRequestStatus;
import com.inmobi.ads.InMobiInterstitial;
import com.inmobi.ads.listeners.InterstitialAdEventListener;
import com.inmobi.sdk.InMobiSdk;
import com.inmobi.sdk.SdkInitializationListener;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Thin wrapper over the InMobi SDK for two full-screen placements: "rewarded" (revive and
 * music change) and "interstitial" (every third run). Everything runs on the main thread, as
 * the SDK asks. Written in Java to match the listener signatures of InMobi's own Java samples.
 */
final class InMobiBridge {
  interface Done {
    void done(boolean ok);
  }

  interface Shown {
    void shown(boolean displayed, boolean rewarded);
  }

  private static final class Slot {
    InMobiInterstitial ad;
    Done onLoad;
    Shown onShow;
    boolean displayed;
    boolean rewarded;
  }

  private static final Handler MAIN = new Handler(Looper.getMainLooper());
  private static final Map<String, Slot> SLOTS = new HashMap<>();
  private static boolean initialized;
  /** 3.0.1: the last answer of the SDK and of each placement, for the ad status in Settings. */
  private static final Map<String, String> STATUS = new ConcurrentHashMap<>();

  private InMobiBridge() {}

  static String status() {
    return "InMobi SDK: " + of("sdk", "not started")
        + "\nInMobi interstitial: " + of("interstitial", "not requested")
        + "\nInMobi rewarded: " + of("rewarded", "not requested");
  }

  private static String of(String key, String none) {
    String v = STATUS.get(key);
    return v == null ? none : v;
  }

  private static void note(String key, String value) {
    STATUS.put(key, value == null ? "error" : value);
  }

  static void main(Runnable r) {
    if (Looper.myLooper() == Looper.getMainLooper()) r.run();
    else MAIN.post(r);
  }

  private static Slot slot(String kind) {
    Slot s = SLOTS.get(kind);
    if (s == null) {
      s = new Slot();
      SLOTS.put(kind, s);
    }
    return s;
  }

  /** Age-restricted (children and teens): InMobi sends no device identifiers such as the AAID.
   *  Consent (TCF/GPP) is read by the SDK from the consent platform the game already runs. */
  static void init(final Context context, final String accountId, final boolean ageRestricted, final Done done) {
    main(() -> {
      try {
        InMobiSdk.setIsAgeRestricted(ageRestricted);
        if (initialized) {
          done.done(true);
          return;
        }
        InMobiSdk.init(context, accountId, (org.json.JSONObject) null, new SdkInitializationListener() {
          @Override
          public void onInitializationComplete(Error error) {
            initialized = error == null;
            note("sdk", initialized ? "initialized" : "error: " + error.getMessage());
            done.done(initialized);
          }
        });
      } catch (Throwable t) {
        note("sdk", "error: " + t.getMessage());
        done.done(false);
      }
    });
  }

  static boolean isReady(String kind) {
    Slot s = SLOTS.get(kind);
    try {
      return initialized && s != null && s.ad != null && s.onShow == null && s.ad.isReady();
    } catch (Throwable t) {
      return false;
    }
  }

  static void load(final Context context, final String kind, final long placementId, final Done done) {
    main(() -> {
      if (!initialized) {
        done.done(false);
        return;
      }
      final Slot s = slot(kind);
      try {
        if (s.ad != null && s.onShow == null && s.ad.isReady()) {
          done.done(true);
          return;
        }
        if (s.onLoad != null) {
          final Done earlier = s.onLoad;
          s.onLoad = ok -> {
            earlier.done(ok);
            done.done(ok);
          };
          return;
        }
        s.onLoad = done;
        note(kind, "requested");
        s.ad = new InMobiInterstitial(context, placementId, new Listener(kind));
        s.ad.load();
      } catch (Throwable t) {
        note(kind, "error: " + t.getMessage());
        finishLoad(kind, false);
      }
    });
  }

  static void show(final String kind, final Shown cb) {
    main(() -> {
      final Slot s = SLOTS.get(kind);
      if (!isReady(kind) || s == null) {
        cb.shown(false, false);
        return;
      }
      s.onShow = cb;
      s.displayed = false;
      s.rewarded = false;
      try {
        s.ad.show();
      } catch (Throwable t) {
        finishShow(kind);
      }
    });
  }

  private static void finishLoad(String kind, boolean ok) {
    Slot s = slot(kind);
    Done cb = s.onLoad;
    s.onLoad = null;
    if (!ok) s.ad = null;
    if (cb != null) cb.done(ok);
  }

  private static void finishShow(String kind) {
    Slot s = slot(kind);
    Shown cb = s.onShow;
    boolean displayed = s.displayed;
    boolean rewarded = s.rewarded;
    s.onShow = null;
    s.ad = null; // an InMobiInterstitial is shown once; the next ad is a new load
    if (cb != null) cb.shown(displayed, rewarded);
  }

  private static final class Listener extends InterstitialAdEventListener {
    private final String kind;

    Listener(String kind) {
      this.kind = kind;
    }

    @Override
    public void onAdLoadSucceeded(InMobiInterstitial ad, AdMetaInfo info) {
      boolean ready;
      try {
        ready = ad.isReady();
      } catch (Throwable t) {
        ready = false;
      }
      note(kind, ready ? "loaded" : "loaded but not ready");
      finishLoad(kind, ready);
    }

    @Override
    public void onAdLoadFailed(InMobiInterstitial ad, InMobiAdRequestStatus status) {
      note(kind, "error: " + (status == null ? "no reason given" : status.getMessage()));
      finishLoad(kind, false);
    }

    @Override
    public void onAdDisplayed(InMobiInterstitial ad, AdMetaInfo info) {
      slot(kind).displayed = true;
    }

    @Override
    public void onAdDisplayFailed(InMobiInterstitial ad) {
      finishShow(kind);
    }

    @Override
    public void onRewardsUnlocked(InMobiInterstitial ad, Map<Object, Object> rewards) {
      slot(kind).rewarded = true;
    }

    @Override
    public void onAdDismissed(InMobiInterstitial ad) {
      finishShow(kind);
    }
  }
}
