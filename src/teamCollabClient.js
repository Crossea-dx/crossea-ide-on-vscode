'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\teamCollabClient.js
/// 役割: vscode-extension\src\teamCollabClient.js モジュール（担当領域: 認証・OAuth・セッション・外部API・Webhook・HTTP通信・セキュリティ・秘匿情報保護・監査・UI・画面描画・フロントエンド）
/// 主要定義: 関数/コンポーネント: containsRawSecretForTeam, redactSnippetForTeam, sanitizeEnvExampleForTeam, resolveDeterministicTeamMemberId, collectLocalDriveManifestFiles, isPathInsideRoot, extractFolderFsPath, resolveMultiRootTeamPath
/*** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 / XSS防止(エスケープ)およびAnti-AI-Slop/WCAG品質基準を遵守 ***/

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_HUB_ORIGIN, resolveTrustedEndpoint } = require('./core');

const TEAM_TOOL_NAME_RE = /^ctm_[a-z][a-z0-9_]{1,60}$/;

const SECRET_REDACTION_RULES = [
  {
    name: 'private_key',
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    name: 'google_api_key',
    re: /\bAIza[0-9A-Za-z_-]{20,}\b/g,
    replacement: '[REDACTED_GOOGLE_KEY]',
  },
  {
    name: 'crossea_key',
    re: /\b(?:tdc_(?:live|sso|oat)|(?:cop|so)_(?:live|oat))_[0-9A-Za-z_-]{12,}\b/g,
    replacement: '[REDACTED_CROSSEA_KEY]',
  },
  {
    name: 'stripe_key',
    re: /\b(?:sk_(?:live|test)_[0-9A-Za-z]{12,}|whsec_[0-9A-Za-z_-]{16,})\b/g,
    replacement: '[REDACTED_STRIPE_KEY]',
  },
  {
    name: 'aws_key',
    re: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_KEY]',
  },
  {
    name: 'github_token',
    re: /\b(?:gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,})\b/g,
    replacement: '[REDACTED_GITHUB_TOKEN]',
  },
  {
    name: 'ai_provider_key',
    re: /\bsk-(?:ant-|proj-|live-)?[0-9A-Za-z_-]{20,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    name: 'slack_token',
    re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
    replacement: '[REDACTED_SLACK_TOKEN]',
  },
  {
    name: 'oauth_token',
    re: /\bya29\.[0-9A-Za-z_-]{20,}\b/g,
    replacement: '[REDACTED_OAUTH_TOKEN]',
  },
  {
    name: 'jwt',
    re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    name: 'bearer_token',
    re: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    name: 'inline_secret_assignment',
    re: /(\b(?:api[_-]?key|secret[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|password|passwd|private[_-]?key)\b\s*[:=]\s*["']?)([^"'\s,;}{]{4,})(["']?)/gi,
    replacement: '$1[REDACTED_SECRET]$3',
  },
  {
    name: 'email',
    re: /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    name: 'phone',
    re: /(?:\+81[\s-]?\d{1,4}[\s-]?\d{1,4}[\s-]?\d{3,4}|\b0\d{1,4}[\s-]\d{1,4}[\s-]\d{3,4}\b|\b0[789]0\d{8}\b)/g,
    replacement: '[REDACTED_PHONE]',
  },
];

const RAW_SECRET_CHECK_RES = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\b(?:tdc_(?:live|sso|oat)|(?:cop|so)_(?:live|oat))_[0-9A-Za-z_-]{12,}\b/,
  /\b(?:sk_(?:live|test)_[0-9A-Za-z]{12,}|whsec_[0-9A-Za-z_-]{16,})\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(?:gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,})\b/,
  /\bsk-(?:ant-|proj-|live-)?[0-9A-Za-z_-]{20,}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bya29\.[0-9A-Za-z_-]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/i,
  /(?:^|[\s,{'"`])(?:password|passwd|api[_-]?key|client[_-]?secret|secret[_-]?key|access[_-]?token|refresh[_-]?token|private[_-]?key)\s*[:=]\s*["']?[^\s"',;}{]{4,}/i,
];

const ENV_PLACEHOLDER_HINTS = [
  'your_',
  'example',
  'changeme',
  'placeholder',
  'replace_me',
  'xxx',
  '${',
  'todo',
  'dummy',
  'redacted',
];

const SENSITIVE_ENV_KEY_RE = /(?:SECRET|TOKEN|KEY|PASSWORD|PASSWD|CREDENTIAL|PRIVATE|WEBHOOK)/i;

const EXCLUDED_DRIVE_SCAN_DIRS = new Set([
  '.git',
  'node_modules',
  '.next',
  'dist',
  'build',
  'out',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.crossea-training',
  '.data',
  'coverage',
]);

const SENSITIVE_DRIVE_FILENAME_RE =
  /^(?:\.env(?!\.example$)(?:\..+)?|credentials\.json|.*service[-_]?account.*\.json|.*\.(?:pem|key|p12|pfx|jks|keystore))$/i;

/**
 * Check whether text contains a raw secret token that must be blocked before sending to chat.
 * @param {string} text
 * @returns {boolean}
 */
function containsRawSecretForTeam(text) {
  const s = String(text || '');
  return RAW_SECRET_CHECK_RES.some((re) => re.test(s));
}

/**
 * Redact secrets and PII from code snippets or text before sharing in team chat (Zero-Secret / Zero-PII).
 * @param {string} rawText
 * @param {{ maxChars?: number }} [opts]
 * @returns {{ masked: string, redactionsCount: number, categories: string[] }}
 */
function redactSnippetForTeam(rawText, { maxChars = 1500 } = {}) {
  let masked = String(rawText || '');
  let redactionsCount = 0;
  const categories = new Set();

  for (const rule of SECRET_REDACTION_RULES) {
    const regex = new RegExp(rule.re.source, rule.re.flags);
    masked = masked.replace(regex, (...args) => {
      redactionsCount += 1;
      categories.add(rule.name);
      if (rule.name === 'inline_secret_assignment') {
        return `${args[1]}[REDACTED_SECRET]${args[3]}`;
      }
      return rule.replacement;
    });
  }

  return {
    masked: masked.slice(0, maxChars),
    redactionsCount,
    categories: Array.from(categories),
  };
}

/**
 * H-8: Scrub any accidental real secrets from `.env.example` on the client BEFORE transmitting to Hub.
 * Ensures raw secrets never cross the network and never trigger Hub `assert_no_secrets` 400 errors.
 * @param {string} rawEnvContent
 * @returns {{ sanitized: string, scrubbedCount: number }}
 */
function sanitizeEnvExampleForTeam(rawEnvContent) {
  const lines = String(rawEnvContent || '').split(/\r?\n/);
  let scrubbedCount = 0;
  const out = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      const { masked, redactionsCount } = redactSnippetForTeam(line, { maxChars: 400 });
      scrubbedCount += redactionsCount;
      out.push(masked);
      continue;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) {
      const { masked, redactionsCount } = redactSnippetForTeam(line, { maxChars: 400 });
      scrubbedCount += redactionsCount;
      out.push(masked);
      continue;
    }
    const keyPart = line.slice(0, eqIdx).trim();
    const rawVal = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    const lowerVal = rawVal.toLowerCase();
    const looksPlaceholder =
      !rawVal ||
      (lowerVal.startsWith('<') && lowerVal.endsWith('>')) ||
      ENV_PLACEHOLDER_HINTS.some((h) => lowerVal.includes(h));
    if (
      containsRawSecretForTeam(rawVal) ||
      (!looksPlaceholder && containsRawSecretForTeam(`${keyPart}=${rawVal}`)) ||
      (SENSITIVE_ENV_KEY_RE.test(keyPart) && rawVal.length > 0 && !looksPlaceholder)
    ) {
      scrubbedCount += 1;
      out.push(`${keyPart}=<your_${keyPart.toLowerCase()}>`);
    } else {
      const { masked, redactionsCount } = redactSnippetForTeam(rawVal, { maxChars: 200 });
      scrubbedCount += redactionsCount;
      out.push(`${keyPart}=${masked}`);
    }
  }

  return {
    sanitized: out.join('\n').slice(0, 16000),
    scrubbedCount,
  };
}

