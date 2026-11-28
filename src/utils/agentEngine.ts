import {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  ChatMessage,
  ComputerSnapshot,
  ContextMention,
  IntegrationItem,
  LibraryFile,
  PrivacySettings,
  ReasoningStep,
  RecentTask,
  SwarmSubAgent,
  ToolCallItem,
} from '../types/orbit';
import { selectSwarmRoster } from './swarmRoster';

export interface MarkdownBlock {
  type: 'heading' | 'paragraph' | 'list' | 'ordered-list' | 'blockquote' | 'hr' | 'code' | 'table';
  text?: string;
  level?: 2 | 3;
  items?: string[];
  language?: string;
  headers?: string[];
  rows?: string[][];
}

function isHorizontalRuleLine(trimmed: string): boolean {
  return /^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed);
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push({ type: 'code', language, text: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule (---, ***, ___)
    if (isHorizontalRuleLine(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings (#, ##, ###, #### or partial streaming #)
    if (trimmed.startsWith('#')) {
      const headingMatch = trimmed.match(/^(#{1,6})\s*(.*)$/);
      const hashes = headingMatch ? headingMatch[1].length : 3;
      const text = headingMatch ? headingMatch[2].trim() : trimmed;
      if (text) {
        blocks.push({
          type: 'heading',
          level: hashes <= 2 ? 2 : 3,
          text,
        });
      }
      i++;
      continue;
    }

    // Markdown table
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].trim().startsWith('|') &&
      lines[i + 1].includes('-')
    ) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(trimmed);
      i += 2; // skip header & separator row
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ').trim() });
      continue;
    }

    // Bullet list
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))
      ) {
        items.push(lines[i].trim().slice(2).trim());
        i++;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    // Ordered list (1. item)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ordered-list', items });
      continue;
    }

    // Paragraph (always consume at least the current line so i always advances)
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== '') {
      const cur = lines[i].trim();
      if (
        paraLines.length > 0 &&
        (cur.startsWith('#') ||
          cur.startsWith('```') ||
          isHorizontalRuleLine(cur) ||
          cur.startsWith('>') ||
          cur.startsWith('- ') ||
          cur.startsWith('* ') ||
          /^\d+[.)]\s+/.test(cur) ||
          (cur.startsWith('|') &&
            i + 1 < lines.length &&
            lines[i + 1].trim().startsWith('|') &&
            lines[i + 1].includes('-')))
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

export function buildContextMentions(
  files: LibraryFile[],
  integrations: IntegrationItem[],
  recentTasks: RecentTask[],
  query: string
): ContextMention[] {
  const all: ContextMention[] = [
    ...files.map((f) => ({
      id: `mention-file-${f.id}`,
      label: f.name,
      kind: 'file' as const,
      subtitle: `${f.typeLabel} · ${f.sizeLabel}`,
    })),
    ...integrations
      .filter((i) => i.connected)
      .map((i) => ({
        id: `mention-int-${i.id}`,
        label: i.name,
        kind: 'integration' as const,
        subtitle: i.category,
      })),
    ...recentTasks.slice(0, 4).map((t) => ({
      id: `mention-task-${t.id}`,
      label: t.title,
      kind: 'task' as const,
      subtitle: `Task · ${t.updatedAt}`,
    })),
  ];

  const q = query.trim().toLowerCase();
  if (!q) return all.slice(0, 8);
  return all
    .filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    )
    .slice(0, 8);
}

export function generateDynamicSwarmAgents(prompt: string): SwarmSubAgent[] {
  return selectSwarmRoster(prompt).map((agent) => ({
    ...agent,
    status: 'completed' as const,
    progressPercent: 100,
    currentActivity: agent.systemFocus.replace(/^You are the [^.]+\.\s*/, ''),
  }));
}

export interface PlannedAgentTurn {
  assistantMessage: ChatMessage;
  artifact: ArtifactItem;
  activeTask: ActiveWorkspaceTask;
  recentTask: RecentTask;
}

