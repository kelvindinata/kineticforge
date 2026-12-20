import { useId, useMemo } from 'react';
import { BODY_SILHOUETTE_PATH, FRONT_REGION_PATHS, BACK_REGION_PATHS } from '../MuscleMap';
import { summarizePlannedMuscles } from '../../engines/plannedMuscles';
import type { ResolvedWorkoutDay } from '../../engines/planEngine';
import type { Region } from '../../engines/muscleRegions';

export function PlannedMuscleSummary({ day, testId = 'planned-muscle-summary' }: { day: ResolvedWorkoutDay; testId?: string }) {
  const summary = useMemo(() => summarizePlannedMuscles(day.exercises), [day.exercises]);
  const pattern = useId();
  const byRegion = new Map(summary.regions.map(r => [r.region, r]));
  const main = summary.regions.filter(r => r.primarySets > 0);
  const assist = summary.regions.filter(r => !r.primarySets && (r.supportingSets || r.conditioningRounds));
  return (
    <section data-testid={testId} aria-label="Planned muscle targets"
      className="mb-3 space-y-3 rounded-xl border border-white/10 bg-[#090D16] p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="text-sm font-bold text-slate-100">Targeted muscles</h4>
        <span className="rounded-md bg-slate-800 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-300">Planned</span>
      </div>
      {day.exercises.length === 0 ? (
        <p className="text-slate-300">No working exercises planned for this day.</p>
      ) : (
        <>
          <p className="text-[11px] text-slate-300">
            {summary.strengthSets} planned strength/core sets
            {summary.conditioningRounds > 0 && <span> · {summary.conditioningRounds} conditioning rounds</span>}
          </p>
          <div className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)] gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
            {summary.regions.length > 0 ? (
              <div className="self-start rounded-lg bg-[#111827] px-1 pb-2 pt-1">
                <svg role="img" aria-label="Front and back muscle map: amber marks primary strength targets; teal stripes mark supporting or conditioning targets."
                  viewBox="0 0 144 136" className="mx-auto w-full" data-testid="planned-muscle-map">
                  <defs><pattern id={pattern} width="5" height="5" patternUnits="userSpaceOnUse">
                    <rect width="5" height="5" fill="#14B8A6"/><path d="M0 5L5 0" stroke="#083344" strokeWidth="1.6"/>
                  </pattern></defs>
                  {[FRONT_REGION_PATHS, BACK_REGION_PATHS].map((zones, i) => (
                    <g key={i} transform={`translate(${36+i*72} 1)`}>
                      <ellipse cy="9" rx="7" ry="8" fill="#64748b"/>
                      {[1,-1].map(side => <g key={side} transform={`scale(${side} 1)`}>
                        <path fill="#1e293b" stroke="#64748b" strokeWidth=".7" d={BODY_SILHOUETTE_PATH}/>
                        {Object.entries(zones).map(([key, d]) => {
                          const region = byRegion.get(key as Region);
                          return <path key={key} d={d} fill={region?.primarySets ? '#F59E0B' : region ? `url(#${pattern})` : '#334155'}/>;
                        })}
                      </g>)}
                    </g>
                  ))}
                </svg>
                <div className="mt-1 grid grid-cols-2 text-center text-[10px] text-slate-400"><span>Front</span><span>Back</span></div>
              </div>
            ) : <div className="self-start rounded-lg bg-[#111827] p-2 text-slate-400">No mapped regions</div>}
            <div className="min-w-0 space-y-3">
              {main.length > 0 && <div>
                <h5 className="mb-1.5 flex items-center gap-1.5 font-bold text-amber-300"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-amber-400"/>Primary targets</h5>
                <ul data-testid="planned-primary-muscles" className="space-y-1.5">
                  {main.map(r => <li key={r.region} className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-slate-100">{r.label}</span>
                    <span className="shrink-0 tabular-nums text-amber-200">{r.primarySets} main {r.primarySets === 1 ? 'set' : 'sets'}</span>
                    {(r.supportingSets > 0 || r.conditioningRounds > 0) && <span className="w-full text-[10px] text-slate-400">
                      {[r.supportingSets ? `+${r.supportingSets} supporting` : '', r.conditioningRounds ? `${r.conditioningRounds} conditioning` : ''].filter(Boolean).join(' · ')}
                    </span>}
                  </li>)}
                </ul>
              </div>}
              {assist.length > 0 && <div>
                <h5 className="mb-1.5 flex items-center gap-1.5 font-bold text-teal-300"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-teal-300 bg-teal-500/40"/>Supporting / conditioning</h5>
                <ul data-testid="planned-supporting-muscles" className="space-y-1.5">
                  {assist.map(r => <li key={r.region} className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                    <span className="font-medium text-slate-200">{r.label}</span>
                    <span className="tabular-nums text-teal-300">{[r.supportingSets ? `${r.supportingSets} support` : '', r.conditioningRounds ? `${r.conditioningRounds} cardio` : ''].filter(Boolean).join(' · ')}</span>
                  </li>)}
                </ul>
              </div>}
              {summary.regions.length === 0 && <p className="text-slate-300">No specific muscle targets have been mapped for these exercises.</p>}
            </div>
          </div>
          {summary.unmapped.length > 0 && <p className="text-[11px] text-slate-300">Incomplete muscle mapping: {summary.unmapped.join(', ')}.</p>}
          <p className="text-[10px] leading-relaxed text-slate-400">Based on this day's scheduled main exercises. Compound sets can count toward more than one muscle. Warm-up, cooldown and actual activation are not included.</p>
        </>
      )}
    </section>
  );
}
