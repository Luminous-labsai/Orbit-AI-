import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import type { AutomationRunLogEntry } from '../types/orbit.ts';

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

export interface WorkspaceTabsStateSnapshot {
  tabs?: unknown[];
  activeTabId?: string;
  sessionsByTabId?: Record<string, unknown>;
}

export interface WorkspaceStateSnapshot {
  recentTasks: unknown[];
  schedules: unknown[];
  automations: unknown[];
  libraryFiles: unknown[];
  integrations: unknown[];
  notifications?: unknown[];
  runHistory?: unknown[];
  tabsState?: WorkspaceTabsStateSnapshot;
  settings: {
    privacy?: Record<string, unknown>;
    profile?: Record<string, unknown>;
    preferences?: Record<string, unknown>;
    notifications?: Record<string, unknown>;
  };
}

export interface FeedbackRecordInput {
  id: string;
  userId?: string | null;
  userEmail?: string | null;
  category?: string;
  message: string;
  createdAt?: string;
}

export interface FeedbackRecord {
  id: string;
  userId: string | null;
  userEmail: string | null;
  category: string;
  message: string;
  createdAt: string;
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
    next_run_at text,
    enabled boolean not null default true,
    icon_type text not null default 'doc',
    last_run_at text,
    last_run_at_iso text,
    last_summary text,
    prompt text,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `alter table public.orbit_schedules add column if not exists next_run_at text;`,
  `alter table public.orbit_schedules add column if not exists last_run_at_iso text;`,
  `alter table public.orbit_schedules add column if not exists last_summary text;`,
  `alter table public.orbit_schedules add column if not exists prompt text;`,
  `create table if not exists public.orbit_automations (
    id text not null,
    user_id text not null,
    trigger_text text not null,
    action_text text not null,
    enabled boolean not null default true,
    run_count integer not null default 0,
    last_run_at text,
    last_run_at_iso text,
    last_summary text,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `alter table public.orbit_automations add column if not exists last_run_at text;`,
  `alter table public.orbit_automations add column if not exists last_run_at_iso text;`,
  `alter table public.orbit_automations add column if not exists last_summary text;`,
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
    notifications_feed jsonb not null default '[]'::jsonb,
    tabs_state jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
  );`,
  `alter table public.orbit_settings add column if not exists notifications_feed jsonb not null default '[]'::jsonb;`,
  `alter table public.orbit_settings add column if not exists tabs_state jsonb not null default '{}'::jsonb;`,
  `create table if not exists public.orbit_run_history (
    id text not null,
    user_id text not null,
    kind text not null default 'schedule',
    source_id text not null default '',
    title text not null,
    trigger_or_cadence text not null default '',
    executed_at text not null,
    executed_at_label text not null default 'Just now',
    duration_ms integer not null default 0,
    live boolean not null default false,
    summary text not null default '',
    event_type text,
    sources jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now(),
    primary key (user_id, id)
  );`,
  `create table if not exists public.orbit_feedback (
    id text primary key,
    user_id text,
    user_email text,
    category text not null default 'general',
    message text not null,
    created_at timestamptz not null default now()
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
    const [tasksProbe, filesProbe, settingsProbe, runHistoryProbe, feedbackProbe] =
      await Promise.all([
        client.from('orbit_tasks').select('id').limit(1),
        client.from('orbit_library_files').select('id, mime_type, content, base64_data').limit(1),
        client.from('orbit_settings').select('user_id, notifications_feed, tabs_state').limit(1),
        client.from('orbit_run_history').select('id').limit(1),
        client.from('orbit_feedback').select('id').limit(1),
      ]);
    if (
      !tasksProbe.error &&
      !filesProbe.error &&
      !settingsProbe.error &&
      !runHistoryProbe.error &&
      !feedbackProbe.error
    ) {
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

const ANON_WORKSPACE_ID_PATTERN = /^[a-zA-Z0-9_-]{16,64}$/;

export interface WorkspaceOwnerResolution {
  ownerId: string;
  email: string | null;
  isAnonymous: boolean;
}

export function resolveWorkspaceOwnerId(
  authUser: { userId: string; email: string | null } | null,
  anonHeader: string | string[] | undefined
): WorkspaceOwnerResolution | null {
  if (authUser?.userId) {
    return {
      ownerId: authUser.userId,
      email: authUser.email,
      isAnonymous: false,
    };
  }
  const raw = Array.isArray(anonHeader) ? anonHeader[0] : anonHeader;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!ANON_WORKSPACE_ID_PATTERN.test(trimmed)) {
    return null;
  }
  return {
    ownerId: `anon:${trimmed}`,
    email: null,
    isAnonymous: true,
  };
}

function sanitizeTabsState(raw: unknown): WorkspaceTabsStateSnapshot | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const rec = raw as Record<string, unknown>;
  const tabs = Array.isArray(rec.tabs) ? rec.tabs.slice(0, 20) : undefined;
  const activeTabId =
    typeof rec.activeTabId === 'string' && rec.activeTabId.trim()
      ? rec.activeTabId.trim().slice(0, 120)
      : undefined;

  let sessionsByTabId: Record<string, unknown> | undefined;
  if (
    rec.sessionsByTabId &&
    typeof rec.sessionsByTabId === 'object' &&
    !Array.isArray(rec.sessionsByTabId)
  ) {
    const entries = Object.entries(rec.sessionsByTabId as Record<string, unknown>).slice(
      0,
      20
    );
    sessionsByTabId = Object.fromEntries(entries);
  }

  return {
    ...(tabs ? { tabs } : {}),
    ...(activeTabId ? { activeTabId } : {}),
    ...(sessionsByTabId ? { sessionsByTabId } : {}),
  };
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

  const notifications = Array.isArray(rec.notifications)
    ? rec.notifications.slice(0, 50)
    : undefined;
  const runHistory = Array.isArray(rec.runHistory)
    ? rec.runHistory.slice(0, 50)
    : undefined;
  const tabsState = sanitizeTabsState(rec.tabsState);

  return {
    recentTasks: Array.isArray(rec.recentTasks) ? rec.recentTasks.slice(0, 100) : [],
    schedules: Array.isArray(rec.schedules) ? rec.schedules.slice(0, 100) : [],
    automations: Array.isArray(rec.automations) ? rec.automations.slice(0, 100) : [],
    libraryFiles: Array.isArray(rec.libraryFiles) ? rec.libraryFiles.slice(0, 200) : [],
    integrations: Array.isArray(rec.integrations) ? rec.integrations.slice(0, 50) : [],
    ...(notifications ? { notifications } : {}),
    ...(runHistory ? { runHistory } : {}),
    ...(tabsState ? { tabsState } : {}),
    settings: settingsObj,
  };
}

function mapRunHistoryRow(row: Record<string, unknown>): AutomationRunLogEntry {
  const kind: 'schedule' | 'automation' =
    row.kind === 'automation' ? 'automation' : 'schedule';
  const rawEventType =
    typeof row.event_type === 'string' ? row.event_type : undefined;
  const eventType = rawEventType as AutomationRunLogEntry['eventType'];
  return {
    id: String(row.id ?? ''),
    kind,
    sourceId: String(row.source_id ?? ''),
    title: String(row.title ?? 'Run'),
    triggerOrCadence: String(row.trigger_or_cadence ?? ''),
    executedAt: String(row.executed_at ?? ''),
    executedAtLabel: String(row.executed_at_label ?? 'Just now'),
    durationMs: typeof row.duration_ms === 'number' ? row.duration_ms : 0,
    live: Boolean(row.live),
    summary: String(row.summary ?? ''),
    ...(eventType ? { eventType } : {}),
    sources: Array.isArray(row.sources)
      ? row.sources.filter((s): s is string => typeof s === 'string')
      : undefined,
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

  const [tasksRes, schedRes, autoRes, libRes, intRes, settingsRes, runHistRes] =
    await Promise.all([
      client.from('orbit_tasks').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
      client.from('orbit_schedules').select('*').eq('user_id', userId),
      client.from('orbit_automations').select('*').eq('user_id', userId),
      client.from('orbit_library_files').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
      client.from('orbit_integrations').select('*').eq('user_id', userId),
      client.from('orbit_settings').select('*').eq('user_id', userId).maybeSingle(),
      client.from('orbit_run_history').select('*').eq('user_id', userId).order('executed_at', { ascending: false }).limit(50),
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
    nextRunAt: row.next_run_at ?? undefined,
    enabled: Boolean(row.enabled),
    iconType: row.icon_type,
    lastRunAt: row.last_run_at ?? undefined,
    lastRunAtIso: row.last_run_at_iso ?? undefined,
    lastSummary: row.last_summary ?? undefined,
    prompt: row.prompt ?? undefined,
  }));

  const automations = (autoRes.data ?? []).map((row) => ({
    id: row.id,
    trigger: row.trigger_text,
    action: row.action_text,
    enabled: Boolean(row.enabled),
    runCount: typeof row.run_count === 'number' ? row.run_count : 0,
    lastRunAt: row.last_run_at ?? undefined,
    lastRunAtIso: row.last_run_at_iso ?? undefined,
    lastSummary: row.last_summary ?? undefined,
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

  const runHistory = !runHistRes.error
    ? (runHistRes.data ?? []).map((row) => mapRunHistoryRow(row as Record<string, unknown>))
    : [];

  const settingsRow = settingsRes.data as Record<string, unknown> | null;
  const notificationsFeed =
    settingsRow && Array.isArray(settingsRow.notifications_feed)
      ? settingsRow.notifications_feed
      : [];
  const tabsState = settingsRow ? sanitizeTabsState(settingsRow.tabs_state) : undefined;

  const empty =
    tasks.length === 0 &&
    schedules.length === 0 &&
    automations.length === 0 &&
    libraryFiles.length === 0 &&
    integrations.length === 0 &&
    runHistory.length === 0 &&
    !settingsRow;

  return {
    empty,
    state: {
      recentTasks: tasks,
      schedules,
      automations,
      libraryFiles,
      integrations,
      notifications: notificationsFeed,
      runHistory,
      ...(tabsState ? { tabsState } : {}),
      settings: settingsRow
        ? {
            privacy: settingsRow.privacy as Record<string, unknown> | undefined,
            profile: settingsRow.profile as Record<string, unknown> | undefined,
            preferences: settingsRow.preferences as Record<string, unknown> | undefined,
            notifications: settingsRow.notifications as Record<string, unknown> | undefined,
          }
        : {},
    },
  };
}

function buildScheduleRows(userId: string, schedules: unknown[]) {
  return schedules
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      id: String(s.id ?? `sched-${Date.now()}`),
      user_id: userId,
      title: String(s.title ?? 'Schedule').slice(0, 200),
      cadence: String(s.cadence ?? 'Weekly').slice(0, 120),
      next_run: String(s.nextRun ?? 'Upcoming').slice(0, 120),
      next_run_at: typeof s.nextRunAt === 'string' ? s.nextRunAt.slice(0, 80) : null,
      enabled: Boolean(s.enabled),
      icon_type: String(s.iconType ?? 'doc').slice(0, 30),
      last_run_at: typeof s.lastRunAt === 'string' ? s.lastRunAt.slice(0, 80) : null,
      last_run_at_iso: typeof s.lastRunAtIso === 'string' ? s.lastRunAtIso.slice(0, 80) : null,
      last_summary: typeof s.lastSummary === 'string' ? s.lastSummary.slice(0, 4000) : null,
      prompt: typeof s.prompt === 'string' ? s.prompt.slice(0, 2000) : null,
      updated_at: new Date().toISOString(),
    }));
}

function buildAutomationRows(userId: string, automations: unknown[]) {
  return automations
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a) => ({
      id: String(a.id ?? `auto-${Date.now()}`),
      user_id: userId,
      trigger_text: String(a.trigger ?? '').slice(0, 300),
      action_text: String(a.action ?? '').slice(0, 300),
      enabled: Boolean(a.enabled),
      run_count: typeof a.runCount === 'number' ? a.runCount : 0,
      last_run_at: typeof a.lastRunAt === 'string' ? a.lastRunAt.slice(0, 80) : null,
      last_run_at_iso: typeof a.lastRunAtIso === 'string' ? a.lastRunAtIso.slice(0, 80) : null,
      last_summary: typeof a.lastSummary === 'string' ? a.lastSummary.slice(0, 4000) : null,
      updated_at: new Date().toISOString(),
    }));
}

function buildRunHistoryRows(userId: string, entries: unknown[]) {
  return entries
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .slice(0, 50)
    .map((e) => ({
      id: String(e.id ?? `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      user_id: userId,
      kind: e.kind === 'automation' ? 'automation' : 'schedule',
      source_id: String(e.sourceId ?? '').slice(0, 120),
      title: String(e.title ?? 'Run').slice(0, 240),
      trigger_or_cadence: String(e.triggerOrCadence ?? '').slice(0, 240),
      executed_at: String(e.executedAt ?? new Date().toISOString()).slice(0, 80),
      executed_at_label: String(e.executedAtLabel ?? 'Just now').slice(0, 80),
      duration_ms: typeof e.durationMs === 'number' ? Math.max(0, Math.round(e.durationMs)) : 0,
      live: Boolean(e.live),
      summary: String(e.summary ?? '').slice(0, 4000),
      event_type: typeof e.eventType === 'string' ? e.eventType.slice(0, 60) : null,
      sources: Array.isArray(e.sources)
        ? e.sources.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : [],
      updated_at: new Date().toISOString(),
    }));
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

  const schedRows = buildScheduleRows(userId, snapshot.schedules);
  const autoRows = buildAutomationRows(userId, snapshot.automations);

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

  const runRows = Array.isArray(snapshot.runHistory)
    ? buildRunHistoryRows(userId, snapshot.runHistory)
    : null;

  const deleteOps: Array<PromiseLike<{ error: unknown }>> = [
    client.from('orbit_tasks').delete().eq('user_id', userId),
    client.from('orbit_schedules').delete().eq('user_id', userId),
    client.from('orbit_automations').delete().eq('user_id', userId),
    client.from('orbit_library_files').delete().eq('user_id', userId),
  ];
  if (runRows !== null) {
    deleteOps.push(client.from('orbit_run_history').delete().eq('user_id', userId));
  }
  await Promise.all(deleteOps);

  const ops: Array<PromiseLike<{ error: unknown }>> = [
    client.from('orbit_settings').upsert({
      user_id: userId,
      privacy: snapshot.settings.privacy ?? {},
      profile: snapshot.settings.profile ?? {},
      preferences: snapshot.settings.preferences ?? {},
      notifications: snapshot.settings.notifications ?? {},
      ...(Array.isArray(snapshot.notifications)
        ? { notifications_feed: snapshot.notifications.slice(0, 50) }
        : {}),
      ...(snapshot.tabsState ? { tabs_state: snapshot.tabsState } : {}),
      updated_at: new Date().toISOString(),
    }),
  ];

  if (taskRows.length > 0) ops.push(client.from('orbit_tasks').upsert(taskRows));
  if (schedRows.length > 0) ops.push(client.from('orbit_schedules').upsert(schedRows));
  if (autoRows.length > 0) ops.push(client.from('orbit_automations').upsert(autoRows));
  if (fileRows.length > 0) ops.push(client.from('orbit_library_files').upsert(fileRows));
  if (intRows.length > 0) ops.push(client.from('orbit_integrations').upsert(intRows));
  if (runRows && runRows.length > 0) {
    ops.push(client.from('orbit_run_history').upsert(runRows));
  }

  const results = await Promise.all(ops);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    throw new Error('Failed to save workspace state to Supabase');
  }
}

