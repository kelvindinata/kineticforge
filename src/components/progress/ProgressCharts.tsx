import { TrendingUp } from 'lucide-react';
import type { HistoricalProgressSeries } from '../../engines/workoutAnalytics';

interface ProgressChartsProps {
  series: HistoricalProgressSeries;
  selectedExerciseId: string | null;
  onSelectExerciseId: (exerciseId: string) => void;
}

export function ProgressCharts({
  series,
  selectedExerciseId,
  onSelectExerciseId,
}: ProgressChartsProps) {
  const { sessionTrend, availableExercises, exerciseTrend } = series;

  const maxSessionVol = Math.max(1, ...sessionTrend.map((p) => p.externalLoadVolumeKg));
  const maxSessionSets = Math.max(1, ...sessionTrend.map((p) => p.workingSets));

  const useEst1RM = exerciseTrend.some((p) => p.bestEst1RM !== null);
  const strengthValues = exerciseTrend.map((p) =>
    useEst1RM ? (p.bestEst1RM ?? p.topWeightKg) : p.reps,
  );
  const minStrength = strengthValues.length > 0 ? Math.min(...strengthValues) : 0;
  const maxStrength = strengthValues.length > 0 ? Math.max(...strengthValues) : 1;
  const strengthSpan = Math.max(1, maxStrength - minStrength);

  const polylinePoints =
    exerciseTrend.length >= 2
      ? exerciseTrend
          .map((pt, i) => {
            const x = 18 + (i / (exerciseTrend.length - 1)) * 324;
            const rawVal = useEst1RM ? (pt.bestEst1RM ?? pt.topWeightKg) : pt.reps;
            const y = 92 - ((rawVal - minStrength) / strengthSpan) * 70;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <div
      data-testid="progress-charts"
      className="grid grid-cols-1 gap-3 md:grid-cols-2"
    >
      {/* Session Volume & Sets Bar Chart */}
      <div className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
            <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
            Session Volume & Sets
          </h3>
          {sessionTrend.length > 0 && (
            <span className="font-mono text-[11px] text-amber-300 tabular-nums">
              Latest: {sessionTrend[sessionTrend.length - 1].externalLoadVolumeKg.toFixed(0)} kg
            </span>
          )}
        </div>

        {sessionTrend.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Log sessions to chart training volume across workouts.
          </p>
        ) : (
          <div>
            <svg
              role="img"
              aria-label="Session external load volume and working sets bar chart"
              viewBox="0 0 360 112"
              className="w-full"
            >
              <line x1="12" y1="92" x2="348" y2="92" stroke="#334155" strokeWidth="1" />
              {sessionTrend.map((pt, idx) => {
                const slotW = 336 / sessionTrend.length;
                const barW = Math.min(26, Math.max(8, slotW * 0.62));
                const x = 12 + idx * slotW + (slotW - barW) / 2;
                const ratio =
                  pt.externalLoadVolumeKg > 0
                    ? pt.externalLoadVolumeKg / maxSessionVol
                    : pt.workingSets / maxSessionSets;
                const h = Math.max(6, Math.round(ratio * 74));
                const y = 92 - h;
                return (
                  <g key={pt.sessionId}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx="3"
                      fill={pt.externalLoadVolumeKg > 0 ? '#F59E0B' : '#14B8A6'}
                    />
                    <text
                      x={x + barW / 2}
                      y="106"
                      textAnchor="middle"
                      fontSize="8.5"
                      fill="#CBD5E1"
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            <p className="mt-1 text-[10px] text-slate-400">
              Amber bars show external-load volume (kg); teal bars show bodyweight/timed working sets when 0 kg external load was logged.
            </p>
          </div>
        )}
      </div>

      {/* Exercise Strength / Rep Trend */}
      <div className="rounded-2xl border border-white/10 bg-[#111827] p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            {useEst1RM ? 'Est. 1RM Progression (kg)' : 'Working Reps Progression'}
          </h3>
          {availableExercises.length > 0 && (
            <select
              aria-label="Chart exercise"
              value={selectedExerciseId ?? availableExercises[0].id}
              onChange={(e) => onSelectExerciseId(e.target.value)}
              className="min-h-[36px] max-w-[170px] rounded-xl border border-white/15 bg-[#090D16] px-2 text-xs text-slate-100"
            >
              {availableExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {exerciseTrend.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Log sets for an exercise to plot strength and rep progression.
          </p>
        ) : (
          <div>
            <svg
              role="img"
              aria-label="Exercise progression line chart"
              viewBox="0 0 360 112"
              className="w-full"
            >
              <line x1="18" y1="92" x2="342" y2="92" stroke="#334155" strokeWidth="1" />
              {polylinePoints && (
                <polyline
                  fill="none"
                  stroke="#14B8A6"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylinePoints}
                />
              )}
              {exerciseTrend.map((pt, i) => {
                const x =
                  exerciseTrend.length === 1
                    ? 180
                    : 18 + (i / (exerciseTrend.length - 1)) * 324;
                const val = useEst1RM ? (pt.bestEst1RM ?? pt.topWeightKg) : pt.reps;
                const y =
                  exerciseTrend.length === 1
                    ? 52
                    : 92 - ((val - minStrength) / strengthSpan) * 70;
                return (
                  <g key={`${pt.dateKey}-${i}`}>
                    <circle cx={x} cy={y} r="4" fill="#F59E0B" />
                    <text
                      x={x}
                      y="106"
                      textAnchor="middle"
                      fontSize="8.5"
                      fill="#CBD5E1"
                    >
                      {pt.dateKey.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
            <p className="mt-1 font-mono text-[11px] text-slate-300 tabular-nums">
              Peak:{' '}
              <strong className="text-teal-300">
                {useEst1RM ? `${maxStrength.toFixed(1)} kg Est 1RM` : `${maxStrength} reps`}
              </strong>{' '}
              across {exerciseTrend.length} training day{exerciseTrend.length === 1 ? '' : 's'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
