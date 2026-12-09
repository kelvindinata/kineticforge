import type { TimerAudioCue } from '../engines/timerEngine';
import type {
  AppSettings,
  FormAssessmentResult,
  VoiceCoachMode,
  VoiceLanguage,
  VoiceTone,
} from '../types/domain';

export type BeepCueKind = TimerAudioCue | 'rep' | 'pr';

export type AnnouncementPriority = 'low' | 'normal' | 'high' | 'critical';

export type AnnouncementCategory =
  | 'instruction'
  | 'manual_instruction'
  | 'countdown'
  | 'rep'
  | 'tracking'
  | 'correction'
  | 'rest'
  | 'form_summary'
  | 'test';

export interface VoiceCoachConfig {
  mode: VoiceCoachMode;
  language: VoiceLanguage;
  tone?: VoiceTone;
  voiceUri: string | null;
  rate: number;
  repCountingEnabled: boolean;
}

export interface VoiceDescriptor {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

export interface SpeechRequest {
  text: string;
  lang: VoiceLanguage;
  rate: number;
  pitch: number;
  voice: VoiceDescriptor | null;
}

export interface SpeechBackend {
  isSupported: () => boolean;
  getVoices: () => VoiceDescriptor[];
  speak: (req: SpeechRequest, onEnd: () => void, onError: () => void) => void;
  cancel: () => void;
}

export interface VoiceAnnouncementInput {
  key: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  text: string;
  maxAgeMs: number;
  cooldownMs?: number;
  maxRepeatsPerSet?: number;
  fallbackBeep?: BeepCueKind;
}

export interface CoachCaptionEvent {
  text: string;
  category: AnnouncementCategory;
  usedFallback: boolean;
  timestampMs: number;
}

export interface AnnounceOutcome {
  status: 'spoken' | 'queued' | 'fallback' | 'suppressed';
  reason?: string;
}

const PRIORITY_RANK: Record<AnnouncementPriority, number> = {
  low: 1,
  normal: 2,
  high: 3,
  critical: 4,
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function beep(freqHz: number, durationSec: number, startOffsetSec = 0, gainPeak = 0.14): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // ignore audio block
  }
}

export function playAudioCue(cue: BeepCueKind): void {
  if (!cue) return;
  switch (cue) {
    case 'tick':
      beep(660, 0.09);
      break;
    case 'work_start':
    case 'walkback_done':
      beep(880, 0.12, 0);
      beep(1174, 0.18, 0.13);
      break;
    case 'rest_start':
      beep(523, 0.14, 0);
      beep(392, 0.18, 0.15);
      break;
    case 'rest_done':
    case 'interval_done':
      beep(784, 0.12, 0);
      beep(988, 0.12, 0.14);
      beep(1318, 0.22, 0.28);
      break;
    case 'rep':
      beep(740, 0.07, 0, 0.1);
      break;
    case 'pr':
      beep(587, 0.1, 0);
      beep(880, 0.1, 0.11);
      beep(1174, 0.24, 0.22);
      break;
  }
}

export function scoreVoiceNaturalness(voice: VoiceDescriptor): number {
  const n = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  let score = 0;
  // Strongly prefer modern neural/natural/enhanced human-sounding voices over robotic legacy SAPI voices
  if (/(natural|neural|enhanced|premium|wavenet|studio|chirp)/.test(n)) score += 40;
  if (/(aria|jenny|guy|davis|samantha|ava|allison|gadis|ardi|damayanti|google)/.test(n)) score += 25;
  if (/(zira|hazel|susan)/.test(n)) score += 10;
  if (/(david|mark|george|espeak|robot|compact)/.test(n)) score -= 12;
  return score;
}

export function selectBestVoice(
  voices: VoiceDescriptor[],
  language: VoiceLanguage,
  preferredVoiceUri: string | null,
): { voice: VoiceDescriptor | null; isLocal: boolean; isLanguageMatch: boolean } {
  if (voices.length === 0) {
    return { voice: null, isLocal: false, isLanguageMatch: false };
  }

  const targetLower = language.toLowerCase();
  const targetPrefix = targetLower.slice(0, 2);

  if (preferredVoiceUri) {
    const exact = voices.find((v) => v.voiceURI === preferredVoiceUri);
    if (exact) {
      return {
        voice: exact,
        isLocal: exact.localService,
        isLanguageMatch: exact.lang.toLowerCase().startsWith(targetPrefix),
      };
    }
  }

  // Prefer matching language + localService (offline readiness), then naturalness quality score
  const ranked = [...voices].sort((a, b) => {
    const aExact = a.lang.toLowerCase() === targetLower ? 1 : 0;
    const bExact = b.lang.toLowerCase() === targetLower ? 1 : 0;
    const aPref = a.lang.toLowerCase().startsWith(targetPrefix) ? 1 : 0;
    const bPref = b.lang.toLowerCase().startsWith(targetPrefix) ? 1 : 0;

    if (aPref !== bPref) return bPref - aPref;
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    const natDiff = scoreVoiceNaturalness(b) - scoreVoiceNaturalness(a);
    if (natDiff !== 0) return natDiff;
    if (aExact !== bExact) return bExact - aExact;
    return a.name.localeCompare(b.name);
  });

  const best = ranked[0];
  return {
    voice: best,
    isLocal: best.localService,
    isLanguageMatch: best.lang.toLowerCase().startsWith(targetPrefix),
  };
}

