import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Columns2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Paperclip,
  Pause,
  Play,
  Plug,
  Plus,
  Presentation,
  Puzzle,
  Search,
  Send,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  ChatMessage,
  ImageAspectRatio,
  IntegrationItem,
  LibraryFile,
  ProfileSettings,
  RecentTask,
  ToastVariant,
  WorkspaceLayoutMode,
  WorkspaceSkill,
} from '../../types/orbit';
import { buildContextMentions } from '../../utils/agentEngine';
import { DESIGN_VIEW_STARTERS, IMAGE_STYLE_PRESETS } from '../../utils/canvasDesign';
import { SLIDE_TEMPLATE_PRESETS } from '../../utils/canvasStudio';
import { SUGGESTED_TASKS } from '../../data/orbitSeed';
import { buildTaskProgressSummary } from '../../utils/manusTimeline';
import type { ImageEditSubmitPayload } from '../DesignCanvasView';
import {
  MAX_TASK_PROMPT_CHARS,
  WARN_TASK_PROMPT_CHARS,
  filterWorkspaceSkills,
  hasBlockedDragMime,
  validateTaskPrompt,
} from '../../utils/orbitState';
import {
  composePromptWithVoice,
  formatSpeechErrorMessage,
  getSpeechRecognitionConstructor,
  parseVoiceCommand,
  SpeechRecognitionInstance,
} from '../../utils/voiceCommands';
import { ChatThread } from '../ChatThread';
import {
  IntegrationBrandIcon,
  LibraryFileBadge,
  LogoVariant,
  OrbitLogo,
  TealSwitch,
  WorkspaceSkillIcon,
} from '../OrbitIcons';
import { TasksViewSkeleton, ViewSuspenseFallback } from '../Skeletons';

const ArtifactCanvasPane = React.lazy(() =>
  import('../ArtifactCanvasPane').then((m) => ({ default: m.ArtifactCanvasPane }))
);

interface TasksViewProps {
  activeTabId?: string;
  activeRecentTaskId?: string | null;
  promptValue: string;
  onPromptChange: (value: string) => void;
  agentMode: AgentMode;
  onAgentModeChange: (mode: AgentMode) => void;
  attachedFiles: string[];
  onAttachFiles: (names: string[]) => void;
  onUploadAndAttachFiles?: (files: FileList) => void;
  onRemoveAttachedFile: (name: string) => void;
  messages: ChatMessage[];
  isRunning: boolean;
  isPaused: boolean;
  onRunTask: (
    overridePrompt?: string,
    options?: { mode?: AgentMode; sources?: string[] }
  ) => void;
  onSteerRun: (instruction: string) => void;
  onTogglePause: () => void;
  onStopRun: () => void;
  onApproveAction: (messageId: string) => void;
  onReviewAction?: (messageId: string) => void;
  onSkipAction: (messageId: string) => void;
  onEditMessage?: (messageId: string, nextContent: string) => void;
  onRegenerateMessage: (messageId: string) => void;
  activeTask: ActiveWorkspaceTask;
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  canvasMode?: boolean;
  workspaceLayout?: WorkspaceLayoutMode;
  onChangeWorkspaceLayout?: (layout: WorkspaceLayoutMode) => void;
  onToggleCanvasMode?: () => void;
  onOpenArtifact: (artifactId: string) => void;
  onOpenMessageInCanvas?: (message: ChatMessage, suggestedTitle?: string) => void;
  onUpdateArtifact: (updated: ArtifactItem) => void;
  onReviseArtifact: (instruction: string) => void;
  onReviseImageArtifact?: (payload: ImageEditSubmitPayload) => Promise<void> | void;
  onStartDesignStarter?: (
    prompt: string,
    aspectRatio?: ImageAspectRatio,
    suggestedTitle?: string
  ) => void;
  isRevisingArtifact?: boolean;
  onSaveArtifactToLibrary: (artifact: ArtifactItem) => void;
  onShareArtifact?: (artifact: ArtifactItem, target?: string) => void;
  onShareCurrentTask?: () => void;
  onOpenIntegrations?: () => void;
  onOpenSkillsView?: (opts?: { openCreate?: boolean }) => void;
  onOpenLibrary?: () => void;
  onToggleIntegration?: (integrationId: string) => void;
  onConnectIntegration?: (integrationId: string) => void;
  onSelectRecentTask?: (task: RecentTask) => void;
  skills?: WorkspaceSkill[];
  activeSkillId?: string | null;
  onSelectSkill?: (skill: WorkspaceSkill | null) => void;
  onScheduleFromTask: (title: string, prompt?: string) => void;
  onOpenSourceFile: (filename: string) => void;
  onNewChat: () => void;
  libraryFiles: LibraryFile[];
  integrations: IntegrationItem[];
  recentTasks: RecentTask[];
  profile: ProfileSettings;
  onNotify: (title: string, description?: string, variant?: ToastVariant) => void;
  isLoading?: boolean;
  supabaseToken?: string | null;
  logoVariant?: LogoVariant;
}

