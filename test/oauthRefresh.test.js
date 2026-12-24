'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { DEFAULT_HUB_ORIGIN, exchangeAuthCode } = require('../src/core');
const {
  OAUTH_REFRESH_TOKEN_SECRET_KEY,
  OAUTH_EXPIRES_AT_SECRET_KEY,
  OAUTH_CLIENT_ID_SECRET_KEY,
  DEFAULT_REFRESH_BUFFER_MS,
  isOAuthAccessToken,
  isOAuthRefreshToken,
  isTokenExpiringSoon,
  validateTrustedHubOrigin,
  refreshOAuthAccessToken,
  revokeOAuthToken,
  resolveFreshBearerToken,
} = require('../src/oauthRefresh');

test('token classifiers distinguish tdc_oat_*, tdc_ort_*, and tdc_live_* accurately', () => {
  assert.equal(isOAuthAccessToken('tdc_oat_access_token_123456'), true);
  assert.equal(isOAuthAccessToken('tdc_live_static_key_123456'), false);
  assert.equal(isOAuthAccessToken('tdc_ort_refresh_token_123456'), false);
  assert.equal(isOAuthAccessToken('tdc_oat_'), false);
  assert.equal(isOAuthAccessToken(''), false);

  assert.equal(isOAuthRefreshToken('tdc_ort_refresh_token_123456'), true);
  assert.equal(isOAuthRefreshToken('tdc_oat_access_token_123456'), false);
  assert.equal(isOAuthRefreshToken('tdc_live_static_key_123456'), false);
  assert.equal(isOAuthRefreshToken('tdc_ort_'), false);
  assert.equal(isOAuthRefreshToken(null), false);

  const now = 1_750_000_000_000;
  assert.equal(DEFAULT_REFRESH_BUFFER_MS, 5 * 60 * 1000);
  assert.equal(isTokenExpiringSoon(now + 10 * 60 * 1000, DEFAULT_REFRESH_BUFFER_MS, now), false);
  assert.equal(isTokenExpiringSoon(now + 5 * 60 * 1000, DEFAULT_REFRESH_BUFFER_MS, now), true);
  assert.equal(isTokenExpiringSoon(now + 2 * 60 * 1000, DEFAULT_REFRESH_BUFFER_MS, now), true);
  assert.equal(isTokenExpiringSoon(now - 1000, DEFAULT_REFRESH_BUFFER_MS, now), true);
  assert.equal(isTokenExpiringSoon(null, DEFAULT_REFRESH_BUFFER_MS, now), false);
  assert.equal(isTokenExpiringSoon(0, DEFAULT_REFRESH_BUFFER_MS, now), false);
  assert.equal(isTokenExpiringSoon('', DEFAULT_REFRESH_BUFFER_MS, now), false);
});

test('tdc_live_* long-lived API keys pass through resolveFreshBearerToken with 0 network calls', async () => {
  let fetchCalls = 0;
  let callbackCalls = 0;
  const fetchFn = async () => {
    fetchCalls += 1;
    throw new Error('fetch should never be invoked for tdc_live_*');
  };

  const normal = await resolveFreshBearerToken({
    bearerToken: 'tdc_live_long_lived_key_abcdef',
    refreshToken: 'tdc_ort_unused_refresh_123456',
    expiresAtMs: Date.now() - 60_000,
    hubOrigin: DEFAULT_HUB_ORIGIN,
    onRefreshed: () => {
      callbackCalls += 1;
    },
    fetchFn,
  });
  assert.deepEqual(normal, {
    ok: true,
    bearerToken: 'tdc_live_long_lived_key_abcdef',
    refreshed: false,
    error: null,
  });

  const forced = await resolveFreshBearerToken({
    bearerToken: 'tdc_live_long_lived_key_abcdef',
    refreshToken: 'tdc_ort_unused_refresh_123456',
    forceRefresh: true,
    hubOrigin: DEFAULT_HUB_ORIGIN,
    onRefreshed: () => {
      callbackCalls += 1;
    },
    fetchFn,
  });
  assert.equal(forced.ok, true);
  assert.equal(forced.bearerToken, 'tdc_live_long_lived_key_abcdef');
  assert.equal(forced.refreshed, false);
  assert.equal(fetchCalls, 0);
  assert.equal(callbackCalls, 0);
});

