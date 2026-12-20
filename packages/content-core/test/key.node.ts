/**
 * A written question's mark key (`key:` in questions.yml): compiled into the question, and kept
 * when the course goes to the server and back (where it lives in the question's options). Plain
 * Node tests, like the others here:
 *
 *   node --import tsx --test packages/content-core/test/key.node.ts
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compileCourse, Problems, type ChapterSource, type CourseSource, type QuestionSource } from '../src/compile';
import { draftToSource, sourceToDraft } from '../src/draft';
import { questionSchema } from '../src/schema';

const origin = { file: 'c/a/questions.yml', where: 'question #1', ref: 'q-aaaaaa' };

function course(questions: QuestionSource[]): CourseSource {
  const chapter: ChapterSource = {
    localId: 'a',
    title: 'الف',
    summary: '# الف\n\nمتن.',
    assetDir: 'c',
    order: 0,
    sortName: 'a',
    cards: [],
    questions,
    figures: [],
    file: 'c/a/summary.md',
  };
  return { id: 'course', title: 'درس', kind: 'course', assetDir: 'c', parts: [{ title: 'همه', chapters: ['a'] }], chapters: [chapter], file: 'c/course.yml' };
}

const keyed: QuestionSource = {
  id: 'q-aaaaaa',
  type: 'open',
  prompt: 'سه بخش دیواره را نام ببرید.',
  answer: 'تیغهٔ میانی، دیوارهٔ اولیه، دیوارهٔ ثانویه.',
  key: ['**تیغهٔ میانی**', 'دیوارهٔ اولیه', 'دیوارهٔ ثانویه'],
  tags: [],
  origin,
};

describe('mark key', () => {
  test('a key compiles into the question, point by point', () => {
    const problems = new Problems();
    const compiled = compileCourse(course([keyed]), { problems, image: () => undefined });
    assert.deepEqual(problems.errors, []);
    const q = compiled.questions[0];
    assert.equal(q.type, 'open');
    assert.equal(q.type === 'open' ? q.key?.length : 0, 3);
  });

  test('a question without a key has none, so its compiled form is as before', () => {
    const { key: _key, ...plain } = keyed;
    const compiled = compileCourse(course([plain as QuestionSource]), { problems: new Problems(), image: () => undefined });
    assert.equal('key' in compiled.questions[0], false);
  });

  test('the key survives the trip to the server draft and back', () => {
    const draft = sourceToDraft(course([keyed]), 0, new Map(), 0);
    assert.deepEqual(draft.questions[0].options, keyed.type === 'open' ? keyed.key : null);
    const back = draftToSource(draft, new Problems());
    const q = back?.source.chapters[0].questions[0];
    assert.deepEqual(q?.type === 'open' ? q.key : undefined, keyed.type === 'open' ? keyed.key : undefined);
  });

  test('a key needs at least two points', () => {
    const parsed = questionSchema.safeParse({ id: 'q-aaaaaa', type: 'open', prompt: 'س', answer: 'ج', key: ['تنها'] });
    assert.equal(parsed.success, false);
  });
});
