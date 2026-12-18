import { Asset } from "expo-asset";
import { Image } from "expo-image";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { hideSplash } from "@/src/splash";
import { storage } from "@/src/utils/storage";

/** Length of the LenstedReal brand film (assets/intro/brand.mp4, 10.73 s). */
export const BRAND_MS = 10_733;
const SEEN_KEY = "brand_intro_seen";
/** The film must be playing this long after the screen opens, or the still logo is shown instead. */
const START_TIMEOUT_MS = 4000;
/**
 * Hard limit: whatever happens (no video decoder, a WebView error, a slow phone), the game moves on
 * after this. Set once when the screen opens and never reset by re-renders.
 */
const HARD_LIMIT_MS = START_TIMEOUT_MS + BRAND_MS + 1500;
/** Still logo when the film cannot play: shown for this long. */
const STILL_MS = 3000;

interface Props {
  /** Sound setting from the profile; null while the profile is still loading (sound on). */
  soundOn: boolean | null;
  onDone: () => void;
}

const page = (src: string, muted: boolean) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain;background:#000}</style>
</head><body><video id="v" src="${src}" playsinline webkit-playsinline preload="auto" ${muted ? "muted" : ""}></video>
<script>
var v=document.getElementById('v');
function s(m){try{window.ReactNativeWebView.postMessage(m)}catch(e){}}
v.addEventListener('playing',function(){s('playing')});
v.addEventListener('ended',function(){s('ended')});
v.addEventListener('error',function(){s('error')});
function go(){var p=v.play();if(p&&p.catch)p.catch(function(){v.muted=true;v.play().catch(function(){s('error')})})}
go();
</script></body></html>`;

/**
 * 3.0.0 opening: the LenstedReal brand film (the original MP4, hardware-decoded by the system
 * WebView), always first. First launch: shown in full; later launches: a tap skips it.
 * It can never hold the game: if the film does not start within 4 s, the still logo is shown for
 * 3 s instead, and a hard limit ends the screen in any case.
 */
export function BrandIntro({ soundOn, onDone }: Props) {
  const [uri, setUri] = useState<string | null>(null);
  const [still, setStill] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const done = useRef(false);
  const playing = useRef(false);
  const onDoneRef = useRef(onDone);
  /** Sound choice when the film starts; a later "off" mutes the running film. */
  const [mutedAtStart] = useState(() => soundOn === false);
  const webRef = useRef<WebView>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const finishRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    if (soundOn === false) webRef.current?.injectJavaScript("try{document.getElementById('v').muted=true}catch(e){};true;");
  }, [soundOn]);

  // Everything below runs once: re-renders of the parent never restart or cancel the timers.
  useEffect(() => {
    const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
    const finish = () => {
      hideSplash();
      if (done.current) return;
      done.current = true;
      void storage.setItem(SEEN_KEY, true);
      onDoneRef.current();
    };
    const showStill = () => {
      if (done.current || playing.current) return;
      hideSplash();
      setStill(true);
      later(finish, STILL_MS);
    };
    finishRef.current = finish;
    later(finish, HARD_LIMIT_MS);
    later(showStill, START_TIMEOUT_MS);
    void storage.getItem<boolean>(SEEN_KEY, false).then((seen) => {
      if (seen === true) setCanSkip(true);
    });
    void (async () => {
      try {
        const asset = Asset.fromModule(require("../../../assets/intro/brand.mp4"));
        await asset.downloadAsync();
        const local = asset.localUri ?? asset.uri;
        if (local && !done.current) setUri(local);
        else showStill();
      } catch {
        showStill();
      }
    })();
    const list = timers.current;
    return () => {
      list.forEach(clearTimeout);
    };
  }, []);

  const onMessage = (e: WebViewMessageEvent) => {
    const m = e.nativeEvent.data;
    if (m === "playing") {
      playing.current = true;
      hideSplash();
      // The film is running: it ends on its own 'ended' event, or at film length + a margin.
      timers.current.push(setTimeout(() => finishRef.current(), BRAND_MS + 800));
    } else if (m === "ended") finishRef.current();
    else if (m === "error" && !playing.current) {
      hideSplash();
      setStill(true);
      timers.current.push(setTimeout(() => finishRef.current(), STILL_MS));
    }
  };

  const baseUrl = uri ? uri.slice(0, uri.lastIndexOf("/") + 1) : undefined;

  return (
    <Animated.View exiting={FadeOut.duration(450)} style={styles.root} testID="brand-intro">
      <Pressable style={styles.fill} onPress={canSkip ? () => finishRef.current() : undefined} disabled={!canSkip} accessibilityLabel="LenstedReal">
        {uri && !still ? (
          <View style={styles.fill} pointerEvents="none">
            <WebView
              ref={webRef}
              source={{ html: page(uri, mutedAtStart), baseUrl }}
              originWhitelist={["*"]}
              allowFileAccess
              allowFileAccessFromFileURLs
              allowUniversalAccessFromFileURLs
              mediaPlaybackRequiresUserAction={false}
              allowsInlineMediaPlayback
              javaScriptEnabled
              scrollEnabled={false}
              overScrollMode="never"
              setSupportMultipleWindows={false}
              onMessage={onMessage}
              onError={() => onMessage({ nativeEvent: { data: "error" } } as WebViewMessageEvent)}
              style={styles.web}
              containerStyle={styles.web}
              testID="brand-video"
            />
          </View>
        ) : null}
        {still ? (
          <Animated.View entering={FadeIn.duration(400)} style={styles.stillWrap}>
            <Image source={require("../../../assets/images/splash-lr.png")} style={styles.still} contentFit="contain" transition={0} />
          </Animated.View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#000", zIndex: 30, elevation: 30 },
  fill: { flex: 1, backgroundColor: "#000" },
  web: { flex: 1, backgroundColor: "#000" },
  stillWrap: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "#000" },
  still: { width: "100%", height: "100%" },
});
