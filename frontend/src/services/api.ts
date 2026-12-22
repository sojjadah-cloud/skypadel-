/**
 * Thin fetch wrapper for the SKY PADEL API.
 * - Sends cookies (HTTP-only session) with every request.
 * - Echoes the CSRF cookie in the X-CSRF-Token header for state-changing requests.
 * - Normalises error responses into ApiError.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

const BASE = import.meta.env.VITE_API_URL ?? '';

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|; )sp_csrf=([^;]*)/);
  return m ? decodeURIComponent(m[1]) : '';
}

let csrfReady: Promise<void> | null = null;
async function ensureCsrf() {
  if (csrfToken()) return;
  csrfReady ??= fetch(`${BASE}/api/auth/me`, { credentials: 'include' })
    .then(() => undefined)
    .finally(() => {
      // A failed or cookie-less bootstrap must not be cached: the next write retries it.
      if (!csrfToken()) csrfReady = null;
    });
  await csrfReady.catch(() => undefined);
}

type Query = Record<string, string | number | boolean | undefined | null>;

export function qs(query?: Query) {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function request<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const unsafe = method !== 'GET';
  if (unsafe) await ensureCsrf();
  const isForm = body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(unsafe ? { 'X-CSRF-Token': csrfToken() } : {}),
    },
    body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'HTTP_ERROR', e.message ?? res.statusText, e.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path + qs(query)),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  del: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body),
  /** Fire-and-forget request that survives page unload (used to release booking holds). */
  keepalive: (method: 'DELETE' | 'POST', path: string, body?: unknown) => {
    try {
      void fetch(`${BASE}${path}`, {
        method,
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() },
        body: body === undefined ? undefined : JSON.stringify(body),
      }).catch(() => undefined);
    } catch {
      /* page is going away; nothing to do */
    }
  },
  upload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ url: string }>('POST', '/api/admin/uploads', fd);
  },
};
