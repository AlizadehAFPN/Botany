/**
 * Finds the answer to a question in the notes, on the phone, with no network and no model:
 * the question's words are matched against every passage of every chapter (passages.ts) and
 * every flashcard, ranked the way search engines rank (BM25), and the line that answers best
 * is picked out. Spelling, half-spaces, endings and spoken forms are forgiven (persian.ts), and
 * a thing may be asked by any of its names (aliases.ts).
 *
 * Pure. The index is built once per catalog; a question takes a millisecond or so.
 */
import type { Catalog } from '@/catalog/catalog';
import type { Inline } from '@/catalog/types';

import { buildAliases, findNames, isNameToken, nameToken, type Aliases } from './aliases';
import { catalogPassages, lineText, type Passage, type Target } from './passages';
import {
  editDistance,
  hasNumber,
  hasYear,
  isAskingTerm,
  questionKind,
  questionTerms,
  related,
  soundKey,
  statesComposition,
  statesFunction,
  terms,
  words,
  type QuestionKind,
} from './persian';
import { fold, plainText } from './search';

/** BM25: how quickly repeats of a word stop counting, and how much a long passage is held back. */
const K1 = 1.2;
const B = 0.55;
/** How much a word counts in the section's heading or the sentence leading into a list, and in the chapter's title. */
const AROUND_WEIGHT = 0.5;
const TITLE_WEIGHT = 0.3;
/**
 * Extra weight of the words a passage is about: a callout's title, what comes before the colon
 * of a line such as «لیگنین (Lignin): مادهٔ چوب…», or the name a line gives («… کروماتین
 * می‌گویند»). A question about «لیگنین» wants that line before one that only mentions it.
 */
const SUBJECT_WEIGHT = 1.5;
/** How much a card's question counts against its answer. */
const FRONT_WEIGHT = 1.3;
/** How sure a match by another name of the same thing is («شیرهٔ هسته» for «نوکلئوپلاسم»). */
const OTHER_NAME = 0.85;
/** How much one word of a name of several words counts on its own. */
const PART_OF_NAME = 0.5;

interface Doc {
  /** Term → weighted count in the text itself (a card: question and answer). */
  tf: Map<string, number>;
  /** Term → weighted count in what is around it: heading, lead-in, chapter title. */
  around: Map<string, number>;
  length: number;
  /** What the passage is about, its names standing for their words. */
  subject: Set<string>;
  /** What its section is about: the nearest heading. */
  section: Set<string>;
  /** It is the first passage under its heading: where a section says what its subject is. */
  opens: boolean;
  /** It gives two names of one thing («دیوارهٔ نخستین همان دیوارهٔ اولیه است»): about the names, not the thing. */
  naming: boolean;
  /** Every two terms that stand next to each other: «جرم پروتون» is one thing, «جرم … پروتون» may not be. */
  pairs: Set<string>;
  numeric: boolean;
  definition: boolean;
  function: boolean;
  composition: boolean;
  year: boolean;
}

interface CardEntry {
  id: string;
  chapterId: string;
  /** The question's own terms: whether a question asked is the card's question. */
  front: Set<string>;
}

export interface AnswerIndex {
  passages: Passage[];
  cards: CardEntry[];
  /** Passages first, then cards, in the order above. */
  docs: Doc[];
  /** Term → in how many docs' own text it is. */
  df: Map<string, number>;
  averageLength: number;
  /** Every word of the notes, for matching words that are misspelt or not finished. */
  vocabulary: string[];
  known: Set<string>;
  bySound: Map<string, string[]>;
  aliases: Aliases;
}

function count(target: Map<string, number>, list: string[], weight = 1) {
  for (const term of list) target.set(term, (target.get(term) ?? 0) + weight);
}

function passageText(passage: Passage): string {
  return [passage.title ?? '', ...passage.lines.map(lineText)].join('\n');
}

const NAMING_VERB = /(?:می[\u200c\s]?گویند|گفته\s+می[\u200c\s]?شود|می[\u200c\s]?نامند|نامیده\s+می[\u200c\s]?شود|نام\s+دارد)/;

/**
 * What a line is about, when it says so: before a colon («پروکاریوت: هستهٔ مشخص ندارد»), or as
 * the name it gives («به DNA همراه با هیستون کروماتین می‌گویند»). Brackets left out.
 */
