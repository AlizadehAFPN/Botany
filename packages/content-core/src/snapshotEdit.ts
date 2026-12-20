/**
 * Changing one card of a published course version, without the Markdown parser (so the app's
 * tests can load it). See question.ts for how a question is edited.
 */
import type { CourseSnapshot } from './snapshot';
import type { RichText } from './types';

/**
 * A course version with one card's question replaced. The content hash is the caller's: the
 * server computes it (contentHashOf), the app takes the server's.
 */
export function snapshotWithCardFront(
  snapshot: CourseSnapshot,
  cardId: string,
  front: RichText,
  next: { version: number; publishedAt: number; contentHash: string },
): CourseSnapshot {
  if (!snapshot.cards.some((c) => c.id === cardId)) throw new Error(`card ${cardId} is not in ${snapshot.courseId}`);
  return {
    ...snapshot,
    version: next.version,
    publishedAt: next.publishedAt,
    contentHash: next.contentHash,
    cards: snapshot.cards.map((c) => (c.id === cardId ? { ...c, front } : c)),
  };
}
