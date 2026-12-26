'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\trainingSessionCoach.js
/// 役割: vscode-extension\src\trainingSessionCoach.js モジュール（担当領域: 課金・クレジット精算・認証・OAuth・セッション・DB・永続化(Firestore/SQL/JSON)・外部API・Webhook・HTTP通信）
/// 主要定義: 関数/コンポーネント: normalizeTrainingFocus, escapeHtml, redactSecretsBasic, buildFocusSpotlight, coachIdeationToPlan, isTrackableJournalFile, createSessionJournal, recordSavedFileToJournal
/*** 重要要件・データ連動・セキュリティ制約: 課金/残高操作は Fail-Closed・冪等性・監査ログ整合を維持 / 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***/

const path = require('node:path');
const { resolveLocale } = require('./i18n');

const TRAINING_COACH_VERSION = '1.3.0';

const VALID_TRAINING_FOCUSES = [
  'all',
  'ideation_plan',
  'pm_management',
  'engineer_code',
  'design_ux_content',
  'qa_security',
  'ship_growth_ops',
];
const VALID_TRAINING_FOCUS_SET = new Set(VALID_TRAINING_FOCUSES);

function normalizeTrainingFocus(rawFocus, fallback = 'all') {
  const clean = String(rawFocus || '').trim().toLowerCase().replaceAll('-', '_');
  if (VALID_TRAINING_FOCUS_SET.has(clean)) return clean;
  const aliases = {
    ideation: 'ideation_plan',
    plan: 'ideation_plan',
    planning: 'ideation_plan',
    mind: 'ideation_plan',
    pm: 'pm_management',
    project: 'pm_management',
    code: 'engineer_code',
    engineer: 'engineer_code',
    dev: 'engineer_code',
    design: 'design_ux_content',
    ux: 'design_ux_content',
    ui: 'design_ux_content',
    qa: 'qa_security',
    security: 'qa_security',
    shield: 'qa_security',
    ship: 'ship_growth_ops',
    ops: 'ship_growth_ops',
    growth: 'ship_growth_ops',
  };
  if (aliases[clean]) return aliases[clean];
  return fallback;
}

const FOCUS_CATALOG = {
  all: {
    id: 'all',
    defaultPhaseId: 'ideation_planning',
    crosseaTools: '全 Crossea シリーズ（Mind / Project / PM / Ops / Shield / Visual / Motion / DB / FTP / Growth）',
    ja: {
      label: '全工程フル解説',
      short: '全工程',
      tagline: '想像→企画→PM→コード実装→UI/UX→QA/セキュリティ→配備・グロースまで全視点を統合解説',
      nonCodeFocus: [
        '想像を 8 要素で企画へ引き上げ、MVP 境界（やらないこと）と成功 KPI を決める',
        'PM が要件定義（機能＋非機能）・WBS・所有境界・リスク台帳・完了基準（DoD）を整える',
        'コード以外の UX 動線・法務/プライバシー・コスト試算・運用監視・顧客獲得ループまで繋げて考える',
      ],
      codeFocus: [
        '各関数・構文を選んだ理論的根拠・内部動作・代替案とのトレードオフを明文化する',
        '正常系だけでなく境界値・異常系・多層セキュリティ防御（Zero-Secret / 検証 / 認可）をコードで担保する',
      ],
      nextAction: 'まず「何を作らないか（MVP 境界）」と「このコードの入出力契約」を 1 行で言語化してから次工程へ進みましょう。',
    },
    en: {
      label: 'Full Lifecycle (All Lenses)',
      short: 'All Phases',
      tagline: 'Integrates Ideation→Planning, PM, Code Theory, UI/UX, QA/Security, and Ship/Growth end-to-end.',
      nonCodeFocus: [
        'Lift raw ideas into a concrete 8-element plan with explicit MVP non-goals and KPIs',
        'Structure functional + non-functional specs, WBS, ownership guards, and risk registers as PM',
        'Connect UX journeys, legal/privacy, unit economics, observability, and GTM feedback loops',
      ],
      codeFocus: [
        'Articulate WHY each function/library is chosen, how it executes, and trade-offs vs alternatives',
        'Enforce boundary safety, error handling, and Defense-in-Depth security in code',
      ],
      nextAction: 'Write down MVP non-goals and this module input/output contract before expanding scope.',
    },
  },
  ideation_plan: {
    id: 'ideation_plan',
    defaultPhaseId: 'ideation_planning',
    crosseaTools: 'Crossea Mind（7軸企画・課題整理・MVP境界・KPI・採算設計）',
    ja: {
      label: '想像⇒企画コーチ',
      short: '想像⇒企画',
      tagline: '思いつきを「誰のどんな課題を、最小コストでどう解くか」の実現可能な企画へ引き上げる',
      nonCodeFocus: [
        'ターゲットとペイン（誰がいつ困っていて、いま代替手段で何を我慢しているか）を具体化する',
        'MVP 境界（第 1 版で必ず入れる機能 3 つと、あえて入れない機能 3 つ）を決断する',
        'ビジネス採算・課金モデル・クラウド/AI API 原価・法務/個人情報リスクをコード前に試算する',
        '顧客ヒアリングやワイヤーフレームで「作る前に需要と導線のズレ」を検証する',
      ],
      codeFocus: [
        '企画で合意した 1 つのコア価値を最短で検証できる最小の入出力・API/画面に絞って実装する',
      ],
      nextAction: '8 要素診断の「不足している要素」から上位 3 つを選び、箇条書きで確定させましょう。',
    },
    en: {
      label: 'Ideation→Plan Coach',
      short: 'Ideation→Plan',
      tagline: 'Turns raw ideas into concrete, feasible product plans before writing large codebases.',
      nonCodeFocus: [
        'Pinpoint target user, painful moment, and shortcomings of current workarounds',
        'Lock MVP scope: 3 must-have features and 3 explicit v1 non-goals',
        'Estimate unit economics, cloud/AI API costs, and legal/privacy obligations upfront',
        'Validate demand and core user flow with prototypes before heavy engineering',
      ],
      codeFocus: [
        'Keep the first implementation focused strictly on proving the core value hypothesis',
      ],
      nextAction: 'Pick the top 3 missing elements from the 8-element diagnosis and lock them down.',
    },
  },
  pm_management: {
    id: 'pm_management',
    defaultPhaseId: 'pm_governance',
    crosseaTools: 'Crossea Project・Crossea PM（12種設計書・WBS・所有境界・リスク台帳・DoD）',
    ja: {
      label: 'PM として考える事',
      short: 'PM思考',
      tagline: '企画を迷わず実行できる要件定義・WBS・担当ファイル境界・完了条件・リスク管理へ分解する',
      nonCodeFocus: [
        '機能要件だけでなく非機能要件（応答速度・同時接続・バックアップ・セキュリティ）を明記する',
        'タスクを 0.5〜2 日単位の WBS に分解し、依存関係（クリティカルパス）と担当所有ファイルを切る',
        '手戻りを防ぐ「完了定義（DoD）」と、仕様変更を受け入れる優先度基準（MoSCoW 等）を合意する',
        '外部 API 障害・納期遅延・要件膨張に対するリスク台帳と代替プラン（Plan B）を事前に持つ',
      ],
      codeFocus: [
        'API / DB の入出力契約（インターフェース仕様）を先に固定し、複数担当や AI が並行実装しても衝突しない構造にする',
      ],
      nextAction: 'この作業の「完了定義（何が通れば OK か）」と「触ってよいファイル / 触らないファイル」を明文化しましょう。',
    },
    en: {
      label: 'PM Thinking & Governance',
      short: 'PM Thinking',
      tagline: 'Decomposes plans into unambiguous specs, WBS tasks, ownership guards, DoD, and risk controls.',
      nonCodeFocus: [
        'Specify both functional and non-functional requirements (latency, security, reliability, cost)',
        'Break work into 0.5–2 day WBS tasks with explicit dependencies and owned files',
        'Define clear Definition of Done (DoD) and priority rules (MoSCoW) to prevent scope creep',
        'Maintain a risk register with mitigation and fallback plans for external dependencies',
      ],
      codeFocus: [
        'Freeze API and data schemas first so parallel contributors and AI agents never collide',
      ],
      nextAction: 'Document explicit Definition of Done checks and owned-file boundaries for this task.',
    },
  },
  engineer_code: {
    id: 'engineer_code',
    defaultPhaseId: 'engineering_execution',
    crosseaTools: 'Crossea Dev / Native & Game (C++/C#) / Mobile Studio',
    ja: {
      label: 'エンジニアのコード理解',
      short: 'コード理解',
      tagline: 'なぜその関数・構文・アーキテクチャを選んだのか、なぜプログラムが成り立つのかを理論と実践で深掘りする',
      nonCodeFocus: [
        '実装前にシーケンス図・データ契約・失敗時の振る舞い（タイムアウト・ロールバック）を紙や図で整理する',
        '未来の自分やチームメイトが 5 分で読める命名・責務分離・ドキュメント方針を選ぶ',
      ],
      codeFocus: [
        '入力→契約検証→変換/処理→状態/I/O→出力の 5 段階と実行モデル（同期/非同期・メモリ）を理解する',
        '各関数・ライブラリ選定の理論的理由・内部仕組み・落とし穴・代替案とのトレードオフを説明する',
        '境界値（空・0・null・上限超過・不正型）をテストで自動検証できる粒度に関数を分割する',
      ],
      nextAction: '重要関数を 1 つ選び、「なぜこの関数が必要か・別の書き方と何が違うか」を自分の言葉で説明してみましょう。',
    },
    en: {
      label: 'Engineer Code Understanding',
      short: 'Code Theory',
      tagline: 'Deep-dives into WHY each function/construct was chosen, runtime mechanics, and engineering trade-offs.',
      nonCodeFocus: [
        'Sketch data contracts, sequence flow, and failure behavior before writing code',
        'Optimize naming, modular boundaries, and documentation for future maintainers',
      ],
      codeFocus: [
        'Trace Input → Contract → Transform → State/I/O → Output and execution model',
        'Explain rationale, internal mechanics, pitfalls, and alternatives for each key function',
        'Isolate pure logic so edge cases can be verified with fast deterministic tests',
      ],
      nextAction: 'Pick one key function and articulate why it is structured this way over alternatives.',
    },
  },
  design_ux_content: {
    id: 'design_ux_content',
    defaultPhaseId: 'engineering_execution',
    crosseaTools: 'Crossea Ops Web/UX・Visual・Motion・CMS・Translate・Editor',
    ja: {
      label: 'UI/UX・デザイン・動画/多言語',
      short: 'UI/UX・表現',
      tagline: '人間工学に基づく使いやすい画面導線・DESIGN.md 一貫性・アクセシビリティ・多言語/動画表現を磨く',
      nonCodeFocus: [
        'ユーザーが目的を達成するまでの画面遷移歩数・迷いポイント・エラー時の復帰導線を設計する',
        '配色（ベース＋アクセント 1 色）・余白スケール・可読性（WCAG コントラスト・日本語タイポグラフィ）を DESIGN.md で統一する',
        'PC 言語連動・多言語翻訳（専門用語辞書）や解説動画で「誰が見ても直感的に伝わる」体験を整える',
      ],
      codeFocus: [
        'セマンティック HTML・ARIA・キーボード操作・レスポンシブ崩れ防止・不要な重なりや視覚ノイズ排除を実装する',
      ],
      nextAction: '初見ユーザーが 10 秒以内に「次に何を押せばよいか」迷わないか、実画面で確認しましょう。',
    },
    en: {
      label: 'UI/UX, Design & Media',
      short: 'UI/UX & Media',
      tagline: 'Focuses on human-ergonomic flows, DESIGN.md craft, accessibility, motion clarity, and localization.',
      nonCodeFocus: [
        'Minimize cognitive load, step count, and dead-ends in user journeys',
        'Enforce consistent DESIGN.md color/spacing/typography tokens and WCAG contrast',
        'Deliver clear multilingual copy and collision-free visual/motion explainers',
      ],
      codeFocus: [
        'Use semantic HTML, ARIA attributes, keyboard navigation, and responsive layouts',
      ],
      nextAction: 'Verify a first-time user immediately understands the primary action within 10 seconds.',
    },
  },
  qa_security: {
    id: 'qa_security',
    defaultPhaseId: 'security_architecture',
    crosseaTools: 'Crossea Shield・Crossea Ops QA/SAIF・OSV CVE・仮想パッチ',
    ja: {
      label: 'QA・リリース前チェック＆セキュリティ',
      short: 'QA・防御',
      tagline: 'リリース前に品質と安全性をどう証明するか：テスト戦略・多層防御・Zero-Secret・CVE 監査の考え方',
      nonCodeFocus: [
        '「誰が何にアクセスできるか（認可・テナント境界）」と「秘密情報をどう守るか（Secret Manager / ZDR）」を一覧化する',
        '正常系だけでなく異常系・悪意ある入力（XSS / SQLi / SSRF / 権限昇格）を想定したテスト観点表を作る',
        'リリース判定ゲート（テスト全件合格・CVE 高危険度ゼロ・独立レビュアー承認）を仕組み化する',
      ],
      codeFocus: [
        '入力検証・出力エスケープ・Fail-Closed 認可・ハードコード秘密ゼロ・厳格 CSP をコードで検証する',
      ],
      nextAction: '「悪意ある入力が来たらどう壊れるか」を 3 パターン想定し、自動テストへ追加しましょう。',
    },
    en: {
      label: 'QA & Security-by-Design',
      short: 'QA & Security',
      tagline: 'Proves release readiness through automated QA gates, threat modeling, Zero-Secret, and Defense-in-Depth.',
      nonCodeFocus: [
        'Map RBAC/tenant boundaries and secret storage (Secret Manager / Zero Data Retention)',
        'Design adversarial test matrices covering XSS, injection, SSRF, and privilege escalation',
        'Enforce objective release gates: 100% green tests, zero high CVEs, and independent review',
      ],
      codeFocus: [
        'Validate inputs, escape outputs, fail closed on authz, and keep zero hardcoded secrets',
      ],
      nextAction: 'List 3 adversarial failure cases and turn each into an automated regression test.',
    },
  },
  ship_growth_ops: {
    id: 'ship_growth_ops',
    defaultPhaseId: 'release_observability',
    crosseaTools: 'Crossea DB・Crossea FTP・Crossea Growth・Crossea Tube',
    ja: {
      label: '配備・DB/FTP・運用・拡販グロース',
      short: '配備・拡販',
      tagline: '安全にリリースし、障害を即検知・復旧し、データと顧客の声から次の改善と売上成長へ繋げる',
      nonCodeFocus: [
        'OIDC 自動デプロイ・DB バックアップ/スナップショット・SHA-256 差分確認・1 クリックロールバック手順を整える',
        '4 Golden Signals（遅延・トラフィック・エラー率・飽和度）とコスト上限アラートを運用設計に組み込む',
        'リリース告知・LP/SEO/YouTube・GA4 ファネル分析・営業/CS フィードバックを次期企画（Phase 01）へ循環させる',
      ],
      codeFocus: [
        '構造化ログ（秘密情報マスキング済み）・ヘルスチェック・冪等なマイグレーションと安全なリトライを実装する',
      ],
      nextAction: '「本番でエラーが出たとき 5 分以内に切り戻す手順」と「リリース後に追う KPI 1 つ」を決めましょう。',
    },
    en: {
      label: 'Ship, DB/FTP, Ops & Growth',
      short: 'Ship & Growth',
      tagline: 'Covers safe deployments, backups/rollbacks, 4 Golden Signals observability, and GTM growth loops.',
      nonCodeFocus: [
        'Establish OIDC CI/CD, DB snapshots, SHA-256 diffs, and 5-minute rollback runbooks',
        'Monitor the 4 Golden Signals (latency, traffic, errors, saturation) and cost alerts',
        'Connect release announcements, SEO/analytics, and customer feedback back to Phase 01 planning',
      ],
      codeFocus: [
        'Emit secret-free structured logs, health checks, idempotent migrations, and bounded retries',
      ],
      nextAction: 'Verify your rollback runbook and define the #1 post-launch metric to watch.',
    },
  },
};

