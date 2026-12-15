import { VOICE_CLIPS, getVoiceClipUrl } from '../data/voiceManifest';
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

export type AnnouncementSource = 'neural_brian' | 'system_tts_fallback' | 'beep_caption';

export type AnnouncementCategory =
  | 'instruction'
  | 'manual_instruction'
  | 'workout'
  | 'countdown'
  | 'rep'
  | 'tracking'
  | 'correction'
  | 'rest'
  | 'motivation'
  | 'recovery'
  | 'safety'
  | 'form_summary'
  | 'test';

export interface VoiceCoachConfig {
  mode: VoiceCoachMode;
  language: VoiceLanguage;
  tone?: VoiceTone;
  voiceUri: string | null;
  rate: number;
  volume?: number;
  repCountingEnabled: boolean;
  timersEnabled?: boolean;
  formFeedbackEnabled?: boolean;
  motivationEnabled?: boolean;
  instructionsEnabled?: boolean;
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
  volume?: number;
  voice: VoiceDescriptor | null;
}

export interface SpeechBackend {
  isSupported: () => boolean;
  getVoices: () => VoiceDescriptor[];
  speak: (req: SpeechRequest, onEnd: () => void, onError: () => void) => void;
  cancel: () => void;
}

export interface AudioClipBackend {
  isSupported: () => boolean;
  play: (
    clipId: string,
    volume: number,
    onEnd: () => void,
    onError: (reason?: string) => void,
  ) => void;
  cancel: () => void;
  unlock?: () => void;
  setMusicDucking?: (ducked: boolean) => void;
}

export interface VoiceAnnouncementInput {
  key: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  text: string;
  clipId?: string;
  maxAgeMs: number;
  cooldownMs?: number;
  maxRepeatsPerSet?: number;
  fallbackBeep?: BeepCueKind;
  isStillRelevant?: () => boolean;
  /** Allow system TTS only for dynamic/unlisted text (e.g. external exercises without pre-rendered Brian MP3). */
  allowSystemTtsFallback?: boolean;
}

export interface CoachCaptionEvent {
  text: string;
  category: AnnouncementCategory;
  usedFallback: boolean;
  source: AnnouncementSource;
  clipId?: string;
  timestampMs: number;
}

export interface AnnounceOutcome {
  status: 'spoken' | 'queued' | 'fallback' | 'suppressed';
  source?: AnnouncementSource;
  reason?: string;
}

const PRIORITY_RANK: Record<AnnouncementPriority, number> = {
  low: 1,
  normal: 2,
  high: 3,
  critical: 4,
};

// User-specified priority order within equal/explicit tiers:
// 1. Safety notifications, 2. Timer transitions, 3. Validated form corrections,
// 4. Repetition counting, 5. Exercise instructions, 6. Motivation
const CATEGORY_URGENCY: Record<AnnouncementCategory, number> = {
  safety: 6,
  countdown: 5,
  rest: 5,
  manual_instruction: 5,
  test: 5,
  correction: 4,
  tracking: 4,
  rep: 3,
  instruction: 2,
  workout: 2,
  recovery: 2,
  form_summary: 1,
  motivation: 1,
};

function effectiveRank(input: VoiceAnnouncementInput): number {
  return PRIORITY_RANK[input.priority] * 10 + (CATEGORY_URGENCY[input.category] ?? 1);
}

let sharedAudioCtx: AudioContext | null = null;
let musicDuckGainNode: { node: GainNode; normalGain: number } | null = null;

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

/** Optional hook if background music is added later: automatically ducks during narration and restores after. */
export function registerBackgroundMusicGain(node: GainNode | null, normalGain = 0.5): void {
  musicDuckGainNode = node ? { node, normalGain } : null;
}

function applyMusicDucking(ducked: boolean): void {
  if (!musicDuckGainNode) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const target = ducked ? musicDuckGainNode.normalGain * 0.25 : musicDuckGainNode.normalGain;
  try {
    musicDuckGainNode.node.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
  } catch {
    // ignore gain curve errors
  }
}

