'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\core.js
/// 役割: vscode-extension\src\core.js モジュール（担当領域: 課金・クレジット精算・認証・OAuth・セッション・テナント隔離・署名検証(CUP/HMAC)・外部API・Webhook・HTTP通信）
/// 主要定義: 関数/コンポーネント: normalizePreset, normalizeTrainingLevel, normalizeTrainingFocus, normalizeRecentActivity, resolveTrustedEndpoint, buildPortalUrls, createAuthStateManager, prune
/*** 重要要件・データ連動・セキュリティ制約: 課金/残高操作は Fail-Closed・冪等性・監査ログ整合を維持 / 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***/

const crypto = require('node:crypto');
const { getMessages } = require('./i18n');

const DEFAULT_ENDPOINT = 'https://hub.crossea.info/v1/ide-on/mcp';
const DEFAULT_HUB_ORIGIN = 'https://hub.crossea.info';
const GUIDE_URL = 'https://www.crossea.info/site/ide-on';
const SECRET_STORAGE_KEY = 'crosseaIdeOn.apiKey';
const AUTH_STATE_TTL_MS = 10 * 60 * 1000;
const AUTH_EXCHANGE_CODE_PATTERN = /^idec_[A-Za-z0-9_-]{24,128}$/;

/**
 * Validate whether a Bearer token is a Crossea scoped API key (`tdc_live_*`)
 * or a Shared Core OAuth 2.1 access token (`tdc_oat_*`).
 * @param {unknown} rawToken
 * @param {{ minLength?: number }} [opts]
 * @returns {boolean}
 */
function isCrosseaBearerToken(rawToken, { minLength = 10 } = {}) {
  const token = String(rawToken || '').trim();
  if (token.length < minLength) return false;
  return token.startsWith('tdc_live_') || token.startsWith('tdc_oat_');
}

const VALID_PRESETS = ['balanced', 'web_craft', 'mobile_app', 'native_game', 'ai_gemini4'];
const VALID_PRESET_SET = new Set(VALID_PRESETS);
const VALID_TRAINING_LEVELS = ['beginner', 'student', 'new_hire'];
const VALID_TRAINING_LEVEL_SET = new Set(VALID_TRAINING_LEVELS);
const VALID_TRAINING_FOCUSES = [
  'all',
  'ideation_plan',
  'pm_management',
  'engineer_code',
  'design_ux_content',
  'qa_security',
  'ship_growth_ops',
];
const VALID_TRAINING_FOCUS_SET = new Set(VALID_TRAINING_FOCUSES);
const COUPON_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;

const TRUSTED_HOSTS = new Set([
  'hub.crossea.info',
  'tool.crossea.info',
  'crossea-tool-console.web.app',
  'localhost',
  '127.0.0.1',
]);

/**
 * Normalize a preset identifier against the supported preset allowlist.
 * @param {string | undefined | null} rawPreset
 * @param {string | null} [fallback]
 * @returns {string | null}
 */
function normalizePreset(rawPreset, fallback = 'balanced') {
  const raw = String(rawPreset || '').trim().toLowerCase();
  const clean = raw === 'native_systems' ? 'native_game' : raw;
  if (VALID_PRESET_SET.has(clean)) {
    return clean;
  }
  return fallback;
}

/**
 * Normalize a training audience level identifier against the supported allowlist.
 * @param {string | undefined | null} rawLevel
 * @param {string | null} [fallback]
 * @returns {string | null}
 */
function normalizeTrainingLevel(rawLevel, fallback = 'beginner') {
  const raw = String(rawLevel || '').trim().toLowerCase();
  const clean = raw === 'new-hire' || raw === 'newhire' ? 'new_hire' : raw;
  if (VALID_TRAINING_LEVEL_SET.has(clean)) {
    return clean;
  }
  return fallback;
}

/**
 * Normalize a training focus lens identifier against the 7 Crossea Series domains.
 * @param {string | undefined | null} rawFocus
 * @param {string | null} [fallback]
 * @returns {string | null}
 */
