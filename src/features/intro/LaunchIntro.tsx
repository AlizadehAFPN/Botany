/**
 * The animated launch intro.
 *
 * The native splash shows only the seed (the logo's nucleus). This picks up from
 * exactly that frame: the seed beats once, the vine grows round it (the circle of
 * review), the leaf unfolds, the name rises, and everything fades into the app.
 * Tap anywhere to skip. With "reduce motion" on, the finished logo shows briefly instead.
 *
 * Built from plain views and small images, so it needs no native module. Shapes come
 * from geometry.ts, generated together with the icons by scripts/brand/build.py.
 */
import { Image, type ImageSource } from 'expo-image';
import { useCallback, useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { t } from '@/i18n/fa';
import { AppText, useTheme } from '@/ui';

import { CANVAS, LEAF_BASE, MARK_COLORS, NUCLEUS, RING_RADIUS, VINE_SPINE, VINE_SWEEP } from './geometry';

/**
 * Width of the logo canvas in dp. Must equal `imageWidth` of expo-splash-screen in
 * app.json: the native splash draws its seed in the same canvas, so they line up.
 */
export const INTRO_MARK_SIZE = 200;

const SIZE = INTRO_MARK_SIZE;
/** dp per canvas unit */
const K = SIZE / CANVAS;
/** How far the logo rises to make room for the name. */
const LIFT = 46;
/** Bottom of the vine's circle below the nucleus, in dp. */
const RING_BOTTOM = (RING_RADIUS + 36) * K;
const GLOW_SIZE = SIZE * 2.6;
/** Diameter of the round cap riding on the vine's growing tip, at its thickest (canvas units). */
const CAP = Math.max(...VINE_SPINE.map((p) => p[2]));
/** The sweep starts this many degrees before the vine's tail, so the tail's round end shows whole. */
const SWEEP_PAD = 5;
/** The leaf starts turned this far (clockwise) and swings into place as it grows. */
const LEAF_FOLD_DEG = 26;
/** Never keep the app covered longer than this, even if an animation callback is lost. */
const FAILSAFE_MS = 4500;

const IMAGES = {
  light: {
    vine: require('@/assets/images/intro/vine-light.png'),
    leaf: require('@/assets/images/intro/leaf-light.png'),
  },
  dark: {
    vine: require('@/assets/images/intro/vine-dark.png'),
    leaf: require('@/assets/images/intro/leaf-dark.png'),
  },
};
const GLOW_IMAGE = require('@/assets/images/intro/glow.png');

interface LaunchIntroProps {
  /** Called once the intro is on screen (hide the native splash here). */
  onShown?: () => void;
  /** Called when the intro has faded out and can be unmounted. */
  onDone: () => void;
}

export function LaunchIntro({ onShown, onDone }: LaunchIntroProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const scheme = theme.dark ? 'dark' : 'light';
  const colors = MARK_COLORS[scheme];
  const glowOpacity = theme.dark ? 0.16 : 0.2;

  const seed = useSharedValue(1);
  const grow = useSharedValue(0);
  const leaf = useSharedValue(0);
  const ripple = useSharedValue(0);
  const glow = useSharedValue(0);
  const lift = useSharedValue(0);
  const tagline = useSharedValue(0);
  const exit = useSharedValue(0);

  const leave = useCallback(
    (delay: number, duration: number) => {
      exit.set(
        withDelay(
          delay,
          withTiming(1, { duration, easing: Easing.in(Easing.quad) }, (finished) => {
            if (finished) scheduleOnRN(onDone);
          }),
        ),
      );
    },
    [exit, onDone],
  );

  useEffect(() => {
    const failsafe = setTimeout(onDone, FAILSAFE_MS);
    if (reduceMotion) {
      grow.set(1);
      leaf.set(1);
      glow.set(1);
      lift.set(1);
      tagline.set(1);
      leave(700, 300);
      return () => clearTimeout(failsafe);
    }
    // the seed beats once…
    seed.set(
      withSequence(
        withTiming(1.22, { duration: 260, easing: Easing.out(Easing.quad) }),
        withSpring(1, { damping: 8, stiffness: 160 }),
      ),
    );
    // …the vine grows round it…
    grow.set(withDelay(200, withTiming(1, { duration: 900, easing: Easing.bezier(0.55, 0.05, 0.25, 1) })));
    // …closing the circle sends out a ripple, and the leaf unfolds
    ripple.set(withDelay(1000, withTiming(1, { duration: 800, easing: Easing.out(Easing.cubic) })));
    leaf.set(withDelay(950, withSpring(1, { damping: 10, stiffness: 110, mass: 0.9 })));
    glow.set(withDelay(900, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) })));
    // then the logo rises and the name appears
    lift.set(withDelay(1350, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })));
    tagline.set(withDelay(1550, withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) })));
    leave(2350, 450);
    return () => clearTimeout(failsafe);
  }, [reduceMotion, onDone, leave, seed, grow, leaf, ripple, glow, lift, tagline]);

  const skip = useCallback(() => leave(0, 260), [leave]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -LIFT * lift.value }, { scale: 1 + 0.06 * exit.value }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.value * glowOpacity,
    transform: [{ translateY: -LIFT * lift.value }, { scale: 0.7 + 0.3 * glow.value }],
  }));
  const seedStyle = useAnimatedStyle(() => ({ transform: [{ scale: seed.value }] }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: ripple.value > 0 ? 0.45 * (1 - ripple.value) : 0,
    transform: [{ scale: 1 + 0.3 * ripple.value }],
  }));
  // While growing, the vine is revealed by the sweep; once grown, the plain image takes over.
  const growingStyle = useAnimatedStyle(() => ({ opacity: grow.value > 0 && grow.value < 1 ? 1 : 0 }));
  const grownStyle = useAnimatedStyle(() => ({ opacity: grow.value >= 1 ? 1 : 0 }));
  const tipStyle = useAnimatedStyle(() => {
    const k = Math.min(1, Math.max(0, grow.value)) * (VINE_SPINE.length - 1);
    const i = Math.min(Math.floor(k), VINE_SPINE.length - 2);
    const f = k - i;
    const a = VINE_SPINE[i];
    const b = VINE_SPINE[i + 1];
    return {
      opacity: grow.value > 0 && grow.value < 1 ? 1 : 0,
      transform: [
        { translateX: (a[0] + (b[0] - a[0]) * f - CAP / 2) * K },
        { translateY: (a[1] + (b[1] - a[1]) * f - CAP / 2) * K },
        { scale: (a[2] + (b[2] - a[2]) * f) / CAP },
      ],
    };
  });
  const leafStyle = useAnimatedStyle(() => {
    const g = Math.max(leaf.value, 0.001);
    return {
      opacity: leaf.value > 0.01 ? 1 : 0,
      transform: [{ rotate: `${(1 - g) * LEAF_FOLD_DEG}deg` }, { scale: g }],
    };
  });
  const titleStyle = useAnimatedStyle(() => ({
    opacity: lift.value,
    transform: [{ translateY: (1 - lift.value) * 16 }],
  }));
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: tagline.value,
    transform: [{ translateY: (1 - tagline.value) * 10 }],
  }));

  const images = IMAGES[scheme];

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }, overlayStyle]}
      onLayout={onShown}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={skip}
        accessibilityRole="button"
        accessibilityLabel={`${t.appName}. ${t.intro.skip}`}>
        <View style={styles.center} pointerEvents="none">
          <Animated.View style={[styles.glow, glowStyle]}>
            <Image source={GLOW_IMAGE} style={styles.glow} tintColor={theme.colors.accentBright} />
          </Animated.View>
        </View>

        <View style={styles.center} pointerEvents="none">
          <Animated.View style={[styles.mark, markStyle]}>
            <Animated.View style={[styles.ripple, { borderColor: colors.leaf }, rippleStyle]} />
            <Animated.View style={[styles.full, growingStyle]}>
              <VineSweep grow={grow} source={images.vine} />
            </Animated.View>
            <Animated.View style={[styles.full, grownStyle]}>
              <Image source={images.vine} style={styles.full} />
            </Animated.View>
            <Animated.View style={[styles.tip, { backgroundColor: colors.vine }, tipStyle]} />
            <Animated.View style={[styles.leaf, leafStyle]}>
              <Image source={images.leaf} style={styles.full} />
            </Animated.View>
            <Animated.View style={[styles.seed, { backgroundColor: colors.nucleus }, seedStyle]} />
          </Animated.View>
        </View>

        <View style={styles.titleBlock} pointerEvents="none">
          <Animated.View style={titleStyle}>
            <AppText variant="display" weight="bold" align="center" style={styles.name}>
              {t.appName}
            </AppText>
          </Animated.View>
          <Animated.View style={taglineStyle}>
            <AppText variant="body" weight="medium" color="textMuted" align="center">
              {t.intro.tagline}
            </AppText>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * The vine image, shown only inside a pie slice that opens round the nucleus as `grow`
 * goes 0→1. The canvas is mirrored so the slice opens clockwise, and a slice of up to
 * 180° is the overlap of two half-canvas clips, one turned against the other; two such
 * halves cover the vine's whole sweep.
 */
