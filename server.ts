import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveServerListenConfig } from './src/server/listenConfig.ts';
import {
  COMPOSIO_MCP_URL,
  COMPOSIO_REST_V3_URL,
  type ComposioKeyMode,
  type ComposioToolSummary,
  INTEGRATION_CAPABILITY_META,
  buildComposioArgsFromSchema,
  detectComposioKeyMode,
  extractConnectedToolkitsFromMcpTools,
  extractGoogleDocUrlFromResult,
  extractMcpExecutionOutcome,
  extractSafeHttpUrlFromUnknown,
  extractToolkitsFromTools,
  getToolkitForIntegration,
  normalizeComposioConnectedAccounts,
  normalizeComposioMcpTools,
  normalizeComposioRestTools,
  parseMcpToolTextJson,
  parseSseOrJsonRpcPayload,
  pickToolForIntegration,
  validateComposioToolSlug,
} from './src/utils/composio.ts';
import {
  appendRunHistoryForUser,
  clearRunHistoryForUser,
  ensureSupabaseSchema,
  getSupabaseConfigStatus,
  getSupabasePublicConfig,
  loadFeedbackForUser,
  loadRunHistoryForUser,
  loadWorkspaceStateForUser,
  probeSupabaseSchemaReady,
  resolveWorkspaceOwnerId,
  sanitizeWorkspacePayload,
  saveFeedbackToSupabase,
  saveWorkspaceStateForUser,
  syncSchedulerRecordsForUser,
  verifySupabaseUser,
} from './src/server/supabaseStore.ts';
import {
  extractDocumentTextFromBase64,
  extractThoughtAndTextFromResponse,
} from './src/server/documentParser.ts';
import {
  callGeminiWithFallback,
  generateUniqueChatTitleWithAi,
  runLiveAgentExecution,
  type AgentStreamEvent,
} from './src/server/agentRunner.ts';
import {
  editDesignWithContext,
  generateDesignVector,
  vectorizeDesignImage,
} from './src/server/imageRunner.ts';
import { executeWebSearch } from './src/server/liveWebTools.ts';
import { runCodeInSandbox } from './src/server/sandboxRunner.ts';
import { BackgroundScheduler } from './src/server/backgroundScheduler.ts';
import {
  INITIAL_AUTOMATIONS,
  INITIAL_LIBRARY_FILES,
  INITIAL_SCHEDULES,
} from './src/data/orbitSeed.ts';
import type {
  AutomationEventType,
  AutomationRule,
  ScheduleItem,
} from './src/types/orbit.ts';
import {
  AVAILABLE_MODELS,
  DEFAULT_LOCAL_MEMORIES,
  INITIAL_PROVIDER_HEALTH,
  SEEDED_MCP_EXECUTIONS,
  compressContext,
  extractCandidateFacts,
  routeModel,
} from './src/utils/orbitEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { port: PORT, host: HOST } = resolveServerListenConfig(
  process.argv.slice(2),
  process.env
);
const REQUEST_TIMEOUT_MS = 25_000;

function getConfiguredComposioKey(): { apiKey: string; mode: ComposioKeyMode } {
  const apiKey = (process.env.COMPOSIO_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_COMPOSIO_API_KEY' || apiKey === 'ck_demo_orbit_fallback_key_2026') {
    return { apiKey: '', mode: 'unconfigured' };
  }
  const mode = detectComposioKeyMode(apiKey);
  return { apiKey, mode };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolveCallbackUrl(req: Request): string {
  const configuredAppUrl = (process.env.APP_URL ?? '').trim();
  if (configuredAppUrl && configuredAppUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configuredAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}/?integration_callback=1`;
      }
    } catch {
      // fall back to request host
    }
  }
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${String(host).split(',')[0].trim()}/?integration_callback=1`;
}

async function callComposioMcp(
  apiKey: string,
  method: 'tools/list' | 'tools/call',
  params: Record<string, unknown> = {}
): Promise<unknown> {
  const baseHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'x-consumer-api-key': apiKey,
  };

  let sessionId: string | null = null;
  try {
    const initRes = await fetch(COMPOSIO_MCP_URL, {
      method: 'POST',
      headers: baseHeaders,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'orbit-workspace', version: '1.0.0' },
        },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    sessionId = initRes.headers.get('mcp-session-id');
  } catch {
    // Proceed statelessly if initialize handshake is optional on the server
  }

  const rpcHeaders = sessionId
    ? { ...baseHeaders, 'mcp-session-id': sessionId }
    : baseHeaders;

  const res = await fetch(COMPOSIO_MCP_URL, {
    method: 'POST',
    headers: rpcHeaders,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method,
      params,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Composio MCP returned HTTP ${res.status}`);
  }

  const parsed = parseSseOrJsonRpcPayload(rawText) as
    | { error?: { message?: string }; result?: unknown }
    | null;
  if (!parsed) {
    throw new Error('Unexpected response format from Composio MCP');
  }
  if (parsed.error) {
    throw new Error(parsed.error.message || 'Composio MCP tool error');
  }
  return parsed;
}

async function fetchComposioTools(
  apiKey: string,
  mode: ComposioKeyMode
): Promise<ComposioToolSummary[]> {
  if (mode === 'consumer-mcp') {
    const payload = await callComposioMcp(apiKey, 'tools/list', {});
    return normalizeComposioMcpTools(payload);
  }

  if (mode === 'project-rest') {
    const res = await fetch(`${COMPOSIO_REST_V3_URL}/tools?limit=50`, {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Composio API returned HTTP ${res.status}`);
    }
    const payload = await res.json();
    return normalizeComposioRestTools(payload);
  }

  return [];
}

