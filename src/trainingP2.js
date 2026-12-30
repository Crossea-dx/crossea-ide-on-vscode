'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\trainingP2.js
/// 役割: Training Mode P2 ローカル＆クラウド連携モジュール（Diff 学習モード・プロジェクト横断オンボーディング教科書・学習進捗トラッカー・Chirp 3: HD 音声ナレーション連携）
/// 主要定義: generateLocalDiffTrainingPack, generateLocalOnboardingGuide, summarizeLearningProgress, callHubTrainingP2Api
/*** 重要要件・データ連動・セキュリティ制約: Zero-Secret / ZDR 強制マスク / 信頼オリジン検証(SSRF防止) / XSSエスケープ厳守 ***/

const { resolveLocale } = require('./i18n');
const { isCrosseaBearerToken, resolveTrustedEndpoint } = require('./core');
const { redactSecretsZdr } = require('./trainingGenerator');

const TRAINING_P2_VERSION = '1.6.12';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function slugifyId(raw, fallback = 'training') {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || fallback;
}

const DIFF_RISK_SPECS = [
  {
    id: 'security_auth',
    re: /\b(auth|token|jwt|oauth|secret|password|rbac|permission|cors|csrf|sanitize|escape|rules)\b/i,
    ja: '認証・権限・セキュリティ境界の変更',
    en: 'Authentication, RBAC, or security boundary change',
  },
  {
    id: 'database_schema',
    re: /\b(sql|select|insert|update|delete|drop|alter|migration|firestore|schema|table|index)\b/i,
    ja: 'データベース・スキーマ・永続化の変更',
    en: 'Database schema, query, or persistence change',
  },
  {
    id: 'api_contract',
    re: /\b(route|router|endpoint|api|post|put|get|delete|schema|payload|status_code|http)\b/i,
    ja: 'API 契約・入出力インターフェースの変更',
    en: 'API contract or request/response interface change',
  },
  {
    id: 'async_concurrency',
    re: /\b(async|await|promise|lock|mutex|transaction|timeout|retry|race|queue)\b/i,
    ja: '非同期処理・排他制御・タイムアウトの変更',
    en: 'Async execution, locking, or timeout handling change',
  },
  {
    id: 'tests_verification',
    re: /\b(test_|assert|expect|describe|pytest|vitest|mock)\b/i,
    ja: '自動テスト・検証カバレッジの変更',
    en: 'Automated test and verification coverage change',
  },
];

