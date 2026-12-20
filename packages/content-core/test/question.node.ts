/**
 * Editing a card's question (src/question.ts). Plain Node tests, because the Markdown parser is
 * an ES module that Jest does not load:
 *
 *   node --import tsx --test packages/content-core/test/question.node.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import {
  compileQuestion,
  MAX_QUESTION_TEXT,
  questionMarkdown,
  sameRichText,
  sourceWithQuestionText,
  withQuestionText,
} from '../src/question';
import type { CourseSnapshot } from '../src/snapshot';
import { snapshotWithCardFront } from '../src/snapshotEdit';
import type { Block, Inline, RichText } from '../src/types';

const p = (...content: Inline[]): Block => ({ type: 'paragraph', content });
const img = (asset: string): Block => ({ type: 'image', alt: '', asset, width: 10, height: 10 });
const compiled = (text: string): RichText => {
  const result = compileQuestion(text);
  assert.ok(result.ok, `"${text}" should compile`);
  return result.blocks;
};

/** Every bundled course, as the app has it. */
function seedSnapshots(): CourseSnapshot[] {
  const dir = path.join(__dirname, '..', '..', '..', 'src', 'catalog', 'generated', 'seed');
  return ['chemistry.json', 'plant-anatomy-physiology.json'].map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as CourseSnapshot);
}

describe('questionMarkdown', () => {
  test('every bundled question can be edited, and its Markdown compiles back to the same question', () => {
    let cards = 0;
    for (const snapshot of seedSnapshots()) {
      for (const card of snapshot.cards) {
        cards++;
        const markdown = questionMarkdown(card.front);
        assert.notEqual(markdown, null, `${card.id} cannot be edited`);
        assert.ok(sameRichText(withQuestionText(card.front, compiled(markdown!)), card.front), card.id);
      }
    }
    assert.ok(cards > 500);
  });

  test('plain text, bold and italic read as the panel writes them', () => {
    const front = [p({ text: 'سلول‌های ' }, { text: 'بافت آوندی', bold: true }, { text: ' چه کاری ' }, { text: 'دارند', italic: true }, { text: '؟' })];
    assert.equal(questionMarkdown(front), 'سلول‌های **بافت آوندی** چه کاری *دارند*؟');
  });

  test('pictures are left out of the text', () => {
    const front = [img('courses/a/x.png'), p({ text: 'این بخش چیست؟' })];
    assert.equal(questionMarkdown(front), 'این بخش چیست؟');
  });

  test('characters Markdown would read as formatting are escaped and come back the same', () => {
    for (const text of ['a * b _c_ [d] `e` <f> ~g~ \\h', '# not a heading', '- not a list', '1. not a list', '> not a quote', 'H₂O + 2Na → ?']) {
      const front = [p({ text })];
      const markdown = questionMarkdown(front);
      assert.notEqual(markdown, null, text);
      assert.ok(sameRichText(compiled(markdown!), front), text);
    }
  });

  test('styles that overlap, links, code and line breaks come back the same', () => {
    const fronts: RichText[] = [
      [p({ text: 'a ' }, { text: 'b', bold: true }, { text: 'c', bold: true, italic: true }, { text: ' d' })],
      [p({ text: 'see ' }, { text: 'this page', href: 'https://example.com/a_b' }, { text: '.' })],
      [p({ text: 'run ' }, { text: 'x = 1', code: true }, { text: ' now' })],
      [p({ text: 'old', strike: true }, { text: ' new' })],
      [p({ text: 'first line\nsecond line' })],
      [p({ text: 'one' }), p({ text: 'two' })],
      [{ type: 'list', ordered: false, start: 1, items: [[p({ text: 'a' })], [p({ text: 'b', bold: true })]] }],
      [p({ text: 'Which:' }), { type: 'list', ordered: true, start: 1, items: [[p({ text: 'x' })], [p({ text: 'y' })]] }],
    ];
    for (const front of fronts) {
      const markdown = questionMarkdown(front);
      assert.notEqual(markdown, null, JSON.stringify(front));
      assert.ok(sameRichText(compiled(markdown!), front), `${JSON.stringify(front)} → ${markdown}`);
    }
  });

  test('a question the app cannot write back exactly is not offered', () => {
    assert.equal(questionMarkdown([img('courses/a/x.png')]), null, 'only a picture');
    assert.equal(questionMarkdown([p({ text: 'a' }), img('courses/a/x.png'), p({ text: 'b' })]), null, 'a picture inside the text');
    assert.equal(questionMarkdown([{ type: 'heading', level: 2, content: [{ text: 'h' }] }]), null, 'a heading');
    assert.equal(questionMarkdown([p({ text: 'a`b', code: true })]), null, 'a backtick in code');
  });
});

