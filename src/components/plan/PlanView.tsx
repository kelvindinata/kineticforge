import { summarizePlannedMuscles } from '../../engines/plannedMuscles';
import { buildTimedPilot } from '../../engines/timedPilot';
import { PlannedMuscleSummary } from './PlannedMuscleSummary';
import { prefetchAnatomyGuides } from '../../adapters/offlineWarmup';
import { voiceCoach, playAudioCue, warmUpEssentialVoiceClips } from '../../adapters/audioCoach';
import { Library, Equipment } from '../Library';
import { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { BUILT_IN_TOOLS, GEAR_PRESETS } from '../../data/equipment';
import { DAY_WORKOUT_FOCUSES, SPLIT_TEMPLATES } from '../../data/splits';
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
  const { state, updatePlan, startWorkoutQueue, setBanner, activeQueue, updateGuard, interruptedDraft } = useAppStore();
  const [section, setSection] = useState<'schedule' | 'tools' | 'rules'>('schedule');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => todayDateKey());
  const [swapModalTarget, setSwapModalTarget] = useState<{ dateKey: string; originalId: string } | null>(null);
  const [addModalState, setAddModalState] = useState<{
    dateKey: string;
    filter: 'cardio_hiit' | 'all';
    wasRestDay: boolean;
  } | null>(null);
  const [showWarmupDetails, setShowWarmupDetails] = useState(false);
  const [showCooldownDetails, setShowCooldownDetails] = useState(false);
  const [newToolName, setNewToolName] = useState('');
  const [newToolCat, setNewToolCat] = useState<CustomTool['category']>('weighted');
  const [newExName, setNewExName] = useState('');
  const [newExToolId, setNewExToolId] = useState('');
  const [maxWeightDraft, setMaxWeightDraft] = useState(
    state.plan.maxHomeWeightKg ? String(state.plan.maxHomeWeightKg) : '',
  );

  const [stretching,setStretching]=useState(false);
  const rotation=state.settings.cooldownRotation??0;
  const weekDates = useMemo(() => getCurrentWeekDates(), []);
  const weekPlans = useMemo(
    () => weekDates.map((dk) => resolveDayPlan(state.plan, dk, state.workoutLogs,rotation,stretching)),
    [weekDates, state.plan, state.workoutLogs,rotation,stretching],
  );
  const selectedDay: ResolvedWorkoutDay =
    weekPlans.find((d) => d.dateKey === selectedDateKey) ?? weekPlans[0];
  const catalog = useMemo(() => getAllAvailableExercises(state.plan).filter(ex=>!ex.library), [state.plan]);

  const handleStartDay = (day: ResolvedWorkoutDay) => {
    if (day.exercises.length === 0) return;
    prefetchAnatomyGuides([...day.warmUp.map(step=>step.id),...day.exercises.map(item=>item.exercise.id),...day.cooldown.map(step=>step.id)]);
    voiceCoach.unlock();
    if (state.settings.voiceCoachMode !== 'off') {
      if (state.settings.voiceTimersEnabled !== false) playAudioCue('tick', (state.settings.voiceVolume ?? .9) * .45);
      void warmUpEssentialVoiceClips();
    }
    startWorkoutQueue({
      followAlong: true,
      dateKey: day.dateKey,
      focusLabel: `${day.dayName}: ${day.focusLabel}`,
      items: day.exercises,
      warmUp: day.warmUp,
      cooldown: day.cooldown,
      initialStage: day.warmUp.length > 0 ? 'warmup' : 'main',
    });
    setBanner({
      kind: 'success',
      text: `Loaded ${day.dayName} (${day.focusLabel}): Warm-Up → ${day.exercises.length} exercises → Cooldown!`,
    });
    onLaunchTrain();
  };

  const pilot = useMemo(() => buildTimedPilot(state.plan), [state.plan.excludedExerciseIds]);
  const launchPilot = () => {
    if (!pilot.items.length || activeQueue && activeQueue.stage !== 'done' || interruptedDraft ||
      updateGuard.isSetActive || updateGuard.hasPendingSetConfirmation || updateGuard.isFinalizingRecording || updateGuard.isSavingSet) return;
    voiceCoach.unlock();
    void warmUpEssentialVoiceClips();
    prefetchAnatomyGuides([...pilot.warmUp.map(s=>s.id), ...pilot.items.map(i=>i.exercise.id), ...pilot.cooldown.map(s=>s.id)]);
    startWorkoutQueue({ dateKey: todayDateKey(), focusLabel: 'Timed full-body test',
      followAlong: true, timedPilot: true, ...pilot, initialStage: 'warmup' });
    onLaunchTrain();
  };

  const addExerciseForDate = (dateKey: string, exerciseId: string, wasRestDay: boolean) => {
    const ex = getAllAvailableExercises(state.plan).find((e) => e.id === exerciseId);
    updatePlan((prev) => {
      const existing = prev.dateOverrides[dateKey];
      const nextAdded = [...(existing?.addedExerciseIds ?? []), exerciseId];
      return {
        ...prev,
        dateOverrides: {
          ...prev.dateOverrides,
          [dateKey]: {
            ...existing,
            isRestDay: wasRestDay ? false : existing?.isRestDay,
            focusLabel:
              wasRestDay && !existing?.focusLabel
                ? ex?.library ? ex.name : 'Home Cardio & HIIT (Today Only)'
                : existing?.focusLabel,
            addedExerciseIds: nextAdded,
          },
        },
      };
    });
    setAddModalState(null);
    if (ex) {
      setBanner({
        kind: 'success',
        text: `Added ${ex.name} to ${dateKey} (today only).`,
      });
    }
  };

  const removeAddedExerciseForDate = (dateKey: string, exerciseId: string) => {
    updatePlan((prev) => {
      const existing = prev.dateOverrides[dateKey];
      if (!existing?.addedExerciseIds) return prev;
      const idx = existing.addedExerciseIds.lastIndexOf(exerciseId);
      if (idx === -1) return prev;
      const nextAdded = existing.addedExerciseIds.filter((_, i) => i !== idx);
      return {
        ...prev,
        dateOverrides: {
          ...prev.dateOverrides,
          [dateKey]: {
            ...existing,
            addedExerciseIds: nextAdded,
          },
        },
      };
    });
  };

  const toggleTool = (toolId: string) => {
    updatePlan((prev) => {
      const has = prev.ownedToolIds.includes(toolId);
      return {
        ...prev,
        inventoryConfigured: true, ownedToolIds: has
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
      inventoryConfigured: true, ownedToolIds: [...prev.ownedToolIds, id],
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

      {section === 'schedule' && <section className="rounded-2xl border border-teal-500/40 bg-teal-950/60 p-4" data-testid="timed-pilot-card">
        <p className="text-[11px] font-bold uppercase tracking-widest text-teal-300">New · test workout</p>
        <h3 className="mt-1 text-lg font-bold">Hands-free full body</h3>
        <p className="mt-1 text-sm text-slate-200">No equipment · 40s work / 20s rest · {pilot.items.length} movements. Optional camera estimates your reps without stopping the timer.</p>
        <p className="mt-2 text-xs text-slate-300">{pilot.items.map(i=>i.exercise.name).join(' · ')}</p>
        <p className="mt-1 text-xs text-teal-200">Main targets: {summarizePlannedMuscles(pilot.items).regions.filter(r=>r.primarySets>0).map(r=>r.label).join(', ') || 'No available moves'}</p>
        <p className="mt-2 text-xs text-slate-400">Warm-up and cooldown included. Go at your own pace; pause or stop if uncomfortable. No changes to your weekly plan.</p>
        <button type="button" onClick={launchPilot}
          disabled={!pilot.items.length || !!interruptedDraft || !!activeQueue && activeQueue.stage !== 'done' || updateGuard.isSetActive || updateGuard.hasPendingSetConfirmation || updateGuard.isFinalizingRecording || updateGuard.isSavingSet}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-400 px-3 font-bold text-slate-950 disabled:opacity-50">
          <Play className="h-5 w-5" /> Start timed test
        </button>
      </section>}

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
                  aria-label={`${day.dayName} ${day.dateKey}`}
                  aria-pressed={active}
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

            <label className="mb-3 block text-xs font-semibold text-slate-300">
              Workout type · this date only
              <select value={state.plan.dateOverrides[selectedDay.dateKey]?.workoutFocusId ?? ''}
                onChange={(event) => {
                  const workoutFocusId = event.target.value || undefined;
                  updatePlan(prev => ({
                    ...prev,
                    dateOverrides: { ...prev.dateOverrides, [selectedDay.dateKey]: {
                      ...prev.dateOverrides[selectedDay.dateKey], workoutFocusId, focusLabel: undefined,
                      isRestDay: undefined,
                    } },
                  }));
                }}
                className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#090D16] px-3">
                <option value="">Use weekly split</option>
                {DAY_WORKOUT_FOCUSES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <PlannedMuscleSummary day={selectedDay}/>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={stretching} onChange={e=>setStretching(e.target.checked)}/>Extended stretching cooldown</label>
            <Library action={'Add to '+selectedDay.dayName} choose={id=>addExerciseForDate(selectedDay.dateKey,id,selectedDay.isRestDay)} />
            {selectedDay.exercises.length === 0 ? (
              <div className="space-y-3 rounded-xl border border-dashed border-white/10 bg-[#090D16] p-5 text-center text-xs text-slate-400">
                <p>Rest &amp; mobility day. Tap &ldquo;Restore Workout Today&rdquo; or add a quick home cardio session below.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setAddModalState({
                        dateKey: selectedDay.dateKey,
                        filter: 'cardio_hiit',
                        wasRestDay: true,
                      })
                    }
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Flame className="h-4 w-4" />
                    + Add Home Cardio / HIIT Today
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Warm-Up Block (Before Workout) */}
                {selectedDay.warmUp.length > 0 && (
                  <div className="mb-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-2.5">
                    <button
                      type="button"
                      onClick={() => setShowWarmupDetails((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <Flame className="h-4 w-4 text-amber-400" />
                        <div>
                          <p className="text-xs font-bold text-amber-200">
                            1. Warm-Up Before Workout ({selectedDay.warmUp.length} moves)
                          </p>
                          <p className="font-mono text-[11px] text-amber-100/75 tabular-nums">
                            ~{Math.ceil(selectedDay.warmUp.reduce((s, r) => s + r.durationSec, 0) / 60)} min dynamic mobility &amp; activation
                          </p>
                        </div>
                      </div>
                      {showWarmupDetails ? (
                        <ChevronUp className="h-4 w-4 text-amber-300" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-amber-300" />
                      )}
                    </button>
                    {showWarmupDetails && (
                      <ul className="mt-2 space-y-1.5 border-t border-amber-500/20 pt-2 text-xs">
                        {selectedDay.warmUp.map((step) => (
                          <li key={step.id} className="flex items-start justify-between gap-2 text-slate-200">
                            <span>
                              {state.settings.voiceLanguage === 'id-ID' ? step.nameId : step.name}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-amber-300 tabular-nums">
                              {step.durationSec}s
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <ol className="space-y-2">
                  {selectedDay.exercises.map((item, idx) => {
                    const isAdded = item.originalId.startsWith('added_');
                    const isCardioHiit = item.exercise.category === 'cardio' || item.exercise.category === 'hiit';
                    return (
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
                            {isCardioHiit && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                                {item.exercise.category}
                              </span>
                            )}
                            {item.exercise.formScoringEnabled && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                Pose AI
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-xs text-slate-300 tabular-nums">
                            {isCardioHiit && item.exercise.defaultWorkSec
                              ? `${item.targetSets} rounds × ${item.exercise.defaultWorkSec}s work / ${item.restSeconds}s rest`
                              : `${item.targetSets} sets × ${item.targetReps} reps · ${item.restSeconds}s rest`}
                          </p>
                          {item.swappedReason && (
                            <p className="text-[11px] text-cyan-300">{item.swappedReason}</p>
                          )}
                          {item.progressionTip && (
                            <p className="text-[11px] text-amber-300">{item.progressionTip}</p>
                          )}
                        </div>
                        {isAdded ? (
                          <button
                            type="button"
                            onClick={() => removeAddedExerciseForDate(selectedDay.dateKey, item.exercise.id)}
                            aria-label={`Remove ${item.exercise.name} from today`}
                            className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        ) : (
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
                        )}
                      </li>
                    );
                  })}
                </ol>

                {/* Add Cardio / HIIT Finisher or Extra Exercise Buttons */}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setAddModalState({
                        dateKey: selectedDay.dateKey,
                        filter: 'cardio_hiit',
                        wasRestDay: false,
                      })
                    }
                    className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    + Add Cardio / HIIT
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAddModalState({
                        dateKey: selectedDay.dateKey,
                        filter: 'all',
                        wasRestDay: false,
                      })
                    }
                    className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#1E293B] px-3 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    + Add Extra Exercise
                  </button>
                </div>

                {/* Cooldown Stretch Block (After Workout) */}
                {selectedDay.cooldown.length > 0 && (
                  <div className="mt-3 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-2.5">
                    <button
                      type="button"
                      onClick={() => setShowCooldownDetails((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-cyan-400" />
                        <div>
                          <p className="text-xs font-bold text-cyan-200">
                            3. Cooldown Stretch After Workout ({selectedDay.cooldown.length} stretches)
                          </p>
                          <p className="font-mono text-[11px] text-cyan-100/75 tabular-nums">
                            ~{Math.ceil(selectedDay.cooldown.reduce((s, r) => s + r.durationSec, 0) / 60)} min static stretch &amp; recovery breathing
                          </p>
                        </div>
                      </div>
                      {showCooldownDetails ? (
                        <ChevronUp className="h-4 w-4 text-cyan-300" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-cyan-300" />
                      )}
                    </button>
                    {showCooldownDetails && (
                      <ul className="mt-2 space-y-1.5 border-t border-cyan-500/20 pt-2 text-xs">
                        {selectedDay.cooldown.map((step) => (
                          <li key={step.id} className="flex items-start justify-between gap-2 text-slate-200">
                            <span>
                              {state.settings.voiceLanguage === 'id-ID' ? step.nameId : step.name}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-cyan-300 tabular-nums">
                              {step.durationSec}s
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleStartDay(selectedDay)}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-[#090D16] hover:bg-emerald-400"
                >
                  <Play className="h-4 w-4" />
                  Start {selectedDay.dayName}&rsquo;s Workout (Warm-Up → {selectedDay.exercises.length} Ex → Cooldown)
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {section==='tools' && <Equipment />}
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
                      inventoryConfigured: true, ownedToolIds: [...preset.toolIds, ...p.customTools.map((t) => t.id)],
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

      {/* Date-Only Add Cardio / HIIT or Extra Exercise Modal */}
      {addModalState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Exercise for Today"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4"
        >
          <div className="max-h-[82vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Add Exercise ({addModalState.dateKey} Only)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Zero-equipment Home Cardio &amp; HIIT or extra strength finishers.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close add exercise modal"
                onClick={() => setAddModalState(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E293B] text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#090D16] p-1 text-xs">
              <button
                type="button"
                onClick={() => setAddModalState((prev) => (prev ? { ...prev, filter: 'cardio_hiit' } : prev))}
                className={`min-h-[38px] rounded-lg font-semibold ${
                  addModalState.filter === 'cardio_hiit' ? 'bg-amber-500 text-[#090D16]' : 'text-slate-300'
                }`}
              >
                Cardio &amp; HIIT ({catalog.filter((e) => e.category === 'cardio' || e.category === 'hiit').length})
              </button>
              <button
                type="button"
                onClick={() => setAddModalState((prev) => (prev ? { ...prev, filter: 'all' } : prev))}
                className={`min-h-[38px] rounded-lg font-semibold ${
                  addModalState.filter === 'all' ? 'bg-cyan-500 text-[#090D16]' : 'text-slate-300'
                }`}
              >
                All Exercises ({catalog.length})
              </button>
            </div>

            <div className="space-y-1.5">
              {catalog
                .filter((ex) =>
                  addModalState.filter === 'cardio_hiit'
                    ? ex.category === 'cardio' || ex.category === 'hiit'
                    : true,
                )
                .map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => addExerciseForDate(addModalState.dateKey, ex.id, addModalState.wasRestDay)}
                    className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090D16] px-3 py-2 text-left text-xs hover:border-amber-400/50"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-100">{ex.name}</p>
                      <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {ex.defaultWorkSec
                          ? `${ex.defaultSets} rounds × ${ex.defaultWorkSec}s work / ${ex.defaultRestSec}s rest`
                          : `${ex.defaultSets} sets × ${ex.defaultReps} reps`}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                      {ex.category}
                    </span>
                  </button>
                ))}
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
