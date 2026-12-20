import { describe, expect, it } from '@jest/globals';

import { Catalog } from '@/catalog/catalog';
import type { CourseSnapshot } from '@/catalog/snapshot';
import { seedSnapshot } from '@/features/content/seed';

const course = seedSnapshot('plant-anatomy-physiology') as CourseSnapshot;
const [asset, picture] = Object.entries(course.images)[0];

describe('images in the catalog', () => {
  it('shows a picture that is on the phone, and nothing for one that is not', () => {
    const onPhone = new Catalog([course], (image) => (image.sha256 === picture.sha256 ? { uri: 'file:///x.png' } : undefined));
    expect(onPhone.image(asset)).toEqual({ uri: 'file:///x.png' });
    expect(new Catalog([course]).image(asset)).toBeUndefined();
  });

  it('is a new catalog once a missing picture arrives, with the same content version', () => {
    const without = new Catalog([course], () => undefined);
    const with_ = new Catalog([course], () => ({ uri: 'file:///x.png' }));
    expect(without.key).not.toBe(with_.key);
    expect(without.contentHash).toBe(with_.contentHash);
  });
});
