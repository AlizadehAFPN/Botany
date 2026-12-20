import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { chapterLabel } from '@/catalog/labels';
import type { Chapter } from '@/catalog/types';
import type { NextReadingKind } from '@/features/reader/next';
import { readingMinutes } from '@/features/reader/readingTime';
import { t } from '@/i18n/fa';
import { AppText, Icon, IconTile, Surface, useTheme } from '@/ui';

/** The chapter to read next in an opened volume, one tap away (the volume's own "continue reading"). */
export function VolumeReadingCard({ chapter, kind }: { chapter: Chapter; kind: NextReadingKind }) {
  const theme = useTheme();
  const label = t.today.reading[kind];
  const minutes = readingMinutes(chapter.summary);
  const subtitle = [chapterLabel(chapter), minutes > 0 ? t.chapter.readingTime(minutes) : null].filter(Boolean).join(t.common.sep);
  return (
    <Surface
      padding={14}
      onPress={() => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: chapter.id } })}
      accessibilityLabel={`${label}: ${chapter.title}`}>
      <View style={styles.row}>
        <IconTile glyph="book-open-page-variant" tone="primary" size={50} />
        <View style={styles.flex}>
          <AppText variant="caption" weight="bold" color="primary">
            {label}
          </AppText>
          <AppText weight="bold" numberOfLines={2} bidi>
            {chapter.title}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        </View>
        <View style={[styles.go, { backgroundColor: theme.colors.primary }]}>
          <Icon name="arrow-forward" size={18} color="onPrimary" />
        </View>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  go: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
