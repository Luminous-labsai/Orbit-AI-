import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_AUTOMATIONS,
  INITIAL_INTEGRATIONS,
  INITIAL_LIBRARY_FILES,
  INITIAL_SCHEDULES,
  INITIAL_SKILLS,
  INITIAL_TABS,
} from '../data/orbitSeed';
import {
  THEME_STORAGE_KEY,
  advanceTaskStep,
  applyThemePreference,
  buildTaskFromPrompt,
  classifyLibraryFileCategory,
  composePromptWithActiveSkill,
  createAutomationRule,
  createEmptyTabSession,
  createScheduleItem,
  createWorkspaceSkill,
  filterAndSortIntegrations,
  filterLibraryFiles,
  filterLibraryFilesByCategory,
  filterWorkspaceSkills,
  finalizeInterruptedSessionMessages,
  findTabIdsWithActiveTask,
  generateTaskOutput,
  groupLibraryFilesByDate,
  getProfileInitials,
  hasBlockedDragMime,
  inferLibraryFileExtension,
  isDuplicateAutomationPair,
  isDuplicateScheduleTitle,
  isValidWorkspaceTimezone,
  openOrAddWorkspaceTab,
  persistTheme,
  pruneExpiredWorkspaceData,
  readStoredTheme,
  renameLibraryFile,
  renameWorkspaceTab,
  resolveInitialLaunchTabs,
  resolveTabForRecentTask,
  resolveToastVariant,
  toggleAutomationInList,
  toggleIntegrationInList,
  toggleScheduleInList,
  toggleSkillAddedInList,
  updateAutomationRule,
  updateScheduleItem,
  validateProfileSettings,
  validateTaskPrompt,
  validateWorkspaceUploadFiles,
} from './orbitState';

test('filterLibraryFiles filters by search query, extension, and sort order', () => {
  assert.equal(filterLibraryFiles(INITIAL_LIBRARY_FILES, '', 'All').length, 5);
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

  const newest = filterLibraryFiles(INITIAL_LIBRARY_FILES, '', 'All', 'date-desc');
  assert.deepEqual(
    newest.map((f) => f.name),
    [
      'Orbit Design Token Card.svg',
      'Market research.xlsx',
      'Customer interview notes.pdf',
      'Product roadmap.docx',
      'Brand guidelines.pdf',
    ]
  );
});

