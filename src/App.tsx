/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Check, MessageSquare, X } from 'lucide-react';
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
  INITIAL_TABS,
} from './data/orbitSeed';
import {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  AutomationRule,
  ChatMessage,
  IntegrationItem,
  LibraryFile,
  NotificationSettings,
  OrbitView,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
  ReasoningStep,
  RecentTask,
  ScheduleItem,
  SettingsTab,
  SwarmSubAgent,
  TabSessionState,
  ToastItem,
  ToolCallItem,
  WorkspaceNotification,
  WorkspaceTab,
} from './types/orbit';
import {
  advanceTaskStep,
  applyThemePreference,
  createAutomationRule,
  createEmptyTabSession,
  createScheduleItem,
  getViewLabel,
  openOrAddWorkspaceTab,
  persistTheme,
  readStoredTheme,
  toggleAutomationInList,
  toggleIntegrationInList,
  toggleScheduleInList,
} from './utils/orbitState';
import {
  shouldShowLibrarySkeleton,
  shouldShowTasksSkeleton,
} from './utils/loadingState';
import {
  isCasualConversationPrompt,
  planAgentTurn,
  reviseArtifactContent,
  shouldCreateCanvasArtifact,
  wantsImmediateCanvasSwitch,
} from './utils/agentEngine';
import { selectSwarmRoster } from './utils/swarmRoster';
import {
  buildActiveArtifactContext,
  buildConversationHistoryPayload,
  buildRecentTaskHistoryContext,
  buildUpdatedLiveArtifact,
  formatShortWorkspaceDate,
  readBrowserFileAsLibraryFile,
  resolveAttachedDocuments,
  restoreSessionFromRecentTask,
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
  saveWorkspaceToStorage,
} from './utils/localPersistence';
import { getBrowserSupabaseClient } from './utils/supabaseClient';
import type { SupabaseStatusSummary } from './server/supabaseStore';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TasksView } from './components/views/TasksView';
import { AutomationsView } from './components/views/AutomationsView';
import { LibraryView } from './components/views/LibraryView';
import { IntegrationsView } from './components/views/IntegrationsView';
import { SettingsView } from './components/views/SettingsView';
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
  ReviewModal,
} from './components/Modals';

