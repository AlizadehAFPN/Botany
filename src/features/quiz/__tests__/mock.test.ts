/** The mock exam, built from the real bundled content: the professor's notes and their mark keys. */
import { describe, expect, it } from '@jest/globals';

import { encodeScope } from '@/catalog/scope';
import { seedCatalog } from '@/features/content/seed';
import { shelfOf, volumeScope } from '@/features/library/shelf';
import type { ReadingMark } from '@/features/reader/next';

import { tickResponse, scoreAnswers } from '../grading';
import { buildExamItems } from '../materialize';
import { MINUTES_PER_QUESTION, MOCK_QUESTIONS, mockConfig, mockPlan } from '../mock';

const catalog = seedCatalog();
const jozve = shelfOf(catalog, 'plant-anatomy-physiology').find((volume) => volume.kind === 'jozve')!;
const scope = encodeScope(volumeScope(jozve));

const read = (ids: readonly string[]) => new Map<string, ReadingMark>(ids.map((id) => [id, { openedAt: 1, completedAt: 2 }]));
const written = (id: string) => catalog.questionsIn([id]).filter((q) => q.type === 'open').length;

describe('mockPlan', () => {
  it('asks nothing before a chapter is read', () => {
    const plan = mockPlan(catalog, jozve.chapterIds, new Map());
    expect(plan).toEqual({ chapterIds: [], available: 0, count: 0, minutes: 0 });
  });

  it('counts only chapters marked read, and not ones only opened', () => {
    const [first, second] = jozve.chapterIds.filter((id) => written(id) > 0);
    const marks = read([first]);
    marks.set(second, { openedAt: 1, completedAt: null });
    const plan = mockPlan(catalog, jozve.chapterIds, marks);
    expect(plan.chapterIds).toEqual([first]);
    expect(plan.available).toBe(written(first));
    expect(plan.count).toBe(Math.min(MOCK_QUESTIONS, written(first)));
    expect(plan.minutes).toBe(plan.count * MINUTES_PER_QUESTION);
  });

  it('asks at most ten questions once everything is read', () => {
    const plan = mockPlan(catalog, jozve.chapterIds, read(jozve.chapterIds));
    expect(plan.available).toBeGreaterThan(MOCK_QUESTIONS);
    expect(plan.count).toBe(MOCK_QUESTIONS);
    expect(plan.minutes).toBe(MOCK_QUESTIONS * MINUTES_PER_QUESTION);
  });
});

describe('mock exam', () => {
  const plan = mockPlan(catalog, jozve.chapterIds, read(jozve.chapterIds));
  const config = mockConfig(plan, scope, 42);

  it('is timed, marked at the end, from the bank, and leans on weak questions', () => {
    expect(config).toMatchObject({ count: 10, timeLimit: 60, feedback: 'end', focus: 'weak', sources: { bank: true, cards: false }, mock: scope });
  });

  it('asks written questions that all carry their mark keys', () => {
    const items = buildExamItems(catalog, config);
    expect(items).toHaveLength(MOCK_QUESTIONS);
    for (const item of items) {
      expect(item.kind).toBe('open');
      expect(item.kind === 'open' && item.key ? item.key.length : 0).toBeGreaterThanOrEqual(2);
    }
  });

  it('is graded out of the points ticked', () => {
    const items = buildExamItems(catalog, config);
    const responses = items.map((item, i) =>
      item.kind === 'open' && item.key ? tickResponse(i % 2 === 0 ? item.key.map((_, j) => j) : [], item.key.length) : null,
    );
    expect(scoreAnswers(items, (i) => responses[i]).ratio).toBe(0.5);
  });
});
