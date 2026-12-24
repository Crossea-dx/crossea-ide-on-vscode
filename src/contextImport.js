'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張） — src/contextImport.js
/// 役割: Onboarding Context Preference Importer (.cursorrules / CLAUDE.md / AGENTS.md / copilot-instructions.md / DESIGN.md -> .crossea/project-profile.json) (#11)
/// 主要定義: 定数: CONTEXT_SOURCE_FILES | 関数: scrubSecretsForProfile, extractContextPreferences, importWorkspaceContextPreferences
/*** 重要要件・データ連動・セキュリティ制約: Zero-Secret自動マスク・アトミック保存・パス越境防止を厳守 ***/

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CONTEXT_SOURCE_FILES = Object.freeze([
  Object.freeze({ relPath: '.cursorrules', kind: 'cursor' }),
  Object.freeze({ relPath: 'CLAUDE.md', kind: 'claude' }),
  Object.freeze({ relPath: 'AGENTS.md', kind: 'agents' }),
  Object.freeze({ relPath: '.github/copilot-instructions.md', kind: 'copilot' }),
  Object.freeze({ relPath: 'DESIGN.md', kind: 'design' }),
]);

const STACK_PATTERNS = [
  ['TypeScript', /\btypescript\b|\.tsx?\b/i],
  ['JavaScript', /\bjavascript\b|\bnode\.?js\b/i],
  ['Python', /\bpython\b|\bpytest\b|\bfastapi\b/i],
  ['FastAPI', /\bfastapi\b/i],
  ['React', /\breact\b/i],
  ['Next.js', /\bnext\.?js\b/i],
  ['Flutter', /\bflutter\b|\bdart\b/i],
  ['Firebase', /\bfirebase\b|\bfirestore\b/i],
  ['Cloud Run', /\bcloud\s*run\b/i],
  ['Gemini', /\bgemini\b|\b@google\/genai\b|\bgoogle-genai\b/i],
  ['MCP', /\bmcp\b|model context protocol/i],
  ['Tailwind CSS', /\btailwind\b/i],
  ['PostgreSQL', /\bpostgres(?:ql)?\b/i],
];

const SECURITY_RULE_RE =
  /(?:secret|token|password|auth|oauth|hmac|fail-?closed|ssrf|xss|csrf|pii|zero-?secret|never\s+(?:commit|log|expose|bypass)|禁止|秘匿|認証|脆弱性)/i;
const WORKFLOW_RULE_RE =
  /(?:deploy|ci\/cd|git|branch|pr\b|test|pytest|vitest|commit|hitl|review|lint|release|デプロイ|テスト|承認)/i;

const SECRET_SCRUB_PATTERNS = [
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bsk_(?:live|test)_[0-9A-Za-z]{16,}\b/g,
  /\bsk-(?:proj-|ant-)?[0-9A-Za-z_-]{20,}\b/g,
  /\bgh[pousr]_[0-9A-Za-z]{20,}\b/g,
  /\btdc_(?:live|oat)_[0-9A-Za-z_-]{16,}\b/g,
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g,
];

/**
 * Redact accidental raw secrets before persisting project context preferences.
 * @param {string} raw
 * @returns {string}
 */
function scrubSecretsForProfile(raw) {
  let out = String(raw || '');
  for (const rx of SECRET_SCRUB_PATTERNS) {
    out = out.replace(rx, '[REDACTED_SECRET]');
  }
  return out;
}

/**
 * Extract structured rules, headings, stack hints, and DESIGN.md tokens from a map of source files.
 * @param {Record<string, string>} filesMap
 * @param {{ workspaceName?: string, now?: Date }} [opts]
 */
