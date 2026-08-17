/**
 * Thin API client for the NestJS backend. Access tokens live in memory plus
 * sessionStorage so a refresh survives a reload, and a 401 transparently
 * rotates the refresh token once before giving up.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const ACCESS_KEY = 'maple.access';
const REFRESH_KEY = 'maple.refresh';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const tokens = {
  access: (): string | null =>
    typeof window === 'undefined' ? null : window.sessionStorage.getItem(ACCESS_KEY),
  refresh: (): string | null =>
    typeof window === 'undefined' ? null : window.localStorage.getItem(REFRESH_KEY),
  set(accessToken: string, refreshToken?: string) {
    window.sessionStorage.setItem(ACCESS_KEY, accessToken);
    if (refreshToken) {
      window.localStorage.setItem(REFRESH_KEY, refreshToken);
    }
  },
  clear() {
    window.sessionStorage.removeItem(ACCESS_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  },
};

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  raw?: FormData;
}

async function parse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function messageOf(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const message = (payload as { message: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join(', ');
  }
  return fallback;
}

async function rotate(): Promise<boolean> {
  const refreshToken = tokens.refresh();
  if (!refreshToken) return false;
  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok) {
    tokens.clear();
    return false;
  }
  const payload = (await response.json()) as { accessToken: string; refreshToken: string };
  tokens.set(payload.accessToken, payload.refreshToken);
  return true;
}

export async function api<T>(path: string, options: RequestOptions = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (!options.raw) {
    headers['Content-Type'] = 'application/json';
  }
  const accessToken = tokens.access();
  if (options.auth !== false && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: options.raw ? 'POST' : (options.method ?? 'GET'),
    headers,
    body: options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    cache: 'no-store',
  });

  if (response.status === 401 && retry && options.auth !== false && (await rotate())) {
    return api<T>(path, options, false);
  }

  const payload = await parse(response);
  if (!response.ok) {
    throw new ApiError(response.status, messageOf(payload, response.statusText));
  }
  return payload as T;
}

export const fetcher = <T>(path: string) => api<T>(path);