test('tdc_oat_* valid non-expiring token passes through resolveFreshBearerToken with 0 network calls', async () => {
  const now = 1_750_000_000_000;
  let fetchCalls = 0;
  let refreshedCalled = false;

  const res = await resolveFreshBearerToken({
    bearerToken: 'tdc_oat_valid_fresh_token_123456',
    refreshToken: 'tdc_ort_valid_refresh_token_123456',
    expiresAtMs: now + 30 * 60 * 1000,
    clientId: 'crossea-vscode',
    hubOrigin: DEFAULT_HUB_ORIGIN,
    nowMs: now,
    onRefreshed: () => {
      refreshedCalled = true;
    },
    fetchFn: async () => {
      fetchCalls += 1;
      throw new Error('should not fetch while token has 30 minutes left');
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.bearerToken, 'tdc_oat_valid_fresh_token_123456');
  assert.equal(res.refreshed, false);
  assert.equal(fetchCalls, 0);
  assert.equal(refreshedCalled, false);
});

test('tdc_oat_* expiring soon auto-refreshes with tdc_ort_* rotation and invokes onRefreshed callback', async () => {
  const now = 1_750_000_000_000;
  let capturedReq = null;
  let persistedPayload = null;

  const res = await resolveFreshBearerToken({
    bearerToken: 'tdc_oat_expiring_access_123456',
    refreshToken: 'tdc_ort_old_refresh_token_111111',
    expiresAtMs: now + 2 * 60 * 1000, // 2 min left (< 5 min buffer)
    clientId: 'crossea-ide-vscode',
    hubOrigin: DEFAULT_HUB_ORIGIN,
    nowMs: now,
    onRefreshed: async (tokens) => {
      persistedPayload = tokens;
    },
    fetchFn: async (url, init) => {
      capturedReq = {
        url: String(url),
        method: init.method,
        headers: init.headers,
        body: String(init.body),
      };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'tdc_oat_rotated_access_999999',
          refresh_token: 'tdc_ort_rotated_refresh_222222',
          expires_in: 3600,
          token_type: 'Bearer',
          scope: 'mcp:tools profile:read',
        }),
      };
    },
  });

  assert.equal(capturedReq.url, 'https://hub.crossea.info/v1/oauth/token');
  assert.equal(capturedReq.method, 'POST');
  assert.equal(capturedReq.headers['Content-Type'], 'application/x-www-form-urlencoded');
  const params = new URLSearchParams(capturedReq.body);
  assert.equal(params.get('grant_type'), 'refresh_token');
  assert.equal(params.get('refresh_token'), 'tdc_ort_old_refresh_token_111111');
  assert.equal(params.get('client_id'), 'crossea-ide-vscode');

  assert.equal(res.ok, true);
  assert.equal(res.refreshed, true);
  assert.equal(res.bearerToken, 'tdc_oat_rotated_access_999999');
  assert.equal(res.refreshToken, 'tdc_ort_rotated_refresh_222222');
  assert.equal(res.expiresIn, 3600);
  assert.equal(res.expiresAtMs, now + 3600 * 1000);
  assert.equal(res.tokenType, 'Bearer');
  assert.equal(res.scope, 'mcp:tools profile:read');

  assert.deepEqual(persistedPayload, {
    accessToken: 'tdc_oat_rotated_access_999999',
    refreshToken: 'tdc_ort_rotated_refresh_222222',
    expiresIn: 3600,
    expiresAtMs: now + 3600 * 1000,
    tokenType: 'Bearer',
    scope: 'mcp:tools profile:read',
  });
});

