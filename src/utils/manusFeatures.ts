import type {
  AccentColorId,
  AgentMode,
  ArtifactItem,
  CanonicalSettingsTab,
  ChatAgentHandoff,
  ChatMessage,
  ClarificationCard,
  ComposerExecutionMode,
  CustomShortcutBinding,
  KnowledgeRule,
  LibraryFile,
  MailOrbitSettings,
  PersonalizationSettings,
  SettingsTab,
  SharedTaskLink,
  SuggestedKnowledgeItem,
  ThemeMode,
  UiDensity,
} from '../types/orbit.ts';
import type { OrbitEngineSettings } from '../types/orbitEngine.ts';
import { shouldActivateAgentPlanning } from './orbitEngine.ts';

export const DEFAULT_PERSONALIZATION_SETTINGS: PersonalizationSettings = {
  nickname: '',
  occupation: '',
  aboutYou: '',
  customInstructions: '',
  enableAgentsMd: true,
  agentsMdContent:
    '# Workspace Instructions (AGENTS.md)\n- Cite workspace files or live URLs when referencing external numbers.\n- Pause for approval before dispatching external emails or Docs.',
  useKnowledge: true,
  knowledgeRules: [
    {
      id: 'know-concise-exec',
      title: 'Lead with key takeaway first',
      trigger: 'When writing reports, summaries, or stakeholder updates',
      scope: 'conditional',
      content: 'Open with a concise 1–2 sentence executive takeaway before structured details.',
      enabled: true,
      createdAt: '2026-03-10T09:00:00Z',
      source: 'manual',
    },
    {
      id: 'know-tabular-data',
      title: 'Structured comparison tables',
      trigger: 'always',
      scope: 'always',
      content: 'Format multi-item comparisons with crisp Markdown tables and explicit units.',
      enabled: true,
      createdAt: '2026-03-12T11:30:00Z',
      source: 'manual',
    },
  ],
};

export const DEFAULT_MAIL_ORBIT_SETTINGS: MailOrbitSettings = {
  enabled: true,
  forwardingAddress: 'tasks+workspace@orbit.work',
  approvedSenders: ['jordan.diaz@orbit.ai'],
  autoRunIncoming: true,
  notifyOnCompletion: true,
};

export const DEFAULT_SHORTCUT_BINDINGS: CustomShortcutBinding[] = [
  {
    id: 'sc-command-palette',
    action: 'Command palette',
    description: 'Open universal search, quick navigation, and mode actions',
    keys: '⌘ K',
    customizable: true,
  },
  {
    id: 'sc-new-task',
    action: 'New task',
    description: 'Start a fresh chat or task session in the workspace',
    keys: '⌘ ⇧ O',
    customizable: true,
  },
  {
    id: 'sc-run-prompt',
    action: 'Run / send message',
    description: 'Submit prompt from composer or steer running agent',
    keys: 'Enter',
    customizable: false,
  },
  {
    id: 'sc-toggle-canvas',
    action: 'Toggle Split Canvas',
    description: 'Open or collapse the side-by-side Canvas artifact pane',
    keys: '⌘ .',
    customizable: true,
  },
  {
    id: 'sc-toggle-mode',
    action: 'Cycle Chat / Auto / Agent mode',
    description: 'Switch between conversational Chat, Auto, and full Agent execution',
    keys: '⌘ ⇧ M',
    customizable: true,
  },
];

export const DEFAULT_SHARED_TASK_LINKS: SharedTaskLink[] = [
  {
    id: 'share-seed-q2',
    taskId: 'task-q2-marketing',
    taskTitle: 'Q2 marketing plan',
    url: 'https://orbit.work/share/q2-marketing-plan',
    createdAt: 'Today, 10:20 AM',
    access: 'workspace',
    views: 4,
  },
];

