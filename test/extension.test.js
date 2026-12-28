'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const {
  DEFAULT_ENDPOINT,
  DEFAULT_HUB_ORIGIN,
  VALID_PRESETS,
  VALID_TRAINING_LEVELS,
  normalizePreset,
  normalizeTrainingLevel,
  normalizeRecentActivity,
  resolveTrustedEndpoint,
  buildPortalUrls,
  createAuthStateManager,
  buildBrowserSignInUrl,
  parseAuthCallbackUri,
  exchangeAuthCode,
  isCrosseaBearerToken,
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
  VALID_TRAINING_LEVELS: GENERATOR_TRAINING_LEVELS,
  normalizeTrainingLevel: normalizeTrainingLevelFromGen,
  redactSecretsZdr,
  generateTrainingPack,
  fetchCloudTrainingEnrichment,
} = require('../src/trainingGenerator');
const {
  EXPORT_FORMATS,
  buildDocxBuffer,
  buildPptxBuffer,
  buildSlidesHtml,
  buildPdfBuffer,
  buildExportPayloadFromTrainingPack,
  exportToHubOfficeApi,
} = require('../src/officeExporter');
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
const { renderSidebarHtml, formatCompactTokens } = require('../src/sidebar');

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

test('package-vsix.mjs generates OPC-compliant [Content_Types].xml and bundles v1.2.97 modules', () => {
  const pkgScript = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'package-vsix.mjs'), 'utf8');
  assert.doesNotMatch(pkgScript, /Default Extension="\./, 'OPC Default Extension attributes must not start with a dot');
  assert.match(pkgScript, /Default Extension="json"/);
  assert.match(pkgScript, /Default Extension="vsixmanifest"/);
  assert.match(pkgScript, /src\/commandsCatalog\.js/);
  assert.match(pkgScript, /src\/projectDetector\.js/);
  assert.match(pkgScript, /src\/diagnostics\.js/);
  assert.match(pkgScript, /src\/trainingCurriculum\.js/);
  assert.match(pkgScript, /src\/trainingGenerator\.js/);
  assert.match(pkgScript, /src\/officeExporter\.js/);
  assert.match(pkgScript, /Microsoft\.VisualStudio\.Services\.Links\.GitHub" Value="\$\{xmlEscape\(repoGitUrl\)\}"/);
  assert.match(pkgScript, /Microsoft\.VisualStudio\.Services\.Links\.Getstarted" Value="\$\{xmlEscape\(repoGitUrl\)\}"/);
  assert.match(pkgScript, /Microsoft\.VisualStudio\.Services\.Links\.Source" Value="\$\{xmlEscape\(repoGitUrl\)\}"/);
  assert.match(pkgScript, /Microsoft\.VisualStudio\.Services\.Links\.Learn" Value="\$\{xmlEscape\(pkg\.homepage\)\}"/);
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

test('package.json v1.2.97 declares all commands, editor context menu, preset & training config, and matches extension.js', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');

  assert.equal(pkg.name, 'crossea-ide-on');
  assert.equal(pkg.version, '1.6.11');
  assert.match(pkg.scripts.check, /src\/commandsCatalog\.js/);
  assert.match(pkg.scripts.check, /src\/trainingSessionCoach\.js/);
  assert.match(pkg.scripts.check, /src\/trainingGenerator\.js/);
  assert.match(pkg.scripts.check, /src\/officeExporter\.js/);
  assert.equal(pkg.contributes.mcpServerDefinitionProviders[0].id, 'crossea.ide-on');
  assert.equal(pkg.contributes.viewsContainers.activitybar[0].id, 'crosseaIdeOnSidebar');
  assert.equal(pkg.contributes.views.crosseaIdeOnSidebar[0].id, 'crosseaIdeOn.controlPanel');
  assert.deepEqual(pkg.contributes.configuration.properties['crosseaIdeOn.preset'].enum, VALID_PRESETS);
  assert.equal(pkg.contributes.configuration.properties['crosseaIdeOn.trainingMode'].type, 'boolean');
  assert.equal(pkg.contributes.configuration.properties['crosseaIdeOn.trainingMode'].default, false);
  assert.deepEqual(
    pkg.contributes.configuration.properties['crosseaIdeOn.trainingLevel'].enum,
    VALID_TRAINING_LEVELS
  );
  assert.equal(pkg.contributes.configuration.properties['crosseaIdeOn.trainingLevel'].default, 'beginner');
  assert.ok(
    pkg.contributes.menus['editor/context'].some((m) => m.command === 'crosseaIdeOn.auditActiveFile'),
    'editor/context menu must include crosseaIdeOn.auditActiveFile'
  );
  assert.ok(
    pkg.contributes.menus['editor/context'].some((m) => m.command === 'crosseaIdeOn.generateTrainingPack'),
    'editor/context menu must include crosseaIdeOn.generateTrainingPack'
  );
  for (const requiredCmd of [
    'crosseaIdeOn.openCommandPalette',
    'crosseaIdeOn.redeemCoupon',
    'crosseaIdeOn.toggleTrainingMode',
    'crosseaIdeOn.setTrainingLevel',
    'crosseaIdeOn.generateTrainingPack',
    'crosseaIdeOn.generateDbTrainingPack',
    'crosseaIdeOn.exportTrainingFormat',
    'crosseaIdeOn.exportGoogleDoc',
  ]) {
    assert.ok(
      pkg.contributes.commands.some((c) => c.command === requiredCmd),
      `package.json must declare ${requiredCmd}`
    );
  }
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

test('commandsCatalog exposes all 36 custom slash commands across 8 genres including /crossea-training and /crossea-export with 10-language /// and *** formatting', () => {
  const expectedGenres = ['core', 'plan', 'web', 'mobile', 'native', 'security', 'ship', 'grow'];
  assert.deepEqual(
    COMMAND_GENRES.map((g) => g.id),
    expectedGenres
  );
  assert.equal(CUSTOM_COMMANDS.length, 42);

  const expectedByGenre = {
    core: [
      '/crossea',
      '/crossea-panel',
      '/crossea-preset',
      '/crossea-course',
      '/crossea-billing',
      '/crossea-redeem',
      '/crossea-coupon',
      '/crossea-training',
      '/crossea-export',
      '/crossea-session-report',
    ],
    plan: ['/crossea-mind', '/crossea-spec', '/crossea-wbs', '/crossea-standup', '/crossea-ideation-coach', '/crossea-team'],
    web: ['/crossea-design', '/crossea-web', '/crossea-ux', '/crossea-seo', '/crossea-visual'],
    mobile: ['/crossea-mobile', '/crossea-mobile-audit', '/crossea-mobile-cve', '/crossea-mobile-ci'],
    native: ['/crossea-native', '/crossea-game', '/crossea-native-ci'],
    security: ['/crossea-audit', '/crossea-cve', '/crossea-patch', '/crossea-qa'],
    ship: ['/crossea-db', '/crossea-ftp', '/crossea-deploy', '/crossea-health'],
    grow: ['/crossea-translate', '/crossea-motion', '/crossea-tube', '/crossea-growth', '/crossea-cms', '/crossea-editor'],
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

  assert.equal(getCommandsByGenre('all', 'ja').length, 42);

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

test('cloud sync parses and updates trainingMode and trainingLevel safely in fetchBillingOverview & updateCloudProfile', async () => {
  assert.deepEqual(VALID_TRAINING_LEVELS, ['beginner', 'student', 'new_hire']);
  assert.deepEqual(GENERATOR_TRAINING_LEVELS, ['beginner', 'student', 'new_hire']);
  assert.equal(normalizeTrainingLevel('student'), 'student');
  assert.equal(normalizeTrainingLevel('new-hire'), 'new_hire');
  assert.equal(normalizeTrainingLevelFromGen('invalid_level', 'beginner'), 'beginner');

  const syntheticKey = ['tdc', 'live', 'training', 'sync', 'fixture'].join('_');

  const overview = await fetchBillingOverview({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tenantId: 'ten_train',
        profile: {
          alwaysOn: true,
          preset: 'web_craft',
          trainingMode: true,
          trainingLevel: 'new_hire',
        },
        account: {
          tierId: 'builder',
          planName: 'Builder',
          creditBalance: 380,
          monthlyCredits: 400,
          billingState: 'ok',
        },
      }),
    }),
  });
  assert.equal(overview.ok, true);
  assert.deepEqual(overview.profile, {
    alwaysOn: true,
    preset: 'web_craft',
    trainingMode: true,
    trainingLevel: 'new_hire',
  });

  // Invalid trainingLevel rejected before hitting network
  const badLevel = await updateCloudProfile({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    patch: { trainingLevel: 'expert_only' },
    fetchImpl: async () => {
      throw new Error('should not call fetch on invalid trainingLevel');
    },
  });
  assert.equal(badLevel.ok, false);
  assert.equal(badLevel.error, 'invalid_training_level');

  // Valid trainingMode + trainingLevel PUT
  let captured = null;
  const okPut = await updateCloudProfile({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    patch: { trainingMode: true, trainingLevel: 'student' },
    fetchImpl: async (url, opts) => {
      captured = { url: String(url), method: opts.method, body: JSON.parse(opts.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          profile: {
            alwaysOn: true,
            preset: 'balanced',
            trainingMode: true,
            trainingLevel: 'student',
          },
        }),
      };
    },
  });
  assert.equal(okPut.ok, true);
  assert.equal(captured.url, 'https://hub.crossea.info/api/v1/ide-on/profile');
  assert.equal(captured.method, 'PUT');
  assert.deepEqual(captured.body, { trainingMode: true, trainingLevel: 'student' });
  assert.equal(okPut.profile.trainingMode, true);
  assert.equal(okPut.profile.trainingLevel, 'student');
});

test('generateTrainingPack creates valid Motion DSL v2.0 (0 connector-block overlaps) and XSS-safe localized HTML across all 3 levels', () => {
  const sampleTs = [
    'import express from "express";',
    'const app = express();',
    'export async function loadOrders(userId: string) {',
    '  if (!userId) {',
    '    throw new Error("missing userId");',
    '  }',
    '  try {',
    '    const res = await fetch("/api/orders/" + userId);',
    '    return await res.json();',
    '  } catch (err) {',
    '    return [];',
    '  }',
    '}',
    'app.get("/orders/:id", async (req, res) => {',
    '  const items = await loadOrders(req.params.id);',
    '  res.json(items.map((x) => x.id));',
    '});',
  ].join('\n');

  for (const level of VALID_TRAINING_LEVELS) {
    const pack = generateTrainingPack({
      filename: 'src/orderService.ts',
      code: sampleTs,
      language: 'typescript',
      level,
      locale: 'ja',
      projectName: 'Crossea Shop',
      nonce: 'trainnonce1295',
    });

    assert.equal(pack.slug, 'orderservice-ts');
    assert.equal(pack.htmlFilename, 'orderservice-ts.training.html');
    assert.equal(pack.motionJsonFilename, 'orderservice-ts.motion.json');
    assert.equal(pack.motionJson.schemaVersion, '2.0');
    assert.deepEqual(pack.motionJson.layoutPolicy, {
      collisionFreeCorridors: true,
      layerOrder: ['guides', 'inactive_edges', 'nodes', 'active_edges', 'pills'],
      calloutZone: 'dedicated_bottom_band',
    });
    assert.ok(pack.motionJson.graph.nodes.length >= 4);
    assert.ok(pack.motionJson.graph.edges.length >= 4);
    assert.ok(pack.motionJson.scenes.length >= 4);
    assert.equal(pack.summary.level, level);
    assert.equal(pack.summary.quizCount, 5);
    assert.ok(pack.summary.importCount >= 1);
    assert.ok(pack.summary.symbolCount >= 2);
    assert.ok(pack.summary.controlFlowCount >= 2);
    assert.ok(pack.summary.ioCallCount >= 1);

    // Geometric verification: 0 connector segment interiors overlap any node rectangle
    const nodes = pack.motionJson.graph.nodes;
    const callout = pack.motionJson.canvas.calloutBand;
    for (const node of nodes) {
      assert.ok(
        node.y + node.height < callout.y,
        `Node ${node.id} must stay strictly above dedicated bottom callout band`
      );
    }
    for (const edge of pack.motionJson.graph.edges) {
      assert.ok(edge.points.length >= 2);
      for (let i = 0; i < edge.points.length - 1; i += 1) {
        const p1 = edge.points[i];
        const p2 = edge.points[i + 1];
        const isHoriz = p1.y === p2.y;
        const isVert = p1.x === p2.x;
        assert.ok(isHoriz || isVert, `Edge ${edge.id} segment ${i} must be strictly orthogonal`);
        const minX = Math.min(p1.x, p2.x);
        const maxX = Math.max(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxY = Math.max(p1.y, p2.y);
        for (const node of nodes) {
          const overlapsInterior =
            maxX > node.x &&
            minX < node.x + node.width &&
            maxY > node.y &&
            minY < node.y + node.height;
          assert.equal(
            overlapsInterior,
            false,
            `Edge ${edge.id} segment ${i} must not cross interior of node ${node.id}`
          );
        }
      }
    }

    // HTML quality, strict CSP, Warm Paper + Deep Sea Teal, 5-layer SVG order, controls, quiz
    assert.match(pack.htmlContent, /script-src 'nonce-trainnonce1295'/);
    assert.match(pack.htmlContent, /#FAF9F6/);
    assert.match(pack.htmlContent, /#1E4D5C/);
    assert.doesNotMatch(pack.htmlContent, /https?:\/\/cdn\./i);
    assert.match(pack.htmlContent, new RegExp(`data-training-level="${level}"`));
    assert.match(pack.htmlContent, /id="download-motion-btn"/);
    assert.match(pack.htmlContent, /id="motion-play-btn"/);
    assert.match(pack.htmlContent, /id="multi-format-export-bar"/);
    assert.match(pack.htmlContent, /id="toggle-slide-mode-btn"/);
    assert.match(pack.htmlContent, /id="print-pdf-btn"/);
    assert.match(pack.htmlContent, /id="record-video-btn"/);
    assert.match(pack.htmlContent, /id="copy-export-cmd-btn"/);
    assert.match(pack.htmlContent, /\/crossea-export/);
    assert.match(pack.htmlContent, /data-quiz-check="0"/);
    assert.match(pack.htmlContent, /data-quiz-check="2"/);
    const idxGuides = pack.htmlContent.indexOf('data-layer="guides"');
    const idxInactive = pack.htmlContent.indexOf('data-layer="inactive_edges"');
    const idxNodes = pack.htmlContent.indexOf('data-layer="nodes"');
    const idxActive = pack.htmlContent.indexOf('data-layer="active_edges"');
    const idxPills = pack.htmlContent.indexOf('data-layer="pills"');
    assert.ok(
      idxGuides > 0 &&
        idxGuides < idxInactive &&
        idxInactive < idxNodes &&
        idxNodes < idxActive &&
        idxActive < idxPills,
      'SVG must enforce exact 5-layer z-order: guides -> inactive_edges -> nodes -> active_edges -> pills'
    );
  }

  // XSS escaping & multi-language smoke test (Python, Dart, Swift, Kotlin, C#, Go, Rust)
  const xssPack = generateTrainingPack({
    filename: 'evil<img src=x onerror=alert(1)>.py',
    code: 'import os\ndef greet(name):\n    return "</script><img src=x onerror=alert(1)>"\n',
    language: 'python',
    level: 'beginner',
    locale: 'en',
    projectName: 'Proj<b>bold</b>',
    nonce: 'xssnonce99',
  });
  assert.doesNotMatch(xssPack.htmlContent, /<img src=x onerror=alert\(1\)>/);
  assert.doesNotMatch(xssPack.htmlContent, /<\/script><img src=x/);
  assert.match(xssPack.htmlContent, /evil&lt;img src=x onerror=alert\(1\)&gt;\.py/);
  assert.match(xssPack.htmlContent, /Proj&lt;b&gt;bold&lt;\/b&gt;/);
  assert.match(xssPack.htmlContent, /Beginner/);

  for (const [fname, snippet, expectedLang] of [
    ['main.dart', 'import "package:flutter/material.dart";\nclass Home extends StatelessWidget {}\n', 'dart'],
    ['App.swift', 'import SwiftUI\nstruct AppView: View { func load() {} }\n', 'swift'],
    ['Main.kt', 'package demo\nfun main() { if (true) println("ok") }\n', 'kotlin'],
    ['Program.cs', 'using System;\nclass App { void Run() {} }\n', 'csharp'],
    ['main.go', 'package main\nimport "net/http"\nfunc handle() {}\n', 'go'],
    ['lib.rs', 'use std::fs;\npub fn process() -> Result<(), ()> { Ok(()) }\n', 'rust'],
  ]) {
    const p = generateTrainingPack({ filename: fname, code: snippet, level: 'student', locale: 'fr' });
    assert.equal(p.summary.language, expectedLang);
    assert.equal(p.motionJson.schemaVersion, '2.0');
  }
});

test('renderSidebarHtml v1.2.95 renders Training Mode Card with ON/OFF switch, 3 audience level buttons, 1-click Generate button, and 5 Multi-Format Export buttons', () => {
  const htmlJaTrainingOn = renderSidebarHtml({
    nonce: 'v1295nonce',
    locale: 'ja',
    alwaysOn: true,
    preset: 'web_craft',
    trainingMode: true,
    trainingLevel: 'new_hire',
    activeGenre: 'core',
    version: '1.2.95',
  });

  assert.match(htmlJaTrainingOn, /script-src 'nonce-v1295nonce'/);
  assert.match(htmlJaTrainingOn, /v1\.2\.95/);
  assert.match(htmlJaTrainingOn, /id="training-toggle-btn"/);
  assert.match(htmlJaTrainingOn, /id="training-toggle-btn"[^<>]*aria-checked="true"/);
  assert.match(htmlJaTrainingOn, /data-training-level="beginner"/);
  assert.match(htmlJaTrainingOn, /data-training-level="student"/);
  assert.match(htmlJaTrainingOn, /data-training-level="new_hire" aria-pressed="true"/);
  assert.match(htmlJaTrainingOn, /id="generate-training-btn"[^<>]*>解説HTML＋Motion JSONを作成</);
  assert.match(htmlJaTrainingOn, /data-export-format="slides"[^<>]*>スライド</);
  assert.match(htmlJaTrainingOn, /data-export-format="docx"[^<>]*>Word \(\.docx\)</);
  assert.match(htmlJaTrainingOn, /data-export-format="pdf"[^<>]*>PDF</);
  assert.match(htmlJaTrainingOn, /data-export-format="mp4"[^<>]*>MP4動画</);
  assert.match(htmlJaTrainingOn, /data-export-format="google_docs"[^<>]*>Google Docs</);
  assert.match(htmlJaTrainingOn, /data-copy-command="crossea-training"/);
  assert.match(htmlJaTrainingOn, /data-copy-command="crossea-export"/);

  const htmlEnTrainingOff = renderSidebarHtml({
    nonce: 'v1295en',
    locale: 'en',
    alwaysOn: false,
    trainingMode: false,
    trainingLevel: 'beginner',
    version: '1.2.95',
  });
  assert.match(htmlEnTrainingOff, /id="training-toggle-btn"[^<>]*aria-checked="false"/);
  assert.match(htmlEnTrainingOff, /data-training-level="beginner" aria-pressed="true"/);
  assert.match(htmlEnTrainingOff, /id="generate-training-btn"[^<>]*>Generate HTML \+ Motion JSON</);
  assert.match(htmlEnTrainingOff, /data-export-format="slides"[^<>]*>Slides</);
  assert.match(htmlEnTrainingOff, /data-export-format="mp4"[^<>]*>MP4 Video</);
});

function parseZipEntries(zipBuf) {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= zipBuf.length && zipBuf.readUInt32LE(offset) === 0x04034b50) {
    const compressionMethod = zipBuf.readUInt16LE(offset + 8);
    const compressedSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = zipBuf.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const dataStart = nameStart + nameLen + extraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compressedSize);
    const rawData = compressionMethod === 8 ? zlib.inflateRawSync(compData) : compData;
    entries.set(name, rawData.toString('utf8'));
    offset = dataStart + compressedSize;
  }
  return entries;
}

test('officeExporter generates valid OOXML .docx and .pptx ZIP archives, 16:9 HTML slides, valid PDF 1.4, and calls Hub Office API safely', async () => {
  assert.deepEqual(EXPORT_FORMATS, [
    'html',
    'slides_html',
    'docx',
    'pptx',
    'pdf',
    'motion_json',
    'mp4',
    'google_docs',
    'google_slides',
    'google_sheets',
  ]);

  const pack = generateTrainingPack({
    filename: 'src/checkout.ts',
    code: 'import { pay } from "./stripe";\nexport async function runCheckout(id: string) {\n  if (!id) throw new Error("missing");\n  return await pay(id);\n}\n',
    language: 'typescript',
    level: 'beginner',
    locale: 'ja',
    projectName: 'ShopApp',
  });
  const payload = buildExportPayloadFromTrainingPack(pack);

  // 1. Valid OOXML .docx ZIP
  const tDocx0 = performance.now();
  const docxBuf = buildDocxBuffer({
    title: `${payload.title} <script> & "test"`,
    subtitle: payload.subtitle,
    sections: payload.sections,
    glossary: payload.glossary,
    quiz: payload.quiz,
    codeSnippet: payload.codeSnippet,
    locale: 'ja',
  });
  const docxElapsedMs = performance.now() - tDocx0;
  assert.ok(Buffer.isBuffer(docxBuf) && docxBuf.length > 500);
  assert.equal(docxBuf.readUInt32LE(0), 0x04034b50, '.docx must start with PK ZIP local header');
  assert.ok(docxElapsedMs < 150, `.docx generation should be super fast, took ${docxElapsedMs.toFixed(2)}ms`);

  const docxEntries = parseZipEntries(docxBuf);
  for (const requiredPart of [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/styles.xml',
    'word/_rels/document.xml.rels',
  ]) {
    assert.ok(docxEntries.has(requiredPart), `.docx ZIP must contain ${requiredPart}`);
  }
  const wordDocXml = docxEntries.get('word/document.xml');
  assert.match(wordDocXml, /<w:document/);
  assert.match(wordDocXml, /checkout\.ts/);
  assert.match(wordDocXml, /&lt;script&gt; &amp; &quot;test&quot;/);
  assert.doesNotMatch(wordDocXml, /<script>/);
  assert.match(wordDocXml, /runCheckout/);
  assert.match(docxEntries.get('word/styles.xml'), /1E4D5C/);

  // 2. Valid OOXML 16:9 .pptx ZIP
  const tPptx0 = performance.now();
  const pptxBuf = buildPptxBuffer({
    title: payload.title,
    subtitle: payload.subtitle,
    slides: payload.slides,
    locale: 'ja',
  });
  const pptxElapsedMs = performance.now() - tPptx0;
  assert.ok(Buffer.isBuffer(pptxBuf) && pptxBuf.length > 800);
  assert.equal(pptxBuf.readUInt32LE(0), 0x04034b50, '.pptx must start with PK ZIP local header');
  assert.ok(pptxElapsedMs < 150, `.pptx generation should be super fast, took ${pptxElapsedMs.toFixed(2)}ms`);

  const pptxEntries = parseZipEntries(pptxBuf);
  for (const requiredPart of [
    '[Content_Types].xml',
    '_rels/.rels',
    'ppt/presentation.xml',
    'ppt/_rels/presentation.xml.rels',
    'ppt/slides/slide1.xml',
    'ppt/slides/slide2.xml',
  ]) {
    assert.ok(pptxEntries.has(requiredPart), `.pptx ZIP must contain ${requiredPart}`);
  }
  assert.match(pptxEntries.get('ppt/presentation.xml'), /cx="12192000" cy="6858000"/);
  assert.match(pptxEntries.get('ppt/slides/slide1.xml'), /checkout\.ts/);

  // 3. Self-contained 16:9 HTML Slides Deck
  const slidesHtml = buildSlidesHtml({
    title: 'Deck <img src=x onerror=alert(1)>',
    subtitle: payload.subtitle,
    slides: payload.slides,
    motionJson: pack.motionJson,
    locale: 'ja',
    nonce: 'slidesnonce99',
  });
  assert.match(slidesHtml, /script-src 'nonce-slidesnonce99'/);
  assert.doesNotMatch(slidesHtml, /https?:\/\/cdn\./i);
  assert.doesNotMatch(slidesHtml, /<img src=x onerror=alert\(1\)>/);
  assert.match(slidesHtml, /aspect-ratio: 16 \/ 9/);
  assert.match(slidesHtml, /@media print/);
  assert.match(slidesHtml, /ArrowRight/);
  assert.match(slidesHtml, /<svg class="flow-svg"/);

  // 4. Valid PDF 1.4 binary buffer with exact xref byte offsets & multi-page support
  const manySections = Array.from({ length: 18 }, (_, i) => ({
    heading: `Section ${i + 1}: 解説ブロック`,
    body: `Detailed walkthrough paragraph ${i + 1} covering checkout.ts flow, error handling, and onboarding tips.`,
    bullets: ['Verify inputs and types', 'Handle async errors safely'],
  }));
  const pdfBuf = buildPdfBuffer({
    title: 'checkout.ts — Crossea Training',
    subtitle: 'Beginner Guide',
    sections: manySections,
    locale: 'ja',
  });
  assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.length > 1000);
  const pdfText = pdfBuf.toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4\n'), 'PDF must start with %PDF-1.4');
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'), 'PDF must end with %%EOF');
  assert.match(pdfText, /\/Type \/Catalog/);
  assert.match(pdfText, /\/Type \/Pages/);
  assert.match(pdfText, /\/Count [2-9]/, 'Many sections should automatically paginate into multiple PDF pages');
  const startxrefMatch = pdfText.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startxrefMatch, 'PDF must include valid startxref offset');
  const xrefPos = Number(startxrefMatch[1]);
  assert.equal(pdfBuf.subarray(xrefPos, xrefPos + 4).toString('latin1'), 'xref', 'startxref must point exactly to xref');

  // 5. exportToHubOfficeApi validation, Google Docs success, and Google OAuth required handling
  const syntheticKey = ['tdc', 'live', 'office', 'export', '123456'].join('_');
  const badKey = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'not_valid',
    payload: { format: 'google_docs' },
    fetchFn: async () => {
      throw new Error('should not fetch');
    },
  });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, 'invalid_api_key');

  const badFmt = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    payload: { format: 'exe_malware' },
    fetchFn: async () => {
      throw new Error('should not fetch');
    },
  });
  assert.equal(badFmt.ok, false);
  assert.equal(badFmt.error, 'invalid_export_format');

  let capturedReq = null;
  const gdocOk = await exportToHubOfficeApi({
    hubOrigin: 'https://untrusted.attacker.test',
    apiKey: syntheticKey,
    payload: { ...payload, format: 'google_docs' },
    fetchFn: async (url, opts) => {
      capturedReq = { url: String(url), method: opts.method, auth: opts.headers.Authorization, body: JSON.parse(opts.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          format: 'google_docs',
          fileId: 'gdoc_abc123',
          webViewLink: 'https://docs.google.com/document/d/gdoc_abc123/edit',
        }),
      };
    },
  });
  assert.equal(capturedReq.url, 'https://hub.crossea.info/api/v1/ide-on/export/office');
  assert.equal(capturedReq.method, 'POST');
  assert.equal(capturedReq.auth, `Bearer ${syntheticKey}`);
  assert.equal(capturedReq.body.format, 'google_docs');
  assert.equal(gdocOk.ok, true);
  assert.equal(gdocOk.webViewLink, 'https://docs.google.com/document/d/gdoc_abc123/edit');

  const oauthNeeded = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    payload: { ...payload, format: 'google_slides' },
    fetchFn: async () => ({
      ok: false,
      status: 412,
      json: async () => ({
        error: 'google_oauth_required',
        connectUrl: 'https://hub.crossea.info/ide-on?connect=google',
        message: 'Connect Google Workspace first',
      }),
    }),
  });
  assert.equal(oauthNeeded.ok, false);
  assert.equal(oauthNeeded.needsOAuth, true);
  assert.equal(oauthNeeded.connectUrl, 'https://hub.crossea.info/ide-on?connect=google');

  // (a) Hub HTTP 200 nested googleWorkspace oauth_required_or_ready_payload
  const http200OAuth = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    payload: { ...payload, format: 'google_docs' },
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        format: 'google_docs',
        googleWorkspace: {
          mode: 'oauth_required_or_ready_payload',
          authConnectUrl: 'https://hub.crossea.info/ide-on#oauth-connectors-heading',
        },
      }),
    }),
  });
  assert.equal(http200OAuth.ok, false);
  assert.equal(http200OAuth.needsOAuth, true);
  assert.equal(http200OAuth.error, 'oauth_required');
  assert.equal(http200OAuth.connectUrl, 'https://hub.crossea.info/ide-on#oauth-connectors-heading');

  // (b) Nested googleWorkspace success with webViewLink, fileId, exportUrls + failure payload ok:false
  const nestedGwOk = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    payload: { ...payload, format: 'google_slides' },
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        format: 'google_slides',
        googleWorkspace: {
          webViewLink: 'https://docs.google.com/presentation/d/slide_xyz/edit',
          fileId: 'slide_xyz',
          exportUrls: { pdf: 'https://docs.google.com/presentation/d/slide_xyz/export/pdf' },
        },
      }),
    }),
  });
  assert.equal(nestedGwOk.ok, true);
  assert.equal(nestedGwOk.webViewLink, 'https://docs.google.com/presentation/d/slide_xyz/edit');
  assert.equal(nestedGwOk.fileId, 'slide_xyz');
  assert.deepEqual(nestedGwOk.exportUrls, { pdf: 'https://docs.google.com/presentation/d/slide_xyz/export/pdf' });

  const nestedFail = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    payload: { ...payload, format: 'google_docs' },
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        googleWorkspace: { ok: false, error: 'drive_quota_exceeded' },
      }),
    }),
  });
  assert.equal(nestedFail.ok, false);
  assert.equal(nestedFail.error, 'drive_quota_exceeded');

  // (c) contentBase64 & contentText preserved for MP4/office payloads
  const sampleB64 = Buffer.from('fake-mp4-bytes').toString('base64');
  const mp4Res = await exportToHubOfficeApi({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syntheticKey,
    payload: { ...payload, format: 'mp4' },
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        format: 'mp4',
        contentBase64: sampleB64,
        contentText: '',
        mimeType: 'video/mp4',
      }),
    }),
  });
  assert.equal(mp4Res.ok, true);
  assert.equal(mp4Res.contentBase64, sampleB64);
  assert.equal(mp4Res.contentText, '');

  // (d) buildExportPayloadFromTrainingPack emits Hub contract fields
  assert.deepEqual(payload.slidesData, payload.slides);
  assert.equal(payload.code, payload.codeSnippet);
  assert.equal(payload.htmlContent, pack.htmlContent);
  assert.ok(payload.glossary.length > 0);
  for (const g of payload.glossary) {
    assert.ok(typeof g.explanation === 'string' && g.explanation.length > 0);
    assert.equal(g.explanation, g.definition);
  }
  assert.ok(payload.quiz.length === 5);
  for (const q of payload.quiz) {
    assert.ok(Number.isInteger(q.answerIndex));
    assert.equal(q.answerIndex, q.correctIndex);
  }
});