test('classifyLibraryFileCategory and groupLibraryFilesByDate organize Library items cleanly', () => {
  assert.equal(classifyLibraryFileCategory(INITIAL_LIBRARY_FILES[0]), 'Text & PDF');
  assert.equal(classifyLibraryFileCategory(INITIAL_LIBRARY_FILES[3]), 'Spreadsheets');
  assert.equal(classifyLibraryFileCategory(INITIAL_LIBRARY_FILES[4]), 'Images');
  assert.equal(
    classifyLibraryFileCategory({
      name: 'launch_teaser.mp4',
      typeLabel: 'Video file',
      extension: 'Other',
    }),
    'Videos'
  );
  assert.equal(
    classifyLibraryFileCategory({
      name: 'LandingPage (Canvas).html',
      typeLabel: 'HTML page',
      extension: 'Other',
    }),
    'Websites'
  );
  assert.equal(
    classifyLibraryFileCategory({
      name: 'Q3 Board Deck (Canvas).md',
      typeLabel: 'Slide deck',
      extension: 'Other',
    }),
    'Slides'
  );

  const spreadsheets = filterLibraryFilesByCategory(
    INITIAL_LIBRARY_FILES,
    '',
    'Spreadsheets',
    'All',
    'date-desc'
  );
  assert.equal(spreadsheets.length, 1);
  assert.equal(spreadsheets[0].name, 'Market research.xlsx');

  const nowMs = Date.parse('2026-11-28T14:00:00Z');
  const groups = groupLibraryFilesByDate(
    [
      {
        ...INITIAL_LIBRARY_FILES[0],
        addedAtIso: '2026-11-28T09:15:00Z',
      },
      {
        ...INITIAL_LIBRARY_FILES[1],
        addedAtIso: '2026-11-26T16:30:00Z',
      },
    ],
    nowMs
  );
  assert.equal(groups.length, 2);
  assert.equal(groups[0].label, 'Today');
  assert.equal(groups[1].label, '26 Nov');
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

test('openOrAddWorkspaceTab updates active tab view and label while honoring customTitle', () => {
  const singleResult = openOrAddWorkspaceTab(INITIAL_TABS, 'tab-orbit-main', 'library');
  assert.equal(singleResult.tabs[0].view, 'library');
  assert.equal(singleResult.tabs[0].title, 'Orbit');

  const multiTabs = [
    ...INITIAL_TABS,
    { id: 'tab-2', title: 'Orbit', view: 'tasks' as const },
  ];
  const multiResult = openOrAddWorkspaceTab(multiTabs, 'tab-2', 'library');
  assert.equal(multiResult.tabs[1].title, 'Library');

  const restoredTasksTitle = openOrAddWorkspaceTab(
    multiResult.tabs,
    'tab-2',
    'tasks',
    'CarbonTrack AI Executive Strategy Brief'
  );
  assert.equal(restoredTasksTitle.tabs[1].view, 'tasks');
  assert.equal(restoredTasksTitle.tabs[1].title, 'CarbonTrack AI Executi…');

  const customRenamed = renameWorkspaceTab(multiResult.tabs, 'tab-2', 'Q2 Launch Prep');
  assert.equal(customRenamed[1].customTitle, 'Q2 Launch Prep');
  const navigatedCustom = openOrAddWorkspaceTab(customRenamed, 'tab-2', 'automations');
  assert.equal(navigatedCustom.tabs[1].title, 'Q2 Launch Prep');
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
  assert.equal(getProfileInitials('   '), 'WM');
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

test('validateTaskPrompt enforces non-empty and 40,000-char ceiling', () => {
  assert.equal(validateTaskPrompt('   ').valid, false);
  assert.equal(validateTaskPrompt('Summarize roadmap').valid, true);
  assert.equal(validateTaskPrompt('a'.repeat(40_000)).valid, true);
  const over = validateTaskPrompt('a'.repeat(40_005));
  assert.equal(over.valid, false);
  assert.match(over.error || '', /40,000/);
});

test('validateWorkspaceUploadFiles rejects executable binaries and 0-byte empty files while allowing documents', () => {
  const result = validateWorkspaceUploadFiles([
    { name: 'payload.exe', type: 'application/x-msdownload', size: 1024 },
    { name: 'installer.msi', type: '', size: 2048 },
    { name: 'empty.txt', type: 'text/plain', size: 0 },
    { name: 'notes.md', type: 'text/markdown', size: 512 },
    { name: 'script.ts', type: 'text/plain', size: 256 },
  ]);
  assert.deepEqual(
    result.accepted.map((f) => f.name),
    ['notes.md', 'script.ts']
  );
  assert.deepEqual(
    result.rejected.map((r) => r.name),
    ['payload.exe', 'installer.msi', 'empty.txt']
  );
  assert.equal(
    hasBlockedDragMime([{ kind: 'file', type: 'application/x-msdownload' }]),
    true
  );
  assert.equal(
    hasBlockedDragMime([{ kind: 'file', type: 'application/pdf' }]),
    false
  );
});

test('resolveToastVariant distinguishes errors, warnings, and successes', () => {
  assert.equal(resolveToastVariant('Composio sync failed', 'HTTP 502'), 'error');
  assert.equal(resolveToastVariant('Unsupported file blocked', 'payload.exe'), 'error');
  assert.equal(resolveToastVariant('Saved artifact to Library'), 'success');
  assert.equal(resolveToastVariant('Voice input ended', 'No speech'), 'warning');
  assert.equal(resolveToastVariant('Custom', undefined, 'error'), 'error');
});

test('finalizeInterruptedSessionMessages and findTabIdsWithActiveTask clean up aborted/deleted runs', () => {
  const cleaned = finalizeInterruptedSessionMessages([
    { id: 'u1', role: 'user', content: 'Hi', timestamp: 'Now' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Running live Gemini execution...',
      timestamp: 'Now',
      isStreaming: true,
      reasoningSteps: [{ id: 's1', label: 'Search', status: 'running' }],
    },
  ]);
  assert.equal(cleaned[1].isStreaming, false);
  assert.equal(cleaned[1].content, 'Run stopped before completion.');
  assert.equal(cleaned[1].reasoningSteps?.[0].status, 'skipped');

  const tabs = {
    'tab-1': { ...createEmptyTabSession(), activeRecentTaskId: 'task-123' },
    'tab-2': { ...createEmptyTabSession(), activeRecentTaskId: 'task-other' },
  };
  assert.deepEqual(findTabIdsWithActiveTask(tabs, 'task-123'), ['tab-1']);
});

test('validateProfileSettings rejects invalid timezones and blank roles', () => {
  assert.equal(isValidWorkspaceTimezone('America/Los_Angeles'), true);
  assert.equal(isValidWorkspaceTimezone('(UTC-08:00) Pacific Time'), true);
  assert.equal(isValidWorkspaceTimezone('not-a-valid-timezone-123'), false);

  const badTz = validateProfileSettings({
    fullName: 'Jordan Diaz',
    email: 'jordan@orbit.ai',
    role: 'Product Lead',
    timezone: 'not-a-valid-timezone-123',
  });
  assert.equal(badTz.valid, false);

  const blankRole = validateProfileSettings({
    fullName: 'Jordan Diaz',
    email: 'jordan@orbit.ai',
    role: '   ',
    timezone: 'UTC',
  });
  assert.equal(blankRole.valid, false);

  const ok = validateProfileSettings({
    fullName: 'Jordan Diaz',
    email: 'jordan@orbit.ai',
    role: 'Product Lead',
    timezone: 'America/New_York',
  });
  assert.equal(ok.valid, true);
});

test('schedule and automation edit + duplicate validation helpers and library file rename work accurately', () => {
  assert.equal(isDuplicateScheduleTitle(INITIAL_SCHEDULES, INITIAL_SCHEDULES[0].title.toLowerCase()), true);
  assert.equal(
    isDuplicateScheduleTitle(
      INITIAL_SCHEDULES,
      INITIAL_SCHEDULES[0].title.toLowerCase(),
      INITIAL_SCHEDULES[0].id
    ),
    false
  );
  const editedScheds = updateScheduleItem(INITIAL_SCHEDULES, INITIAL_SCHEDULES[0].id, {
    title: 'Updated Weekly Digest',
    cadence: 'Fridays, 9:00 AM',
    iconType: 'mail',
    prompt: 'Summarize launch metrics',
  });
  assert.equal(editedScheds[0].title, 'Updated Weekly Digest');
  assert.equal(editedScheds[0].iconType, 'mail');

  assert.equal(
    isDuplicateAutomationPair(
      INITIAL_AUTOMATIONS,
      INITIAL_AUTOMATIONS[0].trigger,
      INITIAL_AUTOMATIONS[0].action
    ),
    true
  );
  const editedAutos = updateAutomationRule(INITIAL_AUTOMATIONS, INITIAL_AUTOMATIONS[0].id, {
    trigger: 'When a meeting ends',
    action: 'extract action items',
  });
  assert.equal(editedAutos[0].trigger, 'When a meeting ends');

  const renameDup = renameLibraryFile(
    INITIAL_LIBRARY_FILES,
    INITIAL_LIBRARY_FILES[0].id,
    INITIAL_LIBRARY_FILES[1].name
  );
  assert.equal(renameDup.ok, false);
  const renameOk = renameLibraryFile(INITIAL_LIBRARY_FILES, INITIAL_LIBRARY_FILES[0].id, 'Q3 Roadmap.csv');
  assert.equal(renameOk.ok, true);
  if (renameOk.ok) {
    assert.equal(renameOk.renamedFile.extension, 'XLSX');
    assert.equal(renameOk.renamedFile.name, 'Q3 Roadmap.csv');
  }
});

test('resolveInitialLaunchTabs honors defaultView on untouched reload and resolveTabForRecentTask prevents tab duplication', () => {
  const emptySessions = {
    'tab-orbit-main': createEmptyTabSession('agent'),
  };
  const launched = resolveInitialLaunchTabs(INITIAL_TABS, emptySessions, 'automations');
  assert.equal(launched[0].view, 'automations');

  const dirtySessions = {
    'tab-orbit-main': {
      ...createEmptyTabSession('agent'),
      promptValue: 'Draft launch',
      sessionDirty: true,
    },
  };
  const kept = resolveInitialLaunchTabs(INITIAL_TABS, dirtySessions, 'automations');
  assert.equal(kept[0].view, 'tasks');

  const multiTabs = [
    { id: 'tab-1', title: 'Task One', view: 'tasks' as const },
    { id: 'tab-2', title: 'Task Two', view: 'tasks' as const },
  ];
  const multiSessions = {
    'tab-1': { ...createEmptyTabSession(), activeRecentTaskId: 'task-a', sessionDirty: true },
    'tab-2': { ...createEmptyTabSession(), activeRecentTaskId: 'task-b', sessionDirty: true },
  };
  assert.deepEqual(
    resolveTabForRecentTask({
      tabs: multiTabs,
      activeTabId: 'tab-2',
      sessionsByTabId: multiSessions,
      taskId: 'task-a',
    }),
    { action: 'focus', tabId: 'tab-1' }
  );
  assert.deepEqual(
    resolveTabForRecentTask({
      tabs: multiTabs,
      activeTabId: 'tab-2',
      sessionsByTabId: multiSessions,
      taskId: 'task-c',
    }),
    { action: 'open-new' }
  );
});

test('workspace skill helpers filter, toggle, create, and compose skill prompts cleanly', () => {
  const all = INITIAL_SKILLS;
  assert.ok(all.length >= 5);
  assert.equal(filterWorkspaceSkills(all, 'spreadsheet').length, 1);
  assert.equal(filterWorkspaceSkills(all, '', 'Engineering').length, 1);
  assert.equal(filterWorkspaceSkills(all, '', 'All', true).every((s) => s.added), true);

  const toggled = toggleSkillAddedInList(all, 'skill-comms-draft');
  assert.equal(toggled.find((s) => s.id === 'skill-comms-draft')?.added, true);

  assert.throws(() =>
    createWorkspaceSkill({
      name: '  ',
      description: 'Desc',
      category: 'Data',
      promptTemplate: 'Analyze data',
    })
  );

  const created = createWorkspaceSkill({
    name: 'SQL Schema Reviewer',
    description: 'Check foreign keys and indexes',
    category: 'Engineering',
    promptTemplate: 'Inspect SQL DDL for missing indexes and constraints.',
    recommendedMode: 'agent',
    canvasPreferred: true,
  });
  assert.equal(created.isCustom, true);
  assert.equal(created.added, true);
  assert.equal(created.iconKey, 'code');

  const composed = composePromptWithActiveSkill('Review orders table', created);
  assert.ok(composed.startsWith('[Skill: SQL Schema Reviewer'));
  assert.ok(composed.endsWith('Review orders table'));
  assert.equal(composePromptWithActiveSkill('Hello world', null), 'Hello world');
});


