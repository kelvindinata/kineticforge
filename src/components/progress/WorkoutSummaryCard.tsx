import { useMemo, useState } from 'react';
import { Award, Clock, Activity, Layers, ListOrdered, X } from 'lucide-react';
import { computeMuscleAnalytics } from '../../engines/muscleAnalytics';
import { getAllAvailableExercises } from '../../engines/planEngine';
import {
  formatDurationCompact,
  type ComputedWorkoutSummary,
} from '../../engines/workoutAnalytics';
import { formatWeightKg } from '../../engines/workoutPlanner';
import { useAppStore } from '../../state/useAppStore';
import { MuscleHeatmap } from './MuscleHeatmap';

interface WorkoutSummaryCardProps {
  summary: ComputedWorkoutSummary;
  title?: string;
  onClose?: () => void;
  onOpenProgress?: () => void;
}

export function WorkoutSummaryCard({
  summary,
  title,
  onClose,
  onOpenProgress,
}: WorkoutSummaryCardProps) {
  const { state } = useAppStore();
  const [detailTab, setDetailTab] = useState<'breakdown' | 'timeline'>('breakdown');

  const exercises = useMemo(() => getAllAvailableExercises(state.plan), [state.plan]);

  const workoutMuscleAnalytics = useMemo(
    () =>
      computeMuscleAnalytics({
        logs: summary.sets,
        exercises,
        plan: state.plan,
        equipmentInventory: state.equipmentInventory,
        filter: { scope: 'custom', startDateKey: '0000-01-01', endDateKey: '9999-12-31' },
        nowDateKey: summary.dateKey,
      }),
    [summary.sets, summary.dateKey, exercises, state.plan, state.equipmentInventory],
  );

  const fmtPct = (v: number | null) => (v !== null ? `${v}%` : 'Unavailable');
  const fmtRate = (v: number | null, suffix: string) =>
    v !== null ? `${v} ${suffix}` : 'Unavailable';

  return (
    <section
      data-testid="workout-summary-card"
      aria-label={title ?? `${summary.focusLabel} Summary`}
      className="space-y-3 rounded-2xl border border-amber-500/35 bg-[#111827] p-3.5 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-amber-300">
              {title ?? summary.focusLabel}
            </h3>
            <span className="rounded-lg border border-white/10 bg-[#090D16] px-2 py-0.5 font-mono text-[10px] uppercase text-slate-200">
              {summary.isLegacyGrouped ? 'Legacy Date Group' : summary.status}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
            {summary.dateKey}
            {summary.startedAtIso
              ? ` · Started ${new Date(summary.startedAtIso).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenProgress && (
            <button
              type="button"
              onClick={onOpenProgress}
              className="min-h-[36px] rounded-xl border border-amber-500/40 bg-[#090D16] px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
            >
              Open in Progress
            </button>
          )}
          {onClose && (
            <button
              type="button"
              aria-label="Close workout summary"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#090D16] text-slate-200 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">Total Duration</p>
          <p className="mt-0.5 font-bold text-slate-100">
            {formatDurationCompact(summary.totalDurationSec)}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">Exercises Completed</p>
          <p className="mt-0.5 font-bold text-slate-100">{summary.exercisesCompletedCount}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">Working / Warm-Up</p>
          <p className="mt-0.5 font-bold text-amber-300">
            {summary.workingSetsCount} work ·{' '}
            {summary.warmupSetsCount !== null ? `${summary.warmupSetsCount} warm` : 'Unavailable'}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">Total Rep-Based Reps</p>
          <p className="mt-0.5 font-bold text-slate-100">{summary.totalWorkingReps}</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">External-Load Volume</p>
          <p className="mt-0.5 font-bold text-teal-300">
            {summary.externalLoadSetsCount > 0
              ? `${summary.externalLoadVolumeKg.toFixed(1)} kg`
              : '0 kg (none logged)'}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">Bodyweight / Timed</p>
          <p className="mt-0.5 font-bold text-slate-100">
            {summary.bodyweightSetsCount} bw ({summary.bodyweightTotalReps}r) ·{' '}
            {summary.timedSetsCount} timed (
            {summary.timedTotalDurationSec !== null
              ? formatDurationCompact(summary.timedTotalDurationSec)
              : '0s'}
            )
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">Avg Set Duration</p>
          <p className="mt-0.5 font-bold text-slate-100">
            {summary.averageSetDurationSec !== null
              ? `${summary.averageSetDurationSec}s (${summary.timedSetDenominator} timed)`
              : 'Unavailable'}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
          <p className="text-[10px] text-slate-400">PRs · Form · Pose Coverage</p>
          <p className="mt-0.5 font-bold text-slate-100">
            {summary.prCount} PR ·{' '}
            {summary.averageFormScore !== null ? `${summary.averageFormScore}/100` : 'No form'} ·{' '}
            {summary.poseCoveragePct !== null ? `${summary.poseCoveragePct}%` : '0%'}
          </p>
        </div>
      </div>

      {/* Time Breakdown & 3 Workout Density Metrics */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5 text-xs">
          <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-200">
            <Clock className="h-3.5 w-3.5 text-cyan-400" />
            Time Allocation
          </p>
          <div className="grid grid-cols-2 gap-y-1 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">Active:</span>
            <span className="text-right text-emerald-300">
              {formatDurationCompact(summary.activeDurationSec)}
            </span>
            <span className="text-slate-400">Rest:</span>
            <span className="text-right text-cyan-300">
              {formatDurationCompact(summary.restDurationSec)}
            </span>
            <span className="text-slate-400">Paused:</span>
            <span className="text-right text-amber-300">
              {formatDurationCompact(summary.pausedDurationSec)}
            </span>
            <span className="text-slate-400">Setup / Interrupted:</span>
            <span className="text-right text-slate-200">
              {formatDurationCompact(summary.setupDurationSec)} /{' '}
              {formatDurationCompact(summary.interruptedDurationSec)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5 text-xs">
          <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-200">
            <Activity className="h-3.5 w-3.5 text-amber-400" />
            Workout Density
          </p>
          <div className="grid grid-cols-2 gap-y-1 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">Active Exercise %:</span>
            <span className="text-right text-emerald-300">
              {fmtPct(summary.activeExercisePct)}
            </span>
            <span className="text-slate-400">Sets / 10 min:</span>
            <span className="text-right text-amber-300">
              {fmtRate(summary.workingSetsPer10Min, 'sets/10m')}
            </span>
            <span className="text-slate-400">Ext. Volume / min:</span>
            <span className="text-right text-teal-300">
              {fmtRate(summary.externalLoadVolumeKgPerMin, 'kg/min')}
            </span>
          </div>
        </div>
      </div>

      {/* Embedded Workout Muscle Training Map */}
      <MuscleHeatmap
        analytics={workoutMuscleAnalytics}
        selectedRegion={null}
        compact
      />

      {/* Exercise Breakdown & Workout Timeline Switcher */}
      <div className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
        <div className="mb-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={detailTab === 'breakdown'}
            onClick={() => setDetailTab('breakdown')}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
              detailTab === 'breakdown'
                ? 'bg-amber-500 text-[#090D16]'
                : 'border border-white/10 bg-[#111827] text-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Exercise Breakdown ({summary.exerciseBreakdown.length})
          </button>
          <button
            type="button"
            aria-pressed={detailTab === 'timeline'}
            onClick={() => setDetailTab('timeline')}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
              detailTab === 'timeline'
                ? 'bg-amber-500 text-[#090D16]'
                : 'border border-white/10 bg-[#111827] text-slate-200'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            Workout Timeline ({summary.timeline.length})
          </button>
        </div>

        {detailTab === 'breakdown' ? (
          <ul className="space-y-1.5">
            {summary.exerciseBreakdown.map((row) => (
              <li
                key={row.exerciseId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111827] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-100">{row.exerciseName}</span>
                    <span className="rounded bg-[#1E293B] px-1.5 py-0.5 text-[10px] uppercase text-slate-200">
                      {row.modality === 'external_load'
                        ? 'Loaded'
                        : row.modality === 'duration'
                          ? 'Timed'
                          : 'Bodyweight'}
                    </span>
                    {row.hasPR && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        <Award className="h-3 w-3" /> PR
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                    {row.workingSets} work{row.warmupSets > 0 ? ` · ${row.warmupSets} warm-up` : ''}
                    {row.modality === 'duration'
                      ? row.timedDurationSec !== null
                        ? ` · ${formatDurationCompact(row.timedDurationSec)}`
                        : ''
                      : ` · ${row.totalWorkingReps} reps`}
                    {row.externalLoadVolumeKg > 0 ? ` · ${row.externalLoadVolumeKg.toFixed(1)} kg vol` : ''}
                  </p>
                </div>
                <div className="text-right font-mono text-[11px] tabular-nums">
                  {row.bestEst1RM !== null && (
                    <p className="text-cyan-300">Peak 1RM: {row.bestEst1RM.toFixed(1)} kg</p>
                  )}
                  {row.avgFormScore !== null && (
                    <p className="text-emerald-300">Avg Form: {row.avgFormScore}/100</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ol className="space-y-1.5">
            {summary.timeline.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111827] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-100">
                    <span className="mr-1.5 font-mono text-amber-300">#{item.setIndex}</span>
                    {item.exerciseName}
                    {item.setType === 'warmup' && (
                      <span className="ml-2 rounded bg-[#1E293B] px-1.5 py-0.5 text-[10px] text-cyan-200">
                        Warm-up
                      </span>
                    )}
                    {item.isPR && (
                      <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        PR
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-[11px] text-slate-300 tabular-nums">
                    {new Date(item.timestampIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {item.modality === 'duration' ? (item.reps > 0 && item.formStatus === 'assessed' ? `≈ ${item.reps} camera reps` : 'Timed · reps not verified') : `${formatWeightKg(item.enteredWeightKg, item.loadMode)} × ${item.reps}`}
                    {item.activeDurationSec !== null && ` · Active ${item.activeDurationSec}s`}
                    {item.restDurationSec !== null && ` · Rest ${item.restDurationSec}s`}
                    {item.pausedDurationSec ? ` · Paused ${item.pausedDurationSec}s` : ''}
                    {item.interruptedDurationSec ? ` · Int ${item.interruptedDurationSec}s` : ''}
                  </p>
                </div>
                {item.formScore !== null && (
                  <span className="rounded-lg bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                    Form {item.formScore}/100
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
