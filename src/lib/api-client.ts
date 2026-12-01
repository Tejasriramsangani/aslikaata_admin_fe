/**
 * ASLI KAATA Admin Operations API Client
 * Uses loopback for local development and the configured HTTPS API in production.
 */

const LOCAL_API_URL = 'http://localhost:4000/api/v1';
const LOCAL_SOCKET_URL = 'http://localhost:4000';
const PRODUCTION_API_URL = 'https://api.aslikaata.in/api/v1';

function normalizeApiBaseUrl(value: string): string {
  const base = value.trim().replace(/\/+$/, '').replace(/(?:\/api\/v1)+$/i, '');
  return `${base}/api/v1`;
}

const CONFIGURED_API_URL = normalizeApiBaseUrl(
  process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === 'development' ? LOCAL_API_URL : PRODUCTION_API_URL),
);

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    return LOCAL_API_URL;
  }
  return CONFIGURED_API_URL;
};

export function getSocketBaseUrl(): string {
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
    return LOCAL_SOCKET_URL;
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
      if (!exp) return false;
      return Date.now() >= exp * 1000 - 30000;
    } catch {
      return false;
    }
  }

  public getAccessToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('aslikaata_admin_access_token');
  }

  public setTokens(token: string, refreshToken?: string) {
    if (typeof window === 'undefined') return;
    localStorage.setItem('aslikaata_admin_access_token', token);
    if (refreshToken) localStorage.setItem('aslikaata_admin_refresh_token', refreshToken);
  }

  public clearTokens() {
    if (typeof window === 'undefined') return;
    localStorage.removeItem('aslikaata_admin_access_token');
    localStorage.removeItem('aslikaata_admin_refresh_token');
    localStorage.removeItem('aslikaata_admin_profile');
  }

  /** The stored access token, renewed with the refresh token first if it has expired. */
  public async getValidAccessToken(): Promise<string | null> {
    const token = this.getAccessToken();
    if (token && !this.isTokenExpired(token)) return token;
    return this.acquireFreshToken();
  }

  public async acquireFreshToken(): Promise<string | null> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      try {
        const refreshToken =
          typeof window !== 'undefined'
            ? localStorage.getItem('aslikaata_admin_refresh_token')
            : null;
        if (!refreshToken) {
          this.clearTokens();
          return null;
        }
        const refreshRes = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        const refreshData = await refreshRes.json().catch(() => ({}));
        const tokens = refreshData?.data || refreshData;
        if (refreshRes.ok && tokens?.accessToken) {
          this.setTokens(tokens.accessToken, tokens.refreshToken || refreshToken);
          return tokens.accessToken;
        }
        // The refresh token was rejected (expired/revoked): the session is over.
        this.clearTokens();
      } catch {
        // Network error: keep the stored tokens so a backend restart does not log everyone out.
      } finally {
        this.refreshPromise = null;
      }
      return null;
    })();

    return this.refreshPromise;
  }

  private async request<T = any>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    body?: any,
  ): Promise<ApiResponse<T>> {
    const isLoginEndpoint = endpoint.includes('/auth/admin/login');
    let token = this.getAccessToken();

    if (!isLoginEndpoint && token && this.isTokenExpired(token)) {
      const freshToken = await this.acquireFreshToken();
      token = freshToken;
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
        if (response.status === 401 && typeof window !== 'undefined' && !isLoginEndpoint) {
          const freshToken = await this.acquireFreshToken();
          if (freshToken) {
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
    const token = this.getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (this.serviceLocationId && this.serviceLocationId !== 'all') {
      headers.set('x-service-location-id', this.serviceLocationId);
    }
    try {
      const response = await fetch(url, { method: 'GET', headers, cache: 'no-store' });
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
      const response = await fetch(`${getApiBaseUrl()}${routedEndpoint}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/csv' }, cache: 'no-store' });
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
}

export const adminApiClient = new AdminApiClient();
