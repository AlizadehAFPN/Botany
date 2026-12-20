import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { Catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { useCatalog } from '@/catalog/store';
import type { Chapter, Flashcard } from '@/catalog/types';
import { answerIndex, findAnswers, NO_ANSWERS, type AnswerIndex, type PassageAnswer } from '@/features/search/answers';
import { encodeTarget, lineText, type Line, type Passage } from '@/features/search/passages';
import { markWords } from '@/features/search/persian';
import { buildIndex, fold, MIN_QUERY, plainText, search } from '@/features/search/search';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { alpha } from '@/ui/color';
import { containerDirection, detectDirection, keepTermsTogether, textDirection, type Direction } from '@/ui/bidi';
import { RichContent } from '@/ui/rich/RichContent';
import {
  AppText,
  Button,
  Divider,
  elevation,
  EmptyState,
  Icon,
  ListRow,
  Pill,
  PressableScale,
  Screen,
  SectionHeader,
  Surface,
  useTheme,
  type ColorName,
  type FontWeight,
  type TypeVariant,
} from '@/ui';

const openChapter = (chapterId: string) => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId } });

/** Opens the chapter at the passage: it is scrolled into view and lit for a moment. */
const openPassage = (passage: Passage) =>
  router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: passage.chapterId, focus: encodeTarget(passage.target) } });

/**
 * Search and ask, on the phone and offline: a question in everyday words («هسته چند غشا داره»)
 * is answered with the passage of the notes that says it, which opens the chapter right there.
 * Chapters are found by their title, and flashcards by what they ask and answer.
 */
