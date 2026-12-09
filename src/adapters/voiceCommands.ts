import type { VoiceLanguage } from '../types/domain';

export type VoiceCommandAction = 'start' | 'pause' | 'resume' | 'stop' | 'save' | 'repeat' | 'skipRest' | 'next';

export interface VoiceCommandStateContext {
  isSetRunning: boolean;
  isSetPaused: boolean;
  hasPendingSet: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isVoiceCommandSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

/**
 * Parses recognized speech into a state-gated workout command in English or Bahasa Indonesia.
 */
export function parseVoiceCommand(
  transcript: string,
  ctx: VoiceCommandStateContext,
): VoiceCommandAction | null {
  const clean = transcript
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return null;
  if (/^(repeat instructions|repeat|ulangi instruksi|ulangi)$/.test(clean)) return 'repeat';
  if (!ctx.isSetRunning && /^(skip rest|lewati istirahat)$/.test(clean)) return 'skipRest';
  if (!ctx.isSetRunning && !ctx.hasPendingSet && /^(next exercise|latihan berikutnya|gerakan berikutnya)$/.test(clean)) return 'next';

  const hasWord = (words: string[]) =>
    words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(clean));

  // Highest safety priority when running: Stop / Finish
  if (ctx.isSetRunning && hasWord(['stop', 'finish', 'done', 'selesai', 'berhenti'])) {
    return 'stop';
  }

  // Pause while running & unpaused
  if (
    ctx.isSetRunning &&
    !ctx.isSetPaused &&
    hasWord(['pause', 'wait', 'hold', 'jeda', 'tunggu'])
  ) {
    return 'pause';
  }

  // Resume while paused ("start", "go", or "resume" all unpause cleanly)
  if (
    ctx.isSetRunning &&
    ctx.isSetPaused &&
    hasWord(['resume', 'continue', 'lanjut', 'start', 'go', 'mulai', 'gas'])
  ) {
    return 'resume';
  }

  // Save pending confirmation bar when not running
  if (
    !ctx.isSetRunning &&
    ctx.hasPendingSet &&
    hasWord(['save', 'confirm', 'simpan'])
  ) {
    return 'save';
  }

  // Start new set when idle & no confirmation bar is open
  if (
    !ctx.isSetRunning &&
    !ctx.hasPendingSet &&
    hasWord(['start', 'go', 'begin', 'mulai', 'gas'])
  ) {
    return 'start';
  }

  return null;
}

export interface VoiceCommandControllerCallbacks {
  getContext: () => VoiceCommandStateContext;
  shouldIgnore: () => boolean;
  onCommand: (action: VoiceCommandAction, rawTranscript: string) => void;
  onStatusChange?: (status: {
    listening: boolean;
    error: string | null;
    lastHeard?: string;
  }) => void;
}

export class VoiceCommandController {
  private readonly callbacks: VoiceCommandControllerCallbacks;
  private recognition: SpeechRecognitionLike | null = null;
  private enabled = false;
  private lang: VoiceLanguage = 'en-US';
  private lastDispatchedAt = new Map<VoiceCommandAction, number>();
  private restartTimer: number | null = null;

  constructor(callbacks: VoiceCommandControllerCallbacks) {
    this.callbacks = callbacks;
  }

  setLanguage(lang: VoiceLanguage): void {
    const changed = this.lang !== lang;
    this.lang = lang;
    if (changed && this.enabled) {
      this.stop();
      this.start(lang);
    }
  }

  start(lang: VoiceLanguage = this.lang): { ok: boolean; error?: string } {
    this.lang = lang;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      const msg = 'Hands-free voice commands are not supported in this browser.';
      this.callbacks.onStatusChange?.({ listening: false, error: msg });
      return { ok: false, error: msg };
    }

    this.enabled = true;
    this.spawnRecognition(Ctor);
    return { ok: true };
  }

  stop(): void {
    this.enabled = false;
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore stop errors
      }
      this.recognition = null;
    }
    this.callbacks.onStatusChange?.({ listening: false, error: null });
  }

  private spawnRecognition(Ctor: SpeechRecognitionCtor): void {
    if (!this.enabled) return;
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = this.lang;
      rec.maxAlternatives = 1;

      rec.onresult = (ev) => {
        if (!this.enabled || this.callbacks.shouldIgnore()) return;
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const transcript = res?.[0]?.transcript?.trim() ?? '';
          if (!transcript) continue;
          const action = parseVoiceCommand(transcript, this.callbacks.getContext());
          if (!action) continue;

          const now = Date.now();
          const lastAt = this.lastDispatchedAt.get(action) ?? 0;
          // Debounce 1500ms so interim + final recognition results do not double-fire
          if (now - lastAt < 1500) continue;

          this.lastDispatchedAt.set(action, now);
          this.callbacks.onStatusChange?.({
            listening: true,
            error: null,
            lastHeard: `${action.toUpperCase()} ("${transcript}")`,
          });
          this.callbacks.onCommand(action, transcript);
          break;
        }
      };

      rec.onerror = (ev) => {
        const code = ev.error || 'unknown';
        if (code === 'no-speech' || code === 'aborted') {
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          this.enabled = false;
          this.recognition = null;
          this.callbacks.onStatusChange?.({
            listening: false,
            error: 'Microphone permission denied for voice commands.',
          });
          return;
        }
        if (code === 'network') {
          this.enabled = false;
          this.recognition = null;
          this.callbacks.onStatusChange?.({
            listening: false,
            error: 'Voice commands need internet or Android offline speech pack.',
          });
          return;
        }
        if (code === 'audio-capture') {
          this.enabled = false;
          this.recognition = null;
          this.callbacks.onStatusChange?.({
            listening: false,
            error: 'Microphone unavailable right now.',
          });
        }
      };

      rec.onend = () => {
        this.recognition = null;
        if (!this.enabled) return;
        this.restartTimer = window.setTimeout(() => {
          const NextCtor = getSpeechRecognitionCtor();
          if (NextCtor && this.enabled) {
            this.spawnRecognition(NextCtor);
          }
        }, 250);
      };

      this.recognition = rec;
      rec.start();
      this.callbacks.onStatusChange?.({ listening: true, error: null });
    } catch (err) {
      this.enabled = false;
      this.recognition = null;
      this.callbacks.onStatusChange?.({
        listening: false,
        error: err instanceof Error ? err.message : 'Could not start speech recognition.',
      });
    }
  }
}
