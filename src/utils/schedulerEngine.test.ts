import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextRunAt,
  formatNextRunLabel,
  inferAutomationEventType,
  isMeetingEndedPrompt,
  isScheduleDue,
  matchAutomationsForEvent,
  normalizeScheduleItem,
  reconcileSchedules,
  validateScheduleCadence,
} from './schedulerEngine.ts';
import type { AutomationRule, ScheduleItem } from '../types/orbit.ts';

test('computeNextRunAt parses interval cadences cleanly', () => {
  const now = new Date('2026-11-29T10:00:00.000Z');

  const sec30 = computeNextRunAt('Every 30 seconds', now);
  assert.ok(sec30);
  assert.equal(sec30.getTime() - now.getTime(), 30_000);

  const min1 = computeNextRunAt('Every 1 minute', now);
  assert.ok(min1);
  assert.equal(min1.getTime() - now.getTime(), 60_000);

  const min5 = computeNextRunAt('Every 5 minutes', now);
  assert.ok(min5);
  assert.equal(min5.getTime() - now.getTime(), 300_000);

  const hourly = computeNextRunAt('Hourly', now);
  assert.ok(hourly);
  assert.equal(hourly.getTime() - now.getTime(), 3_600_000);

  assert.equal(computeNextRunAt('Manual / On demand', now), null);
});

test('computeNextRunAt parses weekday, daily, and monthly cadences', () => {
  // Sunday Nov 29, 2026 10:00 AM local
  const sunMorning = new Date(2026, 10, 29, 10, 0, 0, 0);

  const mon9am = computeNextRunAt('Every Monday, 9:00 AM', sunMorning);
  assert.ok(mon9am);
  assert.equal(mon9am.getDay(), 1);
  assert.equal(mon9am.getDate(), 30);
  assert.equal(mon9am.getHours(), 9);
  assert.equal(mon9am.getMinutes(), 0);

  const monthly = computeNextRunAt('First day of month, 10:00 AM', sunMorning);
  assert.ok(monthly);
  assert.equal(monthly.getMonth(), 11); // December
  assert.equal(monthly.getDate(), 1);
  assert.equal(monthly.getHours(), 10);

  const dailySameDay = computeNextRunAt('Every day, 2:30 PM', sunMorning);
  assert.ok(dailySameDay);
  assert.equal(dailySameDay.getDate(), 29);
  assert.equal(dailySameDay.getHours(), 14);
  assert.equal(dailySameDay.getMinutes(), 30);
});

test('isScheduleDue detects due enabled schedules and skips disabled or manual ones', () => {
  const now = new Date('2026-11-29T10:05:00.000Z');

  assert.equal(
    isScheduleDue(
      {
        enabled: true,
        cadence: 'Every 1 minute',
        nextRunAt: '2026-11-29T10:04:00.000Z',
      },
      now
    ),
    true
  );

  assert.equal(
    isScheduleDue(
      {
        enabled: false,
        cadence: 'Every 1 minute',
        nextRunAt: '2026-11-29T10:04:00.000Z',
      },
      now
    ),
    false
  );

  assert.equal(
    isScheduleDue(
      {
        enabled: true,
        cadence: 'Every 1 minute',
        nextRunAt: '2026-11-29T10:06:00.000Z',
      },
      now
    ),
    false
  );

  assert.equal(
    isScheduleDue(
      {
        enabled: true,
        cadence: 'On demand',
        nextRunAt: '2026-11-29T10:04:00.000Z',
      },
      now
    ),
    false
  );
});

test('formatNextRunLabel formats short countdowns and dates accurately', () => {
  const now = new Date(2026, 10, 29, 10, 0, 0, 0);
  assert.equal(
    formatNextRunLabel(new Date(now.getTime() + 45_000), 'Every 1 minute', now),
    'Next: in 45s'
  );
  assert.equal(
    formatNextRunLabel(new Date(now.getTime() + 12 * 60_000), 'Every 15 minutes', now),
    'Next: in 12m'
  );
  assert.equal(formatNextRunLabel(null, 'Manual', now), 'On demand');
});

