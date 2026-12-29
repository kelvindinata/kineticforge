import { describe, expect, it } from 'vitest';
import { generateCircuitWorkout, materializeSavedCircuit, swapCircuitExercise } from './circuitGenerator';
import { CIRCUIT_POOL } from '../data/circuitPool';
import type { WorkoutSetLog } from '../types/domain';

const basePlan = { ownedToolIds: ['adjustable_dumbbells'], excludedExerciseIds: [] };

describe('generateCircuitWorkout', () => {
  it('groups standing moves before waterBreakAfterIndex and floor moves after it for Full Body', () => {
    const workout = generateCircuitWorkout({
      focus: 'full_body',
      equipment: 'dumbbells',
      durationMin: 30,
      plan: basePlan,
      logs: [],
      referenceDateKey: '2026-12-21',
      seed: 1,
    });
    expect(workout.queueItems.length).toBeGreaterThanOrEqual(8);
    expect(workout.waterBreakAfterIndex).not.toBeNull();
    const split = workout.waterBreakAfterIndex!;
    const before = workout.cameraZonesByIndex.slice(0, split + 1);
    const after = workout.cameraZonesByIndex.slice(split + 1);
    expect(before.every((z) => z !== 'floor')).toBe(true);
    expect(after.some((z) => z === 'floor')).toBe(true);
    expect(workout.warmUp.length).toBeGreaterThan(0);
    expect(workout.cooldown.length).toBeGreaterThan(0);
  });

  it('respects equipment=none by excluding dumbbell exercises and uses 45s/15s for HIIT', () => {
    const workout = generateCircuitWorkout({
      focus: 'hiit',
      equipment: 'none',
      durationMin: 30,
      plan: basePlan,
      logs: [],
      referenceDateKey: '2026-12-21',
      seed: 2,
    });
    expect(workout.workSec).toBe(45);
    expect(workout.restSec).toBe(15);
    for (const item of workout.queueItems) {
      expect(item.exercise.requiredToolIds).toEqual([]);
      expect(item.workSeconds).toBe(45);
      expect(item.restSeconds).toBe(15);
    }
  });

  it('omits waterBreakAfterIndex when user exclusions leave only standing moves (Review Focus #3)', () => {
    const allFloorIds = CIRCUIT_POOL.filter((m) => m.cameraZone === 'floor').map((m) => m.exerciseId);
    const workout = generateCircuitWorkout({
      focus: 'full_body',
      equipment: 'none',
      durationMin: 20,
      plan: { ownedToolIds: [], excludedExerciseIds: allFloorIds },
      logs: [],
      referenceDateKey: '2026-12-21',
      seed: 3,
    });
    expect(workout.queueItems.length).toBeGreaterThan(0);
    expect(workout.waterBreakAfterIndex).toBeNull();
    for (let i = 1; i < workout.queueItems.length; i++) {
      expect(workout.queueItems[i].exercise.id).not.toBe(workout.queueItems[i - 1].exercise.id);
    }
  });

  it('prioritizes less-trained muscles from the last 7 days when selecting standing blocks', () => {
    const heavyQuadsLogs: WorkoutSetLog[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `q-${idx}`,
      clientToken: `tok-${idx}`,
      timestampIso: '2026-12-20T10:00:00.000Z',
      dateKey: '2026-12-20',
      exerciseId: 'goblet_squat',
      loadMode: 'bb_total',
      enteredWeightKg: 12,
      reps: 12,
      volumeKg: 144,
      estimated1RM: 16.8,
      setType: 'working',
    }));
    const workout = generateCircuitWorkout({
      focus: 'lower',
      equipment: 'dumbbells',
      durationMin: 20,
      plan: basePlan,
      logs: heavyQuadsLogs,
      referenceDateKey: '2026-12-21',
      seed: 1,
    });
    const firstId = workout.queueItems[0].exercise.id;
    expect(firstId).not.toBe('goblet_squat');
  });

  it('replays a saved Oliver Sjostrom source template when sourceTemplateId is provided', () => {
    const workout = generateCircuitWorkout({
      focus: 'full_body',
      equipment: 'dumbbells',
      durationMin: 60,
      sourceTemplateId: 'oliver_60m_db',
      plan: basePlan,
      logs: [],
      referenceDateKey: '2026-12-21',
    });
    expect(workout.workSec).toBe(40);
    expect(workout.restSec).toBe(20);
    expect(workout.blocks.length).toBeGreaterThanOrEqual(6);
    expect(workout.waterBreakAfterIndex).not.toBeNull();
  });

  it('filters out knee-stress moves when avoidJointStress includes knee', () => {
    const workout = generateCircuitWorkout({
      focus: 'full_body',
      equipment: 'dumbbells',
      durationMin: 30,
      avoidJointStress: ['knee'],
      plan: basePlan,
      logs: [],
      referenceDateKey: '2026-12-21',
      seed: 4,
    });
    expect(workout.queueItems.length).toBeGreaterThan(0);
    const ids = new Set(workout.queueItems.map((i) => i.exercise.id));
    for (const stressed of ['goblet_squat', 'bodyweight_squat', 'bw_jump_squat', 'curtsy_lunge', 'db_lunge']) {
      expect(ids.has(stressed), `Expected ${stressed} to be excluded for knee-friendly mode`).toBe(false);
    }
  });

  it('swaps a single move in place while preserving cameraZone grouping and updates saved preset materialization', () => {
    const workout = generateCircuitWorkout({
      focus: 'full_body',
      equipment: 'dumbbells',
      durationMin: 30,
      plan: basePlan,
      logs: [],
      referenceDateKey: '2026-12-29',
      seed: 1,
    });
    const targetBlock = workout.blocks[0];
    const oldId = targetBlock.exerciseIds[0];
    const swapped = swapCircuitExercise(workout, targetBlock.id, 0, basePlan);
    const newId = swapped.blocks[0].exerciseIds[0];
    expect(newId).not.toBe(oldId);
    expect(swapped.blocks[0].cameraZone).toBe(targetBlock.cameraZone);
    expect(swapped.queueItems.length).toBeGreaterThan(0);

    const preset = {
      id: 'fav_1',
      title: 'My Custom Circuit',
      focus: swapped.focus,
      equipment: swapped.equipment,
      durationMin: swapped.durationMin,
      workSec: swapped.workSec,
      restSec: swapped.restSec,
      blocks: swapped.blocks,
      createdAtIso: '2026-12-29T15:00:00.000Z',
    };
    const loaded = materializeSavedCircuit(preset, basePlan);
    expect(loaded.title).toBe('My Custom Circuit');
    expect(loaded.blocks[0].exerciseIds[0]).toBe(newId);
  });
});
