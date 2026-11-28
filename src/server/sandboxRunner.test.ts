import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPrimaryCodeBlock,
  normalizeSandboxLanguage,
  runCodeInSandbox,
} from './sandboxRunner.ts';

test('normalizeSandboxLanguage maps aliases and rejects unknown languages', () => {
  assert.equal(normalizeSandboxLanguage('ts'), 'typescript');
  assert.equal(normalizeSandboxLanguage('TypeScript'), 'typescript');
  assert.equal(normalizeSandboxLanguage('js'), 'javascript');
  assert.equal(normalizeSandboxLanguage('py'), 'python');
  assert.equal(normalizeSandboxLanguage('sh'), 'bash');
  assert.equal(normalizeSandboxLanguage('json'), 'json');
  assert.equal(normalizeSandboxLanguage('rust'), null);
});

test('extractPrimaryCodeBlock prioritizes runnable code blocks', () => {
  const md = [
    '# Snippet',
    '',
    '```markdown',
    'notes',
    '```',
    '',
    '```typescript',
    'console.log(2 + 2);',
    '```',
  ].join('\n');
  const block = extractPrimaryCodeBlock(md);
  assert.ok(block);
  assert.equal(block.language, 'typescript');
  assert.equal(block.code, 'console.log(2 + 2);');
});

test('runCodeInSandbox executes JavaScript and captures stdout', async () => {
  const res = await runCodeInSandbox({
    language: 'javascript',
    code: 'console.log("orbit-js-ok", 6 * 7);',
  });
  assert.equal(res.ok, true);
  assert.equal(res.exitCode, 0);
  assert.ok(res.stdout.includes('orbit-js-ok 42'));
});

test('runCodeInSandbox executes TypeScript cleanly', async () => {
  const res = await runCodeInSandbox({
    language: 'typescript',
    code: 'const add = (a: number, b: number): number => a + b;\nconsole.log("ts:", add(10, 15));',
  });
  assert.equal(res.ok, true);
  assert.equal(res.exitCode, 0);
  assert.ok(res.stdout.includes('ts: 25'));
});

test('runCodeInSandbox reports syntax/runtime errors and validates JSON', async () => {
  const badJs = await runCodeInSandbox({
    language: 'javascript',
    code: 'const x = ;',
  });
  assert.equal(badJs.ok, false);
  assert.notEqual(badJs.exitCode, 0);
  assert.ok(badJs.stderr.length > 0);

  const validJson = await runCodeInSandbox({
    language: 'json',
    code: '{"orbit":true,"count":3}',
  });
  assert.equal(validJson.ok, true);
  assert.equal(validJson.exitCode, 0);
  assert.ok(validJson.stdout.includes('"orbit": true'));

  const invalidJson = await runCodeInSandbox({
    language: 'json',
    code: '{broken}',
  });
  assert.equal(invalidJson.ok, false);
  assert.equal(invalidJson.exitCode, 1);
});
