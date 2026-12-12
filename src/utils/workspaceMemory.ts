import {
  ActiveArtifactPayload,
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  ArtifactKind,
  ArtifactVersionSnapshot,
  AttachedDocumentPayload,
  ChatMessage,
  ConversationHistoryTurn,
  LibraryFile,
  PrivacySettings,
  RecentTask,
  SlideItem,
} from '../types/orbit';

export function inferLibraryFileExtension(
  filename: string
): LibraryFile['extension'] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'DOCX';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return 'XLSX';
  }
  return 'Other';
}

export function formatFileTypeLabel(extension: LibraryFile['extension']): string {
  switch (extension) {
    case 'PDF':
      return 'PDF document';
    case 'DOCX':
      return 'DOCX document';
    case 'XLSX':
      return 'XLSX spreadsheet';
    default:
      return 'Workspace document';
  }
}

export function advanceTaskStep(
  task: ActiveWorkspaceTask,
  stage: 1 | 2 | 3
): ActiveWorkspaceTask {
  if (stage === 1) {
    return {
      ...task,
      steps: [
        { id: 'step-1', label: 'Understanding request', status: 'completed' },
        { id: 'step-2', label: 'Searching sources', status: 'completed' },
        {
          id: 'step-3',
          label: 'Preparing summary',
          status: 'active',
          subSteps: [
            { id: 'sub-1', label: 'Extracting key findings', status: 'completed' },
            { id: 'sub-2', label: 'Drafting comparison', status: 'active' },
            { id: 'sub-3', label: 'Finalizing summary', status: 'pending' },
          ],
        },
      ],
    };
  }
  if (stage === 2) {
    return {
      ...task,
      steps: [
        { id: 'step-1', label: 'Understanding request', status: 'completed' },
        { id: 'step-2', label: 'Searching sources', status: 'completed' },
        {
          id: 'step-3',
          label: 'Preparing summary',
          status: 'active',
          subSteps: [
            { id: 'sub-1', label: 'Extracting key findings', status: 'completed' },
            { id: 'sub-2', label: 'Drafting comparison', status: 'completed' },
            { id: 'sub-3', label: 'Finalizing summary', status: 'active' },
          ],
        },
      ],
    };
  }
  return {
    ...task,
    swarmAgents: task.swarmAgents?.map((agent) => ({
      ...agent,
      status: 'completed' as const,
      progressPercent: 100,
    })),
    steps: [
      { id: 'step-1', label: 'Understanding request', status: 'completed' },
      { id: 'step-2', label: 'Searching sources', status: 'completed' },
      {
        id: 'step-3',
        label: 'Preparing summary',
        status: 'completed',
        subSteps: [
          { id: 'sub-1', label: 'Extracting key findings', status: 'completed' },
          { id: 'sub-2', label: 'Drafting comparison', status: 'completed' },
          { id: 'sub-3', label: 'Finalizing summary', status: 'completed' },
        ],
      },
    ],
  };
}

