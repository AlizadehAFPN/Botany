/**
 * Server for the Botany app, on Cloudflare Workers with a D1 database (rows) and an R2 bucket
 * (published course files and images). Full API: server/sync/README.md.
 *
 * App (sync code as `Authorization: Bearer <code>`):
 *   GET  /v1/account                          check a code (and whether it may edit content)
 *   POST /v1/push · GET /v1/pull?after=N      study progress, both ways
 *   GET  /v1/catalog                          published courses and which ones this account studies
 *   POST /v1/enrollments                      join or leave courses
 *   GET  /v1/courses/:course/versions/:v      a published course file
 *   GET  /v1/images/:sha256                   an image
 *   POST /v1/ask                              a question about a chapter, answered by a language model
 *   POST /v1/cards/:id/question               edit a flashcard's question (editor codes only), published at once
 *
 * Admin panel and importer (`Authorization: Bearer <ADMIN_TOKEN>`): /admin/v1/…
 * New sync codes are made only there; POST /v1/account answers 403.
 */
import * as accounts from './admin/accounts';
import * as draft from './admin/draft';
import * as publish from './admin/publish';
import * as ask from './ask';
import { authenticate, requireAdmin, type Ctx } from './auth';
import * as content from './content';
import * as editor from './editor';
import { CORS_HEADERS, HttpError, json } from './http';
import * as progress from './progress';

type Params = Record<string, string>;
type Handler = (ctx: Ctx, params: Params) => Promise<Response>;
type Route = { method: string; parts: string[]; handler: Handler };

/** App routes: the sync code resolves to an account id first. */
const app = (handler: (ctx: Ctx, account: string, params: Params) => Promise<Response>): Handler => async (ctx, params) =>
  handler(ctx, await authenticate(ctx), params);

/** App routes that only need a valid code. */
const signedIn = (handler: Handler): Handler => async (ctx, params) => {
  await authenticate(ctx);
  return handler(ctx, params);
};

const admin = (handler: Handler): Handler => async (ctx, params) => {
  await requireAdmin(ctx);
  return handler(ctx, params);
};

const APP_ROUTES: [string, string, Handler][] = [
  ['GET', '/v1/account', app(async (ctx, account) => json({ ok: true, editor: await editor.isEditor(ctx.env.DB, account) }))],
  ['POST', '/v1/account', async () => json({ error: 'invite_only' }, 403)],
  ['POST', '/v1/push', app(progress.pushRoute)],
  ['GET', '/v1/pull', app(progress.pullRoute)],
  ['GET', '/v1/catalog', app(content.catalogRoute)],
  ['POST', '/v1/enrollments', app(content.enrollmentsRoute)],
  ['GET', '/v1/courses/:course/versions/:version', signedIn(content.snapshotRoute)],
  ['GET', '/v1/images/:sha256', signedIn(content.imageRoute)],
  ['POST', '/v1/ask', signedIn(ask.askRoute)],
  ['POST', '/v1/cards/:id/question', app(editor.editQuestionRoute)],
];

