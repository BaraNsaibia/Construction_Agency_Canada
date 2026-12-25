import { forgetSignIn } from './signed-in.ts';
import type { components } from './schema.d.ts';

export type Schemas = components['schemas'];

/** A refusal from the API. The code is stable; pages translate it. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly waitSeconds: number;
  constructor(status: number, code: string, fields: Record<string, string> = {}, waitSeconds = 0) {
    super(code);
    this.status = status; this.code = code; this.fields = fields; this.waitSeconds = waitSeconds;
  }
}

const reach = (path: string, init: RequestInit) => fetch(`/api/v1${path}`, init).catch(() => { throw new ApiError(0, 'UNREACHABLE'); });

async function refusal(response: Response): Promise<ApiError> {
  const error = await response.json().then((r) => (r as Schemas['ErrorResponse']).error, () => undefined);
  // No answer in our own format means that something in front of the API replied.
  if (!error?.code) return new ApiError(response.status, 'UNREACHABLE');
  if (error.code === 'NOT_SIGNED_IN') forgetSignIn();
  return new ApiError(response.status, error.code, Object.fromEntries((error.fields ?? []).map((f) => [f.field, f.code])), Number(response.headers.get('Retry-After') ?? 0));
}

const sending = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'X-Corbel-Request': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export async function api<T = void>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const response = await reach(path, sending(method, body));
  if (!response.ok) throw await refusal(response);
  return (response.status === 204 ? undefined : await response.json()) as T;
}
