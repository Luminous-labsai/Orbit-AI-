import React from 'react';
import {
  CheckCircle2,
  Code2,
  Compass,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Presentation,
  Table2,
  Terminal,
  Users,
} from 'lucide-react';
import type {
  ActiveWorkspaceTask,
  ArtifactItem,
  ChatMessage,
  LibraryFile,
} from '../types/orbit';
import { buildTaskWorkspaceBundle } from '../utils/canvasStudio';
import { formatTokenCount } from '../utils/tokenSystem';

interface TaskComputerViewProps {
  messages: ChatMessage[];
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  activeTask: ActiveWorkspaceTask;
  libraryFiles: LibraryFile[];
  onSelectArtifact: (artifactId: string) => void;
  onOpenSourceFile?: (filename: string) => void;
  onSaveArtifactToLibrary?: (artifact: ArtifactItem) => void;
}

function ArtifactKindMiniIcon({ kind }: { kind: ArtifactItem['kind'] }) {
  switch (kind) {
    case 'image':
      return <ImageIcon className="h-4 w-4 text-orbit-purple" />;
    case 'slides':
      return <Presentation className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    case 'table':
      return <Table2 className="h-4 w-4 text-orbit-teal" />;
    case 'code':
      return <Code2 className="h-4 w-4 text-orbit-blue-text" />;
    default:
      return <FileText className="h-4 w-4 text-orbit-teal" />;
  }
}

