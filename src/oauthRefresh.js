'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\oauthRefresh.js
/// 役割: OAuth 2.1 アクセストークン（tdc_oat_*）自動リフレッシュ・ローテーション（tdc_ort_*）および RFC 7009 トークン失効（Revocation）ライフサイクル管理
/// 主要定義: 関数/コンポーネント: isOAuthAccessToken, isOAuthRefreshToken, isTokenExpiringSoon, validateTrustedHubOrigin, refreshOAuthAccessToken, revokeOAuthToken, resolveFreshBearerToken
/*** 重要要件・データ連動・セキュリティ制約: 認証トークンは信頼済み hub.crossea.info エンドポイント以外へ絶対に送出しない（SSRF防御・Fail-Closed） / リフレッシュトークンローテーション対応 / タイムアウト・秘匿情報非露出・サインアウト時ベストエフォート失効 ***/

const { DEFAULT_HUB_ORIGIN, resolveTrustedEndpoint } = require('./core');

const OAUTH_REFRESH_TOKEN_SECRET_KEY = 'crossea.ideOn.oauthRefreshToken';
const OAUTH_EXPIRES_AT_SECRET_KEY = 'crossea.ideOn.oauthExpiresAt';
const OAUTH_CLIENT_ID_SECRET_KEY = 'crossea.ideOn.oauthClientId';
const DEFAULT_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const TOKEN_REQUEST_TIMEOUT_MS = 8000;
const REVOKE_REQUEST_TIMEOUT_MS = 5000;

/**
 * Returns true for Crossea Shared Core OAuth 2.1 access tokens (`tdc_oat_*`),
 * distinct from long-lived API keys (`tdc_live_*`).
 * @param {unknown} token
 * @param {{ minLength?: number }} [opts]
 * @returns {boolean}
 */
function isOAuthAccessToken(token, { minLength = 10 } = {}) {
  const clean = String(token || '').trim();
  if (clean.length < minLength) return false;
  return clean.startsWith('tdc_oat_');
}

/**
 * Returns true for Crossea Shared Core OAuth 2.1 refresh tokens (`tdc_ort_*`).
 * @param {unknown} token
 * @param {{ minLength?: number }} [opts]
 * @returns {boolean}
 */
function isOAuthRefreshToken(token, { minLength = 10 } = {}) {
  const clean = String(token || '').trim();
  if (clean.length < minLength) return false;
  return clean.startsWith('tdc_ort_');
}

/**
 * Returns true when an OAuth access token is expired or within `bufferMs` of expiry.
 * Returns false when `expiresAtMs` is absent or non-positive (unknown expiry).
 * @param {number | string | null | undefined} expiresAtMs
 * @param {number} [bufferMs]
 * @param {number} [nowMs]
 * @returns {boolean}
 */
function isTokenExpiringSoon(
  expiresAtMs,
  bufferMs = DEFAULT_REFRESH_BUFFER_MS,
  nowMs = Date.now()
) {
  if (expiresAtMs === null || expiresAtMs === undefined || expiresAtMs === '') {
    return false;
  }
  const exp = Number(expiresAtMs);
  if (!Number.isFinite(exp) || exp <= 0) {
    return false;
  }
  const buf = Number.isFinite(Number(bufferMs)) ? Math.max(0, Number(bufferMs)) : DEFAULT_REFRESH_BUFFER_MS;
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  return now + buf >= exp;
}

/**
 * Strictly validate that a candidate Hub origin matches the trusted allowlist in `resolveTrustedEndpoint`.
 * Unlike `resolveTrustedEndpoint` (which falls back to DEFAULT_HUB_ORIGIN), this rejects untrusted
 * origins explicitly to prevent SSRF or token exfiltration when a non-empty origin is supplied.
 * @param {string | undefined | null} rawHubOrigin
 * @returns {{ ok: true, hubOrigin: string } | { ok: false, error: 'untrusted_hub_origin' }}
 */
function validateTrustedHubOrigin(rawHubOrigin) {
  if (rawHubOrigin === undefined || rawHubOrigin === null || String(rawHubOrigin).trim() === '') {
    return { ok: true, hubOrigin: DEFAULT_HUB_ORIGIN };
  }
  const candidate = String(rawHubOrigin).trim();
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'untrusted_hub_origin' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'untrusted_hub_origin' };
  }
  const resolved = resolveTrustedEndpoint(candidate);
  if (resolved.hubOrigin !== parsed.origin) {
    return { ok: false, error: 'untrusted_hub_origin' };
  }
  return { ok: true, hubOrigin: resolved.hubOrigin };
}

