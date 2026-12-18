const TOKEN_STORAGE_KEY = 'gt360_auth_token';

function readStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

let inMemoryToken: string | null = readStoredToken();

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  if (!inMemoryToken) {
    inMemoryToken = readStoredToken();
  }
  return inMemoryToken;
}

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function resolveApiUrl(path: string): string {
  if (!API_BASE || /^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = resolveApiUrl(path);
  const retryDelays = [600, 1200, 2000, 3000];

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        cache: 'no-store',
        ...options,
        headers: { ...headers, ...(options.headers as Record<string, string> | undefined) },
      });
    } catch (networkErr) {
      if (attempt < retryDelays.length) {
        await sleep(retryDelays[attempt]);
        continue;
      }
      throw new Error(
        `Unable to reach the backend server for ${path}. Please ensure the server is running and try again.`
      );
    }

    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    const trimmed = text.trimStart();
    const looksLikeHtml =
      contentType.includes('text/html') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<!DOCTYPE') ||
      trimmed.startsWith('<html');

    const isTransientGateway = res.status === 502 || res.status === 503 || res.status === 504;
    if (isTransientGateway && attempt < retryDelays.length) {
      await sleep(retryDelays[attempt]);
      continue;
    }

    if (looksLikeHtml) {
      if (isTransientGateway) {
        throw new Error(
          `Backend server is starting up or temporarily unreachable (${res.status}) for ${path}. Please wait a moment and try again.`
        );
      }
      throw new Error(
        `API returned HTML instead of JSON (${res.status}) for ${path}. Ensure the backend server is running and VITE_API_BASE_URL / API routing is configured.`
      );
    }

    let data: any = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        if (!res.ok) {
          throw new Error(`Request failed (${res.status}): Server returned a non-JSON response.`);
        }
        throw new Error(`Invalid JSON response from server (${res.status}). Check API routing or backend health.`);
      }
    }

    if (!res.ok) {
      throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
    }
    return (data ?? {}) as T;
  }

  throw new Error(`Request failed for ${path}.`);
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
    }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  putForm: <T>(path: string, body: FormData) =>
    request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
