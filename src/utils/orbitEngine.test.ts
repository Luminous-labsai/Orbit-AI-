import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePromptComplexity,
  routeModel,
  shouldActivateAgentPlanning,
  extractCandidateFacts,
  retrieveRelevantMemories,
  formatMemoryInjection,
  executeWithFailover,
  superviseMcpToolExecution,
  compressContext,
  AVAILABLE_MODELS,
  DEFAULT_LOCAL_MEMORIES,
} from './orbitEngine';

describe('Orbit Engine: 0. Conversational Chat vs Agent Planning Gate', () => {
  it('skips Manus planning accordions for everyday chat, quick Q&A, and simple grammar edits', () => {
    const qaGate = shouldActivateAgentPlanning({
      prompt: 'Why do leaves change color in autumn?',
      mode: 'agent',
    });
    assert.equal(qaGate.shouldPlan, false);

    const editGate = shouldActivateAgentPlanning({
      prompt: 'Fix the grammar in this sentence: Me and him goes to the store.',
      mode: 'agent',
    });
    assert.equal(editGate.shouldPlan, false);

    const fastPrefGate = shouldActivateAgentPlanning({
      prompt: 'Outline 3 pricing tiers for SaaS',
      mode: 'agent',
      routingPreference: 'always_fast',
    });
    assert.equal(fastPrefGate.shouldPlan, false);
  });

  it('activates full planning for research, swarm, canvas, file attachments, or deep complexity', () => {
    assert.equal(
      shouldActivateAgentPlanning({
        prompt: 'Research 2026 enterprise AI pricing trends and compare leaders',
        mode: 'agent',
      }).shouldPlan,
      true
    );
    assert.equal(
      shouldActivateAgentPlanning({
        prompt: 'Summarize key points',
        mode: 'agent',
        attachedFilesCount: 1,
      }).shouldPlan,
      true
    );
    assert.equal(
      shouldActivateAgentPlanning({
        prompt: 'Explain recursion',
        mode: 'research',
      }).shouldPlan,
      true
    );
    assert.equal(
      shouldActivateAgentPlanning({
        prompt: 'Explain recursion',
        mode: 'agent',
        canvasRequested: true,
      }).shouldPlan,
      true
    );
  });
});

describe('Orbit Engine: 1. Auto-Pick the Right Model', () => {
  it('routes simple tasks (grammar fix, short summary) to fast/cheap model', () => {
    const decision = routeModel('Fix the grammar in this email and polish the tone');
    assert.equal(decision.taskCategory, 'simple_edit');
    assert.ok(decision.complexityScore < 40);
    assert.equal(decision.recommendedModel.tier, 'fast');
    assert.ok(decision.savingsPercentage >= 70);
    assert.ok(decision.estimatedLatencyMs < 1000);
  });

  it('routes hard tasks (database schema, architecture) to deep reasoning model', () => {
    const decision = routeModel(
      'Architect a distributed database schema with PostgreSQL, Redis caching, and strict multi-tenant Row-Level Security'
    );
    assert.ok(
      decision.taskCategory === 'complex_architecture' ||
      decision.taskCategory === 'deep_reasoning'
    );
    assert.ok(decision.complexityScore >= 70);
    assert.equal(decision.recommendedModel.tier, 'reasoning');
    assert.equal(decision.reasoningEffort, 'high');
  });

  it('respects prefer_local option by picking on-device Ollama model', () => {
    const decision = routeModel('Summarize this internal report', {
      routingPreference: 'prefer_local',
    });
    assert.equal(decision.recommendedModel.isLocal, true);
    assert.equal(decision.recommendedModel.costPerMillionInputTokens, 0);
  });

  it('honors always_fast even on complex architecture prompts', () => {
    const decision = routeModel('Architect a distributed database schema with PostgreSQL', {
      routingPreference: 'always_fast',
    });
    assert.equal(decision.recommendedModel.tier, 'fast');
    assert.ok(decision.estimatedLatencyMs < 500);
  });

  it('auto-routes local/offline prompts to on-device Ollama in auto mode', () => {
    const decision = routeModel(
      'Audit this auth middleware for vulnerabilities using 100% local on-device inference.'
    );
    assert.equal(decision.recommendedModel.isLocal, true);
  });
});

