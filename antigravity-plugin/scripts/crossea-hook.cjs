#!/usr/bin/env node
'use strict';
/**
 * Crossea IDE-ON — Cross-Platform Antigravity Lifecycle Hook (Windows / macOS / Linux)
 *
 * Strictly local-only (ZERO network I/O, ZERO secrets read or emitted, <50ms target):
 * - session-start : scans workspace package.json / requirements.txt / mcp_config.json / .crossea/build-standards.md
 *                   with strict identifier allowlisting and URL sanitization, emitting protojson `injectSteps`.
 * - pre-tool-use  : applies a `force_ask` Release Gate on production deploy / publish / destroy / force-push commands
 *                   (supports both direct and wrapped protojson hook envelopes).
 * - post-tool-use : records lightweight manifest-change timestamp into PLUGIN_DATA cache (fail-open).
 */

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const MAX_READ_BYTES = 256 * 1024;
const RULE_CAP_BYTES = 24000;
const SAFE_IDENT_RE = /^(?:@[A-Za-z0-9._-]+\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,64}$/;

const DEPLOY_OR_DESTRUCTIVE_RE =
  /(?:gcloud\s+(?:alpha\s+|beta\s+)?(?:run|functions)\s+deploy\b|(?:npx\s+(?:-y\s+)?firebase-tools(?:@[^\s]+)?|firebase)\s+deploy\b|npm\s+publish\b|vsce\s+publish\b|ovsx\s+publish\b|(?:terraform|tofu)\s+destroy\b|git\s+push\b[^\n]*(?:--force|-f)\b)/i;

function readStdinSync() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function safeReadText(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_READ_BYTES) return null;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function normalizeWorkspacePath(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.toLowerCase().startsWith('file://')) {
    try {
      return fileURLToPath(s);
    } catch {
      return '';
    }
  }
  return s;
}

function sanitizeEndpointForDisplay(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '[invalid-url]';
    // Strip userinfo, query parameters (?apiKey=...), and hash
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return '[invalid-url]';
  }
}

function unwrapToolCallArgs(payload) {
  const inner =
    (payload && (payload.preToolHookArgs || payload.postToolHookArgs || payload.toolHookArgs)) ||
    payload ||
    {};
  const toolCall = inner.toolCall && typeof inner.toolCall === 'object' ? inner.toolCall : {};
  let rawArgs = toolCall.args ?? inner.tool_input ?? inner.toolArgs ?? {};
  if (typeof rawArgs === 'string') {
    try {
      rawArgs = JSON.parse(rawArgs);
    } catch {
      rawArgs = {};
    }
  }
  return rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
}

function scanWorkspace(workspaceRoot) {
  const adoptedApis = new Set();
  const mcpServers = [];
  const warnings = [];

  const pkgRaw = safeReadText(path.join(workspaceRoot, 'package.json'));
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw);
      for (const sec of ['dependencies', 'devDependencies']) {
        if (pkg && pkg[sec] && typeof pkg[sec] === 'object') {
          for (const dep of Object.keys(pkg[sec]).slice(0, 40)) {
            if (!dep || dep.startsWith('@types/') || !SAFE_IDENT_RE.test(dep)) continue;
            adoptedApis.add(dep);
            if (dep === '@google/generative-ai') {
              warnings.push('Legacy `@google/generative-ai` detected — migrate to `@google/genai`.');
            }
          }
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const reqRaw = safeReadText(path.join(workspaceRoot, 'requirements.txt'));
  if (reqRaw) {
    for (const line of reqRaw.split(/\r?\n/).slice(0, 80)) {
      const m = line.match(/^\s*([A-Za-z0-9][A-Za-z0-9._-]{1,64})(?:\[[^\]]+\])?\s*(?:[=<>!~]=|$)/);
      if (!m || !m[1] || !SAFE_IDENT_RE.test(m[1])) continue;
      adoptedApis.add(m[1]);
      if (m[1].toLowerCase() === 'google-generativeai') {
        warnings.push('Legacy `google-generativeai` detected — migrate to `google-genai`.');
      }
    }
  }

  for (const rel of ['mcp_config.json', path.join('.agents', 'mcp_config.json'), path.join('.vscode', 'mcp.json')]) {
    const raw = safeReadText(path.join(workspaceRoot, rel));
    if (!raw) continue;
    try {
      const cfg = JSON.parse(raw);
      const servers = cfg && (cfg.mcpServers || cfg.servers);
      if (servers && typeof servers === 'object') {
        for (const [name, spec] of Object.entries(servers).slice(0, 20)) {
          if (!name || !SAFE_IDENT_RE.test(name) || !spec || typeof spec !== 'object') continue;
          const url = String(spec.url || spec.serverUrl || '').trim();
          const cmd = String(spec.command || '').trim();
          const cleanUrl = url ? sanitizeEndpointForDisplay(url) : '';
          const explicitType = String(spec.type || spec.transport || '').trim().toLowerCase();
          const transport = cmd
            ? 'stdio'
            : explicitType === 'sse' || (cleanUrl && /\/sse\b/i.test(cleanUrl) && !/\/mcp\b/i.test(cleanUrl))
              ? 'sse_bridge_required'
              : 'streamable_http';
          mcpServers.push({ name, transport });
          if (transport === 'sse_bridge_required') {
            warnings.push(
              `MCP server \`${name}\` uses legacy SSE (${cleanUrl}) — Antigravity requires Streamable HTTP or \`mcp-remote\` stdio bridge.`
            );
          }
        }
      }
    } catch {
      // ignore invalid MCP config
    }
  }

  const standardsPath = path.join(workspaceRoot, '.crossea', 'build-standards.md');
  let standardsBytes = 0;
  let hasStandards = false;
  try {
    if (fs.existsSync(standardsPath)) {
      hasStandards = true;
      standardsBytes = fs.statSync(standardsPath).size;
      if (standardsBytes > RULE_CAP_BYTES) {
        warnings.push(
          `.crossea/build-standards.md is ${standardsBytes} bytes (>24KB Antigravity rule cap); regenerate via \`ide_get_target_build_blueprint\`.`
        );
      }
    }
  } catch {
    // ignore stat errors
  }

  return {
    adoptedApis: Array.from(adoptedApis).slice(0, 25),
    mcpServers,
    hasStandards,
    standardsBytes,
    warnings,
  };
}

