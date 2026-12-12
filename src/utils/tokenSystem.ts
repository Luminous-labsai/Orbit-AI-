import type { TokenLedgerEntry, TokenUsageSummary, WorkspaceTokenState } from '../types/orbit';

export const DEFAULT_WORKSPACE_TOKEN_BALANCE = 250_000;
export const DEFAULT_WORKSPACE_TOKEN_LIMIT = 250_000;
export const MAX_TOKEN_LEDGER_ENTRIES = 50;

export function createInitialTokenState(
  overrides?: Partial<WorkspaceTokenState>
): WorkspaceTokenState {
  const monthlyLimit =
    typeof overrides?.monthlyLimit === 'number' && overrides.monthlyLimit > 0
      ? Math.round(overrides.monthlyLimit)
      : DEFAULT_WORKSPACE_TOKEN_LIMIT;
  const balance =
    typeof overrides?.balance === 'number' && Number.isFinite(overrides.balance)
      ? Math.max(0, Math.round(overrides.balance))
      : DEFAULT_WORKSPACE_TOKEN_BALANCE;
  return {
    balance,
    monthlyLimit,
    totalUsed:
      typeof overrides?.totalUsed === 'number' && Number.isFinite(overrides.totalUsed)
        ? Math.max(0, Math.round(overrides.totalUsed))
        : 0,
    totalInputTokens:
      typeof overrides?.totalInputTokens === 'number' &&
      Number.isFinite(overrides.totalInputTokens)
        ? Math.max(0, Math.round(overrides.totalInputTokens))
        : 0,
    totalOutputTokens:
      typeof overrides?.totalOutputTokens === 'number' &&
      Number.isFinite(overrides.totalOutputTokens)
        ? Math.max(0, Math.round(overrides.totalOutputTokens))
        : 0,
    totalSaved:
      typeof overrides?.totalSaved === 'number' && Number.isFinite(overrides.totalSaved)
        ? Math.max(0, Math.round(overrides.totalSaved))
        : 0,
    lastUpdatedAt: overrides?.lastUpdatedAt ?? new Date().toISOString(),
    history: Array.isArray(overrides?.history)
      ? overrides.history.slice(0, MAX_TOKEN_LEDGER_ENTRIES)
      : [],
  };
}

export function estimateTokenCount(text: string): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 4));
}