export default function SearchScreen() {
  const catalog = useCatalog();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  // Typing stays smooth: the results follow a moment behind the field.
  const deferred = useDeferredValue(query);
  const asked = deferred.trim().length >= MIN_QUERY;

  // The index of every passage is built once per catalog, just after the screen is up, so the
  // field takes typing at once.
  const [index, setIndex] = useState<AnswerIndex | null>(null);
  useEffect(() => {
    const handle = setTimeout(() => setIndex(answerIndex(catalog)), 0);
    return () => clearTimeout(handle);
  }, [catalog]);
  const titles = useMemo(() => buildIndex(catalog), [catalog]);
  const starters = useMemo(() => examples(catalog), [catalog]);

  const answers = useMemo(() => (index && asked ? findAnswers(index, deferred) : NO_ANSWERS), [index, asked, deferred]);
  const chapters = useMemo(
    () => (asked ? search(titles, deferred).chapterIds.flatMap((id) => catalog.chapter(id) ?? []) : []),
    [asked, titles, deferred, catalog],
  );
  const cards = answers.cards.flatMap((c) => catalog.card(c.cardId) ?? []);
  const [top, ...elsewhere] = answers.passages;
  const nothing = asked && index !== null && !top && chapters.length === 0 && cards.length === 0;
  // A chapter's own title typed in full asks for the chapter, not for a sentence with its words.
  const titleFirst = chapters.some((chapter) => fold(chapter.title) === fold(deferred));

  const chapterList =
    chapters.length > 0 ? (
      <>
        <SectionHeader title={t.search.chapters} />
        <Surface padding={0} style={styles.list}>
          {chapters.map((chapter, i) => (
            <View key={chapter.id}>
              {i > 0 ? <Divider /> : null}
              <ChapterResult chapter={chapter} />
            </View>
          ))}
        </Surface>
      </>
    ) : null;

  return (
    <Screen bottomInset width="reading">
      <Stack.Screen options={{ title: t.search.title }} />
      <View
        style={[
          styles.field,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.lg },
          elevation(theme, 'sm'),
        ]}>
        <Icon name="search" size={19} color="textMuted" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t.search.placeholder}
          placeholderTextColor={theme.colors.textFaint}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          accessibilityLabel={t.search.title}
          style={[styles.input, { color: theme.colors.text, fontFamily: theme.fonts.regular, fontSize: theme.type.body.fontSize }]}
        />
        {query ? (
          <PressableScale onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.search.clear}>
            <Icon name="close-circle" size={20} color="textFaint" />
          </PressableScale>
        ) : null}
      </View>

      {!asked ? (
        <View style={styles.start}>
          <AppText variant="label" color="textMuted" align="center" adaptive>
            {t.search.hint}
          </AppText>
          {starters.length > 0 ? (
            <View style={styles.starters}>
              <AppText variant="caption" weight="semibold" color="textMuted" adaptive>
                {t.search.examples}
              </AppText>
              <View style={styles.chips}>
                {starters.map((text) => (
                  <PressableScale
                    key={text}
                    onPress={() => setQuery(text)}
                    accessibilityRole="button"
                    accessibilityLabel={text}
                    style={[styles.chip, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                    <AppText variant="label" weight="medium" numberOfLines={1}>
                      {text}
                    </AppText>
                  </PressableScale>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : nothing ? (
        <EmptyState icon="search" tone="neutral" title={t.search.none} message={t.search.noneMessage} fill />
      ) : null}

      {titleFirst ? chapterList : null}

      {top ? (
        <>
          <SectionHeader title={t.search.answer} />
          <AnswerCard answer={top} />
        </>
      ) : null}

      {titleFirst ? null : chapterList}

      {elsewhere.length > 0 ? (
        <>
          <SectionHeader title={t.search.elsewhere} />
          {elsewhere.map((answer) => (
            <PlaceResult key={`${answer.passage.chapterId}#${encodeTarget(answer.passage.target)}`} answer={answer} />
          ))}
        </>
      ) : null}

      {cards.length > 0 ? (
        <>
          <SectionHeader title={t.search.cards} />
          {cards.map((card) => (
            <CardResult key={card.id} card={card} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

/** What a question opens or ends with that is not part of it: «طبق جزوه، …». */
const LEAD = /^\s*طبق جزوه،\s*|\s+$/g;

/**
 * A few questions to start from, taken from the flashcards' own short questions: the same all
 * day, others the next day.
 */
function examples(catalog: Catalog, count = 3): string[] {
  const fronts = catalog
    .cardsIn(catalog.allChapterIds())
    .map((card) => plainText(card.front).replace(LEAD, ''))
    .filter((text) => /[؟?]$/.test(text) && text.length <= 34 && !/[0-9۰-۹A-Za-z⁦«»()،]/.test(text) && !/^(بند|تعریف)\s/.test(text));
  const unique = [...new Set(fronts)];
  const day = Math.floor(Date.now() / 86_400_000);
  const picked = new Set<string>();
  for (let i = 0; picked.size < Math.min(count, unique.length); i++) picked.add(unique[(day * 7 + i * 37) % unique.length]);
  return [...picked];
}

/** The answer: where it is in the notes, the passage with the line that answers set apart, and the way there. */
function AnswerCard({ answer }: { answer: PassageAnswer }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const { passage, line, matched } = answer;
  // A long passage (a list of names, a table) is shown around the line that answers.
  const from = Math.max(0, Math.min(line - 2, passage.lines.length - SHOWN_LINES));
  const to = Math.min(passage.lines.length, from + SHOWN_LINES);
  const shown = passage.lines.slice(from, to);
  const dir = passageDirection(passage);
  const image = passage.image ? catalog.image(passage.image.asset) : undefined;
  return (
    <Surface style={styles.answer}>
      <PlaceLine passage={passage} />
      {passage.title ? (
        <AppText variant="label" weight="bold" color="primaryStrong" bidi>
          {passage.title}
        </AppText>
      ) : null}
      {image && passage.image ? (
        <Image
          source={image}
          contentFit="contain"
          transition={150}
          accessibilityLabel={passage.image.alt || undefined}
          style={[
            styles.image,
            {
              aspectRatio: passage.image.width / passage.image.height,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surfaceMuted,
            },
          ]}
        />
      ) : null}
      {passage.lead && from === 0 ? <MarkedLine line={passage.lead} dir={dir} matched={matched} variant="label" color="textMuted" /> : null}
      <View style={styles.lines}>
        {shown.map((text, i) =>
          from + i === line ? (
            <MarkedLine key={from + i} line={text} dir={dir} matched={matched} variant="reading" weight="medium" />
          ) : (
            <MarkedLine key={from + i} line={text} dir={dir} matched={matched} variant="body" color="textMuted" />
          ),
        )}
        {to < passage.lines.length ? (
          <AppText variant="caption" color="textFaint">
            {t.search.continues}
          </AppText>
        ) : null}
      </View>
      <Button
        label={t.search.openAt}
        icon="book-outline"
        variant="tonal"
        size="sm"
        onPress={() => openPassage(passage)}
        style={styles.open}
      />
    </Surface>
  );
}

/** How many lines of a long passage the answer shows. */
const SHOWN_LINES = 6;

/** Another passage that answers: where it is and the line that answers; a tap opens the chapter there. */
function PlaceResult({ answer }: { answer: PassageAnswer }) {
  const { passage, line, matched } = answer;
  return (
    <Surface onPress={() => openPassage(passage)} padding={14} style={styles.place} accessibilityLabel={lineText(passage.lines[line])}>
      <PlaceLine passage={passage} />
      <MarkedLine line={passage.lines[line]} dir={passageDirection(passage)} matched={matched} variant="body" numberOfLines={4} />
    </Surface>
  );
}

/** Where a passage is: its chapter, and the section it is in. */
function PlaceLine({ passage }: { passage: Passage }) {
  const catalog = useCatalog();
  const chapter = catalog.chapter(passage.chapterId);
  const section = passage.heading[passage.heading.length - 1];
  const where = [chapter?.title, section && section !== chapter?.title ? section : undefined].filter(Boolean).join(' › ');
  return (
    <View style={styles.placeLine}>
      <Icon name="bookmark-outline" size={14} color="primary" />
      <AppText variant="caption" weight="medium" color="textMuted" numberOfLines={1} style={styles.flex}>
        {chapter ? `${chapterLabel(chapter)}${t.common.sep}${where}` : where}
      </AppText>
    </View>
  );
}

/**
 * A passage reads in one direction, the one most of its text has: an item of a Persian list that
 * is only «DNA» stays in the list's place, as it does in the chapter.
 */
function passageDirection(passage: Passage): Direction {
  return detectDirection([passage.lead, ...passage.lines].flatMap((line) => (line ? [lineText(line)] : [])).join(' '));
}

/** One line of a passage, the words the question matched marked in sunlight gold. */
function MarkedLine({
  line,
  dir,
  matched,
  variant,
  weight = 'regular',
  color = 'text',
  numberOfLines,
}: {
  line: Line;
  dir: Direction;
  matched: ReadonlySet<string>;
  variant: TypeVariant;
  weight?: FontWeight;
  color?: ColorName;
  numberOfLines?: number;
}) {
  const theme = useTheme();
  // Sunlight on paper. At dusk the word itself turns gold over a faint glow: a tint dark enough
  // for light text would only look muddy on the dark card.
  const mark = theme.dark
    ? { color: theme.colors.accentBright, backgroundColor: alpha(theme.colors.accentBright, 0.14) }
    : { color: theme.colors.text, backgroundColor: theme.colors.accentSoft };
  const marker =
    line.marker === undefined ? '' : line.marker === 'bullet' ? '•  ' : `${dir === 'rtl' ? faDigits(line.marker) : line.marker}. `;
  return (
    <View style={[containerDirection(dir), line.depth > 0 ? { paddingStart: 14 * line.depth } : null]}>
      <AppText variant={variant} weight={weight} color={color} numberOfLines={numberOfLines} style={textDirection(dir)}>
        {marker ? <Text style={{ color: theme.colors.primary, fontFamily: theme.fonts.bold }}>{marker}</Text> : null}
        {line.runs.map((run, r) =>
          markWords(keepTermsTogether(run.text), matched).map((piece, i) => (
            <Text
              key={`${r}.${i}`}
              style={[run.bold && { fontFamily: theme.fonts.bold }, piece.mark && [{ fontFamily: theme.fonts.bold }, mark]]}>
              {piece.text}
            </Text>
          )),
        )}
      </AppText>
    </View>
  );
}

function ChapterResult({ chapter }: { chapter: Chapter }) {
  const catalog = useCatalog();
  const course = catalog.course(chapter.courseId);
  return (
    <View style={styles.rowPad}>
      <ListRow
        title={chapter.title}
        subtitle={[course?.title, chapterLabel(chapter)].filter(Boolean).join(t.common.sep)}
        bidi
        onPress={() => openChapter(chapter.id)}
      />
    </View>
  );
}

/** A flashcard that matched: its question, and on a tap its answer, with the way to its chapter. */
function CardResult({ card }: { card: Flashcard }) {
  const catalog = useCatalog();
  const [open, setOpen] = useState(false);
  const chapter = catalog.chapter(card.chapterId);
  return (
    <Surface onPress={() => setOpen((v) => !v)} style={styles.card}>
      <View style={styles.cardHead}>
        <AppText variant="caption" color="textMuted" numberOfLines={1} bidi style={styles.flex}>
          {chapter?.title}
        </AppText>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color="textFaint" />
      </View>
      <RichContent blocks={card.front} compact />
      {open ? (
        <>
          <Divider />
          <View>
            <Pill label={t.review.answer} tone="accent" size="sm" />
          </View>
          <RichContent blocks={card.back} compact />
          {chapter ? (
            <Button
              label={t.search.openChapter}
              variant="tonal"
              size="sm"
              icon="book-outline"
              onPress={() => openChapter(chapter.id)}
              style={styles.open}
            />
          ) : null}
        </>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 16, borderWidth: 1 },
  // The field follows the app's direction; what is typed in it finds its own.
  input: { flex: 1, paddingVertical: 12, textAlign: 'right' },
  start: { marginTop: 8, gap: 18 },
  starters: { gap: 10, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
  answer: { gap: 12 },
  lines: { gap: 8 },
  image: { width: '100%' },
  place: { gap: 6 },
  placeLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  list: { paddingVertical: 4 },
  rowPad: { paddingHorizontal: 14 },
  card: { gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  open: { alignSelf: 'flex-start' },
});