export type TrackingGuidanceKind = 'front_facing' | 'occluded' | 'not_detected';

export function buildVoiceScripts(language: VoiceLanguage, tone: VoiceTone = 'upbeat') {
  const upbeat = tone === 'upbeat';

  if (language === 'id-ID') {
    const countWords: Record<number, string> = {
      1: 'Satu',
      2: 'Dua',
      3: 'Tiga',
      4: 'Empat',
      5: 'Lima',
      6: 'Enam',
      7: 'Tujuh',
      8: 'Delapan',
    };
    return {
      countdownNumber: (sec: number) => countWords[sec] ?? String(sec),
      startSet: () => (upbeat ? 'Ayo gas! Mulai set sekarang!' : 'Mulai set!'),
      paused: () => 'Jeda.',
      resumed: () => (upbeat ? 'Lanjut! Ayo semangat!' : 'Lanjutkan set!'),
      repCount: (n: number) =>
        upbeat && n > 0 && n % 5 === 0
          ? `Repetisi ${n}! Mantap, terus dorong!`
          : `Repetisi ${n}`,
      repDepthCue: () =>
        upbeat ? 'Bagus! Turunkan pinggul sedikit lagi!' : 'Turunkan pinggul sedikit lebih rendah.',
      repTorsoCue: () =>
        upbeat ? 'Dada tegap! Kamu kuat, dorong naik!' : 'Jaga dada tetap tegap saat naik.',
      repOcclusionCue: () => 'Tetap di dalam bingkai kamera.',
      trackingGuidance: (kind: TrackingGuidanceKind) => {
        if (kind === 'front_facing') {
          return 'Putar badan 90 derajat menyamping agar gerakan dapat dinilai.';
        }
        if (kind === 'occluded') {
          return 'Mundur sedikit agar seluruh tubuh tetap terlihat di kamera.';
        }
        return 'Tubuh belum terdeteksi. Masuk penuh ke bingkai kamera.';
      },
      restStart: (seconds: number) =>
        upbeat
          ? `Keren! Istirahat ${seconds} detik, atur napas!`
          : `Istirahat ${seconds} detik.`,
      restComplete: () =>
        upbeat
          ? 'Waktu istirahat selesai! Ayo hajar set berikutnya!'
          : 'Istirahat selesai. Siap untuk set berikutnya.',
      intervalWork: (round: number) =>
        upbeat ? `Ronde ${round}! Ayo kerja maksimal!` : `Ronde ${round}. Mulai kerja!`,
      intervalRest: () => (upbeat ? 'Istirahat sebentar, tarik napas!' : 'Istirahat.'),
      intervalComplete: () =>
        upbeat ? 'Interval selesai! Kerja luar biasa!' : 'Interval selesai. Kerja bagus!',
      formSummary: (assessment: FormAssessmentResult) => {
        if (assessment.status === 'unable_to_assess') {
          return `Bentuk gerakan tidak dapat dinilai. Posisikan ponsel menyamping dua sampai tiga meter agar seluruh tubuh tetap terlihat.`;
        }
        const cheer = assessment.score >= 85 && upbeat ? 'Mantap banget! ' : '';
        const depthNote =
          assessment.metricsSummary.avgDepthAngleDeg > 105
            ? 'Turun sedikit lebih dalam di set berikutnya.'
            : assessment.metricsSummary.avgTorsoLeanDeg > 45
              ? 'Jaga dada lebih tegap di set berikutnya.'
              : 'Kedalaman dan kontrol sudah mantap.';
        return `${cheer}Skor teknik ${assessment.score} dari 100 untuk ${assessment.assessedReps} repetisi terukur. ${depthNote}`;
      },
      testSample: () =>
        upbeat
          ? 'Halo juara! Ini pelatih suara KineticForge! Ayo siap bangun kekuatan hari ini!'
          : 'Halo! Ini suara pelatih KineticForge dalam Bahasa Indonesia. Siap untuk latihan kekuatan.',
    };
  }

  return {
    countdownNumber: (sec: number) => String(sec),
    startSet: () => (upbeat ? "Let's go! Strong drive!" : 'Start set!'),
    paused: () => 'Paused.',
    resumed: () => (upbeat ? 'Resumed! Keep pushing!' : 'Resume set!'),
    repCount: (n: number) =>
      upbeat && n > 0 && n % 5 === 0 ? `Rep ${n}! Awesome pace, keep pushing!` : `Rep ${n}`,
    repDepthCue: () =>
      upbeat ? 'Almost there — drop your hips a touch lower!' : 'Drop your hips slightly lower.',
    repTorsoCue: () =>
      upbeat ? 'Chest tall! Own the drive up!' : 'Keep your chest tall out of the bottom.',
    repOcclusionCue: () => 'Stay fully inside the camera frame.',
    trackingGuidance: (kind: TrackingGuidanceKind) => {
      if (kind === 'front_facing') {
        return 'Turn 90 degrees sideways so side-view depth can be measured.';
      }
      if (kind === 'occluded') {
        return 'Step back slightly so shoulder, hip, knee, and ankle stay visible.';
      }
      return 'Body not detected. Step fully into the camera frame.';
    },
    restStart: (seconds: number) =>
      upbeat ? `Great set! Rest ${seconds} seconds and shake it out!` : `Rest ${seconds} seconds.`,
    restComplete: () =>
      upbeat ? "Time's up — let's crush the next set!" : 'Rest complete. Ready for your next set.',
    intervalWork: (round: number) =>
      upbeat ? `Round ${round} — let's work!` : `Round ${round}. Work!`,
    intervalRest: () => (upbeat ? 'Quick breather — rest!' : 'Rest.'),
    intervalComplete: () =>
      upbeat ? 'Interval complete! You crushed it!' : 'Interval complete. Great work!',
    formSummary: (assessment: FormAssessmentResult) => {
      if (assessment.status === 'unable_to_assess') {
        return `Unable to assess form. ${assessment.positioningTip}`;
      }
      const cheer = assessment.score >= 85 && upbeat ? 'Awesome form! ' : '';
      return `${cheer}Form score ${assessment.score} out of 100 across ${assessment.assessedReps} assessed rep${assessment.assessedReps === 1 ? '' : 's'}. ${assessment.correction}`;
    },
    testSample: () =>
      upbeat
        ? "Let's go! KineticForge Voice Coach is ready — time to crush your strength session!"
        : 'Hello! This is KineticForge Voice Coach. Ready for your next strength set.',
  };
}

