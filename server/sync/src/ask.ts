/**
 * Questions about the notes, answered by a language model on Workers AI (the `AI` binding).
 *
 * POST /v1/ask with `{ page, notes, related, messages }`: what is open in the app, in words
 * (a chapter, a flashcard, a course; empty when nothing in particular), that page's notes as
 * Markdown, other places in the notes the app found for the question, and the conversation so
 * far, ending with the new question. The app has the notes on the phone, so it sends them. The
 * model looks at the page first: a question asked on a page is most often about it, not always.
 * The answer comes back while it is being written, as Markdown pieces, one JSON object per line:
 *
 *   {"text":"…"}                    the next piece of the answer
 *   {"done":true,"cut":false}       the end; `cut` when it stopped at the length limit
 *
 * A stream that ends without `done` broke off midway. Nothing is stored here: the conversation
 * lives on the phone, and only what it sends is read.
 */
import type { Ctx } from './auth';
import { bad, HttpError, isObject, list, obj, oneOf, optStr, readJson, str } from './http';

/**
 * Picked on 2026-12-20 by asking the models of the Workers Free plan the same questions about
 * the course notes: the only one with no mistake of fact or terminology in Persian. At about
 * 10–60 neurons a question it answers well over 100 questions a day within the free 10,000.
 * Its "thinking" stays off: with it, answers took 20–60 s and were no better.
 */
export const ASK_MODEL = '@cf/google/gemma-4-26b-a4b-it';

const LIMITS = { page: 300, notes: 60_000, related: 30_000, question: 2_000, answer: 12_000, messages: 24 };
/** Turns sent to the model, the newest last: enough to follow a conversation, not all of a long one. */
const HISTORY = 10;
const MAX_TOKENS = 1_500;

type Turn = { role: 'user' | 'assistant'; content: string };

/** What is used of the binding here. Its generated types name only some of the models. */
interface StreamingAi {
  run(model: string, input: Record<string, unknown>): Promise<ReadableStream<Uint8Array>>;
}

