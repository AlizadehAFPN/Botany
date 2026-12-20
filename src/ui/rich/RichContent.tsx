/**
 * Renders compiled content (RichText blocks). Each block takes the direction of
 * its own text, so Persian and English paragraphs both read naturally.
 *
 * To support a new block type: add it to `Block` in src/catalog/types.ts, emit it
 * from scripts/content/markdown.ts and add a case to `BlockView` below.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useCatalog } from '@/catalog/store';
import type { Block, CalloutVariant, Inline, RichText } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { containerDirection, detectDirection, keepTermsTogether, textDirection, type Direction } from '@/ui/bidi';
import { alpha } from '@/ui/color';
import { AppText } from '@/ui/components/AppText';
import { Icon, type IconName } from '@/ui/components/Icon';
import { Ornament } from '@/ui/components/Layout';
import { useReveal } from '@/ui/components/Screen';
import { InteractiveFigure } from '@/ui/rich/InteractiveFigure';
import { smooth, useTheme, type ColorName, type FontWeight, type Theme, type TypeVariant } from '@/ui/theme';

/** A place in the blocks: a top-level block, a run of them up to `end`, or one item of the list at `block`. */
export interface RichFocus {
  block: number;
  end?: number;
  item?: number;
}

export interface RichContentProps {
  blocks: RichText;
  /** Text size multiplier (reading size setting). */
  scale?: number;
  /** Tighter spacing and smaller headings, for cards and questions. */
  compact?: boolean;
  /** A place to open at: it is scrolled into view and lit for a moment (an answer found in search). */
  focus?: RichFocus;
}

interface Ctx {
  scale: number;
  compact: boolean;
  theme: Theme;
  /** Direction of the enclosing list, quote or callout; its paragraphs follow it. */
  dir?: Direction;
  /** The color of the enclosing callout: list markers inside it take it. */
  accent?: string;
  /** The item of this list to light: set only on the list a focus points into. */
  focusItem?: number;
}

export const RichContent = memo(function RichContent({ blocks, scale = 1, compact = false, focus }: RichContentProps) {
  const theme = useTheme();
  const ctx: Ctx = { scale, compact, theme };
  const gap = (compact ? 8 : 16) * scale;
  return <View style={{ gap }}>{focus && focus.block < blocks.length ? renderFocused(blocks, ctx, focus, gap) : renderBlocks(blocks, ctx)}</View>;
});

function renderBlocks(blocks: Block[], ctx: Ctx) {
  return blocks.map((block, i) => <BlockView key={i} block={block} ctx={ctx} />);
}

/** The blocks with the place in focus lit: one block, a run of them together, or one list item. */
function renderFocused(blocks: Block[], ctx: Ctx, focus: RichFocus, gap: number) {
  const views: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (i !== focus.block) {
      views.push(<BlockView key={i} block={block} ctx={ctx} />);
    } else if (focus.item !== undefined && block.type === 'list' && focus.item < block.items.length) {
      views.push(<BlockView key={i} block={block} ctx={{ ...ctx, focusItem: focus.item }} />);
    } else {
      const end = Math.min(blocks.length - 1, Math.max(i, focus.item === undefined ? (focus.end ?? i) : i));
      views.push(
        <Focused key={i} style={{ gap }}>
          {blocks.slice(i, end + 1).map((b, k) => (
            <BlockView key={k} block={b} ctx={ctx} />
          ))}
        </Focused>,
      );
      i = end;
    }
  }
  return views;
}

/** How long a place opened at stays lit, and how long it takes to fade, in milliseconds. */
const GLOW_HOLD = 1800;
const GLOW_FADE = 2400;
/** How long after opening a change of layout above it (a picture, a table finding its width) still moves it back into view. */
const SETTLE = 1500;

/**
 * A place opened at: scrolled to just under the bar, with a soft light behind it that fades.
 * The light reaches a little past the text on every side without moving anything around it.
 */
function Focused({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const reveal = useReveal();
  const ref = useRef<HostInstance>(null);
  // Set once what is above it has had time to settle; until then a change of layout reveals it again.
  const settled = useRef(false);
  const glow = useSharedValue(1);

  useEffect(() => {
    // A fade is not motion: it runs even when the system asks for less of it.
    glow.set(withDelay(GLOW_HOLD, withTiming(0, { duration: GLOW_FADE, reduceMotion: ReduceMotion.Never })));
    // Once the first frames are laid out, and again while what is above it settles.
    const timers = [80, 400, 1000].map((ms) => setTimeout(() => reveal(ref.current), ms));
    timers.push(setTimeout(() => (settled.current = true), SETTLE));
    return () => timers.forEach(clearTimeout);
  }, [glow, reveal]);

  const light = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={() => {
        if (!settled.current) reveal(ref.current);
      }}
      style={[style, styles.focused]}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: alpha(theme.colors.accentBright, theme.dark ? 0.2 : 0.18), borderRadius: theme.radius.md, borderCurve: 'continuous' },
          light,
        ]}
      />
      {children}
    </View>
  );
}

