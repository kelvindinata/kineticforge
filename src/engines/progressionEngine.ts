import type { ExerciseDefinition } from '../data/exercises';
import type { PlanState, WorkoutSetLog } from '../types/domain';
import type { WorkoutSessionRecord } from '../types/telemetry';
import type {
  AchievementBadge,
  GoalTargetSnapshot,
  LevelProgress,
  ProgressionState,
  ProgressionSummary,
  RecoverySessionLog,
  XpLedgerEntry,
} from '../types/progression';
import { getIsoWeekBounds } from './muscleAnalytics';
import { recomputeExercisePRMap } from './workoutPlanner';

export const XP_RULE_VERSION = 1;

export const XP_VALUES = {
  workingSet: 5,
  dailyWorkingSetCap: 16,
  workoutCompleted: 50,
  minWorkingSetsForWorkout: 2,
  personalRecord: 20,
  dailyGoal: 15,
  weeklyGoal: 50,
  recoverySession: 15,
} as const;

export const PROGRESSION_DISCLOSURE =
  'XP and levels reflect application engagement and training consistency — not objectively measured physical strength, hypertrophy, or fitness. Form scores stay independent from level.';

function localTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function xpRequiredForLevel(level: number): number {
  const L = Math.max(1, Math.floor(level));
  return 25 * (L - 1) * (L + 4);
}

export function resolveLevelFromXp(totalXp: number): LevelProgress {
  const xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (xp >= xpRequiredForLevel(level + 1) && level < 999) {
    level += 1;
  }
  const currentLevelXp = xpRequiredForLevel(level);
  const nextLevelXp = xpRequiredForLevel(level + 1);
  const xpIntoLevel = xp - currentLevelXp;
  const span = Math.max(1, nextLevelXp - currentLevelXp);
  const xpToNextLevel = Math.max(0, nextLevelXp - xp);
  const progressPct = Math.min(100, Math.round((xpIntoLevel / span) * 1000) / 10);

  return {
    level,
    totalXp: xp,
    currentLevelXp,
    nextLevelXp,
    xpIntoLevel,
    xpToNextLevel,
    progressPct,
  };
}

export function createDefaultProgressionState(
  effectiveFromDateKey = '1970-01-01',
  nowIso = '2026-01-01T00:00:00.000Z',
): ProgressionState {
  return {
    xpRuleVersion: XP_RULE_VERSION,
    goalSnapshots: [
      {
        effectiveFromDateKey,
        dailyWorkingSetsTarget: 4,
        weeklyWorkoutDaysTarget: 3,
        updatedAtIso: nowIso,
      },
    ],
    recoverySessions: [],
    updatedAtIso: nowIso,
    revision: 1,
  };
}

export function resolveGoalTargetsForDate(
  snapshots: GoalTargetSnapshot[],
  dateKey: string,
): GoalTargetSnapshot {
  if (snapshots.length === 0) {
    return createDefaultProgressionState().goalSnapshots[0];
  }
  const sorted = [...snapshots].sort((a, b) =>
    a.effectiveFromDateKey.localeCompare(b.effectiveFromDateKey),
  );
  let active = sorted[0];
  for (const snap of sorted) {
    if (snap.effectiveFromDateKey <= dateKey) {
      active = snap;
    } else {
      break;
    }
  }
  return active;
}

