'use strict';
/// [Crossea 註釈] Crossea IDE-ON 配布パッケージ（VS Code / Antigravity 拡張・サイドバー） — vscode-extension\src\officeExporter.js
/// 役割: vscode-extension\src\officeExporter.js モジュール（担当領域: 認証・OAuth・セッション・外部API・Webhook・HTTP通信・UI・画面描画・フロントエンド）
/// 主要定義: 関数/コンポーネント: crc32, xmlEscape, htmlEscape, buildZip, getExporterLabels, normalizeSection, buildWordParagraph, buildDocxBuffer
/*** 重要要件・データ連動・セキュリティ制約: 認証/テナント境界・署名検証(HMAC/CUP)をバイパスしない / 外部入力/URL/パスの検証・タイムアウト・秘匿情報非露出を厳守 / XSS防止(エスケープ)およびAnti-AI-Slop/WCAG品質基準を遵守 ***/

const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { DEFAULT_HUB_ORIGIN, resolveTrustedEndpoint } = require('./core');
const { resolveLocale } = require('./i18n');

const EXPORT_FORMATS = [
  'html',
  'slides_html',
  'docx',
  'pptx',
  'pdf',
  'motion_json',
  'mp4',
  'google_docs',
  'google_slides',
  'google_sheets',
];
const EXPORT_FORMAT_SET = new Set(EXPORT_FORMATS);

// IEEE 802.3 CRC-32 lookup table (zero external dependencies)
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

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Minimal zero-dependency ZIP archive writer (deflate-raw, UTF-8 names, CRC-32).
 * Produces standard OOXML-compatible archives (.docx, .pptx) in <15ms.
 * @param {Array<{ name: string, data: Buffer | string }>} entries
 * @returns {Buffer}
 */
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(String(entry.name || '').replaceAll('\\', '/'), 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data ?? ''), 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf, { level: 6 });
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

function getExporterLabels(locale) {
  const loc = resolveLocale(locale);
  if (loc === 'ja') {
    return {
      glossary: '用語集',
      quiz: '理解度チェック',
      sourceCode: 'ソースコード抜粋',
      answer: '正解',
      prev: '前へ',
      next: '次へ',
      printPdf: 'PDF保存 / 印刷',
      flowDiagram: '処理フロー図（Crossea Motion 衝突回避SVG）',
      generatedBy: 'Crossea IDE-ON マルチ形式エクスポート',
    };
  }
  return {
    glossary: 'Key Concepts Glossary',
    quiz: 'Check Your Understanding',
    sourceCode: 'Annotated Code Excerpt',
    answer: 'Answer',
    prev: 'Prev',
    next: 'Next',
    printPdf: 'Print / Save PDF',
    flowDiagram: 'Flow Diagram (Crossea Motion Collision-Free SVG)',
    generatedBy: 'Crossea IDE-ON Multi-Format Export',
  };
}

function normalizeSection(sec) {
  if (!sec || typeof sec !== 'object') {
    return { heading: '', body: String(sec || ''), bullets: [], tip: '' };
  }
  const heading = String(sec.heading || sec.title || '').trim();
  const body = String(sec.body || sec.summary || '').trim();
  const bullets = Array.isArray(sec.bullets)
    ? sec.bullets.map((b) => String(b ?? '').trim()).filter(Boolean)
    : [];
  const tip = String(sec.tip || sec.note || '').trim();
  const badge = String(sec.badge || '').trim();
  return { heading, body, bullets, tip, badge };
}

