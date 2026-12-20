/**
 * Words of Persian text as the answer finder compares them. Pure and offline.
 *
 * A word is folded (see `fold`), cut at half-spaces, and brought to a stem, so «هسته‌ای»,
 * «هستهٔ» and «هسته‌ها» are all «هسته» and «غشای» and «غشاء» are «غشا». Question words,
 * filler and everyday spoken forms («داره»، «چیه»، «میشه») carry no meaning for finding a
 * passage and are dropped.
 */
import { fold } from './search';

/** Half-space and the other joiners: a word boundary for tokens, though `fold` alone would join the parts. */
const JOINERS = /[\u200b-\u200d\u2060]/g;
/** Stands for a half-space while text is folded. */
const HALF = '\u241e';

/** Words that only shape a question or a sentence, in folded form. */
const STOPWORDS = new Set(
  [
    // Particles, prepositions, conjunctions.
    'و',
    'یا',
    'از',
    'به',
    'با',
    'بی',
    'در',
    'را',
    'رو',
    'که',
    'تا',
    'بر',
    'برای',
    'واسه',
    'هم',
    'نیز',
    'اگر',
    'اگه',
    'پس',
    'ولی',
    'اما',
    'چون',
    'چونکه',
    'زیرا',
    'یعنی',
    'مثلا',
    'مثل',
    'همان',
    'همین',
    'همون',
    'همینطور',
    'هر',
    'همه',
    'خیلی',
    'فقط',
    'دیگر',
    'دیگه',
    'دربارهی',
    'درباره',
    'مورد',
    'خاطر',
    'بخاطر',
    'توسط',
    'ای',
    'ی',
    'ها',
    'های',
    'هایی',
    'تر',
    'ترین',
    'می',
    'نمی',
    'بیشتر',
    'کمتر',
    // Pronouns and pointers.
    'این',
    'ان',
    'اون',
    'اینها',
    'انها',
    'اونها',
    'اونا',
    'اینا',
    'من',
    'تو',
    'او',
    'ما',
    'شما',
    'ایشان',
    'خود',
    'خودش',
    'اینجا',
    'انجا',
    'اونجا',
    'چیزی',
    'کسی',
    'یک',
    'یکی',
    'یه',
    'بعضی',
    // Question words.
    'چه',
    'چی',
    'چیه',
    'چیست',
    'چیستند',
    'چیا',
    'چرا',
    'چطور',
    'چطوری',
    'چجوری',
    'چگونه',
    'کجا',
    'کجاست',
    'کدام',
    'کدامند',
    'کدوم',
    'کدومه',
    'کدوما',
    'کی',
    'کیه',
    'کیست',
    'چند',
    'چندتا',
    'چندمین',
    'چقدر',
    'ایا',
    'اصلا',
    // Being, having, becoming, doing: formal and spoken.
    'است',
    'هست',
    'هستند',
    'هستن',
    'نیست',
    'نیستند',
    'بود',
    'بودند',
    'باشد',
    'باشه',
    'اند',
    'ام',
    'اید',
    'ایم',
    'شد',
    'شده',
    'شود',
    'شوند',
    'میشود',
    'میشوند',
    'میشه',
    'میشن',
    'بشه',
    'شدن',
    'شدند',
    'کرد',
    'کرده',
    'کند',
    'کنند',
    'میکند',
    'میکنند',
    'میکنه',
    'میکنن',
    'کنه',
    'کردن',
    'کنید',
    'کن',
    'دارد',
    'دارند',
    'داره',
    'دارن',
    'داشت',
    'داشته',
    'داریم',
    'دارم',
    'میده',
    'میدن',
    'دهد',
    'دهند',
    'میدهد',
    'گفته',
    'میگن',
    'میگویند',
    'گویند',
    'نام',
    'اسمش',
    'بگو',
    'بگید',
    'بده',
    'توضیح',
    'بدهید',
    'لطفا',
    'منظور',
    'انجام',
    'اومده',
    'امده',
    'میاد',
    'بستگی',
    'تشکیل',
    // English filler, for questions typed in English.
    'the',
    'a',
    'an',
    'of',
    'is',
    'are',
    'what',
    'which',
    'how',
    'many',
    'and',
    'or',
    'in',
    'to',
  ].flatMap((word) => {
    const folded = fold(word);
    // A stopword's stem is one too («بیشتر» → «بیش»), since passages are compared by stems.
    return [folded, stem(folded)];
  }),
);

