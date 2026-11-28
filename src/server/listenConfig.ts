export interface ServerListenConfig {
  port: number;
  host: string;
}

function parsePortValue(raw: string | undefined): number | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return null;
  }
  return parsed;
}

export function resolveServerListenConfig(
  argv: string[],
  env: Record<string, string | undefined>
): ServerListenConfig {
  let cliPort: number | null = null;
  let cliHost: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') {
      cliPort = parsePortValue(argv[i + 1]) ?? cliPort;
      i += 1;
    } else if (arg.startsWith('--port=')) {
      cliPort = parsePortValue(arg.slice('--port='.length)) ?? cliPort;
    } else if (arg === '--host' || arg === '-H') {
      const next = argv[i + 1]?.trim();
      if (next) {
        cliHost = next;
      }
      i += 1;
    } else if (arg.startsWith('--host=')) {
      const next = arg.slice('--host='.length).trim();
      if (next) {
        cliHost = next;
      }
    }
  }

  const envPort = parsePortValue(env.PORT);
  const nginxPort = parsePortValue(env.NGINX_PORT);
  const defaultAppPort = parsePortValue(env.DEFAULT_APP_PORT);

  // In AI Studio dev containers, NGINX listens on PORT/NGINX_PORT (8080) and
  // proxies to the app on DEFAULT_APP_PORT (3000). Ignore PORT when it matches
  // NGINX_PORT so the dev server does not collide with nginx on startup.
  const usableEnvPort =
    envPort !== null && (nginxPort === null || envPort !== nginxPort) ? envPort : null;

  const port = cliPort ?? usableEnvPort ?? defaultAppPort ?? 3000;
  const host = cliHost ?? (env.HOST?.trim() || '0.0.0.0');

  return { port, host };
}
