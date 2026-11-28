import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComposioArgsFromSchema,
  detectComposioKeyMode,
  extractConnectedToolkitsFromMcpTools,
  extractGoogleDocUrlFromResult,
  extractMcpExecutionOutcome,
  extractSafeHttpUrlFromUnknown,
  extractToolkitsFromTools,
  getToolkitForIntegration,
  inferToolkitFromSlug,
  normalizeComposioConnectedAccounts,
  normalizeComposioMcpTools,
  normalizeComposioRestTools,
  parseMcpToolTextJson,
  parseSseOrJsonRpcPayload,
  pickToolForIntegration,
  validateComposioToolSlug,
} from './composio';

test('detectComposioKeyMode classifies consumer ck_, project ak_, and missing keys', () => {
  assert.equal(detectComposioKeyMode('ck_sample123'), 'consumer-mcp');
  assert.equal(detectComposioKeyMode('ak_project456'), 'project-rest');
  assert.equal(detectComposioKeyMode('   '), 'unconfigured');
  assert.equal(detectComposioKeyMode(undefined), 'unconfigured');
});

test('validateComposioToolSlug permits valid tool slugs and blocks traversal', () => {
  assert.equal(validateComposioToolSlug('GMAIL_SEND_EMAIL'), 'GMAIL_SEND_EMAIL');
  assert.equal(validateComposioToolSlug('composio.search_tools'), 'composio.search_tools');
  assert.equal(validateComposioToolSlug('../admin'), null);
  assert.equal(validateComposioToolSlug('SLACK/POST'), null);
  assert.equal(validateComposioToolSlug('bad slug'), null);
  assert.equal(validateComposioToolSlug(42), null);
});

test('parseSseOrJsonRpcPayload handles JSON and SSE event streams', () => {
  const jsonObj = parseSseOrJsonRpcPayload('{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}');
  assert.deepEqual(jsonObj, { jsonrpc: '2.0', id: 1, result: { tools: [] } });

  const sseObj = parseSseOrJsonRpcPayload(
    'event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n'
  );
  assert.deepEqual(sseObj, { jsonrpc: '2.0', id: 2, result: { ok: true } });
});

test('normalizeComposioMcpTools and normalizeComposioRestTools map tools and toolkits', () => {
  const mcpTools = normalizeComposioMcpTools({
    result: {
      tools: [
        {
          name: 'SLACK_SEND_MESSAGE',
          description: 'Send a Slack channel message',
        },
        {
          name: 'GMAIL_FETCH_EMAILS',
          description: 'Fetch recent emails from Gmail',
        },
      ],
    },
  });
  assert.equal(mcpTools.length, 2);
  assert.equal(mcpTools[0].toolkit, 'Slack');
  assert.equal(mcpTools[1].toolkit, 'Gmail');
  assert.deepEqual(extractToolkitsFromTools(mcpTools), ['Slack', 'Gmail']);

  const restTools = normalizeComposioRestTools({
    items: [
      {
        slug: 'NOTION_SEARCH_PAGES',
        name: 'Search Notion Pages',
        description: 'Search pages in Notion',
        toolkit: { name: 'Notion' },
      },
    ],
  });
  assert.equal(restTools.length, 1);
  assert.equal(restTools[0].slug, 'NOTION_SEARCH_PAGES');
  assert.equal(restTools[0].toolkit, 'Notion');
  assert.equal(inferToolkitFromSlug('GOOGLEDRIVE_FIND_FILE'), 'Google Drive');
});

test('getToolkitForIntegration and pickToolForIntegration match read and write tools across apps', () => {
  assert.equal(getToolkitForIntegration('int-google-drive'), 'googledrive');
  assert.equal(getToolkitForIntegration('int-gmail'), 'gmail');
  assert.equal(getToolkitForIntegration('int-calendar'), 'googlecalendar');
  assert.equal(getToolkitForIntegration('int-slack'), 'slack');
  assert.equal(getToolkitForIntegration('int-notion'), 'notion');
  assert.equal(getToolkitForIntegration('int-unknown'), null);

  const sampleTools = [
    { slug: 'GMAIL_FETCH_EMAILS', name: 'Fetch Emails', description: '', toolkit: 'Gmail' },
    { slug: 'GMAIL_SEND_EMAIL', name: 'Send Email', description: '', toolkit: 'Gmail' },
    { slug: 'SLACK_LIST_CHANNELS', name: 'List Channels', description: '', toolkit: 'Slack' },
    { slug: 'SLACK_SEND_MESSAGE', name: 'Send Message', description: '', toolkit: 'Slack' },
    {
      slug: 'GOOGLECALENDAR_EVENTS_LIST',
      name: 'List Events',
      description: '',
      toolkit: 'Calendar',
    },
    {
      slug: 'GOOGLECALENDAR_CREATE_EVENT',
      name: 'Create Event',
      description: '',
      toolkit: 'Calendar',
    },
  ];

  assert.equal(pickToolForIntegration(sampleTools, 'int-gmail', 'read')?.slug, 'GMAIL_FETCH_EMAILS');
  assert.equal(pickToolForIntegration(sampleTools, 'int-gmail', 'write')?.slug, 'GMAIL_SEND_EMAIL');
  assert.equal(pickToolForIntegration(sampleTools, 'int-slack', 'read')?.slug, 'SLACK_LIST_CHANNELS');
  assert.equal(pickToolForIntegration(sampleTools, 'int-slack', 'write')?.slug, 'SLACK_SEND_MESSAGE');
  assert.equal(
    pickToolForIntegration(sampleTools, 'int-calendar', 'read')?.slug,
    'GOOGLECALENDAR_EVENTS_LIST'
  );
  assert.equal(
    pickToolForIntegration(sampleTools, 'int-calendar', 'write')?.slug,
    'GOOGLECALENDAR_CREATE_EVENT'
  );
});

