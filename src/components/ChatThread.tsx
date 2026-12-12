import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  PenLine,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Users,
} from 'lucide-react';
import { ArtifactItem, ChatMessage, PhaseToolKind } from '../types/orbit';
import {
  buildDeliverableCards,
  buildExecutionPhases,
  ExecutionPhase,
  isNonCasualMessage,
  isPhaseExpandedByDefault,
} from '../utils/manusTimeline';
import { buildMailtoHref } from '../utils/workspaceMemory';
import { MarkdownRenderer } from './MarkdownRenderer';
import { LibraryFileBadge, LogoVariant, OrbitLogo } from './OrbitIcons';

interface ChatThreadProps {
  messages: ChatMessage[];
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  taskTitle?: string;
  isPaused?: boolean;
  onOpenArtifact: (artifactId: string) => void;
  onOpenMessageInCanvas?: (message: ChatMessage, suggestedTitle?: string) => void;
  onApproveAction: (messageId: string) => void;
  onReviewAction?: (messageId: string) => void;
  onSkipAction: (messageId: string) => void;
  onEditMessage?: (messageId: string, nextContent: string) => void;
  onRegenerateMessage: (messageId: string) => void;
  onClickCitation: (source: string) => void;
  onOpenIntegrations?: () => void;
  onOpenLibrary?: () => void;
  onOpenTaskFiles?: () => void;
  onConnectIntegration?: (integrationId: string) => void;
  onNotify: (title: string) => void;
  logoVariant?: LogoVariant;
}

function PhaseToolChipIcon({ kind }: { kind?: PhaseToolKind }) {
  switch (kind) {
    case 'search':
      return <Search className="h-3.5 w-3.5 shrink-0 text-orbit-muted" />;
    case 'browser':
      return <Compass className="h-3.5 w-3.5 shrink-0 text-orbit-muted" />;
    case 'editor':
      return <PenLine className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />;
    case 'file':
      return <FileText className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />;
    case 'image':
      return <ImageIcon className="h-3.5 w-3.5 shrink-0 text-orbit-purple" />;
    case 'failover':
      return <RefreshCw className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />;
    case 'deliver':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case 'command':
    default:
      return <Terminal className="h-3.5 w-3.5 shrink-0 text-orbit-muted" />;
  }
}

