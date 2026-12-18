import { useMemo, useState } from 'react';
import { Dumbbell, Flame, Info } from 'lucide-react';
import {
  computeMuscleAnalytics,
  type MuscleAnalyticsFilter,
  type MuscleAnalyticsScope,
} from '../../engines/muscleAnalytics';
import type { Region } from '../../engines/muscleRegions';
import { getAllAvailableExercises } from '../../engines/planEngine';
import { formatWeightKg } from '../../engines/workoutPlanner';
import { todayDateKey, useAppStore } from '../../state/useAppStore';
import { MuscleHeatmap } from './MuscleHeatmap';

interface MusclesPanelProps {
  currentExerciseId?: string;
  currentSessionId?: string;
  onSelectExerciseForTrain?: (exerciseId: string) => void;
}

const SCOPE_OPTIONS: Array<{ id: MuscleAnalyticsScope; label: string }> = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'daily', label: 'Daily' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'current_workout', label: 'Current Workout' },
  { id: 'current_exercise', label: 'Current Exercise' },
  { id: 'custom', label: 'Custom Range' },
];

export function MusclesPanel({
  currentExerciseId,
  currentSessionId,
  onSelectExerciseForTrain,
}: MusclesPanelProps) {
  const { state, activeQueue } = useAppStore();
  const todayKey = todayDateKey();

  const [scope, setScope] = useState<MuscleAnalyticsScope>('weekly');
  const [startDateKey, setStartDateKey] = useState<string>(todayKey);
  const [endDateKey, setEndDateKey] = useState<string>(todayKey);
  const [includeWarmupCardio, setIncludeWarmupCardio] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);

  const exercises = useMemo(() => getAllAvailableExercises(state.plan), [state.plan]);

  const effectiveExerciseId =
    currentExerciseId ??
    activeQueue?.items[activeQueue.currentIndex]?.exercise.id ??
    state.workoutLogs[0]?.exerciseId ??
    'goblet_squat';

  const effectiveSessionId =
    currentSessionId ??
    activeQueue?.sessionId ??
    state.workoutLogs[0]?.sessionId;

  const filter: MuscleAnalyticsFilter = useMemo(
    () => ({
      scope,
      dateKey: todayKey,
      startDateKey,
      endDateKey,
    }),
    [scope, todayKey, startDateKey, endDateKey],
  );

  const analytics = useMemo(
    () =>
      computeMuscleAnalytics({
        logs: state.workoutLogs,
        exercises,
        plan: state.plan,
        equipmentInventory: state.equipmentInventory,
        filter,
        nowDateKey: todayKey,
        currentExerciseId: effectiveExerciseId,
        currentSessionId: effectiveSessionId,
      }),
    [
      state.workoutLogs,
      exercises,
      state.plan,
      state.equipmentInventory,
      filter,
      todayKey,
      effectiveExerciseId,
      effectiveSessionId,
    ],
  );

  const activeRegion = useMemo(() => {
    if (selectedRegion) return analytics.regions[selectedRegion];
    const topActive = analytics.sortedRegions.find((r) => r.workingExposure > 0);
    return topActive ?? analytics.regions.quads;
  }, [selectedRegion, analytics]);

  return (
    <div className="space-y-3" data-testid="muscles-panel">
      {/* Scope Filters */}
      <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Training Distribution Window
          </span>
          <button
            type="button"
            aria-pressed={includeWarmupCardio}
            onClick={() => setIncludeWarmupCardio((v) => !v)}
            className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold transition ${
              includeWarmupCardio
                ? 'border-teal-400 bg-teal-500 text-[#090D16]'
                : 'border-white/15 bg-[#090D16] text-slate-200'
            }`}
          >
            {includeWarmupCardio ? 'Showing Working + Warm-Up/Cardio' : 'Strength Working Only'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SCOPE_OPTIONS.map((opt) => {
            const active = scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setScope(opt.id)}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition ${
                  active
                    ? 'bg-amber-500 text-[#090D16]'
                    : 'border border-white/10 bg-[#090D16] text-slate-200 hover:border-white/25'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {scope === 'custom' && (
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-[11px] text-slate-300">
              <span>From Date</span>
              <input
                type="date"
                aria-label="Custom range start date"
                value={startDateKey}
                onChange={(e) => setStartDateKey(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1 text-[11px] text-slate-300">
              <span>To Date</span>
              <input
                type="date"
                aria-label="Custom range end date"
                value={endDateKey}
                onChange={(e) => setEndDateKey(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-xs text-slate-100"
              />
            </label>
          </div>
        )}

        <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
          <div className="rounded-xl border border-white/10 bg-[#090D16] px-2.5 py-2">
            <p className="text-[10px] text-slate-400">Working Strength</p>
            <p className="font-bold text-amber-300">{analytics.totalWorkingSets} sets</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#090D16] px-2.5 py-2">
            <p className="text-[10px] text-slate-400">Warm-Up Sets</p>
            <p className="font-bold text-slate-100">{analytics.totalWarmupSets} sets</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#090D16] px-2.5 py-2">
            <p className="text-[10px] text-slate-400">Cardio / HIIT</p>
            <p className="font-bold text-teal-300">{analytics.totalCardioSets} sets</p>
          </div>
        </div>

        {analytics.hasLegacyUnknownSetTypes && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-300">
            <Info className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            Legacy sets logged before warm-up tagging are grouped under Working Strength.
          </p>
        )}
      </div>

      {/* Interactive Anatomical Heatmap */}
      <MuscleHeatmap
        analytics={analytics}
        selectedRegion={activeRegion.region}
        onSelectRegion={(r) => setSelectedRegion(r)}
        includeWarmupCardio={includeWarmupCardio}
      />

      {/* Selected Muscle Region Drill-Down */}
      <div
        data-testid="selected-muscle-detail"
        className="rounded-2xl border border-white/10 bg-[#111827] p-3.5"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              {activeRegion.label} Exposure Details
            </h3>
            <p className="text-xs text-slate-300">
              Primary = 1.0× · Secondary = 0.5× · Validated Stabilizer = 0.25× (deduplicated)
            </p>
          </div>
          <span className="rounded-xl border border-amber-500/40 bg-[#090D16] px-3 py-1 font-mono text-xs font-bold text-amber-300 tabular-nums">
            {activeRegion.workingExposure} est. sets
          </span>
        </div>

        {activeRegion.exercises.length === 0 ? (
          <p className="text-xs text-slate-300">
            No logged sets targeting {activeRegion.label} in this filter window.
          </p>
        ) : (
          <div className="space-y-2">
            <ul className="space-y-1.5">
              {activeRegion.exercises.map((item) => (
                <li
                  key={`${item.exerciseId}:${item.role}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090D16] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-100">{item.exerciseName}</span>
                    <span className="ml-2 rounded bg-[#1E293B] px-1.5 py-0.5 text-[10px] uppercase text-teal-300">
                      {item.role}
                    </span>
                  </div>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {item.workingSets > 0 && `${item.workingSets} work (${item.weightedWorkingExposure}×)`}
                    {item.warmupSets > 0 && ` · ${item.warmupSets} warm-up`}
                    {item.cardioSets > 0 && ` · ${item.cardioSets} cardio`}
                  </span>
                </li>
              ))}
            </ul>

            {activeRegion.recentLogs.length > 0 && (
              <div className="pt-1">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Recent {activeRegion.label} Sets
                </p>
                <ul className="space-y-1">
                  {activeRegion.recentLogs.slice(0, 5).map((log) => (
                    <li
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 tabular-nums"
                    >
                      <span>
                        {log.dateKey} ·{' '}
                        {exercises.find((e) => e.id === log.exerciseId)?.name ?? log.exerciseId}
                        {log.setType === 'warmup' ? ' (Warm-up)' : ''}
                      </span>
                      <span className="font-mono text-slate-200">
                        {log.trackingMode === 'duration' ? `${log.activeDurationSec ?? log.targetDurationSec ?? '—'}s timed` : `${formatWeightKg(log.enteredWeightKg, log.loadMode)} × ${log.reps}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Comparatively Under-Trained Muscles */}
      <div
        data-testid="neglected-muscles-card"
        className="rounded-2xl border border-white/10 bg-[#111827] p-3.5"
      >
        <div className="mb-2 flex items-center gap-2">
          <Flame className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-bold text-slate-100">
            Comparatively Under-Trained Regions
          </h3>
        </div>
        <p className="mb-2.5 text-xs text-slate-300">
          Filtered by your active split, exercise exclusions, and owned home equipment.
        </p>

        {analytics.neglected.length === 0 ? (
          <p className="text-xs text-slate-300">
            Log at least one working strength set in this window to surface balanced equipment-compatible suggestions.
          </p>
        ) : (
          <ul className="space-y-2">
            {analytics.neglected.map((item) => (
              <li
                key={item.region}
                className="rounded-xl border border-white/10 bg-[#090D16] p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-300">
                    {item.label}
                    {item.splitExpected && (
                      <span className="ml-2 rounded bg-[#1E293B] px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                        In Split
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                    {item.workingExposure} est. sets
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{item.reason}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {item.suggestedExercises.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => onSelectExerciseForTrain?.(ex.id)}
                      className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#111827] px-2.5 text-[11px] font-semibold text-slate-100 hover:border-amber-400"
                    >
                      <Dumbbell className="h-3.5 w-3.5 text-amber-400" />
                      {ex.name}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
