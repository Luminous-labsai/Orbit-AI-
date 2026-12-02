import { Type, type FunctionDeclaration } from '@google/genai';

export interface CbnExchangeRateRow {
  id?: number;
  currency: string;
  ratedate: string;
  buyingrate: string;
  centralrate: string;
  sellingrate: string;
}

export interface CbnLookupResult {
  ok: boolean;
  requestedCurrency: string;
  normalizedCurrency: string;
  requestedDate: string;
  exactDateMatch: boolean;
  rateDate?: string;
  buyingRate?: number;
  centralRate?: number;
  sellingRate?: number;
  note?: string;
  sourceUrl: string;
}

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

const CBN_API_URL = 'https://www.cbn.gov.ng/api/GetAllExchangeRates?format=json';
const CBN_PUBLIC_PAGE_URL = 'https://www.cbn.gov.ng/rates/ExchRateByCurrency.html';

let cachedCbnRows: CbnExchangeRateRow[] | null = null;
let cachedCbnAt = 0;
const CBN_CACHE_TTL_MS = 30 * 60 * 1000;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function normalizeCbnCurrencyName(input: string): string {
  const clean = input.trim().toUpperCase();
  if (clean === 'USD' || clean === 'US DOLLAR' || clean === 'DOLLAR' || clean === 'US$') {
    return 'US DOLLAR';
  }
  if (
    clean === 'GBP' ||
    clean === 'POUND' ||
    clean === 'POUNDS' ||
    clean === 'POUND STERLING' ||
    clean === 'POUNDS STERLING'
  ) {
    return 'POUNDS STERLING';
  }
  if (clean === 'EUR' || clean === 'EURO') {
    return 'EURO';
  }
  if (clean === 'CFA' || clean === 'XOF' || clean === 'XAF') {
    return 'CFA';
  }
  if (clean === 'CNY' || clean === 'RMB' || clean === 'YUAN' || clean === 'YUAN/RENMINBI') {
    return 'YUAN/RENMINBI';
  }
  if (clean === 'JPY' || clean === 'YEN') {
    return 'YEN';
  }
  if (clean === 'CHF' || clean === 'SWISS FRANC') {
    return 'SWISS FRANC';
  }
  if (clean === 'ZAR' || clean === 'SOUTH AFRICAN RAND') {
    return 'SOUTH AFRICAN RAND';
  }
  return clean;
}

export function lookupCbnExchangeRateFromRows(
  rows: CbnExchangeRateRow[],
  currency: string,
  date: string
): CbnLookupResult {
  const normalizedCurrency = normalizeCbnCurrencyName(currency);
  const requestedDate = date.trim().slice(0, 10);

  const currencyRows = rows
    .filter((r) => normalizeCbnCurrencyName(r.currency || '') === normalizedCurrency && /^\d{4}-\d{2}-\d{2}$/.test(r.ratedate || ''))
    .sort((a, b) => a.ratedate.localeCompare(b.ratedate));

  if (currencyRows.length === 0) {
    return {
      ok: false,
      requestedCurrency: currency,
      normalizedCurrency,
      requestedDate,
      exactDateMatch: false,
      note: `No CBN rows found for currency "${normalizedCurrency}".`,
      sourceUrl: CBN_PUBLIC_PAGE_URL,
    };
  }

  const exact = currencyRows.find((r) => r.ratedate === requestedDate);
  if (exact) {
    return {
      ok: true,
      requestedCurrency: currency,
      normalizedCurrency,
      requestedDate,
      exactDateMatch: true,
      rateDate: exact.ratedate,
      buyingRate: Number(exact.buyingrate),
      centralRate: Number(exact.centralrate),
      sellingRate: Number(exact.sellingrate),
      note: `Official CBN daily fixing on ${exact.ratedate}.`,
      sourceUrl: CBN_PUBLIC_PAGE_URL,
    };
  }

  // Find nearest preceding business day (e.g., when requestedDate falls on weekend/public holiday)
  const preceding = [...currencyRows].reverse().find((r) => r.ratedate < requestedDate);
  const following = currencyRows.find((r) => r.ratedate > requestedDate);
  const chosen = preceding ?? following;

  if (!chosen) {
    return {
      ok: false,
      requestedCurrency: currency,
      normalizedCurrency,
      requestedDate,
      exactDateMatch: false,
      note: `No CBN fixing near ${requestedDate}.`,
      sourceUrl: CBN_PUBLIC_PAGE_URL,
    };
  }

  const direction = preceding ? 'preceding business day' : 'next available business day';
  return {
    ok: true,
    requestedCurrency: currency,
    normalizedCurrency,
    requestedDate,
    exactDateMatch: false,
    rateDate: chosen.ratedate,
    buyingRate: Number(chosen.buyingrate),
    centralRate: Number(chosen.centralrate),
    sellingRate: Number(chosen.sellingrate),
    note: `No CBN rate published on ${requestedDate} (weekend or public holiday). Nearest ${direction} official CBN fixing is ${chosen.ratedate}.`,
    sourceUrl: CBN_PUBLIC_PAGE_URL,
  };
}