function beep(
  freqHz: number,
  durationSec: number,
  startOffsetSec = 0,
  gainPeak = 0.14,
): void {
  const ctx = getAudioContext();
  if (!ctx || gainPeak <= 0) return;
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

export function playAudioCue(cue: BeepCueKind, volumeScale = 1): void {
  if (!cue || volumeScale <= 0) return;
  const scale = Math.min(1, Math.max(0, volumeScale));
  switch (cue) {
    case 'tick':
      beep(660, 0.09, 0, 0.14 * scale);
      break;
    case 'ten_sec':
      beep(740, 0.09, 0, 0.14 * scale);
      beep(880, 0.11, 0.11, 0.14 * scale);
      break;
    case 'work_start':
    case 'walkback_done':
      beep(880, 0.12, 0, 0.14 * scale);
      beep(1174, 0.18, 0.13, 0.14 * scale);
      break;
    case 'rest_start':
      beep(523, 0.14, 0, 0.14 * scale);
      beep(392, 0.18, 0.15, 0.14 * scale);
      break;
    case 'rest_done':
    case 'interval_done':
      beep(784, 0.12, 0, 0.14 * scale);
      beep(988, 0.12, 0.14, 0.14 * scale);
      beep(1318, 0.22, 0.28, 0.14 * scale);
      break;
    case 'rep':
      beep(740, 0.07, 0, 0.1 * scale);
      break;
    case 'pr':
      beep(587, 0.1, 0, 0.15 * scale);
      beep(880, 0.1, 0.11, 0.15 * scale);
      beep(1174, 0.24, 0.22, 0.15 * scale);
      break;
  }
}

export function scoreVoiceNaturalness(voice: VoiceDescriptor): number {
  const n = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  let score = 0;
  if (/(natural|neural|enhanced|premium|wavenet|studio|chirp)/.test(n)) score += 40;
  if (/(aria|jenny|guy|davis|brian|samantha|ava|allison|gadis|ardi|damayanti|google)/.test(n)) score += 25;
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
      9: 'Sembilan',
      10: 'Sepuluh',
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
    startSet: () => (upbeat ? "Let's go! Strong drive!" : 'Start set.'),
    paused: () => 'Paused.',
    resumed: () => 'Resumed. Keep pushing.',
    repCount: (n: number) => String(n),
    repDepthCue: () => 'Drop your hips slightly lower.',
    repTorsoCue: () => 'Keep your chest up.',
    repOcclusionCue: () => 'Move back into the camera frame.',
    trackingGuidance: (kind: TrackingGuidanceKind) => {
      if (kind === 'front_facing') {
        return 'Turn ninety degrees sideways so side view depth can be measured.';
      }
      if (kind === 'occluded') {
        return 'Make sure your full body is visible.';
      }
      return 'Move back into the camera frame.';
    },
    restStart: (_seconds: number) => 'Rest begins now.',
    restComplete: () => 'Rest complete.',
    intervalWork: (_round: number) => 'Work!',
    intervalRest: () => 'Rest.',
    intervalComplete: () => 'Interval complete. Great work.',
    formSummary: (assessment: FormAssessmentResult) => {
      if (assessment.status === 'unable_to_assess') {
        return `Unable to assess form. ${assessment.positioningTip}`;
      }
      const cheer = assessment.score >= 85 && upbeat ? 'Awesome form! ' : '';
      return `${cheer}Form score ${assessment.score} out of 100 across ${assessment.assessedReps} assessed rep${assessment.assessedReps === 1 ? '' : 's'}. ${assessment.correction}`;
    },
    testSample: () => "Welcome to Kinetic Forge. Let's get to work!",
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
  if (category === 'test' || category === 'manual_instruction') {
    return { allowVoice: config.mode !== 'off', allowCaption: true };
  }
  if (config.mode === 'off') {
    return {
      allowVoice: false,
      allowCaption:
        category === 'countdown' ||
        category === 'rest' ||
        category === 'tracking' ||
        category === 'safety',
    };
  }

  // Respect explicit fine-grained category toggles (all default true when omitted)
  if ((category === 'countdown' || category === 'rest') && config.timersEnabled === false) {
    return { allowVoice: false, allowCaption: true };
  }
  if (category === 'rep') {
    return { allowVoice: config.repCountingEnabled, allowCaption: config.repCountingEnabled };
  }
  if ((category === 'correction' || category === 'tracking') && config.formFeedbackEnabled === false) {
    return { allowVoice: false, allowCaption: category === 'tracking' };
  }
  if ((category === 'motivation' || category === 'form_summary') && config.motivationEnabled === false) {
    return { allowVoice: false, allowCaption: category === 'form_summary' };
  }
  if ((category === 'instruction' || category === 'workout') && config.instructionsEnabled === false) {
    return { allowVoice: false, allowCaption: false };
  }

  if (config.mode === 'essential') {
    const essentialCategories: AnnouncementCategory[] = [
      'safety',
      'countdown',
      'tracking',
      'rest',
      'form_summary',
      'workout',
    ];
    const allowed = essentialCategories.includes(category);
    return { allowVoice: allowed, allowCaption: allowed };
  }

  return { allowVoice: true, allowCaption: true };
}

function resolveBaseUrl(): string {
  const base = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.BASE_URL;
  return base && base.length > 0 ? base : '/';
}

const MAX_DECODED_BUFFERS = 40;

function createBrowserAudioClipBackend(): AudioClipBackend {
  const bufferCache = new Map<string, AudioBuffer>();
  let activeSource: AudioBufferSourceNode | null = null;
  let activeGain: GainNode | null = null;
  let activeAudioEl: HTMLAudioElement | null = null;
  let playbackGen = 0;

  const touchBuffer = (key: string, buf: AudioBuffer) => {
    if (bufferCache.has(key)) {
      bufferCache.delete(key);
    } else if (bufferCache.size >= MAX_DECODED_BUFFERS) {
      const oldestKey = bufferCache.keys().next().value;
      if (oldestKey !== undefined) bufferCache.delete(oldestKey);
    }
    bufferCache.set(key, buf);
  };

  const stopActive = () => {
    playbackGen += 1;
    applyMusicDucking(false);
    const src = activeSource;
    const gain = activeGain;
    activeSource = null;
    activeGain = null;
    if (src) {
      try {
        const ctx = getAudioContext();
        if (ctx && gain) {
          const now = ctx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0.0001, now + 0.015);
          src.stop(now + 0.018);
        } else {
          src.stop();
        }
      } catch {
        // ignore stop errors
      }
    }
    if (activeAudioEl) {
      try {
        activeAudioEl.pause();
        activeAudioEl.currentTime = 0;
      } catch {
        // ignore HTMLAudio cleanup errors
      }
      activeAudioEl = null;
    }
  };

  const playHtmlAudio = (
    url: string,
    volume: number,
    gen: number,
    onEnd: () => void,
    onError: (reason?: string) => void,
  ) => {
    if (typeof Audio === 'undefined') {
      onError('Audio element unavailable');
      return;
    }
    try {
      const el = new Audio(url);
      el.volume = Math.min(1, Math.max(0, volume));
      el.preload = 'auto';
      activeAudioEl = el;
      applyMusicDucking(true);
      el.onended = () => {
        if (activeAudioEl === el) activeAudioEl = null;
        applyMusicDucking(false);
        if (gen === playbackGen) onEnd();
      };
      el.onerror = () => {
        if (activeAudioEl === el) activeAudioEl = null;
        applyMusicDucking(false);
        if (gen === playbackGen) onError('HTMLAudio failed to load clip');
      };
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err: unknown) => {
          if (activeAudioEl === el) activeAudioEl = null;
          applyMusicDucking(false);
          if (gen === playbackGen) {
            onError(err instanceof Error ? err.message : 'Autoplay blocked');
          }
        });
      }
    } catch (err) {
      applyMusicDucking(false);
      onError(err instanceof Error ? err.message : 'Audio playback error');
    }
  };

  return {
    isSupported: () =>
      typeof window !== 'undefined' &&
      (typeof Audio !== 'undefined' ||
        typeof window.AudioContext !== 'undefined' ||
        typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !==
          'undefined'),
    unlock: () => {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    },
    setMusicDucking: applyMusicDucking,
    cancel: stopActive,
    play(clipId, volume, onEnd, onError) {
      const url = getVoiceClipUrl(clipId, resolveBaseUrl());
      if (!url) {
        onError(`Unknown clipId: ${clipId}`);
        return;
      }
      stopActive();
      const gen = playbackGen;
      const safeVol = Math.min(1, Math.max(0, volume));
      const ctx = getAudioContext();

      if (!ctx || typeof fetch !== 'function') {
        playHtmlAudio(url, safeVol, gen, onEnd, onError);
        return;
      }

      const playDecoded = (decoded: AudioBuffer) => {
        if (gen !== playbackGen) return;
        try {
          const src = ctx.createBufferSource();
          const gain = ctx.createGain();
          src.buffer = decoded;
          gain.gain.setValueAtTime(safeVol, ctx.currentTime);
          src.connect(gain);
          gain.connect(ctx.destination);
          activeSource = src;
          activeGain = gain;
          applyMusicDucking(true);
          src.onended = () => {
            if (activeSource === src) {
              activeSource = null;
              activeGain = null;
            }
            applyMusicDucking(false);
            if (gen === playbackGen) onEnd();
          };
          src.start(0);
        } catch {
          playHtmlAudio(url, safeVol, gen, onEnd, onError);
        }
      };

      const cached = bufferCache.get(clipId);
      if (cached) {
        touchBuffer(clipId, cached);
        playDecoded(cached);
        return;
      }

      void fetch(url)
        .then(async (resp) => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const arr = await resp.arrayBuffer();
          return ctx.decodeAudioData(arr);
        })
        .then((decoded) => {
          touchBuffer(clipId, decoded);
          playDecoded(decoded);
        })
        .catch(() => {
          if (gen === playbackGen) {
            playHtmlAudio(url, safeVol, gen, onEnd, onError);
          }
        });
    },
  };
}

