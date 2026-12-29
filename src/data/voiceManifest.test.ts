import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_CURATED_EXERCISES } from './circuitMoves';
import {
  VOICE_CLIP_COUNT,
  VOICE_CLIPS,
  VOICE_ENGINE_ID,
  VOICE_LANGUAGE,
  VOICE_MANIFEST_VERSION,
  getCountdownClipId,
  getExerciseClipId,
  getRepClipId,
  getVoiceClipUrl,
} from './voiceManifest';

const AUDIO_DIR = path.resolve(process.cwd(), 'public', 'audio', 'voice', 'brian');

describe('Brian Neural Voice Manifest (M_Voice)', () => {
  it('registers Microsoft en-US-BrianNeural metadata, test phrase, countdowns 1..10, and reps 1..100', () => {
    expect(VOICE_ENGINE_ID).toBe('en-US-BrianNeural');
    expect(VOICE_LANGUAGE).toBe('en-US');
    expect(VOICE_MANIFEST_VERSION.length).toBeGreaterThanOrEqual(8);
    expect(VOICE_CLIP_COUNT).toBe(Object.keys(VOICE_CLIPS).length);

    expect(VOICE_CLIPS.test_welcome?.text).toBe("Welcome to Kinetic Forge. Let's get to work!");
    expect(VOICE_CLIPS.safety_stop_pain).toBeTruthy();

    for (let s = 1; s <= 10; s++) {
      expect(getCountdownClipId(s)).toBe(`timer_count_${s}`);
    }
    expect(getCountdownClipId(11)).toBeNull();

    for (let r = 1; r <= 100; r++) {
      expect(getRepClipId(r)).toBe(`rep_${r}`);
    }
    expect(getRepClipId(101)).toBeNull();

    expect(getVoiceClipUrl('test_welcome', '/kineticforge/')).toMatch(
      /^\/kineticforge\/audio\/voice\/brian\/test_welcome\.mp3\?v=/,
    );
  });

  it('covers every curated exercise with verified non-empty MP3 files on disk', () => {
    for (const ex of ALL_CURATED_EXERCISES) {
      const clipId = getExerciseClipId(ex.id);
      expect(clipId).toBe(`ex_${ex.id}`);
      expect(VOICE_CLIPS[clipId!].text).toBe(ex.spokenInstructions['en-US']);
    }

    const diskManifest = JSON.parse(fs.readFileSync(path.join(AUDIO_DIR, 'manifest.json'), 'utf8'));
    expect(diskManifest.clipCount).toBe(VOICE_CLIP_COUNT);

    for (const meta of Object.values(VOICE_CLIPS)) {
      const fullPath = path.join(AUDIO_DIR, meta.file);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.byteLength).toBeGreaterThanOrEqual(512);
      const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
      const isMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      expect(isId3 || isMpegSync).toBe(true);
    }
  });
});
