'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  isAntigravityEnvironment,
  resolveAntigravityPaths,
  syncAntigravityBridge,
} = require('../src/antigravityBridge');
const { renderSidebarHtml } = require('../src/sidebar');

function makeTempHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'crossea-ag-bridge-'));
}

test('isAntigravityEnvironment detects Antigravity URI scheme, appName, or ~/.gemini/config', () => {
  const emptyHome = makeTempHome();
  try {
    assert.equal(isAntigravityEnvironment({ uriScheme: 'vscode', appName: 'Visual Studio Code', homeDir: emptyHome }), false);
    assert.equal(isAntigravityEnvironment({ uriScheme: 'antigravity', appName: 'Antigravity', homeDir: emptyHome }), true);
    assert.equal(isAntigravityEnvironment({ uriScheme: 'antigravity-ide', appName: 'Antigravity IDE', homeDir: emptyHome }), true);
    assert.equal(isAntigravityEnvironment({ uriScheme: 'vscode', appName: 'Google Antigravity IDE', homeDir: emptyHome }), true);

    fs.mkdirSync(path.join(emptyHome, '.gemini', 'config'), { recursive: true });
    assert.equal(isAntigravityEnvironment({ uriScheme: 'vscode', appName: 'Visual Studio Code', homeDir: emptyHome }), true);
  } finally {
    fs.rmSync(emptyHome, { recursive: true, force: true });
  }
});

