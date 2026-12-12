import type { GoogleGenAI, GenerateContentResponse } from '@google/genai';
import type {
  ActiveArtifactPayload,
  AgentMode,
  AttachedDocumentPayload,
  ConversationHistoryTurn,
  ReasoningStep,
  SwarmSubAgent,
  TokenUsageSummary,
  ToolCallItem,
} from '../types/orbit.ts';
import type { OrbitEngineSettings } from '../types/orbitEngine.ts';
import { selectSwarmRoster } from '../utils/swarmRoster.ts';
import { isCasualConversationPrompt } from '../utils/agentEngine.ts';
import { shouldActivateAgentPlanning } from '../utils/orbitEngine.ts';
import { computeTurnTokenUsage } from '../utils/tokenSystem.ts';
import { ensureUniqueChatTitle } from '../utils/workspaceMemory.ts';
import { mapToolCallToSubStep } from '../utils/manusTimeline.ts';
import {
  buildGeminiRequestFromBody,
  extractThoughtAndTextFromResponse,
  type GeminiContentTurn,
} from './documentParser.ts';
import {
  executeOrbitWebFunctionCall,
  ORBIT_WEB_FUNCTION_DECLARATIONS,
} from './liveWebTools.ts';

export interface AgentStreamEvent {
  type: 'reasoning_update' | 'swarm_update' | 'tool_call' | 'text_delta' | 'result' | 'error';
  reasoningSteps?: ReasoningStep[];
  swarmAgents?: SwarmSubAgent[];
  toolCalls?: ToolCallItem[];
  delta?: string;
  payload?: Record<string, unknown>;
  error?: string;
}

function summarizeSpecialistText(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s*/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l.length > 15);
  const first = lines[0] || text.replace(/\s+/g, ' ').trim();
  if (!first) return 'Completed specialist analysis.';
  return first.length > 170 ? `${first.slice(0, 167)}...` : first;
}

function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return parsed.error.code
        ? `${parsed.error.message} (HTTP ${parsed.error.code})`
        : parsed.error.message;
    }
  } catch {
    // Plain text error
  }
  return raw.length > 160 ? `${raw.slice(0, 157)}...` : raw;
}

function summarizeFailoverReason(err: unknown): string {
  const raw = formatGeminiErrorMessage(err);
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(raw)) return 'quota limit reached';
  if (/503|UNAVAILABLE|high demand/i.test(raw)) return 'service busy';
  if (/timed out/i.test(raw)) return 'request timed out';
  if (/404|NOT_FOUND/i.test(raw)) return 'model unavailable';
  return 'temporary error';
}

function formatGroundingCitations(response: GenerateContentResponse): {
  links: string[];
  searchQueries: string[];
} {
  const metadata = response.candidates?.[0]?.groundingMetadata as
    | {
        webSearchQueries?: unknown[];
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      }
    | undefined;

  const queries = Array.isArray(metadata?.webSearchQueries)
    ? metadata!.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : [];

  const chunks = Array.isArray(metadata?.groundingChunks) ? metadata!.groundingChunks : [];
  const seenUrls = new Set<string>();
  const links: string[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    const rawTitle = chunk.web?.title?.trim();
    if (uri && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      const safeTitle = (rawTitle || uri).replace(/[\[\]]/g, '');
      links.push(`[${safeTitle}](${uri})`);
    } else if (!uri && rawTitle) {
      links.push(rawTitle);
    }
    if (links.length >= 6) break;
  }

  return { links, searchQueries: queries };
}

function isTransientOrUnsupportedGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|503|404|RESOURCE_EXHAUSTED|UNAVAILABLE|NOT_FOUND|quota|high demand|timed out|thinking|includeThoughts|tool|url_context|empty response/i.test(
    msg
  );
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`)),
        timeoutMs
      )
    ),
  ]);
}

interface UsageTotals {
  promptTokenCount: number;
  candidatesTokenCount: number;
  totalTokenCount: number;
}

function readResponseUsageMetadata(
  response: GenerateContentResponse | null | undefined
): UsageTotals {
  const raw = (
    response as unknown as {
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    } | null | undefined
  )?.usageMetadata;
  const promptTokenCount =
    typeof raw?.promptTokenCount === 'number' && raw.promptTokenCount > 0
      ? Math.round(raw.promptTokenCount)
      : 0;
  const candidatesTokenCount =
    typeof raw?.candidatesTokenCount === 'number' && raw.candidatesTokenCount > 0
      ? Math.round(raw.candidatesTokenCount)
      : 0;
  const totalTokenCount =
    typeof raw?.totalTokenCount === 'number' && raw.totalTokenCount > 0
      ? Math.round(raw.totalTokenCount)
      : promptTokenCount + candidatesTokenCount;
  return { promptTokenCount, candidatesTokenCount, totalTokenCount };
}

function addUsageTotals(acc: UsageTotals, delta: UsageTotals): UsageTotals {
  return {
    promptTokenCount: acc.promptTokenCount + delta.promptTokenCount,
    candidatesTokenCount: acc.candidatesTokenCount + delta.candidatesTokenCount,
    totalTokenCount: acc.totalTokenCount + delta.totalTokenCount,
  };
}

interface StreamedTurnResult {
  text: string;
  thoughtProcess?: string;
  functionCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }>;
  rawModelParts: Array<Record<string, unknown>>;
  response: GenerateContentResponse;
  usageTotals: UsageTotals;
}

async function consumeGeminiStreamRound(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: Array<Record<string, unknown>> | GeminiContentTurn[];
    config: Record<string, unknown>;
    timeoutMs: number;
    allowLiveTextDelta: boolean;
    onTextDelta?: (delta: string) => void;
  }
): Promise<StreamedTurnResult> {
  const { model, contents, config, timeoutMs, allowLiveTextDelta, onTextDelta } = params;
  const stream = await runWithTimeout(
    ai.models.generateContentStream({
      model,
      contents: contents as unknown as GeminiContentTurn[],
      config,
    }),
    timeoutMs,
    `Model ${model}`
  );

  const textChunks: string[] = [];
  const thoughtChunks: string[] = [];
  const functionCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> = [];
  const signatureOrCallParts: Array<Record<string, unknown>> = [];
  let lastChunk: GenerateContentResponse | null = null;
  let hasSeenFunctionCall = false;

  const deadline = Date.now() + timeoutMs;
  for await (const chunk of stream) {
    if (Date.now() > deadline) {
      throw new Error(`Model ${model} timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    lastChunk = chunk;
    const candidateParts = (chunk.candidates?.[0]?.content?.parts ?? []) as Array<
      Record<string, unknown>
    >;
    for (const part of candidateParts) {
      if (part.functionCall && typeof part.functionCall === 'object') {
        hasSeenFunctionCall = true;
        signatureOrCallParts.push(part);
        const fc = part.functionCall as {
          id?: string;
          name?: string;
          args?: Record<string, unknown>;
        };
        functionCalls.push({
          ...(fc.id ? { id: fc.id } : {}),
          name: fc.name,
          args: fc.args ?? {},
        });
      } else {
        if (part.thoughtSignature) {
          signatureOrCallParts.push(part);
        }
        if (typeof part.text === 'string' && part.text.length > 0) {
          if (part.thought) {
            thoughtChunks.push(part.text);
          } else {
            textChunks.push(part.text);
            if (allowLiveTextDelta && !hasSeenFunctionCall) {
              onTextDelta?.(part.text);
            }
          }
        }
      }
    }
  }

  const finalText = textChunks.join('').trim();
  const rawModelParts: Array<Record<string, unknown>> = [...signatureOrCallParts];
  if (finalText && rawModelParts.length === 0) {
    rawModelParts.push({ text: finalText });
  }
  const synthesizedResponse = (lastChunk ?? {}) as GenerateContentResponse;
  return {
    text: finalText,
    thoughtProcess: thoughtChunks.length > 0 ? thoughtChunks.join('').trim() : undefined,
    functionCalls,
    rawModelParts,
    response: synthesizedResponse,
    usageTotals: readResponseUsageMetadata(synthesizedResponse),
  };
}

