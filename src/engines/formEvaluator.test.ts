import { describe, it, expect } from 'vitest';
import {
  computeJointAngleDeg,
  createSquatTrackerState,
  evaluateSquatFrame,
  summarizeSquatSet,
  type FrameDimensions,
  type NormalizedLandmark,
} from './formEvaluator';

/**
 * Build a 33-landmark MediaPipe array representing a physically consistent side-view squat
 * given knee angle (deg), torso lean from vertical (deg), and target frame dimensions.
 * Coordinates are built in physical pixel space first, then normalized by (width, height),
 * mimicking MediaPipe's exact normalized coordinate convention.
 */
function makeSideViewSquatLandmarks(
  kneeAngleDeg: number,
  torsoLeanDeg: number,
  dims: FrameDimensions,
  visibility = 0.95,
): NormalizedLandmark[] {
  const lms: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.1,
  }));

  const scale = Math.min(dims.width, dims.height);
  const shinLen = 0.25 * scale;
  const thighLen = 0.25 * scale;
  const torsoLen = 0.30 * scale;

  // Ankle fixed near lower center
  const ankleX = dims.width * 0.5;
  const ankleY = dims.height * 0.85;

  // Compute shin tilt slightly forward as knee flexes (0 deg when straight, ~22 deg at 90 deg knee)
  const flexion = Math.max(0, 180 - kneeAngleDeg);
  const shinTiltRad = (Math.min(24, flexion * 0.24) * Math.PI) / 180;

  // Knee relative to ankle (forward = +x, up = -y)
  const kneeX = ankleX + Math.sin(shinTiltRad) * shinLen;
  const kneeY = ankleY - Math.cos(shinTiltRad) * shinLen;

  // Vector from knee to ankle is (-sin(shinTilt), +cos(shinTilt))
  // Angle between (knee->ankle) and (knee->hip) must equal kneeAngleDeg.
  // Going clockwise/backwards from shin vector toward hip (-x, -y):
  const shinDownAngle = Math.atan2(ankleY - kneeY, ankleX - kneeX); // ~ +90deg + shinTilt
  const thighAngle = shinDownAngle + (kneeAngleDeg * Math.PI) / 180;
  const hipX = kneeX + Math.cos(thighAngle) * thighLen;
  const hipY = kneeY + Math.sin(thighAngle) * thighLen;

  // Torso leans forward (+x) from vertical up (-y) by torsoLeanDeg
  const leanRad = (torsoLeanDeg * Math.PI) / 180;
  const shoulderX = hipX + Math.sin(leanRad) * torsoLen;
  const shoulderY = hipY - Math.cos(leanRad) * torsoLen;

  // Left side facing camera (indices 11, 23, 25, 27); right side slightly behind (side profile)
  const setPoint = (idx: number, px: number, py: number, vis: number) => {
    lms[idx] = { x: px / dims.width, y: py / dims.height, z: 0, visibility: vis };
  };

  setPoint(11, shoulderX, shoulderY, visibility);
  setPoint(23, hipX, hipY, visibility);
  setPoint(25, kneeX, kneeY, visibility);
  setPoint(27, ankleX, ankleY, visibility);

  // Far-side shoulder very close horizontally (side profile -> small shoulder span / torso ratio)
  setPoint(12, shoulderX - 0.04 * torsoLen, shoulderY, visibility * 0.8);
  setPoint(24, hipX - 0.04 * torsoLen, hipY, visibility * 0.8);
  setPoint(26, kneeX - 0.02 * torsoLen, kneeY, visibility * 0.7);
  setPoint(28, ankleX - 0.02 * torsoLen, ankleY, visibility * 0.7);

  return lms;
}

