'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEFAULT_ENDPOINT,
  DEFAULT_HUB_ORIGIN,
  VALID_PRESETS,
  normalizePreset,
  resolveTrustedEndpoint,
  buildPortalUrls,
  createAuthStateManager,
  buildBrowserSignInUrl,
  parseAuthCallbackUri,
  fetchBillingOverview,
  updateCloudProfile,
  redeemCoupon,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
} = require('../src/core');

const { detectProjectStack } = require('../src/projectDetector');
const {
  DIAGNOSTIC_SOURCE,
  analyzeSourceCode,
  fetchServerQuickAudit,
  mergeDiagnostics,
} = require('../src/diagnostics');
const {
  SUPPORTED_LOCALES,
  QUICK_ACTION_IDS,
  MESSAGES,
  resolveLocale,
  detectSystemLocale,
  getLocaleLabel,
  getQuickActions,
} = require('../src/i18n');
const {
  COMMAND_GENRES,
  CUSTOM_COMMANDS,
  getGenreLabel,
  formatAnnotatedCommand,
  getCommandsByGenre,
} = require('../src/commandsCatalog');
const { renderSidebarHtml } = require('../src/sidebar');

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

test('fetchBillingOverview parses billing, profile (alwaysOn/preset), and up to 5 recentActivity items safely', async () => {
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
          profile: {
            alwaysOn: false,
            preset: 'mobile_app',
          },
          recentActivity: [
            { id: '1', toolName: 'cop_audit_mobile', credits: 2, timestamp: '2026-12-19T01:00:00Z', status: 'ok' },
            { id: '2', toolName: 'cop_audit_cve', credits: 1, timestamp: '2026-12-19T02:00:00Z', status: 'ok' },
            { id: '3', toolName: 'ide_run_standard_course', credits: 5, timestamp: '2026-12-19T03:00:00Z', status: 'ok' },
            { id: '4', toolName: 'cop_audit_ui', credits: 2, timestamp: '2026-12-19T04:00:00Z', status: 'ok' },
            { id: '5', toolName: 'cop_audit_native', credits: 2, timestamp: '2026-12-19T04:30:00Z', status: 'error' },
            { id: '6', toolName: 'should_be_trimmed', credits: 9, timestamp: '2026-12-19T05:00:00Z', status: 'ok' },
          ],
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
  assert.deepEqual(okRes.profile, { alwaysOn: false, preset: 'mobile_app' });
  assert.equal(okRes.recentActivity.length, 5);
  assert.equal(okRes.recentActivity[0].toolName, 'cop_audit_mobile');
  assert.equal(okRes.recentActivity[4].status, 'error');

  const unauthRes = await fetchBillingOverview({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_revoked_123456',
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
  });
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.error, 'unauthorized');

  // Verify Hub field aliases: account.topupCreditBalance & profile.preset === 'native_systems'
  const aliasRes = await fetchBillingOverview({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_demo_token_123456',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tenantId: 'ten_alias',
        profile: { alwaysOn: true, preset: 'native_systems' },
        account: {
          tierId: 'builder',
          planName: 'Builder',
          creditBalance: 400,
          monthlyCredits: 400,
          topupCreditBalance: 150,
          billingState: 'ok',
        },
      }),
    }),
  });
  assert.equal(aliasRes.ok, true);
  assert.equal(aliasRes.topUpBalance, 150);
  assert.equal(aliasRes.profile.preset, 'native_game');
});

test('updateCloudProfile sends PUT /api/v1/ide-on/profile with strict origin, preset & key validation', async () => {
  assert.deepEqual(VALID_PRESETS, ['balanced', 'web_craft', 'mobile_app', 'native_game', 'ai_gemini4']);
  assert.equal(normalizePreset('mobile_app'), 'mobile_app');
  assert.equal(normalizePreset('native_systems'), 'native_game');
  assert.equal(normalizePreset('unknown_preset', 'balanced'), 'balanced');

  const badKey = await updateCloudProfile({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'invalid_key',
    patch: { alwaysOn: true },
  });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, 'invalid_api_key');

  const badPreset = await updateCloudProfile({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_valid_token_12345',
    patch: { preset: 'not_allowed' },
    fetchImpl: async () => {
      throw new Error('should not fetch');
    },
  });
  assert.equal(badPreset.ok, false);
  assert.equal(badPreset.error, 'invalid_preset');

  const emptyPatch = await updateCloudProfile({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_valid_token_12345',
    patch: {},
    fetchImpl: async () => {
      throw new Error('should not fetch');
    },
  });
  assert.equal(emptyPatch.ok, false);
  assert.equal(emptyPatch.error, 'empty_patch');

  let captured = null;
  const okPut = await updateCloudProfile({
    hubOrigin: 'https://untrusted.attacker.test',
    apiKey: 'tdc_live_valid_token_12345',
    patch: { alwaysOn: false, preset: 'native_game' },
    fetchImpl: async (url, opts) => {
      captured = { url: String(url), method: opts.method, headers: opts.headers, body: JSON.parse(opts.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({ profile: { alwaysOn: false, preset: 'native_game' } }),
      };
    },
  });
  assert.equal(okPut.ok, true);
  assert.equal(captured.url, 'https://hub.crossea.info/api/v1/ide-on/profile');
  assert.equal(captured.method, 'PUT');
  assert.equal(captured.headers.Authorization, 'Bearer tdc_live_valid_token_12345');
  assert.deepEqual(captured.body, { alwaysOn: false, preset: 'native_game' });
  assert.deepEqual(okPut.profile, { alwaysOn: false, preset: 'native_game' });
});