test('trainingGenerator redacts secrets (ZDR) from HTML/codeSnippet and calls /api/v1/ide-on/training/generate', async () => {
  const synthGoogle = ['AIza', 'SyA1234567890abcdefghijklmnoPQRST'].join('');
  const synthStripeLive = ['sk', 'live', '51AbCdEfGhIjKlMnOpQrStUv'].join('_');
  const synthStripeTest = ['sk', 'test', '51ZyXwVuTsRqPoNmLkJiHgFe'].join('_');
  const synthGhp = ['ghp', '1234567890abcdefghijKLMNOPQRST'].join('_');
  const synthGhPat = ['github', 'pat', '11ABCDEF0123456789_xyz987654321'].join('_');
  const synthAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
  const synthCrossea = ['tdc', 'live', 'secret_fixture_998877'].join('_');
  const synthPem = [
    ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' '),
    'MIIEowIBAAKCAQEAsyntheticSecretLine123456',
    ['-----END', 'RSA', 'PRIVATE', 'KEY-----'].join(' '),
  ].join('\n');
  const synthPass = ['Super', 'Secret', 'Pass', '99!'].join('');
  const synthInlineToken = ['my', 'Private', 'Auth', 'Tok99'].join('');

  const leakyCode = [
    `const g = "${synthGoogle}";`,
    `const s1 = "${synthStripeLive}";`,
    `const s2 = "${synthStripeTest}";`,
    `const gh1 = "${synthGhp}";`,
    `const gh2 = "${synthGhPat}";`,
    `const aws = "${synthAws}";`,
    `const cKey = "${synthCrossea}";`,
    `const pem = \`${synthPem}\`;`,
    `const db_password = "${synthPass}";`,
    `const api_token = '${synthInlineToken}';`,
    'export function connect() { return true; }',
  ].join('\n');

  const pack = generateTrainingPack({
    filename: 'src/secretsDemo.ts',
    code: leakyCode,
    language: 'typescript',
    level: 'new_hire',
    locale: 'en',
  });

  for (const leak of [
    synthGoogle,
    synthStripeLive,
    synthStripeTest,
    synthGhp,
    synthGhPat,
    synthAws,
    synthCrossea,
    'MIIEowIBAAKCAQEAsyntheticSecretLine123456',
    synthPass,
    synthInlineToken,
  ]) {
    assert.ok(!pack.codeSnippet.includes(leak), `codeSnippet must redact ${leak.slice(0, 8)}...`);
    assert.ok(!pack.htmlContent.includes(leak), `htmlContent must redact ${leak.slice(0, 8)}...`);
  }
  assert.match(pack.codeSnippet, /\[REDACTED\]/);
  assert.match(pack.htmlContent, /\[REDACTED\]/);
  assert.equal(redactSecretsZdr('const ok = 42;'), 'const ok = 42;');

  // Verify fetchCloudTrainingEnrichment calls /api/v1/ide-on/training/generate with redacted code
  let calledUrl = '';
  let sentBody = null;
  const enriched = await fetchCloudTrainingEnrichment({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: synthCrossea,
    filename: 'src/secretsDemo.ts',
    code: leakyCode,
    language: 'typescript',
    level: 'student',
    locale: 'ja',
    fetchImpl: async (url, opts) => {
      calledUrl = String(url);
      sentBody = JSON.parse(opts.body);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  });
  assert.equal(calledUrl, 'https://hub.crossea.info/api/v1/ide-on/training/generate');
  assert.deepEqual(enriched, { ok: true });
  assert.ok(!sentBody.code.includes(synthGoogle));
  assert.ok(sentBody.code.includes('[REDACTED]'));
});

