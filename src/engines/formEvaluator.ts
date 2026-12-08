import type { FormAssessmentResult } from '../types/domain';

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface FrameDimensions {
  width: number;
  height: number;
}

export type RepPhase = 'ready' | 'descending' | 'bottom' | 'ascending';

export interface SquatRepRecord {
  repIndex: number;
  minKneeAngleDeg: number;
  maxTorsoLeanDeg: number;
  topLockoutAngleDeg: number;
  durationMs: number;
  bottomPhaseReliable: boolean;
  trackingCoverage: number;
}

interface SmoothedBodyPoints {
  shoulder: { x: number; y: number };
  hip: { x: number; y: number };
  knee: { x: number; y: number };
  ankle: { x: number; y: number };
}

interface ActiveRepBuffer {
  startMs: number;
  enteredBottom: boolean;
  minKneeAngleDeg: number;
  maxTorsoLeanDeg: number;
  validFrames: number;
  unreliableFrames: number;
  bottomValidFrames: number;
  hadMissingDuringBottom: boolean;
  hadTimestampGap: boolean;
}

export interface SquatTrackerState {
  phase: RepPhase;
  smoothed: SmoothedBodyPoints | null;
  lastTimestampMs: number | null;
  activeRep: ActiveRepBuffer | null;
  completedReps: SquatRepRecord[];
  totalFrames: number;
  validFrames: number;
  frontFacingFrames: number;
  missingOrOccludedFrames: number;
}

export interface LiveSquatHud {
  phase: RepPhase;
  kneeAngleDeg: number | null;
  torsoLeanDeg: number | null;
  trackingOk: boolean;
  statusMessage: string;
  repCount: number;
}

const MIN_VISIBILITY = 0.6;
const EMA_ALPHA = 0.55;
const MAX_FRAME_GAP_MS = 350;
const MIN_REP_DURATION_MS = 600;
const FRONT_FACING_SPAN_RATIO = 0.6;

const DESCENT_ENTRY_DEG = 152;
const BOTTOM_ZONE_DEG = 132;
const STANDING_LOCKOUT_DEG = 158;

// MediaPipe Pose landmark indices
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;
const LEFT_KNEE = 25;
const RIGHT_KNEE = 26;
const LEFT_ANKLE = 27;
const RIGHT_ANKLE = 28;

export function createSquatTrackerState(): SquatTrackerState {
  return {
    phase: 'ready',
    smoothed: null,
    lastTimestampMs: null,
    activeRep: null,
    completedReps: [],
    totalFrames: 0,
    validFrames: 0,
    frontFacingFrames: 0,
    missingOrOccludedFrames: 0,
  };
}

function toPixelPoint(lm: NormalizedLandmark, dims: FrameDimensions): { x: number; y: number } {
  return {
    x: lm.x * dims.width,
    y: lm.y * dims.height,
  };
}

export function computeJointAngleDeg(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark,
  dims: FrameDimensions,
): number {
  const pa = toPixelPoint(a, dims);
  const pb = toPixelPoint(b, dims);
  const pc = toPixelPoint(c, dims);
  return computePixelAngleDeg(pa, pb, pc);
}

function computePixelAngleDeg(
  pa: { x: number; y: number },
  pb: { x: number; y: number },
  pc: { x: number; y: number },
): number {
  const bax = pa.x - pb.x;
  const bay = pa.y - pb.y;
  const bcx = pc.x - pb.x;
  const bcy = pc.y - pb.y;
  const magBA = Math.hypot(bax, bay);
  const magBC = Math.hypot(bcx, bcy);
  if (magBA < 1e-5 || magBC < 1e-5) return 180;
  const cos = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy) / (magBA * magBC)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function computeTorsoLeanDeg(
  shoulder: { x: number; y: number },
  hip: { x: number; y: number },
): number {
  const dx = shoulder.x - hip.x;
  const dy = shoulder.y - hip.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-5) return 0;
  // Vertical upward vector is (0, -1) in image coordinates
  const cos = Math.max(-1, Math.min(1, -dy / len));
  return (Math.acos(cos) * 180) / Math.PI;
}

function vis(lm: NormalizedLandmark | undefined): number {
  return lm?.visibility ?? 0;
}