export function normalizeSettingsTab(tab: SettingsTab | string | undefined): CanonicalSettingsTab {
  switch (tab) {
    case 'profile':
    case 'account':
      return 'account';
    case 'usage':
      return 'usage';
    case 'preferences':
    case 'notifications':
    case 'general':
      return 'general';
    case 'personalization':
      return 'personalization';
    case 'mail':
      return 'mail';
    case 'privacy':
    case 'data':
      return 'data';
    case 'engine':
      return 'engine';
    case 'shortcuts':
      return 'shortcuts';
    default:
      return 'general';
  }
}

export interface ExecutionStrategyInput {
  prompt: string;
  agentMode?: AgentMode;
  composerMode?: ComposerExecutionMode;
  defaultChatMode?: ComposerExecutionMode;
  attachedFilesCount?: number;
  canvasRequested?: boolean;
  hasActiveArtifact?: boolean;
  matchedWriteApp?: boolean;
  hasLiveAppContext?: boolean;
  routingPreference?: OrbitEngineSettings['routingPreference'];
}

export interface ExecutionStrategyResult {
  executionMode: 'chat' | 'agent';
  shouldPlan: boolean;
  reason: string;
}

export function resolveTurnExecutionStrategy(
  input: ExecutionStrategyInput
): ExecutionStrategyResult {
  const effectiveComposerMode: ComposerExecutionMode =
    input.composerMode ?? input.defaultChatMode ?? 'adaptive';
  const mode = input.agentMode ?? 'agent';
  const hasRichWorkspaceContext =
    (input.attachedFilesCount ?? 0) > 0 ||
    Boolean(input.canvasRequested) ||
    Boolean(input.hasActiveArtifact) ||
    Boolean(input.matchedWriteApp) ||
    Boolean(input.hasLiveAppContext);

  // Explicit Research / Swarm or Canvas deliverable overrides plain chat
  if (mode === 'research' || mode === 'swarm' || input.canvasRequested || input.hasActiveArtifact || input.matchedWriteApp) {
    return {
      executionMode: 'agent',
      shouldPlan: true,
      reason: 'Deliverable, app action, or research/swarm mode requires multi-step Agent execution',
    };
  }

  // Explicit Chat mode stays strictly conversational with no task timelines unless files were explicitly loaded
  if (effectiveComposerMode === 'chat' && !hasRichWorkspaceContext) {
    return {
      executionMode: 'chat',
      shouldPlan: false,
      reason: 'Explicit Chat mode selected — crisp conversational reply without task phases',
    };
  }

  // Explicit Agent mode activates visible thinking & structured execution steps
  if (effectiveComposerMode === 'agent') {
    return {
      executionMode: 'agent',
      shouldPlan: true,
      reason: 'Explicit Agent mode selected — full multi-step execution',
    };
  }

  // Adaptive (Auto) delegates cleanly to Orbit Engine complexity & casual gate
  const gate = shouldActivateAgentPlanning({
    prompt: input.prompt,
    mode,
    attachedFilesCount: input.attachedFilesCount,
    canvasRequested: input.canvasRequested,
    hasActiveArtifact: input.hasActiveArtifact,
    matchedWriteApp: input.matchedWriteApp,
    hasLiveAppContext: input.hasLiveAppContext,
    routingPreference: input.routingPreference,
  });

  return {
    executionMode: gate.shouldPlan ? 'agent' : 'chat',
    shouldPlan: gate.shouldPlan,
    reason: gate.reason,
  };
}

const COMPLEX_HANDOFF_CUE =
  /\b(research|compar\w*|matrix|benchmark|slide\s*deck|slides|presentation|spreadsheet|budget|roadmap|architecture|audit|report|deep\s*dive|market\s*(?:size|analysis)|competitor|analyze)\b/i;

