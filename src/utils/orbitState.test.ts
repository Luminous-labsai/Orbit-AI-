import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_AUTOMATIONS,
  INITIAL_INTEGRATIONS,
  INITIAL_LIBRARY_FILES,
  INITIAL_SCHEDULES,
  INITIAL_TABS,
} from '../data/orbitSeed';
import {
  THEME_STORAGE_KEY,
  advanceTaskStep,
  applyThemePreference,
  buildTaskFromPrompt,
  createAutomationRule,
  createEmptyTabSession,
  createScheduleItem,
  filterAndSortIntegrations,
  filterLibraryFiles,
  generateTaskOutput,
  getProfileInitials,
  inferLibraryFileExtension,
  openOrAddWorkspaceTab,
  persistTheme,
  pruneExpiredWorkspaceData,
  readStoredTheme,
  toggleAutomationInList,
  toggleIntegrationInList,
  toggleScheduleInList,
} from './orbitState';

test('filterLibraryFiles filters by search query, extension, and sort order', () => {
  assert.equal(filterLibraryFiles(INITIAL_LIBRARY_FILES, '', 'All').length, 4);
  assert.equal(filterLibraryFiles(INITIAL_LIBRARY_FILES, 'pdf', 'All').length, 2);
  assert.equal(
    filterLibraryFiles(INITIAL_LIBRARY_FILES, 'roadmap', 'DOCX').length,
    1
  );
  assert.equal(
    filterLibraryFiles(INITIAL_LIBRARY_FILES, 'roadmap', 'PDF').length,
    0
  );
  const sorted = filterLibraryFiles(INITIAL_LIBRARY_FILES, '', 'All', 'name-asc');
  assert.equal(sorted[0].name, 'Brand guidelines.pdf');
  assert.equal(sorted[sorted.length - 1].name, 'Product roadmap.docx');
});

test('inferLibraryFileExtension identifies standard workspace file types', () => {
  assert.equal(inferLibraryFileExtension('Quarterly.PDF'), 'PDF');
  assert.equal(inferLibraryFileExtension('Spec.docx'), 'DOCX');
  assert.equal(inferLibraryFileExtension('Metrics.xlsx'), 'XLSX');
  assert.equal(inferLibraryFileExtension('Notes.txt'), 'Other');
});

test('filterAndSortIntegrations supports category filtering and sorting', () => {
  const comms = filterAndSortIntegrations(
    INITIAL_INTEGRATIONS,
    '',
    'Communication',
    'featured'
  );
  assert.deepEqual(
    comms.map((i) => i.name),
    ['Gmail', 'Slack']
  );

  const sortedAlpha = filterAndSortIntegrations(
    INITIAL_INTEGRATIONS,
    '',
    'All',
    'name-asc'
  );
  assert.equal(sortedAlpha[0].name, 'Calendar');

  const sortedStatus = filterAndSortIntegrations(
    INITIAL_INTEGRATIONS,
    '',
    'All',
    'status'
  );
  assert.equal(sortedStatus[0].connected, true);
});

test('toggleScheduleInList and createScheduleItem update schedules cleanly', () => {
  const toggled = toggleScheduleInList(INITIAL_SCHEDULES, 'sched-weekly-research');
  assert.equal(toggled[0].enabled, false);

  const created = createScheduleItem('Daily standup brief', 'Weekdays, 8:45 AM', 'mail');
  assert.equal(created.title, 'Daily standup brief');
  assert.equal(created.enabled, true);
  assert.throws(() => createScheduleItem('  ', 'Every day', 'doc'));
});

test('toggleAutomationInList and createAutomationRule validate and toggle rules', () => {
  const toggled = toggleAutomationInList(INITIAL_AUTOMATIONS, 'auto-2');
  assert.equal(toggled[1].enabled, true);

  const rule = createAutomationRule('When an invoice arrives', 'extract totals');
  assert.equal(rule.trigger, 'When an invoice arrives');
  assert.equal(rule.action, 'extract totals');
  assert.throws(() => createAutomationRule('', 'summarize it'));
});

test('toggleIntegrationInList updates oauth and toggle integration status', () => {
  const updatedGmail = toggleIntegrationInList(INITIAL_INTEGRATIONS, 'int-gmail');
  const gmail = updatedGmail.find((i) => i.id === 'int-gmail');
  assert.equal(gmail?.connected, true);
  assert.equal(gmail?.lastSynced, 'Synced just now');

  const updatedWeb = toggleIntegrationInList(INITIAL_INTEGRATIONS, 'int-web-search');
  const web = updatedWeb.find((i) => i.id === 'int-web-search');
  assert.equal(web?.connected, false);
  assert.equal(web?.permissionText, 'Status: Disabled');
});

test('buildTaskFromPrompt and advanceTaskStep progress task state accurately', () => {
  assert.throws(() => buildTaskFromPrompt('   ', []));
  const { recentTask, activeTask } = buildTaskFromPrompt(
    'Prepare Q3 pricing comparison across three competitors',
    ['Pricing.xlsx', 'Notes.pdf']
  );
  assert.equal(activeTask.sourcesCount, 2);
  assert.equal(activeTask.steps.length, 3);
  assert.equal(recentTask.status, 'In progress');
  assert.ok(recentTask.outputSummary);

  const stage3 = advanceTaskStep(activeTask, 3);
  assert.equal(stage3.steps[2].status, 'completed');
  assert.equal(stage3.steps[2].subSteps?.[2].status, 'completed');
});

