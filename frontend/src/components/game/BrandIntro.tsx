import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { Image } from "expo-image";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";

import { storage } from "@/src/utils/storage";

/** Length of the LenstedReal brand film (assets/intro/brand.webp + brand.mp3). */
export const BRAND_MS = 10_733;
const SEEN_KEY = "brand_intro_seen";
/** If the picture cannot be decoded, the film still ends on time. */
const LOAD_FALLBACK_MS = 1500;

interface Props {
  /** Sound setting from the profile; null while the profile is still loading. */
  soundOn: boolean | null;
  onDone: () => void;
}

/**
 * 3.0.0 opening: the LenstedReal brand film, always first. Shown in full on the first launch;
 * from the second launch it can be skipped with a tap. Picture (animated WebP) and sound (mp3)
 * start together when the picture is ready, so they stay in step.
 */
export function BrandIntro({ soundOn, onDone }: Props) {
  const [canSkip, setCanSkip] = useState(false);
  const started = useRef(false);
  const done = useRef(false);
  const player = useRef<AudioPlayer | null>(null);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundRef = useRef(soundOn);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    if (endTimer.current) clearTimeout(endTimer.current);
    try {
      player.current?.pause();
      player.current?.remove();
    } catch {
      /* already released */
    }
    player.current = null;
    void storage.setItem(SEEN_KEY, true);
    onDone();
  }, [onDone]);

  const start = useCallback(() => {
    if (started.current || done.current) return;
    started.current = true;
    if (soundRef.current !== false) {
      try {
        const p = createAudioPlayer(require("../../../assets/intro/brand.mp3"));
        p.volume = 0.9;
        p.play();
        player.current = p;
      } catch {
        // No sound on this device: the picture still plays.
      }
    }
    endTimer.current = setTimeout(finish, BRAND_MS + 150);
  }, [finish]);

  useEffect(() => {
    void storage.getItem<boolean>(SEEN_KEY, false).then((seen) => setCanSkip(seen === true));
    const fallback = setTimeout(start, LOAD_FALLBACK_MS);
    return () => {
      clearTimeout(fallback);
      if (endTimer.current) clearTimeout(endTimer.current);
      try {
        player.current?.remove();
      } catch {
        /* already released */
      }
    };
  }, [start]);

  // Sound turned off in settings while the film plays (profile loaded late).
  useEffect(() => {
    soundRef.current = soundOn;
    if (soundOn === false && player.current) {
      try {
        player.current.pause();
      } catch {
        /* already released */
      }
    }
  }, [soundOn]);

  return (
    <Animated.View exiting={FadeOut.duration(450)} style={styles.root} testID="brand-intro">
      <Pressable style={styles.fill} onPress={canSkip ? finish : undefined} disabled={!canSkip} accessibilityLabel="LenstedReal">
        <Image
          source={require("../../../assets/intro/brand.webp")}
          style={styles.fill}
          contentFit="contain"
          autoplay
          cachePolicy="memory"
          onLoad={start}
          onError={start}
          transition={0}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#000", zIndex: 30, elevation: 30 },
  fill: { flex: 1, width: "100%", height: "100%", backgroundColor: "#000" },
});