export function TasksView({
  activeTabId,
  activeRecentTaskId,
  promptValue,
  onPromptChange,
  agentMode: _agentMode,
  onAgentModeChange,
  attachedFiles,
  onAttachFiles,
  onUploadAndAttachFiles,
  onRemoveAttachedFile,
  messages,
  isRunning,
  isPaused,
  onRunTask,
  onSteerRun,
  onTogglePause,
  onStopRun,
  onApproveAction,
  onReviewAction,
  onSkipAction,
  onEditMessage,
  onRegenerateMessage,
  activeTask,
  artifactsById,
  activeArtifact,
  canvasMode = false,
  workspaceLayout,
  onChangeWorkspaceLayout,
  onToggleCanvasMode,
  onOpenArtifact,
  onOpenMessageInCanvas,
  onUpdateArtifact,
  onReviseArtifact,
  onReviseImageArtifact,
  onStartDesignStarter,
  isRevisingArtifact = false,
  onSaveArtifactToLibrary,
  onShareArtifact,
  onShareCurrentTask,
  onOpenIntegrations,
  onOpenSkillsView,
  onOpenLibrary,
  onToggleIntegration,
  onConnectIntegration,
  onSelectRecentTask,
  skills = [],
  activeSkillId = null,
  onSelectSkill,
  onScheduleFromTask,
  onOpenSourceFile,
  onNewChat,
  libraryFiles,
  integrations,
  recentTasks,
  profile,
  onNotify,
  isLoading = false,
  supabaseToken,
  logoVariant = 'nexus',
}: TasksViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const voiceStartWatchdogRef = useRef<number | null>(null);
  const manualVoiceStopRef = useRef(false);
  const basePromptRef = useRef<string>('');

  const [isDragging, setIsDragging] = useState(false);
  const [blockedDragActive, setBlockedDragActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceAutoRun, setVoiceAutoRun] = useState(true);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [plusSubmenu, setPlusSubmenu] = useState<'skills' | 'recent' | 'library' | null>(null);
  const [skillsSearchQuery, setSkillsSearchQuery] = useState('');
  const [connectorsMenuOpen, setConnectorsMenuOpen] = useState(false);
  const [connectorSearchQuery, setConnectorSearchQuery] = useState('');
  const [taskProgressExpanded, setTaskProgressExpanded] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [canvasSubView, setCanvasSubView] = useState<'deliverable' | 'computer'>('deliverable');
  const [homeLauncherTab, setHomeLauncherTab] = useState<
    'default' | 'slides' | 'wide-research' | 'spreadsheet'
  >('default');
  const [slideDeckCount, setSlideDeckCount] = useState<'5–7 slides' | '8–12 slides'>('5–7 slides');

  const activeSkill = activeSkillId
    ? skills.find((s) => s.id === activeSkillId) ?? null
    : null;

  const plusMenuRef = useRef<HTMLDivElement>(null);
  const connectorsMenuRef = useRef<HTMLDivElement>(null);
  const contextPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setValidationError(null);
    setMentionQuery(null);
    setActiveMentionIndex(0);
    setPlusMenuOpen(false);
    setPlusSubmenu(null);
    setConnectorsMenuOpen(false);
    setTaskProgressExpanded(false);
    setCanvasSubView('deliverable');
    setHomeLauncherTab('default');
  }, [activeTabId, activeTask.id, messages.length === 0]);

  useEffect(() => {
    if (!isRunning) {
      setElapsedSeconds(0);
      return;
    }
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, isPaused]);

  useEffect(() => {
    setActiveMentionIndex(0);
  }, [mentionQuery]);

  useEffect(() => {
    if (!plusMenuOpen && !connectorsMenuOpen && mentionQuery === null) {
      return;
    }
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (plusMenuOpen && plusMenuRef.current && !plusMenuRef.current.contains(target)) {
        setPlusMenuOpen(false);
        setPlusSubmenu(null);
      }
      if (
        connectorsMenuOpen &&
        connectorsMenuRef.current &&
        !connectorsMenuRef.current.contains(target)
      ) {
        setConnectorsMenuOpen(false);
      }
      if (mentionQuery !== null && contextPickerRef.current && !contextPickerRef.current.contains(target)) {
        const contextBtn = document.querySelector('[data-context-button="true"]');
        if (!contextBtn?.contains(target)) {
          setMentionQuery(null);
        }
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusMenuOpen(false);
        setPlusSubmenu(null);
        setConnectorsMenuOpen(false);
        setMentionQuery(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [plusMenuOpen, connectorsMenuOpen, mentionQuery]);

  const voiceAutoRunRef = useRef(voiceAutoRun);
  voiceAutoRunRef.current = voiceAutoRun;

  const latestCallbacksRef = useRef({
    isRunning,
    isPaused,
    onPromptChange,
    onRunTask,
    onSteerRun,
    onTogglePause,
    onStopRun,
    onNewChat,
    onNotify,
  });
  latestCallbacksRef.current = {
    isRunning,
    isPaused,
    onPromptChange,
    onRunTask,
    onSteerRun,
    onTogglePause,
    onStopRun,
    onNewChat,
    onNotify,
  };

  const inConversation = messages.length > 0;

  useEffect(() => {
    return () => {
      if (voiceStartWatchdogRef.current !== null) {
        window.clearTimeout(voiceStartWatchdogRef.current);
        voiceStartWatchdogRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore teardown errors from already-ended recognition sessions
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = inConversation ? 132 : 160;
    const minHeight = 44;
    const targetHeight = Math.max(minHeight, Math.min(el.scrollHeight, maxHeight));
    el.style.height = `${targetHeight}px`;
  }, [promptValue, inConversation, canvasMode, isRunning]);

  useEffect(() => {
    if (inConversation) {
      threadEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages.length, inConversation]);

  const handlePromptTextChange = (nextVal: string) => {
    onPromptChange(nextVal);
    if (validationError) setValidationError(null);

    const match = nextVal.match(/@([a-zA-Z0-9._\-\s]{0,24})$/);
    if (match) {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery(null);
    }
  };

  const handlePickMention = (label: string) => {
    const cleaned = promptValue.replace(/@([a-zA-Z0-9._\-\s]{0,24})$/, '').trimEnd();
    onPromptChange(cleaned);
    onAttachFiles([label]);
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateTaskPrompt(promptValue);
    if (!check.valid) {
      const errMsg = check.error || 'Please review your prompt.';
      setValidationError(errMsg);
      if (promptValue.length > MAX_TASK_PROMPT_CHARS) {
        onNotify(
          'Prompt too long',
          `Limit is ${MAX_TASK_PROMPT_CHARS.toLocaleString()} characters.`,
          'error'
        );
      }
      textareaRef.current?.focus();
      return;
    }
    setValidationError(null);
    setMentionQuery(null);

    if (isRunning) {
      onSteerRun(promptValue);
      return;
    }
    onRunTask();
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (onUploadAndAttachFiles) {
      onUploadAndAttachFiles(fileList);
      return;
    }
    const names = Array.from(fileList).map((f) => f.name);
    onAttachFiles(names);
  };

  const clearVoiceWatchdog = () => {
    if (voiceStartWatchdogRef.current !== null) {
      window.clearTimeout(voiceStartWatchdogRef.current);
      voiceStartWatchdogRef.current = null;
    }
  };

  const stopVoiceRecognition = () => {
    clearVoiceWatchdog();
    manualVoiceStopRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if recognition already stopped
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript('');
  };

  const handleMicToggle = () => {
    if (isListening) {
      stopVoiceRecognition();
      return;
    }

    const SpeechCtor = getSpeechRecognitionConstructor();
    if (!SpeechCtor) {
      const msg =
        'Voice dictation is not supported in this browser. Please use Chrome, Edge, or Safari.';
      setValidationError(msg);
      onNotify(
        'Voice input unavailable',
        'SpeechRecognition API is not supported in this browser environment',
        'error'
      );
      return;
    }

    clearVoiceWatchdog();
    manualVoiceStopRef.current = false;
    setValidationError(null);
    setInterimTranscript('');
    basePromptRef.current = promptValue;

    const recognition = new SpeechCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang =
      typeof navigator !== 'undefined' && navigator.language
        ? navigator.language
        : 'en-US';
    recognition.maxAlternatives = 1;

    let started = false;
    let handledFinal = false;
    let receivedResult = false;
    let receivedError = false;

    recognition.onstart = () => {
      started = true;
      clearVoiceWatchdog();
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      started = true;
      clearVoiceWatchdog();
      receivedResult = true;
      const chunks: string[] = [];
      let hasFinal = false;
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alt = result?.[0]?.transcript ?? '';
        if (alt) chunks.push(alt);
        if (result?.isFinal) {
          hasFinal = true;
        }
      }

      const rawTranscript = chunks.join(' ').trim();
      setInterimTranscript(rawTranscript);

      if (!hasFinal) {
        latestCallbacksRef.current.onPromptChange(
          composePromptWithVoice(basePromptRef.current, rawTranscript)
        );
        return;
      }

      if (handledFinal) return;
      handledFinal = true;

      try {
        recognition.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
      setIsListening(false);
      setInterimTranscript('');

      const callbacks = latestCallbacksRef.current;
      const parsed = parseVoiceCommand(rawTranscript, {
        isRunning: callbacks.isRunning,
        autoRunByDefault: voiceAutoRunRef.current,
      });

      if (parsed.kind === 'empty') {
        callbacks.onPromptChange(basePromptRef.current);
        return;
      }

      if (parsed.kind === 'control') {
        callbacks.onPromptChange(basePromptRef.current);
        if (parsed.action === 'pause') {
          if (callbacks.isRunning && !callbacks.isPaused) {
            callbacks.onTogglePause();
          } else {
            callbacks.onNotify('Voice command', 'No active run to pause', 'warning');
          }
        } else if (parsed.action === 'resume') {
          if (callbacks.isRunning && callbacks.isPaused) {
            callbacks.onTogglePause();
          } else {
            callbacks.onNotify('Voice command', 'No paused run to resume', 'warning');
          }
        } else if (parsed.action === 'stop') {
          if (callbacks.isRunning) {
            callbacks.onStopRun();
          } else {
            callbacks.onNotify('Voice command', 'No active run to stop', 'warning');
          }
        } else if (parsed.action === 'clear') {
          callbacks.onNewChat();
          callbacks.onNotify('Started a new task');
        }
        return;
      }

      const fullPrompt = composePromptWithVoice(
        basePromptRef.current,
        parsed.prompt
      );
      callbacks.onPromptChange(fullPrompt);

      if (parsed.autoRun && fullPrompt.trim()) {
        setMentionQuery(null);
        if (callbacks.isRunning) {
          callbacks.onSteerRun(fullPrompt);
        } else {
          callbacks.onNotify('Voice command triggered', fullPrompt);
          callbacks.onRunTask(fullPrompt);
        }
      } else {
        textareaRef.current?.focus();
      }
    };

    recognition.onerror = (event) => {
      clearVoiceWatchdog();
      receivedError = true;
      setIsListening(false);
      setInterimTranscript('');
      recognitionRef.current = null;
      const msg =
        event.error === 'aborted' && !manualVoiceStopRef.current
          ? 'Voice dictation ended without microphone access or was interrupted in this browser.'
          : formatSpeechErrorMessage(event.error);
      if (msg) {
        setValidationError(msg);
        onNotify('Voice input issue', msg, 'error');
      }
    };

    recognition.onend = () => {
      clearVoiceWatchdog();
      setIsListening(false);
      setInterimTranscript('');
      recognitionRef.current = null;
      if (!manualVoiceStopRef.current && !receivedResult && !receivedError && !handledFinal) {
        const msg =
          'No voice transcript was captured. Check microphone access or type your prompt.';
        setValidationError(msg);
        onNotify('Voice input ended', msg, 'warning');
      }
    };

    recognitionRef.current = recognition;
    voiceStartWatchdogRef.current = window.setTimeout(() => {
      voiceStartWatchdogRef.current = null;
      if (started || manualVoiceStopRef.current || receivedError || receivedResult) return;
      manualVoiceStopRef.current = true;
      try {
        recognition.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
      const msg =
        'Microphone dictation could not start in this browser or preview frame. Check microphone permission or type your prompt.';
      setValidationError(msg);
      onNotify('Voice input unavailable', msg, 'error');
    }, 1200);

    try {
      recognition.start();
    } catch {
      clearVoiceWatchdog();
      recognitionRef.current = null;
      setIsListening(false);
      const msg =
        'Unable to start voice recognition. Check microphone permissions and try again.';
      setValidationError(msg);
      onNotify('Voice input unavailable', msg, 'error');
    }
  };

  const mentionResults =
    mentionQuery !== null
      ? buildContextMentions(
          libraryFiles,
          integrations,
          recentTasks,
          mentionQuery,
          activeRecentTaskId
        )
      : [];
  const safeMentionIdx =
    mentionResults.length > 0
      ? Math.min(Math.max(0, activeMentionIndex), mentionResults.length - 1)
      : -1;

  const isOverPromptLimit = promptValue.length > MAX_TASK_PROMPT_CHARS;
  const isNearPromptLimit = promptValue.length >= WARN_TASK_PROMPT_CHARS;

  const renderComposer = (compact: boolean) => (
    <form
      onSubmit={handleSubmit}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
        setBlockedDragActive(hasBlockedDragMime(e.dataTransfer?.items));
      }}
      onDragLeave={() => {
        setIsDragging(false);
        setBlockedDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        setBlockedDragActive(false);
        handleFilesSelected(e.dataTransfer.files);
      }}
      className={`relative rounded-2xl border bg-orbit-surface shadow-xs transition-all ${
        blockedDragActive
          ? 'border-orbit-danger bg-orbit-danger-soft ring-2 ring-orbit-danger/20'
          : isDragging
          ? 'border-orbit-purple bg-orbit-lavender-soft ring-2 ring-orbit-purple/20'
          : isOverPromptLimit
          ? 'border-orbit-danger ring-2 ring-orbit-danger/15'
          : 'border-orbit-border focus-within:border-orbit-border-strong focus-within:shadow-md'
      }`}
    >
      {/* Floating @-Mention Context Picker */}
      {mentionQuery !== null && (
        <div
          ref={contextPickerRef}
          role="listbox"
          aria-label="Context mentions"
          className="absolute right-2 bottom-full left-2 z-30 mb-2 overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface p-1.5 shadow-2xl sm:right-auto sm:left-4 sm:w-[380px]"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-orbit-muted-2">
            Ground with workspace context
          </div>
          {mentionResults.length > 0 ? (
            <div className="max-h-56 overflow-y-auto">
              {mentionResults.map((item, idx) => {
                const isSelected = idx === safeMentionIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveMentionIndex(idx)}
                    onClick={() => handlePickMention(item.label)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-orbit-lavender-soft ring-1 ring-orbit-teal/30'
                        : 'hover:bg-orbit-subtle'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {item.kind === 'file' ? (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                      ) : item.kind === 'integration' ? (
                        <Puzzle className="h-3.5 w-3.5 shrink-0 text-orbit-purple" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 shrink-0 text-orbit-muted" />
                      )}
                      <span className="truncate max-w-[210px] text-[13px] font-medium text-orbit-ink">
                        {item.label}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] text-orbit-muted-2">
                      {item.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="px-3 py-3 text-[12px] text-orbit-muted-2">
              No matching files or tools
            </div>
          )}
        </div>
      )}

      <div className="px-4 pt-3.5 pb-1.5 sm:px-4 sm:pt-3.5 sm:pb-2">
        <label htmlFor="orbit-task-prompt" className="sr-only">
          Task prompt
        </label>
        <textarea
          id="orbit-task-prompt"
          ref={textareaRef}
          value={promptValue}
          onChange={(e) => handlePromptTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (mentionQuery !== null) {
              if (e.key === 'Escape') {
                e.preventDefault();
                setMentionQuery(null);
                return;
              }
              if (mentionResults.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveMentionIndex((prev) => (prev + 1) % mentionResults.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveMentionIndex(
                    (prev) => (prev - 1 + mentionResults.length) % mentionResults.length
                  );
                  return;
                }
                if (((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') && safeMentionIdx >= 0) {
                  e.preventDefault();
                  handlePickMention(mentionResults[safeMentionIdx].label);
                  return;
                }
              }
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          rows={1}
          placeholder={
            isRunning
              ? 'Steer Orbit mid-run...'
              : canvasMode
              ? compact
                ? 'Ask Orbit to update Canvas...'
                : 'Describe what you want Orbit to create directly in Canvas...'
              : inConversation
              ? 'Reply or type @ for context...'
              : 'Message Orbit or ask a question...'
          }
          className="min-h-[44px] w-full resize-none border-0 bg-transparent text-[14.5px] leading-relaxed text-orbit-ink placeholder:text-orbit-faint focus:outline-none sm:text-[15px]"
        />

        {(activeSkill || attachedFiles.length > 0) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {activeSkill && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-orbit-lavender-border bg-orbit-lavender-soft px-2.5 py-1 text-[12px] font-medium text-orbit-lavender-text">
                <Puzzle className="h-3.5 w-3.5 text-orbit-purple" />
                <span>Skill: {activeSkill.name}</span>
                <button
                  type="button"
                  aria-label={`Remove skill ${activeSkill.name}`}
                  onClick={() => onSelectSkill?.(null)}
                  className="cursor-pointer rounded p-0.5 text-orbit-muted-2 hover:bg-orbit-hover hover:text-orbit-ink"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
            {attachedFiles.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1.5 rounded-lg border border-orbit-border bg-orbit-sidebar px-2.5 py-1 text-[12px] font-medium text-orbit-ink-secondary"
              >
                <FileText className="h-3.5 w-3.5 text-orbit-teal" />
                <span>@{name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  onClick={() => onRemoveAttachedFile(name)}
                  className="cursor-pointer rounded p-0.5 text-orbit-muted-2 hover:bg-orbit-hover hover:text-orbit-ink"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {isListening && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orbit-teal-border bg-orbit-teal-surface px-3 py-2 text-[12px] text-orbit-teal"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-orbit-teal" />
              <span className="truncate font-medium">
                {interimTranscript
                  ? `Listening: "${interimTranscript}"`
                  : 'Listening… speak a prompt or command (e.g. "Hey Orbit…", "Stop")'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setVoiceAutoRun((prev) => !prev)}
              className={`shrink-0 cursor-pointer rounded-lg border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                voiceAutoRun
                  ? 'border-orbit-teal/30 bg-orbit-surface text-orbit-teal'
                  : 'border-orbit-border bg-orbit-surface text-orbit-muted'
              }`}
            >
              Auto-run: {voiceAutoRun ? 'On' : 'Off'}
            </button>
          </div>
        )}

        {(validationError || isOverPromptLimit || isNearPromptLimit) && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {validationError ? (
              <p role="alert" className="text-[12.5px] font-medium text-orbit-danger">
                {validationError}
              </p>
            ) : isOverPromptLimit ? (
              <p role="alert" className="text-[12.5px] font-medium text-orbit-danger">
                Prompt exceeds {MAX_TASK_PROMPT_CHARS.toLocaleString()} characters. Shorten your prompt or attach long text as a file.
              </p>
            ) : (
              <span className="text-[11.5px] text-amber-600 dark:text-amber-400">
                Approaching prompt limit — long text works best as an attached file.
              </span>
            )}
            {(isNearPromptLimit || isOverPromptLimit) && (
              <span
                className={`ml-auto text-[11.5px] tabular-nums ${
                  isOverPromptLimit
                    ? 'font-semibold text-orbit-danger'
                    : 'font-medium text-amber-600 dark:text-amber-400'
                }`}
              >
                {promptValue.length.toLocaleString()} / {MAX_TASK_PROMPT_CHARS.toLocaleString()}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1 sm:px-3.5 sm:pb-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />

          {/* + Context, Skills, Recent Tasks & Library Menu */}
          <div ref={plusMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMentionQuery(null);
                setConnectorsMenuOpen(false);
                setPlusSubmenu(null);
                setPlusMenuOpen((prev) => !prev);
              }}
              aria-expanded={plusMenuOpen}
              aria-label="Add context, skills, or files"
              title="Add from Drive, skills, tasks, Library, or local files"
              className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                plusMenuOpen
                  ? 'border-orbit-border-strong bg-orbit-subtle text-orbit-ink'
                  : 'border-orbit-border bg-orbit-canvas text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-subtle hover:text-orbit-ink'
              }`}
            >
              <Plus className="h-4 w-4" />
            </button>

            {plusMenuOpen && (() => {
              const filteredMenuSkills = filterWorkspaceSkills(skills, skillsSearchQuery);
              const driveIntegration = integrations.find((i) => i.id === 'int-google-drive');

              const renderSubmenuPanel = () => {
                if (plusSubmenu === 'skills') {
                  return (
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          setPlusSubmenu(null);
                          onOpenSkillsView?.({ openCreate: true });
                        }}
                        className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <span className="flex items-center gap-2">
                          <Plus className="h-4 w-4 text-orbit-ink-secondary" />
                          <span>Add skills</span>
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-orbit-muted-2" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          setPlusSubmenu(null);
                          onOpenSkillsView?.({ openCreate: false });
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                      >
                        <SlidersHorizontal className="h-4 w-4 text-orbit-ink-secondary" />
                        <span>Manage skills</span>
                      </button>
                      <div className="my-1 border-t border-orbit-border-subtle" />
                      <div className="max-h-[240px] space-y-0.5 overflow-y-auto pr-0.5">
                        {filteredMenuSkills.length > 0 ? (
                          filteredMenuSkills.map((skill) => {
                            const isSelected = activeSkillId === skill.id;
                            return (
                              <button
                                key={skill.id}
                                type="button"
                                onClick={() => {
                                  onSelectSkill?.(isSelected ? null : skill);
                                  if (!isSelected) {
                                    onAgentModeChange(skill.recommendedMode);
                                    if (skill.canvasPreferred && !canvasMode && onToggleCanvasMode) {
                                      onToggleCanvasMode();
                                    }
                                    onNotify('Skill active', skill.name);
                                  }
                                  setPlusMenuOpen(false);
                                  setPlusSubmenu(null);
                                }}
                                className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                  isSelected ? 'bg-orbit-lavender-soft' : 'hover:bg-orbit-subtle'
                                }`}
                              >
                                <WorkspaceSkillIcon iconKey={skill.iconKey} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="flex min-w-0 items-center gap-1.5 truncate text-[13px] font-medium text-orbit-ink">
                                      <span className="truncate">{skill.name}</span>
                                      {skill.verified && (
                                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                                      )}
                                    </span>
                                    {isSelected && (
                                      <Check className="h-3.5 w-3.5 shrink-0 text-orbit-teal" />
                                    )}
                                  </div>
                                  <p className="mt-0.5 truncate text-[11.5px] text-orbit-muted">
                                    {skill.description}
                                  </p>
                                </div>
                              </button>
                            );
                          })
                        ) : (
                          <div className="px-3 py-4 text-center text-[12px] text-orbit-muted">
                            No matching skills
                          </div>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2 border-t border-orbit-border-subtle px-2 pt-2 pb-1">
                        <Search className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2" />
                        <input
                          type="text"
                          aria-label="Search skills"
                          value={skillsSearchQuery}
                          onChange={(e) => setSkillsSearchQuery(e.target.value)}
                          placeholder="Search skills"
                          className="w-full bg-transparent text-[12.5px] text-orbit-ink placeholder:text-orbit-muted-2 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                }

                if (plusSubmenu === 'recent') {
                  return (
                    <div className="flex flex-col">
                      <div className="max-h-[250px] space-y-0.5 overflow-y-auto">
                        {recentTasks.length > 0 ? (
                          recentTasks.slice(0, 8).map((task) => (
                            <div
                              key={task.id}
                              className="group flex items-center justify-between gap-1 rounded-xl px-1.5 py-1 hover:bg-orbit-subtle"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onAttachFiles([task.title]);
                                  onNotify('Added task context', task.title);
                                  setPlusMenuOpen(false);
                                  setPlusSubmenu(null);
                                  textareaRef.current?.focus();
                                }}
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-left"
                              >
                                <History className="h-3.5 w-3.5 shrink-0 text-orbit-muted" />
                                <span className="truncate text-[12.5px] font-medium text-orbit-ink">
                                  {task.title}
                                </span>
                              </button>
                              {onSelectRecentTask && (
                                <button
                                  type="button"
                                  aria-label={`Open ${task.title}`}
                                  title={`Open "${task.title}"`}
                                  onClick={() => {
                                    onSelectRecentTask(task);
                                    setPlusMenuOpen(false);
                                    setPlusSubmenu(null);
                                  }}
                                  className="shrink-0 cursor-pointer rounded-lg p-1.5 text-orbit-muted-2 hover:bg-orbit-hover hover:text-orbit-ink"
                                >
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))
                        ) : (
                          <div className="px-3 py-4 text-center text-[12px] text-orbit-muted">
                            No recent tasks yet
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                if (plusSubmenu === 'library') {
                  return (
                    <div className="flex flex-col">
                      <div className="max-h-[230px] space-y-0.5 overflow-y-auto">
                        {libraryFiles.length > 0 ? (
                          libraryFiles.slice(0, 8).map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => {
                                onAttachFiles([file.name]);
                                setPlusMenuOpen(false);
                                setPlusSubmenu(null);
                                textareaRef.current?.focus();
                              }}
                              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-orbit-subtle"
                            >
                              <LibraryFileBadge extension={file.extension} />
                              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-orbit-ink">
                                {file.name}
                              </span>
                            </button>
                          ))
                        ) : (
                          <div className="px-3 py-4 text-center text-[12px] text-orbit-muted">
                            No files in Library
                          </div>
                        )}
                      </div>
                      <div className="mt-1 border-t border-orbit-border-subtle pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            setPlusSubmenu(null);
                            onOpenLibrary?.();
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                        >
                          <BookOpen className="h-4 w-4 text-orbit-ink-secondary" />
                          <span>Open Library</span>
                        </button>
                      </div>
                    </div>
                  );
                }

                return null;
              };

              return (
                <div className="absolute bottom-full left-0 z-30 mb-2 flex items-end gap-2">
                  {/* Main + Menu (on mobile hides when submenu drilled in) */}
                  <div
                    className={`w-[240px] max-w-[calc(100vw-2rem)] rounded-2xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl ${
                      plusSubmenu ? 'hidden sm:block' : 'block'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        setPlusSubmenu(null);
                        if (driveIntegration?.connected) {
                          onAttachFiles(['Google Drive']);
                          onNotify('Added Google Drive context');
                          textareaRef.current?.focus();
                        } else {
                          onConnectIntegration?.('int-google-drive');
                        }
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
                        <path d="M8.5 3.5L2.5 14L5.6 19.3L11.6 8.8L8.5 3.5Z" fill="#0F9D58" />
                        <path d="M15.5 3.5H8.5L14.5 14H21.5L15.5 3.5Z" fill="#F4B400" />
                        <path d="M5.6 19.3H18.4L21.5 14H8.7L5.6 19.3Z" fill="#4285F4" />
                      </svg>
                      <span className="truncate">Add from Google Drive</span>
                    </button>

                    <div className="my-1 border-t border-orbit-border-subtle" />

                    <button
                      type="button"
                      onMouseEnter={() => setPlusSubmenu('skills')}
                      onClick={() => setPlusSubmenu('skills')}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                        plusSubmenu === 'skills'
                          ? 'bg-orbit-subtle text-orbit-ink'
                          : 'text-orbit-ink hover:bg-orbit-subtle'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Puzzle className="h-4 w-4 text-orbit-ink-secondary" />
                        <span>Use skills</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-orbit-muted-2" />
                    </button>

                    <button
                      type="button"
                      onMouseEnter={() => setPlusSubmenu('recent')}
                      onClick={() => setPlusSubmenu('recent')}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                        plusSubmenu === 'recent'
                          ? 'bg-orbit-subtle text-orbit-ink'
                          : 'text-orbit-ink hover:bg-orbit-subtle'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <History className="h-4 w-4 text-orbit-ink-secondary" />
                        <span>Recent tasks</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-orbit-muted-2" />
                    </button>

                    <button
                      type="button"
                      onMouseEnter={() => setPlusSubmenu('library')}
                      onClick={() => setPlusSubmenu('library')}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                        plusSubmenu === 'library'
                          ? 'bg-orbit-subtle text-orbit-ink'
                          : 'text-orbit-ink hover:bg-orbit-subtle'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <BookOpen className="h-4 w-4 text-orbit-ink-secondary" />
                        <span>Library</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-orbit-muted-2" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        setPlusSubmenu(null);
                        fileInputRef.current?.click();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                    >
                      <Paperclip className="h-4 w-4 text-orbit-ink-secondary" />
                      <span>Local files</span>
                    </button>
                  </div>

                  {/* Flyout Submenu (desktop) / Drill-down Panel (mobile) */}
                  {plusSubmenu && (
                    <div className="w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl border border-orbit-border bg-orbit-surface p-1.5 shadow-xl">
                      <div className="mb-1 flex items-center gap-2 border-b border-orbit-border-subtle px-2 pb-1.5 sm:hidden">
                        <button
                          type="button"
                          onClick={() => setPlusSubmenu(null)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-1 text-[12px] font-medium text-orbit-ink hover:bg-orbit-subtle"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          <span>Back</span>
                        </button>
                        <span className="text-[12px] font-semibold text-orbit-muted">
                          {plusSubmenu === 'skills'
                            ? 'Use skills'
                            : plusSubmenu === 'recent'
                            ? 'Recent tasks'
                            : 'Library'}
                        </span>
                      </div>
                      {renderSubmenuPanel()}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Plug / Connectors Quick Popover */}
          <div ref={connectorsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMentionQuery(null);
                setPlusMenuOpen(false);
                setPlusSubmenu(null);
                setConnectorsMenuOpen((prev) => !prev);
              }}
              aria-expanded={connectorsMenuOpen}
              aria-label="Connectors"
              title="Manage active connectors and tools"
              className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                connectorsMenuOpen
                  ? 'border-orbit-border-strong bg-orbit-subtle text-orbit-ink'
                  : 'border-orbit-border bg-orbit-canvas text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-subtle hover:text-orbit-ink'
              }`}
            >
              <Plug className="h-4 w-4" />
            </button>

            {connectorsMenuOpen && (() => {
              const filteredConnectors = integrations
                .filter((item) => {
                  const q = connectorSearchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    item.name.toLowerCase().includes(q) ||
                    item.category.toLowerCase().includes(q)
                  );
                })
                .sort((a, b) => {
                  if (a.kind === 'toggle' && b.kind !== 'toggle') return -1;
                  if (a.kind !== 'toggle' && b.kind === 'toggle') return 1;
                  return 0;
                });

              return (
                <div className="absolute bottom-full left-0 z-30 mb-2 w-[310px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface shadow-xl">
                  <div className="flex items-center justify-between gap-2 border-b border-orbit-border-subtle px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConnectorsMenuOpen(false);
                        onOpenIntegrations?.();
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-0.5 text-[13px] font-medium text-orbit-ink hover:text-orbit-teal"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add connectors</span>
                    </button>
                    <div className="flex items-center gap-1 text-[11px] font-medium text-orbit-muted tabular-nums">
                      <span>{integrations.filter((i) => i.connected).length} active</span>
                      <span aria-hidden="true">·</span>
                      <span>+{integrations.length}</span>
                    </div>
                  </div>

                  <div className="max-h-[304px] space-y-0.5 overflow-y-auto p-1.5">
                    {filteredConnectors.length > 0 ? (
                      filteredConnectors.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-orbit-subtle"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="scale-75 origin-left -mr-2.5">
                              <IntegrationBrandIcon iconKey={item.iconKey} />
                            </div>
                            <span className="truncate text-[13px] font-medium text-orbit-ink">
                              {item.name}
                            </span>
                          </div>

                          {item.kind === 'toggle' ? (
                            <TealSwitch
                              checked={item.connected}
                              onChange={() => onToggleIntegration?.(item.id)}
                              label={`Toggle ${item.name}`}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setConnectorsMenuOpen(false);
                                onConnectIntegration?.(item.id);
                              }}
                              className={`shrink-0 cursor-pointer rounded-lg px-2 py-1 text-[12px] font-medium transition-colors ${
                                item.connected
                                  ? 'text-orbit-teal hover:bg-orbit-teal-soft'
                                  : 'text-orbit-muted hover:bg-orbit-hover hover:text-orbit-ink'
                              }`}
                            >
                              {item.connected ? 'Connected' : 'Connect'}
                            </button>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="px-3 py-4 text-center text-[12px] text-orbit-muted">
                        No matching connectors
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 border-t border-orbit-border-subtle px-3 py-2">
                    <Search className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2" />
                    <input
                      type="text"
                      aria-label="Search connectors"
                      value={connectorSearchQuery}
                      onChange={(e) => setConnectorSearchQuery(e.target.value)}
                      placeholder="Search connectors"
                      className="w-full bg-transparent text-[12.5px] text-orbit-ink placeholder:text-orbit-muted-2 focus:outline-none"
                    />
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-1">
          {/* Canvas Toggle Button in initial composer before conversation header appears */}
          {!inConversation && (
            <button
              type="button"
              onClick={() => onToggleCanvasMode?.()}
              aria-pressed={canvasMode}
              aria-label="Toggle Canvas mode"
              title={
                canvasMode
                  ? 'Canvas mode enabled — output will generate directly in Canvas'
                  : 'Enable Canvas mode to work directly in Canvas'
              }
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl px-2 py-1 text-[12px] font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
                canvasMode
                  ? 'border border-orbit-purple/30 bg-orbit-lavender text-orbit-purple shadow-2xs ring-1 ring-orbit-purple/20'
                  : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
              }`}
            >
              <Layers
                className={`h-3.5 w-3.5 shrink-0 ${canvasMode ? 'text-orbit-purple' : 'text-orbit-muted'}`}
              />
              <span className="hidden sm:inline whitespace-nowrap">Canvas</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleMicToggle}
            aria-label={isListening ? 'Stop voice listening' : 'Dictate task'}
            aria-pressed={isListening}
            title={isListening ? 'Stop listening' : 'Speak a voice command'}
            className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal ${
              isListening
                ? 'border border-orbit-teal bg-orbit-teal-soft text-orbit-teal ring-2 ring-orbit-teal/20'
                : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
            }`}
          >
            <Mic className={`h-4 w-4 ${isListening ? 'animate-pulse' : ''}`} />
          </button>

          {isRunning ? (
            <button
              type="submit"
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-orbit-steer px-3.5 py-1.5 text-[12.5px] font-medium text-white shadow-xs transition-colors hover:bg-orbit-steer-hover"
            >
              <Send className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Steer agent</span>
            </button>
          ) : (
            <button
              type="submit"
              aria-label={canvasMode ? (inConversation ? 'Update Canvas' : 'Create in Canvas') : 'Send'}
              title={canvasMode ? (inConversation ? 'Update Canvas' : 'Create in Canvas') : 'Send message'}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-orbit-cta text-orbit-cta-text shadow-xs transition-all hover:bg-orbit-cta-hover active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-surface"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </form>
  );

  if (isLoading && !inConversation) {
    return <TasksViewSkeleton />;
  }

  // Synthesize or use active artifact for Canvas workspace
  const latestAssistantMessage = [...messages].reverse().find((m) => m.role === 'assistant');
  const liveArtifact: ArtifactItem = activeArtifact ?? {
    id: activeTask.id || 'live-canvas',
    title:
      activeTask.title && activeTask.title !== 'Orbit agent ready'
        ? activeTask.title
        : 'Canvas Workspace',
    kind: 'document',
    content:
      latestAssistantMessage?.content ||
      (isRunning
        ? 'Generating in Canvas...'
        : '# Canvas Workspace\n\nCanvas is ready. Type your task prompt or instruction in the box below to generate documents, code, slides, or tables directly into Canvas.'),
    version: 1,
    updatedAt: latestAssistantMessage?.timestamp || (isRunning ? 'Generating...' : 'Ready'),
  };

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col ${
        inConversation ? 'overflow-hidden' : 'overflow-y-auto'
      }`}
    >
      {!inConversation ? (
        /* Clean Centered Empty Chat or Manus Design View Starter Canvas */
        <div className="flex min-h-0 flex-1 flex-col justify-between px-4 pb-5 pt-6 sm:px-8 sm:pb-7">
          {canvasMode ? (
            <div className="mx-auto flex w-full max-w-[840px] flex-1 flex-col justify-center py-4">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="font-display text-[22px] font-semibold tracking-tight text-orbit-ink sm:text-[26px]">
                    Create a design
                  </h1>
                  <p className="mt-1 text-[13px] text-orbit-muted">
                    Choose a curated starter artwork or apply a style preset, then customize with natural edits.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5" aria-label="Style presets">
                  {IMAGE_STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const existing = promptValue.trim();
                        const base = existing.startsWith(preset.promptPrefix)
                          ? existing
                          : `${preset.promptPrefix}${existing}`;
                        onPromptChange(base);
                        textareaRef.current?.focus();
                      }}
                      className="cursor-pointer rounded-xl border border-orbit-border bg-orbit-surface px-3 py-1.5 text-[12px] font-medium text-orbit-ink-secondary transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:text-orbit-ink"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                aria-label="Design View starter templates"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                {DESIGN_VIEW_STARTERS.map((starter) => (
                  <button
                    key={starter.id}
                    type="button"
                    onClick={() => {
                      if (onStartDesignStarter) {
                        onStartDesignStarter(
                          starter.prompt,
                          starter.aspectRatio,
                          starter.title
                        );
                      } else {
                        onRunTask(starter.prompt);
                      }
                    }}
                    className="group flex min-h-[118px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 text-left transition-all hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:shadow-sm"
                  >
                    <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
                      <div>
                        <div className="text-[13.5px] font-semibold text-orbit-ink transition-colors group-hover:text-orbit-teal">
                          {starter.title}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-orbit-muted">
                          {starter.subtitle}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center gap-2 text-[11px] font-medium text-orbit-muted-2 tabular-nums">
                        <span>{starter.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{starter.aspectRatio}</span>
                      </div>
                    </div>
                    <div
                      className={`relative h-[86px] w-[72px] shrink-0 overflow-hidden rounded-xl border border-orbit-border/70 bg-gradient-to-br ${starter.accentGradient} p-1 shadow-2xs transition-transform duration-200 group-hover:scale-[1.03]`}
                    >
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(starter.thumbnailSvg)}`}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="h-full w-full rounded-lg object-cover shadow-xs"
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col items-center justify-center px-2 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-orbit-border bg-orbit-surface shadow-xs">
                <OrbitLogo size={26} variant={logoVariant} />
              </div>
              <h1 className="font-display text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[30px]">
                What can I help with?
              </h1>
              <p className="mt-1.5 max-w-xl text-[13.5px] text-orbit-muted">
                Chat casually, orchestrate researched deliverables, or design visuals in Canvas.
              </p>

              {/* Manus-style Home Quick Capability Actions */}
              <div
                role="group"
                aria-label="Quick capabilities"
                className="mt-6 flex flex-wrap items-center justify-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    setHomeLauncherTab('default');
                    if (!canvasMode && onToggleCanvasMode) {
                      onToggleCanvasMode();
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orbit-border bg-orbit-surface px-3 py-2 text-[12.5px] font-medium text-orbit-ink-secondary shadow-2xs transition-colors hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:text-orbit-ink"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-orbit-purple" />
                  <span>Create design</span>
                </button>
                <button
                  type="button"
                  aria-pressed={homeLauncherTab === 'slides'}
                  onClick={() => {
                    const next = homeLauncherTab === 'slides' ? 'default' : 'slides';
                    setHomeLauncherTab(next);
                    onAgentModeChange('agent');
                    if (next === 'slides' && !promptValue.trim()) {
                      onPromptChange(`Create a concise ${slideDeckCount} executive deck for `);
                    }
                    textareaRef.current?.focus();
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium shadow-2xs transition-colors ${
                    homeLauncherTab === 'slides'
                      ? 'border-amber-500/40 bg-amber-500/10 text-orbit-ink'
                      : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:text-orbit-ink'
                  }`}
                >
                  <Presentation className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Create slides</span>
                </button>
                <button
                  type="button"
                  aria-pressed={homeLauncherTab === 'wide-research'}
                  onClick={() => {
                    const next = homeLauncherTab === 'wide-research' ? 'default' : 'wide-research';
                    setHomeLauncherTab(next);
                    onAgentModeChange(next === 'wide-research' ? 'swarm' : 'research');
                    if (next === 'wide-research' && !promptValue.trim()) {
                      onPromptChange('Run Wide Research across multiple sources comparing ');
                    }
                    textareaRef.current?.focus();
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium shadow-2xs transition-colors ${
                    homeLauncherTab === 'wide-research'
                      ? 'border-orbit-teal/40 bg-orbit-teal-soft text-orbit-teal'
                      : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:text-orbit-ink'
                  }`}
                >
                  <Search className="h-3.5 w-3.5 text-orbit-teal" />
                  <span>Wide research</span>
                </button>
                <button
                  type="button"
                  aria-pressed={homeLauncherTab === 'spreadsheet'}
                  onClick={() => {
                    const next = homeLauncherTab === 'spreadsheet' ? 'default' : 'spreadsheet';
                    setHomeLauncherTab(next);
                    onAgentModeChange('agent');
                    if (next === 'spreadsheet' && !promptValue.trim()) {
                      onPromptChange('Build a structured comparison spreadsheet with numeric totals for ');
                    }
                    textareaRef.current?.focus();
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-medium shadow-2xs transition-colors ${
                    homeLauncherTab === 'spreadsheet'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:text-orbit-ink'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Spreadsheet</span>
                </button>
              </div>

              {/* Guided Studio Presets OR Default Starter Workflows */}
              {homeLauncherTab === 'slides' ? (
                <div
                  aria-label="Slide deck presets"
                  className="mt-5 w-full rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 text-left shadow-2xs"
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-orbit-ink">
                      AI Slides Templates
                    </span>
                    <div className="flex items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface-soft p-0.5">
                      {(['5–7 slides', '8–12 slides'] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setSlideDeckCount(cnt)}
                          className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                            slideDeckCount === cnt
                              ? 'bg-orbit-surface font-semibold text-orbit-ink shadow-2xs'
                              : 'text-orbit-muted hover:text-orbit-ink'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {SLIDE_TEMPLATE_PRESETS.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          onAgentModeChange('agent');
                          onPromptChange(
                            `[Slide Theme: ${tpl.themeId} · ${slideDeckCount}] ${tpl.prompt}`
                          );
                          textareaRef.current?.focus();
                        }}
                        className="group flex cursor-pointer flex-col justify-between rounded-xl border border-orbit-border bg-orbit-surface-soft p-3 text-left transition-colors hover:border-orbit-teal/50 hover:bg-orbit-surface"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-orbit-ink group-hover:text-orbit-teal">
                            {tpl.label}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2 group-hover:text-orbit-teal" />
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] text-orbit-muted">
                          {tpl.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : homeLauncherTab === 'wide-research' ? (
                <div
                  aria-label="Wide research swarm presets"
                  className="mt-5 w-full rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 text-left shadow-2xs"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-orbit-ink">
                      Wide Research · Parallel Swarm Workers Active
                    </span>
                    <span className="rounded-md bg-orbit-teal-soft px-2 py-0.5 text-[10.5px] font-semibold text-orbit-teal">
                      Swarm Mode
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      {
                        title: 'Multi-Competitor Benchmark',
                        prompt:
                          'Run Wide Research across 4 specialist sub-agents to benchmark top 5 AI workspace platforms on annual pricing, security gates, MCP integrations, and retention controls, then synthesize a matrix.',
                      },
                      {
                        title: 'Vendor RFP Scorecard',
                        prompt:
                          'Orchestrate parallel Wide Research comparing leading enterprise vector databases across P99 latency, pricing per million vectors, SOC-2 readiness, and hybrid search accuracy.',
                      },
                      {
                        title: 'Regulatory & Market Scan',
                        prompt:
                          'Dispatch parallel research streams covering Q2 EU AI Act enterprise governance milestones, competitor compliance claims, and recommended rollout checklists.',
                      },
                    ].map((preset) => (
                      <button
                        key={preset.title}
                        type="button"
                        onClick={() => {
                          onAgentModeChange('swarm');
                          onPromptChange(preset.prompt);
                          textareaRef.current?.focus();
                        }}
                        className="group flex cursor-pointer flex-col justify-between rounded-xl border border-orbit-border bg-orbit-surface-soft p-3 text-left transition-colors hover:border-orbit-teal/50 hover:bg-orbit-surface"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-orbit-ink group-hover:text-orbit-teal">
                            {preset.title}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2 group-hover:text-orbit-teal" />
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] text-orbit-muted">
                          {preset.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : homeLauncherTab === 'spreadsheet' ? (
                <div
                  aria-label="Spreadsheet workbench presets"
                  className="mt-5 w-full rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 text-left shadow-2xs"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-orbit-ink">
                      Spreadsheet Workbench Starters
                    </span>
                    <span className="text-[11px] text-orbit-muted">
                      Editable grid · Σ Sum/Avg · CSV & XLSX
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      {
                        title: 'SaaS TCO Comparison',
                        prompt:
                          'Create an interactive comparison spreadsheet of 5 enterprise collaboration suites with columns for Annual Seat Price ($), Implementation Fee ($), Projected 100-Seat Annual Cost ($), Connectors Count, and Approval Controls.',
                      },
                      {
                        title: 'Q3 Cohort Revenue Model',
                        prompt:
                          'Generate a structured quarterly SaaS revenue projection table across Q1–Q4 with New ARR ($), Expansion ($), Churn ($), Net ARR ($), and Active Workspaces.',
                      },
                      {
                        title: 'Channel ROI Scorecard',
                        prompt:
                          'Build an editable marketing channel ROI spreadsheet across Organic Search, Partner Webinars, Product Tutorials, and Paid Search showing Budget ($), Qualified Signups, CAC ($), and Pipeline Value ($).',
                      },
                    ].map((preset) => (
                      <button
                        key={preset.title}
                        type="button"
                        onClick={() => {
                          onAgentModeChange('agent');
                          onPromptChange(preset.prompt);
                          textareaRef.current?.focus();
                        }}
                        className="group flex cursor-pointer flex-col justify-between rounded-xl border border-orbit-border bg-orbit-surface-soft p-3 text-left transition-colors hover:border-orbit-teal/50 hover:bg-orbit-surface"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-orbit-ink group-hover:text-orbit-teal">
                            {preset.title}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2 group-hover:text-orbit-teal" />
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] text-orbit-muted">
                          {preset.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  aria-label="Suggested starter workflows"
                  className="mt-5 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-3"
                >
                  {SUGGESTED_TASKS.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => {
                        onPromptChange(task.prompt);
                        textareaRef.current?.focus();
                      }}
                      className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-orbit-border bg-orbit-surface p-3.5 transition-all hover:border-orbit-border-strong hover:bg-orbit-surface-soft hover:shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-orbit-ink group-hover:text-orbit-teal">
                          {task.title}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-orbit-teal" />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-orbit-muted">
                        {task.description}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mx-auto w-full max-w-[760px] shrink-0 pt-3">
            {renderComposer(true)}
          </div>
        </div>
      ) : (() => {
        const effectiveLayout: WorkspaceLayoutMode =
          workspaceLayout ?? (canvasMode ? 'split' : 'chat');
        const setLayout = (next: WorkspaceLayoutMode) => {
          if (onChangeWorkspaceLayout) {
            onChangeWorkspaceLayout(next);
          } else if (onToggleCanvasMode) {
            const wantsCanvas = next !== 'chat';
            if (wantsCanvas !== canvasMode) {
              onToggleCanvasMode();
            }
          }
        };
        const isSplit = effectiveLayout === 'split';
        const isFullCanvas = effectiveLayout === 'canvas';
        const isChatOnly = effectiveLayout === 'chat';

        const taskProgress = buildTaskProgressSummary({
          messages,
          activeTask,
          activeArtifact,
          isRunning,
          isPaused,
        });

        const formattedElapsed = `${Math.floor(elapsedSeconds / 60)}:${String(
          elapsedSeconds % 60
        ).padStart(2, '0')}`;

        const renderDockedTaskProgress = () => {
          if (!taskProgress.visible) return null;
          return (
            <div
              aria-label="Task progress"
              className="mb-2.5 overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface shadow-2xs"
            >
              <button
                type="button"
                aria-expanded={taskProgressExpanded}
                aria-label={`Task progress: Step ${taskProgress.currentStepNumber} of ${taskProgress.totalSteps}`}
                onClick={() => setTaskProgressExpanded((prev) => !prev)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-orbit-surface-soft"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-7 shrink-0 flex-col justify-center gap-0.5 rounded-md border border-orbit-border bg-orbit-surface-soft px-1"
                  >
                    <span className="h-[2px] w-3.5 rounded-full bg-orbit-teal/70" />
                    <span className="h-[2px] w-4 rounded-full bg-orbit-subtle-ink/70" />
                    <span className="h-[2px] w-2.5 rounded-full bg-orbit-subtle-ink/50" />
                  </span>

                  {taskProgress.isRunning && !taskProgress.isPaused ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-orbit-teal" />
                  ) : taskProgress.isPaused ? (
                    <Pause className="h-3.5 w-3.5 shrink-0 text-orbit-muted-2" />
                  ) : taskProgress.isFailed ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-orbit-danger" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5] text-emerald-600 dark:text-emerald-400" />
                  )}

                  <span className="truncate text-[13px] font-medium text-orbit-ink">
                    {taskProgress.currentLabel}
                  </span>

                  {taskProgress.isRunning && (
                    <span className="shrink-0 font-mono text-[11.5px] text-orbit-muted tabular-nums">
                      {formattedElapsed}
                    </span>
                  )}
                </div>

                <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-orbit-muted tabular-nums">
                  <span>
                    Step {taskProgress.currentStepNumber}/{taskProgress.totalSteps}
                  </span>
                  {taskProgressExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>

              {taskProgressExpanded && (
                <div className="border-t border-orbit-border-soft px-3.5 py-2.5">
                  <div className="mb-2 text-[11.5px] font-medium text-orbit-muted">
                    Task progress
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {taskProgress.phases.map((phase) => (
                      <div
                        key={phase.id}
                        className="flex items-center justify-between gap-2 text-[12.5px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {phase.status === 'completed' ? (
                            <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5] text-emerald-600 dark:text-emerald-400" />
                          ) : phase.status === 'active' ? (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-orbit-teal" />
                          ) : phase.status === 'failed' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-orbit-danger" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0 text-orbit-subtle-ink" />
                          )}
                          <span
                            className={`truncate ${
                              phase.status === 'pending'
                                ? 'text-orbit-muted'
                                : 'font-medium text-orbit-ink'
                            }`}
                          >
                            {phase.label}
                          </span>
                        </div>
                        {phase.status === 'active' && taskProgress.isRunning && (
                          <span className="shrink-0 font-mono text-[11px] text-orbit-muted tabular-nums">
                            {formattedElapsed}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        };

        const chatColumnContent = (compactComposer = true) => (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
              <div className={isSplit ? 'mx-auto max-w-[680px]' : 'mx-auto max-w-[760px]'}>
                <ChatThread
                  messages={messages}
                  artifactsById={artifactsById}
                  activeArtifact={activeArtifact}
                  taskTitle={activeTask.title}
                  isPaused={isPaused}
                  onOpenArtifact={(artifactId) => {
                    setCanvasSubView('deliverable');
                    onOpenArtifact(artifactId);
                  }}
                  onOpenMessageInCanvas={onOpenMessageInCanvas}
                  onApproveAction={onApproveAction}
                  onReviewAction={onReviewAction}
                  onSkipAction={onSkipAction}
                  onEditMessage={onEditMessage}
                  onRegenerateMessage={onRegenerateMessage}
                  onClickCitation={onOpenSourceFile}
                  onOpenIntegrations={onOpenIntegrations}
                  onOpenLibrary={onOpenLibrary}
                  onOpenTaskFiles={() => {
                    setCanvasSubView('computer');
                    if (isChatOnly) {
                      setLayout('split');
                    }
                  }}
                  onConnectIntegration={onConnectIntegration}
                  onNotify={(t) => onNotify(t)}
                  logoVariant={logoVariant}
                />
                <div ref={threadEndRef} />
              </div>
            </div>

            <div className="border-t border-orbit-border-soft bg-orbit-canvas px-3 py-2 sm:px-6 sm:py-3">
              <div className={isSplit ? 'mx-auto max-w-[680px]' : 'mx-auto max-w-[760px]'}>
                {renderDockedTaskProgress()}
                {renderComposer(compactComposer)}
              </div>
            </div>
          </div>
        );

        const canvasPaneNode = (
          <Suspense fallback={<ViewSuspenseFallback label="Loading Canvas editor..." />}>
            <ArtifactCanvasPane
              artifact={liveArtifact}
              allArtifacts={Object.values(artifactsById)}
              artifactsById={artifactsById}
              messages={messages}
              activeTask={activeTask}
              libraryFiles={libraryFiles}
              activeSubView={canvasSubView}
              onChangeSubView={setCanvasSubView}
              onSelectArtifact={(id) => {
                setCanvasSubView('deliverable');
                onOpenArtifact(id);
              }}
              onOpenSourceFile={onOpenSourceFile}
              integrations={integrations}
              isRevising={isRevisingArtifact}
              showInlineRevision={false}
              onUpdateArtifact={onUpdateArtifact}
              onReviseArtifact={onReviseArtifact}
              onReviseImageArtifact={onReviseImageArtifact}
              onSaveToLibrary={onSaveArtifactToLibrary}
              onShareArtifact={onShareArtifact}
              onOpenIntegrations={onOpenIntegrations}
              onClose={() => setLayout('chat')}
              onNotify={onNotify}
              supabaseToken={supabaseToken}
            />
          </Suspense>
        );

        return (
          /* Active Multi-Turn Workspace (Chat | Split | Canvas) */
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="border-b border-orbit-border-soft bg-orbit-canvas px-4 py-2.5 sm:px-6 sm:py-3">
              <div
                className={`mx-auto flex flex-wrap items-center justify-between gap-2 ${
                  isChatOnly ? 'max-w-[840px]' : 'max-w-full'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <h1 className="truncate text-[14.5px] font-semibold text-orbit-ink sm:text-[15px]">
                    {activeTask.title}
                  </h1>
                  {isRunning && (
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-orbit-teal">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isPaused ? 'bg-orbit-muted-2' : 'animate-pulse bg-orbit-teal'
                        }`}
                      />
                      <span>{isPaused ? 'Paused' : 'Running'}</span>
                    </span>
                  )}
                </div>

                <div className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto sm:shrink-0 sm:flex-nowrap sm:gap-2">
                  {(onChangeWorkspaceLayout || onToggleCanvasMode) && (
                    <div
                      role="group"
                      aria-label="Workspace layout"
                      className="flex items-center rounded-lg border border-orbit-border bg-orbit-surface p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setLayout('chat')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                          isChatOnly
                            ? 'bg-orbit-subtle font-semibold text-orbit-ink shadow-2xs'
                            : 'text-orbit-muted hover:text-orbit-ink'
                        }`}
                      >
                        Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setLayout('split')}
                        className={`hidden cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors lg:inline-flex ${
                          isSplit
                            ? 'bg-orbit-lavender font-semibold text-orbit-purple shadow-2xs'
                            : 'text-orbit-muted hover:text-orbit-ink'
                        }`}
                      >
                        <Columns2 className="h-3 w-3" />
                        <span>Split</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLayout('canvas')}
                        className={`flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                          isFullCanvas || isSplit
                            ? isFullCanvas
                              ? 'bg-orbit-lavender font-semibold text-orbit-purple shadow-2xs'
                              : 'bg-orbit-lavender font-semibold text-orbit-purple shadow-2xs lg:bg-transparent lg:font-medium lg:text-orbit-muted lg:shadow-none lg:hover:text-orbit-ink'
                            : 'text-orbit-muted hover:text-orbit-ink'
                        }`}
                      >
                        <Layers className="h-3 w-3" />
                        <span>Canvas</span>
                      </button>
                    </div>
                  )}

                  {(Object.keys(artifactsById).length > 0 ||
                    messages.some((m) => (m.toolCalls?.length ?? 0) > 0)) && (
                    <button
                      type="button"
                      aria-label="Open Task Files and Computer Trace"
                      aria-pressed={!isChatOnly && canvasSubView === 'computer'}
                      onClick={() => {
                        if (!isChatOnly && canvasSubView === 'computer') {
                          setCanvasSubView('deliverable');
                        } else {
                          setCanvasSubView('computer');
                          if (isChatOnly) {
                            setLayout('split');
                          }
                        }
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                        !isChatOnly && canvasSubView === 'computer'
                          ? 'border-orbit-teal/40 bg-orbit-teal-soft text-orbit-teal'
                          : 'border-orbit-border bg-orbit-surface text-orbit-ink-secondary hover:bg-orbit-subtle'
                      }`}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Files</span>
                    </button>
                  )}

                  {isRunning && (
                    <>
                      <button
                        type="button"
                        onClick={onTogglePause}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[12px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
                      >
                        {isPaused ? (
                          <>
                            <Play className="h-3 w-3 text-orbit-teal" />
                            <span>Resume</span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-3 w-3" />
                            <span>Pause</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onStopRun}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[12px] font-medium text-orbit-danger hover:bg-orbit-danger-soft"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop</span>
                      </button>
                    </>
                  )}

                  {onShareCurrentTask && isChatOnly && (
                    <button
                      type="button"
                      onClick={onShareCurrentTask}
                      aria-label="Share current task"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[12px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
                    >
                      <Share2 className="h-3 w-3 text-orbit-teal" />
                      <span>Share</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onNewChat}
                    className="cursor-pointer rounded-lg border border-orbit-border bg-orbit-surface px-2.5 py-1 text-[12px] font-medium text-orbit-ink-secondary hover:bg-orbit-subtle"
                  >
                    New task
                  </button>
                </div>
              </div>
            </div>

            {/* Workspace Body */}
            {isSplit ? (
              <div className="flex min-h-0 flex-1 overflow-hidden">
                {/* Desktop Split Left: Chat & Approval Gates; Hidden on <lg where Canvas expands full */}
                <div className="hidden min-h-0 flex-col border-r border-orbit-border-soft bg-orbit-canvas lg:flex lg:w-[46%] lg:min-w-[360px] xl:w-[44%]">
                  {chatColumnContent(true)}
                </div>

                {/* Split Right (Desktop) / Full Canvas (Mobile/Tablet) */}
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-orbit-surface">
                  <div className="min-h-0 flex-1 overflow-hidden">{canvasPaneNode}</div>
                  <div className="border-t border-orbit-border-soft bg-orbit-canvas px-3 py-2 sm:px-6 sm:py-3 lg:hidden">
                    <div className="mx-auto max-w-[840px]">{renderComposer(true)}</div>
                  </div>
                </div>
              </div>
            ) : isFullCanvas ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-orbit-surface">
                <div className="min-h-0 flex-1 overflow-hidden">{canvasPaneNode}</div>
                <div className="border-t border-orbit-border-soft bg-orbit-canvas px-3 py-2 sm:px-8 sm:py-3">
                  <div className="mx-auto max-w-[840px]">{renderComposer(true)}</div>
                </div>
              </div>
            ) : (
              chatColumnContent(true)
            )}
          </div>
        );
      })()}
    </div>
  );
}
