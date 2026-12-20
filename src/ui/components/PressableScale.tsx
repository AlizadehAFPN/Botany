import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Size while pressed, as a fraction (0.97 = shrinks by 3%). */
  pressedScale?: number;
}

/**
 * A pressable that gives under the finger: it shrinks a little and dims while
 * pressed, then eases back. Used for every card and button in the app.
 */
export function PressableScale({ children, style, pressedScale = 0.97, onPressIn, onPressOut, ...rest }: PressableScaleProps) {
  const pressed = useSharedValue(0);
  // The animated opacity replaces the style's own, so it starts from it: a disabled button stays dimmed.
  const own = StyleSheet.flatten(style)?.opacity;
  const opacity = typeof own === 'number' ? own : 1;
  const animated = useAnimatedStyle(() => ({
    opacity: opacity * (1 - 0.1 * pressed.value),
    transform: [{ scale: 1 - (1 - pressedScale) * pressed.value }],
  }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        pressed.set(withTiming(1, { duration: 80 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.set(withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }));
        onPressOut?.(e);
      }}
      style={[style, animated]}>
      {children}
    </AnimatedPressable>
  );
}
