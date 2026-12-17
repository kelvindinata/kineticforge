import type { TrackedMovementKind } from './formEvaluator';

type Rep = { minKneeAngleDeg: number; maxTorsoLeanDeg: number; bottomPhaseReliable: boolean };
export type LiveFormCue = { id: string; clipId?: string; en: string; idText: string };
const cue = (id: string, en: string, idText: string, clipId?: string): LiveFormCue => ({ id, en, idText, clipId });

// Evaluator's primary/secondary fields encode different joints for each movement.
export function getLiveFormCue(kind: TrackedMovementKind, rep: Rep): LiveFormCue | null {
  if (!rep.bottomPhaseReliable) return null;
  const primary = rep.minKneeAngleDeg;
  const secondary = rep.maxTorsoLeanDeg;
  if (kind === 'squat') {
    if (secondary > 45) return cue('squat_torso', 'Keep your chest up on the next rep.', 'Jaga dada tetap tegak pada repetisi berikutnya.', 'form_chest_up');
    if (primary > 105) return cue('squat_depth', 'Try a little more depth if comfortable.', 'Jika nyaman, coba turun sedikit lebih dalam.');
  } else if (kind === 'pushup') {
    if (secondary > 17) return cue('pushup_line', 'Brace your abs and keep hips in line with shoulders and heels.', 'Kencangkan perut. Jaga pinggul segaris dengan bahu dan tumit.');
    if (primary > 103) return cue('pushup_depth', 'Lower your chest a little more if comfortable.', 'Jika nyaman, turunkan dada sedikit lebih rendah.');
  } else if (kind === 'hinge') {
    if (secondary < 137) return cue('hinge_knees', 'Soften your knees, then send your hips back.', 'Tekuk lutut sedikit, lalu dorong pinggul ke belakang.');
    if (primary > 118) return cue('hinge_range', 'Start the next rep by sending your hips back.', 'Mulai repetisi berikutnya dengan mendorong pinggul ke belakang.');
  } else {
    if (secondary > 18) return cue('press_balance', 'Press both hands up evenly on the next rep.', 'Dorong kedua tangan ke atas secara seimbang.');
    if (primary < 158) return cue('press_range', 'Reach a little higher if your shoulders feel comfortable.', 'Jika bahu nyaman, dorong sedikit lebih tinggi.');
  }
  return null;
}