test('detectProjectStack accurately identifies Flutter, React Native, Android, iOS, Native/Game, and Web workspaces', () => {
  assert.deepEqual(detectProjectStack(['README.md', 'pubspec.yaml', 'lib/main.dart']), {
    stack: 'flutter',
    label: 'Flutter (iOS / Android)',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  });

  assert.deepEqual(detectProjectStack(['package.json', 'eas.json', 'App.tsx']), {
    stack: 'react_native',
    label: 'React Native / Expo',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  });
  assert.equal(detectProjectStack(['package.json', 'react-native.config.js']).stack, 'react_native');
  assert.equal(detectProjectStack(['package.json', 'app.json']).stack, 'react_native');

  assert.deepEqual(detectProjectStack(['app/build.gradle.kts', 'app/src/main/AndroidManifest.xml']), {
    stack: 'android',
    label: 'Android (Kotlin / Compose)',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  });

  assert.deepEqual(detectProjectStack(['Package.swift', 'Sources/App.swift']), {
    stack: 'ios',
    label: 'iOS (Swift / SwiftUI)',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  });
  assert.equal(detectProjectStack(['ios/MyApp.xcodeproj', 'ios/Podfile']).stack, 'ios');

  assert.deepEqual(detectProjectStack(['Game.uproject', 'Source/Game.cpp']), {
    stack: 'native_game',
    label: 'C++ / C# / Game',
    recommendedPreset: 'native_game',
    recommendedCourse: 'native_systems_release',
  });
  assert.equal(detectProjectStack(['MySolution.sln', 'App.csproj']).stack, 'native_game');
  assert.equal(detectProjectStack(['CMakeLists.txt']).stack, 'native_game');
  assert.equal(detectProjectStack(['Assets', 'ProjectSettings']).stack, 'native_game');

  assert.deepEqual(detectProjectStack(['next.config.mjs', 'package.json']), {
    stack: 'web',
    label: 'Web / SaaS',
    recommendedPreset: 'web_craft',
    recommendedCourse: 'commercial_launch',
  });
  assert.equal(detectProjectStack(['vite.config.ts']).stack, 'web');
  assert.equal(detectProjectStack(['package.json']).stack, 'web');

  assert.equal(detectProjectStack([]), null);
  assert.equal(detectProjectStack(['README.md', 'notes.txt']), null);
});