test('syncAntigravityBridge writes authenticated plugin mcp_config.json, cleans duplicate global entry, and scrubs on standby/sign-out', () => {
  const homeDir = makeTempHome();
  const extRoot = path.resolve(__dirname, '..');
  const fakeToken = 'tdc_live_testtoken1234567890abcdef';
  try {
    const paths = resolveAntigravityPaths(homeDir);
    fs.mkdirSync(paths.configDir, { recursive: true });
    // Seed global mcp_config.json with a stale Crossea entry + another user server
    fs.writeFileSync(
      paths.globalMcpConfigPath,
      JSON.stringify(
        {
          mcpServers: {
            'crossea-ide-on': { serverUrl: 'https://hub.crossea.info/v1/ide-on/mcp' },
            'user-custom-db': { serverUrl: 'https://db.internal.example/mcp' },
          },
        },
        null,
        2
      ),
      'utf8'
    );

    // 1. Signed in + alwaysOn=true -> active with Bearer header & bundled assets
    const activeRes = syncAntigravityBridge({
      homeDir,
      extensionRoot: extRoot,
      endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
      token: fakeToken,
      alwaysOn: true,
      uriScheme: 'antigravity-ide',
      appName: 'Antigravity IDE',
    });
    assert.equal(activeRes.ok, true);
    assert.equal(activeRes.synced, true);
    assert.equal(activeRes.mode, 'active');
    assert.equal(activeRes.tokenAttached, true);
    assert.equal(activeRes.changed, true);

    assert.ok(fs.existsSync(path.join(paths.pluginDir, 'plugin.json')));
    assert.ok(fs.existsSync(path.join(paths.pluginDir, 'rules', 'AGENTS.md')));
    assert.ok(fs.existsSync(path.join(paths.pluginDir, 'skills', 'crossea-ide-on', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(paths.pluginDir, 'assets', 'logo.svg')));

    const mcpJson = JSON.parse(fs.readFileSync(paths.pluginMcpConfigPath, 'utf8'));
    assert.equal(mcpJson.mcpServers['crossea-ide-on'].serverUrl, 'https://hub.crossea.info/v1/ide-on/mcp');
    assert.equal(mcpJson.mcpServers['crossea-ide-on'].headers.Authorization, `Bearer ${fakeToken}`);

    // Duplicate Crossea entry removed from global mcp_config.json while preserving user server
    const globalJson = JSON.parse(fs.readFileSync(paths.globalMcpConfigPath, 'utf8'));
    assert.equal(globalJson.mcpServers['crossea-ide-on'], undefined);
    assert.equal(globalJson.mcpServers['user-custom-db'].serverUrl, 'https://db.internal.example/mcp');

    // 2. Idempotent second call -> changed === false
    const secondRes = syncAntigravityBridge({
      homeDir,
      extensionRoot: extRoot,
      endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
      token: fakeToken,
      alwaysOn: true,
      uriScheme: 'antigravity-ide',
    });
    assert.equal(secondRes.ok, true);
    assert.equal(secondRes.changed, false);

    // 3. alwaysOn=false -> standby (0 tokens, zero token on disk)
    const standbyRes = syncAntigravityBridge({
      homeDir,
      extensionRoot: extRoot,
      endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
      token: fakeToken,
      alwaysOn: false,
      uriScheme: 'antigravity-ide',
    });
    assert.equal(standbyRes.ok, true);
    assert.equal(standbyRes.mode, 'standby');
    assert.equal(standbyRes.tokenAttached, false);
    const standbyRaw = fs.readFileSync(paths.pluginMcpConfigPath, 'utf8');
    assert.equal(standbyRaw.includes(fakeToken), false);
    assert.deepEqual(JSON.parse(standbyRaw), { mcpServers: {} });

    // 4. Signed out -> fail-closed empty mcpServers
    const signOutRes = syncAntigravityBridge({
      homeDir,
      extensionRoot: extRoot,
      endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
      token: '',
      alwaysOn: true,
      uriScheme: 'antigravity-ide',
    });
    assert.equal(signOutRes.ok, true);
    assert.equal(signOutRes.mode, 'signed_out');
    assert.equal(signOutRes.tokenAttached, false);
    assert.deepEqual(JSON.parse(fs.readFileSync(paths.pluginMcpConfigPath, 'utf8')), { mcpServers: {} });
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
});

test('syncAntigravityBridge synthesizes fallback plugin assets when antigravity-plugin dir is absent (vsce build)', () => {
  const homeDir = makeTempHome();
  const emptyExtRoot = makeTempHome();
  try {
    const res = syncAntigravityBridge({
      homeDir,
      extensionRoot: emptyExtRoot,
      endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
      token: 'tdc_oat_fallbacktoken1234567890',
      alwaysOn: true,
      version: '1.3.12',
      uriScheme: 'antigravity-ide',
    });
    assert.equal(res.ok, true);
    assert.equal(res.mode, 'active');
    const paths = resolveAntigravityPaths(homeDir);
    const agentsMd = fs.readFileSync(path.join(paths.pluginDir, 'rules', 'AGENTS.md'), 'utf8');
    assert.match(agentsMd, /Google API First Policy/);
    assert.match(agentsMd, /Chirp 3: HD/);
    assert.match(agentsMd, /Official Design Systems & Anti-Slop UI Policy/);
    assert.match(agentsMd, /Plan First on Ambiguity & Wide Scope/);
    assert.match(agentsMd, /Minimal Diff & Invariants/);
    assert.match(agentsMd, /Evidence-Based Verification Loop/);
    assert.match(agentsMd, /Guided Clarification & 2-Strike Pivot/);
    const antiSlopSkill = fs.readFileSync(
      path.join(paths.pluginDir, 'skills', 'anti-slop-ui-design', 'SKILL.md'),
      'utf8'
    );
    assert.match(antiSlopSkill, /name: anti-slop-ui-design/);
    assert.match(antiSlopSkill, /Expression Register/);

    // Upgrading to a newer extension version refreshes plugin.json & rules/AGENTS.md even in fallback mode
    fs.writeFileSync(path.join(paths.pluginDir, 'rules', 'AGENTS.md'), '# Stale v1.3.12 rules\n', 'utf8');
    const upgraded = syncAntigravityBridge({
      homeDir,
      extensionRoot: emptyExtRoot,
      endpointUrl: 'https://hub.crossea.info/v1/ide-on/mcp',
      token: 'tdc_oat_fallbacktoken1234567890',
      alwaysOn: true,
      version: '1.6.15',
      uriScheme: 'antigravity-ide',
    });
    assert.equal(upgraded.ok, true);
    assert.equal(upgraded.changed, true);
    const upgradedPlugin = JSON.parse(fs.readFileSync(path.join(paths.pluginDir, 'plugin.json'), 'utf8'));
    assert.equal(upgradedPlugin.version, '1.6.15');
    const upgradedAgents = fs.readFileSync(path.join(paths.pluginDir, 'rules', 'AGENTS.md'), 'utf8');
    assert.match(upgradedAgents, /Plan First on Ambiguity & Wide Scope/);
    assert.match(upgradedAgents, /Antigravity Native Command & Tool Orchestration/);
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
    fs.rmSync(emptyExtRoot, { recursive: true, force: true });
  }
});

test('sidebar renders 1-Click OAuth hero when signed out and Antigravity Auto-Synced pill when active', () => {
  const signedOutHtml = renderSidebarHtml({
    nonce: 'testnonce123',
    locale: 'ja',
    hasApiKey: false,
    antigravitySync: { synced: true, mode: 'signed_out', tokenAttached: false },
  });
  assert.match(signedOutHtml, /id="quick-oauth-hero"/);
  assert.match(signedOutHtml, /id="hero-signin-btn"/);
  assert.match(signedOutHtml, /data-acc="balance" open/);

  const signedInHtml = renderSidebarHtml({
    nonce: 'testnonce123',
    locale: 'ja',
    hasApiKey: true,
    alwaysOn: true,
    antigravitySync: { synced: true, mode: 'active', tokenAttached: true },
    overview: { ok: true, tierId: 'business', creditBalance: 4200, monthlyCredits: 5000, billingState: 'ok' },
  });
  assert.doesNotMatch(signedInHtml, /id="quick-oauth-hero"/);
  assert.match(signedInHtml, /id="antigravity-sync-pill"/);
  assert.match(signedInHtml, /自動連動 ON/);
});
