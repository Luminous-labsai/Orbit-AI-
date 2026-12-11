import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PREFERENCE_SETTINGS,
  INITIAL_PRIVACY_SETTINGS,
  INITIAL_PROFILE_SETTINGS,
} from '../data/orbitSeed';
import {
  ONBOARDING_FOCUS_PRESETS,
  buildOnboardingCompletionState,
  resolveInitialAppSurface,
  validateOnboardingStep,
} from './onboardingState';

test('resolveInitialAppSurface honors query flags and onboarding completion state', () => {
  assert.equal(resolveInitialAppSurface({ snapshot: null, search: '' }), 'landing');
  assert.equal(
    resolveInitialAppSurface({
      snapshot: { version: 1, hasCompletedOnboarding: false },
      search: '',
    }),
    'landing'
  );
  assert.equal(
    resolveInitialAppSurface({
      snapshot: { version: 1, hasCompletedOnboarding: true },
      search: '',
    }),
    'workspace'
  );
  assert.equal(
    resolveInitialAppSurface({ snapshot: null, search: '?autostart=1' }),
    'workspace'
  );
  assert.equal(
    resolveInitialAppSurface({ snapshot: null, search: '?surface=workspace' }),
    'workspace'
  );
  assert.equal(
    resolveInitialAppSurface({
      snapshot: { version: 1, hasCompletedOnboarding: true },
      search: '?surface=landing',
    }),
    'landing'
  );
  assert.equal(
    resolveInitialAppSurface({
      snapshot: { version: 1, hasCompletedOnboarding: true },
      search: '?landing=1',
    }),
    'landing'
  );
  assert.equal(
    resolveInitialAppSurface({
      snapshot: { version: 1, hasCompletedOnboarding: true },
      search: '?onboarding=1',
    }),
    'onboarding'
  );
});

test('validateOnboardingStep enforces profile validation on Step 1 without silent fallbacks', () => {
  const emptyRole = validateOnboardingStep(1, {
    ...INITIAL_PROFILE_SETTINGS,
    role: '   ',
  });
  assert.equal(emptyRole.valid, false);

  const badTimezone = validateOnboardingStep(1, {
    ...INITIAL_PROFILE_SETTINGS,
    timezone: 'Invalid/Zone_999',
  });
  assert.equal(badTimezone.valid, false);

  const valid = validateOnboardingStep(1, {
    fullName: 'Maya Chen',
    email: 'maya@example.com',
    role: 'Principal PM',
    timezone: 'America/New_York',
  });
  assert.deepEqual(valid, { valid: true });
});

test('buildOnboardingCompletionState normalizes profile inputs and preserves chosen workflow', () => {
  const preset = ONBOARDING_FOCUS_PRESETS[0];
  const result = buildOnboardingCompletionState({
    draftProfile: {
      fullName: '  Maya Chen  ',
      email: ' maya@example.com ',
      role: '  Product Lead  ',
      timezone: ' America/New_York ',
    },
    draftPrivacy: {
      ...INITIAL_PRIVACY_SETTINGS,
      confirmExternalActions: true,
    },
    draftPreferences: {
      ...INITIAL_PREFERENCE_SETTINGS,
      logoStyle: 'prism',
    },
    starterPrompt: `  ${preset.starterPrompt}  `,
    selectedMode: 'swarm',
    launchInCanvas: true,
  });

  assert.equal(result.profile.fullName, 'Maya Chen');
  assert.equal(result.profile.role, 'Product Lead');
  assert.equal(result.profile.timezone, 'America/New_York');
  assert.equal(result.preferences.logoStyle, 'prism');
  assert.equal(result.initialMode, 'swarm');
  assert.equal(result.launchInCanvas, true);
  assert.equal(result.initialPrompt, preset.starterPrompt);
});
