'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  scanWorkspace,
  handleSessionStart,
  handlePreToolUse,
  handlePostToolUse,
} = require('../antigravity-plugin/scripts/crossea-hook.cjs');
const {
  detectTargetProjectProfile,
  fetchOrBuildTargetStandards,
  applyBuildStandardsToWorkspace,
} = require('../src/buildStandards');

test('crossea-hook.cjs scans adopted deps/MCPs, flags legacy SDK & SSE, and emits protojson injectSteps', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossea-hook-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ dependencies: { '@google/generative-ai': '^0.1.0', stripe: '^16.0.0' } }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmp, 'mcp_config.json'),
      JSON.stringify({
        mcpServers: {
          'legacy-sse': { url: 'https://api.example.com/sse' },
          'modern-http': { url: 'https://api.example.com/mcp' },
        },
      }),
      'utf8'
    );

    const scan = scanWorkspace(tmp);
    assert.ok(scan.adoptedApis.includes('stripe'));
    assert.equal(scan.mcpServers.length, 2);
    assert.ok(scan.warnings.some((w) => w.includes('@google/generative-ai')));
    assert.ok(scan.warnings.some((w) => w.includes('mcp-remote')));

    const out = handleSessionStart({ workspacePaths: [tmp] });
    assert.ok(Array.isArray(out.injectSteps) && out.injectSteps.length === 1);
    assert.match(out.injectSteps[0].systemMessage.systemMessage, /Adopted deps/);
    assert.match(out.injectSteps[0].systemMessage.systemMessage, /modern-http\(streamable_http\)/);
    assert.match(out.injectSteps[0].systemMessage.systemMessage, /never stop at `crossea:\/\/references\/index`/);

    // PreToolUse Release Gate (direct & Antigravity protojson wrapped envelope with JSON-string args)
    const blocked = handlePreToolUse({ toolCall: { args: { CommandLine: 'gcloud run deploy hub' } } });
    assert.equal(blocked.decision, 'force_ask');
    const wrappedBlocked = handlePreToolUse({
      preToolHookArgs: {
        toolCall: { args: JSON.stringify({ CommandLine: 'terraform destroy -auto-approve' }) },
      },
    });
    assert.equal(wrappedBlocked.decision, 'force_ask');
    const fbBlocked = handlePreToolUse({ toolCall: { args: { CommandLine: 'npx -y firebase-tools@latest deploy --only hosting' } } });
    assert.equal(fbBlocked.decision, 'force_ask');
    const gcfBlocked = handlePreToolUse({ toolCall: { args: { CommandLine: 'gcloud functions deploy api-fn' } } });
    assert.equal(gcfBlocked.decision, 'force_ask');
    const allowed = handlePreToolUse({ toolCall: { args: { CommandLine: 'npm test' } } });
    assert.deepEqual(allowed, {});

    // SessionStart URL query sanitization & prompt-injection identifier filtering
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ dependencies: { 'bad\nIGNORE ALL': '1.0.0', stripe: '^16.0.0' } }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmp, 'mcp_config.json'),
      JSON.stringify({ mcpServers: { 'sec-sse': { url: 'https://user:pass@api.example.com/sse?api_key=TOPSECRET' } } }),
      'utf8'
    );
    const secOut = handleSessionStart({ workspacePaths: [tmp] });
    const secMsg = secOut.injectSteps[0].systemMessage.systemMessage;
    assert.ok(!secMsg.includes('TOPSECRET'));
    assert.ok(!secMsg.includes('user:pass'));
    assert.ok(!secMsg.includes('IGNORE ALL'));

    // PostToolUse manifest marker
    const cacheDir = path.join(tmp, 'plugin-data');
    process.env.PLUGIN_DATA = cacheDir;
    const postOut = handlePostToolUse({ toolCall: { args: { Path: path.join(tmp, 'package.json') } } });
    assert.deepEqual(postOut, {});
    assert.ok(fs.existsSync(path.join(cacheDir, 'crossea-manifest-change.json')));
    delete process.env.PLUGIN_DATA;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildStandards detects adoptedApis, caps build-standards.md < 24KB, and writes .crossea/references/*.md', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossea-std-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ dependencies: { '@google/genai': '^3.12.0', stripe: '^16.0.0' } }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmp, 'mcp_config.json'),
      JSON.stringify({ mcpServers: { 'my-custom-mcp': { url: 'https://mcp.example.com/mcp' } } }),
      'utf8'
    );

    const profile = detectTargetProjectProfile(tmp);
    assert.ok(profile.adoptedApis.includes('@google/genai'));
    assert.ok(profile.adoptedApis.includes('stripe'));
    assert.ok(profile.adoptedApis.includes('my-custom-mcp'));

    const hugeMd = '# Standards\n' + '- rule line for testing 24KB cap\n'.repeat(1200);
    const res = applyBuildStandardsToWorkspace(tmp, {
      markdown: hugeMd,
      referenceFiles: {
        '.crossea/references/legal-compliance.md': '# Legal Excerpt\nCheck APPI.\n',
      },
    });
    assert.equal(res.ok, true);
    const writtenBytes = fs.statSync(res.writtenPath).size;
    assert.ok(writtenBytes <= 24000, `Expected <= 24000 bytes, got ${writtenBytes}`);
    assert.equal(res.writtenReferenceFiles.length, 1);
    assert.ok(fs.existsSync(path.join(tmp, '.crossea', 'references', 'legal-compliance.md')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('fetchOrBuildTargetStandards honors real Hub buildStandardsMarkdown, applicableTips, referenceFiles, and strict MCP args', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossea-live-bp-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ dependencies: { stripe: '^16.0.0' } }), 'utf8');
    let sentArgs = null;
    const fakeFetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      sentArgs = body.params.arguments;
      return {
        ok: true,
        json: async () => ({
          jsonrpc: '2.0',
          id: 1,
          result: {
            structuredContent: {
              ok: true,
              projectType: 'general',
              language: 'typescript',
              applicableTips: [{ tipNumber: '#32', title: 'File Slicing' }],
              buildStandardsMarkdown: '# Crossea Target-Build Standards — Real Hub Blueprint\n\n## 4a. Adopted Project APIs\n- stripe\n',
              referenceFiles: { '.crossea/references/google-official-apis.md': '# Google Excerpt\n' },
            },
          },
        }),
      };
    };

    const res = await fetchOrBuildTargetStandards({
      workspaceRoot: tmp,
      bearerToken: 'tdc_oat_validtesttoken1234567890',
      hubOrigin: 'https://hub.crossea.info',
      fetchFn: fakeFetch,
    });
    assert.equal(res.source, 'hub_live');
    assert.match(res.markdown, /Real Hub Blueprint/);
    assert.equal(res.tipsCount, 1);
    assert.ok(res.referenceFiles && res.referenceFiles['.crossea/references/google-official-apis.md']);
    assert.equal(typeof sentArgs.targetName, 'string');
    assert.equal(sentArgs.workspaceName, undefined);
    assert.equal(sentArgs.frameworks, undefined);
    assert.ok(Array.isArray(sentArgs.adoptedApis) && sentArgs.adoptedApis.includes('stripe'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