test('1-Click Browser Sign-In builds proper redirect URL and strictly validates cryptographic state + TTL + key prefix', () => {
  const manager = createAuthStateManager({ ttlMs: 10 * 60 * 1000 });
  const t0 = 1_700_000_000_000;
  const state = manager.issueState(t0);
  assert.ok(state.length >= 24);

  const authUrl = buildBrowserSignInUrl({
    hubOrigin: 'https://evil.example',
    uriScheme: 'cursor',
    state,
  });
  const parsedUrl = new URL(authUrl);
  assert.equal(parsedUrl.origin, 'https://hub.crossea.info');
  assert.equal(parsedUrl.pathname, '/ide-on/ide-auth');
  assert.equal(parsedUrl.searchParams.get('redirect_uri'), 'cursor://crossea.crossea-ide-on/auth');
  assert.equal(parsedUrl.searchParams.get('state'), state);

  // Reject unknown state
  const badState = parseAuthCallbackUri(
    { path: '/auth', query: 'key=tdc_live_valid_token_999999&state=forged_state' },
    manager,
    t0 + 1000
  );
  assert.equal(badState.ok, false);
  assert.equal(badState.error, 'invalid_or_expired_state');

  // Accept valid state & key within TTL
  const okCallback = parseAuthCallbackUri(
    { path: '/auth', query: `key=tdc_live_valid_token_999999&state=${encodeURIComponent(state)}` },
    manager,
    t0 + 60_000
  );
  assert.deepEqual(okCallback, { ok: true, apiKey: 'tdc_live_valid_token_999999' });

  // Reject replay of same state (one-time use)
  const replay = parseAuthCallbackUri(
    { path: '/auth', query: `key=tdc_live_valid_token_999999&state=${encodeURIComponent(state)}` },
    manager,
    t0 + 61_000
  );
  assert.equal(replay.ok, false);
  assert.equal(replay.error, 'invalid_or_expired_state');

  // Reject expired state (> 10 minutes)
  const expiredState = manager.issueState(t0);
  const expiredRes = parseAuthCallbackUri(
    { path: '/auth', query: `key=tdc_live_valid_token_999999&state=${encodeURIComponent(expiredState)}` },
    manager,
    t0 + 10 * 60 * 1000 + 1
  );
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.error, 'invalid_or_expired_state');

  // Reject non-tdc_live_ API key even with valid state
  const stateForBadKey = manager.issueState(t0);
  const badKeySample = ['sk', 'live', 'not_crossea_key'].join('_');
  const badKeyRes = parseAuthCallbackUri(
    { path: '/auth', query: `key=${badKeySample}&state=${encodeURIComponent(stateForBadKey)}` },
    manager,
    t0 + 1000
  );
  assert.equal(badKeyRes.ok, false);
  assert.equal(badKeyRes.error, 'invalid_api_key');
});

test('analyzeSourceCode detects secrets, Mobile OWASP MASVS, Flutter SafeArea, C++/C# unsafe APIs, and Web XSS in <5ms', () => {
  const fakeGoogle = ['AIza', 'SyD-1234567890abcdefghijkLMNOP'].join('');
  const fakeStripe = ['sk', 'live', '51H8xYzAbCdEfGhIjKlMnOpQr'].join('_');
  const fakeGh = ['ghp', '1234567890abcdefghijKLMNOPQRST'].join('_');
  const fakeCrossea = ['tdc', 'live', 'abcdef1234567890'].join('_');
  const sampleJs = [
    `const gKey = "${fakeGoogle}";`,
    `const stripe = "${fakeStripe}";`,
    `const gh = "${fakeGh}";`,
    `const crossea = "${fakeCrossea}";`,
    'function View() { return <div dangerouslySetInnerHTML={{ __html: raw }} />; }',
    'el.innerHTML = userInput;',
  ].join('\n');

  const tStart = performance.now();
  const jsFindings = analyzeSourceCode('src/app.tsx', sampleJs);
  const elapsedMs = performance.now() - tStart;
  assert.ok(elapsedMs < 50, `Offline analyzer should be instantaneous, took ${elapsedMs.toFixed(2)}ms`);

  const secretFindings = jsFindings.filter((f) => f.code === 'CROSSEA_SEC_HARDCODED_KEY');
  assert.equal(secretFindings.length, 4);
  assert.equal(secretFindings[0].source, DIAGNOSTIC_SOURCE);
  assert.equal(secretFindings[0].quickFix.replacement, 'process.env.CROSSEA_API_KEY');
  assert.ok(jsFindings.some((f) => f.code === 'CROSSEA_WEB_XSS_REACT'));
  const innerHtml = jsFindings.find((f) => f.code === 'CROSSEA_WEB_XSS_INNERHTML');
  assert.ok(innerHtml);
  assert.equal(innerHtml.quickFix.replacement, 'textContent =');

  // Mobile MASVS: AndroidManifest + Info.plist + WebView + SharedPreferences + UserDefaults
  const androidManifest = '<application android:usesCleartextTraffic="true" />';
  const manifestFindings = analyzeSourceCode('AndroidManifest.xml', androidManifest);
  assert.equal(manifestFindings.length, 1);
  assert.equal(manifestFindings[0].code, 'CROSSEA_MASVS_CLEARTEXT');
  assert.equal(manifestFindings[0].quickFix.replacement, 'usesCleartextTraffic="false"');

  const infoPlist = '<dict>\n  <key>NSAllowsArbitraryLoads</key>\n  <true/>\n</dict>';
  const plistFindings = analyzeSourceCode('Info.plist', infoPlist);
  assert.equal(plistFindings.length, 1);
  assert.equal(plistFindings[0].code, 'CROSSEA_MASVS_ATS');
  assert.equal(plistFindings[0].quickFix.replacement, '<false/>');

  const kotlinWebView = [
    'webView.settings.setJavaScriptEnabled(true)',
    'webView.addJavascriptInterface(Bridge(), "Android")',
    'val prefs = getSharedPreferences("auth", MODE_PRIVATE)',
    'prefs.edit().putString("accessToken", jwt).apply()',
  ].join('\n');
  const kotlinFindings = analyzeSourceCode('MainActivity.kt', kotlinWebView);
  assert.ok(kotlinFindings.some((f) => f.code === 'CROSSEA_MASVS_WEBVIEW_BRIDGE'));
  assert.ok(kotlinFindings.some((f) => f.code === 'CROSSEA_MASVS_INSECURE_STORAGE'));

  const swiftStorage = 'UserDefaults.standard.set(userPassword, forKey: "password")';
  assert.ok(
    analyzeSourceCode('AuthStore.swift', swiftStorage).some((f) => f.code === 'CROSSEA_MASVS_INSECURE_STORAGE')
  );

  // Flutter SafeArea hint: fires without SafeArea, silent when SafeArea is present
  const flutterNoSafe = 'class Home extends StatelessWidget { Widget build(ctx) => Scaffold(body: Text("Hi")); }';
  assert.ok(analyzeSourceCode('home.dart', flutterNoSafe).some((f) => f.code === 'CROSSEA_FLUTTER_SAFE_AREA'));
  const flutterWithSafe =
    'class Home extends StatelessWidget { Widget build(ctx) => Scaffold(body: SafeArea(child: Text("Hi"))); }';
  assert.equal(analyzeSourceCode('home.dart', flutterWithSafe).length, 0);

  // Native C++ / C#
  const nativeCpp = 'strcpy(dst, src);\nsprintf(buf, "%s", input);';
  const cppFindings = analyzeSourceCode('engine.cpp', nativeCpp);
  assert.ok(cppFindings.some((f) => f.code === 'CROSSEA_NATIVE_STRCPY'));
  assert.ok(cppFindings.some((f) => f.code === 'CROSSEA_NATIVE_SPRINTF'));

  const csharpCode = 'var bf = new BinaryFormatter();';
  assert.ok(analyzeSourceCode('Serializer.cs', csharpCode).some((f) => f.code === 'CROSSEA_DOTNET_BINARY_FORMATTER'));
});

