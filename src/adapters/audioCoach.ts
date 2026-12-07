import type { TimerAudioCue } from '../engines/timerEngine';

let sharedAudioCtx: AudioContext | null = null;
let lastSpokenAtMs = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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

export function playAudioCue(cue: TimerAudioCue | 'rep' | 'pr'): void {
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

export function speakCoachCue(text: string, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const now = Date.now();
  if (now - lastSpokenAtMs < 1100) return;
  lastSpokenAtMs = now;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.08;
    utter.pitch = 1.0;
    utter.volume = 0.9;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}
