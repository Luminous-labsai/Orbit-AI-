/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, X } from 'lucide-react';
import {
  INITIAL_ACTIVE_TASK,
  INITIAL_AUTOMATIONS,
  INITIAL_INTEGRATIONS,
  INITIAL_LIBRARY_FILES,
  INITIAL_NOTIFICATIONS,
  INITIAL_NOTIFICATION_SETTINGS,
  INITIAL_PREFERENCE_SETTINGS,
  INITIAL_PRIVACY_SETTINGS,
  INITIAL_PROFILE_SETTINGS,
  INITIAL_RECENT_TASKS,
  INITIAL_SCHEDULES,
  INITIAL_SKILLS,
  INITIAL_TABS,
} from './data/orbitSeed';
import {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  AutomationEventType,
  AutomationRule,
  AutomationRunLogEntry,
  ChatMessage,
  ImageAspectRatio,
  IntegrationItem,
  LibraryFile,
  MailOrbitSettings,
  NotificationSettings,
  OrbitView,
  PersonalizationSettings,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
  ReasoningStep,
  RecentTask,
  SharedTaskLink,
  ScheduleItem,
  SettingsTab,
  SwarmSubAgent,
  TabSessionState,
  ToastItem,
  ToastVariant,
  TokenUsageSummary,
  ToolCallItem,
  WorkspaceLayoutMode,
  WorkspaceNotification,
  WorkspaceSkill,
  WorkspaceSkillCategory,
  WorkspaceTab,
  WorkspaceTokenState,
} from './types/orbit';
import {
  advanceTaskStep,
  applyThemePreference,
  composePromptWithActiveSkill,
  createAutomationRule,
  createEmptyTabSession,
  createScheduleItem,
  createWorkspaceSkill,
  finalizeInterruptedSessionMessages,
  findTabIdsWithActiveTask,
  getViewLabel,
  openOrAddWorkspaceTab,
  persistTheme,
  pruneExpiredWorkspaceData,
  readStoredTheme,
  renameLibraryFile,
  resolveInitialLaunchTabs,
  resolveToastVariant,
  toggleAutomationInList,
  toggleIntegrationInList,
  toggleScheduleInList,
  toggleSkillAddedInList,
  updateAutomationRule,
  updateScheduleItem,
  validateWorkspaceUploadFiles,
} from './utils/orbitState';
import {
  isMeetingEndedPrompt,
  matchAutomationsForEvent,
  normalizeScheduleItem,
  reconcileSchedules,
} from './utils/schedulerEngine';
import {
  shouldShowLibrarySkeleton,
  shouldShowTasksSkeleton,
} from './utils/loadingState';
import {
  planAgentTurn,
  reviseArtifactContent,
  shouldCreateCanvasArtifact,
  wantsImmediateCanvasSwitch,
} from './utils/agentEngine';
import {
  compressContext,
  loadEngineSettings,
  shouldActivateAgentPlanning,
} from './utils/orbitEngine';
import {
  applyTokenDeduction,
  computeTurnTokenUsage,
  createInitialTokenState,
  formatTokenCount,
  refillTokenBalance,
  resetTokenAllowance,
  sanitizeTokenStateForStorage,
} from './utils/tokenSystem';
import { selectSwarmRoster } from './utils/swarmRoster';
import { deriveIntroNarration } from './utils/manusTimeline';
import { DEFAULT_MAIL_ORBIT_SETTINGS, DEFAULT_PERSONALIZATION_SETTINGS } from './utils/manusFeatures';
import {
  buildActiveArtifactContext,
  buildConversationHistoryPayload,
  buildRecentTaskHistoryContext,
  buildUniqueCanvasLibraryFilename,
  buildUniqueUploadedFilename,
  buildUpdatedLiveArtifact,
  createArtifactFromMessage,
  deriveWorkspaceTabTitle,
  ensureUniqueChatTitle,
  formatShortWorkspaceDate,
  isTruncatedPromptPattern,
  processWorkspaceTitle,
  readBrowserFileAsLibraryFile,
  recordArtifactVersionSnapshot,
  resolveAttachedDocuments,
  restoreSessionFromRecentTask,
  sanitizeAutomationSummaryExcerpt,
  upsertRecentTaskFromSession,
} from './utils/workspaceMemory';
import {
  ComposioStatusResponse,
  ComposioToolSummary,
  ORBIT_INTEGRATION_TOOLKIT_MAP,
} from './utils/composio';
import {
  buildPersistedWorkspaceSnapshot,
  clearWorkspaceStorage,
  loadWorkspaceFromStorage,
  sanitizeSessionsForStorage,
  saveWorkspaceToStorage,
} from './utils/localPersistence';
import {
  AppSurface,
  resolveInitialAppSurface,
} from './utils/onboardingState';
import {
  clearLibraryFilePayloads,
  deleteLibraryFilePayload,
  hydrateArtifactWithImagePayload,
  hydrateLibraryFilesWithPayloads,
  loadArtifactImagePayloads,
  loadLibraryFilePayloads,
  saveArtifactImagePayloads,
  saveLibraryFilePayloads,
} from './utils/fileBlobStore';
import {
  compositeDesignImageToDataUrl,
  svgToPngDataUrl,
} from './utils/canvasDesign';
import type { ImageEditSubmitPayload } from './components/DesignCanvasView';
import {
  createWorkspaceBackup,
  downloadJsonFile,
  WorkspaceBackupData,
} from './utils/workspaceBackup';
import { getBrowserSupabaseClient } from './utils/supabaseClient';
import type { SupabaseStatusSummary } from './server/supabaseStore';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { LandingPage } from './components/LandingPage';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ViewSuspenseFallback } from './components/Skeletons';
import { TasksView } from './components/views/TasksView';

const AutomationsView = React.lazy(() =>
  import('./components/views/AutomationsView').then((m) => ({
    default: m.AutomationsView,
  }))
);
const LibraryView = React.lazy(() =>
  import('./components/views/LibraryView').then((m) => ({
    default: m.LibraryView,
  }))
);
const IntegrationsView = React.lazy(() =>
  import('./components/views/IntegrationsView').then((m) => ({
    default: m.IntegrationsView,
  }))
);
const SettingsView = React.lazy(() =>
  import('./components/views/SettingsView').then((m) => ({
    default: m.SettingsView,
  }))
);
import {
  AddAutomationModal,
  AllTasksModal,
  CommandPaletteModal,
  CreateScheduleModal,
  FeedbackModal,
  FilePreviewModal,
  HelpModal,
  IntegrationManageModal,
  type IntegrationsBackendStatus,
  RequestIntegrationModal,
  ResetWorkspaceModal,
  ReviewModal,
} from './components/Modals';

const ANON_WORKSPACE_STORAGE_KEY = 'orbit_anon_workspace_id';

