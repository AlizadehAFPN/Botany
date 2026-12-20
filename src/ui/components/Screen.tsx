import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha } from '@/ui/color';
import { useLayout } from '@/ui/layout';
import { CONTENT_WIDTH, useTheme, type ContentWidth } from '@/ui/theme';

import { AppText } from './AppText';
import { Backdrop, OnScene, SheetBleed, sheetBleed, useHeaderInset, useSheetHeaderInset } from './Scene';

/**
 * Scrolls a view inside a screen's content to just under the bar: the paragraph a search answer
 * opens at. It does nothing once the reader has scrolled by hand, and outside a screen.
 */
export type Reveal = (view: HostInstance | null) => void;

const RevealContext = createContext<Reveal>(() => {});

export function useReveal(): Reveal {
  return useContext(RevealContext);
}

/** Room left above a revealed view, under the bar: about two lines of what leads into it. */
const REVEAL_MARGIN = 64;

/**
 * What stays in the top corner of every tab, at the start of its title's line, while the
 * content scrolls under it (the ask button). The tabs' layout gives it; elsewhere there is none.
 */
export const ScreenCorner = createContext<ReactNode>(null);
/** The size of what is in the corner: a round button, as big as the ones beside the title. */
const CORNER = 40;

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
  /** Shown as a sheet over another screen (`presentation: 'modal'`), under the sheet's own header. */
  sheet?: boolean;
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
  /** The scroll view, for a screen that moves it itself (a conversation keeps its newest message in view). */
  scrollRef?: AnimatedRef<Animated.ScrollView>;
  /** Receives where the content is scrolled to, and how far is left to its end. */
  scrollPosition?: SharedValue<ScrollPosition>;
  onContentSizeChange?: (width: number, height: number) => void;
  /**
   * How far the footer is raised, e.g. above the keyboard; the content's window ends above it.
   * A screen that raises its footer keeps its content clear of the keyboard itself.
   */
  footerLift?: SharedValue<number>;
}

export interface ScrollPosition {
  y: number;
  /** How much further the content can scroll down; 0 (or less) at its end. */
  toEnd: number;
  /** The scroll view's own height, the bar over its top included. */
  height: number;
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
  sheet = false,
  width = 'reading',
  footer,
  footerSolid = false,
  contentStyle,
  bottomInset = false,
  scrollProgress,
  scrollRef,
  scrollPosition,
  onContentSizeChange,
  footerLift,
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pageHeader = useHeaderInset();
  const sheetHeader = useSheetHeaderInset();
  const header = sheet ? sheetHeader : pageHeader;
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
  const unlifted = useSharedValue(0);
  const lift = footerLift ?? unlifted;
  const windowStyle = useAnimatedStyle(() => ({ bottom: windowBottom + lift.value }));
  const footerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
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
  // Where the content is scrolled to, as the scroll view last said; null before it has said.
  const offset = useSharedValue<number | null>(null);

  // A tab's corner: a place is kept for it at the start of the title's line. It rides up with the title, then
  // stays at the top of the screen on the canopy, so it is always at hand.
  const corner = useContext(ScreenCorner);
  const cornered = tab && !!title && corner != null;
  const [cornerY, setCornerY] = useState<number | null>(null);
  const columnStart = padding + Math.max(0, (layout.width - 2 * padding - column) / 2);
  const cornerRest = insets.top + 8 + (cornerY ?? 0);
  const cornerTop = insets.top + 4;
  // Measured from where the content rests now: a tab is first laid out before the safe area is known.
  const cornerStyle = useAnimatedStyle(() => {
    const y = offset.value;
    return { transform: [{ translateY: Math.max(cornerTop - cornerRest, y === null ? 0 : rest - y) }] };
  });

  // Revealing a view: where it stands in the column, as an offset of the scroll view. Content rests at `rest`;
  // the column starts `contentTop` down the content, and the bar covers `bar` of the window's top.
  const ownScrollView = useAnimatedRef<Animated.ScrollView>();
  const scrollView = scrollRef ?? ownScrollView;
  const columnRef = useRef<HostInstance>(null);
  const extent = useRef({ content: 0, window: 0 });
  const handled = useRef(false);
  const contentTop = (tab ? 8 : padding) + topInset;
  const reveal = useCallback<Reveal>(
    (view) => {
      const column = columnRef.current;
      if (!view || !column || handled.current) return;
      view.measureLayout(
        column,
        (_x: number, y: number) => {
          const end = Math.max(rest, extent.current.content - extent.current.window);
          const offset = Math.max(rest, Math.min(end, contentTop + y - bar - REVEAL_MARGIN));
          scrollView.current?.scrollTo({ y: offset, animated: true });
        },
        () => {},
      );
    },
    [rest, contentTop, bar, scrollView],
  );

