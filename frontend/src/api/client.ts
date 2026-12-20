/**
 * Low-level HTTP helper. Every request to the backend goes through here.
 * - Base URL comes from VITE_API_URL (frontend/.env), e.g. http://localhost:3000/api
 * - Adds "Authorization: Bearer <token>" when the user is logged in
 * - Turns backend errors into readable messages
 */
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api').replace(/\/$/, '');
export const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? 'true') !== 'false';

const TOKEN_KEY = 'bp-token';

// The login lives in sessionStorage: it survives a page refresh but is forgotten when the tab or browser
// is closed, so the next visit starts logged out. Older versions kept it in localStorage (forever): remove that copy.
try {
  localStorage.removeItem(TOKEN_KEY);
} catch {
  /* storage not available */
}

export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
export function setToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage not available: token lives only until the page reloads */
  }
}

/** Error with the HTTP status, so pages can react (e.g. 401 → go to login). */
export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function request<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0);
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // NestJS sends { message: string | string[] }
    const msg = Array.isArray(data?.message) ? data.message.join(', ') : data?.message || res.statusText;
    if (res.status === 401) setToken(null);
    throw new ApiError(msg, res.status);
  }
  return data as T;
}
