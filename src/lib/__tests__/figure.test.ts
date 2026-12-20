import { describe, expect, it } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';
import type { FigureLabels } from '@/catalog/types';

import { containRect, labelAt, toImagePoint } from '../figure';

/** The courses bundled with the app. */
const catalog = seedCatalog();

const figure: FigureLabels = {
  width: 1000,
  height: 500,
  radius: 20,
  labels: [
    { n: 1, x: 100, y: 100, name: 'یک' },
    { n: 2, x: 160, y: 100, name: 'دو' },
    { n: 3, x: 900, y: 400, name: 'سه' },
  ],
};

describe('containRect', () => {
  it('fits a wide image to the box width and centres it vertically', () => {
    expect(containRect(500, 500, 1000, 500)).toEqual({ scale: 0.5, x: 0, y: 125 });
  });

  it('fits a tall box by height and centres it horizontally', () => {
    expect(containRect(800, 250, 1000, 500)).toEqual({ scale: 0.5, x: 150, y: 0 });
  });

  it('maps a box point back to image pixels', () => {
    const rect = containRect(500, 500, 1000, 500);
    expect(toImagePoint(rect, 50, 175)).toEqual({ x: 100, y: 100 });
  });
});

describe('labelAt', () => {
  it('finds the badge under the finger', () => {
    expect(labelAt(figure, 905, 395, 1)?.n).toBe(3);
  });

  it('picks the nearer of two close badges', () => {
    expect(labelAt(figure, 140, 100, 1)?.n).toBe(2);
    expect(labelAt(figure, 120, 100, 1)?.n).toBe(1);
  });

  it('gives a finger more reach when the image is shown small', () => {
    // 60 px away: missed at full size, hit when 1 px is only 0.25 pt.
    expect(labelAt(figure, 900, 340, 1)).toBeUndefined();
    expect(labelAt(figure, 900, 340, 0.25)?.n).toBe(3);
  });

  it('ignores taps far from every badge', () => {
    expect(labelAt(figure, 500, 250, 0.5)).toBeUndefined();
  });
});

describe('bundled figures', () => {
  it('have every badge inside the image, with unique numbers', () => {
    const assets = catalog.figureAssets();
    expect(assets.length).toBeGreaterThan(0);
    for (const asset of assets) {
      const f = catalog.figure(asset)!;
      expect(catalog.image(asset)).toBeDefined();
      expect(new Set(f.labels.map((l) => l.n)).size).toBe(f.labels.length);
      for (const l of f.labels) {
        expect(l.x).toBeLessThanOrEqual(f.width);
        expect(l.y).toBeLessThanOrEqual(f.height);
        expect(l.name.length).toBeGreaterThan(0);
      }
    }
  });
});
