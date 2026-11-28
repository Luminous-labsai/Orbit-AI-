export type ComposioKeyMode = 'consumer-mcp' | 'project-rest' | 'unconfigured';

export interface ComposioToolSummary {
  slug: string;
  name: string;
  description: string;
  toolkit: string;
}

export interface ComposioStatusResponse {
  configured: boolean;
  mode: ComposioKeyMode;
  endpoint: 'mcp' | 'v3' | null;
  connected?: boolean;
  toolCount?: number;
  toolkits?: string[];
  error?: string;
}

export const COMPOSIO_API_ORIGIN = 'https://backend.composio.dev';
export const COMPOSIO_MCP_URL = 'https://connect.composio.dev/mcp';
export const COMPOSIO_REST_V3_URL = `${COMPOSIO_API_ORIGIN}/api/v3`;

const TOOL_SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,99}$/;

export function detectComposioKeyMode(apiKey?: string | null): ComposioKeyMode {
  const trimmed = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmed) {
    return 'unconfigured';
  }
  if (trimmed.startsWith('ck_')) {
    return 'consumer-mcp';
  }
  return 'project-rest';
}

export function validateComposioToolSlug(slug: unknown): string | null {
  if (typeof slug !== 'string') return null;
  const trimmed = slug.trim();
  if (!TOOL_SLUG_REGEX.test(trimmed)) return null;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
    return null;
  }
  return trimmed;
}

export function inferToolkitFromSlug(slug: string): string {
  const cleaned = slug.trim();
  if (!cleaned) return 'Workspace';
  const rawPrefix = cleaned.includes('_')
    ? cleaned.split('_')[0]
    : cleaned.includes('.')
    ? cleaned.split('.')[0]
    : cleaned;
  const lower = rawPrefix.toLowerCase();
  if (lower === 'googledrive' || lower === 'gdrive') return 'Google Drive';
  if (lower === 'googledocs' || lower === 'gdocs') return 'Google Docs';
  if (lower === 'googlecalendar' || lower === 'gcalendar') return 'Calendar';
  if (lower === 'gmail') return 'Gmail';
  if (lower === 'slack') return 'Slack';
  if (lower === 'notion') return 'Notion';
  if (lower === 'github') return 'GitHub';
  if (lower === 'linear') return 'Linear';
  if (lower === 'composio') return 'Composio';
  return rawPrefix.charAt(0).toUpperCase() + rawPrefix.slice(1).toLowerCase();
}

export function parseSseOrJsonRpcPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const dataPayloads: string[] = [];
  for (const line of lines) {
    if (line.startsWith('data:')) {
      const part = line.slice(5).trim();
      if (part && part !== '[DONE]') {
        dataPayloads.push(part);
      }
    }
  }

  for (let i = dataPayloads.length - 1; i >= 0; i -= 1) {
    try {
      return JSON.parse(dataPayloads[i]);
    } catch {
      // keep searching earlier SSE data frames
    }
  }
  return null;
}

export function normalizeComposioMcpTools(payload: unknown): ComposioToolSummary[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as {
    result?: { tools?: unknown[] };
    tools?: unknown[];
  };
  const rawTools = Array.isArray(root.result?.tools)
    ? root.result.tools
    : Array.isArray(root.tools)
    ? root.tools
    : [];

  const result: ComposioToolSummary[] = [];
  for (const item of rawTools) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const slug = typeof record.name === 'string' ? record.name.trim() : '';
    if (!slug) continue;
    const title =
      typeof record.title === 'string' && record.title.trim()
        ? record.title.trim()
        : slug;
    const description =
      typeof record.description === 'string' && record.description.trim()
        ? record.description.trim()
        : 'Composio managed tool action';
    result.push({
      slug,
      name: title,
      description,
      toolkit: inferToolkitFromSlug(slug),
    });
  }
  return result;
}

