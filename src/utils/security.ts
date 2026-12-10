/**
 * Client-side Administrator session token helpers.
 *
 * Authentication tokens are issued by the backend via HMAC-SHA256 signed cookies
 * (HttpOnly) and held strictly in-memory for Bearer headers (never persisted in
 * localStorage/sessionStorage and no default credentials exist client-side).
 */

let inMemoryAdminSessionToken: string | null = null;

export function setAdminSessionToken(token: string | null): void {
  inMemoryAdminSessionToken = token && token.trim() ? token.trim() : null;
}

export function clearAdminSessionToken(): void {
  inMemoryAdminSessionToken = null;
}

export function getAdminAuthToken(): string {
  return inMemoryAdminSessionToken || '';
}

export function getAdminAuthHeaders(): Record<string, string> {
  const token = getAdminAuthToken();
  if (!token) return {};
  return {
    Authorization: `Bearer ${token}`,
    'X-Admin-Auth': token,
  };
}
