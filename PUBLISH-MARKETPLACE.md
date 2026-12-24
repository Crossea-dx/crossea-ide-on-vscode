# VS Code Marketplace ＆ Open VSX 公開手順書（Crossea IDE-ON 拡張機能）

この拡張機能（`crossea.crossea-ide-on`）を公開すると、**VS Code**（VS Code Marketplace）および **Cursor / Windsurf / Antigravity / VSCodium**（Open VSX Registry）の拡張機能検索ボックスで **「Crossea」** と入力するだけでユーザーが 1クリック導入できるようになります。

## 1. ローカル検証・VSIX 再ビルドコマンド

```powershell
cd c:\dev\crossea-suite\crossea-ide-on-distribution\vscode-extension
npm run check
npm test
npm run package
# -> dist\crossea-ide-on-1.3.0.vsix が生成されます
```

> 公式 CLI（`@vscode/vsce`）で再生成する場合：
> ```powershell
> npx -y @vscode/vsce package -o dist\crossea-ide-on-1.3.0.vsix
> ```

ローカルの VS Code / Cursor で動作を事前確認するには：
```powershell
code --install-extension .\dist\crossea-ide-on-1.3.0.vsix
```

---

## 2. VS Code Marketplace への公開（GitHub Actions 自動公開 ＆ 手動公開）

### 自動公開（推奨：タグ push で全 4 チャネル一括自動公開）
1. [Azure DevOps](https://dev.azure.com/) の **User Settings → Personal Access Tokens → New Token** から以下で PAT を発行します：
   - **Organization**: `All accessible organizations`
   - **Scopes**: **Show all scopes → Marketplace → Manage** のみチェック
2. GitHub リポジトリ `Crossea-dx/crossea-ide-on-vscode` の **Settings → Secrets and variables → Actions → New repository secret** に以下を登録します：
   - **Name**: `VSCE_PAT`
   - **Secret**: 発行した Azure DevOps PAT
3. 以降は `v*` タグを push するだけで `.github/workflows/publish-vscode-marketplace.yml` が自動的に VSIX をビルドして VS Code Marketplace へ公開します（Actions タブから手動実行 `workflow_dispatch` も可能）。

### 手動公開（フォールバック）
1. **Microsoft / Azure DevOps パブリッシャー作成**（初回のみ）
   - [Visual Studio Marketplace Publisher Management](https://marketplace.visualstudio.com/manage) にログインし、Publisher ID `crossea` を作成します。
   - [Azure DevOps](https://dev.azure.com/) の User Settings → Personal Access Tokens から、Organization: `All accessible organizations`、Scope: `Marketplace -> Manage` の PAT を発行します。
2. **公開コマンド実行**（Web UI から `dist\crossea-ide-on-<version>.vsix` をドラッグ＆ドロップ公開することも可能です）
   ```powershell
   npx -y @vscode/vsce login crossea
   npx -y @vscode/vsce publish --packagePath .\dist\crossea-ide-on-1.3.12.vsix
   ```

---

## 3. Open VSX Registry への公開（Cursor / Windsurf / Antigravity 検索用・ユーザー操作）

1. **Eclipse Foundation / Open VSX 登録**（初回のみ）
   - [open-vsx.org](https://open-vsx.org/) に GitHub でログインし、Eclipse Publisher Agreement に同意します。
   - Settings → Access Tokens から公開トークンを発行します。
   - 初回のみ `crossea` 名前空間を作成します：
     ```powershell
     npx -y ovsx create-namespace crossea -p <OPEN_VSX_TOKEN>
     ```
2. **公開コマンド実行**
   ```powershell
   cd c:\dev\crossea-suite\crossea-ide-on-distribution\vscode-extension
   npx -y ovsx publish .\dist\crossea-ide-on-1.3.0.vsix -p <OPEN_VSX_TOKEN>
   ```

---

## 4. 公開後の確認チェックリスト

- [ ] VS Code 拡張機能パネルで `Crossea` を検索し、`Crossea IDE-ON` が表示される
- [ ] Cursor / Windsurf / Antigravity の拡張機能パネルで `Crossea` を検索し、`Crossea IDE-ON` が表示される
- [ ] 導入後にステータスバー右下に `Crossea IDE-ON` が表示され、クリックで `/ide-on`・`/pricing`・`/site/ide-on`・`.vscode/mcp.json` 自動設定が開ける
- [ ] コマンドパレットで `Crossea IDE-ON: Save API Key` を実行すると OS キーチェーンに安全保存され、リアルタイム残高と残高少なめ警告が表示される