describe('Orbit Engine: 2. Cross-Chat Local Memory', () => {
  it('extracts candidate facts from user prompts', () => {
    const facts = extractCandidateFacts(
      'I am based in Lagos, Nigeria and my tech stack is React, TypeScript, and Tailwind CSS'
    );
    assert.ok(facts.length >= 1);
    const locationFact = facts.find((f) => f.category === 'location');
    assert.ok(locationFact);
    assert.match(locationFact!.fact, /Lagos/i);
  });

  it('retrieves relevant memories for a related query', () => {
    const memories = retrieveRelevantMemories(
      'What frontend framework and styling should we initialize for this component?',
      DEFAULT_LOCAL_MEMORIES
    );
    assert.ok(memories.length > 0);
    const stackMem = memories.find((m) => m.category === 'tech_stack');
    assert.ok(stackMem);
    assert.match(stackMem!.fact, /React/i);
  });

  it('formats clean memory injection text without telemetry clutter', () => {
    const formatted = formatMemoryInjection([
      {
        id: '1',
        category: 'location',
        fact: 'User is based in Lagos, Nigeria',
        confidence: 0.9,
        createdAt: '2026-03-01T00:00:00Z',
        enabled: true,
      },
    ]);
    assert.match(formatted, /Lagos, Nigeria/);
    assert.match(formatted, /Orbit Engine Local Memory/);
  });
});

describe('Orbit Engine: 3. Prevent Errors & Outages (Failover)', () => {
  it('seamlessly fails over to secondary provider when primary encounters 429 rate limit', async () => {
    const chain = [AVAILABLE_MODELS[0], AVAILABLE_MODELS[1], AVAILABLE_MODELS[2]];
    let failoverTriggered = false;

    const result = await executeWithFailover(
      chain,
      async (model) => {
        if (model.id === AVAILABLE_MODELS[0].id) {
          throw new Error('429 Rate Limit Exceeded on Primary');
        }
        return `Response successfully generated by ${model.name}`;
      },
      {
        onFailoverNotice: (failed, next) => {
          failoverTriggered = true;
          assert.equal(failed.id, AVAILABLE_MODELS[0].id);
          assert.equal(next.id, AVAILABLE_MODELS[1].id);
        },
      }
    );

    assert.equal(failoverTriggered, true);
    assert.equal(result.activeModel.id, AVAILABLE_MODELS[1].id);
    assert.match(result.result, /GPT-4o Mini/);
    assert.equal(result.failoversCount, 1);
  });
});

describe('Orbit Engine: 4. Safe MCP Tool Supervision', () => {
  it('supervises tool executions and records execution telemetry', async () => {
    const execution = await superviseMcpToolExecution(
      'read_local_file',
      'file_read',
      { path: 'src/main.tsx' },
      'allow_always',
      async () => 'import React from "react";'
    );

    assert.equal(execution.ok, true);
    assert.equal(execution.record.status, 'completed');
    assert.equal(execution.record.toolName, 'read_local_file');
    assert.match(execution.record.resultSnippet, /import React/);
  });

  it('supports self-healing retry on transient tool errors', async () => {
    let callCount = 0;
    const execution = await superviseMcpToolExecution(
      'run_sandbox_script',
      'script_exec',
      { code: 'console.log(42)' },
      'sandbox_isolated',
      async () => {
        callCount++;
        if (callCount === 1) throw new Error('Syntax error on initial pass');
        return '42';
      },
      { allowSelfHealing: true }
    );

    assert.equal(execution.ok, true);
    assert.equal(execution.record.status, 'healed');
    assert.ok(execution.record.remediationNote);
  });
});

describe('Orbit Engine: 5. Smart Context Compression & Bandwidth Saver', () => {
  it('compresses repetitive context, preserves facts, and reports savings metrics', () => {
    const messages = [
      {
        role: 'user',
        content:
          'Here is my project background. The user works in Lagos, Nigeria and our stack is React 19 with Tailwind. '.repeat(
            20
          ),
      },
      {
        role: 'assistant',
        content:
          'Tool execution result: Successfully processed 500 items from the database log with status 200 ok. '.repeat(
            30
          ),
      },
      {
        role: 'user',
        content: 'Now let us build the user profile card with dark mode styling.',
      },
    ];

    const { compressedMessages, metrics } = compressContext(messages, {
      bandwidthSaverActive: true,
      aggressive: true,
    });

    assert.equal(compressedMessages.length, messages.length);
    assert.ok(metrics.originalTokens > metrics.compressedTokens);
    assert.ok(metrics.tokensSaved > 0);
    assert.ok(metrics.bytesSaved > 0);
    assert.ok(metrics.reductionPercentage >= 40);
    // Verifies latest turn is preserved
    assert.equal(
      compressedMessages[2].content,
      'Now let us build the user profile card with dark mode styling.'
    );
  });
});
