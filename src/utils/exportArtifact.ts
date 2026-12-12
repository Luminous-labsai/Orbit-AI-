import { ArtifactItem } from '../types/orbit';

function stripInlineMarkdownForPlainText(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .trim();
}

export function formatArtifactAsMarkdown(artifact: ArtifactItem): string {
  const dateStr = new Date().toISOString().split('T')[0];
  const header = [
    '---',
    `title: "${artifact.title.replace(/"/g, '\\"')}"`,
    `kind: ${artifact.kind}`,
    `version: v${artifact.version}`,
    `exported: "${dateStr}"`,
    'generator: "Orbit AI Agent Workspace"',
    '---',
    '',
  ].join('\n');

  if (artifact.kind === 'slides' && artifact.slides && artifact.slides.length > 0) {
    const slideMarkdown = artifact.slides
      .map(
        (s, i) =>
          `## Slide ${i + 1}: ${s.title}\n*${s.kicker}*\n\n${s.bullets
            .map((b) => `- ${b}`)
            .join('\n')}${s.note ? `\n\n> Speaker Note: ${s.note}` : ''}`
      )
      .join('\n\n---\n\n');
    return `${header}# ${artifact.title}\n\n${slideMarkdown}\n`;
  }

  if (artifact.kind === 'table' && artifact.tableData) {
    const hasEmbeddedPipeTable = /^\|[^\n]+\|\s*$/m.test(artifact.content);
    if (hasEmbeddedPipeTable && artifact.content.trim().length > 0) {
      const body = artifact.content.trimStart().startsWith('#')
        ? artifact.content
        : `# ${artifact.title}\n\n${artifact.content}`;
      return `${header}${body}\n`;
    }
    const headers = artifact.tableData.headers;
    const headerRow = `| ${headers.join(' | ')} |`;
    const sepRow = `| ${headers.map(() => '---').join(' | ')} |`;
    const rows = artifact.tableData.rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
    return `${header}# ${artifact.title}\n\n${headerRow}\n${sepRow}\n${rows}\n`;
  }

  return `${header}${artifact.content}\n`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineHtml(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`\n]+)`/g, '<code style="background:#f3f4f6;padding:1px 4px;border-radius:4px;font-family:monospace;">$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '<em>$1</em>');
}

export function formatArtifactAsDocxHtml(artifact: ArtifactItem): string {
  const title = escapeHtml(artifact.title);
  let bodyHtml = '';

  if (artifact.kind === 'slides' && artifact.slides) {
    bodyHtml = artifact.slides
      .map(
        (s, idx) => `
        <div style="page-break-after: always; padding: 24px; border: 1px solid #dcdcdc; margin-bottom: 24px; border-radius: 8px;">
          <p style="color: #6366f1; font-size: 11pt; font-weight: bold; text-transform: uppercase;">${escapeHtml(s.kicker)}</p>
          <h2 style="color: #111827; font-size: 18pt; margin-top: 8px;">${idx + 1}. ${escapeHtml(s.title)}</h2>
          <ul style="margin-top: 16px; line-height: 1.6; font-size: 12pt;">
            ${s.bullets.map((b) => `<li style="margin-bottom: 8px;">${formatInlineHtml(b)}</li>`).join('')}
          </ul>
          ${s.note ? `<p style="margin-top: 20px; font-style: italic; color: #6b7280; font-size: 10pt;">Speaker note: ${formatInlineHtml(s.note)}</p>` : ''}
        </div>
      `
      )
      .join('');
  } else if (artifact.kind === 'table' && artifact.tableData) {
    bodyHtml = `
      <table style="width: 100%; border-collapse: collapse; margin-top: 16px; font-family: sans-serif;">
        <thead>
          <tr style="background-color: #f3f4f6;">
            ${artifact.tableData.headers
              .map(
                (h) =>
                  `<th style="border: 1px solid #d1d5db; padding: 10px; text-align: left; font-size: 11pt;">${formatInlineHtml(h)}</th>`
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${artifact.tableData.rows
            .map(
              (row) => `
            <tr>
              ${row
                .map(
                  (c) =>
                    `<td style="border: 1px solid #d1d5db; padding: 8px 10px; font-size: 10.5pt;">${formatInlineHtml(c)}</td>`
                )
                .join('')}
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;
  } else {
    // Simple HTML paragraphs from markdown
    const htmlParas = artifact.content
      .split('\n\n')
      .map((block) => {
        const trimmed = block.trim();
        if (trimmed.startsWith('# ')) {
          return `<h1 style="color: #111827; font-size: 20pt; margin-top: 24px;">${formatInlineHtml(trimmed.slice(2))}</h1>`;
        }
        if (trimmed.startsWith('## ')) {
          return `<h2 style="color: #1f2937; font-size: 16pt; margin-top: 20px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px;">${formatInlineHtml(trimmed.slice(3))}</h2>`;
        }
        if (trimmed.startsWith('### ')) {
          return `<h3 style="color: #374151; font-size: 13pt; margin-top: 16px;">${formatInlineHtml(trimmed.slice(4))}</h3>`;
        }
        if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
          return `<hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />`;
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          const items = trimmed
            .split('\n')
            .map((li) => `<li style="margin-bottom: 6px;">${formatInlineHtml(li.replace(/^[-*]\s*/, ''))}</li>`)
            .join('');
          return `<ul style="line-height: 1.6; margin-left: 20px;">${items}</ul>`;
        }
        return `<p style="line-height: 1.65; margin-bottom: 12px; font-size: 11pt; color: #1f2937;">${formatInlineHtml(trimmed).replace(/\n/g, '<br/>')}</p>`;
      })
      .join('\n');
    bodyHtml = htmlParas;
  }

  return `<!DOCTYPE html>
<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page {
      margin: 1.0in;
      size: letter;
    }
    body {
      font-family: 'Calibri', 'Segoe UI', Arial, sans-serif;
      font-size: 11pt;
      color: #1f2937;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div style="border-bottom: 2px solid #0e7c7b; padding-bottom: 8px; margin-bottom: 24px;">
    <h1 style="color: #0e7c7b; font-size: 22pt; margin: 0;">${title}</h1>
    <p style="color: #6b7280; font-size: 9.5pt; margin-top: 4px;">
      Version ${artifact.version} · Orbit AI Agent Workspace · Exported on ${new Date().toLocaleDateString()}
    </p>
  </div>
  ${bodyHtml}
</body>
</html>`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildWordParagraphXml(
  text: string,
  options: {
    bold?: boolean;
    italic?: boolean;
    sizeHalfPts?: number;
    colorHex?: string;
    spacingAfter?: number;
    spacingBefore?: number;
  } = {}
): string {
  const cleanText = stripInlineMarkdownForPlainText(text);
  const rPrParts: string[] = [];
  if (options.bold) rPrParts.push('<w:b/>');
  if (options.italic) rPrParts.push('<w:i/>');
  if (options.sizeHalfPts) rPrParts.push(`<w:sz w:val="${options.sizeHalfPts}"/>`);
  if (options.colorHex) rPrParts.push(`<w:color w:val="${options.colorHex}"/>`);
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

  const pPrParts: string[] = [];
  if (options.spacingBefore !== undefined || options.spacingAfter !== undefined) {
    pPrParts.push(
      `<w:spacing${options.spacingBefore !== undefined ? ` w:before="${options.spacingBefore}"` : ''}${
        options.spacingAfter !== undefined ? ` w:after="${options.spacingAfter}"` : ''
      }/>`
    );
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';

  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(cleanText)}</w:t></w:r></w:p>`;
}

function buildWordTableXml(headers: string[], rows: string[][]): string {
  const colCount = Math.max(1, headers.length);
  const colWidth = Math.floor(9000 / colCount);
  const gridCols = Array.from({ length: colCount }, () => `<w:gridCol w:w="${colWidth}"/>`).join('');

  const buildRow = (cells: string[], isHeader: boolean) => {
    const normalizedCells = Array.from({ length: colCount }, (_, idx) => cells[idx] ?? '');
    const cellsXml = normalizedCells
      .map((cellText) => {
        const shading = isHeader
          ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>'
          : '';
        return `<w:tc><w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/>${shading}</w:tcPr>${buildWordParagraphXml(
          cellText,
          { bold: isHeader, sizeHalfPts: 21, spacingAfter: 60 }
        )}</w:tc>`;
      })
      .join('');
    return `<w:tr>${cellsXml}</w:tr>`;
  };

  return [
    '<w:tbl>',
    '<w:tblPr>',
    '<w:tblW w:w="9000" w:type="dxa"/>',
    '<w:tblBorders>',
    '<w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>',
    '<w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>',
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>',
    '<w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/>',
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>',
    '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>',
    '</w:tblBorders>',
    '</w:tblPr>',
    `<w:tblGrid>${gridCols}</w:tblGrid>`,
    buildRow(headers, true),
    ...rows.map((r) => buildRow(r, false)),
    '</w:tbl>',
  ].join('');
}

function buildMarkdownBodyXml(markdown: string): string {
  const lines = markdown.split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      for (const codeLine of codeLines) {
        blocks.push(buildWordParagraphXml(codeLine || ' ', { sizeHalfPts: 20, spacingAfter: 40 }));
      }
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        buildWordParagraphXml('────────────────────────────────', {
          colorHex: 'D1D5DB',
          spacingBefore: 100,
          spacingAfter: 100,
        })
      );
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        buildWordParagraphXml(headingMatch[2], {
          bold: true,
          sizeHalfPts: level === 1 ? 34 : level === 2 ? 28 : 24,
          colorHex: '111827',
          spacingBefore: 200,
          spacingAfter: 100,
        })
      );
      i++;
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].trim().startsWith('|') &&
      lines[i + 1].includes('-')
    ) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(buildWordTableXml(headers, rows));
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      blocks.push(
        buildWordParagraphXml(`• ${trimmed.slice(2).trim()}`, {
          sizeHalfPts: 22,
          spacingAfter: 80,
        })
      );
      i++;
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      blocks.push(
        buildWordParagraphXml(trimmed, {
          sizeHalfPts: 22,
          spacingAfter: 80,
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('>')) {
      blocks.push(
        buildWordParagraphXml(trimmed.replace(/^>\s?/, ''), {
          italic: true,
          sizeHalfPts: 22,
          colorHex: '4B5563',
          spacingAfter: 100,
        })
      );
      i++;
      continue;
    }

    blocks.push(
      buildWordParagraphXml(trimmed, {
        sizeHalfPts: 22,
        colorHex: '1F2937',
        spacingAfter: 120,
      })
    );
    i++;
  }

  return blocks.join('');
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZipBytes(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const sum = crc32(data);

    const localHeader = new Uint8Array(30);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);

    localParts.push(localHeader, nameBytes, data);

    const centralHeader = new Uint8Array(46);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true); // stored
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + data.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}

export function buildArtifactDocxBytes(artifact: ArtifactItem): Uint8Array {
  const encoder = new TextEncoder();
  const dateStr = new Date().toISOString().split('T')[0];

  const headerXml = [
    buildWordParagraphXml(artifact.title, {
      bold: true,
      sizeHalfPts: 36,
      colorHex: '0E7C7B',
      spacingAfter: 80,
    }),
    buildWordParagraphXml(
      `Version v${artifact.version} · Orbit AI Agent Workspace · Exported on ${dateStr}`,
      {
        sizeHalfPts: 19,
        colorHex: '6B7280',
        spacingAfter: 240,
      }
    ),
  ].join('');

  let bodyXml = '';
  if (artifact.kind === 'slides' && artifact.slides && artifact.slides.length > 0) {
    bodyXml = artifact.slides
      .map((s, idx) =>
        [
          buildWordParagraphXml(s.kicker, {
            bold: true,
            sizeHalfPts: 20,
            colorHex: '6366F1',
            spacingBefore: 200,
            spacingAfter: 40,
          }),
          buildWordParagraphXml(`${idx + 1}. ${s.title}`, {
            bold: true,
            sizeHalfPts: 28,
            colorHex: '111827',
            spacingAfter: 100,
          }),
          ...s.bullets.map((b) =>
            buildWordParagraphXml(`• ${b}`, {
              sizeHalfPts: 22,
              colorHex: '1F2937',
              spacingAfter: 80,
            })
          ),
          ...(s.note
            ? [
                buildWordParagraphXml(`Speaker note: ${s.note}`, {
                  italic: true,
                  sizeHalfPts: 20,
                  colorHex: '6B7280',
                  spacingBefore: 60,
                  spacingAfter: 160,
                }),
              ]
            : []),
        ].join('')
      )
      .join('');
  } else if (artifact.kind === 'table' && artifact.tableData) {
    const hasEmbeddedPipeTable = /^\|[^\n]+\|\s*$/m.test(artifact.content);
    bodyXml =
      hasEmbeddedPipeTable && artifact.content.trim().length > 0
        ? buildMarkdownBodyXml(artifact.content)
        : buildWordTableXml(artifact.tableData.headers, artifact.tableData.rows);
  } else {
    bodyXml = buildMarkdownBodyXml(artifact.content);
  }

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${headerXml}${bodyXml}<w:sectPr/></w:body>` +
    '</w:document>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const relsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const documentRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

  return buildStoredZipBytes([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(relsXml) },
    { name: 'word/_rels/document.xml.rels', data: encoder.encode(documentRelsXml) },
    { name: 'word/document.xml', data: encoder.encode(documentXml) },
  ]);
}