function parseUnifiedDiff(diffText) {
  const files = [];
  let cur = null;
  let totalAdded = 0;
  let totalRemoved = 0;

  for (const rawLine of String(diffText || '').split(/\r?\n/)) {
    if (rawLine.startsWith('diff --git ')) {
      const parts = rawLine.split(/\s+/);
      const fpath = parts.length >= 4 ? parts[parts.length - 1].replace(/^b\//, '') : 'changed-file';
      cur = { file: fpath, added: [], removed: [], hunks: 0 };
      files.push(cur);
    } else if (rawLine.startsWith('+++ ') && !rawLine.startsWith('+++ /dev/null')) {
      const fpath = rawLine.slice(4).trim().replace(/^b\//, '');
      if (!cur) {
        cur = { file: fpath || 'patch', added: [], removed: [], hunks: 0 };
        files.push(cur);
      } else if (fpath) {
        cur.file = fpath;
      }
    } else if (rawLine.startsWith('@@')) {
      if (!cur) {
        cur = { file: 'patch', added: [], removed: [], hunks: 0 };
        files.push(cur);
      }
      cur.hunks += 1;
    } else if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
      if (!cur) {
        cur = { file: 'patch', added: [], removed: [], hunks: 1 };
        files.push(cur);
      }
      cur.added.push(rawLine.slice(1));
      totalAdded += 1;
    } else if (rawLine.startsWith('-') && !rawLine.startsWith('---')) {
      if (!cur) {
        cur = { file: 'patch', added: [], removed: [], hunks: 1 };
        files.push(cur);
      }
      cur.removed.push(rawLine.slice(1));
      totalRemoved += 1;
    }
  }
  return { files: files.slice(0, 30), fileCount: files.length, totalAdded, totalRemoved };
}

function generateLocalDiffTrainingPack({
  diffText = '',
  title = '',
  projectName = 'Workspace',
  level = 'beginner',
  focus = 'qa_security',
  locale = 'ja',
} = {}) {
  const activeLocale = resolveLocale(locale);
  const isJa = activeLocale === 'ja';
  const safeDiff = redactSecretsZdr(String(diffText || '').trim());
  const parsed = parseUnifiedDiff(safeDiff);
  const cleanProj = redactSecretsZdr(String(projectName || 'Workspace').trim()) || 'Workspace';
  const cleanTitle =
    redactSecretsZdr(String(title || '').trim()) ||
    (isJa ? `${cleanProj} — Diff 学習・変更レビュー解説` : `${cleanProj} — Diff Learning & Review Guide`);
  const slug = slugifyId(title || cleanProj, 'diff-review');

  const riskTags = DIFF_RISK_SPECS.filter((s) => s.re.test(safeDiff)).map((s) => ({
    id: s.id,
    label: isJa ? s.ja : s.en,
  }));
  if (riskTags.length === 0) {
    riskTags.push({
      id: 'logic_refactor',
      label: isJa ? 'ロジック・機能実装の変更' : 'Logic or feature implementation change',
    });
  }

  const reviewChecks = isJa
    ? [
        '変更前の挙動で何が不足／危険だったかを説明できるか（Before → After の因果）',
        '追加・削除された行に未処理のエラーパス、境界値バグ、秘匿情報露出がないか',
        '変更ファイルに対応する自動テストが追加・更新され、既存機能を壊していないか',
      ]
    : [
        'Can you explain what was missing or risky before this change (Before -> After rationale)?',
        'Are there any unhandled error paths, edge cases, or exposed secrets in added/removed lines?',
        'Do automated tests cover the changed behavior without regressing existing paths?',
      ];

  const motionNodes = [
    { id: 'diff_before', kind: 'input', label: isJa ? '1. 変更前 (Before)' : '1. Before Patch', sublabel: `-${parsed.totalRemoved} lines`, subtitle: `-${parsed.totalRemoved} lines`, stageColumn: 0, stageRow: 0, x: 40, y: 115, width: 200, height: 84 },
    { id: 'diff_risk', kind: 'validate', label: isJa ? '2. 影響・リスク判定' : '2. Risk & Impact', sublabel: riskTags[0].label.slice(0, 28), subtitle: riskTags[0].label.slice(0, 28), stageColumn: 1, stageRow: 0, x: 280, y: 115, width: 200, height: 84 },
    { id: 'diff_after', kind: 'process', label: isJa ? '3. 変更後 (After)' : '3. After Patch', sublabel: `+${parsed.totalAdded} / ${parsed.fileCount} files`, subtitle: `+${parsed.totalAdded} / ${parsed.fileCount} files`, stageColumn: 2, stageRow: 0, x: 520, y: 115, width: 200, height: 84 },
    { id: 'diff_verify', kind: 'output', label: isJa ? '4. レビュー＆テスト承認' : '4. Review & Test Gate', sublabel: '3 Checks + Quiz', subtitle: '3 Checks + Quiz', stageColumn: 3, stageRow: 0, x: 760, y: 115, width: 200, height: 84 },
  ];
  const motionEdges = [
    { id: 'de_1', from: 'diff_before', to: 'diff_risk', kind: 'flow', label: isJa ? '削除行検査' : 'Audit removals', payloadLabel: isJa ? '削除行検査' : 'Audit removals' },
    { id: 'de_2', from: 'diff_risk', to: 'diff_after', kind: 'flow', label: isJa ? '変更意図適用' : 'Apply intent', payloadLabel: isJa ? '変更意図適用' : 'Apply intent' },
    { id: 'de_3', from: 'diff_after', to: 'diff_verify', kind: 'flow', label: isJa ? '回帰テスト' : 'Regression gate', payloadLabel: isJa ? '回帰テスト' : 'Regression gate' },
  ];
  const motionJson = {
    schemaVersion: '2.0',
    explainerId: `diff-training-${slug}`,
    projectName: cleanProj,
    diagramType: 'diff_review',
    locale: activeLocale,
    layoutPolicy: { collisionFree: true, collisionFreeCorridors: true, layerOrder: ['background', 'corridors', 'edges', 'nodes', 'pills'] },
    graph: {
      summary: `${cleanTitle}: ${parsed.fileCount} files (+${parsed.totalAdded}/-${parsed.totalRemoved})`,
      nodes: motionNodes,
      edges: motionEdges,
    },
    scenes: motionNodes.map((n, idx) => ({
      id: `scene_${idx + 1}`,
      sceneId: `scene-${idx + 1}`,
      title: n.label,
      stageTag: `STEP ${idx + 1}`,
      caption: `${n.label} (${n.sublabel})`,
      durationSec: 4,
      durationMs: 4000,
      activeNodeIds: [n.id],
      activeEdgeIds: idx > 0 ? [motionEdges[idx - 1].id] : [],
      beats: [{ beatId: `db-${idx + 1}`, label: n.sublabel }],
    })),
  };

  const fileRows = parsed.files
    .map(
      (f) =>
        `<tr><td><code>${escapeHtml(f.file)}</code></td><td style="color:#15803d">+${f.added.length}</td><td style="color:#b91c1c">-${f.removed.length}</td><td>${f.hunks}</td></tr>`
    )
    .join('');

  const htmlContent = `<!DOCTYPE html>
<html lang="${escapeHtml(activeLocale)}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<title>${escapeHtml(cleanTitle)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background:#faf9f6; color:#1c252c; margin:0; padding:26px; line-height:1.65; }
  .wrap { max-width:960px; margin:0 auto; }
  .hero { background:#1e4d5c; color:#fff; padding:22px 26px; border-radius:14px; margin-bottom:18px; }
  .card { background:#fff; border:1px solid #ded9ce; border-radius:12px; padding:18px 22px; margin-bottom:16px; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { border-bottom:1px solid #e5e7eb; padding:8px; text-align:left; }
  pre { background:#0f172a; color:#e2e8f0; padding:14px; border-radius:10px; overflow:auto; font-size:12px; max-height:360px; }
</style>
</head>
<body>
<div class="wrap">
  <header class="hero">
    <div>Crossea IDE-ON v${TRAINING_P2_VERSION} · Diff Learning Mode (${escapeHtml(level)})</div>
    <h1>${escapeHtml(cleanTitle)}</h1>
    <div>${parsed.fileCount} files · +${parsed.totalAdded} / -${parsed.totalRemoved} lines · Zero-Secret ZDR</div>
  </header>
  <section class="card">
    <h2>${escapeHtml(isJa ? '1. 変更リスク・影響ファイル一覧' : '1. Change Risks & Impacted Files')}</h2>
    <p>${riskTags.map((r) => `<strong>[${escapeHtml(r.label)}]</strong>`).join(' ')}</p>
    <table><thead><tr><th>File</th><th>Added</th><th>Removed</th><th>Hunks</th></tr></thead><tbody>${fileRows}</tbody></table>
  </section>
  <section class="card">
    <h2>${escapeHtml(isJa ? '2. マージ前 3 点レビュー確認リスト' : '2. Pre-Merge 3-Point Review Checklist')}</h2>
    <ol>${reviewChecks.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ol>
  </section>
  <section class="card">
    <h2>${escapeHtml(isJa ? '3. 対象 Diff 抜粋（ZDR 秘匿マスク済）' : '3. Redacted Diff Excerpt (ZDR)')}</h2>
    <pre>${escapeHtml(safeDiff.slice(0, 12000))}</pre>
  </section>
</div>
</body>
</html>`;

  return {
    ok: true,
    version: TRAINING_P2_VERSION,
    mode: 'diff_learning',
    slug,
    projectName: cleanProj,
    title: cleanTitle,
    level,
    focus,
    locale: activeLocale,
    summary: {
      filename: cleanTitle,
      fileCount: parsed.fileCount,
      totalAdded: parsed.totalAdded,
      totalRemoved: parsed.totalRemoved,
      riskTags,
      language: 'diff',
      languageLabel: 'Git Diff',
      level,
      focus,
      locale: activeLocale,
    },
    reviewChecks,
    sections: [
      {
        heading: isJa ? '1. 変更サマリー＆リスク領域' : '1. Change Summary & Risk Areas',
        body: `${parsed.fileCount} files (+${parsed.totalAdded} / -${parsed.totalRemoved})`,
        bullets: riskTags.map((r) => r.label),
      },
      {
        heading: isJa ? '2. マージ前 3 点チェック' : '2. Pre-Merge 3-Point Checklist',
        body: '',
        bullets: reviewChecks,
      },
    ],
    htmlFilename: `${slug}.diff-training.html`,
    motionJsonFilename: `${slug}.diff-training.motion.json`,
    htmlContent,
    motionJson,
  };
}

function classifyRepoLayer(filepath) {
  const low = String(filepath || '').toLowerCase();
  if (/test|spec|__tests__/.test(low)) return 'Tests & QA';
  if (/route|router|controller|api\/|endpoint|handler/.test(low)) return 'API & Routes';
  if (/db|schema|migration|model|store|firestore|sql/.test(low)) return 'Data & Persistence';
  if (/web\/|ui\/|component|page|sidebar|html|css|view/.test(low)) return 'UI & Frontend';
  if (/docker|cloudbuild|workflow|ci|security|auth|rules|config/.test(low)) return 'Infra, Auth & Security';
  return 'Core Domain Logic';
}

function generateLocalOnboardingGuide({
  projectName = 'Team Project',
  files = [],
  repoSummary = '',
  gitRepoUrl = '',
  gitDefaultBranch = 'main',
  driveRootFolder = '',
  teamId = '',
  level = 'new_hire',
  focus = 'all',
  locale = 'ja',
} = {}) {
  const activeLocale = resolveLocale(locale);
  const isJa = activeLocale === 'ja';
  const cleanProj = redactSecretsZdr(String(projectName || 'Team Project').trim()) || 'Team Project';
  const safeSummary = redactSecretsZdr(String(repoSummary || '').trim());
  const slug = slugifyId(cleanProj, 'onboarding');
  const layerPriority = {
    'Infra, Auth & Security': 1,
    'API & Routes': 2,
    'Core Domain Logic': 3,
    'Data & Persistence': 4,
    'UI & Frontend': 5,
    'Tests & QA': 6,
  };

  const readingOrder = (Array.isArray(files) ? files : [])
    .slice(0, 20)
    .map((f) => {
      const p = redactSecretsZdr(String(f?.path || f?.filename || '').trim());
      if (!p) return null;
      const layer = String(f?.layer || '').trim() || classifyRepoLayer(p);
      const summary = redactSecretsZdr(String(f?.summary || '').trim()) || layer;
      return { path: p, layer, summary };
    })
    .filter(Boolean)
    .sort((a, b) => (layerPriority[a.layer] || 9) - (layerPriority[b.layer] || 9) || a.path.localeCompare(b.path));

  const day1Checklist = [];
  if (gitRepoUrl) {
    day1Checklist.push(
      isJa
        ? `Git クローン＆作業ブランチ作成: git clone ${gitRepoUrl} → git checkout -b feat/<your-id>/${slug} origin/${gitDefaultBranch || 'main'}`
        : `Clone & branch: git clone ${gitRepoUrl} -> git checkout -b feat/<your-id>/${slug} origin/${gitDefaultBranch || 'main'}`
    );
  }
  if (driveRootFolder) {
    day1Checklist.push(
      isJa
        ? `Google Drive 共有フォルダ「${driveRootFolder}」から .env.example と設計資料を取得（生シークレットはローカル .env のみ）`
        : `Fetch .env.example and design assets from Google Drive "${driveRootFolder}" (secrets stay in local .env only)`
    );
  }
  day1Checklist.push(
    isJa
      ? '依存パッケージ導入・既存自動テストを 1 回実行して Green ベースラインを確認'
      : 'Install dependencies and run automated tests once to verify a green baseline',
    isJa
      ? '最初の PR は小さな改善から作成し、Diff 学習モードで変更意図を自己レビュー'
      : 'Open a small first PR and self-review with Diff Learning Mode'
  );

  const motionNodes = [
    { id: 'onb_setup', kind: 'input', label: isJa ? '1. Day-1 環境構築' : '1. Day-1 Setup', sublabel: gitDefaultBranch || 'main', subtitle: gitDefaultBranch || 'main', stageColumn: 0, stageRow: 0, x: 40, y: 115, width: 200, height: 84 },
    { id: 'onb_map', kind: 'process', label: isJa ? '2. 全体構造＆層理解' : '2. Repo Map', sublabel: `${readingOrder.length} key files`, subtitle: `${readingOrder.length} key files`, stageColumn: 1, stageRow: 0, x: 280, y: 115, width: 200, height: 84 },
    { id: 'onb_pr', kind: 'validate', label: isJa ? '3. 最初の安全な PR' : '3. First Safe PR', sublabel: 'Branch + Tests', subtitle: 'Branch + Tests', stageColumn: 2, stageRow: 0, x: 520, y: 115, width: 200, height: 84 },
    { id: 'onb_ship', kind: 'output', label: isJa ? '4. レビュー＆チーム合流' : '4. Review & Ship', sublabel: teamId || 'Team Ready', subtitle: teamId || 'Team Ready', stageColumn: 3, stageRow: 0, x: 760, y: 115, width: 200, height: 84 },
  ];
  const motionEdges = [
    { id: 'oe_1', from: 'onb_setup', to: 'onb_map', kind: 'flow', label: isJa ? 'Greenテスト確認' : 'Green tests', payloadLabel: isJa ? 'Greenテスト確認' : 'Green tests' },
    { id: 'oe_2', from: 'onb_map', to: 'onb_pr', kind: 'flow', label: isJa ? '優先順に読解' : 'Top-down read', payloadLabel: isJa ? '優先順に読解' : 'Top-down read' },
    { id: 'oe_3', from: 'onb_pr', to: 'onb_ship', kind: 'flow', label: isJa ? 'Diff確認・承認' : 'Diff & HITL', payloadLabel: isJa ? 'Diff確認・承認' : 'Diff & HITL' },
  ];
  const motionJson = {
    schemaVersion: '2.0',
    explainerId: `onboarding-${slug}`,
    projectName: cleanProj,
    diagramType: 'onboarding_map',
    locale: activeLocale,
    layoutPolicy: { collisionFree: true, collisionFreeCorridors: true, layerOrder: ['background', 'corridors', 'edges', 'nodes', 'pills'] },
    graph: {
      summary: `${cleanProj} Onboarding Guide (${readingOrder.length} files)`,
      nodes: motionNodes,
      edges: motionEdges,
    },
    scenes: motionNodes.map((n, idx) => ({
      id: `scene_${idx + 1}`,
      sceneId: `scene-${idx + 1}`,
      title: n.label,
      stageTag: `DAY-1 STEP ${idx + 1}`,
      caption: `${n.label} (${n.sublabel})`,
      durationSec: 4,
      durationMs: 4000,
      activeNodeIds: [n.id],
      activeEdgeIds: idx > 0 ? [motionEdges[idx - 1].id] : [],
      beats: [{ beatId: `ob-${idx + 1}`, label: n.sublabel }],
    })),
  };

  const rowsHtml = readingOrder
    .map(
      (r, idx) =>
        `<tr><td>${idx + 1}</td><td><strong>${escapeHtml(r.layer)}</strong></td><td><code>${escapeHtml(r.path)}</code></td><td>${escapeHtml(r.summary)}</td></tr>`
    )
    .join('');

  const htmlContent = `<!DOCTYPE html>
<html lang="${escapeHtml(activeLocale)}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<title>${escapeHtml(cleanProj)} — ${escapeHtml(isJa ? 'オンボーディング教科書' : 'Onboarding Textbook')}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background:#faf9f6; color:#1c252c; margin:0; padding:26px; line-height:1.65; }
  .wrap { max-width:980px; margin:0 auto; }
  .hero { background:#1e4d5c; color:#fff; padding:22px 26px; border-radius:14px; margin-bottom:18px; }
  .card { background:#fff; border:1px solid #ded9ce; border-radius:12px; padding:18px 22px; margin-bottom:16px; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { border-bottom:1px solid #e5e7eb; padding:8px; text-align:left; }
</style>
</head>
<body>
<div class="wrap">
  <header class="hero">
    <div>Crossea IDE-ON v${TRAINING_P2_VERSION} · Project Onboarding Textbook (${escapeHtml(level)})</div>
    <h1>${escapeHtml(cleanProj)}</h1>
    <div>${escapeHtml(safeSummary || (isJa ? '新メンバー向けアーキテクチャ＆Day-1 立ち上げガイド' : 'Architecture & Day-1 Ramp-Up Guide'))}</div>
  </header>
  <section class="card">
    <h2>${escapeHtml(isJa ? '1. Day-1 セットアップ＆初 PR チェックリスト' : '1. Day-1 Setup & First PR Checklist')}</h2>
    <ol>${day1Checklist.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
  </section>
  <section class="card">
    <h2>${escapeHtml(isJa ? '2. 優先ファイル読解マップ（トップダウン順）' : '2. Prioritized Codebase Reading Order')}</h2>
    <table><thead><tr><th>#</th><th>Layer</th><th>Path</th><th>Summary</th></tr></thead><tbody>${rowsHtml}</tbody></table>
  </section>
</div>
</body>
</html>`;

  return {
    ok: true,
    version: TRAINING_P2_VERSION,
    mode: 'project_onboarding',
    slug,
    projectName: cleanProj,
    level,
    focus,
    locale: activeLocale,
    readingOrder,
    day1Checklist,
    summary: {
      filename: `${cleanProj} (Onboarding Textbook)`,
      language: 'markdown',
      languageLabel: 'Onboarding Textbook',
      level,
      focus,
      locale: activeLocale,
    },
    sections: [
      { heading: isJa ? '1. Day-1 セットアップ手順' : '1. Day-1 Setup Steps', body: safeSummary, bullets: day1Checklist },
      {
        heading: isJa ? '2. 優先ファイル読解順' : '2. Prioritized Reading Order',
        body: `${readingOrder.length} files`,
        bullets: readingOrder.slice(0, 15).map((r) => `[${r.layer}] ${r.path}: ${r.summary}`),
      },
    ],
    htmlFilename: `${slug}.onboarding.html`,
    motionJsonFilename: `${slug}.onboarding.motion.json`,
    htmlContent,
    motionJson,
  };
}

function summarizeLearningProgress(progressData, locale = 'ja') {
  const isJa = resolveLocale(locale) === 'ja';
  const sessions = Array.isArray(progressData?.sessions) ? progressData.sessions : [];
  if (sessions.length === 0) {
    return {
      completedGuides: 0,
      avgAccuracyPct: 0,
      topWeakTopic: '',
      badgeText: '',
    };
  }
  const avgAccuracyPct = Math.round(
    sessions.reduce((acc, s) => acc + Number(s?.accuracyPct || 0), 0) / sessions.length
  );
  const weakObj = progressData?.weakTopics && typeof progressData.weakTopics === 'object' ? progressData.weakTopics : {};
  const sortedWeak = Object.entries(weakObj).sort((a, b) => Number(b[1]) - Number(a[1]));
  const topWeakTopic = sortedWeak.length > 0 ? String(sortedWeak[0][0]) : '';
  const badgeText = isJa
    ? `学習記録: ${sessions.length}件 · 正答率 ${avgAccuracyPct}%${topWeakTopic ? ` · 復習推奨: ${topWeakTopic}` : ''}`
    : `Progress: ${sessions.length} guides · Avg ${avgAccuracyPct}%${topWeakTopic ? ` · Review: ${topWeakTopic}` : ''}`;
  return {
    completedGuides: sessions.length,
    avgAccuracyPct,
    topWeakTopic,
    badgeText,
  };
}

async function callHubTrainingP2Api({
  hubOrigin,
  apiKey,
  endpointPath,
  payload,
  fetchImpl = globalThis.fetch,
  timeoutMs = 20000,
} = {}) {
  const rawOrigin = String(hubOrigin || '').trim();
  const trusted = resolveTrustedEndpoint(rawOrigin);
  if (!trusted || !trusted.hubOrigin) return { ok: false, error: 'untrusted_origin' };
  try {
    const reqHost = new URL(rawOrigin).hostname.toLowerCase();
    const safeHost = new URL(trusted.hubOrigin).hostname.toLowerCase();
    if (reqHost !== safeHost) return { ok: false, error: 'untrusted_origin' };
  } catch {
    return { ok: false, error: 'untrusted_origin' };
  }
  if (!isCrosseaBearerToken(apiKey)) return { ok: false, error: 'invalid_token' };
  if (typeof fetchImpl !== 'function') return { ok: false, error: 'fetch_unavailable' };
  const cleanPath = String(endpointPath || '').startsWith('/api/v1/ide-on/training/')
    ? String(endpointPath)
    : null;
  if (!cleanPath) return { ok: false, error: 'invalid_path' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${trusted.hubOrigin}${cleanPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${String(apiKey).trim()}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload || {}),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, error: String(data?.detail || `http_${res.status}`) };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  TRAINING_P2_VERSION,
  parseUnifiedDiff,
  generateLocalDiffTrainingPack,
  generateLocalOnboardingGuide,
  summarizeLearningProgress,
  callHubTrainingP2Api,
};
