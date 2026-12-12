import type {
  ActiveWorkspaceTask,
  ArtifactItem,
  ChatMessage,
  LibraryFile,
  SlideItem,
  SlideThemeId,
  SwarmSubAgent,
  ToolCallItem,
} from '../types/orbit.ts';
import { parseTableFromMarkdown } from './workspaceMemory.ts';

// ---------------------------------------------------------------------------
// 1. Interactive Spreadsheet Workbench Helpers
// ---------------------------------------------------------------------------

export interface EditableTableData {
  headers: string[];
  rows: string[][];
  preamble: string;
}

export interface NumericColumnSummary {
  colIndex: number;
  header: string;
  isNumeric: boolean;
  numericCount: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
  prefix: string;
  suffix: string;
  decimals: number;
}

export function extractEditableTableFromArtifact(artifact: ArtifactItem): EditableTableData | null {
  const lines = (artifact.content || '').split('\n');
  let tableStart = -1;
  for (let i = 0; i < lines.length - 1; i++) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (headerLine.startsWith('|') && sepLine.startsWith('|') && sepLine.includes('-')) {
      tableStart = i;
      break;
    }
  }

  const parsed = artifact.tableData ?? parseTableFromMarkdown(artifact.content || '');
  if (!parsed || parsed.headers.length === 0) {
    return null;
  }

  const colCount = parsed.headers.length;
  const normalizedRows = parsed.rows.map((r) => {
    const copy = r.slice(0, colCount);
    while (copy.length < colCount) copy.push('');
    return copy;
  });

  const preamble =
    tableStart > 0 ? lines.slice(0, tableStart).join('\n').trim() : `# ${artifact.title}`;

  return {
    headers: parsed.headers,
    rows: normalizedRows,
    preamble,
  };
}

export function serializeTableDataToMarkdown(
  preambleOrTitle: string,
  headers: string[],
  rows: string[][]
): string {
  const safeHeaders = headers.map((h) => h.replace(/\|/g, '/').trim() || 'Column');
  const headerLine = `| ${safeHeaders.join(' | ')} |`;
  const sepLine = `| ${safeHeaders.map(() => '---').join(' | ')} |`;
  const rowLines = rows.map((row) => {
    const cells = safeHeaders.map((_, idx) =>
      String(row[idx] ?? '')
        .replace(/\|/g, '/')
        .replace(/\r?\n/g, ' ')
        .trim()
    );
    return `| ${cells.join(' | ')} |`;
  });
  const top = preambleOrTitle.trim().startsWith('#')
    ? preambleOrTitle.trim()
    : `# ${preambleOrTitle.trim() || 'Spreadsheet'}`;
  return [top, '', headerLine, sepLine, ...rowLines].join('\n');
}

