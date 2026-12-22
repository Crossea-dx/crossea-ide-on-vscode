'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  containsRawSecretForTeam,
  redactSnippetForTeam,
  sanitizeEnvExampleForTeam,
  resolveDeterministicTeamMemberId,
  collectLocalDriveManifestFiles,
  collectMultiRootDriveManifestFiles,
  resolveMultiRootTeamPath,
  resolveCodeRefToWorkspaceFolder,
  normalizeTeamRelativePath,
  buildMaskedCodeRef,
  createLocalTeamState,
  detectPresenceConflicts,
  invokeHubTeamAction,
  appendLocalTeamChat,
} = require('../src/teamCollabClient');
const { renderSidebarHtml } = require('../src/sidebar');
const { SUPPORTED_LOCALES, MESSAGES } = require('../src/i18n');

test('teamCollabClient redacts secrets & PII before sharing code snippets (Zero-Secret / Zero-PII)', () => {
  const synthGoogle = ['AIza', 'SyTeamSecretDemo1234567890ABCD'].join('');
  const synthCrossea = ['tdc', 'live', 'team_secret_fixture_999'].join('_');
  const synthStripe = ['sk', 'live', '51TeamStripeFixture12345678'].join('_');
  const raw = [
    `const g = "${synthGoogle}";`,
    `const c = "${synthCrossea}";`,
    `const s = "${synthStripe}";`,
    'const email = "lead@example.com";',
    'const tel = "090-1234-5678";',
  ].join('\n');

  assert.equal(containsRawSecretForTeam(raw), true);
  assert.equal(containsRawSecretForTeam('const ok = "hello world";'), false);

  const res = redactSnippetForTeam(raw);
  assert.ok(res.redactionsCount >= 5);
  assert.ok(!res.masked.includes(synthGoogle));
  assert.ok(!res.masked.includes(synthCrossea));
  assert.ok(!res.masked.includes(synthStripe));
  assert.ok(!res.masked.includes('lead@example.com'));
  assert.ok(!res.masked.includes('090-1234-5678'));
  assert.match(res.masked, /\[REDACTED_EMAIL\]/);

  const codeRef = buildMaskedCodeRef({
    filePath: '..\\..\\src\\api\\orders.ts',
    startLine: 15,
    endLine: 30,
    selectedText: `const k = "${synthGoogle}";`,
    branch: 'vibe/dev',
  });
  assert.equal(codeRef.filePath, 'src/api/orders.ts');
  assert.equal(codeRef.startLine, 15);
  assert.equal(codeRef.endLine, 30);
  assert.ok(!codeRef.snippet.includes(synthGoogle));
  assert.equal(normalizeTeamRelativePath('/src/../lib/a.js'), 'src/lib/a.js');
  assert.equal(normalizeTeamRelativePath('D:\\external\\dir\\file.ts'), 'external/dir/file.ts');
  assert.equal(normalizeTeamRelativePath('Untitled-1'), 'Untitled-1');

  // Verify additional aligned secret patterns (Anthropic/OpenAI, Stripe webhook, Slack, Crossea Ops)
  const synthAnth = ['sk', 'ant', 'api03_demo_secret_token_12345678'].join('-');
  const synthWh = ['whsec', 'demo_webhook_secret_1234567890'].join('_');
  const synthSlack = ['xoxb', '1234567890', 'abcdefghij'].join('-');
  const synthSo = ['so', 'live', 'crossea_ops_key_123456'].join('_');
  const synthCop = ['cop', 'live', 'crossea_ops_key_123456'].join('_');
  for (const s of [synthAnth, synthWh, synthSlack, synthSo, synthCop]) {
    assert.equal(containsRawSecretForTeam(`token=${s}`), true);
    assert.ok(!redactSnippetForTeam(`token=${s}`).masked.includes(s));
  }
});

test('detectPresenceConflicts flags concurrent editing overlaps and ignores idle/self presences', () => {
  const presences = [
    { memberId: 'local_me', displayName: 'Me', filePath: 'src/app.ts', activity: 'editing' },
    { memberId: 'mem_bob', displayName: 'Bob', filePath: 'src/app.ts', activity: 'editing' },
    { memberId: 'mem_carol', displayName: 'Carol', filePath: 'src/app.ts', activity: 'idle' },
    { memberId: 'mem_dave', displayName: 'Dave', filePath: 'src/other.ts', activity: 'editing' },
  ];
  const hits = detectPresenceConflicts(presences, 'local_me', 'src/app.ts');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].memberId, 'mem_bob');
});