/**
 * H-2: Derive a deterministic per-user Team memberId (never hardcoded `'ide_user'`).
 * Priority: explicit `configuredMemberId` -> `accountEmail` -> `userId` -> `gitUser` -> `osUser`.
 * @param {{ configuredMemberId?: string, accountEmail?: string, userId?: string, gitUser?: string, osUser?: string }} params
 * @returns {string}
 */
function resolveDeterministicTeamMemberId({
  configuredMemberId = '',
  accountEmail = '',
  userId = '',
  gitUser = '',
  osUser = '',
} = {}) {
  const cleanConfigured = String(configuredMemberId || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 64);
  if (cleanConfigured) return cleanConfigured;

  const email = String(accountEmail || '').trim().toLowerCase();
  if (email && email.includes('@')) {
    const localPart = email.split('@')[0].replace(/[^a-z0-9_-]/g, '').slice(0, 20) || 'user';
    const hash = crypto.createHash('sha256').update(email, 'utf8').digest('hex').slice(0, 6);
    return `mem_${localPart}_${hash}`;
  }

  const uid = String(userId || '').trim();
  if (uid) {
    const slug = uid.replace(/[^A-Za-z0-9_-]/g, '').toLowerCase().slice(0, 24) || 'user';
    const hash = crypto.createHash('sha256').update(uid, 'utf8').digest('hex').slice(0, 6);
    return `mem_${slug}_${hash}`;
  }

  const fallbackRaw = String(gitUser || osUser || '').trim();
  if (fallbackRaw) {
    const slug = fallbackRaw.replace(/[^A-Za-z0-9_-]/g, '').toLowerCase().slice(0, 20) || 'dev';
    const hash = crypto.createHash('sha256').update(fallbackRaw.toLowerCase(), 'utf8').digest('hex').slice(0, 6);
    return `mem_${slug}_${hash}`;
  }

  return 'mem_ide_local';
}

