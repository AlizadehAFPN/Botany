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

import { catalog } from '@/catalog/catalog';
import type { Block, FigureLabel, FigureLabels } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { containRect, labelAt, toImagePoint, type ContainRect } from '@/lib/figure';
import { faDigits } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { containerDirection } from '@/ui/bidi';
import { AppText } from '@/ui/components/AppText';
import { Icon } from '@/ui/components/Icon';
import { useTheme } from '@/ui/theme';

type ImageBlock = Extract<Block, { type: 'image' }>;

export function InteractiveFigure({ block, figure }: { block: ImageBlock; figure: FigureLabels }) {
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

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.md }]}>
      <View style={styles.header}>
        <Icon name="hand-left-outline" size={18} color="info" />
        <AppText variant="label" weight="bold" color="info" style={styles.flex}>
          {t.figure.title}
        </AppText>
        <Pressable
          onPress={openViewer}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t.figure.fullScreen}
          style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="expand-outline" size={18} color="textMuted" />
          <AppText variant="caption" color="textMuted">
            {t.figure.fullScreen}
          </AppText>
        </Pressable>
      </View>
      {block.alt ? (
        <AppText variant="caption" color="textMuted" bidi>
          {block.alt}
        </AppText>
      ) : null}

      <Pressable
        onPress={onImagePress}
        accessibilityRole="imagebutton"
        accessibilityLabel={block.alt || t.figure.title}
        accessibilityHint={t.figure.hint}>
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
              aspectRatio: block.width / block.height,
              maxHeight: 520,
              borderRadius: theme.radius.sm,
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
                    borderColor: theme.colors.info,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>
      </Pressable>

      <View
        accessibilityLiveRegion="polite"
        style={[styles.answer, { backgroundColor: selected ? theme.colors.infoSoft : theme.colors.surfaceMuted, borderRadius: theme.radius.sm }]}>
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
  const background = active ? theme.colors.info : seen ? theme.colors.primarySoft : theme.colors.primary;
  const color = active ? '#fff' : seen ? theme.colors.primary : theme.colors.onPrimary;
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <AppText variant="label" weight="bold" style={{ color }}>
        {faDigits(n)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flex: { flex: 1 },
  ring: { position: 'absolute', borderWidth: 3, backgroundColor: 'rgba(58, 115, 168, 0.18)' },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  list: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 6 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
