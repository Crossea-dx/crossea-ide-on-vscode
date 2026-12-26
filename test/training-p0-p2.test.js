'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { normalizeTrainingFocus } = require('../src/core');
const { redactSecretsZdr, generateTrainingPack } = require('../src/trainingGenerator');
const { generateDbTrainingPack, coachIdeationToPlan } = require('../src/trainingSessionCoach');
const {
  buildExportPayloadFromTrainingPack,
  prepareHubExportPayload,
  buildSlidesHtml,
  buildPdfBuffer,
} = require('../src/officeExporter');
const {
  generateLocalDiffTrainingPack,
  generateLocalOnboardingGuide,
  summarizeLearningProgress,
} = require('../src/trainingP2');
const { renderSidebarHtml } = require('../src/sidebar');

test('P0: normalizeTrainingFocus supports shorthand aliases with Hub/Coach parity', () => {
  assert.equal(normalizeTrainingFocus('pm'), 'pm_management');
  assert.equal(normalizeTrainingFocus('security'), 'qa_security');
  assert.equal(normalizeTrainingFocus('ux'), 'design_ux_content');
  assert.equal(normalizeTrainingFocus('ops'), 'ship_growth_ops');
  assert.equal(normalizeTrainingFocus('unknown', 'all'), 'all');
});

test('P0: redactSecretsZdr catches Bearer, tdc_oat_, sk-, gho_, DATABASE_URL, and unquoted .env secrets', () => {
  const dirty = [
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaa.bbb',
    'const oat = "tdc_oat_secret1234567890";',
    'const openai = "sk-proj-abc1234567890xyz987654";',
    'const gh = "gho_1234567890abcdefghij";',
    'DATABASE_URL=postgres://admin:superpass123@db.internal:5432/prod',
    'API_KEY=plain_unquoted_secret_value_123',
  ].join('\n');
  const clean = redactSecretsZdr(dirty);
  assert.doesNotMatch(clean, /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/);
  assert.doesNotMatch(clean, /tdc_oat_secret1234567890/);
  assert.doesNotMatch(clean, /sk-proj-abc1234567890xyz987654/);
  assert.doesNotMatch(clean, /gho_1234567890abcdefghij/);
  assert.doesNotMatch(clean, /superpass123/);
  assert.doesNotMatch(clean, /plain_unquoted_secret_value_123/);
});

test('P0: prepareHubExportPayload prevents HTTP 413 by stripping heavy htmlContent & capping size', () => {
  const bigCode = Array.from({ length: 280 }, (_, i) => `export function fn_${i}(x) { return x * ${i}; }`).join('\n');
  const pack = generateTrainingPack({ filename: 'big.js', code: bigCode, locale: 'ja' });
  const rawPayload = buildExportPayloadFromTrainingPack(pack);

  for (const fmt of ['google_docs', 'google_slides', 'google_sheets', 'mp4']) {
    const slim = prepareHubExportPayload(rawPayload, fmt);
    const bytes = Buffer.byteLength(JSON.stringify(slim), 'utf8');
    assert.ok(bytes < 190_000, `Expected ${fmt} payload < 190KB, got ${bytes}`);
    assert.equal(slim.htmlContent, undefined);
  }
});

test('P0: Unified Motion DSL v2.0 renders NaN-free SVG in slides across Code, Ideation, and DB packs', () => {
  const dbPack = generateDbTrainingPack({
    projectName: 'Orders DB',
    wiremap: { detail: { entities: [{ name: 'orders', domainGroup: 'Sales', fields: [{ name: 'id' }] }] } },
    locale: 'ja',
  });
  assert.equal(dbPack.motionJson.schemaVersion, '2.0');
  assert.ok(dbPack.motionJson.graph && Array.isArray(dbPack.motionJson.graph.nodes));
  assert.equal(dbPack.motionJson.scenes[0].sceneId, 'scene-1');

  const ideaPack = coachIdeationToPlan({ ideaText: '商店街の店舗管理アプリを作りたい', projectName: 'ShopApp', locale: 'ja' });

  for (const motionJson of [dbPack.motionJson, ideaPack.motionJson]) {
    const slidesHtml = buildSlidesHtml({ title: 'Flow Test', slides: [{ title: 'S1', body: 'B' }], motionJson, locale: 'ja' });
    assert.match(slidesHtml, /<svg class="flow-svg"/);
    assert.doesNotMatch(slidesHtml, /\bNaN\b/);
  }
});

