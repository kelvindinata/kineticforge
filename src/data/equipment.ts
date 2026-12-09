export interface BuiltInTool {
  id: string;
  name: string;
  category: 'weighted' | 'pull' | 'push' | 'calisthenics' | 'conditioning';
}

export const BUILT_IN_TOOLS: BuiltInTool[] = [
  ...Object.entries({chair:'Chair', wall:'Wall', stairs:'Stairs', stability_ball:'Stability ball',medicine_ball:'Medicine ball', bosu:'BOSU ball',roller:'Foam roller',rope:'Rope',ez_bar:'EZ curl bar',olympic_bar:'Olympic bar',trap_bar:'Trap bar'}).map(([id,name])=>({id,name,category:'conditioning' as const})),
  { id: 'adjustable_dumbbells', name: 'Adjustable Dumbbells', category: 'weighted' },
  { id: 'light_dumbbells_2kg', name: '2 kg Light Dumbbells', category: 'weighted' },
  { id: 'barbell', name: 'Barbell & Plates', category: 'weighted' },
  { id: 'pullup_bar', name: 'Pull-up Bar', category: 'pull' },
  { id: 'weight_bench', name: 'Weight Bench', category: 'push' },
  { id: 'resistance_bands', name: 'Resistance Bands', category: 'calisthenics' },
  { id: 'kettlebell', name: 'Kettlebell', category: 'weighted' },
  { id: 'dip_bars', name: 'Dip Bars / Parallettes', category: 'calisthenics' },
  { id: 'gymnastic_rings', name: 'Gymnastic Rings', category: 'calisthenics' },
  { id: 'ab_wheel', name: 'Ab Wheel', category: 'conditioning' },
];

export interface GearPreset {
  id: 'full_home' | 'db_pullup' | 'bodyweight_only';
  name: string;
  description: string;
  toolIds: string[];
}

export const GEAR_PRESETS: GearPreset[] = [
  {
    id: 'full_home',
    name: 'Full Home Gym',
    description: 'Adjustable Dumbbells, Barbell, Pull-up Bar & 2 kg Light DBs',
    toolIds: ['adjustable_dumbbells', 'barbell', 'pullup_bar', 'light_dumbbells_2kg'],
  },
  {
    id: 'db_pullup',
    name: 'Dumbbells & Pull-up Bar',
    description: 'Adjustable Dumbbells + Pull-up Bar',
    toolIds: ['adjustable_dumbbells', 'pullup_bar'],
  },
  {
    id: 'bodyweight_only',
    name: 'Bodyweight Only',
    description: 'Zero gear — pure calisthenics & floor work',
    toolIds: [],
  },
];
