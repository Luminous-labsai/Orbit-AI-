import {
  ActiveWorkspaceTask,
  AgentMode,
  AutomationRule,
  FileTypeFilter,
  IntegrationCategory,
  IntegrationItem,
  IntegrationSortOption,
  LibraryFile,
  LibrarySortOption,
  OrbitView,
  RecentTask,
  ScheduleItem,
  TabSessionState,
  ThemeMode,
  WorkspaceTab,
} from '../types/orbit';
import { INITIAL_ACTIVE_TASK } from '../data/orbitSeed';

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
  return filtered;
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
  prompt?: string
): ScheduleItem {
  const trimmedTitle = title.trim();
  const trimmedCadence = cadence.trim();
  if (!trimmedTitle || !trimmedCadence) {
    throw new Error('Schedule title and cadence are required.');
  }
  const derivedNext = trimmedCadence.replace(/^every\s+/i, '').trim();
  return {
    id: `sched-${Date.now()}`,
    title: trimmedTitle,
    cadence: trimmedCadence,
    nextRun: `Next: ${derivedNext.charAt(0).toUpperCase()}${derivedNext.slice(1)}`,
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
  view: OrbitView
): { tabs: WorkspaceTab[]; activeTabId: string } {
  const updated = tabs.map((tab) =>
    tab.id === activeTabId
      ? { ...tab, view, title: tabs.length > 1 ? getViewLabel(view) : 'Orbit' }
      : tab
  );
  return { tabs: updated, activeTabId };
}

export function getProfileInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OM';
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

