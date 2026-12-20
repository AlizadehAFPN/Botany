/**
 * The courses bundled with the app (src/catalog/generated, made by `yarn content`): what a
 * phone studies before its first sync, and the images it never has to download.
 */
import { Catalog } from '@/catalog/catalog';
import { seedCourses, seedImages } from '@/catalog/generated/seed';
import type { CourseSnapshot } from '@/catalog/snapshot';

const byId = new Map(seedCourses.map((s) => [s.courseId, s]));

export function seedSnapshot(courseId: string): CourseSnapshot | undefined {
  return byId.get(courseId);
}

/** Ids of the bundled courses, in library order. */
export const seedCourseIds: readonly string[] = seedCourses.map((s) => s.courseId);

/** A bundled image file, by the SHA-256 of its bytes. */
export function seedImage(sha256: string): number | undefined {
  return seedImages[sha256];
}

/** Every bundled course as one catalog (for tests). */
export function seedCatalog(): Catalog {
  return new Catalog(seedCourses, (image) => seedImage(image.sha256));
}
