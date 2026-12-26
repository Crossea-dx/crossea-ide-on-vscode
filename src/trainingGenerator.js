'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\trainingGenerator.js
/// 役割: vscode-extension\src\trainingGenerator.js モジュール（担当領域: 認証・OAuth・セッション・DB・永続化(Firestore/SQL/JSON)・外部API・Webhook・HTTP通信・セキュリティ・秘匿情報保護・監査）
/// 主要定義: 関数/コンポーネント: escapeHtml, safeJsonForScript, toSafeSlug, detectLanguage, getDocStrings, redactSecretsZdr, analyzeCodeStructure, buildCollisionFreeMotionDsl
/*** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 / XSS防止(エスケープ)およびAnti-AI-Slop/WCAG品質基準を遵守 ***/

const crypto = require('node:crypto');
const path = require('node:path');
const {
  VALID_TRAINING_LEVELS,
  normalizeTrainingLevel,
  resolveTrustedEndpoint,
} = require('./core');
const { resolveLocale } = require('./i18n');
const {
  buildProgramTheoryAndPractice,
  buildFunctionDeepDives,
  buildLifecyclePlaybook,
  buildExtraCurriculumQuizzes,
  buildTrainingResponseProtocol,
} = require('./trainingCurriculum');
const {
  VALID_TRAINING_FOCUSES,
  normalizeTrainingFocus,
  buildFocusSpotlight,
} = require('./trainingSessionCoach');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function toSafeSlug(filename) {
  const base = path.basename(String(filename || 'source-file'));
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'code-file';
}

const LANGUAGE_LABELS = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  tsx: 'TypeScript / TSX',
  jsx: 'JavaScript / JSX',
  python: 'Python',
  dart: 'Dart / Flutter',
  swift: 'Swift',
  kotlin: 'Kotlin',
  csharp: 'C# (.NET)',
  cpp: 'C / C++',
  html: 'HTML',
  css: 'CSS',
  go: 'Go',
  rust: 'Rust',
  generic: 'Source Code',
};

function detectLanguage(filename, explicitLanguage) {
  const exp = String(explicitLanguage || '').trim().toLowerCase();
  const ext = path.extname(String(filename || '')).toLowerCase();

  if (exp === 'typescriptreact' || ext === '.tsx') return 'tsx';
  if (exp === 'javascriptreact' || ext === '.jsx') return 'jsx';
  if (exp === 'typescript' || ext === '.ts' || ext === '.mts' || ext === '.cts') return 'typescript';
  if (exp === 'javascript' || ext === '.js' || ext === '.mjs' || ext === '.cjs') return 'javascript';
  if (exp === 'python' || ext === '.py') return 'python';
  if (exp === 'dart' || ext === '.dart') return 'dart';
  if (exp === 'swift' || ext === '.swift') return 'swift';
  if (exp === 'kotlin' || ext === '.kt' || ext === '.kts') return 'kotlin';
  if (exp === 'csharp' || exp === 'c#' || ext === '.cs') return 'csharp';
  if (exp === 'cpp' || exp === 'c++' || exp === 'c' || ['.cpp', '.cc', '.cxx', '.hpp', '.h', '.c'].includes(ext)) {
    return 'cpp';
  }
  if (exp === 'html' || ext === '.html' || ext === '.htm') return 'html';
  if (exp === 'css' || exp === 'scss' || ext === '.css' || ext === '.scss') return 'css';
  if (exp === 'go' || ext === '.go') return 'go';
  if (exp === 'rust' || ext === '.rs') return 'rust';
  return 'generic';
}

