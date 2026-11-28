import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLibrarySkeletonCount,
  shouldShowLibrarySkeleton,
  shouldShowResponseSkeleton,
  shouldShowTasksSkeleton,
} from './loadingState.ts';

test('shouldShowTasksSkeleton shows during initial boot or task hydration with empty messages', () => {
  assert.equal(
    shouldShowTasksSkeleton(
      { initializing: true, refreshingLibrary: false, loadingTask: false },
      0
    ),
    true
  );
  assert.equal(
    shouldShowTasksSkeleton(
      { initializing: false, refreshingLibrary: false, loadingTask: true },
      0
    ),
    true
  );
  assert.equal(
    shouldShowTasksSkeleton(
      { initializing: false, refreshingLibrary: false, loadingTask: true },
      2
    ),
    false
  );
  assert.equal(
    shouldShowTasksSkeleton(
      { initializing: false, refreshingLibrary: false, loadingTask: false },
      0
    ),
    false
  );
});

test('shouldShowLibrarySkeleton shows during app initialization or library refresh', () => {
  assert.equal(
    shouldShowLibrarySkeleton({
      initializing: true,
      refreshingLibrary: false,
      loadingTask: false,
    }),
    true
  );
  assert.equal(
    shouldShowLibrarySkeleton({
      initializing: false,
      refreshingLibrary: true,
      loadingTask: false,
    }),
    true
  );
  assert.equal(
    shouldShowLibrarySkeleton({
      initializing: false,
      refreshingLibrary: false,
      loadingTask: false,
    }),
    false
  );
});

test('shouldShowResponseSkeleton shows only while assistant is actively streaming before first tokens arrive', () => {
  assert.equal(
    shouldShowResponseSkeleton(
      { role: 'assistant', isStreaming: true, content: '   ' },
      false
    ),
    true
  );
  assert.equal(
    shouldShowResponseSkeleton(
      { role: 'assistant', isStreaming: true, content: 'First tokens' },
      false
    ),
    false
  );
  assert.equal(
    shouldShowResponseSkeleton(
      { role: 'assistant', isStreaming: true, content: '' },
      true
    ),
    false
  );
  assert.equal(
    shouldShowResponseSkeleton(
      { role: 'assistant', isStreaming: false, content: '' },
      false
    ),
    false
  );
  assert.equal(
    shouldShowResponseSkeleton(
      { role: 'user', isStreaming: true, content: '' },
      false
    ),
    false
  );
});

test('getLibrarySkeletonCount returns 8 for grid mode and 6 for list mode', () => {
  assert.equal(getLibrarySkeletonCount('grid'), 8);
  assert.equal(getLibrarySkeletonCount('list'), 6);
});
