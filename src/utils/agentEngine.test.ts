import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_INTEGRATIONS,
  INITIAL_LIBRARY_FILES,
  INITIAL_PRIVACY_SETTINGS,
  INITIAL_RECENT_TASKS,
} from '../data/orbitSeed';
import {
  buildContextMentions,
  deriveConciseTaskTitle,
  extractMarkdownTablesToCsv,
  isCasualConversationPrompt,
  parseMarkdownBlocks,
  planAgentTurn,
  reviseArtifactContent,
  shouldCreateCanvasArtifact,
  wantsImmediateCanvasSwitch,
} from './agentEngine';

test('parseMarkdownBlocks parses headings, lists, tables, code blocks, and paragraphs', () => {
  const md = [
    '## Summary',
    '',
    'Orbit analyzed **3 sources**.',
    '',
    '- First finding',
    '- Second finding',
    '',
    '| Tool | Status |',
    '| --- | --- |',
    '| Slack | Connected |',
    '',
    '```ts',
    'const x = 1;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'list');
  assert.equal(blocks[2].items?.length, 2);
  assert.equal(blocks[3].type, 'table');
  assert.equal(blocks[3].rows?.[0][0], 'Slack');
  assert.equal(blocks[4].type, 'code');
  assert.equal(blocks[4].language, 'ts');
});

test('buildContextMentions filters files, connected integrations, and recent tasks', () => {
  const all = buildContextMentions(
    INITIAL_LIBRARY_FILES,
    INITIAL_INTEGRATIONS,
    INITIAL_RECENT_TASKS,
    ''
  );
  assert.ok(all.length > 0);
  assert.ok(all.some((m) => m.label === 'Web search'));
  assert.ok(!all.some((m) => m.label === 'Google Drive')); // OAuth apps start disconnected
  assert.ok(!all.some((m) => m.label === 'Gmail'));

  const withDriveConnected = buildContextMentions(
    INITIAL_LIBRARY_FILES,
    INITIAL_INTEGRATIONS.map((i) =>
      i.id === 'int-google-drive' ? { ...i, connected: true } : i
    ),
    INITIAL_RECENT_TASKS,
    ''
  );
  assert.ok(withDriveConnected.some((m) => m.label === 'Google Drive'));

  const pdfOnly = buildContextMentions(
    INITIAL_LIBRARY_FILES,
    INITIAL_INTEGRATIONS,
    INITIAL_RECENT_TASKS,
    'pdf'
  );
  assert.equal(pdfOnly.length, 2);

  const excludedSelf = buildContextMentions(
    INITIAL_LIBRARY_FILES,
    INITIAL_INTEGRATIONS,
    INITIAL_RECENT_TASKS,
    '',
    INITIAL_RECENT_TASKS[0].id
  );
  assert.ok(!excludedSelf.some((m) => m.id === `mention-task-${INITIAL_RECENT_TASKS[0].id}`));
});

test('planAgentTurn generates slides, comparison tables, code, and inline approvals when Canvas is enabled', () => {
  const slideTurn = planAgentTurn({
    prompt: 'Create a Q2 strategy slide deck and share to Slack',
    mode: 'agent',
    attachedSources: ['Product roadmap.docx'],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  });
  assert.equal(slideTurn.artifact?.kind, 'slides');
  assert.ok((slideTurn.artifact?.slides?.length ?? 0) >= 3);
  assert.equal(slideTurn.assistantMessage.approval?.status, 'pending');

  const noWriteTurn = planAgentTurn({
    prompt: 'Create a Q2 strategy slide deck',
    mode: 'agent',
    attachedSources: ['Product roadmap.docx'],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  });
  assert.equal(noWriteTurn.assistantMessage.approval, undefined);
  assert.equal(noWriteTurn.activeTask.requiresReview, false);

  const tableTurn = planAgentTurn({
    prompt: 'Compare project pricing matrix',
    mode: 'research',
    attachedSources: [],
    privacy: { ...INITIAL_PRIVACY_SETTINGS, confirmExternalActions: false },
    canvasMode: true,
  });
  assert.equal(tableTurn.artifact?.kind, 'table');
  assert.equal(tableTurn.assistantMessage.approval, undefined);
  assert.equal(tableTurn.activeTask.category, 'Deep Research');
});

test('reviseArtifactContent increments version and appends revision section', () => {
  const base = planAgentTurn({
    prompt: 'Draft launch memo',
    mode: 'fast',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  }).artifact!;
  const revised = reviseArtifactContent(base, 'Make the opening punchier');
  assert.equal(revised.version, base.version + 1);
  assert.ok(revised.content.includes('Make the opening punchier'));
});

test('parseMarkdownBlocks handles partial streaming markdown prefixes without hanging', () => {
  const turn = planAgentTurn({
    prompt: 'Create a Q2 strategy slide deck and send to Slack',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  const words = turn.assistantMessage.content.split(' ');
  for (let i = 1; i <= words.length; i++) {
    const partial = words.slice(0, i).join(' ');
    const blocks = parseMarkdownBlocks(partial);
    assert.ok(Array.isArray(blocks));
  }
  // Edge cases: bare heading, single pipe, unclosed fence
  assert.ok(Array.isArray(parseMarkdownBlocks('###\n| cell\n- item\n```ts')));
});

test('selectSwarmRoster returns tailored pending specialists and Lead Synthesizer without fabricated progress', async () => {
  const { selectSwarmRoster } = await import('./swarmRoster');
  const roster = selectSwarmRoster('Compare our technical architecture security vs competitors');
  assert.ok(roster.length >= 3);
  assert.equal(roster[roster.length - 1].role, 'synthesizer');
  assert.equal(roster[roster.length - 1].name, 'Lead Synthesizer');
  for (const agent of roster) {
    assert.equal(agent.status, 'pending');
    assert.equal(agent.progressPercent, 0);
    assert.equal(agent.toolCallsCount, 0);
    assert.deepEqual(agent.sourcesFound, []);
  }
});

test('planAgentTurn does not fabricate tool calls or citations when no sources are attached', () => {
  const turn = planAgentTurn({
    prompt: 'Explain ARR vs MRR in 3 bullet points.',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.deepEqual(turn.assistantMessage.toolCalls, []);
  assert.equal(turn.assistantMessage.citations?.length ?? 0, 0);
  assert.equal(turn.activeTask.sourcesCount, 0);
  assert.ok((turn.assistantMessage.reasoningSteps?.length ?? 0) >= 1);
  assert.ok(!turn.assistantMessage.reasoningSteps?.some((s) => s.label.includes('Brand guidelines')));
});

test('parseMarkdownBlocks parses horizontal rules, blockquotes, and ordered lists cleanly', () => {
  const md = [
    'Intro paragraph before divider.',
    '---',
    '> *Note: Pricing excludes egress.*',
    '',
    '1. First priority',
    '2. Second priority',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'paragraph');
  assert.equal(blocks[1].type, 'hr');
  assert.equal(blocks[2].type, 'blockquote');
  assert.equal(blocks[2].text, '*Note: Pricing excludes egress.*');
  assert.equal(blocks[3].type, 'ordered-list');
  assert.deepEqual(blocks[3].items, ['First priority', 'Second priority']);
});

test('planAgentTurn adjusts preview density based on responseTone preference', () => {
  const concise = planAgentTurn({
    prompt: 'Draft a Q3 launch summary',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
    responseTone: 'Concise',
  });
  const detailed = planAgentTurn({
    prompt: 'Draft a Q3 launch summary',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
    responseTone: 'Detailed',
  });

  assert.ok(concise.assistantMessage.content.includes('Prepared concise draft'));
  assert.ok(detailed.assistantMessage.content.length > concise.assistantMessage.content.length);
  assert.ok(detailed.assistantMessage.content.includes('Execution context'));
});

test('shouldCreateCanvasArtifact and planAgentTurn only create Canvas artifacts when enabled or explicitly asked', () => {
  assert.equal(shouldCreateCanvasArtifact("Hey Orbit, how's it going?", false), false);
  assert.equal(shouldCreateCanvasArtifact('Write a TypeScript debounce function', false), false);
  assert.equal(shouldCreateCanvasArtifact('Compare AWS vs GCP pricing', false), false);
  assert.equal(shouldCreateCanvasArtifact('Analyze Market research.xlsx', false), false);

  assert.equal(shouldCreateCanvasArtifact('Explain React hooks', true), true);
  assert.equal(shouldCreateCanvasArtifact('Create a canvas with our Q3 launch plan', false), true);
  assert.equal(shouldCreateCanvasArtifact('Put this in canvas please', false), true);
  assert.equal(wantsImmediateCanvasSwitch('Open canvas and draft a Q3 memo', false), true);
  assert.equal(wantsImmediateCanvasSwitch('Create a canvas with a debounce helper', false), false);

  const casualTurn = planAgentTurn({
    prompt: "Hey Orbit, how's it going?",
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.equal(casualTurn.artifact, undefined);
  assert.equal(casualTurn.assistantMessage.artifactId, undefined);
  assert.equal(casualTurn.assistantMessage.reasoningSteps, undefined);
  assert.equal(casualTurn.assistantMessage.thinkingSeconds, undefined);
  assert.equal(casualTurn.recentTask.artifact, undefined);
  assert.ok(!casualTurn.assistantMessage.content.includes('Key Takeaways'));


  const generalChatTurn = planAgentTurn({
    prompt: 'Why do leaves change color in autumn?',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.equal(generalChatTurn.assistantMessage.reasoningSteps, undefined);
  assert.equal(generalChatTurn.assistantMessage.introNarration, undefined);
  assert.equal(generalChatTurn.activeTask.category, 'Conversation');

  const agenticChatTurn = planAgentTurn({
    prompt: 'Analyze Market research.xlsx revenue highlights',
    mode: 'agent',
    attachedSources: ['Market research.xlsx'],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.equal(agenticChatTurn.artifact, undefined);
  assert.equal(agenticChatTurn.assistantMessage.artifactId, undefined);
  assert.equal(agenticChatTurn.assistantMessage.toolCalls?.length, 1);

  const explicitCanvasTurn = planAgentTurn({
    prompt: 'Create a canvas with a Q3 launch plan',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.ok(explicitCanvasTurn.artifact);
  assert.equal(explicitCanvasTurn.assistantMessage.artifactId, explicitCanvasTurn.artifact?.id);
});

test('isCasualConversationPrompt distinguishes casual banter from workspace tasks', () => {
  assert.equal(isCasualConversationPrompt('hi'), true);
  assert.equal(isCasualConversationPrompt("Hey Orbit, how's it going?"), true);
  assert.equal(isCasualConversationPrompt('thanks!'), true);
  assert.equal(isCasualConversationPrompt('Search the web for latest React 19 release notes'), false);
  assert.equal(isCasualConversationPrompt('Create a canvas for our pitch deck'), false);
  assert.equal(isCasualConversationPrompt('Check https://example.com'), false);
});

test('parseMarkdownBlocks parses unicode bullet lines and planAgentTurn respects without-writing-custom-code', () => {
  const blocks = parseMarkdownBlocks('• Extract transactions\n• Reconcile variances');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'list');
  assert.deepEqual(blocks[0].items, ['Extract transactions', 'Reconcile variances']);

  const turn = planAgentTurn({
    prompt: 'Execute 6 forensic tax audit steps in strict sequence without writing custom code',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  });
  assert.notEqual(turn.artifact?.kind, 'code');

  const splitOrdered = parseMarkdownBlocks(
    '1. First item\n• Sub-detail A\n2. Second item\n• Sub-detail B\n3. Third item'
  );
  const orderedBlocks = splitOrdered.filter((b) => b.type === 'ordered-list');
  assert.equal(orderedBlocks.length, 3);
  assert.equal(orderedBlocks[0].start, 1);
  assert.equal(orderedBlocks[1].start, 2);
  assert.equal(orderedBlocks[2].start, 3);
});

test('extractMarkdownTablesToCsv exports parsed markdown tables cleanly as RFC-4180 CSV', () => {
  assert.deepEqual(extractMarkdownTablesToCsv('No tables here.'), {
    csv: '',
    tableCount: 0,
  });

  const md = [
    '## Summary',
    '',
    '| Metric | **Amount (NGN)** |',
    '| --- | --- |',
    '| Adjusted Gross Revenue | 7,930,000.00 |',
    '| Eliminated Transfer | -1,200,000.00 |',
    '',
    '| Item | Note |',
    '| --- | --- |',
    '| `INV-001` | Partial, "WHT" withheld |',
    '| Check | =SUM(A1:A2) |',
  ].join('\n');

  const exported = extractMarkdownTablesToCsv(md);
  assert.equal(exported.tableCount, 2);
  assert.ok(exported.csv.includes('"Table 1"'));
  assert.ok(exported.csv.includes('Metric,Amount (NGN)'));
  assert.ok(exported.csv.includes('Adjusted Gross Revenue,"7,930,000.00"'));
  assert.ok(exported.csv.includes('Eliminated Transfer,"-1,200,000.00"'));
  assert.ok(exported.csv.includes('"Table 2"'));
  assert.ok(exported.csv.includes('INV-001,"Partial, ""WHT"" withheld"'));
  assert.ok(exported.csv.includes("Check,'=SUM(A1:A2)"));
});

test('planAgentTurn classifies HTML pricing cards as HTML code artifacts without Comparison prefix', () => {
  const turn = planAgentTurn({
    prompt: 'Build an HTML pricing card component for Orbit Pro',
    mode: 'agent',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
    canvasMode: true,
  });
  assert.equal(turn.artifact?.kind, 'code');
  assert.ok(!turn.artifact?.title.startsWith('Comparison:'));
  assert.ok(turn.artifact?.content.includes('```html'));
});

test('deriveConciseTaskTitle strips instruction boilerplate and trims cleanly on whole-word boundaries', () => {
  const htmlTitle = deriveConciseTaskTitle(
    'Output ONLY a html code block containing a compact pricing card HTML widget (no JS needed), no intro prose.'
  );
  assert.equal(htmlTitle, 'Compact pricing card HTML widget');
  assert.ok(!htmlTitle.includes('...'));
  assert.ok(!/output/i.test(htmlTitle));

  const longHtmlTitle = deriveConciseTaskTitle(
    'Output an html code block containing a clean responsive pricing comparison card widget.'
  );
  assert.ok(!longHtmlTitle.endsWith('...'));
  assert.ok(!longHtmlTitle.endsWith('…'));
  assert.ok(!/^output\b/i.test(longHtmlTitle));
  assert.equal(longHtmlTitle, 'Clean responsive pricing comparison card');

  const deckTitle = deriveConciseTaskTitle(
    'Create a 3-slide executive briefing from @Product roadmap.docx with concrete next 14-day milestones.'
  );
  assert.ok(!deckTitle.endsWith('...'));
  assert.ok(deckTitle.includes('3-slide executive briefing'));
});