interface QueuedAnnouncement {
  input: VoiceAnnouncementInput;
  config: VoiceCoachConfig;
  createdAtMs: number;
}

function isAllowedInMode(
  category: AnnouncementCategory,
  config: VoiceCoachConfig,
): { allowVoice: boolean; allowCaption: boolean } {
  // Explicit user taps (Test Voice, Repeat Instructions) work in Essential/Full, and show caption/fallback in Off
  if (category === 'test' || category === 'manual_instruction') {
    return { allowVoice: config.mode !== 'off', allowCaption: true };
  }
  if (config.mode === 'off') {
    return { allowVoice: false, allowCaption: category === 'countdown' || category === 'rest' || category === 'tracking' };
  }
  if (category === 'rep') {
    return { allowVoice: config.repCountingEnabled, allowCaption: config.repCountingEnabled };
  }
  if (config.mode === 'essential') {
    const essentialCategories: AnnouncementCategory[] = [
      'countdown',
      'tracking',
      'rest',
      'form_summary',
    ];
    const allowed = essentialCategories.includes(category);
    return { allowVoice: allowed, allowCaption: allowed };
  }
  // mode === 'full'
  return { allowVoice: true, allowCaption: true };
}

export class VoiceCoachController {
  private readonly speech: SpeechBackend;
  private readonly beepFn: (cue: BeepCueKind) => void;
  private readonly nowFn: () => number;
  private readonly onCaptionListeners = new Set<(ev: CoachCaptionEvent) => void>();

  private activeSpeech: QueuedAnnouncement | null = null;
  private pendingNext: QueuedAnnouncement | null = null;
  private lastSpokenAtByKey = new Map<string, number>();
  private repeatsPerSetByKey = new Map<string, number>();

