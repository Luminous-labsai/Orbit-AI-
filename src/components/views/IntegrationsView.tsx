import React, { useState } from 'react';
import {
  ChevronDown,
  Folder,
  Info,
  LayoutGrid,
  ListFilter,
  MessageSquare,
  Plug,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  IntegrationCategory,
  IntegrationItem,
  IntegrationSortOption,
} from '../../types/orbit';
import { filterAndSortIntegrations } from '../../utils/orbitState';
import { IntegrationBrandIcon, TealSwitch } from '../OrbitIcons';

interface IntegrationsViewProps {
  integrations: IntegrationItem[];
  onToggleIntegration: (id: string) => void;
  onInspectIntegration: (item: IntegrationItem) => void;
  onOpenRequestIntegration: () => void;
  backendStatus?: {
    composioConfigured: boolean;
    geminiConfigured: boolean;
    connectedToolkits: string[];
  } | null;
}

const CATEGORY_TABS: Array<{
  id: IntegrationCategory;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'All', label: 'All' },
  { id: 'Productivity', label: 'Productivity', icon: LayoutGrid },
  { id: 'Communication', label: 'Communication', icon: MessageSquare },
  { id: 'Files', label: 'Files', icon: Folder },
  { id: 'Search', label: 'Search', icon: Search },
];