export function normalizeComposioRestTools(payload: unknown): ComposioToolSummary[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as { items?: unknown[]; data?: unknown[] };
  const rawItems = Array.isArray(root.items)
    ? root.items
    : Array.isArray(root.data)
    ? root.data
    : [];

  const result: ComposioToolSummary[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const slug = typeof record.slug === 'string' ? record.slug.trim() : '';
    if (!slug) continue;
    const name =
      typeof record.name === 'string' && record.name.trim()
        ? record.name.trim()
        : slug;
    const description =
      typeof record.description === 'string' && record.description.trim()
        ? record.description.trim()
        : 'Composio v3 tool action';
    const toolkitObj = record.toolkit as Record<string, unknown> | undefined;
    const toolkit =
      typeof toolkitObj?.name === 'string' && toolkitObj.name.trim()
        ? toolkitObj.name.trim()
        : inferToolkitFromSlug(slug);
    result.push({
      slug,
      name,
      description,
      toolkit,
    });
  }
  return result;
}

export function extractToolkitsFromTools(tools: ComposioToolSummary[]): string[] {
  const seen = new Set<string>();
  for (const tool of tools) {
    if (tool.toolkit) {
      seen.add(tool.toolkit);
    }
  }
  return Array.from(seen);
}

export const ORBIT_INTEGRATION_TOOLKIT_MAP: Record<string, string> = {
  'int-google-drive': 'googledrive',
  'int-google-docs': 'googledocs',
  'int-gmail': 'gmail',
  'int-calendar': 'googlecalendar',
  'int-slack': 'slack',
  'int-notion': 'notion',
};

export interface IntegrationCapabilityMeta {
  toolkit: string;
  label: string;
  readLabel: string;
  writeLabel: string;
  writePlaceholder: string;
  defaultReadKeywords: string[];
  defaultWriteKeywords: string[];
}

export const INTEGRATION_CAPABILITY_META: Record<string, IntegrationCapabilityMeta> = {
  'int-google-drive': {
    toolkit: 'googledrive',
    label: 'Google Drive',
    readLabel: 'List recent Drive files',
    writeLabel: 'Create Drive document / note',
    writePlaceholder: 'Title or text to save into Google Drive...',
    defaultReadKeywords: ['list', 'find', 'search', 'get', 'fetch'],
    defaultWriteKeywords: ['create', 'upload', 'update', 'write'],
  },
  'int-google-docs': {
    toolkit: 'googledocs',
    label: 'Google Docs',
    readLabel: 'Search or read Google Docs',
    writeLabel: 'Create Google Doc',
    writePlaceholder: 'Title and essay or notes to write into Google Docs...',
    defaultReadKeywords: ['search_documents', 'get_document', 'search', 'get', 'list'],
    defaultWriteKeywords: [
      'create_document_markdown',
      'create_document',
      'update_document_markdown',
      'create',
    ],
  },
  'int-gmail': {
    toolkit: 'gmail',
    label: 'Gmail',
    readLabel: 'Fetch recent emails',
    writeLabel: 'Send email via Gmail',
    writePlaceholder: 'Recipient & message summary (e.g., team@company.com: Q2 summary)...',
    defaultReadKeywords: ['fetch', 'list', 'search', 'get'],
    defaultWriteKeywords: ['send', 'create_email_draft', 'draft', 'reply'],
  },
  'int-calendar': {
    toolkit: 'googlecalendar',
    label: 'Calendar',
    readLabel: 'List upcoming events',
    writeLabel: 'Create calendar event',
    writePlaceholder: 'Event title & time (e.g., Q2 Sync tomorrow at 10am)...',
    defaultReadKeywords: ['list', 'find', 'get', 'events'],
    defaultWriteKeywords: ['create', 'quick_add', 'patch', 'update'],
  },
  'int-slack': {
    toolkit: 'slack',
    label: 'Slack',
    readLabel: 'List channels / messages',
    writeLabel: 'Post message to Slack',
    writePlaceholder: 'Message to post (e.g., #general: Weekly Orbit digest ready)...',
    defaultReadKeywords: ['list', 'fetch', 'conversations', 'history', 'channels'],
    defaultWriteKeywords: ['send', 'post', 'chat_post', 'create'],
  },
  'int-notion': {
    toolkit: 'notion',
    label: 'Notion',
    readLabel: 'Search Notion pages',
    writeLabel: 'Create / append Notion page',
    writePlaceholder: 'Page title or note to write in Notion...',
    defaultReadKeywords: ['search', 'fetch', 'get', 'list', 'query'],
    defaultWriteKeywords: ['create', 'append', 'insert', 'update'],
  },
};

