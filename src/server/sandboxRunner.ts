import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);

export type SandboxLanguage = 'javascript' | 'typescript' | 'python' | 'bash' | 'json';

export interface SandboxExecutionResult {
  ok: boolean;
  language: SandboxLanguage;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  timedOut?: boolean;
  error?: string;
}

export function normalizeSandboxLanguage(lang?: string): SandboxLanguage | null {
  const clean = (lang ?? '').trim().toLowerCase();
  if (clean === 'js' || clean === 'javascript' || clean === 'mjs' || clean === 'cjs') {
    return 'javascript';
  }
  if (clean === 'ts' || clean === 'typescript') {
    return 'typescript';
  }
  if (clean === 'py' || clean === 'python' || clean === 'python3') {
    return 'python';
  }
  if (clean === 'sh' || clean === 'bash' || clean === 'shell') {
    return 'bash';
  }
  if (clean === 'json') {
    return 'json';
  }
  return null;
}

export function extractPrimaryCodeBlock(
  markdown: string
): { language: string; code: string } | null {
  if (!markdown) return null;
  const regex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let firstMatch: { language: string; code: string } | null = null;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const lang = (match[1] || 'text').toLowerCase();
    const code = match[2].trim();
    if (!code) continue;
    if (!firstMatch) {
      firstMatch = { language: lang, code };
    }
    if (normalizeSandboxLanguage(lang) || lang === 'html' || lang === 'svg') {
      return { language: lang, code };
    }
  }
  return firstMatch;
}

function truncateOutput(text: string, limit = 16_000): string {
  if (!text) return '';
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n… [output truncated after ${limit} chars]`;
}

export async function runCodeInSandbox(params: {
  code: string;
  language?: string;
  timeoutMs?: number;
}): Promise<SandboxExecutionResult> {
  const startedAt = Date.now();
  const code = typeof params.code === 'string' ? params.code : '';
  const detectedLang = normalizeSandboxLanguage(params.language) ?? 'javascript';
  const timeoutMs = Math.min(8000, Math.max(500, params.timeoutMs ?? 5000));

  if (!code.trim()) {
    return {
      ok: false,
      language: detectedLang,
      stdout: '',
      stderr: '',
      exitCode: 1,
      durationMs: 0,
      error: 'No runnable code provided.',
    };
  }

  if (code.length > 40_000) {
    return {
      ok: false,
      language: detectedLang,
      stdout: '',
      stderr: '',
      exitCode: 1,
      durationMs: 0,
      error: 'Code exceeds 40 KB sandbox limit.',
    };
  }

  // Pure JSON validation & pretty formatting
  if (detectedLang === 'json') {
    try {
      const parsed = JSON.parse(code);
      return {
        ok: true,
        language: 'json',
        stdout: truncateOutput(JSON.stringify(parsed, null, 2)),
        stderr: '',
        exitCode: 0,
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    } catch (err) {
      return {
        ok: false,
        language: 'json',
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Invalid JSON syntax',
        exitCode: 1,
        durationMs: Math.max(1, Date.now() - startedAt),
        error: 'JSON syntax error',
      };
    }
  }

  // Temporary isolated workspace directory per execution
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-sandbox-'));
  const ext =
    detectedLang === 'typescript'
      ? 'ts'
      : detectedLang === 'python'
      ? 'py'
      : detectedLang === 'bash'
      ? 'sh'
      : 'mjs';
  const scriptPath = path.join(tmpDir, `run.${ext}`);

  try {
    fs.writeFileSync(scriptPath, code, 'utf8');

    let cmd = process.execPath;
    let args: string[] = [scriptPath];

    if (detectedLang === 'typescript') {
      const tsxBin = path.resolve(process.cwd(), 'node_modules/.bin/tsx');
      if (fs.existsSync(tsxBin)) {
        cmd = tsxBin;
        args = [scriptPath];
      } else {
        cmd = process.execPath;
        args = ['--experimental-strip-types', scriptPath];
      }
    } else if (detectedLang === 'python') {
      cmd = 'python3';
      args = ['-I', scriptPath];
    } else if (detectedLang === 'bash') {
      cmd = 'bash';
      args = [scriptPath];
    }

    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd: tmpDir,
      timeout: timeoutMs,
      maxBuffer: 512 * 1024,
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        HOME: tmpDir,
        TMPDIR: tmpDir,
        NODE_ENV: 'sandbox',
      },
    });

    return {
      ok: true,
      language: detectedLang,
      stdout: truncateOutput(stdout),
      stderr: truncateOutput(stderr),
      exitCode: 0,
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  } catch (err: unknown) {
    const execErr = err as {
      stdout?: string;
      stderr?: string;
      code?: number | string | null;
      killed?: boolean;
      signal?: string;
      message?: string;
    };
    const timedOut = Boolean(execErr.killed || execErr.signal === 'SIGTERM');
    const stderrText = truncateOutput(
      execErr.stderr ||
        (timedOut
          ? `Execution timed out after ${Math.round(timeoutMs / 1000)}s.`
          : execErr.message || 'Sandbox execution failed')
    );

    return {
      ok: false,
      language: detectedLang,
      stdout: truncateOutput(execErr.stdout || ''),
      stderr: stderrText,
      exitCode: typeof execErr.code === 'number' ? execErr.code : 1,
      durationMs: Math.max(1, Date.now() - startedAt),
      timedOut,
      error: timedOut ? 'Sandbox execution timed out' : 'Execution exited with error',
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
}
