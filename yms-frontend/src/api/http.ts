import { getAccessToken } from '../auth/token';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

/**
 * Core HTTP client that handles JSON requests, 
 * injects JWT, and parses backend responses.
 */
export async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const base = API_BASE_URL ?? '';
  const token = getAccessToken();

  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  // Handle successful No Content response
  if (res.status === 204) return undefined as T;

  // Error Handling Logic
  if (!res.ok) {
    const text = await res.text();
    let message: string | undefined;

    try {
      const parsed = JSON.parse(text);
      message = parsed.message || parsed.detail || parsed.title;
    } catch { /* fallback to status text */ }

    throw new Error(message || `Request failed with status ${res.status}`);
  }

  return await res.json() as T;
}