import Ionicons from "@react-native-vector-icons/ionicons";
import React, { useState } from "react";
import { Text, View } from "react-native";

import { ChunkyButton } from "@/src/components/ChunkyButton";
import { CoinIcon } from "@/src/components/CoinIcon";
import { Sheet, SheetActions } from "@/src/components/game/Sheet";
import { DISTRICTS, type DistrictId } from "@/src/game/districts";
import type { RunResult } from "@/src/game/engine";
import { fmt, useT } from "@/src/i18n";
import type { RunStatus } from "@/src/profile";
import { GOALS, goalMet, levelOf } from "@/src/progress";
import { makeStyles, useTheme } from "@/src/theme";
import { fonts, radius, spacing } from "@/src/tokens";

interface Props {
  result: RunResult;
  isRecord: boolean;
  bestScore: number;
  status: RunStatus;
  /** 3.0.1: the server's HTTP status when it refused the run, shown small for support. */
  code?: number;
  serverRecord: boolean;
  /** The district goal was completed in this run for the first time. */
  completed: boolean;
  /** District opened by this run. */
  unlocked: DistrictId | null;
  /** The goal of this district was already done before the run. */
  goalDone: boolean;
  rateAsk?: boolean;
  onRate?: (answer: "rate" | "later" | "never") => void;
  /** 2.0.3: the account's recovery code, when the "write it down" card is due (it replaces the rating question). */
  recoveryCode?: string | null;
  onRecovery?: (answer: "noted" | "later") => void;
  onShareCode?: () => void;
  onRetry: () => void;
  onHome: () => void;
}

