import { describe, expect, it } from '@jest/globals';

import { catalog } from '../catalog';
import { isFromLecture, LECTURE_TAG } from '../labels';

describe('lecture (جزوه) marking', () => {
  it('detects the lecture tag on a card', () => {
    expect(isFromLecture({ tags: [LECTURE_TAG] })).toBe(true);
    expect(isFromLecture({ tags: ['other'] })).toBe(false);
    expect(isFromLecture({ tags: [] })).toBe(false);
  });

  it('bundled content has lecture cards', () => {
    const cards = catalog.cardsIn(catalog.allChapterIds());
    expect(cards.some(isFromLecture)).toBe(true);
  });
});
