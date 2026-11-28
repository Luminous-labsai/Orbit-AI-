import test from 'node:test';
import assert from 'node:assert/strict';
import { extractEmailsFromResult } from './emailFormatter';

test('extractEmailsFromResult parses Gmail API header payload format', () => {
  const mockGmailApiResponse = {
    response_data: {
      messages: [
        {
          id: 'msg-101',
          threadId: 'th-101',
          snippet: 'Please review the updated Q4 unit economics numbers before our board meeting.',
          payload: {
            headers: [
              { name: 'Subject', value: 'Q4 Board Deck & Financial Model' },
              { name: 'From', value: 'Sarah Chen <sarah@acme.corp>' },
              { name: 'Date', value: 'Today, 9:30 AM' },
              { name: 'To', value: 'jordan@orbit.local' },
            ],
          },
        },
        {
          id: 'msg-102',
          threadId: 'th-102',
          snippet: 'Your weekly security audit report has completed with 0 high-severity alerts.',
          payload: {
            headers: [
              { name: 'Subject', value: 'Weekly Security Compliance Digest' },
              { name: 'From', value: 'Security Bot <security@acme.corp>' },
              { name: 'Date', value: 'Yesterday, 4:15 PM' },
            ],
          },
        },
      ],
    },
  };

  const outcome = extractEmailsFromResult(mockGmailApiResponse);
  assert.equal(outcome.isEmailList, true);
  assert.equal(outcome.itemCount, 2);
  assert.equal(outcome.emails[0].subject, 'Q4 Board Deck & Financial Model');
  assert.equal(outcome.emails[0].from, 'Sarah Chen <sarah@acme.corp>');
  assert.equal(outcome.emails[0].date, 'Today, 9:30 AM');
  assert.ok(outcome.emails[0].snippet.includes('unit economics'));
  assert.equal(outcome.emails[1].subject, 'Weekly Security Compliance Digest');
});

test('extractEmailsFromResult parses simplified Composio email array', () => {
  const simplifiedPayload = {
    data: {
      emails: [
        {
          id: 'em-1',
          subject: 'Team sync moved to 3 PM',
          from: 'alex@company.com',
          date: 'Nov 28, 2026',
          snippet: 'Hey everyone, moving our standup by 30 mins.',
        },
      ],
    },
  };

  const outcome = extractEmailsFromResult(simplifiedPayload);
  assert.equal(outcome.isEmailList, true);
  assert.equal(outcome.itemCount, 1);
  assert.equal(outcome.emails[0].subject, 'Team sync moved to 3 PM');
  assert.equal(outcome.emails[0].from, 'alex@company.com');
});

test('extractEmailsFromResult parses Composio MCP MULTI_EXECUTE results wrapper & messageText fields', () => {
  const composioMcpMultiExec = {
    successful: true,
    data: {
      results: [
        {
          tool_slug: 'GMAIL_FETCH_EMAILS',
          response: {
            successful: true,
            data: {
              messages: [
                {
                  messageId: '19ab1234',
                  threadId: 'th-19ab',
                  sender: 'Maya Lin <maya@orbit.ai>',
                  recipient: 'jordan.diaz@orbit.ai',
                  subject: 'Q2 Budget Sign-Off &amp; Review',
                  messageText: 'Hi Jordan, I uploaded the finalized Q2 budget sheet.',
                  messageTimestamp: '2026-11-28T15:30:00Z',
                  labelIds: ['INBOX', 'UNREAD'],
                  preview: {
                    subject: 'Q2 Budget Sign-Off &amp; Review',
                    body: 'Hi Jordan, I uploaded the finalized Q2 budget sheet.',
                  },
                },
              ],
            },
          },
        },
      ],
    },
  };

  const outcome = extractEmailsFromResult(composioMcpMultiExec);
  assert.equal(outcome.isEmailList, true);
  assert.equal(outcome.itemCount, 1);
  assert.equal(outcome.emails[0].id, '19ab1234');
  assert.equal(outcome.emails[0].subject, 'Q2 Budget Sign-Off & Review');
  assert.equal(outcome.emails[0].from, 'Maya Lin <maya@orbit.ai>');
  assert.equal(outcome.emails[0].unread, true);
  assert.ok(outcome.emails[0].snippet.includes('finalized Q2 budget sheet'));
});

test('extractEmailsFromResult unwraps MCP content[0].text stringified JSON envelope', () => {
  const mcpEnvelope = {
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          data: {
            results: [
              {
                tool_slug: 'GMAIL_FETCH_EMAILS',
                response: {
                  data: {
                    messages: [
                      {
                        messageId: 'msg-env-1',
                        sender: 'ops@acme.com',
                        subject: 'Invoice #4021 Ready',
                        snippet: 'Your November invoice is attached.',
                      },
                    ],
                  },
                },
              },
            ],
          },
        }),
      },
    ],
  };

  const outcome = extractEmailsFromResult(mcpEnvelope);
  assert.equal(outcome.isEmailList, true);
  assert.equal(outcome.itemCount, 1);
  assert.equal(outcome.emails[0].subject, 'Invoice #4021 Ready');
  assert.equal(outcome.emails[0].from, 'ops@acme.com');
});

test('extractEmailsFromResult detects empty Gmail inbox container without falling back to raw JSON', () => {
  const emptyInbox = {
    data: {
      results: [
        {
          tool_slug: 'GMAIL_FETCH_EMAILS',
          response: {
            successful: true,
            data: {
              messages: [],
              resultSizeEstimate: 0,
            },
          },
        },
      ],
    },
  };

  const outcome = extractEmailsFromResult(emptyInbox);
  assert.equal(outcome.isEmailList, true);
  assert.equal(outcome.hasEmailContainer, true);
  assert.equal(outcome.itemCount, 0);
  assert.equal(outcome.emails.length, 0);
  assert.equal(outcome.summaryMessage, '0 emails found in inbox');
});

test('extractEmailsFromResult handles raw JSON string', () => {
  const jsonString = JSON.stringify({
    messages: [
      {
        subject: 'Contract signature requested',
        from: 'legal@partner.com',
        snippet: 'Please sign NDA via DocuSign.',
      },
    ],
  });

  const outcome = extractEmailsFromResult(jsonString);
  assert.equal(outcome.isEmailList, true);
  assert.equal(outcome.itemCount, 1);
  assert.equal(outcome.emails[0].subject, 'Contract signature requested');
});

test('extractEmailsFromResult returns empty for non-email payload', () => {
  const genericData = {
    status: 'ok',
    count: 42,
    details: 'System operation completed',
  };

  const outcome = extractEmailsFromResult(genericData);
  assert.equal(outcome.isEmailList, false);
  assert.equal(outcome.hasEmailContainer, false);
  assert.equal(outcome.itemCount, 0);
  assert.equal(outcome.emails.length, 0);
});