export async function saveFeedbackToSupabase(
  record: FeedbackRecordInput
): Promise<{ persisted: boolean }> {
  const client = getSupabaseAdminClient();
  if (!client) return { persisted: false };
  await ensureSupabaseSchema().catch(() => false);

  const category =
    typeof record.category === 'string' && record.category.trim()
      ? record.category.trim().slice(0, 60)
      : 'general';

  try {
    const { error } = await client.from('orbit_feedback').insert({
      id: String(record.id).slice(0, 120),
      user_id: record.userId ? String(record.userId).slice(0, 120) : null,
      user_email: record.userEmail ? String(record.userEmail).slice(0, 240) : null,
      category,
      message: String(record.message).slice(0, 4000),
      created_at: record.createdAt || new Date().toISOString(),
    });
    if (error) {
      return { persisted: false };
    }
    return { persisted: true };
  } catch {
    return { persisted: false };
  }
}

export async function loadFeedbackForUser(
  userId: string
): Promise<FeedbackRecord[]> {
  const client = getSupabaseAdminClient();
  if (!client) return [];
  await ensureSupabaseSchema().catch(() => false);

  try {
    const { data, error } = await client
      .from('orbit_feedback')
      .select('id, user_id, user_email, category, message, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({
      id: String(row.id),
      userId: row.user_id ? String(row.user_id) : null,
      userEmail: row.user_email ? String(row.user_email) : null,
      category: String(row.category ?? 'general'),
      message: String(row.message ?? ''),
      createdAt: String(row.created_at ?? ''),
    }));
  } catch {
    return [];
  }
}

