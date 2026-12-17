import Ionicons from "@react-native-vector-icons/ionicons";
import React from "react";
import { Linking, Pressable, Text, View } from "react-native";

import { CONTEST_RULES_URL } from "@/src/contest";
import { useT } from "@/src/i18n";
import { makeStyles, useTheme } from "@/src/theme";
import { fonts, radius, spacing } from "@/src/tokens";

/** 3.0.0: the short card above the world list while the server still shows it after the
 *  permanent cancellation. No ranking, no prize, no countdown. */
export function ContestCancelledCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.card} testID="contest-cancelled-card">
      <View style={styles.row}>
        <Ionicons name="information-circle" size={28} color={colors.info} />
        <Text style={styles.title}>{t("contest.cancelledTitle")}</Text>
      </View>
      <Text style={styles.body}>{t("contest.cancelledCard")}</Text>
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(CONTEST_RULES_URL)} style={styles.link} testID="contest-rules-link">
        <Ionicons name="document-text-outline" size={16} color={colors.info} />
        <Text style={styles.linkText}>{t("contest.cancelledLink")}</Text>
      </Pressable>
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
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1, fontFamily: fonts.display, fontSize: 18, color: colors.onSurfaceSecondary },
  body: { fontFamily: fonts.text, fontSize: 13, color: colors.onSurfaceSecondary },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 32 },
  linkText: { fontFamily: fonts.textHeavy, fontSize: 13, color: colors.info },
}));