/**
 * C-3: Scan local workspace directory and compute SHA-256 manifest entries while excluding
 * `.git`, `node_modules`, build artifacts, and secret files (`.env*`, `*.pem`, `*.key`, etc.).
 * @param {string} baseDirPath
 * @param {{ maxFiles?: number, maxFileBytes?: number }} [opts]
 * @returns {Array<{ relativePath: string, sha256: string, sizeBytes: number, updatedAt: string }>}
 */
function collectLocalDriveManifestFiles(
  baseDirPath,
  { maxFiles = 200, maxFileBytes = 2 * 1024 * 1024 } = {}
) {
  if (!baseDirPath || !fs.existsSync(baseDirPath)) return [];
  const results = [];
  const rootReal = path.resolve(baseDirPath);

  const walk = (dirPath) => {
    if (results.length >= maxFiles) return;
    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (results.length >= maxFiles) break;
      const name = ent.name;
      if (ent.isSymbolicLink && ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        if (EXCLUDED_DRIVE_SCAN_DIRS.has(name) || name.startsWith('.git')) continue;
        walk(path.join(dirPath, name));
        continue;
      }
      if (!ent.isFile()) continue;
      if (SENSITIVE_DRIVE_FILENAME_RE.test(name)) continue;

      const fullPath = path.join(dirPath, name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > maxFileBytes) continue;
        const buf = fs.readFileSync(fullPath);
        const rel = normalizeTeamRelativePath(path.relative(rootReal, fullPath));
        results.push({
          relativePath: rel,
          sha256: crypto.createHash('sha256').update(buf).digest('hex'),
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      } catch {
        // Skip unreadable files safely
      }
    }
  };

  walk(rootReal);
  return results;
}

