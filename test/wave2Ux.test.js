'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  listApprovalReceipts,
  decideApprovalReceipt,
  formatApprovalQuickPickItem,
} = require('../src/hitlApproval');
const {
  BUILTIN_SLASH_SKILLS,
  normalizeSlashName,
  loadSlashSkills,
  saveSlashSkill,
  deleteSlashSkill,
  expandSkillPrompt,
} = require('../src/slashSkills');
const {
  extractContextPreferences,
  importWorkspaceContextPreferences,
} = require('../src/contextImport');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('HITL Approval: discovers pending receipts across db/ftp/home, updates atomically, and blocks replay/expired', () => {
  const wsDir = makeTempDir('crossea-hitl-ws-');
  const homeDir = makeTempDir('crossea-hitl-home-');
  try {
    const dbDir = path.join(wsDir, '.crossea-db', 'approvals');
    const ftpDir = path.join(wsDir, '.crossea-ftp', 'approvals');
    const globalDir = path.join(homeDir, '.crossea', 'approvals');
    fs.mkdirSync(dbDir, { recursive: true });
    fs.mkdirSync(ftpDir, { recursive: true });
    fs.mkdirSync(globalDir, { recursive: true });

    const r1Path = path.join(dbDir, 'db-mig-001.json');
    fs.writeFileSync(
      r1Path,
      JSON.stringify({
        receiptId: 'DB-001',
        source: 'crossea-db',
        action: 'apply_migration',
        target: 'prod_postgres',
        summary: 'Add index on orders(created_at)',
        riskLevel: 'high',
        status: 'pending',
        createdAt: '2026-12-24T10:00:00Z',
        expiresAt: '2026-12-25T10:00:00Z',
      })
    );

    const r2Path = path.join(ftpDir, 'ftp-sync-002.json');
    fs.writeFileSync(
      r2Path,
      JSON.stringify({
        id: 'FTP-002',
        action: 'sftp_upload',
        host: 'shop.example.com',
        planSummary: 'Sync 4 static assets',
        risk: 'low',
        status: 'pending',
        createdAt: '2026-12-24T11:00:00Z',
      })
    );

    const r3Expired = path.join(globalDir, 'expired-003.json');
    fs.writeFileSync(
      r3Expired,
      JSON.stringify({
        id: 'EXP-003',
        action: 'drop_staging',
        status: 'pending',
        createdAt: '2026-12-20T00:00:00Z',
        expiresAt: '2026-12-21T00:00:00Z',
      })
    );

    const now = new Date('2026-12-24T12:00:00Z');
    const pending = listApprovalReceipts({ workspaceDirs: [wsDir], homeDir, now });
    assert.equal(pending.length, 2);
    assert.equal(pending[0].receiptId, 'FTP-002');
    assert.equal(pending[1].receiptId, 'DB-001');

    const qp = formatApprovalQuickPickItem(pending[1]);
    assert.match(qp.label, /\[HIGH\] crossea-db: apply_migration -> prod_postgres/);

    // 1-Tap Approve
    const approved = decideApprovalReceipt(r1Path, {
      decision: 'approved',
      actor: 'oshio',
      reason: 'Reviewed index lock impact',
      now,
    });
    assert.equal(approved.ok, true);
    assert.equal(approved.receipt.status, 'approved');
    assert.equal(approved.receipt.consumed, true);
    const onDisk = JSON.parse(fs.readFileSync(r1Path, 'utf8'));
    assert.equal(onDisk.status, 'approved');
    assert.equal(onDisk.consumed, true);
    assert.equal(onDisk.decidedBy, 'oshio');

    // Replay / already-consumed must be refused fail-closed
    const replay = decideApprovalReceipt(r1Path, { decision: 'rejected', actor: 'attacker', now });
    assert.equal(replay.ok, false);
    assert.equal(replay.error, 'already_consumed');

    // Expired receipt must be refused fail-closed
    const expRes = decideApprovalReceipt(r3Expired, { decision: 'approved', actor: 'oshio', now });
    assert.equal(expRes.ok, false);
    assert.equal(expRes.error, 'receipt_expired');
  } finally {
    fs.rmSync(wsDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
});

test('Slash Skills: built-in starter skills, custom save/override/delete, secret guard, and variable expansion', () => {
  const wsDir = makeTempDir('crossea-skills-ws-');
  try {
    assert.equal(BUILTIN_SLASH_SKILLS.length, 5);
    assert.deepEqual(
      BUILTIN_SLASH_SKILLS.map((s) => s.slash),
      ['/ops-audit', '/motion-outline', '/suikou-review', '/google-freshness', '/apply-build-standards']
    );
    assert.equal(normalizeSlashName('Release-Check'), '/release-check');
    assert.equal(normalizeSlashName('bad name!'), null);

    // Save custom skill
    const saved = saveSlashSkill(wsDir, {
      slash: 'release-check',
      title: 'Release Checklist',
      description: 'Run tests & freshness gate',
      prompt: '/crossea {{workspace}} の {{file}} を監査: {{selection}}',
      category: 'ship',
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.skill.slash, '/release-check');
    assert.equal(saved.totalSkills, 6);

    const all = loadSlashSkills(wsDir);
    const custom = all.find((s) => s.slash === '/release-check');
    assert.ok(custom);
    assert.equal(custom.source, 'workspace');
    const expanded = expandSkillPrompt(custom, {
      workspaceName: 'crossea-hub',
      activeFile: 'app/main.py',
      selection: 'def health(): pass',
    });
    assert.equal(expanded, '/crossea crossea-hub の app/main.py を監査: def health(): pass');

    // Secret guard blocks saving raw API key
    const fakeKey = ['sk', 'live', '1234567890abcdefghijklmnop'].join('_');
    const blocked = saveSlashSkill(wsDir, {
      slash: '/leaky',
      prompt: `use key ${fakeKey}`,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, 'secret_detected');

    // Delete custom skill
    const del = deleteSlashSkill(wsDir, '/release-check');
    assert.equal(del.ok, true);
    assert.equal(loadSlashSkills(wsDir).length, 5);
  } finally {
    fs.rmSync(wsDir, { recursive: true, force: true });
  }
});

test('Context Import: extracts rules, design tokens, stack hints, redacts secrets, and writes .crossea/project-profile.json', () => {
  const wsDir = makeTempDir('crossea-ctx-ws-');
  try {
    const fakeGoogleKey = ['AIza', 'SyD-1234567890abcdefghijkLMNOP'].join('');
    fs.writeFileSync(
      path.join(wsDir, '.cursorrules'),
      [
        'Always use TypeScript strict mode and FastAPI for backend endpoints.',
        'Never commit API keys or secrets to git.',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(wsDir, 'CLAUDE.md'),
      [
        '# Project Rules',
        '- Run pytest before every PR deploy.',
        `- Do not hardcode ${fakeGoogleKey} in source files.`,
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(wsDir, 'AGENTS.md'),
      ['# Agent Guidelines', '- Use Gemini 4 models via @google/genai and MCP tools.'].join('\n')
    );
    fs.mkdirSync(path.join(wsDir, '.github'), { recursive: true });
    fs.writeFileSync(
      path.join(wsDir, '.github', 'copilot-instructions.md'),
      '- Enforce Fail-Closed authentication and HMAC verification.\n'
    );
    fs.writeFileSync(
      path.join(wsDir, 'DESIGN.md'),
      [
        '# Visual Design System',
        '- Primary color: #1E4D5C, Canvas: #FAF9F6',
        'font-family: Inter, Noto Sans JP',
      ].join('\n')
    );

    const res = importWorkspaceContextPreferences(wsDir, { workspaceName: 'demo-app' });
    assert.equal(res.ok, true);
    assert.equal(res.foundCount, 5);
    assert.ok(fs.existsSync(res.profilePath));

    const persisted = JSON.parse(fs.readFileSync(res.profilePath, 'utf8'));
    assert.equal(persisted.workspaceName, 'demo-app');
    assert.equal(persisted.hubSyncReady, true);
    assert.equal(persisted.sources.length, 5);
    assert.ok(persisted.rules.security.length >= 2);
    assert.ok(persisted.designTokens.colors.includes('#1E4D5C'));
    assert.ok(persisted.designTokens.colors.includes('#FAF9F6'));
    assert.ok(persisted.stackHints.includes('TypeScript'));
    assert.ok(persisted.stackHints.includes('Gemini'));
    assert.ok(persisted.stackHints.includes('MCP'));

    // Ensure raw secret was redacted
    const rawSaved = fs.readFileSync(res.profilePath, 'utf8');
    assert.equal(rawSaved.includes(fakeGoogleKey), false);
    assert.match(rawSaved, /\[REDACTED_SECRET\]/);

    // Pure extraction handles empty map gracefully
    const empty = extractContextPreferences({}, { workspaceName: 'empty' });
    assert.equal(empty.summary.sourceCount, 0);
  } finally {
    fs.rmSync(wsDir, { recursive: true, force: true });
  }
});

test('Wave 2 commands & modules are wired in package.json, extension.js, and package-vsix.mjs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  const vsixSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'package-vsix.mjs'), 'utf8');

  for (const cmdId of [
    'crossea.hitlApprovals',
    'crossea.runSlashSkill',
    'crossea.saveSlashSkill',
    'crossea.importContextPreferences',
  ]) {
    assert.ok(
      pkg.contributes.commands.some((c) => c.command === cmdId),
      `package.json must declare ${cmdId}`
    );
    assert.ok(extSrc.includes(`'${cmdId}'`), `extension.js must register ${cmdId}`);
  }

  for (const modPath of ['src/hitlApproval.js', 'src/slashSkills.js', 'src/contextImport.js']) {
    assert.ok(vsixSrc.includes(modPath), `package-vsix.mjs must bundle ${modPath}`);
  }
});