const IDEATION_ELEMENT_SPECS = [
  {
    id: 'target_pain',
    patterns: [/(?:誰|ユーザー|顧客|対象|向け|困って|課題|悩み|ペイン|店主|学生|初心者|社員|店舗|企業|個人)/i, /\b(?:target|user|customer|persona|audience|pain|problem|struggl)/i],
    ja: {
      title: '1. ターゲットと解決したい深い課題（誰の何の痛みか）',
      why: '「誰がいつ一番困っているか」が曖昧だと、機能が増えても誰にも刺さらない製品になります。',
      q: 'この仕組みを一番最初に使ってくれる具体的な人物（職種・年代・状況）は誰で、今どんな作業に一番困っていますか？',
      opts: ['特定の業務担当者（例: 店舗オーナー・事務担当）の日次手作業を削減する', '学習者・初心者（学生・新入社員）のつまずきを解消する', '開発チーム内の品質確認・運用ミスを自動化する'],
    },
    en: {
      title: '1. Target User & Core Pain Point',
      why: 'Without a specific persona and painful moment, features proliferate without real adoption.',
      q: 'Who is the exact first user, when do they feel this pain, and what workaround frustrates them today?',
      opts: ['Eliminate repetitive daily manual work for a specific role', 'Unblock learners/new hires on a concrete skill gap', 'Automate error-prone QA or ops workflows for a team'],
    },
  },
  {
    id: 'value_proposition',
    patterns: [/(?:価値|メリット|差別化|強み|なぜ|速く|安く|自動|簡単|1クリック|既存|競合)/i, /\b(?:value|benefit|uvp|unique|differenti|faster|cheaper|automat|competitor)/i],
    ja: {
      title: '2. 提供価値と差別化（なぜ既存手段ではなくこれを選ぶか）',
      why: 'Excel や既存無料ツールで済む場合、ユーザーは乗り換えてくれません。明確な優位点が必要です。',
      q: '既存のやり方（手作業・スプレッドシート・競合アプリ）と比べて、時間・コスト・安心感のどれが劇的に良くなりますか？',
      opts: ['作業時間を 1/5 以下に短縮する（自動化・テンプレート化）', '専門知識なしでもプロ品質・安全基準を満たせる', '散らばった複数ツールを 1 画面へ統合する'],
    },
    en: {
      title: '2. Unique Value Proposition & Differentiation',
      why: 'Users will not switch from spreadsheets or existing apps unless the advantage is unmistakable.',
      q: 'Compared to current alternatives, what improves dramatically (speed, cost, reliability, or ease)?',
      opts: ['Cut task time by 5x via automation', 'Deliver pro-grade safety/quality without specialist expertise', 'Unify fragmented workflows into one screen'],
    },
  },
  {
    id: 'mvp_scope',
    patterns: [/(?:mvp|最小|第1版|フェーズ|段階|やらない|優先|まず|最初は|コア機能|スコープ)/i, /\b(?:mvp|minimum|phase\s*1|non-goal|out of scope|priority|core feature|first version)/i],
    ja: {
      title: '3. MVP 境界（第 1 版で作る 3 機能 ＆ あえて作らないこと）',
      why: '思いついた機能を全部入れようとすると開発が終わりません。「作らない決断」が成功の鍵です。',
      q: '最初のリリース（2〜4 週間）で必ず入れるコア機能 3 つと、第 2 版以降へ見送る機能は何ですか？',
      opts: ['コア 1 画面＋最小データ保存だけでまず現場テストする', '管理画面・高度な権限・決済は第 2 版へ分離する', 'スマホ対応はまずレスポンシブ Web で検証し、次にネイティブ化する'],
    },
    en: {
      title: '3. MVP Scope & Explicit Non-Goals',
      why: 'Trying to build every idea in v1 stalls delivery; deciding what NOT to build is critical.',
      q: 'What are the 3 must-have features for v1, and what 3 features will you deliberately defer?',
      opts: ['Ship one core workflow + persistence first for field feedback', 'Defer advanced admin/billing/roles to v2', 'Validate with responsive web first before native apps'],
    },
  },
  {
    id: 'user_journey',
    patterns: [/(?:画面|遷移|フロー|ステップ|導線|入力|出力|ボタン|ログイン|通知|登録|検索|レポート)/i, /\b(?:flow|journey|screen|page|step|input|output|ux|ui|login|dashboard|report)/i],
    ja: {
      title: '4. ユーザー体験・画面導線（入口→コア行動→ゴール）',
      why: 'コードを書く前に「何を入力し、何が画面に出て、次に何を押すか」を描くと設計ブレが消えます。',
      q: 'ユーザーが最初に開いてから目的を達成するまでの 3〜5 ステップの画面と入出力はどうなりますか？',
      opts: ['入力フォーム → AI/自動処理 → 結果プレビュー → 保存/エクスポート', '一覧ダッシュボード → 詳細確認 → ワンクリック実行 → 履歴記録', '初回ウィザード → 定期自動実行 → 異常時だけ通知'],
    },
    en: {
      title: '4. Core User Journey & Input/Output Flow',
      why: 'Mapping screens, inputs, and outputs before coding prevents UI rework and schema churn.',
      q: 'What are the 3–5 concrete steps from first open to goal completion?',
      opts: ['Input form → Processing → Preview → Export/Save', 'Dashboard list → Detail view → 1-click action → Audit log', 'Guided setup → Automated background run → Alert on exception'],
    },
  },
  {
    id: 'success_kpi',
    patterns: [/(?:kpi|目標|指標|計測|売上|登録数|継続率|cvr|時間短縮|何人|件数|効果)/i, /\b(?:kpi|metric|goal|measure|retention|conversion|revenue|users|save.*hours)/i],
    ja: {
      title: '5. 成功基準・KPI（何をもって成功と判定するか）',
      why: '成功の数値目標がないと、リリース後に改善すべきか撤退すべきか判断できません。',
      q: 'リリース 1 か月後に「作って良かった」と判断できる具体的な数値目標を 1〜2 つ決めると何になりますか？',
      opts: ['週次アクティブ利用者（WAU）や継続利用率 40% 以上', '1 件あたりの業務処理時間を 30 分→5 分へ短縮', '問い合わせ・有料転換率（CVR）または初月売上目標'],
    },
    en: {
      title: '5. Measurable Success Metrics (KPIs)',
      why: 'Without quantitative success criteria, you cannot evaluate whether v1 succeeded or what to fix.',
      q: 'Which 1–2 concrete numbers 30 days after launch will prove this product works?',
      opts: ['Weekly active users or >=40% 4-week retention', 'Reduce per-task time from 30 min to 5 min', 'Conversion rate or first-month revenue target'],
    },
  },
  {
    id: 'business_cost',
    patterns: [/(?:課金|料金|無料|有料|予算|コスト|採算|月額|クレジット|収益|原価|マネタイズ)/i, /\b(?:pric|cost|budget|free|paid|subscription|revenue|monetiz|margin|credit)/i],
    ja: {
      title: '6. ビジネスモデル・運用コスト試算（収益とクラウド/AI 原価）',
      why: 'AI API やクラウド DB は利用増とともに課金が伸びます。原価と価格設計を先に抑える必要があります。',
      q: '無料/有料の線引き（月額・従量・買い切り・社内利用）と、月間のサーバー/AI API コスト上限はどうしますか？',
      opts: ['フリーミアム（無料枠＋月額/クレジット従量課金）で原価割れを防ぐ', '社内業務ツールとして固定予算上限（月額アラート）を設定する', 'クライアント受託/月額保守モデルで初期費＋運用費を回収する'],
    },
    en: {
      title: '6. Unit Economics, Pricing & Cost Caps',
      why: 'Cloud and AI API usage scales with traffic; pricing and budget caps must precede launch.',
      q: 'How will it be funded (SaaS, credits, internal ROI) and what is the monthly infra/AI cost cap?',
      opts: ['Freemium + usage/credit metering so heavy users stay profitable', 'Internal productivity tool with strict monthly cloud budget alerts', 'B2B retainer covering build + ongoing hosting/support'],
    },
  },
  {
    id: 'legal_security',
    patterns: [/(?:個人情報|プライバシー|法務|規約|セキュリティ|認証|権限|暗号|秘密|pii|gdpr|著作権|特商法)/i, /\b(?:privacy|legal|terms|security|auth|rbac|encrypt|secret|pii|gdpr|compliance|copyright)/i],
    ja: {
      title: '7. 法務・プライバシー・セキュリティ前提（個人情報・権限・規約）',
      why: '個人情報や外部 API キーの扱いは、後からコードだけで繕うのが最も高コストな領域です。',
      q: '扱うデータに個人情報・機密情報は含まれますか？ログイン権限の分離や利用規約/プライバシーポリシーは必要ですか？',
      opts: ['個人情報・秘密情報はサーバーへ保存しない（Zero Data Retention / ローカル完結）', '認証＋テナント分離＋Secret Manager で厳格に保護し、規約・特商法を整備する', '社内限定アクセス（SSO / IP 制限）で公開範囲を絞る'],
    },
    en: {
      title: '7. Legal, Privacy & Security Prerequisites',
      why: 'Retrofitting privacy, RBAC, and secret hygiene after launch is far costlier than designing them upfront.',
      q: 'Will you process PII or secrets? What auth boundaries, retention limits, and legal policies apply?',
      opts: ['Zero Data Retention / local-only processing where possible', 'Auth + tenant isolation + Secret Manager + Privacy Policy & Terms', 'Internal-only SSO / restricted network access'],
    },
  },
  {
    id: 'launch_ops',
    patterns: [/(?:リリース|公開|デプロイ|運用|サポート|問い合わせ|広報|営業|集客|seo|youtube|ストア|保守)/i, /\b(?:launch|deploy|release|ops|support|monitor|marketing|sales|seo|store|rollout)/i],
    ja: {
      title: '8. リリース・運用・集客計画（どう届けて、どう保守するか）',
      why: '「作って公開したら終わり」ではなく、誰がどうやって知って使い始め、不具合時にどう直すかが必須です。',
      q: '最初の 10 人のユーザーへどう届けますか？また公開後の不具合対応・バックアップ・問い合わせ窓口はどうしますか？',
      opts: ['クローズドβ（社内・知人 5〜10 名）で 1 週間試してから一般公開する', 'LP・SEO・SNS/YouTube 解説動画と問い合わせフォームを同時に整える', 'OIDC 自動デプロイ＋エラー監視＋ロールバック手順をリリース前に確認する'],
    },
    en: {
      title: '8. Launch, Operations & Go-To-Market Plan',
      why: 'Shipping code is day 1; distribution, monitoring, and support determine real-world outcomes.',
      q: 'How will your first 10 users discover it, and how will you monitor, support, and roll back issues?',
      opts: ['Run a 1-week closed beta with 5–10 real users before general launch', 'Prepare landing page, docs/video explainer, and support channel alongside release', 'Verify automated CI/CD, monitoring alerts, and rollback steps pre-launch'],
    },
  },
];

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function redactSecretsBasic(text) {
  return String(text || '')
    .replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[REDACTED_GOOGLE_KEY]')
    .replace(/\bsk_(?:live|test)_[0-9A-Za-z_]{10,}\b/g, '[REDACTED_STRIPE_KEY]')
    .replace(/\bsk-[0-9A-Za-z_\-]{16,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bgh[pousr]_[0-9A-Za-z]{16,}\b/g, '[REDACTED_GH_TOKEN]')
    .replace(/\bgithub_pat_[0-9A-Za-z_]{20,}\b/g, '[REDACTED_GH_TOKEN]')
    .replace(/\btdc_(?:live|oat|ort)_[0-9A-Za-z_-]{8,}\b/g, '[REDACTED_CROSSEA_KEY]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]')
    .replace(/\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/g, '[REDACTED_SLACK_TOKEN]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/=-]{12,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s"'<>]{6,}/gi, '[REDACTED_URL]')
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/((?:api[_-]?key|secret[_-]?key|access[_-]?token|password|passwd|private[_-]?key|database_url)\s*[:=]\s*["'`])([^"'`\s]{6,})(["'`])/gi, '$1[REDACTED]$3')
    .replace(/^([ \t]*[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|DATABASE_URL)[A-Z0-9_]*\s*=\s*)([^\s#"']{6,})/gim, '$1[REDACTED]');
}

function buildFocusSpotlight({ focus = 'all', filename = '', imports = [], level = 'beginner', locale = 'ja' } = {}) {
  const normFocus = normalizeTrainingFocus(focus, 'all');
  const activeLocale = resolveLocale(locale);
  const isJa = activeLocale === 'ja';
  const entry = FOCUS_CATALOG[normFocus] || FOCUS_CATALOG.all;
  const loc = isJa ? entry.ja : entry.en;
  const base = path.basename(String(filename || 'project'));
  const impPreview = Array.isArray(imports) && imports.length > 0 ? imports.slice(0, 4).join(', ') : (isJa ? '標準機能のみ' : 'stdlib only');
  return {
    focus: normFocus,
    label: loc.label,
    shortLabel: loc.short,
    tagline: loc.tagline,
    crosseaTools: entry.crosseaTools,
    defaultPhaseId: entry.defaultPhaseId,
    level: String(level || 'beginner'),
    nonCodeWork: loc.nonCodeFocus,
    codeWork: loc.codeFocus,
    fileApplication: isJa
      ? `対象「${base}」（主要依存: ${impPreview}）を【${loc.label}】の視点で点検すると、コード外の合意事項と実装品質の繋がりが明確になります。`
      : `Inspecting "${base}" (deps: ${impPreview}) through the [${loc.label}] lens connects non-code decisions directly to implementation quality.`,
    nextAction: loc.nextAction,
  };
}

function coachIdeationToPlan({
  ideaText = '',
  projectName = '',
  focus = 'ideation_plan',
  level = 'beginner',
  locale = 'ja',
} = {}) {
  const activeLocale = resolveLocale(locale);
  const isJa = activeLocale === 'ja';
  const normFocus = normalizeTrainingFocus(focus, 'ideation_plan');
  const safeIdea = redactSecretsBasic(String(ideaText || '').trim());
  const cleanProj = String(projectName || '').trim() || (isJa ? '新規アイデア企画' : 'New Product Plan');

  const elements = [];
  let detectedCount = 0;
  for (const spec of IDEATION_ELEMENT_SPECS) {
    const matched = safeIdea.length > 0 && spec.patterns.some((re) => re.test(safeIdea));
    if (matched) detectedCount += 1;
    const loc = isJa ? spec.ja : spec.en;
    elements.push({
      id: spec.id,
      title: loc.title,
      status: matched ? 'detected' : 'missing',
      whyImportant: loc.why,
      liftingQuestion: loc.q,
      suggestedOptions: loc.opts,
    });
  }

  const readinessScore = Math.round((detectedCount / IDEATION_ELEMENT_SPECS.length) * 100);
  const liftingQuestions = elements
    .filter((e) => e.status === 'missing')
    .map((e) => ({ id: e.id, title: e.title, question: e.liftingQuestion, options: e.suggestedOptions }));

  const focusSpotlight = buildFocusSpotlight({ focus: normFocus, filename: cleanProj, level, locale: activeLocale });
  const nonCodeWorkGuide = isJa
    ? [
        {
          stage: '01. 想像→企画（課題発見・価値仮説・MVP決断）',
          whatToDo: '「誰のどんな痛みを解決するか」「既存手段との違い」「第1版でやらないこと3つ」「成功KPI」「コスト上限」をA4 1枚の企画メモにまとめます。',
          whyItMatters: 'バイブコーディングの手戻り原因の多くは、企画の前提を決めずに大量のコードを生成してしまうことです。',
        },
        {
          stage: '02. PM の分解・合意形成（要件・WBS・所有境界）',
          whatToDo: '企画書から機能要件＋非機能要件を抜き出し、0.5〜2日単位のWBS・API/DB契約・担当ファイル境界・リスク台帳・完了定義（DoD）を整えます。',
          whyItMatters: '役割分担と完了定義が先に決まっていれば、チームもAIも衝突せず最速で前に進めます。',
        },
        {
          stage: '03. UX/画面導線・法務・セキュリティ前提設計',
          whatToDo: '画面遷移の歩数削減、個人情報・利用規約・特商法、権限ロール表、Secret Manager / Zero-Secret 運用を設計段階で合意します。',
          whyItMatters: '法務・権限・UX導線は後からコードだけで繕うのが最も高コストな領域です。',
        },
        {
          stage: '04. リリース準備・運用観測・拡販ループ',
          whatToDo: 'CI/CD自動ゲート・ロールバック手順・エラー監視・問い合わせ対応・GA4/SEO/営業引き継ぎまでを1本の運用フローとして整えます。',
          whyItMatters: 'ソフトウェアはリリースした瞬間からが本番。運用と顧客の声から次の企画へ回す仕組みが事業成長を決めます。',
        },
      ]
    : [
        {
          stage: '01. Ideation → Planning (Discovery, UVP & MVP)',
          whatToDo: 'Document target pain, differentiation, 3 explicit v1 non-goals, KPIs, and cost caps on one page before coding.',
          whyItMatters: 'Most vibe-coding rework comes from generating large codebases before locking scope and value.',
        },
        {
          stage: '02. PM Governance (Requirements, WBS & Ownership)',
          whatToDo: 'Extract functional + non-functional specs, 0.5–2 day WBS tasks, interface contracts, ownership guards, and risk registers.',
          whyItMatters: 'Clear boundaries and Definition of Done eliminate merge conflicts and ambiguity.',
        },
        {
          stage: '03. UX Flows, Legal & Security Prerequisites',
          whatToDo: 'Design low-friction user journeys, privacy/terms compliance, RBAC matrices, and Zero-Secret architecture upfront.',
          whyItMatters: 'Permissions, privacy, and UX architecture are the costliest things to retrofit after coding.',
        },
        {
          stage: '04. Launch Readiness, Observability & Growth Loop',
          whatToDo: 'Prepare CI gates, rollback runbooks, 4 Golden Signals alerts, support workflows, and analytics feeding back to Phase 01.',
          whyItMatters: 'Shipping is day 1; structured telemetry drives sustainable product growth.',
        },
      ];

  const slug = cleanProj.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'ideation-plan';
  const motionJson = {
    schemaVersion: '2.0',
    explainerId: `ideation-coach-${slug}`,
    projectName: cleanProj,
    diagramType: 'flow',
    audienceLevel: String(level || 'beginner'),
    locale: activeLocale,
    layoutPolicy: {
      collisionFreeCorridors: true,
      layerOrder: ['guides', 'inactive_edges', 'nodes', 'active_edges', 'pills'],
      calloutZone: 'dedicated_bottom_band',
    },
    graph: {
      summary: isJa
        ? `${cleanProj}：想像から企画・PM・実装・安全リリースへの昇華フロー`
        : `${cleanProj}: Lifting Imagination → Plan → PM → Build → Secure Launch`,
      nodes: [
        { id: 'n_idea', kind: 'entry', label: isJa ? '想像・アイデア' : 'Raw Idea', sublabel: isJa ? `充足 ${detectedCount}/8` : `Ready ${detectedCount}/8`, stageColumn: 0, stageRow: 0 },
        { id: 'n_plan', kind: 'service', label: isJa ? '企画 8 要素' : '8-Element Plan', sublabel: isJa ? 'MVP・KPI・法務' : 'MVP / KPI / Legal', stageColumn: 1, stageRow: 0 },
        { id: 'n_pm', kind: 'service', label: isJa ? 'PM 要件・WBS' : 'PM Spec & WBS', sublabel: isJa ? '所有境界・DoD' : 'Ownership & DoD', stageColumn: 2, stageRow: 0 },
        { id: 'n_ship', kind: 'output', label: isJa ? '実装・QA・安全配備' : 'Build, QA & Ship', sublabel: isJa ? 'テスト・多層防御' : 'Tests & Security', stageColumn: 3, stageRow: 0 },
      ],
      edges: [
        { id: 'e1', from: 'n_idea', to: 'n_plan', payloadLabel: isJa ? '不足要素を質問で補完' : 'Fill missing elements', kind: 'primary' },
        { id: 'e2', from: 'n_plan', to: 'n_pm', payloadLabel: isJa ? 'MVP・KPI・制約を引渡し' : 'Handoff MVP & KPIs', kind: 'primary' },
        { id: 'e3', from: 'n_pm', to: 'n_ship', payloadLabel: isJa ? 'WBS・I/F契約・DoD' : 'WBS & DoD gates', kind: 'primary' },
        { id: 'e4', from: 'n_ship', to: 'n_idea', payloadLabel: isJa ? '本番データから次期企画へ' : 'Telemetry → next idea', kind: 'bypass' },
      ],
    },
    scenes: [
      {
        sceneId: 'scene-1',
        stageTag: isJa ? 'STEP 01｜想像の読み取り' : 'STEP 01 | Read Raw Idea',
        title: isJa ? `企画成熟度 ${readinessScore}%（8 要素中 ${detectedCount} 要素を検出）` : `Plan Readiness ${readinessScore}% (${detectedCount}/8 detected)`,
        caption: isJa ? 'アイデア文から決まっている点と、コード前に決めるべき不足要素を切り分けます。' : 'Separate decided points from missing planning decisions before coding.',
        activeNodeIds: ['n_idea', 'n_plan'],
        activeEdgeIds: ['e1'],
        payloadBefore: safeIdea.slice(0, 120) || (isJa ? '初期アイデア' : 'Initial idea'),
        payloadAfter: isJa ? `充足 ${detectedCount}/8・不足 ${8 - detectedCount} 項目` : `${detectedCount}/8 ready, ${8 - detectedCount} missing`,
        durationMs: 4200,
        beats: [{ beatId: 'b1', camera: 'bridge', focusNodeIds: ['n_idea', 'n_plan'], focusEdgeIds: ['e1'], callout: { kind: 'point', title: isJa ? '手戻り防止の第一歩' : 'Prevent Rework Early', body: isJa ? '不足している企画要素を言語化してから実装に入ると設計ブレが激減します。' : 'Clarifying missing planning decisions before coding eliminates costly rewrites.' } }],
      },
    ],
  };

  const elemCards = elements.map((el) => `      <article class="el-card ${el.status === 'detected' ? 'is-ok' : 'is-miss'}">
        <div class="el-head">
          <h3>${escapeHtml(el.title)}</h3>
          <span class="el-pill ${el.status === 'detected' ? 'is-ok' : 'is-miss'}">${escapeHtml(el.status === 'detected' ? (isJa ? '読み取り済' : 'Detected') : (isJa ? '未決定・要検討' : 'Missing'))}</span>
        </div>
        <p class="el-why">${escapeHtml(el.whyImportant)}</p>
        <p class="el-q"><strong>${escapeHtml(isJa ? '企画に持ち上げる問い:' : 'Key Question:')}</strong> ${escapeHtml(el.liftingQuestion)}</p>
        <ul>${el.suggestedOptions.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>
      </article>`).join('\n');

  const ncCards = nonCodeWorkGuide.map((nc) => `      <article class="nc-card">
        <h3>${escapeHtml(nc.stage)}</h3>
        <p>${escapeHtml(nc.whatToDo)}</p>
        <p class="nc-why"><strong>${escapeHtml(isJa ? 'なぜ重要か:' : 'Why it matters:')}</strong> ${escapeHtml(nc.whyItMatters)}</p>
      </article>`).join('\n');

  const htmlContent = `<!doctype html>
<html lang="${escapeHtml(activeLocale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>${escapeHtml(cleanProj)} — ${escapeHtml(isJa ? '想像⇒企画コーチ ＆ 非コード実務ガイド' : 'Ideation-to-Plan Coach & Non-Code Guide')}</title>
  <style>
    :root { --paper:#FAF9F6; --surface:#FFFFFF; --tint:#F2F6F7; --ink:#1B262C; --muted:#526068; --teal:#1E4D5C; --border:#E2DDD5; --ok:#196949; --ok-bg:#EBF7F1; --warn:#A84A28; --warn-bg:#FDF2EE; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif; line-height:1.75; }
    main { max-width:980px; margin:0 auto; padding:28px 20px 52px; display:flex; flex-direction:column; gap:22px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:22px 24px; }
    .hero { border-top:4px solid var(--teal); }
    .kicker { font-size:12px; font-weight:700; color:var(--teal); letter-spacing:.04em; text-transform:uppercase; }
    h1 { margin:6px 0 10px; font-size:24px; color:var(--ink); }
    h2 { margin:0 0 12px; font-size:18px; color:var(--teal); border-bottom:1px solid var(--border); padding-bottom:8px; }
    .score-bar { display:inline-flex; gap:10px; align-items:center; background:var(--tint); border:1px solid var(--border); border-radius:999px; padding:5px 14px; font-size:13px; font-weight:700; color:var(--teal); }
    .idea-box { background:var(--tint); border-left:3px solid var(--teal); padding:12px 16px; border-radius:6px; margin-top:12px; font-size:14px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:12px; }
    .el-card, .nc-card { background:var(--paper); border:1px solid var(--border); border-radius:10px; padding:14px 16px; }
    .el-card.is-miss { border-left:3px solid var(--warn); }
    .el-card.is-ok { border-left:3px solid var(--ok); }
    .el-head { display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .el-head h3, .nc-card h3 { margin:0; font-size:15px; color:var(--ink); }
    .el-pill { font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; }
    .el-pill.is-ok { background:var(--ok-bg); color:var(--ok); }
    .el-pill.is-miss { background:var(--warn-bg); color:var(--warn); }
    .el-why, .el-q, .nc-why { font-size:13.5px; margin:8px 0; }
    ul { margin:6px 0 0; padding-left:18px; font-size:13px; }
    .footer { text-align:center; font-size:12px; color:var(--muted); }
  </style>
</head>
<body>
  <main>
    <header class="card hero">
      <span class="kicker">Crossea IDE-ON v${TRAINING_COACH_VERSION} · ${escapeHtml(focusSpotlight.label)}</span>
      <h1>${escapeHtml(cleanProj)} — ${escapeHtml(isJa ? '想像⇒企画コーチ診断書' : 'Ideation-to-Plan Coaching Sheet')}</h1>
      <div class="score-bar">${escapeHtml(isJa ? '企画成熟度スコア:' : 'Plan Readiness Score:')} ${readinessScore}% (${detectedCount} / 8)</div>
      <div class="idea-box"><strong>${escapeHtml(isJa ? '読み取った想像・アイデア:' : 'Analyzed Idea:')}</strong> ${escapeHtml(safeIdea || (isJa ? '（未入力 — 下の 8 要素の問いから企画を組み立てましょう）' : '(Empty — use the 8 questions below to shape your plan)'))}</div>
    </header>
    <section class="card">
      <h2>${escapeHtml(isJa ? '想像を企画へ持ち上げる 8 要素診断' : '8-Element Ideation-to-Plan Diagnosis')}</h2>
      <div class="grid">${elemCards}</div>
    </section>
    <section class="card">
      <h2>${escapeHtml(isJa ? 'コードで表現する以外の重要実務ガイド' : 'Essential Non-Code Engineering & Product Work')}</h2>
      <div class="grid">${ncCards}</div>
    </section>
    <section class="card">
      <h2>${escapeHtml(isJa ? `選択中の焦点（${focusSpotlight.label}）の重点チェック` : `Selected Focus Spotlight (${focusSpotlight.label})`)}</h2>
      <p>${escapeHtml(focusSpotlight.tagline)}</p>
      <p><strong>Crossea Tools:</strong> ${escapeHtml(focusSpotlight.crosseaTools)}</p>
      <ul>${[...focusSpotlight.nonCodeWork, ...focusSpotlight.codeWork].map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    </section>
    <footer class="footer">Crossea IDE-ON v${TRAINING_COACH_VERSION} Training Mode（Zero Data Retention・外部CDN不使用）</footer>
  </main>
</body>
</html>`;

  return {
    ok: true,
    version: TRAINING_COACH_VERSION,
    slug,
    projectName: cleanProj,
    focus: normFocus,
    level: String(level || 'beginner'),
    locale: activeLocale,
    readinessScore,
    detectedCount,
    missingCount: IDEATION_ELEMENT_SPECS.length - detectedCount,
    elements,
    liftingQuestions,
    nonCodeWorkGuide,
    focusSpotlight,
    htmlFilename: `${slug}.ideation-plan.html`,
    motionJsonFilename: `${slug}.ideation-plan.motion.json`,
    suggestedHtmlPath: `.crossea-training/${slug}.ideation-plan.html`,
    suggestedMotionJsonPath: `.crossea-training/${slug}.ideation-plan.motion.json`,
    motionJson,
    htmlContent,
  };
}

const EXCLUDED_PATH_SEGMENTS = new Set([
  'node_modules',
  '.git',
  '.crossea-training',
  'dist',
  'build',
  '.next',
  '__pycache__',
  '.venv',
  'venv',
]);

const EXCLUDED_FILE_RE = /(?:^|[/\\])(?:\.env(?:\.[^/\\]+)?|.*(?:secret|credential|private|id_rsa).*|.*\.(?:pem|key|p12|pfx|jks|keystore|png|jpg|jpeg|gif|webp|ico|pdf|docx|pptx|zip|vsix|mp4|webm))$/i;

function isTrackableJournalFile(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return false;
  if (EXCLUDED_FILE_RE.test(raw)) return false;
  const parts = raw.replaceAll('\\', '/').split('/');
  for (const part of parts) {
    if (EXCLUDED_PATH_SEGMENTS.has(part.toLowerCase())) return false;
  }
  return true;
}

function createSessionJournal(projectName = 'Workspace') {
  return {
    schemaVersion: '1.0',
    projectName: String(projectName || 'Workspace'),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ideaSummary: '',
    decisions: [],
    files: [],
    checksRun: [],
    deploySummary: '',
  };
}

function recordSavedFileToJournal(journal, { filePath, code = '', language = '' } = {}) {
  const next = journal && typeof journal === 'object' ? { ...journal } : createSessionJournal();
  if (!isTrackableJournalFile(filePath)) return next;
  const normPath = String(filePath).replaceAll('\\', '/');
  const redactedCode = redactSecretsBasic(String(code || '')).slice(0, 14_000);
  const existingFiles = Array.isArray(next.files) ? next.files.filter((f) => f && f.filename !== normPath) : [];
  existingFiles.unshift({
    filename: normPath,
    language: String(language || ''),
    code: redactedCode,
    updatedAt: new Date().toISOString(),
  });
  next.files = existingFiles.slice(0, 12);
  next.updatedAt = new Date().toISOString();
  return next;
}

function recordIdeationToJournal(journal, { ideaText = '', readinessScore = 0 } = {}) {
  const next = journal && typeof journal === 'object' ? { ...journal } : createSessionJournal();
  const safeIdea = redactSecretsBasic(String(ideaText || '').trim()).slice(0, 2000);
  if (safeIdea) next.ideaSummary = safeIdea;
  const decisions = Array.isArray(next.decisions) ? [...next.decisions] : [];
  decisions.unshift(`Ideation Coach 診断完了（企画成熟度 ${Number(readinessScore || 0)}%）`);
  next.decisions = decisions.slice(0, 20);
  next.updatedAt = new Date().toISOString();
  return next;
}

function recordEventToJournal(journal, { kind = 'decision', summary = '' } = {}) {
  const next = journal && typeof journal === 'object' ? { ...journal } : createSessionJournal();
  const safeSummary = redactSecretsBasic(String(summary || '').trim()).slice(0, 400);
  if (!safeSummary) return next;
  if (kind === 'check') {
    next.checksRun = [safeSummary, ...(Array.isArray(next.checksRun) ? next.checksRun : [])].slice(0, 20);
  } else if (kind === 'deploy') {
    next.deploySummary = safeSummary;
  } else {
    next.decisions = [safeSummary, ...(Array.isArray(next.decisions) ? next.decisions : [])].slice(0, 20);
  }
  next.updatedAt = new Date().toISOString();
  return next;
}

function compileSessionTrainingReport({
  projectName = '',
  ideaSummary = '',
  decisions = [],
  files = [],
  checksRun = [],
  deploySummary = '',
  focus = 'all',
  level = 'beginner',
  locale = 'ja',
  generatePackFn = null,
} = {}) {
  const activeLocale = resolveLocale(locale);
  const isJa = activeLocale === 'ja';
  const normFocus = normalizeTrainingFocus(focus, 'all');
  const cleanProj = String(projectName || '').trim() || (isJa ? 'バイブコーディング開発セッション' : 'Vibe-Coding Session');
  const safeIdea = redactSecretsBasic(String(ideaSummary || '').trim());
  const safeDeploy = redactSecretsBasic(String(deploySummary || '').trim());
  const cleanDecisions = (Array.isArray(decisions) ? decisions : []).map((d) => redactSecretsBasic(String(d || '').trim())).filter(Boolean).slice(0, 20);
  const cleanChecks = (Array.isArray(checksRun) ? checksRun : []).map((c) => redactSecretsBasic(String(c || '').trim())).filter(Boolean).slice(0, 20);
  const validFiles = (Array.isArray(files) ? files : []).filter((f) => f && String(f.filename || '').trim()).slice(0, 12);

  const ideation = coachIdeationToPlan({
    ideaText: safeIdea,
    projectName: cleanProj,
    focus: normFocus,
    level,
    locale: activeLocale,
  });
  const focusSpotlight = buildFocusSpotlight({
    focus: normFocus,
    filename: cleanProj,
    imports: validFiles.map((f) => path.basename(String(f.filename))),
    level,
    locale: activeLocale,
  });

  const fileSummaries = validFiles.map((f) => {
    const fname = String(f.filename);
    const fcode = redactSecretsBasic(String(f.code || ''));
    const lineCount = fcode ? fcode.split(/\r?\n/).length : 0;
    if (typeof generatePackFn === 'function') {
      const pack = generatePackFn({
        filename: fname,
        code: fcode,
        language: String(f.language || ''),
        level,
        focus: normFocus,
        locale: activeLocale,
        projectName: cleanProj,
      });
      return {
        filename: fname,
        language: pack.summary?.languageLabel || String(f.language || 'Source'),
        lineCount: pack.summary?.lineCount || lineCount,
        summary: pack.programTheory?.intro || pack.programTheory?.overview || `${path.basename(fname)} (${lineCount} lines)`,
        topDeepDive: Array.isArray(pack.functionDeepDives) && pack.functionDeepDives[0] ? pack.functionDeepDives[0] : null,
      };
    }
    return {
      filename: fname,
      language: String(f.language || path.extname(fname).replace('.', '') || 'Source'),
      lineCount,
      summary: `${path.basename(fname)} (${lineCount} lines)`,
      topDeepDive: null,
    };
  });

  const slug = cleanProj.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'session-report';
  const motionJson = {
    schemaVersion: '2.0',
    explainerId: `session-report-${slug}`,
    projectName: cleanProj,
    diagramType: 'flow',
    audienceLevel: String(level || 'beginner'),
    locale: activeLocale,
    layoutPolicy: {
      collisionFreeCorridors: true,
      layerOrder: ['guides', 'inactive_edges', 'nodes', 'active_edges', 'pills'],
      calloutZone: 'dedicated_bottom_band',
    },
    graph: {
      summary: isJa ? `${cleanProj}（${focusSpotlight.label}）プロジェクト横断フロー` : `${cleanProj} (${focusSpotlight.label}) End-to-End Flow`,
      nodes: [
        { id: 'n_plan', kind: 'entry', label: isJa ? '01. 想像・企画' : '01. Ideation & Plan', sublabel: isJa ? `成熟度 ${ideation.readinessScore}%` : `Ready ${ideation.readinessScore}%`, stageColumn: 0, stageRow: 0 },
        { id: 'n_pm', kind: 'service', label: isJa ? '02. PM 要件・決定' : '02. PM & Decisions', sublabel: isJa ? `決定 ${cleanDecisions.length} 件` : `${cleanDecisions.length} decisions`, stageColumn: 1, stageRow: 0 },
        { id: 'n_code', kind: 'service', label: isJa ? '03. 実装ファイル群' : '03. Changed Files', sublabel: isJa ? `${fileSummaries.length} ファイル` : `${fileSummaries.length} files`, stageColumn: 2, stageRow: 0 },
        { id: 'n_ship', kind: 'output', label: isJa ? '04. QA・安全配備' : '04. QA & Deploy', sublabel: isJa ? `検証 ${cleanChecks.length} 件` : `${cleanChecks.length} checks`, stageColumn: 3, stageRow: 0 },
      ],
      edges: [
        { id: 'e_p_pm', from: 'n_plan', to: 'n_pm', payloadLabel: isJa ? 'MVP・KPI・制約' : 'MVP & KPIs', kind: 'primary' },
        { id: 'e_pm_c', from: 'n_pm', to: 'n_code', payloadLabel: isJa ? 'WBS・I/F契約' : 'WBS & Contracts', kind: 'primary' },
        { id: 'e_c_s', from: 'n_code', to: 'n_ship', payloadLabel: isJa ? 'テスト・セキュリティ' : 'Tests & Security', kind: 'primary' },
        { id: 'e_loop', from: 'n_ship', to: 'n_plan', payloadLabel: isJa ? '運用データ→次期企画' : 'Telemetry → Next Plan', kind: 'bypass' },
      ],
    },
    scenes: [
      {
        sceneId: 's-overview',
        stageTag: isJa ? `STEP 01｜焦点: ${focusSpotlight.shortLabel}` : `STEP 01 | Focus: ${focusSpotlight.shortLabel}`,
        title: isJa ? `${cleanProj} の全工程トレーサビリティ` : `End-to-End Traceability of ${cleanProj}`,
        caption: isJa
          ? `企画成熟度 ${ideation.readinessScore}%・決定 ${cleanDecisions.length} 件・変更 ${fileSummaries.length} ファイル・検証 ${cleanChecks.length} 件を統合しました。`
          : `Unified ${ideation.readinessScore}% plan readiness, ${cleanDecisions.length} decisions, ${fileSummaries.length} files, and ${cleanChecks.length} checks.`,
        activeNodeIds: ['n_plan', 'n_pm', 'n_code', 'n_ship'],
        activeEdgeIds: ['e_p_pm', 'e_pm_c', 'e_c_s'],
        payloadBefore: safeIdea.slice(0, 100) || cleanProj,
        payloadAfter: safeDeploy.slice(0, 100) || (isJa ? 'リリース準備完了' : 'Release Ready'),
        durationMs: 4400,
        beats: [{ beatId: 'b1', camera: 'overview', focusNodeIds: ['n_plan', 'n_pm', 'n_code', 'n_ship'], focusEdgeIds: ['e_p_pm', 'e_pm_c', 'e_c_s'], callout: { kind: 'detail', title: focusSpotlight.label, body: focusSpotlight.tagline } }],
      },
    ],
  };

  const fileCardsHtml = fileSummaries.length > 0
    ? fileSummaries.map((fs) => `      <article class="sub-card">
        <div class="row-head"><h3>${escapeHtml(fs.filename)}</h3><span class="pill">${escapeHtml(fs.language)} · ${Number(fs.lineCount)} lines</span></div>
        <p>${escapeHtml(fs.summary)}</p>
        ${fs.topDeepDive ? `<p><strong>${escapeHtml(isJa ? 'なぜこの関数か:' : 'Why this function:')}</strong> ${escapeHtml(fs.topDeepDive.name)} — ${escapeHtml(fs.topDeepDive.whyTheory || fs.topDeepDive.why || '')}</p>` : ''}
      </article>`).join('\n')
    : `<p>${escapeHtml(isJa ? '対象ファイルは未登録です（開いているファイルや保存ファイルが自動連携されます）。' : 'No source files attached yet.')}</p>`;

  const htmlContent = `<!doctype html>
<html lang="${escapeHtml(activeLocale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>${escapeHtml(cleanProj)} — ${escapeHtml(isJa ? 'バイブコーディング総合トレーニングレポート' : 'Comprehensive Vibe-Coding Training Report')}</title>
  <style>
    :root { --paper:#FAF9F6; --surface:#FFFFFF; --tint:#F2F6F7; --ink:#1B262C; --muted:#526068; --teal:#1E4D5C; --border:#E2DDD5; }
    * { box-sizing:border-box; }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif; line-height:1.75; }
    main { max-width:1000px; margin:0 auto; padding:28px 20px 56px; display:flex; flex-direction:column; gap:22px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:22px 24px; }
    .hero { border-top:4px solid var(--teal); }
    .kicker { font-size:12px; font-weight:700; color:var(--teal); letter-spacing:.04em; text-transform:uppercase; }
    h1 { margin:6px 0 10px; font-size:25px; }
    h2 { margin:0 0 12px; font-size:18px; color:var(--teal); border-bottom:1px solid var(--border); padding-bottom:8px; }
    .metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:10px; margin-top:12px; }
    .metric { background:var(--tint); border:1px solid var(--border); border-radius:8px; padding:10px 14px; }
    .metric span { display:block; font-size:11.5px; color:var(--muted); }
    .metric strong { font-size:19px; color:var(--teal); }
    .sub-card { background:var(--paper); border:1px solid var(--border); border-radius:9px; padding:14px 16px; margin-bottom:10px; }
    .row-head { display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
    .row-head h3 { margin:0; font-size:15px; }
    .pill { font-size:11.5px; font-weight:700; color:var(--teal); background:var(--tint); border:1px solid var(--border); border-radius:999px; padding:2px 9px; }
    .cols { display:grid; grid-template-columns:repeat(auto-fit,minmax(290px,1fr)); gap:14px; }
    ul { margin:6px 0 0; padding-left:18px; font-size:13.5px; }
    .footer { text-align:center; font-size:12px; color:var(--muted); }
  </style>
</head>
<body>
  <main>
    <header class="card hero">
      <span class="kicker">Crossea IDE-ON v${TRAINING_COACH_VERSION} · ${escapeHtml(focusSpotlight.label)}</span>
      <h1>${escapeHtml(cleanProj)} — ${escapeHtml(isJa ? 'バイブコーディング総合トレーニングレポート' : 'Vibe-Coding Comprehensive Training Report')}</h1>
      <p>${escapeHtml(focusSpotlight.tagline)}</p>
      <div class="metrics">
        <div class="metric"><span>${escapeHtml(isJa ? '出力の焦点' : 'Focus Lens')}</span><strong>${escapeHtml(focusSpotlight.shortLabel)}</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? '企画成熟度' : 'Plan Readiness')}</span><strong>${ideation.readinessScore}%</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? '対象ファイル数' : 'Tracked Files')}</span><strong>${fileSummaries.length}</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? '検証・ゲート記録' : 'Checks Run')}</span><strong>${cleanChecks.length}</strong></div>
      </div>
    </header>
    <section class="card">
      <h2>${escapeHtml(isJa ? `1. 選択中の焦点（${focusSpotlight.label}）— 非コード作業 ＆ コード作業の要点` : `1. Focus Spotlight (${focusSpotlight.label}) — Non-Code & Code Essentials`)}</h2>
      <p><strong>Crossea Tools:</strong> ${escapeHtml(focusSpotlight.crosseaTools)}</p>
      <div class="cols">
        <div class="sub-card"><h3>${escapeHtml(isJa ? 'コード以外で考え・決めるべき作業' : 'Non-Code Decisions & Work')}</h3><ul>${focusSpotlight.nonCodeWork.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
        <div class="sub-card"><h3>${escapeHtml(isJa ? 'コード・技術面で確認すべき要点' : 'Code & Technical Essentials')}</h3><ul>${focusSpotlight.codeWork.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
      </div>
    </section>
    <section class="card">
      <h2>${escapeHtml(isJa ? '2. 想像⇒企画 8 要素の到達状況 ＆ 意思決定ログ' : '2. Ideation-to-Plan Readiness & Decisions Log')}</h2>
      <p><strong>${escapeHtml(isJa ? '企画サマリー:' : 'Idea Summary:')}</strong> ${escapeHtml(safeIdea || (isJa ? '（未入力）' : '(Not provided)'))}</p>
      <div class="cols">
        <div class="sub-card"><h3>${escapeHtml(isJa ? '未決定・次に取り組みたい企画要素' : 'Missing Planning Elements')}</h3><ul>${ideation.liftingQuestions.length > 0 ? ideation.liftingQuestions.map((q) => `<li><strong>${escapeHtml(q.title)}</strong>: ${escapeHtml(q.question)}</li>`).join('') : `<li>${escapeHtml(isJa ? '全 8 要素が網羅されています。' : 'All 8 planning elements covered.')}</li>`}</ul></div>
        <div class="sub-card"><h3>${escapeHtml(isJa ? 'セッション中の意思決定ログ' : 'Session Decisions Log')}</h3><ul>${cleanDecisions.length > 0 ? cleanDecisions.map((d) => `<li>${escapeHtml(d)}</li>`).join('') : `<li>${escapeHtml(isJa ? '意思決定ログは自動記録または入力で追記されます。' : 'Decisions recorded during the session appear here.')}</li>`}</ul></div>
      </div>
    </section>
    <section class="card">
      <h2>${escapeHtml(isJa ? '3. 変更・作成された複数ファイルの横断解説（理論と実践）' : '3. Multi-File Code Walkthrough (Theory & Practice)')}</h2>
      ${fileCardsHtml}
    </section>
    <section class="card">
      <h2>${escapeHtml(isJa ? '4. リリース前チェック・セキュリティ検証・デプロイ記録' : '4. Pre-Release Checks, Security & Deployment Record')}</h2>
      <ul>${cleanChecks.length > 0 ? cleanChecks.map((c) => `<li>${escapeHtml(c)}</li>`).join('') : `<li>${escapeHtml(isJa ? 'テスト・セキュリティ監査・デプロイ記録を集約します。' : 'Tests, security audits, and deploy checks appear here.')}</li>`}</ul>
      ${safeDeploy ? `<p><strong>${escapeHtml(isJa ? 'デプロイ記録:' : 'Deploy Summary:')}</strong> ${escapeHtml(safeDeploy)}</p>` : ''}
    </section>
    <footer class="footer">Crossea IDE-ON v${TRAINING_COACH_VERSION} Session Training Report（Zero Data Retention・外部CDN不使用）</footer>
  </main>
</body>
</html>`;

  const sections = [
    {
      heading: isJa ? `選択中の焦点: ${focusSpotlight.label}` : `Focus Lens: ${focusSpotlight.label}`,
      body: focusSpotlight.tagline,
      bullets: [...focusSpotlight.nonCodeWork, ...focusSpotlight.codeWork],
      code: '',
    },
    {
      heading: isJa ? '想像⇒企画 8 要素診断 ＆ 意思決定ログ' : 'Ideation-to-Plan Diagnosis & Decisions',
      body: safeIdea,
      bullets: [...ideation.liftingQuestions.map((q) => `${q.title}: ${q.question}`), ...cleanDecisions],
      code: '',
    },
    {
      heading: isJa ? '変更ファイル横断解説（理論と実践）' : 'Multi-File Theory & Practice Walkthrough',
      body: '',
      bullets: fileSummaries.map((fs) => `${fs.filename} (${fs.language}, ${fs.lineCount}行): ${fs.summary}`),
      code: '',
    },
    {
      heading: isJa ? 'リリース前チェック・セキュリティ・デプロイ記録' : 'QA Checks, Security & Deploy Summary',
      body: safeDeploy,
      bullets: cleanChecks,
      code: '',
    },
  ];

  return {
    ok: true,
    version: TRAINING_COACH_VERSION,
    slug,
    projectName: cleanProj,
    focus: normFocus,
    level: String(level || 'beginner'),
    locale: activeLocale,
    focusSpotlight,
    ideationDiagnosis: {
      readinessScore: ideation.readinessScore,
      detectedCount: ideation.detectedCount,
      missingCount: ideation.missingCount,
      liftingQuestions: ideation.liftingQuestions,
    },
    fileCount: fileSummaries.length,
    fileSummaries,
    decisions: cleanDecisions,
    checksRun: cleanChecks,
    deploySummary: safeDeploy,
    sections,
    htmlFilename: `${slug}.session-report.html`,
    motionJsonFilename: `${slug}.session-report.motion.json`,
    suggestedHtmlPath: `.crossea-training/${slug}.session-report.html`,
    suggestedMotionJsonPath: `.crossea-training/${slug}.session-report.motion.json`,
    motionJson,
    htmlContent,
  };
}

/**
 * Generate a Crossea DB v1.3.0 Training Pack (Zero-PII HTML Textbook + Collision-Free Motion DSL v2.0 JSON)
 * from Crossea DB outputs: Wiremap model, Schema Drift report, Security Rules audit,
 * Performance/Cost audit, and SQL Migration Diff + Auto-Rollback SQL.
 * Works on-demand even when BOTH alwaysOn=false and trainingMode=false.
 */
function generateDbTrainingPack({
  projectName = 'Database Project',
  wiremap = null,
  driftReport = null,
  rulesAudit = null,
  perfAudit = null,
  migrationPlan = null,
  level = 'beginner',
  focus = 'ship_growth_ops',
  locale = 'ja',
} = {}) {
  const activeLocale = resolveLocale(locale);
  const isJa = activeLocale === 'ja';
  const normFocus = normalizeTrainingFocus(focus, 'ship_growth_ops');
  const cleanProj = redactSecretsBasic(String(projectName || wiremap?.projectName || 'Database Project').trim()) || 'Database Project';
  const focusSpotlight = buildFocusSpotlight({
    focus: normFocus,
    filename: cleanProj,
    imports: ['crossea-db'],
    level,
    locale: activeLocale,
  });
  const slug = cleanProj
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'crossea-db';

  const entities = Array.isArray(wiremap?.detail?.entities) ? wiremap.detail.entities : [];
  const relations = Array.isArray(wiremap?.detail?.relations) ? wiremap.detail.relations : [];
  const domainGroups = Array.isArray(wiremap?.detail?.domainGroups)
    ? wiremap.detail.domainGroups
    : Array.from(new Set(entities.map((e) => e.domainGroup || 'Core Domain')));

  const driftObj = driftReport || wiremap?.driftReport || null;
  const rulesObj = rulesAudit || wiremap?.rulesAudit || { engine: 'none', criticalCount: 0, warningCount: 0, issues: [] };
  const perfObj = perfAudit || wiremap?.perfAudit || { summary: { critical: 0, high: 0, medium: 0, low: 0, total: 0 }, findings: [] };
  const migObj = migrationPlan || wiremap?.migrationPlan || null;

  const driftTotal = Number(driftObj?.summary?.totalDrifts || 0);
  const rulesIssues = Array.isArray(rulesObj?.issues) ? rulesObj.issues : [];
  const perfFindings = Array.isArray(perfObj?.findings) ? perfObj.findings : [];
  const migStatements = Array.isArray(migObj?.statements) ? migObj.statements : [];

  // Unified Motion DSL v2.0 (5-stage horizontal lane with canonical graph wrapper + backward-compat top-level aliases)
  const motionNodes = [
    { id: 'db_wiremap', kind: 'input', label: isJa ? '1. 4層Wiremap・ER' : '1. Wiremap & ER', sublabel: `${entities.length} entities / ${domainGroups.length} domains`, subtitle: `${entities.length} entities / ${domainGroups.length} domains`, stageColumn: 0, stageRow: 0, x: 40, y: 120, width: 200, height: 84 },
    { id: 'db_drift', kind: 'validate', label: isJa ? '2. スキーマドリフト' : '2. Schema Drift', sublabel: `${driftTotal} drifts`, subtitle: `${driftTotal} drifts`, stageColumn: 1, stageRow: 0, x: 280, y: 120, width: 200, height: 84 },
    { id: 'db_audit', kind: 'process', label: isJa ? '3. Rules・性能監査' : '3. Rules & Perf Audit', sublabel: `Rules:${rulesIssues.length} / Perf:${perfFindings.length}`, subtitle: `Rules:${rulesIssues.length} / Perf:${perfFindings.length}`, stageColumn: 2, stageRow: 0, x: 520, y: 120, width: 200, height: 84 },
    { id: 'db_migrate', kind: 'state', label: isJa ? '4. SQL差分・ロールバック' : '4. SQL Migration', sublabel: `${migStatements.length} DDL stmts`, subtitle: `${migStatements.length} DDL stmts`, stageColumn: 3, stageRow: 0, x: 760, y: 120, width: 200, height: 84 },
    { id: 'db_approve', kind: 'output', label: isJa ? '5. Chrome有視線承認' : '5. Visual Approval', sublabel: 'SHA-256 + Snapshot', subtitle: 'SHA-256 + Snapshot', stageColumn: 4, stageRow: 0, x: 1000, y: 120, width: 200, height: 84 },
  ];
  const motionEdges = [
    { id: 'e_wm_drift', from: 'db_wiremap', to: 'db_drift', kind: 'flow', label: isJa ? '差分比較' : 'Compare', payloadLabel: isJa ? '差分比較' : 'Compare' },
    { id: 'e_drift_audit', from: 'db_drift', to: 'db_audit', kind: 'flow', label: isJa ? '安全検証' : 'Audit', payloadLabel: isJa ? '安全検証' : 'Audit' },
    { id: 'e_audit_mig', from: 'db_audit', to: 'db_migrate', kind: 'flow', label: isJa ? 'DDL生成' : 'Plan DDL', payloadLabel: isJa ? 'DDL生成' : 'Plan DDL' },
    { id: 'e_mig_approve', from: 'db_migrate', to: 'db_approve', kind: 'flow', label: isJa ? '承認ゲート' : 'HITL Gate', payloadLabel: isJa ? '承認ゲート' : 'HITL Gate' },
  ];
  const motionScenes = motionNodes.map((n, idx) => ({
    id: `scene_${idx + 1}`,
    sceneId: `scene-${idx + 1}`,
    title: n.label,
    stageTag: `STEP ${idx + 1}`,
    durationSec: 4,
    durationMs: 4000,
    highlightNodeId: n.id,
    activeNodeIds: [n.id],
    activeEdgeIds: idx > 0 ? [motionEdges[idx - 1].id] : [],
    caption: `${n.label} (${n.sublabel})`,
    calloutTitle: n.label,
    calloutBody: `${n.label} (${n.sublabel})`,
    beats: [{ beatId: `b-${idx + 1}`, label: n.sublabel }],
  }));
  const motionJson = {
    schemaVersion: '2.0',
    explainerId: `db-training-${slug}`,
    projectName: cleanProj,
    diagramType: 'db_architecture',
    locale: activeLocale,
    generator: `crossea-ide-on-db-training-${TRAINING_COACH_VERSION}`,
    title: `${cleanProj} — Crossea DB Architecture & Safe Ops`,
    fps: 30,
    canvas: { width: 1280, height: 720 },
    layoutPolicy: {
      collisionFree: true,
      collisionFreeCorridors: true,
      corridorPaddingPx: 24,
      zOrderLayers: 5,
      layerOrder: ['background', 'corridors', 'edges', 'nodes', 'pills'],
    },
    graph: {
      summary: `${cleanProj}: ${entities.length} entities, ${driftTotal} drifts, ${migStatements.length} DDL statements`,
      nodes: motionNodes,
      edges: motionEdges,
    },
    nodes: motionNodes,
    edges: motionEdges,
    scenes: motionScenes,
  };

  const safeForwardSql = migObj?.forwardSqlScript ? redactSecretsBasic(String(migObj.forwardSqlScript)) : '';
  const safeRollbackSql = migObj?.rollbackSqlScript ? redactSecretsBasic(String(migObj.rollbackSqlScript)) : '';

  const entityRowsHtml = entities.slice(0, 40).map((e) =>
    `<tr><td><code>${escapeHtml(redactSecretsBasic(e.displayName || e.name))}</code></td><td>${escapeHtml(redactSecretsBasic(e.domainGroup || 'Core Domain'))}</td><td>${escapeHtml(redactSecretsBasic(e.dbEngine || '-'))}</td><td>${Array.isArray(e.fields) ? e.fields.length : 0}</td><td><code>${escapeHtml(redactSecretsBasic(e.changeStatus || 'unchanged'))}</code></td></tr>`
  ).join('') || `<tr><td colspan="5">${escapeHtml(isJa ? 'エンティティ情報なし（crossea-db map で自動生成できます）' : 'No entities supplied yet.')}</td></tr>`;

  const driftRowsHtml = (Array.isArray(driftObj?.entities) ? driftObj.entities.filter((e) => e.status !== 'unchanged') : [])
    .slice(0, 30)
    .map((d) => `<li><strong>[${escapeHtml(redactSecretsBasic(String(d.status || '').toUpperCase()))}]</strong> <code>${escapeHtml(redactSecretsBasic(d.entityName))}</code> (${Array.isArray(d.fieldDrifts) ? d.fieldDrifts.length : 0} field diffs${d.breaking ? ' — BREAKING' : ''})</li>`)
    .join('') || `<li>${escapeHtml(isJa ? 'スキーマドリフトは検出されていません。' : 'No schema drift detected.')}</li>`;

  const auditItemsHtml = [
    ...rulesIssues.map((i) => `<li><strong>[RULES/${escapeHtml(redactSecretsBasic(String(i.severity || 'warn').toUpperCase()))}]</strong> ${escapeHtml(redactSecretsBasic(i.message || i.id || ''))}</li>`),
    ...perfFindings.map((f) => `<li><strong>[PERF/${escapeHtml(redactSecretsBasic(String(f.severity || 'medium').toUpperCase()))}]</strong> <code>${escapeHtml(redactSecretsBasic(f.target || ''))}</code>: ${escapeHtml(redactSecretsBasic(f.title || f.message || ''))} — ${escapeHtml(redactSecretsBasic(f.recommendation || ''))}</li>`),
  ].join('') || `<li>${escapeHtml(isJa ? 'Security Rules / パフォーマンス監査の重大な問題は検出されていません。' : 'No critical Rules or Performance findings.')}</li>`;

  const htmlContent = `<!doctype html>
<html lang="${escapeHtml(activeLocale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>${escapeHtml(cleanProj)} — Crossea DB Training Pack v${TRAINING_COACH_VERSION}</title>
  <style>
    :root { --bg:#f5f7f8; --card:#ffffff; --fg:#182026; --muted:#52606d; --border:#d9e2ec; --teal:#0f766e; --tint:#e6f4f2; --warn:#b45309; --err:#b91c1c; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:"IBM Plex Sans JP","Segoe UI",sans-serif; background:var(--bg); color:var(--fg); line-height:1.6; }
    main { max-width:1080px; margin:0 auto; padding:24px 16px 48px; display:flex; flex-direction:column; gap:18px; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:20px; }
    .kicker { display:inline-block; font-size:12px; font-weight:700; color:var(--teal); background:var(--tint); border:1px solid var(--border); border-radius:999px; padding:3px 10px; }
    h1 { margin:10px 0 6px; font-size:24px; }
    h2 { margin:0 0 12px; font-size:18px; color:var(--teal); }
    .metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-top:12px; }
    .metric { background:var(--bg); border:1px solid var(--border); border-radius:8px; padding:10px 12px; }
    .metric span { display:block; font-size:11.5px; color:var(--muted); }
    .metric strong { font-size:18px; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--border); }
    th { background:var(--bg); color:var(--muted); font-weight:600; }
    pre { background:#111827; color:#e5e7eb; padding:12px; border-radius:8px; overflow:auto; font-size:12px; }
    .footer { text-align:center; font-size:12px; color:var(--muted); }
  </style>
</head>
<body>
  <main>
    <header class="card">
      <span class="kicker">Crossea IDE-ON × Crossea DB v${TRAINING_COACH_VERSION} · ${escapeHtml(focusSpotlight.label)}</span>
      <h1>${escapeHtml(cleanProj)} — ${escapeHtml(isJa ? 'DB 設計・ドリフト・安全移行 トレーニング教材' : 'Database Architecture, Drift & Safe Migration Training Guide')}</h1>
      <p>${escapeHtml(isJa ? 'Wiremap / Schema Drift / Security Rules・性能監査 / SQL マイグレーション差分を Zero-PII で体系解説します。' : 'Zero-PII walkthrough of Wiremap, Schema Drift, Security Rules/Performance Audits, and SQL Migration Rollbacks.')}</p>
      <div class="metrics">
        <div class="metric"><span>${escapeHtml(isJa ? 'エンティティ数' : 'Entities')}</span><strong>${entities.length}</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? 'リレーション / ドメイン' : 'Relations / Domains')}</span><strong>${relations.length} / ${domainGroups.length}</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? 'ドリフト件数' : 'Schema Drifts')}</span><strong>${driftTotal}</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? 'Rules / 性能所見' : 'Rules / Perf Findings')}</span><strong>${rulesIssues.length} / ${perfFindings.length}</strong></div>
        <div class="metric"><span>${escapeHtml(isJa ? 'SQL 変更文' : 'SQL DDL Stmts')}</span><strong>${migStatements.length}</strong></div>
      </div>
    </header>
    <section class="card" id="db-wiremap-section">
      <h2>${escapeHtml(isJa ? '1. データベース構成・ドメイン別エンティティ一覧（Wiremap）' : '1. Database Architecture & Domain Entities (Wiremap)')}</h2>
      <table>
        <thead><tr><th>Entity</th><th>Domain</th><th>Engine</th><th>Fields</th><th>Status</th></tr></thead>
        <tbody>${entityRowsHtml}</tbody>
      </table>
    </section>
    <section class="card" id="db-drift-section">
      <h2>${escapeHtml(isJa ? '2. スキーマドリフト検出（コード定義 vs 実DB / 環境差分）' : '2. Schema Drift Detection (Code vs Live DB)')}</h2>
      <ul>${driftRowsHtml}</ul>
    </section>
    <section class="card" id="db-audit-section">
      <h2>${escapeHtml(isJa ? '3. Security Rules ＆ パフォーマンス・コスト監査' : '3. Security Rules & Performance/Cost Audit')}</h2>
      <ul>${auditItemsHtml}</ul>
    </section>
    <section class="card" id="db-migration-section">
      <h2>${escapeHtml(isJa ? '4. SQL マイグレーション差分 ＆ 自動ロールバック計画' : '4. SQL Migration Diff & Automatic Rollback Plan')}</h2>
      ${
        safeForwardSql
          ? `<p><strong>Forward SQL (${escapeHtml(String(migObj?.dialect || 'postgres').toUpperCase())}):</strong></p><pre>${escapeHtml(safeForwardSql)}</pre><p><strong>Auto-Rollback SQL:</strong></p><pre>${escapeHtml(safeRollbackSql)}</pre>`
          : `<p>${escapeHtml(isJa ? 'SQL マイグレーション差分は未添付です（crossea-db migrate diff --from old.sql --to new.sql --check で Chrome 承認付き生成が可能）。' : 'No SQL migration diff attached yet. Run crossea-db migrate diff --check to generate one.')}</p>`
      }
    </section>
    <footer class="footer">Crossea IDE-ON × Crossea DB v${TRAINING_COACH_VERSION}（Zero-PII・Zero Data Retention・オフライン完結）</footer>
  </main>
