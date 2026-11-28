import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const SESSION_ARG = '-s=orbit_computer';

function runPlaywright(args: string[], options: { timeout?: number } = {}) {
  return execFileAsync('playwright-cli', [SESSION_ARG, ...args], options);
}

export interface BrowsePageResult {
  ok: boolean;
  url: string;
  title: string;
  pageTitle: string;
  status: number;
  viewportWidth?: number;
  viewportHeight?: number;
  screenshotBase64?: string;
  textExcerpt?: string;
  excerpt?: string;
  headings?: string[];
  durationMs: number;
  error?: string;
}

export interface InteractOptions {
  action: 'click' | 'type' | 'scroll' | 'press';
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  pressEnter?: boolean;
  deltaY?: number;
  url?: string;
}

export interface PageSnapshotMeta {
  url: string;
  title: string;
  status: number;
  viewportWidth: number;
  viewportHeight: number;
  textExcerpt: string;
  headings: string[];
}

let lastBrowsedUrl: string | null = null;

export function parsePlaywrightEvalJson<T = unknown>(stdout: string): T | null {
  if (!stdout || typeof stdout !== 'string') return null;
  const resultMarker = '### Result';
  const startIdx = stdout.indexOf(resultMarker);
  const sliced =
    startIdx >= 0 ? stdout.slice(startIdx + resultMarker.length) : stdout;
  const codeIdx = sliced.indexOf('### Ran Playwright code');
  const rawValue = (codeIdx >= 0 ? sliced.slice(0, codeIdx) : sliced).trim();
  if (!rawValue || rawValue === 'undefined') return null;

  try {
    return JSON.parse(rawValue) as T;
  } catch {
    return null;
  }
}

async function extractPageSnapshot(fallbackUrl: string): Promise<PageSnapshotMeta> {
  const fallback: PageSnapshotMeta = {
    url: fallbackUrl,
    title: fallbackUrl,
    status: 200,
    viewportWidth: 1280,
    viewportHeight: 720,
    textExcerpt: '',
    headings: [],
  };

  try {
    const evalExpr = `() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const status = nav && typeof nav.responseStatus === 'number' && nav.responseStatus > 0 ? nav.responseStatus : 200;
      const rawText = document.body ? document.body.innerText : '';
      const textExcerpt = rawText.replace(/\\r\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 800);
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .map((h) => (h.textContent || '').trim())
        .filter(Boolean)
        .slice(0, 6);
      return {
        url: window.location.href || '',
        title: document.title || '',
        status,
        viewportWidth: window.innerWidth || 1280,
        viewportHeight: window.innerHeight || 720,
        textExcerpt,
        headings,
      };
    }`;
    const res = await runPlaywright(['eval', evalExpr], { timeout: 5000 });
    const parsed = parsePlaywrightEvalJson<Partial<PageSnapshotMeta>>(res.stdout);
    if (!parsed || typeof parsed !== 'object') {
      return fallback;
    }

    const resolvedUrl =
      typeof parsed.url === 'string' && parsed.url.trim() ? parsed.url.trim() : fallbackUrl;
    const resolvedTitle =
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : resolvedUrl;

    return {
      url: resolvedUrl,
      title: resolvedTitle,
      status:
        typeof parsed.status === 'number' && parsed.status > 0 ? parsed.status : 200,
      viewportWidth:
        typeof parsed.viewportWidth === 'number' && parsed.viewportWidth > 0
          ? parsed.viewportWidth
          : 1280,
      viewportHeight:
        typeof parsed.viewportHeight === 'number' && parsed.viewportHeight > 0
          ? parsed.viewportHeight
          : 720,
      textExcerpt: typeof parsed.textExcerpt === 'string' ? parsed.textExcerpt : '',
      headings: Array.isArray(parsed.headings)
        ? parsed.headings.filter((h): h is string => typeof h === 'string')
        : [],
    };
  } catch {
    return fallback;
  }
}

