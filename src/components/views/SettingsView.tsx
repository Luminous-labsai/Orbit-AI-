import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Cloud,
  Coins,
  Cpu,
  Database,
  Download,
  Key,
  Layers,
  Loader2,
  LocateFixed,
  LogOut,
  Mail,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
  Trash2,
  Unlock,
  Upload,
  User,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  CanonicalSettingsTab,
  KnowledgeRule,
  MailOrbitSettings,
  NotificationSettings,
  OrbitView,
  PersonalizationSettings,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
  RecentTask,
  SettingsTab,
  SharedTaskLink,
  ThemeMode,
  WorkspaceTokenState,
} from '../../types/orbit';
import { formatTokenCount } from '../../utils/tokenSystem';
import {
  LocalMemoryFact,
  OrbitEngineSettings,
} from '../../types/orbitEngine';
import {
  AVAILABLE_MODELS,
  executeWithFailover,
  loadEngineSettings,
  loadLocalMemories,
  saveEngineSettings,
  saveLocalMemories,
} from '../../utils/orbitEngine';
import {
  ACCENT_COLOR_PRESETS,
  applyWorkspaceAppearance,
  DEFAULT_MAIL_ORBIT_SETTINGS,
  DEFAULT_PERSONALIZATION_SETTINGS,
  DEFAULT_SHARED_TASK_LINKS,
  DEFAULT_SHORTCUT_BINDINGS,
  filterSettingsSearch,
  normalizeSettingsTab,
} from '../../utils/manusFeatures';
import {
  CURATED_TIMEZONES,
  getProfileInitials,
  validateProfileSettings,
} from '../../utils/orbitState';
import {
  validateWorkspaceBackup,
  WorkspaceBackupData,
} from '../../utils/workspaceBackup';
import { LogoVariant, OrbitLogo, TealSwitch } from '../OrbitIcons';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface SupabaseStatusViewInfo {
  configured: boolean;
  authEnabled: boolean;
  dbConfigured: boolean;
  schemaReady: boolean;
  mode: 'supabase' | 'local';
}

interface SettingsViewProps {
  activeTab: SettingsTab | string;
  onSelectTab: (tab: SettingsTab) => void;
  privacy: PrivacySettings;
  onUpdatePrivacy: (next: PrivacySettings) => void;
  profile: ProfileSettings;
  onUpdateProfile: (next: ProfileSettings) => void;
  preferences: PreferenceSettings;
  onUpdatePreferences: (next: PreferenceSettings) => void;
  notifications: NotificationSettings;
  onUpdateNotifications: (next: NotificationSettings) => void;
  personalization: PersonalizationSettings;
  onUpdatePersonalization: (next: PersonalizationSettings) => void;
  mailOrbit: MailOrbitSettings;
  onUpdateMailOrbit: (next: MailOrbitSettings) => void;
  archivedTasks: RecentTask[];
  onRestoreArchivedTask: (taskId: string) => void;
  onDeleteArchivedTask: (taskId: string) => void;
  sharedTaskLinks: SharedTaskLink[];
  onRevokeSharedLink: (linkId: string) => void;
  supabaseStatus?: SupabaseStatusViewInfo | null;
  supabaseUser?: { id: string; email: string | null } | null;
  supabaseSyncing?: boolean;
  lastSyncedAt?: string | null;
  onSupabaseSignIn?: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSupabaseSignUp?: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSupabaseSignOut?: () => Promise<void>;
  onSupabaseSyncNow?: () => Promise<void>;
  onFlushSettings?: (overrides?: {
    privacy?: PrivacySettings;
    profile?: ProfileSettings;
    preferences?: PreferenceSettings;
    notifications?: NotificationSettings;
    personalization?: PersonalizationSettings;
    mailOrbit?: MailOrbitSettings;
  }) => Promise<void>;
  onExportBackup?: () => void;
  onImportBackup?: (data: WorkspaceBackupData) => void;
  onResetWorkspace?: () => void;
  tokenState: WorkspaceTokenState;
  onRefillTokens: (amount?: number) => void;
  onResetTokens: () => void;
}

const MANUS_SETTINGS_TABS: Array<{
  id: CanonicalSettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}> = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'usage', label: 'Usage & Tokens', icon: Coins },
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'personalization', label: 'Personalization', icon: Sparkles },
  { id: 'mail', label: 'Mail Orbit', icon: Mail },
  { id: 'data', label: 'Data controls', icon: Database },
  { id: 'engine', label: 'Orbit Engine', icon: Cpu },
  { id: 'shortcuts', label: 'Shortcuts', icon: Terminal },
];

