/**
 * Renders compiled content (RichText blocks). Each block takes the direction of
 * its own text, so Persian and English paragraphs both read naturally.
 *
 * To support a new block type: add it to `Block` in src/catalog/types.ts, emit it
 * from scripts/content/markdown.ts and add a case to `BlockView` below.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { catalog } from '@/catalog/catalog';
import type { Block, CalloutVariant, Inline, RichText } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { containerDirection, detectDirection, keepTermsTogether, textDirection, type Direction } from '@/ui/bidi';
import { AppText } from '@/ui/components/AppText';
import { Icon, type IconName } from '@/ui/components/Icon';
import { InteractiveFigure } from '@/ui/rich/InteractiveFigure';
import { useTheme, type ColorName, type Theme, type TypeVariant } from '@/ui/theme';

export interface RichContentProps {
  blocks: RichText;
  /** Text size multiplier (reading size setting). */
  scale?: number;
  /** Tighter spacing and smaller headings, for cards and questions. */
  compact?: boolean;
}

interface Ctx {
  scale: number;
  compact: boolean;
  theme: Theme;
  /** Direction of the enclosing list, quote or callout; its paragraphs follow it. */
  dir?: Direction;
}

export const RichContent = memo(function RichContent({ blocks, scale = 1, compact = false }: RichContentProps) {
  const theme = useTheme();
  const ctx: Ctx = { scale, compact, theme };
  return <View style={{ gap: (compact ? 8 : 14) * scale }}>{renderBlocks(blocks, ctx)}</View>;
});

function renderBlocks(blocks: Block[], ctx: Ctx) {
  return blocks.map((block, i) => <BlockView key={i} block={block} ctx={ctx} />);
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
      const variant: TypeVariant = compact ? 'title' : block.level === 1 ? 'headline' : block.level === 2 ? 'title' : 'body';
      return (
        <Inlines
          content={block.content}
          variant={variant}
          weight="bold"
          scale={scale}
          dir={ctx.dir}
          style={!compact && block.level <= 2 ? { marginTop: 6 * scale } : undefined}
          accessibilityRole="header"
        />
      );
    }

    case 'paragraph':
      return <Inlines content={block.content} variant={body} scale={scale} dir={ctx.dir} />;

    case 'list': {
      const dir = detectDirection(blocksText([block]), ctx.dir);
      return (
        <View style={[containerDirection(dir), { gap: 6 * scale }]}>
          {block.items.map((item, i) => (
            <View key={i} style={styles.listItem}>
              <AppText
                variant={body}
                scale={scale}
                weight={block.ordered ? 'bold' : 'regular'}
                color="primary"
                style={[styles.marker, textDirection(dir)]}>
                {block.ordered ? `${dir === 'rtl' ? faDigits(block.start + i) : block.start + i}.` : '•'}
              </AppText>
              <View style={[styles.flex, { gap: 6 * scale }]}>{renderBlocks(item, { ...ctx, dir })}</View>
            </View>
          ))}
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
            { borderStartColor: theme.colors.border, gap: 8 * scale },
          ]}>
          {renderBlocks(block.children, { ...ctx, compact: true, dir })}
        </View>
      );
    }

    case 'callout': {
      const c = CALLOUTS[block.variant];
      // A lecture box keeps its "جزوه" mark even when it has its own title.
      const title =
        block.title === undefined
          ? t.callout[block.variant]
          : block.variant === 'lecture'
            ? `${t.common.lecture} · ${block.title}`
            : block.title;
      const dir = detectDirection(`${title} ${blocksText(block.children)}`, ctx.dir);
      return (
        <View
          style={[
            containerDirection(dir),
            styles.callout,
            { backgroundColor: theme.colors[c.bg], borderRadius: theme.radius.md, gap: 6 * scale },
          ]}>
          <View style={styles.calloutTitle}>
            <Icon name={c.icon} size={18 * scale} color={c.fg} />
            <AppText variant="label" weight="bold" color={c.fg} scale={scale} style={[styles.flex, textDirection(dir)]}>
              {title}
            </AppText>
          </View>
          {renderBlocks(block.children, { ...ctx, compact: true, dir })}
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
          style={[containerDirection('ltr'), { backgroundColor: theme.colors.codeBackground, borderRadius: theme.radius.sm }]}
          contentContainerStyle={styles.code}>
          <Text style={[styles.mono, { color: theme.colors.text, fontSize: 14.5 * scale, lineHeight: 24 * scale }]}>
            {block.text}
          </Text>
        </ScrollView>
      );

    case 'table':
      return <Table block={block} ctx={ctx} />;

    case 'divider':
      return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border, marginVertical: 6 }} />;
  }
}

function Inlines({
  content,
  variant,
  weight = 'regular',
  scale,
  style,
  accessibilityRole,
  dir: inherited,
}: {
  content: Inline[];
  variant: TypeVariant;
  weight?: 'regular' | 'bold';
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
        scale={scale}
        accessibilityRole={accessibilityRole}
        selectable
        style={[textDirection(dir), style]}>
        {content.map((run, i) => (
          <Text
            key={i}
            onPress={run.href ? () => void Linking.openURL(run.href!) : undefined}
            style={[
              run.bold && { fontFamily: theme.fonts.bold },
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
  const theme = useTheme();
  const source = catalog.image(block.asset);
  if (!source) return null;
  // In lessons a numbered figure is interactive; on cards its numbers are the question.
  const figure = compact ? undefined : catalog.figure(block.asset);
  if (figure) return <InteractiveFigure block={block} figure={figure} />;
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={block.alt || undefined}
      onPress={() => router.push({ pathname: '/image-viewer', params: { asset: block.asset, caption: block.alt } })}
      style={({ pressed }) => [styles.figure, { opacity: pressed ? 0.85 : 1 }]}>
      <Image
        source={source}
        contentFit="contain"
        transition={150}
        style={{
          width: '100%',
          aspectRatio: block.width / block.height,
          maxHeight: compact ? 280 : 520,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.surfaceMuted,
        }}
      />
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
    <View
      key={key}
      style={[styles.cell, { width, borderColor: theme.colors.border }, header && { backgroundColor: theme.colors.surfaceMuted }]}>
      <Inlines content={content} variant="label" weight={header ? 'bold' : 'regular'} scale={scale} dir={dir} />
    </View>
  );
  return (
    <View onLayout={(e) => setAvailable(e.nativeEvent.layout.width)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={containerDirection(dir)}>
        <View style={[styles.table, { borderColor: theme.colors.border, borderRadius: theme.radius.sm }]}>
          <View style={styles.tableRow}>{block.header.map((c, i) => cell(c, i, true))}</View>
          {block.rows.map((row, r) => (
            <View key={r} style={styles.tableRow}>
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
  listItem: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 18 },
  quote: { borderStartWidth: 3, paddingStart: 12, paddingVertical: 2 },
  callout: { padding: 12 },
  calloutTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  code: { padding: 12 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  figure: { gap: 6 },
  table: { borderWidth: TABLE_BORDER, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { paddingHorizontal: 10, paddingVertical: 6, borderWidth: StyleSheet.hairlineWidth },
});
