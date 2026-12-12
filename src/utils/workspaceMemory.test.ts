import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_LIBRARY_FILES,
  INITIAL_PRIVACY_SETTINGS,
  INITIAL_RECENT_TASKS,
} from '../data/orbitSeed';
import { ArtifactItem, ChatMessage, LibraryFile, RecentTask } from '../types/orbit';
import {
  buildActiveArtifactContext,
  buildConversationHistoryPayload,
  buildRecentTaskHistoryContext,
  buildUniqueUploadedFilename,
  buildUpdatedLiveArtifact,
  createArtifactFromMessage,
  deriveWorkspaceTabTitle,
  extractPreviewableMarkup,
  extractPrimaryCodeBlock,
  extractPromptSubjectKeywords,
  formatFileSizeLabel,
  isTruncatedPromptPattern,
  parseSlidesFromMarkdown,
  parseTableFromMarkdown,
  processWorkspaceTitle,
  recordArtifactVersionSnapshot,
  resolveAttachedDocuments,
  restoreArtifactVersionSnapshot,
  restoreSessionFromRecentTask,
  sanitizeAutomationSummaryExcerpt,
  serializeSlidesToMarkdown,
  upsertRecentTaskFromSession,
} from './workspaceMemory';
import {
  buildGeminiRequestFromBody,
  extractDocxTextFromBuffer,
  extractHttpUrlsFromPrompt,
  extractThoughtAndTextFromResponse,
  extractXlsxTextFromBuffer,
} from '../server/documentParser';
import { planAgentTurn } from './agentEngine';

