import type { ExerciseDefinition } from '../data/exercises';
import { CIRCUIT_EXTRA_MUSCLE_ROLES } from '../data/circuitMoves';
import { CC0_EXTRA_MUSCLE_ROLES } from '../data/cc0VideoMoves';
import { TIFFXDAN_EXTRA_MUSCLE_ROLES } from '../data/tiffxdanMoves';

const aliases = {
  chest: ['pectorals','upper chest'], shoulders: ['deltoids','delts','rear deltoids'],
  biceps: [], triceps: [], forearms: ['wrist flexors','wrist extensors','grip muscles'],
  traps: ['trapezius'], 'upper back': ['rhomboids'], lats: ['latissimus dorsi'],
  'lower back': [], abs: ['abdominals','lower abs'], obliques: [], glutes: [],
  'hip flexors': [], adductors: ['inner thighs'], abductors: [],
  quads: ['quadriceps'], hamstrings: [], calves: ['soleus'],
};
export type Region = keyof typeof aliases;
export const ALL_REGIONS = Object.keys(aliases) as Region[];
export const REGION_LABELS: Record<Region, string> = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  traps: 'Traps',
  'upper back': 'Upper Back',
  lats: 'Lats',
  'lower back': 'Lower Back',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  'hip flexors': 'Hip Flexors',
  adductors: 'Adductors',
  abductors: 'Abductors',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
};
const lookup = new Map<string,Region>();
for (const key of Object.keys(aliases) as Region[]) {
  for (const name of [key,...aliases[key]]) lookup.set(name,key);
}

type Roles = [Region[],Region[]];
const squat: Roles = [['quads','glutes'],['hamstrings','abs']];
const push: Roles = [['chest'],['triceps','shoulders','abs']];
const hinge: Roles = [['hamstrings','glutes'],['lower back','abs']];
const press: Roles = [['shoulders'],['triceps','abs']];
const row: Roles = [['lats','upper back'],['biceps','forearms']];
const curated = new Map<string,Roles>(Object.entries({
  bodyweight_squat:squat, goblet_squat:squat, barbell_squat:squat, db_lunge:squat,
  incline_pushup:push, pushup:push, archer_pushup:push,
  rdl:hinge, db_rdl:hinge, bodyweight_hinge:hinge, db_overhead_press:press, pike_pushup:press,
  pullup:row, db_row:row, towel_row:row, plank_interval:[['abs'],['obliques','shoulders']],
  ghost_jump_rope:[[],['calves']], jumping_jacks:[[],['calves','abductors','shoulders']],
  shadow_boxing:[[],['shoulders','obliques']], high_knees:[[],['hip flexors','calves']],
  mountain_climbers:[[],['abs','hip flexors','shoulders']], lateral_skaters:[[],['glutes','quads']],
  burpees:[[],['quads','glutes','chest']],
  ...CIRCUIT_EXTRA_MUSCLE_ROLES,
  ...CC0_EXTRA_MUSCLE_ROLES,
  ...TIFFXDAN_EXTRA_MUSCLE_ROLES,
} satisfies Record<string,Roles>));

export function muscleRegions({ id, library }: Pick<ExerciseDefinition, 'id' | 'library'>) {
  return resolveMuscleRoles({ id, library });
}

export function resolveMuscleRoles(
  { id, library }: Pick<ExerciseDefinition, 'id' | 'library'>,
  validatedStabilizers: Region[] = [],
) {
  const builtin = curated.get(id);
  const [targets, helpers] = library ? [[library.target], library.secondary_muscles] : builtin ?? [[],[]];
  const resolve = (labels:string[]) => [...new Set(labels.flatMap(label=>lookup.get(label) ?? []))];
  const primary = resolve(targets);
  const secondary = resolve(helpers).filter(region=>!primary.includes(region));
  const stabilizers = [...new Set(validatedStabilizers)].filter(
    (region) => !primary.includes(region) && !secondary.includes(region),
  );
  const cardio = targets.includes('cardiovascular system') || (!!builtin && !library && !targets.length);
  const unmapped = [...new Set([...targets,...helpers].filter(t=>!lookup.has(t) && t!=='cardiovascular system'))];
  return {primary,secondary,stabilizers,cardio,unmapped,target:targets[0]};
}
