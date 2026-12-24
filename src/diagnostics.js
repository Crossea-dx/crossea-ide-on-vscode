'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\diagnostics.js
/// 役割: vscode-extension\src\diagnostics.js モジュール（担当領域: 課金・クレジット精算・認証・OAuth・セッション・DB・永続化(Firestore/SQL/JSON)・外部API・Webhook・HTTP通信）
/// 主要定義: 関数/コンポーネント: getEnvPlaceholderForFile, isCommentLine, analyzeSourceCode, fetchServerQuickAudit, mergeDiagnostics
/*** 重要要件・データ連動・セキュリティ制約: 課金/残高操作は Fail-Closed・冪等性・監査ログ整合を維持 / 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***/

const path = require('node:path');
const { resolveTrustedEndpoint } = require('./core');

const DIAGNOSTIC_SOURCE = 'Crossea IDE-ON';

function getEnvPlaceholderForFile(filename) {
  const ext = path.extname(String(filename || '')).toLowerCase();
  if (ext === '.dart') return "const String.fromEnvironment('CROSSEA_API_KEY')";
  if (ext === '.swift') return 'ProcessInfo.processInfo.environment["CROSSEA_API_KEY"] ?? ""';
  if (ext === '.kt' || ext === '.kts' || ext === '.java') return 'System.getenv("CROSSEA_API_KEY")';
  if (ext === '.cs') return 'Environment.GetEnvironmentVariable("CROSSEA_API_KEY")';
  if (ext === '.c' || ext === '.cc' || ext === '.cpp' || ext === '.cxx' || ext === '.h' || ext === '.hpp') {
    return 'std::getenv("CROSSEA_API_KEY")';
  }
  if (ext === '.py') return 'os.environ.get("CROSSEA_API_KEY", "")';
  return 'process.env.CROSSEA_API_KEY';
}

function isCommentLine(trimmed) {
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('<!--')
  );
}

/**
 * Pure, offline high-signal static analyzer running in <5ms for editor squiggles & Quick Fixes.
 * @param {string} filename
 * @param {string} text
 * @returns {Array<{
 *   code: string,
 *   severity: 'error' | 'warning' | 'info',
 *   message: string,
 *   line: number,
 *   startCol: number,
 *   endCol: number,
 *   source: string,
 *   quickFix?: { title: string, replacement: string, replaceStartCol?: number, replaceEndCol?: number } | null
 * }>}
 */
