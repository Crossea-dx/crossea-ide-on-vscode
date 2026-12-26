'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\sidebar.js
/// 役割: vscode-extension\src\sidebar.js モジュール（担当領域: 課金・クレジット精算・認証・OAuth・セッション・生成AI(Gemini/LLM)・プロンプト・外部API・Webhook・HTTP通信）
/// 主要定義: 関数/コンポーネント: escapeHtml, getPresetLabel, getTrainingLevelLabel, getTrainingFocusLabel, formatCompactTokens, formatShortTimestamp, renderSidebarHtml
/*** 重要要件・データ連動・セキュリティ制約: 課金/残高操作は Fail-Closed・冪等性・監査ログ整合を維持 / 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 現行SDK(google-genai/@google/genai)とGemini 4規約(thinking_level)を遵守 ***/

const { SUPPORTED_LOCALES, getMessages, getQuickActions, getLocaleLabel } = require('./i18n');
const {
  VALID_PRESETS,
  VALID_TRAINING_LEVELS,
  VALID_TRAINING_FOCUSES,
  normalizePreset,
  normalizeTrainingLevel,
  normalizeTrainingFocus,
} = require('./core');
const {
  COMMAND_GENRES,
  COMMAND_GENRE_IDS,
  getGenreLabel,
  getCommandsByGenre,
} = require('./commandsCatalog');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getPresetLabel(presetId, t) {
  switch (presetId) {
    case 'balanced':
      return t.presetBalanced;
    case 'web_craft':
      return t.presetWebCraft;
    case 'mobile_app':
      return t.presetMobileApp;
    case 'native_game':
      return t.presetNativeGame;
    case 'ai_gemini4':
      return t.presetAiGemini4;
    default:
      return presetId;
  }
}

function getTrainingLevelLabel(levelId, t) {
  switch (levelId) {
    case 'beginner':
      return t.trainingLevelBeginner;
    case 'student':
      return t.trainingLevelStudent;
    case 'new_hire':
      return t.trainingLevelNewHire;
    default:
      return levelId;
  }
}

function getTrainingFocusLabel(focusId, t) {
  switch (focusId) {
    case 'all':
      return t.focusAll || 'All Phases';
    case 'ideation_plan':
      return t.focusIdeationPlan || 'Ideation→Plan';
    case 'pm_management':
      return t.focusPmManagement || 'PM Thinking';
    case 'engineer_code':
      return t.focusEngineerCode || 'Code Theory';
    case 'design_ux_content':
      return t.focusDesignUx || 'UI/UX & Media';
    case 'qa_security':
      return t.focusQaSecurity || 'QA & Security';
    case 'ship_growth_ops':
      return t.focusShipGrowth || 'Ship & Growth';
    default:
      return focusId;
  }
}

function formatCompactTokens(tokens) {
  const n = Number.isFinite(Number(tokens)) ? Math.max(0, Math.round(Number(tokens))) : 0;
  if (n <= 0) return '';
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M tok`;
  }
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k tok`;
  }
  return `${n} tok`;
}

function formatShortTimestamp(raw) {
  const s = String(raw || '').trim();
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 16);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

/**
 * Render self-contained, strict-CSP HTML for the VS Code / Cursor / Windsurf Activity Bar WebviewView.
 */
