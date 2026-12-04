/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function loadAdminApi(fetchImpl, sharedValues) {
  const sourcePath = path.join(__dirname, '..', 'src', 'lib', 'api-client.ts');
  const source = fs.readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
  const values = sharedValues || new Map([
    ['aslikaata_admin_access_token', 'old-access'],
    ['aslikaata_admin_refresh_token', 'old-refresh'],
    ['aslikaata_admin_profile', JSON.stringify({ userId: 'admin-user' })],
  ]);
  const localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
  const events = [];
  const moduleObject = { exports: {} };
  vm.runInNewContext(compiled, {
    module: moduleObject,
    exports: moduleObject.exports,
    process: { env: { NODE_ENV: 'production', NEXT_PUBLIC_API_URL: 'https://api.test/api/v1' } },
    window: { location: { hostname: 'admin.test' }, dispatchEvent: (event) => events.push(event.type), setTimeout, clearTimeout },
    localStorage,
    fetch: fetchImpl,
    Headers,
    FormData,
    Response,
    Event,
    atob,
    CustomEvent: class extends Event { constructor(type, options = {}) { super(type); this.detail = options.detail; } },
    AbortController,
    crypto: require('node:crypto').webcrypto,
    TextEncoder,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    console,
  }, { filename: sourcePath });
  return { adminApiClient: moduleObject.exports.adminApiClient, values, events };
}

const apiResponse = (status, data) => new Response(JSON.stringify({
  success: status >= 200 && status < 300,
  data,
  error: status >= 400 ? { message: 'Request rejected' } : null,
}), { status, headers: { 'Content-Type': 'application/json' } });

test('admin refresh shares an in-flight request and keeps tokens on transient 5xx failures', async (t) => {
  await t.test('single-flight token rotation', async () => {
    let refreshCalls = 0;
    const { adminApiClient, values } = loadAdminApi(async (url) => {
      assert.match(String(url), /\/auth\/refresh$/);
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return apiResponse(200, { accessToken: 'new-access', refreshToken: 'new-refresh' });
    });
    const [first, second] = await Promise.all([
      adminApiClient.acquireFreshToken(),
      adminApiClient.acquireFreshToken(),
    ]);
    assert.equal(refreshCalls, 1);
    assert.equal(first, 'new-access');
    assert.equal(second, 'new-access');
    assert.equal(values.get('aslikaata_admin_refresh_token'), 'new-refresh');
  });

  await t.test('expired access tokens restore silently through refresh rotation', async () => {
    let refreshCalls = 0;
    const { adminApiClient, values } = loadAdminApi(async () => {
      refreshCalls += 1;
      return apiResponse(200, { accessToken: 'restored-access', refreshToken: 'restored-refresh' });
    });
    adminApiClient.setTokens('header.e30.signature', 'old-refresh');
    assert.equal(await adminApiClient.getValidAccessToken(), 'restored-access');
    assert.equal(refreshCalls, 1);
    assert.equal(values.get('aslikaata_admin_refresh_token'), 'restored-refresh');
  });

  for (const status of [500, 503]) {
    await t.test(`HTTP ${status} preserves the admin session`, async () => {
      const { adminApiClient, values, events } = loadAdminApi(async () => apiResponse(status, null));
      assert.equal(await adminApiClient.acquireFreshToken(), null);
      assert.equal(values.get('aslikaata_admin_access_token'), 'old-access');
      assert.equal(values.get('aslikaata_admin_refresh_token'), 'old-refresh');
      assert.equal(values.has('aslikaata_admin_profile'), true);
      assert.equal(events.includes('aslikaata:auth-expired'), false);
    });
  }
});

test('independent Admin tabs converge on one refresh rotation', async () => {
  let refreshCalls = 0;
  const freshAccess = `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`;
  const sharedValues = new Map([
    ['aslikaata_admin_access_token', 'old-access'],
    ['aslikaata_admin_refresh_token', 'old-refresh'],
    ['aslikaata_admin_profile', JSON.stringify({ userId: 'admin-user' })],
  ]);
  const fetchImpl = async (url, init = {}) => {
    if (String(url).endsWith('/auth/refresh')) {
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 50));
      const request = JSON.parse(init.body);
      assert.match(request.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      return apiResponse(200, { accessToken: freshAccess, refreshToken: 'rotated-refresh' });
    }
    return apiResponse(200, {});
  };
  const firstTab = loadAdminApi(fetchImpl, sharedValues).adminApiClient;
  const secondTab = loadAdminApi(fetchImpl, sharedValues).adminApiClient;
  const [first, second] = await Promise.all([firstTab.acquireFreshToken(), secondTab.acquireFreshToken()]);
  assert.equal(refreshCalls, 1);
  assert.equal(first, freshAccess);
  assert.equal(second, freshAccess);
  assert.equal(sharedValues.get('aslikaata_admin_refresh_token'), 'rotated-refresh');
});

