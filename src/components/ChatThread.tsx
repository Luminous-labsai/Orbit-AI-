import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Table2,
  Terminal,
  Users,
} from 'lucide-react';
import { ArtifactItem, ChatMessage } from '../types/orbit';
import { extractMarkdownTablesToCsv } from '../utils/agentEngine';
import { buildMailtoHref } from '../utils/workspaceMemory';
import { MarkdownRenderer } from './MarkdownRenderer';
import { LogoVariant, OrbitLogo } from './OrbitIcons';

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
  onRegenerateMessage: (messageId: string) => void;
  onScheduleFromMessage: (title: string, prompt?: string) => void;
  onClickCitation: (source: string) => void;
  onOpenIntegrations?: () => void;
  onConnectIntegration?: (integrationId: string) => void;
  onNotify: (title: string) => void;
  logoVariant?: LogoVariant;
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
  onRegenerateMessage,
  onScheduleFromMessage,
  onClickCitation,
  onOpenIntegrations,
  onConnectIntegration,
  onNotify,
  logoVariant = 'nexus',
}: ChatThreadProps) {
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
    } catch {
      // ignore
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

  const handleExportMarkdown = (msg: ChatMessage) => {
    const slug = (activeArtifact?.title || 'orbit-report')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'orbit-report';
    triggerBlobDownload(msg.content, 'text/markdown;charset=utf-8', `${slug}.md`);
    onNotify('Exported report (.md)');
  };

  const handleExportCsv = (msg: ChatMessage) => {
    const { csv, tableCount } = extractMarkdownTablesToCsv(msg.content);
    if (tableCount === 0 || !csv) return;
    const slug = (activeArtifact?.title || 'orbit-tables')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'orbit-tables';
    triggerBlobDownload(csv, 'text/csv;charset=utf-8', `${slug}.csv`);
    onNotify(`Exported ${tableCount} table${tableCount === 1 ? '' : 's'} (.csv)`);
  };

  return (
    <div className="space-y-6">
      {messages.map((msg, msgIdx) => {
        if (msg.role === 'user') {
          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl border border-orbit-border bg-orbit-subtle px-4 py-3 text-[14px] leading-relaxed text-orbit-ink shadow-2xs">
                <p className="whitespace-pre-wrap">{msg.content}</p>
                {msg.attachedSources && msg.attachedSources.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {msg.attachedSources.map((src) => (
                      <span
                        key={src}
                        className="inline-flex items-center gap-1 rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[11.5px] font-medium text-orbit-ink-secondary"
                      >
                        <FileText className="h-3 w-3 text-orbit-teal" />
                        <span>@{src}</span>
                      </span>
                    ))}
                  </div>
                )}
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

        const isExpanded = Boolean(expandedReasoning[msg.id]);

        return (
          <article key={msg.id} className="space-y-3">
            {/* Assistant Identity Row */}
            <div className="flex flex-wrap items-center gap-2">
              <OrbitLogo size={20} variant={logoVariant} />
              <span className="text-[13.5px] font-semibold text-orbit-ink">
                Orbit
              </span>
              {msg.mode && (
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
              <span className="text-[11.5px] text-orbit-subtle-ink">· {msg.timestamp}</span>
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
                  <span>{isPaused ? 'Paused' : 'Live'}</span>
                </span>
              )}
            </div>

            {/* Collapsible Reasoning & Tool Calls */}
            {((msg.toolCalls && msg.toolCalls.length > 0) ||
              Boolean(msg.thoughtProcess && msg.thoughtProcess.trim()) ||
              msg.mode === 'research' ||
              msg.mode === 'swarm' ||
              (msg.isStreaming && (msg.reasoningSteps?.length ?? 0) > 0)) && (
              <div className="rounded-xl border border-orbit-border-soft bg-orbit-surface-soft">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedReasoning((prev) => ({
                      ...prev,
                      [msg.id]: !prev[msg.id],
                    }))
                  }
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-[12.5px] font-medium text-orbit-muted hover:text-orbit-ink"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                    <span className="truncate">
                      {(() => {
                        const toolCount = msg.toolCalls?.length ?? 0;
                        const toolLabel = `${toolCount} ${
                          toolCount === 1 ? 'tool call' : 'tool calls'
                        }`;
                        const activeStep = msg.reasoningSteps?.find(
                          (s) => s.status === 'running'
                        );
                        if (msg.isStreaming && activeStep) {
                          return toolCount > 0
                            ? `${activeStep.label} · ${toolLabel}`
                            : `${activeStep.label}…`;
                        }
                        if (msg.thinkingSeconds !== undefined) {
                          return `Thought for ${msg.thinkingSeconds}s · ${toolLabel}`;
                        }
                        if (msg.isStreaming) {
                          return toolCount > 0
                            ? `Thinking… · ${toolLabel}`
                            : 'Thinking…';
                        }
                        return toolLabel;
                      })()}
                    </span>
                  </span>
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  )}
                </button>

                {isExpanded && (
                  <div className="space-y-3 border-t border-orbit-border-soft px-3.5 py-3">
                    {msg.reasoningSummary && (
                      <div>
                        <div className="text-[11px] font-semibold tracking-wide text-orbit-muted-2 uppercase">
                          Execution Summary
                        </div>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-orbit-ink-secondary">
                          {msg.reasoningSummary}
                        </p>
                      </div>
                    )}

                    {msg.thoughtProcess && (
                      <div>
                        <div className="text-[11px] font-semibold tracking-wide text-orbit-purple uppercase">
                          Model Chain-of-Thought
                        </div>
                        <div className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-orbit-border-soft bg-orbit-surface px-3 py-2 text-[12px] leading-relaxed text-orbit-ink-secondary">
                          {msg.thoughtProcess}
                        </div>
                      </div>
                    )}

                    {msg.reasoningSteps && msg.reasoningSteps.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold tracking-wide text-orbit-teal uppercase">
                          Execution Trace
                        </div>
                        <div className="mt-2 space-y-1.5 font-mono text-[11px] text-orbit-ink-body">
                          {msg.reasoningSteps.map((step, stepIdx) => {
                            const statusLabel =
                              step.status === 'completed'
                                ? 'Completed'
                                : step.status === 'running'
                                ? 'Running'
                                : step.status === 'skipped'
                                ? 'Skipped'
                                : 'Failed';
                            const statusColor =
                              step.status === 'completed'
                                ? 'text-orbit-teal'
                                : step.status === 'running'
                                ? 'text-orbit-purple'
                                : step.status === 'failed'
                                ? 'text-orbit-danger'
                                : 'text-orbit-muted-2';
                            return (
                              <div
                                key={step.id}
                                className="flex items-start justify-between gap-3 rounded-md border border-orbit-border-soft bg-orbit-surface px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <div className="text-orbit-ink">
                                    {stepIdx + 1}. {step.label}
                                  </div>
                                  {step.detail && (
                                    <div className="mt-0.5 text-[10.5px] text-orbit-muted">
                                      {step.detail}
                                    </div>
                                  )}
                                </div>
                                <span className={`shrink-0 font-semibold ${statusColor}`}>
                                  {statusLabel}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-orbit-muted-2 uppercase">
                        Tool Execution Trace
                      </div>
                      {msg.toolCalls && msg.toolCalls.length > 0 ? (
                        <div className="space-y-1.5">
                          {msg.toolCalls.map((tc) => (
                            <div
                              key={tc.id}
                              className="flex items-center justify-between gap-3 rounded-lg border border-orbit-border bg-orbit-surface px-3 py-2 text-[12px]"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-medium text-orbit-ink">
                                  {tc.toolName}
                                </span>
                                <span className="mx-1.5 text-orbit-subtle-ink">→</span>
                                <span className="text-orbit-muted">{tc.detail}</span>
                              </div>
                              <span className="shrink-0 font-mono text-[11px] text-orbit-teal tabular-nums">
                                {tc.durationMs}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-orbit-border-soft bg-orbit-surface px-3 py-2 text-[12px] text-orbit-muted">
                          No external tools were executed for this response.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Specialist Swarm Consensus Roster */}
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
                          <span className="truncate font-semibold text-orbit-ink">{agent.name}</span>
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

            {/* Main Markdown Content */}
            <div className="pl-0.5">
              {msg.content.trim().length > 0 && (
                <MarkdownRenderer
                  content={msg.content}
                  citations={msg.citations}
                  onClickCitation={onClickCitation}
                />
              )}
              {msg.isStreaming && (
                <div
                  role="status"
                  aria-label={isPaused ? 'Response paused' : 'Orbit is typing'}
                  className={`mt-2 inline-flex items-center gap-2.5 rounded-xl border border-orbit-border bg-orbit-surface-soft px-3 py-2 ${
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
                  <span className="text-[12px] font-medium text-orbit-muted">
                    {isPaused
                      ? 'Response paused'
                      : msg.content.trim().length === 0
                      ? 'Orbit is drafting a response...'
                      : 'Streaming response...'}
                  </span>
                  {!isPaused && (
                    <span
                      aria-hidden="true"
                      className="orbit-stream-caret inline-block h-3.5 w-1 rounded-xs bg-orbit-teal"
                    />
                  )}
                </div>
              )}

              {!msg.isStreaming && msg.citations && msg.citations.length > 0 && (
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

            {/* Clickable Artifact Card */}
            {(!msg.isStreaming || msg.content.trim().length > 0) &&
              (() => {
                const msgArtifact = msg.artifactId
                  ? artifactsById[msg.artifactId] ?? activeArtifact
                  : null;
                if (!msg.artifactId || !msgArtifact) return null;
              return (
                <button
                  type="button"
                  onClick={() => onOpenArtifact(msg.artifactId!)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-orbit-lavender-border bg-orbit-lavender-soft px-4 py-3 text-left transition-colors hover:bg-orbit-lavender-hover"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orbit-surface text-orbit-lavender-accent shadow-2xs">
                      <Layers className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-orbit-lavender-ink">
                        {msgArtifact.title}
                      </div>
                      <div className="text-[12px] text-orbit-lavender-accent">
                        {msgArtifact.kind.charAt(0).toUpperCase() +
                          msgArtifact.kind.slice(1)}{' '}
                        · v{msgArtifact.version} · Click to inspect in Canvas
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-orbit-surface px-2.5 py-1 text-[12px] font-medium text-orbit-lavender-text shadow-2xs">
                    Open Canvas
                  </span>
                </button>
              );
            })()}

            {/* Inline Human-in-the-Loop Approval Card */}
            {msg.approval && (!msg.isStreaming || msg.content.trim().length > 0) && (
              <div
                aria-label="Action confirmation required"
                className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs"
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
                  <span className="shrink-0 rounded-full bg-orbit-pill px-2.5 py-0.5 text-[11px] font-medium text-orbit-ink-secondary">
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

            {/* Message Action Bar */}
            {!msg.isStreaming && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleCopy(msg)}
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
                  onClick={() => handleExportMarkdown(msg)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                  title="Download report as Markdown (.md)"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export .md</span>
                </button>
                {extractMarkdownTablesToCsv(msg.content).tableCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExportCsv(msg)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                    title="Download report tables as CSV (.csv)"
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
                {(msg.artifactId ||
                  (onOpenMessageInCanvas && msg.content.trim().length > 40)) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (msg.artifactId) {
                        onOpenArtifact(msg.artifactId);
                      } else if (onOpenMessageInCanvas) {
                        const precedingUser = [...messages.slice(0, msgIdx)]
                          .reverse()
                          .find((m) => m.role === 'user');
                        onOpenMessageInCanvas(
                          msg,
                          taskTitle && taskTitle !== 'Orbit agent ready'
                            ? taskTitle
                            : precedingUser?.content
                        );
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-teal hover:bg-orbit-teal-soft"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>{msg.artifactId ? 'Inspect in Canvas' : 'Open in Canvas'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRegenerateMessage(msg.id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const precedingUser = [...messages.slice(0, msgIdx)]
                      .reverse()
                      .find((m) => m.role === 'user');
                    const cleanTaskTitle =
                      taskTitle && taskTitle !== 'Orbit agent ready' ? taskTitle : undefined;
                    const derivedTitle =
                      activeArtifact?.title ||
                      cleanTaskTitle ||
                      precedingUser?.content.trim().slice(0, 48) ||
                      'Orbit workflow';
                    const derivedPrompt =
                      precedingUser?.content.trim() || msg.content.slice(0, 600);
                    onScheduleFromMessage(derivedTitle, derivedPrompt);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>Schedule</span>
                </button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
