/**
 * Conversations about the notes. Each page of the notes has its own (a chapter, with the cards
 * reviewed from it; a course; everything at once), kept in memory while the app runs: nothing
 * about them is stored on the phone or on the server.
 */
import { create } from 'zustand';

import type { Catalog } from '@/catalog/catalog';
import { useCatalog } from '@/catalog/store';
import { useSyncStore } from '@/features/sync/store';
import { t } from '@/i18n/fa';
import { haptics } from '@/lib/haptics';

import { AskError, askQuestion } from './api';
import { askAbout, chapterOfFocus, type AskAbout } from './context';
import type { AskFocus } from './focus';
import { isBusy, turnsFor, type Exchange } from './text';

interface AskStore {
  chats: Record<string, Exchange[]>;
  add: (thread: string, exchange: Exchange) => void;
  update: (thread: string, id: string, patch: Partial<Exchange>) => void;
  remove: (thread: string, id: string) => void;
  clear: (thread: string) => void;
}

const useAskStore = create<AskStore>()((set) => {
  const change = (thread: string, edit: (list: Exchange[]) => Exchange[]) =>
    set((s) => ({ chats: { ...s.chats, [thread]: edit(s.chats[thread] ?? []) } }));
  return {
    chats: {},
    add: (thread, exchange) => change(thread, (list) => [...list, exchange]),
    update: (thread, id, patch) => change(thread, (list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e))),
    remove: (thread, id) => change(thread, (list) => list.filter((e) => e.id !== id)),
    clear: (thread) => change(thread, () => []),
  };
});

/** Which conversation a page has: its chapter's (a card is reviewed from its chapter), its course's, or the one about everything. */
export function threadOf(catalog: Catalog, focus: AskFocus | null): string {
  const chapter = chapterOfFocus(catalog, focus);
  if (chapter) return chapter.id;
  if (focus?.kind === 'course') return `course:${focus.courseId}`;
  return 'all';
}

/** The suggested questions are about the page itself: nothing else in the notes is looked up for them. */
const STARTERS = new Set<string>([...t.ask.starters, ...t.ask.cardStarters, ...t.ask.courseStarters]);

/** The answer being written in each conversation, so it can be stopped. */
const running = new Map<string, AbortController>();

const NONE: Exchange[] = [];
/** How often an arriving answer is redrawn: often enough to look live, seldom enough to stay smooth. */
const REDRAW_MS = 80;

/** Sends a question and writes the answer into its conversation as it arrives. */
async function send(thread: string, about: (question: string, earlier: string | undefined) => AskAbout, question: string) {
  const code = useSyncStore.getState().code;
  const before = useAskStore.getState().chats[thread] ?? NONE;
  if (!code || !question || isBusy(before.at(-1))) return;

  const id = `${Date.now()}`;
  useAskStore.getState().add(thread, { id, question, answer: '', status: 'waiting' });
  const controller = new AbortController();
  running.set(thread, controller);
  let answer = '';
  let redraw: ReturnType<typeof setTimeout> | null = null;
  const finish = (patch: Partial<Exchange>) => {
    if (redraw) clearTimeout(redraw);
    useAskStore.getState().update(thread, id, { answer, ...patch });
  };

  try {
    const request = { ...about(question, before.at(-1)?.question), messages: turnsFor(before, question) };
    const { cut } = await askQuestion(code, request, {
      signal: controller.signal,
      onText: (piece) => {
        answer += piece;
        redraw ??= setTimeout(() => {
          redraw = null;
          useAskStore.getState().update(thread, id, { answer, status: 'writing' });
        }, REDRAW_MS);
      },
    });
    finish({ status: 'done', cut });
  } catch (e) {
    if (controller.signal.aborted) {
      finish({ status: 'stopped' });
    } else {
      finish({ status: 'failed', error: e instanceof AskError ? e.kind : 'server' });
      haptics.error();
    }
  } finally {
    if (running.get(thread) === controller) running.delete(thread);
  }
}

/** The conversation of the page in `focus` (none: about everything), and what can be done with it. */
export function useAskChat(focus: AskFocus | null) {
  const catalog = useCatalog();
  const thread = threadOf(catalog, focus);
  const exchanges = useAskStore((s) => s.chats[thread] ?? NONE);

  const ask = (question: string) => {
    const asked = question.trim();
    void send(thread, (q, earlier) => askAbout(catalog, focus, q, { earlier, pageOnly: STARTERS.has(q) }), asked);
  };
  return {
    exchanges,
    busy: isBusy(exchanges.at(-1)),
    ask,
    stop: () => running.get(thread)?.abort(),
    /** Asks the last question again, in place of its answer. */
    retry: () => {
      const last = exchanges.at(-1);
      if (!last || isBusy(last)) return;
      useAskStore.getState().remove(thread, last.id);
      ask(last.question);
    },
    clear: () => {
      running.get(thread)?.abort();
      useAskStore.getState().clear(thread);
    },
  };
}
