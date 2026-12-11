import type {
  AgentMode,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
} from '../types/orbit';
import type { PersistedWorkspaceSnapshot } from './localPersistence';
import { validateProfileSettings } from './orbitState';

export type AppSurface = 'landing' | 'onboarding' | 'workspace';

export type OnboardingFocusId =
  | 'product'
  | 'engineering'
  | 'research'
  | 'operations';

export interface OnboardingFocusPreset {
  id: OnboardingFocusId;
  label: string;
  roleTitle: string;
  description: string;
  recommendedMode: AgentMode;
  recommendedTone: PreferenceSettings['responseTone'];
  defaultCanvasMode: boolean;
  starterPrompt: string;
  starterLabel: string;
}

export const ONBOARDING_FOCUS_PRESETS: OnboardingFocusPreset[] = [
  {
    id: 'product',
    label: 'Product & Strategy',
    roleTitle: 'Product Lead',
    description: 'Roadmaps, stakeholder briefs, pitch decks, and competitive comparison tables.',
    recommendedMode: 'agent',
    recommendedTone: 'Balanced',
    defaultCanvasMode: true,
    starterLabel: 'Compare product roadmap vs. interview feedback in a 3-slide deck',
    starterPrompt:
      'Create a 3-slide executive briefing in Canvas synthesizing @Product roadmap.docx and @Customer interview notes.pdf with concrete next 14-day actions.',
  },
  {
    id: 'engineering',
    label: 'Engineering & Technical',
    roleTitle: 'Staff Engineer',
    description: 'Code generation, isolated sandbox execution, live HTML widgets, and architecture audits.',
    recommendedMode: 'agent',
    recommendedTone: 'Concise',
    defaultCanvasMode: true,
    starterLabel: 'Build an interactive HTML/CSS pricing card widget in Canvas',
    starterPrompt:
      'Output an html code block containing a clean responsive pricing comparison widget with light/neutral styling and clear tier hierarchy, ready to preview in Canvas.',
  },
  {
    id: 'research',
    label: 'Deep Research & Analysis',
    roleTitle: 'Research Analyst',
    description: 'Multi-source market benchmarks, spreadsheet extraction, and cited synthesis.',
    recommendedMode: 'swarm',
    recommendedTone: 'Detailed',
    defaultCanvasMode: false,
    starterLabel: 'Benchmark competitors & market metrics in a table',
    starterPrompt:
      'Analyze @Market research.xlsx and build a comparative strengths and positioning table across key enterprise competitors.',
  },
  {
    id: 'operations',
    label: 'Operations & Workflows',
    roleTitle: 'Operations Lead',
    description: 'Approval-gated team digests, weekly cron schedules, and document exports.',
    recommendedMode: 'agent',
    recommendedTone: 'Balanced',
    defaultCanvasMode: false,
    starterLabel: 'Draft an approval-gated stakeholder update email',
    starterPrompt:
      'Draft a weekly stakeholder status update from @Product roadmap.docx and ask my approval before sending via Gmail to leadership@acme.io.',
  },
];

export interface SkepticStressPrompt {
  id: string;
  title: string;
  challenge: string;
  whySkeptical: string;
  prompt: string;
  mode: AgentMode;
  canvasMode: boolean;
}

export const SKEPTIC_STRESS_PROMPTS: SkepticStressPrompt[] = [
  {
    id: 'stress-steer',
    title: 'Test 1 · Steer & Pause Mid-Run',
    challenge: 'Interrupt an autonomous task cleanly without losing progress.',
    whySkeptical: 'Black-box cloud VMs waste minutes & credits when they drift.',
    prompt:
      'Analyze @Market research.xlsx and @Customer interview notes.pdf, then produce a structured prioritization matrix.',
    mode: 'swarm',
    canvasMode: false,
  },
  {
    id: 'stress-approval',
    title: 'Test 2 · Inspectable Send Gates',
    challenge: 'Attempt an external send when Gmail is disconnected.',
    whySkeptical: 'Autonomous agents should never fire unreviewed external messages.',
    prompt:
      'Email a summary of @Product roadmap.docx to ops-team@example.com with Q2 launch dates.',
    mode: 'agent',
    canvasMode: false,
  },
  {
    id: 'stress-canvas',
    title: 'Test 3 · Editable Split Canvas & Exports',
    challenge: 'Generate a 3-slide deck, edit Markdown directly, and export PPTX/PDF.',
    whySkeptical: 'Read-only chat walls force copy-pasting into other apps.',
    prompt:
      'Create a 3-slide executive pitch deck summarizing our Q2 product strategy from @Product roadmap.docx.',
    mode: 'agent',
    canvasMode: true,
  },
  {
    id: 'stress-sandbox',
    title: 'Test 4 · Live HTML Preview & Sandbox',
    challenge: 'Render interactive markup and run scripts directly inside Canvas.',
    whySkeptical: 'Prototyping requires rapid inspect-and-run without leaving the thread.',
    prompt:
      'Output an html code block containing a compact two-tier pricing card widget with clean accessible contrast.',
    mode: 'agent',
    canvasMode: true,
  },
];

export function resolveInitialAppSurface(params: {
  snapshot?: PersistedWorkspaceSnapshot | null;
  search?: string;
}): AppSurface {
  const rawSearch = (params.search ?? '').trim();
  const query = new URLSearchParams(
    rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch
  );

  const surfaceParam = query.get('surface')?.toLowerCase();
  if (surfaceParam === 'workspace') return 'workspace';
  if (surfaceParam === 'landing') return 'landing';
  if (surfaceParam === 'onboarding') return 'onboarding';

  if (query.get('landing') === '1') {
    return 'landing';
  }
  if (query.get('onboarding') === '1') {
    return 'onboarding';
  }
  if (query.get('autostart') === '1' || query.get('app') === '1') {
    return 'workspace';
  }

  if (params.snapshot?.hasCompletedOnboarding === true) {
    return 'workspace';
  }
  return 'landing';
}

export function validateOnboardingStep(
  step: 1 | 2 | 3,
  draftProfile: ProfileSettings
): { valid: true } | { valid: false; error: string } {
  if (step === 1) {
    return validateProfileSettings(draftProfile);
  }
  return { valid: true };
}

export function buildOnboardingCompletionState(params: {
  draftProfile: ProfileSettings;
  draftPrivacy: PrivacySettings;
  draftPreferences: PreferenceSettings;
  starterPrompt: string;
  selectedMode: AgentMode;
  launchInCanvas: boolean;
}): {
  profile: ProfileSettings;
  privacy: PrivacySettings;
  preferences: PreferenceSettings;
  initialPrompt: string;
  initialMode: AgentMode;
  launchInCanvas: boolean;
} {
  return {
    profile: {
      fullName: params.draftProfile.fullName.trim(),
      email: params.draftProfile.email.trim(),
      role: params.draftProfile.role.trim(),
      timezone: params.draftProfile.timezone.trim(),
    },
    privacy: { ...params.draftPrivacy },
    preferences: { ...params.draftPreferences },
    initialPrompt: params.starterPrompt.trim(),
    initialMode: params.selectedMode,
    launchInCanvas: params.launchInCanvas,
  };
}