function buildWordParagraph(text, { style = '', bold = false, color = '', size = '', mono = false, indent = 0 } = {}) {
  const safeText = xmlEscape(text);
  const pPrParts = [];
  if (style) pPrParts.push(`<w:pStyle w:val="${xmlEscape(style)}"/>`);
  if (indent > 0) pPrParts.push(`<w:ind w:left="${indent}"/>`);
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';

  const rPrParts = [];
  if (bold) rPrParts.push('<w:b/>');
  if (color) rPrParts.push(`<w:color w:val="${xmlEscape(color)}"/>`);
  if (size) rPrParts.push(`<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`);
  if (mono) {
    rPrParts.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
  }
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${safeText}</w:t></w:r></w:p>`;
}

/**
 * Create a valid OOXML `.docx` ZIP buffer cleanly openable in Microsoft Word,
 * Google Docs, Apple Pages, and LibreOffice Writer in <15ms.
 */
function buildDocxBuffer({
  title = 'Crossea Training Document',
  subtitle = '',
  sections = [],
  glossary = [],
  quiz = [],
  codeSnippet = '',
  locale = 'ja',
} = {}) {
  const labels = getExporterLabels(locale);
  const paragraphs = [];

  paragraphs.push(buildWordParagraph(String(title || 'Crossea Training Document'), { style: 'Title' }));
  if (subtitle) {
    paragraphs.push(buildWordParagraph(String(subtitle), { style: 'Subtitle' }));
  }

  for (const rawSec of Array.isArray(sections) ? sections : []) {
    const sec = normalizeSection(rawSec);
    if (sec.heading) {
      const headingLine = sec.badge ? `${sec.heading} (${sec.badge})` : sec.heading;
      paragraphs.push(buildWordParagraph(headingLine, { style: 'Heading1' }));
    }
    if (sec.body) {
      for (const line of sec.body.split('\n')) {
        paragraphs.push(buildWordParagraph(line, { style: 'Normal' }));
      }
    }
    for (const bullet of sec.bullets) {
      paragraphs.push(buildWordParagraph(`• ${bullet}`, { style: 'Normal', indent: 360 }));
    }
    if (sec.tip) {
      paragraphs.push(buildWordParagraph(sec.tip, { style: 'Normal', color: '5A6772' }));
    }
  }

  if (Array.isArray(glossary) && glossary.length > 0) {
    paragraphs.push(buildWordParagraph(labels.glossary, { style: 'Heading1' }));
    for (const item of glossary) {
      const term = String(item?.term || '').trim();
      const def = String(item?.definition || item?.def || '').trim();
      if (term) {
        paragraphs.push(buildWordParagraph(term, { style: 'Heading2', color: '1E4D5C' }));
      }
      if (def) {
        paragraphs.push(buildWordParagraph(def, { style: 'Normal', indent: 240 }));
      }
    }
  }

  if (Array.isArray(quiz) && quiz.length > 0) {
    paragraphs.push(buildWordParagraph(labels.quiz, { style: 'Heading1' }));
    quiz.forEach((q, idx) => {
      const question = String(q?.question || '').trim();
      if (!question) return;
      paragraphs.push(buildWordParagraph(`Q${idx + 1}. ${question}`, { style: 'Heading2' }));
      const opts = Array.isArray(q.options) ? q.options : [];
      opts.forEach((opt, oIdx) => {
        const prefix = String.fromCharCode(65 + oIdx);
        paragraphs.push(buildWordParagraph(`${prefix}. ${String(opt || '')}`, { style: 'Normal', indent: 360 }));
      });
      if (Number.isInteger(q.correctIndex) && opts[q.correctIndex] !== undefined) {
        const ansLetter = String.fromCharCode(65 + q.correctIndex);
        const expText = q.explanation ? ` — ${String(q.explanation)}` : '';
        paragraphs.push(
          buildWordParagraph(`${labels.answer}: ${ansLetter}${expText}`, {
            style: 'Normal',
            color: '1F7A53',
            indent: 360,
          })
        );
      }
    });
  }

  const trimmedCode = String(codeSnippet || '').replace(/\r\n/g, '\n').trimEnd();
  if (trimmedCode) {
    paragraphs.push(buildWordParagraph(labels.sourceCode, { style: 'Heading1' }));
    const codeLines = trimmedCode.split('\n').slice(0, 250);
    codeLines.forEach((line, idx) => {
      const numbered = `${String(idx + 1).padStart(3, ' ')} | ${line}`;
      paragraphs.push(buildWordParagraph(numbered, { style: 'CodeBlock', mono: true }));
    });
  }

  paragraphs.push(buildWordParagraph(labels.generatedBy, { style: 'Subtitle', size: '18' }));

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:eastAsia="Yu Gothic" w:cs="Segoe UI"/>
        <w:color w:val="1C252C"/>
        <w:sz w:val="21"/>
        <w:szCs w:val="21"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="120" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="0" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1E4D5C"/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle">
    <w:name w:val="Subtitle"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="0" w:after="200"/></w:pPr>
    <w:rPr><w:color w:val="5A6772"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:spacing w:before="280" w:after="100"/>
      <w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="1E4D5C"/></w:pBdr>
    </w:pPr>
    <w:rPr><w:b/><w:color w:val="1E4D5C"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="160" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1C252C"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="CodeBlock">
    <w:name w:val="Code Block"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:shd w:val="clear" w:color="auto" w:fill="F4F1EA"/>
      <w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/>
      <w:ind w:left="180" w:right="180"/>
    </w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="MS Gothic" w:cs="Consolas"/>
      <w:color w:val="1C252C"/>
      <w:sz w:val="18"/>
      <w:szCs w:val="18"/>
    </w:rPr>
  </w:style>
</w:styles>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildZip([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/document.xml', data: documentXml },
  ]);
}

function buildPptxTextShape({ id, name, x, y, cx, cy, paragraphsXml, fillHex = '' }) {
  const fillXml = fillHex
    ? `<a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>`
    : '<a:noFill/>';
  return `<p:sp>
    <p:nvSpPr>
      <p:cNvPr id="${id}" name="${xmlEscape(name)}"/>
      <p:cNvSpPr txBox="1"/>
      <p:nvPr/>
    </p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      ${fillXml}
      <a:ln><a:noFill/></a:ln>
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720"/>
      <a:lstStyle/>
      ${paragraphsXml}
    </p:txBody>
  </p:sp>`;
}

function buildPptxParagraph(text, { size = 1800, bold = false, color = '1C252C', spaceAfter = 12000 } = {}) {
  return `<a:p>
    <a:pPr><a:spcAft><a:spcPts val="${Math.round(spaceAfter / 100)}"/></a:spcAft></a:pPr>
    <a:r>
      <a:rPr lang="ja-JP" sz="${size}"${bold ? ' b="1"' : ''} dirty="0">
        <a:solidFill><a:srgbClr val="${color}"/></a:solidFill>
        <a:latin typeface="Segoe UI"/>
        <a:ea typeface="Yu Gothic"/>
      </a:rPr>
      <a:t>${xmlEscape(text)}</a:t>
    </a:r>
  </a:p>`;
}

function buildPptxSlideXml({ slideNumber, totalSlides, title, subtitle, bullets, body, isCover, footerText }) {
  const shapes = [];

  // Warm paper background bar + Deep Sea Teal accent bar
  shapes.push(`<p:sp>
    <p:nvSpPr><p:cNvPr id="2" name="TopAccent"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="${isCover ? 260000 : 140000}"/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      <a:solidFill><a:srgbClr val="1E4D5C"/></a:solidFill>
      <a:ln><a:noFill/></a:ln>
    </p:spPr>
  </p:sp>`);

  if (isCover) {
    shapes.push(
      buildPptxTextShape({
        id: 3,
        name: 'CoverTitle',
        x: 731520,
        y: 1828800,
        cx: 10728960,
        cy: 1600000,
        paragraphsXml: buildPptxParagraph(title, { size: 3800, bold: true, color: '1E4D5C', spaceAfter: 1600 }),
      })
    );
    if (subtitle) {
      shapes.push(
        buildPptxTextShape({
          id: 4,
          name: 'CoverSubtitle',
          x: 731520,
          y: 3566160,
          cx: 10728960,
          cy: 1200000,
          paragraphsXml: buildPptxParagraph(subtitle, { size: 2000, bold: false, color: '5A6772', spaceAfter: 800 }),
        })
      );
    }
  } else {
    shapes.push(
      buildPptxTextShape({
        id: 3,
        name: 'SlideTitle',
        x: 640080,
        y: 365760,
        cx: 10911840,
        cy: 822960,
        paragraphsXml: buildPptxParagraph(title, { size: 2800, bold: true, color: '1E4D5C', spaceAfter: 600 }),
      })
    );

    const bodyParagraphs = [];
    if (subtitle) {
      bodyParagraphs.push(buildPptxParagraph(subtitle, { size: 1700, bold: true, color: '5A6772', spaceAfter: 1000 }));
    }
    if (body) {
      for (const line of String(body).split('\n').slice(0, 8)) {
        if (line.trim()) {
          bodyParagraphs.push(buildPptxParagraph(line.trim(), { size: 1800, color: '1C252C', spaceAfter: 900 }));
        }
      }
    }
    for (const b of (Array.isArray(bullets) ? bullets : []).slice(0, 8)) {
      bodyParagraphs.push(buildPptxParagraph(`• ${String(b)}`, { size: 1800, color: '1C252C', spaceAfter: 900 }));
    }
    if (bodyParagraphs.length === 0) {
      bodyParagraphs.push(buildPptxParagraph(' ', { size: 1800, color: '1C252C' }));
    }

    shapes.push(
      buildPptxTextShape({
        id: 4,
        name: 'SlideContent',
        x: 640080,
        y: 1280160,
        cx: 10911840,
        cy: 4754880,
        paragraphsXml: bodyParagraphs.join('\n'),
        fillHex: 'FFFFFF',
      })
    );
  }

  shapes.push(
    buildPptxTextShape({
      id: 5,
      name: 'SlideFooter',
      x: 640080,
      y: 6263640,
      cx: 10911840,
      cy: 365760,
      paragraphsXml: buildPptxParagraph(`${footerText}   |   ${slideNumber} / ${totalSlides}`, {
        size: 1100,
        color: '5A6772',
        spaceAfter: 0,
      }),
    })
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg>
      <p:bgPr>
        <a:solidFill><a:srgbClr val="FAF9F6"/></a:solidFill>
        <a:effectLst/>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:nvGrpSpPr>
        <p:cNvPr id="1" name=""/>
        <p:cNvGrpSpPr/>
        <p:nvPr/>
      </p:nvGrpSpPr>
      <p:grpSpPr>
        <a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm>
      </p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

/**
 * Create a valid 16:9 OOXML `.pptx` ZIP buffer cleanly openable in PowerPoint,
 * Google Slides, Keynote, and LibreOffice Impress in <15ms.
 */
function buildPptxBuffer({
  title = 'Crossea Presentation',
  subtitle = '',
  slides = [],
  locale = 'ja',
} = {}) {
  const labels = getExporterLabels(locale);
  const deckSlides = [
    {
      isCover: true,
      title: String(title || 'Crossea Presentation'),
      subtitle: String(subtitle || labels.generatedBy),
      body: '',
      bullets: [],
    },
    ...(Array.isArray(slides) ? slides : []).map((sl) => ({
      isCover: false,
      title: String(sl?.title || sl?.heading || 'Slide'),
      subtitle: String(sl?.subtitle || sl?.badge || ''),
      body: String(sl?.body || sl?.summary || ''),
      bullets: Array.isArray(sl?.bullets) ? sl.bullets : [],
    })),
  ];

  const totalSlides = deckSlides.length;

  const slideOverrides = deckSlides
    .map(
      (_, idx) =>
        `  <Override PartName="/ppt/slides/slide${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
${slideOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;

  const sldIdEntries = deckSlides
    .map((_, idx) => `    <p:sldId id="${256 + idx}" r:id="rId${idx + 2}"/>`)
    .join('\n');

  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rId1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
${sldIdEntries}
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;

  const presRelEntries = [
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
    ...deckSlides.map(
      (_, idx) =>
        `  <Relationship Id="rId${idx + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${idx + 1}.xml"/>`
    ),
  ].join('\n');

  const presRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${presRelEntries}
</Relationships>`;

  const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;

  const slideMasterRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

  const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
             type="blank" preserve="1">
  <p:cSld name="Blank">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`;

  const slideLayoutRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Crossea">
  <a:themeElements>
    <a:clrScheme name="Crossea">
      <a:dk1><a:srgbClr val="1C252C"/></a:dk1>
      <a:lt1><a:srgbClr val="FAF9F6"/></a:lt1>
      <a:dk2><a:srgbClr val="5A6772"/></a:dk2>
      <a:lt2><a:srgbClr val="FFFFFF"/></a:lt2>
      <a:accent1><a:srgbClr val="1E4D5C"/></a:accent1>
      <a:accent2><a:srgbClr val="1F7A53"/></a:accent2>
      <a:accent3><a:srgbClr val="A66A14"/></a:accent3>
      <a:accent4><a:srgbClr val="B8423E"/></a:accent4>
      <a:accent5><a:srgbClr val="2B6F84"/></a:accent5>
      <a:accent6><a:srgbClr val="7A8B99"/></a:accent6>
      <a:hlink><a:srgbClr val="1E4D5C"/></a:hlink>
      <a:folHlink><a:srgbClr val="5A6772"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Crossea">
      <a:majorFont><a:latin typeface="Segoe UI"/><a:ea typeface="Yu Gothic"/><a:cs typeface="Segoe UI"/></a:majorFont>
      <a:minorFont><a:latin typeface="Segoe UI"/><a:ea typeface="Yu Gothic"/><a:cs typeface="Segoe UI"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Crossea">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;

  const slideRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  const entries = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'ppt/presentation.xml', data: presentationXml },
    { name: 'ppt/_rels/presentation.xml.rels', data: presRelsXml },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: slideMasterXml },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: slideMasterRelsXml },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: slideLayoutXml },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: slideLayoutRelsXml },
    { name: 'ppt/theme/theme1.xml', data: themeXml },
  ];

  deckSlides.forEach((sl, idx) => {
    const n = idx + 1;
    entries.push({
      name: `ppt/slides/slide${n}.xml`,
      data: buildPptxSlideXml({
        slideNumber: n,
        totalSlides,
        title: sl.title,
        subtitle: sl.subtitle,
        bullets: sl.bullets,
        body: sl.body,
        isCover: sl.isCover,
        footerText: labels.generatedBy,
      }),
    });
    entries.push({
      name: `ppt/slides/_rels/slide${n}.xml.rels`,
      data: slideRelXml,
    });
  });

  return buildZip(entries);
}