export function downloadBlob(
  filename: string,
  content: string | Blob | Uint8Array,
  mimeType: string
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  try {
    const blob =
      content instanceof Blob
        ? content
        : content instanceof Uint8Array
        ? new Blob([content.slice().buffer], { type: mimeType })
        : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

function extractEmbeddedMarkdownTable(
  markdown: string
): { headers: string[]; rows: string[][] } | null {
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i].trim();
    const next = lines[i + 1].trim();
    if (
      line.startsWith('|') &&
      next.startsWith('|') &&
      /^[\s|:-]+$/.test(next.replace(/\|/g, '')) &&
      next.includes('-')
    ) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => stripInlineMarkdownForPlainText(c.trim()));

      const headers = parseRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        rows.push(parseRow(lines[j]));
        j++;
      }
      if (headers.length > 0) {
        return { headers, rows };
      }
    }
  }
  return null;
}

export function extractArtifactTableData(artifact: ArtifactItem): {
  headers: string[];
  rows: string[][];
} {
  if (artifact.tableData && artifact.tableData.headers.length > 0) {
    return {
      headers: artifact.tableData.headers.map((h) => stripInlineMarkdownForPlainText(h)),
      rows: artifact.tableData.rows.map((r) =>
        r.map((cell) => stripInlineMarkdownForPlainText(cell))
      ),
    };
  }

  const embedded = extractEmbeddedMarkdownTable(artifact.content);
  if (embedded) return embedded;

  if (artifact.kind === 'slides' && artifact.slides && artifact.slides.length > 0) {
    return {
      headers: ['Slide', 'Kicker', 'Title', 'Key Points', 'Speaker Note'],
      rows: artifact.slides.map((s, idx) => [
        String(idx + 1),
        s.kicker,
        s.title,
        s.bullets.map((b) => stripInlineMarkdownForPlainText(b)).join('; '),
        s.note ? stripInlineMarkdownForPlainText(s.note) : '',
      ]),
    };
  }

  const sections: string[][] = [];
  let currentSection = artifact.title;
  for (const rawLine of artifact.content.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) continue;
    const heading = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      currentSection = stripInlineMarkdownForPlainText(heading[1]);
      continue;
    }
    const cleanLine = stripInlineMarkdownForPlainText(trimmed.replace(/^[-*]\s+/, ''));
    if (cleanLine) {
      sections.push([currentSection, cleanLine]);
    }
  }
  return {
    headers: ['Section', 'Content'],
    rows: sections.length > 0 ? sections : [[artifact.title, '']],
  };
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ');
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function formatArtifactAsCsv(artifact: ArtifactItem): string {
  const table = extractArtifactTableData(artifact);
  const colCount = Math.max(1, table.headers.length);
  const padRow = (cells: string[]) =>
    Array.from({ length: colCount }, (_, idx) => escapeCsvCell(cells[idx] ?? '')).join(',');
  const lines = [padRow(table.headers), ...table.rows.map((r) => padRow(r))];
  return `${lines.join('\r\n')}\r\n`;
}

