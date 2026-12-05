import {
  ActiveWorkspaceTask,
  AgentMode,
  AutomationRule,
  ChatMessage,
  FileTypeFilter,
  IntegrationCategory,
  IntegrationItem,
  IntegrationSortOption,
  LibraryFile,
  LibrarySortOption,
  OrbitView,
  PrivacySettings,
  RecentTask,
  ScheduleItem,
  TabSessionState,
  ThemeMode,
  ToastVariant,
  WorkspaceNotification,
  WorkspaceTab,
} from '../types/orbit';
import { INITIAL_ACTIVE_TASK } from '../data/orbitSeed';
import { computeNextRunAt, formatNextRunLabel } from './schedulerEngine';

export function filterLibraryFiles(
  files: LibraryFile[],
  query: string,
  typeFilter: FileTypeFilter,
  sortBy: LibrarySortOption = 'date-desc'
): LibraryFile[] {
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = files.filter((file) => {
    const matchesType = typeFilter === 'All' || file.extension === typeFilter;
    if (!matchesType) return false;
    if (!normalizedQuery) return true;
    return (
      file.name.toLowerCase().includes(normalizedQuery) ||
      file.typeLabel.toLowerCase().includes(normalizedQuery) ||
      file.extension.toLowerCase().includes(normalizedQuery)
    );
  });

  if (sortBy === 'name-asc') {
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  }
  return filtered
    .map((file, idx) => ({
      file,
      idx,
      ts: parseWorkspaceItemTimestampMs(file.addedAtIso, file.addedDate),
    }))
    .sort((a, b) => {
      if (a.ts !== null && b.ts !== null && b.ts !== a.ts) {
        return b.ts - a.ts;
      }
      if (a.ts !== null && b.ts === null) return -1;
      if (a.ts === null && b.ts !== null) return 1;
      return a.idx - b.idx;
    })
    .map((entry) => entry.file);
}

export function inferLibraryFileExtension(
  filename: string
): LibraryFile['extension'] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'DOCX';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return 'XLSX';
  }
  return 'Other';
}

export function formatFileTypeLabel(extension: LibraryFile['extension']): string {
  switch (extension) {
    case 'PDF':
      return 'PDF document';
    case 'DOCX':
      return 'DOCX document';
    case 'XLSX':
      return 'XLSX spreadsheet';
    default:
      return 'Workspace document';
  }
}

export function filterAndSortIntegrations(
  integrations: IntegrationItem[],
  query: string,
  category: IntegrationCategory,
  sortBy: IntegrationSortOption
): IntegrationItem[] {
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = integrations.filter((item) => {
    const matchesCategory = category === 'All' || item.category === category;
    if (!matchesCategory) return false;
    if (!normalizedQuery) return true;
    return (
      item.name.toLowerCase().includes(normalizedQuery) ||
      item.description.toLowerCase().includes(normalizedQuery) ||
      item.category.toLowerCase().includes(normalizedQuery)
    );
  });

  if (sortBy === 'name-asc') {
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  }
  if (sortBy === 'status') {
    return [...filtered].sort((a, b) => Number(b.connected) - Number(a.connected));
  }
  return filtered;
}

export function toggleScheduleInList(
  schedules: ScheduleItem[],
  id: string
): ScheduleItem[] {
  return schedules.map((item) =>
    item.id === id ? { ...item, enabled: !item.enabled } : item
  );
}

export function createScheduleItem(
  title: string,
  cadence: string,
  iconType: ScheduleItem['iconType'],
  prompt?: string,
  now: Date = new Date()
): ScheduleItem {
  const trimmedTitle = title.trim();
  const trimmedCadence = cadence.trim();
  if (!trimmedTitle || !trimmedCadence) {
    throw new Error('Schedule title and cadence are required.');
  }
  const nextDate = computeNextRunAt(trimmedCadence, now);
  const nextRunAt = nextDate ? nextDate.toISOString() : undefined;
  return {
    id: `sched-${Date.now()}`,
    title: trimmedTitle,
    cadence: trimmedCadence,
    nextRunAt,
    nextRun: formatNextRunLabel(nextRunAt, trimmedCadence, now),
    enabled: true,
    iconType,
    prompt: prompt?.trim() || undefined,
  };
}

