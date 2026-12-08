import { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  Check,
  Clock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Wrench,
  X,
} from 'lucide-react';
import { BUILT_IN_TOOLS, GEAR_PRESETS } from '../../data/equipment';
import { SPLIT_TEMPLATES } from '../../data/splits';
import {
  getAllAvailableExercises,
  resolveDayPlan,
  type ResolvedWorkoutDay,
} from '../../engines/planEngine';
import { todayDateKey, useAppStore } from '../../state/useAppStore';
import type { CustomTool, DifficultyLevel } from '../../types/domain';

interface PlanViewProps {
  onLaunchTrain: () => void;
}

function getCurrentWeekDates(): string[] {
  const now = new Date();
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return todayDateKey(d);
  });
}

export function PlanView({ onLaunchTrain }: PlanViewProps) {
  const { state, updatePlan, startWorkoutQueue, setBanner } = useAppStore();
  const [section, setSection] = useState<'schedule' | 'tools' | 'rules'>('schedule');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => todayDateKey());
  const [swapModalTarget, setSwapModalTarget] = useState<{ dateKey: string; originalId: string } | null>(null);
  const [newToolName, setNewToolName] = useState('');
  const [newToolCat, setNewToolCat] = useState<CustomTool['category']>('weighted');
  const [newExName, setNewExName] = useState('');
  const [newExToolId, setNewExToolId] = useState('');
  const [maxWeightDraft, setMaxWeightDraft] = useState(
    state.plan.maxHomeWeightKg ? String(state.plan.maxHomeWeightKg) : '',
  );

  const weekDates = useMemo(() => getCurrentWeekDates(), []);
  const weekPlans = useMemo(
    () => weekDates.map((dk) => resolveDayPlan(state.plan, dk, state.workoutLogs)),
    [weekDates, state.plan, state.workoutLogs],
  );
  const selectedDay: ResolvedWorkoutDay =
    weekPlans.find((d) => d.dateKey === selectedDateKey) ?? weekPlans[0];
  const catalog = useMemo(() => getAllAvailableExercises(state.plan), [state.plan]);

  const handleStartDay = (day: ResolvedWorkoutDay) => {
    if (day.exercises.length === 0) return;
    startWorkoutQueue({
      dateKey: day.dateKey,
      focusLabel: `${day.dayName}: ${day.focusLabel}`,
      items: day.exercises,
    });
    setBanner({
      kind: 'success',
      text: `Loaded ${day.exercises.length} exercises for ${day.dayName} (${day.focusLabel}) into Train!`,
    });
    onLaunchTrain();
  };

  const toggleTool = (toolId: string) => {
    updatePlan((prev) => {
      const has = prev.ownedToolIds.includes(toolId);
      return {
        ...prev,
        ownedToolIds: has
          ? prev.ownedToolIds.filter((id) => id !== toolId)
          : [...prev.ownedToolIds, toolId],
      };
    });
  };

  const handleAddCustomTool = () => {
    const trimmed = newToolName.trim();
    if (!trimmed) return;
    const id = `custom_tool_${Date.now()}`;
    updatePlan((prev) => ({
      ...prev,
      customTools: [...prev.customTools, { id, name: trimmed, category: newToolCat }],
      ownedToolIds: [...prev.ownedToolIds, id],
    }));
    setNewToolName('');
    setBanner({ kind: 'success', text: `Added "${trimmed}" to My Gym Tools.` });
  };

  const handleAddCustomExercise = () => {
    const trimmed = newExName.trim();
    if (!trimmed) return;
    const id = `custom_ex_${Date.now()}`;
    updatePlan((prev) => ({
      ...prev,
      customExercises: [
        ...prev.customExercises,
        {
          id,
          name: trimmed,
          category: 'strength',
          loadMode: 'bb_total',
          movementPattern: 'squat',
          requiredToolIds: newExToolId ? [newExToolId] : [],
          difficulty: prev.difficultyLevel,
          cues: ['Controlled 2s lowering, strong 1s drive.'],
        },
      ],
    }));
    setNewExName('');
    setBanner({ kind: 'success', text: `Added custom exercise "${trimmed}". You can now swap it into any day.` });
  };

  const applyDateSwap = (dateKey: string, originalId: string, replacementId: string) => {
    updatePlan((prev) => ({
      ...prev,
      dateOverrides: {
        ...prev.dateOverrides,
        [dateKey]: {
          ...prev.dateOverrides[dateKey],
          replacedExercises: {
            ...(prev.dateOverrides[dateKey]?.replacedExercises ?? {}),
            [originalId]: replacementId,
          },
        },
      },
    }));
    setSwapModalTarget(null);
  };

  const toggleRestDayOverride = (day: ResolvedWorkoutDay) => {
    updatePlan((prev) => ({
      ...prev,
      dateOverrides: {
        ...prev.dateOverrides,
        [day.dateKey]: {
          ...prev.dateOverrides[day.dateKey],
          isRestDay: !day.isRestDay,
          focusLabel: !day.isRestDay ? 'Recovery / Rest Day (Today Only)' : undefined,
        },
      },
    }));
  };

  const resetDateOverride = (dateKey: string) => {
    updatePlan((prev) => {
      const next = { ...prev.dateOverrides };
      delete next[dateKey];
      return { ...prev, dateOverrides: next };
    });
  };

  const toggleExcludeExercise = (exId: string) => {
    updatePlan((prev) => {
      const exists = prev.excludedExerciseIds.includes(exId);
      return {
        ...prev,
        excludedExerciseIds: exists
          ? prev.excludedExerciseIds.filter((x) => x !== exId)
          : [...prev.excludedExerciseIds, exId],
      };
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 pb-24 pt-3">
      {/* Header & Section Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">Adaptive Strength Plan</h2>
          <p className="text-xs text-slate-400">
            Auto-populates daily workouts based on your tools, level, and time cap.
          </p>
        </div>
        <div className="flex rounded-xl border border-white/10 bg-[#111827] p-1 text-xs">
          {(
            [
              { id: 'schedule', label: 'Calendar' },
              { id: 'tools', label: 'My Tools' },
              { id: 'rules', label: 'Caps & Exclusions' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[38px] rounded-lg px-3 font-semibold ${
                section === t.id ? 'bg-amber-500 text-[#090D16]' : 'text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split & Difficulty Selector Bar */}
      <div className="grid gap-2.5 rounded-2xl border border-white/10 bg-[#111827] p-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Weekly Split Template</span>
          <select
            aria-label="Weekly split template"
            value={state.plan.selectedSplitId}
            onChange={(e) => updatePlan((p) => ({ ...p, selectedSplitId: e.target.value }))}
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#090D16] px-3 font-semibold text-slate-100"
          >
            {SPLIT_TEMPLATES.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name} ({sp.daysPerWeek}d/wk)
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1 text-xs">
          <span className="block text-slate-400">Exercise Difficulty Level</span>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#090D16] p-1">
            {(['beginner', 'intermediate', 'expert'] as DifficultyLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => updatePlan((p) => ({ ...p, difficultyLevel: lvl }))}
                className={`min-h-[38px] rounded-lg capitalize font-semibold ${
                  state.plan.difficultyLevel === lvl
                    ? 'bg-cyan-500 text-[#090D16]'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SECTION 1: 7-Day Calendar & Auto-Populated Daily Queue */}
      {section === 'schedule' && (
        <div className="space-y-3">
          {/* 7-Day Strip */}
          <div className="grid grid-cols-7 gap-1.5">
            {weekPlans.map((day) => {
              const active = day.dateKey === selectedDay.dateKey;
              const isToday = day.dateKey === todayDateKey();
              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(day.dateKey)}
                  className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border p-1.5 text-center transition ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-white/10 bg-[#111827] text-slate-300'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase">{day.dayName}</span>
                  <span className="font-mono text-xs tabular-nums">{day.dateKey.slice(8)}</span>
                  <span className="mt-0.5 text-[9px] text-slate-400">
                    {day.isRestDay ? 'Rest' : `${day.exercises.length} ex`}
                  </span>
                  {isToday && <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                </button>
              );
            })}
          </div>

          {/* Selected Day Card */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-slate-100">
                    {selectedDay.dayName} ({selectedDay.dateKey}) — {selectedDay.focusLabel}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {selectedDay.isRestDay
                    ? 'Recovery day — edits only apply to this specific calendar date.'
                    : `${selectedDay.exercises.length} exercises · ~${selectedDay.estimatedMinutes} min (cap ${state.plan.sessionMinutesCap}m)`}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleRestDayOverride(selectedDay)}
                  className="min-h-[38px] rounded-lg border border-white/15 bg-[#1E293B] px-2.5 text-[11px] font-semibold text-slate-200"
                >
                  {selectedDay.isRestDay ? 'Restore Workout Today' : 'Make Rest Day (Today Only)'}
                </button>
                {selectedDay.hasDateOverride && (
                  <button
                    type="button"
                    onClick={() => resetDateOverride(selectedDay.dateKey)}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Day
                  </button>
                )}
              </div>
            </div>

            {selectedDay.exercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 bg-[#090D16] p-5 text-center text-xs text-slate-400">
                Rest & mobility day. Tap &ldquo;Restore Workout Today&rdquo; or pick another day above.
              </div>
            ) : (
              <>
                <ol className="space-y-2">
                  {selectedDay.exercises.map((item, idx) => (
                    <li
                      key={`${item.originalId}-${idx}`}
                      className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#090D16] p-2.5"
                    >
                      <img
                        src={`${import.meta.env.BASE_URL}${item.exercise.startPhotoPath}`}
                        alt={item.exercise.name}
                        className="h-14 w-20 shrink-0 rounded-lg border border-white/10 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-amber-400">#{idx + 1}</span>
                          <span className="truncate text-sm font-bold text-slate-100">
                            {item.exercise.name}
                          </span>
                          {item.exercise.formScoringEnabled && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Pose AI
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-slate-300 tabular-nums">
                          {item.targetSets} sets × {item.targetReps} reps · {item.restSeconds}s rest
                        </p>
                        {item.swappedReason && (
                          <p className="text-[11px] text-cyan-300">{item.swappedReason}</p>
                        )}
                        {item.progressionTip && (
                          <p className="text-[11px] text-amber-300">{item.progressionTip}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSwapModalTarget({ dateKey: selectedDay.dateKey, originalId: item.originalId })
                        }
                        aria-label={`Swap ${item.exercise.name} for today`}
                        className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-[#1E293B] px-2.5 text-xs font-semibold text-slate-200"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Swap
                      </button>
                    </li>
                  ))}
                </ol>

                <button
                  type="button"
                  onClick={() => handleStartDay(selectedDay)}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-[#090D16] hover:bg-emerald-400"
                >
                  <Play className="h-4 w-4" />
                  Start {selectedDay.dayName}&rsquo;s Workout in Train ({selectedDay.exercises.length} Exercises)
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: My Gym Tools & Custom Exercises */}
      {section === 'tools' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-100">
              <Wrench className="h-4 w-4 text-amber-400" />
              Quick Gear Presets
            </h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {GEAR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updatePlan((p) => ({
                      ...p,
                      ownedToolIds: [...preset.toolIds, ...p.customTools.map((t) => t.id)],
                    }))
                  }
                  className="min-h-[54px] rounded-xl border border-white/15 bg-[#090D16] p-2.5 text-left hover:border-amber-400/50"
                >
                  <p className="text-xs font-bold text-slate-100">{preset.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{preset.description}</p>
                </button>
              ))}
            </div>

            <h4 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Owned Equipment Checklist (Updates Calendar Automatically)
            </h4>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[...BUILT_IN_TOOLS, ...state.plan.customTools].map((tool) => {
                const owned = state.plan.ownedToolIds.includes(tool.id);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => toggleTool(tool.id)}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 text-left text-xs font-medium ${
                      owned
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-100'
                        : 'border-white/10 bg-[#090D16] text-slate-400'
                    }`}
                  >
                    <span className="truncate">{tool.name}</span>
                    {owned && <Check className="h-4 w-4 shrink-0 text-emerald-400" />}
                  </button>
                );
              })}
            </div>

            {/* Add Custom Tool */}
            <div className="mt-4 rounded-xl border border-white/10 bg-[#090D16] p-3">
              <p className="mb-2 text-xs font-semibold text-slate-200">Add Custom Gym Tool</p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newToolName}
                  onChange={(e) => setNewToolName(e.target.value)}
                  placeholder="e.g. 16kg Kettlebell, Sandbag..."
                  className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-[#111827] px-3 text-xs text-slate-100"
                />
                <select
                  value={newToolCat}
                  onChange={(e) => setNewToolCat(e.target.value as CustomTool['category'])}
                  className="min-h-[44px] rounded-xl border border-white/15 bg-[#111827] px-2.5 text-xs text-slate-100"
                >
                  <option value="weighted">Weighted</option>
                  <option value="calisthenics">Calisthenics</option>
                  <option value="pull">Pull</option>
                  <option value="push">Push</option>
                  <option value="conditioning">Conditioning</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddCustomTool}
                  className="flex min-h-[44px] items-center gap-1 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-[#090D16]"
                >
                  <Plus className="h-4 w-4" />
                  Add Tool
                </button>
              </div>
            </div>

            {/* Add Custom Exercise */}
            <div className="mt-3 rounded-xl border border-white/10 bg-[#090D16] p-3">
              <p className="mb-2 text-xs font-semibold text-slate-200">Add Custom Exercise Using Your Tools</p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newExName}
                  onChange={(e) => setNewExName(e.target.value)}
                  placeholder="e.g. Kettlebell Swing, Ring Dip..."
                  className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-[#111827] px-3 text-xs text-slate-100"
                />
                <select
                  value={newExToolId}
                  onChange={(e) => setNewExToolId(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-white/15 bg-[#111827] px-2.5 text-xs text-slate-100"
                >
                  <option value="">Bodyweight (No tool)</option>
                  {[...BUILT_IN_TOOLS, ...state.plan.customTools].map((t) => (
                    <option key={t.id} value={t.id}>
                      Requires: {t.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddCustomExercise}
                  className="flex min-h-[44px] items-center gap-1 rounded-xl bg-cyan-500 px-3.5 text-xs font-bold text-[#090D16]"
                >
                  <Plus className="h-4 w-4" />
                  Add Exercise
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: Adaptive Caps & Exercise Exclusions */}
      {section === 'rules' && (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-[#111827] p-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Clock className="h-4 w-4 text-cyan-400" />
                Session Time Cap
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {([20, 35, 45, 60] as const).map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => updatePlan((p) => ({ ...p, sessionMinutesCap: mins }))}
                    className={`min-h-[44px] rounded-xl border font-mono text-xs font-bold tabular-nums ${
                      state.plan.sessionMinutesCap === mins
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-white/10 bg-[#090D16] text-slate-300'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <span className="font-semibold text-slate-200">Max Home Weight Cap (Optional kg)</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={maxWeightDraft}
                  onChange={(e) => setMaxWeightDraft(e.target.value)}
                  placeholder="e.g. 25"
                  className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-[#090D16] px-3 font-mono text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const n = Number(maxWeightDraft.replace(',', '.'));
                    updatePlan((p) => ({
                      ...p,
                      maxHomeWeightKg: Number.isFinite(n) && n > 0 ? n : null,
                    }));
                    setBanner({ kind: 'success', text: 'Updated home weight cap.' });
                  }}
                  className="min-h-[44px] rounded-xl bg-amber-500 px-3.5 font-bold text-[#090D16]"
                >
                  Save
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Ban className="h-4 w-4 text-rose-400" />
              Exclude Exercises (Auto-Substitutes Safe Alternative)
            </h4>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {catalog.map((ex) => {
                const excluded = state.plan.excludedExerciseIds.includes(ex.id);
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => toggleExcludeExercise(ex.id)}
                    className={`min-h-[42px] rounded-xl border px-2.5 text-left text-xs ${
                      excluded
                        ? 'border-rose-500/50 bg-rose-500/15 text-rose-200 line-through'
                        : 'border-white/10 bg-[#090D16] text-slate-300'
                    }`}
                  >
                    {ex.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Date-Only Exercise Swap Modal */}
      {swapModalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Swap Exercise for Today"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4"
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-100">Swap Exercise ({swapModalTarget.dateKey} Only)</h3>
                <p className="text-[11px] text-slate-400">Reverts automatically next week.</p>
              </div>
              <button
                type="button"
                onClick={() => setSwapModalTarget(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E293B] text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {catalog.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => applyDateSwap(swapModalTarget.dateKey, swapModalTarget.originalId, ex.id)}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-white/10 bg-[#090D16] px-3 text-left text-xs font-semibold text-slate-100 hover:border-amber-400/50"
                >
                  <span>{ex.name}</span>
                  <span className="text-[10px] uppercase text-slate-400">{ex.difficulty}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
