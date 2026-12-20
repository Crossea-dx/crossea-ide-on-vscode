'use strict';

const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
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
  fetchBillingOverview,
  updateCloudProfile,
  redeemCoupon,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
} = require('./core');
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
  coachIdeationToPlan,
  isTrackableJournalFile,
  createSessionJournal,
  recordSavedFileToJournal,
  recordIdeationToJournal,
  compileSessionTrainingReport,
  generateDbTrainingPack,
} = require('./trainingSessionCoach');
const {
  buildDocxBuffer,
  buildPptxBuffer,
  buildSlidesHtml,
  buildPdfBuffer,
  buildExportPayloadFromTrainingPack,
  exportToHubOfficeApi,
} = require('./officeExporter');
const { detectWorkspaceProjectStack } = require('./projectDetector');
const {
  DIAGNOSTIC_SOURCE,
  analyzeSourceCode,
  fetchServerQuickAudit,
  mergeDiagnostics,
} = require('./diagnostics');

const MCP_PROVIDER_ID = 'crossea.ide-on';
const SIDEBAR_VIEW_ID = 'crosseaIdeOn.controlPanel';

/**
 * @param {import('vscode').ExtensionContext} context
 */
function activate(context) {
  const extensionVersion = String(context.extension?.packageJSON?.version || '1.2.982');
  let latestOverview = null;
  let detectedProject = null;
  let lastNotifiedBillingState = 'ok';
  let pollTimer = null;
  let activeSidebarView = null;
  let isApplyingCloudProfile = false;
  let selectedLocale = detectSystemLocale({
    vscodeLanguage: vscode.env && vscode.env.language ? vscode.env.language : undefined,
  });
  let activeCommandGenre = 'core';
  let couponFeedback = null;
  let latestTrainingState = null;
  let sessionJournal = null;
  const authStateManager = createAuthStateManager();
  const findingsByUri = new Map();

  const getConfig = () => {
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    const alwaysOn = Boolean(cfg.get('alwaysOn', true));
    const preset = normalizePreset(cfg.get('preset', 'balanced'), 'balanced');
    const trainingMode = Boolean(cfg.get('trainingMode', false));
    const trainingLevel = normalizeTrainingLevel(cfg.get('trainingLevel', 'beginner'), 'beginner');
    const trainingFocus = normalizeTrainingFocus(cfg.get('trainingFocus', 'all'), 'all');
    const { endpointUrl, hubOrigin } = resolveTrustedEndpoint(cfg.get('endpointUrl'));
    const rawPoll = Number(cfg.get('pollIntervalSeconds', 300));
    const pollIntervalMs = Math.max(60, Math.min(3600, Number.isFinite(rawPoll) ? rawPoll : 300)) * 1000;
    return { alwaysOn, preset, trainingMode, trainingLevel, trainingFocus, endpointUrl, hubOrigin, pollIntervalMs };
  };

  function getWorkspaceBaseDirUri(fallbackFilePath = '') {
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0) {
      return { baseDirUri: folders[0].uri, projectName: folders[0].name };
    }
    const dir = fallbackFilePath ? path.dirname(fallbackFilePath) : process.cwd();
    return { baseDirUri: vscode.Uri.file(dir), projectName: path.basename(dir) || 'Workspace' };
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
    activeSidebarView.webview.html = renderSidebarHtml({
      nonce,
      locale: selectedLocale,
      alwaysOn,
      preset,
      trainingMode,
      trainingLevel,
      trainingFocus,
      sessionTrackedFiles,
      detectedProject,
      overview: latestOverview,
      recentActivity: latestOverview && latestOverview.ok ? latestOverview.recentActivity : [],
      hasApiKey,
      activeGenre: activeCommandGenre,
      couponFeedback,
      version: extensionVersion,
    });
  }

  async function syncProfileToCloud(patch) {
    const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
    if (!savedKey) return;
    const { hubOrigin } = getConfig();
    await updateCloudProfile({ hubOrigin, apiKey: savedKey, patch }).catch(() => {});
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
    const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
    if (!savedKey) {
      couponFeedback = { ok: false, message: t.couponNeedKeyError };
      await renderSidebar();
      vscode.window.showWarningMessage(t.couponNeedKeyError);
      return { ok: false, error: 'missing_api_key' };
    }

    const { hubOrigin } = getConfig();
    const res = await redeemCoupon({ hubOrigin, apiKey: savedKey, code: rawCode });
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
        const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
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
                await renderSidebar();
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
              default:
                break;
            }
          });
          refreshDetectedProject()
            .then(() => renderSidebar())
            .catch(() => renderSidebar().catch(() => {}));
        },
      })
    );
  }

  // 1c. 1-Click Browser Sign-In URI Handler (<scheme>://crossea.crossea-ide-on/auth?key=tdc_live_...&state=...)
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
          await context.secrets.store(SECRET_STORAGE_KEY, parsed.apiKey);
          didChangeEmitter.fire();
          await refreshBalance({ notifyOnLow: false });
          vscode.window.showInformationMessage(t.signInSuccessToast);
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
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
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
    const view = formatStatusBarState(latestOverview, hubOrigin, { alwaysOn });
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
    } = getConfig();
    const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
    if (!savedKey) {
      latestOverview = null;
      lastNotifiedBillingState = 'ok';
      applyStatusBar();
      return;
    }

    const overview = await fetchBillingOverview({ hubOrigin, apiKey: savedKey });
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
      } finally {
        isApplyingCloudProfile = false;
      }
      if (profileChanged) {
        didChangeEmitter.fire();
      }
    }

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
        await vscode.env.openExternal(vscode.Uri.parse(overview.pricingUrl));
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
      await vscode.env.openExternal(vscode.Uri.parse(targetUrl));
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
      didChangeEmitter.fire();
      applyStatusBar();
      await renderSidebar();
      await syncProfileToCloud({ alwaysOn: nextVal });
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
        pack,
        outDirUri,
        baseDirPath: baseDirUri.fsPath || path.dirname(doc.fileName || process.cwd()),
      };
      const motionUri = vscode.Uri.joinPath(outDirUri, pack.motionJsonFilename);
      const htmlUri = vscode.Uri.joinPath(outDirUri, pack.htmlFilename);

      await vscode.workspace.fs.createDirectory(outDirUri);
      await vscode.workspace.fs.writeFile(
        motionUri,
        Buffer.from(`${JSON.stringify(pack.motionJson, null, 2)}\n`, 'utf8')
      );
      await vscode.workspace.fs.writeFile(htmlUri, Buffer.from(pack.htmlContent, 'utf8'));

      if (vscode.window && typeof vscode.window.createWebviewPanel === 'function') {
        const panel = vscode.window.createWebviewPanel(
          'crosseaIdeOn.trainingPreview',
          `${t.trainingPreviewTitle}: ${path.basename(doc.fileName || pack.slug)}`,
          vscode.ViewColumn ? vscode.ViewColumn.Beside : 2,
          { enableScripts: true }
        );
        panel.webview.html = pack.htmlContent;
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
      if (editor && editor.document) {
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
        const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
        if (!savedKey) {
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

        const apiRes = await exportToHubOfficeApi({
          hubOrigin,
          apiKey: savedKey,
          payload: { ...exportPayload, format: chosenFormat },
        });
        if (apiRes.ok && (apiRes.webViewLink || apiRes.downloadUrl)) {
          const link = apiRes.webViewLink || apiRes.downloadUrl;
          await vscode.env.openExternal(vscode.Uri.parse(link));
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
            await vscode.env.openExternal(vscode.Uri.parse(target));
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

        if (foundRenderer) {
          for (const pyBin of ['python3', 'python']) {
            const ok = await execSafe(pyBin, [foundRenderer, '--input', motionFsPath, '--output', mp4FsPath], 30000);
            if (ok && fs.existsSync(mp4FsPath)) {
              renderedLocally = true;
              break;
            }
          }
        }

        if (!renderedLocally) {
          const hasFfmpeg = await execSafe('ffmpeg', ['-version'], 4000);
          if (hasFfmpeg) {
            const ok = await execSafe(
              'ffmpeg',
              [
                '-y',
                '-f',
                'lavfi',
                '-i',
                'color=c=0x1E4D5C:s=960x540:d=4',
                '-pix_fmt',
                'yuv420p',
                mp4FsPath,
              ],
              15000
            );
            if (ok && fs.existsSync(mp4FsPath)) {
              renderedLocally = true;
            }
          }
        }

        if (renderedLocally) {
          vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${mp4Name}`);
          return;
        }

        const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
        if (savedKey) {
          const apiRes = await exportToHubOfficeApi({
            hubOrigin,
            apiKey: savedKey,
            payload: { ...exportPayload, format: 'mp4' },
          });
          if (apiRes.ok && apiRes.contentBase64) {
            await vscode.workspace.fs.writeFile(mp4Uri, Buffer.from(apiRes.contentBase64, 'base64'));
            vscode.window.showInformationMessage(`${t.exportSavedToast}.crossea-training/${mp4Name}`);
            return;
          }
          if (apiRes.ok && (apiRes.downloadUrl || apiRes.webViewLink)) {
            const link = apiRes.downloadUrl || apiRes.webViewLink;
            await vscode.env.openExternal(vscode.Uri.parse(link));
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
        prompt: 'hub.crossea.info で発行した tdc_live_* キーを入力してください（設定ファイルへ平文保存しません）',
        password: true,
        ignoreFocusOut: true,
        validateInput: (val) => {
          const clean = String(val || '').trim();
          if (!clean.startsWith('tdc_live_') || clean.length < 16) {
            return 'tdc_live_ で始まる Crossea API キーを入力してください。';
          }
          return null;
        },
      });
      if (!entered) return;
      await context.secrets.store(SECRET_STORAGE_KEY, entered.trim());
      didChangeEmitter.fire();
      await refreshBalance({ notifyOnLow: false });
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
      await context.secrets.delete(SECRET_STORAGE_KEY);
      latestOverview = null;
      lastNotifiedBillingState = 'ok';
      didChangeEmitter.fire();
      applyStatusBar();
      vscode.window.showInformationMessage('保存済みの Crossea API キーを削除しました（OAuth 2.1 モードに戻りました）。');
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
          label: '$(terminal) 全38カスタムコマンド検索（PC言語 ///・*** 註釈コピー）',
          description: '8ジャンル38コマンドを QuickPick から1クリックコピー',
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
          label: '$(sign-in) 1クリックでサインイン（ブラウザ認証 → OS キーチェーン自動保存）',
          description: `${hubOrigin}/ide-on/ide-auth`,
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
      refreshDetectedProject()
        .then(() => renderSidebar())
        .catch(() => {});
    }),

    vscode.workspace.onDidChangeConfiguration((ev) => {
      if (ev.affectsConfiguration('crosseaIdeOn') && !isApplyingCloudProfile) {
        didChangeEmitter.fire();
        schedulePolling();
        applyStatusBar();
        refreshBalance({ notifyOnLow: false }).catch(() => {});
      }
    })
  );

  applyStatusBar();
  schedulePolling();
  refreshDetectedProject()
    .then(() => renderSidebar())
    .catch(() => {});
  refreshBalance({ notifyOnLow: false }).catch(() => {});
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
