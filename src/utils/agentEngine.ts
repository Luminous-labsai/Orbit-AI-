import type {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  ChatMessage,
  ContextMention,
  IntegrationItem,
  LibraryFile,
  PrivacySettings,
  ReasoningStep,
  RecentTask,
  SwarmSubAgent,
  ToolCallItem,
} from '../types/orbit.ts';
import type { OrbitEngineSettings } from '../types/orbitEngine.ts';
import { shouldActivateAgentPlanning } from './orbitEngine.ts';
import { isImageDesignPrompt } from './canvasDesign.ts';
import { selectSwarmRoster } from './swarmRoster.ts';
import { processWorkspaceTitle } from './workspaceMemory.ts';
import { deriveIntroNarration } from './manusTimeline.ts';

export interface MarkdownBlock {
  type: 'heading' | 'paragraph' | 'list' | 'ordered-list' | 'blockquote' | 'hr' | 'code' | 'table';
  text?: string;
  level?: 2 | 3;
  start?: number;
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
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
      const items: string[] = [];
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (curTrim.startsWith('- ') || curTrim.startsWith('* ') || curTrim.startsWith('• ')) {
          items.push(curTrim.slice(2).trim());
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    // Ordered list (1. item, preserving start number when split by sub-bullets)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const firstMatch = trimmed.match(/^(\d+)[.)]\s+/);
      const start = firstMatch ? Number(firstMatch[1]) : 1;
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ordered-list', start, items });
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
          cur.startsWith('• ') ||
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
    const hasMetadata =
      paraLines.length > 1 &&
      paraLines.every((l) => /^[A-Za-z0-9 _-]{1,30}:\s/.test(l));
    blocks.push({
      type: 'paragraph',
      text: paraLines.join(hasMetadata ? '\n' : ' '),
    });
  }

  return blocks;
}

