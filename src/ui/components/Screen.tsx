import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha } from '@/ui/color';
import { useLayout } from '@/ui/layout';
import { CONTENT_WIDTH, useTheme, type ContentWidth } from '@/ui/theme';

import { AppText } from './AppText';
import { Backdrop, OnScene, SheetBleed, sheetBleed, useHeaderInset } from './Scene';

export interface ScreenProps {
  children: ReactNode;
  /** Large title at the top of the content (tab screens, which have no navigation header). */
  title?: string;
  /** A small line above the title (today's date, a count). */
  overline?: string;
  /** Sits beside the title, on the end side (a streak, a button). */
  accessory?: ReactNode;
  /** A tab root screen: no header above it, so it handles the status-bar inset itself. */
  tab?: boolean;
  /**
   * How wide the content may grow on a tablet before it stays centred: `reading` (text, forms),
   * `narrow` (one card) or `wide` (screens that lay themselves out in columns).
   */
  width?: ContentWidth;
  /** Content pinned to the bottom, outside the scroll area (e.g. action buttons). */
  footer?: ReactNode;
  /** The footer stands on paper instead of floating over the forest (screens that end in a reading sheet). */
  footerSolid?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Pad the bottom with the safe-area inset (screens without a tab bar). */
  bottomInset?: boolean;
  /** Receives how far the content is scrolled, 0 (top) to 1 (end), for a reading progress line. */
  scrollProgress?: SharedValue<number>;
}

/**
 * Standard screen container: the forest backdrop, padding, and one centred column that stops
 * growing on wide windows. Content scrolls over the photograph, which stays still behind it.
 */
