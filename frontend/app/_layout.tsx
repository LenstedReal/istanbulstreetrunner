import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, LogBox, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { ProfileProvider } from "@/src/profile";
import { queryClient } from "@/src/query-client";
import { setImmersive } from "@/src/display";
import { hideSplash } from "@/src/splash";

// Release builds never show LogBox; in development keep warnings visible but
// silence the noisy third-party ones so real problems stand out.
if (__DEV__) LogBox.ignoreLogs(["[ads]", "[subscription]", "[gfx]"]);

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    "Fredoka-Bold": require("../assets/fonts/Fredoka-Bold.ttf"),
    "Fredoka-SemiBold": require("../assets/fonts/Fredoka-SemiBold.ttf"),
    "Nunito-Regular": require("../assets/fonts/Nunito-Regular.ttf"),
    "Nunito-Bold": require("../assets/fonts/Nunito-Bold.ttf"),
    "Nunito-ExtraBold": require("../assets/fonts/Nunito-ExtraBold.ttf"),
    Ionicons: require("@react-native-vector-icons/ionicons/fonts/Ionicons.ttf"),
  });

  // Full-screen game: no status bar, no navigation bar. Applied at start and again each time the
  // app returns to the foreground (ads, share sheets and system dialogs can bring the bars back).
  useEffect(() => {
    void setImmersive(true);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void setImmersive(true);
    });
    return () => sub.remove();
  }, []);

  // The brand film hides the (black) launch screen as soon as it is playing; this is only the
  // safety net if that never happens.
  useEffect(() => {
    if (!fontsLoaded) return;
    const t = setTimeout(hideSplash, 6000);
    return () => clearTimeout(t);
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  // One app level ErrorBoundary; a render crash shows a reload screen
  // instead of a blank app. GestureHandlerRootView must wrap the whole tree
  // or any gesture/swipe/drawer screen crashes in Expo Go.
  return (
    <GestureHandlerRootView style={styles.root}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <ProfileProvider>
              <StatusBar style="light" hidden />
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="leaderboard" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="settings" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
                <Stack.Screen name="pier" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="shop" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="missions" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="privacy" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="terms" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="licenses" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="delete-account" options={{ animation: "slide_from_right" }} />
                <Stack.Screen name="account-deleted" options={{ animation: "fade", gestureEnabled: false }} />
              </Stack>
            </ProfileProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
