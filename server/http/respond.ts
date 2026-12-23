import type { ApiError, ApiErrorCode } from '@/api/contract';

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

const STATUS: Record<ApiErrorCode, number> = {
  'bad-request': 400,
  unauthorized: 401,
  forbidden: 403,
  'not-found': 404,
  conflict: 409,
  gone: 410,
  'too-large': 413,
  'unsupported-media-type': 415,
  taken: 409,
  closed: 409,
  stale: 409,
  locked: 409,
  tie: 422,
  invalid: 422,
  'read-only': 409,
};

export function errorResponse(code: ApiErrorCode, message?: string, details?: unknown): Response {
  const body: ApiError = {
    error: code,
    ...(message && { message }),
    ...(details !== undefined && { details }),
  };
  return json(body, STATUS[code]);
}