function extractContextPreferences(filesMap, { workspaceName = 'workspace', now = new Date() } = {}) {
  const sources = [];
  const headings = [];
  const allRules = [];
  const securityRules = [];
  const workflowRules = [];
  const codingRules = [];
  const hexColors = new Set();
  const fontHints = new Set();
  const stackHints = new Set();
  const seenRules = new Set();
  const seenHeadings = new Set();

  const pushRule = (rawText) => {
    const clean = scrubSecretsForProfile(rawText).replace(/\s+/g, ' ').trim();
    if (clean.length < 6 || clean.length > 260) return;
    const key = clean.toLowerCase();
    if (seenRules.has(key)) return;
    seenRules.add(key);
    if (allRules.length < 120) allRules.push(clean);
    if (SECURITY_RULE_RE.test(clean)) {
      if (securityRules.length < 40) securityRules.push(clean);
    } else if (WORKFLOW_RULE_RE.test(clean)) {
      if (workflowRules.length < 40) workflowRules.push(clean);
    } else if (codingRules.length < 60) {
      codingRules.push(clean);
    }
  };

  for (const spec of CONTEXT_SOURCE_FILES) {
    const content = filesMap[spec.relPath];
    if (typeof content !== 'string' || !content.trim()) continue;
    const safeContent = scrubSecretsForProfile(content);
    const lines = safeContent.split(/\r?\n/);
    let fileHeadings = 0;
    let fileRules = 0;

    for (const [label, rx] of STACK_PATTERNS) {
      if (rx.test(safeContent)) stackHints.add(label);
    }

    if (spec.kind === 'design') {
      const colorMatches = safeContent.match(/#[0-9A-Fa-f]{6}\b/g) || [];
      for (const hex of colorMatches) {
        if (hexColors.size < 24) hexColors.add(hex.toUpperCase());
      }
      const fontRegex = /(?:font(?:-family)?|typeface|フォント)\s*[:=]\s*([^\n;]{2,80})/gi;
      let fm;
      while ((fm = fontRegex.exec(safeContent)) !== null) {
        const val = fm[1].trim().replace(/[`'"]/g, '');
        if (val && fontHints.size < 12) fontHints.add(val);
      }
    }

    let inCodeBlock = false;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('```')) {
        inCodeBlock = !inCodeBlock;
        continue;
      }
      if (inCodeBlock || !line) continue;

      const headingMatch = /^#{1,4}\s+(.+)$/.exec(line);
      if (headingMatch) {
        const hText = headingMatch[1].trim().slice(0, 120);
        if (hText && !seenHeadings.has(hText.toLowerCase()) && headings.length < 60) {
          seenHeadings.add(hText.toLowerCase());
          headings.push(hText);
        }
        fileHeadings += 1;
        continue;
      }

      const bulletMatch = /^(?:[-*+]|(?:\d+\.))\s+(.+)$/.exec(line);
      if (bulletMatch) {
        const beforeCount = seenRules.size;
        pushRule(bulletMatch[1]);
        if (seenRules.size > beforeCount) fileRules += 1;
        continue;
      }

      // Plain directive lines in .cursorrules (not markdown tables/comments)
      if (spec.kind === 'cursor' && !line.startsWith('//') && !line.startsWith('|')) {
        const beforeCount = seenRules.size;
        pushRule(line);
        if (seenRules.size > beforeCount) fileRules += 1;
      }
    }

    sources.push({
      path: spec.relPath,
      kind: spec.kind,
      bytes: Buffer.byteLength(safeContent, 'utf8'),
      headingsCount: fileHeadings,
      rulesCount: fileRules,
    });
  }

  return {
    schemaVersion: '1.0.0',
    importedAt: now.toISOString(),
    workspaceName: String(workspaceName || 'workspace').trim() || 'workspace',
    hubSyncReady: true,
    sources,
    headings,
    rules: {
      all: allRules,
      security: securityRules,
      workflow: workflowRules,
      coding: codingRules,
    },
    designTokens: {
      colors: Array.from(hexColors),
      fonts: Array.from(fontHints),
    },
    stackHints: Array.from(stackHints),
    summary: {
      sourceCount: sources.length,
      totalRules: allRules.length,
      securityRules: securityRules.length,
      designColors: hexColors.size,
      stackCount: stackHints.size,
    },
  };
}

/**
 * Scan a workspace directory for existing AI/design instruction files and write `.crossea/project-profile.json`.
 * @param {string} workspaceDir
 * @param {{ workspaceName?: string, now?: Date }} [opts]
 */
function importWorkspaceContextPreferences(workspaceDir, { workspaceName, now = new Date() } = {}) {
  if (!workspaceDir || !String(workspaceDir).trim()) {
    return { ok: false, error: 'missing_workspace', message: 'Workspace directory is required.' };
  }
  const root = path.resolve(String(workspaceDir));
  const filesMap = {};
  for (const spec of CONTEXT_SOURCE_FILES) {
    const full = path.join(root, ...spec.relPath.split('/'));
    if (!fs.existsSync(full)) continue;
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile() || stat.size > 512 * 1024) continue;
      filesMap[spec.relPath] = fs.readFileSync(full, 'utf8');
    } catch {
      // Ignore unreadable files safely
    }
  }

  const resolvedName = workspaceName || path.basename(root) || 'workspace';
  const profile = extractContextPreferences(filesMap, { workspaceName: resolvedName, now });
  const profilePath = path.join(root, '.crossea', 'project-profile.json');
  fs.mkdirSync(path.dirname(profilePath), { recursive: true });
  const tmpPath = `${profilePath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(profile, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, profilePath);

  return {
    ok: true,
    profilePath,
    foundCount: profile.sources.length,
    profile,
  };
}

module.exports = {
  CONTEXT_SOURCE_FILES,
  scrubSecretsForProfile,
  extractContextPreferences,
  importWorkspaceContextPreferences,
};
