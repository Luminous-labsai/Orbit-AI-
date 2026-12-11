import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ExternalLink,
  FileText,
  Mail,
  MoreHorizontal,
  Pencil,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AutomationRule,
  AutomationRunLogEntry,
  ScheduleItem,
} from '../../types/orbit';
import {
  processWorkspaceTitle,
  sanitizeAutomationSummaryExcerpt,
} from '../../utils/workspaceMemory';
import { TealSwitch } from '../OrbitIcons';

interface AutomationsViewProps {
  schedules: ScheduleItem[];
  automations: AutomationRule[];
  runHistory?: AutomationRunLogEntry[];
  onToggleSchedule: (id: string) => void;
  onRunScheduleNow: (item: ScheduleItem) => void;
  onEditSchedule?: (item: ScheduleItem) => void;
  onDeleteSchedule: (id: string) => void;
  onToggleAutomation: (id: string) => void;
  onTestAutomation: (rule: AutomationRule) => void;
  onEditAutomation?: (rule: AutomationRule) => void;
  onDeleteAutomation: (id: string) => void;
  onOpenCreateSchedule: () => void;
  onOpenAddAutomation: () => void;
  onOpenRunInCanvas?: (entry: AutomationRunLogEntry) => void;
  onClearRunHistory?: () => void;
}

