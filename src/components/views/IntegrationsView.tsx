import React, { useEffect, useState } from 'react';
import {
  Check,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  AgentMode,
  IntegrationCategory,
  IntegrationItem,
  WorkspaceSkill,
  WorkspaceSkillCategory,
} from '../../types/orbit';
import {
  filterAndSortIntegrations,
  filterWorkspaceSkills,
} from '../../utils/orbitState';
import { IntegrationBrandIcon, WorkspaceSkillIcon } from '../OrbitIcons';

interface IntegrationsViewProps {
  integrations: IntegrationItem[];
  skills: WorkspaceSkill[];
  activeTab?: 'plugins' | 'skills';
  onChangeTab?: (tab: 'plugins' | 'skills') => void;
  openCreateSkillSignal?: number;
  onToggleIntegration: (id: string) => void;
  onInspectIntegration: (item: IntegrationItem) => void;
  onOpenRequestIntegration: () => void;
  onToggleSkillAdded: (skillId: string) => void;
  onCreateSkill: (input: {
    name: string;
    description: string;
    category: Exclude<WorkspaceSkillCategory, 'All'>;
    promptTemplate: string;
    recommendedMode?: AgentMode;
    canvasPreferred?: boolean;
  }) => void;
  onUseSkill: (skill: WorkspaceSkill) => void;
  backendStatus?: {
    composioConfigured: boolean;
    geminiConfigured: boolean;
    connectedToolkits: string[];
  } | null;
  requestedIntegrations?: string[];
}

const PLUGIN_CATEGORIES: IntegrationCategory[] = [
  'All',
  'Productivity',
  'Communication',
  'Files',
  'Search',
];

const SKILL_CATEGORIES: WorkspaceSkillCategory[] = [
  'All',
  'Research',
  'Documents',
  'Data',
  'Engineering',
  'Communication',
];

const FEATURED_PLUGIN_IDS = ['int-google-drive', 'int-slack', 'int-notion'];

const FEATURED_BLURBS: Record<string, string> = {
  'int-google-drive': 'Bring Drive files, Docs, and Calendar context together.',
  'int-slack': 'Catch up on team discussions and post reviewed updates.',
  'int-notion': 'Find answers and organize pages across Notion.',
};