test('reconcileSchedules preserves newer server background runs while keeping client toggles', () => {
  const now = new Date('2026-11-29T10:05:00.000Z');
  const existingOnServer: ScheduleItem[] = [
    {
      id: 'sched-1',
      title: 'Pulse check',
      cadence: 'Every 1 minute',
      nextRun: 'Next: in 1m',
      nextRunAt: '2026-11-29T10:06:00.000Z',
      enabled: true,
      iconType: 'doc',
      lastRunAt: 'Nov 29, 10:05 AM',
      lastRunAtIso: '2026-11-29T10:05:00.000Z',
      lastSummary: 'Fresh background digest',
    },
  ];
  const staleFromClient: ScheduleItem[] = [
    {
      id: 'sched-1',
      title: 'Pulse check',
      cadence: 'Every 1 minute',
      nextRun: 'Next: in 1m',
      nextRunAt: '2026-11-29T10:04:00.000Z',
      enabled: false, // user paused it on client
      iconType: 'doc',
    },
  ];

  const reconciled = reconcileSchedules(staleFromClient, existingOnServer, now);
  assert.equal(reconciled.length, 1);
  assert.equal(reconciled[0].enabled, false);
  assert.equal(reconciled[0].lastSummary, 'Fresh background digest');
  assert.equal(reconciled[0].nextRunAt, '2026-11-29T10:06:00.000Z');
});

test('matchAutomationsForEvent returns ALL matching enabled rules across event types', () => {
  const rules: AutomationRule[] = [
    {
      id: 'a1',
      trigger: 'When a file is added',
      action: 'summarize it',
      enabled: true,
      runCount: 1,
    },
    {
      id: 'a2',
      trigger: 'When a new document is uploaded',
      action: 'extract key risks',
      enabled: true,
      runCount: 0,
    },
    {
      id: 'a3',
      trigger: 'When a file is added',
      action: 'disabled rule',
      enabled: false,
      runCount: 0,
    },
    {
      id: 'a4',
      trigger: 'When a task is shared',
      action: 'tag workspace owners',
      enabled: true,
      runCount: 2,
    },
    {
      id: 'a5',
      trigger: 'When a meeting ends',
      action: 'draft follow-up notes',
      enabled: true,
      runCount: 4,
    },
    {
      id: 'a6',
      trigger: 'When a task is completed',
      action: 'log executive takeaway',
      enabled: true,
      runCount: 0,
    },
  ];

  const fileMatches = matchAutomationsForEvent(rules, 'file_added');
  assert.deepEqual(
    fileMatches.map((r) => r.id),
    ['a1', 'a2']
  );

  const shareMatches = matchAutomationsForEvent(rules, 'task_shared');
  assert.deepEqual(
    shareMatches.map((r) => r.id),
    ['a4']
  );

  const meetingMatches = matchAutomationsForEvent(rules, 'meeting_ended');
  assert.deepEqual(
    meetingMatches.map((r) => r.id),
    ['a5']
  );

  const completedMatches = matchAutomationsForEvent(rules, 'task_completed');
  assert.deepEqual(
    completedMatches.map((r) => r.id),
    ['a6']
  );

  assert.equal(inferAutomationEventType('When a report is exported externally'), 'task_shared');
  assert.equal(isMeetingEndedPrompt('Draft action items after the meeting ended'), true);
  assert.equal(isMeetingEndedPrompt('Compare React and Vue bundle sizes'), false);
});

test('normalizeScheduleItem assigns nextRunAt when missing', () => {
  const now = new Date('2026-11-29T10:00:00.000Z');
  const item = normalizeScheduleItem(
    {
      id: 's1',
      title: 'Digest',
      cadence: 'Every 5 minutes',
      nextRun: 'Next: 5 minutes',
      enabled: true,
      iconType: 'doc',
    },
    now
  );
  assert.equal(item.nextRunAt, '2026-11-29T10:05:00.000Z');
  assert.equal(item.nextRun, 'Next: in 5m');
});

test('validateScheduleCadence rejects nonsensical cadences while accepting valid schedules', () => {
  assert.equal(validateScheduleCadence('Every banana').valid, false);
  assert.equal(validateScheduleCadence('   ').valid, false);
  assert.equal(validateScheduleCadence('Every Monday, 9:00 AM').valid, true);
  assert.equal(validateScheduleCadence('Weekdays, 8:45 AM').valid, true);
  assert.equal(validateScheduleCadence('Every 15 minutes').valid, true);
  assert.equal(validateScheduleCadence('Manual / On demand').valid, true);
  assert.equal(validateScheduleCadence('Daily at 14:30').valid, true);
});

