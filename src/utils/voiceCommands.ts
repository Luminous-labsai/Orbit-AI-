export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export type VoiceControlAction = 'pause' | 'resume' | 'stop' | 'clear';

export type ParsedVoiceCommand =
  | { kind: 'empty' }
  | {
      kind: 'control';
      action: VoiceControlAction;
      spokenText: string;
    }
  | {
      kind: 'prompt';
      prompt: string;
      autoRun: boolean;
      wakeWordMatched: boolean;
    };

export function getSpeechRecognitionConstructor(
  win: unknown = typeof window !== 'undefined' ? window : undefined
): SpeechRecognitionConstructor | null {
  if (!win || typeof win !== 'object') return null;
  const candidate = win as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  if (typeof candidate.SpeechRecognition === 'function') {
    return candidate.SpeechRecognition as SpeechRecognitionConstructor;
  }
  if (typeof candidate.webkitSpeechRecognition === 'function') {
    return candidate.webkitSpeechRecognition as SpeechRecognitionConstructor;
  }
  return null;
}

export function formatSpeechErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was denied. Allow microphone permission in your browser settings and try again.';
    case 'no-speech':
      return 'No speech was detected. Tap the microphone and speak your command.';
    case 'audio-capture':
      return 'No microphone was found on this device.';
    case 'network':
      return 'Speech recognition requires an active network connection.';
    case 'aborted':
      return '';
    default:
      return 'Voice input encountered an error. Please try again or type your prompt.';
  }
}

export function composePromptWithVoice(
  basePrompt: string,
  spokenChunk: string
): string {
  const cleanSpoken = spokenChunk.replace(/\s+/g, ' ').trim();
  const cleanBase = basePrompt.trimEnd();
  if (!cleanBase) return cleanSpoken;
  if (!cleanSpoken) return cleanBase;
  return `${cleanBase} ${cleanSpoken}`;
}

export function parseVoiceCommand(
  transcript: string,
  options?: { isRunning?: boolean; autoRunByDefault?: boolean }
): ParsedVoiceCommand {
  const normalized = transcript.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return { kind: 'empty' };
  }

  const lower = normalized.toLowerCase().replace(/[.!?]+$/, '').trim();

  // Direct agent control voice commands
  if (
    lower === 'pause' ||
    lower === 'pause agent' ||
    lower === 'pause run' ||
    lower === 'pause task' ||
    lower === 'orbit pause'
  ) {
    return { kind: 'control', action: 'pause', spokenText: normalized };
  }

  if (
    lower === 'resume' ||
    lower === 'resume agent' ||
    lower === 'resume run' ||
    lower === 'resume task' ||
    lower === 'orbit resume'
  ) {
    return { kind: 'control', action: 'resume', spokenText: normalized };
  }

  if (
    lower === 'stop' ||
    lower === 'stop agent' ||
    lower === 'stop run' ||
    lower === 'stop task' ||
    lower === 'cancel run' ||
    lower === 'orbit stop'
  ) {
    return { kind: 'control', action: 'stop', spokenText: normalized };
  }

  if (
    lower === 'clear chat' ||
    lower === 'new task' ||
    lower === 'start new task' ||
    lower === 'orbit clear'
  ) {
    return { kind: 'control', action: 'clear', spokenText: normalized };
  }

  let prompt = normalized;
  let wakeWordMatched = false;

  // Leading wake-word or explicit run prefix
  const prefixMatch = prompt.match(
    /^(?:hey\s+orbit|orbit|run\s+task|execute\s+task)[,:\s]+(.+)$/i
  );
  if (prefixMatch && prefixMatch[1].trim()) {
    prompt = prefixMatch[1].trim();
    wakeWordMatched = true;
  }

  // Trailing execution trigger (e.g., "... run it", "... send it")
  const suffixMatch = prompt.match(
    /^(.+?)[,;\s]+(?:run\s+it|run\s+task|send\s+it|execute\s+it|go\s+ahead)[.!?]*$/i
  );
  if (suffixMatch && suffixMatch[1].trim()) {
    prompt = suffixMatch[1].trim();
    wakeWordMatched = true;
  }

  const autoRun =
    wakeWordMatched || (options?.autoRunByDefault ?? true);

  return {
    kind: 'prompt',
    prompt,
    autoRun,
    wakeWordMatched,
  };
}