const TRAINING_FOCUS_ALIASES = {
  all: 'all',
  full: 'all',
  overview: 'all',
  ideation: 'ideation_plan',
  idea: 'ideation_plan',
  plan: 'ideation_plan',
  planning: 'ideation_plan',
  pm: 'pm_management',
  management: 'pm_management',
  wbs: 'pm_management',
  code: 'engineer_code',
  eng: 'engineer_code',
  engineer: 'engineer_code',
  dev: 'engineer_code',
  design: 'design_ux_content',
  ux: 'design_ux_content',
  ui: 'design_ux_content',
  content: 'design_ux_content',
  qa: 'qa_security',
  test: 'qa_security',
  security: 'qa_security',
  sec: 'qa_security',
  ship: 'ship_growth_ops',
  ops: 'ship_growth_ops',
  deploy: 'ship_growth_ops',
  growth: 'ship_growth_ops',
  db: 'ship_growth_ops',
};

function normalizeTrainingFocus(rawFocus, fallback = 'all') {
  const clean = String(rawFocus || '').trim().toLowerCase().replaceAll('-', '_');
  if (VALID_TRAINING_FOCUS_SET.has(clean)) {
    return clean;
  }
  if (Object.prototype.hasOwnProperty.call(TRAINING_FOCUS_ALIASES, clean)) {
    return TRAINING_FOCUS_ALIASES[clean];
  }
  return fallback;
}

/**
 * Normalize up to 5 recent activity entries returned by Crossea Hub.
 * @param {unknown} rawList
 * @returns {Array<{ id: string, toolName: string, credits: number, bonusCredits: number, tokens: number, timestamp: string, status: string }>}
 */
function normalizeRecentActivity(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object')
    .slice(0, 5)
    .map((item, idx) => {
      const credits = Number.isFinite(Number(item.credits)) ? Number(item.credits) : 0;
      const bonusCredits = Number.isFinite(Number(item.bonusCredits))
        ? Math.max(0, Number(item.bonusCredits))
        : credits < 0
          ? Math.abs(credits)
          : 0;
      const tokens = Number.isFinite(Number(item.tokens))
        ? Math.max(0, Math.round(Number(item.tokens)))
        : 0;
      return {
        id: String(item.id || `act_${idx + 1}`),
        toolName: String(item.toolName || item.tool || 'crossea_tool'),
        credits,
        bonusCredits,
        tokens,
        timestamp: String(item.timestamp || item.createdAt || ''),
        status: String(item.status || 'ok'),
      };
    });
}

/**
 * Validate and normalize the configured Crossea IDE-ON MCP endpoint.
 * Prevents exfiltration of Bearer tokens to arbitrary workspace-configured hosts.
 * @param {string | undefined} rawUrl
 * @returns {{ endpointUrl: string, hubOrigin: string }}
 */
function resolveTrustedEndpoint(rawUrl) {
  const candidate = String(rawUrl || DEFAULT_ENDPOINT).trim() || DEFAULT_ENDPOINT;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { endpointUrl: DEFAULT_ENDPOINT, hubOrigin: DEFAULT_HUB_ORIGIN };
  }
  const host = (parsed.hostname || '').toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (!TRUSTED_HOSTS.has(host)) {
    return { endpointUrl: DEFAULT_ENDPOINT, hubOrigin: DEFAULT_HUB_ORIGIN };
  }
  if (!isLocal && parsed.protocol !== 'https:') {
    return { endpointUrl: DEFAULT_ENDPOINT, hubOrigin: DEFAULT_HUB_ORIGIN };
  }
  if (isLocal && parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { endpointUrl: DEFAULT_ENDPOINT, hubOrigin: DEFAULT_HUB_ORIGIN };
  }
  if (parsed.username || parsed.password) {
    return { endpointUrl: DEFAULT_ENDPOINT, hubOrigin: DEFAULT_HUB_ORIGIN };
  }
  const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/$/, '') : '/v1/ide-on/mcp';
  return {
    endpointUrl: `${parsed.origin}${cleanPath}`,
    hubOrigin: parsed.origin,
  };
}

/**
 * Build contextual URLs for IDE-ON portal, pricing/top-up, and setup guide.
 * @param {string} hubOrigin
 * @param {{ reason?: string, requiredTier?: string }} [opts]
 */