export async function loadRunHistoryForUser(
  userId: string
): Promise<AutomationRunLogEntry[]> {
  const client = getSupabaseAdminClient();
  if (!client) return [];
  await ensureSupabaseSchema().catch(() => false);

  try {
    const { data, error } = await client
      .from('orbit_run_history')
      .select('*')
      .eq('user_id', userId)
      .order('executed_at', { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return [];
    return data.map((row) => mapRunHistoryRow(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function appendRunHistoryForUser(
  userId: string,
  entries: unknown[]
): Promise<boolean> {
  const client = getSupabaseAdminClient();
  if (!client || entries.length === 0) return false;
  await ensureSupabaseSchema().catch(() => false);

  try {
    const rows = buildRunHistoryRows(userId, entries);
    if (rows.length === 0) return false;
    const { error } = await client.from('orbit_run_history').upsert(rows);
    return !error;
  } catch {
    return false;
  }
}

export async function syncSchedulerRecordsForUser(
  userId: string,
  params: { schedules?: unknown[]; automations?: unknown[]; runHistory?: unknown[] }
): Promise<boolean> {
  const client = getSupabaseAdminClient();
  if (!client) return false;
  await ensureSupabaseSchema().catch(() => false);

  try {
    const ops: Array<PromiseLike<{ error: unknown }>> = [];
    if (Array.isArray(params.schedules) && params.schedules.length > 0) {
      const schedRows = buildScheduleRows(userId, params.schedules);
      if (schedRows.length > 0) {
        ops.push(client.from('orbit_schedules').upsert(schedRows));
      }
    }
    if (Array.isArray(params.automations) && params.automations.length > 0) {
      const autoRows = buildAutomationRows(userId, params.automations);
      if (autoRows.length > 0) {
        ops.push(client.from('orbit_automations').upsert(autoRows));
      }
    }
    if (Array.isArray(params.runHistory) && params.runHistory.length > 0) {
      const runRows = buildRunHistoryRows(userId, params.runHistory);
      if (runRows.length > 0) {
        ops.push(client.from('orbit_run_history').upsert(runRows));
      }
    }
    if (ops.length === 0) return true;
    const res = await Promise.all(ops);
    return res.every((r) => !r.error);
  } catch {
    return false;
  }
}

export async function clearRunHistoryForUser(userId: string): Promise<boolean> {
  const client = getSupabaseAdminClient();
  if (!client) return false;
  await ensureSupabaseSchema().catch(() => false);

  try {
    const { error } = await client.from('orbit_run_history').delete().eq('user_id', userId);
    return !error;
  } catch {
    return false;
  }
}

