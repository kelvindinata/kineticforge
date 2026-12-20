import { useMemo, useState } from 'react';
import { ArrowUpRight, BarChart3, CheckCircle2, Minus, Plus, RotateCcw } from 'lucide-react';
import { getCircuitMoveMeta } from '../../data/circuitPool';
import type { ExerciseDefinition } from '../../data/exercises';
import { computeWorkoutProgressionUpdates } from '../../engines/intervalProgression';
import type { ResolvedWorkoutDay } from '../../engines/planEngine';
import type { WorkoutSetLog } from '../../types/domain';
import { PlannedMuscleSummary } from '../plan/PlannedMuscleSummary';

interface CircuitRecapCardProps {
  sessionLogs: WorkoutSetLog[];
  allLogs: WorkoutSetLog[];
  exercises: ExerciseDefinition[];
  onSaveEditedReps: (setId: string, reps: number, weightKg: number) => void;
  onStartAnother: () => void;
  onOpenProgress: () => void;
}

export function CircuitRecapCard({
  sessionLogs,
  allLogs,
  exercises,
  onSaveEditedReps,
  onStartAnother,
  onOpenProgress,
}: CircuitRecapCardProps) {
  const exById = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const [draftReps, setDraftReps] = useState<Record<string, number>>({});
  const [draftWeights, setDraftWeights] = useState<Record<string, number>>({});

  const unconfirmedLogs = useMemo(
    () =>
      sessionLogs.filter((log) => {
        if (log.repConfidence !== 'unconfirmed') return false;
        const meta = getCircuitMoveMeta(log.exerciseId);
        return meta?.trackingMode !== 'hold' && log.exerciseId !== 'plank_interval';
      }),
    [sessionLogs],
  );

  const progressionUpdates = useMemo(
    () => computeWorkoutProgressionUpdates(sessionLogs, allLogs, exercises),
    [sessionLogs, allLogs, exercises],
  );

  const summaryDay = useMemo<ResolvedWorkoutDay>(
    () => ({
      dateKey: sessionLogs[0]?.dateKey ?? '',
      dayIndex: 0,
      dayName: 'Circuit',
      focusLabel: 'Workout Recap',
      isRestDay: sessionLogs.length === 0,
      hasDateOverride: false,
      estimatedMinutes: 0,
      warmUp: [],
      exercises: sessionLogs
        .map((log) => {
          const ex = exById.get(log.exerciseId);
          return ex
            ? {
                originalId: ex.id,
                exercise: ex,
                targetSets: 1,
                targetReps: 0,
                workSeconds: log.targetDurationSec ?? undefined,
                restSeconds: log.restDurationSec ?? 0,
                swappedReason: null,
                progressionTip: null,
              }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      cooldown: [],
    }),
    [sessionLogs, exById],
  );

  const totalWorkSec = sessionLogs.reduce(
    (sum, l) => sum + (l.activeDurationSec ?? l.targetDurationSec ?? 0),
    0,
  );
  const totalConfirmedReps = sessionLogs
    .filter((l) => l.repConfidence !== 'unconfirmed')
    .reduce((sum, l) => sum + l.reps, 0);

  return (
    <section
      data-testid="circuit-recap-card"
      aria-label="Circuit Workout Recap"
      className="space-y-4 rounded-2xl border border-emerald-500/40 bg-[#111827] p-4 text-slate-100"
    >
      <div className="flex items-start gap-2.5">
        <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
        <div>
          <h2 className="text-lg font-bold text-white">Workout Complete</h2>
          <p className="text-xs text-slate-300 tabular-nums">
            {sessionLogs.length} intervals · {Math.round(totalWorkSec / 60)} min active work
            {totalConfirmedReps > 0 ? ` · ${totalConfirmedReps} confirmed reps` : ''}
          </p>
        </div>
      </div>

      {unconfirmedLogs.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-300">
            Fill Missed Reps ({unconfirmedLogs.length})
          </p>
          <div className="space-y-2">
            {unconfirmedLogs.map((log) => {
              const ex = exById.get(log.exerciseId);
              const reps = draftReps[log.id] ?? 10;
              const weightKg = draftWeights[log.id] ?? log.enteredWeightKg;
              const showWeight = ex && ex.loadMode !== 'bw_tiered';
              return (
                <div
                  key={log.id}
                  data-testid={`recap-unconfirmed-${log.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090D16]/80 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {ex?.name ?? log.exerciseId}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {log.targetDurationSec ?? log.activeDurationSec ?? 0}s interval
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {showWeight && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Decrease weight for ${ex?.name ?? log.exerciseId}`}
                          onClick={() =>
                            setDraftWeights((p) => ({ ...p, [log.id]: Math.max(0, weightKg - 2) }))
                          }
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#111827] text-white"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[3.25rem] text-center font-mono text-xs tabular-nums text-slate-100">
                          {weightKg}kg
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase weight for ${ex?.name ?? log.exerciseId}`}
                          onClick={() =>
                            setDraftWeights((p) => ({ ...p, [log.id]: weightKg + 2 }))
                          }
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#111827] text-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`Decrease reps for ${ex?.name ?? log.exerciseId}`}
                      onClick={() => setDraftReps((p) => ({ ...p, [log.id]: Math.max(1, reps - 1) }))}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#111827] text-white"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[2rem] text-center font-mono text-sm font-bold tabular-nums text-white">
                      {reps}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase reps for ${ex?.name ?? log.exerciseId}`}
                      onClick={() => setDraftReps((p) => ({ ...p, [log.id]: reps + 1 }))}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#111827] text-white"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveEditedReps(log.id, reps, weightKg)}
                      className="min-h-[44px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-[#090D16] hover:bg-amber-400"
                    >
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {summaryDay.exercises.length > 0 && <PlannedMuscleSummary day={summaryDay} testId="circuit-recap-muscles" />}

      {progressionUpdates.length > 0 && (
        <div
          data-testid="recap-progression-targets"
          className="space-y-2 rounded-xl border border-teal-400/30 bg-teal-950/30 p-3"
        >
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-teal-300">
            <ArrowUpRight className="h-4 w-4" />
            Next Time&apos;s Targets
          </p>
          <ul className="space-y-1.5 text-xs">
            {progressionUpdates.map((item) => (
              <li
                key={`${item.exerciseId}_${item.workSec}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#090D16]/70 px-2.5 py-2"
              >
                <span className="font-semibold text-slate-100">{item.exerciseName}</span>
                <span className="font-mono font-semibold text-amber-300 tabular-nums">
                  {item.nextTarget.headline}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onOpenProgress}
          className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#090D16] px-4 text-sm font-semibold text-slate-100 hover:bg-white/5"
        >
          <BarChart3 className="h-4 w-4" />
          View Progress
        </button>
        <button
          type="button"
          onClick={onStartAnother}
          className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-bold text-[#090D16] hover:bg-amber-400"
        >
          <RotateCcw className="h-4 w-4" />
          Done
        </button>
      </div>
    </section>
  );
}
