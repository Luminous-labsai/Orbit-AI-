import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WORKSPACE_TOKEN_BALANCE,
  applyTokenDeduction,
  computeTurnTokenUsage,
  createInitialTokenState,
  estimateTokenCount,
  formatTokenCount,
  refillTokenBalance,
  resetTokenAllowance,
  sanitizeTokenStateForStorage,
} from './tokenSystem';

test('createInitialTokenState and formatTokenCount initialize workspace allowance cleanly', () => {
  const state = createInitialTokenState();
  assert.equal(state.balance, DEFAULT_WORKSPACE_TOKEN_BALANCE);
  assert.equal(state.monthlyLimit, DEFAULT_WORKSPACE_TOKEN_BALANCE);
  assert.equal(state.totalUsed, 0);
  assert.deepEqual(state.history, []);

  assert.equal(formatTokenCount(250_000), '250K');
  assert.equal(formatTokenCount(248_420), '248.4K');
  assert.equal(formatTokenCount(1_250_000), '1.25M');
  assert.equal(formatTokenCount(4_210), '4,210');
});

test('computeTurnTokenUsage prefers real Gemini usageMetadata and falls back cleanly when absent', () => {
  const liveUsage = computeTurnTokenUsage({
    prompt: 'Analyze quarterly growth',
    responseText: 'Growth rose 18% YoY.',
    modelId: 'gemini-2.5-flash',
    usageMetadata: {
      promptTokenCount: 412,
      candidatesTokenCount: 288,
      totalTokenCount: 700,
    },
    savedTokens: 120,
  });
  assert.equal(liveUsage.inputTokens, 412);
  assert.equal(liveUsage.outputTokens, 288);
  assert.equal(liveUsage.totalTokens, 700);
  assert.equal(liveUsage.savedTokens, 120);
  assert.equal(liveUsage.source, 'gemini');

  const estimated = computeTurnTokenUsage({
    prompt: 'Why is the sky blue?',
    responseText: 'Rayleigh scattering scatters shorter blue wavelengths more than longer red wavelengths.',
    modelId: 'gemini-2.5-flash',
    isOffline: true,
  });
  assert.ok(estimated.inputTokens >= estimateTokenCount('Why is the sky blue?'));
  assert.ok(estimated.outputTokens >= 5);
  assert.equal(estimated.totalTokens, estimated.inputTokens + estimated.outputTokens);
  assert.equal(estimated.source, 'estimated');

  const localUsage = computeTurnTokenUsage({
    prompt: 'Local run',
    responseText: 'Local result',
    modelId: 'llama-3-3-local',
    isLocalOllama: true,
  });
  assert.equal(localUsage.totalTokens, 0);
  assert.equal(localUsage.source, 'local');
});

test('applyTokenDeduction decrements balance, records ledger history, and refill/reset restore allowance', () => {
  const initial = createInitialTokenState({ balance: 2_000, monthlyLimit: 250_000 });
  const afterOne = applyTokenDeduction(initial, {
    taskId: 'task-1',
    taskTitle: 'Autumn Leaf Color Science',
    mode: 'agent',
    usage: {
      inputTokens: 300,
      outputTokens: 500,
      totalTokens: 800,
      savedTokens: 150,
      modelId: 'gemini-2.5-flash',
      source: 'gemini',
    },
  });

  assert.equal(afterOne.balance, 1_200);
  assert.equal(afterOne.totalUsed, 800);
  assert.equal(afterOne.totalInputTokens, 300);
  assert.equal(afterOne.totalOutputTokens, 500);
  assert.equal(afterOne.totalSaved, 150);
  assert.equal(afterOne.history.length, 1);
  assert.equal(afterOne.history[0].taskTitle, 'Autumn Leaf Color Science');

  // Cannot go negative
  const depleted = applyTokenDeduction(afterOne, {
    taskTitle: 'Large Deep Research',
    usage: {
      inputTokens: 1_000,
      outputTokens: 1_500,
      totalTokens: 2_500,
      modelId: 'gemini-2.5-pro',
    },
  });
  assert.equal(depleted.balance, 0);
  assert.equal(depleted.totalUsed, 3_300);

  const refilled = refillTokenBalance(depleted, 100_000);
  assert.equal(refilled.balance, 100_000);

  const reset = resetTokenAllowance(refilled, 250_000);
  assert.equal(reset.balance, 250_000);
  assert.equal(reset.monthlyLimit, 250_000);
});

test('sanitizeTokenStateForStorage preserves valid ledger entries and rejects malformed payloads', () => {
  assert.equal(sanitizeTokenStateForStorage(null), undefined);
  const sanitized = sanitizeTokenStateForStorage({
    balance: 199_500,
    totalUsed: 50_500,
    history: [
      {
        id: 'tok-1',
        taskTitle: 'Quarterly Launch Brief',
        modelId: 'gemini-2.5-flash',
        inputTokens: 400,
        outputTokens: 600,
        totalTokens: 1000,
        createdAt: '2026-03-01T12:00:00Z',
      },
      // invalid entry should be dropped
      { foo: 'bar' } as unknown as never,
    ],
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.balance, 199_500);
  assert.equal(sanitized?.history.length, 1);
});
