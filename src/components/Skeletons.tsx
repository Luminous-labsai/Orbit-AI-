import React from 'react';
import { getLibrarySkeletonCount } from '../utils/loadingState';

interface SkeletonBlockProps {
  className?: string;
}

export function SkeletonBlock({ className = '' }: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={`orbit-skeleton-shimmer rounded-lg ${className}`}
    />
  );
}

export function TasksViewSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading workspace tasks"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto"
    >
      <span className="sr-only">Loading Orbit workspace tasks...</span>

      {/* Main Tasks Column Skeleton */}
      <div className="shrink-0 px-4 py-6 sm:px-10 sm:py-10">
        <div className="mx-auto max-w-[780px]">
          <SkeletonBlock className="h-8 w-64 rounded-xl sm:h-9 sm:w-80" />

          {/* Composer Card Skeleton */}
          <div className="mt-5 rounded-2xl border border-orbit-border bg-orbit-surface shadow-xs sm:mt-6">
            <div className="space-y-2.5 px-4 pt-4 pb-5 sm:px-5 sm:pt-5">
              <SkeletonBlock className="h-4 w-11/12" />
              <SkeletonBlock className="h-4 w-3/5" />
              <SkeletonBlock className="h-4 w-2/5 opacity-60" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-orbit-border-subtle px-3.5 py-2.5 sm:px-4">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-7 w-24 rounded-lg" />
                <SkeletonBlock className="h-7 w-20 rounded-lg" />
                <SkeletonBlock className="h-7 w-32 rounded-lg" />
              </div>
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-9 w-9 rounded-xl" />
                <SkeletonBlock className="h-9 w-24 rounded-full" />
              </div>
            </div>
          </div>

          {/* Suggested Tasks Skeleton */}
          <div className="mt-7 sm:mt-8">
            <SkeletonBlock className="h-5 w-32" />
            <div className="mt-3.5 grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-3">
              {[0, 1, 2].map((cardIdx) => (
                <div
                  key={cardIdx}
                  className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-2xs"
                >
                  <div className="flex items-center gap-2.5">
                    <SkeletonBlock className="h-7 w-7 shrink-0 rounded-lg" />
                    <SkeletonBlock className="h-4 w-32" />
                  </div>
                  <div className="mt-3 space-y-2">
                    <SkeletonBlock className="h-3.5 w-full" />
                    <SkeletonBlock className="h-3.5 w-4/5" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ViewSuspenseFallback({ label = 'Loading view...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-orbit-muted"
    >
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-orbit-border border-t-orbit-teal" />
      <span className="text-[13px] font-medium">{label}</span>
    </div>
  );
}

interface LibraryViewSkeletonProps {
  viewMode?: 'grid' | 'list';
}

export function LibraryViewSkeleton({
  viewMode = 'grid',
}: LibraryViewSkeletonProps) {
  const count = getLibrarySkeletonCount(viewMode);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading workspace library"
      className="flex-1 overflow-y-auto px-4 py-6 sm:px-12 sm:py-10"
    >
      <span className="sr-only">Loading Orbit Library files...</span>

      <div className="mx-auto max-w-[1060px]">
        {/* Header Skeleton */}
        <SkeletonBlock className="h-8 w-32 rounded-xl sm:h-9 sm:w-36" />
        <SkeletonBlock className="mt-2 h-4 w-64" />

        {/* Controls Bar Skeleton */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 sm:mt-6">
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:gap-3">
            <SkeletonBlock className="h-9 min-w-[180px] flex-1 rounded-xl sm:w-[330px] sm:flex-none" />
            <SkeletonBlock className="h-9 w-24 rounded-xl" />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-xl" />
            <SkeletonBlock className="h-9 w-24 rounded-xl" />
            <SkeletonBlock className="h-9 w-16 rounded-xl" />
          </div>
        </div>

        {/* Upload Dropzone Skeleton */}
        <div className="mt-5 rounded-2xl border border-orbit-border-soft bg-orbit-surface-soft p-2">
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-orbit-border px-6 py-8">
            <SkeletonBlock className="h-8 w-8 rounded-xl" />
            <SkeletonBlock className="mt-3 h-4 w-64" />
            <SkeletonBlock className="mt-2 h-3.5 w-52" />
          </div>
        </div>

        {/* File Cards Grid / List Skeleton */}
        {viewMode === 'grid' ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: count }).map((_, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <SkeletonBlock className="h-9 w-9 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <SkeletonBlock className="h-4 w-full" />
                      <SkeletonBlock className="h-3 w-20" />
                    </div>
                  </div>
                  <SkeletonBlock className="h-6 w-6 shrink-0 rounded-md" />
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <SkeletonBlock className="h-3.5 w-20" />
                  <SkeletonBlock className="h-5 w-24 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6 divide-y divide-orbit-border-subtle rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xs">
            {Array.from({ length: count }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <SkeletonBlock className="h-9 w-9 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <SkeletonBlock className="h-4 w-48 max-w-full" />
                    <SkeletonBlock className="h-3 w-32" />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <SkeletonBlock className="hidden h-3.5 w-20 sm:block" />
                  <SkeletonBlock className="h-8 w-24 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* File Count Footer Skeleton */}
        <SkeletonBlock className="mt-6 h-5 w-20" />
      </div>
    </div>
  );
}
