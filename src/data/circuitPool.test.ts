import { describe, expect, it } from 'vitest';
import { EXERCISES } from './exercises';
import { ALL_CURATED_EXERCISES } from './circuitMoves';
import { CIRCUIT_POOL, CIRCUIT_SOURCE_TEMPLATES, getCircuitMoveMeta } from './circuitPool';
import { resolveMuscleRoles } from '../engines/muscleRegions';

describe('circuitPool integrity', () => {
  it('resolves every pool entry to a curated exercise with mapped muscles and honest tracking mode', () => {
    const byId = new Map(ALL_CURATED_EXERCISES.map((ex) => [ex.id, ex]));
    expect(CIRCUIT_POOL.length).toBeGreaterThanOrEqual(69);
    for (const meta of CIRCUIT_POOL) {
      const ex = byId.get(meta.exerciseId);
      expect(ex, `Missing exercise ${meta.exerciseId}`).toBeDefined();
      const roles = resolveMuscleRoles(ex!);
      expect(roles.primary.length + roles.secondary.length).toBeGreaterThan(0);
      expect(roles.unmapped).toEqual([]);
      if (meta.trackingMode === 'auto_rep') {
        expect(ex!.formScoringEnabled).toBe(true);
      }
    }
  });

  it('includes Oliver and TIFFxDAN reference templates with valid exercise references', () => {
    const ids = CIRCUIT_SOURCE_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual([
      'oliver_30m_hiit',
      'oliver_60m_db',
      'tiffxdan_25m_upper_db',
      'tiffxdan_10m_abs',
      'tiffxdan_20m_hiit',
      'tiffxdan_40m_lower_db',
    ]);
    const hiit = CIRCUIT_SOURCE_TEMPLATES.find((t) => t.id === 'oliver_30m_hiit')!;
    expect(hiit.workSec).toBe(45);
    expect(hiit.restSec).toBe(15);
    const db = CIRCUIT_SOURCE_TEMPLATES.find((t) => t.id === 'oliver_60m_db')!;
    expect(db.workSec).toBe(40);
    expect(db.restSec).toBe(20);
    for (const tpl of CIRCUIT_SOURCE_TEMPLATES) {
      for (const block of tpl.blocks) {
        expect(block.exerciseIds.length).toBeGreaterThan(0);
        for (const id of block.exerciseIds) {
          expect(getCircuitMoveMeta(id)).toBeDefined();
        }
      }
    }
  });

  it('keeps the original 22 EXERCISES untouched for voiceManifest compatibility', () => {
    const ids = new Set(EXERCISES.map((e) => e.id));
    for (const core of [
      'bodyweight_squat',
      'goblet_squat',
      'db_rdl',
      'pushup',
      'db_overhead_press',
      'db_row',
      'plank_interval',
      'burpees',
    ]) {
      expect(ids.has(core)).toBe(true);
    }
    expect(ids.has('dead_bug')).toBe(false);
    expect(ids.has('curtsy_lunge')).toBe(false);
  });

  it('maps all 26 CC0 extra moves to valid muscle regions', () => {
    expect(ALL_CURATED_EXERCISES.length).toBeGreaterThanOrEqual(60);
    for (const ex of ALL_CURATED_EXERCISES) {
      const roles = resolveMuscleRoles(ex);
      expect(roles.unmapped, `Unmapped regions on ${ex.id}`).toEqual([]);
    }
  });
});