export function getToolkitForIntegration(integrationId: string): string | null {
  return ORBIT_INTEGRATION_TOOLKIT_MAP[integrationId] ?? null;
}

export function pickToolForIntegration(
  tools: ComposioToolSummary[],
  integrationId: string,
  operation: 'read' | 'write'
): ComposioToolSummary | null {
  const meta = INTEGRATION_CAPABILITY_META[integrationId];
  if (!meta) return null;
  const toolkitLower = meta.toolkit.toLowerCase();
  const labelLower = meta.label.toLowerCase();

  const matchingToolkit = tools.filter((tool) => {
    const tLower = tool.toolkit.toLowerCase();
    const sLower = tool.slug.toLowerCase();
    return (
      tLower === toolkitLower ||
      tLower === labelLower ||
      sLower.startsWith(`${toolkitLower}_`) ||
      (toolkitLower === 'googlecalendar' &&
        (tLower === 'calendar' || sLower.startsWith('gcalendar_'))) ||
      (toolkitLower === 'googledrive' && sLower.startsWith('gdrive_')) ||
      (toolkitLower === 'googledocs' &&
        (tLower === 'google docs' || sLower.startsWith('gdocs_')))
    );
  });

  if (matchingToolkit.length === 0) return null;

  const keywords =
    operation === 'read' ? meta.defaultReadKeywords : meta.defaultWriteKeywords;
  for (const kw of keywords) {
    const found = matchingToolkit.find((t) =>
      `${t.slug} ${t.name}`.toLowerCase().includes(kw)
    );
    if (found) return found;
  }

  return matchingToolkit[0] ?? null;
}

export function extractSafeHttpUrlFromUnknown(payload: unknown): string | null {
  const queue: unknown[] = [payload];
  const visited = new Set<unknown>();
  const preferredKeys = ['redirectUrl', 'redirect_url', 'connectUrl', 'authUrl', 'url', 'link'];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== 'object' || visited.has(current)) {
      if (typeof current === 'string') {
        const trimmed = current.trim();
        const urlMatch = trimmed.match(/https:\/\/[^\s"'<>]+/i);
        if (urlMatch) {
          try {
            const parsed = new URL(urlMatch[0]);
            if (parsed.protocol === 'https:') return parsed.toString();
          } catch {
            // ignore invalid URL candidate
          }
        }
      }
      continue;
    }
    visited.add(current);

    if (Array.isArray(current)) {
      for (const item of current) queue.push(item);
      continue;
    }

    const record = current as Record<string, unknown>;
    for (const key of preferredKeys) {
      const val = record[key];
      if (typeof val === 'string') {
        try {
          const parsed = new URL(val.trim());
          if (parsed.protocol === 'https:') {
            return parsed.toString();
          }
        } catch {
          // keep inspecting
        }
      }
    }

    for (const val of Object.values(record)) {
      if (val && (typeof val === 'object' || typeof val === 'string')) {
        queue.push(val);
      }
    }
  }

  return null;
}

export interface ComposioConnectedAccountSummary {
  id: string;
  toolkit: string;
  status: string;
}

