import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  ClipboardPaste,
  Plus,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  calculateMacroTargets,
  parseMealInput,
} from '../../engines/mealParser';
import { projectDailyLatestMetrics } from '../../engines/zeppImporter';
import { todayDateKey, useAppStore } from '../../state/useAppStore';
import type { NutritionGoal } from '../../types/domain';

export function MealsView() {
  const {
    state,
    updateMeals,
    addMealLog,
    deleteMealLog,
    addCustomFood,
    addMealPreset,
    deleteMealPreset,
    setBanner,
  } = useAppStore();

  const [rawInput, setRawInput] = useState('');
  const [mealLabelDraft, setMealLabelDraft] = useState('');
  const [calDraft, setCalDraft] = useState('');
  const [proDraft, setProDraft] = useState('');
  const [carbDraft, setCarbDraft] = useState('');
  const [fatDraft, setFatDraft] = useState('');
  const [showManualFields, setShowManualFields] = useState(false);
  const [showTargetConfig, setShowTargetConfig] = useState(false);
  const [customFoodModal, setCustomFoodModal] = useState<string | null>(null);
  const [cfName, setCfName] = useState('');
  const [cfCal, setCfCal] = useState('150');
  const [cfPro, setCfPro] = useState('15');
  const [cfCarb, setCfCarb] = useState('10');
  const [cfFat, setCfFat] = useState('5');
  const [cfGrams, setCfGrams] = useState('100');

  const todayKey = todayDateKey();
  const latestBody = useMemo(() => {
    const daily = projectDailyLatestMetrics(state.zepp.entries);
    return daily.length > 0 ? daily[daily.length - 1] : null;
  }, [state.zepp.entries]);

  const targetResult = useMemo(
    () =>
      calculateMacroTargets({
        weightKg: latestBody?.weightKg ?? null,
        heightCm: state.zepp.heightCm,
        bodyFatPct: latestBody?.bodyFatPct ?? null,
        zeppBmrKcal: latestBody?.bmrKcal ?? null,
        activityMultiplier: state.meals.activityMultiplier,
        goal: state.meals.goal,
        physioAge: state.meals.physioAge,
        physioSex: state.meals.physioSex,
        manualTargets: state.meals.manualTargets,
      }),
    [latestBody, state.zepp.heightCm, state.meals],
  );

  const todayLogs = useMemo(
    () => state.meals.logs.filter((l) => l.dateKey === todayKey),
    [state.meals.logs, todayKey],
  );

  const consumed = useMemo(
    () =>
      todayLogs.reduce(
        (acc, l) => ({
          calories: acc.calories + l.macros.calories,
          proteinG: Math.round((acc.proteinG + l.macros.proteinG) * 10) / 10,
          carbsG: Math.round((acc.carbsG + l.macros.carbsG) * 10) / 10,
          fatG: Math.round((acc.fatG + l.macros.fatG) * 10) / 10,
        }),
        { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      ),
    [todayLogs],
  );

  const parsed = useMemo(
    () => parseMealInput(rawInput, state.meals.customFoods),
    [rawInput, state.meals.customFoods],
  );

  // Keep editable review fields synced whenever user types or pastes Gemini / Indonesian meal text
  useEffect(() => {
    if (!rawInput.trim()) {
      setMealLabelDraft('');
      setCalDraft('');
      setProDraft('');
      setCarbDraft('');
      setFatDraft('');
      return;
    }
    const autoLabel =
      parsed.mode === 'gemini_paste'
        ? parsed.geminiMeal?.label ?? 'Gemini Imported Meal'
        : parsed.items.length > 0
          ? parsed.items.map((i) => `${i.quantity} ${i.unit} ${i.matchedFood.name}`).join(' + ')
          : rawInput.trim().split(/\r?\n/)[0].slice(0, 60);
    setMealLabelDraft(autoLabel.slice(0, 90));
    setCalDraft(parsed.totals.calories > 0 ? String(parsed.totals.calories) : '');
    setProDraft(parsed.totals.proteinG > 0 ? String(parsed.totals.proteinG) : '');
    setCarbDraft(parsed.totals.carbsG > 0 ? String(parsed.totals.carbsG) : '');
    setFatDraft(parsed.totals.fatG > 0 ? String(parsed.totals.fatG) : '');
  }, [rawInput, parsed]);

  const effectiveMacros = useMemo(() => {
    const parseVal = (s: string) => {
      const n = Number(s.replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    return {
      calories: Math.round(parseVal(calDraft)),
      proteinG: Math.round(parseVal(proDraft) * 10) / 10,
      carbsG: Math.round(parseVal(carbDraft) * 10) / 10,
      fatG: Math.round(parseVal(fatDraft) * 10) / 10,
    };
  }, [calDraft, proDraft, carbDraft, fatDraft]);

  const canSubmitMeal = effectiveMacros.calories > 0 || effectiveMacros.proteinG > 0;

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setRawInput(text);
        setBanner({ kind: 'success', text: 'Pasted text from clipboard — review macros below and tap Submit / Log Meal.' });
      } else {
        setBanner({ kind: 'warning', text: 'Clipboard is empty. Copy a Gemini reply first or paste directly into the box.' });
      }
    } catch {
      setBanner({
        kind: 'warning',
        text: 'Long-press inside the text box and tap Paste to insert your copied Gemini response.',
      });
    }
  };

  const handleLogParsedMeal = () => {
    if (!canSubmitMeal) {
      setShowManualFields(true);
      setBanner({
        kind: 'warning',
        text: 'No macros detected yet — enter or adjust Calories / Protein below, then tap Submit Meal.',
      });
      return;
    }
    const label = mealLabelDraft.trim() || 'Logged Meal';
    addMealLog({
      dateKey: todayKey,
      label: label.slice(0, 90),
      source: parsed.mode === 'gemini_paste' ? 'gemini_paste' : 'offline_parser',
      macros: effectiveMacros,
    });
    setRawInput('');
    setShowManualFields(false);
    setBanner({
      kind: 'success',
      text: `Logged "${label.slice(0, 50)}" (${effectiveMacros.calories} kcal, ${effectiveMacros.proteinG}g P).`,
    });
  };

  const handleSavePreset = () => {
    if (!canSubmitMeal) return;
    const name = mealLabelDraft.trim() || rawInput.trim().slice(0, 50) || 'Saved Meal';
    addMealPreset({
      id: `preset_${Date.now()}`,
      name,
      rawText: rawInput.trim() || name,
      macros: effectiveMacros,
    });
    setBanner({ kind: 'success', text: `Saved "${name}" to 1-Tap Presets.` });
  };

  const openQuickCustomFood = (token: string) => {
    setCustomFoodModal(token);
    setCfName(token);
  };

  const submitCustomFood = () => {
    const name = cfName.trim();
    if (!name) return;
    const grams = Math.max(1, Number(cfGrams) || 100);
    const scale = 100 / grams;
    addCustomFood({
      id: `custom_food_${Date.now()}`,
      name,
      aliases: [name.toLowerCase()],
      source: 'User custom entry',
      state: 'cooked',
      defaultUnit: 'porsi',
      defaultServingGrams: grams,
      per100g: {
        calories: Math.round((Number(cfCal) || 0) * scale),
        proteinG: Math.round((Number(cfPro) || 0) * scale * 10) / 10,
        carbsG: Math.round((Number(cfCarb) || 0) * scale * 10) / 10,
        fatG: Math.round((Number(cfFat) || 0) * scale * 10) / 10,
      },
    });
    setCustomFoodModal(null);
    setBanner({ kind: 'success', text: `Added "${name}" to your offline food dictionary!` });
  };

  const pct = (cur: number, target: number) => Math.min(100, Math.round((cur / Math.max(1, target)) * 100));

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 pb-24 pt-3">
      {/* Macro Progress Summary */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Utensils className="h-4 w-4 text-emerald-400" />
              Offline Macro Counter
            </h2>
            <p className="text-[11px] text-slate-400">{targetResult.formulaNote}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowTargetConfig((s) => !s)}
            className="min-h-[38px] rounded-lg border border-white/15 bg-[#1E293B] px-2.5 text-xs font-semibold text-slate-200"
          >
            {showTargetConfig ? 'Hide Targets' : 'Edit Targets'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Calories', cur: consumed.calories, tgt: targetResult.targets.calories, unit: 'kcal', color: 'bg-amber-500' },
            { label: 'Protein', cur: consumed.proteinG, tgt: targetResult.targets.proteinG, unit: 'g', color: 'bg-emerald-500' },
            { label: 'Carbs', cur: consumed.carbsG, tgt: targetResult.targets.carbsG, unit: 'g', color: 'bg-cyan-500' },
            { label: 'Fat', cur: consumed.fatG, tgt: targetResult.targets.fatG, unit: 'g', color: 'bg-rose-500' },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border border-white/10 bg-[#090D16] p-2.5">
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] text-slate-400">{m.label}</span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {pct(m.cur, m.tgt)}%
                </span>
              </div>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-100 tabular-nums">
                {m.cur} <span className="text-xs font-normal text-slate-400">/ {m.tgt} {m.unit}</span>
              </p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className={`h-full ${m.color}`} style={{ width: `${pct(m.cur, m.tgt)}%` }} />
              </div>
            </div>
          ))}
        </div>

        {showTargetConfig && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-white/10 bg-[#090D16] p-3 text-xs">
            <div className="grid grid-cols-3 gap-1.5">
              {(['cut', 'recomp', 'bulk'] as NutritionGoal[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => updateMeals((m) => ({ ...m, goal: g, manualTargets: null }))}
                  className={`min-h-[38px] rounded-lg border font-semibold capitalize ${
                    state.meals.goal === g && !state.meals.manualTargets
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-[#111827] text-slate-300'
                  }`}
                >
                  {g === 'cut' ? 'Lean Cut (-15%)' : g === 'bulk' ? 'Lean Bulk (+10%)' : 'Recomp (0%)'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Activity ×</span>
                <input
                  type="number"
                  step="0.05"
                  min="1.15"
                  max="2.0"
                  value={state.meals.activityMultiplier}
                  onChange={(e) =>
                    updateMeals((m) => ({
                      ...m,
                      activityMultiplier: Math.max(1.15, Number(e.target.value) || 1.4),
                      manualTargets: null,
                    }))
                  }
                  className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#111827] px-2 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Age (Mifflin)</span>
                <input
                  type="number"
                  placeholder="Optional"
                  value={state.meals.physioAge ?? ''}
                  onChange={(e) =>
                    updateMeals((m) => ({
                      ...m,
                      physioAge: e.target.value ? Number(e.target.value) : null,
                      manualTargets: null,
                    }))
                  }
                  className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#111827] px-2 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Bio Sex (Mifflin)</span>
                <select
                  value={state.meals.physioSex ?? ''}
                  onChange={(e) =>
                    updateMeals((m) => ({
                      ...m,
                      physioSex: e.target.value === 'male' || e.target.value === 'female' ? e.target.value : null,
                      manualTargets: null,
                    }))
                  }
                  className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#111827] px-2 text-slate-100"
                >
                  <option value="">Not set</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Smart Offline Input + Gemini Copy/Paste Bridge */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-100">Log Meal (Type Foods or Paste from Gemini)</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handlePasteFromClipboard()}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </button>
            {rawInput.trim() !== '' && (
              <button
                type="button"
                aria-label="Clear meal input"
                onClick={() => setRawInput('')}
                className="flex min-h-[38px] items-center gap-1 rounded-xl border border-white/15 bg-[#1E293B] px-2.5 text-xs text-slate-300"
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={3}
          aria-label="Meal input or paste Gemini macro output"
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder='Paste copied Gemini meal macros here (e.g. Calories: 580 kcal, Protein: 40g, Carbs: 55g, Fat: 18g) OR type foods like "10 tusuk sate taichan + 1,5 porsi nasi merah"...'
          className="w-full rounded-xl border border-white/15 bg-[#090D16] p-3 text-xs text-slate-100 placeholder:text-slate-500"
        />

        {/* Live Itemized Breakdown / Editable Macro Review */}
        {(rawInput.trim() !== '' || showManualFields) && (
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#090D16] p-3 text-xs">
            {parsed.mode === 'gemini_paste' && parsed.geminiMeal && (
              <p className="flex items-center gap-1.5 font-semibold text-cyan-300">
                <Sparkles className="h-4 w-4" />
                Detected Pasted Gemini Macro Summary — review or edit below, then tap Submit Meal
              </p>
            )}

            {parsed.mode === 'dictionary' && parsed.items.length > 0 && (
              <ul className="space-y-1.5">
                {parsed.items.map((item, i) => (
                  <li key={`${item.rawSegment}-${i}`} className="flex items-start justify-between gap-2 border-b border-white/5 pb-1.5 last:border-0">
                    <div>
                      <p className="font-semibold text-emerald-200">{item.assumptionLabel}</p>
                      <p className="text-[11px] text-slate-400">
                        Input: &ldquo;{item.rawSegment}&rdquo; → {item.grams}g ({item.matchedFood.source})
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-200 tabular-nums">
                      {item.macros.calories} kcal · {item.macros.proteinG}g P
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {parsed.unmatchedTokens.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2">
                <p className="flex items-center gap-1.5 font-semibold text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Unrecognized text (you can edit the macros below directly or save as a custom food):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {parsed.unmatchedTokens.slice(0, 4).map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => openQuickCustomFood(tok)}
                      className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-semibold text-amber-100"
                    >
                      <Plus className="h-3 w-3" />
                      Add &ldquo;{tok.slice(0, 28)}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Editable Meal Name & Macro Fields (always editable before submitting) */}
            <div className="space-y-2 border-t border-white/10 pt-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Meal Name</span>
                <input
                  type="text"
                  aria-label="Meal name"
                  value={mealLabelDraft}
                  onChange={(e) => setMealLabelDraft(e.target.value)}
                  placeholder="e.g. Ayam Bakar + Nasi Merah"
                  className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 text-xs text-slate-100"
                />
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-amber-300">Calories</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Calories kcal"
                    value={calDraft}
                    onChange={(e) => setCalDraft(e.target.value)}
                    placeholder="0"
                    className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2 font-mono text-xs text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-emerald-300">Protein (g)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Protein grams"
                    value={proDraft}
                    onChange={(e) => setProDraft(e.target.value)}
                    placeholder="0"
                    className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2 font-mono text-xs text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-cyan-300">Carbs (g)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Carbs grams"
                    value={carbDraft}
                    onChange={(e) => setCarbDraft(e.target.value)}
                    placeholder="0"
                    className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2 font-mono text-xs text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-rose-300">Fat (g)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Fat grams"
                    value={fatDraft}
                    onChange={(e) => setFatDraft(e.target.value)}
                    placeholder="0"
                    className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#111827] px-2 font-mono text-xs text-slate-100 tabular-nums"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Always-Visible Submit / Log Meal Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowManualFields((v) => !v)}
            className="text-[11px] font-medium text-slate-400 underline hover:text-slate-200"
          >
            {showManualFields ? 'Hide manual macro inputs' : 'Enter macros manually'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canSubmitMeal}
              onClick={handleSavePreset}
              className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/15 bg-[#1E293B] px-3 text-xs font-semibold text-slate-200 disabled:opacity-40"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              Save Preset
            </button>
            <button
              type="button"
              onClick={handleLogParsedMeal}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-5 text-xs font-bold text-[#090D16] hover:bg-emerald-400"
            >
              <Check className="h-4 w-4" />
              Submit &amp; Log Meal
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          Offline food dictionary uses USDA / Indonesian TKPI approximate averages. You can also paste any Gemini macro summary above, review/adjust values, and tap Submit &amp; Log Meal.
        </p>
      </section>

      {/* 1-Tap Presets */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          1-Tap Meal Presets
        </h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {state.meals.presets.map((preset) => (
            <div
              key={preset.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5"
            >
              <button
                type="button"
                onClick={() => {
                  addMealLog({
                    dateKey: todayKey,
                    label: preset.name,
                    source: 'preset',
                    macros: preset.macros,
                  });
                  setBanner({ kind: 'success', text: `Logged preset "${preset.name}".` });
                }}
                className="flex-1 text-left"
              >
                <p className="text-xs font-bold text-slate-100">{preset.name}</p>
                <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {preset.macros.calories} kcal · {preset.macros.proteinG}g P · {preset.macros.carbsG}g C · {preset.macros.fatG}g F
                </p>
              </button>
              <button
                type="button"
                aria-label={`Delete preset ${preset.name}`}
                onClick={() => deleteMealPreset(preset.id)}
                className="p-2 text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Today's Logged Meals */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Logged Today ({todayKey})
        </h3>
        {todayLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No meals logged today yet.</p>
        ) : (
          <ul className="space-y-2">
            {todayLogs.map((log) => (
              <li
                key={log.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-100">{log.label}</p>
                  <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {log.macros.calories} kcal · {log.macros.proteinG}g P · {log.macros.carbsG}g C · {log.macros.fatG}g F
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Delete meal log"
                  onClick={() => deleteMealLog(log.id)}
                  className="p-2 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Quick Add Custom Food Modal */}
      {customFoodModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-[#111827] p-4 text-xs">
            <h3 className="text-sm font-bold text-slate-100">Add Custom Food to Offline Dictionary</h3>
            <label className="block space-y-1">
              <span className="text-slate-400">Food Name</span>
              <input
                type="text"
                value={cfName}
                onChange={(e) => setCfName(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-3 text-slate-100"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Serving Grams</span>
                <input type="number" value={cfGrams} onChange={(e) => setCfGrams(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#090D16] px-2 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Calories (kcal)</span>
                <input type="number" value={cfCal} onChange={(e) => setCfCal(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#090D16] px-2 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Protein (g)</span>
                <input type="number" value={cfPro} onChange={(e) => setCfPro(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#090D16] px-2 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Carbs (g)</span>
                <input type="number" value={cfCarb} onChange={(e) => setCfCarb(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#090D16] px-2 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Fat (g)</span>
                <input type="number" value={cfFat} onChange={(e) => setCfFat(e.target.value)} className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#090D16] px-2 font-mono text-slate-100" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setCustomFoodModal(null)} className="min-h-[40px] rounded-xl border border-white/15 px-3 text-slate-300">Cancel</button>
              <button type="button" onClick={submitCustomFood} className="min-h-[40px] rounded-xl bg-emerald-500 px-4 font-bold text-[#090D16]">Save Food</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
