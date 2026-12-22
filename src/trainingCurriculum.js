'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\trainingCurriculum.js
/// 役割: vscode-extension\src\trainingCurriculum.js モジュール（担当領域: 認証・OAuth・セッション・DB・永続化(Firestore/SQL/JSON)・外部API・Webhook・HTTP通信・セキュリティ・秘匿情報保護・監査）
/// 主要定義: 関数/コンポーネント: detectMatchedApis, buildProgramTheoryAndPractice, buildFunctionDeepDives, buildLifecyclePlaybook, buildExtraCurriculumQuizzes, buildTrainingResponseProtocol
/*** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 / XSS防止(エスケープ)およびAnti-AI-Slop/WCAG品質基準を遵守 ***/

/**
 * Crossea IDE-ON v1.2.97 — Deep Training Mode Curriculum (Offline-Instant Node Module).
 *
 * Mirrors `crossea-hub/core-shell/app/training_curriculum.py` so the local VS Code /
 * Antigravity sidebar Training Mode generator & local Office/Slides exporters produce
 * the exact same Theory & Practice + 6-Phase Software Engineering Lifecycle curriculum.
 */

const TRAINING_CURRICULUM_VERSION = '1.2.97';

const API_RULES = [
  {
    id: 'async_http_client',
    re: /\b(?:httpx\.AsyncClient|fetch\(|axios\.|URLSession|Retrofit)\b/,
    ja: {
      label: '非同期 HTTP クライアント（fetch / axios / httpx 等）',
      why: '外部通信は CPU 計算の数千倍の待ち時間が発生するため、非同期呼び出しで待機中に他の処理・画面操作を止めない設計にしています。',
      pitfall: 'timeout 未設定、HTTP ステータス（4xx/5xx）未確認、リトライ時の二重送信に注意します。',
      alt: '同期通信は単純ですが、イベントループや UI スレッド全体を固まらせる原因になります。',
    },
    en: {
      label: 'Async HTTP Client (fetch / axios / httpx)',
      why: 'Network calls are orders of magnitude slower than CPU work; async I/O keeps the server or UI responsive while waiting.',
      pitfall: 'Always set timeouts, check non-2xx statuses, and protect retries with idempotency keys.',
      alt: 'Blocking sync HTTP calls stall event loops and freeze UI threads under load.',
    },
  },
  {
    id: 'http_router',
    re: /(?:@(?:app|router)\.(?:get|post|put|delete|patch)\b|(?:app|router)\.(?:get|post|put|delete|patch)\()/,
    ja: {
      label: 'HTTP ルーター・エンドポイント宣言',
      why: 'URL パスと HTTP メソッドを専用関数へ明示的に紐づけ、認証・入力検証・REST 契約を統一適用するためです。',
      pitfall: 'GET で状態を変更しないこと（CSRF 防止）、入力検証・認可チェックの漏れがないことを徹底します。',
      alt: '1 つの巨大関数で URL を分岐すると責務が混ざり、テストと保守が破綻します。',
    },
    en: {
      label: 'HTTP Route & Endpoint Binding',
      why: 'Declaratively binding HTTP methods and paths lets middleware enforce auth, schema validation, and REST contracts uniformly.',
      pitfall: 'Never mutate state in GET handlers or omit auth/schema validation.',
      alt: 'Manual URL if/else dispatching breaks modularity and testability.',
    },
  },
  {
    id: 'ui_state_hook',
    re: /\b(?:useState|useEffect|setState|StatefulWidget|@State|mutableStateOf|remember\s*\{)\b/,
    ja: {
      label: '宣言的 UI 状態管理（useState / useEffect / setState 等）',
      why: '「画面 = f(状態)」の理論により、手動 DOM 操作の代わりに状態だけを更新して表示不整合バグを構造的に防ぎます。',
      pitfall: '依存配列漏れによる無限ループや派生値の二重 State 化に注意します。',
      alt: '命令的な DOM 直書きは状態が増えるほど更新漏れバグを生みやすくなります。',
    },
    en: {
      label: 'Declarative UI State Management',
      why: 'Treating UI as a pure function of state (`UI = f(state)`) prevents visual drift from manual DOM mutations.',
      pitfall: 'Guard effect dependencies and avoid duplicating derived state.',
      alt: 'Imperative DOM manipulation becomes fragile as UI states grow.',
    },
  },
  {
    id: 'collection_transform',
    re: /\.(?:map|filter|reduce|forEach|sort)\(|\b(?:sorted|enumerate|zip|sum)\(/,
    ja: {
      label: '高階コレクション変換（map / filter / reduce 等）',
      why: '「変換・抽出・集約」という意図を宣言的に表し、インデックス計算ミス（Off-by-One）や破壊的変更を防ぎます。',
      pitfall: '巨大配列の多段チェーンによる中間配列コストと、`Array.prototype.sort()` の破壊的変更に注意します。',
      alt: '早期 `break` や極限のゼロアロケーションが必要な場面では `for` ループが有利です。',
    },
    en: {
      label: 'Higher-Order Collection Transforms (map / filter / reduce)',
      why: 'Expresses data transformations declaratively without off-by-one index errors.',
      pitfall: 'Watch intermediate array allocations on huge datasets and remember `.sort()` mutates in place.',
      alt: 'Explicit `for` loops remain preferable when early exit or minimal allocations matter.',
    },
  },
  {
    id: 'db_persistence',
    re: /\b(?:SELECT|INSERT|UPDATE|DELETE|firestore|collection\(|prisma|localStorage|Keychain)\b/,
    ja: {
      label: '永続化・データストア操作（DB / Firestore / ストレージ）',
      why: 'メモリ変数はプロセス終了で消えるため、永続性・検索インデックス・トランザクション保証を担う専用層を使います。',
      pitfall: 'SQL 文字列連結（SQLi）、同時更新の競合、平文での機密保存は厳禁です。',
      alt: '単純なテキストファイル直書きは同時アクセス制御や安全なロールバックに欠けます。',
    },
    en: {
      label: 'Persistence & Storage Layer',
      why: 'Provides durability, indexed queries, and atomic transactions beyond volatile process memory.',
      pitfall: 'Always parameterize queries, use transactions for concurrent writes, and encrypt secrets.',
      alt: 'Flat files lack concurrency safety and atomic rollback guarantees.',
    },
  },
];

function detectMatchedApis(codeText) {
  const src = String(codeText || '');
  return API_RULES.filter((rule) => rule.re.test(src));
}

function buildProgramTheoryAndPractice({ analysis, code = '', level = 'beginner', locale = 'ja' } = {}) {
  const isJa = locale === 'ja';
  const filename = String(analysis?.filename || 'source.txt');
  const concepts = new Set(Array.isArray(analysis?.concepts) ? analysis.concepts : []);
  const hasAsync = concepts.has('async');
  const hasErr = concepts.has('errors');
  const hasIo = concepts.has('io') || concepts.has('routes');
  const hasUi = concepts.has('ui');
  const symCount = Array.isArray(analysis?.symbols) ? analysis.symbols.length : 0;
  const impCount = Array.isArray(analysis?.imports) ? analysis.imports.length : 0;

  if (isJa) {
    const intro =
      level === 'beginner'
        ? `\`${filename}\` が正しく動くのは、「①入口でデータを受け取る → ②約束どおりに検証・変換する → ③必要な部品へ渡す → ④結果を安全に返す」という基本原理が順番に繋がっているからです。丸暗記ではなく 4 つの理論と実践を押さえましょう。`
        : level === 'student'
          ? `\`${filename}\` の成立原理を「入出力契約」「実行時モデル」「モジュール設計（高凝集・疎結合）」「異常系・フェイルセーフ」の 4 軸で体系化します。`
          : `\`${filename}\` のプロダクション設計を 4 つの理論軸（契約・実行モデル・依存境界・障害耐性）で整理し、レビューと改修の判断基準を明確にします。`;

    return {
      intro,
      pillars: [
        {
          id: 'input_process_output',
          badge: '理論 01｜成立原理',
          title: '入力 → 契約検証 → 変換 → 出力の連鎖でプログラムは成り立つ',
          theory:
            'プログラムは数学の関数と同様に「事前条件を満たす入力を受け取り、一定の手順で加工し、事後条件を満たす出力を返す」ことで成立します。' +
            (hasIo ? '外部通信・DB・API の境界を含むため、入口での入力検証が全体の安全性を支えています。' : '入口でデータの形を揃えることで後続の計算を簡潔に保っています。'),
          practice: `\`${filename}\` を読む・直す前に「入力・戻り値・外部副作用」を 1 行で書き出すと迷いません。`,
        },
        {
          id: 'runtime_execution_model',
          badge: '理論 02｜実行モデル',
          title: hasAsync
            ? '非同期イベントループと I/O 待機解放の仕組み'
            : hasUi
              ? '宣言的 UI の状態変化と再描画サイクル'
              : 'コールスタック（上から順の実行と呼び出し階層）の仕組み',
          theory: hasAsync
            ? '`async / await` により通信・I/O 待ちのあいだ実行権を譲り、スレッドや画面を固めず高い応答性を実現します。'
            : hasUi
              ? '状態変化に応じてフレームワークが差分再描画する「画面 = f(状態)」モデルで表示不整合を防ぎます。'
              : '関数呼び出しごとにコールスタックへ作業領域を積み、完了後に戻り値を返して解放する秩序で動作します。',
          practice: hasAsync
            ? 'await 忘れ・タイムアウト未設定・直列 await による遅延を必ず点検します。'
            : '変数の有効範囲（スコープ）を小さく保ち、隠れた副作用を避けることでデバッグが容易になります。',
        },
        {
          id: 'modularity_and_coupling',
          badge: '理論 03｜設計構造',
          title: `責務分離（高凝集・疎結合）— ${symCount || 1} 単位・${impCount} 依存の設計意図`,
          theory:
            '処理を役割ごとの関数・クラス・モジュールへ分割し共通機能を import で再利用することで、修正の影響範囲を局所化しテスト可能に保ちます。',
          practice: '1 関数＝1 つの明確な動詞で説明できる責務に絞り、外部依存はファイル先頭で把握できるようにします。',
        },
        {
          id: 'contracts_and_failure_safety',
          badge: '理論 04｜異常系・信頼性',
          title: '正常系だけでなく「壊れ方（Fail-Closed）」を設計する',
          theory:
            '実務プログラムは空入力・型違い・通信断・権限不足が起きたときに安全に止まる設計が不可欠です。' +
            (hasErr ? '本ファイルには明示的な例外処理境界が組み込まれています。' : '呼び出し元や境界層で異常入力を確実に遮断できているか確認しましょう。'),
          practice: '実装後に「空文字・0・負数・null・極端に長い入力・通信失敗」を試し、機密情報や生スタックトレースが漏れないか検証します。',
        },
      ],
      detectedMechanisms: detectMatchedApis(code).map((r) => r.ja.label),
    };
  }

  return {
    intro: `Understand WHY \`${filename}\` works end-to-end across 4 core software engineering principles: contracts, runtime execution model, modular boundaries, and failure safety.`,
    pillars: [
      {
        id: 'input_process_output',
        badge: 'Theory 01 | Core Principle',
        title: 'Input -> Contract Validation -> Transform -> Output',
        theory: 'Every sound program enforces preconditions on inputs, runs deterministic logic, and guarantees postconditions on outputs.',
        practice: `Before editing \`${filename}\`, state its exact inputs, return contract, and side effects in one line.`,
      },
      {
        id: 'runtime_execution_model',
        badge: 'Theory 02 | Runtime Model',
        title: hasAsync ? 'Async Event Loop & Non-Blocking I/O' : hasUi ? 'Declarative UI State Cycle' : 'Call Stack & Scoped Execution',
        theory: hasAsync
          ? '`async/await` suspends slow I/O without blocking the event loop or UI thread.'
          : 'Execution advances cleanly through scoped frames, returning predictable values without hidden state corruption.',
        practice: hasAsync
          ? 'Verify every Promise/Future is awaited and bounded with an explicit timeout.'
          : 'Keep scopes small and avoid hidden global mutations.',
      },
      {
        id: 'modularity_and_coupling',
        badge: 'Theory 03 | Modular Architecture',
        title: `High Cohesion & Low Coupling (${symCount || 1} units, ${impCount} imports)`,
        theory: 'Splitting responsibilities into cohesive functions/classes isolates blast radius and enables fast unit testing.',
        practice: 'Each function should own one clear responsibility with explicit dependencies.',
      },
      {
        id: 'contracts_and_failure_safety',
        badge: 'Theory 04 | Failure Boundaries',
        title: 'Design Failure Modes Explicitly (Fail-Closed)',
        theory: 'Production software handles malformed inputs, outages, and permission denials gracefully without leaking secrets.',
        practice: 'Test empty, null, negative, oversized, and failure inputs; never swallow errors silently.',
      },
    ],
    detectedMechanisms: detectMatchedApis(code).map((r) => r.en.label),
  };
}

function buildFunctionDeepDives({ analysis, code = '', level = 'beginner', locale = 'ja' } = {}) {
  const isJa = locale === 'ja';
  const lines = Array.isArray(analysis?.lines) ? analysis.lines : String(code || '').split(/\r?\n/);
  const symbols = Array.isArray(analysis?.symbols) ? analysis.symbols : [];
  const dives = [];

  for (let i = 0; i < Math.min(symbols.length, 8); i += 1) {
    const sym = symbols[i];
    const startLine = Math.max(1, Number(sym.line || 1));
    const nextStart = i + 1 < symbols.length ? Math.max(startLine, Number(symbols[i + 1].line || startLine) - 1) : lines.length;
    const endLine = Math.min(lines.length, Math.max(startLine, nextStart));
    const chunk = lines.slice(startLine - 1, endLine).join('\n');
    const apis = detectMatchedApis(chunk);
    const hasAsync = /\b(?:async|await|Promise|Future)\b/.test(chunk);
    const hasTry = /\b(?:try\b|catch\b|except\b|throw\b|raise\b)/.test(chunk);
    const hasBranch = /\b(?:if\b|switch\b|match\b|when\b)/.test(chunk);
    const hasLoop = /\b(?:for\b|while\b|\.map\(|\.filter\(|\.forEach\()/.test(chunk);
    const kind = String(sym.kind || 'function');
    const name = String(sym.name || 'block');

    if (isJa) {
      const kindLabel =
        kind === 'route'
          ? 'API エンドポイント関数'
          : kind === 'class'
            ? 'クラス / モデル'
            : kind === 'component'
              ? 'UI コンポーネント'
              : '関数 / メソッド';
      let whyTheory =
        kind === 'route'
          ? `外部リクエスト窓口 \`${name}\` を独立させることで、認証・入力検証・HTTP 応答の責務を内部ロジックから分離するためです。`
          : kind === 'class'
            ? `\`${name}\` に関連する状態と操作を 1 つの設計図へ集約し、不整合な状態変更を防ぎ再利用性を高めるためです。`
            : `\`${name}\` を名前付きの関数へ切り出すことで、入出力契約を明確にし、重複排除・単体テスト・影響範囲の局所化を実現するためです。`;
      if (apis.length > 0) {
        whyTheory += ` 内部では「${apis[0].ja.label}」を活用しています：${apis[0].ja.why}`;
      }
      const steps = [`L${startLine} でスコープと引数契約を開始`];
      if (hasBranch) steps.push('条件分岐で正常系・異常系を判定');
      if (hasLoop) steps.push('反復・コレクション変換で複数要素を加工');
      if (hasAsync) steps.push('非同期 await で I/O 完了をノンブロッキング待機');
      if (hasTry) steps.push('例外境界（try/catch 等）で失敗を安全に捕捉');
      steps.push('結果・構造化データ・UI 要素を返却');

      const pitfalls = [];
      if (apis.length > 0) pitfalls.push(apis[0].ja.pitfall);
      if (hasAsync) pitfalls.push('非同期処理ではタイムアウト設定と未処理エラー（unhandled rejection）防止を確認します。');
      if (hasTry) pitfalls.push('例外の握りつぶしや機密情報を含む生エラー返却を避けます。');
      if (pitfalls.length === 0) {
        pitfalls.push('空文字・null・0・負数・最大長超過などの境界値テストを用意し、長大化したら責務を分割します。');
      }
      if (level === 'new_hire') {
        pitfalls.push('PR レビューでは副作用の冪等性と既存呼び出し元への後方互換性を必ず点検します。');
      }

      const alternatives =
        apis.length > 0
          ? apis[0].ja.alt
          : kind === 'class'
            ? '状態を持たない単純な変換であれば、クラスではなく純粋関数で書く方が軽量でテストしやすくなります。'
            : '関数化せず呼び出し元へ直接ベタ書きすると行数は減りますが、再利用・テスト・障害切り分けが困難になります。';

      dives.push({
        id: `dive-${dives.length + 1}`,
        name,
        kindLabel,
        lineRange: `L${startLine}–L${endLine}`,
        whyTheory,
        howItWorks: `${steps.join(' → ')}。`,
        practiceAndPitfalls: pitfalls.join(' '),
        alternatives,
      });
    } else {
      let whyTheory = `Extracting \`${name}\` establishes a clear input/output contract, minimizes coupling, and keeps unit tests focused.`;
      if (apis.length > 0) {
        whyTheory += ` It relies on ${apis[0].en.label}: ${apis[0].en.why}`;
      }
      const steps = [`Opens scope at L${startLine}`];
      if (hasBranch) steps.push('evaluates guard/branch rules');
      if (hasLoop) steps.push('iterates/transforms items');
      if (hasAsync) steps.push('awaits async I/O without blocking');
      if (hasTry) steps.push('contains failures inside an explicit error boundary');
      steps.push('returns the structured result');
      dives.push({
        id: `dive-${dives.length + 1}`,
        name,
        kindLabel: kind.toUpperCase(),
        lineRange: `L${startLine}–L${endLine}`,
        whyTheory,
        howItWorks: `${steps.join(' -> ')}.`,
        practiceAndPitfalls:
          apis.length > 0
            ? apis[0].en.pitfall
            : 'Check boundary inputs (empty, null, negative, oversized), handle errors safely, and write unit tests.',
        alternatives:
          apis.length > 0
            ? apis[0].en.alt
            : 'Inlining directly into callers removes one function boundary at the cost of reuse, clarity, and testability.',
      });
    }
  }

  if (dives.length === 0) {
    const globalApis = detectMatchedApis(code);
    if (globalApis.length > 0) {
      for (const api of globalApis.slice(0, 3)) {
        const locObj = isJa ? api.ja : api.en;
        dives.push({
          id: `dive-${dives.length + 1}`,
          name: locObj.label,
          kindLabel: isJa ? '主要メカニズム' : 'KEY MECHANISM',
          lineRange: `L1–L${Math.max(1, lines.length)}`,
          whyTheory: locObj.why,
          howItWorks: isJa
            ? 'ファイル全体の入力・変換・外部連携を安全に橋渡ししています。'
            : 'Coordinates inputs, transforms, and external boundaries across this file.',
          practiceAndPitfalls: locObj.pitfall,
          alternatives: locObj.alt,
        });
      }
    } else {
      dives.push({
        id: 'dive-1',
        name: isJa ? 'スクリプト実行フロー' : 'Script Execution Flow',
        kindLabel: isJa ? 'モジュール構成' : 'MODULE',
        lineRange: `L1–L${Math.max(1, lines.length)}`,
        whyTheory: isJa
          ? '先頭から順に処理を整理することで、依存関係と実行順を直感的に追えるようにしています。'
          : 'Top-to-bottom structure keeps execution order clear and easy to follow.',
        howItWorks: isJa
          ? '設定と定義を読み込み、入力データへルールを適用して結果を出力します。'
          : 'Loads setup declarations, evaluates logic against inputs, and outputs results.',
        practiceAndPitfalls: isJa
          ? '処理が増えたら責務ごとに関数へ分割し、単体テスト可能な単位へ育てましょう。'
          : 'Extract pure functions as logic grows so every unit can be tested independently.',
        alternatives: isJa
          ? '最初から複雑なクラス設計を作るより、シンプルに動かして必要な境界で分割する方が保守しやすい場合が多くあります。'
          : 'Starting concise and extracting cohesive functions avoids premature over-abstraction.',
      });
    }
  }

  return dives;
}

function buildLifecyclePlaybook({ analysis, locale = 'ja' } = {}) {
  const isJa = locale === 'ja';
  const filename = String(analysis?.filename || 'source.txt');
  const primarySym = analysis?.symbols?.[0]?.name || filename;
  const impCount = Array.isArray(analysis?.imports) ? analysis.imports.length : 0;
  const concepts = new Set(Array.isArray(analysis?.concepts) ? analysis.concepts : []);

  if (isJa) {
    const secFocus = [];
    if (concepts.has('io') || concepts.has('routes')) secFocus.push('API 認証・認可・入力スキーマ検証・レート制限・CSRF/CORS 対策');
    if (concepts.has('ui')) secFocus.push('XSS 対策（HTML エスケープ / 厳格 CSP）・クライアントへの秘密情報埋め込み禁止');
    if (secFocus.length === 0) secFocus.push('Zero-Secret 秘密管理・境界値入力チェック・機密を漏らさないエラー応答');

    return [
      {
        phaseId: 'ideation_planning',
        stepNumber: '01',
        title: '想像 → 企画（何を作るかを決める工程）',
        subtitle: 'アイデアを「誰のどんな課題を、どこまで解くか」の設計図へ落とす',
        goal: '思いつきをそのまま実装せず、ターゲット・提供価値・MVP 範囲・成功指標・制約条件を明確化して手戻りを防ぐ。',
        decisions: [
          '誰のどんな課題（ペイン）を解くか？（ターゲットと利用シーン）',
          '既存手段と比べて何が優れるか？（提供価値・UVP）',
          '初版（MVP）で「やること」と「あえてやらないこと」（スコープ境界）',
          '成功を測る定量 KPI（処理時間・エラー率・継続率・成約率）',
          '技術・法務/個人情報・運用コストの実現性',
        ],
        mechanisms: [
          '7 軸企画フレーム（課題・顧客・価値・競合・収益・リスク・ロードマップ）',
          'ユーザーストーリーと画面遷移ワイヤーフレームによる早期合意',
          '外部 API 上限・クラウド費用・個人情報取り扱いの事前チェック',
        ],
        deliverables: ['企画書（チャーター・MVP 範囲・KPI）', 'ユーザーフロー図', '初期リスク・制約一覧'],
        mindset: '「全部入り」を目指す企画は必ず遅延します。最小機能で最大の課題を解き、実測データで育てるのがプロの企画思考です。',
        codeConnection: `\`${filename}\`（主要処理 \`${primarySym}\`）は企画で定めた価値を具体的な入出力の約束へ落とし込んだ 1 部品です。`,
      },
      {
        phaseId: 'pm_governance',
        stepNumber: '02',
        title: '企画を受け取った PM の作業（分解・計画・統制）',
        subtitle: '抽象的な企画を「誰が・どの順で・何を満たせば完了か」へ構造化する',
        goal: '開発・デザイン・QA が迷わず衝突なく並列進行できるよう、要件定義・WBS・所有境界・リスク管理を整える。',
        decisions: [
          '機能要件＋非機能要件（性能・可用性・セキュリティ・保守性）の確定',
          'WBS 分解（0.5〜2 日単位の検証可能なタスク化）と依存順（クリティカルパス）',
          '優先順位付け（MoSCoW：Must / Should / Could / Won’t）',
          '担当者ごとの所有ファイル・API・DB テーブル境界（衝突防止）',
          '完了定義（DoD：テスト合格・レビュー承認・セキュリティ検証・ドキュメント更新）',
        ],
        mechanisms: [
          '実装前に合意する要件定義書・API / 型 / DB インターフェース契約',
          '担当別ブリーフ（触るファイル・触らないファイル明記）とスプリントボード',
          'リスク管理台帳と仕様変更時の影響再見積りルール',
        ],
        deliverables: ['要件定義書＆受け入れ基準', 'WBS・所有境界マップ', 'リスク管理台帳'],
        mindset: 'PM の本質は急かすことではなく、曖昧さと衝突を先に取り除きチーム全員が安全に最高速で動ける環境を設計することです。',
        codeConnection: `\`${filename}\` 先頭の依存（${impCount} 件）や \`${primarySym}\` の入出力は、他メンバーと繋がるインターフェース契約です。`,
      },
      {
        phaseId: 'engineering_execution',
        stepNumber: '03',
        title: 'PM の指示による開発作業の進め方（設計・実装・レビュー）',
        subtitle: '仕様の穴を先に確認し、関数選定の根拠と自動テストを添えて小さく安全に実装する',
        goal: '読みやすく壊れにくく、他人が安全に引き継げるコードを再現可能な手順で作る。',
        decisions: [
          '着手前の仕様・境界値・エラー時挙動の確認（曖昧さを残さない）',
          '責務分割と関数・ライブラリ選定の理論的根拠の整理',
          '作業ブランチ作成とレビューしやすい小さなコミット粒度',
          '正常系＋異常系＋境界値を守る単体・結合テストの同時実装',
          '一定時間詰まった際の早期エスカレーション（事実・仮説・選択肢を提示）',
        ],
        mechanisms: [
          'Git ブランチ運用 → ローカル Lint / 型 / テスト → Pull Request → コードレビュー',
          'セルフレビュー習慣（差分確認・秘密情報ゼロ・命名と責務点検）',
          '「なぜそう書いたか」の PR 説明・簡潔なコメント記録',
        ],
        deliverables: ['責務分離された実装コード', '自動テスト一式', '検証証跡付き Pull Request'],
        mindset: '「動くコード」は出発点。根拠を説明でき、テストで証明でき、半年後の同僚が安全に直せるコードがプロの実装です。',
        codeConnection: `\`${filename}\` を変更するときは \`${primarySym}\` の境界値・エラー処理・既存テスト全件合格を確認してから PR を出します。`,
      },
      {
        phaseId: 'qa_release_gates',
        stepNumber: '04',
        title: 'リリースまでのチェックと品質保証（QA・リリースゲート）',
        subtitle: '実装者本人の思い込みを排し、多段階の自動・独立検証と復元力で本番事故を防ぐ',
        goal: '本番配備前に不具合・回帰・性能劣化・設定ミスを確実に検出し、即座にロールバックできる状態を整える。',
        decisions: [
          'テストピラミッド網羅（Unit → Integration → E2E 実ブラウザ/API 検証）',
          '既存機能を壊していないかの回帰テスト全件合格',
          '境界値・異常系・性能（Core Web Vitals / 応答時間）チェック',
          '環境変数・HTTPS・DB/FTP 差分承認・キャッシュ挙動の本番同等検証',
          'Go / No-Go リリース判定と 1 ステップ・ロールバック手順の確認',
        ],
        mechanisms: [
          'CI/CD パイプライン（自動ビルド・Lint・型検査・全テスト強制ゲート）',
          '実装者とは独立した第三者レビュー／自動監査ゲート',
          'ステージング検証・段階公開（Canary / Blue-Green）・配備直後ログ 0 件確認',
        ],
        deliverables: ['CI 全件グリーン証跡', 'リリース前 QA チェックリスト', 'ロールバック手順書'],
        mindset: '失敗したテストを弱めたりスキップして通すのは厳禁。リリースゲートは夜間障害と信用失墜を防ぐ命綱です。',
        codeConnection: `\`${filename}\` のリリース前には単体テストに加え、依存 ${impCount} 件との結合テスト・本番ログ ERROR 0 件をゲート条件にします。`,
      },
      {
        phaseId: 'security_architecture',
        stepNumber: '05',
        title: 'セキュリティの構成方法（Security by Design・多層防御）',
        subtitle: '後付けではなく設計段階から「1 層破られても次の層で止める」防御を重ねる',
        goal: '不正入力・トークン漏えい・脆弱な依存ライブラリからユーザーと事業データを守る。',
        decisions: [
          '入口検証＆出力エスケープ（XSS・SQLi・コマンドインジェクション・SSRF 防止）',
          '認証（AuthN）と認可（AuthZ・テナント分離）＋最小権限の原則',
          'Zero-Secret 秘密管理（API キーや鍵は Secret Manager / 環境変数 / OIDC のみ、Git 厳禁）',
          '依存パッケージの CVE / OSV 継続監査とロックファイル固定',
          '通信 TLS・保存暗号化・PII マスク・Zero Data Retention・改ざん不能（WORM）バックアップ',
        ],
        mechanisms: [
          '厳格 CSP・HSTS・SameSite Cookie・CSRF トークン・安全な CORS ホワイトリスト',
          'SAST・シークレットスキャン・CVE/OSV 監査の CI 自動実行',
          'キーレス OIDC クラウド配備・レート制限・WAF／仮想パッチ・監査ログ',
        ],
        deliverables: ['認証・認可マトリクス＆脅威チェック', 'SAST / Secret / CVE 0 件レポート', 'バックアップ＆インシデント手順書'],
        mindset: 'セキュリティは「単一の壁」ではなく「多層防御」。1 層が抜かれても次の層で遮断・即時検知できる構成を作ります。',
        codeConnection: `\`${filename}\` で最優先に守るべき構成は「${secFocus.join(' ／ ')}」です。`,
      },
      {
        phaseId: 'release_observability',
        stepNumber: '06',
        title: 'リリース・運用観測・改善ループ（出して終わりにしない）',
        subtitle: '本番ログ・メトリクス・利用データから学び、次の企画（Phase 01）へ還元する',
        goal: '障害をユーザーより先に検知し、事実データに基づいてプロダクトを継続的に強くする。',
        decisions: [
          'ゴールデンシグナル監視（レイテンシ・トラフィック・エラー率・飽和度）',
          '実用的なアラート閾値と一次切り戻し基準の運用',
          '個人を責めず仕組みを改善するブレイムレス・ポストモーテム',
          '利用・エラー分析からボトルネックを抽出し次期企画へ接続',
        ],
        mechanisms: [
          'PII マスク済み構造化 JSON ログ＆トレース ID・ヘルスチェック監視',
          'アクセス・ファネル分析（GA4 / Search Console）と週次改善サイクル',
          '再発防止テストの自動テストスイート追加',
        ],
        deliverables: ['監視ダッシュボード＆アラート', 'ポストモーテム＆恒久対策', '次期改善バックログ'],
        mindset: 'リリースは終わりではなく「本番からの学習の始まり」。事実データで小さく速く改善を回し続けるチームが最強です。',
        codeConnection: `\`${filename}\` 稼働後はエラー率・応答速度・予期せぬ入力パターンを観測し、次の改善タスクへ繋げます。`,
      },
    ];
  }

  return [
    {
      phaseId: 'ideation_planning',
      stepNumber: '01',
      title: 'Ideation -> Planning',
      subtitle: 'Turn ideas into clear user problems, MVP scope, and KPIs',
      goal: 'Define target pain, value proposition, MVP boundaries, and constraints before coding.',
      decisions: ['Target user & concrete problem', 'Unique value proposition', 'MVP in-scope vs out-of-scope', 'Quantitative KPIs', 'Technical, legal & cost feasibility'],
      mechanisms: ['7-axis charter & user stories', 'Early wireframes/prototypes', 'Privacy & cost pre-checks'],
      deliverables: ['Product Charter & MVP Scope', 'User Journey', 'Initial Risk List'],
      mindset: 'Solve one core problem cleanly, measure production reality, and iterate instead of over-building v1.',
      codeConnection: `\`${filename}\` (\`${primarySym}\`) realizes one concrete product contract decided in planning.`,
    },
    {
      phaseId: 'pm_governance',
      stepNumber: '02',
      title: 'PM Decomposition & Governance',
      subtitle: 'Structure specs into requirements, WBS, ownership, and Definition of Done',
      goal: 'Remove ambiguity and file conflicts so teams build safely in parallel.',
      decisions: ['Functional & non-functional requirements', 'WBS task breakdown & critical path', 'MoSCoW prioritization', 'File/API ownership boundaries', 'Definition of Done'],
      mechanisms: ['API/type contracts before coding', 'Per-owner briefs & sprint board', 'Risk register & change control'],
      deliverables: ['Requirements Spec', 'WBS & Ownership Map', 'Risk Register'],
      mindset: 'Great PM work removes ambiguity and friction upfront so builders execute smoothly.',
      codeConnection: `The ${impCount} imports and \`${primarySym}\` signature form the interface contract agreed during PM breakdown.`,
    },
    {
      phaseId: 'engineering_execution',
      stepNumber: '03',
      title: 'Engineering Execution Under PM Direction',
      subtitle: 'Clarify edge cases, justify function choices, and ship small tested PRs',
      goal: 'Build clean, well-tested, maintainable code with clear design rationale.',
      decisions: ['Clarify edge cases before coding', 'Modular architecture & API rationale', 'Small feature branches & commits', 'Unit & integration tests', 'Early blocker escalation'],
      mechanisms: ['Feature branch -> lint/type/test -> PR -> peer review', 'Self-review checklist', 'Concise rationale notes'],
      deliverables: ['Modular source code', 'Automated tests', 'Verified Pull Request'],
      mindset: 'Professional code is provably tested, explainable, and safe for teammates to evolve.',
      codeConnection: `Before submitting changes to \`${filename}\`, test \`${primarySym}\` edge cases and run full regression tests.`,
    },
    {
      phaseId: 'qa_release_gates',
      stepNumber: '04',
      title: 'Pre-Release QA & Release Gates',
      subtitle: 'Catch defects independently before users see them, with fast rollback readiness',
      goal: 'Guarantee correctness, performance, config parity, and instant rollback prior to release.',
      decisions: ['Test pyramid (Unit -> Integration -> E2E)', 'Full regression verification', 'Boundary & performance checks', 'Config/env/cache parity', 'Go/No-Go & rollback plan'],
      mechanisms: ['CI/CD automated quality gates', 'Independent verification', 'Staging smoke tests & canary rollout'],
      deliverables: ['Green CI evidence', 'QA release checklist', 'Rollback runbook'],
      mindset: 'Never skip or weaken failing tests. Release gates protect customers and prevent outages.',
      codeConnection: `Verify \`${filename}\` unit tests, integration across ${impCount} dependencies, and zero error logs before launch.`,
    },
    {
      phaseId: 'security_architecture',
      stepNumber: '05',
      title: 'Security by Design & Defense-in-Depth',
      subtitle: 'Layer preventive and detective controls from architecture to deployment',
      goal: 'Prevent breaches, injection, privilege escalation, and secret leaks across every layer.',
      decisions: ['Untrusted input validation & output encoding', 'AuthN, AuthZ (tenant isolation) & Least Privilege', 'Zero-Secret management (Secret Manager / OIDC)', 'CVE/OSV dependency auditing', 'TLS, encryption, PII redaction & WORM backups'],
      mechanisms: ['Strict CSP, HSTS, CSRF & safe CORS', 'SAST, secret & CVE CI scans', 'Keyless OIDC cloud deploy & audit logs'],
      deliverables: ['AuthN/AuthZ matrix', 'Clean SAST/Secret/CVE report', 'Backup & incident runbook'],
      mindset: 'Never rely on a single wall—layer defense-in-depth so every failure is contained and detected.',
      codeConnection: `Audit \`${filename}\` for input validation, secret hygiene, and safe non-leaking error responses.`,
    },
    {
      phaseId: 'release_observability',
      stepNumber: '06',
      title: 'Release, Observability & Improvement Loop',
      subtitle: 'Measure live behavior and feed insights back into Phase 01 planning',
      goal: 'Detect anomalies early and continuously improve based on empirical production data.',
      decisions: ['4 Golden Signals (Latency, Traffic, Errors, Saturation)', 'Actionable alert thresholds', 'Blameless postmortems', 'Next-cycle prioritization from live metrics'],
      mechanisms: ['PII-masked structured logs & trace IDs', 'Health checks & error-rate alerts', 'Weekly analytics & growth review'],
      deliverables: ['Dashboards & alerts', 'Postmortem improvements', 'Next-sprint backlog'],
      mindset: 'Shipping starts real learning. Fact-driven iteration compounds quality rapidly.',
      codeConnection: `Monitor \`${filename}\` latency, failure logs, and edge-case traffic after release.`,
    },
  ];
}

function buildExtraCurriculumQuizzes({ analysis, locale = 'ja' } = {}) {
  const isJa = locale === 'ja';
  const primarySym = analysis?.symbols?.[0]?.name || analysis?.filename || 'module';
  if (isJa) {
    return [
      {
        id: 'q4',
        question: `【理論と実践】\`${primarySym}\` のように処理を関数や明確な構造へ分け、適切な標準/外部関数を選ぶ最大の理論的理由はどれですか？`,
        options: [
          '入出力契約と責務境界を明確にし（高凝集・疎結合）、バグの影響局所化・再利用・単体テストを可能にするため',
          'ファイルの文字数を増やして見た目を複雑にするため',
          'エラー発生時に原因が追えないように隠すため',
        ],
        correctIndex: 0,
        explanation: '高凝集・疎結合・明確な入出力契約が、関数設計と標準 API 選定の理論的土台です。',
      },
      {
        id: 'q5',
        question: '【全工程・PM/QA/セキュリティ】想像→企画→PM→開発→リリースまでの各工程で一貫して持つべきプロの開発姿勢はどれですか？',
        options: [
          '企画や PM 分解を省略して思いつきで一気に書き、テストせず本番上書きする',
          '企画で MVP と KPI を決め、PM が要件・WBS・所有境界を整え、テストと多層セキュリティ防御・復元手順を確認してリリースする',
          'セキュリティ設定は問題が起きてから考え、API キーをコードに直書きする',
        ],
        correctIndex: 1,
        explanation: '企画→PM→開発→QA→セキュリティ多層防御→運用観測の連動が、事故を防ぎ高品質な製品を生みます。',
      },
    ];
  }
  return [
    {
      id: 'q4',
      question: `[Theory & Practice] Why do engineers extract cohesive units like \`${primarySym}\` and choose purpose-built APIs?`,
      options: [
        'To define explicit input/output contracts, keep coupling low, isolate failures, and enable unit testing',
        'To inflate file length artificially',
        'To hide runtime exceptions from logs',
      ],
      correctIndex: 0,
      explanation: 'High cohesion, low coupling, and explicit contracts make programs understandable, testable, and safe to change.',
    },
    {
      id: 'q5',
      question: '[Full Lifecycle: Planning -> PM -> Dev -> QA -> Security] Which end-to-end discipline prevents production failures?',
      options: [
        'Skip specs and tests and push straight to production',
        'Define MVP/KPIs in planning, structure WBS/ownership in PM, build tested PRs, pass QA gates, and layer Security-by-Design with rollback readiness',
        'Hardcode API keys and postpone security until after launch',
      ],
      correctIndex: 1,
      explanation: 'Each engineering phase protects the next—from MVP clarity and PM boundaries through QA gates and defense-in-depth security.',
    },
  ];
}

function buildTrainingResponseProtocol(level = 'beginner', locale = 'ja') {
  const isJa = locale === 'ja';
  return {
    version: TRAINING_CURRICULUM_VERSION,
    level,
    locale,
    mandatoryAnswerSections: isJa
      ? [
          '1. なぜその関数・構文・ライブラリを使うのか（理論・代替案・実践の落とし穴）',
          '2. なぜこのプログラムが成り立つのか（入出力契約・実行モデル・異常系設計）',
          '3. 開発全 6 工程の仕組みと思考法（想像→企画 / PM / 開発作業 / リリース前QA / セキュリティ構成 / 運用観測）',
          '4. 学習成果物の生成（HTML 解説書・Motion JSON・Office / Google Docs 出力）',
        ]
      : [
          '1. Why each function/construct/library is used (theory, alternatives, pitfalls)',
          '2. Why the program works end-to-end (contracts, runtime model, failure boundaries)',
          '3. Full 6-phase lifecycle mechanisms & mindset (Planning, PM, Dev, QA, Security, Observability)',
          '4. Deliverables (HTML study doc, Motion JSON, Office / Google Workspace export)',
        ],
  };
}

module.exports = {
  TRAINING_CURRICULUM_VERSION,
  buildProgramTheoryAndPractice,
  buildFunctionDeepDives,
  buildLifecyclePlaybook,
  buildExtraCurriculumQuizzes,
  buildTrainingResponseProtocol,
};