test('v1.2.97 normalizeRecentActivity preserves tokens and formatCompactTokens formats cleanly', () => {
  const normalized = normalizeRecentActivity([
    { id: 't1', toolName: 'cop_audit_web_site', credits: 3, tokens: 9420, timestamp: '2026-12-19T10:00:00Z', status: 'ok' },
    { id: 't2', toolName: 'ide_redeem_coupon', credits: -500, bonusCredits: 500, tokens: 0, timestamp: '2026-12-19T10:01:00Z', status: 'ok' },
    { id: 't3', toolName: 'ide_update_profile', credits: 0, tokens: -50, timestamp: '2026-12-19T10:02:00Z', status: 'ok' },
    { id: 't4', toolName: 'cop_audit_mobile', credits: 1, tokens: '849.6', timestamp: '2026-12-19T10:03:00Z', status: 'ok' },
    { id: 't5', toolName: 'ide_get_billing_status', credits: 0, tokens: 'not-a-number', timestamp: '2026-12-19T10:04:00Z', status: 'ok' },
  ]);
  assert.equal(normalized.length, 5);
  assert.equal(normalized[0].tokens, 9420);
  assert.equal(normalized[1].tokens, 0);
  assert.equal(normalized[1].bonusCredits, 500);
  assert.equal(normalized[2].tokens, 0);
  assert.equal(normalized[3].tokens, 850);
  assert.equal(normalized[4].tokens, 0);

  assert.equal(formatCompactTokens(0), '');
  assert.equal(formatCompactTokens(-10), '');
  assert.equal(formatCompactTokens(850), '850 tok');
  assert.equal(formatCompactTokens(9420), '9.4k tok');
  assert.equal(formatCompactTokens(10000), '10k tok');
  assert.equal(formatCompactTokens(1250000), '1.3M tok');
});