export default function App() {
  const [initialSnapshot] = useState(() => loadWorkspaceFromStorage());

  const [tabs, setTabs] = useState<WorkspaceTab[]>(() =>
    initialSnapshot?.tabs && initialSnapshot.tabs.length > 0
      ? initialSnapshot.tabs
      : INITIAL_TABS
  );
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
    initialSnapshot?.schedules && initialSnapshot.schedules.length > 0
      ? initialSnapshot.schedules
      : INITIAL_SCHEDULES
  );
  const [automations, setAutomations] = useState<AutomationRule[]>(() =>
    initialSnapshot?.automations && initialSnapshot.automations.length > 0
      ? initialSnapshot.automations
      : INITIAL_AUTOMATIONS
  );
  const [scheduleDraftTitle, setScheduleDraftTitle] = useState('');
  const [scheduleDraftPrompt, setScheduleDraftPrompt] = useState('');

  // Library state
  const [libraryFiles, setLibraryFiles] = useState<LibraryFile[]>(() =>
    initialSnapshot?.libraryFiles && initialSnapshot.libraryFiles.length > 0
      ? initialSnapshot.libraryFiles
      : INITIAL_LIBRARY_FILES
  );
  const libraryFilesRef = useRef<LibraryFile[]>(libraryFiles);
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
  const rightPaneMode = currentSession.rightPaneMode;
  const canvasMode = Boolean(currentSession.canvasMode);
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
  const [supabaseSyncing, setSupabaseSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const hasLoadedCloudWorkspaceRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const localSaveTimerRef = useRef<number | null>(null);

  // Settings state
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('privacy');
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

  // Notifications & Toasts
  const [notifications, setNotifications] = useState<WorkspaceNotification[]>(() =>
    initialSnapshot?.notifications && initialSnapshot.notifications.length > 0
      ? initialSnapshot.notifications
      : INITIAL_NOTIFICATIONS
  );
  const [toast, setToast] = useState<ToastItem | null>(null);

  // Modals state
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showCreateScheduleModal, setShowCreateScheduleModal] = useState(false);
  const [showAddAutomationModal, setShowAddAutomationModal] = useState(false);
  const [showRequestIntegrationModal, setShowRequestIntegrationModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showAllTasksModal, setShowAllTasksModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  const [recentTasks, setRecentTasks] = useState<RecentTask[]>(() =>
    initialSnapshot?.recentTasks && initialSnapshot.recentTasks.length > 0
      ? initialSnapshot.recentTasks
      : INITIAL_RECENT_TASKS
  );

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const activeView: OrbitView = activeTab.view;

  const pushToast = (title: string, description?: string) => {
    const id = `toast-${Date.now()}`;
    setToast({ id, title, description });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3200);
  };

  const pushNotification = (
    title: string,
    options?: {
      targetView?: OrbitView;
      targetTaskId?: string;
      settingKey?: keyof NotificationSettings;
    }
  ) => {
    if (options?.settingKey && !notificationSettings[options.settingKey]) {
      return;
    }
    const nextItem: WorkspaceNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      time: 'Just now',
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
        notifications,
        privacySettings,
        profileSettings,
        preferenceSettings,
        notificationSettings,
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
    notifications,
    privacySettings,
    profileSettings,
    preferenceSettings,
    notificationSettings,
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
        }
      }
    } catch {
      if (probe) {
        pushToast('Unable to reach Composio server proxy');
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

  const syncSupabaseStatus = async () => {
    try {
      const res = await fetch('/api/supabase/status');
      if (!res.ok) return;
      const status = (await res.json()) as SupabaseStatusSummary;
      setSupabaseStatus(status);
    } catch {
      // Keep running in local mode if status probe fails
    }
  };

  const buildWorkspaceSnapshot = () => ({
    recentTasks,
    schedules,
    automations,
    libraryFiles,
    integrations: integrations.map((i) => ({
      id: i.id,
      connected: i.connected,
      lastSynced: i.lastSynced,
    })),
    settings: {
      privacy: privacySettings,
      profile: profileSettings,
      preferences: preferenceSettings,
      notifications: notificationSettings,
    },
  });

  const saveCloudWorkspaceNow = async (
    tokenOverride?: string | null,
    quiet = true
  ) => {
    const token = tokenOverride ?? supabaseToken;
    if (!token) return;
    setSupabaseSyncing(true);
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildWorkspaceSnapshot()),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        syncedAt?: string;
        error?: string;
      } | null;
      if (res.ok && data?.ok) {
        setLastSyncedAt(data.syncedAt || new Date().toISOString());
        if (!quiet) {
          pushToast('Workspace synced to Supabase');
        }
      } else if (!quiet) {
        pushToast('Cloud sync issue', data?.error || `HTTP ${res.status}`);
      }
    } catch {
      if (!quiet) pushToast('Unable to reach Supabase sync endpoint');
    } finally {
      setSupabaseSyncing(false);
    }
  };

  const loadCloudWorkspace = async (token: string) => {
    setSupabaseSyncing(true);
    try {
      const res = await fetch('/api/workspace/state', {
        headers: { Authorization: `Bearer ${token}` },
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
        if (Array.isArray(data.state.recentTasks) && data.state.recentTasks.length > 0) {
          setRecentTasks(data.state.recentTasks);
        }
        if (Array.isArray(data.state.schedules) && data.state.schedules.length > 0) {
          setSchedules(data.state.schedules);
        }
        if (Array.isArray(data.state.automations) && data.state.automations.length > 0) {
          setAutomations(data.state.automations);
        }
        if (Array.isArray(data.state.libraryFiles) && data.state.libraryFiles.length > 0) {
          setLibraryFiles(data.state.libraryFiles);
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
    if (!supabaseToken || !hasLoadedCloudWorkspaceRef.current) return;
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
    recentTasks,
    schedules,
    automations,
    libraryFiles,
    integrations,
    privacySettings,
    profileSettings,
    preferenceSettings,
    notificationSettings,
  ]);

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
    setTabs((prev) => openOrAddWorkspaceTab(prev, targetTabId, view).tabs);
    setMobileNavOpen(false);
  };

  const startStreamingTurn = async (
    promptText: string,
    sources: string[],
    appendUserMessage = true,
    replaceMessageId?: string,
    options?: { freshSession?: boolean; tabId?: string }
  ) => {
    const targetTabId = options?.tabId ?? activeTabId;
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

    const planned = planAgentTurn({
      prompt: promptText,
      mode: tabSnap.agentMode,
      attachedSources: resolvedSources,
      privacy: privacySettings,
      existingArtifact: effectiveExistingArtifact,
      responseTone,
      canvasMode: wantsCanvas,
    });

    const userMsg: ChatMessage = {
      id: `msg-user-${Date.now()}`,
      role: 'user',
      content: promptText.trim(),
      timestamp: 'Just now',
      attachedSources: resolvedSources.length > 0 ? resolvedSources : undefined,
    };

    const geminiActive = integrationsStatus?.geminiConfigured !== false;
    const isCasualChat =
      isCasualConversationPrompt(promptText) &&
      resolvedSources.length === 0 &&
      !wantsCanvas &&
      tabSnap.agentMode !== 'swarm' &&
      tabSnap.agentMode !== 'research';

    const initialLiveSwarm =
      geminiActive && tabSnap.agentMode === 'swarm'
        ? selectSwarmRoster(promptText)
        : planned.assistantMessage.swarmAgents;

    const streamingMsg: ChatMessage = {
      ...planned.assistantMessage,
      content: '',
      isStreaming: true,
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
                label: 'Connecting to Gemini',
                detail: 'Preparing prompt and workspace context',
                status: 'running',
              },
            ]
        : planned.assistantMessage.reasoningSteps,
      swarmAgents: initialLiveSwarm,
      approval: geminiActive ? undefined : planned.assistantMessage.approval,
    };

    const initialActiveTask: ActiveWorkspaceTask = geminiActive
      ? {
          ...planned.activeTask,
          sourcesCount: resolvedSources.length,
          requiresReview: false,
          toolCalls: [],
          swarmAgents: initialLiveSwarm,
        }
      : planned.activeTask;

    const initialArtifact: ArtifactItem | null = planned.artifact
      ? geminiActive
        ? {
            id: planned.artifact.id,
            title: planned.artifact.title,
            kind: planned.artifact.kind,
            version: planned.artifact.version,
            updatedAt: 'Generating...',
            content: '',
          }
        : planned.artifact
      : null;

    const conversationTaskId = existingTaskId ?? planned.recentTask.id;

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
          ? { canvasMode: true, rightPaneMode: 'artifact' as const }
          : freshSession
          ? { canvasMode: false, rightPaneMode: 'activity' as const }
          : {}),
        activeRecentTaskId: conversationTaskId,
      };
    });

    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId && t.view === 'tasks'
          ? {
              ...t,
              title:
                planned.activeTask.title.length > 22
                  ? `${planned.activeTask.title.slice(0, 19).trim()}...`
                  : planned.activeTask.title,
            }
          : t
      )
    );

    if (!existingTaskId) {
      setRecentTasks((prev) => [
        {
          ...planned.recentTask,
          id: conversationTaskId,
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
    let streamAbortedWithError = false;
    const webSearchEnabled =
      integrations.find((i) => i.id === 'int-web-search')?.connected ?? true;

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
        cursor = Math.min(targetWords.length, cursor + 8);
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
          setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
          const finishedTitle =
            sessionsRef.current[targetTabId]?.activeTask?.title || planned.activeTask.title;
          pushNotification(`Completed "${finishedTitle}"`, {
            targetView: 'tasks',
            targetTaskId: conversationTaskId,
          });
        }
      }, 45);
    };

    const failRun = (errorText: string) => {
      streamAbortedWithError = true;
      clearTabTimers(targetTabId);
      const errMsg = `Orbit could not reach Gemini: ${errorText}`;
      updateTabSession(targetTabId, (prev) => ({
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
      }));
      setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
      pushToast('Agent run error', errorText.slice(0, 140));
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
    }) => {
      if (!liveData.content) return;
      liveSwapped = true;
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

      updateTabSession(targetTabId, (prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === streamingMsg.id
            ? {
                ...m,
                content: m.isStreaming ? m.content : liveText,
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
            title: updatedArtifact ? updatedArtifact.title : prev.activeTask.title,
            sourcesCount: Math.max(resolvedSources.length, liveCitations.length),
            requiresReview: Boolean(liveData.approval),
            toolCalls: liveTools,
            swarmAgents: liveSwarm ?? prev.activeTask.swarmAgents,
          },
          2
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
        ...(switchCanvasNow
          ? { canvasMode: true, rightPaneMode: 'artifact' as const }
          : {}),
      }));
      clearTabTimers(targetTabId);
      beginStreaming();
    };

    const preStreamTimer = window.setTimeout(
      beginStreaming,
      geminiActive ? 120000 : 480
    );
    if (!geminiActive) {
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
      stepTimersByTabRef.current[targetTabId] = [preStreamTimer];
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
          prompt: promptText,
          mode: tabSnap.agentMode,
          responseTone,
          useTaskHistory: useHistory,
          recentTasksContext,
          history: historyPayload,
          activeArtifact: activeArtifactCtx,
          attachedSources: resolvedSources,
          attachedDocuments,
          connectedApps: integrations.filter((i) => i.connected).map((i) => i.name),
          webSearchEnabled,
          canvasRequested: wantsCanvas,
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

  const handleNewTask = () => {
    clearTabTimers(activeTabId);
    abortByTabRef.current[activeTabId]?.abort();
    abortByTabRef.current[activeTabId] = null;
    pausedByTabRef.current[activeTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [activeTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [activeTabId]: false }));
    updateTabSession(activeTabId, () => createEmptyTabSession());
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
    modeOverride?: AgentMode
  ) => {
    updateTabSession(targetTabId, (s) => ({
      ...s,
      promptValue: '',
      attachedFiles: [],
      ...(modeOverride ? { agentMode: modeOverride } : {}),
    }));
    void startStreamingTurn(promptText, sources, true, undefined, {
      tabId: targetTabId,
    });
  };

  const applySteerInstruction = (instruction: string, targetTabId: string) => {
    const clean = instruction.trim();
    if (!clean) return;
    const steerMsg: ChatMessage = {
      id: `msg-steer-${Date.now()}`,
      role: 'system-steer',
      content: clean,
      timestamp: 'Just now',
    };
    updateTabSession(targetTabId, (prev) => {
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
        messages: [...prev.messages, steerMsg],
        activeArtifact: nextArtifact,
        artifactsById: nextArtifactsById,
      };
    });
    pushToast('Mid-run instruction applied', clean);
  };

  const handleRunTask = (
    overridePrompt?: string,
    options?: { mode?: AgentMode; sources?: string[] }
  ) => {
    const rawPrompt = (overridePrompt ?? promptValue).trim();
    if (!rawPrompt) return;
    const sources = options?.sources ? [...options.sources] : [...attachedFiles];

    if (options?.mode) {
      updateTabSession(activeTabId, (s) => ({ ...s, agentMode: options.mode! }));
    }

    dispatchPromptImmediately(rawPrompt, sources, activeTabId, options?.mode);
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
      const updated = reviseArtifactContent(targetArtifact, clean);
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
        const updated = reviseArtifactContent(targetArtifact, clean);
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

  const handleTogglePause = () => {
    const next = !pausedByTabRef.current[activeTabId];
    pausedByTabRef.current[activeTabId] = next;
    setPausedByTab((prev) => ({ ...prev, [activeTabId]: next }));
    pushToast(next ? 'Agent paused' : 'Agent resumed');
  };

  const handleStopRun = () => {
    const targetTabId = activeTabId;
    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    abortByTabRef.current[targetTabId] = null;
    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));
    updateTabSession(targetTabId, (prev) => ({
      ...prev,
      sessionDirty: true,
      messages: prev.messages.map((m) =>
        m.isStreaming
          ? {
              ...m,
              isStreaming: false,
              content: m.content || 'Run stopped by user.',
              reasoningSteps: (m.reasoningSteps ?? []).map((s) =>
                s.status === 'running' ? { ...s, status: 'skipped' as const } : s
              ),
              swarmAgents: m.swarmAgents?.map((a) =>
                a.status === 'working'
                  ? { ...a, status: 'failed' as const, currentActivity: 'Stopped by user' }
                  : a
              ),
            }
          : m
      ),
    }));
    pushToast('Agent run stopped');
  };

  const handleSelectRecentTask = (task: RecentTask) => {
    const targetTabId = activeTabId;
    clearTabTimers(targetTabId);
    abortByTabRef.current[targetTabId]?.abort();
    abortByTabRef.current[targetTabId] = null;
    pausedByTabRef.current[targetTabId] = false;
    setPausedByTab((prev) => ({ ...prev, [targetTabId]: false }));
    setRunningByTab((prev) => ({ ...prev, [targetTabId]: false }));

    const restored = restoreSessionFromRecentTask(task, privacySettings);
    updateTabSession(targetTabId, (prev) => ({
      ...prev,
      promptValue: '',
      attachedFiles: [],
      sessionDirty: false,
      activeRecentTaskId: task.id,
      messages: restored.messages,
      artifactsById: {
        ...prev.artifactsById,
        ...restored.artifactsById,
      },
      activeArtifact: restored.activeArtifact,
      activeTask: restored.activeTask,
      agentMode: restored.agentMode,
      rightPaneMode: restored.rightPaneMode,
    }));
    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId
          ? {
              ...t,
              view: 'tasks',
              title:
                task.title.length > 22
                  ? `${task.title.slice(0, 19).trim()}...`
                  : task.title,
            }
          : t
      )
    );
    setMobileNavOpen(false);
  };

  const handleSelectTab = (tabId: string) => {
    setActiveTabId(tabId);
    setMobileNavOpen(false);
  };

  const handleAddTab = () => {
    const newId = `tab-${Date.now()}`;
    const defaultView = preferenceSettings.defaultView;
    const nextTab: WorkspaceTab = {
      id: newId,
      title: defaultView === 'tasks' ? 'Orbit' : getViewLabel(defaultView),
      view: defaultView,
    };
    const emptySession = createEmptyTabSession();
    sessionsRef.current = {
      ...sessionsRef.current,
      [newId]: emptySession,
    };
    setSessionsByTabId((prev) => ({
      ...prev,
      [newId]: emptySession,
    }));
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(newId);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length === 1) {
      navigateToView('tasks', tabId);
      return;
    }
    clearTabTimers(tabId);
    abortByTabRef.current[tabId]?.abort();
    delete abortByTabRef.current[tabId];
    delete pausedByTabRef.current[tabId];
    setSessionsByTabId((prev) => {
      const copy = { ...prev };
      delete copy[tabId];
      sessionsRef.current = copy;
      return copy;
    });
    setRunningByTab((prev) => {
      const copy = { ...prev };
      delete copy[tabId];
      return copy;
    });
    setPausedByTab((prev) => {
      const copy = { ...prev };
      delete copy[tabId];
      return copy;
    });
    setRevisingByTab((prev) => {
      const copy = { ...prev };
      delete copy[tabId];
      return copy;
    });

    const filtered = tabs.filter((t) => t.id !== tabId);
    setTabs(filtered);
    if (activeTabId === tabId) {
      setActiveTabId(filtered[filtered.length - 1].id);
    }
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

  const upsertUploadedFilesIntoLibrary = (uploaded: LibraryFile[]) => {
    const uploadedNames = new Set(uploaded.map((f) => f.name.toLowerCase()));
    const nextSnapshot = [
      ...uploaded,
      ...libraryFilesRef.current.filter(
        (f) => !uploadedNames.has(f.name.toLowerCase())
      ),
    ];
    libraryFilesRef.current = nextSnapshot;
    setLibraryFiles(nextSnapshot);
  };

  const triggerFileAddedAutomations = async (uploadedFiles: LibraryFile[]) => {
    if (uploadedFiles.length === 0) return;
    const matchingRules = automations.filter(
      (rule) => rule.enabled && /file.*add|upload/i.test(rule.trigger)
    );
    if (matchingRules.length === 0) return;

    const primaryRule = matchingRules[0];
    for (const file of uploadedFiles.slice(0, 3)) {
      try {
        const res = await fetch('/api/automations/trigger', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trigger: primaryRule.trigger,
            action: primaryRule.action,
            fileName: file.name,
            fileContent: file.content || file.summary || '',
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          summary?: string;
        } | null;
        if (res.ok && data?.ok) {
          setAutomations((prev) =>
            prev.map((a) =>
              a.id === primaryRule.id
                ? { ...a, runCount: (a.runCount ?? 0) + 1 }
                : a
            )
          );
          if (data.summary) {
            setLibraryFiles((prev) =>
              prev.map((f) =>
                f.id === file.id ? { ...f, summary: data.summary } : f
              )
            );
          }
          pushToast(
            `Automation ran: ${primaryRule.action}`,
            `${file.name} summarized in Library`
          );
          pushNotification(
            `Automation "${primaryRule.action}" completed for ${file.name}`,
            { targetView: 'library' }
          );
        }
      } catch {
        // Non-blocking background automation
      }
    }
  };

  const handleUploadLibraryFiles = async (fileList: FileList) => {
    setIsLibraryRefreshing(true);
    const uploadPromise = (async () => {
      try {
        const newFiles = await Promise.all(
          Array.from(fileList).map((f, idx) => readBrowserFileAsLibraryFile(f, idx))
        );
        upsertUploadedFilesIntoLibrary(newFiles);
        pushToast(
          `Added ${newFiles.length} ${newFiles.length === 1 ? 'file' : 'files'} to Library`
        );
        void triggerFileAddedAutomations(newFiles);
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
    const names = rawFiles.map((f) => f.name);
    updateTabSession(targetTabId, (prev) => ({
      ...prev,
      attachedFiles: Array.from(new Set([...prev.attachedFiles, ...names])),
    }));

    const uploadPromise = (async () => {
      const parsedFiles = await Promise.all(
        rawFiles.map((f, idx) => readBrowserFileAsLibraryFile(f, idx))
      );
      upsertUploadedFilesIntoLibrary(parsedFiles);
      pushToast(
        `Attached ${parsedFiles.length} ${parsedFiles.length === 1 ? 'file' : 'files'}`,
        names.join(', ')
      );
      void triggerFileAddedAutomations(parsedFiles);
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
    const filename = `${artifact.title.replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Orbit-artifact'}.docx`;
    const saved: LibraryFile = {
      id: `file-art-${Date.now()}`,
      name: filename,
      typeLabel: 'DOCX document',
      extension: 'DOCX',
      addedDate: formatShortWorkspaceDate(),
      location: 'In workspace',
      sizeLabel: `${Math.max(1, Math.round(artifact.content.length / 1024))} KB`,
      summary: artifact.content.slice(0, 180),
      content: artifact.content,
      mimeType: 'text/markdown',
    };
    setLibraryFiles((prev) => [saved, ...prev]);
    pushToast('Saved artifact to Library', filename);
    pushNotification(`Saved "${filename}" to Library`, { targetView: 'library' });
  };

  const handleRunScheduleNow = (item: ScheduleItem) => {
    const targetTabId = activeTabId;
    setSchedules((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, lastRunAt: 'Just now' } : s))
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: item.title,
        cadence: item.cadence,
        prompt,
        sources: workspaceSources,
      }),
    })
      .then((r) => r.json().catch(() => null))
      .then(() => {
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

    setTabs(INITIAL_TABS);
    setActiveTabId(INITIAL_TABS[0].id);
    const freshSessions = { [INITIAL_TABS[0].id]: createEmptyTabSession() };
    sessionsRef.current = freshSessions;
    setSessionsByTabId(freshSessions);
    setRunningByTab({});
    setPausedByTab({});
    setRevisingByTab({});
    setSchedules(INITIAL_SCHEDULES);
    setAutomations(INITIAL_AUTOMATIONS);
    setLibraryFiles(INITIAL_LIBRARY_FILES);
    libraryFilesRef.current = INITIAL_LIBRARY_FILES;
    setIntegrations(INITIAL_INTEGRATIONS);
    setRecentTasks(INITIAL_RECENT_TASKS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setPrivacySettings(INITIAL_PRIVACY_SETTINGS);
    setProfileSettings(INITIAL_PROFILE_SETTINGS);
    setPreferenceSettings(INITIAL_PREFERENCE_SETTINGS);
    setNotificationSettings(INITIAL_NOTIFICATION_SETTINGS);

    void syncIntegrationsStatus();
    void syncComposioFromServer(false, false);
    pushToast('Workspace reset to defaults');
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

  const showFloatingFeedback =
    (activeView === 'tasks' && messages.length === 0) ||
    activeView === 'automations' ||
    activeView === 'library';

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
          onViewAllTasks={() => setShowAllTasksModal(true)}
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
              onViewAllTasks={() => {
                setMobileNavOpen(false);
                setShowAllTasksModal(true);
              }}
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
          tabs={tabs}
          activeTabId={activeTabId}
          activeView={activeView}
          profile={profileSettings}
          notifications={notifications}
          onMarkAllRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
          }
          onSelectNotification={handleSelectNotification}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onAddTab={handleAddTab}
          onOpenCommandPalette={() => setShowCommandPalette(true)}
          onOpenHelp={() => setShowHelpModal(true)}
          onOpenSettings={() => {
            setSettingsTab('privacy');
            navigateToView('settings');
          }}
          onOpenFeedback={() => setShowFeedbackModal(true)}
          onResetWorkspace={handleResetWorkspace}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeView === 'tasks' && (
            <TasksView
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
                const targetTabId = activeTabId;
                const currentMsgs = sessionsRef.current[targetTabId]?.messages ?? messages;
                const targetMsg = currentMsgs.find((m) => m.id === msgId);
                const approval = targetMsg?.approval;
                if (!approval) return;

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
                  pushToast(`${approval.integrationName} write blocked`, reason);
                  pushNotification(`Blocked write to ${approval.integrationName}`, {
                    targetView: 'integrations',
                    settingKey: 'reviewApprovals',
                  });
                  return;
                }

                const fullBodyText =
                  typeof approval.toolArguments?.markdown_text === 'string'
                    ? approval.toolArguments.markdown_text
                    : typeof approval.toolArguments?.text === 'string'
                    ? approval.toolArguments.text
                    : typeof approval.toolArguments?.content === 'string'
                    ? approval.toolArguments.content
                    : approval.payloadPreview;

                void fetch(`/api/integrations/${approval.integrationId}/action`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    ...(supabaseToken
                      ? { Authorization: `Bearer ${supabaseToken}` }
                      : {}),
                  },
                  body: JSON.stringify({
                    operation: 'write',
                    confirmed: true,
                    toolSlug: approval.toolSlug,
                    arguments: approval.toolArguments ?? {},
                    text: fullBodyText,
                  }),
                })
                  .then(async (r) => {
                    const body = (await r.json().catch(() => null)) as {
                      ok?: boolean;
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
                                  resultUrl: body.resultUrl ?? undefined,
                                  resultMessage: `Dispatched to ${approval.integrationName} (${body.toolSlug || approval.toolSlug || 'Composio'})`,
                                },
                              }
                            : m
                        ),
                        activeTask: { ...prev.activeTask, requiresReview: false },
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
                    } else {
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
                    }
                  })
                  .catch(() => {
                    updateTabSession(targetTabId, (prev) => ({
                      ...prev,
                      messages: prev.messages.map((m) =>
                        m.id === msgId && m.approval
                          ? {
                              ...m,
                              approval: {
                                ...m.approval,
                                status: 'blocked',
                                resultMessage: `Blocked: Unable to reach ${approval.integrationName} integration endpoint.`,
                              },
                            }
                          : m
                      ),
                    }));
                    pushToast(`Unable to dispatch to ${approval.integrationName}`);
                  });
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
              onToggleCanvasMode={() => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  canvasMode: !prev.canvasMode,
                  rightPaneMode: !prev.canvasMode ? 'artifact' : 'activity',
                }));
              }}
              onOpenArtifact={(artifactId) => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  activeArtifact: prev.artifactsById[artifactId] ?? prev.activeArtifact,
                  canvasMode: true,
                  rightPaneMode: 'artifact',
                }));
              }}
              rightPaneMode={rightPaneMode}
              onChangeRightPaneMode={(mode) =>
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  rightPaneMode: mode,
                  canvasMode: mode === 'artifact',
                }))
              }
              onUpdateArtifact={(updated) => {
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  sessionDirty: true,
                  activeArtifact: updated,
                  artifactsById: { ...prev.artifactsById, [updated.id]: updated },
                }));
              }}
              onReviseArtifact={(instruction) => {
                void handleReviseArtifact(instruction);
              }}
              isRevisingArtifact={isRevisingArtifact}
              onSaveArtifactToLibrary={handleSaveArtifactToLibrary}
              onOpenIntegrations={() => navigateToView('integrations')}
              onScheduleFromTask={(title, prompt) => {
                setScheduleDraftTitle(title);
                setScheduleDraftPrompt(prompt ?? '');
                setShowCreateScheduleModal(true);
              }}
              onOpenSourceFile={handleOpenSourceFile}
              onReviewBeforeSending={() => setShowReviewModal(true)}
              onNewChat={handleNewTask}
              libraryFiles={libraryFiles}
              integrations={integrations}
              recentTasks={recentTasks}
              profile={profileSettings}
              onNotify={pushToast}
              supabaseToken={supabaseToken}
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
            <AutomationsView
              schedules={schedules}
              automations={automations}
              onToggleSchedule={(id) => {
                setSchedules((prev) => toggleScheduleInList(prev, id));
              }}
              onRunScheduleNow={handleRunScheduleNow}
              onDeleteSchedule={(id) => {
                setSchedules((prev) => prev.filter((s) => s.id !== id));
                pushToast('Schedule removed');
              }}
              onToggleAutomation={(id) =>
                setAutomations((prev) => toggleAutomationInList(prev, id))
              }
              onTestAutomation={(rule) => {
                const targetTabId = activeTabId;
                setAutomations((prev) =>
                  prev.map((a) =>
                    a.id === rule.id
                      ? { ...a, runCount: (a.runCount ?? 0) + 1 }
                      : a
                  )
                );
                const workspaceSources = libraryFilesRef.current
                  .slice(0, 3)
                  .map((f) => f.name);
                const sampleFile = libraryFilesRef.current[0];

                void fetch('/api/automations/trigger', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    trigger: rule.trigger,
                    action: rule.action,
                    fileName: sampleFile?.name,
                    fileContent: sampleFile?.content || sampleFile?.summary || '',
                  }),
                }).catch(() => undefined);

                navigateToView('tasks', targetTabId);
                const prompt = `Test automation rule: "${rule.trigger} → ${rule.action}". Analyze workspace sources, process trigger conditions, and generate the resulting automated output.`;
                void startStreamingTurn(prompt, workspaceSources, true, undefined, {
                  freshSession: true,
                  tabId: targetTabId,
                });
                pushToast(
                  `Testing automation: "${rule.trigger}"`,
                  'Live AI agent running workflow in Workspace'
                );
              }}
              onDeleteAutomation={(id) => {
                setAutomations((prev) => prev.filter((a) => a.id !== id));
                pushToast('Automation removed');
              }}
              onOpenCreateSchedule={() => {
                setScheduleDraftTitle('');
                setScheduleDraftPrompt('');
                setShowCreateScheduleModal(true);
              }}
              onOpenAddAutomation={() => setShowAddAutomationModal(true)}
              activeTask={activeTask}
              profile={profileSettings}
              isRunning={isRunning}
              isPaused={isPaused}
              onTogglePause={handleTogglePause}
              onStopRun={handleStopRun}
              onReviewBeforeSending={() => setShowReviewModal(true)}
            />
          )}

          {activeView === 'library' && (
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
              onRemoveFile={(id) => {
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
          )}

          {activeView === 'integrations' && (
            <IntegrationsView
              integrations={integrations}
              backendStatus={integrationsStatus}
              onToggleIntegration={(id) =>
                setIntegrations((prev) => toggleIntegrationInList(prev, id))
              }
              onInspectIntegration={setManagedIntegration}
              onOpenRequestIntegration={() =>
                setShowRequestIntegrationModal(true)
              }
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              activeTab={settingsTab}
              onSelectTab={setSettingsTab}
              privacy={privacySettings}
              onUpdatePrivacy={setPrivacySettings}
              profile={profileSettings}
              onUpdateProfile={setProfileSettings}
              preferences={preferenceSettings}
              onUpdatePreferences={setPreferenceSettings}
              notifications={notificationSettings}
              onUpdateNotifications={setNotificationSettings}
              supabaseStatus={supabaseStatus}
              supabaseUser={supabaseUser}
              supabaseSyncing={supabaseSyncing}
              lastSyncedAt={lastSyncedAt}
              onSupabaseSignIn={handleSupabaseSignIn}
              onSupabaseSignUp={handleSupabaseSignUp}
              onSupabaseSignOut={handleSupabaseSignOut}
              onSupabaseSyncNow={() => saveCloudWorkspaceNow(supabaseToken, false)}
            />
          )}
        </main>

        {/* Subtle Non-Intrusive Toast Banner */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-14 right-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-1.5 shadow-md sm:top-1.5 sm:right-auto sm:left-1/2 sm:-translate-x-1/2"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orbit-teal-strong text-white">
              <Check className="h-3 w-3 stroke-[2.5]" />
            </span>
            <div className="text-[13px]">
              <span className="font-medium text-orbit-ink">{toast.title}</span>
              {toast.description && (
                <span className="ml-1.5 text-orbit-muted">— {toast.description}</span>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="ml-1 cursor-pointer rounded p-0.5 text-orbit-subtle-ink hover:text-orbit-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Bottom-Right Floating Feedback Pill */}
        {showFloatingFeedback && (
          <button
            type="button"
            onClick={() => setShowFeedbackModal(true)}
            className="fixed right-5 bottom-4 z-30 hidden cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13px] font-medium text-orbit-ink shadow-sm transition-colors hover:bg-orbit-sidebar sm:inline-flex"
          >
            <MessageSquare className="h-3.5 w-3.5 text-orbit-muted" />
            <span>Feedback</span>
          </button>
        )}
      </div>

      {/* Modals */}
      {showReviewModal && (
        <ReviewModal
          task={activeTask}
          onClose={() => setShowReviewModal(false)}
          onApprove={(editedMessage) => {
            clearTabTimers(activeTabId);
            const pendingApprovalMsg = [...messages]
              .reverse()
              .find((m) => m.approval?.status === 'pending');

            if (pendingApprovalMsg?.approval) {
              const appItem = integrations.find(
                (i) => i.id === pendingApprovalMsg.approval!.integrationId
              );
              const isConnected = Boolean(
                integrationsStatus?.composioConfigured && appItem?.connected
              );
              if (!isConnected) {
                const reason = `Blocked: ${pendingApprovalMsg.approval.integrationName} is not connected in Integrations.`;
                updateTabSession(activeTabId, (prev) => ({
                  ...prev,
                  messages: prev.messages.map((m) =>
                    m.id === pendingApprovalMsg.id && m.approval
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
                  activeTask: {
                    ...prev.activeTask,
                    requiresReview: false,
                    reviewSummary: editedMessage,
                  },
                }));
                setShowReviewModal(false);
                pushToast('Action blocked', reason);
                return;
              }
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
            setShowReviewModal(false);
            pushToast('Review confirmed', activeTask.title);
          }}
        />
      )}

      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
          onUseInTask={(file) => {
            updateTabSession(activeTabId, (prev) => ({
              ...prev,
              attachedFiles: Array.from(new Set([...prev.attachedFiles, file.name])),
              promptValue: `Analyze ${file.name} and summarize key takeaways.`,
            }));
            navigateToView('tasks');
          }}
          onRemove={(id) => {
            setLibraryFiles((prev) => prev.filter((f) => f.id !== id));
            pushToast('Removed file from Library');
          }}
        />
      )}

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
          }}
        />
      )}

      {showCreateScheduleModal && (
        <CreateScheduleModal
          initialTitle={scheduleDraftTitle}
          initialPrompt={scheduleDraftPrompt}
          onClose={() => {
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
        />
      )}

      {showAddAutomationModal && (
        <AddAutomationModal
          onClose={() => setShowAddAutomationModal(false)}
          onCreate={(trigger, action) => {
            const next = createAutomationRule(trigger, action);
            setAutomations((prev) => [...prev, next]);
            pushToast(`Automation added`, `${next.trigger} → ${next.action}`);
          }}
        />
      )}

      {showRequestIntegrationModal && (
        <RequestIntegrationModal
          onClose={() => setShowRequestIntegrationModal(false)}
        />
      )}

      {showFeedbackModal && (
        <FeedbackModal onClose={() => setShowFeedbackModal(false)} />
      )}

      {showAllTasksModal && (
        <AllTasksModal
          tasks={recentTasks}
          onSelectTask={handleSelectRecentTask}
          onDeleteTask={(taskId) => {
            setRecentTasks((prev) => prev.filter((t) => t.id !== taskId));
            pushToast('Removed task from history');
          }}
          onClose={() => setShowAllTasksModal(false)}
        />
      )}

      {showCommandPalette && (
        <CommandPaletteModal
          recentTasks={recentTasks}
          libraryFiles={libraryFiles}
          onClose={() => setShowCommandPalette(false)}
          onNavigate={navigateToView}
          onSelectRecentTask={handleSelectRecentTask}
          onPreviewFile={setPreviewFile}
          onOpenCreateSchedule={() => {
            navigateToView('automations');
            setScheduleDraftTitle('');
            setScheduleDraftPrompt('');
            setShowCreateScheduleModal(true);
          }}
        />
      )}

      {showHelpModal && <HelpModal onClose={() => setShowHelpModal(false)} />}
    </div>
  );
}