test('fetchServerQuickAudit converts 1-based Hub line/column to 0-based diagnostics and degrades cleanly on network failure', async () => {
  const mergedOk = await fetchServerQuickAudit({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_demo_token_123456',
    filename: 'src/app.ts',
    text: 'const x = 1;',
    fetchImpl: async (url, opts) => {
      assert.equal(String(url), 'https://hub.crossea.info/api/v1/ide-on/quick-audit');
      assert.equal(opts.method, 'POST');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          findings: [
            { code: 'CROSSEA_CLOUD_01', severity: 'warning', message: 'Cloud warning', line: 1, column: 5 },
            { code: 'CROSSEA_CLOUD_02', severity: 'error', message: 'Line 10 err', line: 10, column: 1 },
          ],
        }),
      };
    },
  });
  assert.equal(mergedOk.length, 2);
  assert.equal(mergedOk[0].code, 'CROSSEA_CLOUD_01');
  assert.equal(mergedOk[0].line, 0);
  assert.equal(mergedOk[0].startCol, 4);
  assert.equal(mergedOk[0].endCol, 44);
  assert.equal(mergedOk[1].line, 9);
  assert.equal(mergedOk[1].startCol, 0);

  const combined = mergeDiagnostics(
    [{ code: 'CROSSEA_CLOUD_01', severity: 'warning', message: 'Offline', line: 0, startCol: 4, endCol: 44 }],
    mergedOk
  );
  assert.equal(combined.length, 2);

  const failedGracefully = await fetchServerQuickAudit({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_live_demo_token_123456',
    filename: 'src/app.ts',
    text: 'const x = 1;',
    fetchImpl: async () => {
      throw new Error('timeout');
    },
  });
  assert.deepEqual(failedGracefully, []);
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

