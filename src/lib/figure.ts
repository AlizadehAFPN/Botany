/**
 * Geometry for interactive figures: where an image drawn with
 * `contentFit="contain"` lands in its box, and which numbered badge a tap hits.
 * Badge positions are in image pixels (see FigureLabels).
 */
import type { FigureLabel, FigureLabels } from '@/catalog/types';

/** A finger covers about this many points; taps this close to a badge still count. */
export const TAP_SLACK_POINTS = 22;

export interface ContainRect {
  /** Points per image pixel. */
  scale: number;
  /** Top-left corner of the drawn image inside the box, in points. */
  x: number;
  y: number;
}

/** Where an image of `imageWidth`×`imageHeight` pixels lands in a box when scaled to fit ("contain"). */
export function containRect(boxWidth: number, boxHeight: number, imageWidth: number, imageHeight: number): ContainRect {
  const scale = Math.min(boxWidth / imageWidth, boxHeight / imageHeight);
  return { scale, x: (boxWidth - imageWidth * scale) / 2, y: (boxHeight - imageHeight * scale) / 2 };
}

/** Converts a point in the box (points) to image pixels. */
export function toImagePoint(rect: ContainRect, x: number, y: number): { x: number; y: number } {
  return { x: (x - rect.x) / rect.scale, y: (y - rect.y) / rect.scale };
}

/**
 * The badge nearest to a point given in image pixels, if the point is on the badge
 * or within a finger's reach of it. `pointsPerPixel` is how large the image is shown.
 */
export function labelAt(figure: FigureLabels, x: number, y: number, pointsPerPixel: number): FigureLabel | undefined {
  const reach = Math.max(figure.radius * 1.3, TAP_SLACK_POINTS / pointsPerPixel);
  let best: FigureLabel | undefined;
  let bestDistance = reach * reach;
  for (const label of figure.labels) {
    const distance = (label.x - x) ** 2 + (label.y - y) ** 2;
    if (distance <= bestDistance) {
      best = label;
      bestDistance = distance;
    }
  }
  return best;
}
