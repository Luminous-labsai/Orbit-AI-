import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CloudUpload,
  FileText,
  LocateFixed,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  AgentMode,
  LibraryFile,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
} from '../types/orbit';
import {
  ONBOARDING_FOCUS_PRESETS,
  OnboardingFocusId,
  buildOnboardingCompletionState,
  validateOnboardingStep,
} from '../utils/onboardingState';
import { CURATED_TIMEZONES, getProfileInitials } from '../utils/orbitState';
import { LogoVariant, OrbitLogo, TealSwitch } from './OrbitIcons';

interface OnboardingFlowProps {
  initialProfile: ProfileSettings;
  initialPrivacy: PrivacySettings;
  initialPreferences: PreferenceSettings;
  libraryFiles: LibraryFile[];
  onUploadFiles?: (files: FileList) => Promise<void> | void;
  onBackToLanding: () => void;
  onSkipToWorkspace: () => void;
  onComplete: (result: {
    profile: ProfileSettings;
    privacy: PrivacySettings;
    preferences: PreferenceSettings;
    initialPrompt: string;
    initialMode: AgentMode;
    launchInCanvas: boolean;
    runImmediately: boolean;
  }) => void;
}

const MODE_OPTIONS: Array<{
  id: AgentMode;
  label: string;
  summary: string;
}> = [
  {
    id: 'agent',
    label: 'Autonomous Agent',
    summary: 'Plans multi-step work, creates Canvas outputs, and gates external writes.',
  },
  {
    id: 'research',
    label: 'Deep Research',
    summary: 'Synthesizes uploaded Library files and cites evidence across sections.',
  },
  {
    id: 'swarm',
    label: 'Specialist Swarm',
    summary: 'Runs parallel Researcher, Analyst, and Builder perspectives simultaneously.',
  },
  {
    id: 'fast',
    label: 'Fast',
    summary: 'Direct single-pass responses for quick questions and rapid drafts.',
  },
];

const LOGO_STYLE_OPTIONS: Array<{
  id: LogoVariant;
  label: string;
  caption: string;
}> = [
  { id: 'nexus', label: 'Nexus Weave', caption: 'Interlocking ribbon + diamond core' },
  { id: 'prism', label: 'Prism', caption: 'Faceted isometric workspace prism' },
  { id: 'stellar', label: 'Stellar Quartet', caption: 'Four-stream convergence mark' },
];