let warmUpPromise: Promise<void> | null = null;

/**
 * Lazily pre-fetches essential preload clips (countdowns 1-5, reps 1-15, test welcome, core framing alerts)
 * into the browser / Service Worker cache without decoding all 182 clips into Web Audio RAM at startup.
 */
export function warmUpEssentialVoiceClips(): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return Promise.resolve();
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.resolve();
  }
  if (warmUpPromise) return warmUpPromise;

  const base = resolveBaseUrl();
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const urls = [
    `${cleanBase}audio/voice/brian/manifest.json`,
    ...Object.values(VOICE_CLIPS)
      .filter((c) => c.preload)
      .map((c) => getVoiceClipUrl(c.id, base))
      .filter((u): u is string => Boolean(u)),
  ];

  warmUpPromise = (async () => {
    const batchSize = 4;
    for (let i = 0; i < urls.length; i += batchSize) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
      await Promise.all(
        urls.slice(i, i + batchSize).map((url) =>
          fetch(url, { cache: 'default' }).catch(() => undefined),
        ),
      );
    }
  })();

  return warmUpPromise;
}

export class VoiceCoachController {
  private readonly speech: SpeechBackend;
  private readonly clips?: AudioClipBackend;
  private readonly beepFn: (cue: BeepCueKind, volume?: number) => void;
  private readonly nowFn: () => number;
  private readonly onCaptionListeners = new Set<(ev: CoachCaptionEvent) => void>();