function buildPortalUrls(hubOrigin, opts = {}) {
  const origin = String(hubOrigin || DEFAULT_HUB_ORIGIN).replace(/\/$/, '');
  const params = new URLSearchParams({ from: 'crossea-ide-on' });
  if (opts.reason) params.set('reason', String(opts.reason));
  if (opts.requiredTier) params.set('required', String(opts.requiredTier));
  return {
    setupHubUrl: `${origin}/ide-on`,
    pricingUrl: `${origin}/pricing?${params.toString()}`,
    topUpUrl: `${origin}/pricing?${params.toString()}#topup-heading`,
    billingPortalUrl: `${origin}/`,
    sharedBillingAdminUrl: `${origin}/billing/team`,
    guideUrl: GUIDE_URL,
    commandsUrl: `${GUIDE_URL}#commands`,
  };
}

/**
 * Create an in-memory cryptographic state nonce store with TTL for 1-click browser sign-in.
 * @param {{ ttlMs?: number }} [opts]
 */
function createAuthStateManager({ ttlMs = AUTH_STATE_TTL_MS } = {}) {
  const pendingAuthStates = new Map();

  function prune(now) {
    for (const [key, expiresAt] of pendingAuthStates.entries()) {
      if (expiresAt < now) {
        pendingAuthStates.delete(key);
      }
    }
  }

  return {
    pendingAuthStates,
    issueState(now = Date.now()) {
      prune(now);
      const state = crypto.randomBytes(24).toString('base64url');
      pendingAuthStates.set(state, now + ttlMs);
      return state;
    },
    consumeState(state, now = Date.now()) {
      prune(now);
      const clean = String(state || '').trim();
      if (!clean || !pendingAuthStates.has(clean)) {
        return false;
      }
      const expiresAt = pendingAuthStates.get(clean);
      pendingAuthStates.delete(clean);
      return typeof expiresAt === 'number' && expiresAt >= now;
    },
    size() {
      return pendingAuthStates.size;
    },
  };
}

/**
 * Build the 1-Click Browser Sign-In URL redirecting back to `<scheme>://crossea.crossea-ide-on/auth`.
 * @param {{ hubOrigin?: string, uriScheme?: string, state: string }} params
 */
function buildBrowserSignInUrl({ hubOrigin = DEFAULT_HUB_ORIGIN, uriScheme = 'vscode', state }) {
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin}/v1/ide-on/mcp`);
  const scheme = String(uriScheme || 'vscode').trim() || 'vscode';
  const redirectUri = `${scheme}://crossea.crossea-ide-on/auth`;
  const params = new URLSearchParams({
    redirect_uri: redirectUri,
    state: String(state || ''),
  });
  return `${safeOrigin}/ide-on/ide-auth?${params.toString()}`;
}

/**
 * Strictly validate an incoming IDE URI callback (`/auth?key=tdc_live_...&state=...`).
 * Rejects unknown/expired state nonces and invalid API key formats.
 * @param {{ path?: string, query?: string }} uriLike
 * @param {ReturnType<typeof createAuthStateManager>} stateManager
 * @param {number} [now]
 */
function parseAuthCallbackUri(uriLike, stateManager, now = Date.now()) {
  const rawPath = String(uriLike?.path || '').trim();
  if (rawPath !== '/auth' && !rawPath.endsWith('/auth')) {
    return { ok: false, error: 'unsupported_path' };
  }
  const params = new URLSearchParams(String(uriLike?.query || ''));
  const state = String(params.get('state') || '').trim();
  const code = String(params.get('code') || '').trim();
  const key = String(params.get('key') || '').trim();

  if (!stateManager || !stateManager.consumeState(state, now)) {
    return { ok: false, error: 'invalid_or_expired_state' };
  }
  // Preferred: short-lived single-use exchange code (`?code=idec_...`) exchanged over HTTPS POST
  if (code) {
    if (!AUTH_EXCHANGE_CODE_PATTERN.test(code)) {
      return { ok: false, error: 'invalid_auth_code' };
    }
    return { ok: true, code, state };
  }
  // Legacy fallback for older Hub versions (`?key=tdc_live_*` or `?key=tdc_oat_*`)
  if (!isCrosseaBearerToken(key, { minLength: 16 })) {
    return { ok: false, error: 'invalid_api_key' };
  }
  const out = { ok: true, apiKey: key };
  const refreshToken = String(params.get('refresh_token') || params.get('refreshToken') || '').trim();
  const rawExpiresIn = Number(params.get('expires_in') ?? params.get('expiresIn') ?? 0);
  const clientId = String(params.get('client_id') || params.get('clientId') || '').trim();
  if (refreshToken) out.refreshToken = refreshToken;
  if (Number.isFinite(rawExpiresIn) && rawExpiresIn > 0) {
    out.expiresIn = Math.floor(rawExpiresIn);
    out.expiresAtMs = now + Math.floor(rawExpiresIn) * 1000;
  }
  if (clientId) out.clientId = clientId;
  return out;
}

