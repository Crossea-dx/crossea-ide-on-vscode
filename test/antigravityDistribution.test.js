'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const ALLOWED_PLUGIN_KEYS = new Set([
  'name',
  'displayName',
  'version',
  'description',
  'author',
  'homepage',
  'repository',
  'logo',
  'suggestedPrompts',
  'disabled',
]);

test('Antigravity 3-channel manifests share identical version and valid schema', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, 'antigravity-plugin', 'plugin.json'), 'utf8'));
  const mcpCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'antigravity-plugin', 'mcp_config.json'), 'utf8'));
  const server = JSON.parse(fs.readFileSync(path.join(ROOT, 'mcp-registry', 'server.json'), 'utf8'));

  assert.equal(plugin.version, pkg.version, 'plugin.json version must match package.json');
  assert.equal(server.version, pkg.version, 'mcp-registry/server.json version must match package.json');

  for (const key of Object.keys(plugin)) {
    assert.ok(ALLOWED_PLUGIN_KEYS.has(key), `Unexpected top-level plugin.json key: ${key}`);
  }
  assert.ok(Array.isArray(plugin.suggestedPrompts) && plugin.suggestedPrompts.length <= 3);
  const mcpEntry = mcpCfg.mcpServers['crossea-ide-on'];
  assert.equal(mcpEntry.url || mcpEntry.serverUrl, 'https://hub.crossea.info/v1/ide-on/mcp');
  assert.ok(fs.existsSync(path.join(ROOT, 'antigravity-plugin', 'hooks.json')), 'Missing plugin root hooks.json');
  assert.ok(fs.existsSync(path.join(ROOT, 'antigravity-plugin', 'scripts', 'crossea-hook.cjs')), 'Missing crossea-hook.cjs');
  assert.ok(fs.existsSync(path.join(ROOT, 'antigravity-plugin', 'agents', 'crossea-reference-reviewer.md')), 'Missing crossea-reference-reviewer.md');
  for (const shFile of ['install.sh', 'install-remote.sh']) {
    const shBuf = fs.readFileSync(path.join(ROOT, 'antigravity-plugin', shFile));
    assert.equal(shBuf.includes(0x0d), false, `${shFile} must use LF line endings (no CR/CRLF)`);
  }
  assert.equal(server.name, 'info.crossea/ide-on');
  assert.equal(server.remotes[0].url, 'https://hub.crossea.info/v1/ide-on/mcp');
  assert.ok(server.description.length <= 100, 'MCP Registry description must be <= 100 chars');
});

test('VSIX ignore rules exclude antigravity-plugin and mcp-registry sources', () => {
  const ignore = fs.readFileSync(path.join(ROOT, '.vscodeignore'), 'utf8');
  assert.match(ignore, /^antigravity-plugin\/\*\*$/m);
  assert.match(ignore, /^mcp-registry\/\*\*$/m);
  assert.match(ignore, /^scripts\/\*\*$/m);
});

test('All 4 marketplace & registry CI/CD workflows exist', () => {
  const wfDir = path.join(ROOT, '.github', 'workflows');
  for (const wf of [
    'publish-antigravity-release.yml',
    'publish-openvsx.yml',
    'publish-mcp-registry.yml',
    'publish-vscode-marketplace.yml',
  ]) {
    assert.ok(fs.existsSync(path.join(wfDir, wf)), `Missing workflow: ${wf}`);
  }
});