function pickBestSide(
  landmarks: NormalizedLandmark[],
): { shoulder: NormalizedLandmark; hip: NormalizedLandmark; knee: NormalizedLandmark; ankle: NormalizedLandmark; minVis: number } | null {
  if (landmarks.length <= RIGHT_ANKLE) return null;

  const left = [
    landmarks[LEFT_SHOULDER],
    landmarks[LEFT_HIP],
    landmarks[LEFT_KNEE],
    landmarks[LEFT_ANKLE],
  ];
  const right = [
    landmarks[RIGHT_SHOULDER],
    landmarks[RIGHT_HIP],
    landmarks[RIGHT_KNEE],
    landmarks[RIGHT_ANKLE],
  ];

  const leftMin = Math.min(...left.map(vis));
  const rightMin = Math.min(...right.map(vis));
  const leftAvg = left.reduce((s, p) => s + vis(p), 0) / 4;
  const rightAvg = right.reduce((s, p) => s + vis(p), 0) / 4;

  if (leftMin >= rightMin && (leftMin > rightMin || leftAvg >= rightAvg)) {
    return { shoulder: left[0], hip: left[1], knee: left[2], ankle: left[3], minVis: leftMin };
  }
  return { shoulder: right[0], hip: right[1], knee: right[2], ankle: right[3], minVis: rightMin };
}

function isFrontFacing(landmarks: NormalizedLandmark[], dims: FrameDimensions, torsoLenPx: number): boolean {
  const ls = landmarks[LEFT_SHOULDER];
  const rs = landmarks[RIGHT_SHOULDER];
  if (!ls || !rs || vis(ls) < MIN_VISIBILITY || vis(rs) < MIN_VISIBILITY || torsoLenPx < 1e-3) {
    return false;
  }
  const shoulderSpanPx = Math.abs(ls.x - rs.x) * dims.width;
  return shoulderSpanPx / torsoLenPx > FRONT_FACING_SPAN_RATIO;
}

function emaPoint(
  prev: { x: number; y: number } | undefined,
  next: { x: number; y: number },
): { x: number; y: number } {
  if (!prev) return next;
  return {
    x: prev.x + EMA_ALPHA * (next.x - prev.x),
    y: prev.y + EMA_ALPHA * (next.y - prev.y),
  };
}

