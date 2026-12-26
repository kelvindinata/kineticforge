import { useMemo, useState } from 'react';
import { Camera, Clock, Play, Shuffle, Sparkles } from 'lucide-react';
import { CIRCUIT_SOURCE_TEMPLATES, type JointStressTag } from '../../data/circuitPool';
import {
  generateCircuitWorkout,
  type CircuitDurationMin,
  type CircuitEquipmentMode,
  type CircuitFocus,
  type GeneratedCircuitWorkout,
} from '../../engines/circuitGenerator';
import type { ResolvedWorkoutDay } from '../../engines/planEngine';
import type { PlanState, WorkoutSetLog } from '../../types/domain';
import { PlannedMuscleSummary } from '../plan/PlannedMuscleSummary';

interface CircuitStartCardProps {
  plan: PlanState;
  logs: WorkoutSetLog[];
  referenceDateKey: string;
  disabled?: boolean;
  onStartCircuit: (workout: GeneratedCircuitWorkout, cameraEnabled: boolean) => void;
}

const FOCUS_OPTIONS: Array<{ id: CircuitFocus; label: string }> = [
  { id: 'full_body', label: 'Full Body' },
  { id: 'hiit', label: 'HIIT' },
  { id: 'upper', label: 'Upper' },
  { id: 'lower', label: 'Lower' },
  { id: 'core', label: 'Core' },
];

const EQUIPMENT_OPTIONS: Array<{ id: CircuitEquipmentMode; label: string }> = [
  { id: 'none', label: 'No Gear' },
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'all_owned', label: 'All Owned' },
];

const DURATION_OPTIONS: CircuitDurationMin[] = [20, 30, 45, 60];

