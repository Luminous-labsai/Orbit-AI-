import React, { useRef, useState } from 'react';
import {
  CloudUpload,
  Download,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  FileTypeFilter,
  LibraryCategoryFilter,
  LibraryFile,
  LibrarySortOption,
} from '../../types/orbit';
import {
  LIBRARY_CATEGORY_FILTERS,
  filterLibraryFilesByCategory,
  groupLibraryFilesByDate,
  hasBlockedDragMime,
} from '../../utils/orbitState';
import { LibraryFileBadge } from '../OrbitIcons';
import { LibraryViewSkeleton } from '../Skeletons';

interface LibraryViewProps {
  files: LibraryFile[];
  isLoading?: boolean;
  onRefreshLibrary?: () => void;
  onUploadFiles: (files: FileList) => void;
  onRemoveFile: (id: string) => void;
  onRenameFile?: (id: string, newName: string) => { ok: boolean; error?: string } | void;
  onDownloadFile?: (file: LibraryFile) => void;
  onUseFileInTask: (file: LibraryFile) => void;
  onPreviewFile: (file: LibraryFile) => void;
}

const EXTENSION_OPTIONS: FileTypeFilter[] = ['All', 'PDF', 'DOCX', 'XLSX', 'Other'];

export function LibraryView({
  files,
  isLoading = false,
  onRefreshLibrary,
  onUploadFiles,
  onRemoveFile,
  onRenameFile,
  onDownloadFile,
  onUseFileInTask,
  onPreviewFile,
}: LibraryViewProps) {
  const [inputValue, setInputValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(inputValue);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [inputValue]);

  const [categoryFilter, setCategoryFilter] = useState<LibraryCategoryFilter>('All');
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>('All');
  const [sortBy, setSortBy] = useState<LibrarySortOption>('date-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [blockedDragActive, setBlockedDragActive] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const startRename = (file: LibraryFile) => {
    setOpenCardMenuId(null);
    setRenamingId(file.id);
    setRenameValue(file.name);
    setRenameError(null);
  };

  const commitRename = (id: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError('File name cannot be empty.');
      return;
    }
    const res = onRenameFile?.(id, trimmed);
    if (res && !res.ok) {
      setRenameError(res.error || 'Could not rename file.');
      return;
    }
    setRenamingId(null);
    setRenameError(null);
  };

  React.useEffect(() => {
    if (!openCardMenuId && !filterPopoverOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest?.('[data-library-menu="true"]')) {
        setOpenCardMenuId(null);
        setFilterPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenCardMenuId(null);
        setFilterPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openCardMenuId, filterPopoverOpen]);

  if (isLoading) {
    return <LibraryViewSkeleton viewMode={viewMode} />;
  }

  const visibleFiles = filterLibraryFilesByCategory(
    files,
    searchQuery,
    categoryFilter,
    typeFilter,
    sortBy
  );
  const dateGroups = groupLibraryFilesByDate(visibleFiles);
  const hasActiveFilters =
    searchQuery.trim().length > 0 || categoryFilter !== 'All' || typeFilter !== 'All';

  const renderFileActionMenu = (file: LibraryFile) => (
    <div className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
      <button
        type="button"
        onClick={() => {
          onPreviewFile(file);
          setOpenCardMenuId(null);
        }}
        className="flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
      >
        Inspect document
      </button>
      <button
        type="button"
        onClick={() => {
          onUseFileInTask(file);
          setOpenCardMenuId(null);
        }}
        className="flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
      >
        Use in new task
      </button>
      {onRenameFile && (
        <button
          type="button"
          onClick={() => startRename(file)}
          className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>Rename file</span>
        </button>
      )}
      {onDownloadFile && (
        <button
          type="button"
          onClick={() => {
            onDownloadFile(file);
            setOpenCardMenuId(null);
          }}
          className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download file</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          onRemoveFile(file.id);
          setOpenCardMenuId(null);
        }}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-orbit-danger hover:bg-orbit-danger-soft"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Remove file</span>
      </button>
    </div>
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
        setBlockedDragActive(hasBlockedDragMime(e.dataTransfer?.items));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragging(false);
          setBlockedDragActive(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        setBlockedDragActive(false);
        if (e.dataTransfer.files.length > 0) {
          onUploadFiles(e.dataTransfer.files);
        }
      }}
      className="relative flex-1 overflow-y-auto px-4 py-6 sm:px-10 sm:py-8"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Full-canvas Drag & Drop Overlay */}
      {isDragging && (
        <div
          className={`pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-6 backdrop-blur-[2px] ${
            blockedDragActive ? 'bg-orbit-danger-soft/80' : 'bg-orbit-canvas/85'
          }`}
        >
          <div
            className={`flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed bg-orbit-surface px-8 py-10 text-center shadow-xl ${
              blockedDragActive ? 'border-orbit-danger' : 'border-orbit-teal'
            }`}
          >
            <CloudUpload
              className={`h-8 w-8 ${
                blockedDragActive ? 'text-orbit-danger' : 'text-orbit-teal'
              }`}
            />
            <p className="mt-3 text-[15px] font-semibold text-orbit-ink">
              {blockedDragActive
                ? 'Executable or installer files cannot be uploaded'
                : 'Drop files to add to Orbit Library'}
            </p>
            <p className="mt-1 text-[12.5px] text-orbit-muted">
              Supports PDF, DOCX, XLSX, CSV, Markdown, code, media, and images.
            </p>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-[1040px]">
        {/* Header Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[20px] font-semibold tracking-tight text-orbit-ink sm:text-[22px]">
              Library
            </h1>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3 text-[13px] font-medium whitespace-nowrap text-orbit-cta-text shadow-2xs transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink sm:hidden"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Upload</span>
            </button>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {/* Search files */}
            <div className="relative min-w-0 flex-1 sm:w-[220px] sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-orbit-muted-2" />
              <input
                type="text"
                aria-label="Search files"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search files"
                className="h-9 w-full rounded-xl border border-orbit-border bg-orbit-surface pr-3 pl-8.5 text-[13px] text-orbit-ink placeholder:text-orbit-muted-2 focus:border-orbit-teal focus:outline-none"
              />
            </div>

            {/* Filter & Sort Popover Button */}
            <div className="relative shrink-0" data-library-menu="true">
              <button
                type="button"
                aria-label="Filter and sort library"
                aria-expanded={filterPopoverOpen}
                onClick={() => {
                  setOpenCardMenuId(null);
                  setFilterPopoverOpen((prev) => !prev);
                }}
                className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                  typeFilter !== 'All' || sortBy !== 'date-desc' || filterPopoverOpen
                    ? 'border-orbit-lavender-border bg-orbit-lavender-pill text-orbit-lavender-ink'
                    : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle hover:text-orbit-ink'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              {filterPopoverOpen && (
                <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-2xl border border-orbit-border bg-orbit-surface p-2 shadow-xl">
                  <div className="px-2 py-1 text-[11px] font-medium text-orbit-muted">
                    Sort order
                  </div>
                  <div className="space-y-0.5">
                    {[
                      { id: 'date-desc' as LibrarySortOption, label: 'Newest first' },
                      { id: 'name-asc' as LibrarySortOption, label: 'Name A–Z' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSortBy(opt.id);
                          setFilterPopoverOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] ${
                          sortBy === opt.id
                            ? 'bg-orbit-lavender-pill font-medium text-orbit-lavender-ink'
                            : 'text-orbit-ink hover:bg-orbit-subtle'
                        }`}
                      >
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="my-1.5 border-t border-orbit-border-subtle" />

                  <div className="px-2 py-1 text-[11px] font-medium text-orbit-muted">
                    File format
                  </div>
                  <div className="space-y-0.5">
                    {EXTENSION_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setTypeFilter(option);
                          setFilterPopoverOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-[12.5px] ${
                          typeFilter === option
                            ? 'bg-orbit-lavender-pill font-medium text-orbit-lavender-ink'
                            : 'text-orbit-ink hover:bg-orbit-subtle'
                        }`}
                      >
                        {option === 'All' ? 'All formats' : `${option} files`}
                      </button>
                    ))}
                  </div>

                  {onRefreshLibrary && (
                    <>
                      <div className="my-1.5 border-t border-orbit-border-subtle" />
                      <button
                        type="button"
                        onClick={() => {
                          setFilterPopoverOpen(false);
                          onRefreshLibrary();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-orbit-muted" />
                        <span>Refresh library</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Grid / List View Segmented Control */}
            <div
              role="group"
              aria-label="Library view mode"
              className="flex h-9 items-center rounded-xl border border-orbit-border bg-orbit-surface p-0.5"
            >
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-orbit-subtle text-orbit-ink'
                    : 'text-orbit-muted-2 hover:text-orbit-ink'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'list'
                    ? 'bg-orbit-subtle text-orbit-ink'
                    : 'text-orbit-muted-2 hover:text-orbit-ink'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Compact Upload Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3 text-[13px] font-medium whitespace-nowrap text-orbit-cta-text shadow-2xs transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink sm:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Upload</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Library categories"
          className="mt-4 -mx-4 flex flex-nowrap items-center gap-1 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
        >
          {LIBRARY_CATEGORY_FILTERS.map((category) => {
            const isActive = categoryFilter === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setCategoryFilter(category)}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                  isActive
                    ? 'bg-orbit-lavender-pill text-orbit-lavender-ink'
                    : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Date-Grouped Library Items */}
        {dateGroups.length > 0 ? (
          <div className="mt-5 space-y-7">
            {dateGroups.map((group) => (
              <section key={group.key} aria-label={`${group.label} files`}>
                <div className="mb-2 flex items-baseline gap-1.5 px-1">
                  <h2 className="text-[13px] font-semibold text-orbit-ink">{group.label}</h2>
                  <span className="text-[12.5px] font-normal text-orbit-muted tabular-nums">
                    ({group.items.length})
                  </span>
                </div>

                {viewMode === 'list' ? (
                  <div className="divide-y divide-orbit-border-subtle">
                    {group.items.map(({ file, timeLabel }) => (
                      <div
                        key={file.id}
                        className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-3 transition-colors hover:bg-orbit-surface-soft sm:px-3"
                      >
                        {renamingId === file.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(file.id);
                            }}
                            className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                          >
                            <input
                              autoFocus
                              type="text"
                              aria-label={`New name for ${file.name}`}
                              value={renameValue}
                              onChange={(e) => {
                                setRenameValue(e.target.value);
                                if (renameError) setRenameError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setRenamingId(null);
                                  setRenameError(null);
                                }
                              }}
                              className="min-w-[180px] flex-1 rounded-lg border border-orbit-teal bg-orbit-surface px-2.5 py-1 text-[13px] font-medium text-orbit-ink focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="cursor-pointer rounded-md bg-orbit-cta px-2.5 py-1 text-[11.5px] font-medium text-orbit-cta-text"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(null);
                                setRenameError(null);
                              }}
                              className="cursor-pointer rounded-md border border-orbit-border px-2 py-1 text-[11.5px] text-orbit-muted hover:text-orbit-ink"
                            >
                              Cancel
                            </button>
                            {renameError && (
                              <p className="w-full text-[11px] font-medium text-orbit-danger">
                                {renameError}
                              </p>
                            )}
                          </form>
                        ) : (
                          <button
                            type="button"
                            aria-label={`${file.name} (${file.typeLabel})`}
                            onClick={() => onPreviewFile(file)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-none"
                          >
                            <LibraryFileBadge
                              extension={file.extension}
                              name={file.name}
                              typeLabel={file.typeLabel}
                              base64Data={file.base64Data}
                              mimeType={file.mimeType}
                              content={file.content}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13.5px] font-semibold text-orbit-ink group-hover:text-orbit-teal">
                                {file.name}
                              </div>
                              <p className="mt-0.5 truncate text-[12px] text-orbit-muted">
                                {file.summary || `${file.typeLabel} · ${file.sizeLabel}`}
                              </p>
                            </div>
                          </button>
                        )}

                        <div className="flex shrink-0 items-center gap-3">
                          <span className="hidden text-[12px] text-orbit-muted tabular-nums sm:inline">
                            {timeLabel}
                          </span>
                          <div className="relative shrink-0" data-library-menu="true">
                            <button
                              type="button"
                              aria-label={`Options for ${file.name}`}
                              onClick={() => {
                                setFilterPopoverOpen(false);
                                setOpenCardMenuId((prev) =>
                                  prev === file.id ? null : file.id
                                );
                              }}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>

                            {openCardMenuId === file.id && renderFileActionMenu(file)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {group.items.map(({ file, timeLabel }) => (
                      <div
                        key={file.id}
                        className="group relative flex flex-col justify-between rounded-2xl border border-orbit-border bg-orbit-surface p-4 transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft"
                      >
                        <div className="flex items-start justify-between gap-2">
                          {renamingId === file.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                commitRename(file.id);
                              }}
                              className="min-w-0 flex-1 space-y-1.5"
                            >
                              <input
                                autoFocus
                                type="text"
                                aria-label={`New name for ${file.name}`}
                                value={renameValue}
                                onChange={(e) => {
                                  setRenameValue(e.target.value);
                                  if (renameError) setRenameError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setRenamingId(null);
                                    setRenameError(null);
                                  }
                                }}
                                className="w-full rounded-lg border border-orbit-teal bg-orbit-surface px-2.5 py-1 text-[13px] font-medium text-orbit-ink focus:outline-none"
                              />
                              {renameError && (
                                <p className="text-[11px] font-medium text-orbit-danger">
                                  {renameError}
                                </p>
                              )}
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="submit"
                                  className="cursor-pointer rounded-md bg-orbit-cta px-2.5 py-1 text-[11px] font-medium text-orbit-cta-text"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingId(null);
                                    setRenameError(null);
                                  }}
                                  className="cursor-pointer rounded-md border border-orbit-border px-2 py-1 text-[11px] text-orbit-muted hover:text-orbit-ink"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <button
                              type="button"
                              aria-label={`${file.name} (${file.typeLabel})`}
                              onClick={() => onPreviewFile(file)}
                              className="flex min-w-0 cursor-pointer items-start gap-3 text-left focus-visible:outline-none"
                            >
                              <LibraryFileBadge
                                extension={file.extension}
                                name={file.name}
                                typeLabel={file.typeLabel}
                                base64Data={file.base64Data}
                                mimeType={file.mimeType}
                                content={file.content}
                              />
                              <div className="min-w-0">
                                <span className="block break-words text-[13.5px] leading-snug font-semibold text-orbit-ink group-hover:text-orbit-teal">
                                  {file.name}
                                </span>
                                <p className="mt-0.5 line-clamp-2 text-[12px] text-orbit-muted">
                                  {file.summary || `${file.typeLabel} · ${file.sizeLabel}`}
                                </p>
                              </div>
                            </button>
                          )}

                          <div className="relative shrink-0" data-library-menu="true">
                            <button
                              type="button"
                              aria-label={`Options for ${file.name}`}
                              onClick={() => {
                                setFilterPopoverOpen(false);
                                setOpenCardMenuId((prev) =>
                                  prev === file.id ? null : file.id
                                );
                              }}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>

                            {openCardMenuId === file.id && renderFileActionMenu(file)}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-orbit-muted tabular-nums">
                          <span>{timeLabel}</span>
                          <span>{file.sizeLabel}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-orbit-border bg-orbit-surface p-8 text-center">
            <p className="text-[14px] font-medium text-orbit-ink">
              {hasActiveFilters ? 'No matching files found' : 'No files in Library yet'}
            </p>
            <p className="mt-1 text-[13px] text-orbit-muted-2">
              {hasActiveFilters
                ? 'Try clearing your search query or switching to All categories.'
                : 'Upload documents or drag and drop files anywhere here.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setInputValue('');
                    setSearchQuery('');
                    setCategoryFilter('All');
                    setTypeFilter('All');
                  }}
                  className="cursor-pointer rounded-xl border border-orbit-border px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  Reset filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-xl bg-orbit-cta px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                >
                  Upload files
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
