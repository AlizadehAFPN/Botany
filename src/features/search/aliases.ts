/**
 * Names that mean the same thing. Notes call one thing by several names — the scientific one,
 * its Persian translation, the English word, another book's name for it — and a question may
 * use any of them: «شیرهٔ هسته» should find what is written under «نوکلئوپلاسم».
 *
 * The equivalences come from the notes themselves, from the ways they say two names are one:
 *   «نوکلئوپلاسم (شیرهٔ هسته، Nucleoplasm)»      a name with others in brackets
 *   «دیوارهٔ نخستین همان دیوارهٔ اولیه است»        «همان»
 *   «CW = Cell Wall = دیوارهٔ سلولی»              a chain of «=»
 *   a table under a title that speaks of names   («یک سلول، دو کتاب، دو اسم»)
 * and from a short list of equivalences common in Persian textbooks. Pure.
 */
import type { Inline } from '@/catalog/types';

import { editDistance, nameVariants } from './persian';

/** Equivalent names common in Persian biology and chemistry books, used even when the notes do not say so. */
const COMMON: string[][] = [
  ['سلول', 'یاخته'],
  ['اپیدرم', 'بشره', 'روپوست'],
  ['نوکلئوپلاسم', 'شیره هسته'],
  ['هستک', 'نوکلئول'],
  ['سیتوپلاسم', 'میان یاخته'],
  ['میتوکندری', 'راکیزه'],
  ['کلروپلاست', 'سبزدیسه'],
  ['پلاست', 'دیسه'],
  ['واکوئل', 'کریچه'],
  ['ریبوزوم', 'رناتن'],
  ['کروموزوم', 'فام تن'],
  ['غشای پلاسمایی', 'پلاسمالما', 'غشای سیتوپلاسمی'],
  ['تونوپلاست', 'غشای واکوئل'],
  ['دیکتیوزوم', 'دستگاه گلژی'],
  ['تیغه میانی', 'لاملای میانی'],
  ['دیواره نخستین', 'دیواره اولیه'],
  ['دیواره پسین', 'دیواره ثانویه'],
  ['پلاسمودسم', 'پلاسمودسماتا'],
  ['آوند چوبی', 'گزیلم'],
  ['آوند آبکش', 'فلوئم'],
  ['پارانشیم', 'نرم آکنه'],
  ['کلانشیم', 'چسب آکنه'],
  ['اسکلرانشیم', 'سخت آکنه'],
  ['روزنه', 'استوما'],
  ['کوتیکول', 'پوستک'],
  ['فتوسنتز', 'نورساخت'],
  ['پرتوزایی', 'رادیواکتیویته'],
  ['جدول تناوبی', 'جدول دوره ای'],
  ['طیف سنج جرمی', 'اسپکترومتر جرمی'],
  ['کاتد', 'الکترود منفی'],
  ['آند', 'الکترود مثبت'],
];

/** Words a name has at most; a longer phrase is an explanation, not a name. */
const MAX_WORDS = 3;
/** A group this big has joined unrelated names through a loose sentence: it is dropped. */
const MAX_GROUP = 6;

const DIGIT = /[0-9۰-۹٠-٩⁰¹²³⁴-⁹₀-₉]/;
const LATIN = /^[a-z][a-z\s-]*$/i;
const PERSIAN = /[\u0600-\u06ff]/;
const MATH = /[×÷+<>Σ√^→←⇐⇒≈±−]/;
/** What comes before a name in the same sentence and is not part of it. */
const BREAK = /[:：،,;؛.·/()\[\]–—←→!?؟]|\s[-–]\s|\sو\s|\sکه\s/;
/** Where one statement ends and another starts in a line. */
const CLAUSE = /[;؛·]|\s[-–]\s/;
/** Words a text opens with when it is a remark or a clause, not a name. */
const REMARK = /^(در|از|به|با|برای|مثل|مانند|بدون|جمع|شکل|بخش|صفحه|فصل|مرجع|کتاب|نه|فقط|معمولا|معمولاً|حدود|تقریبا|تقریباً|که|و|یا)(\s|$)/;
/** Endings of verbs and participles: «رنگ‌آمیزی‌شده», «که ژله‌مانندند». */
const VERB = /(شده|شدن|کردن|می[\s\u200c]?کند|می[\s\u200c]?شود)$|[\s\u200c](است|اند|هستند)$/;
/** «(در مرجع دوم: دستگاه گلژی)»: another book's name for the same thing. */
const ELSEWHERE = /^در\s+(مرجع|کتاب|جزوه|شکل)[^:：]*[:：]\s*/;