export function ChatThread({
  messages,
  artifactsById,
  activeArtifact,
  taskTitle,
  isPaused = false,
  onOpenArtifact,
  onOpenMessageInCanvas,
  onApproveAction,
  onReviewAction,
  onSkipAction,
  onEditMessage,
  onRegenerateMessage,
  onClickCitation,
  onOpenIntegrations,
  onOpenLibrary,
  onOpenTaskFiles,
  onConnectIntegration,
  onNotify,
  logoVariant = 'nexus',
}: ChatThreadProps) {
  const [phaseToggles, setPhaseToggles] = useState<Record<string, boolean>>({});
  const [thoughtExpanded, setThoughtExpanded] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const togglePhase = (msgId: string, phaseId: string, currentlyExpanded: boolean) => {
    const key = `${msgId}:${phaseId}`;
    setPhaseToggles((prev) => ({
      ...prev,
      [key]: !currentlyExpanded,
    }));
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
    } catch {
      // ignore clipboard errors in headless/sandboxed environments
    }
    setCopiedId(msg.id);
    onNotify('Copied response to clipboard');
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const triggerBlobDownload = (content: string, mimeType: string, fileName: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportMarkdown = (msg: ChatMessage, customTitle?: string) => {
    const slug =
      (customTitle || activeArtifact?.title || 'orbit-report')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'orbit-report';
    triggerBlobDownload(msg.content, 'text/markdown;charset=utf-8', `${slug}.md`);
    onNotify('Exported report (.md)');
  };

  const renderPhaseAccordion = (
    msg: ChatMessage,
    phase: ExecutionPhase,
    allPhases: ExecutionPhase[],
    options?: { isDelivery?: boolean; includeThoughtToggle?: boolean }
  ) => {
    const key = `${msg.id}:${phase.id}`;
    const hasOverride = Object.prototype.hasOwnProperty.call(phaseToggles, key);
    const expanded = options?.isDelivery
      ? Boolean(phaseToggles[key])
      : isPhaseExpandedByDefault({
          phase,
          allPhases,
          isStreaming: Boolean(msg.isStreaming),
          userOverride: hasOverride ? phaseToggles[key] : undefined,
        });

    const isRunningPhase = Boolean(msg.isStreaming) && phase.status === 'running' && !isPaused;
    const isFailed = phase.status === 'failed';
    const hasDetails =
      phase.subSteps.length > 0 ||
      Boolean(options?.includeThoughtToggle && msg.thoughtProcess?.trim());

    return (
      <div key={phase.id} className="group">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => togglePhase(msg.id, phase.id, expanded)}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg py-1 text-left transition-colors hover:text-orbit-ink"
        >
          {isRunningPhase ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orbit-teal" />
          ) : isFailed ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-orbit-danger" />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orbit-hover text-orbit-muted"
            >
              <Check className="h-2.5 w-2.5 stroke-[2.75]" />
            </span>
          )}
          <span
            className={`min-w-0 truncate text-[13.5px] font-medium ${
              expanded || isRunningPhase ? 'text-orbit-ink' : 'text-orbit-ink-secondary'
            }`}
          >
            {phase.label}
          </span>
          {hasDetails && (
            <span className="shrink-0 text-orbit-subtle-ink transition-opacity group-hover:text-orbit-ink-secondary">
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
              )}
            </span>
          )}
        </button>

        {expanded && hasDetails && (
          <div className="ml-[7px] mt-1 mb-2.5 space-y-2.5 border-l border-orbit-border pl-4">
            {phase.subSteps.map((sub) => (
              <div key={sub.id} className="space-y-1.5">
                <p className="text-[13px] leading-snug text-orbit-ink-secondary">{sub.text}</p>
                {sub.toolLabel && (
                  <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-surface-soft px-2.5 py-1 text-[12px] text-orbit-muted">
                    <PhaseToolChipIcon kind={sub.toolKind} />
                    <span className="truncate font-medium text-orbit-ink-secondary">
                      {sub.toolLabel}
                    </span>
                    {sub.badge && (
                      <span className="ml-0.5 shrink-0 font-mono text-[11px] text-orbit-faint tabular-nums">
                        {sub.badge}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}

            {options?.includeThoughtToggle && msg.thoughtProcess && msg.thoughtProcess.trim() && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setThoughtExpanded((prev) => ({
                      ...prev,
                      [msg.id]: !prev[msg.id],
                    }))
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[11.5px] font-medium text-orbit-purple hover:bg-orbit-lavender-soft"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>
                    {thoughtExpanded[msg.id]
                      ? 'Hide reasoning trace'
                      : 'View reasoning trace'}
                  </span>
                </button>
                {thoughtExpanded[msg.id] && (
                  <div className="mt-2 max-h-52 overflow-y-auto whitespace-pre-wrap rounded-lg border border-orbit-border-soft bg-orbit-surface px-3 py-2 text-[12px] leading-relaxed text-orbit-ink-secondary">
                    {msg.thoughtProcess}
                  </div>
                )}
              </div>
            )}

            {options?.isDelivery && msg.reasoningSummary && (
              <p className="text-[12px] text-orbit-muted">{msg.reasoningSummary}</p>
            )}

            {options?.isDelivery && msg.citations && msg.citations.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {msg.citations.slice(0, 8).map((src, cIdx) => {
                  const mdLink = src.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
                  if (mdLink) {
                    return (
                      <a
                        key={`${src}-${cIdx}`}
                        href={mdLink[2]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-[230px] items-center gap-1 truncate rounded-lg border border-orbit-border bg-orbit-surface-soft px-2 py-0.5 text-[11px] font-medium text-orbit-teal hover:border-orbit-teal/50"
                      >
                        <span className="truncate">{mdLink[1]}</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    );
                  }
                  return (
                    <button
                      key={`${src}-${cIdx}`}
                      type="button"
                      onClick={() => onClickCitation(src)}
                      className="inline-flex max-w-[220px] cursor-pointer items-center gap-1 truncate rounded-lg border border-orbit-border bg-orbit-surface-soft px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary hover:bg-orbit-pill"
                    >
                      <FileText className="h-3 w-3 shrink-0 text-orbit-teal" />
                      <span className="truncate">{src}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {messages.map((msg) => {
        if (msg.role === 'user') {
          return (
            <div key={msg.id} className="space-y-2.5">
              {msg.timestamp && (
                <div className="text-center text-[11.5px] text-orbit-faint tabular-nums">
                  {msg.timestamp}
                </div>
              )}
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl border border-orbit-border bg-orbit-surface px-4 py-3 text-[14px] leading-relaxed text-orbit-ink shadow-2xs">
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.attachedSources && msg.attachedSources.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.attachedSources.map((src) => (
                        <span
                          key={src}
                          className="inline-flex items-center gap-1 rounded-md border border-orbit-border bg-orbit-subtle px-2 py-0.5 text-[11.5px] font-medium text-orbit-ink-secondary"
                        >
                          <FileText className="h-3 w-3 text-orbit-teal" />
                          <span>@{src}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        }

        if (msg.role === 'system-steer') {
          return (
            <div key={msg.id} className="flex justify-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-orbit-lavender-border bg-orbit-lavender-soft px-3.5 py-1 text-[12px] font-medium text-orbit-lavender-text">
                <Sparkles className="h-3.5 w-3.5 text-orbit-purple" />
                <span>Mid-run steer: {msg.content}</span>
              </div>
            </div>
          );
        }

        const nonCasual = isNonCasualMessage(msg);
        const { phases, deliveryPhase } = buildExecutionPhases(msg);
        const { featuredCard, gridCards } = buildDeliverableCards({
          message: msg,
          artifactsById,
          activeArtifact,
        });
        const hasDeliverables = Boolean(featuredCard || gridCards.length > 0);
        const showDeliverablesSection =
          hasDeliverables && (!msg.isStreaming || Boolean(featuredCard && msg.content.trim().length > 0));
        const isEditingThis = editingMsgId === msg.id;

        return (
          <article key={msg.id} className="space-y-3">
            {/* Assistant Identity Row */}
            <div className="flex flex-wrap items-center gap-2">
              <OrbitLogo size={20} variant={logoVariant} />
              <span className="font-display text-[14.5px] font-semibold text-orbit-ink">
                Orbit
              </span>
              {msg.mode && nonCasual && (
                <span className="text-[11.5px] font-medium text-orbit-muted">
                  ·{' '}
                  {msg.mode === 'agent'
                    ? 'Agent'
                    : msg.mode === 'research'
                    ? 'Deep Research'
                    : msg.mode === 'swarm'
                    ? 'Swarm'
                    : 'Fast'}
                </span>
              )}
              {msg.isStreaming && (
                <span
                  aria-live="polite"
                  className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${
                    isPaused ? 'text-orbit-muted-2' : 'text-orbit-teal'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isPaused ? 'bg-orbit-subtle-ink' : 'animate-pulse bg-orbit-teal'
                    }`}
                  />
                  <span>{isPaused ? 'Paused' : 'Working'}</span>
                </span>
              )}
            </div>

            {/* Opening Narration (Manus-style brief 1-2 sentence plan intro above phase accordions) */}
            {nonCasual && msg.introNarration && (
              <p className="text-[14px] leading-relaxed text-orbit-ink-body">
                {msg.introNarration}
              </p>
            )}

            {/* Collapsible Manus-Style Execution Phases */}
            {phases.length > 0 && (
              <div
                aria-label="Execution steps"
                className="space-y-0.5 pt-0.5"
              >
                {phases.map((phase, pIdx) =>
                  renderPhaseAccordion(msg, phase, phases, {
                    includeThoughtToggle: pIdx === phases.length - 1,
                  })
                )}
              </div>
            )}

            {/* Specialist Swarm Roster (when swarm sub-agents are active/completed) */}
            {msg.swarmAgents && msg.swarmAgents.length > 0 && (
              <div className="rounded-xl border border-orbit-lavender-border-strong bg-orbit-lavender-soft/60 p-3">
                <div className="flex items-center justify-between text-[12px] font-semibold text-orbit-lavender-text">
                  <span className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-orbit-purple" />
                    <span>Specialist Swarm ({msg.swarmAgents.length} sub-agents)</span>
                  </span>
                  <span className="text-[11px] font-medium text-orbit-muted-2 tabular-nums">
                    {(() => {
                      const doneCount = msg.swarmAgents.filter(
                        (a) => a.status === 'completed' || a.status === 'failed'
                      ).length;
                      return doneCount === msg.swarmAgents.length
                        ? 'Consensus synthesized'
                        : `${doneCount}/${msg.swarmAgents.length} completed`;
                    })()}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {msg.swarmAgents.map((agent) => (
                    <div
                      key={agent.id}
                      className="flex items-center justify-between rounded-lg border border-orbit-border-soft bg-orbit-surface px-2.5 py-1.5 text-[11.5px]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-orbit-ink">
                            {agent.name}
                          </span>
                          <span className="shrink-0 rounded-md bg-orbit-pill px-1.5 py-0.5 text-[10px] font-medium text-orbit-ink-secondary">
                            {agent.badge}
                          </span>
                        </div>
                        <div className="truncate text-[10.5px] text-orbit-muted">
                          {agent.outputSummary || agent.currentActivity}
                        </div>
                      </div>
                      <span
                        className={`ml-2 shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          agent.status === 'failed'
                            ? 'bg-orbit-danger-soft text-orbit-danger'
                            : agent.status === 'completed'
                            ? 'bg-orbit-teal-soft text-orbit-teal'
                            : agent.status === 'working'
                            ? 'bg-orbit-lavender text-orbit-lavender-text'
                            : 'bg-orbit-pill text-orbit-muted'
                        }`}
                      >
                        {agent.progressPercent}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Main Structured Markdown Answer */}
            <div className="pl-0.5">
              {isEditingThis ? (
                <div className="space-y-2.5 rounded-xl border border-orbit-teal/50 bg-orbit-surface p-3 shadow-2xs">
                  <label htmlFor={`edit-msg-${msg.id}`} className="sr-only">
                    Edit Orbit response
                  </label>
                  <textarea
                    id={`edit-msg-${msg.id}`}
                    autoFocus
                    value={editingDraft}
                    onChange={(e) => setEditingDraft(e.target.value)}
                    rows={Math.min(14, Math.max(3, editingDraft.split('\n').length + 1))}
                    className="w-full resize-y rounded-lg border border-orbit-border bg-orbit-canvas px-3 py-2 text-[13.5px] leading-relaxed text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(null);
                        setEditingDraft('');
                      }}
                      className="cursor-pointer rounded-lg border border-orbit-border px-3 py-1 text-[12px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!editingDraft.trim()}
                      onClick={() => {
                        const trimmed = editingDraft.trim();
                        if (!trimmed) return;
                        onEditMessage?.(msg.id, trimmed);
                        setEditingMsgId(null);
                        setEditingDraft('');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-3 py-1 text-[12px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              ) : (
                msg.content.trim().length > 0 && (
                  <MarkdownRenderer
                    content={msg.content}
                    citations={msg.citations}
                    onClickCitation={onClickCitation}
                  />
                )
              )}

              {msg.isStreaming && (
                <div
                  role="status"
                  aria-label={isPaused ? 'Response paused' : 'Orbit is working'}
                  className={`mt-2 inline-flex items-center gap-2 text-[12.5px] font-medium text-orbit-muted ${
                    isPaused ? 'orbit-typing-paused' : ''
                  }`}
                >
                  {!isPaused && (
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="orbit-typing-dot h-1.5 w-1.5 rounded-full bg-orbit-teal" />
                      <span className="orbit-typing-dot-2 h-1.5 w-1.5 rounded-full bg-orbit-teal" />
                      <span className="orbit-typing-dot-3 h-1.5 w-1.5 rounded-full bg-orbit-purple" />
                    </span>
                  )}
                  <span>
                    {isPaused
                      ? 'Paused'
                      : msg.content.trim().length === 0
                      ? 'Orbit is working on the next step...'
                      : 'Writing response...'}
                  </span>
                  {!isPaused && msg.content.trim().length > 0 && (
                    <span
                      aria-hidden="true"
                      className="orbit-stream-caret inline-block h-3.5 w-1 rounded-xs bg-orbit-teal"
                    />
                  )}
                </div>
              )}

              {!msg.isStreaming &&
                !showDeliverablesSection &&
                msg.citations &&
                msg.citations.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-orbit-muted-2">Sources:</span>
                  {msg.citations.slice(0, 8).map((src, cIdx) => {
                    const mdLink = src.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
                    if (mdLink) {
                      return (
                        <a
                          key={`${src}-${cIdx}`}
                          href={mdLink[2]}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-[230px] items-center gap-1 truncate rounded-lg border border-orbit-border bg-orbit-surface-soft px-2 py-0.5 text-[11px] font-medium text-orbit-teal transition-colors hover:border-orbit-teal/50 hover:bg-orbit-pill"
                        >
                          <span className="truncate">{mdLink[1]}</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      );
                    }
                    return (
                      <button
                        key={`${src}-${cIdx}`}
                        type="button"
                        onClick={() => onClickCitation(src)}
                        className="inline-flex max-w-[220px] cursor-pointer items-center gap-1 truncate rounded-lg border border-orbit-border bg-orbit-surface-soft px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary transition-colors hover:bg-orbit-pill"
                      >
                        <FileText className="h-3 w-3 shrink-0 text-orbit-teal" />
                        <span className="truncate">{src}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Manus-Style Deliverable & Output Cards (Featured Canvas Card + 2-Column Grid) */}
            {showDeliverablesSection && (
              <div className="space-y-2 pt-1" aria-label="Task deliverables">
                {featuredCard && (
                  <button
                    type="button"
                    onClick={() => onOpenArtifact(featuredCard.artifactId!)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2.5 text-left transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {featuredCard.thumbnailUrl ? (
                        <img
                          src={featuredCard.thumbnailUrl}
                          alt={featuredCard.title}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 shrink-0 rounded-lg border border-orbit-border object-cover shadow-2xs"
                        />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orbit-teal-soft text-orbit-teal">
                          <Layers className="h-4 w-4" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-semibold text-orbit-ink">
                          {featuredCard.title}
                        </div>
                        <div className="truncate text-[12px] text-orbit-muted">
                          {featuredCard.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[12px] font-medium text-orbit-teal">
                      Open Canvas
                    </span>
                  </button>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {gridCards.map((card) => {
                    if (card.kind === 'url' && card.url) {
                      return (
                        <a
                          key={card.id}
                          href={card.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-w-0 items-center gap-3 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2.5 text-left transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orbit-blue-soft text-orbit-blue-text">
                            <Compass className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium text-orbit-ink">
                              {card.title}
                            </div>
                            <div className="truncate text-[11.5px] text-orbit-muted">
                              {card.subtitle}
                            </div>
                          </div>
                        </a>
                      );
                    }

                    if (card.kind === 'file' && card.sourceName) {
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => onClickCitation(card.sourceName!)}
                          className="flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2.5 text-left transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft"
                        >
                          <LibraryFileBadge extension={card.extension ?? 'Other'} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium text-orbit-ink">
                              {card.title}
                            </div>
                            <div className="truncate text-[11.5px] text-orbit-muted">
                              {card.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    }

                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => handleExportMarkdown(msg, card.title)}
                        className="flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2.5 text-left transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orbit-blue-soft text-orbit-blue-text">
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-orbit-ink">
                            {card.title}
                          </div>
                          <div className="truncate text-[11.5px] text-orbit-muted">
                            {card.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenTaskFiles) {
                        onOpenTaskFiles();
                      } else if (msg.artifactId) {
                        onOpenArtifact(msg.artifactId);
                      } else if (onOpenLibrary) {
                        onOpenLibrary();
                      } else if (onOpenMessageInCanvas) {
                        onOpenMessageInCanvas(msg, taskTitle);
                      }
                    }}
                    className="flex min-h-[54px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2.5 text-[13px] font-medium text-orbit-ink-secondary transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:text-orbit-ink"
                  >
                    <FolderOpen className="h-4 w-4 text-orbit-muted" />
                    <span>View all files in this task</span>
                  </button>
                </div>
              </div>
            )}

            {/* Inline Human-in-the-Loop Approval / Blocker Gate */}
            {msg.approval && (!msg.isStreaming || msg.content.trim().length > 0) && (
              <div
                aria-label="Action confirmation required"
                className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-lavender text-orbit-lavender-accent">
                      <ShieldAlert className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-[13.5px] font-semibold text-orbit-ink">
                        {msg.approval.actionTitle}
                      </div>
                      <p className="mt-1 text-[12.5px] text-orbit-muted">
                        {msg.approval.payloadPreview}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-orbit-border bg-orbit-surface-soft px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary">
                    {msg.approval.integrationName}
                  </span>
                </div>

                {msg.approval.status === 'pending' ? (
                  <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onSkipAction(msg.id)}
                      className="cursor-pointer rounded-xl border border-orbit-border px-3 py-1.5 text-[12.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-sidebar"
                    >
                      Skip
                    </button>
                    {onReviewAction && (
                      <button
                        type="button"
                        onClick={() => onReviewAction(msg.id)}
                        className="cursor-pointer rounded-xl border border-orbit-border px-3 py-1.5 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
                      >
                        Review & edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onApproveAction(msg.id)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve & continue</span>
                    </button>
                  </div>
                ) : msg.approval.status === 'blocked' ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orbit-danger-border bg-orbit-danger-soft/70 px-3 py-2 text-[12px] font-medium text-orbit-danger">
                    <span>
                      {msg.approval.resultMessage ||
                        `Blocked: Connect ${msg.approval.integrationName} in Integrations before dispatching.`}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(msg.approval.integrationName.toLowerCase().includes('gmail') ||
                        msg.approval.actionTitle.toLowerCase().includes('email')) && (
                        <a
                          href={buildMailtoHref(
                            msg.approval.actionTitle,
                            msg.approval.payloadPreview,
                            msg.content
                          )}
                          className="shrink-0 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[11.5px] font-semibold text-orbit-ink-secondary hover:bg-orbit-subtle"
                        >
                          Open in Mail app
                        </a>
                      )}
                      {(onConnectIntegration || onOpenIntegrations) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onConnectIntegration && msg.approval?.integrationId) {
                              onConnectIntegration(msg.approval.integrationId);
                            } else {
                              onOpenIntegrations?.();
                            }
                          }}
                          className="shrink-0 cursor-pointer rounded-lg border border-orbit-danger-border bg-orbit-surface px-2.5 py-1 text-[11.5px] font-semibold text-orbit-ink hover:bg-orbit-subtle"
                        >
                          {msg.approval.integrationId
                            ? `Connect ${msg.approval.integrationName}`
                            : 'Open Integrations'}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] font-medium text-orbit-teal">
                    <span>
                      {msg.approval.status === 'approved'
                        ? msg.approval.resultMessage ||
                          `Approved and dispatched via ${msg.approval.integrationName}`
                        : 'Skipped external dispatch'}
                    </span>
                    {msg.approval.status === 'approved' && msg.approval.resultUrl && (
                      <a
                        href={msg.approval.resultUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-orbit-teal/30 bg-orbit-teal-soft px-2.5 py-1 text-[11.5px] font-semibold text-orbit-teal hover:underline"
                      >
                        Open in {msg.approval.integrationName} ↗
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Final Collapsed Delivery Step ("✓ Deliver final results to user") */}
            {!msg.isStreaming && deliveryPhase && (
              <div className="pt-0.5">
                {renderPhaseAccordion(msg, deliveryPhase, [deliveryPhase], {
                  isDelivery: true,
                })}
              </div>
            )}

            {/* Status & Message Action Footer ("✓ Task completed | Copy · Edit · Redo") */}
            {!msg.isStreaming && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {nonCasual && (
                  <>
                    <span className="inline-flex items-center gap-1.5 pr-1 text-[12.5px] font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      <span>Task completed</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="mx-0.5 h-3.5 w-px bg-orbit-border"
                    />
                  </>
                )}

                <button
                  type="button"
                  onClick={() => handleCopy(msg)}
                  title="Copy response"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                >
                  {copiedId === msg.id ? (
                    <Check className="h-3.5 w-3.5 text-orbit-teal" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isEditingThis) {
                      setEditingMsgId(null);
                      setEditingDraft('');
                    } else {
                      setEditingMsgId(msg.id);
                      setEditingDraft(msg.content);
                    }
                  }}
                  title="Edit response"
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium ${
                    isEditingThis
                      ? 'bg-orbit-teal-soft text-orbit-teal'
                      : 'text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => onRegenerateMessage(msg.id)}
                  title="Redo response"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Redo</span>
                </button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