test('extractSafeHttpUrlFromUnknown extracts https OAuth links and rejects unsafe schemes', () => {
  assert.equal(
    extractSafeHttpUrlFromUnknown({ redirect_url: 'javascript:alert(1)' }),
    null
  );
  assert.equal(
    extractSafeHttpUrlFromUnknown({ url: 'data:text/html,hi' }),
    null
  );
  assert.equal(
    extractSafeHttpUrlFromUnknown({
      result: { nested: [{ redirectUrl: 'https://connect.composio.dev/link/abc123' }] },
    }),
    'https://connect.composio.dev/link/abc123'
  );
});

test('normalizeComposioConnectedAccounts extracts toolkit slugs and active status', () => {
  const accounts = normalizeComposioConnectedAccounts({
    items: [
      { id: 'acc-1', toolkit: { slug: 'gmail' }, status: 'active' },
      { id: 'acc-2', appName: 'Slack', status: 'CONNECTED' },
      { id: '', toolkit: { slug: 'broken' }, status: 'ACTIVE' },
    ],
  });
  assert.deepEqual(accounts, [
    { id: 'acc-1', toolkit: 'gmail', status: 'ACTIVE' },
    { id: 'acc-2', toolkit: 'slack', status: 'CONNECTED' },
  ]);
});

test('extractConnectedToolkitsFromMcpTools parses connected apps from MCP tool description', () => {
  const connected = extractConnectedToolkitsFromMcpTools([
    {
      slug: 'COMPOSIO_SEARCH_TOOLS',
      name: 'Search Tools',
      description:
        'Summary\n- User has manually connected the apps: github, gmail, googlecalendar, googledocs, googledrive, youtube. Prefer these apps.',
      toolkit: 'Composio',
    },
  ]);
  assert.deepEqual(connected, [
    'github',
    'gmail',
    'googlecalendar',
    'googledocs',
    'googledrive',
    'youtube',
  ]);
});

test('parseMcpToolTextJson unwraps MCP content text JSON payloads', () => {
  const parsed = parseMcpToolTextJson({
    content: [{ type: 'text', text: '{"successful":true,"data":{"count":3}}' }],
  });
  assert.deepEqual(parsed, { successful: true, data: { count: 3 } });
});

test('buildComposioArgsFromSchema populates read limits and write recipient/message fields', () => {
  const readArgs = buildComposioArgsFromSchema(
    {
      properties: {
        max_results: { type: 'integer' },
        query: { type: 'string' },
        time_min: { type: 'string' },
        time_max: { type: 'string' },
      },
    },
    {},
    'invoices',
    'read'
  );
  assert.equal(readArgs.max_results, 5);
  assert.equal(readArgs.query, 'invoices');
  assert.ok(typeof readArgs.time_min === 'string');
  assert.ok(typeof readArgs.time_max === 'string');

  const writeArgs = buildComposioArgsFromSchema(
    {
      properties: {
        recipient_email: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
    },
    {},
    'Send update to alex@orbit.ai regarding Q2 roadmap',
    'write'
  );
  assert.equal(writeArgs.recipient_email, 'alex@orbit.ai');
  assert.equal(writeArgs.body, 'Send update to alex@orbit.ai regarding Q2 roadmap');
  assert.ok(typeof writeArgs.subject === 'string');
});

test('Google Docs integration picks markdown write tool, filters strict schema keys, and extracts doc URL & outcomes', () => {
  assert.equal(getToolkitForIntegration('int-google-docs'), 'googledocs');
  assert.equal(inferToolkitFromSlug('GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN'), 'Google Docs');

  const docsTools = [
    {
      slug: 'GOOGLEDOCS_SEARCH_DOCUMENTS',
      name: 'Search Documents',
      description: '',
      toolkit: 'Google Docs',
    },
    {
      slug: 'GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN',
      name: 'Create Document Markdown',
      description: '',
      toolkit: 'Google Docs',
    },
  ];
  assert.equal(
    pickToolForIntegration(docsTools, 'int-google-docs', 'read')?.slug,
    'GOOGLEDOCS_SEARCH_DOCUMENTS'
  );
  assert.equal(
    pickToolForIntegration(docsTools, 'int-google-docs', 'write')?.slug,
    'GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN'
  );

  const strictDocsArgs = buildComposioArgsFromSchema(
    {
      properties: {
        title: { type: 'string' },
        markdown_text: { type: 'string' },
      },
    },
    {
      title: 'My Dog Essay',
      markdown_text: '# My Dog\n\nLoyal friend.',
      extra_unsupported_field: 'should-be-filtered',
    },
    'fallback text',
    'write'
  );
  assert.deepEqual(strictDocsArgs, {
    title: 'My Dog Essay',
    markdown_text: '# My Dog\n\nLoyal friend.',
  });

  assert.equal(
    extractGoogleDocUrlFromResult({
      data: {
        results: [
          {
            response: {
              successful: true,
              data: { documentId: '1AbCdEfGhIjKlMnOpQrStUvWxYz1234' },
            },
          },
        ],
      },
    }),
    'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz1234/edit'
  );

  assert.deepEqual(
    extractMcpExecutionOutcome({
      data: {
        results: [
          {
            response: {
              successful: false,
              error: 'Missing required scope docs.write',
            },
          },
        ],
      },
    }),
    { ok: false, error: 'Missing required scope docs.write' }
  );
});


