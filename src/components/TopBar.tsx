import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  HelpCircle,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import {
  OrbitView,
  ProfileSettings,
  WorkspaceNotification,
  WorkspaceTab,
} from '../types/orbit';
import { getProfileInitials } from '../utils/orbitState';
import { OrbitLogo } from './OrbitIcons';

interface TopBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  activeView: OrbitView;
  profile: ProfileSettings;
  notifications: WorkspaceNotification[];
  onMarkAllRead: () => void;
  onSelectNotification?: (notification: WorkspaceNotification) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onAddTab: () => void;
  onOpenCommandPalette: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
  onOpenFeedback?: () => void;
  onResetWorkspace?: () => void;
  onOpenMobileNav: () => void;
}

export function TopBar({
  tabs,
  activeTabId,
  activeView,
  profile,
  notifications,
  onMarkAllRead,
  onSelectNotification,
  onSelectTab,
  onCloseTab,
  onAddTab,
  onOpenCommandPalette,
  onOpenHelp,
  onOpenSettings,
  onOpenFeedback,
  onResetWorkspace,
  onOpenMobileNav,
}: TopBarProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotificationsOpen(false);
    setAccountMenuOpen(false);
  }, [activeView, activeTabId]);

  useEffect(() => {
    if (!notificationsOpen && !accountMenuOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (
        notificationsOpen &&
        notificationsRef.current &&
        !notificationsRef.current.contains(e.target as Node)
      ) {
        setNotificationsOpen(false);
      }
      if (
        accountMenuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false);
        setAccountMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notificationsOpen, accountMenuOpen]);

  const unreadCount = notifications.filter((n) => n.unread).length;
  const displayName = profile.fullName.trim() || 'Workspace member';
  const displayRole = profile.role.trim() || 'Workspace member';
  const initials = getProfileInitials(displayName);

  return (
    <header className="relative z-20 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-orbit-border-soft bg-orbit-sidebar/85 px-2.5 sm:px-4">
      {/* Left: Mobile Menu + Scrollable Workspace Tabs + Pinned New Tab Button */}
      <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-orbit-ink-secondary transition-colors hover:bg-orbit-hover md:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="flex min-w-0 items-end gap-1 overflow-x-auto pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`group flex h-[40px] min-w-[116px] max-w-[160px] shrink-0 items-center gap-1.5 overflow-hidden rounded-t-xl border border-b-0 px-2.5 text-[12.5px] font-medium transition-colors sm:min-w-0 sm:max-w-[180px] sm:gap-2 sm:px-3.5 sm:text-[13.5px] ${
                  isActive
                    ? 'border-orbit-border-soft bg-orbit-canvas text-orbit-ink shadow-[0_-1px_2px_rgba(0,0,0,0.02)]'
                    : 'border-transparent bg-transparent text-orbit-muted-2 hover:bg-orbit-hover-soft'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 overflow-hidden whitespace-nowrap focus-visible:outline-none sm:gap-2"
                >
                  <OrbitLogo size={16} />
                  <span className="truncate">{tab.title}</span>
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${tab.title} tab`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    className="ml-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-orbit-muted-2 transition-colors hover:bg-orbit-hover hover:text-orbit-ink sm:ml-1.5"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onAddTab}
          aria-label="New workspace tab"
          title="New workspace tab"
          className="mt-0.5 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-orbit-ink-secondary transition-colors hover:bg-orbit-hover hover:text-orbit-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Right: Consistent Utility Actions & User Avatar across all views */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              setNotificationsOpen((prev) => !prev);
            }}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            className="relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-orbit-ink-body transition-colors hover:bg-orbit-hover"
          >
            <Bell className="h-[17px] w-[17px]" />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orbit-teal ring-2 ring-orbit-sidebar" />
            )}
          </button>
          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 shadow-xl">
              <div className="flex items-center justify-between border-b border-orbit-border-subtle pb-2.5">
                <span className="text-[13px] font-semibold text-orbit-ink">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-orbit-teal hover:underline"
                  >
                    <Check className="h-3 w-3" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
                {notifications.length > 0 ? (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        onSelectNotification?.(n);
                      }}
                      className={`w-full cursor-pointer rounded-xl px-2.5 py-2 text-left text-[12.5px] transition-colors hover:bg-orbit-subtle ${
                        n.unread ? 'bg-orbit-lavender-soft' : 'bg-transparent'
                      }`}
                    >
                      <div className="font-medium text-orbit-ink">{n.title}</div>
                      <div className="mt-0.5 text-[11.5px] text-orbit-muted-2">{n.time}</div>
                    </button>
                  ))
                ) : (
                  <div className="px-2.5 py-4 text-center text-[12px] text-orbit-muted-2">
                    No notifications yet
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          aria-label="Help and documentation"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-orbit-ink-secondary transition-colors hover:bg-orbit-hover hover:text-orbit-ink"
        >
          <HelpCircle className="h-[17px] w-[17px]" />
        </button>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open command palette"
          className="hidden h-7 cursor-pointer items-center gap-1 rounded-md border border-orbit-border bg-orbit-surface px-2 text-[12px] font-medium text-orbit-ink-secondary shadow-2xs transition-colors hover:border-orbit-border-strong hover:bg-orbit-subtle sm:inline-flex"
        >
          <span>⌘</span>
          <span>K</span>
        </button>

        <div className="relative" ref={accountMenuRef}>
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen(false);
              setAccountMenuOpen((prev) => !prev);
            }}
            aria-expanded={accountMenuOpen}
            aria-label={`${displayName} account menu`}
            className="flex cursor-pointer items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-1 transition-colors hover:bg-orbit-hover sm:gap-2 sm:pr-1.5"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#64748B] text-[12px] font-semibold text-white">
              {initials}
            </span>
            <span className="hidden max-w-[120px] truncate text-[13.5px] font-medium text-orbit-ink lg:inline">
              {displayName}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-orbit-muted-2" />
          </button>

          {accountMenuOpen && (
            <div className="absolute right-0 mt-2 w-[min(14rem,calc(100vw-1.5rem))] rounded-2xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl">
              <div className="border-b border-orbit-border-subtle px-3 py-2">
                <div className="truncate text-[13px] font-semibold text-orbit-ink">
                  {displayName}
                </div>
                <div className="truncate text-[12px] text-orbit-muted-2">
                  {displayRole}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onOpenSettings();
                }}
                className="mt-1 flex w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
              >
                Privacy & safety settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onOpenCommandPalette();
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
              >
                <span>Command palette</span>
                <span className="text-[11px] text-orbit-subtle-ink">⌘K</span>
              </button>
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onOpenFeedback();
                  }}
                  className="flex w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
                >
                  Send feedback
                </button>
              )}
              {onResetWorkspace && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onResetWorkspace();
                  }}
                  className="mt-1 flex w-full cursor-pointer items-center rounded-xl border-t border-orbit-border-subtle px-3 py-2 text-left text-[12.5px] font-medium text-orbit-danger hover:bg-orbit-danger-soft"
                >
                  Reset local workspace
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

