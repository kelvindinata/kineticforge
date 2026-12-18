import { useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react';
import type { ExerciseDefinition } from '../../data/exercises';
import { formatWeightKg, parseDecimalWeight } from '../../engines/workoutPlanner';
import { useAppStore } from '../../state/useAppStore';

interface ConfirmSetBarProps {
  exercise: ExerciseDefinition;
  onSaved: (result: { isNewPR?: boolean; prReason?: string | null }) => void;
}

export function ConfirmSetBar({ exercise, onSaved }: ConfirmSetBarProps) {
  const { pendingSet, isSavingSet, updatePendingSet, discardPendingSet, confirmSavePendingSet } =
    useAppStore();
  const [validationError, setValidationError] = useState<string | null>(null);
  const [repsDraft, setRepsDraft] = useState<string>(() => String(pendingSet?.reps ?? 1));

  useEffect(() => {
    if (pendingSet) {
      setRepsDraft(String(pendingSet.reps));
    }
  }, [pendingSet?.clientToken, pendingSet?.reps]);

  if (!pendingSet) return null;

  const minimum = pendingSet.trackingMode === 'duration' ? 0 : 1;
  const commitRepsDraft = (raw: string): number => {
    const parsed = Number.parseInt(raw, 10);
    const valid = Number.isFinite(parsed) && parsed >= minimum ? parsed : minimum;
    setRepsDraft(String(valid));
    updatePendingSet({ reps: valid });
    return valid;
  };

  const handleSave = async () => {
    if (isSavingSet) return;
    const parsed = parseDecimalWeight(pendingSet.enteredWeightRaw, exercise.loadMode);
    if (!parsed.ok) {
      setValidationError(parsed.error);
      return;
    }
    const finalReps = commitRepsDraft(repsDraft);
    setValidationError(null);
    const res = await confirmSavePendingSet(parsed.valueKg, finalReps);
    if (res.ok && !res.duplicateIgnored) {
      onSaved({ isNewPR: res.isNewPR, prReason: res.prReason });
    }
  };

  const assessment = pendingSet.formAssessment;

  return (
    <div
      data-testid="confirm-set-bar"
      className="w-full min-w-0 overflow-hidden rounded-2xl border-2 border-amber-500/60 bg-[#111827] p-3 shadow-xl sm:p-3.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Confirm & Save Set
            </p>
            <p className="truncate text-xs text-slate-300">{exercise.name}</p>
          </div>
          <div className="flex shrink-0 rounded-lg border border-white/10 bg-[#090D16] p-0.5 text-[11px] font-semibold">
            {(['working', 'warmup'] as const).map((kind) => {
              const active = (pendingSet.setType ?? 'working') === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updatePendingSet({ setType: kind })}
                  className={`min-h-[30px] rounded-md px-2 ${
                    active ? 'bg-amber-500 text-[#090D16]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {kind === 'working' ? 'Working' : 'Warm-Up'}
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          disabled={isSavingSet}
          onClick={discardPendingSet}
          aria-label="Discard pending set"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1E293B] text-slate-400 hover:text-rose-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Form Assessment Summary */}
      {assessment && (
        <div
          className={`mb-3 rounded-xl border p-2.5 text-xs ${
            assessment.status === 'assessed'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
              : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
          }`}
        >
          {assessment.status === 'assessed' ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Form Score: <span className="tabular-nums text-sm">{assessment.score}/100</span>
                </span>
                <span className="tabular-nums text-[11px] text-emerald-200/80">
                  {assessment.assessedReps}/{assessment.repsCounted} reps assessed
                </span>
              </div>
              <p className="text-emerald-100/90">{assessment.praise}</p>
              <p className="text-slate-200">Next set: {assessment.correction}</p>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                Unable to assess form
              </p>
              <p className="text-amber-100/90">{assessment.reason}</p>
              <p className="text-slate-300">{assessment.positioningTip}</p>
            </div>
          )}
        </div>
      )}

      {/* Non-blocking Vault Warning */}
      {pendingSet.vaultError && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {pendingSet.vaultError}
        </div>
      )}

      {/* Editable Weight & Reps */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <label className="min-w-0 space-y-1">
          <span className="block truncate text-[11px] text-slate-400">
            Weight ({exercise.loadMode === 'db_per_hand' ? 'kg/hand' : exercise.loadMode === 'bw_tiered' ? '-kg/0/+kg' : 'kg total'})
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Confirm weight kg"
            value={pendingSet.enteredWeightRaw}
            onChange={(e) => updatePendingSet({ enteredWeightRaw: e.target.value, saveError: null })}
            className="min-h-[44px] w-full min-w-0 rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-sm text-slate-100 tabular-nums"
          />
        </label>

        <div className="min-w-0 space-y-1">
          <span className="block truncate text-[11px] text-slate-400">{minimum === 0 ? 'Reps (0 = not recorded)' : 'Reps (editable)'}</span>
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              aria-label="Decrease pending reps"
              onClick={() => updatePendingSet({ reps: Math.max(minimum, pendingSet.reps - 1) })}
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#1E293B] text-slate-100 sm:w-11"
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Confirm reps"
              value={repsDraft}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '');
                setRepsDraft(raw);
                if (Number.isSafeInteger(Number(raw)) && raw !== '' && Number(raw) >= minimum) updatePendingSet({ reps: Number(raw) });
              }}
              onBlur={() => commitRepsDraft(repsDraft)}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/15 bg-[#090D16] text-center font-mono text-base font-bold text-slate-100 tabular-nums"
            />
            <button
              type="button"
              aria-label="Increase pending reps"
              onClick={() => updatePendingSet({ reps: pendingSet.reps + 1 })}
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#1E293B] text-slate-100 sm:w-11"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {(validationError || pendingSet.saveError) && (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
        >
          {validationError ?? pendingSet.saveError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-[11px] text-slate-400 tabular-nums">
          {(() => {
            const p = parseDecimalWeight(pendingSet.enteredWeightRaw, exercise.loadMode);
            return p.ok ? (minimum === 0 && pendingSet.reps === 0 ? 'Timed interval · reps not recorded' : `${formatWeightKg(p.valueKg, exercise.loadMode)} × ${pendingSet.reps}`) : 'Check weight';
          })()}
        </span>
        <button
          type="button"
          onClick={handleSave}
          disabled={isSavingSet}
          className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-[#090D16] hover:bg-emerald-400 disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          {pendingSet.saveError ? 'Retry Save Set' : 'Save Set'}
        </button>
      </div>
    </div>
  );
}
