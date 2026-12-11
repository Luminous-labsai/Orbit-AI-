import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GoogleGenAI } from '@google/genai';
import type {
  AutomationEventType,
  AutomationRule,
  AutomationRunLogEntry,
  ScheduleItem,
} from '../types/orbit.ts';
import {
  computeNextRunAt,
  formatNextRunLabel,
  formatShortTimestamp,
  isScheduleDue,
  matchAutomationsForEvent,
  normalizeScheduleItem,
  reconcileSchedules,
} from '../utils/schedulerEngine.ts';
import { sanitizeAutomationSummaryExcerpt } from '../utils/workspaceMemory.ts';
import { callGeminiWithFallback } from './agentRunner.ts';
import { extractThoughtAndTextFromResponse } from './documentParser.ts';

export interface WorkspaceFileContextSummary {
  name: string;
  summary?: string;
  content?: string;
}

export interface AutomationExecutionContext {
  fileName?: string;
  fileContent?: string;
  taskTitle?: string;
  taskSummary?: string;
  meetingTitle?: string;
  meetingNotes?: string;
  sharedTarget?: string;
  sources?: string[];
}

export interface AutomationExecutionResult {
  ruleId: string;
  trigger: string;
  action: string;
  ok: boolean;
  live: boolean;
  executedAt: string;
  executedAtLabel: string;
  durationMs: number;
  summary: string;
}

export interface ScheduleExecutionResult {
  ok: boolean;
  live: boolean;
  executedAt: string;
  executedAtLabel: string;
  durationMs: number;
  summary: string;
  nextRunAt?: string;
  nextRun: string;
  sources: string[];
}

export interface SchedulerSnapshot {
  schedules: ScheduleItem[];
  automations: AutomationRule[];
  runHistory: AutomationRunLogEntry[];
  serverTime: string;
}

interface PersistedSchedulerState {
  schedules: ScheduleItem[];
  automations: AutomationRule[];
  runHistory: AutomationRunLogEntry[];
}

export interface BackgroundSchedulerOptions {
  initialSchedules?: ScheduleItem[];
  initialAutomations?: AutomationRule[];
  initialFiles?: WorkspaceFileContextSummary[];
  getGeminiClient?: () => GoogleGenAI | null;
  stateFilePath?: string | null;
}

const DEFAULT_STATE_PATH = path.join(os.tmpdir(), 'orbit-scheduler-state.json');
const MAX_RUN_HISTORY = 50;

export class BackgroundScheduler {
  private readonly initialSchedulesSeed: ScheduleItem[];
  private readonly initialAutomationsSeed: AutomationRule[];
  private readonly initialFilesSeed: WorkspaceFileContextSummary[];
  private schedules: ScheduleItem[] = [];
  private automations: AutomationRule[] = [];
  private workspaceFiles: WorkspaceFileContextSummary[] = [];
  private runHistory: AutomationRunLogEntry[] = [];
  private readonly runningScheduleIds = new Set<string>();
  private intervalTimer: NodeJS.Timeout | null = null;
  private readonly getGeminiClient: () => GoogleGenAI | null;
  private readonly stateFilePath: string | null;

  constructor(options: BackgroundSchedulerOptions = {}) {
    this.getGeminiClient = options.getGeminiClient ?? (() => null);
    this.stateFilePath =
      options.stateFilePath === undefined ? DEFAULT_STATE_PATH : options.stateFilePath;

    const now = new Date();
    this.initialSchedulesSeed = (options.initialSchedules ?? []).map((s) => ({ ...s }));
    this.initialAutomationsSeed = (options.initialAutomations ?? []).map((a) => ({ ...a }));
    this.initialFilesSeed = (options.initialFiles ?? []).map((f) => ({ ...f }));
    this.schedules = this.initialSchedulesSeed.map((s) => normalizeScheduleItem(s, now));
    this.automations = this.initialAutomationsSeed.map((a) => ({ ...a }));
    this.workspaceFiles = this.initialFilesSeed.map((f) => ({ ...f }));
    this.loadPersistedState(now);
  }

