import { describe, it, expect } from 'vitest';
import { parseVoiceCommand } from './voiceCommands';

describe('voiceCommands parser & state gating', () => {
  it('recognizes English & Bahasa Indonesia Start commands when idle and no pending set is open', () => {
    const idle = { isSetRunning: false, isSetPaused: false, hasPendingSet: false };
    expect(parseVoiceCommand('start', idle)).toBe('start');
    expect(parseVoiceCommand('Okay start set now!', idle)).toBe('start');
    expect(parseVoiceCommand('Go', idle)).toBe('start');
    expect(parseVoiceCommand('begin', idle)).toBe('start');
    expect(parseVoiceCommand('Mulai', idle)).toBe('start');
    expect(parseVoiceCommand('gas mulai set', idle)).toBe('start');

    // Should NOT start another set if already running or pending confirmation
    expect(parseVoiceCommand('start', { isSetRunning: true, isSetPaused: false, hasPendingSet: false })).toBeNull();
    expect(parseVoiceCommand('start', { isSetRunning: false, isSetPaused: false, hasPendingSet: true })).toBeNull();
  });

  it('recognizes Pause commands only while set is running and unpaused', () => {
    const running = { isSetRunning: true, isSetPaused: false, hasPendingSet: false };
    expect(parseVoiceCommand('pause', running)).toBe('pause');
    expect(parseVoiceCommand('wait hold on', running)).toBe('pause');
    expect(parseVoiceCommand('jeda sebentar', running)).toBe('pause');
    expect(parseVoiceCommand('tunggu', running)).toBe('pause');

    expect(parseVoiceCommand('pause', { isSetRunning: false, isSetPaused: false, hasPendingSet: false })).toBeNull();
    expect(parseVoiceCommand('pause', { isSetRunning: true, isSetPaused: true, hasPendingSet: false })).toBeNull();
  });

  it('recognizes Resume (including "start" / "go" / "lanjut") only while paused', () => {
    const paused = { isSetRunning: true, isSetPaused: true, hasPendingSet: false };
    expect(parseVoiceCommand('resume', paused)).toBe('resume');
    expect(parseVoiceCommand('continue', paused)).toBe('resume');
    expect(parseVoiceCommand('lanjut', paused)).toBe('resume');
    expect(parseVoiceCommand('start', paused)).toBe('resume');
    expect(parseVoiceCommand('mulai', paused)).toBe('resume');

    expect(parseVoiceCommand('resume', { isSetRunning: false, isSetPaused: false, hasPendingSet: false })).toBeNull();
  });

  it('recognizes Stop / Finish commands when a set is running (even while paused)', () => {
    expect(parseVoiceCommand('stop', { isSetRunning: true, isSetPaused: false, hasPendingSet: false })).toBe('stop');
    expect(parseVoiceCommand('finish set', { isSetRunning: true, isSetPaused: false, hasPendingSet: false })).toBe('stop');
    expect(parseVoiceCommand('done', { isSetRunning: true, isSetPaused: true, hasPendingSet: false })).toBe('stop');
    expect(parseVoiceCommand('selesai', { isSetRunning: true, isSetPaused: false, hasPendingSet: false })).toBe('stop');
    expect(parseVoiceCommand('berhenti', { isSetRunning: true, isSetPaused: false, hasPendingSet: false })).toBe('stop');

    expect(parseVoiceCommand('stop', { isSetRunning: false, isSetPaused: false, hasPendingSet: false })).toBeNull();
  });

  it('recognizes Save / Confirm commands only when pendingSet bar is open', () => {
    const pending = { isSetRunning: false, isSetPaused: false, hasPendingSet: true };
    expect(parseVoiceCommand('save', pending)).toBe('save');
    expect(parseVoiceCommand('confirm set', pending)).toBe('save');
    expect(parseVoiceCommand('simpan', pending)).toBe('save');

    expect(parseVoiceCommand('save', { isSetRunning: false, isSetPaused: false, hasPendingSet: false })).toBeNull();
    expect(parseVoiceCommand('save', { isSetRunning: true, isSetPaused: false, hasPendingSet: true })).toBeNull();
  });

  it('ignores unrelated speech and avoids partial-word false positives', () => {
    const running = { isSetRunning: true, isSetPaused: false, hasPendingSet: false };
    expect(parseVoiceCommand('nice squat keep chest tall', running)).toBeNull();
    expect(parseVoiceCommand('waiter brought water', { isSetRunning: true, isSetPaused: false, hasPendingSet: false })).toBeNull();
    expect(parseVoiceCommand('', { isSetRunning: false, isSetPaused: false, hasPendingSet: false })).toBeNull();
  });
});