export function evaluateSquatFrame(
  state: SquatTrackerState,
  landmarks: NormalizedLandmark[] | null,
  dims: FrameDimensions,
  timestampMs: number,
): { nextState: SquatTrackerState; liveHud: LiveSquatHud; completedRep?: SquatRepRecord } {
  const dtMs = state.lastTimestampMs !== null ? timestampMs - state.lastTimestampMs : 0;
  const hadGap = state.lastTimestampMs !== null && dtMs > MAX_FRAME_GAP_MS;

  const baseNext: SquatTrackerState = {
    ...state,
    lastTimestampMs: timestampMs,
    totalFrames: state.totalFrames + 1,
    activeRep: state.activeRep
      ? {
          ...state.activeRep,
          hadTimestampGap: state.activeRep.hadTimestampGap || hadGap,
        }
      : null,
  };

  // Helper to handle missing / occluded / misaligned frames WITHOUT fabricating stale angles
  const handleUnreliableFrame = (
    reason: string,
    isFront: boolean,
  ): { nextState: SquatTrackerState; liveHud: LiveSquatHud } => {
    const nextActiveRep = baseNext.activeRep
      ? {
          ...baseNext.activeRep,
          unreliableFrames: baseNext.activeRep.unreliableFrames + 1,
          hadMissingDuringBottom:
            baseNext.activeRep.hadMissingDuringBottom ||
            baseNext.phase === 'descending' ||
            baseNext.phase === 'bottom',
        }
      : null;

    const nextState: SquatTrackerState = {
      ...baseNext,
      // Reset smoothed coordinates on tracking loss so stale values never fabricate a pose
      smoothed: null,
      activeRep: nextActiveRep,
      frontFacingFrames: baseNext.frontFacingFrames + (isFront ? 1 : 0),
      missingOrOccludedFrames: baseNext.missingOrOccludedFrames + (isFront ? 0 : 1),
    };

    return {
      nextState,
      liveHud: {
        phase: nextState.phase,
        kneeAngleDeg: null,
        torsoLeanDeg: null,
        trackingOk: false,
        statusMessage: reason,
        repCount: nextState.completedReps.length,
      },
    };
  };

  if (!landmarks || dims.width <= 0 || dims.height <= 0) {
    return handleUnreliableFrame('Body not detected — step fully into frame', false);
  }

  const side = pickBestSide(landmarks);
  if (!side || side.minVis < MIN_VISIBILITY) {
    return handleUnreliableFrame('Move back so shoulder, hip, knee & ankle stay visible', false);
  }

  const rawPoints: SmoothedBodyPoints = {
    shoulder: toPixelPoint(side.shoulder, dims),
    hip: toPixelPoint(side.hip, dims),
    knee: toPixelPoint(side.knee, dims),
    ankle: toPixelPoint(side.ankle, dims),
  };

  const torsoLenPx = Math.hypot(
    rawPoints.shoulder.x - rawPoints.hip.x,
    rawPoints.shoulder.y - rawPoints.hip.y,
  );
  if (isFrontFacing(landmarks, dims, torsoLenPx)) {
    return handleUnreliableFrame('Turn 90° sideways (Side View required for Squat scoring)', true);
  }

  // Smooth only when previous frame was continuous (no gap) and valid
  const prevSmoothed = hadGap ? null : state.smoothed;
  const smoothed: SmoothedBodyPoints = {
    shoulder: emaPoint(prevSmoothed?.shoulder, rawPoints.shoulder),
    hip: emaPoint(prevSmoothed?.hip, rawPoints.hip),
    knee: emaPoint(prevSmoothed?.knee, rawPoints.knee),
    ankle: emaPoint(prevSmoothed?.ankle, rawPoints.ankle),
  };

  const kneeAngleDeg = computePixelAngleDeg(smoothed.hip, smoothed.knee, smoothed.ankle);
  const torsoLeanDeg = computeTorsoLeanDeg(smoothed.shoulder, smoothed.hip);

  let phase: RepPhase = baseNext.phase;
  let activeRep = baseNext.activeRep ? { ...baseNext.activeRep } : null;
  let completedReps = baseNext.completedReps;
  let completedRep: SquatRepRecord | undefined;

  if (phase === 'ready') {
    if (kneeAngleDeg < DESCENT_ENTRY_DEG) {
      phase = 'descending';
      activeRep = {
        startMs: timestampMs,
        enteredBottom: kneeAngleDeg < BOTTOM_ZONE_DEG,
        minKneeAngleDeg: kneeAngleDeg,
        maxTorsoLeanDeg: torsoLeanDeg,
        validFrames: 1,
        unreliableFrames: 0,
        bottomValidFrames: kneeAngleDeg < BOTTOM_ZONE_DEG ? 1 : 0,
        hadMissingDuringBottom: false,
        hadTimestampGap: false,
      };
      if (activeRep.enteredBottom) phase = 'bottom';
    }
  } else if (activeRep) {
    activeRep.validFrames += 1;
    if (kneeAngleDeg < activeRep.minKneeAngleDeg) {
      activeRep.minKneeAngleDeg = kneeAngleDeg;
    }
    if (torsoLeanDeg > activeRep.maxTorsoLeanDeg) {
      activeRep.maxTorsoLeanDeg = torsoLeanDeg;
    }

    if (kneeAngleDeg < BOTTOM_ZONE_DEG) {
      activeRep.enteredBottom = true;
      activeRep.bottomValidFrames += 1;
      phase = 'bottom';
    } else if (phase === 'bottom' && kneeAngleDeg >= BOTTOM_ZONE_DEG) {
      phase = 'ascending';
    }

    // Complete rep when returning to standing lockout
    if (kneeAngleDeg >= STANDING_LOCKOUT_DEG) {
      const durationMs = timestampMs - activeRep.startMs;
      const reachedTurnaround = activeRep.enteredBottom || activeRep.hadMissingDuringBottom;
      if (reachedTurnaround && durationMs >= MIN_REP_DURATION_MS) {
        const totalRepFrames = activeRep.validFrames + activeRep.unreliableFrames;
        const trackingCoverage = totalRepFrames > 0 ? activeRep.validFrames / totalRepFrames : 0;
        const bottomPhaseReliable =
          activeRep.enteredBottom &&
          !activeRep.hadMissingDuringBottom &&
          !activeRep.hadTimestampGap &&
          activeRep.bottomValidFrames >= 2 &&
          trackingCoverage >= 0.75;

        completedRep = {
          repIndex: completedReps.length + 1,
          minKneeAngleDeg: Math.round(activeRep.minKneeAngleDeg * 10) / 10,
          maxTorsoLeanDeg: Math.round(activeRep.maxTorsoLeanDeg * 10) / 10,
          topLockoutAngleDeg: Math.round(kneeAngleDeg * 10) / 10,
          durationMs,
          bottomPhaseReliable,
          trackingCoverage: Math.round(trackingCoverage * 100) / 100,
        };
        completedReps = [...completedReps, completedRep];
      }
      phase = 'ready';
      activeRep = null;
    }
  }

  const nextState: SquatTrackerState = {
    ...baseNext,
    phase,
    smoothed,
    activeRep,
    completedReps,
    validFrames: baseNext.validFrames + 1,
  };

  const statusMessage =
    phase === 'bottom'
      ? `Depth ${Math.round(kneeAngleDeg)}° — drive up`
      : phase === 'descending'
        ? `Descending (${Math.round(kneeAngleDeg)}°)`
        : phase === 'ascending'
          ? `Lock out at top (${Math.round(kneeAngleDeg)}°)`
          : 'Side profile locked — ready';

  return {
    nextState,
    liveHud: {
      phase,
      kneeAngleDeg: Math.round(kneeAngleDeg),
      torsoLeanDeg: Math.round(torsoLeanDeg),
      trackingOk: true,
      statusMessage,
      repCount: completedReps.length,
    },
    completedRep,
  };
}

