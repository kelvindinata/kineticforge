import { useMemo, useState } from 'react';
import { Award, BarChart3, Check, Flame, Pencil, Trash2, Trophy, X } from 'lucide-react';
import { getAllAvailableExercises } from '../../engines/planEngine';
import {
  buildAllSessionSummaries,
  computeHistoricalProgressSeries,
  formatDurationCompact,
} from '../../engines/workoutAnalytics';
import { formatWeightKg, parseDecimalWeight } from '../../engines/workoutPlanner';
import { useAppStore } from '../../state/useAppStore';
import type { WorkoutSetLog } from '../../types/domain';
import { LevelGoalsPanel } from './LevelGoalsPanel';
import { MusclesPanel } from './MusclesPanel';
import { ProgressCharts } from './ProgressCharts';
import { WorkoutSummaryCard } from './WorkoutSummaryCard';

interface ProgressViewProps {
  initialSubTab?: 'sessions' | 'muscles' | 'progression';
  onOpenTrainWithExercise?: (exerciseId: string) => void;
}

export function ProgressView({
  initialSubTab = 'sessions',
  onOpenTrainWithExercise,
}: ProgressViewProps) {
  const { state, prMap, editLoggedSet, removeLoggedSet, activeQueue, progressionSummary } = useAppStore();
  const [subTab, setSubTab] = useState<'sessions' | 'muscles' | 'progression'>(initialSubTab);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [chartExerciseId, setChartExerciseId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editRepsDraft, setEditRepsDraft] = useState('8');
  const [editError, setEditError] = useState<string | null>(null);

  const exercises = useMemo(() => getAllAvailableExercises(state.plan), [state.plan]);
  const exerciseMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

  const summaries = useMemo(
    () =>
      buildAllSessionSummaries({
        logs: state.workoutLogs,
        sessionRecords: state.workoutSessions,
        exercises,
        prMap,
      }),
    [state.workoutLogs, state.workoutSessions, exercises, prMap],
  );

  const selectedSummary = useMemo(() => {
    if (summaries.length === 0) return null;
    return summaries.find((s) => s.id === selectedSessionId) ?? summaries[0];
  }, [summaries, selectedSessionId]);

  const progressSeries = useMemo(
    () =>
      computeHistoricalProgressSeries(
        summaries,
        state.workoutLogs,
        exercises,
        chartExerciseId,
      ),
    [summaries, state.workoutLogs, exercises, chartExerciseId],
  );

  const sortedLogs = useMemo(
    () =>
      [...state.workoutLogs].sort((a, b) => b.timestampIso.localeCompare(a.timestampIso)),
    [state.workoutLogs],
  );

  const startEdit = (log: WorkoutSetLog) => {
    setEditingId(log.id);
    setEditWeight(log.enteredWeightKg.toFixed(2));
    setEditRepsDraft(String(log.reps));
    setEditError(null);
  };

  const commitEdit = (log: WorkoutSetLog) => {
    const parsed = parseDecimalWeight(editWeight, log.loadMode);
    if (!parsed.ok) {
      setEditError(parsed.error);
      return;
    }
    const minReps = log.trackingMode === 'duration' ? 0 : 1;
    const parsedReps = Math.max(minReps, Number.parseInt(editRepsDraft, 10) || minReps);
    const res = editLoggedSet(log.id, parsed.valueKg, parsedReps);
    if (!res.ok) {
      setEditError(res.error ?? 'Failed to update set.');
      return;
    }
    setEditingId(null);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 pb-24 pt-3">
      {/* Header & Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">Progress & Analytics</h2>
          <p className="text-xs text-slate-300">
            Session summaries, density, historical trends, and anatomical training exposure.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="progress-tab-sessions"
            aria-pressed={subTab === 'sessions'}
            onClick={() => setSubTab('sessions')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
              subTab === 'sessions'
                ? 'bg-amber-500 text-[#090D16]'
                : 'border border-white/15 bg-[#111827] text-slate-200'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Sessions ({summaries.length})
          </button>
          <button
            type="button"
            data-testid="progress-tab-muscles"
            aria-pressed={subTab === 'muscles'}
            onClick={() => setSubTab('muscles')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
              subTab === 'muscles'
                ? 'bg-amber-500 text-[#090D16]'
                : 'border border-white/15 bg-[#111827] text-slate-200'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Muscles
          </button>
          <button
            type="button"
            data-testid="progress-tab-progression"
            aria-pressed={subTab === 'progression'}
            onClick={() => setSubTab('progression')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
              subTab === 'progression'
                ? 'bg-amber-500 text-[#090D16]'
                : 'border border-white/15 bg-[#111827] text-slate-200'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Level &amp; Goals (Lv.{progressionSummary.levelProgress.level})
          </button>
        </div>
      </div>

      {subTab === 'progression' ? (
        <LevelGoalsPanel />
      ) : subTab === 'muscles' ? (
        <MusclesPanel
          currentExerciseId={
            activeQueue?.items[activeQueue.currentIndex]?.exercise.id ??
            state.workoutLogs[0]?.exerciseId
          }
          currentSessionId={activeQueue?.sessionId ?? state.workoutLogs[0]?.sessionId}
          onSelectExerciseForTrain={onOpenTrainWithExercise}
        />
      ) : (
        <div className="space-y-3" data-testid="sessions-panel">
          {summaries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#111827] p-8 text-center text-xs text-slate-300">
              No workouts logged yet. Complete a set on the{' '}
              <strong className="text-amber-300">Train</strong> tab to unlock session summaries,
              historical charts, and muscle exposure analytics.
            </div>
          ) : (
            <>
              {/* Session Selector Strip */}
              <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-200">
                  Completed & Logged Sessions
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {summaries.slice(0, 12).map((s) => {
                    const active = selectedSummary?.id === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedSessionId(s.id)}
                        className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-left text-xs tabular-nums ${
                          active
                            ? 'border-amber-400 bg-amber-500 text-[#090D16]'
                            : 'border-white/10 bg-[#090D16] text-slate-200 hover:border-white/25'
                        }`}
                      >
                        <span className="font-bold">{s.dateKey}</span>
                        <span className="ml-1.5 opacity-90">
                          · {s.workingSetsCount} sets
                          {s.totalDurationSec !== null
                            ? ` · ${formatDurationCompact(s.totalDurationSec)}`
                            : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedSummary && <WorkoutSummaryCard summary={selectedSummary} />}

              <ProgressCharts
                series={progressSeries}
                selectedExerciseId={progressSeries.selectedExerciseId}
                onSelectExerciseId={(id) => setChartExerciseId(id)}
              />
            </>
          )}

          {/* Editable Individual Set History */}
          {sortedLogs.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Set Log & PR Reconciliation</h3>
                  <p className="text-xs text-slate-300">
                    Editing or deleting any set updates PRs, session summaries, charts, and muscle heatmaps.
                  </p>
                </div>
                <span className="rounded-xl border border-white/10 bg-[#111827] px-3 py-1.5 font-mono text-xs text-amber-300 tabular-nums">
                  {state.workoutLogs.length} sets
                </span>
              </div>

              <ul className="space-y-2.5">
                {sortedLogs.map((log) => {
                  const ex = exerciseMap.get(log.exerciseId);
                  const isPR = prMap[log.exerciseId]?.prSetIds.has(log.id) ?? false;
                  const isEditing = editingId === log.id;

                  return (
                    <li
                      key={log.id}
                      className="rounded-2xl border border-white/10 bg-[#111827] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-100">
                              {ex?.name ?? log.exerciseId}
                            </span>
                            {log.setType === 'warmup' && (
                              <span className="rounded-md bg-[#1E293B] px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
                                Warm-up
                              </span>
                            )}
                            {isPR && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                                <Award className="h-3 w-3" />
                                PR
                              </span>
                            )}
                            {log.formAssessment?.status === 'assessed' && (
                              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                                Form {log.formAssessment.score}/100
                              </span>
                            )}
                            {log.formAssessment?.status === 'unable_to_assess' && (
                              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                                Unable to assess
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                            {new Date(log.timestampIso).toLocaleString()}
                          </p>
                        </div>

                        {!isEditing && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Edit set ${log.id}`}
                              onClick={() => startEdit(log)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete set ${log.id}`}
                              onClick={() => removeLoggedSet(log.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-300 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {!isEditing ? (
                        <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs text-slate-200 tabular-nums">
                          <span>{formatWeightKg(log.enteredWeightKg, log.loadMode)}</span>
                          <span>{log.trackingMode === 'duration' ? (log.reps > 0 && log.formAssessment?.status === 'assessed' ? `≈ ${log.reps} camera reps` : 'Timed · reps not verified') : `× ${log.reps} reps`}</span>
                          {log.volumeKg > 0 && (
                            <span className="text-slate-300">Vol: {log.volumeKg.toFixed(2)} kg</span>
                          )}
                          {typeof log.estimated1RM === 'number' && (
                            <span className="text-cyan-300">Est 1RM: {log.estimated1RM.toFixed(2)} kg</span>
                          )}
                          {typeof log.activeDurationSec === 'number' && (
                            <span className="text-emerald-300">Active {log.activeDurationSec}s</span>
                          )}
                        </div>
                      ) : (
                        <div className="mt-3 space-y-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1 text-[11px]">
                              <span className="text-slate-300">Weight (kg)</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editWeight}
                                onChange={(e) => setEditWeight(e.target.value)}
                                className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 font-mono text-sm text-slate-100"
                              />
                            </label>
                            <label className="space-y-1 text-[11px]">
                              <span className="text-slate-300">Reps</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={editRepsDraft}
                                onChange={(e) =>
                                  setEditRepsDraft(e.target.value.replace(/[^\d]/g, ''))
                                }
                                onBlur={() =>
                                  setEditRepsDraft(
                                    String(Math.max(log.trackingMode === 'duration' ? 0 : 1, Number.parseInt(editRepsDraft, 10) || (log.trackingMode === 'duration' ? 0 : 1))),
                                  )
                                }
                                className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 font-mono text-sm text-slate-100"
                              />
                            </label>
                          </div>
                          {editError && <p className="text-xs text-rose-300">{editError}</p>}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/15 px-3 text-xs text-slate-200"
                            >
                              <X className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => commitEdit(log)}
                              className="flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-[#090D16]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Update
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
