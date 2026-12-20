/**
 * A book taken off the shelf and opened, and closed and put back when the reader returns.
 *
 * The shelf's own screen plays both halves, over itself: the book lifts off the shelf to the
 * middle of the window, its cover swings open on its bound edge (the right one: a Persian
 * book), and the first page grows until it is the whole window. Then the book's page is pushed
 * with a fade, over paper of the same color. The open book stays there, under that page, for
 * as long as it is being read; when the shelf's screen has the focus again the same steps run
 * backwards and the book stands on the shelf where it was.
 *
 * With "reduce motion" on nothing is played: the page is simply pushed.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { alpha, mix } from '@/ui/color';
import { AppText, useLayout, useTheme, type GlyphName } from '@/ui';

import { bookArt, PAPER } from '../bookArt';
import type { Volume } from '../shelf';
import { BookCover } from './BookCover';

/** Where a book stands in the window. */
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Opened {
  volume: Volume;
  glyph: GlyphName;
  from: Rect;
}

/** The three movements, each 0 to 1: off the shelf to the middle, the cover open, the page filling the window. */
const OPEN = { lift: 320, cover: 520, coverAt: 200, fill: 420, fillAt: 600, pushAt: 800 };
const CLOSE = { wait: 240, fill: 380, cover: 480, coverAt: 260, lift: 340, liftAt: 640, end: 1000 };

const inOut = Easing.inOut(Easing.cubic);
const out = Easing.out(Easing.cubic);

function openBookPage(volume: Volume) {
  router.push({ pathname: '/course/[courseId]/book/[bookId]', params: { courseId: volume.courseId, bookId: volume.id } });
}

export interface BookOpening {
  /** Opens a volume from where `node` stands. */
  open: (volume: Volume, glyph: GlyphName, node: HostInstance | null) => void;
  /** Remembers each book's view on the shelf, to put it back where it stands when it closes. */
  place: (bookId: string, node: HostInstance | null) => void;
  /** The book that is off the shelf: its place there is left empty meanwhile. */
  awayId: string | null;
  /** Lies over the whole screen; render it after the screen's content. */
  overlay: ReactNode;
}

export function useBookOpening(): BookOpening {
  const reduceMotion = useReducedMotion();
  const [opened, setOpened] = useState<Opened | null>(null);
  const nodes = useRef(new Map<string, HostInstance>());
  // Whether the book's page has been pushed: the next focus of this screen is the return from it.
  const pushed = useRef(false);
  /** From the tap until the book is back: a second tap meanwhile does nothing. */
  const busy = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const lift = useSharedValue(0);
  const cover = useSharedValue(0);
  const fill = useSharedValue(0);

  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(setTimeout(run, ms));
  }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const place = useCallback((bookId: string, node: HostInstance | null) => {
    if (node) nodes.current.set(bookId, node);
    else nodes.current.delete(bookId);
  }, []);

  const open = useCallback(
    (volume: Volume, glyph: GlyphName, node: HostInstance | null) => {
      if (busy.current) return;
      haptics.tap();
      if (reduceMotion || !node) return openBookPage(volume);
      busy.current = true;
      node.measureInWindow((x, y, width, height) => {
        if (!(width > 0 && height > 0)) {
          busy.current = false;
          return openBookPage(volume);
        }
        setOpened({ volume, glyph, from: { x, y, width, height } });
        // The animation is the point here, and it is short: it plays even where the system slows others down.
        const motion = { reduceMotion: ReduceMotion.Never };
        lift.set(0);
        cover.set(0);
        fill.set(0);
        lift.set(withTiming(1, { duration: OPEN.lift, easing: out, ...motion }));
        cover.set(withDelay(OPEN.coverAt, withTiming(1, { duration: OPEN.cover, easing: inOut, ...motion })));
        fill.set(withDelay(OPEN.fillAt, withTiming(1, { duration: OPEN.fill, easing: inOut, ...motion })));
        later(OPEN.pushAt, () => {
          pushed.current = true;
          openBookPage(volume);
        });
      });
    },
    [reduceMotion, lift, cover, fill, later],
  );

  // Back on the shelf's screen: close the book and put it back.
  useFocusEffect(
    useCallback(() => {
      if (!pushed.current) return;
      pushed.current = false;
      const close = (from?: Rect) => {
        if (from) setOpened((current) => (current ? { ...current, from } : current));
        const motion = { reduceMotion: ReduceMotion.Never };
        fill.set(withDelay(CLOSE.wait, withTiming(0, { duration: CLOSE.fill, easing: inOut, ...motion })));
        cover.set(withDelay(CLOSE.wait + CLOSE.coverAt, withTiming(0, { duration: CLOSE.cover, easing: inOut, ...motion })));
        lift.set(withDelay(CLOSE.wait + CLOSE.liftAt, withTiming(0, { duration: CLOSE.lift, easing: inOut, ...motion })));
        later(CLOSE.wait + CLOSE.end, () => {
          busy.current = false;
          setOpened(null);
        });
      };
      // The shelf may have moved meanwhile (the window was turned, the page scrolled): the book goes back to where its place is now.
      const node = opened ? nodes.current.get(opened.volume.id) : undefined;
      if (node) {
        node.measureInWindow((x, y, width, height) => close(width > 0 && height > 0 ? { x, y, width, height } : undefined));
      } else {
        close();
      }
    }, [opened, lift, cover, fill, later]),
  );

  return {
    open,
    place,
    awayId: opened?.volume.id ?? null,
    overlay: opened ? <OpenBook opened={opened} lift={lift} cover={cover} fill={fill} /> : null,
  };
}