function buildStaticMotionSvgMarkup(motionJson) {
  const rawNodes =
    (motionJson && motionJson.graph && Array.isArray(motionJson.graph.nodes) && motionJson.graph.nodes) ||
    (motionJson && Array.isArray(motionJson.nodes) && motionJson.nodes) ||
    [];
  if (rawNodes.length === 0) {
    return '';
  }
  const rawEdges =
    (motionJson && motionJson.graph && Array.isArray(motionJson.graph.edges) && motionJson.graph.edges) ||
    (motionJson && Array.isArray(motionJson.edges) && motionJson.edges) ||
    [];

  // Normalize nodes so BOTH coordinate-based (x/y) and stageColumn/stageRow DSL v2.0 nodes render cleanly
  const nodeMap = new Map();
  const nodes = rawNodes.map((n, idx) => {
    const hasCoords = Number.isFinite(Number(n.x)) && Number.isFinite(Number(n.y));
    const col = Number.isFinite(Number(n.stageColumn)) ? Number(n.stageColumn) : idx;
    const row = Number.isFinite(Number(n.stageRow)) ? Number(n.stageRow) : 0;
    const width = Number.isFinite(Number(n.width)) ? Number(n.width) : 185;
    const height = Number.isFinite(Number(n.height)) ? Number(n.height) : 78;
    const x = hasCoords ? Number(n.x) : 34 + col * 225;
    const y = hasCoords ? Number(n.y) : 110 + row * 120;
    const normalized = {
      id: String(n.id || `n_${idx}`),
      x,
      y,
      width,
      height,
      label: String(n.label || n.id || ''),
      subtitle: String(n.subtitle || n.sublabel || ''),
    };
    nodeMap.set(normalized.id, normalized);
    return normalized;
  });

  const maxRight = Math.max(960, ...nodes.map((n) => n.x + n.width + 40));
  const maxBottom = Math.max(390, ...nodes.map((n) => n.y + n.height + 60));

  const edgesSvg = rawEdges
    .map((e) => {
      const pts = Array.isArray(e.points) ? e.points : [];
      if (pts.length >= 2) {
        const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${Number(p.x)} ${Number(p.y)}`).join(' ');
        return `<path d="${d}" fill="none" stroke="#1E4D5C" stroke-width="2.5" stroke-linecap="round"/>`;
      }
      const fromNode = nodeMap.get(String(e.from || ''));
      const toNode = nodeMap.get(String(e.to || ''));
      if (!fromNode || !toNode) return '';
      const x1 = fromNode.x + fromNode.width;
      const y1 = fromNode.y + fromNode.height / 2;
      const x2 = toNode.x;
      const y2 = toNode.y + toNode.height / 2;
      if (x2 >= x1) {
        const midX = Math.round((x1 + x2) / 2);
        return `<path d="M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}" fill="none" stroke="#1E4D5C" stroke-width="2.5" stroke-linecap="round"/>`;
      }
      const corrY = Math.max(fromNode.y + fromNode.height, toNode.y + toNode.height) + 32;
      return `<path d="M ${fromNode.x + fromNode.width / 2} ${fromNode.y + fromNode.height} L ${fromNode.x + fromNode.width / 2} ${corrY} L ${toNode.x + toNode.width / 2} ${corrY} L ${toNode.x + toNode.width / 2} ${toNode.y + toNode.height}" fill="none" stroke="#9B6B2F" stroke-width="2" stroke-dasharray="6 4"/>`;
    })
    .join('');

  const nodesSvg = nodes
    .map(
      (n) => `<g>
      <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="10" fill="#FFFFFF" stroke="#1E4D5C" stroke-width="2"/>
      <rect x="${n.x}" y="${n.y}" width="7" height="${n.height}" rx="3" fill="#1E4D5C"/>
      <text x="${n.x + 18}" y="${n.y + 32}" fill="#1C252C" font-size="13.5" font-weight="700">${htmlEscape(n.label)}</text>
      <text x="${n.x + 18}" y="${n.y + 56}" fill="#5A6772" font-size="11">${htmlEscape(n.subtitle)}</text>
    </g>`
    )
    .join('');

  return `<svg class="flow-svg" viewBox="0 0 ${maxRight} ${maxBottom}" role="img" aria-label="Flow Diagram">
    <rect x="0" y="0" width="${maxRight}" height="${maxBottom}" rx="10" fill="#FAF9F6" stroke="#DED9CE"/>
    ${edgesSvg}
    ${nodesSvg}
  </svg>`;
}

/**
 * Build a self-contained 16:9 HTML presentation deck with keyboard navigation,
 * print-to-PDF `@media print`, zero external CDNs, and strict nonce-locked CSP.
 */
function buildSlidesHtml({
  title = 'Crossea Presentation',
  subtitle = '',
  slides = [],
  motionJson = null,
  locale = 'ja',
  nonce,
} = {}) {
  const activeLocale = resolveLocale(locale);
  const labels = getExporterLabels(activeLocale);
  const safeNonce = String(nonce || crypto.randomBytes(16).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');

  const normalizedSlides = [
    {
      kind: 'cover',
      title: String(title || 'Crossea Presentation'),
      subtitle: String(subtitle || labels.generatedBy),
      body: '',
      bullets: [],
    },
    ...(motionJson && motionJson.graph
      ? [
          {
            kind: 'flow',
            title: labels.flowDiagram,
            subtitle: String(motionJson.metadata?.title || ''),
            svgMarkup: buildStaticMotionSvgMarkup(motionJson),
          },
        ]
      : []),
    ...(Array.isArray(slides) ? slides : []).map((sl) => ({
      kind: 'content',
      title: String(sl?.title || sl?.heading || 'Slide'),
      subtitle: String(sl?.subtitle || sl?.badge || ''),
      body: String(sl?.body || sl?.summary || ''),
      bullets: Array.isArray(sl?.bullets) ? sl.bullets : [],
    })),
  ];

  const total = normalizedSlides.length;

  const slidesMarkup = normalizedSlides
    .map((sl, idx) => {
      if (sl.kind === 'cover') {
        return `<section class="slide slide-cover${idx === 0 ? ' is-active' : ''}" data-slide-index="${idx}">
          <div class="accent-bar"></div>
          <div class="cover-body">
            <span class="eyebrow">${htmlEscape(labels.generatedBy)}</span>
            <h1>${htmlEscape(sl.title)}</h1>
            <p class="cover-sub">${htmlEscape(sl.subtitle)}</p>
          </div>
          <footer class="slide-footer"><span>${htmlEscape(labels.generatedBy)}</span><span>${idx + 1} / ${total}</span></footer>
        </section>`;
      }
      if (sl.kind === 'flow') {
        return `<section class="slide${idx === 0 ? ' is-active' : ''}" data-slide-index="${idx}">
          <div class="accent-bar"></div>
          <header class="slide-head">
            <h2>${htmlEscape(sl.title)}</h2>
            ${sl.subtitle ? `<span class="badge">${htmlEscape(sl.subtitle)}</span>` : ''}
          </header>
          <div class="slide-body flow-wrap">${sl.svgMarkup}</div>
          <footer class="slide-footer"><span>${htmlEscape(labels.generatedBy)}</span><span>${idx + 1} / ${total}</span></footer>
        </section>`;
      }
      const bulletsHtml =
        sl.bullets.length > 0
          ? `<ul class="bullet-list">${sl.bullets.map((b) => `<li>${htmlEscape(b)}</li>`).join('')}</ul>`
          : '';
      return `<section class="slide${idx === 0 ? ' is-active' : ''}" data-slide-index="${idx}">
        <div class="accent-bar"></div>
        <header class="slide-head">
          <h2>${htmlEscape(sl.title)}</h2>
          ${sl.subtitle ? `<span class="badge">${htmlEscape(sl.subtitle)}</span>` : ''}
        </header>
        <div class="slide-body">
          ${sl.body ? `<p class="lead">${htmlEscape(sl.body)}</p>` : ''}
          ${bulletsHtml}
        </div>
        <footer class="slide-footer"><span>${htmlEscape(labels.generatedBy)}</span><span>${idx + 1} / ${total}</span></footer>
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="${htmlEscape(activeLocale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${htmlEscape(safeNonce)}'; img-src data:;" />
  <title>${htmlEscape(title)} — Slides</title>
  <style>
    :root {
      --paper: #FAF9F6;
      --surface: #FFFFFF;
      --ink: #1C252C;
      --muted: #5A6772;
      --border: #DED9CE;
      --teal: #1E4D5C;
      --teal-soft: #E6F0F2;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #1B2328;
      color: var(--ink);
      font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", system-ui, -apple-system, "Segoe UI", sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      gap: 14px;
    }
    .deck {
      width: min(1120px, 96vw);
      aspect-ratio: 16 / 9;
      position: relative;
    }
    .slide {
      display: none;
      width: 100%;
      height: 100%;
      background: var(--paper);
      border-radius: 10px;
      overflow: hidden;
      flex-direction: column;
      justify-content: space-between;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
    }
    .slide.is-active { display: flex; }
    .accent-bar { height: 10px; background: var(--teal); flex-shrink: 0; }
    .cover-body {
      flex: 1;
      padding: 56px 64px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 18px;
    }
    .eyebrow {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--teal);
    }
    .cover-body h1 {
      margin: 0;
      font-size: clamp(28px, 3.6vw, 46px);
      line-height: 1.25;
      color: var(--teal);
    }
    .cover-sub {
      margin: 0;
      font-size: clamp(16px, 1.8vw, 22px);
      color: var(--muted);
      line-height: 1.6;
    }
    .slide-head {
      padding: 26px 48px 14px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .slide-head h2 {
      margin: 0;
      font-size: clamp(20px, 2.4vw, 30px);
      color: var(--teal);
    }
    .badge {
      background: var(--teal-soft);
      color: var(--teal);
      font-size: 12.5px;
      font-weight: 700;
      padding: 4px 12px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .slide-body {
      flex: 1;
      padding: 24px 48px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      overflow-y: auto;
    }
    .lead {
      margin: 0;
      font-size: clamp(15px, 1.6vw, 20px);
      line-height: 1.65;
      color: var(--ink);
    }
    .bullet-list {
      margin: 0;
      padding-left: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: clamp(14px, 1.45vw, 18px);
      line-height: 1.55;
    }
    .flow-wrap { align-items: center; justify-content: center; }
    .flow-svg { width: 100%; max-height: 100%; height: auto; }
    .slide-footer {
      padding: 10px 48px 14px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: var(--muted);
    }
    .controls {
      width: min(1120px, 96vw);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      color: #E8ECEF;
    }
    .btn-group { display: flex; gap: 8px; align-items: center; }
    .btn {
      background: #273239;
      color: #FFFFFF;
      border: 1px solid #3F4E58;
      border-radius: 7px;
      padding: 7px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-primary { background: var(--teal); border-color: var(--teal); }
    .progress-track {
      flex: 1;
      height: 6px;
      background: #334048;
      border-radius: 999px;
      overflow: hidden;
    }
    .progress-bar {
      height: 100%;
      width: ${Math.round(100 / Math.max(1, total))}%;
      background: #4EA8C3;
      transition: width 0.2s ease;
    }
    @media print {
      @page { size: landscape; margin: 0; }
      body { background: #FFFFFF; padding: 0; display: block; }
      .controls { display: none !important; }
      .deck { width: 100%; aspect-ratio: auto; }
      .slide {
        display: flex !important;
        width: 100vw;
        height: 100vh;
        border-radius: 0;
        box-shadow: none;
        page-break-after: always;
        break-after: page;
      }
      .slide:last-child { page-break-after: auto; break-after: auto; }
    }
  </style>
</head>
<body>
  <main class="deck" id="slide-deck" aria-live="polite">
    ${slidesMarkup}
  </main>
  <nav class="controls" aria-label="Slide navigation">
    <div class="btn-group">
      <button id="slide-prev-btn" type="button" class="btn">${htmlEscape(labels.prev)}</button>
      <button id="slide-next-btn" type="button" class="btn btn-primary">${htmlEscape(labels.next)}</button>
    </div>
    <div class="progress-track"><div id="slide-progress" class="progress-bar"></div></div>
    <div class="btn-group">
      <span id="slide-counter">1 / ${total}</span>
      <button id="slide-print-btn" type="button" class="btn">${htmlEscape(labels.printPdf)}</button>
    </div>
  </nav>
  <script nonce="${htmlEscape(safeNonce)}">
    (function () {
      const slides = Array.from(document.querySelectorAll('.slide'));
      const counter = document.getElementById('slide-counter');
      const bar = document.getElementById('slide-progress');
      let current = 0;

      function show(idx) {
        if (!slides.length) return;
        current = ((idx % slides.length) + slides.length) % slides.length;
        slides.forEach((s, i) => s.classList.toggle('is-active', i === current));
        if (counter) counter.textContent = (current + 1) + ' / ' + slides.length;
        if (bar) bar.style.width = Math.round(((current + 1) / slides.length) * 100) + '%';
      }

      document.getElementById('slide-prev-btn')?.addEventListener('click', () => show(current - 1));
      document.getElementById('slide-next-btn')?.addEventListener('click', () => show(current + 1));
      document.getElementById('slide-print-btn')?.addEventListener('click', () => window.print());
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowRight' || ev.key === ' ' || ev.key === 'PageDown') {
          ev.preventDefault();
          show(current + 1);
        } else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') {
          ev.preventDefault();
          show(current - 1);
        } else if (ev.key === 'Home') {
          show(0);
        } else if (ev.key === 'End') {
          show(slides.length - 1);
        }
      });
      show(0);
    })();
  </script>
</body>
</html>`;
}

function isPureAsciiPrintable(text) {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

function escapePdfAscii(text) {
  return String(text ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

function encodePdfUtf16BeHex(text, { withBom = false } = {}) {
  const s = String(text ?? '');
  let hex = withBom ? 'FEFF' : '';
  for (let i = 0; i < s.length; i += 1) {
    hex += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

function wrapTextForPdf(text, maxUnits) {
  const lines = [];
  const rawParagraphs = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  for (const para of rawParagraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let current = '';
    let units = 0;
    for (const ch of para) {
      const charWidth = ch.charCodeAt(0) > 0x7e ? 1.85 : 1.0;
      if (units + charWidth > maxUnits && current.length > 0) {
        lines.push(current);
        current = ch;
        units = charWidth;
      } else {
        current += ch;
        units += charWidth;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Build a valid PDF 1.4 binary buffer (`%PDF-1.4` ... `xref` ... `%%EOF`)
 * with exact byte offsets, clean typography, automatic A4 pagination, and
 * standard Helvetica + CJK Type0 (`UniJIS-UTF16-H`) support.
 */
function isWinAnsiPrintable(text) {
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (!((code >= 32 && code <= 126) || (code >= 160 && code <= 255))) {
      return false;
    }
  }
  return true;
}

function escapePdfWinAnsi(text) {
  const s = String(text ?? '');
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    const code = s.charCodeAt(i);
    if (ch === '\\') out += '\\\\';
    else if (ch === '(') out += '\\(';
    else if (ch === ')') out += '\\)';
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += '\\' + code.toString(8).padStart(3, '0');
    else out += '?';
  }
  return out;
}

function buildPdfBuffer({
  title = 'Crossea Training Document',
  subtitle = '',
  sections = [],
  glossary = [],
  quiz = [],
  codeSnippet = '',
  locale = 'ja',
} = {}) {
  const labels = getExporterLabels(locale);
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN_X = 48;
  const TOP_Y = 788;
  const BOTTOM_Y = 58;

  const pages = [];
  let commands = [];
  let cursorY = TOP_Y;

  function startNewPage(isFirst) {
    if (commands.length > 0) {
      pages.push(commands.join('\n'));
    }
    commands = [];
    // Top Deep Sea Teal accent band
    commands.push('0.118 0.302 0.361 rg');
    commands.push(`0 ${PAGE_H - 14} ${PAGE_W} 14 re f`);
    cursorY = isFirst ? TOP_Y : TOP_Y + 6;
  }

  function ensureSpace(neededHeight) {
    if (cursorY - neededHeight < BOTTOM_Y) {
      startNewPage(false);
    }
  }

  function drawLine(text, { fontSize = 11, bold = false, color = '0.110 0.145 0.173', indent = 0, lineGap = 5 } = {}) {
    const clean = String(text ?? '');
    ensureSpace(fontSize + lineGap);
    if (clean.trim().length > 0) {
      const winAnsi = isWinAnsiPrintable(clean);
      const fontKey = winAnsi ? (bold ? '/F1B' : '/F1') : '/F2';
      const payload = winAnsi ? `(${escapePdfWinAnsi(clean)})` : encodePdfUtf16BeHex(clean, { withBom: false });
      commands.push('BT');
      commands.push(`${color} rg`);
      commands.push(`${fontKey} ${fontSize} Tf`);
      commands.push(`1 0 0 1 ${MARGIN_X + indent} ${Math.round(cursorY)} Tm`);
      commands.push(`${payload} Tj`);
      commands.push('ET');
    }
    cursorY -= fontSize + lineGap;
  }

  startNewPage(true);

  // Title & subtitle
  for (const line of wrapTextForPdf(String(title || 'Crossea Training Document'), 42)) {
    drawLine(line, { fontSize: 19, bold: true, color: '0.118 0.302 0.361', lineGap: 7 });
  }
  if (subtitle) {
    for (const line of wrapTextForPdf(String(subtitle), 72)) {
      drawLine(line, { fontSize: 10.5, color: '0.353 0.404 0.447', lineGap: 5 });
    }
  }
  // Append glossary, quiz, and redacted code excerpt as synthetic PDF sections when supplied
  const extraSections = [];
  if (Array.isArray(glossary) && glossary.length > 0) {
    extraSections.push({
      heading: labels.glossaryHeading || (locale === 'ja' ? '重要キーワード用語集' : 'Key Terminology Glossary'),
      bullets: glossary.slice(0, 20).map((g) => `${g.term || ''}: ${g.explanation || g.definition || ''}`),
    });
  }
  if (Array.isArray(quiz) && quiz.length > 0) {
    extraSections.push({
      heading: labels.quizHeading || (locale === 'ja' ? '理解度チェック' : 'Comprehension Self-Check'),
      bullets: quiz.slice(0, 10).map((q, idx) => `Q${idx + 1}. ${q.question || ''} - ${q.explanation || ''}`),
    });
  }
  if (String(codeSnippet || '').trim()) {
    extraSections.push({
      heading: locale === 'ja' ? '対象ソースコード抜粋（ZDR 秘匿マスク済）' : 'Source Code Excerpt (ZDR Redacted)',
      body: String(codeSnippet).split('\n').slice(0, 45).join('\n'),
    });
  }
  if (extraSections.length > 0) {
    sections = [...(Array.isArray(sections) ? sections : []), ...extraSections];
  }
  cursorY -= 6;
  commands.push('0.871 0.851 0.808 RG 1 w');
  commands.push(`${MARGIN_X} ${Math.round(cursorY)} m ${PAGE_W - MARGIN_X} ${Math.round(cursorY)} l S`);
  cursorY -= 16;

  for (const rawSec of Array.isArray(sections) ? sections : []) {
    const sec = normalizeSection(rawSec);
    if (sec.heading) {
      cursorY -= 4;
      const headingText = sec.badge ? `${sec.heading} (${sec.badge})` : sec.heading;
      for (const line of wrapTextForPdf(headingText, 56)) {
        drawLine(line, { fontSize: 13.5, bold: true, color: '0.118 0.302 0.361', lineGap: 6 });
      }
    }
    if (sec.body) {
      for (const line of wrapTextForPdf(sec.body, 74)) {
        drawLine(line, { fontSize: 10.5, color: '0.110 0.145 0.173', lineGap: 5 });
      }
    }
    for (const bullet of sec.bullets) {
      for (const line of wrapTextForPdf(`- ${bullet}`, 68)) {
        drawLine(line, { fontSize: 10.5, color: '0.110 0.145 0.173', indent: 14, lineGap: 4 });
      }
    }
    if (sec.tip) {
      for (const line of wrapTextForPdf(sec.tip, 72)) {
        drawLine(line, { fontSize: 9.5, color: '0.353 0.404 0.447', lineGap: 4 });
      }
    }
    cursorY -= 8;
  }

  if (commands.length > 0) {
    pages.push(commands.join('\n'));
  }

  // Add subtle footer with page number to each page stream
  const totalPages = pages.length;
  const finalStreams = pages.map((streamBody, idx) => {
    const footerText = `${labels.generatedBy} - Page ${idx + 1} / ${totalPages}`;
    const ascii = isPureAsciiPrintable(footerText);
    const fontKey = ascii ? '/F1' : '/F2';
    const payload = ascii ? `(${escapePdfAscii(footerText)})` : encodePdfUtf16BeHex(footerText, { withBom: false });
    return `${streamBody}\nBT\n0.353 0.404 0.447 rg\n${fontKey} 8.5 Tf\n1 0 0 1 ${MARGIN_X} 28 Tm\n${payload} Tj\nET\n`;
  });

  // Assemble PDF objects with exact byte offsets
  const objects = [];
  const pageObjNums = [];
  const firstPageObjNum = 8;

  for (let i = 0; i < finalStreams.length; i += 1) {
    pageObjNums.push(firstPageObjNum + i * 2);
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = '<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiKakuGo-W5-UniJIS-UTF16-H /Encoding /UniJIS-UTF16-H /DescendantFonts [6 0 R] >>';
  objects[6] = '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiKakuGo-W5 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /DW 1000 >>';
  objects[7] = `<< /Title ${encodePdfUtf16BeHex(title, { withBom: true })} /Subject ${encodePdfUtf16BeHex(subtitle, { withBom: true })} /Creator (Crossea IDE-ON) /Producer (Crossea IDE-ON PDF 1.4 Exporter) >>`;

  for (let i = 0; i < finalStreams.length; i += 1) {
    const pageNum = firstPageObjNum + i * 2;
    const contentNum = pageNum + 1;
    const streamBuf = Buffer.from(finalStreams[i], 'utf8');
    objects[pageNum] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F1B 4 0 R /F2 5 0 R >> >> /Contents ${contentNum} 0 R >>`;
    objects[contentNum] = `<< /Length ${streamBuf.length} >>\nstream\n${finalStreams[i]}endstream`;
  }

  const chunks = [];
  const offsets = [0];
  const headerBuf = Buffer.from([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // binary comment
  ]);
  chunks.push(headerBuf);
  let bytePos = headerBuf.length;

  const totalObjCount = objects.length - 1;
  for (let id = 1; id <= totalObjCount; id += 1) {
    offsets[id] = bytePos;
    const objBuf = Buffer.from(`${id} 0 obj\n${objects[id]}\nendobj\n`, 'utf8');
    chunks.push(objBuf);
    bytePos += objBuf.length;
  }

  const xrefOffset = bytePos;
  const xrefLines = [`xref\n0 ${totalObjCount + 1}\n`, '0000000000 65535 f \n'];
  for (let id = 1; id <= totalObjCount; id += 1) {
    xrefLines.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${totalObjCount + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'utf8'));

  return Buffer.concat(chunks);
}

/**
 * Build a unified structured export payload from a `generateTrainingPack()` result
 * so `.docx`, `.pptx`, `.slides.html`, `.pdf`, and Hub Google Workspace APIs share one source of truth.
 */
function buildExportPayloadFromTrainingPack(pack) {
  const meta = pack?.motionJson?.metadata || {};
  const summary = pack?.summary || {};
  const filename = String(summary.filename || meta.filename || 'source.txt');
  const languageLabel = String(summary.languageLabel || meta.languageLabel || 'Source Code');
  const level = String(summary.level || meta.level || 'beginner');
  const locale = resolveLocale(summary.locale || meta.locale || 'ja');
  const title = `${filename} — Crossea Training (${languageLabel})`;
  const subtitle = `${meta.projectName || 'Workspace'} | Level: ${level} | ${summary.lineCount || 0} lines`;

  const walkthrough = Array.isArray(pack?.walkthroughBlocks) ? pack.walkthroughBlocks : [];
  const scenes = Array.isArray(pack?.motionJson?.scenes) ? pack.motionJson.scenes : [];
  const glossary = (Array.isArray(pack?.glossaryItems) ? pack.glossaryItems : []).map((item) => {
    const explanation = String(item?.explanation || item?.definition || item?.def || '');
    const definition = String(item?.definition || item?.explanation || item?.def || '');
    return {
      ...(item && typeof item === 'object' ? item : {}),
      term: String(item?.term || ''),
      explanation,
      definition,
    };
  });
  const quiz = (Array.isArray(pack?.quizItems) ? pack.quizItems : []).map((item) => {
    const answerIndex = Number.isInteger(item?.answerIndex)
      ? item.answerIndex
      : Number(item?.correctIndex || 0);
    const correctIndex = Number.isInteger(item?.correctIndex)
      ? item.correctIndex
      : Number(item?.answerIndex || 0);
    return {
      ...(item && typeof item === 'object' ? item : {}),
      answerIndex,
      correctIndex,
    };
  });
  const codeSnippet = String(pack?.codeSnippet || '');
  const htmlContent = String(pack?.htmlContent || '');

  const focusSpot = pack?.focusSpotlight && typeof pack.focusSpotlight === 'object' ? pack.focusSpotlight : null;
  const theoryPillars = Array.isArray(pack?.programTheory?.pillars) ? pack.programTheory.pillars : [];
  const functionDives = Array.isArray(pack?.functionDeepDives) ? pack.functionDeepDives : [];
  const lifecyclePhases = Array.isArray(pack?.lifecyclePlaybook) ? pack.lifecyclePlaybook : [];

  const sections = [
    ...(focusSpot
      ? [
          {
            heading: locale === 'ja' ? `選択中の出力焦点: ${focusSpot.label}` : `Selected Focus Lens: ${focusSpot.label}`,
            badge: 'FOCUS',
            body: `${focusSpot.tagline} (${focusSpot.crosseaTools})`,
            bullets: [...(focusSpot.nonCodeWork || []), ...(focusSpot.codeWork || [])],
          },
        ]
      : []),
    ...(walkthrough.length > 0
      ? walkthrough.map((blk) => ({
          heading: blk.title,
          badge: `${blk.badge} · ${blk.lines}`,
          body: blk.summary,
          tip: blk.tip,
        }))
      : scenes.map((sc) => ({
          heading: sc.calloutTitle || sc.title,
          badge: sc.chapterLabel || '',
          body: sc.calloutBody || '',
        }))),
    ...(theoryPillars.length > 0
      ? [
          {
            heading: locale === 'ja' ? 'なぜこのプログラムが成り立つのか（理論と実践）' : 'Why This Program Works (Theory & Practice)',
            badge: 'THEORY',
            body: String(pack?.programTheory?.intro || ''),
            bullets: theoryPillars.map((p) => `${p.badge} ${p.title}: ${p.theory} / ${p.practice}`),
          },
        ]
      : []),
    ...(functionDives.length > 0
      ? [
          {
            heading: locale === 'ja' ? 'なぜその関数・構文を使うのか（理論・仕組み・実践・代替案）' : 'Why Each Function & Construct Is Used',
            badge: 'DEEP DIVE',
            body: '',
            bullets: functionDives.slice(0, 6).map((d) => `${d.name} (${d.lineRange}): ${d.whyTheory} | ${d.practiceAndPitfalls}`),
          },
        ]
      : []),
    ...(lifecyclePhases.length > 0
      ? [
          {
            heading: locale === 'ja' ? '開発全 6 工程の仕組みと思考法（想像→企画→PM→開発→QA→セキュリティ→運用）' : '6-Phase Software Engineering Lifecycle Playbook',
            badge: 'LIFECYCLE',
            body: '',
            bullets: lifecyclePhases.map((ph) => `Phase ${ph.stepNumber} ${ph.title}: ${ph.goal} / ${ph.mindset}`),
          },
        ]
      : []),
  ];

  const slides = [
    ...(focusSpot
      ? [
          {
            title: locale === 'ja' ? `出力の焦点: ${focusSpot.label}` : `Focus Lens: ${focusSpot.label}`,
            subtitle: focusSpot.crosseaTools || '',
            body: focusSpot.tagline || '',
            bullets: [...(focusSpot.nonCodeWork || []), ...(focusSpot.codeWork || [])].slice(0, 5),
          },
        ]
      : []),
    ...scenes.map((sc) => ({
      title: sc.title || sc.chapterLabel,
      subtitle: sc.chapterLabel || '',
      body: sc.calloutBody || '',
      bullets: Array.isArray(sc.focusLines) ? [`Focus lines: L${sc.focusLines[0]}–L${sc.focusLines[1]}`] : [],
    })),
    ...(theoryPillars.length > 0
      ? [
          {
            title: locale === 'ja' ? 'なぜこのプログラムが成り立つのか（理論と実践）' : 'Why This Program Works',
            subtitle: 'Theory & Practice',
            body: String(pack?.programTheory?.intro || ''),
            bullets: theoryPillars.map((p) => `${p.badge}: ${p.title}`),
          },
        ]
      : []),
    ...(functionDives.length > 0
      ? [
          {
            title: locale === 'ja' ? 'なぜその関数・構文を使うのか（理論と代替案）' : 'Why Each Function & Construct Is Used',
            subtitle: 'Function Deep Dive',
            body: '',
            bullets: functionDives.slice(0, 4).map((d) => `${d.name} (${d.lineRange}): ${d.whyTheory}`),
          },
        ]
      : []),
    ...(lifecyclePhases.length > 0
      ? [
          {
            title: locale === 'ja' ? '開発全 6 工程の仕組みと思考法' : '6-Phase Engineering Lifecycle',
            subtitle: 'Planning -> PM -> Dev -> QA -> Security -> Ops',
            body: '',
            bullets: lifecyclePhases.map((ph) => `${ph.stepNumber}. ${ph.title} — ${ph.mindset}`),
          },
        ]
      : []),
    ...walkthrough.map((blk) => ({
      title: blk.title,
      subtitle: `${blk.badge} (${blk.lines})`,
      body: blk.summary,
      bullets: blk.tip ? [blk.tip] : [],
    })),
  ];

  return {
    slug: String(pack?.slug || meta.slug || 'training-doc'),
    title,
    subtitle,
    filename,
    language: String(summary.language || meta.language || 'generic'),
    languageLabel,
    level,
    focus: String(pack?.focus || summary.focus || 'all'),
    locale,
    sections: Array.isArray(pack?.sections) && pack.sections.length > 0 ? pack.sections : sections,
    slides,
    slidesData: slides,
    glossary,
    quiz,
    codeSnippet,
    code: codeSnippet,
    htmlContent,
    motionJson: pack?.motionJson || null,
  };
}

/**
 * Strip heavyweight unneeded fields per target format and enforce a <180KB safety cap
 * so Hub `/api/v1/ide-on/export/office` (200KB cap) never fails with HTTP 413.
 */
function prepareHubExportPayload(exportPayload, format) {
  const fmt = String(format || '').trim().toLowerCase();
  const base = {
    format: fmt,
    title: String(exportPayload?.title || 'Crossea Document'),
    subtitle: String(exportPayload?.subtitle || ''),
    filename: String(exportPayload?.filename || ''),
    language: String(exportPayload?.language || ''),
    level: String(exportPayload?.level || 'beginner'),
    focus: String(exportPayload?.focus || 'all'),
    locale: String(exportPayload?.locale || 'ja'),
  };

  if (fmt === 'mp4' || fmt === 'motion_json') {
    return {
      ...base,
      motionJson: exportPayload?.motionJson || null,
    };
  }
  if (fmt === 'google_slides' || fmt === 'pptx' || fmt === 'slides_html') {
    return {
      ...base,
      slidesData: Array.isArray(exportPayload?.slidesData)
        ? exportPayload.slidesData.slice(0, 24)
        : Array.isArray(exportPayload?.slides)
          ? exportPayload.slides.slice(0, 24)
          : [],
      sections: Array.isArray(exportPayload?.sections) ? exportPayload.sections.slice(0, 20) : [],
    };
  }
  if (fmt === 'google_sheets') {
    return {
      ...base,
      sections: Array.isArray(exportPayload?.sections) ? exportPayload.sections.slice(0, 30) : [],
      glossary: Array.isArray(exportPayload?.glossary) ? exportPayload.glossary.slice(0, 30) : [],
    };
  }
  // google_docs / docx / pdf / html: send structured sections + compact code excerpt (never duplicate 150KB htmlContent + full code)
  const payload = {
    ...base,
    sections: Array.isArray(exportPayload?.sections) ? exportPayload.sections.slice(0, 30) : [],
    glossary: Array.isArray(exportPayload?.glossary) ? exportPayload.glossary.slice(0, 25) : [],
    quiz: Array.isArray(exportPayload?.quiz) ? exportPayload.quiz.slice(0, 10) : [],
    code: String(exportPayload?.code || exportPayload?.codeSnippet || '').slice(0, 40_000),
  };
  if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 180_000) {
    payload.code = payload.code.slice(0, 12_000);
  }
  return payload;
}

