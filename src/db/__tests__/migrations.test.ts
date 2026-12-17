import { describe, expect, it } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrations } from '../migrations';

interface Row {
  card_id: string;
  due: number;
  data: string;
  last_review: number | null;
}

/** Just enough of SQLiteDatabase for migration 2. */
function fakeDb(rows: Row[]) {
  const updates = new Map<string, number>();
  const db = {
    getAllAsync: async () => rows,
    runAsync: async (_sql: string, due: number, id: string) => {
      updates.set(id, due);
    },
  } as unknown as SQLiteDatabase;
  return { db, updates };
}

describe('migration 2: scheduled days start at 8:00', () => {
  const up = migrations.find((m) => m.version === 2)!.up;
  const reviewed = new Date(2026, 11, 11, 15, 24).getTime();

  it('moves a card due "1 day later" at 15:24 to 8:00 the next day', async () => {
    const { db, updates } = fakeDb([
      {
        card_id: 'a',
        due: reviewed + 86_400_000,
        data: JSON.stringify({ state: 2, scheduled_days: 1 }),
        last_review: reviewed,
      },
    ]);
    await up(db);
    expect(updates.get('a')).toBe(new Date(2026, 11, 12, 8, 0).getTime());
  });

  it('leaves cards still being learned alone', async () => {
    const { db, updates } = fakeDb([
      { card_id: 'b', due: reviewed + 600_000, data: JSON.stringify({ state: 1 }), last_review: reviewed },
      { card_id: 'c', due: reviewed + 600_000, data: 'not json', last_review: reviewed },
    ]);
    await up(db);
    expect(updates.size).toBe(0);
  });
});
