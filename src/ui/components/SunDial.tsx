/**
 * A round progress dial made of rays, like a sun: the rays light up clockwise
 * from the top as `value` goes from 0 to 1. Whatever is passed as children sits
 * in the middle (a number, an icon).
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

export interface SunDialProps {
  /** 0 to 1. */
  value: number;
  size: number;
  /** Color of the lit rays. */
  color: string;
  /** Color of the rays not reached yet. */
  trackColor: string;
  /** How many rays. */
  rays?: number;
  /** Ray thickness in points. */
  weight?: number;
  /** Length of a lit ray; unlit rays are shorter. */
  length?: number;
  children?: ReactNode;
}

export function SunDial({ value, size, color, trackColor, rays = 40, weight = 3, length, children }: SunDialProps) {
  const clamped = Math.min(1, Math.max(0, value));
  // At least one ray once anything is done, and the last ray only at 100%.
  const lit = clamped >= 1 ? rays : Math.min(rays - 1, Math.ceil(clamped * rays));
  const long = length ?? Math.max(8, Math.round(size * 0.13));
  const short = Math.round(long * 0.55);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[styles.dial, { width: size, height: size }]}>
      {Array.from({ length: rays }, (_, i) => {
        const on = i < lit;
        return (
          <View
            key={i}
            pointerEvents="none"
            style={[styles.spoke, { width: weight, height: size, start: (size - weight) / 2, transform: [{ rotate: `${(i * 360) / rays}deg` }] }]}>
            <View
              style={{
                width: weight,
                height: on ? long : short,
                marginTop: on ? 0 : (long - short) / 2,
                borderRadius: weight / 2,
                backgroundColor: on ? color : trackColor,
              }}
            />
          </View>
        );
      })}
      <View style={styles.center}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  dial: { alignItems: 'center', justifyContent: 'center' },
  spoke: { position: 'absolute', top: 0, alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
