/**
 * Full-screen image viewer: pinch to zoom (1–5×), drag to pan when zoomed,
 * double-tap to zoom in/out, and drag down to close when not zoomed.
 * Gestures run on the UI thread with Reanimated shared values.
 *
 * Opened with `figure=1` for a numbered figure, a single tap on a number shows
 * its name (interactive figure).
 */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type AnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useCatalog } from '@/catalog/store';
import type { FigureLabel, FigureLabels } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { containRect, labelAt, toImagePoint, type ContainRect } from '@/lib/figure';
import { faDigits } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { AppText, EmptyState, Icon, useLayout, useTheme } from '@/ui';
import { containerDirection } from '@/ui/bidi';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const DISMISS_DISTANCE = 120;
const SPRING = { damping: 20, stiffness: 220 };

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

interface FigureState {
  rect: ContainRect | null;
  selected: FigureLabel | null;
}

/**
 * The interactive figure's state, kept outside the screen component: the gesture
 * hooks read shared values when their owner re-renders, so a tap must only
 * re-render the ring and the answer panel, never the screen itself.
 */
function createFigureStore() {
  let state: FigureState = { rect: null, selected: null };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<FigureState>) {
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
type FigureStore = ReturnType<typeof createFigureStore>;

function useFigureState(store: FigureStore): FigureState {
  return useSyncExternalStore(store.subscribe, store.get);
}

export default function ImageViewerScreen() {
  const catalog = useCatalog();
  const { asset, caption, figure: figureParam } = useLocalSearchParams<{ asset: string; caption?: string; figure?: string }>();
  const source = asset ? catalog.image(asset) : undefined;
  const figure = asset && figureParam === '1' ? catalog.figure(asset) : undefined;
  const [store] = useState(createFigureStore);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const layout = useLayout();
  const [panel, setPanel] = useState(0);
  const [loaded, setLoaded] = useState<number | null>(null);

  // A picture that would reach under the caption gets the room between the status bar and the caption
  // instead: on a phone there is black to spare, on a tablet held sideways there is not.
  const aspect = figure ? figure.width / figure.height : loaded;
  const spare = aspect ? (layout.height - Math.min(layout.height, layout.width / aspect)) / 2 : panel;
  const tight = panel > 0 && spare < panel;

  const width = useSharedValue(1);
  const height = useSharedValue(1);
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const start = useSharedValue({ scale: 1, tx: 0, ty: 0, originX: 0, originY: 0 });

  const close = () => router.back();

  /** Keeps a zoomed image from being dragged past its edges. */
  const settle = (targetScale: number) => {
    'worklet';
    const s = clamp(targetScale, MIN_SCALE, MAX_SCALE);
    const maxX = (width.value * (s - 1)) / 2;
    const maxY = (height.value * (s - 1)) / 2;
    scale.value = withSpring(s, SPRING);
    tx.value = withSpring(clamp(tx.value, -maxX, maxX), SPRING);
    ty.value = withSpring(clamp(ty.value, -maxY, maxY), SPRING);
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      'worklet';
      start.value = {
        scale: scale.value,
        tx: tx.value,
        ty: ty.value,
        originX: e.focalX - width.value / 2,
        originY: e.focalY - height.value / 2,
      };
    },
    onUpdate: (e) => {
      'worklet';
      const s0 = start.value;
      // Slightly past the limits while pinching; it springs back on release.
      const next = clamp(s0.scale * e.scale, MIN_SCALE * 0.8, MAX_SCALE * 1.2);
      // Keep the content point that started under the fingers under the fingers.
      tx.value = e.focalX - width.value / 2 - (next * (s0.originX - s0.tx)) / s0.scale;
      ty.value = e.focalY - height.value / 2 - (next * (s0.originY - s0.ty)) / s0.scale;
      scale.value = next;
    },
    onDeactivate: () => {
      'worklet';
      settle(scale.value);
    },
  });

  const pan = usePanGesture({
    maxPointers: 1,
    onActivate: () => {
      'worklet';
      start.value = { ...start.value, tx: tx.value, ty: ty.value };
    },
    onUpdate: (e) => {
      'worklet';
      if (scale.value > MIN_SCALE) {
        tx.value = start.value.tx + e.translationX;
        ty.value = start.value.ty + e.translationY;
      } else {
        ty.value = e.translationY;
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (scale.value <= MIN_SCALE && Math.abs(e.translationY) > DISMISS_DISTANCE) {
        scheduleOnRN(close);
        return;
      }
      settle(scale.value);
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet';
      if (scale.value > MIN_SCALE) {
        scale.value = withTiming(MIN_SCALE);
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        return;
      }
      // Zoom towards the tapped point.
      const s = DOUBLE_TAP_SCALE;
      const maxX = (width.value * (s - 1)) / 2;
      const maxY = (height.value * (s - 1)) / 2;
      scale.value = withTiming(s);
      tx.value = withTiming(clamp(-(e.x - width.value / 2) * (s - 1), -maxX, maxX));
      ty.value = withTiming(clamp(-(e.y - height.value / 2) * (s - 1), -maxY, maxY));
    },
  });

  /** A tap at a point of the unzoomed image (points), with the zoom it was made at. */
  const onFigureTap = (x: number, y: number, zoom: number) => {
    const { rect } = store.get();
    if (!figure || !rect) return;
    const p = toImagePoint(rect, x, y);
    const hit = labelAt(figure, p.x, p.y, rect.scale * zoom) ?? null;
    if (hit) haptics.tap();
    store.set({ selected: hit });
  };

  const singleTap = useTapGesture({
    numberOfTaps: 1,
    onActivate: (e) => {
      'worklet';
      // Undo the zoom and pan: the transform scales around the stage's centre.
      const s = scale.value;
      const x = (e.x - width.value / 2 - tx.value) / s + width.value / 2;
      const y = (e.y - height.value / 2 - ty.value) / s + height.value / 2;
      scheduleOnRN(onFigureTap, x, y, s);
    },
  });

  const gesture = useExclusiveGestures(doubleTap, singleTap, useSimultaneousGestures(pinch, pan));

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  // Keep the selection ring's line thin at any zoom.
  const ringStyle = useAnimatedStyle(() => ({ borderWidth: 3 / scale.value }));

  // Fade the backdrop while dragging down to close.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: scale.value > MIN_SCALE ? 1 : 1 - Math.min(Math.abs(ty.value) / (DISMISS_DISTANCE * 3), 0.6),
  }));

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      {source ? (
        <GestureDetector gesture={gesture}>
          <Animated.View
            style={[styles.stage, tight ? { marginTop: insets.top, marginBottom: panel } : null]}
            onLayout={(e) => {
              const layout = e.nativeEvent.layout;
              width.value = layout.width;
              height.value = layout.height;
              if (figure) store.set({ rect: containRect(layout.width, layout.height, figure.width, figure.height) });
            }}>
            <Animated.View style={[styles.fill, imageStyle]}>
              <Image
                source={source}
                contentFit="contain"
                style={styles.fill}
                accessibilityLabel={caption || undefined}
                transition={150}
                onLoad={(e) => setLoaded(e.source.width / e.source.height)}
              />
              {figure ? <FigureRing store={store} figure={figure} ringStyle={ringStyle} /> : null}
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      ) : (
        <View style={[styles.missing, { backgroundColor: theme.colors.background }]}>
          <EmptyState icon="image-outline" title={t.common.notFound} tone="neutral" />
        </View>
      )}

      <Pressable
        onPress={close}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t.common.close}
        style={[styles.close, { top: insets.top + 8, start: 16 }]}>
        <Icon name="close" size={22} tint="#fff" />
      </Pressable>

      {figure ? (
        <View
          style={[styles.caption, styles.figurePanel, { paddingBottom: insets.bottom + 16 }]}
          pointerEvents="none"
          onLayout={(e) => setPanel(e.nativeEvent.layout.height)}>
          {caption ? (
            <AppText variant="caption" bidi align="center" style={styles.captionMuted}>
              {caption}
            </AppText>
          ) : null}
          <FigureAnswer store={store} />
        </View>
      ) : caption ? (
        <View
          style={[styles.caption, { paddingBottom: insets.bottom + 16 }]}
          pointerEvents="none"
          onLayout={(e) => setPanel(e.nativeEvent.layout.height)}>
          <AppText bidi align="center" style={styles.captionText}>
            {caption}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

/** A ring around the selected number; it lives inside the zoomed layer, so it zooms with the image. */
function FigureRing({
  store,
  figure,
  ringStyle,
}: {
  store: FigureStore;
  figure: FigureLabels;
  ringStyle: AnimatedStyle<ViewStyle>;
}) {
  const { rect, selected } = useFigureState(store);
  if (!rect || !selected) return null;
  const ring = Math.max(figure.radius * rect.scale + 6, 12);
  return (
    // Physical coordinates: lay the overlay out left-to-right whatever the app direction.
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, containerDirection('ltr')]}>
      <Animated.View
        style={[
          styles.ring,
          ringStyle,
          {
            left: rect.x + selected.x * rect.scale - ring,
            top: rect.y + selected.y * rect.scale - ring,
            width: ring * 2,
            height: ring * 2,
            borderRadius: ring,
          },
        ]}
      />
    </View>
  );
}

