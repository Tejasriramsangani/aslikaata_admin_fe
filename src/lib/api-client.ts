/**
 * ASLI KAATA Admin Operations API Client
 * Uses loopback for local development and the configured HTTPS API in production.
 */

const LOCAL_API_URL = 'http://localhost:4000/api/v1';
const LOCAL_SOCKET_URL = 'http://localhost:4000';
const PRODUCTION_API_URL = 'https://api.aslikaata.in/api/v1';

function configuredLoopbackUrl(value?: string): string | null {
  try {
    const url = new URL(value || '');
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

function normalizeApiBaseUrl(value: string): string {
  const base = value.trim().replace(/\/+$/, '').replace(/(?:\/api\/v1)+$/i, '');
  return `${base}/api/v1`;
}

const CONFIGURED_API_URL = normalizeApiBaseUrl(
  process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === 'development' ? LOCAL_API_URL : PRODUCTION_API_URL),
);
const LOCAL_CONFIGURED_API_URL = configuredLoopbackUrl(process.env.NEXT_PUBLIC_API_URL)
  ? normalizeApiBaseUrl(process.env.NEXT_PUBLIC_API_URL!)
  : null;
const LOCAL_CONFIGURED_SOCKET_URL = configuredLoopbackUrl(process.env.NEXT_PUBLIC_SOCKET_URL);

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    return LOCAL_CONFIGURED_API_URL || LOCAL_API_URL;
  }
  return CONFIGURED_API_URL;
};

export function getSocketBaseUrl(): string {
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    return LOCAL_CONFIGURED_SOCKET_URL || LOCAL_SOCKET_URL;
  }
  const configuredSocketUrl = process.env.NEXT_PUBLIC_SOCKET_URL?.trim();
  return (configuredSocketUrl || getApiBaseUrl()).replace(/(?:\/api\/v1)?\/?$/i, '');
}

export interface ApiResponse<T = any> {
  success: boolean;
  data: T;
  error?: string | null;
  timestamp?: string;
}

/**
 * The backend wraps errors as { error: { statusCode, message, details, path } }
 * (or a plain string). Always reduce that to a string so UIs can render it safely.
 */
function extractErrorMessage(json: any, status: number): string {
  const candidates = [json?.error, json?.message];
  for (const c of candidates) {
    if (typeof c === 'string' && c) return c;
    if (c && typeof c === 'object') {
      if (typeof c.message === 'string' && c.message) return c.message;
      if (Array.isArray(c.message) && c.message.length) return c.message.join(', ');
    }
  }
  return `HTTP ${status}`;
}

class AdminApiClient {
  private serviceLocationId = 'all';
  public setServiceLocation(id: string) { this.serviceLocationId = id; }

  private refreshPromise: Promise<string | null> | null = null;
  private tokenMutationVersion = 0;
  private readonly refreshLockName = 'aslikaata.admin.refresh.v1';

