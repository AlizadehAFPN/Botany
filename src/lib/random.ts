/** Small seeded PRNG (mulberry32) so exams and generated options are reproducible from a seed. */
export type Rng = () => number;

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** Returns a shuffled copy (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Picks up to `count` distinct items at random. */
export function sample<T>(items: readonly T[], count: number, rng: Rng = Math.random): T[] {
  return shuffle(items, rng).slice(0, Math.max(0, count));
}

/** Below this, a weight is raised to it: every item keeps some chance of being picked. */
const MIN_WEIGHT = 1e-3;

/**
 * Picks up to `count` distinct items at random, each with a chance in proportion to its
 * weight (Efraimidis–Spirakis), returned in random order.
 */
export function weightedSample<T>(
  items: readonly T[],
  count: number,
  weight: (item: T) => number,
  rng: Rng = Math.random,
): T[] {
  const keyed = items.map((item) => {
    const w = weight(item);
    // ln(u) / w for u in (0, 1]: the largest keys win; a heavier item tends to get a larger key.
    const u = 1 - rng();
    return { item, key: Math.log(u) / (Number.isFinite(w) ? Math.max(MIN_WEIGHT, w) : MIN_WEIGHT) };
  });
  keyed.sort((a, b) => b.key - a.key);
  return shuffle(
    keyed.slice(0, Math.max(0, count)).map((k) => k.item),
    rng,
  );
}

export function randomId(prefix = ''): string {
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 36 ** 6)
    .toString(36)
    .padStart(6, '0');
  return `${prefix}${time}${rand}`;
}
