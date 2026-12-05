import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  AtSign,
  Calendar,
  ChevronDown,
  FileText,
  Folder,
  Layers,
  Mic,
  Paperclip,
  Pause,
  Play,
  Puzzle,
  Send,
  Share2,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { SUGGESTED_TASKS } from '../../data/orbitSeed';
import {
  ActiveWorkspaceTask,
  AgentMode,
  ArtifactItem,
  ChatMessage,
  IntegrationItem,
  LibraryFile,
  ProfileSettings,
  RecentTask,
  ToastVariant,
} from '../../types/orbit';
import { buildContextMentions } from '../../utils/agentEngine';
import {
  MAX_TASK_PROMPT_CHARS,
  WARN_TASK_PROMPT_CHARS,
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
  onRegenerateMessage: (messageId: string) => void;
  activeTask: ActiveWorkspaceTask;
  artifactsById: Record<string, ArtifactItem>;
  activeArtifact: ArtifactItem | null;
  canvasMode?: boolean;
  onToggleCanvasMode?: () => void;
  onOpenArtifact: (artifactId: string) => void;
  onUpdateArtifact: (updated: ArtifactItem) => void;
  onReviseArtifact: (instruction: string) => void;
  isRevisingArtifact?: boolean;
  onSaveArtifactToLibrary: (artifact: ArtifactItem) => void;
  onShareArtifact?: (artifact: ArtifactItem, target?: string) => void;
  onShareCurrentTask?: () => void;
  onOpenIntegrations?: () => void;
  onConnectIntegration?: (integrationId: string) => void;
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
}

const MODE_LABELS: Record<AgentMode, string> = {
  agent: 'Autonomous Agent',
  research: 'Deep Research',
  swarm: 'Specialist Swarm',
  fast: 'Fast',
};

