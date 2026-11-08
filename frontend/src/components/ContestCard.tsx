import Ionicons from "@react-native-vector-icons/ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";

import type { ContestOut } from "@/src/api";
import { claimMailto, CONTEST_RULES_URL, contestProgress, contestState, contestVisible } from "@/src/contest";
import { dateTime, fmt, useLang, useT } from "@/src/i18n";
import { makeStyles, useTheme } from "@/src/theme";
import { fonts, radius, spacing } from "@/src/tokens";

interface Props {
  info?: ContestOut;
  loading: boolean;
  error: boolean;
  /** Shown on the world tab: jumps to the contest ranking. */
  onBoard?: () => void;
}

/** The launch promise, above the world leaderboard: prize, the green line towards the
 *  player goal, and what happens when it is reached. */
export function ContestCard({ info, loading, error, onBoard }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const lang = useLang();

  if (!info) {
    return (
      <View style={styles.card} testID="contest-card-pending">
        {loading ? <ActivityIndicator color={colors.success} /> : null}
        <Text style={styles.muted}>{error ? t("contest.offline") : t("board.loading")}</Text>
      </View>
    );
  }
  if (!contestVisible(info)) return null;

  const state = contestState(info);
  const winner = info.winner;
  if (state.kind === "ended") {
    // Only the winner ever gets here (contestVisible): the claim panel, nothing else.
    if (!winner?.is_me) return null;
    return (
      <View style={styles.card} testID="contest-card">
        <View style={styles.row}>
          <PhoneArt />
          <View style={styles.flex}>
            <Text style={styles.title}>{t("contest.title")}</Text>
            <Text style={styles.body}>{t("contest.ended", { date: state.endsAt ? dateTime(state.endsAt) : "" })}</Text>
          </View>
        </View>
        <View style={styles.winBox} testID="contest-winner-me">
          <Text style={styles.winTitle}>{t("contest.youWon")}</Text>
          <Text style={styles.body}>{t("contest.youWonBody")}</Text>
          <Text style={styles.claimCode} selectable testID="contest-claim-code">
            {winner.claim_code ?? "—"}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(claimMailto(winner, lang))} style={styles.mailButton} testID="contest-claim-button">
            <Ionicons name="mail-outline" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.mailText}>{t("contest.writeUs")}</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(CONTEST_RULES_URL)} style={styles.link} testID="contest-rules-link">
          <Ionicons name="document-text-outline" size={16} color={colors.info} />
          <Text style={styles.linkText}>{t("contest.rules")}</Text>
        </Pressable>
      </View>
    );
  }
  const ratio = contestProgress(info.count, info.goal);
  const progressText = t(info.unit === "installs" ? "contest.progressInstalls" : "contest.progressPlayers", { count: fmt(info.count), goal: fmt(info.goal) });
  const status =
    state.kind === "before"
      ? t("contest.before", { goal: fmt(info.goal), remaining: fmt(state.remaining) })
      : state.kind === "live"
        ? state.endsAt
          ? t("contest.live", { date: dateTime(state.endsAt) })
          : t("contest.liveNoDate")
        : "";

  return (
    <View style={styles.card} testID="contest-card">
      <View style={styles.row}>
        <PhoneArt />
        <View style={styles.flex}>
          <Text style={styles.title}>{t("contest.title")}</Text>
          <Text style={styles.body}>{t("contest.prize")}</Text>
        </View>
      </View>

      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: info.goal, now: Math.min(info.count, info.goal) }} style={styles.track} testID="contest-progress">
        <View style={[styles.fill, { width: `${Math.max(ratio * 100, ratio > 0 ? 2 : 0)}%` }]} />
      </View>
      <Text style={styles.progress} testID="contest-progress-text">
        {progressText}
      </Text>

      <Text style={[styles.status, state.kind === "live" && { color: colors.success }]} testID="contest-status">
        {status}
      </Text>
      <Text style={styles.muted}>{t("contest.rule")}</Text>

      <View style={styles.actions}>
        {onBoard ? (
          <Pressable accessibilityRole="button" onPress={onBoard} style={styles.link} testID="contest-board-button">
            <Ionicons name="trophy-outline" size={16} color={colors.info} />
            <Text style={styles.linkText}>{t("contest.board")}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(CONTEST_RULES_URL)} style={styles.link} testID="contest-rules-link">
          <Ionicons name="document-text-outline" size={16} color={colors.info} />
          <Text style={styles.linkText}>{t("contest.rules")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** A festive, generic phone (no brand design): dark body, glowing screen with the trophy,
 *  gold sparkles around it. Drawn with views so it needs no image file. */
function PhoneArt() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.art} testID="contest-phone">
      <Ionicons name="sparkles" size={18} color={colors.gold} style={styles.sparkleTopLeft} />
      <Ionicons name="sparkles" size={13} color={colors.gold} style={styles.sparkleTopRight} />
      <Ionicons name="sparkles" size={14} color={colors.gold} style={styles.sparkleBottom} />
      <View style={styles.phoneBody}>
        <View style={styles.speaker} />
        <LinearGradient colors={[colors.info, colors.brandSecondary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.screen}>
          <Ionicons name="trophy" size={26} color={colors.gold} />
          <Text style={styles.screenText}>1.</Text>
        </LinearGradient>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 2.5,
    borderColor: colors.borderStrong,
    borderBottomWidth: 5,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  art: { width: 84, height: 112, alignItems: "center", justifyContent: "center" },
  phoneBody: {
    width: 58,
    height: 104,
    borderRadius: 14,
    backgroundColor: colors.onSurface,
    borderWidth: 2.5,
    borderColor: colors.gold,
    padding: 4,
    paddingTop: 10,
    alignItems: "center",
    shadowColor: colors.gold,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  speaker: { position: "absolute", top: 4, width: 18, height: 3, borderRadius: radius.pill, backgroundColor: colors.silver },
  screen: { flex: 1, alignSelf: "stretch", borderRadius: 8, alignItems: "center", justifyContent: "center", gap: 2 },
  screenText: { fontFamily: fonts.display, fontSize: 16, color: colors.onBrandPrimary },
  sparkleTopLeft: { position: "absolute", top: 0, left: 0 },
  sparkleTopRight: { position: "absolute", top: 10, right: 0 },
  sparkleBottom: { position: "absolute", bottom: 2, left: 4 },
  title: { fontFamily: fonts.display, fontSize: 18, color: colors.onSurfaceSecondary },
  body: { fontFamily: fonts.text, fontSize: 13, color: colors.onSurfaceSecondary },
  track: { height: 12, borderRadius: radius.pill, backgroundColor: colors.surfaceTertiary, overflow: "hidden", marginTop: spacing.xs },
  fill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.success },
  progress: { fontFamily: fonts.textHeavy, fontSize: 14, color: colors.onSurfaceSecondary },
  status: { fontFamily: fonts.textBold, fontSize: 13, color: colors.onSurfaceSecondary },
  muted: { fontFamily: fonts.text, fontSize: 12, color: colors.muted },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: spacing.xs },
  winBox: { backgroundColor: colors.surfaceTertiary, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm, borderWidth: 2, borderColor: colors.gold },
  winTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.onSurfaceSecondary },
  claimCode: { fontFamily: fonts.display, fontSize: 24, letterSpacing: 3, color: colors.info, textAlign: "center" },
  mailButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.brandPrimary, borderWidth: 2.5, borderColor: colors.borderStrong, borderBottomWidth: 5 },
  mailText: { fontFamily: fonts.textHeavy, fontSize: 15, color: colors.onBrandPrimary },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 32 },
  linkText: { fontFamily: fonts.textHeavy, fontSize: 13, color: colors.info },
}));
