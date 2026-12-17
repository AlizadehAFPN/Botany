/**
 * A signal that the user just changed their progress (a review, a chapter marked read…).
 * Sync listens to it to send the change soon; the database layer does not know about sync.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function onProgressChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyProgressChanged(): void {
  for (const listener of listeners) listener();
}
