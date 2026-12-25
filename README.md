# Crossea IDE-ON (v1.4.1)

**AI writes your code. Crossea IDE-ON audits, ships, protects, and operates it — right from your IDE.**
**コードを書くのはいつもの AI。監査・安全リリース・本番保守・資料出力・グロースまでを、Crossea IDE-ON 1 つの統合ツールで完結。**

> **▶ 音声付き解説動画（Google Cloud TTS Chirp 3: HD ナレーション）**: [Crossea IDE-ON 製品紹介・解説動画を見る（crossea.info/site/ide-on）](https://www.crossea.info/site/ide-on)
> **▶ Watch Narrated Explainer Video**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)

### デモ動画（日本語 GIF）
![Crossea IDE-ON デモ（日本語）：1クリック監査・DB/FTP 安全リリース・本番防御・解説資料/動画・GA4 改善](assets/demo-lifecycle-ja.gif)

### Demo Animation (English GIF)
![Crossea IDE-ON Demo (EN): 1-Click Audit, Safe DB/FTP Release, Production Defense & GA4 Growth](assets/demo-lifecycle.gif)

---

## Crossea IDE-ON とは / Overview

**VS Code**・**Antigravity IDE**・**Cursor**・**Windsurf** 対応の商用 MCP 拡張機能です。
1 クリック OAuth ログインだけで **全 15 製品（181 ツール）** を単一ゲートウェイから呼び出せ、**Antigravity IDE ではログイン直後にプラグイン（Google API 最優先ルール・スキル・認証済み MCP）が自動同期** されます（コード貼り付け・再起動不要）。

- **1-Click OAuth & Antigravity 自動連動**: ブラウザ承認だけで OS キーチェーン保存＆Antigravity へ即時接続（トークン自動更新・サインアウト時即時無効化）
- **クレジット従量制（無料評価枠 月 50 cr 付き）**: 有料機能（161 ツール）は実行量に応じたクレジット精算（基本 1〜3 cr＋トークン比例）。残高 0 cr で自動停止（Fail-Closed）のため意図しない課金なし
- **AI コンテキスト 83〜95% 節約（Progressive Loading）**: 必要な工程のモジュールだけを読み込み、普段のコーディング AI を重くしない（※ コンテキスト節約とクレジット課金は別概念です）
- **Google 公式 API 最優先 ＆ 全 34 API 一次検証済みリファレンス（380 件）**: Google Cloud / Gemini 4 / Chirp 3 HD / Stripe / GitHub / OpenAI / Anthropic / Slack / Notion / Adobe / Blender 等、公式 URL 実疎通済みの最新 2026 仕様を参照
- **Zero Data Retention**: 監査対象コードはメモリ処理のみで非保持

---

## 30 秒クイックスタート / 30-Second Quickstart

1. **インストール / Install**: マーケットプレイスから **`Crossea IDE-ON`** を導入します。
2. **1 クリック OAuth サインイン / 1-Click Sign-In**: 左サイドバー（または右下ステータスバー）の **「1クリックでサインイン」** を押し、ブラウザで承認します（Antigravity IDE は自動で MCP・ルールまで接続完了）。
3. **初回監査を実行 / Run First Audit**: 任意のコードファイルを右クリック → **`Crossea IDE-ON: Audit Active File`** で、セキュリティ・CVE・UI/UX 診断をエディタ内に即表示します。

---

## 1 つのツールでリリース〜保守運用まで完結 / Full Post-Code Lifecycle

![Crossea IDE-ON ポストコード・ライフサイクル全体図（日本語）](assets/lifecycle-overview-ja.png)

![Crossea IDE-ON Post-Code Lifecycle Overview (EN)](assets/lifecycle-overview.png)

| 工程 / Stage | 内蔵機能 / Built-In Capabilities | 消費クレジット目安 / Credit Cost |
| :--- | :--- | :---: |
| **1. リリース前監査**<br>Pre-Release Audit | 秘密鍵・OWASP/MASVS・C++/C# 欠陥・依存 CVE (OSV)・AI Slop UI・WCAG・SEO/AIO/LLMO 診断＆クイック修正 | **`1〜2 cr〜`**<br>*(トークン比例)* |
| **2. 安全リリース（DB & FTP）**<br>Safe Release | DB Wiremap 構成図・Firebase/SQL Rules 監査・FTP/FTPS/SFTP の SHA-256 差分・視覚承認・自動バックアップ＆ロールバック | **`1 cr〜`**<br>*(復旧・読取は `0 cr`)* |
| **3. 本番監視・緊急防御**<br>Production Ops & Defense | 稼働ヘルスチェック・本修正前の緊急仮想パッチ・CI セキュリティ強化 | **`2 cr〜`**<br>*(トークン比例)* |
| **4. 解説資料・図解動画**<br>Handoff Docs & Training | コードから解説 HTML・Motion 図解動画・16:9 スライド・Word (`.docx`)・PowerPoint (`.pptx`)・PDF・Google Docs 出力 | **`1〜2 cr〜`**<br>*(MP4/動画は `2 cr〜`)* |
| **5. 運用後の改善・多言語化**<br>Post-Launch Growth | GA4 / Search Console ファネル分析→修正タスク化・用語辞書翻訳・CMS・広報制作 | **`1〜2 cr〜`**<br>*(トークン比例)* |
| **6. 構想・設計・チーム連携**<br>Plan & Team Collaboration | 要件仕様・設計ブループリント・WBS/QA ゲート・Crossea Team 共同編集ガード（Google Drive/Chat/Meet/Docs 連動） | **`1 cr〜`**<br>*(トークン比例)* |
| **管理・リファレンス検索**<br>Control & Reference Hub | パネル操作・残高確認・設定切替・ロールバック復元・全 34 API 公式リファレンス検索（380 件） | **`0 cr`**<br>*(常時無料)* |

