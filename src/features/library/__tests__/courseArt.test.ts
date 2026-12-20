import { describe, expect, it } from '@jest/globals';

import { seedCatalog } from '@/features/content/seed';
import { luminance } from '@/ui/color';

import { COURSE_COLORS, courseArt, courseGlyph } from '../courseArt';

/** The courses bundled with the app. */
const catalog = seedCatalog();

const course = (title: string, id = 'c', kind: 'course' | 'book' = 'course') => ({ id, title, kind });

describe('courseGlyph', () => {
  it('reads the subject from the title', () => {
    expect(courseGlyph(course('شیمی'))).toBe('flask');
    expect(courseGlyph(course('آناتومی و فیزیولوژی گیاهی'))).toBe('sprout');
    expect(courseGlyph(course('خاک‌شناسی عمومی'))).toBe('layers-triple');
    expect(courseGlyph(course('ماشین‌های کشاورزی'))).toBe('tractor');
    expect(courseGlyph(course('آمار و احتمالات'))).toBe('chart-bell-curve');
    expect(courseGlyph(course('حشره‌شناسی'))).toBe('ladybug');
  });

  it('prefers the specific subject over the general one', () => {
    expect(courseGlyph(course('بیوشیمی'))).toBe('molecule');
    expect(courseGlyph(course('فیزیک عمومی'))).toBe('atom');
    expect(courseGlyph(course('فیزیولوژی دام'))).toBe('cow');
  });

  it('writes Arabic letters and half-spaces the Persian way before matching', () => {
    expect(courseGlyph(course('شيمي آلي'))).toBe('flask');
    expect(courseGlyph(course('خاک‌شناسی'))).toBe('layers-triple');
  });

  it('falls back to the id, then to the kind of course', () => {
    expect(courseGlyph(course('درس اول', 'soil-science'))).toBe('layers-triple');
    expect(courseGlyph(course('درس اول'))).toBe('sprout');
    expect(courseGlyph(course('کتاب اول', 'c', 'book'))).toBe('book-open-page-variant');
  });
});

describe('courseArt', () => {
  it('keeps the color written in the content', () => {
    expect(courseArt({ ...course('شیمی'), color: '#2F6690' }).color).toBe('#2F6690');
  });

  it('picks a palette color when the course has none, always the same one', () => {
    const a = courseArt(course('درس', 'some-course'));
    expect(COURSE_COLORS).toContain(a.color);
    expect(courseArt(course('نام دیگر', 'some-course'))).toEqual({ ...a, glyph: a.glyph });
  });

  it('keeps a pale course color readable as a cover and as ink', () => {
    const art = courseArt({ ...course('درس'), color: '#F4E38A' });
    expect(luminance(art.light)).toBeLessThan(0.35);
    expect(luminance(art.onLight)).toBeLessThan(0.3);
    expect(luminance(courseArt({ ...course('درس'), color: '#12283A' }).onDark)).toBeGreaterThan(0.2);
  });

  it('gives every bundled course a face', () => {
    for (const c of catalog.courses) {
      const art = courseArt(c);
      expect(art.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(art.deep).toMatch(/^#[0-9a-f]{6}$/i);
      expect(art.glyph).toBeTruthy();
    }
  });
});
