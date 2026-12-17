import { Children, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useLayout } from '@/ui/layout';

export interface ColumnsProps {
  /** What comes first: the column at the start edge, or the upper part on a narrow window. */
  lead: ReactNode;
  /** What follows: the second column, or the lower part. */
  children: ReactNode;
  /** How the width is shared between the two columns. */
  weights?: readonly [number, number];
}

/**
 * Two columns side by side where the window has room for them (a tablet on its
 * side, a large one upright); otherwise the same content in one column, in order.
 */
export function Columns({ lead, children, weights = [1, 1] }: ColumnsProps) {
  const layout = useLayout();
  if (layout.size !== 'expanded') {
    return (
      <>
        {lead}
        {children}
      </>
    );
  }
  return (
    <View style={[styles.columns, { gap: layout.gutter }]}>
      <View style={{ flex: weights[0], gap: layout.gap }}>{lead}</View>
      <View style={{ flex: weights[1], gap: layout.gap }}>{children}</View>
    </View>
  );
}

export interface GridProps {
  columns: number;
  /** Space between cells; the screen's card gap if not given. */
  gap?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Equal columns, filled row by row. The cells of a row are as tall as its
 * tallest one, and a short last row keeps the width of the others.
 */
export function Grid({ columns, gap, children, style }: GridProps) {
  const layout = useLayout();
  const space = gap ?? layout.gap;
  const cells = Children.toArray(children);
  const count = Math.max(1, Math.floor(columns));
  const rows = Array.from({ length: Math.ceil(cells.length / count) }, (_, r) => cells.slice(r * count, (r + 1) * count));
  return (
    <View style={[{ gap: space }, style]}>
      {rows.map((row, r) => (
        <View key={r} style={[styles.row, { gap: space }]}>
          {row.map((cell, c) => (
            <View key={c} style={styles.cell}>
              {cell}
            </View>
          ))}
          {Array.from({ length: count - row.length }, (_, i) => (
            <View key={`empty-${i}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  row: { flexDirection: 'row' },
  cell: { flex: 1 },
});
