import { describe, expect, it } from '@jest/globals';

import type { Block } from '@/catalog/types';

import { readingMinutes } from '../readingTime';

const paragraph = (wordCount: number): Block => ({
  type: 'paragraph',
  content: [{ text: Array.from({ length: wordCount }, () => 'واژه').join(' ') }],
});

describe('readingMinutes', () => {
  it('is zero for an empty lesson and at least one minute otherwise', () => {
    expect(readingMinutes([])).toBe(0);
    expect(readingMinutes([paragraph(3)])).toBe(1);
  });

  it('grows with the amount of text', () => {
    expect(readingMinutes([paragraph(340)])).toBe(2);
    expect(readingMinutes([paragraph(850), paragraph(850)])).toBe(10);
  });

  it('counts text inside lists, callouts and tables, and time for figures', () => {
    const nested: Block[] = [
      { type: 'list', ordered: false, start: 1, items: [[paragraph(170)], [paragraph(170)]] },
      { type: 'callout', variant: 'note', children: [paragraph(170)] },
      { type: 'table', align: [null], header: [[{ text: 'سر ستون' }]], rows: [[[{ text: 'یک دو سه' }]]] },
      { type: 'image', alt: '', asset: 'a', width: 1, height: 1 },
      { type: 'image', alt: '', asset: 'b', width: 1, height: 1 },
    ];
    // 515 words (about 3 minutes) and three things to look at (1 minute).
    expect(readingMinutes(nested)).toBe(4);
  });
});