function scoreSingleSquatRep(rep: SquatRepRecord): {
  total: number;
  depthScore: number;
  leanScore: number;
  lockoutScore: number;
} {
  // Depth (50 pts): <= 95 deg full credit, linear drop to 0 by 130 deg
  const depthScore =
    rep.minKneeAngleDeg <= 95
      ? 50
      : rep.minKneeAngleDeg >= 130
        ? 0
        : Math.round(50 * ((130 - rep.minKneeAngleDeg) / 35));

  // 2D Torso-lean stability estimate (30 pts): <= 38 deg full credit, linear drop to 0 by 62 deg
  const leanScore =
    rep.maxTorsoLeanDeg <= 38
      ? 30
      : rep.maxTorsoLeanDeg >= 62
        ? 0
        : Math.round(30 * ((62 - rep.maxTorsoLeanDeg) / 24));

  // Top lockout (20 pts): >= 162 deg full credit, linear drop to 0 at 142 deg
  const lockoutScore =
    rep.topLockoutAngleDeg >= 162
      ? 20
      : rep.topLockoutAngleDeg <= 142
        ? 0
        : Math.round(20 * ((rep.topLockoutAngleDeg - 142) / 20));

  return {
    total: Math.max(0, Math.min(100, depthScore + leanScore + lockoutScore)),
    depthScore,
    leanScore,
    lockoutScore,
  };
}

export function summarizeSquatSet(state: SquatTrackerState): FormAssessmentResult {
  const totalReps = state.completedReps.length;
  const reliableReps = state.completedReps.filter((r) => r.bottomPhaseReliable);
  const unreliableReps = totalReps - reliableReps.length;

  if (
    reliableReps.length === 0 &&
    ((totalReps === 0 && state.frontFacingFrames >= 5) || state.frontFacingFrames > state.validFrames)
  ) {
    return {
      status: 'unable_to_assess',
      repsCounted: totalReps,
      reason: 'Camera detected a front-facing view instead of a side profile.',
      positioningTip: 'Turn 90° sideways to the camera so hip depth and knee angle can be measured accurately.',
    };
  }

  if (reliableReps.length === 0) {
    const reason =
      unreliableReps > 0
        ? 'Tracking dropped out or had frame gaps during the bottom of your squat.'
        : 'No full, reliably tracked squat reps were detected.';
    return {
      status: 'unable_to_assess',
      repsCounted: totalReps,
      reason,
      positioningTip:
        'Place your phone 2–3m to your side in good lighting so shoulder, hip, knee, and ankle remain visible through the bottom of every rep.',
    };
  }

  const scored = reliableReps.map(scoreSingleSquatRep);
  const avgScore = Math.round(scored.reduce((s, r) => s + r.total, 0) / scored.length);
  const avgDepth = Math.round(
    (reliableReps.reduce((s, r) => s + r.minKneeAngleDeg, 0) / reliableReps.length) * 10,
  ) / 10;
  const avgLean = Math.round(
    (reliableReps.reduce((s, r) => s + r.maxTorsoLeanDeg, 0) / reliableReps.length) * 10,
  ) / 10;
  const avgDepthPts = scored.reduce((s, r) => s + r.depthScore, 0) / scored.length;
  const avgLeanPts = scored.reduce((s, r) => s + r.leanScore, 0) / scored.length;
  const avgLockoutPts = scored.reduce((s, r) => s + r.lockoutScore, 0) / scored.length;

  const praise =
    avgDepth <= 95
      ? `Consistent below-parallel depth (avg knee ${avgDepth}°) across ${reliableReps.length} assessed rep${reliableReps.length > 1 ? 's' : ''}.`
      : avgLean <= 38
        ? `Steady 2D torso-lean control (avg ${avgLean}°) across ${reliableReps.length} assessed rep${reliableReps.length > 1 ? 's' : ''}.`
        : `Completed ${reliableReps.length} reliably tracked rep${reliableReps.length > 1 ? 's' : ''} with solid lockout.`;

  let correction: string;
  if (avgDepthPts <= avgLeanPts && avgDepthPts < 42) {
    correction = `Aim slightly lower for parallel depth (avg bottom knee angle was ${avgDepth}°; target ≤ 95°).`;
  } else if (avgLeanPts < 24) {
    correction = `2D torso-lean estimate peaked at ${avgLean}° — keep chest proud and brace tighter out of the bottom.`;
  } else if (avgLockoutPts < 16) {
    correction = 'Finish each rep tall with full hip and knee lockout at the top.';
  } else if (unreliableReps > 0) {
    correction = `Strong mechanics on ${reliableReps.length} reps (${unreliableReps} rep skipped due to brief bottom-phase occlusion).`;
  } else {
    correction = 'Strong rep consistency — maintain this 2s controlled descent as you add weight.';
  }

  return {
    status: 'assessed',
    score: avgScore,
    repsCounted: totalReps,
    assessedReps: reliableReps.length,
    unreliableReps,
    praise,
    correction,
    metricsSummary: {
      avgDepthAngleDeg: avgDepth,
      avgTorsoLeanDeg: avgLean,
    },
  };
}