export function parseNumericCellValue(raw: string): {
  numeric: number | null;
  prefix: string;
  suffix: string;
  decimals: number;
} {
  const clean = (raw || '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
  if (!clean) {
    return { numeric: null, prefix: '', suffix: '', decimals: 0 };
  }
  const match = clean.match(/^([$€£₦]?)\s*(-?\d[\d,]*(?:\.\d+)?)\s*(%|x|k|m|b)?$/i);
  if (!match) {
    return { numeric: null, prefix: '', suffix: '', decimals: 0 };
  }
  const prefix = match[1] || '';
  const numStr = match[2].replace(/,/g, '');
  const suffix = match[3] || '';
  const num = Number(numStr);
  if (!Number.isFinite(num)) {
    return { numeric: null, prefix: '', suffix: '', decimals: 0 };
  }
  const dotIdx = numStr.indexOf('.');
  const decimals = dotIdx >= 0 ? Math.min(2, numStr.length - dotIdx - 1) : 0;
  return { numeric: num, prefix, suffix, decimals };
}

export function computeColumnSummaries(
  headers: string[],
  rows: string[][]
): NumericColumnSummary[] {
  return headers.map((header, colIndex) => {
    let numericCount = 0;
    let sum = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let prefix = '';
    let suffix = '';
    let maxDecimals = 0;

    for (const row of rows) {
      const parsed = parseNumericCellValue(row[colIndex] ?? '');
      if (parsed.numeric !== null) {
        numericCount += 1;
        sum += parsed.numeric;
        if (parsed.numeric < min) min = parsed.numeric;
        if (parsed.numeric > max) max = parsed.numeric;
        if (!prefix && parsed.prefix) prefix = parsed.prefix;
        if (!suffix && parsed.suffix) suffix = parsed.suffix;
        if (parsed.decimals > maxDecimals) maxDecimals = parsed.decimals;
      }
    }

    const isNumeric = rows.length > 0 && numericCount >= Math.max(1, Math.ceil(rows.length * 0.6));
    return {
      colIndex,
      header,
      isNumeric,
      numericCount,
      sum: Math.round(sum * 100) / 100,
      avg: numericCount > 0 ? Math.round((sum / numericCount) * 100) / 100 : 0,
      min: numericCount > 0 ? min : 0,
      max: numericCount > 0 ? max : 0,
      prefix,
      suffix,
      decimals: maxDecimals,
    };
  });
}

export function formatSummaryMetric(value: number, summary: NumericColumnSummary): string {
  const formatted = value.toLocaleString('en-US', {
    minimumFractionDigits: summary.decimals,
    maximumFractionDigits: Math.max(summary.decimals, 2),
  });
  return `${summary.prefix}${formatted}${summary.suffix}`;
}

export function sortTableRows(
  rows: string[][],
  colIndex: number,
  direction: 'asc' | 'desc'
): Array<{ row: string[]; originalIndex: number }> {
  const indexed = rows.map((row, originalIndex) => ({ row, originalIndex }));
  indexed.sort((a, b) => {
    const valA = a.row[colIndex] ?? '';
    const valB = b.row[colIndex] ?? '';
    const numA = parseNumericCellValue(valA).numeric;
    const numB = parseNumericCellValue(valB).numeric;
    let cmp = 0;
    if (numA !== null && numB !== null) {
      cmp = numA - numB;
    } else {
      cmp = valA.localeCompare(valB, undefined, { sensitivity: 'base', numeric: true });
    }
    return direction === 'asc' ? cmp : -cmp;
  });
  return indexed;
}

export function filterTableRowsWithIndices(
  rows: Array<{ row: string[]; originalIndex: number }>,
  query: string
): Array<{ row: string[]; originalIndex: number }> {
  const clean = query.trim().toLowerCase();
  if (!clean) return rows;
  return rows.filter(({ row }) =>
    row.some((cell) => (cell || '').toLowerCase().includes(clean))
  );
}

// ---------------------------------------------------------------------------
// 2. Manus-Style Presentation Slides Studio Themes & Mutations
// ---------------------------------------------------------------------------

export interface SlideThemeDefinition {
  id: SlideThemeId;
  label: string;
  subtitle: string;
  cardBgClass: string;
  cardBorderClass: string;
  kickerClass: string;
  titleClass: string;
  bodyClass: string;
  bulletDotClass: string;
  noteBorderClass: string;
  noteTextClass: string;
  previewSwatch: [string, string];
}

export const SLIDE_THEMES: SlideThemeDefinition[] = [
  {
    id: 'clean',
    label: 'Clean Studio',
    subtitle: 'Crisp minimalist light deck',
    cardBgClass: 'bg-gradient-to-br from-orbit-surface to-orbit-lavender-soft',
    cardBorderClass: 'border-orbit-border',
    kickerClass: 'text-orbit-lavender-accent',
    titleClass: 'text-orbit-ink',
    bodyClass: 'text-orbit-ink-secondary',
    bulletDotClass: 'bg-orbit-teal',
    noteBorderClass: 'border-orbit-border-soft',
    noteTextClass: 'text-orbit-muted-2',
    previewSwatch: ['#FFFFFF', '#7C3AED'],
  },
  {
    id: 'royale',
    label: 'Royale',
    subtitle: 'Editorial cream & deep emerald',
    cardBgClass: 'bg-[#FAF6EE] dark:bg-[#0E2421]',
    cardBorderClass: 'border-[#115E59]/30 dark:border-teal-700/60',
    kickerClass: 'text-[#0F766E] dark:text-teal-300',
    titleClass: 'text-[#132A27] dark:text-[#F8FAFC]',
    bodyClass: 'text-[#2C4742] dark:text-slate-200',
    bulletDotClass: 'bg-[#0F766E] dark:bg-teal-400',
    noteBorderClass: 'border-[#115E59]/15 dark:border-teal-800/60',
    noteTextClass: 'text-[#4B6B65] dark:text-teal-200/80',
    previewSwatch: ['#FAF6EE', '#0F766E'],
  },
  {
    id: 'pulse',
    label: 'Pulse',
    subtitle: 'Bold violet-indigo spotlight',
    cardBgClass: 'bg-gradient-to-br from-[#312E81] via-[#4338CA] to-[#1E1B4B]',
    cardBorderClass: 'border-indigo-400/40',
    kickerClass: 'text-cyan-300',
    titleClass: 'text-white',
    bodyClass: 'text-indigo-100',
    bulletDotClass: 'bg-cyan-300',
    noteBorderClass: 'border-white/15',
    noteTextClass: 'text-indigo-200',
    previewSwatch: ['#312E81', '#22D3EE'],
  },
  {
    id: 'gazette',
    label: 'Gazette',
    subtitle: 'High-contrast editorial print',
    cardBgClass: 'bg-[#F4F1EA] dark:bg-[#1C1917]',
    cardBorderClass: 'border-stone-400/60 dark:border-stone-700',
    kickerClass: 'text-rose-700 dark:text-rose-400',
    titleClass: 'text-stone-900 dark:text-stone-100',
    bodyClass: 'text-stone-700 dark:text-stone-300',
    bulletDotClass: 'bg-rose-600 dark:bg-rose-400',
    noteBorderClass: 'border-stone-300 dark:border-stone-700',
    noteTextClass: 'text-stone-600 dark:text-stone-400',
    previewSwatch: ['#F4F1EA', '#E11D48'],
  },
  {
    id: 'midnight',
    label: 'Midnight Ink',
    subtitle: 'Executive dark slate presentation',
    cardBgClass: 'bg-gradient-to-br from-[#0F172A] to-[#1E293B]',
    cardBorderClass: 'border-slate-700',
    kickerClass: 'text-teal-400',
    titleClass: 'text-white',
    bodyClass: 'text-slate-200',
    bulletDotClass: 'bg-teal-400',
    noteBorderClass: 'border-slate-700/80',
    noteTextClass: 'text-slate-400',
    previewSwatch: ['#0F172A', '#2DD4BF'],
  },
];

export function getSlideThemeDefinition(themeId?: SlideThemeId): SlideThemeDefinition {
  return SLIDE_THEMES.find((t) => t.id === themeId) ?? SLIDE_THEMES[0];
}

export function renumberSlides(slides: SlideItem[]): SlideItem[] {
  return slides.map((s, idx) => {
    const num = idx + 1;
    const pad = String(num).padStart(2, '0');
    return {
      ...s,
      kicker: `${pad} · Slide ${num}`,
    };
  });
}

export function addSlideAfterIndex(slides: SlideItem[], index: number): {
  slides: SlideItem[];
  nextIndex: number;
} {
  const safeIdx = Math.max(0, Math.min(slides.length - 1, index));
  const newSlide: SlideItem = {
    id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kicker: `Slide ${safeIdx + 2}`,
    title: 'New Strategic Slide',
    bullets: ['Key insight or measurable milestone', 'Supporting evidence & next step'],
    note: 'Add talking points for this slide.',
  };
  const next = [...slides];
  next.splice(safeIdx + 1, 0, newSlide);
  return {
    slides: renumberSlides(next),
    nextIndex: safeIdx + 1,
  };
}

export function duplicateSlideAtIndex(slides: SlideItem[], index: number): {
  slides: SlideItem[];
  nextIndex: number;
} {
  if (slides.length === 0) return { slides, nextIndex: 0 };
  const safeIdx = Math.max(0, Math.min(slides.length - 1, index));
  const source = slides[safeIdx];
  const copy: SlideItem = {
    ...source,
    id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `${source.title} (Copy)`,
    bullets: [...source.bullets],
  };
  const next = [...slides];
  next.splice(safeIdx + 1, 0, copy);
  return {
    slides: renumberSlides(next),
    nextIndex: safeIdx + 1,
  };
}

export function deleteSlideAtIndex(slides: SlideItem[], index: number): {
  slides: SlideItem[];
  nextIndex: number;
} {
  if (slides.length <= 1) return { slides, nextIndex: 0 };
  const safeIdx = Math.max(0, Math.min(slides.length - 1, index));
  const next = slides.filter((_, idx) => idx !== safeIdx);
  return {
    slides: renumberSlides(next),
    nextIndex: Math.min(safeIdx, next.length - 1),
  };
}

export function moveSlideOrder(
  slides: SlideItem[],
  fromIndex: number,
  toIndex: number
): { slides: SlideItem[]; nextIndex: number } {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= slides.length ||
    toIndex >= slides.length
  ) {
    return { slides, nextIndex: fromIndex };
  }
  const next = [...slides];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return {
    slides: renumberSlides(next),
    nextIndex: toIndex,
  };
}

