import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import type { BookKind } from '@/catalog/types';
import { faDigits } from '@/lib/format';
import { alpha } from '@/ui/color';
import { Glyph, useTheme, type GlyphName } from '@/ui';

import { bookArt, PAPER, PAPER_INK, WIRE, type BookArt } from '../bookArt';

export interface BookFace {
  id: string;
  kind: BookKind;
  title: string;
  subtitle?: string;
  author?: string;
  color?: string;
  courseId: string;
}

export interface BookCoverProps {
  book: BookFace;
  /** The picture on a hardcover: its course's glyph. */
  glyph: GlyphName;
  width: number;
  height: number;
  /** Only the shapes, no lettering: a cover too small to read. */
  mini?: boolean;
  /** Cards waiting in this book today, on a ribbon bookmark hanging from its top. */
  ribbon?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * The front of a volume as it stands on the shelf, drawn with plain views: a clothbound
 * hardcover with a foil frame, a spiral notebook with a label for the professor's notes, a
 * stapled booklet with thumb tabs for the glossary. A Persian book is bound on the right, so
 * the spine, the spiral and the staples are on that side whatever direction the cover is laid
 * out in. Everything is sized from `width`, so the same cover reads at any size.
 */
export function BookCover({ book, glyph, width, height, mini = false, ribbon, style }: BookCoverProps) {
  const theme = useTheme();
  const art = bookArt(book, book.courseId);
  const u = width / 100;
  const face = { art, book, glyph, u, width, height, mini };
  return (
    // Laid out right-to-left on its own account: `start` is the bound edge even inside a left-to-right overlay.
    <View style={[styles.root, { width, height }, style]}>
      {book.kind === 'jozve' ? <Notebook {...face} /> : book.kind === 'glossary' ? <Booklet {...face} /> : <Hardcover {...face} />}
      {ribbon !== undefined && ribbon > 0 ? <Ribbon count={ribbon} u={u} art={art} mini={mini} /> : null}
      {/* At dusk the cover takes a little of the dark around it. */}
      {theme.dark ? <View pointerEvents="none" style={[styles.dusk, { borderRadius: 3 * u }]} /> : null}
    </View>
  );
}

interface FaceProps {
  art: BookArt;
  book: BookFace;
  glyph: GlyphName;
  /** A hundredth of the cover's width. */
  u: number;
  width: number;
  height: number;
  mini: boolean;
}

/** Lettering on a cover: part of the picture, so it never follows the reader's text size. */
function Lettering({ children, size, color, weight = 'bold', lines = 1, style }: { children: ReactNode; size: number; color: string; weight?: 'medium' | 'bold' | 'extrabold'; lines?: number; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={lines}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={[{ fontFamily: theme.fonts[weight], fontSize: size, lineHeight: size * 1.62, color, textAlign: 'center' }, style]}>
      {children}
    </Text>
  );
}

function Hardcover({ art, book, glyph, u, mini }: FaceProps) {
  const spine = 9 * u;
  return (
    <View
      style={[
        styles.board,
        {
          borderTopStartRadius: 2 * u,
          borderBottomStartRadius: 2 * u,
          borderTopEndRadius: 4 * u,
          borderBottomEndRadius: 4 * u,
          backgroundColor: art.base,
          backgroundImage: `radial-gradient(circle at 12% 0%, ${alpha('#FFF2C4', 0.3)} 0%, ${alpha('#FFF2C4', 0)} 55%), linear-gradient(155deg, ${art.light} 0%, ${art.deep} 100%)`,
        },
      ]}>
      {/* The spine, with the groove where the board hinges. */}
      <View style={[styles.spine, { width: spine, backgroundColor: art.trim, backgroundImage: `linear-gradient(to left, ${alpha('#000000', 0.34)}, ${alpha('#FFFFFF', 0.1)} 55%, ${alpha('#000000', 0.2)})` }]} />
      <View style={[styles.groove, { start: spine, width: Math.max(1, 0.9 * u), backgroundColor: alpha('#000000', 0.28) }]} />
      <View style={[styles.groove, { start: spine + Math.max(1, 0.9 * u), width: Math.max(1, 0.6 * u), backgroundColor: alpha('#FFFFFF', 0.16) }]} />
      {/* The foil frame, and what is stamped inside it. */}
      <View
        style={[
          styles.frame,
          { start: spine + 6 * u, end: 6 * u, top: 6 * u, bottom: 6 * u, borderRadius: 2.5 * u, borderColor: alpha(art.foil, 0.78), borderWidth: Math.max(1, 0.7 * u), padding: 5 * u },
        ]}>
        {mini ? (
          <Glyph name={glyph} size={30 * u} tint={alpha(art.foil, 0.95)} />
        ) : (
          <>
            <View style={styles.titles}>
              <Lettering size={11.5 * u} color={art.ink} weight="extrabold" lines={3}>
                {book.title}
              </Lettering>
              <View style={[styles.rule, { width: 22 * u, height: Math.max(1, 0.7 * u), backgroundColor: alpha(art.foil, 0.8), marginVertical: 3 * u }]} />
              {book.subtitle ? (
                <Lettering size={6.6 * u} color={art.inkMuted} weight="medium" lines={3}>
                  {book.subtitle}
                </Lettering>
              ) : null}
            </View>
            <View style={styles.foot}>
              <View style={[styles.seal, { width: 24 * u, height: 24 * u, borderRadius: 12 * u, borderColor: alpha(art.foil, 0.7), borderWidth: Math.max(1, 0.6 * u) }]}>
                <Glyph name={glyph} size={14 * u} tint={art.foil} />
              </View>
              {book.author ? (
                <Lettering size={5.8 * u} color={art.inkMuted} weight="medium">
                  {book.author}
                </Lettering>
              ) : null}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function Notebook({ art, book, u, height, mini }: FaceProps) {
  // The wire shows as loops over the bound edge, one every few millimetres.
  const pitch = 8.4 * u;
  const loops = Math.max(3, Math.floor((height - 8 * u) / pitch));
  const first = (height - (loops - 1) * pitch) / 2;
  const band = 5 * u;
  return (
    <>
      <View
        style={[
          styles.board,
          {
            start: 3 * u,
            borderRadius: 3 * u,
            backgroundColor: art.base,
            backgroundImage: `radial-gradient(circle at 15% 0%, ${alpha('#FFFFFF', 0.34)} 0%, ${alpha('#FFFFFF', 0)} 60%), linear-gradient(160deg, ${art.light} 0%, ${art.deep} 100%)`,
          },
        ]}>
        {/* The elastic that keeps it shut. */}
        <View style={[styles.elastic, { end: 10 * u, width: band, backgroundColor: art.trim, backgroundImage: `linear-gradient(to left, ${alpha('#000000', 0.22)}, ${alpha('#FFFFFF', 0.14)} 50%, ${alpha('#000000', 0.2)})` }]} />
        {/* The label stuck on the board, ruled like the sheets inside. */}
        <View
          style={[
            styles.label,
            { start: 13 * u, end: 21 * u, top: mini ? 16 * u : 13 * u, minHeight: mini ? 34 * u : 56 * u, borderRadius: 2 * u, padding: 5 * u, backgroundColor: PAPER, borderColor: alpha(PAPER_INK, 0.16) },
          ]}>
          {mini ? (
            <>
              <View style={[styles.rule, { width: '70%', height: Math.max(1, 2.2 * u), backgroundColor: alpha(PAPER_INK, 0.55) }]} />
              <View style={[styles.rule, { width: '48%', height: Math.max(1, 1.6 * u), marginTop: 5 * u, backgroundColor: alpha(PAPER_INK, 0.25) }]} />
            </>
          ) : (
            <>
              <Lettering size={11 * u} color={PAPER_INK} weight="extrabold" lines={2}>
                {book.title}
              </Lettering>
              <View style={[styles.rule, { alignSelf: 'stretch', height: Math.max(1, 0.6 * u), marginVertical: 2.4 * u, backgroundColor: alpha(art.trim, 0.55) }]} />
              {book.subtitle || book.author ? (
                <Lettering size={6.4 * u} color={alpha(PAPER_INK, 0.72)} weight="medium" lines={3}>
                  {[book.subtitle, book.author].filter(Boolean).join('\n')}
                </Lettering>
              ) : null}
            </>
          )}
        </View>
        {mini ? null : (
          <View style={[styles.pencil, { start: 14 * u, bottom: 9 * u }]}>
            <Glyph name="pencil-outline" size={15 * u} tint={alpha(PAPER_INK, 0.5)} />
          </View>
        )}
      </View>
      {Array.from({ length: loops }, (_, i) => (
        <View key={i} style={[styles.loop, { top: first + i * pitch - 1.5 * u }]}>
          <View style={{ width: 9.5 * u, height: 3 * u, borderRadius: 1.5 * u, backgroundColor: WIRE, backgroundImage: `linear-gradient(to bottom, ${alpha('#FFFFFF', 0.5)}, ${alpha('#000000', 0.2)})` }} />
          <View style={{ width: 3.4 * u, height: 3.4 * u, borderRadius: 1.7 * u, marginStart: -1.2 * u, backgroundColor: alpha('#1B140A', 0.55) }} />
        </View>
      ))}
    </>
  );
}

/** The first letters of the alphabet, on the thumb tabs of the glossary. */
const TABS = ['ا', 'ب', 'پ', 'ت', 'ث'] as const;

function Booklet({ art, book, u, height, mini }: FaceProps) {
  const tab = (height - 30 * u) / TABS.length;
  const shades = [0.5, 0.38, 0.26, 0.14, 0.02];
  return (
    <View
      style={[
        styles.board,
        {
          borderRadius: 2.5 * u,
          backgroundColor: art.base,
          backgroundImage: `radial-gradient(circle at 15% 0%, ${alpha('#FFF2C4', 0.28)} 0%, ${alpha('#FFF2C4', 0)} 58%), linear-gradient(160deg, ${art.light} 0%, ${art.deep} 100%)`,
        },
      ]}>
      {/* Two staples through the fold. */}
      {[0.24, 0.72].map((at) => (
        <View key={at} style={[styles.staple, { top: height * at, width: Math.max(1.5, 1.6 * u), height: 9 * u, start: 2.6 * u, backgroundColor: alpha('#E8ECEF', 0.62) }]} />
      ))}
      {/* Thumb tabs down the fore-edge, one for each run of letters. */}
      <View style={[styles.tabs, { top: 15 * u, width: 15 * u }]}>
        {TABS.map((letter, i) => (
          <View
            key={letter}
            style={[styles.tab, { height: tab - 1.5 * u, marginBottom: 1.5 * u, borderTopStartRadius: 3 * u, borderBottomStartRadius: 3 * u, backgroundColor: alpha(PAPER, 0.96 - shades[i] * 0.5) }]}>
            {mini ? null : (
              <Lettering size={7.6 * u} color={art.trim} weight="extrabold">
                {letter}
              </Lettering>
            )}
          </View>
        ))}
      </View>
      {mini ? null : (
        <View style={[styles.bookletText, { start: 9 * u, end: 19 * u, top: 12 * u, bottom: 10 * u }]}>
          <Lettering size={13.5 * u} color={art.ink} weight="extrabold" lines={2}>
            {book.title}
          </Lettering>
          <View style={[styles.rule, { width: 20 * u, height: Math.max(1, 0.8 * u), backgroundColor: alpha(art.foil, 0.85), marginVertical: 3.4 * u }]} />
          {book.subtitle ? (
            <Lettering size={7.4 * u} color={art.inkMuted} weight="medium" lines={3}>
              {book.subtitle}
            </Lettering>
          ) : null}
          <View style={styles.bookletFoot}>
            <Glyph name="text-search" size={22 * u} tint={alpha(art.foil, 0.9)} />
          </View>
        </View>
      )}
    </View>
  );
}

/** A gold ribbon hanging out of the book: the cards that wait in it today. */
function Ribbon({ count, u, art, mini }: { count: number; u: number; art: BookArt; mini: boolean }) {
  const theme = useTheme();
  const w = mini ? 20 * u : 17 * u;
  const h = mini ? 30 * u : 25 * u;
  return (
    <View
      style={[
        styles.ribbon,
        {
          end: 13 * u,
          top: -3.5 * u,
          width: w,
          height: h,
          borderBottomLeftRadius: w / 2,
          borderBottomRightRadius: w / 2,
          backgroundColor: art.foil,
          backgroundImage: `linear-gradient(to bottom, ${alpha('#FFFFFF', 0.3)}, ${alpha('#8A5A00', 0.16)})`,
          boxShadow: `0 ${u}px ${3 * u}px ${alpha('#000000', 0.3)}`,
        },
      ]}>
      {mini ? null : (
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: theme.fonts.extrabold, fontSize: 8.2 * u, lineHeight: 14 * u, color: RIBBON_INK, textAlign: 'center' }}>
          {faDigits(count > 99 ? '99+' : count)}
        </Text>
      )}
    </View>
  );
}

/** Dark ink on gold foil. */
const RIBBON_INK = '#2B2006';

const styles = StyleSheet.create({
  root: { direction: 'rtl' },
  dusk: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0, 8, 4, 0.2)' },
  board: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, overflow: 'hidden' },
  spine: { position: 'absolute', top: 0, bottom: 0, start: 0 },
  groove: { position: 'absolute', top: 0, bottom: 0 },
  frame: { position: 'absolute', alignItems: 'center', justifyContent: 'space-between' },
  titles: { alignItems: 'center', alignSelf: 'stretch', flexShrink: 1 },
  foot: { alignItems: 'center', alignSelf: 'stretch', gap: 2 },
  seal: { alignItems: 'center', justifyContent: 'center' },
  rule: { alignSelf: 'center' },
  elastic: { position: 'absolute', top: 0, bottom: 0 },
  label: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  pencil: { position: 'absolute', transform: [{ rotate: '-14deg' }] },
  loop: { position: 'absolute', start: 0, flexDirection: 'row', alignItems: 'center' },
  staple: { position: 'absolute', borderRadius: 1 },
  tabs: { position: 'absolute', end: 0 },
  tab: { alignItems: 'center', justifyContent: 'center' },
  bookletText: { position: 'absolute', alignItems: 'center' },
  bookletFoot: { flex: 1, justifyContent: 'flex-end' },
  ribbon: { position: 'absolute', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 },
});
