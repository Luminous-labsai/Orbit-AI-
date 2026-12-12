import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderPlus,
  History,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Play,
  Presentation,
  Printer,
  RotateCcw,
  Send,
  Share2,
  Smartphone,
  Table2,
  Tablet,
  Terminal,
  X,
} from 'lucide-react';
import {
  ActiveWorkspaceTask,
  ArtifactItem,
  ChatMessage,
  IntegrationItem,
  LibraryFile,
} from '../types/orbit';
import { DesignCanvasView, type ImageEditSubmitPayload } from './DesignCanvasView';
import { SlidesStudioView } from './SlidesStudioView';
import { SpreadsheetStudioView } from './SpreadsheetStudioView';
import { TaskComputerView } from './TaskComputerView';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  extractPreviewableMarkup,
  extractPrimaryCodeBlock,
  parseSlidesFromMarkdown,
  parseTableFromMarkdown,
  restoreArtifactVersionSnapshot,
  serializeSlidesToMarkdown,
} from '../utils/workspaceMemory';
import { formatShortTimestamp } from '../utils/schedulerEngine';

function formatArtifactUpdatedLabel(updatedAt: string, isRevising: boolean): string {
  if (isRevising) return 'Revising with Gemini...';
  const clean = (updatedAt || '').trim();
  if (!clean) return 'Updated just now';
  if (/^(Generating|Revising|Updated|Ready|Edited|Opened|Restored|Saved)/i.test(clean)) {
    return clean;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(clean)) {
    return `Updated ${formatShortTimestamp(clean)}`;
  }
  return `Updated ${clean}`;
}

interface ArtifactCanvasPaneProps {
  artifact: ArtifactItem;
  allArtifacts?: ArtifactItem[];
  artifactsById?: Record<string, ArtifactItem>;
  messages?: ChatMessage[];
  activeTask?: ActiveWorkspaceTask;
  libraryFiles?: LibraryFile[];
  activeSubView?: 'deliverable' | 'computer';
  onChangeSubView?: (tab: 'deliverable' | 'computer') => void;
  onSelectArtifact?: (artifactId: string) => void;
  onOpenSourceFile?: (filename: string) => void;
  integrations?: IntegrationItem[];
  isRevising?: boolean;
  showInlineRevision?: boolean;
  onUpdateArtifact: (updated: ArtifactItem) => void;
  onReviseArtifact: (instruction: string) => void;
  onReviseImageArtifact?: (payload: ImageEditSubmitPayload) => Promise<void> | void;
  onSaveToLibrary: (artifact: ArtifactItem) => void;
  onShareArtifact?: (artifact: ArtifactItem, target?: string) => void;
  onOpenIntegrations?: () => void;
  onClose: () => void;
  onNotify?: (title: string, description?: string) => void;
  supabaseToken?: string | null;
}