export interface SlideTemplatePreset {
  id: string;
  label: string;
  themeId: SlideThemeId;
  prompt: string;
}

export const SLIDE_TEMPLATE_PRESETS: SlideTemplatePreset[] = [
  {
    id: 'tpl-royale',
    label: 'Royale B2B Pitch',
    themeId: 'royale',
    prompt:
      'Create an 8-slide executive B2B product pitch deck covering problem, workflow automation ROI, enterprise security, pricing tiers, and Q3 rollout roadmap.',
  },
  {
    id: 'tpl-pulse',
    label: 'Pulse Launch Keynote',
    themeId: 'pulse',
    prompt:
      'Create a 6-slide vibrant product launch keynote deck covering announcement headline, three breakthrough capabilities, customer impact metrics, and availability.',
  },
  {
    id: 'tpl-gazette',
    label: 'Gazette Market Brief',
    themeId: 'gazette',
    prompt:
      'Create a 6-slide quarterly market research briefing deck comparing AI workspace adoption trends, buyer priorities, and strategic recommendations.',
  },
];

// ---------------------------------------------------------------------------
// 3. Design Canvas Color Swatch Extraction & Mockup Frames
// ---------------------------------------------------------------------------

export type DesignMockupFrame = 'raw' | 'poster' | 'browser' | 'mobile';

