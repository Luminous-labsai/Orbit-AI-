import zlib from 'node:zlib';
import type {
  ActiveArtifactPayload,
  AgentMode,
  AttachedDocumentPayload,
  ConversationHistoryTurn,
} from '../types/orbit.ts';
import { INTEGRATION_CAPABILITY_META } from '../utils/composio.ts';
import { isCasualConversationPrompt } from '../utils/agentEngine.ts';

export interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiContentTurn {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Extracts entries from a ZIP buffer (supports stored method 0 and deflate method 8)
 * by scanning the End of Central Directory record.
 */
export function extractZipEntries(zipBuffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  if (zipBuffer.length < 22) return entries;

  // Locate EOCD signature 0x06054b50 near the end of buffer
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= searchStart; i--) {
    if (
      zipBuffer[i] === 0x50 &&
      zipBuffer[i + 1] === 0x4b &&
      zipBuffer[i + 2] === 0x05 &&
      zipBuffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const centralDirCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  let cursor = centralDirOffset;

  for (let idx = 0; idx < centralDirCount && cursor + 46 <= zipBuffer.length; idx++) {
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const name = zipBuffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    // Skip huge entries to keep server memory safe
    if (uncompressedSize > 5 * 1024 * 1024 || compressedSize > 5 * 1024 * 1024) {
      continue;
    }
    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    const slice = zipBuffer.subarray(dataStart, dataEnd);
    try {
      if (method === 0) {
        entries.set(name, Buffer.from(slice));
      } else if (method === 8) {
        entries.set(name, zlib.inflateRawSync(slice));
      }
    } catch {
      // Skip corrupted or unsupported zip entry
    }
  }

  return entries;
}

export function extractDocxTextFromBuffer(zipBuffer: Buffer): string {
  const entries = extractZipEntries(zipBuffer);
  const docXml = entries.get('word/document.xml')?.toString('utf8');
  if (!docXml) return '';

  const withBreaks = docXml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:tc>/g, '\t');

  const stripped = decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ''));
  return stripped
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 60_000);
}

export function extractXlsxTextFromBuffer(zipBuffer: Buffer): string {
  const entries = extractZipEntries(zipBuffer);
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';

  const sharedStrings: string[] = [];
  if (sharedStringsXml) {
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let siMatch: RegExpExecArray | null;
    while ((siMatch = siRegex.exec(sharedStringsXml)) !== null) {
      const inner = siMatch[1];
      const textParts: string[] = [];
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = tRegex.exec(inner)) !== null) {
        textParts.push(decodeXmlEntities(tMatch[1]));
      }
      sharedStrings.push(textParts.join(''));
    }
  }

  const sheetNames = Array.from(entries.keys())
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort();

  const sheetOutputs: string[] = [];
  for (const sheetName of sheetNames) {
    const xml = entries.get(sheetName)?.toString('utf8');
    if (!xml) continue;

    const rows: string[] = [];
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(xml)) !== null) {
      const cells: string[] = [];
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        const attrs = cellMatch[1];
        const inner = cellMatch[2];
        const typeMatch = attrs.match(/\bt="([^"]+)"/);
        const cellType = typeMatch?.[1] ?? '';

        if (cellType === 'inlineStr') {
          const inlineMatch = inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
          cells.push(inlineMatch ? decodeXmlEntities(inlineMatch[1]).trim() : '');
        } else {
          const valMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          const rawVal = valMatch ? valMatch[1].trim() : '';
          if (cellType === 's' && rawVal !== '') {
            const idx = Number(rawVal);
            cells.push((sharedStrings[idx] ?? rawVal).trim());
          } else {
            cells.push(decodeXmlEntities(rawVal));
          }
        }
      }
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells.join(' | '));
      }
    }

    if (rows.length > 0) {
      const label = sheetName.split('/').pop()?.replace('.xml', '') ?? sheetName;
      sheetOutputs.push(`## ${label}\n${rows.join('\n')}`);
    }
  }

  return sheetOutputs.join('\n\n').slice(0, 60_000);
}

