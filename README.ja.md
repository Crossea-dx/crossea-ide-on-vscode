# Crossea IDE-ON (v1.6.14)

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/crossea.crossea-ide-on?label=VS%20Code%20Marketplace&color=0F5C4D)](https://marketplace.visualstudio.com/items?itemName=crossea.crossea-ide-on)
[![Open VSX](https://img.shields.io/open-vsx/v/crossea/crossea-ide-on?label=Open%20VSX&color=1E4D5C)](https://open-vsx.org/extension/crossea/crossea-ide-on)
[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-info.crossea%2Fide--on-0F5C4D)](https://registry.modelcontextprotocol.io/v0/servers?search=crossea)
[![Glama MCP Directory](https://img.shields.io/badge/Glama%20MCP-info.crossea%2Fide--on-1E4D5C)](https://glama.ai/mcp/connectors/info.crossea/ide-on)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **🇺🇸 English README**: [README.md](README.md)  
> **▶ 音声付き解説動画（Google Cloud TTS Chirp 3: HD ナレーション）**: [Crossea IDE-ON 製品紹介・解説動画を見る（www.crossea.info/site/ide-on）](https://www.crossea.info/site/ide-on)

**コードを書くのはいつもの AI。公開前監査・安全リリース・本番防御・解説資料/動画・GA4 改善までを、Crossea IDE-ON 1 つの統合 MCP で完結。**

### 最初に試してほしい 3 つのキラー体験
1. **バイブコーディング後の 30 秒・公開前セキュリティ＆UI 監査**: ソースファイルを右クリックするだけで、秘密鍵漏洩・OWASP/MASVS・Firestore/SQL Rules 欠陥・OSV CVE・AI Slop UI・WCAG・SEO/AIO/LLMO を一括診断。
2. **Progressive Tool Loading で AI コンテキスト 83〜95% 節約**: 全 15 製品（189 ツール）を単一 OAuth 2.1 エンドポイント（`https://hub.crossea.info/v1/ide-on/mcp`）へ統合しつつ、必要な工程だけを読み込むため普段のコーディング AI を重くしません。
3. **コードから解説資料・スライド・ナレーション動画を 1 コマンド生成**: 解説 HTML・Motion 図解動画（Chirp 3: HD）・PowerPoint（`.pptx`）・Word（`.docx`）・PDF・Google Docs をコードベースから直接出力。

![Crossea IDE-ON デモ（日本語）：1クリック監査・DB/FTP 安全リリース・本番防御・解説資料/動画・GA4 改善](assets/demo-lifecycle-ja.gif)

---

## 30 秒クイックスタート

1. **インストール**: [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=crossea.crossea-ide-on) または [Open VSX](https://open-vsx.org/extension/crossea/crossea-ide-on)（Cursor / Windsurf / Antigravity）から **`Crossea IDE-ON`** を導入します。
2. **1 クリック OAuth サインイン**: 左サイドバー（または右下ステータスバー）の **「1クリックでサインイン」** を押し、ブラウザで承認します（トークンは OS キーチェーンに安全保存・自動更新。**Antigravity IDE ではプラグイン・ルール・MCP 設定まで自動同期**）。
3. **初回監査を実行**: 任意のソースファイルを右クリック → **`Crossea IDE-ON: Audit Active File`** で即座にエディタ内診断を表示します。

---

## 1 つのツールでリリース〜保守運用まで完結

![Crossea IDE-ON ポストコード・ライフサイクル全体図（日本語）](assets/lifecycle-overview-ja.png)

| 工程 | 内蔵機能 | 消費クレジット目安 |
| :--- | :--- | :---: |
| **1. リリース前監査** | 秘密鍵・OWASP/MASVS・C++/C# 欠陥・依存 CVE (OSV)・AI Slop UI・WCAG・SEO/AIO/LLMO 診断＆クイック修正 | **`1〜2 cr〜`** *(トークン比例)* |
| **2. 安全リリース（DB & FTP）** | DB Wiremap 構成図・Firebase/SQL Rules 監査・FTP/FTPS/SFTP の SHA-256 差分・視覚承認・自動バックアップ＆ロールバック | **`1 cr〜`** *(復旧・読取は `0 cr`)* |
| **3. 本番監視・緊急防御** | 稼働ヘルスチェック・本修正前の緊急仮想パッチ・CI セキュリティ強化 | **`2 cr〜`** *(トークン比例)* |
| **4. 解説資料・図解動画** | コードから解説 HTML・Motion 図解動画・16:9 スライド・Word (`.docx`)・PowerPoint (`.pptx`)・PDF・Google Docs 出力 | **`1〜2 cr〜`** *(MP4/動画は `2 cr〜`)* |
| **5. 運用後の改善・多言語化** | GA4 / Search Console / Stripe ファネル分析→修正タスク化・用語辞書翻訳・CMS・広報制作 | **`1〜2 cr〜`** *(トークン比例)* |
| **6. 構想・設計・チーム連携** | 要件仕様・設計ブループリント・WBS/QA ゲート・Crossea Team 共同編集ガード（Google Drive/Chat/Meet/Docs 連動） | **`1 cr〜`** *(トークン比例)* |
| **管理・リファレンス検索** | パネル操作・残高確認・設定切替・ロールバック復元・全 34 API 公式リファレンス検索（380 件） | **`0 cr`** *(常時無料)* |

---

## 料金プラン ＆ クレジット精算ルール

まずは **月 15 cr の無料評価枠（Free・クレカ不要）** で全 15 製品をお試しいただけます。アップグレードや追加クレジット購入（[hub.crossea.info/pricing](https://hub.crossea.info/pricing)）後は、**IDE を再起動せず即座に作業を再開** できます。

| プラン | 月額（税込 / 税別） | USD 目安 | 月間付与クレジット | クレジット単価（税別） | 主な内容 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Free（導入評価枠）** | **¥0** | **$0** | **15 cr / 月** | — | クレカ不要・毎月 1 日リセット・サマリー/参照は月5回まで無料・全 15 製品評価可（0 cr で自動停止） |
| **Basic** *(旧 Builder)* | **¥3,190** *(税別 ¥2,900)* | **$19** | **400 cr / 月** | ¥7.25 / cr | 個人・小規模商用開発向け・全 15 製品・人数無制限・共用クレジット対応 |
| **Business** *(旧 Team)* | **¥16,280** *(税別 ¥14,800)* | **$99** | **2,500 cr / 月** | ¥5.92 / cr | チーム開発標準・**BYOK ＋ ベース生成 AI 委譲（1.5x）**・請求書払い対応 |
| **Enterprise** | **¥82,280** *(税別 ¥74,800)* | **$499** | **15,000 cr / 月** | ¥4.99 / cr | 法人専有統制・BYOK ＋ ベース AI・365 日 WORM 監査ログ・優先 SLA |

- **公平な 2 段階課金・常時 0 cr 操作**: 管理操作・残高確認・設定切替・ロールバック復元は常時 `0 cr`。サマリー・リファレンス検索は **Free 月5回まで `0 cr`（6回目以降 `1 cr`）**、**有料プランは `0 cr` 無制限** です。
- **上限キャップ ＆ 100% 自動返金**: 基本 1〜3 cr＋トークン比例（通常上限 `20 cr/回`・動画/重量上限 `50 cr/回`）。上流障害時は前引きクレジットを 100% 自動返金、`Idempotency-Key` で二重課金防止。
- **Fail-Closed 既定**: 残高 0 cr 到達時は有料実行を自動停止（Owner がオートトップアップ／上限キャップ付き従量課金を選択した場合のみ継続）。

---

## セキュリティとプライバシー

- **Zero Data Retention**: 監査対象コードはメモリ処理のみで永続保存しません。
- **OS キーチェーン保護**: 認証トークンは OS キーチェーン（`SecretStorage`）および権限 `0600` 設定で管理し、Git やワークスペースへ平文保存しません。
- **Human-in-the-Loop（HITL）承認**: 本番 DB 変更・FTP 上書き・外部公開は明示承認と自動バックアップを必須化しています。

## 公式リンク

- **製品紹介・音声付き解説動画**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)
- **コントロールハブ（接続・機能 ON/OFF）**: [hub.crossea.info/ide-on](https://hub.crossea.info/ide-on)
- **料金プラン・クレジット購入**: [hub.crossea.info/pricing](https://hub.crossea.info/pricing)
- **法人稟議用セキュリティチェックシート**: [www.crossea.info/site/ide-on/security-sheet](https://www.crossea.info/site/ide-on/security-sheet)
- **English README**: [README.md](README.md)
