'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  BUILTIN_OFFLINE_TIPS,
  AGENTS_MD_REFERENCE_MARKER,
  detectTargetProjectProfile,
  buildOfflineBuildStandardsBlueprint,
  fetchOrBuildTargetStandards,
  applyBuildStandardsToWorkspace,
} = require('../src/buildStandards');
const { BUILTIN_SLASH_SKILLS, loadSlashSkills, expandSkillPrompt } = require('../src/slashSkills');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('detectTargetProjectProfile accurately classifies Node/TS web app, Python/FastAPI API, AI/Media pipeline, and AI Agent workspaces', () => {
  const webWs = makeTempDir('crossea-bs-web-');
  const apiWs = makeTempDir('crossea-bs-api-');
  const mediaWs = makeTempDir('crossea-bs-media-');
  const agentWs = makeTempDir('crossea-bs-agent-');
  const mixedWs = makeTempDir('crossea-bs-mixed-');

  try {
    // 1. Node / TypeScript Next.js Web App
    fs.writeFileSync(
      path.join(webWs, 'package.json'),
      JSON.stringify({
        name: 'portal-web',
        dependencies: { next: '^15.0.0', react: '^19.0.0', '@google/genai': '^3.12.0' },
        devDependencies: { tailwindcss: '^4.0.0' },
      })
    );
    fs.writeFileSync(path.join(webWs, 'tsconfig.json'), '{}');
    fs.writeFileSync(path.join(webWs, 'DESIGN.md'), '# Visual System\nPrimary: #1E4D5C\n');

    const webProf = detectTargetProjectProfile(webWs);
    assert.equal(webProf.projectType, 'web_app');
    assert.equal(webProf.language, 'typescript');
    assert.ok(webProf.frameworks.includes('Next.js'));
    assert.ok(webProf.frameworks.includes('React'));
    assert.ok(webProf.frameworks.includes('Gemini SDK'));
    assert.ok(webProf.frameworks.includes('DESIGN.md'));
    assert.equal(webProf.legacySdkWarnings.length, 0);

    // 2. Python / FastAPI API Service
    fs.writeFileSync(
      path.join(apiWs, 'pyproject.toml'),
      '[project]\nname = "orders-api"\ndependencies = ["fastapi>=0.115", "uvicorn", "google-genai>=3.12.0"]\n'
    );
    fs.writeFileSync(path.join(apiWs, 'Dockerfile'), 'FROM python:3.12-slim\n');

    const apiProf = detectTargetProjectProfile(apiWs);
    assert.equal(apiProf.projectType, 'api_service');
    assert.equal(apiProf.language, 'python');
    assert.ok(apiProf.frameworks.includes('FastAPI'));
    assert.ok(apiProf.frameworks.includes('Docker'));
    assert.ok(apiProf.frameworks.includes('Gemini SDK'));

    // 3. AI / Media Pipeline (FFmpeg + Pillow + Google Docs/Drive + Gemini SDK)
    fs.writeFileSync(
      path.join(mediaWs, 'requirements.txt'),
      'google-genai>=3.12.0\nPillow>=11.0.0\nffmpeg-python>=0.2.0\ngoogle-api-python-client>=2.160.0\n'
    );

    const mediaProf = detectTargetProjectProfile(mediaWs);
    assert.equal(mediaProf.projectType, 'media_pipeline');
    assert.equal(mediaProf.language, 'python');
    assert.ok(mediaProf.frameworks.includes('FFmpeg'));
    assert.ok(mediaProf.frameworks.includes('Pillow'));
    assert.ok(mediaProf.frameworks.includes('Google Docs/Drive'));
    assert.ok(mediaProf.frameworks.includes('Gemini SDK'));

    // 4. AI Agent Workspace (MCP + Ollama/Gemma + legacy SDK warning)
    fs.writeFileSync(
      path.join(agentWs, 'package.json'),
      JSON.stringify({
        name: 'local-agent',
        dependencies: {
          '@modelcontextprotocol/sdk': '^1.10.0',
          ollama: '^0.5.0',
          '@google/generative-ai': '^0.21.0',
        },
      })
    );

    const agentProf = detectTargetProjectProfile(agentWs);
    assert.equal(agentProf.projectType, 'ai_agent');
    assert.equal(agentProf.language, 'typescript');
    assert.ok(agentProf.frameworks.includes('MCP'));
    assert.ok(agentProf.frameworks.includes('Ollama/Gemma'));
    assert.equal(agentProf.legacySdkWarnings.length, 1);
    assert.match(agentProf.legacySdkWarnings[0], /@google\/generative-ai/);

    // 5. Mixed TS + Python workspace
    fs.writeFileSync(path.join(mixedWs, 'package.json'), JSON.stringify({ dependencies: { vite: '^6.0.0' } }));
    fs.writeFileSync(path.join(mixedWs, 'requirements.txt'), 'fastapi>=0.115\n');
    const mixedProf = detectTargetProjectProfile(mixedWs);
    assert.equal(mixedProf.language, 'mixed');
    assert.equal(mixedProf.projectType, 'web_app');
  } finally {
    for (const d of [webWs, apiWs, mediaWs, agentWs, mixedWs]) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
});

test('fetchOrBuildTargetStandards pulls live Hub MCP ide_get_target_build_blueprint when authenticated & online', async () => {
  const ws = makeTempDir('crossea-bs-live-');
  try {
    fs.writeFileSync(
      path.join(ws, 'pyproject.toml'),
      '[project]\nname = "live-api"\ndependencies = ["fastapi", "google-genai>=3.12.0"]\n'
    );

    const calls = [];
    const mockFetch = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: 1,
          result: {
            structuredContent: {
              ok: true,
              ssotVersion: 'google-freshness-ssot/1.0.0',
              projectType: 'api_service',
              language: 'python',
              tipsCount: 7,
              tips: [
                { id: 'TIP-032', title: 'Gemini API File Slicing', summary: 'Slice large PDFs.' },
              ],
              markdown: [
                '# Crossea Live Target Build Standards',
                '',
                '- Use `google-genai` 3.12.0 and `gemini-4-hydrogen` / `gemini-4-neon`.',
                '- Apply File Slicing (#32) and Native `.md` Docs sync (#5).',
              ].join('\n'),
            },
          },
        }),
      };
    };

    const res = await fetchOrBuildTargetStandards({
      workspaceRoot: ws,
      hubOrigin: 'https://hub.crossea.info',
      bearerToken: 'tdc_live_testtoken1234567890',
      fetchFn: mockFetch,
    });

    assert.equal(res.ok, true);
    assert.equal(res.source, 'hub_live');
    assert.equal(res.projectType, 'api_service');
    assert.equal(res.language, 'python');
    assert.equal(res.tipsCount, 7);
    assert.match(res.markdown, /Crossea Live Target Build Standards/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://hub.crossea.info/v1/ide-on/mcp');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tdc_live_testtoken1234567890');
    const reqBody = JSON.parse(calls[0].init.body);
    assert.equal(reqBody.method, 'tools/call');
    assert.equal(reqBody.params.name, 'ide_get_target_build_blueprint');
    assert.equal(reqBody.params.arguments.projectType, 'api_service');
    assert.equal(reqBody.params.arguments.language, 'python');
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('fetchOrBuildTargetStandards falls back cleanly to comprehensive offline template when unauthenticated, offline, or untrusted origin', async () => {
  const ws = makeTempDir('crossea-bs-offline-');
  try {
    fs.writeFileSync(
      path.join(ws, 'requirements.txt'),
      'google-genai>=3.12.0\nPillow>=11.0.0\nffmpeg-python>=0.2.0\n'
    );

    // 1. Unauthenticated
    const unauth = await fetchOrBuildTargetStandards({
      workspaceRoot: ws,
      hubOrigin: 'https://hub.crossea.info',
      bearerToken: '',
    });
    assert.equal(unauth.ok, true);
    assert.equal(unauth.source, 'offline_fallback');
    assert.equal(unauth.projectType, 'media_pipeline');
    assert.equal(unauth.language, 'python');
    assert.equal(unauth.tipsCount, BUILTIN_OFFLINE_TIPS.length);
    assert.match(unauth.markdown, /@google\/genai/);
    assert.match(unauth.markdown, /google-genai/);
    assert.match(unauth.markdown, /gemini-4-hydrogen/);
    assert.match(unauth.markdown, /gemini-4-neon/);
    assert.match(unauth.markdown, /gemma-4/);
    assert.match(unauth.markdown, /#32/);
    assert.match(unauth.markdown, /#5/);
    assert.match(unauth.markdown, /#61/);
    assert.match(unauth.markdown, /#9\/#56/);
    assert.match(unauth.markdown, /#63\/#64/);
    assert.match(unauth.markdown, /SynthID/);
    assert.match(unauth.markdown, /crossea\.hitlApprovals/);
    assert.match(unauth.markdown, /billingOwner/);
    assert.match(unauth.markdown, /billingOperationId/);

    // 2. Network error falls back cleanly
    const netFail = await fetchOrBuildTargetStandards({
      workspaceRoot: ws,
      hubOrigin: 'https://hub.crossea.info',
      bearerToken: 'tdc_live_testtoken1234567890',
      fetchFn: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    assert.equal(netFail.source, 'offline_fallback');
    assert.equal(netFail.fallbackReason, 'network_error');

    // 3. Untrusted origin never receives Bearer token
    let fetchCalled = false;
    const untrusted = await fetchOrBuildTargetStandards({
      workspaceRoot: ws,
      hubOrigin: 'https://evil.example.com',
      bearerToken: 'tdc_live_testtoken1234567890',
      fetchFn: async () => {
        fetchCalled = true;
        return { ok: true, json: async () => ({}) };
      },
    });
    assert.equal(fetchCalled, false);
    assert.equal(untrusted.source, 'offline_fallback');
    assert.equal(untrusted.fallbackReason, 'untrusted_origin');
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('applyBuildStandardsToWorkspace writes .crossea/build-standards.md atomically, scrubs secrets, and updates AGENTS.md idempotently', async () => {
  const ws = makeTempDir('crossea-bs-apply-');
  try {
    fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# Existing Target Rules\n\n- Keep tests green.\n');
    const fakeKey = ['AIza', 'SyD-9876543210abcdefghijkLMNOP'].join('');
    const bp = await fetchOrBuildTargetStandards({ workspaceRoot: ws });
    const noisyBp = { ...bp, markdown: `${bp.markdown}\nAccidental key: ${fakeKey}\n` };

    // Default: updateAgentsMd is false -> AGENTS.md untouched
    const first = applyBuildStandardsToWorkspace(ws, noisyBp);
    assert.equal(first.writtenPath, path.join(ws, '.crossea', 'build-standards.md'));
    assert.equal(first.projectType, 'general');
    assert.equal(first.language, 'mixed');
    assert.equal(first.source, 'offline_fallback');
    assert.equal(first.tipsCount, BUILTIN_OFFLINE_TIPS.length);
    assert.equal(first.agentsMdUpdated, false);
    assert.ok(fs.existsSync(first.writtenPath));

    const writtenMd = fs.readFileSync(first.writtenPath, 'utf8');
    assert.equal(writtenMd.includes(fakeKey), false);
    assert.match(writtenMd, /\[REDACTED_SECRET\]/);
    assert.equal(
      fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8').includes(AGENTS_MD_REFERENCE_MARKER),
      false
    );

    // With updateAgentsMd: true -> appends reference line once, idempotent on second call
    const second = applyBuildStandardsToWorkspace(ws, bp, { updateAgentsMd: true });
    assert.equal(second.agentsMdUpdated, true);
    const third = applyBuildStandardsToWorkspace(ws, bp, { updateAgentsMd: true });
    assert.equal(third.agentsMdUpdated, false);

    const agentsContent = fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8');
    const occurrences = agentsContent.split(AGENTS_MD_REFERENCE_MARKER).length - 1;
    // Reference line mentions `.crossea/build-standards.md` twice (link text + href) on a single line -> 1 line only
    const matchingLines = agentsContent
      .split(/\r?\n/)
      .filter((l) => l.includes(AGENTS_MD_REFERENCE_MARKER));
    assert.equal(matchingLines.length, 1);
    assert.ok(occurrences >= 1);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('Stage 1 wiring: /apply-build-standards starter skill, extension command, VSIX packaging, and Antigravity plugin rules', () => {
  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const extSrc = fs.readFileSync(path.join(root, 'src', 'extension.js'), 'utf8');
  const vsixSrc = fs.readFileSync(path.join(root, 'scripts', 'package-vsix.mjs'), 'utf8');
  const pluginAgents = fs.readFileSync(path.join(root, 'antigravity-plugin', 'rules', 'AGENTS.md'), 'utf8');
  const pluginSkill = fs.readFileSync(
    path.join(root, 'antigravity-plugin', 'skills', 'crossea-ide-on', 'SKILL.md'),
    'utf8'
  );

  // Built-in starter slash skill
  const skill = BUILTIN_SLASH_SKILLS.find((s) => s.slash === '/apply-build-standards');
  assert.ok(skill, '/apply-build-standards must exist in BUILTIN_SLASH_SKILLS');
  assert.ok(loadSlashSkills(null).some((s) => s.slash === '/apply-build-standards'));
  const expanded = expandSkillPrompt(skill, { workspaceName: 'my-target-app' });
  assert.match(expanded, /ide_get_target_build_blueprint/);
  assert.match(expanded, /my-target-app/);
  assert.match(expanded, /\.crossea\/build-standards\.md/);

  // Command & check script & VSIX packaging
  assert.ok(
    pkg.contributes.commands.some(
      (c) =>
        c.command === 'crossea.applyBuildStandards' &&
        c.title === 'Crossea: Apply Latest Reference & Google TIPS to Target Workspace'
    )
  );
  assert.ok(pkg.scripts.check.includes('src/buildStandards.js'));
  assert.ok(extSrc.includes("'crossea.applyBuildStandards'"));
  assert.ok(vsixSrc.includes("'src/buildStandards.js'"));

  // Antigravity plugin rules & skill contain Target-Project Auto-Application, Single Billing Authority, and 1-Tap HITL
  for (const doc of [pluginAgents, pluginSkill]) {
    assert.match(doc, /ide_get_target_build_blueprint/);
    assert.match(doc, /\.crossea\/build-standards\.md/);
    assert.match(doc, /gemini-4-argon/);
    assert.match(doc, /File Slicing/);
    assert.match(doc, /billingOwner/);
    assert.match(doc, /billingOperationId/);
    assert.match(doc, /crossea\.hitlApprovals/);
    assert.match(doc, /anti-slop-ui-design/);
    assert.match(doc, /product-ux-growth/);
  }
  assert.match(pluginAgents, /Plan First on Ambiguity & Wide Scope/);
  assert.match(pluginAgents, /Minimal Diff & Invariants/);
  assert.match(pluginAgents, /Evidence-Based Verification Loop/);
  assert.match(pluginAgents, /Guided Clarification & 2-Strike Pivot/);

  // Offline web_app blueprint automatically embeds Official Design Systems & Anti-Slop UI Policy
  const webBp = buildOfflineBuildStandardsBlueprint({
    workspaceName: 'demo-web',
    projectType: 'web_app',
    language: 'typescript',
    frameworks: ['Next.js', 'React'],
    features: ['web_frontend'],
    legacySdkWarnings: [],
    detectedFiles: ['package.json'],
  });
  assert.match(webBp.markdown, /Official Design System & Anti-Slop UI Policy/);
  assert.match(webBp.markdown, /Apple HIG/);
  assert.match(webBp.markdown, /Digital Agency Japan DADS/);
  assert.match(webBp.markdown, /Expression Register/);
  assert.match(webBp.markdown, /prefers-reduced-motion/);
  assert.match(webBp.markdown, /All-8-Domain Reference Hub Auto-Routing/);
  assert.match(webBp.markdown, /server-infra/);
  assert.match(webBp.markdown, /fixed 1 cr/);

  // Extended detector classifies Stripe + PostgreSQL + LINE + Docker Compose server features
  const infraWs = makeTempDir('crossea-bs-infra-');
  try {
    fs.writeFileSync(
      path.join(infraWs, 'package.json'),
      JSON.stringify({
        name: 'saas-server',
        dependencies: { express: '^4.19.0', stripe: '^16.0.0', pg: '^8.12.0', '@line/bot-sdk': '^9.0.0' },
      })
    );
    fs.writeFileSync(path.join(infraWs, 'docker-compose.yml'), 'services:\n  app:\n    build: .\n');
    const infraProfile = detectTargetProjectProfile(infraWs);
    assert.ok(infraProfile.features.includes('dedicated_server'));
    assert.ok(infraProfile.features.includes('stripe_billing'));
    assert.ok(infraProfile.features.includes('rdb_sql'));
    assert.ok(infraProfile.features.includes('line_api'));
    const infraBp = buildOfflineBuildStandardsBlueprint(infraProfile);
    assert.match(infraBp.markdown, /Stripe Billing/);
    assert.match(infraBp.markdown, /Server \/ Infra Hardening/);
    assert.match(infraBp.markdown, /LINE Messaging \/ LIFF/);
  } finally {
    fs.rmSync(infraWs, { recursive: true, force: true });
  }
});
