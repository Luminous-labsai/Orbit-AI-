import React, { useState } from 'react';
import {
  Check,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  MoreHorizontal,
  Pause,
  Play,
  RotateCw,
  Search,
  Square,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { ActiveWorkspaceTask, ArtifactItem, IntegrationItem, ProfileSettings } from '../types/orbit';
import { INITIAL_PROFILE_SETTINGS } from '../data/orbitSeed';
import { getProfileInitials } from '../utils/orbitState';
import { ArtifactCanvasPane } from './ArtifactCanvasPane';

interface ActivityPanelProps {
  heading: string;
  emptyLabel: string;
  activeTask: ActiveWorkspaceTask;
  activeArtifact?: ArtifactItem | null;
  integrations?: IntegrationItem[];
  profile?: ProfileSettings;
  isRevisingArtifact?: boolean;
  rightPaneMode?: 'activity' | 'computer' | 'artifact';
  onChangeRightPaneMode?: (mode: 'activity' | 'computer' | 'artifact') => void;
  isRunning?: boolean;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onStopRun?: () => void;
  onUpdateArtifact?: (updated: ArtifactItem) => void;
  onReviseArtifact?: (instruction: string) => void;
  onSaveArtifactToLibrary?: (artifact: ArtifactItem) => void;
  onOpenIntegrations?: () => void;
  onReviewBeforeSending: () => void;
  fillMobilePane?: boolean;
  onNotify?: (title: string, description?: string) => void;
  supabaseToken?: string | null;
}

export function ActivityPanel({
  heading,
  emptyLabel,
  activeTask,
  activeArtifact = null,
  integrations = [],
  profile = INITIAL_PROFILE_SETTINGS,
  isRevisingArtifact = false,
  rightPaneMode = 'activity',
  onChangeRightPaneMode,
  isRunning = false,
  isPaused = false,
  onTogglePause,
  onStopRun,
  onUpdateArtifact,
  onReviseArtifact,
  onSaveArtifactToLibrary,
  onOpenIntegrations,
  onReviewBeforeSending,
  fillMobilePane = false,
  onNotify,
  supabaseToken,
}: ActivityPanelProps) {
  const [takeoverActive, setTakeoverActive] = useState(false);
  const [browseUrlInput, setBrowseUrlInput] = useState(
    activeTask.computer?.urlOrPath || 'https://news.ycombinator.com'
  );
  const [isBrowsing, setIsBrowsing] = useState(false);
  const [browserResult, setBrowserResult] = useState<{
    url?: string;
    screenshotUrl?: string;
    pageTitle?: string;
    title?: string;
    status?: number;
    viewportWidth?: number;
    viewportHeight?: number;
    headings?: string[];
    excerpt?: string;
    textExcerpt?: string;
  } | null>(null);
  const [browserError, setBrowserError] = useState<string | null>(null);
  const [fullImageView, setFullImageView] = useState(false);
  const [excerptExpanded, setExcerptExpanded] = useState(false);
  const [operatorInput, setOperatorInput] = useState('');
  const [isInteracting, setIsInteracting] = useState(false);
  const [clickMarker, setClickMarker] = useState<{ pctX: number; pctY: number } | null>(null);

  const applyBrowserResponse = (data: Record<string, unknown>, fallbackUrl: string) => {
    const resolvedUrl =
      typeof data.url === 'string' && data.url.trim() ? data.url.trim() : fallbackUrl;
    const resolvedTitle =
      (typeof data.pageTitle === 'string' && data.pageTitle.trim()) ||
      (typeof data.title === 'string' && data.title.trim()) ||
      resolvedUrl;
    const resolvedExcerpt =
      (typeof data.excerpt === 'string' && data.excerpt) ||
      (typeof data.textExcerpt === 'string' && data.textExcerpt) ||
      '';
    setBrowseUrlInput(resolvedUrl);
    setExcerptExpanded(false);
    setBrowserResult({
      url: resolvedUrl,
      screenshotUrl:
        typeof data.screenshotBase64 === 'string' ? data.screenshotBase64 : undefined,
      pageTitle: resolvedTitle,
      title: resolvedTitle,
      status: typeof data.status === 'number' ? data.status : 200,
      viewportWidth:
        typeof data.viewportWidth === 'number' && data.viewportWidth > 0
          ? data.viewportWidth
          : 1280,
      viewportHeight:
        typeof data.viewportHeight === 'number' && data.viewportHeight > 0
          ? data.viewportHeight
          : 720,
      headings: Array.isArray(data.headings)
        ? data.headings.filter((h): h is string => typeof h === 'string')
        : [],
      excerpt: resolvedExcerpt,
      textExcerpt: resolvedExcerpt,
    });
    return { resolvedUrl, resolvedTitle };
  };

  const handleBrowseUrl = async (urlToBrowse?: string) => {
    const target = (urlToBrowse ?? browseUrlInput).trim();
    if (!target) return;
    setBrowseUrlInput(target);
    setIsBrowsing(true);
    setBrowserError(null);

    try {
      const res = await fetch('/api/computer/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        const { resolvedTitle } = applyBrowserResponse(data, target);
        onNotify?.(
          'Page rendered in Orbit Computer',
          resolvedTitle ? `${resolvedTitle} (${data.status || 200})` : target
        );
      } else {
        setBrowserError(data?.error || `HTTP ${res.status}: Failed to load page`);
        onNotify?.('Browser notice', data?.error || 'Failed to browse URL');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error';
      setBrowserError(msg);
      onNotify?.('Browser error', msg);
    } finally {
      setIsBrowsing(false);
    }
  };

  const handleOperatorInteract = async (options: {
    action: 'click' | 'type' | 'scroll' | 'press';
    x?: number;
    y?: number;
    text?: string;
    key?: string;
    pressEnter?: boolean;
    deltaY?: number;
  }) => {
    setIsInteracting(true);
    setBrowserError(null);
    try {
      const res = await fetch('/api/computer/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...options,
          url: browserResult?.url || browseUrlInput,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        applyBrowserResponse(data, browserResult?.url || browseUrlInput);
        if (options.action === 'type') {
          setOperatorInput('');
        }
      } else {
        setBrowserError(data?.error || `Interaction failed (HTTP ${res.status})`);
      }
    } catch (err: unknown) {
      setBrowserError(err instanceof Error ? err.message : 'Interaction network error');
    } finally {
      setIsInteracting(false);
      setClickMarker(null);
    }
  };

  const isIdle =
    !isRunning &&
    (activeTask.id === 'active-idle' ||
      activeTask.title === 'Orbit agent ready' ||
      activeTask.title === 'Comparing project tools');

  const showArtifactMode =
    rightPaneMode === 'artifact' &&
    activeArtifact &&
    onUpdateArtifact &&
    onReviseArtifact &&
    onSaveArtifactToLibrary;

  const hasSwitcher = Boolean(onChangeRightPaneMode);
  const hasLoadedBrowserPage = Boolean(
    browserResult?.screenshotUrl || activeTask.computer?.screenshotUrl
  );

  const renderInspectorTabs = () =>
    hasSwitcher &&
    onChangeRightPaneMode && (
      <div
        role="tablist"
        aria-label="Workspace inspector view"
        className="flex items-center gap-1 rounded-xl border border-orbit-border bg-orbit-segment p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={rightPaneMode === 'activity'}
          onClick={() => onChangeRightPaneMode('activity')}
          className={`flex-1 cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${
            rightPaneMode === 'activity'
              ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
              : 'text-orbit-muted hover:text-orbit-ink'
          }`}
        >
          Trace
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={rightPaneMode === 'computer'}
          onClick={() => onChangeRightPaneMode('computer')}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${
            rightPaneMode === 'computer'
              ? 'bg-orbit-surface text-orbit-ink shadow-2xs'
              : 'text-orbit-muted hover:text-orbit-ink'
          }`}
        >
          <Monitor className="h-3 w-3" />
          <span>Computer</span>
        </button>
        {activeArtifact && (
          <button
            type="button"
            role="tab"
            aria-selected={rightPaneMode === 'artifact'}
            onClick={() => onChangeRightPaneMode('artifact')}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${
              rightPaneMode === 'artifact'
                ? 'bg-orbit-surface text-orbit-lavender-accent shadow-2xs'
                : 'text-orbit-lavender-accent hover:bg-orbit-surface/70'
            }`}
          >
            <Layers className="h-3 w-3" />
            <span>Canvas</span>
          </button>
        )}
      </div>
    );

  if (showArtifactMode) {
    return (
      <aside
        aria-label="Artifact Canvas"
        className={`flex w-full flex-col border-t border-orbit-border-soft bg-orbit-surface lg:w-[440px] lg:shrink-0 lg:overflow-hidden lg:border-t-0 lg:border-l ${
          fillMobilePane ? 'min-h-0 flex-1 overflow-hidden lg:flex-none' : 'shrink-0'
        }`}
      >
        {hasSwitcher && (
          <div className="border-b border-orbit-border-soft bg-orbit-surface-soft/70 px-3.5 py-2 sm:px-4">
            {renderInspectorTabs()}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-hidden">
          <ArtifactCanvasPane
            artifact={activeArtifact}
            integrations={integrations}
            isRevising={isRevisingArtifact}
            onUpdateArtifact={onUpdateArtifact}
            onReviseArtifact={onReviseArtifact}
            onSaveToLibrary={onSaveArtifactToLibrary}
            onOpenIntegrations={onOpenIntegrations}
            onClose={() => onChangeRightPaneMode?.('activity')}
            onNotify={onNotify}
            supabaseToken={supabaseToken}
          />
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label={heading}
      className={`flex w-full flex-col border-t border-orbit-border-soft bg-orbit-surface-soft/70 p-4 sm:p-5 lg:w-[320px] lg:shrink-0 lg:overflow-y-auto lg:border-t-0 lg:border-l ${
        fillMobilePane ? 'min-h-0 flex-1 overflow-y-auto lg:flex-none' : 'shrink-0'
      }`}
    >
      {/* Header */}
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-orbit-ink">{heading}</h2>
        <div className="flex items-center gap-1">
          {isRunning && onTogglePause && onStopRun && (
            <>
              <button
                type="button"
                onClick={onTogglePause}
                aria-label={isPaused ? 'Resume agent' : 'Pause agent'}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-pill"
              >
                {isPaused ? (
                  <Play className="h-3.5 w-3.5 text-orbit-teal" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onStopRun}
                aria-label="Stop agent"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-orbit-border bg-orbit-surface text-orbit-danger hover:bg-orbit-danger-soft"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            </>
          )}
          {!isIdle && activeTask.requiresReview && (
            <button
              type="button"
              onClick={onReviewBeforeSending}
              aria-label="Review pending external write"
              title="Review before sending"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-orbit-muted-2 transition-colors hover:bg-orbit-hover-soft hover:text-orbit-ink"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher when Computer or Artifact is available */}
      {hasSwitcher && <div className="mb-3.5">{renderInspectorTabs()}</div>}

      {/* Manus-style Live Orbit Computer View with Playwright Headless Browser */}
      {rightPaneMode === 'computer' ? (
        <div className="overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xs">
          {/* Browser Chrome Header */}
          <div className="flex items-center justify-between border-b border-orbit-border-soft bg-orbit-surface-soft px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <Globe className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
              <span className="truncate text-[12px] font-semibold text-orbit-ink">
                Orbit Browser (Chromium)
              </span>
            </div>
            <button
              type="button"
              disabled={!hasLoadedBrowserPage}
              title={
                hasLoadedBrowserPage
                  ? 'Toggle direct mouse & keyboard control over the rendered page'
                  : 'Browse a page first to enable operator takeover'
              }
              onClick={() => {
                if (!hasLoadedBrowserPage) return;
                setTakeoverActive((prev) => !prev);
              }}
              className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                !hasLoadedBrowserPage
                  ? 'cursor-not-allowed border border-orbit-border bg-orbit-surface text-orbit-subtle-ink opacity-50'
                  : takeoverActive
                  ? 'cursor-pointer bg-orbit-teal-strong text-white'
                  : 'cursor-pointer border border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-pill'
              }`}
            >
              {takeoverActive && hasLoadedBrowserPage ? 'In control' : 'Take over'}
            </button>
          </div>

          {/* Interactive URL Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleBrowseUrl();
            }}
            className="flex items-center gap-1.5 border-b border-orbit-border bg-orbit-sidebar px-2.5 py-1.5"
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-surface px-2 py-1 focus-within:border-orbit-teal">
              <Globe className="h-3 w-3 shrink-0 text-orbit-muted-2" />
              <input
                type="text"
                aria-label="URL to browse"
                value={browseUrlInput}
                onChange={(e) => setBrowseUrlInput(e.target.value)}
                placeholder="Enter URL (e.g. https://news.ycombinator.com)..."
                className="w-full bg-transparent font-mono text-[11px] text-orbit-ink placeholder:text-orbit-faint focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={isBrowsing}
              onClick={() => handleBrowseUrl()}
              aria-label="Reload page"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-orbit-border bg-orbit-surface text-orbit-muted hover:bg-orbit-pill hover:text-orbit-ink disabled:opacity-50"
            >
              <RotateCw className={`h-3 w-3 ${isBrowsing ? 'animate-spin text-orbit-teal' : ''}`} />
            </button>
            <button
              type="submit"
              disabled={isBrowsing || !browseUrlInput.trim()}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-2.5 text-[11px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover disabled:opacity-40"
            >
              {isBrowsing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <span>Browse</span>
              )}
            </button>
          </form>

          {/* Quick preset chips */}
          <div className="flex flex-wrap items-center gap-1 border-b border-orbit-border-subtle bg-orbit-surface-soft/60 px-2.5 py-1.5">
            <span className="text-[10.5px] font-medium text-orbit-muted-2">Presets:</span>
            {[
              { label: 'Hacker News', url: 'https://news.ycombinator.com' },
              { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Artificial_general_intelligence' },
              { label: 'GitHub', url: 'https://github.com/trending' },
              { label: 'Example', url: 'https://example.com' },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setBrowseUrlInput(preset.url);
                  void handleBrowseUrl(preset.url);
                }}
                className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-1.5 py-0.5 text-[10.5px] text-orbit-ink-secondary hover:bg-orbit-pill"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {takeoverActive && hasLoadedBrowserPage && (
            <div className="space-y-1.5 border-b border-orbit-teal-border bg-orbit-teal-soft/80 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-orbit-teal-text-strong">
                <span>Operator control active · Click image or type below</span>
                {isInteracting && (
                  <span className="flex items-center gap-1 font-mono text-[10.5px]">
                    <Loader2 className="h-3 w-3 animate-spin text-orbit-teal" />
                    Sending...
                  </span>
                )}
              </div>
              {/* Operator text input */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Direct text input for browser"
                  value={operatorInput}
                  onChange={(e) => setOperatorInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && operatorInput.trim() && !isInteracting) {
                      e.preventDefault();
                      void handleOperatorInteract({
                        action: 'type',
                        text: operatorInput,
                        pressEnter: true,
                      });
                    }
                  }}
                  placeholder="Type text into focused element..."
                  className="min-w-0 flex-1 rounded-lg border border-orbit-teal-border bg-orbit-surface px-2 py-1 text-[11px] text-orbit-ink placeholder:text-orbit-faint focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isInteracting || !operatorInput.trim()}
                  onClick={() =>
                    void handleOperatorInteract({
                      action: 'type',
                      text: operatorInput,
                      pressEnter: true,
                    })
                  }
                  className="cursor-pointer rounded-lg bg-orbit-teal-strong px-2 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-40"
                >
                  Type & Enter
                </button>
              </div>
              {/* Scroll & Key controls */}
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <button
                  type="button"
                  disabled={isInteracting}
                  onClick={() => void handleOperatorInteract({ action: 'scroll', deltaY: 350 })}
                  className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[10.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-pill disabled:opacity-50"
                >
                  Scroll Down ↓
                </button>
                <button
                  type="button"
                  disabled={isInteracting}
                  onClick={() => void handleOperatorInteract({ action: 'scroll', deltaY: -350 })}
                  className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[10.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-pill disabled:opacity-50"
                >
                  Scroll Up ↑
                </button>
                <button
                  type="button"
                  disabled={isInteracting}
                  onClick={() => void handleOperatorInteract({ action: 'press', key: 'Enter' })}
                  className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[10.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-pill disabled:opacity-50"
                >
                  Enter ↵
                </button>
                <button
                  type="button"
                  disabled={isInteracting}
                  onClick={() => void handleOperatorInteract({ action: 'press', key: 'Tab' })}
                  className="cursor-pointer rounded-md border border-orbit-border bg-orbit-surface px-2 py-0.5 text-[10.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-pill disabled:opacity-50"
                >
                  Tab ⇥
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {browserError && (
            <div className="border-b border-red-200 bg-red-50 p-2.5 text-[11.5px] text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-300">
              {browserError}
            </div>
          )}

          {/* Visual Browser Screenshot / Loading View */}
          <div className="p-3">
            {isBrowsing ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft p-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-orbit-teal" />
                <div className="mt-2 text-[12.5px] font-semibold text-orbit-ink">
                  Playwright Chromium browsing page...
                </div>
                <div className="mt-0.5 text-[11px] text-orbit-muted-2">
                  Rendering DOM, executing JS & capturing visual screenshot
                </div>
              </div>
            ) : browserResult?.screenshotUrl || activeTask.computer?.screenshotUrl ? (
              <div className="space-y-2.5">
                {/* Screenshot Display (uncropped 16:9 viewport for 1:1 Take Over click mapping) */}
                <div
                  onClick={(e) => {
                    if (!takeoverActive || isInteracting) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (rect.width <= 0 || rect.height <= 0) return;
                    const vpWidth = browserResult?.viewportWidth || 1280;
                    const vpHeight = browserResult?.viewportHeight || 720;
                    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                    const x = Math.round(relX * vpWidth);
                    const y = Math.round(relY * vpHeight);
                    setClickMarker({ pctX: relX * 100, pctY: relY * 100 });
                    void handleOperatorInteract({ action: 'click', x, y });
                  }}
                  className={`group relative overflow-hidden rounded-xl border border-orbit-border bg-black/5 ${
                    takeoverActive ? 'cursor-crosshair ring-2 ring-orbit-teal/50' : ''
                  }`}
                >
                  <img
                    src={browserResult?.screenshotUrl || activeTask.computer?.screenshotUrl}
                    alt={browserResult?.pageTitle || activeTask.computer?.pageTitle || 'Page screenshot'}
                    className="block h-auto w-full select-none"
                    draggable={false}
                  />
                  {takeoverActive && clickMarker && (
                    <span
                      aria-hidden="true"
                      style={{ left: `${clickMarker.pctX}%`, top: `${clickMarker.pctY}%` }}
                      className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-orbit-teal/80"
                    />
                  )}
                  {takeoverActive && (
                    <div className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-xs backdrop-blur-xs">
                      Click anywhere on screen to forward click
                    </div>
                  )}
                  <div
                    className={`absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity ${
                      takeoverActive ? 'pointer-events-none' : 'group-hover:opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFullImageView(true);
                      }}
                      className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/90 px-3 py-1.5 text-[12px] font-semibold text-neutral-900 shadow-md backdrop-blur-xs hover:bg-white"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Expand screenshot</span>
                    </button>
                  </div>
                </div>

                {/* Page Details Strip */}
                {(() => {
                  const statusCode = browserResult?.status ?? activeTask.computer?.status;
                  const resolvedTitle =
                    browserResult?.pageTitle ||
                    browserResult?.title ||
                    activeTask.computer?.pageTitle ||
                    'Web page';
                  const resolvedExcerpt =
                    browserResult?.excerpt ||
                    browserResult?.textExcerpt ||
                    activeTask.computer?.excerpt ||
                    '';
                  const isOkStatus =
                    typeof statusCode === 'number' && statusCode >= 200 && statusCode < 400;

                  return (
                    <div className="rounded-xl border border-orbit-border-soft bg-orbit-surface-soft p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4
                          title={resolvedTitle}
                          className="truncate text-[12px] font-semibold text-orbit-ink"
                        >
                          {resolvedTitle}
                        </h4>
                        {typeof statusCode === 'number' && (
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              isOkStatus
                                ? 'bg-orbit-teal-soft text-orbit-teal'
                                : 'bg-orbit-danger-soft text-orbit-danger'
                            }`}
                          >
                            {isOkStatus ? `${statusCode} OK` : `HTTP ${statusCode}`}
                          </span>
                        )}
                      </div>

                      {browserResult?.headings && browserResult.headings.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {browserResult.headings.slice(0, 3).map((h, i) => (
                            <span
                              key={i}
                              className="max-w-full truncate rounded-md border border-orbit-border-subtle bg-orbit-surface px-1.5 py-0.5 text-[10px] text-orbit-muted"
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      )}

                      {resolvedExcerpt && (
                        <div className="mt-2">
                          <p
                            className={`whitespace-pre-line text-[11px] leading-relaxed text-orbit-ink-body ${
                              excerptExpanded ? '' : 'line-clamp-4'
                            }`}
                          >
                            {resolvedExcerpt}
                          </p>
                          {resolvedExcerpt.length > 180 && (
                            <button
                              type="button"
                              onClick={() => setExcerptExpanded((prev) => !prev)}
                              className="mt-1 cursor-pointer text-[10.5px] font-medium text-orbit-teal hover:underline"
                            >
                              {excerptExpanded ? 'Show less' : 'Show full excerpt'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              /* Fallback command lines or placeholder */
              <div className="space-y-2">
                {activeTask.computer?.lines && activeTask.computer.lines.length > 0 ? (
                  <div className="space-y-1.5 font-mono text-[11px] leading-relaxed text-orbit-ink-body">
                    {activeTask.computer.lines.map((line, idx) => (
                      <div key={idx} className="rounded-md bg-orbit-surface-soft px-2.5 py-1.5">
                        {line}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft/60 p-5 text-center">
                    <Globe className="mx-auto h-5 w-5 text-orbit-muted-2" />
                    <p className="mt-1.5 text-[12px] font-medium text-orbit-ink">
                      Headless Playwright ready
                    </p>
                    <p className="mt-0.5 text-[11px] text-orbit-muted-2">
                      Enter a URL above or click a preset to capture a live visual screenshot.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Specialist Swarm Orchestration Timeline */}
          {activeTask.swarmAgents && activeTask.swarmAgents.length > 0 && (
            <div className="mb-3.5 rounded-2xl border border-orbit-lavender-border-strong bg-orbit-surface p-4 shadow-2xs">
              <div className="flex items-center justify-between border-b border-orbit-border-soft pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-orbit-lavender text-orbit-lavender-accent">
                    <Users className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[13px] font-semibold text-orbit-ink">
                    Specialist Swarm Timeline
                  </span>
                </div>
                <span className="rounded-full bg-orbit-lavender px-2 py-0.5 text-[10.5px] font-semibold text-orbit-lavender-text tabular-nums">
                  {activeTask.swarmAgents.length} agents
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {activeTask.swarmAgents.map((agent) => {
                  const isAgentRunning = agent.status === 'working';
                  const isAgentDone = agent.status === 'completed';
                  const isAgentFailed = agent.status === 'failed';

                  return (
                    <div
                      key={agent.id}
                      className="rounded-xl border border-orbit-border-soft bg-orbit-surface-soft p-3 transition-colors hover:border-orbit-border"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[12.5px] font-semibold text-orbit-ink">
                              {agent.name}
                            </span>
                            <span className="shrink-0 rounded-md bg-orbit-pill px-1.5 py-0.5 text-[10px] font-medium text-orbit-ink-secondary">
                              {agent.badge}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-orbit-muted">
                            {agent.outputSummary || agent.currentActivity}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isAgentRunning ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-orbit-teal-soft px-2 py-0.5 text-[10px] font-semibold text-orbit-teal">
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-orbit-teal" />
                              <span>Active</span>
                            </span>
                          ) : isAgentDone ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-orbit-teal-soft px-2 py-0.5 text-[10px] font-semibold text-orbit-teal">
                              <Check className="h-2.5 w-2.5 stroke-[2.5]" />
                              <span>Done</span>
                            </span>
                          ) : isAgentFailed ? (
                            <span className="rounded-full bg-orbit-danger-soft px-2 py-0.5 text-[10px] font-semibold text-orbit-danger">
                              Failed
                            </span>
                          ) : (
                            <span className="rounded-full bg-orbit-pill px-2 py-0.5 text-[10px] font-medium text-orbit-muted">
                              Queued
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div className="mt-2">
                        <div className="flex items-center justify-between text-[10px] text-orbit-muted-2">
                          <span>Progress{agent.durationMs ? ` · ${agent.durationMs}` : ''}</span>
                          <span className="font-mono tabular-nums">{agent.progressPercent}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-orbit-border">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-orbit-teal to-orbit-purple transition-all duration-500"
                            style={{ width: `${agent.progressPercent}%` }}
                          />
                        </div>
                      </div>

                      {/* Metrics */}
                      <div className="mt-2 flex items-center justify-between border-t border-orbit-border-subtle pt-1 text-[10.5px] text-orbit-muted-2 tabular-nums">
                        <span>
                          {agent.toolCallsCount}{' '}
                          {agent.toolCallsCount === 1 ? 'tool call' : 'tool calls'}
                        </span>
                        <span>
                          {agent.sourcesFound?.length ?? 0}{' '}
                          {(agent.sourcesFound?.length ?? 0) === 1 ? 'source' : 'sources'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main Active Task Progress Card */}
          <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-4 shadow-2xs">
            {/* Top Sub-box */}
            <div className="rounded-xl border border-orbit-border-soft p-3.5">
              <div className="flex items-center gap-2">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    isRunning
                      ? 'animate-pulse bg-orbit-teal'
                      : isIdle
                      ? 'bg-orbit-muted-2'
                      : 'bg-orbit-teal'
                  }`}
                />
                <span className="truncate text-[14px] font-semibold text-orbit-ink">
                  {isIdle ? 'Orbit agent ready' : activeTask.title}
                </span>
              </div>
              <div className="mt-1 pl-3.5 text-[12px] text-orbit-muted-2 tabular-nums">
                {isIdle
                  ? 'Workspace assistant · Ready for task prompt'
                  : `${activeTask.category} • ${activeTask.sourcesCount} ${
                      activeTask.sourcesCount === 1 ? 'source' : 'sources'
                    }`}
              </div>

              {!isIdle && activeTask.requiresReview && (
                <button
                  type="button"
                  onClick={onReviewBeforeSending}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-orbit-lavender px-3 py-1.5 text-[12px] font-medium text-orbit-lavender-text transition-colors hover:bg-orbit-lavender-pill"
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="text-orbit-lavender-accent"
                  >
                    <rect width="20" height="16" x="2" y="4" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <span>Review before sending</span>
                  <ChevronRight className="h-3.5 w-3.5 text-orbit-lavender-accent" />
                </button>
              )}
            </div>

            {/* Execution Steps Tree */}
            <div className="mt-4 space-y-2.5 pl-1">
              {activeTask.steps.map((step, idx) => {
                const isLast = idx === activeTask.steps.length - 1;

                return (
                  <div key={step.id} className="relative">
                    <div
                      className={`flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 ${
                        step.status === 'active' ? 'bg-orbit-lavender-soft' : ''
                      }`}
                    >
                      {step.status === 'completed' && (
                        <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orbit-teal-strong text-white">
                          <Check className="h-3 w-3 stroke-[2.6]" />
                        </span>
                      )}
                      {step.status === 'active' && (
                        <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orbit-lavender-pill">
                          <span className="h-2.5 w-2.5 rounded-full bg-orbit-purple" />
                        </span>
                      )}
                      {step.status === 'pending' && (
                        <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center">
                          <span className="h-3 w-3 rounded-full border border-orbit-border-strong bg-orbit-surface" />
                        </span>
                      )}

                      <span
                        className={`text-[13px] ${
                          step.status === 'pending'
                            ? 'text-orbit-subtle-ink'
                            : 'font-medium text-orbit-ink'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>

                    {/* Vertical connector line between main steps */}
                    {!isLast && (
                      <div
                        aria-hidden="true"
                        className={`absolute left-[15px] top-[28px] h-4 w-[1.5px] ${
                          step.status === 'completed' ? 'bg-orbit-teal-strong' : 'bg-orbit-border'
                        }`}
                      />
                    )}

                    {/* Indented sub-steps */}
                    {step.subSteps && step.subSteps.length > 0 && (
                      <div className="ml-[15px] mt-1 border-l border-orbit-border pl-4">
                        {step.subSteps.map((sub) => (
                          <div
                            key={sub.id}
                            className="relative flex items-center py-1.5"
                          >
                            <span
                              aria-hidden="true"
                              className="absolute -left-4 top-1/2 h-[1px] w-2.5 bg-orbit-border"
                            />
                            <span
                              className={`text-[12.5px] ${
                                sub.status === 'pending'
                                  ? 'text-orbit-subtle-ink'
                                  : 'font-medium text-orbit-ink-secondary'
                              }`}
                            >
                              {sub.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Member Card */}
      {(() => {
        const memberName = profile.fullName.trim() || 'Workspace member';
        const memberRole = profile.role.trim() || 'Workspace member';
        const memberInitials = getProfileInitials(memberName);
        return (
          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-orbit-border bg-orbit-surface px-4 py-3 shadow-2xs">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#64748B] text-[12px] font-semibold text-white">
              {memberInitials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13.5px] font-semibold text-orbit-ink">
                  {memberName}
                </span>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
              </div>
              <div className="truncate text-[12px] text-orbit-muted-2">{memberRole}</div>
            </div>
          </div>
        );
      })()}

      {/* Bottom Status Card */}
      {(() => {
        let label = emptyLabel;
        let sub = 'Just now';
        if (isRunning) {
          label = `Executing: ${activeTask.title}`;
          sub = 'Live';
        } else if (!isIdle && activeTask.title && activeTask.title !== 'Orbit agent ready') {
          label = `Completed: ${activeTask.title}`;
          sub = 'Updated just now';
        } else if (isIdle) {
          label = 'Orbit agent ready';
          sub = 'Idle';
        }

        return (
          <div className="mt-3 flex items-center justify-between rounded-2xl border border-orbit-border bg-orbit-surface px-3.5 py-2.5 shadow-2xs">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-teal-soft text-orbit-teal">
                <FileText className="h-4 w-4" />
              </div>
              <span className="truncate text-[13px] text-orbit-ink">{label}</span>
            </div>
            <span className="shrink-0 text-[12px] text-orbit-muted-2">{sub}</span>
          </div>
        );
      })()}

      {/* Full Screenshot Modal */}
      {fullImageView && (browserResult?.screenshotUrl || activeTask.computer?.screenshotUrl) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded browser screenshot"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setFullImageView(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-white/20 bg-neutral-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-white">
              <span className="text-[13px] font-semibold">
                {browserResult?.pageTitle || activeTask.computer?.pageTitle || 'Live Browser Screenshot'}
              </span>
              <button
                type="button"
                onClick={() => setFullImageView(false)}
                className="rounded-lg p-1 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[calc(90vh-60px)] overflow-auto p-2">
              <img
                src={browserResult?.screenshotUrl || activeTask.computer?.screenshotUrl}
                alt="Expanded page view"
                className="w-full rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
