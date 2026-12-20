/** An answer's Markdown, compiled to the blocks the app draws (the same as a chapter's notes). */
import type { RichText } from '@/catalog/types';

import { compileMarkdown } from '../../../packages/content-core/src/markdown';

import { cleanAnswer } from './text';

export function answerBlocks(markdown: string): RichText {
  const source = cleanAnswer(markdown);
  try {
    return compileMarkdown(source, {
      // cleanAnswer leaves no images; an answer has nothing to point one at.
      resolveImage: () => {
        throw new Error('no images in answers');
      },
      // What the compiler cannot draw (HTML) is left out quietly: the rest of the answer still shows.
      warn: () => {},
    });
  } catch {
    return [{ type: 'paragraph', content: [{ text: source }] }];
  }
}
