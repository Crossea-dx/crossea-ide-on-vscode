'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張） — src/hitlApproval.js
/// 役割: IDE-Native 1-Tap HITL Approval Manager for local Crossea DB / FTP / Companion approval receipts (#15, #16)
/// 主要定義: 関数: resolveApprovalDirectories, normalizeApprovalReceipt, listApprovalReceipts, decideApprovalReceipt, formatApprovalQuickPickItem
/*** 重要要件・データ連動・セキュリティ制約: Fail-Closed（消費済み/期限切れレシート再実行拒否）・アトミック書き込み(0o600)・秘匿情報非露出を厳守 ***/

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FINAL_RECEIPT_STATUSES = new Set(['approved', 'rejected', 'consumed', 'executed', 'expired']);
const VALID_DECISIONS = new Set(['approved', 'rejected']);

/**
 * Resolve all candidate approval directories across workspace folders and user home.
 * @param {{ workspaceDirs?: string[], homeDir?: string }} [opts]
 * @returns {Array<{ dir: string, defaultSource: string }>}
 */
function resolveApprovalDirectories({ workspaceDirs = [], homeDir = os.homedir() } = {}) {
  const dirs = [];
  const seen = new Set();
  const pushUnique = (dirPath, defaultSource) => {
    const resolved = path.resolve(String(dirPath || ''));
    if (!resolved || seen.has(resolved)) return;
    seen.add(resolved);
    dirs.push({ dir: resolved, defaultSource });
  };

  for (const ws of workspaceDirs) {
    if (!ws || !String(ws).trim()) continue;
    pushUnique(path.join(String(ws), '.crossea-db', 'approvals'), 'crossea-db');
    pushUnique(path.join(String(ws), '.crossea-ftp', 'approvals'), 'crossea-ftp');
  }
  if (homeDir && String(homeDir).trim()) {
    pushUnique(path.join(String(homeDir), '.crossea', 'approvals'), 'crossea-local');
  }
  return dirs;
}

/**
 * Normalize an arbitrary local approval receipt JSON into the unified Crossea HITL schema.
 * @param {object} raw
 * @param {{ filePath: string, defaultSource?: string, now?: Date }} ctx
 */
function normalizeApprovalReceipt(raw, { filePath, defaultSource = 'crossea-local', now = new Date() } = {}) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const receiptId = String(
    obj.receiptId || obj.approvalId || obj.planId || obj.id || path.basename(String(filePath || ''), '.json')
  ).trim();
  const source = String(obj.source || obj.tool || obj.service || defaultSource).trim() || defaultSource;
  const action = String(obj.action || obj.operation || obj.command || 'execute_plan').trim();
  const target = String(obj.target || obj.database || obj.host || obj.siteId || obj.environment || '').trim();
  const summary = String(
    obj.summary || obj.planSummary || obj.description || obj.reason || `${source}: ${action}`
  ).trim();
  const rawRisk = String(obj.riskLevel || obj.risk || obj.severity || 'medium').trim().toLowerCase();
  const riskLevel = ['low', 'medium', 'high', 'critical'].includes(rawRisk) ? rawRisk : 'medium';

  const rawStatus = String(obj.status || 'pending').trim().toLowerCase();
  const consumed = Boolean(obj.consumed === true || FINAL_RECEIPT_STATUSES.has(rawStatus));
  const expiresAt = obj.expiresAt ? String(obj.expiresAt).trim() : null;
  let isExpired = false;
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs) && expMs < now.getTime()) {
      isExpired = true;
    }
  }
  const effectiveStatus = !consumed && isExpired && rawStatus === 'pending' ? 'expired' : rawStatus;

  return {
    receiptId,
    filePath: String(filePath || ''),
    source,
    action,
    target,
    summary,
    riskLevel,
    status: effectiveStatus,
    consumed,
    isExpired,
    isPending: effectiveStatus === 'pending' && !consumed && !isExpired,
    createdAt: obj.createdAt ? String(obj.createdAt) : null,
    expiresAt,
    decidedAt: obj.decidedAt ? String(obj.decidedAt) : null,
    decidedBy: obj.decidedBy ? String(obj.decidedBy) : null,
    decisionReason: obj.decisionReason ? String(obj.decisionReason) : null,
    raw: obj,
  };
}

/**
 * Scan all configured approval directories and return normalized receipts sorted newest first.
 * @param {{ workspaceDirs?: string[], homeDir?: string, includeDecided?: boolean, now?: Date }} [opts]
 */
