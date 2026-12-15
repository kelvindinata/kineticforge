import { memo, useId } from 'react';
import type { ExerciseDefinition } from '../data/exercises';
import { muscleRegions, type Region } from '../engines/muscleRegions';

export const BODY_SILHOUETTE_PATH =
  'M0 14H5L17 20Q26 20 26 34L33 70L34 77L29 76L19 49L17 37L15 54Q23 72 14 96Q18 105 12 125L16 132H6L3 96L0 76Z';

// Half silhouettes in local coordinates, mirrored about each body's midline.
export const FRONT_REGION_PATHS: Partial<Record<Region,string>> = {
  shoulders:'M13 20 Q25 19 25 34 L18 31Z',
  chest:'M1 23 L13 21 L18 32 Q13 39 1 36Z',
  biceps:'M19 33 L25 35 L27 49 L21 47Z',
  forearms:'M21 49 L27 50 L32 69 L28 70Z',
  abs:'M1 38 L9 38 L7 59 L1 63Z',
  obliques:'M11 38 L16 36 L14 54 L9 58Z',
  'hip flexors':'M8 60 L15 55 L17 64 L5 70Z',
  adductors:'M1 67 L7 71 L3 87 L1 78Z',
  quads:'M8 71 L17 65 Q20 76 13 94 L5 93Z',
  calves:'M5 100 L13 98 Q18 107 11 125 L8 124Z',
};
export const BACK_REGION_PATHS: Partial<Record<Region,string>> = {
  traps:'M1 15 L17 21 L1 33Z', shoulders:'M18 21 Q26 23 25 33 L17 30Z',
  'upper back':'M2 34 L16 23 L15 36 L5 40Z',
  triceps:'M18 32 L25 35 L27 49 L21 47Z', forearms:FRONT_REGION_PATHS.forearms,
  lats:'M5 42 L17 37 L14 50 L8 55Z',
  'lower back':'M1 36 L7 56 L1 60Z',
  glutes:'M1 62 L11 57 L16 70 Q10 76 1 71Z',
  abductors:'M12 56 Q19 60 18 70Z',
  hamstrings:'M2 73 Q10 77 17 72 L13 94 L5 93Z', calves:FRONT_REGION_PATHS.calves,
};

export const MuscleMap = memo(function MuscleMap({exercise,small=false}:{exercise:ExerciseDefinition;small?:boolean}) {
  const pattern = useId();
  const {primary,secondary,unmapped,cardio,target} = muscleRegions(exercise);
  const label = cardio ? 'Cardio' : primary.length ? 'Primary · '+primary.join(', ') :
    target ? 'Target · '+target : 'Muscle map unavailable';
  const support = secondary.length ? 'Secondary · '+secondary.join(', ') : '';
  const other = unmapped.filter(name=>name!==target);
  const description = [label,support,...other].filter(Boolean).join('. ');
  return <span className={small?'inline-flex align-middle mr-2':'flex items-center gap-3 rounded-xl bg-slate-950/60 p-3 text-xs'}>
    {(primary.length>0 || secondary.length>0) && <svg role="img" aria-label={description} viewBox="0 0 144 136"
      className={small?'w-14':'w-2/5 max-w-40 shrink-0'} data-muscle-map="">
      <defs><pattern id={pattern} width="5" height="5" patternUnits="userSpaceOnUse">
        <rect width="5" height="5" fill="#14B8A6"/><path d="M0 5L5 0" stroke="#083344" strokeWidth="1.6"/>
      </pattern></defs>
      {[FRONT_REGION_PATHS,BACK_REGION_PATHS].map((zones,i)=><g key={i} transform={`translate(${36+i*72} 1)`}>
        <ellipse cy="9" rx="7" ry="8" fill="#64748b"/>
        {[1,-1].map(side=><g key={side} transform={`scale(${side} 1)`}>
          <path fill="#1e293b" stroke="#64748b" strokeWidth=".7" d={BODY_SILHOUETTE_PATH}/>
          {Object.entries(zones).map(([key,d])=>{
            const region=key as Region;
            return <path key={key} d={d} fill={primary.includes(region)?'#F59E0B':secondary.includes(region)?`url(#${pattern})`:'#334155'}/>;
          })}
        </g>)}
      </g>)}
    </svg>}
    {small ? (!primary.length && <span className="text-xs text-slate-300">{label}</span>) :
      <span className="space-y-1">
        <span className="block font-semibold text-amber-300">{label}</span>
        {support && <span className="block text-teal-300">{support} (striped)</span>}
        {other.length>0 && <span className="block text-slate-300">Also listed · {other.join(', ')}</span>}
      </span>}
  </span>;
});
