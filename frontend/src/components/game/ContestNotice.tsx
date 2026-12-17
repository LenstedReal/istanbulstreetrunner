import React from "react";
import { ScrollView, Text } from "react-native";

import { ChunkyButton, Sheet, SheetActions } from "@/src/components/game/Sheet";
import { useT } from "@/src/i18n";
import { makeStyles } from "@/src/theme";
import { fonts, spacing } from "@/src/tokens";

interface Props {
  onAck: () => void;
}

/** 3.0.0: the one-time notice on the main menu about the permanent contest cancellation
 *  and what the 3.0.0 renewal brings.
 *  The text ships with the app, so it also shows without a connection. */
export function ContestNotice({ onAck }: Props) {
  const styles = useStyles();
  const t = useT();
  return (
    <Sheet title={t("notice.contestTitle")} testID="contest-notice">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("notice.contestHello")}</Text>
        <Text style={styles.body}>{t("notice.contestBody1")}</Text>
        <Text style={styles.body}>{t("notice.contestBody2")}</Text>
        <Text style={styles.body}>{t("notice.contestBody3")}</Text>
        <Text style={styles.body}>{t("notice.contestBody5")}</Text>
        <Text style={styles.body}>{t("notice.contestBody4")}</Text>
      </ScrollView>
      <SheetActions>
        <ChunkyButton testID="contest-notice-ack" label={t("notice.ack")} icon="checkmark-circle" variant="primary" onPress={onAck} style={styles.flex} />
      </SheetActions>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => ({
  scroll: { maxHeight: 380 },
  content: { gap: spacing.sm },
  lead: { fontFamily: fonts.textBold, fontSize: 15, color: colors.onSurface },
  body: { fontFamily: fonts.text, fontSize: 14, color: colors.onSurface },
  flex: { flex: 1 },
}));
