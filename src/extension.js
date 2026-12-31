'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\extension.js
/// 役割: vscode-extension\src\extension.js モジュール（担当領域: 課金・クレジット精算・認証・OAuth・セッション・生成AI(Gemini/LLM)・プロンプト・DB・永続化(Firestore/SQL/JSON)）
/// 主要定義: 関数/コンポーネント: activate, runGitReadOnly, getLocalGitContext, resolveCurrentTeamMemberId, formatTeamApiError, postTeamPresenceUpdateToWebview, getWorkspaceBaseDirUri, loadSessionJournal
/*** 重要要件・データ連動・セキュリティ制約: 課金/残高操作は Fail-Closed・冪等性・監査ログ整合を維持 / 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 現行SDK(google-genai/@google/genai)とGemini 4規約(thinking_level)を遵守 ***/

const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const {
  SECRET_STORAGE_KEY,
  VALID_PRESETS,
  VALID_TRAINING_LEVELS,
  VALID_TRAINING_FOCUSES,
  normalizePreset,
  normalizeTrainingLevel,
  normalizeTrainingFocus,
  resolveTrustedEndpoint,
  buildPortalUrls,
  createAuthStateManager,
  buildBrowserSignInUrl,
  parseAuthCallbackUri,
  exchangeAuthCode,
  isCrosseaBearerToken,
  fetchBillingOverview,
  updateCloudProfile,
  redeemCoupon,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
} = require('./core');
const { syncAntigravityBridge } = require('./antigravityBridge');
const {
  OAUTH_REFRESH_TOKEN_SECRET_KEY,
  OAUTH_EXPIRES_AT_SECRET_KEY,
  OAUTH_CLIENT_ID_SECRET_KEY,
  isOAuthAccessToken,
  isOAuthRefreshToken,
  revokeOAuthToken,
  resolveFreshBearerToken,
} = require('./oauthRefresh');
const { resolveLocale, detectSystemLocale, getMessages, getQuickActions } = require('./i18n');
const {
  COMMAND_GENRE_IDS,
  CUSTOM_COMMANDS,
  findCustomCommand,
  getGenreLabel,
  formatAnnotatedCommand,
} = require('./commandsCatalog');
const {
  renderSidebarHtml,
  getPresetLabel,
  getTrainingLevelLabel,
  getTrainingFocusLabel,
} = require('./sidebar');
const { generateTrainingPack } = require('./trainingGenerator');
const {
  generateLocalDiffTrainingPack,
  generateLocalOnboardingGuide,
  summarizeLearningProgress,
  callHubTrainingP2Api,
} = require('./trainingP2');
const {
  coachIdeationToPlan,
  isTrackableJournalFile,
  createSessionJournal,
  recordSavedFileToJournal,
  recordIdeationToJournal,
  recordEventToJournal,
  compileSessionTrainingReport,
  generateDbTrainingPack,
} = require('./trainingSessionCoach');
const {
  buildDocxBuffer,
  buildPptxBuffer,
  buildSlidesHtml,
  buildPdfBuffer,
  buildExportPayloadFromTrainingPack,
  prepareHubExportPayload,
  exportToHubOfficeApi,
} = require('./officeExporter');
const { detectWorkspaceProjectStack } = require('./projectDetector');
const {
  DIAGNOSTIC_SOURCE,
  analyzeSourceCode,
  fetchServerQuickAudit,
  mergeDiagnostics,
} = require('./diagnostics');
const {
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
  invokeHubTeamAction,
  appendLocalTeamChat,
  parseCrosseaChatCommand,
  formatTeamTerminalLine,
  buildChangeOnlyAiDigest,
} = require('./teamCollabClient');
const {
  listApprovalReceipts,
  decideApprovalReceipt,
  formatApprovalQuickPickItem,
} = require('./hitlApproval');
const {
  loadSlashSkills,
  saveSlashSkill,
  expandSkillPrompt,
} = require('./slashSkills');
const { importWorkspaceContextPreferences } = require('./contextImport');
const {
  fetchOrBuildTargetStandards,
  applyBuildStandardsToWorkspace,
} = require('./buildStandards');

const MCP_PROVIDER_ID = 'crossea.ide-on';
const SIDEBAR_VIEW_ID = 'crosseaIdeOn.controlPanel';

function sanitizeSafeFilename(rawName, fallback) {
  const base = path.basename(String(rawName || '').trim()).replace(/[^A-Za-z0-9._-]/g, '-');
  if (!base || base === '.' || base === '..') return fallback;
  return base.slice(0, 120);
}

async function openSafeExternalUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str) return false;
  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  const host = (parsed.hostname || '').toLowerCase();
  const isLocalHttp = parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    return false;
  }
  await vscode.env.openExternal(vscode.Uri.parse(parsed.toString()));
  return true;
}

/**
 * @param {import('vscode').ExtensionContext} context
 */
