# Anti-Slop UI Prompt Templates (Copy & Paste)

## Template 1: 公式デザインシステム統合・仕様書先行プロンプト（汎用）
```markdown
以下の公式デザインシステムを参照し、一貫したプロフェッショナルな UI デザイン仕様書（DESIGN.md）を作成してから実装してください。

- 主軸（Primary）: [Apple HIG / Material Design 3 / Fluent 2 / IBM Carbon / Ant Design / デジタル庁 DADS / SmartHR]
- 補完比較（Secondary）: [例: Microsoft Fluent 2 (4px トークン), Google Material Design 3 (レスポンシブグリッド)]
- Spacing Scale: [4px 系 または 8px 系 — 混在厳禁]
- Expression Register: [R1 Utility / R2 Composed / R3 Expressive / R4 Experimental]

【必須ルール】
1. 曖昧な装飾ではなく、Design Tokens・Spacing Scale・Typography Scale・Grid・Visual Hierarchy・WCAG 2.2 AA・Responsive（1440px / 430px / 360px）を数値で定義すること。
2. AI スロップ禁止: 汎用的な紫青ネオン、装飾目的のグラスモーフィズム、同一サイズの 3 連アイコンカード Hero、カード三重入れ子、片側カラー縦帯、見出し上の大文字アイブロウ、グラデーション文字、絵文字アイコン、根拠のないダミー KPI を禁止する。
3. モーションは `transform` / `opacity` のみ、`300ms` 未満、`ease-out`（`ease-in` 禁止）、高頻度操作は 0ms、`prefers-reduced-motion` 準拠とする。
4. 仕様書確定後にページ・コンポーネントを生成し、最後に自己監査を行い `PASS / REVISE / ESCALATE` 判定と改善箇所を報告すること。
```

## Template 2: 高密度 SaaS ダッシュボード / 管理画面（R1 Utility）
```markdown
R1 Utility（実務ダッシュボード）として設計・実装してください。
- 主軸: IBM Carbon または Ant Design（補完: AWS Cloudscape のフィルター・テーブル設計、Microsoft Fluent 2 の 4px トークン）
- レイアウト: 固定サイドバー（240–260px、ソリッド面、1px border-right、浮遊シェル禁止）、1 画面 1 Primary CTA、トップナビ 5 項目以内。
- データ表現: 数値列は `font-variant-numeric: tabular-nums`、全状態（loading / empty / error / disabled / focus-visible）を実装。
- 過剰な `rounded-3xl`・グラスモーフィズム・飾り KPI カードを禁止し、実務ソフトとしての操作速度と視認性を最優先すること。
```

## Template 3: 日本語コーポレート / ブランド LP（R2 Composed 〜 R3 Expressive）
```markdown
R2 Composed（または R3 Expressive）の日本語ランディングページを設計・実装してください。
- 主軸: Apple HIG（補完: Vercel Geist のタイポグラフィ密度、デジタル庁 DADS の日本語アクセシビリティ）
- 情報構成: ファーストビューで「対象・課題・解決手段・1 つの主 CTA」を 3 秒以内に伝え、課題 → 解決策 → 根拠 → 次アクション順に構成する。
- 日本語組版: 見出し内に読点「、」を入れない、長文は左揃え・行間 1.6〜1.75・1 行 35〜45 字目安、写真上テキストにはコントラスト 4.5:1 以上の scrim を敷く。未提供の実績数値は捏造せず `【要確認】` と明記する。
- 3 連アイコンカードテンプレや見出し上アイブロウを禁止し、製品理解に直結する象徴的インタラクション（例: 料金試算・ライブプレビュー）を 1 つ組み込むこと。
```

## Template 4: 既存 UI の Anti-Slop 監査・研磨（Review Only / Refactor）
```markdown
対象フロントエンドコードを「Anti-Slop UI 監査モード」でレビューしてください（初回はファイル編集せず監査レポートのみ出力）。
- チェック観点:
  1. AI スロップ禁止パターン（紫青ネオン・不要 blur・3 連カード・片側縦線・アイブロウ・入れ子カード・絵文字アイコン）
  2. Spacing Scale / Design Tokens の一貫性とエレベーション二重宣言の有無
  3. モーション規律（`transition: all`・layout プロパティアニメーション・`ease-in`・`scale(0)`・`prefers-reduced-motion` 欠落）
  4. 人間工学＆WCAG 2.2 AA（Primary CTA 過多・タップ領域・コントラスト・3 幅オーバーフロー・欠落状態）
- 出力形式: `Verdict (PASS / REVISE / ESCALATE)` ＋ `[Severity] [Rule ID] file:line — 問題と具体的修正案`
```
