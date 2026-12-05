import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  CloudUpload,
  LayoutGrid,
  List,
  ListFilter,
  MoreHorizontal,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  FileTypeFilter,
  LibraryFile,
  LibrarySortOption,
} from '../../types/orbit';
import { filterLibraryFiles, hasBlockedDragMime } from '../../utils/orbitState';
import { LibraryFileBadge } from '../OrbitIcons';
import { LibraryViewSkeleton } from '../Skeletons';

interface LibraryViewProps {
  files: LibraryFile[];
  isLoading?: boolean;
  onRefreshLibrary?: () => void;
  onUploadFiles: (files: FileList) => void;
  onRemoveFile: (id: string) => void;
  onUseFileInTask: (file: LibraryFile) => void;
  onPreviewFile: (file: LibraryFile) => void;
}

const FILTER_OPTIONS: FileTypeFilter[] = ['All', 'PDF', 'DOCX', 'XLSX'];

export function LibraryView({
  files,
  isLoading = false,
  onRefreshLibrary,
  onUploadFiles,
  onRemoveFile,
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

  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>('All');
  const [sortBy, setSortBy] = useState<LibrarySortOption>('date-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [blockedDragActive, setBlockedDragActive] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!openCardMenuId && !filterDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest?.('[data-library-menu="true"]')) {
        setOpenCardMenuId(null);
        setFilterDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenCardMenuId(null);
        setFilterDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openCardMenuId, filterDropdownOpen]);

  if (isLoading) {
    return <LibraryViewSkeleton viewMode={viewMode} />;
  }

  const visibleFiles = filterLibraryFiles(files, searchQuery, typeFilter, sortBy);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-12 sm:py-10">
      <div className="mx-auto max-w-[1060px]">
        {/* Header */}
        <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[31px]">
          Library
        </h1>
        <p className="mt-1 text-[14px] text-orbit-muted sm:text-[14.5px]">
          Files and knowledge for your workspace
        </p>

        {/* Search, Filter & View Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 sm:mt-6">
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:gap-3">
            <div className="relative flex min-w-[180px] flex-1 items-center sm:w-[330px] sm:flex-none">
              <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-orbit-muted-2" />
              <input
                type="text"
                aria-label="Search files by name or type"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search files by name or type"
                className="w-full rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-3.5 pl-10 text-[13.5px] text-orbit-ink placeholder:text-orbit-muted-2 focus:border-orbit-purple focus:outline-none"
              />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterDropdownOpen((prev) => !prev)}
                aria-expanded={filterDropdownOpen}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] font-medium text-orbit-ink transition-colors hover:bg-orbit-sidebar"
              >
                <ListFilter className="h-4 w-4 text-orbit-ink-secondary" />
                <span>{typeFilter === 'All' ? 'Filter' : `Type: ${typeFilter}`}</span>
                <ChevronDown className="h-3.5 w-3.5 text-orbit-muted-2" />
              </button>

              {filterDropdownOpen && (
                <div className="absolute left-0 z-10 mt-1.5 w-40 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
                  {FILTER_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => {
                        setTypeFilter(option);
                        setFilterDropdownOpen(false);
                      }}
                      className={`flex w-full cursor-pointer items-center rounded-lg px-3 py-1.5 text-left text-[13px] ${
                        typeFilter === option
                          ? 'bg-orbit-lavender font-medium text-orbit-lavender-text'
                          : 'text-orbit-ink-secondary hover:bg-orbit-subtle'
                      }`}
                    >
                      {option === 'All' ? 'All file types' : `${option} files`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRefreshLibrary && (
              <button
                type="button"
                onClick={onRefreshLibrary}
                aria-label="Refresh library"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[13px] font-medium text-orbit-ink-secondary transition-colors hover:bg-orbit-sidebar hover:text-orbit-ink"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
            <div className="relative">
              <select
                aria-label="Sort files"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as LibrarySortOption)}
                className="cursor-pointer appearance-none rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-8 pl-3 text-[13px] font-medium text-orbit-ink-secondary focus:border-orbit-purple focus:outline-none"
              >
                <option value="date-desc">Newest</option>
                <option value="name-asc">Name A–Z</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-orbit-muted-2" />
            </div>

            <div
              role="group"
              aria-label="Library view mode"
              className="flex items-center rounded-xl border border-orbit-border bg-orbit-surface p-0.5"
            >
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-orbit-lavender text-orbit-lavender-text'
                    : 'text-orbit-muted-2 hover:text-orbit-ink'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-orbit-lavender text-orbit-lavender-text'
                    : 'text-orbit-muted-2 hover:text-orbit-ink'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Drag & Drop Upload Box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
            setBlockedDragActive(hasBlockedDragMime(e.dataTransfer?.items));
          }}
          onDragLeave={() => {
            setIsDragging(false);
            setBlockedDragActive(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            setBlockedDragActive(false);
            if (e.dataTransfer.files.length > 0) {
              onUploadFiles(e.dataTransfer.files);
            }
          }}
          className={`mt-5 rounded-2xl border p-2 transition-colors ${
            blockedDragActive
              ? 'border-orbit-danger bg-orbit-danger-soft'
              : isDragging
              ? 'border-orbit-purple bg-orbit-lavender-hover'
              : 'border-orbit-lavender-border bg-orbit-lavender-soft'
          }`}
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
              blockedDragActive
                ? 'border-orbit-danger/70 bg-orbit-danger-soft/50'
                : 'border-orbit-lavender-border-strong hover:bg-orbit-lavender-hover/60'
            }`}
          >
            <CloudUpload
              className={`h-7 w-7 stroke-[1.7] ${
                blockedDragActive ? 'text-orbit-danger' : 'text-orbit-ink'
              }`}
            />
            <span className="mt-2.5 text-[15px] font-medium text-orbit-ink">
              {blockedDragActive
                ? 'Executable or installer files cannot be uploaded'
                : 'Drag and drop files here or click to browse'}
            </span>
            <span
              className={`mt-1 text-[13px] ${
                blockedDragActive ? 'text-orbit-danger' : 'text-orbit-muted'
              }`}
            >
              {blockedDragActive
                ? 'Supported formats: PDF, DOCX, XLSX, CSV, TXT, Markdown, code, and images.'
                : 'Supports PDF, DOCX, XLSX, CSV, TXT, Markdown, code, and images (executables blocked).'}
            </span>
          </button>
        </div>

        {/* File Cards Grid / List */}
        {visibleFiles.length > 0 ? (
          viewMode === 'grid' ? (
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {visibleFiles.map((file) => (
                <div
                  key={file.id}
                  className="group relative flex flex-col justify-between rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-orbit-border-strong hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      aria-label={`${file.name} (${file.typeLabel})`}
                      onClick={() => onPreviewFile(file)}
                      className="flex min-w-0 cursor-pointer items-start gap-3 text-left focus-visible:outline-none"
                    >
                      <LibraryFileBadge extension={file.extension} />
                      <div className="min-w-0">
                        <span className="block break-words text-[13.5px] leading-snug font-semibold text-orbit-ink group-hover:text-orbit-teal">
                          {file.name}
                        </span>
                        <p className="mt-0.5 text-[12px] text-orbit-muted">
                          {file.typeLabel}
                        </p>
                      </div>
                    </button>

                    <div className="relative shrink-0" data-library-menu="true">
                      <button
                        type="button"
                        aria-label={`Options for ${file.name}`}
                        onClick={() =>
                          setOpenCardMenuId((prev) =>
                            prev === file.id ? null : file.id
                          )
                        }
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {openCardMenuId === file.id && (
                        <div className="absolute right-0 z-10 mt-1 w-40 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
                          <button
                            type="button"
                            onClick={() => {
                              onPreviewFile(file);
                              setOpenCardMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            Inspect document
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUseFileInTask(file);
                              setOpenCardMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            Use in new task
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveFile(file.id);
                              setOpenCardMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-orbit-danger hover:bg-orbit-danger-soft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove file</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-[12px] text-orbit-muted tabular-nums">
                      {file.addedDate}
                    </span>
                    <span className="rounded-full bg-orbit-pill px-2.5 py-0.5 text-[11px] font-medium text-orbit-ink-secondary">
                      {file.location}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 divide-y divide-orbit-border-subtle rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xs">
              {visibleFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-orbit-surface-soft sm:flex-nowrap sm:gap-4 sm:px-5"
                >
                  <button
                    type="button"
                    aria-label={`${file.name} (${file.typeLabel})`}
                    onClick={() => onPreviewFile(file)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  >
                    <LibraryFileBadge extension={file.extension} />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-orbit-ink">
                        {file.name}
                      </div>
                      <div className="text-[12px] text-orbit-muted">
                        {file.typeLabel} · {file.sizeLabel}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="hidden text-[12px] text-orbit-muted tabular-nums sm:inline">
                      {file.addedDate}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUseFileInTask(file)}
                      className="cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                    >
                      Use in task
                    </button>
                    <div className="relative shrink-0" data-library-menu="true">
                      <button
                        type="button"
                        aria-label={`Options for ${file.name}`}
                        onClick={() =>
                          setOpenCardMenuId((prev) =>
                            prev === file.id ? null : file.id
                          )
                        }
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {openCardMenuId === file.id && (
                        <div className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
                          <button
                            type="button"
                            onClick={() => {
                              onPreviewFile(file);
                              setOpenCardMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            Inspect document
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUseFileInTask(file);
                              setOpenCardMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                          >
                            Use in new task
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveFile(file.id);
                              setOpenCardMenuId(null);
                            }}
                            className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-orbit-danger hover:bg-orbit-danger-soft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove file</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-8 text-center">
            <p className="text-[14px] font-medium text-orbit-ink">
              No matching files found
            </p>
            <p className="mt-1 text-[13px] text-orbit-muted-2">
              Try clearing your search query or switching the file type filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setInputValue('');
                setSearchQuery('');
                setTypeFilter('All');
              }}
              className="mt-3 cursor-pointer rounded-lg border border-orbit-border px-3 py-1.5 text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
            >
              Reset filters
            </button>
          </div>
        )}

        {/* File Count */}
        <div className="mt-6 text-[16px] font-medium text-orbit-ink tabular-nums">
          {visibleFiles.length} {visibleFiles.length === 1 ? 'file' : 'files'}
        </div>
      </div>
    </div>
  );
}
