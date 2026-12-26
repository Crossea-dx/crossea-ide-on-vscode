#!/usr/bin/env node
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\scripts\package-vsix.mjs
/// 役割: vscode-extension\scripts\package-vsix.mjs モジュール（担当領域: 外部API・Webhook・HTTP通信・UI・画面描画・フロントエンド）
/// 主要定義: 関数/コンポーネント: crc32, xmlEscape, buildZip
/*** 重要要件・データ連動・セキュリティ制約: 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 / XSS防止(エスケープ)およびAnti-AI-Slop/WCAG品質基準を遵守 ***/

/**
 * Zero-dependency Open Packaging Conventions (OPC) `.vsix` builder for Crossea IDE-ON.
 * Produces a valid VS Code Marketplace / Open VSX compatible `.vsix` archive
 * (standard ZIP with [Content_Types].xml, extension.vsixmanifest, and extension/*).
 * Users can also package with `npx @vscode/vsce package` when publishing.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));

// CRC-32 table (IEEE 802.3)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function xmlEscape(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replaceAll('\\', '/'), 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf, { level: 9 });
    const checksum = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressedBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

const INCLUDED_FILES = [
  'package.json',
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  'src/core.js',
  'src/oauthRefresh.js',
  'src/antigravityBridge.js',
  'src/i18n.js',
  'src/commandsCatalog.js',
  'src/projectDetector.js',
  'src/diagnostics.js',
  'src/trainingCurriculum.js',
  'src/trainingSessionCoach.js',
  'src/trainingGenerator.js',
  'src/trainingP2.js',
  'src/officeExporter.js',
  'src/teamCollabClient.js',
  'src/hitlApproval.js',
  'src/slashSkills.js',
  'src/contextImport.js',
  'src/buildStandards.js',
  'src/sidebar.js',
  'src/extension.js',
  'assets/icon.png',
  'assets/sidebar-crossea.svg',
  'assets/demo-lifecycle.gif',
  'assets/demo-lifecycle-ja.gif',
  'assets/lifecycle-overview.png',
  'assets/lifecycle-overview-ja.png',
];

const contentTypesXml = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="js" ContentType="application/javascript"/>
  <Default Extension="md" ContentType="text/markdown"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="gif" ContentType="image/gif"/>
  <Default Extension="svg" ContentType="image/svg+xml"/>
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
  <Override PartName="/extension/LICENSE" ContentType="text/plain"/>
</Types>
`;

const tags = [...(pkg.keywords || []), ...(pkg.categories || [])].join(',');
const repoGitUrl = String(pkg.repository?.url || '').endsWith('.git')
  ? String(pkg.repository.url)
  : `${String(pkg.repository?.url || '').replace(/\/+$/, '')}.git`;
const vsixManifestXml = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${xmlEscape(pkg.name)}" Version="${xmlEscape(pkg.version)}" Publisher="${xmlEscape(pkg.publisher)}"/>
    <DisplayName>${xmlEscape(pkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${xmlEscape(pkg.description)}</Description>
    <Tags>${xmlEscape(tags)}</Tags>
    <Categories>${xmlEscape((pkg.categories || []).join(','))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${xmlEscape(pkg.engines.vscode)}"/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui,workspace"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="${xmlEscape(repoGitUrl)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="${xmlEscape(repoGitUrl)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="${xmlEscape(repoGitUrl)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="${xmlEscape(pkg.homepage)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Support" Value="${xmlEscape(pkg.bugs.url)}"/>
      <Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true"/>
      <Property Id="Microsoft.VisualStudio.Services.Branding.Color" Value="${xmlEscape(pkg.galleryBanner.color)}"/>
      <Property Id="Microsoft.VisualStudio.Services.Branding.Theme" Value="${xmlEscape(pkg.galleryBanner.theme)}"/>
    </Properties>
    <License>extension/LICENSE</License>
    <Icon>extension/${xmlEscape(pkg.icon)}</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/${xmlEscape(pkg.icon)}" Addressable="true"/>
  </Assets>
</PackageManifest>
`;

const entries = [
  { name: '[Content_Types].xml', data: contentTypesXml },
  { name: 'extension.vsixmanifest', data: vsixManifestXml },
];

const iconTarget = path.join(extRoot, 'assets', 'icon.png');
if (!fs.existsSync(iconTarget)) {
  const fallbackLogo = path.resolve(
    extRoot,
    '../../crossea-corporate-site/server/public/crossea-logo-512.png'
  );
  if (fs.existsSync(fallbackLogo)) {
    fs.mkdirSync(path.dirname(iconTarget), { recursive: true });
    fs.copyFileSync(fallbackLogo, iconTarget);
  }
}

for (const rel of INCLUDED_FILES) {
  const full = path.join(extRoot, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required extension file: ${rel}`);
  }
  entries.push({ name: `extension/${rel}`, data: fs.readFileSync(full) });
}

const distDir = path.join(extRoot, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outFile = path.join(distDir, `${pkg.name}-${pkg.version}.vsix`);
const zipBuffer = buildZip(entries);
fs.writeFileSync(outFile, zipBuffer);
console.log(`Packaged ${outFile} (${zipBuffer.length} bytes, ${entries.length} entries)`);