export function Screen({
  children,
  title,
  overline,
  accessory,
  tab = false,
  width = 'reading',
  footer,
  footerSolid = false,
  contentStyle,
  bottomInset = false,
  scrollProgress,
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const header = useHeaderInset();
  const layout = useLayout();
  const padding = layout.padding;
  const column = CONTENT_WIDTH[width];
  const bleed = sheetBleed(layout.width, column, padding);
  // iOS adjusts scroll insets for the status bar, the header and the tab bar automatically;
  // Android draws edge-to-edge, so the space is added by hand.
  const topInset = Platform.OS === 'ios' ? 0 : tab ? insets.top : header;
  const bottom = bottomInset && !footer ? insets.bottom : 0;
  const footerBottom = (bottomInset ? insets.bottom : 0) + theme.spacing.md;
  // The scroll view keeps one size whatever the height of the footer: iOS shifts the content of a scroll view
  // that grows, and leaves the bar above it looking scrolled. So it reaches down behind the footer, a window
  // that ends at the footer's top edge cuts it off there, and the content gets the hidden height back as padding.
  const [dock, setDock] = useState(0);
  const windowBottom = Math.max(dock, footerBottom);
  const covered = footer ? windowBottom - footerBottom : 0;
  const { background, sceneShade } = theme.colors;

  // What stays at the top of the screen: the status bar, and on stack screens the header under it.
  const bar = tab ? insets.top : header;
  // Paper that ends a screen reaches the footer even with little on it, so there the content is at least as
  // tall as the room it shows in. Every other screen keeps its own height: a page that fits does not scroll.
  const fill = !footerSolid ? null : Platform.OS === 'ios' ? { minHeight: Math.max(0, layout.height - footerBottom - bar) } : styles.fill;
  // Where the content rests before it is scrolled: iOS starts it below the bar by itself.
  const rest = Platform.OS === 'ios' ? -bar : 0;
  // 0 at rest, 1 once the content has moved a little way under the bar.
  const lifted = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler((e) => {
    lifted.set(Math.min(1, Math.max(0, (e.contentOffset.y - rest) / 28)));
    if (!scrollProgress) return;
    const range = e.contentSize.height - e.layoutMeasurement.height;
    scrollProgress.set(range > 0 ? Math.min(1, Math.max(0, e.contentOffset.y / range)) : 0);
  });

  // Dusk at the top of the photograph, under the content: it keeps the clock and the titles readable on a bright picture.
  const dusk = bar + (tab ? 96 : 60);
  // Once cards slide under the bar, the canopy closes over it. (A thin shade over white paper would only look like fog.)
  const canopy = bar + 18;
  const canopyStyle = useAnimatedStyle(() => ({ opacity: lifted.value }));

  const scroller = (
    <Animated.ScrollView
      style={footer ? [styles.under, { bottom: -covered }] : null}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={[fill, { padding, paddingTop: (tab ? 8 : padding) + topInset, paddingBottom: padding * 2 + bottom + covered }]}>
      {/* The column is centred here, not on the scroll view's own container, which the platform places itself. */}
      <View style={[styles.column, { maxWidth: column, gap: layout.gap }, contentStyle]}>
        <SheetBleed.Provider value={bleed}>
          {title ? (
            <View style={styles.titleRow}>
              <View style={styles.flex}>
                {overline ? (
                  <AppText variant="label" weight="semibold" color="textMuted" adaptive>
                    {overline}
                  </AppText>
                ) : null}
                <AppText variant="display" weight="extrabold" adaptive accessibilityRole="header">
                  {title}
                </AppText>
              </View>
              {accessory}
            </View>
          ) : null}
          {children}
        </SheetBleed.Provider>
      </View>
    </Animated.ScrollView>
  );

  return (
    <View style={[styles.flex, { backgroundColor: sceneShade }]}>
      <Backdrop />
      <View
        pointerEvents="none"
        style={[
          styles.dusk,
          {
            height: dusk,
            backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, 0.86)} 0%, ${alpha(sceneShade, 0.6)} 40%, ${alpha(sceneShade, 0)} 100%)`,
          },
        ]}
      />
      <OnScene>
        {footer ? <View style={[styles.under, styles.window, { bottom: windowBottom }]}>{scroller}</View> : scroller}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.dusk,
            canopyStyle,
            {
              height: canopy,
              backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, 0.96)} 0%, ${alpha(sceneShade, 0.93)} ${Math.round(((bar - 6) / canopy) * 100)}%, ${alpha(sceneShade, 0)} 100%)`,
            },
          ]}
        />
        {footer ? <View pointerEvents="none" style={styles.flex} /> : null}
        {footer ? (
          footerSolid ? (
            // Paper, exactly as wide as the reading sheet that ends in it: the forest stays visible beside both.
            <View
              onLayout={(e) => setDock(e.nativeEvent.layout.height)}
              style={[
                styles.footerPaper,
                {
                  maxWidth: column + 2 * (padding + bleed),
                  paddingHorizontal: padding + bleed,
                  paddingTop: theme.spacing.sm,
                  paddingBottom: footerBottom,
                  backgroundColor: background,
                },
              ]}>
              {/* The content fades out above the footer instead of being cut by a line. */}
              <View pointerEvents="none" style={[styles.fade, { backgroundImage: `linear-gradient(to bottom, ${alpha(background, 0)}, ${background})` }]} />
              {footer}
            </View>
          ) : (
            <View
              onLayout={(e) => setDock(e.nativeEvent.layout.height)}
              style={{
                paddingHorizontal: padding,
                paddingTop: theme.spacing.sm,
                paddingBottom: footerBottom,
                backgroundColor: alpha(sceneShade, 0.78),
              }}>
              <View
                pointerEvents="none"
                style={[styles.fade, { backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, 0)}, ${alpha(sceneShade, 0.78)})` }]}
              />
              <View style={[styles.footerInner, { maxWidth: column }]}>{footer}</View>
            </View>
          )
        ) : null}
      </OnScene>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  under: { position: 'absolute', top: 0, left: 0, right: 0 },
  window: { overflow: 'hidden' },
  fill: { flexGrow: 1 },
  column: { flexGrow: 1, width: '100%', alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginBottom: 2 },
  dusk: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, top: -36, height: 36 },
  footerInner: { width: '100%', alignSelf: 'center' },
  footerPaper: { width: '100%', alignSelf: 'center' },
});
