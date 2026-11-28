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

export function exportArtifactToFile(
  artifact: ArtifactItem,
  format: 'markdown' | 'docx'
): { filename: string; success: boolean } {
  const baseName = artifact.title.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || 'Orbit-Artifact';
  if (format === 'markdown') {
    const filename = `${baseName}.md`;
    const content = formatArtifactAsMarkdown(artifact);
    const success = downloadBlob(filename, content, 'text/markdown;charset=utf-8');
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

export function printArtifactPdf(artifact: ArtifactItem): boolean {
  if (typeof window === 'undefined') return false;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    // If popup blocked, fallback to normal print
    window.print();
    return true;
  }

  const html = formatArtifactAsDocxHtml(artifact);
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => {
    printWindow.print();
  }, 250);
  return true;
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