  private loadPersistedState(now: Date): void {
    if (!this.stateFilePath) return;
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedSchedulerState>;
      if (Array.isArray(parsed.schedules) && parsed.schedules.length > 0) {
        this.schedules = parsed.schedules.map((s) => normalizeScheduleItem(s, now));
      }
      if (Array.isArray(parsed.automations) && parsed.automations.length > 0) {
        this.automations = parsed.automations;
      }
      if (Array.isArray(parsed.runHistory)) {
        this.runHistory = parsed.runHistory.slice(0, MAX_RUN_HISTORY);
      }
    } catch {
      // Ignore corrupt temp state file
    }
  }

  private persistState(): void {
    if (!this.stateFilePath) return;
    try {
      const payload: PersistedSchedulerState = {
        schedules: this.schedules,
        automations: this.automations,
        runHistory: this.runHistory.slice(0, MAX_RUN_HISTORY),
      };
      fs.writeFileSync(this.stateFilePath, JSON.stringify(payload), 'utf8');
    } catch {
      // Non-fatal persistence failure
    }
  }

  private appendRunLog(entry: AutomationRunLogEntry): void {
    this.runHistory = [entry, ...this.runHistory].slice(0, MAX_RUN_HISTORY);
    this.persistState();
  }

  public getSnapshot(now: Date = new Date()): SchedulerSnapshot {
    return {
      schedules: this.schedules.map((s) => ({
        ...s,
        nextRun: formatNextRunLabel(s.nextRunAt, s.cadence, now),
      })),
      automations: this.automations.map((a) => ({ ...a })),
      runHistory: [...this.runHistory],
      serverTime: now.toISOString(),
    };
  }

  public syncState(params: {
    schedules?: ScheduleItem[];
    automations?: AutomationRule[];
    workspaceFiles?: WorkspaceFileContextSummary[];
  }): SchedulerSnapshot {
    const now = new Date();
    if (Array.isArray(params.schedules)) {
      this.schedules = reconcileSchedules(params.schedules, this.schedules, now);
    }
    if (Array.isArray(params.automations)) {
      const existingById = new Map(this.automations.map((a) => [a.id, a]));
      this.automations = params.automations.map((incoming) => {
        const existing = existingById.get(incoming.id);
        if (!existing) return { ...incoming };
        const incomingCount = incoming.runCount ?? 0;
        const existingCount = existing.runCount ?? 0;
        if (existingCount > incomingCount) {
          return {
            ...incoming,
            runCount: existingCount,
            lastRunAt: existing.lastRunAt ?? incoming.lastRunAt,
            lastRunAtIso: existing.lastRunAtIso ?? incoming.lastRunAtIso,
            lastSummary: existing.lastSummary ?? incoming.lastSummary,
          };
        }
        return { ...incoming };
      });
    }
    if (Array.isArray(params.workspaceFiles)) {
      this.workspaceFiles = params.workspaceFiles.slice(0, 40).map((f) => ({
        name: String(f.name || '').slice(0, 180),
        summary: typeof f.summary === 'string' ? f.summary.slice(0, 600) : undefined,
        content: typeof f.content === 'string' ? f.content.slice(0, 4000) : undefined,
      }));
    }
    this.persistState();
    return this.getSnapshot(now);
  }

  public resetState(now: Date = new Date()): SchedulerSnapshot {
    this.schedules = this.initialSchedulesSeed.map((s) => normalizeScheduleItem(s, now));
    this.automations = this.initialAutomationsSeed.map((a) => ({ ...a }));
    this.workspaceFiles = this.initialFilesSeed.map((f) => ({ ...f }));
    this.runHistory = [];
    this.runningScheduleIds.clear();
    this.persistState();
    return this.getSnapshot(now);
  }

  private resolveSourcesForSchedule(
    title: string,
    explicitSources?: string[]
  ): WorkspaceFileContextSummary[] {
    if (Array.isArray(explicitSources) && explicitSources.length > 0) {
      const byLower = new Map(
        this.workspaceFiles.map((f) => [f.name.toLowerCase(), f])
      );
      return explicitSources.slice(0, 5).map((name) => {
        const found = byLower.get(name.toLowerCase());
        return found ?? { name };
      });
    }
    const lower = title.toLowerCase();
    const matched = this.workspaceFiles.filter((f) => {
      const nameLower = f.name.toLowerCase();
      if (lower.includes('research') || lower.includes('market')) {
        return nameLower.includes('market') || nameLower.includes('customer');
      }
      if (lower.includes('roadmap') || lower.includes('check-in') || lower.includes('project')) {
        return nameLower.includes('roadmap') || nameLower.includes('brand');
      }
      return true;
    });
    return (matched.length > 0 ? matched : this.workspaceFiles).slice(0, 3);
  }

  private async synthesizeScheduleSummary(params: {
    title: string;
    cadence: string;
    prompt: string;
    sources: WorkspaceFileContextSummary[];
  }): Promise<{ live: boolean; summary: string }> {
    const ai = this.getGeminiClient();
    const sourceNames = params.sources.map((s) => s.name);
    const sourceSnippets = params.sources
      .map((s) =>
        [
          `File: ${s.name}`,
          s.summary ? `Summary: ${s.summary}` : null,
          s.content ? `Excerpt: ${s.content.slice(0, 1000)}` : null,
        ]
          .filter(Boolean)
          .join('\n')
      )
      .join('\n\n');

    if (ai) {
      try {
        const { response } = await callGeminiWithFallback(ai, {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: [
                    `Scheduled Job: ${params.title}`,
                    `Cadence: ${params.cadence || 'On demand'}`,
                    `Sources: ${sourceNames.join(', ') || 'Workspace context'}`,
                    `Instructions: ${
                      params.prompt ||
                      'Summarize key updates, status, and recommended next steps.'
                    }`,
                    sourceSnippets ? `Workspace Context:\n${sourceSnippets}` : null,
                  ]
                    .filter(Boolean)
                    .join('\n\n'),
                },
              ],
            },
          ],
          systemInstruction:
            'You are Orbit background scheduler. Produce a crisp, factual 2-sentence plain-text execution summary (no Markdown headers, asterisks, or bold syntax) grounded in the provided workspace context.',
          attachGoogleSearch: false,
          includeThoughts: false,
          timeoutMs: 18_000,
        });
        const parsed = extractThoughtAndTextFromResponse(response);
        if (parsed.content?.trim()) {
          const cleaned = parsed.content
            .replace(/\*\*(.*?)\*\*/g, '$1')
            .replace(/^\s*[-*#]+\s+/gm, '')
            .replace(/\s*\n+\s*/g, ' ')
            .trim();
          return { live: true, summary: cleaned };
        }
      } catch {
        // Fall back to deterministic grounded synthesis below
      }
    }

    const firstSource = params.sources[0];
    const detail = firstSource?.summary
      ? ` Key reference (${firstSource.name}): ${firstSource.summary}`
      : '';
    return {
      live: false,
      summary: `Executed "${params.title}" (${params.cadence || 'On demand'}) across ${
        sourceNames.length > 0 ? sourceNames.join(', ') : 'workspace context'
      }.${detail}`.trim(),
    };
  }

  public async runScheduleNow(
    params: {
      id?: string;
      title: string;
      cadence?: string;
      prompt?: string;
      sources?: string[];
    },
    triggerKind: 'manual' | 'scheduled' = 'manual',
    now: Date = new Date()
  ): Promise<ScheduleExecutionResult> {
    const startedAt = Date.now();
    const existing = params.id
      ? this.schedules.find((s) => s.id === params.id)
      : undefined;
    const title = (params.title || existing?.title || 'Scheduled task').trim();
    const cadence = (params.cadence || existing?.cadence || 'On demand').trim();
    const prompt = (
      params.prompt ||
      existing?.prompt ||
      `Execute scheduled job "${title}". Review workspace context and summarize key updates and next steps.`
    ).trim();

    const resolvedSources = this.resolveSourcesForSchedule(title, params.sources);
    const sourceNames = resolvedSources.map((s) => s.name);

    const nextDate = computeNextRunAt(cadence, new Date(now.getTime() + 1000));
    const nextRunAt = nextDate ? nextDate.toISOString() : undefined;
    const nextRun = formatNextRunLabel(nextRunAt, cadence, now);

    // Advance nextRunAt before async execution so concurrent ticks won't double-fire
    const executedAtIso = now.toISOString();
    const executedAtLabel = formatShortTimestamp(now);
    if (existing) {
      this.schedules = this.schedules.map((s) =>
        s.id === existing.id
          ? {
              ...s,
              nextRunAt,
              nextRun,
              lastRunAt: executedAtLabel,
              lastRunAtIso: executedAtIso,
            }
          : s
      );
      this.persistState();
    }

    const { live, summary } = await this.synthesizeScheduleSummary({
      title,
      cadence,
      prompt,
      sources: resolvedSources,
    });

    const finishedIso = new Date().toISOString();
    const finishedLabel = formatShortTimestamp(finishedIso);
    if (existing) {
      this.schedules = this.schedules.map((s) =>
        s.id === existing.id
          ? {
              ...s,
              lastRunAt: finishedLabel,
              lastRunAtIso: finishedIso,
              lastSummary: summary,
              nextRunAt,
              nextRun: formatNextRunLabel(nextRunAt, s.cadence, new Date()),
            }
          : s
      );
    }

    const durationMs = Date.now() - startedAt;
    this.appendRunLog({
      id: `run-sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'schedule',
      sourceId: existing?.id ?? params.id ?? `sched-${Date.now()}`,
      title,
      triggerOrCadence: cadence,
      executedAt: finishedIso,
      executedAtLabel: finishedLabel,
      durationMs,
      live,
      summary,
      eventType: triggerKind,
      sources: sourceNames,
    });

    return {
      ok: true,
      live,
      executedAt: finishedIso,
      executedAtLabel: finishedLabel,
      durationMs,
      summary,
      nextRunAt,
      nextRun,
      sources: sourceNames,
    };
  }

  public async executeAutomationRule(params: {
    ruleId?: string;
    trigger: string;
    action: string;
    eventType?: AutomationEventType | 'manual';
    context?: AutomationExecutionContext;
  }): Promise<AutomationExecutionResult> {
    const startedAt = Date.now();
    const ctx = params.context ?? {};
    const ai = this.getGeminiClient();

    const contextLines = [
      `Automation Trigger: ${params.trigger}`,
      `Configured Action: ${params.action}`,
      ctx.fileName ? `Target File: ${ctx.fileName}` : null,
      ctx.fileContent ? `Document Excerpt:\n${ctx.fileContent.slice(0, 6000)}` : null,
      ctx.taskTitle ? `Task: ${ctx.taskTitle}` : null,
      ctx.taskSummary ? `Task Summary:\n${ctx.taskSummary.slice(0, 2000)}` : null,
      ctx.meetingTitle ? `Meeting: ${ctx.meetingTitle}` : null,
      ctx.meetingNotes ? `Meeting Notes:\n${ctx.meetingNotes.slice(0, 4000)}` : null,
      ctx.sharedTarget ? `Shared Destination: ${ctx.sharedTarget}` : null,
    ].filter(Boolean);

    let live = false;
    let summary = '';

    if (ai) {
      try {
        const { response } = await callGeminiWithFallback(ai, {
          contents: [
            {
              role: 'user',
              parts: [{ text: contextLines.join('\n\n') }],
            },
          ],
          systemInstruction:
            'You are Orbit Automation Engine. Execute the requested automation concisely in 1–3 crisp, actionable sentences (no Markdown headers). Output the concrete result of performing the action on the provided context.',
          attachGoogleSearch: false,
          includeThoughts: false,
          timeoutMs: 16_000,
        });
        const parsed = extractThoughtAndTextFromResponse(response);
        if (parsed.content?.trim()) {
          live = true;
          summary = parsed.content.trim();
        }
      } catch {
        // Fall through to deterministic execution
      }
    }

    if (!summary) {
      if (ctx.fileContent) {
        const snippet = sanitizeAutomationSummaryExcerpt(ctx.fileContent, 210);
        summary = `${params.action}: ${snippet}`;
      } else if (ctx.meetingTitle || ctx.meetingNotes) {
        summary = `Follow-up notes drafted for "${ctx.meetingTitle || 'Workspace meeting'}": captured key decisions, owners, and next action items.`;
      } else if (ctx.sharedTarget || params.eventType === 'task_shared') {
        summary = `Notified workspace owners for "${
          ctx.taskTitle || 'shared deliverable'
        }"${ctx.sharedTarget ? ` (${ctx.sharedTarget})` : ''}.`;
      } else {
        summary = `Executed "${params.action}" for trigger "${params.trigger}"${
          ctx.fileName ? ` on ${ctx.fileName}` : ''
        }.`;
      }
    }

    const executedAt = new Date().toISOString();
    const executedAtLabel = formatShortTimestamp(executedAt);
    const durationMs = Date.now() - startedAt;

    if (params.ruleId) {
      this.automations = this.automations.map((a) =>
        a.id === params.ruleId
          ? {
              ...a,
              runCount: (a.runCount ?? 0) + 1,
              lastRunAt: executedAtLabel,
              lastRunAtIso: executedAt,
              lastSummary: summary,
            }
          : a
      );
    }

    this.appendRunLog({
      id: `run-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'automation',
      sourceId: params.ruleId ?? `auto-${Date.now()}`,
      title: params.action,
      triggerOrCadence: params.trigger,
      executedAt,
      executedAtLabel,
      durationMs,
      live,
      summary,
      eventType: params.eventType ?? 'manual',
      sources: [ctx.fileName, ctx.taskTitle, ctx.meetingTitle].filter(
        (v): v is string => Boolean(v)
      ),
    });

    return {
      ruleId: params.ruleId ?? '',
      trigger: params.trigger,
      action: params.action,
      ok: true,
      live,
      executedAt,
      executedAtLabel,
      durationMs,
      summary,
    };
  }

  public async executeEventAutomations(params: {
    eventType: AutomationEventType;
    rules?: AutomationRule[];
    context?: AutomationExecutionContext;
  }): Promise<{
    eventType: AutomationEventType;
    matchedCount: number;
    results: AutomationExecutionResult[];
  }> {
    const candidateRules =
      Array.isArray(params.rules) && params.rules.length > 0
        ? params.rules
        : this.automations;

    const matched = matchAutomationsForEvent(candidateRules, params.eventType);
    if (matched.length === 0) {
      return {
        eventType: params.eventType,
        matchedCount: 0,
        results: [],
      };
    }

    const results = await Promise.all(
      matched.map((rule) =>
        this.executeAutomationRule({
          ruleId: rule.id,
          trigger: rule.trigger,
          action: rule.action,
          eventType: params.eventType,
          context: params.context,
        })
      )
    );

    return {
      eventType: params.eventType,
      matchedCount: matched.length,
      results,
    };
  }

  public async tick(now: Date = new Date()): Promise<ScheduleExecutionResult[]> {
    const dueSchedules = this.schedules.filter(
      (s) => isScheduleDue(s, now) && !this.runningScheduleIds.has(s.id)
    );

    if (dueSchedules.length === 0) {
      return [];
    }

    const results: ScheduleExecutionResult[] = [];
    for (const schedule of dueSchedules) {
      this.runningScheduleIds.add(schedule.id);
      try {
        const result = await this.runScheduleNow(
          {
            id: schedule.id,
            title: schedule.title,
            cadence: schedule.cadence,
            prompt: schedule.prompt,
          },
          'scheduled',
          now
        );
        results.push(result);

        // Also trigger any enabled task_completed automations when a background schedule finishes
        await this.executeEventAutomations({
          eventType: 'task_completed',
          context: {
            taskTitle: schedule.title,
            taskSummary: result.summary,
            sources: result.sources,
          },
        });
      } finally {
        this.runningScheduleIds.delete(schedule.id);
      }
    }

    return results;
  }

  public startLoop(intervalMs = 5_000): void {
    if (this.intervalTimer) return;
    this.intervalTimer = setInterval(() => {
      void this.tick(new Date()).catch((err) => {
        console.error('Background scheduler tick error:', err);
      });
    }, intervalMs);
    this.intervalTimer.unref();
  }

  public stopLoop(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }
}
