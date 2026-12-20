/**
 * Asset keys are slash-separated paths relative to the content root, e.g.
 * `courses/01-plant-anatomy-physiology/01-plant-cell/images/fig-2-1-wood.jpg`.
 * These helpers work on them without Node's `path`, so the same code runs in Node,
 * in a browser (the admin panel) and in a Cloudflare Worker.
 */

/**
 * Joins `relative` onto the directory `base`, resolving `.` and `..`.
 * Returns null when the result would leave the content root, or when `relative` is absolute.
 */
export function joinKey(base: string, relative: string): string | null {
  if (relative.startsWith('/')) return null;
  const out: string[] = [];
  for (const part of `${base}/${relative}`.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.length > 0 ? out.join('/') : null;
}

/** `a/b/c.jpg` → `a/b` */
export function dirnameKey(key: string): string {
  const at = key.lastIndexOf('/');
  return at < 0 ? '' : key.slice(0, at);
}

/** `a/b/c.jpg` → `c.jpg` */
export function basenameKey(key: string): string {
  return key.slice(key.lastIndexOf('/') + 1);
}

/** `a/b/c.JPG` → `.jpg` (lower case), or '' when there is none. */
export function extnameKey(key: string): string {
  const name = basenameKey(key);
  const at = name.lastIndexOf('.');
  return at <= 0 ? '' : name.slice(at).toLowerCase();
}