test('invokeHubTeamAction validates ctm_* tool name, API key, trusted origin, and unwraps response payload', async () => {
  const synthKey = ['tdc', 'live', 'team_api_fixture_123456'].join('_');

  const badTool = await invokeHubTeamAction({
    apiKey: synthKey,
    toolName: 'cop_audit_web_site',
    fetchImpl: async () => {
      throw new Error('must not fetch');
    },
  });
  assert.equal(badTool.ok, false);
  assert.equal(badTool.error, 'invalid_team_tool_name');

  const badKey = await invokeHubTeamAction({
    apiKey: 'not_valid',
    toolName: 'ctm_get_team_board',
    fetchImpl: async () => {
      throw new Error('must not fetch');
    },
  });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, 'invalid_api_key');

  let captured = null;
  const okRes = await invokeHubTeamAction({
    hubOrigin: 'https://evil.example',
    apiKey: synthKey,
    toolName: 'ctm_get_team_board',
    args: { projectId: 'prj-1' },
    fetchImpl: async (url, opts) => {
      captured = { url: String(url), method: opts.method, auth: opts.headers.Authorization, body: JSON.parse(opts.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          toolName: 'ctm_get_team_board',
          result: {
            result: {
              structuredContent: {
                data: { unitId: 'crossea-team', summary: { activeMemberCount: 3 } },
              },
            },
          },
        }),
      };
    },
  });
  assert.equal(captured.url, 'https://hub.crossea.info/api/v1/ide-on/team/action');
  assert.equal(captured.method, 'POST');
  assert.equal(captured.auth, `Bearer ${synthKey}`);
  assert.deepEqual(captured.body, { toolName: 'ctm_get_team_board', arguments: { projectId: 'prj-1' } });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.unitId, 'crossea-team');
  assert.equal(okRes.data.summary.activeMemberCount, 3);
});

test('renderSidebarHtml renders collapsible Team accordion with presence, collision warning, masked chat & XSS escaping', () => {
  const local = createLocalTeamState('prj-demo');
  const { state: withMsg } = appendLocalTeamChat(local, {
    senderDisplayName: 'Alice<script>alert(1)</script>',
    text: '確認依頼: user@example.com 関連のAPI確認',
    codeRef: { filePath: 'src/orders.ts', startLine: 10, endLine: 24 },
  });
  withMsg.presences = [
    { memberId: 'mem_b', displayName: 'Bob', filePath: 'src/orders.ts', startLine: 18, activity: 'editing' },
  ];
  withMsg.presenceOverlaps = [
    { memberA: 'You', memberB: 'Bob', filePathA: 'src/orders.ts', filePathB: 'src/orders.ts' },
  ];
  withMsg.pendingConflicts = [{ conflictId: 'cnf_1' }];

  const html = renderSidebarHtml({
    nonce: 'teamnonce123',
    locale: 'ja',
    teamState: withMsg,
    version: '1.3.0',
  });

  assert.match(html, /<details class="acc-card acc-team" data-acc="team"/);
  assert.match(html, /script-src 'nonce-teamnonce123'/);
  assert.match(html, /id="team-chat-input"/);
  assert.match(html, /id="team-chat-send-btn"/);
  assert.match(html, /id="team-share-selection-btn"/);
  assert.match(html, /id="team-drive-sync-btn"/);
  assert.match(html, /id="team-resolve-conflict-btn"[^<>]*>\s*競合解決 \(1\)/);
  assert.match(html, /id="team-onboard-btn"/);
  assert.match(html, /id="team-overlap-radar-btn"/);
  assert.match(html, /id="team-handoff-btn"/);
  assert.match(html, /id="team-sos-help-btn"/);
  assert.match(html, /同時編集の衝突警告/);
  assert.match(html, /src\/orders\.ts:L10-L24/);
  assert.match(html, /\[REDACTED_EMAIL\]/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /Alice&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('Team commands & teamCollabClient are wired in package.json, extension.js, package-vsix.mjs, and all 10 locales', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  const vsixSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'package-vsix.mjs'), 'utf8');

  assert.match(pkg.scripts.check, /src\/teamCollabClient\.js/);
  assert.match(vsixSrc, /src\/teamCollabClient\.js/);

  const teamCommands = [
    'crosseaIdeOn.teamSendChat',
    'crosseaIdeOn.teamShareSelection',
    'crosseaIdeOn.teamSyncDrive',
    'crosseaIdeOn.teamResolveConflicts',
    'crosseaIdeOn.teamOnboardEnv',
    'crosseaIdeOn.teamOverlapRadar',
    'crosseaIdeOn.teamGenerateHandoff',
    'crosseaIdeOn.teamRequestSosHelp',
  ];
  for (const cmd of teamCommands) {
    assert.ok(pkg.contributes.commands.some((c) => c.command === cmd), `Missing ${cmd} in package.json`);
    assert.ok(extSrc.includes(`'${cmd}'`), `Missing ${cmd} registration in src/extension.js`);
  }
  assert.ok(
    pkg.contributes.menus['editor/context'].some((m) => m.command === 'crosseaIdeOn.teamShareSelection'),
    'editor/context must include crosseaIdeOn.teamShareSelection'
  );

  for (const loc of SUPPORTED_LOCALES) {
    const dict = MESSAGES[loc.id];
    assert.ok(dict.teamTitle && dict.teamShareSelectionBtn && dict.teamDriveSyncBtn && dict.teamSosHelpBtn);
  }
});