test('v1.2.97 renderSidebarHtml renders token-proportional activity ledger (-3 cr (9.4k tok)) and 10-language creditPolicyNote', () => {
  const htmlDefault = renderSidebarHtml({
    nonce: 'v1296nonce',
    locale: 'ja',
    hasApiKey: true,
    activeGenre: 'core',
    overview: {
      ok: true,
      tierId: 'builder',
      planName: 'Builder',
      creditBalance: 380,
      monthlyCredits: 400,
      topUpBalance: 500,
      recentActivity: [
        { id: '1', toolName: 'cop_audit_web_site', credits: 3, tokens: 9420, timestamp: '2026-12-19T12:00:00Z', status: 'ok' },
        { id: '2', toolName: 'cop_audit_cve', credits: 1, tokens: 850, timestamp: '2026-12-19T12:05:00Z', status: 'ok' },
        { id: '3', toolName: 'ide_redeem_coupon', credits: -500, bonusCredits: 500, tokens: 0, timestamp: '2026-12-19T12:06:00Z', status: 'ok' },
        { id: '4', toolName: 'ide_update_profile', credits: 0, tokens: 0, timestamp: '2026-12-19T12:07:00Z', status: 'ok' },
      ],
    },
  });

  assert.match(htmlDefault, /v1\.6\.11/);
  assert.match(htmlDefault, /-3 cr \(9\.4k tok\)/);
  assert.match(htmlDefault, /-1 cr \(850 tok\)/);
  assert.match(htmlDefault, /\+500 cr/);
  assert.doesNotMatch(htmlDefault, /\+500 cr \(/);
  assert.match(htmlDefault, />0 cr</);
  assert.match(htmlDefault, /id="credit-policy-note"[^<>]*>基本 1 cr〜 ＋ 4,000 tok 超過ごとに \+1 cr（設定・残高・検索は 0 cr）</);

  // Verify creditPolicyNote renders across all 10 supported locales
  for (const loc of SUPPORTED_LOCALES) {
    const html = renderSidebarHtml({
      nonce: `nonce_${loc.id}`,
      locale: loc.id,
      version: '1.2.97',
    });
    const expectedEscapedNote = MESSAGES[loc.id].creditPolicyNote
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
    assert.ok(
      html.includes(`id="credit-policy-note"`) && html.includes(expectedEscapedNote),
      `Sidebar must render localized creditPolicyNote for ${loc.id}`
    );
  }
});

test('v1.2.97 commandsCatalog aligns all 36 command credit hints (only 5 control/billing/coupon commands are 0 cr)', () => {
  const bySlash = new Map(CUSTOM_COMMANDS.map((c) => [c.slash, c]));
  assert.equal(CUSTOM_COMMANDS.length, 42);

  for (const cmd of CUSTOM_COMMANDS) {
    assert.ok(
      typeof cmd.creditsHint === 'string' && cmd.creditsHint.trim().length > 0,
      `Command ${cmd.slash} must define a non-empty creditsHint`
    );
  }

  const zeroCreditCommands = CUSTOM_COMMANDS.filter((c) => c.creditsHint === '0 cr')
    .map((c) => c.slash)
    .sort();
  assert.deepEqual(zeroCreditCommands, [
    '/crossea-billing',
    '/crossea-coupon',
    '/crossea-panel',
    '/crossea-preset',
    '/crossea-redeem',
  ]);

  assert.equal(bySlash.get('/crossea').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-training').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-export').creditsHint, '1-2 cr〜');
  assert.equal(bySlash.get('/crossea-course').creditsHint, '1-5 cr〜');
  assert.equal(bySlash.get('/crossea-mind').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-spec').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-wbs').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-standup').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-qa').creditsHint, '1 cr〜');
  assert.equal(bySlash.get('/crossea-growth').creditsHint, '1-2 cr〜');
  assert.equal(bySlash.get('/crossea-db').creditsHint, '0 cr〜');
  assert.equal(bySlash.get('/crossea-ftp').creditsHint, '0 cr〜');

  // Verify getCommandsByGenre exposes creditsHint on returned entries
  const coreCmds = getCommandsByGenre('core', 'en');
  assert.equal(coreCmds.find((c) => c.slash === '/crossea').creditsHint, '1 cr〜');
  assert.equal(coreCmds.find((c) => c.slash === '/crossea-panel').creditsHint, '0 cr');
  assert.equal(coreCmds.find((c) => c.slash === '/crossea-course').creditsHint, '1-5 cr〜');
});

