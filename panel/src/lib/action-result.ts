/** What every Server Action answers: its value, or a message to show. */
export type ActionResult<T = null> = { ok: true; value: T } | { ok: false; error: string };
