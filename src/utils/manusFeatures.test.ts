import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyVoiceDictionaryTerms,
  composePersonalizationInstruction,
  computeWorkspaceAppearanceTokens,
  DEFAULT_MAIL_ORBIT_SETTINGS,
  DEFAULT_PERSONALIZATION_SETTINGS,
  DEFAULT_SHARED_TASK_LINKS,
  DEFAULT_SHORTCUT_BINDINGS,
  evaluateChatAgentHandoff,
  extractSuggestedKnowledge,
  extractTaskFiles,
  filterSettingsSearch,
  matchKnowledgeRules,
  normalizeSettingsTab,
  parseStructuredAssistantExtras,
  resolveTurnExecutionStrategy,
} from './manusFeatures.ts';
import type { ChatMessage, LibraryFile, PersonalizationSettings } from '../types/orbit.ts';

test('normalizeSettingsTab maps legacy tabs and preserves canonical tabs', () => {
  assert.equal(normalizeSettingsTab('profile'), 'account');
  assert.equal(normalizeSettingsTab('preferences'), 'general');
  assert.equal(normalizeSettingsTab('notifications'), 'general');
  assert.equal(normalizeSettingsTab('privacy'), 'data');
  assert.equal(normalizeSettingsTab('personalization'), 'personalization');
  assert.equal(normalizeSettingsTab('mail'), 'mail');
  assert.equal(normalizeSettingsTab('usage'), 'usage');
  assert.equal(normalizeSettingsTab('shortcuts'), 'shortcuts');
});

test('resolveTurnExecutionStrategy respects explicit Chat, Agent, and Adaptive modes', () => {
  const explicitChat = resolveTurnExecutionStrategy({
    prompt: 'Compare 4 project management platforms in detail',
    composerMode: 'chat',
    agentMode: 'agent',
  });
  assert.equal(explicitChat.executionMode, 'chat');
  assert.equal(explicitChat.shouldPlan, false);

  const explicitAgent = resolveTurnExecutionStrategy({
    prompt: 'hey how are you?',
    composerMode: 'agent',
    agentMode: 'agent',
  });
  assert.equal(explicitAgent.executionMode, 'agent');
  assert.equal(explicitAgent.shouldPlan, true);

  const adaptiveCasual = resolveTurnExecutionStrategy({
    prompt: 'hey what is the weather like for thinking?',
    composerMode: 'adaptive',
    agentMode: 'agent',
  });
  assert.equal(adaptiveCasual.executionMode, 'chat');
  assert.equal(adaptiveCasual.shouldPlan, false);

  const adaptiveResearch = resolveTurnExecutionStrategy({
    prompt: 'Research EV charging networks and compare pricing in a table',
    composerMode: 'adaptive',
    agentMode: 'agent',
  });
  assert.equal(adaptiveResearch.executionMode, 'agent');
  assert.equal(adaptiveResearch.shouldPlan, true);
});

test('evaluateChatAgentHandoff proposes Agent upgrade only for complex chat prompts', () => {
  const casualGreeting = evaluateChatAgentHandoff({
    prompt: 'hey orbit!',
    assistantContent: 'Hey! How can I help today?',
    executionMode: 'chat',
  });
  assert.equal(casualGreeting, undefined);

  const complexChat = evaluateChatAgentHandoff({
    prompt: 'Can you compare Notion vs Linear pricing in a full market benchmark matrix?',
    assistantContent: 'Here is a quick overview...',
    executionMode: 'chat',
  });
  assert.ok(complexChat);
  assert.ok(complexChat.reason.toLowerCase().includes('canvas'));
});

