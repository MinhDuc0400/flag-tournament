/** Typed fetch over the route table in `./routes`. */
import { z } from 'zod';
import { ApiErrorSchema } from './contract';
import type { ApiErrorCode, PushBody, PushOk, ScorePeek, ScoreSnapshot } from './contract';
import { API } from './routes';

export const TIMEOUT_MS = 15_000;

/** The server answered with an error. `unknown`: not in the API's error shape (a crash, a proxy, a portal). */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode | 'unknown',
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(`api ${status} ${code}`);
    this.name = 'ApiError';
  }
}

/** No usable answer: offline, timed out, or something other than the API replied. Nothing is known. */
export class NetworkError extends Error {
  constructor(options?: { cause?: unknown }) {
    super('network', options);
    this.name = 'NetworkError';
  }
}

export interface CallOptions {
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
}

function urlOf(path: string, { params = {}, query }: CallOptions): string {
  const filled = path.replace(/:(\w+)/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`missing path parameter ${name}`);
    return encodeURIComponent(value);
  });
  return query ? `${filled}?${new URLSearchParams(query)}` : filled;
}

/** `schema` checks just enough of a success body to know it came from the API. */
export async function apiCall<T>(
  route: keyof typeof API,
  options: CallOptions = {},
  schema?: z.ZodTypeAny,
): Promise<T> {
  const [method = 'GET', path = ''] = API[route].split(' ');
  const url = urlOf(path, options);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method,
      signal: abort.signal,
      ...(method !== 'GET' && {
        headers: { 'content-type': 'application/json' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      }),
    });
    text = await res.text();
  } catch (cause) {
    throw new NetworkError({ cause });
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch (cause) {
    if (!res.ok) throw new ApiError('unknown', res.status);
    throw new NetworkError({ cause });
  }
  if (!res.ok) {
    const error = ApiErrorSchema.safeParse(body);
    if (!error.success) throw new ApiError('unknown', res.status);
    throw new ApiError(error.data.error, res.status, error.data.details);
  }
  if (schema && !schema.safeParse(body).success) throw new NetworkError();
  return body as T;
}

export interface ScoreApi {
  peek(token: string, writerId: string): Promise<ScorePeek>;
  claim(token: string, writerId: string, force: boolean): Promise<ScoreSnapshot>;
  push(token: string, body: PushBody): Promise<PushOk>;
}

const ContextShape = z.object({ matchId: z.string() });
const PushOkShape = z.object({ ctx: ContextShape });
const SnapshotShape = z.object({ ctx: ContextShape, status: z.string(), plays: z.array(z.unknown()) });

export const scoreApi: ScoreApi = {
  peek: (token, writerId) =>
    apiCall('scorePeek', { params: { token }, query: { w: writerId } }, SnapshotShape),
  claim: (token, writerId, force) =>
    apiCall('scoreClaim', { params: { token }, body: { writerId, force } }, SnapshotShape),
  push: (token, body) => apiCall('scorePush', { params: { token }, body }, PushOkShape),
};
