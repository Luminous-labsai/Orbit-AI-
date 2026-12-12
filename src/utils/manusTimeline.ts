import type {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  ChatMessage,
  PhaseToolKind,
  ReasoningStep,
  ReasoningSubStep,
  ToolCallItem,
} from '../types/orbit.ts';

export interface ExecutionPhase extends ReasoningStep {
  subSteps: ReasoningSubStep[];
  isDelivery?: boolean;
}

export interface DeliverableCardItem {
  id: string;
  title: string;
  subtitle: string;
  kind: 'canvas' | 'url' | 'file' | 'markdown';
  artifactId?: string;
  url?: string;
  sourceName?: string;
  extension?: 'PDF' | 'DOCX' | 'XLSX' | 'Other';
  thumbnailUrl?: string;
}

export interface TaskProgressChecklistItem {
  id: string;
  label: string;
  status: 'completed' | 'active' | 'pending' | 'failed';
}

export interface TaskProgressSummary {
  visible: boolean;
  phases: TaskProgressChecklistItem[];
  currentStepNumber: number;
  totalSteps: number;
  currentLabel: string;
  isRunning: boolean;
  isPaused: boolean;
  isFailed: boolean;
  isCompleted: boolean;
  hasArtifact: boolean;
  artifactTitle?: string;
}

export function deriveIntroNarration(params: {
  prompt: string;
  mode: AgentMode;
  attachedSources: string[];
  canvasMode?: boolean;
  isCasual?: boolean;
}): string | undefined {
  if (params.isCasual) return undefined;
  const { prompt, mode, attachedSources, canvasMode } = params;
  const clean = prompt.trim();
  const hasSources = attachedSources.length > 0;
  const sourceNote = hasSources
    ? ` using ${attachedSources.slice(0, 2).join(' and ')}${
        attachedSources.length > 2 ? ` (+${attachedSources.length - 2} more)` : ''
      }`
    : '';

  if (mode === 'swarm') {
    return `I'll coordinate a specialist swarm to analyze your request${sourceNote} and synthesize a structured deliverable. Let me start by planning the workstreams and gathering context.`;
  }
  if (mode === 'research') {
    return `I'll conduct deep research on this topic${sourceNote}, verify key findings across live sources, and organize the insights clearly. Let me begin by breaking the task into sequential steps.`;
  }
  if (canvasMode || /\b(canvas|deck|slide|webpage|html|report|matrix)\b/i.test(clean)) {
    return `I'll gather the relevant details${sourceNote} and build a structured deliverable directly for you. Let me start by outlining the execution plan and inspecting context.`;
  }
  if (hasSources) {
    return `I'll inspect ${attachedSources[0]} and prepare a thorough response tailored to your prompt. Let me start by reading the context and mapping the steps.`;
  }
  return `I'll work through your request step by step, verify relevant details, and organize the final output clearly. Let me start by planning the approach.`;
}

export function mapToolCallToSubStep(tc: ToolCallItem, index: number): ReasoningSubStep {
  const lowerTool = tc.toolName.toLowerCase();
  let toolKind: PhaseToolKind = 'command';
  let toolLabel = `Orbit is running ${tc.toolName}`;

  if (lowerTool.includes('search')) {
    toolKind = 'search';
    toolLabel = 'Orbit is searching the web';
  } else if (lowerTool.includes('url') || lowerTool.includes('fetch_webpage') || lowerTool.includes('browser')) {
    toolKind = 'browser';
    toolLabel = 'Orbit is using the browser';
  } else if (lowerTool.includes('read_file') || lowerTool.includes('workspace.read')) {
    toolKind = 'file';
    toolLabel = tc.target ? `Reading ${tc.target}` : 'Reading workspace file';
  } else if (lowerTool.includes('reconcil') || lowerTool.includes('calculate') || lowerTool.includes('fx') || lowerTool.includes('cbn')) {
    toolKind = 'command';
    toolLabel = `Running ${tc.toolName.replace(/_/g, ' ')}`;
  } else if (lowerTool.includes('failover') || lowerTool.includes('fallback')) {
    toolKind = 'failover';
    toolLabel = 'Switching to backup provider';
  }

  return {
    id: `sub-tc-${tc.id || index}`,
    text: tc.detail || `${tc.toolName}: ${tc.target}`,
    toolLabel,
    toolKind,
    badge: tc.durationMs || undefined,
  };
}