test('matchKnowledgeRules and composePersonalizationInstruction select always + contextual rules only', () => {
  const personalization: PersonalizationSettings = {
    ...DEFAULT_PERSONALIZATION_SETTINGS,
    nickname: 'Davidson',
    occupation: 'Founder',
    customInstructions: 'Avoid fluff.',
    knowledgeRules: [
      {
        id: 'r1',
        title: 'Always metric units',
        trigger: 'always',
        scope: 'always',
        content: 'Use metric units.',
        enabled: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'r2',
        title: 'Lagos tax compliance',
        trigger: 'When analyzing tax, VAT, or FIRS audits',
        scope: 'conditional',
        content: 'Reference FIRS statutory deadlines.',
        enabled: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'r3',
        title: 'Disabled rule',
        trigger: 'always',
        scope: 'always',
        content: 'Should not load',
        enabled: false,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ],
  };

  const casualMatch = matchKnowledgeRules('Write a haiku about coffee', personalization);
  assert.equal(casualMatch.alwaysRules.length, 1);
  assert.equal(casualMatch.contextualRules.length, 0);

  const taxMatch = matchKnowledgeRules('Prepare our quarterly VAT audit summary', personalization);
  assert.equal(taxMatch.contextualRules.length, 1);
  assert.equal(taxMatch.contextualRules[0].id, 'r2');

  const composed = composePersonalizationInstruction({
    personalization,
    prompt: 'Prepare VAT audit summary',
  });
  assert.ok(composed.instructionText.includes('Davidson'));
  assert.ok(composed.instructionText.includes('AGENTS.md'));
  assert.ok(composed.instructionText.includes('Reference FIRS statutory deadlines.'));
  assert.ok(!composed.instructionText.includes('Should not load'));
});

test('extractSuggestedKnowledge detects explicit durable rules and avoids duplicates', () => {
  const first = extractSuggestedKnowledge({
    prompt: 'From now on, please always use NGN currency in financial tables.',
    existingRules: DEFAULT_PERSONALIZATION_SETTINGS.knowledgeRules,
  });
  assert.ok(first);
  assert.equal(first.scope, 'always');
  assert.ok(first.content.includes('NGN currency'));

  const duplicate = extractSuggestedKnowledge({
    prompt: 'From now on, please always use NGN currency in financial tables.',
    existingRules: [
      {
        id: 'existing-ngn',
        title: first.title,
        trigger: first.trigger,
        scope: first.scope,
        content: first.content,
        enabled: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ],
  });
  assert.equal(duplicate, undefined);
});

test('parseStructuredAssistantExtras strips Manus clarification & knowledge tags cleanly', () => {
  const raw = [
    'Before I draft the deck, quick question:',
    '[ORBIT_CLARIFY]{"question":"Which audience is this deck for?","multiSelect":false,"options":[{"label":"Series A Investors","description":"Metrics, TAM & moat"},{"label":"Enterprise Buyers","description":"ROI & security"}]}[/ORBIT_CLARIFY]',
    '[ORBIT_SUGGEST_KNOWLEDGE]{"title":"Deck length 8 slides","trigger":"When building slide decks","scope":"conditional","content":"Keep investor decks to 8 slides max."}[/ORBIT_SUGGEST_KNOWLEDGE]',
  ].join('\n');

  const parsed = parseStructuredAssistantExtras(raw);
  assert.equal(parsed.cleanedContent, 'Before I draft the deck, quick question:');
  assert.ok(parsed.clarification);
  assert.equal(parsed.clarification.options.length, 2);
  assert.equal(parsed.clarification.options[0].label, 'Series A Investors');
  assert.ok(parsed.suggestedKnowledge);
  assert.equal(parsed.suggestedKnowledge.scope, 'conditional');
});

test('extractTaskFiles categorizes artifacts, attached docs, images, and cited links', () => {
  const files: LibraryFile[] = [
    {
      id: 'lib-1',
      name: 'Brand guidelines.pdf',
      typeLabel: 'PDF document',
      extension: 'PDF',
      addedDate: 'Today',
      location: 'In workspace',
      sizeLabel: '2.4 MB',
    },
  ];
  const messages: ChatMessage[] = [
    {
      id: 'm1',
      role: 'assistant',
      content: 'Report complete.',
      timestamp: 'Now',
      attachedSources: ['Brand guidelines.pdf'],
      citations: ['[Austin EV Map](https://example.com/austin-ev)'],
    },
  ];

  const extracted = extractTaskFiles({
    messages,
    artifactsById: {
      'art-img': {
        id: 'art-img',
        title: 'Hero Poster',
        kind: 'image',
        version: 1,
        updatedAt: 'Now',
        content: 'Design',
      },
    },
    activeArtifact: null,
    libraryFiles: files,
  });

  assert.equal(extracted.filter((f) => f.category === 'image').length, 1);
  assert.equal(extracted.filter((f) => f.category === 'document').length, 1);
  assert.equal(extracted.filter((f) => f.category === 'link').length, 1);
});

test('filterSettingsSearch and computeWorkspaceAppearanceTokens + dictionary helpers work cleanly', () => {
  const mailHits = filterSettingsSearch('mail orbit');
  assert.ok(mailHits.some((h) => h.tab === 'mail'));

  const accentHits = filterSettingsSearch('accent');
  assert.ok(accentHits.some((h) => h.tab === 'general'));

  const appearance = computeWorkspaceAppearanceTokens({
    theme: 'dark',
    accentColor: 'purple',
    fontSizePx: 15,
    uiDensity: 'compact',
  });
  assert.equal(appearance.fontSizePx, 15);
  assert.equal(appearance.uiDensity, 'compact');
  assert.equal(appearance.cssVars['--orbit-teal'], '#a78bfa');

  assert.equal(
    applyVoiceDictionaryTerms('open composio and nexus today', ['Composio', 'Nexus']),
    'open Composio and Nexus today'
  );
  assert.ok(DEFAULT_MAIL_ORBIT_SETTINGS.forwardingAddress.includes('@orbit.work'));
  assert.ok(DEFAULT_SHORTCUT_BINDINGS.length >= 4);
  assert.ok(DEFAULT_SHARED_TASK_LINKS.length >= 1);
});

import { isNonCasualMessage } from './manusTimeline.ts';

test('isNonCasualMessage strictly hides task timelines on explicit chat executionMode', () => {
  assert.equal(
    isNonCasualMessage({
      id: 'c1',
      role: 'assistant',
      executionMode: 'chat',
      content: 'Hey there!',
      timestamp: 'Now',
      citations: ['https://example.com'],
      reasoningSteps: [{ id: 's1', label: 'Plan', status: 'completed' }],
    }),
    false
  );
  assert.equal(
    isNonCasualMessage({
      id: 'a1',
      role: 'assistant',
      executionMode: 'agent',
      content: 'Report ready.',
      timestamp: 'Now',
      reasoningSteps: [{ id: 's1', label: 'Plan', status: 'completed' }],
    }),
    true
  );
});
