'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張） — src/slashSkills.js
/// 役割: 1-Click Reusable Slash Skills & Workflow Prompt Macro Manager (#6)
/// 主要定義: 定数: BUILTIN_SLASH_SKILLS | 関数: normalizeSlashName, loadSlashSkills, saveSlashSkill, deleteSlashSkill, expandSkillPrompt
/*** 重要要件・データ連動・セキュリティ制約: Zero-Secret Guard（秘密情報保存遮断）・アトミック保存・パス検証を厳守 ***/

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SLASH_NAME_RE = /^\/[a-z0-9][a-z0-9_-]{1,39}$/;
const SECRET_GUARD_PATTERNS = [
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bsk_(?:live|test)_[0-9A-Za-z]{16,}\b/,
  /\bgh[pousr]_[0-9A-Za-z]{20,}\b/,
  /\btdc_(?:live|oat)_[0-9A-Za-z_-]{16,}\b/,
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
];

const BUILTIN_SLASH_SKILLS = Object.freeze([
  Object.freeze({
    slash: '/ops-audit',
    title: 'Ops Pre-Deploy Security & UX Audit',
    category: 'security',
    description: 'Run 5-axis Security, CVE, OWASP & Anti-AI-Slop UX audit on the current file or workspace.',
    prompt:
      '/crossea 現在のファイル（{{file}}）およびワークスペース（{{workspace}}）に対して、Crossea Ops のセキュリティ・CVE・UI/UX 5軸監査を実行し、修正優先度付きレポートを作成してください。',
    source: 'builtin',
  }),
  Object.freeze({
    slash: '/motion-outline',
    title: 'Crossea Motion Explainer Outline',
    category: 'create',
    description: 'Generate a collision-free Crossea Motion v2.0 architecture explainer outline.',
    prompt:
      '/crossea {{file}} の構成とデータフローを解析し、Crossea Motion JSON v2.0 準拠の解説動画アウトラインとシーン台本を作成してください。',
    source: 'builtin',
  }),
  Object.freeze({
    slash: '/suikou-review',
    title: 'Suikou Japanese Proofread & AI-Pattern Check',
    category: 'create',
    description: 'Offline Japanese proofreading, tone consistency, and AI-slop pattern detection.',
    prompt:
      '/crossea 対象テキスト（{{file}}）を Crossea Editor（ced_editor_check / ced_detect_ai_patterns）で日本語推敲・AI臭チェックし、自然な表現案を提示してください。',
    source: 'builtin',
  }),
  Object.freeze({
    slash: '/google-freshness',
    title: 'Google Official Freshness & SDK Drift Check',
    category: 'ship',
    description: 'Inspect live @google/genai / google-genai SDK versions, canonical Gemini 4 models, and latest Google official tips.',
    prompt:
      '/crossea cid_google_freshness_brief を実行して、最新の Google 公式アップデート、@google/genai・google-genai 最新バージョン、および Gemini 4 規約ドリフト有無をデプロイ前確認してください。',
    source: 'builtin',
  }),
  Object.freeze({
    slash: '/apply-build-standards',
    title: 'Apply Latest Reference & Google TIPS to Target Workspace',
    category: 'ship',
    description:
      'Auto-detect target stack, pull live Google Reference SSOT & latest TIPS, and persist .crossea/build-standards.md.',
    prompt:
      '/crossea ide_get_target_build_blueprint を実行してワークスペース（{{workspace}}）の技術スタックに最適化した最新 Google SDK（@google/genai・google-genai）・Gemini 4 / Gemma 4 規約・最新 TIPS を取得し、.crossea/build-standards.md へ適用してください。',
    source: 'builtin',
  }),
]);

/**
 * Normalize and validate a slash skill name (e.g. "ops-audit" -> "/ops-audit").
 * @param {string} raw
 * @returns {string | null}
 */
function normalizeSlashName(raw) {
  let clean = String(raw || '').trim().toLowerCase();
  if (!clean) return null;
  if (!clean.startsWith('/')) clean = `/${clean}`;
  return SLASH_NAME_RE.test(clean) ? clean : null;
}

/**
 * Check whether text contains raw secrets that must never be persisted in `.crossea/skills.json`.
 * @param {string} text
 * @returns {boolean}
 */
function containsSecretForSkill(text) {
  const s = String(text || '');
  return SECRET_GUARD_PATTERNS.some((rx) => rx.test(s));
}

function getSkillsFilePath(workspaceDir) {
  return path.join(path.resolve(String(workspaceDir)), '.crossea', 'skills.json');
}

