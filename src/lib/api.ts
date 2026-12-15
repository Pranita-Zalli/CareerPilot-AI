const CSRF_COOKIE_NAME = 'cp_csrf';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let csrfTokenCache: string | null = null;

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function setCsrfToken(token: string | null): void {
  csrfTokenCache = token;
}

export async function ensureCsrfToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh) {
    const existing = csrfTokenCache || readCookie(CSRF_COOKIE_NAME);
    if (existing) {
      csrfTokenCache = existing;
      return existing;
    }
  }

  try {
    const res = await fetch('/api/auth/csrf', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { csrfToken?: string };
    if (typeof data.csrfToken === 'string' && data.csrfToken.length >= 32) {
      csrfTokenCache = data.csrfToken;
      return data.csrfToken;
    }
  } catch {
    // Ignore transient network failures; caller will handle fetch error.
  }
  return null;
}

export class ApiError extends Error {
  status: number;
  retryAfter?: number;
  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    formData?: FormData;
    timeoutMs?: number;
  } = {},
  hasRetriedCsrf = false
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {};

  if (STATE_CHANGING_METHODS.has(method)) {
    const csrfToken = await ensureCsrfToken(false);
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const controller = options.timeoutMs ? new AbortController() : null;
  const timeoutId =
    controller && options.timeoutMs
      ? window.setTimeout(() => controller.abort(), options.timeoutMs)
      : null;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: controller?.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'The request took too long and timed out. Please try again.',
        504
      );
    }
    throw new ApiError(
      'Unable to reach the server. Please check your connection and try again.',
      0
    );
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (typeof data.csrfToken === 'string' && data.csrfToken.length >= 32) {
    csrfTokenCache = data.csrfToken;
  }

  // If CSRF token became stale (e.g. after a server restart), refresh once and retry.
  if (
    res.status === 403 &&
    !hasRetriedCsrf &&
    STATE_CHANGING_METHODS.has(method) &&
    typeof data.error === 'string' &&
    data.error.toLowerCase().includes('csrf')
  ) {
    const refreshed = await ensureCsrfToken(true);
    if (refreshed) {
      return apiRequest<T>(path, options, true);
    }
  }

  if (!res.ok) {
    const retryHeader = res.headers.get('Retry-After');
    const retryAfter = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    const message =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, Number.isFinite(retryAfter) ? retryAfter : undefined);
  }

  return data as T;
}

export function isSafeExternalUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}