function inlineText(content: Inline[]): string {
  return content.map((i) => i.text).join('');
}

/** All the text in some blocks, so a container takes the direction most of its text is in. */
function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
        case 'paragraph':
          return inlineText(b.content);
        case 'list':
          return b.items.map(blocksText).join(' ');
        case 'quote':
          return blocksText(b.children);
        case 'callout':
          return `${b.title ?? ''} ${blocksText(b.children)}`;
        case 'table':
          return [b.header, ...b.rows].flat().map(inlineText).join(' ');
        default:
          return '';
      }
    })
    .join(' ');
}

const CALLOUTS: Record<CalloutVariant, { icon: IconName; fg: ColorName; bg: ColorName }> = {
  note: { icon: 'information-circle', fg: 'info', bg: 'infoSoft' },
  tip: { icon: 'bulb', fg: 'accent', bg: 'accentSoft' },
  warning: { icon: 'warning', fg: 'warning', bg: 'warningSoft' },
  important: { icon: 'alert-circle', fg: 'danger', bg: 'dangerSoft' },
  definition: { icon: 'book', fg: 'primary', bg: 'primarySoft' },
  example: { icon: 'flask', fg: 'success', bg: 'successSoft' },
  lecture: { icon: 'school', fg: 'lecture', bg: 'lectureSoft' },
};

