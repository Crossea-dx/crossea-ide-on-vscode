'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEFAULT_ENDPOINT,
  DEFAULT_HUB_ORIGIN,
  resolveTrustedEndpoint,
  buildPortalUrls,
  fetchBillingOverview,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
} = require('../src/core');

test('resolveTrustedEndpoint accepts trusted Crossea HTTPS origins & local dev, and rejects untrusted hosts', () => {
  assert.deepEqual(resolveTrustedEndpoint(undefined), {
    endpointUrl: DEFAULT_ENDPOINT,
    hubOrigin: DEFAULT_HUB_ORIGIN,
  });
  assert.deepEqual(resolveTrustedEndpoint('https://hub.crossea.info/v1/ide-on/mcp/'), {
    endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
    hubOrigin: 'https://hub.crossea.info',
  });
  assert.deepEqual(resolveTrustedEndpoint('http://127.0.0.1:8080/v1/ide-on/mcp'), {
    endpointUrl: 'http://127.0.0.1:8080/v1/ide-on/mcp',
    hubOrigin: 'http://127.0.0.1:8080',
  });
  // Untrusted host or downgrade to HTTP on production host falls back safely to default
  for (const bad of [
    'https://evil.example/v1/ide-on/mcp',
    'http://hub.crossea.info/v1/ide-on/mcp',
    'https://user:pass@hub.crossea.info/v1/ide-on/mcp',
    'not-a-url',
  ]) {
    assert.deepEqual(resolveTrustedEndpoint(bad), {
      endpointUrl: DEFAULT_ENDPOINT,
      hubOrigin: DEFAULT_HUB_ORIGIN,
    });
  }
});

test('buildPortalUrls constructs 1-click /ide-on, /pricing, and guide URLs cleanly', () => {
  const urls = buildPortalUrls('https://hub.crossea.info', {
    reason: 'quota_exceeded',
    requiredTier: 'builder',
  });
  assert.equal(urls.setupHubUrl, 'https://hub.crossea.info/ide-on');
  assert.equal(
    urls.pricingUrl,
    'https://hub.crossea.info/pricing?from=crossea-ide-on&reason=quota_exceeded&required=builder'
  );
  assert.equal(urls.guideUrl, 'https://www.crossea.info/site/ide-on');
});

test('fetchBillingOverview handles valid overview, low_balance, 401 unauthorized, and invalid keys safely', async () => {
  const badKey = await fetchBillingOverview({ hubOrigin: DEFAULT_HUB_ORIGIN, apiKey: 'sk-not-crossea' });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, 'invalid_api_key');

  let calledUrl = '';
  let calledAuth = '';
  const okRes = await fetchBillingOverview({
    hubOrigin: 'https://evil.example', // Must be coerced to trusted default hub origin
    apiKey: 'tdc_live_demo_token_123456',
    fetchImpl: async (url, opts) => {
      calledUrl = String(url);
      calledAuth = String(opts.headers.Authorization);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tenantId: 'ten_123',
          tierId: 'free',
          activeToolCount: 15,
          account: {
            tierId: 'free',
            planName: 'Free',
            creditBalance: 7,
            monthlyCredits: 50,
            billingState: 'low_balance',
            pricingUrl: 'https://hub.crossea.info/pricing?from=crossea-ide-on&reason=low_balance',
            lowBalanceWarning: 'クレジット残高が少なくなっています',
          },
        }),
      };
    },
  });
  assert.equal(calledUrl, 'https://hub.crossea.info/api/v1/ide-on/overview');
  assert.equal(calledAuth, 'Bearer tdc_live_demo_token_123456');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.billingState, 'low_balance');
  assert.equal(okRes.creditBalance, 7);

  const unauthRes = await fetchBillingOverview({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_revoked_123456',
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
  });
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.error, 'unauthorized');
});

test('formatStatusBarState renders ok, low_balance, quota_exceeded, and unauthenticated states cleanly', () => {
  const unauth = formatStatusBarState(null);
  assert.match(unauth.text, /Crossea IDE-ON/);
  assert.equal(unauth.tone, 'default');

  const ok = formatStatusBarState({
    ok: true,
    tierId: 'builder',
    creditBalance: 350,
    monthlyCredits: 400,
    billingState: 'ok',
    activeToolCount: 18,
  });
  assert.equal(ok.text, '$(shield) Crossea: BUILDER 350/400 cr');
  assert.equal(ok.tone, 'default');

  const low = formatStatusBarState({
    ok: true,
    tierId: 'free',
    creditBalance: 8,
    monthlyCredits: 50,
    billingState: 'low_balance',
    pricingUrl: 'https://hub.crossea.info/pricing?from=crossea-ide-on&reason=low_balance',
  });
  assert.match(low.text, /残り 8\/50 cr/);
  assert.equal(low.tone, 'warning');
  assert.match(low.pricingUrl, /reason=low_balance/);

  const zero = formatStatusBarState({
    ok: true,
    tierId: 'free',
    creditBalance: 0,
    monthlyCredits: 50,
    billingState: 'quota_exceeded',
    pricingUrl: 'https://hub.crossea.info/pricing?from=crossea-ide-on&reason=quota_exceeded',
  });
  assert.match(zero.text, /0\/50 cr/);
  assert.equal(zero.tone, 'error');
  assert.match(zero.tooltip, /IDE 再起動なし/);

  const inactive = formatStatusBarState({
    ok: true,
    tierId: 'team',
    creditBalance: 500,
    monthlyCredits: 2500,
    billingState: 'subscription_inactive',
    pricingUrl: 'https://hub.crossea.info/pricing?from=crossea-ide-on&reason=subscription_inactive',
  });
  assert.match(inactive.text, /決済確認/);
  assert.equal(inactive.tone, 'error');
  assert.match(inactive.pricingUrl, /reason=subscription_inactive/);
});

