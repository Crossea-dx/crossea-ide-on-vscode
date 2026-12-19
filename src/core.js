'use strict';

const DEFAULT_ENDPOINT = 'https://hub.crossea.info/v1/ide-on/mcp';
const DEFAULT_HUB_ORIGIN = 'https://hub.crossea.info';
const GUIDE_URL = 'https://www.crossea.info/site/ide-on';
const SECRET_STORAGE_KEY = 'crosseaIdeOn.apiKey';

const TRUSTED_HOSTS = new Set([
  'hub.crossea.info',
  'tool.crossea.info',
  'crossea-tool-console.web.app',
  'localhost',
  '127.0.0.1',
]);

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
    topUpUrl: `${origin}/pricing?${params.toString()}#topup`,
    billingPortalUrl: `${origin}/`,
    guideUrl: GUIDE_URL,
    commandsUrl: `${GUIDE_URL}#commands`,
  };
}

/**
 * Fetch live tenant credit & billing overview from Crossea Hub.
 * @param {object} params
 * @param {string} params.hubOrigin
 * @param {string} params.apiKey
 * @param {typeof fetch} [params.fetchImpl]
 */
async function fetchBillingOverview({ hubOrigin, apiKey, fetchImpl = globalThis.fetch }) {
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin}/v1/ide-on/mcp`);
  const token = String(apiKey || '').trim();
  if (!token || !token.startsWith('tdc_live_')) {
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
    return {
      ok: true,
      tenantId: String(data?.tenantId || ''),
      tierId: String(account.tierId || data?.tierId || 'free').toLowerCase(),
      planName: String(account.planName || ''),
      creditBalance: Number.isFinite(Number(account.creditBalance)) ? Number(account.creditBalance) : 0,
      monthlyCredits: Number.isFinite(Number(account.monthlyCredits)) ? Number(account.monthlyCredits) : 50,
      topUpBalance: Number.isFinite(Number(account.topUpBalance)) ? Number(account.topUpBalance) : 0,
      billingState: String(account.billingState || 'ok'),
      pricingUrl: String(account.pricingUrl || buildPortalUrls(safeOrigin).pricingUrl),
      lowBalanceWarning: account.lowBalanceWarning ? String(account.lowBalanceWarning) : null,
      activeToolCount: Number(data?.activeToolCount || 0),
    };
  } catch {
    return { ok: false, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Format VS Code status bar text, tooltip, and severity tone from billing overview.
 * @param {object | null} overview
 * @param {string} hubOrigin
 */
function formatStatusBarState(overview, hubOrigin = DEFAULT_HUB_ORIGIN, opts = {}) {
  const urls = buildPortalUrls(hubOrigin);
  if (opts && opts.alwaysOn === false) {
    return {
      text: '$(circle-slash) Crossea: OFF (/crossea)',
      tooltip:
        'Crossea IDE-ON 常時接続は OFF（スタンバイ）です。\nチャットで /crossea と入力すればいつでも会話形式で作業できます。',
      tone: 'default',
      pricingUrl: urls.pricingUrl,
    };
  }
  if (!overview) {
    return {
      text: '$(cloud) Crossea IDE-ON',
      tooltip:
        'Crossea IDE-ON Unified MCP Gateway (OAuth 2.1 自動登録済み)\nクリックして接続ハブ・料金・残高表示設定を開きます。',
      tone: 'default',
      pricingUrl: urls.pricingUrl,
    };
  }
  if (!overview.ok) {
    const reasonText =
      overview.error === 'unauthorized'
        ? 'API キーが無効または失効しています。クリックして再設定してください。'
        : 'Crossea Hub への残高照会に失敗しました。クリックして再試行できます。';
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

  if (state === 'subscription_inactive') {
    return {
      text: '$(error) Crossea: 決済確認（1クリック再開）',
      tooltip:
        `プラン: ${tier} / ご契約ステータスが停止中またはお支払い確認待ちです。\n` +
        'クリックして請求管理・お支払い確認を開いてください（再開後、IDE 再起動なしで即利用できます）。',
      tone: 'error',
      pricingUrl: overview.pricingUrl || buildPortalUrls(hubOrigin, { reason: 'subscription_inactive' }).pricingUrl,
    };
  }

  if (state === 'quota_exceeded' || bal <= 0) {
    return {
      text: `$(error) Crossea: 0/${quota} cr（1クリック購入）`,
      tooltip:
        `プラン: ${tier} / クレジット残高 0 / ${quota} cr\n` +
        'クリックして追加クレジット購入またはプラン変更（決済完了後、IDE 再起動なしで即再開）。\n' +
        '※閲覧・ダウンロード・バックアップ復元は 0 cr で常時無料です。',
      tone: 'error',
      pricingUrl: overview.pricingUrl || buildPortalUrls(hubOrigin, { reason: 'quota_exceeded' }).pricingUrl,
    };
  }

  if (state === 'low_balance') {
    return {
      text: `$(warning) Crossea: 残り ${bal}/${quota} cr（チャージ）`,
      tooltip:
        `プラン: ${tier} / クレジット残高が少なくなっています（残り ${bal} / ${quota} cr）\n` +
        'クリックして 1クリック追加購入・プラン変更（決済後、IDE 再起動なしで即反映）。',
      tone: 'warning',
      pricingUrl: overview.pricingUrl || buildPortalUrls(hubOrigin, { reason: 'low_balance' }).pricingUrl,
    };
  }

  return {
    text: `$(shield) Crossea: ${tier} ${bal}/${quota} cr`,
    tooltip:
      `Crossea IDE-ON 接続中（プラン: ${tier} / 残高 ${bal} / ${quota} cr / 有効ツール: ${overview.activeToolCount}）\n` +
      'クリックして接続ハブ・料金・残高更新メニューを開きます。',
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
  resolveTrustedEndpoint,
  buildPortalUrls,
  fetchBillingOverview,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
};
