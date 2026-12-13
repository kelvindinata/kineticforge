import { describe, it, expect, vi } from 'vitest';
import {
  VoiceCoachController,
  selectBestVoice,
  buildVoiceScripts,
  type AudioClipBackend,
  type SpeechBackend,
  type VoiceDescriptor,
  type VoiceCoachConfig,
} from './audioCoach';
import type { FormAssessmentResult } from '../types/domain';

function createFakeSpeechBackend() {
  const spoken: Array<{ text: string; lang: string; rate: number; voiceUri: string | null }> = [];
  let cancelCount = 0;
  let activeHandlers: { onEnd: () => void; onError: () => void } | null = null;

  const backend: SpeechBackend = {
    isSupported: () => true,
    getVoices: () => [
      { voiceURI: 'en-remote', name: 'Google US English', lang: 'en-US', localService: false },
      { voiceURI: 'en-local', name: 'English Local', lang: 'en-US', localService: true },
      { voiceURI: 'id-remote', name: 'Google Bahasa Indonesia', lang: 'id-ID', localService: false },
      { voiceURI: 'id-local', name: 'Bahasa Local', lang: 'id-ID', localService: true },
    ],
    speak(req, onEnd, onError) {
      spoken.push({ text: req.text, lang: req.lang, rate: req.rate, voiceUri: req.voice?.voiceURI ?? null });
      activeHandlers = { onEnd, onError };
    },
    cancel() {
      cancelCount += 1;
      activeHandlers = null;
    },
  };

  return {
    backend,
    spoken,
    getCancelCount: () => cancelCount,
    finishCurrent: () => {
      const h = activeHandlers;
      activeHandlers = null;
      h?.onEnd();
    },
  };
}

const fullEnConfig: VoiceCoachConfig = {
  mode: 'full',
  language: 'en-US',
  voiceUri: null,
  rate: 1.05,
  repCountingEnabled: true,
};

