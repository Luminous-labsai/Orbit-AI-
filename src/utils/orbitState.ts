import {
  ActiveWorkspaceTask,
  AgentMode,
  AutomationRule,
  ChatMessage,
  FileTypeFilter,
  IntegrationCategory,
  IntegrationItem,
  IntegrationSortOption,
  LibraryCategoryFilter,
  LibraryFile,
  LibrarySortOption,
  OrbitView,
  PrivacySettings,
  ProfileSettings,
  RecentTask,
  ScheduleItem,
  TabSessionState,
  ThemeMode,
  ToastVariant,
  WorkspaceNotification,
  WorkspaceSkill,
  WorkspaceSkillCategory,
  WorkspaceTab,
} from '../types/orbit';
import { INITIAL_ACTIVE_TASK } from '../data/orbitSeed';
import {
  advanceTaskStep,
  formatFileTypeLabel,
  inferLibraryFileExtension,
  processWorkspaceTitle,
} from './workspaceMemory';
import { computeNextRunAt, formatNextRunLabel } from './schedulerEngine';

export { advanceTaskStep, formatFileTypeLabel, inferLibraryFileExtension };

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

export const LIBRARY_CATEGORY_FILTERS: LibraryCategoryFilter[] = [
  'All',
  'Text & PDF',
  'Websites',
  'Slides',
  'Games',
  'Spreadsheets',
  'Images',
  'Videos',
  'Audio',
  'Mobile apps',
  'Others',
];

export function classifyLibraryFileCategory(
  file: Pick<LibraryFile, 'name' | 'typeLabel' | 'extension' | 'mimeType' | 'summary'>
): Exclude<LibraryCategoryFilter, 'All'> {
  const nameLower = (file.name || '').toLowerCase();
  const typeLower = (file.typeLabel || '').toLowerCase();
  const mimeLower = (file.mimeType || '').toLowerCase();
  const summaryLower = (file.summary || '').toLowerCase();

  if (/\.(mp4|mov|webm|mkv|avi)$/i.test(nameLower) || mimeLower.startsWith('video/')) {
    return 'Videos';
  }
  if (/\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(nameLower) || mimeLower.startsWith('audio/')) {
    return 'Audio';
  }
  if (
    /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(nameLower) ||
    mimeLower.startsWith('image/')
  ) {
    return 'Images';
  }
  if (/\.(pptx?|key)$/i.test(nameLower) || /\b(slide|slides|deck|presentation)\b/i.test(`${nameLower} ${typeLower}`)) {
    return 'Slides';
  }
  if (/\.(xlsx|xls|csv|tsv)$/i.test(nameLower) || file.extension === 'XLSX' || typeLower.includes('spreadsheet')) {
    return 'Spreadsheets';
  }
  if (/\.(html?|css|jsx|tsx)$/i.test(nameLower) || /\b(website|landing page|html)\b/i.test(`${nameLower} ${typeLower}`)) {
    return 'Websites';
  }
  if (/\b(game|arcade|puzzle|tetris|chess|canvas game)\b/i.test(`${nameLower} ${typeLower} ${summaryLower}`)) {
    return 'Games';
  }
  if (/\b(mobile app|ios|android|flutter|react native)\b/i.test(`${nameLower} ${typeLower} ${summaryLower}`)) {
    return 'Mobile apps';
  }
  if (
    file.extension === 'PDF' ||
    file.extension === 'DOCX' ||
    /\.(pdf|docx?|md|txt|rtf)$/i.test(nameLower) ||
    typeLower.includes('document') ||
    typeLower.includes('pdf') ||
    typeLower.includes('text')
  ) {
    return 'Text & PDF';
  }
  return 'Others';
}