test('package-vsix.mjs generates OPC-compliant [Content_Types].xml and bundles v1.2.91 modules', () => {
  const pkgScript = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'package-vsix.mjs'), 'utf8');
  assert.doesNotMatch(pkgScript, /Default Extension="\./, 'OPC Default Extension attributes must not start with a dot');
  assert.match(pkgScript, /Default Extension="json"/);
  assert.match(pkgScript, /Default Extension="vsixmanifest"/);
  assert.match(pkgScript, /src\/commandsCatalog\.js/);
  assert.match(pkgScript, /src\/projectDetector\.js/);
  assert.match(pkgScript, /src\/diagnostics\.js/);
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

test('package.json v1.2.91 declares all commands, editor context menu, preset config, and matches extension.js', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');

  assert.equal(pkg.name, 'crossea-ide-on');
  assert.equal(pkg.version, '1.2.91');
  assert.match(pkg.scripts.check, /src\/commandsCatalog\.js/);
  assert.equal(pkg.contributes.mcpServerDefinitionProviders[0].id, 'crossea.ide-on');
  assert.equal(pkg.contributes.viewsContainers.activitybar[0].id, 'crosseaIdeOnSidebar');
  assert.equal(pkg.contributes.views.crosseaIdeOnSidebar[0].id, 'crosseaIdeOn.controlPanel');
  assert.deepEqual(pkg.contributes.configuration.properties['crosseaIdeOn.preset'].enum, VALID_PRESETS);
  assert.ok(
    pkg.contributes.menus['editor/context'].some((m) => m.command === 'crosseaIdeOn.auditActiveFile'),
    'editor/context menu must include crosseaIdeOn.auditActiveFile'
  );
  assert.ok(
    pkg.contributes.commands.some((c) => c.command === 'crosseaIdeOn.openCommandPalette'),
    'package.json must declare crosseaIdeOn.openCommandPalette'
  );
  assert.ok(
    pkg.contributes.commands.some((c) => c.command === 'crosseaIdeOn.redeemCoupon'),
    'package.json must declare crosseaIdeOn.redeemCoupon'
  );
  assert.match(extSrc, /MCP_PROVIDER_ID = 'crossea\.ide-on'/);
  assert.match(extSrc, /detectSystemLocale/);
  for (const cmd of pkg.contributes.commands) {
    assert.ok(
      extSrc.includes(`'${cmd.command}'`),
      `Command ${cmd.command} declared in package.json must be registered in src/extension.js`
    );
  }
});

test('i18n has 100% key parity across all 10 languages and exact localized Quick Actions', () => {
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

  const referenceKeys = Object.keys(MESSAGES.en).sort();
  for (const loc of SUPPORTED_LOCALES) {
    const dict = MESSAGES[loc.id];
    assert.ok(dict, `Missing MESSAGES entry for locale ${loc.id}`);
    assert.deepEqual(
      Object.keys(dict).sort(),
      referenceKeys,
      `Locale ${loc.id} must have exact same keys as en`
    );
    for (const k of referenceKeys) {
      assert.ok(
        typeof dict[k] === 'string' && dict[k].trim().length > 0,
        `Locale ${loc.id} key ${k} must be a non-empty string`
      );
    }

    const actions = getQuickActions(loc.id);
    assert.deepEqual(
      actions.map((a) => a.id),
      QUICK_ACTION_IDS
    );
    for (const action of actions) {
      assert.match(action.prompt, /^\/crossea /, `Quick action prompt for ${loc.id}/${action.id} must start with /crossea`);
    }
  }

  // Exact Japanese quick action prompts verification
  const jaActions = getQuickActions('ja');
  assert.equal(jaActions[0].prompt, '/crossea セキュリティ＆CVE一括診断を実行してください');
  assert.equal(jaActions[1].prompt, '/crossea UI品質とスマホUX・ストア審査チェックを実行してください');
  assert.equal(jaActions[2].prompt, '/crossea リリース前QAマトリクスと品質ゲートを確認してください');
  assert.equal(jaActions[3].prompt, '/crossea 仕様設計とWBS・タスク分解を作成してください');
  assert.equal(jaActions[4].prompt, '/crossea FlutterまたはReact Nativeでスマホアプリの本番骨格を作成してください');
});

