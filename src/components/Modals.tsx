import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CalendarClock,
  Check,
  Columns3,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Folder,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  Moon,
  Pencil,
  Play,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { extractEmailsFromResult, ParsedReadTestOutcome } from '../utils/emailFormatter';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  ActiveWorkspaceTask,
  AgentMode,
  AutomationRule,
  InlineApprovalRequest,
  IntegrationItem,
  LibraryFile,
  OrbitView,
  RecentTask,
  ScheduleItem,
  SettingsTab,
  ThemeMode,
  ToastVariant,
  WorkspaceLayoutMode,
} from '../types/orbit';
import {
  ComposioStatusResponse,
  ComposioToolSummary,
  INTEGRATION_CAPABILITY_META,
  getToolkitForIntegration,
  pickToolForIntegration,
} from '../utils/composio';
import { IntegrationBrandIcon, LibraryFileBadge } from './OrbitIcons';
import {
  computeNextRunAt,
  formatNextRunLabel,
  validateScheduleCadence,
} from '../utils/schedulerEngine';
import {
  isDuplicateAutomationPair,
  isDuplicateScheduleTitle,
} from '../utils/orbitState';

export interface IntegrationsBackendStatus {
  composioConfigured: boolean;
  composioMode?: string;
  composioAuthenticated?: boolean;
  geminiConfigured: boolean;
  supabaseConfigured?: boolean;
  connectedToolkits: string[];
  availableReadWriteApps: string[];
}

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalShell({ title, subtitle, onClose, children }: ModalShellProps) {
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-[1.5px] sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-[540px] overflow-y-auto rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold text-orbit-ink">{title}</h2>
            {subtitle && (
              <p className="mt-1 text-[13px] text-orbit-muted">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-orbit-muted-2 hover:bg-orbit-pill hover:text-orbit-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

export function ReviewModal({
  task,
  pendingApproval,
  onClose,
  onApprove,
}: {
  task: ActiveWorkspaceTask;
  pendingApproval?: InlineApprovalRequest | null;
  onClose: () => void;
  onApprove: (editedMessage: string) => Promise<{ ok: boolean; error?: string } | void> | void;
}) {
  const initialDraft =
    (typeof pendingApproval?.toolArguments?.markdown_text === 'string' &&
      pendingApproval.toolArguments.markdown_text) ||
    (typeof pendingApproval?.toolArguments?.text === 'string' &&
      pendingApproval.toolArguments.text) ||
    (typeof pendingApproval?.toolArguments?.content === 'string' &&
      pendingApproval.toolArguments.content) ||
    pendingApproval?.payloadPreview ||
    task.reviewSummary;
  const [draft, setDraft] = useState(initialDraft);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setDispatchError(null);
    try {
      const result = await onApprove(draft);
      if (result && result.ok === false) {
        setDispatchError(result.error || 'Failed to dispatch external action.');
      }
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : 'Unable to complete external action.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      title={pendingApproval ? `Review: ${pendingApproval.actionTitle}` : 'Review before sending'}
      subtitle={
        pendingApproval
          ? `${pendingApproval.integrationName} · ${task.title}`
          : `${task.title} • ${task.sourcesCount} ${task.sourcesCount === 1 ? 'source' : 'sources'}`
      }
      onClose={onClose}
    >
      <div className="rounded-xl border border-orbit-lavender-border bg-orbit-lavender-soft p-3.5">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-orbit-lavender-text">
          <ShieldCheck className="h-4 w-4 text-orbit-lavender-accent" />
          <span>
            {pendingApproval
              ? `Ready to dispatch via ${pendingApproval.integrationName}${
                  pendingApproval.toolSlug ? ` (${pendingApproval.toolSlug})` : ''
                }`
              : 'Confirmation required by your privacy settings'}
          </span>
        </div>
      </div>

      {dispatchError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-[12.5px] text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{dispatchError}</span>
        </div>
      )}

      <div className="mt-4">
        <label
          htmlFor="review-dispatch-draft"
          className="block text-[12.5px] font-medium text-orbit-ink-secondary"
        >
          {pendingApproval
            ? `Payload to send to ${pendingApproval.integrationName}`
            : 'Message & summary to dispatch'}
        </label>
        <textarea
          id="review-dispatch-draft"
          rows={5}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface p-3 text-[13.5px] leading-relaxed text-orbit-ink focus:border-orbit-teal focus:outline-none"
        />
      </div>

      <div className="mt-5 flex items-center justify-end gap-2.5">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onClose}
          className="cursor-pointer rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isSubmitting || !draft.trim()}
          onClick={() => void handleConfirm()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          <span>{isSubmitting ? 'Dispatching...' : 'Approve & send'}</span>
        </button>
      </div>
    </ModalShell>
  );
}

export function FilePreviewModal({
  file,
  onClose,
  onUseInTask,
  onOpenInCanvas,
  onRemove,
  onRenameFile,
  onDownloadFile,
}: {
  file: LibraryFile;
  onClose: () => void;
  onUseInTask: (file: LibraryFile) => void;
  onOpenInCanvas?: (file: LibraryFile) => void;
  onRemove: (id: string) => void;
  onRenameFile?: (id: string, newName: string) => { ok: boolean; error?: string } | void;
  onDownloadFile?: (file: LibraryFile) => void;
}) {
  const [showRaw, setShowRaw] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(file.name);
  const [renameError, setRenameError] = useState<string | null>(null);

  useEffect(() => {
    setDraftName(file.name);
    setEditingName(false);
    setRenameError(null);
  }, [file.id, file.name]);

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      setRenameError('File name cannot be empty.');
      return;
    }
    const res = onRenameFile?.(file.id, trimmed);
    if (res && !res.ok) {
      setRenameError(res.error || 'Could not rename file.');
      return;
    }
    setEditingName(false);
    setRenameError(null);
  };

  return (
    <ModalShell
      title={file.name}
      subtitle={`${file.typeLabel} • ${file.sizeLabel} • Added ${file.addedDate}`}
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-3 rounded-xl border border-orbit-border bg-orbit-surface-soft p-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <LibraryFileBadge
            extension={file.extension}
            name={file.name}
            typeLabel={file.typeLabel}
            base64Data={file.base64Data}
            mimeType={file.mimeType}
            content={file.content}
          />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-orbit-ink">
              Indexed in Orbit Library
            </div>
            <div className="text-[12px] text-orbit-muted">
              {file.location} • Available as context for tasks & schedules
            </div>
          </div>
        </div>
        {onRenameFile && !editingName && (
          <button
            type="button"
            onClick={() => {
              setDraftName(file.name);
              setRenameError(null);
              setEditingName(true);
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1.5 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
          >
            <Pencil className="h-3 w-3" />
            <span>Rename</span>
          </button>
        )}
      </div>

      {editingName && (
        <form onSubmit={handleRenameSubmit} className="mt-3 space-y-2 rounded-xl border border-orbit-border bg-orbit-surface-soft p-3">
          <label
            htmlFor="file-preview-rename-input"
            className="block text-[12px] font-medium text-orbit-ink-secondary"
          >
            File name
          </label>
          <div className="flex items-center gap-2">
            <input
              id="file-preview-rename-input"
              autoFocus
              type="text"
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                if (renameError) setRenameError(null);
              }}
              className="min-w-0 flex-1 rounded-lg border border-orbit-teal bg-orbit-surface px-3 py-1.5 text-[13px] text-orbit-ink focus:outline-none"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-orbit-cta px-3 py-1.5 text-[12.5px] font-medium text-orbit-cta-text"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingName(false);
                setRenameError(null);
              }}
              className="cursor-pointer rounded-lg border border-orbit-border px-2.5 py-1.5 text-[12.5px] text-orbit-muted hover:text-orbit-ink"
            >
              Cancel
            </button>
          </div>
          {renameError && (
            <p role="alert" className="text-[11.5px] font-medium text-orbit-danger">
              {renameError}
            </p>
          )}
        </form>
      )}

      <div className="mt-4">
        <div className="text-[12.5px] font-semibold text-orbit-ink-secondary">
          Orbit document overview
        </div>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-orbit-muted">
          {file.summary ||
            'Document indexed and ready for Orbit semantic search, comparisons, and automated summaries.'}
        </p>
      </div>

      {(() => {
        const isImage =
          Boolean(file.mimeType?.startsWith('image/')) ||
          /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name);
        const imageSrc = file.base64Data
          ? `data:${file.mimeType || 'image/png'};base64,${file.base64Data}`
          : file.mimeType === 'image/svg+xml' && file.content?.includes('<svg')
          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.content)}`
          : null;

        if (isImage && imageSrc) {
          return (
            <div className="mt-4 overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface-soft p-3">
              <div className="mb-2 text-[12px] font-semibold text-orbit-ink-secondary">
                Visual preview
              </div>
              <div className="flex max-h-72 items-center justify-center overflow-hidden rounded-lg bg-orbit-canvas/70 p-2">
                <img
                  src={imageSrc}
                  alt={file.name}
                  className="max-h-64 max-w-full rounded-md object-contain shadow-xs"
                />
              </div>
            </div>
          );
        }

        if (file.content) {
          return (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-orbit-ink-secondary">
                  Extracted content preview
                </span>
                <button
                  type="button"
                  onClick={() => setShowRaw((prev) => !prev)}
                  className="cursor-pointer text-[11.5px] font-medium text-orbit-teal hover:underline"
                >
                  {showRaw ? 'Formatted view' : 'Raw source'}
                </button>
              </div>
              <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-orbit-border bg-orbit-surface-soft p-3.5 text-[12.5px] leading-relaxed text-orbit-ink-body">
                {showRaw ? (
                  <pre className="whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-orbit-ink-body">
                    {file.content.slice(0, 3000)}
                    {file.content.length > 3000 ? '\n…' : ''}
                  </pre>
                ) : (
                  <MarkdownRenderer content={file.content.slice(0, 3000)} />
                )}
              </div>
            </div>
          );
        }

        return null;
      })()}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-orbit-border-subtle pt-4">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onRemove(file.id);
              onClose();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-medium text-orbit-danger hover:bg-orbit-danger-soft"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove</span>
          </button>
          {onDownloadFile && (
            <button
              type="button"
              onClick={() => onDownloadFile(file)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border px-3 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
          >
            Close
          </button>
          {onOpenInCanvas &&
            (Boolean(file.mimeType?.startsWith('image/')) ||
              /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)) &&
            Boolean(file.base64Data || file.content) && (
              <button
                type="button"
                onClick={() => {
                  onOpenInCanvas(file);
                  onClose();
                }}
                className="cursor-pointer rounded-xl border border-orbit-teal-border bg-orbit-teal-soft px-4 py-2 text-[13px] font-medium text-orbit-teal hover:bg-orbit-teal/15"
              >
                Open in Canvas
              </button>
            )}
          <button
            type="button"
            onClick={() => {
              onUseInTask(file);
              onClose();
            }}
            className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
          >
            Summarize with Orbit
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function IntegrationManageModal({
  integration,
  onClose,
  onToggle,
  onSyncNow,
  composioStatus,
  composioTools = [],
  backendStatus,
  supabaseToken,
  onNotify,
  onMarkConnected,
}: {
  integration: IntegrationItem;
  onClose: () => void;
  onToggle: (id: string) => void;
  onSyncNow: (item: IntegrationItem) => void;
  composioStatus?: ComposioStatusResponse | null;
  composioTools?: ComposioToolSummary[];
  backendStatus?: IntegrationsBackendStatus | null;
  supabaseToken?: string | null;
  onNotify?: (title: string, description?: string, variant?: ToastVariant) => void;
  onMarkConnected?: (id: string, connected: boolean, lastSynced?: string) => void;
}) {
  const isComposio = integration.id === 'int-composio';
  const isWebSearch = integration.id === 'int-web-search';
  const meta = INTEGRATION_CAPABILITY_META[integration.id];
  const toolkit = getToolkitForIntegration(integration.id);

  const composioConfigured = Boolean(
    backendStatus?.composioConfigured ?? composioStatus?.configured
  );
  const geminiConfigured = Boolean(backendStatus?.geminiConfigured);
  const readMissingBackend = isWebSearch ? !geminiConfigured : !composioConfigured;
  const writeMissingBackend = !composioConfigured;
  const liveToolkitConnected = Boolean(
    toolkit &&
      backendStatus?.connectedToolkits?.some(
        (t) => t.toLowerCase() === toolkit.toLowerCase()
      )
  );

  const defaultReadTool = pickToolForIntegration(composioTools, integration.id, 'read');
  const defaultWriteTool = pickToolForIntegration(composioTools, integration.id, 'write');

  const [connecting, setConnecting] = useState(false);
  const [connectUrl, setConnectUrl] = useState<string | null>(null);
  const [connectMessage, setConnectMessage] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);

  const [readQuery, setReadQuery] = useState(
    isWebSearch ? 'Latest enterprise AI workspace benchmarks 2026' : ''
  );
  const [readLoading, setReadLoading] = useState(false);
  const [readResult, setReadResult] = useState<string | null>(null);
  const [readOutcome, setReadOutcome] = useState<ParsedReadTestOutcome | null>(null);
  const [readWebResult, setReadWebResult] = useState<{
    answer: string;
    sources: Array<{ title: string; url: string }>;
  } | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  const [writeText, setWriteText] = useState('');
  const [writeConfirmed, setWriteConfirmed] = useState(false);
  const [writeLoading, setWriteLoading] = useState(false);
  const [writeResult, setWriteResult] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);

  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
  };

  const handleAuthorizeOAuth = async () => {
    setConnecting(true);
    setConnectUrl(null);
    setConnectMessage(null);
    setConnectError(null);
    try {
      const res = await fetch(`/api/integrations/${integration.id}/connect`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        connectUrl?: string;
        connected?: boolean;
        message?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setConnectError(
          data?.error || `Unable to start ${integration.name} OAuth flow (HTTP ${res.status}).`
        );
        return;
      }

      if (data.connectUrl) {
        let safeHref: string | null = null;
        try {
          const parsed = new URL(data.connectUrl);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            safeHref = parsed.toString();
          }
        } catch {
          safeHref = null;
        }
        if (!safeHref) {
          setConnectError(`Received invalid OAuth URL for ${integration.name}.`);
          return;
        }
        setConnectUrl(safeHref);
        setConnectMessage(
          data.message ||
            `Open the ${integration.name} authorization link below in a new tab, complete consent, then click Sync now.`
        );
        onNotify?.(`OAuth link ready for ${integration.name}`);
      } else if (data.connected) {
        onMarkConnected?.(integration.id, true, 'Live connected');
        setConnectMessage(data.message || `${integration.name} is active.`);
        onNotify?.(`Connected ${integration.name}`);
      }
    } catch {
      setConnectError('Network error reaching Orbit server.');
    } finally {
      setConnecting(false);
    }
  };

  const handleRunRead = async () => {
    setReadLoading(true);
    setReadError(null);
    setReadResult(null);
    setReadOutcome(null);
    setReadWebResult(null);
    setShowRawJson(false);
    try {
      const res = await fetch(`/api/integrations/${integration.id}/action`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          operation: 'read',
          query: readQuery.trim() || undefined,
          text: readQuery.trim() || undefined,
          toolSlug: defaultReadTool?.slug,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        toolSlug?: string;
        result?: unknown;
      } | null;
      if (!res.ok || !data?.ok) {
        const msg = data?.error || `Read failed (HTTP ${res.status}).`;
        setReadError(msg);
        onNotify?.(`${integration.name} read failed`, msg, 'error');
        return;
      }
      const outcome = extractEmailsFromResult(data.result);
      setReadOutcome(outcome);

      if (
        isWebSearch &&
        data.result &&
        typeof data.result === 'object' &&
        'answer' in data.result &&
        typeof (data.result as { answer?: unknown }).answer === 'string'
      ) {
        const resObj = data.result as {
          answer: string;
          sources?: Array<{ title?: string; url?: string }>;
        };
        if (!resObj.answer.trim()) {
          const emptyMsg =
            'Live web search returned an empty answer. Please try a different query.';
          setReadError(emptyMsg);
          onNotify?.('Web search returned no answer', emptyMsg, 'error');
          return;
        }
        setReadWebResult({
          answer: resObj.answer,
          sources: Array.isArray(resObj.sources)
            ? resObj.sources
                .filter((s): s is { title?: string; url: string } => typeof s?.url === 'string')
                .map((s) => ({ title: s.title || s.url, url: s.url }))
            : [],
        });
      } else if (isWebSearch) {
        const emptyMsg =
          'Live web search returned an unexpected empty payload. Please try again.';
        setReadError(emptyMsg);
        onNotify?.('Web search failed', emptyMsg, 'error');
        return;
      }

      setReadResult(JSON.stringify(data.result, null, 2));
      onNotify?.(`${integration.name} read succeeded`, undefined, 'success');
    } catch {
      const errMsg = 'Unable to reach server for read action.';
      setReadError(errMsg);
      onNotify?.(`${integration.name} read failed`, errMsg, 'error');
    } finally {
      setReadLoading(false);
    }
  };

  const handleRunWrite = async () => {
    if (!writeConfirmed) {
      setWriteError('Please confirm Orbit may perform this write action first.');
      return;
    }
    if (!writeText.trim()) {
      setWriteError('Enter a payload or message to write.');
      return;
    }
    setWriteLoading(true);
    setWriteError(null);
    setWriteResult(null);
    try {
      const res = await fetch(`/api/integrations/${integration.id}/action`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          operation: 'write',
          confirmed: true,
          text: writeText.trim(),
          toolSlug: defaultWriteTool?.slug,
          arguments: { text: writeText.trim() },
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        result?: unknown;
      } | null;
      if (!res.ok || !data?.ok) {
        const msg = data?.error || `Write failed (HTTP ${res.status}).`;
        setWriteError(msg);
        onNotify?.(`${integration.name} write failed`, msg, 'error');
        return;
      }
      setWriteResult(JSON.stringify(data.result, null, 2));
      setWriteConfirmed(false);
      onNotify?.(`${integration.name} write executed`, undefined, 'success');
    } catch {
      const errMsg = 'Unable to reach server for write action.';
      setWriteError(errMsg);
      onNotify?.(`${integration.name} write failed`, errMsg, 'error');
    } finally {
      setWriteLoading(false);
    }
  };

  return (
    <ModalShell
      title={
        integration.connected
          ? `Manage ${integration.name}`
          : `Connect ${integration.name}`
      }
      subtitle={integration.description}
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-3.5 rounded-xl border border-orbit-border bg-orbit-surface-soft p-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <IntegrationBrandIcon iconKey={integration.iconKey} />
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-orbit-ink">
              {integration.name}
            </div>
            <div className="text-[12.5px] text-orbit-muted">
              {integration.permissionText}
            </div>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            (isWebSearch && geminiConfigured) ||
            (isComposio && composioConfigured && (backendStatus?.composioAuthenticated ?? true)) ||
            liveToolkitConnected
              ? 'bg-orbit-teal-soft text-orbit-teal'
              : 'bg-orbit-pill text-orbit-muted'
          }`}
        >
          {isWebSearch
            ? geminiConfigured
              ? 'Live Gemini Search'
              : 'Setup needed'
            : isComposio
            ? composioConfigured && (backendStatus?.composioAuthenticated ?? true)
              ? 'Live Server Proxy'
              : 'Setup needed'
            : liveToolkitConnected
            ? 'Live OAuth Active'
            : composioConfigured && (backendStatus?.composioAuthenticated ?? true)
            ? 'Ready to Authorize'
            : 'Requires COMPOSIO_API_KEY'}
        </span>
      </div>

      {isComposio ? (
        <div className="mt-4 space-y-3">
          <div className="space-y-2 rounded-xl border border-orbit-lavender-border bg-orbit-lavender-soft p-3.5 text-[12.5px] text-orbit-ink-secondary">
            <div className="flex items-center gap-2 font-medium text-orbit-lavender-text">
              <ShieldCheck className="h-4 w-4 text-orbit-lavender-accent" />
              <span>
                {composioConfigured
                  ? `Server proxy active (${composioStatus?.mode === 'consumer-mcp' ? 'Composio MCP' : 'Composio REST v3'})`
                  : 'Server environment setup required'}
              </span>
            </div>
            <p className="leading-relaxed text-orbit-muted">
              {composioConfigured
                ? 'Your Composio API key stays securely on the backend server. Orbit proxies tool discovery, OAuth connections, and read/write execution.'
                : 'Set the COMPOSIO_API_KEY environment variable on your server (.env or deployment Secrets) to enable live OAuth connections plus real read and write across Google Drive, Gmail, Calendar, Slack, and Notion.'}
            </p>
          </div>

          {composioTools.length > 0 && (
            <div className="rounded-xl border border-orbit-border bg-orbit-surface-soft p-3">
              <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-orbit-ink">
                <span>Available Composio tools</span>
                <span className="rounded-full bg-orbit-teal-soft px-2 py-0.5 text-[11px] font-medium text-orbit-teal tabular-nums">
                  {composioTools.length}
                </span>
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {composioTools.slice(0, 8).map((tool) => (
                  <div
                    key={tool.slug}
                    className="flex items-center justify-between gap-2 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1.5 text-[12px]"
                  >
                    <span className="truncate font-mono text-orbit-ink">{tool.slug}</span>
                    <span className="shrink-0 rounded-full bg-orbit-pill px-2 py-0.5 text-[10.5px] font-medium text-orbit-muted">
                      {tool.toolkit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-2 rounded-xl border border-orbit-lavender-border bg-orbit-lavender-soft p-3.5 text-[12.5px] text-orbit-ink-secondary">
          <div className="flex items-center gap-2 font-medium text-orbit-lavender-text">
            <ShieldCheck className="h-4 w-4 text-orbit-lavender-accent" />
            <span>
              {isWebSearch ? 'Grounded live search via Gemini' : 'Scoped OAuth read & write'}
            </span>
          </div>
          <p className="leading-relaxed text-orbit-muted">
            {isWebSearch
              ? 'Uses Google Search grounding on the server when GEMINI_API_KEY is configured.'
              : `Authorize ${integration.name} via Composio OAuth so Orbit can read context and execute confirmed write actions.`}
          </p>
        </div>
      )}

      {/* OAuth Authorize Status & Link */}
      {!isWebSearch && !isComposio && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={connecting || !composioConfigured}
              title={
                !composioConfigured
                  ? 'Requires COMPOSIO_API_KEY on the server before starting OAuth'
                  : undefined
              }
              onClick={handleAuthorizeOAuth}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-teal-strong bg-orbit-teal-soft px-3.5 py-2 text-[12.5px] font-medium text-orbit-teal transition-colors hover:bg-orbit-teal-strong hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {connecting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" />
              )}
              <span>Authorize via OAuth</span>
            </button>
            {connectUrl && (
              <a
                href={connectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-orbit-teal-strong px-3.5 py-2 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90"
              >
                <span>Open authorization page</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
          {!composioConfigured && (
            <p className="text-[11.5px] text-orbit-muted">
              Set <code className="font-mono text-orbit-ink">COMPOSIO_API_KEY</code> on the server to enable OAuth authorization.
            </p>
          )}
          {connectMessage && (
            <p className="rounded-lg bg-orbit-teal-soft px-3 py-2 text-[12px] text-orbit-teal">
              {connectMessage}
            </p>
          )}
          {connectError && (
            <p className="flex items-start gap-1.5 rounded-lg bg-orbit-danger-soft px-3 py-2 text-[12px] text-orbit-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{connectError}</span>
            </p>
          )}
        </div>
      )}

      {/* Live Read & Write Tester */}
      <div className="mt-4 space-y-3 rounded-xl border border-orbit-border bg-orbit-surface-soft p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-semibold text-orbit-ink">
            Live Read & Write Tester
          </span>
          {readMissingBackend && (
            <span className="rounded-full bg-orbit-pill px-2 py-0.5 text-[10.5px] font-medium text-orbit-muted">
              {isWebSearch ? 'Requires GEMINI_API_KEY' : 'Requires COMPOSIO_API_KEY'}
            </span>
          )}
        </div>

        {readMissingBackend && (
          <p className="rounded-lg border border-orbit-border bg-orbit-surface px-3 py-2 text-[12px] text-orbit-muted">
            {isWebSearch
              ? 'Add GEMINI_API_KEY on the server to run live Google Search grounding checks.'
              : 'Configure COMPOSIO_API_KEY on the server to run live connector read and write actions.'}
          </p>
        )}

        {/* Read test */}
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label={`Read query for ${integration.name}`}
              value={readQuery}
              onChange={(e) => setReadQuery(e.target.value)}
              placeholder={
                isWebSearch
                  ? 'Enter web search query...'
                  : meta?.readLabel || 'Optional read filter or query...'
              }
              className="min-w-0 flex-1 rounded-xl border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
            />
            <button
              type="button"
              disabled={readLoading || readMissingBackend}
              title={
                readMissingBackend
                  ? isWebSearch
                    ? 'Configure GEMINI_API_KEY on the server to search web'
                    : 'Configure COMPOSIO_API_KEY on the server to run read tests'
                  : undefined
              }
              onClick={handleRunRead}
              className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-orbit-border-strong bg-orbit-surface px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar disabled:cursor-not-allowed disabled:opacity-50"
            >
              {readLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{isWebSearch ? 'Search Web' : 'Run Read Test'}</span>
            </button>
          </div>
          {readError && (
            <p className="rounded-lg bg-orbit-danger-soft px-2.5 py-1.5 text-[12px] text-orbit-danger">
              {readError}
            </p>
          )}
          {readOutcome?.isEmailList ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-center justify-between rounded-lg bg-orbit-teal-soft/70 px-2.5 py-1.5 text-[11.5px] font-medium text-orbit-teal">
                <div className="flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" />
                  <span>
                    {readOutcome.summaryMessage ||
                      `${readOutcome.emails.length} ${
                        readOutcome.emails.length === 1 ? 'email' : 'emails'
                      } retrieved from inbox`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="cursor-pointer text-[11px] font-medium underline hover:text-orbit-ink"
                >
                  {showRawJson ? 'Hide raw JSON' : 'View raw JSON'}
                </button>
              </div>

              {readOutcome.emails.length > 0 ? (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-0.5">
                  {readOutcome.emails.map((email) => (
                    <div
                      key={email.id}
                      className="rounded-xl border border-orbit-border bg-orbit-surface p-2.5 shadow-2xs transition-colors hover:border-orbit-teal/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {email.unread && (
                            <span
                              title="Unread"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-orbit-teal"
                            />
                          )}
                          <h5 className="truncate text-[12.5px] font-semibold text-orbit-ink">
                            {email.subject}
                          </h5>
                        </div>
                        <span className="shrink-0 font-mono text-[10.5px] text-orbit-muted-2">
                          {email.date}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-orbit-muted">
                        <span className="font-medium text-orbit-ink-secondary">{email.from}</span>
                        {email.to && (
                          <span className="truncate text-orbit-muted-2">→ {email.to}</span>
                        )}
                      </div>
                      {email.snippet && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-orbit-ink-body">
                          {email.snippet}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-orbit-border bg-orbit-surface px-3 py-3 text-center text-[12px] text-orbit-muted">
                  No emails matched this Gmail query.
                </div>
              )}

              {showRawJson && readResult && (
                <pre className="max-h-36 overflow-auto rounded-lg border border-orbit-border bg-orbit-surface p-2.5 font-mono text-[10.5px] leading-relaxed text-orbit-ink">
                  {readResult}
                </pre>
              )}
            </div>
          ) : readWebResult ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-center justify-between rounded-lg bg-orbit-teal-soft/70 px-2.5 py-1.5 text-[11.5px] font-medium text-orbit-teal">
                <div className="flex items-center gap-1.5">
                  <Search className="h-3.5 w-3.5" />
                  <span>
                    Grounded answer · {readWebResult.sources.length}{' '}
                    {readWebResult.sources.length === 1 ? 'source' : 'sources'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="cursor-pointer text-[11px] font-medium underline hover:text-orbit-ink"
                >
                  {showRawJson ? 'Hide raw JSON' : 'View raw JSON'}
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-orbit-border bg-orbit-surface p-3 text-[12px] leading-relaxed text-orbit-ink">
                {readWebResult.answer}
              </div>
              {readWebResult.sources.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {readWebResult.sources.slice(0, 6).map((src, idx) => (
                    <a
                      key={`${src.url}-${idx}`}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-lg border border-orbit-border bg-orbit-surface px-2 py-1 text-[11px] text-orbit-teal hover:bg-orbit-pill"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="truncate">{src.title}</span>
                    </a>
                  ))}
                </div>
              )}
              {showRawJson && readResult && (
                <pre className="max-h-36 overflow-auto rounded-lg border border-orbit-border bg-orbit-surface p-2.5 font-mono text-[10.5px] leading-relaxed text-orbit-ink">
                  {readResult}
                </pre>
              )}
            </div>
          ) : readResult ? (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-orbit-muted-2">
                <span>Read result output</span>
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="cursor-pointer text-[10.5px] underline hover:text-orbit-ink"
                >
                  {showRawJson ? 'Compact view' : 'Expand view'}
                </button>
              </div>
              <pre
                className={`overflow-auto rounded-lg border border-orbit-border bg-orbit-surface p-2.5 text-[11px] leading-relaxed text-orbit-ink ${
                  showRawJson ? 'max-h-52' : 'max-h-28'
                }`}
              >
                {readResult}
              </pre>
            </div>
          ) : null}
        </div>

        {/* Write test (non-search apps) */}
        {!isWebSearch && (
          <div className="space-y-2 border-t border-orbit-border-subtle pt-3">
            <input
              type="text"
              aria-label={`Write payload for ${integration.name}`}
              value={writeText}
              onChange={(e) => setWriteText(e.target.value)}
              placeholder={
                meta?.writePlaceholder || `Content to write in ${integration.name}...`
              }
              className="w-full rounded-xl border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
            />
            <label className="flex cursor-pointer items-start gap-2 text-[12px] text-orbit-ink-secondary">
              <input
                type="checkbox"
                checked={writeConfirmed}
                onChange={(e) => {
                  setWriteConfirmed(e.target.checked);
                  if (writeError) setWriteError(null);
                }}
                className="mt-0.5 rounded border-orbit-border accent-orbit-teal-strong"
              />
              <span>
                I confirm Orbit may execute this write action in {integration.name}
              </span>
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={writeLoading || writeMissingBackend}
                title={
                  writeMissingBackend
                    ? 'Configure COMPOSIO_API_KEY on the server to run write actions'
                    : undefined
                }
                onClick={handleRunWrite}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {writeLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Execute Write</span>
              </button>
            </div>
            {writeError && (
              <p className="rounded-lg bg-orbit-danger-soft px-2.5 py-1.5 text-[12px] text-orbit-danger">
                {writeError}
              </p>
            )}
            {writeResult && (
              <pre className="max-h-36 overflow-auto rounded-lg border border-orbit-border bg-orbit-surface p-2.5 text-[11px] leading-relaxed text-orbit-ink">
                {writeResult}
              </pre>
            )}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {integration.connected ? (
          <>
            <button
              type="button"
              onClick={() => {
                onToggle(integration.id);
                onClose();
              }}
              className="cursor-pointer rounded-xl border border-orbit-danger-border bg-orbit-surface px-4 py-2 text-[13px] font-medium text-orbit-danger hover:bg-orbit-danger-soft"
            >
              Disconnect
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  onSyncNow(integration);
                  onClose();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-4 py-2 text-[13px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Sync now</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={(!isComposio && !isWebSearch && !composioConfigured) || (isWebSearch && !geminiConfigured)}
              onClick={() => {
                if (isComposio) {
                  onSyncNow(integration);
                  onClose();
                } else if (isWebSearch) {
                  onToggle(integration.id);
                  onClose();
                } else {
                  void handleAuthorizeOAuth();
                }
              }}
              className="cursor-pointer rounded-xl bg-orbit-teal-strong px-5 py-2 text-[13px] font-medium text-white hover:bg-orbit-teal-strong-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isComposio
                ? composioConfigured
                  ? 'Verify & Sync Composio'
                  : 'Check Server Connection'
                : isWebSearch
                ? 'Enable Web search'
                : 'Authorize & Connect'}
            </button>
          </>
        )}
      </div>
    </ModalShell>
  );
}

export function CreateScheduleModal({
  initialTitle = '',
  initialPrompt = '',
  editingSchedule = null,
  existingSchedules = [],
  onClose,
  onCreate,
  onSave,
}: {
  initialTitle?: string;
  initialPrompt?: string;
  editingSchedule?: ScheduleItem | null;
  existingSchedules?: ScheduleItem[];
  onClose: () => void;
  onCreate: (
    title: string,
    cadence: string,
    iconType: ScheduleItem['iconType'],
    prompt?: string
  ) => void;
  onSave?: (
    id: string,
    updates: {
      title: string;
      cadence: string;
      iconType: ScheduleItem['iconType'];
      prompt?: string;
    }
  ) => void;
}) {
  const isEditing = Boolean(editingSchedule);
  const [title, setTitle] = useState(editingSchedule?.title ?? initialTitle);
  const [cadence, setCadence] = useState(
    editingSchedule?.cadence ?? 'Every Monday, 9:00 AM'
  );
  const [iconType, setIconType] = useState<ScheduleItem['iconType']>(
    editingSchedule?.iconType ?? 'doc'
  );
  const [prompt, setPrompt] = useState(editingSchedule?.prompt ?? initialPrompt);
  const [error, setError] = useState<string | null>(null);

  const cadenceCheck = validateScheduleCadence(cadence);
  const previewDate = cadenceCheck.valid ? computeNextRunAt(cadence.trim()) : null;
  const previewLabel = cadenceCheck.valid
    ? formatNextRunLabel(previewDate, cadence.trim() || 'Every Monday, 9:00 AM')
    : 'Invalid cadence';
  const cadencePresets = [
    'Every 1 minute',
    'Every 15 minutes',
    'Hourly',
    'Every day, 9:00 AM',
    'Every Monday, 9:00 AM',
    'First day of month, 10:00 AM',
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !cadence.trim()) {
      setError('Please enter both a schedule name and cadence.');
      return;
    }
    if (
      existingSchedules.length > 0 &&
      isDuplicateScheduleTitle(existingSchedules, title, editingSchedule?.id)
    ) {
      setError(`A schedule named "${title.trim()}" already exists.`);
      return;
    }
    const validation = validateScheduleCadence(cadence);
    if (!validation.valid) {
      setError(validation.reason || 'Please enter a valid schedule cadence.');
      return;
    }
    if (isEditing && editingSchedule && onSave) {
      onSave(editingSchedule.id, {
        title: title.trim(),
        cadence: cadence.trim(),
        iconType,
        prompt: prompt.trim() || undefined,
      });
    } else {
      onCreate(title, cadence, iconType, prompt);
    }
    onClose();
  };

  return (
    <ModalShell
      title={isEditing ? 'Edit schedule' : 'Create schedule'}
      subtitle={
        isEditing
          ? 'Update this recurring task, cadence, or prompt instructions.'
          : 'Set up a recurring task Orbit runs automatically in the background.'
      }
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[13px] font-medium text-orbit-ink-secondary">
            Schedule name
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g., Weekly competitor brief"
            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="block text-[13px] font-medium text-orbit-ink-secondary">
              Cadence
            </label>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${
                cadenceCheck.valid
                  ? 'bg-orbit-pill text-orbit-teal'
                  : 'bg-orbit-danger-soft text-orbit-danger'
              }`}
            >
              {previewLabel}
            </span>
          </div>
          <input
            type="text"
            value={cadence}
            onChange={(e) => {
              setCadence(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g., Every 5 minutes or Every Monday, 9:00 AM"
            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {cadencePresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setCadence(preset);
                  if (error) setError(null);
                }}
                className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                  cadence.trim().toLowerCase() === preset.toLowerCase()
                    ? 'border-orbit-teal-border bg-orbit-teal-soft text-orbit-teal'
                    : 'border-orbit-border bg-orbit-surface-soft text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium text-orbit-ink-secondary">
            Category
          </label>
          <select
            value={iconType}
            onChange={(e) => setIconType(e.target.value as ScheduleItem['iconType'])}
            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
          >
            <option value="doc">Research & documents</option>
            <option value="mail">Inbox & digest</option>
            <option value="calendar">Calendar & check-in</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="schedule-prompt-input"
            className="block text-[13px] font-medium text-orbit-ink-secondary"
          >
            Task prompt / instructions
          </label>
          <textarea
            id="schedule-prompt-input"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Optional instructions Orbit executes on each scheduled run..."
            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13px] leading-relaxed text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-orbit-danger">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
          >
            {isEditing ? 'Save changes' : 'Create schedule'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function AddAutomationModal({
  editingRule = null,
  existingRules = [],
  onClose,
  onCreate,
  onSave,
}: {
  editingRule?: AutomationRule | null;
  existingRules?: AutomationRule[];
  onClose: () => void;
  onCreate: (trigger: string, action: string) => void;
  onSave?: (id: string, trigger: string, action: string) => void;
}) {
  const isEditing = Boolean(editingRule);
  const [trigger, setTrigger] = useState(editingRule?.trigger ?? 'When a file is added');
  const [action, setAction] = useState(editingRule?.action ?? '');
  const [error, setError] = useState<string | null>(null);

  const triggerPresets = [
    'When a file is added',
    'When a task is shared',
    'When a meeting ends',
    'When a task is completed',
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trigger.trim() || !action.trim()) {
      setError('Please enter both a trigger and an action.');
      return;
    }
    if (
      existingRules.length > 0 &&
      isDuplicateAutomationPair(existingRules, trigger, action, editingRule?.id)
    ) {
      setError('An automation rule with this trigger and action already exists.');
      return;
    }
    if (isEditing && editingRule && onSave) {
      onSave(editingRule.id, trigger.trim(), action.trim());
    } else {
      onCreate(trigger, action);
    }
    onClose();
  };

  return (
    <ModalShell
      title={isEditing ? 'Edit automation' : 'Add automation'}
      subtitle={
        isEditing
          ? 'Update the trigger or automated action for this rule.'
          : 'Define an event trigger and the action Orbit runs automatically.'
      }
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[13px] font-medium text-orbit-ink-secondary">
            Trigger
          </label>
          <input
            type="text"
            value={trigger}
            onChange={(e) => {
              setTrigger(e.target.value);
              if (error) setError(null);
            }}
            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {triggerPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setTrigger(preset);
                  if (error) setError(null);
                }}
                className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                  trigger.trim().toLowerCase() === preset.toLowerCase()
                    ? 'border-orbit-teal-border bg-orbit-teal-soft text-orbit-teal'
                    : 'border-orbit-border bg-orbit-surface-soft text-orbit-muted hover:text-orbit-ink'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium text-orbit-ink-secondary">
            Action
          </label>
          <input
            type="text"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g., extract action items and owners"
            className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-orbit-danger">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
          >
            {isEditing ? 'Save changes' : 'Add automation'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function RequestIntegrationModal({
  onClose,
  onSubmitRequest,
}: {
  onClose: () => void;
  onSubmitRequest?: (toolName: string) => Promise<void> | void;
}) {
  const [toolName, setToolName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = toolName.trim();
    if (!trimmed) {
      setError('Enter a tool or service name before submitting.');
      return;
    }
    setError(null);
    await onSubmitRequest?.(trimmed);
    setSubmitted(true);
  };

  return (
    <ModalShell
      title="Request an integration"
      subtitle="Tell us which tool you want Orbit to support next."
      onClose={onClose}
    >
      {submitted ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-xl bg-orbit-teal-soft p-4 text-[13.5px] font-medium text-orbit-teal">
            <Check className="h-4 w-4 shrink-0" />
            <span>Request received for {toolName.trim()}. Thanks for your input.</span>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="request-integration-name"
              className="block text-[13px] font-medium text-orbit-ink-secondary"
            >
              Tool or service name
            </label>
            <input
              id="request-integration-name"
              type="text"
              value={toolName}
              onChange={(e) => {
                setToolName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g., Linear, Jira, Figma, Confluence"
              className="mt-1.5 w-full rounded-xl border border-orbit-border bg-orbit-surface px-3.5 py-2 text-[13.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
            />
          </div>
          {error && (
            <p role="alert" className="text-xs font-medium text-orbit-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
            >
              Submit request
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

export function FeedbackModal({
  supabaseToken,
  onClose,
}: {
  supabaseToken?: string | null;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [persistedCloud, setPersistedCloud] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseToken ? { Authorization: `Bearer ${supabaseToken}` } : {}),
        },
        body: JSON.stringify({ message: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not submit feedback right now.');
        return;
      }
      setPersistedCloud(Boolean(data?.persistedToSupabase));
      setSent(true);
    } catch {
      setError('Unable to reach server to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title="Send feedback"
      subtitle="Share ideas or issues with the Orbit workspace team."
      onClose={onClose}
    >
      {sent ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-xl bg-orbit-teal-soft p-4 text-[13.5px] font-medium text-orbit-teal">
            <Check className="h-4 w-4 shrink-0" />
            <span>
              Feedback submitted. Thank you.
              {persistedCloud ? ' Saved to workspace cloud.' : ''}
            </span>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
            >
              Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Tell us what works well or what could be improved..."
            className="w-full rounded-xl border border-orbit-border bg-orbit-surface p-3 text-[13.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
          />
          {error && <p className="text-xs font-medium text-orbit-danger">{error}</p>}
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-orbit-border px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !message.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Submit feedback</span>
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

export function AllTasksModal({
  tasks,
  onSelectTask,
  onDeleteTask,
  onClose,
}: {
  tasks: RecentTask[];
  onSelectTask: (task: RecentTask) => void;
  onDeleteTask?: (taskId: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Completed' | 'In progress' | 'Blocked' | 'Stopped'>('All');

  const filtered = tasks.filter((t) => {
    const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      t.title.toLowerCase().includes(q) ||
      (t.prompt || '').toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  return (
    <ModalShell
      title="All workspace tasks"
      subtitle="Search, filter, or reopen tasks in your workspace."
      onClose={onClose}
    >
      <div className="mb-3 space-y-2.5">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-orbit-muted-2" />
          <input
            type="text"
            aria-label="Search workspace tasks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tasks by title or prompt..."
            className="w-full rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-3 pl-8 text-[13px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'Completed', 'In progress', 'Blocked', 'Stopped'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                statusFilter === status
                  ? 'bg-orbit-lavender-pill text-orbit-lavender-ink'
                  : 'border border-orbit-border bg-orbit-surface text-orbit-muted hover:text-orbit-ink'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[320px] space-y-2 overflow-y-auto">
        {filtered.length > 0 ? (
          filtered.map((task) => (
            <div
              key={task.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-orbit-border p-2.5 transition-colors hover:bg-orbit-sidebar"
            >
              <button
                type="button"
                onClick={() => {
                  onSelectTask(task);
                  onClose();
                }}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
              >
                <FileText className="h-4 w-4 shrink-0 text-orbit-muted-2" />
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-medium text-orbit-ink">
                    {task.title}
                  </div>
                  <div className="text-[12px] text-orbit-muted-2 tabular-nums">{task.updatedAt}</div>
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    task.status === 'Blocked'
                      ? 'bg-orbit-danger-soft text-orbit-danger'
                      : 'bg-orbit-pill text-orbit-ink-secondary'
                  }`}
                >
                  {task.status}
                </span>
                {onDeleteTask && (
                  <button
                    type="button"
                    aria-label={`Delete task ${task.title}`}
                    onClick={() => onDeleteTask(task.id)}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-orbit-subtle-ink hover:bg-orbit-danger-soft hover:text-orbit-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="py-8 text-center text-[13px] text-orbit-muted-2">
            No workspace tasks match your filter.
          </div>
        )}
      </div>
    </ModalShell>
  );
}

export function CommandPaletteModal({
  recentTasks,
  libraryFiles,
  theme = 'light',
  onClose,
  onNavigate,
  onSelectRecentTask,
  onPreviewFile,
  onOpenCreateSchedule,
  onToggleTheme,
  onStartNewTask,
  onOpenAddAutomation,
  onOpenSettingsTab,
  onOpenRequestIntegration,
  onSetWorkspaceLayout,
  onSetAgentMode,
  currentWorkspaceLayout,
  currentAgentMode,
  onExportWorkspaceBackup,
  activeArtifactTitle,
  onExportActiveArtifact,
}: {
  recentTasks: RecentTask[];
  libraryFiles: LibraryFile[];
  theme?: ThemeMode;
  onClose: () => void;
  onNavigate: (view: OrbitView) => void;
  onSelectRecentTask: (task: RecentTask) => void;
  onPreviewFile: (file: LibraryFile) => void;
  onOpenCreateSchedule: () => void;
  onToggleTheme?: () => void;
  onStartNewTask?: () => void;
  onOpenAddAutomation?: () => void;
  onOpenSettingsTab?: (tab: SettingsTab) => void;
  onOpenRequestIntegration?: () => void;
  onSetWorkspaceLayout?: (layout: WorkspaceLayoutMode) => void;
  onSetAgentMode?: (mode: AgentMode) => void;
  currentWorkspaceLayout?: WorkspaceLayoutMode;
  currentAgentMode?: AgentMode;
  onExportWorkspaceBackup?: () => void;
  activeArtifactTitle?: string;
  onExportActiveArtifact?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  const items: Array<{
    id: string;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }> = [
    ...(onStartNewTask
      ? [
          {
            id: 'action-new-task',
            label: 'Start new task',
            hint: 'Quick action',
            icon: Plus,
            action: onStartNewTask,
          },
        ]
      : []),
    ...(onSetWorkspaceLayout
      ? [
          {
            id: 'action-layout-split',
            label: 'Layout: Split Canvas (Side-by-side)',
            hint: currentWorkspaceLayout === 'split' ? 'Active' : 'Layout',
            icon: Columns3,
            action: () => {
              onSetWorkspaceLayout('split');
              onClose();
            },
          },
          {
            id: 'action-layout-chat',
            label: 'Layout: Chat only (Full width conversation)',
            hint: currentWorkspaceLayout === 'chat' ? 'Active' : 'Layout',
            icon: MessageSquare,
            action: () => {
              onSetWorkspaceLayout('chat');
              onClose();
            },
          },
          {
            id: 'action-layout-canvas',
            label: 'Layout: Full Canvas (Expanded artifact view)',
            hint: currentWorkspaceLayout === 'canvas' ? 'Active' : 'Layout',
            icon: Maximize2,
            action: () => {
              onSetWorkspaceLayout('canvas');
              onClose();
            },
          },
        ]
      : []),
    ...(onSetAgentMode
      ? [
          {
            id: 'action-mode-agent',
            label: 'Agent Mode: Autonomous Agent (Full tool execution)',
            hint: currentAgentMode === 'agent' ? 'Active' : 'Mode',
            icon: Bot,
            action: () => {
              onSetAgentMode('agent');
              onClose();
            },
          },
          {
            id: 'action-mode-research',
            label: 'Agent Mode: Deep Research (Deep web synthesis)',
            hint: currentAgentMode === 'research' ? 'Active' : 'Mode',
            icon: Search,
            action: () => {
              onSetAgentMode('research');
              onClose();
            },
          },
          {
            id: 'action-mode-swarm',
            label: 'Agent Mode: Specialist Swarm (Multi-agent pipeline)',
            hint: currentAgentMode === 'swarm' ? 'Active' : 'Mode',
            icon: Users,
            action: () => {
              onSetAgentMode('swarm');
              onClose();
            },
          },
          {
            id: 'action-mode-fast',
            label: 'Agent Mode: Fast Mode (Direct quick response)',
            hint: currentAgentMode === 'fast' ? 'Active' : 'Mode',
            icon: Zap,
            action: () => {
              onSetAgentMode('fast');
              onClose();
            },
          },
        ]
      : []),
    ...(activeArtifactTitle && onExportActiveArtifact
      ? [
          {
            id: 'action-export-artifact',
            label: `Export current artifact: ${activeArtifactTitle}`,
            hint: 'Artifact',
            icon: FileDown,
            action: () => {
              onExportActiveArtifact();
              onClose();
            },
          },
        ]
      : []),
    ...(onToggleTheme
      ? [
          {
            id: 'action-toggle-theme',
            label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
            hint: 'Appearance',
            icon: theme === 'dark' ? Sun : Moon,
            action: onToggleTheme,
          },
        ]
      : []),
    {
      id: 'action-schedule',
      label: 'Create new schedule',
      hint: 'Automations',
      icon: CalendarClock,
      action: onOpenCreateSchedule,
    },
    ...(onOpenAddAutomation
      ? [
          {
            id: 'action-automation',
            label: 'Add automation rule',
            hint: 'Automations',
            icon: Play,
            action: onOpenAddAutomation,
          },
        ]
      : []),
    ...(onOpenRequestIntegration
      ? [
          {
            id: 'action-request-integration',
            label: 'Request new integration',
            hint: 'Integrations',
            icon: Plug,
            action: onOpenRequestIntegration,
          },
        ]
      : []),
    ...(onOpenSettingsTab
      ? [
          {
            id: 'action-settings-profile',
            label: 'Open Profile & Cloud Settings',
            hint: 'Settings',
            icon: Settings,
            action: () => onOpenSettingsTab('profile'),
          },
          {
            id: 'action-settings-preferences',
            label: 'Open Workspace Preferences',
            hint: 'Settings',
            icon: SlidersHorizontal,
            action: () => onOpenSettingsTab('preferences'),
          },
        ]
      : []),
    ...(onExportWorkspaceBackup
      ? [
          {
            id: 'action-export-backup',
            label: 'Export workspace backup (JSON)',
            hint: 'Enterprise Data',
            icon: Download,
            action: () => {
              onExportWorkspaceBackup();
              onClose();
            },
          },
        ]
      : []),
    {
      id: 'nav-tasks',
      label: 'Go to Tasks',
      hint: 'Workspace prompt & activity',
      icon: MessageSquare,
      action: () => onNavigate('tasks'),
    },
    {
      id: 'nav-automations',
      label: 'Go to Schedules & automations',
      hint: 'Recurring digests & triggers',
      icon: CalendarClock,
      action: () => onNavigate('automations'),
    },
    {
      id: 'nav-library',
      label: 'Go to Library',
      hint: 'Files and knowledge',
      icon: Folder,
      action: () => onNavigate('library'),
    },
    {
      id: 'nav-integrations',
      label: 'Go to Integrations',
      hint: 'Connected apps & tools',
      icon: Puzzle,
      action: () => onNavigate('integrations'),
    },
    {
      id: 'nav-settings',
      label: 'Go to Settings',
      hint: 'Privacy & safety preferences',
      icon: Settings,
      action: () => onNavigate('settings'),
    },
    ...recentTasks.slice(0, 3).map((t) => ({
      id: `cmd-task-${t.id}`,
      label: `Open task: ${t.title}`,
      hint: 'Recent task',
      icon: FileText,
      action: () => onSelectRecentTask(t),
    })),
    ...libraryFiles.slice(0, 4).map((f) => ({
      id: `cmd-file-${f.id}`,
      label: `Inspect file: ${f.name}`,
      hint: 'Library',
      icon: Folder,
      action: () => {
        onNavigate('library');
        onPreviewFile(f);
      },
    })),
  ];

  const filtered = items.filter(
    (item) =>
      item.label.toLowerCase().includes(query.trim().toLowerCase()) ||
      item.hint.toLowerCase().includes(query.trim().toLowerCase())
  );

  const safeActiveIndex =
    filtered.length > 0 ? Math.min(Math.max(0, activeIndex), filtered.length - 1) : -1;

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (safeActiveIndex >= 0) {
      itemRefs.current[safeActiveIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [safeActiveIndex]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' && safeActiveIndex >= 0) {
      e.preventDefault();
      const chosen = filtered[safeActiveIndex];
      chosen.action();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-12 backdrop-blur-[1.5px] sm:px-4 sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-orbit-border-subtle px-4 py-3">
          <Search className="h-4 w-4 text-orbit-muted-2" />
          <input
            autoFocus
            type="text"
            aria-label="Search commands, tasks, or library files"
            aria-controls="command-palette-listbox"
            aria-activedescendant={
              safeActiveIndex >= 0 ? `cmd-option-${filtered[safeActiveIndex].id}` : undefined
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search sections, recent tasks, or library files..."
            className="w-full bg-transparent text-[14px] text-orbit-ink placeholder:text-orbit-subtle-ink focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-orbit-muted-2 hover:bg-orbit-pill"
          >
            ESC
          </button>
        </div>

        <div
          id="command-palette-listbox"
          role="listbox"
          aria-label="Command results"
          className="max-h-[340px] overflow-y-auto p-2"
        >
          {filtered.map((item, idx) => {
            const Icon = item.icon;
            const isSelected = idx === safeActiveIndex;
            return (
              <button
                key={item.id}
                id={`cmd-option-${item.id}`}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  item.action();
                  onClose();
                }}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'bg-orbit-lavender-soft ring-1 ring-orbit-teal/30'
                    : 'hover:bg-orbit-sidebar'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isSelected ? 'text-orbit-teal' : 'text-orbit-muted'
                    }`}
                  />
                  <span className="truncate text-[13.5px] font-medium text-orbit-ink">
                    {item.label}
                  </span>
                </div>
                <span className="ml-3 shrink-0 text-[12px] text-orbit-muted-2">
                  {item.hint}
                </span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-6 text-center text-[13px] text-orbit-muted-2">
              No matching commands or files
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ResetWorkspaceModal({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ModalShell
      title="Reset local workspace?"
      subtitle="This restores starter tasks, schedules, automations, Library files, and preferences in this browser."
      onClose={onClose}
    >
      <div className="rounded-xl border border-orbit-danger-border bg-orbit-danger-soft px-3.5 py-3 text-[13px] text-orbit-ink-secondary">
        Any unsaved browser-local tasks, custom schedules, or uploaded local files will be cleared. Connected server records are unaffected unless synced later.
      </div>
      <div className="mt-5 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[13.5px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className="cursor-pointer rounded-xl bg-orbit-danger px-4 py-2 text-[13.5px] font-medium text-white transition-opacity hover:opacity-90"
        >
          Reset workspace
        </button>
      </div>
    </ModalShell>
  );
}

export function HelpModal({
  onClose,
  onOpenLanding,
  onOpenOnboarding,
}: {
  onClose: () => void;
  onOpenLanding?: () => void;
  onOpenOnboarding?: () => void;
}) {
  return (
    <ModalShell
      title="Orbit workspace help"
      subtitle="Quick shortcuts and workspace tips."
      onClose={onClose}
    >
      <div className="space-y-3 text-[13.5px] text-orbit-ink-secondary">
        <div className="flex items-center justify-between rounded-xl bg-orbit-sidebar px-3.5 py-2.5">
          <span>Open command palette</span>
          <kbd className="rounded border border-orbit-border bg-orbit-surface px-2 py-0.5 text-xs font-medium text-orbit-ink">
            ⌘ K
          </kbd>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-orbit-sidebar px-3.5 py-2.5">
          <span>Run current task prompt</span>
          <kbd className="rounded border border-orbit-border bg-orbit-surface px-2 py-0.5 text-xs font-medium text-orbit-ink">
            ⌘ Enter
          </kbd>
        </div>
        <p className="pt-1 text-[13px] leading-relaxed text-orbit-muted">
          Orbit uses only the files in your Library and the Integrations you
          explicitly connect. Configure confirmation reviews anytime under
          Settings → Privacy & safety.
        </p>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOnboarding();
              }}
              className="cursor-pointer rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
            >
              Replay onboarding
            </button>
          )}
          {onOpenLanding && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLanding();
              }}
              className="cursor-pointer rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
            >
              Product overview
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
        >
          Got it
        </button>
      </div>
    </ModalShell>
  );
}
