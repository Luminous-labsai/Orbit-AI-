import test from 'node:test';
import assert from 'node:assert/strict';
import type { ActiveWorkspaceTask, ArtifactItem, ChatMessage } from '../types/orbit.ts';
import {
  buildDeliverableCards,
  buildExecutionPhases,
  buildTaskProgressSummary,
  deriveIntroNarration,
  isPhaseExpandedByDefault,
  mapToolCallToSubStep,
} from './manusTimeline.ts';

test('deriveIntroNarration skips casual chat and tailors openers for research, swarm, and file tasks', () => {
  assert.equal(
    deriveIntroNarration({
      prompt: 'hey orbit',
      mode: 'agent',
      attachedSources: [],
      isCasual: true,
    }),
    undefined
  );

  const fileIntro = deriveIntroNarration({
    prompt: 'Analyze roadmap',
    mode: 'agent',
    attachedSources: ['Product roadmap.docx'],
  });
  assert.ok(fileIntro?.includes('Product roadmap.docx'));

  const researchIntro = deriveIntroNarration({
    prompt: 'Analyze Singapore outdoor market',
    mode: 'research',
    attachedSources: [],
  });
  assert.ok(researchIntro?.toLowerCase().includes('deep research'));
});

test('isPhaseExpandedByDefault auto-expands active phase while streaming and auto-collapses all phases on completion', () => {
  const phases = [
    { id: 'p1', label: 'Phase 1', status: 'completed' as const, subSteps: [] },
    { id: 'p2', label: 'Phase 2', status: 'running' as const, subSteps: [] },
  ];

  // Mid-run: completed phase stays collapsed, only the latest running phase auto-expands
  assert.equal(
    isPhaseExpandedByDefault({ phase: phases[0], allPhases: phases, isStreaming: true }),
    false
  );
  assert.equal(
    isPhaseExpandedByDefault({ phase: phases[1], allPhases: phases, isStreaming: true }),
    true
  );

  const twoRunning = [
    { id: 'p1', label: 'Phase 1', status: 'running' as const, subSteps: [] },
    { id: 'p2', label: 'Phase 2', status: 'running' as const, subSteps: [] },
  ];
  assert.equal(
    isPhaseExpandedByDefault({ phase: twoRunning[0], allPhases: twoRunning, isStreaming: true }),
    false
  );
  assert.equal(
    isPhaseExpandedByDefault({ phase: twoRunning[1], allPhases: twoRunning, isStreaming: true }),
    true
  );

  // Completed run: all phases auto-collapse
  const completedPhases = phases.map((p) => ({ ...p, status: 'completed' as const }));
  assert.equal(
    isPhaseExpandedByDefault({ phase: completedPhases[0], allPhases: completedPhases, isStreaming: false }),
    false
  );
  assert.equal(
    isPhaseExpandedByDefault({ phase: completedPhases[1], allPhases: completedPhases, isStreaming: false }),
    false
  );

  // User override always wins
  assert.equal(
    isPhaseExpandedByDefault({
      phase: completedPhases[0],
      allPhases: completedPhases,
      isStreaming: false,
      userOverride: true,
    }),
    true
  );
});

test('buildExecutionPhases separates delivery phase at completion and preserves subSteps/failover chips', () => {
  const streamingMsg: ChatMessage = {
    id: 'm1',
    role: 'assistant',
    content: '',
    timestamp: 'Just now',
    mode: 'agent',
    introNarration: 'Starting analysis.',
    isStreaming: true,
    reasoningSteps: [
      {
        id: 'rs-context',
        label: 'Planning & context assembly',
        status: 'completed',
        subSteps: [
          {
            id: 's1',
            text: 'Created plan from prompt',
            toolLabel: 'Creating plan & loading context',
            toolKind: 'editor',
          },
        ],
      },
      {
        id: 'rs-web',
        label: 'Web research & verification',
        status: 'running',
      },
    ],
    toolCalls: [
      {
        id: 'tc-1',
        toolName: 'google_search',
        target: 'Singapore outdoor market',
        status: 'completed',
        durationMs: '410ms',
        detail: 'Searched Singapore outdoor gear market size 2025',
      },
    ],
  };

  const livePhases = buildExecutionPhases(streamingMsg);
  assert.equal(livePhases.phases.length, 2);
  assert.equal(livePhases.deliveryPhase, null);
  assert.equal(livePhases.phases[1].subSteps[0].toolKind, 'search');

  const doneMsg: ChatMessage = {
    ...streamingMsg,
    isStreaming: false,
    content: '## Key Market Insights\n- Market size: $84.42M',
    reasoningSteps: streamingMsg.reasoningSteps?.map((s) => ({ ...s, status: 'completed' })),
  };
  const donePhases = buildExecutionPhases(doneMsg);
  assert.equal(donePhases.phases.length, 2);
  assert.equal(donePhases.deliveryPhase?.label, 'Deliver final results to user');
  assert.equal(donePhases.deliveryPhase?.status, 'completed');

  const failoverChip = mapToolCallToSubStep(
    {
      id: 'tc-failover',
      toolName: 'orbit.provider_failover',
      target: 'gemini-3.1-flash-lite',
      status: 'completed',
      durationMs: '180ms',
      detail: 'Primary model hit 429; switched to backup model',
    },
    0
  );
  assert.equal(failoverChip.toolKind, 'failover');
});

