'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\projectDetector.js
/// 役割: vscode-extension\src\projectDetector.js モジュール（担当領域: UI・画面描画・フロントエンド）
/// 主要定義: 関数/コンポーネント: detectProjectStack, detectWorkspaceProjectStack, scanDir
/*** 重要要件・データ連動・セキュリティ制約: XSS防止(エスケープ)およびAnti-AI-Slop/WCAG品質基準を遵守 ***/

const path = require('node:path');

const STACK_SPECS = {
  flutter: {
    stack: 'flutter',
    label: 'Flutter (iOS / Android)',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  },
  react_native: {
    stack: 'react_native',
    label: 'React Native / Expo',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  },
  android: {
    stack: 'android',
    label: 'Android (Kotlin / Compose)',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  },
  ios: {
    stack: 'ios',
    label: 'iOS (Swift / SwiftUI)',
    recommendedPreset: 'mobile_app',
    recommendedCourse: 'mobile_app_store_release',
  },
  native_game: {
    stack: 'native_game',
    label: 'C++ / C# / Game',
    recommendedPreset: 'native_game',
    recommendedCourse: 'native_systems_release',
  },
  web: {
    stack: 'web',
    label: 'Web / SaaS',
    recommendedPreset: 'web_craft',
    recommendedCourse: 'commercial_launch',
  },
};

const IGNORED_SCAN_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.dart_tool',
  'Pods',
  'DerivedData',
  'target',
  'bin',
  'obj',
  'Library',
  '.gradle',
  '__pycache__',
  '.venv',
  'venv',
]);

/**
 * Pure, testable workspace stack detector inspecting top-level/shallow file & folder names.
 * @param {string[]} fileNames
 * @returns {{ stack: string, label: string, recommendedPreset: string, recommendedCourse: string } | null}
 */
function detectProjectStack(fileNames) {
  if (!Array.isArray(fileNames) || fileNames.length === 0) {
    return null;
  }

  const normalizedPaths = [];
  const baseNames = new Set();
  const baseNamesLower = new Set();
  const segmentsLower = new Set();

  for (const raw of fileNames) {
    const clean = String(raw || '').trim().replaceAll('\\', '/').replace(/\/+$/, '');
    if (!clean) continue;
    normalizedPaths.push(clean);
    const parts = clean.split('/').filter(Boolean);
    for (const part of parts) {
      segmentsLower.add(part.toLowerCase());
    }
    const base = parts[parts.length - 1] || clean;
    baseNames.add(base);
    baseNamesLower.add(base.toLowerCase());
  }

  const hasExact = (name) => baseNamesLower.has(name.toLowerCase());
  const hasSegment = (name) => segmentsLower.has(name.toLowerCase());
  const hasSuffix = (suffix) => {
    const s = suffix.toLowerCase();
    for (const seg of segmentsLower) {
      if (seg.endsWith(s) && seg.length > s.length) return true;
    }
    return false;
  };
  const hasPrefix = (prefix) => {
    const p = prefix.toLowerCase();
    for (const b of baseNamesLower) {
      if (b.startsWith(p)) return true;
    }
    return false;
  };

  // 1. Flutter
  if (hasExact('pubspec.yaml')) {
    return { ...STACK_SPECS.flutter };
  }

  // 2. React Native / Expo
  if (
    hasExact('eas.json') ||
    hasExact('react-native.config.js') ||
    hasExact('react-native.config.ts') ||
    hasExact('app.json')
  ) {
    return { ...STACK_SPECS.react_native };
  }

  // 3. Android (Kotlin / Compose)
  if (hasExact('build.gradle.kts') || hasExact('AndroidManifest.xml')) {
    return { ...STACK_SPECS.android };
  }

  // 4. iOS (Swift / SwiftUI)
  if (hasExact('Package.swift') || hasExact('Podfile') || hasSuffix('.xcodeproj')) {
    return { ...STACK_SPECS.ios };
  }

  // 5. C++ / C# / Game
  if (
    hasSuffix('.csproj') ||
    hasSuffix('.sln') ||
    hasExact('CMakeLists.txt') ||
    hasSuffix('.uproject') ||
    hasSegment('ProjectSettings')
  ) {
    return { ...STACK_SPECS.native_game };
  }

  // 6. Web / SaaS
  if (hasPrefix('next.config.') || hasPrefix('vite.config.') || hasExact('package.json')) {
    return { ...STACK_SPECS.web };
  }

  return null;
}

/**
 * Shallowly scan workspace folders (depth <= 2) using VS Code workspace.fs API
 * and detect the primary project stack.
 * @param {readonly import('vscode').WorkspaceFolder[] | undefined} workspaceFolders
 * @param {typeof import('vscode').workspace.fs} fsApi
 * @param {typeof import('vscode').Uri} UriApi
 */
async function detectWorkspaceProjectStack(workspaceFolders, fsApi, UriApi) {
  if (!Array.isArray(workspaceFolders) || workspaceFolders.length === 0) {
    return null;
  }
  const collected = [];
  const rootUri = workspaceFolders[0].uri;

  async function scanDir(dirUri, prefix, depth) {
    let entries;
    try {
      entries = await fsApi.readDirectory(dirUri);
    } catch {
      return;
    }
    for (const [name, fileType] of entries) {
      if (!name) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      collected.push(rel);
      // FileType.Directory === 2 in VS Code API
      if (fileType === 2 && depth < 1 && !IGNORED_SCAN_DIRS.has(name) && !name.startsWith('.')) {
        const childUri = UriApi.joinPath(dirUri, name);
        await scanDir(childUri, rel, depth + 1);
      }
      if (collected.length >= 250) {
        return;
      }
    }
  }

  await scanDir(rootUri, '', 0);
  return detectProjectStack(collected);
}

module.exports = {
  STACK_SPECS,
  detectProjectStack,
  detectWorkspaceProjectStack,
  _internal: { path, IGNORED_SCAN_DIRS },
};