export function TaskComputerView({
  messages,
  artifactsById,
  activeArtifact,
  activeTask,
  libraryFiles,
  onSelectArtifact,
  onOpenSourceFile,
  onSaveArtifactToLibrary,
}: TaskComputerViewProps) {
  const bundle = buildTaskWorkspaceBundle({
    messages,
    artifactsById,
    activeArtifact,
    activeTask,
    libraryFiles,
  });

  return (
    <div className="space-y-5" data-testid="task-computer-view">
      {/* Task Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orbit-border-soft bg-orbit-surface-soft/75 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-orbit-teal" />
          <span className="text-[12.5px] font-semibold text-orbit-ink">
            Orbit Task Workspace
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] font-medium text-orbit-muted-2 tabular-nums">
          <span>{bundle.artifacts.length} deliverable{bundle.artifacts.length === 1 ? '' : 's'}</span>
          <span>·</span>
          <span>{bundle.toolCalls.length} tool call{bundle.toolCalls.length === 1 ? '' : 's'}</span>
          {bundle.totalTokensUsed > 0 && (
            <>
              <span>·</span>
              <span>{formatTokenCount(bundle.totalTokensUsed)} tokens</span>
            </>
          )}
        </div>
      </div>

      {/* 1. Deliverables Produced in This Task */}
      <section aria-label="Task deliverables list" className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-orbit-muted uppercase">
            <Layers className="h-3.5 w-3.5 text-orbit-teal" />
            <span>Canvas Deliverables ({bundle.artifacts.length})</span>
          </h3>
        </div>

        {bundle.artifacts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-orbit-border bg-orbit-surface-soft/50 p-4 text-[12.5px] text-orbit-muted">
            No Canvas artifacts created in this task yet. Ask Orbit to generate a report, slide deck, table, or design.
          </div>
        ) : (
          <div className="divide-y divide-orbit-border-subtle overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface">
            {bundle.artifacts.map((art) => {
              const isCurrent = activeArtifact?.id === art.id;
              return (
                <div
                  key={art.id}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                    isCurrent ? 'bg-orbit-teal-soft/35' : 'hover:bg-orbit-surface-soft'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectArtifact(art.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orbit-subtle">
                      <ArtifactKindMiniIcon kind={art.kind} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-semibold text-orbit-ink">
                          {art.title}
                        </span>
                        <span className="rounded border border-orbit-border-soft bg-orbit-surface-soft px-1.5 py-0.5 font-mono text-[10px] font-medium text-orbit-muted-2 tabular-nums">
                          v{art.version}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-orbit-muted">
                        {art.kind.toUpperCase()} · {art.updatedAt}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {onSaveArtifactToLibrary && (
                      <button
                        type="button"
                        onClick={() => onSaveArtifactToLibrary(art)}
                        className="cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-2 py-1 text-[11px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
                      >
                        Save
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectArtifact(art.id)}
                      className="cursor-pointer rounded-lg bg-orbit-cta px-2.5 py-1 text-[11px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                    >
                      Open
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Agent Computer Tool Execution Trace */}
      <section aria-label="Agent computer execution log" className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-orbit-muted uppercase">
          <Terminal className="h-3.5 w-3.5 text-orbit-purple" />
          <span>Agent Computer Trace ({bundle.toolCalls.length})</span>
        </h3>

        {bundle.toolCalls.length === 0 ? (
          <div className="rounded-xl border border-orbit-border-soft bg-orbit-surface-soft/50 p-4 text-[12.5px] text-orbit-muted">
            Direct reasoning response — no external web searches or sandbox commands were executed in this task.
          </div>
        ) : (
          <div className="divide-y divide-orbit-border-subtle overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface">
            {bundle.toolCalls.map((tc) => (
              <div key={tc.id} className="space-y-1 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {tc.status === 'running' ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-orbit-teal" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span className="truncate font-mono text-[11.5px] font-semibold text-orbit-ink">
                      {tc.toolName}
                    </span>
                    <span className="truncate text-[11.5px] text-orbit-muted">
                      {tc.target}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] text-orbit-muted-2 tabular-nums">
                    {tc.durationMs}
                  </span>
                </div>
                {tc.detail && (
                  <p className="pl-5 text-[11.5px] leading-snug text-orbit-ink-secondary">
                    {tc.detail}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Specialist Swarm Agents (when Swarm was used) */}
      {bundle.swarmAgents.length > 0 && (
        <section aria-label="Swarm specialist summary" className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-orbit-muted uppercase">
            <Users className="h-3.5 w-3.5 text-orbit-purple" />
            <span>Swarm Workers ({bundle.swarmAgents.length})</span>
          </h3>
          <div className="divide-y divide-orbit-border-subtle overflow-hidden rounded-xl border border-orbit-border bg-orbit-surface">
            {bundle.swarmAgents.map((agent) => (
              <div key={agent.id} className="px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-semibold text-orbit-ink">{agent.name}</span>
                  <span className="font-mono text-[11px] text-orbit-teal tabular-nums">
                    {agent.progressPercent}% · {agent.badge}
                  </span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-orbit-muted">
                  {agent.outputSummary || agent.currentActivity}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Attached Workspace Files & Web Citations */}
      {(bundle.attachedSources.length > 0 || bundle.citations.length > 0) && (
        <section aria-label="Task context files and citations" className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-orbit-muted uppercase">
            <FolderOpen className="h-3.5 w-3.5 text-orbit-teal" />
            <span>Referenced Files & Sources</span>
          </h3>
          <div className="space-y-1.5 rounded-xl border border-orbit-border bg-orbit-surface p-3">
            {bundle.attachedSources.map(({ name, matchedFile }) => (
              <button
                key={name}
                type="button"
                onClick={() => onOpenSourceFile?.(name)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-orbit-subtle"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                  <span className="truncate text-[12.5px] font-medium text-orbit-ink">
                    {name}
                  </span>
                </div>
                <span className="shrink-0 text-[11px] text-orbit-muted-2">
                  {matchedFile ? matchedFile.sizeLabel : 'Source'}
                </span>
              </button>
            ))}
            {bundle.citations.slice(0, 10).map((src, idx) => {
              const mdLink = src.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
              if (mdLink) {
                return (
                  <a
                    key={`${src}-${idx}`}
                    href={mdLink[2]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12px] font-medium text-orbit-teal transition-colors hover:bg-orbit-subtle"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Compass className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{mdLink[1]}</span>
                    </span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                );
              }
              return (
                <button
                  key={`${src}-${idx}`}
                  type="button"
                  onClick={() => onOpenSourceFile?.(src)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-orbit-ink-secondary hover:bg-orbit-subtle"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-orbit-muted" />
                  <span className="truncate">{src}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