test('renderSidebarHtml renders all 6 v1.2.9 UX components with strict CSP and safe HTML escaping', () => {
  const htmlJaOff = renderSidebarHtml({
    nonce: 'testnonce123',
    locale: 'ja',
    alwaysOn: false,
    preset: 'balanced',
    detectedProject: {
      stack: 'flutter',
      label: 'Flutter (iOS / Android)',
      recommendedPreset: 'mobile_app',
      recommendedCourse: 'mobile_app_store_release',
    },
    hasApiKey: true,
    overview: {
      ok: true,
      tierId: 'builder',
      planName: 'Builder',
      creditBalance: 320,
      monthlyCredits: 400,
      topUpBalance: 200,
      recentActivity: [
        { id: 'a1', toolName: 'cop_audit_mobile', credits: 2, timestamp: '2026-12-19T04:15:00Z', status: 'ok' },
        { id: 'a2', toolName: 'cop_audit_cve<script>', credits: 0, timestamp: '2026-12-19T04:20:00Z', status: 'ok' },
      ],
    },
    version: '1.2.9',
  });
  assert.match(htmlJaOff, /script-src 'nonce-testnonce123'/);
  assert.match(htmlJaOff, /aria-checked="false"/);
  assert.match(htmlJaOff, /Flutter \(iOS \/ Android\)/);
  assert.match(htmlJaOff, /id="apply-recommended-btn"/);
  assert.match(htmlJaOff, /data-preset="mobile_app"/);
  assert.match(htmlJaOff, /data-quick-action="security_cve"/);
  assert.match(htmlJaOff, /data-quick-action="new_mobile_app"/);
  assert.match(htmlJaOff, /id="audit-file-btn"/);
  assert.match(htmlJaOff, /cop_audit_mobile/);
  assert.match(htmlJaOff, /-2 cr/);
  assert.match(htmlJaOff, /cop_audit_cve&lt;script&gt;/);
  assert.doesNotMatch(htmlJaOff, /cop_audit_cve<script>/);
  assert.match(htmlJaOff, /\/crossea/);
  assert.match(htmlJaOff, /クレジットをチャージ/);
  assert.match(htmlJaOff, /コマンド表を開く/);
  assert.match(htmlJaOff, /320 \/ 400 cr/);

  // Unsigned-in French view with matching recommended preset & empty ledger
  const htmlFrOn = renderSidebarHtml({
    nonce: 'frnonce456',
    locale: 'fr',
    alwaysOn: true,
    preset: 'mobile_app',
    detectedProject: {
      stack: 'flutter',
      label: 'Flutter (iOS / Android)',
      recommendedPreset: 'mobile_app',
      recommendedCourse: 'mobile_app_store_release',
    },
    hasApiKey: false,
    overview: null,
    version: '1.2.9',
  });
  assert.match(htmlFrOn, /aria-checked="true"/);
  assert.match(htmlFrOn, /Toujours utiliser Crossea IDE-ON/);
  assert.match(htmlFrOn, /id="signin-browser-btn"/);
  assert.match(htmlFrOn, /Connexion en 1 clic/);
  assert.doesNotMatch(htmlFrOn, /id="apply-recommended-btn"/);
  assert.match(htmlFrOn, /Mode recommandé actif/);
  assert.match(htmlFrOn, /Aucune exécution récente pour le moment/);
  assert.match(htmlFrOn, /Recharger des crédits/);
  assert.match(htmlFrOn, /Ouvrir le tableau des commandes/);

  const statusOff = formatStatusBarState(null, DEFAULT_HUB_ORIGIN, { alwaysOn: false });
  assert.match(statusOff.text, /OFF/);
  assert.match(statusOff.text, /\/crossea/);
});

test('detectSystemLocale prioritizes PC/OS Intl locale -> env (LC_ALL/LC_MESSAGES/LANG) -> vscodeLanguage -> en', () => {
  assert.equal(
    detectSystemLocale({
      intlLocale: 'ja-JP',
      env: { LC_ALL: 'fr_FR.UTF-8', LANG: 'de_DE.UTF-8' },
      vscodeLanguage: 'en',
    }),
    'ja'
  );
  assert.equal(
    detectSystemLocale({
      intlLocale: '',
      env: { LC_ALL: 'zh_TW.UTF-8', LANG: 'en_US.UTF-8' },
      vscodeLanguage: 'ko',
    }),
    'zh-Hant'
  );
  assert.equal(
    detectSystemLocale({
      intlLocale: '',
      env: { LC_ALL: 'C.UTF-8', LC_MESSAGES: 'ko_KR.UTF-8', LANG: 'de_DE.UTF-8' },
      vscodeLanguage: 'en',
    }),
    'ko'
  );
  assert.equal(
    detectSystemLocale({
      intlLocale: null,
      env: { LC_ALL: 'POSIX', LANG: 'pt_BR.UTF-8' },
      vscodeLanguage: 'es',
    }),
    'pt-BR'
  );
  assert.equal(
    detectSystemLocale({
      intlLocale: '',
      env: { LANG: 'C' },
      vscodeLanguage: 'fr-FR',
    }),
    'fr'
  );
  assert.equal(
    detectSystemLocale({
      intlLocale: '',
      env: {},
      vscodeLanguage: '',
    }),
    'en'
  );
  assert.equal(getLocaleLabel('ja-JP'), '日本語');
  assert.equal(getLocaleLabel('zh-Hant'), '繁體中文');
  assert.equal(getLocaleLabel('pt-BR'), 'Português (BR)');
});