/**
 * Cross-platform safe containment check using `path.relative` (handles Windows case-insensitivity
 * and filesystem/drive roots like `C:\` and `/` cleanly).
 * @param {string} rootDir
 * @param {string} candidatePath
 * @returns {boolean}
 */
function isPathInsideRoot(rootDir, candidatePath) {
  if (!rootDir || !candidatePath) return false;
  const r = process.platform === 'win32' ? rootDir.toLowerCase() : rootDir;
  const c = process.platform === 'win32' ? candidatePath.toLowerCase() : candidatePath;
  const rel = path.relative(r, c);
  return rel === '' || (!rel.startsWith('..') && rel !== '..' && !path.isAbsolute(rel));
}

function extractFolderFsPath(folder) {
  const raw = String((folder && (folder.fsPath || (folder.uri && folder.uri.fsPath))) || '').trim();
  return raw ? path.resolve(raw) : '';
}

/**
 * Plan A (Multi-Root Workspace): Prefix workspace-relative paths with `<FolderName>/` whenever
 * multiple repositories are open in the same IDE window (e.g. `ShotengaiDX/src/...` + `Tokyo001/src/...`),
 * while preserving exact `<relativePath>` behavior for single-folder workspaces.
 * @param {string} filePath
 * @param {Array<{ name?: string, fsPath?: string, uri?: { fsPath?: string } }>} workspaceFolders
 * @returns {{ relativePath: string, folderName: string, folderFsPath: string }}
 */
function resolveMultiRootTeamPath(filePath, workspaceFolders) {
  const folders = Array.isArray(workspaceFolders) ? workspaceFolders : [];
  const rawFile = String(filePath || '').trim();
  const absFile = rawFile ? path.resolve(rawFile) : '';

  let matched = null;
  if (absFile) {
    for (const f of folders) {
      const fRoot = extractFolderFsPath(f);
      if (!fRoot) continue;
      if (isPathInsideRoot(fRoot, absFile)) {
        if (!matched || fRoot.length > matched.root.length) {
          matched = {
            root: fRoot,
            name: String((f && f.name) || path.basename(fRoot) || 'repo').replace(/[^A-Za-z0-9._-]/g, '-'),
          };
        }
      }
    }
  }

  if (!matched && folders.length > 0) {
    const f0 = folders[0];
    const f0Root = extractFolderFsPath(f0);
    const baseName = absFile ? path.basename(absFile) : 'active-file.txt';
    const rel = f0Root && absFile && isPathInsideRoot(f0Root, absFile) ? path.relative(f0Root, absFile) : baseName;
    const cleanRel = normalizeTeamRelativePath(
      !rel || path.isAbsolute(rel) || rel.startsWith('..') ? baseName : rel
    );
    return {
      relativePath: cleanRel,
      folderName: String((f0 && f0.name) || (f0Root ? path.basename(f0Root) : '')),
      folderFsPath: f0Root,
    };
  }

  if (!matched) {
    return {
      relativePath: normalizeTeamRelativePath(absFile ? path.basename(absFile) : 'active-file.txt'),
      folderName: '',
      folderFsPath: '',
    };
  }

  const rawRel = path.relative(matched.root, absFile) || path.basename(absFile);
  const cleanRel = normalizeTeamRelativePath(rawRel);
  const prefixed = folders.length > 1 && matched.name ? normalizeTeamRelativePath(`${matched.name}/${cleanRel}`) : cleanRel;
  return {
    relativePath: prefixed,
    folderName: matched.name,
    folderFsPath: matched.root,
  };
}

