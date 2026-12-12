import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { ArtifactItem, SlideItem, SlideThemeId } from '../types/orbit';
import {
  addSlideAfterIndex,
  deleteSlideAtIndex,
  duplicateSlideAtIndex,
  getSlideThemeDefinition,
  moveSlideOrder,
  SLIDE_THEMES,
} from '../utils/canvasStudio';
import { serializeSlidesToMarkdown } from '../utils/workspaceMemory';
import { renderInlineMarkdown } from './MarkdownRenderer';

interface SlidesStudioViewProps {
  artifact: ArtifactItem;
  onUpdateArtifact: (updated: ArtifactItem) => void;
  onNotify?: (title: string, description?: string) => void;
}

export function SlidesStudioView({
  artifact,
  onUpdateArtifact,
  onNotify,
}: SlidesStudioViewProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [inlineEditMode, setInlineEditMode] = useState(false);
  const [isPresenting, setIsPresenting] = useState(false);

  const slides = artifact.slides ?? [];
  const safeIndex = Math.min(slideIndex, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIndex];
  const theme = getSlideThemeDefinition(artifact.slideTheme);

  useEffect(() => {
    setSlideIndex(0);
    setInlineEditMode(false);
    setIsPresenting(false);
  }, [artifact.id]);

  useEffect(() => {
    if (slides.length > 0 && slideIndex >= slides.length) {
      setSlideIndex(slides.length - 1);
    }
  }, [slides.length, slideIndex]);

  useEffect(() => {
    if (slides.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPresenting) {
        e.preventDefault();
        setIsPresenting(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSlideIndex((i) => Math.min(slides.length - 1, i + 1));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [slides.length, isPresenting]);

  if (!activeSlide) {
    return null;
  }

  const commitSlidesChange = (
    nextSlides: SlideItem[],
    nextTheme: SlideThemeId | undefined,
    label: string,
    targetIdx?: number
  ) => {
    const nextMd = serializeSlidesToMarkdown(artifact.title, nextSlides);
    onUpdateArtifact({
      ...artifact,
      content: nextMd,
      slides: nextSlides,
      slideTheme: nextTheme,
      updatedAt: label,
    });
    if (typeof targetIdx === 'number') {
      setSlideIndex(targetIdx);
    }
  };

  const updateCurrentSlide = (patch: Partial<SlideItem>) => {
    const nextSlides = slides.map((s, idx) =>
      idx === safeIndex ? { ...s, ...patch } : s
    );
    commitSlidesChange(nextSlides, artifact.slideTheme, `Edited Slide ${safeIndex + 1}`);
  };

  const handleAddSlide = () => {
    const res = addSlideAfterIndex(slides, safeIndex);
    commitSlidesChange(res.slides, artifact.slideTheme, 'Added slide', res.nextIndex);
    setInlineEditMode(true);
    onNotify?.('Added slide', `Slide ${res.nextIndex + 1}`);
  };

  const handleDuplicateSlide = () => {
    const res = duplicateSlideAtIndex(slides, safeIndex);
    commitSlidesChange(res.slides, artifact.slideTheme, 'Duplicated slide', res.nextIndex);
    onNotify?.('Duplicated slide', `Slide ${res.nextIndex + 1}`);
  };

  const handleDeleteSlide = () => {
    if (slides.length <= 1) {
      onNotify?.('Deck notice', 'A deck must keep at least 1 slide.');
      return;
    }
    const res = deleteSlideAtIndex(slides, safeIndex);
    commitSlidesChange(res.slides, artifact.slideTheme, 'Removed slide', res.nextIndex);
  };

  const handleMoveSlide = (dir: -1 | 1) => {
    const target = safeIndex + dir;
    if (target < 0 || target >= slides.length) return;
    const res = moveSlideOrder(slides, safeIndex, target);
    commitSlidesChange(res.slides, artifact.slideTheme, 'Reordered slides', res.nextIndex);
  };

  return (
    <div className="space-y-3" data-testid="slides-studio">
      {/* Studio Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orbit-border-soft bg-orbit-surface-soft/75 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orbit-muted-2">
            <Palette className="h-3.5 w-3.5 text-orbit-purple" />
            <span className="hidden sm:inline">Theme:</span>
          </span>
          {SLIDE_THEMES.map((t) => {
            const active = theme.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  commitSlidesChange(slides, t.id, `Theme: ${t.label}`)
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11.5px] font-medium transition-colors ${
                  active
                    ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal'
                    : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{
                    background: `linear-gradient(135deg, ${t.previewSwatch[0]} 50%, ${t.previewSwatch[1]} 50%)`,
                  }}
                  className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setInlineEditMode((v) => !v)}
            aria-pressed={inlineEditMode}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              inlineEditMode
                ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal'
                : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle'
            }`}
          >
            {inlineEditMode ? <Check className="h-3 w-3" /> : <Edit3 className="h-3 w-3" />}
            <span>{inlineEditMode ? 'Done' : 'Edit slide'}</span>
          </button>

          <button
            type="button"
            onClick={handleAddSlide}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2 py-1 text-[11.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle hover:text-orbit-ink"
          >
            <Plus className="h-3 w-3 text-orbit-teal" />
            <span>Slide</span>
          </button>

          <button
            type="button"
            onClick={handleDuplicateSlide}
            title="Duplicate current slide"
            aria-label="Duplicate current slide"
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-orbit-border bg-orbit-surface p-1.5 text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={slides.length <= 1}
            onClick={handleDeleteSlide}
            title="Delete current slide"
            aria-label="Delete current slide"
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-orbit-border bg-orbit-surface p-1.5 text-orbit-muted hover:bg-orbit-danger-soft hover:text-orbit-danger disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsPresenting(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orbit-cta px-2.5 py-1 text-[11.5px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Present</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Slide Filmstrip + Stage */}
      <div className="flex flex-col gap-3 md:flex-row">
        {/* Slide Filmstrip Sidebar */}
        <aside
          aria-label="Slide filmstrip"
          className="flex gap-2 overflow-x-auto pb-1 md:w-44 md:shrink-0 md:flex-col md:overflow-y-auto md:max-h-[380px] md:pr-1"
        >
          {slides.map((s, idx) => {
            const isActive = idx === safeIndex;
            return (
              <div
                key={s.id}
                className={`group relative flex min-w-[155px] shrink-0 flex-col rounded-xl border p-2.5 text-left transition-all md:min-w-0 ${
                  isActive
                    ? 'border-orbit-teal bg-orbit-teal-soft/50 ring-1 ring-orbit-teal/30'
                    : 'border-orbit-border bg-orbit-surface hover:border-orbit-border-strong hover:bg-orbit-surface-soft'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSlideIndex(idx)}
                  className="w-full cursor-pointer text-left"
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-semibold text-orbit-muted-2 tabular-nums">
                    <span>{String(idx + 1).padStart(2, '0')}</span>
                    <span className="truncate">{s.bullets.length} pts</span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11.5px] font-semibold leading-snug text-orbit-ink">
                    {s.title}
                  </div>
                </button>

                {isActive && slides.length > 1 && (
                  <div className="mt-1.5 flex items-center justify-end gap-1 border-t border-orbit-border-subtle pt-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move slide ${idx + 1} earlier`}
                      onClick={() => handleMoveSlide(-1)}
                      className="cursor-pointer rounded p-0.5 text-orbit-muted hover:bg-orbit-surface disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= slides.length - 1}
                      aria-label={`Move slide ${idx + 1} later`}
                      onClick={() => handleMoveSlide(1)}
                      className="cursor-pointer rounded p-0.5 text-orbit-muted hover:bg-orbit-surface disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </aside>

        {/* Active Slide Stage */}
        <div className="min-w-0 flex-1 space-y-3">
          <div
            className={`flex min-h-[290px] flex-col justify-between rounded-2xl border p-6 shadow-xs transition-colors ${theme.cardBorderClass} ${theme.cardBgClass}`}
          >
            <div>
              {inlineEditMode ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    aria-label="Slide kicker"
                    value={activeSlide.kicker}
                    onChange={(e) => updateCurrentSlide({ kicker: e.target.value })}
                    className={`w-full rounded-md border border-orbit-border bg-orbit-surface/80 px-2 py-1 font-mono text-[11.5px] font-semibold text-orbit-ink focus:border-orbit-teal focus:outline-none`}
                  />
                  <input
                    type="text"
                    aria-label="Slide title"
                    value={activeSlide.title}
                    onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                    className="w-full rounded-lg border border-orbit-border bg-orbit-surface/90 px-2.5 py-1.5 text-[18px] font-semibold text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  />
                  <div className="space-y-2">
                    {activeSlide.bullets.map((bullet, bIdx) => (
                      <div key={bIdx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label={`Slide bullet ${bIdx + 1}`}
                          value={bullet}
                          onChange={(e) => {
                            const nextBullets = activeSlide.bullets.map((item, idx) =>
                              idx === bIdx ? e.target.value : item
                            );
                            updateCurrentSlide({ bullets: nextBullets });
                          }}
                          className="min-w-0 flex-1 rounded-md border border-orbit-border bg-orbit-surface/90 px-2.5 py-1 text-[13px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                        />
                        {activeSlide.bullets.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove bullet ${bIdx + 1}`}
                            onClick={() =>
                              updateCurrentSlide({
                                bullets: activeSlide.bullets.filter((_, idx) => idx !== bIdx),
                              })
                            }
                            className="cursor-pointer rounded p-1 text-orbit-danger hover:bg-orbit-danger-soft"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateCurrentSlide({
                          bullets: [...activeSlide.bullets, 'New key takeaway'],
                        })
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[11.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                    >
                      <Plus className="h-3 w-3 text-orbit-teal" />
                      <span>Add bullet</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className={`text-[11.5px] font-semibold tracking-wide ${theme.kickerClass}`}>
                    {activeSlide.kicker}
                  </div>
                  <h3 className={`mt-2 text-[21px] font-semibold tracking-tight ${theme.titleClass}`}>
                    {activeSlide.title}
                  </h3>
                  <ul className="mt-4 space-y-2.5">
                    {activeSlide.bullets.map((b, i) => (
                      <li
                        key={i}
                        className={`flex items-start gap-2.5 text-[13.5px] leading-relaxed ${theme.bodyClass}`}
                      >
                        <span
                          className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${theme.bulletDotClass}`}
                        />
                        <span>{renderInlineMarkdown(b)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            {inlineEditMode ? (
              <div className={`mt-4 border-t pt-3 ${theme.noteBorderClass}`}>
                <label className="mb-1 block text-[11px] font-medium text-orbit-muted-2">
                  Speaker note
                </label>
                <input
                  type="text"
                  aria-label="Slide speaker note"
                  value={activeSlide.note ?? ''}
                  onChange={(e) => updateCurrentSlide({ note: e.target.value })}
                  placeholder="Optional presenter note..."
                  className="w-full rounded-md border border-orbit-border bg-orbit-surface/90 px-2.5 py-1 text-[12px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                />
              </div>
            ) : (
              activeSlide.note && (
                <div className={`mt-5 border-t pt-3 text-[12px] ${theme.noteBorderClass} ${theme.noteTextClass}`}>
                  Speaker note: {renderInlineMarkdown(activeSlide.note)}
                </div>
              )
            )}
          </div>

          {/* Slide Navigation Bar */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>

            <span className="font-mono text-[12px] font-medium text-orbit-muted-2 tabular-nums">
              Slide {safeIndex + 1} of {slides.length}
            </span>

            <button
              type="button"
              disabled={safeIndex >= slides.length - 1}
              onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12.5px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Present Mode Overlay */}
      {isPresenting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Presentation mode"
          className="fixed inset-0 z-50 flex flex-col justify-between bg-slate-950/95 p-4 sm:p-8"
        >
          <div className="flex items-center justify-between text-slate-300">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-white">{artifact.title}</span>
              <span className="font-mono text-[12px] text-slate-400 tabular-nums">
                {safeIndex + 1} / {slides.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsPresenting(false)}
              aria-label="Exit presentation mode"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-slate-800"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Exit (Esc)</span>
            </button>
          </div>

          <div className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center py-6">
            <div
              className={`flex min-h-[380px] w-full flex-col justify-between rounded-3xl border p-8 shadow-2xl sm:p-12 ${theme.cardBorderClass} ${theme.cardBgClass}`}
            >
              <div>
                <div className={`text-[13px] font-semibold tracking-wider uppercase ${theme.kickerClass}`}>
                  {activeSlide.kicker}
                </div>
                <h2 className={`mt-3 text-[28px] font-bold tracking-tight sm:text-[36px] ${theme.titleClass}`}>
                  {activeSlide.title}
                </h2>
                <ul className="mt-6 space-y-4">
                  {activeSlide.bullets.map((b, i) => (
                    <li
                      key={i}
                      className={`flex items-start gap-3 text-[16px] leading-relaxed sm:text-[18px] ${theme.bodyClass}`}
                    >
                      <span
                        className={`mt-2.5 h-2 w-2 shrink-0 rounded-full ${theme.bulletDotClass}`}
                      />
                      <span>{renderInlineMarkdown(b)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {activeSlide.note && (
                <div className={`mt-8 border-t pt-4 text-[13.5px] ${theme.noteBorderClass} ${theme.noteTextClass}`}>
                  Speaker note: {renderInlineMarkdown(activeSlide.note)}
                </div>
              )}
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-4xl items-center justify-between">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Previous</span>
            </button>
            <div className="flex items-center gap-2">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Jump to slide ${idx + 1}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all ${
                    idx === safeIndex ? 'w-6 bg-teal-400' : 'w-2 bg-slate-600 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              disabled={safeIndex >= slides.length - 1}
              onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
