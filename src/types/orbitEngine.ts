export type ModelTier = 'fast' | 'balanced' | 'reasoning' | 'local';

export type ModelProvider =
  | 'Google'
  | 'Anthropic'
  | 'OpenAI'
  | 'DeepSeek'
  | 'Local-Ollama';

export interface ModelCandidate {
  id: string;
  name: string;
  provider: ModelProvider;
  tier: ModelTier;
  contextWindow: number;
  costPerMillionInputTokens: number;
  costPerMillionOutputTokens: number;
  avgLatencyMs: number;
  reasoningEffort: 'none' | 'low' | 'high';
  isLocal: boolean;
  description: string;
}

export type TaskCategory =
  | 'simple_edit'
  | 'quick_qa'
  | 'creative_draft'
  | 'complex_architecture'
  | 'deep_reasoning'
  | 'code_generation'
  | 'multimodal_doc';

export interface ModelRoutingDecision {
  prompt: string;
  complexityScore: number; // 0 to 100
  taskCategory: TaskCategory;
  recommendedModel: ModelCandidate;
  fallbackChain: ModelCandidate[];
  estimatedCost: number;
  frontierDefaultCost: number;
  savingsPercentage: number;
  estimatedLatencyMs: number;
  rationale: string;
  reasoningEffort: 'none' | 'low' | 'high';
  localCompatible: boolean;
}

export type MemoryCategory =
  | 'location'
  | 'tech_stack'
  | 'preference'
  | 'project'
  | 'identity'
  | 'constraint';

export interface LocalMemoryFact {
  id: string;
  category: MemoryCategory;
  fact: string;
  extractedFrom?: string;
  confidence: number;
  createdAt: string;
  enabled: boolean;
  sourceChatId?: string;
}

export interface FailoverProviderStatus {
  provider: ModelProvider;
  model: string;
  status: 'healthy' | 'degraded' | 'rate_limited' | 'offline';
  latencyMs: number;
  lastChecked: string;
  successRate: number;
  errorCount: number;
}

export type McpToolCategory =
  | 'file_read'
  | 'file_write'
  | 'script_exec'
  | 'web_search'
  | 'database';

export type McpPermissionPolicy =
  | 'allow_always'
  | 'require_approval'
  | 'sandbox_isolated';

export interface McpToolExecutionRecord {
  id: string;
  toolName: string;
  category: McpToolCategory;
  parameters: Record<string, unknown>;
  policy: McpPermissionPolicy;
  status: 'pending' | 'approved' | 'executing' | 'completed' | 'healed' | 'blocked';
  durationMs: number;
  resultSnippet: string;
  remediationNote?: string;
  timestamp: string;
}

export interface ContextCompressionMetrics {
  originalTokens: number;
  compressedTokens: number;
  tokensSaved: number;
  reductionPercentage: number;
  originalBytes: number;
  compressedBytes: number;
  bytesSaved: number;
  preservedFacts: string[];
  bandwidthSaverActive: boolean;
}

export interface OrbitEngineSettings {
  autoModelRouting: boolean;
  routingPreference: 'auto' | 'always_fast' | 'always_reasoning' | 'prefer_local';
  localMemoryEnabled: boolean;
  autoExtractMemories: boolean;
  failoverEnabled: boolean;
  mcpSupervisionMode: 'strict' | 'supervised' | 'autonomous_sandbox';
  bandwidthSaverMode: boolean;
  compressionAggression: 'balanced' | 'aggressive';
}