export function isNonCasualMessage(msg: ChatMessage): boolean {
  if (msg.role !== 'assistant') return false;
  if (msg.executionMode === 'chat') return false;
  return Boolean(
    msg.introNarration ||
      (msg.reasoningSteps && msg.reasoningSteps.length > 0) ||
      (msg.toolCalls && msg.toolCalls.length > 0) ||
      (msg.swarmAgents && msg.swarmAgents.length > 0) ||
      msg.artifactId ||
      msg.approval ||
      (msg.citations && msg.citations.length > 0)
  );
}

export function buildExecutionPhases(msg: ChatMessage): {
  phases: ExecutionPhase[];
  deliveryPhase: ExecutionPhase | null;
} {
  if (!isNonCasualMessage(msg)) {
    return { phases: [], deliveryPhase: null };
  }

  const rawSteps = msg.reasoningSteps ?? [];
  const toolCalls = msg.toolCalls ?? [];
  const attachedSources = msg.attachedSources ?? [];

  const synthesizedFromLegacy = (): ExecutionPhase[] => {
    const fallbackPhases: ExecutionPhase[] = [];
    fallbackPhases.push({
      id: `${msg.id}-plan`,
      label: 'Request analysis & workspace planning',
      status: msg.isStreaming && toolCalls.length === 0 ? 'running' : 'completed',
      subSteps: [
        {
          id: `${msg.id}-plan-sub`,
          text:
            msg.reasoningSummary ||
            'Structured execution plan and assembled conversation context',
          toolLabel: msg.artifactId ? 'Editing workspace deliverable' : undefined,
          toolKind: msg.artifactId ? 'editor' : undefined,
        },
      ],
    });
    if (toolCalls.length > 0) {
      fallbackPhases.push({
        id: `${msg.id}-tools`,
        label: 'Source lookup & tool verification',
        status: 'completed',
        subSteps: toolCalls.map((tc, idx) => mapToolCallToSubStep(tc, idx)),
      });
    }
    return fallbackPhases;
  };

  let phases: ExecutionPhase[] =
    rawSteps.length > 0
      ? rawSteps.map((step) => {
          const existingSubSteps =
            Array.isArray(step.subSteps) && step.subSteps.length > 0
              ? step.subSteps
              : synthesizeSubStepsForStep(step, msg, toolCalls, attachedSources);
          return {
            ...step,
            subSteps: existingSubSteps,
            isDelivery: step.id === 'rs-deliver' || /deliver\s+final\s+results/i.test(step.label),
          };
        })
      : synthesizedFromLegacy();

  // Extract explicit delivery phase if present so it renders at the very bottom below deliverables
  let deliveryPhase = phases.find((p) => p.isDelivery) ?? null;
  phases = phases.filter((p) => !p.isDelivery);

  if (!msg.isStreaming && phases.length > 0 && !deliveryPhase) {
    const failed = phases.some((p) => p.status === 'failed');
    deliveryPhase = {
      id: `${msg.id}-deliver`,
      label: 'Deliver final results to user',
      status: failed ? 'failed' : 'completed',
      isDelivery: true,
      subSteps: [
        {
          id: `${msg.id}-deliver-sub-1`,
          text: msg.artifactId
            ? 'Packaged structured findings and attached interactive Canvas deliverable'
            : 'Verified final response and formatted output for the chat workspace',
          toolLabel: msg.artifactId ? 'Delivered Canvas artifact' : 'Final response delivered',
          toolKind: 'deliver',
        },
      ],
    };
  }

  return { phases, deliveryPhase };
}