/** Build a clear FRONT-FACING standing/squatting pose (wide horizontal shoulder & hip span) */
function makeFrontFacingLandmarks(dims: FrameDimensions, visibility = 0.96): NormalizedLandmark[] {
  const lms: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.1,
  }));
  const scale = Math.min(dims.width, dims.height);
  const cx = dims.width * 0.5;
  const shoulderY = dims.height * 0.25;
  const hipY = shoulderY + 0.30 * scale;
  const kneeY = hipY + 0.22 * scale;
  const ankleY = kneeY + 0.22 * scale;
  const halfShoulderSpan = 0.16 * scale; // total span 0.32 vs torso 0.30 -> ratio > 1.0 (clearly front-facing!)

  const setPoint = (idx: number, px: number, py: number) => {
    lms[idx] = { x: px / dims.width, y: py / dims.height, z: 0, visibility };
  };
  setPoint(11, cx - halfShoulderSpan, shoulderY);
  setPoint(12, cx + halfShoulderSpan, shoulderY);
  setPoint(23, cx - halfShoulderSpan * 0.7, hipY);
  setPoint(24, cx + halfShoulderSpan * 0.7, hipY);
  setPoint(25, cx - halfShoulderSpan * 0.75, kneeY);
  setPoint(26, cx + halfShoulderSpan * 0.75, kneeY);
  setPoint(27, cx - halfShoulderSpan * 0.75, ankleY);
  setPoint(28, cx + halfShoulderSpan * 0.75, ankleY);
  return lms;
}

function runRepSequence(
  state: ReturnType<typeof createSquatTrackerState>,
  startMs: number,
  angles: Array<{ knee: number; lean: number; vis?: number; isNull?: boolean; dtMs?: number }>,
  dims: FrameDimensions,
) {
  let cur = state;
  let t = startMs;
  for (const step of angles) {
    t += step.dtMs ?? 110;
    const lms = step.isNull ? null : makeSideViewSquatLandmarks(step.knee, step.lean, dims, step.vis ?? 0.95);
    cur = evaluateSquatFrame(cur, lms, dims, t).nextState;
  }
  return { state: cur, endMs: t };
}

