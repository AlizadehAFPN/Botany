import { describe, expect, it } from '@jest/globals';

import { richTextToMarkdown } from '../richtext';
import type { RichText } from '../types';

describe('richTextToMarkdown', () => {
  it('writes headings, styled runs, callouts and tables as the content files do', () => {
    const blocks: RichText = [
      { type: 'heading', level: 2, content: [{ text: 'ایزوتوپ' }] },
      {
        type: 'paragraph',
        content: [{ text: 'همهٔ اتم‌ها ' }, { text: 'عدد اتمی یکسان ', bold: true }, { text: 'دارند؛ ' }, { text: 'H₂O', code: true }],
      },
      {
        type: 'callout',
        variant: 'definition',
        title: 'ایزوتوپ‌ها',
        children: [{ type: 'paragraph', content: [{ text: 'اتم‌های یک عنصر' }] }],
      },
      {
        type: 'table',
        align: [null, null],
        header: [[{ text: 'ایزوتوپ' }], [{ text: 'نوترون' }]],
        rows: [[[{ text: '³⁵Cl' }], [{ text: '۱۸', bold: true }]], [[{ text: 'a|b' }], [{ text: '۲۰' }]]],
      },
    ];
    expect(richTextToMarkdown(blocks)).toBe(
      [
        '## ایزوتوپ',
        'همهٔ اتم‌ها **عدد اتمی یکسان** دارند؛ `H₂O`',
        '> [!تعریف] ایزوتوپ‌ها\n> اتم‌های یک عنصر',
        '| ایزوتوپ | نوترون |\n| --- | --- |\n| ³⁵Cl | **۱۸** |\n| a\\|b | ۲۰ |',
      ].join('\n\n'),
    );
  });

  it('numbers lists from their start and indents what an item holds', () => {
    const para = (text: string) => ({ type: 'paragraph' as const, content: [{ text }] });
    const blocks: RichText = [
      {
        type: 'list',
        ordered: true,
        start: 3,
        items: [[para('فسفولیپیدها'), { type: 'list', ordered: false, start: 1, items: [[para('دو لایه')]] }], [para('پروتئین‌ها')]],
      },
    ];
    expect(richTextToMarkdown(blocks)).toBe('3. فسفولیپیدها\n\n   - دو لایه\n4. پروتئین‌ها');
  });

  it('puts a description in place of an image', () => {
    const blocks: RichText = [{ type: 'image', alt: 'سلول پیاز', asset: 'a.jpg', width: 10, height: 10 }];
    expect(richTextToMarkdown(blocks)).toBe('[شکل: سلول پیاز]');
    expect(richTextToMarkdown(blocks, (b) => `(${b.asset})`)).toBe('(a.jpg)');
  });
});