test('admin terminal refresh rejection clears local session and explicit logout calls server revocation', async (t) => {
  await t.test('terminal refresh rejection', async () => {
    const { adminApiClient, values, events } = loadAdminApi(async () => apiResponse(401, null));
    assert.equal(await adminApiClient.acquireFreshToken(), null);
    assert.equal(values.has('aslikaata_admin_access_token'), false);
    assert.equal(values.has('aslikaata_admin_refresh_token'), false);
    assert.equal(values.has('aslikaata_admin_profile'), false);
    assert.equal(events.includes('aslikaata:auth-expired'), true);
  });

  await t.test('explicit logout revokes before clearing local tokens', async () => {
    const calls = [];
    const { adminApiClient, values } = loadAdminApi(async (url, init = {}) => {
      calls.push({ url: String(url), method: init.method, authorization: new Headers(init.headers).get('Authorization'), body: init.body });
      return apiResponse(200, { loggedOut: true });
    });
    const validAccess = `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`;
    adminApiClient.setTokens(validAccess, 'old-refresh');
    await adminApiClient.logout();
    assert.equal(calls.some((call) => call.url.endsWith('/auth/revoke') && call.method === 'POST' && call.authorization === null && JSON.parse(call.body).refreshToken === 'old-refresh'), true);
    assert.equal(values.has('aslikaata_admin_access_token'), false);
    assert.equal(values.has('aslikaata_admin_refresh_token'), false);
  });
});

test('admin protected media requests rotate once after an authentication rejection', async () => {
  const calls = [];
  const { adminApiClient } = loadAdminApi(async (url, init = {}) => {
    const requestUrl = String(url);
    calls.push({ url: requestUrl, authorization: new Headers(init.headers).get('Authorization') });
    if (requestUrl.endsWith('/auth/refresh')) {
      return apiResponse(200, { accessToken: 'fresh-media-access', refreshToken: 'fresh-media-refresh' });
    }
    return calls.filter((call) => call.url.endsWith('/media')).length === 1
      ? apiResponse(401, null)
      : new Response('photo-bytes', { status: 200 });
  });
  const currentToken = `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`;
  adminApiClient.setTokens(currentToken, 'old-refresh');

  const blob = await adminApiClient.getBlob('/admin/pickups/pickup-1/media');

  assert.equal(await blob?.text(), 'photo-bytes');
  assert.equal(calls.filter((call) => call.url.endsWith('/auth/refresh')).length, 1);
  assert.equal(calls.filter((call) => call.url.endsWith('/media')).length, 2);
  assert.equal(calls.filter((call) => call.url.endsWith('/media'))[1]?.authorization, 'Bearer fresh-media-access');
});

test('admin refresh cannot overwrite a newer login or replay a protected write', async (t) => {
  const expiredAccess = `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 1 })).toString('base64url')}.signature`;
  await t.test('account switch wins over the old refresh response', async () => {
    let resolveRefresh;
    const { adminApiClient, values } = loadAdminApi((url) => String(url).endsWith('/auth/refresh')
      ? new Promise((resolve) => { resolveRefresh = resolve; })
      : apiResponse(200, {}));
    adminApiClient.setTokens(expiredAccess, 'old-refresh');
    const pending = adminApiClient.getValidAccessToken();
    for (let count = 0; count < 20 && !resolveRefresh; count += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    adminApiClient.setTokens('new-login-access', 'new-login-refresh');
    resolveRefresh(apiResponse(200, { accessToken: 'stale-access', refreshToken: 'stale-refresh' }));
    assert.equal(await pending, 'new-login-access');
    assert.equal(values.get('aslikaata_admin_access_token'), 'new-login-access');
    assert.equal(values.get('aslikaata_admin_refresh_token'), 'new-login-refresh');
  });

  await t.test('admin write is not replayed after renewal', async () => {
    const calls = [];
    const validAccess = `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`;
    const { adminApiClient } = loadAdminApi(async (url, init = {}) => {
      calls.push({ url: String(url), method: init.method });
      return String(url).endsWith('/auth/refresh')
        ? apiResponse(200, { accessToken: 'new-access', refreshToken: 'new-refresh' })
        : apiResponse(401, null);
    });
    adminApiClient.setTokens(validAccess, 'old-refresh');
    const result = await adminApiClient.post('/admin/operations/sensitive-action', { amount: 100 });
    assert.equal(result.success, false);
    assert.equal(calls.filter((call) => call.url.endsWith('/sensitive-action')).length, 1);
    assert.equal(calls.filter((call) => call.url.endsWith('/auth/refresh')).length, 1);
  });
});