function analyzeSourceCode(filename, text) {
  const content = String(text || '');
  if (!content) return [];

  const ext = path.extname(String(filename || '')).toLowerCase();
  const baseName = path.basename(String(filename || '')).toLowerCase();
  const lines = content.split(/\r?\n/);
  const findings = [];

  const secretPatterns = [
    { name: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
    { name: 'Stripe live secret key', regex: /\bsk_live_[0-9A-Za-z]{16,}\b/g },
    { name: 'GitHub personal access token', regex: /\bghp_[0-9A-Za-z]{20,}\b/g },
    { name: 'Crossea live API key / OAuth token', regex: /\btdc_(?:live|oat)_[0-9A-Za-z_-]{12,}\b/g },
  ];

  const hasAddJsInterface = /\baddJavascriptInterface\s*\(/.test(content);
  const hasPlainStorageApi = /\b(SharedPreferences|getSharedPreferences|UserDefaults)\b/.test(content);
  const hasSafeArea = /\bSafeArea\s*\(/.test(content);
  const isDartOrFlutter = ext === '.dart' || /\bWidget\s+build\s*\(/.test(content);
  let reportedSafeArea = false;

  for (let i = 0; i < lines.length; i += 1) {
    const lineText = lines[i];
    const trimmed = lineText.trim();
    if (!trimmed) continue;

    // 1. Hardcoded API keys / tokens (even inside comments, leaking live tokens is dangerous)
    for (const sp of secretPatterns) {
      sp.regex.lastIndex = 0;
      let match;
      while ((match = sp.regex.exec(lineText)) !== null) {
        const tokenStart = match.index;
        const tokenEnd = tokenStart + match[0].length;
        // Expand replacement across surrounding quotes if present so Quick Fix produces valid code
        let repStart = tokenStart;
        let repEnd = tokenEnd;
        const leftChar = tokenStart > 0 ? lineText[tokenStart - 1] : '';
        const rightChar = tokenEnd < lineText.length ? lineText[tokenEnd] : '';
        if ((leftChar === '"' || leftChar === "'" || leftChar === '`') && leftChar === rightChar) {
          repStart = tokenStart - 1;
          repEnd = tokenEnd + 1;
        }
        findings.push({
          code: 'CROSSEA_SEC_HARDCODED_KEY',
          severity: 'error',
          message: `Hardcoded ${sp.name} detected. Store secrets in environment variables or OS keychain / Secret Manager.`,
          line: i,
          startCol: tokenStart,
          endCol: tokenEnd,
          source: DIAGNOSTIC_SOURCE,
          quickFix: {
            title: 'Replace hardcoded secret with environment variable placeholder',
            replacement: getEnvPlaceholderForFile(filename),
            replaceStartCol: repStart,
            replaceEndCol: repEnd,
          },
        });
      }
    }

    if (isCommentLine(trimmed)) continue;

    // 2. Mobile OWASP MASVS: Android cleartext traffic
    const cleartextMatch = /usesCleartextTraffic\s*=\s*"true"/i.exec(lineText);
    if (cleartextMatch) {
      findings.push({
        code: 'CROSSEA_MASVS_CLEARTEXT',
        severity: 'error',
        message: 'OWASP MASVS-NETWORK: android:usesCleartextTraffic="true" allows unencrypted HTTP traffic. Set to "false" and use HTTPS/TLS.',
        line: i,
        startCol: cleartextMatch.index,
        endCol: cleartextMatch.index + cleartextMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: {
          title: 'Set usesCleartextTraffic="false"',
          replacement: 'usesCleartextTraffic="false"',
          replaceStartCol: cleartextMatch.index,
          replaceEndCol: cleartextMatch.index + cleartextMatch[0].length,
        },
      });
    }

    // 3. Mobile OWASP MASVS: iOS ATS NSAllowsArbitraryLoads
    const atsMatch = /NSAllowsArbitraryLoads/.exec(lineText);
    if (atsMatch) {
      const nextLine = i + 1 < lines.length ? lines[i + 1] : '';
      const sameLineTrue = /true/i.test(lineText);
      const nextLineTrueMatch = /<true\s*\/>/i.exec(nextLine);
      if (sameLineTrue || nextLineTrueMatch || baseName.endsWith('.plist')) {
        const targetLine = !sameLineTrue && nextLineTrueMatch ? i + 1 : i;
        const startCol = !sameLineTrue && nextLineTrueMatch ? nextLineTrueMatch.index : atsMatch.index;
        const endCol =
          !sameLineTrue && nextLineTrueMatch
            ? nextLineTrueMatch.index + nextLineTrueMatch[0].length
            : atsMatch.index + atsMatch[0].length;
        findings.push({
          code: 'CROSSEA_MASVS_ATS',
          severity: 'error',
          message: 'OWASP MASVS-NETWORK: NSAllowsArbitraryLoads disables iOS App Transport Security (ATS). Restrict to HTTPS or scoped domain exceptions.',
          line: targetLine,
          startCol,
          endCol,
          source: DIAGNOSTIC_SOURCE,
          quickFix:
            !sameLineTrue && nextLineTrueMatch
              ? {
                  title: 'Disable NSAllowsArbitraryLoads (<false/>)',
                  replacement: '<false/>',
                  replaceStartCol: startCol,
                  replaceEndCol: endCol,
                }
              : null,
        });
      }
    }

    // 4. Mobile OWASP MASVS: Android WebView setJavaScriptEnabled(true) + addJavascriptInterface
    if (hasAddJsInterface) {
      const jsEnabledMatch = /setJavaScriptEnabled\s*\(\s*true\s*\)/.exec(lineText);
      if (jsEnabledMatch) {
        findings.push({
          code: 'CROSSEA_MASVS_WEBVIEW_BRIDGE',
          severity: 'warning',
          message: 'OWASP MASVS-PLATFORM: WebView enables JavaScript alongside addJavascriptInterface. Validate origins strictly and minimize exposed @JavascriptInterface methods.',
          line: i,
          startCol: jsEnabledMatch.index,
          endCol: jsEnabledMatch.index + jsEnabledMatch[0].length,
          source: DIAGNOSTIC_SOURCE,
          quickFix: null,
        });
      }
    }

    // 5. Mobile OWASP MASVS: Insecure SharedPreferences / UserDefaults storing credentials/tokens
    const insecureStorageMatch =
      /(SharedPreferences|getSharedPreferences|UserDefaults)\b[^;\n]*(password|passwd|secret|token|apiKey|api_key|accessToken|refreshToken)/i.exec(
        lineText
      ) ||
      /(password|passwd|secret|token|apiKey|api_key|accessToken|refreshToken)[^;\n]*(SharedPreferences|UserDefaults)\b/i.exec(
        lineText
      ) ||
      (hasPlainStorageApi
        ? /\b(putString|set)\s*\([^;\n]*(password|passwd|secret|token|apiKey|api_key|accessToken|refreshToken)/i.exec(
            lineText
          )
        : null);
    if (insecureStorageMatch) {
      findings.push({
        code: 'CROSSEA_MASVS_INSECURE_STORAGE',
        severity: 'error',
        message:
          'OWASP MASVS-STORAGE: Storing passwords or tokens in plain SharedPreferences / UserDefaults is insecure. Use EncryptedSharedPreferences / Android Keystore or iOS Keychain.',
        line: i,
        startCol: insecureStorageMatch.index,
        endCol: insecureStorageMatch.index + insecureStorageMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: null,
      });
    }

    // 6. Flutter SafeArea hint on Scaffold without SafeArea
    if (isDartOrFlutter && !hasSafeArea && !reportedSafeArea) {
      const scaffoldMatch = /\bScaffold\s*\(/.exec(lineText);
      if (scaffoldMatch) {
        reportedSafeArea = true;
        findings.push({
          code: 'CROSSEA_FLUTTER_SAFE_AREA',
          severity: 'info',
          message:
            'Mobile UX: Flutter Scaffold detected without SafeArea. Wrap body content in SafeArea to prevent notch, status bar, and home-indicator overlap.',
          line: i,
          startCol: scaffoldMatch.index,
          endCol: scaffoldMatch.index + scaffoldMatch[0].length,
          source: DIAGNOSTIC_SOURCE,
          quickFix: null,
        });
      }
    }

    // 7. C++ / C# unsafe patterns
    const strcpyMatch = /\bstrcpy\s*\(/.exec(lineText);
    if (strcpyMatch) {
      findings.push({
        code: 'CROSSEA_NATIVE_STRCPY',
        severity: 'error',
        message: 'Unsafe C/C++ buffer copy: strcpy() has no bounds checking and risks buffer overflow. Use std::string, strncpy_s, or strlcpy.',
        line: i,
        startCol: strcpyMatch.index,
        endCol: strcpyMatch.index + strcpyMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: null,
      });
    }

    const sprintfMatch = /\bsprintf\s*\(/.exec(lineText);
    if (sprintfMatch) {
      findings.push({
        code: 'CROSSEA_NATIVE_SPRINTF',
        severity: 'error',
        message: 'Unsafe C/C++ formatting: sprintf() risks buffer overflow. Use snprintf() or std::format().',
        line: i,
        startCol: sprintfMatch.index,
        endCol: sprintfMatch.index + sprintfMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: null,
      });
    }

    const binFmtMatch = /\bBinaryFormatter\b/.exec(lineText);
    if (binFmtMatch) {
      findings.push({
        code: 'CROSSEA_DOTNET_BINARY_FORMATTER',
        severity: 'error',
        message: '.NET SYSLIB0011: BinaryFormatter is obsolete and vulnerable to unsafe deserialization RCE. Migrate to System.Text.Json.',
        line: i,
        startCol: binFmtMatch.index,
        endCol: binFmtMatch.index + binFmtMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: null,
      });
    }

    // 8. Web XSS patterns
    const dangerHtmlMatch = /\bdangerouslySetInnerHTML\b/.exec(lineText);
    if (dangerHtmlMatch) {
      findings.push({
        code: 'CROSSEA_WEB_XSS_REACT',
        severity: 'warning',
        message: 'Potential XSS: dangerouslySetInnerHTML injects raw HTML. Sanitize with DOMPurify or render structured JSX nodes.',
        line: i,
        startCol: dangerHtmlMatch.index,
        endCol: dangerHtmlMatch.index + dangerHtmlMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: null,
      });
    }

    const innerHtmlMatch = /\binnerHTML\s*=(?!=)/.exec(lineText);
    if (innerHtmlMatch) {
      const startCol = innerHtmlMatch.index;
      findings.push({
        code: 'CROSSEA_WEB_XSS_INNERHTML',
        severity: 'warning',
        message: 'Potential DOM XSS: Assigning to innerHTML can execute untrusted scripts. Use textContent or sanitize HTML with DOMPurify.',
        line: i,
        startCol,
        endCol: innerHtmlMatch.index + innerHtmlMatch[0].length,
        source: DIAGNOSTIC_SOURCE,
        quickFix: {
          title: 'Replace innerHTML assignment with textContent',
          replacement: 'textContent =',
          replaceStartCol: startCol,
          replaceEndCol: innerHtmlMatch.index + innerHtmlMatch[0].length,
        },
      });
    }
  }

  return findings;
}

/**
 * Best-effort server-side quick audit (4s timeout, never blocks offline diagnostics).
 * @param {object} params
 * @param {string} params.hubOrigin
 * @param {string} params.apiKey
 * @param {string} params.filename
 * @param {string} params.text
 * @param {typeof fetch} [params.fetchImpl]
 */
async function fetchServerQuickAudit({ hubOrigin, apiKey, filename, text, fetchImpl = globalThis.fetch }) {
  const token = String(apiKey || '').trim();
  if (!token || (!token.startsWith('tdc_live_') && !token.startsWith('tdc_oat_')) || typeof fetchImpl !== 'function') {
    return [];
  }
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin}/v1/ide-on/mcp`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetchImpl(`${safeOrigin}/api/v1/ide-on/quick-audit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        filename: path.basename(String(filename || 'untitled')),
        content: String(text || '').slice(0, 64000),
      }),
      signal: controller.signal,
    });
    if (!res || !res.ok) return [];
    const data = await res.json();
    const rawList = Array.isArray(data?.findings) ? data.findings : [];
    return rawList
      .filter((item) => item && typeof item === 'object' && item.message)
      .map((item) => {
        const rawLine = Number(item.line);
        const zeroBased = item.zeroBased === true;
        const line = Number.isFinite(rawLine)
          ? zeroBased
            ? Math.max(0, Math.floor(rawLine))
            : rawLine >= 1
              ? Math.floor(rawLine) - 1
              : Math.max(0, Math.floor(rawLine))
          : 0;
        const hasStartCol =
          item.startCol !== undefined && item.startCol !== null && Number.isFinite(Number(item.startCol));
        const startCol = hasStartCol
          ? Math.max(0, Math.floor(Number(item.startCol)))
          : Number.isFinite(Number(item.column))
            ? Math.max(0, Math.floor(Number(item.column)) - 1)
            : 0;
        const hasEndCol =
          item.endCol !== undefined && item.endCol !== null && Number.isFinite(Number(item.endCol));
        const endCol = hasEndCol
          ? Math.max(startCol + 1, Math.floor(Number(item.endCol)))
          : Math.max(startCol + 1, startCol + 40);

        return {
          code: String(item.code || 'CROSSEA_CLOUD_AUDIT'),
          severity:
            item.severity === 'error' || item.severity === 'warning' || item.severity === 'info'
              ? item.severity
              : 'warning',
          message: String(item.message),
          line,
          startCol,
          endCol,
          source: DIAGNOSTIC_SOURCE,
          quickFix: null,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Merge offline and optional server findings without duplicates.
 */
function mergeDiagnostics(offlineFindings = [], serverFindings = []) {
  const seen = new Set();
  const out = [];
  for (const item of [...offlineFindings, ...serverFindings]) {
    if (!item || typeof item !== 'object') continue;
    const key = `${item.line}:${item.code}:${item.startCol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

module.exports = {
  DIAGNOSTIC_SOURCE,
  analyzeSourceCode,
  fetchServerQuickAudit,
  mergeDiagnostics,
};