  private activeSpeech: QueuedAnnouncement | null = null;
  private pendingNext: QueuedAnnouncement | null = null;
  private lastSpokenAtByKey = new Map<string, number>();
  private repeatsPerSetByKey = new Map<string, number>();

  constructor(deps: {
    speech: SpeechBackend;
    clips?: AudioClipBackend;
    beep: (cue: BeepCueKind, volume?: number) => void;
    now?: () => number;
    onCaption?: (ev: CoachCaptionEvent) => void;
  }) {
    this.speech = deps.speech;
    this.clips = deps.clips;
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

  private emitCaption(
    text: string,
    category: AnnouncementCategory,
    usedFallback: boolean,
    source: AnnouncementSource,
    clipId?: string,
  ): void {
    const ev: CoachCaptionEvent = {
      text,
      category,
      usedFallback,
      source,
      ...(clipId ? { clipId } : {}),
      timestampMs: this.nowFn(),
    };
    for (const fn of this.onCaptionListeners) {
      fn(ev);
    }
  }

  resetSetCounters(): void {
    this.repeatsPerSetByKey.clear();
  }

  unlock(): void {
    this.clips?.unlock?.();
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  isSpeaking(): boolean {
    return this.activeSpeech !== null;
  }

  cancelAll(): void {
    this.pendingNext = null;
    this.activeSpeech = null;
    try {
      this.clips?.cancel();
    } catch {
      // ignore cancel errors
    }
    try {
      this.speech.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  announce(input: VoiceAnnouncementInput, config: VoiceCoachConfig): AnnounceOutcome {
    const nowMs = this.nowFn();
    if (input.isStillRelevant && !input.isStillRelevant()) {
      return { status: 'suppressed', reason: 'No longer relevant to workout state' };
    }

    const hasCustomVolume = typeof config.volume === 'number' && Number.isFinite(config.volume);
    const volume = hasCustomVolume ? Math.min(1, Math.max(0, config.volume!)) : 0.9;

    const emitBeep = (cue?: BeepCueKind) => {
      if (!cue) return;
      if (hasCustomVolume) {
        this.beepFn(cue, volume);
      } else {
        this.beepFn(cue);
      }
    };

    const { allowVoice, allowCaption } = isAllowedInMode(input.category, config);
    if (!allowVoice || volume <= 0) {
      emitBeep(input.fallbackBeep);
      if (allowCaption) {
        this.emitCaption(input.text, input.category, true, 'beep_caption', input.clipId);
      }
      return {
        status: 'suppressed',
        source: 'beep_caption',
        reason: volume <= 0 ? 'Voice volume is muted' : `Disabled in mode "${config.mode}"`,
      };
    }

    if (input.cooldownMs && input.cooldownMs > 0) {
      const lastMs = this.lastSpokenAtByKey.get(input.key);
      if (lastMs !== undefined && nowMs - lastMs < input.cooldownMs) {
        return { status: 'suppressed', reason: 'Duplicate within cooldown' };
      }
    }

    if (input.maxRepeatsPerSet && input.maxRepeatsPerSet > 0) {
      const used = this.repeatsPerSetByKey.get(input.key) ?? 0;
      if (used >= input.maxRepeatsPerSet) {
        return { status: 'suppressed', reason: 'Per-set repeat cap reached' };
      }
    }

    const canUseNeuralClip =
      config.language === 'en-US' &&
      Boolean(input.clipId && VOICE_CLIPS[input.clipId]) &&
      Boolean(this.clips?.isSupported());

    const isSpeechOnlyUnitHarness = !this.clips && !input.clipId;
    const shouldAllowSystemTts =
      config.language === 'id-ID' ||
      isSpeechOnlyUnitHarness ||
      (input.allowSystemTtsFallback === true && !(input.clipId && VOICE_CLIPS[input.clipId]));

    // For English standard Brian Neural announcements, never silently degrade into robotic TTS!
    if (!canUseNeuralClip && (!shouldAllowSystemTts || !this.speech.isSupported())) {
      this.recordDelivered(input, nowMs);
      emitBeep(input.fallbackBeep);
      this.emitCaption(input.text, input.category, true, 'beep_caption', input.clipId);
      return {
        status: 'fallback',
        source: 'beep_caption',
        reason: canUseNeuralClip ? 'Audio clip unavailable' : 'Speech synthesis unavailable',
      };
    }

    const item: QueuedAnnouncement = { input, config, createdAtMs: nowMs };

    if (!this.activeSpeech) {
      return this.speakNow(item);
    }

    const incomingRank = effectiveRank(input);
    const activeRank = effectiveRank(this.activeSpeech.input);

    if (
      incomingRank > activeRank ||
      (input.priority === 'critical' && input.category !== this.activeSpeech.input.category)
    ) {
      try {
        this.clips?.cancel();
      } catch {
        // ignore
      }
      try {
        this.speech.cancel();
      } catch {
        // ignore
      }
      this.activeSpeech = null;
      return this.speakNow(item);
    }

    if (!this.pendingNext || incomingRank >= effectiveRank(this.pendingNext.input)) {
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
    if (item.input.isStillRelevant && !item.input.isStillRelevant()) {
      return { status: 'suppressed', reason: 'Obsolete announcement cancelled' };
    }

    const hasCustomVolume =
      typeof item.config.volume === 'number' && Number.isFinite(item.config.volume);
    const volume = hasCustomVolume ? Math.min(1, Math.max(0, item.config.volume!)) : 0.9;
    const emitBeep = (cue?: BeepCueKind) => {
      if (!cue) return;
      if (hasCustomVolume) this.beepFn(cue, volume);
      else this.beepFn(cue);
    };

    const onFinish = () => {
      if (this.activeSpeech === item) {
        this.activeSpeech = null;
      }
      this.drainPending();
    };

    const clipId = item.input.clipId;
    const useNeuralBrian =
      item.config.language === 'en-US' &&
      Boolean(clipId && VOICE_CLIPS[clipId]) &&
      Boolean(this.clips?.isSupported());

    if (useNeuralBrian && clipId && this.clips) {
      this.activeSpeech = item;
      this.recordDelivered(item.input, nowMs);
      this.emitCaption(item.input.text, item.input.category, false, 'neural_brian', clipId);

      try {
        this.clips.play(clipId, volume, onFinish, () => {
          // Never silently swap in robotic TTS if Brian Neural clip fails — use clean beep + caption
          emitBeep(item.input.fallbackBeep);
          this.emitCaption(item.input.text, item.input.category, true, 'beep_caption', clipId);
          onFinish();
        });
        return { status: 'spoken', source: 'neural_brian' };
      } catch {
        this.activeSpeech = null;
        emitBeep(item.input.fallbackBeep);
        this.emitCaption(item.input.text, item.input.category, true, 'beep_caption', clipId);
        return { status: 'fallback', source: 'beep_caption', reason: 'Clip playback error' };
      }
    }

    // Controlled fallback to system speech (Bahasa Indonesia or explicit unlisted dynamic text)
    const voices = this.speech.getVoices();
    const chosen = selectBestVoice(voices, item.config.language, item.config.voiceUri);

    this.activeSpeech = item;
    this.recordDelivered(item.input, nowMs);
    this.emitCaption(item.input.text, item.input.category, false, 'system_tts_fallback');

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
          volume,
          voice: chosen.voice,
        },
        onFinish,
        () => {
          emitBeep(item.input.fallbackBeep);
          this.emitCaption(item.input.text, item.input.category, true, 'beep_caption');
          onFinish();
        },
      );
      return { status: 'spoken', source: 'system_tts_fallback' };
    } catch {
      this.activeSpeech = null;
      emitBeep(item.input.fallbackBeep);
      this.emitCaption(item.input.text, item.input.category, true, 'beep_caption');
      return { status: 'fallback', source: 'beep_caption', reason: 'Speech synthesis threw an error' };
    }
  }

  private drainPending(): void {
    const next = this.pendingNext;
    this.pendingNext = null;
    if (!next) return;

    const nowMs = this.nowFn();
    if (nowMs - next.createdAtMs > next.input.maxAgeMs) {
      return;
    }
    if (next.input.isStillRelevant && !next.input.isStillRelevant()) {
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
      utter.volume = typeof req.volume === 'number' ? Math.min(1, Math.max(0, req.volume)) : 0.9;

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
  clips: createBrowserAudioClipBackend(),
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
    volume: settings.voiceVolume,
    repCountingEnabled: settings.voiceRepCountingEnabled,
    timersEnabled: settings.voiceTimersEnabled,
    formFeedbackEnabled: settings.voiceFormFeedbackEnabled,
    motivationEnabled: settings.voiceMotivationEnabled,
    instructionsEnabled: settings.voiceInstructionsEnabled,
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
      allowSystemTtsFallback: true,
      maxAgeMs: 2500,
    },
    {
      mode: 'essential',
      language: 'en-US',
      voiceUri: null,
      rate: 1.0,
      volume: 0.9,
      repCountingEnabled: true,
    },
  );
}