function renderSidebarHtml({
  nonce,
  locale,
  alwaysOn = true,
  baseAiEnabled = false,
  preset = 'balanced',
  trainingMode = false,
  trainingLevel = 'beginner',
  trainingFocus = 'all',
  sessionTrackedFiles = 0,
  learningProgressBadge = '',
  detectedProject = null,
  overview = null,
  recentActivity = null,
  hasApiKey = false,
  antigravitySync = null,
  activeGenre = 'core',
  couponFeedback = null,
  teamState = null,
  version = '1.5.0',
}) {
  const { locale: activeLocale, dict: t } = getMessages(locale);
  const activePreset = normalizePreset(preset, 'balanced');
  const activeTrainingLevel = normalizeTrainingLevel(trainingLevel, 'beginner');
  const activeTrainingFocus = normalizeTrainingFocus(trainingFocus, 'all');
  const trackedCount = Math.max(0, Number(sessionTrackedFiles || 0));
  const isTrainingOn = Boolean(trainingMode);
  const tierNorm = String(overview && overview.ok ? overview.tierId || 'free' : 'free').toLowerCase();
  const baseAiEligible = Boolean(
    overview &&
      overview.ok &&
      (typeof overview.baseAiEligible === 'boolean'
        ? overview.baseAiEligible
        : tierNorm === 'team' || tierNorm === 'business' || tierNorm === 'enterprise')
  );
  const isBaseAiOn = Boolean(baseAiEnabled && baseAiEligible);
  const baseAiActiveBannerText =
    activeLocale === 'ja'
      ? 'クレジットを消費して Crossea IDE-ON 用生成 AI をベース AI で使用しています'
      : 'Using Crossea IDE-ON Generative AI as Base AI';
  const baseAiLockedHint =
    activeLocale === 'ja'
      ? 'Business プラン以上で利用可能'
      : 'Available on Business / Enterprise plans';
  const teamRooms = Array.isArray(teamState?.rooms) ? teamState.rooms : [];
  const activeTeamId = String(teamState?.teamId || teamState?.projectId || '');
  const activeJoinUrl = String(teamState?.joinUrl || '');
  const teamPendingRequests = Array.isArray(teamState?.pendingRequests)
    ? teamState.pendingRequests.filter((r) => !r.status || r.status === 'pending')
    : [];
  const teamApprovedMembers = Array.isArray(teamState?.approvedMembers) ? teamState.approvedMembers : [];
  const teamRoomsOptionsHtml =
    teamRooms.length > 0
      ? teamRooms
          .map(
            (r) =>
              `<option value="${escapeHtml(r.teamId)}"${r.teamId === activeTeamId ? ' selected' : ''}>${escapeHtml(r.projectName || r.teamId)} (${escapeHtml(String(r.onlineCount || 0))} online)</option>`
          )
          .join('')
      : `<option value="${escapeHtml(activeTeamId || 'default')}">${escapeHtml(activeTeamId || (activeLocale === 'ja' ? '現在のプロジェクト' : 'Current Project'))}</option>`;
  const teamPendingRequestsHtml =
    teamPendingRequests.length > 0
      ? `<ul class="team-list" id="team-pending-list">${teamPendingRequests
          .map(
            (req) => `<li class="team-presence-item">
              <span class="team-member">${escapeHtml(req.displayName || 'Guest')}</span>
              <span class="team-path">${escapeHtml(req.oauthProvider || 'oauth')}</span>
              <button type="button" class="cc-copy-btn" data-approve-join="${escapeHtml(req.requestId)}">${escapeHtml(activeLocale === 'ja' ? '許可' : 'Approve')}</button>
              <button type="button" class="cc-copy-btn" data-reject-join="${escapeHtml(req.requestId)}">${escapeHtml(activeLocale === 'ja' ? '却下' : 'Reject')}</button>
            </li>`
          )
          .join('')}</ul>`
      : '';
  const teamApprovedMembersHtml =
    teamApprovedMembers.length > 0
      ? `<ul class="team-list">${teamApprovedMembers
          .map(
            (m) => `<li class="team-presence-item">
              <span class="team-member">${escapeHtml(m.displayName || m.memberId)}</span>
              <span class="pill pill-off">${escapeHtml(m.role || 'member')}</span>
              <span class="team-path">${escapeHtml(m.currentTask || m.sessionStatus || 'active')}</span>
            </li>`
          )
          .join('')}</ul>`
      : '';
  const quickActions = getQuickActions(activeLocale);
  const safeGenre = COMMAND_GENRE_IDS.has(String(activeGenre || '').trim().toLowerCase())
    ? String(activeGenre).trim().toLowerCase()
    : 'core';
  const genreCommands = getCommandsByGenre(safeGenre, activeLocale);
  const annotationLangLabel = getLocaleLabel(activeLocale);

  const planText =
    overview && overview.ok
      ? String(overview.planName || overview.tierId || 'FREE').toUpperCase()
      : '—';
  const remainingText =
    overview && overview.ok
      ? `${Number(overview.creditBalance || 0).toLocaleString()} / ${Number(overview.monthlyCredits || 0).toLocaleString()} cr`
      : '—';
  const topUpText =
    overview && overview.ok && Number.isFinite(Number(overview.topUpBalance))
      ? `${Number(overview.topUpBalance).toLocaleString()} cr`
      : null;

  const activityItems = Array.isArray(recentActivity)
    ? recentActivity.slice(0, 5)
    : overview && overview.ok && Array.isArray(overview.recentActivity)
      ? overview.recentActivity.slice(0, 5)
      : [];

  const localeOptions = SUPPORTED_LOCALES.map(
    (loc) =>
      `<option value="${escapeHtml(loc.id)}"${loc.id === activeLocale ? ' selected' : ''}>${escapeHtml(loc.label)}</option>`
  ).join('');

  const presetButtons = VALID_PRESETS.map((id) => {
    const isActive = id === activePreset;
    return `<button type="button" class="preset-btn ${isActive ? 'is-active' : ''}" data-preset="${escapeHtml(id)}" aria-pressed="${isActive ? 'true' : 'false'}">${escapeHtml(getPresetLabel(id, t))}</button>`;
  }).join('');

  const trainingLevelButtons = VALID_TRAINING_LEVELS.map((id) => {
    const isActive = id === activeTrainingLevel;
    return `<button type="button" class="preset-btn ${isActive ? 'is-active' : ''}" data-training-level="${escapeHtml(id)}" aria-pressed="${isActive ? 'true' : 'false'}">${escapeHtml(getTrainingLevelLabel(id, t))}</button>`;
  }).join('');

  const trainingFocusButtons = VALID_TRAINING_FOCUSES.map((id) => {
    const isActive = id === activeTrainingFocus;
    return `<button type="button" class="preset-btn ${isActive ? 'is-active' : ''}" data-training-focus="${escapeHtml(id)}" aria-pressed="${isActive ? 'true' : 'false'}">${escapeHtml(getTrainingFocusLabel(id, t))}</button>`;
  }).join('');
  const activeFocusLabel = getTrainingFocusLabel(activeTrainingFocus, t);

  const quickActionButtons = quickActions
    .map(
      (qa) =>
        `<button type="button" class="qa-btn" data-quick-action="${escapeHtml(qa.id)}" title="${escapeHtml(qa.prompt)}"><span class="qa-label">${escapeHtml(qa.label)}</span><span class="qa-arrow" aria-hidden="true">&rarr;</span></button>`
    )
    .join('');

  const genreTabsHtml = COMMAND_GENRES.map((g) => {
    const isActive = g.id === safeGenre;
    return `<button type="button" role="tab" aria-selected="${isActive ? 'true' : 'false'}" class="genre-tab ${isActive ? 'is-active' : ''}" data-command-genre="${escapeHtml(g.id)}">${escapeHtml(getGenreLabel(g.id, activeLocale))}</button>`;
  }).join('');

  const customCommandsHtml = genreCommands
    .map(
      (cmd) => `<li class="cc-item">
        <div class="cc-head">
          <div class="cc-code-wrap">
            <code class="cc-slash">${escapeHtml(cmd.slash)}</code>
            ${cmd.creditsHint ? `<span class="pill ${cmd.creditsHint === '0 cr' ? 'pill-free' : 'pill-cr'}">${escapeHtml(cmd.creditsHint)}</span>` : ''}
            ${cmd.adminOnly ? '<span class="pill pill-admin">ADMIN</span>' : ''}
          </div>
          <button type="button" class="cc-copy-btn" data-copy-command="${escapeHtml(cmd.id)}" title="${escapeHtml(cmd.annotated)}">${escapeHtml(t.copyCommandBtn)}</button>
        </div>
        <div class="cc-desc">${escapeHtml(cmd.description)}</div>
        <div class="cc-hint">*** ${escapeHtml(cmd.hint)} ***</div>
      </li>`
    )
    .join('');

  const feedbackMessage =
    couponFeedback && typeof couponFeedback === 'object' && couponFeedback.message
      ? String(couponFeedback.message)
      : '';
  const feedbackClass = feedbackMessage
    ? couponFeedback.ok
      ? 'coupon-feedback is-ok'
      : 'coupon-feedback is-err'
    : 'coupon-feedback is-hidden';

  const needsRecommendedPreset = Boolean(
    detectedProject &&
      detectedProject.recommendedPreset &&
      normalizePreset(detectedProject.recommendedPreset, null) &&
      activePreset !== detectedProject.recommendedPreset
  );

  const detectedProjectBanner = detectedProject
    ? `<section class="card project-banner" aria-label="${escapeHtml(t.detectedProjectTitle)}">
        <div class="row">
          <div>
            <div class="eyebrow">${escapeHtml(t.detectedProjectTitle)}</div>
            <div class="title">${escapeHtml(detectedProject.label)}</div>
          </div>
          ${
            needsRecommendedPreset
              ? `<span class="pill pill-accent">${escapeHtml(getPresetLabel(detectedProject.recommendedPreset, t))}</span>`
              : `<span class="pill pill-on">${escapeHtml(t.recommendedActiveBadge)}</span>`
          }
        </div>
        ${
          needsRecommendedPreset
            ? `<button id="apply-recommended-btn" type="button" class="btn btn-primary" data-recommended-preset="${escapeHtml(detectedProject.recommendedPreset)}">${escapeHtml(t.applyRecommendedBtn)} (${escapeHtml(getPresetLabel(detectedProject.recommendedPreset, t))})</button>`
            : ''
        }
      </section>`
    : '';

  const activityListHtml =
    activityItems.length > 0
      ? `<ul class="ledger-list">${activityItems
          .map((item) => {
            const creditsNum = Number(item.credits || 0);
            const bonusNum = Number(item.bonusCredits || (creditsNum < 0 ? Math.abs(creditsNum) : 0));
            const tokensNum = Number.isFinite(Number(item.tokens))
              ? Math.max(0, Math.round(Number(item.tokens)))
              : 0;
            const compactTokens = bonusNum === 0 && tokensNum > 0 ? formatCompactTokens(tokensNum) : '';
            const tokenSuffix = compactTokens ? ` (${compactTokens})` : '';
            const creditLabel =
              bonusNum > 0
                ? `+${bonusNum.toLocaleString()} cr`
                : creditsNum > 0
                  ? `-${creditsNum.toLocaleString()} cr${tokenSuffix}`
                  : `0 cr${tokenSuffix}`;
            const statusClass = String(item.status || 'ok').toLowerCase() === 'ok' ? 'status-ok' : 'status-warn';
            return `<li class="ledger-item">
              <div class="ledger-main">
                <span class="status-dot ${statusClass}" aria-hidden="true"></span>
                <code class="ledger-tool">${escapeHtml(item.toolName)}</code>
              </div>
              <div class="ledger-meta">
                <span class="ledger-cr">${escapeHtml(creditLabel)}</span>
                <span class="ledger-time">${escapeHtml(formatShortTimestamp(item.timestamp))}</span>
              </div>
            </li>`;
          })
          .join('')}</ul>`
      : `<p class="muted">${escapeHtml(t.recentActivityEmpty)}</p>`;

  const safeTeam = teamState && typeof teamState === 'object' ? teamState : {};
  const teamPresences = Array.isArray(safeTeam.presences) ? safeTeam.presences.slice(0, 6) : [];
  const teamOverlaps = Array.isArray(safeTeam.presenceOverlaps) ? safeTeam.presenceOverlaps : [];
  const teamConflicts = Array.isArray(safeTeam.pendingConflicts) ? safeTeam.pendingConflicts : [];
  const teamLinkedProjects = Array.isArray(safeTeam.linkedProjects) ? safeTeam.linkedProjects.slice(0, 6) : [];
  const teamMessages = Array.isArray(safeTeam.recentChat) ? safeTeam.recentChat.slice(-6) : [];
  const teamLastNotice = typeof safeTeam.lastNotice === 'string' ? safeTeam.lastNotice : '';

  const teamLinkedProjectsHtml =
    teamLinkedProjects.length > 0
      ? `<div class="team-links-box"><span class="eyebrow">${escapeHtml(t.teamLinkedProjectsLabel || 'Linked Projects')}</span><div class="preset-grid">${teamLinkedProjects
          .map(
            (lp) =>
              `<span class="pill pill-accent" title="${escapeHtml(lp.sharedThreadId || '')}">⇄ ${escapeHtml(lp.projectId || '')}${lp.openContractsCount > 0 ? ` (${escapeHtml(String(lp.openContractsCount))}!)` : ''}</span>`
          )
          .join('')}</div></div>`
      : '';

  const teamOverlapBannerHtml =
    teamOverlaps.length > 0
      ? `<div class="team-warn" role="alert"><strong>${escapeHtml(t.teamCollisionWarnPrefix)} (${teamOverlaps.length})</strong><div class="muted" style="color: var(--fg);">${teamOverlaps
          .slice(0, 3)
          .map((o) => `${escapeHtml(o.memberA || '')} ⇄ ${escapeHtml(o.memberB || '')}: <code>${escapeHtml(o.filePathA || o.filePath || '')}</code>`)
          .join('<br/>')}</div></div>`
      : '';

  const teamPresenceHtml =
    teamPresences.length > 0
      ? `<ul class="team-list">${teamPresences
          .map(
            (p) => `<li class="team-presence-item">
              <span class="status-dot ${p.activity === 'editing' ? 'status-ok' : 'status-warn'}" aria-hidden="true"></span>
              <span class="team-member">${escapeHtml(p.displayName || p.memberId || 'member')}</span>
              <code class="team-path">${escapeHtml(p.filePath || '')}${p.startLine ? `:L${escapeHtml(p.startLine)}` : ''}</code>
            </li>`
          )
          .join('')}</ul>`
      : `<p class="muted">${escapeHtml(t.teamPresenceEmpty)}</p>`;

  const teamChatHtml =
    teamMessages.length > 0
      ? `<ul class="team-chat-list">${teamMessages
          .map((m) => {
            const sLine = Math.max(1, Number(m.codeRef?.startLine || 1));
            const eLine = Math.max(sLine, Number(m.codeRef?.endLine || sLine));
            const ref = m.codeRef && m.codeRef.filePath
              ? `<div class="team-code-ref"><button type="button" class="team-code-ref-btn" data-open-code-ref="${escapeHtml(m.codeRef.filePath)}" data-start-line="${escapeHtml(sLine)}" data-end-line="${escapeHtml(eLine)}"><code>${escapeHtml(m.codeRef.filePath)}:L${escapeHtml(sLine)}-L${escapeHtml(eLine)}</code></button></div>`
              : '';
            return `<li class="team-chat-item">
              <div class="team-chat-meta"><strong>${escapeHtml(m.senderDisplayName || m.senderMemberId || 'Member')}</strong><span>${escapeHtml(formatShortTimestamp(m.createdAt))}</span></div>
              <div class="team-chat-body">${escapeHtml(m.text || '')}</div>
              ${ref}
            </li>`;
          })
          .join('')}</ul>`
      : `<p class="muted">${escapeHtml(t.teamChatPlaceholder)}</p>`;

  return `<!doctype html>
<html lang="${escapeHtml(activeLocale)}">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${escapeHtml(nonce)}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Crossea IDE-ON</title>
  <style>
    :root {
      --bg: var(--vscode-sideBar-background, #1e1e1e);
      --card: var(--vscode-editor-background, #252526);
      --fg: var(--vscode-foreground, #cccccc);
      --muted: var(--vscode-descriptionForeground, #9da5b4);
      --border: var(--vscode-panel-border, #3c3c3c);
      --accent: #1e4d5c;
      --accent-hover: #256175;
      --accent-soft: rgba(30, 77, 92, 0.22);
      --btn-fg: #ffffff;
      --btn-sec-bg: var(--vscode-button-secondaryBackground, #3a3d41);
      --btn-sec-fg: var(--vscode-button-secondaryForeground, #ffffff);
      --on-color: #1f8a5b;
      --off-color: #7c8590;
      --warn-color: #d99026;
      --err-color: #d9534f;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 12px;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family, system-ui, -apple-system, sans-serif);
      font-size: 12.5px;
      line-height: 1.5;
    }
    .stack { display: flex; flex-direction: column; gap: 10px; }
    .hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .brand h1 { margin: 0; font-size: 13.5px; font-weight: 700; }
    .brand p { margin: 0; font-size: 11px; color: var(--muted); }
    .lang {
      background: var(--card);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 3px 6px;
      font-size: 11px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 11px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .project-banner {
      border-left: 3px solid var(--accent);
      background: rgba(30, 77, 92, 0.1);
    }
    .eyebrow {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .title { margin: 0; font-size: 12.5px; font-weight: 600; }
    .pill {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      width: fit-content;
      white-space: nowrap;
    }
    .pill-on { background: rgba(31, 138, 91, 0.18); color: var(--on-color); }
    .pill-off { background: rgba(124, 133, 144, 0.22); color: var(--off-color); }
    .pill-accent { background: var(--accent-soft); color: var(--fg); border: 1px solid var(--accent); }
    .switch {
      position: relative;
      width: 44px;
      height: 24px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--off-color);
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }
    .switch.is-on { background: var(--accent); border-color: var(--accent); }
    .thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #ffffff;
      transition: transform 0.15s ease;
    }
    .switch.is-on .thumb { transform: translateX(20px); }
    .muted { margin: 0; font-size: 11.5px; color: var(--muted); }
    .divider { border: 0; border-top: 1px solid var(--border); margin: 2px 0; }
    .preset-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .preset-btn {
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .preset-btn:hover { border-color: var(--accent); }
    .preset-btn.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--btn-fg);
    }
    .training-card {
      border-left: 3px solid var(--accent);
    }
    .training-card.is-active {
      background: rgba(30, 77, 92, 0.14);
    }
    .export-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .export-chip-btn {
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .export-chip-btn:hover {
      border-color: var(--accent);
      background: var(--accent-soft);
    }
    .notice {
      border-left: 3px solid var(--accent);
      background: rgba(30, 77, 92, 0.12);
    }
    .notice-off {
      border-color: var(--accent);
      border-left-width: 4px;
      background: rgba(30, 77, 92, 0.2);
    }
    .notice-title { font-size: 12px; font-weight: 700; margin: 0; }
    .qa-list { display: flex; flex-direction: column; gap: 5px; }
    .qa-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 7px 9px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
    }
    .qa-btn:hover { border-color: var(--accent); background: rgba(30, 77, 92, 0.14); }
    .qa-arrow { color: var(--muted); font-weight: 700; }
    .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .metric {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 8px;
    }
    .metric span { display: block; font-size: 10.5px; color: var(--muted); }
    .metric strong { font-size: 13px; }
    .btn {
      width: 100%;
      border: 1px solid transparent;
      border-radius: 6px;
      padding: 7px 9px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-align: center;
    }
    .btn-primary { background: var(--accent); color: var(--btn-fg); }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-sec { background: var(--btn-sec-bg); color: var(--btn-sec-fg); border-color: var(--border); }
    .btn-link {
      background: transparent;
      border: none;
      color: var(--vscode-textLink-foreground, #4ea8c3);
      font-size: 11.5px;
      cursor: pointer;
      padding: 0;
    }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .ledger-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .ledger-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 5px 7px;
    }
    .ledger-main { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .status-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
    .status-ok { background: var(--on-color); }
    .status-warn { background: var(--warn-color); }
    .ledger-tool {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ledger-meta { display: flex; align-items: center; gap: 6px; flex-shrink: 0; font-size: 10.5px; }
    .ledger-cr { font-weight: 700; color: var(--fg); }
    .ledger-time { color: var(--muted); }
    .cmd-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
    .cmd-list li {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 5px 7px;
    }
    .cmd-list code {
      display: block;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      font-weight: 600;
      color: var(--vscode-textLink-foreground, #4ea8c3);
    }
    .cmd-list span { font-size: 11px; color: var(--muted); }
    .coupon-box {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding-top: 4px;
      border-top: 1px solid var(--border);
    }
    .coupon-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
    }
    .coupon-row {
      display: flex;
      gap: 6px;
      align-items: stretch;
    }
    .coupon-input {
      flex: 1;
      min-width: 0;
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 8px;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .coupon-input:focus {
      outline: 1px solid var(--accent);
      border-color: var(--accent);
    }
    .coupon-btn {
      width: auto;
      flex-shrink: 0;
      padding: 5px 11px;
      font-size: 11.5px;
    }
    .coupon-feedback {
      margin: 0;
      font-size: 11px;
      padding: 5px 7px;
      border-radius: 5px;
      line-height: 1.4;
    }
    .coupon-feedback.is-hidden { display: none; }
    .coupon-feedback.is-ok {
      background: rgba(31, 138, 91, 0.16);
      color: var(--on-color);
      border: 1px solid rgba(31, 138, 91, 0.4);
    }
    .coupon-feedback.is-err {
      background: rgba(217, 83, 79, 0.16);
      color: var(--err-color);
      border: 1px solid rgba(217, 83, 79, 0.4);
    }
    .annot-badge {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--fg);
      background: var(--accent-soft);
      border: 1px solid var(--accent);
      border-radius: 6px;
      padding: 3px 7px;
      width: fit-content;
    }
    .genre-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .genre-tab {
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 3px 7px;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .genre-tab:hover { border-color: var(--accent); }
    .genre-tab.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--btn-fg);
    }
    .cc-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .cc-item {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .cc-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .cc-code-wrap {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .cc-slash {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--vscode-textLink-foreground, #4ea8c3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pill-admin {
      background: rgba(217, 144, 38, 0.2);
      color: var(--warn-color);
      font-size: 9.5px;
      padding: 1px 5px;
    }
    .pill-cr {
      background: var(--accent-soft);
      color: var(--fg);
      border: 1px solid var(--border);
      font-size: 9.5px;
      padding: 1px 5px;
    }
    .pill-free {
      background: rgba(31, 138, 91, 0.16);
      color: var(--on-color);
      font-size: 9.5px;
      padding: 1px 5px;
    }
    .policy-note {
      margin: 0;
      font-size: 10.5px;
      color: var(--muted);
      line-height: 1.4;
      padding: 5px 7px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 5px;
    }
    .cc-copy-btn {
      background: var(--btn-sec-bg);
      color: var(--btn-sec-fg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 2px 7px;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }
    .cc-copy-btn:hover {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--btn-fg);
    }
    .cc-desc {
      font-size: 11px;
      color: var(--fg);
      line-height: 1.4;
    }
    .cc-hint {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10px;
      color: var(--muted);
      line-height: 1.35;
    }
    .acc-toolbar {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      margin-top: -2px;
    }
    .acc-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
    }
    .acc-card.acc-training {
      border-left: 3px solid var(--accent);
    }
    .acc-card.acc-training.is-active {
      background: rgba(30, 77, 92, 0.14);
    }
    .acc-summary {
      list-style: none;
      cursor: pointer;
      padding: 9px 11px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      user-select: none;
      font-size: 12px;
      font-weight: 600;
      color: var(--fg);
    }
    .acc-summary::-webkit-details-marker { display: none; }
    .acc-summary:hover { background: rgba(30, 77, 92, 0.1); }
    .acc-left {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .acc-left span:last-child {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .acc-right {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .acc-chevron {
      display: inline-block;
      font-size: 10px;
      color: var(--muted);
      transition: transform 0.15s ease;
    }
    .acc-card[open] .acc-chevron {
      transform: rotate(90deg);
    }
    .acc-body {
      padding: 10px 11px 11px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .off-hint {
      margin: 0;
      font-size: 11px;
      color: var(--fg);
      background: rgba(30, 77, 92, 0.16);
      border-left: 3px solid var(--accent);
      border-radius: 5px;
      padding: 5px 8px;
      line-height: 1.45;
    }
    .report-stack {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .acc-card.acc-team {
      border-left: 3px solid var(--on-color);
    }
    .team-warn {
      background: rgba(217, 144, 38, 0.18);
      border: 1px solid var(--warn-color);
      border-radius: 6px;
      padding: 6px 8px;
      font-size: 11px;
    }
    .team-list,
    .team-chat-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .team-presence-item {
      display: flex;
      align-items: center;
      gap: 6px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 4px 7px;
      font-size: 11px;
      min-width: 0;
    }
    .team-member { font-weight: 600; flex-shrink: 0; }
    .team-path {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .team-chat-item {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 7px;
      font-size: 11px;
    }
    .team-chat-meta {
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: var(--muted);
      margin-bottom: 2px;
    }
    .team-chat-body {
      color: var(--fg);
      word-break: break-word;
    }
    .team-code-ref {
      margin-top: 3px;
      font-size: 10px;
      color: var(--vscode-textLink-foreground, #4ea8c3);
    }
    .team-code-ref-btn {
      background: transparent;
      border: 0;
      padding: 0;
      color: inherit;
      font: inherit;
      cursor: pointer;
      text-decoration: underline;
    }
    .team-code-ref-btn:hover {
      opacity: 0.85;
    }
    .team-chat-input {
      flex: 1;
      min-width: 0;
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 8px;
      font-size: 11.5px;
    }
    .team-notice {
      margin: 0;
      font-size: 10.5px;
      color: var(--muted);
    }
    .base-ai-banner {
      background: rgba(15, 92, 77, 0.22);
      border: 1px solid var(--on-color);
      border-left: 3px solid var(--on-color);
      border-radius: 7px;
      padding: 7px 9px;
      font-size: 11px;
      font-weight: 600;
      color: var(--fg);
      line-height: 1.4;
    }
    .switch.is-locked,
    .switch:disabled {
      opacity: 0.42;
      cursor: not-allowed;
      filter: grayscale(1);
    }
    .team-room-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
      border: 1px solid var(--border);
      border-radius: 7px;
      background: var(--bg);
    }
    .team-select {
      width: 100%;
      background: var(--card);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 7px;
      font-size: 11.5px;
    }
  </style>
</head>
<body>
  <div class="stack">
    <header class="hdr">
      <div class="brand">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4.5" stroke="currentColor" stroke-width="1.8"/>
          <path d="M15.4 8.6A4.8 4.8 0 1 0 15.4 15.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <circle cx="15.6" cy="12" r="1.5" fill="currentColor"/>
        </svg>
        <div>
          <h1>Crossea IDE-ON</h1>
          <p>${escapeHtml(t.subtitle)} · v${escapeHtml(version)}</p>
        </div>
      </div>
      <select id="locale-select" class="lang" aria-label="Language">
        ${localeOptions}
      </select>
    </header>

    <div class="acc-toolbar">
      <button id="expand-all-btn" type="button" class="btn-link">${escapeHtml(t.expandAllBtn || 'Expand All')}</button>
      <button id="collapse-all-btn" type="button" class="btn-link">${escapeHtml(t.collapseAllBtn || 'Collapse All')}</button>
    </div>

    ${
      isBaseAiOn
        ? `<div id="base-ai-active-banner" class="base-ai-banner" role="status" aria-live="polite">${escapeHtml(baseAiActiveBannerText)}</div>`
        : ''
    }

    ${
      !hasApiKey
        ? `<section id="quick-oauth-hero" class="card" style="border-color: var(--accent);">
      <div class="title" style="margin-bottom: 4px;">${escapeHtml(activeLocale === 'ja' ? '1クリック OAuth で即接続' : '1-Click OAuth Connect')}</div>
      <p class="muted" style="margin: 0 0 8px 0;">${escapeHtml(
        activeLocale === 'ja'
          ? 'ブラウザで承認するだけで Antigravity へ自動接続（コード入力・再起動不要）。無料枠・Reference Hub (0 cr) からすぐ試せます。'
          : 'Approve once in your browser to auto-connect Antigravity (no code copy-paste, no restart). Starts free with 0-credit Reference Hub.'
      )}</p>
      <button id="hero-signin-btn" type="button" class="btn btn-primary">${escapeHtml(t.signInBrowserBtn)}</button>
    </section>`
        : ''
    }

    ${detectedProjectBanner}

    <details class="acc-card" data-acc="status" open>
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(t.toggleTitle)}</span></span>
        <span class="acc-right">
          <span class="pill ${alwaysOn ? 'pill-on' : 'pill-off'}">${escapeHtml(alwaysOn ? 'ON' : 'OFF')}</span>
          <span class="pill pill-accent">${escapeHtml(getPresetLabel(activePreset, t))}</span>
        </span>
      </summary>
      <div class="acc-body">
        <div class="row">
          <div>
            <div class="pill ${alwaysOn ? 'pill-on' : 'pill-off'}">
              ${escapeHtml(alwaysOn ? t.stateOn : t.stateOff)}
            </div>
          </div>
          <button
            id="toggle-btn"
            type="button"
            role="switch"
            aria-checked="${alwaysOn ? 'true' : 'false'}"
            class="switch ${alwaysOn ? 'is-on' : ''}"
            aria-label="${escapeHtml(t.toggleTitle)}"
          >
            <span class="thumb"></span>
          </button>
        </div>
        <p class="muted">${escapeHtml(alwaysOn ? t.descOn : t.descOff)}</p>
        ${
          antigravitySync && antigravitySync.synced
            ? `<div class="row" style="margin-top: 6px;">
          <span class="muted">${escapeHtml(activeLocale === 'ja' ? 'Antigravity 連動' : 'Antigravity Sync')}</span>
          <span id="antigravity-sync-pill" class="pill ${antigravitySync.mode === 'active' ? 'pill-on' : 'pill-off'}">${escapeHtml(
            antigravitySync.mode === 'active'
              ? activeLocale === 'ja'
                ? '自動連動 ON'
                : 'Auto-Synced ON'
              : antigravitySync.mode === 'standby'
                ? activeLocale === 'ja'
                  ? 'スタンバイ (0 cr)'
                  : 'Standby (0 cr)'
                : activeLocale === 'ja'
                  ? 'サインイン待ち'
                  : 'Sign-In Needed'
          )}</span>
        </div>`
            : ''
        }
        <hr class="divider" />
        <div class="row">
          <div>
            <div class="title">${escapeHtml(activeLocale === 'ja' ? 'ベース生成 AI（Crossea クレジット利用）' : 'Base Generative AI (Crossea Credits)')}</div>
            <div class="muted">${escapeHtml(baseAiEligible ? (isBaseAiOn ? baseAiActiveBannerText : (activeLocale === 'ja' ? 'ON でベース生成 AI を Crossea クレジットで実行' : 'Toggle ON to delegate Base AI using Crossea credits')) : baseAiLockedHint)}</div>
          </div>
          <button
            id="base-ai-toggle-btn"
            type="button"
            role="switch"
            aria-checked="${isBaseAiOn ? 'true' : 'false'}"
            class="switch ${isBaseAiOn ? 'is-on' : ''} ${baseAiEligible ? '' : 'is-locked'}"
            ${baseAiEligible ? '' : 'disabled aria-disabled="true"'}
            title="${escapeHtml(baseAiEligible ? (activeLocale === 'ja' ? 'ベース生成 AI を Crossea クレジットで利用' : 'Use Crossea AI as Base AI') : baseAiLockedHint)}"
            aria-label="${escapeHtml(activeLocale === 'ja' ? 'ベース生成 AI を Crossea クレジットで使用' : 'Use Crossea AI as Base AI')}"
          >
            <span class="thumb"></span>
          </button>
        </div>
        <div class="card notice ${alwaysOn ? '' : 'notice-off'}">
          <p class="notice-title">${escapeHtml(t.slashNoticeTitle)}</p>
          <p class="muted" style="color: var(--fg);">${escapeHtml(t.slashNoticeBody)}</p>
        </div>
        <hr class="divider" />
        <div class="row">
          <h2 class="title">${escapeHtml(t.presetTitle)}</h2>
          ${hasApiKey ? `<span class="pill pill-on">${escapeHtml(t.cloudSyncedHint)}</span>` : ''}
        </div>
        <div class="preset-grid" role="group" aria-label="${escapeHtml(t.presetTitle)}">
          ${presetButtons}
        </div>
      </div>
    </details>

    <details class="acc-card acc-team" data-acc="team" aria-label="${escapeHtml(activeLocale === 'ja' ? 'チームアクション' : t.teamTitle)}">
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(activeLocale === 'ja' ? 'チームアクション' : t.teamTitle)}</span></span>
        <span class="acc-right" id="team-badge-wrap">
          ${
            teamOverlaps.length > 0 || teamConflicts.length > 0
              ? `<span class="pill pill-admin">${escapeHtml(String(teamOverlaps.length + teamConflicts.length))}!</span>`
              : `<span class="pill pill-on">${escapeHtml(String(teamPresences.length))}</span>`
          }
        </span>
      </summary>
      <div class="acc-body">
        <div id="team-overlap-wrap">${teamOverlapBannerHtml}</div>
        <div class="team-room-box">
          <div class="row">
            <span class="eyebrow">${escapeHtml(activeLocale === 'ja' ? 'プロジェクト選択・掛け持ち切替' : 'Project & Multi-Room Switcher')}</span>
            <button id="team-select-folder-btn" type="button" class="btn-link">${escapeHtml(activeLocale === 'ja' ? 'フォルダ選択' : 'Pick Folder')}</button>
          </div>
          <select id="team-room-select" class="team-select" aria-label="Team Project">${teamRoomsOptionsHtml}</select>
          <div class="coupon-row">
            <input
              id="team-id-input"
              type="text"
              class="team-chat-input"
              value="${escapeHtml(activeTeamId)}"
              placeholder="${escapeHtml(activeLocale === 'ja' ? 'チームID / チャットルームID（空欄で自動生成）' : 'Team ID / Chat Room ID (blank = random)')}"
              maxlength="48"
              autocomplete="off"
            />
            <select id="team-drive-mode-select" class="lang" aria-label="Drive Mode">
              <option value="shared_drive"${safeTeam.driveWorkspaceMode !== 'my_drive' ? ' selected' : ''}>${escapeHtml(activeLocale === 'ja' ? '共有ドライブ優先' : 'Shared Drive')}</option>
              <option value="my_drive"${safeTeam.driveWorkspaceMode === 'my_drive' ? ' selected' : ''}>${escapeHtml(activeLocale === 'ja' ? 'マイドライブ' : 'My Drive')}</option>
            </select>
          </div>
          <div class="grid2">
            <button id="team-create-room-btn" type="button" class="btn btn-primary">${escapeHtml(activeLocale === 'ja' ? 'ルーム開設・Drive転送' : 'Create Room & Push')}</button>
            <button id="team-copy-join-btn" type="button" class="btn btn-sec" data-join-url="${escapeHtml(activeJoinUrl)}">${escapeHtml(activeLocale === 'ja' ? '招待URLコピー' : 'Copy Join URL')}</button>
          </div>
          <div class="grid2">
            <button id="team-bootstrap-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '初期構築・最新版整理' : '4-Way Bootstrap')}</button>
            <button id="team-terminal-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '進捗ターミナル表示' : 'Progress Terminal')}</button>
          </div>
          <div class="grid2">
            <button id="team-meet-btn" type="button" class="btn btn-sec">Google Meet</button>
            <button id="team-calendar-btn" type="button" class="btn btn-sec">Google Calendar</button>
          </div>
          <div class="grid2">
            <button id="team-start-work-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '作業開始' : 'Start Work')}</button>
            <button id="team-pause-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '途中退出' : 'Pause')}</button>
            <button id="team-complete-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '完了退出' : 'Complete')}</button>
            <button id="team-archive-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '案件アーカイブ' : 'Archive')}</button>
          </div>
        </div>
        ${teamPendingRequestsHtml ? `<div class="row"><span class="eyebrow">${escapeHtml(activeLocale === 'ja' ? '参加申請（承認待ち）' : 'Pending Join Requests')}</span></div>${teamPendingRequestsHtml}` : ''}
        ${teamApprovedMembersHtml ? `<div class="row"><span class="eyebrow">${escapeHtml(activeLocale === 'ja' ? '参加メンバー' : 'Team Members')}</span></div>${teamApprovedMembersHtml}` : ''}
        ${teamLinkedProjectsHtml}
        <div class="row">
          <span class="eyebrow">${escapeHtml(t.teamPresenceLabel)}</span>
          <button id="team-refresh-btn" type="button" class="btn-link">${escapeHtml(t.refreshBtn)}</button>
        </div>
        <div id="team-presence-wrap">${teamPresenceHtml}</div>
        <hr class="divider" />
        ${teamChatHtml}
        <div class="coupon-row">
          <input
            id="team-chat-input"
            type="text"
            class="team-chat-input"
            placeholder="${escapeHtml(activeLocale === 'ja' ? '/crossea-chat @ユーザー名 メッセージ（Google Chat連動）' : t.teamChatPlaceholder)}"
            maxlength="500"
            autocomplete="off"
            aria-label="${escapeHtml(t.teamChatPlaceholder)}"
          />
          <button id="team-chat-send-btn" type="button" class="btn btn-primary coupon-btn">${escapeHtml(t.teamSendBtn)}</button>
        </div>
        <button id="team-share-selection-btn" type="button" class="btn btn-primary">${escapeHtml(t.teamShareSelectionBtn)}</button>
        <div class="grid2">
          <button id="team-drive-sync-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamDriveSyncBtn)}</button>
          <button id="team-resolve-conflict-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamResolveConflictsBtn)}${teamConflicts.length > 0 ? ` (${teamConflicts.length})` : ''}</button>
          <button id="team-onboard-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamOnboardBtn)}</button>
          <button id="team-overlap-radar-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamOverlapRadarBtn)}</button>
          <button id="team-handoff-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamHandoffBtn)}</button>
          <button id="team-sos-help-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamSosHelpBtn)}</button>
        </div>
        <button id="team-link-projects-btn" type="button" class="btn btn-sec">${escapeHtml(t.teamLinkProjectsBtn || 'Cross-Link')}</button>
        <p id="team-last-notice" class="team-notice">${escapeHtml(teamLastNotice)}</p>
      </div>
    </details>

    <details class="acc-card acc-training ${isTrainingOn ? 'is-active' : ''}" data-acc="training" aria-label="${escapeHtml(t.trainingTitle)}">
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(t.trainingTitle)}</span></span>
        <span class="acc-right">
          <span class="pill ${isTrainingOn ? 'pill-on' : 'pill-off'}">${escapeHtml(isTrainingOn ? 'ON' : 'OFF')} · ${escapeHtml(activeFocusLabel)}</span>
        </span>
      </summary>
      <div class="acc-body">
        <div class="row">
          <div>
            <div class="pill ${isTrainingOn ? 'pill-on' : 'pill-off'}">
              ${escapeHtml(isTrainingOn ? t.trainingStateOn : t.trainingStateOff)}
            </div>
          </div>
          <button
            id="training-toggle-btn"
            type="button"
            role="switch"
            aria-checked="${isTrainingOn ? 'true' : 'false'}"
            class="switch ${isTrainingOn ? 'is-on' : ''}"
            aria-label="${escapeHtml(t.trainingTitle)}"
          >
            <span class="thumb"></span>
          </button>
        </div>
        <p class="muted">${escapeHtml(isTrainingOn ? t.trainingDescOn : t.trainingDescOff)}</p>
        <p class="off-hint">${escapeHtml(t.trainingOffAvailableHint || '')}</p>
        <div class="row">
          <span class="eyebrow">${escapeHtml(t.trainingLevelLabel)}</span>
        </div>
        <div class="preset-grid" role="group" aria-label="${escapeHtml(t.trainingLevelLabel)}">
          ${trainingLevelButtons}
        </div>
        <div class="row">
          <span class="eyebrow">${escapeHtml(t.trainingFocusLabel || 'Focus Lens')}</span>
        </div>
        <div class="preset-grid" role="group" aria-label="${escapeHtml(t.trainingFocusLabel || 'Focus Lens')}">
          ${trainingFocusButtons}
        </div>
        <div class="report-stack">
          <button id="generate-training-btn" type="button" class="btn btn-primary">${escapeHtml(t.trainingGenerateBtn)}</button>
          <button id="generate-diff-training-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? 'Diff 学習（Git 差分レビュー解説）' : 'Diff Learning (Git Diff Review)')}</button>
          <button id="generate-onboarding-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? 'プロジェクト全体オンボーディング教科書' : 'Project Onboarding Textbook')}</button>
          <button id="generate-db-training-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? 'DB 構成・ドリフト・移行 解説パック' : 'DB Wiremap / Drift / SQL Guide')}</button>
          <button id="run-ideation-coach-btn" type="button" class="btn btn-sec">${escapeHtml(t.ideationCoachBtn || 'Ideation→Plan Coach')}</button>
          <button id="compile-session-report-btn" type="button" class="btn btn-sec">${escapeHtml(t.sessionReportBtn || 'Session Report')}${trackedCount > 0 ? ` (${trackedCount})` : ''}</button>
          <button id="generate-narration-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? 'Chirp 3: HD 音声ナレーション生成' : 'Chirp 3: HD Audio Narration')}</button>
        </div>
        ${learningProgressBadge ? `<p class="off-hint" id="learning-progress-badge">${escapeHtml(learningProgressBadge)}</p>` : ''}
        <div class="row">
          <span class="eyebrow">${escapeHtml(t.exportSectionLabel)}</span>
        </div>
        <div class="export-grid" role="group" aria-label="${escapeHtml(t.exportSectionLabel)}">
          <button type="button" class="export-chip-btn" data-export-format="slides">${escapeHtml(t.exportSlidesBtn)}</button>
          <button type="button" class="export-chip-btn" data-export-format="docx">${escapeHtml(t.exportDocxBtn)}</button>
          <button type="button" class="export-chip-btn" data-export-format="pdf">${escapeHtml(t.exportPdfBtn)}</button>
          <button type="button" class="export-chip-btn" data-export-format="mp4">${escapeHtml(t.exportMp4Btn)}</button>
          <button type="button" class="export-chip-btn" data-export-format="google_docs">${escapeHtml(t.exportGoogleDocsBtn)}</button>
        </div>
      </div>
    </details>

    <details class="acc-card" data-acc="quickActions">
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(t.quickActionsTitle)}</span></span>
        <span class="acc-right"><span class="pill pill-off">${quickActions.length}</span></span>
      </summary>
      <div class="acc-body">
        <div class="qa-list">
          ${quickActionButtons}
        </div>
        <button id="audit-file-btn" type="button" class="btn btn-sec">${escapeHtml(t.auditFileBtn)}</button>
      </div>
    </details>

    <details class="acc-card" data-acc="balance"${!hasApiKey || (overview && overview.ok && overview.billingState && overview.billingState !== 'ok') ? ' open' : ''}>
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(t.balanceTitle)}</span></span>
        <span class="acc-right"><span class="pill ${overview && overview.ok ? 'pill-on' : 'pill-off'}">${escapeHtml(remainingText)}</span></span>
      </summary>
      <div class="acc-body">
        <div class="row">
          <span class="muted">${escapeHtml(planText)}</span>
          ${
            hasApiKey
              ? `<button id="refresh-btn" type="button" class="btn-link">${escapeHtml(t.refreshBtn)}</button>`
              : ''
          }
        </div>
        ${
          overview && overview.ok
            ? `<div class="metrics">
                <div class="metric"><span>${escapeHtml(t.planLabel)}</span><strong>${escapeHtml(planText)}</strong></div>
                <div class="metric"><span>${escapeHtml(t.remainingLabel)}</span><strong>${escapeHtml(remainingText)}</strong></div>
                ${
                  topUpText !== null
                    ? `<div class="metric" style="grid-column: 1 / -1;"><span>${escapeHtml(t.topUpLabel)}</span><strong>${escapeHtml(topUpText)}</strong></div>`
                    : ''
                }
              </div>`
            : `<p class="muted">${escapeHtml(t.notConfigured)}</p>`
        }
        <p id="credit-policy-note" class="policy-note">${escapeHtml(t.creditPolicyNote)}</p>
        ${
          !hasApiKey
            ? `<button id="signin-browser-btn" type="button" class="btn btn-primary">${escapeHtml(t.signInBrowserBtn)}</button>`
            : ''
        }
        <div class="grid2">
          <button id="charge-btn" type="button" class="btn ${hasApiKey ? 'btn-primary' : 'btn-sec'}">${escapeHtml(t.chargeBtn)}</button>
          <button id="pricing-btn" type="button" class="btn btn-sec">${escapeHtml(t.pricingBtn)}</button>
        </div>
        <button id="shared-billing-btn" type="button" class="btn btn-sec">${escapeHtml(activeLocale === 'ja' ? '共用クレジット・メンバー管理' : 'Shared Credit Pool Admin')}</button>
        <button id="key-btn" type="button" class="btn btn-sec">
          ${escapeHtml(hasApiKey ? t.clearKeyBtn : t.manualKeyBtn)}
        </button>
        <div class="coupon-box">
          <label for="coupon-input" class="coupon-label">${escapeHtml(t.couponTitle)}</label>
          <div class="coupon-row">
            <input
              id="coupon-input"
              type="text"
              class="coupon-input"
              placeholder="WELCOME500"
              maxlength="40"
              autocomplete="off"
              spellcheck="false"
              aria-label="${escapeHtml(t.couponTitle)}"
            />
            <button id="coupon-apply-btn" type="button" class="btn btn-primary coupon-btn">${escapeHtml(t.couponApplyBtn)}</button>
          </div>
          <p id="coupon-feedback" class="${feedbackClass}" role="status" aria-live="polite">${escapeHtml(feedbackMessage)}</p>
        </div>
      </div>
    </details>

    <details class="acc-card" data-acc="activity">
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(t.recentActivityTitle)}</span></span>
        <span class="acc-right"><span class="pill pill-off">${activityItems.length}</span></span>
      </summary>
      <div class="acc-body">
        ${activityListHtml}
      </div>
    </details>

    <details class="acc-card" data-acc="commands" aria-label="${escapeHtml(t.customCommandsTitle)}">
      <summary class="acc-summary">
        <span class="acc-left"><span class="acc-chevron">▶</span><span>${escapeHtml(t.customCommandsTitle)}</span></span>
        <span class="acc-right"><span class="pill pill-off">${escapeHtml(getGenreLabel(safeGenre, activeLocale))}</span></span>
      </summary>
      <div class="acc-body">
        <div class="annot-badge" id="annotation-lang-badge">${escapeHtml(t.annotationLangBadge)}: ${escapeHtml(annotationLangLabel)}</div>
        <div class="genre-tabs" role="tablist" aria-label="${escapeHtml(t.customCommandsTitle)}">
          ${genreTabsHtml}
        </div>
        <ul class="cc-list">
          ${customCommandsHtml}
        </ul>
        <button id="open-command-palette-btn" type="button" class="btn btn-sec">${escapeHtml(t.openCommandPaletteBtn)}</button>
        <hr class="divider" />
        <ul class="cmd-list">
          <li><code>/crossea</code><span>${escapeHtml(t.cmdSlash)}</span></li>
          <li><code>ide_run_standard_course</code><span>${escapeHtml(t.cmdCourse)}</span></li>
          <li><code>ide_search_tools</code><span>${escapeHtml(t.cmdSearch)}</span></li>
        </ul>
        <div class="grid2">
          <button id="commands-btn" type="button" class="btn btn-sec">${escapeHtml(t.commandsBtn)}</button>
          <button id="hub-btn" type="button" class="btn btn-sec">${escapeHtml(t.hubBtn)}</button>
        </div>
        <button id="mcp-btn" type="button" class="btn btn-sec">${escapeHtml(t.workspaceMcpBtn)}</button>
      </div>
    </details>
  </div>
  <script nonce="${escapeHtml(nonce)}">
    const vscode = acquireVsCodeApi();
    const send = (type, payload) => vscode.postMessage({ type, ...(payload || {}) });
    const accEls = Array.from(document.querySelectorAll('details[data-acc]'));
    const savedState = (vscode.getState && vscode.getState()) || {};
    const accState = (savedState && savedState.accordions && typeof savedState.accordions === 'object') ? savedState.accordions : {};
    accEls.forEach((el) => {
      const id = el.getAttribute('data-acc');
      if (id && typeof accState[id] === 'boolean') {
        el.open = accState[id];
      }
      el.addEventListener('toggle', () => {
        const cur = (vscode.getState && vscode.getState()) || {};
        const nextAcc = { ...(cur.accordions || {}), [id]: el.open };
        if (vscode.setState) vscode.setState({ ...cur, accordions: nextAcc });
      });
    });
    const setAllAccordions = (openVal) => {
      const nextAcc = {};
      accEls.forEach((el) => {
        const id = el.getAttribute('data-acc');
        el.open = openVal;
        if (id) nextAcc[id] = openVal;
      });
      const cur = (vscode.getState && vscode.getState()) || {};
      if (vscode.setState) vscode.setState({ ...cur, accordions: nextAcc });
    };
    document.getElementById('expand-all-btn')?.addEventListener('click', () => setAllAccordions(true));
    document.getElementById('collapse-all-btn')?.addEventListener('click', () => setAllAccordions(false));
    document.getElementById('toggle-btn')?.addEventListener('click', () => send('toggleAlwaysOn'));
    document.getElementById('base-ai-toggle-btn')?.addEventListener('click', () => {
      const el = document.getElementById('base-ai-toggle-btn');
      if (el && el.disabled) return;
      send('toggleBaseAi');
    });
    document.getElementById('shared-billing-btn')?.addEventListener('click', () => send('openSharedBillingAdmin'));
    document.getElementById('team-select-folder-btn')?.addEventListener('click', () => send('teamSelectFolder'));
    document.getElementById('team-room-select')?.addEventListener('change', (ev) => send('teamSwitchRoom', { teamId: ev.target.value }));
    const teamIdInput = document.getElementById('team-id-input');
    if (teamIdInput && typeof savedState.teamIdDraft === 'string' && savedState.teamIdDraft && !teamIdInput.value) {
      teamIdInput.value = savedState.teamIdDraft;
    }
    teamIdInput?.addEventListener('input', () => {
      const cur = (vscode.getState && vscode.getState()) || {};
      if (vscode.setState) vscode.setState({ ...cur, teamIdDraft: String(teamIdInput.value || '') });
    });
    document.getElementById('team-create-room-btn')?.addEventListener('click', () => {
      const tid = teamIdInput?.value || '';
      const mode = document.getElementById('team-drive-mode-select')?.value || 'shared_drive';
      const cur = (vscode.getState && vscode.getState()) || {};
      if (vscode.setState) vscode.setState({ ...cur, teamIdDraft: '' });
      send('teamCreateRoom', { teamId: tid, driveWorkspaceMode: mode });
    });
    document.getElementById('team-copy-join-btn')?.addEventListener('click', () => {
      const url = document.getElementById('team-copy-join-btn')?.getAttribute('data-join-url') || '';
      send('teamCopyJoinUrl', { joinUrl: url });
    });
    document.getElementById('team-bootstrap-btn')?.addEventListener('click', () => send('teamBootstrapTriage'));
    document.getElementById('team-terminal-btn')?.addEventListener('click', () => send('teamShowTerminal'));
    document.getElementById('team-meet-btn')?.addEventListener('click', () => send('teamLaunchMeet'));
    document.getElementById('team-calendar-btn')?.addEventListener('click', () => send('teamScheduleCalendar'));
    document.getElementById('team-start-work-btn')?.addEventListener('click', () => send('teamStartWork'));
    document.getElementById('team-pause-btn')?.addEventListener('click', () => send('teamPauseSession'));
    document.getElementById('team-complete-btn')?.addEventListener('click', () => send('teamCompleteSession'));
    document.getElementById('team-archive-btn')?.addEventListener('click', () => send('teamArchiveRoom'));
    document.querySelectorAll('[data-approve-join]').forEach((el) => {
      el.addEventListener('click', () => send('teamApproveJoin', { requestId: el.getAttribute('data-approve-join') }));
    });
    document.querySelectorAll('[data-reject-join]').forEach((el) => {
      el.addEventListener('click', () => send('teamRejectJoin', { requestId: el.getAttribute('data-reject-join') }));
    });
    document.getElementById('training-toggle-btn')?.addEventListener('click', () => send('toggleTrainingMode'));
    document.getElementById('generate-training-btn')?.addEventListener('click', () => send('generateTrainingPack'));
    document.getElementById('generate-diff-training-btn')?.addEventListener('click', () => send('generateDiffTrainingPack'));
    document.getElementById('generate-onboarding-btn')?.addEventListener('click', () => send('generateOnboardingGuide'));
    document.getElementById('generate-db-training-btn')?.addEventListener('click', () => send('generateDbTrainingPack'));
    document.getElementById('run-ideation-coach-btn')?.addEventListener('click', () => send('runIdeationCoach'));
    document.getElementById('compile-session-report-btn')?.addEventListener('click', () => send('compileSessionReport'));
    document.getElementById('generate-narration-btn')?.addEventListener('click', () => send('generateTrainingNarration'));
    document.querySelectorAll('[data-export-format]').forEach((el) => {
      el.addEventListener('click', () => send('exportTrainingFormat', { format: el.getAttribute('data-export-format') }));
    });
    document.querySelectorAll('[data-training-level]').forEach((el) => {
      el.addEventListener('click', () => send('setTrainingLevel', { level: el.getAttribute('data-training-level') }));
    });
    document.querySelectorAll('[data-training-focus]').forEach((el) => {
      el.addEventListener('click', () => send('setTrainingFocus', { focus: el.getAttribute('data-training-focus') }));
    });
    document.getElementById('apply-recommended-btn')?.addEventListener('click', () => send('applyRecommendedPreset'));
    document.getElementById('audit-file-btn')?.addEventListener('click', () => send('auditActiveFile'));
    document.getElementById('hero-signin-btn')?.addEventListener('click', () => send('signInBrowser'));
    document.getElementById('signin-browser-btn')?.addEventListener('click', () => send('signInBrowser'));
    document.getElementById('refresh-btn')?.addEventListener('click', () => send('refreshBalance'));
    document.getElementById('charge-btn')?.addEventListener('click', () => send('openTopUp'));
    document.getElementById('pricing-btn')?.addEventListener('click', () => send('openPricing'));
    document.getElementById('commands-btn')?.addEventListener('click', () => send('openCommands'));
    document.getElementById('hub-btn')?.addEventListener('click', () => send('openSetupHub'));
    document.getElementById('mcp-btn')?.addEventListener('click', () => send('configureWorkspaceMcp'));
    document.getElementById('key-btn')?.addEventListener('click', () => send(${hasApiKey ? "'clearApiKey'" : "'setApiKey'"}));
    document.getElementById('locale-select')?.addEventListener('change', (ev) => send('setLocale', { locale: ev.target.value }));
    document.querySelectorAll('[data-preset]').forEach((el) => {
      el.addEventListener('click', () => send('switchPreset', { preset: el.getAttribute('data-preset') }));
    });
    document.querySelectorAll('[data-quick-action]').forEach((el) => {
      el.addEventListener('click', () => send('runQuickAction', { actionId: el.getAttribute('data-quick-action') }));
    });
    const couponInput = document.getElementById('coupon-input');
    const submitCoupon = () => {
      if (!couponInput) return;
      send('redeemCoupon', { code: couponInput.value });
    };
    document.getElementById('coupon-apply-btn')?.addEventListener('click', submitCoupon);
    couponInput?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        submitCoupon();
      }
    });
    document.querySelectorAll('[data-command-genre]').forEach((el) => {
      el.addEventListener('click', () => send('selectCommandGenre', { genre: el.getAttribute('data-command-genre') }));
    });
    document.querySelectorAll('[data-copy-command]').forEach((el) => {
      el.addEventListener('click', () => send('copyCustomCommand', { commandId: el.getAttribute('data-copy-command') }));
    });
    document.getElementById('open-command-palette-btn')?.addEventListener('click', () => send('openCommandPalette'));
    const teamChatInput = document.getElementById('team-chat-input');
    if (teamChatInput && typeof savedState.teamChatDraft === 'string' && savedState.teamChatDraft) {
      teamChatInput.value = savedState.teamChatDraft;
    }
    teamChatInput?.addEventListener('input', () => {
      const cur = (vscode.getState && vscode.getState()) || {};
      if (vscode.setState) vscode.setState({ ...cur, teamChatDraft: String(teamChatInput.value || '') });
    });
    const submitTeamChat = () => {
      if (!teamChatInput) return;
      const text = String(teamChatInput.value || '').trim();
      if (!text) return;
      send('teamSendChat', { text });
      teamChatInput.value = '';
      const cur = (vscode.getState && vscode.getState()) || {};
      if (vscode.setState) vscode.setState({ ...cur, teamChatDraft: '' });
    };
    document.getElementById('team-chat-send-btn')?.addEventListener('click', submitTeamChat);
    teamChatInput?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        submitTeamChat();
      }
    });
    document.querySelectorAll('[data-open-code-ref]').forEach((el) => {
      el.addEventListener('click', () => {
        send('teamOpenCodeRef', {
          filePath: el.getAttribute('data-open-code-ref'),
          startLine: Number(el.getAttribute('data-start-line') || 1),
          endLine: Number(el.getAttribute('data-end-line') || 1),
        });
      });
    });
    document.getElementById('team-refresh-btn')?.addEventListener('click', () => send('teamRefreshBoard'));
    document.getElementById('team-share-selection-btn')?.addEventListener('click', () => send('teamShareSelection'));
    document.getElementById('team-drive-sync-btn')?.addEventListener('click', () => send('teamSyncDrive'));
    document.getElementById('team-resolve-conflict-btn')?.addEventListener('click', () => send('teamResolveConflicts'));
    document.getElementById('team-onboard-btn')?.addEventListener('click', () => send('teamOnboardEnv'));
    document.getElementById('team-overlap-radar-btn')?.addEventListener('click', () => send('teamOverlapRadar'));
    document.getElementById('team-handoff-btn')?.addEventListener('click', () => send('teamGenerateHandoff'));
    document.getElementById('team-sos-help-btn')?.addEventListener('click', () => send('teamRequestSosHelp'));
    document.getElementById('team-link-projects-btn')?.addEventListener('click', () => send('teamLinkProjects'));
    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (msg && msg.type === 'couponFeedback') {
        const fb = document.getElementById('coupon-feedback');
        if (fb) {
          fb.textContent = String(msg.message || '');
          fb.className = msg.message ? (msg.ok ? 'coupon-feedback is-ok' : 'coupon-feedback is-err') : 'coupon-feedback is-hidden';
        }
        if (msg.ok && couponInput) {
          couponInput.value = '';
        }
      }
      if (msg && msg.type === 'teamStateUpdate') {
        const overlapWrap = document.getElementById('team-overlap-wrap');
        const badgeWrap = document.getElementById('team-badge-wrap');
        const noticeEl = document.getElementById('team-last-notice');
        const overlaps = Array.isArray(msg.presenceOverlaps) ? msg.presenceOverlaps : [];
        const conflictsCount = Number(msg.pendingConflictsCount || 0);
        const presencesCount = Number(msg.presencesCount || 0);
        if (overlapWrap) {
          overlapWrap.textContent = '';
          if (overlaps.length > 0) {
            const box = document.createElement('div');
            box.className = 'team-warn';
            box.setAttribute('role', 'alert');
            const strong = document.createElement('strong');
            strong.textContent = ${JSON.stringify(t.teamCollisionWarnPrefix).replace(/</g, '\\u003c')} + ' (' + overlaps.length + ')';
            box.appendChild(strong);
            overlaps.slice(0, 3).forEach((o) => {
              const line = document.createElement('div');
              line.className = 'muted';
              line.style.color = 'var(--fg)';
              line.textContent = (o.memberA || '') + ' ⇄ ' + (o.memberB || '') + ': ' + (o.filePathA || o.filePath || '');
              box.appendChild(line);
            });
            overlapWrap.appendChild(box);
          }
        }
        if (badgeWrap) {
          badgeWrap.textContent = '';
          const pill = document.createElement('span');
          const warnTotal = overlaps.length + conflictsCount;
          pill.className = warnTotal > 0 ? 'pill pill-admin' : 'pill pill-on';
          pill.textContent = warnTotal > 0 ? String(warnTotal) + '!' : String(presencesCount);
          badgeWrap.appendChild(pill);
        }
        if (noticeEl && typeof msg.lastNotice === 'string') {
          noticeEl.textContent = msg.lastNotice;
        }
        const presenceWrap = document.getElementById('team-presence-wrap');
        if (presenceWrap && Array.isArray(msg.presences)) {
          presenceWrap.textContent = '';
          if (msg.presences.length === 0) {
            const p = document.createElement('p');
            p.className = 'muted';
            p.textContent = ${JSON.stringify(t.teamPresenceEmpty).replace(/</g, '\\u003c')};
            presenceWrap.appendChild(p);
          } else {
            const ul = document.createElement('ul');
            ul.className = 'team-list';
            msg.presences.slice(0, 6).forEach((pr) => {
              const li = document.createElement('li');
              li.className = 'team-presence-item';
              const dot = document.createElement('span');
              dot.className = 'status-dot ' + (pr.activity === 'editing' ? 'status-ok' : 'status-warn');
              dot.setAttribute('aria-hidden', 'true');
              const nm = document.createElement('span');
              nm.className = 'team-member';
              nm.textContent = String(pr.displayName || pr.memberId || 'member');
              const fp = document.createElement('code');
              fp.className = 'team-path';
              fp.textContent = String(pr.filePath || '') + (pr.startLine ? ':L' + pr.startLine : '');
              li.appendChild(dot);
              li.appendChild(nm);
              li.appendChild(fp);
              ul.appendChild(li);
            });
            presenceWrap.appendChild(ul);
          }
        }
      }
    });
  </script>
</body>
</html>`;
}

module.exports = {
  renderSidebarHtml,
  getPresetLabel,
  getTrainingLevelLabel,
  getTrainingFocusLabel,
  formatCompactTokens,
  formatShortTimestamp,
};
