import { ALL_CURATED_EXERCISES } from '../data/circuitMoves';
import {
  CIRCUIT_POOL,
  CIRCUIT_SOURCE_TEMPLATES,
  getCircuitExerciseById,
  getCircuitMoveMeta,
  type CameraZone,
  type CircuitRole,
  type JointStressTag,
} from '../data/circuitPool';
import { pickWarmupAndCooldown, type RoutineFocus, type RoutineStep } from '../data/routines';
import type { PlanState, SavedCircuitPreset, WorkoutSetLog } from '../types/domain';
import { computeMuscleAnalytics } from './muscleAnalytics';
import { resolveMuscleRoles } from './muscleRegions';
import { createDefaultPlanState, type ResolvedPlanExercise } from './planEngine';
import { summarizePlannedMuscles, type PlannedMuscleSummary } from './plannedMuscles';

export type CircuitFocus = 'full_body' | 'hiit' | 'upper' | 'lower' | 'core';
export type CircuitEquipmentMode = 'none' | 'dumbbells' | 'all_owned';
export type CircuitDurationMin = 20 | 30 | 45 | 60;

export interface CircuitGeneratorInput {
  focus: CircuitFocus;
  equipment: CircuitEquipmentMode;
  durationMin: CircuitDurationMin;
  sourceTemplateId?: string | null;
  plan: Pick<PlanState, 'ownedToolIds' | 'excludedExerciseIds'>;
  logs: WorkoutSetLog[];
  referenceDateKey: string;
  seed?: number;
  avoidJointStress?: JointStressTag[];
}

export interface GeneratedCircuitBlock {
  id: string;
  label: string;
  role: CircuitRole;
  cameraZone: CameraZone;
  rounds: number;
  exerciseIds: string[];
}

