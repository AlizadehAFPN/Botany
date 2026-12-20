import { describe, expect, test } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';

import { askAbout, MAX_RELATED, pageOf } from '../context';
import { chapterNotes } from '../notes';

const catalog = seedCatalog();
const NUCLEUS = 'plant-anatomy-physiology.nucleus';
const ISOTOPES = 'chemistry.isotopes';
const nucleus = catalog.chapter(NUCLEUS)!;

describe('the page a question is asked from', () => {
  test('a chapter: named with its course, its notes whole', () => {
    const page = pageOf(catalog, { kind: 'chapter', chapterId: NUCLEUS });
    expect(page.page).toContain(`فصل «${nucleus.title}»`);
    expect(page.page).toContain(catalog.course(nucleus.courseId)!.title);
    expect(page.notes).toBe(chapterNotes(nucleus, catalog.cardsIn([NUCLEUS]), (a) => catalog.figure(a)));
  });

  test('a card: the card first, then the rest of its chapter', () => {
    const card = catalog.cardsIn([NUCLEUS])[0];
    const page = pageOf(catalog, { kind: 'card', cardId: card.id });
    expect(page.page).toMatch(/^کارت «.+» در فصل «/);
    expect(page.notes.startsWith('## کارتی که روی صفحه است\n\n- **پرسش:**')).toBe(true);
    expect(page.notes).toContain('## جزوهٔ این فصل');
  });

  test('a course: its chapters', () => {
    const page = pageOf(catalog, { kind: 'course', courseId: nucleus.courseId });
    expect(page.page).toContain('صفحهٔ درس');
    expect(page.notes).toContain(nucleus.title);
  });

  test('nothing in particular, or something no longer there: no page', () => {
    expect(pageOf(catalog, null)).toEqual({ page: '', notes: '' });
    expect(pageOf(catalog, { kind: 'chapter', chapterId: 'gone' })).toEqual({ page: '', notes: '' });
  });
});

describe('the rest of the notes', () => {
  test('a question about another chapter finds it, each place headed by its chapter, beside the page', () => {
    const about = askAbout(catalog, { kind: 'chapter', chapterId: ISOTOPES }, 'هسته چند غشا داره');
    expect(about.page).toContain(catalog.chapter(ISOTOPES)!.title);
    expect(about.related).toContain(`### فصل «${nucleus.title}» از درس «`);
    // The page's own chapter goes whole, not again.
    expect(about.related).not.toContain(`فصل «${catalog.chapter(ISOTOPES)!.title}»`);
  });

  test('asked from no page, the rest is all there is', () => {
    const about = askAbout(catalog, null, 'هسته چند غشا داره');
    expect(about.page).toBe('');
    expect(about.notes).toBe('');
    expect(about.related).toContain(`### فصل «${nucleus.title}» از درس «`);
    expect(about.related.length).toBeLessThanOrEqual(MAX_RELATED);
  });

  test('a follow-up with nothing to look for is looked up by the question before it', () => {
    expect(askAbout(catalog, null, 'بیشتر توضیح بده').related).toBe('');
    expect(askAbout(catalog, null, 'بیشتر توضیح بده', { earlier: 'هسته چند غشا داره' }).related).toContain(nucleus.title);
  });

  test('a question about the page itself looks up nothing else', () => {
    const about = askAbout(catalog, { kind: 'chapter', chapterId: ISOTOPES }, 'هسته چند غشا داره', { pageOnly: true });
    expect(about.related).toBe('');
    expect(about.notes.length).toBeGreaterThan(0);
  });
});
