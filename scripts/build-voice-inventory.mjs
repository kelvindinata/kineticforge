import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();
const EXERCISE_SOURCES = [
  { file: path.join(ROOT, 'src', 'data', 'exercises.ts'), varName: 'EXERCISES' },
  { file: path.join(ROOT, 'src', 'data', 'circuitMoves.ts'), varName: 'CIRCUIT_EXTRA_EXERCISES' },
  { file: path.join(ROOT, 'src', 'data', 'cc0VideoMoves.ts'), varName: 'CC0_EXTRA_EXERCISES' },
  { file: path.join(ROOT, 'src', 'data', 'tiffxdanMoves.ts'), varName: 'TIFFXDAN_EXTRA_EXERCISES' },
];
const OUT_PATH = path.join(ROOT, 'scripts', 'voice-inventory.json');

const VOICE = 'en-US-BrianNeural';
const LANGUAGE = 'en-US';
const FORMAT = 'mp3';

const PROFILES = {
  standard: { rate: '+0%', pitch: '+0Hz', volume: '+0%' },
  exercise_demo: { rate: '-8%', pitch: '+0Hz', volume: '+0%' },
  countdown: { rate: '+5%', pitch: '+0Hz', volume: '+0%' },
  form_correction: { rate: '+0%', pitch: '+0Hz', volume: '+0%' },
  motivation: { rate: '+5%', pitch: '+5Hz', volume: '+0%' },
  recovery: { rate: '-10%', pitch: '+0Hz', volume: '+0%' },
};

function readPropertyString(obj, propName) {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : '';
    if (key === propName && ts.isStringLiteralLike(prop.initializer)) {
      return prop.initializer.text;
    }
  }
  return null;
}

function readSpokenEn(obj) {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : '';
    if (key === 'spokenInstructions' && ts.isObjectLiteralExpression(prop.initializer)) {
      return readPropertyString(prop.initializer, 'en-US');
    }
  }
  return null;
}

function extractBuiltInExercises() {
  const results = [];
  const seenIds = new Set();

  for (const { file, varName } of EXERCISE_SOURCES) {
    const sourceText = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true);

    function visit(node) {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === varName &&
        node.initializer &&
        ts.isArrayLiteralExpression(node.initializer)
      ) {
        for (const el of node.initializer.elements) {
          if (!ts.isObjectLiteralExpression(el)) continue;
          const id = readPropertyString(el, 'id');
          const spokenEn = readSpokenEn(el);
          if (id && spokenEn && !seenIds.has(id)) {
            seenIds.add(id);
            results.push({ id, text: spokenEn });
          }
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sf);
  }

  if (results.length < 80) {
    throw new Error(`Expected >= 80 curated exercises across sources, found ${results.length}`);
  }
  return results;
}

function clip(id, category, profile, text, extra = {}) {
  const p = PROFILES[profile];
  if (!p) throw new Error(`Unknown profile "${profile}" for clip "${id}"`);
  return {
    id,
    category,
    profile,
    rate: p.rate,
    pitch: p.pitch,
    volume: p.volume,
    text,
    preload: Boolean(extra.preload),
    ...(extra.exerciseId ? { exerciseId: extra.exerciseId } : {}),
  };
}

const numberWords = [
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
];