interface OpenBookProps {
  opened: Opened;
  lift: SharedValue<number>;
  cover: SharedValue<number>;
  fill: SharedValue<number>;
}

function OpenBook({ opened, lift, cover, fill }: OpenBookProps) {
  const theme = useTheme();
  const layout = useLayout();
  const { volume, glyph, from } = opened;
  const art = bookArt(volume, volume.courseId);
  // Where the overlay itself starts in the window (0, 0 on a full-window screen), so window positions can be used inside it.
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const root = useRef<HostInstance>(null);

  const W = layout.width;
  const H = layout.height;
  const ratio = from.height / from.width;
  // Open, the book is two covers wide: each half as wide as fits, and not taller than a good part of the window.
  const width = Math.round(Math.min(W / 2 - 16, (H * 0.44) / ratio, 360));
  const height = Math.round(width * ratio);
  const fromX = from.x - origin.x;
  const fromY = from.y - origin.y;
  const scale0 = from.width / width;
  const midX = (W - width) / 2;
  const midY = Math.max(24, (H - height) / 2 - H * 0.03);
  const paper = theme.colors.background;

  // The closed book: where it is and how large, as it leaves the shelf. Once open it hangs on the page's
  // right edge, so it is carried out of the window as the page grows.
  const coverStyle = useAnimatedStyle(() => {
    const s = interpolate(lift.value, [0, 1], [scale0, 1]);
    // Opening shifts the book half its width to the left, so the open book is centred on its spine.
    const x = interpolate(lift.value, [0, 1], [fromX, midX]) - (cover.value * width) / 2;
    const y = interpolate(lift.value, [0, 1], [fromY, midY]);
    const f = fill.value;
    const pageRight = interpolate(f, [0, 1], [x + width * s, W]);
    const pageMid = interpolate(f, [0, 1], [y + (height * s) / 2, H / 2]);
    return {
      opacity: 1 - f * f,
      transform: [{ translateX: pageRight - width * s }, { translateY: pageMid - (height * s) / 2 }, { scale: s }],
    };
  });
  // The cover turns on its bound edge, towards the reader.
  const turnStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1400 }, { rotateY: `${cover.value * 178}deg` }],
  }));
  const frontStyle = useAnimatedStyle(() => ({ opacity: cover.value < 0.5 ? 1 : 0 }));
  const insideStyle = useAnimatedStyle(() => ({ opacity: cover.value < 0.5 ? 0 : 1 }));
  // The pages under the cover; at the end the first one grows into the whole window.
  const pagesStyle = useAnimatedStyle(() => {
    const s = interpolate(lift.value, [0, 1], [scale0, 1]);
    const x = interpolate(lift.value, [0, 1], [fromX, midX]) - (cover.value * width) / 2;
    const y = interpolate(lift.value, [0, 1], [fromY, midY]);
    const f = fill.value;
    return {
      left: interpolate(f, [0, 1], [x, 0]),
      top: interpolate(f, [0, 1], [y, 0]),
      width: interpolate(f, [0, 1], [width * s, W]),
      height: interpolate(f, [0, 1], [height * s, H]),
      borderRadius: interpolate(f, [0, 1], [width * s * 0.03, 0]),
      // Under the closed cover it must not show round its edges.
      opacity: Math.min(1, cover.value * 12),
    };
  });
  const pageTextStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - fill.value * 2.2) }));
  const shadeStyle = useAnimatedStyle(() => ({ opacity: lift.value * (1 - fill.value) }));
  const shadowStyle = useAnimatedStyle(() => {
    const s = interpolate(lift.value, [0, 1], [scale0, 1]);
    const x = interpolate(lift.value, [0, 1], [fromX, midX]) - (cover.value * width) / 2;
    const y = interpolate(lift.value, [0, 1], [fromY, midY]);
    return {
      opacity: lift.value * (1 - fill.value),
      transform: [{ translateX: x }, { translateY: y }, { scaleX: s * (1 + cover.value) }, { scaleY: s }],
    };
  });

  return (
    <View
      ref={root}
      onLayout={() => root.current?.measureInWindow((x, y) => setOrigin({ x, y }))}
      // Left-to-right inside, so `left` and the measured window positions mean the same thing.
      style={styles.root}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(theme.colors.sceneShade, 0.5) }, shadeStyle]} />
      <Animated.View pointerEvents="none" style={[styles.shadow, { width, height }, shadowStyle]} />
      <Animated.View style={[styles.pages, { backgroundColor: paper }, pagesStyle]}>
        {/* The title page, as the cover lifts off it. */}
        <Animated.View style={[styles.titlePage, { width, height }, pageTextStyle]}>
          <View style={[styles.pageRule, { backgroundColor: alpha(theme.dark ? art.onDark : art.onLight, 0.5) }]} />
          <AppText variant="title" weight="extrabold" align="center" numberOfLines={3} style={styles.pageTitle}>
            {volume.title}
          </AppText>
          {volume.subtitle ? (
            <AppText variant="caption" color="textMuted" align="center" numberOfLines={2} style={styles.pageTitle}>
              {volume.subtitle}
            </AppText>
          ) : null}
          <View style={[styles.pageRule, { backgroundColor: alpha(theme.dark ? art.onDark : art.onLight, 0.5) }]} />
        </Animated.View>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.cover, { width, height }, coverStyle]}>
        <Animated.View style={[styles.turn, { width, height }, turnStyle]}>
          <Animated.View style={[StyleSheet.absoluteFill, frontStyle]}>
            <BookCover book={volume} glyph={glyph} width={width} height={height} />
          </Animated.View>
          {/* The inside of the cover: its endpaper, seen once it has turned past the edge. */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              styles.inside,
              {
                borderRadius: width * 0.03,
                padding: width * 0.045,
                backgroundColor: art.base,
                borderColor: alpha(art.deep, 0.4),
              },
              insideStyle,
            ]}>
            {/* The endpaper pasted inside the board, darker towards the fold. */}
            <View
              style={[
                styles.endpaper,
                {
                  borderRadius: width * 0.015,
                  backgroundColor: mix(PAPER, art.base, volume.kind === 'jozve' ? 0.12 : 0.22),
                  backgroundImage: `linear-gradient(to right, ${alpha('#000000', 0.2)}, ${alpha('#000000', 0)} 26%)`,
                },
              ]}
            />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, direction: 'ltr', overflow: 'hidden' },
  shadow: {
    position: 'absolute',
    left: 0,
    top: 0,
    transformOrigin: 'left top',
    borderRadius: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.01)',
    boxShadow: '0 26px 60px rgba(0, 12, 6, 0.55)',
  },
  pages: { position: 'absolute', overflow: 'hidden' },
  titlePage: { direction: 'rtl', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18 },
  pageTitle: { alignSelf: 'stretch' },
  pageRule: { width: 44, height: 2, borderRadius: 1 },
  cover: { position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' },
  turn: { transformOrigin: 'right center' },
  inside: { borderWidth: StyleSheet.hairlineWidth },
  endpaper: { flex: 1 },
});