function synthesizeSubStepsForStep(
  step: ReasoningStep,
  msg: ChatMessage,
  toolCalls: ToolCallItem[],
  attachedSources: string[]
): ReasoningSubStep[] {
  const lower = step.label.toLowerCase();
  const detailText = step.detail?.trim();

  if (lower.includes('search') || lower.includes('web') || lower.includes('url')) {
    const webTools = toolCalls.filter((t) => {
      const n = t.toolName.toLowerCase();
      return (
        n.includes('search') ||
        n.includes('url') ||
        n.includes('fetch') ||
        n.includes('cbn') ||
        n.includes('reconcil') ||
        n.includes('calculate')
      );
    });
    if (webTools.length > 0) {
      return webTools.map((tc, idx) => mapToolCallToSubStep(tc, idx));
    }
    return [
      {
        id: `${step.id}-sub-1`,
        text: detailText || 'Querying live web sources and verifying facts',
        toolLabel:
          step.status === 'skipped'
            ? undefined
            : lower.includes('url')
            ? 'Orbit is using the browser'
            : 'Orbit is searching the web',
        toolKind: lower.includes('url') ? 'browser' : 'search',
      },
    ];
  }

  if (lower.includes('file') || lower.includes('document')) {
    const fileTools = toolCalls.filter((t) => t.toolName.toLowerCase().includes('read'));
    if (fileTools.length > 0) {
      return fileTools.map((tc, idx) => mapToolCallToSubStep(tc, idx));
    }
    return [
      {
        id: `${step.id}-sub-1`,
        text: detailText || 'Inspecting attached workspace files',
        toolLabel:
          attachedSources.length > 0
            ? `Reading ${attachedSources[0]}`
            : 'Reading workspace files',
        toolKind: 'file',
      },
    ];
  }

  if (lower.includes('swarm') || lower.includes('specialist')) {
    const agents = msg.swarmAgents ?? [];
    if (agents.length > 0) {
      return agents.map((a) => ({
        id: `${step.id}-sub-${a.id}`,
        text: `${a.name} (${a.badge}): ${a.outputSummary || a.currentActivity}`,
        toolLabel: `${a.badge} · ${a.progressPercent}%`,
        toolKind: 'command' as const,
      }));
    }
  }

  if (lower.includes('approval') || lower.includes('external') || lower.includes('dispatch')) {
    return [
      {
        id: `${step.id}-sub-1`,
        text: detailText || 'Checking workspace approval policy before external write',
        toolLabel: msg.approval
          ? `${msg.approval.integrationName} · ${msg.approval.status}`
          : 'Approval gate check',
        toolKind: 'deliver',
      },
    ];
  }

  if (lower.includes('design') || lower.includes('image') || lower.includes('poster') || lower.includes('artwork')) {
    return [
      {
        id: `${step.id}-sub-1`,
        text: detailText || 'Composing multi-layer artwork and rendering in Design View',
        toolLabel: 'Design View · Generating artwork',
        toolKind: 'editor',
      },
    ];
  }

  if (lower.includes('synthesis') || lower.includes('gemini') || lower.includes('artifact') || lower.includes('canvas')) {
    const hasArtifact = Boolean(msg.artifactId);
    return [
      {
        id: `${step.id}-sub-1`,
        text: detailText || 'Synthesizing structured findings and drafting final output',
        toolLabel: hasArtifact ? 'Orbit is using the text editor' : undefined,
        toolKind: hasArtifact ? 'editor' : undefined,
      },
    ];
  }

  return [
    {
      id: `${step.id}-sub-1`,
      text: detailText || step.label,
      toolLabel: lower.includes('context') ? 'Creating plan & loading context' : undefined,
      toolKind: lower.includes('context') ? 'editor' : undefined,
    },
  ];
}

