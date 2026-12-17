/** Display labels for content entities. */
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';

import type { Chapter, Flashcard } from './types';

/** The chapter's number as the book writes it ("۲-۲-۱"), or its position ("فصل ۳"). */
export function chapterLabel(chapter: Chapter): string {
  return chapter.section ? faDigits(chapter.section) : `${t.common.chapter} ${faDigits(chapter.number)}`;
}

/** Just the number, for small badges: "۲-۲-۱" or "۳". */
export function chapterBadge(chapter: Chapter): string {
  return faDigits(chapter.section ?? chapter.number);
}

/** Tag for cards whose content comes from the professor's lecture notes (جزوه). */
export const LECTURE_TAG = 'جزوه';

/** Whether this card's content comes from the professor's lecture notes. */
export function isFromLecture(card: Pick<Flashcard, 'tags'>): boolean {
  return card.tags.includes(LECTURE_TAG);
}