export function IntegrationsView({
  integrations,
  skills,
  activeTab: controlledTab,
  onChangeTab,
  openCreateSkillSignal = 0,
  onToggleIntegration,
  onInspectIntegration,
  onOpenRequestIntegration,
  onToggleSkillAdded,
  onCreateSkill,
  onUseSkill,
  backendStatus,
  requestedIntegrations = [],
}: IntegrationsViewProps) {
  const [internalTab, setInternalTab] = useState<'plugins' | 'skills'>(
    controlledTab ?? 'plugins'
  );
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: 'plugins' | 'skills') => {
    setInternalTab(tab);
    onChangeTab?.(tab);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState<IntegrationCategory>('All');
  const [selectedSkillCategory, setSelectedSkillCategory] =
    useState<WorkspaceSkillCategory>('All');
  const [manageOnly, setManageOnly] = useState(false);

  const [showCreateSkillModal, setShowCreateSkillModal] = useState(false);
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] =
    useState<Exclude<WorkspaceSkillCategory, 'All'>>('Documents');
  const [skillDescription, setSkillDescription] = useState('');
  const [skillPrompt, setSkillPrompt] = useState('');
  const [skillMode, setSkillMode] = useState<AgentMode>('agent');
  const [skillCanvas, setSkillCanvas] = useState(true);
  const [skillFormError, setSkillFormError] = useState<string | null>(null);

  useEffect(() => {
    if (openCreateSkillSignal > 0) {
      setActiveTab('skills');
      setShowCreateSkillModal(true);
    }
  }, [openCreateSkillSignal]);

  const baseFilteredPlugins = filterAndSortIntegrations(
    integrations,
    searchQuery,
    selectedCategory,
    manageOnly ? 'status' : 'featured'
  );
  const visiblePlugins = manageOnly
    ? baseFilteredPlugins.filter((item) => item.connected)
    : baseFilteredPlugins;

  const visibleSkills = filterWorkspaceSkills(
    skills,
    searchQuery,
    selectedSkillCategory,
    manageOnly
  );

  const featuredPlugins = FEATURED_PLUGIN_IDS.map((id) =>
    integrations.find((item) => item.id === id)
  ).filter((item): item is IntegrationItem => Boolean(item));

  const connectedPluginsCount = integrations.filter((i) => i.connected).length;
  const addedSkillsCount = skills.filter((s) => s.added).length;

  const showFeaturedStrip =
    activeTab === 'plugins' &&
    !searchQuery.trim() &&
    selectedCategory === 'All' &&
    !manageOnly &&
    featuredPlugins.length > 0;

  const handleSubmitSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) {
      setSkillFormError('Enter a skill name.');
      return;
    }
    if (!skillPrompt.trim()) {
      setSkillFormError('Enter an instruction prompt for this skill.');
      return;
    }
    onCreateSkill({
      name: skillName.trim(),
      description: skillDescription.trim(),
      category: skillCategory,
      promptTemplate: skillPrompt.trim(),
      recommendedMode: skillMode,
      canvasPreferred: skillCanvas,
    });
    setSkillName('');
    setSkillDescription('');
    setSkillPrompt('');
    setSkillMode('agent');
    setSkillCanvas(true);
    setSkillFormError(null);
    setShowCreateSkillModal(false);
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-10 sm:py-8">
      <div className="mx-auto max-w-[1120px]">
        {/* Top Bar: Tabs on Left, Search + Manage + New on Right */}
        <div className="flex flex-col gap-4 border-b border-orbit-border-subtle pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-6" role="tablist" aria-label="Integrations sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'plugins'}
              onClick={() => setActiveTab('plugins')}
              className={`relative cursor-pointer pb-2 text-[16px] font-semibold tracking-tight whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                activeTab === 'plugins'
                  ? 'text-orbit-ink'
                  : 'text-orbit-muted hover:text-orbit-ink'
              }`}
            >
              Plugins
              {activeTab === 'plugins' && (
                <span className="absolute inset-x-0 -bottom-[17px] h-[2px] rounded-full bg-orbit-ink" />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'skills'}
              onClick={() => setActiveTab('skills')}
              className={`relative cursor-pointer pb-2 text-[16px] font-semibold tracking-tight whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                activeTab === 'skills'
                  ? 'text-orbit-ink'
                  : 'text-orbit-muted hover:text-orbit-ink'
              }`}
            >
              Skills
              {activeTab === 'skills' && (
                <span className="absolute inset-x-0 -bottom-[17px] h-[2px] rounded-full bg-orbit-ink" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:w-[220px] sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-orbit-muted-2" />
              <input
                type="text"
                aria-label={activeTab === 'plugins' ? 'Search plugins' : 'Search skills'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={activeTab === 'plugins' ? 'Search' : 'Search skills'}
                className="h-9 w-full rounded-xl border border-orbit-border bg-orbit-surface pr-3 pl-8.5 text-[13px] text-orbit-ink placeholder:text-orbit-muted-2 focus:border-orbit-teal focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setManageOnly((prev) => !prev)}
              aria-pressed={manageOnly}
              className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                manageOnly
                  ? 'border-orbit-lavender-border bg-orbit-lavender-pill text-orbit-lavender-ink'
                  : 'border-orbit-border bg-orbit-surface text-orbit-ink hover:bg-orbit-subtle'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Manage</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab === 'skills') {
                  setSkillFormError(null);
                  setShowCreateSkillModal(true);
                } else {
                  onOpenRequestIntegration();
                }
              }}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-orbit-cta px-3.5 text-[13px] font-medium whitespace-nowrap text-orbit-cta-text shadow-2xs transition-colors hover:bg-orbit-cta-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        {activeTab === 'plugins' ? (
          <div className="mt-5">
            {/* Featured Strip */}
            {showFeaturedStrip && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                {featuredPlugins.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`Inspect ${item.name}`}
                    onClick={() => onInspectIntegration(item)}
                    className="flex cursor-pointer flex-col items-start justify-between rounded-2xl border border-orbit-border bg-orbit-surface p-4 text-left transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <IntegrationBrandIcon iconKey={item.iconKey} />
                      {item.connected && (
                        <span className="text-[11.5px] font-medium text-orbit-teal">
                          Connected
                        </span>
                      )}
                    </div>
                    <p className="mt-3.5 text-[13.5px] leading-snug font-medium text-orbit-ink">
                      {FEATURED_BLURBS[item.id] ?? item.description}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {/* Category Filter Row */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {PLUGIN_CATEGORIES.map((cat) => {
                  const isActive = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                        isActive
                          ? 'bg-orbit-lavender-pill text-orbit-lavender-ink'
                          : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="text-[12px] text-orbit-muted tabular-nums">
                {integrations.length} plugins · {connectedPluginsCount} active
              </div>
            </div>

            {/* 2-Column Compact Integration Rows */}
            {visiblePlugins.length > 0 ? (
              <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {visiblePlugins.map((item) => {
                  const isLiveSearch =
                    item.id === 'int-web-search' && backendStatus?.geminiConfigured;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-orbit-border bg-orbit-surface px-4 py-3.5 transition-colors hover:border-orbit-border-strong"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectIntegration(item)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                      >
                        <IntegrationBrandIcon iconKey={item.iconKey} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-[14.5px] font-semibold text-orbit-ink">
                              {item.name}
                            </span>
                            {item.connected && (
                              <span className="text-[11.5px] font-medium text-orbit-teal">
                                {isLiveSearch ? 'Live Search' : 'Connected'}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-orbit-muted">
                            {item.description}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (item.kind === 'toggle') {
                            onToggleIntegration(item.id);
                          } else {
                            onInspectIntegration(item);
                          }
                        }}
                        aria-label={
                          item.kind === 'toggle'
                            ? item.connected
                              ? `Disable ${item.name}`
                              : `Enable ${item.name}`
                            : item.connected
                            ? `Manage ${item.name}`
                            : `Connect ${item.name}`
                        }
                        title={
                          item.kind === 'toggle'
                            ? item.connected
                              ? 'Enabled (click to toggle)'
                              : 'Enable'
                            : item.connected
                            ? 'Manage connection'
                            : 'Connect'
                        }
                        className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                          item.connected
                            ? 'border-orbit-teal-border bg-orbit-teal-soft text-orbit-teal hover:bg-orbit-teal-surface'
                            : 'border-orbit-border bg-orbit-canvas text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-subtle hover:text-orbit-ink'
                        }`}
                      >
                        {item.connected ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-8 text-center">
                <p className="text-[14px] font-medium text-orbit-ink">
                  {manageOnly
                    ? 'No plugins are currently active'
                    : 'No plugins match your filter'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                    setManageOnly(false);
                  }}
                  className="mt-3 cursor-pointer rounded-xl border border-orbit-border px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  Show all plugins
                </button>
              </div>
            )}

            {/* Quiet Footer: Requested Tools + Request Action */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-orbit-border-subtle pt-4 text-[12.5px] text-orbit-muted">
              <div className="min-w-0">
                {requestedIntegrations.length > 0 ? (
                  <span>
                    Requested tools ({requestedIntegrations.length}):{' '}
                    <span className="font-medium text-orbit-ink-secondary">
                      {requestedIntegrations.join(' · ')}
                    </span>
                  </span>
                ) : (
                  <span>
                    Only tools you authorize can be read or invoked by Orbit.
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenRequestIntegration}
                className="cursor-pointer font-medium text-orbit-teal hover:underline"
              >
                Request a plugin
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5">
            {/* Skill Categories & Counts */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {SKILL_CATEGORIES.map((cat) => {
                  const isActive = selectedSkillCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedSkillCategory(cat)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                        isActive
                          ? 'bg-orbit-lavender-pill text-orbit-lavender-ink'
                          : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="text-[12px] text-orbit-muted tabular-nums">
                {skills.length} skills · {addedSkillsCount} in prompt menu
              </div>
            </div>

            {visibleSkills.length > 0 ? (
              <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {visibleSkills.map((skill) => (
                  <div
                    key={skill.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-orbit-border bg-orbit-surface px-4 py-3.5 transition-colors hover:border-orbit-border-strong"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      <WorkspaceSkillIcon iconKey={skill.iconKey} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[14.5px] font-semibold text-orbit-ink">
                            {skill.name}
                          </span>
                          {skill.verified && (
                            <ShieldCheck
                              className="h-3.5 w-3.5 shrink-0 text-orbit-teal"
                              aria-label="Verified Orbit skill"
                            />
                          )}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-orbit-muted-2">
                          {skill.category}
                          {skill.isCustom ? ' · Custom' : ''}
                          {skill.canvasPreferred ? ' · Canvas' : ''}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-orbit-muted">
                          {skill.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUseSkill(skill)}
                        className="h-9 cursor-pointer rounded-xl border border-orbit-border bg-orbit-canvas px-3 text-[12.5px] font-medium whitespace-nowrap text-orbit-ink transition-colors hover:bg-orbit-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSkillAdded(skill.id)}
                        aria-label={
                          skill.added
                            ? `Remove ${skill.name} from prompt menu`
                            : `Add ${skill.name} to prompt menu`
                        }
                        title={
                          skill.added
                            ? 'Added to prompt menu (click to remove)'
                            : 'Add to prompt menu'
                        }
                        className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                          skill.added
                            ? 'border-orbit-teal-border bg-orbit-teal-soft text-orbit-teal hover:bg-orbit-teal-surface'
                            : 'border-orbit-border bg-orbit-canvas text-orbit-ink-secondary hover:bg-orbit-subtle hover:text-orbit-ink'
                        }`}
                      >
                        {skill.added ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-6 rounded-2xl border border-orbit-border bg-orbit-surface p-8 text-center">
                <p className="text-[14px] font-medium text-orbit-ink">
                  No skills match your filter
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedSkillCategory('All');
                    setManageOnly(false);
                  }}
                  className="mt-3 cursor-pointer rounded-xl border border-orbit-border px-3.5 py-1.5 text-[12.5px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  Show all skills
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Custom Skill Modal */}
      {showCreateSkillModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create custom skill"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1.5px]"
          onClick={() => setShowCreateSkillModal(false)}
        >
          <div
            className="w-full max-w-[480px] rounded-2xl border border-orbit-border bg-orbit-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold text-orbit-ink">
                  Create custom skill
                </h2>
                <p className="mt-0.5 text-[12.5px] text-orbit-muted">
                  Save a reusable workflow instruction into your Orbit prompt menu.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreateSkillModal(false)}
                className="cursor-pointer rounded-lg p-1.5 text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitSkill} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="orbit-skill-name"
                  className="block text-[12.5px] font-medium text-orbit-ink-secondary"
                >
                  Skill name
                </label>
                <input
                  id="orbit-skill-name"
                  type="text"
                  autoFocus
                  value={skillName}
                  onChange={(e) => {
                    setSkillName(e.target.value);
                    if (skillFormError) setSkillFormError(null);
                  }}
                  placeholder="e.g., Weekly KPI Memo"
                  className="mt-1 h-9.5 w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3 text-[13.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="orbit-skill-category"
                    className="block text-[12.5px] font-medium text-orbit-ink-secondary"
                  >
                    Category
                  </label>
                  <select
                    id="orbit-skill-category"
                    value={skillCategory}
                    onChange={(e) =>
                      setSkillCategory(
                        e.target.value as Exclude<WorkspaceSkillCategory, 'All'>
                      )
                    }
                    className="mt-1 h-9.5 w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3 text-[13px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  >
                    <option value="Research">Research</option>
                    <option value="Documents">Documents</option>
                    <option value="Data">Data</option>
                    <option value="Engineering">Engineering</option>
                    <option value="Communication">Communication</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="orbit-skill-mode"
                    className="block text-[12.5px] font-medium text-orbit-ink-secondary"
                  >
                    Default mode
                  </label>
                  <select
                    id="orbit-skill-mode"
                    value={skillMode}
                    onChange={(e) => setSkillMode(e.target.value as AgentMode)}
                    className="mt-1 h-9.5 w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3 text-[13px] text-orbit-ink focus:border-orbit-teal focus:outline-none"
                  >
                    <option value="agent">Autonomous Agent</option>
                    <option value="research">Deep Research</option>
                    <option value="swarm">Specialist Swarm</option>
                    <option value="fast">Fast</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="orbit-skill-desc"
                  className="block text-[12.5px] font-medium text-orbit-ink-secondary"
                >
                  Short description
                </label>
                <input
                  id="orbit-skill-desc"
                  type="text"
                  value={skillDescription}
                  onChange={(e) => setSkillDescription(e.target.value)}
                  placeholder="Summarize revenue, retention, and team priorities"
                  className="mt-1 h-9.5 w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3 text-[13.5px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="orbit-skill-prompt"
                  className="block text-[12.5px] font-medium text-orbit-ink-secondary"
                >
                  Instruction prompt
                </label>
                <textarea
                  id="orbit-skill-prompt"
                  rows={3}
                  value={skillPrompt}
                  onChange={(e) => {
                    setSkillPrompt(e.target.value);
                    if (skillFormError) setSkillFormError(null);
                  }}
                  placeholder="Structure the output with an executive summary, metric table, and 3 explicit next actions."
                  className="mt-1 w-full rounded-xl border border-orbit-border bg-orbit-canvas px-3 py-2 text-[13px] text-orbit-ink placeholder:text-orbit-faint focus:border-orbit-teal focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-orbit-ink-secondary">
                <input
                  type="checkbox"
                  checked={skillCanvas}
                  onChange={(e) => setSkillCanvas(e.target.checked)}
                  className="h-4 w-4 rounded border-orbit-border text-orbit-teal focus:ring-orbit-teal"
                />
                <span>Open deliverables in Canvas automatically</span>
              </label>

              {skillFormError && (
                <p role="alert" className="text-[12.5px] font-medium text-orbit-danger">
                  {skillFormError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateSkillModal(false)}
                  className="cursor-pointer rounded-xl border border-orbit-border bg-orbit-surface px-4 py-2 text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-xl bg-orbit-cta px-4 py-2 text-[13px] font-medium text-orbit-cta-text hover:bg-orbit-cta-hover"
                >
                  Create skill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
