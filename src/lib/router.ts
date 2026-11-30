// Mali ruter za API, bez spoljnih zavisnosti (Cloudflare Pages ne instalira npm pakete pri build-u bez build komande).
// Podskup Hono API-ja koji aplikacija koristi: basePath, use, get, post, route, notFound, onError, request,
// i kontekst sa env, req, json, header, get, set i res.

interface EnvShape { Bindings: object; Variables: object }

export class Context<E extends EnvShape> {
  readonly env: E['Bindings'];
  readonly req: { raw: Request; url: string; json: () => Promise<unknown>; header: (name: string) => string | undefined };
  res: Response | undefined;
  private vars = new Map<string, unknown>();
  private extra: Array<[string, string]> = [];

  constructor(request: Request, env: E['Bindings']) {
    this.env = env;
    this.req = {
      raw: request,
      url: request.url,
      json: () => request.json(),
      header: (name: string) => request.headers.get(name) ?? undefined,
    };
  }

  get<K extends keyof E['Variables']>(key: K): E['Variables'][K] {
    return this.vars.get(key as string) as E['Variables'][K];
  }

  set<K extends keyof E['Variables']>(key: K, value: E['Variables'][K]): void {
    this.vars.set(key as string, value);
  }

  /** Zaglavlje koje se dodaje sledecem odgovoru iz c.json (npr. Set-Cookie). */
  header(name: string, value: string): void {
    this.extra.push([name, value]);
  }

  json(data: unknown, status = 200): Response {
    const res = Response.json(data, { status });
    for (const [k, v] of this.extra) res.headers.append(k, v);
    return res;
  }
}

type Handler<E extends EnvShape> = (c: Context<E>) => Response | Promise<Response>;
type Middleware<E extends EnvShape> = (c: Context<E>, next: () => Promise<void>) => Promise<Response | void> | Response | void;
type ErrorHandler<E extends EnvShape> = (err: unknown, c: Context<E>) => Response | Promise<Response>;
interface Route<E extends EnvShape> { method: string; path: string; handler: Handler<E> }

const clean = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);
const join = (a: string, b: string) => clean((a + (b === '/' ? '' : b)) || '/');

export class Router<E extends EnvShape> {
  private routes: Route<E>[] = [];
  private middlewares: Middleware<E>[] = [];
  private base = '';
  private notFoundHandler: Handler<E> = c => c.json({ error: 'Not found' }, 404);
  private errorHandler: ErrorHandler<E> = (_e, c) => c.json({ error: 'Server error' }, 500);

  basePath(path: string): this { this.base = clean(path); return this; }
  use(_path: '*', mw: Middleware<E>): this { this.middlewares.push(mw); return this; }
  get(path: string, handler: Handler<E>): this { this.routes.push({ method: 'GET', path: clean(path), handler }); return this; }
  post(path: string, handler: Handler<E>): this { this.routes.push({ method: 'POST', path: clean(path), handler }); return this; }
  notFound(handler: Handler<E>): this { this.notFoundHandler = handler; return this; }
  onError(handler: ErrorHandler<E>): this { this.errorHandler = handler; return this; }

  /** Ukljucuje rute pod-rutera pod zadatim prefiksom. */
  route(prefix: string, sub: Router<E>): this {
    for (const r of sub.routes) this.routes.push({ ...r, path: join(clean(prefix), r.path) });
    return this;
  }

  async fetch(request: Request, env: E['Bindings']): Promise<Response> {
    const c = new Context<E>(request, env);
    const path = clean(new URL(request.url).pathname);
    const method = request.method === 'HEAD' ? 'GET' : request.method;
    const route = this.routes.find(r => r.method === method && join(this.base, r.path) === path);

    const dispatch = async () => {
      try {
        c.res = route ? await route.handler(c) : await this.notFoundHandler(c);
      } catch (e) {
        c.res = await this.errorHandler(e, c);
      }
    };
    const run = async (i: number): Promise<void> => {
      if (i === this.middlewares.length) return dispatch();
      const out = await this.middlewares[i](c, () => run(i + 1));
      if (out instanceof Response) c.res = out;
    };
    try {
      await run(0);
    } catch (e) {
      c.res = await this.errorHandler(e, c);
    }
    return c.res ?? new Response(null, { status: 500 });
  }

  /** Za testove: poziv kao iz pregledaca. */
  request(input: string, init: RequestInit, env: E['Bindings']): Promise<Response> {
    return this.fetch(new Request(input, init), env);
  }
}

/** Pages Function koja sve zahteve predaje ruteru. */
export function handle<E extends EnvShape>(app: Router<E>) {
  return (ctx: { request: Request; env: E['Bindings'] }) => app.fetch(ctx.request, ctx.env);
}
