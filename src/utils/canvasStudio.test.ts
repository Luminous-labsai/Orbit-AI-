import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSlideAfterIndex,
  buildTaskWorkspaceBundle,
  computeColumnSummaries,
  deleteSlideAtIndex,
  duplicateSlideAtIndex,
  extractDominantHexColorsFromRgba,
  extractEditableTableFromArtifact,
  filterTableRowsWithIndices,
  formatSummaryMetric,
  moveSlideOrder,
  parseNumericCellValue,
  serializeTableDataToMarkdown,
  SLIDE_THEMES,
  sortTableRows,
} from './canvasStudio.ts';
import type { ArtifactItem, SlideItem } from '../types/orbit.ts';

test('parseNumericCellValue handles formatted currency, percents, multipliers, and strings', () => {
  assert.equal(parseNumericCellValue('$1,240').numeric, 1240);
  assert.equal(parseNumericCellValue('$1,240').prefix, '$');
  assert.equal(parseNumericCellValue('94.5%').numeric, 94.5);
  assert.equal(parseNumericCellValue('94.5%').suffix, '%');
  assert.equal(parseNumericCellValue('N/A').numeric, null);
});

test('computeColumnSummaries computes SUM, AVG, MIN, MAX cleanly for numeric columns', () => {
  const headers = ['Vendor', 'Monthly ($)', 'Uptime %'];
  const rows = [
    ['Orbit', '$48', '99.9%'],
    ['Notion AI', '$20', '99.5%'],
    ['Linear', '$32', '99.8%'],
  ];
  const summaries = computeColumnSummaries(headers, rows);
  assert.equal(summaries[0].isNumeric, false);
  assert.equal(summaries[1].isNumeric, true);
  assert.equal(summaries[1].sum, 100);
  assert.equal(summaries[1].min, 20);
  assert.equal(summaries[1].max, 48);
  assert.equal(formatSummaryMetric(summaries[1].sum, summaries[1]), '$100');
  assert.equal(summaries[2].isNumeric, true);
  assert.equal(summaries[2].suffix, '%');
});

test('sortTableRows and filterTableRowsWithIndices preserve original row indices accurately', () => {
  const rows = [
    ['Alpha', '$200'],
    ['Beta', '$45'],
    ['Gamma', '$950'],
  ];
  const sortedAsc = sortTableRows(rows, 1, 'asc');
  assert.deepEqual(
    sortedAsc.map((x) => x.row[0]),
    ['Beta', 'Alpha', 'Gamma']
  );
  assert.deepEqual(
    sortedAsc.map((x) => x.originalIndex),
    [1, 0, 2]
  );

  const filtered = filterTableRowsWithIndices(sortedAsc, 'alpha');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].originalIndex, 0);
});

test('serializeTableDataToMarkdown round-trips with extractEditableTableFromArtifact', () => {
  const md = serializeTableDataToMarkdown(
    'Competitor Benchmark',
    ['Tool', 'Score'],
    [
      ['Orbit', '96'],
      ['Manus', '95'],
    ]
  );
  const artifact: ArtifactItem = {
    id: 'art-1',
    title: 'Competitor Benchmark',
    kind: 'table',
    version: 1,
    updatedAt: 'Now',
    content: md,
  };
  const extracted = extractEditableTableFromArtifact(artifact);
  assert.ok(extracted);
  assert.deepEqual(extracted.headers, ['Tool', 'Score']);
  assert.equal(extracted.rows.length, 2);
  assert.equal(extracted.rows[0][0], 'Orbit');
});

test('slide studio mutations maintain renumbered slide kickers cleanly', () => {
  const baseSlides: SlideItem[] = [
    { id: 's1', kicker: '01 · Slide 1', title: 'Intro', bullets: ['Point A'] },
    { id: 's2', kicker: '02 · Slide 2', title: 'Metrics', bullets: ['Point B'] },
  ];
  const added = addSlideAfterIndex(baseSlides, 0);
  assert.equal(added.slides.length, 3);
  assert.equal(added.nextIndex, 1);
  assert.equal(added.slides[2].kicker, '03 · Slide 3');

  const duped = duplicateSlideAtIndex(added.slides, 1);
  assert.equal(duped.slides.length, 4);
  assert.match(duped.slides[2].title, /\(Copy\)/);

  const moved = moveSlideOrder(duped.slides, 0, 2);
  assert.equal(moved.slides[2].id, 's1');
  assert.equal(moved.slides[0].kicker, '01 · Slide 1');

  const deleted = deleteSlideAtIndex(moved.slides, 1);
  assert.equal(deleted.slides.length, 3);
  assert.ok(SLIDE_THEMES.length >= 5);
});

