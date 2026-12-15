import type { ExerciseDefinition } from './exercises';
export interface Entry {
  id:string; name:string; category:string; body_part:string; equipment:string;
  target:string; secondary_muscles:string[]; text:string; steps:string[];
}
const gear: Record<string,string> = {
  dumbbell:'adjustable_dumbbells', band:'resistance_bands', 'resistance band':'resistance_bands',
  kettlebell:'kettlebell', barbell:'barbell', 'stability ball':'stability_ball',
  'medicine ball':'medicine_ball', 'wheel roller':'ab_wheel', 'bosu ball':'bosu', roller:'roller',
  rope:'rope', 'ez barbell':'ez_bar', 'olympic barbell':'olympic_bar', 'trap bar':'trap_bar'
};
export function classify(row: Entry) {
  const e=row.equipment;
  const tier=e==='body weight' ? 'Minimal home' :
    ['barbell','ez barbell','olympic barbell','weighted'].includes(e) ? 'Heavy home gym' :
    ['medicine ball','stability ball','band','resistance band','dumbbell','kettlebell','rope','bosu ball','roller','wheel roller'].includes(e) ? 'Standard home' : 'Gym / specialty';
  const text=(row.name+' '+row.text).toLowerCase();
  const required=new Set<string>(gear[e]?[gear[e]]:[]);
  for(const [pattern,key] of [
    [/pull[- ]?up bar|chin[- ]?up bar|hang(ing)? from (a |the )?bar|pull[- ]?up|chin[- ]?up/,'pullup_bar'],
    [/bench/,'weight_bench'],[/chair/,'chair'],[/wall/,'wall'],[/stairs?|step platform/,'stairs'],
    [/parallel bars|dip bars/,'dip_bars'],[/gymnastic rings/,'gymnastic_rings'],
    [/stability ball|exercise ball/,'stability_ball'],[/resistance band/,'resistance_bands']
  ] as const) if(pattern.test(text)) required.add(key);
  const verified=(e==='body weight'||!!gear[e]) && !/machine|cable|partner|assisted|rack|platform|box |suspension|smith |anchor|incline bench|decline bench|weighted vest/.test(text)
    && !(['rope','weighted','assisted'].includes(e));
  return {tier,required:[...required],verified};
}
export const imported: ExerciseDefinition[]=[];
export function toExercise(row:Entry):ExerciseDefinition {
  const {tier,required,verified}=classify(row);
  const cardio=row.body_part==='cardio';
  const pattern=cardio?'cardio':row.body_part.includes('legs')?'squat':row.body_part==='waist'?'core':row.body_part==='back'?'row':'press';
  return {
    id:row.id,name:row.name,nameId:row.name,category:cardio?'cardio':'strength',
    loadMode:row.equipment==='body weight'?'bw_tiered':row.equipment==='dumbbell'?'db_per_hand':'bb_total',
    bilateralDumbbell:row.equipment==='dumbbell' && /two dumbbells|each hand/i.test(row.text) && !/single|one arm|alternat/i.test(row.name),
    movementPattern:pattern, difficulty:null, requiredToolIds:required, progressionFamily:row.id,swapFallbackIds:[],
    cameraAngleHint:'Front View', formScoringEnabled:false,startPhotoPath:'',startPhotoCaption:'',
    cues:row.steps.length?row.steps:[row.text],spokenInstructions:{'en-US':row.text,'id-ID':row.text},
    defaultSets:3,defaultReps:cardio?1:10,defaultRestSec:60,defaultWorkSec:cardio?30:undefined,
    library:{...row,tier,verified}
  };
}
export async function loadCatalog(){
  const response=await fetch(import.meta.env.BASE_URL+'catalog-7455.bin');
  if(!response.ok || !response.body) throw Error('Catalog unavailable');
  const rows:Entry[]=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
  if(rows.length!==1324) throw Error('Catalog incomplete');
  imported.splice(0,imported.length,...rows.map(toExercise));
}