import { describe, expect, it } from '@jest/globals';

import { createRng, weightedSample } from '../random';

const items = Array.from({ length: 20 }, (_, i) => i);

describe('weightedSample', () => {
  it('picks the requested number of distinct items, never more than there are', () => {
    const picked = weightedSample(items, 5, () => 1, createRng(1));
    expect(picked).toHaveLength(5);
    expect(new Set(picked).size).toBe(5);
    expect(weightedSample(items, 100, () => 1, createRng(1))).toHaveLength(items.length);
    expect(weightedSample(items, 0, () => 1, createRng(1))).toEqual([]);
  });

  it('is reproducible from its seed', () => {
    const weight = (i: number) => (i % 3) + 1;
    expect(weightedSample(items, 6, weight, createRng(9))).toEqual(weightedSample(items, 6, weight, createRng(9)));
  });

  it('picks heavier items more often', () => {
    // Items 0–4 weigh 1, the other fifteen weigh 0.05.
    const weight = (i: number) => (i < 5 ? 1 : 0.05);
    let heavy = 0;
    for (let seed = 1; seed <= 200; seed++) {
      heavy += weightedSample(items, 5, weight, createRng(seed)).filter((i) => i < 5).length;
    }
    expect(heavy / 1000).toBeGreaterThan(0.7);
  });

  it('still gives a zero or broken weight some chance', () => {
    const weight = (i: number) => (i === 0 ? Number.NaN : 0);
    expect(weightedSample(items, items.length, weight, createRng(3))).toHaveLength(items.length);
  });
});