// --- Unified Multi-Movement Form Evaluator (Milestone 2: Squat, Push-up, Hinge/RDL, Overhead Press) ---

export type TrackedMovementKind = 'squat' | 'pushup' | 'hinge' | 'press';

const LEFT_ELBOW = 13;
const RIGHT_ELBOW = 14;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

interface GenericRepRecord {
  repIndex: number;
  peakAngleDeg: number; // min elbow (pushup), min hip (hinge), max elbow (press)
  secondaryDeg: number; // plank line deviation (pushup), min knee (hinge), symmetry diff (press)
  lockoutDeg: number;
  durationMs: number;
  bottomPhaseReliable: boolean;
}

interface GenericActiveRep {
  startMs: number;
  enteredTargetZone: boolean;
  peakAngleDeg: number;
  secondaryWorstDeg: number;
  validFrames: number;
  unreliableFrames: number;
  targetZoneValidFrames: number;
  hadMissingInZone: boolean;
  hadGap: boolean;
}

export interface GenericMovementTrackerState {
  kind: 'pushup' | 'hinge' | 'press';
  phase: RepPhase;
  lastTimestampMs: number | null;
  activeRep: GenericActiveRep | null;
  completedReps: GenericRepRecord[];
}

export type MovementTrackerState =
  | { kind: 'squat'; squat: SquatTrackerState }
  | { kind: 'pushup' | 'hinge' | 'press'; generic: GenericMovementTrackerState };

export function createMovementTrackerState(kind: TrackedMovementKind): MovementTrackerState {
  if (kind === 'squat') {
    return { kind: 'squat', squat: createSquatTrackerState() };
  }
  return {
    kind,
    generic: {
      kind,
      phase: 'ready',
      lastTimestampMs: null,
      activeRep: null,
      completedReps: [],
    },
  };
}

function pickBestSideIndices(
  landmarks: NormalizedLandmark[],
  leftIds: number[],
  rightIds: number[],
): { ids: number[]; minVis: number } | null {
  const maxIdx = Math.max(...leftIds, ...rightIds);
  if (landmarks.length <= maxIdx) return null;
  const lMin = Math.min(...leftIds.map((i) => vis(landmarks[i])));
  const rMin = Math.min(...rightIds.map((i) => vis(landmarks[i])));
  if (lMin >= rMin) return { ids: leftIds, minVis: lMin };
  return { ids: rightIds, minVis: rMin };
}