export function isPhaseExpandedByDefault(params: {
  phase: ExecutionPhase;
  allPhases: ExecutionPhase[];
  isStreaming: boolean;
  userOverride?: boolean;
}): boolean {
  const { phase, allPhases, isStreaming, userOverride } = params;
  if (typeof userOverride === 'boolean') {
    return userOverride;
  }
  if (!isStreaming) {
    // Critical Manus behavior: once done, all phases auto-collapse cleanly!
    return false;
  }
  // While streaming: auto-expand only the latest currently running phase (or last phase)
  const runningPhases = allPhases.filter((p) => p.status === 'running');
  if (runningPhases.length > 0) {
    return runningPhases[runningPhases.length - 1].id === phase.id;
  }
  if (allPhases.length > 0) {
    return allPhases[allPhases.length - 1].id === phase.id;
  }
  return false;
}

export function buildDeliverableCards(params: {
  message: ChatMessage;
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
}): {
  featuredCard: DeliverableCardItem | null;
  gridCards: DeliverableCardItem[];
} {
  const { message, artifactsById, activeArtifact } = params;
  const msgArtifact = message.artifactId
    ? artifactsById[message.artifactId] ?? activeArtifact
    : null;

  const featuredCard: DeliverableCardItem | null =
    message.artifactId && msgArtifact
      ? {
          id: `deliv-artifact-${msgArtifact.id}`,
          title: msgArtifact.title,
          subtitle:
            msgArtifact.kind === 'image'
              ? `Design · v${msgArtifact.version} · ${msgArtifact.aspectRatio ?? '1:1'} · Design View`
              : `${
                  msgArtifact.kind.charAt(0).toUpperCase() + msgArtifact.kind.slice(1)
                } · v${msgArtifact.version} · Interactive Canvas`,
          kind: 'canvas',
          artifactId: msgArtifact.id,
          ...(msgArtifact.kind === 'image' && msgArtifact.imageUrl
            ? { thumbnailUrl: msgArtifact.imageUrl }
            : {}),
        }
      : null;

  const gridCards: DeliverableCardItem[] = [];
  const citations = message.citations ?? [];

  for (let i = 0; i < citations.length && gridCards.length < 3; i++) {
    const raw = citations[i];
    const mdMatch = raw.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdMatch) {
      let host = 'Web source';
      try {
        host = new URL(mdMatch[2]).hostname.replace(/^www\./, '');
      } catch {
        // ignore URL parse failure
      }
      gridCards.push({
        id: `deliv-url-${i}`,
        title: mdMatch[1],
        subtitle: host,
        kind: 'url',
        url: mdMatch[2],
      });
    } else {
      const lower = raw.toLowerCase();
      const extension: DeliverableCardItem['extension'] = lower.endsWith('.pdf')
        ? 'PDF'
        : lower.endsWith('.docx') || lower.endsWith('.doc')
        ? 'DOCX'
        : lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
        ? 'XLSX'
        : 'Other';
      gridCards.push({
        id: `deliv-file-${i}`,
        title: raw,
        subtitle: 'Workspace source',
        kind: 'file',
        sourceName: raw,
        extension,
      });
    }
  }

  // When a substantive report exists without external citations but has an artifact or structured markdown,
  // offer a clean Markdown report card alongside "View all files in this task".
  if (
    !message.isStreaming &&
    (featuredCard || gridCards.length > 0) &&
    message.content.trim().length > 180
  ) {
    const byteSize = message.content.length;
    const sizeLabel =
      byteSize >= 1024 ? `${(byteSize / 1024).toFixed(2)} KB` : `${byteSize} B`;
    gridCards.unshift({
      id: `deliv-md-${message.id}`,
      title: msgArtifact?.title ? `${msgArtifact.title} Summary` : 'Report Summary',
      subtitle: `Markdown · ${sizeLabel}`,
      kind: 'markdown',
    });
  }

  return {
    featuredCard,
    gridCards: gridCards.slice(0, 3),
  };
}