export function toggleAutomationInList(
  automations: AutomationRule[],
  id: string
): AutomationRule[] {
  return automations.map((rule) =>
    rule.id === id ? { ...rule, enabled: !rule.enabled } : rule
  );
}

export function createAutomationRule(
  trigger: string,
  action: string
): AutomationRule {
  const trimmedTrigger = trigger.trim();
  const trimmedAction = action.trim();
  if (!trimmedTrigger || !trimmedAction) {
    throw new Error('Trigger and action are required.');
  }
  return {
    id: `auto-${Date.now()}`,
    trigger: trimmedTrigger,
    action: trimmedAction,
    enabled: true,
    runCount: 0,
  };
}

export function toggleIntegrationInList(
  integrations: IntegrationItem[],
  id: string
): IntegrationItem[] {
  return integrations.map((item) => {
    if (item.id !== id) return item;
    const nextConnected = !item.connected;
    return {
      ...item,
      connected: nextConnected,
      lastSynced: nextConnected ? 'Synced just now' : undefined,
      permissionText:
        item.kind === 'toggle'
          ? nextConnected
            ? 'Status: Enabled'
            : 'Status: Disabled'
          : item.permissionText,
    };
  });
}

export function generateTaskOutput(
  prompt: string,
  attachedNames: string[]
): {
  outputSummary: string;
  outputHighlights: string[];
  outputSources: string[];
} {
  const cleanPrompt = prompt.trim();
  const sources =
    attachedNames.length > 0
      ? attachedNames
      : ['Product roadmap.docx', 'Brand guidelines.pdf', 'Web search'];

  return {
    outputSummary: `Orbit synthesized findings for "${cleanPrompt}" across ${sources.length} workspace source${sources.length > 1 ? 's' : ''}.`,
    outputHighlights: [
      `Cross-referenced key objectives and constraints from ${sources[0]}.`,
      'Identified top 3 recommended next actions prioritized by team impact and effort.',
      'Prepared an executive-ready summary ready for review or export to your Library.',
    ],
    outputSources: sources,
  };
}

export function buildTaskFromPrompt(
  prompt: string,
  attachedNames: string[]
): { recentTask: RecentTask; activeTask: ActiveWorkspaceTask } {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Please describe a task before running.');
  }
  const shortTitle =
    cleanPrompt.length > 34 ? `${cleanPrompt.slice(0, 31).trim()}...` : cleanPrompt;
  const sourcesCount = Math.max(1, attachedNames.length || 3);
  const generated = generateTaskOutput(cleanPrompt, attachedNames);

  return {
    recentTask: {
      id: `task-${Date.now()}`,
      title: shortTitle,
      prompt: cleanPrompt,
      updatedAt: 'Just now',
      status: 'In progress',
      ...generated,
    },
    activeTask: {
      id: `active-${Date.now()}`,
      title: shortTitle,
      category: 'Task run',
      sourcesCount,
      requiresReview: true,
      reviewSummary: `Orbit is processing "${cleanPrompt}" using ${sourcesCount} workspace source${sourcesCount > 1 ? 's' : ''}. Review outputs before sharing externally.`,
      ...generated,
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
    },
  };
}