function FigureAnswer({ store }: { store: FigureStore }) {
  const { selected } = useFigureState(store);
  return (
    <View accessibilityLiveRegion="polite" style={styles.answer}>
      {selected ? (
        <>
          <View style={styles.badge}>
            <AppText variant="label" weight="bold" style={styles.badgeText}>
              {faDigits(selected.n)}
            </AppText>
          </View>
          <AppText variant="title" weight="bold" bidi style={styles.captionText}>
            {selected.name}
          </AppText>
        </>
      ) : (
        <AppText variant="caption" align="center" style={styles.captionMuted}>
          {t.figure.viewerHint}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { backgroundColor: '#000' },
  stage: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  missing: { flex: 1, justifyContent: 'center' },
  close: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    // Grey, not a white veil: it also has to show on a white picture that reaches the corner.
    backgroundColor: 'rgba(60,60,60,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  caption: {
    position: 'absolute',
    start: 0,
    end: 0,
    bottom: 0,
    paddingTop: 24,
    paddingHorizontal: 24,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  captionText: { color: '#fff' },
  badgeText: { color: '#2B2006' },
  captionMuted: { color: 'rgba(255,255,255,0.75)' },
  figurePanel: { paddingTop: 14, gap: 10, backgroundColor: 'rgba(0,0,0,0.6)' },
  answer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 40 },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E3AE4A' },
  ring: { position: 'absolute', borderColor: '#E3AE4A', backgroundColor: 'rgba(227, 174, 74, 0.24)' },
});
