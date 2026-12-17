/**
 * Runs database transactions one after another.
 *
 * expo-sqlite shares one connection, and `withTransactionAsync` fails if another
 * transaction is already open on it. Background sync writes while the user studies,
 * so every transaction goes through this lock.
 */
let tail: Promise<unknown> = Promise.resolve();

export function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.catch(() => undefined);
  return run;
}
