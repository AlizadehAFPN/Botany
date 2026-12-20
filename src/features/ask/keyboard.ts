import { useEffect } from 'react';
import { Keyboard, Platform, useWindowDimensions, type KeyboardEvent } from 'react-native';
import { useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** The spring iOS moves its keyboard with, so what rides on top of it moves as one. */
const KEYBOARD_SPRING = { mass: 3, stiffness: 1000, damping: 500, overshootClamping: true } as const;

/**
 * How far a footer must rise to sit on top of the keyboard: the part of the keyboard over the
 * window, less the safe area at the bottom that the footer already keeps clear of.
 */
export function useKeyboardLift(): SharedValue<number> {
  const lift = useSharedValue(0);
  const { height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();

  useEffect(() => {
    const move = (e: KeyboardEvent | null) => {
      const covered = e ? Math.max(0, height - e.endCoordinates.screenY) : 0;
      const to = Math.max(0, covered - bottom);
      lift.set(Platform.OS === 'ios' ? withSpring(to, KEYBOARD_SPRING) : withTiming(to, { duration: 160 }));
    };
    const hide = () => move(null);
    const subscriptions =
      Platform.OS === 'ios'
        ? [Keyboard.addListener('keyboardWillChangeFrame', move), Keyboard.addListener('keyboardWillHide', hide)]
        : [Keyboard.addListener('keyboardDidShow', move), Keyboard.addListener('keyboardDidHide', hide)];
    return () => subscriptions.forEach((s) => s.remove());
  }, [lift, height, bottom]);

  return lift;
}