export function TasksView({
  activeTabId,
  activeRecentTaskId,
  promptValue,
  onPromptChange,
  agentMode,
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
  onRegenerateMessage,
  activeTask,
  artifactsById,
  activeArtifact,
  canvasMode = false,
  onToggleCanvasMode,
  onOpenArtifact,
  onUpdateArtifact,
  onReviseArtifact,
  isRevisingArtifact = false,
  onSaveArtifactToLibrary,
  onShareArtifact,
  onShareCurrentTask,
  onOpenIntegrations,
  onConnectIntegration,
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
  const [modeMenuOpen, setModeMenuOpen] = useState(false);

  const modeMenuRef = useRef<HTMLDivElement>(null);
  const contextPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setValidationError(null);
    setMentionQuery(null);
    setActiveMentionIndex(0);
  }, [activeTabId, activeTask.id, messages.length === 0]);

  useEffect(() => {
    setActiveMentionIndex(0);
  }, [mentionQuery]);

  useEffect(() => {
    if (!modeMenuOpen && mentionQuery === null) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (modeMenuOpen && modeMenuRef.current && !modeMenuRef.current.contains(target)) {
        setModeMenuOpen(false);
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
        setModeMenuOpen(false);
        setMentionQuery(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [modeMenuOpen, mentionQuery]);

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
    const maxHeight = inConversation ? 132 : 220;
    const minHeight = inConversation ? 40 : 72;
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
      setModeMenuOpen(false);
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
          className={`absolute right-2 left-2 z-30 overflow-hidden rounded-2xl border border-orbit-border bg-orbit-surface p-1.5 shadow-2xl sm:right-auto sm:left-4 sm:w-[380px] ${
            compact ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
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

      <div
        className={
          compact
            ? 'px-3 pt-2 pb-1.5 sm:px-4 sm:pt-3 sm:pb-2'
            : 'px-4 pt-3.5 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3'
        }
      >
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
            if (
              e.key === 'Enter' &&
              (e.metaKey || e.ctrlKey || (compact && !e.shiftKey))
            ) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          rows={compact ? 1 : 3}
          placeholder={
            isRunning
              ? 'Steer Orbit mid-run...'
              : canvasMode
              ? compact
                ? 'Ask Orbit to update Canvas...'
                : 'Describe what you want Orbit to create directly in Canvas...'
              : compact
              ? 'Reply or type @ for context...'
              : 'Chat with Orbit, ask a question, or type @ for files & tools...'
          }
          className={`w-full resize-none border-0 bg-transparent text-[14.5px] leading-relaxed text-orbit-ink placeholder:text-orbit-faint focus:outline-none sm:text-[15px] ${
            compact ? 'min-h-[40px] sm:min-h-[44px]' : ''
          }`}
        />

        {attachedFiles.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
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

      <div
        className={`flex flex-col gap-2 border-t border-orbit-border-subtle sm:flex-row sm:items-center sm:justify-between ${
          compact ? 'px-3 py-2 sm:px-4 sm:py-2.5' : 'px-3.5 py-2.5 sm:px-4 sm:py-2.5'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-medium text-orbit-ink-body transition-colors hover:bg-orbit-subtle"
          >
            <Paperclip className="h-3.5 w-3.5 text-orbit-ink-secondary" />
            <span className="sm:hidden">Attach</span>
            <span className="hidden sm:inline">Attach files</span>
          </button>

          <button
            type="button"
            data-context-button="true"
            onClick={() => {
              setModeMenuOpen(false);
              setMentionQuery((prev) => (prev === null ? '' : null));
              textareaRef.current?.focus();
            }}
            aria-label="Mention workspace context"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors ${
              mentionQuery !== null
                ? 'bg-orbit-lavender text-orbit-lavender-text'
                : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
            }`}
          >
            <AtSign className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Context</span>
          </button>

          {/* Agent Mode Selector */}
          <div ref={modeMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMentionQuery(null);
                setModeMenuOpen((prev) => !prev);
              }}
              aria-expanded={modeMenuOpen}
              aria-label="Select Orbit agent mode"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium text-orbit-muted transition-colors hover:bg-orbit-subtle hover:text-orbit-ink sm:px-2.5 sm:text-[12.5px]"
            >
              <Sparkles className="h-3.5 w-3.5 text-orbit-teal" />
              <span>{MODE_LABELS[agentMode]}</span>
              <ChevronDown className="h-3 w-3 text-orbit-muted-2" />
            </button>
            {modeMenuOpen && (
              <div className="absolute bottom-full left-0 z-30 mb-1.5 w-60 max-w-[calc(100vw-3rem)] rounded-xl border border-orbit-border bg-orbit-surface p-1 shadow-xl">
                {(['agent', 'research', 'swarm', 'fast'] as AgentMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      onAgentModeChange(mode);
                      setModeMenuOpen(false);
                    }}
                    className={`flex w-full cursor-pointer flex-col rounded-lg px-3 py-2 text-left ${
                      agentMode === mode
                        ? 'bg-orbit-lavender text-orbit-lavender-ink'
                        : 'text-orbit-ink-secondary hover:bg-orbit-subtle'
                    }`}
                  >
                    <span className="text-[12.5px] font-semibold">
                      {MODE_LABELS[mode]}
                    </span>
                    <span className="text-[11px] text-orbit-muted-2">
                      {mode === 'agent'
                        ? 'Multi-step tools, Canvas & approvals'
                        : mode === 'research'
                        ? 'Deep source synthesis & citations'
                        : mode === 'swarm'
                        ? 'Concurrent specialist sub-agent team'
                        : 'Instant concise responses'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Canvas Toggle Button in initial composer before conversation header appears */}
          {!inConversation && (
            <button
              type="button"
              onClick={() => onToggleCanvasMode?.()}
              aria-pressed={canvasMode}
              title={
                canvasMode
                  ? 'Canvas mode enabled — output will generate directly in Canvas'
                  : 'Enable Canvas mode to work directly in Canvas'
              }
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium transition-all sm:px-2.5 sm:text-[12.5px] ${
                canvasMode
                  ? 'border border-orbit-purple/30 bg-orbit-lavender text-orbit-purple shadow-2xs ring-1 ring-orbit-purple/20'
                  : 'text-orbit-muted hover:bg-orbit-subtle hover:text-orbit-ink'
              }`}
            >
              <Layers className={`h-3.5 w-3.5 ${canvasMode ? 'text-orbit-purple' : 'text-orbit-muted'}`} />
              <span>Canvas</span>
              {canvasMode && (
                <span className="h-1.5 w-1.5 rounded-full bg-orbit-purple" />
              )}
            </button>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleMicToggle}
            aria-label={isListening ? 'Stop voice listening' : 'Dictate task'}
            aria-pressed={isListening}
            title={isListening ? 'Stop listening' : 'Speak a voice command'}
            className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
              isListening
                ? 'border-orbit-teal bg-orbit-teal-soft text-orbit-teal ring-2 ring-orbit-teal/20'
                : 'border-orbit-border bg-orbit-surface text-orbit-teal hover:bg-orbit-teal-surface'
            }`}
          >
            <Mic className={`h-4 w-4 ${isListening ? 'animate-pulse' : ''}`} />
          </button>

          {isRunning ? (
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-orbit-steer px-4 py-2 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-orbit-steer-hover"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Steer agent</span>
            </button>
          ) : (
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center justify-center rounded-full bg-orbit-cta px-5 py-2 text-[13.5px] font-medium text-orbit-cta-text shadow-xs transition-all hover:bg-orbit-cta-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-ink focus-visible:ring-offset-2 focus-visible:ring-offset-orbit-surface"
            >
              {canvasMode
                ? inConversation
                  ? 'Update Canvas'
                  : 'Create in Canvas'
                : 'Send'}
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
        /* Initial Pristine Landing State */
        <div className="px-4 py-6 sm:px-10 sm:py-10 lg:flex-1 lg:overflow-y-auto">
          <div className="mx-auto max-w-[780px]">
            <h1 className="text-[24px] font-semibold tracking-tight text-orbit-ink sm:text-[31px]">
              What would you like to get done?
            </h1>

            <div className="mt-5 sm:mt-6">{renderComposer(false)}</div>

            {/* Suggested Tasks */}
            <section aria-labelledby="suggested-tasks-heading" className="mt-7 sm:mt-8">
              <h2
                id="suggested-tasks-heading"
                className="text-[15px] font-semibold text-orbit-ink"
              >
                Suggested tasks
              </h2>

              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-3">
                {SUGGESTED_TASKS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setValidationError(null);
                      onPromptChange(item.prompt);
                      textareaRef.current?.focus();
                    }}
                    className="group flex cursor-pointer flex-col rounded-2xl border border-orbit-border bg-orbit-surface p-4 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-orbit-border-strong hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                  >
                    <div className="flex items-center gap-2.5">
                      {item.iconType === 'doc-teal' && (
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-teal-soft text-orbit-teal">
                          <FileText className="h-4 w-4" />
                        </span>
                      )}
                      {item.iconType === 'calendar-slate' && (
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-slate-soft text-orbit-ink-secondary">
                          <Calendar className="h-4 w-4" />
                        </span>
                      )}
                      {item.iconType === 'doc-lavender' && (
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orbit-lavender text-orbit-purple">
                          <FileText className="h-4 w-4" />
                        </span>
                      )}
                      <span className="text-[14.5px] font-semibold text-orbit-ink">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-2.5 text-[12.5px] leading-relaxed text-orbit-muted">
                      {item.description}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* Pro Workspace Templates */}
            <section aria-labelledby="pro-templates-heading" className="mt-8 sm:mt-10">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
                <h2
                  id="pro-templates-heading"
                  className="text-[15px] font-semibold text-orbit-ink"
                >
                  Pro workspace templates
                </h2>
                <span className="text-[11px] font-medium text-orbit-muted-2">
                  One-click autonomous workflows
                </span>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-3">
                {[
                  {
                    id: 'tpl-1',
                    title: 'Deep Market Research & SWOT',
                    description: 'Autonomous web search, benchmarking, and comparative table.',
                    prompt: 'Conduct deep web market research on AI agent workflows, analyze competitor pricing, and create a structured comparison matrix in table format.',
                    mode: 'research' as AgentMode,
                    sources: ['Market research.xlsx'],
                    requiredIntegrationId: undefined as string | undefined,
                    requiredIntegrationName: undefined as string | undefined,
                  },
                  {
                    id: 'tpl-2',
                    title: 'Quarterly Launch Brief to Google Docs',
                    description: 'Synthesize roadmap milestones and save a formatted brief directly to Google Docs.',
                    prompt: 'Draft a structured Q3 launch brief summarizing key milestones, owners, and risks from Product roadmap.docx, and save it in my connected Google Docs account.',
                    mode: 'agent' as AgentMode,
                    sources: ['Product roadmap.docx'],
                    requiredIntegrationId: 'int-google-docs',
                    requiredIntegrationName: 'Google Docs',
                  },
                  {
                    id: 'tpl-3',
                    title: 'TypeScript Architecture Audit',
                    description: 'Analyze code modules, verify type safety, and generate refactoring scripts.',
                    prompt: 'Review the workspace code architecture, verify TypeScript type safety, and generate a robust TypeScript utility module in code artifact format.',
                    mode: 'swarm' as AgentMode,
                    sources: [],
                    requiredIntegrationId: undefined as string | undefined,
                    requiredIntegrationName: undefined as string | undefined,
                  },
                ].map((tpl) => {
                  const availableSources = tpl.sources.filter((name) =>
                    libraryFiles.some((f) => f.name.toLowerCase() === name.toLowerCase())
                  );
                  const requiredIntegration = tpl.requiredIntegrationId
                    ? integrations.find((i) => i.id === tpl.requiredIntegrationId)
                    : undefined;
                  const integrationReady = !requiredIntegration || requiredIntegration.connected;

                  return (
                    <div
                      key={tpl.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setValidationError(null);
                        onAgentModeChange(tpl.mode);
                        if (availableSources.length > 0) {
                          onAttachFiles(availableSources);
                        }
                        onRunTask(tpl.prompt, {
                          mode: tpl.mode,
                          sources: availableSources,
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setValidationError(null);
                          onAgentModeChange(tpl.mode);
                          if (availableSources.length > 0) {
                            onAttachFiles(availableSources);
                          }
                          onRunTask(tpl.prompt, {
                            mode: tpl.mode,
                            sources: availableSources,
                          });
                        }
                      }}
                      className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-orbit-border bg-gradient-to-br from-orbit-surface to-orbit-surface-soft p-4 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-orbit-teal hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orbit-teal"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-orbit-ink">
                            {tpl.title}
                          </span>
                          <span className="shrink-0 rounded-full bg-orbit-teal-soft px-2 py-0.5 text-[10.5px] font-semibold text-orbit-teal">
                            Pro
                          </span>
                        </div>
                        <p className="mt-2.5 text-[12px] leading-relaxed text-orbit-muted">
                          {tpl.description}
                        </p>
                      </div>

                      {tpl.requiredIntegrationName && (
                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-orbit-border-subtle pt-2.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                              integrationReady
                                ? 'bg-orbit-teal-soft text-orbit-teal'
                                : 'bg-orbit-pill text-orbit-muted-2'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                integrationReady ? 'bg-orbit-teal' : 'bg-amber-500'
                              }`}
                            />
                            <span>
                              {integrationReady
                                ? `${tpl.requiredIntegrationName} connected`
                                : `${tpl.requiredIntegrationName} not connected`}
                            </span>
                          </span>
                          {!integrationReady && (onConnectIntegration || onOpenIntegrations) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onConnectIntegration && tpl.requiredIntegrationId) {
                                  onConnectIntegration(tpl.requiredIntegrationId);
                                } else {
                                  onOpenIntegrations?.();
                                }
                              }}
                              className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-semibold text-orbit-teal hover:bg-orbit-teal-soft"
                            >
                              Connect
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      ) : (
        /* Active Multi-Turn Workspace (Chat or Canvas) */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Clean Conversation Header: NO "chat, trace, computer, or canvas" tabs on top */}
          <div className="border-b border-orbit-border-soft bg-orbit-canvas px-4 py-2.5 sm:px-8 sm:py-3">
            <div className="mx-auto flex max-w-[840px] flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <h1 className="truncate text-[14.5px] font-semibold text-orbit-ink sm:text-[15px]">
                  {activeTask.title}
                </h1>
                {isRunning && (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-orbit-lavender px-2.5 py-0.5 text-[11px] font-medium text-orbit-lavender-text sm:text-[11.5px]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-orbit-purple" />
                    <span>{isPaused ? 'Paused' : 'Running'}</span>
                  </span>
                )}
              </div>

              <div className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto sm:shrink-0 sm:flex-nowrap sm:gap-2">
                {onToggleCanvasMode && (
                  <div className="flex items-center rounded-lg border border-orbit-border bg-orbit-surface p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (canvasMode) onToggleCanvasMode();
                      }}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        !canvasMode
                          ? 'bg-orbit-subtle text-orbit-ink font-semibold shadow-2xs'
                          : 'text-orbit-muted hover:text-orbit-ink'
                      }`}
                    >
                      Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!canvasMode) onToggleCanvasMode();
                      }}
                      className={`flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        canvasMode
                          ? 'bg-orbit-lavender text-orbit-purple font-semibold shadow-2xs'
                          : 'text-orbit-muted hover:text-orbit-ink'
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      <span>Canvas</span>
                    </button>
                  </div>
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

                {onShareCurrentTask && !canvasMode && (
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

          {/* Workspace Body: Canvas Workspace OR Chat Workspace */}
          {canvasMode ? (
            /* Canvas Mode: Task is done directly in Canvas */
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-orbit-surface">
              <div className="min-h-0 flex-1 overflow-hidden">
                <Suspense fallback={<ViewSuspenseFallback label="Loading Canvas editor..." />}>
                  <ArtifactCanvasPane
                    artifact={liveArtifact}
                    integrations={integrations}
                    isRevising={isRevisingArtifact}
                    showInlineRevision={false}
                    onUpdateArtifact={onUpdateArtifact}
                    onReviseArtifact={onReviseArtifact}
                    onSaveToLibrary={onSaveArtifactToLibrary}
                    onShareArtifact={onShareArtifact}
                    onOpenIntegrations={onOpenIntegrations}
                    onClose={() => onToggleCanvasMode?.()}
                    onNotify={onNotify}
                    supabaseToken={supabaseToken}
                  />
                </Suspense>
              </div>

              <div className="border-t border-orbit-border-soft bg-orbit-canvas px-3 py-2 sm:px-8 sm:py-3">
                <div className="mx-auto max-w-[840px]">{renderComposer(true)}</div>
              </div>
            </div>
          ) : (
            /* Clean Chat Mode */
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
                <div className="mx-auto max-w-[760px]">
                  <ChatThread
                    messages={messages}
                    artifactsById={artifactsById}
                    activeArtifact={activeArtifact}
                    taskTitle={activeTask.title}
                    isPaused={isPaused}
                    onOpenArtifact={(artifactId) => {
                      onOpenArtifact(artifactId);
                    }}
                    onApproveAction={onApproveAction}
                    onReviewAction={onReviewAction}
                    onSkipAction={onSkipAction}
                    onRegenerateMessage={onRegenerateMessage}
                    onScheduleFromMessage={onScheduleFromTask}
                    onClickCitation={onOpenSourceFile}
                    onOpenIntegrations={onOpenIntegrations}
                    onConnectIntegration={onConnectIntegration}
                    onNotify={(t) => onNotify(t)}
                  />
                  <div ref={threadEndRef} />
                </div>
              </div>

              <div className="border-t border-orbit-border-soft bg-orbit-canvas px-3 py-2 sm:px-8 sm:py-4">
                <div className="mx-auto max-w-[760px]">{renderComposer(true)}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