test('buildDeliverableCards builds featured Canvas card and 2-column file/url/markdown deliverable cards', () => {
  const artifact: ArtifactItem = {
    id: 'art-1',
    title: 'Singapore Outdoor Market Analysis',
    kind: 'document',
    version: 1,
    updatedAt: 'Just now',
    content: '# Report\n\nDetailed findings...',
  };
  const msg: ChatMessage = {
    id: 'm2',
    role: 'assistant',
    content: 'A'.repeat(240),
    timestamp: 'Just now',
    artifactId: 'art-1',
    citations: ['Market research.xlsx', '[Statista Singapore](https://statista.com/sg)'],
  };

  const result = buildDeliverableCards({
    message: msg,
    artifactsById: { 'art-1': artifact },
    activeArtifact: artifact,
  });

  assert.equal(result.featuredCard?.kind, 'canvas');
  assert.equal(result.featuredCard?.title, 'Singapore Outdoor Market Analysis');
  assert.equal(result.gridCards.length, 3);
  assert.equal(result.gridCards[0].kind, 'markdown');
  assert.equal(result.gridCards[1].kind, 'file');
  assert.equal(result.gridCards[2].kind, 'url');
});

test('buildTaskProgressSummary computes Step X/N accurately and hides on casual chat', () => {
  const activeTask: ActiveWorkspaceTask = {
    id: 't1',
    title: 'Singapore Market',
    category: 'Agent Run',
    sourcesCount: 1,
    requiresReview: false,
    reviewSummary: '',
    steps: [],
  };

  const casualSummary = buildTaskProgressSummary({
    messages: [
      { id: 'u1', role: 'user', content: 'hi', timestamp: 'Just now' },
      { id: 'a1', role: 'assistant', content: 'Hello!', timestamp: 'Just now' },
    ],
    activeTask,
    activeArtifact: null,
    isRunning: false,
    isPaused: false,
  });
  assert.equal(casualSummary.visible, false);

  const runningSummary = buildTaskProgressSummary({
    messages: [
      { id: 'u2', role: 'user', content: 'Analyze market', timestamp: 'Just now' },
      {
        id: 'a2',
        role: 'assistant',
        content: '',
        timestamp: 'Just now',
        isStreaming: true,
        introNarration: 'Starting research.',
        reasoningSteps: [
          { id: 'p1', label: 'Context & planning', status: 'completed' },
          { id: 'p2', label: 'Web research', status: 'running' },
        ],
      },
    ],
    activeTask,
    activeArtifact: null,
    isRunning: true,
    isPaused: false,
  });
  assert.equal(runningSummary.visible, true);
  assert.equal(runningSummary.currentStepNumber, 2);
  assert.equal(runningSummary.totalSteps, 3); // includes pending "Deliver final results to user"
  assert.equal(runningSummary.currentLabel, 'Web research');
  assert.equal(runningSummary.isFailed, false);

  const failedSummary = buildTaskProgressSummary({
    messages: [
      { id: 'u3', role: 'user', content: 'Design poster', timestamp: 'Just now' },
      {
        id: 'a3',
        role: 'assistant',
        content: 'Orbit could not reach Gemini: Model overloaded',
        timestamp: 'Just now',
        isStreaming: false,
        introNarration: 'Starting design.',
        reasoningSteps: [
          { id: 'p1', label: 'Design View · Generating artwork', status: 'failed' },
        ],
      },
    ],
    activeTask,
    activeArtifact: null,
    isRunning: false,
    isPaused: false,
  });
  assert.equal(failedSummary.visible, true);
  assert.equal(failedSummary.isFailed, true);
  assert.equal(failedSummary.isCompleted, false);
});