/**
 * Exchange a short-lived single-use IDE auth code (`idec_*`) for a Bearer token via Crossea Hub.
 * @param {object} params
 * @param {string} [params.hubOrigin]
 * @param {string} params.code
 * @param {string} [params.state]
 * @param {string} [params.redirectUri]
 * @param {typeof fetch} [params.fetchImpl]
 */
async function exchangeAuthCode({
  hubOrigin = DEFAULT_HUB_ORIGIN,
  code,
  state = '',
  redirectUri = '',
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanCode = String(code || '').trim();
  if (!AUTH_EXCHANGE_CODE_PATTERN.test(cleanCode)) {
    return { ok: false, error: 'invalid_auth_code' };
  }
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin || DEFAULT_HUB_ORIGIN}/v1/ide-on/mcp`);
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'fetch_unavailable' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const payload = { code: cleanCode };
    if (String(state || '').trim()) {
      payload.state = String(state).trim();
    }
    if (String(redirectUri || '').trim()) {
      payload.redirectUri = String(redirectUri).trim();
    }
    const res = await fetchImpl(`${safeOrigin}/api/v1/ide-on/ide-auth/exchange`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: String(data?.error || data?.detail || `http_${res.status}`),
        status: res.status,
      };
    }
    const apiKey = String(data?.apiKey || data?.accessToken || data?.access_token || '').trim();
    if (!isCrosseaBearerToken(apiKey, { minLength: 16 })) {
      return { ok: false, error: 'invalid_api_key' };
    }
    const refreshToken = String(data?.refreshToken || data?.refresh_token || '').trim();
    const rawExpiresIn = Number(data?.expiresIn ?? data?.expires_in ?? 0);
    const expiresIn = Number.isFinite(rawExpiresIn) && rawExpiresIn > 0 ? Math.floor(rawExpiresIn) : 0;
    const clientId = String(data?.clientId || data?.client_id || '').trim();
    const tokenType = String(data?.tokenType || data?.token_type || '').trim();
    const out = {
      ok: true,
      apiKey,
      keyId: data?.keyId ? String(data.keyId) : '',
      keyPrefix: data?.keyPrefix ? String(data.keyPrefix) : '',
      scopes: Array.isArray(data?.scopes) ? data.scopes.map(String) : [],
    };
    if (refreshToken) out.refreshToken = refreshToken;
    if (expiresIn > 0) {
      out.expiresIn = expiresIn;
      out.expiresAtMs = Date.now() + expiresIn * 1000;
    }
    if (clientId) out.clientId = clientId;
    if (tokenType) out.tokenType = tokenType;
    return out;
  } catch {
    return { ok: false, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch live tenant credit, billing overview, synced profile, and recent 5 activity entries from Crossea Hub.
 * @param {object} params
 * @param {string} params.hubOrigin
 * @param {string} params.apiKey
 * @param {typeof fetch} [params.fetchImpl]
 */
async function fetchBillingOverview({ hubOrigin, apiKey, fetchImpl = globalThis.fetch }) {
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin}/v1/ide-on/mcp`);
  const token = String(apiKey || '').trim();
  if (!isCrosseaBearerToken(token)) {
    return { ok: false, error: 'invalid_api_key' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'fetch_unavailable' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(`${safeOrigin}/api/v1/ide-on/overview`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'unauthorized', status: res.status };
    }
    if (!res.ok) {
      return { ok: false, error: `http_${res.status}`, status: res.status };
    }
    const data = await res.json();
    const account = data && typeof data.account === 'object' ? data.account : {};
    const rawProfile = data && typeof data.profile === 'object' ? data.profile : {};
    const parsedAlwaysOn =
      typeof rawProfile.alwaysOn === 'boolean' ? rawProfile.alwaysOn : undefined;
    const parsedPreset =
      rawProfile.preset !== undefined ? normalizePreset(rawProfile.preset, null) : undefined;
    const parsedTrainingMode =
      typeof rawProfile.trainingMode === 'boolean' ? rawProfile.trainingMode : undefined;
    const parsedTrainingLevel =
      rawProfile.trainingLevel !== undefined
        ? normalizeTrainingLevel(rawProfile.trainingLevel, null)
        : undefined;
    const parsedTrainingFocus =
      rawProfile.trainingFocus !== undefined
        ? normalizeTrainingFocus(rawProfile.trainingFocus, null)
        : undefined;
    const recentActivity = normalizeRecentActivity(
      Array.isArray(data?.recentActivity) ? data.recentActivity : account.recentActivity
    );

    const rawTopUp = account.topUpBalance ?? account.topupCreditBalance ?? 0;
    const parsedProfile = {
      alwaysOn: parsedAlwaysOn,
      preset: parsedPreset || undefined,
    };
    if (parsedTrainingMode !== undefined) {
      parsedProfile.trainingMode = parsedTrainingMode;
    }
    if (parsedTrainingLevel) {
      parsedProfile.trainingLevel = parsedTrainingLevel;
    }
    if (parsedTrainingFocus) {
      parsedProfile.trainingFocus = parsedTrainingFocus;
    }

    const tierId = String(account.tierId || data?.tierId || 'free').toLowerCase();
    const baseAiEligible =
      typeof data?.baseAiEligible === 'boolean'
        ? data.baseAiEligible
        : typeof account.baseAiEligible === 'boolean'
          ? account.baseAiEligible
          : Boolean(account.isHq || tierId === 'team' || tierId === 'business' || tierId === 'enterprise');
    const byokEligible =
      typeof data?.byokEligible === 'boolean'
        ? data.byokEligible
        : typeof account.byokEligible === 'boolean'
          ? account.byokEligible
          : baseAiEligible;
    const baseAiEnabled = Boolean(
      (typeof data?.baseAiEnabled === 'boolean' ? data.baseAiEnabled : rawProfile.baseAiEnabled) && baseAiEligible
    );

    return {
      ok: true,
      tenantId: String(data?.tenantId || ''),
      userId: String(account.userId || data?.userId || ''),
      account: {
        email: account.email ? String(account.email) : '',
        displayName: account.displayName ? String(account.displayName) : '',
      },
      tierId,
      planName: String(account.planName || ''),
      creditBalance: Number.isFinite(Number(account.creditBalance)) ? Number(account.creditBalance) : 0,
      monthlyCredits: Number.isFinite(Number(account.monthlyCredits)) ? Number(account.monthlyCredits) : 50,
      topUpBalance: Number.isFinite(Number(rawTopUp)) ? Number(rawTopUp) : 0,
      billingState: String(account.billingState || 'ok'),
      pricingUrl: String(account.pricingUrl || buildPortalUrls(safeOrigin).pricingUrl),
      sharedBillingAdminUrl: String(
        account.sharedBillingAdminUrl || buildPortalUrls(safeOrigin).sharedBillingAdminUrl
      ),
      lowBalanceWarning: account.lowBalanceWarning ? String(account.lowBalanceWarning) : null,
      activeToolCount: Number(data?.activeToolCount || 0),
      baseAiEligible,
      byokEligible,
      baseAiEnabled,
      baseAiGatewayMultiplier: Number(data?.baseAiGatewayMultiplier || 1.5),
      baseAiActiveBanner: String(
        data?.baseAiActiveBanner ||
          (baseAiEnabled
            ? 'クレジットを消費して Crossea IDE-ON 用生成 AI をベース AI で使用しています'
            : '')
      ),
      profile: parsedProfile,
      recentActivity,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Push profile updates (`alwaysOn`, `preset`, `trainingMode`, `trainingLevel`) bidirectionally to Crossea Hub (`PUT /api/v1/ide-on/profile`).
 * @param {object} params
 * @param {string} params.hubOrigin
 * @param {string} params.apiKey
 * @param {{ alwaysOn?: boolean, preset?: string, trainingMode?: boolean, trainingLevel?: string }} params.patch
 * @param {typeof fetch} [params.fetchImpl]
 */
async function updateCloudProfile({ hubOrigin, apiKey, patch = {}, fetchImpl = globalThis.fetch }) {
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin}/v1/ide-on/mcp`);
  const token = String(apiKey || '').trim();
  if (!isCrosseaBearerToken(token)) {
    return { ok: false, error: 'invalid_api_key' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'fetch_unavailable' };
  }

  const body = {};
  if (typeof patch?.alwaysOn === 'boolean') {
    body.alwaysOn = patch.alwaysOn;
  }
  if (typeof patch?.baseAiEnabled === 'boolean') {
    body.baseAiEnabled = patch.baseAiEnabled;
  }
  if (patch?.preset !== undefined) {
    const validPreset = normalizePreset(patch.preset, null);
    if (!validPreset) {
      return { ok: false, error: 'invalid_preset' };
    }
    body.preset = validPreset;
  }
  if (typeof patch?.trainingMode === 'boolean') {
    body.trainingMode = patch.trainingMode;
  }
  if (patch?.trainingLevel !== undefined) {
    const validLevel = normalizeTrainingLevel(patch.trainingLevel, null);
    if (!validLevel) {
      return { ok: false, error: 'invalid_training_level' };
    }
    body.trainingLevel = validLevel;
  }
  if (patch?.trainingFocus !== undefined) {
    const validFocus = normalizeTrainingFocus(patch.trainingFocus, null);
    if (!validFocus) {
      return { ok: false, error: 'invalid_training_focus' };
    }
    body.trainingFocus = validFocus;
  }
  if (Object.keys(body).length === 0) {
    return { ok: false, error: 'empty_patch' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(`${safeOrigin}/api/v1/ide-on/profile`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'unauthorized', status: res.status };
    }
    if (!res.ok) {
      return { ok: false, error: `http_${res.status}`, status: res.status };
    }
    const data = await res.json().catch(() => ({}));
    const prof = data && typeof data.profile === 'object' ? data.profile : data || {};
    const outProfile = {
      alwaysOn: typeof prof.alwaysOn === 'boolean' ? prof.alwaysOn : body.alwaysOn,
      preset: normalizePreset(prof.preset, body.preset || null) || undefined,
    };
    const outTrainingMode =
      typeof prof.trainingMode === 'boolean' ? prof.trainingMode : body.trainingMode;
    const outTrainingLevel = normalizeTrainingLevel(prof.trainingLevel, body.trainingLevel || null);
    const outTrainingFocus = normalizeTrainingFocus(prof.trainingFocus, body.trainingFocus || null);
    const outBaseAiEnabled =
      typeof data.baseAiEnabled === 'boolean'
        ? data.baseAiEnabled
        : typeof prof.baseAiEnabled === 'boolean'
          ? prof.baseAiEnabled
          : body.baseAiEnabled;
    if (typeof outTrainingMode === 'boolean') {
      outProfile.trainingMode = outTrainingMode;
    }
    if (outTrainingLevel) {
      outProfile.trainingLevel = outTrainingLevel;
    }
    if (outTrainingFocus) {
      outProfile.trainingFocus = outTrainingFocus;
    }
    if (typeof outBaseAiEnabled === 'boolean') {
      outProfile.baseAiEnabled = outBaseAiEnabled;
    }
    return {
      ok: true,
      profile: outProfile,
      baseAiActiveBanner: typeof data.baseAiActiveBanner === 'string' ? data.baseAiActiveBanner : '',
    };
  } catch {
    return { ok: false, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Redeem a Crossea IDE-ON promotional coupon code (`POST /api/v1/ide-on/coupons/redeem`).
 * Validates coupon code format, trusted origin, and API key before sending Bearer auth.
 * @param {object} params
 * @param {string} [params.hubOrigin]
 * @param {string} params.apiKey
 * @param {string} params.code
 * @param {typeof fetch} [params.fetchFn]
 * @param {typeof fetch} [params.fetchImpl]
 */
async function redeemCoupon({
  hubOrigin = DEFAULT_HUB_ORIGIN,
  apiKey,
  code,
  fetchFn,
  fetchImpl,
} = {}) {
  const normalizedCode = String(code || '').trim().toUpperCase();
  if (!COUPON_CODE_PATTERN.test(normalizedCode)) {
    return {
      ok: false,
      code: normalizedCode,
      bonusCredits: 0,
      percentOff: 0,
      creditBalance: null,
      topUpBalance: null,
      message: '',
      error: 'invalid_coupon_code',
    };
  }

  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin || DEFAULT_HUB_ORIGIN}/v1/ide-on/mcp`);
  const token = String(apiKey || '').trim();
  if (!isCrosseaBearerToken(token)) {
    return {
      ok: false,
      code: normalizedCode,
      bonusCredits: 0,
      percentOff: 0,
      creditBalance: null,
      topUpBalance: null,
      message: '',
      error: 'invalid_api_key',
    };
  }

  const doFetch = fetchFn || fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return {
      ok: false,
      code: normalizedCode,
      bonusCredits: 0,
      percentOff: 0,
      creditBalance: null,
      topUpBalance: null,
      message: '',
      error: 'fetch_unavailable',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await doFetch(`${safeOrigin}/api/v1/ide-on/coupons/redeem`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ code: normalizedCode }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        code: normalizedCode,
        bonusCredits: 0,
        percentOff: 0,
        creditBalance: null,
        topUpBalance: null,
        message: String(data?.message || data?.detail || ''),
        error: 'unauthorized',
        status: res.status,
      };
    }

    if (!res.ok) {
      const errCode = String(data?.error || data?.code || `http_${res.status}`);
      const errMsg = String(data?.message || data?.detail || '');
      return {
        ok: false,
        code: normalizedCode,
        bonusCredits: 0,
        percentOff: 0,
        creditBalance: null,
        topUpBalance: null,
        message: errMsg,
        error: errCode,
        status: res.status,
      };
    }

    const account = data && typeof data.account === 'object' ? data.account : {};
    const coupon = data && typeof data.coupon === 'object' ? data.coupon : {};
    const rawBonus =
      data?.bonusCredits ??
      data?.bonus_credits ??
      data?.creditsAdded ??
      coupon.bonusCredits ??
      coupon.bonus_credits ??
      0;
    const rawPercent =
      data?.percentOff ??
      data?.percent_off ??
      coupon.percentOff ??
      coupon.percent_off ??
      0;
    const rawBalance =
      data?.creditBalance ??
      data?.credit_balance ??
      account.creditBalance ??
      account.credit_balance ??
      null;
    const rawTopUp =
      data?.topUpBalance ??
      data?.topupCreditBalance ??
      data?.top_up_balance ??
      account.topUpBalance ??
      account.topupCreditBalance ??
      null;

    return {
      ok: true,
      code: String(data?.code || coupon.code || normalizedCode),
      bonusCredits: Number.isFinite(Number(rawBonus)) ? Number(rawBonus) : 0,
      percentOff: Number.isFinite(Number(rawPercent)) ? Number(rawPercent) : 0,
      creditBalance:
        rawBalance !== null && rawBalance !== undefined && Number.isFinite(Number(rawBalance))
          ? Number(rawBalance)
          : null,
      topUpBalance:
        rawTopUp !== null && rawTopUp !== undefined && Number.isFinite(Number(rawTopUp))
          ? Number(rawTopUp)
          : null,
      message: String(data?.message || ''),
      error: null,
    };
  } catch {
    return {
      ok: false,
      code: normalizedCode,
      bonusCredits: 0,
      percentOff: 0,
      creditBalance: null,
      topUpBalance: null,
      message: '',
      error: 'network_error',
    };
  } finally {
    clearTimeout(timer);
  }
}

