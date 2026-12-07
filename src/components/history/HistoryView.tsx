import { useState } from 'react';
import { Award, Check, Pencil, Trash2, X } from 'lucide-react';
import { getExerciseById } from '../../data/exercises';
import { formatWeightKg, parseDecimalWeight } from '../../engines/workoutPlanner';
import { useAppStore } from '../../state/useAppStore';
import type { WorkoutSetLog } from '../../types/domain';

export function HistoryView() {
  const { state, prMap, editLoggedSet, removeLoggedSet } = useAppStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWeight, setEditWeight] = useState('');
  const [editRepsDraft, setEditRepsDraft] = useState('8');
  const [editError, setEditError] = useState<string | null>(null);

  const sortedLogs = [...state.workoutLogs].sort((a, b) =>
    b.timestampIso.localeCompare(a.timestampIso),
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
    const parsedReps = Math.max(1, Number.parseInt(editRepsDraft, 10) || 1);
    const res = editLoggedSet(log.id, parsed.valueKg, parsedReps);
    if (!res.ok) {
      setEditError(res.error ?? 'Failed to update set.');
      return;
    }
    setEditingId(null);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pb-24 pt-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-100">Workout History & PRs</h2>
          <p className="text-xs text-slate-400">
            Editing or deleting any set automatically recalculates your Personal Records.
          </p>
        </div>
        <span className="rounded-xl border border-white/10 bg-[#111827] px-3 py-1.5 font-mono text-xs text-amber-300 tabular-nums">
          {state.workoutLogs.length} sets
        </span>
      </div>

      {sortedLogs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#111827] p-8 text-center text-xs text-slate-400">
          No sets logged yet. Complete a set on the <strong className="text-slate-200">Train</strong> tab to start tracking Progressive Overload PRs.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {sortedLogs.map((log) => {
            const ex = getExerciseById(log.exerciseId);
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
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-300"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete set ${log.id}`}
                        onClick={() => removeLoggedSet(log.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {!isEditing ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs text-slate-200 tabular-nums">
                    <span>{formatWeightKg(log.enteredWeightKg, log.loadMode)}</span>
                    <span>× {log.reps} reps</span>
                    {log.volumeKg > 0 && (
                      <span className="text-slate-400">Vol: {log.volumeKg.toFixed(2)} kg</span>
                    )}
                    {typeof log.estimated1RM === 'number' && (
                      <span className="text-cyan-300">Est 1RM: {log.estimated1RM.toFixed(2)} kg</span>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-[11px]">
                        <span className="text-slate-400">Weight (kg)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editWeight}
                          onChange={(e) => setEditWeight(e.target.value)}
                          className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 font-mono text-sm text-slate-100"
                        />
                      </label>
                      <label className="space-y-1 text-[11px]">
                        <span className="text-slate-400">Reps</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editRepsDraft}
                          onChange={(e) => setEditRepsDraft(e.target.value.replace(/[^\d]/g, ''))}
                          onBlur={() => setEditRepsDraft(String(Math.max(1, Number.parseInt(editRepsDraft, 10) || 1)))}
                          className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 font-mono text-sm text-slate-100"
                        />
                      </label>
                    </div>
                    {editError && <p className="text-xs text-rose-300">{editError}</p>}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/15 px-3 text-xs text-slate-300"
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
      )}
    </div>
  );
}