/** The ways a name may be written, as stems; null when the text is not a name. */
function nameOf(raw: string): string[][] | null {
  const text = raw
    .replace(/[«»"“”*]/g, ' ')
    .replace(/^\s*(همان|به نام|نام دیگر)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || DIGIT.test(text) || MATH.test(text) || /[:：=]/.test(text) || REMARK.test(text) || VERB.test(text)) return null;
  if (text.split(' ').length > MAX_WORDS) return null;
  if (LATIN.test(text) && text.replace(/[\s-]/g, '').length < 3) return null;
  const variants = nameVariants(text);
  return variants.length > 0 ? variants : null;
}

/** The last stretch of a sentence before a point: what a bracket or «همان» that follows is about. */
function before(text: string): string {
  const cut = text.replace(/\([^()]*\)/g, ' ').replace(/[\s،,:：;؛]+$/, '');
  const parts = cut.split(BREAK);
  return parts[parts.length - 1] ?? '';
}

/** The first stretch of a sentence after a point, up to «است» or the end of the clause. */
function after(text: string): string {
  return text.split(BREAK)[0].split(/\s(است|هست|هستند|اند|می\s?باشد)(\s|$)/)[0];
}

/** Persian letters as the Latin consonants they are written for; vowels and weak letters left out. */
const CONSONANT: Record<string, string> = {
  ب: 'b',
  پ: 'p',
  ت: 't',
  ط: 't',
  ث: 's',
  س: 's',
  ص: 's',
  ز: 's',
  ذ: 's',
  ض: 's',
  ظ: 's',
  ژ: 's',
  ش: 's',
  ج: 'j',
  چ: 'c',
  خ: 'k',
  ک: 'k',
  ك: 'k',
  ق: 'g',
  غ: 'g',
  گ: 'g',
  د: 'd',
  ر: 'r',
  ف: 'f',
  ل: 'l',
  م: 'm',
  ن: 'n',
};

const collapse = (s: string) => s.replace(/(.)\1+/g, '$1');

function persianSkeleton(text: string): string {
  return collapse([...text].map((c) => CONSONANT[c] ?? '').join(''));
}

function latinSkeleton(text: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ch/g, 'k')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/sh/g, 's')
    .replace(/qu/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 's')
    .replace(/[aeiouywvh]/g, '');
  return collapse(s);
}

/** Whether a Persian word is the Latin one written in Persian letters: «لیگنین» and «lignin». */
export function soundsLike(persian: string, latin: string): boolean {
  const a = persianSkeleton(persian);
  const b = latinSkeleton(latin);
  if (a.length < 2 || b.length < 2 || a[0] !== b[0]) return false;
  const most = Math.floor(Math.max(a.length, b.length) / 4);
  return editDistance(a, b, most) <= most;
}

/** Two spellings of one name: «آکتینیدها» and «آکتینوئیدها», «پلاسمودسم» and «پلاسمودسماتا». */
function spelledAlike(a: string, b: string): boolean {
  const x = persianSkeleton(a);
  const y = persianSkeleton(b);
  const most = Math.floor(Math.max(x.length, y.length) / 4);
  return x.length >= 3 && y.length >= 3 && x[0] === y[0] && editDistance(x, y, most) <= most;
}

/** The bold words that end right before `index`, if any: a term the notes have marked. */
function boldBefore(text: string, bold: boolean[], index: number): string {
  let end = index;
  while (end > 0 && /\s/.test(text[end - 1])) end--;
  let start = end;
  while (start > 0 && bold[start - 1]) start--;
  return start < end ? text.slice(start, end).trim() : '';
}

/** The words just before a Latin name that it is the sound of: «… لیگنین (lignin)». */
function writtenAs(clause: string, latin: string): string {
  const words = clause.trim().split(/\s+/);
  for (let n = 1; n <= Math.min(MAX_WORDS, words.length); n++) {
    const candidate = words.slice(-n).join(' ');
    if (soundsLike(candidate, latin)) return candidate;
  }
  return '';
}

