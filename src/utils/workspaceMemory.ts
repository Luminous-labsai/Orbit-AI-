import {
  ActiveArtifactPayload,
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  AttachedDocumentPayload,
  ChatMessage,
  ConversationHistoryTurn,
  LibraryFile,
  PrivacySettings,
  RecentTask,
  SlideItem,
} from '../types/orbit';
import {
  advanceTaskStep,
  formatFileTypeLabel,
  inferLibraryFileExtension,
} from './orbitState';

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

export function buildUpdatedLiveArtifact(params: {
  plannedArtifact: ArtifactItem;
  liveText: string;
  existingArtifact?: ArtifactItem | null;
  promptText: string;
}): ArtifactItem {
  const { plannedArtifact, liveText, existingArtifact, promptText } = params;
  const formattedContent = liveText.trimStart().startsWith('#')
    ? liveText
    : `# ${plannedArtifact.title}\n\n${liveText}`;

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

  if (
    parsedSlides &&
    parsedSlides.length > 0 &&
    (plannedArtifact.kind === 'slides' ||
      explicitlyWantsSlides ||
      hasExplicitSlideHeadings ||
      isSlideFollowUp)
  ) {
    return {
      ...plannedArtifact,
      kind: 'slides',
      title:
        existingArtifact?.kind === 'slides' && (/\badd\s+slide\b/i.test(lower) || isSlideFollowUp)
          ? existingArtifact.title
          : plannedArtifact.title,
      content: formattedContent,
      slides: parsedSlides,
      tableData: undefined,
    };
  }

  if (
    parsedTable &&
    !isCodeArtifact &&
    (plannedArtifact.kind === 'table' ||
      existingArtifact?.kind === 'table' ||
      /\b(compar\w*|pricing|matrix|table|benchmark|vs\.?)\b/i.test(lower) ||
      parsedTable.rows.length >= 2)
  ) {
    return {
      ...plannedArtifact,
      kind: 'table',
      content: formattedContent,
      tableData: parsedTable,
      slides: undefined,
    };
  }

  return {
    ...plannedArtifact,
    kind: isCodeArtifact ? 'code' : 'document',
    content: formattedContent,
    slides: undefined,
    tableData: undefined,
  };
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

  const title =
    existing?.title ||
    fallbackTask?.title ||
    (activeTask.title && activeTask.title !== 'Comparing project tools'
      ? activeTask.title
      : firstUserMsg?.content.slice(0, 36) || 'Orbit task');

  const prompt = existing?.prompt || fallbackTask?.prompt || firstUserMsg?.content || title;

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
    prompt,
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
            requiresReview:
              lastAssistant?.approval?.status === 'pending' &&
              privacySettings.confirmExternalActions,
          },
          3
        )
      : advanceTaskStep(
          {
            id: `active-restored-${task.id}`,
            title: task.title,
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
  existingFiles: Pick<LibraryFile, 'name'>[]
): string {
  const sanitized = (title || 'Orbit Canvas Artifact')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const base = sanitized || 'Orbit Canvas Artifact';
  const existingNames = new Set(existingFiles.map((f) => f.name.trim().toLowerCase()));

  const primary = `${base} (Canvas).md`;
  if (!existingNames.has(primary.toLowerCase())) {
    return primary;
  }

  let suffix = 2;
  while (existingNames.has(`${base} (Canvas ${suffix}).md`.toLowerCase())) {
    suffix += 1;
  }
  return `${base} (Canvas ${suffix}).md`;
}