/**
 * Plan A & B (Multi-Root & Cross-Project CodeRef Jump): Resolve a shared `filePath` (such as
 * `Tokyo001/src/pages/shops.tsx` or `src/app.ts`) to its owning workspace folder with strict
 * `path.relative` boundary containment (safe on Windows case-insensitivity, drive roots, and empty fsPath).
 * @param {string} rawCodeRefPath
 * @param {Array<{ name?: string, fsPath?: string, uri?: { fsPath?: string } }>} workspaceFolders
 * @returns {{ matched: boolean, folderFsPath: string, folderName: string, relativeInsideFolder: string, resolvedFullPath: string }}
 */
function resolveCodeRefToWorkspaceFolder(rawCodeRefPath, workspaceFolders) {
  if (!String(rawCodeRefPath || '').trim()) {
    return { matched: false, folderFsPath: '', folderName: '', relativeInsideFolder: '', resolvedFullPath: '' };
  }
  const clean = normalizeTeamRelativePath(rawCodeRefPath);
  const folders = Array.isArray(workspaceFolders) ? workspaceFolders : [];
  if (folders.length === 0) {
    return { matched: false, folderFsPath: '', folderName: '', relativeInsideFolder: clean, resolvedFullPath: '' };
  }

  const firstSlash = clean.indexOf('/');
  const maybePrefix = firstSlash > 0 ? clean.slice(0, firstSlash) : '';
  const restAfterPrefix = firstSlash > 0 ? clean.slice(firstSlash + 1) : '';

  const buildCandidate = (folder, relInside) => {
    const fRoot = extractFolderFsPath(folder);
    if (!fRoot) return null;
    const safeInside = normalizeTeamRelativePath(relInside);
    const full = path.resolve(fRoot, ...safeInside.split('/'));
    if (!isPathInsideRoot(fRoot, full)) return null;
    return {
      matched: true,
      folderFsPath: fRoot,
      folderName: String((folder && folder.name) || path.basename(fRoot)),
      relativeInsideFolder: safeInside,
      resolvedFullPath: full,
    };
  };

  // Pass 1: Match explicit `<FolderName>/...` prefix (case-insensitive)
  if (maybePrefix && restAfterPrefix) {
    const prefLower = maybePrefix.toLowerCase();
    for (const f of folders) {
      const fRoot = extractFolderFsPath(f);
      if (!fRoot) continue;
      const fName = String((f && f.name) || '').replace(/[^A-Za-z0-9._-]/g, '-');
      const fBase = path.basename(fRoot).replace(/[^A-Za-z0-9._-]/g, '-');
      if (fName.toLowerCase() === prefLower || fBase.toLowerCase() === prefLower) {
        const cand = buildCandidate(f, restAfterPrefix);
        if (cand) return cand;
      }
    }
  }

  // Pass 2: Fallback to first valid local workspace folder with full relative path
  for (const f of folders) {
    const fallback = buildCandidate(f, clean);
    if (fallback) return fallback;
  }
  return { matched: false, folderFsPath: '', folderName: '', relativeInsideFolder: clean, resolvedFullPath: '' };
}

/**
 * Plan A: Collect SHA-256 manifest entries across all open workspace folders (prefixing
 * `<FolderName>/` when multi-root so files from multiple repos never collide).
 * @param {Array<{ name?: string, fsPath?: string, uri?: { fsPath?: string } }>} workspaceFolders
 * @param {{ maxFiles?: number, maxFileBytes?: number }} [opts]
 */