export function planAgentTurn(params: {
  prompt: string;
  mode: AgentMode;
  attachedSources: string[];
  privacy: PrivacySettings;
  existingArtifact?: ArtifactItem | null;
  responseTone?: 'Concise' | 'Balanced' | 'Detailed';
}): PlannedAgentTurn {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Prompt cannot be empty.');
  }

  const lower = cleanPrompt.toLowerCase();
  const sources = params.attachedSources;

  const wantsSlides =
    /\b(slide|slides|deck|presentation)\b/.test(lower);
  const wantsTable =
    /\b(compar\w*|pricing|matrix|table|benchmark)\b/.test(lower);
  const wantsCode =
    /\b(typescript|javascript|python|sql|bash|script|function|snippet|refactor|component|algorithm)\b|write\s+(a\s+|the\s+)?code\b|source\s+code/.test(
      lower
    );

  const mentionsExternalApp =
    /\b(slack|gmail|email|google\s*docs?|notion|calendar|drive)\b/.test(lower);
  const hasWriteVerb =
    /\b(send|post|email|create|schedule|add|write|publish|share|draft|save|compose)\b/.test(
      lower
    );
  const needsExternalApproval =
    params.privacy.confirmExternalActions &&
    ((mentionsExternalApp && hasWriteVerb) ||
      /\b(send|share|post)\b.*\b(to|in|on|via)\b/.test(lower));

  const shortTitle =
    cleanPrompt.length > 36 ? `${cleanPrompt.slice(0, 33).trim()}...` : cleanPrompt;

  const artifactId = `artifact-${Date.now()}`;
  const version = (params.existingArtifact?.version ?? 0) + 1;

  let artifact: ArtifactItem;
  if (wantsSlides) {
    artifact = {
      id: artifactId,
      title: shortTitle,
      kind: 'slides',
      version,
      updatedAt: 'Just now',
      content: `# ${shortTitle}\n\nExecutive presentation generated from ${sources.join(', ')}.`,
      slides: [
        {
          id: 'slide-1',
          kicker: '01 · Executive Overview',
          title: shortTitle,
          bullets: [
            sources.length > 0
              ? `Grounded in ${sources[0]} and workspace context`
              : 'Drafted directly from your workspace prompt',
            'Aligned on Q2 timeline, owner responsibilities, and measurable KPIs',
            'Ready for async team review or live walkthrough',
          ],
          note: 'Open with the primary decision required from leadership.',
        },
        {
          id: 'slide-2',
          kicker: '02 · Key Findings',
          title: 'What the workspace data shows',
          bullets: [
            'Top 3 workflow bottlenecks identified across customer notes',
            'Automated weekly digests reduce manual status check-ins by 35%',
            'Privacy confirmation gates keep external dispatches auditable',
          ],
        },
        {
          id: 'slide-3',
          kicker: '03 · Action Plan',
          title: 'Next 14 days',
          bullets: [
            'Finalize asset kit and circulate draft summary in Slack',
            'Enable automated Monday research brief for stakeholders',
            'Review adoption metrics at the upcoming weekly check-in',
          ],
        },
      ],
    };
  } else if (wantsTable) {
    artifact = {
      id: artifactId,
      title: `Comparison: ${shortTitle}`,
      kind: 'table',
      version,
      updatedAt: 'Just now',
      content: `## Comparison Matrix\n\n| Dimension | Orbit Workspace | Baseline Tool | Priority |\n| --- | --- | --- | --- |\n| Pre-send Review | Built-in approval gate | Manual copy-paste | High |\n| Library Grounding | Native PDF, DOCX, XLSX | File upload per chat | High |\n| Scheduled Digests | Automated cron & triggers | None | Medium |`,
      tableData: {
        headers: ['Dimension', 'Orbit Workspace', 'Baseline Tool', 'Priority'],
        rows: [
          ['Pre-send Review', 'Built-in approval gate', 'Manual copy-paste', 'High'],
          ['Library Grounding', 'Native PDF, DOCX, XLSX', 'File upload per chat', 'High'],
          ['Scheduled Digests', 'Automated triggers & digests', 'Manual reminders', 'Medium'],
          ['Workspace Connectors', 'Drive, Slack, Web search', 'Limited webhooks', 'High'],
        ],
      },
    };
  } else if (wantsCode) {
    artifact = {
      id: artifactId,
      title: `Script: ${shortTitle}`,
      kind: 'code',
      version,
      updatedAt: 'Just now',
      content: `\`\`\`typescript\n// Orbit workflow automation handler\nexport async function runOrbitDigest(sources: string[]) {\n  const findings = await Promise.all(\n    sources.map((src) => analyzeWorkspaceSource(src))\n  );\n  return {\n    generatedAt: new Date().toISOString(),\n    highlights: findings.slice(0, 3),\n    requiresApproval: true,\n  };\n}\n\`\`\``,
    };
  } else {
    artifact = {
      id: artifactId,
      title: shortTitle,
      kind: 'document',
      version,
      updatedAt: 'Just now',
      content: `## Executive Summary\n\n${
        sources.length > 0
          ? `Orbit analyzed **${sources.join(', ')}** in response to "${cleanPrompt}".`
          : `Orbit drafted a workspace response for "${cleanPrompt}".`
      }\n\n### Key Findings\n- **Primary objective**: Structure clear, actionable steps for the requested deliverable.\n${
        sources.length > 0
          ? `- **Alignment check**: Cross-referenced goals against **${sources[0]}**.\n`
          : ''
      }- **Risk & privacy**: External actions remain gated behind workspace approval policies.\n\n### Recommended Next Steps\n- Review the draft highlights below and confirm recipients.\n- Convert recurring follow-ups into an Orbit Schedule so updates run automatically.\n- Save finalized notes back to your workspace Library.`,
    };
  }

  const toolCalls: ToolCallItem[] =
    sources.length > 0
      ? [
          {
            id: `tc-1-${Date.now()}`,
            toolName: 'workspace.read_file',
            target: sources.join(', '),
            status: 'completed',
            durationMs: '24ms',
            detail: `Read ${sources.length} attached source(s): ${sources.join(', ')}`,
          },
        ]
      : [];

  const computer: ComputerSnapshot = {
    mode: params.mode === 'research' ? 'browser' : wantsCode ? 'terminal' : 'workspace',
    title:
      params.mode === 'research'
        ? 'Orbit Browser · Research Session'
        : wantsCode
        ? 'Orbit Sandbox · TypeScript Check'
        : 'Orbit Workspace · Source Inspector',
    urlOrPath:
      params.mode === 'research'
        ? 'https://orbit.ai/research/live-sources'
        : wantsCode
        ? '~/orbit-workspace/scripts/digest.ts'
        : sources.length > 0
        ? `orbit://library/${sources[0]}`
        : 'orbit://workspace/draft',
    lines: [
      `> Query: ${cleanPrompt}`,
      `> Mode: ${params.mode === 'agent' ? 'Autonomous Agent' : params.mode === 'research' ? 'Deep Research' : params.mode === 'swarm' ? 'Specialist Swarm' : 'Fast'}`,
      `> Attached sources (${sources.length}): ${sources.length > 0 ? sources.join(' | ') : 'None'}`,
      `> Artifact ready: ${artifact.title} (${artifact.kind} v${artifact.version})`,
    ],
  };

  const tone = params.responseTone ?? 'Balanced';
  const responseText =
    tone === 'Concise'
      ? [
          sources.length > 0
            ? `Completed **${cleanPrompt}** using ${sources
                .map((s, idx) => `[${idx + 1}] ${s}`)
                .join(', ')}.`
            : `Prepared concise draft for **${cleanPrompt}**.`,
          `- **Deliverable**: Opened **${artifact.title}** in Canvas.`,
          needsExternalApproval
            ? '- **Action needed**: Approve dispatch below before sharing externally.'
            : '- **Next**: Ask a follow-up to refine.',
        ].join('\n')
      : [
          sources.length > 0
            ? `I completed an analysis for **${cleanPrompt}** using ${sources
                .map((s, idx) => `[${idx + 1}] ${s}`)
                .join(', ')}.`
            : `I prepared a draft response for **${cleanPrompt}**.`,
          '',
          '### Key Takeaways',
          sources.length > 0
            ? `- **Grounded synthesis**: Cross-checked priorities against **${sources[0]}** and verified alignment across open workspace items.`
            : '- **Structured draft**: Organized key takeaways directly from your prompt without external tool calls.',
          `- **Deliverable created**: Opened **${artifact.title}** in the right-hand **Artifact** pane so you can inspect, edit, or export it directly.`,
          ...(tone === 'Detailed'
            ? [
                `- **Execution context**: Processed in **${params.mode}** mode${
                  params.privacy.useTaskHistory
                    ? ' with workspace task history enabled'
                    : ' with prior task history excluded'
                }.`,
              ]
            : []),
          `- **Recommended action**: ${
            needsExternalApproval
              ? 'Approve the dispatch request below if you want Orbit to share this update externally.'
              : 'Ask a follow-up below to refine any section or schedule this workflow.'
          }`,
        ].join('\n');

  const swarmAgents: SwarmSubAgent[] | undefined =
    params.mode === 'swarm'
      ? generateDynamicSwarmAgents(cleanPrompt)
      : undefined;

  const reasoningSteps: ReasoningStep[] = [
    {
      id: 'rs-offline-1',
      label: 'Prompt & mode parsing',
      detail: `${params.mode} mode (offline preview — configure GEMINI_API_KEY for live reasoning)`,
      status: 'completed',
    },
    ...(sources.length > 0
      ? [
          {
            id: 'rs-offline-2',
            label: 'Workspace file grounding',
            detail: sources.join(', '),
            status: 'completed' as const,
          },
        ]
      : []),
    {
      id: 'rs-offline-3',
      label: 'Canvas artifact generation',
      detail: `${artifact.kind} v${artifact.version}`,
      status: 'completed',
    },
  ];

  const assistantMessage: ChatMessage = {
    id: `msg-assistant-${Date.now()}`,
    role: 'assistant',
    content: responseText,
    timestamp: 'Just now',
    mode: params.mode,
    reasoningSummary: `Offline workspace preview (${params.mode} mode)${
      sources.length > 0 ? ` with ${sources.length} attached source(s)` : ' with 0 attached sources'
    }.`,
    reasoningSteps,
    thinkingSeconds: 1,
    toolCalls,
    swarmAgents,
    citations: sources.length > 0 ? sources : undefined,
    artifactId: artifact.id,
    approval: needsExternalApproval
      ? {
          id: `approval-${Date.now()}`,
          actionTitle: 'Share summary to Slack #product-ops',
          integrationName: 'Slack',
          payloadPreview: `Orbit Update: "${shortTitle}" is ready${sources.length > 0 ? ` with ${sources.length} source(s)` : ''}.`,
          status: 'pending',
        }
      : undefined,
  };

  const activeTask: ActiveWorkspaceTask = {
    id: `active-${Date.now()}`,
    title: shortTitle,
    category:
      params.mode === 'swarm'
        ? 'Specialist Swarm'
        : params.mode === 'research'
        ? 'Deep Research'
        : params.mode === 'fast'
        ? 'Quick Run'
        : 'Agent Run',
    sourcesCount: sources.length,
    requiresReview: needsExternalApproval,
    reviewSummary: `Orbit prepared "${shortTitle}" from ${sources.join(', ')}.`,
    toolCalls,
    computer,
    swarmAgents,
    steps: [
      { id: 'step-1', label: 'Understanding request', status: 'completed' },
      { id: 'step-2', label: 'Searching sources', status: 'active' },
      {
        id: 'step-3',
        label: 'Preparing summary',
        status: 'pending',
        subSteps: [
          { id: 'sub-1', label: 'Extracting key findings', status: 'active' },
          { id: 'sub-2', label: 'Drafting comparison', status: 'pending' },
          { id: 'sub-3', label: 'Finalizing summary', status: 'pending' },
        ],
      },
    ],
  };

  const recentTask: RecentTask = {
    id: `task-${Date.now()}`,
    title: shortTitle,
    prompt: cleanPrompt,
    updatedAt: 'Just now',
    status: 'In progress',
    outputSummary: responseText,
    outputSources: sources,
    artifact,
  };

  return { assistantMessage, artifact, activeTask, recentTask };
}

export function reviseArtifactContent(
  artifact: ArtifactItem,
  instruction: string
): ArtifactItem {
  const clean = instruction.trim();
  if (!clean) return artifact;
  return {
    ...artifact,
    version: artifact.version + 1,
    updatedAt: 'Just now',
    content: `${artifact.content}\n\n### Revision (${clean})\n- Refined section based on your inline instruction: "${clean}".`,
  };
}