test('P0: buildPdfBuffer includes glossary, quiz, code excerpt and handles Latin-1 WinAnsi cleanly', () => {
  const pdf = buildPdfBuffer({
    title: 'Résumé Technique - Überprüfung',
    subtitle: 'São Paulo Architecture',
    sections: [{ heading: 'Intro', body: 'Café & résumé' }],
    glossary: [{ term: 'HITL', explanation: 'Human in the Loop' }],
    quiz: [{ question: 'What is HITL?', explanation: 'Explicit human approval' }],
    codeSnippet: 'const ok = true;',
    locale: 'fr',
  });
  const text = pdf.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('%%EOF'));
  assert.ok(text.includes('HITL: Human in the Loop'));
  assert.ok(text.includes('Q1. What is HITL?'));
  assert.ok(text.includes('/F1B 19 Tf'));
});

test('P2: Diff Learning Mode, Project Onboarding Textbook, Learning Progress, and Sidebar/Package parity', () => {
  const diffPack = generateLocalDiffTrainingPack({
    diffText: [
      'diff --git a/src/auth.js b/src/auth.js',
      '+++ b/src/auth.js',
      '@@ -1,2 +1,3 @@',
      '-const key = "sk_live_SECRET_DIFF_9876543210";',
      '+const key = process.env.API_KEY;',
      '+if (!key) throw new Error("missing");',
    ].join('\n'),
    projectName: 'Crossea App',
    locale: 'ja',
  });
  assert.equal(diffPack.mode, 'diff_learning');
  assert.doesNotMatch(diffPack.htmlContent, /SECRET_DIFF_9876543210/);
  assert.ok(diffPack.summary.riskTags.some((r) => r.id === 'security_auth'));
  assert.equal(diffPack.motionJson.schemaVersion, '2.0');

  const onb = generateLocalOnboardingGuide({
    projectName: 'Crossea Team App',
    gitRepoUrl: 'https://github.com/crossea-dx/app',
    gitDefaultBranch: 'main',
    driveRootFolder: 'Crossea-Team/tm_01',
    files: [
      { path: 'tests/app.test.js' },
      { path: 'src/security/rbac.js' },
      { path: 'src/routes/orders.js' },
    ],
    locale: 'ja',
  });
  assert.equal(onb.mode, 'project_onboarding');
  assert.equal(onb.readingOrder[0].path, 'src/security/rbac.js');
  assert.ok(onb.day1Checklist.some((s) => s.includes('git clone https://github.com/crossea-dx/app')));

  const prog = summarizeLearningProgress(
    {
      sessions: [
        { slug: 'a', accuracyPct: 80 },
        { slug: 'b', accuracyPct: 100 },
      ],
      weakTopics: { security_auth: 3, async_io: 1 },
    },
    'ja'
  );
  assert.equal(prog.completedGuides, 2);
  assert.equal(prog.avgAccuracyPct, 90);
  assert.equal(prog.topWeakTopic, 'security_auth');

  const sidebarHtml = renderSidebarHtml({
    nonce: 'nonce1234',
    locale: 'ja',
    trainingMode: true,
    learningProgressBadge: prog.badgeText,
  });
  assert.match(sidebarHtml, /id="generate-diff-training-btn"/);
  assert.match(sidebarHtml, /id="generate-onboarding-btn"/);
  assert.match(sidebarHtml, /id="generate-narration-btn"/);
  assert.match(sidebarHtml, /id="learning-progress-badge"/);

  // Verify all package.json commands are registered in extension.js
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  for (const cmd of pkg.contributes.commands) {
    assert.ok(extSrc.includes(`'${cmd.command}'`), `Command ${cmd.command} not registered in extension.js`);
  }
});