test('v1.2.97 Training Mode generates Program Theory (4 pillars), Why-This-Function deep dives, 6-Phase Lifecycle Playbook, 5-question quiz & exports them to DOCX/PPTX', () => {
  const sampleTs = [
    'import { Router } from "express";',
    'export async function checkoutOrder(orderId: string, amount: number) {',
    '  if (amount <= 0) throw new Error("invalid");',
    '  try {',
    '    const res = await fetch("https://pay.example.com/charge", { method: "POST" });',
    '    return await res.json();',
    '  } catch (err) {',
    '    return { ok: false };',
    '  }',
    '}',
  ].join('\n');

  const pack = generateTrainingPack({
    filename: 'src/checkout.ts',
    code: sampleTs,
    language: 'typescript',
    level: 'new_hire',
    locale: 'ja',
    projectName: 'ShopCore',
    nonce: 'v1297nonce',
  });

  assert.equal(pack.programTheory.pillars.length, 4);
  assert.equal(pack.summary.theoryPillarCount, 4);
  assert.ok(pack.functionDeepDives.length >= 1);
  assert.equal(pack.functionDeepDives[0].name, 'checkoutOrder');
  assert.ok(pack.functionDeepDives[0].whyTheory.length > 20);
  assert.ok(pack.functionDeepDives[0].howItWorks.length > 20);
  assert.ok(pack.functionDeepDives[0].practiceAndPitfalls.length > 20);
  assert.ok(pack.functionDeepDives[0].alternatives.length > 10);

  assert.equal(pack.lifecyclePlaybook.length, 6);
  assert.deepEqual(
    pack.lifecyclePlaybook.map((p) => p.phaseId),
    [
      'ideation_planning',
      'pm_governance',
      'engineering_execution',
      'qa_release_gates',
      'security_architecture',
      'release_observability',
    ]
  );
  assert.equal(pack.quizItems.length, 5);
  assert.equal(pack.summary.quizCount, 5);
  assert.equal(pack.responseProtocol.version, '1.2.97');

  assert.match(pack.htmlContent, /id="theory-section"/);
  assert.match(pack.htmlContent, /id="deepdive-section"/);
  assert.match(pack.htmlContent, /id="lifecycle-section"/);
  assert.match(pack.htmlContent, /data-lc-tab="ideation_planning"/);
  assert.match(pack.htmlContent, /data-lc-tab="security_architecture"/);
  assert.match(pack.htmlContent, /data-quiz-check="4"/);

  // Verify buildExportPayloadFromTrainingPack propagates Theory & 6-Phase Lifecycle into DOCX
  const payload = buildExportPayloadFromTrainingPack(pack);
  assert.ok(payload.sections.some((s) => s.heading.includes('なぜこのプログラムが成り立つのか')));
  assert.ok(payload.sections.some((s) => s.heading.includes('開発全 6 工程')));
  const docxBuf = buildDocxBuffer(payload);
  const docxEntries = parseZipEntries(docxBuf);
  const docXml = docxEntries.get('word/document.xml') || '';
  assert.match(docXml, /なぜこのプログラムが成り立つのか/);
  assert.match(docXml, /開発全 6 工程/);
});