export function OnboardingFlow({
  initialProfile,
  initialPrivacy,
  initialPreferences,
  libraryFiles,
  onUploadFiles,
  onBackToLanding,
  onSkipToWorkspace,
  onComplete,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [focusId, setFocusId] = useState<OnboardingFocusId>('product');
  const [draftProfile, setDraftProfile] = useState<ProfileSettings>(initialProfile);
  const [draftPrivacy, setDraftPrivacy] = useState<PrivacySettings>(initialPrivacy);
  const [draftPreferences, setDraftPreferences] =
    useState<PreferenceSettings>(initialPreferences);
  const [selectedMode, setSelectedMode] = useState<AgentMode>('agent');
  const [starterPrompt, setStarterPrompt] = useState<string>(
    ONBOARDING_FOCUS_PRESETS[0].starterPrompt
  );
  const [launchInCanvas, setLaunchInCanvas] = useState<boolean>(
    ONBOARDING_FOCUS_PRESETS[0].defaultCanvasMode
  );
  const [stepError, setStepError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const logoVariant: LogoVariant = draftPreferences.logoStyle ?? 'nexus';

  const handleSelectFocus = (presetId: OnboardingFocusId) => {
    setFocusId(presetId);
    const preset = ONBOARDING_FOCUS_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraftProfile((prev) => ({
      ...prev,
      role:
        prev.role === 'Workspace member' ||
        ONBOARDING_FOCUS_PRESETS.some((p) => p.roleTitle === prev.role)
          ? preset.roleTitle
          : prev.role,
    }));
    setSelectedMode(preset.recommendedMode);
    setDraftPreferences((prev) => ({
      ...prev,
      responseTone: preset.recommendedTone,
    }));
    setStarterPrompt(preset.starterPrompt);
    setLaunchInCanvas(preset.defaultCanvasMode);
  };

  const handleNext = () => {
    const validation = validateOnboardingStep(step, draftProfile);
    if (!validation.valid) {
      setStepError(validation.error);
      return;
    }
    setStepError(null);
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
  };

  const finishOnboarding = (runImmediately: boolean) => {
    const validation = validateOnboardingStep(1, draftProfile);
    if (!validation.valid) {
      setStep(1);
      setStepError(validation.error);
      return;
    }
    const payload = buildOnboardingCompletionState({
      draftProfile,
      draftPrivacy,
      draftPreferences,
      starterPrompt,
      selectedMode,
      launchInCanvas,
    });
    onComplete({
      ...payload,
      runImmediately,
    });
  };

  return (
    <div className="min-h-screen bg-orbit-canvas text-orbit-ink transition-colors duration-200">
      {/* Clean Onboarding Top Bar */}
      <header className="border-b border-orbit-border-soft bg-orbit-canvas">
        <div className="mx-auto flex max-w-[960px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[13px] font-medium text-orbit-muted transition-colors hover:bg-orbit-subtle hover:text-orbit-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Overview</span>
            </button>
            <span className="text-orbit-border-strong" aria-hidden="true">
              /
            </span>
            <div className="flex items-center gap-2">
              <OrbitLogo size={22} variant={logoVariant} />
              <span className="text-[15px] font-semibold text-orbit-ink">Orbit Setup</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onSkipToWorkspace}
            className="min-h-[36px] cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium text-orbit-muted transition-colors hover:bg-orbit-subtle hover:text-orbit-ink"
          >
            Skip to workspace →
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[820px] px-5 py-8 sm:px-8 sm:py-12">
        {/* Step Indicator */}
        <nav aria-label="Onboarding progress" className="mb-8">
          <ol className="grid grid-cols-3 gap-2.5">
            {(
              [
                { num: 1, title: '01. Profile & Focus' },
                { num: 2, title: '02. Guardrails & Mode' },
                { num: 3, title: '03. Memory & First Run' },
              ] as const
            ).map((s) => {
              const isCurrent = step === s.num;
              const isDone = step > s.num;
              return (
                <li key={s.num}>
                  <button
                    type="button"
                    onClick={() => {
                      if (s.num < step) {
                        setStepError(null);
                        setStep(s.num);
                      }
                    }}
                    disabled={s.num > step}
                    className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-medium transition-colors ${
                      isCurrent
                        ? 'border-orbit-teal bg-orbit-teal-surface text-orbit-ink'
                        : isDone
                        ? 'cursor-pointer border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle'
                        : 'border-orbit-border-subtle bg-orbit-surface-soft text-orbit-muted-2 opacity-75'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        isDone
                          ? 'bg-orbit-teal-strong text-white'
                          : isCurrent
                          ? 'bg-orbit-cta text-orbit-cta-text'
                          : 'bg-orbit-pill text-orbit-muted'
                      }`}
                    >
                      {isDone ? <Check className="h-3 w-3" /> : s.num}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Step Content Card */}
        <section className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-xs sm:p-8">
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[28px]">
                  Tailor your Orbit workspace
                </h1>
                <p className="mt-1.5 text-[14px] text-orbit-muted">
                  Pick your primary focus so Orbit recommends sensible execution defaults, or
                  customize your profile details directly.
                </p>
              </div>

              <div>
                <div className="text-[13px] font-semibold text-orbit-ink-secondary">
                  Primary workflow focus
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {ONBOARDING_FOCUS_PRESETS.map((preset) => {
                    const active = focusId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectFocus(preset.id)}
                        className={`cursor-pointer rounded-xl border p-4 text-left transition-colors ${
                          active
                            ? 'border-orbit-teal bg-orbit-teal-surface'
                            : 'border-orbit-border bg-orbit-surface-soft hover:border-orbit-border-strong'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-orbit-ink">
                            {preset.label}
                          </span>
                          {active && <Check className="h-4 w-4 text-orbit-teal" />}
                        </div>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-orbit-muted">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-orbit-border-subtle pt-6">
                <div className="flex items-center gap-3.5 mb-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#64748B] text-[14px] font-semibold text-white">
                    {getProfileInitials(draftProfile.fullName)}
                  </div>
                  <div>
                    <div className="text-[14.5px] font-semibold text-orbit-ink">
                      Operator Identity
                    </div>
                    <div className="text-[12.5px] text-orbit-muted">
                      Used for scheduled digest headers and team exports.
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="onb-name"
                      className="block text-[13px] font-medium text-orbit-ink-secondary"
                    >
                      Full name
                    </label>
                    <input
                      id="onb-name"
                      type="text"
                      value={draftProfile.fullName}
                      onChange={(e) => {
                        setStepError(null);
                        setDraftProfile((prev) => ({ ...prev, fullName: e.target.value }));
                      }}
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onb-email"
                      className="block text-[13px] font-medium text-orbit-ink-secondary"
                    >
                      Workspace email
                    </label>
                    <input
                      id="onb-email"
                      type="email"
                      value={draftProfile.email}
                      onChange={(e) => {
                        setStepError(null);
                        setDraftProfile((prev) => ({ ...prev, email: e.target.value }));
                      }}
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onb-role"
                      className="block text-[13px] font-medium text-orbit-ink-secondary"
                    >
                      Role
                    </label>
                    <input
                      id="onb-role"
                      type="text"
                      value={draftProfile.role}
                      onChange={(e) => {
                        setStepError(null);
                        setDraftProfile((prev) => ({ ...prev, role: e.target.value }));
                      }}
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="onb-timezone"
                        className="block text-[13px] font-medium text-orbit-ink-secondary"
                      >
                        Timezone
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                            if (tz) {
                              setStepError(null);
                              setDraftProfile((prev) => ({ ...prev, timezone: tz }));
                            }
                          } catch {
                            // Ignore lookup failure
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-medium text-orbit-teal hover:bg-orbit-teal-soft"
                      >
                        <LocateFixed className="h-3 w-3" />
                        <span>Detect</span>
                      </button>
                    </div>
                    <input
                      id="onb-timezone"
                      type="text"
                      list="onb-timezone-list"
                      value={draftProfile.timezone}
                      onChange={(e) => {
                        setStepError(null);
                        setDraftProfile((prev) => ({ ...prev, timezone: e.target.value }));
                      }}
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3.5 py-2 text-[14px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                    />
                    <datalist id="onb-timezone-list">
                      {CURATED_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[28px]">
                  Configure guardrails & execution defaults
                </h1>
                <p className="mt-1.5 text-[14px] text-orbit-muted">
                  Unlike unsupervised agent loops, Orbit lets you lock external writes behind
                  explicit approval and pick the right speed per workflow.
                </p>
              </div>

              <div className="divide-y divide-orbit-border-subtle rounded-xl border border-orbit-border bg-orbit-surface-soft px-4">
                <div className="flex items-center justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[14px] font-semibold text-orbit-ink">
                      <ShieldCheck className="h-4 w-4 text-orbit-teal" />
                      <span>Confirm external actions before sending</span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                      Pause and inspect recipients, subject, and body before Gmail, Slack, Docs,
                      or Calendar actions execute.
                    </p>
                  </div>
                  <TealSwitch
                    checked={draftPrivacy.confirmExternalActions}
                    onChange={() =>
                      setDraftPrivacy((prev) => ({
                        ...prev,
                        confirmExternalActions: !prev.confirmExternalActions,
                      }))
                    }
                    label="Confirm external actions before sending"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold text-orbit-ink">
                      Persist task history for context
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                      Keep threads and generated Canvas artifacts across tabs and reloads.
                    </p>
                  </div>
                  <TealSwitch
                    checked={draftPrivacy.useTaskHistory}
                    onChange={() =>
                      setDraftPrivacy((prev) => ({
                        ...prev,
                        useTaskHistory: !prev.useTaskHistory,
                      }))
                    }
                    label="Persist task history for context"
                  />
                </div>
              </div>

              <div>
                <div className="text-[13px] font-semibold text-orbit-ink-secondary">
                  Default agent mode
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {MODE_OPTIONS.map((m) => {
                    const active = selectedMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMode(m.id)}
                        className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-orbit-teal bg-orbit-teal-surface'
                            : 'border-orbit-border bg-orbit-surface-soft hover:border-orbit-border-strong'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[13.5px] font-semibold text-orbit-ink">
                            {m.label}
                          </span>
                          {active && <Check className="h-4 w-4 text-orbit-teal" />}
                        </div>
                        <p className="mt-1 text-[12px] text-orbit-muted">{m.summary}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 border-t border-orbit-border-subtle pt-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="onb-tone"
                    className="block text-[13px] font-semibold text-orbit-ink-secondary"
                  >
                    Response detail
                  </label>
                  <select
                    id="onb-tone"
                    value={draftPreferences.responseTone}
                    onChange={(e) =>
                      setDraftPreferences((prev) => ({
                        ...prev,
                        responseTone: e.target.value as PreferenceSettings['responseTone'],
                      }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3 py-2 text-[13.5px] font-medium text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  >
                    <option value="Concise">Concise</option>
                    <option value="Balanced">Balanced</option>
                    <option value="Detailed">Detailed</option>
                  </select>
                </div>

                <div>
                  <div className="text-[13px] font-semibold text-orbit-ink-secondary">
                    Workspace mark style
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {LOGO_STYLE_OPTIONS.map((opt) => {
                      const active = logoVariant === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.caption}
                          onClick={() =>
                            setDraftPreferences((prev) => ({
                              ...prev,
                              logoStyle: opt.id,
                            }))
                          }
                          className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[12px] font-medium transition-colors ${
                            active
                              ? 'border-orbit-teal bg-orbit-teal-surface text-orbit-ink'
                              : 'border-orbit-border bg-orbit-canvas text-orbit-muted hover:text-orbit-ink'
                          }`}
                        >
                          <OrbitLogo size={16} variant={opt.id} />
                          <span className="truncate">{opt.label.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[28px]">
                  Workspace memory & your first live challenge
                </h1>
                <p className="mt-1.5 text-[14px] text-orbit-muted">
                  Orbit already has {libraryFiles.length} workspace files indexed. You can upload
                  your own document now or test a starter task immediately.
                </p>
              </div>

              {/* Library Snapshot + Optional Upload */}
              <div className="rounded-xl border border-orbit-border bg-orbit-surface-soft p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[13.5px] font-semibold text-orbit-ink">
                      Indexed Library Documents ({libraryFiles.length})
                    </div>
                    <div className="text-[12px] text-orbit-muted">
                      Mention any file in prompts with @filename
                    </div>
                  </div>
                  {onUploadFiles && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            void onUploadFiles(e.target.files);
                            e.target.value = '';
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <CloudUpload className="h-3.5 w-3.5 text-orbit-teal" />
                        <span>Upload a file</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {libraryFiles.slice(0, 4).map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center gap-2 rounded-lg border border-orbit-border-subtle bg-orbit-surface px-3 py-2 text-[12.5px]"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                      <span className="truncate font-medium text-orbit-ink">{f.name}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-orbit-muted">
                        {f.extension}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Starter Challenge Selector */}
              <div className="space-y-3">
                <label
                  htmlFor="onb-starter-prompt"
                  className="block text-[13px] font-semibold text-orbit-ink-secondary"
                >
                  First task to verify Orbit (editable)
                </label>
                <div className="flex flex-wrap gap-2">
                  {ONBOARDING_FOCUS_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setStarterPrompt(preset.starterPrompt);
                        setSelectedMode(preset.recommendedMode);
                        setLaunchInCanvas(preset.defaultCanvasMode);
                      }}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                        starterPrompt === preset.starterPrompt
                          ? 'border-orbit-teal bg-orbit-teal-surface text-orbit-ink'
                          : 'border-orbit-border bg-orbit-canvas text-orbit-muted hover:text-orbit-ink'
                      }`}
                    >
                      {preset.starterLabel}
                    </button>
                  ))}
                </div>

                <textarea
                  id="onb-starter-prompt"
                  rows={3}
                  value={starterPrompt}
                  onChange={(e) => setStarterPrompt(e.target.value)}
                  className="w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3.5 py-2.5 text-[13.5px] leading-relaxed text-orbit-ink focus:border-orbit-teal focus:outline-none"
                />

                <div className="flex items-center justify-between gap-4 rounded-xl border border-orbit-border-subtle bg-orbit-surface-soft px-3.5 py-2.5">
                  <div>
                    <div className="text-[13px] font-medium text-orbit-ink">
                      Open output directly in Split Canvas
                    </div>
                    <div className="text-[11.5px] text-orbit-muted">
                      Best for slide decks, HTML widgets, code scripts, and exportable briefs.
                    </div>
                  </div>
                  <TealSwitch
                    checked={launchInCanvas}
                    onChange={() => setLaunchInCanvas((p) => !p)}
                    label="Open output directly in Split Canvas"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Error & Footer Navigation */}
          {stepError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-orbit-danger-border bg-orbit-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-orbit-danger"
            >
              {stepError}
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-5">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setStepError(null);
                    setStep((prev) => (prev === 3 ? 2 : 1));
                  }}
                  className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-full border border-orbit-border bg-orbit-canvas px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {step < 3 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[14px] font-semibold text-orbit-cta-text shadow-xs transition-colors hover:bg-orbit-cta-hover"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => finishOnboarding(false)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-orbit-border bg-orbit-canvas px-5 py-2.5 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                  >
                    <span>Open Empty Workspace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => finishOnboarding(true)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-orbit-cta px-6 py-2.5 text-[14px] font-semibold text-orbit-cta-text shadow-xs transition-colors hover:bg-orbit-cta-hover"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Launch & Run First Task</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