export function extractDocumentTextFromBase64(
  filename: string,
  base64Data: string,
  mimeType?: string
): string {
  if (!base64Data || !base64Data.trim()) return '';
  try {
    const buffer = Buffer.from(base64Data, 'base64');
    const lower = filename.toLowerCase();
    if (lower.endsWith('.docx')) {
      return extractDocxTextFromBuffer(buffer);
    }
    if (lower.endsWith('.xlsx')) {
      return extractXlsxTextFromBuffer(buffer);
    }
    if (mimeType && mimeType.toLowerCase().startsWith('text/')) {
      return buffer.toString('utf8').slice(0, 60_000);
    }
    return '';
  } catch {
    return '';
  }
}

const GEMINI_INLINE_BINARY_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export function extractThoughtAndTextFromResponse(response: {
  text?: string;
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
}): { content: string; thoughtProcess?: string } {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const thoughtChunks: string[] = [];
  const answerChunks: string[] = [];

  for (const part of parts) {
    if (typeof part?.text !== 'string' || !part.text.trim()) continue;
    if (part.thought) {
      thoughtChunks.push(part.text.trim());
    } else {
      answerChunks.push(part.text);
    }
  }

  const content = (response.text?.trim() || answerChunks.join('').trim()).trim();
  const thoughtProcess = thoughtChunks.length > 0 ? thoughtChunks.join('\n\n') : undefined;
  return { content, thoughtProcess };
}

export function extractHttpUrlsFromPrompt(prompt: string): string[] {
  const matches = prompt.match(/https?:\/\/[^\s)>\]"']+/gi) ?? [];
  return Array.from(new Set(matches)).slice(0, 5);
}

