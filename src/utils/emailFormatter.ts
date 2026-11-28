export interface FormattedEmailItem {
  id: string;
  subject: string;
  from: string;
  to?: string;
  date: string;
  snippet: string;
  body?: string;
  unread?: boolean;
}

export interface ParsedReadTestOutcome {
  isEmailList: boolean;
  hasEmailContainer: boolean;
  itemCount: number;
  emails: FormattedEmailItem[];
  summaryMessage?: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function cleanPreviewText(input: string): string {
  return decodeHtmlEntities(input).replace(/\s+/g, ' ').trim();
}

function formatEmailDate(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    }
  }
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Pure numeric epoch string (Gmail internalDate)
  if (/^\d{10,13}$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length >= 13 ? num : num * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    }
  }

  // Keep already concise human-readable labels like "Today, 9:30 AM" or "Nov 28, 2026"
  if (/^(Today|Yesterday|Recent|[A-Z][a-z]{2}\s+\d{1,2})/.test(trimmed)) {
    return trimmed;
  }

  // ISO / RFC2822 timestamp -> concise readable string
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed) || /GMT|[+-]\d{4}$/.test(trimmed)) {
    const d = new Date(trimmed);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    }
  }

  return trimmed;
}

function tryParseJsonString(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return value;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function extractHeaderValue(headers: unknown, name: string): string {
  if (!Array.isArray(headers)) return '';
  const match = headers.find(
    (h) =>
      typeof h === 'object' &&
      h !== null &&
      'name' in h &&
      typeof (h as { name: unknown }).name === 'string' &&
      (h as { name: string }).name.toLowerCase() === name.toLowerCase()
  );
  if (match && 'value' in match && typeof (match as { value: unknown }).value === 'string') {
    return (match as { value: string }).value.trim();
  }
  return '';
}

function looksLikeEmailRecord(item: unknown): boolean {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const rec = item as Record<string, unknown>;
  return (
    'subject' in rec ||
    'snippet' in rec ||
    'from' in rec ||
    'sender' in rec ||
    'messageText' in rec ||
    'messageId' in rec ||
    'messageTimestamp' in rec ||
    'threadId' in rec ||
    ('preview' in rec && typeof rec.preview === 'object' && rec.preview !== null) ||
    ('payload' in rec && typeof rec.payload === 'object' && rec.payload !== null)
  );
}

const WRAPPER_KEYS = [
  'messages',
  'emails',
  'threads',
  'response_data',
  'response',
  'data',
  'results',
  'items',
  'content',
  'result',
  'output',
];

export function extractEmailsFromResult(rawResult: unknown): ParsedReadTestOutcome {
  if (!rawResult) {
    return { isEmailList: false, hasEmailContainer: false, itemCount: 0, emails: [] };
  }

  const payload = tryParseJsonString(rawResult);

  // BFS traversal through nested objects, arrays, MCP content blocks, and JSON strings
  const queue: unknown[] = [payload];
  const candidateLists: unknown[][] = [];
  let hasEmailContainer = false;
  const visited = new Set<unknown>();

  while (queue.length > 0) {
    let current = queue.shift();
    current = tryParseJsonString(current);
    if (!current || typeof current !== 'object' || visited.has(current)) {
      continue;
    }
    visited.add(current);

    if (Array.isArray(current)) {
      if (current.some(looksLikeEmailRecord)) {
        candidateLists.push(current);
      }
      for (const el of current) {
        const parsedEl = tryParseJsonString(el);
        if (parsedEl && typeof parsedEl === 'object') {
          queue.push(parsedEl);
        }
      }
      continue;
    }

    const obj = current as Record<string, unknown>;

    // MCP content block: { type: 'text', text: '{"data": ...}' }
    if (typeof obj.text === 'string') {
      const parsedText = tryParseJsonString(obj.text);
      if (parsedText && typeof parsedText === 'object') {
        queue.push(parsedText);
      }
    }

    for (const key of WRAPPER_KEYS) {
      if (!(key in obj)) continue;
      const val = tryParseJsonString(obj[key]);
      if (
        (key === 'messages' || key === 'emails' || key === 'threads') &&
        Array.isArray(val)
      ) {
        hasEmailContainer = true;
      }
      if (val && typeof val === 'object') {
        queue.push(val);
      }
    }
  }

  // Find the best list of messages
  let rawList: unknown[] = [];
  for (const list of candidateLists) {
    if (list.some(looksLikeEmailRecord)) {
      rawList = list;
      break;
    }
  }

  // If no candidate list, check if single object looks like an email
  if (rawList.length === 0 && typeof payload === 'object' && payload !== null && !Array.isArray(payload)) {
    if (looksLikeEmailRecord(payload)) {
      rawList = [payload];
    }
  }

  if (rawList.length === 0) {
    return {
      isEmailList: hasEmailContainer,
      hasEmailContainer,
      itemCount: 0,
      emails: [],
      summaryMessage: hasEmailContainer ? '0 emails found in inbox' : undefined,
    };
  }

  const emails: FormattedEmailItem[] = [];

  rawList.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const rec = raw as Record<string, unknown>;
    const previewObj =
      rec.preview && typeof rec.preview === 'object' && !Array.isArray(rec.preview)
        ? (rec.preview as Record<string, unknown>)
        : null;

    let subject =
      typeof rec.subject === 'string'
        ? rec.subject.trim()
        : typeof previewObj?.subject === 'string'
        ? previewObj.subject.trim()
        : '';

    let from = typeof rec.from === 'string' ? rec.from.trim() : '';
    if (!from && typeof rec.sender === 'string') from = rec.sender.trim();

    let to = typeof rec.to === 'string' ? rec.to.trim() : undefined;
    if (!to && typeof rec.recipient === 'string' && rec.recipient.trim()) {
      to = rec.recipient.trim();
    }

    let date = formatEmailDate(
      rec.date ?? rec.messageTimestamp ?? rec.timestamp ?? rec.internalDate
    );

    const rawSnippet =
      typeof rec.snippet === 'string'
        ? rec.snippet
        : typeof previewObj?.body === 'string'
        ? previewObj.body
        : '';
    let snippet = cleanPreviewText(rawSnippet);

    let body =
      typeof rec.body === 'string'
        ? rec.body.trim()
        : typeof rec.messageText === 'string'
        ? rec.messageText.trim()
        : typeof rec.text === 'string'
        ? rec.text.trim()
        : undefined;

    // Check payload.headers if standard Gmail API format
    if (rec.payload && typeof rec.payload === 'object') {
      const p = rec.payload as Record<string, unknown>;
      if (!subject) subject = extractHeaderValue(p.headers, 'Subject');
      if (!from) from = extractHeaderValue(p.headers, 'From');
      if (!to) to = extractHeaderValue(p.headers, 'To') || undefined;
      if (!date) date = formatEmailDate(extractHeaderValue(p.headers, 'Date'));
    }

    const id =
      typeof rec.id === 'string' && rec.id
        ? rec.id
        : typeof rec.messageId === 'string' && rec.messageId
        ? rec.messageId
        : typeof rec.threadId === 'string' && rec.threadId
        ? rec.threadId
        : `email-${idx + 1}`;

    if (!subject && !from && !snippet && !body) {
      return;
    }

    const unread =
      rec.unread === true ||
      rec.isRead === false ||
      (Array.isArray(rec.labelIds) &&
        rec.labelIds.some((l) => typeof l === 'string' && l.toUpperCase() === 'UNREAD'));

    const cleanedBodySnippet = body ? cleanPreviewText(body).slice(0, 180) : '';

    emails.push({
      id,
      subject: decodeHtmlEntities(subject) || '(No subject)',
      from: decodeHtmlEntities(from) || 'Unknown sender',
      to,
      date: date || 'Recent',
      snippet: snippet || cleanedBodySnippet || 'No preview available',
      body,
      unread,
    });
  });

  return {
    isEmailList: emails.length > 0 || hasEmailContainer,
    hasEmailContainer: true,
    itemCount: emails.length,
    emails,
    summaryMessage:
      emails.length > 0
        ? `${emails.length} email${emails.length === 1 ? '' : 's'} retrieved from inbox`
        : '0 emails found in inbox',
  };
}