export function evaluateChatAgentHandoff(params: {
  prompt: string;
  assistantContent: string;
  executionMode: 'chat' | 'agent';
  canvasRequested?: boolean;
}): ChatAgentHandoff | undefined {
  if (params.executionMode !== 'chat' || params.canvasRequested) return undefined;
  const cleanPrompt = params.prompt.trim();
  if (cleanPrompt.length < 18) return undefined;

  if (COMPLEX_HANDOFF_CUE.test(cleanPrompt)) {
    return {
      prompt: cleanPrompt,
      reason:
        'Want Orbit to gather sources, run structured tools, and generate an editable Canvas deliverable?',
    };
  }
  return undefined;
}

const STOP_WORDS = new Set([
  'when',
  'with',
  'about',
  'from',
  'that',
  'this',
  'your',
  'their',
  'always',
  'never',
  'using',
  'creating',
  'writing',
  'drafting',
  'orbit',
  'tasks',
  'task',
  'user',
  'into',
  'only',
  'should',
]);

export function matchKnowledgeRules(
  prompt: string,
  personalization: PersonalizationSettings
): {
  alwaysRules: KnowledgeRule[];
  contextualRules: KnowledgeRule[];
  allMatched: KnowledgeRule[];
} {
  if (!personalization.useKnowledge) {
    return { alwaysRules: [], contextualRules: [], allMatched: [] };
  }

  const promptLower = prompt.toLowerCase();
  const promptTokens = new Set(promptLower.match(/[a-z0-9]{3,}/g) ?? []);

  const alwaysRules: KnowledgeRule[] = [];
  const contextualRules: KnowledgeRule[] = [];

  for (const rule of personalization.knowledgeRules) {
    if (!rule.enabled || !rule.content.trim()) continue;
    const isAlways =
      rule.scope === 'always' ||
      rule.trigger.trim().toLowerCase() === 'always' ||
      rule.trigger.trim() === '';

    if (isAlways) {
      alwaysRules.push(rule);
      continue;
    }

    const triggerKeywords = (rule.trigger.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(
      (tok) => !STOP_WORDS.has(tok)
    );
    const titleKeywords = (rule.title.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter(
      (tok) => !STOP_WORDS.has(tok)
    );
    const allKeywords = Array.from(new Set([...triggerKeywords, ...titleKeywords]));

    const matched = allKeywords.some((kw) => {
      if (promptTokens.has(kw)) return true;
      const stem = kw.length > 4 ? kw.slice(0, kw.length - 1) : kw;
      return promptLower.includes(stem);
    });

    if (matched) {
      contextualRules.push(rule);
    }
  }

  return {
    alwaysRules,
    contextualRules,
    allMatched: [...alwaysRules, ...contextualRules],
  };
}

export function composePersonalizationInstruction(params: {
  personalization: PersonalizationSettings;
  prompt: string;
}): {
  instructionText: string;
  matchedRules: KnowledgeRule[];
} {
  const { personalization, prompt } = params;
  const { allMatched } = matchKnowledgeRules(prompt, personalization);

  const lines: string[] = [];
  const profileParts: string[] = [];
  if (personalization.nickname.trim()) {
    profileParts.push(`Preferred name: ${personalization.nickname.trim()}`);
  }
  if (personalization.occupation.trim()) {
    profileParts.push(`Role / occupation: ${personalization.occupation.trim()}`);
  }
  if (personalization.aboutYou.trim()) {
    profileParts.push(`User background: ${personalization.aboutYou.trim()}`);
  }
  if (profileParts.length > 0) {
    lines.push(`User Profile:\n${profileParts.map((p) => `- ${p}`).join('\n')}`);
  }

  if (personalization.customInstructions.trim()) {
    lines.push(`Custom Instructions:\n${personalization.customInstructions.trim()}`);
  }

  if (personalization.enableAgentsMd && personalization.agentsMdContent.trim()) {
    lines.push(
      `AGENTS.md Workspace Rules:\n${personalization.agentsMdContent.trim().slice(0, 2400)}`
    );
  }

  if (allMatched.length > 0) {
    lines.push(
      `Active Knowledge Rules:\n${allMatched
        .map((r) => `- [${r.title} (${r.scope === 'always' ? 'Always' : r.trigger})]: ${r.content}`)
        .join('\n')}`
    );
  }

  return {
    instructionText: lines.join('\n\n'),
    matchedRules: allMatched,
  };
}

export function extractSuggestedKnowledge(params: {
  prompt: string;
  existingRules: KnowledgeRule[];
}): SuggestedKnowledgeItem | undefined {
  const clean = params.prompt.trim();
  if (clean.length < 18) return undefined;

  const existingLower = params.existingRules.map((r) =>
    `${r.title} ${r.content}`.toLowerCase()
  );

  // Explicit preference declaration patterns
  const patterns: Array<{
    regex: RegExp;
    build: (match: RegExpMatchArray) => { title: string; trigger: string; scope: 'always' | 'conditional'; content: string };
  }> = [
    {
      regex: /(?:please\s+)?(?:always|from now on|remember to|make sure you)\s+([^.!?\n]{10,130})/i,
      build: (m) => {
        const body = m[1].trim().replace(/^[,\s]+|[.\s]+$/g, '');
        return {
          title: body.length > 42 ? `${body.slice(0, 39)}...` : body,
          trigger: 'always',
          scope: 'always',
          content: `User preference: ${body}`,
        };
      },
    },
    {
      regex: /\b(?:my|our)\s+(?:company|brand|product|startup|team)\s+(?:is|name is|focuses on)\s+([^.!?\n]{6,120})/i,
      build: (m) => {
        const body = m[1].trim();
        return {
          title: `Workspace brand: ${body.slice(0, 36)}`,
          trigger: 'When drafting product copy, emails, or strategy decks',
          scope: 'conditional',
          content: `Workspace organization context: ${body}`,
        };
      },
    },
    {
      regex: /\b(?:format|output|write)\s+(?:all|every|reports?|summaries|outputs?)\s+in\s+(markdown|json|yaml|bullets|english|french|spanish|ngn|usd|eur)\b([^.!?\n]{0,80})/i,
      build: (m) => {
        const fmt = `${m[1]}${m[2] ?? ''}`.trim();
        return {
          title: `Default format: ${m[1].toUpperCase()}`,
          trigger: 'When generating deliverables and reports',
          scope: 'conditional',
          content: `Format outputs in ${fmt}.`,
        };
      },
    },
  ];

  for (const p of patterns) {
    const m = clean.match(p.regex);
    if (!m) continue;
    const built = p.build(m);
    const duplicate = existingLower.some(
      (ex) =>
        ex.includes(built.content.toLowerCase().slice(0, 24)) ||
        ex.includes(built.title.toLowerCase())
    );
    if (duplicate) return undefined;

    return {
      id: `sk-${Date.now()}`,
      ...built,
    };
  }

  return undefined;
}

export function parseStructuredAssistantExtras(rawContent: string): {
  cleanedContent: string;
  clarification?: ClarificationCard;
  suggestedKnowledge?: SuggestedKnowledgeItem;
} {
  let cleaned = rawContent;
  let clarification: ClarificationCard | undefined;
  let suggestedKnowledge: SuggestedKnowledgeItem | undefined;

  const clarifyMatch = cleaned.match(/\[ORBIT_CLARIFY\]([\s\S]*?)\[\/ORBIT_CLARIFY\]/);
  if (clarifyMatch) {
    cleaned = cleaned.replace(clarifyMatch[0], '').trim();
    try {
      const parsed = JSON.parse(clarifyMatch[1].trim()) as {
        question?: unknown;
        multiSelect?: unknown;
        options?: Array<{ id?: unknown; label?: unknown; description?: unknown } | string>;
      };
      if (typeof parsed.question === 'string' && Array.isArray(parsed.options) && parsed.options.length > 0) {
        const options = parsed.options
          .map((opt, idx) => {
            if (typeof opt === 'string') {
              return { id: `opt-${idx + 1}`, label: opt.trim() };
            }
            if (opt && typeof opt.label === 'string') {
              return {
                id: typeof opt.id === 'string' ? opt.id : `opt-${idx + 1}`,
                label: opt.label.trim(),
                description:
                  typeof opt.description === 'string' ? opt.description.trim() : undefined,
              };
            }
            return null;
          })
          .filter((x): x is { id: string; label: string; description?: string } => Boolean(x && x.label));

        if (options.length > 0) {
          clarification = {
            id: `clarify-${Date.now()}`,
            question: parsed.question.trim(),
            multiSelect: Boolean(parsed.multiSelect),
            options: options.slice(0, 5),
          };
        }
      }
    } catch {
      // Ignore malformed tag JSON safely
    }
  }

  const knowMatch = cleaned.match(
    /\[ORBIT_SUGGEST_KNOWLEDGE\]([\s\S]*?)\[\/ORBIT_SUGGEST_KNOWLEDGE\]/
  );
  if (knowMatch) {
    cleaned = cleaned.replace(knowMatch[0], '').trim();
    try {
      const parsed = JSON.parse(knowMatch[1].trim()) as {
        title?: unknown;
        trigger?: unknown;
        scope?: unknown;
        content?: unknown;
      };
      if (typeof parsed.title === 'string' && typeof parsed.content === 'string') {
        suggestedKnowledge = {
          id: `sk-ai-${Date.now()}`,
          title: parsed.title.trim(),
          trigger:
            typeof parsed.trigger === 'string' && parsed.trigger.trim()
              ? parsed.trigger.trim()
              : 'always',
          scope: parsed.scope === 'conditional' ? 'conditional' : 'always',
          content: parsed.content.trim(),
        };
      }
    } catch {
      // Ignore malformed tag JSON safely
    }
  }

  return {
    cleanedContent: cleaned,
    clarification,
    suggestedKnowledge,
  };
}

export type TaskFileCategory = 'document' | 'image' | 'link';

export interface TaskFileEntry {
  id: string;
  name: string;
  category: TaskFileCategory;
  subtitle: string;
  artifactId?: string;
  sourceName?: string;
  url?: string;
  thumbnailUrl?: string;
  libraryFile?: LibraryFile;
}

export function extractTaskFiles(params: {
  messages: ChatMessage[];
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  libraryFiles: LibraryFile[];
}): TaskFileEntry[] {
  const entries: TaskFileEntry[] = [];
  const seen = new Set<string>();

  const artifactsList = [
    ...(params.activeArtifact ? [params.activeArtifact] : []),
    ...Object.values(params.artifactsById),
  ];

  for (const art of artifactsList) {
    const key = `art:${art.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      id: key,
      name: art.title,
      category: art.kind === 'image' ? 'image' : 'document',
      subtitle:
        art.kind === 'image'
          ? `${art.aspectRatio || '1:1'} Design · v${art.version}`
          : `${art.kind.toUpperCase()} deliverable · v${art.version}`,
      artifactId: art.id,
      thumbnailUrl: art.imageUrl,
    });
  }

  for (const msg of params.messages) {
    for (const src of msg.attachedSources ?? []) {
      const key = `file:${src.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const lib = params.libraryFiles.find((f) => f.name.toLowerCase() === src.toLowerCase());
      const isImg =
        /\.(png|jpe?g|webp|gif|svg)$/i.test(src) ||
        Boolean(lib?.mimeType?.startsWith('image/'));
      entries.push({
        id: key,
        name: src,
        category: isImg ? 'image' : 'document',
        subtitle: lib ? `${lib.typeLabel} · ${lib.sizeLabel}` : 'Attached context file',
        sourceName: src,
        libraryFile: lib,
      });
    }

    for (const cit of msg.citations ?? []) {
      const mdLink = cit.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (mdLink) {
        const key = `url:${mdLink[2]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
          id: key,
          name: mdLink[1],
          category: 'link',
          subtitle: mdLink[2],
          url: mdLink[2],
        });
      } else if (/^https?:\/\//i.test(cit)) {
        const key = `url:${cit}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
          id: key,
          name: cit,
          category: 'link',
          subtitle: 'Verified web source',
          url: cit,
        });
      } else {
        const key = `file:${cit.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const lib = params.libraryFiles.find((f) => f.name.toLowerCase() === cit.toLowerCase());
        entries.push({
          id: key,
          name: cit,
          category: 'document',
          subtitle: lib ? `${lib.typeLabel} · ${lib.sizeLabel}` : 'Referenced workspace file',
          sourceName: cit,
          libraryFile: lib,
        });
      }
    }
  }

  return entries;
}

export interface SettingsSearchEntry {
  tab: CanonicalSettingsTab;
  tabLabel: string;
  sectionTitle: string;
  keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  {
    tab: 'account',
    tabLabel: 'Account',
    sectionTitle: 'Profile, Role & Timezone',
    keywords: 'name email role timezone profile identity account avatar',
  },
  {
    tab: 'account',
    tabLabel: 'Account',
    sectionTitle: 'Cloud Sync & Session (Supabase)',
    keywords: 'supabase sign in sign up sync cloud backup account status',
  },
  {
    tab: 'usage',
    tabLabel: 'Usage & Tokens',
    sectionTitle: 'Workspace Token Allowance & Refill',
    keywords: 'tokens balance credits top up refill reset usage quota monthly limit',
  },
  {
    tab: 'usage',
    tabLabel: 'Usage & Tokens',
    sectionTitle: 'Token Usage History Ledger',
    keywords: 'history tokens spent saved breakdown model analytics logs',
  },
  {
    tab: 'general',
    tabLabel: 'General',
    sectionTitle: 'Theme, Accent Color & Interface Scale',
    keywords: 'dark light theme accent color font size compact standard density appearance',
  },
  {
    tab: 'general',
    tabLabel: 'General',
    sectionTitle: 'Chat & Execution Defaults',
    keywords: 'default mode chat agent auto steer queue while running tone voice dictionary',
  },
  {
    tab: 'general',
    tabLabel: 'General',
    sectionTitle: 'Notifications & Completion Sound Alert',
    keywords: 'alerts chime sound audio schedule digests approval integration notifications',
  },
  {
    tab: 'personalization',
    tabLabel: 'Personalization',
    sectionTitle: 'About You, Custom Instructions & AGENTS.md',
    keywords: 'nickname occupation custom instructions system prompt agents.md rules behavior',
  },
  {
    tab: 'personalization',
    tabLabel: 'Personalization',
    sectionTitle: 'Dynamic Knowledge Bank & Context Triggers',
    keywords: 'knowledge rules always conditional memory auto extract preferences',
  },
  {
    tab: 'mail',
    tabLabel: 'Mail Orbit',
    sectionTitle: 'Email-to-Task Forwarding & Approved Senders',
    keywords: 'mail orbit email forward tasks inbox senders automation trigger',
  },
  {
    tab: 'data',
    tabLabel: 'Data controls',
    sectionTitle: 'Pre-send Safety & Retention Policy',
    keywords: 'privacy approval confirm external actions task history retention',
  },
  {
    tab: 'data',
    tabLabel: 'Data controls',
    sectionTitle: 'Task Archive, Shared Links & Workspace Backup',
    keywords: 'archive restore shared links revoke export json import reset workspace',
  },
  {
    tab: 'engine',
    tabLabel: 'Orbit Engine',
    sectionTitle: 'Smart Model Routing, Failover & MCP Supervision',
    keywords: 'model router failover compression bandwidth local memory mcp policy ollama',
  },
  {
    tab: 'shortcuts',
    tabLabel: 'Shortcuts',
    sectionTitle: 'Keyboard Shortcuts & Command Palette',
    keywords: 'hotkeys shortcuts keybindings cmd+k command palette',
  },
];

export function filterSettingsSearch(query: string): SettingsSearchEntry[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return SETTINGS_SEARCH_INDEX;
  return SETTINGS_SEARCH_INDEX.filter(
    (entry) =>
      entry.tabLabel.toLowerCase().includes(clean) ||
      entry.sectionTitle.toLowerCase().includes(clean) ||
      entry.keywords.toLowerCase().includes(clean)
  );
}

export interface AccentPreset {
  id: AccentColorId;
  label: string;
  swatchHex: string;
  light: {
    teal: string;
    tealStrong: string;
    tealHover: string;
    tealSoft: string;
    tealBorder: string;
    tealTextStrong: string;
  };
  dark: {
    teal: string;
    tealStrong: string;
    tealHover: string;
    tealSoft: string;
    tealBorder: string;
    tealTextStrong: string;
  };
}

export const ACCENT_COLOR_PRESETS: AccentPreset[] = [
  {
    id: 'default',
    label: 'Orbit Teal',
    swatchHex: '#0e7c7b',
    light: {
      teal: '#0e7c7b',
      tealStrong: '#0d6e6e',
      tealHover: '#0a5959',
      tealSoft: '#e6f4f1',
      tealBorder: '#cbe7e4',
      tealTextStrong: '#0b5b5a',
    },
    dark: {
      teal: '#2dd4bf',
      tealStrong: '#0f766e',
      tealHover: '#115e59',
      tealSoft: '#0d2f33',
      tealBorder: '#1d5d63',
      tealTextStrong: '#5eead4',
    },
  },
  {
    id: 'blue',
    label: 'Cobalt Blue',
    swatchHex: '#2563eb',
    light: {
      teal: '#2563eb',
      tealStrong: '#1d4ed8',
      tealHover: '#1e40af',
      tealSoft: '#eff6ff',
      tealBorder: '#bfdbfe',
      tealTextStrong: '#1e3a8a',
    },
    dark: {
      teal: '#60a5fa',
      tealStrong: '#1d4ed8',
      tealHover: '#1e40af',
      tealSoft: '#172554',
      tealBorder: '#1e40af',
      tealTextStrong: '#93c5fd',
    },
  },
  {
    id: 'green',
    label: 'Forest Green',
    swatchHex: '#059669',
    light: {
      teal: '#059669',
      tealStrong: '#047857',
      tealHover: '#065f46',
      tealSoft: '#ecfdf5',
      tealBorder: '#a7f3d0',
      tealTextStrong: '#064e3b',
    },
    dark: {
      teal: '#34d399',
      tealStrong: '#047857',
      tealHover: '#065f46',
      tealSoft: '#062c22',
      tealBorder: '#065f46',
      tealTextStrong: '#6ee7b7',
    },
  },
  {
    id: 'purple',
    label: 'Royal Iris',
    swatchHex: '#7c3aed',
    light: {
      teal: '#7c3aed',
      tealStrong: '#6d28d9',
      tealHover: '#5b21b6',
      tealSoft: '#f5f3ff',
      tealBorder: '#ddd6fe',
      tealTextStrong: '#4c1d95',
    },
    dark: {
      teal: '#a78bfa',
      tealStrong: '#6d28d9',
      tealHover: '#5b21b6',
      tealSoft: '#2e1065',
      tealBorder: '#4c1d95',
      tealTextStrong: '#c4b5fd',
    },
  },
  {
    id: 'orange',
    label: 'Amber Copper',
    swatchHex: '#d97706',
    light: {
      teal: '#c2410c',
      tealStrong: '#9a3412',
      tealHover: '#7c2d12',
      tealSoft: '#fff7ed',
      tealBorder: '#fed7aa',
      tealTextStrong: '#7c2d12',
    },
    dark: {
      teal: '#fb923c',
      tealStrong: '#c2410c',
      tealHover: '#9a3412',
      tealSoft: '#351708',
      tealBorder: '#7c2d12',
      tealTextStrong: '#fdba74',
    },
  },
  {
    id: 'pink',
    label: 'Rose Berry',
    swatchHex: '#db2777',
    light: {
      teal: '#be185d',
      tealStrong: '#9d174d',
      tealHover: '#831843',
      tealSoft: '#fdf2f8',
      tealBorder: '#fbcfe8',
      tealTextStrong: '#831843',
    },
    dark: {
      teal: '#f472b6',
      tealStrong: '#be185d',
      tealHover: '#9d174d',
      tealSoft: '#3b0a22',
      tealBorder: '#831843',
      tealTextStrong: '#f9a8d4',
    },
  },
  {
    id: 'slate',
    label: 'Graphite',
    swatchHex: '#334155',
    light: {
      teal: '#334155',
      tealStrong: '#1e293b',
      tealHover: '#0f172a',
      tealSoft: '#f1f5f9',
      tealBorder: '#cbd5e1',
      tealTextStrong: '#0f172a',
    },
    dark: {
      teal: '#cbd5e1',
      tealStrong: '#475569',
      tealHover: '#334155',
      tealSoft: '#1e293b',
      tealBorder: '#475569',
      tealTextStrong: '#f1f5f9',
    },
  },
];

export function computeWorkspaceAppearanceTokens(params: {
  theme: ThemeMode;
  accentColor?: AccentColorId;
  fontSizePx?: number;
  uiDensity?: UiDensity;
}): {
  cssVars: Record<string, string>;
  fontSizePx: number;
  uiDensity: UiDensity;
} {
  const preset =
    ACCENT_COLOR_PRESETS.find((p) => p.id === params.accentColor) ?? ACCENT_COLOR_PRESETS[0];
  const palette = params.theme === 'dark' ? preset.dark : preset.light;
  const fontSizePx =
    typeof params.fontSizePx === 'number'
      ? Math.min(16, Math.max(12, Math.round(params.fontSizePx)))
      : 14;
  const uiDensity: UiDensity = params.uiDensity === 'compact' ? 'compact' : 'standard';

  return {
    fontSizePx,
    uiDensity,
    cssVars: {
      '--orbit-teal': palette.teal,
      '--orbit-teal-strong': palette.tealStrong,
      '--orbit-teal-strong-hover': palette.tealHover,
      '--orbit-teal-soft': palette.tealSoft,
      '--orbit-teal-border': palette.tealBorder,
      '--orbit-teal-text-strong': palette.tealTextStrong,
      '--orbit-font-size': `${fontSizePx}px`,
    },
  };
}

export function applyWorkspaceAppearance(
  params: {
    theme: ThemeMode;
    accentColor?: AccentColorId;
    fontSizePx?: number;
    uiDensity?: UiDensity;
  },
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): void {
  if (!doc) return;
  const computed = computeWorkspaceAppearanceTokens(params);
  const root = doc.documentElement;
  for (const [key, val] of Object.entries(computed.cssVars)) {
    root.style.setProperty(key, val);
  }
  root.dataset.density = computed.uiDensity;
  root.style.fontSize = `${computed.fontSizePx}px`;
}

export function applyVoiceDictionaryTerms(
  transcript: string,
  dictionary: string[] | undefined
): string {
  if (!transcript || !dictionary || dictionary.length === 0) return transcript;
  let result = transcript;
  for (const rawTerm of dictionary) {
    const term = rawTerm.trim();
    if (!term) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    result = result.replace(regex, term);
  }
  return result;
}

export function playCompletionChime(): void {
  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? (window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext)
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.25);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 600);
  } catch {
    // Ignore restricted AudioContext environments (headless browsers / autoplay guards)
  }
}