export function AutomationsView({
  schedules,
  automations,
  runHistory = [],
  onToggleSchedule,
  onRunScheduleNow,
  onEditSchedule,
  onDeleteSchedule,
  onToggleAutomation,
  onTestAutomation,
  onEditAutomation,
  onDeleteAutomation,
  onOpenCreateSchedule,
  onOpenAddAutomation,
  onOpenRunInCanvas,
  onClearRunHistory,
}: AutomationsViewProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'schedule' | 'automation'>('all');
  const [historyQuery, setHistoryQuery] = useState('');
  const [expandedRunIds, setExpandedRunIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!openMenuId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest('[data-schedule-menu="true"]')) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [openMenuId]);

  const cleanSummaryText = (text: string) =>
    sanitizeAutomationSummaryExcerpt(text, 400);

  const renderScheduleIcon = (iconType: ScheduleItem['iconType']) => {
    if (iconType === 'doc') {
      return (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-teal-soft text-orbit-teal">
          <FileText className="h-4 w-4" />
        </span>
      );
    }
    if (iconType === 'mail') {
      return (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-lavender text-orbit-purple">
          <Mail className="h-4 w-4" />
        </span>
      );
    }
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-lavender text-orbit-purple">
        <Calendar className="h-4 w-4" />
      </span>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Main Schedules & Automations Canvas */}
      <div className="px-4 py-6 sm:px-10 sm:py-9">
        <div className="mx-auto max-w-[860px]">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
            <div>
              <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[31px]">
                Schedules & automations
              </h1>
              <p className="mt-1 text-[14.5px] text-orbit-muted">
                Set up work Orbit can run for you
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setOpenMenuId(null);
                onOpenCreateSchedule();
              }}
              className="mt-1 cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text shadow-xs transition-all hover:bg-orbit-cta-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-canvas"
            >
              Create schedule
            </button>
          </div>

          {/* Schedule Cards Grid or Empty State */}
          {schedules.length > 0 ? (
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {schedules.map((item) => (
              <div
                key={item.id}
                className={`group relative flex flex-col justify-between rounded-2xl border bg-orbit-surface p-4 shadow-2xs transition-all hover:border-orbit-border-strong hover:shadow-md ${
                  item.enabled ? 'border-orbit-border' : 'border-orbit-border-soft opacity-85'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5">{renderScheduleIcon(item.iconType)}</div>
                    <h2 className="text-[14px] leading-snug font-semibold text-orbit-ink">
                      {item.title}
                    </h2>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <TealSwitch
                      checked={item.enabled}
                      onChange={() => onToggleSchedule(item.id)}
                      label={`Toggle ${item.title}`}
                    />
                    <div className="relative" data-schedule-menu="true">
                      <button
                        type="button"
                        aria-label={`More actions for ${item.title}`}
                        onClick={() =>
                          setOpenMenuId((prev) => (prev === item.id ? null : item.id))
                        }
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink sm:h-6 sm:w-6"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      {openMenuId === item.id && (
                        <div className="absolute right-0 z-10 mt-1 w-40 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
                          <button
                            type="button"
                            onClick={() => {
                              onRunScheduleNow(item);
                              setOpenMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            <Play className="h-3.5 w-3.5 text-orbit-teal" />
                            <span>Run now</span>
                          </button>
                          {onEditSchedule && (
                            <button
                              type="button"
                              onClick={() => {
                                onEditSchedule(item);
                                setOpenMenuId(null);
                              }}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit schedule</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSchedule(item.id);
                              setOpenMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-orbit-danger hover:bg-orbit-danger-soft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete schedule</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="text-[12.5px] text-orbit-muted">{item.cadence}</div>
                  {item.lastRunAt && (
                    <div className="mt-1 text-[11px] text-orbit-muted-2 tabular-nums">
                      Last run: {item.lastRunAt}
                    </div>
                  )}
                  {item.lastSummary && (
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-orbit-ink-body">
                      {cleanSummaryText(item.lastSummary)}
                    </p>
                  )}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="inline-block rounded-full bg-orbit-pill px-2.5 py-0.5 text-[11.5px] font-medium text-orbit-ink-secondary tabular-nums">
                      {item.nextRun}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRunScheduleNow(item)}
                      aria-label={`Run ${item.title} now`}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-orbit-teal-border bg-orbit-teal-soft/70 px-2.5 py-0.5 text-[11.5px] font-medium text-orbit-teal transition-colors hover:bg-orbit-teal-soft"
                    >
                      <Play className="h-3 w-3" />
                      <span>Run</span>
                    </button>
                  </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-orbit-border bg-orbit-surface/70 px-6 py-8 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orbit-teal-soft text-orbit-teal">
                <Calendar className="h-5 w-5" />
              </span>
              <h2 className="mt-3 text-[15px] font-semibold text-orbit-ink">
                No scheduled jobs yet
              </h2>
              <p className="mt-1 max-w-[380px] text-[13px] text-orbit-muted">
                Create a recurring or one-time schedule so Orbit runs digests and checks automatically.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onOpenCreateSchedule();
                }}
                className="mt-4 cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13px] font-medium text-orbit-cta-text shadow-xs transition-colors hover:bg-orbit-cta-hover"
              >
                Create schedule
              </button>
            </div>
          )}

          {/* Automations Section */}
          <section aria-labelledby="automations-heading" className="mt-9">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2
                  id="automations-heading"
                  className="text-[15.5px] font-semibold text-orbit-ink"
                >
                  Automations
                </h2>
                <p className="mt-0.5 text-[13px] text-orbit-muted">
                  Triggered actions that run automatically
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onOpenAddAutomation();
                }}
                className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text shadow-xs transition-all hover:bg-orbit-cta-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-canvas"
              >
                Add automation
              </button>
            </div>

            <div className="mt-4 divide-y divide-orbit-border-subtle rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xs">
              {automations.length > 0 ? (
                automations.map((rule) => (
                  <div
                    key={rule.id}
                    className="group flex flex-col items-start justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-orbit-surface-soft/70 sm:flex-row sm:items-center sm:gap-4 sm:px-5 sm:py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-orbit-ink sm:gap-2.5 sm:text-[14px]">
                        <span className="font-medium">{rule.trigger}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2" />
                        <span className="text-orbit-ink-body">{rule.action}</span>
                      </div>
                      {(rule.lastRunAt || rule.lastSummary) && (
                        <div className="mt-1 text-[11.5px] text-orbit-muted-2">
                          {rule.lastRunAt ? `Last ran ${rule.lastRunAt}` : ''}
                          {rule.lastRunAt && rule.lastSummary ? ' · ' : ''}
                          {rule.lastSummary ? cleanSummaryText(rule.lastSummary).slice(0, 140) : ''}
                        </div>
                      )}
                    </div>

                    <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:gap-2.5">
                      <span className="rounded-full bg-orbit-pill px-2 py-0.5 text-[11px] font-medium text-orbit-muted tabular-nums">
                        {rule.runCount ?? 0} {(rule.runCount ?? 0) === 1 ? 'run' : 'runs'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onTestAutomation(rule)}
                        title={
                          rule.enabled
                            ? `Test automation rule: ${rule.trigger}`
                            : `Test paused automation in dry-run mode`
                        }
                        className="min-h-[36px] cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12px] font-medium text-orbit-ink-secondary transition-colors hover:bg-orbit-pill sm:min-h-0 sm:px-2.5 sm:py-1"
                      >
                        {rule.enabled ? 'Test' : 'Test (dry-run)'}
                      </button>
                      <TealSwitch
                        checked={rule.enabled}
                        onChange={() => onToggleAutomation(rule.id)}
                        label={`Toggle automation: ${rule.trigger}`}
                      />
                      <span className="w-[54px] text-[13px] font-medium text-orbit-ink-secondary">
                        {rule.enabled ? 'Enabled' : 'Paused'}
                      </span>
                      {onEditAutomation && (
                        <button
                          type="button"
                          aria-label={`Edit automation ${rule.trigger}`}
                          onClick={() => onEditAutomation(rule)}
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-orbit-muted transition-colors hover:bg-orbit-pill hover:text-orbit-ink sm:h-7 sm:w-7"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete automation ${rule.trigger}`}
                        onClick={() => onDeleteAutomation(rule.id)}
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-orbit-muted opacity-80 transition-colors hover:bg-orbit-danger-soft hover:text-orbit-danger hover:opacity-100 focus-visible:opacity-100 sm:h-7 sm:w-7"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
                  <p className="text-[14.5px] font-semibold text-orbit-ink">
                    No automation rules configured
                  </p>
                  <p className="mt-1 max-w-[380px] text-[13px] text-orbit-muted">
                    Add event-based triggers to summarize uploads, draft notes after meetings, or share updates automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onOpenAddAutomation();
                    }}
                    className="mt-4 cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13px] font-medium text-orbit-cta-text shadow-xs transition-colors hover:bg-orbit-cta-hover"
                  >
                    Add automation
                  </button>
                </div>
              )}
            </div>
          </section>

          {runHistory.length > 0 && (() => {
            const q = historyQuery.trim().toLowerCase();
            const filteredRuns = runHistory.filter((entry) => {
              if (historyFilter !== 'all' && entry.kind !== historyFilter) return false;
              if (!q) return true;
              return (
                entry.title.toLowerCase().includes(q) ||
                entry.triggerOrCadence.toLowerCase().includes(q) ||
                entry.summary.toLowerCase().includes(q)
              );
            });

            return (
              <section aria-labelledby="recent-background-runs-heading" className="mt-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2
                      id="recent-background-runs-heading"
                      className="text-[15.5px] font-semibold text-orbit-ink"
                    >
                      Recent background & event runs
                    </h2>
                    <p className="mt-0.5 text-[13px] text-orbit-muted">
                      Automatic outputs from due schedules and workspace triggers
                    </p>
                  </div>

                  {onClearRunHistory && (
                    <button
                      type="button"
                      onClick={onClearRunHistory}
                      className="cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12px] font-medium text-orbit-muted transition-colors hover:bg-orbit-danger-soft hover:text-orbit-danger"
                    >
                      Clear history
                    </button>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5">
                    {([
                      { id: 'all', label: 'All' },
                      { id: 'schedule', label: 'Schedules' },
                      { id: 'automation', label: 'Automations' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setHistoryFilter(tab.id)}
                        className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                          historyFilter === tab.id
                            ? 'bg-orbit-lavender-pill text-orbit-lavender-ink'
                            : 'border border-orbit-border bg-orbit-surface text-orbit-muted hover:text-orbit-ink'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex w-full items-center sm:w-[240px]">
                    <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-orbit-muted-2" />
                    <input
                      type="text"
                      aria-label="Filter run history"
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                      placeholder="Filter runs..."
                      className="w-full rounded-xl border border-orbit-border bg-orbit-surface py-1.5 pr-3 pl-8 text-[12.5px] text-orbit-ink placeholder:text-orbit-muted-2 focus:border-orbit-teal focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-3 divide-y divide-orbit-border-subtle rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xs">
                  {filteredRuns.length > 0 ? (
                    filteredRuns.slice(0, 12).map((entry) => {
                      const cleanText = cleanSummaryText(entry.summary);
                      const isLong = cleanText.length > 180;
                      const isExpanded = Boolean(expandedRunIds[entry.id]);

                      return (
                        <div key={entry.id} className="px-4 py-3 sm:px-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span className="rounded-md bg-orbit-pill px-2 py-0.5 text-[11px] font-medium text-orbit-ink-secondary">
                                {entry.kind === 'schedule' ? 'Schedule' : 'Automation'}
                              </span>
                              <span className="truncate text-[13px] font-semibold text-orbit-ink">
                                {processWorkspaceTitle(entry.title, { maxLength: 52 })}
                              </span>
                              <span className="text-[12px] text-orbit-muted">
                                ({entry.triggerOrCadence})
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="text-[11.5px] text-orbit-muted-2 tabular-nums">
                                {entry.executedAtLabel}
                              </span>
                              {onOpenRunInCanvas && (
                                <button
                                  type="button"
                                  onClick={() => onOpenRunInCanvas(entry)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface-soft px-2 py-1 text-[11.5px] font-medium text-orbit-ink transition-colors hover:border-orbit-teal-border hover:bg-orbit-teal-soft hover:text-orbit-teal"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>Open in Canvas</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="mt-1.5 text-[12.5px] leading-relaxed text-orbit-ink-body">
                            {isLong && !isExpanded ? `${cleanText.slice(0, 180)}…` : cleanText}
                          </p>
                          {isLong && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRunIds((prev) => ({
                                  ...prev,
                                  [entry.id]: !prev[entry.id],
                                }))
                              }
                              className="mt-1 cursor-pointer text-[11.5px] font-medium text-orbit-teal hover:underline"
                            >
                              {isExpanded ? 'Show less' : 'Show more'}
                            </button>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="px-5 py-6 text-center text-[13px] text-orbit-muted-2">
                      No background runs match your current filter.
                    </div>
                  )}
                </div>
              </section>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