</body>
</html>`;

  const sections = [
    {
      heading: isJa ? '1. DB 構成・ドメイン別エンティティ（Wiremap）' : '1. DB Architecture & Domain Entities',
      body: `${entities.length} entities across ${domainGroups.length} domain(s), ${relations.length} relation(s).`,
      bullets: entities.slice(0, 12).map((e) => `${redactSecretsBasic(e.displayName || e.name)} (${redactSecretsBasic(e.domainGroup || 'Core Domain')} / ${redactSecretsBasic(e.dbEngine || 'DB')})`),
      code: '',
    },
    {
      heading: isJa ? '2. スキーマドリフト検出' : '2. Schema Drift Detection',
      body: `Total drifts: ${driftTotal}, breaking=${Boolean(driftObj?.hasBreakingDrift)}`,
      bullets: (Array.isArray(driftObj?.entities) ? driftObj.entities.filter((e) => e.status !== 'unchanged') : [])
        .slice(0, 10)
        .map((d) => `[${redactSecretsBasic(d.status)}] ${redactSecretsBasic(d.entityName)}`),
      code: '',
    },
    {
      heading: isJa ? '3. Security Rules & パフォーマンス監査' : '3. Security Rules & Performance Audit',
      body: `Rules issues: ${rulesIssues.length}, Perf/Cost findings: ${perfFindings.length}`,
      bullets: perfFindings.slice(0, 10).map((f) => `[${redactSecretsBasic(f.severity)}] ${redactSecretsBasic(f.target)}: ${redactSecretsBasic(f.title)}`),
      code: '',
    },
    {
      heading: isJa ? '4. SQL マイグレーション & 自動ロールバック' : '4. SQL Migration & Auto-Rollback',
      body: migObj ? `${redactSecretsBasic(migObj.dialect)} (${migStatements.length} statements, destructive=${Boolean(migObj.hasDestructiveChanges)})` : 'No SQL migration plan attached.',
      bullets: Array.isArray(migObj?.warnings) ? migObj.warnings.map((w) => `[${redactSecretsBasic(w.severity)}] ${redactSecretsBasic(w.message)}`) : [],
      code: safeForwardSql,
    },
  ];

  return {
    ok: true,
    version: TRAINING_COACH_VERSION,
    slug,
    projectName: cleanProj,
    level: String(level || 'beginner'),
    focus: normFocus,
    locale: activeLocale,
    focusSpotlight,
    metrics: {
      entities: entities.length,
      relations: relations.length,
      domainGroups: domainGroups.length,
      drifts: driftTotal,
      rulesIssues: rulesIssues.length,
      perfFindings: perfFindings.length,
      migrationStatements: migStatements.length,
    },
    sections,
    htmlFilename: `${slug}.db-training.html`,
    motionJsonFilename: `${slug}.db-training.motion.json`,
    suggestedHtmlPath: `.crossea-training/${slug}.db-training.html`,
    suggestedMotionJsonPath: `.crossea-training/${slug}.db-training.motion.json`,
    motionJson,
    htmlContent,
  };
}

module.exports = {
  TRAINING_COACH_VERSION,
  VALID_TRAINING_FOCUSES,
  FOCUS_CATALOG,
  normalizeTrainingFocus,
  buildFocusSpotlight,
  coachIdeationToPlan,
  isTrackableJournalFile,
  createSessionJournal,
  recordSavedFileToJournal,
  recordIdeationToJournal,
  recordEventToJournal,
  compileSessionTrainingReport,
  generateDbTrainingPack,
};
