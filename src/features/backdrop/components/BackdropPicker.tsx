import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n/fa';
import { haptics } from '@/lib/haptics';
import { useSettings } from '@/settings/store';
import { AppText, Grid, Icon, PressableScale, smooth, useTheme } from '@/ui';

import { useBackdrop } from '../hooks';
import { BACKDROPS } from '../photos';

/**
 * Chooses the forest behind the app: the first tile lets it change by the day,
 * each of the others keeps one photograph for good. `perRow` is how many tiles
 * stand in a row: the ten of them make two rows of five, or one row where it is wide.
 */
export function BackdropPicker({ perRow = 5 }: { perRow?: number }) {
  const theme = useTheme();
  const update = useSettings((s) => s.update);
  const { mode, photo, todays } = useBackdrop();
  const rotating = mode === 'rotate';

  const choose = (patch: Parameters<typeof update>[0], changed: boolean) => {
    if (changed) haptics.tap();
    update(patch);
  };

  return (
    <View style={styles.picker}>
      <Grid columns={perRow} gap={4}>
        <Tile
          selected={rotating}
          label={t.settings.backdropModes.rotate}
          onPress={() => choose({ backdropMode: 'rotate' }, !rotating)}>
          <View style={[styles.fill, styles.center, { backgroundColor: theme.colors.primarySoft }]}>
            <Icon name="shuffle" size={24} color="primary" />
            <AppText variant="caption" weight="bold" color="primary" numberOfLines={1}>
              {t.settings.backdropModes.rotate}
            </AppText>
          </View>
        </Tile>
        {BACKDROPS.map((item) => {
          const selected = !rotating && item.id === photo.id;
          return (
            <Tile
              key={item.id}
              selected={selected}
              label={t.backdrops[item.id]}
              onPress={() => choose({ backdropMode: 'fixed', backdropPhoto: item.id }, !selected)}>
              <Image source={item.thumb} style={styles.fill} contentFit="cover" transition={0} accessible={false} />
              {rotating && item.id === todays.id ? (
                <View style={styles.today}>
                  <AppText variant="caption" weight="bold" color="onScene" numberOfLines={1}>
                    {t.settings.backdropToday}
                  </AppText>
                </View>
              ) : null}
            </Tile>
          );
        })}
      </Grid>
      <AppText variant="caption" color="textMuted">
        {rotating ? t.settings.backdropRotating(t.backdrops[todays.id]) : t.settings.backdropFixed(t.backdrops[photo.id])}
      </AppText>
    </View>
  );
}

function Tile({
  selected,
  label,
  onPress,
  children,
}: {
  selected: boolean;
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.94}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      // The ring is always there, clear when not chosen, so choosing a tile moves nothing.
      style={[styles.tile, smooth, { borderRadius: theme.radius.md + 4, borderColor: selected ? theme.colors.primary : 'transparent' }]}>
      <View style={[styles.frame, smooth, { borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceMuted }]}>{children}</View>
      {selected ? (
        <View style={[styles.check, { backgroundColor: theme.colors.primary, borderColor: theme.colors.surface }]}>
          <Icon name="checkmark" size={12} color="onPrimary" />
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 10 },
  // The rotating tile and nine forests: ten tiles, in full rows.
  tile: { aspectRatio: 3 / 4, padding: 2, borderWidth: 2.5 },
  frame: { flex: 1, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  today: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingVertical: 1,
    backgroundColor: 'rgba(1, 22, 10, 0.66)',
  },
  check: {
    position: 'absolute',
    top: -3,
    end: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