function subjectOf(text: string): string {
  const plain = text.replace(/\([^()]*\)/g, ' ');
  const parts: string[] = [];
  const colon = plain.search(/[:：]/);
  if (colon > 0) {
    const head = plain.slice(0, colon);
    if (head.split(/\s+/).filter(Boolean).length <= 6) parts.push(head);
  }
  const naming = plain.search(NAMING_VERB);
  if (naming > 0) {
    const before = plain.slice(0, naming).trim().split(/\s+/);
    const last = before[before.length - 1] ?? '';
    // «منافذ هسته‌ای می‌گویند»: an adjective takes the word before it along.
    parts.push(/ای$/.test(last) ? before.slice(-2).join(' ') : last);
  }
  return parts.join(' ');
}

/**
 * The names in rows of the tables that pair names: under a title or heading that speaks of names
 * («یک چیز، چند اسم», «یک سلول، دو کتاب، دو اسم»), rows such as «دیکتیوزوم · دستگاه گلژی (مرجع
 * دوم)». The first row is the header; remarks in brackets are left out.
 */
export function namingRows(passages: Passage[]): string[][] {
  const naming = /(^|[\s،])(اسم|نام)(ها|‌ها)?([\s،]|$)/;
  return passages
    .filter((p) => naming.test(p.title ?? '') || naming.test(p.heading[p.heading.length - 1] ?? ''))
    .flatMap((p) =>
      p.lines
        .map(lineText)
        .filter((line) => line.includes(' · '))
        .slice(1)
        .map((row) =>
          row
            .replace(/\([^()]*\)/g, ' ')
            .split(' · ')
            .flatMap((cell) => cell.split(/[،,]|\sیا\s/))
            .map((name) => name.trim())
            .filter(Boolean),
        )
        .filter((names) => names.length >= 2),
    );
}

/** The equivalent names the notes and cards give, with the common ones. */
function catalogAliases(catalog: Catalog, passages: Passage[]): Aliases {
  const lines: Inline[][] = [];
  for (const p of passages) {
    if (p.title) lines.push([{ text: p.title }]);
    for (const line of p.lines) lines.push(line.runs);
  }
  for (const card of catalog.cardsIn(catalog.allChapterIds())) {
    lines.push([{ text: plainText(card.front) }]);
    for (const line of card.backText.split('\n')) lines.push([{ text: line }]);
  }
  return buildAliases(lines, namingRows(passages));
}

/** A run of terms with a token added for every name in it, so a doc is found by any name of what it says. */
function withNames(aliases: Aliases, list: string[]): string[] {
  const hits = findNames(aliases, list.length, (i) => [list[i]]);
  return hits.length ? [...list, ...hits.map((h) => nameToken(h.name))] : list;
}

/** A set of terms in which a name stands for its words: «شیرهٔ هسته» is one thing, not «شیره» and «هسته». */
function asSubject(aliases: Aliases, list: string[]): Set<string> {
  const hits = findNames(aliases, list.length, (i) => [list[i]]);
  const covered = new Set<number>();
  for (const h of hits) for (let k = h.start; k < h.start + h.length; k++) covered.add(k);
  return new Set([...list.filter((_, i) => !covered.has(i)), ...hits.map((h) => nameToken(h.name))]);
}

interface DocFacts {
  body: string[];
  subject: string[];
  around: Map<string, number>;
  text: string;
  definition: boolean;
  section: Set<string>;
  opens: boolean;
}

function pairsOf(list: string[], into = new Set<string>()): Set<string> {
  for (let i = 1; i < list.length; i++) into.add(`${list[i - 1]} ${list[i]}`);
  return into;
}

/** Whether some terms hold two names of one thing. */
function namesTwice(aliases: Aliases, list: string[]): boolean {
  const seen = new Map<number, number>();
  for (const term of list) {
    if (!isNameToken(term)) continue;
    const name = Number(term.slice(1));
    const group = aliases.groupOf[name];
    const other = seen.get(group);
    if (other !== undefined && other !== name) return true;
    seen.set(group, name);
  }
  return false;
}