export async function askRoute(ctx: Ctx): Promise<Response> {
  // Persian takes two bytes a letter: the notes, the rest found and a long conversation at their longest.
  const body = await readJson(ctx.request, 450_000);
  const page = optStr(body.page, 'page', LIMITS.page) ?? olderPage(body);
  const notes = optStr(body.notes, 'notes', LIMITS.notes) ?? '';
  const related = optStr(body.related, 'related', LIMITS.related) ?? '';
  const messages = list(body.messages, 'messages', LIMITS.messages).map((m): Turn => {
    const turn = obj(m, 'messages');
    const role = oneOf(turn.role, 'messages', ['user', 'assistant'] as const);
    return { role, content: str(turn.content, 'messages', role === 'user' ? LIMITS.question : LIMITS.answer) };
  });
  if (messages.at(-1)?.role !== 'user') throw bad('messages');
  const turns = messages.slice(-HISTORY);
  while (turns[0].role !== 'user') turns.shift();

  let stream: ReadableStream<Uint8Array>;
  try {
    stream = await (ctx.env.AI as unknown as StreamingAi).run(ASK_MODEL, {
      messages: [{ role: 'system', content: instructions(page, notes, related) }, ...turns],
      max_tokens: MAX_TOKENS,
      temperature: 0.3,
      stream: true,
      chat_template_kwargs: { enable_thinking: false },
    });
  } catch (e) {
    throw modelError(e);
  }
  return new Response(stream.pipeThrough(answerLines()), {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * The page as the app said it before it sent `page` (until 2026-12-20): the titles of the course
 * and the chapter, whose notes came as `notes`. A copy of the app not yet updated keeps working.
 */
function olderPage(body: Record<string, unknown>): string {
  const chapter = optStr(body.chapter, 'chapter', LIMITS.page);
  if (!chapter) return '';
  const course = optStr(body.course, 'course', LIMITS.page);
  return `فصل «${chapter}»${course ? ` از درس «${course}»` : ''}`;
}

/** What the model is told before the conversation. Tried on the course notes: see ASK_MODEL. */
export function instructions(page: string, notes: string, related: string): string {
  const own = page.trim() && notes.trim() ? notes.trim() : '';
  const rest = related.trim();
  // Both parts are the student's own notes: anything in either is not «تکمیلی», which the model
  // otherwise puts on whatever is not on the open page.
  const parts = [
    ...(own
      ? [
          `- «این صفحه»: جزوهٔ صفحه‌ای از اپ که الان باز است (${page.trim()}). سؤال‌هایم به احتمال زیاد دربارهٔ همین است؛ پس اول این قسمت را نگاه کن و جوابت را تا جای ممکن از آن بده. ولی لازم نیست سؤال حتماً دربارهٔ همین صفحه باشد.`,
        ]
      : []),
    ...(rest
      ? [
          `- «جاهای دیگر جزوه»: تکه‌هایی از ${own ? 'فصل‌های دیگر' : 'جزوه'} که با جست‌وجو برای این سؤال پیدا شده‌اند؛ بالای هر تکه نوشته از کدام فصل و کدام درس است. ${own ? 'اگر جواب در «این صفحه» نیست ولی اینجا هست، از همین‌جا جواب بده' : 'جواب را از این تکه‌ها بده'} و در آخر در یک جملهٔ کوتاه بگو از کدام فصل است (نام فصل، نه نام بخش). بعضی تکه‌ها ممکن است به سؤال ربطی نداشته باشند؛ آن‌ها را نادیده بگیر.`,
        ]
      : []),
  ];
  const source = parts.length
    ? [
        `پایین، جزوهٔ خود من آمده است${parts.length > 1 ? '، در دو قسمت' : ''}:`,
        ...parts,
        `${parts.length > 1 ? 'هر دو قسمت' : 'این'} جزوهٔ من است. هر چه در ${parts.length > 1 ? 'هر کدام' : 'آن'} آمده، از جزوه است: آن را «تکمیلی» نخوان و نگو که در جزوه نیامده.`,
      ]
    : ['برای این سؤال جزوه‌ای پیدا نشد.'];
  return [
    'تو معلم خصوصی من در درس‌هایم هستی.',
    ...source,
    '',
    'قاعده‌ها:',
    '- فقط به فارسی معیار، روان و درست بنویس: «ی» و «ک» فارسی، نیم‌فاصله در جای درست، و همان اصطلاحاتی که جزوه و کتاب‌های درسی ایران به کار می‌برند. اصطلاح انگلیسی اگر لازم است، فقط داخل پرانتز بیاید.',
    ...(parts.length
      ? [
          '- جوابت را بر پایهٔ جزوه بده و چیزی خلاف آن نگو.',
          '- فقط اگر جواب در هیچ جای جزوهٔ پایین نیست، اول صریح بگو «این در جزوه‌ات نیامده.» و بعد اگر از دانش عمومی چیزی می‌گویی، آن قسمت را با «**تکمیلی:**» شروع کن. هر چیز دیگری هم که از بیرون جزوه اضافه می‌کنی، با «تکمیلی» جدا کن.',
        ]
      : ['- از دانش عمومی درست و دقیق جواب بده و همه‌اش را با «**تکمیلی:**» مشخص کن.']),
    '- کوتاه، دقیق و قابل‌فهم بنویس، مناسب خواندن برای امتحان. سلام، مقدمه و جمع‌بندی تکراری ننویس.',
    '- قالب: Markdown ساده (پاراگراف، فهرست، **پررنگ**، جدول). سرتیتر بزرگ (#) نگذار. فرمول‌ها و نمادها را بدون LaTeX و بدون علامت $ بنویس، مثلاً ³⁷Cl یا A = Z + N.',
    '- اگر خواستم تست بسازی، گزینه‌ها را با الف، ب، ج و د بنویس و زیر هر سؤال جواب درست و یک خط توضیح بیاور.',
    ...(own ? ['', 'این صفحه:', '<<<', own, '>>>'] : []),
    ...(rest ? ['', 'جاهای دیگر جزوه:', '<<<', rest, '>>>'] : []),
  ].join('\n');
}

/** A failed call to the model: the free daily allowance used up, or anything else. */
function modelError(e: unknown): HttpError {
  const message = e instanceof Error ? e.message : String(e);
  // Workers AI says so in words and with code 4006 once the day's free neurons are spent.
  if (/neurons|daily free allocation|\b4006\b/i.test(message)) return new HttpError(429, 'ai_limit');
  console.error('ask: the model failed', message);
  return new HttpError(502, 'ai_failed');
}

/** Turns the model's server-sent events into the lines the app reads (see the top of this file). */
function answerLines(): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = '';
  let cut = false;
  const send = (out: TransformStreamDefaultController<Uint8Array>, value: object) => out.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
  const take = (line: string, out: TransformStreamDefaultController<Uint8Array>) => {
    const data = line.trim();
    if (!data.startsWith('data:')) return;
    const payload = data.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let event: unknown;
    try {
      event = JSON.parse(payload);
    } catch {
      return;
    }
    const { text, finish } = pieceOf(event);
    if (finish === 'length') cut = true;
    if (text) send(out, { text });
  };
  return new TransformStream({
    transform(chunk, out) {
      pending += decoder.decode(chunk, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) take(line, out);
    },
    flush(out) {
      pending += decoder.decode();
      if (pending) take(pending, out);
      send(out, { done: true, cut });
    },
  });
}

/** The text in one event. Models send either `{response}` or OpenAI-style `{choices: [{delta: {content}}]}`. */
function pieceOf(event: unknown): { text: string; finish?: string } {
  if (!isObject(event)) return { text: '' };
  if (typeof event.response === 'string') return { text: event.response };
  const choice = Array.isArray(event.choices) ? event.choices[0] : undefined;
  if (!isObject(choice)) return { text: '' };
  const delta = isObject(choice.delta) ? choice.delta : {};
  return {
    text: typeof delta.content === 'string' ? delta.content : '',
    finish: typeof choice.finish_reason === 'string' ? choice.finish_reason : undefined,
  };
}