export async function fetchCbnExchangeRates(): Promise<CbnExchangeRateRow[]> {
  if (cachedCbnRows && Date.now() - cachedCbnAt < CBN_CACHE_TTL_MS) {
    return cachedCbnRows;
  }
  const res = await fetch(CBN_API_URL, {
    headers: { 'User-Agent': 'OrbitWorkspace/1.0' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`CBN Exchange Rate API returned HTTP ${res.status}`);
  }
  const parsed = (await res.json()) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('CBN Exchange Rate API returned invalid payload');
  }
  cachedCbnRows = parsed as CbnExchangeRateRow[];
  cachedCbnAt = Date.now();
  return cachedCbnRows;
}

export function unwrapBingNewsUrl(rawUrl: string): string {
  const clean = decodeXmlEntities(rawUrl).trim();
  try {
    const parsed = new URL(clean);
    if (
      parsed.hostname.toLowerCase().endsWith('bing.com') &&
      parsed.pathname.toLowerCase().includes('apiclick')
    ) {
      const target = parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) {
        return target;
      }
    }
  } catch {
    // Keep clean url if parsing fails
  }
  return clean;
}

export function parseBingRssResults(xml: string, limit = 6): WebSearchResultItem[] {
  const items: WebSearchResultItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    const descRaw = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '';

    const title = decodeXmlEntities(titleRaw).replace(/<[^>]+>/g, '').trim();
    const url = unwrapBingNewsUrl(linkRaw);
    const snippet = decodeXmlEntities(descRaw)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (title && /^https?:\/\//i.test(url)) {
      items.push({ title, url, snippet });
    }
    if (items.length >= limit) break;
  }
  return items;
}

export function parseGoogleNewsRssResults(xml: string, limit = 6): WebSearchResultItem[] {
  const items: WebSearchResultItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    const sourceRaw = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? '';
    const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '';

    const title = decodeXmlEntities(titleRaw).replace(/<[^>]+>/g, '').trim();
    const url = decodeXmlEntities(linkRaw).trim();
    const source = decodeXmlEntities(sourceRaw).replace(/<[^>]+>/g, '').trim();
    const pubDate = decodeXmlEntities(pubDateRaw).trim();
    const snippet = [source ? `Source: ${source}` : '', pubDate ? `Published: ${pubDate}` : '']
      .filter(Boolean)
      .join(' · ');

    if (title && /^https?:\/\//i.test(url)) {
      items.push({ title, url, snippet: snippet || title });
    }
    if (items.length >= limit) break;
  }
  return items;
}

