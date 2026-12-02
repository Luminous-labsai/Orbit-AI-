import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSupabaseConfigStatus,
  getSupabasePublicConfig,
  resolveWorkspaceOwnerId,
  sanitizeWorkspacePayload,
  saveFeedbackToSupabase,
} from './supabaseStore.ts';

test('getSupabaseConfigStatus and getSupabasePublicConfig reflect env presence without leaking service key', () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevAnon = process.env.SUPABASE_ANON_KEY;
  const prevPub = process.env.SUPABASE_PUBLISHABLE_KEY;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevSecret = process.env.SUPABASE_SECRET_KEY;
  const prevDb = process.env.SUPABASE_DB_URL;

  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_DB_URL;

    const emptyStatus = getSupabaseConfigStatus();
    assert.equal(emptyStatus.configured, false);
    assert.equal(emptyStatus.authEnabled, false);
    assert.equal(emptyStatus.mode, 'local');

    const emptyPublic = getSupabasePublicConfig();
    assert.equal(emptyPublic.configured, false);
    assert.equal(emptyPublic.url, null);
    assert.equal(emptyPublic.anonKey, null);

    // Modern SUPABASE_PUBLISHABLE_KEY + SUPABASE_SECRET_KEY aliases
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_example_public';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_never_exposed';

    const aliasStatus = getSupabaseConfigStatus();
    assert.equal(aliasStatus.configured, true);
    assert.equal(aliasStatus.authEnabled, true);
    assert.equal(aliasStatus.mode, 'supabase');

    const aliasPublic = getSupabasePublicConfig();
    assert.equal(aliasPublic.configured, true);
    assert.equal(aliasPublic.anonKey, 'sb_publishable_example_public');
    assert.equal('serviceRoleKey' in aliasPublic, false);

    // Legacy SUPABASE_ANON_KEY + SUPABASE_SERVICE_ROLE_KEY
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
    process.env.SUPABASE_ANON_KEY = 'anon-key-example';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret-never-public';
    process.env.SUPABASE_DB_URL = 'postgresql://postgres:pw@db.example.supabase.co:5432/postgres';

    const readyStatus = getSupabaseConfigStatus();
    assert.equal(readyStatus.configured, true);
    assert.equal(readyStatus.authEnabled, true);
    assert.equal(readyStatus.dbConfigured, true);
    assert.equal(readyStatus.mode, 'supabase');

    const readyPublic = getSupabasePublicConfig();
    assert.equal(readyPublic.configured, true);
    assert.equal(readyPublic.url, 'https://example.supabase.co');
    assert.equal(readyPublic.anonKey, 'anon-key-example');
    assert.equal('serviceRoleKey' in readyPublic, false);
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    else delete process.env.SUPABASE_URL;
    if (prevAnon !== undefined) process.env.SUPABASE_ANON_KEY = prevAnon;
    else delete process.env.SUPABASE_ANON_KEY;
    if (prevPub !== undefined) process.env.SUPABASE_PUBLISHABLE_KEY = prevPub;
    else delete process.env.SUPABASE_PUBLISHABLE_KEY;
    if (prevService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (prevSecret !== undefined) process.env.SUPABASE_SECRET_KEY = prevSecret;
    else delete process.env.SUPABASE_SECRET_KEY;
    if (prevDb !== undefined) process.env.SUPABASE_DB_URL = prevDb;
    else delete process.env.SUPABASE_DB_URL;
  }
});

test('sanitizeWorkspacePayload validates input types, notifications, runHistory, and tabsState bounds', () => {
  assert.equal(sanitizeWorkspacePayload(null), null);
  assert.equal(sanitizeWorkspacePayload([]), null);
  assert.equal(sanitizeWorkspacePayload('invalid'), null);

  const oversizedTasks = Array.from({ length: 130 }, (_, i) => ({ id: `t-${i}` }));
  const oversizedNotifs = Array.from({ length: 70 }, (_, i) => ({ id: `n-${i}`, title: 'Notice' }));
  const oversizedRuns = Array.from({ length: 75 }, (_, i) => ({ id: `r-${i}`, title: 'Run' }));
  const oversizedTabs = Array.from({ length: 30 }, (_, i) => ({ id: `tab-${i}`, view: 'tasks' }));
  const manySessions = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [`tab-${i}`, { promptValue: `p-${i}` }])
  );

  const clean = sanitizeWorkspacePayload({
    recentTasks: oversizedTasks,
    schedules: 'not-an-array',
    notifications: oversizedNotifs,
    runHistory: oversizedRuns,
    tabsState: {
      tabs: oversizedTabs,
      activeTabId: '  tab-1  ',
      sessionsByTabId: manySessions,
    },
    settings: { privacy: { confirmExternalActions: true } },
  });

  assert.ok(clean);
  assert.equal(clean.recentTasks.length, 100);
  assert.deepEqual(clean.schedules, []);
  assert.equal(clean.notifications?.length, 50);
  assert.equal(clean.runHistory?.length, 50);
  assert.equal(clean.tabsState?.tabs?.length, 20);
  assert.equal(clean.tabsState?.activeTabId, 'tab-1');
  assert.equal(Object.keys(clean.tabsState?.sessionsByTabId ?? {}).length, 20);
  assert.deepEqual(clean.settings.privacy, { confirmExternalActions: true });
});

test('saveFeedbackToSupabase returns persisted:false gracefully when Supabase is not configured', async () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevSecret = process.env.SUPABASE_SECRET_KEY;

  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    const result = await saveFeedbackToSupabase({
      id: 'fb-test-1',
      message: 'Great workspace flow',
    });
    assert.deepEqual(result, { persisted: false });
  } finally {
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    else delete process.env.SUPABASE_URL;
    if (prevService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (prevSecret !== undefined) process.env.SUPABASE_SECRET_KEY = prevSecret;
    else delete process.env.SUPABASE_SECRET_KEY;
  }
});

test('resolveWorkspaceOwnerId prioritizes authenticated users and isolates validated anonymous workspace IDs', () => {
  const authed = resolveWorkspaceOwnerId(
    { userId: 'user-uuid-1234', email: 'user@example.com' },
    'anon_valid_workspace_id_12345'
  );
  assert.deepEqual(authed, {
    ownerId: 'user-uuid-1234',
    email: 'user@example.com',
    isAnonymous: false,
  });

  const anon = resolveWorkspaceOwnerId(null, 'ws_1234567890abcdef_99');
  assert.deepEqual(anon, {
    ownerId: 'anon:ws_1234567890abcdef_99',
    email: null,
    isAnonymous: true,
  });

  assert.equal(resolveWorkspaceOwnerId(null, undefined), null);
  assert.equal(resolveWorkspaceOwnerId(null, 'too-short'), null);
  assert.equal(resolveWorkspaceOwnerId(null, 'invalid chars !@#$% 1234567890'), null);
  assert.equal(resolveWorkspaceOwnerId(null, '../etc/passwd-1234567890'), null);
});
