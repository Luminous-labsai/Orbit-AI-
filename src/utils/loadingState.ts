import { ChatMessage } from '../types/orbit';

export interface WorkspaceLoadingState {
  initializing: boolean;
  refreshingLibrary: boolean;
  loadingTask: boolean;
}

export function shouldShowTasksSkeleton(
  state: WorkspaceLoadingState,
  messageCount: number
): boolean {
  return state.initializing || (state.loadingTask && messageCount === 0);
}

export function shouldShowLibrarySkeleton(
  state: WorkspaceLoadingState
): boolean {
  return state.initializing || state.refreshingLibrary;
}

export function shouldShowResponseSkeleton(
  _message: Pick<ChatMessage, 'role' | 'isStreaming' | 'content'>,
  _isPaused: boolean
): boolean {
  return false;
}

export function getLibrarySkeletonCount(viewMode: 'grid' | 'list'): number {
  return viewMode === 'grid' ? 8 : 6;
}