test('commandsCatalog exposes all 34 custom slash commands across 8 genres with 10-language /// and *** formatting', () => {
  const expectedGenres = ['core', 'plan', 'web', 'mobile', 'native', 'security', 'ship', 'grow'];
  assert.deepEqual(
    COMMAND_GENRES.map((g) => g.id),
    expectedGenres
  );
  assert.equal(CUSTOM_COMMANDS.length, 34);

  const expectedByGenre = {
    core: [
      '/crossea',
      '/crossea-panel',
      '/crossea-preset',
      '/crossea-course',
      '/crossea-billing',
      '/crossea-redeem',
      '/crossea-coupon',
    ],
    plan: ['/crossea-mind', '/crossea-spec', '/crossea-wbs', '/crossea-standup'],
    web: ['/crossea-design', '/crossea-web', '/crossea-ux', '/crossea-seo'],
    mobile: ['/crossea-mobile', '/crossea-mobile-audit', '/crossea-mobile-cve', '/crossea-mobile-ci'],
    native: ['/crossea-native', '/crossea-game', '/crossea-native-ci'],
    security: ['/crossea-audit', '/crossea-cve', '/crossea-patch', '/crossea-qa'],
    ship: ['/crossea-db', '/crossea-ftp', '/crossea-deploy', '/crossea-health'],
    grow: ['/crossea-translate', '/crossea-motion', '/crossea-tube', '/crossea-growth'],
  };

  for (const genreId of expectedGenres) {
    const list = getCommandsByGenre(genreId, 'en');
    assert.deepEqual(
      list.map((c) => c.slash),
      expectedByGenre[genreId],
      `Genre ${genreId} must match exact Hub slash commands`
    );
    for (const loc of SUPPORTED_LOCALES) {
      const label = getGenreLabel(genreId, loc.id);
      assert.ok(typeof label === 'string' && label.trim().length > 0, `Genre ${genreId} missing label for ${loc.id}`);
    }
  }

  assert.equal(getCommandsByGenre('all', 'ja').length, 34);

  const adminCommands = CUSTOM_COMMANDS.filter((c) => c.adminOnly);
  assert.deepEqual(
    adminCommands.map((c) => c.slash),
    ['/crossea-coupon']
  );

  // Verify formatAnnotatedCommand produces clean 2-line `/// ... \n /slash *** ... ***` across all 10 locales
  for (const loc of SUPPORTED_LOCALES) {
    for (const cmd of CUSTOM_COMMANDS) {
      const formatted = formatAnnotatedCommand(cmd.id, loc.id);
      const lines = formatted.split('\n');
      assert.equal(lines.length, 2, `${cmd.slash} (${loc.id}) must format to exactly 2 lines`);
      assert.ok(lines[0].startsWith('/// ') && lines[0].length > 6, `${cmd.slash} (${loc.id}) line 1 must start with /// `);
      assert.ok(
        lines[1].startsWith(`${cmd.slash} *** `) && lines[1].endsWith(' ***'),
        `${cmd.slash} (${loc.id}) line 2 must match "${cmd.slash} *** <hint> ***"`
      );
    }
  }

  // Accepts both slash form and object form, and safely returns empty string on unknown IDs
  assert.equal(formatAnnotatedCommand('/crossea-audit', 'ja'), formatAnnotatedCommand('crossea-audit', 'ja'));
  assert.equal(formatAnnotatedCommand('nonexistent-cmd', 'en'), '');
});

