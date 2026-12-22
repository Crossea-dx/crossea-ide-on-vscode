'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderSidebarHtml } = require('../src/sidebar');
const { buildPortalUrls, fetchBillingOverview } = require('../src/core');
const {
  parseCrosseaChatCommand,
  formatTeamTerminalLine,
  buildChangeOnlyAiDigest,
} = require('../src/teamCollabClient');

test('v1.3.11 Sidebar places Team Action panel ABOVE Training panel and includes Shared Credit Admin jump', () => {
  const html = renderSidebarHtml({
    nonce: 'testnonce123',
    locale: 'ja',
    alwaysOn: true,
    baseAiEnabled: false,
    overview: { ok: true, tierId: 'free', planName: 'Free', creditBalance: 50, monthlyCredits: 50 },
    hasApiKey: true,
    version: '1.3.11',
  });
  const teamIdx = html.indexOf('data-acc="team"');
  const trainingIdx = html.indexOf('data-acc="training"');
  assert.ok(teamIdx > 0 && trainingIdx > 0, 'Both Team Action and Training accordions must exist');
  assert.ok(teamIdx < trainingIdx, 'Team Action panel must appear ABOVE Training panel');
  assert.match(html, /チームアクション/);
  assert.match(html, /id="shared-billing-btn"/);
  assert.match(html, /共用クレジット・メンバー管理/);
  assert.match(html, /id="team-create-room-btn"/);
  assert.match(html, /id="team-copy-join-btn"/);
  assert.match(html, /id="team-bootstrap-btn"/);
  assert.match(html, /id="team-meet-btn"/);
  assert.match(html, /id="team-calendar-btn"/);
});

test('v1.3.11 Base AI toggle is greyed out/disabled on Free & Basic, and displays persistent banner on Business+ when ON', () => {
  for (const tier of ['free', 'builder', 'basic']) {
    const html = renderSidebarHtml({
      nonce: 'n1',
      locale: 'ja',
      baseAiEnabled: true,
      overview: { ok: true, tierId: tier, baseAiEligible: false, creditBalance: 50, monthlyCredits: 50 },
    });
    assert.match(html, /id="base-ai-toggle-btn"[\s\S]*?disabled/);
    assert.doesNotMatch(html, /id="base-ai-active-banner"/);
  }

  const bizHtml = renderSidebarHtml({
    nonce: 'n2',
    locale: 'ja',
    baseAiEnabled: true,
    overview: { ok: true, tierId: 'team', baseAiEligible: true, creditBalance: 2500, monthlyCredits: 2500 },
  });
  assert.match(bizHtml, /id="base-ai-active-banner"/);
  assert.match(bizHtml, /クレジットを消費して Crossea IDE-ON 用生成 AI をベース AI で使用しています/);
});

test('v1.3.11 /crossea-chat parser, terminal progress formatter, change-only AI digest & shared billing URL work cleanly', async () => {
  const parsed = parseCrosseaChatCommand('/crossea-chat @tanaka API仕様を更新しました sk_live_secret1234567890');
  assert.equal(parsed.isChatCommand, true);
  assert.equal(parsed.targetUser, 'tanaka');
  assert.equal(parsed.message.includes('sk_live_'), false);

  const line = formatTeamTerminalLine({
    createdAt: '2026-12-21T12:34:56Z',
    kind: 'work_started',
    actorDisplayName: 'Sato',
    summary: 'Auth refactoring',
    filePath: 'src/auth.ts',
  });
  assert.match(line, /\[12:34:56\] \[WORK_STARTED\] Sato: Auth refactoring \(src\/auth\.ts\)/);

  const noChange = buildChangeOnlyAiDigest([{ seq: 1, kind: 'work_started', summary: 'x' }], 1);
  assert.equal(noChange.hasChanges, false);
  assert.equal(noChange.digest, '');

  const hasChange = buildChangeOnlyAiDigest([{ seq: 2, kind: 'session_paused', summary: 'Sato paused' }], 1);
  assert.equal(hasChange.hasChanges, true);
  assert.equal(hasChange.latestSeq, 2);

  const urls = buildPortalUrls('https://hub.crossea.info');
  assert.equal(urls.sharedBillingAdminUrl, 'https://hub.crossea.info/billing/team');

  const ov = await fetchBillingOverview({
    hubOrigin: 'https://hub.crossea.info',
    apiKey: 'tdc_live_unit_test_key_1234567890',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tenantId: 't1',
        tierId: 'team',
        baseAiEligible: true,
        baseAiEnabled: true,
        account: {
          tierId: 'team',
          creditBalance: 2500,
          monthlyCredits: 2500,
          sharedBillingAdminUrl: 'https://hub.crossea.info/billing/team',
        },
        profile: { alwaysOn: true, preset: 'balanced', baseAiEnabled: true },
      }),
    }),
  });
  assert.equal(ov.ok, true);
  assert.equal(ov.baseAiEligible, true);
  assert.equal(ov.baseAiEnabled, true);
  assert.equal(ov.sharedBillingAdminUrl, 'https://hub.crossea.info/billing/team');
});