function sanitizeCsvCell(raw: string): string {
  const cleaned = raw
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  // Guard against spreadsheet formula injection without corrupting signed numeric values like -450,000.00
  const safe = /^[=@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function extractMarkdownTablesToCsv(markdown: string): {
  csv: string;
  tableCount: number;
} {
  const blocks = parseMarkdownBlocks(markdown);
  const tableBlocks = blocks.filter(
    (b): b is MarkdownBlock & { headers: string[]; rows: string[][] } =>
      b.type === 'table' && Array.isArray(b.headers) && Array.isArray(b.rows)
  );
  if (tableBlocks.length === 0) {
    return { csv: '', tableCount: 0 };
  }

  const sections = tableBlocks.map((table, index) => {
    const colCount = Math.max(
      table.headers.length,
      ...table.rows.map((r) => r.length)
    );
    const padRow = (cells: string[]) =>
      Array.from({ length: colCount }, (_, colIdx) => sanitizeCsvCell(cells[colIdx] ?? '')).join(',');

    const lines = [padRow(table.headers), ...table.rows.map((row) => padRow(row))];
    if (tableBlocks.length > 1) {
      return [`"Table ${index + 1}"`, ...lines].join('\n');
    }
    return lines.join('\n');
  });

  return {
    csv: sections.join('\n\n'),
    tableCount: tableBlocks.length,
  };
}

export function buildContextMentions(
  files: LibraryFile[],
  integrations: IntegrationItem[],
  recentTasks: RecentTask[],
  query: string,
  excludeTaskId?: string | null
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
    ...recentTasks
      .filter((t) => !excludeTaskId || t.id !== excludeTaskId)
      .slice(0, 4)
      .map((t) => ({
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

export function isCasualConversationPrompt(prompt: string): boolean {
  const clean = prompt.trim();
  if (!clean) return true;
  const lower = clean.toLowerCase();
  if (clean.length > 120 || clean.includes('http://') || clean.includes('https://')) {
    return false;
  }
  const hasTaskOrToolCue =
    isImageDesignPrompt(clean) ||
    /\b(search|web|latest|news|current|price|pricing|weather|research|compare|benchmark|file|pdf|docx|xlsx|csv|slide|deck|table|code|script|typescript|javascript|python|sql|bash|html|svg|canvas|slack|gmail|email|google\s*docs?|notion|calendar|drive|summarize|analyze|audit|draft|write\s+a\s+|create\s+a\s+|build\s+a\s+)\b/i.test(
      lower
    );
  if (hasTaskOrToolCue) return false;

  return (
    /^(?:thanks?|thank\s+you|thx|ok(?:ay)?|cool|nice|great|awesome|got\s+it|sounds\s+good|lol|haha|bye|goodbye)(?:[,\s]+orbit)?[!.,?\s]*$/i.test(
      clean
    ) ||
    /^(?:hi+|hello+|hey+|yo+|sup|hiya|howdy|morning|afternoon|evening|good\s+(?:morning|afternoon|evening|night))(?:[,\s]+(?:orbit|there))?(?:[,!\s]+(?:how\s+are\s+you(?:\s+doing)?|what'?s\s+up|how'?s\s+(?:it|everything)\s+going|can\s+we\s+(?:just\s+)?chat|just\s+chatting|who\s+are\s+you|what\s+can\s+you\s+do|how'?s\s+your\s+day))?[?!.,\s]*$/i.test(
      clean
    ) ||
    /^(?:how\s+are\s+you(?:\s+doing)?|what'?s\s+up|how'?s\s+(?:it|everything)\s+going|who\s+are\s+you|what\s+can\s+you\s+do|tell\s+me\s+(?:a\s+joke|about\s+yourself)|let'?s\s+(?:just\s+)?chat|can\s+we\s+(?:just\s+)?chat)(?:[,\s]+orbit)?[?!.\s]*$/i.test(
      clean
    )
  );
}

export function shouldCreateCanvasArtifact(
  prompt: string,
  canvasMode = false
): boolean {
  if (canvasMode) return true;
  const clean = prompt.trim();
  if (!clean) return false;

  return (
    isImageDesignPrompt(clean) ||
    /\b(open|use|create|make|put|move|send|show|render|build|write|draft|save|edit|update|revise|start|generate|prepare|turn\s+(?:this|that|it))\b[^.!?\n]*\bcanvas\b/i.test(
      clean
    ) ||
    /\b(?:in|on|to|into|with|using)\s+(?:the\s+|a\s+)?canvas\b/i.test(clean) ||
    /\bcanvas\s+(?:mode|doc|document|view|workspace|page|for|with|this|that|it)\b/i.test(
      clean
    ) ||
    /^\s*canvas\b/i.test(clean)
  );
}

export function wantsImmediateCanvasSwitch(
  prompt: string,
  canvasMode = false
): boolean {
  if (canvasMode) return true;
  const clean = prompt.trim();
  if (!clean) return false;
  return (
    isImageDesignPrompt(clean) ||
    /\b(open|switch\s+to|use|launch)\s+(?:in\s+|the\s+|a\s+)?canvas\b/i.test(clean)
  );
}

export interface PlannedAgentTurn {
  assistantMessage: ChatMessage;
  artifact?: ArtifactItem;
  activeTask: ActiveWorkspaceTask;
  recentTask: RecentTask;
}

export function deriveConciseTaskTitle(prompt: string, maxLength = 42): string {
  return processWorkspaceTitle(prompt, { maxLength });
}

export function planAgentTurn(params: {
  prompt: string;
  mode: AgentMode;
  attachedSources: string[];
  privacy: PrivacySettings;
  existingArtifact?: ArtifactItem | null;
  responseTone?: 'Concise' | 'Balanced' | 'Detailed';
  canvasMode?: boolean;
  routingPreference?: OrbitEngineSettings['routingPreference'];
}): PlannedAgentTurn {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Prompt cannot be empty.');
  }

  const lower = cleanPrompt.toLowerCase();
  const sources = params.attachedSources;
  const createCanvas = shouldCreateCanvasArtifact(cleanPrompt, Boolean(params.canvasMode));
  const isStrictCasual =
    isCasualConversationPrompt(cleanPrompt) && sources.length === 0 && !createCanvas;
  const planningGate = shouldActivateAgentPlanning({
    prompt: cleanPrompt,
    mode: params.mode,
    attachedFilesCount: sources.length,
    canvasRequested: createCanvas,
    hasActiveArtifact: Boolean(params.existingArtifact),
    routingPreference: params.routingPreference,
  });
  const isCasual = isStrictCasual || !planningGate.shouldPlan;

  const wantsImageDesign =
    isImageDesignPrompt(cleanPrompt) || params.existingArtifact?.kind === 'image';
  const wantsSlides =
    !wantsImageDesign && /\b(slide|slides|deck|presentation)\b/.test(lower);
  const prohibitsCode =
    /\b(?:without|no|don't|do\s+not|never|avoid)\s+(?:writing\s+|generating\s+|creating\s+|any\s+|custom\s+)*code\b/i.test(
      lower
    );
  const wantsMarkup =
    !wantsImageDesign &&
    !prohibitsCode &&
    /\b(html|htm|svg|css|jsx|tsx)\b/.test(lower);
  const wantsCode =
    !wantsImageDesign &&
    !prohibitsCode &&
    (wantsMarkup ||
      /\b(typescript|javascript|python|sql|bash|script|function|snippet|refactor|component|algorithm)\b|write\s+(a\s+|the\s+)?code\b|source\s+code/.test(
        lower
      ));
  const isComparisonRequest = /\b(compar\w*|matrix|vs\.?|benchmark)\b/.test(lower);
  const wantsTable =
    !wantsImageDesign &&
    !wantsCode &&
    (isComparisonRequest ||
      /\btable\b/.test(lower) ||
      /\bpricing\b.*\b(table|matrix|tiers?|plans?|compar\w*)\b/.test(lower));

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

  const shortTitle = deriveConciseTaskTitle(cleanPrompt);

  const artifactId = `artifact-${Date.now()}`;
  const version = (params.existingArtifact?.version ?? 0) + 1;

  let artifact: ArtifactItem | undefined;
  if (createCanvas) {
    if (wantsImageDesign) {
      artifact = {
        id: artifactId,
        title: shortTitle,
        kind: 'image',
        version,
        updatedAt: 'Generating artwork...',
        aspectRatio: params.existingArtifact?.aspectRatio ?? '1:1',
        content: `Designing **${shortTitle}** in Design View...`,
      };
    } else if (wantsSlides) {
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
    } else if (wantsCode) {
      artifact = wantsMarkup
        ? {
            id: artifactId,
            title: shortTitle,
            kind: 'code',
            version,
            updatedAt: 'Just now',
            content: `\`\`\`html\n<section style="font-family:Inter,system-ui,sans-serif;max-width:340px;margin:24px auto;padding:24px;border:1px solid #e5e7eb;border-radius:16px;background:#ffffff;color:#111827;">\n  <div style="font-size:12px;font-weight:600;color:#c2410c;text-transform:uppercase;letter-spacing:0.06em;">Pro Plan</div>\n  <div style="margin-top:8px;font-size:32px;font-weight:700;">$24 <span style="font-size:14px;font-weight:500;color:#6b7280;">/ seat / mo</span></div>\n  <p style="margin:10px 0 16px;font-size:14px;color:#4b5563;">Full Canvas workspace, connectors, and scheduled briefs.</p>\n  <ul style="margin:0 0 18px;padding-left:18px;font-size:13px;line-height:1.7;color:#374151;">\n    <li>Unlimited Library & Canvas exports</li>\n    <li>Approval-gated Slack & Gmail actions</li>\n  </ul>\n  <button style="width:100%;padding:10px 14px;border:none;border-radius:10px;background:#111827;color:#ffffff;font-weight:600;cursor:pointer;">Start workspace</button>\n</section>\n\`\`\``,
          }
        : {
            id: artifactId,
            title: `Script: ${shortTitle}`,
            kind: 'code',
            version,
            updatedAt: 'Just now',
            content: `\`\`\`typescript\n// Orbit workflow automation handler\nexport async function runOrbitDigest(sources: string[]) {\n  const findings = await Promise.all(\n    sources.map((src) => analyzeWorkspaceSource(src))\n  );\n  return {\n    generatedAt: new Date().toISOString(),\n    highlights: findings.slice(0, 3),\n    requiresApproval: true,\n  };\n}\n\`\`\``,
          };
    } else if (wantsTable) {
      artifact = {
        id: artifactId,
        title: isComparisonRequest ? `Comparison: ${shortTitle}` : shortTitle,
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

  const tone = params.responseTone ?? 'Balanced';
  const responseText = isCasual
    ? /thanks?|thank\s+you|thx/i.test(lower)
      ? "You're welcome! Let me know whenever you want to chat through an idea, inspect workspace files, or work on something in Canvas."
      : /bye|goodbye/i.test(lower)
      ? 'Catch you later! Feel free to jump back in whenever you need a hand.'
      : isStrictCasual
      ? "Hey! Doing great — happy to just chat, brainstorm, or jump into research, workspace files, connected apps, or Canvas whenever you need. What's on your mind?"
      : `Here is a direct answer for **${cleanPrompt}** in chat mode without multi-step agent overhead. Ask a follow-up anytime or switch to Research / Canvas if you want deep analysis.`
    : !artifact
    ? tone === 'Concise'
      ? [
          sources.length > 0
            ? `Completed **${cleanPrompt}** using ${sources
                .map((s, idx) => `[${idx + 1}] ${s}`)
                .join(', ')}.`
            : `Prepared concise draft for **${cleanPrompt}**.`,
          needsExternalApproval
            ? '- **Action needed**: Approve dispatch below before sharing externally.'
            : '- **Next**: Ask a follow-up to refine or enable **Canvas** if you want an editable workspace doc.',
        ].join('\n')
      : [
          sources.length > 0
            ? `I looked through ${sources
                .map((s, idx) => `[${idx + 1}] ${s}`)
                .join(', ')} for **${cleanPrompt}**.`
            : `Here is a draft response for **${cleanPrompt}**.`,
          '',
          sources.length > 0
            ? `- **Grounded check**: Cross-referenced details directly from **${sources[0]}**.`
            : '- **Ready in chat**: Let me know if you want to refine any part of this or move it into **Canvas**.',
          ...(tone === 'Detailed'
            ? [
                `- **Execution context**: Processed in **${params.mode}** mode${
                  params.privacy.useTaskHistory
                    ? ' with workspace task history enabled'
                    : ' with prior task history excluded'
                }.`,
              ]
            : []),
          ...(needsExternalApproval
            ? ['- **Approval needed**: Confirm the dispatch card below before Orbit sends anything externally.']
            : []),
        ].join('\n')
    : tone === 'Concise'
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
        `- **Deliverable created**: Opened **${artifact.title}** in **Canvas** so you can inspect, edit, or export it directly.`,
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

  const reasoningSteps: ReasoningStep[] = isCasual
    ? []
    : [
        {
          id: 'rs-offline-1',
          label: 'Request analysis & workspace planning',
          detail: `${params.mode} mode (offline preview — configure GEMINI_API_KEY for live reasoning)`,
          status: 'completed',
          subSteps: [
            {
              id: 'sub-offline-1',
              text: 'Analyzed prompt goals and assembled workspace plan',
              toolLabel: 'Creating plan & loading context',
              toolKind: 'editor',
            },
          ],
        },
        ...(sources.length > 0
          ? [
              {
                id: 'rs-offline-2',
                label: 'Workspace file grounding',
                detail: sources.join(', '),
                status: 'completed' as const,
                subSteps: sources.map((src, idx) => ({
                  id: `sub-offline-file-${idx}`,
                  text: `Extracted grounded context from ${src}`,
                  toolLabel: `Reading ${src}`,
                  toolKind: 'file' as const,
                })),
              },
            ]
          : []),
        ...(artifact
          ? [
              {
                id: 'rs-offline-3',
                label: 'Canvas artifact generation',
                detail: `${artifact.kind} v${artifact.version}`,
                status: 'completed' as const,
                subSteps: [
                  {
                    id: `sub-offline-art`,
                    text: `Formatted ${artifact.title} as an interactive ${artifact.kind}`,
                    toolLabel: 'Orbit is using the text editor',
                    toolKind: 'editor' as const,
                  },
                ],
              },
            ]
          : []),
      ];

  const introNarration = deriveIntroNarration({
    prompt: cleanPrompt,
    mode: params.mode,
    attachedSources: sources,
    canvasMode: createCanvas,
    isCasual,
  });

  const assistantMessage: ChatMessage = {
    id: `msg-assistant-${Date.now()}`,
    role: 'assistant',
    content: responseText,
    timestamp: 'Just now',
    mode: params.mode,
    introNarration,
    reasoningSummary: isCasual
      ? undefined
      : `Offline workspace preview (${params.mode} mode)${
          sources.length > 0 ? ` with ${sources.length} attached source(s)` : ' with 0 attached sources'
        }.`,
    reasoningSteps: reasoningSteps.length > 0 ? reasoningSteps : undefined,
    thinkingSeconds: isCasual ? undefined : 1,
    toolCalls,
    swarmAgents,
    citations: sources.length > 0 ? sources : undefined,
    artifactId: artifact?.id,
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
    category: isCasual
      ? 'Conversation'
      : params.mode === 'swarm'
      ? 'Specialist Swarm'
      : params.mode === 'research'
      ? 'Deep Research'
      : params.mode === 'fast'
      ? 'Quick Run'
      : 'Agent Run',
    sourcesCount: sources.length,
    requiresReview: needsExternalApproval,
    reviewSummary: `Orbit prepared "${shortTitle}"${sources.length > 0 ? ` from ${sources.join(', ')}` : ''}.`,
    toolCalls,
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
    createdAtIso: new Date().toISOString(),
    status: 'In progress',
    outputSummary: responseText,
    outputSources: sources,
    ...(artifact ? { artifact } : {}),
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