function interpolateTemplate(template, vars = {}) {
  return String(template || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, k) =>
    Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : ''
  );
}

/**
 * Format VS Code status bar text, tooltip, and severity tone from billing overview.
 * Routes all user-visible text through i18n (defaults to 'ja' when opts.locale is omitted).
 * @param {object | null} overview
 * @param {string} hubOrigin
 * @param {{ alwaysOn?: boolean, locale?: string }} [opts]
 */
function formatStatusBarState(overview, hubOrigin = DEFAULT_HUB_ORIGIN, opts = {}) {
  const urls = buildPortalUrls(hubOrigin);
  const { dict: t } = getMessages(opts && opts.locale ? opts.locale : 'ja');

  if (opts && opts.alwaysOn === false) {
    return {
      text: t.statusBarOffText,
      tooltip: t.statusBarOffTooltip,
      tone: 'default',
      pricingUrl: urls.pricingUrl,
    };
  }
  if (!overview) {
    return {
      text: t.statusBarUnauthText,
      tooltip: t.statusBarUnauthTooltip,
      tone: 'default',
      pricingUrl: urls.pricingUrl,
    };
  }
  if (!overview.ok) {
    const reasonText =
      overview.error === 'unauthorized'
        ? t.statusBarErrUnauthorizedTooltip
        : t.statusBarErrNetworkTooltip;
    return {
      text: '$(warning) Crossea IDE-ON',
      tooltip: reasonText,
      tone: 'warning',
      pricingUrl: urls.pricingUrl,
    };
  }

  const tier = String(overview.tierId || 'free').toUpperCase();
  const bal = overview.creditBalance;
  const quota = overview.monthlyCredits;
  const state = overview.billingState;
  const vars = { tier, bal, quota, tools: Number(overview.activeToolCount || 0) };

  if (state === 'subscription_inactive') {
    return {
      text: interpolateTemplate(t.statusBarInactiveText, vars),
      tooltip: interpolateTemplate(t.statusBarInactiveTooltip, vars),
      tone: 'error',
      pricingUrl: overview.pricingUrl || buildPortalUrls(hubOrigin, { reason: 'subscription_inactive' }).pricingUrl,
    };
  }

  if (state === 'quota_exceeded' || bal <= 0) {
    return {
      text: interpolateTemplate(t.statusBarQuotaExceededText, vars),
      tooltip: interpolateTemplate(t.statusBarQuotaExceededTooltip, vars),
      tone: 'error',
      pricingUrl: overview.pricingUrl || buildPortalUrls(hubOrigin, { reason: 'quota_exceeded' }).pricingUrl,
    };
  }

  if (state === 'low_balance') {
    return {
      text: interpolateTemplate(t.statusBarLowBalanceText, vars),
      tooltip: interpolateTemplate(t.statusBarLowBalanceTooltip, vars),
      tone: 'warning',
      pricingUrl: overview.pricingUrl || buildPortalUrls(hubOrigin, { reason: 'low_balance' }).pricingUrl,
    };
  }

  return {
    text: interpolateTemplate(t.statusBarConnectedText, vars),
    tooltip: interpolateTemplate(t.statusBarConnectedTooltip, vars),
    tone: 'default',
    pricingUrl: overview.pricingUrl || urls.pricingUrl,
  };
}

