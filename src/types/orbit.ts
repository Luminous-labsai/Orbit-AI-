export type OrbitView =
  | 'tasks'
  | 'automations'
  | 'library'
  | 'integrations'
  | 'settings';

export type SettingsTab =
  | 'profile'
  | 'preferences'
  | 'engine'
  | 'privacy'
  | 'notifications';

export type IntegrationCategory =
  | 'All'
  | 'Productivity'
  | 'Communication'
  | 'Files'
  | 'Search';

export type FileTypeFilter = 'All' | 'PDF' | 'DOCX' | 'XLSX' | 'Other';

export type LibraryCategoryFilter =
  | 'All'
  | 'Text & PDF'
  | 'Websites'
  | 'Slides'
  | 'Games'
  | 'Spreadsheets'
  | 'Images'
  | 'Videos'
  | 'Audio'
  | 'Mobile apps'
  | 'Others';

export type LibrarySortOption = 'date-desc' | 'name-asc';

export type IntegrationSortOption = 'featured' | 'name-asc' | 'status';

export type AgentMode = 'agent' | 'research' | 'fast' | 'swarm';

export type ArtifactKind = 'document' | 'slides' | 'table' | 'code';

export interface SlideItem {
  id: string;
  title: string;
  kicker: string;
  bullets: string[];
  note?: string;
}

export interface ArtifactVersionSnapshot {
  version: number;
  title: string;
  kind: ArtifactKind;
  content: string;
  updatedAt: string;
  slides?: SlideItem[];
  tableData?: {
    headers: string[];
    rows: string[][];
  };
}

export interface ArtifactItem {
  id: string;
  title: string;
  kind: ArtifactKind;
  version: number;
  updatedAt: string;
  content: string;
  slides?: SlideItem[];
  tableData?: {
    headers: string[];
    rows: string[][];
  };
  versions?: ArtifactVersionSnapshot[];
}

export interface ToolCallItem {
  id: string;
  toolName: string;
  target: string;
  status: 'running' | 'completed' | 'blocked';
  durationMs: string;
  detail: string;
}

export interface InlineApprovalRequest {
  id: string;
  actionTitle: string;
  integrationName: string;
  integrationId?: string;
  payloadPreview: string;
  status: 'pending' | 'approved' | 'skipped' | 'blocked';
  toolSlug?: string;
  toolArguments?: Record<string, unknown>;
  resultUrl?: string;
  resultMessage?: string;
}

export interface SwarmSubAgent {
  id: string;
  name: string;
  role: string;
  badge: string;
  focus?: string;
  status: 'pending' | 'working' | 'completed' | 'failed';
  progressPercent: number;
  currentActivity: string;
  outputSummary?: string;
  durationMs?: string;
  toolCallsCount: number;
  sourcesFound?: string[];
}

export interface ReasoningStep {
  id: string;
  label: string;
  detail?: string;
  status: 'running' | 'completed' | 'skipped' | 'failed';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system-steer';
  content: string;
  timestamp: string;
  mode?: AgentMode;
  attachedSources?: string[];
  reasoningSummary?: string;
  thoughtProcess?: string;
  reasoningSteps?: ReasoningStep[];
  thinkingSeconds?: number;
  toolCalls?: ToolCallItem[];
  swarmAgents?: SwarmSubAgent[];
  citations?: string[];
  artifactId?: string;
  approval?: InlineApprovalRequest;
  isStreaming?: boolean;
}

export interface ContextMention {
  id: string;
  label: string;
  kind: 'file' | 'integration' | 'task';
  subtitle: string;
}

export interface WorkspaceTab {
  id: string;
  title: string;
  customTitle?: string;
  view: OrbitView;
}

export type WorkspaceLayoutMode = 'chat' | 'split' | 'canvas';

export interface TabSessionState {
  promptValue: string;
  agentMode: AgentMode;
  attachedFiles: string[];
  activeSkillId?: string | null;
  activeRecentTaskId: string | null;
  activeTask: ActiveWorkspaceTask;
  messages: ChatMessage[];
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  canvasMode?: boolean;
  workspaceLayout?: WorkspaceLayoutMode;
  rightPaneMode: 'activity' | 'artifact';
  sessionDirty: boolean;
}

export interface RecentTask {
  id: string;
  title: string;
  prompt: string;
  updatedAt: string;
  createdAtIso?: string;
  status: 'Completed' | 'In progress' | 'Draft' | 'Stopped';
  mode?: AgentMode;
  outputSummary?: string;
  outputHighlights?: string[];
  outputSources?: string[];
  messages?: ChatMessage[];
  artifact?: ArtifactItem;
  artifactsById?: Record<string, ArtifactItem>;
  activeTask?: ActiveWorkspaceTask;
}