export function CircuitStartCard({
  plan,
  logs,
  referenceDateKey,
  disabled = false,
  onStartCircuit,
}: CircuitStartCardProps) {
  const [focus, setFocus] = useState<CircuitFocus>('full_body');
  const [equipment, setEquipment] = useState<CircuitEquipmentMode>(
    plan.ownedToolIds.includes('adjustable_dumbbells') ? 'dumbbells' : 'none',
  );
  const [durationMin, setDurationMin] = useState<CircuitDurationMin>(30);
  const [sourceTemplateId, setSourceTemplateId] = useState<string | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [avoidJointStress, setAvoidJointStress] = useState<JointStressTag[]>([]);
  const [seed, setSeed] = useState(1);

  const toggleJointFilter = (tag: JointStressTag) => {
    setAvoidJointStress((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const workout = useMemo(
    () =>
      generateCircuitWorkout({
        focus,
        equipment,
        durationMin,
        sourceTemplateId,
        avoidJointStress,
        plan,
        logs,
        referenceDateKey,
        seed,
      }),
    [focus, equipment, durationMin, sourceTemplateId, avoidJointStress, plan, logs, referenceDateKey, seed],
  );

  const summaryDay = useMemo<ResolvedWorkoutDay>(
    () => ({
      dateKey: referenceDateKey,
      dayIndex: 0,
      dayName: 'Circuit',
      focusLabel: workout.title,
      isRestDay: workout.queueItems.length === 0,
      hasDateOverride: false,
      estimatedMinutes: workout.durationMin,
      warmUp: workout.warmUp,
      exercises: workout.queueItems,
      cooldown: workout.cooldown,
    }),
    [referenceDateKey, workout],
  );

  const hasWaterBreak = workout.waterBreakAfterIndex !== null;

  return (
    <section
      data-testid="circuit-start-card"
      aria-label="Circuit Follow-Along Workout"
      className="space-y-3 rounded-2xl border border-amber-500/35 bg-[#111827] p-3.5 shadow-lg"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            Follow-Along Circuit
          </p>
          <h2 className="mt-0.5 text-base font-bold text-slate-100">{workout.title}</h2>
          <p className="text-xs text-slate-400 tabular-nums">
            {workout.workSec}s work / {workout.restSec}s rest · {workout.queueItems.length} intervals
            {hasWaterBreak ? ' · 60s water break' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCameraEnabled((v) => !v)}
          className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
            cameraEnabled
              ? 'border-teal-400/60 bg-teal-500/20 text-teal-200'
              : 'border-white/15 bg-[#090D16] text-slate-300 hover:bg-white/5'
          }`}
          aria-pressed={cameraEnabled}
        >
          {cameraEnabled ? <Camera className="h-4 w-4 shrink-0" /> : <Clock className="h-4 w-4 shrink-0" />}
          <span>{cameraEnabled ? 'Camera Auto-Fill (Fixed 45°)' : 'Timer Only'}</span>
        </button>
      </div>

      {/* Saved Video Reference Templates vs Mix & Match */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSourceTemplateId(null)}
          className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
            sourceTemplateId === null
              ? 'bg-amber-500 text-[#090D16]'
              : 'border border-white/10 bg-[#090D16] text-slate-300 hover:bg-white/5'
          }`}
        >
          Mix &amp; Match
        </button>
        {CIRCUIT_SOURCE_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => setSourceTemplateId(tpl.id)}
            className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
              sourceTemplateId === tpl.id
                ? 'bg-amber-500 text-[#090D16]'
                : 'border border-white/10 bg-[#090D16] text-slate-300 hover:bg-white/5'
            }`}
          >
            {tpl.title}
          </button>
        ))}
      </div>

      {sourceTemplateId === null && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Circuit focus">
            {FOCUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFocus(opt.id)}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                  focus === opt.id
                    ? 'border border-teal-400/60 bg-teal-500/20 text-teal-100'
                    : 'border border-white/10 bg-[#090D16] text-slate-300 hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Equipment and duration">
            {EQUIPMENT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEquipment(opt.id)}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                  equipment === opt.id
                    ? 'border border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : 'border border-white/10 bg-[#090D16] text-slate-300 hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {DURATION_OPTIONS.map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => setDurationMin(min)}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold tabular-nums ${
                  durationMin === min
                    ? 'border border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : 'border border-white/10 bg-[#090D16] text-slate-300 hover:bg-white/5'
                }`}
              >
                {min}m
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Joint-friendly filters">
            {(
              [
                { tag: 'knee', label: 'Knee-friendly' },
                { tag: 'low_back', label: 'Low-back-friendly' },
              ] as const
            ).map(({ tag, label }) => {
              const active = avoidJointStress.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleJointFilter(tag)}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                    active
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/10 bg-[#090D16] text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Arc Preview */}
      <div className="rounded-xl border border-white/10 bg-[#090D16]/70 p-2.5 text-xs text-slate-300">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Workout Arc {hasWaterBreak ? '· Standing first, floor after water break' : ''}
        </p>
        <ul className="space-y-1">
          <li className="flex justify-between text-slate-400">
            <span>Warm-Up</span>
            <span className="tabular-nums">{workout.warmUp.length} moves</span>
          </li>
          {workout.blocks.map((block, idx) => {
            const firstFloorIdx = workout.blocks.findIndex((b) => b.cameraZone === 'floor');
            const showBreakBefore = hasWaterBreak && idx === firstFloorIdx;
            return (
              <div key={block.id}>
                {showBreakBefore && (
                  <li className="my-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-200">
                    Water Break · 60s (optional: tilt phone down for floor moves)
                  </li>
                )}
                <li className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium text-slate-100">
                    {block.label}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                    {block.exerciseIds.length}×{block.rounds} · {block.cameraZone === 'floor' ? 'Floor' : 'Standing'}
                  </span>
                </li>
              </div>
            );
          })}
          <li className="flex justify-between text-slate-400">
            <span>Cool Down</span>
            <span className="tabular-nums">{workout.cooldown.length} moves</span>
          </li>
        </ul>
      </div>

      <PlannedMuscleSummary day={summaryDay} testId="circuit-muscle-summary" />

      <div className="flex flex-wrap gap-2">
        {sourceTemplateId === null && (
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            disabled={disabled}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#090D16] px-4 text-sm font-semibold text-slate-100 hover:bg-white/5 disabled:opacity-40"
          >
            <Shuffle className="h-4 w-4" />
            Shuffle
          </button>
        )}
        <button
          type="button"
          data-testid="start-circuit-btn"
          disabled={disabled || workout.queueItems.length === 0}
          onClick={() => onStartCircuit(workout, cameraEnabled)}
          className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-[#090D16] hover:bg-amber-400 disabled:opacity-40"
        >
          <Play className="h-4 w-4" />
          Start Circuit
        </button>
      </div>
    </section>
  );
}