test('Round 2 hardening: C-3/C-4/C-5/H-2/H-4/H-8/M-5/M-7 regressions in teamCollabClient, sidebar & extension', async () => {
  const synthKey = ['tdc', 'live', 'r2_team_fixture_123456'].join('_');

  // H-4: JWT, Bearer token, and short password assignment detected & redacted
  const fakeJwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'signature1234567890'].join('.');
  assert.equal(containsRawSecretForTeam(`jwt=${fakeJwt}`), true);
  assert.equal(containsRawSecretForTeam('Authorization: Bearer supersecretbearer123456'), true);
  assert.equal(containsRawSecretForTeam('password=abcd'), true);
  assert.ok(!redactSnippetForTeam(`jwt=${fakeJwt} Bearer supersecretbearer123456 password=abcd`).masked.includes(fakeJwt));
  assert.ok(!redactSnippetForTeam('Authorization: Bearer supersecretbearer123456').masked.includes('supersecretbearer123456'));

  // H-8: sanitizeEnvExampleForTeam scrubs sensitive key values before Hub transmission while keeping placeholders
  const envRaw = [
    'NEXT_PUBLIC_APP_URL=http://localhost:3000',
    'DB_PASSWORD=p4ss!',
    'GEMINI_API_KEY=your_gemini_key',
    `RAW_JWT=${fakeJwt}`,
  ].join('\n');
  const scrubbed = sanitizeEnvExampleForTeam(envRaw);
  assert.ok(scrubbed.scrubbedCount >= 2);
  assert.ok(!scrubbed.sanitized.includes('p4ss!'));
  assert.ok(!scrubbed.sanitized.includes(fakeJwt));
  assert.match(scrubbed.sanitized, /NEXT_PUBLIC_APP_URL=http:\/\/localhost:3000/);
  assert.match(scrubbed.sanitized, /GEMINI_API_KEY=your_gemini_key/);

  // H-2: Deterministic per-user memberId derivation (never hardcoded 'ide_user')
  const aliceId = resolveDeterministicTeamMemberId({ accountEmail: 'alice@acme.jp' });
  const bobId = resolveDeterministicTeamMemberId({ accountEmail: 'bob@acme.jp' });
  assert.notEqual(aliceId, bobId);
  assert.notEqual(aliceId, 'ide_user');
  assert.equal(aliceId, resolveDeterministicTeamMemberId({ accountEmail: 'ALICE@ACME.JP' }));
  assert.equal(resolveDeterministicTeamMemberId({ configuredMemberId: 'mem_custom_1' }), 'mem_custom_1');

  // C-3: collectLocalDriveManifestFiles hashes real files and excludes .git / node_modules / .env* / secrets
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crossea-team-r2-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, '.git'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'app.ts'), 'export const x = 1;\n');
    fs.writeFileSync(path.join(tmpDir, '.env.example'), 'APP_ENV=dev\n');
    fs.writeFileSync(path.join(tmpDir, '.env'), 'DB_PASSWORD=topsecret\n');
    fs.writeFileSync(path.join(tmpDir, '.env.local'), 'SECRET_KEY=topsecret\n');
    fs.writeFileSync(path.join(tmpDir, 'private.pem'), 'secret key');
    fs.writeFileSync(path.join(tmpDir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    fs.writeFileSync(path.join(tmpDir, 'node_modules', 'pkg', 'index.js'), 'module.exports = {};');

    const scanned = collectLocalDriveManifestFiles(tmpDir);
    const rels = scanned.map((f) => f.relativePath).sort();
    assert.deepEqual(rels, ['.env.example', 'src/app.ts']);
    assert.match(scanned[0].sha256, /^[0-9a-f]{64}$/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // M-7: Distinguish HTTP 401 -> 'unauthorized' vs 403 -> 'forbidden' with detail
  const r401 = await invokeHubTeamAction({
    apiKey: synthKey,
    toolName: 'ctm_get_team_board',
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ detail: 'expired token' }) }),
  });
  assert.equal(r401.ok, false);
  assert.equal(r401.error, 'unauthorized');
  assert.equal(r401.detail, 'expired token');

  const r403 = await invokeHubTeamAction({
    apiKey: synthKey,
    toolName: 'ctm_get_team_board',
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ detail: 'missing mcp:tools scope' }) }),
  });
  assert.equal(r403.ok, false);
  assert.equal(r403.error, 'forbidden');
  assert.equal(r403.detail, 'missing mcp:tools scope');

  // C-4: Nested ok===false, isError===true, and MCP bridge live===false return { ok: false }
  const rNestedErr = await invokeHubTeamAction({
    apiKey: synthKey,
    toolName: 'ctm_offboard_member',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { isError: true, error: '権限不足' } }),
    }),
  });
  assert.equal(rNestedErr.ok, false);
  assert.match(rNestedErr.detail, /権限不足/);

  const rOffline = await invokeHubTeamAction({
    apiKey: synthKey,
    toolName: 'ctm_get_team_board',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { ok: true, live: false, summary: 'offline preview' } }),
    }),
  });
  assert.equal(rOffline.ok, false);
  assert.equal(rOffline.error, 'offline_preview');

  // Standalone Google connector fallback (live: false WITH connector) still succeeds cleanly
  const rStandaloneBridge = await invokeHubTeamAction({
    apiKey: synthKey,
    toolName: 'ctm_setup_drive_workspace',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: {
          structuredContent: {
            data: { connector: 'google_drive', live: false, status: 'not_configured' },
          },
        },
      }),
    }),
  });
  assert.equal(rStandaloneBridge.ok, true);

  // M-5 & C-5 & H-2 static wiring checks on sidebar.js & extension.js
  const html = renderSidebarHtml({
    nonce: 'r2nonce',
    locale: 'ja',
    teamState: {
      recentChat: [
        {
          senderDisplayName: 'Alice',
          text: 'check line',
          codeRef: { filePath: 'src/app.ts', startLine: 10, endLine: 20 },
          createdAt: '2026-12-20T00:00:00Z',
        },
      ],
    },
    version: '1.3.0',
  });
  assert.match(html, /data-open-code-ref="src\/app\.ts"/);
  assert.match(html, /teamChatDraft/);
  assert.match(html, /msg\.type === 'teamStateUpdate'/);

  const extSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  assert.ok(!extSrc.includes("memberId: 'ide_user'"), 'extension.js must not hardcode ide_user');
  assert.ok(!extSrc.includes("requesterMemberId: 'ide_user'"), 'extension.js must not hardcode ide_user in SOS');
  assert.ok(!extSrc.includes('localFiles: [], remoteFiles: []'), 'teamSyncDrive must not send empty localFiles+remoteFiles');
  assert.match(extSrc, /collectLocalDriveManifestFiles/);
  assert.match(extSrc, /sanitizeEnvExampleForTeam/);
  assert.match(extSrc, /presenceDebounceTimer/);
  assert.match(extSrc, /scheme !== 'file'/);
  assert.match(extSrc, /case 'teamOpenCodeRef'/);
  assert.match(extSrc, /resolveCodeRefToWorkspaceFolder/);
  assert.match(extSrc, /ctm_explain_code_conflict/);

  // Tightened '<' placeholder check: real password containing '<' is scrubbed while <placeholder> stays intact
  const angleEnv = sanitizeEnvExampleForTeam('DB_PASSWORD=my<pass>123\nAPI_KEY=<your_api_key>');
  assert.equal(angleEnv.scrubbedCount, 1);
  assert.ok(!angleEnv.sanitized.includes('my<pass>123'));
  assert.match(angleEnv.sanitized, /API_KEY=<your_api_key>/);
});

