import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n/fa';
import { alpha } from '@/ui/color';
import { AppText, PressableScale, smooth, useTheme, type ColorName } from '@/ui';

import { nextReviewLabel } from '../labels';
import { RATINGS, type CardSchedule, type Rating } from '../scheduler';

export const RATING_COLORS: Record<Rating, { fg: ColorName; bg: ColorName }> = {
  1: { fg: 'danger', bg: 'dangerSoft' },
  2: { fg: 'warning', bg: 'warningSoft' },
  3: { fg: 'success', bg: 'successSoft' },
  4: { fg: 'info', bg: 'infoSoft' },
};

/** The answers of free practice, as the ratings they are counted as: forgotten, or known. */
export const PRACTICE_RATINGS: readonly { rating: Rating; label: string }[] = [
  { rating: 1, label: t.review.practiceRatings.forgot },
  { rating: 3, label: t.review.practiceRatings.knew },
];

export interface RatingBarProps {
  /** The schedule each rating would give, to show "همین جلسه"، "فردا"، "۳ روز"… Omitted in free practice. */
  preview?: Record<Rating, CardSchedule>;
  now?: number;
  /**
   * Free practice: nothing is scheduled, so how hard a card felt changes nothing. Two answers
   * are left (did I know it or not) and `hint` says that the schedule stays as it is.
   */
  practice?: boolean;
  hint?: string;
  onRate: (rating: Rating) => void;
}

/** The self-assessment buttons shown after the answer is revealed: three in a review, two in free practice. */
export function RatingBar({ preview, now = 0, practice = false, hint, onRate }: RatingBarProps) {
  const theme = useTheme();
  const options = practice ? PRACTICE_RATINGS : RATINGS.map((rating) => ({ rating, label: t.review.ratings[rating] }));
  return (
    <View style={styles.wrap}>
      <AppText variant="caption" weight="medium" color="textMuted" align="center" adaptive>
        {hint ?? t.review.howWell}
      </AppText>
      <View style={styles.row}>
        {options.map(({ rating, label }) => {
          const c = RATING_COLORS[rating];
          const fg = theme.colors[c.fg];
          const when = preview ? nextReviewLabel(preview[rating], now) : null;
          return (
            <PressableScale
              key={rating}
              onPress={() => onRate(rating)}
              pressedScale={0.94}
              accessibilityRole="button"
              accessibilityLabel={when ? `${label}، ${when}` : label}
              style={[
                styles.button,
                smooth,
                { backgroundColor: theme.colors[c.bg], borderColor: alpha(fg, theme.dark ? 0.3 : 0.2), borderRadius: theme.radius.lg },
              ]}>
              <AppText variant="body" weight="bold" color={c.fg} numberOfLines={1}>
                {label}
              </AppText>
              {when ? (
                <AppText variant="caption" color={c.fg} numberOfLines={1} adjustsFontSizeToFit style={styles.when}>
                  {when}
                </AppText>
              ) : null}
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 64, paddingVertical: 8, paddingHorizontal: 4, borderWidth: 1 },
  when: { opacity: 0.85 },
});
