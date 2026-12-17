/**
 * How much room the app has, and what follows from it: padding, gaps and columns.
 * (The size of type follows it too: see `useTheme`.)
 *
 * Everything follows the size of the app's window, not the kind of device. An
 * iPad that shows the app in a narrow column gets the phone layout; turning a
 * tablet on its side, or resizing its window, lays the screens out again.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { Dimensions, useWindowDimensions } from 'react-native';

import { BREAKPOINTS, CARD_GAP, COLUMN_GAP, CONTENT_WIDTH, ROOMY_SCALE, SCREEN_PADDING, type ContentWidth, type WindowSize } from './theme/tokens';

export interface Layout {
  width: number;
  height: number;
  size: WindowSize;
  /** Wider than a phone. */
  roomy: boolean;
  /** Horizontal padding of every screen. */
  padding: number;
  /** Space between the cards of a screen. */
  gap: number;
  /** Space between two columns. */
  gutter: number;
  /** How much larger than on a phone type is here; for the few boxes and marks sized around a line of text. */
  scale: number;
}

export function layoutFor(width: number, height: number): Layout {
  const size: WindowSize = width >= BREAKPOINTS.expanded ? 'expanded' : width >= BREAKPOINTS.medium ? 'medium' : 'compact';
  const roomy = size !== 'compact';
  return {
    width,
    height,
    size,
    roomy,
    padding: SCREEN_PADDING[size],
    gap: CARD_GAP[size],
    gutter: COLUMN_GAP[size],
    scale: roomy ? ROOMY_SCALE : 1,
  };
}

/** A length that grows with the type on a tablet, kept on whole points. */
export function scaled(layout: Layout, value: number): number {
  return Math.round(value * layout.scale);
}

/**
 * How far below the bar a study screen (a flashcard, an exam question) starts on a tall tablet window:
 * nearer the middle of the screen than its top edge. Nothing on a phone or a tablet on its side.
 */
export function lowered(layout: Layout): number {
  return layout.roomy ? Math.round(Math.min(96, Math.max(0, (layout.height - 900) * 0.2))) : 0;
}

/** The width a column of the given kind gets in this window. */
export function columnWidth(layout: Layout, width: ContentWidth): number {
  return Math.min(CONTENT_WIDTH[width], layout.width - 2 * layout.padding);
}

const LayoutContext = createContext<Layout | null>(null);

/** Follows the window's size for everything inside it. Sits once, at the root of the app. */
export function LayoutProvider({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  return <LayoutContext.Provider value={layoutFor(width, height)}>{children}</LayoutContext.Provider>;
}

export function useLayout(): Layout {
  const layout = useContext(LayoutContext);
  if (layout) return layout;
  // Outside the provider (the screen shown when the app fails to start): the window as it is now.
  const { width, height } = Dimensions.get('window');
  return layoutFor(width, height);
}
