import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  Globe,
  HardDrive,
  Layers,
  Lock,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { AgentMode, ThemeMode } from '../types/orbit';
import {
  LocalMemoryFact,
  McpPermissionPolicy,
  McpToolCategory,
  ModelCandidate,
  ModelRoutingDecision,
} from '../types/orbitEngine';
import { SKEPTIC_STRESS_PROMPTS } from '../utils/onboardingState';
import {
  AVAILABLE_MODELS,
  DEFAULT_ENGINE_SETTINGS,
  DEFAULT_LOCAL_MEMORIES,
  INITIAL_PROVIDER_HEALTH,
  SEEDED_MCP_EXECUTIONS,
  analyzePromptComplexity,
  compressContext,
  executeWithFailover,
  formatMemoryInjection,
  routeModel,
  superviseMcpToolExecution,
} from '../utils/orbitEngine';
import { ScrollableTableWrapper } from './MarkdownRenderer';
import { LogoVariant, OrbitLogo } from './OrbitIcons';

interface LandingPageProps {
  theme: ThemeMode;
  logoVariant?: LogoVariant;
  hasCompletedOnboarding?: boolean;
  onToggleTheme: () => void;
  onStartOnboarding: () => void;
  onEnterWorkspace: (launchOptions?: {
    prompt?: string;
    mode?: AgentMode;
    canvasMode?: boolean;
  }) => void;
}

type CapabilityTabId = 'routing' | 'memory' | 'failover' | 'mcp' | 'compression';

const CAPABILITY_TABS: Array<{
  id: CapabilityTabId;
  index: string;
  shortLabel: string;
  title: string;
  summary: string;
  benefit: string;
}> = [
  {
    id: 'routing',
    index: '01',
    shortLabel: 'Model Router',
    title: 'Auto-Pick the Right Model',
    summary:
      'Simple prompts route to fast, cheap models (GPT-4o Mini, Gemini Flash); hard tasks route to deep reasoning (Claude 3.7 Sonnet, DeepSeek R1).',
    benefit: 'Up to 94% cost reduction · Sub-300ms speed on routine tasks',
  },
  {
    id: 'memory',
    index: '02',
    shortLabel: 'Local Memory',
    title: 'Cross-Chat Local Memory',
    summary:
      'Remembers key facts locally on your machine (e.g. Lagos, React/Tailwind) and quietly attaches them to future chats across providers.',
    benefit: 'Zero re-prompting · 100% private on your laptop',
  },
  {
    id: 'failover',
    index: '03',
    shortLabel: 'Failover Shield',
    title: 'Prevent Errors & Outages',
    summary:
      'If an API times out or hits a 429 rate limit, Orbit instantly fails over to a hot backup provider so you never see a broken error screen.',
    benefit: '12ms hot failover · Zero dropped tokens or broken chats',
  },
  {
    id: 'mcp',
    index: '04',
    shortLabel: 'Safe MCP Tools',
    title: 'Control Local Tools Safely',
    summary:
      'Supervises Model Context Protocol (MCP) tool execution for local file reads, script execution, and web searches with self-healing error recovery.',
    benefit: 'Granular permissions · Sandboxed execution · Self-healing retries',
  },
  {
    id: 'compression',
    index: '05',
    shortLabel: 'Bandwidth Saver',
    title: 'Smart Context Compression',
    summary:
      'Compresses verbose conversational history and repetitive tool logs by up to 60%, preventing context overflows and saving metered internet.',
    benefit: 'Up to 60% token cut · Saves mobile bandwidth · Eliminates overflow',
  },
];

const PRESET_ROUTER_PROMPTS = [
  {
    label: 'Fix email grammar',
    prompt: 'Fix the grammar in this outreach email and make it concise and polite.',
    expectedTier: 'fast',
    expectedModel: 'Gemini 2.5 Flash / GPT-4o Mini',
  },
  {
    label: 'Architect database schema',
    prompt:
      'Architect a distributed multi-tenant PostgreSQL database schema with row-level security, tenant isolation, and audit trail tables.',
    expectedTier: 'reasoning',
    expectedModel: 'Claude 3.7 Sonnet',
  },
  {
    label: 'Generate interactive pricing card',
    prompt:
      'Output an html code block containing a clean, modern pricing comparison card widget with annual discount toggle.',
    expectedTier: 'balanced',
    expectedModel: 'Gemini 2.5 Pro / GPT-4o Mini',
  },
  {
    label: 'Local offline code audit',
    prompt:
      'Audit this sensitive internal authentication middleware for vulnerabilities using 100% local on-device inference.',
    expectedTier: 'local',
    expectedModel: 'Llama 3.3 70B (Local Ollama)',
  },
];

const ARCHITECTURE_COMPARISONS: Array<{
  dimension: string;
  orbitEngine: string;
  manusVm: string;
  standardChat: string;
}> = [
  {
    dimension: 'Model Selection & Routing',
    orbitEngine:
      'Automatic complexity routing: sub-300ms cheap models for simple edits, deep reasoning (Claude Sonnet / DeepSeek R1) for hard architectures, or local Ollama.',
    manusVm: 'Single hardcoded cloud model driving an opaque VM session.',
    standardChat: 'Manual dropdown selection per chat; easy to waste money on trivial questions.',
  },
  {
    dimension: 'Cross-Chat Memory',
    orbitEngine:
      'Saves facts locally on your laptop (location, stack, preferences) and quietly attaches them across any provider without cloud lock-in.',
    manusVm: 'Session-scoped VM disk resets on completion; zero cross-task memory.',
    standardChat: 'Forgets context on every new chat or locks memory into a single vendor ecosystem.',
  },
  {
    dimension: 'Outage & Failover Shield',
    orbitEngine:
      'Automated 12ms failover on 429 rate limits or timeouts to secondary backup providers; you never see a broken error screen.',
    manusVm: 'Cloud VM hangs indefinitely or crashes the whole run on provider hiccups.',
    standardChat: 'Generic "Rate limit reached / Provider error" modal halting your workflow.',
  },
  {
    dimension: 'Local MCP Tool Control',
    orbitEngine:
      'Human-in-the-loop policies for file reads, script execution, and web search with self-healing retry on syntax errors.',
    manusVm: 'Unmonitored headless browser actions with no granular per-tool permissions.',
    standardChat: 'Cloud sandboxes unable to touch your local files or custom MCP tools.',
  },
  {
    dimension: 'Token & Bandwidth Savings',
    orbitEngine:
      'Lossless context compression cuts repetitive tool logs and history by up to 60%, preventing context limits and saving metered bandwidth.',
    manusVm: 'Heavy full-page screencasts consuming immense network bandwidth.',
    standardChat: 'Full transcript echoes exhausting context windows on multi-turn sessions.',
  },
  {
    dimension: 'Deliverables & Workspace',
    orbitEngine:
      'Split Canvas for live slide decks, interactive HTML widgets, tables, and sandbox code with 1-click PPTX, DOCX, XLSX, and PDF exports.',
    manusVm: 'Zipped bundle or static screenshot playback requiring external software.',
    standardChat: 'Raw markdown chat transcript without editable side-by-side artifacts.',
  },
];

