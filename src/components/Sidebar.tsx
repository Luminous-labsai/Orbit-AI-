import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckSquare,
  ChevronRight,
  FileText,
  Folder,
  Pencil,
  Plus,
  Puzzle,
  Settings,
  Trash2,
} from 'lucide-react';
import { OrbitView, RecentTask } from '../types/orbit';
import { LogoVariant, OrbitLogo } from './OrbitIcons';

interface SidebarProps {
  activeView: OrbitView;
  onSelectView: (view: OrbitView) => void;
  onNewTask: () => void;
  recentTasks: RecentTask[];
  activeRecentTaskId: string | null;
  onSelectRecentTask: (task: RecentTask) => void;
  onRenameRecentTask?: (taskId: string, nextTitle: string) => void;
  onDeleteRecentTask?: (taskId: string) => void;
  onViewAllTasks: () => void;
  logoVariant?: LogoVariant;
}

const NAV_ITEMS: Array<{
  id: OrbitView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'automations', label: 'Automations', icon: CalendarClock },
  { id: 'library', label: 'Library', icon: Folder },
  { id: 'integrations', label: 'Integrations', icon: Puzzle },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeView,
  onSelectView,
  onNewTask,
  recentTasks,
  activeRecentTaskId,
  onSelectRecentTask,
  onRenameRecentTask,
  onDeleteRecentTask,
  onViewAllTasks,
  logoVariant = 'nexus',
}: SidebarProps) {
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const isLavenderHighlight =
    activeView === 'library' ||
    activeView === 'integrations' ||
    activeView === 'settings';

  const commitRename = (taskId: string) => {
    const trimmed = editingDraft.trim();
    setEditingTaskId(null);
    if (trimmed && onRenameRecentTask) {
      onRenameRecentTask(taskId, trimmed);
    }
  };

  return (
    <aside
      aria-label="Workspace navigation"
      className="flex h-full w-[240px] max-w-[82vw] shrink-0 flex-col overflow-y-auto border-r border-orbit-border-soft bg-orbit-sidebar px-3.5 py-4 select-none sm:w-[224px]"
    >
      {/* Brand Row */}
      <button
        type="button"
        onClick={() => onSelectView('tasks')}
        className="mb-4 flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
      >
        <OrbitLogo size={26} variant={logoVariant} />
        <span className="text-[19px] font-semibold tracking-tight text-orbit-ink">
          Orbit
        </span>
      </button>

      {/* Primary CTA */}
      <button
        type="button"
        onClick={onNewTask}
        className="mb-5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-orbit-cta px-4 py-2.5 text-[13.5px] font-medium text-orbit-cta-text shadow-xs transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-sidebar"
      >
        <Plus className="h-4 w-4 stroke-[2.2]" />
        <span className="whitespace-nowrap">New task</span>
      </button>

      {/* Main Nav */}
      <nav className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          const activeClass = isLavenderHighlight
            ? 'bg-orbit-lavender-active text-orbit-lavender-ink font-medium'
            : 'bg-orbit-hover text-orbit-ink font-medium';

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                isActive
                  ? activeClass
                  : 'text-orbit-ink-nav hover:bg-orbit-hover-soft'
              }`}
            >
              <Icon
                className={`h-[17px] w-[17px] shrink-0 ${
                  isActive && item.id === 'integrations'
                    ? 'text-orbit-teal'
                    : isActive && (item.id === 'library' || item.id === 'settings')
                    ? 'text-orbit-purple'
                    : 'text-orbit-ink-secondary'
                }`}
              />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Recent Tasks */}
      <div className="mt-6 border-t border-orbit-border-soft pt-4">
        <div className="mb-2 px-2.5 text-[12px] font-medium text-orbit-muted-2">
          Recent
        </div>
        <div className="space-y-0.5">
          {recentTasks.slice(0, 5).map((task) => {
            const isSelected = activeRecentTaskId === task.id;
            const isEditing = editingTaskId === task.id;

            if (isEditing) {
              return (
                <div
                  key={task.id}
                  className="flex items-center gap-1.5 rounded-lg border border-orbit-teal/60 bg-orbit-surface px-2 py-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    aria-label={`Rename ${task.title}`}
                    value={editingDraft}
                    onChange={(e) => setEditingDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitRename(task.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingTaskId(null);
                      }
                    }}
                    onBlur={() => commitRename(task.id)}
                    className="min-w-0 flex-1 bg-transparent text-[12.5px] text-orbit-ink focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Save task name"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => commitRename(task.id)}
                    className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-orbit-teal hover:bg-orbit-teal-soft"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={task.id}
                className={`group relative flex items-center rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-orbit-hover text-orbit-ink'
                    : 'text-orbit-ink-nav hover:bg-orbit-hover-soft'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectRecentTask(task)}
                  title={task.title}
                  className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                    isSelected ? 'font-medium' : ''
                  }`}
                >
                  <FileText className="h-[15px] w-[15px] shrink-0 text-orbit-muted-2" />
                  <span className="truncate">{task.title}</span>
                </button>
                {(onRenameRecentTask || onDeleteRecentTask) && (
                  <div className="hidden shrink-0 items-center gap-0.5 pr-1 group-hover:flex group-focus-within:flex">
                    {onRenameRecentTask && (
                      <button
                        type="button"
                        aria-label={`Rename ${task.title}`}
                        title="Rename task"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingDraft(task.title);
                          setEditingTaskId(task.id);
                        }}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-orbit-muted-2 hover:bg-orbit-surface hover:text-orbit-ink"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                    {onDeleteRecentTask && (
                      <button
                        type="button"
                        aria-label={`Remove ${task.title}`}
                        title="Remove task"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRecentTask(task.id);
                        }}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-orbit-muted-2 hover:bg-orbit-danger-soft hover:text-orbit-danger"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* View All Tasks */}
      <div className="mt-4 border-t border-orbit-border-soft pt-3">
        <button
          type="button"
          onClick={onViewAllTasks}
          className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-orbit-ink-nav transition-colors hover:bg-orbit-hover-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
        >
          <span>View all tasks</span>
          <ChevronRight className="h-3.5 w-3.5 text-orbit-muted-2" />
        </button>
      </div>
    </aside>
  );
}