function BlockView({ block, ctx }: { block: Block; ctx: Ctx }) {
  const { theme, scale, compact } = ctx;
  const body: TypeVariant = compact ? 'body' : 'reading';

  switch (block.type) {
    case 'heading': {
      if (compact) {
        return <Inlines content={block.content} variant="title" weight="bold" scale={scale} dir={ctx.dir} accessibilityRole="header" />;
      }
      if (block.level === 1) {
        return (
          <Inlines
            content={block.content}
            variant="headline"
            weight="extrabold"
            scale={scale}
            dir={ctx.dir}
            style={{ marginTop: 10 * scale }}
            accessibilityRole="header"
          />
        );
      }
      if (block.level === 2) {
        // A section of the lesson: opened by the leaf mark and set apart from what came before.
        const dir = ctx.dir ?? detectDirection(inlineText(block.content));
        return (
          <View style={[containerDirection(dir), styles.section, { marginTop: 14 * scale, gap: 10 * scale }]}>
            <View style={[styles.leaf, { backgroundColor: theme.colors.primary, marginTop: 10 * scale }]} />
            <View style={styles.flex}>
              <Inlines content={block.content} variant="title" weight="extrabold" scale={scale * 1.08} dir={dir} accessibilityRole="header" />
            </View>
          </View>
        );
      }
      return (
        <Inlines
          content={block.content}
          variant={block.level === 3 ? 'reading' : 'body'}
          weight="bold"
          color={block.level === 3 ? 'primaryStrong' : 'textMuted'}
          scale={scale}
          dir={ctx.dir}
          style={{ marginTop: 4 * scale }}
          accessibilityRole="header"
        />
      );
    }

    case 'paragraph':
      return <Inlines content={block.content} variant={body} scale={scale} dir={ctx.dir} />;

    case 'list': {
      const dir = detectDirection(blocksText([block]), ctx.dir);
      const line = theme.type[body].lineHeight * scale;
      const accent = ctx.accent ?? theme.colors.primary;
      // A focus points at an item of this list only, not into the lists inside it.
      const inner: Ctx = { ...ctx, dir, focusItem: undefined };
      return (
        <View style={[containerDirection(dir), { gap: 7 * scale }]}>
          {block.items.map((item, i) => {
            const Row = i === ctx.focusItem ? Focused : View;
            return (
              <Row key={i} style={[styles.listItem, { gap: 10 * scale }]}>
                {/* As tall as one line of text, so the marker sits beside the first line. */}
                <View style={[styles.marker, { height: line, minWidth: (block.ordered ? 24 : 12) * scale }]}>
                  {block.ordered ? (
                    <View style={[styles.number, { minWidth: 24 * scale, height: 24 * scale, borderRadius: 12 * scale, backgroundColor: alpha(accent, 0.14) }]}>
                      <AppText variant="caption" weight="bold" scale={scale} style={{ color: accent }}>
                        {dir === 'rtl' ? faDigits(block.start + i) : block.start + i}
                      </AppText>
                    </View>
                  ) : (
                    <View style={[styles.bullet, { width: 7 * scale, height: 7 * scale, backgroundColor: accent }]} />
                  )}
                </View>
                <View style={[styles.flex, { gap: 6 * scale }]}>{renderBlocks(item, inner)}</View>
              </Row>
            );
          })}
        </View>
      );
    }

    case 'quote': {
      const dir = detectDirection(blocksText(block.children), ctx.dir);
      return (
        <View
          style={[
            containerDirection(dir),
            styles.quote,
            smooth,
            {
              borderStartColor: theme.colors.accentBright,
              backgroundColor: theme.colors.surfaceMuted,
              borderRadius: theme.radius.sm,
              gap: 8 * scale,
            },
          ]}>
          {renderBlocks(block.children, { ...ctx, compact: true, dir, focusItem: undefined })}
        </View>
      );
    }

    case 'callout': {
      const c = CALLOUTS[block.variant];
      const title = block.title ?? t.callout[block.variant];
      const dir = detectDirection(`${title} ${blocksText(block.children)}`, ctx.dir);
      const fg = theme.colors[c.fg];
      return (
        <View
          style={[
            containerDirection(dir),
            styles.callout,
            smooth,
            {
              backgroundColor: theme.colors[c.bg],
              borderColor: alpha(fg, theme.dark ? 0.28 : 0.16),
              borderStartColor: fg,
              borderRadius: theme.radius.md,
              gap: 8 * scale,
            },
          ]}>
          <View style={styles.calloutTitle}>
            <View style={[styles.calloutIcon, { width: 26 * scale, height: 26 * scale, backgroundColor: alpha(fg, 0.16) }]}>
              <Icon name={c.icon} size={15 * scale} color={c.fg} />
            </View>
            <AppText variant="label" weight="bold" color={c.fg} scale={scale} style={[styles.flex, textDirection(dir)]}>
              {title}
            </AppText>
            {/* A lecture box keeps its "جزوه" mark even when it has its own title. */}
            {block.variant === 'lecture' && block.title !== undefined ? (
              <View style={[styles.calloutTag, { backgroundColor: alpha(fg, 0.14) }]}>
                <AppText variant="caption" weight="semibold" color={c.fg}>
                  {t.common.lecture}
                </AppText>
              </View>
            ) : null}
          </View>
          {renderBlocks(block.children, { ...ctx, compact: true, dir, accent: fg, focusItem: undefined })}
        </View>
      );
    }

    case 'image':
      return <ContentImage block={block} compact={compact} />;

    case 'code':
      return (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[containerDirection('ltr'), smooth, { backgroundColor: theme.colors.codeBackground, borderRadius: theme.radius.md }]}
          contentContainerStyle={styles.code}>
          <Text
            style={[
              styles.mono,
              { color: theme.colors.text, fontSize: (theme.type.label.fontSize + 0.5) * scale, lineHeight: (theme.type.label.lineHeight + 2) * scale },
            ]}>
            {block.text}
          </Text>
        </ScrollView>
      );

    case 'table':
      return <Table block={block} ctx={ctx} />;

    case 'divider':
      return <Ornament />;
  }
}

function Inlines({
  content,
  variant,
  weight = 'regular',
  color,
  scale,
  style,
  accessibilityRole,
  dir: inherited,
}: {
  content: Inline[];
  variant: TypeVariant;
  weight?: FontWeight;
  color?: ColorName;
  scale: number;
  style?: TextStyle;
  accessibilityRole?: 'header';
  /** Direction of the enclosing container; when set, the text follows it instead of detecting its own. */
  dir?: Direction;
}) {
  const theme = useTheme();
  const dir: Direction = inherited ?? detectDirection(inlineText(content));
  return (
    <View style={containerDirection(dir)}>
      <AppText
        variant={variant}
        weight={weight}
        color={color}
        scale={scale}
        accessibilityRole={accessibilityRole}
        selectable
        style={[textDirection(dir), style]}>
        {content.map((run, i) => (
          <Text
            key={i}
            onPress={run.href ? () => void Linking.openURL(run.href!) : undefined}
            style={[
              run.bold && { fontFamily: weight === 'regular' ? theme.fonts.bold : theme.fonts.extrabold },
              run.italic && styles.italic,
              run.strike && styles.strike,
              run.code && [styles.mono, { backgroundColor: theme.colors.codeBackground, fontSize: theme.type[variant].fontSize * scale * 0.9 }],
              run.href && { color: theme.colors.info, textDecorationLine: 'underline' },
            ]}>
            {keepTermsTogether(run.text)}
          </Text>
        ))}
      </AppText>
    </View>
  );
}

