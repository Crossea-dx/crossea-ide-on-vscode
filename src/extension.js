'use strict';

const vscode = require('vscode');
const {
  SECRET_STORAGE_KEY,
  resolveTrustedEndpoint,
  buildPortalUrls,
  fetchBillingOverview,
  formatStatusBarState,
  mergeWorkspaceMcpConfig,
} = require('./core');

const MCP_PROVIDER_ID = 'crossea.ide-on';

/**
 * @param {import('vscode').ExtensionContext} context
 */
function activate(context) {
  const extensionVersion = String(context.extension?.packageJSON?.version || '1.0.0');
  let latestOverview = null;
  let lastNotifiedBillingState = 'ok';
  let pollTimer = null;

  const getConfig = () => {
    const cfg = vscode.workspace.getConfiguration('crosseaIdeOn');
    const { endpointUrl, hubOrigin } = resolveTrustedEndpoint(cfg.get('endpointUrl'));
    const rawPoll = Number(cfg.get('pollIntervalSeconds', 300));
    const pollIntervalMs = Math.max(60, Math.min(3600, Number.isFinite(rawPoll) ? rawPoll : 300)) * 1000;
    return { endpointUrl, hubOrigin, pollIntervalMs };
  };

  // 1. Register Remote MCP Server Definition Provider (VS Code 1.99+ / Copilot MCP auto-discovery)
  const didChangeEmitter = new vscode.EventEmitter();
  context.subscriptions.push(didChangeEmitter);

  if (vscode.lm && typeof vscode.lm.registerMcpServerDefinitionProvider === 'function') {
    const providerReg = vscode.lm.registerMcpServerDefinitionProvider(MCP_PROVIDER_ID, {
      onDidChangeMcpServerDefinitions: didChangeEmitter.event,
      provideMcpServerDefinitions: async () => {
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

  // 2. Status Bar Item (Live Plan & Credit Balance + 1-click Quick Menu)
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'crosseaIdeOn.openQuickMenu';
  context.subscriptions.push(statusBarItem);

  function applyStatusBar() {
    const { hubOrigin } = getConfig();
    const view = formatStatusBarState(latestOverview, hubOrigin);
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
  }

  async function refreshBalance({ notifyOnLow = true } = {}) {
    const { hubOrigin } = getConfig();
    const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
    if (!savedKey) {
      latestOverview = null;
      lastNotifiedBillingState = 'ok';
      applyStatusBar();
      return;
    }

    const overview = await fetchBillingOverview({ hubOrigin, apiKey: savedKey });
    latestOverview = overview;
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

  // 3. Commands (1-click /ide-on, /pricing, /site/ide-on, workspace mcp.json, OS keychain API key)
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

    vscode.commands.registerCommand('crosseaIdeOn.refreshBalance', async () => {
      await refreshBalance({ notifyOnLow: false });
      const savedKey = await context.secrets.get(SECRET_STORAGE_KEY);
      if (!savedKey) {
        vscode.window.showInformationMessage(
          'Crossea IDE-ON は OAuth 2.1 で接続可能です。ステータスバーに残高を常時表示するには API キー（tdc_live_*）を登録してください。'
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
          label: '$(globe) IDE-ON 接続ハブを開く（5工程トグル・定番コース4選・Native/Game対応）',
          description: urls.setupHubUrl,
          action: () => vscode.commands.executeCommand('crosseaIdeOn.openSetupHub'),
        },
        {
          label: '$(rocket) 初回5分・定番コース4選を開く（商用化 / 即拡販 / 週次グロース / Native＆Game）',
          description: `${urls.setupHubUrl}#courses-heading`,
          action: () => vscode.env.openExternal(vscode.Uri.parse(`${urls.setupHubUrl}#courses-heading`)),
        },
        {
          label: '$(plug) 1クリック外部コネクタ連携（Google / Stripe / GitHub）',
          description: `${urls.setupHubUrl}#oauth-connectors-heading`,
          action: () => vscode.env.openExternal(vscode.Uri.parse(`${urls.setupHubUrl}#oauth-connectors-heading`)),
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
        {
          label: hasKey
            ? '$(refresh) クレジット残高を今すぐ更新'
            : '$(key) API キーを保存してステータスバー残高を表示（OS キーチェーン）',
          description: hasKey ? '最新の残高とプラン状態を取得' : '任意設定（未設定でも OAuth 2.1 で利用可能）',
          action: () =>
            vscode.commands.executeCommand(
              hasKey ? 'crosseaIdeOn.refreshBalance' : 'crosseaIdeOn.setApiKey'
            ),
        },
      ];
      if (hasKey) {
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

    vscode.workspace.onDidChangeConfiguration((ev) => {
      if (ev.affectsConfiguration('crosseaIdeOn')) {
        didChangeEmitter.fire();
        schedulePolling();
        refreshBalance({ notifyOnLow: false }).catch(() => {});
      }
    })
  );

  applyStatusBar();
  schedulePolling();
  refreshBalance({ notifyOnLow: false }).catch(() => {});
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