/**
 * The groups of names one line of the notes says are the same, only where it says so plainly:
 *   «**نوکلئوپلاسم** (شیرهٔ هسته، Nucleoplasm)»   a marked term with its English name, and Persian names beside it
 *   «… لیگنین (lignin) …»                        a word with the English word it is written for
 *   «دیوارهٔ اولیه (در کتاب اصلی: دیوارهٔ نخستین)»  another book's name
 *   «تونوپلاست، همان غشای واکوئلی»               «همان» right after the subject of the line
 *   «CW = Cell Wall = دیوارهٔ سلولی»              English and Persian set equal
 * A Persian word in brackets alone is most often a remark («جرم (گرم)», «تغییر ظاهری (فیزیکی)»):
 * it counts only beside an English name, after another book is named, or as a second spelling.
 */
export function namesIn(runs: Inline[]): string[][] {
  const text = runs.map((r) => r.text).join('');
  const bold: boolean[] = [];
  for (const run of runs) for (let i = 0; i < run.text.length; i++) bold.push(run.bold === true);
  const groups: string[][] = [];
  const add = (names: string[]) => {
    const real = names.map((n) => n.trim()).filter(Boolean);
    if (real.length >= 2) groups.push(real);
  };

  // Nothing but the subject before a point on the line: «X (…)», «X، همان Y».
  const opensLine = (upTo: number, subject: string) =>
    text
      .slice(0, upTo)
      .replace(/\([^()]*\)/g, ' ')
      .replace(/[\s،,:：]+$/, '')
      .trim() === subject.trim();

  for (const match of text.matchAll(/\(([^()]{1,80})\)/g)) {
    const index = match.index ?? 0;
    const clause = before(text.slice(0, index));
    const marked = boldBefore(text, bold, index);
    const items = match[1]
      .split(/[،,;؛]/)
      .map((item) => item.replace(/[«»"“”*]/g, ' ').trim())
      .filter(Boolean);
    const latin = items.filter((item) => LATIN.test(item));
    const persian = items.filter((item) => PERSIAN.test(item));

    // The subject: the marked term, or the words the English name is the sound of.
    const subject = marked || latin.map((name) => writtenAs(clause, name)).find(Boolean) || '';
    const names: string[] = [];
    if (subject) names.push(...latin);
    for (const item of persian) {
      const elsewhere = item.match(ELSEWHERE);
      if (elsewhere) {
        if (marked || opensLine(index, clause)) names.push(...item.slice(elsewhere[0].length).split(/\sیا\s/));
      } else if (subject && latin.length > 0 && persian.length === 1) names.push(item);
      else if ((marked || clause) && spelledAlike(marked || clause.trim().split(/\s+/).slice(-item.split(/\s+/).length).join(' '), item)) names.push(item);
    }
    if (names.length === 0) continue;
    const head = subject || marked || clause;
    add([head, ...names]);
  }

  // «همان» right after what the line is about; a question («آیا X همان Y است؟») says nothing.
  for (const match of /[؟?]/.test(text) ? [] : text.matchAll(/(^|\s)همان\s/g)) {
    const at = match.index ?? 0;
    if (/[;؛.]$/.test(text.slice(0, at).trim())) continue;
    const left = before(text.slice(0, at));
    const right = after(text.slice(at + match[0].length));
    if (!opensLine(at, left) || !nameOf(right)) continue;
    const lefts = left.split(/\sیا\s/);
    if (lefts.every((name) => nameOf(name))) add([...lefts, right]);
  }

  // «CW = Cell Wall = دیوارهٔ سلولی», one statement at a time; English and Persian set equal, not a formula.
  for (const clause of text.split(CLAUSE)) {
    if (!clause.includes('=') || MATH.test(clause)) continue;
    const sides = clause
      .replace(/\([^()]*\)/g, ' ')
      .split('=')
      .map((side, i, all) => (i === 0 ? before(side) : i === all.length - 1 ? after(side) : side).trim());
    if (sides.some((side) => LATIN.test(side)) && sides.some((side) => PERSIAN.test(side))) add(sides);
  }
  return groups;
}

/** Equivalent names; every name in at most one group. */
export interface Aliases {
  /** Each way of writing each name: which name, and its stems in order. */
  variants: { name: number; stems: string[] }[];
  /** Name → its group. */
  groupOf: number[];
  /** Group → its names. */
  groups: number[][];
  /** Name → every stem of every way of writing it: for marking it in shown text. */
  stemsOf: string[][];
  /** First stem → the variants that start with it, longest first. */
  byFirst: Map<string, number[]>;
}

/**
 * The groups of equivalent names in some lines of notes, with the common ones. `nameTables`
 * are rows of tables that pair names («دیکتیوزوم · دستگاه گلژی»), one cell each.
 */
export function buildAliases(lines: Inline[][], nameTables: string[][] = []): Aliases {
  const raw: string[][] = [...COMMON, ...nameTables];
  for (const line of lines) raw.push(...namesIn(line));

  // Union of groups that share a name; a name is known by its first way of writing. Two groups
  // are not joined when one would hold a name and a longer name that contains it («سلول» and
  // «اسکلت سلولی»): that is a loose sentence, not the same thing.
  const parent = new Map<string, string>();
  const members = new Map<string, string[]>();
  const find = (k: string): string => {
    let root = k;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(k, root);
    return root;
  };
  const variantsByKey = new Map<string, string[][]>();
  const contains = (a: string, b: string) => a !== b && ` ${a} `.includes(` ${b} `);
  const clash = (x: string[], y: string[]) => x.some((a) => y.some((b) => contains(a, b) || contains(b, a)));
  for (const group of raw) {
    let first: string | undefined;
    for (const name of group) {
      const variants = nameOf(name);
      if (!variants) continue;
      const key = variants[0].join(' ');
      if (!parent.has(key)) {
        parent.set(key, key);
        members.set(key, [key]);
        variantsByKey.set(key, variants);
      }
      if (first === undefined) {
        first = key;
        continue;
      }
      const a = find(first);
      const b = find(key);
      if (a === b) continue;
      const x = members.get(a)!;
      const y = members.get(b)!;
      if (clash(x, y) || x.length + y.length > MAX_GROUP) continue;
      parent.set(b, a);
      members.set(a, [...x, ...y]);
      members.delete(b);
    }
  }
  const byRoot = new Map<string, string[]>();
  for (const [root, keys] of members) byRoot.set(root, keys);

  const aliases: Aliases = { variants: [], groupOf: [], groups: [], stemsOf: [], byFirst: new Map() };
  for (const keys of byRoot.values()) {
    if (keys.length < 2) continue;
    const group = aliases.groups.length;
    const names: number[] = [];
    for (const key of keys) {
      const name = aliases.groupOf.length;
      const variants = variantsByKey.get(key)!;
      aliases.groupOf.push(group);
      aliases.stemsOf.push([...new Set(variants.flat())]);
      for (const stems of variants) aliases.variants.push({ name, stems });
      names.push(name);
    }
    aliases.groups.push(names);
  }
  aliases.variants.forEach(({ stems }, id) => {
    const list = aliases.byFirst.get(stems[0]) ?? [];
    list.push(id);
    aliases.byFirst.set(stems[0], list);
  });
  for (const list of aliases.byFirst.values()) list.sort((a, b) => aliases.variants[b].stems.length - aliases.variants[a].stems.length);
  return aliases;
}

/** A name found in a run of stems: where it starts, how many stems it takes, which name it is. */
export interface NameHit {
  start: number;
  length: number;
  name: number;
}

/**
 * The names in a run of stems, longest first and not overlapping. `forms(i)` is every stem the
 * word at `i` may stand for (a question's misspelt word stands for several).
 */
export function findNames(aliases: Aliases, count: number, forms: (i: number) => Iterable<string>): NameHit[] {
  const hits: NameHit[] = [];
  const sets: Set<string>[] = [];
  const at = (i: number) => (sets[i] ??= new Set(forms(i)));
  for (let i = 0; i < count; i++) {
    let found: NameHit | undefined;
    for (const first of at(i)) {
      for (const id of aliases.byFirst.get(first) ?? []) {
        const { name, stems } = aliases.variants[id];
        if (i + stems.length > count || (found && found.length >= stems.length)) continue;
        if (stems.every((stem, k) => at(i + k).has(stem))) found = { start: i, length: stems.length, name };
      }
    }
    if (found) {
      hits.push(found);
      i += found.length - 1;
    }
  }
  return hits;
}

/** The token that stands in an index for a name, however it is written. */
export const nameToken = (name: number) => `~${name}`;

export const isNameToken = (term: string) => term.startsWith('~');