test('v1.2.981 7 Focus Lenses, Ideation Coach, Session Journal ZDR, Accordion Curtain UI & OFF-Mode On-Demand Reports', async () => {
  const {
    VALID_TRAINING_FOCUSES,
    normalizeTrainingFocus,
    coachIdeationToPlan,
    isTrackableJournalFile,
    createSessionJournal,
    recordSavedFileToJournal,
    compileSessionTrainingReport,
  } = require('../src/trainingSessionCoach');

  assert.equal(VALID_TRAINING_FOCUSES.length, 7);
  assert.equal(normalizeTrainingFocus('pm', 'all'), 'pm_management');
  assert.equal(normalizeTrainingFocus('invalid', 'all'), 'all');

  // 1. All 7 focus lenses generate Focus Spotlight & propagate into DOCX
  for (const focus of VALID_TRAINING_FOCUSES) {
    const pack = generateTrainingPack({
      filename: 'src/order.ts',
      code: 'export function calc(a: number, b: number) { return a + b; }\n',
      language: 'typescript',
      level: 'beginner',
      focus,
      locale: 'ja',
      projectName: 'OrderApp',
    });
    assert.equal(pack.focus, focus);
    assert.equal(pack.focusSpotlight.focus, focus);
    assert.match(pack.htmlContent, /id="focus-spotlight-section"/);
    assert.ok(pack.htmlContent.includes(pack.focusSpotlight.label));
  }

  const pmPack = generateTrainingPack({
    filename: 'src/order.ts',
    code: 'export function calc(a: number, b: number) { return a + b; }\n',
    focus: 'pm_management',
    locale: 'ja',
  });
  const pmPayload = buildExportPayloadFromTrainingPack(pmPack);
  assert.equal(pmPayload.focus, 'pm_management');
  assert.ok(pmPayload.sections.some((s) => s.heading.includes('選択中の出力焦点')));

  // 2. Ideation-to-Plan Coach diagnoses 8 elements + non-code work
  const coach = coachIdeationToPlan({
    ideaText: '商店街の空き店舗で困っている店主向けの予約マッチングアプリを作りたい',
    projectName: 'MachinakaApp',
    focus: 'ideation_plan',
    level: 'beginner',
    locale: 'ja',
  });
  assert.equal(coach.ok, true);
  assert.equal(coach.version, '1.3.0');
  assert.equal(coach.elements.length, 8);
  assert.ok(coach.detectedCount >= 1);
  assert.ok(coach.missingCount >= 1);
  assert.equal(coach.nonCodeWorkGuide.length, 4);
  assert.equal(coach.motionJson.schemaVersion, '2.0');
  assert.match(coach.htmlContent, /MachinakaApp/);

  // 3. Session Journal excludes secret/binary/vendor files & redacts inline secrets
  assert.equal(isTrackableJournalFile('.env'), false);
  assert.equal(isTrackableJournalFile('.env.local'), false);
  assert.equal(isTrackableJournalFile('certs/server.pem'), false);
  assert.equal(isTrackableJournalFile('node_modules/pkg/index.js'), false);
  assert.equal(isTrackableJournalFile('.crossea-training/demo.html'), false);
  assert.equal(isTrackableJournalFile('src/app.ts'), true);

  let journal = createSessionJournal('MachinakaApp');
  const synthKey = ['tdc', 'live', 'secretvalue1234567890'].join('_');
  journal = recordSavedFileToJournal(journal, {
    filePath: 'src/app.ts',
    code: `const k = "${synthKey}";\nexport const ok = true;\n`,
    language: 'typescript',
  });
  assert.equal(journal.files.length, 1);
  assert.ok(!journal.files[0].code.includes(synthKey));
  assert.match(journal.files[0].code, /\[REDACTED_CROSSEA_KEY\]/);

  const sessReport = compileSessionTrainingReport({
    projectName: 'MachinakaApp',
    ideaSummary: '空き店舗マッチングアプリ',
    decisions: ['第1版は店舗一覧と予約機能のみ'],
    files: journal.files,
    checksRun: ['npm test PASS'],
    deploySummary: 'Cloud Run deployed',
    focus: 'qa_security',
    level: 'new_hire',
    locale: 'ja',
    generatePackFn: generateTrainingPack,
  });
  assert.equal(sessReport.ok, true);
  assert.equal(sessReport.focus, 'qa_security');
  assert.equal(sessReport.fileCount, 1);
  assert.equal(sessReport.sections.length, 4);
  assert.match(sessReport.htmlContent, /src\/app\.ts/);

  // 4. Accordion Curtain Sidebar HTML & OFF-mode On-Demand Report Buttons
  const offHtml = renderSidebarHtml({
    nonce: 'accnonce981',
    locale: 'ja',
    alwaysOn: false,
    trainingMode: false,
    trainingFocus: 'pm_management',
    sessionTrackedFiles: 3,
    version: '1.3.0',
  });
  assert.match(offHtml, /v1\.3\.0/);
  assert.match(offHtml, /<details class="acc-card" data-acc="status"/);
  assert.match(offHtml, /<details class="acc-card acc-training[^"]*" data-acc="training"/);
  assert.match(offHtml, /<details class="acc-card" data-acc="balance"/);
  assert.match(offHtml, /<details class="acc-card" data-acc="commands"/);
  assert.match(offHtml, /id="expand-all-btn"/);
  assert.match(offHtml, /id="collapse-all-btn"/);
  assert.match(offHtml, /data-training-focus="pm_management" aria-pressed="true"/);
  assert.match(offHtml, /id="run-ideation-coach-btn"/);
  assert.match(offHtml, /id="compile-session-report-btn"[^<>]*>[^<>]*\(3\)</);
  assert.match(offHtml, /機能OFFのときでも/);

  // 5. Bidirectional cloud sync for trainingFocus
  const syncKey = ['tdc', 'live', 'synctestkey123456'].join('_');
  const ov = await fetchBillingOverview({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syncKey,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tenantId: 'tnt-1',
        account: { tierId: 'free', creditBalance: 45, monthlyCredits: 50 },
        profile: { alwaysOn: false, trainingMode: false, trainingLevel: 'student', trainingFocus: 'qa_security' },
      }),
    }),
  });
  assert.equal(ov.ok, true);
  assert.equal(ov.profile.trainingFocus, 'qa_security');

  let sentPatch = null;
  const upd = await updateCloudProfile({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: syncKey,
    patch: { trainingFocus: 'ideation_plan' },
    fetchImpl: async (_url, opts) => {
      sentPatch = JSON.parse(opts.body);
      return { ok: true, status: 200, json: async () => ({ profile: { trainingFocus: 'ideation_plan' } }) };
    },
  });
  assert.equal(upd.ok, true);
  assert.equal(sentPatch.trainingFocus, 'ideation_plan');
  assert.equal(upd.profile.trainingFocus, 'ideation_plan');
});