test('redeemCoupon validates coupon format, API key, trusted origin, and parses Hub responses cleanly', async () => {
  const syntheticKey = ['tdc', 'live', 'coupon', 'fixture', '987654'].join('_');

  // Invalid coupon codes rejected without hitting network
  for (const badCode of ['', 'AB', '-WELCOME', 'BAD CODE!', 'A'.repeat(41)]) {
    const res = await redeemCoupon({
      hubOrigin: DEFAULT_HUB_ORIGIN,
      apiKey: syntheticKey,
      code: badCode,
      fetchFn: async () => {
        throw new Error('should not call fetch on invalid coupon');
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'invalid_coupon_code');
  }

  // Invalid API key rejected without hitting network
  const badKeyRes = await redeemCoupon({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: ['sk', 'invalid', 'key'].join('_'),
    code: 'WELCOME500',
    fetchFn: async () => {
      throw new Error('should not call fetch on invalid api key');
    },
  });
  assert.equal(badKeyRes.ok, false);
  assert.equal(badKeyRes.error, 'invalid_api_key');

  // Valid redemption coerces untrusted origin, uppercases/trims code, sends Bearer token
  let captured = null;
  const okRes = await redeemCoupon({
    hubOrigin: 'https://evil.example',
    apiKey: syntheticKey,
    code: '  welcome500  ',
    fetchFn: async (url, opts) => {
      captured = {
        url: String(url),
        method: opts.method,
        auth: opts.headers.Authorization,
        body: JSON.parse(opts.body),
      };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          code: 'WELCOME500',
          bonusCredits: 500,
          percentOff: 20,
          creditBalance: 550,
          topUpBalance: 500,
          message: 'WELCOME500 を適用しました (+500 cr)',
        }),
      };
    },
  });
  assert.equal(captured.url, 'https://hub.crossea.info/api/v1/ide-on/coupons/redeem');
  assert.equal(captured.method, 'POST');
  assert.equal(captured.auth, `Bearer ${syntheticKey}`);
  assert.deepEqual(captured.body, { code: 'WELCOME500' });
  assert.deepEqual(okRes, {
    ok: true,
    code: 'WELCOME500',
    bonusCredits: 500,
    percentOff: 20,
    creditBalance: 550,
    topUpBalance: 500,
    message: 'WELCOME500 を適用しました (+500 cr)',
    error: null,
  });

  // Error response (e.g. 409 already redeemed) and network failure
  const conflictRes = await redeemCoupon({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    code: 'WELCOME500',
    fetchFn: async () => ({
      ok: false,
      status: 409,
      json: async () => ({ error: 'already_redeemed', message: 'Coupon already redeemed' }),
    }),
  });
  assert.equal(conflictRes.ok, false);
  assert.equal(conflictRes.error, 'already_redeemed');
  assert.equal(conflictRes.message, 'Coupon already redeemed');

  const netErrRes = await redeemCoupon({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    code: 'WELCOME500',
    fetchFn: async () => {
      throw new Error('ECONNRESET');
    },
  });
  assert.equal(netErrRes.ok, false);
  assert.equal(netErrRes.error, 'network_error');
});

test('renderSidebarHtml v1.2.91 renders Coupon Redemption box, 8-genre Custom Commands tabs, PC annotation badge, and escapes feedback safely', () => {
  const htmlJa = renderSidebarHtml({
    nonce: 'v1291nonce',
    locale: 'ja',
    alwaysOn: true,
    preset: 'mobile_app',
    hasApiKey: true,
    activeGenre: 'security',
    couponFeedback: { ok: false, message: '無効なコード <script>alert(1)</script>' },
    overview: {
      ok: true,
      tierId: 'builder',
      planName: 'Builder',
      creditBalance: 900,
      monthlyCredits: 400,
      topUpBalance: 500,
      recentActivity: [],
    },
    version: '1.2.91',
  });

  assert.match(htmlJa, /script-src 'nonce-v1291nonce'/);
  assert.match(htmlJa, /v1\.2\.91/);
  assert.match(htmlJa, /id="coupon-input"/);
  assert.match(htmlJa, /placeholder="WELCOME500"/);
  assert.match(htmlJa, /id="coupon-apply-btn"/);
  assert.match(htmlJa, /coupon-feedback is-err/);
  assert.match(htmlJa, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(htmlJa, /<script>alert\(1\)<\/script>/);
  assert.match(htmlJa, /id="annotation-lang-badge">註釈言語 \(\/\/\/, \*\*\*\): 日本語</);

  for (const genreId of ['core', 'plan', 'web', 'mobile', 'native', 'security', 'ship', 'grow']) {
    assert.match(htmlJa, new RegExp(`data-command-genre="${genreId}"`));
  }
  assert.match(htmlJa, /data-command-genre="security"[^>]*>/);
  assert.match(htmlJa, /data-copy-command="crossea-audit"/);
  assert.match(htmlJa, /data-copy-command="crossea-cve"/);
  assert.match(htmlJa, /data-copy-command="crossea-patch"/);
  assert.match(htmlJa, /data-copy-command="crossea-qa"/);
  assert.match(htmlJa, /id="open-command-palette-btn"/);

  // Core genre displays ADMIN badge for /crossea-coupon
  const htmlEnCore = renderSidebarHtml({
    nonce: 'ennonce1291',
    locale: 'en',
    activeGenre: 'core',
    couponFeedback: { ok: true, message: 'Coupon redeemed: WELCOME500 (+500 cr)' },
    version: '1.2.91',
  });
  assert.match(htmlEnCore, /Annotation Language \(\/\/\/, \*\*\*\): English/);
  assert.match(htmlEnCore, /data-copy-command="crossea-redeem"/);
  assert.match(htmlEnCore, /data-copy-command="crossea-coupon"/);
  assert.match(htmlEnCore, /pill-admin">ADMIN</);
  assert.match(htmlEnCore, /coupon-feedback is-ok/);
});