export function normalizeComposioConnectedAccounts(
  payload: unknown
): ComposioConnectedAccountSummary[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as { items?: unknown[]; data?: unknown[] };
  const rows = Array.isArray(root.items)
    ? root.items
    : Array.isArray(root.data)
    ? root.data
    : [];

  const result: ComposioConnectedAccountSummary[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    if (!id) continue;
    const toolkitObj = rec.toolkit as Record<string, unknown> | undefined;
    const toolkit =
      typeof toolkitObj?.slug === 'string'
        ? toolkitObj.slug.toLowerCase()
        : typeof toolkitObj?.name === 'string'
        ? toolkitObj.name.toLowerCase()
        : typeof rec.appName === 'string'
        ? rec.appName.toLowerCase()
        : '';
    const status =
      typeof rec.status === 'string' ? rec.status.toUpperCase() : 'UNKNOWN';
    if (toolkit) {
      result.push({ id, toolkit, status });
    }
  }
  return result;
}

export function extractConnectedToolkitsFromMcpTools(
  tools: ComposioToolSummary[]
): string[] {
  const seen = new Set<string>();
  const regex = /User has manually connected the apps:\s*([^\n.]+)/i;
  for (const tool of tools) {
    if (!tool.description) continue;
    const match = tool.description.match(regex);
    if (!match) continue;
    for (const part of match[1].split(',')) {
      const slug = part.trim().toLowerCase();
      if (slug && /^[a-z0-9_-]+$/.test(slug)) {
        seen.add(slug);
      }
    }
  }
  return Array.from(seen);
}

export function parseMcpToolTextJson(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null;
  const rec = payload as Record<string, unknown>;
  if (Array.isArray(rec.content)) {
    for (const entry of rec.content) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as { text?: unknown }).text === 'string'
      ) {
        const txt = (entry as { text: string }).text.trim();
        if (txt.startsWith('{') || txt.startsWith('[')) {
          try {
            const parsed = JSON.parse(txt);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              return parsed as Record<string, unknown>;
            }
          } catch {
            // keep looking
          }
        }
      }
    }
  }
  return rec;
}