export function buildTaskProgressSummary(params: {
  messages: ChatMessage[];
  activeTask: ActiveWorkspaceTask;
  activeArtifact: ArtifactItem | null;
  isRunning: boolean;
  isPaused: boolean;
}): TaskProgressSummary {
  const { messages, activeTask, activeArtifact, isRunning, isPaused } = params;
  const latestAssistant = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant');

  if (!latestAssistant || !isNonCasualMessage(latestAssistant)) {
    return {
      visible: false,
      phases: [],
      currentStepNumber: 0,
      totalSteps: 0,
      currentLabel: '',
      isRunning: false,
      isPaused: false,
      isFailed: false,
      isCompleted: false,
      hasArtifact: false,
    };
  }

  const { phases, deliveryPhase } = buildExecutionPhases(latestAssistant);
  const combined: TaskProgressChecklistItem[] = phases.map((p) => ({
    id: p.id,
    label: p.label,
    status:
      p.status === 'running'
        ? 'active'
        : p.status === 'failed'
        ? 'failed'
        : 'completed',
  }));

  if (deliveryPhase) {
    combined.push({
      id: deliveryPhase.id,
      label: deliveryPhase.label,
      status: deliveryPhase.status === 'failed' ? 'failed' : 'completed',
    });
  } else if (isRunning) {
    combined.push({
      id: 'phase-deliver-pending',
      label: 'Deliver final results to user',
      status: 'pending',
    });
  }

  // Fallback cleanly if phases are momentarily empty at tick 0 of a non-casual run
  const effectiveList: TaskProgressChecklistItem[] =
    combined.length > 0
      ? combined
      : activeTask.steps.map((s) => ({
          id: s.id,
          label: s.label,
          status: s.status,
        }));

  if (effectiveList.length === 0) {
    return {
      visible: false,
      phases: [],
      currentStepNumber: 0,
      totalSteps: 0,
      currentLabel: '',
      isRunning: false,
      isPaused: false,
      isFailed: false,
      isCompleted: false,
      hasArtifact: false,
    };
  }

  const normalizedList: TaskProgressChecklistItem[] =
    !isRunning &&
    !latestAssistant.isStreaming &&
    /^Orbit could not reach/i.test(latestAssistant.content.trim())
      ? effectiveList.map((p) =>
          p.status === 'active' ? { ...p, status: 'failed' } : p
        )
      : effectiveList;

  const isFailed =
    !isRunning &&
    !latestAssistant.isStreaming &&
    (normalizedList.some((p) => p.status === 'failed') ||
      /^Orbit could not reach/i.test(latestAssistant.content.trim()));

  const totalSteps = normalizedList.length;
  const activeIdx = normalizedList.findIndex((p) => p.status === 'active');
  const failedIdx = normalizedList.findIndex((p) => p.status === 'failed');
  const completedCount = normalizedList.filter((p) => p.status === 'completed').length;
  const currentStepNumber =
    activeIdx >= 0
      ? activeIdx + 1
      : isFailed && failedIdx >= 0
      ? failedIdx + 1
      : isRunning
      ? Math.max(1, completedCount)
      : totalSteps;
  const currentPhase =
    activeIdx >= 0
      ? normalizedList[activeIdx]
      : isFailed && failedIdx >= 0
      ? normalizedList[failedIdx]
      : normalizedList[Math.max(0, currentStepNumber - 1)];

  return {
    visible: true,
    phases: normalizedList,
    currentStepNumber,
    totalSteps,
    currentLabel: currentPhase?.label || 'Task progress',
    isRunning,
    isPaused,
    isFailed,
    isCompleted: !isRunning && !latestAssistant.isStreaming && !isFailed,
    hasArtifact: Boolean(activeArtifact || latestAssistant.artifactId),
    artifactTitle: activeArtifact?.title,
  };
}