function listApprovalReceipts({
  workspaceDirs = [],
  homeDir = os.homedir(),
  includeDecided = false,
  now = new Date(),
} = {}) {
  const roots = resolveApprovalDirectories({ workspaceDirs, homeDir });
  const results = [];

  for (const { dir, defaultSource } of roots) {
    if (!fs.existsSync(dir)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (!ent.name.endsWith('.json') || ent.name.includes('.tmp.')) continue;
      const fullPath = path.join(dir, ent.name);
      try {
        const rawText = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        const norm = normalizeApprovalReceipt(parsed, { filePath: fullPath, defaultSource, now });
        if (includeDecided || norm.isPending) {
          results.push(norm);
        }
      } catch {
        // Skip malformed or transient receipt files safely (fail-closed: never auto-approve)
      }
    }
  }

  results.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return results;
}

/**
 * Atomically write JSON to disk with `0o600` permissions (temp file + chmod + rename).
 * @param {string} targetPath
 * @param {object} data
 */
function writeJsonAtomic600(targetPath, data) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  try {
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(tmpPath, 0o600);
    } catch {
      // Windows ACLs may ignore POSIX chmod; best-effort enforcement
    }
    fs.renameSync(tmpPath, targetPath);
    try {
      fs.chmodSync(targetPath, 0o600);
    } catch {
      // Best-effort on Windows
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

/**
 * Approve or reject a local HITL approval receipt atomically.
 * Refuses already-consumed, already-decided, or expired receipts (Fail-Closed).
 * @param {string} filePath
 * @param {{ decision: 'approved' | 'rejected', actor?: string, reason?: string, now?: Date }} opts
 */
function decideApprovalReceipt(filePath, { decision, actor = 'ide-user', reason = '', now = new Date() } = {}) {
  const cleanDecision = String(decision || '').trim().toLowerCase();
  if (!VALID_DECISIONS.has(cleanDecision)) {
    return { ok: false, error: 'invalid_decision', message: "decision must be 'approved' or 'rejected'." };
  }
  const cleanPath = String(filePath || '').trim();
  if (!cleanPath || !fs.existsSync(cleanPath)) {
    return { ok: false, error: 'receipt_not_found', message: 'Approval receipt file was not found.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(cleanPath, 'utf8'));
  } catch {
    return { ok: false, error: 'invalid_receipt_json', message: 'Approval receipt JSON is unreadable.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'invalid_receipt_json', message: 'Approval receipt must be a JSON object.' };
  }

  const current = normalizeApprovalReceipt(parsed, { filePath: cleanPath, now });
  if (current.isExpired && !current.consumed) {
    return {
      ok: false,
      error: 'receipt_expired',
      message: `Receipt '${current.receiptId}' has expired (${current.expiresAt}).`,
      receipt: current,
    };
  }
  if (current.consumed || FINAL_RECEIPT_STATUSES.has(current.status)) {
    return {
      ok: false,
      error: 'already_consumed',
      message: `Receipt '${current.receiptId}' is already finalized (status=${current.status}).`,
      receipt: current,
    };
  }

  const decidedAt = now.toISOString();
  const cleanActor = String(actor || 'ide-user').trim().slice(0, 120) || 'ide-user';
  const cleanReason = String(reason || '').trim().slice(0, 300);
  const updatedRaw = {
    ...parsed,
    status: cleanDecision,
    approved: cleanDecision === 'approved',
    consumed: true,
    decidedAt,
    decidedBy: cleanActor,
    decisionChannel: 'vscode_1tap_hitl',
    ...(cleanReason ? { decisionReason: cleanReason } : {}),
  };

  writeJsonAtomic600(cleanPath, updatedRaw);
  const updated = normalizeApprovalReceipt(updatedRaw, { filePath: cleanPath, now });
  return { ok: true, receipt: updated };
}

/**
 * Format a normalized approval receipt for VS Code QuickPick display.
 * @param {ReturnType<typeof normalizeApprovalReceipt>} receipt
 */
function formatApprovalQuickPickItem(receipt) {
  const badge = `[${String(receipt.riskLevel || 'medium').toUpperCase()}]`;
  const targetPart = receipt.target ? ` -> ${receipt.target}` : '';
  return {
    label: `${badge} ${receipt.source}: ${receipt.action}${targetPart}`,
    description: receipt.receiptId,
    detail: receipt.summary,
    receipt,
  };
}

module.exports = {
  FINAL_RECEIPT_STATUSES,
  VALID_DECISIONS,
  resolveApprovalDirectories,
  normalizeApprovalReceipt,
  listApprovalReceipts,
  writeJsonAtomic600,
  decideApprovalReceipt,
  formatApprovalQuickPickItem,
};