async function runFunctionCallingWebLoop(
  ai: GoogleGenAI,
  params: {
    contents: GeminiContentTurn[];
    systemInstruction: string;
    includeThoughts: boolean;
    timeoutMs: number;
    requireStatutorySearch?: boolean;
    requireLedgerReconciliation?: boolean;
    onToolCalls?: (newCalls: ToolCallItem[]) => void;
    onTextDelta?: (delta: string) => void;
  }
): Promise<{
  response: GenerateContentResponse;
  usedModel: string;
  executedToolCalls: ToolCallItem[];
  citations: string[];
  finalText: string;
  finalThoughtProcess?: string;
  streamedLive: boolean;
  usageTotals: UsageTotals;
}> {
  const {
    contents,
    systemInstruction,
    includeThoughts,
    timeoutMs,
    requireStatutorySearch = false,
    requireLedgerReconciliation = false,
    onToolCalls,
    onTextDelta,
  } = params;
  const candidateConfigs: Array<{ model: string; withThoughts: boolean }> = [
    ...(includeThoughts ? [{ model: 'gemini-2.5-flash', withThoughts: true }] : []),
    { model: 'gemini-2.5-flash', withThoughts: false },
    { model: 'gemini-3.1-flash-lite', withThoughts: false },
    ...(includeThoughts ? [{ model: 'gemini-4-hydrogen', withThoughts: true }] : []),
    { model: 'gemini-4-hydrogen', withThoughts: false },
  ];

  let lastErr: unknown;
  for (const candidate of candidateConfigs) {
    try {
      const loopContents: Array<Record<string, unknown>> = contents.map((turn) => ({
        role: turn.role,
        parts: turn.parts,
      }));
      const executedToolCalls: ToolCallItem[] = [];
      const citationSet = new Set<string>();
      const calledToolNames = new Set<string>();
      const accumulatedThoughts: string[] = [];
      const config: Record<string, unknown> = {
        systemInstruction,
        tools: [{ functionDeclarations: ORBIT_WEB_FUNCTION_DECLARATIONS }],
        ...(candidate.withThoughts ? { thinkingConfig: { includeThoughts: true } } : {}),
      };

      let finalResponse: GenerateContentResponse | null = null;
      let finalText = '';
      let streamedLive = false;
      let verificationNudged = false;
      let loopUsageTotals: UsageTotals = {
        promptTokenCount: 0,
        candidatesTokenCount: 0,
        totalTokenCount: 0,
      };

      for (let round = 0; round < 10; round++) {
        const missingSearch = requireStatutorySearch && !calledToolNames.has('web_search');
        const missingLedger =
          requireLedgerReconciliation && !calledToolNames.has('reconcile_ledger');
        const canStreamLiveThisRound =
          (!missingSearch && !missingLedger) || verificationNudged;

        let streamedInRound = false;
        const turnResult = await consumeGeminiStreamRound(ai, {
          model: candidate.model,
          contents: loopContents,
          config,
          timeoutMs,
          allowLiveTextDelta: canStreamLiveThisRound && Boolean(onTextDelta),
          onTextDelta: (delta) => {
            streamedInRound = true;
            onTextDelta?.(delta);
          },
        });

        loopUsageTotals = addUsageTotals(loopUsageTotals, turnResult.usageTotals);
        if (turnResult.thoughtProcess) {
          accumulatedThoughts.push(turnResult.thoughtProcess);
        }

        if (turnResult.functionCalls.length === 0) {
          if ((missingSearch || missingLedger) && !verificationNudged) {
            verificationNudged = true;
            const missingRequirements: string[] = [];
            if (missingSearch) {
              missingRequirements.push(
                'call `web_search` (and `fetch_webpage` on relevant direct publisher articles if helpful) to verify current statutory tax rates, exemptions, and penalties'
              );
            }
            if (missingLedger) {
              missingRequirements.push(
                'call `reconcile_ledger` (and `calculate` for intermediate FX/tax math) with your categorized NGN line items so every summary total is deterministically verified'
              );
            }
            loopContents.push({
              role: 'model',
              parts:
                turnResult.rawModelParts.length > 0
                  ? turnResult.rawModelParts
                  : [{ text: turnResult.text || 'Draft check' }],
            });
            loopContents.push({
              role: 'user',
              parts: [
                {
                  text: `Verification required before delivering your final answer: please ${missingRequirements.join(
                    ' and '
                  )}, then write the complete verified report cleanly in sequence.`,
                },
              ],
            });
            continue;
          }

          if (!turnResult.text.trim()) {
            // Force a clean tool-less synthesis turn right below if the model stopped with empty text
            if (turnResult.rawModelParts.length > 0) {
              loopContents.push({ role: 'model', parts: turnResult.rawModelParts });
            }
            loopContents.push({
              role: 'user',
              parts: [
                {
                  text: 'Please output the complete, verified final report in full now using all gathered tool results.',
                },
              ],
            });
            break;
          }

          finalResponse = turnResult.response;
          finalText = turnResult.text;
          streamedLive = streamedInRound;
          break;
        }

        loopContents.push({
          role: 'model',
          parts:
            turnResult.rawModelParts.length > 0
              ? turnResult.rawModelParts
              : turnResult.functionCalls.map((fc) => ({
                  functionCall: {
                    ...(fc.id ? { id: fc.id } : {}),
                    name: fc.name,
                    args: fc.args ?? {},
                  },
                })),
        });

        const roundCalls: ToolCallItem[] = [];
        const responseParts: Array<Record<string, unknown>> = [];

        const execResults = await Promise.all(
          turnResult.functionCalls.map(async (fc) => {
            const t0 = Date.now();
            if (fc.name) calledToolNames.add(fc.name);
            const exec = await executeOrbitWebFunctionCall({
              name: fc.name,
              args: fc.args ?? {},
            });
            return { fc, exec, durationMs: `${Date.now() - t0}ms` };
          })
        );

        for (const item of execResults) {
          item.exec.citations.forEach((c) => citationSet.add(c));
          const tc: ToolCallItem = {
            id: `tc-fn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            toolName: item.exec.toolName,
            target: item.exec.target,
            status: 'completed',
            durationMs: item.durationMs,
            detail: item.exec.detail,
          };
          executedToolCalls.push(tc);
          roundCalls.push(tc);
          responseParts.push({
            functionResponse: {
              ...(item.fc.id ? { id: item.fc.id } : {}),
              name: item.fc.name || 'web_search',
              response: item.exec.responsePayload,
            },
          });
        }

        if (roundCalls.length > 0) {
          onToolCalls?.(roundCalls);
        }
        loopContents.push({ role: 'user', parts: responseParts });
      }

      if (!finalResponse || !finalText.trim()) {
        let streamedFinal = false;
        const turnResult = await consumeGeminiStreamRound(ai, {
          model: candidate.model,
          contents: loopContents,
          config: {
            systemInstruction,
            ...(candidate.withThoughts ? { thinkingConfig: { includeThoughts: true } } : {}),
          },
          timeoutMs,
          allowLiveTextDelta: Boolean(onTextDelta),
          onTextDelta: (delta) => {
            streamedFinal = true;
            onTextDelta?.(delta);
          },
        });
        loopUsageTotals = addUsageTotals(loopUsageTotals, turnResult.usageTotals);
        if (turnResult.thoughtProcess) {
          accumulatedThoughts.push(turnResult.thoughtProcess);
        }
        finalResponse = turnResult.response;
        finalText = turnResult.text;
        streamedLive = streamedFinal;
      }

      if (!finalText.trim()) {
        throw new Error(`Empty response from ${candidate.model}`);
      }

      return {
        response: finalResponse,
        usedModel: candidate.model,
        executedToolCalls,
        citations: Array.from(citationSet),
        finalText,
        finalThoughtProcess:
          accumulatedThoughts.length > 0 ? accumulatedThoughts.join('\n\n') : undefined,
        streamedLive,
        usageTotals: loopUsageTotals,
      };
    } catch (err) {
      lastErr = err;
      if (!isTransientOrUnsupportedGeminiError(err)) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 180));
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gemini tool execution unavailable');
}

export async function callGeminiWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: GeminiContentTurn[];
    systemInstruction: string;
    attachGoogleSearch: boolean;
    attachUrlContext?: boolean;
    includeThoughts?: boolean;
    timeoutMs?: number;
    preferFunctionTools?: boolean;
    requireStatutorySearch?: boolean;
    requireLedgerReconciliation?: boolean;
    onToolCalls?: (newCalls: ToolCallItem[]) => void;
    onTextDelta?: (delta: string) => void;
    onFailover?: (fromModel: string, toModel: string, reason: string) => void;
  }
): Promise<{
  response: GenerateContentResponse;
  usedModel: string;
  customToolCalls?: ToolCallItem[];
  customCitations?: string[];
  streamedText?: string;
  streamedThoughtProcess?: string;
  streamedLive?: boolean;
  usageTotals?: UsageTotals;
}> {
  const {
    contents,
    systemInstruction,
    attachGoogleSearch,
    attachUrlContext = false,
    includeThoughts = false,
    timeoutMs = 70_000,
    preferFunctionTools = false,
    requireStatutorySearch = false,
    requireLedgerReconciliation = false,
    onToolCalls,
    onTextDelta,
    onFailover,
  } = params;

  const tryFunctionTools = async () => {
    const fnLoop = await runFunctionCallingWebLoop(ai, {
      contents,
      systemInstruction,
      includeThoughts,
      timeoutMs,
      requireStatutorySearch,
      requireLedgerReconciliation,
      onToolCalls,
      onTextDelta,
    });
    return {
      response: fnLoop.response,
      usedModel: fnLoop.usedModel,
      customToolCalls: fnLoop.executedToolCalls,
      customCitations: fnLoop.citations,
      streamedText: fnLoop.finalText,
      streamedThoughtProcess: fnLoop.finalThoughtProcess,
      streamedLive: fnLoop.streamedLive,
      usageTotals: fnLoop.usageTotals,
    };
  };

  let lastErr: unknown;

  // Route directly to workspace Function Calling tools when deterministic FX, math, or ledger reconciliation is requested
  if (preferFunctionTools && (attachGoogleSearch || attachUrlContext)) {
    try {
      return await tryFunctionTools();
    } catch (err) {
      lastErr = err;
    }
  }

  const toolsList: Array<Record<string, unknown>> = [];
  if (attachGoogleSearch) toolsList.push({ googleSearch: {} });
  if (attachUrlContext) toolsList.push({ urlContext: {} });

  const baseConfig: Record<string, unknown> = { systemInstruction };
  const thoughtsConfig: Record<string, unknown> = includeThoughts
    ? { systemInstruction, thinkingConfig: { includeThoughts: true } }
    : baseConfig;
  const searchThoughtsConfig: Record<string, unknown> =
    toolsList.length > 0 ? { ...thoughtsConfig, tools: toolsList } : thoughtsConfig;
  const searchBaseConfig: Record<string, unknown> =
    toolsList.length > 0 ? { systemInstruction, tools: toolsList } : baseConfig;

  const searchAttempts: Array<{ model: string; config: Record<string, unknown> }> = [];
  if (toolsList.length > 0) {
    if (includeThoughts) {
      searchAttempts.push({ model: 'gemini-2.5-flash', config: searchThoughtsConfig });
    }
    searchAttempts.push({ model: 'gemini-2.5-flash', config: searchBaseConfig });
    if (attachUrlContext && attachGoogleSearch) {
      searchAttempts.push({
        model: 'gemini-2.5-flash',
        config: { systemInstruction, tools: [{ googleSearch: {} }] },
      });
    }
    searchAttempts.push({ model: 'gemini-3.1-flash-lite', config: searchBaseConfig });
    searchAttempts.push({ model: 'gemini-4-hydrogen', config: searchBaseConfig });
  }

  for (let i = 0; i < searchAttempts.length; i++) {
    const attempt = searchAttempts[i];
    try {
      const response = await runWithTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents,
          config: attempt.config,
        }),
        timeoutMs,
        `Model ${attempt.model}`
      );
      const extracted = extractThoughtAndTextFromResponse(response);
      if (!extracted.content.trim()) {
        throw new Error(`Empty response from ${attempt.model}`);
      }
      return {
        response,
        usedModel: attempt.model,
        usageTotals: readResponseUsageMetadata(response),
      };
    } catch (err) {
      lastErr = err;
      if (!isTransientOrUnsupportedGeminiError(err)) {
        throw err;
      }
      const nextAttempt = searchAttempts[i + 1];
      if (nextAttempt && nextAttempt.model !== attempt.model) {
        onFailover?.(attempt.model, nextAttempt.model, summarizeFailoverReason(err));
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  // If built-in Google Search grounding failed (e.g., 429 search quota or 503), execute real server-side Function Calling tools
  if (!preferFunctionTools && (attachGoogleSearch || attachUrlContext)) {
    try {
      return await tryFunctionTools();
    } catch (err) {
      lastErr = err;
    }
  }

  // Plain streaming model fallback chain (used when search isn't requested or after tool loop errors)
  const plainAttempts: Array<{ model: string; config: Record<string, unknown> }> = [
    ...(includeThoughts ? [{ model: 'gemini-2.5-flash', config: thoughtsConfig }] : []),
    { model: 'gemini-2.5-flash', config: baseConfig },
    { model: 'gemini-3.1-flash-lite', config: baseConfig },
    ...(includeThoughts ? [{ model: 'gemini-4-hydrogen', config: thoughtsConfig }] : []),
    { model: 'gemini-4-hydrogen', config: baseConfig },
  ];

  for (let i = 0; i < plainAttempts.length; i++) {
    const attempt = plainAttempts[i];
    try {
      let streamedLive = false;
      const turnResult = await consumeGeminiStreamRound(ai, {
        model: attempt.model,
        contents,
        config: attempt.config,
        timeoutMs,
        allowLiveTextDelta: Boolean(onTextDelta),
        onTextDelta: (delta) => {
          streamedLive = true;
          onTextDelta?.(delta);
        },
      });
      if (!turnResult.text.trim()) {
        throw new Error(`Empty response from ${attempt.model}`);
      }
      return {
        response: turnResult.response,
        usedModel: attempt.model,
        streamedText: turnResult.text,
        streamedThoughtProcess: turnResult.thoughtProcess,
        streamedLive,
        usageTotals: turnResult.usageTotals,
      };
    } catch (err) {
      lastErr = err;
      if (!isTransientOrUnsupportedGeminiError(err) && i > 0) {
        throw err;
      }
      if (i < plainAttempts.length - 1) {
        const nextModel = plainAttempts[i + 1].model;
        if (nextModel !== attempt.model) {
          onFailover?.(attempt.model, nextModel, summarizeFailoverReason(err));
        }
        await new Promise((r) => setTimeout(r, 180));
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gemini unavailable');
}

export async function runLiveAgentExecution(params: {
  ai: GoogleGenAI;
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
  initialToolCalls: ToolCallItem[];
  responseTone?: 'Concise' | 'Balanced' | 'Detailed';
  useTaskHistory?: boolean;
  recentTasksContext?: string;
  canvasRequested?: boolean;
  confirmExternalActions?: boolean;
  engineRoutingPreference?: OrbitEngineSettings['routingPreference'];
  executionMode?: 'chat' | 'agent';
  personalizationInstruction?: string;
  onEvent?: (event: AgentStreamEvent) => void;
}): Promise<{
  content: string;
  citations: string[];
  toolCalls: ToolCallItem[];
  swarmAgents?: SwarmSubAgent[];
  reasoningSteps: ReasoningStep[];
  reasoningSummary?: string;
  thoughtProcess?: string;
  thinkingSeconds?: number;
  usedModel: string;
  tokenUsage: TokenUsageSummary;
}> {
  const {
    ai,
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
    initialToolCalls,
    responseTone = 'Balanced',
    useTaskHistory = true,
    recentTasksContext,
    canvasRequested = false,
    confirmExternalActions = true,
    engineRoutingPreference = 'auto',
    executionMode,
    personalizationInstruction,
    onEvent,
  } = params;

  const startedAt = Date.now();
  const liveToolCalls: ToolCallItem[] = [...initialToolCalls];
  const reasoningSteps: ReasoningStep[] = [];
  let accumulatedUsageTotals: UsageTotals = {
    promptTokenCount: 0,
    candidatesTokenCount: 0,
    totalTokenCount: 0,
  };

  const hasToolsOrArtifactContext =
    attachedDocuments.length > 0 ||
    attachedSources.length > 0 ||
    Boolean(activeArtifact) ||
    Boolean(canvasRequested) ||
    Boolean(matchedWriteAppId) ||
    Boolean(liveAppContext.trim()) ||
    initialToolCalls.length > 0;

  const planningGate = shouldActivateAgentPlanning({
    prompt,
    mode,
    attachedFilesCount: Math.max(attachedDocuments.length, attachedSources.length),
    canvasRequested,
    hasActiveArtifact: Boolean(activeArtifact),
    matchedWriteApp: Boolean(matchedWriteAppId),
    hasLiveAppContext: Boolean(liveAppContext.trim()) || initialToolCalls.length > 0,
    routingPreference: engineRoutingPreference,
  });

  const isCasualChat =
    executionMode === 'chat' && !hasToolsOrArtifactContext && mode !== 'swarm' && mode !== 'research'
      ? true
      : executionMode === 'agent'
      ? false
      : (isCasualConversationPrompt(prompt) &&
          !hasToolsOrArtifactContext &&
          mode !== 'swarm' &&
          mode !== 'research') ||
        !planningGate.shouldPlan;

  const emitSteps = () => {
    onEvent?.({
      type: 'reasoning_update',
      reasoningSteps: reasoningSteps.map((s) => ({
        ...s,
        ...(s.subSteps ? { subSteps: [...s.subSteps] } : {}),
      })),
    });
  };

  if (!isCasualChat) {
    // Step 1: Context & history assembly
    const contextParts: string[] = [];
    if (useTaskHistory && history.length > 0) contextParts.push(`${history.length} prior turn(s)`);
    if (useTaskHistory && recentTasksContext) contextParts.push('recent task history');
    if (activeArtifact) contextParts.push(`active ${activeArtifact.kind} v${activeArtifact.version}`);
    const detailText = !useTaskHistory
      ? `Task history excluded by privacy setting · ${responseTone} style`
      : contextParts.length > 0
      ? `Loaded ${contextParts.join(' and ')} · ${responseTone} style`
      : `Single-turn prompt · ${responseTone} style`;

    reasoningSteps.push({
      id: 'rs-context',
      label: 'Planning & workspace context',
      detail: detailText,
      status: 'completed',
      subSteps: [
        {
          id: 'sub-plan-1',
          text: 'Breaking request into execution steps and preparing prompt context',
          toolLabel: 'Creating plan & loading context',
          toolKind: 'editor',
        },
        ...(contextParts.length > 0
          ? [
              {
                id: 'sub-plan-2',
                text: detailText,
              },
            ]
          : []),
      ],
    });
    emitSteps();
  }

  const baseReq = buildGeminiRequestFromBody({
    prompt,
    mode,
    history: useTaskHistory ? history : [],
    activeArtifact,
    attachedDocuments,
    attachedSources,
    connectedApps,
    webSearchEnabled,
    matchedWriteAppId,
    liveAppContext,
    responseTone,
    useTaskHistory,
    recentTasksContext,
    canvasRequested,
    executionMode: isCasualChat ? 'chat' : 'agent',
    personalizationInstruction,
  });

  // Step 2: Workspace file grounding (only when files were attached/mentioned)
  if (baseReq.readableDocNames.length > 0) {
    liveToolCalls.push({
      id: `tc-files-${Date.now()}`,
      toolName: 'workspace.read_file',
      target: baseReq.readableDocNames.join(', '),
      status: 'completed',
      durationMs: `${Math.max(4, Date.now() - startedAt)}ms`,
      detail: `Read ${baseReq.readableDocNames.length} attached file(s): ${baseReq.readableDocNames.join(', ')}`,
    });
    reasoningSteps.push({
      id: 'rs-files',
      label: 'Workspace file inspection',
      detail: `Read ${baseReq.readableDocNames.join(', ')}`,
      status: 'completed',
      subSteps: baseReq.readableDocNames.map((name, idx) => ({
        id: `sub-file-${idx}`,
        text: `Inspecting contents from ${name}`,
        toolLabel: `Reading ${name}`,
        toolKind: 'file',
      })),
    });
    onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
    emitSteps();
  } else if (attachedSources.length > 0) {
    reasoningSteps.push({
      id: 'rs-files',
      label: 'Workspace file inspection',
      detail: `Attached items (${attachedSources.join(', ')}) had no extractable content`,
      status: 'skipped',
      subSteps: [
        {
          id: 'sub-file-skip',
          text: `Checked ${attachedSources.join(', ')} — no extractable text payload found`,
        },
      ],
    });
    emitSteps();
  }

  // Step 3: Live connected app lookups if any happened
  if (initialToolCalls.length > 0) {
    reasoningSteps.push({
      id: 'rs-apps',
      label: 'Connected workspace app lookup',
      detail: initialToolCalls.map((t) => t.toolName).join(', '),
      status: 'completed',
      subSteps: initialToolCalls.map((tc, idx) => mapToolCallToSubStep(tc, idx)),
    });
    emitSteps();
  }

  // =========================================================================
  // Mode A: True Multi-Agent Specialist Swarm Execution
  // =========================================================================
  if (mode === 'swarm') {
    const rosterTemplates = selectSwarmRoster(prompt);
    const liveSwarm: SwarmSubAgent[] = rosterTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      role: t.role,
      badge: t.badge,
      focus: t.systemFocus,
      status: t.role === 'synthesizer' ? 'pending' : 'working',
      progressPercent: t.role === 'synthesizer' ? 0 : 15,
      currentActivity:
        t.role === 'synthesizer'
          ? 'Waiting for specialist analyses before synthesizing final response'
          : `Analyzing from ${t.badge.toLowerCase()} perspective...`,
      toolCallsCount: 0,
      sourcesFound: [],
    }));

    reasoningSteps.push({
      id: 'rs-swarm-specialists',
      label: 'Parallel specialist execution',
      detail: `${rosterTemplates.filter((r) => r.role !== 'synthesizer').length} sub-agents running concurrently`,
      status: 'running',
    });
    emitSteps();
    onEvent?.({
      type: 'swarm_update',
      swarmAgents: liveSwarm.map((a) => ({ ...a })),
    });

    const specialistTemplates = rosterTemplates.filter((r) => r.role !== 'synthesizer');
    const synthesizerTemplate =
      rosterTemplates.find((r) => r.role === 'synthesizer') ??
      rosterTemplates[rosterTemplates.length - 1];

    const allWebCitations = new Set<string>();
    const specialistReports: Array<{ name: string; badge: string; text: string }> = [];

    await Promise.all(
      specialistTemplates.map(async (spec, idx) => {
        if (idx > 0) {
          await new Promise((r) => setTimeout(r, idx * 250));
        }
        const specStart = Date.now();
        const specReq = buildGeminiRequestFromBody({
          prompt,
          mode,
          history: useTaskHistory ? history : [],
          activeArtifact,
          attachedDocuments,
          attachedSources,
          connectedApps,
          webSearchEnabled,
          matchedWriteAppId: null,
          liveAppContext,
          responseTone,
          useTaskHistory,
          recentTasksContext,
          canvasRequested,
          executionMode: 'agent',
          personalizationInstruction,
          specialistInstruction: `${spec.systemFocus} Produce a concise specialist memo (4–6 crisp bullet points) tailored strictly to your ${spec.badge} role. Use Google Search when verifying external pricing, dates, products, or benchmarks.`,
        });

        const useSearch = spec.allowWebSearch && specReq.shouldAttachSearchTool;
        const useUrlCtx = specReq.shouldAttachUrlContext;

        try {
          const {
            response,
            customToolCalls,
            customCitations,
            usageTotals: specUsageTotals,
          } = await callGeminiWithFallback(ai, {
            contents: specReq.contents,
            systemInstruction: specReq.systemInstruction,
            attachGoogleSearch: useSearch,
            attachUrlContext: useUrlCtx,
            includeThoughts: false,
            timeoutMs: 45_000,
            onToolCalls: (newCalls) => {
              liveToolCalls.push(...newCalls);
              onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
            },
          });
          if (specUsageTotals) {
            accumulatedUsageTotals = addUsageTotals(accumulatedUsageTotals, specUsageTotals);
          }

          const parsed = extractThoughtAndTextFromResponse(response);
          const grounding = formatGroundingCitations(response);
          grounding.links.forEach((c) => allWebCitations.add(c));
          customCitations?.forEach((c) => allWebCitations.add(c));

          const didSearch =
            useSearch &&
            (grounding.links.length > 0 ||
              grounding.searchQueries.length > 0 ||
              (customToolCalls?.length ?? 0) > 0);
          if (didSearch && (grounding.links.length > 0 || grounding.searchQueries.length > 0)) {
            liveToolCalls.push({
              id: `tc-web-${spec.id}-${Date.now()}`,
              toolName: 'google_search',
              target: grounding.searchQueries[0] || `${spec.name} web lookup`,
              status: 'completed',
              durationMs: `${Date.now() - specStart}ms`,
              detail:
                grounding.links.length > 0
                  ? `${spec.name} grounded across ${grounding.links.length} source(s)`
                  : `${spec.name} queried: ${grounding.searchQueries.join(', ')}`,
            });
            onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
          }

          if (useUrlCtx) {
            liveToolCalls.push({
              id: `tc-url-${spec.id}-${Date.now()}`,
              toolName: 'url_context',
              target: `${spec.name} URL inspection`,
              status: 'completed',
              durationMs: `${Date.now() - specStart}ms`,
              detail: `Inspected referenced URL content`,
            });
            onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
          }

          const realToolCount =
            (specReq.readableDocNames.length > 0 ? 1 : 0) +
            (didSearch ? 1 : 0) +
            (useUrlCtx ? 1 : 0);
          const specSources = Array.from(
            new Set([...specReq.readableDocNames, ...grounding.links])
          );
          const summary = summarizeSpecialistText(parsed.content);
          const durationMs = `${Date.now() - specStart}ms`;

          specialistReports.push({
            name: spec.name,
            badge: spec.badge,
            text: parsed.content,
          });

          const target = liveSwarm.find((a) => a.id === spec.id);
          if (target) {
            target.status = 'completed';
            target.progressPercent = 100;
            target.durationMs = durationMs;
            target.toolCallsCount = realToolCount;
            target.sourcesFound = specSources;
            target.outputSummary = summary;
            target.currentActivity = summary;
          }
        } catch (err) {
          const target = liveSwarm.find((a) => a.id === spec.id);
          const errText = formatGeminiErrorMessage(err);
          if (target) {
            target.status = 'failed';
            target.progressPercent = 100;
            target.durationMs = `${Date.now() - specStart}ms`;
            target.toolCallsCount = 0;
            target.outputSummary = `Error: ${errText}`;
            target.currentActivity = `Failed: ${errText}`;
          }
        }

        onEvent?.({
          type: 'swarm_update',
          swarmAgents: liveSwarm.map((a) => ({ ...a })),
        });
      })
    );

    const specStep = reasoningSteps.find((s) => s.id === 'rs-swarm-specialists');
    if (specStep) {
      const completedCount = liveSwarm.filter(
        (a) => a.role !== 'synthesizer' && a.status === 'completed'
      ).length;
      specStep.status = completedCount > 0 ? 'completed' : 'failed';
      specStep.detail = `${completedCount}/${specialistTemplates.length} specialist reports completed`;
    }

    // Phase 2: Lead Synthesizer
    const synthStart = Date.now();
    const synthEntry = liveSwarm.find((a) => a.id === synthesizerTemplate.id);
    if (synthEntry) {
      synthEntry.status = 'working';
      synthEntry.progressPercent = 45;
      synthEntry.currentActivity = `Integrating ${specialistReports.length} specialist report(s) into final deliverable`;
    }

    reasoningSteps.push({
      id: 'rs-swarm-synth',
      label: `${synthesizerTemplate.name} consensus`,
      detail: `Synthesizing ${specialistReports.length} specialist report(s)`,
      status: 'running',
    });
    emitSteps();
    onEvent?.({
      type: 'swarm_update',
      swarmAgents: liveSwarm.map((a) => ({ ...a })),
    });

    const webLinksList = Array.from(allWebCitations);
    const synthesisPrompt =
      specialistReports.length > 0
        ? [
            `Original user request:\n${prompt}`,
            '',
            'Specialist team reports:',
            ...specialistReports.map(
              (rep) => `### [${rep.name} · ${rep.badge}]\n${rep.text}`
            ),
            webLinksList.length > 0
              ? `\nVerified source links gathered:\n${webLinksList.map((l) => `- ${l}`).join('\n')}`
              : '',
            '',
            'Synthesize these specialist findings into one unified, well-structured final Markdown response for the user. Include a concise Sources section with clickable Markdown links when web sources were verified.',
          ]
            .filter(Boolean)
            .join('\n\n')
        : prompt;

    const synthReq = buildGeminiRequestFromBody({
      prompt: synthesisPrompt,
      mode,
      history: useTaskHistory ? history : [],
      activeArtifact,
      attachedDocuments,
      attachedSources,
      connectedApps,
      webSearchEnabled: webSearchEnabled && webLinksList.length === 0,
      matchedWriteAppId,
      liveAppContext,
      responseTone,
      useTaskHistory,
      recentTasksContext,
      canvasRequested,
      specialistInstruction: synthesizerTemplate.systemFocus,
    });

    const {
      response: synthResponse,
      usedModel,
      customToolCalls: synthToolCalls,
      customCitations: synthCustomCitations,
      streamedText: synthStreamedText,
      streamedThoughtProcess: synthStreamedThought,
      usageTotals: synthUsageTotals,
    } = await callGeminiWithFallback(ai, {
      contents: synthReq.contents,
      systemInstruction: synthReq.systemInstruction,
      attachGoogleSearch: true,
      attachUrlContext: synthReq.shouldAttachUrlContext,
      includeThoughts: true,
      preferFunctionTools: true,
      requireLedgerReconciliation:
        /\b(reconcil\w*|taxable\s*profit|allowable\s*deductions|disallowed\s*expenses|net\s*profit|ledger)\b/i.test(
          prompt
        ),
      onToolCalls: (newCalls) => {
        liveToolCalls.push(...newCalls);
        onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
      },
      onTextDelta: (delta) => {
        onEvent?.({ type: 'text_delta', delta });
      },
    });

    const synthGrounding = formatGroundingCitations(synthResponse);
    synthGrounding.links.forEach((c) => allWebCitations.add(c));
    synthCustomCitations?.forEach((c) => allWebCitations.add(c));
    if (synthGrounding.links.length > 0 || synthGrounding.searchQueries.length > 0) {
      liveToolCalls.push({
        id: `tc-synth-web-${Date.now()}`,
        toolName: 'google_search',
        target: synthGrounding.searchQueries[0] || 'Lead Synthesizer verification',
        status: 'completed',
        durationMs: `${Date.now() - synthStart}ms`,
        detail: `Verified ${synthGrounding.links.length} source(s) during synthesis`,
      });
      onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
    }

    const parsedFinal = extractThoughtAndTextFromResponse(synthResponse);
    const finalContent =
      synthStreamedText ||
      parsedFinal.content ||
      'Completed Specialist Swarm synthesis. Review the findings in the workspace.';

    const combinedCitations = Array.from(
      new Set([...baseReq.readableDocNames, ...Array.from(allWebCitations)])
    );

    if (synthEntry) {
      synthEntry.status = 'completed';
      synthEntry.progressPercent = 100;
      synthEntry.durationMs = `${Date.now() - synthStart}ms`;
      synthEntry.toolCallsCount =
        (synthGrounding.links.length > 0 ? 1 : 0) + (synthToolCalls?.length ?? 0);
      synthEntry.sourcesFound = combinedCitations;
      synthEntry.outputSummary = summarizeSpecialistText(finalContent);
      synthEntry.currentActivity = synthEntry.outputSummary;
    }

    const synthStep = reasoningSteps.find((s) => s.id === 'rs-swarm-synth');
    if (synthStep) {
      synthStep.status = 'completed';
      synthStep.detail = `Synthesized with ${usedModel}`;
    }

    emitSteps();
    onEvent?.({
      type: 'swarm_update',
      swarmAgents: liveSwarm.map((a) => ({ ...a })),
    });

    if (synthUsageTotals) {
      accumulatedUsageTotals = addUsageTotals(accumulatedUsageTotals, synthUsageTotals);
    }

    const thinkingSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const swarmTokenUsage = computeTurnTokenUsage({
      prompt,
      responseText: finalContent,
      historyChars: history.reduce((sum, h) => sum + h.content.length, 0),
      attachedSourcesCount: attachedSources.length,
      modelId: usedModel,
      usageMetadata:
        accumulatedUsageTotals.totalTokenCount > 0 ? accumulatedUsageTotals : null,
    });
    return {
      content: finalContent,
      citations: combinedCitations,
      toolCalls: liveToolCalls,
      swarmAgents: liveSwarm,
      reasoningSteps,
      reasoningSummary: `Executed ${specialistTemplates.length} parallel specialists + ${synthesizerTemplate.name} via Gemini (${usedModel})${
        liveToolCalls.length > 0
          ? ` with ${liveToolCalls.length} tool call(s)`
          : ' with 0 external tool calls'
      }.`,
      thoughtProcess: synthStreamedThought || parsedFinal.thoughtProcess,
      thinkingSeconds,
      usedModel,
      tokenUsage: swarmTokenUsage,
    };
  }

  // =========================================================================
  // Mode B: Standard Single-Agent Execution (agent / research / fast)
  // =========================================================================
  const needsFinancialOrMathTools =
    !isCasualChat &&
    /\b(cbn|central\s*bank|exchange\s*rate|fx\s*rate|reconcil\w*|ledger|tax|wht|vat|withholding|profit|deduction|invoice|bank\s+statement|calculate)\b/i.test(
      prompt
    );
  const requireStatutorySearch =
    !isCasualChat &&
    baseReq.shouldAttachSearchTool &&
    /\b(research|statute|legislation|regulation|firs|lirs|tax\s*act|tax\s*reform|vat\s*exempt|wht\s*rate)\b/i.test(
      prompt
    );
  const requireLedgerReconciliation =
    !isCasualChat &&
    baseReq.shouldAttachSearchTool &&
    /\b(reconcil\w*|adjusted\s+gross\s+revenue|allowable\s+deductions|disallowed\s+expenses|net\s+taxable\s+profit)\b/i.test(
      prompt
    );

  if (!isCasualChat) {
    if (baseReq.shouldAttachSearchTool || baseReq.shouldAttachUrlContext) {
      const initialWebSubSteps = [
        {
          id: 'sub-web-init',
          text: baseReq.shouldAttachUrlContext
            ? 'Fetching referenced page URLs and live web results'
            : needsFinancialOrMathTools
            ? 'Checking CBN exchange rates, tax statutes, and deterministic totals'
            : 'Searching live web sources for current information',
          toolLabel: baseReq.shouldAttachUrlContext
            ? 'Orbit is using the browser'
            : 'Orbit is searching the web',
          toolKind: (baseReq.shouldAttachUrlContext ? 'browser' : 'search') as
            | 'browser'
            | 'search',
        },
      ];
      reasoningSteps.push({
        id: 'rs-web-search',
        label: baseReq.shouldAttachUrlContext ? 'Web & URL grounding' : 'Web research & verification',
        detail: initialWebSubSteps[0].text,
        status: 'running',
        subSteps: initialWebSubSteps,
      });
    }

    reasoningSteps.push({
      id: 'rs-model',
      label: canvasRequested ? 'Synthesis & Canvas deliverable' : 'Analysis & response synthesis',
      detail: `Running ${mode} mode`,
      status: 'running',
      subSteps: [
        {
          id: 'sub-model-init',
          text: canvasRequested
            ? 'Drafting structured deliverable for Canvas and chat summary'
            : 'Synthesizing verified findings into a structured answer',
          toolLabel: canvasRequested ? 'Orbit is using the text editor' : undefined,
          toolKind: canvasRequested ? 'editor' : undefined,
        },
      ],
    });
    emitSteps();
  }

  const {
    response,
    usedModel,
    customToolCalls,
    customCitations,
    streamedText,
    streamedThoughtProcess,
    usageTotals: singleUsageTotals,
  } = await callGeminiWithFallback(ai, {
    contents: baseReq.contents,
    systemInstruction: baseReq.systemInstruction,
    attachGoogleSearch: isCasualChat ? false : baseReq.shouldAttachSearchTool,
    attachUrlContext: baseReq.shouldAttachUrlContext,
    includeThoughts: mode !== 'fast' && !isCasualChat,
    timeoutMs: 85_000,
    preferFunctionTools: needsFinancialOrMathTools,
    requireStatutorySearch,
    requireLedgerReconciliation,
    onToolCalls: (newCalls) => {
      liveToolCalls.push(...newCalls);
      const webStep = reasoningSteps.find((s) => s.id === 'rs-web-search');
      if (webStep) {
        const mapped = newCalls.map((tc, idx) =>
          mapToolCallToSubStep(tc, (webStep.subSteps?.length ?? 0) + idx)
        );
        webStep.subSteps = [...(webStep.subSteps ?? []), ...mapped];
        emitSteps();
      }
      onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
    },
    onFailover: (fromModel, toModel, reason) => {
      const targetStep =
        reasoningSteps.find((s) => s.status === 'running') ??
        reasoningSteps[reasoningSteps.length - 1];
      if (targetStep) {
        targetStep.subSteps = [
          ...(targetStep.subSteps ?? []),
          {
            id: `sub-failover-${Date.now()}`,
            text: `${fromModel} (${reason}) — failing over to ${toModel}`,
            toolLabel: `Orbit Engine failover → ${toModel}`,
            toolKind: 'failover',
          },
        ];
        emitSteps();
      }
    },
    onTextDelta: (delta) => {
      const webStep = reasoningSteps.find((s) => s.id === 'rs-web-search');
      if (webStep && webStep.status === 'running') {
        webStep.status = 'completed';
        emitSteps();
      }
      onEvent?.({ type: 'text_delta', delta });
    },
  });

  const parsed = extractThoughtAndTextFromResponse(response);
  const content =
    streamedText ||
    parsed.content ||
    'Completed your request. Review the details in the workspace.';

  const grounding = formatGroundingCitations(response);
  const allCustomCitations = customCitations ?? [];

  if (baseReq.shouldAttachSearchTool || baseReq.shouldAttachUrlContext) {
    const webStep = reasoningSteps.find((s) => s.id === 'rs-web-search');
    const didBuiltinSearch = grounding.links.length > 0 || grounding.searchQueries.length > 0;
    const didCustomTools = (customToolCalls?.length ?? 0) > 0;
    if (didBuiltinSearch) {
      const tc: ToolCallItem = {
        id: `tc-web-${Date.now()}`,
        toolName: 'google_search',
        target: grounding.searchQueries[0] || 'Web search',
        status: 'completed',
        durationMs: `${Date.now() - startedAt}ms`,
        detail:
          grounding.links.length > 0
            ? `Grounded answer across ${grounding.links.length} web source(s)`
            : `Executed search: ${grounding.searchQueries.join(', ')}`,
      };
      liveToolCalls.push(tc);
      if (webStep) {
        webStep.subSteps = [
          ...(webStep.subSteps ?? []).filter((s) => s.id !== 'sub-web-init'),
          mapToolCallToSubStep(tc, 0),
        ];
      }
    }
    if (baseReq.shouldAttachUrlContext && didBuiltinSearch) {
      const tc: ToolCallItem = {
        id: `tc-url-${Date.now()}`,
        toolName: 'url_context',
        target: 'Prompt URL context',
        status: 'completed',
        durationMs: `${Date.now() - startedAt}ms`,
        detail: 'Read referenced page context',
      };
      liveToolCalls.push(tc);
      if (webStep) {
        webStep.subSteps = [...(webStep.subSteps ?? []), mapToolCallToSubStep(tc, 1)];
      }
    }
    if (didBuiltinSearch || didCustomTools) {
      const totalSources = grounding.links.length + allCustomCitations.length;
      if (webStep) {
        webStep.status = 'completed';
        webStep.detail =
          totalSources > 0
            ? `Cited ${totalSources} live source(s)`
            : `Executed ${customToolCalls?.length ?? 1} live lookup(s)`;
      }
      onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
    } else if (webStep) {
      webStep.status = 'skipped';
      webStep.detail = 'Answered directly without external web citations';
    }
  }

  const modelStep = reasoningSteps.find((s) => s.id === 'rs-model');
  if (modelStep) {
    modelStep.status = 'completed';
    modelStep.detail = `Model: ${usedModel}`;
    modelStep.subSteps = [
      ...(modelStep.subSteps ?? []),
      {
        id: 'sub-model-done',
        text: `Generated structured response via ${usedModel}`,
        toolLabel: canvasRequested ? 'Updated Canvas deliverable' : undefined,
        toolKind: canvasRequested ? 'editor' : undefined,
      },
    ];
  }

  if (matchedWriteAppId) {
    reasoningSteps.push({
      id: 'rs-approval',
      label: confirmExternalActions
        ? 'External write confirmation gate'
        : 'Automatic external write dispatch',
      detail: confirmExternalActions
        ? 'Prepared action payload awaiting user approval'
        : 'Confirm external actions disabled — dispatching directly',
      status: 'completed',
      subSteps: [
        {
          id: 'sub-approval-1',
          text: confirmExternalActions
            ? 'Paused before external dispatch and generated confirmation card'
            : 'Dispatched external action directly per workspace policy',
          toolLabel: confirmExternalActions ? 'Awaiting user confirmation' : 'Dispatched action',
          toolKind: 'deliver',
        },
      ],
    });
  }

  if (!isCasualChat || reasoningSteps.length > 0) {
    emitSteps();
  }

  const citations = Array.from(
    new Set([...baseReq.readableDocNames, ...grounding.links, ...allCustomCitations])
  );
  const thinkingSeconds = isCasualChat
    ? undefined
    : Math.max(1, Math.round((Date.now() - startedAt) / 1000));
  if (singleUsageTotals) {
    accumulatedUsageTotals = addUsageTotals(accumulatedUsageTotals, singleUsageTotals);
  }
  const tokenUsage = computeTurnTokenUsage({
    prompt,
    responseText: content,
    historyChars: history.reduce((sum, h) => sum + h.content.length, 0),
    attachedSourcesCount: attachedSources.length,
    modelId: usedModel,
    usageMetadata:
      accumulatedUsageTotals.totalTokenCount > 0 ? accumulatedUsageTotals : null,
  });

  return {
    content,
    citations,
    toolCalls: liveToolCalls,
    reasoningSteps,
    reasoningSummary: isCasualChat
      ? undefined
      : `Executed with ${usedModel} (${mode} mode)${
          liveToolCalls.length > 0
            ? ` and ${liveToolCalls.length} tool call(s)`
            : ' with 0 external tool calls'
        }.`,
    thoughtProcess: streamedThoughtProcess || parsed.thoughtProcess,
    thinkingSeconds,
    usedModel,
    tokenUsage,
  };
}

export async function generateUniqueChatTitleWithAi(
  ai: GoogleGenAI,
  params: {
    prompt: string;
    responseContent: string;
    existingTaskTitles: string[];
  }
): Promise<{
  title: string;
  usageTokens: number;
}> {
  const existingTasks = params.existingTaskTitles.map((title) => ({ title }));
  const fallback = ensureUniqueChatTitle(
    params.prompt,
    existingTasks,
    undefined,
    params.prompt
  );
  const cleanPrompt = params.prompt.trim().slice(0, 600);
  const cleanResponse = params.responseContent.trim().slice(0, 800);
  if (!cleanPrompt) {
    return { title: fallback, usageTokens: 0 };
  }

  const avoidList = params.existingTaskTitles
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 18);

  const namingPrompt = [
    'Generate a single short, distinctive, scannable title (3 to 6 words, max 42 characters) for this conversation so the user can easily find it in their sidebar history.',
    'Rules:',
    '- Output ONLY the plain title text. No quotes, no markdown, no bullets, no trailing punctuation, no ellipses.',
    '- Do NOT start with verbs like "Output", "Generate", "Write", "Analyze", or "Create" unless essential.',
    '- Capture the specific subject/deliverable cleanly (e.g., "Autumn Leaf Pigments Explained", "2026 Enterprise AI Pricing Matrix", "Q3 Product Launch Roadmap").',
    avoidList.length > 0
      ? `- Do NOT match or closely duplicate any of these existing chat names:\n  ${avoidList.map((t) => `"${t}"`).join(', ')}`
      : '',
    '',
    `User prompt: ${cleanPrompt}`,
    cleanResponse ? `Assistant reply excerpt: ${cleanResponse}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await runWithTimeout(
      ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: namingPrompt }] }],
        config: {
          temperature: 0.35,
          maxOutputTokens: 32,
        },
      }),
      4_500,
      'Chat naming'
    );
    const extracted = extractThoughtAndTextFromResponse(res);
    const rawCandidate = extracted.content
      .split('\n')[0]
      .replace(/^["'“”‘’#*\-:\s]+|["'“”‘’.\u2026]+$/g, '')
      .trim();
    const usageMeta = readResponseUsageMetadata(res);
    const uniqueTitle = ensureUniqueChatTitle(
      rawCandidate || fallback,
      existingTasks,
      undefined,
      params.prompt
    );
    return {
      title: uniqueTitle,
      usageTokens: usageMeta.totalTokenCount,
    };
  } catch {
    return {
      title: fallback,
      usageTokens: 0,
    };
  }
}