const DOC_I18N = {
  ja: {
    brandSubtitle: 'Crossea トレーニング解説ドキュメント',
    levels: {
      beginner: '初心者向け',
      student: '学生向け',
      new_hire: '新入社員向け',
    },
    levelTone: {
      beginner: '専門用語をかみ砕き、処理の順番を1ステップずつやさしく解説します。',
      student: 'データ構造・制御フロー・モジュール分割の設計意図を体系的に解説します。',
      new_hire: '実務の保守性・エラー処理・API/DB境界とレビュー観点を実践的に解説します。',
    },
    stats: {
      lines: 'コード行数',
      imports: '外部読込',
      symbols: '関数・クラス',
      flows: '分岐・反復',
      io: 'API・DB・I/O',
    },
    sections: {
      motion: '処理フロー動画プレイヤー（Crossea Motion 衝突回避SVG）',
      motionSub: 'ノードと配線が重ならない専用コリドー配線＆下部解説バンド構成',
      walkthrough: 'ブロック別コード解説',
      source: '行番号付きアノテーションソースコード',
      glossary: '用語集（このコードに登場する重要概念）',
      quiz: '理解度チェック（5問インタラクティブクイズ）',
    },
    controls: {
      play: '再生',
      pause: '一時停止',
      prev: '前へ',
      next: '次へ',
      downloadMotion: '.motion.json をダウンロード',
      sceneLabel: 'シーン',
      checkAnswer: '回答を確認',
      correct: '正解！',
      incorrect: 'もう一度確認してみましょう：',
      scoreLabel: 'スコア',
    },
    nodes: {
      entryTitle: '入力・起動',
      entrySub: 'ファイルの開始点',
      importsTitle: '依存モジュール',
      importsSub: '外部ライブラリ読込',
      coreTitle: '主要ロジック',
      coreSub: '関数・クラス定義',
      flowTitle: '条件分岐・制御',
      flowSub: '判断とエラー対策',
      ioTitle: '外部連携・I/O',
      ioSub: 'API / DB / 画面操作',
      outputTitle: '結果・公開',
      outputSub: '返却値・エクスポート',
    },
    edges: {
      prepare: '準備・読込',
      execute: '処理を実行',
      branch: '条件で制御',
      interact: 'データ連携',
      deliver: '結果を出力',
    },
    blocks: {
      imports: '依存関係と準備',
      symbols: '主要な関数・クラス・ルート',
      flow: '条件分岐・ループ・例外処理',
      io: 'API・データベース・I/O処理',
      output: '出力・エクスポートと全体のまとめ',
    },
    concepts: {
      imports: { term: 'インポート / 依存読込', def: '他のファイルやライブラリに用意された便利な機能をこのファイルで使えるように読み込む仕組みです。' },
      functions: { term: '関数 / メソッド', def: 'まとまった処理に名前を付けて再利用できるようにした部品です。入力を受け取り、結果を返します。' },
      classes: { term: 'クラス / 構造体', def: 'データ（状態）と操作（メソッド）を1つの設計図としてまとめる仕組みです。' },
      routes: { term: 'ルート / エンドポイント', def: 'WebやAPIへのリクエストURLと、それを処理する関数を結び付ける入口です。' },
      conditionals: { term: '条件分岐（if / switch）', def: 'データの内容や状態に応じて、実行する処理ルートを切り替える判断の仕組みです。' },
      loops: { term: '反復処理（for / map）', def: 'リストや配列の要素を1つずつ順番に処理するための繰り返し構文です。' },
      async: { term: '非同期処理（async / await）', def: '通信やファイル読込の完了を待つ間も画面やアプリを止めずに処理を進める仕組みです。' },
      errors: { term: '例外処理（try / catch）', def: '想定外のエラーが起きてもアプリが強制終了しないように安全に受け止めて対処する仕組みです。' },
      io: { term: '外部I/O（API / DB / ストレージ）', def: 'サーバー通信、データベース保存、ファイル読み書きなど外部とデータをやり取りする境界です。' },
      ui: { term: 'UI コンポーネント / 描画', def: 'ユーザーが画面で見て操作するボタンやレイアウトを部品化して表示する仕組みです。' },
    },
    quizText: {
      q1: (file) => `このファイル（${file}）の主な構成要素として正しいものはどれですか？`,
      q2: 'このコードの中で、処理の流れを安全に制御または外部とやり取りする役割はどれですか？',
      q3: 'このファイルを安全に改修・学習する際の最初のベストプラクティスはどれですか？',
      q1OptA: (sym) => `主要な処理単位（例: ${sym}）を定義して役割ごとに整理している`,
      q1OptB: '実行不可能なコメントのみで構成されており処理を持たない',
      q1OptC: 'OSカーネルのメモリを直接書き換えるドライバ専用ファイルである',
      q2OptA: (feat) => `${feat} を通じて入力・状態に応じた制御やデータ連携を行う`,
      q2OptB: 'すべての処理を無条件に1行で終了させる',
      q2OptC: 'ソースコードを暗号化するためだけに存在する',
      q3OptA: '入出力と依存関係を確認し、小さな単位で動作確認・テストしながら変更する',
      q3OptB: '依存関係を確認せずに全行を一度に削除して書き直す',
      q3OptC: 'APIキーやパスワードをコード内へ直接ハードコードする',
      exp1: (file, lang) => `${file} は ${lang} で書かれており、明確な処理単位に分けて設計されています。`,
      exp2: '分岐・反復・非同期・I/O 境界を把握することで、バグの原因やデータの流れが一目で追えます。',
      exp3: '入口・出口とテストを確認してから小さく変更するのが、初心者から実務まで共通の鉄則です。',
    },
    lineTag: {
      import: '読込',
      symbol: '定義',
      flow: '制御',
      io: 'I/O',
      export: '出力',
    },
  },
  en: {
    brandSubtitle: 'Crossea Training Guide Document',
    levels: {
      beginner: 'Beginner',
      student: 'Student',
      new_hire: 'New Hire',
    },
    levelTone: {
      beginner: 'Explains each step in plain language with zero unexplained jargon.',
      student: 'Highlights data structures, control flow, and modular design principles.',
      new_hire: 'Focuses on production maintainability, error boundaries, I/O contracts, and review tips.',
    },
    stats: {
      lines: 'Lines',
      imports: 'Imports',
      symbols: 'Symbols',
      flows: 'Control Flow',
      io: 'API / DB / I/O',
    },
    sections: {
      motion: 'Interactive Flow Player (Crossea Motion Collision-Free SVG)',
      motionSub: 'Orthogonal obstacle-avoiding corridors with 5-layer z-order & dedicated bottom callout band',
      walkthrough: 'Block-by-Block Code Walkthrough',
      source: 'Line-Numbered Annotated Source Code',
      glossary: 'Key Concepts & Terminology Glossary',
      quiz: 'Check Your Understanding (5-Question Interactive Quiz)',
    },
    controls: {
      play: 'Play',
      pause: 'Pause',
      prev: 'Prev',
      next: 'Next',
      downloadMotion: 'Download .motion.json',
      sceneLabel: 'Scene',
      checkAnswer: 'Check Answer',
      correct: 'Correct!',
      incorrect: 'Not quite — review this point:',
      scoreLabel: 'Score',
    },
    nodes: {
      entryTitle: 'Entry & Input',
      entrySub: 'Execution start point',
      importsTitle: 'Dependencies',
      importsSub: 'Modules & libraries',
      coreTitle: 'Core Logic',
      coreSub: 'Functions & classes',
      flowTitle: 'Control Flow',
      flowSub: 'Branches & safeguards',
      ioTitle: 'External I/O',
      ioSub: 'API / DB / UI boundary',
      outputTitle: 'Output & Export',
      outputSub: 'Returned values & API',
    },
    edges: {
      prepare: 'Load & wire',
      execute: 'Run core logic',
      branch: 'Evaluate flow',
      interact: 'Exchange data',
      deliver: 'Return result',
    },
    blocks: {
      imports: 'Imports & Module Setup',
      symbols: 'Primary Functions, Classes & Routes',
      flow: 'Conditionals, Loops & Error Handling',
      io: 'API, Database & External I/O Calls',
      output: 'Outputs, Exports & Key Takeaways',
    },
    concepts: {
      imports: { term: 'Imports & Dependencies', def: 'Brings reusable code from standard libraries, packages, or sibling files into this module.' },
      functions: { term: 'Functions & Methods', def: 'Named, reusable blocks of instructions that accept inputs and return computed outputs.' },
      classes: { term: 'Classes & Structs', def: 'Blueprints that bundle state (fields) and behavior (methods) into structured objects.' },
      routes: { term: 'Routes & Endpoints', def: 'URL handlers that connect incoming HTTP/API requests to specific business logic.' },
      conditionals: { term: 'Conditionals (if / switch)', def: 'Decision gates that choose different code paths based on runtime values.' },
      loops: { term: 'Loops & Iteration', def: 'Repeats an operation cleanly across items in a list, array, or stream.' },
      async: { term: 'Async / Await', def: 'Lets slow network or disk work run without freezing the app or blocking other tasks.' },
      errors: { term: 'Error Handling (try / catch)', def: 'Catches unexpected failures gracefully so the program can recover or report clear diagnostics.' },
      io: { term: 'External I/O (API / DB / Files)', def: 'Boundaries where the code talks to servers, databases, local storage, or the filesystem.' },
      ui: { term: 'UI Components & Rendering', def: 'Reusable visual building blocks that turn application state into interactive screens.' },
    },
    quizText: {
      q1: (file) => `What best describes the core structure of ${file}?`,
      q2: 'How does this file coordinate runtime decisions or external data?',
      q3: 'What is the safest first step before modifying this file?',
      q1OptA: (sym) => `Organizes responsibilities into clear code units (such as ${sym})`,
      q1OptB: 'Contains only non-executable comments with no logic',
      q1OptC: 'Directly overwrites OS kernel memory registers',
      q2OptA: (feat) => `Uses ${feat} to control execution paths and data boundaries`,
      q2OptB: 'Terminates unconditionally on line 1',
      q2OptC: 'Exists only to encrypt source files',
      q3OptA: 'Trace inputs, outputs, and dependencies, then make small tested edits',
      q3OptB: 'Delete the entire file before reading its imports or callers',
      q3OptC: 'Hardcode live API keys and passwords inside the file',
      exp1: (file, lang) => `${file} is written in ${lang} and breaks logic into structured units.`,
      exp2: 'Tracing branches, async work, and I/O boundaries makes debugging and onboarding far faster.',
      exp3: 'Verifying inputs/outputs and running small incremental checks prevents regressions.',
    },
    lineTag: {
      import: 'IMPORT',
      symbol: 'DEF',
      flow: 'FLOW',
      io: 'I/O',
      export: 'EXPORT',
    },
  },
  'zh-Hans': {
    brandSubtitle: 'Crossea 培训代码解析文档',
    levels: { beginner: '初学者', student: '学生', new_hire: '新入职员工' },
    levelTone: {
      beginner: '用通俗语言拆解每一步执行逻辑，零门槛理解代码。',
      student: '系统解析数据结构、控制流与模块化设计思想。',
      new_hire: '聚焦生产级可维护性、异常处理、API/DB 边界与代码评审要点。',
    },
    stats: { lines: '代码行数', imports: '依赖导入', symbols: '函数/类', flows: '分支/循环', io: 'API/DB/I/O' },
    sections: {
      motion: '交互式流程图播放器（Crossea Motion 无碰撞 SVG）',
      motionSub: '正交避障走廊布线、5 层严格层级与底部独立讲解区',
      walkthrough: '分模块代码讲解',
      source: '带行号注释源码',
      glossary: '关键概念术语表',
      quiz: '理解度自测（5 题互动问答）',
    },
    controls: {
      play: '播放', pause: '暂停', prev: '上一步', next: '下一步',
      downloadMotion: '下载 .motion.json', sceneLabel: '场景',
      checkAnswer: '检查答案', correct: '回答正确！', incorrect: '请再确认一下：', scoreLabel: '得分',
    },
    nodes: {
      entryTitle: '入口与输入', entrySub: '执行起点',
      importsTitle: '外部依赖', importsSub: '模块与库加载',
      coreTitle: '核心逻辑', coreSub: '函数与类定义',
      flowTitle: '流程控制', flowSub: '分支与异常防护',
      ioTitle: '外部交互 I/O', ioSub: 'API / DB / 界面',
      outputTitle: '结果与导出', outputSub: '返回值与接口',
    },
    edges: { prepare: '加载依赖', execute: '执行核心', branch: '条件控制', interact: '数据交互', deliver: '输出结果' },
    blocks: {
      imports: '依赖导入与初始化',
      symbols: '核心函数、类与路由',
      flow: '条件分支、循环与异常处理',
      io: 'API、数据库与外部 I/O 调用',
      output: '输出结果与学习总结',
    },
    concepts: {
      imports: { term: '依赖导入 (Import)', def: '引入标准库、第三方包或其他文件提供的可复用功能。' },
      functions: { term: '函数 / 方法', def: '封装特定逻辑的可复用代码块，接收输入并返回结果。' },
      classes: { term: '类 / 结构体', def: '将状态数据与行为方法组合在一起的蓝图。' },
      routes: { term: '路由 / 接口端点', def: '将 HTTP/API 请求路径映射到对应处理函数的入口。' },
      conditionals: { term: '条件分支 (if / switch)', def: '根据运行时状态选择不同执行路径的判断结构。' },
      loops: { term: '循环遍历', def: '按顺序对数组、列表或数据流中的元素重复执行操作。' },
      async: { term: '异步编程 (async / await)', def: '在等待网络或磁盘完成时不阻塞主线程，保持程序响应流畅。' },
      errors: { term: '异常处理 (try / catch)', def: '安全捕获意外错误，避免程序崩溃并给出清晰反馈。' },
      io: { term: '外部 I/O (API / DB)', def: '代码与远程服务、数据库或文件系统交换数据的边界。' },
      ui: { term: 'UI 组件与渲染', def: '将数据状态转化为可视交互界面的模块化视图单元。' },
    },
    quizText: {
      q1: (file) => `关于文件 ${file} 的结构，哪项描述最准确？`,
      q2: '该文件如何协调运行时判断或外部数据交互？',
      q3: '在修改本文件之前，最安全的首要实践是什么？',
      q1OptA: (sym) => `通过清晰的代码单元（例如 ${sym}）拆分并组织职责`,
      q1OptB: '仅包含注释，没有任何可执行逻辑',
      q1OptC: '直接改写操作系统内核内存寄存器',
      q2OptA: (feat) => `借助 ${feat} 控制执行路径与数据边界`,
      q2OptB: '在第 1 行无条件直接终止程序',
      q2OptC: '仅用于加密源代码文件',
      q3OptA: '先理清输入输出与依赖关系，再以小步测试的方式逐步修改',
      q3OptB: '不查看依赖就直接删除全部代码重写',
      q3OptC: '将正式环境 API 密钥硬编码写入代码',
      exp1: (file, lang) => `${file} 使用 ${lang} 编写，并将逻辑划分为清晰的结构单元。`,
      exp2: '掌握分支、异步与 I/O 边界能够显著加快排错与上手速度。',
      exp3: '先确认输入输出并配合小步验证，是避免回归缺陷的最佳实践。',
    },
    lineTag: { import: '导入', symbol: '定义', flow: '控制', io: 'I/O', export: '导出' },
  },
  'zh-Hant': {
    brandSubtitle: 'Crossea 培訓程式碼解析文件',
    levels: { beginner: '初學者', student: '學生', new_hire: '新進人員' },
    levelTone: {
      beginner: '以淺白語言逐步拆解執行順序，無痛理解程式邏輯。',
      student: '有系統地解析資料結構、控制流程與模組化設計思維。',
      new_hire: '聚焦實務可維護性、錯誤處理、API/DB 邊界與程式碼審查重點。',
    },
    stats: { lines: '程式碼行數', imports: '相依匯入', symbols: '函式/類別', flows: '分支/迴圈', io: 'API/DB/I/O' },
    sections: {
      motion: '互動流程圖播放器（Crossea Motion 無碰撞 SVG）',
      motionSub: '正交避障走廊佈線、5 層嚴格圖層與底部專屬解說區',
      walkthrough: '分區塊程式碼解說',
      source: '附行號註記原始碼',
      glossary: '關鍵概念術語表',
      quiz: '理解度測驗（5 題互動問答）',
    },
    controls: {
      play: '播放', pause: '暫停', prev: '上一步', next: '下一步',
      downloadMotion: '下載 .motion.json', sceneLabel: '場景',
      checkAnswer: '核對答案', correct: '答對了！', incorrect: '再確認一下這個重點：', scoreLabel: '分數',
    },
    nodes: {
      entryTitle: '入口與輸入', entrySub: '執行起點',
      importsTitle: '外部相依', importsSub: '模組與函式庫',
      coreTitle: '核心邏輯', coreSub: '函式與類別定義',
      flowTitle: '流程控制', flowSub: '分支與防護機制',
      ioTitle: '外部互動 I/O', ioSub: 'API / DB / 介面',
      outputTitle: '結果與匯出', outputSub: '回傳值與介面',
    },
    edges: { prepare: '載入模組', execute: '執行核心', branch: '條件控制', interact: '資料互動', deliver: '輸出結果' },
    blocks: {
      imports: '相依套件匯入與設定',
      symbols: '主要函式、類別與路由',
      flow: '條件分支、迴圈與例外處理',
      io: 'API、資料庫與外部 I/O 呼叫',
      output: '輸出結果與學習總結',
    },
    concepts: {
      imports: { term: '相依匯入 (Import)', def: '載入標準函式庫、套件或其他檔案的可重用功能。' },
      functions: { term: '函式 / 方法', def: '將特定邏輯封裝成可重複呼叫的程式積木，接收輸入並回傳結果。' },
      classes: { term: '類別 / 結構', def: '將狀態資料與操作方法封裝在一起的設計藍圖。' },
      routes: { term: '路由 / 端點', def: '將 HTTP/API 請求路徑對應至特定處理函式的入口。' },
      conditionals: { term: '條件分支 (if / switch)', def: '依執行期數值決定要走哪一條程式路徑的判斷機制。' },
      loops: { term: '迴圈與迭代', def: '依序對清單、陣列或資料流中的每個項目重複執行處理。' },
      async: { term: '非同步處理 (async / await)', def: '等待網路或磁碟作業時不凍結畫面，維持系統流暢度。' },
      errors: { term: '例外處理 (try / catch)', def: '安全攔截非預期錯誤，防止程式崩潰並提供明確訊息。' },
      io: { term: '外部 I/O (API / DB)', def: '與遠端伺服器、資料庫或檔案系統交換資料的邊界。' },
      ui: { term: 'UI 元件與繪製', def: '將資料狀態渲染成可互動畫面的模組化元件。' },
    },
    quizText: {
      q1: (file) => `關於檔案 ${file} 的結構，哪一項說明最正確？`,
      q2: '本檔案如何協調執行期判斷或外部資料交換？',
      q3: '修改這個檔案前，最安全的首要步驟是什麼？',
      q1OptA: (sym) => `將職責整理成清楚的程式單元（例如 ${sym}）`,
      q1OptB: '只包含註解，沒有任何可執行的邏輯',
      q1OptC: '直接覆寫作業系統核心記憶體暫存器',
      q2OptA: (feat) => `透過 ${feat} 控制執行路徑與資料邊界`,
      q2OptB: '在第 1 行無條件直接終止程式',
      q2OptC: '僅用於加密原始碼檔案',
      q3OptA: '先確認輸入輸出與相依關係，再小步修改並驗證測試',
      q3OptB: '未確認相依就直接刪除所有程式碼重寫',
      q3OptC: '將正式 API 金鑰硬編碼寫入檔案中',
      exp1: (file, lang) => `${file} 以 ${lang} 撰寫，並拆分為結構清楚的功能單元。`,
      exp2: '掌握分支、非同步與 I/O 邊界可大幅加快除錯與上手速度。',
      exp3: '先釐清出入口並逐步驗證測試，是避免回歸問題的關鍵原則。',
    },
    lineTag: { import: '匯入', symbol: '定義', flow: '控制', io: 'I/O', export: '匯出' },
  },
  ko: {
    brandSubtitle: 'Crossea 트레이닝 코드 해설 문서',
    levels: { beginner: '입문자용', student: '학생용', new_hire: '신입 사원용' },
    levelTone: {
      beginner: '전문 용어를 쉽게 풀어 실행 순서를 한 단계씩 친절하게 안내합니다.',
      student: '자료구조, 제어 흐름, 모듈화 설계 원리를 체계적으로 설명합니다.',
      new_hire: '실무 유지보수성, 예외 처리, API/DB 경계 및 코드 리뷰 포인트를 짚어줍니다.',
    },
    stats: { lines: '코드 줄 수', imports: '모듈 가져오기', symbols: '함수/클래스', flows: '분기/반복', io: 'API/DB/I/O' },
    sections: {
      motion: '인터랙티브 흐름 플레이어 (Crossea Motion 충돌 회피 SVG)',
      motionSub: '직교 회피 코리도 배선, 5계층 z-order 및 하단 전용 해설 영역',
      walkthrough: '블록별 코드 해설',
      source: '줄 번호 주석 소스 코드',
      glossary: '핵심 용어집',
      quiz: '이해도 확인 (5문항 인터랙티브 퀴즈)',
    },
    controls: {
      play: '재생', pause: '일시정지', prev: '이전', next: '다음',
      downloadMotion: '.motion.json 다운로드', sceneLabel: '장면',
      checkAnswer: '정답 확인', correct: '정답입니다!', incorrect: '다시 한번 확인해 보세요:', scoreLabel: '점수',
    },
    nodes: {
      entryTitle: '입력 및 시작', entrySub: '실행 시작점',
      importsTitle: '외부 의존성', importsSub: '모듈·라이브러리 로드',
      coreTitle: '핵심 로직', coreSub: '함수·클래스 정의',
      flowTitle: '제어 흐름', flowSub: '분기 및 예외 보호',
      ioTitle: '외부 연동 I/O', ioSub: 'API / DB / 화면',
      outputTitle: '결과 및 내보내기', outputSub: '반환값·공개 API',
    },
    edges: { prepare: '로드 및 준비', execute: '핵심 실행', branch: '조건 제어', interact: '데이터 연동', deliver: '결과 반환' },
    blocks: {
      imports: '의존성 가져오기 및 준비',
      symbols: '주요 함수, 클래스 및 라우트',
      flow: '조건 분기, 반복 및 예외 처리',
      io: 'API, 데이터베이스 및 외부 I/O 호출',
      output: '출력, 내보내기 및 핵심 요약',
    },
    concepts: {
      imports: { term: '임포트 / 의존성 로드', def: '표준 라이브러리, 패키지 또는 다른 파일의 재사용 기능을 현재 파일로 불러옵니다.' },
      functions: { term: '함수 / 메서드', def: '특정 작업을 이름 붙여 재사용할 수 있게 만든 코드 블록입니다.' },
      classes: { term: '클래스 / 구조체', def: '데이터(상태)와 동작(메서드)을 하나로 묶는 설계도입니다.' },
      routes: { term: '라우트 / 엔드포인트', def: 'HTTP/API 요청 URL을 해당 처리 함수와 연결하는 진입점입니다.' },
      conditionals: { term: '조건 분기 (if / switch)', def: '실행 시점의 값에 따라 실행 경로를 나누는 판단 구조입니다.' },
      loops: { term: '반복문 / 순회', def: '목록이나 배열의 각 요소를 차례대로 반복 처리합니다.' },
      async: { term: '비동기 처리 (async / await)', def: '네트워크·파일 작업을 기다리는 동안 앱이 멈추지 않도록 합니다.' },
      errors: { term: '예외 처리 (try / catch)', def: '예기치 못한 오류를 안전하게 잡아 복구하거나 안내합니다.' },
      io: { term: '외부 I/O (API / DB)', def: '서버 통신, 데이터베이스, 파일 시스템과 데이터를 주고받는 경계입니다.' },
      ui: { term: 'UI 컴포넌트 / 렌더링', def: '애플리케이션 상태를 사용자가 상호작용하는 화면으로 그려냅니다.' },
    },
    quizText: {
      q1: (file) => `파일 ${file}의 핵심 구조로 가장 알맞은 설명은 무엇인가요?`,
      q2: '이 코드가 실행 흐름을 제어하거나 외부 데이터와 연동하는 방식은?',
      q3: '이 파일을 안전하게 수정하기 전 가장 먼저 해야 할 모범 사례는?',
      q1OptA: (sym) => `명확한 코드 단위(예: ${sym})로 역할을 나누어 구성한다`,
      q1OptB: '실행할 수 없는 주석만으로 구성되어 있다',
      q1OptC: 'OS 커널 메모리를 직접 덮어쓰는 드라이버이다',
      q2OptA: (feat) => `${feat} 구조를 통해 조건 제어와 데이터 경계를 다룬다`,
      q2OptB: '첫 번째 줄에서 무조건 실행을 종료한다',
      q2OptC: '소스 코드를 암호화하기 위해서만 존재한다',
      q3OptA: '입출력과 의존성을 파악한 뒤 작은 단위로 테스트하며 수정한다',
      q3OptB: '의존성을 확인하지 않고 전체 코드를 한 번에 삭제한다',
      q3OptC: '운영 API 키와 비밀번호를 파일에 직접 하드코딩한다',
      exp1: (file, lang) => `${file}은(는) ${lang}로 작성되었으며 역할별로 구조화되어 있습니다.`,
      exp2: '분기·비동기·I/O 경계를 파악하면 디버깅과 온보딩 속도가 빨라집니다.',
      exp3: '입출력을 확인하고 작은 단위로 검증하며 수정하는 것이 안전한 개발의 기본입니다.',
    },
    lineTag: { import: '로드', symbol: '정의', flow: '제어', io: 'I/O', export: '출력' },
  },
  fr: {
    brandSubtitle: 'Guide de formation de code Crossea',
    levels: { beginner: 'Débutant', student: 'Étudiant', new_hire: 'Nouveau collaborateur' },
    levelTone: {
      beginner: 'Explique chaque étape en langage clair, sans jargon inexpliqué.',
      student: 'Met en lumière structures de données, flux de contrôle et architecture modulaire.',
      new_hire: 'Met l’accent sur la maintenabilité, la gestion d’erreurs, les frontières API/DB et la revue de code.',
    },
    stats: { lines: 'Lignes', imports: 'Imports', symbols: 'Symboles', flows: 'Contrôle', io: 'API / DB / I/O' },
    sections: {
      motion: 'Lecteur de flux interactif (Crossea Motion SVG sans collision)',
      motionSub: 'Routage orthogonal en couloirs dégagés, 5 couches strictes et bandeau d’explication dédié',
      walkthrough: 'Analyse bloc par bloc',
      source: 'Code source annoté et numéroté',
      glossary: 'Glossaire des concepts clés',
      quiz: 'Quiz interactif (5 questions)',
    },
    controls: {
      play: 'Lire', pause: 'Pause', prev: 'Préc.', next: 'Suiv.',
      downloadMotion: 'Télécharger .motion.json', sceneLabel: 'Scène',
      checkAnswer: 'Vérifier', correct: 'Bonne réponse !', incorrect: 'À revoir :', scoreLabel: 'Score',
    },
    nodes: {
      entryTitle: 'Entrée', entrySub: 'Point de départ',
      importsTitle: 'Dépendances', importsSub: 'Modules importés',
      coreTitle: 'Logique métier', coreSub: 'Fonctions & classes',
      flowTitle: 'Flux de contrôle', flowSub: 'Conditions & garde-fous',
      ioTitle: 'I/O externes', ioSub: 'API / DB / Interface',
      outputTitle: 'Sortie & Export', outputSub: 'Résultats exposés',
    },
    edges: { prepare: 'Charger', execute: 'Exécuter', branch: 'Contrôler', interact: 'Échanger', deliver: 'Retourner' },
    blocks: {
      imports: 'Imports et dépendances',
      symbols: 'Fonctions, classes et routes principales',
      flow: 'Conditions, boucles et gestion des erreurs',
      io: 'Appels API, base de données et I/O',
      output: 'Sorties, exports et points clés',
    },
    concepts: {
      imports: { term: 'Imports & dépendances', def: 'Charge du code réutilisable depuis des bibliothèques ou d’autres modules du projet.' },
      functions: { term: 'Fonctions & méthodes', def: 'Blocs nommés et réutilisables qui reçoivent des entrées et produisent un résultat.' },
      classes: { term: 'Classes & structures', def: 'Modèles regroupant des données (état) et des comportements (méthodes).' },
      routes: { term: 'Routes & endpoints', def: 'Points d’entrée reliant une URL HTTP/API à sa logique de traitement.' },
      conditionals: { term: 'Conditions (if / switch)', def: 'Aiguillages qui choisissent le chemin d’exécution selon les données.' },
      loops: { term: 'Boucles & itération', def: 'Répète proprement un traitement sur chaque élément d’une collection.' },
      async: { term: 'Asynchrone (async / await)', def: 'Permet d’attendre le réseau ou le disque sans bloquer l’application.' },
      errors: { term: 'Gestion d’erreurs (try / catch)', def: 'Capture les anomalies pour éviter un plantage et répondre proprement.' },
      io: { term: 'I/O externes (API / DB)', def: 'Frontières où le code échange des données avec des services ou bases externes.' },
      ui: { term: 'Composants UI', def: 'Briques visuelles réutilisables qui transforment l’état en écran interactif.' },
    },
    quizText: {
      q1: (file) => `Quelle affirmation décrit le mieux la structure de ${file} ?`,
      q2: 'Comment ce fichier gère-t-il les décisions ou les données externes ?',
      q3: 'Quelle est la meilleure pratique avant de modifier ce fichier ?',
      q1OptA: (sym) => `Organise le code en unités claires (comme ${sym})`,
      q1OptB: 'Ne contient que des commentaires sans logique exécutable',
      q1OptC: 'Modifie directement la mémoire noyau du système',
      q2OptA: (feat) => `S’appuie sur ${feat} pour piloter le flux et les échanges`,
      q2OptB: 'S’arrête systématiquement à la ligne 1',
      q2OptC: 'Sert uniquement à chiffrer le code source',
      q3OptA: 'Vérifier entrées, sorties et dépendances puis faire de petits changements testés',
      q3OptB: 'Tout supprimer avant de lire les imports',
      q3OptC: 'Écrire les clés API en dur dans le fichier',
      exp1: (file, lang) => `${file} est écrit en ${lang} avec des unités bien délimitées.`,
      exp2: 'Identifier les branches et frontières I/O accélère la compréhension et le débogage.',
      exp3: 'Des modifications incrémentales et testées évitent les régressions.',
    },
    lineTag: { import: 'IMPORT', symbol: 'DEF', flow: 'FLUX', io: 'I/O', export: 'EXPORT' },
  },
  de: {
    brandSubtitle: 'Crossea Trainings-Code-Erklärung',
    levels: { beginner: 'Einsteiger', student: 'Studierende', new_hire: 'Neue Mitarbeitende' },
    levelTone: {
      beginner: 'Erklärt jeden Schritt verständlich und ohne unerklärten Fachjargon.',
      student: 'Zeigt Datenstrukturen, Kontrollfluss und modulare Architektur strukturiert auf.',
      new_hire: 'Fokussiert auf Wartbarkeit, Fehlerbehandlung, API/DB-Grenzen und Code-Review-Aspekte.',
    },
    stats: { lines: 'Zeilen', imports: 'Imports', symbols: 'Symbole', flows: 'Steuerung', io: 'API / DB / I/O' },
    sections: {
      motion: 'Interaktiver Ablauf-Player (Crossea Motion kollisionsfreies SVG)',
      motionSub: 'Orthogonale Korridor-Leitungen ohne Überlappung, 5 Z-Ebenen & unteres Erklärband',
      walkthrough: 'Block-für-Block-Erklärung',
      source: 'Zeilennummerierter annotierter Quellcode',
      glossary: 'Glossar wichtiger Begriffe',
      quiz: 'Verständnis-Check (5 interaktive Fragen)',
    },
    controls: {
      play: 'Abspielen', pause: 'Pause', prev: 'Zurück', next: 'Weiter',
      downloadMotion: '.motion.json herunterladen', sceneLabel: 'Szene',
      checkAnswer: 'Prüfen', correct: 'Richtig!', incorrect: 'Fast — schau dir das noch einmal an:', scoreLabel: 'Punkte',
    },
    nodes: {
      entryTitle: 'Einstieg', entrySub: 'Startpunkt',
      importsTitle: 'Abhängigkeiten', importsSub: 'Geladene Module',
      coreTitle: 'Kernlogik', coreSub: 'Funktionen & Klassen',
      flowTitle: 'Kontrollfluss', flowSub: 'Verzweigung & Schutz',
      ioTitle: 'Externe I/O', ioSub: 'API / DB / UI',
      outputTitle: 'Ausgabe & Export', outputSub: 'Ergebnis & Schnittstelle',
    },
    edges: { prepare: 'Laden', execute: 'Ausführen', branch: 'Steuern', interact: 'Datenaustausch', deliver: 'Ausgeben' },
    blocks: {
      imports: 'Imports & Modul-Setup',
      symbols: 'Wichtige Funktionen, Klassen & Routen',
      flow: 'Bedingungen, Schleifen & Fehlerbehandlung',
      io: 'API-, Datenbank- & I/O-Aufrufe',
      output: 'Ausgaben, Exporte & Fazit',
    },
    concepts: {
      imports: { term: 'Imports & Abhängigkeiten', def: 'Bindet wiederverwendbare Bibliotheken oder andere Projektdateien ein.' },
      functions: { term: 'Funktionen & Methoden', def: 'Benannte, wiederverwendbare Codeblöcke mit klaren Eingaben und Rückgabewerten.' },
      classes: { term: 'Klassen & Strukturen', def: 'Baupläne, die Zustand (Daten) und Verhalten (Methoden) bündeln.' },
      routes: { term: 'Routen & Endpunkte', def: 'Verbinden HTTP-/API-Pfade mit den zuständigen Handler-Funktionen.' },
      conditionals: { term: 'Verzweigungen (if / switch)', def: 'Wählen abhängig von Laufzeitwerten den passenden Ausführungspfad.' },
      loops: { term: 'Schleifen & Iteration', def: 'Verarbeiten Listen oder Sammlungen Schritt für Schritt.' },
      async: { term: 'Asynchron (async / await)', def: 'Wartet auf Netzwerk- oder Dateizugriffe, ohne die Anwendung zu blockieren.' },
      errors: { term: 'Fehlerbehandlung (try / catch)', def: 'Fängt unerwartete Fehler sicher ab und verhindert Abstürze.' },
      io: { term: 'Externe I/O (API / DB)', def: 'Schnittstellen zu Servern, Datenbanken oder Dateisystem.' },
      ui: { term: 'UI-Komponenten', def: 'Wiederverwendbare visuelle Bausteine für interaktive Oberflächen.' },
    },
    quizText: {
      q1: (file) => `Was beschreibt die Struktur von ${file} am treffendsten?`,
      q2: 'Wie koordiniert diese Datei Entscheidungen oder externe Daten?',
      q3: 'Was ist der sicherste erste Schritt vor Änderungen an dieser Datei?',
      q1OptA: (sym) => `Gliedert Verantwortlichkeiten in klare Bausteine (z. B. ${sym})`,
      q1OptB: 'Enthält ausschließlich Kommentare ohne ausführbare Logik',
      q1OptC: 'Überschreibt direkt Kernel-Speicherregister',
      q2OptA: (feat) => `Nutzt ${feat} zur Steuerung von Ablauf und Datengrenzen`,
      q2OptB: 'Beendet sich bedingungslos in Zeile 1',
      q2OptC: 'Dient nur zur Verschlüsselung von Quellcode',
      q3OptA: 'Ein-/Ausgaben und Abhängigkeiten prüfen und in kleinen getesteten Schritten ändern',
      q3OptB: 'Alles löschen, bevor Imports gelesen werden',
      q3OptC: 'Live-API-Schlüssel fest im Code hinterlegen',
      exp1: (file, lang) => `${file} ist in ${lang} geschrieben und sauber strukturiert.`,
      exp2: 'Das Verständnis von Verzweigungen und I/O-Grenzen beschleunigt Onboarding und Debugging.',
      exp3: 'Kleine, getestete Änderungen verhindern unerwünschte Seiteneffekte.',
    },
    lineTag: { import: 'IMPORT', symbol: 'DEF', flow: 'FLOW', io: 'I/O', export: 'EXPORT' },
  },
  'pt-BR': {
    brandSubtitle: 'Guia de Treinamento de Código Crossea',
    levels: { beginner: 'Iniciante', student: 'Estudante', new_hire: 'Novo Integrante' },
    levelTone: {
      beginner: 'Explica cada passo em linguagem simples, sem jargões sem contexto.',
      student: 'Destaca estruturas de dados, fluxo de controle e arquitetura modular.',
      new_hire: 'Foca em manutenibilidade em produção, tratamento de erros, fronteiras API/DB e boas práticas.',
    },
    stats: { lines: 'Linhas', imports: 'Imports', symbols: 'Símbolos', flows: 'Controle', io: 'API / DB / I/O' },
    sections: {
      motion: 'Player de Fluxo Interativo (Crossea Motion SVG sem Colisões)',
      motionSub: 'Corredores ortogonais sem sobreposição, 5 camadas z-order e faixa inferior dedicada',
      walkthrough: 'Explicação Bloco por Bloco',
      source: 'Código-Fonte Anotado com Números de Linha',
      glossary: 'Glossário de Conceitos-Chave',
      quiz: 'Teste seu Entendimento (Quiz Interativo de 5 Perguntas)',
    },
    controls: {
      play: 'Reproduzir', pause: 'Pausar', prev: 'Anterior', next: 'Próximo',
      downloadMotion: 'Baixar .motion.json', sceneLabel: 'Cena',
      checkAnswer: 'Verificar', correct: 'Correto!', incorrect: 'Vale revisar este ponto:', scoreLabel: 'Pontuação',
    },
    nodes: {
      entryTitle: 'Entrada', entrySub: 'Ponto inicial',
      importsTitle: 'Dependências', importsSub: 'Módulos carregados',
      coreTitle: 'Lógica Principal', coreSub: 'Funções e classes',
      flowTitle: 'Fluxo de Controle', flowSub: 'Decisões e proteções',
      ioTitle: 'I/O Externo', ioSub: 'API / DB / UI',
      outputTitle: 'Saída e Export', outputSub: 'Retorno e contrato',
    },
    edges: { prepare: 'Carregar', execute: 'Executar', branch: 'Controlar', interact: 'Trocar dados', deliver: 'Retornar' },
    blocks: {
      imports: 'Imports e Configuração',
      symbols: 'Funções, Classes e Rotas Principais',
      flow: 'Condicionais, Laços e Erros',
      io: 'Chamadas de API, Banco e I/O',
      output: 'Saídas, Exports e Resumo',
    },
    concepts: {
      imports: { term: 'Imports e Dependências', def: 'Traz bibliotecas ou outros arquivos do projeto para reutilizar código.' },
      functions: { term: 'Funções e Métodos', def: 'Blocos reutilizáveis com nome que recebem entradas e devolvem resultados.' },
      classes: { term: 'Classes e Structs', def: 'Modelos que agrupam dados (estado) e comportamentos (métodos).' },
      routes: { term: 'Rotas e Endpoints', def: 'Entradas que conectam URLs HTTP/API às funções de tratamento.' },
      conditionals: { term: 'Condicionais (if / switch)', def: 'Escolhem caminhos diferentes de execução conforme os dados.' },
      loops: { term: 'Laços e Iteração', def: 'Repetem operações de forma ordenada sobre listas e coleções.' },
      async: { term: 'Assíncrono (async / await)', def: 'Permite aguardar rede ou disco sem travar a aplicação.' },
      errors: { term: 'Tratamento de Erros (try / catch)', def: 'Captura falhas inesperadas para manter o sistema estável.' },
      io: { term: 'I/O Externo (API / DB)', def: 'Fronteiras onde o código conversa com servidores, bancos ou arquivos.' },
      ui: { term: 'Componentes de UI', def: 'Peças visuais reutilizáveis que transformam estado em telas interativas.' },
    },
    quizText: {
      q1: (file) => `O que melhor descreve a estrutura de ${file}?`,
      q2: 'Como este arquivo coordena decisões em tempo de execução ou dados externos?',
      q3: 'Qual é o primeiro passo mais seguro antes de alterar este arquivo?',
      q1OptA: (sym) => `Organiza responsabilidades em unidades claras (como ${sym})`,
      q1OptB: 'Contém apenas comentários sem lógica executável',
      q1OptC: 'Sobrescreve diretamente a memória do kernel do sistema',
      q2OptA: (feat) => `Usa ${feat} para controlar fluxos e fronteiras de dados`,
      q2OptB: 'Encerra incondicionalmente na linha 1',
      q2OptC: 'Existe apenas para criptografar arquivos-fonte',
      q3OptA: 'Entender entradas, saídas e dependências e fazer pequenos ajustes testados',
      q3OptB: 'Apagar todo o arquivo antes de ler os imports',
      q3OptC: 'Fixar chaves de API diretamente no código',
      exp1: (file, lang) => `${file} é escrito em ${lang} com unidades bem organizadas.`,
      exp2: 'Mapear decisões e fronteiras de I/O acelera depuração e integração.',
      exp3: 'Alterações pequenas e testadas evitam regressões.',
    },
    lineTag: { import: 'IMPORT', symbol: 'DEF', flow: 'FLUXO', io: 'I/O', export: 'EXPORT' },
  },
  'pt-PT': {
    brandSubtitle: 'Guia de Formação de Código Crossea',
    levels: { beginner: 'Iniciante', student: 'Estudante', new_hire: 'Novo Colaborador' },
    levelTone: {
      beginner: 'Explica cada passo em linguagem simples e acessível.',
      student: 'Destaca estruturas de dados, fluxo de controlo e arquitetura modular.',
      new_hire: 'Foca-se na manutenibilidade, gestão de erros, fronteiras API/BD e revisão de código.',
    },
    stats: { lines: 'Linhas', imports: 'Imports', symbols: 'Símbolos', flows: 'Controlo', io: 'API / BD / I/O' },
    sections: {
      motion: 'Leitor de Fluxo Interativo (Crossea Motion SVG sem Colisões)',
      motionSub: 'Corredores ortogonais sem sobreposição, 5 camadas z-order e faixa inferior dedicada',
      walkthrough: 'Explicação Bloco a Bloco',
      source: 'Código-Fonte Anotado com Números de Linha',
      glossary: 'Glossário de Conceitos-Chave',
      quiz: 'Verifique a Compreensão (Quiz Interativo de 5 Perguntas)',
    },
    controls: {
      play: 'Reproduzir', pause: 'Pausa', prev: 'Anterior', next: 'Seguinte',
      downloadMotion: 'Transferir .motion.json', sceneLabel: 'Cena',
      checkAnswer: 'Verificar', correct: 'Correto!', incorrect: 'Convém rever este ponto:', scoreLabel: 'Pontuação',
    },
    nodes: {
      entryTitle: 'Entrada', entrySub: 'Ponto inicial',
      importsTitle: 'Dependências', importsSub: 'Módulos carregados',
      coreTitle: 'Lógica Principal', coreSub: 'Funções e classes',
      flowTitle: 'Fluxo de Controlo', flowSub: 'Decisões e proteções',
      ioTitle: 'I/O Externo', ioSub: 'API / BD / UI',
      outputTitle: 'Saída e Export', outputSub: 'Retorno e contrato',
    },
    edges: { prepare: 'Carregar', execute: 'Executar', branch: 'Controlar', interact: 'Trocar dados', deliver: 'Devolver' },
    blocks: {
      imports: 'Imports e Configuração',
      symbols: 'Funções, Classes e Rotas Principais',
      flow: 'Condicionais, Ciclos e Erros',
      io: 'Chamadas API, Base de Dados e I/O',
      output: 'Saídas, Exports e Síntese',
    },
    concepts: {
      imports: { term: 'Imports e Dependências', def: 'Importa bibliotecas ou outros ficheiros do projeto para reutilizar código.' },
      functions: { term: 'Funções e Métodos', def: 'Blocos reutilizáveis com nome que recebem entradas e devolvem resultados.' },
      classes: { term: 'Classes e Structs', def: 'Modelos que agrupam estado (dados) e comportamento (métodos).' },
      routes: { term: 'Rotas e Endpoints', def: 'Entradas que ligam pedidos HTTP/API às respetivas funções.' },
      conditionals: { term: 'Condicionais (if / switch)', def: 'Escolhem caminhos de execução diferentes consoante os dados.' },
      loops: { term: 'Ciclos e Iteração', def: 'Repetem operações de forma ordenada sobre listas e coleções.' },
      async: { term: 'Assíncrono (async / await)', def: 'Permite aguardar rede ou disco sem bloquear a aplicação.' },
      errors: { term: 'Gestão de Erros (try / catch)', def: 'Captura falhas inesperadas para manter o programa estável.' },
      io: { term: 'I/O Externo (API / BD)', def: 'Fronteiras onde o código comunica com servidores, bases de dados ou ficheiros.' },
      ui: { term: 'Componentes de UI', def: 'Peças visuais reutilizáveis que transformam estado em ecrãs interativos.' },
    },
    quizText: {
      q1: (file) => `O que descreve melhor a estrutura de ${file}?`,
      q2: 'Como é que este ficheiro coordena decisões em execução ou dados externos?',
      q3: 'Qual é o primeiro passo mais seguro antes de modificar este ficheiro?',
      q1OptA: (sym) => `Organiza responsabilidades em unidades claras (como ${sym})`,
      q1OptB: 'Contém apenas comentários sem lógica executável',
      q1OptC: 'Reescreve diretamente a memória do kernel do sistema',
      q2OptA: (feat) => `Usa ${feat} para controlar fluxos e fronteiras de dados`,
      q2OptB: 'Termina incondicionalmente na linha 1',
      q2OptC: 'Existe apenas para cifrar ficheiros de código',
      q3OptA: 'Confirmar entradas, saídas e dependências e fazer pequenas alterações testadas',
      q3OptB: 'Apagar todo o ficheiro antes de ler os imports',
      q3OptC: 'Escrever chaves de API diretamente no código',
      exp1: (file, lang) => `${file} está escrito em ${lang} com unidades bem estruturadas.`,
      exp2: 'Mapear decisões e fronteiras de I/O acelera a depuração e a integração.',
      exp3: 'Alterações pequenas e testadas previnem regressões.',
    },
    lineTag: { import: 'IMPORT', symbol: 'DEF', flow: 'FLUXO', io: 'I/O', export: 'EXPORT' },
  },
  es: {
    brandSubtitle: 'Guía de Formación de Código Crossea',
    levels: { beginner: 'Principiante', student: 'Estudiante', new_hire: 'Nuevo Ingreso' },
    levelTone: {
      beginner: 'Explica cada paso en lenguaje claro y sin tecnicismos sin definir.',
      student: 'Destaca estructuras de datos, flujo de control y diseño modular.',
      new_hire: 'Se enfoca en mantenibilidad en producción, manejo de errores, límites API/BD y revisión de código.',
    },
    stats: { lines: 'Líneas', imports: 'Imports', symbols: 'Símbolos', flows: 'Control', io: 'API / BD / I/O' },
    sections: {
      motion: 'Reproductor de Flujo Interactivo (Crossea Motion SVG sin Colisiones)',
      motionSub: 'Corredores ortogonales sin cruces con bloques, 5 capas z-order y banda inferior dedicada',
      walkthrough: 'Recorrido Bloque por Bloque',
      source: 'Código Fuente Anotado con Números de Línea',
      glossary: 'Glosario de Conceptos Clave',
      quiz: 'Comprueba tu Comprensión (Quiz Interactivo de 5 Preguntas)',
    },
    controls: {
      play: 'Reproducir', pause: 'Pausar', prev: 'Anterior', next: 'Siguiente',
      downloadMotion: 'Descargar .motion.json', sceneLabel: 'Escena',
      checkAnswer: 'Comprobar', correct: '¡Correcto!', incorrect: 'Conviene repasar este punto:', scoreLabel: 'Puntuación',
    },
    nodes: {
      entryTitle: 'Entrada', entrySub: 'Punto de inicio',
      importsTitle: 'Dependencias', importsSub: 'Módulos cargados',
      coreTitle: 'Lógica Central', coreSub: 'Funciones y clases',
      flowTitle: 'Flujo de Control', flowSub: 'Ramas y resguardos',
      ioTitle: 'I/O Externo', ioSub: 'API / BD / Interfaz',
      outputTitle: 'Salida y Export', outputSub: 'Resultados expuestos',
    },
    edges: { prepare: 'Cargar', execute: 'Ejecutar', branch: 'Controlar', interact: 'Intercambiar', deliver: 'Devolver' },
    blocks: {
      imports: 'Imports y Configuración',
      symbols: 'Funciones, Clases y Rutas Principales',
      flow: 'Condicionales, Bucles y Errores',
      io: 'Llamadas API, Base de Datos e I/O',
      output: 'Salidas, Exports y Resumen',
    },
    concepts: {
      imports: { term: 'Imports y Dependencias', def: 'Trae librerías o módulos del proyecto para reutilizar funcionalidad.' },
      functions: { term: 'Funciones y Métodos', def: 'Bloques reutilizables con nombre que reciben entradas y devuelven resultados.' },
      classes: { term: 'Clases y Structs', def: 'Planos que agrupan estado (datos) y comportamiento (métodos).' },
      routes: { term: 'Rutas y Endpoints', def: 'Entradas que conectan URLs HTTP/API con su lógica de atención.' },
      conditionals: { term: 'Condicionales (if / switch)', def: 'Eligen distintos caminos de ejecución según los valores en tiempo de ejecución.' },
      loops: { term: 'Bucles e Iteración', def: 'Repiten operaciones de forma ordenada sobre listas o colecciones.' },
      async: { term: 'Asincronía (async / await)', def: 'Permite esperar red o disco sin congelar la aplicación.' },
      errors: { term: 'Manejo de Errores (try / catch)', def: 'Captura fallos inesperados para mantener el sistema estable.' },
      io: { term: 'I/O Externo (API / BD)', def: 'Fronteras donde el código intercambia datos con servidores, bases o archivos.' },
      ui: { term: 'Componentes UI', def: 'Piezas visuales reutilizables que convierten estado en pantallas interactivas.' },
    },
    quizText: {
      q1: (file) => `¿Qué describe mejor la estructura de ${file}?`,
      q2: '¿Cómo coordina este archivo las decisiones en ejecución o los datos externos?',
      q3: '¿Cuál es el primer paso más seguro antes de modificar este archivo?',
      q1OptA: (sym) => `Organiza responsabilidades en unidades claras (como ${sym})`,
      q1OptB: 'Contiene únicamente comentarios sin lógica ejecutable',
      q1OptC: 'Sobrescribe directamente la memoria del kernel del sistema',
      q2OptA: (feat) => `Usa ${feat} para controlar flujos y fronteras de datos`,
      q2OptB: 'Termina incondicionalmente en la línea 1',
      q2OptC: 'Solo existe para cifrar archivos fuente',
      q3OptA: 'Revisar entradas, salidas y dependencias y hacer cambios pequeños y probados',
      q3OptB: 'Borrar todo el archivo antes de leer los imports',
      q3OptC: 'Incrustar claves API reales directamente en el código',
      exp1: (file, lang) => `${file} está escrito en ${lang} con unidades bien estructuradas.`,
      exp2: 'Rastrear ramas y límites de I/O acelera la depuración y la incorporación.',
      exp3: 'Hacer cambios incrementales con pruebas evita regresiones.',
    },
    lineTag: { import: 'IMPORT', symbol: 'DEF', flow: 'FLUJO', io: 'I/O', export: 'EXPORT' },
  },
};

