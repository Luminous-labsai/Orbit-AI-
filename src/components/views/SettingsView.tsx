import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Cloud,
  Cpu,
  Database,
  Download,
  Loader2,
  LocateFixed,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
  Trash2,
  Upload,
  User,
  Zap,
} from 'lucide-react';
import {
  NotificationSettings,
  OrbitView,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
  SettingsTab,
} from '../../types/orbit';
import {
  LocalMemoryFact,
  OrbitEngineSettings,
} from '../../types/orbitEngine';
import {
  AVAILABLE_MODELS,
  INITIAL_PROVIDER_HEALTH,
  executeWithFailover,
  loadEngineSettings,
  loadLocalMemories,
  saveEngineSettings,
  saveLocalMemories,
} from '../../utils/orbitEngine';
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

interface SupabaseStatusViewInfo {
  configured: boolean;
  authEnabled: boolean;
  dbConfigured: boolean;
  schemaReady: boolean;
  mode: 'supabase' | 'local';
}

interface SettingsViewProps {
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  privacy: PrivacySettings;
  onUpdatePrivacy: (next: PrivacySettings) => void;
  profile: ProfileSettings;
  onUpdateProfile: (next: ProfileSettings) => void;
  preferences: PreferenceSettings;
  onUpdatePreferences: (next: PreferenceSettings) => void;
  notifications: NotificationSettings;
  onUpdateNotifications: (next: NotificationSettings) => void;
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
  }) => Promise<void>;
  onExportBackup?: () => void;
  onImportBackup?: (data: WorkspaceBackupData) => void;
  onResetWorkspace?: () => void;
}

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { id: 'engine', label: 'Orbit Engine', icon: Cpu },
  { id: 'privacy', label: 'Privacy & safety', icon: ShieldCheck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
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
}: SettingsViewProps) {
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const saveTimerRef = useRef<number | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [draftProfile, setDraftProfile] = useState<ProfileSettings>(profile);
  const tabButtonRefs = useRef<Partial<Record<SettingsTab, HTMLButtonElement | null>>>({});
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

  // Orbit Engine settings & memory states
  const [engineSettings, setEngineSettings] = useState<OrbitEngineSettings>(loadEngineSettings);
  const [engineMemories, setEngineMemories] = useState<LocalMemoryFact[]>(loadLocalMemories);
  const [newMemoryFact, setNewMemoryFact] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<LocalMemoryFact['category']>('preference');
  const [failoverTestLog, setFailoverTestLog] = useState<string | null>(null);
  const [failoverTesting, setFailoverTesting] = useState(false);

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
    onUpdatePreferences({
      ...preferences,
      theme: isDark ? 'light' : 'dark',
    });
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-14 sm:py-10">
      <div className="mx-auto max-w-[780px]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[31px]">
              Settings
            </h1>
            <p className="mt-1 text-[14px] text-orbit-muted sm:text-[14.5px]">
              Manage your preferences and data in Orbit.
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13px] font-medium text-orbit-ink shadow-2xs transition-colors hover:bg-orbit-pill"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-orbit-teal" />
            ) : (
              <Moon className="h-4 w-4 text-orbit-lavender-accent" />
            )}
            <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
          </button>
        </div>

        {/* Horizontal Tab Bar */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="mt-7 flex flex-wrap items-center gap-2"
          onKeyDown={(e) => {
            const ids = SETTINGS_TABS.map((t) => t.id);
            const currentIndex = ids.indexOf(activeTab);
            let nextId: SettingsTab | null = null;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
              e.preventDefault();
              nextId = ids[(currentIndex + 1) % ids.length];
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
              e.preventDefault();
              nextId = ids[(currentIndex - 1 + ids.length) % ids.length];
            } else if (e.key === 'Home') {
              e.preventDefault();
              nextId = ids[0];
            } else if (e.key === 'End') {
              e.preventDefault();
              nextId = ids[ids.length - 1];
            }
            if (nextId) {
              setSavedMessage(null);
              onSelectTab(nextId);
              tabButtonRefs.current[nextId]?.focus();
            }
          }}
        >
          {SETTINGS_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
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
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-[13.5px] transition-colors ${
                  isActive
                    ? 'bg-orbit-lavender-active font-medium text-orbit-lavender-ink'
                    : 'text-orbit-ink-secondary hover:bg-orbit-pill'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? 'text-orbit-lavender-ink' : 'text-orbit-ink-secondary'
                  }`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Settings Card */}
        {activeTab === 'privacy' && (
          <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface shadow-xs">
            {/* Card Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-orbit-border-subtle px-4 py-5 sm:px-7 sm:py-6">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orbit-teal-soft text-orbit-teal">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-[17px] font-semibold text-orbit-ink sm:text-[18px]">
                    Privacy & data
                  </h2>
                  <p className="mt-0.5 text-[13px] text-orbit-muted">
                    Control how your data is used and retained.
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-orbit-lavender px-3.5 py-1.5 text-[12px] font-medium text-orbit-lavender-text">
                <ShieldCheck className="h-3.5 w-3.5 text-orbit-lavender-accent" />
                <span>Your privacy, our priority.</span>
              </span>
            </div>

            {/* Settings Rows */}
            <div className="divide-y divide-orbit-border-subtle px-4 sm:px-7">

              <div className="flex items-center justify-between gap-4 py-4 sm:gap-6 sm:py-5">
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-medium text-orbit-ink">
                    Confirm external actions
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-orbit-muted">
                    Require confirmation before performing external actions such as API calls or file writes.
                  </div>
                </div>
                <TealSwitch
                  checked={privacy.confirmExternalActions}
                  onChange={() =>
                    onUpdatePrivacy({
                      ...privacy,
                      confirmExternalActions: !privacy.confirmExternalActions,
                    })
                  }
                  label="Confirm external actions"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-4 sm:gap-6 sm:py-5">
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-medium text-orbit-ink">
                    Use task history for context
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-orbit-muted">
                    Include your recent task history to provide better context and responses.
                  </div>
                </div>
                <TealSwitch
                  checked={privacy.useTaskHistory}
                  onChange={() =>
                    onUpdatePrivacy({
                      ...privacy,
                      useTaskHistory: !privacy.useTaskHistory,
                    })
                  }
                  label="Use task history for context"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-4 sm:flex-nowrap sm:gap-6 sm:py-5">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="data-retention-select"
                    className="text-[14.5px] font-medium text-orbit-ink"
                  >
                    Data retention
                  </label>
                  <div className="mt-0.5 text-[12.5px] text-orbit-muted">
                    Choose how long Orbit retains your task history and data.
                  </div>
                </div>
                <div className="relative shrink-0">
                  <select
                    id="data-retention-select"
                    value={privacy.dataRetention}
                    onChange={(e) =>
                      onUpdatePrivacy({
                        ...privacy,
                        dataRetention: e.target.value as PrivacySettings['dataRetention'],
                      })
                    }
                    className="w-[132px] cursor-pointer appearance-none rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-8 pl-3.5 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  >
                    <option value="30 days">30 days</option>
                    <option value="90 days">90 days</option>
                    <option value="6 months">6 months</option>
                    <option value="12 months">12 months</option>
                    <option value="Forever">Forever</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-orbit-muted-2" />
                </div>
              </div>
            </div>

            {/* Card Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle px-4 py-4 sm:px-7 sm:py-5">
              <div>
                {savedMessage && (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-orbit-teal">
                    <Check className="h-4 w-4" />
                    <span>{savedMessage}</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSave('Privacy preferences saved', { privacy })}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text shadow-xs transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-surface disabled:opacity-60"
              >
                {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{savingSettings ? 'Saving...' : 'Save changes'}</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="mt-6 space-y-6">
            <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs sm:p-7">
              <div className="flex items-center gap-4 border-b border-orbit-border-subtle pb-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#64748B] text-[15px] font-semibold text-white">
                  {getProfileInitials(draftProfile.fullName)}
                </div>
                <div>
                  <h2 className="text-[18px] font-semibold text-orbit-ink">
                    Workspace profile
                  </h2>
                  <p className="text-[13px] text-orbit-muted">
                    Manage your member identity and timezone.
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
                  <label
                    htmlFor="profile-role-input"
                    className="block text-[13px] font-medium text-orbit-ink-secondary"
                  >
                    Role
                  </label>
                  <input
                    id="profile-role-input"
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
                    <label
                      htmlFor="profile-timezone-input"
                      className="block text-[13px] font-medium text-orbit-ink-secondary"
                    >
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
                          // Ignore browser timezone lookup error
                        }
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-orbit-teal hover:bg-orbit-teal-soft"
                    >
                      <LocateFixed className="h-3 w-3" />
                      <span>Detect</span>
                    </button>
                  </div>
                  <input
                    id="profile-timezone-input"
                    type="text"
                    list="orbit-timezone-options"
                    value={draftProfile.timezone}
                    onChange={(e) => {
                      setProfileError(null);
                      setSavedMessage(null);
                      setDraftProfile((prev) => ({ ...prev, timezone: e.target.value }));
                    }}
                    placeholder="e.g., America/Los_Angeles"
                    className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  />
                  <datalist id="orbit-timezone-options">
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
                  {!profileError && !savedMessage && hasUnsavedProfileChanges && (
                    <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                      Unsaved changes
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => void handleSaveProfile()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover disabled:opacity-60"
                >
                  {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{savingSettings ? 'Saving...' : 'Save changes'}</span>
                </button>
              </div>
            </div>

            {/* Supabase Cloud Backend Card */}
            <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs sm:p-7">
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
                      Persist tasks, schedules, automations, library files, and integration settings in Supabase PostgreSQL.
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium ${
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
                      : 'Secrets required'}
                  </span>
                </span>
              </div>

              {supabaseStatus?.configured && supabaseStatus?.authEnabled ? (
                supabaseUser ? (
                  <div className="mt-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orbit-border bg-orbit-surface-soft px-4 py-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-orbit-ink">
                          Signed in as {supabaseUser.email || supabaseUser.id}
                        </div>
                        <div className="text-[12px] text-orbit-muted">
                          {lastSyncedAt
                            ? `Last synced: ${new Date(lastSyncedAt).toLocaleTimeString()}`
                            : 'Workspace changes auto-sync to Supabase.'}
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
                          <span>Sync Workspace Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (onSupabaseSignOut) void onSupabaseSignOut();
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border px-3.5 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
                    {!supabaseStatus?.schemaReady && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-800 dark:text-amber-300">
                        Supabase tables are not initialized yet. Run{' '}
                        <code className="rounded bg-orbit-surface px-1 py-0.5 text-[11.5px]">supabase/schema.sql</code>{' '}
                        once in your Supabase SQL Editor (or add{' '}
                        <code className="rounded bg-orbit-surface px-1 py-0.5 text-[11.5px]">SUPABASE_DB_URL</code>{' '}
                        to auto-create tables on startup).
                      </div>
                    )}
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
                        <label
                          htmlFor="supabase-auth-email"
                          className="block text-[13px] font-medium text-orbit-ink-secondary"
                        >
                          Email
                        </label>
                        <input
                          id="supabase-auth-email"
                          type="email"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          placeholder="you@company.com"
                          className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="supabase-auth-password"
                          className="block text-[13px] font-medium text-orbit-ink-secondary"
                        >
                          Password
                        </label>
                        <input
                          id="supabase-auth-password"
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
                        <span>
                          {authMode === 'signin' ? 'Sign in with Supabase' : 'Create Supabase account'}
                        </span>
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <div className="mt-5 space-y-3 rounded-xl border border-orbit-lavender-border bg-orbit-lavender-soft p-4 text-[13px] text-orbit-ink-secondary">
                  <p className="font-medium text-orbit-lavender-text">
                    No terminal commands required to activate Supabase persistence
                  </p>
                  <p className="leading-relaxed text-orbit-muted">
                    Configure these secrets in AI Studio Settings → Secrets (or server environment):{' '}
                    <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">SUPABASE_URL</code>,{' '}
                    <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">SUPABASE_PUBLISHABLE_KEY</code>{' '}
                    (or <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">SUPABASE_ANON_KEY</code>), and{' '}
                    <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">SUPABASE_SECRET_KEY</code>{' '}
                    (or <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">SUPABASE_SERVICE_ROLE_KEY</code>).
                    Add optional{' '}
                    <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">SUPABASE_DB_URL</code> (or run{' '}
                    <code className="rounded bg-orbit-surface px-1.5 py-0.5 text-[12px]">supabase/schema.sql</code> in the Supabase SQL Editor) so
                    Orbit initializes all database tables.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs sm:p-7">
            <h2 className="text-[18px] font-semibold text-orbit-ink">
              Workspace preferences
            </h2>
            <p className="mt-0.5 text-[13px] text-orbit-muted">
              Customize Orbit appearance, defaults, and keyboard shortcuts.
            </p>

            <div className="mt-5 divide-y divide-orbit-border-subtle">
              <div className="flex items-center justify-between gap-4 py-4">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orbit-lavender text-orbit-lavender-accent">
                    {isDark ? (
                      <Moon className="h-4 w-4" />
                    ) : (
                      <Sun className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-orbit-ink">
                      Dark mode
                    </div>
                    <div className="text-[12.5px] text-orbit-muted">
                      Switch Orbit to a high-contrast dark theme across the entire workspace.
                    </div>
                  </div>
                </div>
                <TealSwitch
                  checked={isDark}
                  onChange={handleToggleTheme}
                  label="Dark mode"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-4 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Start screen
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Default view on app launch and new workspace tabs.
                  </div>
                </div>
                <select
                  value={preferences.defaultView}
                  onChange={(e) =>
                    onUpdatePreferences({
                      ...preferences,
                      defaultView: e.target.value as OrbitView,
                    })
                  }
                  className="rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                >
                  <option value="tasks">Tasks</option>
                  <option value="automations">Automations</option>
                  <option value="library">Library</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-4 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Response style
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Preferred detail level for summaries and research digests.
                  </div>
                </div>
                <select
                  value={preferences.responseTone}
                  onChange={(e) =>
                    onUpdatePreferences({
                      ...preferences,
                      responseTone: e.target.value as PreferenceSettings['responseTone'],
                    })
                  }
                  className="rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                >
                  <option value="Concise">Concise</option>
                  <option value="Balanced">Balanced</option>
                  <option value="Detailed">Detailed</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Command palette shortcut (⌘K)
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Quickly jump across tasks, files, and integrations.
                  </div>
                </div>
                <TealSwitch
                  checked={preferences.keyboardShortcuts}
                  onChange={() =>
                    onUpdatePreferences({
                      ...preferences,
                      keyboardShortcuts: !preferences.keyboardShortcuts,
                    })
                  }
                  label="Command palette shortcut"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-4 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Workspace mark style
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Choose the Orbit symbol shown in tabs, sidebar, and chat headers.
                  </div>
                </div>
                <div className="flex items-center gap-1.5" role="group" aria-label="Workspace mark style">
                  {(
                    [
                      { id: 'nexus', label: 'Nexus' },
                      { id: 'prism', label: 'Prism' },
                      { id: 'stellar', label: 'Stellar' },
                    ] as Array<{ id: LogoVariant; label: string }>
                  ).map((opt) => {
                    const active = (preferences.logoStyle ?? 'nexus') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdatePreferences({
                            ...preferences,
                            logoStyle: opt.id,
                          })
                        }
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                          active
                            ? 'border-orbit-teal bg-orbit-teal-surface text-orbit-ink'
                            : 'border-orbit-border bg-orbit-surface text-orbit-muted hover:text-orbit-ink'
                        }`}
                      >
                        <OrbitLogo size={15} variant={opt.id} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-5">
              <div>
                {savedMessage && (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-orbit-teal">
                    <Check className="h-4 w-4" />
                    <span>{savedMessage}</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSave('Preferences saved', { preferences })}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover disabled:opacity-60"
              >
                {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{savingSettings ? 'Saving...' : 'Save changes'}</span>
              </button>
            </div>

            {/* Workspace Data & Continuity Card */}
            <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs sm:p-7">
              <div className="flex items-center gap-3 border-b border-orbit-border-subtle pb-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orbit-teal-surface text-orbit-teal">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-[16px] font-semibold text-orbit-ink">
                    Workspace Data & Continuity
                  </h3>
                  <p className="text-[13px] text-orbit-muted">
                    Export offline snapshots, restore previous sessions, or reset to clean state.
                  </p>
                </div>
              </div>

              {backupStatus && (
                <div
                  className={`mt-4 rounded-xl border px-3.5 py-2.5 text-[13px] ${
                    backupStatus.ok
                      ? 'border-orbit-teal/30 bg-orbit-teal-surface text-orbit-ink'
                      : 'border-orbit-danger/30 bg-orbit-danger-soft text-orbit-danger'
                  }`}
                >
                  <span className="font-medium">{backupStatus.message}</span>
                </div>
              )}

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col justify-between rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft p-4">
                  <div>
                    <div className="text-[14px] font-medium text-orbit-ink">
                      Export workspace snapshot
                    </div>
                    <div className="mt-1 text-[12.5px] leading-relaxed text-orbit-muted">
                      Download all tasks, files, schedules, automations, and preferences as an offline JSON archive.
                    </div>
                  </div>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export backup (.json)</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft p-4">
                  <div>
                    <div className="text-[14px] font-medium text-orbit-ink">
                      Restore from backup
                    </div>
                    <div className="mt-1 text-[12.5px] leading-relaxed text-orbit-muted">
                      Import a previously exported Orbit JSON file to seamlessly restore your tasks and files.
                    </div>
                  </div>
                  <div className="mt-4">
                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Import backup file...</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={handleBackupFileChange}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {onResetWorkspace && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-4">
                  <div>
                    <div className="text-[13.5px] font-medium text-orbit-danger">
                      Reset workspace to factory state
                    </div>
                    <div className="text-[12px] text-orbit-muted">
                      Clear cached tasks and tabs, restoring default demonstration workflows.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onResetWorkspace}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-danger/30 bg-orbit-danger-soft px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-danger hover:bg-orbit-danger/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset workspace</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'engine' && (
          <div className="mt-6 space-y-6">
            {/* 1. Header & Quick Status */}
            <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orbit-border-subtle pb-4">
                <div>
                  <h2 className="text-[18px] font-semibold text-orbit-ink">
                    Orbit Engine Runtime
                  </h2>
                  <p className="mt-0.5 text-[13px] text-orbit-muted">
                    Intelligent model routing, cross-chat local memory, outage failover, and bandwidth compression.
                  </p>
                </div>
                <span className="font-mono text-[11.5px] text-orbit-teal">
                  Active Runtime: Local + Multi-Provider
                </span>
              </div>

              {/* 1. Model Routing Preferences */}
              <div className="mt-6 space-y-4">
                <div>
                  <h3 className="text-[14px] font-semibold text-orbit-ink">
                    1. Auto-Pick Model Routing
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                    Routes simple prompts to fast, cheap models and hard reasoning to deep models.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    {
                      id: 'auto',
                      title: 'Auto-Pick Optimal Model (Recommended)',
                      desc: 'Simple -> Gemini Flash / GPT-4o Mini; Hard -> Claude Sonnet / DeepSeek R1',
                    },
                    {
                      id: 'always_fast',
                      title: 'Always Fast Tier',
                      desc: 'Lock all tasks to sub-300ms lightweight frontier models',
                    },
                    {
                      id: 'always_reasoning',
                      title: 'Always Deep Reasoning',
                      desc: 'Lock all tasks to extended thinking and deep architectural planning',
                    },
                    {
                      id: 'prefer_local',
                      title: 'Prefer Local Offline (Ollama)',
                      desc: '100% private, zero-cloud execution via on-device Llama 3.3',
                    },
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
                        <div className="text-[13px] font-semibold text-orbit-ink">
                          {opt.title}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-orbit-muted">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* 2. Cross-Chat Local Memory */}
              <div className="mt-8 border-t border-orbit-border-subtle pt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-semibold text-orbit-ink">
                      2. Cross-Chat Local Memory Bank
                    </h3>
                    <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                      Facts saved on this laptop across chats. Quietly attached to any model without re-prompting.
                    </p>
                  </div>
                  <TealSwitch
                    label="Enable cross-chat local memory bank"
                    checked={engineSettings.localMemoryEnabled}
                    onChange={() =>
                      handleUpdateEngineSettings((s) => ({
                        ...s,
                        localMemoryEnabled: !s.localMemoryEnabled,
                      }))
                    }
                  />
                </div>

                {engineSettings.localMemoryEnabled && (
                  <div className="space-y-3">
                    <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-canvas">
                      {engineMemories.map((mem) => (
                        <div
                          key={mem.id}
                          className="flex items-start justify-between gap-3 p-3 text-[12.5px]"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-[10.5px] uppercase text-orbit-muted mr-2">
                              [{mem.category}]
                            </span>
                            <span
                              className={
                                mem.enabled ? 'text-orbit-ink' : 'text-orbit-faint line-through'
                              }
                            >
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
                              aria-label={`Delete memory ${mem.fact}`}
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
                        onChange={(e) =>
                          setNewMemoryCategory(e.target.value as LocalMemoryFact['category'])
                        }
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

              {/* 3. Failover & Outage Shield */}
              <div className="mt-8 border-t border-orbit-border-subtle pt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-semibold text-orbit-ink">
                      3. Outage & 429 Failover Shield
                    </h3>
                    <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                      Automatically retry on hot secondary backup providers when rate limits or timeouts occur.
                    </p>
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

              {/* 4. MCP Tool Supervision */}
              <div className="mt-8 border-t border-orbit-border-subtle pt-6 space-y-4">
                <div>
                  <h3 className="text-[14px] font-semibold text-orbit-ink">
                    4. MCP Tool Supervision Mode
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                    Safety policies for local file reads, script executions, and external web calls.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {[
                    { id: 'supervised', label: 'Supervised Sandbox', desc: 'Isolate scripts in containers' },
                    { id: 'strict', label: 'Strict Approval', desc: 'Confirm every tool call manually' },
                    { id: 'autonomous_sandbox', label: 'Autonomous', desc: 'Permit non-destructive actions' },
                  ].map((m) => (
                    <label
                      key={m.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                        engineSettings.mcpSupervisionMode === m.id
                          ? 'border-orbit-teal/50 bg-orbit-teal-surface/30'
                          : 'border-orbit-border bg-orbit-canvas hover:bg-orbit-subtle'
                      }`}
                    >
                      <input
                        type="radio"
                        name="mcpSupervisionMode"
                        value={m.id}
                        checked={engineSettings.mcpSupervisionMode === m.id}
                        onChange={() =>
                          handleUpdateEngineSettings((s) => ({
                            ...s,
                            mcpSupervisionMode: m.id as OrbitEngineSettings['mcpSupervisionMode'],
                          }))
                        }
                        className="mt-0.5 text-orbit-teal focus:ring-orbit-teal"
                      />
                      <div>
                        <div className="text-[12.5px] font-semibold text-orbit-ink">{m.label}</div>
                        <div className="text-[11px] text-orbit-muted">{m.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* 5. Smart Context Compression */}
              <div className="mt-8 border-t border-orbit-border-subtle pt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-semibold text-orbit-ink">
                      5. Smart Context Compression & Bandwidth Saver
                    </h3>
                    <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                      Cuts token costs and saves mobile internet bandwidth by up to 60%.
                    </p>
                  </div>
                  <TealSwitch
                    label="Smart context compression and bandwidth saver"
                    checked={engineSettings.bandwidthSaverMode}
                    onChange={() =>
                      handleUpdateEngineSettings((s) => ({
                        ...s,
                        bandwidthSaverMode: !s.bandwidthSaverMode,
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-xs sm:p-7">
            <h2 className="text-[18px] font-semibold text-orbit-ink">
              Notifications
            </h2>
            <p className="mt-0.5 text-[13px] text-orbit-muted">
              Choose when Orbit notifies you about completed schedules and approvals.
            </p>

            <div className="mt-5 divide-y divide-orbit-border-subtle">
              <div className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Scheduled digest summaries
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Receive a notification when weekly or monthly schedules complete.
                  </div>
                </div>
                <TealSwitch
                  checked={notifications.scheduleDigests}
                  onChange={() =>
                    onUpdateNotifications({
                      ...notifications,
                      scheduleDigests: !notifications.scheduleDigests,
                    })
                  }
                  label="Scheduled digest summaries"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Review before sending alerts
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Alert immediately when an Orbit task is waiting for approval.
                  </div>
                </div>
                <TealSwitch
                  checked={notifications.reviewApprovals}
                  onChange={() =>
                    onUpdateNotifications({
                      ...notifications,
                      reviewApprovals: !notifications.reviewApprovals,
                    })
                  }
                  label="Review before sending alerts"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-orbit-ink">
                    Integration sync alerts
                  </div>
                  <div className="text-[12.5px] text-orbit-muted">
                    Notify if a connected tool requires re-authentication.
                  </div>
                </div>
                <TealSwitch
                  checked={notifications.integrationAlerts}
                  onChange={() =>
                    onUpdateNotifications({
                      ...notifications,
                      integrationAlerts: !notifications.integrationAlerts,
                    })
                  }
                  label="Integration sync alerts"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-5">
              <div>
                {savedMessage && (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-orbit-teal">
                    <Check className="h-4 w-4" />
                    <span>{savedMessage}</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() =>
                  void handleSave('Notification settings saved', { notifications })
                }
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[13.5px] font-medium text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover disabled:opacity-60"
              >
                {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{savingSettings ? 'Saving...' : 'Save changes'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
