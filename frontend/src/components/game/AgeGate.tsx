import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";

import { audienceFromBirthYear, birthYears, type Audience } from "@/src/age-logic";
import { ChunkyButton, Sheet, SheetActions } from "@/src/components/game/Sheet";
import { useT } from "@/src/i18n";
import { makeStyles } from "@/src/theme";
import { fonts, radius, spacing } from "@/src/tokens";

interface Props {
  onDone: (audience: Audience) => void;
}

/** Neutral age screen (Play Families policy): every year from this year back 100 years, none
 *  preselected, no hint about which answer unlocks what. Only the resulting group is kept. */
export function AgeGate({ onDone }: Props) {
  const styles = useStyles();
  const t = useT();
  const years = useMemo(() => birthYears(), []);
  const [year, setYear] = useState<number | null>(null);

  return (
    <Sheet title={t("age.title")} testID="age-gate">
      <Text style={styles.body}>{t("age.body")}</Text>
      <ScrollView style={styles.list} contentContainerStyle={styles.grid} testID="age-years">
        {years.map((y) => {
          const on = y === year;
          return (
            <Pressable
              key={y}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setYear(y)}
              style={[styles.chip, on && styles.chipOn]}
              testID={`age-year-${y}`}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{y}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <SheetActions>
        <ChunkyButton
          testID="age-confirm"
          label={year === null ? t("age.pick") : t("age.confirm", { year: String(year) })}
          icon="checkmark"
          variant="primary"
          disabled={year === null}
          onPress={() => year !== null && onDone(audienceFromBirthYear(year))}
          style={styles.flex}
        />
      </SheetActions>
    </Sheet>
  );
}

const useStyles = makeStyles((colors) => ({
  body: { fontFamily: fonts.text, fontSize: 14, color: colors.onSurface, textAlign: "center" },
  list: { maxHeight: 260, borderRadius: radius.md, backgroundColor: colors.surfaceTertiary },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.sm, padding: spacing.sm },
  chip: {
    width: 72,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: colors.borderStrong, backgroundColor: colors.info },
  chipText: { fontFamily: fonts.textBold, fontSize: 16, color: colors.onSurface },
  chipTextOn: { color: colors.onInfo },
  flex: { flex: 1 },
}));