test('forceRefresh triggers OAuth refresh on HTTP 401 retry even when expiresAtMs is far in the future', async () => {
  const now = 1_750_000_000_000;
  let onRefreshedCount = 0;

  const res = await resolveFreshBearerToken({
    bearerToken: 'tdc_oat_revoked_early_123456',
    refreshToken: 'tdc_ort_active_refresh_123456',
    expiresAtMs: now + 45 * 60 * 1000,
    hubOrigin: 'http://127.0.0.1:8080',
    forceRefresh: true,
    nowMs: now,
    onRefreshed: () => {
      onRefreshedCount += 1;
    },
    fetchFn: async (url) => {
      assert.equal(String(url), 'http://127.0.0.1:8080/v1/oauth/token');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'tdc_oat_fresh_after_401_999999',
          // Omit refresh_token to verify fallback to existing refresh token
          expires_in: 1800,
        }),
      };
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.refreshed, true);
  assert.equal(res.bearerToken, 'tdc_oat_fresh_after_401_999999');
  assert.equal(res.refreshToken, 'tdc_ort_active_refresh_123456');
  assert.equal(res.expiresAtMs, now + 1800 * 1000);
  assert.equal(onRefreshedCount, 1);

  // When refresh token is missing during forceRefresh, fail cleanly without calling fetch
  const noRefresh = await resolveFreshBearerToken({
    bearerToken: 'tdc_oat_revoked_early_123456',
    refreshToken: '',
    forceRefresh: true,
    hubOrigin: DEFAULT_HUB_ORIGIN,
    fetchFn: async () => {
      throw new Error('should not fetch without refresh token');
    },
  });
  assert.equal(noRefresh.ok, false);
  assert.equal(noRefresh.refreshed, false);
  assert.equal(noRefresh.error, 'missing_refresh_token');
});

test('untrusted hubOrigin is strictly rejected (SSRF defense) across refresh, revoke, and resolve', async () => {
  const untrustedOrigins = [
    'https://evil.example',
    'https://hub.crossea.info.attacker.test',
    'http://hub.crossea.info',
    'https://user:pass@hub.crossea.info',
    'javascript:alert(1)',
    'not-a-valid-url',
  ];

  let fetchCalls = 0;
  const spyFetch = async () => {
    fetchCalls += 1;
    return { ok: true, status: 200, json: async () => ({}) };
  };

  for (const badOrigin of untrustedOrigins) {
    assert.deepEqual(validateTrustedHubOrigin(badOrigin), {
      ok: false,
      error: 'untrusted_hub_origin',
    });

    const refRes = await refreshOAuthAccessToken({
      hubOrigin: badOrigin,
      refreshToken: 'tdc_ort_valid_refresh_123456',
      fetchFn: spyFetch,
    });
    assert.equal(refRes.ok, false);
    assert.equal(refRes.error, 'untrusted_hub_origin');

    const revRes = await revokeOAuthToken({
      hubOrigin: badOrigin,
      token: 'tdc_oat_valid_access_123456',
      tokenTypeHint: 'access_token',
      fetchFn: spyFetch,
    });
    assert.equal(revRes.ok, false);
    assert.equal(revRes.status, 0);
    assert.equal(revRes.error, 'untrusted_hub_origin');

    const resFresh = await resolveFreshBearerToken({
      bearerToken: 'tdc_oat_expiring_access_123456',
      refreshToken: 'tdc_ort_valid_refresh_123456',
      forceRefresh: true,
      hubOrigin: badOrigin,
      fetchFn: spyFetch,
    });
    assert.equal(resFresh.ok, false);
    assert.equal(resFresh.refreshed, false);
    assert.equal(resFresh.error, 'untrusted_hub_origin');
  }

  assert.equal(fetchCalls, 0, 'Untrusted origins must never trigger any network call');
});

