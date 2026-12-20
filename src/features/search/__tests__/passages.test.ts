import { describe, expect, it } from '@jest/globals';

import type { Block } from '@/catalog/types';
import { seedCatalog } from '@/features/content/seed';

import { catalogPassages, chapterPassages, decodeTarget, encodeTarget, lineText } from '../passages';

const paragraph = (text: string): Block => ({ type: 'paragraph', content: [{ text }] });

describe('chapterPassages', () => {
  const blocks: Block[] = [
    { type: 'heading', level: 2, content: [{ text: 'هسته' }] },
    paragraph('پوشش هسته دو غشا دارد.'),
    paragraph('نوکلئوپلاسم ترکیبی است از:'),
    { type: 'list', ordered: false, start: 1, items: [[paragraph('آب')], [paragraph('پروتئین')]] },
  ];
  const passages = chapterPassages('ch', blocks);

  it('knows the block each passage is and the section it is in', () => {
    expect(passages[0].target).toEqual({ block: 1 });
    expect(passages[0].heading).toEqual(['هسته']);
    expect(passages[0].lines.map(lineText)).toEqual(['پوشش هسته دو غشا دارد.']);
  });

  it('keeps a short list together with the sentence that leads into it', () => {
    expect(passages[1].target).toEqual({ block: 2, end: 3 });
    expect(passages[1].lines.map(lineText)).toEqual(['نوکلئوپلاسم ترکیبی است از:', 'آب', 'پروتئین']);
  });

  it('cuts every chapter of the bundled notes into passages that point inside it', () => {
    const catalog = seedCatalog();
    const all = catalogPassages(catalog);
    expect(all.length).toBeGreaterThan(100);
    for (const passage of all) {
      const chapter = catalog.chapter(passage.chapterId);
      expect(chapter).toBeDefined();
      expect(passage.target.block).toBeLessThan(chapter!.summary.length);
      expect(passage.target.end ?? passage.target.block).toBeLessThan(chapter!.summary.length);
    }
  });
});

describe('targets in a route', () => {
  it.each([{ block: 12 }, { block: 12, item: 3 }, { block: 11, end: 12 }])('%j goes and comes back the same', (target) => {
    expect(decodeTarget(encodeTarget(target))).toEqual(target);
  });

  it('ignores what is not a target', () => {
    expect(decodeTarget(undefined)).toBeUndefined();
    expect(decodeTarget('')).toBeUndefined();
    expect(decodeTarget('abc')).toBeUndefined();
    expect(decodeTarget('5-3')).toEqual({ block: 5 });
  });
});
