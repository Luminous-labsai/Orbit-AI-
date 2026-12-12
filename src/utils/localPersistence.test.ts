import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_AUTOMATIONS,
  INITIAL_INTEGRATIONS,
  INITIAL_LIBRARY_FILES,
  INITIAL_NOTIFICATIONS,
  INITIAL_NOTIFICATION_SETTINGS,
  INITIAL_PREFERENCE_SETTINGS,
  INITIAL_PRIVACY_SETTINGS,
  INITIAL_PROFILE_SETTINGS,
  INITIAL_RECENT_TASKS,
  INITIAL_SCHEDULES,
  INITIAL_TABS,
} from '../data/orbitSeed';
import { createEmptyTabSession } from './orbitState';
import {
  WORKSPACE_STORAGE_KEY,
  buildPersistedWorkspaceSnapshot,
  clearWorkspaceStorage,
  loadWorkspaceFromStorage,
  sanitizeLibraryFilesForStorage,
  saveWorkspaceToStorage,
} from './localPersistence';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

test('saveWorkspaceToStorage and loadWorkspaceFromStorage round-trip snapshots cleanly', () => {
  const storage = createMemoryStorage();
  const session = createEmptyTabSession('research');
  session.messages = [
    { id: 'u1', role: 'user', content: 'Benchmark SaaS pricing', timestamp: 'Just now' },
    { id: 'a1', role: 'assistant', content: 'Analysis complete.', timestamp: 'Just now', isStreaming: true },
  ];

  const snapshot = buildPersistedWorkspaceSnapshot({
    tabs: INITIAL_TABS,
    activeTabId: INITIAL_TABS[0].id,
    sessionsByTabId: { [INITIAL_TABS[0].id]: session },
    recentTasks: INITIAL_RECENT_TASKS,
    schedules: INITIAL_SCHEDULES,
    automations: INITIAL_AUTOMATIONS,
    libraryFiles: INITIAL_LIBRARY_FILES,
    integrations: INITIAL_INTEGRATIONS,
    notifications: INITIAL_NOTIFICATIONS,
    privacySettings: INITIAL_PRIVACY_SETTINGS,
    profileSettings: { ...INITIAL_PROFILE_SETTINGS, fullName: 'Alex Rivera' },
    preferenceSettings: INITIAL_PREFERENCE_SETTINGS,
    notificationSettings: INITIAL_NOTIFICATION_SETTINGS,
    tokenState: {
      balance: 245_000,
      monthlyLimit: 250_000,
      totalUsed: 5_000,
      totalInputTokens: 2_000,
      totalOutputTokens: 3_000,
      totalSaved: 400,
      lastUpdatedAt: '2026-03-01T10:00:00Z',
      history: [],
    },
  });

  assert.equal(saveWorkspaceToStorage(snapshot, storage), true);
  assert.ok(storage.getItem(WORKSPACE_STORAGE_KEY));

  const loaded = loadWorkspaceFromStorage(storage);
  assert.ok(loaded);
  assert.equal(loaded.profileSettings?.fullName, 'Alex Rivera');
  assert.equal(loaded.tokenState?.balance, 245_000);
  assert.equal(loaded.sessionsByTabId?.[INITIAL_TABS[0].id]?.messages.length, 2);
  // Streaming flags are reset cleanly on save
  assert.equal(loaded.sessionsByTabId?.[INITIAL_TABS[0].id]?.messages[1]?.isStreaming, false);

  clearWorkspaceStorage(storage);
  assert.equal(loadWorkspaceFromStorage(storage), null);
});

test('buildPersistedWorkspaceSnapshot strips chat history and custom tasks when useTaskHistory is false', () => {
  const session = createEmptyTabSession('agent');
  session.messages = [
    { id: 'u1', role: 'user', content: 'Confidential prompt', timestamp: 'Just now' },
  ];
  const customTask = {
    id: 'task-custom-1',
    title: 'Confidential task',
    prompt: 'Confidential prompt',
    updatedAt: 'Just now',
    status: 'Completed' as const,
  };

  const snapshot = buildPersistedWorkspaceSnapshot({
    tabs: INITIAL_TABS,
    activeTabId: INITIAL_TABS[0].id,
    sessionsByTabId: { [INITIAL_TABS[0].id]: session },
    recentTasks: [customTask, ...INITIAL_RECENT_TASKS],
    schedules: INITIAL_SCHEDULES,
    automations: INITIAL_AUTOMATIONS,
    libraryFiles: INITIAL_LIBRARY_FILES,
    integrations: INITIAL_INTEGRATIONS,
    notifications: INITIAL_NOTIFICATIONS,
    privacySettings: { ...INITIAL_PRIVACY_SETTINGS, useTaskHistory: false },
    profileSettings: INITIAL_PROFILE_SETTINGS,
    preferenceSettings: INITIAL_PREFERENCE_SETTINGS,
    notificationSettings: INITIAL_NOTIFICATION_SETTINGS,
  });

  assert.equal(snapshot.sessionsByTabId?.[INITIAL_TABS[0].id]?.messages.length, 0);
  assert.ok(!snapshot.recentTasks?.some((t) => t.id === 'task-custom-1'));
});

test('sanitizeLibraryFilesForStorage strips oversized base64Data blobs to protect storage quota', () => {
  const hugeBlob = 'A'.repeat(150_000);
  const files = sanitizeLibraryFilesForStorage([
    {
      ...INITIAL_LIBRARY_FILES[0],
      id: 'big-pdf',
      base64Data: hugeBlob,
    },
  ]);
  assert.equal(files[0].base64Data, undefined);
});