function ContentImage({ block, compact }: { block: Extract<Block, { type: 'image' }>; compact: boolean }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const source = catalog.image(block.asset);
  if (!source) return null;
  // In lessons a numbered figure is interactive; on cards its numbers are the question.
  const figure = compact ? undefined : catalog.figure(block.asset);
  if (figure) return <InteractiveFigure block={block} figure={figure} />;
  const ratio = block.width / block.height;
  // A picture stops growing at this height; in a wide column it then sits in the middle, at its own width.
  const tallest = compact ? 280 : 520;
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={block.alt || undefined}
      onPress={() => router.push({ pathname: '/image-viewer', params: { asset: block.asset, caption: block.alt } })}
      style={({ pressed }) => [styles.figure, { opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.picture, { maxWidth: tallest * ratio }]}>
        <Image
          source={source}
          contentFit="contain"
          transition={150}
          style={{
            width: '100%',
            aspectRatio: ratio,
            borderRadius: theme.radius.md,
            borderCurve: 'continuous',
            backgroundColor: theme.colors.surfaceMuted,
          }}
        />
        {/* Says the picture opens full screen. */}
        <View pointerEvents="none" style={styles.expand}>
          <Icon name="expand" size={13} tint="#FFFFFF" />
        </View>
      </View>
      {block.alt && !compact ? (
        <AppText variant="caption" color="textMuted" align="center" bidi>
          {block.alt}
        </AppText>
      ) : null}
    </Pressable>
  );
}

function Table({ block, ctx }: { block: Extract<Block, { type: 'table' }>; ctx: Ctx }) {
  const { theme, scale } = ctx;
  const dir = detectDirection(blocksText([block]), ctx.dir);
  const [available, setAvailable] = useState(0);
  // Equal column widths keep columns aligned across rows. Columns share the full width,
  // never narrower than a readable minimum; only a table too wide for that scrolls sideways.
  const columns = Math.max(1, block.header.length);
  const minWidth = (columns <= 2 ? 140 : 96) * scale;
  const width = Math.max(minWidth, Math.floor((available - TABLE_BORDER * 2) / columns));
  const cell = (content: Inline[], key: number, header: boolean) => (
    <View key={key} style={[styles.cell, { width, borderStartColor: theme.colors.border }, key > 0 && styles.cellDivider]}>
      <Inlines content={content} variant="label" weight={header ? 'bold' : 'regular'} color={header ? 'primaryStrong' : 'text'} scale={scale} dir={dir} />
    </View>
  );
  return (
    <View onLayout={(e) => setAvailable(e.nativeEvent.layout.width)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={containerDirection(dir)}>
        <View style={[styles.table, smooth, { borderColor: theme.colors.border, borderRadius: theme.radius.md, backgroundColor: theme.colors.surface }]}>
          <View style={[styles.tableRow, { backgroundColor: theme.colors.primarySoft }]}>{block.header.map((c, i) => cell(c, i, true))}</View>
          {block.rows.map((row, r) => (
            <View
              key={r}
              style={[
                styles.tableRow,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                r % 2 === 1 && { backgroundColor: theme.colors.surfaceMuted },
              ]}>
              {row.map((c, i) => cell(c, i, false))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const TABLE_BORDER = 1;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { flexDirection: 'row', alignItems: 'flex-start' },
  // A leaf: a square rounded on two opposite corners.
  leaf: {
    width: 12,
    height: 12,
    borderTopStartRadius: 10,
    borderBottomEndRadius: 10,
    borderTopEndRadius: 2,
    borderBottomStartRadius: 2,
  },
  listItem: { flexDirection: 'row' },
  // The light behind a place opened at reaches past its text, and the place keeps its size.
  focused: { marginHorizontal: -10, paddingHorizontal: 10, marginVertical: -6, paddingVertical: 6 },
  marker: { alignItems: 'center', justifyContent: 'center' },
  number: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  bullet: { borderRadius: 4, transform: [{ rotate: '45deg' }], borderTopStartRadius: 1, borderBottomEndRadius: 1 },
  quote: { borderStartWidth: 3, paddingHorizontal: 14, paddingVertical: 10 },
  callout: { padding: 14, borderWidth: 1, borderStartWidth: 4 },
  calloutTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  calloutIcon: { borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  calloutTag: { paddingHorizontal: 9, paddingVertical: 1, borderRadius: 999 },
  code: { padding: 14 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  figure: { gap: 8 },
  picture: { width: '100%', alignSelf: 'center' },
  expand: {
    position: 'absolute',
    end: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
  },
  table: { borderWidth: TABLE_BORDER, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { paddingHorizontal: 12, paddingVertical: 9 },
  cellDivider: { borderStartWidth: StyleSheet.hairlineWidth },
});
