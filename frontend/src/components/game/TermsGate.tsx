import { useRouter } from "expo-router";
import React from "react";
import { Text, View } from "react-native";

import { ChunkyButton, Sheet, SheetActions } from "@/src/components/game/Sheet";
import { useT } from "@/src/i18n";
import { makeStyles } from "@/src/theme";
import { fonts, spacing } from "@/src/tokens";

interface Props {
  onAccept: () => void;
}

/** 3.0.1: shown once, before the age screen. Both texts open inside the game (Turkish / English). */
export function TermsGate({ onAccept }: Props) {
  const styles = useStyles();
  const t = useT();
  const router = useRouter();
  return (
    <Sheet title={t("consent.title")} testID="terms-gate">
      <Text style={styles.body}>{t("consent.body")}</Text>
      <View style={styles.links}>
        <ChunkyButton testID="terms-open" label={t("settings.terms")} icon="document-text" variant="neutral" onPress={() => router.push("/terms")} />
        <ChunkyButton testID="privacy-open" label={t("settings.privacyPolicy")} icon="shield-checkmark" variant="neutral" onPress={() => router.push("/privacy")} />
      </View>
      <SheetActions>
        <ChunkyButton testID="terms-accept" label={t("consent.accept")} icon="checkmark" variant="primary" onPress={onAccept} style={styles.flex} />
      </SheetActions>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => ({
  body: { fontFamily: fonts.text, fontSize: 14, color: colors.onSurface, textAlign: "center" },
  links: { gap: spacing.md },
  flex: { flex: 1 },
}));