export function evaluateMovementFrame(
  state: MovementTrackerState,
  landmarks: NormalizedLandmark[] | null,
  dims: FrameDimensions,
  timestampMs: number,
): { nextState: MovementTrackerState; liveHud: LiveSquatHud; completedRep?: { repIndex: number; minKneeAngleDeg: number; maxTorsoLeanDeg: number; bottomPhaseReliable: boolean } } {
  if (state.kind === 'squat') {
    const res = evaluateSquatFrame(state.squat, landmarks, dims, timestampMs);
    return {
      nextState: { kind: 'squat', squat: res.nextState },
      liveHud: res.liveHud,
      completedRep: res.completedRep,
    };
  }

  const g = state.generic;
  const dtMs = g.lastTimestampMs !== null ? timestampMs - g.lastTimestampMs : 0;
  const hadGap = g.lastTimestampMs !== null && dtMs > MAX_FRAME_GAP_MS;

  const failFrame = (msg: string) => {
    const nextActive = g.activeRep
      ? {
          ...g.activeRep,
          unreliableFrames: g.activeRep.unreliableFrames + 1,
          hadMissingInZone: g.activeRep.hadMissingInZone || g.phase === 'descending' || g.phase === 'bottom',
          hadGap: g.activeRep.hadGap || hadGap,
        }
      : null;
    const nextG: GenericMovementTrackerState = {
      ...g,
      lastTimestampMs: timestampMs,
      activeRep: nextActive,
    };
    return {
      nextState: { kind: g.kind, generic: nextG } as MovementTrackerState,
      liveHud: {
        phase: nextG.phase,
        kneeAngleDeg: null,
        torsoLeanDeg: null,
        trackingOk: false,
        statusMessage: msg,
        repCount: nextG.completedReps.length,
      },
    };
  };

  if (!landmarks || dims.width <= 0 || dims.height <= 0) {
    return failFrame('Step fully into frame');
  }

  let primaryDeg = 180;
  let secondaryDeg = 0;

  if (g.kind === 'pushup') {
    const side = pickBestSideIndices(
      landmarks,
      [LEFT_SHOULDER, LEFT_ELBOW, LEFT_WRIST, LEFT_HIP, LEFT_ANKLE],
      [RIGHT_SHOULDER, RIGHT_ELBOW, RIGHT_WRIST, RIGHT_HIP, RIGHT_ANKLE],
    );
    if (!side || side.minVis < MIN_VISIBILITY) {
      return failFrame('Keep side profile (shoulder, elbow, wrist, hip & ankle) visible');
    }
    const [s, e, w, h, a] = side.ids.map((idx) => landmarks[idx]);
    primaryDeg = computeJointAngleDeg(s, e, w, dims);
    const bodyLineDeg = computeJointAngleDeg(s, h, a, dims);
    secondaryDeg = Math.abs(180 - bodyLineDeg); // plank sag/pike deviation
  } else if (g.kind === 'hinge') {
    const side = pickBestSideIndices(
      landmarks,
      [LEFT_SHOULDER, LEFT_HIP, LEFT_KNEE, LEFT_ANKLE],
      [RIGHT_SHOULDER, RIGHT_HIP, RIGHT_KNEE, RIGHT_ANKLE],
    );
    if (!side || side.minVis < MIN_VISIBILITY) {
      return failFrame('Stand sideways so shoulder, hip, knee & ankle stay visible');
    }
    const [s, h, k, a] = side.ids.map((idx) => landmarks[idx]);
    primaryDeg = computeJointAngleDeg(s, h, k, dims); // hip hinge angle
    secondaryDeg = computeJointAngleDeg(h, k, a, dims); // knee stability angle (ideal 145..175)
  } else {
    // Overhead Press (Front / 45° View — bilateral elbows & symmetry)
    const ids = [LEFT_SHOULDER, LEFT_ELBOW, LEFT_WRIST, RIGHT_SHOULDER, RIGHT_ELBOW, RIGHT_WRIST];
    const minV = landmarks.length > RIGHT_WRIST ? Math.min(...ids.map((i) => vis(landmarks[i]))) : 0;
    if (minV < MIN_VISIBILITY) {
      return failFrame('Face front/45° so both shoulders, elbows & wrists stay visible');
    }
    const leftElbow = computeJointAngleDeg(landmarks[LEFT_SHOULDER], landmarks[LEFT_ELBOW], landmarks[LEFT_WRIST], dims);
    const rightElbow = computeJointAngleDeg(landmarks[RIGHT_SHOULDER], landmarks[RIGHT_ELBOW], landmarks[RIGHT_WRIST], dims);
    primaryDeg = (leftElbow + rightElbow) / 2;
    secondaryDeg = Math.abs(leftElbow - rightElbow); // symmetry delta
  }

  let phase: RepPhase = g.phase;
  let active = g.activeRep ? { ...g.activeRep, hadGap: g.activeRep.hadGap || hadGap } : null;
  let completedReps = g.completedReps;
  let completedOut: { repIndex: number; minKneeAngleDeg: number; maxTorsoLeanDeg: number; bottomPhaseReliable: boolean } | undefined;

  const isPress = g.kind === 'press';
  const entryTriggered = isPress ? primaryDeg > 110 : primaryDeg < 150;
  const inPeakZone = isPress ? primaryDeg >= 152 : g.kind === 'pushup' ? primaryDeg <= 125 : primaryDeg <= 130;
  const finishTriggered = isPress ? primaryDeg <= 98 : primaryDeg >= 158;

  if (phase === 'ready') {
    if (entryTriggered) {
      phase = inPeakZone ? 'bottom' : 'descending';
      active = {
        startMs: timestampMs,
        enteredTargetZone: inPeakZone,
        peakAngleDeg: primaryDeg,
        secondaryWorstDeg: g.kind === 'hinge' ? secondaryDeg : secondaryDeg,
        validFrames: 1,
        unreliableFrames: 0,
        targetZoneValidFrames: inPeakZone ? 1 : 0,
        hadMissingInZone: false,
        hadGap: false,
      };
    }
  } else if (active) {
    active.validFrames += 1;
    if (isPress) {
      if (primaryDeg > active.peakAngleDeg) active.peakAngleDeg = primaryDeg;
      if (secondaryDeg > active.secondaryWorstDeg) active.secondaryWorstDeg = secondaryDeg;
    } else {
      if (primaryDeg < active.peakAngleDeg) active.peakAngleDeg = primaryDeg;
      if (g.kind === 'hinge') {
        if (secondaryDeg < active.secondaryWorstDeg) active.secondaryWorstDeg = secondaryDeg;
      } else if (secondaryDeg > active.secondaryWorstDeg) {
        active.secondaryWorstDeg = secondaryDeg;
      }
    }

    if (inPeakZone) {
      active.enteredTargetZone = true;
      active.targetZoneValidFrames += 1;
      phase = 'bottom';
    } else if (phase === 'bottom') {
      phase = 'ascending';
    }

    if (finishTriggered) {
      const durationMs = timestampMs - active.startMs;
      if ((active.enteredTargetZone || active.hadMissingInZone) && durationMs >= MIN_REP_DURATION_MS) {
        const total = active.validFrames + active.unreliableFrames;
        const cov = total > 0 ? active.validFrames / total : 0;
        const reliable =
          active.enteredTargetZone &&
          !active.hadMissingInZone &&
          !active.hadGap &&
          active.targetZoneValidFrames >= 2 &&
          cov >= 0.75;

        const repRec: GenericRepRecord = {
          repIndex: completedReps.length + 1,
          peakAngleDeg: Math.round(active.peakAngleDeg * 10) / 10,
          secondaryDeg: Math.round(active.secondaryWorstDeg * 10) / 10,
          lockoutDeg: Math.round(primaryDeg * 10) / 10,
          durationMs,
          bottomPhaseReliable: reliable,
        };
        completedReps = [...completedReps, repRec];
        completedOut = {
          repIndex: repRec.repIndex,
          minKneeAngleDeg: repRec.peakAngleDeg,
          maxTorsoLeanDeg: repRec.secondaryDeg,
          bottomPhaseReliable: reliable,
        };
      }
      phase = 'ready';
      active = null;
    }
  }

  const nextG: GenericMovementTrackerState = {
    ...g,
    phase,
    lastTimestampMs: timestampMs,
    activeRep: active,
    completedReps,
  };

  return {
    nextState: { kind: g.kind, generic: nextG },
    liveHud: {
      phase,
      kneeAngleDeg: Math.round(primaryDeg),
      torsoLeanDeg: Math.round(secondaryDeg),
      trackingOk: true,
      statusMessage:
        g.kind === 'pushup'
          ? `Elbow ${Math.round(primaryDeg)}° · Plank dev ${Math.round(secondaryDeg)}°`
          : g.kind === 'hinge'
            ? `Hip hinge ${Math.round(primaryDeg)}° · Knee ${Math.round(secondaryDeg)}°`
            : `Press ${Math.round(primaryDeg)}° · Sym Δ${Math.round(secondaryDeg)}°`,
      repCount: completedReps.length,
    },
    completedRep: completedOut,
  };
}