function makeDoc(aliases: Aliases, facts: DocFacts): Doc {
  const tf = new Map<string, number>();
  const body = withNames(aliases, facts.body);
  count(tf, body);
  count(tf, withNames(aliases, facts.subject), SUBJECT_WEIGHT);
  const folded = fold(facts.text);
  return {
    tf,
    around: facts.around,
    length: facts.body.length,
    subject: asSubject(aliases, facts.subject),
    section: facts.section,
    opens: facts.opens,
    naming: namesTwice(aliases, body),
    pairs: pairsOf(facts.body),
    numeric: hasNumber(folded),
    definition: facts.definition,
    function: statesFunction(folded),
    composition: statesComposition(folded),
    year: hasYear(folded),
  };
}

const cache = new WeakMap<Catalog, AnswerIndex>();

/** The index of a catalog, built the first time it is asked for. */
export function answerIndex(catalog: Catalog): AnswerIndex {
  let index = cache.get(catalog);
  if (!index) {
    index = buildAnswerIndex(catalog);
    cache.set(catalog, index);
  }
  return index;
}

export function buildAnswerIndex(catalog: Catalog): AnswerIndex {
  const passages = catalogPassages(catalog);
  const aliases = catalogAliases(catalog, passages);
  const docs: Doc[] = [];
  const titles = new Map<string, string[]>();
  const titleTerms = (chapterId: string) => {
    let list = titles.get(chapterId);
    if (!list) {
      list = withNames(aliases, terms(catalog.chapter(chapterId)?.title ?? ''));
      titles.set(chapterId, list);
    }
    return list;
  };

  let previousSection = '';
  for (const passage of passages) {
    const text = passageText(passage);
    const heading = passage.heading[passage.heading.length - 1] ?? '';
    const sectionKey = `${passage.chapterId}|${passage.heading.join('|')}`;
    const subject = terms([passage.title ?? '', ...passage.lines.map((l) => subjectOf(lineText(l)))].join(' '));
    const around = new Map<string, number>();
    count(around, withNames(aliases, terms(passage.heading.join(' '))), AROUND_WEIGHT);
    if (passage.lead) count(around, withNames(aliases, terms(lineText(passage.lead))), AROUND_WEIGHT);
    count(around, titleTerms(passage.chapterId), TITLE_WEIGHT);
    docs.push(
      makeDoc(aliases, {
        body: terms(text),
        subject,
        around,
        text,
        definition: passage.variant === 'definition',
        section: asSubject(aliases, terms(heading)),
        opens: sectionKey !== previousSection,
      }),
    );
    previousSection = sectionKey;
  }

  const cards: CardEntry[] = [];
  for (const chapterId of catalog.allChapterIds()) {
    for (const card of catalog.cardsIn([chapterId])) {
      const front = withNames(aliases, terms(plainText(card.front)));
      const around = new Map<string, number>();
      count(around, titleTerms(chapterId), TITLE_WEIGHT);
      const doc = makeDoc(aliases, {
        body: terms(card.backText),
        subject: [],
        around,
        text: card.backText,
        definition: false,
        section: new Set(),
        opens: false,
      });
      count(doc.tf, front, FRONT_WEIGHT);
      doc.length += front.length;
      pairsOf(terms(plainText(card.front)), doc.pairs);
      docs.push(doc);
      cards.push({ id: card.id, chapterId, front: new Set(front) });
    }
  }

  const df = new Map<string, number>();
  let total = 0;
  for (const doc of docs) {
    total += doc.length;
    for (const term of doc.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  }
  const known = new Set([...df.keys(), ...docs.flatMap((d) => [...d.around.keys()])]);
  const vocabulary = [...known].filter((t) => !isNameToken(t));
  const bySound = new Map<string, string[]>();
  for (const term of vocabulary) {
    const key = soundKey(term);
    const list = bySound.get(key);
    if (list) list.push(term);
    else bySound.set(key, [term]);
  }
  return { passages, cards, docs, df, averageLength: docs.length ? total / docs.length : 1, vocabulary, known, bySound, aliases };
}

/** How rare a term is: rare words say more about which passage is meant. */
function idf(index: AnswerIndex, term: string): number {
  const n = index.docs.length;
  const df = index.df.get(term) ?? 0;
  return Math.log(1 + (n - df + 0.5) / (df + 0.5));
}

/** A word (or a name) of the question, and the terms of the notes it may stand for, each with how sure the match is. */
interface QueryTerm {
  term: string;
  /**
   * The terms it may stand for and how sure each match is. Another name of the thing asked has
   * the rarity of the name typed, so a rare other name does not count for more, and counts in
   * full for how much of the question a passage has: it is the same thing.
   */
  matches: { term: string; weight: number; rarity?: number; cover?: number }[];
  /** What the word is worth when a passage has it: its best match's weighted rarity. */
  worth: number;
  /** It says what kind of answer is wanted («کار» in «کار کلروپلاست چیه»): it counts for little. */
  asking?: boolean;
}

/** How much an asking word counts against a word of what the question is about. */
const ASKING_WEIGHT = 0.35;

/** A question: its words, and the pairs of words next to each other in it, each as the pairs of the notes it may be. */
interface Query {
  terms: QueryTerm[];
  pairs: Set<string>[];
}

/**
 * The terms of the notes a word of the question may stand for: itself, words that ask the same
 * thing, and when it is not in the notes as written, words that sound the same, that it starts
 * (a word still being typed), that start it (an ending not taken off), or one letter off.
 */
function expand(index: AnswerIndex, term: string, typing: boolean): QueryTerm['matches'] {
  const found = new Map<string, number>();
  const add = (t: string, weight: number) => {
    if (index.known.has(t)) found.set(t, Math.max(found.get(t) ?? 0, weight));
  };
  add(term, 1);
  for (const t of related(term)) add(t, 0.75);
  // The plural in «ان» is not taken off a word («جانوران»), since many words end in it («باران»):
  // the word with and without it are the same word when the notes have both.
  if (term.endsWith('ان') && term.length >= 5) add(term.slice(0, -2), 0.9);
  else if (term.length >= 3) add(`${term}ان`, 0.9);

  const exact = index.known.has(term);
  if (!exact || (typing && term.length <= 3)) {
    for (const t of index.bySound.get(soundKey(term)) ?? []) add(t, 0.9);
    // Of the words a beginning may become, the common ones are likelier.
    const completions = index.vocabulary.filter((t) => t !== term && t.startsWith(term) && term.length >= (typing ? 2 : 3));
    const most = completions.reduce((m, t) => Math.max(m, index.df.get(t) ?? 0), 1);
    for (const t of completions) add(t, (exact ? 0.5 : typing ? 0.85 : 0.7) * (0.6 + (0.4 * (index.df.get(t) ?? 0)) / most));
    if (!exact) {
      for (const t of index.vocabulary) if (t.length >= 3 && term.length - t.length <= 2 && term.startsWith(t) && t !== term) add(t, 0.7);
    }
  }
  if (found.size === 0 && term.length >= 4) {
    const max = term.length >= 7 ? 2 : 1;
    for (const t of index.vocabulary) {
      const d = editDistance(term, t, max);
      if (d <= max) add(t, d === 1 ? 0.65 : 0.45);
    }
  }
  return [...found.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([t, weight]) => ({ term: t, weight }));
}

const rarityOf = (index: AnswerIndex, m: QueryTerm['matches'][number]) => m.rarity ?? idf(index, m.term);

const worthOf = (index: AnswerIndex, matches: QueryTerm['matches']) => matches.reduce((best, m) => Math.max(best, m.weight * rarityOf(index, m)), 0);

function parse(index: AnswerIndex, question: string, kind: QuestionKind): Query {
  const list = questionTerms(question);
  // The last word is still being typed unless the question ends in a space or a mark.
  const finished = /[\s؟?!.،,]$/.test(question);
  const expanded = list.map((term, i) => expand(index, term, !finished && i === list.length - 1));

  // A name in the question («شیرهٔ هسته») is looked for as itself and as every other name of the same thing.
  const { aliases } = index;
  const hits = findNames(aliases, list.length, (i) => [list[i], ...expanded[i].filter((m) => m.weight >= 0.6).map((m) => m.term)]);
  const covered = new Set<number>();
  const query: QueryTerm[] = [];
  for (const hit of hits) {
    const sure = Math.min(
      ...Array.from({ length: hit.length }, (_, k) => {
        const i = hit.start + k;
        const stem = aliases.variants.find((v) => v.name === hit.name)?.stems[k];
        return stem === list[i] ? 1 : (expanded[i].find((m) => m.term === stem)?.weight ?? 0.6);
      }),
    );
    const names = aliases.groups[aliases.groupOf[hit.name]];
    const own = nameToken(hit.name);
    const others = names.map(nameToken).filter((t) => t !== own && index.known.has(t));
    if (!index.known.has(own) && others.length === 0) continue;
    const rarity = index.known.has(own) ? idf(index, own) : Math.max(...others.map((t) => idf(index, t)));
    const found = new Map<string, QueryTerm['matches'][number]>();
    const add = (m: QueryTerm['matches'][number]) => {
      if (index.known.has(m.term) && m.weight > (found.get(m.term)?.weight ?? 0)) found.set(m.term, m);
    };
    add({ term: own, weight: sure });
    for (const term of others) add({ term, weight: OTHER_NAME * sure, rarity, cover: sure });
    // A passage with only some words of a longer name («غشا» of «غشای سلول») still has part of it.
    for (let k = hit.start; k < hit.start + hit.length; k++) {
      for (const m of expanded[k]) add({ term: m.term, weight: m.weight * (hit.length === 1 ? 1 : PART_OF_NAME) });
    }
    const matches = [...found.values()].sort((a, b) => b.weight - a.weight);
    for (let k = hit.start; k < hit.start + hit.length; k++) covered.add(k);
    query.push({ term: nameToken(hit.name), matches, worth: worthOf(index, matches) });
  }
  const seen = new Set<string>();
  list.forEach((term, i) => {
    if (covered.has(i) || seen.has(term)) return;
    seen.add(term);
    query.push({ term, matches: expanded[i], worth: worthOf(index, expanded[i]), asking: isAskingTerm(kind, term) });
  });

  // Words next to each other in the question, as the words of the notes they may be.
  const pairs: Set<string>[] = [];
  const likely = (i: number) => [
    list[i],
    ...expanded[i]
      .filter((m) => m.weight >= 0.6)
      .slice(0, 4)
      .map((m) => m.term),
  ];
  const inName = (i: number) => hits.some((h) => h.start <= i - 1 && i < h.start + h.length);
  for (let i = 1; i < list.length; i++) {
    // Two words of one name are matched as the name, by any of its names.
    if (inName(i) || isAskingTerm(kind, list[i - 1]) || isAskingTerm(kind, list[i])) continue;
    const set = new Set<string>();
    for (const a of likely(i - 1)) for (const b of likely(i)) set.add(`${a} ${b}`);
    pairs.push(set);
  }
  return { terms: query, pairs };
}

interface Scored {
  doc: number;
  score: number;
  /** The share of the question's weight this doc has, 0 to 1. */
  coverage: number;
  /** The terms of the doc's own text that matched a word of the question. */
  matched: Set<string>;
}

/** The share of a set of terms' weight that is in the question. */
function precision(index: AnswerIndex, set: Set<string>, asked: Set<string>): number {
  let own = 0;
  let shared = 0;
  for (const t of set) {
    const w = idf(index, t);
    own += w;
    if (asked.has(t)) shared += w;
  }
  return own > 0 ? shared / own : 0;
}

/**
 * Whether a set of terms (a subject, a heading) is what the question asks about: it holds most
 * of the question's weight, and most of its own weight is in the question — «پرتو کاتدی چیست»
 * is not about «فرق پرتو مثبت با پرتو کاتدی».
 */
function isAbout(index: AnswerIndex, set: Set<string>, found: QueryTerm[], total: number, asked: Set<string>): boolean {
  if (set.size === 0) return false;
  const held = found.reduce((sum, q) => sum + (q.matches.some((m) => set.has(m.term)) ? q.worth : 0), 0);
  return held >= 0.6 * total && precision(index, set, asked) >= 0.6;
}

/**
 * How much more a passage counts when it is the kind of passage the question asks for. A line
 * that only gives another name answers «X چیست» but not what X is made of or does.
 */
function boost(kind: QuestionKind, doc: Doc, aboutSubject: boolean, aboutSection: boolean): number {
  if (doc.naming && kind !== 'definition') return 0.75 * boostFor(kind, doc, aboutSubject, aboutSection);
  return boostFor(kind, doc, aboutSubject, aboutSection);
}

function boostFor(kind: QuestionKind, doc: Doc, aboutSubject: boolean, aboutSection: boolean): number {
  switch (kind) {
    case 'number':
      return doc.numeric ? 1.2 : 1;
    // «X چیست» wants the passage that is about X: a definition, a line that opens with X or names
    // it, or the start of the section headed X.
    case 'definition':
      if (aboutSubject) return doc.definition ? 1.4 : 1.3;
      if (aboutSection) return doc.opens ? 1.35 : 1.15;
      return 1;
    case 'function':
      return doc.function ? 1.3 : 1;
    case 'composition':
      return doc.composition ? 1.3 : 1;
    case 'who':
      return doc.year ? 1.2 : 1;
    case 'other':
      return 1;
  }
}

/** How much more a passage counts when it has all the question's words that stand together, next to each other. */
const PAIR_BONUS = 0.3;

function scoreDocs(index: AnswerIndex, { terms: query, pairs }: Query, kind: QuestionKind, from: number, to: number): Scored[] {
  // A word that matches nothing in the notes still counts against every passage, but for less
  // than a real word: a spoken filler word not on the stopword list should not hide the answer.
  const found = query.filter((q) => q.matches.length > 0);
  if (found.length === 0) return [];
  const median = [...found].sort((a, b) => a.worth - b.worth)[Math.floor(found.length / 2)].worth;
  const worth = (q: QueryTerm) => (q.asking ? ASKING_WEIGHT : 1) * q.worth;
  const total = query.reduce((sum, q) => sum + (q.matches.length ? worth(q) : median * 0.35), 0);
  if (total === 0) return [];
  const asked = new Set(found.flatMap((q) => q.matches.map((m) => m.term)));

  const scores = new Map<number, { score: number; got: number; matched: Set<string> }>();
  for (const q of found) {
    // Per doc, the best of the word's matches: a word found twice over (as written and by sound) counts once.
    const best = new Map<number, { score: number; got: number; terms: string[] }>();
    for (const match of q.matches) {
      const { term, weight } = match;
      const rarity = rarityOf(index, match);
      for (let d = from; d < to; d++) {
        const doc = index.docs[d];
        const inText = doc.tf.get(term) ?? 0;
        const tf = inText + (doc.around.get(term) ?? 0);
        if (tf === 0) continue;
        const norm = tf + K1 * (1 - B + (B * doc.length) / index.averageLength);
        const score = (weight * rarity * tf * (K1 + 1)) / norm;
        // A word only in the heading around a passage says less about the passage itself.
        const got = (match.cover ?? weight) * rarity * (inText > 0 ? 1 : 0.6);
        const prev = best.get(d);
        if (!prev) best.set(d, { score, got, terms: inText > 0 ? [term] : [] });
        else {
          prev.score = Math.max(prev.score, score);
          prev.got = Math.max(prev.got, got);
          if (inText > 0) prev.terms.push(term);
        }
      }
    }
    const share = q.asking ? ASKING_WEIGHT : 1;
    for (const [d, hit] of best) {
      const entry = scores.get(d) ?? { score: 0, got: 0, matched: new Set<string>() };
      entry.score += share * hit.score;
      entry.got += share * Math.min(hit.got, q.worth);
      for (const term of hit.terms) entry.matched.add(term);
      scores.set(d, entry);
    }
  }

  const result: Scored[] = [];
  for (const [d, entry] of scores) {
    const coverage = Math.min(1, entry.got / total);
    const doc = index.docs[d];
    // Missing a word of the question costs much: «حجم سلول» is not «حجم اتم».
    const fit = 0.2 + 0.8 * coverage ** 3;
    const lift =
      kind === 'other' && !doc.naming
        ? 1
        : boost(kind, doc, isAbout(index, doc.subject, found, total, asked), isAbout(index, doc.section, found, total, asked));
    const together = pairs.length ? pairs.filter((set) => [...set].some((pair) => doc.pairs.has(pair))).length / pairs.length : 0;
    result.push({ doc: d, score: entry.score * fit * lift * (1 + PAIR_BONUS * together), coverage, matched: entry.matched });
  }
  return result.sort((a, b) => b.score - a.score);
}

/** A passage found for a question. */
export interface PassageAnswer {
  passage: Passage;
  /** The line that answers best, an index into `passage.lines`. */
  line: number;
  /** The stems of the words of the notes that matched the question: for marking them in the text. */
  matched: Set<string>;
  coverage: number;
  score: number;
}

export interface CardAnswer {
  cardId: string;
  chapterId: string;
  coverage: number;
  /** Whether the question asked is, in effect, this card's question. */
  same: boolean;
  matched: Set<string>;
}

export interface Answers {
  passages: PassageAnswer[];
  cards: CardAnswer[];
  /** The question had words worth looking for. */
  asked: boolean;
}

export const NO_ANSWERS: Answers = { passages: [], cards: [], asked: false };

/** A passage or card must have at least this share of the question's weight to be shown. */
const MIN_COVERAGE = 0.45;

const overlaps = (a: Target, b: Target) => a.block <= (b.end ?? b.block) && b.block <= (a.end ?? a.block);

/** Matched terms as the words they are written with: a name stands for every word of every way of writing it. */
function shownStems(index: AnswerIndex, matched: Set<string>): Set<string> {
  const stems = new Set<string>();
  for (const term of matched) {
    if (isNameToken(term)) for (const stem of index.aliases.stemsOf[Number(term.slice(1))] ?? []) stems.add(stem);
    else stems.add(term);
  }
  return stems;
}

/** The line of a passage that has most of the question in it; on a tie, the first. */
function bestLine(passage: Passage, stems: Set<string>, worth: Map<string, number>): number {
  let best = 0;
  let bestScore = -1;
  passage.lines.forEach((line, i) => {
    let score = 0;
    for (const t of new Set(words(lineText(line)))) if (stems.has(t)) score += worth.get(t) ?? 0.5;
    // The sentence that leads into a list is context, not the answer.
    if (i === 0 && passage.lines.length > 1 && /[:：]\s*$/.test(lineText(line))) score *= 0.5;
    if (score > bestScore + 1e-9) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

/**
 * The passages and cards that answer a question, best first: at most `limit` of each, and one
 * passage per place in a chapter (the items of one list are one place).
 */
export function findAnswers(index: AnswerIndex, question: string, limit = 6): Answers {
  const kind = questionKind(question);
  const query = parse(index, question, kind);
  if (query.terms.length === 0) return NO_ANSWERS;
  // What each word of the notes is worth when a line has it; a name's worth is shared by its words.
  const worth = new Map<string, number>();
  const asked = new Set<string>();
  for (const q of query.terms) {
    for (const m of q.matches) {
      const w = (q.asking ? ASKING_WEIGHT : 1) * m.weight * rarityOf(index, m);
      asked.add(m.term);
      const stems = isNameToken(m.term) ? (index.aliases.stemsOf[Number(m.term.slice(1))] ?? []) : [m.term];
      for (const stem of stems) worth.set(stem, Math.max(worth.get(stem) ?? 0, w / stems.length));
    }
  }

  const passages: PassageAnswer[] = [];
  for (const hit of scoreDocs(index, query, kind, 0, index.passages.length)) {
    if (passages.length >= limit) break;
    if (hit.coverage < MIN_COVERAGE) continue;
    const passage = index.passages[hit.doc];
    if (passages.some((p) => p.passage.chapterId === passage.chapterId && overlaps(p.passage.target, passage.target))) continue;
    const stems = shownStems(index, hit.matched);
    passages.push({ passage, line: bestLine(passage, stems, worth), matched: stems, coverage: hit.coverage, score: hit.score });
  }

  const cards: CardAnswer[] = [];
  for (const hit of scoreDocs(index, query, kind, index.passages.length, index.docs.length)) {
    if (cards.length >= limit) break;
    if (hit.coverage < MIN_COVERAGE) continue;
    const card = index.cards[hit.doc - index.passages.length];
    // The card asks what was asked when most of its question's weight is in the question.
    let front = 0;
    let shared = 0;
    for (const t of card.front) {
      const w = idf(index, t);
      front += w;
      if (asked.has(t)) shared += w;
    }
    cards.push({
      cardId: card.id,
      chapterId: card.chapterId,
      coverage: hit.coverage,
      same: front > 0 && shared / front >= 0.6 && hit.coverage >= 0.7,
      matched: shownStems(index, hit.matched),
    });
  }
  return { passages, cards, asked: true };
}
