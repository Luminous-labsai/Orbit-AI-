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
  parseMarkdownBlocks,
  planAgentTurn,
  reviseArtifactContent,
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
});

test('planAgentTurn generates slides, comparison tables, code, and inline approvals', () => {
  const slideTurn = planAgentTurn({
    prompt: 'Create a Q2 strategy slide deck and share to Slack',
    mode: 'agent',
    attachedSources: ['Product roadmap.docx'],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.equal(slideTurn.artifact.kind, 'slides');
  assert.ok((slideTurn.artifact.slides?.length ?? 0) >= 3);
  assert.equal(slideTurn.assistantMessage.approval?.status, 'pending');

  const noWriteTurn = planAgentTurn({
    prompt: 'Create a Q2 strategy slide deck',
    mode: 'agent',
    attachedSources: ['Product roadmap.docx'],
    privacy: INITIAL_PRIVACY_SETTINGS,
  });
  assert.equal(noWriteTurn.assistantMessage.approval, undefined);
  assert.equal(noWriteTurn.activeTask.requiresReview, false);

  const tableTurn = planAgentTurn({
    prompt: 'Compare project pricing matrix',
    mode: 'research',
    attachedSources: [],
    privacy: { ...INITIAL_PRIVACY_SETTINGS, confirmExternalActions: false },
  });
  assert.equal(tableTurn.artifact.kind, 'table');
  assert.equal(tableTurn.assistantMessage.approval, undefined);
  assert.equal(tableTurn.activeTask.category, 'Deep Research');
});

test('reviseArtifactContent increments version and appends revision section', () => {
  const base = planAgentTurn({
    prompt: 'Draft launch memo',
    mode: 'fast',
    attachedSources: [],
    privacy: INITIAL_PRIVACY_SETTINGS,
  }).artifact;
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