export function GameOverSheet({
  result,
  isRecord,
  bestScore,
  status,
  code,
  serverRecord,
  completed,
  unlocked,
  goalDone,
  rateAsk,
  onRate,
  recoveryCode,
  onRecovery,
  onShareCode,
  onRetry,
  onHome,
}: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  // One question per game over: once the recovery card was shown, the rating question waits for a later run.
  const [askedRecovery, setAskedRecovery] = useState(false);
  if (recoveryCode && onRecovery && !askedRecovery) setAskedRecovery(true);
  const note =
    status === "pending" ? t("over.pending") : status === "ranked" ? (serverRecord ? t("over.newServerRecord") : t("over.ranked")) : status === "queued" ? t("over.queued") : status === "waking" ? t("over.waking") : status === "flagged" ? t("over.flagged") : status === "notRanked" ? (code ? `${t("over.notRanked")} ${t("over.code", { code })}` : t("over.notRanked")) : null;
  return (
    <Sheet title={result.reason === "caught" ? t("over.caught") : t("over.crashed")} testID="game-over-sheet">
      {isRecord ? (
        <View style={styles.record} testID="new-record-badge">
          <Ionicons name="trophy" size={18} color={colors.onBrandTertiary} />
          <Text style={styles.recordText}>{t("over.record")}</Text>
        </View>
      ) : null}
      <View style={styles.scoreBlock}>
        <Text style={styles.scoreLabel}>{t("over.score")}</Text>
        <Text style={styles.score} testID="game-over-score">
          {fmt(result.score)}
        </Text>
      </View>
      <View style={styles.statsRow}>
        <View style={styles.stat} testID="game-over-coins">
          <CoinIcon size={20} />
          <Text style={styles.statValue}>{result.coins}</Text>
          <Text style={styles.statLabel}>{t("over.coins")}</Text>
        </View>
        <View style={styles.stat} testID="game-over-distance">
          <Ionicons name="speedometer-outline" size={18} color={colors.info} />
          <Text style={styles.statValue}>{result.distance} m</Text>
          <Text style={styles.statLabel}>{t("over.distance")}</Text>
        </View>
        <View style={styles.stat} testID="game-over-best">
          <Ionicons name="star" size={18} color={colors.brandPrimary} />
          <Text style={styles.statValue}>{fmt(bestScore)}</Text>
          <Text style={styles.statLabel}>{t("over.best")}</Text>
        </View>
      </View>
      {unlocked ? (
        <View style={[styles.token, { backgroundColor: colors.brandTertiary }]} testID="game-over-level-up">
          <Ionicons name="trophy" size={18} color={colors.onBrandTertiary} />
          <Text style={[styles.tokenText, { color: colors.onBrandTertiary }]}>{t("over.levelUp", { name: t(DISTRICTS[unlocked].name), n: levelOf(unlocked) + 1 })}</Text>
        </View>
      ) : completed ? (
        <View style={[styles.token, { backgroundColor: colors.brandTertiary }]} testID="game-over-all-done">
          <Ionicons name="ribbon" size={18} color={colors.onBrandTertiary} />
          <Text style={[styles.tokenText, { color: colors.onBrandTertiary }]}>{t("over.allDone")}</Text>
        </View>
      ) : !goalDone ? (
        <View style={styles.goal} testID="game-over-goal">
          <View style={styles.goalRow}>
            <Ionicons name="flag" size={16} color={colors.info} />
            <Text style={styles.tokenText}>
              {t("goal.short", { distance: fmt(GOALS[result.district].distance), coins: fmt(GOALS[result.district].coins) })}
            </Text>
          </View>
          <Text style={styles.note}>
            {t("over.goalRun", { distance: fmt(result.distance), coins: fmt(result.coins) })}
            {goalMet(GOALS[result.district], result.distance, result.coins) ? " ✓" : ""}
          </Text>
        </View>
      ) : null}
      {recoveryCode && onRecovery ? (
        <View style={styles.rate} testID="game-over-recovery">
          <View style={styles.recoveryHead}>
            <Ionicons name="shield-checkmark" size={18} color={colors.success} />
            <Text style={styles.rateTitle}>{t("recovery.title")}</Text>
          </View>
          <Text style={styles.note}>{t("recovery.body")}</Text>
          <Text style={styles.recoveryCode} selectable testID="game-over-recovery-code">
            {recoveryCode}
          </Text>
          <View style={styles.rateRow}>
            {onShareCode ? <ChunkyButton testID="recovery-share" label={t("recovery.share")} icon="share-social" variant="neutral" onPress={onShareCode} style={styles.flex} /> : null}
            <ChunkyButton testID="recovery-noted" label={t("recovery.noted")} icon="checkmark" variant="secondary" onPress={() => onRecovery("noted")} style={styles.flex} />
          </View>
          <Text style={styles.rateNever} onPress={() => onRecovery("later")} testID="recovery-later">
            {t("recovery.later")}
          </Text>
        </View>
      ) : rateAsk && onRate && !askedRecovery ? (
        <View style={styles.rate} testID="game-over-rate">
          <Text style={styles.rateTitle}>{t("rate.title")}</Text>
          <Text style={styles.note}>{t("rate.body")}</Text>
          <View style={styles.rateRow}>
            <ChunkyButton testID="rate-yes" label={t("rate.yes")} icon="star" variant="gold" onPress={() => onRate("rate")} style={styles.flex} />
            <ChunkyButton testID="rate-later" label={t("rate.later")} variant="neutral" onPress={() => onRate("later")} style={styles.flex} />
          </View>
          <Text style={styles.rateNever} onPress={() => onRate("never")} testID="rate-never">
            {t("rate.never")}
          </Text>
        </View>
      ) : null}
      {note ? (
        <Text style={styles.note} testID="game-over-note">
          {note}
        </Text>
      ) : null}
      <SheetActions>
        <ChunkyButton testID="game-over-home-button" label={t("common.home")} icon="home" variant="neutral" onPress={onHome} style={styles.flex} />
        <ChunkyButton testID="game-over-retry-button" label={t("common.retry")} icon="refresh" variant="primary" onPress={onRetry} style={styles.flex} />
      </SheetActions>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => ({
  record: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.brandTertiary,
    borderColor: colors.borderStrong,
    borderWidth: 2,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    height: 34,
  },
  recordText: { fontFamily: fonts.display, fontSize: 16, color: colors.onBrandTertiary },
  scoreBlock: { alignItems: "center" },
  scoreLabel: { fontFamily: fonts.textHeavy, fontSize: 12, letterSpacing: 2, color: colors.muted },
  score: { fontFamily: fonts.display, fontSize: 64, lineHeight: 70, color: colors.brandPrimary },
  statsRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  stat: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
  },
  statValue: { fontFamily: fonts.display, fontSize: 18, color: colors.onSurfaceTertiary },
  statLabel: { fontFamily: fonts.text, fontSize: 12, color: colors.muted },
  token: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.surfaceTertiary, borderRadius: radius.md, padding: spacing.sm },
  tokenText: { fontFamily: fonts.textHeavy, fontSize: 14, color: colors.onSurfaceTertiary, flexShrink: 1 },
  goal: { gap: 4, alignItems: "center", backgroundColor: colors.surfaceTertiary, borderRadius: radius.md, padding: spacing.sm },
  goalRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  rate: { gap: spacing.sm, backgroundColor: colors.surfaceTertiary, borderRadius: radius.md, padding: spacing.md },
  rateTitle: { fontFamily: fonts.textHeavy, fontSize: 15, color: colors.onSurfaceTertiary, textAlign: "center" },
  rateRow: { flexDirection: "row", gap: spacing.sm },
  rateNever: { fontFamily: fonts.textBold, fontSize: 12, color: colors.muted, textAlign: "center", textDecorationLine: "underline" },
  recoveryHead: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  recoveryCode: { fontFamily: fonts.display, fontSize: 22, letterSpacing: 1.5, color: colors.onSurfaceTertiary, textAlign: "center" },
  note: { fontFamily: fonts.text, fontSize: 12, color: colors.muted, textAlign: "center" },
  flex: { flex: 1 },
}));