const ADMIN_ROUTES: [string, string, Handler][] = [
  ['GET', '/admin/v1/courses', draft.listCoursesRoute],
  ['POST', '/admin/v1/courses', draft.createCourseRoute],
  ['POST', '/admin/v1/courses/order', draft.orderCoursesRoute],
  ['GET', '/admin/v1/courses/:course', draft.getDraftRoute],
  ['PATCH', '/admin/v1/courses/:course', draft.updateCourseRoute],
  ['DELETE', '/admin/v1/courses/:course', draft.deleteCourseRoute],
  ['PUT', '/admin/v1/courses/:course/draft', draft.putDraftRoute],

  ['POST', '/admin/v1/courses/:course/chapters', draft.createChapterRoute],
  ['POST', '/admin/v1/courses/:course/chapters/order', draft.orderChaptersRoute],
  ['PATCH', '/admin/v1/courses/:course/chapters/:chapter', draft.updateChapterRoute],
  ['DELETE', '/admin/v1/courses/:course/chapters/:chapter', draft.deleteChapterRoute],

  ['POST', '/admin/v1/courses/:course/cards', draft.createItemRoute('card')],
  ['POST', '/admin/v1/courses/:course/cards/order', draft.orderItemsRoute('card')],
  ['PATCH', '/admin/v1/courses/:course/cards/:id', draft.updateItemRoute('card')],
  ['DELETE', '/admin/v1/courses/:course/cards/:id', draft.deleteItemRoute('card')],

  ['POST', '/admin/v1/courses/:course/questions', draft.createItemRoute('question')],
  ['POST', '/admin/v1/courses/:course/questions/order', draft.orderItemsRoute('question')],
  ['PATCH', '/admin/v1/courses/:course/questions/:id', draft.updateItemRoute('question')],
  ['DELETE', '/admin/v1/courses/:course/questions/:id', draft.deleteItemRoute('question')],

  ['GET', '/admin/v1/images/:sha256', content.imageRoute],
  ['PUT', '/admin/v1/blobs/:sha256', draft.putBlobRoute],
  ['POST', '/admin/v1/courses/:course/images', draft.putImageRoute],
  ['DELETE', '/admin/v1/courses/:course/images', draft.deleteImageRoute],
  ['PUT', '/admin/v1/courses/:course/figures', draft.putFigureRoute],
  ['DELETE', '/admin/v1/courses/:course/figures', draft.deleteFigureRoute],

  ['GET', '/admin/v1/courses/:course/versions', publish.listVersionsRoute],
  ['POST', '/admin/v1/courses/:course/versions', publish.publishRoute],
  ['GET', '/admin/v1/courses/:course/versions/:version', publish.getVersionRoute],
  ['POST', '/admin/v1/courses/:course/versions/:version/republish', publish.republishRoute],

  ['GET', '/admin/v1/accounts', accounts.listAccountsRoute],
  ['POST', '/admin/v1/accounts', accounts.createAccountRoute],
  ['GET', '/admin/v1/accounts/:account', accounts.accountDetailRoute],
  ['PATCH', '/admin/v1/accounts/:account', accounts.updateAccountRoute],
  ['PUT', '/admin/v1/accounts/:account/enrollments/:course', accounts.enrollRoute],
  ['DELETE', '/admin/v1/accounts/:account/enrollments/:course', accounts.unenrollRoute],
  ['GET', '/admin/v1/accounts/:account/exams/:exam', accounts.examDetailRoute],
];

const compile = (routes: [string, string, Handler][], wrap: (h: Handler) => Handler = (h) => h): Route[] =>
  routes.map(([method, path, handler]) => ({ method, parts: path.split('/').filter(Boolean), handler: wrap(handler) }));

const ROUTES = [...compile(APP_ROUTES), ...compile(ADMIN_ROUTES, admin)];

/** Finds the route for a request; literal segments win over parameters (`/courses/order` before `/courses/:course`). */
function match(method: string, pathname: string): { route: Route; params: Params } | 'wrong_method' | null {
  const parts = pathname.split('/').filter(Boolean);
  let best: { route: Route; params: Params; literals: number } | null = null;
  let pathMatched = false;
  for (const route of ROUTES) {
    if (route.parts.length !== parts.length) continue;
    const params: Params = {};
    let literals = 0;
    let ok = true;
    for (let i = 0; i < parts.length && ok; i++) {
      const want = route.parts[i];
      if (want.startsWith(':')) {
        try {
          params[want.slice(1)] = decodeURIComponent(parts[i]);
        } catch {
          ok = false;
        }
      } else if (want === parts[i]) literals++;
      else ok = false;
    }
    if (!ok) continue;
    pathMatched = true;
    if (route.method !== method) continue;
    if (!best || literals > best.literals) best = { route, params, literals };
  }
  if (best) return { route: best.route, params: best.params };
  return pathMatched ? 'wrong_method' : null;
}

export default {
  async fetch(request, env, exec): Promise<Response> {
    const url = new URL(request.url);
    const isApp = url.pathname.startsWith('/v1/');
    const withCors = (response: Response) => {
      if (!isApp) return response;
      const headers = new Headers(response.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
      return new Response(response.body, { status: response.status, headers });
    };
    if (request.method === 'OPTIONS') return isApp ? new Response(null, { status: 204, headers: CORS_HEADERS }) : new Response(null, { status: 404 });
    try {
      const found = match(request.method, url.pathname);
      if (found === null) return withCors(json({ error: 'not_found' }, 404));
      if (found === 'wrong_method') return withCors(json({ error: isApp ? 'method_not_allowed' : 'not_found' }, isApp ? 405 : 404));
      return withCors(await found.route.handler({ request, env, url, exec }, found.params));
    } catch (e) {
      if (e instanceof HttpError) return withCors(json({ error: e.code, ...(e.detail ? { detail: e.detail } : {}) }, e.status));
      console.error('request failed', request.method, url.pathname, e instanceof Error ? e.message : e);
      return withCors(json({ error: 'server_error' }, 500));
    }
  },
} satisfies ExportedHandler<Env>;