export function validateBrowseUrl(rawUrl: string): {
  valid: boolean;
  error?: string;
  url?: string;
} {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'URL must be a non-empty string.' };
  }

  let parsed: URL;
  try {
    const trimmed = rawUrl.trim();
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    const inputWithProto = hasScheme ? trimmed : `https://${trimmed}`;
    parsed = new URL(inputWithProto);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTP and HTTPS protocols are supported.' };
  }

  const hostname = parsed.hostname.toLowerCase();

  // SSRF & private IP blocklist
  const blockedHosts = [
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '::1',
    '169.254.169.254',
    'metadata.google.internal',
    'metadata',
  ];

  if (blockedHosts.includes(hostname)) {
    return { valid: false, error: 'Access to loopback or metadata endpoints is restricted.' };
  }

  // Block private IPv4 ranges (10.x.x.x, 172.16-31.x.x, 192.168.x.x)
  if (
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname)
  ) {
    return { valid: false, error: 'Access to private internal network IPs is restricted.' };
  }

  return { valid: true, url: parsed.toString() };
}

export function sanitizeBrowserError(rawError: unknown, fallback = 'Browser navigation failed.'): string {
  const raw = rawError instanceof Error ? rawError.message : String(rawError ?? '');
  if (!raw.trim()) return fallback;
  const cleaned = raw
    .replace(/Command failed:\s*playwright-cli[^\n]*/gi, '')
    .replace(/playwright-cli\s+-s=[^\s]+/gi, 'Orbit browser')
    .replace(/\/[^\s:]+\.playwright-cli[^\s]*/gi, '')
    .trim();

  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND/i.test(raw)) {
    return 'Domain could not be resolved. Check the URL spelling and try again.';
  }
  if (/ERR_CONNECTION_REFUSED|ECONNREFUSED/i.test(raw)) {
    return 'Connection refused by the target host.';
  }
  if (/timed?\s*out|ERR_TIMED_OUT/i.test(raw)) {
    return 'Page load timed out before finishing rendering.';
  }
  if (/ERR_CERT_|SSL|TLS/i.test(raw)) {
    return 'TLS/SSL certificate check failed for this site.';
  }
  return cleaned || fallback;
}

export async function browsePageWithPlaywright(
  targetUrl: string,
  timeoutMs = 15000
): Promise<BrowsePageResult> {
  const startedAt = Date.now();
  const validation = validateBrowseUrl(targetUrl);
  if (!validation.valid || !validation.url) {
    return {
      ok: false,
      url: targetUrl,
      title: 'Invalid URL',
      pageTitle: 'Invalid URL',
      status: 400,
      durationMs: Date.now() - startedAt,
      error: validation.error || 'Invalid URL',
    };
  }

  const normalizedUrl = validation.url;
  lastBrowsedUrl = normalizedUrl;
  const shotFileName = `browse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`;
  const shotRelPath = `.playwright-cli/${shotFileName}`;
  const shotAbsPath = path.resolve(process.cwd(), shotRelPath);

  try {
    fs.mkdirSync(path.dirname(shotAbsPath), { recursive: true });

    // Open URL with headless chromium in isolated session
    await runPlaywright(['open', '--browser=chromium', normalizedUrl], { timeout: timeoutMs });

    // Capture screenshot
    await runPlaywright(['screenshot', `--filename=${shotRelPath}`], { timeout: 8000 });

    const snapshot = await extractPageSnapshot(normalizedUrl);
    if (validateBrowseUrl(snapshot.url).valid) {
      lastBrowsedUrl = snapshot.url;
    }

    // Read screenshot as base64
    let screenshotBase64: string | undefined;
    if (fs.existsSync(shotAbsPath)) {
      const buffer = fs.readFileSync(shotAbsPath);
      screenshotBase64 = `data:image/png;base64,${buffer.toString('base64')}`;
      try {
        fs.unlinkSync(shotAbsPath);
      } catch {}
    }

    return {
      ok: true,
      url: snapshot.url,
      title: snapshot.title,
      pageTitle: snapshot.title,
      status: snapshot.status,
      viewportWidth: snapshot.viewportWidth,
      viewportHeight: snapshot.viewportHeight,
      screenshotBase64,
      textExcerpt: snapshot.textExcerpt,
      excerpt: snapshot.textExcerpt,
      headings: snapshot.headings,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      url: normalizedUrl,
      title: 'Navigation Error',
      pageTitle: 'Navigation Error',
      status: 502,
      durationMs: Date.now() - startedAt,
      error: sanitizeBrowserError(err, 'Unable to load the requested page.'),
    };
  }
}