/** Spoken forms whose written form is a word worth finding. */
const SPOKEN: Record<string, string> = { کوچیک: 'کوچک', کوچیکتر: 'کوچک', بزرگتره: 'بزرگ', اتما: 'اتم', سلولا: 'سلول' };

/**
 * A word brought to its stem: plural and comparative endings, the joining «ی» and the adjective
 * «ای» come off. Conservative: a stem keeps at least three letters (two for «ها»), and endings
 * that also end common roots (the «ان» of «یونان») are left alone.
 */
export function stem(word: string): string {
  let w = word.replace(/ء/g, '');
  if (w.length <= 2 || /[a-z0-9]/.test(w)) return w;
  for (const ending of ['هایی', 'های', 'ها']) {
    if (w.endsWith(ending) && w.length - ending.length >= 2) {
      w = w.slice(0, -ending.length);
      break;
    }
  }
  for (const ending of ['ترین', 'تر']) {
    if (w.endsWith(ending) && w.length - ending.length >= 3) {
      w = w.slice(0, -ending.length);
      break;
    }
  }
  if (w.endsWith('ات') && w.length - 2 >= 3) w = w.slice(0, -2);
  // «غشایی» → «غشا», «سلولی» → «سلول», «غشای» → «غشا». (The joined adjective «هستهای» already lost «های» above.)
  if (w.endsWith('ایی') && w.length - 2 >= 2) w = w.slice(0, -2);
  else if (w.endsWith('ی') && w.length - 1 >= 3) w = w.slice(0, -1);
  return w;
}

/**
 * Letters that sound alike in Persian are one letter here, so a word misspelt by ear
 * («ضخامت» typed as «زخامت», «طول» as «تول») still finds itself.
 */
export function soundKey(term: string): string {
  return term.replace(/[ذضظ]/g, 'ز').replace(/[صث]/g, 'س').replace(/ط/g, 'ت').replace(/ح/g, 'ه').replace(/غ/g, 'ق').replace(/ع/g, 'ا');
}

const WORD = /[\p{L}\p{N}]+/gu;

/** Text ready to be cut into words: «٪» is the word «درصد». Half-spaces stay, to be handled by `split`. */
function prepare(text: string): string {
  // `fold` drops half-spaces, so they cross it as a mark it keeps.
  return fold(text.replace(JOINERS, HALF).replace(/[٪%]/g, ' درصد ')).replace(new RegExp(HALF, 'g'), '\u200c').replace(/\s+/g, ' ');
}

const stemOf = (word: string) => stem(SPOKEN[word] ?? word);

/**
 * The words of prepared text. A word written with a half-space is its parts and also the whole:
 * «هسته‌ای» is «هسته» (and «ای»), «آب‌دوست» is «آب», «دوست» and «آبدوست», so it is found
 * however it is typed.
 */
function split(prepared: string): string[] {
  const out: string[] = [];
  for (const chunk of prepared.split(/[^\p{L}\p{N}\u200c]+/u)) {
    if (!chunk) continue;
    const parts = chunk.split('\u200c').filter(Boolean);
    out.push(...parts);
    if (parts.length > 1) out.push(parts.join(''));
  }
  return out;
}

/** The stems of every word of a text, stopwords included. */
export function words(text: string): string[] {
  return split(prepare(text)).map(stemOf);
}

/**
 * The ways a name may be written, as stems: its half-spaced words as parts, and as wholes
 * («میان‌تهی» typed «میان تهی» or «میانتهی»). Stopwords left out.
 */
