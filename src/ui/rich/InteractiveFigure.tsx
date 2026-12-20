/**
 * A numbered figure to test yourself on: tap a number on the image, or in the
 * row under it, to see its name. Used in lessons for images that have a
 * `.labels.yml` file. Flashcards show the same image as a plain picture,
 * because there the numbers are the question.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { useCatalog } from '@/catalog/store';
import type { Block, FigureLabel, FigureLabels } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { containRect, labelAt, toImagePoint, type ContainRect } from '@/lib/figure';
import { faDigits } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { containerDirection } from '@/ui/bidi';
import { AppText } from '@/ui/components/AppText';
import { Icon } from '@/ui/components/Icon';
import { elevation, smooth, useTheme } from '@/ui/theme';

type ImageBlock = Extract<Block, { type: 'image' }>;

/** A figure stops growing at this height; in a wide column it then sits in the middle. */
const TALLEST = 520;

export function InteractiveFigure({ block, figure }: { block: ImageBlock; figure: FigureLabels }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const source = catalog.image(block.asset);
  const [rect, setRect] = useState<ContainRect | null>(null);
  const [selected, setSelected] = useState<FigureLabel | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set());
  const [showAll, setShowAll] = useState(false);

  if (!source) return null;

  const select = (label: FigureLabel) => {
    haptics.tap();
    setSelected(label);
    setSeen((prev) => (prev.has(label.n) ? prev : new Set(prev).add(label.n)));
  };

  const openViewer = () =>
    router.push({ pathname: '/image-viewer', params: { asset: block.asset, caption: block.alt, figure: '1' } });

  const onImagePress = (e: GestureResponderEvent) => {
    if (!rect) return openViewer();
    const p = toImagePoint(rect, e.nativeEvent.locationX, e.nativeEvent.locationY);
    const hit = labelAt(figure, p.x, p.y, rect.scale);
    if (hit) select(hit);
    else openViewer();
  };

  const ring = selected && rect ? Math.max(figure.radius * rect.scale + 6, 14) : 0;
  const ratio = block.width / block.height;

  return (
    <View
      style={[
        styles.card,
        smooth,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.lg },
        elevation(theme, 'sm'),
      ]}>
      <View style={styles.header}>
        <View style={[styles.headerIcon, { backgroundColor: theme.colors.accentSoft }]}>
          <Icon name="finger-print" size={16} color="accent" />
        </View>
        <AppText variant="label" weight="bold" color="accent" style={styles.flex}>
          {t.figure.title}
        </AppText>
        <Pressable
          onPress={openViewer}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t.figure.fullScreen}
          style={({ pressed }) => [styles.headerButton, { backgroundColor: theme.colors.surfaceMuted, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="expand" size={14} color="textMuted" />
          <AppText variant="caption" weight="medium" color="textMuted">
            {t.figure.fullScreen}
          </AppText>
        </Pressable>
      </View>
      {block.alt ? (
        <AppText variant="caption" color="textMuted" bidi>
          {block.alt}
        </AppText>
      ) : null}

      {/* No wider than the picture at its tallest, so taps and the ring are measured on the picture itself. */}
      <Pressable
        onPress={onImagePress}
        accessibilityRole="imagebutton"
        accessibilityLabel={block.alt || t.figure.title}
        accessibilityHint={t.figure.hint}
        style={[styles.picture, { maxWidth: TALLEST * ratio }]}>
        <View
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setRect(containRect(width, height, figure.width, figure.height));
          }}>
          <Image
            source={source}
            contentFit="contain"
            transition={150}
            style={{
              width: '100%',
              aspectRatio: ratio,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surfaceMuted,
            }}
          />
          {selected && rect ? (
            // Physical coordinates: lay the overlay out left-to-right whatever the app direction.
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, containerDirection('ltr')]}>
              <View
                style={[
                  styles.ring,
                  {
                    left: rect.x + selected.x * rect.scale - ring,
                    top: rect.y + selected.y * rect.scale - ring,
                    width: ring * 2,
                    height: ring * 2,
                    borderRadius: ring,
                    borderColor: theme.colors.accentBright,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>
      </Pressable>

      <View
        accessibilityLiveRegion="polite"
        style={[styles.answer, smooth, { backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
        {selected ? (
          <>
            <NumberBadge n={selected.n} active />
            <AppText variant="body" weight="bold" bidi style={styles.flex}>
              {selected.name}
            </AppText>
          </>
        ) : (
          <AppText variant="caption" color="textMuted" style={styles.flex}>
            {t.figure.hint}
          </AppText>
        )}
      </View>

      <View style={styles.chips}>
        {figure.labels.map((label) => (
          <Pressable
            key={label.n}
            onPress={() => select(label)}
            accessibilityRole="button"
            accessibilityLabel={t.figure.number(label.n)}
            accessibilityState={{ selected: selected?.n === label.n }}
            hitSlop={3}>
            <NumberBadge n={label.n} active={selected?.n === label.n} seen={seen.has(label.n)} />
          </Pressable>
        ))}
      </View>

      <View style={styles.footer}>
        <AppText variant="caption" color="textFaint" style={styles.flex}>
          {t.figure.progress(seen.size, figure.labels.length)}
        </AppText>
        <Pressable
          onPress={() => setShowAll((v) => !v)}
          hitSlop={8}
          accessibilityRole="button"
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <AppText variant="caption" weight="bold" color="primary">
            {showAll ? t.figure.hideAll : t.figure.showAll}
          </AppText>
        </Pressable>
      </View>

      {showAll ? (
        <View style={[styles.list, { borderTopColor: theme.colors.border }]}>
          {figure.labels.map((label) => (
            <View key={label.n} style={styles.listRow}>
              <NumberBadge n={label.n} />
              <AppText variant="body" bidi style={styles.flex}>
                {label.name}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function NumberBadge({ n, active = false, seen = false }: { n: number; active?: boolean; seen?: boolean }) {
  const theme = useTheme();
  const background = active ? theme.colors.accentBright : seen ? theme.colors.primarySoft : theme.colors.primary;
  const color = active ? '#2B2006' : seen ? theme.colors.primary : theme.colors.onPrimary;
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <AppText variant="label" weight="bold" style={{ color }}>
        {faDigits(n)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 14, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  flex: { flex: 1 },
  picture: { width: '100%', alignSelf: 'center' },
  ring: { position: 'absolute', borderWidth: 3, backgroundColor: 'rgba(227, 174, 74, 0.22)' },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 12, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  list: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 6 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
