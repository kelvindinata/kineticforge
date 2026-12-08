import { useEffect, useMemo, useRef, useState } from 'react';
import { Pin, Plus, Scale, Upload } from 'lucide-react';
import {
  buildRecordKey,
  computeVerifiedFFMI,
  parseLocaleNumber,
  parseZeppCsv,
  projectDailyLatestMetrics,
} from '../../engines/zeppImporter';
import { todayDateKey, useAppStore } from '../../state/useAppStore';
import type { BodyMetricEntry } from '../../types/domain';

type TrendMetricKey = 'weightKg' | 'muscleKg' | 'bodyFatPct' | 'fatMassKg';

export function ZeppView() {
  const { state, updateZepp, importBodyMetrics, setBanner } = useAppStore();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [csvRaw, setCsvRaw] = useState<string | null>(null);
  const [muscleUnit, setMuscleUnit] = useState<'kg' | 'pct'>('kg');
  const [chartMetric, setChartMetric] = useState<TrendMetricKey>('weightKg');
  const [showManualModal, setShowManualModal] = useState(false);

  // Manual Zepp check-in form state
  const [mWeight, setMWeight] = useState('98,40');
  const [mHeight, setMHeight] = useState(state.zepp.heightCm ? String(state.zepp.heightCm) : '176');
  const [mBf, setMBf] = useState('32,3');
  const [mMuscle, setMMuscle] = useState('63,2');
  const [mBone, setMBone] = useState('3,4');
  const [mBmr, setMBmr] = useState('1.903');
  const [mVisceral, setMVisceral] = useState('14');

  const csvPreview = useMemo(
    () => (csvRaw ? parseZeppCsv(csvRaw, { muscleUnit }) : null),
    [csvRaw, muscleUnit],
  );

  const dailySeries = useMemo(
    () => projectDailyLatestMetrics(state.zepp.entries),
    [state.zepp.entries],
  );
  const latest = dailySeries.length > 0 ? dailySeries[dailySeries.length - 1] : null;
  const baseline = useMemo(() => {
    if (state.zepp.entries.length === 0) return null;
    if (state.zepp.baselineEntryId) {
      const pinned = state.zepp.entries.find((e) => e.id === state.zepp.baselineEntryId);
      if (pinned) return pinned;
    }
    return state.zepp.entries[0];
  }, [state.zepp.entries, state.zepp.baselineEntryId]);

  const ffmiInfo = latest
    ? computeVerifiedFFMI(latest.weightKg, latest.bodyFatPct, state.zepp.heightCm)
    : null;

  // Draw responsive Canvas trend chart
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, w, h);

    const points = dailySeries
      .map((entry) => ({ date: entry.dateKey, val: entry[chartMetric] }))
      .filter((p): p is { date: string; val: number } => typeof p.val === 'number' && Number.isFinite(p.val));

    if (points.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Import a Zepp CSV or add a manual check-in to plot trends', w / 2, h / 2);
      return;
    }

    const padL = 44;
    const padR = 16;
    const padT = 20;
    const padB = 28;
    const vals = points.map((p) => p.val);
    const minV = Math.min(...vals) - 1;
    const maxV = Math.max(...vals) + 1;
    const span = Math.max(0.5, maxV - minV);

    // Grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = padT + ((h - padT - padB) * i) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      const labelVal = maxV - (span * i) / 3;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '11px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(labelVal.toFixed(1), padL - 6, y + 4);
    }

    // Trend line
    const coords = points.map((p, idx) => {
      const x =
        points.length === 1
          ? (padL + w - padR) / 2
          : padL + ((w - padL - padR) * idx) / (points.length - 1);
      const y = padT + ((maxV - p.val) / span) * (h - padT - padB);
      return { x, y, ...p };
    });

    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    coords.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    for (const pt of coords) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(coords[0].date, padL, h - 8);
    if (coords.length > 1) {
      ctx.textAlign = 'right';
      ctx.fillText(coords[coords.length - 1].date, w - padR, h - 8);
    }
  }, [dailySeries, chartMetric]);

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCsvRaw(await file.text());
  };

  const handleConfirmCsvImport = () => {
    if (!csvPreview || csvPreview.records.length === 0) return;
    const res = importBodyMetrics(csvPreview.records, csvPreview.detectedHeightCm);
    if (res.ok) {
      setBanner({
        kind: 'success',
        text: `Imported ${res.addedCount} new Zepp weigh-ins (${res.duplicateCount} duplicates skipped).`,
      });
      setCsvRaw(null);
    }
  };

  const handleSaveManual = () => {
    const weightKg = parseLocaleNumber(mWeight, 'decimal');
    const heightCm = parseLocaleNumber(mHeight, 'decimal');
    if (!weightKg || weightKg <= 0) {
      setBanner({ kind: 'error', text: 'Enter a valid weight in kg (e.g. 98,40).' });
      return;
    }
    const bodyFatPct = parseLocaleNumber(mBf, 'decimal');
    const muscleKg = parseLocaleNumber(mMuscle, 'decimal');
    const boneMassKg = parseLocaleNumber(mBone, 'decimal');
    const bmrKcal = parseLocaleNumber(mBmr, 'integer_thousands');
    const visceralFat = parseLocaleNumber(mVisceral, 'decimal');

    const now = new Date();
    const iso = now.toISOString();
    const fatMassKg =
      bodyFatPct !== null ? Math.round(weightKg * (bodyFatPct / 100) * 100) / 100 : null;
    const ffmKg =
      bodyFatPct !== null ? Math.round(weightKg * (1 - bodyFatPct / 100) * 100) / 100 : null;
    const bmi =
      heightCm && heightCm >= 100
        ? Math.round((weightKg / ((heightCm / 100) * (heightCm / 100))) * 10) / 10
        : null;

    const entry: BodyMetricEntry = {
      id: `manual_${now.getTime()}`,
      recordKey: buildRecordKey('manual', iso, weightKg),
      source: 'manual',
      timestampIso: iso,
      dateKey: todayDateKey(now),
      weightKg,
      bodyFatPct,
      fatMassKg,
      ffmKg,
      muscleKg,
      boneMassKg,
      bmi,
      bmrKcal,
      waterPct: null,
      proteinPct: null,
      visceralFat,
      bodyScore: null,
      bodyType: null,
    };

    if (heightCm && heightCm >= 100) {
      updateZepp((z) => ({ ...z, heightCm }));
    }
    const res = importBodyMetrics([entry], heightCm);
    if (res.ok) {
      setShowManualModal(false);
      setBanner({ kind: 'success', text: `Saved body check-in (${weightKg.toFixed(2)} kg).` });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-3 px-3 pb-24 pt-3">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
            <Scale className="h-4 w-4 text-cyan-400" />
            Zepp Body Composition
          </h2>
          <p className="text-[11px] text-slate-400">
            Preserves all raw timestamped readings; plots latest per calendar day.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#1E293B] px-3 text-xs font-semibold text-slate-100"
          >
            <Upload className="h-4 w-4 text-cyan-400" />
            Import BODY_*.csv
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFilePicked} className="hidden" />

          <button
            type="button"
            onClick={() => setShowManualModal(true)}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-[#090D16]"
          >
            <Plus className="h-4 w-4" />
            Manual Check-In
          </button>
        </div>
      </div>

      {/* CSV Import Preview Modal */}
      {csvPreview && (
        <div className="rounded-2xl border-2 border-cyan-500/50 bg-[#111827] p-3.5 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-cyan-300">Zepp CSV Import Preview</p>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Muscle column unit:</span>
              <button
                type="button"
                onClick={() => setMuscleUnit('kg')}
                className={`rounded-md px-2 py-1 font-semibold ${muscleUnit === 'kg' ? 'bg-cyan-500 text-[#090D16]' : 'bg-[#090D16] text-slate-300'}`}
              >
                kg
              </button>
              <button
                type="button"
                onClick={() => setMuscleUnit('pct')}
                className={`rounded-md px-2 py-1 font-semibold ${muscleUnit === 'pct' ? 'bg-cyan-500 text-[#090D16]' : 'bg-[#090D16] text-slate-300'}`}
              >
                %
              </button>
            </div>
          </div>
          <p className="text-slate-300 tabular-nums">
            Parsed <strong>{csvPreview.records.length}</strong> valid rows ({csvPreview.skippedRows} skipped). Duplicates already in storage are skipped automatically.
          </p>
          {csvPreview.records[0] && (
            <div className="rounded-lg bg-[#090D16] p-2 font-mono text-[11px] text-slate-300 tabular-nums">
              Sample row: {csvPreview.records[0].dateKey} · Weight {csvPreview.records[0].weightKg.toFixed(2)} kg · BF{' '}
              {csvPreview.records[0].bodyFatPct !== null ? `${csvPreview.records[0].bodyFatPct}%` : '—'} · Muscle{' '}
              {csvPreview.records[0].muscleKg !== null ? `${csvPreview.records[0].muscleKg} kg` : '—'} · BMR{' '}
              {csvPreview.records[0].bmrKcal ?? '—'}
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={csvPreview.records.length === 0}
              onClick={handleConfirmCsvImport}
              className="min-h-[42px] flex-1 rounded-xl bg-emerald-500 font-bold text-[#090D16] disabled:opacity-40"
            >
              Confirm Import
            </button>
            <button
              type="button"
              onClick={() => setCsvRaw(null)}
              className="min-h-[42px] rounded-xl border border-white/15 px-4 text-slate-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Latest Body Composition & Verified FFMI Cards */}
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
          <span className="text-[11px] text-slate-400">Latest Weight</span>
          <p className="mt-0.5 font-mono text-lg font-bold text-slate-100 tabular-nums">
            {latest ? `${latest.weightKg.toFixed(2)} kg` : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
          <span className="text-[11px] text-slate-400">Body Fat / Fat Mass</span>
          <p className="mt-0.5 font-mono text-lg font-bold text-amber-300 tabular-nums">
            {latest?.bodyFatPct !== null && latest?.bodyFatPct !== undefined ? `${latest.bodyFatPct.toFixed(1)}%` : '—'}
          </p>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {latest?.fatMassKg !== null && latest?.fatMassKg !== undefined ? `${latest.fatMassKg.toFixed(1)} kg fat` : 'Add BF%'}
          </span>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
          <span className="text-[11px] text-slate-400">Muscle (Zepp kg)</span>
          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-300 tabular-nums">
            {latest?.muscleKg !== null && latest?.muscleKg !== undefined ? `${latest.muscleKg.toFixed(1)} kg` : '—'}
          </p>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            BMR: {latest?.bmrKcal ? `${latest.bmrKcal} kcal` : '—'}
          </span>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
          <span className="text-[11px] text-slate-400">Verified FFMI (FFM ÷ h²)</span>
          <p className="mt-0.5 font-mono text-lg font-bold text-cyan-300 tabular-nums">
            {ffmiInfo ? ffmiInfo.ffmi.toFixed(1) : '—'}
          </p>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {ffmiInfo ? `FFM ${ffmiInfo.ffmKg.toFixed(1)} kg` : 'Needs BF% + Height'}
          </span>
        </div>
      </section>

      {/* Trend Chart */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-200">Daily Latest Trend</span>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {(
              [
                { k: 'weightKg', label: 'Weight' },
                { k: 'muscleKg', label: 'Muscle kg' },
                { k: 'bodyFatPct', label: 'Body Fat %' },
                { k: 'fatMassKg', label: 'Fat Mass' },
              ] as Array<{ k: TrendMetricKey; label: string }>
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setChartMetric(opt.k)}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  chartMetric === opt.k ? 'bg-emerald-500 text-[#090D16]' : 'bg-[#090D16] text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <canvas ref={canvasRef} width={640} height={220} className="w-full rounded-xl border border-white/10" />
        <p className="mt-2 text-[11px] text-slate-500">
          Note: Full Zepp CSV header/unit compatibility remains pending validation against an actual exported <code className="text-slate-300">BODY_*.csv</code> file.
        </p>
      </section>

      {/* Raw Timestamped History + Baseline Pin */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Recorded Readings ({state.zepp.entries.length})
        </h3>
        {state.zepp.entries.length === 0 ? (
          <p className="text-xs text-slate-500">No weigh-ins yet. Add a manual check-in or import your Zepp CSV.</p>
        ) : (
          <ul className="space-y-2">
            {[...state.zepp.entries].reverse().map((entry) => {
              const isBase = baseline?.id === entry.id;
              return (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5 text-xs"
                >
                  <div className="font-mono tabular-nums">
                    <p className="font-bold text-slate-100">
                      {entry.weightKg.toFixed(2)} kg
                      {entry.bodyFatPct !== null ? ` · ${entry.bodyFatPct.toFixed(1)}% BF` : ''}
                      {entry.muscleKg !== null ? ` · ${entry.muscleKg.toFixed(1)} kg muscle` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(entry.timestampIso).toLocaleString()} · {entry.source}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateZepp((z) => ({ ...z, baselineEntryId: entry.id }))}
                    className={`flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                      isBase
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-[#111827] text-slate-400'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                    {isBase ? 'Baseline' : 'Set Baseline'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Manual Zepp Check-In Modal */}
      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-[#111827] p-4 text-xs">
            <h3 className="text-sm font-bold text-slate-100">Manual Zepp Body Check-In</h3>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Weight (kg)</span>
                <input type="text" inputMode="decimal" value={mWeight} onChange={(e) => setMWeight(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Height (cm)</span>
                <input type="text" inputMode="decimal" value={mHeight} onChange={(e) => setMHeight(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Body Fat (%)</span>
                <input type="text" inputMode="decimal" value={mBf} onChange={(e) => setMBf(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Muscle (kg)</span>
                <input type="text" inputMode="decimal" value={mMuscle} onChange={(e) => setMMuscle(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">BMR (kcal)</span>
                <input type="text" inputMode="decimal" value={mBmr} onChange={(e) => setMBmr(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Bone Mass (kg)</span>
                <input type="text" inputMode="decimal" value={mBone} onChange={(e) => setMBone(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Visceral Fat</span>
                <input type="text" inputMode="decimal" value={mVisceral} onChange={(e) => setMVisceral(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#090D16] px-2.5 font-mono text-slate-100" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowManualModal(false)} className="min-h-[42px] rounded-xl border border-white/15 px-3 text-slate-300">Cancel</button>
              <button type="button" onClick={handleSaveManual} className="min-h-[42px] rounded-xl bg-emerald-500 px-4 font-bold text-[#090D16]">Save Check-In</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