export function nameVariants(text: string): string[][] {
  const parts: string[] = [];
  const wholes: string[] = [];
  for (const chunk of prepare(text).split(/[^\p{L}\p{N}\u200c]+/u)) {
    const pieces = chunk.split('\u200c').filter(Boolean);
    if (pieces.length === 0) continue;
    parts.push(...pieces.map(stemOf));
    wholes.push(stemOf(pieces.join('')));
  }
  const variants = [parts, wholes].map((list) => list.filter((t) => !isStopword(t))).filter((list) => list.length > 0);
  return variants.length === 2 && variants[0].join(' ') === variants[1].join(' ') ? [variants[0]] : variants;
}

/** The stems of a text that carry meaning, in order, with repeats. */
export function terms(text: string): string[] {
  return words(text).filter((t) => !isStopword(t));
}

export function isStopword(term: string): boolean {
  return term.length < 2 ? !/\d/.test(term) : STOPWORDS.has(term);
}

/**
 * Phrases that only say what kind of answer is wanted — what something does, what it is made
 * of — and name nothing to look for: «هستک چه کاری انجام می‌دهد» looks for «هستک».
 */
const ASKING = [
  // «از چه ساخته شده»: how a composition question is asked, not what it is about; «کجا ساخته می‌شود» is about making.
  /از\s*(چه|چی)\s*(چیز(ی|هایی)?\s*)?ساخته\s*(شده|میشه|می\u200cشه|می\s?شود|میشود)/g,
  /چه\s*کار(ی|ها)?/g,
  /کار(ش|شان|شون)(\s|$)/g,
  /از\s*چه\s*چیز(ی|هایی)?/g,
  /از\s*چی/g,
];

/** The words of a question worth looking for. */
export function questionTerms(question: string): string[] {
  let text = prepare(question);
  for (const phrase of ASKING) text = text.replace(phrase, ' ');
  return split(text)
    .map(stemOf)
    .filter((t) => !isStopword(t));
}

/**
 * The stems of one word as written in a passage — its parts and its whole when it has a
 * half-space — for marking the words of a question where they appear. Stopwords left out.
 */
export function termsOfWord(word: string): string[] {
  return split(prepare(word))
    .map(stemOf)
    .filter((t) => !isStopword(t));
}

/** A piece of shown text, and whether it is a word the question matched. */
export interface MarkedPiece {
  text: string;
  mark: boolean;
}

/**
 * A text cut into the words a question matched and the rest, for marking them where the text is
 * shown. The space between two marked words is marked with them, so a name reads as one mark.
 */
export function markWords(text: string, matched: ReadonlySet<string>): MarkedPiece[] {
  const pieces: MarkedPiece[] = [];
  for (const piece of text.split(/([\p{L}\p{M}\p{N}\u200c]+)/u)) {
    if (!piece) continue;
    const mark = /[\p{L}\p{N}]/u.test(piece) && termsOfWord(piece).some((t) => matched.has(t));
    pieces.push({ text: piece, mark });
  }
  const joined: MarkedPiece[] = [];
  pieces.forEach((piece, i) => {
    const between = !piece.mark && /^\s+$/.test(piece.text) && pieces[i - 1]?.mark && pieces[i + 1]?.mark;
    const mark = piece.mark || Boolean(between);
    const last = joined[joined.length - 1];
    if (last && last.mark === mark) last.text += piece.text;
    else joined.push({ text: piece.text, mark });
  });
  return joined;
}

/**
 * Words that ask for the same thing, so a question in other words than the notes still finds
 * them: «فرق» finds «تفاوت», «وظیفه» finds «نقش». Only words of asking, never subject words.
 */
const RELATED = [
  ['فرق', 'تفاوت', 'مقایسه'],
  ['وظیفه', 'نقش', 'کار'],
  ['ترکیب', 'جنس', 'اجزا', 'سازنده'],
  ['کشف', 'کاشف'],
  ['اندازه', 'قطر', 'ضخامت', 'طول'],
  ['شکل', 'تصویر'],
  ['سال', 'تاریخ'],
].map((group) => group.map((word) => stem(fold(word))));