export function ArtifactCanvasPane({
  artifact,
  allArtifacts = [],
  artifactsById,
  messages = [],
  activeTask,
  libraryFiles = [],
  activeSubView,
  onChangeSubView,
  onSelectArtifact,
  onOpenSourceFile,
  integrations = [],
  isRevising = false,
  showInlineRevision = true,
  onUpdateArtifact,
  onReviseArtifact,
  onReviseImageArtifact,
  onSaveToLibrary,
  onShareArtifact,
  onOpenIntegrations,
  onClose,
  onNotify,
  supabaseToken,
}: ArtifactCanvasPaneProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(artifact.content);
  const [copied, setCopied] = useState(false);
  const [revisionInput, setRevisionInput] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState<'gdocs' | 'notion' | null>(null);
  const [sandboxRunning, setSandboxRunning] = useState(false);
  const [sandboxOutput, setSandboxOutput] = useState<{
    ok: boolean;
    language: string;
    stdout: string;
    stderr: string;
    exitCode: number | null;
    durationMs: number;
    error?: string;
  } | null>(null);
  const [showHtmlPreview, setShowHtmlPreview] = useState(true);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const [localSubView, setLocalSubView] = useState<'deliverable' | 'computer'>('deliverable');
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const versionMenuRef = useRef<HTMLDivElement>(null);

  const effectiveSubView = activeSubView ?? localSubView;
  const setSubView = (next: 'deliverable' | 'computer') => {
    setLocalSubView(next);
    onChangeSubView?.(next);
  };

  const slides = artifact.slides ?? [];
  const primaryCodeBlock = extractPrimaryCodeBlock(artifact.content);
  const previewableMarkup = extractPreviewableMarkup(artifact.content);
  const versions = artifact.versions && artifact.versions.length > 0 ? artifact.versions : [];

  useEffect(() => {
    setSandboxOutput(null);
    setShowHtmlPreview(true);
    setPreviewViewport('desktop');
    setVersionMenuOpen(false);
    setIsEditing(false);
    setEditDraft(artifact.content);
  }, [artifact.id]);

  useEffect(() => {
    if (!isEditing) {
      setEditDraft(artifact.content);
    }
  }, [artifact.content, isEditing]);

  useEffect(() => {
    if (!exportMenuOpen && !versionMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
      if (
        versionMenuRef.current &&
        !versionMenuRef.current.contains(e.target as Node)
      ) {
        setVersionMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setVersionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen, versionMenuOpen]);

  const handleSaveManualEdit = () => {
    const nextSlides =
      artifact.kind === 'slides'
        ? parseSlidesFromMarkdown(editDraft) ?? artifact.slides
        : artifact.slides;
    const nextTable =
      artifact.kind === 'table'
        ? parseTableFromMarkdown(editDraft) ?? artifact.tableData
        : artifact.tableData;
    onUpdateArtifact({
      ...artifact,
      content: editDraft,
      slides: nextSlides,
      tableData: nextTable,
      updatedAt: 'Edited just now',
    });
    setIsEditing(false);
    onNotify?.('Artifact updated', artifact.title);
  };

  const handleCancelManualEdit = () => {
    setEditDraft(artifact.content);
    setIsEditing(false);
  };

  const googleDocsConnected = integrations.some(
    (i) => i.id === 'int-google-docs' && i.connected
  );
  const notionConnected = integrations.some(
    (i) => i.id === 'int-notion' && i.connected
  );
  const hasConnectedExportToolkit = googleDocsConnected || notionConnected;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
    } catch {
      // ignore
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleExportPdf = async () => {
    setExportMenuOpen(false);
    const { printArtifactPdf } = await import('../utils/exportArtifact');
    const { filename } = printArtifactPdf(artifact);
    onNotify?.('Exported PDF document', `${filename} downloaded`);
    onShareArtifact?.(artifact, `PDF (.pdf): ${filename}`);
  };

  const handleExportDocx = async () => {
    setExportMenuOpen(false);
    const { exportArtifactToFile } = await import('../utils/exportArtifact');
    const { filename } = exportArtifactToFile(artifact, 'docx');
    onNotify?.('Exported Word document', `${filename} downloaded`);
    onShareArtifact?.(artifact, `Word (.docx): ${filename}`);
  };

  const handleExportCsv = async () => {
    setExportMenuOpen(false);
    const { exportArtifactToFile } = await import('../utils/exportArtifact');
    const { filename } = exportArtifactToFile(artifact, 'csv');
    onNotify?.('Exported CSV spreadsheet', `${filename} downloaded`);
    onShareArtifact?.(artifact, `CSV (.csv): ${filename}`);
  };

  const handleExportXlsx = async () => {
    setExportMenuOpen(false);
    const { exportArtifactToFile } = await import('../utils/exportArtifact');
    const { filename } = exportArtifactToFile(artifact, 'xlsx');
    onNotify?.('Exported Excel workbook', `${filename} downloaded`);
    onShareArtifact?.(artifact, `Excel (.xlsx): ${filename}`);
  };

  const handleExportPptx = async () => {
    setExportMenuOpen(false);
    const { exportArtifactToFile } = await import('../utils/exportArtifact');
    const { filename } = exportArtifactToFile(artifact, 'pptx');
    onNotify?.('Exported PowerPoint deck', `${filename} downloaded`);
    onShareArtifact?.(artifact, `PowerPoint (.pptx): ${filename}`);
  };

  const handleExportMarkdown = async () => {
    setExportMenuOpen(false);
    const { exportArtifactToFile } = await import('../utils/exportArtifact');
    const { filename } = exportArtifactToFile(artifact, 'markdown');
    onNotify?.('Exported Markdown source', `${filename} downloaded`);
    onShareArtifact?.(artifact, `Markdown (.md): ${filename}`);
  };

  const handleExportImage = async (format: 'png' | 'jpg' | 'svg') => {
    setExportMenuOpen(false);
    const safeName =
      artifact.title.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || 'Orbit-Design';
    if (format === 'svg') {
      const { exportArtifactToFile } = await import('../utils/exportArtifact');
      const { filename } = exportArtifactToFile(artifact, 'svg');
      onNotify?.('Exported SVG artwork', `${filename} downloaded`);
      onShareArtifact?.(artifact, `SVG (.svg): ${filename}`);
      return;
    }
    if (!artifact.imageUrl) return;
    const { compositeDesignImageToDataUrl } = await import('../utils/canvasDesign');
    const { exportDataUrlToFile } = await import('../utils/exportArtifact');
    const composited = await compositeDesignImageToDataUrl({
      imageUrl: artifact.imageUrl,
      textLayers: artifact.textLayers,
      format: format === 'jpg' ? 'jpeg' : 'png',
    });
    const filename = `${safeName}.${format}`;
    exportDataUrlToFile(composited, filename);
    onNotify?.(`Exported ${format.toUpperCase()} image`, `${filename} downloaded`);
    onShareArtifact?.(artifact, `${format.toUpperCase()} (.${format}): ${filename}`);
  };

  const handleExportGoogleDocs = async () => {
    setExportBusy('gdocs');
    try {
      const { exportToGoogleDocsViaComposio } = await import('../utils/exportArtifact');
      const res = await exportToGoogleDocsViaComposio(artifact, supabaseToken);
      if (res.ok) {
        onNotify?.(
          'Exported to Google Docs',
          res.docUrl
            ? `Created live document: ${res.title}`
            : `Created Google Doc: ${res.title}`
        );
        onShareArtifact?.(artifact, 'Google Docs');
        setExportMenuOpen(false);
      } else {
        onNotify?.('Google Docs export notice', res.error || 'Could not export to Google Docs');
      }
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportNotion = async () => {
    setExportBusy('notion');
    try {
      const { exportToNotionViaComposio } = await import('../utils/exportArtifact');
      const res = await exportToNotionViaComposio(artifact, supabaseToken);
      if (res.ok) {
        onNotify?.(
          'Exported to Notion',
          res.pageUrl
            ? `Created live page: ${res.title}`
            : `Created Notion page: ${res.title}`
        );
        onShareArtifact?.(artifact, 'Notion Workspace');
        setExportMenuOpen(false);
      } else {
        onNotify?.('Notion export notice', res.error || 'Could not export to Notion');
      }
    } finally {
      setExportBusy(null);
    }
  };

  const handleRevisionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRevising || !revisionInput.trim()) return;
    onReviseArtifact(revisionInput);
    setRevisionInput('');
  };

  const handleRunInSandbox = async () => {
    if (!primaryCodeBlock?.runnableLanguage || sandboxRunning) return;
    setSandboxRunning(true);
    setSandboxOutput(null);
    try {
      const res = await fetch('/api/sandbox/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({
          code: primaryCodeBlock.code,
          language: primaryCodeBlock.runnableLanguage,
        }),
      });
      const data = await res.json().catch(() => null);
      if (data && typeof data === 'object') {
        setSandboxOutput(data);
        onNotify?.(
          data.ok ? 'Sandbox run completed' : 'Sandbox execution finished with errors',
          `${data.language} · ${data.durationMs ?? 0}ms`
        );
      } else {
        setSandboxOutput({
          ok: false,
          language: primaryCodeBlock.runnableLanguage,
          stdout: '',
          stderr: `HTTP ${res.status}: Sandbox failed to respond`,
          exitCode: 1,
          durationMs: 0,
        });
      }
    } catch (err) {
      setSandboxOutput({
        ok: false,
        language: primaryCodeBlock.runnableLanguage,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Network error running sandbox',
        exitCode: 1,
        durationMs: 0,
      });
    } finally {
      setSandboxRunning(false);
    }
  };

  const renderKindIcon = () => {
    switch (artifact.kind) {
      case 'image':
        return <ImageIcon className="h-4 w-4 text-orbit-teal" />;
      case 'slides':
        return <Presentation className="h-4 w-4 text-orbit-purple" />;
      case 'table':
        return <Table2 className="h-4 w-4 text-orbit-teal" />;
      case 'code':
        return <Code2 className="h-4 w-4 text-orbit-blue-text" />;
      default:
        return <FileText className="h-4 w-4 text-orbit-teal" />;
    }
  };

  const hasEmbeddedPipeTable = /^\|[^\n]+\|\s*$/m.test(artifact.content);
  const effectiveArtifactList =
    allArtifacts.length > 0
      ? allArtifacts
      : Object.values(artifactsById ?? {});
  const showComputerToggle = Boolean(activeTask || messages.length > 0 || effectiveArtifactList.length > 0);

  return (
    <section
      aria-label="Artifact Canvas"
      className="flex h-full flex-col bg-orbit-surface"
    >
      {/* Artifact Header */}
      <div className="flex flex-col gap-2 border-b border-orbit-border-soft px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-3">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1 sm:gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-subtle">
            {renderKindIcon()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[13px] font-semibold text-orbit-ink sm:text-[13.5px]">
                {artifact.title}
              </h2>
              <div className="relative shrink-0" ref={versionMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (versions.length > 1) {
                      setVersionMenuOpen((prev) => !prev);
                    }
                  }}
                  aria-expanded={versions.length > 1 ? versionMenuOpen : undefined}
                  aria-label={`Artifact version v${artifact.version}`}
                  title={
                    versions.length > 1
                      ? 'Switch or restore artifact version'
                      : `Version ${artifact.version}`
                  }
                  className={`inline-flex items-center gap-0.5 rounded-md border border-orbit-border-soft bg-orbit-surface-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-orbit-ink-secondary tabular-nums ${
                    versions.length > 1
                      ? 'cursor-pointer hover:border-orbit-teal/50 hover:text-orbit-teal'
                      : 'cursor-default'
                  }`}
                >
                  <span>v{artifact.version}</span>
                  {versions.length > 1 && <ChevronDown className="h-3 w-3 opacity-70" />}
                </button>

                {versionMenuOpen && versions.length > 1 && (
                  <div
                    role="menu"
                    aria-label="Artifact version history"
                    className="absolute left-0 z-40 mt-1 w-60 rounded-xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl"
                  >
                    <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-orbit-muted-2">
                      <History className="h-3 w-3" />
                      <span>Version history</span>
                    </div>
                    {[...versions].reverse().map((snap) => {
                      const isCurrent = snap.version === artifact.version;
                      return (
                        <button
                          key={snap.version}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            if (!isCurrent) {
                              const restored = restoreArtifactVersionSnapshot(
                                artifact,
                                snap.version
                              );
                              onUpdateArtifact(restored);
                              onNotify?.(
                                `Restored v${snap.version}`,
                                artifact.title
                              );
                            }
                            setVersionMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                            isCurrent
                              ? 'bg-orbit-lavender-soft font-semibold text-orbit-lavender-ink'
                              : 'text-orbit-ink hover:bg-orbit-subtle'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold">
                                v{snap.version}
                              </span>
                              <span className="truncate text-[11.5px]">
                                {snap.updatedAt || 'Snapshot'}
                              </span>
                            </div>
                          </div>
                          {isCurrent ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                          ) : (
                            <RotateCcw className="h-3 w-3 shrink-0 text-orbit-muted-2" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="truncate text-[10.5px] text-orbit-muted-2 sm:text-[11px]">
              {formatArtifactUpdatedLabel(artifact.updatedAt, isRevising)}
            </div>
          </div>
        </div>

        <div className="flex w-full shrink-0 items-center justify-end gap-0.5 sm:w-auto sm:gap-1">
          {artifact.kind !== 'slides' &&
            artifact.kind !== 'table' &&
            primaryCodeBlock?.runnableLanguage && (
              <button
                type="button"
                disabled={sandboxRunning}
                onClick={() => void handleRunInSandbox()}
                aria-label="Run code in isolated sandbox"
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-orbit-teal-soft px-2.5 py-1.5 text-[11px] font-semibold text-orbit-teal transition-colors hover:bg-orbit-teal-strong hover:text-white disabled:cursor-wait disabled:opacity-60 sm:min-h-0 sm:px-2 sm:py-1 sm:text-[11.5px]"
              >
                {sandboxRunning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Play className="h-3 w-3 fill-current" />
                )}
                <span className="hidden sm:inline">Run in Sandbox</span>
              </button>
            )}
          {artifact.kind !== 'slides' && previewableMarkup && !isEditing && (
            <div
              role="group"
              aria-label="HTML artifact view mode"
              className="mr-0.5 flex items-center rounded-lg border border-orbit-border-soft bg-orbit-surface-soft p-0.5"
            >
              <button
                type="button"
                onClick={() => setShowHtmlPreview(true)}
                aria-label="Preview rendered HTML"
                className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:min-h-0 ${
                  showHtmlPreview
                    ? 'bg-orbit-surface font-semibold text-orbit-ink shadow-2xs'
                    : 'text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span className="hidden sm:inline">Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHtmlPreview(false)}
                aria-label="View markup source"
                className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:min-h-0 ${
                  !showHtmlPreview
                    ? 'bg-orbit-surface font-semibold text-orbit-ink shadow-2xs'
                    : 'text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span className="hidden sm:inline">Code</span>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (isEditing) {
                handleCancelManualEdit();
              } else {
                const initialDraft =
                  artifact.kind === 'slides' &&
                  slides.length > 0 &&
                  !parseSlidesFromMarkdown(artifact.content)
                    ? serializeSlidesToMarkdown(artifact.title, slides)
                    : artifact.content;
                setEditDraft(initialDraft);
                setIsEditing(true);
              }
            }}
            aria-label={isEditing ? 'Cancel artifact edit' : 'Edit artifact'}
            className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors sm:min-h-0 sm:px-2 sm:py-1 sm:text-[12px] ${
              isEditing
                ? 'bg-orbit-lavender text-orbit-lavender-text'
                : 'text-orbit-ink-secondary hover:bg-orbit-pill'
            }`}
          >
            {isEditing ? (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Preview</span>
              </>
            ) : (
              <>
                <Edit3 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Edit</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy artifact"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-orbit-muted hover:bg-orbit-pill hover:text-orbit-ink sm:h-7 sm:w-7"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-orbit-teal" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Direct Multi-Format Export Dropdown */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-expanded={exportMenuOpen}
              aria-label="Export artifact in multiple formats"
              title="Export artifact"
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors sm:min-h-0 sm:px-2 sm:py-1 sm:text-[12px] ${
                exportMenuOpen
                  ? 'bg-orbit-lavender text-orbit-lavender-text'
                  : 'text-orbit-ink-secondary hover:bg-orbit-pill'
              }`}
            >
              <Download className="h-3.5 w-3.5 text-orbit-teal" />
              <span className="hidden sm:inline">Export</span>
              <ChevronDown className="h-3 w-3 text-orbit-muted-2" />
            </button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Export formats"
                className="absolute right-0 z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl"
              >
                <div className="px-2.5 py-1 text-[11px] font-semibold text-orbit-muted-2">
                  Direct Export Formats
                </div>

                {artifact.kind === 'image' && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleExportImage('png')}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-teal-soft text-orbit-teal">
                        <ImageIcon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold">PNG Image (.png)</div>
                        <div className="text-[11px] text-orbit-muted-2">Lossless with text layers</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleExportImage('jpg')}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-lavender text-orbit-purple">
                        <ImageIcon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold">JPEG Image (.jpg)</div>
                        <div className="text-[11px] text-orbit-muted-2">Compact photo format</div>
                      </div>
                    </button>
                    {artifact.svgContent && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleExportImage('svg')}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-blue-soft text-orbit-blue-text">
                          <Code2 className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold">Vector SVG (.svg)</div>
                          <div className="text-[11px] text-orbit-muted-2">Scalable editable vector</div>
                        </div>
                      </button>
                    )}
                    <div className="my-1 border-t border-orbit-border-soft" />
                  </>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportPdf}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-lavender text-orbit-purple">
                    <Printer className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">PDF Document (.pdf)</div>
                    <div className="text-[11px] text-orbit-muted-2">Direct PDF download</div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportDocx}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-teal-soft text-orbit-teal">
                    <FileDown className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">Word Document (.docx)</div>
                    <div className="text-[11px] text-orbit-muted-2">Formatted Office doc</div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportXlsx}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-teal-soft text-orbit-teal">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">Excel Workbook (.xlsx)</div>
                    <div className="text-[11px] text-orbit-muted-2">Spreadsheet table export</div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportCsv}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-subtle text-orbit-teal">
                    <Table2 className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">CSV Table (.csv)</div>
                    <div className="text-[11px] text-orbit-muted-2">Comma-separated table</div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportPptx}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-lavender text-orbit-purple">
                    <Presentation className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">PowerPoint Deck (.pptx)</div>
                    <div className="text-[11px] text-orbit-muted-2">Editable slide deck</div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportMarkdown}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-subtle text-orbit-muted">
                    <FileText className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">Markdown (.md)</div>
                    <div className="text-[11px] text-orbit-muted-2">Raw markdown source</div>
                  </div>
                </button>

                <div className="my-1 border-t border-orbit-border-soft" />

                <div className="px-2.5 py-1 text-[11px] font-semibold text-orbit-muted-2">
                  Connected Composio Toolkits
                </div>

                {googleDocsConnected && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exportBusy !== null}
                    onClick={handleExportGoogleDocs}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle disabled:cursor-wait disabled:opacity-60"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-blue-soft text-orbit-blue-text">
                      {exportBusy === 'gdocs' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold">Google Docs</div>
                      <div className="text-[11px] text-orbit-muted-2">Create live doc via Composio</div>
                    </div>
                  </button>
                )}

                {notionConnected && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exportBusy !== null}
                    onClick={handleExportNotion}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-orbit-ink hover:bg-orbit-subtle disabled:cursor-wait disabled:opacity-60"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orbit-slate-soft text-orbit-ink-secondary">
                      {exportBusy === 'notion' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Share2 className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold">Notion Workspace</div>
                      <div className="text-[11px] text-orbit-muted-2">Create live page via Composio</div>
                    </div>
                  </button>
                )}

                {!hasConnectedExportToolkit && (
                  <div className="px-2.5 py-1.5 text-[11.5px] text-orbit-muted-2">
                    No export toolkits connected yet.
                  </div>
                )}

                {(!googleDocsConnected || !notionConnected) && onOpenIntegrations && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onOpenIntegrations();
                    }}
                    className="mt-0.5 flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-medium text-orbit-teal hover:bg-orbit-subtle"
                  >
                    <span>Connect export apps in Integrations</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onShareArtifact?.(artifact, 'Workspace link')}
            aria-label="Share artifact with workspace"
            title="Share"
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink-secondary transition-colors hover:bg-orbit-pill hover:text-orbit-ink sm:min-h-0 sm:px-2 sm:py-1"
          >
            <Share2 className="h-3.5 w-3.5 text-orbit-teal" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={() => onSaveToLibrary(artifact)}
            aria-label="Save artifact to Library"
            title="Save to Library"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-orbit-muted hover:bg-orbit-pill hover:text-orbit-ink sm:h-8 sm:w-8"
          >
            <FolderPlus className="h-4 w-4" />
          </button>

          {showComputerToggle && (
            <button
              type="button"
              onClick={() =>
                setSubView(effectiveSubView === 'computer' ? 'deliverable' : 'computer')
              }
              aria-pressed={effectiveSubView === 'computer'}
              aria-label="Toggle Task Files and Agent Computer"
              title="View all task files and agent computer execution trace"
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors sm:min-h-0 sm:px-2 sm:py-1 sm:text-[12px] ${
                effectiveSubView === 'computer'
                  ? 'bg-orbit-lavender text-orbit-lavender-text'
                  : 'text-orbit-ink-secondary hover:bg-orbit-pill hover:text-orbit-ink'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5 text-orbit-teal" />
              <span className="hidden md:inline">Files</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Artifact Canvas"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-orbit-muted hover:bg-orbit-pill hover:text-orbit-ink sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Multi-Artifact Task Switcher Strip */}
      {effectiveSubView === 'deliverable' && effectiveArtifactList.length > 1 && onSelectArtifact && (
        <div
          aria-label="Task deliverables switcher"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-orbit-border-soft bg-orbit-surface-soft/50 px-3 py-1.5 sm:px-4"
        >
          <span className="shrink-0 text-[10.5px] font-semibold tracking-wide text-orbit-muted-2 uppercase">
            Outputs ({effectiveArtifactList.length})
          </span>
          {effectiveArtifactList.map((item) => {
            const isActiveItem = item.id === artifact.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectArtifact(item.id)}
                className={`inline-flex max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                  isActiveItem
                    ? 'border-orbit-teal/50 bg-orbit-teal-soft text-orbit-teal'
                    : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle hover:text-orbit-ink'
                }`}
              >
                <span className="truncate">{item.title}</span>
                <span className="font-mono text-[10px] opacity-70">v{item.version}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Artifact Body */}
      <div
        className={`flex-1 ${
          effectiveSubView === 'deliverable' && artifact.kind === 'image' && !isEditing
            ? 'flex min-h-0 flex-col overflow-hidden'
            : 'overflow-y-auto p-4 sm:p-5'
        }`}
      >
        {effectiveSubView === 'computer' ? (
          <TaskComputerView
            messages={messages}
            artifactsById={artifactsById ?? { [artifact.id]: artifact }}
            activeArtifact={artifact}
            activeTask={
              activeTask ?? {
                id: 'active-computer',
                title: artifact.title,
                category: 'Task',
                sourcesCount: 0,
                requiresReview: false,
                steps: [],
                reviewSummary: '',
              }
            }
            libraryFiles={libraryFiles}
            onSelectArtifact={(id) => {
              onSelectArtifact?.(id);
              setSubView('deliverable');
            }}
            onOpenSourceFile={onOpenSourceFile}
            onSaveArtifactToLibrary={onSaveToLibrary}
          />
        ) : isEditing ? (
          <div className="flex h-full min-h-[340px] flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orbit-border bg-orbit-surface-soft px-3 py-2">
              <span className="text-[12px] font-medium text-orbit-muted">
                Editing draft — press Cmd/Ctrl+Enter or click Save changes.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelManualEdit}
                  className="cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1 text-[12px] font-medium text-orbit-ink-secondary hover:bg-orbit-pill"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveManualEdit}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-3 py-1 text-[12px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save changes</span>
                </button>
              </div>
            </div>
            <textarea
              aria-label="Edit artifact content"
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveManualEdit();
                }
              }}
              className="min-h-[300px] w-full flex-1 resize-none rounded-xl border border-orbit-border bg-orbit-surface-soft p-4 font-mono text-[13px] leading-relaxed text-orbit-ink focus:border-orbit-teal focus:outline-none"
            />
          </div>
        ) : artifact.kind === 'image' ? (
          <DesignCanvasView
            artifact={artifact}
            libraryFiles={libraryFiles}
            isRevising={isRevising}
            onUpdateArtifact={onUpdateArtifact}
            onSubmitImageEdit={async (payload) => {
              if (onReviseImageArtifact) {
                await onReviseImageArtifact(payload);
              } else {
                onReviseArtifact(payload.instruction);
              }
            }}
            onNotify={onNotify}
            supabaseToken={supabaseToken}
          />
        ) : artifact.kind === 'slides' && slides.length > 0 ? (
          <SlidesStudioView
            artifact={artifact}
            onUpdateArtifact={onUpdateArtifact}
            onNotify={onNotify}
          />
        ) : artifact.kind === 'table' && (hasEmbeddedPipeTable || artifact.tableData) ? (
          <SpreadsheetStudioView
            artifact={artifact}
            onUpdateArtifact={onUpdateArtifact}
            onExportCsv={() => void handleExportCsv()}
            onExportXlsx={() => void handleExportXlsx()}
            onNotify={onNotify}
          />
        ) : showHtmlPreview && previewableMarkup ? (
          <div className="overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface-soft">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orbit-border-soft bg-orbit-surface px-3 py-1.5 text-[11px] font-medium text-orbit-muted">
              <span>Live {previewableMarkup.kind.toUpperCase()} Preview</span>
              <div className="flex items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Preview viewport size"
                  className="flex items-center rounded-md border border-orbit-border-soft bg-orbit-surface-soft p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    aria-label="Desktop preview width"
                    title="Desktop width (100%)"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                      previewViewport === 'desktop'
                        ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                        : 'text-orbit-muted hover:text-orbit-ink'
                    }`}
                  >
                    <Monitor className="h-3 w-3" />
                    <span className="hidden sm:inline">Desktop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('tablet')}
                    aria-label="Tablet preview width"
                    title="Tablet width (768px)"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                      previewViewport === 'tablet'
                        ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                        : 'text-orbit-muted hover:text-orbit-ink'
                    }`}
                  >
                    <Tablet className="h-3 w-3" />
                    <span className="hidden sm:inline">Tablet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    aria-label="Mobile preview width"
                    title="Mobile width (390px)"
                    className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                      previewViewport === 'mobile'
                        ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
                        : 'text-orbit-muted hover:text-orbit-ink'
                    }`}
                  >
                    <Smartphone className="h-3 w-3" />
                    <span className="hidden sm:inline">Mobile</span>
                  </button>
                </div>
              </div>
            </div>
            <div className="flex justify-center bg-orbit-surface-soft/80 p-2 sm:p-3">
              <iframe
                title="Live HTML artifact preview"
                sandbox="allow-scripts"
                srcDoc={previewableMarkup.markup}
                className={`h-[420px] rounded-lg border border-orbit-border-soft bg-white transition-all duration-200 ${
                  previewViewport === 'mobile'
                    ? 'w-[390px] max-w-full shadow-sm'
                    : previewViewport === 'tablet'
                    ? 'w-[768px] max-w-full shadow-sm'
                    : 'w-full'
                }`}
              />
            </div>
          </div>
        ) : artifact.content.trim() ? (
          <div className="space-y-4">
            <MarkdownRenderer content={artifact.content} />
            {sandboxOutput && (
              <div
                aria-label="Sandbox execution output"
                className="overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface-soft"
              >
                <div className="flex items-center justify-between border-b border-orbit-border-soft px-3 py-2 text-[11.5px]">
                  <div className="flex items-center gap-2 font-medium text-orbit-ink">
                    <Terminal className="h-3.5 w-3.5 text-orbit-teal" />
                    <span>Sandbox ({sandboxOutput.language})</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                        sandboxOutput.ok
                          ? 'bg-orbit-teal-soft text-orbit-teal'
                          : 'bg-orbit-danger-soft text-orbit-danger'
                      }`}
                    >
                      exit {sandboxOutput.exitCode ?? (sandboxOutput.ok ? 0 : 1)} · {sandboxOutput.durationMs}ms
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSandboxOutput(null)}
                    aria-label="Dismiss sandbox output"
                    className="cursor-pointer rounded p-0.5 text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {sandboxOutput.error && (
                  <div className="border-b border-orbit-danger-border bg-orbit-danger-soft/70 px-3 py-2 text-[11.5px] text-orbit-danger">
                    {sandboxOutput.error}
                  </div>
                )}
                <pre className="max-h-48 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-orbit-ink">
                  {sandboxOutput.stdout || sandboxOutput.stderr
                    ? [
                        sandboxOutput.stdout ? sandboxOutput.stdout.trimEnd() : '',
                        sandboxOutput.stderr ? `[stderr]\n${sandboxOutput.stderr.trimEnd()}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n')
                    : '(Process exited with no stdout/stderr output)'}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-dashed border-orbit-border bg-orbit-surface-soft/60 p-6 text-center text-[13px] text-orbit-muted-2">
            Waiting for live output from Orbit...
          </div>
        )}
      </div>

      {/* Inline Revision Input (Claude Canvas style, omitted for image Design View which has its own bottom spatial composer) */}
      {showInlineRevision && artifact.kind !== 'image' && (
        <form
          onSubmit={handleRevisionSubmit}
          className="border-t border-orbit-border-soft bg-orbit-surface-soft/70 p-3"
        >
          <div className="flex items-center gap-2 rounded-xl border border-orbit-border bg-orbit-surface px-3 py-1.5 focus-within:border-orbit-teal">
            <input
              type="text"
              aria-label="Ask Orbit to revise artifact"
              value={revisionInput}
              disabled={isRevising}
              onChange={(e) => setRevisionInput(e.target.value)}
              placeholder={
                isRevising
                  ? 'Orbit is revising this artifact...'
                  : 'Ask Orbit to revise this artifact...'
              }
              className="w-full bg-transparent text-[13px] text-orbit-ink placeholder:text-orbit-faint focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isRevising || !revisionInput.trim()}
              aria-label="Apply artifact revision"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-orbit-cta text-orbit-cta-text transition-colors hover:bg-orbit-cta-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isRevising ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