function buildStoredZip(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 8); // stored (method 0)
    localHeader.writeUInt32LE(file.data.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);

    localParts.push(localHeader, nameBuf, file.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 10); // method 0
    centralHeader.writeUInt32LE(file.data.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + file.data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

test('buildConversationHistoryPayload keeps valid multi-turn messages and excludes errors/streaming', () => {
  const msgs: ChatMessage[] = [
    { id: '1', role: 'user', content: 'Create a 4-slide pitch deck', timestamp: 'Just now' },
    { id: '2', role: 'assistant', content: 'Here are Slides 1–4...', timestamp: 'Just now' },
    { id: '3', role: 'system-steer', content: 'Focus on enterprise ARR', timestamp: 'Just now' },
    { id: '4', role: 'assistant', content: 'Orbit could not reach Gemini: timeout', timestamp: 'Just now' },
    { id: '5', role: 'assistant', content: 'Partial...', timestamp: 'Just now', isStreaming: true },
  ];

  const payload = buildConversationHistoryPayload(msgs);
  assert.equal(payload.length, 3);
  assert.deepEqual(payload.map((t) => t.role), ['user', 'assistant', 'system-steer']);
});

test('parseSlidesFromMarkdown and buildUpdatedLiveArtifact extract Gemini slides without mock fallback', () => {
  const deckMd = [
    '### Pitch Deck: CarbonTrack AI',
    '',
    '### Slide 1: Problem',
    '- Scope 3 emissions reporting is manual and error-prone',
    '- Mid-market suppliers lack audit-ready baselines',
    'Speaker note: Open with EU CSRD deadline urgency.',
    '',
    '### Slide 2: Solution',
    '- Automated ERP ingestion and emissions ledger',
    '- Real-time supplier portal',
    '',
    '### Slide 3: Market',
    '- $14B carbon accounting TAM',
    '',
    '### Slide 4: Traction',
    '- 42 enterprise customers, $2.1M ARR',
  ].join('\n');

  const slides = parseSlidesFromMarkdown(deckMd);
  assert.ok(slides);
  assert.equal(slides.length, 4);
  assert.equal(slides[0].title, 'Problem');
  assert.equal(slides[0].bullets.length, 2);
  assert.equal(slides[0].note, 'Open with EU CSRD deadline urgency.');

  const planned = planAgentTurn({
    prompt: 'Create a 4-slide pitch deck for CarbonTrack AI',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  }).artifact!;

  const updated = buildUpdatedLiveArtifact({
    plannedArtifact: planned,
    liveText: deckMd,
    promptText: 'Create a 4-slide pitch deck for CarbonTrack AI',
  });
  assert.equal(updated.kind, 'slides');
  assert.equal(updated.slides?.length, 4);

  const followUpMd = `${deckMd}\n\n## Slide 5: Unit Economics & Pricing\n- $1,500/mo base platform + usage tier\n- 82% gross margin, 4.2x LTV/CAC`;
  const updatedFollowUp = buildUpdatedLiveArtifact({
    plannedArtifact: planned,
    liveText: followUpMd,
    existingArtifact: updated,
    promptText: 'Now add Slide 5 about our unit economics and pricing',
  });
  assert.equal(updatedFollowUp.kind, 'slides');
  assert.equal(updatedFollowUp.slides?.length, 5);
  assert.equal(updatedFollowUp.slides?.[4].title, 'Unit Economics & Pricing');
});

test('parseTableFromMarkdown extracts real markdown table rows', () => {
  const table = parseTableFromMarkdown(
    '| Plan | Price |\n| --- | --- |\n| Team | $24 |\n| Enterprise | Custom |'
  );
  assert.ok(table);
  assert.deepEqual(table.headers, ['Plan', 'Price']);
  assert.equal(table.rows.length, 2);
});

test('upsertRecentTaskFromSession prevents duplicate entries on follow-up turns and restoreSessionFromRecentTask preserves live output', () => {
  const planned = planAgentTurn({
    prompt: 'Research carbon pricing benchmarks',
    mode: 'research',
    attachedSources: ['Market research.xlsx'],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  });

  const liveArtifact: ArtifactItem = {
    ...planned.artifact!,
    title: 'Carbon Pricing Benchmarks',
    content: '# Carbon Pricing Benchmarks\n\nLive Gemini findings here.',
  };

  const turn1Messages: ChatMessage[] = [
    { id: 'u1', role: 'user', content: 'Research carbon pricing benchmarks', timestamp: 'Just now' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Live Gemini findings here.',
      timestamp: 'Just now',
      mode: 'research',
      artifactId: liveArtifact.id,
      citations: ['Market research.xlsx'],
    },
  ];

  const firstSave = upsertRecentTaskFromSession(INITIAL_RECENT_TASKS, {
    activeRecentTaskId: null,
    messages: turn1Messages,
    artifactsById: { [liveArtifact.id]: liveArtifact },
    activeArtifact: liveArtifact,
    activeTask: planned.activeTask,
    mode: 'research',
    status: 'Completed',
    fallbackTask: planned.recentTask,
  });

  assert.equal(firstSave.recentTasks.length, INITIAL_RECENT_TASKS.length + 1);

  const turn2Messages: ChatMessage[] = [
    ...turn1Messages,
    { id: 'u2', role: 'user', content: 'Now add Slide 5 about unit economics', timestamp: 'Just now' },
    {
      id: 'a2',
      role: 'assistant',
      content: 'Added Slide 5 covering unit economics.',
      timestamp: 'Just now',
      mode: 'research',
      artifactId: liveArtifact.id,
    },
  ];

  const secondSave = upsertRecentTaskFromSession(firstSave.recentTasks, {
    activeRecentTaskId: firstSave.activeRecentTaskId,
    messages: turn2Messages,
    artifactsById: { [liveArtifact.id]: liveArtifact },
    activeArtifact: liveArtifact,
    activeTask: planned.activeTask,
    mode: 'research',
    status: 'Completed',
  });

  // Strictly NO duplicate Recent entry on follow-up
  assert.equal(secondSave.recentTasks.length, firstSave.recentTasks.length);
  const savedTask = secondSave.recentTasks[0];
  assert.equal(savedTask.messages?.length, 4);
  assert.equal(savedTask.mode, 'research');

  const restored = restoreSessionFromRecentTask(savedTask, INITIAL_PRIVACY_SETTINGS);
  assert.equal(restored.messages.length, 4);
  assert.equal(restored.messages[1].content, 'Live Gemini findings here.');
  assert.equal(restored.agentMode, 'research');
  assert.equal(restored.activeArtifact?.content, '# Carbon Pricing Benchmarks\n\nLive Gemini findings here.');
});

test('restoreSessionFromRecentTask preserves seeded task highlights without fabricating Canvas artifacts', () => {
  const seeded: RecentTask = INITIAL_RECENT_TASKS[0];
  const restored = restoreSessionFromRecentTask(seeded, INITIAL_PRIVACY_SETTINGS);
  assert.equal(restored.messages.length, 2);
  assert.ok(restored.messages[1].content.includes('6-week Q2 launch roadmap'));
  assert.ok(!restored.messages[1].content.includes('I completed an analysis for'));
  assert.equal(restored.activeArtifact, seeded.artifact ?? null);
  assert.equal(restored.rightPaneMode, seeded.artifact ? 'artifact' : 'activity');
});

test('resolveAttachedDocuments reads seeded library files from @ attachments and direct prompt mentions', () => {
  const res = resolveAttachedDocuments({
    attachedSources: ['Brand guidelines.pdf'],
    promptText: 'Quote the typography rules from Brand guidelines.pdf and check Market research.xlsx',
    libraryFiles: INITIAL_LIBRARY_FILES,
  });

  assert.deepEqual(res.resolvedSources, ['Brand guidelines.pdf', 'Market research.xlsx']);
  assert.equal(res.attachedDocuments.length, 2);
  assert.ok(res.attachedDocuments[0].content?.includes('Plus Jakarta Sans'));
  assert.ok(res.attachedDocuments[1].content?.includes('$24 / seat / mo'));
});

test('extractDocxTextFromBuffer and extractXlsxTextFromBuffer parse ZIP Office XML archives accurately', () => {
  const docxZip = buildStoredZip([
    {
      name: 'word/document.xml',
      data: Buffer.from(
        '<w:document><w:body><w:p><w:r><w:t>Q2 Revenue Target: $4.2M</w:t></w:r></w:p><w:p><w:r><w:t>Owner: Jordan Diaz</w:t></w:r></w:p></w:body></w:document>',
        'utf8'
      ),
    },
  ]);
  const docxText = extractDocxTextFromBuffer(docxZip);
  assert.ok(docxText.includes('Q2 Revenue Target: $4.2M'));
  assert.ok(docxText.includes('Owner: Jordan Diaz'));

  const xlsxZip = buildStoredZip([
    {
      name: 'xl/sharedStrings.xml',
      data: Buffer.from(
        '<sst><si><t>Metric</t></si><si><t>ARR</t></si></sst>',
        'utf8'
      ),
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: Buffer.from(
        '<worksheet><sheetData><row><c t="s"><v>0</v></c><c><v>2025</v></c></row><row><c t="s"><v>1</v></c><c><v>2400000</v></c></row></sheetData></worksheet>',
        'utf8'
      ),
    },
  ]);
  const xlsxText = extractXlsxTextFromBuffer(xlsxZip);
  assert.ok(xlsxText.includes('Metric | 2025'));
  assert.ok(xlsxText.includes('ARR | 2400000'));
});

test('buildGeminiRequestFromBody builds alternating multi-turn contents, active artifact context, and attached documents', () => {
  const req = buildGeminiRequestFromBody({
    prompt: 'Now add Slide 5 about our unit economics and pricing',
    mode: 'agent',
    history: [
      { role: 'user', content: 'Create a 4-slide pitch deck for CarbonTrack AI' },
      { role: 'assistant', content: '## Slide 1: Problem\n- Manual Scope 3 reporting' },
    ],
    activeArtifact: buildActiveArtifactContext({
      id: 'art-1',
      title: 'CarbonTrack AI Pitch Deck',
      kind: 'slides',
      version: 1,
      updatedAt: 'Just now',
      content: '## Slide 1: Problem',
      slides: [
        { id: 's1', kicker: '01 · Slide 1', title: 'Problem', bullets: ['Manual Scope 3'] },
      ],
    }),
    attachedDocuments: [
      { name: 'Brand guidelines.pdf', mimeType: 'application/pdf', content: 'Font: Plus Jakarta Sans' },
      { name: 'scan.pdf', mimeType: 'application/pdf', base64Data: 'JVBERi0xLjQ=' },
    ],
    attachedSources: ['Brand guidelines.pdf', 'scan.pdf'],
    connectedApps: ['Slack'],
    webSearchEnabled: true,
    matchedWriteAppId: null,
    liveAppContext: '',
  });

  assert.ok(req.systemInstruction.includes('CarbonTrack AI Pitch Deck'));
  assert.ok(req.systemInstruction.includes('01 · Slide 1 — Problem'));
  assert.deepEqual(req.readableDocNames, ['Brand guidelines.pdf', 'scan.pdf']);
  assert.equal(req.contents.length, 3);
  assert.deepEqual(req.contents.map((c) => c.role), ['user', 'model', 'user']);
  const finalUserParts = req.contents[2].parts;
  assert.ok(finalUserParts.some((p) => p.text?.includes('Plus Jakarta Sans')));
  assert.ok(finalUserParts.some((p) => p.inlineData?.mimeType === 'application/pdf'));
});

test('resolveAttachedDocuments preserves PDF base64Data without masking by placeholder summary on first and follow-up turns', () => {
  const uploadedPdf: LibraryFile = {
    id: 'file-pdf-1',
    name: 'orbit_brief.pdf',
    typeLabel: 'PDF document',
    extension: 'PDF',
    addedDate: 'Nov 28',
    location: 'Uploaded',
    sizeLabel: '12 KB',
    summary: 'Uploaded orbit_brief.pdf (12 KB) ready for Orbit inspection.',
    mimeType: 'application/pdf',
    base64Data: 'JVBERi0xLjQK',
  };

  const turn1 = resolveAttachedDocuments({
    attachedSources: ['orbit_brief.pdf'],
    promptText: 'Summarize this PDF',
    libraryFiles: [uploadedPdf],
  });
  assert.equal(turn1.attachedDocuments.length, 1);
  assert.equal(turn1.attachedDocuments[0].base64Data, 'JVBERi0xLjQK');
  assert.equal(turn1.attachedDocuments[0].content, undefined);

  const turn2 = resolveAttachedDocuments({
    attachedSources: [],
    promptText: 'Quote paragraph 2 from it',
    libraryFiles: [uploadedPdf],
    conversationSources: ['orbit_brief.pdf'],
  });
  assert.equal(turn2.attachedDocuments.length, 1);
  assert.equal(turn2.attachedDocuments[0].base64Data, 'JVBERi0xLjQK');

  const geminiReq = buildGeminiRequestFromBody({
    prompt: 'Quote from the attached PDF',
    mode: 'agent',
    history: [],
    attachedDocuments: turn1.attachedDocuments,
    attachedSources: turn1.resolvedSources,
    connectedApps: [],
    webSearchEnabled: false,
    matchedWriteAppId: null,
    liveAppContext: '',
    specialistInstruction: 'Analyze strictly as Technical Reviewer.',
  });
  assert.ok(geminiReq.systemInstruction.includes('Analyze strictly as Technical Reviewer.'));
  assert.deepEqual(geminiReq.readableDocNames, ['orbit_brief.pdf']);
  assert.ok(
    geminiReq.contents[0].parts.some(
      (p) => p.inlineData?.mimeType === 'application/pdf' && p.inlineData.data === 'JVBERi0xLjQK'
    )
  );
});

test('extractThoughtAndTextFromResponse separates thought parts from final response text', () => {
  const parsed = extractThoughtAndTextFromResponse({
    candidates: [
      {
        content: {
          parts: [
            { text: 'Step 1: Verify ARR vs MRR definition.', thought: true },
            { text: 'Step 2: Keep concise 3 bullets.', thought: true },
            { text: '- ARR is Annual Recurring Revenue.\n- MRR is Monthly Recurring Revenue.' },
          ],
        },
      },
    ],
  });
  assert.ok(parsed.thoughtProcess?.includes('Step 1: Verify ARR vs MRR definition.'));
  assert.ok(parsed.thoughtProcess?.includes('Step 2: Keep concise 3 bullets.'));
  assert.ok(parsed.content.includes('ARR is Annual Recurring Revenue.'));
  assert.ok(!parsed.content.includes('Step 1:'));
});

test('parseSlidesFromMarkdown parses bolded and standalone Slide headings cleanly', () => {
  const md = [
    '# CarbonTrack AI Deck',
    '',
    '### **Slide 1: CarbonTrack AI**',
    '- Automated **Scope 3** carbon accounting',
    '',
    '**Slide 2: Market Opportunity**',
    '- $14B TAM under CSRD mandates',
    '',
    'Slide 3: Traction',
    '- $2.1M ARR across 42 enterprises',
  ].join('\n');

  const slides = parseSlidesFromMarkdown(md);
  assert.ok(slides);
  assert.equal(slides.length, 3);
  assert.equal(slides[0].title, 'CarbonTrack AI');
  assert.equal(slides[1].title, 'Market Opportunity');
  assert.equal(slides[2].title, 'Traction');
});

test('buildUpdatedLiveArtifact detects live markdown tables even when planned kind is document', () => {
  const docPlanned: ArtifactItem = {
    id: 'art-doc',
    title: 'Cloud Pricing',
    kind: 'document',
    version: 1,
    updatedAt: 'Generating...',
    content: '',
  };

  const liveTableMd = [
    '## AWS vs. GCP Pricing',
    '',
    '| Provider | **Instance** | Hourly Rate |',
    '| --- | --- | --- |',
    '| **AWS** | m6i.large | $0.096 |',
    '| **GCP** | n2-standard-2 | $0.097 |',
    '',
    '---',
    '*Note: On-demand us-east1 / us-east-1 rates.*',
  ].join('\n');

  const updated = buildUpdatedLiveArtifact({
    plannedArtifact: docPlanned,
    liveText: liveTableMd,
    promptText: 'AWS vs GCP compute cost',
  });
  assert.equal(updated.kind, 'table');
  assert.equal(updated.tableData?.headers.length, 3);
  assert.equal(updated.tableData?.rows.length, 2);
  assert.ok(updated.content.includes('*Note: On-demand'));
});

test('buildRecentTaskHistoryContext formats non-excluded completed tasks concisely', () => {
  const ctx = buildRecentTaskHistoryContext(INITIAL_RECENT_TASKS, INITIAL_RECENT_TASKS[0].id, 2);
  assert.ok(ctx);
  assert.ok(!ctx.includes(INITIAL_RECENT_TASKS[0].title));
  assert.ok(ctx.includes(INITIAL_RECENT_TASKS[1].title));
  assert.equal(buildRecentTaskHistoryContext([], null, 2), undefined);
});

test('buildGeminiRequestFromBody respects responseTone and useTaskHistory settings', () => {
  const conciseWithoutHistory = buildGeminiRequestFromBody({
    prompt: 'Summarize our enterprise positioning',
    mode: 'agent',
    history: [
      { role: 'user', content: 'Previous question' },
      { role: 'assistant', content: 'Previous answer' },
    ],
    attachedDocuments: [],
    attachedSources: [],
    connectedApps: [],
    webSearchEnabled: false,
    matchedWriteAppId: null,
    liveAppContext: '',
    responseTone: 'Concise',
    useTaskHistory: false,
    recentTasksContext: '- Old Task (Done): Old summary',
  });

  assert.ok(conciseWithoutHistory.systemInstruction.includes('Response style preference: Concise'));
  assert.ok(conciseWithoutHistory.systemInstruction.includes('Do not reference prior task history'));
  assert.ok(!conciseWithoutHistory.systemInstruction.includes('Old Task'));
  assert.equal(conciseWithoutHistory.contents.length, 3);

  const detailedWithHistory = buildGeminiRequestFromBody({
    prompt: 'Summarize our enterprise positioning',
    mode: 'agent',
    history: [
      { role: 'user', content: 'Previous question' },
      { role: 'assistant', content: 'Previous answer' },
    ],
    attachedDocuments: [],
    attachedSources: [],
    connectedApps: [],
    webSearchEnabled: false,
    matchedWriteAppId: null,
    liveAppContext: '',
    responseTone: 'Detailed',
    useTaskHistory: true,
    recentTasksContext: '- Old Task (Done): Old summary',
  });

  assert.ok(detailedWithHistory.systemInstruction.includes('Response style preference: Detailed'));
  assert.ok(detailedWithHistory.systemInstruction.includes('Old Task'));
  assert.equal(detailedWithHistory.contents.length, 3);
});

test('parseSlidesFromMarkdown never misclassifies TypeScript tutorials with ## headings as slides and drops unnumbered deck preambles', () => {
  const codeTutorial = [
    '## Overview',
    'A debounce utility delays invocation until inactivity.',
    '```typescript',
    '## comment inside code fence',
    'export function debounce<T extends (...args: unknown[]) => void>(fn: T) {}',
    '```',
    '## Usage Notes',
    '- Uses `Parameters<T>` cleanly.',
  ].join('\n');

  assert.equal(parseSlidesFromMarkdown(codeTutorial), undefined);

  const deckWithPreamble = [
    '## Executive Overview',
    'Here is your deck.',
    '',
    '### Slide 1: Vision',
    '- Unified enterprise automation',
    '### Slide 2: Market',
    '- $14B workflow market',
    '### Slide 3: Product',
    '- Multi-agent Canvas',
    '### Slide 4: Ask',
    '- $5M Seed extension',
  ].join('\n');

  const slides = parseSlidesFromMarkdown(deckWithPreamble);
  assert.ok(slides);
  assert.equal(slides.length, 4);
  assert.equal(slides[0].kicker, '01 · Slide 1');
  assert.equal(slides[0].title, 'Vision');
});

test('buildUpdatedLiveArtifact keeps code follow-ups (like JSDoc) as code kind', () => {
  const existingCode: ArtifactItem = {
    id: 'art-code-1',
    title: 'TypeScript debounce utility',
    kind: 'code',
    version: 1,
    updatedAt: 'Just now',
    content: '```ts\nexport function debounce() {}\n```',
  };

  const followUpText = [
    '## JSDoc Enhanced Implementation',
    '',
    '```typescript',
    '/** Debounce wrapper */',
    'export function debounce<T extends (...args: unknown[]) => void>(fn: T) {}',
    '```',
    '',
    '## Explanation',
    '- Preserves parameter types.',
  ].join('\n');

  const revised = buildUpdatedLiveArtifact({
    plannedArtifact: { ...existingCode, version: 2 },
    liveText: followUpText,
    existingArtifact: existingCode,
    promptText: 'Add concise JSDoc comments',
  });
  assert.equal(revised.kind, 'code');
  assert.equal(revised.slides, undefined);
});

test('extractPrimaryCodeBlock and extractPreviewableMarkup detect runnable scripts and preview HTML', () => {
  const tsBlock = extractPrimaryCodeBlock('```ts\nconsole.log(123);\n```');
  assert.ok(tsBlock);
  assert.equal(tsBlock.runnableLanguage, 'typescript');

  const htmlBlock = extractPreviewableMarkup('```html\n<div>Hello Orbit</div>\n```');
  assert.ok(htmlBlock);
  assert.equal(htmlBlock.kind, 'html');
  assert.ok(htmlBlock.markup.includes('Hello Orbit'));
});

test('buildGeminiRequestFromBody enables Google Search in swarm mode and URL context when HTTP URLs appear', () => {
  const urls = extractHttpUrlsFromPrompt('Inspect https://example.com/pricing and compare');
  assert.deepEqual(urls, ['https://example.com/pricing']);

  const req = buildGeminiRequestFromBody({
    prompt: 'Compare AWS vs GCP cloud pricing against https://example.com/pricing',
    mode: 'swarm',
    history: [],
    attachedDocuments: [],
    attachedSources: [],
    connectedApps: [],
    webSearchEnabled: true,
    matchedWriteAppId: null,
    liveAppContext: '',
  });
  assert.equal(req.shouldAttachSearchTool, true);
  assert.equal(req.shouldAttachUrlContext, true);
});

test('buildGeminiRequestFromBody adapts system prompt for casual conversation vs Canvas mode', () => {
  const casual = buildGeminiRequestFromBody({
    prompt: "Hey Orbit, how's it going?",
    mode: 'agent',
    history: [],
    attachedDocuments: [],
    attachedSources: [],
    connectedApps: [],
    webSearchEnabled: true,
    matchedWriteAppId: null,
    liveAppContext: '',
    canvasRequested: false,
  });
  assert.ok(casual.systemInstruction.includes('casual conversation'));
  assert.equal(casual.shouldAttachSearchTool, false);

  const canvasTurn = buildGeminiRequestFromBody({
    prompt: 'Draft a Q3 launch checklist',
    mode: 'agent',
    history: [],
    attachedDocuments: [],
    attachedSources: [],
    connectedApps: [],
    webSearchEnabled: true,
    matchedWriteAppId: null,
    liveAppContext: '',
    canvasRequested: true,
  });
  assert.ok(canvasTurn.systemInstruction.includes('Canvas mode is active'));
});

test('buildUpdatedLiveArtifact keeps multi-heading documents and checklists as document instead of slides', () => {
  const docPlanned: ArtifactItem = {
    id: 'art-checklist',
    title: 'Draft a 3-point Q3 launch checklist',
    kind: 'document',
    version: 1,
    updatedAt: 'Generating...',
    content: '',
  };

  const checklistMd = [
    '### 1. Product & Design Readiness',
    '- UI sign-off',
    '### 2. QA & Connectors',
    '- Verify integrations',
    '### 3. Analytics & Telemetry',
    '- Confirm error dashboards',
  ].join('\n');

  const updated = buildUpdatedLiveArtifact({
    plannedArtifact: docPlanned,
    liveText: checklistMd,
    promptText: 'Draft a 3-point Q3 launch checklist',
  });
  assert.equal(updated.kind, 'document');
  assert.equal(updated.slides, undefined);
});

test('buildUniqueCanvasLibraryFilename appends (Canvas).md and deduplicates collisions safely', async () => {
  const { buildUniqueCanvasLibraryFilename } = await import('./workspaceMemory');
  const existing = [
    { name: 'Q2 marketing plan.docx' },
    { name: 'Q2 marketing plan (Canvas).md' },
  ];
  assert.equal(
    buildUniqueCanvasLibraryFilename('Q2 marketing plan', existing),
    'Q2 marketing plan (Canvas 2).md'
  );
  assert.equal(
    buildUniqueCanvasLibraryFilename('Q3 Strategy Deck', existing),
    'Q3 Strategy Deck (Canvas).md'
  );
});

test('parseSlidesFromMarkdown preserves ### subsections inside slides and serializeSlidesToMarkdown round-trips cleanly', () => {
  const deckMd = [
    '# Launch Deck',
    '### Slide 1: Overview',
    '### Core Pillars',
    '- Automated workflows',
    '### Slide 2: Execution',
    '- Launch in 14 days',
  ].join('\n');

  const slides = parseSlidesFromMarkdown(deckMd);
  assert.ok(slides);
  assert.equal(slides.length, 2);
  assert.ok(slides[0].bullets.some((b) => b.includes('Core Pillars')));
  assert.ok(slides[0].bullets.some((b) => b.includes('Automated workflows')));

  const serialized = serializeSlidesToMarkdown('Launch Deck', slides);
  const reparsed = parseSlidesFromMarkdown(serialized);
  assert.equal(reparsed?.length, 2);
  assert.equal(reparsed?.[1].title, 'Execution');
});

test('extractPrimaryCodeBlock does not mark unlabeled fences as runnable JavaScript', () => {
  const block = extractPrimaryCodeBlock('```\nJust a plain text callout\n```');
  assert.ok(block);
  assert.equal(block.language, 'text');
  assert.equal(block.runnableLanguage, undefined);
});

test('formatFileSizeLabel reports 0 KB for empty files and buildUniqueUploadedFilename deduplicates collisions', () => {
  assert.equal(formatFileSizeLabel(0), '0 KB');
  assert.equal(formatFileSizeLabel(1500), '1 KB');
  assert.equal(
    buildUniqueUploadedFilename('report.pdf', ['Report.pdf', 'report (2).pdf']),
    'report (3).pdf'
  );
});

test('buildUniqueCanvasLibraryFilename strips trailing ellipses and buildMailtoHref extracts To and Subject', async () => {
  const { buildMailtoHref, buildUniqueCanvasLibraryFilename } = await import('./workspaceMemory');

  assert.equal(
    buildUniqueCanvasLibraryFilename('Responsive pricing widget...', []),
    'Responsive pricing widget (Canvas).md'
  );
  assert.equal(
    buildUniqueCanvasLibraryFilename('Executive brief…', []),
    'Executive brief (Canvas).md'
  );

  const href = buildMailtoHref(
    'Send email via Gmail',
    'Email draft prepared... Subject: Q2 Launch Risk Summary & Mitigation Highlight',
    '# Draft\n**To:** leadership@acme.io **Subject:** Q2 Launch Risk Summary & Mitigation Highlights\n\nHi team,\nHere are the top 4 **Q2 launch risks**.'
  );
  assert.ok(href.startsWith('mailto:leadership@acme.io?'));
  const parsed = new URL(href);
  assert.equal(parsed.pathname, 'leadership@acme.io');
  assert.equal(parsed.searchParams.get('subject'), 'Q2 Launch Risk Summary & Mitigation Highlights');
  assert.ok(parsed.searchParams.get('body')?.includes('Here are the top 4 Q2 launch risks.'));
  assert.ok(!parsed.searchParams.get('body')?.includes('**To:**'));
  assert.ok(!parsed.searchParams.get('body')?.includes('**Q2'));
});

test('isTruncatedPromptPattern and processWorkspaceTitle clean up truncated AI prompt titles', () => {
  assert.equal(isTruncatedPromptPattern('Output an html code block contain...'), true);
  assert.equal(isTruncatedPromptPattern('Analyze Q2 marketing plan.docx and Market'), true);
  assert.equal(isTruncatedPromptPattern('Competitive pricing strategy'), false);

  assert.equal(
    extractPromptSubjectKeywords(
      'Output an html code block containing a clean responsive pricing widget'
    ),
    'Clean responsive pricing widget'
  );

  assert.equal(
    extractPromptSubjectKeywords(
      'Analyze Q2 marketing plan.docx and @Market research.xlsx and produce a competitive pricing strategy'
    ),
    'Competitive pricing strategy'
  );

  assert.equal(
    processWorkspaceTitle('Output an html code block contain...', {
      fallbackPrompt: 'Output an html code block containing a responsive SaaS pricing matrix widget',
    }),
    'Responsive SaaS pricing matrix widget'
  );

  assert.equal(processWorkspaceTitle('Output an html code block contain...'), 'HTML widget');

  assert.equal(
    deriveWorkspaceTabTitle(
      'Analyze Q2 marketing plan.docx and Market',
      'Analyze Q2 marketing plan.docx and @Market research.xlsx and produce a competitive pricing strategy'
    ),
    'Competitive pricing strategy'
  );
});

test('sanitizeAutomationSummaryExcerpt strips raw HTML boilerplate echoes cleanly', () => {
  const cleaned = sanitizeAutomationSummaryExcerpt(
    'summarize it: # Output an html code block containing a responsive pricing card'
  );
  assert.ok(!cleaned.includes('# Output'));
  assert.ok(cleaned.includes('Summarized workspace artifact:'));
  assert.ok(cleaned.includes('Responsive pricing card'));
});

test('recordArtifactVersionSnapshot, restoreArtifactVersionSnapshot, and createArtifactFromMessage manage versions cleanly', () => {
  const v1: ArtifactItem = {
    id: 'art-ver-1',
    title: 'Pricing Matrix',
    kind: 'document',
    version: 1,
    updatedAt: 'Just now',
    content: '# Pricing Matrix\n\nInitial draft',
  };
  const nextDraft: ArtifactItem = {
    ...v1,
    version: 2,
    content: '# Pricing Matrix\n\nRevised draft with tiers',
  };

  const v2 = recordArtifactVersionSnapshot(v1, nextDraft);
  assert.equal(v2.versions?.length, 2);
  assert.equal(v2.versions?.[0].version, 1);
  assert.equal(v2.versions?.[1].version, 2);

  const restored = restoreArtifactVersionSnapshot(v2, 1);
  assert.equal(restored.version, 1);
  assert.equal(restored.content, '# Pricing Matrix\n\nInitial draft');
  assert.equal(restored.versions?.length, 2);

  const promoted = createArtifactFromMessage({
    id: 'msg-promote-1',
    role: 'assistant',
    timestamp: 'Just now',
    content: '```html\n<section class="card"><h2>Team Plan</h2></section>\n```',
  });
  assert.equal(promoted.kind, 'code');
  assert.equal(promoted.versions?.length, 1);

  const promotedReport = createArtifactFromMessage(
    {
      id: 'msg-promote-2',
      role: 'assistant',
      timestamp: 'Just now',
      content: [
        '## 1. Executive Summary',
        '- Orbit anchors pricing at $24/seat/mo.',
        '## 2. Benchmark Table',
        '| Platform | Price |\n| --- | --- |\n| Orbit | $24 |\n| Manus | $39 |',
        '## 3. Go-To-Market',
        '- Launch partner co-marketing.',
      ].join('\n'),
    },
    'Competitive pricing strategy'
  );
  assert.equal(promotedReport.kind, 'table');
  assert.equal(promotedReport.slides, undefined);

  const promotedDocOnly = createArtifactFromMessage(
    {
      id: 'msg-promote-2b',
      role: 'assistant',
      timestamp: 'Just now',
      content: [
        '## 1. Executive Summary',
        '- Orbit anchors pricing at $24/seat/mo.',
        '## 2. Strategic Positioning',
        '- Built-in approval gates prevent accidental sends.',
        '## 3. Rollout Plan',
        '- Weeks 1-2 security positioning.',
      ].join('\n'),
    },
    'Competitive pricing memo'
  );
  assert.equal(promotedDocOnly.kind, 'document');
  assert.equal(promotedDocOnly.slides, undefined);

  const promotedDeck = createArtifactFromMessage(
    {
      id: 'msg-promote-3',
      role: 'assistant',
      timestamp: 'Just now',
      content: '### Slide 1: Problem\n- Slow manual workflows\n### Slide 2: Solution\n- Split Canvas agent',
    },
    'Product Launch Deck'
  );
  assert.equal(promotedDeck.kind, 'slides');
  assert.equal(promotedDeck.slides?.length, 2);
});

test('ensureUniqueChatTitle prevents duplicate titles across Recent chats while allowing self-updates', async () => {
  const { ensureUniqueChatTitle } = await import('./workspaceMemory');
  const existing = [
    { id: 't1', title: 'Autumn Leaf Color Science' },
    { id: 't2', title: 'Autumn Leaf Color Science (2)' },
  ];

  assert.equal(
    ensureUniqueChatTitle('Autumn Leaf Color Science', existing),
    'Autumn Leaf Color Science (3)'
  );
  assert.equal(
    ensureUniqueChatTitle('Autumn Leaf Color Science', existing, 't1'),
    'Autumn Leaf Color Science'
  );
  assert.equal(
    ensureUniqueChatTitle('Quantum Entanglement Primer', existing),
    'Quantum Entanglement Primer'
  );
});

test('ensureUniqueChatTitle prevents duplicate titles across Recent chats while allowing self-updates', async () => {
  const { ensureUniqueChatTitle } = await import('./workspaceMemory');
  const existing = [
    { id: 't1', title: 'Autumn Leaf Color Science' },
    { id: 't2', title: 'Autumn Leaf Color Science (2)' },
  ];

  assert.equal(
    ensureUniqueChatTitle('Autumn Leaf Color Science', existing),
    'Autumn Leaf Color Science (3)'
  );
  assert.equal(
    ensureUniqueChatTitle('Autumn Leaf Color Science', existing, 't1'),
    'Autumn Leaf Color Science'
  );
  assert.equal(
    ensureUniqueChatTitle('Quantum Entanglement Primer', existing),
    'Quantum Entanglement Primer'
  );
});

