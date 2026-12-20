import { describe, expect, it } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';

import { cardPlace } from '../cardPlace';
import { chapterPassages, lineText } from '../passages';

const catalog = seedCatalog();

describe('cardPlace', () => {
  it('finds, for most cards, a passage of their own chapter', () => {
    const cards = catalog.cardsIn(catalog.allChapterIds());
    let found = 0;
    for (const card of cards) {
      const place = cardPlace(catalog, card);
      if (!place) continue;
      found++;
      const chapter = catalog.chapter(card.chapterId)!;
      // A place the chapter screen can open at: one of the chapter's own passages.
      expect(chapterPassages(chapter.id, chapter.summary).some((p) => p.target.block === place.block && p.target.item === place.item)).toBe(true);
    }
    expect(cards.length).toBeGreaterThan(0);
    expect(found / cards.length).toBeGreaterThan(0.8);
  });

  it('opens at the passage that states the answer', () => {
    // A passage of a real chapter, asked about in other words around its own rarest sentence.
    const chapter = catalog.chapter(catalog.allChapterIds()[0])!;
    const passages = chapterPassages(chapter.id, chapter.summary);
    const passage = passages.reduce((a, b) => (lineText(b.lines[0]).length > lineText(a.lines[0]).length ? b : a));
    const place = cardPlace(catalog, { chapterId: chapter.id, front: [], backText: passage.lines.map(lineText).join(' ') });
    expect(place).toEqual(passage.target);
  });

  it('gives no place when the chapter says nothing like the card, or is not here', () => {
    const chapterId = catalog.allChapterIds()[0];
    expect(cardPlace(catalog, { chapterId, front: [], backText: 'زرافه دوچرخه کهکشان تلسکوپ اقیانوس' })).toBeUndefined();
    expect(cardPlace(catalog, { chapterId, front: [], backText: '' })).toBeUndefined();
    expect(cardPlace(catalog, { chapterId: 'none.none', front: [], backText: 'سلول' })).toBeUndefined();
  });
});