function VineSweep({ grow, source }: { grow: SharedValue<number>; source: ImageSource }) {
  const start = VINE_SWEEP.from - SWEEP_PAD;
  const content = (
    <View style={[styles.full, { transform: [{ rotate: `${-start}deg` }] }]}>
      <View style={[styles.full, styles.mirror]}>
        <Image source={source} style={styles.full} />
      </View>
    </View>
  );
  return (
    <View style={[styles.full, styles.mirror]}>
      <View style={[styles.full, { transform: [{ rotate: `${start}deg` }] }]}>
        <SweepHalf grow={grow} offset={0}>
          {content}
        </SweepHalf>
        {/* 179, not 180: the halves overlap by a degree so no hairline shows where they meet */}
        <SweepHalf grow={grow} offset={179}>
          {content}
        </SweepHalf>
      </View>
    </View>
  );
}

/** Shows `children` within the slice [offset, offset + up to 180°] of the opened sweep. */
function SweepHalf({ grow, offset, children }: { grow: SharedValue<number>; offset: number; children: ReactNode }) {
  const turn = useAnimatedStyle(() => {
    const swept = SWEEP_PAD + VINE_SWEEP.span * grow.value - offset;
    return { transform: [{ rotate: `${Math.min(180, Math.max(0, swept))}deg` }] };
  });
  const unturn = useAnimatedStyle(() => {
    const swept = SWEEP_PAD + VINE_SWEEP.span * grow.value - offset;
    return { transform: [{ rotate: `${-Math.min(180, Math.max(0, swept))}deg` }] };
  });
  return (
    <View style={[styles.full, { transform: [{ rotate: `${offset}deg` }] }]}>
      <View style={styles.rightHalf}>
        <Animated.View style={[styles.fullFromCentre, turn]}>
          <View style={styles.leftHalf}>
            <Animated.View style={[styles.full, unturn]}>
              <View style={[styles.full, { transform: [{ rotate: `${-offset}deg` }] }]}>{children}</View>
            </Animated.View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  glow: { width: GLOW_SIZE, height: GLOW_SIZE },
  mark: { width: SIZE, height: SIZE },
  full: { position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE },
  /** a full canvas placed inside the right-half clip, so its centre is the clip's left edge */
  fullFromCentre: { position: 'absolute', left: -SIZE / 2, top: 0, width: SIZE, height: SIZE },
  rightHalf: { position: 'absolute', left: SIZE / 2, top: 0, width: SIZE / 2, height: SIZE, overflow: 'hidden' },
  leftHalf: { position: 'absolute', left: 0, top: 0, width: SIZE / 2, height: SIZE, overflow: 'hidden' },
  mirror: { transform: [{ scaleX: -1 }] },
  ripple: {
    position: 'absolute',
    left: (NUCLEUS.x - RING_RADIUS) * K,
    top: (NUCLEUS.y - RING_RADIUS) * K,
    width: RING_RADIUS * 2 * K,
    height: RING_RADIUS * 2 * K,
    borderRadius: RING_RADIUS * K,
    borderWidth: 2,
  },
  tip: { position: 'absolute', left: 0, top: 0, width: CAP * K, height: CAP * K, borderRadius: (CAP * K) / 2 },
  leaf: { ...StyleSheet.absoluteFill, transformOrigin: [LEAF_BASE.x * K, LEAF_BASE.y * K, 0] },
  seed: {
    position: 'absolute',
    left: (NUCLEUS.x - NUCLEUS.r) * K,
    top: (NUCLEUS.y - NUCLEUS.r) * K,
    width: NUCLEUS.r * 2 * K,
    height: NUCLEUS.r * 2 * K,
    borderRadius: NUCLEUS.r * K,
  },
  titleBlock: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: RING_BOTTOM - LIFT + 20,
    alignItems: 'center',
    gap: 2,
  },
  name: { letterSpacing: 1.5 },
});
