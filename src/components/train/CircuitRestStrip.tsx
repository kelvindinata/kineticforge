import { useEffect, useState } from 'react';
import { Camera, Check, Minus, Plus, SkipForward } from 'lucide-react';
import type { ExerciseDefinition } from '../../data/exercises';
import type { RepConfidence } from '../../types/domain';

export interface CircuitRestDraft {
  reps: number;
  weightKg: number;
  repConfidence: RepConfidence;
}

interface CircuitRestStripProps {
  exercise: ExerciseDefinition;
  restSecondsLeft: number;
  nextExerciseName: string | null;
  initialReps: number;
  initialWeightKg: number;
  initialConfidence: RepConfidence;
  isHold?: boolean;
  weightStepKg?: number;
  onChange: (draft: CircuitRestDraft) => void;
  onSkipRest: () => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function CircuitRestStrip({
  exercise,
  restSecondsLeft,
  nextExerciseName,
  initialReps,
  initialWeightKg,
  initialConfidence,
  isHold = false,
  weightStepKg = 2,
  onChange,
  onSkipRest,
}: CircuitRestStripProps) {
  const [reps, setReps] = useState(initialReps);
  const [weightKg, setWeightKg] = useState(initialWeightKg);
  const [repConfidence, setRepConfidence] = useState<RepConfidence>(initialConfidence);

  useEffect(() => {
    setReps(initialReps);
    setWeightKg(initialWeightKg);
    setRepConfidence(initialConfidence);
  }, [exercise.id, initialReps, initialWeightKg, initialConfidence]);

  const showWeight = exercise.loadMode !== 'bw_tiered';
  const weightUnit = exercise.loadMode === 'db_per_hand' ? 'kg/hand' : 'kg';

  const commitDraft = (nextReps: number, nextWeight: number, nextConf: RepConfidence) => {
    const safeReps = Math.max(0, nextReps);
    const safeWeight = Math.max(0, Math.round(nextWeight * 100) / 100);
    setReps(safeReps);
    setWeightKg(safeWeight);
    setRepConfidence(nextConf);
    onChange({ reps: safeReps, weightKg: safeWeight, repConfidence: nextConf });
  };

  const badgeText = isHold
    ? 'Hold complete'
    : repConfidence === 'camera_auto'
      ? 'Camera Auto'
      : repConfidence === 'confirmed'
        ? 'Confirmed'
        : 'Tap to log';

  return (
    <section
      data-testid="circuit-rest-strip"
      aria-label="Rest and Quick Log"
      className="space-y-3 rounded-2xl border border-teal-400/45 bg-teal-950/60 p-3.5 text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-teal-300">
            Rest · <span className="tabular-nums text-base text-white">{formatClock(restSecondsLeft)}</span>
          </p>
          {nextExerciseName && (
            <p className="text-xs text-teal-100/90">Next: {nextExerciseName}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onSkipRest}
          className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/25 bg-[#090D16]/60 px-3 text-xs font-semibold text-white hover:bg-white/10"
        >
          <SkipForward className="h-4 w-4" />
          Skip Rest
        </button>
      </div>

      <div className="space-y-2.5 rounded-xl border border-white/15 bg-[#090D16]/80 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-white">Just done: {exercise.name}</p>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              repConfidence === 'camera_auto'
                ? 'bg-teal-500/20 text-teal-200'
                : repConfidence === 'confirmed' || isHold
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-amber-500/20 text-amber-200'
            }`}
          >
            {repConfidence === 'camera_auto' && <Camera className="h-3 w-3" />}
            {(repConfidence === 'confirmed' || isHold) && <Check className="h-3 w-3" />}
            {badgeText}
          </span>
        </div>

        {!isHold && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {/* Reps Stepper */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111827] px-2.5 py-1.5">
              <span className="text-xs font-semibold text-slate-300">Reps</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease reps"
                  onClick={() => commitDraft(reps - 1, weightKg, 'confirmed')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#090D16] text-white hover:bg-white/10"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span
                  data-testid="rest-strip-reps"
                  className="min-w-[2.5rem] text-center font-mono text-lg font-bold tabular-nums text-white"
                >
                  {reps}
                </span>
                <button
                  type="button"
                  aria-label="Increase reps"
                  onClick={() => commitDraft(reps + 1, weightKg, 'confirmed')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* External Weight Stepper (hidden for bodyweight moves) */}
            {showWeight && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111827] px-2.5 py-1.5">
                <span className="text-xs font-semibold text-slate-300">Weight</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Decrease weight"
                    onClick={() => commitDraft(reps, weightKg - weightStepKg, 'confirmed')}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 bg-[#090D16] text-white hover:bg-white/10"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span
                    data-testid="rest-strip-weight"
                    className="min-w-[4rem] text-center font-mono text-sm font-bold tabular-nums text-white"
                  >
                    {weightKg} {weightUnit}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase weight"
                    onClick={() => commitDraft(reps, weightKg + weightStepKg, 'confirmed')}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <p className="text-[11px] text-slate-400">
          Auto-saves and advances when rest hits 0:00 — leave untouched to fill later on recap.
        </p>
      </div>
    </section>
  );
}
