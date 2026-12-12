import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Coins,
  HelpCircle,
  Menu,
} from 'lucide-react';
import {
  OrbitView,
  ProfileSettings,
  WorkspaceNotification,
} from '../types/orbit';
import { getProfileInitials } from '../utils/orbitState';
import { formatTokenCount } from '../utils/tokenSystem';
import { LogoVariant, OrbitLogo } from './OrbitIcons';

interface TopBarProps {
  activeView: OrbitView;
  activeTitle: string;
  tokenBalance: number;
  profile: ProfileSettings;
  notifications: WorkspaceNotification[];
  onMarkAllRead: () => void;
  onSelectNotification?: (notification: WorkspaceNotification) => void;
  onOpenTokensSettings: () => void;
  onOpenCommandPalette: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
  onOpenFeedback?: () => void;
  onResetWorkspace?: () => void;
  onOpenMobileNav: () => void;
  logoVariant?: LogoVariant;
  onOpenLanding?: () => void;
  onOpenOnboarding?: () => void;
}

export function TopBar({
  activeView,
  activeTitle,
  tokenBalance,
  profile,
  notifications,
  onMarkAllRead,
  onSelectNotification,
  onOpenTokensSettings,
  onOpenCommandPalette,
  onOpenHelp,
  onOpenSettings,
  onOpenFeedback,
  onResetWorkspace,
  onOpenMobileNav,
  logoVariant = 'nexus',
  onOpenLanding,
  onOpenOnboarding,
}: TopBarProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotificationsOpen(false);
    setAccountMenuOpen(false);
  }, [activeView, activeTitle]);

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
  const isLowBalance = tokenBalance > 0 && tokenBalance < 15_000;
  const isEmptyBalance = tokenBalance <= 0;

  return (
    <header className="relative z-20 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-orbit-border-soft bg-orbit-sidebar/85 px-2 sm:px-4">
      {/* Left: Mobile Menu + Single Active Session Title */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-orbit-ink-secondary transition-colors hover:bg-orbit-hover sm:h-8 sm:w-8 md:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="flex min-w-0 items-center gap-2 px-1">
          <OrbitLogo size={17} variant={logoVariant} />
          <span className="truncate text-[14px] font-medium text-orbit-ink">
            {activeTitle}
          </span>
        </div>
      </div>

      {/* Right: Token Balance + Utility Actions & User Avatar */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={onOpenTokensSettings}
          title={`${tokenBalance.toLocaleString()} workspace tokens remaining — click to manage`}
          aria-label={`Workspace token balance: ${tokenBalance.toLocaleString()} tokens`}
          className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[12px] font-medium tabular-nums transition-colors ${
            isEmptyBalance
              ? 'border-orbit-danger/40 bg-orbit-danger-soft text-orbit-danger hover:bg-orbit-danger/15'
              : isLowBalance
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
              : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-subtle hover:text-orbit-ink'
          }`}
        >
          <Coins
            className={`h-3.5 w-3.5 shrink-0 ${
              isEmptyBalance
                ? 'text-orbit-danger'
                : isLowBalance
                ? 'text-amber-500'
                : 'text-orbit-teal'
            }`}
          />
          <span>{formatTokenCount(tokenBalance)}</span>
          <span className="hidden text-orbit-muted sm:inline">tokens</span>
        </button>

        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              setNotificationsOpen((prev) => !prev);
            }}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-orbit-ink-body transition-colors hover:bg-orbit-hover sm:h-8 sm:w-8"
          >
            <Bell className="h-[17px] w-[17px]" />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orbit-teal ring-2 ring-orbit-sidebar" />
            )}
          </button>
          {notificationsOpen && (
            <div className="fixed left-3 right-3 top-[56px] z-30 w-auto rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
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
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-orbit-ink-secondary transition-colors hover:bg-orbit-hover hover:text-orbit-ink sm:h-8 sm:w-8"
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
            className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-1 transition-colors hover:bg-orbit-hover sm:min-h-0 sm:gap-2 sm:pr-1.5"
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
            <div className="fixed left-3 right-3 top-[56px] z-30 w-auto rounded-2xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-56">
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
                  onOpenTokensSettings();
                }}
                className="mt-1 flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
              >
                <span>Orbit Engine & Tokens</span>
                <span className="text-[11px] font-medium text-orbit-teal tabular-nums">
                  {formatTokenCount(tokenBalance)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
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
              {onOpenOnboarding && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onOpenOnboarding();
                  }}
                  className="flex w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
                >
                  Replay onboarding
                </button>
              )}
              {onOpenLanding && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onOpenLanding();
                  }}
                  className="flex w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-[13px] text-orbit-ink-secondary hover:bg-orbit-subtle"
                >
                  Product overview
                </button>
              )}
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
