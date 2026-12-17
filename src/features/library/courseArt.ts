/**
 * The face of a course: its color, a pictorial glyph and a field pattern.
 *
 * Content only gives a course a title and (optionally) a color, so the rest is
 * worked out here: the glyph from words in the title (a flask for chemistry, a
 * sprout for botany, a tractor for machinery…), the pattern from the course id.
 * The same course therefore always looks the same, and a new course gets a
 * fitting face without anyone choosing one.
 */
import type { Course } from '@/catalog/types';
import { isHexColor, luminance, mix } from '@/ui/color';
import { FIELD_PATTERNS, type FieldPatternKind } from '@/ui/components/FieldPattern';
import type { GlyphName } from '@/ui/components/Icon';

export interface CourseArt {
  /** The course color (from content, or picked from the palette). */
  color: string;
  /** A darker shade of it, for the far end of the cover's gradient. */
  deep: string;
  /** A lighter shade, for the near end. */
  light: string;
  /** The color as ink on the light page (a pale course color is darkened until it reads). */
  onLight: string;
  /** The color as ink on the dark page (a deep course color is lightened until it reads). */
  onDark: string;
  glyph: GlyphName;
  pattern: FieldPatternKind;
  /** Varies the pattern's angle and corner. */
  seed: number;
}

/** Used when a course has no color of its own: field, olive, wheat, clay, water, plum, slate. */
export const COURSE_COLORS = ['#3F7A4A', '#6B7A2E', '#B07E1E', '#A8553A', '#2F6F8A', '#7A4E86', '#4B6470'] as const;

/**
 * Words in a course title (Persian or English) and the glyph they call for.
 * First match wins, so the specific comes before the general (بیوشیمی before شیمی).
 */
const SUBJECTS: readonly (readonly [RegExp, GlyphName])[] = [
  [/بیوشیمی|biochem/, 'molecule'],
  [/شیمی|chem/, 'flask'],
  [/ژنتیک|اصلاح نبات|بیوتکنولوژی|زیست فناوری|genetic|breeding|biotech/, 'dna'],
  [/میکروب|باکتری|microb/, 'bacteria'],
  [/ویروس|virus/, 'virus'],
  [/قارچ|بیماری|پاتولوژی|patholog|disease|mushroom/, 'mushroom'],
  [/حشره|آفات|آفت|entomo|pest|insect/, 'ladybug'],
  [/زنبور|bee/, 'bee'],
  [/علف|مرتع|چمن|علوفه|weed|range|forage|grass/, 'grass'],
  [/خاک|soil/, 'layers-triple'],
  [/آبیاری|زهکشی|irrigat/, 'sprinkler-variant'],
  [/هیدرو|آب |آب$|منابع آب|water|hydro/, 'water'],
  [/هوا|اقلیم|climat|meteor|weather/, 'weather-partly-cloudy'],
  [/اکولوژی|بوم|محیط زیست|ecolog|environment/, 'earth'],
  [/گلخانه|greenhouse/, 'greenhouse'],
  [/بذر|seed/, 'seed'],
  [/غلات|زراعت|گیاهان زراعی|agronom|crop|cereal/, 'barley'],
  [/سبزی|vegetable/, 'carrot'],
  [/میوه|باغبانی|باغ|pomolog|hortic|fruit/, 'fruit-cherries'],
  [/گل |گل$|گلکاری|زینتی|flower|ornament/, 'flower-tulip'],
  [/جنگل|درخت|forest|tree/, 'pine-tree'],
  [/دارویی|medicinal|herb/, 'spa'],
  [/یاخته|سلول|بافت|میکروسکوپ|cell|histolog/, 'microscope'],
  [/گیاه|بوتانی|نبات|رستنی|plant|botan/, 'sprout'],
  [/ماشین|مکانیزاسیون|تراکتور|machin|mechaniz|tractor/, 'tractor'],
  [/طیور|مرغ|poultry/, 'egg'],
  [/شیلات|ماهی|آبزی|fish|aquacult/, 'fish'],
  [/دام|animal|livestock/, 'cow'],
  [/صنایع غذایی|تغذیه|غذا|food|nutrition/, 'food-apple'],
  [/آمار|طرح آزمایش|احتمال|statistic|biometr/, 'chart-bell-curve'],
  [/ریاضی|حسابان|معادلات|math|calculus/, 'function-variant'],
  [/فیزیک|physic/, 'atom'],
  [/زیست|فیزیولوژی|آناتومی|biolog|physiolog|anatom/, 'leaf'],
  [/نقشه|سنجش از دور|مساحی|gis|survey|map/, 'map'],
  [/اقتصاد|بازار|حسابداری|مدیریت|econom|market|manag/, 'chart-line'],
  [/ترویج|آموزش|extension|educat/, 'human-male-board'],
  [/رایانه|کامپیوتر|برنامه نویسی|computer|program/, 'laptop'],
  [/زبان|انگلیسی|english|language/, 'translate'],
  [/ادبیات|فارسی|نگارش|literature|writing/, 'script-text'],
  [/تربیت بدنی|ورزش|sport|physical ed/, 'run'],
];

/** Lower case, Arabic ي/ك as Persian ی/ک, and the zero-width non-joiner as a space. */
function normalize(text: string): string {
  return text.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ');
}

/** A small stable hash of a string (FNV-1a). */
export function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function courseGlyph(course: Pick<Course, 'id' | 'title' | 'kind'>): GlyphName {
  const text = normalize(`${course.title} ${course.id.replace(/[-_]/g, ' ')}`);
  for (const [words, glyph] of SUBJECTS) if (words.test(text)) return glyph;
  return course.kind === 'book' ? 'book-open-page-variant' : 'sprout';
}

export function courseArt(course: Pick<Course, 'id' | 'title' | 'kind' | 'color'>): CourseArt {
  const hash = hashOf(course.id);
  const color = isHexColor(course.color) ? course.color : COURSE_COLORS[hash % COURSE_COLORS.length];
  // White text sits on the cover, so a pale course color is deepened first.
  const base = luminance(color) > 0.32 ? mix(color, '#0B1A10', 0.42) : color;
  return {
    color,
    deep: mix(base, '#07140C', 0.52),
    light: mix(base, '#FFF6D8', 0.14),
    onLight: luminance(color) > 0.3 ? mix(color, '#0B1A10', 0.42) : color,
    onDark: luminance(color) < 0.32 ? mix(color, '#FFFFFF', 0.5) : color,
    glyph: courseGlyph(course),
    pattern: FIELD_PATTERNS[hash % FIELD_PATTERNS.length],
    seed: hash % 7,
  };
}