function readWorkspaceCustomSkills(workspaceDir) {
  if (!workspaceDir || !String(workspaceDir).trim()) return [];
  const filePath = getSkillsFilePath(workspaceDir);
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.skills) ? parsed.skills : [];
    const out = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const slash = normalizeSlashName(item.slash || item.name);
      const prompt = String(item.prompt || '').trim();
      if (!slash || !prompt) continue;
      out.push({
        slash,
        title: String(item.title || slash.slice(1)).trim().slice(0, 100),
        category: String(item.category || 'custom').trim().slice(0, 32) || 'custom',
        description: String(item.description || '').trim().slice(0, 240),
        prompt: prompt.slice(0, 4000),
        source: 'workspace',
        updatedAt: item.updatedAt ? String(item.updatedAt) : null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Load merged built-in starter skills + workspace custom skills (workspace overrides built-in by slash key).
 * @param {string | null | undefined} workspaceDir
 */
function loadSlashSkills(workspaceDir) {
  const bySlash = new Map();
  for (const s of BUILTIN_SLASH_SKILLS) {
    bySlash.set(s.slash, { ...s });
  }
  for (const custom of readWorkspaceCustomSkills(workspaceDir)) {
    bySlash.set(custom.slash, custom);
  }
  return Array.from(bySlash.values());
}

/**
 * Save or update a reusable custom slash skill in `<workspace>/.crossea/skills.json`.
 * @param {string} workspaceDir
 * @param {{ slash: string, title?: string, description?: string, prompt: string, category?: string }} skillInput
 */
function saveSlashSkill(workspaceDir, skillInput) {
  if (!workspaceDir || !String(workspaceDir).trim()) {
    return { ok: false, error: 'missing_workspace', message: 'Workspace folder is required to save skills.' };
  }
  const slash = normalizeSlashName(skillInput?.slash);
  if (!slash) {
    return {
      ok: false,
      error: 'invalid_slash_name',
      message: 'Skill name must match /[a-z0-9][a-z0-9_-]{1,39} (e.g. /release-check).',
    };
  }
  const prompt = String(skillInput?.prompt || '').trim();
  if (!prompt) {
    return { ok: false, error: 'empty_prompt', message: 'Skill prompt cannot be empty.' };
  }
  if (containsSecretForSkill(`${skillInput?.title || ''}\n${skillInput?.description || ''}\n${prompt}`)) {
    return {
      ok: false,
      error: 'secret_detected',
      message: 'Zero-Secret Guard blocked saving a skill containing raw API keys or credentials.',
    };
  }

  const existing = readWorkspaceCustomSkills(workspaceDir);
  const nextEntry = {
    slash,
    title: String(skillInput?.title || slash.slice(1)).trim().slice(0, 100) || slash.slice(1),
    category: String(skillInput?.category || 'custom').trim().slice(0, 32) || 'custom',
    description: String(skillInput?.description || '').trim().slice(0, 240),
    prompt: prompt.slice(0, 4000),
    updatedAt: new Date().toISOString(),
  };

  const merged = existing.filter((s) => s.slash !== slash);
  merged.push(nextEntry);
  merged.sort((a, b) => a.slash.localeCompare(b.slash));

  const filePath = getSkillsFilePath(workspaceDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const doc = {
    schemaVersion: '1.0.0',
    updatedAt: nextEntry.updatedAt,
    skills: merged.map(({ source: _ignored, ...rest }) => rest),
  };
  fs.writeFileSync(tmpPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);

  return {
    ok: true,
    filePath,
    skill: { ...nextEntry, source: 'workspace' },
    totalSkills: loadSlashSkills(workspaceDir).length,
  };
}

/**
 * Delete a custom workspace slash skill by name.
 * @param {string} workspaceDir
 * @param {string} rawSlash
 */
function deleteSlashSkill(workspaceDir, rawSlash) {
  const slash = normalizeSlashName(rawSlash);
  if (!slash || !workspaceDir) {
    return { ok: false, error: 'invalid_slash_name' };
  }
  const existing = readWorkspaceCustomSkills(workspaceDir);
  const next = existing.filter((s) => s.slash !== slash);
  if (next.length === existing.length) {
    return { ok: false, error: 'not_found' };
  }
  const filePath = getSkillsFilePath(workspaceDir);
  fs.writeFileSync(
    filePath,
    `${JSON.stringify(
      {
        schemaVersion: '1.0.0',
        updatedAt: new Date().toISOString(),
        skills: next.map(({ source: _ignored, ...rest }) => rest),
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  return { ok: true, deleted: slash };
}

/**
 * Expand template variables (`{{file}}`, `{{selection}}`, `{{workspace}}`) in a skill prompt.
 * @param {{ prompt: string }} skill
 * @param {{ activeFile?: string, selection?: string, workspaceName?: string }} [vars]
 */
function expandSkillPrompt(skill, { activeFile = '', selection = '', workspaceName = '' } = {}) {
  const template = String(skill?.prompt || '');
  return template
    .replaceAll('{{file}}', activeFile || '(active file)')
    .replaceAll('{{selection}}', selection || '')
    .replaceAll('{{workspace}}', workspaceName || '(workspace)')
    .trim();
}

module.exports = {
  BUILTIN_SLASH_SKILLS,
  normalizeSlashName,
  containsSecretForSkill,
  getSkillsFilePath,
  loadSlashSkills,
  saveSlashSkill,
  deleteSlashSkill,
  expandSkillPrompt,
};
