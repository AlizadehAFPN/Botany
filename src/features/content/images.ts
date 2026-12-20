/**
 * Images of downloaded courses: files in the app's documents folder, named by the SHA-256
 * of their bytes, so two courses (or two versions of one) share a file. Images bundled with
 * the app are never downloaded.
 */
import { Directory, File, Paths } from 'expo-file-system';

import type { ImageResolver, ImageSource } from '@/catalog/catalog';
import type { SnapshotImage } from '@/catalog/snapshot';
import { SyncError } from '@/features/sync/api';

import { seedImage } from './seed';
import type { ImageStore } from './sync';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

function directory(): Directory {
  return new Directory(Paths.document, 'content', 'images');
}

/** File name of an image: its fingerprint, with an extension image decoders recognize. */
export function imageFileName(image: SnapshotImage): string {
  return `${image.sha256}.${EXTENSIONS[image.type] ?? 'img'}`;
}

/** The image files sync has downloaded, by name. */
function downloaded(): Set<string> {
  const dir = directory();
  if (!dir.exists) return new Set();
  return new Set(dir.list().flatMap((entry) => (entry instanceof File ? [entry.name] : [])));
}

/** Finds images for a catalog: bundled ones first, then those downloaded (as listed once, now). */
export function imageResolver(): ImageResolver {
  const files = downloaded();
  const base = directory().uri.replace(/\/?$/, '/');
  return (image): ImageSource | undefined => {
    const bundled = seedImage(image.sha256);
    if (bundled !== undefined) return bundled;
    const name = imageFileName(image);
    return files.has(name) ? { uri: base + name } : undefined;
  };
}

export const deviceImages: ImageStore = {
  has: (image) => seedImage(image.sha256) !== undefined || new File(directory(), imageFileName(image)).exists,

  async download(image, { url, headers }) {
    const dir = directory();
    dir.create({ intermediates: true, idempotent: true });
    const partName = `${imageFileName(image)}.part`;
    const part = new File(dir, partName);
    if (part.exists) part.delete();
    try {
      try {
        await File.downloadFileAsync(url, part, { headers, idempotent: true });
      } catch (e) {
        // Rejected with "response has status N" when the server answered, otherwise a network error.
        const answered = e instanceof Error && /status \d+/.test(e.message);
        throw new SyncError(answered ? 'server' : 'offline', `Could not download an image (${answered ? e.message : 'network'})`);
      }
      if (part.size !== image.bytes || (await part.digest('SHA-256')).toLowerCase() !== image.sha256) {
        throw new SyncError('server', `Image ${image.sha256.slice(0, 12)} arrived damaged`);
      }
      const target = new File(dir, imageFileName(image));
      if (target.exists) target.delete();
      // After this, `part` points at the target: the move updates the object's uri.
      part.moveSync(target);
    } finally {
      // A fresh handle on the .part path, so only a leftover download is removed, never the image.
      const leftover = new File(dir, partName);
      if (leftover.exists) leftover.delete();
    }
  },

  prune(keep) {
    const dir = directory();
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (!(entry instanceof File)) continue;
      const sha = entry.name.split('.')[0];
      if (!keep.has(sha) || entry.name.endsWith('.part')) entry.delete();
    }
  },
};
