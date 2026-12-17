/**
 * Farmland seen from above, drawn with native gradients (no images): ploughed
 * furrows, a seedbed, the rings of a pivot-irrigated field, a patchwork of plots
 * and hillside terraces. Used as a quiet texture on hero cards and course covers.
 *
 * It fills its parent, which must clip it (`overflow: 'hidden'`).
 */
import { StyleSheet, View, type ViewStyle } from 'react-native';

export type FieldPatternKind = 'furrows' | 'seedbed' | 'rings' | 'plots' | 'terraces';

export const FIELD_PATTERNS: readonly FieldPatternKind[] = ['furrows', 'rings', 'plots', 'seedbed', 'terraces'];

export interface FieldPatternProps {
  kind: FieldPatternKind;
  /** Line color, usually a translucent white or ink. */
  color: string;
  /** Any number; picks the angle and corner so two covers do not look the same. */
  seed?: number;
  /** Distance between lines in points. */
  spacing?: number;
  /** Where rings and terraces grow from ("50% 50%"), instead of a corner picked by `seed`. */
  origin?: string;
}

const ANGLES = [-18, 22, -34, 12, -8, 30];

/** Parallel lines `spacing` apart, turned by `angle`. */
function furrows(color: string, spacing: number, angle: number, weight = 1.5): ViewStyle {
  return {
    position: 'absolute',
    // Oversized, so the turned sheet still covers every corner.
    left: '-60%',
    right: '-60%',
    top: '-120%',
    bottom: '-120%',
    transform: [{ rotate: `${angle}deg` }],
    backgroundImage: `linear-gradient(to bottom, ${color} 0px, ${color} ${weight}px, transparent ${weight}px)`,
    backgroundSize: `100% ${spacing}px`,
    backgroundRepeat: 'repeat',
  };
}

/** Circles round one corner, `step` apart. */
function rings(color: string, step: number, corner: string, count = 22, weight = 1.5): ViewStyle {
  const stops: string[] = [];
  for (let i = 1; i <= count; i++) {
    const r = i * step;
    stops.push(`transparent ${r}px`, `${color} ${r}px`, `${color} ${r + weight}px`, `transparent ${r + weight}px`);
  }
  return { ...StyleSheet.absoluteFill, backgroundImage: `radial-gradient(circle at ${corner}, ${stops.join(', ')})` };
}

/** Wide ellipses climbing from below: contour lines of a terraced slope. */
function terraces(color: string, corner: string): ViewStyle {
  const stops: string[] = [];
  for (let p = 12; p <= 96; p += 12) {
    stops.push(`transparent ${p}%`, `${color} ${p}%`, `${color} ${p + 1.1}%`, `transparent ${p + 1.1}%`);
  }
  return { ...StyleSheet.absoluteFill, backgroundImage: `radial-gradient(ellipse at ${corner}, ${stops.join(', ')})` };
}

const CORNERS = ['0% 100%', '100% 100%', '100% 0%', '0% 0%'];
const SLOPES = ['20% 130%', '85% 135%', '50% 140%'];

export function FieldPattern({ kind, color, seed = 0, spacing = 12, origin }: FieldPatternProps) {
  const n = Math.abs(Math.trunc(seed));
  switch (kind) {
    case 'furrows':
      return (
        <View pointerEvents="none" style={styles.clip}>
          <View style={furrows(color, spacing, ANGLES[n % ANGLES.length])} />
        </View>
      );

    case 'seedbed': {
      const dot = Math.max(1.2, spacing / 9);
      return (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundImage: `radial-gradient(circle at 50% 50%, ${color} 0px, ${color} ${dot}px, transparent ${dot + 0.6}px)`,
              backgroundSize: `${spacing + 2}px ${spacing + 2}px`,
              backgroundRepeat: 'repeat',
            },
          ]}
        />
      );
    }

    case 'rings':
      return <View pointerEvents="none" style={rings(color, spacing + 3, origin ?? CORNERS[n % CORNERS.length])} />;

    case 'terraces':
      return <View pointerEvents="none" style={terraces(color, origin ?? SLOPES[n % SLOPES.length])} />;

    case 'plots': {
      // Four plots, each ploughed its own way, with field paths between them.
      const split = 44 + (n % 3) * 8;
      const a = ANGLES[n % ANGLES.length];
      return (
        <View pointerEvents="none" style={[styles.clip, styles.row]}>
          <View style={{ width: `${split}%`, gap: PATH }}>
            <View style={[styles.plot, { flex: 3 }]}>
              <View style={furrows(color, spacing, a)} />
            </View>
            <View style={[styles.plot, { flex: 2 }]}>
              <View style={furrows(color, spacing, a + 62)} />
            </View>
          </View>
          <View style={[styles.flex, { gap: PATH }]}>
            <View style={[styles.plot, { flex: 2 }]}>
              <View style={furrows(color, spacing, a - 48)} />
            </View>
            <View style={[styles.plot, { flex: 3 }]}>
              <View style={furrows(color, spacing, a + 24)} />
            </View>
          </View>
        </View>
      );
    }
  }
}

const PATH = 5;

const styles = StyleSheet.create({
  // Physical left and right: the pattern must not flip with the reading direction.
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden', direction: 'ltr' },
  row: { flexDirection: 'row', gap: PATH },
  flex: { flex: 1 },
  plot: { overflow: 'hidden' },
});