/**
 * Call Crossea Hub's fast cloud Office / Google Workspace / MP4 conversion API:
 * `POST ${hubOrigin}/api/v1/ide-on/export/office`
 * Strictly validates trusted Crossea origin, API key prefix, and export format.
 */
async function exportToHubOfficeApi({
  hubOrigin = DEFAULT_HUB_ORIGIN,
  apiKey,
  payload = {},
  fetchFn,
  fetchImpl,
} = {}) {
  const { hubOrigin: safeOrigin } = resolveTrustedEndpoint(`${hubOrigin || DEFAULT_HUB_ORIGIN}/v1/ide-on/mcp`);
  const defaultConnectUrl = `${safeOrigin}/ide-on#oauth-connectors-heading`;
  const emptyBase = (fmt) => ({
    format: fmt,
    webViewLink: null,
    downloadUrl: null,
    fileId: null,
    exportUrls: null,
    contentBase64: null,
    contentText: null,
    filename: null,
    mimeType: null,
    needsOAuth: false,
    connectUrl: null,
    message: '',
  });
  const token = String(apiKey || '').trim();
  if (!token || (!token.startsWith('tdc_live_') && !token.startsWith('tdc_oat_'))) {
    return {
      ok: false,
      ...emptyBase(String(payload?.format || '')),
      error: 'invalid_api_key',
    };
  }

  const format = String(payload?.format || '').trim().toLowerCase();
  if (!EXPORT_FORMAT_SET.has(format)) {
    return {
      ok: false,
      ...emptyBase(format),
      error: 'invalid_export_format',
    };
  }

  const doFetch = fetchFn || fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return {
      ok: false,
      ...emptyBase(format),
      error: 'fetch_unavailable',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await doFetch(`${safeOrigin}/api/v1/ide-on/export/office`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ ...payload, format }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    const gw = (data && typeof data.googleWorkspace === 'object' && data.googleWorkspace) || {};

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        ...emptyBase(format),
        message: String(data?.message || ''),
        error: 'unauthorized',
        status: res.status,
      };
    }

    const errCode = String(gw.error || data?.error || data?.code || '');
    const requiresOAuth =
      gw.mode === 'oauth_required_or_ready_payload' ||
      Boolean(data?.needsOAuth) ||
      Boolean(gw.needsOAuth) ||
      res.status === 412 ||
      /oauth|google_not_connected|connector_required/i.test(errCode);

    if (!res.ok) {
      return {
        ok: false,
        ...emptyBase(format),
        needsOAuth: requiresOAuth,
        connectUrl: requiresOAuth
          ? String(gw.authConnectUrl || data?.authConnectUrl || data?.connectUrl || defaultConnectUrl)
          : null,
        message: String(gw.message || data?.message || data?.detail || ''),
        error: errCode || `http_${res.status}`,
        status: res.status,
      };
    }

    if (gw.mode === 'oauth_required_or_ready_payload' || data?.needsOAuth || gw.needsOAuth) {
      return {
        ok: false,
        ...emptyBase(String(data?.format || format)),
        needsOAuth: true,
        connectUrl: String(gw.authConnectUrl || data?.authConnectUrl || data?.connectUrl || defaultConnectUrl),
        message: String(gw.message || data?.message || ''),
        error: 'oauth_required',
      };
    }

    if (data?.ok === false || gw.ok === false) {
      return {
        ok: false,
        ...emptyBase(String(data?.format || format)),
        message: String(gw.message || data?.message || data?.detail || ''),
        error: String(gw.error || data?.error || data?.detail || 'export_failed'),
      };
    }

    const rawWebViewLink = gw.webViewLink || data?.webViewLink || null;
    const rawFileId = gw.fileId || data?.fileId || null;

    return {
      ok: true,
      format: String(data?.format || format),
      webViewLink: rawWebViewLink ? String(rawWebViewLink) : null,
      downloadUrl: data?.downloadUrl ? String(data.downloadUrl) : null,
      fileId: rawFileId ? String(rawFileId) : null,
      exportUrls: gw.exportUrls || data?.exportUrls || null,
      contentBase64: data?.contentBase64 ? String(data.contentBase64) : null,
      contentText: data?.contentText ?? null,
      filename: data?.filename ? String(data.filename) : null,
      mimeType: data?.mimeType ? String(data.mimeType) : null,
      needsOAuth: false,
      connectUrl: null,
      message: String(gw.message || data?.message || ''),
      error: null,
    };
  } catch {
    return {
      ok: false,
      ...emptyBase(format),
      error: 'network_error',
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  EXPORT_FORMATS,
  EXPORT_FORMAT_SET,
  crc32,
  buildZip,
  buildDocxBuffer,
  buildPptxBuffer,
  buildSlidesHtml,
  buildPdfBuffer,
  buildExportPayloadFromTrainingPack,
  prepareHubExportPayload,
  exportToHubOfficeApi,
};