export function upsertGoalSnapshot(
  snapshots: GoalTargetSnapshot[],
  effectiveFromDateKey: string,
  targets: { dailyWorkingSetsTarget: number; weeklyWorkoutDaysTarget: number },
  nowIso: string,
): GoalTargetSnapshot[] {
  const dailyWorkingSetsTarget = Math.max(1, Math.min(30, Math.round(targets.dailyWorkingSetsTarget)));
  const weeklyWorkoutDaysTarget = Math.max(1, Math.min(7, Math.round(targets.weeklyWorkoutDaysTarget)));

  const nextEntry: GoalTargetSnapshot = {
    effectiveFromDateKey,
    dailyWorkingSetsTarget,
    weeklyWorkoutDaysTarget,
    updatedAtIso: nowIso,
  };

  const filtered = snapshots.filter((s) => s.effectiveFromDateKey !== effectiveFromDateKey);
  return [...filtered, nextEntry].sort((a, b) =>
    a.effectiveFromDateKey.localeCompare(b.effectiveFromDateKey),
  );
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const ms = Date.UTC(y || 1970, (m || 1) - 1, d || 1) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export interface ComputeProgressionInput {
  logs: WorkoutSetLog[];
  sessions?: WorkoutSessionRecord[];
  recoverySessions?: RecoverySessionLog[];
  progression?: ProgressionState;
  exercises: ExerciseDefinition[];
  plan: PlanState;
  nowDateKey?: string;
}

/**
 * Deterministically recomputes global XP, level, auditable ledger, streaks, and achievements
 * directly from persisted workout logs, historical goal snapshots, and recovery sessions.
 */
export function computeProgressionSummary(
  input: ComputeProgressionInput,
): ProgressionSummary {
  const nowDateKey = input.nowDateKey ?? localTodayKey();
  const progression = input.progression ?? createDefaultProgressionState();
  const snapshots =
    progression.goalSnapshots.length > 0
      ? progression.goalSnapshots
      : createDefaultProgressionState().goalSnapshots;
  const recoveryList = input.recoverySessions ?? progression.recoverySessions ?? [];
  const exerciseMap = new Map(input.exercises.map((e) => [e.id, e]));

  const workingLogs = [...input.logs]
    .filter((l) => !l.deletedAtIso && l.setType !== 'warmup')
    .sort((a, b) => Date.parse(a.timestampIso) - Date.parse(b.timestampIso));

  const ledger: XpLedgerEntry[] = [];

  // Group working sets by local calendar dateKey
  const setsByDate = new Map<string, WorkoutSetLog[]>();
  for (const log of workingLogs) {
    const arr = setsByDate.get(log.dateKey) ?? [];
    arr.push(log);
    setsByDate.set(log.dateKey, arr);
  }

  // Track chronological PRs cleanly with 1 PR XP award per (exerciseId, dateKey)
  const logsByExercise = new Map<string, WorkoutSetLog[]>();
  const prAwardedExDate = new Set<string>();
  const uniquePrExercises = new Set<string>();

  for (const log of workingLogs) {
    const prior = logsByExercise.get(log.exerciseId) ?? [];
    const next = [...prior, log];
    logsByExercise.set(log.exerciseId, next);
    const prMap = recomputeExercisePRMap(next)[log.exerciseId];
    if (prMap?.prSetIds.has(log.id)) {
      uniquePrExercises.add(log.exerciseId);
      const prKey = `${log.exerciseId}:${log.dateKey}`;
      if (!prAwardedExDate.has(prKey)) {
        prAwardedExDate.add(prKey);
        const exName = exerciseMap.get(log.exerciseId)?.name ?? log.exerciseId;
        ledger.push({
          id: `xp:pr:${prKey}`,
          dateKey: log.dateKey,
          category: 'personal_record',
          xp: XP_VALUES.personalRecord,
          label: `Personal Record · ${exName}`,
          detail: 'First daily PR milestone (+20 XP)',
        });
      }
    }
  }

  // Daily awards: working sets (capped), completed workout (>=2 working sets), daily goal
  let totalValidWorkouts = 0;
  const datesWithTraining = new Set<string>();
  const datesByWeek = new Map<string, Set<string>>();

  const sortedDates = Array.from(setsByDate.keys()).sort();
  for (const dateKey of sortedDates) {
    const daySets = setsByDate.get(dateKey)!;
    const count = daySets.length;
    if (count > 0) {
      datesWithTraining.add(dateKey);
      const { startKey } = getIsoWeekBounds(dateKey);
      const weekDates = datesByWeek.get(startKey) ?? new Set<string>();
      weekDates.add(dateKey);
      datesByWeek.set(startKey, weekDates);
    }

    const cappedCount = Math.min(XP_VALUES.dailyWorkingSetCap, count);
    const setXp = cappedCount * XP_VALUES.workingSet;
    ledger.push({
      id: `xp:sets:${dateKey}`,
      dateKey,
      category: 'working_set',
      xp: setXp,
      label: `Working Sets (${count}${count > XP_VALUES.dailyWorkingSetCap ? ', capped at 16' : ''})`,
      detail: `${cappedCount} × ${XP_VALUES.workingSet} XP`,
    });

    if (count >= XP_VALUES.minWorkingSetsForWorkout) {
      totalValidWorkouts += 1;
      ledger.push({
        id: `xp:workout:${dateKey}`,
        dateKey,
        category: 'workout_completed',
        xp: XP_VALUES.workoutCompleted,
        label: 'Workout Completed',
        detail: `${count} working sets logged (+${XP_VALUES.workoutCompleted} XP)`,
      });
    }

    const dayGoal = resolveGoalTargetsForDate(snapshots, dateKey);
    if (count >= dayGoal.dailyWorkingSetsTarget) {
      ledger.push({
        id: `xp:daily_goal:${dateKey}`,
        dateKey,
        category: 'daily_goal',
        xp: XP_VALUES.dailyGoal,
        label: 'Daily Training Goal Met',
        detail: `${count}/${dayGoal.dailyWorkingSetsTarget} working sets (+${XP_VALUES.dailyGoal} XP)`,
      });
    }
  }

  // Weekly goal XP (ISO Monday..Sunday weeks)
  const completedWeeks = new Set<string>();
  for (const [weekStartKey, daysSet] of Array.from(datesByWeek.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const weekEndKey = addDaysToDateKey(weekStartKey, 6);
    // Snapshot effective by end of week governs that week's target
    const weekGoal = resolveGoalTargetsForDate(snapshots, weekEndKey);
    if (daysSet.size >= weekGoal.weeklyWorkoutDaysTarget) {
      completedWeeks.add(weekStartKey);
      ledger.push({
        id: `xp:weekly_goal:${weekStartKey}`,
        dateKey: weekStartKey,
        category: 'weekly_goal',
        xp: XP_VALUES.weeklyGoal,
        label: `Weekly Consistency Goal (${weekStartKey})`,
        detail: `${daysSet.size}/${weekGoal.weeklyWorkoutDaysTarget} training days (+${XP_VALUES.weeklyGoal} XP)`,
      });
    }
  }

  // Optional recovery sessions (max 1/day)
  const recoveryByDate = new Map<string, RecoverySessionLog>();
  for (const rec of recoveryList) {
    if (!recoveryByDate.has(rec.dateKey)) {
      recoveryByDate.set(rec.dateKey, rec);
    }
  }
  for (const [dateKey, rec] of Array.from(recoveryByDate.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    ledger.push({
      id: `xp:recovery:${dateKey}`,
      dateKey,
      category: 'recovery_session',
      xp: XP_VALUES.recoverySession,
      label: 'Recovery & Mobility Session',
      detail: `${rec.kind} completed (+${XP_VALUES.recoverySession} XP)`,
    });
  }

  const totalXp = ledger.reduce((sum, entry) => sum + entry.xp, 0);
  const levelProgress = resolveLevelFromXp(totalXp);

  // Rest-day-friendly weekly streak ending on current or immediately previous ISO week
  const { startKey: currentWeekStart } = getIsoWeekBounds(nowDateKey);
  const prevWeekStart = addDaysToDateKey(currentWeekStart, -7);
  let cursorWeek = completedWeeks.has(currentWeekStart)
    ? currentWeekStart
    : completedWeeks.has(prevWeekStart)
      ? prevWeekStart
      : null;
  let currentWeeklyStreak = 0;
  while (cursorWeek && completedWeeks.has(cursorWeek)) {
    currentWeeklyStreak += 1;
    cursorWeek = addDaysToDateKey(cursorWeek, -7);
  }

  const todayWorkingSets = setsByDate.get(nowDateKey)?.length ?? 0;
  const todayGoalTargets = resolveGoalTargetsForDate(snapshots, nowDateKey);
  const { startKey: thisWeekStart, endKey: thisWeekEnd } = getIsoWeekBounds(nowDateKey);
  const thisWeekTrainingDays = datesByWeek.get(thisWeekStart)?.size ?? 0;
  const thisWeekGoalTargets = resolveGoalTargetsForDate(snapshots, thisWeekEnd);

  const totalWorkingSets = workingLogs.length;

  const achievements: AchievementBadge[] = [
    {
      id: 'first_workout',
      title: 'First Complete Session',
      description: 'Log at least 2 working sets in a single day.',
      unlocked: totalValidWorkouts >= 1,
      progressLabel: `${Math.min(1, totalValidWorkouts)}/1 sessions`,
    },
    {
      id: 'consistent_weeks',
      title: 'Weekly Habit Builder',
      description: 'Hit your weekly training day goal across 2 weeks.',
      unlocked: completedWeeks.size >= 2,
      progressLabel: `${Math.min(2, completedWeeks.size)}/2 weeks`,
    },
    {
      id: 'volume_builder',
      title: '50 Working Sets',
      description: 'Complete 50 working sets across any modality.',
      unlocked: totalWorkingSets >= 50,
      progressLabel: `${Math.min(50, totalWorkingSets)}/50 sets`,
    },
    {
      id: 'pr_breaker',
      title: 'Progressive Overload',
      description: 'Earn PR milestones on 3 distinct exercises.',
      unlocked: uniquePrExercises.size >= 3,
      progressLabel: `${Math.min(3, uniquePrExercises.size)}/3 exercises`,
    },
    {
      id: 'recovery_habit',
      title: 'Active Recovery',
      description: 'Complete an optional cooldown or mobility session.',
      unlocked: recoveryByDate.size >= 1,
      progressLabel: `${Math.min(1, recoveryByDate.size)}/1 sessions`,
    },
    {
      id: 'level_5',
      title: 'Consistency Level 5',
      description: 'Reach 900 cumulative XP through steady training.',
      unlocked: levelProgress.level >= 5,
      progressLabel: `${Math.min(900, totalXp)}/900 XP`,
    },
  ];

  // Sort ledger newest-first cleanly
  ledger.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.id.localeCompare(b.id));

  return {
    xpRuleVersion: XP_RULE_VERSION,
    totalXp,
    levelProgress,
    todayWorkingSets,
    todayGoalTargets,
    thisWeekTrainingDays,
    thisWeekGoalTargets,
    weeklyGoalCompletedCount: completedWeeks.size,
    currentWeeklyStreak,
    totalValidWorkouts,
    totalWorkingSets,
    totalPrDaysEarned: prAwardedExDate.size,
    ledger,
    achievements,
    disclosure: PROGRESSION_DISCLOSURE,
  };
}
