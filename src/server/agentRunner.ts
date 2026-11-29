import type { GoogleGenAI, GenerateContentResponse } from '@google/genai';
import type {
  ActiveArtifactPayload,
  AgentMode,
  AttachedDocumentPayload,
  ConversationHistoryTurn,
  ReasoningStep,
  SwarmSubAgent,
  ToolCallItem,
} from '../types/orbit.ts';
import { selectSwarmRoster } from '../utils/swarmRoster.ts';
import { isCasualConversationPrompt } from '../utils/agentEngine.ts';
import {
  buildGeminiRequestFromBody,
  extractThoughtAndTextFromResponse,
  type GeminiContentTurn,
} from './documentParser.ts';

export interface AgentStreamEvent {
  type: 'reasoning_update' | 'swarm_update' | 'tool_call' | 'result' | 'error';
  reasoningSteps?: ReasoningStep[];
  swarmAgents?: SwarmSubAgent[];
  toolCalls?: ToolCallItem[];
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

export async function callGeminiWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: GeminiContentTurn[];
    systemInstruction: string;
    attachGoogleSearch: boolean;
    attachUrlContext?: boolean;
    includeThoughts?: boolean;
    timeoutMs?: number;
  }
): Promise<{ response: GenerateContentResponse; usedModel: string }> {
  const {
    contents,
    systemInstruction,
    attachGoogleSearch,
    attachUrlContext = false,
    includeThoughts = false,
    timeoutMs = 28_000,
  } = params;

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

  const attempts: Array<{ model: string; config: Record<string, unknown> }> = [];
  if (toolsList.length > 0) {
    if (includeThoughts) {
      attempts.push({ model: 'gemini-4-hydrogen', config: searchThoughtsConfig });
    }
    attempts.push({ model: 'gemini-4-hydrogen', config: searchBaseConfig });
    if (attachUrlContext && attachGoogleSearch) {
      attempts.push({
        model: 'gemini-4-hydrogen',
        config: { systemInstruction, tools: [{ googleSearch: {} }] },
      });
    }
    attempts.push({ model: 'gemini-3.1-flash-lite', config: searchBaseConfig });
    attempts.push({ model: 'gemini-3.1-flash-lite', config: baseConfig });
  } else {
    if (includeThoughts) {
      attempts.push({ model: 'gemini-4-hydrogen', config: thoughtsConfig });
    }
    attempts.push({ model: 'gemini-4-hydrogen', config: baseConfig });
    attempts.push({ model: 'gemini-3.1-flash-lite', config: baseConfig });
  }

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: attempt.model,
          contents,
          config: attempt.config,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`Model ${attempt.model} timed out after ${Math.round(timeoutMs / 1000)}s`)),
            timeoutMs
          )
        ),
      ]);
      return { response, usedModel: attempt.model };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransientOrUnsupportedFeature =
        /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|high demand|timed out|thinking|includeThoughts|tool|url_context/i.test(
          msg
        );
      if (!isTransientOrUnsupportedFeature && i === attempts.length - 1) {
        throw err;
      }
      if (!isTransientOrUnsupportedFeature && i > 0 && toolsList.length === 0) {
        throw err;
      }
      if (i < attempts.length - 1) {
        await new Promise((r) => setTimeout(r, 450));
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
    onEvent,
  } = params;

  const startedAt = Date.now();
  const liveToolCalls: ToolCallItem[] = [...initialToolCalls];
  const reasoningSteps: ReasoningStep[] = [];

  const isCasualChat =
    isCasualConversationPrompt(prompt) &&
    attachedDocuments.length === 0 &&
    attachedSources.length === 0 &&
    !activeArtifact &&
    !canvasRequested &&
    !matchedWriteAppId &&
    !liveAppContext.trim() &&
    initialToolCalls.length === 0 &&
    mode !== 'swarm' &&
    mode !== 'research';

  const emitSteps = () => {
    onEvent?.({
      type: 'reasoning_update',
      reasoningSteps: reasoningSteps.map((s) => ({ ...s })),
    });
  };

  if (!isCasualChat) {
    // Step 1: Context & history assembly
    const contextParts: string[] = [];
    if (useTaskHistory && history.length > 0) contextParts.push(`${history.length} prior turn(s)`);
    if (useTaskHistory && recentTasksContext) contextParts.push('recent task history');
    if (activeArtifact) contextParts.push(`active ${activeArtifact.kind} v${activeArtifact.version}`);
    reasoningSteps.push({
      id: 'rs-context',
      label: 'Context & conversation assembly',
      detail: !useTaskHistory
        ? `Task history excluded by privacy setting · ${responseTone} style`
        : contextParts.length > 0
        ? `Loaded ${contextParts.join(' and ')} · ${responseTone} style`
        : `Single-turn prompt · ${responseTone} style`,
      status: 'completed',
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
    });
    onEvent?.({ type: 'tool_call', toolCalls: [...liveToolCalls] });
    emitSteps();
  } else if (attachedSources.length > 0) {
    reasoningSteps.push({
      id: 'rs-files',
      label: 'Workspace file inspection',
      detail: `Attached items (${attachedSources.join(', ')}) had no extractable content`,
      status: 'skipped',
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
          specialistInstruction: `${spec.systemFocus} Produce a concise specialist memo (4–6 crisp bullet points) tailored strictly to your ${spec.badge} role. Use Google Search when verifying external pricing, dates, products, or benchmarks.`,
        });

        const useSearch = spec.allowWebSearch && specReq.shouldAttachSearchTool;
        const useUrlCtx = specReq.shouldAttachUrlContext;

        try {
          const { response } = await callGeminiWithFallback(ai, {
            contents: specReq.contents,
            systemInstruction: specReq.systemInstruction,
            attachGoogleSearch: useSearch,
            attachUrlContext: useUrlCtx,
            includeThoughts: false,
            timeoutMs: 18_000,
          });

          const parsed = extractThoughtAndTextFromResponse(response);
          const grounding = formatGroundingCitations(response);
          grounding.links.forEach((c) => allWebCitations.add(c));

          const didSearch =
            useSearch && (grounding.links.length > 0 || grounding.searchQueries.length > 0);
          if (didSearch) {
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

    const { response: synthResponse, usedModel } = await callGeminiWithFallback(ai, {
      contents: synthReq.contents,
      systemInstruction: synthReq.systemInstruction,
      attachGoogleSearch: webSearchEnabled && webLinksList.length === 0,
      attachUrlContext: synthReq.shouldAttachUrlContext,
      includeThoughts: true,
    });

    const synthGrounding = formatGroundingCitations(synthResponse);
    synthGrounding.links.forEach((c) => allWebCitations.add(c));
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
      parsedFinal.content ||
      'Completed Specialist Swarm synthesis. Review the findings in the workspace.';

    const combinedCitations = Array.from(
      new Set([...baseReq.readableDocNames, ...Array.from(allWebCitations)])
    );

    if (synthEntry) {
      synthEntry.status = 'completed';
      synthEntry.progressPercent = 100;
      synthEntry.durationMs = `${Date.now() - synthStart}ms`;
      synthEntry.toolCallsCount = synthGrounding.links.length > 0 ? 1 : 0;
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

    const thinkingSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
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
      thoughtProcess: parsedFinal.thoughtProcess,
      thinkingSeconds,
      usedModel,
    };
  }

  // =========================================================================
  // Mode B: Standard Single-Agent Execution (agent / research / fast)
  // =========================================================================
  if (!isCasualChat) {
    if (baseReq.shouldAttachSearchTool || baseReq.shouldAttachUrlContext) {
      reasoningSteps.push({
        id: 'rs-web-search',
        label: baseReq.shouldAttachUrlContext ? 'Web & URL grounding' : 'Web search grounding',
        detail: baseReq.shouldAttachUrlContext
          ? 'Fetching live URL context and web search results'
          : 'Checking live web sources via Google Search',
        status: 'running',
      });
    }

    reasoningSteps.push({
      id: 'rs-model',
      label: 'Gemini response synthesis',
      detail: `Running ${mode} mode`,
      status: 'running',
    });
    emitSteps();
  }

  const { response, usedModel } = await callGeminiWithFallback(ai, {
    contents: baseReq.contents,
    systemInstruction: baseReq.systemInstruction,
    attachGoogleSearch: baseReq.shouldAttachSearchTool,
    attachUrlContext: baseReq.shouldAttachUrlContext,
    includeThoughts: mode !== 'fast' && !isCasualChat,
  });

  const parsed = extractThoughtAndTextFromResponse(response);
  const content =
    parsed.content || 'Completed your request. Review the details in the workspace.';

  const grounding = formatGroundingCitations(response);

  if (baseReq.shouldAttachSearchTool || baseReq.shouldAttachUrlContext) {
    const webStep = reasoningSteps.find((s) => s.id === 'rs-web-search');
    const didSearch = grounding.links.length > 0 || grounding.searchQueries.length > 0;
    if (didSearch) {
      liveToolCalls.push({
        id: `tc-web-${Date.now()}`,
        toolName: 'google_search',
        target: grounding.searchQueries[0] || 'Web search',
        status: 'completed',
        durationMs: `${Date.now() - startedAt}ms`,
        detail:
          grounding.links.length > 0
            ? `Grounded answer across ${grounding.links.length} web source(s)`
            : `Executed search: ${grounding.searchQueries.join(', ')}`,
      });
    }
    if (baseReq.shouldAttachUrlContext) {
      liveToolCalls.push({
        id: `tc-url-${Date.now()}`,
        toolName: 'url_context',
        target: 'Prompt URL context',
        status: 'completed',
        durationMs: `${Date.now() - startedAt}ms`,
        detail: 'Read referenced page context',
      });
    }
    if (didSearch || baseReq.shouldAttachUrlContext) {
      if (webStep) {
        webStep.status = 'completed';
        webStep.detail =
          grounding.links.length > 0
            ? `Cited ${grounding.links.length} web source(s)`
            : 'Processed live web grounding';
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
    });
  }

  if (!isCasualChat || reasoningSteps.length > 0) {
    emitSteps();
  }

  const citations = Array.from(new Set([...baseReq.readableDocNames, ...grounding.links]));
  const thinkingSeconds = isCasualChat
    ? undefined
    : Math.max(1, Math.round((Date.now() - startedAt) / 1000));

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
    thoughtProcess: parsed.thoughtProcess,
    thinkingSeconds,
    usedModel,
  };
}
