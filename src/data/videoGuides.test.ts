import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_CURATED_EXERCISES } from './circuitMoves';
import { hasVideoGuide, VIDEO_GUIDES, videoGuideUrls } from './videoGuides';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'video-guides', 'manifest.json');

describe('CC0 videoGuides manifest integrity', () => {
  it('matches public/video-guides/manifest.json with valid MP4 headers on disk', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    expect(manifest.license).toBe('CC0-1.0');
    expect(manifest.count).toBe(35);
    expect(Object.keys(VIDEO_GUIDES).length).toBe(35);

    const curatedIds = new Set(ALL_CURATED_EXERCISES.map((ex) => ex.id));
    for (const [exerciseId, asset] of Object.entries(VIDEO_GUIDES)) {
      expect(curatedIds.has(exerciseId), `Unknown exerciseId: ${exerciseId}`).toBe(true);
      const manifestEntry = manifest.clips[exerciseId];
      expect(manifestEntry, `Missing manifest entry for ${exerciseId}`).toBeDefined();
      expect(asset.file).toBe(manifestEntry.file);
      expect(asset.bytes).toBe(manifestEntry.bytes);

      const fullPath = path.join(PUBLIC_DIR, asset.file);
      expect(fs.existsSync(fullPath), `Missing file: ${asset.file}`).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.byteLength).toBe(asset.bytes);
      expect(buf.byteLength).toBeGreaterThanOrEqual(512);
      expect(buf.subarray(4, 8).toString('ascii')).toBe('ftyp');
    }
  });

  it('builds deduplicated URLs respecting base path', () => {
    expect(hasVideoGuide('goblet_squat')).toBe(true);
    expect(hasVideoGuide('nonexistent_move')).toBe(false);
    expect(videoGuideUrls(['goblet_squat', 'goblet_squat', 'unknown'], '/kineticforge/')).toEqual([
      '/kineticforge/video-guides/dumbbell-goblet-squat.mp4',
    ]);
  });
});