export async function interactWithPlaywright(options: InteractOptions): Promise<BrowsePageResult> {
  const startedAt = Date.now();
  const targetUrl = options.url || lastBrowsedUrl || 'https://example.com';
  const validation = validateBrowseUrl(targetUrl);
  const normalizedUrl = validation.valid && validation.url ? validation.url : 'https://example.com';

  const shotFileName = `interact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`;
  const shotRelPath = `.playwright-cli/${shotFileName}`;
  const shotAbsPath = path.resolve(process.cwd(), shotRelPath);

  const ensureSessionAndRun = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch {
      await runPlaywright(['open', '--browser=chromium', normalizedUrl], { timeout: 10000 });
      await fn();
    }
  };

  try {
    fs.mkdirSync(path.dirname(shotAbsPath), { recursive: true });

    if (options.action === 'click' && typeof options.x === 'number' && typeof options.y === 'number') {
      const clickX = Math.max(0, Math.min(1920, Math.round(options.x)));
      const clickY = Math.max(0, Math.min(1080, Math.round(options.y)));
      await ensureSessionAndRun(async () => {
        await runPlaywright(['mousemove', String(clickX), String(clickY)], { timeout: 3000 });
        await runPlaywright(['mousedown'], { timeout: 3000 });
        await runPlaywright(['mouseup'], { timeout: 3000 });
      });
      // Give clicked links or dynamic UI updates a moment to settle
      await new Promise((resolve) => setTimeout(resolve, 450));
    } else if (options.action === 'type' && options.text) {
      const textToType = options.text;
      await ensureSessionAndRun(async () => {
        await runPlaywright(['type', textToType], { timeout: 4000 });
        if (options.pressEnter) {
          await runPlaywright(['press', 'Enter'], { timeout: 3000 });
        }
      });
      if (options.pressEnter) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
    } else if (options.action === 'scroll') {
      const dy = typeof options.deltaY === 'number' ? options.deltaY : 400;
      await ensureSessionAndRun(async () => {
        await runPlaywright(['mousewheel', '0', String(dy)], { timeout: 3000 });
      });
    } else if (options.action === 'press') {
      const allowedKey =
        options.key && /^[A-Za-z0-9_+.\- ]{1,24}$/.test(options.key)
          ? options.key
          : 'Enter';
      await ensureSessionAndRun(async () => {
        await runPlaywright(['press', allowedKey], { timeout: 3000 });
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    // Capture updated screenshot
    await runPlaywright(['screenshot', `--filename=${shotRelPath}`], { timeout: 8000 });

    const snapshot = await extractPageSnapshot(normalizedUrl);
    if (validateBrowseUrl(snapshot.url).valid) {
      lastBrowsedUrl = snapshot.url;
    }

    let screenshotBase64: string | undefined;
    if (fs.existsSync(shotAbsPath)) {
      const buffer = fs.readFileSync(shotAbsPath);
      screenshotBase64 = `data:image/png;base64,${buffer.toString('base64')}`;
      try {
        fs.unlinkSync(shotAbsPath);
      } catch {}
    }

    return {
      ok: true,
      url: snapshot.url,
      title: snapshot.title,
      pageTitle: snapshot.title,
      status: snapshot.status,
      viewportWidth: snapshot.viewportWidth,
      viewportHeight: snapshot.viewportHeight,
      screenshotBase64,
      textExcerpt: snapshot.textExcerpt,
      excerpt: snapshot.textExcerpt,
      headings: snapshot.headings,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      url: normalizedUrl,
      title: 'Interaction Error',
      pageTitle: 'Interaction Error',
      status: 500,
      durationMs: Date.now() - startedAt,
      error: sanitizeBrowserError(err, 'Browser interaction failed.'),
    };
  }
}