function getDocStrings(locale) {
  const active = resolveLocale(locale);
  return { locale: active, s: DOC_I18N[active] || DOC_I18N.en };
}

/**
 * Zero-Data-Retention (ZDR) secret redaction helper applied before rendering
 * annotated HTML source lines, building `codeSnippet`, or sending cloud payloads.
 */
function redactSecretsZdr(text) {
  let out = String(text ?? '');
  if (!out) return out;
  // 1. PEM private key blocks
  out = out.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    '[REDACTED]'
  );
  // 2. Known provider & platform secret tokens
  out = out.replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[REDACTED]');
  out = out.replace(/\bsk_(?:live|test)_[0-9A-Za-z_]{10,}\b/g, '[REDACTED]');
  out = out.replace(/\bsk-[0-9A-Za-z_\-]{16,}\b/g, '[REDACTED]');
  out = out.replace(/\bgh[pousr]_[0-9A-Za-z]{16,}\b/g, '[REDACTED]');
  out = out.replace(/\bgithub_pat_[0-9A-Za-z_]{20,}\b/g, '[REDACTED]');
  out = out.replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED]');
  out = out.replace(/\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/g, '[REDACTED]');
  out = out.replace(/\btdc_(?:live|oat|ort)_[0-9A-Za-z_\-]{8,}\b/g, '[REDACTED]');
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+\/=-]{12,}/gi, 'Bearer [REDACTED]');
  out = out.replace(/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s"'<>]{6,}/gi, '[REDACTED_URL]');
  // 3. Inline password / api_key / secret / token literal assignments (quoted or .env unquoted)
  out = out.replace(
    /\b([A-Za-z0-9_]*(?:password|passwd|api_?key|secret|token|database_url)[A-Za-z0-9_]*)\s*([=:])\s*(['"`])((?:\\.|(?!\3)[^\\\r\n]){4,})\3/gi,
    '$1$2$3[REDACTED]$3'
  );
  out = out.replace(
    /^(\s*[A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PASSWD|DATABASE_URL)[A-Z0-9_]*\s*=\s*)([^\s#'"`]{6,})/gim,
    '$1[REDACTED]'
  );
  return out;
}

/**
 * Fast, pure static code structure analyzer supporting JS/TS/TSX, Python,
 * Dart/Flutter, Swift, Kotlin, C#/C++, HTML/CSS, Go, Rust, and generic text.
 */
function analyzeCodeStructure({ filename = 'untitled.txt', code = '', language = '' } = {}) {
  const lang = detectLanguage(filename, language);
  const normalizedCode = redactSecretsZdr(String(code ?? '').replace(/\r\n/g, '\n'));
  const lines = normalizedCode.length > 0 ? normalizedCode.split('\n') : [''];

  const imports = [];
  const symbols = [];
  const routes = [];
  const controlFlow = [];
  const ioCalls = [];
  const exportsList = [];
  const lineTags = new Map();
  const conceptSet = new Set();

  const tagLine = (lineNum, tag) => {
    if (!lineTags.has(lineNum)) {
      lineTags.set(lineNum, tag);
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#!') || trimmed.startsWith('/*')) {
      if (lang === 'python' && trimmed.startsWith('#')) continue;
      if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) continue;
    }

    // 1. Imports / Includes / Using
    if (
      /^(import\s+|from\s+\S+\s+import\s+|#include\s+[<"]|using\s+[A-Za-z0-9_.]+;|use\s+[A-Za-z0-9_:{}*]+;)/.test(trimmed) ||
      /\brequire\s*\(\s*['"][^'"]+['"]\s*\)/.test(trimmed) ||
      (lang === 'html' && /<(script|link)\b[^>]+(src|href)=/i.test(trimmed))
    ) {
      imports.push({ line: lineNum, text: trimmed.slice(0, 96) });
      conceptSet.add('imports');
      tagLine(lineNum, 'import');
    }

    // 2. Routes / Endpoints
    const routeMatch =
      trimmed.match(/\b(?:app|router|server|mux)\.(get|post|put|delete|patch|use|HandleFunc)\s*\(\s*['"`]([^'"`]+)['"`]/i) ||
      trimmed.match(/@(?:app|router)\.(get|post|put|delete|patch|route)\s*\(\s*['"]([^'"]+)['"]/i);
    if (routeMatch) {
      routes.push({ line: lineNum, method: routeMatch[1].toUpperCase(), path: routeMatch[2] });
      symbols.push({ line: lineNum, kind: 'route', name: `${routeMatch[1].toUpperCase()} ${routeMatch[2]}` });
      conceptSet.add('routes');
      tagLine(lineNum, 'symbol');
    }

    // 3. Functions / Classes / Structs / Components / Selectors
    let symMatch = null;
    if (['javascript', 'typescript', 'jsx', 'tsx'].includes(lang)) {
      symMatch =
        trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/) ||
        trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/) ||
        trimmed.match(/^(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (symMatch) {
        const kind = /\bclass\b/.test(trimmed) ? 'class' : 'function';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
      if (/^export\s+|^module\.exports\b/.test(trimmed)) {
        exportsList.push({ line: lineNum, text: trimmed.slice(0, 80) });
        tagLine(lineNum, 'export');
      }
    } else if (lang === 'python') {
      symMatch =
        trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/) ||
        trimmed.match(/^class\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (symMatch) {
        const kind = trimmed.startsWith('class ') ? 'class' : 'function';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
    } else if (lang === 'dart') {
      symMatch =
        trimmed.match(/^(?:abstract\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/) ||
        trimmed.match(/^(?:Future<[^>]+>|Widget|void|int|double|String|bool|[A-Z][A-Za-z0-9_<>?]*)\s+([a-z_][A-Za-z0-9_]*)\s*\(/);
      if (symMatch) {
        const kind = /\bclass\b/.test(trimmed) ? 'class' : 'function';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
      if (/\b(?:StatelessWidget|StatefulWidget|Scaffold|Widget\s+build)\b/.test(trimmed)) {
        conceptSet.add('ui');
      }
    } else if (lang === 'swift') {
      symMatch =
        trimmed.match(/^(?:public\s+|private\s+|internal\s+)?(?:struct|class|actor|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/) ||
        trimmed.match(/^(?:public\s+|private\s+|override\s+)?func\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (symMatch) {
        const kind = /\bfunc\b/.test(trimmed) ? 'function' : 'class';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
      if (/\b(?:View|SwiftUI|body:\s*some\s+View)\b/.test(trimmed)) conceptSet.add('ui');
    } else if (lang === 'kotlin') {
      symMatch =
        trimmed.match(/^(?:data\s+|sealed\s+|open\s+)?(?:class|object|interface)\s+([A-Za-z_][A-Za-z0-9_]*)/) ||
        trimmed.match(/^(?:suspend\s+|private\s+|override\s+)?fun\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (symMatch) {
        const kind = /\bfun\b/.test(trimmed) ? 'function' : 'class';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
      if (/@Composable|\bColumn\b|\bScaffold\b/.test(trimmed)) conceptSet.add('ui');
    } else if (lang === 'csharp' || lang === 'cpp') {
      symMatch =
        trimmed.match(/^(?:public|private|protected|internal)?\s*(?:static\s+|sealed\s+|abstract\s+)?(?:class|struct|interface|namespace)\s+([A-Za-z_][A-Za-z0-9_:]*)/) ||
        trimmed.match(/^(?:public|private|protected|internal)?\s*(?:static\s+|async\s+|virtual\s+|override\s+)?(?:void|int|bool|string|double|float|auto|Task(?:<[^>]+>)?|[A-Z][A-Za-z0-9_<>:*&]*)\s+([A-Za-z_][A-Za-z0-9_:]*)\s*\(/);
      if (symMatch && !['if', 'for', 'while', 'switch', 'catch', 'return'].includes(symMatch[1])) {
        const kind = /\b(class|struct|interface|namespace)\b/.test(trimmed) ? 'class' : 'function';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
    } else if (lang === 'go') {
      symMatch =
        trimmed.match(/^func\s+(?:\([^)]+\)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/) ||
        trimmed.match(/^type\s+([A-Za-z_][A-Za-z0-9_]*)\s+(?:struct|interface)/);
      if (symMatch) {
        const kind = trimmed.startsWith('type ') ? 'class' : 'function';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
    } else if (lang === 'rust') {
      symMatch =
        trimmed.match(/^(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/) ||
        trimmed.match(/^(?:pub\s+)?(?:struct|enum|trait|impl)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (symMatch) {
        const kind = /\bfn\b/.test(trimmed) ? 'function' : 'class';
        symbols.push({ line: lineNum, kind, name: symMatch[1] });
        conceptSet.add(kind === 'class' ? 'classes' : 'functions');
        tagLine(lineNum, 'symbol');
      }
    } else if (lang === 'html') {
      const tagMatch = trimmed.match(/^<(header|main|section|nav|form|article|footer|div\s+id=["']([^"']+)["'])/i);
      if (tagMatch) {
        symbols.push({ line: lineNum, kind: 'ui', name: tagMatch[2] ? `#${tagMatch[2]}` : `<${tagMatch[1]}>` });
        conceptSet.add('ui');
        tagLine(lineNum, 'symbol');
      }
    } else if (lang === 'css') {
      const selMatch = trimmed.match(/^([.#@][A-Za-z0-9_-][^{]*)\s*\{/);
      if (selMatch) {
        symbols.push({ line: lineNum, kind: 'ui', name: selMatch[1].trim().slice(0, 40) });
        conceptSet.add('ui');
        tagLine(lineNum, 'symbol');
      }
    }

    // UI signals in JSX/TSX
    if ((lang === 'tsx' || lang === 'jsx') && /<[A-Z][A-Za-z0-9]*\b|\buseState\b|\buseEffect\b/.test(trimmed)) {
      conceptSet.add('ui');
    }

    // 4. Control Flow
    if (/\b(if|else\s+if|switch|match|when)\b/.test(trimmed)) {
      controlFlow.push({ line: lineNum, kind: 'conditional', text: trimmed.slice(0, 88) });
      conceptSet.add('conditionals');
      tagLine(lineNum, 'flow');
    } else if (/\b(for|while)\b|\.(map|filter|reduce|forEach)\s*\(/.test(trimmed)) {
      controlFlow.push({ line: lineNum, kind: 'loop', text: trimmed.slice(0, 88) });
      conceptSet.add('loops');
      tagLine(lineNum, 'flow');
    }
    if (/\b(try|catch|except|rescue|finally)\b|\bResult<|\bError\b/.test(trimmed)) {
      controlFlow.push({ line: lineNum, kind: 'error', text: trimmed.slice(0, 88) });
      conceptSet.add('errors');
      tagLine(lineNum, 'flow');
    }
    if (/\b(async|await|Promise|Future|suspend|Task<|tokio::)\b/.test(trimmed)) {
      conceptSet.add('async');
    }

    // 5. API / DB / I/O Calls
    if (
      /\b(fetch|axios|XMLHttpRequest|URLSession|Retrofit|http\.|requests\.|reqwest|firestore|prisma|mongoose|redis|localStorage|sessionStorage|SharedPreferences|UserDefaults|fs\.|readFile|writeFile|open\s*\(|SELECT\s+|INSERT\s+|UPDATE\s+|DELETE\s+|vscode\.)\b/i.test(
        trimmed
      )
    ) {
      ioCalls.push({ line: lineNum, text: trimmed.slice(0, 92) });
      conceptSet.add('io');
      tagLine(lineNum, 'io');
    }

    if (/\breturn\b/.test(trimmed) && exportsList.length < 6) {
      tagLine(lineNum, 'export');
    }
  }

  // Ensure a rich baseline set of concepts even on compact snippets
  if (conceptSet.size === 0) {
    conceptSet.add('functions');
    conceptSet.add('conditionals');
  }
  if (symbols.length === 0) {
    symbols.push({ line: 1, kind: 'function', name: path.basename(String(filename || 'main')) });
  }

  return {
    filename: path.basename(String(filename || 'untitled.txt')),
    language: lang,
    languageLabel: LANGUAGE_LABELS[lang] || LANGUAGE_LABELS.generic,
    lines,
    lineCount: lines.length,
    imports: imports.slice(0, 12),
    symbols: symbols.slice(0, 12),
    routes: routes.slice(0, 8),
    controlFlow: controlFlow.slice(0, 12),
    ioCalls: ioCalls.slice(0, 12),
    exportsList: exportsList.slice(0, 8),
    lineTags,
    concepts: Array.from(conceptSet).slice(0, 8),
  };
}

/**
 * Build a collision-free orthogonal corridor graph and educational scenes
 * strictly following Crossea Motion DSL schemaVersion "2.0".
 *
 * Geometry guarantees 0 connector-block overlaps:
 * - Row 0 blocks: y = 88..172 (height 84)
 * - Row 1 blocks: y = 248..332 (height 84)
 * - Columns: x = 42..228, 272..458, 502..688, 732..918 (width 186, gap 44)
 * - Dedicated corridors: TOP = 60, MID = 210, BOT = 368
 * - Dedicated bottom explanation callout band: y = 404..524
 */
function buildCollisionFreeMotionDsl({ analysis, level, locale, projectName, strings }) {
  const s = strings;
  const colX = [42, 272, 502, 732];
  const rowY = [88, 248];
  const NODE_W = 186;
  const NODE_H = 84;
  const CORRIDOR_MID = 210;
  const CORRIDOR_TOP = 60;
  const CORRIDOR_BOT = 368;

  const firstSymbol = analysis.symbols[0] ? analysis.symbols[0].name : analysis.filename;
  const secondSymbol = analysis.symbols[1] ? analysis.symbols[1].name : '';

  const nodeDefs = [
    {
      id: 'n_entry',
      label: s.nodes.entryTitle,
      subtitle: analysis.filename.slice(0, 24),
      category: 'entry',
      row: 0,
      col: 0,
      lineStart: 1,
      lineEnd: Math.min(analysis.lineCount, 5),
    },
    {
      id: 'n_imports',
      label: s.nodes.importsTitle,
      subtitle:
        analysis.imports.length > 0
          ? `${analysis.imports.length} ${s.stats.imports}`
          : s.nodes.importsSub,
      category: 'imports',
      row: 0,
      col: 1,
      lineStart: analysis.imports[0]?.line || 1,
      lineEnd: analysis.imports[analysis.imports.length - 1]?.line || Math.min(analysis.lineCount, 8),
    },
    {
      id: 'n_core',
      label: s.nodes.coreTitle,
      subtitle: secondSymbol ? `${firstSymbol}, ${secondSymbol}`.slice(0, 24) : firstSymbol.slice(0, 24),
      category: 'core',
      row: 0,
      col: 2,
      lineStart: analysis.symbols[0]?.line || 1,
      lineEnd: analysis.symbols[analysis.symbols.length - 1]?.line || analysis.lineCount,
    },
    {
      id: 'n_flow',
      label: s.nodes.flowTitle,
      subtitle:
        analysis.controlFlow.length > 0
          ? `${analysis.controlFlow.length} ${s.stats.flows}`
          : s.nodes.flowSub,
      category: 'flow',
      row: 1,
      col: 2,
      lineStart: analysis.controlFlow[0]?.line || analysis.symbols[0]?.line || 1,
      lineEnd: analysis.controlFlow[analysis.controlFlow.length - 1]?.line || analysis.lineCount,
    },
    {
      id: 'n_io',
      label: s.nodes.ioTitle,
      subtitle:
        analysis.ioCalls.length > 0 ? `${analysis.ioCalls.length} ${s.stats.io}` : s.nodes.ioSub,
      category: 'io',
      row: 1,
      col: 1,
      lineStart: analysis.ioCalls[0]?.line || 1,
      lineEnd: analysis.ioCalls[analysis.ioCalls.length - 1]?.line || analysis.lineCount,
    },
    {
      id: 'n_output',
      label: s.nodes.outputTitle,
      subtitle: s.nodes.outputSub,
      category: 'output',
      row: 1,
      col: 0,
      lineStart: Math.max(1, analysis.lineCount - 5),
      lineEnd: analysis.lineCount,
    },
  ];

  const nodes = nodeDefs.map((n) => ({
    ...n,
    x: colX[n.col],
    y: rowY[n.row],
    width: NODE_W,
    height: NODE_H,
  }));

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  function routeOrthogonalEdge(fromId, toId, laneIndex) {
    const a = nodeMap.get(fromId);
    const b = nodeMap.get(toId);
    const aCx = a.x + a.width / 2;
    const aCy = a.y + a.height / 2;
    const bCx = b.x + b.width / 2;
    const bCy = b.y + b.height / 2;

    // Same row, adjacent right: direct horizontal segment through empty inter-column gap
    if (a.row === b.row && b.col === a.col + 1) {
      return {
        corridor: 'gap_horizontal',
        points: [
          { x: a.x + a.width, y: aCy },
          { x: b.x, y: bCy },
        ],
        pillAnchor: { x: (a.x + a.width + b.x) / 2, y: a.row === 0 ? CORRIDOR_TOP : CORRIDOR_BOT },
      };
    }

    // Same row, adjacent left: direct horizontal segment through empty inter-column gap
    if (a.row === b.row && b.col === a.col - 1) {
      return {
        corridor: 'gap_horizontal',
        points: [
          { x: a.x, y: aCy },
          { x: b.x + b.width, y: bCy },
        ],
        pillAnchor: { x: (a.x + b.x + b.width) / 2, y: a.row === 0 ? CORRIDOR_TOP : CORRIDOR_BOT },
      };
    }

    // Same column, adjacent row (Row 0 -> Row 1): straight vertical segment through CORRIDOR_MID
    if (a.col === b.col && a.row === 0 && b.row === 1) {
      return {
        corridor: 'corridor_mid',
        points: [
          { x: aCx, y: a.y + a.height },
          { x: bCx, y: b.y },
        ],
        pillAnchor: { x: aCx, y: CORRIDOR_MID },
      };
    }

    // Cross-row or non-adjacent: strictly route through empty CORRIDOR_MID with lane offset
    const offset = ((laneIndex % 3) - 1) * 8;
    const midY = CORRIDOR_MID + offset;
    const startY = a.row === 0 ? a.y + a.height : a.y;
    const endY = b.row === 0 ? b.y + b.height : b.y;
    return {
      corridor: 'corridor_mid',
      points: [
        { x: aCx, y: startY },
        { x: aCx, y: midY },
        { x: bCx, y: midY },
        { x: bCx, y: endY },
      ],
      pillAnchor: { x: (aCx + bCx) / 2, y: midY },
    };
  }

  const rawEdges = [
    { id: 'e_entry_imports', from: 'n_entry', to: 'n_imports', label: s.edges.prepare },
    { id: 'e_imports_core', from: 'n_imports', to: 'n_core', label: s.edges.execute },
    { id: 'e_core_flow', from: 'n_core', to: 'n_flow', label: s.edges.branch },
    { id: 'e_flow_io', from: 'n_flow', to: 'n_io', label: s.edges.interact },
    { id: 'e_io_output', from: 'n_io', to: 'n_output', label: s.edges.deliver },
  ];

  const edges = rawEdges.map((edge, idx) => {
    const routed = routeOrthogonalEdge(edge.from, edge.to, idx);
    return {
      ...edge,
      corridor: routed.corridor,
      points: routed.points,
      pillAnchor: routed.pillAnchor,
    };
  });

  const levelPrefix = s.levels[level] || s.levels.beginner;
  const levelGuide = s.levelTone[level] || s.levelTone.beginner;

  const symbolsListText = analysis.symbols
    .slice(0, 4)
    .map((x) => x.name)
    .join(', ');

  const scenes = [
    {
      id: 'scene_1',
      index: 0,
      chapterLabel: `1. ${s.nodes.entryTitle}`,
      title: `${s.nodes.entryTitle} — ${analysis.filename}`,
      durationSec: 4,
      activeNodeIds: ['n_entry', 'n_imports'],
      activeEdgeIds: ['e_entry_imports'],
      pillText: s.edges.prepare,
      calloutTitle: `[${levelPrefix}] ${s.blocks.imports}`,
      calloutBody: `${analysis.filename} (${analysis.languageLabel}, ${analysis.lineCount} ${s.stats.lines}) — ${levelGuide}`,
      focusLines: [1, Math.min(analysis.lineCount, 8)],
    },
    {
      id: 'scene_2',
      index: 1,
      chapterLabel: `2. ${s.nodes.coreTitle}`,
      title: `${s.nodes.coreTitle}: ${firstSymbol}`,
      durationSec: 5,
      activeNodeIds: ['n_imports', 'n_core'],
      activeEdgeIds: ['e_imports_core'],
      pillText: s.edges.execute,
      calloutTitle: s.blocks.symbols,
      calloutBody: `${s.stats.symbols}: ${symbolsListText || analysis.filename}`,
      focusLines: [analysis.symbols[0]?.line || 1, analysis.symbols[analysis.symbols.length - 1]?.line || analysis.lineCount],
    },
    {
      id: 'scene_3',
      index: 2,
      chapterLabel: `3. ${s.nodes.flowTitle}`,
      title: s.blocks.flow,
      durationSec: 5,
      activeNodeIds: ['n_core', 'n_flow'],
      activeEdgeIds: ['e_core_flow'],
      pillText: s.edges.branch,
      calloutTitle: s.blocks.flow,
      calloutBody:
        analysis.controlFlow.length > 0
          ? `${s.stats.flows}: ${analysis.controlFlow.length} (L${analysis.controlFlow[0].line}: ${analysis.controlFlow[0].text.slice(0, 64)})`
          : `${s.nodes.flowSub} — ${s.concepts.conditionals.def}`,
      focusLines: [analysis.controlFlow[0]?.line || 1, analysis.controlFlow[analysis.controlFlow.length - 1]?.line || analysis.lineCount],
    },
    {
      id: 'scene_4',
      index: 3,
      chapterLabel: `4. ${s.nodes.ioTitle}`,
      title: s.blocks.io,
      durationSec: 5,
      activeNodeIds: ['n_flow', 'n_io'],
      activeEdgeIds: ['e_flow_io'],
      pillText: s.edges.interact,
      calloutTitle: s.blocks.io,
      calloutBody:
        analysis.ioCalls.length > 0
          ? `${s.stats.io}: ${analysis.ioCalls.length} (L${analysis.ioCalls[0].line}: ${analysis.ioCalls[0].text.slice(0, 64)})`
          : `${s.nodes.ioSub} — ${s.concepts.io.def}`,
      focusLines: [analysis.ioCalls[0]?.line || 1, analysis.ioCalls[analysis.ioCalls.length - 1]?.line || analysis.lineCount],
    },
    {
      id: 'scene_5',
      index: 4,
      chapterLabel: `5. ${s.nodes.outputTitle}`,
      title: s.blocks.output,
      durationSec: 5,
      activeNodeIds: ['n_io', 'n_output'],
      activeEdgeIds: ['e_io_output'],
      pillText: s.edges.deliver,
      calloutTitle: s.blocks.output,
      calloutBody: `${analysis.filename} — ${s.quizText.exp3}`,
      focusLines: [Math.max(1, analysis.lineCount - 5), analysis.lineCount],
    },
  ];

  const totalDurationSec = scenes.reduce((acc, sc) => acc + sc.durationSec, 0);

  return {
    schemaVersion: '2.0',
    generator: 'crossea-ide-on-training/1.2.97',
    layoutPolicy: {
      collisionFreeCorridors: true,
      layerOrder: ['guides', 'inactive_edges', 'nodes', 'active_edges', 'pills'],
      calloutZone: 'dedicated_bottom_band',
    },
    canvas: {
      width: 960,
      height: 540,
      corridors: { top: CORRIDOR_TOP, mid: CORRIDOR_MID, bottom: CORRIDOR_BOT },
      calloutBand: { x: 42, y: 404, width: 876, height: 120 },
      theme: {
        paper: '#FAF9F6',
        surface: '#FFFFFF',
        accent: '#1E4D5C',
        ink: '#1C252C',
        muted: '#5A6772',
      },
    },
    metadata: {
      title: `${analysis.filename} — ${levelPrefix}`,
      filename: analysis.filename,
      slug: toSafeSlug(analysis.filename),
      language: analysis.language,
      languageLabel: analysis.languageLabel,
      level,
      locale,
      projectName: String(projectName || '').trim() || 'Workspace',
      generatedAt: new Date().toISOString(),
      fps: 30,
      durationSec: totalDurationSec,
    },
    graph: {
      nodes,
      edges,
    },
    scenes,
  };
}

function buildWalkthroughBlocks(analysis, level, strings) {
  const s = strings;
  const blocks = [];

  blocks.push({
    id: 'blk-imports',
    title: s.blocks.imports,
    badge: `${analysis.imports.length} ${s.stats.imports}`,
    lines:
      analysis.imports.length > 0
        ? `L${analysis.imports[0].line}–L${analysis.imports[analysis.imports.length - 1].line}`
        : 'L1',
    summary:
      analysis.imports.length > 0
        ? analysis.imports
            .slice(0, 3)
            .map((x) => x.text)
            .join(' / ')
        : s.concepts.imports.def,
    tip: s.levelTone[level] || s.levelTone.beginner,
  });

  blocks.push({
    id: 'blk-symbols',
    title: s.blocks.symbols,
    badge: `${analysis.symbols.length} ${s.stats.symbols}`,
    lines: `L${analysis.symbols[0].line}–L${analysis.symbols[analysis.symbols.length - 1].line}`,
    summary: analysis.symbols
      .slice(0, 5)
      .map((sym) => `${sym.name} (L${sym.line})`)
      .join(', '),
    tip: s.concepts.functions.def,
  });

  blocks.push({
    id: 'blk-flow',
    title: s.blocks.flow,
    badge: `${analysis.controlFlow.length} ${s.stats.flows}`,
    lines:
      analysis.controlFlow.length > 0
        ? `L${analysis.controlFlow[0].line}–L${analysis.controlFlow[analysis.controlFlow.length - 1].line}`
        : '—',
    summary:
      analysis.controlFlow.length > 0
        ? analysis.controlFlow
            .slice(0, 3)
            .map((c) => `L${c.line}: ${c.text}`)
            .join(' | ')
        : s.concepts.conditionals.def,
    tip: s.concepts.errors.def,
  });

  blocks.push({
    id: 'blk-io',
    title: s.blocks.io,
    badge: `${analysis.ioCalls.length} ${s.stats.io}`,
    lines:
      analysis.ioCalls.length > 0
        ? `L${analysis.ioCalls[0].line}–L${analysis.ioCalls[analysis.ioCalls.length - 1].line}`
        : '—',
    summary:
      analysis.ioCalls.length > 0
        ? analysis.ioCalls
            .slice(0, 3)
            .map((c) => `L${c.line}: ${c.text}`)
            .join(' | ')
        : s.concepts.io.def,
    tip: s.concepts.async.def,
  });

  return blocks;
}

function buildGlossaryItems(analysis, strings) {
  const s = strings;
  const items = [];
  for (const key of analysis.concepts) {
    if (s.concepts[key]) {
      items.push({ id: key, term: s.concepts[key].term, definition: s.concepts[key].def });
    }
  }
  if (items.length < 3) {
    for (const fallbackKey of ['imports', 'functions', 'conditionals', 'errors']) {
      if (!items.some((x) => x.id === fallbackKey) && s.concepts[fallbackKey]) {
        items.push({
          id: fallbackKey,
          term: s.concepts[fallbackKey].term,
          definition: s.concepts[fallbackKey].def,
        });
      }
      if (items.length >= 4) break;
    }
  }
  return items;
}

function buildQuizItems(analysis, strings, locale = 'ja') {
  const s = strings;
  const qt = s.quizText;
  const mainSym = analysis.symbols[0]?.name || analysis.filename;
  const detectedFeatures = analysis.concepts
    .slice(0, 3)
    .map((k) => (s.concepts[k] ? s.concepts[k].term : k))
    .join(' / ');

  return [
    {
      id: 'q1',
      question: qt.q1(analysis.filename),
      options: [qt.q1OptA(mainSym), qt.q1OptB, qt.q1OptC],
      correctIndex: 0,
      explanation: qt.exp1(analysis.filename, analysis.languageLabel),
    },
    {
      id: 'q2',
      question: qt.q2,
      options: [qt.q2OptB, qt.q2OptA(detectedFeatures || s.concepts.conditionals.term), qt.q2OptC],
      correctIndex: 1,
      explanation: qt.exp2,
    },
    {
      id: 'q3',
      question: qt.q3,
      options: [qt.q3OptB, qt.q3OptC, qt.q3OptA],
      correctIndex: 2,
      explanation: qt.exp3,
    },
    ...buildExtraCurriculumQuizzes({ analysis, locale }),
  ];
}

function renderTrainingHtml({
  analysis,
  motionJson,
  walkthroughBlocks,
  glossaryItems,
  quizItems,
  programTheory,
  functionDeepDives,
  lifecyclePlaybook,
  focusSpotlight,
  level,
  locale,
  projectName,
  strings,
  nonce,
}) {
  const s = strings;
  const safeNonce = String(nonce || crypto.randomBytes(16).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');
  const audienceBadge = s.levels[level] || s.levels.beginner;
  const levelGuide = s.levelTone[level] || s.levelTone.beginner;
  const safeProject = String(projectName || '').trim() || 'Workspace';

  const chapterButtonsHtml = motionJson.scenes
    .map(
      (sc, idx) =>
        `<button type="button" class="chapter-tab${idx === 0 ? ' is-active' : ''}" data-scene-index="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}">${escapeHtml(sc.chapterLabel)}</button>`
    )
    .join('');

  const walkthroughHtml = walkthroughBlocks
    .map(
      (blk) => `<article class="walk-card">
        <div class="walk-head">
          <h3>${escapeHtml(blk.title)}</h3>
          <span class="chip">${escapeHtml(blk.badge)} · ${escapeHtml(blk.lines)}</span>
        </div>
        <p class="walk-summary">${escapeHtml(blk.summary)}</p>
        <p class="walk-tip">${escapeHtml(blk.tip)}</p>
      </article>`
    )
    .join('');

  const maxRenderedLines = 400;
  const renderedLines = analysis.lines.slice(0, maxRenderedLines);
  const codeRowsHtml = renderedLines
    .map((lineText, idx) => {
      const lineNum = idx + 1;
      const tagKey = analysis.lineTags.get(lineNum);
      const tagHtml = tagKey
        ? `<span class="line-tag tag-${escapeHtml(tagKey)}">${escapeHtml(s.lineTag[tagKey] || tagKey)}</span>`
        : '';
      return `<tr class="code-row" data-line="${lineNum}">
        <td class="ln">${lineNum}</td>
        <td class="lt">${tagHtml}</td>
        <td class="lc"><code>${escapeHtml(lineText || ' ')}</code></td>
      </tr>`;
    })
    .join('');

  const glossaryHtml = glossaryItems
    .map(
      (item) => `<div class="gloss-item">
        <dt>${escapeHtml(item.term)}</dt>
        <dd>${escapeHtml(item.definition)}</dd>
      </div>`
    )
    .join('');

  const quizHtml = quizItems
    .map(
      (q, qIdx) => `<fieldset class="quiz-card" data-quiz-index="${qIdx}">
        <legend>Q${qIdx + 1}. ${escapeHtml(q.question)}</legend>
        <div class="quiz-options">
          ${q.options
            .map(
              (opt, oIdx) => `<label class="quiz-opt">
                <input type="radio" name="quiz_${qIdx}" value="${oIdx}" />
                <span>${escapeHtml(opt)}</span>
              </label>`
            )
            .join('')}
        </div>
        <div class="quiz-actions">
          <button type="button" class="btn btn-outline quiz-check-btn" data-quiz-check="${qIdx}">${escapeHtml(s.controls.checkAnswer)}</button>
          <span class="quiz-feedback" id="quiz-fb-${qIdx}" aria-live="polite"></span>
        </div>
      </fieldset>`
    )
    .join('');

  const isJa = locale === 'ja';
  const curLabels = isJa
    ? {
        theoryHeading: 'なぜこのプログラムが成り立つのか（理論と実践の 4 原理）',
        theorySub: '構文の丸暗記ではなく、入出力契約・実行モデル・責務分離・異常系設計の理論と現場実践を整理します。',
        theoryLbl: '理論（なぜ成り立つか）',
        practiceLbl: '実践（現場での見方・書き方）',
        diveHeading: 'なぜその関数・構文を使うのか（理論・仕組み・実践・代替案）',
        diveSub: 'コード内の関数・クラス・API ごとに「選定理由・内部動作・落とし穴・代替案との比較」を深掘りします。',
        diveWhy: 'なぜ使うのか（理論・理由）',
        diveHow: 'どう動くのか（成立メカニズム）',
        divePractice: '実践ポイント・落とし穴',
        diveAlt: '代替案とトレードオフ',
        lcHeading: '開発全 6 工程の仕組みと思考法（想像→企画→PM→開発→QA→セキュリティ→運用）',
        lcSub: 'プロの開発現場で各工程にどんな仕組みがあり、何を考えて決めなければならないかを体系的に学べます（印刷時は全工程を展開）。',
        lcGoal: 'この工程の目的',
        lcDecisions: '考えて決めなければならないこと',
        lcMechanisms: '具体的な仕組み・フレームワーク',
        lcDeliverables: '主要成果物',
        lcMindset: '現場で持つべき考え方（鉄則）',
        lcCodeConn: 'このソースコードとの繋がり',
      }
    : {
        theoryHeading: 'Why This Program Works (4 Core Theory & Practice Pillars)',
        theorySub: 'Understand contracts, execution model, modularity theory, and failure boundaries behind this code.',
        theoryLbl: 'Theory',
        practiceLbl: 'Practice',
        diveHeading: 'Why Each Function & Construct Is Used (Theory, Mechanics, Pitfalls & Trade-offs)',
        diveSub: 'Rationale, internal execution steps, production pitfalls, and trade-offs vs alternatives.',
        diveWhy: 'Why Used (Theory)',
        diveHow: 'How It Works',
        divePractice: 'Practice & Pitfalls',
        diveAlt: 'Alternatives & Trade-offs',
        lcHeading: 'Full 6-Phase Software Engineering Lifecycle (Planning -> PM -> Dev -> QA -> Security -> Ops)',
        lcSub: 'Decisions, mechanisms, deliverables, and mindset from ideation to secure release (all phases expand on print).',
        lcGoal: 'Phase Goal',
        lcDecisions: 'Key Decisions',
        lcMechanisms: 'Concrete Mechanisms',
        lcDeliverables: 'Deliverables',
        lcMindset: 'Engineering Mindset',
        lcCodeConn: 'Connection to This File',
      };

  const theoryPillars = Array.isArray(programTheory?.pillars) ? programTheory.pillars : [];
  const theoryCardsHtml = theoryPillars
    .map(
      (p) => `<article class="theory-card">
        <span class="chip">${escapeHtml(p.badge)}</span>
        <h3>${escapeHtml(p.title)}</h3>
        <p class="theory-line"><strong>${escapeHtml(curLabels.theoryLbl)}:</strong> ${escapeHtml(p.theory)}</p>
        <p class="practice-line"><strong>${escapeHtml(curLabels.practiceLbl)}:</strong> ${escapeHtml(p.practice)}</p>
      </article>`
    )
    .join('');

  const diveList = Array.isArray(functionDeepDives) ? functionDeepDives : [];
  const deepDiveHtml = diveList
    .map(
      (d) => `<article class="dive-card">
        <div class="walk-head">
          <h3>${escapeHtml(d.name)}</h3>
          <span class="chip">${escapeHtml(d.kindLabel)} · ${escapeHtml(d.lineRange)}</span>
        </div>
        <div class="dive-grid">
          <div class="dive-cell"><h4>${escapeHtml(curLabels.diveWhy)}</h4><p>${escapeHtml(d.whyTheory)}</p></div>
          <div class="dive-cell"><h4>${escapeHtml(curLabels.diveHow)}</h4><p>${escapeHtml(d.howItWorks)}</p></div>
          <div class="dive-cell"><h4>${escapeHtml(curLabels.divePractice)}</h4><p>${escapeHtml(d.practiceAndPitfalls)}</p></div>
          <div class="dive-cell"><h4>${escapeHtml(curLabels.diveAlt)}</h4><p>${escapeHtml(d.alternatives)}</p></div>
        </div>
      </article>`
    )
    .join('');

  const lcList = Array.isArray(lifecyclePlaybook) ? lifecyclePlaybook : [];
  const defaultPhaseId = focusSpotlight && focusSpotlight.defaultPhaseId ? focusSpotlight.defaultPhaseId : (lcList[0]?.phaseId || '');
  const lcTabsHtml = lcList
    .map((ph, idx) => {
      const isActive = ph.phaseId ? ph.phaseId === defaultPhaseId : idx === 0;
      return `<button type="button" class="lc-tab${isActive ? ' is-active' : ''}" role="tab" aria-selected="${isActive ? 'true' : 'false'}" data-lc-tab="${escapeHtml(ph.phaseId)}">${escapeHtml(ph.stepNumber)}. ${escapeHtml(String(ph.title || '').split('（')[0].split('(')[0].trim())}</button>`;
    })
    .join('');
  const lcPanelsHtml = lcList
    .map((ph, idx) => {
      const isActive = ph.phaseId ? ph.phaseId === defaultPhaseId : idx === 0;
      return `<article class="lc-panel${isActive ? ' is-active' : ''}" data-lc-panel="${escapeHtml(ph.phaseId)}">
        <div class="lc-head">
          <span class="chip">PHASE ${escapeHtml(ph.stepNumber)}</span>
          <h3>${escapeHtml(ph.title)}</h3>
        </div>
        <p class="lc-goal"><strong>${escapeHtml(curLabels.lcGoal)}:</strong> ${escapeHtml(ph.goal)}</p>
        <div class="lc-cols">
          <div class="lc-box"><h4>${escapeHtml(curLabels.lcDecisions)}</h4><ul>${(ph.decisions || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
          <div class="lc-box"><h4>${escapeHtml(curLabels.lcMechanisms)}</h4><ul>${(ph.mechanisms || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
        </div>
        <div class="lc-cols">
          <div class="lc-box"><h4>${escapeHtml(curLabels.lcDeliverables)}</h4><ul>${(ph.deliverables || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
          <div class="lc-box"><h4>${escapeHtml(curLabels.lcMindset)}</h4><p>${escapeHtml(ph.mindset)}</p><p class="lc-conn"><strong>${escapeHtml(curLabels.lcCodeConn)}:</strong> ${escapeHtml(ph.codeConnection)}</p></div>
        </div>
      </article>`;
    })
    .join('');

  const focusSpotlightHtml = focusSpotlight
    ? `<section class="panel" id="focus-spotlight-section" aria-label="${escapeHtml(focusSpotlight.label)}">
      <div class="panel-header">
        <div>
          <h2>${escapeHtml(isJa ? `出力の焦点（${focusSpotlight.label}）— 非コード作業 ＆ コード作業の要点` : `Focus Lens Spotlight (${focusSpotlight.label}) — Non-Code & Code Essentials`)}</h2>
          <p class="panel-sub">${escapeHtml(focusSpotlight.tagline)} · ${escapeHtml(focusSpotlight.crosseaTools)}</p>
        </div>
        <span class="chip">${escapeHtml(focusSpotlight.shortLabel)}</span>
      </div>
      <p class="theory-intro">${escapeHtml(focusSpotlight.fileApplication)}</p>
      <div class="lc-cols">
        <div class="lc-box"><h4>${escapeHtml(isJa ? 'コード以外で考え・決めるべき作業' : 'Non-Code Decisions & Product Work')}</h4><ul>${(focusSpotlight.nonCodeWork || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
        <div class="lc-box"><h4>${escapeHtml(isJa ? 'コード・技術面で確認すべき要点' : 'Code & Technical Essentials')}</h4><ul>${(focusSpotlight.codeWork || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
      </div>
      <p class="lc-conn"><strong>${escapeHtml(isJa ? '次の一手:' : 'Next Action:')}</strong> ${escapeHtml(focusSpotlight.nextAction)}</p>
    </section>`
    : '';

  const exportLabels = isJa
    ? {
        barTitle: 'マルチ形式エクスポート',
        slideMode: '16:9 スライド表示',
        exitSlideMode: 'ドキュメント表示へ戻る',
        printPdf: 'PDF保存 / 印刷',
        downloadMotion: '.motion.json 保存',
        recordVideo: '動画録画 (WebM / MP4)',
        recordingVideo: '録画中...',
        videoSaved: '動画を保存しました',
        videoUnsupported: 'この環境ではブラウザ録画非対応のため .motion.json をご利用ください',
        copyExportCmd: '/crossea-export コピー',
        copiedToast: 'コピーしました！チャットへ貼り付けて実行できます',
        exportCmdSnippet: `/crossea-export *** ${analysis.filename} を Word (.docx) / PowerPoint (.pptx) / PDF / Google Docs / Google Slides 形式で出力 ***`,
      }
    : {
        barTitle: 'Multi-Format Export',
        slideMode: '16:9 Slide Mode',
        exitSlideMode: 'Back to Doc View',
        printPdf: 'Print / Save PDF',
        downloadMotion: 'Download .motion.json',
        recordVideo: 'Record Video (WebM / MP4)',
        recordingVideo: 'Recording...',
        videoSaved: 'Video saved',
        videoUnsupported: 'MediaRecorder unavailable here — use .motion.json or local ffmpeg',
        copyExportCmd: 'Copy /crossea-export',
        copiedToast: 'Copied! Paste into chat to run',
        exportCmdSnippet: `/crossea-export *** Export ${analysis.filename} as Word (.docx), PowerPoint (.pptx), PDF, Google Docs, or Google Slides ***`,
      };

  const embeddedSlides = [
    {
      title: `${analysis.filename} (${analysis.languageLabel})`,
      badge: audienceBadge,
      body: levelGuide,
    },
    ...motionJson.scenes.map((sc) => ({
      title: sc.title,
      badge: sc.chapterLabel,
      body: sc.calloutBody,
    })),
    ...walkthroughBlocks.map((blk) => ({
      title: blk.title,
      badge: `${blk.badge} · ${blk.lines}`,
      body: `${blk.summary} — ${blk.tip}`,
    })),
    ...theoryPillars.slice(0, 2).map((p) => ({
      title: p.title,
      badge: p.badge,
      body: `${p.theory} / ${p.practice}`,
    })),
    ...diveList.slice(0, 2).map((d) => ({
      title: `${d.name} (${d.lineRange})`,
      badge: d.kindLabel,
      body: `${d.whyTheory} — ${d.practiceAndPitfalls}`,
    })),
    ...lcList.map((ph) => ({
      title: `${ph.stepNumber}. ${ph.title}`,
      badge: `PHASE ${ph.stepNumber}`,
      body: `${ph.goal} — ${ph.mindset}`,
    })),
  ];

  const embeddedPayload = safeJsonForScript({
    motionJson,
    quizItems,
    slides: embeddedSlides,
    labels: {
      play: s.controls.play,
      pause: s.controls.pause,
      sceneLabel: s.controls.sceneLabel,
      correct: s.controls.correct,
      incorrect: s.controls.incorrect,
      scoreLabel: s.controls.scoreLabel,
      slideMode: exportLabels.slideMode,
      exitSlideMode: exportLabels.exitSlideMode,
      recordVideo: exportLabels.recordVideo,
      recordingVideo: exportLabels.recordingVideo,
      videoSaved: exportLabels.videoSaved,
      videoUnsupported: exportLabels.videoUnsupported,
      copiedToast: exportLabels.copiedToast,
    },
    exportCmdSnippet: exportLabels.exportCmdSnippet,
    motionFilename: `${motionJson.metadata.slug}.motion.json`,
    videoBaseFilename: `${motionJson.metadata.slug}.crossea-motion`,
  });

  return `<!doctype html>
<html lang="${escapeHtml(locale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${escapeHtml(safeNonce)}'; img-src data: blob:; media-src blob:;" />
  <title>${escapeHtml(analysis.filename)} — ${escapeHtml(s.brandSubtitle)}</title>
  <style>
    :root {
      --paper: #FAF9F6;
      --surface: #FFFFFF;
      --surface-alt: #F2EFE9;
      --ink: #1C252C;
      --muted: #5A6772;
      --border: #DED9CE;
      --teal: #1E4D5C;
      --teal-dark: #163A46;
      --teal-soft: #E6F0F2;
      --ok: #1F7A53;
      --ok-soft: #E7F5EE;
      --err: #B8423E;
      --err-soft: #FCECEB;
      --amber: #A66A14;
      --amber-soft: #FBF2E3;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 56px;
      background: var(--paper);
      color: var(--ink);
      font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 15px;
      line-height: 1.72;
    }
    .container {
      max-width: 1020px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .hero {
      background: var(--surface);
      border: 1px solid var(--border);
      border-top: 4px solid var(--teal);
      border-radius: 10px;
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .hero-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .eyebrow {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--teal);
    }
    .audience-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--teal);
      color: #FFFFFF;
      font-size: 12.5px;
      font-weight: 700;
    }
    .hero h1 {
      margin: 0;
      font-size: 24px;
      line-height: 1.3;
      color: var(--ink);
      word-break: break-word;
    }
    .hero-meta {
      margin: 0;
      color: var(--muted);
      font-size: 13.5px;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 10px;
    }
    .stat-box {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
    }
    .stat-box span {
      display: block;
      font-size: 11.5px;
      color: var(--muted);
    }
    .stat-box strong {
      font-size: 19px;
      color: var(--teal);
      font-weight: 700;
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 20px 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .panel-header {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 10px;
    }
    .panel-header h2 {
      margin: 0;
      font-size: 18px;
      color: var(--ink);
    }
    .panel-sub {
      margin: 0;
      font-size: 12.5px;
      color: var(--muted);
    }
    .player-stage {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      overflow-x: auto;
    }
    .motion-svg {
      display: block;
      width: 100%;
      height: auto;
      min-width: 620px;
    }
    .player-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .btn-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .btn {
      appearance: none;
      border: 1px solid transparent;
      border-radius: 7px;
      padding: 7px 13px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease;
    }
    .btn-primary {
      background: var(--teal);
      color: #FFFFFF;
    }
    .btn-primary:hover { background: var(--teal-dark); }
    .btn-outline {
      background: var(--surface);
      color: var(--ink);
      border-color: var(--border);
    }
    .btn-outline:hover { border-color: var(--teal); color: var(--teal); }
    .scene-counter {
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
    }
    .chapter-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chapter-tab {
      background: var(--paper);
      color: var(--ink);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 10px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .chapter-tab.is-active {
      background: var(--teal);
      border-color: var(--teal);
      color: #FFFFFF;
    }
    .walk-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 12px;
    }
    .walk-card {
      background: var(--paper);
      border: 1px solid var(--border);
      border-left: 3px solid var(--teal);
      border-radius: 8px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .walk-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .walk-head h3 {
      margin: 0;
      font-size: 15px;
      color: var(--ink);
    }
    .chip {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--teal);
      background: var(--teal-soft);
      padding: 2px 8px;
      border-radius: 999px;
    }
    .walk-summary {
      margin: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
      color: var(--ink);
      word-break: break-word;
    }
    .walk-tip {
      margin: 0;
      font-size: 13px;
      color: var(--muted);
    }
    .code-wrap {
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow-x: auto;
      background: #FCFBF8;
    }
    .code-table {
      width: 100%;
      border-collapse: collapse;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.55;
    }
    .code-row.is-focus { background: var(--teal-soft); }
    .code-table td {
      padding: 2px 8px;
      vertical-align: top;
      border-bottom: 1px solid #EFECE5;
    }
    .ln {
      width: 48px;
      text-align: right;
      color: var(--muted);
      user-select: none;
      border-right: 1px solid var(--border);
    }
    .lt {
      width: 68px;
      text-align: center;
      white-space: nowrap;
    }
    .lc code { white-space: pre; }
    .line-tag {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
    }
    .tag-import { background: var(--teal-soft); color: var(--teal); }
    .tag-symbol { background: var(--ok-soft); color: var(--ok); }
    .tag-flow { background: var(--amber-soft); color: var(--amber); }
    .tag-io { background: var(--err-soft); color: var(--err); }
    .tag-export { background: var(--surface-alt); color: var(--ink); }
    .gloss-list {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 12px;
    }
    .gloss-item {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px 14px;
    }
    .gloss-item dt {
      font-weight: 700;
      color: var(--teal);
      margin-bottom: 4px;
    }
    .gloss-item dd {
      margin: 0;
      font-size: 13.5px;
      color: var(--ink);
    }
    .quiz-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .quiz-card {
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--paper);
      padding: 14px 16px;
      margin: 0;
    }
    .quiz-card legend {
      font-weight: 700;
      font-size: 14.5px;
      padding: 0 6px;
      color: var(--ink);
    }
    .quiz-options {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin: 10px 0 12px;
    }
    .quiz-opt {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      cursor: pointer;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 13.5px;
    }
    .quiz-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .quiz-feedback {
      font-size: 13px;
      font-weight: 600;
    }
    .quiz-feedback.is-ok { color: var(--ok); }
    .quiz-feedback.is-err { color: var(--err); }
    .score-pill {
      font-size: 13px;
      font-weight: 700;
      color: var(--teal);
      background: var(--teal-soft);
      padding: 4px 12px;
      border-radius: 999px;
    }
    .export-bar {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 4px solid var(--teal);
      border-radius: 10px;
      padding: 14px 18px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .export-bar-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .export-bar-title {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--teal);
    }
    .export-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .export-snippet-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 7px;
      padding: 7px 10px;
    }
    .export-snippet-code {
      flex: 1;
      min-width: 200px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      color: var(--teal);
      word-break: break-all;
    }
    .export-status {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }
    .slide-overlay {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 999;
      background: #1B2328;
      padding: 20px;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
    }
    .slide-overlay.is-open { display: flex; }
    .slide-stage {
      width: min(1040px, 95vw);
      aspect-ratio: 16 / 9;
      background: var(--paper);
      border-radius: 10px;
      border-top: 10px solid var(--teal);
      padding: 40px 52px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    .slide-stage-badge {
      display: inline-block;
      width: fit-content;
      background: var(--teal-soft);
      color: var(--teal);
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 700;
    }
    .slide-stage h2 {
      margin: 14px 0 12px;
      font-size: clamp(22px, 3vw, 36px);
      color: var(--teal);
    }
    .slide-stage p {
      margin: 0;
      font-size: clamp(15px, 1.8vw, 22px);
      line-height: 1.65;
      color: var(--ink);
    }
    .theory-intro { margin: 0 0 12px; font-size: 14px; background: var(--teal-soft); border-left: 3px solid var(--teal); padding: 10px 14px; border-radius: 6px; }
    .theory-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .theory-card { background: var(--paper); border: 1px solid var(--border); border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
    .theory-card h3 { margin: 0; font-size: 14.5px; color: var(--ink); }
    .theory-line, .practice-line { margin: 0; font-size: 13px; line-height: 1.6; }
    .practice-line { background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 8px 10px; }
    .dive-stack { display: flex; flex-direction: column; gap: 12px; }
    .dive-card { background: var(--paper); border: 1px solid var(--border); border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .dive-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; }
    .dive-cell { background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 10px 12px; }
    .dive-cell h4 { margin: 0 0 4px; font-size: 12px; color: var(--teal); }
    .dive-cell p { margin: 0; font-size: 12.5px; line-height: 1.6; }
    .lc-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .lc-tab { padding: 6px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--paper); color: var(--muted); font-size: 12px; font-weight: 600; cursor: pointer; }
    .lc-tab.is-active { background: var(--teal); border-color: var(--teal); color: #fff; }
    .lc-panel { display: none; flex-direction: column; gap: 10px; background: var(--paper); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
    .lc-panel.is-active { display: flex; }
    .lc-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .lc-head h3 { margin: 0; font-size: 15.5px; color: var(--ink); }
    .lc-goal { margin: 0; font-size: 13.5px; background: var(--teal-soft); border-left: 3px solid var(--teal); padding: 8px 12px; border-radius: 6px; }
    .lc-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 10px; }
    .lc-box { background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 10px 12px; }
    .lc-box h4 { margin: 0 0 6px; font-size: 12px; color: var(--teal); }
    .lc-box ul { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; }
    .lc-box p { margin: 0 0 6px; font-size: 13px; line-height: 1.6; }
    .lc-conn { background: var(--teal-soft); padding: 6px 8px; border-radius: 5px; margin-bottom: 0 !important; }
    @media print { .lc-tabs { display: none !important; } .lc-panel { display: flex !important; margin-bottom: 12px; break-inside: avoid; } }
    .slide-overlay-bar {
      width: min(1040px, 95vw);
      display: flex;
      align-items: center;
      justify-content: space-between;
      color: #E8ECEF;
      gap: 10px;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .export-bar, .player-controls, .chapter-tabs, #download-motion-btn, .slide-overlay { display: none !important; }
      .panel, .hero { break-inside: avoid; box-shadow: none; }
    }
  </style>
</head>
<body>
  <main class="container">
    <header class="hero">
      <div class="hero-top">
        <span class="eyebrow">${escapeHtml(s.brandSubtitle)} · ${escapeHtml(safeProject)}</span>
        <span class="audience-badge" data-training-level="${escapeHtml(level)}">${escapeHtml(audienceBadge)}</span>
      </div>
      <h1>${escapeHtml(analysis.filename)} <small style="font-size:14px;font-weight:600;color:var(--muted);">(${escapeHtml(analysis.languageLabel)})</small></h1>
      <p class="hero-meta">${escapeHtml(levelGuide)}</p>
      <div class="stats-grid">
        <div class="stat-box"><span>${escapeHtml(s.stats.lines)}</span><strong>${analysis.lineCount}</strong></div>
        <div class="stat-box"><span>${escapeHtml(s.stats.imports)}</span><strong>${analysis.imports.length}</strong></div>
        <div class="stat-box"><span>${escapeHtml(s.stats.symbols)}</span><strong>${analysis.symbols.length}</strong></div>
        <div class="stat-box"><span>${escapeHtml(s.stats.flows)}</span><strong>${analysis.controlFlow.length}</strong></div>
        <div class="stat-box"><span>${escapeHtml(s.stats.io)}</span><strong>${analysis.ioCalls.length}</strong></div>
      </div>
    </header>

    <section class="export-bar" id="multi-format-export-bar" aria-label="${escapeHtml(exportLabels.barTitle)}">
      <div class="export-bar-top">
        <span class="export-bar-title">${escapeHtml(exportLabels.barTitle)}</span>
        <span id="export-status-text" class="export-status" aria-live="polite"></span>
      </div>
      <div class="export-actions">
        <button id="toggle-slide-mode-btn" type="button" class="btn btn-primary">${escapeHtml(exportLabels.slideMode)}</button>
        <button id="print-pdf-btn" type="button" class="btn btn-outline">${escapeHtml(exportLabels.printPdf)}</button>
        <button id="export-motion-btn" type="button" class="btn btn-outline">${escapeHtml(exportLabels.downloadMotion)}</button>
        <button id="record-video-btn" type="button" class="btn btn-outline">${escapeHtml(exportLabels.recordVideo)}</button>
      </div>
      <div class="export-snippet-row">
        <code id="export-cmd-snippet" class="export-snippet-code">${escapeHtml(exportLabels.exportCmdSnippet)}</code>
        <button id="copy-export-cmd-btn" type="button" class="btn btn-outline">${escapeHtml(exportLabels.copyExportCmd)}</button>
      </div>
    </section>

    <div id="slide-mode-overlay" class="slide-overlay" aria-hidden="true">
      <article class="slide-stage">
        <div>
          <span id="slide-stage-badge" class="slide-stage-badge"></span>
          <h2 id="slide-stage-title"></h2>
          <p id="slide-stage-body"></p>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);border-top:1px solid var(--border);padding-top:10px;">
          <span>${escapeHtml(s.brandSubtitle)}</span>
          <span id="slide-stage-counter">1 / ${embeddedSlides.length}</span>
        </div>
      </article>
      <div class="slide-overlay-bar">
        <div class="btn-group">
          <button id="slide-overlay-prev" type="button" class="btn btn-outline">${escapeHtml(s.controls.prev)}</button>
          <button id="slide-overlay-next" type="button" class="btn btn-primary">${escapeHtml(s.controls.next)}</button>
        </div>
        <button id="slide-overlay-close" type="button" class="btn btn-outline">${escapeHtml(exportLabels.exitSlideMode)}</button>
      </div>
    </div>

    <section class="panel" aria-label="${escapeHtml(s.sections.motion)}">
      <div class="panel-header">
        <div>
          <h2>${escapeHtml(s.sections.motion)}</h2>
          <p class="panel-sub">${escapeHtml(s.sections.motionSub)}</p>
        </div>
        <button id="download-motion-btn" type="button" class="btn btn-primary">${escapeHtml(s.controls.downloadMotion)}</button>
      </div>
      <div class="player-stage">
        <svg id="crossea-motion-svg" class="motion-svg" viewBox="0 0 960 540" role="img" aria-label="${escapeHtml(s.sections.motion)}">
          <defs>
            <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#9AA5AE" />
            </marker>
            <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1E4D5C" />
            </marker>
          </defs>
          <g id="layer-guides" data-layer="guides"></g>
          <g id="layer-inactive-edges" data-layer="inactive_edges"></g>
          <g id="layer-nodes" data-layer="nodes"></g>
          <g id="layer-active-edges" data-layer="active_edges"></g>
          <g id="layer-pills" data-layer="pills"></g>
        </svg>
      </div>
      <div class="player-controls">
        <div class="btn-group">
          <button id="motion-play-btn" type="button" class="btn btn-primary">${escapeHtml(s.controls.play)}</button>
          <button id="motion-prev-btn" type="button" class="btn btn-outline">${escapeHtml(s.controls.prev)}</button>
          <button id="motion-next-btn" type="button" class="btn btn-outline">${escapeHtml(s.controls.next)}</button>
        </div>
        <span id="motion-scene-counter" class="scene-counter">${escapeHtml(s.controls.sceneLabel)} 1 / ${motionJson.scenes.length}</span>
      </div>
      <div class="chapter-tabs" role="tablist" aria-label="Chapters">
        ${chapterButtonsHtml}
      </div>
    </section>

    ${focusSpotlightHtml}

    <section class="panel" id="theory-section" aria-label="${escapeHtml(curLabels.theoryHeading)}">
      <div class="panel-header">
        <div>
          <h2>${escapeHtml(curLabels.theoryHeading)}</h2>
          <p class="panel-sub">${escapeHtml(curLabels.theorySub)}</p>
        </div>
      </div>
      <p class="theory-intro">${escapeHtml(programTheory?.intro || '')}</p>
      <div class="theory-grid">
        ${theoryCardsHtml}
      </div>
    </section>

    <section class="panel" id="deepdive-section" aria-label="${escapeHtml(curLabels.diveHeading)}">
      <div class="panel-header">
        <div>
          <h2>${escapeHtml(curLabels.diveHeading)}</h2>
          <p class="panel-sub">${escapeHtml(curLabels.diveSub)}</p>
        </div>
      </div>
      <div class="dive-stack">
        ${deepDiveHtml}
      </div>
    </section>

    <section class="panel" aria-label="${escapeHtml(s.sections.walkthrough)}">
      <div class="panel-header">
        <h2>${escapeHtml(s.sections.walkthrough)}</h2>
      </div>
      <div class="walk-grid">
        ${walkthroughHtml}
      </div>
    </section>

    <section class="panel" id="lifecycle-section" aria-label="${escapeHtml(curLabels.lcHeading)}">
      <div class="panel-header">
        <div>
          <h2>${escapeHtml(curLabels.lcHeading)}</h2>
          <p class="panel-sub">${escapeHtml(curLabels.lcSub)}</p>
        </div>
      </div>
      <div class="lc-tabs" role="tablist">
        ${lcTabsHtml}
      </div>
      <div class="lc-panels">
        ${lcPanelsHtml}
      </div>
    </section>

    <section class="panel" aria-label="${escapeHtml(s.sections.source)}">
      <div class="panel-header">
        <h2>${escapeHtml(s.sections.source)}</h2>
      </div>
      <div class="code-wrap">
        <table class="code-table">
          <tbody>
            ${codeRowsHtml}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel" aria-label="${escapeHtml(s.sections.glossary)}">
      <div class="panel-header">
        <h2>${escapeHtml(s.sections.glossary)}</h2>
      </div>
      <dl class="gloss-list">
        ${glossaryHtml}
      </dl>
    </section>

    <section class="panel" aria-label="${escapeHtml(s.sections.quiz)}">
      <div class="panel-header">
        <h2>${escapeHtml(s.sections.quiz)}</h2>
        <span id="quiz-score-pill" class="score-pill">${escapeHtml(s.controls.scoreLabel)}: 0 / ${quizItems.length}</span>
      </div>
      <div class="quiz-stack">
        ${quizHtml}
      </div>
    </section>
  </main>

  <script nonce="${escapeHtml(safeNonce)}">
    (function () {
      const DATA = ${embeddedPayload};
      const motion = DATA.motionJson;
      const svgNs = 'http://www.w3.org/2000/svg';
      const gGuides = document.getElementById('layer-guides');
      const gInactive = document.getElementById('layer-inactive-edges');
      const gNodes = document.getElementById('layer-nodes');
      const gActive = document.getElementById('layer-active-edges');
      const gPills = document.getElementById('layer-pills');

      let currentScene = 0;
      let timerId = null;

      function el(tag, attrs, text) {
        const node = document.createElementNS(svgNs, tag);
        if (attrs) {
          for (const [k, v] of Object.entries(attrs)) {
            node.setAttribute(k, String(v));
          }
        }
        if (text !== undefined) {
          node.textContent = String(text);
        }
        return node;
      }

      function buildRoundedOrthogonalPath(pts, radius) {
        if (!pts || pts.length < 2) return '';
        let d = 'M ' + pts[0].x + ' ' + pts[0].y;
        for (let i = 1; i < pts.length - 1; i += 1) {
          const p0 = pts[i - 1];
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const dx1 = p1.x - p0.x;
          const dy1 = p1.y - p0.y;
          const dx2 = p2.x - p1.x;
          const dy2 = p2.y - p1.y;
          const len1 = Math.hypot(dx1, dy1) || 1;
          const len2 = Math.hypot(dx2, dy2) || 1;
          const r = Math.min(radius, len1 / 2, len2 / 2);
          const bx = p1.x - (dx1 / len1) * r;
          const by = p1.y - (dy1 / len1) * r;
          const ax = p1.x + (dx2 / len2) * r;
          const ay = p1.y + (dy2 / len2) * r;
          d += ' L ' + bx + ' ' + by + ' Q ' + p1.x + ' ' + p1.y + ' ' + ax + ' ' + ay;
        }
        const last = pts[pts.length - 1];
        d += ' L ' + last.x + ' ' + last.y;
        return d;
      }

      function rectsOverlap(a, b, pad) {
        return !(
          a.x + a.w + pad <= b.x ||
          b.x + b.w + pad <= a.x ||
          a.y + a.h + pad <= b.y ||
          b.y + b.h + pad <= a.y
        );
      }

      function placePillCollisionFree(anchor, width, height, obstacles) {
        const candidates = [
          { x: anchor.x - width / 2, y: anchor.y - height / 2 },
          { x: anchor.x - width / 2, y: motion.canvas.corridors.mid - height / 2 },
          { x: anchor.x - width / 2, y: motion.canvas.corridors.top - height / 2 },
          { x: anchor.x - width / 2, y: motion.canvas.corridors.bottom - height / 2 },
        ];
        for (const c of candidates) {
          const clampedX = Math.max(46, Math.min(914 - width, c.x));
          const rect = { x: clampedX, y: c.y, w: width, h: height };
          if (!obstacles.some((ob) => rectsOverlap(rect, ob, 4))) {
            return rect;
          }
        }
        return { x: Math.max(46, Math.min(914 - width, anchor.x - width / 2)), y: motion.canvas.corridors.top - height / 2, w: width, h: height };
      }

      function clearGroup(g) {
        while (g.firstChild) g.removeChild(g.firstChild);
      }

      function renderScene(index) {
        currentScene = ((index % motion.scenes.length) + motion.scenes.length) % motion.scenes.length;
        const sc = motion.scenes[currentScene];
        const activeNodes = new Set(sc.activeNodeIds || []);
        const activeEdges = new Set(sc.activeEdgeIds || []);

        clearGroup(gGuides);
        clearGroup(gInactive);
        clearGroup(gNodes);
        clearGroup(gActive);
        clearGroup(gPills);

        // Layer 1: Guides (strictly behind everything)
        gGuides.appendChild(el('rect', { x: 0, y: 0, width: 960, height: 540, rx: 8, fill: '#FAF9F6' }));
        for (const cy of [motion.canvas.corridors.top, motion.canvas.corridors.mid, motion.canvas.corridors.bottom]) {
          gGuides.appendChild(
            el('line', {
              x1: 32, y1: cy, x2: 928, y2: cy,
              stroke: '#E7E2D8', 'stroke-width': 1, 'stroke-dasharray': '4 6',
            })
          );
        }
        gGuides.appendChild(
          el('text', { x: 42, y: 30, fill: '#1E4D5C', 'font-size': 14, 'font-weight': 700 }, sc.title)
        );

        // Layer 2: Inactive Edges (orthogonal rounded-corner corridors)
        for (const edge of motion.graph.edges) {
          if (activeEdges.has(edge.id)) continue;
          gInactive.appendChild(
            el('path', {
              d: buildRoundedOrthogonalPath(edge.points, 10),
              fill: 'none',
              stroke: '#B8C0C6',
              'stroke-width': 2.2,
              'stroke-linecap': 'round',
              'marker-end': 'url(#arrow-muted)',
            })
          );
        }

        // Layer 3: Nodes (Basic Blocks)
        const obstacles = [];
        for (const node of motion.graph.nodes) {
          const isActive = activeNodes.has(node.id);
          obstacles.push({ x: node.x, y: node.y, w: node.width, h: node.height });
          gNodes.appendChild(
            el('rect', {
              x: node.x,
              y: node.y,
              width: node.width,
              height: node.height,
              rx: 10,
              fill: isActive ? '#FFFFFF' : '#F4F1EA',
              stroke: isActive ? '#1E4D5C' : '#CFC9BC',
              'stroke-width': isActive ? 2.6 : 1.4,
            })
          );
          gNodes.appendChild(
            el('rect', {
              x: node.x,
              y: node.y,
              width: 7,
              height: node.height,
              rx: 3,
              fill: isActive ? '#1E4D5C' : '#9AA5AE',
            })
          );
          gNodes.appendChild(
            el('text', {
              x: node.x + 18,
              y: node.y + 34,
              fill: '#1C252C',
              'font-size': 14,
              'font-weight': 700,
            }, node.label)
          );
          gNodes.appendChild(
            el('text', {
              x: node.x + 18,
              y: node.y + 58,
              fill: '#5A6772',
              'font-size': 11.5,
            }, node.subtitle)
          );
        }

        // Layer 4: Active Edges (highlighted above blocks, still strictly corridor-routed)
        const placedPills = [...obstacles, { x: 42, y: 404, w: 876, h: 120 }];
        for (const edge of motion.graph.edges) {
          if (!activeEdges.has(edge.id)) continue;
          gActive.appendChild(
            el('path', {
              d: buildRoundedOrthogonalPath(edge.points, 10),
              fill: 'none',
              stroke: '#1E4D5C',
              'stroke-width': 3.4,
              'stroke-linecap': 'round',
              'marker-end': 'url(#arrow-active)',
            })
          );

          // Layer 5: 3-Way Collision-Free Annotation Pill
          const pillText = sc.pillText || edge.label;
          const pillW = Math.max(92, Math.min(200, pillText.length * 9 + 24));
          const pillH = 26;
          const box = placePillCollisionFree(edge.pillAnchor, pillW, pillH, placedPills);
          placedPills.push(box);

          gPills.appendChild(
            el('rect', {
              x: box.x,
              y: box.y,
              width: box.w,
              height: box.h,
              rx: 13,
              fill: '#1E4D5C',
            })
          );
          gPills.appendChild(
            el('text', {
              x: box.x + box.w / 2,
              y: box.y + 17,
              'text-anchor': 'middle',
              fill: '#FFFFFF',
              'font-size': 11.5,
              'font-weight': 700,
            }, pillText)
          );
        }

        // Dedicated Bottom Explanation Callout Band (zero overlap with graph)
        const band = motion.canvas.calloutBand;
        gPills.appendChild(
          el('rect', {
            x: band.x,
            y: band.y,
            width: band.width,
            height: band.height,
            rx: 10,
            fill: '#FFFFFF',
            stroke: '#1E4D5C',
            'stroke-width': 1.8,
          })
        );
        gPills.appendChild(
          el('rect', {
            x: band.x,
            y: band.y,
            width: 8,
            height: band.height,
            rx: 4,
            fill: '#1E4D5C',
          })
        );
        gPills.appendChild(
          el('text', {
            x: band.x + 24,
            y: band.y + 34,
            fill: '#1E4D5C',
            'font-size': 14.5,
            'font-weight': 700,
          }, sc.calloutTitle)
        );
        const bodyText = String(sc.calloutBody || '');
        const line1 = bodyText.slice(0, 86);
        const line2 = bodyText.slice(86, 172);
        gPills.appendChild(
          el('text', { x: band.x + 24, y: band.y + 66, fill: '#1C252C', 'font-size': 13 }, line1)
        );
        if (line2) {
          gPills.appendChild(
            el('text', { x: band.x + 24, y: band.y + 90, fill: '#5A6772', 'font-size': 12.5 }, line2)
          );
        }

        // Sync chapter tabs, counter, and highlighted source code lines
        document.querySelectorAll('.chapter-tab').forEach((btn, idx) => {
          const active = idx === currentScene;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        const counterEl = document.getElementById('motion-scene-counter');
        if (counterEl) {
          counterEl.textContent = DATA.labels.sceneLabel + ' ' + (currentScene + 1) + ' / ' + motion.scenes.length;
        }
        const [fStart, fEnd] = Array.isArray(sc.focusLines) ? sc.focusLines : [1, 1];
        document.querySelectorAll('.code-row').forEach((row) => {
          const ln = Number(row.getAttribute('data-line') || 0);
          row.classList.toggle('is-focus', ln >= fStart && ln <= fEnd);
        });
      }

      const playBtn = document.getElementById('motion-play-btn');
      function stopPlay() {
        if (timerId) {
          clearInterval(timerId);
          timerId = null;
        }
        if (playBtn) playBtn.textContent = DATA.labels.play;
      }
      function togglePlay() {
        if (timerId) {
          stopPlay();
          return;
        }
        if (playBtn) playBtn.textContent = DATA.labels.pause;
        timerId = setInterval(() => renderScene(currentScene + 1), 3200);
      }

      playBtn?.addEventListener('click', togglePlay);
      document.getElementById('motion-prev-btn')?.addEventListener('click', () => {
        stopPlay();
        renderScene(currentScene - 1);
      });
      document.getElementById('motion-next-btn')?.addEventListener('click', () => {
        stopPlay();
        renderScene(currentScene + 1);
      });
      document.querySelectorAll('.chapter-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          stopPlay();
          renderScene(Number(btn.getAttribute('data-scene-index') || 0));
        });
      });

      const vscodeApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;

      function triggerDownloadMotion() {
        if (vscodeApi) {
          vscodeApi.postMessage({ type: 'exportMotionJson' });
          return;
        }
        const blob = new Blob([JSON.stringify(motion, null, 2) + '\\n'], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = DATA.motionFilename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      document.getElementById('download-motion-btn')?.addEventListener('click', triggerDownloadMotion);
      document.getElementById('export-motion-btn')?.addEventListener('click', triggerDownloadMotion);
      document.getElementById('print-pdf-btn')?.addEventListener('click', () => {
        if (vscodeApi) {
          vscodeApi.postMessage({ type: 'exportPdf' });
          return;
        }
        window.print();
      });

      const exportStatus = document.getElementById('export-status-text');
      const setExportStatus = (msg) => {
        if (exportStatus) exportStatus.textContent = String(msg || '');
      };

      document.getElementById('copy-export-cmd-btn')?.addEventListener('click', async () => {
        if (vscodeApi) {
          vscodeApi.postMessage({ type: 'copyCommand', text: DATA.exportCmdSnippet });
          setExportStatus(DATA.labels.copiedToast);
          return;
        }
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(DATA.exportCmdSnippet);
          }
          setExportStatus(DATA.labels.copiedToast);
        } catch {
          setExportStatus(DATA.exportCmdSnippet);
        }
      });

      // 16:9 Slide Mode Overlay
      const slideOverlay = document.getElementById('slide-mode-overlay');
      const slideBadge = document.getElementById('slide-stage-badge');
      const slideTitle = document.getElementById('slide-stage-title');
      const slideBody = document.getElementById('slide-stage-body');
      const slideCounter = document.getElementById('slide-stage-counter');
      let slideIdx = 0;

      function renderOverlaySlide(idx) {
        const list = DATA.slides || [];
        if (!list.length) return;
        slideIdx = ((idx % list.length) + list.length) % list.length;
        const cur = list[slideIdx];
        if (slideBadge) slideBadge.textContent = cur.badge || '';
        if (slideTitle) slideTitle.textContent = cur.title || '';
        if (slideBody) slideBody.textContent = cur.body || '';
        if (slideCounter) slideCounter.textContent = (slideIdx + 1) + ' / ' + list.length;
      }

      function setSlideOverlay(open) {
        if (!slideOverlay) return;
        slideOverlay.classList.toggle('is-open', open);
        slideOverlay.setAttribute('aria-hidden', open ? 'false' : 'true');
        if (open) renderOverlaySlide(slideIdx);
      }

      document.getElementById('toggle-slide-mode-btn')?.addEventListener('click', () => setSlideOverlay(true));
      document.getElementById('slide-overlay-close')?.addEventListener('click', () => setSlideOverlay(false));
      document.getElementById('slide-overlay-prev')?.addEventListener('click', () => renderOverlaySlide(slideIdx - 1));
      document.getElementById('slide-overlay-next')?.addEventListener('click', () => renderOverlaySlide(slideIdx + 1));
      document.addEventListener('keydown', (ev) => {
        if (!slideOverlay || !slideOverlay.classList.contains('is-open')) return;
        if (ev.key === 'Escape') setSlideOverlay(false);
        else if (ev.key === 'ArrowRight' || ev.key === ' ') { ev.preventDefault(); renderOverlaySlide(slideIdx + 1); }
        else if (ev.key === 'ArrowLeft') { ev.preventDefault(); renderOverlaySlide(slideIdx - 1); }
      });

      // SVG -> Canvas -> MediaRecorder Video Exporter (WebM / MP4)
      const recordBtn = document.getElementById('record-video-btn');
      let isRecording = false;
      recordBtn?.addEventListener('click', async () => {
        if (isRecording) return;
        const svgEl = document.getElementById('crossea-motion-svg');
        if (!svgEl || typeof MediaRecorder === 'undefined') {
          setExportStatus(DATA.labels.videoUnsupported);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = 960;
        canvas.height = 540;
        const ctx = canvas.getContext('2d');
        if (!ctx || typeof canvas.captureStream !== 'function') {
          setExportStatus(DATA.labels.videoUnsupported);
          return;
        }
        const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(
          (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
        ) || '';
        const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
        isRecording = true;
        stopPlay();
        recordBtn.textContent = DATA.labels.recordingVideo;
        setExportStatus(DATA.labels.recordingVideo);
        try {
          const stream = canvas.captureStream(30);
          const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
          const chunks = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          const done = new Promise((resolve) => { recorder.onstop = resolve; });
          recorder.start();
          const serializer = new XMLSerializer();
          const docCss = Array.from(document.querySelectorAll('style'))
            .map((el) => el.textContent || '')
            .join('\n');
          for (let sIdx = 0; sIdx < motion.scenes.length; sIdx += 1) {
            renderScene(sIdx);
            const svgClone = svgEl.cloneNode(true);
            svgClone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            if (docCss) {
              const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
              styleEl.textContent = docCss;
              svgClone.insertBefore(styleEl, svgClone.firstChild);
            }
            const svgStr = serializer.serializeToString(svgClone);
            const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
            await new Promise((resolve) => {
              const img = new Image();
              img.onload = () => {
                ctx.fillStyle = '#FAF9F6';
                ctx.fillRect(0, 0, 960, 540);
                ctx.drawImage(img, 0, 0, 960, 540);
                setTimeout(resolve, 900);
              };
              img.onerror = () => resolve();
              img.src = dataUrl;
            });
          }
          recorder.stop();
          await done;
          const videoBlob = new Blob(chunks, { type: mime || 'video/webm' });
          const url = URL.createObjectURL(videoBlob);
          const a = document.createElement('a');
          a.href = url;
          a.download = DATA.videoBaseFilename + '.' + ext;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          setExportStatus(DATA.labels.videoSaved + ' (.' + ext + ')');
        } catch {
          setExportStatus(DATA.labels.videoUnsupported);
        } finally {
          isRecording = false;
          recordBtn.textContent = DATA.labels.recordVideo;
        }
      });

      const solved = new Set();
      function updateScore() {
        const scoreEl = document.getElementById('quiz-score-pill');
        if (scoreEl) {
          scoreEl.textContent = DATA.labels.scoreLabel + ': ' + solved.size + ' / ' + DATA.quizItems.length;
        }
      }

      document.querySelectorAll('[data-quiz-check]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-quiz-check') || 0);
          const item = DATA.quizItems[idx];
          const fb = document.getElementById('quiz-fb-' + idx);
          const checked = document.querySelector('input[name="quiz_' + idx + '"]:checked');
          if (!item || !fb) return;
          if (!checked) {
            fb.className = 'quiz-feedback is-err';
            fb.textContent = DATA.labels.incorrect + ' ' + item.explanation;
            return;
          }
          const picked = Number(checked.value);
          if (picked === item.correctIndex) {
            solved.add(idx);
            fb.className = 'quiz-feedback is-ok';
            fb.textContent = DATA.labels.correct + ' ' + item.explanation;
          } else {
            solved.delete(idx);
            fb.className = 'quiz-feedback is-err';
            fb.textContent = DATA.labels.incorrect + ' ' + item.explanation;
          }
          updateScore();
          if (vscodeApi) {
            const missedTopics = DATA.quizItems
              .map((q, qIdx) => (solved.has(qIdx) ? null : String(q.topic || q.question || ('Q' + (qIdx + 1))).slice(0, 60)))
              .filter(Boolean);
            vscodeApi.postMessage({
              type: 'quizProgress',
              slug: DATA.videoBaseFilename || 'training',
              solvedCount: solved.size,
              totalCount: DATA.quizItems.length,
              missedTopics,
            });
          }
        });
      });

      document.querySelectorAll('[data-lc-tab]').forEach((tab) => {
        tab.addEventListener('click', () => {
          const targetId = tab.getAttribute('data-lc-tab');
          document.querySelectorAll('[data-lc-tab]').forEach((t) => {
            const active = t.getAttribute('data-lc-tab') === targetId;
            t.classList.toggle('is-active', active);
            t.setAttribute('aria-selected', active ? 'true' : 'false');
          });
          document.querySelectorAll('[data-lc-panel]').forEach((p) => {
            p.classList.toggle('is-active', p.getAttribute('data-lc-panel') === targetId);
          });
        });
      });

      renderScene(0);
    })();
  </script>
</body>
</html>`;
}

/**
 * Generate BOTH a self-contained Code Explanation HTML Document (with embedded
 * Collision-Free Crossea Motion SVG Player, line-by-line guide, glossary & 5-question quiz)
 * AND a valid Crossea Motion DSL v2.0 Video JSON (`.motion.json`) for any source code file.
 *
 * @param {object} params
 * @param {string} params.filename
 * @param {string} params.code
 * @param {string} [params.language]
 * @param {string} [params.level]
 * @param {string} [params.locale]
 * @param {string} [params.projectName]
 * @param {string} [params.nonce]
 */
function generateTrainingPack({
  filename = 'source.js',
  code = '',
  language = '',
  level = 'beginner',
  focus = 'all',
  locale = 'ja',
  projectName = 'Workspace',
  nonce,
} = {}) {
  const safeLevel = normalizeTrainingLevel(level, 'beginner');
  const safeFocus = normalizeTrainingFocus(focus, 'all');
  const { locale: activeLocale, s } = getDocStrings(locale);
  const analysis = analyzeCodeStructure({ filename, code, language });
  const slug = toSafeSlug(analysis.filename);

  const motionJson = buildCollisionFreeMotionDsl({
    analysis,
    level: safeLevel,
    locale: activeLocale,
    projectName,
    strings: s,
  });

  const walkthroughBlocks = buildWalkthroughBlocks(analysis, safeLevel, s);
  const glossaryItems = buildGlossaryItems(analysis, s);
  const quizItems = buildQuizItems(analysis, s, activeLocale);
  const programTheory = buildProgramTheoryAndPractice({ analysis, code, level: safeLevel, locale: activeLocale });
  const functionDeepDives = buildFunctionDeepDives({ analysis, code, level: safeLevel, locale: activeLocale });
  const lifecyclePlaybook = buildLifecyclePlaybook({ analysis, locale: activeLocale });
  const responseProtocol = buildTrainingResponseProtocol(safeLevel, activeLocale);
  const focusSpotlight = buildFocusSpotlight({
    focus: safeFocus,
    filename: analysis.filename,
    imports: analysis.imports,
    level: safeLevel,
    locale: activeLocale,
  });

  const htmlContent = renderTrainingHtml({
    analysis,
    motionJson,
    walkthroughBlocks,
    glossaryItems,
    quizItems,
    programTheory,
    functionDeepDives,
    lifecyclePlaybook,
    focusSpotlight,
    level: safeLevel,
    locale: activeLocale,
    projectName,
    strings: s,
    nonce,
  });

  return {
    slug,
    focus: safeFocus,
    focusSpotlight,
    htmlFilename: `${slug}.training.html`,
    motionJsonFilename: `${slug}.motion.json`,
    motionJson,
    htmlContent,
    walkthroughBlocks,
    glossaryItems,
    quizItems,
    programTheory,
    functionDeepDives,
    lifecyclePlaybook,
    responseProtocol,
    codeSnippet: analysis.lines.slice(0, 250).join('\n'),
    summary: {
      filename: analysis.filename,
      language: analysis.language,
      languageLabel: analysis.languageLabel,
      level: safeLevel,
      focus: safeFocus,
      locale: activeLocale,
      lineCount: analysis.lineCount,
      importCount: analysis.imports.length,
      symbolCount: analysis.symbols.length,
      controlFlowCount: analysis.controlFlow.length,
      ioCallCount: analysis.ioCalls.length,
      sceneCount: motionJson.scenes.length,
      glossaryCount: glossaryItems.length,
      quizCount: quizItems.length,
      theoryPillarCount: programTheory.pillars.length,
      functionDeepDiveCount: functionDeepDives.length,
      lifecyclePhaseCount: lifecyclePlaybook.length,
      concepts: analysis.concepts,
    },
  };
}

/**
 * Optional best-effort Hub cloud enrichment for Training Mode (gracefully returns null when offline/unconfigured).
 */
async function fetchCloudTrainingEnrichment({
  hubOrigin,
  apiKey,
  filename,
  code,
  language,
  level = 'beginner',
  locale = 'ja',
  fetchImpl = globalThis.fetch,
} = {}) {
  const token = String(apiKey || '').trim();
  if (!token || (!token.startsWith('tdc_live_') && !token.startsWith('tdc_oat_')) || typeof fetchImpl !== 'function') {
    return null;
  }
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin || ''}/v1/ide-on/mcp`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(`${safeOrigin}/api/v1/ide-on/training/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        filename: path.basename(String(filename || 'source.txt')),
        code: redactSecretsZdr(String(code || '')).slice(0, 60_000),
        language: detectLanguage(filename, language),
        level: normalizeTrainingLevel(level, 'beginner'),
        locale: resolveLocale(locale),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  VALID_TRAINING_LEVELS,
  normalizeTrainingLevel,
  detectLanguage,
  redactSecretsZdr,
  analyzeCodeStructure,
  generateTrainingPack,
  fetchCloudTrainingEnrichment,
};