export function filterLibraryFilesByCategory(
  files: LibraryFile[],
  query: string,
  categoryFilter: LibraryCategoryFilter = 'All',
  typeFilter: FileTypeFilter = 'All',
  sortBy: LibrarySortOption = 'date-desc'
): LibraryFile[] {
  const base = filterLibraryFiles(files, query, typeFilter, sortBy);
  if (categoryFilter === 'All') return base;
  return base.filter((file) => classifyLibraryFileCategory(file) === categoryFilter);
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatClockTime(date: Date): string {
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
}

export function getLibraryFileGroupMetadata(
  file: Pick<LibraryFile, 'addedAtIso' | 'addedDate'>,
  nowMs: number = Date.now()
): { key: string; label: string; timeLabel: string } {
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - DAY_MS;

  if (file.addedAtIso) {
    const parsed = Date.parse(file.addedAtIso);
    if (!Number.isNaN(parsed)) {
      const d = new Date(parsed);
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const timeLabel = formatClockTime(d);
      if (dayStart === startOfToday) {
        return { key: 'today', label: 'Today', timeLabel };
      }
      if (dayStart === startOfYesterday) {
        return { key: 'yesterday', label: 'Yesterday', timeLabel };
      }
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
      return { key, label, timeLabel };
    }
  }

  const rawLabel = (file.addedDate || '').trim();
  const lower = rawLabel.toLowerCase();
  if (!rawLabel || lower === 'just now' || lower.startsWith('today')) {
    const timeMatch = rawLabel.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
    return {
      key: 'today',
      label: 'Today',
      timeLabel: timeMatch ? timeMatch[1].toUpperCase() : rawLabel || 'Today',
    };
  }
  if (lower.startsWith('yesterday')) {
    const timeMatch = rawLabel.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
    return {
      key: 'yesterday',
      label: 'Yesterday',
      timeLabel: timeMatch ? timeMatch[1].toUpperCase() : 'Yesterday',
    };
  }

  const parsedLabel = Date.parse(rawLabel.replace(/,\s*\d{1,2}:\d{2}\s*(?:am|pm)$/i, '').trim());
  if (!Number.isNaN(parsedLabel)) {
    const d = new Date(parsedLabel);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const label = `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
    const timeMatch = rawLabel.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
    return {
      key,
      label,
      timeLabel: timeMatch ? timeMatch[1].toUpperCase() : rawLabel,
    };
  }

  return {
    key: `label:${rawLabel}`,
    label: rawLabel,
    timeLabel: rawLabel,
  };
}

export function groupLibraryFilesByDate(
  files: LibraryFile[],
  nowMs: number = Date.now()
): Array<{
  key: string;
  label: string;
  items: Array<{ file: LibraryFile; timeLabel: string }>;
}> {
  const groups: Array<{
    key: string;
    label: string;
    items: Array<{ file: LibraryFile; timeLabel: string }>;
  }> = [];
  const indexByKey = new Map<string, number>();

  for (const file of files) {
    const meta = getLibraryFileGroupMetadata(file, nowMs);
    const existingIdx = indexByKey.get(meta.key);
    if (existingIdx !== undefined) {
      groups[existingIdx].items.push({ file, timeLabel: meta.timeLabel });
    } else {
      indexByKey.set(meta.key, groups.length);
      groups.push({
        key: meta.key,
        label: meta.label,
        items: [{ file, timeLabel: meta.timeLabel }],
      });
    }
  }
  return groups;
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

export function filterWorkspaceSkills(
  skills: WorkspaceSkill[],
  query: string,
  category: WorkspaceSkillCategory = 'All',
  onlyAdded = false
): WorkspaceSkill[] {
  const normalizedQuery = query.trim().toLowerCase();
  return skills.filter((skill) => {
    if (onlyAdded && !skill.added) return false;
    if (category !== 'All' && skill.category !== category) return false;
    if (!normalizedQuery) return true;
    return (
      skill.name.toLowerCase().includes(normalizedQuery) ||
      skill.description.toLowerCase().includes(normalizedQuery) ||
      skill.category.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function toggleSkillAddedInList(
  skills: WorkspaceSkill[],
  skillId: string
): WorkspaceSkill[] {
  return skills.map((skill) =>
    skill.id === skillId ? { ...skill, added: !skill.added } : skill
  );
}

export function createWorkspaceSkill(input: {
  name: string;
  description: string;
  category: Exclude<WorkspaceSkillCategory, 'All'>;
  promptTemplate: string;
  recommendedMode?: AgentMode;
  canvasPreferred?: boolean;
}): WorkspaceSkill {
  const name = input.name.trim();
  const description = input.description.trim();
  const promptTemplate = input.promptTemplate.trim();
  if (!name || !promptTemplate) {
    throw new Error('Skill name and instruction prompt are required.');
  }
  const iconMap: Record<Exclude<WorkspaceSkillCategory, 'All'>, WorkspaceSkill['iconKey']> = {
    Research: 'research',
    Data: 'spreadsheet',
    Documents: 'document',
    Engineering: 'code',
    Communication: 'mail',
  };
  return {
    id: `skill-custom-${Date.now()}`,
    name,
    description: description || `Reusable ${input.category.toLowerCase()} workflow skill`,
    category: input.category,
    iconKey: iconMap[input.category],
    promptTemplate,
    recommendedMode: input.recommendedMode ?? 'agent',
    canvasPreferred: input.canvasPreferred ?? false,
    added: true,
    verified: false,
    isCustom: true,
  };
}

export function composePromptWithActiveSkill(
  prompt: string,
  skill?: WorkspaceSkill | null
): string {
  const cleanPrompt = prompt.trim();
  if (!skill) return cleanPrompt;
  if (!cleanPrompt) return skill.promptTemplate;
  return `[Skill: ${skill.name} — ${skill.promptTemplate}]\n\n${cleanPrompt}`;
}

export function toggleScheduleInList(
  schedules: ScheduleItem[],
  id: string
): ScheduleItem[] {
  return schedules.map((item) =>
    item.id === id ? { ...item, enabled: !item.enabled } : item
  );
}

export function isDuplicateScheduleTitle(
  schedules: ScheduleItem[],
  title: string,
  excludeId?: string
): boolean {
  const normalized = title.trim().toLowerCase();
  if (!normalized) return false;
  return schedules.some(
    (item) => item.id !== excludeId && item.title.trim().toLowerCase() === normalized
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

export function updateScheduleItem(
  schedules: ScheduleItem[],
  id: string,
  updates: {
    title: string;
    cadence: string;
    iconType: ScheduleItem['iconType'];
    prompt?: string;
  },
  now: Date = new Date()
): ScheduleItem[] {
  const trimmedTitle = updates.title.trim();
  const trimmedCadence = updates.cadence.trim();
  if (!trimmedTitle || !trimmedCadence) {
    throw new Error('Schedule title and cadence are required.');
  }
  const nextDate = computeNextRunAt(trimmedCadence, now);
  const nextRunAt = nextDate ? nextDate.toISOString() : undefined;
  return schedules.map((item) =>
    item.id === id
      ? {
          ...item,
          title: trimmedTitle,
          cadence: trimmedCadence,
          iconType: updates.iconType,
          prompt: updates.prompt?.trim() || undefined,
          nextRunAt,
          nextRun: formatNextRunLabel(nextRunAt, trimmedCadence, now),
        }
      : item
  );
}

export function toggleAutomationInList(
  automations: AutomationRule[],
  id: string
): AutomationRule[] {
  return automations.map((rule) =>
    rule.id === id ? { ...rule, enabled: !rule.enabled } : rule
  );
}

export function isDuplicateAutomationPair(
  automations: AutomationRule[],
  trigger: string,
  action: string,
  excludeId?: string
): boolean {
  const t = trigger.trim().toLowerCase();
  const a = action.trim().toLowerCase();
  if (!t || !a) return false;
  return automations.some(
    (rule) =>
      rule.id !== excludeId &&
      rule.trigger.trim().toLowerCase() === t &&
      rule.action.trim().toLowerCase() === a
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

export function updateAutomationRule(
  automations: AutomationRule[],
  id: string,
  updates: { trigger: string; action: string }
): AutomationRule[] {
  const trimmedTrigger = updates.trigger.trim();
  const trimmedAction = updates.action.trim();
  if (!trimmedTrigger || !trimmedAction) {
    throw new Error('Trigger and action are required.');
  }
  return automations.map((rule) =>
    rule.id === id
      ? { ...rule, trigger: trimmedTrigger, action: trimmedAction }
      : rule
  );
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
  const shortTitle = processWorkspaceTitle(cleanPrompt, { maxLength: 42 });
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
    if (tab.customTitle) {
      return { ...tab, view, title: tab.customTitle };
    }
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

export function renameWorkspaceTab(
  tabs: WorkspaceTab[],
  tabId: string,
  nextTitle: string
): WorkspaceTab[] {
  const clean = nextTitle.trim().slice(0, 40);
  if (!clean) return tabs;
  return tabs.map((tab) =>
    tab.id === tabId ? { ...tab, title: clean, customTitle: clean } : tab
  );
}

export function resolveInitialLaunchTabs(
  tabs: WorkspaceTab[],
  sessionsByTabId: Record<string, TabSessionState>,
  defaultView: OrbitView
): WorkspaceTab[] {
  if (tabs.length !== 1) return tabs;
  const onlyTab = tabs[0];
  const session = sessionsByTabId[onlyTab.id];
  const isUntouchedIdleSession =
    !session ||
    (session.messages.length === 0 &&
      !session.promptValue.trim() &&
      session.attachedFiles.length === 0 &&
      !session.sessionDirty &&
      !session.activeRecentTaskId);

  if (!isUntouchedIdleSession) return tabs;
  return [
    {
      ...onlyTab,
      view: defaultView,
      title: onlyTab.customTitle || 'Orbit',
    },
  ];
}

export function resolveTabForRecentTask(params: {
  tabs: WorkspaceTab[];
  activeTabId: string;
  sessionsByTabId: Record<string, TabSessionState>;
  taskId: string;
}):
  | { action: 'focus'; tabId: string }
  | { action: 'reuse-active'; tabId: string }
  | { action: 'open-new' } {
  const { tabs, activeTabId, sessionsByTabId, taskId } = params;
  const existingTab = tabs.find(
    (tab) => sessionsByTabId[tab.id]?.activeRecentTaskId === taskId
  );
  if (existingTab) {
    return { action: 'focus', tabId: existingTab.id };
  }

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const activeSession = sessionsByTabId[activeTabId];
  const canReuseActive =
    activeTab?.view === 'tasks' &&
    (!activeSession ||
      (activeSession.messages.length === 0 &&
        !activeSession.promptValue.trim() &&
        activeSession.attachedFiles.length === 0 &&
        !activeSession.sessionDirty &&
        !activeSession.activeRecentTaskId));

  if (canReuseActive && activeTab) {
    return { action: 'reuse-active', tabId: activeTab.id };
  }
  return { action: 'open-new' };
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
    activeSkillId: null,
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
  if (typeof file.size === 'number' && file.size <= 0) {
    return 'Empty (0-byte) files cannot be uploaded to workspace Library';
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

export function renameLibraryFile(
  files: LibraryFile[],
  fileId: string,
  newName: string
):
  | { ok: true; files: LibraryFile[]; renamedFile: LibraryFile }
  | { ok: false; error: string } {
  const cleanName = newName.replace(/[\\/:*?"<>|]/g, '-').trim();
  if (!cleanName) {
    return { ok: false, error: 'File name cannot be empty.' };
  }
  const target = files.find((f) => f.id === fileId);
  if (!target) {
    return { ok: false, error: 'File not found.' };
  }
  const duplicate = files.some(
    (f) => f.id !== fileId && f.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: `A file named "${cleanName}" already exists in Library.` };
  }
  const extension = inferLibraryFileExtension(cleanName);
  const typeLabel = formatFileTypeLabel(extension);
  const renamedFile: LibraryFile = {
    ...target,
    name: cleanName,
    extension,
    typeLabel,
  };
  return {
    ok: true,
    files: files.map((f) => (f.id === fileId ? renamedFile : f)),
    renamedFile,
  };
}

export const CURATED_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Amsterdam',
  'Africa/Lagos',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  '(UTC-08:00) Pacific Time',
  '(UTC-05:00) Eastern Time',
  '(UTC+00:00) London / UTC',
  '(UTC+01:00) West Africa / Berlin',
] as const;

export function isValidWorkspaceTimezone(timezone: string): boolean {
  const clean = timezone.trim();
  if (!clean || clean.length > 80) return false;
  // Support display labels like "(UTC-08:00) Pacific Time"
  if (/^\((?:UTC|GMT)(?:[+-](?:0\d|1\d|2[0-3]):[0-5]\d)?\)\s+[A-Za-z][A-Za-z0-9\s/_-]{2,}$/.test(clean)) {
    return true;
  }
  // Standard IANA timezone validation via Intl
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

export function validateProfileSettings(
  profile: ProfileSettings
): { valid: true } | { valid: false; error: string } {
  if (!profile.fullName.trim()) {
    return { valid: false, error: 'Full name is required.' };
  }
  const email = profile.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!profile.role.trim()) {
    return { valid: false, error: 'Role is required.' };
  }
  if (!isValidWorkspaceTimezone(profile.timezone)) {
    return {
      valid: false,
      error:
        'Please enter a valid timezone (e.g. America/Los_Angeles, Europe/London, UTC, or (UTC-08:00) Pacific Time).',
    };
  }
  return { valid: true };
}