export interface ConversationHistoryTurn {
  role: 'user' | 'assistant' | 'system-steer';
  content: string;
}

export interface ActiveArtifactPayload {
  id: string;
  title: string;
  kind: ArtifactKind;
  version: number;
  content: string;
  slides?: SlideItem[];
}

export interface AttachedDocumentPayload {
  name: string;
  mimeType?: string;
  content?: string;
  base64Data?: string;
}

export interface ActivitySubStep {
  id: string;
  label: string;
  status: 'completed' | 'active' | 'pending';
}

export interface ActivityStep {
  id: string;
  label: string;
  status: 'completed' | 'active' | 'pending';
  subSteps?: ActivitySubStep[];
}

export interface ActiveWorkspaceTask {
  id: string;
  title: string;
  category: string;
  sourcesCount: number;
  requiresReview: boolean;
  steps: ActivityStep[];
  reviewSummary: string;
  outputSummary?: string;
  outputHighlights?: string[];
  outputSources?: string[];
  toolCalls?: ToolCallItem[];
  swarmAgents?: SwarmSubAgent[];
}

export interface ScheduleItem {
  id: string;
  title: string;
  cadence: string;
  nextRun: string;
  nextRunAt?: string;
  enabled: boolean;
  iconType: 'doc' | 'mail' | 'calendar';
  lastRunAt?: string;
  lastRunAtIso?: string;
  lastSummary?: string;
  prompt?: string;
}

export type AutomationEventType =
  | 'file_added'
  | 'task_shared'
  | 'meeting_ended'
  | 'task_completed';

export interface AutomationRule {
  id: string;
  trigger: string;
  action: string;
  enabled: boolean;
  runCount?: number;
  lastRunAt?: string;
  lastRunAtIso?: string;
  lastSummary?: string;
}

export interface AutomationRunLogEntry {
  id: string;
  kind: 'schedule' | 'automation';
  sourceId: string;
  title: string;
  triggerOrCadence: string;
  executedAt: string;
  executedAtLabel: string;
  durationMs: number;
  live: boolean;
  summary: string;
  eventType?: AutomationEventType | 'manual' | 'scheduled';
  sources?: string[];
}

export interface LibraryFile {
  id: string;
  name: string;
  typeLabel: string;
  extension: 'PDF' | 'DOCX' | 'XLSX' | 'Other';
  addedDate: string;
  addedAtIso?: string;
  location: string;
  sizeLabel: string;
  summary?: string;
  content?: string;
  mimeType?: string;
  base64Data?: string;
}

export interface IntegrationItem {
  id: string;
  name: string;
  description: string;
  permissionText: string;
  category: Exclude<IntegrationCategory, 'All'>;
  kind: 'oauth' | 'toggle';
  connected: boolean;
  iconKey:
    | 'google-drive'
    | 'google-docs'
    | 'gmail'
    | 'calendar'
    | 'slack'
    | 'notion'
    | 'web-search'
    | 'composio';
  lastSynced?: string;
}

export type WorkspaceSkillCategory =
  | 'All'
  | 'Research'
  | 'Documents'
  | 'Data'
  | 'Engineering'
  | 'Communication';

export interface WorkspaceSkill {
  id: string;
  name: string;
  description: string;
  category: Exclude<WorkspaceSkillCategory, 'All'>;
  iconKey: 'research' | 'spreadsheet' | 'slides' | 'code' | 'document' | 'mail';
  promptTemplate: string;
  recommendedMode: AgentMode;
  canvasPreferred?: boolean;
  added: boolean;
  verified?: boolean;
  isCustom?: boolean;
}

export interface PrivacySettings {
  confirmExternalActions: boolean;
  useTaskHistory: boolean;
  dataRetention: '30 days' | '90 days' | '6 months' | '12 months' | 'Forever';
}

export interface ProfileSettings {
  fullName: string;
  email: string;
  role: string;
  timezone: string;
}

export type ThemeMode = 'light' | 'dark';

export interface PreferenceSettings {
  defaultView: OrbitView;
  responseTone: 'Concise' | 'Balanced' | 'Detailed';
  keyboardShortcuts: boolean;
  theme: ThemeMode;
  logoStyle?: 'nexus' | 'prism' | 'stellar';
}

export interface NotificationSettings {
  scheduleDigests: boolean;
  reviewApprovals: boolean;
  integrationAlerts: boolean;
}

export type ToastVariant = 'success' | 'error' | 'warning';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
}

export interface WorkspaceNotification {
  id: string;
  title: string;
  time: string;
  timestampIso?: string;
  unread: boolean;
  targetView?: OrbitView;
  targetTaskId?: string;
}
