import type {
  AutomationRule,
  IntegrationItem,
  LibraryFile,
  NotificationSettings,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
  RecentTask,
  ScheduleItem,
  TabSessionState,
  WorkspaceNotification,
  WorkspaceSkill,
  WorkspaceTab,
} from '../types/orbit';

export const WORKSPACE_STORAGE_KEY = 'orbit-workspace-v1';
const MAX_PERSISTED_BASE64_CHARS = 120_000;

export interface PersistedWorkspaceSnapshot {
  version: 1;
  tabs?: WorkspaceTab[];
  activeTabId?: string;
  sessionsByTabId?: Record<string, TabSessionState>;
  recentTasks?: RecentTask[];
  schedules?: ScheduleItem[];
  automations?: AutomationRule[];
  libraryFiles?: LibraryFile[];
  integrationOverrides?: Array<{
    id: string;
    connected: boolean;
    lastSynced?: string;
  }>;
  notifications?: WorkspaceNotification[];
  privacySettings?: PrivacySettings;
  profileSettings?: ProfileSettings;
  preferenceSettings?: PreferenceSettings;
  notificationSettings?: NotificationSettings;
  requestedIntegrations?: string[];
  skills?: WorkspaceSkill[];
  hasCompletedOnboarding?: boolean;
}

export function sanitizeSessionsForStorage(
  sessionsByTabId: Record<string, TabSessionState>,
  includeTaskHistory: boolean
): Record<string, TabSessionState> {
  const result: Record<string, TabSessionState> = {};
  for (const [tabId, session] of Object.entries(sessionsByTabId)) {
    if (!session) continue;
    if (!includeTaskHistory) {
      result[tabId] = {
        ...session,
        promptValue: session.promptValue,
        attachedFiles: session.attachedFiles,
        messages: [],
        artifactsById: {},
        activeArtifact: null,
        activeRecentTaskId: null,
        sessionDirty: false,
      };
      continue;
    }

    result[tabId] = {
      ...session,
      messages: session.messages.slice(-40).map((m) => ({
        ...m,
        isStreaming: false,
      })),
    };
  }
  return result;
}

export function sanitizeLibraryFilesForStorage(files: LibraryFile[]): LibraryFile[] {
  return files.slice(0, 40).map((f) => {
    if (f.base64Data && f.base64Data.length > MAX_PERSISTED_BASE64_CHARS) {
      const { base64Data: _omit, ...rest } = f;
      return rest;
    }
    return f;
  });
}

export function buildPersistedWorkspaceSnapshot(params: {
  tabs: WorkspaceTab[];
  activeTabId: string;
  sessionsByTabId: Record<string, TabSessionState>;
  recentTasks: RecentTask[];
  schedules: ScheduleItem[];
  automations: AutomationRule[];
  libraryFiles: LibraryFile[];
  integrations: IntegrationItem[];
  notifications: WorkspaceNotification[];
  privacySettings: PrivacySettings;
  profileSettings: ProfileSettings;
  preferenceSettings: PreferenceSettings;
  notificationSettings: NotificationSettings;
  requestedIntegrations?: string[];
  skills?: WorkspaceSkill[];
  hasCompletedOnboarding?: boolean;
}): PersistedWorkspaceSnapshot {
  const includeHistory = params.privacySettings.useTaskHistory;
  return {
    version: 1,
    tabs: params.tabs,
    activeTabId: params.activeTabId,
    sessionsByTabId: sanitizeSessionsForStorage(
      params.sessionsByTabId,
      includeHistory
    ),
    recentTasks: includeHistory
      ? params.recentTasks.slice(0, 30)
      : params.recentTasks.filter((t) => t.id.startsWith('task-q2') || t.id.startsWith('task-comp') || t.id.startsWith('task-design')),
    schedules: params.schedules,
    automations: params.automations,
    libraryFiles: sanitizeLibraryFilesForStorage(params.libraryFiles),
    integrationOverrides: params.integrations
      .filter((i) => i.kind === 'toggle')
      .map((i) => ({
        id: i.id,
        connected: i.connected,
        lastSynced: i.lastSynced,
      })),
    notifications: params.notifications.slice(0, 25),
    privacySettings: params.privacySettings,
    profileSettings: params.profileSettings,
    preferenceSettings: params.preferenceSettings,
    notificationSettings: params.notificationSettings,
    requestedIntegrations: params.requestedIntegrations,
    skills: params.skills,
    hasCompletedOnboarding: params.hasCompletedOnboarding,
  };
}

export function saveWorkspaceToStorage(
  snapshot: PersistedWorkspaceSnapshot,
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    try {
      if (!storage) return false;
      const compact: PersistedWorkspaceSnapshot = {
        ...snapshot,
        libraryFiles: (snapshot.libraryFiles ?? []).map((f) => ({
          ...f,
          base64Data: undefined,
          content: typeof f.content === 'string' ? f.content.slice(0, 8_000) : undefined,
        })),
      };
      storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
}

export function loadWorkspaceFromStorage(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): PersistedWorkspaceSnapshot | null {
  try {
    const raw = storage?.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceSnapshot>;
    if (!parsed || parsed.version !== 1 || typeof parsed !== 'object') {
      return null;
    }
    return parsed as PersistedWorkspaceSnapshot;
  } catch {
    return null;
  }
}

export function clearWorkspaceStorage(
  storage: Pick<Storage, 'removeItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): void {
  try {
    storage?.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore restricted storage environments
  }
}