/** The words that ask for the same thing as a term, the term itself left out. */
export function related(term: string): string[] {
  return RELATED.filter((group) => group.includes(term)).flatMap((group) => group.filter((t) => t !== term));
}

/** What a question asks for, when its words say so; a passage of that kind is preferred a little. */
export type QuestionKind = 'number' | 'definition' | 'function' | 'composition' | 'who' | 'other';

const WHO_CUES = ['چه کسی', 'کی کشف', 'کاشف', 'کیست', 'کی بود', 'کی ساخت', 'کی گفت'];
const NUMBER_CUES = ['چند', 'چندتا', 'چقدر', 'تعداد', 'اندازه', 'قطر', 'ضخامت', 'طول', 'چه سالی', 'چه مقدار', 'سال', 'درصد'];
const FUNCTION_CUES = ['چه کاری', 'چه کار', 'وظیفه', 'نقش', 'کارش', 'کار'];
const COMPOSITION_CUES = ['تشکیل', 'ساخته شده', 'از چی', 'از چه', 'جنس', 'اجزا', 'اجزای', 'ترکیب', 'سازنده'];
const DEFINITION_CUES = ['چیست', 'چیه', 'یعنی چه', 'یعنی چی', 'تعریف', 'منظور از', 'به چه چیزی', 'چه چیزی'];

/**
 * Words that say what kind of answer is wanted rather than what it is about: «کار» in «کار
 * کلروپلاست چیه», «جنس» in «جنس دیواره». A passage that states a function or a composition is
 * preferred for that kind anyway (statesFunction, statesComposition).
 */
const ASKING_TERMS: Partial<Record<QuestionKind, Set<string>>> = {
  function: new Set(['کار', 'وظیفه', 'نقش']),
  composition: new Set(['جنس', 'ترکیب', 'اجزا', 'سازنده']),
};

export function isAskingTerm(kind: QuestionKind, term: string): boolean {
  return ASKING_TERMS[kind]?.has(term) ?? false;
}

export function questionKind(question: string): QuestionKind {
  const text = ` ${prepare(question)
    .replace(/[؟?!.،,]/g, ' ')
    .replace(/\s+/g, ' ')} `;
  const has = (cues: string[]) => cues.some((cue) => text.includes(` ${fold(cue)} `));
  if (has(WHO_CUES)) return 'who';
  if (has(NUMBER_CUES)) return 'number';
  if (has(FUNCTION_CUES)) return 'function';
  if (has(COMPOSITION_CUES)) return 'composition';
  if (has(DEFINITION_CUES)) return 'definition';
  return 'other';
}

const NUMBER_WORDS = new Set(['دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'ده', 'صد', 'هزار', 'میلیون', 'نیم', 'دوم', 'سوم', 'چهارم'].map(fold));

/** Whether a text states what something does, or where something happens. */
export function statesFunction(foldedText: string): boolean {
  return /وظیفه|نقش|محل|کار/.test(foldedText);
}

/** Whether a text says what something is made of. */
export function statesComposition(foldedText: string): boolean {
  return /ترکیب|جنس|اجزا|تشکیل|ساخته|سازنده/.test(foldedText);
}

/** Whether a text gives a year, as an account of who found something does. */
export function hasYear(foldedText: string): boolean {
  return /(^|\D)(1[5-9]\d\d|20[0-2]\d)(\D|$)/.test(foldedText);
}

/** Whether a text states a number: digits, or a number written out. */
export function hasNumber(foldedText: string): boolean {
  if (/\d/.test(foldedText)) return true;
  return (foldedText.match(WORD) ?? []).some((w) => NUMBER_WORDS.has(w));
}

/** Edit distance, stopping early once it passes `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur.push(value);
      if (value < best) best = value;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
