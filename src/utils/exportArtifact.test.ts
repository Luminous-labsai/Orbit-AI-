import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtifactDocxBytes,
  formatArtifactAsDocxHtml,
  formatArtifactAsMarkdown,
} from './exportArtifact.ts';
import { extractDocxTextFromBuffer } from '../server/documentParser.ts';
import { ArtifactItem } from '../types/orbit.ts';

const mockDocArtifact: ArtifactItem = {
  id: 'art-1',
  title: 'Q2 Strategic Plan',
  kind: 'document',
  version: 2,
  updatedAt: 'Just now',
  content: '## Executive Summary\n\nCross-referenced priorities against brand guidelines.\n\n### Next Steps\n- Deploy update\n- Sync with team',
};

const mockTableArtifact: ArtifactItem = {
  id: 'art-2',
  title: 'Vendor Comparison',
  kind: 'table',
  version: 1,
  updatedAt: 'Just now',
  content: 'Comparison table',
  tableData: {
    headers: ['Vendor', 'Score', 'Status'],
    rows: [
      ['Vendor A', '9.2', 'Preferred'],
      ['Vendor B', '7.4', 'Evaluating'],
    ],
  },
};

const mockSlidesArtifact: ArtifactItem = {
  id: 'art-3',
  title: 'Pitch Deck',
  kind: 'slides',
  version: 1,
  updatedAt: 'Just now',
  content: 'Slides deck',
  slides: [
    {
      id: 's1',
      title: 'Problem & Opportunity',
      kicker: 'Slide 1',
      bullets: ['High manual effort', 'Disjointed tool stack'],
      note: 'Emphasize time loss',
    },
  ],
};

test('formatArtifactAsMarkdown formats document artifacts with frontmatter and content', () => {
  const md = formatArtifactAsMarkdown(mockDocArtifact);
  assert.ok(md.includes('title: "Q2 Strategic Plan"'));
  assert.ok(md.includes('version: v2'));
  assert.ok(md.includes('## Executive Summary'));
  assert.ok(md.includes('- Deploy update'));
});

test('formatArtifactAsMarkdown formats table artifacts with markdown pipe syntax', () => {
  const md = formatArtifactAsMarkdown(mockTableArtifact);
  assert.ok(md.includes('| Vendor | Score | Status |'));
  assert.ok(md.includes('| Vendor A | 9.2 | Preferred |'));
});

test('formatArtifactAsMarkdown preserves full live table artifact prose and notes', () => {
  const liveTable: ArtifactItem = {
    ...mockTableArtifact,
    content: '# Cloud Comparison\n\n| Cloud | Price |\n| --- | --- |\n| AWS | $0.096 |\n\n*Note: On-demand.*',
  };
  const md = formatArtifactAsMarkdown(liveTable);
  assert.ok(md.includes('| AWS | $0.096 |'));
  assert.ok(md.includes('*Note: On-demand.*'));
});

test('formatArtifactAsMarkdown formats slide decks with slide numbers and speaker notes', () => {
  const md = formatArtifactAsMarkdown(mockSlidesArtifact);
  assert.ok(md.includes('## Slide 1: Problem & Opportunity'));
  assert.ok(md.includes('- High manual effort'));
  assert.ok(md.includes('> Speaker Note: Emphasize time loss'));
});

test('formatArtifactAsDocxHtml wraps content in Word-compliant HTML document', () => {
  const html = formatArtifactAsDocxHtml(mockDocArtifact);
  assert.ok(html.includes('<title>Q2 Strategic Plan</title>'));
  assert.ok(html.includes('urn:schemas-microsoft-com:office:word'));
  assert.ok(html.includes('Version 2'));
  assert.ok(html.includes('<h2 style='));
});

test('buildArtifactDocxBytes builds valid PKZIP OOXML .docx archives for doc, table, and slides', () => {
  for (const artifact of [mockDocArtifact, mockTableArtifact, mockSlidesArtifact]) {
    const bytes = buildArtifactDocxBytes(artifact);
    assert.equal(bytes[0], 0x50); // 'P'
    assert.equal(bytes[1], 0x4b); // 'K'
    assert.equal(bytes[2], 0x03);
    assert.equal(bytes[3], 0x04);
    const extracted = extractDocxTextFromBuffer(Buffer.from(bytes));
    assert.ok(extracted.includes(artifact.title));
  }

  const tableExtracted = extractDocxTextFromBuffer(
    Buffer.from(buildArtifactDocxBytes(mockTableArtifact))
  );
  assert.ok(tableExtracted.includes('Vendor A'));
  assert.ok(tableExtracted.includes('Preferred'));

  const slidesExtracted = extractDocxTextFromBuffer(
    Buffer.from(buildArtifactDocxBytes(mockSlidesArtifact))
  );
  assert.ok(slidesExtracted.includes('Problem & Opportunity'));
  assert.ok(slidesExtracted.includes('High manual effort'));
});