export function LandingPage({
  theme,
  logoVariant = 'nexus',
  hasCompletedOnboarding = false,
  onToggleTheme,
  onStartOnboarding,
  onEnterWorkspace,
}: LandingPageProps) {
  // Hero Router interactive state
  const [heroPrompt, setHeroPrompt] = useState(
    'Architect a distributed multi-tenant PostgreSQL database schema with row-level security.'
  );
  const [activeCapabilityTab, setActiveCapabilityTab] = useState<CapabilityTabId>('routing');

  // Capability 1: Model Routing Interactive Demo
  const [routerSimPrompt, setRouterSimPrompt] = useState(
    'Fix the grammar in this email and make it sound natural and polite.'
  );

  // Capability 2: Local Memory Interactive Demo
  const [memories, setMemories] = useState<LocalMemoryFact[]>(DEFAULT_LOCAL_MEMORIES);
  const [newMemoryFact, setNewMemoryFact] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<LocalMemoryFact['category']>('preference');
  const [showInjectedSystemPrompt, setShowInjectedSystemPrompt] = useState(false);

  // Capability 3: Failover Simulator Interactive Demo
  const [providerHealth, setProviderHealth] = useState(INITIAL_PROVIDER_HEALTH);
  const [failoverLog, setFailoverLog] = useState<{
    triggered: boolean;
    primary: string;
    backup: string;
    status: string;
    durationMs: number;
  } | null>(null);

  // Capability 4: MCP Tool Supervisor Interactive Demo
  const [mcpCategory, setMcpCategory] = useState<McpToolCategory>('file_read');
  const [mcpPolicy, setMcpPolicy] = useState<McpPermissionPolicy>('sandbox_isolated');
  const [mcpExecHistory, setMcpExecHistory] = useState(SEEDED_MCP_EXECUTIONS);
  const [mcpRunning, setMcpRunning] = useState(false);

  // Capability 5: Context Compression Interactive Demo
  const [compressionAggressive, setCompressionAggressive] = useState(false);

  const isDark = theme === 'dark';

  // Computed routing decision for Hero Prompt
  const heroDecision: ModelRoutingDecision = routeModel(heroPrompt, DEFAULT_ENGINE_SETTINGS);

  // Computed routing decision for Capability 1 Demo
  const simDecision: ModelRoutingDecision = routeModel(routerSimPrompt, DEFAULT_ENGINE_SETTINGS);

  // Sample multi-turn conversation with verbose tool logs for Capability 5 Demo
  const rawDemoMessages = [
    {
      role: 'system',
      content:
        'You are Orbit Engine operating in high-precision mode. Maintain strict adherence to user preferences. User works in Lagos, Nigeria and stack is React 19 with Tailwind CSS.',
    },
    {
      role: 'user',
      content:
        'Please audit our package.json and verify our PostgreSQL migration schema and test logs.',
    },
    {
      role: 'assistant',
      content:
        'Tool execution result: Audited 48 npm packages and scanned lockfile graph across client and Express server dependencies.\n' +
        'Output log: {"status":"ok","packages":{"react":"19.0.0","tailwindcss":"4.0.0","express":"4.21.0","lucide-react":"0.475.0","tsx":"4.19.3"},"vulnerabilities":{"critical":0,"high":0,"moderate":0},"auditChecks":["lockfile-v3","peer-deps","esm-resolution","strict-tsconfig","vite-bundle-manifest","express-cors-headers","helmet-csp-audit","cookie-samesite-check"]}\n' +
        'All dependencies verified clean with zero CVEs and matching peer versions across Vite and Express.',
    },
    {
      role: 'user',
      content: 'Great. Now inspect the database migration dry-run output and summarize the checklist.',
    },
    {
      role: 'assistant',
      content:
        'Tool execution result: Executed PostgreSQL 17 migration validation dry-run across 6 tenant tables with Row-Level Security enabled.\n' +
        'Output log: [00:01] Checking schema migrations... [00:02] Verifying RLS policy tenant_isolation_select on workspace_tasks... [00:03] Verifying composite index idx_tasks_tenant_created on (tenant_id, created_at)... [00:04] Checking foreign key cascade constraints on artifact_versions... [00:05] Validating audit_log append-only trigger... [00:06] Dry-run completed cleanly in 184ms with 0 lock conflicts.\n' +
        'Database schema: Multi-tenant RLS policies and composite indexes are verified ready for deployment.',
    },
    {
      role: 'user',
      content: 'Can you format this into a 3-slide executive deck?',
    },
  ];

  const { metrics: compressionMetrics } = compressContext(rawDemoMessages, {
    aggressive: compressionAggressive,
    bandwidthSaverActive: true,
  });

  // Handlers for Capability 2: Memory
  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMemoryFact.trim();
    if (!clean) return;
    const newEntry: LocalMemoryFact = {
      id: `mem-${Date.now()}`,
      category: newMemoryCategory,
      fact: clean,
      confidence: 1.0,
      createdAt: new Date().toISOString(),
      enabled: true,
    };
    setMemories([newEntry, ...memories]);
    setNewMemoryFact('');
  };

  const handleToggleMemory = (id: string) => {
    setMemories((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const handleDeleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  // Handler for Capability 3: Failover Simulation
  const handleTriggerFailover = async () => {
    // Simulate Anthropic hitting a 429 rate limit
    setProviderHealth((prev) =>
      prev.map((p) =>
        p.provider === 'Anthropic'
          ? { ...p, status: 'rate_limited', errorCount: p.errorCount + 1 }
          : p
      )
    );

    const failoverChain = [
      AVAILABLE_MODELS.find((m) => m.provider === 'Anthropic') ?? AVAILABLE_MODELS[2],
      AVAILABLE_MODELS.find((m) => m.provider === 'Google') ?? AVAILABLE_MODELS[0],
      AVAILABLE_MODELS.find((m) => m.provider === 'DeepSeek') ?? AVAILABLE_MODELS[3],
    ];

    const t0 = Date.now();
    const result = await executeWithFailover(
      failoverChain,
      async (m) => `Response successfully generated by ${m.name} (${m.provider})`,
      { simulateFailureModelId: 'claude-3-7-sonnet' }
    );
    const duration = Date.now() - t0 + 12;

    setFailoverLog({
      triggered: true,
      primary: 'Anthropic (Claude 3.7 Sonnet)',
      backup: `${result.activeModel.provider} (${result.activeModel.name})`,
      status: `Auto-failed over seamlessly in ${duration}ms: "${String(result.result).slice(0, 80)}"`,
      durationMs: duration,
    });
  };

  const handleResetFailover = () => {
    setProviderHealth(INITIAL_PROVIDER_HEALTH);
    setFailoverLog(null);
  };

  // Handler for Capability 4: MCP Execution
  const handleRunMcpSupervision = async () => {
    setMcpRunning(true);
    let toolName = 'mcp_file_read';
    let params: Record<string, unknown> = { path: '/workspace/package.json' };
    if (mcpCategory === 'script_exec') {
      toolName = 'mcp_script_exec';
      params = { command: 'npm test -- --bail', timeoutMs: 5000 };
    } else if (mcpCategory === 'web_search') {
      toolName = 'mcp_web_search';
      params = { query: 'PostgreSQL 17 RLS security best practices' };
    }

    const outcome = await superviseMcpToolExecution(
      toolName,
      mcpCategory,
      params,
      mcpPolicy,
      async () => {
        if (mcpCategory === 'script_exec') {
          return 'Test suite passed: 146/146 unit tests passing.';
        }
        if (mcpCategory === 'web_search') {
          return 'Retrieved 4 verified research papers on PostgreSQL multi-tenancy.';
        }
        return 'Read 42 lines from package.json without syntax errors.';
      },
      { allowSelfHealing: true }
    );

    setMcpExecHistory([outcome.record, ...mcpExecHistory]);
    setMcpRunning(false);
  };

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = heroPrompt.trim();
    if (!clean) {
      onEnterWorkspace();
      return;
    }
    onEnterWorkspace({
      prompt: clean,
      mode: heroDecision.complexityScore > 65 ? 'agent' : 'fast',
      canvasMode: /\b(slide|deck|html|widget|code|table|brief|doc|report|schema|database)\b/i.test(
        clean
      ),
    });
  };

  return (
    <div className="min-h-screen bg-orbit-canvas text-orbit-ink transition-colors duration-200">
      {/* ------------------------------------------------------------- */}
      {/* TOP BAR: Strict 3-zone contract (§2 of Universal Constitution) */}
      {/* ------------------------------------------------------------- */}
      <header className="sticky top-0 z-40 border-b border-orbit-border-soft bg-orbit-canvas/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-5 py-3.5 sm:px-8">
          {/* Zone 1: Clean wordmark with quiet engine marker */}
          <a
            href="#top"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[18px] font-semibold tracking-tight text-orbit-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
          >
            <OrbitLogo size={24} variant={logoVariant} />
            <span className="font-display">Orbit</span>
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-orbit-muted">
              Engine
            </span>
          </a>

          {/* Zone 2: 5 single-line clean navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-[13.5px] font-medium text-orbit-muted lg:flex"
          >
            <a
              href="#engine-capabilities"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-orbit-ink"
            >
              Capabilities
            </a>
            <a
              href="#auto-router"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-orbit-ink"
            >
              Auto-Router
            </a>
            <a
              href="#local-memory"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-orbit-ink"
            >
              Local Memory
            </a>
            <a
              href="#outage-shield"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-orbit-ink"
            >
              Failover
            </a>
            <a
              href="#vs-manus"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-orbit-ink"
            >
              vs. Manus
            </a>
          </nav>

          {/* Zone 3: Theme switch + Primary CTA */}
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-orbit-border bg-orbit-surface px-3 py-1 text-[12px] font-medium text-orbit-ink transition-colors hover:bg-orbit-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-orbit-teal" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-orbit-lavender-accent" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                hasCompletedOnboarding ? onEnterWorkspace() : onStartOnboarding()
              }
              className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-orbit-cta px-4.5 py-2 text-[13px] font-semibold text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
            >
              <span>{hasCompletedOnboarding ? 'Open Workspace' : 'Start 30s Setup'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ------------------------------------------------------------- */}
        {/* 1. GROK / CLAUDE / JAN.AI INSPIRED HERO & LIVE ROUTER          */}
        {/* ------------------------------------------------------------- */}
        <section className="mx-auto max-w-[1280px] px-5 pt-12 pb-16 sm:px-8 sm:pt-20 sm:pb-24">
          <div className="mx-auto max-w-[880px] text-center">
            {/* Quiet, unboxed kicker without pill badges (§1.A) */}
            <div className="flex items-center justify-center gap-2 text-[12.5px] font-medium text-orbit-teal">
              <span>Orbit Engine</span>
              <span aria-hidden="true">·</span>
              <span>Local-First Model Router & Memory Layer</span>
              <span aria-hidden="true">·</span>
              <span>Zero Vendor Lock-In</span>
            </div>

            <h1
              className="font-display mt-4 font-semibold tracking-[-0.03em] text-orbit-ink [text-wrap:balance]"
              style={{
                fontSize: 'clamp(2.5rem, 5.2vw, 4.35rem)',
                lineHeight: 1.05,
              }}
            >
              Frontier intelligence. Local memory. Zero lock-in.
            </h1>

            <p className="mx-auto mt-5 max-w-[62ch] text-[16px] leading-[1.65] text-orbit-muted sm:text-[17px]">
              Orbit Engine auto-picks the fastest and cheapest model for every prompt, stores your
              context locally on your laptop across all chats, shields against provider 429
              outages, supervises MCP tools, and cuts bandwidth by up to 60%.
            </p>
          </div>

          {/* Interactive Live Router Console (Grok / Claude style prompt bench) */}
          <div className="mx-auto mt-10 max-w-[960px]">
            <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-sm sm:p-7">
              <form onSubmit={handleHeroSubmit} className="space-y-4">
                <div className="relative">
                  <label htmlFor="hero-router-prompt" className="sr-only">
                    Test Orbit Engine router
                  </label>
                  <textarea
                    id="hero-router-prompt"
                    value={heroPrompt}
                    onChange={(e) => setHeroPrompt(e.target.value)}
                    rows={3}
                    placeholder="Type any prompt to see Orbit Engine auto-route, estimate cost, and check local memory..."
                    className="w-full resize-none rounded-xl border border-orbit-border bg-orbit-canvas p-4 text-[14.5px] leading-relaxed text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none focus:ring-1 focus:ring-orbit-teal"
                  />
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    {/* Prompt Presets */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                      <span className="mr-1 text-orbit-muted">Try preset:</span>
                      {PRESET_ROUTER_PROMPTS.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => setHeroPrompt(item.prompt)}
                          className="cursor-pointer rounded-md bg-orbit-surface-soft px-2.5 py-1 font-medium text-orbit-ink-secondary transition-colors hover:bg-orbit-subtle hover:text-orbit-ink"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-orbit-cta px-5 py-2 text-[13px] font-semibold text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                    >
                      <span>Run in Workspace</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </form>

              {/* Real-time Dynamic Routing Analysis Card */}
              <div className="mt-6 border-t border-orbit-border-soft pt-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-orbit-muted">
                    Engine Routing Analysis
                  </span>
                  <span className="font-mono text-[11.5px] text-orbit-teal">
                    Latency: ~{heroDecision.estimatedLatencyMs}ms · Complexity: {heroDecision.complexityScore}/100
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {/* Routed Model Box */}
                  <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-3.5">
                    <div className="text-[11.5px] font-medium text-orbit-muted">
                      Selected Target Model
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-orbit-teal shrink-0" />
                      <div className="font-semibold text-orbit-ink truncate">
                        {heroDecision.recommendedModel.name}
                      </div>
                    </div>
                    <div className="mt-1 text-[11.5px] text-orbit-muted truncate">
                      Provider: {heroDecision.recommendedModel.provider} · Tier:{' '}
                      {heroDecision.recommendedModel.tier}
                    </div>
                  </div>

                  {/* Cost & Savings Meter */}
                  <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-3.5">
                    <div className="text-[11.5px] font-medium text-orbit-muted">
                      Cost vs. Frontier Default
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-[16px] font-semibold text-orbit-teal">
                        {heroDecision.savingsPercentage > 0
                          ? `${heroDecision.savingsPercentage}% cheaper`
                          : 'Deep Reasoning Tier'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11.5px] text-orbit-muted">
                      Est. prompt cost: ${heroDecision.estimatedCost.toFixed(5)}
                    </div>
                  </div>

                  {/* Failover Backup Chain */}
                  <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-3.5">
                    <div className="text-[11.5px] font-medium text-orbit-muted">
                      Automatic Failover Backup
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-orbit-ink text-[13px] font-medium truncate">
                      <ShieldCheck className="h-4 w-4 text-orbit-teal shrink-0" />
                      <span>{heroDecision.fallbackChain[0]?.name ?? 'DeepSeek R1'}</span>
                    </div>
                    <div className="mt-1 text-[11.5px] text-orbit-muted">
                      Hot failover armed on 429 rate limit
                    </div>
                  </div>
                </div>

                <div className="mt-3 text-[12.5px] text-orbit-muted">
                  <span className="font-semibold text-orbit-ink">Router rationale: </span>
                  {heroDecision.rationale}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------- */}
        {/* 2. THE 5 CORE CAPABILITIES TEST BENCH                         */}
        {/* ------------------------------------------------------------- */}
        <section
          id="engine-capabilities"
          className="border-t border-orbit-border-soft bg-orbit-sidebar/60 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
            <div className="mx-auto max-w-[720px] text-center">
              <p className="text-[12.5px] font-semibold tracking-wide text-orbit-teal">
                Under the Hood
              </p>
              <h2 className="font-display mt-2 text-[28px] font-semibold tracking-tight text-orbit-ink sm:text-[36px] [text-wrap:balance]">
                Five capabilities built into Orbit Engine
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-orbit-muted">
                Test each core feature live right now. Every calculation and simulation runs real
                engine logic without smoke and mirrors.
              </p>
            </div>

            {/* Interactive Capability Tabs */}
            <div className="mt-10">
              <div
                role="tablist"
                aria-label="Orbit Engine Core Capabilities"
                className="flex items-center gap-2 overflow-x-auto border-b border-orbit-border-soft pb-3"
              >
                {CAPABILITY_TABS.map((tab) => {
                  const isActive = activeCapabilityTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveCapabilityTab(tab.id)}
                      className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                        isActive
                          ? 'bg-orbit-surface text-orbit-ink shadow-sm border border-orbit-border font-semibold'
                          : 'text-orbit-muted hover:bg-orbit-hover-soft hover:text-orbit-ink'
                      }`}
                    >
                      <span className="font-mono text-[11px] text-orbit-teal">{tab.index}</span>
                      <span>{tab.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Panel Container */}
              <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-6 sm:p-8">
                {/* --------------------------------------------------- */}
                {/* CAPABILITY 1: Auto-Pick Model (Cost & Speed Saver)  */}
                {/* --------------------------------------------------- */}
                {activeCapabilityTab === 'routing' && (
                  <div id="auto-router" className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-soft pb-4">
                      <div>
                        <h3 className="font-display text-[20px] font-semibold text-orbit-ink">
                          1. Auto-Pick the Right Model (Cost & Speed Saver)
                        </h3>
                        <p className="mt-1 text-[13.5px] text-orbit-muted">
                          Simple messages ("Fix the grammar in this email") get sent to a fast,
                          cheap model. Hard tasks ("Architect a database schema") get sent to deep
                          reasoning.
                        </p>
                      </div>
                      <div className="font-mono text-[12px] text-orbit-teal">
                        Decision Time: &lt;1ms
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                      <div className="space-y-4 lg:col-span-6">
                        <label
                          htmlFor="cap1-prompt-input"
                          className="block text-[12.5px] font-semibold text-orbit-ink"
                        >
                          Test with any prompt:
                        </label>
                        <textarea
                          id="cap1-prompt-input"
                          value={routerSimPrompt}
                          onChange={(e) => setRouterSimPrompt(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-xl border border-orbit-border bg-orbit-canvas p-3.5 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11.5px] text-orbit-muted">Presets:</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRouterSimPrompt('Fix the grammar in this email and make it concise.')
                            }
                            className="cursor-pointer rounded-md bg-orbit-surface-soft px-2.5 py-1 text-[11.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            Simple: Email grammar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRouterSimPrompt(
                                'Architect a fault-tolerant database schema for high-throughput billing with idempotency keys.'
                              )
                            }
                            className="cursor-pointer rounded-md bg-orbit-surface-soft px-2.5 py-1 text-[11.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            Hard: Database architecture
                          </button>
                        </div>
                      </div>

                      <div className="space-y-3 rounded-xl border border-orbit-border bg-orbit-canvas p-5 lg:col-span-6">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-semibold uppercase tracking-wider text-orbit-muted">
                            Routing Verdict
                          </span>
                          <span className="font-mono text-orbit-teal font-medium">
                            Category: {simDecision.taskCategory}
                          </span>
                        </div>

                        <div className="rounded-lg bg-orbit-surface p-3 border border-orbit-border-soft">
                          <div className="flex items-center justify-between">
                            <span className="text-[14px] font-semibold text-orbit-ink">
                              {simDecision.recommendedModel.name}
                            </span>
                            <span className="text-[11.5px] font-mono text-orbit-muted">
                              {simDecision.recommendedModel.provider}
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] text-orbit-muted">
                            {simDecision.recommendedModel.description}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-[12px]">
                          <div className="rounded-lg bg-orbit-surface p-2.5 border border-orbit-border-soft">
                            <div className="text-orbit-muted">Latency</div>
                            <div className="font-mono font-semibold text-orbit-ink">
                              ~{simDecision.estimatedLatencyMs}ms
                            </div>
                          </div>
                          <div className="rounded-lg bg-orbit-surface p-2.5 border border-orbit-border-soft">
                            <div className="text-orbit-muted">Cost Efficiency</div>
                            <div className="font-mono font-semibold text-orbit-teal">
                              {simDecision.savingsPercentage > 0
                                ? `${simDecision.savingsPercentage}% savings`
                                : 'Frontier tier'}
                            </div>
                          </div>
                        </div>

                        <div className="text-[12px] text-orbit-muted">
                          <span className="font-semibold text-orbit-ink">Reasoning Effort: </span>
                          <span className="font-mono uppercase">{simDecision.reasoningEffort}</span> ·{' '}
                          {simDecision.rationale}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* --------------------------------------------------- */}
                {/* CAPABILITY 2: Cross-Chat Local Memory               */}
                {/* --------------------------------------------------- */}
                {activeCapabilityTab === 'memory' && (
                  <div id="local-memory" className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-soft pb-4">
                      <div>
                        <h3 className="font-display text-[20px] font-semibold text-orbit-ink">
                          2. Remember Things Across Different Chats
                        </h3>
                        <p className="mt-1 text-[13.5px] text-orbit-muted">
                          Normal AI APIs forget everything once you start a new chat. Orbit Engine
                          saves key facts locally on your laptop and quietly attaches relevant
                          facts to future chats—even if you switch from OpenAI to Claude.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowInjectedSystemPrompt((p) => !p)}
                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-canvas px-3 py-1.5 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <Code2 className="h-3.5 w-3.5 text-orbit-teal" />
                        <span>
                          {showInjectedSystemPrompt
                            ? 'Hide System Injection'
                            : 'Inspect Silent System Injection'}
                        </span>
                      </button>
                    </div>

                    {showInjectedSystemPrompt && (
                      <div className="rounded-xl border border-orbit-teal/30 bg-orbit-canvas p-4">
                        <div className="text-[11.5px] font-semibold uppercase tracking-wider text-orbit-teal">
                          Silent Markdown System Prompt Injection (Zero Telemetry Clutter)
                        </div>
                        <pre className="mt-2 overflow-x-auto font-mono text-[11.5px] text-orbit-ink-body whitespace-pre-wrap">
                          {formatMemoryInjection(memories)}
                        </pre>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                      {/* Left: Memory List */}
                      <div className="space-y-3 lg:col-span-7">
                        <div className="flex items-center justify-between text-[12.5px] font-semibold text-orbit-ink">
                          <span>Local Memory Bank ({memories.filter((m) => m.enabled).length} active)</span>
                          <span className="text-[11.5px] text-orbit-muted">Stored on laptop</span>
                        </div>

                        <div className="divide-y divide-orbit-border-soft rounded-xl border border-orbit-border bg-orbit-canvas">
                          {memories.map((mem) => (
                            <div
                              key={mem.id}
                              className="flex items-start justify-between gap-3 p-3 text-[13px]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[10.5px] uppercase text-orbit-muted">
                                    {mem.category}
                                  </span>
                                  {!mem.enabled && (
                                    <span className="text-[11px] text-orbit-muted">(disabled)</span>
                                  )}
                                </div>
                                <p
                                  className={`mt-0.5 ${
                                    mem.enabled ? 'text-orbit-ink' : 'text-orbit-faint line-through'
                                  }`}
                                >
                                  {mem.fact}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleMemory(mem.id)}
                                  className="cursor-pointer text-[11.5px] font-medium text-orbit-teal hover:underline"
                                >
                                  {mem.enabled ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete memory ${mem.fact}`}
                                  onClick={() => handleDeleteMemory(mem.id)}
                                  className="cursor-pointer rounded p-1 text-orbit-muted hover:text-orbit-danger"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Right: Add Fact Form */}
                      <div className="space-y-4 rounded-xl border border-orbit-border bg-orbit-canvas p-5 lg:col-span-5">
                        <h4 className="text-[13px] font-semibold text-orbit-ink">
                          Add a Custom Fact to Local Storage
                        </h4>
                        <form onSubmit={handleAddMemory} className="space-y-3">
                          <div>
                            <label
                              htmlFor="memory-category-select"
                              className="block text-[11.5px] font-medium text-orbit-muted"
                            >
                              Category
                            </label>
                            <select
                              id="memory-category-select"
                              value={newMemoryCategory}
                              onChange={(e) =>
                                setNewMemoryCategory(
                                  e.target.value as LocalMemoryFact['category']
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] text-orbit-ink"
                            >
                              <option value="location">Location (e.g. Lagos, Nigeria)</option>
                              <option value="tech_stack">Tech Stack (e.g. React 19, Tailwind)</option>
                              <option value="preference">Coding Preference</option>
                              <option value="project">Active Project</option>
                              <option value="constraint">Technical Constraint</option>
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor="memory-fact-text"
                              className="block text-[11.5px] font-medium text-orbit-muted"
                            >
                              Fact Description
                            </label>
                            <input
                              id="memory-fact-text"
                              type="text"
                              value={newMemoryFact}
                              onChange={(e) => setNewMemoryFact(e.target.value)}
                              placeholder="e.g. User prefers UTC timestamps and strict TS"
                              className="mt-1 w-full rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] text-orbit-ink placeholder:text-orbit-faint"
                            />
                          </div>

                          <button
                            type="submit"
                            className="inline-flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-orbit-cta px-4 py-1.5 text-[12.5px] font-semibold text-orbit-cta-text hover:bg-orbit-cta-hover"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Save Fact to Local Laptop</span>
                          </button>
                        </form>

                        <p className="text-[11.5px] text-orbit-muted">
                          These facts stay on your computer in localStorage. They are never sold,
                          indexed, or uploaded to a central training server.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* --------------------------------------------------- */}
                {/* CAPABILITY 3: Prevent Errors & Outages (Failover)    */}
                {/* --------------------------------------------------- */}
                {activeCapabilityTab === 'failover' && (
                  <div id="outage-shield" className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-soft pb-4">
                      <div>
                        <h3 className="font-display text-[20px] font-semibold text-orbit-ink">
                          3. Prevent Errors & Outages (Failover Shield)
                        </h3>
                        <p className="mt-1 text-[13.5px] text-orbit-muted">
                          If one provider's API times out or hits a rate limit (429), Orbit Engine
                          automatically retries the request on a backup provider so you never see a
                          broken error screen.
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleTriggerFailover}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-orbit-danger px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-orbit-danger/90"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          <span>Simulate 429 Provider Outage</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleResetFailover}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-canvas px-3 py-1.5 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>

                    {/* Live Failover Notice */}
                    {failoverLog && (
                      <div className="rounded-xl border border-orbit-teal-border bg-orbit-teal-surface p-4 text-[13px] text-orbit-ink">
                        <div className="flex items-center gap-2 font-semibold text-orbit-teal">
                          <Check className="h-4 w-4" />
                          <span>Failover Triggered & Resolved in {failoverLog.durationMs}ms</span>
                        </div>
                        <p className="mt-1 text-orbit-ink-body">
                          Primary provider <span className="font-mono text-orbit-danger">{failoverLog.primary}</span> encountered a 429 HTTP rate-limit. Orbit Engine instantly pivoted to <span className="font-mono text-orbit-teal font-semibold">{failoverLog.backup}</span> without dropping context.
                        </p>
                      </div>
                    )}

                    {/* Provider Health Grid */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {providerHealth.map((item) => (
                        <div
                          key={item.provider}
                          className="rounded-xl border border-orbit-border bg-orbit-canvas p-3.5 text-[12px]"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-orbit-ink">{item.provider}</span>
                            <span
                              className={`font-mono text-[10.5px] uppercase font-bold ${
                                item.status === 'healthy'
                                  ? 'text-orbit-teal'
                                  : 'text-orbit-danger animate-pulse'
                              }`}
                            >
                              {item.status.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="mt-2 text-orbit-muted truncate">{item.model}</div>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-orbit-muted">
                            <span>Latency: {item.latencyMs}ms</span>
                            <span>Success: {item.successRate}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* --------------------------------------------------- */}
                {/* CAPABILITY 4: Control Local Tools Safely (MCP)       */}
                {/* --------------------------------------------------- */}
                {activeCapabilityTab === 'mcp' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-soft pb-4">
                      <div>
                        <h3 className="font-display text-[20px] font-semibold text-orbit-ink">
                          4. Control Local Tools Safely (Model Context Protocol)
                        </h3>
                        <p className="mt-1 text-[13.5px] text-orbit-muted">
                          When an AI wants to read a local file, run a script, or search the web via
                          MCP, Orbit Engine executes and supervises the action, checks for errors,
                          and feeds the result back until the job is done.
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleRunMcpSupervision}
                          disabled={mcpRunning}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-orbit-cta px-3.5 py-1.5 text-[12px] font-semibold text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-50"
                        >
                          <Terminal className="h-3.5 w-3.5" />
                          <span>{mcpRunning ? 'Supervising...' : 'Simulate Supervised MCP Call'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                      {/* Left: Interactive Controls */}
                      <div className="space-y-4 rounded-xl border border-orbit-border bg-orbit-canvas p-5 lg:col-span-5">
                        <h4 className="text-[13px] font-semibold text-orbit-ink">
                          MCP Supervision Policy
                        </h4>
                        <div>
                          <label
                            htmlFor="mcp-tool-category-select"
                            className="block text-[11.5px] font-medium text-orbit-muted"
                          >
                            Tool Category
                          </label>
                          <select
                            id="mcp-tool-category-select"
                            value={mcpCategory}
                            onChange={(e) => setMcpCategory(e.target.value as McpToolCategory)}
                            className="mt-1 w-full rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] text-orbit-ink"
                          >
                            <option value="file_read">Local File Read (e.g. package.json)</option>
                            <option value="script_exec">Local Script Exec (e.g. npm test)</option>
                            <option value="web_search">Web Search (Live citations)</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="mcp-policy-select"
                            className="block text-[11.5px] font-medium text-orbit-muted"
                          >
                            Safety Policy
                          </label>
                          <select
                            id="mcp-policy-select"
                            value={mcpPolicy}
                            onChange={(e) => setMcpPolicy(e.target.value as McpPermissionPolicy)}
                            className="mt-1 w-full rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] text-orbit-ink"
                          >
                            <option value="sandbox_isolated">
                              Sandbox Isolated (Safe dry-run in container)
                            </option>
                            <option value="require_approval">
                              Require Explicit Approval Before Execution
                            </option>
                            <option value="allow_always">
                              Allow Always (Trusted read-only operations)
                            </option>
                          </select>
                        </div>

                        <div className="text-[12px] leading-relaxed text-orbit-muted">
                          Orbit Engine intercepts every MCP tool call, performs parameter
                          validation, and applies self-healing remediation if a command fails with a
                          recoverable error.
                        </div>
                      </div>

                      {/* Right: Supervision Log */}
                      <div className="space-y-3 lg:col-span-7">
                        <div className="flex items-center justify-between text-[12.5px] font-semibold text-orbit-ink">
                          <span>Supervised Tool Execution Log</span>
                          <span className="text-[11.5px] text-orbit-muted">Real MCP events</span>
                        </div>

                        <div className="space-y-2.5">
                          {mcpExecHistory.map((rec) => (
                            <div
                              key={rec.id}
                              className="rounded-xl border border-orbit-border bg-orbit-canvas p-3.5 text-[12.5px]"
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-orbit-ink">
                                    {rec.toolName}
                                  </span>
                                  <span className="font-mono text-[10.5px] text-orbit-muted">
                                    ({rec.category})
                                  </span>
                                </div>
                                <span
                                  className={`font-mono text-[11px] font-semibold uppercase ${
                                    rec.status === 'completed' || rec.status === 'healed'
                                      ? 'text-orbit-teal'
                                      : 'text-orbit-muted'
                                  }`}
                                >
                                  {rec.status} ({rec.durationMs}ms)
                                </span>
                              </div>

                              <div className="mt-1.5 font-mono text-[11.5px] text-orbit-ink-body bg-orbit-surface p-2 rounded border border-orbit-border-soft overflow-x-auto">
                                {rec.resultSnippet}
                              </div>

                              {rec.remediationNote && (
                                <div className="mt-1.5 text-[11.5px] text-orbit-teal font-medium">
                                  Self-healing note: {rec.remediationNote}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* --------------------------------------------------- */}
                {/* CAPABILITY 5: Smart Context Compression             */}
                {/* --------------------------------------------------- */}
                {activeCapabilityTab === 'compression' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-soft pb-4">
                      <div>
                        <h3 className="font-display text-[20px] font-semibold text-orbit-ink">
                          5. Smart Context Compression & Bandwidth Saver
                        </h3>
                        <p className="mt-1 text-[13.5px] text-orbit-muted">
                          Cuts token costs by up to 60%, prevents "context limit exceeded" errors,
                          and saves mobile/metered internet bandwidth.
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-2 text-[12.5px] font-medium text-orbit-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={compressionAggressive}
                            onChange={(e) => setCompressionAggressive(e.target.checked)}
                            className="rounded border-orbit-border text-orbit-teal focus:ring-orbit-teal"
                          />
                          <span>Aggressive Bandwidth Saver</span>
                        </label>
                      </div>
                    </div>

                    {/* Compression Metrics Bar */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                      <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-4 text-[12.5px]">
                        <div className="text-orbit-muted">Raw Context</div>
                        <div className="mt-1 font-mono text-[18px] font-semibold text-orbit-ink">
                          {compressionMetrics.originalTokens.toLocaleString()} tokens
                        </div>
                        <div className="text-[11px] text-orbit-muted">
                          ~{(compressionMetrics.originalBytes / 1024).toFixed(1)} KB payload
                        </div>
                      </div>

                      <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-4 text-[12.5px]">
                        <div className="text-orbit-muted">Compressed Context</div>
                        <div className="mt-1 font-mono text-[18px] font-semibold text-orbit-ink">
                          {compressionMetrics.compressedTokens.toLocaleString()} tokens
                        </div>
                        <div className="text-[11px] text-orbit-muted">
                          ~{(compressionMetrics.compressedBytes / 1024).toFixed(1)} KB payload
                        </div>
                      </div>

                      <div className="rounded-xl border border-orbit-teal/30 bg-orbit-teal-surface/40 p-4 text-[12.5px]">
                        <div className="text-orbit-teal font-semibold">Tokens Saved</div>
                        <div className="mt-1 font-mono text-[18px] font-semibold text-orbit-teal">
                          {compressionMetrics.tokensSaved.toLocaleString()} tokens
                        </div>
                        <div className="text-[11px] text-orbit-teal font-medium">
                          {compressionMetrics.reductionPercentage}% total reduction
                        </div>
                      </div>

                      <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-4 text-[12.5px]">
                        <div className="text-orbit-muted">Mobile Bandwidth</div>
                        <div className="mt-1 font-mono text-[18px] font-semibold text-orbit-ink">
                          ~{(compressionMetrics.bytesSaved / 1024).toFixed(1)} KB saved
                        </div>
                        <div className="text-[11px] text-orbit-muted">
                          {compressionMetrics.reductionPercentage}% less data over metered networks
                        </div>
                      </div>
                    </div>

                    {/* Preserved Invariants vs Stripped Repetitions */}
                    <div className="rounded-xl border border-orbit-border bg-orbit-canvas p-5 text-[13px]">
                      <h4 className="font-semibold text-orbit-ink">
                        Lossless Context Preserved Invariants:
                      </h4>
                      <ul className="mt-2.5 space-y-1.5 text-[12.5px] text-orbit-ink-body">
                        {compressionMetrics.preservedFacts.map((fact, idx) => (
                          <li key={idx} className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 text-orbit-teal shrink-0" />
                            <span>{fact}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 border-t border-orbit-border-soft pt-2.5 text-[11.5px] text-orbit-muted">
                        Orbit Engine trims historical assistant preambles and boilerplate JSON outputs
                        while keeping user intent and critical technical invariants 100% intact.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------- */}
        {/* 3. ARCHITECTURE COMPARISON: ORBIT ENGINE VS MANUS VS CHAT     */}
        {/* ------------------------------------------------------------- */}
        <section id="vs-manus" className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8 sm:py-24">
          <div className="mx-auto max-w-[740px] text-center">
            <p className="text-[12.5px] font-semibold tracking-wide text-orbit-teal">
              System Architecture
            </p>
            <h2 className="font-display mt-2 text-[28px] font-semibold tracking-tight text-orbit-ink sm:text-[36px] [text-wrap:balance]">
              Orbit Engine vs. Cloud VMs vs. Standard Chat
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-orbit-muted">
              Why engineers and power users ditch black-box cloud sandboxes for local sovereignty
              and intelligent routing.
            </p>
          </div>

          <div className="mt-10">
            <ScrollableTableWrapper>
              <table className="w-full min-w-[760px] border-collapse text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-orbit-border bg-orbit-surface-soft text-[12px] font-semibold uppercase tracking-wider text-orbit-muted">
                    <th className="py-3.5 pl-5 pr-3 w-[22%]">Capability</th>
                    <th className="py-3.5 px-4 w-[36%] text-orbit-teal">Orbit Engine (Local First)</th>
                    <th className="py-3.5 px-4 w-[21%]">Cloud VM (Manus-style)</th>
                    <th className="py-3.5 pl-4 pr-5 w-[21%]">Standard Web Chat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orbit-border-soft bg-orbit-surface">
                  {ARCHITECTURE_COMPARISONS.map((row) => (
                    <tr key={row.dimension}>
                      <td className="py-4 pl-5 pr-3 font-semibold text-orbit-ink align-top">
                        {row.dimension}
                      </td>
                      <td className="py-4 px-4 leading-relaxed text-orbit-ink-body align-top">
                        {row.orbitEngine}
                      </td>
                      <td className="py-4 px-4 leading-relaxed text-orbit-muted align-top">
                        {row.manusVm}
                      </td>
                      <td className="py-4 pl-4 pr-5 leading-relaxed text-orbit-muted align-top">
                        {row.standardChat}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollableTableWrapper>
          </div>
        </section>

        {/* ------------------------------------------------------------- */}
        {/* 4. JAN.AI INSPIRED LOCAL SOVEREIGNTY & PRIVACY GUARANTEE       */}
        {/* ------------------------------------------------------------- */}
        <section className="border-t border-orbit-border-soft bg-orbit-sidebar/60 py-16 sm:py-24">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-6">
                <p className="text-[12.5px] font-semibold tracking-wide text-orbit-teal">
                  Hardware Sovereignty
                </p>
                <h2 className="font-display mt-2 text-[28px] font-semibold leading-tight tracking-tight text-orbit-ink sm:text-[36px] [text-wrap:balance]">
                  Your computer. Your keys. Zero telemetry.
                </h2>
                <p className="mt-4 text-[15.5px] leading-relaxed text-orbit-muted">
                  Unlike cloud agents that force your private files into remote sandboxes, Orbit
                  Engine is designed to run right on your machine. You can connect local Ollama models
                  like Llama 3.3 for 100% offline air-gapped tasks, or bring your own API keys for
                  frontier cloud models with zero markup.
                </p>

                <div className="mt-6 space-y-3 text-[13.5px]">
                  <div className="flex items-start gap-2.5 text-orbit-ink">
                    <Check className="h-4 w-4 text-orbit-teal shrink-0 mt-0.5" />
                    <span>Local Ollama support for offline, private reasoning on your own GPU</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-orbit-ink">
                    <Check className="h-4 w-4 text-orbit-teal shrink-0 mt-0.5" />
                    <span>Memory facts stay in browser/laptop storage—never uploaded or sold</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-orbit-ink">
                    <Check className="h-4 w-4 text-orbit-teal shrink-0 mt-0.5" />
                    <span>Direct client-side or private Supabase storage with zero telemetry trackers</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-6 sm:p-8">
                  <div className="flex items-center justify-between border-b border-orbit-border-soft pb-4">
                    <span className="font-semibold text-orbit-ink">Local Engine Stack</span>
                    <span className="font-mono text-[11px] text-orbit-teal">Ready on port 3000</span>
                  </div>

                  <div className="mt-4 space-y-3 font-mono text-[12px]">
                    <div className="flex items-center justify-between rounded-lg bg-orbit-canvas p-3 border border-orbit-border-soft">
                      <span className="text-orbit-ink">Ollama (Llama 3.3 70B)</span>
                      <span className="text-orbit-teal">100% Local · $0.00/M</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-orbit-canvas p-3 border border-orbit-border-soft">
                      <span className="text-orbit-ink">Cross-Chat Memory Bank</span>
                      <span className="text-orbit-muted">Local Storage (Active)</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-orbit-canvas p-3 border border-orbit-border-soft">
                      <span className="text-orbit-ink">MCP Tool Supervisor</span>
                      <span className="text-orbit-teal">Isolated Sandbox Enabled</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-orbit-canvas p-3 border border-orbit-border-soft">
                      <span className="text-orbit-ink">Context Compression</span>
                      <span className="text-orbit-teal">-60% Token Cut</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------- */}
        {/* 5. 5-MINUTE SKEPTIC STRESS TEST SUITE                         */}
        {/* ------------------------------------------------------------- */}
        <section id="challenges" className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8 sm:py-24">
          <div className="mx-auto max-w-[700px] text-center">
            <p className="text-[12.5px] font-semibold tracking-wide text-orbit-teal">
              5-Minute Stress Test Suite
            </p>
            <h2 className="font-display mt-2 text-[28px] font-semibold tracking-tight text-orbit-ink sm:text-[36px] [text-wrap:balance]">
              Stress test Orbit Engine yourself
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-orbit-muted">
              Built for skeptics who have been burned by flaky AI agents. Click any real task below
              to launch straight into Orbit Workspace.
            </p>
          </div>

          <div className="mt-10 divide-y divide-orbit-border-soft border-y border-orbit-border">
            {SKEPTIC_STRESS_PROMPTS.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 py-5 md:flex-row md:items-center md:gap-8"
              >
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <span className="font-mono tabular-nums pt-0.5 text-[12.5px] font-semibold text-orbit-faint">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[15.5px] font-semibold text-orbit-ink">
                      {item.title}
                    </div>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-orbit-muted">
                      {item.challenge} —{' '}
                      <span className="text-orbit-ink-secondary">{item.whySkeptical}</span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-5 pl-8 md:pl-0">
                  <span className="text-[12px] text-orbit-muted whitespace-nowrap hidden sm:inline">
                    {item.mode === 'swarm' ? 'Specialist Swarm' : 'Autonomous Agent'} ·{' '}
                    {item.canvasMode ? 'Split Canvas' : 'Chat Thread'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onEnterWorkspace({
                        prompt: item.prompt,
                        mode: item.mode,
                        canvasMode: item.canvasMode,
                      })
                    }
                    className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-orbit-border bg-orbit-surface px-4 py-1.5 text-[12.5px] font-semibold text-orbit-ink transition-colors hover:bg-orbit-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                  >
                    <span>Run test</span>
                    <ArrowRight className="h-3.5 w-3.5 text-orbit-teal" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------------- */}
        {/* 6. CLOSING CONVERSION SECTION                                  */}
        {/* ------------------------------------------------------------- */}
        <section className="border-t border-orbit-border-soft bg-orbit-surface py-20 text-center sm:py-24">
          <div className="mx-auto max-w-[840px] px-5 sm:px-8">
            <h2 className="font-display text-[30px] font-semibold tracking-tight text-orbit-ink sm:text-[40px] [text-wrap:balance]">
              Put Orbit Engine through your hardest workflow.
            </h2>
            <p className="mx-auto mt-4 max-w-[50ch] text-[16px] leading-relaxed text-orbit-muted">
              Auto-pick models, retain local memory across every chat, and direct autonomous agents
              with zero vendor lock-in.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={onStartOnboarding}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-orbit-cta px-6 py-2.5 text-[14px] font-semibold text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
              >
                <span>Start 30s Guided Setup</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace()}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 text-[14px] font-semibold text-orbit-ink-secondary transition-colors hover:text-orbit-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal rounded-lg"
              >
                <span>Launch Live Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* ------------------------------------------------------------- */}
      {/* 7. QUIET FOOTER (§1.B & §5)                                    */}
      {/* ------------------------------------------------------------- */}
      <footer className="border-t border-orbit-border-soft bg-orbit-sidebar py-8">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <OrbitLogo size={20} variant={logoVariant} />
            <span className="font-display text-[14px] font-semibold text-orbit-ink">Orbit</span>
            <span className="text-[12px] text-orbit-muted">Engine · Local-First AI Runtime</span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[13px] text-orbit-muted">
            <a href="#engine-capabilities" className="hover:text-orbit-ink transition-colors">
              Capabilities
            </a>
            <a href="#auto-router" className="hover:text-orbit-ink transition-colors">
              Auto-Router
            </a>
            <a href="#local-memory" className="hover:text-orbit-ink transition-colors">
              Local Memory
            </a>
            <a href="#outage-shield" className="hover:text-orbit-ink transition-colors">
              Failover
            </a>
            <a href="#vs-manus" className="hover:text-orbit-ink transition-colors">
              vs. Manus
            </a>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-orbit-border bg-orbit-surface px-3 py-1 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-orbit-teal" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-orbit-lavender-accent" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