export function buildComposioArgsFromSchema(
  inputSchema: Record<string, unknown> | undefined,
  explicitArgs: Record<string, unknown>,
  rawText: string | undefined,
  operation: 'read' | 'write'
): Record<string, unknown> {
  const args: Record<string, unknown> = { ...explicitArgs };
  const props =
    inputSchema &&
    typeof inputSchema.properties === 'object' &&
    inputSchema.properties !== null
      ? (inputSchema.properties as Record<string, unknown>)
      : {};
  const text = typeof rawText === 'string' ? rawText.trim() : '';

  if (operation === 'read') {
    if ('max_results' in props && args.max_results === undefined) args.max_results = 5;
    if ('maxResults' in props && args.maxResults === undefined) args.maxResults = 5;
    if ('limit' in props && args.limit === undefined) args.limit = 5;
    if ('page_size' in props && args.page_size === undefined) args.page_size = 5;
    if ('pageSize' in props && args.pageSize === undefined) args.pageSize = 5;
    const nowIso = new Date().toISOString();
    const nextWeekIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    if ('time_min' in props && args.time_min === undefined) args.time_min = nowIso;
    if ('time_max' in props && args.time_max === undefined) args.time_max = nextWeekIso;
    if ('timeMin' in props && args.timeMin === undefined) args.timeMin = nowIso;
    if ('timeMax' in props && args.timeMax === undefined) args.timeMax = nextWeekIso;
    if (text) {
      if ('query' in props && args.query === undefined) args.query = text;
      else if ('q' in props && args.q === undefined) args.q = text;
      else if ('search_query' in props && args.search_query === undefined) {
        args.search_query = text;
      }
    }
    return args;
  }

  // Write operation: map explicit text/email clues cleanly to schema properties
  const explicitBody =
    (typeof explicitArgs.markdown_text === 'string' && explicitArgs.markdown_text.trim()) ||
    (typeof explicitArgs.markdown === 'string' && explicitArgs.markdown.trim()) ||
    (typeof explicitArgs.content === 'string' && explicitArgs.content.trim()) ||
    (typeof explicitArgs.text === 'string' && explicitArgs.text.trim()) ||
    text;
  const explicitTitle =
    (typeof explicitArgs.title === 'string' && explicitArgs.title.trim()) ||
    (typeof explicitArgs.subject === 'string' && explicitArgs.subject.trim()) ||
    (typeof explicitArgs.name === 'string' && explicitArgs.name.trim()) ||
    (explicitBody ? explicitBody.split('\n')[0].replace(/^#+\s*/, '').slice(0, 120) : '');

  if (explicitBody) {
    const emailMatch = explicitBody.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch) {
      if ('recipient_email' in props && args.recipient_email === undefined) {
        args.recipient_email = emailMatch[0];
      } else if ('to' in props && args.to === undefined) {
        args.to = emailMatch[0];
      }
    }

    const channelMatch = explicitBody.match(/#([a-zA-Z0-9_-]+)/);
    if (channelMatch && 'channel' in props && args.channel === undefined) {
      args.channel = channelMatch[1];
    }

    for (const key of [
      'markdown_text',
      'markdown',
      'text',
      'message',
      'body',
      'content',
      'summary',
      'description',
    ]) {
      if (key in props && args[key] === undefined) {
        args[key] = explicitBody;
        break;
      }
    }
    if (explicitTitle) {
      for (const key of ['title', 'subject', 'name']) {
        if (key in props && args[key] === undefined) {
          args[key] = explicitTitle.slice(0, 120);
          break;
        }
      }
    }
  }

  const propKeys = Object.keys(props);
  if (propKeys.length > 0) {
    const filtered: Record<string, unknown> = {};
    for (const k of propKeys) {
      if (args[k] !== undefined) {
        filtered[k] = args[k];
      }
    }
    return filtered;
  }

  return args;
}

export function extractGoogleDocUrlFromResult(payload: unknown): string | null {
  const safeUrl = extractSafeHttpUrlFromUnknown(payload);
  if (safeUrl && safeUrl.includes('docs.google.com/document')) {
    return safeUrl;
  }

  const queue: unknown[] = [payload];
  const visited = new Set<unknown>();
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
    visited.add(cur);
    if (Array.isArray(cur)) {
      for (const item of cur) queue.push(item);
      continue;
    }
    const rec = cur as Record<string, unknown>;
    const docId =
      typeof rec.documentId === 'string'
        ? rec.documentId.trim()
        : typeof rec.document_id === 'string'
        ? rec.document_id.trim()
        : '';
    if (docId && /^[a-zA-Z0-9_-]{12,}$/.test(docId)) {
      return `https://docs.google.com/document/d/${docId}/edit`;
    }
    for (const val of Object.values(rec)) {
      if (val && typeof val === 'object') queue.push(val);
    }
  }

  return safeUrl;
}

export function extractMcpExecutionOutcome(payload: unknown): {
  ok: boolean;
  error?: string;
} {
  if (!payload || typeof payload !== 'object') {
    return { ok: true };
  }
  const rec = payload as Record<string, unknown>;
  if (rec.successful === false) {
    const err =
      typeof rec.error === 'string' && rec.error.trim()
        ? rec.error.trim()
        : 'Composio tool execution failed.';
    return { ok: false, error: err };
  }

  const data =
    rec.data && typeof rec.data === 'object' ? (rec.data as Record<string, unknown>) : rec;
  const results = Array.isArray(data.results) ? data.results : [];
  if (results.length > 0) {
    const first = results[0] as Record<string, unknown>;
    const resp =
      first?.response && typeof first.response === 'object'
        ? (first.response as Record<string, unknown>)
        : first;
    if (resp && resp.successful === false) {
      const err =
        typeof resp.error === 'string' && resp.error.trim()
          ? resp.error.trim()
          : 'Tool execution inside Composio returned an error.';
      return { ok: false, error: err };
    }
  }

  return { ok: true };
}


