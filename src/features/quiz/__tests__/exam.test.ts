/** Builds exams from the real bundled content, so content changes are covered too. */
import { describe, expect, it } from '@jest/globals';

import { catalog } from '@/catalog/catalog';

import { buildExamItems, examPool } from '../materialize';
import type { ExamConfig } from '../types';

const chapterIds = catalog.allChapterIds();

function config(overrides: Partial<ExamConfig> = {}): ExamConfig {
  return {
    chapterIds,
    count: 10,
    sources: { bank: true, cards: true },
    timeLimit: 0,
    feedback: 'immediate',
    seed: 123,
    ...overrides,
  };
}

describe('buildExamItems', () => {
  it('returns the requested number of questions from the chosen chapters', () => {
    const items = buildExamItems(catalog, config({ count: 5, chapterIds: chapterIds.slice(0, 1) }));
    expect(items).toHaveLength(5);
    expect(items.every((i) => i.chapterId === chapterIds[0])).toBe(true);
  });

  it('never repeats a source and never exceeds the pool', () => {
    const pool = examPool(catalog, config());
    const items = buildExamItems(catalog, config({ count: 1000 }));
    expect(items).toHaveLength(pool.questions.length + pool.cards.length);
    expect(new Set(items.map((i) => i.sourceId)).size).toBe(items.length);
  });

  it('honours the source switches', () => {
    expect(buildExamItems(catalog, config({ sources: { bank: true, cards: false } })).every((i) => i.origin === 'bank')).toBe(true);
    expect(buildExamItems(catalog, config({ sources: { bank: false, cards: true } })).every((i) => i.origin === 'card')).toBe(true);
    expect(buildExamItems(catalog, config({ sources: { bank: false, cards: false } }))).toEqual([]);
  });

  it('is reproducible from its seed', () => {
    expect(buildExamItems(catalog, config())).toEqual(buildExamItems(catalog, config()));
  });

  it('only produces choice questions whose correct indexes point at real options', () => {
    for (const item of buildExamItems(catalog, config({ count: 1000 }))) {
      if (item.kind !== 'choice') continue;
      expect(item.correct.length).toBeGreaterThan(0);
      for (const i of item.correct) expect(item.options[i]).toBeDefined();
    }
  });
});

describe('bundled content', () => {
  it('has every referenced image bundled', () => {
    const json = JSON.stringify(chapterIds.map((id) => catalog.chapter(id)));
    const assets = [...json.matchAll(/"asset":"([^"]+)"/g)].map((m) => m[1]);
    for (const asset of assets) expect(catalog.image(asset)).toBeDefined();
  });
});