function toExcelColName(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

export function buildArtifactXlsxBytes(artifact: ArtifactItem): Uint8Array {
  const encoder = new TextEncoder();
  const table = extractArtifactTableData(artifact);
  const allRows = [table.headers, ...table.rows];
  const colCount = Math.max(1, table.headers.length);

  const colWidths = Array.from({ length: colCount }, (_, colIdx) => {
    const maxLen = allRows.reduce(
      (max, row) => Math.max(max, (row[colIdx] ?? '').length),
      10
    );
    return Math.min(54, Math.max(12, maxLen + 4));
  });

  const colsXml = `<cols>${colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
    )
    .join('')}</cols>`;

  const rowsXml = allRows
    .map((row, rowIdx) => {
      const rNum = rowIdx + 1;
      const isHeader = rowIdx === 0;
      const cellsXml = Array.from({ length: colCount }, (_, colIdx) => {
        const ref = `${toExcelColName(colIdx)}${rNum}`;
        const raw = (row[colIdx] ?? '').trim();
        const styleAttr = isHeader ? ' s="1"' : '';
        if (!isHeader && /^-?\d+(?:\.\d+)?$/.test(raw) && raw.length <= 15) {
          return `<c r="${ref}" t="n"${styleAttr}><v>${raw}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(
          raw
        )}</t></is></c>`;
      }).join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `${colsXml}<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF0E7C7B"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const safeSheetName =
    artifact.title.replace(/[\\/?*[\]:]/g, '').trim().slice(0, 28) || 'Orbit Data';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '</Types>';

  return buildStoredZipBytes([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml) },
  ]);
}

interface ExportSlideItem {
  kicker: string;
  title: string;
  bullets: string[];
  note?: string;
}

function extractSlidesForPptx(artifact: ArtifactItem): ExportSlideItem[] {
  if (artifact.kind === 'slides' && artifact.slides && artifact.slides.length > 0) {
    return artifact.slides.map((s) => ({
      kicker: stripInlineMarkdownForPlainText(s.kicker || 'Orbit Deck'),
      title: stripInlineMarkdownForPlainText(s.title),
      bullets: s.bullets.map((b) => stripInlineMarkdownForPlainText(b)).filter(Boolean),
      note: s.note ? stripInlineMarkdownForPlainText(s.note) : undefined,
    }));
  }

  if (artifact.kind === 'table' || /^\|[^\n]+\|\s*$/m.test(artifact.content)) {
    const table = extractArtifactTableData(artifact);
    const slides: ExportSlideItem[] = [];
    const chunkSize = 5;
    for (let i = 0; i < Math.max(1, table.rows.length); i += chunkSize) {
      const slice = table.rows.slice(i, i + chunkSize);
      slides.push({
        kicker: `Data View · Part ${slides.length + 1}`,
        title: artifact.title,
        bullets: slice.map((r) =>
          table.headers.map((h, idx) => `${h}: ${r[idx] ?? ''}`).join(' | ')
        ),
      });
    }
    return slides;
  }

  const slides: ExportSlideItem[] = [];
  let current: ExportSlideItem | null = null;
  for (const rawLine of artifact.content.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) continue;
    const h = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (h) {
      if (current && current.bullets.length > 0) slides.push(current);
      current = {
        kicker: artifact.title,
        title: stripInlineMarkdownForPlainText(h[1]),
        bullets: [],
      };
      continue;
    }
    const clean = stripInlineMarkdownForPlainText(trimmed.replace(/^[-*]\s+/, ''));
    if (!clean) continue;
    if (!current) {
      current = {
        kicker: `Orbit v${artifact.version}`,
        title: artifact.title,
        bullets: [],
      };
    }
    current.bullets.push(clean);
    if (current.bullets.length >= 6) {
      slides.push(current);
      current = {
        kicker: artifact.title,
        title: `${current.title} (cont.)`,
        bullets: [],
      };
    }
  }
  if (current && (current.bullets.length > 0 || slides.length === 0)) {
    slides.push(current);
  }
  return slides.length > 0
    ? slides
    : [{ kicker: 'Orbit', title: artifact.title, bullets: ['Generated in Orbit Canvas'] }];
}

function buildPptxSlideXml(slide: ExportSlideItem, indexZero: number, total: number): string {
  const bullets =
    slide.bullets.length > 0 ? slide.bullets : ['No additional items on this slide.'];
  const bulletParagraphs = bullets
    .map(
      (b) =>
        '<a:p>' +
        '<a:pPr marL="285750" indent="-285750"><a:buChar char="•"/></a:pPr>' +
        `<a:r><a:rPr lang="en-US" sz="1800" dirty="0"><a:solidFill><a:srgbClr val="1F2937"/></a:solidFill></a:rPr><a:t>${escapeXml(
          b
        )}</a:t></a:r>` +
        '</a:p>'
    )
    .join('');

  const noteParagraph = slide.note
    ? `<p:sp><p:nvSpPr><p:cNvPr id="5" name="FooterNote"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
      '<p:spPr><a:xfrm><a:off x="685800" y="6100000"/><a:ext cx="10820400" cy="480000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
      `<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" i="1" sz="1200" dirty="0"><a:solidFill><a:srgbClr val="6B7280"/></a:solidFill></a:rPr><a:t>Note: ${escapeXml(
        slide.note
      )}</a:t></a:r></a:p></p:txBody></p:sp>`
    : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
    '<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FAF9F6"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>' +
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Kicker"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="685800" y="420000"/><a:ext cx="10820400" cy="360000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" b="1" sz="1300" dirty="0"><a:solidFill><a:srgbClr val="6E56CF"/></a:solidFill></a:rPr><a:t>${escapeXml(
      `${slide.kicker}  ·  ${indexZero + 1} / ${total}`
    )}</a:t></a:r></a:p></p:txBody></p:sp>` +
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="685800" y="820000"/><a:ext cx="10820400" cy="860000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
    `<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" b="1" sz="3000" dirty="0"><a:solidFill><a:srgbClr val="111111"/></a:solidFill></a:rPr><a:t>${escapeXml(
      slide.title
    )}</a:t></a:r></a:p></p:txBody></p:sp>` +
    '<p:sp><p:nvSpPr><p:cNvPr id="4" name="Bullets"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="685800" y="1850000"/><a:ext cx="10820400" cy="4050000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
    `<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${bulletParagraphs}</p:txBody></p:sp>` +
    noteParagraph +
    '</p:spTree></p:cSld>' +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>' +
    '</p:sld>'
  );
}

export function buildArtifactPptxBytes(artifact: ArtifactItem): Uint8Array {
  const encoder = new TextEncoder();
  const slides = extractSlidesForPptx(artifact);

  const slideFiles: Array<{ name: string; data: Uint8Array }> = [];
  const slideRelsEntries: string[] = [];
  const sldIdEntries: string[] = [];
  const contentTypeOverrides: string[] = [];

  const slideToLayoutRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' +
    '</Relationships>';

  slides.forEach((slide, idx) => {
    const num = idx + 1;
    const relId = `rId${num + 1}`;
    const sldId = 256 + idx;
    slideFiles.push({
      name: `ppt/slides/slide${num}.xml`,
      data: encoder.encode(buildPptxSlideXml(slide, idx, slides.length)),
    });
    slideFiles.push({
      name: `ppt/slides/_rels/slide${num}.xml.rels`,
      data: encoder.encode(slideToLayoutRels),
    });
    slideRelsEntries.push(
      `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`
    );
    sldIdEntries.push(`<p:sldId id="${sldId}" r:id="${relId}"/>`);
    contentTypeOverrides.push(
      `<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
  });

  const presentationXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
    '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
    `<p:sldIdLst>${sldIdEntries.join('')}</p:sldIdLst>` +
    '<p:sldSz cx="12192000" cy="6858000"/>' +
    '<p:notesSz cx="6858000" cy="9144000"/>' +
    '</p:presentation>';

  const presentationRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
    `${slideRelsEntries.join('')}` +
    `<Relationship Id="rId${slides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>` +
    '</Relationships>';

  const slideMasterXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
    '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
    '</p:spTree></p:cSld>' +
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
    '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
    '</p:sldMaster>';

  const slideMasterRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>' +
    '</Relationships>';

  const slideLayoutXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">' +
    '<p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
    '</p:spTree></p:cSld>' +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>' +
    '</p:sldLayout>';

  const slideLayoutRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>' +
    '</Relationships>';

  const themeXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Orbit Theme">' +
    '<a:themeElements>' +
    '<a:clrScheme name="Orbit"><a:dk1><a:srgbClr val="111111"/></a:dk1><a:lt1><a:srgbClr val="FAF9F6"/></a:lt1>' +
    '<a:dk2><a:srgbClr val="4A4A48"/></a:dk2><a:lt2><a:srgbClr val="F7F5F2"/></a:lt2>' +
    '<a:accent1><a:srgbClr val="0D7A6F"/></a:accent1><a:accent2><a:srgbClr val="6E56CF"/></a:accent2>' +
    '<a:accent3><a:srgbClr val="64748B"/></a:accent3><a:accent4><a:srgbClr val="0E7C7B"/></a:accent4>' +
    '<a:accent5><a:srgbClr val="6366F1"/></a:accent5><a:accent6><a:srgbClr val="374151"/></a:accent6>' +
    '<a:hlink><a:srgbClr val="0D7A6F"/></a:hlink><a:folHlink><a:srgbClr val="6E56CF"/></a:folHlink></a:clrScheme>' +
    '<a:fontScheme name="Orbit"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>' +
    '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
    '<a:fmtScheme name="Orbit"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
    '<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
    '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
    '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>' +
    '</a:themeElements></a:theme>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
    '</Relationships>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
    `${contentTypeOverrides.join('')}` +
    '</Types>';

  return buildStoredZipBytes([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'ppt/_rels/presentation.xml.rels', data: encoder.encode(presentationRelsXml) },
    { name: 'ppt/presentation.xml', data: encoder.encode(presentationXml) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: encoder.encode(slideMasterXml) },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: encoder.encode(slideMasterRelsXml) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: encoder.encode(slideLayoutXml) },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: encoder.encode(slideLayoutRelsXml) },
    { name: 'ppt/theme/theme1.xml', data: encoder.encode(themeXml) },
    ...slideFiles,
  ]);
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '•' || ch === '·') return '-';
      if (ch === '—' || ch === '–') return '-';
      if (ch === '“' || ch === '”') return '"';
      if (ch === '’' || ch === '‘') return "'";
      return ' ';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapPdfLine(text: string, maxChars: number): string[] {
  const clean = text.trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildArtifactPdfBytes(artifact: ArtifactItem): Uint8Array {
  const encoder = new TextEncoder();
  const renderedLines: Array<{ text: string; bold?: boolean; size: number; spaceBefore?: number }> = [
    { text: artifact.title, bold: true, size: 17 },
    {
      text: `Version v${artifact.version} - Orbit AI Agent Workspace - ${
        new Date().toISOString().split('T')[0]
      }`,
      size: 9,
      spaceBefore: 2,
    },
    { text: '', size: 10 },
  ];

  if (artifact.kind === 'slides' && artifact.slides && artifact.slides.length > 0) {
    artifact.slides.forEach((slide, idx) => {
      renderedLines.push({
        text: `${idx + 1}. ${stripInlineMarkdownForPlainText(slide.title)} [${slide.kicker}]`,
        bold: true,
        size: 13,
        spaceBefore: 8,
      });
      slide.bullets.forEach((b) => {
        wrapPdfLine(`- ${stripInlineMarkdownForPlainText(b)}`, 86).forEach((wl) => {
          renderedLines.push({ text: wl, size: 10.5 });
        });
      });
      if (slide.note) {
        wrapPdfLine(`Note: ${stripInlineMarkdownForPlainText(slide.note)}`, 86).forEach((wl) => {
          renderedLines.push({ text: wl, size: 9.5 });
        });
      }
    });
  } else if (artifact.kind === 'table' || /^\|[^\n]+\|\s*$/m.test(artifact.content)) {
    const table = extractArtifactTableData(artifact);
    const headerStr = table.headers.join(' | ');
    wrapPdfLine(headerStr, 86).forEach((wl) =>
      renderedLines.push({ text: wl, bold: true, size: 10.5, spaceBefore: 4 })
    );
    renderedLines.push({ text: '-'.repeat(72), size: 9 });
    table.rows.forEach((row) => {
      const rowStr = row.join(' | ');
      wrapPdfLine(rowStr, 88).forEach((wl) => renderedLines.push({ text: wl, size: 10 }));
    });
  } else {
    for (const rawLine of artifact.content.split('\n')) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        renderedLines.push({ text: '', size: 6 });
        continue;
      }
      const h = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (h) {
        const cleanHeading = stripInlineMarkdownForPlainText(h[2]);
        wrapPdfLine(cleanHeading, 74).forEach((wl) =>
          renderedLines.push({
            text: wl,
            bold: true,
            size: h[1].length <= 2 ? 13 : 11.5,
            spaceBefore: 6,
          })
        );
        continue;
      }
      const cleanBody = stripInlineMarkdownForPlainText(trimmed);
      wrapPdfLine(cleanBody, 88).forEach((wl) => renderedLines.push({ text: wl, size: 10.5 }));
    }
  }

  // Paginate onto Letter pages (612 x 792 pt, margins 54pt top/bottom, 54pt left)
  const pages: string[][] = [];
  let currentCommands: string[] = [];
  let y = 738;
  const bottomMargin = 58;

  for (const item of renderedLines) {
    y -= item.spaceBefore ?? 0;
    const lineHeight = Math.round(item.size * 1.42);
    if (y - lineHeight < bottomMargin) {
      pages.push(currentCommands);
      currentCommands = [];
      y = 738;
    }
    if (item.text) {
      const fontName = item.bold ? '/F2' : '/F1';
      currentCommands.push(
        `BT ${fontName} ${item.size} Tf 54 ${y} Td (${escapePdfText(item.text)}) Tj ET`
      );
    }
    y -= lineHeight;
  }
  if (currentCommands.length > 0 || pages.length === 0) {
    pages.push(currentCommands);
  }

  // PDF Objects:
  // 1: Catalog, 2: Pages, 3: Font Helvetica (/F1), 4: Font Helvetica-Bold (/F2)
  // Then for each page i: pageObj (5 + i*2), contentObj (6 + i*2)
  const objects: string[] = [];
  const pageObjIds = pages.map((_, idx) => 5 + idx * 2);

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${
      pages.length
    } >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
  );

  pages.forEach((cmds, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    const streamData = cmds.join('\n');
    const streamLen = encoder.encode(streamData).length;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamData}\nendstream\nendobj\n`
    );
  });

  const chunks: Uint8Array[] = [encoder.encode('%PDF-1.4\n')];
  let byteOffset = chunks[0].length;
  const offsets: number[] = [0];

  for (const objStr of objects) {
    offsets.push(byteOffset);
    const bytes = encoder.encode(objStr);
    chunks.push(bytes);
    byteOffset += bytes.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF',
  ].join('\n');
  chunks.push(encoder.encode(`${xrefLines}\n`));

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

export type ExportArtifactFormat =
  | 'markdown'
  | 'docx'
  | 'csv'
  | 'xlsx'
  | 'pptx'
  | 'pdf'
  | 'svg'
  | 'png'
  | 'jpg';

export function exportDataUrlToFile(dataUrl: string, filename: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !dataUrl) {
    return false;
  }
  try {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}

export function exportArtifactToFile(
  artifact: ArtifactItem,
  format: ExportArtifactFormat
): { filename: string; success: boolean } {
  const baseName = artifact.title.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || 'Orbit-Artifact';
  if (format === 'svg') {
    const filename = `${baseName}.svg`;
    const svg = artifact.svgContent || '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"/>';
    const success = downloadBlob(filename, svg, 'image/svg+xml;charset=utf-8');
    return { filename, success };
  }

  if (format === 'png' || format === 'jpg') {
    const ext = format === 'jpg' ? 'jpg' : 'png';
    const filename = `${baseName}.${ext}`;
    if (!artifact.imageUrl) return { filename, success: false };
    const success = exportDataUrlToFile(artifact.imageUrl, filename);
    return { filename, success };
  }

  if (format === 'markdown') {
    const filename = `${baseName}.md`;
    const content = formatArtifactAsMarkdown(artifact);
    const success = downloadBlob(filename, content, 'text/markdown;charset=utf-8');
    return { filename, success };
  }

  if (format === 'csv') {
    const filename = `${baseName}.csv`;
    const csv = formatArtifactAsCsv(artifact);
    const success = downloadBlob(filename, csv, 'text/csv;charset=utf-8');
    return { filename, success };
  }

  if (format === 'xlsx') {
    const filename = `${baseName}.xlsx`;
    const xlsxBytes = buildArtifactXlsxBytes(artifact);
    const success = downloadBlob(
      filename,
      xlsxBytes,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    return { filename, success };
  }

  if (format === 'pptx') {
    const filename = `${baseName}.pptx`;
    const pptxBytes = buildArtifactPptxBytes(artifact);
    const success = downloadBlob(
      filename,
      pptxBytes,
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    return { filename, success };
  }

  if (format === 'pdf') {
    const filename = `${baseName}.pdf`;
    const pdfBytes = buildArtifactPdfBytes(artifact);
    const success = downloadBlob(filename, pdfBytes, 'application/pdf');
    return { filename, success };
  }

  const filename = `${baseName}.docx`;
  const docxBytes = buildArtifactDocxBytes(artifact);
  const success = downloadBlob(
    filename,
    docxBytes,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  return { filename, success };
}

export function printArtifactPdf(artifact: ArtifactItem): {
  filename: string;
  success: boolean;
} {
  return exportArtifactToFile(artifact, 'pdf');
}

import { extractGoogleDocUrlFromResult, extractSafeHttpUrlFromUnknown } from './composio';

export async function exportToGoogleDocsViaComposio(
  artifact: ArtifactItem,
  token?: string | null
): Promise<{ ok: boolean; title: string; docUrl?: string; error?: string }> {
  try {
    const res = await fetch('/api/integrations/int-google-docs/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        operation: 'write',
        confirmed: true,
        toolSlug: 'GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN',
        text: artifact.content,
        arguments: {
          title: artifact.title,
          markdown_text: artifact.content,
        },
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        title: artifact.title,
        error: data?.error || `HTTP ${res.status} dispatch failed`,
      };
    }
    const docUrl =
      extractGoogleDocUrlFromResult(data?.result) ||
      extractSafeHttpUrlFromUnknown(data?.result) ||
      'https://docs.google.com';
    return {
      ok: true,
      title: artifact.title,
      docUrl,
    };
  } catch (err) {
    return {
      ok: false,
      title: artifact.title,
      error: err instanceof Error ? err.message : 'Failed to reach export endpoint',
    };
  }
}

export async function exportToNotionViaComposio(
  artifact: ArtifactItem,
  token?: string | null
): Promise<{ ok: boolean; title: string; pageUrl?: string; error?: string }> {
  try {
    const res = await fetch('/api/integrations/int-notion/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        operation: 'write',
        confirmed: true,
        text: `Page Title: ${artifact.title}\n\n${artifact.content}`,
        arguments: {
          title: artifact.title,
          content: artifact.content,
        },
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        title: artifact.title,
        error: data?.error || `HTTP ${res.status} dispatch failed`,
      };
    }
    return {
      ok: true,
      title: artifact.title,
      pageUrl: 'https://notion.so',
    };
  } catch (err) {
    return {
      ok: false,
      title: artifact.title,
      error: err instanceof Error ? err.message : 'Failed to reach export endpoint',
    };
  }
}