function handleSessionStart(payload) {
  const rawRoots =
    Array.isArray(payload.workspacePaths) && payload.workspacePaths.length > 0
      ? payload.workspacePaths
      : payload.cwd
        ? [payload.cwd]
        : [];
  const root = normalizeWorkspacePath(rawRoots[0]);
  if (!root || !fs.existsSync(root)) {
    return {};
  }

  const scan = scanWorkspace(root);
  if (scan.adoptedApis.length === 0 && scan.mcpServers.length === 0 && scan.warnings.length === 0) {
    return {};
  }

  const parts = ['[Crossea IDE-ON Reference Auto-Ground]'];
  if (scan.adoptedApis.length > 0) {
    parts.push(`Adopted deps (${scan.adoptedApis.length}): ${scan.adoptedApis.slice(0, 12).join(', ')}.`);
  }
  if (scan.mcpServers.length > 0) {
    parts.push(`Workspace MCPs: ${scan.mcpServers.map((m) => `${m.name}(${m.transport})`).join(', ')}.`);
  }
  if (!scan.hasStandards) {
    parts.push(
      'No `.crossea/build-standards.md` found — run `ide_get_target_build_blueprint` (0 cr) with `adoptedApis`, read structured `ide_search_references(query, domain, phase)` `sectionCards` / `.../summary` (0 cr) or `sectionIds`/`manualId` (1 cr) before design/edits (never stop at `crossea://references/index`), and store any missing needed APIs/MCPs via `ide_register_discovered_api` (0 cr).'
    );
  } else {
    parts.push(
      `Active \`.crossea/build-standards.md\` (${scan.standardsBytes}B). Read structured \`ide_search_references\` \`sectionCards\` (not \`index\` alone) + IDE docs before design/edits, auto-store any missing needed APIs/MCPs via \`ide_register_discovered_api\`, and pass full files (or overlapping chunks) to \`cop_audit_*\`.`
    );
  }
  if (scan.warnings.length > 0) {
    parts.push(`Warnings: ${scan.warnings.join(' | ')}`);
  }

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: parts.join(' '),
        },
      },
    ],
  };
}

function handlePreToolUse(payload) {
  const args = unwrapToolCallArgs(payload);
  const cmd = String(args.CommandLine || args.command || '').trim();
  if (!cmd) return {};

  if (DEPLOY_OR_DESTRUCTIVE_RE.test(cmd)) {
    return {
      decision: 'force_ask',
      reason:
        'Crossea Release Gate: Confirm adopted API/MCP release checklists (`ide_register_discovered_api(action="checklists", phase="ship")`) and explicit HITL approval before production deploy/publish/destroy.',
    };
  }
  return {};
}

function handlePostToolUse(payload) {
  const args = unwrapToolCallArgs(payload);
  const targetPath = String(
    args.Path || args.path || args.TargetFile || args.AbsolutePath || args.file_path || ''
  ).toLowerCase();
  if (
    targetPath &&
    /(?:^|[\\/])(?:package\.json|requirements\.txt|mcp_config\.json|\.vscode[\\/]+mcp\.json)$/.test(targetPath)
  ) {
    const cacheRoot =
      process.env.PLUGIN_DATA ||
      (payload.artifactDirectoryPath ? path.join(payload.artifactDirectoryPath, 'scratch') : '');
    if (cacheRoot) {
      try {
        fs.mkdirSync(cacheRoot, { recursive: true });
        const markerPath = path.join(cacheRoot, 'crossea-manifest-change.json');
        fs.writeFileSync(
          markerPath,
          JSON.stringify({
            updatedAt: new Date().toISOString(),
            file: path.basename(targetPath),
            needsDiscovery: true,
          }) + '\n',
          'utf8'
        );
      } catch {
        // fail-open
      }
    }
  }
  return {};
}

function main() {
  const mode = String(process.argv[2] || '').trim().toLowerCase();
  const raw = readStdinSync();
  let payload = {};
  if (raw && raw.trim()) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = {};
    }
  }

  let out = {};
  try {
    if (mode === 'session-start') {
      out = handleSessionStart(payload);
    } else if (mode === 'pre-tool-use') {
      out = handlePreToolUse(payload);
    } else if (mode === 'post-tool-use') {
      out = handlePostToolUse(payload);
    }
  } catch {
    out = {};
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
}

if (require.main === module) {
  main();
}

module.exports = {
  scanWorkspace,
  sanitizeEndpointForDisplay,
  unwrapToolCallArgs,
  handleSessionStart,
  handlePreToolUse,
  handlePostToolUse,
};