function buildCompactKeywordQuery(query: string, maxTerms = 5): string {
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'with',
    'from',
    'under',
    'into',
    'about',
    'what',
    'when',
    'where',
    'which',
    'does',
    'are',
    'how',
    'can',
    'on',
    'in',
    'of',
    'to',
    'a',
    'an',
    'is',
    'or',
    'by',
  ]);
  const tokens = query
    .replace(/[^\w\s%-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stopWords.has(t.toLowerCase()));
  return tokens.slice(0, maxTerms).join(' ');
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local')) return false;
    if (
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('169.254.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function executeWebSearch(query: string): Promise<{
  query: string;
  results: WebSearchResultItem[];
}> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return { query: cleanQuery, results: [] };

  const ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
  const isNigeriaTopic = /\b(nigeria|nigerian|naira|ngn|cbn|firs|lirs|lagos|abuja)\b/i.test(
    cleanQuery
  );
  const gnewsRegion = isNigeriaTopic ? 'hl=en&gl=NG&ceid=NG:en' : 'hl=en&gl=US&ceid=US:en';
  const compactQuery = buildCompactKeywordQuery(cleanQuery, 5);

  const fetchBingNews = async (q: string): Promise<WebSearchResultItem[]> => {
    if (!q) return [];
    try {
      const url = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`;
      const res = await fetch(url, {
        headers: { 'User-Agent': ua },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseBingRssResults(xml, 5);
    } catch {
      return [];
    }
  };

  const fetchGoogleNews = async (q: string): Promise<WebSearchResultItem[]> => {
    if (!q) return [];
    try {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${gnewsRegion}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': ua },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseGoogleNewsRssResults(xml, 5);
    } catch {
      return [];
    }
  };

  const [bingFull, gnewsFull] = await Promise.all([
    fetchBingNews(cleanQuery),
    fetchGoogleNews(cleanQuery),
  ]);

  let bingItems = bingFull;
  if (bingItems.length === 0 && compactQuery && compactQuery !== cleanQuery) {
    bingItems = await fetchBingNews(compactQuery);
  }

  let gnewsItems = gnewsFull;
  if (gnewsItems.length === 0 && compactQuery && compactQuery !== cleanQuery) {
    gnewsItems = await fetchGoogleNews(compactQuery);
  }

  // Merge direct publisher hits (Bing News, readable by fetch_webpage) with authoritative news hits (Google News)
  const merged: WebSearchResultItem[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  for (const item of [...bingItems, ...gnewsItems]) {
    const normTitle = item.title.toLowerCase().replace(/\s+/g, ' ').slice(0, 70);
    if (seenUrls.has(item.url) || seenTitles.has(normTitle)) continue;
    seenUrls.add(item.url);
    seenTitles.add(normTitle);
    merged.push(item);
    if (merged.length >= 6) break;
  }

  if (merged.length > 0) {
    return { query: cleanQuery, results: merged };
  }

  // Relevance-filtered Wikipedia fallback only when news/web feeds yield no results
  try {
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      compactQuery || cleanQuery
    )}&srlimit=5&format=json`;
    const res = await fetch(wikiUrl, {
      headers: { 'User-Agent': 'OrbitWorkspace/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { search?: Array<{ title?: string; snippet?: string }> };
      };
      const queryTerms = (compactQuery || cleanQuery)
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const minMatch = Math.min(2, Math.max(1, queryTerms.length));
      const results = (data.query?.search ?? [])
        .filter((item) => {
          if (!item.title) return false;
          const haystack = `${item.title} ${item.snippet || ''}`.toLowerCase();
          const matchedTerms = queryTerms.filter((term) => haystack.includes(term)).length;
          return matchedTerms >= minMatch;
        })
        .map((item) => ({
          title: item.title!,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title!.replace(/ /g, '_'))}`,
          snippet: decodeXmlEntities((item.snippet || '').replace(/<[^>]+>/g, ' '))
            .replace(/\s+/g, ' ')
            .trim(),
        }));
      return { query: cleanQuery, results };
    }
  } catch {
    // Ignore secondary search failure
  }

  return { query: cleanQuery, results: [] };
}

function roundToPrecision(value: number, precision = 2): number {
  const safeDecimals = Math.min(8, Math.max(0, Math.floor(precision)));
  const factor = 10 ** safeDecimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function evaluateMathExpression(
  rawExpression: string,
  precision = 2
): {
  ok: boolean;
  expression: string;
  result?: number;
  formatted?: string;
  error?: string;
} {
  const normalized = rawExpression
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/[₦$£€]/g, '')
    .replace(/\bNGN\b|\bUSD\b|\bGBP\b|\bEUR\b/gi, '')
    .trim();

  if (!normalized || normalized.length > 600) {
    return { ok: false, expression: rawExpression, error: 'Expression must be 1-600 characters.' };
  }

  type Token =
    | { type: 'num'; value: number }
    | { type: 'op'; value: string }
    | { type: 'paren'; value: '(' | ')' }
    | { type: 'comma' }
    | { type: 'fn'; value: 'round' | 'abs' | 'min' | 'max' };

  const tokens: Token[] = [];
  let idx = 0;

  while (idx < normalized.length) {
    const ch = normalized[idx];
    if (/\s/.test(ch)) {
      idx++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let end = idx;
      let dotCount = 0;
      while (end < normalized.length && /[0-9.]/.test(normalized[end])) {
        if (normalized[end] === '.') dotCount++;
        end++;
      }
      if (dotCount > 1) {
        return { ok: false, expression: rawExpression, error: 'Invalid numeric literal.' };
      }
      const num = Number(normalized.slice(idx, end));
      if (!Number.isFinite(num)) {
        return { ok: false, expression: rawExpression, error: 'Numeric overflow.' };
      }
      tokens.push({ type: 'num', value: num });
      idx = end;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let end = idx;
      while (end < normalized.length && /[a-zA-Z0-9_]/.test(normalized[end])) {
        end++;
      }
      const ident = normalized.slice(idx, end).toLowerCase();
      if (ident === 'round' || ident === 'abs' || ident === 'min' || ident === 'max') {
        tokens.push({ type: 'fn', value: ident });
        idx = end;
        continue;
      }
      return {
        ok: false,
        expression: rawExpression,
        error: `Unsupported identifier "${ident}" in math expression.`,
      };
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      idx++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      idx++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      idx++;
      continue;
    }
    return {
      ok: false,
      expression: rawExpression,
      error: `Unsupported character "${ch}" in expression.`,
    };
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): number => parseAddSub();

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (true) {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const right = parseMulDiv();
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseMulDiv = (): number => {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '*' || tok.value === '/' || tok.value === '%')) {
        consume();
        const right = parseUnary();
        if (tok.value === '*') {
          left *= right;
        } else if (tok.value === '/') {
          if (right === 0) throw new Error('Division by zero');
          left /= right;
        } else {
          if (right === 0) throw new Error('Modulo by zero');
          left %= right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    const tok = peek();
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseUnary();
      return tok.value === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const val = parseExpression();
      const close = consume();
      if (close?.type !== 'paren' || close.value !== ')') {
        throw new Error('Mismatched closing parenthesis');
      }
      return val;
    }
    if (tok.type === 'fn') {
      consume();
      const open = consume();
      if (open?.type !== 'paren' || open.value !== '(') {
        throw new Error(`Expected "(" after ${tok.value}`);
      }
      const args: number[] = [];
      const afterOpen = peek();
      if (!(afterOpen?.type === 'paren' && afterOpen.value === ')')) {
        args.push(parseExpression());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpression());
        }
      }
      const close = consume();
      if (close?.type !== 'paren' || close.value !== ')') {
        throw new Error(`Expected ")" closing ${tok.value}`);
      }
      if (args.length === 0) throw new Error(`Function ${tok.value} requires arguments`);
      if (tok.value === 'abs') return Math.abs(args[0]);
      if (tok.value === 'min') return Math.min(...args);
      if (tok.value === 'max') return Math.max(...args);
      return roundToPrecision(args[0], args[1] ?? 2);
    }
    throw new Error('Unexpected token in expression');
  };

  try {
    const raw = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(raw)) {
      return { ok: false, expression: rawExpression, error: 'Malformed expression.' };
    }
    const result = roundToPrecision(raw, precision);
    return {
      ok: true,
      expression: normalized,
      result,
      formatted: result.toLocaleString('en-US', {
        minimumFractionDigits: Math.min(2, Math.max(0, precision)),
        maximumFractionDigits: Math.min(8, Math.max(0, precision)),
      }),
    };
  } catch (err) {
    return {
      ok: false,
      expression: rawExpression,
      error: err instanceof Error ? err.message : 'Unable to evaluate expression',
    };
  }
}

export interface LedgerLineItemInput {
  label: string;
  amount: number;
  category: 'revenue' | 'deduction' | 'disallowed' | 'eliminated_transfer';
}

export function reconcileLedgerItems(
  items: LedgerLineItemInput[],
  currency = 'NGN'
): {
  ok: boolean;
  currency: string;
  adjustedGrossRevenue: number;
  eliminatedTransfers: number;
  totalAllowableDeductions: number;
  totalDisallowedExpenses: number;
  netTaxableProfit: number;
  itemCounts: Record<'revenue' | 'deduction' | 'disallowed' | 'eliminated_transfer', number>;
  breakdown: Record<'revenue' | 'deduction' | 'disallowed' | 'eliminated_transfer', Array<{ label: string; amount: number }>>;
  formulaNote: string;
} {
  const buckets: Record<
    'revenue' | 'deduction' | 'disallowed' | 'eliminated_transfer',
    Array<{ label: string; amount: number }>
  > = {
    revenue: [],
    deduction: [],
    disallowed: [],
    eliminated_transfer: [],
  };

  for (const item of items) {
    if (!item || typeof item.label !== 'string' || typeof item.amount !== 'number' || !Number.isFinite(item.amount)) {
      continue;
    }
    const cat = item.category;
    if (cat !== 'revenue' && cat !== 'deduction' && cat !== 'disallowed' && cat !== 'eliminated_transfer') {
      continue;
    }
    buckets[cat].push({
      label: item.label.trim().slice(0, 140),
      amount: roundToPrecision(Math.abs(item.amount), 2),
    });
  }

  const sumBucket = (arr: Array<{ label: string; amount: number }>) =>
    roundToPrecision(arr.reduce((acc, row) => acc + row.amount, 0), 2);

  const adjustedGrossRevenue = sumBucket(buckets.revenue);
  const eliminatedTransfers = sumBucket(buckets.eliminated_transfer);
  const totalAllowableDeductions = sumBucket(buckets.deduction);
  const totalDisallowedExpenses = sumBucket(buckets.disallowed);
  const netTaxableProfit = roundToPrecision(adjustedGrossRevenue - totalAllowableDeductions, 2);

  return {
    ok: true,
    currency: currency.trim().toUpperCase() || 'NGN',
    adjustedGrossRevenue,
    eliminatedTransfers,
    totalAllowableDeductions,
    totalDisallowedExpenses,
    netTaxableProfit,
    itemCounts: {
      revenue: buckets.revenue.length,
      deduction: buckets.deduction.length,
      disallowed: buckets.disallowed.length,
      eliminated_transfer: buckets.eliminated_transfer.length,
    },
    breakdown: buckets,
    formulaNote:
      'Net Taxable Profit = Adjusted Gross Revenue - Total Allowable Deductions. Eliminated Transfers and Disallowed Expenses are excluded from both revenue and deductions.',
  };
}

export async function executeFetchWebpage(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  title?: string;
  excerpt?: string;
  error?: string;
}> {
  if (!isSafePublicHttpUrl(rawUrl)) {
    return { ok: false, url: rawUrl, error: 'URL rejected by public HTTP safety policy.' };
  }
  try {
    const res = await fetch(rawUrl.trim(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { ok: false, url: rawUrl, error: `HTTP ${res.status}` };
    }
    const html = await res.text();
    const title = decodeXmlEntities(
      html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''
    )
      .replace(/\s+/g, ' ')
      .trim();

    if (/^news\.google\.com$/i.test(new URL(res.url || rawUrl).hostname)) {
      return {
        ok: false,
        url: rawUrl.trim(),
        error:
          'Google News redirect wrapper cannot be extracted directly; fetch one of the direct publisher URLs returned by web_search instead.',
      };
    }

    const cleaned = decodeXmlEntities(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 10_000);

    return { ok: true, url: rawUrl.trim(), title, excerpt: cleaned };
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      error: err instanceof Error ? err.message : 'Unable to fetch webpage',
    };
  }
}

export const ORBIT_WEB_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'web_search',
    description:
      'Search the live web for current tax statutes, regulatory rates, legal guidelines, documentation, pricing, or factual verification. Returns titles, URLs, and snippets.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Concise, specific web search query.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'lookup_cbn_exchange_rate',
    description:
      'Look up the official historical or current Central Bank of Nigeria (CBN) exchange rate in NGN for a foreign currency on a specific YYYY-MM-DD date.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        currency: {
          type: Type.STRING,
          description: 'Currency code or name, e.g. USD, GBP, EUR.',
        },
        date: {
          type: Type.STRING,
          description: 'Transaction date in YYYY-MM-DD format.',
        },
      },
      required: ['currency', 'date'],
    },
  },
  {
    name: 'fetch_webpage',
    description:
      'Fetch and read plain-text content from a public HTTP/HTTPS URL returned by search results or provided by the user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'Public HTTP/HTTPS URL to read.',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'calculate',
    description:
      'Deterministically evaluate arithmetic expressions (+, -, *, /, %, parentheses, round/abs/min/max) without rounding errors. Always use this for FX conversions, WHT/VAT math, variances, and totals.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: {
          type: Type.STRING,
          description: 'Arithmetic expression to evaluate, e.g. "45 * 1589.9571" or "74250 - 71548.07".',
        },
        precision: {
          type: Type.INTEGER,
          description: 'Number of decimal places to round to (default 2).',
        },
      },
      required: ['expression'],
    },
  },
  {
    name: 'reconcile_ledger',
    description:
      'Deterministically compute reconciled financial summary totals (Adjusted Gross Revenue, Eliminated Transfers, Total Allowable Deductions, Total Disallowed Expenses, and Net Taxable Profit) from categorized line items so summary tables match itemized rows exactly.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        currency: {
          type: Type.STRING,
          description: 'Reporting currency code (e.g. NGN, USD).',
        },
        items: {
          type: Type.ARRAY,
          description: 'Categorized financial line items.',
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING, description: 'Line item description.' },
              amount: { type: Type.NUMBER, description: 'Positive numeric amount in reporting currency.' },
              category: {
                type: Type.STRING,
                description:
                  'One of: "revenue", "deduction", "disallowed", or "eliminated_transfer".',
              },
            },
            required: ['label', 'amount', 'category'],
          },
        },
      },
      required: ['items'],
    },
  },
];

export async function executeOrbitWebFunctionCall(call: {
  name?: string;
  args?: Record<string, unknown>;
}): Promise<{
  toolName: string;
  target: string;
  detail: string;
  responsePayload: Record<string, unknown>;
  citations: string[];
}> {
  const name = (call.name || '').trim();
  const args = call.args ?? {};

  if (name === 'calculate') {
    const expression = typeof args.expression === 'string' ? args.expression : '';
    const precision = typeof args.precision === 'number' ? args.precision : 2;
    const calc = evaluateMathExpression(expression, precision);
    return {
      toolName: 'ledger.calculate',
      target: expression.slice(0, 70) || 'Expression',
      detail: calc.ok
        ? `${calc.expression} = ${calc.formatted}`
        : calc.error || 'Calculation failed',
      responsePayload: calc as unknown as Record<string, unknown>,
      citations: [],
    };
  }

  if (name === 'reconcile_ledger') {
    const currency = typeof args.currency === 'string' ? args.currency : 'NGN';
    const rawItems = Array.isArray(args.items) ? (args.items as LedgerLineItemInput[]) : [];
    const reconciled = reconcileLedgerItems(rawItems, currency);
    return {
      toolName: 'ledger.reconcile',
      target: `${rawItems.length} ledger item(s) (${reconciled.currency})`,
      detail: `Revenue ${reconciled.adjustedGrossRevenue.toLocaleString()} - Deductions ${reconciled.totalAllowableDeductions.toLocaleString()} = Net Profit ${reconciled.netTaxableProfit.toLocaleString()}`,
      responsePayload: reconciled as unknown as Record<string, unknown>,
      citations: [],
    };
  }

  if (name === 'lookup_cbn_exchange_rate') {
    const currency = typeof args.currency === 'string' ? args.currency : 'USD';
    const date = typeof args.date === 'string' ? args.date : '';
    try {
      const rows = await fetchCbnExchangeRates();
      const lookup = lookupCbnExchangeRateFromRows(rows, currency, date);
      return {
        toolName: 'cbn.exchange_rate',
        target: `${lookup.normalizedCurrency} @ ${lookup.requestedDate}`,
        detail: lookup.ok
          ? `CBN ${lookup.normalizedCurrency} on ${lookup.rateDate}: central NGN ${lookup.centralRate}`
          : lookup.note || 'Rate unavailable',
        responsePayload: lookup as unknown as Record<string, unknown>,
        citations: lookup.ok
          ? [`[Central Bank of Nigeria Exchange Rates](${lookup.sourceUrl})`]
          : [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CBN lookup failed';
      return {
        toolName: 'cbn.exchange_rate',
        target: `${currency} @ ${date}`,
        detail: msg,
        responsePayload: { ok: false, error: msg },
        citations: [],
      };
    }
  }

  if (name === 'fetch_webpage') {
    const url = typeof args.url === 'string' ? args.url : '';
    const fetched = await executeFetchWebpage(url);
    return {
      toolName: 'fetch_webpage',
      target: url.slice(0, 80),
      detail: fetched.ok
        ? `Read ${fetched.title || url}`
        : fetched.error || 'Failed to read URL',
      responsePayload: fetched as unknown as Record<string, unknown>,
      citations:
        fetched.ok && fetched.url
          ? [`[${(fetched.title || fetched.url).replace(/[\[\]]/g, '')}](${fetched.url})`]
          : [],
    };
  }

  const query = typeof args.query === 'string' ? args.query : '';
  const searchOut = await executeWebSearch(query);
  const citations = searchOut.results
    .slice(0, 3)
    .map((r) => `[${r.title.replace(/[\[\]]/g, '')}](${r.url})`);

  return {
    toolName: 'web_search',
    target: query || 'Web search',
    detail: `Found ${searchOut.results.length} result(s) for "${query}"`,
    responsePayload: searchOut as unknown as Record<string, unknown>,
    citations,
  };
}