function activate(context) {
  const extensionVersion = String(context.extension?.packageJSON?.version || '1.6.13');
  const teamProgressChannel = vscode.window.createOutputChannel('Crossea Team Progress');
  context.subscriptions.push(teamProgressChannel);
  let lastPolledTeamSeq = 0;
  let latestOverview = null;
  let detectedProject = null;
  let lastNotifiedBillingState = 'ok';
  let pollTimer = null;
  let activeSidebarView = null;
  let isApplyingCloudProfile = false;
  const savedLocale = context.globalState ? context.globalState.get('crosseaIdeOn.selectedLocale') : undefined;
  let selectedLocale = savedLocale
    ? resolveLocale(savedLocale)
    : detectSystemLocale({
        vscodeLanguage: vscode.env && vscode.env.language ? vscode.env.language : undefined,
      });
  let warnedGitignoreOnce = false;
  let latestLearningProgress = null;
  let activeCommandGenre = 'core';
  let couponFeedback = null;
  let latestTrainingState = null;
  let sessionJournal = null;
  let teamState = createLocalTeamState('prj-platform-v2');
  let presenceDebounceTimer = null;
  let cachedGitUser = '';
  const authStateManager = createAuthStateManager();
  const findingsByUri = new Map();
  let antigravitySyncState = null;
  let inFlightOAuthRefresh = null;

  async function syncAntigravityNow(tokenOverride) {
    const { endpointUrl, alwaysOn } = getConfig();
    const token =
      tokenOverride !== undefined
        ? tokenOverride
        : (await context.secrets.get(SECRET_STORAGE_KEY)) || '';
    const extVersion =
      (context.extension && context.extension.packageJSON && context.extension.packageJSON.version) ||
      '1.6.13';
    antigravitySyncState = syncAntigravityBridge({
      extensionRoot: context.extensionPath || path.resolve(__dirname, '..'),
      endpointUrl,
      token,
      alwaysOn,
      version: extVersion,
      uriScheme: vscode.env && vscode.env.uriScheme ? vscode.env.uriScheme : '',
      appName: vscode.env && vscode.env.appName ? vscode.env.appName : '',
    });
    return antigravitySyncState;
  }

  async function clearOAuthMetadata() {
    await Promise.allSettled([
      context.secrets.delete(OAUTH_REFRESH_TOKEN_SECRET_KEY),
      context.secrets.delete(OAUTH_EXPIRES_AT_SECRET_KEY),
      context.secrets.delete(OAUTH_CLIENT_ID_SECRET_KEY),
    ]);
  }

  async function storeOAuthTokens({
    accessToken = '',
    refreshToken = '',
    expiresIn = 0,
    expiresAtMs = 0,
    clientId = '',
    clearStaleMetadata = false,
  } = {}) {
    const cleanAccess = String(accessToken || '').trim();
    if (cleanAccess) {
      await context.secrets.store(SECRET_STORAGE_KEY, cleanAccess);
    }
    if (cleanAccess && !isOAuthAccessToken(cleanAccess)) {
      await clearOAuthMetadata();
      return;
    }
    if (clearStaleMetadata && !isOAuthRefreshToken(refreshToken)) {
      await clearOAuthMetadata();
    }
    if (isOAuthRefreshToken(refreshToken)) {
      await context.secrets.store(OAUTH_REFRESH_TOKEN_SECRET_KEY, String(refreshToken).trim());
    }
    const rawExpMs = Number(expiresAtMs);
    const rawExpIn = Number(expiresIn);
    const computedExpiresAtMs =
      Number.isFinite(rawExpMs) && rawExpMs > 0
        ? Math.floor(rawExpMs)
        : Number.isFinite(rawExpIn) && rawExpIn > 0
          ? Math.floor(Date.now() + rawExpIn * 1000)
          : 0;
    if (computedExpiresAtMs > 0) {
      await context.secrets.store(OAUTH_EXPIRES_AT_SECRET_KEY, String(computedExpiresAtMs));
    }
    const cleanClientId = String(clientId || '').trim();
    if (cleanClientId) {
      await context.secrets.store(OAUTH_CLIENT_ID_SECRET_KEY, cleanClientId);
    }
  }

  async function getFreshBearerToken({ forceRefresh = false } = {}) {
    const bearerToken = (await context.secrets.get(SECRET_STORAGE_KEY)) || '';
    if (!bearerToken) {
      return { ok: false, bearerToken: '', refreshed: false, error: 'missing_token' };
    }
    if (!isOAuthAccessToken(bearerToken)) {
      return { ok: true, bearerToken, refreshed: false, error: null };
    }
    if (inFlightOAuthRefresh) {
      return inFlightOAuthRefresh;
    }

    const runResolve = async () => {
      const [refreshToken, expiresAtRaw, clientId] = await Promise.all([
        context.secrets.get(OAUTH_REFRESH_TOKEN_SECRET_KEY),
        context.secrets.get(OAUTH_EXPIRES_AT_SECRET_KEY),
        context.secrets.get(OAUTH_CLIENT_ID_SECRET_KEY),
      ]);
      const { hubOrigin } = getConfig();
      const expiresAtMs = expiresAtRaw ? Number(expiresAtRaw) : 0;
      return resolveFreshBearerToken({
        bearerToken,
        refreshToken: refreshToken || '',
        expiresAtMs,
        clientId: clientId || '',
        hubOrigin,
        forceRefresh,
        onRefreshed: async (newTokens) => {
          await storeOAuthTokens({
            accessToken: newTokens.accessToken,
            refreshToken: newTokens.refreshToken,
            expiresIn: newTokens.expiresIn,
            expiresAtMs: newTokens.expiresAtMs,
            clientId: clientId || '',
          });
          await syncAntigravityNow(newTokens.accessToken);
          didChangeEmitter.fire();
        },
      });
    };

    const promise = runResolve();
    inFlightOAuthRefresh = promise;
    try {
      return await promise;
    } finally {
      if (inFlightOAuthRefresh === promise) {
        inFlightOAuthRefresh = null;
      }
    }
  }

  async function executeWithFreshBearerToken(hubCallFn) {
    const initial = await getFreshBearerToken();
    if (!initial.bearerToken) {
      return { hasToken: false, bearerToken: '', result: null };
    }
    let activeToken = initial.bearerToken;
    let result = await hubCallFn(activeToken);
    const isHttp401 =
      result &&
      typeof result === 'object' &&
      result.ok === false &&
      (result.status === 401 || (result.error === 'unauthorized' && result.status !== 403));
    if (isHttp401 && isOAuthAccessToken(activeToken)) {
      const refreshed = await getFreshBearerToken({ forceRefresh: true });
      if (refreshed.ok && refreshed.refreshed && refreshed.bearerToken) {
        activeToken = refreshed.bearerToken;
        result = await hubCallFn(activeToken);
      }
    }
    return { hasToken: true, bearerToken: activeToken, result };
  }

  async function invokeHubTeamActionFresh({ toolName, args }) {
    const { hubOrigin } = getConfig();
    const { hasToken, result } = await executeWithFreshBearerToken((apiKey) =>
      invokeHubTeamAction({ hubOrigin, apiKey, toolName, args })
    );
    if (!hasToken || !result) {
      return { ok: false, error: 'missing_api_key' };
    }
    return result;
  }

  const getConfig = () => {
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    const alwaysOn = Boolean(cfg.get('alwaysOn', true));
    const baseAiEnabled = Boolean(cfg.get('baseAiEnabled', false));
    const preset = normalizePreset(cfg.get('preset', 'balanced'), 'balanced');
    const trainingMode = Boolean(cfg.get('trainingMode', false));
    const trainingLevel = normalizeTrainingLevel(cfg.get('trainingLevel', 'beginner'), 'beginner');
    const trainingFocus = normalizeTrainingFocus(cfg.get('trainingFocus', 'all'), 'all');
    const teamMemberId = String(cfg.get('teamMemberId', '') || '').trim();
    const teamProjectId = String(cfg.get('teamProjectId', '') || '').trim();
    const { endpointUrl, hubOrigin } = resolveTrustedEndpoint(cfg.get('endpointUrl'));
    const rawPoll = Number(cfg.get('pollIntervalSeconds', 300));
    const pollIntervalMs = Math.max(60, Math.min(3600, Number.isFinite(rawPoll) ? rawPoll : 300)) * 1000;
    return {
      alwaysOn,
      baseAiEnabled,
      preset,
      trainingMode,
      trainingLevel,
      trainingFocus,
      teamMemberId,
      teamProjectId,
      endpointUrl,
      hubOrigin,
      pollIntervalMs,
    };
  };

  function runGitReadOnly(cwd, args, timeoutMs = 2000) {
    return new Promise((resolve) => {
      try {
        execFile(
          'git',
          args,
          { cwd: cwd || process.cwd(), timeout: timeoutMs, windowsHide: true, maxBuffer: 256 * 1024 },
          (err, stdout) => {
            if (err) {
              resolve('');
              return;
            }
            resolve(String(stdout || '').trim());
          }
        );
      } catch {
        resolve('');
      }
    });
  }

  function sanitizeGitRemoteUrl(rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean) return undefined;
    if (/^git@[A-Za-z0-9.-]+:[A-Za-z0-9._/-]+(?:\.git)?$/.test(clean)) {
      return clean;
    }
    try {
      const u = new URL(clean);
      if (u.protocol !== 'https:') return undefined;
      // Zero-Secret: strip any embedded username/password/token from remote URL
      u.username = '';
      u.password = '';
      u.search = '';
      u.hash = '';
      const normalized = u.toString().replace(/\/+$/, '');
      return /^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._/-]+$/.test(normalized) ? normalized : undefined;
    } catch {
      return undefined;
    }
  }

  async function getLocalGitContext(cwd) {
    const branch = (await runGitReadOnly(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])) || 'main';
    const statusRaw = await runGitReadOnly(cwd, ['status', '--porcelain']);
    const changedPaths = [];
    if (statusRaw) {
      for (const line of statusRaw.split(/\r?\n/)) {
        if (line.length < 4) continue;
        const rawPath = line.slice(3).trim().split(' -> ').pop();
        if (rawPath) {
          changedPaths.push(normalizeTeamRelativePath(rawPath));
        }
      }
    }
    if (!cachedGitUser) {
      cachedGitUser = await runGitReadOnly(cwd, ['config', '--get', 'user.name']);
    }
    return { branch, changedPaths: Array.from(new Set(changedPaths)).slice(0, 100) };
  }

  function resolveCurrentTeamMemberId() {
    const { teamMemberId } = getConfig();
    let osUser = '';
    try {
      osUser = os.userInfo().username || '';
    } catch {
      osUser = '';
    }
    return resolveDeterministicTeamMemberId({
      configuredMemberId: teamMemberId,
      accountEmail: latestOverview && latestOverview.ok ? latestOverview.account?.email : '',
      userId: latestOverview && latestOverview.ok ? latestOverview.userId : '',
      gitUser: cachedGitUser,
      osUser,
    });
  }

  function formatTeamApiError(res, fallbackPrefix) {
    const detail = res && res.detail ? String(res.detail) : '';
    if (res && res.error === 'unauthorized') {
      return detail || `${fallbackPrefix}: 認証が必要です（401 Unauthorized）。サインインし直してください。`;
    }
    if (res && res.error === 'forbidden') {
      return detail || `${fallbackPrefix}: 権限または mcp:tools スコープが不足しています（403 Forbidden）。`;
    }
    return detail || `${fallbackPrefix} (${(res && res.error) || 'error'})`;
  }

  function postTeamPresenceUpdateToWebview() {
    if (!activeSidebarView || !activeSidebarView.webview) return;
    activeSidebarView.webview
      .postMessage({
        type: 'teamStateUpdate',
        presenceOverlaps: teamState.presenceOverlaps || [],
        presences: Array.isArray(teamState.presences) ? teamState.presences.slice(0, 6) : [],
        presencesCount: Array.isArray(teamState.presences) ? teamState.presences.length : 0,
        pendingConflictsCount: Array.isArray(teamState.pendingConflicts) ? teamState.pendingConflicts.length : 0,
        lastNotice: teamState.lastNotice || '',
      })
      .then(undefined, () => {});
  }

  function getWorkspaceBaseDirUri(fallbackFilePath = '') {
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0) {
      return { baseDirUri: folders[0].uri, projectName: folders[0].name };
    }
    const cleanFallback = String(fallbackFilePath || '').trim();
    const hasAbsoluteFile =
      Boolean(cleanFallback) &&
      path.isAbsolute(cleanFallback) &&
      !cleanFallback.startsWith('Untitled');
    const dir = hasAbsoluteFile ? path.dirname(cleanFallback) : os.tmpdir();
    return { baseDirUri: vscode.Uri.file(dir), projectName: path.basename(dir) || 'Workspace' };
  }

  async function warnIfTrainingDirUntracked(baseDirUri) {
    if (warnedGitignoreOnce || !baseDirUri || !vscode.workspace || !vscode.workspace.fs) return;
    try {
      const giUri = vscode.Uri.joinPath(baseDirUri, '.gitignore');
      const raw = await vscode.workspace.fs.readFile(giUri);
      const text = Buffer.from(raw).toString('utf8');
      if (!text.includes('.crossea-training')) {
        warnedGitignoreOnce = true;
        vscode.window.showInformationMessage(
          selectedLocale === 'ja'
            ? 'Crossea Training: `.crossea-training/` が .gitignore に未登録です。学習ログや教材 HTML の誤コミット防止のため追記をおすすめします。'
            : 'Crossea Training: Consider adding `.crossea-training/` to `.gitignore` to avoid committing local study packs or journals.'
        );
      }
    } catch {
      // No .gitignore present — skip
    }
  }

  async function saveLearningProgressEntry(baseDirUri, msg) {
    try {
      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      await vscode.workspace.fs.createDirectory(outDirUri);
      const progUri = vscode.Uri.joinPath(outDirUri, 'progress.json');
      let data = { updatedAt: '', sessions: [], weakTopics: {} };
      try {
        const raw = await vscode.workspace.fs.readFile(progUri);
        const parsed = JSON.parse(Buffer.from(raw).toString('utf8'));
        if (parsed && typeof parsed === 'object') data = parsed;
      } catch {
        // fresh progress store
      }
      const nowIso = new Date().toISOString();
      const solved = Math.max(0, Number(msg.solvedCount || 0));
      const total = Math.max(1, Number(msg.totalCount || 1));
      const pct = Math.round((solved / total) * 100);
      const entry = {
        slug: String(msg.slug || 'guide').slice(0, 64),
        filename: String(msg.filename || '').slice(0, 120),
        solvedCount: solved,
        totalCount: total,
        accuracyPct: pct,
        missedTopics: Array.isArray(msg.missedTopics) ? msg.missedTopics.slice(0, 10).map(String) : [],
        recordedAt: nowIso,
      };
      const prevSessions = Array.isArray(data.sessions) ? data.sessions.filter((s) => s.slug !== entry.slug) : [];
      data.sessions = [entry, ...prevSessions].slice(0, 50);
      const weak = data.weakTopics && typeof data.weakTopics === 'object' ? { ...data.weakTopics } : {};
      for (const topic of entry.missedTopics) {
        weak[topic] = Number(weak[topic] || 0) + 1;
      }
      data.weakTopics = weak;
      data.updatedAt = nowIso;
      latestLearningProgress = data;
      await vscode.workspace.fs.writeFile(progUri, Buffer.from(`${JSON.stringify(data, null, 2)}\n`, 'utf8'));
      await renderSidebar();
    } catch {
      // Best-effort local progress tracking
    }
  }

  function attachTrainingPanelBridge(panel, baseDirUri, pack) {
    if (!panel || !panel.webview || typeof panel.webview.onDidReceiveMessage !== 'function') return;
    panel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'exportPdf') {
        await vscode.commands.executeCommand('crosseaIdeOn.exportTrainingFormat', 'pdf');
      } else if (msg.type === 'exportMotionJson') {
        await vscode.commands.executeCommand('crosseaIdeOn.exportTrainingFormat', 'motion_json');
      } else if (msg.type === 'copyCommand' && msg.text) {
        await vscode.env.clipboard.writeText(String(msg.text));
        vscode.window.showInformationMessage(
          selectedLocale === 'ja' ? 'コマンドをクリップボードにコピーしました。' : 'Command copied to clipboard.'
        );
      } else if (msg.type === 'quizProgress') {
        await saveLearningProgressEntry(baseDirUri, {
          ...msg,
          slug: msg.slug || pack?.slug,
          filename: msg.filename || pack?.summary?.filename,
        });
      }
    });
  }

  async function loadSessionJournal(baseDirUri, projectName) {
    if (sessionJournal) return sessionJournal;
    const journalUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training', 'session-journal.json');
    try {
      const raw = await vscode.workspace.fs.readFile(journalUri);
      const parsed = JSON.parse(Buffer.from(raw).toString('utf8'));
      if (parsed && typeof parsed === 'object') {
        sessionJournal = parsed;
        return sessionJournal;
      }
    } catch {
      // Fresh session journal
    }
    sessionJournal = createSessionJournal(projectName);
    return sessionJournal;
  }

  async function persistSessionJournal(baseDirUri, journal) {
    sessionJournal = journal;
    try {
      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      await vscode.workspace.fs.createDirectory(outDirUri);
      const journalUri = vscode.Uri.joinPath(outDirUri, 'session-journal.json');
      await vscode.workspace.fs.writeFile(
        journalUri,
        Buffer.from(`${JSON.stringify(journal, null, 2)}\n`, 'utf8')
      );
    } catch {
      // Best-effort local persistence
    }
  }

  async function refreshDetectedProject() {
    if (!vscode.workspace || !vscode.workspace.fs) return null;
    try {
      detectedProject = await detectWorkspaceProjectStack(
        vscode.workspace.workspaceFolders,
        vscode.workspace.fs,
        vscode.Uri
      );
    } catch {
      detectedProject = null;
    }
    return detectedProject;
  }

  async function renderSidebar() {
    if (!activeSidebarView) return;
    const { alwaysOn, preset, trainingMode, trainingLevel, trainingFocus } = getConfig();
    const hasApiKey = Boolean(await context.secrets.get(SECRET_STORAGE_KEY));
    const nonce = crypto.randomBytes(16).toString('hex');
    const sessionTrackedFiles = Array.isArray(sessionJournal?.files) ? sessionJournal.files.length : 0;
    const progressSummary = summarizeLearningProgress(latestLearningProgress, selectedLocale);
    activeSidebarView.webview.html = renderSidebarHtml({
      nonce,
      locale: selectedLocale,
      alwaysOn,
      baseAiEnabled: getConfig().baseAiEnabled,
      preset,
      trainingMode,
      trainingLevel,
      trainingFocus,
      sessionTrackedFiles,
      learningProgressBadge: progressSummary.badgeText,
      detectedProject,
      overview: latestOverview,
      recentActivity: latestOverview && latestOverview.ok ? latestOverview.recentActivity : [],
      hasApiKey,
      antigravitySync: antigravitySyncState,
      activeGenre: activeCommandGenre,
      couponFeedback,
      teamState,
      version: extensionVersion,
    });
  }

  function resolveTeamProjectId() {
    // 1. Explicit room / folder selected by the user in the Team Action panel
    const explicitRoom = String(teamState.teamId || '').trim();
    if (explicitRoom) {
      return explicitRoom.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) || 'prj-platform-v2';
    }
    // 2. Plan A: Explicit unified projectId override for multi-root or multi-window cross-repo collaboration
    const configured = String(getConfig().teamProjectId || '').trim();
    if (configured) {
      return configured.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) || 'prj-platform-v2';
    }
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0 && folders[0].name) {
      return String(folders[0].name).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) || 'prj-platform-v2';
    }
    return teamState.projectId || 'prj-platform-v2';
  }

  async function refreshTeamBoard({ silent = true } = {}) {
    const projectId = resolveTeamProjectId();
    teamState.projectId = projectId;
    const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
    if (!savedKey) {
      await renderSidebar();
      return teamState;
    }
    const res = await invokeHubTeamActionFresh({
      toolName: 'ctm_get_team_board',
      args: { projectId },
    });
    if (res.ok && res.data && typeof res.data === 'object') {
      teamState = {
        ...teamState,
        projectId,
        mode: 'cloud_synced',
        members: Array.isArray(res.data.members) ? res.data.members : teamState.members,
        presences: Array.isArray(res.data.presences) ? res.data.presences : teamState.presences,
        presenceOverlaps: Array.isArray(res.data.presenceOverlaps)
          ? res.data.presenceOverlaps
          : teamState.presenceOverlaps,
        pendingConflicts: Array.isArray(res.data.pendingConflicts)
          ? res.data.pendingConflicts
          : teamState.pendingConflicts,
        linkedProjects: Array.isArray(res.data.linkedProjects)
          ? res.data.linkedProjects
          : teamState.linkedProjects || [],
        recentChat: Array.isArray(res.data.recentChat) ? res.data.recentChat : teamState.recentChat,
      };
    } else if (!silent) {
      teamState.lastNotice = `Team sync fallback (${res.error || 'offline'})`;
    }
    const roomsRes = await invokeHubTeamActionFresh({
      toolName: 'ctm_manage_team_room',
      args: { operation: 'list_rooms' },
    });
    if (roomsRes.ok && roomsRes.data && Array.isArray(roomsRes.data.rooms)) {
      const rooms = roomsRes.data.rooms;
      const activeRoom =
        rooms.find((r) => r.teamId === teamState.teamId) ||
        rooms.find((r) => r.teamId === projectId) ||
        rooms[0] ||
        null;
      teamState = {
        ...teamState,
        rooms,
        teamId: activeRoom ? activeRoom.teamId : teamState.teamId,
        joinUrl: activeRoom ? activeRoom.joinUrl || teamState.joinUrl : teamState.joinUrl,
        approvedMembers: activeRoom && Array.isArray(activeRoom.approvedMembers) ? activeRoom.approvedMembers : teamState.approvedMembers,
        pendingRequests: activeRoom && Array.isArray(activeRoom.pendingRequests) ? activeRoom.pendingRequests : teamState.pendingRequests,
      };
    }
    await renderSidebar();
    return teamState;
  }

  async function publishActiveEditorPresence(editor, { fromAutoTabSwitch = false } = {}) {
    if (!editor || !editor.document || !editor.document.fileName) return;
    // C-5: Ignore non-file URI schemes (output:, git:, untitled:, vscode-userdata:, etc.)
    if (editor.document.uri && editor.document.uri.scheme !== 'file') return;
    // C-5: Respect alwaysOn setting for automatic tab-switch presence heartbeats
    if (fromAutoTabSwitch && !getConfig().alwaysOn) return;

    const projectId = resolveTeamProjectId();
    const folders = vscode.workspace.workspaceFolders || [];
    const resolvedMulti = !editor.document.isUntitled
      ? resolveMultiRootTeamPath(editor.document.fileName, folders)
      : {
          relativePath: normalizeTeamRelativePath(path.basename(editor.document.fileName || 'untitled.txt')),
          folderName: '',
          folderFsPath: getWorkspaceBaseDirUri(editor.document.fileName).baseDirUri.fsPath,
        };
    const rel = resolvedMulti.relativePath;
    const startLine = (editor.selection?.start?.line ?? 0) + 1;
    const endLine = (editor.selection?.end?.line ?? 0) + 1;
    teamState.activeFile = rel;

    const gitCtx = await getLocalGitContext(
      resolvedMulti.folderFsPath || getWorkspaceBaseDirUri(editor.document.fileName).baseDirUri.fsPath
    );
    const selfMemberId = resolveCurrentTeamMemberId();

    const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
    if (!savedKey) {
      const localOverlaps = detectPresenceConflicts(teamState.presences, selfMemberId, rel);
      teamState.presenceOverlaps = localOverlaps.map((o) => ({
        filePathA: rel,
        memberA: 'You',
        filePathB: o.filePath,
        memberB: o.displayName || o.memberId,
      }));
      postTeamPresenceUpdateToWebview();
      return;
    }

    const res = await invokeHubTeamActionFresh({
      toolName: 'ctm_update_presence',
      args: {
        projectId,
        memberId: selfMemberId,
        filePath: rel,
        startLine,
        endLine,
        branch: gitCtx.branch,
        activity: 'editing',
      },
    });
    if (res.ok && res.data) {
      if (res.data.hasConflictWarning) {
        const others = Array.isArray(res.data.overlappingPresences) ? res.data.overlappingPresences : [];
        const owners = Array.isArray(res.data.conflictingOwners) ? res.data.conflictingOwners : [];
        teamState.presenceOverlaps = [
          ...others.map((o) => ({
            filePathA: rel,
            memberA: 'You',
            filePathB: o.filePath,
            memberB: o.displayName || o.memberId,
          })),
          ...owners.map((ow) => ({
            filePathA: rel,
            memberA: 'You',
            filePathB: Array.isArray(ow.ownedPaths) ? ow.ownedPaths[0] || rel : rel,
            memberB: ow.assigneeMemberId || 'owner',
          })),
        ];
        vscode.window.showWarningMessage(
          `Crossea Team: 同時編集警告 — ${rel} は他メンバーが編集中または所有中です。`
        );
      } else {
        teamState.presenceOverlaps = [];
      }
    }
    // M-5: Incremental postMessage update so presence heartbeats never wipe #team-chat-input draft!
    postTeamPresenceUpdateToWebview();
  }

  async function syncProfileToCloud(patch) {
    const { hubOrigin } = getConfig();
    await executeWithFreshBearerToken((apiKey) =>
      updateCloudProfile({ hubOrigin, apiKey, patch })
    ).catch(() => {});
  }

  async function applyPresetSelection(nextPreset) {
    const validPreset = normalizePreset(nextPreset, null);
    if (!validPreset) return;
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    isApplyingCloudProfile = true;
    try {
      await cfg.update('preset', validPreset, vscode.ConfigurationTarget.Global);
    } finally {
      isApplyingCloudProfile = false;
    }
    didChangeEmitter.fire();
    applyStatusBar();
    await renderSidebar();
    await syncProfileToCloud({ preset: validPreset });
  }

  async function applyTrainingLevelSelection(nextLevel) {
    const validLevel = normalizeTrainingLevel(nextLevel, null);
    if (!validLevel) return;
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    isApplyingCloudProfile = true;
    try {
      await cfg.update('trainingLevel', validLevel, vscode.ConfigurationTarget.Global);
    } finally {
      isApplyingCloudProfile = false;
    }
    await renderSidebar();
    await syncProfileToCloud({ trainingLevel: validLevel });
  }

  async function applyTrainingFocusSelection(nextFocus) {
    const validFocus = normalizeTrainingFocus(nextFocus, null);
    if (!validFocus) return;
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    isApplyingCloudProfile = true;
    try {
      await cfg.update('trainingFocus', validFocus, vscode.ConfigurationTarget.Global);
    } finally {
      isApplyingCloudProfile = false;
    }
    await renderSidebar();
    await syncProfileToCloud({ trainingFocus: validFocus });
  }

  async function executeQuickActionPrompt(prompt) {
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) return;
    const { dict: t } = getMessages(selectedLocale);
    if (vscode.env && vscode.env.clipboard && typeof vscode.env.clipboard.writeText === 'function') {
      await vscode.env.clipboard.writeText(cleanPrompt);
    }
    try {
      await vscode.commands.executeCommand('workbench.action.chat.open', { query: cleanPrompt });
    } catch {
      try {
        await vscode.commands.executeCommand('workbench.action.chat.open');
      } catch {
        // Gracefully ignore when host IDE does not expose workbench.action.chat.open
      }
    }
    vscode.window.showInformationMessage(`${t.quickActionCopiedToast}${cleanPrompt}`);
  }

  async function copyAnnotatedCustomCommand(commandId) {
    const cmd = findCustomCommand(commandId);
    if (!cmd) return;
    const formatted = formatAnnotatedCommand(cmd, selectedLocale);
    if (!formatted) return;
    const { dict: t } = getMessages(selectedLocale);
    if (vscode.env && vscode.env.clipboard && typeof vscode.env.clipboard.writeText === 'function') {
      await vscode.env.clipboard.writeText(formatted);
    }
    try {
      await vscode.commands.executeCommand('workbench.action.chat.open', { query: formatted });
    } catch {
      try {
        await vscode.commands.executeCommand('workbench.action.chat.open');
      } catch {
        // Gracefully ignore when host IDE does not expose workbench.action.chat.open
      }
    }
    vscode.window.showInformationMessage(`${t.commandCopiedToast}${cmd.slash}`);
  }

  async function handleRedeemCoupon(rawCode) {
    const { dict: t } = getMessages(selectedLocale);
    const { hubOrigin } = getConfig();
    const { hasToken, result: res } = await executeWithFreshBearerToken((apiKey) =>
      redeemCoupon({ hubOrigin, apiKey, code: rawCode })
    );
    if (!hasToken || !res) {
      couponFeedback = { ok: false, message: t.couponNeedKeyError };
      await renderSidebar();
      vscode.window.showWarningMessage(t.couponNeedKeyError);
      return { ok: false, error: 'missing_api_key' };
    }
    if (!res.ok) {
      const detail =
        res.error === 'invalid_coupon_code'
          ? t.couponInvalidCodeError
          : res.message || `${t.couponErrorPrefix} (${res.error || 'error'})`;
      couponFeedback = { ok: false, message: detail };
      await renderSidebar();
      vscode.window.showErrorMessage(detail);
      return res;
    }

    const perks = [];
    if (res.bonusCredits > 0) perks.push(`+${res.bonusCredits} cr`);
    if (res.percentOff > 0) perks.push(`${res.percentOff}% OFF`);
    const summary =
      res.message ||
      `${t.couponSuccessPrefix}: ${res.code}${perks.length > 0 ? ` (${perks.join(', ')})` : ''}`;
    couponFeedback = { ok: true, message: summary };
    await refreshBalance({ notifyOnLow: false });
    vscode.window.showInformationMessage(summary);
    return res;
  }

  // 1. Register Remote MCP Server Definition Provider (VS Code 1.99+ / Copilot MCP auto-discovery)
  const didChangeEmitter = new vscode.EventEmitter();
  context.subscriptions.push(didChangeEmitter);

  if (vscode.lm && typeof vscode.lm.registerMcpServerDefinitionProvider === 'function') {
    const providerReg = vscode.lm.registerMcpServerDefinitionProvider(MCP_PROVIDER_ID, {
      onDidChangeMcpServerDefinitions: didChangeEmitter.event,
      provideMcpServerDefinitions: async () => {
        // Keep the lightweight Crossea IDE-ON gateway registered even when alwaysOn is OFF
        // so on-demand /crossea, /crossea-training, /crossea-ideation-coach & /crossea-session-report
        // remain callable from AI chat while Hub trims tools/list to ALWAYS_ON_META_TOOLS in standby mode.
        const { endpointUrl } = getConfig();
        const { bearerToken: savedKey } = await getFreshBearerToken();
        const headers = savedKey ? { Authorization: `Bearer ${savedKey}` } : undefined;
        if (typeof vscode.McpHttpServerDefinition === 'function') {
          return [
            new vscode.McpHttpServerDefinition(
              'Crossea IDE-ON',
              vscode.Uri.parse(endpointUrl),
              headers,
              extensionVersion
            ),
          ];
        }
        return [
          {
            label: 'Crossea IDE-ON',
            type: 'http',
            uri: vscode.Uri.parse(endpointUrl),
            url: endpointUrl,
            headers,
            version: extensionVersion,
          },
        ];
      },
      resolveMcpServerDefinition: async (server) => server,
    });
    context.subscriptions.push(providerReg);
  }

  // 1b. Left Activity Bar WebviewView Provider
  if (vscode.window && typeof vscode.window.registerWebviewViewProvider === 'function') {
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider(SIDEBAR_VIEW_ID, {
        resolveWebviewView(webviewView) {
          activeSidebarView = webviewView;
          webviewView.webview.options = { enableScripts: true };
          webviewView.onDidDispose(() => {
            if (activeSidebarView === webviewView) activeSidebarView = null;
          });
          webviewView.webview.onDidReceiveMessage(async (msg) => {
            if (!msg || typeof msg !== 'object') return;
            const { hubOrigin } = getConfig();
            const urls = buildPortalUrls(hubOrigin);
            switch (msg.type) {
              case 'toggleAlwaysOn':
                await vscode.commands.executeCommand('crosseaIdeOn.toggleAlwaysOn');
                break;
              case 'toggleBaseAi':
                await vscode.commands.executeCommand('crosseaIdeOn.toggleBaseAi');
                break;
              case 'openSharedBillingAdmin':
                await vscode.commands.executeCommand('crosseaIdeOn.openSharedBillingAdmin');
                break;
              case 'toggleTrainingMode':
                await vscode.commands.executeCommand('crosseaIdeOn.toggleTrainingMode');
                break;
              case 'setTrainingLevel':
                await vscode.commands.executeCommand('crosseaIdeOn.setTrainingLevel', msg.level);
                break;
              case 'setTrainingFocus':
                await vscode.commands.executeCommand('crosseaIdeOn.setTrainingFocus', msg.focus);
                break;
              case 'generateTrainingPack':
                await vscode.commands.executeCommand('crosseaIdeOn.generateTrainingPack');
                break;
              case 'generateDbTrainingPack':
                await vscode.commands.executeCommand('crosseaIdeOn.generateDbTrainingPack');
                break;
              case 'generateDiffTrainingPack':
                await vscode.commands.executeCommand('crosseaIdeOn.generateDiffTrainingPack');
                break;
              case 'generateOnboardingGuide':
                await vscode.commands.executeCommand('crosseaIdeOn.generateOnboardingGuide');
                break;
              case 'generateTrainingNarration':
                await vscode.commands.executeCommand('crosseaIdeOn.generateTrainingNarration');
                break;
              case 'runIdeationCoach':
                await vscode.commands.executeCommand('crosseaIdeOn.runIdeationCoach');
                break;
              case 'compileSessionReport':
                await vscode.commands.executeCommand('crosseaIdeOn.compileSessionReport');
                break;
              case 'exportTrainingFormat':
                await vscode.commands.executeCommand('crosseaIdeOn.exportTrainingFormat', msg.format);
                break;
              case 'switchPreset':
                await vscode.commands.executeCommand('crosseaIdeOn.switchPreset', msg.preset);
                break;
              case 'applyRecommendedPreset':
                await vscode.commands.executeCommand('crosseaIdeOn.applyRecommendedPreset');
                break;
              case 'runQuickAction':
                await vscode.commands.executeCommand('crosseaIdeOn.runQuickAction', msg.actionId);
                break;
              case 'auditActiveFile':
                await vscode.commands.executeCommand('crosseaIdeOn.auditActiveFile');
                break;
              case 'signInBrowser':
                await vscode.commands.executeCommand('crosseaIdeOn.signInBrowser');
                break;
              case 'refreshBalance':
                await vscode.commands.executeCommand('crosseaIdeOn.refreshBalance');
                break;
              case 'openTopUp':
                await vscode.env.openExternal(vscode.Uri.parse(urls.topUpUrl));
                break;
              case 'openPricing':
                await vscode.commands.executeCommand('crosseaIdeOn.openPricing');
                break;
              case 'openCommands':
                await vscode.commands.executeCommand('crosseaIdeOn.openCommands');
                break;
              case 'openSetupHub':
                await vscode.commands.executeCommand('crosseaIdeOn.openSetupHub');
                break;
              case 'configureWorkspaceMcp':
                await vscode.commands.executeCommand('crosseaIdeOn.configureWorkspaceMcp');
                break;
              case 'setApiKey':
                await vscode.commands.executeCommand('crosseaIdeOn.setApiKey');
                break;
              case 'clearApiKey':
                await vscode.commands.executeCommand('crosseaIdeOn.clearApiKey');
                break;
              case 'setLocale':
                selectedLocale = resolveLocale(msg.locale);
                if (context.globalState) {
                  await context.globalState.update('crosseaIdeOn.selectedLocale', selectedLocale);
                }
                applyStatusBar();
                break;
              case 'redeemCoupon':
                await handleRedeemCoupon(msg.code);
                break;
              case 'copyCustomCommand':
                await copyAnnotatedCustomCommand(msg.commandId);
                break;
              case 'selectCommandGenre': {
                const candidateGenre = String(msg.genre || '').trim().toLowerCase();
                if (COMMAND_GENRE_IDS.has(candidateGenre)) {
                  activeCommandGenre = candidateGenre;
                  await renderSidebar();
                }
                break;
              }
              case 'openCommandPalette':
                await vscode.commands.executeCommand('crosseaIdeOn.openCommandPalette');
                break;
              case 'teamRefreshBoard':
                await refreshTeamBoard({ silent: false });
                break;
              case 'teamSendChat':
                await vscode.commands.executeCommand('crosseaIdeOn.teamSendChat', msg.text);
                break;
              case 'teamShareSelection':
                await vscode.commands.executeCommand('crosseaIdeOn.teamShareSelection');
                break;
              case 'teamSyncDrive':
                await vscode.commands.executeCommand('crosseaIdeOn.teamSyncDrive');
                break;
              case 'teamResolveConflicts':
                await vscode.commands.executeCommand('crosseaIdeOn.teamResolveConflicts');
                break;
              case 'teamOnboardEnv':
                await vscode.commands.executeCommand('crosseaIdeOn.teamOnboardEnv');
                break;
              case 'teamOverlapRadar':
                await vscode.commands.executeCommand('crosseaIdeOn.teamOverlapRadar');
                break;
              case 'teamGenerateHandoff':
                await vscode.commands.executeCommand('crosseaIdeOn.teamGenerateHandoff');
                break;
              case 'teamRequestSosHelp':
                await vscode.commands.executeCommand('crosseaIdeOn.teamRequestSosHelp');
                break;
              case 'teamLinkProjects':
                await vscode.commands.executeCommand('crosseaIdeOn.teamLinkProjects');
                break;
              case 'teamShowTerminal':
                await vscode.commands.executeCommand('crosseaIdeOn.teamShowTerminal');
                break;
              case 'teamSelectFolder': {
                const picked = await vscode.window.showOpenDialog({
                  canSelectFiles: false,
                  canSelectFolders: true,
                  canSelectMany: false,
                  openLabel: 'チームプロジェクトフォルダを選択',
                });
                if (picked && picked[0]) {
                  const folderPath = picked[0].fsPath;
                  const folderName = path.basename(folderPath);
                  teamState = {
                    ...teamState,
                    selectedFolderPath: folderPath,
                    projectId: folderName,
                    teamId: folderName,
                    lastNotice: `選択フォルダ: ${folderPath}`,
                  };
                  teamProgressChannel.appendLine(
                    formatTeamTerminalLine({
                      kind: 'folder_selected',
                      actorDisplayName: resolveCurrentTeamMemberId(),
                      summary: `作業フォルダを選択: ${folderName}`,
                      filePath: folderPath,
                    })
                  );
                  await renderSidebar();
                }
                break;
              }
              case 'teamSwitchRoom': {
                const nextTid = String(msg.teamId || '').trim();
                if (nextTid) {
                  teamState = { ...teamState, teamId: nextTid, projectId: nextTid, lastNotice: `チーム切替: ${nextTid}` };
                  const apiKey = await context.secrets.get(SECRET_STORAGE_KEY);
                  if (apiKey) {
                    const roomRes = await invokeHubTeamActionFresh({
                      toolName: 'ctm_manage_team_room',
                      args: { operation: 'get_room', teamId: nextTid },
                    });
                    if (roomRes.ok && roomRes.data?.room) {
                      const r = roomRes.data.room;
                      teamState = {
                        ...teamState,
                        teamId: r.teamId,
                        projectId: r.teamId,
                        joinUrl: r.joinUrl || teamState.joinUrl,
                        approvedMembers: Array.isArray(r.approvedMembers) ? r.approvedMembers : [],
                        pendingRequests: Array.isArray(r.pendingRequests) ? r.pendingRequests : [],
                      };
                    }
                  }
                  teamProgressChannel.appendLine(
                    formatTeamTerminalLine({
                      kind: 'room_switched',
                      actorDisplayName: resolveCurrentTeamMemberId(),
                      summary: `プロジェクト切替 -> ${nextTid}`,
                    })
                  );
                  await refreshTeamBoard({ silent: true });
                }
                break;
              }
              case 'teamCreateRoom': {
                const apiKey = await context.secrets.get(SECRET_STORAGE_KEY);
                const { hubOrigin } = getConfig();
                const memberId = resolveCurrentTeamMemberId();
                const folderName =
                  (teamState.selectedFolderPath ? path.basename(teamState.selectedFolderPath) : '') ||
                  (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0]?.name) ||
                  teamState.projectId ||
                  'crossea-project';
                const driveMode = msg.driveWorkspaceMode === 'my_drive' ? 'my_drive' : 'shared_drive';
                const syncStrategy = msg.syncStrategy === 'drive_only' ? 'drive_only' : 'git_plus_drive';
                const targetCwd =
                  teamState.selectedFolderPath ||
                  (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0]?.uri?.fsPath) ||
                  '';
                let detectedGitRepoUrl = sanitizeGitRemoteUrl(msg.gitRepoUrl);
                let detectedGitBranch = String(msg.gitDefaultBranch || '').trim() || 'main';
                if (syncStrategy === 'git_plus_drive' && targetCwd) {
                  if (!detectedGitRepoUrl) {
                    const rawOrigin = await runGitReadOnly(targetCwd, ['config', '--get', 'remote.origin.url']);
                    detectedGitRepoUrl = sanitizeGitRemoteUrl(rawOrigin);
                  }
                  if (!msg.gitDefaultBranch) {
                    const gitCtx = await getLocalGitContext(targetCwd);
                    if (gitCtx && gitCtx.branch && gitCtx.branch !== 'HEAD') {
                      detectedGitBranch = gitCtx.branch;
                    }
                  }
                }
                teamState = { ...teamState, driveWorkspaceMode: driveMode };
                const payload = {
                  operation: 'create',
                  teamId: String(msg.teamId || '').trim() || undefined,
                  projectName: folderName,
                  syncStrategy,
                  gitRepoUrl: detectedGitRepoUrl,
                  gitDefaultBranch: detectedGitBranch,
                  driveWorkspaceMode: driveMode,
                  parentLocalFolder: teamState.selectedFolderPath || folderName,
                  actorMemberId: memberId,
                  actorDisplayName: memberId,
                };
                if (apiKey) {
                  const res = await invokeHubTeamActionFresh({
                    toolName: 'ctm_manage_team_room',
                    args: payload,
                  });
                  if (res.ok && res.data?.room) {
                    const r = res.data.room;
                    const existingRooms = Array.isArray(teamState.rooms) ? teamState.rooms.filter((x) => x.teamId !== r.teamId) : [];
                    const gitSummary =
                      r.syncStrategy === 'drive_only'
                        ? 'Drive単独'
                        : r.gitRepoUrl
                          ? `Git併用 (${r.gitDefaultBranch || 'main'})`
                          : 'Git併用（未連携・後でHITL作成/紐付け可）';
                    teamState = {
                      ...teamState,
                      teamId: r.teamId,
                      projectId: r.teamId,
                      joinUrl: r.joinUrl,
                      approvedMembers: r.approvedMembers || [],
                      pendingRequests: r.pendingRequests || [],
                      rooms: [r, ...existingRooms],
                      lastNotice: `ルーム開設完了: ${r.teamId}（招待URL発行済み・${gitSummary}）`,
                    };
                    teamProgressChannel.appendLine(formatTeamTerminalLine(res.data.event || { kind: 'room_created', actorDisplayName: memberId, summary: `ルーム ${r.teamId} を開設しました` }));
                    teamProgressChannel.show(true);
                    await renderSidebar();
                  } else {
                    vscode.window.showWarningMessage(formatTeamApiError(res, 'チームルーム開設'));
                  }
                } else {
                  const localId = String(msg.teamId || '').trim() || `tm_${crypto.randomBytes(4).toString('hex')}`;
                  const joinUrl = `${hubOrigin}/ide-on?teamJoin=${encodeURIComponent(localId)}`;
                  teamState = { ...teamState, teamId: localId, projectId: localId, joinUrl, lastNotice: `ローカルルーム作成: ${localId}` };
                  teamProgressChannel.appendLine(formatTeamTerminalLine({ kind: 'room_created', actorDisplayName: memberId, summary: `ローカルルーム ${localId} を作成` }));
                  await renderSidebar();
                }
                break;
              }
              case 'teamCopyJoinUrl': {
                const url = String(msg.joinUrl || teamState.joinUrl || '').trim();
                if (!url) {
                  vscode.window.showInformationMessage('先に「ルーム開設・Drive転送」を実行すると参加リンク URL が発行されます。');
                } else {
                  await vscode.env.clipboard.writeText(url);
                  vscode.window.showInformationMessage(`参加リンク URL をコピーしました: ${url}`);
                }
                break;
              }
              case 'teamApproveJoin':
              case 'teamRejectJoin': {
                const apiKey = await context.secrets.get(SECRET_STORAGE_KEY);
                const memberId = resolveCurrentTeamMemberId();
                const op = msg.type === 'teamApproveJoin' ? 'approve_join' : 'reject_join';
                if (apiKey && teamState.teamId && msg.requestId) {
                  const res = await invokeHubTeamActionFresh({
                    toolName: 'ctm_manage_team_room',
                    args: { operation: op, teamId: teamState.teamId, requestId: String(msg.requestId), actorMemberId: memberId },
                  });
                  if (res.ok && res.data?.room) {
                    teamState = {
                      ...teamState,
                      approvedMembers: res.data.room.approvedMembers || [],
                      pendingRequests: res.data.room.pendingRequests || [],
                      lastNotice: op === 'approve_join' ? '参加申請を承認しました（Drive 編集権限付与）' : '参加申請を却下しました',
                    };
                    teamProgressChannel.appendLine(formatTeamTerminalLine({ kind: op, actorDisplayName: memberId, summary: teamState.lastNotice }));
                    await renderSidebar();
                  } else {
                    vscode.window.showWarningMessage(formatTeamApiError(res, '参加申請処理'));
                  }
                } else {
                  vscode.window.showInformationMessage('先にチームルームを開設・選択してください。');
                }
                break;
              }
              case 'teamBootstrapTriage': {
                const apiKey = await context.secrets.get(SECRET_STORAGE_KEY);
                const { hubOrigin } = getConfig();
                const folders = vscode.workspace.workspaceFolders || [];
                const localFiles = collectMultiRootDriveManifestFiles(folders).map((f) => ({
                  relativePath: f.relativePath,
                  sha256: f.sha256,
                }));
                teamProgressChannel.appendLine(
                  formatTeamTerminalLine({
                    kind: 'bootstrap_triage',
                    actorDisplayName: resolveCurrentTeamMemberId(),
                    summary: `初期構築・4者最新版整理を実行（ローカル ${localFiles.length} ファイル）`,
                  })
                );
                teamProgressChannel.show(true);
                if (!apiKey || !teamState.teamId) {
                  vscode.window.showInformationMessage('先に「ルーム開設・Drive転送」を実行するとクラウド 4 者最新版判定が利用できます。');
                  break;
                }
                const res = await invokeHubTeamActionFresh({
                  toolName: 'ctm_bootstrap_triage',
                  args: { operation: 'analyze', teamId: teamState.teamId, localFiles },
                });
                if (res.ok && res.data) {
                  const c = res.data.counts || {};
                  const summary = `初期構築判定: synced=${c.synced || 0}, local最新=${c.local_newer || 0}, 本番FTP更新=${c.ftp_newer_prod_edit || 0}, 競合=${c.conflict_3way_merge || 0}`;
                  teamProgressChannel.appendLine(formatTeamTerminalLine({ kind: 'bootstrap_result', actorDisplayName: 'Crossea', summary }));
                  vscode.window.showInformationMessage(summary);
                } else {
                  vscode.window.showWarningMessage(formatTeamApiError(res, '4者最新版整理'));
                }
                break;
              }
              case 'teamStartWork':
              case 'teamPauseSession':
              case 'teamCompleteSession':
              case 'teamArchiveRoom':
              case 'teamLaunchMeet':
              case 'teamScheduleCalendar': {
                const opMap = {
                  teamStartWork: 'start_work',
                  teamPauseSession: 'pause',
                  teamCompleteSession: 'complete',
                  teamArchiveRoom: 'archive',
                  teamLaunchMeet: 'launch_meet',
                  teamScheduleCalendar: 'schedule_calendar',
                };
                const op = opMap[msg.type];
                const apiKey = await context.secrets.get(SECRET_STORAGE_KEY);
                const { hubOrigin } = getConfig();
                const memberId = resolveCurrentTeamMemberId();
                const activeFile = vscode.window.activeTextEditor?.document?.fileName || '';
                if (op === 'launch_meet' && (!apiKey || !teamState.teamId)) {
                  await vscode.env.openExternal(vscode.Uri.parse('https://meet.google.com/new'));
                  break;
                }
                if (op === 'schedule_calendar' && (!apiKey || !teamState.teamId)) {
                  await vscode.env.openExternal(
                    vscode.Uri.parse('https://calendar.google.com/calendar/render?action=TEMPLATE&text=Crossea+Team+Sync')
                  );
                  break;
                }
                if (!apiKey || !teamState.teamId) {
                  vscode.window.showInformationMessage('先に「ルーム開設・Drive転送」を実行してください。');
                  break;
                }
                if (apiKey && teamState.teamId) {
                  const res = await invokeHubTeamActionFresh({
                    toolName: 'ctm_session_lifecycle',
                    args: {
                      operation: op,
                      teamId: teamState.teamId,
                      actorMemberId: memberId,
                      actorDisplayName: memberId,
                      filePath: activeFile ? path.basename(activeFile) : undefined,
                    },
                  });
                  if (res.ok && res.data) {
                    if (res.data.event) {
                      teamProgressChannel.appendLine(formatTeamTerminalLine(res.data.event));
                      const digest = buildChangeOnlyAiDigest([res.data.event], lastPolledTeamSeq);
                      if (digest.hasChanges) {
                        lastPolledTeamSeq = digest.latestSeq;
                        vscode.window.showInformationMessage(`Crossea Team: ${res.data.event.summary}`);
                      }
                    }
                    if (op === 'launch_meet' && res.data.googleMeetUrl) {
                      await openSafeExternalUrl(res.data.googleMeetUrl);
                    }
                    if (op === 'schedule_calendar' && res.data.googleCalendarUrl) {
                      await openSafeExternalUrl(res.data.googleCalendarUrl);
                    }
                    teamProgressChannel.show(true);
                  } else {
                    vscode.window.showWarningMessage(formatTeamApiError(res, `Team ${op}`));
                  }
                } else {
                  teamProgressChannel.appendLine(formatTeamTerminalLine({ kind: op, actorDisplayName: memberId, summary: `ローカル実行: ${op}` }));
                  teamProgressChannel.show(true);
                }
                break;
              }
              case 'teamOpenCodeRef': {
                const folders = vscode.workspace.workspaceFolders || [];
                const resolvedRef = resolveCodeRefToWorkspaceFolder(msg.filePath || '', folders);
                if (resolvedRef.matched && resolvedRef.resolvedFullPath) {
                  try {
                    const targetUri = vscode.Uri.file(resolvedRef.resolvedFullPath);
                    const doc = await vscode.workspace.openTextDocument(targetUri);
                    const editor = await vscode.window.showTextDocument(doc);
                    const sLine = Math.max(0, Math.min((doc.lineCount || 1) - 1, Number(msg.startLine || 1) - 1));
                    const eLine = Math.max(sLine, Math.min((doc.lineCount || 1) - 1, Number(msg.endLine || sLine + 1) - 1));
                    const range = new vscode.Range(sLine, 0, eLine, 0);
                    editor.selection = new vscode.Selection(range.start, range.end);
                    editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
                  } catch {
                    vscode.window.showWarningMessage(
                      `Crossea Team: ファイルを開けませんでした (${resolvedRef.relativeInsideFolder})。`
                    );
                  }
                }
                break;
              }
              default:
                break;
            }
          });
          refreshDetectedProject()
            .then(() => refreshTeamBoard({ silent: true }))
            .catch(() => renderSidebar().catch(() => {}));
        },
      })
    );
  }

  // 1c. 1-Click Browser Sign-In URI Handler (<scheme>://crossea.crossea-ide-on/auth?code=idec_...&state=...)
  if (vscode.window && typeof vscode.window.registerUriHandler === 'function') {
    context.subscriptions.push(
      vscode.window.registerUriHandler({
        async handleUri(uri) {
          const { dict: t } = getMessages(selectedLocale);
          const parsed = parseAuthCallbackUri(
            { path: uri?.path, query: uri?.query },
            authStateManager
          );
          if (!parsed.ok) {
            vscode.window.showErrorMessage(t.signInInvalidToast);
            return;
          }
          let tokenToStore = parsed.apiKey || '';
          let oauthMeta = {
            refreshToken: parsed.refreshToken || '',
            expiresIn: parsed.expiresIn || 0,
            expiresAtMs: parsed.expiresAtMs || 0,
            clientId: parsed.clientId || '',
          };
          if (!tokenToStore && parsed.code) {
            const { hubOrigin } = getConfig();
            const exchanged = await exchangeAuthCode({
              hubOrigin,
              code: parsed.code,
              state: parsed.state,
            });
            if (!exchanged.ok || !exchanged.apiKey) {
              vscode.window.showErrorMessage(t.signInInvalidToast);
              return;
            }
            tokenToStore = exchanged.apiKey;
            oauthMeta = {
              refreshToken: exchanged.refreshToken || '',
              expiresIn: exchanged.expiresIn || 0,
              expiresAtMs: exchanged.expiresAtMs || 0,
              clientId: exchanged.clientId || '',
            };
          }
          await storeOAuthTokens({
            accessToken: tokenToStore,
            refreshToken: oauthMeta.refreshToken,
            expiresIn: oauthMeta.expiresIn,
            expiresAtMs: oauthMeta.expiresAtMs,
            clientId: oauthMeta.clientId,
            clearStaleMetadata: true,
          });
          const agSync = await syncAntigravityNow(tokenToStore);
          didChangeEmitter.fire();
          await refreshBalance({ notifyOnLow: false });
          await refreshTeamBoard({ silent: true });
          if (agSync && agSync.synced && agSync.tokenAttached) {
            vscode.window.showInformationMessage(
              selectedLocale === 'ja'
                ? 'Crossea IDE-ON にサインインし、Antigravity へ自動接続しました（再起動不要ですぐ使えます）。'
                : 'Signed in to Crossea IDE-ON and auto-connected to Antigravity (ready immediately, no restart needed).'
            );
          } else {
            vscode.window.showInformationMessage(t.signInSuccessToast);
          }
        },
      })
    );
  }

  // 1d. Editor Diagnostics (Problems Panel / Squiggles) + Lightbulb Quick Fixes
  const diagnosticCollection = vscode.languages.createDiagnosticCollection('crossea-ide-on');
  context.subscriptions.push(diagnosticCollection);

  function toVscodeDiagnostics(doc, findings) {
    const lineCount = Math.max(1, doc.lineCount || 1);
    return findings.map((f) => {
      const safeLine = Math.max(0, Math.min(lineCount - 1, Number(f.line) || 0));
      const lineLen = doc.lineAt(safeLine).text.length;
      const startCol = Math.max(0, Math.min(lineLen, Number(f.startCol) || 0));
      const endCol = Math.max(startCol, Math.min(lineLen, Number(f.endCol) || lineLen));
      const range = new vscode.Range(safeLine, startCol, safeLine, endCol);
      const sev =
        f.severity === 'error'
          ? vscode.DiagnosticSeverity.Error
          : f.severity === 'info'
            ? vscode.DiagnosticSeverity.Information
            : vscode.DiagnosticSeverity.Warning;
      const diag = new vscode.Diagnostic(range, f.message, sev);
      diag.code = f.code;
      diag.source = DIAGNOSTIC_SOURCE;
      return diag;
    });
  }

  async function auditDocument(doc, { includeServer = false, showToast = false } = {}) {
    if (!doc || !doc.uri) return [];
    const text = doc.getText();
    const offlineFindings = analyzeSourceCode(doc.fileName, text);
    findingsByUri.set(doc.uri.toString(), offlineFindings);
    diagnosticCollection.set(doc.uri, toVscodeDiagnostics(doc, offlineFindings));

    let finalFindings = offlineFindings;
    if (includeServer) {
      const { bearerToken: savedKey } = await getFreshBearerToken();
      if (savedKey) {
        const { hubOrigin } = getConfig();
        const serverFindings = await fetchServerQuickAudit({
          hubOrigin,
          apiKey: savedKey,
          filename: doc.fileName,
          text,
        });
        if (serverFindings.length > 0) {
          finalFindings = mergeDiagnostics(offlineFindings, serverFindings);
          findingsByUri.set(doc.uri.toString(), finalFindings);
          diagnosticCollection.set(doc.uri, toVscodeDiagnostics(doc, finalFindings));
        }
      }
    }

    if (getConfig().trainingMode && doc && doc.fileName) {
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(doc.fileName);
      loadSessionJournal(baseDirUri, projectName)
        .then((journal) => {
          const baseName = path.basename(doc.fileName || 'file');
          const updated = recordEventToJournal(journal, {
            kind: 'check',
            note: `Quick Audit (${baseName}): ${finalFindings.length} finding(s)${includeServer ? ' [local+server]' : ' [local]'}`,
          });
          return persistSessionJournal(baseDirUri, updated);
        })
        .catch(() => {});
    }

    if (showToast) {
      const base = path.basename(doc.fileName || 'file');
      if (finalFindings.length === 0) {
        vscode.window.showInformationMessage(`Crossea IDE-ON: ${base} — 0 issues detected.`);
      } else {
        vscode.window.showWarningMessage(
          `Crossea IDE-ON: ${base} — ${finalFindings.length} issue(s) added to the Problems panel.`
        );
      }
    }
    return finalFindings;
  }

  if (vscode.languages && typeof vscode.languages.registerCodeActionsProvider === 'function') {
    context.subscriptions.push(
      vscode.languages.registerCodeActionsProvider(
        '*',
        {
          provideCodeActions(document, _range, actionContext) {
            const actions = [];
            const stored = findingsByUri.get(document.uri.toString()) || [];
            const diagnostics = Array.isArray(actionContext?.diagnostics) ? actionContext.diagnostics : [];

            for (const diag of diagnostics) {
              if (diag.source !== DIAGNOSTIC_SOURCE) continue;
              const line = diag.range.start.line;
              const matched = stored.find(
                (f) => f.line === line && String(f.code) === String(diag.code)
              );

              if (matched && matched.quickFix && typeof matched.quickFix.replacement === 'string') {
                const fix = new vscode.CodeAction(
                  `Crossea: ${matched.quickFix.title}`,
                  vscode.CodeActionKind.QuickFix
                );
                const edit = new vscode.WorkspaceEdit();
                const startCol = Number.isFinite(matched.quickFix.replaceStartCol)
                  ? matched.quickFix.replaceStartCol
                  : diag.range.start.character;
                const endCol = Number.isFinite(matched.quickFix.replaceEndCol)
                  ? matched.quickFix.replaceEndCol
                  : diag.range.end.character;
                edit.replace(document.uri, new vscode.Range(line, startCol, line, endCol), matched.quickFix.replacement);
                fix.edit = edit;
                fix.diagnostics = [diag];
                fix.isPreferred = true;
                actions.push(fix);
              }

              const base = path.basename(document.fileName || 'file');
              const prompt = `/crossea Fix ${String(diag.code || 'issue')} in ${base}:${line + 1} — ${diag.message}`;
              const askAction = new vscode.CodeAction(
                'Crossea: Copy AI Fix Prompt (/crossea)',
                vscode.CodeActionKind.QuickFix
              );
              askAction.command = {
                command: 'crosseaIdeOn.runQuickAction',
                title: 'Copy Crossea Fix Prompt',
                arguments: [prompt],
              };
              askAction.diagnostics = [diag];
              actions.push(askAction);
            }

            return actions;
          },
        },
        { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
      )
    );
  }

  // 2. Status Bar Item (Live Plan & Credit Balance + 1-click Quick Menu)
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'crosseaIdeOn.openQuickMenu';
  context.subscriptions.push(statusBarItem);

  function applyStatusBar() {
    const { alwaysOn, hubOrigin } = getConfig();
    const view = formatStatusBarState(latestOverview, hubOrigin, { alwaysOn, locale: selectedLocale });
    statusBarItem.text = view.text;
    statusBarItem.tooltip = view.tooltip;
    if (view.tone === 'error') {
      statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    } else if (view.tone === 'warning') {
      statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
      statusBarItem.backgroundColor = undefined;
    }
    statusBarItem.show();
    renderSidebar().catch(() => {});
  }

  async function refreshBalance({ notifyOnLow = true } = {}) {
    const {
      hubOrigin,
      alwaysOn: localAlwaysOn,
      preset: localPreset,
      trainingMode: localTrainingMode,
      trainingLevel: localTrainingLevel,
      trainingFocus: localTrainingFocus,
      baseAiEnabled: localBaseAiEnabled,
    } = getConfig();
    const { hasToken, bearerToken: activeKey, result: overview } = await executeWithFreshBearerToken(
      (apiKey) => fetchBillingOverview({ hubOrigin, apiKey })
    );
    if (!hasToken || !overview) {
      latestOverview = null;
      lastNotifiedBillingState = 'ok';
      await syncAntigravityNow('');
      applyStatusBar();
      return;
    }

    latestOverview = overview;

    if (overview.ok && overview.profile) {
      const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
      let profileChanged = false;
      isApplyingCloudProfile = true;
      try {
        if (typeof overview.profile.alwaysOn === 'boolean' && overview.profile.alwaysOn !== localAlwaysOn) {
          await cfg.update('alwaysOn', overview.profile.alwaysOn, vscode.ConfigurationTarget.Global);
          profileChanged = true;
        }
        if (overview.profile.preset && overview.profile.preset !== localPreset) {
          await cfg.update('preset', overview.profile.preset, vscode.ConfigurationTarget.Global);
          profileChanged = true;
        }
        if (
          typeof overview.profile.trainingMode === 'boolean' &&
          overview.profile.trainingMode !== localTrainingMode
        ) {
          await cfg.update('trainingMode', overview.profile.trainingMode, vscode.ConfigurationTarget.Global);
          profileChanged = true;
        }
        if (overview.profile.trainingLevel && overview.profile.trainingLevel !== localTrainingLevel) {
          await cfg.update('trainingLevel', overview.profile.trainingLevel, vscode.ConfigurationTarget.Global);
          profileChanged = true;
        }
        if (overview.profile.trainingFocus && overview.profile.trainingFocus !== localTrainingFocus) {
          await cfg.update('trainingFocus', overview.profile.trainingFocus, vscode.ConfigurationTarget.Global);
          profileChanged = true;
        }
        const remoteBaseAi =
          typeof overview.baseAiEnabled === 'boolean'
            ? overview.baseAiEnabled
            : overview.profile.baseAiEnabled;
        if (typeof remoteBaseAi === 'boolean' && remoteBaseAi !== localBaseAiEnabled) {
          await cfg.update('baseAiEnabled', remoteBaseAi, vscode.ConfigurationTarget.Global);
          profileChanged = true;
        }
      } finally {
        isApplyingCloudProfile = false;
      }
      if (profileChanged) {
        didChangeEmitter.fire();
      }
    }

    await syncAntigravityNow(activeKey);
    applyStatusBar();

    if (
      notifyOnLow &&
      overview.ok &&
      (overview.billingState === 'low_balance' ||
        overview.billingState === 'quota_exceeded' ||
        overview.billingState === 'subscription_inactive') &&
      overview.billingState !== lastNotifiedBillingState
    ) {
      lastNotifiedBillingState = overview.billingState;
      const msg =
        overview.billingState === 'subscription_inactive'
          ? 'Crossea IDE-ON のご契約ステータスが停止中またはお支払い確認待ちです。確認完了後、IDE 再起動なしで即再開できます。'
          : overview.billingState === 'quota_exceeded'
            ? `Crossea IDE-ON のクレジット残高が 0 / ${overview.monthlyCredits} cr に達しました。決済後、IDE 再起動なしで即再開できます。`
            : `Crossea IDE-ON のクレジット残高が少なくなっています（残り ${overview.creditBalance} / ${overview.monthlyCredits} cr）。`;
      const actionLabel =
        overview.billingState === 'subscription_inactive'
          ? '1クリックでお支払い確認'
          : '1クリックで購入・プラン変更';
      const picked =
        overview.billingState === 'quota_exceeded' || overview.billingState === 'subscription_inactive'
          ? await vscode.window.showErrorMessage(msg, actionLabel)
          : await vscode.window.showWarningMessage(msg, actionLabel);
      if (picked === actionLabel) {
        await openSafeExternalUrl(overview.pricingUrl);
      }
    } else if (overview.ok && overview.billingState === 'ok') {
      lastNotifiedBillingState = 'ok';
    }
  }

  function schedulePolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    const { pollIntervalMs } = getConfig();
    pollTimer = setInterval(() => {
      refreshBalance({ notifyOnLow: true }).catch(() => {});
    }, pollIntervalMs);
  }

  context.subscriptions.push({
    dispose: () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (presenceDebounceTimer) {
        clearTimeout(presenceDebounceTimer);
        presenceDebounceTimer = null;
      }
    },
  });

  // 3. Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('crosseaIdeOn.openSetupHub', async () => {
      const { hubOrigin } = getConfig();
      await vscode.env.openExternal(vscode.Uri.parse(buildPortalUrls(hubOrigin).setupHubUrl));
    }),

    vscode.commands.registerCommand('crosseaIdeOn.openPricing', async () => {
      const { hubOrigin } = getConfig();
      const targetUrl =
        latestOverview && latestOverview.ok && latestOverview.pricingUrl
          ? latestOverview.pricingUrl
          : buildPortalUrls(hubOrigin).pricingUrl;
      await openSafeExternalUrl(targetUrl);
    }),

    vscode.commands.registerCommand('crosseaIdeOn.openGuide', async () => {
      const { hubOrigin } = getConfig();
      await vscode.env.openExternal(vscode.Uri.parse(buildPortalUrls(hubOrigin).guideUrl));
    }),

    vscode.commands.registerCommand('crosseaIdeOn.openCommands', async () => {
      const { hubOrigin } = getConfig();
      await vscode.env.openExternal(vscode.Uri.parse(buildPortalUrls(hubOrigin).commandsUrl));
    }),

    vscode.commands.registerCommand('crosseaIdeOn.redeemCoupon', async (codeArg) => {
      if (typeof codeArg === 'string' && codeArg.trim()) {
        await handleRedeemCoupon(codeArg.trim());
        return;
      }
      const { dict: t } = getMessages(selectedLocale);
      const entered = await vscode.window.showInputBox({
        title: t.couponPromptTitle,
        prompt: t.couponPromptPlaceholder,
        placeHolder: 'WELCOME500',
        ignoreFocusOut: true,
      });
      if (!entered) return;
      await handleRedeemCoupon(entered);
    }),

    vscode.commands.registerCommand('crosseaIdeOn.openCommandPalette', async () => {
      const { dict: t } = getMessages(selectedLocale);
      const items = CUSTOM_COMMANDS.map((cmd) => {
        const genreLabel = getGenreLabel(cmd.genre, selectedLocale);
        const desc = cmd.desc[selectedLocale] || cmd.desc.en;
        const hint = cmd.hint[selectedLocale] || cmd.hint.en;
        return {
          label: cmd.adminOnly ? `${cmd.slash} [ADMIN]` : cmd.slash,
          description: `[${genreLabel} · ${cmd.creditsHint || '1 cr〜'}] ${desc}`,
          detail: `*** ${hint} ***`,
          commandId: cmd.id,
        };
      });
      const picked = await vscode.window.showQuickPick(items, {
        title: t.commandPaletteTitle,
        placeHolder: t.commandPalettePlaceholder,
        matchOnDescription: true,
        matchOnDetail: true,
      });
      if (picked) {
        await copyAnnotatedCustomCommand(picked.commandId);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.toggleAlwaysOn', async () => {
      const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
      const nextVal = !Boolean(cfg.get('alwaysOn', true));
      isApplyingCloudProfile = true;
      try {
        await cfg.update('alwaysOn', nextVal, vscode.ConfigurationTarget.Global);
      } finally {
        isApplyingCloudProfile = false;
      }
      await syncAntigravityNow();
      didChangeEmitter.fire();
      applyStatusBar();
      await renderSidebar();
      await syncProfileToCloud({ alwaysOn: nextVal });
    }),

    vscode.commands.registerCommand('crosseaIdeOn.toggleBaseAi', async () => {
      const tierNorm = String(latestOverview && latestOverview.ok ? latestOverview.tierId || 'free' : 'free').toLowerCase();
      const eligible = Boolean(
        latestOverview &&
          latestOverview.ok &&
          (typeof latestOverview.baseAiEligible === 'boolean'
            ? latestOverview.baseAiEligible
            : tierNorm === 'team' || tierNorm === 'business' || tierNorm === 'enterprise')
      );
      if (!eligible) {
        vscode.window.showWarningMessage(
          'ベース生成 AI の Crossea クレジット利用は Business プラン以上で利用可能です。'
        );
        return;
      }
      const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
      const prevVal = Boolean(cfg.get('baseAiEnabled', false));
      const nextVal = !prevVal;
      isApplyingCloudProfile = true;
      try {
        await cfg.update('baseAiEnabled', nextVal, vscode.ConfigurationTarget.Global);
      } finally {
        isApplyingCloudProfile = false;
      }
      const { hubOrigin } = getConfig();
      const { hasToken, result: upd } = await executeWithFreshBearerToken((apiKey) =>
        updateCloudProfile({
          hubOrigin,
          apiKey,
          patch: { baseAiEnabled: nextVal },
        })
      );
      if (hasToken && upd) {
        if (!upd.ok) {
          isApplyingCloudProfile = true;
          try {
            await cfg.update('baseAiEnabled', prevVal, vscode.ConfigurationTarget.Global);
          } finally {
            isApplyingCloudProfile = false;
          }
          vscode.window.showWarningMessage(
            'ベース生成 AI の切替をクラウドへ同期できませんでした（プラン権限または接続を確認してください）。'
          );
          await renderSidebar();
          return;
        }
        if (latestOverview && latestOverview.ok) {
          latestOverview.baseAiEnabled = nextVal;
          latestOverview.baseAiActiveBanner =
            upd.baseAiActiveBanner ||
            (nextVal ? 'クレジットを消費して Crossea IDE-ON 用生成 AI をベース AI で使用しています' : '');
        }
      }
      applyStatusBar();
      await renderSidebar();
      if (nextVal) {
        vscode.window.showInformationMessage(
          'クレジットを消費して Crossea IDE-ON 用生成 AI をベース AI で使用しています'
        );
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.openSharedBillingAdmin', async () => {
      const { hubOrigin } = getConfig();
      const urls = buildPortalUrls(hubOrigin);
      const targetUrl =
        (latestOverview && latestOverview.ok && latestOverview.sharedBillingAdminUrl) ||
        urls.sharedBillingAdminUrl;
      await openSafeExternalUrl(targetUrl);
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamShowTerminal', async () => {
      teamProgressChannel.show(false);
    }),

    vscode.commands.registerCommand('crosseaIdeOn.toggleTrainingMode', async () => {
      const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
      const nextVal = !Boolean(cfg.get('trainingMode', false));
      isApplyingCloudProfile = true;
      try {
        await cfg.update('trainingMode', nextVal, vscode.ConfigurationTarget.Global);
      } finally {
        isApplyingCloudProfile = false;
      }
      await renderSidebar();
      await syncProfileToCloud({ trainingMode: nextVal });
    }),

    vscode.commands.registerCommand('crosseaIdeOn.setTrainingLevel', async (levelArg) => {
      if (levelArg && normalizeTrainingLevel(levelArg, null)) {
        await applyTrainingLevelSelection(levelArg);
        return;
      }
      const { dict: t } = getMessages(selectedLocale);
      const { trainingLevel: currentLevel } = getConfig();
      const items = VALID_TRAINING_LEVELS.map((id) => ({
        label: getTrainingLevelLabel(id, t),
        description: id === currentLevel ? 'Active' : id,
        levelId: id,
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: `${t.trainingTitle}: ${t.trainingLevelLabel}`,
        placeHolder: getTrainingLevelLabel(currentLevel, t),
      });
      if (picked) {
        await applyTrainingLevelSelection(picked.levelId);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.setTrainingFocus', async (focusArg) => {
      if (focusArg && normalizeTrainingFocus(focusArg, null)) {
        await applyTrainingFocusSelection(focusArg);
        return;
      }
      const { dict: t } = getMessages(selectedLocale);
      const { trainingFocus: currentFocus } = getConfig();
      const items = VALID_TRAINING_FOCUSES.map((id) => ({
        label: getTrainingFocusLabel(id, t),
        description: id === currentFocus ? 'Active' : id,
        focusId: id,
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: `${t.trainingTitle}: ${t.trainingFocusLabel || 'Focus Lens'}`,
        placeHolder: getTrainingFocusLabel(currentFocus, t),
      });
      if (picked) {
        await applyTrainingFocusSelection(picked.focusId);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.runIdeationCoach', async (ideaArg) => {
      const { dict: t } = getMessages(selectedLocale);
      let ideaText = typeof ideaArg === 'string' ? ideaArg.trim() : '';
      if (!ideaText) {
        const entered = await vscode.window.showInputBox({
          title: t.ideationPromptTitle || 'Crossea IDE-ON: Ideation-to-Plan Coach',
          prompt: t.ideationPromptPlaceholder || 'Describe your idea or problem',
          ignoreFocusOut: true,
        });
        if (entered === undefined) return;
        ideaText = String(entered || '').trim();
      }
      const { trainingLevel, trainingFocus } = getConfig();
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const effFocus = trainingFocus === 'all' ? 'ideation_plan' : trainingFocus;

      const result = coachIdeationToPlan({
        ideaText,
        projectName,
        focus: effFocus,
        level: trainingLevel,
        locale: selectedLocale,
      });

      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      await vscode.workspace.fs.createDirectory(outDirUri);
      const htmlUri = vscode.Uri.joinPath(outDirUri, result.htmlFilename);
      const motionUri = vscode.Uri.joinPath(outDirUri, result.motionJsonFilename);
      await vscode.workspace.fs.writeFile(htmlUri, Buffer.from(result.htmlContent, 'utf8'));
      await vscode.workspace.fs.writeFile(
        motionUri,
        Buffer.from(`${JSON.stringify(result.motionJson, null, 2)}\n`, 'utf8')
      );
      latestTrainingState = {
        kind: 'ideation',
        pack: {
          slug: result.slug || 'ideation-coach',
          htmlFilename: result.htmlFilename,
          motionJsonFilename: result.motionJsonFilename,
          htmlContent: result.htmlContent,
          motionJson: result.motionJson,
          focus: effFocus,
          summary: {
            filename: `${projectName} (Ideation Coach ${result.readinessScore}%)`,
            language: 'markdown',
            languageLabel: 'Ideation & Planning',
            level: trainingLevel,
            focus: effFocus,
            locale: selectedLocale,
          },
          sections: Array.isArray(result.elements)
            ? result.elements.map((el) => ({
                heading: el.title,
                badge: el.status === 'detected' ? 'READY' : 'MISSING',
                body: el.whyImportant,
                bullets: [el.liftingQuestion, ...(el.suggestedOptions || [])],
              }))
            : [],
        },
        outDirUri,
        baseDirPath: baseDirUri.fsPath || process.cwd(),
      };

      const curJournal = await loadSessionJournal(baseDirUri, projectName);
      const nextJournal = recordIdeationToJournal(curJournal, {
        ideaText,
        readinessScore: result.readinessScore,
      });
      await persistSessionJournal(baseDirUri, nextJournal);
      await renderSidebar();

      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.ideationCoach',
          `${t.ideationPromptTitle || 'Ideation Coach'}: ${projectName}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: false }
        );
        panel.webview.html = result.htmlContent;
      }
      vscode.window.showInformationMessage(
        `${t.ideationGeneratedToast || 'Generated: '}.crossea-training/${result.htmlFilename} (${result.readinessScore}%)`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.compileSessionReport', async () => {
      const { dict: t } = getMessages(selectedLocale);
      const { trainingLevel, trainingFocus } = getConfig();
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const journal = await loadSessionJournal(baseDirUri, projectName);

      const filesForReport = Array.isArray(journal.files) ? [...journal.files] : [];
      if (filesForReport.length === 0 && editor && editor.document && isTrackableJournalFile(editor.document.fileName)) {
        filesForReport.push({
          filename: path.basename(editor.document.fileName || 'active-file.txt'),
          language: editor.document.languageId || '',
          code: editor.document.getText().slice(0, 14_000),
        });
      }

      const report = compileSessionTrainingReport({
        projectName: journal.projectName || projectName,
        ideaSummary: journal.ideaSummary || '',
        decisions: journal.decisions || [],
        files: filesForReport,
        checksRun: journal.checksRun || [],
        deploySummary: journal.deploySummary || '',
        focus: trainingFocus,
        level: trainingLevel,
        locale: selectedLocale,
        generatePackFn: generateTrainingPack,
      });

      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      await vscode.workspace.fs.createDirectory(outDirUri);
      const htmlUri = vscode.Uri.joinPath(outDirUri, report.htmlFilename);
      const motionUri = vscode.Uri.joinPath(outDirUri, report.motionJsonFilename);
      await vscode.workspace.fs.writeFile(htmlUri, Buffer.from(report.htmlContent, 'utf8'));
      await vscode.workspace.fs.writeFile(
        motionUri,
        Buffer.from(`${JSON.stringify(report.motionJson, null, 2)}\n`, 'utf8')
      );
      latestTrainingState = {
        kind: 'session',
        pack: {
          slug: report.slug || 'session-report',
          htmlFilename: report.htmlFilename,
          motionJsonFilename: report.motionJsonFilename,
          htmlContent: report.htmlContent,
          motionJson: report.motionJson,
          focus: trainingFocus,
          summary: {
            filename: `${report.projectName} (Session Report)`,
            language: 'markdown',
            languageLabel: 'Session Report',
            level: trainingLevel,
            focus: trainingFocus,
            locale: selectedLocale,
          },
          sections: Array.isArray(report.sections) ? report.sections : [],
        },
        outDirUri,
        baseDirPath: baseDirUri.fsPath || process.cwd(),
      };

      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.sessionReport',
          `${t.sessionReportBtn || 'Session Report'}: ${report.projectName}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: false }
        );
        panel.webview.html = report.htmlContent;
      }
      vscode.window.showInformationMessage(
        `${t.sessionReportGeneratedToast || 'Compiled: '}.crossea-training/${report.htmlFilename}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.generateDiffTrainingPack', async () => {
      const { trainingLevel, trainingFocus, hubOrigin } = getConfig();
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const cwd = baseDirUri.fsPath || '';
      let diffText = '';
      if (cwd) {
        diffText = (await runGitReadOnly(cwd, ['diff', 'HEAD'])) || (await runGitReadOnly(cwd, ['diff'])) || '';
      }
      if (!diffText.trim()) {
        const pasted = await vscode.window.showInputBox({
          title: selectedLocale === 'ja' ? 'Diff 学習モード' : 'Diff Learning Mode',
          prompt:
            selectedLocale === 'ja'
              ? '未コミットの git diff が見つかりません。解説したい差分テキストを貼り付けてください。'
              : 'No uncommitted git diff found. Paste a unified diff snippet to explain.',
          ignoreFocusOut: true,
        });
        if (!pasted || !pasted.trim()) return;
        diffText = pasted;
      }

      let diffPack = null;
      const { hasToken, result: hubRes } = await executeWithFreshBearerToken((apiKey) =>
        callHubTrainingP2Api({
          hubOrigin,
          apiKey,
          endpointPath: '/api/v1/ide-on/training/diff',
          payload: {
            diffText: diffText.slice(0, 180_000),
            projectName,
            level: trainingLevel,
            focus: trainingFocus === 'all' ? 'qa_security' : trainingFocus,
            locale: selectedLocale,
          },
        })
      );
      if (hasToken && hubRes && hubRes.ok && hubRes.data && hubRes.data.htmlContent) {
        diffPack = hubRes.data;
      } else {
        diffPack = generateLocalDiffTrainingPack({
          diffText,
          projectName,
          level: trainingLevel,
          focus: trainingFocus === 'all' ? 'qa_security' : trainingFocus,
          locale: selectedLocale,
        });
      }

      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      const safeDiffHtml = sanitizeSafeFilename(diffPack.htmlFilename, 'diff-learning.html');
      const safeDiffMotion = sanitizeSafeFilename(diffPack.motionJsonFilename, 'diff-learning.motion.json');
      try {
        await vscode.workspace.fs.createDirectory(outDirUri);
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(outDirUri, safeDiffHtml),
          Buffer.from(diffPack.htmlContent, 'utf8')
        );
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(outDirUri, safeDiffMotion),
          Buffer.from(`${JSON.stringify(diffPack.motionJson, null, 2)}\n`, 'utf8')
        );
      } catch {
        // best-effort write
      }
      latestTrainingState = {
        kind: 'diff',
        pack: diffPack,
        outDirUri,
        baseDirPath: cwd || process.cwd(),
      };
      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.diffTrainingPreview',
          `Diff Learning: ${diffPack.projectName || projectName}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: false }
        );
        panel.webview.html = diffPack.htmlContent;
      }
      vscode.window.showInformationMessage(
        selectedLocale === 'ja'
          ? `Diff 学習ガイドを生成しました: .crossea-training/${diffPack.htmlFilename}`
          : `Generated Diff Learning Guide: .crossea-training/${diffPack.htmlFilename}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.generateOnboardingGuide', async () => {
      const { trainingLevel, trainingFocus, hubOrigin } = getConfig();
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const cwd = baseDirUri.fsPath || '';
      const rawOrigin = cwd ? await runGitReadOnly(cwd, ['config', '--get', 'remote.origin.url']) : '';
      const gitRepoUrl = sanitizeGitRemoteUrl(rawOrigin) || '';
      const gitCtx = cwd ? await getLocalGitContext(cwd) : { branch: 'main' };

      const keyFiles = [];
      try {
        if (cwd && fs.existsSync(cwd)) {
          const skip = new Set(['node_modules', '.git', '.venv', 'dist', 'build', '.next', '.crossea-training']);
          const walk = (dir, depth = 0) => {
            if (depth > 2 || keyFiles.length >= 16) return;
            for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
              if (keyFiles.length >= 16) break;
              if (skip.has(ent.name) || ent.name.startsWith('.env')) continue;
              const full = path.join(dir, ent.name);
              if (ent.isDirectory()) {
                walk(full, depth + 1);
              } else if (/\.(ts|tsx|js|jsx|py|go|rs|dart|java|kt|swift|sql|md|json|yaml|yml)$/i.test(ent.name)) {
                keyFiles.push({
                  path: path.relative(cwd, full).replaceAll('\\', '/'),
                });
              }
            }
          };
          walk(cwd, 0);
        }
      } catch {
        // best-effort scan
      }

      let guide = null;
      const { hasToken, result: hubRes } = await executeWithFreshBearerToken((apiKey) =>
        callHubTrainingP2Api({
          hubOrigin,
          apiKey,
          endpointPath: '/api/v1/ide-on/training/onboarding',
          payload: {
            projectName,
            files: keyFiles,
            gitRepoUrl,
            gitDefaultBranch: gitCtx.branch || 'main',
            driveRootFolder: teamState.teamId ? `Crossea-Team/${teamState.teamId}` : '',
            teamId: teamState.teamId || '',
            level: trainingLevel || 'new_hire',
            focus: trainingFocus,
            locale: selectedLocale,
          },
        })
      );
      if (hasToken && hubRes && hubRes.ok && hubRes.data && hubRes.data.htmlContent) {
        guide = hubRes.data;
      } else {
        guide = generateLocalOnboardingGuide({
          projectName,
          files: keyFiles,
          gitRepoUrl,
          gitDefaultBranch: gitCtx.branch || 'main',
          driveRootFolder: teamState.teamId ? `Crossea-Team/${teamState.teamId}` : '',
          teamId: teamState.teamId || '',
          level: trainingLevel || 'new_hire',
          focus: trainingFocus,
          locale: selectedLocale,
        });
      }

      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      const safeGuideHtml = sanitizeSafeFilename(guide.htmlFilename, 'onboarding-guide.html');
      const safeGuideMotion = sanitizeSafeFilename(guide.motionJsonFilename, 'onboarding-guide.motion.json');
      try {
        await vscode.workspace.fs.createDirectory(outDirUri);
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(outDirUri, safeGuideHtml),
          Buffer.from(guide.htmlContent, 'utf8')
        );
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(outDirUri, safeGuideMotion),
          Buffer.from(`${JSON.stringify(guide.motionJson, null, 2)}\n`, 'utf8')
        );
      } catch {
        // best-effort write
      }
      latestTrainingState = {
        kind: 'onboarding',
        pack: guide,
        outDirUri,
        baseDirPath: cwd || process.cwd(),
      };
      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.onboardingPreview',
          `Onboarding: ${guide.projectName || projectName}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: false }
        );
        panel.webview.html = guide.htmlContent;
      }
      vscode.window.showInformationMessage(
        selectedLocale === 'ja'
          ? `オンボーディング教科書を生成しました: .crossea-training/${guide.htmlFilename}`
          : `Generated Onboarding Textbook: .crossea-training/${guide.htmlFilename}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.generateTrainingNarration', async () => {
      const { hubOrigin } = getConfig();
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const pack = latestTrainingState?.pack || null;
      const title = pack?.title || pack?.summary?.filename || projectName;
      const { hasToken, result: hubRes } = await executeWithFreshBearerToken((apiKey) =>
        callHubTrainingP2Api({
          hubOrigin,
          apiKey,
          endpointPath: '/api/v1/ide-on/training/narration',
          payload: {
            title,
            motionJson: pack?.motionJson || null,
            sections: Array.isArray(pack?.sections) ? pack.sections.slice(0, 10) : [],
            locale: selectedLocale,
            requireAudio: false,
          },
        })
      );
      if (!hasToken || !hubRes || !hubRes.ok || !hubRes.data) {
        vscode.window.showWarningMessage(
          selectedLocale === 'ja'
            ? 'Chirp 3: HD ナレーション生成にはサインイン（Crossea Hub 接続）が必要です。'
            : 'Sign in to Crossea Hub to generate Google Cloud TTS (Chirp 3: HD) audio narration.'
        );
        return;
      }
      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      const slug = sanitizeSafeFilename(pack?.slug, 'study-guide');
      const narrFile = sanitizeSafeFilename(`${slug}.narration.json`, 'study-guide.narration.json');
      try {
        await vscode.workspace.fs.createDirectory(outDirUri);
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(outDirUri, narrFile),
          Buffer.from(`${JSON.stringify(hubRes.data, null, 2)}\n`, 'utf8')
        );
      } catch {
        // best-effort write
      }
      vscode.window.showInformationMessage(
        selectedLocale === 'ja'
          ? `Chirp 3: HD ナレーション (${hubRes.data.voiceName}, ${hubRes.data.totalBeatCount} ビート / 約 ${hubRes.data.totalEstimatedDurationSec} 秒) を保存しました: .crossea-training/${narrFile}`
          : `Saved Chirp 3: HD narration (${hubRes.data.voiceName}, ${hubRes.data.totalBeatCount} beats) to .crossea-training/${narrFile}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.generateDbTrainingPack', async (payloadArg) => {
      const { trainingLevel, trainingFocus } = getConfig();
      const editor = vscode.window.activeTextEditor;
      const activePath = editor && editor.document ? editor.document.fileName : '';
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(activePath);

      let wiremap = payloadArg && typeof payloadArg === 'object' ? payloadArg.wiremap || null : null;
      let driftReport = payloadArg && typeof payloadArg === 'object' ? payloadArg.driftReport || null : null;
      let rulesAudit = payloadArg && typeof payloadArg === 'object' ? payloadArg.rulesAudit || null : null;
      let perfAudit = payloadArg && typeof payloadArg === 'object' ? payloadArg.perfAudit || null : null;
      let migrationPlan = payloadArg && typeof payloadArg === 'object' ? payloadArg.migrationPlan || null : null;

      if (!wiremap && editor && editor.document && activePath.endsWith('.json')) {
        try {
          const parsed = JSON.parse(editor.document.getText());
          if (parsed && parsed.sourceTool === 'crossea-db' && parsed.detail) {
            wiremap = parsed;
          } else if (parsed && parsed.driftReport) {
            driftReport = parsed.driftReport;
          } else if (parsed && parsed.plan && parsed.plan.forwardSqlScript) {
            migrationPlan = parsed.plan;
          } else if (parsed && parsed.report && Array.isArray(parsed.report.findings)) {
            perfAudit = parsed.report;
          } else if (parsed && parsed.engine && Array.isArray(parsed.findings)) {
            rulesAudit = { engine: parsed.engine, issues: parsed.findings };
          }
        } catch {
          // Non-JSON or unrelated JSON
        }
      }

      const dbPack = generateDbTrainingPack({
        projectName,
        wiremap,
        driftReport,
        rulesAudit,
        perfAudit,
        migrationPlan,
        level: trainingLevel,
        focus: trainingFocus,
        locale: selectedLocale,
      });

      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      await vscode.workspace.fs.createDirectory(outDirUri);
      await vscode.workspace.fs.writeFile(
        vscode.Uri.joinPath(outDirUri, dbPack.htmlFilename),
        Buffer.from(dbPack.htmlContent, 'utf8')
      );
      await vscode.workspace.fs.writeFile(
        vscode.Uri.joinPath(outDirUri, dbPack.motionJsonFilename),
        Buffer.from(`${JSON.stringify(dbPack.motionJson, null, 2)}\n`, 'utf8')
      );
      latestTrainingState = {
        kind: 'db',
        pack: {
          slug: dbPack.slug || 'crossea-db',
          htmlFilename: dbPack.htmlFilename,
          motionJsonFilename: dbPack.motionJsonFilename,
          htmlContent: dbPack.htmlContent,
          motionJson: dbPack.motionJson,
          focus: trainingFocus,
          summary: {
            filename: `${dbPack.projectName} (DB Training Pack)`,
            language: 'sql',
            languageLabel: 'Database & SQL',
            level: trainingLevel,
            focus: trainingFocus,
            locale: selectedLocale,
          },
          sections: Array.isArray(dbPack.sections) ? dbPack.sections : [],
        },
        outDirUri,
        baseDirPath: baseDirUri.fsPath || process.cwd(),
      };

      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.dbTrainingPreview',
          `Crossea DB Guide: ${dbPack.projectName}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: false }
        );
        panel.webview.html = dbPack.htmlContent;
      }
      vscode.window.showInformationMessage(
        `Crossea IDE-ON: Generated DB Training Pack at .crossea-training/${dbPack.htmlFilename}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.generateTrainingPack', async () => {
      const { dict: t } = getMessages(selectedLocale);
      const editor = vscode.window.activeTextEditor;
      if (!editor || !editor.document) {
        vscode.window.showWarningMessage(t.trainingNoEditorWarn);
        return;
      }

      const doc = editor.document;
      const { trainingLevel, trainingFocus } = getConfig();
      const folders = vscode.workspace.workspaceFolders;
      const workspaceFolder =
        folders && folders.length > 0
          ? (typeof vscode.workspace.getWorkspaceFolder === 'function'
              ? vscode.workspace.getWorkspaceFolder(doc.uri)
              : null) || folders[0]
          : null;
      const projectName = workspaceFolder ? workspaceFolder.name : path.basename(path.dirname(doc.fileName || '')) || 'Workspace';

      const pack = generateTrainingPack({
        filename: doc.fileName || 'untitled.txt',
        code: doc.getText(),
        language: doc.languageId || '',
        level: trainingLevel,
        focus: trainingFocus,
        locale: selectedLocale,
        projectName,
      });

      const baseDirUri = workspaceFolder
        ? workspaceFolder.uri
        : vscode.Uri.file(path.dirname(doc.fileName || process.cwd()));
      const outDirUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
      latestTrainingState = {
        kind: 'code',
        sourcePath: doc.fileName || '',
        pack,
        outDirUri,
        baseDirPath: baseDirUri.fsPath || path.dirname(doc.fileName || process.cwd()),
      };
      const motionUri = vscode.Uri.joinPath(outDirUri, pack.motionJsonFilename);
      const htmlUri = vscode.Uri.joinPath(outDirUri, pack.htmlFilename);

      try {
        await vscode.workspace.fs.createDirectory(outDirUri);
        await vscode.workspace.fs.writeFile(
          motionUri,
          Buffer.from(`${JSON.stringify(pack.motionJson, null, 2)}\n`, 'utf8')
        );
        await vscode.workspace.fs.writeFile(htmlUri, Buffer.from(pack.htmlContent, 'utf8'));
        warnIfTrainingDirUntracked(baseDirUri).catch(() => {});
      } catch (err) {
        vscode.window.showWarningMessage(
          `Crossea Training: ファイル保存に失敗しました (${err && err.message ? err.message : 'write error'})`
        );
      }

      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.trainingPreview',
          `${t.trainingPreviewTitle}: ${path.basename(doc.fileName || pack.slug)}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: true }
        );
        panel.webview.html = pack.htmlContent;
        attachTrainingPanelBridge(panel, baseDirUri, pack);
      }

      const savedRelSummary = `.crossea-training/${pack.htmlFilename} & .crossea-training/${pack.motionJsonFilename}`;
      const choice = await vscode.window.showInformationMessage(
        `${t.trainingGeneratedToast}${savedRelSummary}`,
        t.trainingOpenHtmlBtn,
        t.trainingOpenMotionBtn
      );
      if (choice === t.trainingOpenHtmlBtn) {
        const opened = await vscode.workspace.openTextDocument(htmlUri);
        await vscode.window.showTextDocument(opened);
      } else if (choice === t.trainingOpenMotionBtn) {
        const opened = await vscode.workspace.openTextDocument(motionUri);
        await vscode.window.showTextDocument(opened);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.exportTrainingFormat', async (formatArg) => {
      const { dict: t } = getMessages(selectedLocale);
      let chosenFormat = typeof formatArg === 'string' ? formatArg.trim().toLowerCase() : '';
      if (!chosenFormat) {
        const picked = await vscode.window.showQuickPick(
          [
            { label: `${t.exportSlidesBtn} (.slides.html + .pptx)`, description: '16:9 HTML Slides + PowerPoint', format: 'slides' },
            { label: `${t.exportDocxBtn}`, description: 'Microsoft Word / Google Docs compatible', format: 'docx' },
            { label: 'PowerPoint (.pptx)', description: '16:9 OOXML Presentation', format: 'pptx' },
            { label: `${t.exportPdfBtn}`, description: 'Standard PDF 1.4 Document', format: 'pdf' },
            { label: `${t.exportMp4Btn}`, description: 'Local crossea-tube / FFmpeg or HTML Recorder', format: 'mp4' },
            { label: 'HTML Guide (.training.html)', description: 'Self-contained HTML + Motion SVG Player', format: 'html' },
            { label: 'Motion JSON (.motion.json)', description: 'Crossea Motion DSL v2.0', format: 'motion_json' },
            { label: 'Google Docs', description: 'Instant cloud conversion via Crossea Hub', format: 'google_docs' },
            { label: 'Google Slides', description: 'Instant cloud presentation via Crossea Hub', format: 'google_slides' },
            { label: 'Google Sheets', description: 'Instant cloud matrix via Crossea Hub', format: 'google_sheets' },
          ],
          { title: t.exportFormatPickerTitle }
        );
        if (!picked) return;
        chosenFormat = picked.format;
      }

      const editor = vscode.window.activeTextEditor;
      let state = null;
      if (latestTrainingState && latestTrainingState.kind && latestTrainingState.kind !== 'code') {
        // Preserve most recently compiled Ideation / Session / DB / Diff / Onboarding pack!
        state = latestTrainingState;
      } else if (editor && editor.document) {
        const doc = editor.document;
        const { trainingLevel, trainingFocus } = getConfig();
        const folders = vscode.workspace.workspaceFolders;
        const workspaceFolder =
          folders && folders.length > 0
            ? (typeof vscode.workspace.getWorkspaceFolder === 'function'
                ? vscode.workspace.getWorkspaceFolder(doc.uri)
                : null) || folders[0]
            : null;
        const projectName = workspaceFolder
          ? workspaceFolder.name
          : path.basename(path.dirname(doc.fileName || '')) || 'Workspace';
        const pack = generateTrainingPack({
          filename: doc.fileName || 'untitled.txt',
          code: doc.getText(),
          language: doc.languageId || '',
          level: trainingLevel,
          focus: trainingFocus,
          locale: selectedLocale,
          projectName,
        });
        const baseDirUri = workspaceFolder
          ? workspaceFolder.uri
          : vscode.Uri.file(path.dirname(doc.fileName || process.cwd()));
        state = {
          kind: 'code',
          sourcePath: doc.fileName || '',
          pack,
          outDirUri: vscode.Uri.joinPath(baseDirUri, '.crossea-training'),
          baseDirPath: baseDirUri.fsPath || path.dirname(doc.fileName || process.cwd()),
        };
        latestTrainingState = state;
      } else if (latestTrainingState) {
        state = latestTrainingState;
      } else {
        vscode.window.showWarningMessage(t.trainingNoEditorWarn);
        return;
      }

      const { pack, outDirUri, baseDirPath } = state;
      const exportPayload = buildExportPayloadFromTrainingPack(pack);
      const { hubOrigin } = getConfig();
      const connectorUrl = `${hubOrigin}/ide-on#oauth-connectors-heading`;

      await vscode.workspace.fs.createDirectory(outDirUri);

      if (chosenFormat === 'google_docs' || chosenFormat === 'google_slides' || chosenFormat === 'google_sheets') {
        const { hasToken, result: apiRes } = await executeWithFreshBearerToken((apiKey) =>
          exportToHubOfficeApi({
            hubOrigin,
            apiKey,
            payload: prepareHubExportPayload(exportPayload, chosenFormat),
          })
        );
        if (!hasToken || !apiRes) {
          const picked = await vscode.window.showWarningMessage(
            t.exportGoogleAuthNeeded,
            t.signInBrowserBtn,
            t.exportOpenConnectorBtn
          );
          if (picked === t.signInBrowserBtn) {
            await vscode.commands.executeCommand('crosseaIdeOn.signInBrowser');
          } else if (picked === t.exportOpenConnectorBtn) {
            await vscode.env.openExternal(vscode.Uri.parse(connectorUrl));
          }
          return;
        }
        if (apiRes.ok && (apiRes.webViewLink || apiRes.downloadUrl)) {
          const link = apiRes.webViewLink || apiRes.downloadUrl;
          await openSafeExternalUrl(link);
          vscode.window.showInformationMessage(`${t.exportGoogleSuccessToast}${link}`);
          return;
        }
        if (apiRes.needsOAuth) {
          const target = apiRes.connectUrl || connectorUrl;
          const picked = await vscode.window.showWarningMessage(
            apiRes.message || t.exportGoogleAuthNeeded,
            t.exportOpenConnectorBtn
          );
          if (picked === t.exportOpenConnectorBtn) {
            await openSafeExternalUrl(target);
          }
          return;
        }
        vscode.window.showWarningMessage(
          apiRes.message || `Crossea IDE-ON: Google Workspace export unavailable (${apiRes.error || 'error'}).`
        );
        return;
      }

      if (chosenFormat === 'slides' || chosenFormat === 'slides_html') {
        const slidesHtml = buildSlidesHtml({
          title: exportPayload.title,
          subtitle: exportPayload.subtitle,
          slides: exportPayload.slides,
          motionJson: pack.motionJson,
          locale: selectedLocale,
        });
        const slidesHtmlName = `${pack.slug}.slides.html`;
        const slidesHtmlUri = vscode.Uri.joinPath(outDirUri, slidesHtmlName);
        await vscode.workspace.fs.writeFile(slidesHtmlUri, Buffer.from(slidesHtml, 'utf8'));

        let savedSummary = `.crossea-training/${slidesHtmlName}`;
        if (chosenFormat === 'slides') {
          const pptxBuf = buildPptxBuffer({
            title: exportPayload.title,
            subtitle: exportPayload.subtitle,
            slides: exportPayload.slides,
            locale: selectedLocale,
          });
          const pptxName = `${pack.slug}.pptx`;
          const pptxUri = vscode.Uri.joinPath(outDirUri, pptxName);
          await vscode.workspace.fs.writeFile(pptxUri, pptxBuf);
          savedSummary = `.crossea-training/${slidesHtmlName} & .crossea-training/${pptxName}`;
        }

        if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
          const panel = vscode.window.createWebviewPanel(
            'crosseaIdeOn.slidesPreview',
            `${t.exportSlidesBtn}: ${pack.summary.filename}`,
            vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
            { enableScripts: true }
          );
          panel.webview.html = slidesHtml;
        }
        vscode.window.showInformationMessage(`${t.exportSavedToast}${savedSummary}`);
        return;
      }

      if (chosenFormat === 'pptx') {
        const pptxBuf = buildPptxBuffer({
          title: exportPayload.title,
          subtitle: exportPayload.subtitle,
          slides: exportPayload.slides,
          locale: selectedLocale,
        });
        const fileName = `${pack.slug}.pptx`;
        const fileUri = vscode.Uri.joinPath(outDirUri, fileName);
        await vscode.workspace.fs.writeFile(fileUri, pptxBuf);
        vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${fileName}`);
        return;
      }

      if (chosenFormat === 'docx') {
        const docxBuf = buildDocxBuffer({
          title: exportPayload.title,
          subtitle: exportPayload.subtitle,
          sections: exportPayload.sections,
          glossary: exportPayload.glossary,
          quiz: exportPayload.quiz,
          codeSnippet: exportPayload.codeSnippet,
          locale: selectedLocale,
        });
        const fileName = `${pack.slug}.docx`;
        const fileUri = vscode.Uri.joinPath(outDirUri, fileName);
        await vscode.workspace.fs.writeFile(fileUri, docxBuf);
        vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${fileName}`);
        return;
      }

      if (chosenFormat === 'pdf') {
        const pdfBuf = buildPdfBuffer({
          title: exportPayload.title,
          subtitle: exportPayload.subtitle,
          sections: exportPayload.sections,
          glossary: exportPayload.glossary,
          quiz: exportPayload.quiz,
          codeSnippet: exportPayload.codeSnippet,
          locale: selectedLocale,
        });
        const fileName = `${pack.slug}.pdf`;
        const fileUri = vscode.Uri.joinPath(outDirUri, fileName);
        await vscode.workspace.fs.writeFile(fileUri, pdfBuf);
        vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${fileName}`);
        return;
      }

      if (chosenFormat === 'motion_json') {
        const motionUri = vscode.Uri.joinPath(outDirUri, pack.motionJsonFilename);
        await vscode.workspace.fs.writeFile(
          motionUri,
          Buffer.from(`${JSON.stringify(pack.motionJson, null, 2)}\n`, 'utf8')
        );
        vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${pack.motionJsonFilename}`);
        return;
      }

      if (chosenFormat === 'html') {
        const htmlUri = vscode.Uri.joinPath(outDirUri, pack.htmlFilename);
        await vscode.workspace.fs.writeFile(htmlUri, Buffer.from(pack.htmlContent, 'utf8'));
        if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
          const panel = vscode.window.createWebviewPanel(
            'crosseaIdeOn.trainingPreview',
            `${t.trainingPreviewTitle}: ${pack.summary.filename}`,
            vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
            { enableScripts: true }
          );
          panel.webview.html = pack.htmlContent;
        }
        vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${pack.htmlFilename}`);
        return;
      }

      if (chosenFormat === 'mp4') {
        const motionUri = vscode.Uri.joinPath(outDirUri, pack.motionJsonFilename);
        const htmlUri = vscode.Uri.joinPath(outDirUri, pack.htmlFilename);
        const mp4Name = `${pack.slug}.mp4`;
        const mp4Uri = vscode.Uri.joinPath(outDirUri, mp4Name);
        await vscode.workspace.fs.writeFile(
          motionUri,
          Buffer.from(`${JSON.stringify(pack.motionJson, null, 2)}\n`, 'utf8')
        );
        await vscode.workspace.fs.writeFile(htmlUri, Buffer.from(pack.htmlContent, 'utf8'));

        const execSafe = (cmd, args, timeoutMs = 20000) =>
          new Promise((resolve) => {
            try {
              execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err) => resolve(!err));
            } catch {
              resolve(false);
            }
          });

        let renderedLocally = false;
        const motionFsPath = motionUri.fsPath || path.join(baseDirPath, '.crossea-training', pack.motionJsonFilename);
        const mp4FsPath = mp4Uri.fsPath || path.join(baseDirPath, '.crossea-training', mp4Name);
        const rendererCandidates = [
          path.join(baseDirPath, 'crossea-tube', 'render_motion.py'),
          path.join(baseDirPath, 'crossea-tube', 'renderer.py'),
          path.join(baseDirPath, 'crossea-tube', 'cli.py'),
        ];
        const foundRenderer = rendererCandidates.find((p) => {
          try {
            return fs.existsSync(p);
          } catch {
            return false;
          }
        });

        const isWorkspaceTrusted = vscode.workspace && vscode.workspace.isTrusted === true;
        if (foundRenderer && isWorkspaceTrusted) {
          for (const pyBin of ['python3', 'python']) {
            const ok = await execSafe(pyBin, [foundRenderer, '--input', motionFsPath, '--output', mp4FsPath], 30000);
            if (ok && fs.existsSync(mp4FsPath)) {
              renderedLocally = true;
              break;
            }
          }
        }

        // Note: Never fabricate a blank solid-color video with raw ffmpeg `color=c=0x1E4D5C`!
        // Fall through cleanly to Hub real renderer or HTML client MediaRecorder player.
        if (renderedLocally) {
          vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${mp4Name}`);
          return;
        }

        const { hasToken: hasExportToken, result: apiRes } = await executeWithFreshBearerToken((apiKey) =>
          exportToHubOfficeApi({
            hubOrigin,
            apiKey,
            payload: prepareHubExportPayload(exportPayload, 'mp4'),
          })
        );
        if (hasExportToken && apiRes) {
          if (apiRes.ok && apiRes.contentBase64) {
            await vscode.workspace.fs.writeFile(mp4Uri, Buffer.from(apiRes.contentBase64, 'base64'));
            vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${mp4Name}`);
            return;
          }
          if (apiRes.ok && (apiRes.downloadUrl || apiRes.webViewLink)) {
            const link = apiRes.downloadUrl || apiRes.webViewLink;
            await openSafeExternalUrl(link);
            vscode.window.showInformationMessage(`${t.exportSavedToast}${link}`);
            return;
          }
        }

        if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
          const panel = vscode.window.createWebviewPanel(
            'crosseaIdeOn.trainingPreview',
            `${t.trainingPreviewTitle}: ${pack.summary.filename}`,
            vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
            { enableScripts: true }
          );
          panel.webview.html = pack.htmlContent;
        }
        vscode.window.showInformationMessage(t.exportMp4FallbackToast);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.exportGoogleDoc', async (targetFormat) => {
      const { dict: t } = getMessages(selectedLocale);
      let fmt = typeof targetFormat === 'string' ? targetFormat.trim().toLowerCase() : '';
      if (!['google_docs', 'google_slides', 'google_sheets'].includes(fmt)) {
        const picked = await vscode.window.showQuickPick(
          [
            { label: 'Google Docs', description: 'Code explanation document', format: 'google_docs' },
            { label: 'Google Slides', description: '16:9 presentation deck', format: 'google_slides' },
            { label: 'Google Sheets', description: 'Structured walkthrough & glossary matrix', format: 'google_sheets' },
          ],
          { title: t.exportGooglePickerTitle }
        );
        if (!picked) return;
        fmt = picked.format;
      }
      await vscode.commands.executeCommand('crosseaIdeOn.exportTrainingFormat', fmt);
    }),

    vscode.commands.registerCommand('crosseaIdeOn.switchPreset', async (presetArg) => {
      if (presetArg && normalizePreset(presetArg, null)) {
        await applyPresetSelection(presetArg);
        return;
      }
      const { dict: t } = getMessages(selectedLocale);
      const { preset: currentPreset } = getConfig();
      const items = VALID_PRESETS.map((id) => ({
        label: getPresetLabel(id, t),
        description: id === currentPreset ? 'Active' : id,
        presetId: id,
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: t.presetTitle,
        placeHolder: getPresetLabel(currentPreset, t),
      });
      if (picked) {
        await applyPresetSelection(picked.presetId);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.applyRecommendedPreset', async () => {
      if (!detectedProject) {
        await refreshDetectedProject();
      }
      if (!detectedProject || !detectedProject.recommendedPreset) {
        vscode.window.showInformationMessage('Crossea IDE-ON: No workspace project stack detected.');
        return;
      }
      await applyPresetSelection(detectedProject.recommendedPreset);
      const { dict: t } = getMessages(selectedLocale);
      vscode.window.showInformationMessage(
        `Crossea IDE-ON: ${detectedProject.label} -> ${getPresetLabel(detectedProject.recommendedPreset, t)}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.runQuickAction', async (actionArg) => {
      const actions = getQuickActions(selectedLocale);
      if (typeof actionArg === 'string' && actionArg.trim().startsWith('/crossea ')) {
        await executeQuickActionPrompt(actionArg.trim());
        return;
      }
      const direct = actions.find((a) => a.id === actionArg);
      if (direct) {
        await executeQuickActionPrompt(direct.prompt);
        return;
      }
      const { dict: t } = getMessages(selectedLocale);
      const picked = await vscode.window.showQuickPick(
        actions.map((a) => ({ label: a.label, description: a.prompt, prompt: a.prompt })),
        { title: t.quickActionsTitle }
      );
      if (picked) {
        await executeQuickActionPrompt(picked.prompt);
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.signInBrowser', async () => {
      const { hubOrigin } = getConfig();
      const state = authStateManager.issueState();
      const uriScheme = vscode.env && vscode.env.uriScheme ? vscode.env.uriScheme : 'vscode';
      const url = buildBrowserSignInUrl({ hubOrigin, uriScheme, state });
      await vscode.env.openExternal(vscode.Uri.parse(url));
    }),

    vscode.commands.registerCommand('crosseaIdeOn.auditActiveFile', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !editor.document) {
        vscode.window.showWarningMessage('Crossea IDE-ON: Open a source file in the editor to audit.');
        return;
      }
      await auditDocument(editor.document, { includeServer: true, showToast: true });
    }),

    vscode.commands.registerCommand('crosseaIdeOn.refreshBalance', async () => {
      await refreshBalance({ notifyOnLow: false });
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (!savedKey) {
        vscode.window.showInformationMessage(
          'Crossea IDE-ON は OAuth 2.1 で接続可能です。ステータスバーに残高を常時表示するには 1クリックでサインイン または API キー（tdc_live_*）を登録してください。'
        );
      } else if (latestOverview && latestOverview.ok) {
        vscode.window.showInformationMessage(
          `Crossea 残高を更新しました: ${latestOverview.tierId.toUpperCase()} (${latestOverview.creditBalance} / ${latestOverview.monthlyCredits} cr)`
        );
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.setApiKey', async () => {
      const entered = await vscode.window.showInputBox({
        title: 'Crossea IDE-ON 統一 API キーを OS キーチェーンへ保存',
        prompt: 'hub.crossea.info で発行した tdc_live_* キーまたは OAuth 2.1 トークン（tdc_oat_*）を入力してください（設定ファイルへ平文保存しません）',
        password: true,
        ignoreFocusOut: true,
        validateInput: (val) => {
          const clean = String(val || '').trim();
          if (!isCrosseaBearerToken(clean, { minLength: 16 })) {
            return 'tdc_live_ または tdc_oat_ で始まる Crossea トークンを入力してください。';
          }
          return null;
        },
      });
      if (!entered) return;
      await storeOAuthTokens({ accessToken: entered.trim(), clearStaleMetadata: true });
      await syncAntigravityNow(entered.trim());
      didChangeEmitter.fire();
      await refreshBalance({ notifyOnLow: false });
      await refreshTeamBoard({ silent: true });
      if (latestOverview && latestOverview.ok) {
        vscode.window.showInformationMessage(
          `Crossea IDE-ON 残高表示を有効化しました（${latestOverview.tierId.toUpperCase()} / 残り ${latestOverview.creditBalance} cr）。`
        );
      } else {
        vscode.window.showWarningMessage(
          'API キーを保存しましたが残高の照会に失敗しました。キーが有効か hub.crossea.info でご確認ください。'
        );
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.clearApiKey', async () => {
      const { hubOrigin } = getConfig();
      const [storedAccessToken, storedRefreshToken, storedClientId] = await Promise.all([
        context.secrets.get(SECRET_STORAGE_KEY),
        context.secrets.get(OAUTH_REFRESH_TOKEN_SECRET_KEY),
        context.secrets.get(OAUTH_CLIENT_ID_SECRET_KEY),
      ]);

      // Best-effort RFC 7009 token revocation before clearing local secrets
      const revocations = [];
      if (isOAuthRefreshToken(storedRefreshToken)) {
        revocations.push(
          revokeOAuthToken({
            hubOrigin,
            token: storedRefreshToken,
            tokenTypeHint: 'refresh_token',
            clientId: storedClientId || '',
          })
        );
      }
      if (isOAuthAccessToken(storedAccessToken)) {
        revocations.push(
          revokeOAuthToken({
            hubOrigin,
            token: storedAccessToken,
            tokenTypeHint: 'access_token',
            clientId: storedClientId || '',
          })
        );
      }
      if (revocations.length > 0) {
        await Promise.allSettled(revocations);
      }

      await context.secrets.delete(SECRET_STORAGE_KEY);
      await clearOAuthMetadata();
      latestOverview = null;
      lastNotifiedBillingState = 'ok';
      await syncAntigravityNow('');
      didChangeEmitter.fire();
      applyStatusBar();
      vscode.window.showInformationMessage(
        selectedLocale === 'ja'
          ? 'Crossea IDE-ON からサインアウトしました（OS キーチェーンと Antigravity 接続トークンを安全に削除しました）。'
          : 'Signed out of Crossea IDE-ON (credentials cleared from OS Keychain and Antigravity).'
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.configureWorkspaceMcp', async () => {
      const folders = vscode.workspace.workspaceFolders;
      if (!folders || folders.length === 0) {
        vscode.window.showWarningMessage('ワークスペースフォルダを開いてから実行してください。');
        return;
      }
      const { endpointUrl } = getConfig();
      const vscodeDir = vscode.Uri.joinPath(folders[0].uri, '.vscode');
      const mcpJsonUri = vscode.Uri.joinPath(vscodeDir, 'mcp.json');
      await vscode.workspace.fs.createDirectory(vscodeDir);

      let existingRaw = '';
      try {
        const bytes = await vscode.workspace.fs.readFile(mcpJsonUri);
        existingRaw = Buffer.from(bytes).toString('utf8');
      } catch {
        existingRaw = '';
      }

      let mergedContent;
      try {
        mergedContent = mergeWorkspaceMcpConfig(existingRaw, endpointUrl);
      } catch {
        vscode.window.showErrorMessage('既存の .vscode/mcp.json の JSON 形式が不正なため自動追記を中止しました。');
        return;
      }

      await vscode.workspace.fs.writeFile(mcpJsonUri, Buffer.from(mergedContent, 'utf8'));
      const doc = await vscode.workspace.openTextDocument(mcpJsonUri);
      await vscode.window.showTextDocument(doc);
      vscode.window.showInformationMessage('Crossea IDE-ON の接続設定を .vscode/mcp.json へ登録しました。');
    }),

    vscode.commands.registerCommand('crosseaIdeOn.openQuickMenu', async () => {
      const { hubOrigin } = getConfig();
      const urls = buildPortalUrls(hubOrigin);
      const hasKey = Boolean(await context.secrets.get(SECRET_STORAGE_KEY));
      const items = [
        {
          label: '$(shield) 開いているファイルを即時診断（セキュリティ・スマホMASVS・XSS・C++/C#）',
          description: 'Problems パネルに即時反映 + 電球クイック修正',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.auditActiveFile'),
        },
        {
          label: '$(zap) クイックアクションを実行（セキュリティ / UI・スマホUX / QA / WBS / アプリ雛形）',
          description: '1クリックで /crossea コマンドをコピー＆チャット起動',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.runQuickAction'),
        },
        {
          label: '$(mortar-board) トレーニング解説HTML＋Motion JSONを作成（OFF時も実行可）',
          description: '.crossea-training/ へ保存 + ライブプレビュー起動',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.generateTrainingPack'),
        },
        {
          label: '$(database) Crossea DB 解説パックを作成（Wiremap / Drift / Rules / SQL移行）',
          description: 'Crossea DB の出力から HTML 教材 + Motion JSON を生成（OFF時も実行可）',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.generateDbTrainingPack'),
        },
        {
          label: '$(lightbulb) 想像⇒企画コーチ（8要素診断＋非コード実務ガイド・OFF時も実行可）',
          description: 'バイブコーディング前に企画の不足要素と進め方を診断',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.runIdeationCoach'),
        },
        {
          label: '$(notebook) 今回の開発まとめ総合レポートを作成（複数ファイル対応・OFF時も実行可）',
          description: '選択中の焦点で企画・意思決定・変更ファイル・QAを1冊に統合',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.compileSessionReport'),
        },
        {
          label: '$(file-pdf) マルチ形式エクスポート（Slides / Word .docx / PowerPoint .pptx / PDF / MP4）',
          description: '.crossea-training/ へ高速出力（<15ms ゼロ依存生成）',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.exportTrainingFormat'),
        },
        {
          label: '$(cloud-upload) Google Docs / Slides / Sheets へ即時出力',
          description: 'Crossea Hub 経由で1–2秒変換＆ブラウザで開く',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.exportGoogleDoc'),
        },
        {
          label: '$(terminal) 全42カスタムコマンド検索（PC言語 ///・*** 註釈コピー）',
          description: '8ジャンル42コマンドを QuickPick から1クリックコピー',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.openCommandPalette'),
        },
        {
          label: '$(tag) クーポンコードを適用（クレジット付与・割引反映）',
          description: 'POST /api/v1/ide-on/coupons/redeem + 残高即時更新',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.redeemCoupon'),
        },
        {
          label: '$(sliders) モード・プリセットを切り替え（クラウド双方向同期）',
          description: 'Balanced / Web Craft / Mobile App / Native & Game / AI Gemini 4',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.switchPreset'),
        },
        {
          label: '$(globe) IDE-ON 接続ハブを開く（5工程トグル・定番コース・スマホ＆Native/Game対応）',
          description: urls.setupHubUrl,
          action: () => vscode.commands.executeCommand('crosseaIdeOn.openSetupHub'),
        },
        {
          label: '$(credit-card) 料金プラン・追加クレジット購入（IDE 再起動なしで即再開）',
          description: urls.pricingUrl,
          action: () => vscode.commands.executeCommand('crosseaIdeOn.openPricing'),
        },
        {
          label: '$(book) 導入・ダウンロードガイドを見る',
          description: urls.guideUrl,
          action: () => vscode.commands.executeCommand('crosseaIdeOn.openGuide'),
        },
        {
          label: '$(file-code) 現在のワークスペースへ .vscode/mcp.json を自動設定',
          description: 'OAuth 2.1 リモート MCP 構成を追記',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.configureWorkspaceMcp'),
        },
      ];
      if (!hasKey) {
        items.unshift({
          label: '$(sign-in) 1クリック OAuth サインイン（Antigravity 自動接続・コード入力不要）',
          description: 'ブラウザ承認だけで即利用開始',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.signInBrowser'),
        });
        items.push({
          label: '$(key) API キーを手動で保存（OS キーチェーン）',
          description: '任意設定（未設定でも OAuth 2.1 で利用可能）',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.setApiKey'),
        });
      } else {
        items.push({
          label: '$(refresh) クレジット残高・設定同期・履歴を今すぐ更新',
          description: '最新の残高・プリセット・直近5件の履歴を取得',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.refreshBalance'),
        });
        items.push({
          label: '$(trash) 保存済み API キーを削除',
          description: 'OS キーチェーンから削除',
          action: () => vscode.commands.executeCommand('crosseaIdeOn.clearApiKey'),
        });
      }

      const selected = await vscode.window.showQuickPick(items, {
        title: 'Crossea IDE-ON — 統合 MCP ゲートウェイ＆課金管理',
        placeHolder: '操作を選択してください',
      });
      if (selected) {
        await selected.action();
      }
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamSendChat', async (textArg) => {
      let text = typeof textArg === 'string' ? textArg.trim() : '';
      if (!text) {
        const entered = await vscode.window.showInputBox({
          title: 'Crossea Team: Send Message',
          prompt: 'チームチャットへ送信するメッセージを入力（Zero-Secret 自動検査）',
          ignoreFocusOut: true,
        });
        if (!entered) return;
        text = entered.trim();
      }
      if (containsRawSecretForTeam(text)) {
        vscode.window.showErrorMessage(
          'Zero-Secret Guard: APIキー・トークン・秘密鍵が含まれているため送信を遮断しました。'
        );
        return;
      }
      const parsedChat = parseCrosseaChatCommand(text);
      const masked = parsedChat.isChatCommand ? parsedChat.formattedText : parsedChat.message;
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      teamProgressChannel.appendLine(
        formatTeamTerminalLine({
          kind: 'chat_message',
          actorDisplayName: selfMemberId,
          summary: parsedChat.isChatCommand
            ? `[Google Chat 連動] ${masked}`
            : masked,
        })
      );
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_post_chat_message',
          args: {
            projectId,
            threadId: 'general',
            channel: 'internal',
            senderMemberId: selfMemberId,
            text: masked,
            syncToGoogleChat: Boolean(parsedChat.isChatCommand),
          },
        });
        if (res.ok) {
          teamState.lastNotice = 'チームチャットへ送信しました（Cloud 同期済み）';
          await refreshTeamBoard({ silent: true });
          return;
        }
        const errText = formatTeamApiError(res, 'チームチャット送信失敗');
        teamState.lastNotice = errText;
        await renderSidebar();
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      const localRes = appendLocalTeamChat(teamState, { senderDisplayName: 'Me', text: masked });
      teamState = { ...localRes.state, lastNotice: 'ローカルチームチャットへ記録しました' };
      await renderSidebar();
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamShareSelection', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !editor.document) {
        vscode.window.showWarningMessage('Crossea Team: 共有するファイルを開いてから実行してください。');
        return;
      }
      const folders = vscode.workspace.workspaceFolders || [];
      const resolvedMulti = !editor.document.isUntitled
        ? resolveMultiRootTeamPath(editor.document.fileName, folders)
        : {
            relativePath: normalizeTeamRelativePath(path.basename(editor.document.fileName || 'untitled.txt')),
            folderName: '',
            folderFsPath: getWorkspaceBaseDirUri(editor.document.fileName).baseDirUri.fsPath,
          };
      const rel = resolvedMulti.relativePath;
      const sel = editor.selection;
      const startLine = (sel?.start?.line ?? 0) + 1;
      const endLine = (sel?.end?.line ?? 0) + 1;
      const selectedText = sel && !sel.isEmpty
        ? editor.document.getText(sel)
        : editor.document.lineAt(Math.max(0, startLine - 1)).text;
      const gitCtx = await getLocalGitContext(
        resolvedMulti.folderFsPath || getWorkspaceBaseDirUri(editor.document.fileName).baseDirUri.fsPath
      );
      const codeRef = buildMaskedCodeRef({
        filePath: rel,
        startLine,
        endLine,
        selectedText,
        branch: gitCtx.branch,
      });
      const summaryText = `コード行共有: ${codeRef.filePath}:L${codeRef.startLine}-L${codeRef.endLine}${codeRef.redactionsCount > 0 ? ` (Zero-Secret/PII ${codeRef.redactionsCount}件自動マスク済み)` : ''}`;
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_post_chat_message',
          args: {
            projectId,
            threadId: 'code-review',
            channel: 'internal',
            senderMemberId: selfMemberId,
            text: summaryText,
            codeRef: {
              filePath: codeRef.filePath,
              startLine: codeRef.startLine,
              endLine: codeRef.endLine,
              branch: codeRef.branch,
              snippet: codeRef.snippet,
            },
          },
        });
        if (res.ok) {
          teamState.lastNotice = `共有完了: ${codeRef.filePath}:L${codeRef.startLine}-L${codeRef.endLine}`;
          await refreshTeamBoard({ silent: true });
          vscode.window.showInformationMessage(`Crossea Team: ${summaryText}`);
          return;
        }
        const errText = formatTeamApiError(res, 'コード行共有失敗');
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      const localRes = appendLocalTeamChat(teamState, {
        senderDisplayName: 'Me',
        text: summaryText,
        codeRef,
      });
      teamState = { ...localRes.state, lastNotice: `マスク共有完了: ${codeRef.filePath}:L${codeRef.startLine}` };
      await renderSidebar();
      vscode.window.showInformationMessage(`Crossea Team: ${summaryText}`);
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamSyncDrive', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const { baseDirUri } = getWorkspaceBaseDirUri('');
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        // C-3 & Plan A: Compute real SHA-256 localFiles across single or multi-root workspace folders
        const folders = vscode.workspace.workspaceFolders || [];
        const localFiles = teamState.selectedFolderPath
          ? collectLocalDriveManifestFiles(teamState.selectedFolderPath)
          : folders.length > 1
            ? collectMultiRootDriveManifestFiles(folders)
            : collectLocalDriveManifestFiles(baseDirUri.fsPath);
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_sync_drive_manifest',
          args: {
            projectId,
            actorMemberId: selfMemberId,
            localFiles,
          },
        });
        if (res.ok) {
          const s = res.data?.summary || {};
          if (res.data?.failClosedBlocked && res.data?.failClosedReason) {
            teamState.lastNotice = `Drive同期保護 (Fail-Closed): ${res.data.failClosedReason}`;
            await refreshTeamBoard({ silent: true });
            vscode.window.showWarningMessage(`Crossea Team: ${teamState.lastNotice}`);
            return;
          }
          teamState.lastNotice = `Drive同期完了 (ローカル:${localFiles.length} / 取得:${s.pullCount || 0} / 送信:${s.pushCount || 0} / 競合:${s.conflictCount || 0})`;
          await refreshTeamBoard({ silent: true });
          vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          return;
        }
        const errText = formatTeamApiError(res, 'Drive同期失敗');
        teamState.lastNotice = errText;
        await renderSidebar();
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      await executeQuickActionPrompt(
        `/crossea ctm_sync_drive_manifest を使ってプロジェクト ${projectId} の Google Drive SHA-256 差分同期と競合チェックを実行してください`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamResolveConflicts', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_resolve_merge_conflict',
          args: { projectId, action: 'list', actorMemberId: selfMemberId },
        });
        if (!res.ok || !res.data) {
          const errText = formatTeamApiError(res, '競合一覧の取得に失敗');
          vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
          return;
        }
        const pendingList = Array.isArray(res.data.conflicts)
          ? res.data.conflicts.filter((c) => c.status === 'pending_resolution')
          : [];
        const snapshots = Array.isArray(res.data.snapshots) ? res.data.snapshots : [];
        teamState.pendingConflicts = pendingList;
        teamState.lastNotice = `未解決競合: ${pendingList.length} 件 / スナップショット: ${snapshots.length} 件`;
        await renderSidebar();

        // M-5: Interactive QuickPick for conflict resolution, 1-click rollback, and active-file Git conflict AI explainer
        const pickItems = [
          ...pendingList.map((c) => ({
            label: `$(warning) 競合解決: ${c.targetId} (${c.kind})`,
            description: `ID: ${c.conflictId} / ${(c.conflictingFields || []).length} 件`,
            kind: 'conflict',
            conflict: c,
          })),
          ...snapshots.slice(0, 10).map((s) => ({
            label: `$(history) 1クリックロールバック: ${s.docId} (v${s.version})`,
            description: `${s.snapshotId} — ${s.reason || ''}`,
            kind: 'rollback',
            snapshot: s,
          })),
          {
            label: '$(sparkle) 現在ファイルの Git 衝突マーカーを AI 解説 (ctm_explain_code_conflict)',
            description: 'Zero-Secret 自動マスク付き意味的衝突解説',
            kind: 'explain_git',
          },
        ];

        const chosen = await vscode.window.showQuickPick(pickItems, {
          title: `Crossea Team: 競合解決・ロールバック (${projectId})`,
          placeHolder: teamState.lastNotice,
        });
        if (!chosen) return;

        if (chosen.kind === 'conflict') {
          const strategy = await vscode.window.showQuickPick(
            [
              { label: 'ours（自分の変更を採用）', choice: 'ours' },
              { label: 'theirs（相手 / Drive 側の変更を採用）', choice: 'theirs' },
              { label: 'base（マージ前の基準値に戻す）', choice: 'base' },
            ],
            { title: `解決方針を選択: ${chosen.conflict.targetId}` }
          );
          if (!strategy) return;
          const fields = Array.isArray(chosen.conflict.conflictingFields)
            ? chosen.conflict.conflictingFields
            : [{ fieldPath: chosen.conflict.targetId }];
          const resolveRes = await invokeHubTeamActionFresh({
            toolName: 'ctm_resolve_merge_conflict',
            args: {
              projectId,
              action: 'resolve',
              conflictId: chosen.conflict.conflictId,
              actorMemberId: selfMemberId,
              resolutions: fields.map((f) => ({ fieldPath: f.fieldPath, choice: strategy.choice })),
            },
          });
          if (resolveRes.ok) {
            teamState.lastNotice = `競合 ${chosen.conflict.targetId} を '${strategy.choice}' で解決しました`;
            await refreshTeamBoard({ silent: true });
            vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          } else {
            vscode.window.showWarningMessage(`Crossea Team: ${formatTeamApiError(resolveRes, '競合解決失敗')}`);
          }
          return;
        }

        if (chosen.kind === 'rollback') {
          const rbRes = await invokeHubTeamActionFresh({
            toolName: 'ctm_resolve_merge_conflict',
            args: {
              projectId,
              action: 'rollback',
              snapshotId: chosen.snapshot.snapshotId,
              actorMemberId: selfMemberId,
            },
          });
          if (rbRes.ok) {
            teamState.lastNotice = `スナップショット ${chosen.snapshot.snapshotId} へロールバック完了`;
            await refreshTeamBoard({ silent: true });
            vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          } else {
            vscode.window.showWarningMessage(`Crossea Team: ${formatTeamApiError(rbRes, 'ロールバック失敗')}`);
          }
          return;
        }

        if (chosen.kind === 'explain_git') {
          const editor = vscode.window.activeTextEditor;
          if (!editor || !editor.document) {
            vscode.window.showWarningMessage('Crossea Team: 衝突ファイルをエディタで開いてから実行してください。');
            return;
          }
          const folders = vscode.workspace.workspaceFolders || [];
          const rel = !editor.document.isUntitled
            ? resolveMultiRootTeamPath(editor.document.fileName, folders).relativePath
            : normalizeTeamRelativePath(path.basename(editor.document.fileName || 'untitled.txt'));
          const safeCode = redactSnippetForTeam(editor.document.getText(), { maxChars: 24000 }).masked;
          const expRes = await invokeHubTeamActionFresh({
            toolName: 'ctm_explain_code_conflict',
            args: { projectId, filePath: rel, conflictedCode: safeCode, allowAi: true },
          });
          if (expRes.ok && expRes.data) {
            const summary = String(expRes.data.summary || '衝突解析完了');
            const detail = expRes.data.aiExplanation ? `\n\n${expRes.data.aiExplanation}` : '';
            teamState.lastNotice = summary;
            await renderSidebar();
            vscode.window.showInformationMessage(`Crossea Team: ${summary}${detail.slice(0, 240)}`);
          } else {
            vscode.window.showWarningMessage(`Crossea Team: ${formatTeamApiError(expRes, '衝突解説失敗')}`);
          }
          return;
        }
        return;
      }
      await executeQuickActionPrompt(
        `/crossea ctm_resolve_merge_conflict でプロジェクト ${projectId} の未解決マージ競合とロールバック候補を確認してください`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamOnboardEnv', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const folders = vscode.workspace.workspaceFolders || [];
      const envParts = [];
      const targetFolders = folders.length > 0 ? folders : [{ name: '', uri: baseDirUri }];
      for (const f of targetFolders) {
        try {
          const envUri = vscode.Uri.joinPath(f.uri, '.env.example');
          const raw = await vscode.workspace.fs.readFile(envUri);
          // H-8: Scrub any accidental secrets on the client BEFORE transmitting over network to Hub
          const scrubbed = sanitizeEnvExampleForTeam(Buffer.from(raw).toString('utf8')).sanitized;
          if (scrubbed.trim()) {
            envParts.push(targetFolders.length > 1 ? `# === ${f.name || 'repo'} ===\n${scrubbed}` : scrubbed);
          }
        } catch {
          // Folder has no .env.example
        }
      }
      const envExampleContent = envParts.join('\n\n');
      if (savedKey) {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_onboard_member_env',
          args: {
            projectId,
            memberId: selfMemberId,
            autoRegisterIfMissing: true,
            envExampleContent,
          },
        });
        if (res.ok && res.data?.envSetupGuide?.markdownGuide) {
          const outUri = vscode.Uri.joinPath(baseDirUri, '.crossea-training', 'team-onboarding-guide.md');
          await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(baseDirUri, '.crossea-training'));
          await vscode.workspace.fs.writeFile(
            outUri,
            Buffer.from(String(res.data.envSetupGuide.markdownGuide), 'utf8')
          );
          teamState.lastNotice = 'Zero-Secret オンボーディングガイドを生成しました';
          await renderSidebar();
          // M-5: Offer 1-click open file option
          const picked = await vscode.window.showInformationMessage(
            'Crossea Team: .crossea-training/team-onboarding-guide.md を生成しました。',
            'ファイルを開く'
          );
          if (picked === 'ファイルを開く') {
            const doc = await vscode.workspace.openTextDocument(outUri);
            await vscode.window.showTextDocument(doc);
          }
          return;
        }
        const errText = formatTeamApiError(res, 'オンボーディング生成失敗');
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      await executeQuickActionPrompt(
        `/crossea ctm_onboard_member_env でプロジェクト ${projectId} のメンバー向け Google Drive 同期＆Zero-Secret 環境構築ガイドを作成してください`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamOverlapRadar', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const { baseDirUri } = getWorkspaceBaseDirUri('');
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        // M-5 & Plan A: Feed real local Git branches + modified files across single or multi-root workspace folders
        const folders = vscode.workspace.workspaceFolders || [];
        const scanTargets = folders.length > 0 ? folders : [{ name: '', uri: baseDirUri }];
        const branches = [];
        const branchLabels = [];
        for (const f of scanTargets) {
          const fRoot = f && f.uri && f.uri.fsPath ? f.uri.fsPath : '';
          if (!fRoot) continue;
          const gitCtx = await getLocalGitContext(fRoot);
          const fName = String((f && f.name) || path.basename(fRoot)).replace(/[^A-Za-z0-9._-]/g, '-');
          branchLabels.push(scanTargets.length > 1 ? `${fName}:${gitCtx.branch}` : gitCtx.branch);
          if (gitCtx.changedPaths.length > 0) {
            const prefixedPaths =
              scanTargets.length > 1
                ? gitCtx.changedPaths.map((p) => normalizeTeamRelativePath(`${fName}/${p}`))
                : gitCtx.changedPaths;
            branches.push({
              branch: scanTargets.length > 1 ? `${fName}/${gitCtx.branch}` : gitCtx.branch,
              memberId: selfMemberId,
              changedPaths: prefixedPaths,
            });
          }
        }
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_forecast_branch_overlap',
          args: { projectId, branches },
        });
        if (res.ok && res.data) {
          teamState.lastNotice = `Overlap Radar (${branchLabels.join(', ') || 'main'}): リスク ${String(res.data.overallRisk || 'low').toUpperCase()} (${Number(res.data.overlapCount || 0)} 件)`;
          await renderSidebar();
          vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          return;
        }
        const errText = formatTeamApiError(res, 'Overlap Radar 実行失敗');
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      await executeQuickActionPrompt(
        `/crossea ctm_forecast_branch_overlap でプロジェクト ${projectId} のブランチ衝突予報（Overlap Radar）を実行してください`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamGenerateHandoff', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_generate_standup_and_handoff',
          args: { projectId, mode: 'handoff', memberId: selfMemberId },
        });
        if (res.ok && res.data?.markdown) {
          const { baseDirUri } = getWorkspaceBaseDirUri('');
          const outDir = vscode.Uri.joinPath(baseDirUri, '.crossea-training');
          await vscode.workspace.fs.createDirectory(outDir);
          const outUri = vscode.Uri.joinPath(outDir, 'team-handoff-pack.md');
          await vscode.workspace.fs.writeFile(outUri, Buffer.from(String(res.data.markdown), 'utf8'));
          teamState.lastNotice = '作業終了ハンドオフパックを保存しました';
          await renderSidebar();
          const picked = await vscode.window.showInformationMessage(
            'Crossea Team: .crossea-training/team-handoff-pack.md を保存しました。',
            'ファイルを開く'
          );
          if (picked === 'ファイルを開く') {
            const doc = await vscode.workspace.openTextDocument(outUri);
            await vscode.window.showTextDocument(doc);
          }
          return;
        }
        const errText = formatTeamApiError(res, 'ハンドオフ生成失敗');
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      await executeQuickActionPrompt(
        `/crossea ctm_generate_standup_and_handoff でプロジェクト ${projectId} の作業終了ハンドオフパックを作成してください`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamRequestSosHelp', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const summary = await vscode.window.showInputBox({
        title: 'Crossea Team: SOS Help Routing',
        prompt: '詰まっている課題・必要なスキルを入力してください（スキル＆負荷ベースで最適候補を自動推薦）',
        ignoreFocusOut: true,
      });
      if (!summary) return;
      if (containsRawSecretForTeam(summary)) {
        vscode.window.showErrorMessage('Zero-Secret Guard: 秘密情報が含まれているため中止しました。');
        return;
      }
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (savedKey) {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_route_sos_help',
          args: { projectId, requesterMemberId: selfMemberId, summary },
        });
        if (res.ok && res.data) {
          const rec = res.data.recommendedHelper;
          teamState.lastNotice = rec
            ? `SOS推薦: ${rec.displayName} (${rec.role} / score:${rec.routingScore})`
            : 'SOS ルーティング候補なし';
          await renderSidebar();
          vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          return;
        }
        const errText = formatTeamApiError(res, 'SOS ヘルプ探索失敗');
        vscode.window.showWarningMessage(`Crossea Team: ${errText}`);
        return;
      }
      await executeQuickActionPrompt(
        `/crossea ctm_route_sos_help でプロジェクト ${projectId} の SOS ヘルプ候補を検索してください: ${redactSnippetForTeam(summary).masked}`
      );
    }),

    vscode.commands.registerCommand('crosseaIdeOn.teamLinkProjects', async () => {
      const projectId = resolveTeamProjectId();
      const selfMemberId = resolveCurrentTeamMemberId();
      const actionPick = await vscode.window.showQuickPick(
        [
          {
            label: '1. 他プロジェクトを横断リンク（親⇄子 / 対等連動）',
            description: '例: shotengai-dx ⇄ tokyo001（契約変更自動通知＆共有スレッド）',
            action: 'link',
          },
          {
            label: '2. 横断プロジェクトレーダーを表示（Cross-Board）',
            description: '連動中の全プロジェクトのプレゼンス・未合意契約・共有スレッドを一覧確認',
            action: 'cross_board',
          },
          {
            label: '3. 横断共有スレッドへメッセージ投稿',
            description: 'リンク先プロジェクトとリアルタイム同期される社内専用スレッドへ投稿',
            action: 'cross_chat',
          },
          {
            label: '4. 統合プロジェクト ID を設定（案A：複数リポを 1 プロジェクト化）',
            description: `現在: ${projectId}（crosseaIdeOn.teamProjectId を設定）`,
            action: 'set_unified_id',
          },
        ],
        { title: `Crossea Team 横断プロジェクト管理 (${projectId})`, ignoreFocusOut: true }
      );
      if (!actionPick) return;

      if (actionPick.action === 'set_unified_id') {
        const nextId = await vscode.window.showInputBox({
          title: '統合プロジェクト ID（crosseaIdeOn.teamProjectId）',
          prompt: '複数フォルダ／ウィンドウで統一したい projectId を入力（空欄でフォルダ名自動判定に戻す）',
          value: getConfig().teamProjectId || projectId,
          ignoreFocusOut: true,
        });
        if (nextId === undefined) return;
        const cleanId = nextId.trim().replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
        await vscode.workspace
          .getConfiguration('crosseaIdeOn')
          .update('teamProjectId', cleanId, vscode.ConfigurationTarget.Workspace);
        teamState.lastNotice = cleanId
          ? `統合プロジェクト ID を '${cleanId}' に設定しました`
          : '統合プロジェクト ID を自動判定に戻しました';
        await refreshTeamBoard({ silent: true });
        vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
        return;
      }

      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (!savedKey) {
        vscode.window.showWarningMessage('Crossea Team: 横断プロジェクト管理にはサインイン（APIキー設定）が必要です。');
        return;
      }

      if (actionPick.action === 'link') {
        const targetProjectId = await vscode.window.showInputBox({
          title: '横断リンク先プロジェクト ID',
          prompt: 'リンクする相手プロジェクト ID（例: tokyo001 や shotengai-dx）を入力してください',
          ignoreFocusOut: true,
        });
        if (!targetProjectId || !targetProjectId.trim()) return;
        const relPick = await vscode.window.showQuickPick(
          [
            { label: 'parent_child', description: '親（プラットフォーム本体）→ 子（地域サイト等・契約変更を子へ自動通知）' },
            { label: 'peer_sync', description: '対等連動（双方向に契約変更を自動通知）' },
            { label: 'dependency', description: '依存関係リンク' },
          ],
          { title: 'プロジェクト間の関係種別を選択', ignoreFocusOut: true }
        );
        if (!relPick) return;
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_manage_project_links',
          args: {
            projectId,
            action: 'link',
            targetProjectId: targetProjectId.trim(),
            relation: relPick.label,
            broadcastContracts: true,
            sharePresenceRadar: true,
            actorMemberId: selfMemberId,
          },
        });
        if (res.ok && res.data?.link) {
          teamState.lastNotice = `横断リンク完了: ${projectId} ⇄ ${res.data.link.targetProjectId} (thread: ${res.data.link.sharedThreadId})`;
          await refreshTeamBoard({ silent: true });
          vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          return;
        }
        vscode.window.showWarningMessage(`Crossea Team: ${formatTeamApiError(res, '横断リンク失敗')}`);
        return;
      }

      if (actionPick.action === 'cross_board') {
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_manage_project_links',
          args: { projectId, action: 'cross_board', actorMemberId: selfMemberId },
        });
        if (res.ok && res.data) {
          const projs = Array.isArray(res.data.projects) ? res.data.projects : [];
          const summaryLines = projs.map(
            (p) => `${p.projectId}(${p.relation}): 編集中${p.activePresenceCount} / 未合意契約${p.openContractCount} / 競合${p.pendingConflictCount}`
          );
          teamState.lastNotice = `横断レーダー (${projs.length}PJ): ${summaryLines.join(' | ')}`;
          await refreshTeamBoard({ silent: true });
          vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          return;
        }
        vscode.window.showWarningMessage(`Crossea Team: ${formatTeamApiError(res, '横断レーダー取得失敗')}`);
        return;
      }

      if (actionPick.action === 'cross_chat') {
        const linked = Array.isArray(teamState.linkedProjects) ? teamState.linkedProjects : [];
        let targetPid = '';
        if (linked.length > 0) {
          const pick = await vscode.window.showQuickPick(
            linked.map((lp) => ({ label: lp.projectId, description: `thread: ${lp.sharedThreadId}` })),
            { title: '横断共有スレッドの相手プロジェクトを選択', ignoreFocusOut: true }
          );
          if (!pick) return;
          targetPid = pick.label;
        } else {
          const entered = await vscode.window.showInputBox({
            title: '相手プロジェクト ID',
            prompt: 'リンク済みの相手プロジェクト ID を入力してください',
            ignoreFocusOut: true,
          });
          if (!entered || !entered.trim()) return;
          targetPid = entered.trim();
        }
        const rawText = await vscode.window.showInputBox({
          title: `横断チャット送信 (${projectId} ⇄ ${targetPid})`,
          prompt: '社内横断スレッドへ送信するメッセージ（Zero-Secret 自動検査）',
          ignoreFocusOut: true,
        });
        if (!rawText || !rawText.trim()) return;
        if (containsRawSecretForTeam(rawText)) {
          vscode.window.showErrorMessage('Zero-Secret Guard: 秘密情報が含まれているため送信を遮断しました。');
          return;
        }
        const res = await invokeHubTeamActionFresh({
          toolName: 'ctm_post_chat_message',
          args: {
            projectId,
            targetProjectId: targetPid,
            channel: 'internal',
            senderMemberId: selfMemberId,
            text: redactSnippetForTeam(rawText, { maxChars: 1200 }).masked,
          },
        });
        if (res.ok) {
          teamState.lastNotice = `横断スレッドへ送信しました (${projectId} ⇄ ${targetPid})`;
          await refreshTeamBoard({ silent: true });
          vscode.window.showInformationMessage(`Crossea Team: ${teamState.lastNotice}`);
          return;
        }
        vscode.window.showWarningMessage(`Crossea Team: ${formatTeamApiError(res, '横断チャット送信失敗')}`);
      }
    }),

    vscode.commands.registerCommand('crossea.hitlApprovals', async () => {
      const workspaceDirs = (vscode.workspace.workspaceFolders || [])
        .map((f) => f.uri && f.uri.fsPath)
        .filter(Boolean);
      const pending = listApprovalReceipts({ workspaceDirs });
      if (pending.length === 0) {
        vscode.window.showInformationMessage(
          'Crossea HITL: 承認待ちのレシートはありません（.crossea-db / .crossea-ftp / ~/.crossea/approvals）。'
        );
        return;
      }
      const picked = await vscode.window.showQuickPick(
        pending.map((r) => formatApprovalQuickPickItem(r)),
        {
          title: `Crossea IDE-ON: 1-Tap HITL Approvals (${pending.length} pending)`,
          placeHolder: '承認または却下する実行計画レシートを選択してください',
          ignoreFocusOut: true,
        }
      );
      if (!picked || !picked.receipt) return;
      const r = picked.receipt;
      const choice = await vscode.window.showInformationMessage(
        `[${r.riskLevel.toUpperCase()}] ${r.source} (${r.action}${r.target ? ` -> ${r.target}` : ''}): ${r.summary}`,
        { modal: true },
        'Approve (1-Tap)',
        'Reject'
      );
      if (choice !== 'Approve (1-Tap)' && choice !== 'Reject') return;
      const decision = choice === 'Approve (1-Tap)' ? 'approved' : 'rejected';
      const actor = resolveCurrentTeamMemberId();
      const res = decideApprovalReceipt(r.filePath, { decision, actor });
      if (!res.ok) {
        vscode.window.showErrorMessage(`Crossea HITL: 処理失敗 (${res.error}) — ${res.message || ''}`);
        return;
      }
      vscode.window.showInformationMessage(
        `Crossea HITL: レシート ${r.receiptId} を ${decision.toUpperCase()} として記録しました（0o600 原子更新）。`
      );
    }),

    vscode.commands.registerCommand('crossea.runSlashSkill', async (prefilledSlash) => {
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const workspaceDir = baseDirUri && baseDirUri.fsPath ? baseDirUri.fsPath : '';
      const skills = loadSlashSkills(workspaceDir);
      let chosen = null;
      if (typeof prefilledSlash === 'string' && prefilledSlash.trim()) {
        chosen = skills.find((s) => s.slash === prefilledSlash.trim().toLowerCase()) || null;
      }
      if (!chosen) {
        const pick = await vscode.window.showQuickPick(
          skills.map((s) => ({
            label: `${s.slash} — ${s.title}`,
            description: `[${s.source}] ${s.category}`,
            detail: s.description || s.prompt.slice(0, 140),
            skill: s,
          })),
          {
            title: 'Crossea IDE-ON: 1-Click Slash Skills',
            placeHolder: '実行するスラッシュスキルを選択してください',
            ignoreFocusOut: true,
          }
        );
        if (!pick || !pick.skill) return;
        chosen = pick.skill;
      }
      const activeFile = editor?.document?.fileName
        ? path.relative(workspaceDir || process.cwd(), editor.document.fileName) || path.basename(editor.document.fileName)
        : '';
      const selection =
        editor && editor.selection && !editor.selection.isEmpty
          ? editor.document.getText(editor.selection).slice(0, 1000)
          : '';
      const expanded = expandSkillPrompt(chosen, {
        activeFile,
        selection,
        workspaceName: projectName,
      });
      await executeQuickActionPrompt(expanded);
    }),

    vscode.commands.registerCommand('crossea.saveSlashSkill', async () => {
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const workspaceDir = baseDirUri && baseDirUri.fsPath ? baseDirUri.fsPath : '';
      if (!workspaceDir) {
        vscode.window.showWarningMessage('Crossea Slash Skills: ワークスペースフォルダを開いてから保存してください。');
        return;
      }
      const slash = await vscode.window.showInputBox({
        title: 'Save Custom Slash Skill (1/3)',
        prompt: 'スラッシュコマンド名を入力してください（例: /release-check）',
        placeHolder: '/release-check',
        ignoreFocusOut: true,
      });
      if (!slash) return;
      const title = await vscode.window.showInputBox({
        title: 'Save Custom Slash Skill (2/3)',
        prompt: 'スキルの表示タイトルを入力してください',
        value: slash.replace(/^\//, ''),
        ignoreFocusOut: true,
      });
      if (title === undefined) return;
      const prompt = await vscode.window.showInputBox({
        title: 'Save Custom Slash Skill (3/3)',
        prompt: 'プロンプト本文（{{file}}, {{selection}}, {{workspace}} が使えます）',
        placeHolder: '/crossea {{file}} のリリース前チェックを実行してください',
        ignoreFocusOut: true,
      });
      if (!prompt) return;
      const res = saveSlashSkill(workspaceDir, { slash, title, prompt });
      if (!res.ok) {
        vscode.window.showErrorMessage(`Crossea Slash Skills: 保存失敗 (${res.error}) — ${res.message || ''}`);
        return;
      }
      vscode.window.showInformationMessage(
        `Crossea Slash Skills: ${res.skill.slash} を .crossea/skills.json へ保存しました（全 ${res.totalSkills} 件）。`
      );
    }),

    vscode.commands.registerCommand('crossea.importContextPreferences', async () => {
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const workspaceDir = baseDirUri && baseDirUri.fsPath ? baseDirUri.fsPath : '';
      if (!workspaceDir) {
        vscode.window.showWarningMessage('Crossea Context Import: ワークスペースフォルダを開いてから実行してください。');
        return;
      }
      const res = importWorkspaceContextPreferences(workspaceDir, { workspaceName: projectName });
      if (!res.ok) {
        vscode.window.showErrorMessage(`Crossea Context Import: 取り込み失敗 — ${res.message || res.error}`);
        return;
      }
      const s = res.profile.summary;
      const choice = await vscode.window.showInformationMessage(
        `Crossea Context Import: ${s.sourceCount} ファイルから ${s.totalRules} ルール（セキュリティ ${s.securityRules} / デザイン色 ${s.designColors}）を .crossea/project-profile.json へ取り込みました。`,
        'ファイルを開く'
      );
      if (choice === 'ファイルを開く') {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(res.profilePath));
        await vscode.window.showTextDocument(doc);
      }
    }),

    vscode.commands.registerCommand('crossea.applyBuildStandards', async () => {
      const editor = vscode.window.activeTextEditor;
      const { baseDirUri } = getWorkspaceBaseDirUri(editor?.document?.fileName || '');
      const workspaceDir = baseDirUri && baseDirUri.fsPath ? baseDirUri.fsPath : '';
      if (!workspaceDir) {
        vscode.window.showWarningMessage(
          'Crossea Build Standards: ワークスペースフォルダを開いてから実行してください。'
        );
        return;
      }
      const { bearerToken: savedKey } = await getFreshBearerToken();
      const { hubOrigin } = getConfig();
      const blueprint = await fetchOrBuildTargetStandards({
        workspaceRoot: workspaceDir,
        hubOrigin,
        bearerToken: savedKey || '',
      });
      const applied = applyBuildStandardsToWorkspace(workspaceDir, blueprint, {
        updateAgentsMd: false,
      });
      const modeLabel = applied.source === 'hub_live' ? 'Hub Live SSOT' : 'Offline Fallback';
      const choice = await vscode.window.showInformationMessage(
        `Crossea Build Standards (${modeLabel}): ${applied.projectType} / ${applied.language} 向けに最新 TIPS ${applied.tipsCount} 件を .crossea/build-standards.md へ適用しました。`,
        'ファイルを開く',
        'AGENTS.md にもリンク追記'
      );
      if (choice === 'AGENTS.md にもリンク追記') {
        applyBuildStandardsToWorkspace(workspaceDir, blueprint, { updateAgentsMd: true });
        vscode.window.showInformationMessage(
          'Crossea Build Standards: AGENTS.md へ .crossea/build-standards.md の参照リンクを追記しました。'
        );
      }
      if (choice === 'ファイルを開く' || choice === 'AGENTS.md にもリンク追記') {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(applied.writtenPath));
        await vscode.window.showTextDocument(doc);
      }
    }),

    // C-5: Debounce active editor tab switches (2000ms), ignore non-file URIs, and respect alwaysOn
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (presenceDebounceTimer) {
        clearTimeout(presenceDebounceTimer);
        presenceDebounceTimer = null;
      }
      if (!editor || !editor.document || editor.document.uri?.scheme !== 'file') return;
      if (!getConfig().alwaysOn) return;
      presenceDebounceTimer = setTimeout(() => {
        presenceDebounceTimer = null;
        publishActiveEditorPresence(editor, { fromAutoTabSwitch: true }).catch(() => {});
      }, 2000);
    }),

    vscode.workspace.onDidSaveTextDocument((doc) => {
      const cfg = getConfig();
      if (cfg.alwaysOn) {
        auditDocument(doc, { includeServer: false, showToast: false }).catch(() => {});
      }
      if (cfg.trainingMode && doc && doc.fileName) {
        const { baseDirUri, projectName } = getWorkspaceBaseDirUri(doc.fileName);
        loadSessionJournal(baseDirUri, projectName)
          .then((journal) => {
            const rel = baseDirUri.fsPath
              ? path.relative(baseDirUri.fsPath, doc.fileName) || path.basename(doc.fileName)
              : path.basename(doc.fileName);
            const updated = recordSavedFileToJournal(journal, {
              filePath: rel,
              code: doc.getText(),
              language: doc.languageId || '',
            });
            return persistSessionJournal(baseDirUri, updated);
          })
          .then(() => renderSidebar())
          .catch(() => {});
      }
    }),

    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (doc && doc.uri) {
        diagnosticCollection.delete(doc.uri);
        findingsByUri.delete(doc.uri.toString());
      }
    }),

    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      sessionJournal = null;
      latestLearningProgress = null;
      const { baseDirUri, projectName } = getWorkspaceBaseDirUri('');
      loadSessionJournal(baseDirUri, projectName).catch(() => {});
      refreshDetectedProject()
        .then(() => renderSidebar())
        .catch(() => {});
    }),

    vscode.workspace.onDidChangeConfiguration((ev) => {
      if (ev.affectsConfiguration('crosseaIdeOn') && !isApplyingCloudProfile) {
        syncAntigravityNow().catch(() => {});
        didChangeEmitter.fire();
        schedulePolling();
        applyStatusBar();
        refreshBalance({ notifyOnLow: false }).catch(() => {});
        if (
          ev.affectsConfiguration('crosseaIdeOn.teamProjectId') ||
          ev.affectsConfiguration('crosseaIdeOn.teamMemberId')
        ) {
          refreshTeamBoard({ silent: true }).catch(() => {});
        }
      }
    })
  );

  applyStatusBar();
  schedulePolling();
  {
    const { baseDirUri, projectName } = getWorkspaceBaseDirUri('');
    loadSessionJournal(baseDirUri, projectName)
      .then(() => renderSidebar())
      .catch(() => {});
  }
  refreshDetectedProject()
    .then(() => renderSidebar())
    .catch(() => {});
  refreshBalance({ notifyOnLow: false })
    .then(() => refreshTeamBoard({ silent: true }))
    .catch(() => {});
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