function getOrCreateAnonWorkspaceId(): string {
  try {
    const existing = window.localStorage.getItem(ANON_WORKSPACE_STORAGE_KEY)?.trim() ?? '';
    if (/^[a-zA-Z0-9_-]{16,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof window.crypto?.randomUUID === 'function'
        ? `ws_${window.crypto.randomUUID().replace(/-/g, '')}`
        : `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    window.localStorage.setItem(ANON_WORKSPACE_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `ws_fallback_${Date.now().toString(36)}_orbit`;
  }
}

export default function App() {
  const [anonWorkspaceId] = useState<string>(() => getOrCreateAnonWorkspaceId());
  const [initialSnapshot] = useState(() => loadWorkspaceFromStorage());
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(
    () => initialSnapshot?.hasCompletedOnboarding === true
  );
  const hasCompletedOnboardingRef = useRef(hasCompletedOnboarding);
  hasCompletedOnboardingRef.current = hasCompletedOnboarding;
  const [appSurface, setAppSurface] = useState<AppSurface>(() =>
    resolveInitialAppSurface({
      snapshot: initialSnapshot,
      search: typeof window !== 'undefined' ? window.location.search : '',
    })
  );

  const [tabs, setTabs] = useState<WorkspaceTab[]>(() => {
    const rawTabs =
      initialSnapshot?.tabs && initialSnapshot.tabs.length > 0
        ? initialSnapshot.tabs
        : INITIAL_TABS;
    const savedSessions = initialSnapshot?.sessionsByTabId ?? {};
    const defaultView =
      initialSnapshot?.preferenceSettings?.defaultView ??
      INITIAL_PREFERENCE_SETTINGS.defaultView;
    const resolved = resolveInitialLaunchTabs(rawTabs, savedSessions, defaultView).map((t) => {
      if (t.customTitle || t.view !== 'tasks') return t;
      const sess = savedSessions[t.id];
      const fallbackPrompt =
        sess?.messages?.find((m) => m.role === 'user')?.content || sess?.promptValue;
      if (isTruncatedPromptPattern(t.title)) {
        return {
          ...t,
          title: deriveWorkspaceTabTitle(t.title, fallbackPrompt),
        };
      }
      return t;
    });
    const preferred =
      (initialSnapshot?.activeTabId &&
        resolved.find((t) => t.id === initialSnapshot.activeTabId)) ||
      resolved[0] ||
      INITIAL_TABS[0];
    return [preferred];
  });
  const [activeTabId, setActiveTabId] = useState<string>(() => {
    const baseTabs =
      initialSnapshot?.tabs && initialSnapshot.tabs.length > 0
        ? initialSnapshot.tabs
        : INITIAL_TABS;
    if (
      initialSnapshot?.activeTabId &&
      baseTabs.some((t) => t.id === initialSnapshot.activeTabId)
    ) {
      return initialSnapshot.activeTabId;
    }
    return baseTabs[0].id;
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [tokenState, setTokenState] = useState<WorkspaceTokenState>(
    () => sanitizeTokenStateForStorage(initialSnapshot?.tokenState) ?? createInitialTokenState()
  );
  const tokenStateRef = useRef(tokenState);
  tokenStateRef.current = tokenState;

  // Per-tab isolated sessions (Multi-turn Chat, Artifacts, Prompts & Inspector state)
  const [sessionsByTabId, setSessionsByTabId] = useState<
    Record<string, TabSessionState>
  >(() => {
    const baseTabs =
      initialSnapshot?.tabs && initialSnapshot.tabs.length > 0
        ? initialSnapshot.tabs
        : INITIAL_TABS;
    const saved = initialSnapshot?.sessionsByTabId;
    if (saved && Object.keys(saved).length > 0) {
      const normalized: Record<string, TabSessionState> = { ...saved };
      for (const tab of baseTabs) {
        if (!normalized[tab.id]) {
          normalized[tab.id] = createEmptyTabSession();
        }
      }
      return normalized;
    }
    return { [baseTabs[0].id]: createEmptyTabSession() };
  });
  const [runningByTab, setRunningByTab] = useState<Record<string, boolean>>({});
  const runningByTabRef = useRef(runningByTab);
  runningByTabRef.current = runningByTab;
  const [pausedByTab, setPausedByTab] = useState<Record<string, boolean>>({});
  const [revisingByTab, setRevisingByTab] = useState<Record<string, boolean>>({});

  const sessionsRef = useRef(sessionsByTabId);
  sessionsRef.current = sessionsByTabId;
  const streamTimersByTabRef = useRef<Record<string, number | null>>({});
  const stepTimersByTabRef = useRef<Record<string, number[]>>({});
  const pausedByTabRef = useRef<Record<string, boolean>>({});
  const abortByTabRef = useRef<Record<string, AbortController | null>>({});

  // Automations state
  const [schedules, setSchedules] = useState<ScheduleItem[]>(() =>
    (initialSnapshot?.schedules && initialSnapshot.schedules.length > 0
      ? initialSnapshot.schedules
      : INITIAL_SCHEDULES
    ).map((s) => normalizeScheduleItem(s))
  );
  const [automations, setAutomations] = useState<AutomationRule[]>(() =>
    initialSnapshot?.automations && initialSnapshot.automations.length > 0
      ? initialSnapshot.automations
      : INITIAL_AUTOMATIONS
  );
  const [schedulerRunHistory, setSchedulerRunHistory] = useState<
    AutomationRunLogEntry[]
  >([]);
  const [scheduleDraftTitle, setScheduleDraftTitle] = useState('');
  const [scheduleDraftPrompt, setScheduleDraftPrompt] = useState('');

  // Library state
  const [libraryFiles, setLibraryFiles] = useState<LibraryFile[]>(() =>
    initialSnapshot?.libraryFiles && initialSnapshot.libraryFiles.length > 0
      ? initialSnapshot.libraryFiles
      : INITIAL_LIBRARY_FILES
  );
  const libraryFilesRef = useRef<LibraryFile[]>(libraryFiles);
  const schedulesRef = useRef<ScheduleItem[]>(schedules);
  const automationsRef = useRef<AutomationRule[]>(automations);
  const seenServerRunIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedSchedulerPollRef = useRef(false);
  const pendingUploadsRef = useRef<Promise<void>[]>([]);

  const currentSession =
    sessionsByTabId[activeTabId] ?? createEmptyTabSession();
  const promptValue = currentSession.promptValue;
  const agentMode = currentSession.agentMode;
  const attachedFiles = currentSession.attachedFiles;
  const activeRecentTaskId = currentSession.activeRecentTaskId;
  const activeTask = currentSession.activeTask;
  const messages = currentSession.messages;
  const artifactsById = currentSession.artifactsById;
  const activeArtifact = currentSession.activeArtifact;
  const workspaceLayout: WorkspaceLayoutMode =
    currentSession.workspaceLayout ?? (currentSession.canvasMode ? 'split' : 'chat');
  const canvasMode = workspaceLayout !== 'chat';
  const isRunning = Boolean(runningByTab[activeTabId]);
  const isPaused = Boolean(pausedByTab[activeTabId]);
  const isRevisingArtifact = Boolean(revisingByTab[activeTabId]);

  const updateTabSession = (
    tabId: string,
    updater: (prev: TabSessionState) => TabSessionState
  ) => {
    const prevBase = sessionsRef.current[tabId] ?? createEmptyTabSession();
    const nextSession = updater(prevBase);
    sessionsRef.current = {
      ...sessionsRef.current,
      [tabId]: nextSession,
    };
    setSessionsByTabId((prev) => ({
      ...prev,
      [tabId]: updater(prev[tabId] ?? createEmptyTabSession()),
    }));
  };

  const [previewFile, setPreviewFile] = useState<LibraryFile | null>(null);
  const [isWorkspaceInitializing, setIsWorkspaceInitializing] = useState(true);
  const [isLibraryRefreshing, setIsLibraryRefreshing] = useState(false);

  // Integrations state (OAuth integrations always stay disconnected until verified by server)
  const [integrations, setIntegrations] = useState<IntegrationItem[]>(() => {
    const overrides = new Map(
      (initialSnapshot?.integrationOverrides ?? []).map((item) => [item.id, item])
    );
    return INITIAL_INTEGRATIONS.map((item) => {
      if (item.kind === 'toggle' && overrides.has(item.id)) {
        const saved = overrides.get(item.id)!;
        return {
          ...item,
          connected: Boolean(saved.connected),
          lastSynced: saved.lastSynced,
          permissionText: saved.connected ? 'Status: Enabled' : 'Status: Disabled',
        };
      }
      return item;
    });
  });
  const [managedIntegration, setManagedIntegration] = useState<IntegrationItem | null>(null);
  const [requestedIntegrations, setRequestedIntegrations] = useState<string[]>(
    () => initialSnapshot?.requestedIntegrations ?? []
  );
  const requestedIntegrationsRef = useRef<string[]>(requestedIntegrations);
  requestedIntegrationsRef.current = requestedIntegrations;
  const [skills, setSkills] = useState<WorkspaceSkill[]>(() =>
    initialSnapshot?.skills && initialSnapshot.skills.length > 0
      ? initialSnapshot.skills
      : INITIAL_SKILLS
  );
  const skillsRef = useRef<WorkspaceSkill[]>(skills);
  skillsRef.current = skills;
  const [integrationsTab, setIntegrationsTab] = useState<'plugins' | 'skills'>('plugins');
  const [openCreateSkillSignal, setOpenCreateSkillSignal] = useState(0);
  const [composioStatus, setComposioStatus] = useState<ComposioStatusResponse | null>(null);
  const [composioTools, setComposioTools] = useState<ComposioToolSummary[]>([]);
  const [integrationsStatus, setIntegrationsStatus] =
    useState<IntegrationsBackendStatus | null>(null);

  // Supabase Auth & Cloud Persistence state (token kept strictly in React memory)
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseStatusSummary | null>(null);
  const [supabaseUser, setSupabaseUser] = useState<{
    id: string;
    email: string | null;
  } | null>(null);
  const [supabaseToken, setSupabaseToken] = useState<string | null>(null);
  const supabaseTokenRef = useRef<string | null>(null);
  supabaseTokenRef.current = supabaseToken;
  const [supabaseSyncing, setSupabaseSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const hasLoadedCloudWorkspaceRef = useRef(false);
  const cloudJustLoadedRef = useRef(false);
  const lastCloudSyncHashRef = useRef<string | null>(null);
  const lastScheduleSyncHashRef = useRef<string | null>(null);
  const supabaseInitPromiseRef = useRef<Promise<void> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const localSaveTimerRef = useRef<number | null>(null);

  // Settings state
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('profile');
  const [privacySettings, setPrivacySettings] = useState<PrivacySettings>(() => ({
    ...INITIAL_PRIVACY_SETTINGS,
    ...(initialSnapshot?.privacySettings ?? {}),
  }));
  const [profileSettings, setProfileSettings] = useState<ProfileSettings>(() => ({
    ...INITIAL_PROFILE_SETTINGS,
    ...(initialSnapshot?.profileSettings ?? {}),
  }));
  const [preferenceSettings, setPreferenceSettings] = useState<PreferenceSettings>(() => ({
    ...INITIAL_PREFERENCE_SETTINGS,
    theme: readStoredTheme(),
    ...(initialSnapshot?.preferenceSettings ?? {}),
  }));
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => ({
    ...INITIAL_NOTIFICATION_SETTINGS,
    ...(initialSnapshot?.notificationSettings ?? {}),
  }));
  const [personalizationSettings, setPersonalizationSettings] = useState<PersonalizationSettings>(() => ({
    ...DEFAULT_PERSONALIZATION_SETTINGS,
    ...(initialSnapshot?.personalizationSettings ?? {}),
  }));
  const [mailOrbitSettings, setMailOrbitSettings] = useState<MailOrbitSettings>(() => ({
    ...DEFAULT_MAIL_ORBIT_SETTINGS,
    ...(initialSnapshot?.mailOrbitSettings ?? {}),
  }));
  const [sharedTaskLinks, setSharedTaskLinks] = useState<SharedTaskLink[]>(() =>
    initialSnapshot?.sharedTaskLinks && initialSnapshot.sharedTaskLinks.length > 0
      ? initialSnapshot.sharedTaskLinks
      : []
  );

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const integrationsRef = useRef(integrations);
  integrationsRef.current = integrations;
  const schedulerRunHistoryRef = useRef(schedulerRunHistory);
  schedulerRunHistoryRef.current = schedulerRunHistory;
  const supabaseStatusRef = useRef(supabaseStatus);
  supabaseStatusRef.current = supabaseStatus;
  const privacySettingsRef = useRef<PrivacySettings>(privacySettings);
  privacySettingsRef.current = privacySettings;
  const profileSettingsRef = useRef<ProfileSettings>(profileSettings);
  profileSettingsRef.current = profileSettings;
  const preferenceSettingsRef = useRef<PreferenceSettings>(preferenceSettings);
  preferenceSettingsRef.current = preferenceSettings;
  const notificationSettingsRef = useRef<NotificationSettings>(notificationSettings);
  notificationSettingsRef.current = notificationSettings;

  // Notifications & Toasts (enforcing initial dataRetention immediately)
  const initialRetention =
    initialSnapshot?.privacySettings?.dataRetention ?? INITIAL_PRIVACY_SETTINGS.dataRetention;
  const initialRetainedData = pruneExpiredWorkspaceData({
    recentTasks:
      initialSnapshot?.recentTasks && initialSnapshot.recentTasks.length > 0
        ? initialSnapshot.recentTasks
        : INITIAL_RECENT_TASKS,
    notifications:
      initialSnapshot?.notifications && initialSnapshot.notifications.length > 0
        ? initialSnapshot.notifications
        : INITIAL_NOTIFICATIONS,
    retention: initialRetention,
  });

  const [notifications, setNotifications] = useState<WorkspaceNotification[]>(
    () => initialRetainedData.notifications
  );
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Record<string, number>>({});

  // Modals state
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewApprovalMsgId, setReviewApprovalMsgId] = useState<string | null>(null);
  const [showCreateScheduleModal, setShowCreateScheduleModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleItem | null>(null);
  const [showAddAutomationModal, setShowAddAutomationModal] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<AutomationRule | null>(null);
  const [showRequestIntegrationModal, setShowRequestIntegrationModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showAllTasksModal, setShowAllTasksModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showResetWorkspaceModal, setShowResetWorkspaceModal] = useState(false);

  const [recentTasks, setRecentTasks] = useState<RecentTask[]>(() =>
    initialRetainedData.recentTasks.map((t) =>
      isTruncatedPromptPattern(t.title)
        ? {
            ...t,
            title: processWorkspaceTitle(t.title, {
              fallbackPrompt: t.prompt,
              maxLength: 42,
            }),
          }
        : t
    )
  );
  const recentTasksRef = useRef(recentTasks);
  recentTasksRef.current = recentTasks;

  const archivedTasks = recentTasks.filter((t) => t.archived);
  const handleRestoreArchivedTask = (taskId: string) => {
    setRecentTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, archived: false } : t))
    );
    pushToast('Task restored', 'Moved back to recent tasks');
  };
  const handleDeleteArchivedTask = (taskId: string) => {
    setRecentTasks((prev) => prev.filter((t) => t.id !== taskId));
    pushToast('Task deleted', 'Permanently removed from workspace');
  };
  const handleRevokeSharedLink = (linkId: string) => {
    setSharedTaskLinks((prev) => prev.filter((l) => l.id !== linkId));
    pushToast('Link revoked', 'Shared task link has been disabled');
  };

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const activeView: OrbitView = activeTab.view;

  const dismissToast = (id: string) => {
    const timer = toastTimersRef.current[id];
    if (timer !== undefined) {
      window.clearTimeout(timer);
      delete toastTimersRef.current[id];
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  const pushToast = (
    title: string,
    description?: string,
    variant?: ToastVariant
  ) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const resolvedVariant = resolveToastVariant(title, description, variant);
    setToasts((prev) => [
      ...prev.slice(-2),
      { id, title, description, variant: resolvedVariant },
    ]);
    const timer = window.setTimeout(() => {
      delete toastTimersRef.current[id];
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
    toastTimersRef.current[id] = timer;
  };

  const pushNotification = (
    title: string,
    options?: {
      targetView?: OrbitView;
      targetTaskId?: string;
      settingKey?: keyof NotificationSettings;
    }
  ) => {
    if (options?.settingKey && !notificationSettingsRef.current[options.settingKey]) {
      return;
    }
    const nextItem: WorkspaceNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      time: 'Just now',
      timestampIso: new Date().toISOString(),
      unread: true,
      targetView: options?.targetView,
      targetTaskId: options?.targetTaskId,
    };
    setNotifications((prev) => [nextItem, ...prev].slice(0, 25));
  };

  const clearTabTimers = (tabId: string) => {
    const streamId = streamTimersByTabRef.current[tabId];
    if (streamId !== null && streamId !== undefined) {
      window.clearInterval(streamId);
      streamTimersByTabRef.current[tabId] = null;
    }
    const stepIds = stepTimersByTabRef.current[tabId] ?? [];
    stepIds.forEach((id) => window.clearTimeout(id));
    stepTimersByTabRef.current[tabId] = [];
  };

  useEffect(() => {
    libraryFilesRef.current = libraryFiles;
  }, [libraryFiles]);

  useEffect(() => {
    schedulesRef.current = schedules;
  }, [schedules]);

  useEffect(() => {
    automationsRef.current = automations;
  }, [automations]);

  const getCloudAuthHeaders = (
    tokenOverride?: string | null
  ): Record<string, string> => {
    const token = tokenOverride ?? supabaseTokenRef.current;
    return token
      ? { Authorization: `Bearer ${token}` }
      : { 'X-Orbit-Workspace-Id': anonWorkspaceId };
  };

  // Sync schedules, automations, and workspace file summaries to server background scheduler
  useEffect(() => {
    if (isWorkspaceInitializing) return;
    const normalizedPayload = {
      schedules: schedules.map(({ nextRun: _ignoredNextRun, ...rest }) => rest),
      automations,
      workspaceFiles: libraryFiles.slice(0, 30).map((f) => ({
        name: f.name,
        summary: f.summary,
        content: f.content?.slice(0, 3500),
      })),
    };
    const nextHash = JSON.stringify(normalizedPayload);
    if (nextHash === lastScheduleSyncHashRef.current) return;

    const timer = window.setTimeout(() => {
      lastScheduleSyncHashRef.current = nextHash;
      void fetch('/api/schedules/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getCloudAuthHeaders(),
        },
        body: JSON.stringify({
          schedules,
          automations,
          workspaceFiles: normalizedPayload.workspaceFiles,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: {
          ok?: boolean;
          runHistory?: AutomationRunLogEntry[];
        } | null) => {
          if (data?.ok && Array.isArray(data.runHistory)) {
            setSchedulerRunHistory(data.runHistory);
            if (!hasInitializedSchedulerPollRef.current) {
              data.runHistory.forEach((entry) =>
                seenServerRunIdsRef.current.add(entry.id)
              );
              hasInitializedSchedulerPollRef.current = true;
            }
          }
        })
        .catch(() => {
          lastScheduleSyncHashRef.current = null;
        });
    }, 220);

    return () => window.clearTimeout(timer);
  }, [schedules, automations, libraryFiles, supabaseToken, isWorkspaceInitializing]);

  // Poll server background scheduler so automatic runs update UI, notifications, and task history live
  useEffect(() => {
    const pollSchedulerState = async () => {
      try {
        const res = await fetch('/api/schedules/state', {
          headers: getCloudAuthHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          schedules?: ScheduleItem[];
          runHistory?: AutomationRunLogEntry[];
        } | null;
        if (!data?.ok) return;

        if (Array.isArray(data.schedules)) {
          const serverSchedules = data.schedules;
          setSchedules((prev) => {
            const merged = reconcileSchedules(prev, serverSchedules);
            const changed = merged.some((item, idx) => {
              const orig = prev[idx];
              return (
                !orig ||
                orig.lastRunAtIso !== item.lastRunAtIso ||
                orig.nextRun !== item.nextRun ||
                orig.nextRunAt !== item.nextRunAt ||
                orig.lastSummary !== item.lastSummary
              );
            });
            return changed ? merged : prev;
          });
        }

        if (Array.isArray(data.runHistory)) {
          setSchedulerRunHistory(data.runHistory);
          if (!hasInitializedSchedulerPollRef.current) {
            data.runHistory.forEach((entry) =>
              seenServerRunIdsRef.current.add(entry.id)
            );
            hasInitializedSchedulerPollRef.current = true;
            return;
          }

          const newBackgroundRuns = data.runHistory.filter(
            (entry) =>
              entry.kind === 'schedule' &&
              entry.eventType === 'scheduled' &&
              !seenServerRunIdsRef.current.has(entry.id)
          );

          for (const entry of newBackgroundRuns) {
            seenServerRunIdsRef.current.add(entry.id);
            const taskId = `task-sched-${entry.id}`;
            if (privacySettings.useTaskHistory) {
              const bgTask: RecentTask = {
                id: taskId,
                title: `Scheduled: ${entry.title}`,
                prompt: `Automatic background run (${entry.triggerOrCadence})`,
                updatedAt: entry.executedAtLabel || 'Just now',
                createdAtIso: entry.executedAt || new Date().toISOString(),
                status: 'Completed',
                outputSummary: entry.summary,
                outputHighlights: [entry.summary],
                outputSources: entry.sources ?? ['Workspace context'],
              };
              setRecentTasks((prev) => [bgTask, ...prev].slice(0, 40));
            }
            pushToast(`Background schedule ran: ${entry.title}`, entry.summary.slice(0, 90));
            pushNotification(`Scheduled job "${entry.title}" ran automatically`, {
              targetView: 'automations',
              settingKey: 'scheduleDigests',
            });
          }

          data.runHistory.forEach((entry) =>
            seenServerRunIdsRef.current.add(entry.id)
          );
        }
      } catch {
        // Non-blocking background poll
      }
    };

    const intervalId = window.setInterval(() => {
      void pollSchedulerState();
    }, 4_000);

    return () => window.clearInterval(intervalId);
  }, [privacySettings.useTaskHistory]);

  useEffect(() => {
    return () => {
      Object.keys(streamTimersByTabRef.current).forEach((tabId) => clearTabTimers(tabId));
      Object.values(abortByTabRef.current).forEach((ctrl) => ctrl?.abort());
    };
  }, []);

  useEffect(() => {
    if (isRunning || !currentSession.sessionDirty) return;
    const taskId = currentSession.activeRecentTaskId;
    if (!taskId || currentSession.messages.length === 0) return;
    setRecentTasks((prev) =>
      upsertRecentTaskFromSession(prev, {
        activeRecentTaskId: taskId,
        messages: currentSession.messages,
        artifactsById: currentSession.artifactsById,
        activeArtifact: currentSession.activeArtifact,
        activeTask: currentSession.activeTask,
        mode: currentSession.agentMode,
        status: 'Completed',
      }).recentTasks
    );
  }, [isRunning, currentSession]);

  useEffect(() => {
    applyThemePreference(preferenceSettings.theme);
    persistTheme(preferenceSettings.theme);
  }, [preferenceSettings.theme]);

  // Persist workspace state to localStorage (debounced, respecting privacySettings.useTaskHistory)
  useEffect(() => {
    if (localSaveTimerRef.current !== null) {
      window.clearTimeout(localSaveTimerRef.current);
    }
    localSaveTimerRef.current = window.setTimeout(() => {
      const snapshot = buildPersistedWorkspaceSnapshot({
        tabs,
        activeTabId,
        sessionsByTabId,
        recentTasks,
        schedules,
        automations,
        libraryFiles,
        integrations,
        requestedIntegrations,
        skills,
        notifications,
        privacySettings,
        profileSettings,
        preferenceSettings,
        notificationSettings,
        hasCompletedOnboarding,
        tokenState,
      });
      saveWorkspaceToStorage(snapshot);
    }, 300);
    return () => {
      if (localSaveTimerRef.current !== null) {
        window.clearTimeout(localSaveTimerRef.current);
      }
    };
  }, [
    tabs,
    activeTabId,
    sessionsByTabId,
    recentTasks,
    schedules,
    automations,
    libraryFiles,
    integrations,
    requestedIntegrations,
    skills,
    notifications,
    privacySettings,
    profileSettings,
    preferenceSettings,
    notificationSettings,
    hasCompletedOnboarding,
    tokenState,
  ]);

  const syncComposioFromServer = async (probe = false, notifyOnMissing = false) => {
    try {
      const statusRes = await fetch(
        probe ? '/api/composio/status?probe=1' : '/api/composio/status'
      );
      if (!statusRes.ok) {
        const errBody = await statusRes.json().catch(() => null);
        if (probe) {
          pushToast(
            'Composio sync failed',
            errBody?.error || `HTTP ${statusRes.status}`
          );
        }
        return;
      }
      const status = (await statusRes.json()) as ComposioStatusResponse;
      setComposioStatus(status);

      if (!status.configured) {
        setComposioTools([]);
        setIntegrations((prev) =>
          prev.map((item) =>
            item.id === 'int-composio'
              ? { ...item, connected: false, lastSynced: undefined }
              : item
          )
        );
        if (notifyOnMissing) {
          pushToast(
            'Composio key not configured',
            'Set COMPOSIO_API_KEY in your server environment (.env)'
          );
          pushNotification('Composio key missing — integration sync requires setup', {
            targetView: 'integrations',
            settingKey: 'integrationAlerts',
          });
        }
        return;
      }

      const toolsRes = await fetch('/api/composio/tools');
      if (toolsRes.ok) {
        const toolsData = (await toolsRes.json()) as {
          tools?: ComposioToolSummary[];
          toolkits?: string[];
        };
        const tools = Array.isArray(toolsData.tools) ? toolsData.tools : [];
        setComposioTools(tools);
        setIntegrations((prev) =>
          prev.map((item) =>
            item.id === 'int-composio'
              ? {
                  ...item,
                  connected: true,
                  lastSynced:
                    tools.length > 0
                      ? `${tools.length} tools synced`
                      : 'Server connected',
                }
              : item
          )
        );
        if (probe) {
          pushToast(
            'Synced Composio',
            tools.length > 0
              ? `${tools.length} managed tools ready`
              : 'Connected via server proxy'
          );
          pushNotification(
            tools.length > 0
              ? `Integration sync complete (${tools.length} Composio tools ready)`
              : 'Composio integration synced',
            {
              targetView: 'integrations',
              settingKey: 'integrationAlerts',
            }
          );
        }
      }
    } catch {
      if (probe) {
        pushToast('Unable to reach Composio server proxy');
        pushNotification('Composio integration sync failed — check connector status', {
          targetView: 'integrations',
          settingKey: 'integrationAlerts',
        });
      }
    }
  };

  const syncIntegrationsStatus = async () => {
    try {
      const res = await fetch('/api/integrations/status');
      if (!res.ok) return;
      const status = (await res.json()) as IntegrationsBackendStatus;
      setIntegrationsStatus(status);

      const liveSet = new Set(
        status.composioConfigured && Array.isArray(status.connectedToolkits)
          ? status.connectedToolkits.map((t) => t.toLowerCase())
          : []
      );
      setIntegrations((prev) =>
        prev.map((item) => {
          if (item.id === 'int-composio') {
            return {
              ...item,
              connected: Boolean(status.composioConfigured),
              lastSynced: status.composioConfigured ? item.lastSynced ?? 'Server connected' : undefined,
            };
          }
          const toolkit = ORBIT_INTEGRATION_TOOLKIT_MAP[item.id];
          if (!toolkit) return item;
          if (liveSet.has(toolkit)) {
            return { ...item, connected: true, lastSynced: 'Live connected' };
          }
          return { ...item, connected: false, lastSynced: undefined };
        })
      );
    } catch {
      // Keep local view resilient if status endpoint is unreachable
    }
  };

  const syncSupabaseStatus = () => {
    if (supabaseInitPromiseRef.current) {
      return supabaseInitPromiseRef.current;
    }
    const run = (async () => {
      try {
        const res = await fetch('/api/supabase/status');
        if (!res.ok) return;
        const status = (await res.json()) as SupabaseStatusSummary;
        setSupabaseStatus(status);
        if (
          status.configured &&
          !supabaseTokenRef.current &&
          !hasLoadedCloudWorkspaceRef.current
        ) {
          await loadCloudWorkspace(null);
        }
      } catch {
        // Keep running in local mode if status probe fails
      } finally {
        supabaseInitPromiseRef.current = null;
      }
    })();
    supabaseInitPromiseRef.current = run;
    return run;
  };

  type WorkspaceSnapshotOverrides = {
    privacy?: PrivacySettings;
    profile?: ProfileSettings;
    preferences?: PreferenceSettings;
    notifications?: NotificationSettings;
    recentTasks?: RecentTask[];
    schedules?: ScheduleItem[];
    automations?: AutomationRule[];
    libraryFiles?: LibraryFile[];
    notificationsFeed?: WorkspaceNotification[];
    runHistory?: AutomationRunLogEntry[];
    tabs?: WorkspaceTab[];
    activeTabId?: string;
    sessionsByTabId?: Record<string, TabSessionState>;
    tokenState?: WorkspaceTokenState;
  };

  const buildWorkspaceSnapshot = (overrides?: WorkspaceSnapshotOverrides) => {
    const effPrivacy = overrides?.privacy ?? privacySettingsRef.current;
    const effProfile = overrides?.profile ?? profileSettingsRef.current;
    const effPreferences = overrides?.preferences ?? preferenceSettingsRef.current;
    const effNotifications = overrides?.notifications ?? notificationSettingsRef.current;
    const effTasks = overrides?.recentTasks ?? recentTasksRef.current;
    const effSchedules = overrides?.schedules ?? schedulesRef.current;
    const effAutomations = overrides?.automations ?? automationsRef.current;
    const effLibraryFiles = overrides?.libraryFiles ?? libraryFilesRef.current;
    const effNotifFeed = overrides?.notificationsFeed ?? notificationsRef.current;
    const effRunHistory = overrides?.runHistory ?? schedulerRunHistoryRef.current;
    const effTabs = overrides?.tabs ?? tabsRef.current;
    const effActiveTabId = overrides?.activeTabId ?? activeTabIdRef.current;
    const effSessions = overrides?.sessionsByTabId ?? sessionsRef.current;
    const effTokenState = overrides?.tokenState ?? tokenStateRef.current;

    return {
      recentTasks: effTasks,
      schedules: effSchedules,
      automations: effAutomations,
      libraryFiles: effLibraryFiles,
      integrations: integrationsRef.current.map((i) => ({
        id: i.id,
        connected: i.connected,
        lastSynced: i.lastSynced,
      })),
      notifications: effNotifFeed.slice(0, 50),
      runHistory: effRunHistory.slice(0, 50),
      tokenState: effTokenState,
      tabsState: {
        tabs: effTabs.slice(0, 1),
        activeTabId: effActiveTabId,
        sessionsByTabId: sanitizeSessionsForStorage(
          effSessions,
          effPrivacy.useTaskHistory
        ),
      },
      settings: {
        privacy: effPrivacy,
        profile: effProfile,
        preferences: effPreferences,
        notifications: effNotifications,
      },
    };
  };

  const computeWorkspaceSyncHash = (
    snapshot: ReturnType<typeof buildWorkspaceSnapshot>
  ): string =>
    JSON.stringify({
      ...snapshot,
      schedules: snapshot.schedules.map(({ nextRun: _ignoredNextRun, ...rest }) => rest),
    });

  const saveCloudWorkspaceNow = async (
    tokenOverride?: string | null,
    quiet = true,
    overrides?: WorkspaceSnapshotOverrides
  ) => {
    const token = tokenOverride ?? supabaseTokenRef.current;
    if (!token && !anonWorkspaceId) return;
    const snapshot = buildWorkspaceSnapshot(overrides);
    const syncHash = computeWorkspaceSyncHash(snapshot);
    if (quiet && syncHash === lastCloudSyncHashRef.current) {
      return;
    }
    setSupabaseSyncing(true);
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getCloudAuthHeaders(token),
        },
        body: JSON.stringify(snapshot),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        syncedAt?: string;
        error?: string;
      } | null;
      if (res.ok && data?.ok) {
        lastCloudSyncHashRef.current = syncHash;
        setLastSyncedAt(data.syncedAt || new Date().toISOString());
        if (!quiet) {
          pushToast('Workspace synced to Supabase');
        }
      } else if (!quiet) {
        pushToast('Cloud sync issue', data?.error || `HTTP ${res.status}`, 'error');
      }
    } catch {
      if (!quiet) pushToast('Unable to reach Supabase sync endpoint', undefined, 'error');
    } finally {
      setSupabaseSyncing(false);
    }
  };

  const flushWorkspacePersistence = async (
    overrides?: WorkspaceSnapshotOverrides
  ): Promise<void> => {
    if (localSaveTimerRef.current !== null) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const effPrivacy = overrides?.privacy ?? privacySettingsRef.current;
    const effProfile = overrides?.profile ?? profileSettingsRef.current;
    const effPreferences = overrides?.preferences ?? preferenceSettingsRef.current;
    const effNotifications = overrides?.notifications ?? notificationSettingsRef.current;

    privacySettingsRef.current = effPrivacy;
    profileSettingsRef.current = effProfile;
    preferenceSettingsRef.current = effPreferences;
    notificationSettingsRef.current = effNotifications;

    const localSnap = buildPersistedWorkspaceSnapshot({
      tabs: overrides?.tabs ?? tabsRef.current,
      activeTabId: overrides?.activeTabId ?? activeTabIdRef.current,
      sessionsByTabId: overrides?.sessionsByTabId ?? sessionsRef.current,
      recentTasks: overrides?.recentTasks ?? recentTasksRef.current,
      schedules: overrides?.schedules ?? schedulesRef.current,
      automations: overrides?.automations ?? automationsRef.current,
      libraryFiles: overrides?.libraryFiles ?? libraryFilesRef.current,
      integrations: integrationsRef.current,
      requestedIntegrations: requestedIntegrationsRef.current,
      skills: skillsRef.current,
      notifications: overrides?.notificationsFeed ?? notificationsRef.current,
      privacySettings: effPrivacy,
      profileSettings: effProfile,
      preferenceSettings: effPreferences,
      notificationSettings: effNotifications,
      hasCompletedOnboarding: hasCompletedOnboardingRef.current,
      tokenState: overrides?.tokenState ?? tokenStateRef.current,
    });
    saveWorkspaceToStorage(localSnap);

    const canSyncCloud = Boolean(
      supabaseTokenRef.current ||
        (supabaseStatusRef.current?.configured && anonWorkspaceId)
    );
    if (canSyncCloud) {
      await saveCloudWorkspaceNow(supabaseTokenRef.current, true, overrides);
    }
  };

  const loadCloudWorkspace = async (token: string | null) => {
    if (!token && !anonWorkspaceId) return;
    setSupabaseSyncing(true);
    try {
      const res = await fetch('/api/workspace/state', {
        headers: getCloudAuthHeaders(token),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        empty?: boolean;
        state?: {
          recentTasks?: RecentTask[];
          schedules?: ScheduleItem[];
          automations?: AutomationRule[];
          libraryFiles?: LibraryFile[];
          integrations?: Array<{ id: string; connected: boolean; lastSynced?: string }>;
          notifications?: WorkspaceNotification[];
          runHistory?: AutomationRunLogEntry[];
          tokenState?: WorkspaceTokenState;
          tabsState?: {
            tabs?: WorkspaceTab[];
            activeTabId?: string;
            sessionsByTabId?: Record<string, TabSessionState>;
          };
          settings?: {
            privacy?: Partial<PrivacySettings>;
            profile?: Partial<ProfileSettings>;
            preferences?: Partial<PreferenceSettings>;
            notifications?: Partial<NotificationSettings>;
          };
        };
      };

      if (data.empty) {
        hasLoadedCloudWorkspaceRef.current = true;
        await saveCloudWorkspaceNow(token, true);
        return;
      }

      if (data.state) {
        const effectiveRetention =
          data.state.settings?.privacy?.dataRetention ?? privacySettings.dataRetention;
        const incomingTasks = Array.isArray(data.state.recentTasks)
          ? data.state.recentTasks
          : [];
        const incomingNotifications = Array.isArray(data.state.notifications)
          ? data.state.notifications
          : [];
        const prunedCloud = pruneExpiredWorkspaceData({
          recentTasks: incomingTasks,
          notifications: incomingNotifications,
          retention: effectiveRetention,
        });

        if (incomingTasks.length > 0) {
          setRecentTasks(prunedCloud.recentTasks);
        }
        if (incomingNotifications.length > 0) {
          setNotifications(prunedCloud.notifications);
        }
        if (Array.isArray(data.state.runHistory) && data.state.runHistory.length > 0) {
          data.state.runHistory.forEach((entry) =>
            seenServerRunIdsRef.current.add(entry.id)
          );
          setSchedulerRunHistory(data.state.runHistory);
        }
        if (Array.isArray(data.state.schedules) && data.state.schedules.length > 0) {
          setSchedules(data.state.schedules);
        }
        if (Array.isArray(data.state.automations) && data.state.automations.length > 0) {
          setAutomations(data.state.automations);
        }
        if (Array.isArray(data.state.libraryFiles) && data.state.libraryFiles.length > 0) {
          const cloudFiles = data.state.libraryFiles;
          void saveLibraryFilePayloads(cloudFiles);
          setLibraryFiles(cloudFiles);
        }
        if (Array.isArray(data.state.integrations) && data.state.integrations.length > 0) {
          const map = new Map(data.state.integrations.map((item) => [item.id, item]));
          setIntegrations((prev) =>
            prev.map((item) => {
              const saved = map.get(item.id);
              return saved
                ? {
                    ...item,
                    connected: Boolean(saved.connected),
                    lastSynced: saved.lastSynced ?? item.lastSynced,
                  }
                : item;
            })
          );
        }
        if (data.state.tokenState) {
          const validTokenState = sanitizeTokenStateForStorage(data.state.tokenState);
          if (validTokenState) {
            setTokenState(validTokenState);
          }
        }
        const hasActiveLocalStream = Object.values(sessionsRef.current).some((s) =>
          s.messages.some((m) => m.isStreaming)
        );
        if (data.state.tabsState && !hasActiveLocalStream) {
          const cloudTabs = Array.isArray(data.state.tabsState.tabs)
            ? data.state.tabsState.tabs.filter(
                (t): t is WorkspaceTab =>
                  Boolean(t && typeof t.id === 'string' && typeof t.view === 'string')
              )
            : [];
          const cloudActive = data.state.tabsState.activeTabId;
          const singleCloudTab =
            (cloudActive && cloudTabs.find((t) => t.id === cloudActive)) ||
            cloudTabs[0] ||
            null;
          if (singleCloudTab) {
            setTabs([singleCloudTab]);
            setActiveTabId(singleCloudTab.id);
          }
          const cloudSessions = data.state.tabsState.sessionsByTabId;
          if (cloudSessions && typeof cloudSessions === 'object') {
            const targetTabs = singleCloudTab ? [singleCloudTab] : tabs.slice(0, 1);
            const normalizedSessions: Record<string, TabSessionState> = {};
            for (const [tid, sess] of Object.entries(cloudSessions)) {
              if (sess && typeof sess === 'object') {
                normalizedSessions[tid] = {
                  ...createEmptyTabSession(),
                  ...sess,
                };
              }
            }
            for (const t of targetTabs) {
              if (!normalizedSessions[t.id]) {
                normalizedSessions[t.id] = createEmptyTabSession();
              }
            }
            sessionsRef.current = normalizedSessions;
            setSessionsByTabId(normalizedSessions);
          }
        }
        if (data.state.settings?.privacy) {
          setPrivacySettings((prev) => ({ ...prev, ...data.state!.settings!.privacy }));
        }
        if (data.state.settings?.profile) {
          setProfileSettings((prev) => ({ ...prev, ...data.state!.settings!.profile }));
        }
        if (data.state.settings?.preferences) {
          setPreferenceSettings((prev) => ({
            ...prev,
            ...data.state!.settings!.preferences,
          }));
        }
        if (data.state.settings?.notifications) {
          setNotificationSettings((prev) => ({
            ...prev,
            ...data.state!.settings!.notifications,
          }));
        }
        setLastSyncedAt(new Date().toISOString());
        cloudJustLoadedRef.current = true;
      }
      hasLoadedCloudWorkspaceRef.current = true;
    } finally {
      setSupabaseSyncing(false);
    }
  };

  const handleSupabaseSignIn = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const client = await getBrowserSupabaseClient();
    if (!client) {
      return {
        ok: false,
        error: 'Supabase Auth client is not configured on the server yet.',
      };
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session?.access_token || !data.user) {
      return { ok: false, error: error?.message || 'Sign-in failed.' };
    }
    setSupabaseUser({ id: data.user.id, email: data.user.email ?? email });
    setSupabaseToken(data.session.access_token);
    hasLoadedCloudWorkspaceRef.current = false;
    await loadCloudWorkspace(data.session.access_token);
    pushToast('Signed in to Supabase', data.user.email ?? undefined);
    return { ok: true };
  };

  const handleSupabaseSignUp = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const client = await getBrowserSupabaseClient();
    if (!client) {
      return {
        ok: false,
        error: 'Supabase Auth client is not configured on the server yet.',
      };
    }
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) {
      return { ok: false, error: error.message };
    }
    if (data.session?.access_token && data.user) {
      setSupabaseUser({ id: data.user.id, email: data.user.email ?? email });
      setSupabaseToken(data.session.access_token);
      hasLoadedCloudWorkspaceRef.current = true;
      await saveCloudWorkspaceNow(data.session.access_token, true);
    }
    return { ok: true };
  };

  const handleSupabaseSignOut = async () => {
    const client = await getBrowserSupabaseClient().catch(() => null);
    if (client) {
      await client.auth.signOut().catch(() => undefined);
    }
    setSupabaseUser(null);
    setSupabaseToken(null);
    hasLoadedCloudWorkspaceRef.current = false;
    pushToast('Signed out of Supabase');
  };

  useEffect(() => {
    let cancelled = false;
    const minWait = new Promise((resolve) => window.setTimeout(resolve, 420));
    const maxCap = window.setTimeout(() => {
      if (!cancelled) setIsWorkspaceInitializing(false);
    }, 1800);

    void loadLibraryFilePayloads().then((payloads) => {
      if (cancelled || Object.keys(payloads).length === 0) return;
      const prevFiles = libraryFilesRef.current;
      const hydrated = hydrateLibraryFilesWithPayloads(prevFiles, payloads);
      const changed = hydrated.some((f, idx) => {
        const orig = prevFiles[idx];
        return !orig || f.content !== orig.content || f.base64Data !== orig.base64Data;
      });
      if (changed) {
        libraryFilesRef.current = hydrated;
        setLibraryFiles(hydrated);
      }
    });

    void loadArtifactImagePayloads().then((imgPayloads) => {
      if (cancelled || Object.keys(imgPayloads).length === 0) return;
      const prevSessions = sessionsRef.current;
      const nextSessions: Record<string, TabSessionState> = {};
      let sessionChanged = false;
      for (const [tid, sess] of Object.entries(prevSessions)) {
        const hydratedActive =
          hydrateArtifactWithImagePayload(sess.activeArtifact, imgPayloads) ?? null;
        const nextById: Record<string, ArtifactItem> = {};
        let tabMapChanged = false;
        for (const [aid, art] of Object.entries(sess.artifactsById)) {
          const h = hydrateArtifactWithImagePayload(art, imgPayloads) ?? art;
          if (h !== art) tabMapChanged = true;
          nextById[aid] = h;
        }
        if (hydratedActive !== sess.activeArtifact || tabMapChanged) {
          sessionChanged = true;
          nextSessions[tid] = {
            ...sess,
            activeArtifact: hydratedActive,
            artifactsById: nextById,
          };
        } else {
          nextSessions[tid] = sess;
        }
      }
      if (sessionChanged) {
        sessionsRef.current = nextSessions;
        setSessionsByTabId(nextSessions);
      }
      setRecentTasks((prev) => {
        let dirty = false;
        const next = prev.map((rt) => {
          if (!rt.artifact) return rt;
          const h = hydrateArtifactWithImagePayload(rt.artifact, imgPayloads);
          if (h && h !== rt.artifact) {
            dirty = true;
            return { ...rt, artifact: h };
          }
          return rt;
        });
        return dirty ? next : prev;
      });
    });

    void Promise.allSettled([
      syncComposioFromServer(false, false),
      syncIntegrationsStatus(),
      syncSupabaseStatus(),
      minWait,
    ]).finally(() => {
      window.clearTimeout(maxCap);
      if (!cancelled) {
        setIsWorkspaceInitializing(false);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(maxCap);
    };
  }, []);

  useEffect(() => {
    const canSyncCloud = Boolean(
      supabaseToken || (supabaseStatus?.configured && anonWorkspaceId)
    );
    if (!canSyncCloud || !hasLoadedCloudWorkspaceRef.current || isWorkspaceInitializing) {
      return;
    }
    if (cloudJustLoadedRef.current) {
      lastCloudSyncHashRef.current = computeWorkspaceSyncHash(buildWorkspaceSnapshot());
      cloudJustLoadedRef.current = false;
      return;
    }
    const nextHash = computeWorkspaceSyncHash(buildWorkspaceSnapshot());
    if (nextHash === lastCloudSyncHashRef.current) return;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void saveCloudWorkspaceNow(supabaseToken, true);
    }, 900);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [
    supabaseToken,
    supabaseStatus?.configured,
    anonWorkspaceId,
    isWorkspaceInitializing,
    recentTasks,
    schedules,
    automations,
    libraryFiles,
    integrations,
    notifications,
    schedulerRunHistory,
    tabs,
    activeTabId,
    sessionsByTabId,
    privacySettings,
    profileSettings,
    preferenceSettings,
    notificationSettings,
    tokenState,
  ]);

  // Flush local & cloud workspace changes cleanly on fast reload / navigation
  useEffect(() => {
    const handlePageHide = () => {
      const persisted = buildPersistedWorkspaceSnapshot({
        tabs: tabsRef.current,
        activeTabId: activeTabIdRef.current,
        sessionsByTabId: sessionsRef.current,
        recentTasks: recentTasksRef.current,
        schedules: schedulesRef.current,
        automations: automationsRef.current,
        libraryFiles: libraryFilesRef.current,
        integrations: integrationsRef.current,
        requestedIntegrations: requestedIntegrationsRef.current,
        skills: skillsRef.current,
        notifications: notificationsRef.current,
        privacySettings: privacySettingsRef.current,
        profileSettings: profileSettingsRef.current,
        preferenceSettings: preferenceSettingsRef.current,
        notificationSettings: notificationSettingsRef.current,
        hasCompletedOnboarding: hasCompletedOnboardingRef.current,
        tokenState: tokenStateRef.current,
      });
      saveWorkspaceToStorage(persisted);

      const canSyncCloud = Boolean(
        supabaseTokenRef.current ||
          (supabaseStatusRef.current?.configured && anonWorkspaceId)
      );
      if (!canSyncCloud || !hasLoadedCloudWorkspaceRef.current) return;
      const cloudSnap = buildWorkspaceSnapshot();
      const hash = computeWorkspaceSyncHash(cloudSnap);
      if (hash === lastCloudSyncHashRef.current) return;
      const bodyStr = JSON.stringify(cloudSnap);
      if (bodyStr.length < 60_000) {
        lastCloudSyncHashRef.current = hash;
        void fetch('/api/workspace/state', {
          method: 'PUT',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            ...getCloudAuthHeaders(supabaseTokenRef.current),
          },
          body: bodyStr,
        }).catch(() => undefined);
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [anonWorkspaceId]);

  // Global Cmd+K / Ctrl+K and Escape shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        preferenceSettings.keyboardShortcuts &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowCommandPalette(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preferenceSettings.keyboardShortcuts]);

  const navigateToView = (view: OrbitView, targetTabId: string = activeTabId) => {
    const targetSession = sessionsRef.current[targetTabId];
    const tasksTitle =
      targetSession && targetSession.messages.length > 0
        ? targetSession.activeTask.title
        : undefined;
    setTabs((prev) =>
      openOrAddWorkspaceTab(prev, targetTabId, view, tasksTitle).tabs
    );
    setMobileNavOpen(false);
  };

  const startStreamingTurn = async (
    promptText: string,
    sources: string[],
    appendUserMessage = true,
    replaceMessageId?: string,
    options?: {
      freshSession?: boolean;
      tabId?: string;
      skill?: WorkspaceSkill | null;
      preferredAspectRatio?: ImageAspectRatio;
      preferredTitle?: string;
    }
  ) => {
    const targetTabId = options?.tabId ?? activeTabId;
    const engineSettings = loadEngineSettings();

    if (
      tokenStateRef.current.balance <= 0 &&
      engineSettings.routingPreference !== 'prefer_local'
    ) {
      pushToast(
        'Workspace tokens depleted',
        'Top up tokens in Settings → Orbit Engine & Tokens',
        'warning'
      );
      setSettingsTab('engine');
      navigateToView('settings', targetTabId);
      return;
    }

    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    const abortController = new AbortController();
    abortByTabRef.current[targetTabId] = abortController;

    const freshSession = Boolean(options?.freshSession);
    if (freshSession) {
      updateTabSession(targetTabId, (s) => ({
        ...s,
        activeRecentTaskId: null,
        activeArtifact: null,
        rightPaneMode: 'activity',
      }));
    }

    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: true }));
    updateTabSession(targetTabId, (s) => ({ ...s, sessionDirty: true }));

    if (pendingUploadsRef.current.length > 0) {
      await Promise.allSettled([...pendingUploadsRef.current]);
    }
    if (abortController.signal.aborted) return;

    const tabSnap = sessionsRef.current[targetTabId] ?? createEmptyTabSession();
    const useHistory = privacySettings.useTaskHistory;
    const responseTone = preferenceSettings.responseTone;
    const canvasModeActive = freshSession ? false : Boolean(tabSnap.canvasMode);
    const wantsCanvas = shouldCreateCanvasArtifact(promptText, canvasModeActive);
    const switchCanvasNow = wantsImmediateCanvasSwitch(promptText, canvasModeActive);
    const baseMessages = freshSession ? [] : tabSnap.messages;
    const replaceIdx = replaceMessageId
      ? baseMessages.findIndex((m) => m.id === replaceMessageId)
      : -1;
    const priorMessages =
      replaceIdx >= 0 ? baseMessages.slice(0, replaceIdx) : baseMessages;
    const historySourceMessages =
      replaceIdx >= 0 ? priorMessages.slice(0, -1) : priorMessages;
    const historyPayload = useHistory
      ? buildConversationHistoryPayload(historySourceMessages)
      : [];
    const conversationSources = useHistory
      ? historySourceMessages.flatMap((m) => m.attachedSources ?? [])
      : [];

    const effectiveExistingArtifact =
      freshSession || !wantsCanvas ? null : tabSnap.activeArtifact;
    const { resolvedSources, attachedDocuments } = resolveAttachedDocuments({
      attachedSources: sources,
      promptText,
      libraryFiles: libraryFilesRef.current,
      artifactsById: tabSnap.artifactsById,
      recentTasks: useHistory ? recentTasks : [],
      conversationSources,
    });
    const activeArtifactCtx = wantsCanvas
      ? buildActiveArtifactContext(effectiveExistingArtifact)
      : undefined;
    const existingTaskId = freshSession ? null : tabSnap.activeRecentTaskId;
    const recentTasksContext = useHistory
      ? buildRecentTaskHistoryContext(recentTasks, existingTaskId)
      : undefined;

    const connectedAppNames = integrations.filter((i) => i.connected).map((i) => i.name);
    const mentionsConnectedWorkspaceApp =
      connectedAppNames.length > 0 &&
      /\b(slack|gmail|email|google\s*(?:drive|docs?|calendar)|notion|github|linear|jira|hubspot|composio)\b/i.test(
        promptText
      );

    const planned = planAgentTurn({
      prompt: promptText,
      mode: tabSnap.agentMode,
      attachedSources: resolvedSources,
      privacy: privacySettings,
      existingArtifact: effectiveExistingArtifact,
      responseTone,
      canvasMode: wantsCanvas,
      routingPreference: engineSettings.routingPreference,
    });

    const userMsg: ChatMessage = {
      id: `msg-user-${Date.now()}`,
      role: 'user',
      content: promptText.trim(),
      timestamp: 'Just now',
      attachedSources: resolvedSources.length > 0 ? resolvedSources : undefined,
    };

    const geminiActive = integrationsStatus?.geminiConfigured !== false;
    const planningDecision = shouldActivateAgentPlanning({
      prompt: promptText,
      mode: tabSnap.agentMode,
      attachedFilesCount: resolvedSources.length,
      canvasRequested: wantsCanvas,
      hasActiveArtifact: Boolean(effectiveExistingArtifact),
      hasLiveAppContext: mentionsConnectedWorkspaceApp,
      routingPreference: engineSettings.routingPreference,
    });
    const isCasualChat = !planningDecision.shouldPlan;

    const initialLiveSwarm =
      geminiActive && tabSnap.agentMode === 'swarm'
        ? selectSwarmRoster(promptText)
        : planned.assistantMessage.swarmAgents;

    const initialIntroNarration = deriveIntroNarration({
      prompt: promptText,
      mode: tabSnap.agentMode,
      attachedSources: resolvedSources,
      canvasMode: wantsCanvas,
      isCasual: isCasualChat,
    });

    const streamingMsg: ChatMessage = {
      ...planned.assistantMessage,
      content: '',
      isStreaming: true,
      introNarration: initialIntroNarration,
      toolCalls: geminiActive ? [] : planned.assistantMessage.toolCalls,
      thinkingSeconds: geminiActive
        ? undefined
        : planned.assistantMessage.thinkingSeconds,
      citations: geminiActive ? undefined : planned.assistantMessage.citations,
      reasoningSummary: geminiActive
        ? undefined
        : planned.assistantMessage.reasoningSummary,
      reasoningSteps: geminiActive
        ? isCasualChat
          ? []
          : [
              {
                id: 'rs-init',
                label: 'Planning & workspace context',
                detail: 'Analyzing request and preparing execution plan',
                status: 'running',
                subSteps: [
                  {
                    id: 'sub-init-1',
                    text: 'Breaking request into execution steps and loading workspace context',
                    toolLabel: 'Creating plan & loading context',
                    toolKind: 'editor',
                  },
                ],
              },
            ]
        : planned.assistantMessage.reasoningSteps,
      swarmAgents: initialLiveSwarm,
      approval: geminiActive ? undefined : planned.assistantMessage.approval,
    };

    const conversationTaskId = existingTaskId ?? planned.recentTask.id;
    const existingTaskRecord = existingTaskId
      ? recentTasksRef.current.find((t) => t.id === existingTaskId)
      : undefined;
    const existingNamedTitle = !freshSession
      ? existingTaskRecord?.title?.trim() ||
        (tabSnap.activeTask.title &&
        tabSnap.activeTask.title !== 'Orbit agent ready' &&
        (baseMessages.length > 0 || Boolean(replaceMessageId))
          ? tabSnap.activeTask.title.trim()
          : '')
      : '';
    const needsTitleGeneration =
      freshSession || baseMessages.length === 0 || !existingNamedTitle;

    const establishedTitle = existingNamedTitle
      ? existingNamedTitle
      : ensureUniqueChatTitle(
          options?.preferredTitle || planned.activeTask.title,
          recentTasksRef.current,
          conversationTaskId,
          promptText
        );

    const initialActiveTask: ActiveWorkspaceTask = geminiActive
      ? {
          ...planned.activeTask,
          title: establishedTitle,
          sourcesCount: resolvedSources.length,
          requiresReview: false,
          toolCalls: [],
          swarmAgents: initialLiveSwarm,
        }
      : {
          ...planned.activeTask,
          title: establishedTitle,
        };

    const requestedAspectRatio: ImageAspectRatio =
      options?.preferredAspectRatio ??
      effectiveExistingArtifact?.aspectRatio ??
      planned.artifact?.aspectRatio ??
      '1:1';

    const initialArtifact: ArtifactItem | null = planned.artifact
      ? geminiActive
        ? {
            id:
              planned.artifact.kind === 'image' && effectiveExistingArtifact?.kind === 'image'
                ? effectiveExistingArtifact.id
                : planned.artifact.id,
            title: options?.preferredTitle || planned.artifact.title,
            kind: planned.artifact.kind,
            version: planned.artifact.version,
            aspectRatio:
              planned.artifact.kind === 'image' ? requestedAspectRatio : planned.artifact.aspectRatio,
            updatedAt:
              planned.artifact.kind === 'image' ? 'Generating in Design View...' : 'Generating...',
            content: planned.artifact.kind === 'image' ? planned.artifact.content : '',
          }
        : planned.artifact
      : null;

    updateTabSession(targetTabId, (prev) => {
      const startingPrev = freshSession ? [] : prev.messages;
      let nextMessages: ChatMessage[];
      if (replaceMessageId) {
        const idx = startingPrev.findIndex((m) => m.id === replaceMessageId);
        nextMessages =
          idx >= 0
            ? [...startingPrev.slice(0, idx), streamingMsg]
            : [...startingPrev, streamingMsg];
      } else {
        nextMessages = appendUserMessage
          ? [...startingPrev, userMsg, streamingMsg]
          : [...startingPrev, streamingMsg];
      }

      return {
        ...prev,
        messages: nextMessages,
        activeTask: initialActiveTask,
        ...(initialArtifact
          ? {
              artifactsById: {
                ...prev.artifactsById,
                [initialArtifact.id]: initialArtifact,
              },
              activeArtifact:
                freshSession || !prev.activeArtifact || replaceMessageId
                  ? initialArtifact
                  : prev.activeArtifact,
            }
          : {}),
        ...(switchCanvasNow
          ? {
              canvasMode: true,
              workspaceLayout:
                prev.workspaceLayout === 'canvas' ? ('canvas' as const) : ('split' as const),
              rightPaneMode: 'artifact' as const,
            }
          : freshSession
          ? {
              canvasMode: false,
              workspaceLayout: 'chat' as const,
              rightPaneMode: 'activity' as const,
            }
          : {}),
        activeRecentTaskId: conversationTaskId,
      };
    });

    const formattedTabTitle = deriveWorkspaceTabTitle(establishedTitle, promptText);

    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId && t.view === 'tasks' && !t.customTitle
          ? { ...t, title: formattedTabTitle }
          : t
      )
    );

    if (!existingTaskId) {
      setRecentTasks((prev) => [
        {
          ...planned.recentTask,
          id: conversationTaskId,
          title: establishedTitle,
          mode: tabSnap.agentMode,
          outputSummary: geminiActive
            ? isCasualChat
              ? 'Chatting with Orbit...'
              : 'Running live Gemini execution...'
            : planned.recentTask.outputSummary,
          ...(initialArtifact ? { artifact: initialArtifact } : {}),
        },
        ...prev,
      ]);
    } else {
      setRecentTasks((prev) =>
        prev.map((item) =>
          item.id === conversationTaskId
            ? { ...item, status: 'In progress', updatedAt: 'Just now' }
            : item
        )
      );
    }

    let targetWords = planned.assistantMessage.content.split(' ');
    let liveSwapped = false;
    let hasLiveTextDeltas = false;
    let liveTextBuffer = '';
    let streamAbortedWithError = false;
    let serverTokenUsage: TokenUsageSummary | null = null;
    let serverUsedModel: string | undefined;
    let tokensDeductedForTurn = false;
    const webSearchEnabled =
      integrations.find((i) => i.id === 'int-web-search')?.connected ?? true;

    const commitTurnTokenUsage = (finalResponseText: string, finalTitle: string) => {
      if (tokensDeductedForTurn) return;
      tokensDeductedForTurn = true;
      const compressionSavings = engineSettings.bandwidthSaverMode
        ? compressContext(
            [...historyPayload, { role: 'user', content: promptText }],
            { bandwidthSaverActive: true }
          ).metrics.tokensSaved
        : 0;
      const usage =
        serverTokenUsage ??
        computeTurnTokenUsage({
          prompt: promptText,
          responseText: finalResponseText,
          historyChars: historyPayload.reduce((acc, m) => acc + m.content.length, 0),
          attachedSourcesCount: resolvedSources.length,
          modelId: serverUsedModel,
          savedTokens: compressionSavings,
          isOffline: !geminiActive,
          isLocalOllama: engineSettings.routingPreference === 'prefer_local',
        });

      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === streamingMsg.id ? { ...m, tokenUsage: usage } : m
        ),
      }));

      setTokenState((prev) =>
        applyTokenDeduction(prev, {
          usage,
          taskId: conversationTaskId,
          taskTitle: finalTitle,
          mode: tabSnap.agentMode,
        })
      );
    };

    const finalizeCompletedRun = (finalResponseText: string) => {
      setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
      const finishedTitle =
        sessionsRef.current[targetTabId]?.activeTask?.title || establishedTitle;
      commitTurnTokenUsage(finalResponseText, finishedTitle);

      pushNotification(`Completed "${finishedTitle}"`, {
        targetView: 'tasks',
        targetTaskId: conversationTaskId,
      });

      if (isMeetingEndedPrompt(promptText)) {
        void triggerAutomationsForEvent('meeting_ended', {
          meetingTitle: finishedTitle,
          meetingNotes: finalResponseText.slice(0, 3500),
        });
      } else if (!isCasualChat) {
        void triggerAutomationsForEvent('task_completed', {
          taskTitle: finishedTitle,
          taskSummary: finalResponseText.slice(0, 1500),
        });
      }
    };

    let cursor = 0;
    const beginStreaming = () => {
      if (
        streamAbortedWithError ||
        abortController.signal.aborted ||
        (streamTimersByTabRef.current[targetTabId] !== null &&
          streamTimersByTabRef.current[targetTabId] !== undefined)
      ) {
        return;
      }
      streamTimersByTabRef.current[targetTabId] = window.setInterval(() => {
        if (pausedByTabRef.current[targetTabId]) return;
        const stepWords = Math.max(8, Math.ceil(targetWords.length / 45));
        cursor = Math.min(targetWords.length, cursor + stepWords);
        const partial = targetWords.slice(0, cursor).join(' ');
        const done = cursor >= targetWords.length;

        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === streamingMsg.id
              ? {
                  ...m,
                  content: liveSwapped && done ? targetWords.join(' ') : partial,
                  isStreaming: !done,
                  swarmAgents:
                    done && !liveSwapped && m.swarmAgents
                      ? m.swarmAgents.map((a) => ({
                          ...a,
                          status:
                            a.status === 'failed'
                              ? ('failed' as const)
                              : ('completed' as const),
                          progressPercent: 100,
                        }))
                      : m.swarmAgents,
                }
              : m
          ),
          activeTask: done ? advanceTaskStep(prev.activeTask, 3) : prev.activeTask,
          rightPaneMode:
            done && wantsCanvas && window.innerWidth >= 1024
              ? 'artifact'
              : prev.rightPaneMode,
        }));

        if (done) {
          if (streamTimersByTabRef.current[targetTabId] !== null) {
            window.clearInterval(streamTimersByTabRef.current[targetTabId]!);
            streamTimersByTabRef.current[targetTabId] = null;
          }
          finalizeCompletedRun(targetWords.join(' ').trim());
        }
      }, 45);
    };

    const failRun = (errorText: string) => {
      streamAbortedWithError = true;
      clearTabTimers(targetTabId);
      const errMsg = `Orbit could not reach Gemini: ${errorText}`;
      updateTabSession(targetTabId, (prev) => {
        const failedArtifact =
          initialArtifact && prev.activeArtifact?.id === initialArtifact.id
            ? {
                ...prev.activeArtifact,
                updatedAt: 'Generation failed',
                content: errMsg,
              }
            : prev.activeArtifact && /generating/i.test(prev.activeArtifact.updatedAt || '')
            ? {
                ...prev.activeArtifact,
                updatedAt: 'Generation failed',
                content: prev.activeArtifact.imageUrl ? prev.activeArtifact.content : errMsg,
              }
            : prev.activeArtifact;

        return {
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === streamingMsg.id
              ? {
                  ...m,
                  content: errMsg,
                  isStreaming: false,
                  approval: undefined,
                  reasoningSteps: (m.reasoningSteps ?? []).map((s) =>
                    s.status === 'running' ? { ...s, status: 'failed' as const } : s
                  ),
                  swarmAgents: m.swarmAgents?.map((a) =>
                    a.status === 'working'
                      ? { ...a, status: 'failed' as const, progressPercent: 100 }
                      : a
                  ),
                }
              : m
          ),
          activeTask: {
            ...prev.activeTask,
            steps: prev.activeTask.steps.map((st) =>
              st.status === 'active' ? { ...st, status: 'failed' as const } : st
            ),
          },
          activeArtifact: failedArtifact,
          ...(failedArtifact
            ? {
                artifactsById: {
                  ...prev.artifactsById,
                  [failedArtifact.id]: failedArtifact,
                },
              }
            : {}),
        };
      });
      setRecentTasks((prev) =>
        prev.map((item) =>
          item.id === conversationTaskId
            ? { ...item, status: 'Blocked', outputSummary: errMsg }
            : item
        )
      );
      setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
      pushToast('Agent run error', errorText.slice(0, 140), 'error');
    };

    const applyLiveResult = (liveData: {
      live?: boolean;
      content?: string;
      citations?: string[];
      toolCalls?: ToolCallItem[];
      swarmAgents?: SwarmSubAgent[];
      reasoningSteps?: ReasoningStep[];
      reasoningSummary?: string;
      thoughtProcess?: string;
      thinkingSeconds?: number;
      approval?: ChatMessage['approval'];
      usedModel?: string;
      suggestedTitle?: string;
      tokenUsage?: TokenUsageSummary;
    }) => {
      if (!liveData.content) return;
      liveSwapped = true;
      serverTokenUsage = liveData.tokenUsage ?? null;
      serverUsedModel = liveData.usedModel;
      const liveText = liveData.content;
      targetWords = liveText.split(' ');
      const updatedArtifact =
        wantsCanvas && planned.artifact
          ? buildUpdatedLiveArtifact({
              plannedArtifact: planned.artifact,
              liveText,
              existingArtifact: activeArtifactCtx
                ? {
                    ...planned.artifact,
                    ...activeArtifactCtx,
                    updatedAt: 'Just now',
                  }
                : null,
              promptText,
            })
          : null;

      const liveCitations = Array.isArray(liveData.citations)
        ? liveData.citations
        : [];
      const liveTools = Array.isArray(liveData.toolCalls) ? liveData.toolCalls : [];
      const liveSwarm = Array.isArray(liveData.swarmAgents)
        ? liveData.swarmAgents
        : undefined;
      const liveReasoningSteps = Array.isArray(liveData.reasoningSteps)
        ? liveData.reasoningSteps
        : undefined;

      const resolvedUniqueTitle =
        needsTitleGeneration && liveData.suggestedTitle?.trim()
          ? ensureUniqueChatTitle(
              liveData.suggestedTitle,
              recentTasksRef.current,
              conversationTaskId,
              promptText
            )
          : needsTitleGeneration && updatedArtifact
          ? ensureUniqueChatTitle(
              updatedArtifact.title,
              recentTasksRef.current,
              conversationTaskId,
              promptText
            )
          : undefined;

      const finishImmediately = hasLiveTextDeltas;

      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === streamingMsg.id
            ? {
                ...m,
                content: finishImmediately
                  ? liveText
                  : m.isStreaming
                  ? m.content
                  : liveText,
                isStreaming: finishImmediately ? false : m.isStreaming,
                citations: liveCitations,
                toolCalls: liveTools,
                swarmAgents: liveSwarm ?? m.swarmAgents,
                reasoningSteps: liveReasoningSteps ?? m.reasoningSteps,
                reasoningSummary: liveData.reasoningSummary ?? m.reasoningSummary,
                thoughtProcess: liveData.thoughtProcess ?? m.thoughtProcess,
                thinkingSeconds:
                  typeof liveData.thinkingSeconds === 'number'
                    ? liveData.thinkingSeconds
                    : m.thinkingSeconds,
                approval: liveData.approval ?? undefined,
                artifactId: updatedArtifact?.id,
              }
            : m
        ),
        activeTask: advanceTaskStep(
          {
            ...prev.activeTask,
            title:
              resolvedUniqueTitle
                ? resolvedUniqueTitle
                : existingNamedTitle
                ? existingNamedTitle
                : prev.activeTask.title &&
                  prev.activeTask.title !== 'Orbit agent ready'
                ? prev.activeTask.title
                : updatedArtifact
                ? updatedArtifact.title
                : prev.activeTask.title,
            sourcesCount: Math.max(resolvedSources.length, liveCitations.length),
            requiresReview: Boolean(liveData.approval),
            toolCalls: liveTools,
            swarmAgents: liveSwarm ?? prev.activeTask.swarmAgents,
          },
          finishImmediately ? 3 : 2
        ),
        ...(updatedArtifact
          ? {
              artifactsById: {
                ...prev.artifactsById,
                [updatedArtifact.id]: updatedArtifact,
              },
              activeArtifact: updatedArtifact,
            }
          : {}),
        ...(finishImmediately && wantsCanvas
          ? {
              canvasMode: true,
              workspaceLayout:
                prev.workspaceLayout === 'canvas' ? ('canvas' as const) : ('split' as const),
              rightPaneMode: 'artifact' as const,
            }
          : switchCanvasNow
          ? {
              canvasMode: true,
              workspaceLayout:
                prev.workspaceLayout === 'canvas' ? ('canvas' as const) : ('split' as const),
              rightPaneMode: 'artifact' as const,
            }
          : {}),
      }));

      if (resolvedUniqueTitle) {
        const nextShortTitle = deriveWorkspaceTabTitle(resolvedUniqueTitle, promptText);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === targetTabId && t.view === 'tasks' && !t.customTitle
              ? { ...t, title: nextShortTitle }
              : t
          )
        );
        setRecentTasks((prev) =>
          prev.map((item) =>
            item.id === conversationTaskId
              ? { ...item, title: resolvedUniqueTitle }
              : item
          )
        );
      }

      clearTabTimers(targetTabId);
      if (finishImmediately) {
        finalizeCompletedRun(liveText.trim());
      } else {
        beginStreaming();
      }
    };

    const isDesignImageTurn = planned.artifact?.kind === 'image';

    if (geminiActive && isDesignImageTurn) {
      stepTimersByTabRef.current[targetTabId] = [];
      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        canvasMode: true,
        workspaceLayout: prev.workspaceLayout === 'canvas' ? 'canvas' : 'split',
        rightPaneMode: 'artifact',
        messages: prev.messages.map((m) =>
          m.id === streamingMsg.id
            ? {
                ...m,
                reasoningSteps: [
                  {
                    id: 'rs-design-1',
                    label: 'Design View · Generating artwork',
                    detail: `Composing ${requestedAspectRatio} vector & raster design in Canvas`,
                    status: 'running',
                    subSteps: [
                      {
                        id: 'sub-design-1',
                        text:
                          effectiveExistingArtifact?.kind === 'image'
                            ? 'Applying spatial edits to active Design View canvas'
                            : 'Rendering structured design layers in Gemini Design View',
                        toolLabel: 'Design View · Generating artwork',
                        toolKind: 'image',
                      },
                    ],
                  },
                ],
              }
            : m
        ),
      }));

      try {
        const isEditOnExistingImage = Boolean(
          effectiveExistingArtifact?.kind === 'image' &&
            (effectiveExistingArtifact.imageUrl || effectiveExistingArtifact.svgContent)
        );
        const refImgDoc = attachedDocuments.find(
          (doc) => doc.mimeType?.startsWith('image/') && doc.base64Data
        );
        const referenceImageDataUrl = refImgDoc
          ? `data:${refImgDoc.mimeType};base64,${refImgDoc.base64Data}`
          : undefined;

        const endpoint = isEditOnExistingImage ? '/api/image/edit' : '/api/image/generate';
        const requestBody = isEditOnExistingImage
          ? {
              prompt: options?.skill
                ? composePromptWithActiveSkill(promptText, options.skill)
                : promptText,
              aspectRatio: requestedAspectRatio,
              primaryImageDataUrl: effectiveExistingArtifact?.imageUrl,
              currentSvgContent: effectiveExistingArtifact?.svgContent,
              secondaryImageDataUrl: referenceImageDataUrl,
              marks: effectiveExistingArtifact?.marks,
              title: effectiveExistingArtifact?.title,
            }
          : {
              prompt: options?.skill
                ? composePromptWithActiveSkill(promptText, options.skill)
                : promptText,
              aspectRatio: requestedAspectRatio,
              referenceImageDataUrl,
            };

        const imgRes = await fetch(endpoint, {
          method: 'POST',
          signal: abortController.signal,
          headers: {
            'Content-Type': 'application/json',
            ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
          },
          body: JSON.stringify(requestBody),
        });

        if (abortController.signal.aborted) return;

        const imgData = (await imgRes.json().catch(() => null)) as {
          ok?: boolean;
          title?: string;
          caption?: string;
          svgContent?: string;
          usedModel?: string;
          tokenUsage?: TokenUsageSummary;
          error?: string;
        } | null;

        if (!imgRes.ok || !imgData?.ok || !imgData.svgContent) {
          failRun(imgData?.error || `Design View returned HTTP ${imgRes.status}`);
          return;
        }

        const pngDataUrl = await svgToPngDataUrl(imgData.svgContent, requestedAspectRatio, 1);
        if (abortController.signal.aborted) return;

        const resolvedImageTitle = ensureUniqueChatTitle(
          options?.preferredTitle || imgData.title || establishedTitle,
          recentTasksRef.current,
          conversationTaskId,
          promptText
        );
        const captionText =
          imgData.caption?.trim() ||
          `Generated **${resolvedImageTitle}** (${requestedAspectRatio}) in **Design View**. You can drop numbered **Mark** pins, paint **Mask** regions, add **Text** overlays, upscale to **2K/4K**, or remove the background directly on Canvas.`;

        const nextArtifactBase: ArtifactItem = {
          id: isEditOnExistingImage && effectiveExistingArtifact
            ? effectiveExistingArtifact.id
            : planned.artifact!.id,
          title: resolvedImageTitle,
          kind: 'image',
          version: (effectiveExistingArtifact?.version ?? 0) + 1,
          updatedAt: 'Generated in Design View',
          content: captionText,
          imageUrl: pngDataUrl,
          mimeType: 'image/png',
          aspectRatio: requestedAspectRatio,
          imageSize: '1K',
          imageModel: imgData.usedModel,
          svgContent: imgData.svgContent,
          marks: isEditOnExistingImage ? effectiveExistingArtifact?.marks : undefined,
          textLayers: isEditOnExistingImage ? effectiveExistingArtifact?.textLayers : undefined,
        };
        const finishedImageArtifact = recordArtifactVersionSnapshot(
          effectiveExistingArtifact,
          nextArtifactBase
        );
        void saveArtifactImagePayloads([finishedImageArtifact]);

        serverTokenUsage = imgData.tokenUsage ?? null;
        serverUsedModel = imgData.usedModel;

        const completedSteps: ReasoningStep[] = [
          {
            id: 'rs-design-1',
            label: 'Design View · Generating artwork',
            detail: `Rendered ${requestedAspectRatio} layered design`,
            status: 'completed',
            subSteps: [
              {
                id: 'sub-design-1',
                text: `Generated vector & raster artwork (${requestedAspectRatio})`,
                toolLabel: 'Design View · Generating artwork',
                toolKind: 'image',
              },
            ],
          },
        ];

        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          sessionDirty: true,
          messages: prev.messages.map((m) =>
            m.id === streamingMsg.id
              ? {
                  ...m,
                  content: captionText,
                  isStreaming: false,
                  artifactId: finishedImageArtifact.id,
                  reasoningSteps: completedSteps,
                }
              : m
          ),
          activeTask: advanceTaskStep(
            {
              ...prev.activeTask,
              title: resolvedImageTitle,
              sourcesCount: resolvedSources.length,
              outputSummary: captionText,
            },
            3
          ),
          artifactsById: {
            ...prev.artifactsById,
            [finishedImageArtifact.id]: finishedImageArtifact,
          },
          activeArtifact: finishedImageArtifact,
          canvasMode: true,
          workspaceLayout:
            prev.workspaceLayout === 'canvas' ? ('canvas' as const) : ('split' as const),
          rightPaneMode: 'artifact',
        }));

        const nextShortTitle = deriveWorkspaceTabTitle(resolvedImageTitle, promptText);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === targetTabId && t.view === 'tasks' && !t.customTitle
              ? { ...t, title: nextShortTitle }
              : t
          )
        );
        setRecentTasks((prev) =>
          prev.map((item) =>
            item.id === conversationTaskId
              ? {
                  ...item,
                  title: resolvedImageTitle,
                  status: 'Completed',
                  outputSummary: captionText,
                  artifact: finishedImageArtifact,
                }
              : item
          )
        );

        clearTabTimers(targetTabId);
        finalizeCompletedRun(captionText);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        failRun(err instanceof Error ? err.message : 'Design View request failed.');
        return;
      }
    }

    if (!geminiActive) {
      const preStreamTimer = window.setTimeout(beginStreaming, 480);
      const t1 = window.setTimeout(() => {
        if (!pausedByTabRef.current[targetTabId]) {
          updateTabSession(targetTabId, (prev) => ({
            ...prev,
            activeTask: advanceTaskStep(prev.activeTask, 1),
          }));
        }
      }, 350);
      const t2 = window.setTimeout(() => {
        if (!pausedByTabRef.current[targetTabId]) {
          updateTabSession(targetTabId, (prev) => ({
            ...prev,
            activeTask: advanceTaskStep(prev.activeTask, 2),
          }));
        }
      }, 750);
      stepTimersByTabRef.current[targetTabId] = [preStreamTimer, t1, t2];
    } else {
      stepTimersByTabRef.current[targetTabId] = [];
    }

    try {
      const r = await fetch('/api/agent/run', {
        method: 'POST',
        signal: abortController.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson, application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({
          stream: true,
          prompt: options?.skill
            ? composePromptWithActiveSkill(promptText, options.skill)
            : promptText,
          mode: tabSnap.agentMode,
          responseTone,
          useTaskHistory: useHistory,
          recentTasksContext,
          history: historyPayload,
          activeArtifact: activeArtifactCtx,
          attachedSources: resolvedSources,
          attachedDocuments,
          connectedApps: connectedAppNames,
          webSearchEnabled,
          confirmExternalActions: privacySettings.confirmExternalActions,
          canvasRequested: wantsCanvas,
          engineRoutingPreference: engineSettings.routingPreference,
          needsTitleGeneration,
          existingTaskTitles: recentTasksRef.current.map((t) => t.title),
        }),
      });

      if (abortController.signal.aborted) return;

      if (!r.ok) {
        const errBody = (await r.json().catch(() => null)) as { error?: string } | null;
        failRun(errBody?.error || `Server returned HTTP ${r.status}`);
        return;
      }

      const contentType = r.headers.get('content-type') || '';
      if (contentType.includes('application/x-ndjson') && r.body) {
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let receivedTerminalEvent = false;

        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line) return;
          let event: {
            type?: string;
            reasoningSteps?: ReasoningStep[];
            swarmAgents?: SwarmSubAgent[];
            toolCalls?: ToolCallItem[];
            delta?: string;
            payload?: Record<string, unknown>;
            error?: string;
          };
          try {
            event = JSON.parse(line);
          } catch {
            return;
          }

          if (event.type === 'reasoning_update' && Array.isArray(event.reasoningSteps)) {
            updateTabSession(targetTabId, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === streamingMsg.id
                  ? { ...m, reasoningSteps: event.reasoningSteps }
                  : m
              ),
              activeTask: advanceTaskStep(prev.activeTask, 1),
            }));
          } else if (event.type === 'swarm_update' && Array.isArray(event.swarmAgents)) {
            updateTabSession(targetTabId, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === streamingMsg.id
                  ? { ...m, swarmAgents: event.swarmAgents }
                  : m
              ),
              activeTask: {
                ...prev.activeTask,
                swarmAgents: event.swarmAgents,
              },
            }));
          } else if (event.type === 'tool_call' && Array.isArray(event.toolCalls)) {
            updateTabSession(targetTabId, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === streamingMsg.id ? { ...m, toolCalls: event.toolCalls } : m
              ),
              activeTask: {
                ...prev.activeTask,
                toolCalls: event.toolCalls,
              },
            }));
          } else if (
            event.type === 'text_delta' &&
            typeof event.delta === 'string' &&
            event.delta.length > 0
          ) {
            hasLiveTextDeltas = true;
            liveTextBuffer += event.delta;
            updateTabSession(targetTabId, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === streamingMsg.id
                  ? { ...m, content: liveTextBuffer, isStreaming: true }
                  : m
              ),
              activeTask: advanceTaskStep(prev.activeTask, 2),
            }));
          } else if (event.type === 'result' && event.payload) {
            receivedTerminalEvent = true;
            applyLiveResult(event.payload as Parameters<typeof applyLiveResult>[0]);
          } else if (event.type === 'error') {
            receivedTerminalEvent = true;
            failRun(event.error || 'Gemini execution error');
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newlineIdx = buffer.indexOf('\n');
          while (newlineIdx !== -1) {
            processLine(buffer.slice(0, newlineIdx));
            buffer = buffer.slice(newlineIdx + 1);
            newlineIdx = buffer.indexOf('\n');
          }
        }
        if (buffer.trim()) {
          processLine(buffer);
        }

        if (!receivedTerminalEvent && !streamAbortedWithError && !abortController.signal.aborted) {
          failRun('Connection ended before receiving a final response.');
        }
        return;
      }

      const liveData = (await r.json().catch(() => null)) as {
        live?: boolean;
        fallback?: boolean;
        error?: string;
        content?: string;
        citations?: string[];
        toolCalls?: ToolCallItem[];
        swarmAgents?: SwarmSubAgent[];
        reasoningSteps?: ReasoningStep[];
        reasoningSummary?: string;
        thoughtProcess?: string;
        thinkingSeconds?: number;
        approval?: ChatMessage['approval'];
      } | null;

      if (liveData?.live && liveData.content) {
        applyLiveResult(liveData);
        return;
      }

      if (liveData?.fallback && !liveData?.error) {
        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === streamingMsg.id
              ? {
                  ...m,
                  toolCalls: planned.assistantMessage.toolCalls,
                  thinkingSeconds: planned.assistantMessage.thinkingSeconds,
                  citations: planned.assistantMessage.citations,
                  reasoningSummary: planned.assistantMessage.reasoningSummary,
                  reasoningSteps: planned.assistantMessage.reasoningSteps,
                  swarmAgents: planned.assistantMessage.swarmAgents,
                  approval: planned.assistantMessage.approval,
                }
              : m
          ),
          activeTask: planned.activeTask,
        }));
        clearTabTimers(targetTabId);
        beginStreaming();
        return;
      }

      failRun(liveData?.error || 'Gemini did not return a valid response.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      if (!geminiActive) {
        clearTabTimers(targetTabId);
        beginStreaming();
      } else {
        failRun(
          err instanceof Error
            ? err.message
            : 'Unable to reach the Orbit agent endpoint.'
        );
      }
    }
  };

  const settleInterruptedTaskInHistory = (
    tabId: string,
    finalStatus: 'Stopped' | 'Completed' = 'Stopped'
  ) => {
    const snap = sessionsRef.current[tabId];
    if (!snap || !snap.activeRecentTaskId || snap.messages.length === 0) return;
    const wasInterruptedRun = Boolean(
      runningByTabRef.current[tabId] || snap.messages.some((m) => m.isStreaming)
    );
    if (!wasInterruptedRun) return;

    const settledMessages = finalizeInterruptedSessionMessages(snap.messages);
    const settledTask: ActiveWorkspaceTask = snap.activeTask;

    setRecentTasks((prev) =>
      upsertRecentTaskFromSession(prev, {
        activeRecentTaskId: snap.activeRecentTaskId,
        messages: settledMessages,
        artifactsById: snap.artifactsById,
        activeArtifact: snap.activeArtifact,
        activeTask: settledTask,
        mode: snap.agentMode,
        status: finalStatus,
      }).recentTasks
    );
  };

  const handleNewTask = () => {
    settleInterruptedTaskInHistory(activeTabId, 'Stopped');
    clearTabTimers(activeTabId);
    abortByTabRef.current[activeTabId]?.abort();
    abortByTabRef.current[activeTabId] = null;
    pausedByTabRef.current[activeTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [activeTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [activeTabId]: false }));
    updateTabSession(activeTabId, (prev) => createEmptyTabSession(prev.agentMode));
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId ? { ...t, view: 'tasks', title: 'Orbit' } : t
      )
    );
    setMobileNavOpen(false);
  };

  const dispatchPromptImmediately = (
    promptText: string,
    sources: string[],
    targetTabId: string,
    modeOverride?: AgentMode,
    activeSkill?: WorkspaceSkill | null
  ) => {
    updateTabSession(targetTabId, (s) => ({
      ...s,
      promptValue: '',
      attachedFiles: [],
      activeSkillId: null,
      ...(modeOverride ? { agentMode: modeOverride } : {}),
    }));
    void startStreamingTurn(promptText, sources, true, undefined, {
      tabId: targetTabId,
      skill: activeSkill,
    });
  };

  const applySteerInstruction = (instruction: string, targetTabId: string) => {
    const clean = instruction.trim();
    if (!clean) return;

    const currentSnap = sessionsRef.current[targetTabId] ?? createEmptyTabSession();
    const lastUserMsg = [...currentSnap.messages]
      .reverse()
      .find((m) => m.role === 'user');
    const inheritedSources =
      currentSnap.attachedFiles.length > 0
        ? [...currentSnap.attachedFiles]
        : [...(lastUserMsg?.attachedSources ?? [])];

    // Abort any live /api/agent/run stream and clear active timers before redirecting
    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    abortByTabRef.current[targetTabId] = null;
    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));

    const steerMsg: ChatMessage = {
      id: `msg-steer-${Date.now()}`,
      role: 'system-steer',
      content: clean,
      timestamp: 'Just now',
    };

    updateTabSession(targetTabId, (prev) => {
      const cleanedMessages: ChatMessage[] = [];
      for (const m of prev.messages) {
        if (m.isStreaming) {
          if (m.content.trim().length > 0) {
            cleanedMessages.push({
              ...m,
              isStreaming: false,
              content: `${m.content.trimEnd()} [redirected]`,
              reasoningSteps: (m.reasoningSteps ?? []).map((s) =>
                s.status === 'running' ? { ...s, status: 'skipped' as const } : s
              ),
              swarmAgents: m.swarmAgents?.map((a) =>
                a.status === 'working'
                  ? { ...a, status: 'completed' as const, currentActivity: 'Redirected' }
                  : a
              ),
            });
          }
        } else {
          cleanedMessages.push(m);
        }
      }

      let nextArtifact = prev.activeArtifact;
      let nextArtifactsById = prev.artifactsById;
      if (prev.activeArtifact && integrationsStatus?.geminiConfigured === false) {
        const updated = reviseArtifactContent(prev.activeArtifact, clean);
        nextArtifact = updated;
        nextArtifactsById = { ...prev.artifactsById, [updated.id]: updated };
      }

      return {
        ...prev,
        sessionDirty: true,
        promptValue: '',
        messages: [...cleanedMessages, steerMsg],
        activeArtifact: nextArtifact,
        artifactsById: nextArtifactsById,
      };
    });

    pushToast('Redirecting live run', clean);
    void startStreamingTurn(clean, inheritedSources, false, undefined, {
      tabId: targetTabId,
    });
  };

  const handleRunTask = (
    overridePrompt?: string,
    options?: { mode?: AgentMode; sources?: string[] }
  ) => {
    const rawPrompt = (overridePrompt ?? promptValue).trim();
    if (!rawPrompt) return;
    const sources = options?.sources ? [...options.sources] : [...attachedFiles];
    const activeSkill = currentSession.activeSkillId
      ? skillsRef.current.find((s) => s.id === currentSession.activeSkillId) ?? null
      : null;

    if (options?.mode) {
      updateTabSession(activeTabId, (s) => ({ ...s, agentMode: options.mode! }));
    }

    dispatchPromptImmediately(rawPrompt, sources, activeTabId, options?.mode, activeSkill);
  };

  const handleSteerRun = (instruction: string) => {
    const clean = instruction.trim();
    if (!clean) return;
    applySteerInstruction(clean, activeTabId);
  };

  const handleReviseArtifact = async (instruction: string) => {
    const targetTabId = activeTabId;
    const tabSnap = sessionsRef.current[targetTabId] ?? createEmptyTabSession();
    const targetArtifact = tabSnap.activeArtifact;
    const clean = instruction.trim();
    if (!targetArtifact || !clean || revisingByTab[targetTabId]) return;
    updateTabSession(targetTabId, (s) => ({ ...s, sessionDirty: true }));

    if (integrationsStatus?.geminiConfigured === false) {
      const updated = recordArtifactVersionSnapshot(
        targetArtifact,
        reviseArtifactContent(targetArtifact, clean)
      );
      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        activeArtifact: updated,
        artifactsById: { ...prev.artifactsById, [updated.id]: updated },
      }));
      pushToast('Artifact updated', clean);
      return;
    }

    setRevisingByTab((prev) => ({ ...prev, [targetTabId]: true }));
    try {
      const res = await fetch('/api/artifact/revise', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({
          instruction: clean,
          artifact: {
            id: targetArtifact.id,
            title: targetArtifact.title,
            kind: targetArtifact.kind,
            version: targetArtifact.version,
            content: targetArtifact.content,
            slides: targetArtifact.slides,
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        live?: boolean;
        fallback?: boolean;
        content?: string;
        error?: string;
      } | null;

      if (res.ok && data?.live && data.content) {
        const revised = buildUpdatedLiveArtifact({
          plannedArtifact: {
            ...targetArtifact,
            version: targetArtifact.version + 1,
            updatedAt: 'Just now',
          },
          liveText: data.content,
          existingArtifact: targetArtifact,
          promptText: clean,
        });
        const finalArtifact: ArtifactItem = {
          ...revised,
          id: targetArtifact.id,
          title: targetArtifact.title,
          version: targetArtifact.version + 1,
          updatedAt: 'Just now',
        };
        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          activeArtifact: finalArtifact,
          artifactsById: { ...prev.artifactsById, [finalArtifact.id]: finalArtifact },
        }));
        pushToast('Artifact revised with Gemini', clean);
        return;
      }

      if (data?.fallback && !data?.error) {
        const updated = recordArtifactVersionSnapshot(
          targetArtifact,
          reviseArtifactContent(targetArtifact, clean)
        );
        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          activeArtifact: updated,
          artifactsById: { ...prev.artifactsById, [updated.id]: updated },
        }));
        pushToast('Artifact updated', clean);
        return;
      }

      pushToast(
        'Artifact revision failed',
        data?.error || `Server returned HTTP ${res.status}`
      );
    } catch (err) {
      pushToast(
        'Artifact revision failed',
        err instanceof Error ? err.message : 'Unable to reach revision endpoint'
      );
    } finally {
      setRevisingByTab((prev) => ({ ...prev, [targetTabId]: false }));
    }
  };

  const handleImageReviseArtifact = async (payload: ImageEditSubmitPayload) => {
    const targetTabId = activeTabIdRef.current;
    const tabSnap = sessionsRef.current[targetTabId] ?? createEmptyTabSession();
    const targetArtifact = tabSnap.activeArtifact;
    const clean = payload.instruction.trim();
    if (!targetArtifact || !clean || revisingByTab[targetTabId]) return;

    const engineSettings = loadEngineSettings();
    if (
      tokenStateRef.current.balance <= 0 &&
      engineSettings.routingPreference !== 'prefer_local'
    ) {
      pushToast(
        'Workspace tokens depleted',
        'Top up tokens in Settings → Orbit Engine & Tokens',
        'warning'
      );
      setSettingsTab('engine');
      navigateToView('settings', targetTabId);
      return;
    }

    setRevisingByTab((prev) => ({ ...prev, [targetTabId]: true }));
    try {
      const res = await fetch('/api/image/edit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({
          prompt: clean,
          aspectRatio: payload.aspectRatio,
          primaryImageDataUrl: targetArtifact.imageUrl,
          currentSvgContent: targetArtifact.svgContent,
          secondaryImageDataUrl: payload.secondaryImageUrl,
          maskDataUrl: payload.maskDataUrl,
          marks: payload.marks,
          title: targetArtifact.title,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        title?: string;
        caption?: string;
        svgContent?: string;
        usedModel?: string;
        tokenUsage?: TokenUsageSummary;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok || !data.svgContent) {
        pushToast(
          'Design edit failed',
          data?.error || `Server returned HTTP ${res.status}`,
          'error'
        );
        return;
      }

      const nextPngUrl = await svgToPngDataUrl(data.svgContent, payload.aspectRatio, 1);
      const revisedArtifact = recordArtifactVersionSnapshot(targetArtifact, {
        ...targetArtifact,
        title: data.title || targetArtifact.title,
        kind: 'image',
        version: targetArtifact.version + 1,
        updatedAt: 'Updated in Design View',
        content: data.caption || targetArtifact.content,
        imageUrl: nextPngUrl,
        mimeType: 'image/png',
        aspectRatio: payload.aspectRatio,
        imageSize: '1K',
        imageModel: data.usedModel,
        svgContent: data.svgContent,
        marks: payload.marks,
        maskDataUrl: undefined,
        secondaryImageUrl: payload.secondaryImageUrl ?? targetArtifact.secondaryImageUrl,
      });

      void saveArtifactImagePayloads([revisedArtifact]);

      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        sessionDirty: true,
        activeArtifact: revisedArtifact,
        artifactsById: {
          ...prev.artifactsById,
          [revisedArtifact.id]: revisedArtifact,
        },
      }));

      if (data.tokenUsage) {
        setTokenState((prev) =>
          applyTokenDeduction(prev, {
            usage: data.tokenUsage!,
            taskId: tabSnap.activeRecentTaskId ?? targetArtifact.id,
            taskTitle: `${revisedArtifact.title} (Edit)`,
            mode: tabSnap.agentMode,
          })
        );
      }

      pushToast('Design updated in Canvas', clean.slice(0, 72));
    } catch (err) {
      pushToast(
        'Design edit failed',
        err instanceof Error ? err.message : 'Unable to reach image edit endpoint',
        'error'
      );
    } finally {
      setRevisingByTab((prev) => ({ ...prev, [targetTabId]: false }));
    }
  };

  const handleStartDesignStarter = (
    starterPrompt: string,
    aspectRatio?: ImageAspectRatio,
    suggestedTitle?: string
  ) => {
    const targetTabId = activeTabIdRef.current;
    const sources = [...(sessionsRef.current[targetTabId]?.attachedFiles ?? [])];
    updateTabSession(targetTabId, (s) => ({
      ...s,
      promptValue: '',
      attachedFiles: [],
      canvasMode: true,
      workspaceLayout: s.workspaceLayout === 'canvas' ? 'canvas' : 'split',
    }));
    void startStreamingTurn(starterPrompt, sources, true, undefined, {
      tabId: targetTabId,
      preferredAspectRatio: aspectRatio,
      preferredTitle: suggestedTitle,
    });
  };

  const handleOpenLibraryImageInCanvas = (file: LibraryFile) => {
    const targetTabId = activeTabIdRef.current;
    const imageUrl = file.base64Data
      ? `data:${file.mimeType || 'image/png'};base64,${file.base64Data}`
      : file.mimeType === 'image/svg+xml' && file.content?.includes('<svg')
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.content)}`
      : undefined;
    if (!imageUrl) return;

    const cleanTitle = processWorkspaceTitle(
      file.name.replace(/\.[a-z0-9]+$/i, ''),
      { maxLength: 42 }
    );
    const artId = `art-lib-${Date.now()}`;
    const art: ArtifactItem = recordArtifactVersionSnapshot(null, {
      id: artId,
      title: cleanTitle || 'Library Image',
      kind: 'image',
      version: 1,
      updatedAt: 'Opened in Design View',
      content: `Opened **${file.name}** in **Design View** for spatial markup, mask edits, text overlays, or HD upscaling.`,
      imageUrl,
      mimeType: file.mimeType || 'image/png',
      aspectRatio: '1:1',
      imageSize: '1K',
      svgContent:
        file.mimeType === 'image/svg+xml' && file.content?.includes('<svg')
          ? file.content
          : undefined,
    });
    void saveArtifactImagePayloads([art]);

    const openMsg: ChatMessage = {
      id: `msg-img-${Date.now()}`,
      role: 'assistant',
      content: `Opened **${file.name}** in Design View. Use **Mark**, **Mask**, **Text**, or **HD Upscale** in Canvas to iterate visually.`,
      timestamp: 'Just now',
      artifactId: art.id,
      attachedSources: [file.name],
    };

    const nextSession: TabSessionState = {
      ...createEmptyTabSession('agent'),
      sessionDirty: false,
      messages: [openMsg],
      artifactsById: { [art.id]: art },
      activeArtifact: art,
      canvasMode: true,
      workspaceLayout: 'split',
      rightPaneMode: 'artifact',
      activeTask: {
        ...INITIAL_ACTIVE_TASK,
        id: `task-img-${Date.now()}`,
        title: art.title,
        category: 'Design View',
        sourcesCount: 1,
        requiresReview: false,
        outputSummary: openMsg.content,
        steps: INITIAL_ACTIVE_TASK.steps.map((s) => ({ ...s, status: 'completed' })),
      },
    };
    updateTabSession(targetTabId, () => nextSession);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId
          ? { ...t, view: 'tasks', title: deriveWorkspaceTabTitle(art.title) }
          : t
      )
    );
    pushToast('Opened image in Design View', file.name);
  };

  const handleTogglePause = () => {
    const next = !pausedByTabRef.current[activeTabId];
    pausedByTabRef.current[activeTabId] = next;
    setPausedByTab((prev) => ({ ...prev, [activeTabId]: next }));
    pushToast(next ? 'Agent paused' : 'Agent resumed');
  };

  const handleStopRun = () => {
    const targetTabId = activeTabId;
    settleInterruptedTaskInHistory(targetTabId, 'Stopped');
    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    abortByTabRef.current[targetTabId] = null;
    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
    updateTabSession(targetTabId, (prev) => ({
      ...prev,
      sessionDirty: true,
      messages: finalizeInterruptedSessionMessages(prev.messages),
      activeTask: { ...prev.activeTask, statusLabel: 'Stopped' },
    }));
    pushToast('Agent run stopped', undefined, 'warning');
  };

  const handleEditAssistantMessage = (messageId: string, nextContent: string) => {
    const targetTabId = activeTabId;
    const clean = nextContent.trim();
    if (!clean) return;
    updateTabSession(targetTabId, (prev) => {
      const assistantMessages = prev.messages.filter((m) => m.role === 'assistant');
      const isLatestAssistant = assistantMessages[assistantMessages.length - 1]?.id === messageId;
      return {
        ...prev,
        sessionDirty: true,
        messages: prev.messages.map((m) =>
          m.id === messageId ? { ...m, content: clean } : m
        ),
        activeTask: isLatestAssistant
          ? { ...prev.activeTask, outputSummary: clean.slice(0, 240) }
          : prev.activeTask,
      };
    });
    pushToast('Response updated');
  };

  const handleRenameRecentTask = (taskId: string, nextTitle: string) => {
    const cleaned = processWorkspaceTitle(nextTitle, { maxLength: 48 });
    setRecentTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, title: cleaned } : t))
    );
    const matchingTabIds = findTabIdsWithActiveTask(sessionsRef.current, taskId);
    for (const tid of matchingTabIds) {
      updateTabSession(tid, (prev) => ({
        ...prev,
        activeTask: { ...prev.activeTask, title: cleaned },
      }));
    }
    if (matchingTabIds.length > 0) {
      const affected = new Set(matchingTabIds);
      const shortTabTitle = deriveWorkspaceTabTitle(cleaned);
      setTabs((prev) =>
        prev.map((t) =>
          affected.has(t.id) && t.view === 'tasks' && !t.customTitle
            ? { ...t, title: shortTabTitle }
            : t
        )
      );
    }
    pushToast('Task renamed', cleaned);
  };

  const handleDeleteRecentTask = (taskId: string) => {
    const matchingTabIds = findTabIdsWithActiveTask(sessionsRef.current, taskId);
    for (const tid of matchingTabIds) {
      clearTabTimers(tid);
      abortByTabRef.current[tid]?.abort();
      abortByTabRef.current[tid] = null;
      pausedByTabRef.current[tid] = false;
      setPausedByTab((prev) => ({ ...prev, [tid]: false }));
      setRunningByTab((prev) => ({ ...prev, [tid]: false }));
      updateTabSession(tid, (prev) => createEmptyTabSession(prev.agentMode));
    }
    if (matchingTabIds.length > 0) {
      const affectedSet = new Set(matchingTabIds);
      setTabs((prev) =>
        prev.map((t) =>
          affectedSet.has(t.id) && t.view === 'tasks'
            ? { ...t, title: 'Orbit', customTitle: undefined }
            : t
        )
      );
    }
    setRecentTasks((prev) => prev.filter((t) => t.id !== taskId));
    pushToast('Removed task from history');
  };

  const handleSelectRecentTask = (task: RecentTask) => {
    const targetTabId = activeTabIdRef.current;
    const currentSnap = sessionsRef.current[targetTabId];

    if (currentSnap?.activeRecentTaskId === task.id) {
      setTabs((prev) =>
        prev.map((t) => (t.id === targetTabId ? { ...t, view: 'tasks' } : t))
      );
      setMobileNavOpen(false);
      return;
    }

    settleInterruptedTaskInHistory(targetTabId, 'Stopped');
    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    abortByTabRef.current[targetTabId] = null;
    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));

    const restored = restoreSessionFromRecentTask(task, privacySettings);
    const shortTitle = deriveWorkspaceTabTitle(task.title, task.prompt);
    const initialLayout: WorkspaceLayoutMode = restored.activeArtifact ? 'split' : 'chat';

    updateTabSession(targetTabId, (prev) => ({
      ...prev,
      promptValue: '',
      attachedFiles: [],
      sessionDirty: false,
      activeRecentTaskId: task.id,
      messages: restored.messages,
      artifactsById: restored.artifactsById,
      activeArtifact: restored.activeArtifact,
      activeTask: restored.activeTask,
      agentMode: restored.agentMode,
      canvasMode: Boolean(restored.activeArtifact),
      workspaceLayout: initialLayout,
      rightPaneMode: restored.rightPaneMode,
    }));
    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId
          ? {
              ...t,
              view: 'tasks',
              title: shortTitle,
              customTitle: undefined,
            }
          : t
      )
    );
    setMobileNavOpen(false);
  };

  const handleRefreshLibrary = async () => {
    setIsLibraryRefreshing(true);
    const minShimmer = new Promise((resolve) => window.setTimeout(resolve, 480));
    await Promise.allSettled([
      syncIntegrationsStatus(),
      syncSupabaseStatus(),
      minShimmer,
    ]);
    setIsLibraryRefreshing(false);
    pushToast('Library refreshed', `${libraryFiles.length} workspace files ready`);
  };

  const upsertUploadedFilesIntoLibrary = (uploaded: LibraryFile[]): LibraryFile[] => {
    const takenNames = libraryFilesRef.current.map((f) => f.name);
    const uniqueUploaded = uploaded.map((file) => {
      const uniqueName = buildUniqueUploadedFilename(file.name, takenNames);
      takenNames.push(uniqueName);
      return uniqueName === file.name ? file : { ...file, name: uniqueName };
    });
    void saveLibraryFilePayloads(uniqueUploaded);
    const nextSnapshot = [...uniqueUploaded, ...libraryFilesRef.current];
    libraryFilesRef.current = nextSnapshot;
    setLibraryFiles(nextSnapshot);
    return uniqueUploaded;
  };

  const handleRenameLibraryFile = (
    id: string,
    newName: string
  ): { ok: boolean; error?: string } => {
    const existing = libraryFilesRef.current.find((f) => f.id === id);
    const res = renameLibraryFile(libraryFilesRef.current, id, newName);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    libraryFilesRef.current = res.files;
    setLibraryFiles(res.files);
    void saveLibraryFilePayloads([res.renamedFile]);

    if (existing && existing.name !== res.renamedFile.name) {
      const oldName = existing.name;
      const nextName = res.renamedFile.name;
      setSessionsByTabId((prev) => {
        const next: Record<string, TabSessionState> = {};
        for (const [tid, sess] of Object.entries(prev)) {
          next[tid] = sess.attachedFiles.includes(oldName)
            ? {
                ...sess,
                attachedFiles: sess.attachedFiles.map((n) =>
                  n === oldName ? nextName : n
                ),
              }
            : sess;
        }
        sessionsRef.current = next;
        return next;
      });
    }
    pushToast('Renamed file', res.renamedFile.name);
    return { ok: true };
  };

  const handleDownloadLibraryFile = (file: LibraryFile) => {
    try {
      let blob: Blob;
      if (file.base64Data && !file.content) {
        const binary = atob(file.base64Data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        blob = new Blob([bytes], {
          type: file.mimeType || 'application/octet-stream',
        });
      } else {
        const textBody = file.content || file.summary || file.name;
        blob = new Blob([textBody], {
          type: file.mimeType || 'text/plain;charset=utf-8',
        });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      pushToast('Downloaded file', file.name);
    } catch {
      pushToast('Download failed', `Could not download ${file.name}`, 'error');
    }
  };

  const triggerAutomationsForEvent = async (
    eventType: AutomationEventType,
    context: {
      fileId?: string;
      fileName?: string;
      fileContent?: string;
      taskTitle?: string;
      taskSummary?: string;
      meetingTitle?: string;
      meetingNotes?: string;
      sharedTarget?: string;
    }
  ) => {
    const matchingRules = matchAutomationsForEvent(
      automationsRef.current,
      eventType
    );
    if (matchingRules.length === 0) return;

    try {
      const res = await fetch('/api/automations/event', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getCloudAuthHeaders(),
        },
        body: JSON.stringify({
          eventType,
          rules: automationsRef.current,
          context,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        results?: Array<{
          ruleId: string;
          trigger: string;
          action: string;
          executedAt: string;
          executedAtLabel: string;
          summary: string;
        }>;
        snapshot?: {
          runHistory?: AutomationRunLogEntry[];
        };
      } | null;

      if (!res.ok || !data?.ok || !Array.isArray(data.results) || data.results.length === 0) {
        return;
      }

      const byRuleId = new Map(data.results.map((r) => [r.ruleId, r]));
      setAutomations((prev) =>
        prev.map((rule) => {
          const hit = byRuleId.get(rule.id);
          if (!hit) return rule;
          return {
            ...rule,
            runCount: (rule.runCount ?? 0) + 1,
            lastRunAt: hit.executedAtLabel,
            lastRunAtIso: hit.executedAt,
            lastSummary: hit.summary,
          };
        })
      );

      if (data.snapshot?.runHistory) {
        data.snapshot.runHistory.forEach((e) =>
          seenServerRunIdsRef.current.add(e.id)
        );
        setSchedulerRunHistory(data.snapshot.runHistory);
      }

      if (eventType === 'file_added' && context.fileId) {
        const primarySummary = data.results[0]?.summary;
        if (primarySummary) {
          setLibraryFiles((prev) =>
            prev.map((f) =>
              f.id === context.fileId ? { ...f, summary: primarySummary } : f
            )
          );
        }
      }

      for (const item of data.results) {
        const targetLabel =
          context.fileName ||
          context.meetingTitle ||
          context.taskTitle ||
          'workspace event';
        pushToast(`Automation ran: ${item.action}`, `${targetLabel}`);
        pushNotification(
          `Automation "${item.action}" completed for ${targetLabel}`,
          {
            targetView: eventType === 'file_added' ? 'library' : 'automations',
          }
        );
      }
    } catch {
      // Non-blocking background automation
    }
  };

  const triggerFileAddedAutomations = async (uploadedFiles: LibraryFile[]) => {
    if (uploadedFiles.length === 0) return;
    for (const file of uploadedFiles.slice(0, 3)) {
      await triggerAutomationsForEvent('file_added', {
        fileId: file.id,
        fileName: file.name,
        fileContent: file.content || file.summary || '',
      });
    }
  };

  const handleShareTaskOrArtifact = (
    artifact?: ArtifactItem | null,
    target = 'Workspace link'
  ) => {
    const title = artifact?.title || activeTask.title || 'Workspace task';
    const summaryText =
      artifact?.content?.slice(0, 1200) ||
      activeTask.outputSummary ||
      messages
        .filter((m) => m.role === 'assistant')
        .slice(-1)[0]
        ?.content?.slice(0, 1200) ||
      title;

    if (target === 'Workspace link') {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard
          .writeText(`# ${title}\n\n${summaryText}`)
          .catch(() => undefined);
      }
      pushToast(`Shared "${title}"`, 'Summary copied and workspace event logged');
    }

    pushNotification(`Shared "${title}" via ${target}`, {
      targetView: 'automations',
    });

    void triggerAutomationsForEvent('task_shared', {
      taskTitle: title,
      taskSummary: summaryText,
      sharedTarget: target,
    });
  };

  const handleUploadLibraryFiles = async (fileList: FileList) => {
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return;

    const { accepted, rejected } = validateWorkspaceUploadFiles(rawFiles);
    if (rejected.length > 0) {
      const sample = rejected[0];
      const names = rejected.map((r) => r.name).join(', ');
      pushToast(
        rejected.length === 1
          ? `Blocked "${sample.name}"`
          : `Blocked ${rejected.length} unsupported files`,
        rejected.length === 1 ? sample.reason : `${names} — ${sample.reason}`,
        'error'
      );
    }
    if (accepted.length === 0) {
      return;
    }

    setIsLibraryRefreshing(true);
    const uploadPromise = (async () => {
      try {
        const newFiles = await Promise.all(
          accepted.map((f, idx) => readBrowserFileAsLibraryFile(f, idx))
        );
        const storedFiles = upsertUploadedFilesIntoLibrary(newFiles);
        const renamedCount = storedFiles.filter(
          (sf, idx) => sf.name !== newFiles[idx]?.name
        ).length;
        pushToast(
          `Added ${storedFiles.length} ${storedFiles.length === 1 ? 'file' : 'files'} to Library`,
          renamedCount > 0
            ? `Auto-renamed ${renamedCount} duplicate ${renamedCount === 1 ? 'filename' : 'filenames'}`
            : undefined
        );
        void triggerFileAddedAutomations(storedFiles);
      } finally {
        setIsLibraryRefreshing(false);
      }
    })();
    pendingUploadsRef.current.push(uploadPromise);
    try {
      await uploadPromise;
    } finally {
      pendingUploadsRef.current = pendingUploadsRef.current.filter(
        (p) => p !== uploadPromise
      );
    }
  };

  const handleUploadAndAttachFiles = async (fileList: FileList) => {
    const targetTabId = activeTabId;
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return;

    const { accepted, rejected } = validateWorkspaceUploadFiles(rawFiles);
    if (rejected.length > 0) {
      const sample = rejected[0];
      const names = rejected.map((r) => r.name).join(', ');
      pushToast(
        rejected.length === 1
          ? `Blocked "${sample.name}"`
          : `Blocked ${rejected.length} unsupported files`,
        rejected.length === 1 ? sample.reason : `${names} — ${sample.reason}`,
        'error'
      );
    }
    if (accepted.length === 0) {
      return;
    }

    const uploadPromise = (async () => {
      const parsedFiles = await Promise.all(
        accepted.map((f, idx) => readBrowserFileAsLibraryFile(f, idx))
      );
      const storedFiles = upsertUploadedFilesIntoLibrary(parsedFiles);
      const storedNames = storedFiles.map((f) => f.name);
      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        attachedFiles: Array.from(new Set([...prev.attachedFiles, ...storedNames])),
      }));
      pushToast(
        `Attached ${storedFiles.length} ${storedFiles.length === 1 ? 'file' : 'files'}`,
        storedNames.join(', ')
      );
      void triggerFileAddedAutomations(storedFiles);
    })();
    pendingUploadsRef.current.push(uploadPromise);
    try {
      await uploadPromise;
    } finally {
      pendingUploadsRef.current = pendingUploadsRef.current.filter(
        (p) => p !== uploadPromise
      );
    }
  };

  const handleSaveArtifactToLibrary = (artifact: ArtifactItem) => {
    if (artifact.kind === 'image' && (artifact.imageUrl || artifact.svgContent)) {
      void (async () => {
        try {
          const ratio = artifact.aspectRatio ?? '1:1';
          const baseSrc =
            artifact.imageUrl ||
            (artifact.svgContent
              ? await svgToPngDataUrl(artifact.svgContent, ratio, 1)
              : '');
          if (!baseSrc) return;
          const compositedUrl = await compositeDesignImageToDataUrl({
            imageUrl: baseSrc,
            textLayers: artifact.textLayers,
            format: 'png',
          });
          const base64Data = compositedUrl.replace(/^data:image\/[^;]+;base64,/, '');
          const approxBytes = Math.round((base64Data.length * 3) / 4);
          const filename = buildUniqueCanvasLibraryFilename(
            artifact.title,
            libraryFilesRef.current,
            '.png',
            'Design'
          );
          const saved: LibraryFile = {
            id: `file-art-${Date.now()}`,
            name: filename,
            typeLabel: 'PNG Image',
            extension: 'Other',
            addedDate: formatShortWorkspaceDate(),
            location: 'In workspace',
            sizeLabel: `${Math.max(1, Math.round(approxBytes / 1024))} KB`,
            summary: (artifact.content || `Design View artwork (${ratio})`).slice(0, 180),
            base64Data,
            mimeType: 'image/png',
          };
          void saveLibraryFilePayloads([saved]);
          setLibraryFiles((prev) => [saved, ...prev]);
          pushToast('Saved design image to Library', filename);
          pushNotification(`Saved "${filename}" to Library`, { targetView: 'library' });
        } catch {
          pushToast('Could not save image to Library', undefined, 'error');
        }
      })();
      return;
    }

    const filename = buildUniqueCanvasLibraryFilename(
      artifact.title,
      libraryFilesRef.current
    );
    const saved: LibraryFile = {
      id: `file-art-${Date.now()}`,
      name: filename,
      typeLabel: 'Markdown document',
      extension: 'Other',
      addedDate: formatShortWorkspaceDate(),
      location: 'In workspace',
      sizeLabel: `${Math.max(1, Math.round(artifact.content.length / 1024))} KB`,
      summary: artifact.content.slice(0, 180),
      content: artifact.content,
      mimeType: 'text/markdown',
    };
    void saveLibraryFilePayloads([saved]);
    setLibraryFiles((prev) => [saved, ...prev]);
    pushToast('Saved artifact to Library', filename);
    pushNotification(`Saved "${filename}" to Library`, { targetView: 'library' });
  };

  const handleRunScheduleNow = (item: ScheduleItem) => {
    const targetTabId = activeTabId;
    const nowIso = new Date().toISOString();
    setSchedules((prev) =>
      prev.map((s) =>
        s.id === item.id
          ? normalizeScheduleItem({ ...s, lastRunAt: 'Just now', lastRunAtIso: nowIso })
          : s
      )
    );
    navigateToView('tasks', targetTabId);

    const prompt =
      item.prompt?.trim() ||
      `Execute scheduled job "${item.title}". Cadence: ${item.cadence}. Analyze workspace files and synthesize key updates, deliverables, and recommendations.`;

    const titleLower = item.title.toLowerCase();
    const matchedFiles = libraryFilesRef.current.filter((f) => {
      const nameLower = f.name.toLowerCase();
      if (titleLower.includes('research') || titleLower.includes('market')) {
        return nameLower.includes('market') || nameLower.includes('customer');
      }
      if (titleLower.includes('roadmap') || titleLower.includes('check-in')) {
        return nameLower.includes('roadmap') || nameLower.includes('brand');
      }
      return true;
    });
    const workspaceSources = (
      matchedFiles.length > 0 ? matchedFiles : libraryFilesRef.current
    )
      .slice(0, 3)
      .map((f) => f.name);

    void fetch('/api/schedules/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getCloudAuthHeaders(),
      },
      body: JSON.stringify({
        id: item.id,
        title: item.title,
        cadence: item.cadence,
        prompt,
        sources: workspaceSources,
      }),
    })
      .then((r) => r.json().catch(() => null))
      .then((data: {
        ok?: boolean;
        executedAt?: string;
        executedAtLabel?: string;
        summary?: string;
        nextRunAt?: string;
        nextRun?: string;
      } | null) => {
        if (data?.ok) {
          setSchedules((prev) =>
            prev.map((s) =>
              s.id === item.id
                ? {
                    ...s,
                    lastRunAt: data.executedAtLabel ?? s.lastRunAt,
                    lastRunAtIso: data.executedAt ?? s.lastRunAtIso,
                    lastSummary: data.summary ?? s.lastSummary,
                    nextRunAt: data.nextRunAt ?? s.nextRunAt,
                    nextRun: data.nextRun ?? s.nextRun,
                  }
                : s
            )
          );
        }
        pushNotification(`Scheduled job "${item.title}" executed`, {
          targetView: 'automations',
          settingKey: 'scheduleDigests',
        });
      })
      .catch(() => undefined);

    void startStreamingTurn(prompt, workspaceSources, true, undefined, {
      freshSession: true,
      tabId: targetTabId,
    });
    pushToast(
      `Executing scheduled job "${item.title}"`,
      'Live AI agent synthesizing workflow in Workspace'
    );
  };

  const handleSelectNotification = (notification: WorkspaceNotification) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notification.id ? { ...n, unread: false } : n))
    );
    if (notification.targetTaskId) {
      const matched = recentTasks.find((t) => t.id === notification.targetTaskId);
      if (matched) {
        handleSelectRecentTask(matched);
        return;
      }
    }
    if (notification.targetView) {
      navigateToView(notification.targetView);
    }
  };

  const handleResetWorkspace = () => {
    Object.keys(streamTimersByTabRef.current).forEach((tabId) => clearTabTimers(tabId));
    Object.values(abortByTabRef.current).forEach((ctrl) => ctrl?.abort());
    abortByTabRef.current = {};
    pausedByTabRef.current = {};
    clearWorkspaceStorage();
    void clearLibraryFilePayloads();

    seenServerRunIdsRef.current.clear();
    hasInitializedSchedulerPollRef.current = false;
    lastScheduleSyncHashRef.current = null;
    lastCloudSyncHashRef.current = null;

    const freshSchedules = INITIAL_SCHEDULES.map((s) => normalizeScheduleItem(s));
    const freshSessions = { [INITIAL_TABS[0].id]: createEmptyTabSession() };
    const freshTokenState = createInitialTokenState();

    tabsRef.current = INITIAL_TABS;
    activeTabIdRef.current = INITIAL_TABS[0].id;
    sessionsRef.current = freshSessions;
    schedulesRef.current = freshSchedules;
    automationsRef.current = INITIAL_AUTOMATIONS;
    libraryFilesRef.current = INITIAL_LIBRARY_FILES;
    recentTasksRef.current = INITIAL_RECENT_TASKS;
    notificationsRef.current = INITIAL_NOTIFICATIONS;
    schedulerRunHistoryRef.current = [];
    privacySettingsRef.current = INITIAL_PRIVACY_SETTINGS;
    profileSettingsRef.current = INITIAL_PROFILE_SETTINGS;
    preferenceSettingsRef.current = INITIAL_PREFERENCE_SETTINGS;
    notificationSettingsRef.current = INITIAL_NOTIFICATION_SETTINGS;
    tokenStateRef.current = freshTokenState;

    setTabs(INITIAL_TABS);
    setActiveTabId(INITIAL_TABS[0].id);
    setSessionsByTabId(freshSessions);
    setTokenState(freshTokenState);
    setRunningByTab({});
    setPausedByTab({});
    setRevisingByTab({});
    setSchedules(freshSchedules);
    setAutomations(INITIAL_AUTOMATIONS);
    setSchedulerRunHistory([]);
    setLibraryFiles(INITIAL_LIBRARY_FILES);
    setIntegrations(INITIAL_INTEGRATIONS);
    requestedIntegrationsRef.current = [];
    setRequestedIntegrations([]);
    skillsRef.current = INITIAL_SKILLS;
    setSkills(INITIAL_SKILLS);
    setRecentTasks(INITIAL_RECENT_TASKS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setPrivacySettings(INITIAL_PRIVACY_SETTINGS);
    setProfileSettings(INITIAL_PROFILE_SETTINGS);
    setPreferenceSettings(INITIAL_PREFERENCE_SETTINGS);
    setNotificationSettings(INITIAL_NOTIFICATION_SETTINGS);

    void fetch('/api/schedules/reset', {
      method: 'POST',
      headers: getCloudAuthHeaders(),
    }).catch(() => undefined);

    void flushWorkspacePersistence({
      tabs: INITIAL_TABS,
      activeTabId: INITIAL_TABS[0].id,
      sessionsByTabId: freshSessions,
      recentTasks: INITIAL_RECENT_TASKS,
      schedules: freshSchedules,
      automations: INITIAL_AUTOMATIONS,
      libraryFiles: INITIAL_LIBRARY_FILES,
      notificationsFeed: INITIAL_NOTIFICATIONS,
      runHistory: [],
      privacy: INITIAL_PRIVACY_SETTINGS,
      profile: INITIAL_PROFILE_SETTINGS,
      preferences: INITIAL_PREFERENCE_SETTINGS,
      notifications: INITIAL_NOTIFICATION_SETTINGS,
      tokenState: freshTokenState,
    });

    void syncIntegrationsStatus();
    void syncComposioFromServer(false, false);
    pushToast('Workspace reset to defaults');
  };

  const handleExportWorkspaceBackup = () => {
    const backup = createWorkspaceBackup({
      tasks: recentTasks,
      libraryFiles,
      schedules,
      automations,
      preferences: preferenceSettings,
      profile: profileSettings,
    });
    const filename = `orbit-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`;
    downloadJsonFile(filename, backup);
    pushToast('Workspace backup exported', `Saved snapshot to ${filename}`);
  };

  const handleImportWorkspaceBackup = (data: WorkspaceBackupData) => {
    if (data.tasks && data.tasks.length > 0) {
      setRecentTasks(data.tasks);
    }
    if (data.libraryFiles && data.libraryFiles.length > 0) {
      setLibraryFiles(data.libraryFiles);
    }
    if (data.schedules && data.schedules.length > 0) {
      setSchedules(data.schedules);
    }
    if (data.automations && data.automations.length > 0) {
      setAutomations(data.automations);
    }
    if (data.preferences) {
      setPreferenceSettings(data.preferences);
    }
    if (data.profile) {
      setProfileSettings(data.profile);
    }
    pushToast(
      'Backup restored',
      `Imported ${data.tasks.length} tasks and ${data.libraryFiles.length} files.`
    );
  };

  const handleDownloadActiveArtifact = () => {
    if (!activeArtifact) return;
    const blob = new Blob([activeArtifact.content], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const safeTitle = activeArtifact.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    anchor.download = `${safeTitle || 'artifact'}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    pushToast('Artifact downloaded', `Saved ${anchor.download}`);
  };

  const handleSetWorkspaceLayout = (layout: WorkspaceLayoutMode) => {
    updateTabSession(activeTabId, (prev) => ({
      ...prev,
      workspaceLayout: layout,
      canvasMode: layout !== 'chat',
    }));
  };

  const handleSetAgentMode = (mode: AgentMode) => {
    updateTabSession(activeTabId, (prev) => ({
      ...prev,
      agentMode: mode,
    }));
  };

  const dispatchApprovalMessage = async (
    targetTabId: string,
    msgId: string,
    editedBodyText?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const currentMsgs = sessionsRef.current[targetTabId]?.messages ?? messages;
    const targetMsg = currentMsgs.find((m) => m.id === msgId);
    const approval = targetMsg?.approval;
    if (!approval) {
      return { ok: false, error: 'No pending approval request found.' };
    }

    const appItem = integrations.find((i) => i.id === approval.integrationId);
    const canDispatch = Boolean(
      approval.integrationId &&
        integrationsStatus?.composioConfigured &&
        appItem?.connected
    );

    if (!canDispatch) {
      const reason = !integrationsStatus?.composioConfigured
        ? `Blocked: Live connector (${approval.integrationName}) is not configured on the server (COMPOSIO_API_KEY missing).`
        : `Blocked: Connect ${approval.integrationName} in Integrations before dispatching external actions.`;

      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        sessionDirty: true,
        messages: prev.messages.map((m) =>
          m.id === msgId && m.approval
            ? {
                ...m,
                approval: {
                  ...m.approval,
                  status: 'blocked',
                  resultMessage: reason,
                },
              }
            : m
        ),
        activeTask: { ...prev.activeTask, requiresReview: false },
      }));
      pushToast(`${approval.integrationName} write blocked`, reason, 'error');
      pushNotification(`Blocked write to ${approval.integrationName}`, {
        targetView: 'integrations',
        settingKey: 'reviewApprovals',
      });
      pushNotification(`${approval.integrationName} needs authorization before dispatch`, {
        targetView: 'integrations',
        settingKey: 'integrationAlerts',
      });
      return { ok: false, error: reason };
    }

    const baseBodyText =
      typeof approval.toolArguments?.markdown_text === 'string'
        ? approval.toolArguments.markdown_text
        : typeof approval.toolArguments?.text === 'string'
        ? approval.toolArguments.text
        : typeof approval.toolArguments?.content === 'string'
        ? approval.toolArguments.content
        : approval.payloadPreview;
    const fullBodyText =
      typeof editedBodyText === 'string' && editedBodyText.trim().length > 0
        ? editedBodyText
        : baseBodyText;

    const mergedToolArgs: Record<string, unknown> = {
      ...(approval.toolArguments ?? {}),
    };
    if (typeof approval.toolArguments?.markdown_text === 'string') {
      mergedToolArgs.markdown_text = fullBodyText;
    } else if (typeof approval.toolArguments?.content === 'string') {
      mergedToolArgs.content = fullBodyText;
    } else {
      mergedToolArgs.text = fullBodyText;
    }

    try {
      const r = await fetch(`/api/integrations/${approval.integrationId}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({
          operation: 'write',
          confirmed: true,
          toolSlug: approval.toolSlug,
          arguments: mergedToolArgs,
          text: fullBodyText,
        }),
      });
      const body = (await r.json().catch(() => null)) as {
        ok?: boolean;
        needsAuth?: boolean;
        resultUrl?: string | null;
        toolSlug?: string;
        error?: string;
      } | null;

      if (r.ok && body?.ok) {
        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          sessionDirty: true,
          messages: prev.messages.map((m) =>
            m.id === msgId && m.approval
              ? {
                  ...m,
                  approval: {
                    ...m.approval,
                    status: 'approved',
                    toolArguments: mergedToolArgs,
                    resultUrl: body.resultUrl ?? undefined,
                    resultMessage: `Dispatched to ${approval.integrationName} (${body.toolSlug || approval.toolSlug || 'Composio'})`,
                  },
                }
              : m
          ),
          activeTask: {
            ...prev.activeTask,
            requiresReview: false,
            ...(editedBodyText ? { reviewSummary: editedBodyText } : {}),
            steps: prev.activeTask.steps.map((s) => ({
              ...s,
              status: 'completed',
              subSteps: s.subSteps?.map((sub) => ({ ...sub, status: 'completed' })),
            })),
          },
        }));
        pushToast(
          `Dispatched to ${approval.integrationName}`,
          body.resultUrl
            ? `Created live item: ${body.resultUrl}`
            : 'Live write action executed'
        );
        pushNotification(`Dispatched action to ${approval.integrationName}`, {
          targetView: 'tasks',
          settingKey: 'reviewApprovals',
        });
        return { ok: true };
      }

      const errText = body?.error || `HTTP ${r.status}`;
      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        sessionDirty: true,
        messages: prev.messages.map((m) =>
          m.id === msgId && m.approval
            ? {
                ...m,
                approval: {
                  ...m.approval,
                  status: 'blocked',
                  resultMessage: `Blocked: ${errText}`,
                },
              }
            : m
        ),
        activeTask: { ...prev.activeTask, requiresReview: false },
      }));
      pushToast(`${approval.integrationName} write blocked`, errText);
      if (body?.needsAuth) {
        pushNotification(`${approval.integrationName} requires re-authentication`, {
          targetView: 'integrations',
          settingKey: 'integrationAlerts',
        });
      }
      return { ok: false, error: errText };
    } catch {
      const errText = `Unable to reach ${approval.integrationName} integration endpoint.`;
      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === msgId && m.approval
            ? {
                ...m,
                approval: {
                  ...m.approval,
                  status: 'blocked',
                  resultMessage: `Blocked: ${errText}`,
                },
              }
            : m
        ),
      }));
      pushToast(`Unable to dispatch to ${approval.integrationName}`);
      return { ok: false, error: errText };
    }
  };

  const handleConnectIntegrationById = (integrationId: string) => {
    const found = integrationsRef.current.find((i) => i.id === integrationId);
    if (found) {
      setManagedIntegration(found);
      return;
    }
    navigateToView('integrations');
  };

  const handleOpenRunInCanvas = (entry: AutomationRunLogEntry) => {
    const targetTabId = activeTabIdRef.current;
    settleInterruptedTaskInHistory(targetTabId, 'Stopped');
    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    abortByTabRef.current[targetTabId] = null;
    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));

    const artifactId = `art-run-${Date.now()}`;
    const cleanRunTitle = processWorkspaceTitle(entry.title || 'Automation run output', {
      maxLength: 48,
    });
    const cleanSummary = sanitizeAutomationSummaryExcerpt(entry.summary, 1200);
    const artifact: ArtifactItem = {
      id: artifactId,
      title: cleanRunTitle,
      kind: 'document',
      version: 1,
      updatedAt: entry.executedAtLabel || 'Just now',
      content: `# ${cleanRunTitle}\n\n**Trigger / Cadence:** ${entry.triggerOrCadence}  \n**Executed:** ${entry.executedAtLabel}\n\n${cleanSummary}`,
    };
    const msg: ChatMessage = {
      id: `msg-run-${Date.now()}`,
      role: 'assistant',
      content: `Opened **${cleanRunTitle}** output in Canvas.`,
      timestamp: entry.executedAtLabel || 'Just now',
      artifactId,
      attachedSources: entry.sources,
    };
    const nextSession: TabSessionState = {
      ...createEmptyTabSession('agent'),
      sessionDirty: false,
      messages: [msg],
      artifactsById: { [artifactId]: artifact },
      activeArtifact: artifact,
      canvasMode: true,
      workspaceLayout: 'split',
      rightPaneMode: 'artifact',
      activeTask: {
        ...INITIAL_ACTIVE_TASK,
        id: `task-run-${Date.now()}`,
        title: cleanRunTitle,
        category: entry.kind === 'schedule' ? 'Scheduled run' : 'Automation output',
        sourcesCount: entry.sources?.length || 1,
        requiresReview: false,
        outputSummary: cleanSummary,
        steps: INITIAL_ACTIVE_TASK.steps.map((s) => ({ ...s, status: 'completed' })),
      },
    };
    const tabTitle = deriveWorkspaceTabTitle(cleanRunTitle);
    updateTabSession(targetTabId, () => nextSession);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId ? { ...t, title: tabTitle, view: 'tasks' } : t
      )
    );
  };

  const handleOpenSourceFile = (filename: string) => {
    const matched = libraryFiles.find(
      (f) => f.name.toLowerCase() === filename.toLowerCase()
    );
    if (matched) {
      navigateToView('library');
      setPreviewFile(matched);
    } else {
      navigateToView('integrations');
    }
  };

  const markOnboardingComplete = () => {
    hasCompletedOnboardingRef.current = true;
    setHasCompletedOnboarding(true);
  };

  const launchWorkspaceSurface = (launchOptions?: {
    prompt?: string;
    mode?: AgentMode;
    canvasMode?: boolean;
  }) => {
    markOnboardingComplete();
    setAppSurface('workspace');

    if (launchOptions?.prompt) {
      const targetTabId = activeTabIdRef.current;
      const currentSess = sessionsRef.current[targetTabId];
      const needsFreshSession =
        currentSess &&
        (currentSess.messages.length > 0 || Boolean(currentSess.activeRecentTaskId));

      if (needsFreshSession) {
        settleInterruptedTaskInHistory(targetTabId, 'Stopped');
        clearTabTimers(targetTabId);
        abortByTabRef.current[targetTabId]?.abort();
        abortByTabRef.current[targetTabId] = null;
        pausedByTabRef.current[targetTabId] = false;
        setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
        setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
        const freshSess = createEmptyTabSession(
          launchOptions.mode ?? currentSess?.agentMode ?? 'agent'
        );
        freshSess.canvasMode = Boolean(launchOptions.canvasMode);
        freshSess.workspaceLayout = launchOptions.canvasMode ? 'split' : 'chat';
        updateTabSession(targetTabId, () => freshSess);
      } else {
        updateTabSession(targetTabId, (prev) => ({
          ...prev,
          canvasMode: Boolean(launchOptions.canvasMode),
          workspaceLayout: launchOptions.canvasMode ? 'split' : 'chat',
          ...(launchOptions.mode ? { agentMode: launchOptions.mode } : {}),
        }));
      }

      setTabs((prev) =>
        prev.map((t) =>
          t.id === targetTabId ? { ...t, title: 'Orbit', view: 'tasks' } : t
        )
      );

      dispatchPromptImmediately(
        launchOptions.prompt,
        [],
        targetTabId,
        launchOptions.mode
      );
    }
  };

  const handleCompleteOnboarding = (result: {
    profile: ProfileSettings;
    privacy: PrivacySettings;
    preferences: PreferenceSettings;
    initialPrompt: string;
    initialMode: AgentMode;
    launchInCanvas: boolean;
    runImmediately: boolean;
  }) => {
    markOnboardingComplete();
    setProfileSettings(result.profile);
    setPrivacySettings(result.privacy);
    setPreferenceSettings(result.preferences);
    void flushWorkspacePersistence({
      profile: result.profile,
      privacy: result.privacy,
      preferences: result.preferences,
    });

    if (result.runImmediately && result.initialPrompt) {
      launchWorkspaceSurface({
        prompt: result.initialPrompt,
        mode: result.initialMode,
        canvasMode: result.launchInCanvas,
      });
    } else {
      setAppSurface('workspace');
      navigateToView(result.preferences.defaultView);
      if (result.initialPrompt) {
        updateTabSession(activeTabIdRef.current, (prev) => ({
          ...prev,
          promptValue: result.initialPrompt,
          agentMode: result.initialMode,
          canvasMode: result.launchInCanvas,
          workspaceLayout: result.launchInCanvas ? 'split' : 'chat',
        }));
      }
    }
    pushToast('Workspace ready', `Welcome to Orbit, ${result.profile.fullName}`);
  };

  const activeLogoVariant = preferenceSettings.logoStyle ?? 'nexus';

  if (appSurface === 'landing') {
    return (
      <LandingPage
        theme={preferenceSettings.theme}
        logoVariant={activeLogoVariant}
        hasCompletedOnboarding={hasCompletedOnboarding}
        onToggleTheme={() =>
          setPreferenceSettings((prev) => ({
            ...prev,
            theme: prev.theme === 'dark' ? 'light' : 'dark',
          }))
        }
        onStartOnboarding={() => setAppSurface('onboarding')}
        onEnterWorkspace={(opts) => launchWorkspaceSurface(opts)}
      />
    );
  }

  if (appSurface === 'onboarding') {
    return (
      <OnboardingFlow
        initialProfile={profileSettings}
        initialPrivacy={privacySettings}
        initialPreferences={preferenceSettings}
        libraryFiles={libraryFiles}
        onUploadFiles={(files) => handleUploadLibraryFiles(files)}
        onBackToLanding={() => setAppSurface('landing')}
        onSkipToWorkspace={() => launchWorkspaceSurface()}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-orbit-canvas text-orbit-ink transition-colors duration-200">
      {/* Desktop Left Sidebar */}
      <div className="hidden md:flex">
        <Sidebar
          activeView={activeView}
          onSelectView={navigateToView}
          onNewTask={handleNewTask}
          recentTasks={recentTasks}
          activeRecentTaskId={activeRecentTaskId}
          onSelectRecentTask={handleSelectRecentTask}
          onRenameRecentTask={handleRenameRecentTask}
          onDeleteRecentTask={handleDeleteRecentTask}
          onViewAllTasks={() => setShowAllTasksModal(true)}
          logoVariant={activeLogoVariant}
        />
      </div>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/45 md:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <div
            className="relative flex h-full bg-orbit-sidebar"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar
              activeView={activeView}
              onSelectView={navigateToView}
              onNewTask={handleNewTask}
              recentTasks={recentTasks}
              activeRecentTaskId={activeRecentTaskId}
              onSelectRecentTask={handleSelectRecentTask}
              onRenameRecentTask={handleRenameRecentTask}
              onDeleteRecentTask={handleDeleteRecentTask}
              onViewAllTasks={() => {
                setMobileNavOpen(false);
                setShowAllTasksModal(true);
              }}
              logoVariant={activeLogoVariant}
            />
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-2 top-3 rounded-lg p-1.5 text-orbit-muted hover:bg-orbit-hover hover:text-orbit-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-orbit-canvas">
        <TopBar
          activeView={activeView}
          activeTitle={
            activeView === 'tasks'
              ? activeTask.title && activeTask.title !== 'Orbit agent ready'
                ? activeTask.title
                : 'Orbit'
              : getViewLabel(activeView)
          }
          tokenBalance={tokenState.balance}
          profile={profileSettings}
          notifications={notifications}
          onMarkAllRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
          }
          onSelectNotification={handleSelectNotification}
          onOpenTokensSettings={() => {
            setSettingsTab('engine');
            navigateToView('settings');
          }}
          onOpenCommandPalette={() => setShowCommandPalette(true)}
          onOpenHelp={() => setShowHelpModal(true)}
          onOpenSettings={() => {
            setSettingsTab('privacy');
            navigateToView('settings');
          }}
          onOpenFeedback={() => setShowFeedbackModal(true)}
          onResetWorkspace={() => setShowResetWorkspaceModal(true)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          logoVariant={activeLogoVariant}
          onOpenLanding={() => setAppSurface('landing')}
          onOpenOnboarding={() => setAppSurface('onboarding')}
        />

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeView === 'tasks' && (
            <TasksView
              activeTabId={activeTabId}
              activeRecentTaskId={activeRecentTaskId}
              promptValue={promptValue}
              onPromptChange={(value) =>
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  promptValue: value,
                }))
              }
              agentMode={agentMode}
              onAgentModeChange={(mode) =>
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  agentMode: mode,
                }))
              }
              attachedFiles={attachedFiles}
              onAttachFiles={(names) =>
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  attachedFiles: Array.from(new Set([...prev.attachedFiles, ...names])),
                }))
              }
              onUploadAndAttachFiles={(files) => {
                void handleUploadAndAttachFiles(files);
              }}
              onRemoveAttachedFile={(name) =>
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  attachedFiles: prev.attachedFiles.filter((item) => item !== name),
                }))
              }
              messages={messages}
              isRunning={isRunning}
              isPaused={isPaused}
              onRunTask={handleRunTask}
              onSteerRun={handleSteerRun}
              onTogglePause={handleTogglePause}
              onStopRun={handleStopRun}
              onApproveAction={(msgId) => {
                void dispatchApprovalMessage(activeTabId, msgId);
              }}
              onReviewAction={(msgId) => {
                setReviewApprovalMsgId(msgId);
                setShowReviewModal(true);
              }}
              onSkipAction={(msgId) => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  sessionDirty: true,
                  messages: prev.messages.map((m) =>
                    m.id === msgId && m.approval
                      ? { ...m, approval: { ...m.approval, status: 'skipped' } }
                      : m
                  ),
                  activeTask: { ...prev.activeTask, requiresReview: false },
                }));
                pushToast('Skipped external action');
              }}
              onEditMessage={handleEditAssistantMessage}
              onRegenerateMessage={(msgId) => {
                const idx = messages.findIndex((m) => m.id === msgId);
                const prevUser = [...messages]
                  .slice(0, idx)
                  .reverse()
                  .find((m) => m.role === 'user');
                if (prevUser) {
                  void startStreamingTurn(
                    prevUser.content,
                    prevUser.attachedSources ?? [],
                    false,
                    msgId,
                    { tabId: activeTabId }
                  );
                }
              }}
              activeTask={activeTask}
              artifactsById={artifactsById}
              activeArtifact={activeArtifact}
              canvasMode={canvasMode}
              workspaceLayout={workspaceLayout}
              onChangeWorkspaceLayout={(nextLayout) => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  workspaceLayout: nextLayout,
                  canvasMode: nextLayout !== 'chat',
                  rightPaneMode: nextLayout === 'chat' ? 'activity' : 'artifact',
                }));
              }}
              onToggleCanvasMode={() => {
                updateTabSession(activeTabId, (prev) => {
                  const curLayout: WorkspaceLayoutMode =
                    prev.workspaceLayout ?? (prev.canvasMode ? 'split' : 'chat');
                  const nextLayout: WorkspaceLayoutMode =
                    curLayout === 'chat' ? 'split' : 'chat';
                  return {
                    ...prev,
                    workspaceLayout: nextLayout,
                    canvasMode: nextLayout !== 'chat',
                    rightPaneMode: nextLayout === 'chat' ? 'activity' : 'artifact',
                  };
                });
              }}
              onOpenArtifact={(artifactId) => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  activeArtifact: prev.artifactsById[artifactId] ?? prev.activeArtifact,
                  canvasMode: true,
                  workspaceLayout:
                    prev.workspaceLayout === 'canvas' ? 'canvas' : 'split',
                  rightPaneMode: 'artifact',
                }));
              }}
              onOpenMessageInCanvas={(message, suggestedTitle) => {
                const created = createArtifactFromMessage(message, suggestedTitle);
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  sessionDirty: true,
                  activeArtifact: created,
                  artifactsById: { ...prev.artifactsById, [created.id]: created },
                  messages: prev.messages.map((m) =>
                    m.id === message.id ? { ...m, artifactId: created.id } : m
                  ),
                  canvasMode: true,
                  workspaceLayout:
                    prev.workspaceLayout === 'canvas' ? 'canvas' : 'split',
                  rightPaneMode: 'artifact',
                }));
                pushToast('Opened in Canvas', created.title);
              }}
              onUpdateArtifact={(updated) => {
                const persistedHolder: { current: ArtifactItem | null } = {
                  current: null,
                };
                updateTabSession(activeTabId, (prev) => {
                  const previous =
                    prev.artifactsById[updated.id] ?? prev.activeArtifact;
                  const withSnapshot =
                    updated.content !== previous?.content &&
                    updated.version === previous?.version &&
                    !updated.updatedAt.startsWith('Restored ')
                      ? recordArtifactVersionSnapshot(previous, {
                          ...updated,
                          version: (previous?.version ?? updated.version) + 1,
                        })
                      : recordArtifactVersionSnapshot(previous, updated);
                  persistedHolder.current = withSnapshot;
                  return {
                    ...prev,
                    sessionDirty: true,
                    activeArtifact: withSnapshot,
                    artifactsById: {
                      ...prev.artifactsById,
                      [withSnapshot.id]: withSnapshot,
                    },
                  };
                });
                const savedDesign = persistedHolder.current;
                if (
                  savedDesign &&
                  (savedDesign.kind === 'image' ||
                    Boolean(savedDesign.imageUrl || savedDesign.svgContent))
                ) {
                  void saveArtifactImagePayloads([savedDesign]);
                }
              }}
              onReviseArtifact={(instruction) => {
                void handleReviseArtifact(instruction);
              }}
              onReviseImageArtifact={handleImageReviseArtifact}
              onStartDesignStarter={handleStartDesignStarter}
              isRevisingArtifact={isRevisingArtifact}
              onSaveArtifactToLibrary={handleSaveArtifactToLibrary}
              onShareArtifact={(artifact, target) =>
                handleShareTaskOrArtifact(artifact, target)
              }
              onShareCurrentTask={() =>
                handleShareTaskOrArtifact(activeArtifact, 'Workspace link')
              }
              onOpenIntegrations={() => {
                setIntegrationsTab('plugins');
                navigateToView('integrations');
              }}
              onOpenSkillsView={(opts) => {
                setIntegrationsTab('skills');
                if (opts?.openCreate) {
                  setOpenCreateSkillSignal((n) => n + 1);
                }
                navigateToView('integrations');
              }}
              onOpenLibrary={() => navigateToView('library')}
              onToggleIntegration={(id) =>
                setIntegrations((prev) => toggleIntegrationInList(prev, id))
              }
              onConnectIntegration={handleConnectIntegrationById}
              onSelectRecentTask={handleSelectRecentTask}
              skills={skills}
              activeSkillId={currentSession.activeSkillId ?? null}
              onSelectSkill={(skill) => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  activeSkillId: skill ? skill.id : null,
                }));
              }}
              onScheduleFromTask={(title, prompt) => {
                setEditingSchedule(null);
                setScheduleDraftTitle(title);
                setScheduleDraftPrompt(prompt ?? '');
                setShowCreateScheduleModal(true);
              }}
              onOpenSourceFile={handleOpenSourceFile}
              onNewChat={handleNewTask}
              libraryFiles={libraryFiles}
              integrations={integrations}
              recentTasks={recentTasks}
              profile={profileSettings}
              onNotify={pushToast}
              supabaseToken={supabaseToken}
              logoVariant={activeLogoVariant}
              isLoading={shouldShowTasksSkeleton(
                {
                  initializing: isWorkspaceInitializing,
                  refreshingLibrary: isLibraryRefreshing,
                  loadingTask: false,
                },
                messages.length
              )}
            />
          )}

          {activeView === 'automations' && (
            <Suspense fallback={<ViewSuspenseFallback label="Loading Automations..." />}>
              <AutomationsView
                schedules={schedules}
                automations={automations}
                runHistory={schedulerRunHistory}
                onToggleSchedule={(id) => {
                  setSchedules((prev) => toggleScheduleInList(prev, id));
                }}
                onRunScheduleNow={handleRunScheduleNow}
                onEditSchedule={(item) => {
                  setEditingSchedule(item);
                  setScheduleDraftTitle('');
                  setScheduleDraftPrompt('');
                  setShowCreateScheduleModal(true);
                }}
                onDeleteSchedule={(id) => {
                  setSchedules((prev) => prev.filter((s) => s.id !== id));
                  pushToast('Schedule removed');
                }}
                onToggleAutomation={(id) =>
                  setAutomations((prev) => toggleAutomationInList(prev, id))
                }
                onTestAutomation={(rule) => {
                  const sampleFile = libraryFilesRef.current[0];
                  if (!rule.enabled) {
                    const drySummary = `Dry-run simulation for paused rule "${rule.trigger} → ${rule.action}" verified workspace context${sampleFile ? ` (${sampleFile.name})` : ''}. No external actions were dispatched.`;
                    const dryEntry: AutomationRunLogEntry = {
                      id: `run-dry-${Date.now()}`,
                      kind: 'automation',
                      sourceId: rule.id,
                      title: `${rule.action} (Dry-run)`,
                      triggerOrCadence: rule.trigger,
                      executedAt: new Date().toISOString(),
                      executedAtLabel: 'Just now',
                      durationMs: 12,
                      live: false,
                      summary: drySummary,
                      eventType: 'manual',
                      sources: sampleFile ? [sampleFile.name] : [],
                    };
                    setSchedulerRunHistory((prev) => [dryEntry, ...prev].slice(0, 50));
                    pushToast(`Dry-run test completed: "${rule.trigger}"`, drySummary.slice(0, 90));
                    return;
                  }

                  pushToast(`Testing automation: "${rule.trigger}"`, 'Running inline check...');
                  void fetch('/api/automations/trigger', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      ...getCloudAuthHeaders(),
                    },
                    body: JSON.stringify({
                      ruleId: rule.id,
                      trigger: rule.trigger,
                      action: rule.action,
                      fileName: sampleFile?.name,
                      fileContent: sampleFile?.content || sampleFile?.summary || '',
                    }),
                  })
                    .then((res) => (res.ok ? res.json() : null))
                    .then(
                      (
                        data: {
                          ok?: boolean;
                          executedAt?: string;
                          executedAtLabel?: string;
                          durationMs?: number;
                          live?: boolean;
                          summary?: string;
                        } | null
                      ) => {
                        const executedAt = data?.executedAt || new Date().toISOString();
                        const executedAtLabel = data?.executedAtLabel || 'Just now';
                        const summary =
                          data?.summary ||
                          `Verified "${rule.trigger} → ${rule.action}" against workspace context.`;
                        setAutomations((prev) =>
                          prev.map((a) =>
                            a.id === rule.id
                              ? {
                                  ...a,
                                  runCount: (a.runCount ?? 0) + 1,
                                  lastRunAt: executedAtLabel,
                                  lastRunAtIso: executedAt,
                                  lastSummary: summary,
                                }
                              : a
                          )
                        );
                        const inlineEntry: AutomationRunLogEntry = {
                          id: `run-inline-${Date.now()}`,
                          kind: 'automation',
                          sourceId: rule.id,
                          title: rule.action,
                          triggerOrCadence: rule.trigger,
                          executedAt,
                          executedAtLabel,
                          durationMs: data?.durationMs ?? 45,
                          live: Boolean(data?.live),
                          summary,
                          eventType: 'manual',
                          sources: sampleFile ? [sampleFile.name] : [],
                        };
                        setSchedulerRunHistory((prev) => [inlineEntry, ...prev].slice(0, 50));
                        pushToast(`Automation test completed: "${rule.trigger}"`, summary.slice(0, 90));
                      }
                    )
                    .catch(() => {
                      const fallbackSummary = `Simulated inline test for "${rule.trigger} → ${rule.action}".`;
                      setAutomations((prev) =>
                        prev.map((a) =>
                          a.id === rule.id
                            ? {
                                ...a,
                                runCount: (a.runCount ?? 0) + 1,
                                lastRunAt: 'Just now',
                                lastRunAtIso: new Date().toISOString(),
                                lastSummary: fallbackSummary,
                              }
                            : a
                        )
                      );
                      pushToast(`Automation test completed: "${rule.trigger}"`, fallbackSummary);
                    });
                }}
                onEditAutomation={(rule) => {
                  setEditingAutomation(rule);
                  setShowAddAutomationModal(true);
                }}
                onDeleteAutomation={(id) => {
                  setAutomations((prev) => prev.filter((a) => a.id !== id));
                  pushToast('Automation removed');
                }}
                onOpenCreateSchedule={() => {
                  setEditingSchedule(null);
                  setScheduleDraftTitle('');
                  setScheduleDraftPrompt('');
                  setShowCreateScheduleModal(true);
                }}
                onOpenAddAutomation={() => {
                  setEditingAutomation(null);
                  setShowAddAutomationModal(true);
                }}
                onOpenRunInCanvas={handleOpenRunInCanvas}
                onClearRunHistory={() => {
                  setSchedulerRunHistory([]);
                  seenServerRunIdsRef.current.clear();
                  pushToast('Cleared automation run history');
                }}
              />
            </Suspense>
          )}

          {activeView === 'library' && (
            <Suspense fallback={<ViewSuspenseFallback label="Loading Library..." />}>
              <LibraryView
                files={libraryFiles}
                isLoading={shouldShowLibrarySkeleton({
                  initializing: isWorkspaceInitializing,
                  refreshingLibrary:
                    isLibraryRefreshing ||
                    (supabaseSyncing && !hasLoadedCloudWorkspaceRef.current),
                  loadingTask: false,
                })}
                onRefreshLibrary={() => {
                  void handleRefreshLibrary();
                }}
                onUploadFiles={handleUploadLibraryFiles}
                onRenameFile={handleRenameLibraryFile}
                onDownloadFile={handleDownloadLibraryFile}
                onRemoveFile={(id) => {
                  void deleteLibraryFilePayload(id);
                  setLibraryFiles((prev) => prev.filter((f) => f.id !== id));
                  pushToast('Removed file from Library');
                }}
                onUseFileInTask={(file) => {
                  updateTabSession(activeTabId, (prev) => ({
                    ...prev,
                    attachedFiles: Array.from(new Set([...prev.attachedFiles, file.name])),
                    promptValue: `Analyze ${file.name} and summarize key takeaways.`,
                  }));
                  navigateToView('tasks');
                }}
                onPreviewFile={setPreviewFile}
              />
            </Suspense>
          )}

          {activeView === 'integrations' && (
            <Suspense fallback={<ViewSuspenseFallback label="Loading Integrations..." />}>
              <IntegrationsView
                integrations={integrations}
                skills={skills}
                activeTab={integrationsTab}
                onChangeTab={setIntegrationsTab}
                openCreateSkillSignal={openCreateSkillSignal}
                backendStatus={integrationsStatus}
                requestedIntegrations={requestedIntegrations}
                onToggleIntegration={(id) =>
                  setIntegrations((prev) => toggleIntegrationInList(prev, id))
                }
                onInspectIntegration={setManagedIntegration}
                onOpenRequestIntegration={() =>
                  setShowRequestIntegrationModal(true)
                }
                onToggleSkillAdded={(skillId) => {
                  setSkills((prev) => toggleSkillAddedInList(prev, skillId));
                }}
                onCreateSkill={(input: {
                  name: string;
                  description: string;
                  category: Exclude<WorkspaceSkillCategory, 'All'>;
                  promptTemplate: string;
                  recommendedMode?: AgentMode;
                  canvasPreferred?: boolean;
                }) => {
                  const created = createWorkspaceSkill(input);
                  setSkills((prev) => [created, ...prev]);
                  pushToast('Skill created', created.name);
                }}
                onUseSkill={(skill) => {
                  updateTabSession(activeTabId, (prev) => ({
                    ...prev,
                    activeSkillId: skill.id,
                    agentMode: skill.recommendedMode,
                    ...(skill.canvasPreferred
                      ? { canvasMode: true, workspaceLayout: 'split' as WorkspaceLayoutMode }
                      : {}),
                  }));
                  navigateToView('tasks');
                  pushToast('Skill active in chat', skill.name);
                }}
              />
            </Suspense>
          )}

          {activeView === 'settings' && (
            <Suspense fallback={<ViewSuspenseFallback label="Loading Settings..." />}>
              <SettingsView
                activeTab={settingsTab}
                onSelectTab={setSettingsTab}
                privacy={privacySettings}
                onUpdatePrivacy={(nextPrivacy) => {
                  setPrivacySettings(nextPrivacy);
                  if (nextPrivacy.dataRetention !== privacySettings.dataRetention) {
                    const pruned = pruneExpiredWorkspaceData({
                      recentTasks,
                      notifications,
                      retention: nextPrivacy.dataRetention,
                    });
                    if (pruned.prunedTasksCount > 0) {
                      setRecentTasks(pruned.recentTasks);
                    }
                    if (pruned.prunedNotificationsCount > 0) {
                      setNotifications(pruned.notifications);
                    }
                    const totalPruned = pruned.prunedTasksCount + pruned.prunedNotificationsCount;
                    if (totalPruned > 0) {
                      pushToast(
                        'Retention policy applied',
                        `Removed ${totalPruned} expired ${totalPruned === 1 ? 'item' : 'items'}`
                      );
                    }
                  }
                }}
                profile={profileSettings}
                onUpdateProfile={setProfileSettings}
                preferences={preferenceSettings}
                onUpdatePreferences={setPreferenceSettings}
                notifications={notificationSettings}
                onUpdateNotifications={setNotificationSettings}
                personalization={personalizationSettings}
                onUpdatePersonalization={setPersonalizationSettings}
                mailOrbit={mailOrbitSettings}
                onUpdateMailOrbit={setMailOrbitSettings}
                archivedTasks={archivedTasks}
                onRestoreArchivedTask={handleRestoreArchivedTask}
                onDeleteArchivedTask={handleDeleteArchivedTask}
                sharedTaskLinks={sharedTaskLinks}
                onRevokeSharedLink={handleRevokeSharedLink}
                supabaseStatus={supabaseStatus}
                supabaseUser={supabaseUser}
                supabaseSyncing={supabaseSyncing}
                lastSyncedAt={lastSyncedAt}
                onSupabaseSignIn={handleSupabaseSignIn}
                onSupabaseSignUp={handleSupabaseSignUp}
                onSupabaseSignOut={handleSupabaseSignOut}
                onSupabaseSyncNow={() => saveCloudWorkspaceNow(supabaseToken, false)}
                onFlushSettings={flushWorkspacePersistence}
                onExportBackup={handleExportWorkspaceBackup}
                onImportBackup={handleImportWorkspaceBackup}
                onResetWorkspace={() => setShowResetWorkspaceModal(true)}
                tokenState={tokenState}
                onRefillTokens={(amount) => {
                  const add = amount ?? 250_000;
                  setTokenState((prev) => refillTokenBalance(prev, add));
                  pushToast('Tokens added', `+${formatTokenCount(add)} workspace tokens`);
                }}
                onResetTokens={() => {
                  setTokenState((prev) => resetTokenAllowance(prev));
                  pushToast('Token allowance reset', 'Restored 250,000 tokens');
                }}
              />
            </Suspense>
          )}
        </main>

        {/* Non-Intrusive Semantic Toast Stack */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className="pointer-events-none fixed top-[56px] left-3 right-3 z-40 flex flex-col gap-2 sm:top-auto sm:left-auto sm:bottom-5 sm:right-5 sm:w-auto sm:max-w-[440px] sm:items-end"
          >
            {toasts.map((item, idx) => {
              const variant = resolveToastVariant(
                item.title,
                item.description,
                item.variant
              );
              const badgeClasses =
                variant === 'error'
                  ? 'bg-orbit-danger text-white'
                  : variant === 'warning'
                  ? 'bg-amber-500 text-white'
                  : 'bg-orbit-teal-strong text-white';
              const borderClasses =
                variant === 'error'
                  ? 'border-orbit-danger/40 bg-orbit-surface'
                  : variant === 'warning'
                  ? 'border-amber-500/40 bg-orbit-surface'
                  : 'border-orbit-border bg-orbit-surface';
              const mobileVisibilityClass =
                idx === 0 && toasts.length > 2 ? 'hidden sm:flex' : 'flex';
              return (
                <div
                  key={item.id}
                  role={variant === 'error' ? 'alert' : 'status'}
                  className={`pointer-events-auto w-full items-center gap-2 rounded-xl border px-3 py-1.5 shadow-md sm:w-auto sm:px-3.5 sm:py-2 ${mobileVisibilityClass} ${borderClasses}`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${badgeClasses}`}
                  >
                    {variant === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 stroke-[2.25]" />
                    ) : variant === 'warning' ? (
                      <AlertTriangle className="h-3 w-3 stroke-[2.25]" />
                    ) : (
                      <Check className="h-3 w-3 stroke-[2.5]" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 text-[13px] leading-snug">
                    <span className="font-medium text-orbit-ink">{item.title}</span>
                    {item.description && (
                      <span className="ml-1.5 text-orbit-muted">
                        — {item.description}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => dismissToast(item.id)}
                    className="ml-1 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-orbit-subtle-ink hover:bg-orbit-subtle hover:text-orbit-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* Modals */}
      {showReviewModal && (() => {
        const pendingApprovalMsg =
          (reviewApprovalMsgId
            ? messages.find(
                (m) => m.id === reviewApprovalMsgId && Boolean(m.approval)
              )
            : undefined) ??
          [...messages].reverse().find((m) => m.approval?.status === 'pending');

        const closeReviewModal = () => {
          setShowReviewModal(false);
          setReviewApprovalMsgId(null);
        };

        return (
          <ReviewModal
            task={activeTask}
            pendingApproval={pendingApprovalMsg?.approval ?? null}
            onClose={closeReviewModal}
            onApprove={async (editedMessage) => {
              clearTabTimers(activeTabId);
              if (pendingApprovalMsg) {
                const outcome = await dispatchApprovalMessage(
                  activeTabId,
                  pendingApprovalMsg.id,
                  editedMessage
                );
                if (outcome.ok) {
                  closeReviewModal();
                }
                return outcome;
              }

              updateTabSession(activeTabId, (prev) => ({
                ...prev,
                activeTask: {
                  ...prev.activeTask,
                  requiresReview: false,
                  reviewSummary: editedMessage,
                  steps: prev.activeTask.steps.map((s) => ({
                    ...s,
                    status: 'completed',
                    subSteps: s.subSteps?.map((sub) => ({
                      ...sub,
                      status: 'completed',
                    })),
                  })),
                },
              }));
              closeReviewModal();
              pushToast('Review confirmed', activeTask.title);
              return { ok: true };
            }}
          />
        );
      })()}

      {previewFile && (() => {
        const currentFile =
          libraryFiles.find((f) => f.id === previewFile.id) ?? previewFile;
        return (
          <FilePreviewModal
            file={currentFile}
            onClose={() => setPreviewFile(null)}
            onRenameFile={handleRenameLibraryFile}
            onDownloadFile={handleDownloadLibraryFile}
            onOpenInCanvas={handleOpenLibraryImageInCanvas}
            onUseInTask={(file) => {
              updateTabSession(activeTabId, (prev) => ({
                ...prev,
                attachedFiles: Array.from(new Set([...prev.attachedFiles, file.name])),
                promptValue: `Analyze ${file.name} and summarize key takeaways.`,
              }));
              navigateToView('tasks');
            }}
            onRemove={(id) => {
              void deleteLibraryFilePayload(id);
              setLibraryFiles((prev) => prev.filter((f) => f.id !== id));
              pushToast('Removed file from Library');
            }}
          />
        );
      })()}

      {managedIntegration && (
        <IntegrationManageModal
          integration={managedIntegration}
          composioStatus={composioStatus}
          composioTools={composioTools}
          backendStatus={integrationsStatus}
          supabaseToken={supabaseToken}
          onNotify={pushToast}
          onMarkConnected={(id, connected, lastSynced) => {
            setIntegrations((prev) =>
              prev.map((i) =>
                i.id === id ? { ...i, connected, lastSynced } : i
              )
            );
            const targetName =
              integrations.find((i) => i.id === id)?.name || managedIntegration.name;
            pushNotification(
              connected
                ? `Connected ${targetName} integration`
                : `Disconnected ${targetName} integration`,
              {
                targetView: 'integrations',
                settingKey: 'integrationAlerts',
              }
            );
          }}
          onClose={() => setManagedIntegration(null)}
          onToggle={(id) => {
            const wasConnected = managedIntegration.connected;
            setIntegrations((prev) => toggleIntegrationInList(prev, id));
            pushToast(
              wasConnected
                ? `Disconnected ${managedIntegration.name}`
                : `Connected ${managedIntegration.name}`
            );
            pushNotification(
              wasConnected
                ? `Disconnected ${managedIntegration.name}`
                : `Connected ${managedIntegration.name}`,
              {
                targetView: 'integrations',
                settingKey: 'integrationAlerts',
              }
            );
          }}
          onSyncNow={(item) => {
            if (item.id === 'int-composio') {
              void syncComposioFromServer(true, true);
              void syncIntegrationsStatus();
              return;
            }
            void syncIntegrationsStatus();
            setIntegrations((prev) =>
              prev.map((i) =>
                i.id === item.id ? { ...i, lastSynced: 'Synced just now' } : i
              )
            );
            pushToast(`Synced ${item.name}`);
            pushNotification(`Synced ${item.name} connector`, {
              targetView: 'integrations',
              settingKey: 'integrationAlerts',
            });
          }}
        />
      )}

      {showCreateScheduleModal && (
        <CreateScheduleModal
          initialTitle={scheduleDraftTitle}
          initialPrompt={scheduleDraftPrompt}
          editingSchedule={editingSchedule}
          existingSchedules={schedules}
          onClose={() => {
            setEditingSchedule(null);
            setScheduleDraftTitle('');
            setScheduleDraftPrompt('');
            setShowCreateScheduleModal(false);
          }}
          onCreate={(title, cadence, iconType, prompt) => {
            const next = createScheduleItem(title, cadence, iconType, prompt);
            setSchedules((prev) => [...prev, next]);
            pushToast(`Schedule created`, next.title);
            pushNotification(`Created schedule "${next.title}"`, {
              targetView: 'automations',
              settingKey: 'scheduleDigests',
            });
          }}
          onSave={(id, updates) => {
            setSchedules((prev) => updateScheduleItem(prev, id, updates));
            pushToast('Schedule updated', updates.title);
          }}
        />
      )}

      {showAddAutomationModal && (
        <AddAutomationModal
          editingRule={editingAutomation}
          existingRules={automations}
          onClose={() => {
            setEditingAutomation(null);
            setShowAddAutomationModal(false);
          }}
          onCreate={(trigger, action) => {
            const next = createAutomationRule(trigger, action);
            setAutomations((prev) => [...prev, next]);
            pushToast(`Automation added`, `${next.trigger} → ${next.action}`);
          }}
          onSave={(id, trigger, action) => {
            setAutomations((prev) => updateAutomationRule(prev, id, { trigger, action }));
            pushToast('Automation updated', `${trigger} → ${action}`);
          }}
        />
      )}

      {showRequestIntegrationModal && (
        <RequestIntegrationModal
          onClose={() => setShowRequestIntegrationModal(false)}
          onSubmitRequest={async (toolName) => {
            setRequestedIntegrations((prev) =>
              prev.some((n) => n.toLowerCase() === toolName.toLowerCase())
                ? prev
                : [...prev, toolName]
            );
            pushToast('Integration request saved', toolName);
            await fetch('/api/feedback', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...getCloudAuthHeaders(),
              },
              body: JSON.stringify({
                message: `[Integration request] ${toolName}`,
              }),
            }).catch(() => undefined);
          }}
        />
      )}

      {showFeedbackModal && (
        <FeedbackModal
          supabaseToken={supabaseToken}
          onClose={() => setShowFeedbackModal(false)}
        />
      )}

      {showAllTasksModal && (
        <AllTasksModal
          tasks={recentTasks}
          onSelectTask={handleSelectRecentTask}
          onDeleteTask={handleDeleteRecentTask}
          onClose={() => setShowAllTasksModal(false)}
        />
      )}

      {showCommandPalette && (
        <CommandPaletteModal
          recentTasks={recentTasks}
          libraryFiles={libraryFiles}
          theme={preferenceSettings.theme}
          onClose={() => setShowCommandPalette(false)}
          onNavigate={navigateToView}
          onSelectRecentTask={handleSelectRecentTask}
          onPreviewFile={setPreviewFile}
          onStartNewTask={handleNewTask}
          onToggleTheme={() =>
            setPreferenceSettings((prev) => ({
              ...prev,
              theme: prev.theme === 'dark' ? 'light' : 'dark',
            }))
          }
          onSetWorkspaceLayout={handleSetWorkspaceLayout}
          onSetAgentMode={handleSetAgentMode}
          currentWorkspaceLayout={workspaceLayout}
          currentAgentMode={agentMode}
          onExportWorkspaceBackup={handleExportWorkspaceBackup}
          activeArtifactTitle={activeArtifact?.title}
          onExportActiveArtifact={handleDownloadActiveArtifact}
          onOpenCreateSchedule={() => {
            navigateToView('automations');
            setEditingSchedule(null);
            setScheduleDraftTitle('');
            setScheduleDraftPrompt('');
            setShowCreateScheduleModal(true);
          }}
          onOpenAddAutomation={() => {
            navigateToView('automations');
            setEditingAutomation(null);
            setShowAddAutomationModal(true);
          }}
          onOpenRequestIntegration={() => {
            navigateToView('integrations');
            setShowRequestIntegrationModal(true);
          }}
          onOpenSettingsTab={(tab) => {
            setSettingsTab(tab);
            navigateToView('settings');
          }}
        />
      )}

      {showResetWorkspaceModal && (
        <ResetWorkspaceModal
          onClose={() => setShowResetWorkspaceModal(false)}
          onConfirm={handleResetWorkspace}
        />
      )}

      {showHelpModal && (
        <HelpModal
          onClose={() => setShowHelpModal(false)}
          onOpenLanding={() => setAppSurface('landing')}
          onOpenOnboarding={() => setAppSurface('onboarding')}
        />
      )}
    </div>
  );
}
