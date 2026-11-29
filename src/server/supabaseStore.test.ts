import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSupabaseConfigStatus,
  getSupabasePublicConfig,
  sanitizeWorkspacePayload,
} from './supabaseStore.ts';

test('getSupabaseConfigStatus and getSupabasePublicConfig reflect env presence without leaking service key', () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevAnon = process.env.SUPABASE_ANON_KEY;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevDb = process.env.SUPABASE_DB_URL;

  try {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_DB_URL;

    const emptyStatus = getSupabaseConfigStatus();
    assert.equal(emptyStatus.configured, false);
    assert.equal(emptyStatus.authEnabled, false);
    assert.equal(emptyStatus.mode, 'local');

    const emptyPublic = getSupabasePublicConfig();
    assert.equal(emptyPublic.configured, false);
    assert.equal(emptyPublic.url, null);
    assert.equal(emptyPublic.anonKey, null);

    process.env.SUPABASE_URL = 'https://example.supabase.co';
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
    if (prevService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (prevDb !== undefined) process.env.SUPABASE_DB_URL = prevDb;
    else delete process.env.SUPABASE_DB_URL;
  }
});

test('sanitizeWorkspacePayload validates input types and caps array sizes', () => {
  assert.equal(sanitizeWorkspacePayload(null), null);
  assert.equal(sanitizeWorkspacePayload([]), null);
  assert.equal(sanitizeWorkspacePayload('invalid'), null);

  const oversizedTasks = Array.from({ length: 130 }, (_, i) => ({ id: `t-${i}` }));
  const clean = sanitizeWorkspacePayload({
    recentTasks: oversizedTasks,
    schedules: 'not-an-array',
    settings: { privacy: { confirmExternalActions: true } },
  });

  assert.ok(clean);
  assert.equal(clean.recentTasks.length, 100);
  assert.deepEqual(clean.schedules, []);
  assert.deepEqual(clean.settings.privacy, { confirmExternalActions: true });
});