test('revokeOAuthToken sends RFC 7009 form payload and never throws on network errors', async () => {
  let captured = null;
  const okRes = await revokeOAuthToken({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    token: 'tdc_ort_refresh_to_revoke_123456',
    tokenTypeHint: 'refresh_token',
    clientId: 'crossea-vscode',
    fetchFn: async (url, init) => {
      captured = {
        url: String(url),
        method: init.method,
        headers: init.headers,
        body: String(init.body),
      };
      return { ok: true, status: 200 };
    },
  });

  assert.deepEqual(okRes, { ok: true, status: 200 });
  assert.equal(captured.url, 'https://hub.crossea.info/v1/oauth/revoke');
  assert.equal(captured.method, 'POST');
  assert.equal(captured.headers['Content-Type'], 'application/x-www-form-urlencoded');
  const params = new URLSearchParams(captured.body);
  assert.equal(params.get('token'), 'tdc_ort_refresh_to_revoke_123456');
  assert.equal(params.get('token_type_hint'), 'refresh_token');
  assert.equal(params.get('client_id'), 'crossea-vscode');

  // Best-effort resilience: network throws must resolve cleanly without throwing
  const netFail = await revokeOAuthToken({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    token: 'tdc_oat_access_to_revoke_123456',
    tokenTypeHint: 'access_token',
    fetchFn: async () => {
      throw new Error('ECONNRESET');
    },
  });
  assert.equal(netFail.ok, false);
  assert.equal(netFail.status, 0);
  assert.equal(netFail.error, 'network_error');

  // Non-OAuth tdc_live_* keys must not be sent to /v1/oauth/revoke
  let liveFetchCalled = false;
  const liveRejected = await revokeOAuthToken({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    token: 'tdc_live_static_key_123456',
    fetchFn: async () => {
      liveFetchCalled = true;
      return { ok: true, status: 200 };
    },
  });
  assert.equal(liveRejected.ok, false);
  assert.equal(liveRejected.error, 'invalid_token');
  assert.equal(liveFetchCalled, false);
});

test('exchangeAuthCode surfaces OAuth 2.1 refresh_token/expires_in/client_id and extension wiring is intact', async () => {
  const sampleCode = 'idec_oauth21refreshcode0123456789abcdef';
  const ex = await exchangeAuthCode({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    code: sampleCode,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        access_token: 'tdc_oat_exchanged_access_123456',
        refresh_token: 'tdc_ort_exchanged_refresh_123456',
        expires_in: 3600,
        client_id: 'crossea-vscode',
        token_type: 'Bearer',
        scopes: ['mcp:tools'],
      }),
    }),
  });
  assert.equal(ex.ok, true);
  assert.equal(ex.apiKey, 'tdc_oat_exchanged_access_123456');
  assert.equal(ex.refreshToken, 'tdc_ort_exchanged_refresh_123456');
  assert.equal(ex.expiresIn, 3600);
  assert.ok(ex.expiresAtMs > Date.now());
  assert.equal(ex.clientId, 'crossea-vscode');

  // Verify SecretStorage key constants & wiring in extension.js, package.json, and package-vsix.mjs
  assert.equal(OAUTH_REFRESH_TOKEN_SECRET_KEY, 'crossea.ideOn.oauthRefreshToken');
  assert.equal(OAUTH_EXPIRES_AT_SECRET_KEY, 'crossea.ideOn.oauthExpiresAt');
  assert.equal(OAUTH_CLIENT_ID_SECRET_KEY, 'crossea.ideOn.oauthClientId');

  const root = path.join(__dirname, '..');
  const extSrc = fs.readFileSync(path.join(root, 'src', 'extension.js'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const vsixSrc = fs.readFileSync(path.join(root, 'scripts', 'package-vsix.mjs'), 'utf8');

  assert.match(extSrc, /require\('\.\/oauthRefresh'\)/);
  assert.match(extSrc, /resolveFreshBearerToken/);
  assert.match(extSrc, /revokeOAuthToken/);
  assert.match(extSrc, /OAUTH_REFRESH_TOKEN_SECRET_KEY/);
  assert.match(extSrc, /OAUTH_EXPIRES_AT_SECRET_KEY/);
  assert.match(extSrc, /OAUTH_CLIENT_ID_SECRET_KEY/);
  assert.match(pkgJson.scripts.check, /node --check src\/oauthRefresh\.js/);
  assert.match(vsixSrc, /'src\/oauthRefresh\.js'/);
});