describe('formEvaluator (Squat)', () => {
  const portraitDims: FrameDimensions = { width: 720, height: 1280 };
  const landscapeDims: FrameDimensions = { width: 1280, height: 720 };

  it('produces identical joint angles across 9:16 portrait and 16:9 landscape aspect ratios for the same physical pose', () => {
    const lmsPortrait = makeSideViewSquatLandmarks(92, 28, portraitDims);
    const lmsLandscape = makeSideViewSquatLandmarks(92, 28, landscapeDims);

    const anglePortrait = computeJointAngleDeg(lmsPortrait[23], lmsPortrait[25], lmsPortrait[27], portraitDims);
    const angleLandscape = computeJointAngleDeg(lmsLandscape[23], lmsLandscape[25], lmsLandscape[27], landscapeDims);

    expect(anglePortrait).toBeCloseTo(92, 1);
    expect(angleLandscape).toBeCloseTo(92, 1);
    expect(Math.abs(anglePortrait - angleLandscape)).toBeLessThan(0.5);
  });

  it('scores a clean 3-rep side-view squat set accurately with high depth & lockout score', () => {
    let state = createSquatTrackerState();
    let t = 0;

    // Standing warmup frames
    ({ state, endMs: t } = runRepSequence(
      state,
      t,
      Array.from({ length: 5 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));

    const cleanRep = [
      { knee: 162, lean: 15 },
      { knee: 145, lean: 22 },
      { knee: 125, lean: 28 },
      { knee: 105, lean: 30 },
      { knee: 88, lean: 32 },
      { knee: 85, lean: 32 },
      { knee: 88, lean: 31 },
      { knee: 108, lean: 28 },
      { knee: 132, lean: 22 },
      { knee: 155, lean: 14 },
      { knee: 170, lean: 10 },
      { knee: 172, lean: 10 },
    ];

    for (let i = 0; i < 3; i++) {
      ({ state, endMs: t } = runRepSequence(state, t, cleanRep, portraitDims));
    }

    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('assessed');
    if (summary.status === 'assessed') {
      expect(summary.repsCounted).toBe(3);
      expect(summary.assessedReps).toBe(3);
      expect(summary.unreliableReps).toBe(0);
      expect(summary.score).toBeGreaterThanOrEqual(85);
    }
  });

  it('flags shallow squats with a lower score and depth cue', () => {
    let state = createSquatTrackerState();
    let t = 0;
    ({ state, endMs: t } = runRepSequence(
      state,
      t,
      Array.from({ length: 4 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));

    const shallowRep = [
      { knee: 158, lean: 18 },
      { knee: 140, lean: 24 },
      { knee: 124, lean: 28 },
      { knee: 120, lean: 28 },
      { knee: 120, lean: 28 },
      { knee: 122, lean: 27 },
      { knee: 138, lean: 22 },
      { knee: 158, lean: 14 },
      { knee: 170, lean: 10 },
      { knee: 172, lean: 10 },
    ];

    ({ state, endMs: t } = runRepSequence(state, t, shallowRep, portraitDims));
    ({ state, endMs: t } = runRepSequence(state, t, shallowRep, portraitDims));

    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('assessed');
    if (summary.status === 'assessed') {
      expect(summary.repsCounted).toBe(2);
      expect(summary.score).toBeLessThan(75);
      expect(summary.correction.toLowerCase()).toMatch(/depth|parallel|lower/);
    }
  });

  it('returns unable_to_assess when landmarks are NULL through the bottom turnaround (no stale-angle fabrication)', () => {
    let state = createSquatTrackerState();
    let t = 0;
    ({ state, endMs: t } = runRepSequence(
      state,
      t,
      Array.from({ length: 5 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));

    // >60% of frames are clean standing/descending/ascending, but landmarks === null across the bottom!
    const nullBottomRep = [
      { knee: 158, lean: 16 },
      { knee: 142, lean: 22 },
      { knee: 128, lean: 26 },
      { knee: 0, lean: 0, isNull: true },
      { knee: 0, lean: 0, isNull: true },
      { knee: 0, lean: 0, isNull: true },
      { knee: 0, lean: 0, isNull: true },
      { knee: 132, lean: 24 },
      { knee: 156, lean: 15 },
      { knee: 171, lean: 10 },
      { knee: 172, lean: 10 },
    ];

    ({ state, endMs: t } = runRepSequence(state, t, nullBottomRep, portraitDims));
    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('unable_to_assess');
  });

  it('returns unable_to_assess when a large worker timestamp gap occurs during turnaround', () => {
    let state = createSquatTrackerState();
    let t = 0;
    ({ state, endMs: t } = runRepSequence(
      state,
      t,
      Array.from({ length: 4 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));

    const gapRep = [
      { knee: 158, lean: 15 },
      { knee: 142, lean: 22 },
      { knee: 118, lean: 28 },
      // Missing worker results for 650ms across bottom turnaround
      { knee: 120, lean: 28, dtMs: 650 },
      { knee: 148, lean: 18 },
      { knee: 170, lean: 10 },
      { knee: 172, lean: 10 },
    ];

    ({ state, endMs: t } = runRepSequence(state, t, gapRep, portraitDims));
    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('unable_to_assess');
  });

  it('disables side-view scoring when user is clearly front-facing', () => {
    let state = createSquatTrackerState();
    let t = 0;
    for (let i = 0; i < 12; i++) {
      t += 80;
      const lms = makeFrontFacingLandmarks(portraitDims, 0.96);
      const step = evaluateSquatFrame(state, lms, portraitDims, t);
      state = step.nextState;
      expect(step.liveHud.trackingOk).toBe(false);
      expect(step.liveHud.statusMessage.toLowerCase()).toMatch(/side/);
    }
    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('unable_to_assess');
    if (summary.status === 'unable_to_assess') {
      expect(summary.positioningTip.toLowerCase()).toMatch(/side/);
    }
  });

  it('excludes a single bottom-dropout rep while still scoring clean reps in the same set', () => {
    let state = createSquatTrackerState();
    let t = 0;
    ({ state, endMs: t } = runRepSequence(
      state,
      t,
      Array.from({ length: 4 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));

    const cleanRep = [
      { knee: 158, lean: 16 },
      { knee: 138, lean: 24 },
      { knee: 105, lean: 30 },
      { knee: 88, lean: 32 },
      { knee: 86, lean: 32 },
      { knee: 92, lean: 30 },
      { knee: 122, lean: 24 },
      { knee: 155, lean: 15 },
      { knee: 171, lean: 10 },
      { knee: 172, lean: 10 },
    ];
    const lowVisBottomRep = [
      { knee: 158, lean: 16 },
      { knee: 138, lean: 24 },
      { knee: 100, lean: 30, vis: 0.2 },
      { knee: 88, lean: 32, vis: 0.2 },
      { knee: 90, lean: 32, vis: 0.2 },
      { knee: 130, lean: 22 },
      { knee: 158, lean: 14 },
      { knee: 171, lean: 10 },
      { knee: 172, lean: 10 },
    ];

    ({ state, endMs: t } = runRepSequence(state, t, cleanRep, portraitDims));
    ({ state, endMs: t } = runRepSequence(state, t, lowVisBottomRep, portraitDims));
    ({ state, endMs: t } = runRepSequence(state, t, cleanRep, portraitDims));

    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('assessed');
    if (summary.status === 'assessed') {
      expect(summary.assessedReps).toBe(2);
      expect(summary.unreliableReps).toBe(1);
    }
  });

  it('ignores rapid knee jitter shorter than 600ms and uses honest 2D torso-lean wording', () => {
    let state = createSquatTrackerState();
    let t = 0;
    ({ state, endMs: t } = runRepSequence(
      state,
      t,
      Array.from({ length: 4 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));

    // Brief 500ms dip (< 600ms spec threshold) -> should NOT count a rep
    const jitter = [
      { knee: 148, lean: 18, dtMs: 100 },
      { knee: 120, lean: 24, dtMs: 100 },
      { knee: 108, lean: 26, dtMs: 100 },
      { knee: 138, lean: 20, dtMs: 100 },
      { knee: 165, lean: 12, dtMs: 100 },
    ];
    ({ state, endMs: t } = runRepSequence(state, t, jitter, portraitDims));
    expect(summarizeSquatSet(state).repsCounted).toBe(0);

    // Standing sideways first, then turning front-facing with 0 reps -> must still emit side-view tip
    let mixedAngleState = createSquatTrackerState();
    let mt = 0;
    ({ state: mixedAngleState, endMs: mt } = runRepSequence(
      mixedAngleState,
      mt,
      Array.from({ length: 12 }, () => ({ knee: 172, lean: 10 })),
      portraitDims,
    ));
    for (let i = 0; i < 6; i++) {
      mt += 80;
      mixedAngleState = evaluateSquatFrame(
        mixedAngleState,
        makeFrontFacingLandmarks(portraitDims, 0.96),
        portraitDims,
        mt,
      ).nextState;
    }
    const mixedAngleSummary = summarizeSquatSet(mixedAngleState);
    expect(mixedAngleSummary.status).toBe('unable_to_assess');
    if (mixedAngleSummary.status === 'unable_to_assess') {
      expect(mixedAngleSummary.reason.toLowerCase()).toMatch(/front-facing/);
    }

    // Rep with excessive torso lean -> honest 2D wording
    const forwardLeanRep = [
      { knee: 158, lean: 30 },
      { knee: 135, lean: 45 },
      { knee: 92, lean: 58 },
      { knee: 88, lean: 60 },
      { knee: 92, lean: 58 },
      { knee: 128, lean: 42 },
      { knee: 158, lean: 20 },
      { knee: 172, lean: 10 },
      { knee: 172, lean: 10 },
    ];
    ({ state, endMs: t } = runRepSequence(state, t, forwardLeanRep, portraitDims));
    const summary = summarizeSquatSet(state);
    expect(summary.status).toBe('assessed');
    if (summary.status === 'assessed') {
      expect(summary.correction.toLowerCase()).toContain('2d torso-lean');
    }
  });
});