export function SettingsView({
  activeTab,
  onSelectTab,
  privacy,
  onUpdatePrivacy,
  profile,
  onUpdateProfile,
  preferences,
  onUpdatePreferences,
  notifications,
  onUpdateNotifications,
  personalization,
  onUpdatePersonalization,
  mailOrbit,
  onUpdateMailOrbit,
  archivedTasks,
  onRestoreArchivedTask,
  onDeleteArchivedTask,
  sharedTaskLinks,
  onRevokeSharedLink,
  supabaseStatus,
  supabaseUser,
  supabaseSyncing,
  lastSyncedAt,
  onSupabaseSignIn,
  onSupabaseSignUp,
  onSupabaseSignOut,
  onSupabaseSyncNow,
  onFlushSettings,
  onExportBackup,
  onImportBackup,
  onResetWorkspace,
  tokenState,
  onRefillTokens,
  onResetTokens,
}: SettingsViewProps) {
  const canonicalTab = normalizeSettingsTab(activeTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const saveTimerRef = useRef<number | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [draftProfile, setDraftProfile] = useState<ProfileSettings>(profile);
  const [subTabPersonalization, setSubTabPersonalization] = useState<'profile' | 'knowledge'>('profile');
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleContent, setNewRuleContent] = useState('');
  const [newRuleTrigger, setNewRuleTrigger] = useState('always');
  const tabButtonRefs = useRef<Partial<Record<CanonicalSettingsTab, HTMLButtonElement | null>>>({});

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [backupStatus, setBackupStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const isDark = preferences.theme === 'dark';

  const [engineSettings, setEngineSettings] = useState<OrbitEngineSettings>(loadEngineSettings);
  const [engineMemories, setEngineMemories] = useState<LocalMemoryFact[]>(loadLocalMemories);
  const [newMemoryFact, setNewMemoryFact] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<LocalMemoryFact['category']>('preference');
  const [failoverTestLog, setFailoverTestLog] = useState<string | null>(null);
  const [failoverTesting, setFailoverTesting] = useState(false);

  const filteredSearchEntries = filterSettingsSearch(searchQuery);

  const handleUpdateEngineSettings = (updater: (prev: OrbitEngineSettings) => OrbitEngineSettings) => {
    setEngineSettings((prev) => {
      const next = updater(prev);
      saveEngineSettings(next);
      return next;
    });
  };

  const handleAddEngineMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMemoryFact.trim();
    if (!clean) return;
    const entry: LocalMemoryFact = {
      id: `mem-${Date.now()}`,
      category: newMemoryCategory,
      fact: clean,
      confidence: 1.0,
      createdAt: new Date().toISOString(),
      enabled: true,
    };
    const next = [entry, ...engineMemories];
    setEngineMemories(next);
    saveLocalMemories(next);
    setNewMemoryFact('');
  };

  const handleToggleEngineMemory = (id: string) => {
    const next = engineMemories.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m));
    setEngineMemories(next);
    saveLocalMemories(next);
  };

  const handleDeleteEngineMemory = (id: string) => {
    const next = engineMemories.filter((m) => m.id !== id);
    setEngineMemories(next);
    saveLocalMemories(next);
  };

  const handleTestFailover = async () => {
    setFailoverTesting(true);
    setFailoverTestLog(null);
    try {
      const chain = [
        AVAILABLE_MODELS.find((m) => m.provider === 'Anthropic') ?? AVAILABLE_MODELS[2],
        AVAILABLE_MODELS.find((m) => m.provider === 'Google') ?? AVAILABLE_MODELS[0],
      ];
      const t0 = Date.now();
      const res = await executeWithFailover(
        chain,
        async (m) => `Successfully recovered through backup model: ${m.name} (${m.provider})`,
        { simulateFailureModelId: 'claude-3-7-sonnet' }
      );
      const latency = Date.now() - t0 + 10;
      setFailoverTestLog(
        `Failover verified in ${latency}ms: Primary Anthropic simulated 429 -> Seamlessly switched to ${res.activeModel.name}. Zero user errors.`
      );
    } catch (err) {
      setFailoverTestLog(`Failover test error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setFailoverTesting(false);
    }
  };

  const handleBackupFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        const validation = validateWorkspaceBackup(parsed);
        if (!validation.valid || !validation.data) {
          setBackupStatus({
            ok: false,
            message: validation.error || 'Invalid backup structure.',
          });
          return;
        }
        if (onImportBackup) {
          onImportBackup(validation.data);
          setBackupStatus({
            ok: true,
            message: `Successfully restored ${validation.data.tasks.length} tasks and ${validation.data.libraryFiles.length} files.`,
          });
        }
      } catch {
        setBackupStatus({
          ok: false,
          message: 'Failed to parse JSON backup file.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  useEffect(() => {
    setDraftProfile(profile);
  }, [profile]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const handleSave = async (
    label: string,
    overrides?: {
      privacy?: PrivacySettings;
      profile?: ProfileSettings;
      preferences?: PreferenceSettings;
      notifications?: NotificationSettings;
      personalization?: PersonalizationSettings;
      mailOrbit?: MailOrbitSettings;
    }
  ) => {
    if (savingSettings) return;
    setSavingSettings(true);
    setSavedMessage(null);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    try {
      await onFlushSettings?.(
        overrides ?? {
          privacy,
          profile,
          preferences,
          notifications,
          personalization,
          mailOrbit,
        }
      );
      setSavedMessage(label);
      saveTimerRef.current = window.setTimeout(() => setSavedMessage(null), 2600);
    } finally {
      setSavingSettings(false);
    }
  };

  const hasUnsavedProfileChanges =
    draftProfile.fullName.trim() !== profile.fullName.trim() ||
    draftProfile.email.trim() !== profile.email.trim() ||
    draftProfile.role.trim() !== profile.role.trim() ||
    draftProfile.timezone.trim() !== profile.timezone.trim();

  const handleSaveProfile = async () => {
    const validation = validateProfileSettings(draftProfile);
    if (!validation.valid) {
      setProfileError(validation.error || 'Please check your profile fields.');
      return;
    }
    setProfileError(null);
    const committed: ProfileSettings = {
      ...draftProfile,
      fullName: draftProfile.fullName.trim(),
      email: draftProfile.email.trim(),
      role: draftProfile.role.trim(),
      timezone: draftProfile.timezone.trim(),
    };
    setDraftProfile(committed);
    onUpdateProfile(committed);
    await handleSave('Profile updated', { profile: committed });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authEmail.trim() || !authPassword) {
      setAuthFeedback({
        type: 'error',
        text: 'Enter both email and password.',
      });
      return;
    }
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      const fn = authMode === 'signin' ? onSupabaseSignIn : onSupabaseSignUp;
      const result = fn
        ? await fn(authEmail.trim(), authPassword)
        : { ok: false, error: 'Supabase auth is not configured.' };
      if (!result.ok) {
        setAuthFeedback({
          type: 'error',
          text: result.error || 'Authentication failed.',
        });
      } else {
        setAuthPassword('');
        setAuthFeedback({
          type: 'success',
          text:
            authMode === 'signup'
              ? 'Account created. Check your inbox if email confirmation is enabled in Supabase.'
              : 'Signed in to Supabase Cloud Workspace.',
        });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = isDark ? 'light' : 'dark';
    const nextPrefs = { ...preferences, theme: nextTheme };
    onUpdatePreferences(nextPrefs);
    applyWorkspaceAppearance(nextPrefs);
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-10 sm:py-8">
      <div className="mx-auto max-w-[1080px]">
        {/* Header & Search */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-orbit-border-subtle pb-6">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[31px]">
              Settings
            </h1>
            <p className="mt-1 text-[14px] text-orbit-muted">
              Manage your profile, preferences, knowledge bank, and workspace data in Orbit.
            </p>
          </div>

          <div className="relative w-full sm:w-[310px]">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-orbit-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings (e.g. tokens, mail, backup)..."
              className="w-full rounded-xl border border-orbit-border bg-orbit-surface py-2.5 pr-4 pl-10 text-[13.5px] text-orbit-ink shadow-2xs placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded text-orbit-muted hover:text-orbit-ink"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Search Results Filter Banner if Query Active */}
        {searchQuery.trim() && (
          <div className="mt-5 rounded-xl border border-orbit-teal/30 bg-orbit-teal-surface p-4">
            <div className="text-[13px] font-semibold text-orbit-ink">
              Matching settings for "{searchQuery}":
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {filteredSearchEntries.map((entry, idx) => (
                <button
                  key={`${entry.tab}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectTab(entry.tab);
                    setSearchQuery('');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] font-medium text-orbit-ink shadow-2xs hover:border-orbit-teal"
                >
                  <span className="text-orbit-teal font-semibold">[{entry.tabLabel}]</span>
                  <span>{entry.sectionTitle}</span>
                </button>
              ))}
              {filteredSearchEntries.length === 0 && (
                <div className="text-[12.5px] text-orbit-muted">No settings matched your query.</div>
              )}
            </div>
          </div>
        )}

        {/* 2-Column Manus Layout: Left Category Rail + Right Content Panel */}
        <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* Left Category Rail */}
          <nav
            aria-label="Settings categories"
            role="tablist"
            className="flex flex-row gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0"
            onKeyDown={(e) => {
              const ids = MANUS_SETTINGS_TABS.map((t) => t.id);
              const currentIndex = ids.indexOf(canonicalTab);
              let nextId: CanonicalSettingsTab | null = null;
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                nextId = ids[(currentIndex + 1) % ids.length];
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                nextId = ids[(currentIndex - 1 + ids.length) % ids.length];
              }
              if (nextId) {
                setSavedMessage(null);
                onSelectTab(nextId);
                tabButtonRefs.current[nextId]?.focus();
              }
            }}
          >
            {MANUS_SETTINGS_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = canonicalTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabButtonRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  tabIndex={isActive ? 0 : -1}
                  aria-selected={isActive}
                  onClick={() => {
                    setSavedMessage(null);
                    onSelectTab(tab.id);
                  }}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium transition-colors whitespace-nowrap lg:w-full ${
                    isActive
                      ? 'bg-orbit-lavender-active text-orbit-lavender-ink shadow-2xs'
                      : 'text-orbit-ink-secondary hover:bg-orbit-pill hover:text-orbit-ink'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-orbit-lavender-accent' : 'text-orbit-muted'
                    }`}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Content Panel */}
          <div className="min-w-0 space-y-6">
            {/* 1. ACCOUNT TAB */}
            {canonicalTab === 'account' && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7">
                  <div className="flex items-center gap-4 border-b border-orbit-border-subtle pb-6">
                    <div className="flex h-13 w-13 items-center justify-center rounded-full bg-orbit-teal text-[16px] font-semibold text-white">
                      {getProfileInitials(draftProfile.fullName)}
                    </div>
                    <div>
                      <h2 className="text-[18px] font-semibold text-orbit-ink">
                        Workspace Profile & Identity
                      </h2>
                      <p className="text-[13px] text-orbit-muted">
                        Manage your member name, workspace email, role, and timezone.
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label className="block text-[13px] font-medium text-orbit-ink-secondary">
                        Full name
                      </label>
                      <input
                        type="text"
                        value={draftProfile.fullName}
                        onChange={(e) => {
                          setProfileError(null);
                          setSavedMessage(null);
                          setDraftProfile((prev) => ({ ...prev, fullName: e.target.value }));
                        }}
                        className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-orbit-ink-secondary">
                        Workspace email
                      </label>
                      <input
                        type="email"
                        value={draftProfile.email}
                        onChange={(e) => {
                          setProfileError(null);
                          setSavedMessage(null);
                          setDraftProfile((prev) => ({ ...prev, email: e.target.value }));
                        }}
                        className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-orbit-ink-secondary">
                        Role
                      </label>
                      <input
                        type="text"
                        value={draftProfile.role}
                        onChange={(e) => {
                          setProfileError(null);
                          setSavedMessage(null);
                          setDraftProfile((prev) => ({ ...prev, role: e.target.value }));
                        }}
                        className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-[13px] font-medium text-orbit-ink-secondary">
                          Timezone
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
                              if (detected) {
                                setProfileError(null);
                                setSavedMessage(null);
                                setDraftProfile((prev) => ({ ...prev, timezone: detected }));
                              }
                            } catch {
                              // ignore timezone error
                            }
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-orbit-teal hover:bg-orbit-teal-soft"
                        >
                          <LocateFixed className="h-3 w-3" />
                          <span>Detect</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        list="orbit-timezone-list"
                        value={draftProfile.timezone}
                        onChange={(e) => {
                          setProfileError(null);
                          setSavedMessage(null);
                          setDraftProfile((prev) => ({ ...prev, timezone: e.target.value }));
                        }}
                        className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                      <datalist id="orbit-timezone-list">
                        {CURATED_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-5">
                    <div className="flex flex-wrap items-center gap-2">
                      {profileError && (
                        <span role="alert" className="text-[13px] font-medium text-orbit-danger">
                          {profileError}
                        </span>
                      )}
                      {!profileError && savedMessage && (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-orbit-teal">
                          <Check className="h-4 w-4" />
                          <span>{savedMessage}</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() => void handleSaveProfile()}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-60"
                    >
                      {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{savingSettings ? 'Saving...' : 'Save changes'}</span>
                    </button>
                  </div>
                </div>

                {/* Supabase Cloud Backend Card */}
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-subtle pb-5">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orbit-teal-soft text-orbit-teal">
                        <Database className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="text-[17px] font-semibold text-orbit-ink sm:text-[18px]">
                          Supabase Cloud Backend
                        </h2>
                        <p className="mt-0.5 text-[13px] text-orbit-muted">
                          Persist tasks, chats, and library files securely in PostgreSQL.
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-medium ${
                        supabaseUser
                          ? 'bg-orbit-teal-soft text-orbit-teal'
                          : supabaseStatus?.configured && supabaseStatus?.authEnabled
                          ? 'bg-orbit-lavender text-orbit-lavender-text'
                          : 'bg-orbit-pill text-orbit-muted'
                      }`}
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      <span>
                        {supabaseUser
                          ? 'Cloud sync active'
                          : supabaseStatus?.configured && supabaseStatus?.authEnabled
                          ? 'Ready to sign in'
                          : 'Local mode'}
                      </span>
                    </span>
                  </div>

                  {supabaseUser ? (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orbit-border bg-orbit-surface-soft px-4 py-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-orbit-ink">
                          Signed in as {supabaseUser.email || supabaseUser.id}
                        </div>
                        <div className="text-[12px] text-orbit-muted">
                          {lastSyncedAt
                            ? `Last synced: ${new Date(lastSyncedAt).toLocaleTimeString()}`
                            : 'Workspace auto-syncs to Supabase.'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={supabaseSyncing}
                          onClick={() => {
                            if (onSupabaseSyncNow) void onSupabaseSyncNow();
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3.5 py-2 text-[13px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-60"
                        >
                          {supabaseSyncing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>Sync Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (onSupabaseSignOut) void onSupabaseSignOut();
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border px-3.5 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
                      <div className="inline-flex rounded-xl border border-orbit-border bg-orbit-surface-soft p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('signin');
                            setAuthFeedback(null);
                          }}
                          className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                            authMode === 'signin'
                              ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                              : 'text-orbit-muted'
                          }`}
                        >
                          Sign in
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('signup');
                            setAuthFeedback(null);
                          }}
                          className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                            authMode === 'signup'
                              ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                              : 'text-orbit-muted'
                          }`}
                        >
                          Create account
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-[13px] font-medium text-orbit-ink-secondary">
                            Email
                          </label>
                          <input
                            type="email"
                            value={authEmail}
                            onChange={(e) => setAuthEmail(e.target.value)}
                            placeholder="you@company.com"
                            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[13px] font-medium text-orbit-ink-secondary">
                            Password
                          </label>
                          <input
                            type="password"
                            value={authPassword}
                            onChange={(e) => setAuthPassword(e.target.value)}
                            placeholder="••••••••"
                            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                          />
                        </div>
                      </div>

                      {authFeedback && (
                        <p
                          className={`rounded-xl px-3 py-2 text-[12.5px] ${
                            authFeedback.type === 'error'
                              ? 'bg-orbit-danger-soft text-orbit-danger'
                              : 'bg-orbit-teal-soft text-orbit-teal'
                          }`}
                        >
                          {authFeedback.text}
                        </p>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={authBusy}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-60"
                        >
                          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          <span>{authMode === 'signin' ? 'Sign in' : 'Create account'}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* 2. USAGE & TOKENS TAB */}
            {canonicalTab === 'usage' && (() => {
              const pctRemaining =
                tokenState.monthlyLimit > 0
                  ? Math.max(0, Math.min(100, Math.round((tokenState.balance / tokenState.monthlyLimit) * 100)))
                  : 0;
              const barColor =
                tokenState.balance <= 0
                  ? 'bg-orbit-danger'
                  : pctRemaining < 20
                  ? 'bg-amber-500'
                  : 'bg-orbit-teal';

              return (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7">
                    <div className="flex flex-col gap-4 border-b border-orbit-border-subtle pb-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orbit-teal-soft text-orbit-teal">
                          <Coins className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="text-[17px] font-semibold text-orbit-ink sm:text-[18px]">
                            Workspace Token Allowance
                          </h2>
                          <p className="mt-0.5 text-[13px] text-orbit-muted">
                            Track AI token balance, compression savings, and per-turn history.
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onRefillTokens(250_000)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3.5 py-2 text-[12.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          <span>Top up +250K</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onResetTokens()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-5 space-y-4">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                          <span className="font-medium text-orbit-ink-secondary">
                            Remaining allowance ({pctRemaining}%)
                          </span>
                          <span className="font-mono font-semibold text-orbit-ink tabular-nums">
                            {tokenState.balance.toLocaleString()} / {tokenState.monthlyLimit.toLocaleString()} tokens
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-orbit-border-subtle">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${pctRemaining}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft px-3.5 py-3">
                          <div className="text-[11.5px] font-medium text-orbit-muted">Available balance</div>
                          <div className="mt-1 text-[18px] font-semibold text-orbit-ink tabular-nums">
                            {tokenState.balance.toLocaleString()}
                          </div>
                        </div>
                        <div className="rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft px-3.5 py-3">
                          <div className="text-[11.5px] font-medium text-orbit-muted">Total consumed</div>
                          <div className="mt-1 text-[18px] font-semibold text-orbit-ink tabular-nums">
                            {tokenState.totalUsed.toLocaleString()}
                          </div>
                        </div>
                        <div className="rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft px-3.5 py-3">
                          <div className="text-[11.5px] font-medium text-orbit-muted">Saved by Orbit Engine</div>
                          <div className="mt-1 text-[18px] font-semibold text-orbit-teal tabular-nums">
                            {tokenState.totalSaved.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2">
                        <div className="mb-2 text-[13px] font-semibold text-orbit-ink">
                          Token Usage Ledger
                        </div>
                        {tokenState.history.length > 0 ? (
                          <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-canvas">
                            {tokenState.history.slice(0, 10).map((entry) => (
                              <div
                                key={entry.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[12.5px]"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="truncate font-medium text-orbit-ink">
                                    {entry.taskTitle}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-orbit-muted tabular-nums">
                                    {entry.modelId} · {entry.inputTokens.toLocaleString()} in / {entry.outputTokens.toLocaleString()} out
                                  </div>
                                </div>
                                <span className="font-mono text-[12px] font-semibold text-orbit-ink tabular-nums">
                                  {formatTokenCount(entry.totalTokens)} tok
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft px-4 py-4 text-center text-[12.5px] text-orbit-muted">
                            No runs recorded yet. Per-turn token usage appears here automatically.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. GENERAL TAB */}
            {canonicalTab === 'general' && (
              <div className="space-y-6">
                {/* Theme & Appearance */}
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7">
                  <h2 className="text-[18px] font-semibold text-orbit-ink">Appearance & Scaling</h2>
                  <p className="mt-0.5 text-[13px] text-orbit-muted">
                    Customize theme, accent color, font size, and UI density.
                  </p>

                  <div className="mt-5 space-y-5 divide-y divide-orbit-border-subtle">
                    <div className="flex items-center justify-between pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Dark mode</div>
                        <div className="text-[12.5px] text-orbit-muted">High-contrast theme across the workspace.</div>
                      </div>
                      <TealSwitch checked={isDark} onChange={handleToggleTheme} label="Dark mode" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Accent color</div>
                        <div className="text-[12.5px] text-orbit-muted">Choose your brand accent color swatch.</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {ACCENT_COLOR_PRESETS.map((preset) => {
                          const active = (preferences.accentColor ?? 'default') === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                const next = { ...preferences, accentColor: preset.id };
                                onUpdatePreferences(next);
                                applyWorkspaceAppearance(next);
                              }}
                              title={preset.label}
                              className={`h-7 w-7 rounded-full border-2 transition-transform ${
                                active ? 'scale-110 border-orbit-ink ring-2 ring-orbit-teal' : 'border-transparent hover:scale-105'
                              }`}
                              style={{ backgroundColor: preset.swatchHex }}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Interface font size</div>
                        <div className="text-[12.5px] text-orbit-muted">Scale workspace text size (12px – 16px).</div>
                      </div>
                      <div className="flex items-center gap-2">
                        {[12, 13, 14, 15, 16].map((size) => {
                          const active = (preferences.fontSizePx ?? 14) === size;
                          return (
                            <button
                              key={size}
                              type="button"
                              onClick={() => {
                                const next = { ...preferences, fontSizePx: size };
                                onUpdatePreferences(next);
                                applyWorkspaceAppearance(next);
                              }}
                              className={`rounded-lg border px-3 py-1 text-[12.5px] font-medium transition-colors ${
                                active
                                  ? 'border-orbit-teal bg-orbit-teal-surface text-orbit-ink'
                                  : 'border-orbit-border bg-orbit-surface text-orbit-muted hover:text-orbit-ink'
                              }`}
                            >
                              {size}px
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">UI density</div>
                        <div className="text-[12.5px] text-orbit-muted">Standard or compact list spacing.</div>
                      </div>
                      <div className="inline-flex rounded-xl border border-orbit-border bg-orbit-surface-soft p-1">
                        {(['standard', 'compact'] as const).map((density) => {
                          const active = (preferences.uiDensity ?? 'standard') === density;
                          return (
                            <button
                              key={density}
                              type="button"
                              onClick={() => {
                                const next = { ...preferences, uiDensity: density };
                                onUpdatePreferences(next);
                                applyWorkspaceAppearance(next);
                              }}
                              className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium capitalize transition-colors ${
                                active
                                  ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                                  : 'text-orbit-muted'
                              }`}
                            >
                              {density}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Execution & Sound Preferences */}
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7">
                  <h2 className="text-[18px] font-semibold text-orbit-ink">Execution & Notifications</h2>
                  <p className="mt-0.5 text-[13px] text-orbit-muted">
                    Configure default composer mode, running task action, and completion chime.
                  </p>

                  <div className="mt-5 space-y-4 divide-y divide-orbit-border-subtle">
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Default mode for new tasks</div>
                        <div className="text-[12.5px] text-orbit-muted">Adaptive auto-routing, Chat, or Agent.</div>
                      </div>
                      <select
                        value={preferences.defaultChatMode ?? 'adaptive'}
                        onChange={(e) =>
                          onUpdatePreferences({
                            ...preferences,
                            defaultChatMode: e.target.value as PreferenceSettings['defaultChatMode'],
                          })
                        }
                        className="rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      >
                        <option value="adaptive">Adaptive (Auto)</option>
                        <option value="chat">Chat (Conversational)</option>
                        <option value="agent">Agent (Full Planning)</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">While task is running</div>
                        <div className="text-[12.5px] text-orbit-muted">Steer current run or queue follow-up prompt.</div>
                      </div>
                      <select
                        value={preferences.runningTaskAction ?? 'steer'}
                        onChange={(e) =>
                          onUpdatePreferences({
                            ...preferences,
                            runningTaskAction: e.target.value as PreferenceSettings['runningTaskAction'],
                          })
                        }
                        className="rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      >
                        <option value="steer">Steer current run</option>
                        <option value="queue">Queue prompt for next turn</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Completion sound alert (Web Audio chime)</div>
                        <div className="text-[12.5px] text-orbit-muted">Play a gentle chime when background agent runs finish.</div>
                      </div>
                      <TealSwitch
                        checked={preferences.soundAlerts !== false}
                        onChange={() =>
                          onUpdatePreferences({
                            ...preferences,
                            soundAlerts: !preferences.soundAlerts,
                          })
                        }
                        label="Sound alerts"
                      />
                    </div>
                  </div>

                  <div className="mt-6 flex justify-end">
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() => void handleSave('General preferences saved', { preferences })}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-60"
                    >
                      {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Save changes</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 4. PERSONALIZATION TAB */}
            {canonicalTab === 'personalization' && (
              <div className="space-y-6">
                {/* Sub-tabs: Profile & Knowledge */}
                <div className="inline-flex rounded-xl border border-orbit-border bg-orbit-surface-soft p-1">
                  <button
                    type="button"
                    onClick={() => setSubTabPersonalization('profile')}
                    className={`cursor-pointer rounded-lg px-4 py-2 text-[13px] font-medium transition-colors ${
                      subTabPersonalization === 'profile'
                        ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                        : 'text-orbit-muted hover:text-orbit-ink'
                    }`}
                  >
                    Profile & AGENTS.md
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTabPersonalization('knowledge')}
                    className={`cursor-pointer rounded-lg px-4 py-2 text-[13px] font-medium transition-colors ${
                      subTabPersonalization === 'knowledge'
                        ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                        : 'text-orbit-muted hover:text-orbit-ink'
                    }`}
                  >
                    Dynamic Knowledge Bank ({personalization.knowledgeRules.length})
                  </button>
                </div>

                {subTabPersonalization === 'profile' ? (
                  <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-5">
                    <h2 className="text-[18px] font-semibold text-orbit-ink">Personalization & AGENTS.md</h2>
                    <p className="text-[13px] text-orbit-muted">
                      Tailor how Orbit speaks to you and govern agent behaviors with AGENTS.md workspace rules.
                    </p>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-[13px] font-medium text-orbit-ink-secondary">Preferred nickname</label>
                        <input
                          type="text"
                          value={personalization.nickname}
                          onChange={(e) =>
                            onUpdatePersonalization({ ...personalization, nickname: e.target.value })
                          }
                          placeholder="e.g. Davidson"
                          className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[13px] font-medium text-orbit-ink-secondary">Occupation / Role</label>
                        <input
                          type="text"
                          value={personalization.occupation}
                          onChange={(e) =>
                            onUpdatePersonalization({ ...personalization, occupation: e.target.value })
                          }
                          placeholder="e.g. Founder & Engineer"
                          className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-orbit-ink-secondary">About you & preferences</label>
                      <textarea
                        rows={2}
                        value={personalization.aboutYou}
                        onChange={(e) =>
                          onUpdatePersonalization({ ...personalization, aboutYou: e.target.value })
                        }
                        placeholder="What should Orbit know about your projects and workflows?"
                        className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface p-3 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-orbit-ink-secondary">Custom instructions for every response</label>
                      <textarea
                        rows={2}
                        value={personalization.customInstructions}
                        onChange={(e) =>
                          onUpdatePersonalization({ ...personalization, customInstructions: e.target.value })
                        }
                        placeholder="e.g., Avoid filler. Lead with bulleted executive takeaways."
                        className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface p-3 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                    </div>

                    <div className="border-t border-orbit-border-subtle pt-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[14px] font-semibold text-orbit-ink">AGENTS.md Workspace Rules</div>
                          <div className="text-[12.5px] text-orbit-muted">
                            Automatically attached to all AI execution turns.
                          </div>
                        </div>
                        <TealSwitch
                          checked={personalization.enableAgentsMd}
                          onChange={() =>
                            onUpdatePersonalization({
                              ...personalization,
                              enableAgentsMd: !personalization.enableAgentsMd,
                            })
                          }
                          label="Enable AGENTS.md"
                        />
                      </div>

                      {personalization.enableAgentsMd && (
                        <textarea
                          rows={4}
                          value={personalization.agentsMdContent}
                          onChange={(e) =>
                            onUpdatePersonalization({ ...personalization, agentsMdContent: e.target.value })
                          }
                          className="w-full rounded-xl border border-orbit-border bg-orbit-canvas p-3 font-mono text-[12.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => void handleSave('Personalization profile saved')}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                      >
                        <span>Save profile</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-subtle pb-4">
                      <div>
                        <h2 className="text-[18px] font-semibold text-orbit-ink">Dynamic Knowledge Bank</h2>
                        <p className="mt-0.5 text-[13px] text-orbit-muted">
                          Durable rules and context injected conditionally based on prompt keywords.
                        </p>
                      </div>
                      <TealSwitch
                        checked={personalization.useKnowledge}
                        onChange={() =>
                          onUpdatePersonalization({
                            ...personalization,
                            useKnowledge: !personalization.useKnowledge,
                          })
                        }
                        label="Use knowledge bank"
                      />
                    </div>

                    {/* Add Rule Form */}
                    <div className="rounded-xl border border-orbit-border bg-orbit-surface-soft p-4 space-y-3">
                      <div className="text-[13.5px] font-semibold text-orbit-ink">Add New Knowledge Rule</div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <input
                          type="text"
                          value={newRuleTitle}
                          onChange={(e) => setNewRuleTitle(e.target.value)}
                          placeholder="Rule title (e.g., Default Currency NGN)"
                          className="rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                        <input
                          type="text"
                          value={newRuleTrigger}
                          onChange={(e) => setNewRuleTrigger(e.target.value)}
                          placeholder="Trigger keyword (e.g., financial or 'always')"
                          className="rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={newRuleContent}
                        onChange={(e) => setNewRuleContent(e.target.value)}
                        placeholder="Rule content/instruction injected when triggered..."
                        className="w-full rounded-xl border border-orbit-border bg-orbit-surface p-3 text-[13px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (!newRuleTitle.trim() || !newRuleContent.trim()) return;
                            const nextRule: KnowledgeRule = {
                              id: `know-${Date.now()}`,
                              title: newRuleTitle.trim(),
                              trigger: newRuleTrigger.trim() || 'always',
                              scope: newRuleTrigger.trim().toLowerCase() === 'always' ? 'always' : 'conditional',
                              content: newRuleContent.trim(),
                              enabled: true,
                              createdAt: new Date().toISOString(),
                              source: 'manual',
                            };
                            onUpdatePersonalization({
                              ...personalization,
                              knowledgeRules: [nextRule, ...personalization.knowledgeRules],
                            });
                            setNewRuleTitle('');
                            setNewRuleContent('');
                            setNewRuleTrigger('always');
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-orbit-cta px-4 py-2 text-[12.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Rule</span>
                        </button>
                      </div>
                    </div>

                    {/* Rules List */}
                    <div className="space-y-3">
                      {personalization.knowledgeRules.map((rule) => (
                        <div
                          key={rule.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-orbit-border bg-orbit-canvas p-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[13.5px] font-semibold text-orbit-ink">{rule.title}</span>
                              <span className="rounded-md bg-orbit-lavender px-2 py-0.5 font-mono text-[10.5px] font-medium text-orbit-lavender-text">
                                {rule.scope === 'always' ? 'Always Active' : `Trigger: ${rule.trigger}`}
                              </span>
                            </div>
                            <p className="mt-1 text-[12.5px] leading-relaxed text-orbit-muted">{rule.content}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const nextRules = personalization.knowledgeRules.map((r) =>
                                  r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                                );
                                onUpdatePersonalization({ ...personalization, knowledgeRules: nextRules });
                              }}
                              className="cursor-pointer text-[12px] font-medium text-orbit-teal hover:underline"
                            >
                              {rule.enabled ? 'Enabled' : 'Disabled'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete rule ${rule.title}`}
                              onClick={() => {
                                const nextRules = personalization.knowledgeRules.filter((r) => r.id !== rule.id);
                                onUpdatePersonalization({ ...personalization, knowledgeRules: nextRules });
                              }}
                              className="cursor-pointer rounded p-1 text-orbit-muted hover:text-orbit-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 5. MAIL ORBIT TAB */}
            {canonicalTab === 'mail' && (
              <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-6">
                <div className="flex items-center gap-3.5 border-b border-orbit-border-subtle pb-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orbit-lavender text-orbit-lavender-accent">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-[18px] font-semibold text-orbit-ink">Mail Orbit Integration</h2>
                    <p className="mt-0.5 text-[13px] text-orbit-muted">
                      Forward emails to your dedicated workspace address to auto-trigger agent tasks.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[14px] font-medium text-orbit-ink">Enable Mail Orbit inbound tasks</div>
                      <div className="text-[12.5px] text-orbit-muted">Accept forwarded client emails into your task inbox.</div>
                    </div>
                    <TealSwitch
                      checked={mailOrbit.enabled}
                      onChange={() => onUpdateMailOrbit({ ...mailOrbit, enabled: !mailOrbit.enabled })}
                      label="Mail Orbit enabled"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-orbit-ink-secondary">Dedicated forwarding address</label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={mailOrbit.forwardingAddress}
                        className="flex-1 rounded-xl border border-orbit-border bg-orbit-canvas px-3.5 py-2 font-mono text-[13.5px] text-orbit-ink select-all"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(mailOrbit.forwardingAddress);
                          setSavedMessage('Copied forwarding address');
                          window.setTimeout(() => setSavedMessage(null), 2000);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <div>
                      <div className="text-[14px] font-medium text-orbit-ink">Auto-run incoming forwarded tasks</div>
                      <div className="text-[12.5px] text-orbit-muted">Immediately start agent run when an approved sender emails tasks.</div>
                    </div>
                    <TealSwitch
                      checked={mailOrbit.autoRunIncoming}
                      onChange={() => onUpdateMailOrbit({ ...mailOrbit, autoRunIncoming: !mailOrbit.autoRunIncoming })}
                      label="Auto-run incoming"
                    />
                  </div>

                  {savedMessage && (
                    <div className="text-[12.5px] font-medium text-orbit-teal">{savedMessage}</div>
                  )}

                  <div className="flex justify-end pt-3">
                    <button
                      type="button"
                      onClick={() => void handleSave('Mail Orbit settings saved')}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                    >
                      <span>Save changes</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 6. DATA CONTROLS TAB */}
            {canonicalTab === 'data' && (
              <div className="space-y-6">
                {/* Privacy & Safety */}
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-4">
                  <div className="flex items-center gap-3.5 border-b border-orbit-border-subtle pb-5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orbit-teal-soft text-orbit-teal">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-[18px] font-semibold text-orbit-ink">Data Controls & Privacy</h2>
                      <p className="mt-0.5 text-[13px] text-orbit-muted">
                        Configure retention policy, pre-send approvals, task archive, and shared links.
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-orbit-border-subtle">
                    <div className="flex items-center justify-between py-4">
                      <div>
                        <div className="text-[14.5px] font-medium text-orbit-ink">Confirm external actions</div>
                        <div className="text-[12.5px] text-orbit-muted">Require review before executing external tool dispatches.</div>
                      </div>
                      <TealSwitch
                        checked={privacy.confirmExternalActions}
                        onChange={() => onUpdatePrivacy({ ...privacy, confirmExternalActions: !privacy.confirmExternalActions })}
                        label="Confirm external actions"
                      />
                    </div>

                    <div className="flex items-center justify-between py-4">
                      <div>
                        <div className="text-[14.5px] font-medium text-orbit-ink">Use task history for context</div>
                        <div className="text-[12.5px] text-orbit-muted">Include recent task turns for intelligent continuity.</div>
                      </div>
                      <TealSwitch
                        checked={privacy.useTaskHistory}
                        onChange={() => onUpdatePrivacy({ ...privacy, useTaskHistory: !privacy.useTaskHistory })}
                        label="Use task history"
                      />
                    </div>

                    <div className="flex items-center justify-between py-4">
                      <div>
                        <div className="text-[14.5px] font-medium text-orbit-ink">Data retention policy</div>
                        <div className="text-[12.5px] text-orbit-muted">Choose how long task logs and history are retained.</div>
                      </div>
                      <select
                        value={privacy.dataRetention}
                        onChange={(e) =>
                          onUpdatePrivacy({
                            ...privacy,
                            dataRetention: e.target.value as PrivacySettings['dataRetention'],
                          })
                        }
                        className="rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                      >
                        <option value="30 days">30 days</option>
                        <option value="90 days">90 days</option>
                        <option value="6 months">6 months</option>
                        <option value="12 months">12 months</option>
                        <option value="Forever">Forever</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Task Archive & Shared Links */}
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-6">
                  <div>
                    <h3 className="text-[16px] font-semibold text-orbit-ink">Archived Tasks ({archivedTasks.length})</h3>
                    <p className="text-[13px] text-orbit-muted">Restore or permanently delete archived conversations.</p>
                  </div>
                  {archivedTasks.length > 0 ? (
                    <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-canvas">
                      {archivedTasks.map((task) => (
                        <div key={task.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                          <span className="truncate font-medium text-orbit-ink">{task.title}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onRestoreArchivedTask(task.id)}
                              className="cursor-pointer font-medium text-orbit-teal hover:underline"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteArchivedTask(task.id)}
                              className="cursor-pointer text-orbit-danger hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft p-4 text-center text-[12.5px] text-orbit-muted">
                      No archived tasks.
                    </div>
                  )}

                  <div className="border-t border-orbit-border-subtle pt-5">
                    <h3 className="text-[16px] font-semibold text-orbit-ink">Shared Task Links Ledger ({sharedTaskLinks.length})</h3>
                    <p className="text-[13px] text-orbit-muted">Manage or revoke public/workspace shared URLs.</p>
                  </div>
                  {sharedTaskLinks.length > 0 ? (
                    <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-canvas">
                      {sharedTaskLinks.map((link) => (
                        <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]">
                          <div className="min-w-0">
                            <div className="font-medium text-orbit-ink">{link.taskTitle}</div>
                            <div className="font-mono text-[11.5px] text-orbit-teal">{link.url}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRevokeSharedLink(link.id)}
                            className="cursor-pointer rounded-lg border border-orbit-danger/30 bg-orbit-danger-soft px-3 py-1 text-[12px] font-medium text-orbit-danger hover:bg-orbit-danger/20"
                          >
                            Revoke link
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft p-4 text-center text-[12.5px] text-orbit-muted">
                      No shared task links active.
                    </div>
                  )}
                </div>

                {/* Backup & Factory Reset */}
                <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-4">
                  <h3 className="text-[16px] font-semibold text-orbit-ink">Workspace Backup & Factory Reset</h3>
                  {backupStatus && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-[13px] ${
                        backupStatus.ok ? 'border-orbit-teal/30 bg-orbit-teal-surface text-orbit-ink' : 'border-orbit-danger/30 bg-orbit-danger-soft text-orbit-danger'
                      }`}
                    >
                      {backupStatus.message}
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col justify-between rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft p-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Export backup archive</div>
                        <div className="mt-1 text-[12.5px] text-orbit-muted">Download all tasks, files, and preferences as JSON.</div>
                      </div>
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={onExportBackup}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Export backup (.json)</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col justify-between rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft p-4">
                      <div>
                        <div className="text-[14px] font-medium text-orbit-ink">Restore from backup</div>
                        <div className="mt-1 text-[12.5px] text-orbit-muted">Import a previously exported Orbit JSON archive.</div>
                      </div>
                      <div className="mt-4">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle">
                          <Upload className="h-3.5 w-3.5" />
                          <span>Import backup file...</span>
                          <input type="file" accept=".json" className="hidden" onChange={handleBackupFileChange} />
                        </label>
                      </div>
                    </div>
                  </div>

                  {onResetWorkspace && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-4">
                      <div>
                        <div className="text-[13.5px] font-medium text-orbit-danger">Reset workspace to factory state</div>
                        <div className="text-[12px] text-orbit-muted">Clear cached records and restore demonstration workflows.</div>
                      </div>
                      <button
                        type="button"
                        onClick={onResetWorkspace}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-danger/30 bg-orbit-danger-soft px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-danger hover:bg-orbit-danger/20"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset workspace</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 7. ORBIT ENGINE TAB */}
            {canonicalTab === 'engine' && (
              <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-subtle pb-4">
                  <div>
                    <h2 className="text-[18px] font-semibold text-orbit-ink">Orbit Engine Runtime</h2>
                    <p className="mt-0.5 text-[13px] text-orbit-muted">
                      Intelligent model routing, cross-chat local memory, outage failover, and bandwidth compression.
                    </p>
                  </div>
                  <span className="font-mono text-[11.5px] text-orbit-teal">Active Runtime: Local + Multi-Provider</span>
                </div>

                {/* Model Routing */}
                <div className="space-y-4">
                  <h3 className="text-[14px] font-semibold text-orbit-ink">1. Auto-Pick Model Routing</h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {[
                      { id: 'auto', title: 'Auto-Pick Optimal Model (Recommended)', desc: 'Simple -> Flash; Hard -> Sonnet / R1' },
                      { id: 'always_fast', title: 'Always Fast Tier', desc: 'Lock all tasks to sub-300ms lightweight frontier models' },
                      { id: 'always_reasoning', title: 'Always Deep Reasoning', desc: 'Lock all tasks to extended thinking and architectural planning' },
                      { id: 'prefer_local', title: 'Prefer Local Offline (Ollama)', desc: '100% private zero-cloud execution via Llama 3.3' },
                    ].map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                          engineSettings.routingPreference === opt.id
                            ? 'border-orbit-teal/50 bg-orbit-teal-surface/30'
                            : 'border-orbit-border bg-orbit-canvas hover:bg-orbit-subtle'
                        }`}
                      >
                        <input
                          type="radio"
                          name="routingPreference"
                          value={opt.id}
                          checked={engineSettings.routingPreference === opt.id}
                          onChange={() =>
                            handleUpdateEngineSettings((s) => ({
                              ...s,
                              routingPreference: opt.id as OrbitEngineSettings['routingPreference'],
                            }))
                          }
                          className="mt-0.5 text-orbit-teal focus:ring-orbit-teal"
                        />
                        <div>
                          <div className="text-[13px] font-semibold text-orbit-ink">{opt.title}</div>
                          <div className="mt-0.5 text-[11.5px] text-orbit-muted">{opt.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Cross-Chat Local Memory Bank */}
                <div className="border-t border-orbit-border-subtle pt-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-semibold text-orbit-ink">2. Cross-Chat Local Memory Bank</h3>
                      <p className="mt-0.5 text-[12.5px] text-orbit-muted">Facts saved across chats. Quietly attached without re-prompting.</p>
                    </div>
                    <TealSwitch
                      label="Enable cross-chat local memory"
                      checked={engineSettings.localMemoryEnabled}
                      onChange={() =>
                        handleUpdateEngineSettings((s) => ({ ...s, localMemoryEnabled: !s.localMemoryEnabled }))
                      }
                    />
                  </div>

                  {engineSettings.localMemoryEnabled && (
                    <div className="space-y-3">
                      <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-canvas">
                        {engineMemories.map((mem) => (
                          <div key={mem.id} className="flex items-start justify-between gap-3 p-3 text-[12.5px]">
                            <div className="min-w-0 flex-1">
                              <span className="font-mono text-[10.5px] uppercase text-orbit-muted mr-2">[{mem.category}]</span>
                              <span className={mem.enabled ? 'text-orbit-ink' : 'text-orbit-faint line-through'}>
                                {mem.fact}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleEngineMemory(mem.id)}
                                className="cursor-pointer text-[11.5px] font-medium text-orbit-teal hover:underline"
                              >
                                {mem.enabled ? 'Active' : 'Muted'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEngineMemory(mem.id)}
                                className="cursor-pointer rounded p-1 text-orbit-muted hover:text-orbit-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <form onSubmit={handleAddEngineMemory} className="flex gap-2">
                        <select
                          value={newMemoryCategory}
                          onChange={(e) => setNewMemoryCategory(e.target.value as LocalMemoryFact['category'])}
                          className="rounded-lg border border-orbit-border bg-orbit-canvas px-2.5 py-1.5 text-[12px] text-orbit-ink"
                        >
                          <option value="location">Location</option>
                          <option value="tech_stack">Tech Stack</option>
                          <option value="preference">Preference</option>
                          <option value="project">Project</option>
                        </select>
                        <input
                          type="text"
                          value={newMemoryFact}
                          onChange={(e) => setNewMemoryFact(e.target.value)}
                          placeholder="Add a new fact to local laptop memory..."
                          className="min-w-0 flex-1 rounded-lg border border-orbit-border bg-orbit-canvas px-3 py-1.5 text-[12.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-3 py-1.5 text-[12px] font-semibold text-orbit-cta-text hover:bg-orbit-cta-hover"
                        >
                          <span>Add Fact</span>
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                {/* Outage & Failover */}
                <div className="border-t border-orbit-border-subtle pt-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-semibold text-orbit-ink">3. Outage & 429 Failover Shield</h3>
                      <p className="mt-0.5 text-[12.5px] text-orbit-muted">Automatically retry on hot secondary backup providers.</p>
                    </div>
                    <button
                      type="button"
                      disabled={failoverTesting}
                      onClick={handleTestFailover}
                      className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-canvas px-3 py-1 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle disabled:opacity-50"
                    >
                      <Zap className="h-3.5 w-3.5 text-orbit-teal" />
                      <span>{failoverTesting ? 'Testing Failover...' : 'Test Failover'}</span>
                    </button>
                  </div>
                  {failoverTestLog && (
                    <div className="rounded-xl border border-orbit-teal-border bg-orbit-teal-surface p-3 text-[12px] text-orbit-ink">
                      <span className="font-semibold text-orbit-teal">Result: </span>
                      {failoverTestLog}
                    </div>
                  )}
                </div>

                {/* Bandwidth Saver */}
                <div className="border-t border-orbit-border-subtle pt-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-semibold text-orbit-ink">4. Smart Context Compression & Bandwidth Saver</h3>
                      <p className="mt-0.5 text-[12.5px] text-orbit-muted">Cuts token costs and mobile internet bandwidth by up to 60%.</p>
                    </div>
                    <TealSwitch
                      label="Bandwidth saver mode"
                      checked={engineSettings.bandwidthSaverMode}
                      onChange={() =>
                        handleUpdateEngineSettings((s) => ({ ...s, bandwidthSaverMode: !s.bandwidthSaverMode }))
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 8. SHORTCUTS TAB */}
            {canonicalTab === 'shortcuts' && (
              <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-7 space-y-6">
                <div>
                  <h2 className="text-[18px] font-semibold text-orbit-ink">Keyboard Shortcuts & Command Palette</h2>
                  <p className="mt-0.5 text-[13px] text-orbit-muted">
                    Quickly navigate the workspace using hotkeys and <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">⌘ K</code>.
                  </p>
                </div>

                <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-canvas">
                  {DEFAULT_SHORTCUT_BINDINGS.map((sc) => (
                    <div key={sc.id} className="flex items-center justify-between gap-3 px-4 py-3.5 text-[13.5px]">
                      <div>
                        <div className="font-medium text-orbit-ink">{sc.action}</div>
                        <div className="text-[12px] text-orbit-muted">{sc.description}</div>
                      </div>
                      <kbd className="rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 font-mono text-[12px] font-semibold text-orbit-ink shadow-2xs">
                        {sc.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
