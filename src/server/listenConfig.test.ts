import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveServerListenConfig } from './listenConfig.ts';

test('CLI --port and --host override container PORT=8080 and NGINX_PORT=8080', () => {
  const result = resolveServerListenConfig(
    ['--port', '3000', '--host', '0.0.0.0'],
    {
      PORT: '8080',
      NGINX_PORT: '8080',
      DEFAULT_APP_PORT: '3000',
    }
  );
  assert.deepEqual(result, { port: 3000, host: '0.0.0.0' });
});

test('supports --port= and --host= equals syntax', () => {
  const result = resolveServerListenConfig(['--port=4123', '--host=127.0.0.1'], {});
  assert.deepEqual(result, { port: 4123, host: '127.0.0.1' });
});

test('ignores PORT when it collides with NGINX_PORT and falls back to DEFAULT_APP_PORT', () => {
  const result = resolveServerListenConfig([], {
    PORT: '8080',
    NGINX_PORT: '8080',
    DEFAULT_APP_PORT: '3000',
  });
  assert.deepEqual(result, { port: 3000, host: '0.0.0.0' });
});

test('uses PORT when NGINX_PORT is unset (Cloud Run production)', () => {
  const result = resolveServerListenConfig([], {
    PORT: '8080',
    NODE_ENV: 'production',
  });
  assert.deepEqual(result, { port: 8080, host: '0.0.0.0' });
});

test('uses PORT when distinct from NGINX_PORT', () => {
  const result = resolveServerListenConfig([], {
    PORT: '3996',
    NGINX_PORT: '8080',
  });
  assert.deepEqual(result, { port: 3996, host: '0.0.0.0' });
});

test('ignores invalid CLI port and falls back safely', () => {
  const result = resolveServerListenConfig(['--port', 'notaport'], {
    DEFAULT_APP_PORT: '3000',
  });
  assert.deepEqual(result, { port: 3000, host: '0.0.0.0' });
});