test('v1.3.0 Crossea DB Wiremap / Drift / Rules / Perf / Migration Training Pack integration & sidebar button', () => {
  const { generateDbTrainingPack } = require('../src/trainingSessionCoach');
  const synthKey = ['tdc', 'live', 'dbsecretkey123456789'].join('_');
  const dbPack = generateDbTrainingPack({
    projectName: 'CommerceDB',
    wiremap: {
      projectName: 'CommerceDB',
      detail: {
        domainGroups: ['Auth & Identity', 'Commerce & Catalog'],
        entities: [
          { name: 'users', displayName: 'users', domainGroup: 'Auth & Identity', dbEngine: 'postgres', fields: [{ name: 'id', type: 'int' }, { name: 'email', type: 'text' }], changeStatus: 'modified' },
          { name: 'orders', displayName: 'orders', domainGroup: 'Commerce & Catalog', dbEngine: 'postgres', fields: [{ name: 'id', type: 'int' }, { name: 'user_id', type: 'int' }], changeStatus: 'unchanged' },
        ],
        relations: [{ id: 'r1', fromEntityId: 'u', toEntityId: 'o', label: 'user_id' }],
      },
    },
    driftReport: {
      summary: { totalDrifts: 1 },
      hasBreakingDrift: true,
      entities: [{ entityName: 'users', status: 'modified', breaking: true, fieldDrifts: [{ field: 'email', kind: 'type_changed' }] }],
    },
    rulesAudit: {
      engine: 'firestore',
      criticalCount: 1,
      warningCount: 0,
      issues: [{ id: 'open-write', severity: 'critical', message: `Open write detected ${synthKey}` }],
    },
    perfAudit: {
      summary: { critical: 0, high: 1, medium: 0, low: 0, total: 1 },
      findings: [{ severity: 'high', target: 'orders.user_id', title: 'Missing FK index', recommendation: 'CREATE INDEX idx_orders_user_id ON orders(user_id);' }],
    },
    migrationPlan: {
      dialect: 'postgres',
      hasDestructiveChanges: true,
      statements: [{ kind: 'drop_column', table: 'users', column: 'legacy' }],
      warnings: [{ severity: 'critical', message: 'Dropping column legacy' }],
      forwardSqlScript: 'BEGIN;\nALTER TABLE "users" DROP COLUMN "legacy";\nCOMMIT;',
      rollbackSqlScript: 'BEGIN;\nALTER TABLE "users" ADD COLUMN "legacy" TEXT;\nCOMMIT;',
    },
    level: 'beginner',
    focus: 'ship_growth_ops',
    locale: 'ja',
  });

  assert.equal(dbPack.ok, true);
  assert.equal(dbPack.version, '1.3.0');
  assert.equal(dbPack.metrics.entities, 2);
  assert.equal(dbPack.metrics.drifts, 1);
  assert.equal(dbPack.metrics.rulesIssues, 1);
  assert.equal(dbPack.metrics.perfFindings, 1);
  assert.equal(dbPack.metrics.migrationStatements, 1);
  assert.equal(dbPack.motionJson.schemaVersion, '2.0');
  assert.equal(dbPack.motionJson.layoutPolicy.collisionFree, true);
  assert.equal(dbPack.motionJson.nodes.length, 5);
  assert.match(dbPack.htmlContent, /http-equiv="Content-Security-Policy"/);
  assert.match(dbPack.htmlContent, /CommerceDB/);
  assert.match(dbPack.htmlContent, /DROP COLUMN/);
  assert.ok(!dbPack.htmlContent.includes(synthKey), 'DB Training HTML must redact secrets (ZDR)');
  assert.match(dbPack.htmlContent, /\[REDACTED_CROSSEA_KEY\]/);

  const sidebarHtml = renderSidebarHtml({
    nonce: 'dbnonce982',
    locale: 'ja',
    alwaysOn: false,
    trainingMode: false,
    version: '1.3.0',
  });
  assert.match(sidebarHtml, /id="generate-db-training-btn"/);
  assert.match(sidebarHtml, /v1\.3\.0/);
});