test('generateTaskOutput formats highlights and citations', () => {
  const out = generateTaskOutput('Audit Q2 goals', ['Roadmap.docx']);
  assert.equal(out.outputSources[0], 'Roadmap.docx');
  assert.equal(out.outputHighlights.length, 3);
});

test('openOrAddWorkspaceTab updates active tab view and label', () => {
  const singleResult = openOrAddWorkspaceTab(INITIAL_TABS, 'tab-orbit-main', 'library');
  assert.equal(singleResult.tabs[0].view, 'library');
  assert.equal(singleResult.tabs[0].title, 'Orbit');

  const multiTabs = [
    ...INITIAL_TABS,
    { id: 'tab-2', title: 'Orbit', view: 'tasks' as const },
  ];
  const multiResult = openOrAddWorkspaceTab(multiTabs, 'tab-2', 'library');
  assert.equal(multiResult.tabs[1].title, 'Library');
});

test('readStoredTheme, persistTheme, and applyThemePreference manage dark mode state', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  assert.equal(readStoredTheme(mockStorage), 'light');
  persistTheme('dark', mockStorage);
  assert.equal(store.get(THEME_STORAGE_KEY), 'dark');
  assert.equal(readStoredTheme(mockStorage), 'dark');

  const classes = new Set<string>();
  const mockRoot = {
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
    },
    dataset: {} as Record<string, string>,
    style: { colorScheme: '' },
  } as unknown as HTMLElement;

  applyThemePreference('dark', mockRoot);
  assert.equal(classes.has('dark'), true);
  assert.equal(mockRoot.dataset.theme, 'dark');
  assert.equal(mockRoot.style.colorScheme, 'dark');

  applyThemePreference('light', mockRoot);
  assert.equal(classes.has('dark'), false);
  assert.equal(mockRoot.dataset.theme, 'light');
  assert.equal(mockRoot.style.colorScheme, 'light');
});

test('getProfileInitials computes initials cleanly across name formats', () => {
  assert.equal(getProfileInitials('Jordan Diaz'), 'JD');
  assert.equal(getProfileInitials('Alex Rivera'), 'AR');
  assert.equal(getProfileInitials('Maya'), 'MA');
  assert.equal(getProfileInitials('   '), 'OM');
});

test('createEmptyTabSession returns isolated clean session state', () => {
  const s1 = createEmptyTabSession('research');
  const s2 = createEmptyTabSession('agent');

  assert.equal(s1.agentMode, 'research');
  assert.equal(s1.messages.length, 0);
  assert.equal(s1.activeTask?.id, 'active-idle');
  assert.equal(s1.activeArtifact, null);
  assert.equal(s1.rightPaneMode, 'activity');

  s1.attachedFiles.push('a.pdf');
  assert.equal(s2.attachedFiles.length, 0);
  assert.equal(s2.agentMode, 'agent');
});

test('pruneExpiredWorkspaceData enforces retention windows across tasks and notifications', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  const tasks = [
    {
      id: 't-fresh',
      title: 'Fresh task',
      prompt: 'hi',
      updatedAt: 'Today, 10:00 AM',
      createdAtIso: '2026-11-29T10:00:00Z',
      status: 'Completed' as const,
    },
    {
      id: 't-45d',
      title: '45 days old',
      prompt: 'old',
      updatedAt: 'Oct 15, 2026',
      createdAtIso: '2026-10-15T10:00:00Z',
      status: 'Completed' as const,
    },
    {
      id: 't-200d',
      title: '200 days old',
      prompt: 'older',
      updatedAt: 'May 10, 2026',
      createdAtIso: '2026-05-10T10:00:00Z',
      status: 'Completed' as const,
    },
  ];
  const notifications = [
    {
      id: 'n-fresh',
      title: 'Fresh alert',
      time: 'Just now',
      timestampIso: '2026-11-29T11:55:00Z',
      unread: true,
    },
    {
      id: 'n-45d',
      title: 'Old alert',
      time: 'Oct 15, 2026',
      unread: false,
    },
  ];

  const pruned30 = pruneExpiredWorkspaceData({
    recentTasks: tasks,
    notifications,
    retention: '30 days',
    now,
  });
  assert.deepEqual(
    pruned30.recentTasks.map((t) => t.id),
    ['t-fresh']
  );
  assert.equal(pruned30.prunedTasksCount, 2);
  assert.deepEqual(
    pruned30.notifications.map((n) => n.id),
    ['n-fresh']
  );
  assert.equal(pruned30.prunedNotificationsCount, 1);

  const pruned90 = pruneExpiredWorkspaceData({
    recentTasks: tasks,
    notifications,
    retention: '90 days',
    now,
  });
  assert.deepEqual(
    pruned90.recentTasks.map((t) => t.id),
    ['t-fresh', 't-45d']
  );

  const forever = pruneExpiredWorkspaceData({
    recentTasks: tasks,
    notifications,
    retention: 'Forever',
    now,
  });
  assert.equal(forever.recentTasks.length, 3);
  assert.equal(forever.notifications.length, 2);
});
