/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\mcp-registry\validate-server-json.mjs
/// 役割: vscode-extension\mcp-registry\validate-server-json.mjs モジュール（担当領域: 外部API・Webhook・HTTP通信・CLI・デプロイ・自動化スクリプト）
/// 主要定義: 関数/コンポーネント: validateServerJson
/*** 重要要件・データ連動・セキュリティ制約: 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 ***/

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(__dirname, 'server.json');

export function validateServerJson(manifest) {
  assert.equal(
    manifest.$schema,
    'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    'Expected official 2025-12-11 server schema URI'
  );
  assert.match(
    manifest.name,
    /^[a-z0-9.-]+\/[a-z0-9._-]+$/,
    'name must follow reverse-DNS namespace/server-name format'
  );
  assert.equal(manifest.name, 'info.crossea/ide-on');
  assert.ok(typeof manifest.title === 'string' && manifest.title.length >= 2 && manifest.title.length <= 64);
  assert.ok(
    typeof manifest.description === 'string' && manifest.description.length >= 10 && manifest.description.length <= 100,
    `description must be 10..100 chars, got ${manifest.description?.length}`
  );
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'version must be valid SemVer');
  assert.ok(
    typeof manifest.websiteUrl === 'string' && manifest.websiteUrl.startsWith('https://'),
    'websiteUrl must use https://'
  );
  assert.ok(Array.isArray(manifest.remotes) && manifest.remotes.length >= 1, 'remotes[] must have at least 1 entry');

  for (const remote of manifest.remotes) {
    assert.equal(remote.type, 'streamable-http', 'remote transport must be streamable-http');
    assert.ok(typeof remote.url === 'string' && remote.url.startsWith('https://'), 'remote.url must use https://');
  }
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const parsed = JSON.parse(raw);
  validateServerJson(parsed);
  console.log(`OK: ${manifestPath} passed Official MCP Registry 2025-12-11 schema checks (description=${parsed.description.length} chars).`);
}