  constructor(deps: {
    speech: SpeechBackend;
    beep: (cue: BeepCueKind) => void;
    now?: () => number;
    onCaption?: (ev: CoachCaptionEvent) => void;
  }) {
    this.speech = deps.speech;
    this.beepFn = deps.beep;
    this.nowFn = deps.now ?? (() => Date.now());
    if (deps.onCaption) {
      this.onCaptionListeners.add(deps.onCaption);
    }
  }

  subscribeCaptions(listener: (ev: CoachCaptionEvent) => void): () => void {
    this.onCaptionListeners.add(listener);
    return () => {
      this.onCaptionListeners.delete(listener);
    };
  }

  private emitCaption(text: string, category: AnnouncementCategory, usedFallback: boolean): void {
    const ev: CoachCaptionEvent = {
      text,
      category,
      usedFallback,
      timestampMs: this.nowFn(),
    };
    for (const fn of this.onCaptionListeners) {
      fn(ev);
    }
  }

  resetSetCounters(): void {
    this.repeatsPerSetByKey.clear();
  }

  isSpeaking(): boolean {
    return this.activeSpeech !== null;
  }

  cancelAll(): void {
    this.pendingNext = null;
    this.activeSpeech = null;
    try {
      this.speech.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  announce(input: VoiceAnnouncementInput, config: VoiceCoachConfig): AnnounceOutcome {
    const nowMs = this.nowFn();
    const { allowVoice, allowCaption } = isAllowedInMode(input.category, config);

    if (!allowVoice) {
      if (input.fallbackBeep) {
        this.beepFn(input.fallbackBeep);
      }
      if (allowCaption) {
        this.emitCaption(input.text, input.category, true);
      }
      return { status: 'suppressed', reason: `Disabled in mode "${config.mode}"` };
    }

    // Duplicate cooldown suppression
    if (input.cooldownMs && input.cooldownMs > 0) {
      const lastMs = this.lastSpokenAtByKey.get(input.key);
      if (lastMs !== undefined && nowMs - lastMs < input.cooldownMs) {
        return { status: 'suppressed', reason: 'Duplicate within cooldown' };
      }
    }

    // Repeated per-set correction cap
    if (input.maxRepeatsPerSet && input.maxRepeatsPerSet > 0) {
      const used = this.repeatsPerSetByKey.get(input.key) ?? 0;
      if (used >= input.maxRepeatsPerSet) {
        return { status: 'suppressed', reason: 'Per-set repeat cap reached' };
      }
    }

    // Unavailable SpeechSynthesis -> graceful fallback to audio beep + on-screen caption
    if (!this.speech.isSupported()) {
      this.recordDelivered(input, nowMs);
      if (input.fallbackBeep) {
        this.beepFn(input.fallbackBeep);
      }
      this.emitCaption(input.text, input.category, true);
      return { status: 'fallback', reason: 'Speech synthesis unavailable' };
    }

    const item: QueuedAnnouncement = { input, config, createdAtMs: nowMs };

    // No speech active -> speak immediately
    if (!this.activeSpeech) {
      return this.speakNow(item);
    }

    const incomingRank = PRIORITY_RANK[input.priority];
    const activeRank = PRIORITY_RANK[this.activeSpeech.input.priority];

    // Higher priority (or explicit manual/critical interruption) preempts lower priority cleanly
    if (incomingRank > activeRank || (input.priority === 'critical' && input.category !== this.activeSpeech.input.category)) {
      try {
        this.speech.cancel();
      } catch {
        // ignore
      }
      this.activeSpeech = null;
      return this.speakNow(item);
    }

    // Never cut off equal/higher priority speech — replace pending single slot if incoming is >= pending priority
    if (!this.pendingNext || incomingRank >= PRIORITY_RANK[this.pendingNext.input.priority]) {
      this.pendingNext = item;
      return { status: 'queued' };
    }

    return { status: 'suppressed', reason: 'Lower priority than queued item' };
  }

  private recordDelivered(input: VoiceAnnouncementInput, nowMs: number): void {
    this.lastSpokenAtByKey.set(input.key, nowMs);
    if (input.maxRepeatsPerSet && input.maxRepeatsPerSet > 0) {
      this.repeatsPerSetByKey.set(input.key, (this.repeatsPerSetByKey.get(input.key) ?? 0) + 1);
    }
  }

  private speakNow(item: QueuedAnnouncement): AnnounceOutcome {
    const nowMs = this.nowFn();
    if (nowMs - item.createdAtMs > item.input.maxAgeMs) {
      return { status: 'suppressed', reason: 'Stale announcement discarded' };
    }

    const voices = this.speech.getVoices();
    const chosen = selectBestVoice(voices, item.config.language, item.config.voiceUri);

    this.activeSpeech = item;
    this.recordDelivered(item.input, nowMs);
    this.emitCaption(item.input.text, item.input.category, false);

    const onFinish = () => {
      if (this.activeSpeech === item) {
        this.activeSpeech = null;
      }
      this.drainPending();
    };

    const isUpbeat = (item.config.tone ?? 'upbeat') === 'upbeat';
    const effectiveRate = Math.min(1.45, Math.max(0.75, item.config.rate + (isUpbeat ? 0.04 : 0)));
    const effectivePitch = isUpbeat ? 1.09 : 1.0;

    try {
      this.speech.speak(
        {
          text: item.input.text,
          lang: item.config.language,
          rate: effectiveRate,
          pitch: effectivePitch,
          voice: chosen.voice,
        },
        onFinish,
        () => {
          // Speech failed at runtime -> fallback beep + caption
          if (item.input.fallbackBeep) {
            this.beepFn(item.input.fallbackBeep);
          }
          this.emitCaption(item.input.text, item.input.category, true);
          onFinish();
        },
      );
      return { status: 'spoken' };
    } catch {
      this.activeSpeech = null;
      if (item.input.fallbackBeep) {
        this.beepFn(item.input.fallbackBeep);
      }
      this.emitCaption(item.input.text, item.input.category, true);
      return { status: 'fallback', reason: 'Speech synthesis threw an error' };
    }
  }

  private drainPending(): void {
    const next = this.pendingNext;
    this.pendingNext = null;
    if (!next) return;

    const nowMs = this.nowFn();
    // Discard stale queued announcements whose TTL expired while waiting
    if (nowMs - next.createdAtMs > next.input.maxAgeMs) {
      return;
    }
    this.speakNow(next);
  }
}

function createBrowserSpeechBackend(): SpeechBackend {
  return {
    isSupported: () =>
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined',
    getVoices: () => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
      try {
        return window.speechSynthesis.getVoices().map((v) => ({
          voiceURI: v.voiceURI,
          name: v.name,
          lang: v.lang,
          localService: v.localService,
        }));
      } catch {
        return [];
      }
    },
    speak(req, onEnd, onError) {
      const utter = new SpeechSynthesisUtterance(req.text);
      utter.lang = req.lang;
      utter.rate = Math.max(0.7, Math.min(1.5, req.rate));
      utter.pitch = Math.max(0.8, Math.min(1.3, req.pitch));
      utter.volume = 0.95;

      if (req.voice) {
        const nativeVoices = window.speechSynthesis.getVoices();
        const match = nativeVoices.find((v) => v.voiceURI === req.voice!.voiceURI);
        if (match) utter.voice = match;
      }

      utter.onend = onEnd;
      utter.onerror = onError;
      window.speechSynthesis.speak(utter);
    },
    cancel() {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    },
  };
}

export const voiceCoach = new VoiceCoachController({
  speech: createBrowserSpeechBackend(),
  beep: playAudioCue,
});

export function listAvailableVoices(): VoiceDescriptor[] {
  return createBrowserSpeechBackend().getVoices();
}

export function isSpeechSupported(): boolean {
  return createBrowserSpeechBackend().isSupported();
}

export function subscribeVoicesChanged(cb: (voices: VoiceDescriptor[]) => void): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return () => {};
  const handler = () => cb(listAvailableVoices());
  window.speechSynthesis.addEventListener?.('voiceschanged', handler);
  return () => {
    window.speechSynthesis.removeEventListener?.('voiceschanged', handler);
  };
}

export function voiceConfigFromSettings(settings: AppSettings): VoiceCoachConfig {
  return {
    mode: settings.voiceCoachMode,
    language: settings.voiceLanguage,
    tone: settings.voiceTone,
    voiceUri: settings.voiceUri,
    rate: settings.voiceRate,
    repCountingEnabled: settings.voiceRepCountingEnabled,
  };
}

/** Backwards-compatible wrapper for simple callers */
export function speakCoachCue(text: string, enabled: boolean): void {
  if (!enabled) return;
  voiceCoach.announce(
    {
      key: `legacy:${text}`,
      category: 'rest',
      priority: 'normal',
      text,
      maxAgeMs: 2500,
    },
    {
      mode: 'essential',
      language: 'en-US',
      voiceUri: null,
      rate: 1.05,
      repCountingEnabled: true,
    },
  );
}