export function advanceTaskStep(
  task: ActiveWorkspaceTask,
  stage: 1 | 2 | 3
): ActiveWorkspaceTask {
  if (stage === 1) {
    return {
      ...task,
      steps: [
        { id: 'step-1', label: 'Understanding request', status: 'completed' },
        { id: 'step-2', label: 'Searching sources', status: 'completed' },
        {
          id: 'step-3',
          label: 'Preparing summary',
          status: 'active',
          subSteps: [
            { id: 'sub-1', label: 'Extracting key findings', status: 'completed' },
            { id: 'sub-2', label: 'Drafting comparison', status: 'active' },
            { id: 'sub-3', label: 'Finalizing summary', status: 'pending' },
          ],
        },
      ],
    };
  }
  if (stage === 2) {
    return {
      ...task,
      steps: [
        { id: 'step-1', label: 'Understanding request', status: 'completed' },
        { id: 'step-2', label: 'Searching sources', status: 'completed' },
        {
          id: 'step-3',
          label: 'Preparing summary',
          status: 'active',
          subSteps: [
            { id: 'sub-1', label: 'Extracting key findings', status: 'completed' },
            { id: 'sub-2', label: 'Drafting comparison', status: 'completed' },
            { id: 'sub-3', label: 'Finalizing summary', status: 'active' },
          ],
        },
      ],
    };
  }
  return {
    ...task,
    swarmAgents: task.swarmAgents?.map((agent) => ({
      ...agent,
      status: 'completed' as const,
      progressPercent: 100,
    })),
    steps: [
      { id: 'step-1', label: 'Understanding request', status: 'completed' },
      { id: 'step-2', label: 'Searching sources', status: 'completed' },
      {
        id: 'step-3',
        label: 'Preparing summary',
        status: 'completed',
        subSteps: [
          { id: 'sub-1', label: 'Extracting key findings', status: 'completed' },
          { id: 'sub-2', label: 'Drafting comparison', status: 'completed' },
          { id: 'sub-3', label: 'Finalizing summary', status: 'completed' },
        ],
      },
    ],
  };
}

export function getViewLabel(view: OrbitView): string {
  switch (view) {
    case 'tasks':
      return 'Orbit';
    case 'automations':
      return 'Automations';
    case 'library':
      return 'Library';
    case 'integrations':
      return 'Integrations';
    case 'settings':
      return 'Settings';
  }
}

export function openOrAddWorkspaceTab(
  tabs: WorkspaceTab[],
  activeTabId: string,
  view: OrbitView,
  tasksTitle?: string
): { tabs: WorkspaceTab[]; activeTabId: string } {
  const updated = tabs.map((tab) => {
    if (tab.id !== activeTabId) return tab;
    let nextTitle = tabs.length > 1 ? getViewLabel(view) : 'Orbit';
    if (
      view === 'tasks' &&
      tasksTitle &&
      tasksTitle.trim() &&
      tasksTitle !== 'Orbit agent ready' &&
      tasksTitle !== 'Orbit'
    ) {
      const clean = tasksTitle.trim();
      nextTitle = clean.length > 22 ? `${clean.slice(0, 22).trimEnd()}…` : clean;
    }
    return { ...tab, view, title: nextTitle };
  });
  return { tabs: updated, activeTabId };
}

export function getProfileInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'WM';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function createEmptyTabSession(defaultMode: AgentMode = 'agent'): TabSessionState {
  return {
    promptValue: '',
    agentMode: defaultMode,
    attachedFiles: [],
    activeRecentTaskId: null,
    activeTask: {
      ...INITIAL_ACTIVE_TASK,
      steps: INITIAL_ACTIVE_TASK.steps.map((s) => ({ ...s })),
    },
    messages: [],
    artifactsById: {},
    activeArtifact: null,
    canvasMode: false,
    rightPaneMode: 'activity',
    sessionDirty: false,
  };
}

export const THEME_STORAGE_KEY = 'orbit-theme';