const AI_BOILERPLATE_PREFIX_REGEX =
  /^(?:summarize\s+it\s*[:\-]\s*)?(?:#+\s*)?(?:please\s+|can\s+you\s+|could\s+you\s+|help\s+me\s+|i\s+(?:need|want)\s+(?:you\s+to\s+)?)?(?:output|return|print|give\s+me|write|produce|create|build|generate|make|draft|compose|design|prepare|render)\s+(?:only\s+)?(?:an?\s+|the\s+)?(?:single\s+|complete\s+|standalone\s+|short\s+|concise\s+|raw\s+)?(?:html|htm|svg|css|js|javascript|ts|typescript|python|sql|markdown|md|json|code)\s*(?:code\s*)?(?:block|snippet|file|script|document|artifact|widget)?\s*(?:contain(?:ing|s)?\.{0,3}|with|of|for|showing|that\s+(?:shows|renders|implements|creates|builds|displays))?\s*(?:an?\s+|the\s+)?/i;

const DANGLING_TAIL_WORDS =
  /^(?:a|an|the|and|or|but|for|from|with|via|to|of|in|on|by|at|as|into|that|which|contain\w*|show\w*|includ\w*)$/i;

export function isTruncatedPromptPattern(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (/(?:\.\.\.|\u2026)\s*$/.test(trimmed)) return true;
  if (
    /^(?:summarize\s+it\s*[:\-]\s*)?(?:#+\s*)?(?:output|return|print|give\s+me)\s+(?:only\s+)?(?:an?\s+)?(?:single\s+|complete\s+)?(?:html|htm|svg|code|script|markdown|json)/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (/^#+\s*(?:output|return|write|create|generate|draft)\b/i.test(trimmed) || trimmed.includes('```')) {
    return true;
  }
  if (
    /\b(?:and|or|but|with|for|from|of|to|in|on|via|the|an|a|into|about|containing|showing)\s*$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    /^(?:analy[sz]e|review|inspect|read|compare)\s+.+\.(?:pdf|docx?|xlsx?|csv)\b.*\band\s+[A-Z][a-z]+$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

export function extractPromptSubjectKeywords(
  prompt: string,
  maxLength = 42
): string {
  const raw = (prompt || '')
    .replace(/```[a-zA-Z0-9_-]*\r?\n?/g, ' ')
    .replace(/```/g, ' ')
    .replace(/^#{1,6}\s+/gm, ' ')
    .replace(/[\r\n`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return 'Orbit task';

  // Detect "@FileA and @FileB and produce <deliverable>" multi-source analysis prompts
  let cleaned = raw;
  const compoundDeliverable = cleaned.match(
    /^(?:analy[sz]e|review|inspect|read|check|compare|combine|synthesize|examine|audit|use|using|from|based\s+on)\s+(.+?)\b(?:and\s+(?:then\s+)?|,\s*(?:then\s+)?)(?:produce|create|build|generate|draft|write|make|design|prepare|output)\s+(?:an?\s+|the\s+)?(.+)$/i
  );
  if (compoundDeliverable) {
    const inputClause = compoundDeliverable[1];
    const deliverableClause = compoundDeliverable[2].trim();
    const mentionsFile =
      /@|\.(?:pdf|docx?|xlsx?|csv|pptx?|md|txt|json)\b/i.test(inputClause);
    const deliverableWords = deliverableClause.split(/\s+/).filter(Boolean);
    if ((mentionsFile || inputClause.length >= 24) && deliverableWords.length >= 2) {
      cleaned = deliverableClause;
    }
  }

  // Strip @file.ext markers cleanly into human-readable document names
  cleaned = cleaned.replace(
    /@([A-Za-z0-9 _.-]+?\.(?:pdf|docx?|xlsx?|csv|pptx?|md|txt|json|ts|tsx|js|jsx|py|html|svg))\b/gi,
    (_m, fname: string) => fname.replace(/\.[a-z0-9]+$/i, '').trim()
  );

  // Also clean bare file extensions in titles when surrounded by prose
  cleaned = cleaned.replace(
    /\b([A-Za-z0-9_-]+(?:\s+[A-Za-z0-9_-]+)*)\.(?:pdf|docx?|xlsx?|csv|pptx?|md|txt|json)\b/gi,
    (_m, stem: string) => stem.trim()
  );

  // Strip polite prefixes & AI code-block instruction boilerplate
  cleaned = cleaned
    .replace(/^(?:summarize\s+it\s*[:\-]\s*)?/i, '')
    .replace(/^(?:please\s+|can\s+you\s+|could\s+you\s+|help\s+me\s+)+/i, '')
    .replace(AI_BOILERPLATE_PREFIX_REGEX, '')
    .replace(
      /^(?:output|return|print|create|build|generate|draft|compose|prepare|make|write)\s+(?:only\s+)?(?:and\s+send\s+)?(?:an?\s+|the\s+)?/i,
      ''
    )
    .replace(
      /,\s*(?:ready\s+to\s+preview|no\s+intro\s+prose|without\s+writing\s+custom\s+code|right\s+now).*$/i,
      ''
    )
    .replace(/\s*\([^)]*(?:no\s+js|no\s+intro|canvas)[^)]*\)/gi, '')
    .replace(
      /\s+(?:in\s+(?:a\s+)?(?:split\s+)?canvas(?:\s+table)?|ready\s+to\s+preview(?:\s+in\s+canvas)?)\s*[.!?]*$/i,
      ''
    )
    .replace(/^["'“”‘’#*\-:\s]+|["'“”‘’]+$/g, '')
    .replace(/[.\u2026]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // If boilerplate stripping left an empty string (e.g. standalone "Output an html code block contain...")
  if (!cleaned) {
    const langMatch = raw.match(/\b(html|svg|typescript|javascript|python|sql|markdown|json|css)\b/i);
    if (langMatch) {
      cleaned = `${langMatch[1].toUpperCase()} widget`;
    } else {
      cleaned = raw
        .replace(/^(?:output|return|print|generate|create)\s+(?:only\s+)?(?:an?\s+)?/i, '')
        .replace(/\bcontain\w*\b.*$/i, '')
        .replace(/[.\u2026]+$/g, '')
        .trim();
    }
  }

  // Whole-word clamp with zero ellipses and clean noun-phrase tail
  const words = cleaned.split(/\s+/).filter(Boolean);
  const picked: string[] = [];
  let charCount = 0;
  for (const word of words) {
    const nextLen = picked.length === 0 ? word.length : charCount + 1 + word.length;
    if (nextLen <= maxLength) {
      picked.push(word);
      charCount = nextLen;
    } else {
      break;
    }
  }

  if (picked.length === 0 && words.length > 0) {
    picked.push(words[0].slice(0, maxLength));
  }

  while (
    picked.length >= 2 &&
    DANGLING_TAIL_WORDS.test(picked[picked.length - 1])
  ) {
    picked.pop();
  }

  const finalTitle = picked
    .join(' ')
    .replace(/[,:;\-–—.\u2026]+$/g, '')
    .trim();

  if (!finalTitle) return 'Orbit task';
  return finalTitle.charAt(0).toUpperCase() + finalTitle.slice(1);
}

export function processWorkspaceTitle(
  rawTitleOrPrompt: string,
  options?: { fallbackPrompt?: string; maxLength?: number }
): string {
  const maxLength = options?.maxLength ?? 42;
  const raw = (rawTitleOrPrompt || '').trim();
  const fallback = (options?.fallbackPrompt || '').trim();

  if (!raw && fallback) {
    return extractPromptSubjectKeywords(fallback, maxLength);
  }
  if (!raw) {
    return 'Orbit task';
  }

  const shouldRepair =
    isTruncatedPromptPattern(raw) ||
    /^(?:summarize\s+it|output|return|print|create|build|generate|write|draft|analy[sz]e|compare)\b/i.test(
      raw
    ) ||
    raw.length > maxLength + 4 ||
    /@[A-Za-z0-9 _.-]+\.[a-z0-9]+/i.test(raw);

  if (shouldRepair) {
    const sourceText =
      fallback && (!isTruncatedPromptPattern(fallback) || fallback.length > raw.length + 6)
        ? fallback
        : raw;
    return extractPromptSubjectKeywords(sourceText, maxLength);
  }

  const cleanedDirect = raw
    .replace(/^#+\s+/, '')
    .replace(/[.\u2026]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanedDirect) return 'Orbit task';
  return cleanedDirect.charAt(0).toUpperCase() + cleanedDirect.slice(1);
}

export function deriveWorkspaceTabTitle(
  titleOrPrompt: string,
  fallbackPrompt?: string
): string {
  return processWorkspaceTitle(titleOrPrompt, {
    fallbackPrompt,
    maxLength: 32,
  });
}


export function ensureUniqueChatTitle(
  candidateTitle: string,
  existingTasks: Array<{ id?: string; title: string }>,
  excludeTaskId?: string | null,
  fallbackPrompt?: string
): string {
  const base = processWorkspaceTitle(candidateTitle, {
    fallbackPrompt,
    maxLength: 42,
  });
  const normalizedTaken = new Set(
    existingTasks
      .filter((t) => !excludeTaskId || t.id !== excludeTaskId)
      .map((t) => t.title.trim().toLowerCase())
      .filter(Boolean)
  );
  if (!normalizedTaken.has(base.toLowerCase())) {
    return base;
  }
  let suffix = 2;
  while (suffix < 200) {
    const candidate = `${base} (${suffix})`;
    if (!normalizedTaken.has(candidate.toLowerCase())) {
      return candidate;
    }
    suffix += 1;
  }
  return `${base} (${Date.now().toString().slice(-3)})`;
}

export function sanitizeAutomationSummaryExcerpt(
  text: string,
  maxLength = 260
): string {
  const normalized = (text || '')
    .replace(/```[a-zA-Z0-9_-]*\r?\n?/g, ' ')
    .replace(/```/g, ' ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^\s*[-*#]+\s+/gm, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return '';

  // Clean accidental "summarize it: # Output an html code block contain..." echoes
  const rawEcho = normalized.match(
    /^(?:summarize\s+it\s*[:\-]\s*)?(?:#+\s*)?(?:output|return|write|create|generate)\s+(?:only\s+)?(?:an?\s+)?(?:html|svg|code|script|markdown)[^\n]{0,120}$/i
  );
  if (rawEcho || /#\s*output\s+an?\s+html\s+code\s+block/i.test(normalized)) {
    const stripped = normalized
      .replace(/^summarize\s+it\s*[:\-]\s*/i, '')
      .replace(/#+\s*/g, '')
      .trim();
    const cleanSubject = extractPromptSubjectKeywords(stripped, 60);
    return `Summarized workspace artifact: ${cleanSubject}.`;
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }
  const clipped = normalized.slice(0, maxLength).replace(/\s+\S*$/, '').trim();
  return clipped ? `${clipped}…` : normalized.slice(0, maxLength);
}

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.tsv',
  '.json',
  '.jsonl',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.xml',
  '.yaml',
  '.yml',
  '.toml',
  '.sql',
  '.sh',
  '.bash',
  '.log',
  '.ini',
  '.conf',
  '.svg',
]);

const GEMINI_INLINE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export function formatShortWorkspaceDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function buildUniqueUploadedFilename(
  rawName: string,
  existingNames: Iterable<string>
): string {
  const sanitized = (rawName || 'Uploaded file').trim() || 'Uploaded file';
  const taken = new Set(Array.from(existingNames, (n) => n.trim().toLowerCase()));
  if (!taken.has(sanitized.toLowerCase())) {
    return sanitized;
  }
  const dotIdx = sanitized.lastIndexOf('.');
  const hasExt = dotIdx > 0;
  const stem = hasExt ? sanitized.slice(0, dotIdx) : sanitized;
  const ext = hasExt ? sanitized.slice(dotIdx) : '';
  let suffix = 2;
  while (taken.has(`${stem} (${suffix})${ext}`.toLowerCase())) {
    suffix += 1;
  }
  return `${stem} (${suffix})${ext}`;
}

export function inferMimeTypeFromName(filename: string, providedType?: string): string {
  if (providedType && providedType.trim()) {
    return providedType.trim();
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
  if (lower.endsWith('.json') || lower.endsWith('.jsonl')) return 'application/json';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.xml')) return 'application/xml';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  return 'text/plain';
}

export function isTextReadableFile(filename: string, mimeType?: string): boolean {
  const lower = filename.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
  if (TEXT_EXTENSIONS.has(ext)) return true;
  if (!mimeType) return false;
  const lowerMime = mimeType.toLowerCase();
  return (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'application/javascript'
  );
}

export function isGeminiNativeBinaryMime(mimeType?: string): boolean {
  if (!mimeType) return false;
  return GEMINI_INLINE_MIME_TYPES.has(mimeType.toLowerCase());
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function readBrowserFileAsLibraryFile(
  file: File,
  index = 0
): Promise<LibraryFile> {
  const extension = inferLibraryFileExtension(file.name);
  const mimeType = inferMimeTypeFromName(file.name, file.type);
  const base: LibraryFile = {
    id: `file-${Date.now()}-${index}`,
    name: file.name,
    typeLabel: formatFileTypeLabel(extension),
    extension,
    addedDate: formatShortWorkspaceDate(),
    addedAtIso: new Date().toISOString(),
    location: 'In workspace',
    sizeLabel: formatFileSizeLabel(file.size),
    mimeType,
  };

  if (isTextReadableFile(file.name, mimeType)) {
    const rawText = await file.text().catch(() => '');
    const content = rawText.slice(0, 120_000);
    const compact = content.replace(/\s+/g, ' ').trim();
    return {
      ...base,
      content,
      summary: compact
        ? compact.slice(0, 220) + (compact.length > 220 ? '…' : '')
        : `Uploaded ${file.name} to workspace Library and indexed for Orbit queries.`,
    };
  }

  // Binary files (PDF, DOCX, XLSX, images): capture base64 up to 6 MB raw
  if (file.size <= 6 * 1024 * 1024) {
    const buf = await file.arrayBuffer().catch(() => null);
    if (buf) {
      const base64Data = arrayBufferToBase64(buf);
      let extractedContent: string | undefined;

      // For Office XML archives, ask server extractor for immediate text preview if running in browser
      if (
        (extension === 'DOCX' || extension === 'XLSX') &&
        typeof fetch === 'function'
      ) {
        try {
          const res = await fetch('/api/files/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: file.name,
              mimeType,
              base64Data,
            }),
          });
          if (res.ok) {
            const data = (await res.json().catch(() => null)) as {
              ok?: boolean;
              content?: string;
            } | null;
            if (data?.ok && data.content?.trim()) {
              extractedContent = data.content.trim().slice(0, 120_000);
            }
          }
        } catch {
          // Server extraction happens automatically during /api/agent/run as well
        }
      }

      const compact = extractedContent?.replace(/\s+/g, ' ').trim();
      return {
        ...base,
        base64Data,
        content: extractedContent,
        summary: compact
          ? compact.slice(0, 220) + (compact.length > 220 ? '…' : '')
          : `Uploaded ${file.name} (${base.sizeLabel}) and ready for Orbit inspection.`,
      };
    }
  }

  return {
    ...base,
    summary: `Uploaded ${file.name} (${base.sizeLabel}) to workspace Library.`,
  };
}

export function buildConversationHistoryPayload(
  messages: ChatMessage[],
  maxTurns = 16
): ConversationHistoryTurn[] {
  const valid = messages.filter((m) => {
    if (m.isStreaming) return false;
    const text = m.content.trim();
    if (!text) return false;
    if (m.role === 'assistant' && text.startsWith('Orbit could not reach Gemini:')) {
      return false;
    }
    return true;
  });

  return valid.slice(-maxTurns).map((m) => ({
    role: m.role,
    content: m.content.trim().slice(0, 6000),
  }));
}

export function buildActiveArtifactContext(
  artifact: ArtifactItem | null
): ActiveArtifactPayload | undefined {
  if (!artifact) return undefined;
  return {
    id: artifact.id,
    title: artifact.title,
    kind: artifact.kind,
    version: artifact.version,
    content: artifact.content.slice(0, 16_000),
    slides: artifact.slides,
  };
}

export function buildRecentTaskHistoryContext(
  recentTasks: RecentTask[],
  excludeTaskId?: string | null,
  maxItems = 4
): string | undefined {
  const items = recentTasks
    .filter((t) => t.id !== excludeTaskId && (t.outputSummary || t.prompt))
    .slice(0, maxItems);

  if (items.length === 0) return undefined;

  return items
    .map((t) => {
      const summary = (t.outputSummary || t.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 260);
      const sources =
        t.outputSources && t.outputSources.length > 0
          ? ` [Sources: ${t.outputSources.slice(0, 4).join(', ')}]`
          : '';
      return `- ${t.title} (${t.updatedAt}): ${summary}${sources}`;
    })
    .join('\n');
}

export function parseSlidesFromMarkdown(markdown: string): SlideItem[] | undefined {
  const lines = markdown.split('\n');
  const hashHeadingRegex = /^(#{1,4})\s+(.+)$/;
  const standaloneSlideRegex =
    /^(?:\*\*|__|\*)?Slide\s+(\d+)\s*[:.\-—–]\s*(.+?)(?:\*\*|__|\*)?$/i;

  const sections: Array<{ heading: string; slideNum?: number; bodyLines: string[] }> = [];
  let current: { heading: string; slideNum?: number; bodyLines: string[] } | null = null;
  let explicitSlideCount = 0;
  let inCodeFence = false;
  let hasCodeBlocks = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
      hasCodeBlocks = true;
      if (current) {
        current.bodyLines.push(rawLine);
      }
      continue;
    }

    if (inCodeFence) {
      if (current) {
        current.bodyLines.push(rawLine);
      }
      continue;
    }

    const hashMatch = trimmed.match(hashHeadingRegex);
    if (hashMatch) {
      const hashes = hashMatch[1].length;
      const cleanedInner = hashMatch[2]
        .replace(/^[*_`]+|[*_`]+$/g, '')
        .trim();
      const slideLabelMatch = cleanedInner.match(
        /^(?:Slide\s+(\d+)\s*[:.\-—–]?\s*)?(.+)$/i
      );
      const slideNum = slideLabelMatch?.[1] ? Number(slideLabelMatch[1]) : undefined;
      const titleText = (slideLabelMatch?.[2] ?? cleanedInner)
        .replace(/[*_`]/g, '')
        .trim();
      const isSlideHeading = Boolean(slideNum) || (hashes >= 2 && hashes <= 3);

      // Skip top-level deck title (# Deck Title) if it has no Slide N label
      if (hashes === 1 && !slideNum) {
        continue;
      }

      // Inside an explicit Slide N section, keep non-Slide subheadings (### / ####) as bold bullets in the current slide
      if (current?.slideNum !== undefined && !slideNum && hashes >= 3 && titleText) {
        current.bodyLines.push(`- **${titleText}**`);
        continue;
      }

      if (isSlideHeading && titleText) {
        if (slideNum) explicitSlideCount += 1;
        if (current) sections.push(current);
        current = { heading: titleText, slideNum, bodyLines: [] };
        continue;
      }
    }

    const standaloneMatch = trimmed.match(standaloneSlideRegex);
    if (standaloneMatch) {
      const slideNum = Number(standaloneMatch[1]);
      const titleText = standaloneMatch[2].replace(/[*_`]/g, '').trim();
      if (titleText) {
        explicitSlideCount += 1;
        if (current) sections.push(current);
        current = { heading: titleText, slideNum, bodyLines: [] };
        continue;
      }
    }

    if (current) {
      current.bodyLines.push(rawLine);
    }
  }
  if (current) sections.push(current);

  // Never misclassify technical documentation or code tutorials as slide decks
  if (hasCodeBlocks && explicitSlideCount < 2) {
    return undefined;
  }

  if (sections.length < 2 && explicitSlideCount === 0) {
    return undefined;
  }

  const parsed: SlideItem[] = sections
    .map((sec) => {
      const bullets: string[] = [];
      let note: string | undefined;

      for (const line of sec.bodyLines) {
        const clean = line.trim();
        if (!clean || clean.startsWith('```') || /^(?:-{3,}|\*{3,}|_{3,})$/.test(clean)) continue;
        const noteMatch = clean.match(
          /^(?:>\s*)?(?:\*\*?)?(?:Speaker\s*notes?|Notes?)\s*[:\-]\*?\*?\s*(.+)$/i
        );
        if (noteMatch) {
          note = noteMatch[1].replace(/^\*+|\*+$/g, '').trim();
          continue;
        }
        const bulletMatch = clean.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
        if (bulletMatch) {
          bullets.push(bulletMatch[1].trim());
        } else if (!clean.startsWith('#')) {
          bullets.push(clean);
        }
      }

      return {
        heading: sec.heading,
        slideNum: sec.slideNum,
        hasBody: bullets.length > 0 || Boolean(note),
        bullets,
        note,
      };
    })
    .filter((sec) => {
      if (!sec.heading) return false;
      // When explicit Slide N headers exist, drop any unnumbered intro/outro preamble section
      if (explicitSlideCount >= 2 && sec.slideNum === undefined) {
        return false;
      }
      return true;
    })
    .map((sec, idx) => {
      const displayNum = sec.slideNum ?? idx + 1;
      const numLabel = String(displayNum).padStart(2, '0');
      return {
        id: `slide-${displayNum}-${idx}`,
        kicker: `${numLabel} · Slide ${displayNum}`,
        title: sec.heading,
        bullets:
          sec.bullets.length > 0
            ? sec.bullets
            : ['Key strategic details covered in the workspace deck.'],
        note: sec.note,
      };
    });

  return parsed.length > 0 ? parsed : undefined;
}

export function serializeSlidesToMarkdown(
  deckTitle: string,
  slides: SlideItem[]
): string {
  const header = `# ${deckTitle.trim() || 'Slide Deck'}`;
  const slideBlocks = slides.map((slide, index) => {
    const cleanNumMatch = slide.kicker?.match(/Slide\s+(\d+)/i);
    const num = cleanNumMatch ? Number(cleanNumMatch[1]) : index + 1;
    const bullets = slide.bullets.map((b) => `- ${b}`);
    if (slide.note?.trim()) {
      bullets.push(`Speaker note: ${slide.note.trim()}`);
    }
    return [`### Slide ${num}: ${slide.title}`, ...bullets].join('\n');
  });
  return [header, ...slideBlocks].join('\n\n');
}

export function parseTableFromMarkdown(
  markdown: string
): { headers: string[]; rows: string[][] } | undefined {
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (headerLine.startsWith('|') && sepLine.startsWith('|') && sepLine.includes('-')) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(headerLine);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        rows.push(parseRow(lines[j]));
        j++;
      }
      if (headers.length > 0 && rows.length > 0) {
        return { headers, rows };
      }
    }
  }
  return undefined;
}

export function resolveAttachedDocuments(params: {
  attachedSources: string[];
  promptText: string;
  libraryFiles: LibraryFile[];
  artifactsById?: Record<string, ArtifactItem>;
  recentTasks?: RecentTask[];
  conversationSources?: string[];
}): {
  resolvedSources: string[];
  attachedDocuments: AttachedDocumentPayload[];
} {
  const {
    attachedSources,
    promptText,
    libraryFiles,
    artifactsById = {},
    recentTasks = [],
    conversationSources = [],
  } = params;
  const lowerPrompt = promptText.toLowerCase();

  // Include explicitly attached sources plus any Library file directly named in prompt
  const candidateNames: string[] = [...attachedSources];
  for (const file of libraryFiles) {
    const lowerName = file.name.toLowerCase();
    if (
      lowerPrompt.includes(lowerName) &&
      !candidateNames.some((n) => n.toLowerCase() === lowerName)
    ) {
      candidateNames.push(file.name);
    }
  }

  const resolvedSources = Array.from(new Set(candidateNames));
  const allLookupNames = Array.from(new Set([...resolvedSources, ...conversationSources]));
  const attachedDocuments: AttachedDocumentPayload[] = [];
  const seenDocNames = new Set<string>();

  for (const sourceName of allLookupNames) {
    const normalized = sourceName.trim().toLowerCase();
    if (!normalized || seenDocNames.has(normalized)) continue;

    const matchedFile =
      libraryFiles.find((f) => f.name.toLowerCase() === normalized) ||
      libraryFiles.find(
        (f) =>
          f.name.toLowerCase().includes(normalized) ||
          normalized.includes(f.name.toLowerCase())
      );

    if (matchedFile) {
      seenDocNames.add(normalized);
      const actualContent = matchedFile.content?.trim();
      const base64Data = matchedFile.base64Data;
      // Only fall back to summary if neither real extracted content nor raw binary data is available
      const textContent =
        actualContent || (!base64Data ? matchedFile.summary?.trim() : undefined);

      if (textContent || base64Data) {
        attachedDocuments.push({
          name: matchedFile.name,
          mimeType: matchedFile.mimeType,
          content: textContent ? textContent.slice(0, 45_000) : undefined,
          base64Data,
        });
      }
      continue;
    }

    const matchedArtifact = Object.values(artifactsById).find(
      (a) => a.title.toLowerCase() === normalized
    );
    if (matchedArtifact) {
      seenDocNames.add(normalized);
      attachedDocuments.push({
        name: matchedArtifact.title,
        mimeType: 'text/markdown',
        content: matchedArtifact.content.slice(0, 45_000),
      });
      continue;
    }

    const matchedTask = recentTasks.find(
      (t) => t.title.toLowerCase() === normalized
    );
    if (matchedTask) {
      const taskSummary = [
        matchedTask.outputSummary,
        ...(matchedTask.outputHighlights ?? []).map((h) => `- ${h}`),
      ]
        .filter(Boolean)
        .join('\n');
      if (taskSummary) {
        seenDocNames.add(normalized);
        attachedDocuments.push({
          name: matchedTask.title,
          mimeType: 'text/markdown',
          content: taskSummary.slice(0, 20_000),
        });
      }
    }
  }

  return { resolvedSources, attachedDocuments };
}

function toArtifactSnapshot(artifact: ArtifactItem): ArtifactVersionSnapshot {
  return {
    version: artifact.version,
    title: artifact.title,
    kind: artifact.kind,
    content: artifact.content,
    updatedAt: artifact.updatedAt,
    slides: artifact.slides,
    slideTheme: artifact.slideTheme,
    tableData: artifact.tableData,
    imageUrl: artifact.imageUrl,
    secondaryImageUrl: artifact.secondaryImageUrl,
    mimeType: artifact.mimeType,
    aspectRatio: artifact.aspectRatio,
    imageSize: artifact.imageSize,
    imageModel: artifact.imageModel,
    svgContent: artifact.svgContent,
    marks: artifact.marks,
    textLayers: artifact.textLayers,
  };
}

function hasArtifactBody(artifact: ArtifactItem): boolean {
  return Boolean(
    artifact.content.trim() ||
      artifact.imageUrl ||
      artifact.svgContent ||
      (artifact.slides && artifact.slides.length > 0)
  );
}

export function recordArtifactVersionSnapshot(
  previous: ArtifactItem | null | undefined,
  next: ArtifactItem
): ArtifactItem {
  if (!previous) {
    return {
      ...next,
      versions: next.versions && next.versions.length > 0 ? next.versions : [toArtifactSnapshot(next)],
    };
  }

  const prevHistory =
    previous.versions && previous.versions.length > 0
      ? previous.versions
      : hasArtifactBody(previous)
      ? [toArtifactSnapshot(previous)]
      : [];

  const merged = [...prevHistory];
  if (hasArtifactBody(previous) && !merged.some((v) => v.version === previous.version)) {
    merged.push(toArtifactSnapshot(previous));
  }
  const withoutNextDup = merged.filter((v) => v.version !== next.version);
  withoutNextDup.push(toArtifactSnapshot(next));

  return {
    ...next,
    versions: withoutNextDup.slice(-12),
  };
}

export function restoreArtifactVersionSnapshot(
  artifact: ArtifactItem,
  targetVersion: number
): ArtifactItem {
  const snapshot = artifact.versions?.find((v) => v.version === targetVersion);
  if (!snapshot) return artifact;

  return {
    ...artifact,
    title: snapshot.title,
    kind: snapshot.kind,
    content: snapshot.content,
    slides: snapshot.slides,
    slideTheme: snapshot.slideTheme,
    tableData: snapshot.tableData,
    imageUrl: snapshot.imageUrl,
    secondaryImageUrl: snapshot.secondaryImageUrl,
    mimeType: snapshot.mimeType,
    aspectRatio: snapshot.aspectRatio,
    imageSize: snapshot.imageSize,
    imageModel: snapshot.imageModel,
    svgContent: snapshot.svgContent,
    marks: snapshot.marks,
    textLayers: snapshot.textLayers,
    version: snapshot.version,
    updatedAt: `Restored v${snapshot.version}`,
    versions: artifact.versions,
  };
}

export function createArtifactFromMessage(
  msg: ChatMessage,
  fallbackTitle?: string
): ArtifactItem {
  const content = msg.content.trim();
  const codeBlock = extractPrimaryCodeBlock(content);
  const markup = extractPreviewableMarkup(content);
  const hasExplicitSlideHeadings = /(?:^|\n)(?:#{1,4}\s*)?(?:\*\*|__|\*)?Slide\s+\d+\b/im.test(
    content
  );
  const wantsSlidesByTitle = Boolean(
    fallbackTitle && /\b(slide|slides|deck|pitch deck|presentation)\b/i.test(fallbackTitle)
  );
  const slides =
    !codeBlock && (hasExplicitSlideHeadings || wantsSlidesByTitle)
      ? parseSlidesFromMarkdown(content)
      : undefined;
  const tableData = !codeBlock ? parseTableFromMarkdown(content) : undefined;

  let kind: ArtifactKind = 'document';
  if (slides && slides.length > 0) {
    kind = 'slides';
  } else if (markup || (codeBlock && codeBlock.language !== 'text')) {
    kind = 'code';
  } else if (tableData && tableData.rows.length > 0 && content.length < 1800) {
    kind = 'table';
  }

  const headingMatch = content.match(/^#{1,3}\s+(.+)$/m);
  const candidateTitle =
    fallbackTitle && fallbackTitle !== 'Orbit agent ready'
      ? fallbackTitle
      : headingMatch?.[1] || content.slice(0, 80);

  const title = processWorkspaceTitle(candidateTitle, { maxLength: 42 });
  const base: ArtifactItem = {
    id: `artifact-msg-${Date.now()}`,
    title,
    kind,
    version: 1,
    updatedAt: 'Opened just now',
    content: content.startsWith('#') || kind === 'code' ? content : `# ${title}\n\n${content}`,
    ...(slides ? { slides } : {}),
    ...(tableData ? { tableData } : {}),
  };

  return {
    ...base,
    versions: [toArtifactSnapshot(base)],
  };
}

export function buildUpdatedLiveArtifact(params: {
  plannedArtifact: ArtifactItem;
  liveText: string;
  existingArtifact?: ArtifactItem | null;
  promptText: string;
}): ArtifactItem {
  const { plannedArtifact, liveText, existingArtifact, promptText } = params;
  const cleanTitle = processWorkspaceTitle(plannedArtifact.title, {
    fallbackPrompt: promptText,
    maxLength: 42,
  });
  const formattedContent = liveText.trimStart().startsWith('#')
    ? liveText
    : `# ${cleanTitle}\n\n${liveText}`;

  const lower = promptText.toLowerCase();
  const hasFencedCode = /```[a-zA-Z0-9_-]*\r?\n[\s\S]+?```/.test(liveText);
  const explicitlyWantsSlides = /\b(slide|slides|deck|presentation|pitch deck)\b/i.test(lower);
  const prohibitsCode =
    /\b(?:without|no|don't|do\s+not|never|avoid)\s+(?:writing\s+|generating\s+|creating\s+|any\s+|custom\s+)*code\b/i.test(
      lower
    );
  const explicitlyWantsCode =
    !prohibitsCode &&
    /\b(typescript|javascript|python|sql|bash|script|function|snippet|refactor|component|algorithm|jsdoc|html|svg|code)\b|write\s+(a\s+|the\s+)?code\b|source\s+code/i.test(
      lower
    );
  const isCodeArtifact =
    explicitlyWantsCode ||
    plannedArtifact.kind === 'code' ||
    (existingArtifact?.kind === 'code' && !explicitlyWantsSlides) ||
    (hasFencedCode && !explicitlyWantsSlides);

  const hasExplicitSlideHeadings = /(?:^|\n)(?:#{1,4}\s*)?(?:\*\*|__|\*)?Slide\s+\d+\b/im.test(
    liveText
  );
  const allowSlides =
    explicitlyWantsSlides ||
    plannedArtifact.kind === 'slides' ||
    hasExplicitSlideHeadings ||
    existingArtifact?.kind === 'slides';

  const parsedSlides =
    !isCodeArtifact && allowSlides ? parseSlidesFromMarkdown(liveText) : undefined;
  const parsedTable = !isCodeArtifact ? parseTableFromMarkdown(liveText) : undefined;

  const isSlideFollowUp =
    existingArtifact?.kind === 'slides' &&
    !isCodeArtifact &&
    /\b(slide|slides|deck|presentation|add|edit|update|revise|shorter|concise|bullets|tone|pricing|unit economics)\b/i.test(
      lower
    );

  let nextArtifact: ArtifactItem;

  if (plannedArtifact.kind === 'image' || existingArtifact?.kind === 'image') {
    nextArtifact = {
      ...plannedArtifact,
      title: existingArtifact?.kind === 'image' ? existingArtifact.title : cleanTitle,
      kind: 'image',
      content: formattedContent,
      slides: undefined,
      tableData: undefined,
      imageUrl: plannedArtifact.imageUrl ?? existingArtifact?.imageUrl,
      secondaryImageUrl: plannedArtifact.secondaryImageUrl ?? existingArtifact?.secondaryImageUrl,
      maskDataUrl: plannedArtifact.maskDataUrl,
      mimeType: plannedArtifact.mimeType ?? existingArtifact?.mimeType,
      aspectRatio: plannedArtifact.aspectRatio ?? existingArtifact?.aspectRatio,
      imageSize: plannedArtifact.imageSize ?? existingArtifact?.imageSize,
      imageModel: plannedArtifact.imageModel ?? existingArtifact?.imageModel,
      svgContent: plannedArtifact.svgContent ?? existingArtifact?.svgContent,
      marks: plannedArtifact.marks ?? existingArtifact?.marks,
      textLayers: plannedArtifact.textLayers ?? existingArtifact?.textLayers,
    };
  } else if (
    parsedSlides &&
    parsedSlides.length > 0 &&
    (plannedArtifact.kind === 'slides' ||
      explicitlyWantsSlides ||
      hasExplicitSlideHeadings ||
      isSlideFollowUp)
  ) {
    nextArtifact = {
      ...plannedArtifact,
      kind: 'slides',
      title:
        existingArtifact?.kind === 'slides' && (/\badd\s+slide\b/i.test(lower) || isSlideFollowUp)
          ? existingArtifact.title
          : cleanTitle,
      content: formattedContent,
      slides: parsedSlides,
      tableData: undefined,
    };
  } else if (
    parsedTable &&
    !isCodeArtifact &&
    (plannedArtifact.kind === 'table' ||
      existingArtifact?.kind === 'table' ||
      /\b(compar\w*|pricing|matrix|table|benchmark|vs\.?)\b/i.test(lower) ||
      parsedTable.rows.length >= 2)
  ) {
    nextArtifact = {
      ...plannedArtifact,
      title: cleanTitle,
      kind: 'table',
      content: formattedContent,
      tableData: parsedTable,
      slides: undefined,
    };
  } else {
    nextArtifact = {
      ...plannedArtifact,
      title: cleanTitle,
      kind: isCodeArtifact ? 'code' : 'document',
      content: formattedContent,
      slides: undefined,
      tableData: undefined,
    };
  }

  return recordArtifactVersionSnapshot(existingArtifact, nextArtifact);
}

export function upsertRecentTaskFromSession(
  recentTasks: RecentTask[],
  params: {
    activeRecentTaskId: string | null;
    messages: ChatMessage[];
    artifactsById: Record<string, ArtifactItem>;
    activeArtifact: ArtifactItem | null;
    activeTask: ActiveWorkspaceTask;
    mode: AgentMode;
    status: RecentTask['status'];
    fallbackTask?: RecentTask;
  }
): { recentTasks: RecentTask[]; activeRecentTaskId: string } {
  const {
    activeRecentTaskId,
    messages,
    artifactsById,
    activeArtifact,
    activeTask,
    mode,
    status,
    fallbackTask,
  } = params;

  const firstUserMsg = messages.find((m) => m.role === 'user');
  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant');

  const mergedArtifactsById: Record<string, ArtifactItem> = {
    ...artifactsById,
    ...(activeArtifact ? { [activeArtifact.id]: activeArtifact } : {}),
  };

  const sanitizedMessages = messages.map((m) => ({
    ...m,
    isStreaming: status === 'In progress' ? m.isStreaming : false,
  }));

  const targetId = activeRecentTaskId || fallbackTask?.id || `task-${Date.now()}`;
  const existingIdx = recentTasks.findIndex((t) => t.id === targetId);
  const existing = existingIdx >= 0 ? recentTasks[existingIdx] : undefined;

  const prompt = existing?.prompt || fallbackTask?.prompt || firstUserMsg?.content || '';
  const rawCandidateTitle =
    existing?.title ||
    fallbackTask?.title ||
    (activeTask.title && activeTask.title !== 'Comparing project tools'
      ? activeTask.title
      : firstUserMsg?.content || 'Orbit task');

  const title = processWorkspaceTitle(rawCandidateTitle, {
    fallbackPrompt: prompt,
    maxLength: 42,
  });

  const resolvedPrompt = prompt || title;

  const outputSources = Array.from(
    new Set([
      ...(lastAssistantMsg?.citations ?? []),
      ...(firstUserMsg?.attachedSources ?? []),
      ...(existing?.outputSources ?? fallbackTask?.outputSources ?? []),
    ])
  );

  const updatedEntry: RecentTask = {
    ...(existing ?? {}),
    id: targetId,
    title,
    prompt: resolvedPrompt,
    updatedAt: 'Just now',
    status,
    mode,
    outputSummary:
      (lastAssistantMsg?.content && lastAssistantMsg.content.trim()) ||
      existing?.outputSummary ||
      fallbackTask?.outputSummary,
    outputSources: outputSources.length > 0 ? outputSources : existing?.outputSources,
    messages: sanitizedMessages,
    artifact: activeArtifact ?? existing?.artifact ?? fallbackTask?.artifact,
    artifactsById:
      Object.keys(mergedArtifactsById).length > 0
        ? mergedArtifactsById
        : existing?.artifactsById,
    activeTask,
  };

  const others = recentTasks.filter((t) => t.id !== targetId);
  return {
    recentTasks: [updatedEntry, ...others],
    activeRecentTaskId: targetId,
  };
}

export function restoreSessionFromRecentTask(
  task: RecentTask,
  privacySettings: PrivacySettings
): {
  messages: ChatMessage[];
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  activeTask: ActiveWorkspaceTask;
  agentMode: AgentMode;
  rightPaneMode: 'activity' | 'artifact';
} {
  const healedTaskTitle = processWorkspaceTitle(task.title, {
    fallbackPrompt: task.prompt,
    maxLength: 42,
  });

  // 1. Live multi-turn session saved on this RecentTask
  if (Array.isArray(task.messages) && task.messages.length > 0) {
    const cleanMessages = task.messages.map((m) => ({
      ...m,
      isStreaming: false,
    }));
    const restoredArtifacts: Record<string, ArtifactItem> = {
      ...(task.artifactsById ?? {}),
    };
    if (task.artifact) {
      restoredArtifacts[task.artifact.id] = task.artifact;
    }

    const lastAssistant = [...cleanMessages]
      .reverse()
      .find((m) => m.role === 'assistant');

    const restoredArtifact =
      task.artifact ??
      (lastAssistant?.artifactId ? restoredArtifacts[lastAssistant.artifactId] : undefined) ??
      Object.values(restoredArtifacts)[0] ??
      null;

    const restoredMode: AgentMode =
      task.mode ?? lastAssistant?.mode ?? 'agent';

    const restoredActiveTask: ActiveWorkspaceTask = task.activeTask
      ? advanceTaskStep(
          {
            ...task.activeTask,
            title: processWorkspaceTitle(task.activeTask.title || healedTaskTitle, {
              fallbackPrompt: task.prompt,
              maxLength: 42,
            }),
            requiresReview:
              lastAssistant?.approval?.status === 'pending' &&
              privacySettings.confirmExternalActions,
          },
          3
        )
      : advanceTaskStep(
          {
            id: `active-restored-${task.id}`,
            title: healedTaskTitle,
            category:
              restoredMode === 'research'
                ? 'Deep Research'
                : restoredMode === 'swarm'
                ? 'Specialist Swarm'
                : restoredMode === 'fast'
                ? 'Quick Run'
                : 'Agent Run',
            sourcesCount: task.outputSources?.length ?? 1,
            requiresReview: false,
            reviewSummary: task.outputSummary || task.prompt,
            toolCalls: lastAssistant?.toolCalls,
            swarmAgents: lastAssistant?.swarmAgents,
            steps: [
              { id: 'step-1', label: 'Understanding request', status: 'completed' },
              { id: 'step-2', label: 'Searching sources', status: 'completed' },
              { id: 'step-3', label: 'Preparing summary', status: 'completed' },
            ],
          },
          3
        );

    return {
      messages: cleanMessages,
      artifactsById: restoredArtifacts,
      activeArtifact: restoredArtifact,
      activeTask: restoredActiveTask,
      agentMode: restoredMode,
      rightPaneMode: restoredArtifact ? 'artifact' : 'activity',
    };
  }

  // 2. Seeded starter task without full chat history: reconstruct faithfully from its summary & highlights
  const sources = task.outputSources ?? [];
  const assistantContent = [
    task.outputSummary ?? `Summary for **${task.title}**.`,
    ...(task.outputHighlights && task.outputHighlights.length > 0
      ? ['', '### Highlights', ...task.outputHighlights.map((h) => `- ${h}`)]
      : []),
  ].join('\n');

  const loadedArtifact: ArtifactItem | null = task.artifact ?? null;

  const userMsg: ChatMessage = {
    id: `msg-hist-u-${task.id}`,
    role: 'user',
    content: task.prompt,
    timestamp: task.updatedAt,
    attachedSources: sources.length > 0 ? sources : undefined,
  };

  const assistantMsg: ChatMessage = {
    id: `msg-hist-a-${task.id}`,
    role: 'assistant',
    content: assistantContent,
    timestamp: task.updatedAt,
    mode: task.mode ?? 'agent',
    citations: sources.length > 0 ? sources : undefined,
    ...(loadedArtifact ? { artifactId: loadedArtifact.id } : {}),
  };

  const restoredActiveTask: ActiveWorkspaceTask = advanceTaskStep(
    {
      id: `active-hist-${task.id}`,
      title: task.title,
      category: 'Saved task',
      sourcesCount: Math.max(1, sources.length),
      requiresReview: false,
      reviewSummary: task.outputSummary || task.prompt,
      outputSummary: task.outputSummary,
      outputHighlights: task.outputHighlights,
      outputSources: sources,
      steps: [
        { id: 'step-1', label: 'Understanding request', status: 'completed' },
        { id: 'step-2', label: 'Searching sources', status: 'completed' },
        { id: 'step-3', label: 'Preparing summary', status: 'completed' },
      ],
    },
    3
  );

  return {
    messages: [userMsg, assistantMsg],
    artifactsById: loadedArtifact ? { [loadedArtifact.id]: loadedArtifact } : {},
    activeArtifact: loadedArtifact,
    activeTask: restoredActiveTask,
    agentMode: task.mode ?? 'agent',
    rightPaneMode: loadedArtifact ? 'artifact' : 'activity',
  };
}

export interface ExtractedCodeBlock {
  language: string;
  code: string;
  runnableLanguage?: 'javascript' | 'typescript' | 'python' | 'bash' | 'json';
}

export function normalizeClientSandboxLanguage(
  rawLang?: string
): 'javascript' | 'typescript' | 'python' | 'bash' | 'json' | undefined {
  const lower = (rawLang || '').trim().toLowerCase();
  if (!lower) return undefined;
  if (lower === 'js' || lower === 'javascript' || lower === 'node' || lower === 'mjs') {
    return 'javascript';
  }
  if (lower === 'ts' || lower === 'typescript') {
    return 'typescript';
  }
  if (lower === 'py' || lower === 'python') {
    return 'python';
  }
  if (lower === 'sh' || lower === 'bash' || lower === 'shell' || lower === 'zsh') {
    return 'bash';
  }
  if (lower === 'json') {
    return 'json';
  }
  return undefined;
}

export function extractPrimaryCodeBlock(markdown: string): ExtractedCodeBlock | null {
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  const blocks: Array<{ language: string; code: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(markdown)) !== null) {
    const code = match[2].trim();
    if (code) {
      blocks.push({
        language: (match[1] || 'text').trim().toLowerCase(),
        code,
      });
    }
  }
  if (blocks.length === 0) return null;

  const runnablePriority = new Set(['typescript', 'ts', 'javascript', 'js', 'python', 'py', 'bash', 'sh', 'json']);
  const preferred =
    blocks.find((b) => runnablePriority.has(b.language)) ?? blocks[0];
  const runnableLanguage = normalizeClientSandboxLanguage(preferred.language);
  return {
    language: preferred.language,
    code: preferred.code,
    runnableLanguage,
  };
}

export function extractPreviewableMarkup(markdown: string): { kind: 'html' | 'svg'; markup: string } | null {
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(markdown)) !== null) {
    const lang = (match[1] || '').trim().toLowerCase();
    const code = match[2].trim();
    if (!code) continue;
    if (lang === 'html' || lang === 'htm') {
      return { kind: 'html', markup: code };
    }
    if (lang === 'svg') {
      return {
        kind: 'svg',
        markup: `<!DOCTYPE html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#FAF9F6;">${code}</body></html>`,
      };
    }
  }
  return null;
}