test('OAuth 2.1 tdc_oat_* tokens and single-use ?code= exchange work end-to-end', async () => {
  assert.equal(isCrosseaBearerToken('tdc_live_valid_token_123456'), true);
  assert.equal(isCrosseaBearerToken('tdc_oat_oauth21_token_123456'), true);
  assert.equal(isCrosseaBearerToken('sk_live_not_crossea_123456'), false);

  const manager = createAuthStateManager();
  const t0 = 1_700_000_000_000;
  const codeState = manager.issueState(t0);
  const sampleCode = 'idec_abcdefghijklmnopqrstuvwxyz0123456789';
  const parsedCode = parseAuthCallbackUri(
    { path: '/auth', query: `code=${sampleCode}&state=${encodeURIComponent(codeState)}` },
    manager,
    t0 + 5000
  );
  assert.deepEqual(parsedCode, { ok: true, code: sampleCode, state: codeState });

  const oatState = manager.issueState(t0);
  const parsedOat = parseAuthCallbackUri(
    { path: '/auth', query: `key=tdc_oat_valid_access_token_123456&state=${encodeURIComponent(oatState)}` },
    manager,
    t0 + 5000
  );
  assert.deepEqual(parsedOat, { ok: true, apiKey: 'tdc_oat_valid_access_token_123456' });

  let capturedExchange = null;
  const exRes = await exchangeAuthCode({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    code: sampleCode,
    state: codeState,
    fetchImpl: async (url, init) => {
      capturedExchange = { url, method: init.method, body: JSON.parse(init.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, apiKey: 'tdc_live_exchanged_token_999999', keyId: 'KEY-1', scopes: ['mcp:tools'] }),
      };
    },
  });
  assert.equal(exRes.ok, true);
  assert.equal(exRes.apiKey, 'tdc_live_exchanged_token_999999');
  assert.equal(capturedExchange.url, `${DEFAULT_HUB_ORIGIN}/api/v1/ide-on/ide-auth/exchange`);
  assert.equal(capturedExchange.body.code, sampleCode);

  const ovRes = await fetchBillingOverview({
    hubOrigin: DEFAULT_HUB_ORIGIN,
    apiKey: 'tdc_oat_oauth21_token_123456',
    fetchImpl: async (_url, init) => {
      assert.equal(init.headers.Authorization, 'Bearer tdc_oat_oauth21_token_123456');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tenantId: 'tnt-oat',
          account: { tierId: 'team', creditBalance: 1200, monthlyCredits: 2500, billingState: 'ok' },
          activeToolCount: 15,
        }),
      };
    },
  });
  assert.equal(ovRes.ok, true);
  assert.equal(ovRes.creditBalance, 1200);
});

test('formatStatusBarState localizes text and tooltips across all 10 supported locales', () => {
  const { SUPPORTED_LOCALES } = require('../src/i18n');
  for (const loc of SUPPORTED_LOCALES) {
    const low = formatStatusBarState(
      { ok: true, tierId: 'free', creditBalance: 5, monthlyCredits: 50, billingState: 'low_balance' },
      DEFAULT_HUB_ORIGIN,
      { locale: loc.id }
    );
    assert.ok(low.text.includes('5/50 cr'), `Missing balance in locale ${loc.id}: ${low.text}`);
    assert.equal(low.tone, 'warning');

    const zero = formatStatusBarState(
      { ok: true, tierId: 'free', creditBalance: 0, monthlyCredits: 50, billingState: 'quota_exceeded' },
      DEFAULT_HUB_ORIGIN,
      { locale: loc.id }
    );
    assert.ok(zero.text.includes('0/50 cr'), `Missing zero quota in locale ${loc.id}: ${zero.text}`);
    assert.equal(zero.tone, 'error');
  }
  const enLow = formatStatusBarState(
    { ok: true, tierId: 'free', creditBalance: 5, monthlyCredits: 50, billingState: 'low_balance' },
    DEFAULT_HUB_ORIGIN,
    { locale: 'en' }
  );
  assert.match(enLow.text, /5\/50 cr Left/);
  assert.doesNotMatch(enLow.text, /残り|チャージ/);
});
