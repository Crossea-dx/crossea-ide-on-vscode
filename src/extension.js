'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const vscode = require('vscode');
const {
  SECRET_STORAGE_KEY,
  VALID_PRESETS,
  normalizePreset,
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
const { renderSidebarHtml, getPresetLabel } = require('./sidebar');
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
  const extensionVersion = String(context.extension?.packageJSON?.version || '1.2.91');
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
  const authStateManager = createAuthStateManager();
  const findingsByUri = new Map();

  const getConfig = () => {
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    const alwaysOn = Boolean(cfg.get('alwaysOn', true));
    const preset = normalizePreset(cfg.get('preset', 'balanced'), 'balanced');
    const { endpointUrl, hubOrigin } = resolveTrustedEndpoint(cfg.get('endpointUrl'));
    const rawPoll = Number(cfg.get('pollIntervalSeconds', 300));
    const pollIntervalMs = Math.max(60, Math.min(3600, Number.isFinite(rawPoll) ? rawPoll : 300)) * 1000;
    return { alwaysOn, preset, endpointUrl, hubOrigin, pollIntervalMs };
  };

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
    const { alwaysOn, preset } = getConfig();
    const hasApiKey = Boolean(await context.secrets.get(SECRET_STORAGE_KEY));
    const nonce = crypto.randomBytes(16).toString('hex');
    activeSidebarView.webview.html = renderSidebarHtml({
      nonce,
      locale: selectedLocale,
      alwaysOn,
      preset,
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
        const { alwaysOn, endpointUrl } = getConfig();
        if (!alwaysOn) {
          return [];
        }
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
    const { hubOrigin, alwaysOn: localAlwaysOn, preset: localPreset } = getConfig();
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
          description: `[${genreLabel}] ${desc}`,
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
          label: '$(terminal) 全34カスタムコマンド検索（PC言語 ///・*** 註釈コピー）',
          description: '8ジャンル34コマンドを QuickPick から1クリックコピー',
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
      if (getConfig().alwaysOn) {
        auditDocument(doc, { includeServer: false, showToast: false }).catch(() => {});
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