function collectMultiRootDriveManifestFiles(
  workspaceFolders,
  { maxFiles = 200, maxFileBytes = 2 * 1024 * 1024 } = {}
) {
  const folders = Array.isArray(workspaceFolders) ? workspaceFolders : [];
  if (folders.length === 0) return [];
  if (folders.length === 1) {
    const root = String((folders[0] && (folders[0].fsPath || (folders[0].uri && folders[0].uri.fsPath))) || '');
    return collectLocalDriveManifestFiles(root, { maxFiles, maxFileBytes });
  }
  const perFolderCap = Math.max(20, Math.floor(maxFiles / folders.length));
  const combined = [];
  for (const f of folders) {
    const fRoot = String((f && (f.fsPath || (f.uri && f.uri.fsPath))) || '');
    if (!fRoot) continue;
    const fName = String((f && f.name) || path.basename(fRoot)).replace(/[^A-Za-z0-9._-]/g, '-');
    const entries = collectLocalDriveManifestFiles(fRoot, { maxFiles: perFolderCap, maxFileBytes });
    for (const e of entries) {
      if (combined.length >= maxFiles) break;
      combined.push({
        ...e,
        relativePath: normalizeTeamRelativePath(`${fName}/${e.relativePath}`),
      });
    }
  }
  return combined;
}

/**
 * Normalize a workspace-relative path safely (strips leading slashes/backslashes, blocks traversal).
 * @param {string} rawPath
 * @returns {string}
 */
function normalizeTeamRelativePath(rawPath) {
  const cleaned = String(rawPath || '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/^[A-Za-z]:/, '')
    .replace(/\/+/g, '/')
    .replace(/^\/+/, '');
  const parts = cleaned
    .split('/')
    .map((seg) => seg.replace(/[:\0]/g, ''))
    .filter((seg) => seg && seg !== '.' && seg !== '..');
  return parts.join('/') || 'active-file.txt';
}

/**
 * Build a Zero-Secret / Zero-PII code reference payload from an editor selection.
 * @param {{ filePath: string, startLine: number, endLine: number, selectedText: string, branch?: string }} params
 */
function buildMaskedCodeRef({ filePath, startLine = 1, endLine = 1, selectedText = '', branch = 'main' }) {
  const cleanPath = normalizeTeamRelativePath(filePath);
  const sLine = Math.max(1, Math.floor(Number(startLine) || 1));
  const eLine = Math.max(sLine, Math.floor(Number(endLine) || sLine));
  const { masked, redactionsCount, categories } = redactSnippetForTeam(selectedText, { maxChars: 1200 });
  return {
    filePath: cleanPath,
    startLine: sLine,
    endLine: eLine,
    branch: String(branch || 'main').trim() || 'main',
    snippet: masked,
    redactionsCount,
    categories,
  };
}

/**
 * Create an offline-capable local Team state snapshot for immediate sidebar rendering.
 * @param {string} [projectId]
 */
function createLocalTeamState(projectId = 'prj-platform-v2') {
  return {
    projectId: String(projectId || 'prj-platform-v2').trim() || 'prj-platform-v2',
    mode: 'local_preview',
    activeFile: '',
    members: [],
    presences: [],
    presenceOverlaps: [],
    pendingConflicts: [],
    linkedProjects: [],
    activeThreadId: 'general',
    recentChat: [],
    driveSyncedAt: null,
    lastNotice: '',
  };
}

/**
 * Detect overlapping active file presences with other team members.
 * @param {Array<{ memberId: string, displayName?: string, filePath: string, branch?: string, activity?: string }>} presences
 * @param {string} selfMemberId
 * @param {string} activeFilePath
 */
function detectPresenceConflicts(presences, selfMemberId, activeFilePath) {
  const list = Array.isArray(presences) ? presences : [];
  const normActive = activeFilePath ? normalizeTeamRelativePath(activeFilePath).toLowerCase() : '';
  if (!normActive) return [];
  return list.filter((p) => {
    if (!p || !p.filePath || p.memberId === selfMemberId || p.activity === 'idle') return false;
    const otherPath = normalizeTeamRelativePath(p.filePath).toLowerCase();
    return (
      otherPath === normActive ||
      otherPath.startsWith(`${normActive}/`) ||
      normActive.startsWith(`${otherPath}/`)
    );
  });
}

/**
 * C-4: Recursively detect downstream failures (`ok === false`, `isError === true`, or MCP bridge `live === false`).
 * Distinguishes MCP bridge offline preview (`live === false` without `connector`) from intentional
 * standalone Google connector fallbacks (`connector: 'google_drive' | 'google_chat_team'`).
 * @param {unknown} root
 * @returns {{ failed: boolean, error?: string, detail?: string }}
 */
function detectNestedDownstreamFailure(root) {
  const queue = [root];
  const seen = new Set();
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || typeof cur !== 'object' || seen.has(cur)) continue;
    seen.add(cur);

    if (cur.ok === false || cur.isError === true) {
      const detail =
        String(
          cur.error ||
            cur.detail ||
            cur.message ||
            cur.summary ||
            (Array.isArray(cur.content) && cur.content[0]?.text ? cur.content[0].text : '') ||
            ''
        ).trim() || 'downstream_error';
      return { failed: true, error: String(cur.error || 'downstream_error'), detail };
    }
    if (cur.live === false && !cur.connector) {
      const detail = String(cur.summary || cur.detail || 'Crossea Team cloud offline preview').trim();
      return { failed: true, error: 'offline_preview', detail };
    }
    for (const key of ['result', 'structuredContent', 'data']) {
      if (cur[key] && typeof cur[key] === 'object') {
        queue.push(cur[key]);
      }
    }
  }
  return { failed: false };
}