export function buildUniqueCanvasLibraryFilename(
  title: string,
  existingFiles: Pick<LibraryFile, 'name'>[],
  extensionWithDot = '.md',
  tag = 'Canvas'
): string {
  const normalizedExt = extensionWithDot.startsWith('.')
    ? extensionWithDot
    : `.${extensionWithDot}`;
  const cleanedTitle = processWorkspaceTitle(title || 'Orbit Canvas Artifact', {
    maxLength: 48,
  });
  const sanitized = (cleanedTitle || 'Orbit Canvas Artifact')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[.\u2026]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = sanitized || 'Orbit Canvas Artifact';
  const existingNames = new Set(existingFiles.map((f) => f.name.trim().toLowerCase()));

  const primary = `${base} (${tag})${normalizedExt}`;
  if (!existingNames.has(primary.toLowerCase())) {
    return primary;
  }

  let suffix = 2;
  while (existingNames.has(`${base} (${tag} ${suffix})${normalizedExt}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base} (${tag} ${suffix})${normalizedExt}`;
}

export function buildMailtoHref(
  actionTitle: string,
  payloadPreview: string,
  messageContent?: string
): string {
  const sources = [messageContent, payloadPreview, actionTitle].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  const combined = sources.join('\n');
  const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

  // Prefer explicit To: across untruncated messageContent first, then payloadPreview / actionTitle
  let recipient = '';
  for (const source of sources) {
    const toHeaderMatch = source.match(
      /(?:^|\n|\s)(?:\*\*|__)?To:?(?:\*\*|__)?\s*([^\n\r]+?)(?=\s+(?:\*\*|__)?(?:Subject|Cc|Bcc):|$)/im
    );
    if (toHeaderMatch?.[1]) {
      const emailInHeader = toHeaderMatch[1].match(emailPattern)?.[0];
      if (emailInHeader) {
        recipient = emailInHeader;
        break;
      }
    }
  }
  if (!recipient) {
    recipient = combined.match(emailPattern)?.[0] ?? '';
  }

  // Prefer explicit Subject: from untruncated messageContent before truncated payloadPreview
  let subject = '';
  for (const source of [messageContent, payloadPreview]) {
    if (!source) continue;
    const subjMatch = source.match(
      /(?:^|\n|\s)(?:\*\*|__)?Subject:?(?:\*\*|__)?\s*([^\n\r]+)/im
    );
    if (subjMatch?.[1]) {
      subject = subjMatch[1].replace(/[*_`]+/g, '').trim();
      if (subject) break;
    }
  }
  if (!subject) {
    subject = actionTitle.replace(/\s+/g, ' ').trim();
  }

  const rawBody =
    messageContent && messageContent.trim().length > payloadPreview.trim().length
      ? messageContent
      : payloadPreview;

  const cleanedBody = rawBody
    .replace(/```[a-zA-Z0-9_-]*\r?\n?/g, '')
    .replace(/```/g, '')
    .replace(
      /^[ \t]*(?:[-*•]\s*)?(?:\*\*|__)?(?:To|Subject|Cc|Bcc):?(?:\*\*|__)?[ \t]*[^\n\r]*\r?\n?/gim,
      ''
    )
    .replace(/^[ \t]*(?:\*{3,}|-{3,}|_{3,})[ \t]*\r?\n?/gm, '')
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 1800);

  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(cleanedBody)}`;
}
