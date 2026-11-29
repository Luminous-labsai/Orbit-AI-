import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';

export interface SupabaseStatusSummary {
  configured: boolean;
  authEnabled: boolean;
  dbConfigured: boolean;
  schemaReady: boolean;
  mode: 'supabase' | 'local';
}

export interface SupabasePublicConfig {
  configured: boolean;
  authEnabled: boolean;
  url: string | null;
  anonKey: string | null;
}

export interface WorkspaceStateSnapshot {
  recentTasks: unknown[];
  schedules: unknown[];
  automations: unknown[];
  libraryFiles: unknown[];
  integrations: unknown[];
  settings: {
    privacy?: Record<string, unknown>;
    profile?: Record<string, unknown>;
    preferences?: Record<string, unknown>;
    notifications?: Record<string, unknown>;
  };
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminKeyFingerprint = '';
let schemaInitPromise: Promise<boolean> | null = null;
let schemaInitialized = false;

const SCHEMA_STATEMENTS = [
  `create table if not exists public.orbit_tasks (
    id text not null,
    user_id text not null,
    title text not null,
    prompt text not null,
    updated_at_label text not null default 'Just now',
    status text not null default 'Completed',
    payload jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `create table if not exists public.orbit_schedules (
    id text not null,
    user_id text not null,
    title text not null,
    cadence text not null,
    next_run text not null,
    enabled boolean not null default true,
    icon_type text not null default 'doc',
    last_run_at text,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `create table if not exists public.orbit_automations (
    id text not null,
    user_id text not null,
    trigger_text text not null,
    action_text text not null,
    enabled boolean not null default true,
    run_count integer not null default 0,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `create table if not exists public.orbit_library_files (
    id text not null,
    user_id text not null,
    name text not null,
    type_label text not null,
    extension text not null,
    added_date text not null,
    location text not null default 'In workspace',
    size_label text not null default '0 KB',
    summary text,
    mime_type text,
    content text,
    base64_data text,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `alter table public.orbit_library_files add column if not exists mime_type text;`,
  `alter table public.orbit_library_files add column if not exists content text;`,
  `alter table public.orbit_library_files add column if not exists base64_data text;`,
  `create table if not exists public.orbit_integrations (
    id text not null,
    user_id text not null,
    connected boolean not null default false,
    last_synced text,
    external_account_id text,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `create table if not exists public.orbit_settings (
    user_id text primary key,
    privacy jsonb not null default '{}'::jsonb,
    profile jsonb not null default '{}'::jsonb,
    preferences jsonb not null default '{}'::jsonb,
    notifications jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
  );`,
];

export function readSupabaseEnv() {
  const url = (process.env.SUPABASE_URL ?? '').trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    ''
  ).trim();
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    ''
  ).trim();
  const dbUrl = (process.env.SUPABASE_DB_URL ?? '').trim();
  return { url, anonKey, serviceRoleKey, dbUrl };
}

export function getSupabaseConfigStatus(): SupabaseStatusSummary {
  const { url, anonKey, serviceRoleKey, dbUrl } = readSupabaseEnv();
  const configured = Boolean(url && serviceRoleKey);
  const authEnabled = Boolean(url && anonKey);
  const dbConfigured = Boolean(dbUrl);
  return {
    configured,
    authEnabled,
    dbConfigured,
    schemaReady: schemaInitialized,
    mode: configured ? 'supabase' : 'local',
  };
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const { url, anonKey } = readSupabaseEnv();
  const authEnabled = Boolean(url && anonKey);
  return {
    configured: authEnabled,
    authEnabled,
    url: authEnabled ? url : null,
    anonKey: authEnabled ? anonKey : null,
  };
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, serviceRoleKey } = readSupabaseEnv();
  if (!url || !serviceRoleKey) return null;
  const fingerprint = `${url}|${serviceRoleKey.length}`;
  if (!cachedAdminClient || cachedAdminKeyFingerprint !== fingerprint) {
    cachedAdminClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedAdminKeyFingerprint = fingerprint;
  }
  return cachedAdminClient;
}

export async function ensureSupabaseSchema(): Promise<boolean> {
  if (schemaInitialized) return true;
  const { dbUrl } = readSupabaseEnv();
  if (!dbUrl) return false;

  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      const pool = new Pool({
        connectionString: dbUrl,
        ssl: dbUrl.includes('localhost') ? false : { rejectUnauthorized: false },
        max: 2,
        connectionTimeoutMillis: 10_000,
      });
      try {
        for (const stmt of SCHEMA_STATEMENTS) {
          await pool.query(stmt);
        }
        schemaInitialized = true;
        return true;
      } catch (err) {
        console.error('Supabase schema auto-init warning:', err);
        schemaInitPromise = null;
        return false;
      } finally {
        await pool.end().catch(() => undefined);
      }
    })();
  }
  return schemaInitPromise;
}

export async function probeSupabaseSchemaReady(): Promise<boolean> {
  if (schemaInitialized) return true;
  const client = getSupabaseAdminClient();
  if (!client) return false;
  try {
    const [tasksProbe, filesProbe] = await Promise.all([
      client.from('orbit_tasks').select('id').limit(1),
      client.from('orbit_library_files').select('id, mime_type, content, base64_data').limit(1),
    ]);
    if (!tasksProbe.error && !filesProbe.error) {
      schemaInitialized = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function verifySupabaseUser(
  authHeader: string | undefined
): Promise<{ userId: string; email: string | null } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const client = getSupabaseAdminClient();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.id) {
      return null;
    }
    return {
      userId: data.user.id,
      email: data.user.email ?? null,
    };
  } catch {
    return null;
  }
}

export function sanitizeWorkspacePayload(input: unknown): WorkspaceStateSnapshot | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const rec = input as Record<string, unknown>;
  const settingsObj =
    rec.settings && typeof rec.settings === 'object' && !Array.isArray(rec.settings)
      ? (rec.settings as WorkspaceStateSnapshot['settings'])
      : {};

  return {
    recentTasks: Array.isArray(rec.recentTasks) ? rec.recentTasks.slice(0, 100) : [],
    schedules: Array.isArray(rec.schedules) ? rec.schedules.slice(0, 100) : [],
    automations: Array.isArray(rec.automations) ? rec.automations.slice(0, 100) : [],
    libraryFiles: Array.isArray(rec.libraryFiles) ? rec.libraryFiles.slice(0, 200) : [],
    integrations: Array.isArray(rec.integrations) ? rec.integrations.slice(0, 50) : [],
    settings: settingsObj,
  };
}

export async function loadWorkspaceStateForUser(
  userId: string
): Promise<{ empty: boolean; state: WorkspaceStateSnapshot }> {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error('Supabase server client is not configured');
  }
  await ensureSupabaseSchema();

  const [tasksRes, schedRes, autoRes, libRes, intRes, settingsRes] =
    await Promise.all([
      client.from('orbit_tasks').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
      client.from('orbit_schedules').select('*').eq('user_id', userId),
      client.from('orbit_automations').select('*').eq('user_id', userId),
      client.from('orbit_library_files').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
      client.from('orbit_integrations').select('*').eq('user_id', userId),
      client.from('orbit_settings').select('*').eq('user_id', userId).maybeSingle(),
    ]);

  const errors = [
    tasksRes.error,
    schedRes.error,
    autoRes.error,
    libRes.error,
    intRes.error,
    settingsRes.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    throw new Error('Supabase tables are not initialized yet. Run supabase/schema.sql or configure SUPABASE_DB_URL.');
  }

  const tasks = (tasksRes.data ?? []).map((row) => {
    const payload =
      row.payload && typeof row.payload === 'object' ? (row.payload as Record<string, unknown>) : {};
    return {
      ...payload,
      id: row.id,
      title: row.title,
      prompt: row.prompt,
      updatedAt: row.updated_at_label,
      status: row.status,
    };
  });

  const schedules = (schedRes.data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    cadence: row.cadence,
    nextRun: row.next_run,
    enabled: Boolean(row.enabled),
    iconType: row.icon_type,
    lastRunAt: row.last_run_at ?? undefined,
  }));

  const automations = (autoRes.data ?? []).map((row) => ({
    id: row.id,
    trigger: row.trigger_text,
    action: row.action_text,
    enabled: Boolean(row.enabled),
    runCount: typeof row.run_count === 'number' ? row.run_count : 0,
  }));

  const libraryFiles = (libRes.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    typeLabel: row.type_label,
    extension: row.extension,
    addedDate: row.added_date,
    location: row.location,
    sizeLabel: row.size_label,
    summary: row.summary ?? undefined,
    mimeType: row.mime_type ?? undefined,
    content: row.content ?? undefined,
    base64Data: row.base64_data ?? undefined,
  }));

  const integrations = (intRes.data ?? []).map((row) => ({
    id: row.id,
    connected: Boolean(row.connected),
    lastSynced: row.last_synced ?? undefined,
  }));

  const settingsRow = settingsRes.data;
  const empty =
    tasks.length === 0 &&
    schedules.length === 0 &&
    automations.length === 0 &&
    libraryFiles.length === 0 &&
    integrations.length === 0 &&
    !settingsRow;

  return {
    empty,
    state: {
      recentTasks: tasks,
      schedules,
      automations,
      libraryFiles,
      integrations,
      settings: settingsRow
        ? {
            privacy: settingsRow.privacy,
            profile: settingsRow.profile,
            preferences: settingsRow.preferences,
            notifications: settingsRow.notifications,
          }
        : {},
    },
  };
}

export async function saveWorkspaceStateForUser(
  userId: string,
  snapshot: WorkspaceStateSnapshot
): Promise<void> {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error('Supabase server client is not configured');
  }
  await ensureSupabaseSchema();

  const taskRows = snapshot.recentTasks
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t) => ({
      id: String(t.id ?? `task-${Date.now()}`),
      user_id: userId,
      title: String(t.title ?? 'Untitled task').slice(0, 200),
      prompt: String(t.prompt ?? '').slice(0, 4000),
      updated_at_label: String(t.updatedAt ?? 'Just now').slice(0, 80),
      status: String(t.status ?? 'Completed').slice(0, 40),
      payload: t,
      updated_at: new Date().toISOString(),
    }));

  const schedRows = snapshot.schedules
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      id: String(s.id ?? `sched-${Date.now()}`),
      user_id: userId,
      title: String(s.title ?? 'Schedule').slice(0, 200),
      cadence: String(s.cadence ?? 'Weekly').slice(0, 120),
      next_run: String(s.nextRun ?? 'Upcoming').slice(0, 120),
      enabled: Boolean(s.enabled),
      icon_type: String(s.iconType ?? 'doc').slice(0, 30),
      last_run_at: typeof s.lastRunAt === 'string' ? s.lastRunAt.slice(0, 80) : null,
      updated_at: new Date().toISOString(),
    }));

  const autoRows = snapshot.automations
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a) => ({
      id: String(a.id ?? `auto-${Date.now()}`),
      user_id: userId,
      trigger_text: String(a.trigger ?? '').slice(0, 300),
      action_text: String(a.action ?? '').slice(0, 300),
      enabled: Boolean(a.enabled),
      run_count: typeof a.runCount === 'number' ? a.runCount : 0,
      updated_at: new Date().toISOString(),
    }));

  const fileRows = snapshot.libraryFiles
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f) => ({
      id: String(f.id ?? `file-${Date.now()}`),
      user_id: userId,
      name: String(f.name ?? 'Untitled').slice(0, 240),
      type_label: String(f.typeLabel ?? 'File').slice(0, 80),
      extension: String(f.extension ?? 'Other').slice(0, 20),
      added_date: String(f.addedDate ?? 'Today').slice(0, 40),
      location: String(f.location ?? 'In workspace').slice(0, 80),
      size_label: String(f.sizeLabel ?? '0 KB').slice(0, 40),
      summary: typeof f.summary === 'string' ? f.summary.slice(0, 2000) : null,
      mime_type: typeof f.mimeType === 'string' ? f.mimeType.slice(0, 120) : null,
      content: typeof f.content === 'string' ? f.content.slice(0, 200_000) : null,
      base64_data: typeof f.base64Data === 'string' ? f.base64Data.slice(0, 4_000_000) : null,
      updated_at: new Date().toISOString(),
    }));

  const intRows = snapshot.integrations
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i) => ({
      id: String(i.id ?? ''),
      user_id: userId,
      connected: Boolean(i.connected),
      last_synced: typeof i.lastSynced === 'string' ? i.lastSynced.slice(0, 80) : null,
      updated_at: new Date().toISOString(),
    }))
    .filter((i) => Boolean(i.id));

  await Promise.all([
    client.from('orbit_tasks').delete().eq('user_id', userId),
    client.from('orbit_schedules').delete().eq('user_id', userId),
    client.from('orbit_automations').delete().eq('user_id', userId),
    client.from('orbit_library_files').delete().eq('user_id', userId),
  ]);

  const ops: Array<PromiseLike<{ error: unknown }>> = [
    client.from('orbit_settings').upsert({
      user_id: userId,
      privacy: snapshot.settings.privacy ?? {},
      profile: snapshot.settings.profile ?? {},
      preferences: snapshot.settings.preferences ?? {},
      notifications: snapshot.settings.notifications ?? {},
      updated_at: new Date().toISOString(),
    }),
  ];

  if (taskRows.length > 0) ops.push(client.from('orbit_tasks').upsert(taskRows));
  if (schedRows.length > 0) ops.push(client.from('orbit_schedules').upsert(schedRows));
  if (autoRows.length > 0) ops.push(client.from('orbit_automations').upsert(autoRows));
  if (fileRows.length > 0) ops.push(client.from('orbit_library_files').upsert(fileRows));
  if (intRows.length > 0) ops.push(client.from('orbit_integrations').upsert(intRows));

  const results = await Promise.all(ops);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    throw new Error('Failed to save workspace state to Supabase');
  }
}
