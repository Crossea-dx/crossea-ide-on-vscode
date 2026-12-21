# Official MCP Registry 公開手順書（`info.crossea/ide-on`）

このパッケージは、公式 MCP Registry（`registry.modelcontextprotocol.io`）へ **Crossea IDE-ON**（`info.crossea/ide-on`）を登録し、各 IDE の MCP 検索で「Crossea」と入力したときにすぐ発見・接続できるようにするための設定一式です。

## 1. 同梱ファイル

- `server.json` — Official MCP Registry スキーマ `2025-12-11` 準拠の Remote Streamable HTTP マニフェスト
  - `name`: `info.crossea/ide-on`（`crossea.info` ドメイン所有権ベースの名前空間）
  - `title`: `Crossea IDE-ON`
  - `description`: 99文字（スキーマ上限 100 文字以内）
  - `websiteUrl`: `https://www.crossea.info/site/ide-on`
  - `remotes[0]`: `type: "streamable-http"`, `url: "https://hub.crossea.info/v1/ide-on/mcp"`
- `validate-server-json.mjs` — ローカルでスキーマ必須項目・文字数制限・HTTPS 制約・認証メタデータ整合性を検証するスクリプト

## 2. 事前準備（ユーザー操作：ドメイン所有権の証明）

`info.crossea/*` のカスタムドメイン名前空間で登録するには、**方法 A（DNS TXT 推奨）** または **方法 B（HTTP Well-Known）** のいずれかで `crossea.info` の所有権を証明します。

### 方法 A：DNS TXT レコード認証（推奨）

1. ローカル端末で Ed25519 鍵ペアを生成します（秘密鍵 `mcp-registry-key.pem` は絶対に Git へコミットしないでください）。
   ```bash
   openssl genpkey -algorithm Ed25519 -out mcp-registry-key.pem
   PUBLIC_KEY="$(openssl pkey -in mcp-registry-key.pem -pubout -outform DER | tail -c 32 | base64)"
   echo "v=MCPv1; k=ed25519; p=${PUBLIC_KEY}"
   ```
2. `crossea.info` のルート（`@`）に TXT レコードを追加します。
   - **ホスト名**: `@`（`crossea.info`）
   - **値**: `v=MCPv1; k=ed25519; p=<出力されたPUBLIC_KEY>`
3. DNS 反映後、`mcp-publisher` でログインします。
   ```bash
   mcp-publisher login dns --domain crossea.info --private-key ./mcp-registry-key.pem
   ```

### 方法 B：HTTP 認証（DNS 変更を待たない場合）

1. `https://crossea.info/.well-known/mcp-registry-auth` に `v=MCPv1; k=ed25519; p=<PUBLIC_KEY>` を返却するよう配信設定します。
2. 以下でログインします。
   ```bash
   mcp-publisher login http --domain crossea.info --private-key ./mcp-registry-key.pem
   ```

## 3. 検証と公開（ユーザー操作）

1. `mcp-publisher` CLI をインストールします（[modelcontextprotocol/registry](https://github.com/modelcontextprotocol/registry) 公式バイナリまたは Homebrew）。
2. このディレクトリでローカル検証を実行します。
   ```powershell
   cd c:\dev\crossea-suite\crossea-ide-on-distribution\mcp-registry
   node .\validate-server-json.mjs
   mcp-publisher validate .\server.json
   ```
3. 問題なければ公開します。
   ```powershell
   mcp-publisher publish
   ```
4. 公開後、`https://registry.modelcontextprotocol.io/v0/servers?search=crossea` に `info.crossea/ide-on` が表示されることを確認してください。