> **AI コンテキスト消費との違い**: 未使用モジュールを OFF にすると AI のプロンプト枠（トークン）を消費せず高速に保てます。各ツールを実行する際は上記の通り **Crossea クレジット（cr）** が消費されます。

---

## 料金プラン ＆ クレジット精算ルール / Pricing & Credit Billing

Crossea IDE-ON は **クレジット制の商用 SaaS** です。まずは **月 50 cr の無料評価枠（Free）** で全 15 製品をお試しいただき、実開発・チーム運用では月額プランまたは追加チャージをご利用ください。

| プラン / Plan | 月額（税込） | 月間付与クレジット | クレジット単価 | 主な内容 |
| :--- | :---: | :---: | :---: | :--- |
| **Free（導入評価枠）** | **¥0** | **50 cr / 月** | — | クレカ不要・毎月 1 日リセット・全 15 製品を評価可能（0 cr 到達で自動停止） |
| **Basic（Builder）** | **¥2,900** | **400 cr / 月** | ¥7.25 / cr | 個人・小規模商用開発向け・全 15 製品・人数無制限・共用クレジット対応 |
| **Business（Team）** | **¥14,800** | **2,500 cr / 月** | ¥5.92 / cr | チーム開発標準・**BYOK ＋ ベース生成 AI 委譲（1.5x）解放**・共用プール管理 |
| **Enterprise** | **¥74,800** | **15,000 cr / 月** | ¥4.99 / cr | 法人専有統制・大規模月間クレジット・BYOK ＋ ベース生成 AI 委譲 |

### クレジット消費の透明性と安全設計（サーバー側で厳格精算）
- **対象範囲**: 全 181 ツール中 **161 ツールが有料クレジット消費対象**、管理・照会・復元・リファレンス検索の **20 ツールのみ `0 cr`** です。
- **トークン比例精算 ＆ 上限ガード**: 基本コスト（1〜3 cr）＋入出力トークン比例（通常上限 `20 cr/回`、重量処理上限 `50 cr/回`）。Business 以上のベース生成 AI 委譲は `1.5x` ゲートウェイ倍率で精算されます。
- **Fail-Closed ＆ 100% 自動返金**: 残高不足時は有料実行を自動停止（超過設定が `stop` の場合）。上流 AI のタイムアウト／障害時は **前引きクレジットを 100% 自動返金**、二重課金は `Idempotency-Key` で防止します。
- **即時再開**: [hub.crossea.info/pricing](https://hub.crossea.info/pricing) でアップグレードまたは追加パック購入後、**IDE を再起動せず即座に作業を再開** できます。

---

## IDE 内の操作体験 / Built-In IDE Experience

- **10 言語対応サイドバー コントロールパネル**: 1 クリック OAuth・常時 ON/OFF・Antigravity 連動ステータス表示・5 モードプリセット（`balanced`, `web_craft`, `mobile_app`, `native_game`, `ai_gemini4`）・残高＆直近 5 件の消費クレジット／トークン履歴・42 カスタムコマンド。
- **4 つの定番コース（`ide_run_standard_course`）**: `vibe_to_commercial`, `release_to_growth_blast`, `weekly_growth_loop`, `native_systems_release` を 1 コマンドで完走。
- **幅広い対応スタック**: Web / SaaS（Next.js, React, Vue, Node, Python）、Mobile（Flutter, React Native, Swift, Kotlin）、Native / Game（.NET C#, C++17/20/23, Unity, Unreal, 組み込み RTOS）。

---

## セキュリティとプライバシー / Privacy & Security

- **Zero Data Retention**: 監査ソースコードはメモリ上のみで解析し永続保存しません。
- **OS キーチェーン保護**: 認証トークンは OS キーチェーン（`SecretStorage`）および権限 `0600` のローカル設定で安全に管理し、ワークスペースや Git へ平文保存しません。
- **Human-in-the-Loop（HITL）承認**: 本番 DB 変更・FTP 上書き・外部公開は明示承認と自動バックアップを必須化しています。

## 公式リンク / Official Links

- **製品紹介・音声付き解説動画**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)
- **料金プラン・クレジット購入**: [hub.crossea.info/pricing](https://hub.crossea.info/pricing)
- **コントロールハブ（機能 ON/OFF）**: [hub.crossea.info/ide-on](https://hub.crossea.info/ide-on)
- **セキュリティチェックシート**: [www.crossea.info/site/ide-on/security-sheet](https://www.crossea.info/site/ide-on/security-sheet)
