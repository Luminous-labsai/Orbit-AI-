import test from 'node:test';
import assert from 'node:assert/strict';
import { BackgroundScheduler } from './backgroundScheduler.ts';

test('BackgroundScheduler executes due enabled schedules automatically on tick and rolls over nextRunAt', async () => {
  const pastDue = new Date(Date.now() - 10_000).toISOString();
  const scheduler = new BackgroundScheduler({
    stateFilePath: null,
    initialSchedules: [
      {
        id: 'sched-due',
        title: 'Minute pulse',
        cadence: 'Every 1 minute',
        nextRun: 'Next: Due now',
        nextRunAt: pastDue,
        enabled: true,
        iconType: 'doc',
        prompt: 'Summarize recent updates.',
      },
      {
        id: 'sched-disabled',
        title: 'Paused digest',
        cadence: 'Every 1 minute',
        nextRun: 'Next: Due now',
        nextRunAt: pastDue,
        enabled: false,
        iconType: 'mail',
      },
    ],
    initialFiles: [
      {
        name: 'Product roadmap.docx',
        summary: 'Q2 milestone checklist and engineering handoff notes.',
      },
    ],
  });

  const now = new Date();
  const executed = await scheduler.tick(now);
  assert.equal(executed.length, 1);
  assert.equal(executed[0].ok, true);
  assert.match(executed[0].summary, /Minute pulse/);

  const snapshot = scheduler.getSnapshot(now);
  const dueSchedule = snapshot.schedules.find((s) => s.id === 'sched-due');
  assert.ok(dueSchedule);
  assert.ok(dueSchedule.lastRunAtIso);
  assert.ok(dueSchedule.lastSummary);
  assert.ok(dueSchedule.nextRunAt && Date.parse(dueSchedule.nextRunAt) > now.getTime());

  // Second tick immediately afterward should not double-run
  const secondTick = await scheduler.tick(now);
  assert.equal(secondTick.length, 0);

  assert.equal(snapshot.runHistory.length, 1);
  assert.equal(snapshot.runHistory[0].kind, 'schedule');
  assert.equal(snapshot.runHistory[0].eventType, 'scheduled');
});

test('BackgroundScheduler executes ALL matching enabled rules for an automation event', async () => {
  const scheduler = new BackgroundScheduler({
    stateFilePath: null,
    initialAutomations: [
      {
        id: 'auto-1',
        trigger: 'When a file is added',
        action: 'summarize it',
        enabled: true,
        runCount: 0,
      },
      {
        id: 'auto-2',
        trigger: 'When a file is uploaded',
        action: 'extract owner action items',
        enabled: true,
        runCount: 2,
      },
      {
        id: 'auto-3',
        trigger: 'When a task is shared',
        action: 'tag workspace owners',
        enabled: true,
        runCount: 0,
      },
      {
        id: 'auto-4',
        trigger: 'When a meeting ends',
        action: 'draft follow-up notes',
        enabled: true,
        runCount: 0,
      },
    ],
  });

  const fileRes = await scheduler.executeEventAutomations({
    eventType: 'file_added',
    context: {
      fileName: 'Q4-launch.md',
      fileContent: 'Target launch window is Dec 14 with Alice and Bob owning QA.',
    },
  });
  assert.equal(fileRes.matchedCount, 2);
  assert.equal(fileRes.results.length, 2);
  assert.deepEqual(
    fileRes.results.map((r) => r.ruleId),
    ['auto-1', 'auto-2']
  );

  const shareRes = await scheduler.executeEventAutomations({
    eventType: 'task_shared',
    context: {
      taskTitle: 'Q4 Launch Plan',
      sharedTarget: 'Google Docs',
    },
  });
  assert.equal(shareRes.matchedCount, 1);
  assert.match(shareRes.results[0].summary, /Q4 Launch Plan/);

  const meetingRes = await scheduler.executeEventAutomations({
    eventType: 'meeting_ended',
    context: {
      meetingTitle: 'Weekly Product Sync',
      meetingNotes: 'Decided to ship v2 scheduler today.',
    },
  });
  assert.equal(meetingRes.matchedCount, 1);
  assert.match(meetingRes.results[0].summary, /Weekly Product Sync/);

  const snap = scheduler.getSnapshot();
  assert.equal(snap.automations.find((a) => a.id === 'auto-1')?.runCount, 1);
  assert.equal(snap.automations.find((a) => a.id === 'auto-2')?.runCount, 3);
  assert.equal(snap.automations.find((a) => a.id === 'auto-3')?.runCount, 1);
  assert.equal(snap.automations.find((a) => a.id === 'auto-4')?.runCount, 1);
  assert.equal(snap.runHistory.length, 4);

  const resetSnap = scheduler.resetState();
  assert.equal(resetSnap.runHistory.length, 0);
  assert.equal(resetSnap.automations.find((a) => a.id === 'auto-1')?.runCount, 0);
  assert.equal(resetSnap.automations.find((a) => a.id === 'auto-2')?.runCount, 2);
});

