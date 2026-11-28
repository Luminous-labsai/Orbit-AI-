import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePlaywrightEvalJson,
  sanitizeBrowserError,
  validateBrowseUrl,
} from './browserRunner.ts';

test('parsePlaywrightEvalJson unescapes multi-line text and extracts metadata JSON', () => {
  const sampleStdout = [
    '### Result',
    '{"url":"https://example.com/","title":"Example Domain","status":200,"viewportWidth":1280,"viewportHeight":720,"textExcerpt":"Example Domain\\n\\nThis domain is for use in documentation.","headings":["Example Domain"]}',
    '### Ran Playwright code',
    '```js',
    'await page.evaluate(() => {});',
    '```',
  ].join('\n');

  const parsed = parsePlaywrightEvalJson<{
    url: string;
    title: string;
    status: number;
    viewportWidth: number;
    viewportHeight: number;
    textExcerpt: string;
    headings: string[];
  }>(sampleStdout);

  assert.ok(parsed);
  assert.equal(parsed.title, 'Example Domain');
  assert.equal(parsed.status, 200);
  assert.equal(parsed.viewportWidth, 1280);
  assert.equal(parsed.viewportHeight, 720);
  assert.equal(parsed.textExcerpt, 'Example Domain\n\nThis domain is for use in documentation.');
  assert.deepEqual(parsed.headings, ['Example Domain']);
});

test('validateBrowseUrl approves valid public HTTP and HTTPS URLs', () => {
  const r1 = validateBrowseUrl('https://example.com/test');
  assert.equal(r1.valid, true);
  assert.equal(r1.url, 'https://example.com/test');

  const r2 = validateBrowseUrl('wikipedia.org');
  assert.equal(r2.valid, true);
  assert.equal(r2.url, 'https://wikipedia.org/');
});

test('validateBrowseUrl blocks localhost, loopbacks, and metadata IPs', () => {
  const r1 = validateBrowseUrl('http://localhost:3000');
  assert.equal(r1.valid, false);
  assert.ok(r1.error?.includes('restricted'));

  const r2 = validateBrowseUrl('http://127.0.0.1:8080');
  assert.equal(r2.valid, false);

  const r3 = validateBrowseUrl('http://169.254.169.254/latest/meta-data');
  assert.equal(r3.valid, false);

  const r4 = validateBrowseUrl('http://metadata.google.internal');
  assert.equal(r4.valid, false);
});

test('validateBrowseUrl blocks private local IP ranges', () => {
  const r1 = validateBrowseUrl('http://192.168.1.1');
  assert.equal(r1.valid, false);

  const r2 = validateBrowseUrl('http://10.0.0.1');
  assert.equal(r2.valid, false);

  const r3 = validateBrowseUrl('http://172.16.0.1');
  assert.equal(r3.valid, false);
});

test('validateBrowseUrl rejects non-http protocols and empty inputs', () => {
  const r1 = validateBrowseUrl('ftp://example.com');
  assert.equal(r1.valid, false);

  const r2 = validateBrowseUrl('javascript:alert(1)');
  assert.equal(r2.valid, false);

  const r3 = validateBrowseUrl('');
  assert.equal(r3.valid, false);
});

test('sanitizeBrowserError strips playwright-cli paths and translates network errors', () => {
  const dnsErr = sanitizeBrowserError(
    new Error('Command failed: playwright-cli -s=orbit_computer open --browser=chromium https://bad.invalid\n### Error\npage.goto: net::ERR_NAME_NOT_RESOLVED at https://bad.invalid'),
    'Unable to load page.'
  );
  assert.ok(!dnsErr.toLowerCase().includes('playwright-cli'));
  assert.ok(!dnsErr.includes('###'));
  assert.ok(dnsErr.toLowerCase().includes('domain'));
  assert.ok(dnsErr.toLowerCase().includes('resolved'));

  const timeoutErr = sanitizeBrowserError(new Error('ETIMEDOUT waiting for selector'), 'Fallback');
  assert.ok(!timeoutErr.toLowerCase().includes('playwright'));
  assert.ok(timeoutErr.toLowerCase().includes('timed out'));
});
