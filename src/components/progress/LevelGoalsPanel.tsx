import { useEffect, useState } from 'react';
import { Award, CalendarCheck, CheckCircle2, Flame, History, Info, ShieldCheck, Sparkles, Target } from 'lucide-react';
import { XP_VALUES } from '../../engines/progressionEngine';
import { useAppStore } from '../../state/useAppStore';

export function LevelGoalsPanel() {
  const { progressionSummary, updateGoalTargets, logRecoverySession } = useAppStore();
  const [dailyInput, setDailyInput] = useState(
    String(progressionSummary.todayGoalTargets.dailyWorkingSetsTarget),
  );
  const [weeklyInput, setWeeklyInput] = useState(
    String(progressionSummary.thisWeekGoalTargets.weeklyWorkoutDaysTarget),
  );
  const [goalSavedMsg, setGoalSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setDailyInput(String(progressionSummary.todayGoalTargets.dailyWorkingSetsTarget));
    setWeeklyInput(String(progressionSummary.thisWeekGoalTargets.weeklyWorkoutDaysTarget));
  }, [
    progressionSummary.todayGoalTargets.dailyWorkingSetsTarget,
    progressionSummary.thisWeekGoalTargets.weeklyWorkoutDaysTarget,
  ]);

  const {
    levelProgress,
    todayWorkingSets,
    todayGoalTargets,
    thisWeekTrainingDays,
    thisWeekGoalTargets,
    currentWeeklyStreak,
    weeklyGoalCompletedCount,
    totalValidWorkouts,
    achievements,
    ledger,
    disclosure,
  } = progressionSummary;

  const dailyGoalMet = todayWorkingSets >= todayGoalTargets.dailyWorkingSetsTarget;
  const weeklyGoalMet = thisWeekTrainingDays >= thisWeekGoalTargets.weeklyWorkoutDaysTarget;

  const dailyPct = Math.min(
    100,
    Math.round(
      (todayWorkingSets / Math.max(1, todayGoalTargets.dailyWorkingSetsTarget)) * 100,
    ),
  );
  const weeklyPct = Math.min(
    100,
    Math.round(
      (thisWeekTrainingDays / Math.max(1, thisWeekGoalTargets.weeklyWorkoutDaysTarget)) * 100,
    ),
  );

  const handleSaveGoals = () => {
    const daily = Math.max(1, Math.min(30, Number.parseInt(dailyInput, 10) || 4));
    const weekly = Math.max(1, Math.min(7, Number.parseInt(weeklyInput, 10) || 3));
    const res = updateGoalTargets(daily, weekly);
    if (res.ok) {
      setGoalSavedMsg(
        `Saved (${daily} working sets/day, ${weekly} workout days/wk) from today forward.`,
      );
    }
  };

  const handleQuickRecovery = () => {
    const res = logRecoverySession('mobility', 300);
    if (res.ok) {
      setGoalSavedMsg('Logged 5-min mobility/recovery session (+15 XP).');
    }
  };

  return (
    <div className="space-y-3" data-testid="progression-panel">
      {/* Level & XP Header Card */}
      <section className="rounded-2xl border border-amber-500/30 bg-[#111827] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Training Progression · Rule v{progressionSummary.xpRuleVersion}
            </p>
            <div className="mt-1 flex items-baseline gap-2.5">
              <h3 className="text-2xl font-extrabold text-slate-100 tabular-nums" data-testid="progression-level-heading">
                Level {levelProgress.level}
              </h3>
              <span className="text-sm font-semibold text-amber-300 tabular-nums" data-testid="progression-total-xp">
                {levelProgress.totalXp.toLocaleString()} XP
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#090D16] px-3 py-2 text-right tabular-nums">
            <p className="text-[11px] text-slate-300">Next level at</p>
            <p className="text-sm font-bold text-teal-300">
              {levelProgress.nextLevelXp.toLocaleString()} XP ({levelProgress.xpToNextLevel} to go)
            </p>
          </div>
        </div>

        <div className="mt-3">
          <div className="h-3 w-full overflow-hidden rounded-full border border-white/10 bg-[#090D16]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-teal-400 transition-all"
              style={{ width: `${Math.max(4, levelProgress.progressPct)}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-slate-300 tabular-nums">
            <span>{levelProgress.currentLevelXp.toLocaleString()} XP</span>
            <span>{levelProgress.progressPct.toFixed(1)}% into Level {levelProgress.level}</span>
            <span>{levelProgress.nextLevelXp.toLocaleString()} XP</span>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5 text-xs text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
          <p>{disclosure}</p>
        </div>
      </section>

      {/* Daily & Weekly Training Goals + Configurable Snapshots */}
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-100">
              <Target className="h-4 w-4 text-amber-400" />
              Today&apos;s Working Sets
            </h4>
            <span className="tabular-nums text-xs font-semibold text-amber-300">
              {todayWorkingSets} / {todayGoalTargets.dailyWorkingSetsTarget} sets
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#090D16]">
            <div
              className="h-full rounded-full bg-amber-400 transition-all"
              style={{ width: `${dailyPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-300">
            {dailyGoalMet
              ? `Daily goal reached (+${XP_VALUES.dailyGoal} XP earned today).`
              : `Log ${Math.max(0, todayGoalTargets.dailyWorkingSetsTarget - todayWorkingSets)} more working sets today for +${XP_VALUES.dailyGoal} XP. Warm-ups stay excluded.`}
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            Daily set XP cap: {Math.min(todayWorkingSets, XP_VALUES.dailyWorkingSetCap)} / {XP_VALUES.dailyWorkingSetCap} sets
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-100">
              <CalendarCheck className="h-4 w-4 text-teal-400" />
              This Week&apos;s Consistency (Mon–Sun)
            </h4>
            <span className="tabular-nums text-xs font-semibold text-teal-300">
              {thisWeekTrainingDays} / {thisWeekGoalTargets.weeklyWorkoutDaysTarget} days
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#090D16]">
            <div
              className="h-full rounded-full bg-teal-400 transition-all"
              style={{ width: `${weeklyPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-300">
            {weeklyGoalMet
              ? `Weekly consistency goal complete (+${XP_VALUES.weeklyGoal} XP)! Rest days are healthy and unpenalized.`
              : `Train ${Math.max(0, thisWeekGoalTargets.weeklyWorkoutDaysTarget - thisWeekTrainingDays)} more day(s) Mon–Sun for +${XP_VALUES.weeklyGoal} XP. Rest days never deduct XP.`}
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            Weekly goal streak: {currentWeeklyStreak} wks · {weeklyGoalCompletedCount} goal wks · {totalValidWorkouts} completed workouts
          </p>
        </section>
      </div>

      {/* Goal Editor + Optional Recovery Action */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-100">Goal Targets &amp; Recovery</h4>
            <p className="text-xs text-slate-300">
              Changes apply from today forward so past daily &amp; weekly XP is never rewritten.
            </p>
          </div>
          <button
            type="button"
            data-testid="log-recovery-btn"
            onClick={handleQuickRecovery}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-teal-400/40 bg-teal-500/15 px-3 text-xs font-semibold text-teal-200 hover:bg-teal-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Log Mobility / Cooldown (+{XP_VALUES.recoverySession} XP)
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="block text-slate-300">Daily working sets target</span>
            <input
              type="number"
              min={1}
              max={30}
              data-testid="daily-goal-input"
              value={dailyInput}
              onChange={(e) => setDailyInput(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#090D16] px-3 text-sm text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="block text-slate-300">Weekly workout days target</span>
            <input
              type="number"
              min={1}
              max={7}
              data-testid="weekly-goal-input"
              value={weeklyInput}
              onChange={(e) => setWeeklyInput(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#090D16] px-3 text-sm text-slate-100 tabular-nums"
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              data-testid="save-goals-btn"
              onClick={handleSaveGoals}
              className="min-h-[44px] w-full rounded-xl bg-amber-500 px-3 text-xs font-bold text-[#090D16] hover:bg-amber-400"
            >
              Save Goal Targets
            </button>
          </div>
        </div>
        {goalSavedMsg && (
          <p className="mt-2 rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-xs text-teal-200">
            {goalSavedMsg}
          </p>
        )}
      </section>

      {/* Achievements */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <h4 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-slate-100">
          <Award className="h-4 w-4 text-amber-400" />
          Training Milestones ({achievements.filter((a) => a.unlocked).length} / {achievements.length})
        </h4>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {achievements.map((badge) => (
            <div
              key={badge.id}
              className={`rounded-xl border p-2.5 ${
                badge.unlocked
                  ? 'border-teal-400/40 bg-teal-500/10'
                  : 'border-white/10 bg-[#090D16]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-100">{badge.title}</span>
                {badge.unlocked ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-300" />
                ) : (
                  <ShieldCheck className="h-4 w-4 shrink-0 text-slate-500" />
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-300">{badge.description}</p>
              <p className="mt-1.5 text-[11px] font-semibold text-amber-300 tabular-nums">
                {badge.progressLabel}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* XP Rules & Auditable History */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-100">
            <History className="h-4 w-4 text-teal-400" />
            Auditable XP Ledger ({ledger.length} entries)
          </h4>
          <span className="flex items-center gap-1 text-[11px] text-slate-300">
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            Manual, timed &amp; Pose AI earn equal XP
          </span>
        </div>

        {ledger.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 bg-[#090D16] p-4 text-center text-xs text-slate-300">
            Complete working sets, manual or planned workouts (+{XP_VALUES.workoutCompleted} XP for &ge;2 sets), PRs (+{XP_VALUES.personalRecord} XP), or recovery stretches (+{XP_VALUES.recoverySession} XP) to build your XP ledger.
          </p>
        ) : (
          <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {ledger.slice(0, 40).map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090D16] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-100">{entry.label}</p>
                  <p className="truncate text-[11px] text-slate-400">
                    {entry.dateKey} · {entry.detail}
                  </p>
                </div>
                <span className="shrink-0 font-bold text-amber-300 tabular-nums">
                  +{entry.xp} XP
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