test('extractDominantHexColorsFromRgba groups pixels into distinct hex swatches', () => {
  // 4 teal pixels + 4 dark slate pixels + 2 transparent pixels
  const pixels = [
    13, 148, 136, 255,
    13, 148, 136, 255,
    14, 150, 138, 255,
    13, 148, 136, 255,
    15, 23, 42, 255,
    15, 23, 42, 255,
    16, 24, 43, 255,
    15, 23, 42, 255,
    255, 255, 255, 0,
    255, 255, 255, 0,
  ];
  const swatches = extractDominantHexColorsFromRgba(pixels, 4);
  assert.equal(swatches.length, 2);
  assert.match(swatches[0], /^#[0-9A-F]{6}$/);
  assert.match(swatches[1], /^#[0-9A-F]{6}$/);
});

test('buildTaskWorkspaceBundle aggregates task artifacts, tool trace, swarm agents, and citations', () => {
  const bundle = buildTaskWorkspaceBundle({
    messages: [
      {
        id: 'u1',
        role: 'user',
        content: 'Benchmark pricing',
        timestamp: '10:00',
        attachedSources: ['Vendor_Compare.xlsx'],
      },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Done',
        timestamp: '10:01',
        citations: ['[Gartner Report](https://example.com)'],
        toolCalls: [
          {
            id: 'tc-1',
            toolName: 'web_search',
            target: 'SaaS AI workspace pricing 2026',
            status: 'completed',
            durationMs: '410ms',
            detail: 'Found 6 results',
          },
        ],
        tokenUsage: {
          inputTokens: 800,
          outputTokens: 600,
          totalTokens: 1400,
          modelId: 'gemini-2.5-flash',
        },
      },
    ],
    artifactsById: {
      'art-1': {
        id: 'art-1',
        title: 'Pricing Matrix',
        kind: 'table',
        version: 1,
        updatedAt: 'Now',
        content: '| Tool | Price |\n| --- | --- |\n| Orbit | $20 |',
      },
    },
    activeArtifact: {
      id: 'art-2',
      title: 'Executive Deck',
      kind: 'slides',
      version: 1,
      updatedAt: 'Now',
      content: '# Deck',
    },
    activeTask: {
      id: 'task-1',
      title: 'Benchmark pricing',
      category: 'Research',
      sourcesCount: 1,
      requiresReview: false,
      steps: [],
      reviewSummary: '',
    },
    libraryFiles: [
      {
        id: 'f1',
        name: 'Vendor_Compare.xlsx',
        typeLabel: 'XLSX spreadsheet',
        extension: 'XLSX',
        addedDate: 'Today',
        location: 'In workspace',
        sizeLabel: '42 KB',
      },
    ],
  });

  assert.equal(bundle.artifacts.length, 2);
  assert.equal(bundle.toolCalls.length, 1);
  assert.equal(bundle.citations.length, 1);
  assert.equal(bundle.attachedSources.length, 1);
  assert.equal(bundle.attachedSources[0].matchedFile?.id, 'f1');
  assert.equal(bundle.totalTokensUsed, 1400);

  const dedupedBundle = buildTaskWorkspaceBundle({
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'Check file',
        timestamp: 'Now',
        attachedSources: ['Vendor_Compare.xlsx'],
      },
      {
        id: 'm2',
        role: 'assistant',
        content: 'Done',
        timestamp: 'Now',
        citations: ['Vendor_Compare.xlsx', '[Docs](https://example.com)'],
      },
    ],
    artifactsById: {},
    activeArtifact: null,
    activeTask: {
      id: 't2',
      title: 'T2',
      category: 'Task',
      sourcesCount: 1,
      requiresReview: false,
      steps: [],
      reviewSummary: '',
    },
    libraryFiles: [],
  });
  assert.equal(dedupedBundle.attachedSources.length, 1);
  assert.deepEqual(dedupedBundle.citations, ['[Docs](https://example.com)']);
});