export const DESIGN_MOCKUP_FRAMES: Array<{
  id: DesignMockupFrame;
  label: string;
}> = [
  { id: 'raw', label: 'Canvas' },
  { id: 'poster', label: 'Poster Frame' },
  { id: 'browser', label: 'Browser App' },
  { id: 'mobile', label: 'Mobile Card' },
];

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

export function extractDominantHexColorsFromRgba(
  rgba: Uint8ClampedArray | number[],
  maxColors = 6
): string[] {
  const buckets = new Map<string, { count: number; rSum: number; gSum: number; bSum: number }>();

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 128) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    // Quantize to 24-step buckets so similar shades group cleanly
    const qr = Math.round(r / 24) * 24;
    const qg = Math.round(g / 24) * 24;
    const qb = Math.round(b / 24) * 24;
    const key = `${qr}-${qg}-${qb}`;
    const entry = buckets.get(key);
    if (entry) {
      entry.count += 1;
      entry.rSum += r;
      entry.gSum += g;
      entry.bSum += b;
    } else {
      buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
    }
  }

  const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const picked: Array<{ hex: string; r: number; g: number; b: number }> = [];

  for (const b of sorted) {
    const avgR = Math.round(b.rSum / b.count);
    const avgG = Math.round(b.gSum / b.count);
    const avgB = Math.round(b.bSum / b.count);
    const tooClose = picked.some(
      (p) => Math.hypot(p.r - avgR, p.g - avgG, p.b - avgB) < 42
    );
    if (tooClose) continue;
    picked.push({
      hex: `#${toHexByte(avgR)}${toHexByte(avgG)}${toHexByte(avgB)}`,
      r: avgR,
      g: avgG,
      b: avgB,
    });
    if (picked.length >= maxColors) break;
  }

  return picked.map((p) => p.hex);
}