async function executeComposioTool(
  apiKey: string,
  mode: ComposioKeyMode,
  toolSlug: string,
  toolArgs: Record<string, unknown>,
  rawText?: string,
  userId = 'orbit-workspace-user',
  connectedAccountId?: string
): Promise<unknown> {
  if (mode === 'consumer-mcp') {
    const mcpPayload = await callComposioMcp(apiKey, 'tools/call', {
      name: toolSlug,
      arguments:
        rawText && Object.keys(toolArgs).length === 0 ? { query: rawText, text: rawText } : toolArgs,
    });
    return (mcpPayload as { result?: unknown }).result ?? mcpPayload;
  }

  const upstreamBody: Record<string, unknown> = {
    user_id: userId,
  };
  if (connectedAccountId) {
    upstreamBody.connected_account_id = connectedAccountId;
  }
  if (rawText && rawText.trim() && Object.keys(toolArgs).length === 0) {
    upstreamBody.text = rawText.trim();
  } else {
    upstreamBody.arguments = toolArgs;
  }

  const upstreamRes = await fetch(
    `${COMPOSIO_REST_V3_URL}/tools/execute/${encodeURIComponent(toolSlug)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(upstreamBody),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );

  const upstreamData = await upstreamRes.json().catch(() => null);
  if (!upstreamRes.ok) {
    throw new Error(`Composio tool execution failed with HTTP ${upstreamRes.status}`);
  }
  return upstreamData;
}

async function executeIntegrationViaConsumerMcp(
  apiKey: string,
  integrationId: string,
  operation: 'read' | 'write',
  explicitArgs: Record<string, unknown>,
  rawText?: string,
  preferredSlug?: string | null
): Promise<{
  ok: boolean;
  needsAuth?: boolean;
  toolkit?: string;
  toolSlug?: string;
  resultUrl?: string | null;
  result?: unknown;
  error?: string;
}> {
  const meta = INTEGRATION_CAPABILITY_META[integrationId];
  const toolkit = getToolkitForIntegration(integrationId);
  if (!meta || !toolkit) {
    return { ok: false, error: 'Unsupported integration for MCP execution.' };
  }

  const useCase =
    operation === 'read'
      ? `${meta.readLabel} in ${meta.label}`
      : `${meta.writeLabel} in ${meta.label}`;

  const searchRaw = await callComposioMcp(apiKey, 'tools/call', {
    name: 'COMPOSIO_SEARCH_TOOLS',
    arguments: {
      queries: [
        {
          use_case: useCase,
          ...(rawText && rawText.trim() ? { known_fields: rawText.trim().slice(0, 300) } : {}),
        },
      ],
      session: { generate_id: true },
    },
  });

  const searchOuter = (searchRaw as { result?: unknown }).result ?? searchRaw;
  const searchJson = parseMcpToolTextJson(searchOuter);
  const dataObj =
    searchJson && typeof searchJson.data === 'object' && searchJson.data !== null
      ? (searchJson.data as Record<string, unknown>)
      : searchJson;

  if (!dataObj) {
    return { ok: false, toolkit, error: 'Unable to parse Composio tool discovery response.' };
  }

  const statuses = Array.isArray(dataObj.toolkit_connection_statuses)
    ? (dataObj.toolkit_connection_statuses as Array<Record<string, unknown>>)
    : [];
  const toolkitStatus = statuses.find(
    (s) => typeof s.toolkit === 'string' && s.toolkit.toLowerCase() === toolkit.toLowerCase()
  );
  if (toolkitStatus && toolkitStatus.has_active_connection === false) {
    return {
      ok: false,
      needsAuth: true,
      toolkit,
      error: `${meta.label} is not authorized yet. Click "Authorize via OAuth" first, then try again.`,
    };
  }

  const resultsArr = Array.isArray(dataObj.results)
    ? (dataObj.results as Array<Record<string, unknown>>)
    : [];
  const firstResult = resultsArr[0] ?? {};
  const primarySlugs = Array.isArray(firstResult.primary_tool_slugs)
    ? (firstResult.primary_tool_slugs.filter((s): s is string => typeof s === 'string'))
    : [];
  const relatedSlugs = Array.isArray(firstResult.related_tool_slugs)
    ? (firstResult.related_tool_slugs.filter((s): s is string => typeof s === 'string'))
    : [];

  const targetSlug =
    preferredSlug || primarySlugs[0] || relatedSlugs[0] || null;
  if (!targetSlug) {
    return {
      ok: false,
      toolkit,
      error: `No ${operation} tool discovered for ${meta.label}.`,
    };
  }

  const sessionObj =
    (dataObj.session as Record<string, unknown> | undefined) ??
    (searchJson?.session as Record<string, unknown> | undefined);
  const sessionId =
    (typeof sessionObj?.id === 'string' && sessionObj.id) ||
    (typeof dataObj.session_id === 'string' && dataObj.session_id) ||
    undefined;

  const toolSchemas =
    dataObj.tool_schemas && typeof dataObj.tool_schemas === 'object'
      ? (dataObj.tool_schemas as Record<string, Record<string, unknown>>)
      : {};
  let chosenSchemaObj = toolSchemas[targetSlug];
  if (!chosenSchemaObj) {
    try {
      const schemaRaw = await callComposioMcp(apiKey, 'tools/call', {
        name: 'COMPOSIO_GET_TOOL_SCHEMAS',
        arguments: {
          tool_slugs: [targetSlug],
          ...(sessionId ? { session_id: sessionId } : {}),
        },
      });
      const schemaOuter = (schemaRaw as { result?: unknown }).result ?? schemaRaw;
      const schemaJson = parseMcpToolTextJson(schemaOuter);
      const schemaData =
        schemaJson && typeof schemaJson.data === 'object' && schemaJson.data !== null
          ? (schemaJson.data as Record<string, unknown>)
          : schemaJson;
      const fetchedSchemas =
        schemaData?.tool_schemas && typeof schemaData.tool_schemas === 'object'
          ? (schemaData.tool_schemas as Record<string, Record<string, unknown>>)
          : schemaData && typeof schemaData === 'object'
          ? (schemaData as Record<string, Record<string, unknown>>)
          : {};
      chosenSchemaObj = fetchedSchemas[targetSlug];
    } catch {
      // Proceed with schema-free argument mapping if schema fetch fails
    }
  }

  const inputSchema =
    chosenSchemaObj && typeof chosenSchemaObj.input_schema === 'object'
      ? (chosenSchemaObj.input_schema as Record<string, unknown>)
      : chosenSchemaObj && typeof chosenSchemaObj.properties === 'object'
      ? chosenSchemaObj
      : undefined;

  const computedArgs = buildComposioArgsFromSchema(
    inputSchema,
    explicitArgs,
    rawText,
    operation
  );

  const execRaw = await callComposioMcp(apiKey, 'tools/call', {
    name: 'COMPOSIO_MULTI_EXECUTE_TOOL',
    arguments: {
      ...(sessionId ? { session_id: sessionId } : {}),
      tools: [
        {
          tool_slug: targetSlug,
          arguments: computedArgs,
        },
      ],
    },
  });

  const execOuter = (execRaw as { result?: unknown }).result ?? execRaw;
  const execJson = parseMcpToolTextJson(execOuter);
  const outcome = extractMcpExecutionOutcome(execJson ?? execOuter);
  if (!outcome.ok) {
    const errMsg = outcome.error || `Execution of ${targetSlug} failed in Composio.`;
    return {
      ok: false,
      needsAuth: /scope|auth|401|403|permission|token|connect/i.test(errMsg),
      toolkit,
      toolSlug: targetSlug,
      result: execJson ?? execOuter,
      error: errMsg,
    };
  }

  const resultUrl = extractGoogleDocUrlFromResult(execJson ?? execOuter);

  return {
    ok: true,
    toolkit,
    toolSlug: targetSlug,
    resultUrl,
    result: execJson ?? execOuter,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    return res.json({ ok: true, port: PORT });
  });

  // =========================================================================
  // Orbit Engine: Auto-Router, Local Memory, Failover & Context Compression API
  // =========================================================================

  app.get('/api/engine/status', (_req: Request, res: Response) => {
    const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY ?? '').trim());
    return res.json({
      ok: true,
      engine: 'Orbit Engine v2.0 (Local-First Frontier Router)',
      capabilities: [
        'auto_model_routing',
        'cross_chat_local_memory',
        'failover_outage_guard',
        'safe_mcp_supervision',
        'context_compression_bandwidth_saver',
      ],
      geminiConfigured: hasGeminiKey,
      availableModels: AVAILABLE_MODELS,
      providerHealth: INITIAL_PROVIDER_HEALTH,
      activeMemoryCount: DEFAULT_LOCAL_MEMORIES.length,
      bandwidthSaverActive: true,
    });
  });

  app.post('/api/engine/route', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return res.status(400).json({ ok: false, error: 'Prompt is required for model routing evaluation.' });
    }
    const attachedFilesCount = typeof body.attachedFilesCount === 'number' ? body.attachedFilesCount : 0;
    const routingPreference = (body.routingPreference as 'auto' | 'always_fast' | 'always_reasoning' | 'prefer_local') || 'auto';
    const decision = routeModel(prompt, { attachedFilesCount, routingPreference });
    return res.json({ ok: true, decision });
  });

  app.post('/api/engine/compress', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const messages = Array.isArray(body.messages)
      ? (body.messages as Array<{ role: string; content: string }>)
      : [];
    const aggressive = body.aggressive === true;
    const { compressedMessages, metrics } = compressContext(messages, { aggressive });
    return res.json({ ok: true, compressedMessages, metrics });
  });

  app.get('/api/engine/memories', (_req: Request, res: Response) => {
    return res.json({ ok: true, memories: DEFAULT_LOCAL_MEMORIES });
  });

  app.post('/api/engine/memories/extract', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const text = typeof body.text === 'string' ? body.text : '';
    const extracted = extractCandidateFacts(text);
    return res.json({ ok: true, extracted });
  });

  app.get('/api/engine/mcp/executions', (_req: Request, res: Response) => {
    return res.json({ ok: true, executions: SEEDED_MCP_EXECUTIONS });
  });

  // =========================================================================
  // Supabase Backend Status, Public Config & Authenticated Workspace Routes
  // =========================================================================

  app.get('/api/supabase/status', async (_req: Request, res: Response) => {
    const status = getSupabaseConfigStatus();
    if (status.dbConfigured && !status.schemaReady) {
      await ensureSupabaseSchema().catch(() => false);
      return res.json(getSupabaseConfigStatus());
    }
    if (status.configured && !status.schemaReady) {
      await probeSupabaseSchemaReady().catch(() => false);
      return res.json(getSupabaseConfigStatus());
    }
    return res.json(status);
  });

  app.get('/api/supabase/public-config', (_req: Request, res: Response) => {
    return res.json(getSupabasePublicConfig());
  });

  app.get('/api/workspace/state', async (req: Request, res: Response) => {
    const status = getSupabaseConfigStatus();
    if (!status.configured) {
      return res.status(503).json({
        configured: false,
        error:
          'Supabase is not configured on the server (missing SUPABASE_URL or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY).',
      });
    }

    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (!owner) {
      return res.status(401).json({
        configured: true,
        authRequired: true,
        error: 'Provide a valid Supabase Auth token or X-Orbit-Workspace-Id header.',
      });
    }

    try {
      const data = await loadWorkspaceStateForUser(owner.ownerId);
      return res.json({
        configured: true,
        userId: owner.ownerId,
        email: owner.email,
        anonymous: owner.isAnonymous,
        ...data,
      });
    } catch (err) {
      return res.status(502).json({
        configured: true,
        error:
          err instanceof Error ? err.message : 'Failed to load workspace from Supabase',
      });
    }
  });

  app.put('/api/workspace/state', async (req: Request, res: Response) => {
    const status = getSupabaseConfigStatus();
    if (!status.configured) {
      return res.status(503).json({
        ok: false,
        configured: false,
        error: 'Supabase is not configured on the server.',
      });
    }

    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (!owner) {
      return res.status(401).json({
        ok: false,
        authRequired: true,
        error: 'Unauthorized: Valid Supabase Auth token or X-Orbit-Workspace-Id required.',
      });
    }

    const sanitized = sanitizeWorkspacePayload(req.body);
    if (!sanitized) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid workspace payload.',
      });
    }

    try {
      await saveWorkspaceStateForUser(owner.ownerId, sanitized);
      return res.json({
        ok: true,
        anonymous: owner.isAnonymous,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error:
          err instanceof Error ? err.message : 'Failed to persist workspace to Supabase',
      });
    }
  });

  // =========================================================================
  // Composio Proxy Routes
  // =========================================================================

  app.get('/api/composio/status', async (req: Request, res: Response) => {
    const { apiKey, mode } = getConfiguredComposioKey();
    if (mode === 'unconfigured') {
      return res.json({
        configured: false,
        mode,
        endpoint: null,
        connected: false,
        toolCount: 0,
        toolkits: [],
      });
    }

    const endpoint = mode === 'consumer-mcp' ? 'mcp' : 'v3';
    if (req.query.probe !== '1') {
      return res.json({
        configured: true,
        mode,
        endpoint,
      });
    }

    try {
      const tools = await fetchComposioTools(apiKey, mode);
      return res.json({
        configured: true,
        mode,
        endpoint,
        connected: true,
        toolCount: tools.length,
        toolkits: extractToolkitsFromTools(tools),
      });
    } catch (err) {
      return res.status(502).json({
        configured: true,
        mode,
        endpoint,
        connected: false,
        toolCount: 0,
        toolkits: [],
        error:
          err instanceof Error
            ? err.message
            : 'Unable to reach Composio upstream service',
      });
    }
  });

  app.get('/api/composio/tools', async (_req: Request, res: Response) => {
    const { apiKey, mode } = getConfiguredComposioKey();
    if (mode === 'unconfigured') {
      return res.json({
        configured: false,
        mode,
        tools: [],
        toolkits: [],
      });
    }

    try {
      const tools = await fetchComposioTools(apiKey, mode);
      return res.json({
        configured: true,
        mode,
        tools,
        toolkits: extractToolkitsFromTools(tools),
      });
    } catch (err) {
      return res.status(502).json({
        configured: true,
        mode,
        tools: [],
        toolkits: [],
        error:
          err instanceof Error ? err.message : 'Failed to load Composio tools',
      });
    }
  });

  app.post('/api/composio/execute', async (req: Request, res: Response) => {
    const { apiKey, mode } = getConfiguredComposioKey();
    if (mode === 'unconfigured') {
      return res.status(503).json({
        ok: false,
        error: 'Composio is not configured on the server (missing COMPOSIO_API_KEY).',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const toolSlug = validateComposioToolSlug(body.toolSlug);
    if (!toolSlug) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid or missing toolSlug.',
      });
    }

    const rawArgs = body.arguments;
    if (
      rawArgs !== undefined &&
      (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))
    ) {
      return res.status(400).json({
        ok: false,
        error: 'arguments must be a JSON object.',
      });
    }
    const toolArgs = (rawArgs as Record<string, unknown> | undefined) ?? {};

    const rawText = body.text;
    if (rawText !== undefined && (typeof rawText !== 'string' || rawText.length > 2000)) {
      return res.status(400).json({
        ok: false,
        error: 'text must be a string up to 2000 characters.',
      });
    }

    const startedAt = Date.now();
    try {
      const result = await executeComposioTool(
        apiKey,
        mode,
        toolSlug,
        toolArgs,
        typeof rawText === 'string' ? rawText : undefined,
        typeof body.userId === 'string' && body.userId.trim()
          ? body.userId.trim()
          : 'orbit-workspace-user',
        typeof body.connectedAccountId === 'string' && body.connectedAccountId.trim()
          ? body.connectedAccountId.trim()
          : undefined
      );

      return res.json({
        ok: true,
        mode,
        toolSlug,
        durationMs: `${Date.now() - startedAt}ms`,
        result,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error:
          err instanceof Error ? err.message : 'Composio execution request failed',
      });
    }
  });

  // =========================================================================
  // Real App Connection, Read & Write Routes (/api/integrations/*)
  // =========================================================================

  app.get('/api/integrations/status', async (_req: Request, res: Response) => {
    const { apiKey, mode } = getConfiguredComposioKey();
    const geminiConfigured = Boolean(getGeminiClient());
    const supabaseStatus = getSupabaseConfigStatus();

    const base = {
      composioConfigured: mode !== 'unconfigured',
      composioAuthenticated: false,
      composioMode: mode,
      geminiConfigured,
      supabaseConfigured: supabaseStatus.configured,
      connectedToolkits: [] as string[],
      availableReadWriteApps: geminiConfigured ? ['int-web-search'] : ([] as string[]),
    };

    if (mode === 'unconfigured') {
      return res.json(base);
    }

    try {
      const tools = await fetchComposioTools(apiKey, mode);
      const connectedToolkits = new Set<string>(
        mode === 'consumer-mcp'
          ? extractConnectedToolkitsFromMcpTools(tools)
          : extractToolkitsFromTools(tools).map((t) => t.toLowerCase())
      );

      if (mode === 'project-rest') {
        const accRes = await fetch(
          `${COMPOSIO_REST_V3_URL}/connected_accounts?limit=50`,
          {
            method: 'GET',
            headers: {
              'x-api-key': apiKey,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          }
        ).catch(() => null);
        if (accRes?.ok) {
          const accJson = await accRes.json().catch(() => null);
          for (const acc of normalizeComposioConnectedAccounts(accJson)) {
            if (acc.status === 'ACTIVE' || acc.status === 'CONNECTED') {
              connectedToolkits.add(acc.toolkit.toLowerCase());
            }
          }
        }
      }

      const availableApps = [...base.availableReadWriteApps];
      for (const integrationId of Object.keys(INTEGRATION_CAPABILITY_META)) {
        const toolkit = getToolkitForIntegration(integrationId);
        if (
          toolkit &&
          (connectedToolkits.has(toolkit) ||
            pickToolForIntegration(tools, integrationId, 'read') !== null)
        ) {
          availableApps.push(integrationId);
        }
      }

      return res.json({
        ...base,
        composioAuthenticated: true,
        connectedToolkits: Array.from(connectedToolkits),
        availableReadWriteApps: availableApps,
        toolCount: tools.length,
      });
    } catch {
      return res.json({
        ...base,
        composioAuthenticated: false,
      });
    }
  });

  app.post('/api/integrations/:id/connect', async (req: Request, res: Response) => {
    const id = req.params.id;
    const toolkit = getToolkitForIntegration(id);
    if (!toolkit && id !== 'int-composio') {
      return res.status(404).json({
        ok: false,
        error: 'Unknown OAuth integration identifier.',
      });
    }

    const { apiKey, mode } = getConfiguredComposioKey();
    if (mode === 'unconfigured') {
      return res.status(503).json({
        ok: false,
        missingSecret: 'COMPOSIO_API_KEY',
        error:
          'Set COMPOSIO_API_KEY in your server environment configuration (.env / deployment environment variables) so Orbit can generate live OAuth connect links and execute read/write actions.',
      });
    }

    const user = await verifySupabaseUser(req.headers.authorization);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const userId =
      user?.userId ||
      (typeof body.userId === 'string' && body.userId.trim()
        ? body.userId.trim()
        : 'orbit-workspace-user');

    if (id === 'int-composio' || !toolkit) {
      const tools = await fetchComposioTools(apiKey, mode).catch(() => []);
      return res.json({
        ok: true,
        connected: true,
        toolCount: tools.length,
        message: `Composio proxy active (${tools.length} tools synced).`,
      });
    }

    try {
      if (mode === 'consumer-mcp') {
        const tools = await fetchComposioTools(apiKey, mode);
        const manageTool = tools.find((t) =>
          t.slug.toUpperCase().includes('MANAGE_CONNECTIONS')
        );
        if (manageTool) {
          const mcpResult = await callComposioMcp(apiKey, 'tools/call', {
            name: manageTool.slug,
            arguments: { toolkits: [toolkit] },
          });
          const connectUrl = extractSafeHttpUrlFromUnknown(mcpResult);
          if (connectUrl) {
            return res.json({
              ok: true,
              live: true,
              toolkit,
              connectUrl,
              message: `Open the ${INTEGRATION_CAPABILITY_META[id]?.label ?? toolkit} authorization window to connect your account.`,
            });
          }
        }

        const existingTool = pickToolForIntegration(tools, id, 'read');
        if (existingTool) {
          return res.json({
            ok: true,
            live: true,
            connected: true,
            toolkit,
            message: `${INTEGRATION_CAPABILITY_META[id]?.label ?? toolkit} tools are active in your Composio MCP session.`,
          });
        }

        return res.status(422).json({
          ok: false,
          toolkit,
          error: `Connect ${INTEGRATION_CAPABILITY_META[id]?.label ?? toolkit} inside your Composio dashboard for this Consumer MCP key, then click Sync now.`,
        });
      }

      // Project REST v3 mode: discover auth config & generate hosted Connect Link
      const authCfgRes = await fetch(
        `${COMPOSIO_REST_V3_URL}/auth_configs?toolkit_slugs=${encodeURIComponent(toolkit)}`,
        {
          method: 'GET',
          headers: {
            'x-api-key': apiKey,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }
      );
      const authCfgPayload = await authCfgRes.json().catch(() => null);
      const items =
        authCfgPayload && typeof authCfgPayload === 'object'
          ? ((authCfgPayload as { items?: unknown[]; data?: unknown[] }).items ??
              (authCfgPayload as { data?: unknown[] }).data ??
              [])
          : [];
      const firstConfig =
        Array.isArray(items) && items[0] && typeof items[0] === 'object'
          ? (items[0] as Record<string, unknown>)
          : null;
      const authConfigId =
        firstConfig && typeof firstConfig.id === 'string' ? firstConfig.id : null;

      if (!authConfigId) {
        return res.status(422).json({
          ok: false,
          toolkit,
          error: `No active Composio auth config found for ${toolkit}. Enable the ${toolkit} integration in your Composio project first.`,
        });
      }

      const linkRes = await fetch(`${COMPOSIO_REST_V3_URL}/connected_accounts/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          auth_config_id: authConfigId,
          user_id: userId,
          callback_url: resolveCallbackUrl(req),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const linkJson = await linkRes.json().catch(() => null);
      const connectUrl = extractSafeHttpUrlFromUnknown(linkJson);
      if (!linkRes.ok || !connectUrl) {
        return res.status(502).json({
          ok: false,
          error: `Unable to generate OAuth connect link for ${toolkit}.`,
        });
      }

      return res.json({
        ok: true,
        live: true,
        toolkit,
        connectUrl,
        message: `Authorize ${INTEGRATION_CAPABILITY_META[id]?.label ?? toolkit} in the popup window, then click Sync now.`,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : `Failed to initiate ${toolkit} connection`,
      });
    }
  });

  app.post('/api/integrations/:id/action', async (req: Request, res: Response) => {
    const id = req.params.id;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const operation = body.operation === 'write' ? 'write' : 'read';

    if (operation === 'write' && body.confirmed !== true) {
      return res.status(400).json({
        ok: false,
        confirmationRequired: true,
        error: 'Explicit user confirmation (confirmed: true) is required before Orbit writes to an external app.',
      });
    }

    if (id === 'int-web-search') {
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 1000) {
        return res.status(400).json({
          ok: false,
          error: 'Please enter a search query (1–1000 characters).',
        });
      }
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          ok: false,
          missingSecret: 'GEMINI_API_KEY',
          error: 'GEMINI_API_KEY is required in your server environment configuration (.env / deployment environment variables) for live Web search.',
        });
      }

      try {
        const result = await callGeminiWithFallback(ai, {
          contents: [{ role: 'user', parts: [{ text: query }] }],
          systemInstruction:
            'You are Orbit Web Search. Provide a concise, factual answer grounded in Google Search results. Current year is 2026.',
          attachGoogleSearch: true,
          timeoutMs: 9_000,
        });

        const parsed = extractThoughtAndTextFromResponse(result.response);
        const answer = (
          result.streamedText?.trim() ||
          parsed.content.trim() ||
          result.response.text?.trim() ||
          ''
        ).trim();

        const chunks =
          result.response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const sourcesMap = new Map<string, { title: string; url: string }>();
        for (const chunk of chunks) {
          const w = chunk.web;
          if (w?.uri) {
            sourcesMap.set(w.uri, {
              title: w.title || w.uri,
              url: w.uri,
            });
          }
        }
        for (const citation of result.customCitations ?? []) {
          const match = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/.exec(citation);
          if (match) {
            sourcesMap.set(match[2], { title: match[1], url: match[2] });
          } else if (/^https?:\/\//.test(citation.trim())) {
            const url = citation.trim();
            sourcesMap.set(url, { title: url, url });
          }
        }

        if (sourcesMap.size === 0) {
          const fallbackWeb = await executeWebSearch(query).catch(() => ({
            query,
            results: [],
          }));
          for (const item of fallbackWeb.results.slice(0, 5)) {
            if (item.url) {
              sourcesMap.set(item.url, {
                title: item.title || item.url,
                url: item.url,
              });
            }
          }
        }

        if (!answer) {
          return res.status(502).json({
            ok: false,
            error: 'Live web search returned an empty response. Please refine your query and try again.',
          });
        }

        return res.json({
          ok: true,
          live: true,
          operation: 'read',
          result: {
            answer,
            sources: Array.from(sourcesMap.values()),
          },
        });
      } catch (err) {
        let msg = err instanceof Error ? err.message : 'Live web search failed';
        try {
          const parsed = JSON.parse(msg) as { error?: { message?: string } };
          if (parsed?.error?.message) msg = parsed.error.message;
        } catch {
          // plain string
        }
        return res.status(502).json({
          ok: false,
          error: msg,
        });
      }
    }

    const toolkit = getToolkitForIntegration(id);
    if (!toolkit && id !== 'int-composio') {
      return res.status(404).json({
        ok: false,
        error: 'Unknown integration.',
      });
    }

    const { apiKey, mode } = getConfiguredComposioKey();
    if (mode === 'unconfigured') {
      return res.status(503).json({
        ok: false,
        missingSecret: 'COMPOSIO_API_KEY',
        error: 'Set COMPOSIO_API_KEY in your server environment configuration (.env / deployment environment variables) to read and write in connected apps.',
      });
    }

    const user = await verifySupabaseUser(req.headers.authorization);
    const userId = user?.userId || 'orbit-workspace-user';

    const rawArgs =
      body.arguments && typeof body.arguments === 'object' && !Array.isArray(body.arguments)
        ? (body.arguments as Record<string, unknown>)
        : {};
    const rawText = typeof body.text === 'string' ? body.text.trim().slice(0, 25000) : '';

    try {
      let toolSlug = validateComposioToolSlug(body.toolSlug);

      if (mode === 'consumer-mcp' && id !== 'int-composio') {
        const mcpExec = await executeIntegrationViaConsumerMcp(
          apiKey,
          id,
          operation,
          rawArgs,
          rawText,
          toolSlug
        );
        if (!mcpExec.ok) {
          return res.status(mcpExec.needsAuth ? 422 : 502).json({
            ok: false,
            needsAuth: mcpExec.needsAuth,
            toolkit: mcpExec.toolkit ?? toolkit,
            error: mcpExec.error || `Unable to run ${operation} on ${toolkit}.`,
          });
        }
        return res.json({
          ok: true,
          live: true,
          operation,
          toolkit: mcpExec.toolkit ?? toolkit,
          toolSlug: mcpExec.toolSlug,
          resultUrl: mcpExec.resultUrl ?? extractGoogleDocUrlFromResult(mcpExec.result),
          result: mcpExec.result,
        });
      }

      const tools = await fetchComposioTools(apiKey, mode);
      if (!toolSlug && toolkit) {
        const picked = pickToolForIntegration(tools, id, operation);
        toolSlug = picked?.slug ?? null;
      }
      if (!toolSlug && id === 'int-composio') {
        toolSlug = tools[0]?.slug ?? null;
      }

      if (!toolSlug) {
        return res.status(422).json({
          ok: false,
          toolkit,
          error: `No ${operation} tool found for ${INTEGRATION_CAPABILITY_META[id]?.label ?? id} yet. Ensure the app is authorized in Composio and try Sync now.`,
        });
      }

      const result = await executeComposioTool(
        apiKey,
        mode,
        toolSlug,
        rawArgs,
        rawText || (operation === 'read' ? `List recent items from ${toolkit}` : undefined),
        userId
      );

      return res.json({
        ok: true,
        live: true,
        operation,
        toolkit,
        toolSlug,
        resultUrl: extractGoogleDocUrlFromResult(result),
        result,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : `Failed to ${operation} in ${toolkit ?? 'Composio'}`,
      });
    }
  });

  // =========================================================================
  // Workspace File Extraction (/api/files/extract) & Live Agent (/api/agent/run)
  // =========================================================================

  app.post('/api/files/extract', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : undefined;
    const base64Data = typeof body.base64Data === 'string' ? body.base64Data : '';
    if (!name || !base64Data) {
      return res.status(400).json({
        ok: false,
        error: 'name and base64Data are required.',
      });
    }
    const content = extractDocumentTextFromBase64(name, base64Data, mimeType);
    return res.json({ ok: true, name, content });
  });

  app.post('/api/agent/run', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const wantsStream =
      body.stream === true ||
      String(req.headers.accept || '').includes('application/x-ndjson');

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        live: false,
        fallback: true,
      });
    }

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 40_000) {
      return res.status(400).json({
        ok: false,
        error: 'Prompt must be between 1 and 40000 characters.',
      });
    }

    const mode =
      body.mode === 'research' || body.mode === 'fast' || body.mode === 'swarm'
        ? body.mode
        : 'agent';
    const responseTone =
      body.responseTone === 'Concise' || body.responseTone === 'Detailed'
        ? body.responseTone
        : 'Balanced';
    const useTaskHistory = body.useTaskHistory !== false;
    const recentTasksContext =
      useTaskHistory && typeof body.recentTasksContext === 'string'
        ? body.recentTasksContext.trim().slice(0, 3000)
        : undefined;
    const webSearchEnabled = body.webSearchEnabled !== false;
    const confirmExternalActions = body.confirmExternalActions !== false;
    const canvasRequested =
      body.canvasRequested === true || body.canvasMode === true;
    const engineRoutingPreference =
      body.engineRoutingPreference === 'always_fast' ||
      body.engineRoutingPreference === 'always_reasoning' ||
      body.engineRoutingPreference === 'prefer_local'
        ? body.engineRoutingPreference
        : 'auto';
    const executionMode =
      body.executionMode === 'chat' || body.executionMode === 'agent'
        ? body.executionMode
        : undefined;
    const personalizationInstruction =
      typeof body.personalizationInstruction === 'string'
        ? body.personalizationInstruction.trim().slice(0, 6000)
        : undefined;
    const needsTitleGeneration = body.needsTitleGeneration === true;
    const existingTaskTitles = Array.isArray(body.existingTaskTitles)
      ? body.existingTaskTitles
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .slice(0, 30)
      : [];
    const attachedSources = Array.isArray(body.attachedSources)
      ? body.attachedSources.filter((s): s is string => typeof s === 'string').slice(0, 10)
      : [];
    const connectedApps = Array.isArray(body.connectedApps)
      ? body.connectedApps.filter((s): s is string => typeof s === 'string').slice(0, 10)
      : [];

    const history =
      useTaskHistory && Array.isArray(body.history)
        ? body.history
            .filter(
              (h): h is { role: 'user' | 'assistant' | 'system-steer'; content: string } =>
                Boolean(
                  h &&
                    typeof h === 'object' &&
                    typeof (h as { content?: unknown }).content === 'string' &&
                    ((h as { role?: unknown }).role === 'user' ||
                      (h as { role?: unknown }).role === 'assistant' ||
                      (h as { role?: unknown }).role === 'system-steer')
                )
            )
            .slice(-16)
        : [];

    const rawActiveArtifact =
      body.activeArtifact &&
      typeof body.activeArtifact === 'object' &&
      !Array.isArray(body.activeArtifact)
        ? (body.activeArtifact as {
            id?: unknown;
            title?: unknown;
            kind?: unknown;
            version?: unknown;
            content?: unknown;
            slides?: unknown;
          })
        : null;

    const activeArtifact =
      rawActiveArtifact && typeof rawActiveArtifact.content === 'string'
        ? {
            id: typeof rawActiveArtifact.id === 'string' ? rawActiveArtifact.id : 'active',
            title:
              typeof rawActiveArtifact.title === 'string'
                ? rawActiveArtifact.title
                : 'Workspace Artifact',
            kind:
              rawActiveArtifact.kind === 'slides' ||
              rawActiveArtifact.kind === 'table' ||
              rawActiveArtifact.kind === 'code'
                ? (rawActiveArtifact.kind as 'slides' | 'table' | 'code')
                : ('document' as const),
            version:
              typeof rawActiveArtifact.version === 'number' ? rawActiveArtifact.version : 1,
            content: rawActiveArtifact.content,
            slides: Array.isArray(rawActiveArtifact.slides)
              ? (rawActiveArtifact.slides as Array<{
                  id: string;
                  title: string;
                  kicker: string;
                  bullets: string[];
                  note?: string;
                }>)
              : undefined,
          }
        : undefined;

    const attachedDocuments = Array.isArray(body.attachedDocuments)
      ? body.attachedDocuments
          .filter(
            (d): d is { name: string; mimeType?: string; content?: string; base64Data?: string } =>
              Boolean(d && typeof d === 'object' && typeof (d as { name?: unknown }).name === 'string')
          )
          .slice(0, 10)
      : [];

    if (wantsStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
    }

    const writeEvent = (event: AgentStreamEvent) => {
      if (!wantsStream || res.writableEnded) return;
      res.write(`${JSON.stringify(event)}\n`);
    };

    const { apiKey: composioKey, mode: composioMode } = getConfiguredComposioKey();
    let liveAppContext = '';
    const initialToolCalls: Array<{
      id: string;
      toolName: string;
      target: string;
      status: 'completed' | 'blocked';
      durationMs: string;
      detail: string;
    }> = [];

    // If Composio is active and prompt mentions a supported app, run a safe READ tool for live context
    const lowerPrompt = prompt.toLowerCase();
    let matchedWriteAppId: string | null = null;
    for (const [intId, meta] of Object.entries(INTEGRATION_CAPABILITY_META)) {
      const matchesApp =
        lowerPrompt.includes(meta.label.toLowerCase()) ||
        lowerPrompt.includes(meta.toolkit) ||
        (intId === 'int-google-docs' && /\bgoogle\s*docs?\b/i.test(prompt));
      if (matchesApp) {
        const isWriteIntent =
          /\b(send|post|email|create|schedule|add|write|publish|share|draft|save|compose)\b/i.test(
            prompt
          );
        if (isWriteIntent) {
          matchedWriteAppId = intId;
        }
        const wantsContextRead =
          !isWriteIntent ||
          /\b(existing|find|search|latest|from my|read|check|summarize my|list)\b/i.test(
            prompt
          );
        if (composioMode !== 'unconfigured' && wantsContextRead) {
          try {
            const t0 = Date.now();
            if (composioMode === 'consumer-mcp') {
              const mcpExec = await executeIntegrationViaConsumerMcp(
                composioKey,
                intId,
                'read',
                {},
                prompt
              );
              if (mcpExec.ok && mcpExec.toolSlug) {
                const snippet = JSON.stringify(mcpExec.result).slice(0, 1400);
                liveAppContext += `\nLive ${meta.label} (${mcpExec.toolSlug}) data:\n${snippet}\n`;
                initialToolCalls.push({
                  id: `tc-live-${Date.now()}`,
                  toolName: mcpExec.toolSlug,
                  target: meta.label,
                  status: 'completed',
                  durationMs: `${Date.now() - t0}ms`,
                  detail: `Read live context from ${meta.label}`,
                });
              }
            } else {
              const tools = await fetchComposioTools(composioKey, composioMode);
              const readTool = pickToolForIntegration(tools, intId, 'read');
              if (readTool) {
                const readOutput = await executeComposioTool(
                  composioKey,
                  composioMode,
                  readTool.slug,
                  {},
                  prompt
                );
                const snippet = JSON.stringify(readOutput).slice(0, 1200);
                liveAppContext += `\nLive ${meta.label} (${readTool.slug}) data:\n${snippet}\n`;
                initialToolCalls.push({
                  id: `tc-live-${Date.now()}`,
                  toolName: readTool.slug,
                  target: meta.label,
                  status: 'completed',
                  durationMs: `${Date.now() - t0}ms`,
                  detail: `Read live context from ${meta.label}`,
                });
              }
            }
          } catch {
            // Do not fail agent turn if optional live tool read fails
          }
        }
      }
    }

    try {
      const result = await runLiveAgentExecution({
        ai,
        prompt,
        mode,
        history,
        activeArtifact,
        attachedDocuments,
        attachedSources,
        connectedApps,
        webSearchEnabled,
        matchedWriteAppId,
        liveAppContext,
        initialToolCalls,
        responseTone,
        useTaskHistory,
        recentTasksContext,
        canvasRequested,
        confirmExternalActions,
        engineRoutingPreference,
        executionMode,
        personalizationInstruction,
        onEvent: writeEvent,
      });

      let approval:
        | {
            id: string;
            actionTitle: string;
            integrationName: string;
            integrationId?: string;
            payloadPreview: string;
            status: 'pending' | 'approved' | 'blocked';
            toolSlug?: string;
            toolArguments?: Record<string, unknown>;
            resultUrl?: string;
            resultMessage?: string;
          }
        | undefined;

      if (matchedWriteAppId) {
        const meta = INTEGRATION_CAPABILITY_META[matchedWriteAppId];
        const headingMatch = result.content.match(/^#{1,3}\s+(.+)$/m);
        const cleanedPromptTitle = prompt
          .replace(/^(write|create|draft|compose|save|make)\s+(an?\s+)?/i, '')
          .replace(
            /\s+(in|to|into|on|via)\s+(my\s+)?(connected\s+)?google\s*docs?(\s+account)?\.?$/i,
            ''
          )
          .trim()
          .slice(0, 90);
        const docTitle =
          (headingMatch?.[1] &&
            headingMatch[1].replace(/[*_`]/g, '').trim().slice(0, 110)) ||
          (cleanedPromptTitle
            ? cleanedPromptTitle.charAt(0).toUpperCase() + cleanedPromptTitle.slice(1)
            : `${meta.label} Document`);

        let writeSlug: string | undefined;
        if (matchedWriteAppId === 'int-google-docs') {
          writeSlug = 'GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN';
        } else if (composioMode !== 'unconfigured') {
          const tools = await fetchComposioTools(composioKey, composioMode).catch(() => []);
          writeSlug = pickToolForIntegration(tools, matchedWriteAppId, 'write')?.slug;
        }

        const toolArguments: Record<string, unknown> =
          matchedWriteAppId === 'int-google-docs'
            ? {
                title: docTitle,
                markdown_text: result.content.slice(0, 24000),
              }
            : {
                title: docTitle,
                text: result.content.slice(0, 12000),
              };

        const googleDocsConnected =
          composioMode !== 'unconfigured' &&
          connectedApps.some((app) => app.toLowerCase().includes('google docs'));
        const payloadPreview =
          matchedWriteAppId === 'int-google-docs'
            ? `"${docTitle}" (${result.content.length.toLocaleString()} chars) — ${
                googleDocsConnected
                  ? 'Ready to create in Google Docs via Composio'
                  : 'Preview ready (connect Google Docs in Integrations to publish)'
              }`
            : result.content.slice(0, 220);

        if (confirmExternalActions) {
          approval = {
            id: `appr-live-${Date.now()}`,
            actionTitle: `${meta.writeLabel}`,
            integrationName: meta.label,
            integrationId: matchedWriteAppId,
            payloadPreview,
            status: 'pending',
            toolSlug: writeSlug,
            toolArguments,
          };
        } else if (composioMode !== 'unconfigured') {
          const tExec = Date.now();
          try {
            let resultUrl: string | undefined;
            let executedSlug = writeSlug;
            if (composioMode === 'consumer-mcp') {
              const mcpExec = await executeIntegrationViaConsumerMcp(
                composioKey,
                matchedWriteAppId,
                'write',
                toolArguments,
                result.content.slice(0, 12000),
                writeSlug
              );
              if (mcpExec.ok) {
                executedSlug = mcpExec.toolSlug || writeSlug;
                resultUrl =
                  mcpExec.resultUrl ??
                  extractGoogleDocUrlFromResult(mcpExec.result) ??
                  undefined;
                approval = {
                  id: `appr-auto-${Date.now()}`,
                  actionTitle: `${meta.writeLabel}`,
                  integrationName: meta.label,
                  integrationId: matchedWriteAppId,
                  payloadPreview,
                  status: 'approved',
                  toolSlug: executedSlug,
                  toolArguments,
                  resultUrl,
                  resultMessage: `Auto-dispatched to ${meta.label} (${executedSlug || 'Composio'})`,
                };
              } else {
                approval = {
                  id: `appr-auto-${Date.now()}`,
                  actionTitle: `${meta.writeLabel}`,
                  integrationName: meta.label,
                  integrationId: matchedWriteAppId,
                  payloadPreview,
                  status: 'blocked',
                  toolSlug: writeSlug,
                  toolArguments,
                  resultMessage: `Auto-dispatch blocked: ${mcpExec.error || 'Integration not authorized.'}`,
                };
              }
            } else if (writeSlug) {
              const execOut = await executeComposioTool(
                composioKey,
                composioMode,
                writeSlug,
                toolArguments,
                result.content.slice(0, 12000)
              );
              resultUrl = extractGoogleDocUrlFromResult(execOut) ?? undefined;
              approval = {
                id: `appr-auto-${Date.now()}`,
                actionTitle: `${meta.writeLabel}`,
                integrationName: meta.label,
                integrationId: matchedWriteAppId,
                payloadPreview,
                status: 'approved',
                toolSlug: writeSlug,
                toolArguments,
                resultUrl,
                resultMessage: `Auto-dispatched to ${meta.label} (${writeSlug})`,
              };
            }
            if (approval?.status === 'approved') {
              result.toolCalls.push({
                id: `tc-auto-write-${Date.now()}`,
                toolName: executedSlug || `${meta.toolkit}.write`,
                target: meta.label,
                status: 'completed',
                durationMs: `${Date.now() - tExec}ms`,
                detail: `Auto-dispatched write to ${meta.label} (confirmation disabled)`,
              });
            }
          } catch (execErr) {
            approval = {
              id: `appr-auto-${Date.now()}`,
              actionTitle: `${meta.writeLabel}`,
              integrationName: meta.label,
              integrationId: matchedWriteAppId,
              payloadPreview,
              status: 'blocked',
              toolSlug: writeSlug,
              toolArguments,
              resultMessage: `Auto-dispatch failed: ${
                execErr instanceof Error ? execErr.message : 'Unable to execute integration write.'
              }`,
            };
          }
        }
      }

      let suggestedTitle: string | undefined;
      if (needsTitleGeneration) {
        const titleResult = await generateUniqueChatTitleWithAi(ai, {
          prompt,
          responseContent: result.content,
          existingTaskTitles,
        }).catch(() => undefined);
        if (titleResult?.title) {
          suggestedTitle = titleResult.title;
        }
      }

      const finalPayload = {
        live: true,
        content: result.content,
        citations: result.citations,
        toolCalls: result.toolCalls,
        swarmAgents: result.swarmAgents,
        reasoningSteps: result.reasoningSteps,
        reasoningSummary: result.reasoningSummary,
        thoughtProcess: result.thoughtProcess,
        thinkingSeconds: result.thinkingSeconds,
        usedModel: result.usedModel,
        tokenUsage: result.tokenUsage,
        ...(suggestedTitle ? { suggestedTitle } : {}),
        approval,
      };

      if (wantsStream) {
        writeEvent({ type: 'result', payload: finalPayload });
        return res.end();
      }
      return res.json(finalPayload);
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Gemini execution unavailable';
      if (wantsStream) {
        writeEvent({ type: 'error', error: errorMsg });
        return res.end();
      }
      return res.json({
        live: false,
        fallback: true,
        error: errorMsg,
      });
    }
  });

  app.post('/api/artifact/revise', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        ok: true,
        live: false,
        fallback: true,
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const instruction =
      typeof body.instruction === 'string' ? body.instruction.trim() : '';
    if (!instruction || instruction.length > 4000) {
      return res.status(400).json({
        ok: false,
        error: 'Revision instruction must be between 1 and 4000 characters.',
      });
    }

    const rawArtifact =
      body.artifact && typeof body.artifact === 'object' && !Array.isArray(body.artifact)
        ? (body.artifact as Record<string, unknown>)
        : null;
    if (!rawArtifact || typeof rawArtifact.content !== 'string') {
      return res.status(400).json({
        ok: false,
        error: 'Valid artifact content is required for revision.',
      });
    }

    const title =
      typeof rawArtifact.title === 'string' && rawArtifact.title.trim()
        ? rawArtifact.title.trim()
        : 'Workspace Artifact';
    const kind =
      rawArtifact.kind === 'slides' ||
      rawArtifact.kind === 'table' ||
      rawArtifact.kind === 'code'
        ? rawArtifact.kind
        : 'document';
    const slides = Array.isArray(rawArtifact.slides)
      ? (rawArtifact.slides as Array<{
          title?: unknown;
          kicker?: unknown;
          bullets?: unknown;
          note?: unknown;
        }>)
      : undefined;

    const serializedCurrent =
      kind === 'slides' && slides && slides.length > 0
        ? slides
            .map((s, idx) => {
              const sTitle = typeof s.title === 'string' ? s.title : `Slide ${idx + 1}`;
              const bullets = Array.isArray(s.bullets)
                ? s.bullets.filter((b): b is string => typeof b === 'string')
                : [];
              const note = typeof s.note === 'string' && s.note.trim() ? `\nSpeaker note: ${s.note.trim()}` : '';
              return `### Slide ${idx + 1}: ${sTitle}\n${bullets.map((b) => `- ${b}`).join('\n')}${note}`;
            })
            .join('\n\n')
        : rawArtifact.content.slice(0, 24_000);

    const kindDirective =
      kind === 'slides'
        ? 'Preserve the slide deck structure using "### Slide N: Title" headings, concise "- bullet" lines, and optional "Speaker note: ..." lines. Apply the requested edits directly to every relevant slide and return the COMPLETE revised deck.'
        : kind === 'table'
        ? 'Preserve clean GitHub-flavored Markdown pipe tables ("| Column | ... |"), separator rows, and any concise explanatory notes. Return the COMPLETE revised table artifact.'
        : kind === 'code'
        ? 'Preserve clean syntax and fenced code blocks if applicable. Return the COMPLETE revised code artifact.'
        : 'Preserve clean Markdown headings, bullets, tables, links, and formatting. Return the COMPLETE revised document.';

    const systemInstruction = [
      'You are Orbit, revising an existing Canvas artifact in place.',
      'Apply the user revision instruction directly to the artifact content.',
      'Return ONLY the complete revised Markdown artifact itself — do NOT include conversational preamble, do NOT say "Here is the revised version", and do NOT append a "### Revision" changelog section.',
      kindDirective,
    ].join('\n\n');

    const userPrompt = [
      `Artifact Title: ${title} (kind: ${kind})`,
      '',
      'Current Artifact Content:',
      serializedCurrent,
      '',
      `Revision Instruction: ${instruction}`,
    ].join('\n');

    try {
      const { response, usedModel } = await callGeminiWithFallback(ai, {
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        systemInstruction,
        attachGoogleSearch: false,
        includeThoughts: false,
        timeoutMs: 28_000,
      });

      const parsed = extractThoughtAndTextFromResponse(response);
      if (!parsed.content) {
        return res.status(502).json({
          ok: false,
          error: 'Gemini returned an empty revision.',
        });
      }

      return res.json({
        ok: true,
        live: true,
        content: parsed.content,
        usedModel,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error:
          err instanceof Error ? err.message : 'Failed to revise artifact with Gemini.',
      });
    }
  });

  // =========================================================================
  // Design View (Manus-style Canvas Image Generation, Spatial Edit & Vectorize)
  // =========================================================================

  app.post('/api/image/generate', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        ok: false,
        error: 'Gemini is not configured on the server (missing GEMINI_API_KEY).',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return res.status(400).json({ ok: false, error: 'Prompt is required.' });
    }

    try {
      const result = await generateDesignVector(ai, {
        prompt,
        aspectRatio:
          typeof body.aspectRatio === 'string'
            ? (body.aspectRatio as '1:1' | '16:9' | '4:3' | '3:4' | '9:16' | '21:9')
            : '1:1',
        stylePreset: typeof body.stylePreset === 'string' ? body.stylePreset : undefined,
        referenceImageDataUrl:
          typeof body.referenceImageDataUrl === 'string'
            ? body.referenceImageDataUrl
            : undefined,
      });
      return res.json(result);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error:
          err instanceof Error ? err.message : 'Design View generation failed.',
      });
    }
  });

  app.post('/api/image/edit', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        ok: false,
        error: 'Gemini is not configured on the server (missing GEMINI_API_KEY).',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return res.status(400).json({ ok: false, error: 'Edit instruction is required.' });
    }

    try {
      const result = await editDesignWithContext(ai, {
        prompt,
        aspectRatio:
          typeof body.aspectRatio === 'string'
            ? (body.aspectRatio as '1:1' | '16:9' | '4:3' | '3:4' | '9:16' | '21:9')
            : '1:1',
        primaryImageDataUrl:
          typeof body.primaryImageDataUrl === 'string' ? body.primaryImageDataUrl : undefined,
        currentSvgContent:
          typeof body.currentSvgContent === 'string' ? body.currentSvgContent : undefined,
        secondaryImageDataUrl:
          typeof body.secondaryImageDataUrl === 'string'
            ? body.secondaryImageDataUrl
            : undefined,
        maskDataUrl: typeof body.maskDataUrl === 'string' ? body.maskDataUrl : undefined,
        marks: Array.isArray(body.marks) ? body.marks : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
      });
      return res.json(result);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Design View edit failed.',
      });
    }
  });

  app.post('/api/image/vectorize', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        ok: false,
        error: 'Gemini is not configured on the server (missing GEMINI_API_KEY).',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const imageDataUrl =
      typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    if (!imageDataUrl) {
      return res.status(400).json({ ok: false, error: 'imageDataUrl is required.' });
    }

    try {
      const result = await vectorizeDesignImage(ai, {
        imageDataUrl,
        aspectRatio:
          typeof body.aspectRatio === 'string'
            ? (body.aspectRatio as '1:1' | '16:9' | '4:3' | '3:4' | '9:16' | '21:9')
            : '1:1',
        title: typeof body.title === 'string' ? body.title : undefined,
      });
      return res.json(result);
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Design View vectorize failed.',
      });
    }
  });

  // =========================================================================
  // Isolated Sandbox Code Runner, Server Automations & Feedback Routes
  // =========================================================================

  app.post('/api/sandbox/run', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const code = typeof body.code === 'string' ? body.code : '';
    const language = typeof body.language === 'string' ? body.language : 'javascript';
    if (!code.trim()) {
      return res.status(400).json({
        ok: false,
        error: 'Code must be a non-empty string.',
      });
    }
    const result = await runCodeInSandbox({ code, language });
    return res.json(result);
  });

  const backgroundScheduler = new BackgroundScheduler({
    initialSchedules: INITIAL_SCHEDULES,
    initialAutomations: INITIAL_AUTOMATIONS,
    initialFiles: INITIAL_LIBRARY_FILES.map((f) => ({
      name: f.name,
      summary: f.summary,
      content: f.content,
    })),
    getGeminiClient,
  });
  backgroundScheduler.startLoop(5_000);

  app.get('/api/schedules/state', async (req: Request, res: Response) => {
    const snap = backgroundScheduler.getSnapshot(new Date());
    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    let runHistory = snap.runHistory;
    if (owner) {
      const cloudRuns = await loadRunHistoryForUser(owner.ownerId);
      if (cloudRuns.length > 0) {
        const byId = new Map(cloudRuns.map((entry) => [entry.id, entry]));
        for (const entry of snap.runHistory) {
          if (!byId.has(entry.id)) {
            byId.set(entry.id, entry);
          }
        }
        runHistory = Array.from(byId.values())
          .sort((a, b) => String(b.executedAt).localeCompare(String(a.executedAt)))
          .slice(0, 50);
      }
    }
    return res.json({
      ok: true,
      ...snap,
      runHistory,
    });
  });

  app.post('/api/schedules/sync', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const schedules = Array.isArray(body.schedules)
      ? (body.schedules as ScheduleItem[])
      : undefined;
    const automations = Array.isArray(body.automations)
      ? (body.automations as AutomationRule[])
      : undefined;
    const workspaceFiles = Array.isArray(body.workspaceFiles)
      ? (body.workspaceFiles as Array<{ name: string; summary?: string; content?: string }>)
      : undefined;

    const snap = backgroundScheduler.syncState({
      schedules,
      automations,
      workspaceFiles,
    });

    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (owner) {
      await syncSchedulerRecordsForUser(owner.ownerId, {
        schedules: snap.schedules,
        automations: snap.automations,
      });
    }

    return res.json({
      ok: true,
      ...snap,
    });
  });

  app.post('/api/schedules/reset', async (req: Request, res: Response) => {
    const snap = backgroundScheduler.resetState(new Date());
    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (owner) {
      await clearRunHistoryForUser(owner.ownerId);
    }
    return res.json({
      ok: true,
      ...snap,
      runHistory: [],
    });
  });

  app.post('/api/schedules/run', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 120) : undefined;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
    const cadence = typeof body.cadence === 'string' ? body.cadence.trim().slice(0, 120) : '';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const sources = Array.isArray(body.sources)
      ? body.sources.filter((s): s is string => typeof s === 'string').slice(0, 6)
      : [];

    if (!title) {
      return res.status(400).json({ ok: false, error: 'Schedule title is required.' });
    }

    const result = await backgroundScheduler.runScheduleNow(
      { id, title, cadence, prompt, sources },
      'manual',
      new Date()
    );

    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (owner) {
      const snap = backgroundScheduler.getSnapshot(new Date());
      await syncSchedulerRecordsForUser(owner.ownerId, {
        schedules: snap.schedules,
        runHistory: snap.runHistory.slice(0, 5),
      });
    }

    return res.json(result);
  });

  app.post('/api/automations/event', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const rawEventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
    const validEvents = new Set<AutomationEventType>([
      'file_added',
      'task_shared',
      'meeting_ended',
      'task_completed',
    ]);
    if (!validEvents.has(rawEventType as AutomationEventType)) {
      return res.status(400).json({
        ok: false,
        error: 'eventType must be one of file_added, task_shared, meeting_ended, task_completed.',
      });
    }

    const rules = Array.isArray(body.rules)
      ? (body.rules as AutomationRule[])
      : undefined;
    const contextObj =
      body.context && typeof body.context === 'object' && !Array.isArray(body.context)
        ? (body.context as Record<string, unknown>)
        : {};

    const execution = await backgroundScheduler.executeEventAutomations({
      eventType: rawEventType as AutomationEventType,
      rules,
      context: {
        fileName: typeof contextObj.fileName === 'string' ? contextObj.fileName : undefined,
        fileContent: typeof contextObj.fileContent === 'string' ? contextObj.fileContent : undefined,
        taskTitle: typeof contextObj.taskTitle === 'string' ? contextObj.taskTitle : undefined,
        taskSummary: typeof contextObj.taskSummary === 'string' ? contextObj.taskSummary : undefined,
        meetingTitle: typeof contextObj.meetingTitle === 'string' ? contextObj.meetingTitle : undefined,
        meetingNotes: typeof contextObj.meetingNotes === 'string' ? contextObj.meetingNotes : undefined,
        sharedTarget: typeof contextObj.sharedTarget === 'string' ? contextObj.sharedTarget : undefined,
      },
    });

    const snapshot = backgroundScheduler.getSnapshot(new Date());
    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (owner) {
      await syncSchedulerRecordsForUser(owner.ownerId, {
        automations: snapshot.automations,
        runHistory: snapshot.runHistory.slice(0, 10),
      });
    }

    return res.json({
      ok: true,
      ...execution,
      snapshot,
    });
  });

  app.post('/api/webhooks/meeting-ended', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const meetingTitle =
      typeof body.meetingTitle === 'string'
        ? body.meetingTitle.trim().slice(0, 200)
        : typeof body.title === 'string'
        ? body.title.trim().slice(0, 200)
        : 'Workspace meeting';
    const meetingNotes =
      typeof body.meetingNotes === 'string'
        ? body.meetingNotes.trim().slice(0, 6000)
        : typeof body.transcript === 'string'
        ? body.transcript.trim().slice(0, 6000)
        : '';

    const execution = await backgroundScheduler.executeEventAutomations({
      eventType: 'meeting_ended',
      context: {
        meetingTitle,
        meetingNotes,
      },
    });
    const snapshot = backgroundScheduler.getSnapshot(new Date());
    const user = await verifySupabaseUser(req.headers.authorization);
    if (user) {
      await syncSchedulerRecordsForUser(user.userId, {
        automations: snapshot.automations,
        runHistory: snapshot.runHistory.slice(0, 10),
      });
    }
    return res.json({
      ok: true,
      ...execution,
      snapshot,
    });
  });

  app.post('/api/automations/trigger', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const ruleId = typeof body.ruleId === 'string' ? body.ruleId.trim().slice(0, 120) : undefined;
    const trigger = typeof body.trigger === 'string' ? body.trigger.trim().slice(0, 200) : '';
    const action = typeof body.action === 'string' ? body.action.trim().slice(0, 300) : '';
    const fileName =
      typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 180) : '';
    const fileContent =
      typeof body.fileContent === 'string' ? body.fileContent.trim().slice(0, 8000) : '';
    const taskTitle =
      typeof body.taskTitle === 'string' ? body.taskTitle.trim().slice(0, 200) : '';
    const meetingTitle =
      typeof body.meetingTitle === 'string' ? body.meetingTitle.trim().slice(0, 200) : '';

    if (!trigger || !action) {
      return res.status(400).json({
        ok: false,
        error: 'trigger and action are required.',
      });
    }

    const result = await backgroundScheduler.executeAutomationRule({
      ruleId,
      trigger,
      action,
      eventType: 'manual',
      context: {
        fileName: fileName || undefined,
        fileContent: fileContent || undefined,
        taskTitle: taskTitle || undefined,
        meetingTitle: meetingTitle || undefined,
      },
    });

    const user = await verifySupabaseUser(req.headers.authorization);
    if (user) {
      const snap = backgroundScheduler.getSnapshot(new Date());
      await appendRunHistoryForUser(user.userId, snap.runHistory.slice(0, 5));
    }

    return res.json(result);
  });

  app.get('/api/feedback', async (req: Request, res: Response) => {
    const status = getSupabaseConfigStatus();
    if (!status.configured) {
      return res.json({ ok: true, items: [], persistedToSupabase: false });
    }
    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    if (!owner) {
      return res.status(401).json({
        ok: false,
        authRequired: true,
        error: 'Provide a valid Supabase Auth token or X-Orbit-Workspace-Id to view feedback.',
      });
    }
    const items = await loadFeedbackForUser(owner.ownerId);
    return res.json({ ok: true, items, persistedToSupabase: true });
  });

  app.post('/api/feedback', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim().slice(0, 60)
        : 'general';
    if (!message || message.length > 4000) {
      return res.status(400).json({
        ok: false,
        error: 'Feedback message must be between 1 and 4000 characters.',
      });
    }

    const id = `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const receivedAt = new Date().toISOString();
    const user = await verifySupabaseUser(req.headers.authorization);
    const owner = resolveWorkspaceOwnerId(user, req.headers['x-orbit-workspace-id']);
    const { persisted } = await saveFeedbackToSupabase({
      id,
      userId: owner?.ownerId ?? null,
      userEmail: owner?.email ?? null,
      category,
      message,
      createdAt: receivedAt,
    });

    return res.json({
      ok: true,
      id,
      receivedAt,
      persistedToSupabase: persisted,
    });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    let viteInstance: { middlewares: express.RequestHandler } | null = null;
    let viteInitError: unknown = null;

    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteInstance = vite;
      })
      .catch((err) => {
        viteInitError = err;
        console.error('Failed to initialize Vite dev middleware:', err);
      });

    app.use(async (req: Request, res: Response, next) => {
      if (!viteInstance && !viteInitError) {
        await viteReadyPromise;
      }
      if (viteInitError) {
        return next(viteInitError);
      }
      if (viteInstance) {
        return viteInstance.middlewares(req, res, next);
      }
      return next();
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.on('close', () => {
    backgroundScheduler.stopLoop();
  });

  httpServer.on('error', (err) => {
    console.error(`Orbit server error on http://${HOST}:${PORT}:`, err);
    backgroundScheduler.stopLoop();
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Orbit server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Orbit server:', err);
  process.exit(1);
});