export function summarizeMovementSet(state: MovementTrackerState): FormAssessmentResult {
  if (state.kind === 'squat') {
    return summarizeSquatSet(state.squat);
  }
  const g = state.generic;
  const totalReps = g.completedReps.length;
  const reliable = g.completedReps.filter((r) => r.bottomPhaseReliable);
  const unreliable = totalReps - reliable.length;

  if (reliable.length === 0) {
    return {
      status: 'unable_to_assess',
      repsCounted: totalReps,
      reason:
        unreliable > 0
          ? 'Tracking dropped out during the key phase of the movement.'
          : 'No full, reliably tracked reps were detected.',
      positioningTip:
        g.kind === 'press'
          ? 'Face front/45° with both arms visible from shoulder rack to full overhead lockout.'
          : 'Stand 2–3m sideways in good lighting so all tracked joints stay visible throughout each rep.',
    };
  }

  const avgPrimary =
    Math.round((reliable.reduce((s, r) => s + r.peakAngleDeg, 0) / reliable.length) * 10) / 10;
  const avgSecondary =
    Math.round((reliable.reduce((s, r) => s + r.secondaryDeg, 0) / reliable.length) * 10) / 10;

  let score = 85;
  let praise = `Completed ${reliable.length} reliably tracked rep${reliable.length === 1 ? '' : 's'}.`;
  let correction = 'Maintain smooth controlled tempo as load progresses.';

  if (g.kind === 'pushup') {
    const depthPts = avgPrimary <= 95 ? 55 : Math.max(0, Math.round(55 * ((130 - avgPrimary) / 35)));
    const plankPts = avgSecondary <= 12 ? 45 : Math.max(0, Math.round(45 * ((32 - avgSecondary) / 20)));
    score = Math.min(100, depthPts + plankPts);
    praise = avgPrimary <= 95 ? `Crisp push-up depth (avg elbow ${avgPrimary}°).` : praise;
    correction =
      plankPts < 35
        ? `2D plank-line estimate deviated ${avgSecondary}° — brace glutes & abs to prevent hip sag.`
        : depthPts < 45
          ? `Lower chest slightly deeper (avg elbow ${avgPrimary}°; target ≤ 95°).`
          : 'Solid plank stability and full lockout — ready for harder progression or +reps.';
  } else if (g.kind === 'hinge') {
    const hingePts = avgPrimary <= 112 ? 55 : Math.max(0, Math.round(55 * ((140 - avgPrimary) / 28)));
    const kneePts = avgSecondary >= 145 ? 45 : Math.max(0, Math.round(45 * ((avgSecondary - 115) / 30)));
    score = Math.min(100, hingePts + kneePts);
    praise = avgSecondary >= 145 ? `Clean hip hinge with steady soft knees (avg ${avgSecondary}°).` : praise;
    correction =
      kneePts < 35
        ? `Knees bent to ${avgSecondary}° — keep shins more vertical so it stays a hip hinge, not a squat.`
        : hingePts < 45
          ? `Push hips slightly further back to deepen the hamstring stretch (avg hip ${avgPrimary}°).`
          : 'Clean 2D hinge alignment and controlled lockout.';
  } else {
    const lockPts = avgPrimary >= 162 ? 60 : Math.max(0, Math.round(60 * ((avgPrimary - 130) / 32)));
    const symPts = avgSecondary <= 10 ? 40 : Math.max(0, Math.round(40 * ((30 - avgSecondary) / 20)));
    score = Math.min(100, lockPts + symPts);
    praise = avgPrimary >= 162 ? `Full overhead lockout (avg elbow ${avgPrimary}°).` : praise;
    correction =
      symPts < 30
        ? `Left/right elbow symmetry differed by ${avgSecondary}° — press both hands evenly.`
        : lockPts < 48
          ? `Extend fully overhead at the top (avg elbow ${avgPrimary}°; target ≥ 162°).`
          : 'Balanced overhead symmetry and lockout — great set!';
  }

  return {
    status: 'assessed',
    score,
    repsCounted: totalReps,
    assessedReps: reliable.length,
    unreliableReps: unreliable,
    praise,
    correction,
    metricsSummary: {
      avgDepthAngleDeg: avgPrimary,
      avgTorsoLeanDeg: avgSecondary,
    },
  };
}
