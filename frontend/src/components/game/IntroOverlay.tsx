import { Image } from "expo-image";
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useT } from "@/src/i18n";
import { makeStyles } from "@/src/theme";
import { fonts, radius, spacing } from "@/src/tokens";

/** 3.0.0: after the brand film, never shorter than 15 s (the server keeps waking meanwhile)… */
const MIN_MS = 15_000;
/** …and never longer than 20 s, even when the server is still asleep (runs are then queued). */
const MAX_MS = 20_000;
const TIP_MS = 2200;
const TIPS = [
  "intro.loadingCity",
  "intro.loadingLand",
  "intro.loadingRunner",
  "intro.loadingStreets",
  "intro.loadingGalata",
  "intro.loadingSea",
  "intro.loadingGulls",
  "intro.loadingTram",
  "intro.loadingSimit",
  "intro.loadingDistricts",
  "intro.loadingBalat",
  "intro.loadingKadikoy",
  "intro.loadingSultanahmet",
  "intro.loadingLights",
  "intro.loadingServer",
  "intro.almost",
] as const;

interface Props {
  /** The brand film is over: the loading screen starts counting. */
  active: boolean;
  /** The 3D scene and the profile are ready. */
  ready: boolean;
  /** The server answered (account connected and a run session waiting), or there is nothing to wait for. */
  serverReady: boolean;
  /** The server is waking up (free plan, about a minute). */
  waking: boolean;
  onDone: () => void;
}

/**
 * Loading screen after the brand film: logo, progress bar and rotating lines about the city being
 * built. It stays 8–20 s, which gives Render's free plan time to wake up, so the first run already
 * has a server session and goes straight to the world leaderboard.
 */
export function IntroOverlay({ active, ready, serverReady, waking, onDone }: Props) {
  const styles = useStyles();
  const t = useT();
  const start = useRef(0);
  const [tip, setTip] = useState(0);
  const logo = useSharedValue(0);
  const pulse = useSharedValue(1);
  const progress = useSharedValue(0);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!active) return;
    start.current = Date.now();
    logo.set(withSpring(1, { damping: 12, stiffness: 120 }));
    pulse.set(withDelay(600, withRepeat(withSequence(withTiming(1.04, { duration: 700, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) })), -1)));
    // Slow fill while loading; it is pushed to 100 % when everything is ready.
    progress.set(withTiming(0.9, { duration: MAX_MS, easing: Easing.out(Easing.cubic) }));
    const tipTimer = setInterval(() => setTip((i) => Math.min(i + 1, TIPS.length - 1)), TIP_MS);
    return () => {
      clearInterval(tipTimer);
    };
  }, [active, logo, pulse, progress]);

  useEffect(() => {
    if (!active || doneRef.current || !start.current) return;
    const elapsed = Date.now() - start.current;
    const allReady = ready && serverReady;
    const wait = allReady ? Math.max(MIN_MS - elapsed, 0) : Math.max(MAX_MS - elapsed, 0);
    const timer = setTimeout(() => {
      doneRef.current = true;
      progress.set(withTiming(1, { duration: 400 }));
      setTimeout(() => onDoneRef.current(), 500);
    }, wait);
    return () => clearTimeout(timer);
  }, [active, ready, serverReady, progress]);

  // Hard limit, set once when the screen becomes active: the menu opens after 20 s whatever the
  // server, the account or the 3D scene are doing (runs are then queued for the leaderboard).
  useEffect(() => {
    if (!active) return;
    const hard = setTimeout(() => {
      if (doneRef.current) return;
      doneRef.current = true;
      onDoneRef.current();
    }, MAX_MS + 1500);
    return () => clearTimeout(hard);
  }, [active]);

  // The last lines wait for the server when it is still waking.
  const key = waking && !serverReady && tip >= TIPS.length - 2 ? "intro.loadingWaking" : TIPS[tip];

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logo.get(),
    transform: [{ translateY: (1 - logo.get()) * -60 }, { scale: logo.get() * pulse.get() }],
  }));
  const barStyle = useAnimatedStyle(() => ({ width: `${Math.round(progress.get() * 100)}%` }));

  return (
    <Animated.View exiting={FadeOut.duration(400)} style={styles.root} testID="intro-overlay">
      <Animated.View style={[styles.logoWrap, logoStyle]}>
        <Image source={require("../../../assets/images/icon.png")} style={styles.logo} contentFit="contain" />
      </Animated.View>
      <Text style={styles.title} testID="intro-title">
        {t("menu.titleTop")}
        {"\n"}
        {t("menu.titleBottom")}
      </Text>
      <View style={styles.bottom}>
        <View style={styles.track} testID="intro-progress">
          <Animated.View style={[styles.fill, barStyle]} />
        </View>
        <Text style={styles.tip} testID="intro-tip">
          {t(key)}
        </Text>
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    // Black like the brand film before it, so there is no flash between the two.
    backgroundColor: "#000",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xl,
  },
  logoWrap: { width: 160, height: 160, borderRadius: 36, overflow: "hidden" },
  logo: { width: 160, height: 160 },
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 52, paddingTop: 4, includeFontPadding: true, color: colors.onSurfaceInverse, textAlign: "center", letterSpacing: 1 },
  bottom: { position: "absolute", bottom: 72, left: spacing.xxl, right: spacing.xxl, alignItems: "center", gap: spacing.md },
  track: { width: "100%", height: 10, borderRadius: radius.pill, backgroundColor: colors.hudShadow, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.brandPrimary },
  tip: { fontFamily: fonts.textBold, fontSize: 13, color: colors.muted, textAlign: "center" },
}));