describe('compileQuestion', () => {
  test('refuses empty, too long, pictures and forms other than paragraphs and lists', () => {
    assert.deepEqual(compileQuestion('  \n '), { ok: false, error: 'empty' });
    assert.deepEqual(compileQuestion('a'.repeat(MAX_QUESTION_TEXT + 1)), { ok: false, error: 'too_long' });
    assert.deepEqual(compileQuestion('![x](images/a.png) what?'), { ok: false, error: 'image' });
    assert.deepEqual(compileQuestion('## heading'), { ok: false, error: 'unsupported' });
    assert.deepEqual(compileQuestion('> quote'), { ok: false, error: 'unsupported' });
    assert.deepEqual(compileQuestion('a <b>html</b>'), { ok: false, error: 'unsupported' });
  });

  test('a single line break joins the lines, a blank line starts a paragraph', () => {
    assert.ok(sameRichText(compiled('one\ntwo'), [p({ text: 'one two' })]));
    assert.ok(sameRichText(compiled('one\n\ntwo'), [p({ text: 'one' }), p({ text: 'two' })]));
  });
});

describe('withQuestionText', () => {
  test('keeps the pictures before and after the text', () => {
    const front = [img('a'), p({ text: 'old' }), img('b')];
    assert.deepEqual(withQuestionText(front, [p({ text: 'new' })]), [img('a'), p({ text: 'new' }), img('b')]);
  });
});

describe('sourceWithQuestionText', () => {
  test('replaces the text and keeps the pictures written before and after it', () => {
    assert.equal(sourceWithQuestionText('old **text**', 'new'), 'new');
    assert.equal(sourceWithQuestionText('![شکل](images/a.png)\n\nold text?', 'new?'), '![شکل](images/a.png)\n\nnew?');
    assert.equal(sourceWithQuestionText('![a](images/a.png) old text\n\nmore\n\n![b](images/b.png)', ' new '), '![a](images/a.png)\n\nnew\n\n![b](images/b.png)');
    assert.equal(sourceWithQuestionText('![a](images/a.png)', 'new'), '![a](images/a.png)\n\nnew');
  });

  test('refuses a draft with a picture inside the text', () => {
    assert.equal(sourceWithQuestionText('one\n\n![a](images/a.png)\n\ntwo', 'new'), null);
  });

  test('the new draft compiles to the same question the published version gets', () => {
    const source = '![شکل](images/a.png)\n\nold';
    const next = sourceWithQuestionText(source, 'این **بخش** چیست؟')!;
    const blocks = (() => {
      const result = compileQuestion(next.split('\n\n').slice(1).join('\n\n'));
      assert.ok(result.ok);
      return result.blocks;
    })();
    assert.ok(sameRichText(blocks, compiled('این **بخش** چیست؟')));
  });
});

describe('snapshotWithCardFront', () => {
  test('changes only that card, the version and the hash', () => {
    const [snapshot] = seedSnapshots();
    const card = snapshot.cards[3];
    const front = [p({ text: 'new' })];
    const next = snapshotWithCardFront(snapshot, card.id, front, { version: 9, publishedAt: 123, contentHash: 'abc' });
    assert.equal(next.version, 9);
    assert.equal(next.publishedAt, 123);
    assert.equal(next.contentHash, 'abc');
    assert.deepEqual(next.cards[3], { ...card, front });
    assert.deepEqual(Object.keys(next.cards[3]), Object.keys(card), 'same key order, so the content hash is the same everywhere');
    assert.deepEqual(next.cards.filter((c) => c.id !== card.id), snapshot.cards.filter((c) => c.id !== card.id));
    assert.equal(next.chapters, snapshot.chapters);
    assert.throws(() => snapshotWithCardFront(snapshot, 'c-nope', front, { version: 9, publishedAt: 1, contentHash: 'x' }));
  });
});