/**
 * Invoke any `ctm_*` Crossea Team action via Crossea Hub (`/api/v1/ide-on/team/action`).
 * Enforces strict origin allowlist, `tdc_live_*` key prefix, `ctm_*` tool name pattern,
 * distinct 401/403 errors (M-7), and nested downstream failure detection (C-4).
 * @param {{ hubOrigin?: string, apiKey: string, toolName: string, args?: Record<string, unknown>, fetchImpl?: typeof fetch }} params
 */
async function invokeHubTeamAction({
  hubOrigin = DEFAULT_HUB_ORIGIN,
  apiKey,
  toolName,
  args = {},
  fetchImpl = globalThis.fetch,
}) {
  const cleanTool = String(toolName || '').trim();
  if (!TEAM_TOOL_NAME_RE.test(cleanTool)) {
    return { ok: false, error: 'invalid_team_tool_name' };
  }
  const token = String(apiKey || '').trim();
  if (!token || (!token.startsWith('tdc_live_') && !token.startsWith('tdc_oat_'))) {
    return { ok: false, error: 'invalid_api_key' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'fetch_unavailable' };
  }

  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin || DEFAULT_HUB_ORIGIN}/v1/ide-on/mcp`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetchImpl(`${safeOrigin}/api/v1/ide-on/team/action`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        toolName: cleanTool,
        arguments: args && typeof args === 'object' ? args : {},
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    // M-7: Distinguish 401 unauthorized vs 403 forbidden cleanly
    if (res.status === 401) {
      return { ok: false, error: 'unauthorized', status: 401, detail: String(data?.detail || '') };
    }
    if (res.status === 403) {
      return { ok: false, error: 'forbidden', status: 403, detail: String(data?.detail || '') };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: String(data?.error || `http_${res.status}`),
        status: res.status,
        detail: String(data?.detail || ''),
      };
    }

    // C-4: Verify nested response does not mask downstream ok===false, isError===true, or live===false
    const nestedFailure = detectNestedDownstreamFailure(data);
    if (nestedFailure.failed) {
      return {
        ok: false,
        error: nestedFailure.error || 'downstream_error',
        detail: nestedFailure.detail || '',
        status: res.status,
        raw: data,
      };
    }

    // Unwrap nested Hub/Workspace MCP response shapes cleanly
    const outer = data?.result ?? data;
    const inner =
      outer?.result?.structuredContent?.data ??
      outer?.result?.structuredContent ??
      outer?.structuredContent?.data ??
      outer?.structuredContent ??
      outer?.data ??
      outer;
    return {
      ok: true,
      toolName: cleanTool,
      data: inner,
      raw: data,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Append a local chat message into offline team state (for unsigned-in / local fallback).
 * @param {ReturnType<typeof createLocalTeamState>} state
 * @param {{ senderDisplayName: string, text: string, codeRef?: object, channel?: string }} msg
 */
function appendLocalTeamChat(state, { senderDisplayName = 'Me', text, codeRef = null, channel = 'internal' }) {
  const { masked, redactionsCount } = redactSnippetForTeam(text, { maxChars: 1200 });
  const entry = {
    messageId: `local_${crypto.randomBytes(4).toString('hex')}`,
    channel,
    senderDisplayName,
    text: masked,
    codeRef: codeRef || undefined,
    createdAt: new Date().toISOString(),
  };
  const nextChat = [...(Array.isArray(state.recentChat) ? state.recentChat : []), entry].slice(-20);
  return {
    state: { ...state, recentChat: nextChat },
    message: entry,
    redactionsCount,
  };
}

/**
 * Parse `/crossea-chat @username message` command for Google Chat + Team Chat bidirectional messaging.
 * Masks secrets/PII before transmission.
 * @param {string} rawText
 */
function parseCrosseaChatCommand(rawText) {
  const trimmed = String(rawText || '').trim();
  const m = /^\/crossea-chat(?:\s+@([A-Za-z0-9_.\-\u3040-\u9fff]{1,60}))?\s+([\s\S]+)$/i.exec(trimmed);
  if (!m) {
    const { masked, redactionsCount } = redactSnippetForTeam(trimmed, { maxChars: 1200 });
    return { isChatCommand: false, targetUser: '', message: masked, redactionsCount };
  }
  const targetUser = String(m[1] || '').trim();
  const { masked, redactionsCount } = redactSnippetForTeam(String(m[2] || '').trim(), { maxChars: 1200 });
  return {
    isChatCommand: true,
    targetUser,
    message: masked,
    formattedText: targetUser ? `@${targetUser} ${masked}` : masked,
    redactionsCount,
  };
}

/**
 * Format a Team activity event into a detailed terminal line showing who started/is working on what.
 * @param {{ createdAt?: string, kind?: string, actorDisplayName?: string, summary?: string, filePath?: string }} ev
 */
function formatTeamTerminalLine(ev) {
  const ts = String(ev?.createdAt || new Date().toISOString()).slice(11, 19);
  const kind = String(ev?.kind || 'EVENT').toUpperCase();
  const actor = String(ev?.actorDisplayName || 'Member');
  const summary = String(ev?.summary || '');
  const fp = ev?.filePath ? ` (${ev.filePath})` : '';
  return `[${ts}] [${kind}] ${actor}: ${summary}${fp}`;
}

/**
 * Build a change-only AI conversation digest (returns empty string when no new events arrived).
 * @param {Array<{ seq?: number, kind?: string, summary?: string }>} events
 * @param {number} lastSeq
 */
function buildChangeOnlyAiDigest(events, lastSeq = 0) {
  const list = Array.isArray(events) ? events.filter((e) => Number(e?.seq || 0) > Number(lastSeq || 0)) : [];
  if (list.length === 0) {
    return { hasChanges: false, latestSeq: Number(lastSeq || 0), digest: '', newEvents: [] };
  }
  const latestSeq = Math.max(...list.map((e) => Number(e?.seq || 0)));
  const digest = list.map((e) => `[${String(e.kind || 'update')}] ${String(e.summary || '')}`).join('\n');
  return { hasChanges: true, latestSeq, digest, newEvents: list };
}

module.exports = {
  TEAM_TOOL_NAME_RE,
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
  detectNestedDownstreamFailure,
  invokeHubTeamAction,
  appendLocalTeamChat,
  parseCrosseaChatCommand,
  formatTeamTerminalLine,
  buildChangeOnlyAiDigest,
};