export async function sampleDominantPaletteFromImageUrl(
  imageUrl: string,
  maxColors = 6
): Promise<string[]> {
  if (typeof document === 'undefined' || !imageUrl) return [];
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve([]);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        resolve(extractDominantHexColorsFromRgba(data, maxColors));
      } catch {
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = imageUrl;
  });
}

// ---------------------------------------------------------------------------
// 4. Task Computer Trace & Files Workspace Aggregator
// ---------------------------------------------------------------------------

export interface TaskWorkspaceBundle {
  artifacts: ArtifactItem[];
  toolCalls: ToolCallItem[];
  swarmAgents: SwarmSubAgent[];
  citations: string[];
  attachedSources: Array<{ name: string; matchedFile?: LibraryFile }>;
  totalTokensUsed: number;
}

export function buildTaskWorkspaceBundle(params: {
  messages: ChatMessage[];
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  activeTask: ActiveWorkspaceTask;
  libraryFiles: LibraryFile[];
}): TaskWorkspaceBundle {
  const { messages, artifactsById, activeArtifact, activeTask, libraryFiles } = params;

  const artifactMap = new Map<string, ArtifactItem>();
  Object.values(artifactsById).forEach((art) => artifactMap.set(art.id, art));
  if (activeArtifact) {
    artifactMap.set(activeArtifact.id, activeArtifact);
  }

  const toolCalls: ToolCallItem[] = [];
  const seenToolIds = new Set<string>();
  const swarmAgents: SwarmSubAgent[] = [];
  const seenSwarmIds = new Set<string>();
  const citationSet = new Set<string>();
  const sourceNameSet = new Set<string>();
  let totalTokensUsed = 0;

  for (const tc of activeTask.toolCalls ?? []) {
    if (!seenToolIds.has(tc.id)) {
      seenToolIds.add(tc.id);
      toolCalls.push(tc);
    }
  }
  for (const sa of activeTask.swarmAgents ?? []) {
    if (!seenSwarmIds.has(sa.id)) {
      seenSwarmIds.add(sa.id);
      swarmAgents.push(sa);
    }
  }
  for (const src of activeTask.outputSources ?? []) {
    if (src.trim()) sourceNameSet.add(src.trim());
  }

  for (const msg of messages) {
    if (msg.tokenUsage?.totalTokens) {
      totalTokensUsed += msg.tokenUsage.totalTokens;
    }
    for (const src of msg.attachedSources ?? []) {
      if (src.trim()) sourceNameSet.add(src.trim());
    }
    for (const cit of msg.citations ?? []) {
      if (cit.trim()) citationSet.add(cit.trim());
    }
    for (const tc of msg.toolCalls ?? []) {
      if (!seenToolIds.has(tc.id)) {
        seenToolIds.add(tc.id);
        toolCalls.push(tc);
      }
    }
    for (const sa of msg.swarmAgents ?? []) {
      if (!seenSwarmIds.has(sa.id)) {
        seenSwarmIds.add(sa.id);
        swarmAgents.push(sa);
      }
    }
  }

  const attachedSourceKeys = new Set(
    Array.from(sourceNameSet).map((s) => s.toLowerCase())
  );
  const attachedSources = Array.from(sourceNameSet).map((name) => {
    const matchedFile = libraryFiles.find(
      (f) => f.name.toLowerCase() === name.toLowerCase()
    );
    return { name, matchedFile };
  });

  const dedupedCitations = Array.from(citationSet).filter(
    (c) => !attachedSourceKeys.has(c.toLowerCase())
  );

  return {
    artifacts: Array.from(artifactMap.values()),
    toolCalls,
    swarmAgents,
    citations: dedupedCitations,
    attachedSources,
    totalTokensUsed,
  };
}