export function IntegrationsView({
  integrations,
  onToggleIntegration,
  onInspectIntegration,
  onOpenRequestIntegration,
  backendStatus,
}: IntegrationsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState<IntegrationCategory>('All');
  const [sortBy, setSortBy] = useState<IntegrationSortOption>('featured');

  const visibleIntegrations = filterAndSortIntegrations(
    integrations,
    searchQuery,
    selectedCategory,
    sortBy
  );

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-10 sm:py-8">
      <div className="mx-auto max-w-[1140px]">
        {/* Header & Search/Select Controls */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[31px]">
              Integrations
            </h1>
            <p className="mt-1 text-[14px] text-orbit-muted sm:text-[14.5px]">
              Connect the tools Orbit can use
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 pt-1 sm:w-auto sm:gap-2.5">
            <div className="relative flex w-full items-center sm:w-auto">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-orbit-muted-2" />
              <input
                type="text"
                aria-label="Search integrations"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search integrations..."
                className="w-full rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-3 pl-9 text-[13px] text-orbit-ink placeholder:text-orbit-muted-2 focus:border-orbit-purple focus:outline-none sm:w-[220px]"
              />
            </div>

            <div className="relative">
              <select
                aria-label="Filter integrations by category"
                value={selectedCategory}
                onChange={(e) =>
                  setSelectedCategory(e.target.value as IntegrationCategory)
                }
                className="cursor-pointer appearance-none rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-8 pl-3 text-[13px] font-medium text-orbit-ink focus:border-orbit-purple focus:outline-none"
              >
                <option value="All">All categories</option>
                <option value="Productivity">Productivity</option>
                <option value="Communication">Communication</option>
                <option value="Files">Files</option>
                <option value="Search">Search</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-orbit-muted-2" />
            </div>

            <div className="relative">
              <ListFilter className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-orbit-ink-secondary" />
              <select
                aria-label="Sort integrations"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as IntegrationSortOption)
                }
                className="cursor-pointer appearance-none rounded-xl border border-orbit-border bg-orbit-surface py-2 pr-7 pl-8 text-[13px] font-medium text-orbit-ink focus:border-orbit-purple focus:outline-none"
              >
                <option value="featured">Sort</option>
                <option value="name-asc">Name (A-Z)</option>
                <option value="status">Connected first</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-orbit-muted-2" />
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-7 lg:flex-row lg:items-start">
          {/* Left/Center Main Integrations Area */}
          <div className="min-w-0 flex-1">
            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2.5">
              {CATEGORY_TABS.map((cat) => {
                const Icon = cat.icon;
                const isActive = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                      isActive
                        ? 'bg-orbit-lavender-pill text-orbit-lavender-ink'
                        : 'border border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-sidebar'
                    }`}
                  >
                    {Icon && (
                      <Icon
                        className={`h-3.5 w-3.5 ${
                          isActive ? 'text-orbit-lavender-ink' : 'text-orbit-muted'
                        }`}
                      />
                    )}
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Integration Cards Grid */}
            {visibleIntegrations.length > 0 ? (
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                {visibleIntegrations.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-2xs transition-all hover:border-orbit-border-strong hover:shadow-md"
                  >
                    <div className="flex items-start gap-3.5">
                      <IntegrationBrandIcon iconKey={item.iconKey} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-[16px] font-semibold text-orbit-ink">
                            {item.name}
                          </h2>
                          {item.connected && item.lastSynced && (
                            <span className="text-[11px] font-medium text-orbit-teal">
                              {item.lastSynced}
                            </span>
                          )}
                          {item.id === 'int-web-search' && backendStatus?.geminiConfigured && (
                            <span className="text-[11px] font-medium text-orbit-teal">
                              Live Search
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[13px] leading-snug text-orbit-muted">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <span className="min-w-0 flex-1 text-[12px] leading-snug text-orbit-muted">
                        {item.permissionText}
                      </span>

                      {item.kind === 'toggle' ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectIntegration(item)}
                            className="cursor-pointer rounded-full border border-orbit-border px-3 py-1 text-[12px] font-medium text-orbit-ink hover:bg-orbit-sidebar"
                          >
                            Test
                          </button>
                          <TealSwitch
                            checked={item.connected}
                            onChange={() => onToggleIntegration(item.id)}
                            label={`Toggle ${item.name}`}
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onInspectIntegration(item)}
                          className={`shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-[12.5px] font-medium transition-transform active:scale-[0.97] ${
                            item.connected
                              ? 'border-orbit-teal-strong bg-orbit-teal-strong text-white hover:border-orbit-teal-strong-hover hover:bg-orbit-teal-strong-hover'
                              : 'border-orbit-border-strong bg-orbit-surface text-orbit-ink hover:bg-orbit-sidebar'
                          }`}
                        >
                          {item.connected ? 'Connected' : 'Connect'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-8 text-center">
                <p className="text-[14px] font-medium text-orbit-ink">
                  No integrations match your filter
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                  }}
                  className="mt-3 cursor-pointer rounded-lg border border-orbit-border px-3 py-1.5 text-xs font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  Show all integrations
                </button>
              </div>
            )}
          </div>

          {/* Right Informational Sidebar */}
          <aside className="w-full shrink-0 space-y-4 lg:w-[285px]">
            <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-2xs">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orbit-lavender text-orbit-purple">
                  <Plug className="h-5 w-5" />
                </div>
                <h2 className="text-[15.5px] font-semibold text-orbit-ink">
                  Connect your tools
                </h2>
              </div>

              <p className="mt-3.5 text-[13px] leading-relaxed text-orbit-muted">
                Integrations allow Orbit to access and work with your data from
                third-party tools.
              </p>

              <div className="mt-4 space-y-2.5 border-t border-orbit-border-subtle pt-4 text-[12.5px] text-orbit-ink-secondary">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-orbit-muted" />
                  <span>Your data is secure and never shared</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Wrench className="h-4 w-4 shrink-0 text-orbit-muted" />
                  <span>You can manage permissions at any time</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Info className="h-4 w-4 shrink-0 text-orbit-muted" />
                  <span>Only the tools you connect will be accessible</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-2xs">
              <div className="flex items-center gap-3">
                <IntegrationBrandIcon iconKey="slack" />
                <h2 className="text-[15px] leading-snug font-semibold text-orbit-ink">
                  More integrations coming soon
                </h2>
              </div>

              <p className="mt-3 text-[13px] leading-relaxed text-orbit-muted">
                We&apos;re constantly adding new tools to make Orbit even more
                powerful.
              </p>

              <button
                type="button"
                onClick={onOpenRequestIntegration}
                className="mt-4 w-full cursor-pointer rounded-xl border border-orbit-blue-border bg-orbit-blue-soft py-2 text-[13px] font-medium text-orbit-blue-text transition-colors hover:bg-orbit-blue-soft-hover"
              >
                Request an integration
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