/**
 * Safely merge Crossea IDE-ON into a `.vscode/mcp.json` object without overwriting other servers or writing secrets.
 * @param {string} existingRawJson
 * @param {string} endpointUrl
 * @returns {string}
 */
function mergeWorkspaceMcpConfig(existingRawJson, endpointUrl) {
  let base = {};
  const trimmed = String(existingRawJson || '').trim();
  if (trimmed) {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      base = parsed;
    }
  }
  const existingServers =
    base.servers && typeof base.servers === 'object' && !Array.isArray(base.servers) ? base.servers : {};
  const merged = {
    ...base,
    servers: {
      ...existingServers,
      'crossea-ide-on': {
        type: 'http',
        url: resolveTrustedEndpoint(endpointUrl).endpointUrl,
      },
    },
  };
  return `${JSON.stringify(merged, null, 2)}\n`;
}

module.exports = {
  DEFAULT_ENDPOINT,
  DEFAULT_HUB_ORIGIN,
  GUIDE_URL,
  SECRET_STORAGE_KEY,
  AUTH_STATE_TTL_MS,
  AUTH_EXCHANGE_CODE_PATTERN,
  VALID_PRESETS,
  VALID_TRAINING_LEVELS,
  VALID_TRAINING_FOCUSES,
  COUPON_CODE_PATTERN,
  isCrosseaBearerToken,
  normalizePreset,
  normalizeTrainingLevel,
  normalizeTrainingFocus,
  normalizeRecentActivity,
  resolveTrustedEndpoint,
  buildPortalUrls,
  createAuthStateManager,
  buildBrowserSignInUrl,
  parseAuthCallbackUri,
  exchangeAuthCode,
  fetchBillingOverview,
  updateCloudProfile,
  redeemCoupon,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
};