export function buildGeminiRequestFromBody(params: {
  prompt: string;
  mode: AgentMode;
  history: ConversationHistoryTurn[];
  activeArtifact?: ActiveArtifactPayload;
  attachedDocuments: AttachedDocumentPayload[];
  attachedSources: string[];
  connectedApps: string[];
  webSearchEnabled: boolean;
  matchedWriteAppId: string | null;
  liveAppContext: string;
  specialistInstruction?: string;
  responseTone?: 'Concise' | 'Balanced' | 'Detailed';
  useTaskHistory?: boolean;
  recentTasksContext?: string;
  canvasRequested?: boolean;
  executionMode?: 'chat' | 'agent';
  personalizationInstruction?: string;
}): {
  systemInstruction: string;
  contents: GeminiContentTurn[];
  readableDocNames: string[];
  shouldAttachSearchTool: boolean;
  shouldAttachUrlContext: boolean;
} {
  const {
    prompt,
    mode,
    history,
    activeArtifact,
    attachedDocuments,
    attachedSources,
    connectedApps,
    webSearchEnabled,
    matchedWriteAppId,
    liveAppContext,
    specialistInstruction,
    responseTone = 'Balanced',
    useTaskHistory = true,
    recentTasksContext,
    canvasRequested = false,
    executionMode,
    personalizationInstruction,
  } = params;

  const hasRichArtifactOrWrite =
    attachedDocuments.length > 0 ||
    attachedSources.length > 0 ||
    Boolean(activeArtifact) ||
    Boolean(canvasRequested) ||
    Boolean(matchedWriteAppId) ||
    Boolean(liveAppContext.trim());

  const isCasualTurn =
    executionMode === 'chat'
      ? !hasRichArtifactOrWrite
      : executionMode === 'agent'
      ? false
      : isCasualConversationPrompt(prompt) && !hasRichArtifactOrWrite;

  const activeArtifactBlock = activeArtifact
    ? [
        `Active Canvas Artifact (title="${activeArtifact.title}", kind=${activeArtifact.kind}, v${activeArtifact.version}):`,
        activeArtifact.slides && activeArtifact.slides.length > 0
          ? activeArtifact.slides
              .map(
                (s) =>
                  `${s.kicker} — ${s.title}\n${s.bullets.map((b) => `- ${b}`).join('\n')}${
                    s.note ? `\nSpeaker note: ${s.note}` : ''
                  }`
              )
              .join('\n\n')
          : activeArtifact.content.slice(0, 12_000),
        'When the user asks to add to, edit, or revise this active artifact (e.g., adding Slide 5 to a 4-slide deck), build directly on the existing slides/content above and output the COMPLETE updated deliverable including both the existing sections/slides and the new or revised ones.',
      ].join('\n')
    : '';

  const allSourceNames = Array.from(
    new Set([...attachedSources, ...attachedDocuments.map((d) => d.name)])
  );

  const toneDirective =
    responseTone === 'Concise'
      ? 'Response style preference: Concise. Keep answers brief, scannable, and direct—prefer crisp sentences or short bullets without filler.'
      : responseTone === 'Detailed'
      ? 'Response style preference: Detailed. Provide thorough, comprehensive analysis with full supporting context, clear rationale, and complete breakdowns when the topic warrants depth.'
      : 'Response style preference: Balanced. Match your length and format naturally to the user prompt—warm and conversational for chat, structured when analyzing data or delivering work.';

  const conversationalBehaviorDirective = isCasualTurn
    ? 'This is casual conversation. Reply warmly, naturally, and briefly in plain conversational prose—do NOT use corporate memo headings, bulleted takeaways, or robotic status language.'
    : canvasRequested
    ? 'Canvas mode is active: produce a complete, self-contained deliverable (document, code, slide deck, or comparison table) cleanly formatted in Markdown so it renders directly in Canvas.'
    : 'Be naturally conversational, helpful, and easy to talk to. Activate deeper structure (headings, tables, code blocks, or step-by-step analysis) when the question actually calls for it—not on simple back-and-forth chat. Reply directly in chat and do NOT claim to have opened or created a Canvas artifact unless the user asked for Canvas.';

  const systemInstruction = [
    'You are Orbit, a warm, articulate, conversational AI partner with built-in agentic workspace capabilities.',
    `Active mode: ${mode}.`,
    toneDirective,
    conversationalBehaviorDirective,
    personalizationInstruction?.trim()
      ? `Workspace Personalization & User Context (apply naturally without announcing these rules):\n${personalizationInstruction.trim().slice(0, 5000)}`
      : '',
    specialistInstruction || '',
    allSourceNames.length > 0
      ? `Attached workspace context files: ${allSourceNames.join(', ')}. Inspect and quote exact facts, figures, or rules from any provided file contents or inline documents below.`
      : '',
    connectedApps.length > 0
      ? `Connected apps in workspace: ${connectedApps.join(', ')}.`
      : '',
    useTaskHistory && recentTasksContext
      ? `Recent workspace task history context (use when relevant to continuity):\n${recentTasksContext}`
      : !useTaskHistory
      ? 'Privacy setting active: Do not reference prior task history outside this current message.'
      : '',
    matchedWriteAppId
      ? `Orbit has a live Composio write action wired for ${INTEGRATION_CAPABILITY_META[matchedWriteAppId].label}. Produce the complete, polished document/content cleanly in Markdown with a clear # Title heading so Orbit can dispatch it to ${INTEGRATION_CAPABILITY_META[matchedWriteAppId].label} once the user clicks Approve & continue. Do not state that you cannot access ${INTEGRATION_CAPABILITY_META[matchedWriteAppId].label}.`
      : '',
    activeArtifactBlock,
    liveAppContext,
    !isCasualTurn
      ? 'Clarification option tag: If and ONLY IF the user request is a broad open-ended build/research prompt where essential direction (audience, scope, or format) is missing and asking first saves wasted work, ask 1 crisp question and append a single tag [ORBIT_CLARIFY]{"question":"...","multiSelect":false,"options":[{"label":"Option 1","description":"Short context"},{"label":"Option 2","description":"Short context"}]}[/ORBIT_CLARIFY] at the end. When requirements are clear, proceed directly without emitting that tag.'
      : '',
    'Follow all user-requested steps, numbering, and constraints in strict sequence. If the user explicitly instructs you not to write custom code (or specifies "without writing custom code"), obey strictly and omit code blocks/scripts.',
    'When external research or web tools (`web_search`, `fetch_webpage`, `lookup_cbn_exchange_rate`) are available and the request involves current laws, tax statutes, regulatory rates, or historical exchange rates, actively run `web_search` on the specific legal/regulatory rules (and `fetch_webpage` on relevant direct publisher articles if needed) plus `lookup_cbn_exchange_rate` for historical FX rates rather than relying on memory. Batch independent `lookup_cbn_exchange_rate` and `web_search` calls together in parallel (avoid repeating redundant searches) so research completes cleanly in 1–2 rounds.',
    'When performing financial, accounting, or tax reconciliations, maintain one consistent valuation basis across all sections (clearly separating accrual/invoice base from cash receipts and FX/bank charges), and actively use `calculate` and a single final `reconcile_ledger` call once all line items are classified so every itemized row sums exactly to the reported totals (`Net Taxable Profit = Adjusted Gross Revenue - Total Allowable Deductions`, with Eliminated Transfers and Disallowed Expenses excluded).',
    'Maintain natural continuity with the conversation history and never invent tool results or file contents that were not provided.',
  ]
    .filter(Boolean)
    .join('\n\n');

  // Build alternating user/model conversation history
  const contents: GeminiContentTurn[] = [];
  const pushTurn = (role: 'user' | 'model', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text: clean });
    } else {
      contents.push({ role, parts: [{ text: clean }] });
    }
  };

  for (const turn of history.slice(-16)) {
    if (!turn || typeof turn.content !== 'string') continue;
    if (turn.role === 'assistant') {
      pushTurn('model', turn.content.slice(0, 6000));
    } else if (turn.role === 'system-steer') {
      pushTurn('user', `[Mid-run steering instruction]: ${turn.content.slice(0, 2000)}`);
    } else {
      pushTurn('user', turn.content.slice(0, 6000));
    }
  }

  // Build current user turn parts including readable document contents & inline binaries
  const currentUserParts: GeminiPart[] = [];
  const readableDocNames: string[] = [];

  for (const doc of attachedDocuments.slice(0, 10)) {
    if (!doc || !doc.name) continue;
    let included = false;
    const textContent = doc.content?.trim();
    if (textContent) {
      included = true;
      currentUserParts.push({
        text: `[Workspace File: ${doc.name}]\n${textContent.slice(0, 40_000)}\n[End of ${doc.name}]`,
      });
    }

    if (doc.base64Data) {
      const mimeLower = (doc.mimeType ?? '').toLowerCase();
      if (GEMINI_INLINE_BINARY_MIMES.has(mimeLower)) {
        included = true;
        currentUserParts.push({
          text: `[Attached document binary: ${doc.name}]`,
        });
        currentUserParts.push({
          inlineData: {
            mimeType: doc.mimeType!,
            data: doc.base64Data,
          },
        });
      } else if (!textContent) {
        const extracted = extractDocumentTextFromBase64(
          doc.name,
          doc.base64Data,
          doc.mimeType
        );
        if (extracted.trim()) {
          included = true;
          currentUserParts.push({
            text: `[Workspace File: ${doc.name}]\n${extracted.slice(0, 40_000)}\n[End of ${doc.name}]`,
          });
        }
      }
    }

    if (included && !readableDocNames.includes(doc.name)) {
      readableDocNames.push(doc.name);
    }
  }

  currentUserParts.push({ text: prompt });

  const lastTurn = contents[contents.length - 1];
  if (lastTurn && lastTurn.role === 'user') {
    lastTurn.parts.push(...currentUserParts);
  } else {
    contents.push({ role: 'user', parts: currentUserParts });
  }

  const promptUrls = extractHttpUrlsFromPrompt(prompt);
  const shouldAttachUrlContext = webSearchEnabled && promptUrls.length > 0;
  const shouldAttachSearchTool =
    webSearchEnabled &&
    !isCasualTurn &&
    (mode === 'research' ||
      mode === 'swarm' ||
      /\b(search|web|latest|news|current|today|price|pricing|weather|research|look\s*up|find\s+online|verify|fact|compar\w*|benchmark|competitor|aws|gcp|azure|cloud|market|2025|2026|docs|documentation|who\s+won|score|stock|exchange\s*rate|fx\s*rate|cbn|central\s*bank|tax|statute|legislation|regulation|vat|wht|withholding|firs|lirs|historical|reconcil\w*|ledger|invoice|bank\s+statement)\b/i.test(
        prompt
      ));

  return {
    systemInstruction,
    contents,
    readableDocNames,
    shouldAttachSearchTool,
    shouldAttachUrlContext,
  };
}
