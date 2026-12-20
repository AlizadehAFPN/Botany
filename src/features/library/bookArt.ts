/**
 * How a volume on a course's shelf looks: a hardcover for a book, a spiral notebook for the
 * professor's notes, a slim stapled booklet for the glossary. Like a course's face
 * (courseArt.ts) it is derived, not authored: content gives a title and maybe a color.
 *
 * The colors here are the objects' own (cloth, kraft board, gold foil, paper), the same in
 * both themes; the cover only dims a little at dusk.
 */
import type { BookKind } from '@/catalog/types';
import { isHexColor, luminance, mix } from '@/ui/color';

import { COURSE_COLORS, hashOf } from './courseArt';

export interface BookArt {
  kind: BookKind;
  /** The cover's own color (cloth, or the board of a notebook). */
  base: string;
  /** Its shaded end, and its lit end. */
  deep: string;
  light: string;
  /** The spine of a hardcover, the elastic band of a notebook, the tabs of a booklet. */
  trim: string;
  /** Text and marks on the cover. */
  ink: string;
  inkMuted: string;
  /** Gold foil: a hardcover's frame, a ribbon bookmark. */
  foil: string;
  /** The color as ink on a light page and on a dark one (a book's own page, its chapter marks). */
  onLight: string;
  onDark: string;
}

/** Kraft board, the cover of a spiral notebook. */
const KRAFT = '#D9C39A';
/** The pages inside, and the label stuck on a notebook. */
export const PAPER = '#FFFDF4';
export const PAPER_INK = '#33291A';
export const FOIL = '#E7C365';
/** The wire of a spiral binding and the staples of a booklet. */
export const WIRE = '#5B6066';

/** How wide and tall a volume stands, for a shelf whose ordinary book is `unit` wide. */
export function coverSize(kind: BookKind, unit: number): { width: number; height: number } {
  switch (kind) {
    case 'jozve':
      // A4 sheets in a spiral: the largest thing on the shelf.
      return { width: Math.round(unit * 1.04), height: Math.round(unit * 1.42) };
    case 'glossary':
      return { width: Math.round(unit * 0.8), height: Math.round(unit * 1.18) };
    default:
      return { width: Math.round(unit), height: Math.round(unit * 1.4) };
  }
}

export function bookArt(book: { id: string; kind: BookKind; color?: string }, courseId: string): BookArt {
  const color = isHexColor(book.color) ? book.color : COURSE_COLORS[hashOf(`${courseId}/${book.id}`) % COURSE_COLORS.length];
  const onLight = luminance(color) > 0.3 ? mix(color, '#0B1A10', 0.42) : color;
  const onDark = luminance(color) < 0.32 ? mix(color, '#FFFFFF', 0.5) : color;
  if (book.kind === 'jozve') {
    return {
      kind: book.kind,
      base: KRAFT,
      deep: mix(KRAFT, '#6B5127', 0.34),
      light: mix(KRAFT, '#FFFFFF', 0.22),
      trim: luminance(color) > 0.32 ? mix(color, '#0B1A10', 0.3) : color,
      ink: PAPER_INK,
      inkMuted: mix(PAPER_INK, KRAFT, 0.35),
      foil: FOIL,
      onLight,
      onDark,
    };
  }
  // Light text sits on the cloth, so a pale color is deepened first.
  const base = luminance(color) > 0.32 ? mix(color, '#0B1A10', 0.42) : color;
  return {
    kind: book.kind,
    base,
    deep: mix(base, '#07100C', 0.5),
    light: mix(base, '#FFF6D8', 0.16),
    trim: mix(base, '#050A07', 0.42),
    ink: '#FFF8E6',
    inkMuted: 'rgba(255, 248, 230, 0.74)',
    foil: FOIL,
    onLight,
    onDark,
  };
}