  private isTokenExpired(token: string): boolean {
    try {
      const base64Url = token.split('.')[1];
      if (!base64Url) return true;
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join(''),
      );
      const { exp } = JSON.parse(jsonPayload);
      if (typeof exp !== 'number' || !Number.isFinite(exp)) return true;
      return Date.now() >= exp * 1000 - 30000;
    } catch {
      return true;
    }
  }

  public getAccessToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('aslikaata_admin_access_token');
  }

  public setTokens(token: string, refreshToken?: string) {
    if (typeof window === 'undefined') return;
    this.tokenMutationVersion += 1;
    localStorage.setItem('aslikaata_admin_access_token', token);
    if (refreshToken) localStorage.setItem('aslikaata_admin_refresh_token', refreshToken);
  }

  public clearTokens() {
    if (typeof window === 'undefined') return;
    this.tokenMutationVersion += 1;
    localStorage.removeItem('aslikaata_admin_access_token');
    localStorage.removeItem('aslikaata_admin_refresh_token');
    localStorage.removeItem('aslikaata_admin_profile');
  }

  private expireSession(message = 'Your Admin session expired. Sign in again to continue.', version?: number, expectedRefreshToken?: string | null) {
    if (version !== undefined && version !== this.tokenMutationVersion) return;
    if (expectedRefreshToken !== undefined && localStorage.getItem('aslikaata_admin_refresh_token') !== expectedRefreshToken) return;
    this.clearTokens();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aslikaata:auth-expired', { detail: { message } }));
    }
  }

  /** The stored access token, renewed with the refresh token first if it has expired. */
  public async getValidAccessToken(): Promise<string | null> {
    const token = this.getAccessToken();
    if (token && !this.isTokenExpired(token)) return token;
    const refreshed = await this.acquireFreshToken();
    if (refreshed) return refreshed;
    const current = this.getAccessToken();
    return current === token ? token : current;
  }

  private newRefreshRequestId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
      const value = Math.floor(Math.random() * 16);
      return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
    });
  }

  private async withRefreshLock<T>(operation: () => Promise<T>): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return navigator.locks.request(this.refreshLockName, { mode: 'exclusive' }, operation);
    }
    const owner = this.newRefreshRequestId();
    const lockKey = `${this.refreshLockName}:lease`;
    try { void localStorage.getItem(lockKey); } catch { return operation(); }
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const now = Date.now();
      let held: { owner?: string; expiresAt?: number } | null = null;
      try { held = JSON.parse(localStorage.getItem(lockKey) || 'null'); } catch { held = null; }
      if (!held?.owner || !Number.isFinite(held.expiresAt) || (held.expiresAt || 0) <= now) {
        localStorage.setItem(lockKey, JSON.stringify({ owner, expiresAt: now + 20_000 }));
        let confirmed: { owner?: string } | null = null;
        try { confirmed = JSON.parse(localStorage.getItem(lockKey) || 'null'); } catch { confirmed = null; }
        if (confirmed?.owner === owner) {
          await new Promise((resolve) => setTimeout(resolve, 20));
          try {
            const latest = JSON.parse(localStorage.getItem(lockKey) || 'null');
            if (latest?.owner === owner) return await operation();
          } finally {
            try {
              const latest = JSON.parse(localStorage.getItem(lockKey) || 'null');
              if (latest?.owner === owner) localStorage.removeItem(lockKey);
            } catch { /* retry on the next refresh */ }
          }
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 35 + Math.floor(Math.random() * 35)));
    }
    return operation();
  }

  private async refreshRequestId(refreshToken: string): Promise<string> {
    const namespace = Uint8Array.from('6ba7b8119dad11d180b400c04fd430c8'.match(/../g) || [], (byte) => parseInt(byte, 16));
    const tokenBytes = new TextEncoder().encode(refreshToken);
    const input = new Uint8Array(namespace.length + tokenBytes.length);
    input.set(namespace);
    input.set(tokenBytes, namespace.length);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', input));
    digest[6] = (digest[6] & 0x0f) | 0x50;
    digest[8] = (digest[8] & 0x3f) | 0x80;
    const hex = Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  public async acquireFreshToken(observedAccessToken?: string): Promise<string | null> {
    if (this.refreshPromise) return this.refreshPromise;
    const pending = this.withRefreshLock(async () => {
      const version = this.tokenMutationVersion;
      let initialAccessToken: string | null = null;
      try {
        const accessToken = this.getAccessToken();
        initialAccessToken = accessToken;
        const currentRefreshToken = typeof window !== 'undefined' ? localStorage.getItem('aslikaata_admin_refresh_token') : null;
        if (observedAccessToken && accessToken && accessToken !== observedAccessToken) return accessToken;
        if (!observedAccessToken && accessToken && !this.isTokenExpired(accessToken)) return accessToken;
        const refreshToken =
          typeof window !== 'undefined'
            ? currentRefreshToken
            : null;
        if (!refreshToken) {
          this.expireSession(undefined, version, null);
          return null;
        }
        const requestId = await this.refreshRequestId(refreshToken);
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 15_000);
        let refreshRes: Response;
        try {
          refreshRes = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken, requestId }),
            signal: controller.signal,
          });
        } finally {
          window.clearTimeout(timeout);
        }
        const refreshData = await refreshRes.json().catch(() => ({}));
        const tokens = refreshData?.data || refreshData;
        if (refreshRes.ok && tokens?.accessToken && tokens?.refreshToken &&
            version === this.tokenMutationVersion && localStorage.getItem('aslikaata_admin_refresh_token') === refreshToken) {
          this.setTokens(tokens.accessToken, tokens.refreshToken);
          if (typeof window !== 'undefined') window.dispatchEvent(new Event('aslikaata:access-token-updated'));
          return tokens.accessToken;
        }
        if ([400, 401, 403].includes(refreshRes.status)) {
          this.expireSession(undefined, version, refreshToken);
        }
        // Network, timeout, 429, and 5xx failures retain the existing session.
      } catch {
        // Network error: keep the stored tokens so a backend restart does not log everyone out.
      }
      const current = this.getAccessToken();
      return current && current !== initialAccessToken ? current : null;
    });
    this.refreshPromise = pending;
    try { return await pending; }
    finally { if (this.refreshPromise === pending) this.refreshPromise = null; }
  }

  private async request<T = any>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    body?: any,
  ): Promise<ApiResponse<T>> {
    const isLoginEndpoint = endpoint.includes('/auth/admin/login');
    let token = this.getAccessToken();
    const hasRefreshToken = typeof window !== 'undefined' && Boolean(localStorage.getItem('aslikaata_admin_refresh_token'));
    const preflightRefreshAttempted = !isLoginEndpoint && hasRefreshToken && (!token || this.isTokenExpired(token));

    if (!isLoginEndpoint && (token && this.isTokenExpired(token) || !token && hasRefreshToken)) {
      const freshToken = await this.acquireFreshToken();
      token = freshToken || token;
    }

    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const inventoryRoute = /^\/admin\/operations\/(inward-pickups|inward-vouchers|pickup-receipts|yard-stock|yard-stock-movements|yards|yard-bins|inventory-dashboard|inventory-valuation|inventory-movement-report|inventory-detail-report|inventory-opening-baseline|yard-count-sessions|yard-count-assignees|yard-processing-batches|outward-dispatches|yard-reconciliations|yard-suppliers|yard-purchase-payments|yard-buyers|yard-sales|yard-sale-payments)(?:\/|\?|$)/.test(cleanEndpoint);
    let routedEndpoint = cleanEndpoint;
    if (inventoryRoute && method === 'GET' && this.serviceLocationId !== 'all') routedEndpoint += (cleanEndpoint.includes('?') ? '&' : '?') + 'divisionId=' + encodeURIComponent(this.serviceLocationId);
    if (inventoryRoute && method === 'POST' && body && !/^[a-f\d]{24}$/i.test(String(body.divisionId || ''))) {
      if (this.serviceLocationId === 'all') return { success: false, data: null as T, error: 'Choose a Service Location before recording inventory.' };
      body = { ...body, divisionId: this.serviceLocationId };
    }
    const url = `${getApiBaseUrl()}${routedEndpoint}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        cache: method === 'GET' ? 'no-store' : undefined,
      });

      const json = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401 && typeof window !== 'undefined' && !isLoginEndpoint && !preflightRefreshAttempted) {
          const freshToken = await this.acquireFreshToken(token || undefined);
          if (freshToken && method === 'GET') {
            headers['Authorization'] = `Bearer ${freshToken}`;
            const retryRes = await fetch(url, {
              method,
              headers,
              body: body ? JSON.stringify(body) : undefined,
              cache: method === 'GET' ? 'no-store' : undefined,
            });
            const retryJson = await retryRes.json().catch(() => ({}));
            if (retryRes.ok) {
              return {
                success: true,
                data: retryJson.data !== undefined ? retryJson.data : retryJson,
                error: null,
                timestamp: retryJson.timestamp || new Date().toISOString(),
              };
            }
          }
        }

        return {
          success: false,
          data: null as any,
          error: extractErrorMessage(json, response.status),
          timestamp: new Date().toISOString(),
        };
      }

      return {
        success: true,
        data: json.data !== undefined ? json.data : json,
        error: null,
        timestamp: json.timestamp || new Date().toISOString(),
      };
    } catch (err: any) {
      return {
        success: false,
        data: null as any,
        error: err.message || 'Network error connecting to ASLI KAATA Backend',
        timestamp: new Date().toISOString(),
      };
    }
  }

  public async getBlob(endpoint: string): Promise<Blob | null> {
    const url = `${getApiBaseUrl()}${endpoint}`;
    const headers = new Headers();
    const token = await this.getValidAccessToken();
    if (!token) return null;
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (this.serviceLocationId && this.serviceLocationId !== 'all') {
      headers.set('x-service-location-id', this.serviceLocationId);
    }
    try {
      let response = await fetch(url, { method: 'GET', headers, cache: 'no-store' });
      if (response.status === 401) {
        const freshToken = await this.acquireFreshToken(token);
        if (!freshToken) return null;
        headers.set('Authorization', `Bearer ${freshToken}`);
        response = await fetch(url, { method: 'GET', headers, cache: 'no-store' });
      }
      return response.ok ? await response.blob() : null;
    } catch {
      return null;
    }
  }

  public get<T = any>(endpoint: string) {
    return this.request<T>(endpoint, 'GET');
  }

  public post<T = any>(endpoint: string, body?: any) {
    return this.request<T>(endpoint, 'POST', body);
  }

  public patch<T = any>(endpoint: string, body?: any) {
    return this.request<T>(endpoint, 'PATCH', body);
  }

  public put<T = any>(endpoint: string, body?: any) {
    return this.request<T>(endpoint, 'PUT', body);
  }

  public delete<T = any>(endpoint: string) {
    return this.request<T>(endpoint, 'DELETE');
  }

  public async downloadCsv(endpoint: string): Promise<{ success: boolean; blob?: Blob; filename?: string; error?: string }> {
    const token = await this.getValidAccessToken();
    if (!token) return { success: false, error: 'Your Admin session has expired. Sign in again.' };
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const route = /^\/admin\/operations\/(inventory-detail-report|inventory-opening-baseline)(?:\/|\?|$)/.test(cleanEndpoint);
    const routedEndpoint = route && this.serviceLocationId !== 'all' && !/[?&]divisionId=/.test(cleanEndpoint)
      ? `${cleanEndpoint}${cleanEndpoint.includes('?') ? '&' : '?'}divisionId=${encodeURIComponent(this.serviceLocationId)}`
      : cleanEndpoint;
    try {
      const url = `${getApiBaseUrl()}${routedEndpoint}`;
      const headers = { Authorization: `Bearer ${token}`, Accept: 'text/csv' };
      let response = await fetch(url, { headers, cache: 'no-store' });
      if (response.status === 401) {
        const freshToken = await this.acquireFreshToken(token);
        if (!freshToken) return { success: false, error: 'The Admin session could not be renewed. Please retry when the connection is restored.' };
        headers.Authorization = `Bearer ${freshToken}`;
        response = await fetch(url, { headers, cache: 'no-store' });
      }
      if (!response.ok) {
        const json = await response.json().catch(() => ({}));
        return { success: false, error: extractErrorMessage(json, response.status) };
      }
      const disposition = response.headers.get('content-disposition') || '';
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || 'yard-inventory-report.csv';
      return { success: true, blob: await response.blob(), filename };
    } catch {
      return { success: false, error: 'Could not download the inventory report.' };
    }
  }

  public async recordSessionActivity(): Promise<ApiResponse<{ recorded: boolean }>> {
    return this.post('/auth/activity');
  }

  public async logout(): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('aslikaata_admin_refresh_token') : null;
    try {
      this.clearTokens();
    } catch {
      window.dispatchEvent(new CustomEvent('aslikaata:auth-expired', {
        detail: { message: 'This browser could not clear the Admin session. Close this tab and sign in again before continuing.' },
      }));
    }
    try {
      if (refreshToken) {
        await fetch(`${getApiBaseUrl()}/auth/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
          signal: controller.signal,
          cache: 'no-store',
        });
      }
    } catch {
      // Clear the local session even when logout cannot reach the server.
    } finally {
      clearTimeout(timeout);
      // Local storage was cleared before the network call, so a late refresh cannot resurrect this session.
    }
  }
}

export const adminApiClient = new AdminApiClient();
