export interface SplitDayTemplate {
  dayIndex: number; // 0 = Mon .. 6 = Sun
  dayName: string;
  focusLabel: string;
  isRestDay?: boolean;
  exerciseIds: string[];
}

export interface SplitTemplate {
  id: string;
  name: string;
  subtitle: string;
  daysPerWeek: number;
  days: SplitDayTemplate[];
}

export const SPLIT_TEMPLATES: SplitTemplate[] = [
  {
    id: 'upper_lower_4',
    name: 'Upper / Lower Strength',
    subtitle: '4-Day balanced home strength & progressive overload',
    daysPerWeek: 4,
    days: [
      {
        dayIndex: 0,
        dayName: 'Mon',
        focusLabel: 'Lower Body Strength',
        exerciseIds: ['barbell_squat', 'rdl', 'db_lunge', 'plank_interval'],
      },
      {
        dayIndex: 1,
        dayName: 'Tue',
        focusLabel: 'Upper Body Push & Pull',
        exerciseIds: ['pushup', 'pullup', 'db_overhead_press', 'db_row'],
      },
      { dayIndex: 2, dayName: 'Wed', focusLabel: 'Active Recovery / Rest', isRestDay: true, exerciseIds: [] },
      {
        dayIndex: 3,
        dayName: 'Thu',
        focusLabel: 'Lower Body Hypertrophy',
        exerciseIds: ['goblet_squat', 'db_rdl', 'db_lunge', 'plank_interval'],
      },
      {
        dayIndex: 4,
        dayName: 'Fri',
        focusLabel: 'Upper Body Strength',
        exerciseIds: ['pullup', 'db_overhead_press', 'pushup', 'db_row'],
      },
      { dayIndex: 5, dayName: 'Sat', focusLabel: 'Rest / Mobility', isRestDay: true, exerciseIds: [] },
      { dayIndex: 6, dayName: 'Sun', focusLabel: 'Full Rest', isRestDay: true, exerciseIds: [] },
    ],
  },
  {
    id: 'full_body_3',
    name: 'Full Body Strength',
    subtitle: '3-Day high-efficiency compound strength',
    daysPerWeek: 3,
    days: [
      {
        dayIndex: 0,
        dayName: 'Mon',
        focusLabel: 'Full Body A (Squat + Push + Pull)',
        exerciseIds: ['barbell_squat', 'pushup', 'db_row', 'plank_interval'],
      },
      { dayIndex: 1, dayName: 'Tue', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
      {
        dayIndex: 2,
        dayName: 'Wed',
        focusLabel: 'Full Body B (Hinge + Press + Pull)',
        exerciseIds: ['rdl', 'db_overhead_press', 'pullup', 'plank_interval'],
      },
      { dayIndex: 3, dayName: 'Thu', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
      {
        dayIndex: 4,
        dayName: 'Fri',
        focusLabel: 'Full Body C (Goblet + Push + Row)',
        exerciseIds: ['goblet_squat', 'pushup', 'db_row', 'db_lunge'],
      },
      { dayIndex: 5, dayName: 'Sat', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
      { dayIndex: 6, dayName: 'Sun', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
    ],
  },
  {
    id: 'calisthenics_4',
    name: 'Calisthenics Mastery',
    subtitle: '4-Day progressive bodyweight, bar & core skill track',
    daysPerWeek: 4,
    days: [
      {
        dayIndex: 0,
        dayName: 'Mon',
        focusLabel: 'Calisthenics Push & Core',
        exerciseIds: ['pushup', 'pike_pushup', 'plank_interval'],
      },
      {
        dayIndex: 1,
        dayName: 'Tue',
        focusLabel: 'Calisthenics Pull & Legs',
        exerciseIds: ['pullup', 'towel_row', 'bodyweight_squat', 'bodyweight_hinge'],
      },
      { dayIndex: 2, dayName: 'Wed', focusLabel: 'Rest / Mobility', isRestDay: true, exerciseIds: [] },
      {
        dayIndex: 3,
        dayName: 'Thu',
        focusLabel: 'Calisthenics Upper Skill',
        exerciseIds: ['archer_pushup', 'pullup', 'pike_pushup', 'plank_interval'],
      },
      {
        dayIndex: 4,
        dayName: 'Fri',
        focusLabel: 'Calisthenics Lower & Core',
        exerciseIds: ['bodyweight_squat', 'bodyweight_hinge', 'towel_row', 'plank_interval'],
      },
      { dayIndex: 5, dayName: 'Sat', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
      { dayIndex: 6, dayName: 'Sun', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
    ],
  },
  {
    id: 'ppl_6',
    name: 'Push / Pull / Legs',
    subtitle: '6-Day high-volume hypertrophy split',
    daysPerWeek: 6,
    days: [
      { dayIndex: 0, dayName: 'Mon', focusLabel: 'Push A', exerciseIds: ['db_overhead_press', 'pushup', 'pike_pushup'] },
      { dayIndex: 1, dayName: 'Tue', focusLabel: 'Pull A', exerciseIds: ['pullup', 'db_row', 'plank_interval'] },
      { dayIndex: 2, dayName: 'Wed', focusLabel: 'Legs A', exerciseIds: ['barbell_squat', 'rdl', 'db_lunge'] },
      { dayIndex: 3, dayName: 'Thu', focusLabel: 'Push B', exerciseIds: ['pushup', 'db_overhead_press', 'archer_pushup'] },
      { dayIndex: 4, dayName: 'Fri', focusLabel: 'Pull B', exerciseIds: ['db_row', 'pullup', 'plank_interval'] },
      { dayIndex: 5, dayName: 'Sat', focusLabel: 'Legs B', exerciseIds: ['goblet_squat', 'db_rdl', 'bodyweight_squat'] },
      { dayIndex: 6, dayName: 'Sun', focusLabel: 'Full Rest', isRestDay: true, exerciseIds: [] },
    ],
  },
  {
    id: 'hiit_cardio_4',
    name: 'Home Cardio & HIIT Burn',
    subtitle: '4-Day zero-equipment Ghost Jump Rope, HIIT & bodyweight conditioning',
    daysPerWeek: 4,
    days: [
      {
        dayIndex: 0,
        dayName: 'Mon',
        focusLabel: 'Ghost Jump Rope & HIIT Circuits',
        exerciseIds: ['ghost_jump_rope', 'high_knees', 'mountain_climbers', 'plank_interval'],
      },
      { dayIndex: 1, dayName: 'Tue', focusLabel: 'Active Recovery / Mobility', isRestDay: true, exerciseIds: [] },
      {
        dayIndex: 2,
        dayName: 'Wed',
        focusLabel: 'Strength + Cardio Finisher',
        exerciseIds: ['goblet_squat', 'pushup', 'db_row', 'ghost_jump_rope'],
      },
      { dayIndex: 3, dayName: 'Thu', focusLabel: 'Rest', isRestDay: true, exerciseIds: [] },
      {
        dayIndex: 4,
        dayName: 'Fri',
        focusLabel: 'Athletic HIIT & Agility Burn',
        exerciseIds: ['lateral_skaters', 'shadow_boxing', 'burpees', 'jumping_jacks'],
      },
      {
        dayIndex: 5,
        dayName: 'Sat',
        focusLabel: 'Low-Impact Cardio & Core',
        exerciseIds: ['ghost_jump_rope', 'shadow_boxing', 'plank_interval'],
      },
      { dayIndex: 6, dayName: 'Sun', focusLabel: 'Full Rest', isRestDay: true, exerciseIds: [] },
    ],
  },
];

export function getSplitTemplateById(id: string): SplitTemplate {
  return SPLIT_TEMPLATES.find((s) => s.id === id) ?? SPLIT_TEMPLATES[0];
}

export const DAY_WORKOUT_FOCUSES = [
  { id: 'upper', label: 'Upper Body Strength', exerciseIds: ['pushup', 'pullup', 'db_overhead_press', 'db_row'] },
  { id: 'lower', label: 'Lower Body Strength', exerciseIds: ['goblet_squat', 'db_rdl', 'db_lunge', 'plank_interval'] },
  { id: 'full_body', label: 'Full Body Strength', exerciseIds: ['goblet_squat', 'pushup', 'db_row', 'plank_interval'] },
  { id: 'push', label: 'Upper Body Push', exerciseIds: ['db_overhead_press', 'pushup', 'pike_pushup'] },
  { id: 'pull', label: 'Upper Body Pull', exerciseIds: ['pullup', 'db_row', 'towel_row'] },
  { id: 'cardio_hiit', label: 'Cardio / HIIT', exerciseIds: ['ghost_jump_rope', 'high_knees', 'mountain_climbers', 'plank_interval'] },
] as const;
