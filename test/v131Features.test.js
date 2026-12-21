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

test('v1.3.1 Sidebar places Team Action panel ABOVE Training panel and includes Shared Credit Admin jump', () => {
  const html = renderSidebarHtml({
    nonce: 'testnonce123',
    locale: 'ja',
    alwaysOn: true,
    baseAiEnabled: false,
    overview: { ok: true, tierId: 'free', planName: 'Free', creditBalance: 50, monthlyCredits: 50 },
    hasApiKey: true,
    version: '1.3.1',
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

test('v1.3.1 Base AI toggle is greyed out/disabled on Free & Basic, and displays persistent banner on Business+ when ON', () => {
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

test('v1.3.1 /crossea-chat parser, terminal progress formatter, change-only AI digest & shared billing URL work cleanly', async () => {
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

test('v1.3.1: extension.js has zero undefined getApiKey() calls and syncs overview.baseAiEnabled', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  assert.equal(/\bgetApiKey\s*\(/.test(extSrc), false, 'extension.js must not call undefined getApiKey()');
  assert.match(extSrc, /overview\.baseAiEnabled/);
  assert.match(extSrc, /cfg\.update\('baseAiEnabled'/);
});