export function readStoredTheme(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): ThemeMode {
  try {
    const val = storage?.getItem(THEME_STORAGE_KEY);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function persistTheme(
  theme: ThemeMode,
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function applyThemePreference(
  theme: ThemeMode,
  root: HTMLElement | null | undefined =
    typeof document !== 'undefined' ? document.documentElement : undefined
): void {
  if (!root) return;
  if (theme === 'dark') {
    root.classList.add('dark');
    root.dataset.theme = 'dark';
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.dataset.theme = 'light';
    root.style.colorScheme = 'light';
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getRetentionWindowMs(
  retention: PrivacySettings['dataRetention']
): number | null {
  switch (retention) {
    case '30 days':
      return 30 * DAY_MS;
    case '90 days':
      return 90 * DAY_MS;
    case '6 months':
      return 182 * DAY_MS;
    case '12 months':
      return 365 * DAY_MS;
    case 'Forever':
    default:
      return null;
  }
}

export function parseWorkspaceItemTimestampMs(
  iso?: string,
  displayLabel?: string,
  nowMs: number = Date.now()
): number | null {
  if (iso) {
    const parsedIso = Date.parse(iso);
    if (!Number.isNaN(parsedIso)) return parsedIso;
  }
  const label = (displayLabel || '').trim();
  if (!label) return null;
  const lower = label.toLowerCase();
  if (lower === 'just now' || lower.startsWith('today')) {
    return nowMs;
  }
  if (lower.startsWith('yesterday')) {
    return nowMs - DAY_MS;
  }
  const datePart = label.replace(/,\s*\d{1,2}:\d{2}\s*(?:am|pm)$/i, '').trim();
  const parsedLabel = Date.parse(datePart);
  if (!Number.isNaN(parsedLabel)) return parsedLabel;
  return null;
}

export function pruneExpiredWorkspaceData(params: {
  recentTasks: RecentTask[];
  notifications: WorkspaceNotification[];
  retention: PrivacySettings['dataRetention'];
  now?: number;
}): {
  recentTasks: RecentTask[];
  notifications: WorkspaceNotification[];
  prunedTasksCount: number;
  prunedNotificationsCount: number;
} {
  const nowMs = params.now ?? Date.now();
  const windowMs = getRetentionWindowMs(params.retention);
  if (windowMs === null) {
    return {
      recentTasks: params.recentTasks,
      notifications: params.notifications,
      prunedTasksCount: 0,
      prunedNotificationsCount: 0,
    };
  }
  const cutoffMs = nowMs - windowMs;

  const retainedTasks = params.recentTasks.filter((task) => {
    const ts = parseWorkspaceItemTimestampMs(task.createdAtIso, task.updatedAt, nowMs);
    return ts === null || ts >= cutoffMs;
  });

  const retainedNotifications = params.notifications.filter((notif) => {
    const ts = parseWorkspaceItemTimestampMs(notif.timestampIso, notif.time, nowMs);
    return ts === null || ts >= cutoffMs;
  });

  return {
    recentTasks: retainedTasks,
    notifications: retainedNotifications,
    prunedTasksCount: params.recentTasks.length - retainedTasks.length,
    prunedNotificationsCount: params.notifications.length - retainedNotifications.length,
  };
}

export const MAX_TASK_PROMPT_CHARS = 40_000;
export const WARN_TASK_PROMPT_CHARS = 35_000;

export function validateTaskPrompt(prompt: string): {
  valid: boolean;
  trimmedLength: number;
  rawLength: number;
  error?: string;
} {
  const rawLength = prompt.length;
  const trimmed = prompt.trim();
  const trimmedLength = trimmed.length;
  if (trimmedLength === 0) {
    return {
      valid: false,
      trimmedLength,
      rawLength,
      error: 'Please describe a task or select a suggested task below.',
    };
  }
  if (trimmedLength > MAX_TASK_PROMPT_CHARS) {
    return {
      valid: false,
      trimmedLength,
      rawLength,
      error: `Prompt exceeds the ${MAX_TASK_PROMPT_CHARS.toLocaleString()}-character limit (${trimmedLength.toLocaleString()} characters). Shorten your prompt or attach large text as a file.`,
    };
  }
  return { valid: true, trimmedLength, rawLength };
}

export const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.com',
  '.scr',
  '.pif',
  '.vbs',
  '.vbe',
  '.jse',
  '.wsf',
  '.wsh',
  '.ps1',
  '.dll',
  '.sys',
  '.drv',
  '.cpl',
  '.app',
  '.dmg',
  '.pkg',
  '.deb',
  '.rpm',
  '.apk',
  '.ipa',
  '.jar',
  '.elf',
  '.run',
]);

export const BLOCKED_UPLOAD_MIME_TYPES = new Set([
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-msdos-program',
  'application/x-executable',
  'application/x-sharedlib',
  'application/x-msi',
  'application/vnd.microsoft.portable-executable',
  'application/x-apple-diskimage',
  'application/vnd.android.package-archive',
  'application/java-archive',
]);

export const MAX_UPLOAD_FILE_BYTES = 25 * 1024 * 1024;

export function getBlockedFileReason(file: {
  name: string;
  type?: string;
  size?: number;
}): string | null {
  const lowerName = (file.name || '').trim().toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';
  if (ext && BLOCKED_UPLOAD_EXTENSIONS.has(ext)) {
    return `Executable or installer file type (${ext}) is not allowed for security`;
  }
  const lowerMime = (file.type || '').trim().toLowerCase().split(';')[0];
  if (lowerMime && BLOCKED_UPLOAD_MIME_TYPES.has(lowerMime)) {
    return `Unsupported executable format (${lowerMime})`;
  }
  if (typeof file.size === 'number' && file.size > MAX_UPLOAD_FILE_BYTES) {
    return 'File exceeds the 25 MB workspace upload limit';
  }
  return null;
}

export function validateWorkspaceUploadFiles<
  T extends { name: string; type?: string; size?: number },
>(
  files: ReadonlyArray<T>
): {
  accepted: T[];
  rejected: Array<{ name: string; reason: string }>;
} {
  const accepted: T[] = [];
  const rejected: Array<{ name: string; reason: string }> = [];
  for (const file of files) {
    const reason = getBlockedFileReason(file);
    if (reason) {
      rejected.push({ name: file.name || 'Unnamed file', reason });
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejected };
}

export function hasBlockedDragMime(
  items: Iterable<{ kind?: string; type?: string }> | null | undefined
): boolean {
  if (!items) return false;
  for (const item of items) {
    if (item.kind && item.kind !== 'file') continue;
    const lowerMime = (item.type || '').trim().toLowerCase().split(';')[0];
    if (lowerMime && BLOCKED_UPLOAD_MIME_TYPES.has(lowerMime)) {
      return true;
    }
  }
  return false;
}

export function resolveToastVariant(
  title: string,
  description?: string,
  explicit?: ToastVariant
): ToastVariant {
  if (explicit) return explicit;
  const text = `${title} ${description ?? ''}`;
  if (
    /\b(error|failed|fail|blocked|invalid|unable|unsupported|rejected|denied|cannot|unavailable|exceeded|missing|issue)\b/i.test(
      text
    )
  ) {
    return 'error';
  }
  if (/\b(warning|dry-run|notice|ended)\b/i.test(text)) {
    return 'warning';
  }
  return 'success';
}

export function finalizeInterruptedSessionMessages(
  messages: ChatMessage[],
  stoppedNote = 'Run stopped before completion.'
): ChatMessage[] {
  return messages.map((m) => {
    if (!m.isStreaming) return m;
    const trimmed = m.content.trim();
    const isPlaceholder =
      !trimmed ||
      trimmed === 'Running live Gemini execution...' ||
      trimmed === 'Generating in Canvas...';
    return {
      ...m,
      isStreaming: false,
      content: isPlaceholder ? stoppedNote : m.content,
      reasoningSteps: (m.reasoningSteps ?? []).map((s) =>
        s.status === 'running' ? { ...s, status: 'skipped' as const } : s
      ),
      swarmAgents: m.swarmAgents?.map((a) =>
        a.status === 'working'
          ? { ...a, status: 'failed' as const, currentActivity: 'Stopped before completion' }
          : a
      ),
    };
  });
}

export function findTabIdsWithActiveTask(
  sessionsByTabId: Record<string, TabSessionState>,
  taskId: string
): string[] {
  return Object.entries(sessionsByTabId)
    .filter(([, sess]) => sess?.activeRecentTaskId === taskId)
    .map(([tabId]) => tabId);
}