const clips = [
  // Test Voice clip
  clip('test_welcome', 'test', 'standard', "Welcome to Kinetic Forge. Let's get to work!", {
    preload: true,
  }),

  // A. Workout guidance
  clip('workout_welcome', 'workout', 'standard', 'Welcome to Kinetic Forge.'),
  clip('workout_ready', 'workout', 'standard', 'Your workout is ready.'),
  clip('workout_get_in_position', 'workout', 'standard', 'Get into position.'),
  clip('workout_prepare_next_set', 'workout', 'standard', 'Prepare for your next set.'),
  clip('workout_begin', 'workout', 'standard', 'Begin your workout.'),
  clip('workout_start_set', 'workout', 'countdown', 'Start set.', { preload: true }),
  clip('workout_paused', 'workout', 'standard', 'Paused.', { preload: true }),
  clip('workout_resumed', 'workout', 'countdown', 'Resumed. Keep pushing.', { preload: true }),
  clip('workout_set_complete', 'workout', 'standard', 'Set complete.', { preload: true }),
  clip('workout_complete', 'workout', 'motivation', 'Workout complete.'),

  // B. Work and rest timers
  clip('timer_get_ready', 'countdown', 'countdown', 'Get ready.', { preload: true }),
  ...numberWords.map((word, idx) =>
    clip(`timer_count_${idx + 1}`, 'countdown', 'countdown', word, { preload: idx < 5 }),
  ),
  clip('timer_begin', 'countdown', 'countdown', 'Begin.', { preload: true }),
  clip('timer_10s_remaining', 'countdown', 'countdown', 'Ten seconds remaining.', {
    preload: true,
  }),
  clip('timer_5s_remaining', 'countdown', 'countdown', 'Five seconds remaining.', {
    preload: true,
  }),
  clip('timer_times_up', 'countdown', 'countdown', "Time's up.", { preload: true }),
  clip('timer_rest_begins', 'rest', 'standard', 'Rest begins now.', { preload: true }),
  clip('timer_next_set_coming', 'rest', 'standard', 'Your next set is coming up.'),
  clip('timer_rest_complete', 'rest', 'standard', 'Rest complete.', { preload: true }),
  clip('timer_interval_work', 'countdown', 'countdown', 'Work!', { preload: true }),
  clip('timer_interval_rest', 'rest', 'standard', 'Rest.', { preload: true }),
  clip('timer_interval_complete', 'motivation', 'motivation', 'Interval complete. Great work.'),

  // C. Repetition counting (1-100 + progress cues)
  ...Array.from({ length: 100 }, (_, i) =>
    clip(`rep_${i + 1}`, 'rep', 'countdown', String(i + 1), { preload: i < 15 }),
  ),
  clip('rep_halfway', 'rep', 'motivation', 'Halfway there.'),
  clip('rep_three_more', 'rep', 'countdown', 'Three more reps.'),
  clip('rep_two_more', 'rep', 'countdown', 'Two more reps.'),
  clip('rep_last_rep', 'rep', 'countdown', 'Last rep.'),

  // D. Exercise instructions (strictly from src/data/exercises.ts)
  ...extractBuiltInExercises().map((ex) =>
    clip(`ex_${ex.id}`, 'instruction', 'exercise_demo', ex.text, { exerciseId: ex.id }),
  ),

  // E. AI form-tracking feedback
  clip('form_chest_up', 'correction', 'form_correction', 'Keep your chest up.'),
  clip('form_core_engaged', 'correction', 'form_correction', 'Keep your core engaged.'),
  clip('form_slow_down', 'correction', 'form_correction', 'Slow down.'),
  clip('form_control_movement', 'correction', 'form_correction', 'Control your movement.'),
  clip('form_knees_aligned', 'correction', 'form_correction', 'Keep your knees aligned with your toes.'),
  clip('form_drop_hips_lower', 'correction', 'form_correction', 'Drop your hips slightly lower.'),
  clip('form_good_rep', 'motivation', 'motivation', 'Good repetition.'),
  clip('form_move_back_frame', 'tracking', 'form_correction', 'Move back into the camera frame.', {
    preload: true,
  }),
  clip('form_full_body_visible', 'tracking', 'form_correction', 'Make sure your full body is visible.', {
    preload: true,
  }),
  clip(
    'form_turn_sideways',
    'tracking',
    'form_correction',
    'Turn ninety degrees sideways so side view depth can be measured.',
    { preload: true },
  ),
  clip(
    'form_unable_to_assess',
    'tracking',
    'standard',
    'Unable to assess form. Adjust camera positioning so your body stays visible.',
  ),

  // F. Motivation & achievements
  clip('motivation_great_work', 'motivation', 'motivation', 'Great work.'),
  clip('motivation_keep_it_up', 'motivation', 'motivation', 'Keep it up.'),
  clip('motivation_you_got_this', 'motivation', 'motivation', "You've got this."),
  clip('motivation_excellent_effort', 'motivation', 'motivation', 'Excellent effort.'),
  clip('motivation_personal_record', 'motivation', 'motivation', 'Personal record achieved.', {
    preload: true,
  }),
  clip('motivation_another_set', 'motivation', 'motivation', "That's another set completed."),
  clip('motivation_stay_consistent', 'motivation', 'motivation', 'Stay consistent.'),
  clip('motivation_workout_well_done', 'motivation', 'motivation', 'Workout complete. Well done.'),

  // G. Safety & recovery
  clip('safety_recover', 'recovery', 'recovery', 'Take a moment to recover.'),
  clip('safety_breathe', 'recovery', 'recovery', 'Remember to breathe.'),
  clip('safety_water', 'recovery', 'recovery', 'Take a water break when needed.'),
  clip('safety_stop_pain', 'safety', 'recovery', 'Stop if you experience pain or dizziness.'),
];

// Evaluate only our repository-owned routine module (its TypeScript imports are types).
const routineSource = fs.readFileSync(path.join(ROOT, 'src/data/routines.ts'), 'utf8');
const routineModule = await import('data:text/javascript;base64,' + Buffer.from(ts.transpile(routineSource, {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022,
})).toString('base64'));
const routineSteps = new Map();
for (const focus of ['upper', 'lower', 'full_body', 'cardio_hiit']) {
  for (let rotation = 0; rotation < 16; rotation++) {
    const { warmUp, cooldown } = routineModule.pickWarmupAndCooldown(focus, rotation, true);
    for (const step of [...warmUp, ...cooldown]) routineSteps.set(step.id, step);
  }
}
for (const step of [...routineSteps.values()].sort((a,b) => a.id.localeCompare(b.id))) {
  clips.push(clip('routine_' + step.id, 'workout', 'exercise_demo', `${step.name}. ${step.cue['en-US']}`, { preload: true }));
}

const seen = new Set();
for (const c of clips) {
  if (seen.has(c.id)) throw new Error(`Duplicate clip id: ${c.id}`);
  seen.add(c.id);
}

const inventory = {
  version: 1,
  voice: VOICE,
  language: LANGUAGE,
  format: FORMAT,
  profiles: PROFILES,
  clips,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(inventory, null, 2) + '\n', 'utf8');
console.log(`Wrote ${clips.length} Brian Neural inventory entries to ${OUT_PATH}`);
