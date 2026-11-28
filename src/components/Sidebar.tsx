import React from 'react';
import {
  CalendarClock,
  CheckSquare,
  ChevronRight,
  FileText,
  Folder,
  Plus,
  Puzzle,
  Settings,
} from 'lucide-react';
import { OrbitView, RecentTask } from '../types/orbit';
import { OrbitLogo } from './OrbitIcons';

interface SidebarProps {
  activeView: OrbitView;
  onSelectView: (view: OrbitView) => void;
  onNewTask: () => void;
  recentTasks: RecentTask[];
  activeRecentTaskId: string | null;
  onSelectRecentTask: (task: RecentTask) => void;
  onViewAllTasks: () => void;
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
  onViewAllTasks,
}: SidebarProps) {
  const isLavenderHighlight =
    activeView === 'library' ||
    activeView === 'integrations' ||
    activeView === 'settings';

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
        <OrbitLogo size={26} />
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
          {recentTasks.slice(0, 4).map((task) => {
            const isSelected = activeRecentTaskId === task.id;
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => onSelectRecentTask(task)}
                className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                  isSelected
                    ? 'bg-orbit-hover font-medium text-orbit-ink'
                    : 'text-orbit-ink-nav hover:bg-orbit-hover-soft'
                }`}
              >
                <FileText className="h-[15px] w-[15px] shrink-0 text-orbit-muted-2" />
                <span className="truncate">{task.title}</span>
              </button>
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