export interface GeneratedCircuitWorkout {
  id: string;
  title: string;
  focus: CircuitFocus;
  equipment: CircuitEquipmentMode;
  durationMin: number;
  workSec: number;
  restSec: number;
  warmUp: RoutineStep[];
  blocks: GeneratedCircuitBlock[];
  waterBreakAfterIndex: number | null;
  queueItems: ResolvedPlanExercise[];
  blockLabelsByIndex: string[];
  cameraZonesByIndex: CameraZone[];
  cooldown: RoutineStep[];
  muscleSummary: PlannedMuscleSummary;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function allowEquipment(requiredToolIds: string[], mode: CircuitEquipmentMode, owned: Set<string>): boolean {
  if (mode === 'none') return requiredToolIds.length === 0;
  if (mode === 'dumbbells') return requiredToolIds.every((id) => id === 'adjustable_dumbbells');
  return requiredToolIds.every((id) => owned.has(id));
}

function routineFocusFor(focus: CircuitFocus): RoutineFocus {
  if (focus === 'hiit') return 'cardio_hiit';
  if (focus === 'upper') return 'upper';
  if (focus === 'lower') return 'lower';
  return 'full_body';
}

function focusLabel(focus: CircuitFocus): string {
  switch (focus) {
    case 'full_body': return 'Full Body';
    case 'hiit': return 'Extreme HIIT';
    case 'upper': return 'Upper Body';
    case 'lower': return 'Lower Body';
    case 'core': return 'Core';
  }
}

interface BlockSpec {
  label: string;
  role: CircuitRole;
  zone: 'standing' | 'floor';
  count: number;
  rounds: number;
}

function getBlockSpecs(focus: CircuitFocus, durationMin: CircuitDurationMin): BlockSpec[] {
  const twoRounds = durationMin >= 30;
  const rounds = twoRounds ? 2 : 1;

  if (focus === 'hiit') {
    if (durationMin === 20) {
      return [
        { label: 'Circuit 1 · Lower Body', role: 'lower', zone: 'standing', count: 3, rounds: 1 },
        { label: 'Circuit 2 · Cardio', role: 'cardio', zone: 'standing', count: 3, rounds: 2 },
        { label: 'Circuit 3 · Core', role: 'core', zone: 'floor', count: 3, rounds: 1 },
      ];
    }
    return [
      { label: 'Circuit 1 · Lower Body', role: 'lower', zone: 'standing', count: 3, rounds },
      { label: 'Circuit 2 · Cardio', role: 'cardio', zone: 'standing', count: durationMin >= 45 ? 4 : 3, rounds },
      { label: 'Circuit 3 · Upper Body', role: 'upper', zone: 'floor', count: 3, rounds: durationMin >= 45 ? 2 : 1 },
      { label: 'Circuit 4 · Core', role: 'core', zone: 'floor', count: durationMin >= 45 ? 4 : 3, rounds: durationMin >= 60 ? 2 : 1 },
      ...(durationMin >= 30
        ? [{ label: 'Finisher', role: 'finisher' as const, zone: 'floor' as const, count: 2, rounds: 1 }]
        : []),
    ];
  }

  if (focus === 'upper') {
    return [
      { label: 'Circuit 1 · Standing Upper', role: 'upper', zone: 'standing', count: 3, rounds },
      ...(durationMin >= 45
        ? [{ label: 'Circuit 2 · Power & Conditioning', role: 'functional' as const, zone: 'standing' as const, count: 2, rounds: 2 }]
        : []),
      { label: 'Circuit 3 · Floor Push & Press', role: 'upper', zone: 'floor', count: 3, rounds },
      ...(durationMin >= 30
        ? [{ label: 'Core Finisher', role: 'core' as const, zone: 'floor' as const, count: durationMin >= 60 ? 4 : 2, rounds: 1 }]
        : []),
    ];
  }

  if (focus === 'lower') {
    return [
      { label: 'Circuit 1 · Quads & Glutes', role: 'lower', zone: 'standing', count: 3, rounds },
      { label: 'Circuit 2 · Posterior & Power', role: 'lower', zone: 'standing', count: durationMin >= 45 ? 3 : 2, rounds },
      { label: 'Circuit 3 · Glutes & Core', role: 'core', zone: 'floor', count: durationMin >= 30 ? 3 : 2, rounds: durationMin >= 60 ? 2 : 1 },
    ];
  }

  if (focus === 'core') {
    return [
      { label: 'Circuit 1 · Core Stability', role: 'core', zone: 'floor', count: 3, rounds },
      { label: 'Circuit 2 · Core Burn', role: 'core', zone: 'floor', count: durationMin >= 30 ? 3 : 2, rounds: durationMin >= 45 ? 2 : 1 },
    ];
  }

  // Full Body default
  if (durationMin === 20) {
    return [
      { label: 'Circuit 1 · Lower Body', role: 'lower', zone: 'standing', count: 3, rounds: 1 },
      { label: 'Circuit 2 · Upper & Power', role: 'upper', zone: 'standing', count: 3, rounds: 1 },
      { label: 'Circuit 3 · Floor & Core', role: 'core', zone: 'floor', count: 3, rounds: 1 },
    ];
  }
  if (durationMin === 30) {
    return [
      { label: 'Circuit 1 · Lower Body', role: 'lower', zone: 'standing', count: 2, rounds: 2 },
      { label: 'Circuit 2 · Upper & Functional', role: 'upper', zone: 'standing', count: 2, rounds: 2 },
      { label: 'Circuit 3 · Floor Upper & Glutes', role: 'upper', zone: 'floor', count: 2, rounds: 2 },
      { label: 'Circuit 4 · Core', role: 'core', zone: 'floor', count: 3, rounds: 1 },
    ];
  }
  if (durationMin === 45) {
    return [
      { label: 'Circuit 1 · Lower Body', role: 'lower', zone: 'standing', count: 3, rounds: 2 },
      { label: 'Circuit 2 · Upper Body', role: 'upper', zone: 'standing', count: 3, rounds: 2 },
      { label: 'Circuit 3 · Functional Power', role: 'functional', zone: 'standing', count: 2, rounds: 2 },
      { label: 'Circuit 4 · Floor Push & Glutes', role: 'upper', zone: 'floor', count: 2, rounds: 2 },
      { label: 'Circuit 5 · Core', role: 'core', zone: 'floor', count: 3, rounds: 1 },
      { label: 'Finisher', role: 'finisher', zone: 'floor', count: 2, rounds: 1 },
    ];
  }
  return [
    { label: 'Circuit 1 · Quads & Hamstrings', role: 'lower', zone: 'standing', count: 3, rounds: 2 },
    { label: 'Circuit 2 · Upper Body', role: 'upper', zone: 'standing', count: 3, rounds: 2 },
    { label: 'Circuit 3 · Functional Strength', role: 'functional', zone: 'standing', count: 2, rounds: 2 },
    { label: 'Circuit 4 · Cardio Power', role: 'cardio', zone: 'standing', count: 2, rounds: 2 },
    { label: 'Circuit 5 · Floor Chest & Glutes', role: 'upper', zone: 'floor', count: 3, rounds: 2 },
    { label: 'Circuit 6 · Core', role: 'core', zone: 'floor', count: 3, rounds: 2 },
    { label: 'Finisher', role: 'finisher', zone: 'floor', count: 2, rounds: 1 },
  ];
}

function flattenBlocks(
  blocks: GeneratedCircuitBlock[],
  workSec: number,
  restSec: number,
): {
  queueItems: ResolvedPlanExercise[];
  blockLabelsByIndex: string[];
  cameraZonesByIndex: CameraZone[];
  waterBreakAfterIndex: number | null;
} {
  // Always keep non-floor blocks before floor blocks so phone tilts at most once.
  const orderedBlocks = [
    ...blocks.filter((b) => b.cameraZone !== 'floor'),
    ...blocks.filter((b) => b.cameraZone === 'floor'),
  ];

  const queueItems: ResolvedPlanExercise[] = [];
  const blockLabelsByIndex: string[] = [];
  const cameraZonesByIndex: CameraZone[] = [];

  for (const block of orderedBlocks) {
    if (block.exerciseIds.length === 0) continue;
    for (let r = 0; r < block.rounds; r++) {
      for (const id of block.exerciseIds) {
        const ex = getCircuitExerciseById(id);
        const meta = getCircuitMoveMeta(id);
        if (!ex || !meta) continue;
        // Skip accidental adjacent duplicate IDs (e.g., 1-exercise multi-round after exclusions).
        const prev = queueItems[queueItems.length - 1];
        if (prev && prev.exercise.id === ex.id) continue;

        queueItems.push({
          originalId: ex.id,
          exercise: ex,
          targetSets: 1,
          targetReps: 0,
          workSeconds: workSec,
          restSeconds: restSec,
          swappedReason: null,
          progressionTip: null,
        });
        blockLabelsByIndex.push(
          block.rounds > 1 ? `${block.label} · R${r + 1}/${block.rounds}` : block.label,
        );
        cameraZonesByIndex.push(meta.cameraZone === 'floor' ? 'floor' : 'standing');
      }
    }
  }

  const firstFloorIndex = cameraZonesByIndex.findIndex((z) => z === 'floor');
  const waterBreakAfterIndex =
    firstFloorIndex > 0 && firstFloorIndex < cameraZonesByIndex.length
      ? firstFloorIndex - 1
      : null;

  return { queueItems, blockLabelsByIndex, cameraZonesByIndex, waterBreakAfterIndex };
}

export function generateCircuitWorkout(input: CircuitGeneratorInput): GeneratedCircuitWorkout {
  const excluded = new Set(input.plan.excludedExerciseIds);
  const owned = new Set(input.plan.ownedToolIds);
  const rand = mulberry32(input.seed ?? 1);

  const tpl = input.sourceTemplateId
    ? CIRCUIT_SOURCE_TEMPLATES.find((t) => t.id === input.sourceTemplateId)
    : undefined;

  const routineBase = pickWarmupAndCooldown(
    routineFocusFor(tpl ? (tpl.equipment === 'none' ? 'hiit' : 'full_body') : input.focus),
  );
  const warmupCount = input.durationMin === 20 ? 2 : input.durationMin === 30 ? 3 : 4;
  const cooldownCount = input.durationMin === 20 ? 2 : 3;
  const warmUp = routineBase.warmUp.slice(0, warmupCount);
  const cooldown = routineBase.cooldown.slice(0, cooldownCount);

  if (tpl) {
    const blocks: GeneratedCircuitBlock[] = tpl.blocks
      .map((block, idx) => ({
        id: `${tpl.id}_b${idx}`,
        label: block.label,
        role: block.role,
        cameraZone: block.cameraZone,
        rounds: block.rounds,
        exerciseIds: block.exerciseIds.filter((id) => !excluded.has(id) && Boolean(getCircuitExerciseById(id))),
      }))
      .filter((block) => block.exerciseIds.length > 0);

    const flat = flattenBlocks(blocks, tpl.workSec, tpl.restSec);
    return {
      id: `${tpl.id}_${input.referenceDateKey}`,
      title: tpl.title,
      focus: tpl.equipment === 'none' ? 'hiit' : 'full_body',
      equipment: tpl.equipment,
      durationMin: tpl.durationMin,
      workSec: tpl.workSec,
      restSec: tpl.restSec,
      warmUp,
      blocks,
      waterBreakAfterIndex: flat.waterBreakAfterIndex,
      queueItems: flat.queueItems,
      blockLabelsByIndex: flat.blockLabelsByIndex,
      cameraZonesByIndex: flat.cameraZonesByIndex,
      cooldown,
      muscleSummary: summarizePlannedMuscles(flat.queueItems),
    };
  }

  const workSec = input.focus === 'hiit' ? 45 : 40;
  const restSec = input.focus === 'hiit' ? 15 : 20;

  const weeklyMuscles = computeMuscleAnalytics({
    filter: { scope: 'weekly' },
    nowDateKey: input.referenceDateKey,
    logs: input.logs,
    exercises: ALL_CURATED_EXERCISES,
    plan: { ...createDefaultPlanState(), ...input.plan },
  });
  const exposureByRegion = new Map<string, number>(
    weeklyMuscles.sortedRegions.map((r) => [r.region, r.workingExposure]),
  );

  const avoidStress = new Set<JointStressTag>(input.avoidJointStress ?? []);
  const jointFilteredPool = CIRCUIT_POOL.filter((meta) => {
    if (excluded.has(meta.exerciseId)) return false;
    const ex = getCircuitExerciseById(meta.exerciseId);
    if (!ex) return false;
    if (!allowEquipment(ex.requiredToolIds, input.equipment, owned)) return false;
    if (avoidStress.size > 0 && meta.jointStress?.some((tag) => avoidStress.has(tag))) return false;
    return true;
  });

  // Only fall back to ignoring jointStress if filtering eliminated every single move.
  const eligiblePool =
    jointFilteredPool.length > 0
      ? jointFilteredPool
      : CIRCUIT_POOL.filter((meta) => {
          if (excluded.has(meta.exerciseId)) return false;
          const ex = getCircuitExerciseById(meta.exerciseId);
          if (!ex) return false;
          return allowEquipment(ex.requiredToolIds, input.equipment, owned);
        });

  const usedIds = new Set<string>();
  const scoreMove = (exerciseId: string): number => {
    const ex = getCircuitExerciseById(exerciseId);
    if (!ex) return Number.POSITIVE_INFINITY;
    const { primary } = resolveMuscleRoles(ex);
    const avgExposure =
      primary.length > 0
        ? primary.reduce((sum, r) => sum + (exposureByRegion.get(r) ?? 0), 0) / primary.length
        : 0;
    const reusedPenalty = usedIds.has(exerciseId) ? 5 : 0;
    return avgExposure + reusedPenalty + rand() * 0.75;
  };

  const specs = getBlockSpecs(input.focus, input.durationMin);
  const blocks: GeneratedCircuitBlock[] = [];

  specs.forEach((spec, idx) => {
    const zoneMatch = (zone: CameraZone) =>
      spec.zone === 'floor' ? zone === 'floor' : zone !== 'floor';

    const exact = eligiblePool.filter((m) => m.circuitRole === spec.role && zoneMatch(m.cameraZone));
    const zoneFallback = eligiblePool.filter((m) => zoneMatch(m.cameraZone));
    const anyZoneRole =
      spec.role === 'upper' || spec.role === 'lower' || spec.role === 'functional'
        ? eligiblePool.filter((m) => m.circuitRole === spec.role && m.cameraZone === (spec.zone === 'floor' ? 'floor' : 'standing'))
        : [];

    const candidateMap = new Map<string, number>();
    for (const m of exact) candidateMap.set(m.exerciseId, scoreMove(m.exerciseId));
    if (candidateMap.size < spec.count) {
      for (const m of anyZoneRole) {
        if (!candidateMap.has(m.exerciseId)) candidateMap.set(m.exerciseId, scoreMove(m.exerciseId) + 1);
      }
    }
    if (candidateMap.size < spec.count) {
      for (const m of zoneFallback) {
        if (!candidateMap.has(m.exerciseId)) candidateMap.set(m.exerciseId, scoreMove(m.exerciseId) + 2.5);
      }
    }

    const picked = [...candidateMap.entries()]
      .sort((a, b) => a[1] - b[1])
      .slice(0, spec.count)
      .map(([id]) => id);

    // If strict standing/floor had zero eligible items, do NOT pull across zones — omit the block cleanly.
    if (picked.length === 0) return;

    for (const id of picked) usedIds.add(id);
    blocks.push({
      id: `mix_${input.focus}_b${idx}`,
      label: spec.label,
      role: spec.role,
      cameraZone: spec.zone,
      rounds: spec.rounds,
      exerciseIds: picked,
    });
  });

  // Fallback if every role-filtered block came up empty (e.g. heavy exclusions)
  if (blocks.length === 0 && eligiblePool.length > 0) {
    const standing = eligiblePool.filter((m) => m.cameraZone !== 'floor').map((m) => m.exerciseId);
    const floor = eligiblePool.filter((m) => m.cameraZone === 'floor').map((m) => m.exerciseId);
    if (standing.length > 0) {
      blocks.push({ id: 'mix_fallback_s', label: 'Standing Circuit', role: 'functional', cameraZone: 'standing', rounds: 1, exerciseIds: standing.slice(0, 4) });
    }
    if (floor.length > 0) {
      blocks.push({ id: 'mix_fallback_f', label: 'Floor Circuit', role: 'core', cameraZone: 'floor', rounds: 1, exerciseIds: floor.slice(0, 4) });
    }
  }

  const flat = flattenBlocks(blocks, workSec, restSec);
  const gearLabel =
    input.equipment === 'none' ? 'No Gear' : input.equipment === 'dumbbells' ? 'Dumbbells' : 'My Gear';

  return {
    id: `circuit_${input.focus}_${input.equipment}_${input.durationMin}_${input.seed ?? 1}`,
    title: `${focusLabel(input.focus)} · ${gearLabel} · ${input.durationMin}m`,
    focus: input.focus,
    equipment: input.equipment,
    durationMin: input.durationMin,
    workSec,
    restSec,
    warmUp,
    blocks,
    waterBreakAfterIndex: flat.waterBreakAfterIndex,
    queueItems: flat.queueItems,
    blockLabelsByIndex: flat.blockLabelsByIndex,
    cameraZonesByIndex: flat.cameraZonesByIndex,
    cooldown,
    muscleSummary: summarizePlannedMuscles(flat.queueItems),
  };
}

/**
 * Swap a single exercise inside a block with another eligible pool move in the
 * same cameraZone so standing/floor grouping and Water Break placement stay intact.
 */
export function swapCircuitExercise(
  workout: GeneratedCircuitWorkout,
  blockId: string,
  exerciseIndex: number,
  plan: Pick<PlanState, 'ownedToolIds' | 'excludedExerciseIds'>,
  avoidJointStress: JointStressTag[] = [],
): GeneratedCircuitWorkout {
  const block = workout.blocks.find((b) => b.id === blockId);
  if (!block || exerciseIndex < 0 || exerciseIndex >= block.exerciseIds.length) return workout;

  const currentId = block.exerciseIds[exerciseIndex];
  const owned = new Set(plan.ownedToolIds);
  const excluded = new Set(plan.excludedExerciseIds);
  const avoid = new Set(avoidJointStress);
  const inBlock = new Set(block.exerciseIds);
  const usedAnywhere = new Set(workout.blocks.flatMap((b) => b.exerciseIds));

  const zoneMatch = (zone: CameraZone) =>
    block.cameraZone === 'floor' ? zone === 'floor' : zone !== 'floor';

  const candidates = CIRCUIT_POOL.filter((meta) => {
    if (meta.exerciseId === currentId || inBlock.has(meta.exerciseId)) return false;
    if (excluded.has(meta.exerciseId)) return false;
    if (avoid.size > 0 && meta.jointStress?.some((tag) => avoid.has(tag))) return false;
    if (!zoneMatch(meta.cameraZone)) return false;
    const ex = getCircuitExerciseById(meta.exerciseId);
    if (!ex) return false;
    return allowEquipment(ex.requiredToolIds, workout.equipment, owned);
  });

  if (candidates.length === 0) return workout;

  // Prefer matching role & not already used in another block
  const ranked = [...candidates].sort((a, b) => {
    const aRole = a.circuitRole === block.role ? 0 : 1;
    const bRole = b.circuitRole === block.role ? 0 : 1;
    const aUsed = usedAnywhere.has(a.exerciseId) ? 1 : 0;
    const bUsed = usedAnywhere.has(b.exerciseId) ? 1 : 0;
    return aRole - bRole || aUsed - bUsed || a.exerciseId.localeCompare(b.exerciseId);
  });

  const replacementId = ranked[0].exerciseId;
  const nextBlocks = workout.blocks.map((b) =>
    b.id !== blockId
      ? b
      : {
          ...b,
          exerciseIds: b.exerciseIds.map((id, idx) => (idx === exerciseIndex ? replacementId : id)),
        },
  );
  const flat = flattenBlocks(nextBlocks, workout.workSec, workout.restSec);
  return {
    ...workout,
    blocks: nextBlocks,
    waterBreakAfterIndex: flat.waterBreakAfterIndex,
    queueItems: flat.queueItems,
    blockLabelsByIndex: flat.blockLabelsByIndex,
    cameraZonesByIndex: flat.cameraZonesByIndex,
    muscleSummary: summarizePlannedMuscles(flat.queueItems),
  };
}

/** Rebuild a runnable workout from a user's saved favorite circuit preset. */
export function materializeSavedCircuit(
  preset: SavedCircuitPreset,
  plan: Pick<PlanState, 'excludedExerciseIds'>,
): GeneratedCircuitWorkout {
  const excluded = new Set(plan.excludedExerciseIds);
  const routineBase = pickWarmupAndCooldown(routineFocusFor(preset.focus));
  const warmupCount = preset.durationMin <= 20 ? 2 : preset.durationMin <= 30 ? 3 : 4;
  const cooldownCount = preset.durationMin <= 20 ? 2 : 3;

  const blocks: GeneratedCircuitBlock[] = preset.blocks
    .map((block) => ({
      id: block.id,
      label: block.label,
      role: block.role as CircuitRole,
      cameraZone: block.cameraZone,
      rounds: block.rounds,
      exerciseIds: block.exerciseIds.filter(
        (id) => !excluded.has(id) && Boolean(getCircuitExerciseById(id)),
      ),
    }))
    .filter((b) => b.exerciseIds.length > 0);

  const flat = flattenBlocks(blocks, preset.workSec, preset.restSec);
  return {
    id: preset.id,
    title: preset.title,
    focus: preset.focus,
    equipment: preset.equipment,
    durationMin: preset.durationMin,
    workSec: preset.workSec,
    restSec: preset.restSec,
    warmUp: routineBase.warmUp.slice(0, warmupCount),
    blocks,
    waterBreakAfterIndex: flat.waterBreakAfterIndex,
    queueItems: flat.queueItems,
    blockLabelsByIndex: flat.blockLabelsByIndex,
    cameraZonesByIndex: flat.cameraZonesByIndex,
    cooldown: routineBase.cooldown.slice(0, cooldownCount),
    muscleSummary: summarizePlannedMuscles(flat.queueItems),
  };
}