/**
 * Refresh an OAuth 2.1 access token via `POST {hubOrigin}/v1/oauth/token` with `grant_type=refresh_token`.
 * Supports OAuth 2.1 refresh token rotation (`tdc_ort_*` -> new `tdc_ort_*`).
 * Never throws; returns a structured result object without leaking secrets.
 *
 * @param {{
 *   hubOrigin?: string,
 *   refreshToken: string,
 *   clientId?: string,
 *   fetchFn?: typeof fetch,
 *   fetchImpl?: typeof fetch,
 *   nowMs?: number,
 * }} [params]
 */
async function refreshOAuthAccessToken({
  hubOrigin = DEFAULT_HUB_ORIGIN,
  refreshToken = '',
  clientId = '',
  fetchFn,
  fetchImpl,
  nowMs,
} = {}) {
  const originCheck = validateTrustedHubOrigin(hubOrigin);
  if (!originCheck.ok) {
    return {
      ok: false,
      accessToken: '',
      refreshToken: '',
      expiresIn: 0,
      expiresAtMs: 0,
      tokenType: '',
      scope: '',
      error: 'untrusted_hub_origin',
    };
  }

  const cleanRefresh = String(refreshToken || '').trim();
  if (!isOAuthRefreshToken(cleanRefresh)) {
    return {
      ok: false,
      accessToken: '',
      refreshToken: '',
      expiresIn: 0,
      expiresAtMs: 0,
      tokenType: '',
      scope: '',
      error: 'invalid_refresh_token',
    };
  }

  const doFetch = fetchFn || fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return {
      ok: false,
      accessToken: '',
      refreshToken: '',
      expiresIn: 0,
      expiresAtMs: 0,
      tokenType: '',
      scope: '',
      error: 'fetch_unavailable',
    };
  }

  const form = new URLSearchParams();
  form.set('grant_type', 'refresh_token');
  form.set('refresh_token', cleanRefresh);
  const cleanClientId = String(clientId || '').trim();
  if (cleanClientId) {
    form.set('client_id', cleanClientId);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TOKEN_REQUEST_TIMEOUT_MS);
  try {
    const res = await doFetch(`${originCheck.hubOrigin}/v1/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        accessToken: '',
        refreshToken: '',
        expiresIn: 0,
        expiresAtMs: 0,
        tokenType: '',
        scope: '',
        status: res.status,
        error: String(data?.error || data?.error_description || data?.detail || `http_${res.status}`),
      };
    }

    const accessToken = String(data?.access_token || data?.accessToken || '').trim();
    if (!isOAuthAccessToken(accessToken)) {
      return {
        ok: false,
        accessToken: '',
        refreshToken: '',
        expiresIn: 0,
        expiresAtMs: 0,
        tokenType: '',
        scope: '',
        error: 'invalid_access_token',
      };
    }

    const rawRotated = String(data?.refresh_token || data?.refreshToken || '').trim();
    const nextRefreshToken = isOAuthRefreshToken(rawRotated) ? rawRotated : cleanRefresh;
    const rawExpiresIn = Number(data?.expires_in ?? data?.expiresIn ?? 0);
    const expiresIn = Number.isFinite(rawExpiresIn) && rawExpiresIn > 0 ? Math.floor(rawExpiresIn) : 0;
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const expiresAtMs = expiresIn > 0 ? now + expiresIn * 1000 : 0;
    const tokenType = String(data?.token_type || data?.tokenType || 'Bearer');
    const scope = String(data?.scope || '');

    return {
      ok: true,
      accessToken,
      refreshToken: nextRefreshToken,
      expiresIn,
      expiresAtMs,
      tokenType,
      scope,
      error: null,
    };
  } catch {
    return {
      ok: false,
      accessToken: '',
      refreshToken: '',
      expiresIn: 0,
      expiresAtMs: 0,
      tokenType: '',
      scope: '',
      error: 'network_error',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Best-effort RFC 7009 token revocation (`POST {hubOrigin}/v1/oauth/revoke`).
 * Validates trusted Hub origin and OAuth token prefix (`tdc_oat_*` or `tdc_ort_*`).
 * Never throws on network or HTTP error.
 *
 * @param {{
 *   hubOrigin?: string,
 *   token: string,
 *   tokenTypeHint?: 'access_token' | 'refresh_token' | string,
 *   clientId?: string,
 *   fetchFn?: typeof fetch,
 *   fetchImpl?: typeof fetch,
 * }} [params]
 */
async function revokeOAuthToken({
  hubOrigin = DEFAULT_HUB_ORIGIN,
  token = '',
  tokenTypeHint = '',
  clientId = '',
  fetchFn,
  fetchImpl,
} = {}) {
  const originCheck = validateTrustedHubOrigin(hubOrigin);
  if (!originCheck.ok) {
    return { ok: false, status: 0, error: 'untrusted_hub_origin' };
  }

  const cleanToken = String(token || '').trim();
  if (!isOAuthAccessToken(cleanToken) && !isOAuthRefreshToken(cleanToken)) {
    return { ok: false, status: 0, error: 'invalid_token' };
  }

  const doFetch = fetchFn || fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return { ok: false, status: 0, error: 'fetch_unavailable' };
  }

  const form = new URLSearchParams();
  form.set('token', cleanToken);
  const cleanHint = String(tokenTypeHint || '').trim();
  if (cleanHint) {
    form.set('token_type_hint', cleanHint);
  }
  const cleanClientId = String(clientId || '').trim();
  if (cleanClientId) {
    form.set('client_id', cleanClientId);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REVOKE_REQUEST_TIMEOUT_MS);
  try {
    const res = await doFetch(`${originCheck.hubOrigin}/v1/oauth/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: controller.signal,
    });
    return {
      ok: Boolean(res && res.ok),
      status: Number(res && res.status) || 0,
    };
  } catch {
    return { ok: false, status: 0, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve a fresh Bearer token for Hub API calls:
 * - `tdc_live_*` long-lived API keys are returned immediately untouched (0 network calls).
 * - `tdc_oat_*` tokens not expiring soon are returned immediately untouched (unless `forceRefresh: true`).
 * - `tdc_oat_*` tokens expiring soon (or `forceRefresh: true`, e.g. HTTP 401 retry) with a valid
 *   `tdc_ort_*` refresh token call `refreshOAuthAccessToken`, invoke `onRefreshed(newTokens)`, and
 *   return the fresh access token.
 *
 * @param {{
 *   bearerToken?: string,
 *   refreshToken?: string,
 *   expiresAtMs?: number | string | null,
 *   clientId?: string,
 *   hubOrigin?: string,
 *   onRefreshed?: (tokens: {
 *     accessToken: string,
 *     refreshToken: string,
 *     expiresIn: number,
 *     expiresAtMs: number,
 *     tokenType: string,
 *     scope: string,
 *   }) => unknown | Promise<unknown>,
 *   fetchFn?: typeof fetch,
 *   fetchImpl?: typeof fetch,
 *   forceRefresh?: boolean,
 *   bufferMs?: number,
 *   nowMs?: number,
 * }} [params]
 */
async function resolveFreshBearerToken({
  bearerToken = '',
  refreshToken = '',
  expiresAtMs = 0,
  clientId = '',
  hubOrigin = DEFAULT_HUB_ORIGIN,
  onRefreshed,
  fetchFn,
  fetchImpl,
  forceRefresh = false,
  bufferMs = DEFAULT_REFRESH_BUFFER_MS,
  nowMs,
} = {}) {
  const cleanBearer = String(bearerToken || '').trim();
  const cleanRefresh = String(refreshToken || '').trim();

  if (!cleanBearer) {
    return {
      ok: false,
      bearerToken: '',
      refreshed: false,
      error: 'missing_token',
    };
  }

  // Long-lived scoped API keys (`tdc_live_*`) never require OAuth refresh
  if (cleanBearer.startsWith('tdc_live_')) {
    return {
      ok: true,
      bearerToken: cleanBearer,
      refreshed: false,
      error: null,
    };
  }

  if (!isOAuthAccessToken(cleanBearer)) {
    return {
      ok: false,
      bearerToken: cleanBearer,
      refreshed: false,
      error: 'invalid_token',
    };
  }

  const expiringSoon = isTokenExpiringSoon(expiresAtMs, bufferMs, nowMs);
  if (!forceRefresh && !expiringSoon) {
    return {
      ok: true,
      bearerToken: cleanBearer,
      refreshed: false,
      expiresAtMs: Number(expiresAtMs) || 0,
      error: null,
    };
  }

  if (!isOAuthRefreshToken(cleanRefresh)) {
    return {
      ok: false,
      bearerToken: cleanBearer,
      refreshed: false,
      error: 'missing_refresh_token',
    };
  }

  const refreshed = await refreshOAuthAccessToken({
    hubOrigin,
    refreshToken: cleanRefresh,
    clientId,
    fetchFn,
    fetchImpl,
    nowMs,
  });

  if (!refreshed.ok || !refreshed.accessToken) {
    return {
      ok: false,
      bearerToken: cleanBearer,
      refreshed: false,
      status: refreshed.status,
      error: refreshed.error || 'refresh_failed',
    };
  }

  if (typeof onRefreshed === 'function') {
    await onRefreshed({
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresIn: refreshed.expiresIn,
      expiresAtMs: refreshed.expiresAtMs,
      tokenType: refreshed.tokenType,
      scope: refreshed.scope,
    });
  }

  return {
    ok: true,
    bearerToken: refreshed.accessToken,
    refreshed: true,
    refreshToken: refreshed.refreshToken,
    expiresIn: refreshed.expiresIn,
    expiresAtMs: refreshed.expiresAtMs,
    tokenType: refreshed.tokenType,
    scope: refreshed.scope,
    error: null,
  };
}

module.exports = {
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
};