  const onScroll = useAnimatedScrollHandler({
    // Where a drag or a fling ends is said again: the last move is not always reported.
    onEndDrag: (e) => offset.set(e.contentOffset.y),
    onMomentumEnd: (e) => offset.set(e.contentOffset.y),
    onScroll: (e) => {
      lifted.set(Math.min(1, Math.max(0, (e.contentOffset.y - rest) / 28)));
      offset.set(e.contentOffset.y);
      scrollPosition?.set({
        y: e.contentOffset.y,
        toEnd: e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y,
        height: e.layoutMeasurement.height,
      });
      if (!scrollProgress) return;
      const range = e.contentSize.height - e.layoutMeasurement.height;
      scrollProgress.set(range > 0 ? Math.min(1, Math.max(0, e.contentOffset.y / range)) : 0);
    },
  });

  // Dusk at the top of the photograph, under the content: it keeps the clock and the titles readable on a bright picture.
  const dusk = bar + (tab ? 96 : 60);
  // Once cards slide under the bar, the canopy closes over it, and over a tab's corner where it stays.
  // (A thin shade over white paper would only look like fog.)
  const shelf = cornered ? cornerTop + CORNER + 6 - bar : 0;
  const canopy = bar + shelf + 18;
  const canopyStyle = useAnimatedStyle(() => ({ opacity: lifted.value }));

  const scroller = (
    <Animated.ScrollView
      ref={scrollView}
      onContentSizeChange={(width, height) => {
        extent.current.content = height;
        onContentSizeChange?.(width, height);
      }}
      onLayout={(e) => {
        extent.current.window = e.nativeEvent.layout.height;
      }}
      // Once the reader scrolls, nothing moves the content for them any more.
      onScrollBeginDrag={() => {
        handled.current = true;
      }}
      style={footer ? [styles.under, { bottom: -covered }] : null}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      // Scrolling through what was typed for (search results, a form) puts the keyboard away.
      keyboardDismissMode="on-drag"
      // iOS: the keyboard pushes the content up, so the field being typed in stays in view.
      // Not where the footer rises with the keyboard: the content's window ends above it already.
      automaticallyAdjustKeyboardInsets={!footerLift}
      // When the keyboard comes up the scroll view is told to stay where it is, and without this that
      // position is first clamped as if there were no header above it: the content would jump under the bar.
      scrollToOverflowEnabled
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={[fill, { padding, paddingTop: (tab ? 8 : padding) + topInset, paddingBottom: padding * 2 + bottom + covered }]}>
      {/* The column is centred here, not on the scroll view's own container, which the platform places itself. */}
      <View ref={columnRef} collapsable={false} style={[styles.column, { maxWidth: column, gap: layout.gap }, contentStyle]}>
        <RevealContext.Provider value={reveal}>
          <SheetBleed.Provider value={bleed}>
            {title ? (
              <View style={styles.titleRow}>
                {cornered ? <View style={styles.cornerPlace} onLayout={(e) => setCornerY(e.nativeEvent.layout.y)} /> : null}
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
        </RevealContext.Provider>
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
        {footer ? <Animated.View style={[styles.under, styles.window, windowStyle]}>{scroller}</Animated.View> : scroller}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.dusk,
            canopyStyle,
            {
              height: canopy,
              backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, 0.96)} 0%, ${alpha(sceneShade, 0.93)} ${Math.round(((bar + shelf - 6) / canopy) * 100)}%, ${alpha(sceneShade, 0)} 100%)`,
            },
          ]}
        />
        {cornered && cornerY !== null ? (
          <Animated.View style={[styles.corner, { top: cornerRest, start: columnStart }, cornerStyle]}>{corner}</Animated.View>
        ) : null}
        {footer ? <View pointerEvents="none" style={styles.flex} /> : null}
        {footer ? (
          footerSolid ? (
            // Paper, exactly as wide as the reading sheet that ends in it: the forest stays visible beside both.
            <Animated.View
              onLayout={(e) => setDock(e.nativeEvent.layout.height)}
              style={[
                footerStyle,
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
            </Animated.View>
          ) : (
            <Animated.View
              onLayout={(e) => setDock(e.nativeEvent.layout.height)}
              style={[
                footerStyle,
                {
                  paddingHorizontal: padding,
                  paddingTop: theme.spacing.sm,
                  paddingBottom: footerBottom,
                  backgroundColor: alpha(sceneShade, 0.78),
                },
              ]}>
              <View
                pointerEvents="none"
                style={[styles.fade, { backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, 0)}, ${alpha(sceneShade, 0.78)})` }]}
              />
              <View style={[styles.footerInner, { maxWidth: column }]}>{footer}</View>
            </Animated.View>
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
  // On the title's line, like the buttons at its other end.
  cornerPlace: { width: CORNER, height: CORNER, marginBottom: 6 },
  corner: { position: 'absolute' },
  dusk: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, top: -36, height: 36 },
  footerInner: { width: '100%', alignSelf: 'center' },
  footerPaper: { width: '100%', alignSelf: 'center' },
});
