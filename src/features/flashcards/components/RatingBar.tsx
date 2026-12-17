import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n/fa';
import { AppText, useTheme, type ColorName } from '@/ui';

import { nextReviewLabel } from '../labels';
import { RATINGS, type CardSchedule, type Rating } from '../scheduler';

const COLORS: Record<Rating, { fg: ColorName; bg: ColorName }> = {
  1: { fg: 'danger', bg: 'dangerSoft' },
  2: { fg: 'warning', bg: 'warningSoft' },
  3: { fg: 'success', bg: 'successSoft' },
  4: { fg: 'info', bg: 'infoSoft' },
};

export interface RatingBarProps {
  /** The schedule each rating would give, to show "همین جلسه"، "فردا"، "۳ روز"… Omitted in free practice. */
  preview?: Record<Rating, CardSchedule>;
  now?: number;
  /** Shown instead of the next-review times (free practice). */
  hint?: string;
  onRate: (rating: Rating) => void;
}

/** The four self-assessment buttons shown after the answer is revealed. */
export function RatingBar({ preview, now = 0, hint, onRate }: RatingBarProps) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <AppText variant="caption" color="textMuted" align="center">
        {hint ?? t.review.howWell}
      </AppText>
      <View style={styles.row}>
        {RATINGS.map((rating) => {
          const c = COLORS[rating];
          const when = preview ? nextReviewLabel(preview[rating], now) : null;
          return (
            <Pressable
              key={rating}
              onPress={() => onRate(rating)}
              accessibilityRole="button"
              accessibilityLabel={when ? `${t.review.ratings[rating]}، ${when}` : t.review.ratings[rating]}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: theme.colors[c.bg], borderRadius: theme.radius.md, opacity: pressed ? 0.7 : 1 },
              ]}>
              <AppText variant="label" weight="bold" color={c.fg}>
                {t.review.ratings[rating]}
              </AppText>
              {when ? (
                <AppText variant="caption" color={c.fg} numberOfLines={1}>
                  {when}
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, alignItems: 'center', paddingVertical: 8, minHeight: 56, justifyContent: 'center' },
});
