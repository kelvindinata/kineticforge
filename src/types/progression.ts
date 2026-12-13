export interface GoalTargetSnapshot {
  effectiveFromDateKey: string; // YYYY-MM-DD local date boundary
  dailyWorkingSetsTarget: number;
  weeklyWorkoutDaysTarget: number;
  updatedAtIso: string;
}

export interface RecoverySessionLog {
  id: string;
  dateKey: string;
  timestampIso: string;
  kind: 'cooldown' | 'mobility' | 'stretching';
  durationSec?: number;
}

export interface ProgressionState {
  xpRuleVersion: number;
  goalSnapshots: GoalTargetSnapshot[];
  recoverySessions: RecoverySessionLog[];
  updatedAtIso?: string;
  revision?: number;
}

export type XpCategory =
  | 'working_set'
  | 'workout_completed'
  | 'personal_record'
  | 'daily_goal'
  | 'weekly_goal'
  | 'recovery_session';

export interface XpLedgerEntry {
  id: string;
  dateKey: string;
  category: XpCategory;
  xp: number;
  label: string;
  detail: string;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressLabel: string;
}

export interface LevelProgress {
  level: number;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpToNextLevel: number;
  progressPct: number;
}

export interface ProgressionSummary {
  xpRuleVersion: number;
  totalXp: number;
  levelProgress: LevelProgress;
  todayWorkingSets: number;
  todayGoalTargets: GoalTargetSnapshot;
  thisWeekTrainingDays: number;
  thisWeekGoalTargets: GoalTargetSnapshot;
  weeklyGoalCompletedCount: number;
  currentWeeklyStreak: number;
  totalValidWorkouts: number;
  totalWorkingSets: number;
  totalPrDaysEarned: number;
  ledger: XpLedgerEntry[];
  achievements: AchievementBadge[];
  disclosure: string;
}
