import test from 'node:test';
import assert from 'node:assert/strict';
import type { ArtifactItem } from '../types/orbit';
import {
  buildArtifactDocxBytes,
  buildArtifactPdfBytes,
  buildArtifactPptxBytes,
  buildArtifactXlsxBytes,
  formatArtifactAsCsv,
} from './exportArtifact';

const tableArtifact: ArtifactItem = {
  id: 'art-table-1',
  title: 'Q2 Pricing Matrix',
  kind: 'table',
  version: 2,
  updatedAt: 'Just now',
  content: '| Plan | Monthly Cost | Notes |\n| --- | --- | --- |\n| Starter | 24 | Core team, 1 workspace |\n| Growth | 48 | Includes "live" sync |',
  tableData: {
    headers: ['Plan', 'Monthly Cost', 'Notes'],
    rows: [
      ['Starter', '24', 'Core team, 1 workspace'],
      ['Growth', '48', 'Includes "live" sync'],
    ],
  },
};

const slidesArtifact: ArtifactItem = {
  id: 'art-slides-1',
  title: 'Board Strategy Deck',
  kind: 'slides',
  version: 1,
  updatedAt: 'Just now',
  content: 'Slide summary',
  slides: [
    {
      id: 's1',
      kicker: 'Overview',
      title: 'Q2 Growth Priorities',
      bullets: ['Expand enterprise seats', 'Automate weekly digests'],
      note: 'Open with net retention.',
    },
    {
      id: 's2',
      kicker: 'Execution',
      title: 'Delivery Timeline',
      bullets: ['Phase 1 in April', 'Phase 2 in May'],
    },
  ],
};

test('formatArtifactAsCsv escapes quotes and commas per RFC 4180', () => {
  const csv = formatArtifactAsCsv(tableArtifact);
  assert.ok(csv.includes('Plan,Monthly Cost,Notes'));
  assert.ok(csv.includes('Starter,24,"Core team, 1 workspace"'));
  assert.ok(csv.includes('Growth,48,"Includes ""live"" sync"'));
});

test('buildArtifactXlsxBytes produces a valid OOXML SpreadsheetML ZIP archive', () => {
  const bytes = buildArtifactXlsxBytes(tableArtifact);
  // PK ZIP local header signature
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('xl/workbook.xml'));
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('Starter'));
  assert.ok(text.includes('<c r="B2" t="n"><v>24</v></c>'));
});

test('buildArtifactPptxBytes produces a valid OOXML PresentationML ZIP archive with all slides', () => {
  const bytes = buildArtifactPptxBytes(slidesArtifact);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('ppt/presentation.xml'));
  assert.ok(text.includes('ppt/slides/slide1.xml'));
  assert.ok(text.includes('ppt/slides/slide2.xml'));
  assert.ok(text.includes('Q2 Growth Priorities'));
  assert.ok(text.includes('Delivery Timeline'));
});

test('buildArtifactPdfBytes builds valid direct PDF 1.4 bytes without popup windows', () => {
  const bytes = buildArtifactPdfBytes({
    id: 'art-doc-1',
    title: 'Executive Summary Memo',
    kind: 'document',
    version: 1,
    updatedAt: 'Just now',
    content: '# Executive Summary\n\nOrbit shipped direct PDF downloads without popups.\n\n- Zero window.open dependency',
  });
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('Executive Summary Memo'));
  assert.ok(text.includes('Zero window.open dependency'));
  assert.ok(text.includes('%%EOF'));

  const docx = buildArtifactDocxBytes(tableArtifact);
  assert.equal(docx[0], 0x50);
  assert.equal(docx[1], 0x4b);
});
