/**
 * One way to call the app's own server that never throws. On static hosting
 * (Cloudflare Pages) there is no API: the host answers every path with
 * index.html, which reads here as «no API» (null), not as an error. Callers
 * then fall back to what works on this device and say so plainly.
 */
import { appEnv } from '../lib/config/env';
import { authHeaders } from '../lib/authToken';

export const SOFT_API_TIMEOUT_MS = 4000;

export interface SoftResponse {
  status: number;
  body: unknown;
}

export function apiUrl(path: string): string {
  return `${appEnv.apiBaseUrl.replace(/\/$/, '')}${path}`;
}

export async function softCall(path: string, init: RequestInit = {}, timeoutMs = SOFT_API_TIMEOUT_MS): Promise<SoftResponse | null> {
  if (typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(path), { ...init, signal: controller.signal });
    const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
    if (!isJson) return null;
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const jsonInit = (body: unknown, extra: Record<string, string> = {}): RequestInit => ({
  headers: { 'Content-Type': 'application/json', ...extra },
  body: JSON.stringify(body),
});

/**
 * Who is asking: the signed-in user's ID token, or — in demo mode, where there
 * is no account — the demo id. The server only honours the demo id outside
 * production (see server.ts, «Ξανά μαζί»).
 */
export async function identityHeaders(demoUserId: string | undefined): Promise<Record<string, string>> {
  const auth = await authHeaders();
  if (auth.Authorization) return auth;
  return demoUserId ? { 'X-Demo-User': demoUserId } : {};
}