describe('Voice Coach (audioCoach)', () => {
  it('prefers local natural voices over robotic legacy voices and network voices, while respecting explicit voiceUri', () => {
    const voices: VoiceDescriptor[] = [
      { voiceURI: 'en-david', name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true },
      { voiceURI: 'en-aria', name: 'Microsoft Aria Natural - English (United States)', lang: 'en-US', localService: true },
      { voiceURI: 'id-net', name: 'Online ID', lang: 'id-ID', localService: false },
      { voiceURI: 'id-loc', name: 'Offline ID', lang: 'id-ID', localService: true },
    ];

    const autoEn = selectBestVoice(voices, 'en-US', null);
    expect(autoEn.voice?.voiceURI).toBe('en-aria');
    expect(autoEn.isLocal).toBe(true);

    const autoId = selectBestVoice(voices, 'id-ID', null);
    expect(autoId.voice?.voiceURI).toBe('id-loc');
    expect(autoId.isLocal).toBe(true);

    const explicit = selectBestVoice(voices, 'id-ID', 'id-net');
    expect(explicit.voice?.voiceURI).toBe('id-net');
    expect(explicit.isLocal).toBe(false);
  });

  it('enforces announcement priority: higher priority preempts active speech; lower priority never cuts off higher priority', () => {
    let now = 1000;
    const fake = createFakeSpeechBackend();
    const coach = new VoiceCoachController({
      speech: fake.backend,
      beep: vi.fn(),
      now: () => now,
    });

    // Start low-priority exercise instructions
    coach.announce(
      {
        key: 'instructions',
        category: 'instruction',
        priority: 'low',
        text: 'Barbell squat instructions',
        maxAgeMs: 5000,
      },
      fullEnConfig,
    );
    expect(fake.spoken).toHaveLength(1);
    expect(fake.spoken[0].text).toBe('Barbell squat instructions');

    // Critical countdown arrives -> MUST cancel active low-priority speech and speak immediately
    now += 100;
    coach.announce(
      {
        key: 'countdown:3',
        category: 'countdown',
        priority: 'critical',
        text: '3',
        maxAgeMs: 800,
      },
      fullEnConfig,
    );
    expect(fake.getCancelCount()).toBe(1);
    expect(fake.spoken).toHaveLength(2);
    expect(fake.spoken[1].text).toBe('3');

    // Normal rep arrives while critical is speaking -> MUST NOT cancel critical speech
    now += 50;
    coach.announce(
      {
        key: 'rep:1',
        category: 'rep',
        priority: 'normal',
        text: 'Rep 1',
        maxAgeMs: 1200,
      },
      fullEnConfig,
    );
    expect(fake.getCancelCount()).toBe(1);
    expect(fake.spoken).toHaveLength(2);

    // Once critical finishes in time (within TTL), queued rep speaks next
    now += 200;
    fake.finishCurrent();
    expect(fake.spoken).toHaveLength(3);
    expect(fake.spoken[2].text).toBe('Rep 1');
  });

  it('discards stale queued announcements once maxAgeMs expires', () => {
    let now = 1000;
    const fake = createFakeSpeechBackend();
    const coach = new VoiceCoachController({
      speech: fake.backend,
      beep: vi.fn(),
      now: () => now,
    });

    coach.announce(
      {
        key: 'summary',
        category: 'form_summary',
        priority: 'high',
        text: 'Strong depth across all reps.',
        maxAgeMs: 5000,
      },
      fullEnConfig,
    );

    // Queue a rep count with 1000ms TTL while high-priority summary is speaking
    now += 100;
    coach.announce(
      {
        key: 'rep:4',
        category: 'rep',
        priority: 'normal',
        text: 'Rep 4',
        maxAgeMs: 1000,
      },
      fullEnConfig,
    );

    // Active summary takes 2500ms -> queued rep is now stale and MUST be discarded
    now += 2500;
    fake.finishCurrent();
    expect(fake.spoken).toHaveLength(1);
  });

  it('suppresses duplicate announcements within cooldown and limits repeated corrections per set', () => {
    let now = 1000;
    const fake = createFakeSpeechBackend();
    const coach = new VoiceCoachController({
      speech: fake.backend,
      beep: vi.fn(),
      now: () => now,
    });

    const emitDepthCue = () =>
      coach.announce(
        {
          key: 'correction:depth',
          category: 'correction',
          priority: 'normal',
          text: 'Go slightly lower',
          maxAgeMs: 2500,
          cooldownMs: 4000,
          maxRepeatsPerSet: 2,
        },
        fullEnConfig,
      );

    // 1st cue speaks
    emitDepthCue();
    fake.finishCurrent();
    expect(fake.spoken).toHaveLength(1);

    // Duplicate within 4000ms cooldown -> suppressed
    now += 1500;
    emitDepthCue();
    expect(fake.spoken).toHaveLength(1);

    // After cooldown -> 2nd cue speaks
    now += 4500;
    emitDepthCue();
    fake.finishCurrent();
    expect(fake.spoken).toHaveLength(2);

    // After cooldown again -> 3rd identical correction in same set suppressed by maxRepeatsPerSet=2!
    now += 5000;
    emitDepthCue();
    expect(fake.spoken).toHaveLength(2);

    // Starting a new set resets per-set correction counters
    coach.resetSetCounters();
    now += 5000;
    emitDepthCue();
    expect(fake.spoken).toHaveLength(3);
  });

  it('cancels active speech and clears queued items on cancelAll()', () => {
    let now = 1000;
    const fake = createFakeSpeechBackend();
    const coach = new VoiceCoachController({
      speech: fake.backend,
      beep: vi.fn(),
      now: () => now,
    });

    coach.announce(
      { key: 's1', category: 'form_summary', priority: 'high', text: 'First', maxAgeMs: 5000 },
      fullEnConfig,
    );
    coach.announce(
      { key: 's2', category: 'rep', priority: 'normal', text: 'Queued', maxAgeMs: 5000 },
      fullEnConfig,
    );

    coach.cancelAll();
    expect(fake.getCancelCount()).toBe(1);

    // Subsequent finish event or time advance must NOT play the canceled queued item
    fake.finishCurrent();
    expect(fake.spoken).toHaveLength(1);
  });

  it('falls back cleanly to audio beep and on-screen caption when speech synthesis is unavailable', () => {
    const beep = vi.fn();
    const captions: Array<{ text: string; usedFallback: boolean }> = [];
    const unavailableBackend: SpeechBackend = {
      isSupported: () => false,
      getVoices: () => [],
      speak() {
        throw new Error('Should not be called');
      },
      cancel() {},
    };

    const coach = new VoiceCoachController({
      speech: unavailableBackend,
      beep,
      onCaption: (caption) => captions.push({ text: caption.text, usedFallback: caption.usedFallback }),
      now: () => 1000,
    });

    const outcome = coach.announce(
      {
        key: 'countdown:3',
        category: 'countdown',
        priority: 'critical',
        text: '3',
        maxAgeMs: 800,
        fallbackBeep: 'tick',
      },
      fullEnConfig,
    );

    expect(outcome.status).toBe('fallback');
    expect(beep).toHaveBeenCalledWith('tick');
    expect(captions).toEqual([{ text: '3', usedFallback: true }]);
  });

  it('respects Off / Essential / Full modes, optional rep counting, and generates English + Bahasa Indonesia scripts', () => {
    const fake = createFakeSpeechBackend();
    const beep = vi.fn();
    const coach = new VoiceCoachController({ speech: fake.backend, beep, now: () => 5000 });

    // Mode 'off' speaks nothing (even countdowns fall back silently/beeps)
    coach.announce(
      { key: 'c3', category: 'countdown', priority: 'critical', text: '3', maxAgeMs: 800, fallbackBeep: 'tick' },
      { ...fullEnConfig, mode: 'off' },
    );
    expect(fake.spoken).toHaveLength(0);
    expect(beep).toHaveBeenCalledWith('tick');

    // Mode 'essential' skips ambient auto-instructions and mid-set corrections, but speaks countdowns & manual Repeat Instructions
    coach.announce(
      { key: 'corr1', category: 'correction', priority: 'normal', text: 'Go lower', maxAgeMs: 2500 },
      { ...fullEnConfig, mode: 'essential' },
    );
    expect(fake.spoken).toHaveLength(0);

    coach.announce(
      { key: 'rep:1', category: 'rep', priority: 'normal', text: 'Rep 1', maxAgeMs: 1200 },
      { ...fullEnConfig, mode: 'full', repCountingEnabled: false },
    );
    expect(fake.spoken).toHaveLength(0);

    // Bilingual script check (Bahasa Indonesia + English + reliable vs unable_to_assess form summary)
    const idScripts = buildVoiceScripts('id-ID');
    const enScripts = buildVoiceScripts('en-US');
    expect(idScripts.countdownNumber(3)).toBe('Tiga');
    expect(enScripts.countdownNumber(3)).toBe('3');
    expect(idScripts.repCount(5)).toMatch(/Repetisi 5.*Mantap/i);
    expect(buildVoiceScripts('id-ID', 'calm').repCount(5)).toBe('Repetisi 5');
    expect(idScripts.restStart(90)).toMatch(/istirahat 90 detik/i);
    expect(idScripts.trackingGuidance('front_facing')).toMatch(/90 derajat|menyamping/i);

    const unable: FormAssessmentResult = {
      status: 'unable_to_assess',
      repsCounted: 0,
      reason: 'Tracking dropped.',
      positioningTip: 'Move back 0.5m.',
    };
    expect(idScripts.formSummary(unable)).toMatch(/tidak dapat dinilai/i);
    expect(enScripts.formSummary(unable)).toMatch(/unable to assess/i);
    expect(enScripts.testSample()).toBe("Welcome to Kinetic Forge. Let's get to work!");
  });

  it('plays Brian Neural MP3 clips for en-US, rejects silent robotic TTS downgrade on clip error, and honors relevance & category toggles', () => {
    let activeWorkout = true;
    const fakeSpeech = createFakeSpeechBackend();
    const playedClips: Array<{ clipId: string; volume: number }> = [];
    let clipCancelCount = 0;
    let clipFailNext = false;
    let activeClipHandlers: { onEnd: () => void; onError: (reason?: string) => void } | null = null;
    const finishActiveClip = () => {
      const h = activeClipHandlers;
      activeClipHandlers = null;
      h?.onEnd();
    };

    const fakeClips: AudioClipBackend = {
      isSupported: () => true,
      play(clipId, volume, onEnd, onError) {
        if (clipFailNext) {
          clipFailNext = false;
          onError('missing asset');
          return;
        }
        playedClips.push({ clipId, volume });
        activeClipHandlers = { onEnd, onError };
      },
      cancel() {
        clipCancelCount += 1;
        activeClipHandlers = null;
      },
    };

    const beep = vi.fn();
    const captions: Array<{ text: string; source: string; usedFallback: boolean }> = [];
    const coach = new VoiceCoachController({
      speech: fakeSpeech.backend,
      clips: fakeClips,
      beep,
      now: () => 10_000,
      onCaption: (ev) => captions.push({ text: ev.text, source: ev.source, usedFallback: ev.usedFallback }),
    });

    // Test Welcome clip plays via Brian Neural (never robotic SpeechSynthesis)
    const testRes = coach.announce(
      {
        key: 'test',
        category: 'test',
        priority: 'critical',
        clipId: 'test_welcome',
        text: "Welcome to Kinetic Forge. Let's get to work!",
        maxAgeMs: 4000,
      },
      { ...fullEnConfig, volume: 0.7 },
    );
    expect(testRes.status).toBe('spoken');
    expect(testRes.source).toBe('neural_brian');
    expect(playedClips).toEqual([{ clipId: 'test_welcome', volume: 0.7 }]);
    expect(fakeSpeech.spoken).toHaveLength(0);

    // Queued item whose relevance becomes false before draining is discarded cleanly
    coach.announce(
      {
        key: 'rep:1',
        category: 'rep',
        priority: 'normal',
        clipId: 'rep_1',
        text: '1',
        isStillRelevant: () => activeWorkout,
        maxAgeMs: 3000,
      },
      fullEnConfig,
    );
    activeWorkout = false;
    finishActiveClip();
    expect(playedClips).toHaveLength(1);

    // Clip error falls back to beep + caption, NEVER silent robotic browser TTS
    activeWorkout = true;
    clipFailNext = true;
    coach.announce(
      {
        key: 'timer_done',
        category: 'rest',
        priority: 'high',
        clipId: 'timer_rest_complete',
        text: 'Rest complete.',
        fallbackBeep: 'rest_done',
        maxAgeMs: 2500,
      },
      fullEnConfig,
    );
    expect(beep).toHaveBeenCalledWith('rest_done');
    expect(fakeSpeech.spoken).toHaveLength(0);
    expect(captions.some((c) => c.source === 'beep_caption' && c.usedFallback)).toBe(true);

    // Category toggles mute disabled categories cleanly
    expect(
      coach.announce(
        {
          key: 'mot:1',
          category: 'motivation',
          priority: 'low',
          clipId: 'motivation_great_work',
          text: 'Great work.',
          maxAgeMs: 2000,
        },
        { ...fullEnConfig, motivationEnabled: false },
      ).status,
    ).toBe('suppressed');

    // Safety outranks countdown within same priority, preempting cleanly
    coach.announce(
      {
        key: 'c2',
        category: 'countdown',
        priority: 'high',
        clipId: 'timer_count_2',
        text: 'Two',
        maxAgeMs: 2000,
      },
      fullEnConfig,
    );
    coach.announce(
      {
        key: 'safety',
        category: 'safety',
        priority: 'high',
        clipId: 'safety_stop_pain',
        text: 'Stop if you experience pain or dizziness.',
        maxAgeMs: 2000,
      },
      fullEnConfig,
    );
    expect(clipCancelCount).toBeGreaterThanOrEqual(1);
    expect(playedClips[playedClips.length - 1]?.clipId).toBe('safety_stop_pain');
  });
});