test('Plan A & B: multi-root workspace path prefixing, cross-repo codeRef jump containment, Drive manifest merge, and Cross-Link UI wiring', () => {
  const tmpParent = fs.mkdtempSync(path.join(os.tmpdir(), 'crossea-multiroot-'));
  try {
    const repoA = path.join(tmpParent, 'ShotengaiDX');
    const repoB = path.join(tmpParent, 'Tokyo001');
    const siblingEvil = path.join(tmpParent, 'ShotengaiDX-secret');
    fs.mkdirSync(path.join(repoA, 'src', 'api'), { recursive: true });
    fs.mkdirSync(path.join(repoB, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(siblingEvil, { recursive: true });
    const fileA = path.join(repoA, 'src', 'api', 'shops.ts');
    const fileB = path.join(repoB, 'src', 'pages', 'shops.tsx');
    fs.writeFileSync(fileA, 'export const api = 1;\n');
    fs.writeFileSync(fileB, 'export const page = 2;\n');

    const multiFolders = [
      { name: 'ShotengaiDX', fsPath: repoA },
      { name: 'Tokyo001', fsPath: repoB },
    ];

    // Multi-root prefixes paths with <FolderName>/ so identical filenames across repos never collide
    const resA = resolveMultiRootTeamPath(fileA, multiFolders);
    const resB = resolveMultiRootTeamPath(fileB, multiFolders);
    assert.equal(resA.relativePath, 'ShotengaiDX/src/api/shops.ts');
    assert.equal(resB.relativePath, 'Tokyo001/src/pages/shops.tsx');
    assert.equal(resB.folderFsPath, path.resolve(repoB));

    // Single-folder workspace keeps backwards-compatible relativePath without folder prefix
    const resSingle = resolveMultiRootTeamPath(fileA, [multiFolders[0]]);
    assert.equal(resSingle.relativePath, 'src/api/shops.ts');

    // Cross-repo codeRef jump resolves Tokyo001/... to 2nd folder while enforcing strict path.sep containment
    const jumpB = resolveCodeRefToWorkspaceFolder('Tokyo001/src/pages/shops.tsx', multiFolders);
    assert.equal(jumpB.matched, true);
    assert.equal(jumpB.folderName, 'Tokyo001');
    assert.equal(jumpB.resolvedFullPath, path.resolve(fileB));

    const traversalJump = resolveCodeRefToWorkspaceFolder('ShotengaiDX/../../ShotengaiDX-secret/leak.txt', multiFolders);
    assert.equal(traversalJump.matched, true);
    assert.ok(traversalJump.resolvedFullPath.startsWith(`${path.resolve(repoA)}${path.sep}`));

    // Finding #3: empty codeRef and empty/virtual folder fsPath fail closed (never resolve to process.cwd())
    assert.equal(resolveCodeRefToWorkspaceFolder('', multiFolders).matched, false);
    assert.equal(resolveCodeRefToWorkspaceFolder('   ', multiFolders).matched, false);
    assert.equal(resolveCodeRefToWorkspaceFolder('src/app.ts', [{ name: 'Virtual', fsPath: '' }]).matched, false);
    if (process.platform === 'win32') {
      const mixedCaseFileB = fileB.replace(/^([A-Za-z]):/, (_, d) => `${d === d.toUpperCase() ? d.toLowerCase() : d.toUpperCase()}:`);
      const resMixed = resolveMultiRootTeamPath(mixedCaseFileB, multiFolders);
      assert.equal(resMixed.relativePath, 'Tokyo001/src/pages/shops.tsx');
    }

    // Multi-root Drive manifest prefixes both repos cleanly
    const multiFiles = collectMultiRootDriveManifestFiles(multiFolders);
    const rels = multiFiles.map((f) => f.relativePath).sort();
    assert.deepEqual(rels, ['ShotengaiDX/src/api/shops.ts', 'Tokyo001/src/pages/shops.tsx']);

    // Sidebar renders linkedProjects pills & team-link-projects-btn safely
    const html = renderSidebarHtml({
      nonce: 'planb-nonce',
      locale: 'ja',
      teamState: {
        linkedProjects: [
          {
            linkId: 'lnk_1',
            projectId: 'tokyo001',
            sharedThreadId: 'x_shotengai-dx__tokyo001',
            openContractsCount: 2,
          },
        ],
      },
      version: '1.3.0',
    });
    assert.match(html, /tokyo001/);
    assert.match(html, /team-link-projects-btn/);

    // package.json declares crosseaIdeOn.teamProjectId & crosseaIdeOn.teamLinkProjects
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    assert.ok(pkg.contributes.configuration.properties['crosseaIdeOn.teamProjectId']);
    assert.ok(pkg.contributes.commands.some((c) => c.command === 'crosseaIdeOn.teamLinkProjects'));
  } finally {
    fs.rmSync(tmpParent, { recursive: true, force: true });
  }
});