test('v1.3.11: extension.js has zero undefined getApiKey() calls and syncs overview.baseAiEnabled', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  assert.equal(/\bgetApiKey\s*\(/.test(extSrc), false, 'extension.js must not call undefined getApiKey()');
  assert.match(extSrc, /overview\.baseAiEnabled/);
  assert.match(extSrc, /cfg\.update\('baseAiEnabled'/);
});

test('v1.3.11 Control Panel strict regressions: clean user copy, patch.baseAiEnabled, Team room switcher & Google Chat sync', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  const pkgSrc = fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8');

  // 1. Zero internal copy (グレーアウト / BYO / 1.5x レート / 1.5倍レート) exposed to users
  const freeJa = renderSidebarHtml({
    nonce: 'cp1',
    locale: 'ja',
    baseAiEnabled: false,
    overview: { ok: true, tierId: 'free', baseAiEligible: false, creditBalance: 50, monthlyCredits: 50 },
    teamState: { driveWorkspaceMode: 'my_drive' },
  });
  assert.match(freeJa, /Business プラン以上で利用可能/);
  assert.doesNotMatch(freeJa, /グレーアウト|BYO \/|1\.5x|1\.5倍/);
  assert.match(freeJa, /value="my_drive" selected/);
  assert.match(freeJa, /teamIdDraft/);

  const freeEn = renderSidebarHtml({
    nonce: 'cp2',
    locale: 'en',
    baseAiEnabled: false,
    overview: { ok: true, tierId: 'free', baseAiEligible: false, creditBalance: 50, monthlyCredits: 50 },
  });
  assert.match(freeEn, /Available on Business \/ Enterprise plans/);
  assert.doesNotMatch(freeEn, /Greyed out|BYO|1\.5x/);
  assert.doesNotMatch(pkgSrc, /Greyed out|1\.5x/);

  // 2. toggleBaseAi passes patch: { baseAiEnabled: nextVal } (not top-level baseAiEnabled)
  assert.match(extSrc, /patch:\s*\{\s*baseAiEnabled:\s*nextVal\s*\}/);

  // 3. /crossea-chat sets syncToGoogleChat: Boolean(parsedChat.isChatCommand)
  assert.match(extSrc, /syncToGoogleChat:\s*Boolean\(parsedChat\.isChatCommand\)/);

  // 4. resolveTeamProjectId honors explicit teamState.teamId before workspaceFolders[0]
  const teamIdIdx = extSrc.indexOf('const explicitRoom = String(teamState.teamId');
  const wsIdx = extSrc.indexOf('const folders = vscode.workspace.workspaceFolders', teamIdIdx);
  assert.ok(teamIdIdx > 0 && wsIdx > teamIdIdx, 'resolveTeamProjectId must honor teamState.teamId first');

  // 5. Command count updated to 42 (no stale 38)
  assert.doesNotMatch(extSrc, /全38カスタムコマンド|8ジャンル38コマンド/);
  assert.match(extSrc, /全42カスタムコマンド/);
});