test('package-vsix.mjs generates OPC-compliant [Content_Types].xml without leading dots on Extension', () => {
  const pkgScript = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'package-vsix.mjs'), 'utf8');
  assert.doesNotMatch(pkgScript, /Default Extension="\./, 'OPC Default Extension attributes must not start with a dot');
  assert.match(pkgScript, /Default Extension="json"/);
  assert.match(pkgScript, /Default Extension="vsixmanifest"/);
});

test('mergeWorkspaceMcpConfig preserves existing MCP servers and writes zero secrets', () => {
  const existing = JSON.stringify({
    servers: {
      github: { type: 'http', url: 'https://api.githubcopilot.com/mcp/' },
    },
  });
  const merged = JSON.parse(mergeWorkspaceMcpConfig(existing, DEFAULT_ENDPOINT));
  assert.deepEqual(merged.servers.github, { type: 'http', url: 'https://api.githubcopilot.com/mcp/' });
  assert.deepEqual(merged.servers['crossea-ide-on'], {
    type: 'http',
    url: 'https://hub.crossea.info/v1/ide-on/mcp',
  });
  assert.equal(merged.servers['crossea-ide-on'].headers, undefined);
});

test('package.json declares mcpServerDefinitionProviders and valid commands matching extension.js', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');

  assert.equal(pkg.name, 'crossea-ide-on');
  assert.equal(pkg.contributes.mcpServerDefinitionProviders[0].id, 'crossea.ide-on');
  assert.equal(pkg.contributes.viewsContainers.activitybar[0].id, 'crosseaIdeOnSidebar');
  assert.equal(pkg.contributes.views.crosseaIdeOnSidebar[0].id, 'crosseaIdeOn.controlPanel');
  assert.match(extSrc, /MCP_PROVIDER_ID = 'crossea\.ide-on'/);
  for (const cmd of pkg.contributes.commands) {
    assert.ok(
      extSrc.includes(`'${cmd.command}'`),
      `Command ${cmd.command} declared in package.json must be registered in src/extension.js`
    );
  }
});

test('sidebar i18n translates across 10 languages and renders Always-ON toggle, /crossea notice, balance & charge buttons', () => {
  const { resolveLocale, SUPPORTED_LOCALES } = require('../src/i18n');
  const { renderSidebarHtml } = require('../src/sidebar');

  assert.equal(SUPPORTED_LOCALES.length, 10);
  assert.equal(resolveLocale('ja-JP'), 'ja');
  assert.equal(resolveLocale('zh-TW'), 'zh-Hant');
  assert.equal(resolveLocale('zh-CN'), 'zh-Hans');
  assert.equal(resolveLocale('pt-BR'), 'pt-BR');
  assert.equal(resolveLocale('pt-PT'), 'pt-PT');
  assert.equal(resolveLocale('fr-FR'), 'fr');
  assert.equal(resolveLocale('de-DE'), 'de');
  assert.equal(resolveLocale('ko-KR'), 'ko');
  assert.equal(resolveLocale('es-ES'), 'es');
  assert.equal(resolveLocale('unknown-xx'), 'en');

  const htmlJaOff = renderSidebarHtml({
    nonce: 'testnonce123',
    locale: 'ja',
    alwaysOn: false,
    hasApiKey: true,
    overview: {
      ok: true,
      tierId: 'builder',
      planName: 'Builder',
      creditBalance: 320,
      monthlyCredits: 400,
      topUpBalance: 200,
    },
    version: '1.2.1',
  });
  assert.match(htmlJaOff, /script-src 'nonce-testnonce123'/);
  assert.match(htmlJaOff, /aria-checked="false"/);
  assert.match(htmlJaOff, /\/crossea/);
  assert.match(htmlJaOff, /クレジットをチャージ/);
  assert.match(htmlJaOff, /コマンド表を開く/);
  assert.match(htmlJaOff, /320 \/ 400 cr/);

  const htmlFrOn = renderSidebarHtml({
    nonce: 'frnonce456',
    locale: 'fr',
    alwaysOn: true,
    hasApiKey: false,
    overview: null,
    version: '1.2.1',
  });
  assert.match(htmlFrOn, /aria-checked="true"/);
  assert.match(htmlFrOn, /Toujours utiliser Crossea IDE-ON/);
  assert.match(htmlFrOn, /Recharger des crédits/);
  assert.match(htmlFrOn, /Ouvrir le tableau des commandes/);

  const statusOff = formatStatusBarState(null, DEFAULT_HUB_ORIGIN, { alwaysOn: false });
  assert.match(statusOff.text, /OFF/);
  assert.match(statusOff.text, /\/crossea/);
});