export function formatTokenCount(count: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(count) ? count : 0));
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  }
  if (safe >= 100_000) {
    return `${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return safe.toLocaleString('en-US');
}

export interface ComputeTurnTokenUsageInput {
  prompt: string;
  responseText: string;
  historyChars?: number;
  attachedSourcesCount?: number;
  modelId?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  } | null;
  savedTokens?: number;
  isOffline?: boolean;
  isLocalOllama?: boolean;
}

export function computeTurnTokenUsage(
  input: ComputeTurnTokenUsageInput
): TokenUsageSummary {
  const metaInput =
    typeof input.usageMetadata?.promptTokenCount === 'number' &&
    input.usageMetadata.promptTokenCount > 0
      ? Math.round(input.usageMetadata.promptTokenCount)
      : null;
  const metaOutput =
    typeof input.usageMetadata?.candidatesTokenCount === 'number' &&
    input.usageMetadata.candidatesTokenCount > 0
      ? Math.round(input.usageMetadata.candidatesTokenCount)
      : null;
  const metaTotal =
    typeof input.usageMetadata?.totalTokenCount === 'number' &&
    input.usageMetadata.totalTokenCount > 0
      ? Math.round(input.usageMetadata.totalTokenCount)
      : null;

  const fallbackInput =
    estimateTokenCount(input.prompt) +
    Math.ceil((input.historyChars ?? 0) / 4) +
    (input.attachedSourcesCount ?? 0) * 180;
  const fallbackOutput = Math.max(1, estimateTokenCount(input.responseText));

  const inputTokens = metaInput ?? fallbackInput;
  const outputTokens = metaOutput ?? fallbackOutput;
  const rawTotal = metaTotal ?? inputTokens + outputTokens;
  const totalTokens = input.isLocalOllama ? 0 : Math.max(1, rawTotal);

  const savedTokens =
    typeof input.savedTokens === 'number' && Number.isFinite(input.savedTokens)
      ? Math.max(0, Math.round(input.savedTokens))
      : 0;

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    savedTokens,
    modelId: input.modelId || 'gemini-2.5-flash',
    source:
      input.isLocalOllama
        ? 'local'
        : metaTotal !== null || (metaInput !== null && metaOutput !== null)
        ? 'gemini'
        : input.isOffline
        ? 'estimated'
        : 'estimated',
  };
}

export function applyTokenDeduction(
  state: WorkspaceTokenState,
  params: {
    usage: TokenUsageSummary;
    taskId?: string;
    taskTitle: string;
    mode?: TokenLedgerEntry['mode'];
    createdAt?: string;
  }
): WorkspaceTokenState {
  const safeState = createInitialTokenState(state);
  const charge = Math.max(0, Math.round(params.usage.totalTokens));
  const inputTokens = Math.max(0, Math.round(params.usage.inputTokens));
  const outputTokens = Math.max(0, Math.round(params.usage.outputTokens));
  const savedTokens = Math.max(0, Math.round(params.usage.savedTokens ?? 0));
  const nowIso = params.createdAt ?? new Date().toISOString();

  const nextEntry: TokenLedgerEntry = {
    id: `tok-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    taskId: params.taskId,
    taskTitle: (params.taskTitle || 'Orbit chat').trim().slice(0, 64),
    modelId: params.usage.modelId,
    mode: params.mode,
    inputTokens,
    outputTokens,
    totalTokens: charge,
    savedTokens,
    createdAt: nowIso,
  };

  return {
    ...safeState,
    balance: Math.max(0, safeState.balance - charge),
    totalUsed: safeState.totalUsed + charge,
    totalInputTokens: safeState.totalInputTokens + inputTokens,
    totalOutputTokens: safeState.totalOutputTokens + outputTokens,
    totalSaved: safeState.totalSaved + savedTokens,
    lastUpdatedAt: nowIso,
    history: [nextEntry, ...safeState.history].slice(0, MAX_TOKEN_LEDGER_ENTRIES),
  };
}

export function refillTokenBalance(
  state: WorkspaceTokenState,
  amount = DEFAULT_WORKSPACE_TOKEN_LIMIT
): WorkspaceTokenState {
  const safeState = createInitialTokenState(state);
  const addAmount = Math.max(1_000, Math.round(amount));
  const nextLimit = Math.max(safeState.monthlyLimit, safeState.balance + addAmount);
  return {
    ...safeState,
    balance: safeState.balance + addAmount,
    monthlyLimit: nextLimit,
    lastUpdatedAt: new Date().toISOString(),
  };
}

export function resetTokenAllowance(
  state: WorkspaceTokenState,
  allowance = DEFAULT_WORKSPACE_TOKEN_LIMIT
): WorkspaceTokenState {
  const safeState = createInitialTokenState(state);
  const cleanAllowance = Math.max(1_000, Math.round(allowance));
  return {
    ...safeState,
    balance: cleanAllowance,
    monthlyLimit: cleanAllowance,
    lastUpdatedAt: new Date().toISOString(),
  };
}

export function sanitizeTokenStateForStorage(
  raw: unknown
): WorkspaceTokenState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<WorkspaceTokenState>;
  const history = Array.isArray(candidate.history)
    ? candidate.history
        .filter(
          (entry): entry is TokenLedgerEntry =>
            Boolean(
              entry &&
                typeof entry === 'object' &&
                typeof entry.id === 'string' &&
                typeof entry.taskTitle === 'string' &&
                typeof entry.totalTokens === 'number'
            )
        )
        .slice(0, MAX_TOKEN_LEDGER_ENTRIES)
    : [];
  return createInitialTokenState({
    ...candidate,
    history,
  });
}
