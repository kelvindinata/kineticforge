import { memo, useId } from 'react';
import {
  BACK_REGION_PATHS,
  BODY_SILHOUETTE_PATH,
  FRONT_REGION_PATHS,
} from '../MuscleMap';
import type { MuscleAnalyticsResult } from '../../engines/muscleAnalytics';
import type { Region } from '../../engines/muscleRegions';

interface MuscleHeatmapProps {
  analytics: MuscleAnalyticsResult;
  selectedRegion: Region | null;
  onSelectRegion?: (region: Region) => void;
  includeWarmupCardio?: boolean;
  compact?: boolean;
}

function resolveCombinedTier(
  working: number,
  warmup: number,
  cardio: number,
  maxCombined: number,
  includeWarmupCardio: boolean,
): 0 | 1 | 2 | 3 | 4 {
  const val = includeWarmupCardio ? working + warmup + cardio : working;
  if (val <= 0 || maxCombined <= 0) return 0;
  const ratio = val / maxCombined;
  if (ratio >= 0.8) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

export const MuscleHeatmap = memo(function MuscleHeatmap({
  analytics,
  selectedRegion,
  onSelectRegion,
  includeWarmupCardio = false,
  compact = false,
}: MuscleHeatmapProps) {
  const patternId = useId();

  const maxVal = includeWarmupCardio
    ? Math.max(
        0,
        ...analytics.sortedRegions.map(
          (r) => r.workingExposure + r.warmupExposure + r.cardioExposure,
        ),
      )
    : analytics.maxWorkingExposure;

  const getTierFill = (tier: 0 | 1 | 2 | 3 | 4): string => {
    switch (tier) {
      case 0:
        return '#334155';
      case 1:
        return `url(#${patternId})`;
      case 2:
        return '#14B8A6';
      case 3:
        return '#D97706';
      case 4:
        return '#F59E0B';
    }
  };

  return (
    <div
      data-testid="muscle-heatmap"
      className={
        compact
          ? 'rounded-xl border border-white/10 bg-[#090D16] p-2.5'
          : 'rounded-2xl border border-white/10 bg-[#111827] p-3.5'
      }
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
          {compact ? 'Workout Muscle Exposure' : 'Anatomical Exposure Map (Front & Back)'}
        </span>
        <div
          aria-label="Exposure legend"
          className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300"
        >
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#334155]" />0
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#0D9488] ring-1 ring-white/30" />
            Low (hatched)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#14B8A6]" />
            Mod
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#D97706]" />
            High
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" />
            Peak
          </span>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        <svg
          role="group"
          aria-label="Interactive front and back anatomical muscle heatmap"
          viewBox="0 0 144 136"
          className={
            compact
              ? 'mx-auto w-full max-w-[200px] shrink-0'
              : 'mx-auto w-full max-w-[260px] shrink-0 sm:mx-0'
          }
        >
          <defs>
            <pattern id={patternId} width="5" height="5" patternUnits="userSpaceOnUse">
              <rect width="5" height="5" fill="#0F766E" />
              <path d="M0 5L5 0" stroke="#042F2E" strokeWidth="1.5" />
            </pattern>
          </defs>

          {[
            { zones: FRONT_REGION_PATHS, label: 'Front' },
            { zones: BACK_REGION_PATHS, label: 'Back' },
          ].map(({ zones }, idx) => (
            <g key={idx} transform={`translate(${36 + idx * 72} 1)`}>
              <ellipse cy="9" rx="7" ry="8" fill="#64748b" />
              {[1, -1].map((side) => (
                <g key={side} transform={`scale(${side} 1)`}>
                  <path
                    fill="#1e293b"
                    stroke="#64748b"
                    strokeWidth=".7"
                    d={BODY_SILHOUETTE_PATH}
                  />
                  {Object.entries(zones).map(([key, d]) => {
                    const region = key as Region;
                    const summary = analytics.regions[region];
                    const tier = resolveCombinedTier(
                      summary.workingExposure,
                      summary.warmupExposure,
                      summary.cardioExposure,
                      maxVal,
                      includeWarmupCardio,
                    );
                    const isSelected = selectedRegion === region;
                    const displayExp = includeWarmupCardio
                      ? Math.round(
                          (summary.workingExposure +
                            summary.warmupExposure +
                            summary.cardioExposure) *
                            100,
                        ) / 100
                      : summary.workingExposure;
                    return (
                      <path
                        key={key}
                        d={d}
                        role="button"
                        tabIndex={onSelectRegion ? 0 : undefined}
                        aria-label={`${summary.label}: ${displayExp} weighted sets`}
                        aria-pressed={isSelected}
                        data-region={region}
                        fill={getTierFill(tier)}
                        stroke={isSelected ? '#F8FAFC' : '#090D16'}
                        strokeWidth={isSelected ? '1.3' : '0.35'}
                        className={onSelectRegion ? 'cursor-pointer outline-none' : undefined}
                        onClick={() => onSelectRegion?.(region)}
                        onKeyDown={(e) => {
                          if (onSelectRegion && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            onSelectRegion(region);
                          }
                        }}
                      />
                    );
                  })}
                </g>
              ))}
            </g>
          ))}
        </svg>

        {compact ? (
          <div className="w-full min-w-0 flex-1 space-y-1.5">
            {analytics.sortedRegions.filter((r) => r.workingExposure > 0).length === 0 ? (
              <p className="text-xs text-slate-300">
                No primary/secondary strength muscle exposure in this workout.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {analytics.sortedRegions
                  .filter((r) => r.workingExposure > 0)
                  .slice(0, 8)
                  .map((r) => (
                    <span
                      key={r.region}
                      className="rounded-lg border border-white/10 bg-[#111827] px-2 py-1 font-mono text-[11px] text-slate-200 tabular-nums"
                    >
                      {r.label}: <strong className="text-amber-300">{r.workingExposure}</strong>
                    </span>
                  ))}
              </div>
            )}
            <p className="text-[10px] leading-snug text-slate-400">{analytics.disclaimer}</p>
          </div>
        ) : (
          <div className="w-full min-w-0 flex-1 space-y-2">
            <p className="text-[11px] text-slate-300">
              Tap any muscle on the diagram or select a region below to inspect contributing exercises.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {analytics.sortedRegions.map((r) => {
                const value = includeWarmupCardio
                  ? Math.round((r.workingExposure + r.warmupExposure + r.cardioExposure) * 100) /
                    100
                  : r.workingExposure;
                const isSelected = selectedRegion === r.region;
                return (
                  <button
                    key={r.region}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectRegion?.(r.region)}
                    className={`min-h-[36px] rounded-xl border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500 text-[#090D16]'
                        : value > 0
                          ? 'border-teal-500/40 bg-[#090D16] text-slate-100 hover:border-amber-400/60'
                          : 'border-white/10 bg-[#090D16] text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    {r.label}: {value}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {!compact && (
        <p className="mt-2.5 border-t border-white/10 pt-2 text-[11px] text-slate-300">
          {analytics.disclaimer}
        </p>
      )}
    </div>
  );
});
