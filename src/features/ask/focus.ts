/**
 * What is open when a question is asked. A screen that shows something to ask about says so
 * (`useAskFocus`); the ask button, which is on every screen, opens the questions with it, so the
 * answer looks at that page first and at the rest of the notes after.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { create } from 'zustand';

export type AskFocus =
  | { kind: 'chapter'; chapterId: string }
  /** A flashcard on screen (a review), in its chapter. */
  | { kind: 'card'; cardId: string }
  | { kind: 'course'; courseId: string };

/** The parameters of /ask: one of them, or none for a question about everything. */
export type AskParams = {
  chapterId?: string;
  cardId?: string;
  courseId?: string;
};

export function focusParams(focus: AskFocus | null): AskParams {
  if (!focus) return {};
  if (focus.kind === 'chapter') return { chapterId: focus.chapterId };
  if (focus.kind === 'card') return { cardId: focus.cardId };
  return { courseId: focus.courseId };
}

export function focusOf(params: AskParams): AskFocus | null {
  if (params.cardId) return { kind: 'card', cardId: params.cardId };
  if (params.chapterId) return { kind: 'chapter', chapterId: params.chapterId };
  if (params.courseId) return { kind: 'course', courseId: params.courseId };
  return null;
}

const useFocusStore = create<{ focus: AskFocus | null; owner: object | null }>()(() => ({ focus: null, owner: null }));

/**
 * Tells the ask button what this screen shows, while the screen is the one in front. A screen
 * that shows nothing in particular says nothing, and questions from it are about everything.
 */
export function useAskFocus(focus: AskFocus | null) {
  const key = JSON.stringify(focus);
  useFocusEffect(
    useCallback(() => {
      // Only the screen that set the focus takes it back: the next screen may have set its own first.
      const owner = {};
      useFocusStore.setState({ focus: key === 'null' ? null : (JSON.parse(key) as AskFocus), owner });
      return () => {
        if (useFocusStore.getState().owner === owner) useFocusStore.setState({ focus: null, owner: null });
      };
    }, [key]),
  );
}

/** Opens the questions about what is on screen now (or about `focus`, when given). */
export function openAsk(focus?: AskFocus | null) {
  router.push({ pathname: '/ask', params: { ...focusParams(focus === undefined ? useFocusStore.getState().focus : focus) } });
}
