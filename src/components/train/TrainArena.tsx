import { timedPilotReps } from '../../engines/timedPilot';
import { prefetchAnatomyGuides, prefetchVideoGuides } from '../../adapters/offlineWarmup';
import type { GeneratedCircuitWorkout } from '../../engines/circuitGenerator';
import { CircuitPlayer } from './CircuitPlayer';
import { CircuitStartCard } from './CircuitStartCard';
import { AnatomyGuide } from './AnatomyGuide';
import { StickFigure } from './RoutineFigure';
import { hasAnatomyGuide } from '../../data/anatomyGuides';
import { guidedPrepSeconds } from '../../engines/guidedPrep';
import { demos } from '../../engines/demoPoses';
import { getLiveFormCue } from '../../engines/liveFormCue';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Image as ImageIcon,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildVoiceScripts,
  playAudioCue,
  voiceCoach,
  voiceConfigFromSettings,
  warmUpEssentialVoiceClips,
  type CoachCaptionEvent,
  type TrackingGuidanceKind,
} from '../../adapters/audioCoach';
import {
  getCountdownClipId,
  getExerciseClipId, VOICE_CLIPS,
  getRepClipId,
} from '../../data/voiceManifest';
import {
  PoseEngineController,
  type CameraFacingMode,
  type PoseEngineStatus,
} from '../../adapters/poseEngine';
import { saveVaultClip, type SaveVaultClipInput } from '../../adapters/vaultDB';
import {
  isVoiceCommandSupported,
  VoiceCommandController,
  type VoiceCommandAction,
} from '../../adapters/voiceCommands';
import {
  acquireWakeLock,
  bindWakeLockVisibility,
  releaseWakeLock,
} from '../../adapters/wakeLock';
import { EXERCISES } from '../../data/exercises';
import { exerciseFocus, pickWarmupAndCooldown } from '../../data/routines';
import {
  createMovementTrackerState,
  evaluateMovementFrame,
  summarizeMovementSet,
  type MovementTrackerState,
} from '../../engines/formEvaluator';
import { getAllAvailableExercises } from '../../engines/planEngine';
import { computeSetTimingFromTransitions } from '../../engines/sessionTelemetry';
import { buildAllSessionSummaries } from '../../engines/workoutAnalytics';
import { createCountdownTimer, tickTimer, type WallClockTimer } from '../../engines/timerEngine';
import { formatWeightKg, parseDecimalWeight } from '../../engines/workoutPlanner';
import { todayDateKey, useAppStore } from '../../state/useAppStore';
import {
  createSyncMetadata,
  DEFAULT_OWNER_ID,
  type ActiveSessionDraft,
  type TelemetryStateTransition,
  type TrackingCapability,
} from '../../types/telemetry';
import { ConfirmSetBar } from './ConfirmSetBar';
import { Library } from '../Library';
import { MuscleMap } from '../MuscleMap';
import { WorkoutSummaryCard } from '../progress/WorkoutSummaryCard';
import { clips } from '../../engines/motionRig';
import { MotionAnimator } from './MotionAnimator';
import { RoutineRunnerCard } from './RoutineRunnerCard';
import { WorkoutTimerBar } from './WorkoutTimerBar';

interface TrainArenaProps {
  visible?: boolean;
  onOpenProgress?: () => void;
  /** Optional dependency injection for integration tests simulating vault failure */
  saveVaultClipImpl?: typeof saveVaultClip;
}

export function TrainArena({
  visible = true,
  onOpenProgress,
  saveVaultClipImpl = saveVaultClip,
}: TrainArenaProps) {
  const {
    state,
    prMap,
    updateGuard,
    pendingSet,
    openPendingSet,
    confirmSavePendingSet,
    setGuardFlag,
    saveQuickWeight,
    deleteQuickWeight,
    refreshVault,
    activeQueue,
    startWorkoutQueue,
    commitCircuitIntervalLog,
    editLoggedSet,
    setQueueIndex,
    setQueueStage,
    setQueueCameraEnabled,
    setRoutineStepIndex,
    clearWorkoutQueue,
    persistActiveDraft,
    updateSettings,
    updatePlan,
    logRecoverySession,
    recordRest,
    interruptedDraft,
    resumedDraftTarget,
    requestedExerciseTarget,
    lastBanner,
    setBanner,
  } = useAppStore();

  const allExercises = useMemo(() => getAllAvailableExercises(state.plan), [state.plan]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('goblet_squat');
  const [guideView, setGuideView] = useState<'photo' | 'motion'>('photo');
  const exercise = activeQueue?.items[activeQueue.currentIndex]?.exercise ??
    allExercises.find((e) => e.id === selectedExerciseId) ?? EXERCISES[0];
  const clip = clips.get(exercise.id);
  const hasMotion = !!clip || hasAnatomyGuide(exercise.id) || !!demos[exercise.id];
  const [guideSlot, setGuideSlot] = useState<HTMLDivElement | null>(null);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);

  const [weightInput, setWeightInput] = useState<string>(() => {
    const last = state.lastUsedWeightsKg['goblet_squat'];
    return last !== undefined ? last.toFixed(2) : '10.00';
  });
  const [manualRepsDraft, setManualRepsDraft] = useState<string>('10');
  const [actualReps, setActualReps] = useState('');
  const manualReps = Math.max(1, Number.parseInt(manualRepsDraft, 10) || 10);
  const [manageWeights, setManageWeights] = useState(false);
  const [showSummaryDrawer, setShowSummaryDrawer] = useState(false);

  // Sync active Daily Queue exercise & target reps when Plan launches or auto-advances
  const activeQueueItem = activeQueue ? activeQueue.items[activeQueue.currentIndex] : null;
  useEffect(() => {
    if (activeQueueItem) {
      setSelectedExerciseId(activeQueueItem.exercise.id);
      setManualRepsDraft(String(activeQueueItem.targetReps));
    }
  }, [activeQueueItem?.exercise.id, activeQueue?.currentIndex]);

  // Restore exercise selection if user explicitly confirmed an interrupted workout draft (camera/mic stay off!)
  useEffect(() => {
    if (resumedDraftTarget) {
      setSelectedExerciseId(resumedDraftTarget.exerciseId);
      activeSessionIdRef.current = resumedDraftTarget.draft.sessionId;
      if (resumedDraftTarget.draft.manualReps) setManualRepsDraft(String(resumedDraftTarget.draft.manualReps));
      recovering.current = resumedDraftTarget.draft.pendingSetSnapshot ? null : resumedDraftTarget.draft;
    }
  }, [resumedDraftTarget]);

  useEffect(() => {
    if (activeQueue) activeSessionIdRef.current = crypto.randomUUID();
  }, [activeQueue?.sessionId]);

  const [focusMode, setFocusMode] = useState(false);
  const [cameraMode, setCameraMode] = useState<'mirror' | 'vault_rec'>('mirror');
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [cameraActive, setCameraActive] = useState(false);
  const cameraOpening = useRef(false);
  const [openingCamera, setOpeningCamera] = useState(false);
  const routineStartedCamera = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [poseStatus, setPoseStatus] = useState<PoseEngineStatus>({
    modelState: 'idle',
    workerMode: 'none',
  });

  // Unified set lifecycle state
  const [walkBackTimer, setWalkBackTimer] = useState<WallClockTimer | null>(null);
  const [isSetRunning, setIsSetRunning] = useState(false);
  const [isSetPaused, setIsSetPaused] = useState(false);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [voiceCmdEnabled, setVoiceCmdEnabled] = useState(false);
  const [voiceCmdStatus, setVoiceCmdStatus] = useState<{
    listening: boolean;
    error: string | null;
    lastHeard?: string;
  }>({ listening: false, error: null });
  const [liveHud, setLiveHud] = useState({
    repCount: 0,
    kneeAngleDeg: null as number | null,
    torsoLeanDeg: null as number | null,
    trackingOk: false,
    statusMessage: 'Camera idle',
  });
  const [skipRest,stopRest]=useState(0);
  const [nextReady,setReady]=useState(false);
  const [flowPaused, setFlowPaused] = useState(false);
  const [prepUntil, setPrepUntil] = useState<number | null>(null);
  const [prepSeconds, setPrepSeconds] = useState(0);
  const [endedRest, setEndedRest] = useState<number | null>(null);
  const [workLeft, setWorkLeft] = useState<number | null>(null);
  const workRemaining = useRef<number | null>(null);
  const workDeadline = useRef(0);
  const followAlong = activeQueue?.followAlong === true;
  const timedPilot = activeQueue?.timedPilot === true;
  const circuitMode = activeQueue?.circuitMode === true;
  const workSeconds = activeQueueItem?.workSeconds ?? exercise.defaultWorkSec;
  const pilotRef = useRef(timedPilot || circuitMode);
  pilotRef.current = timedPilot || circuitMode;
  const pilotSessionRef = useRef<string | null>(null);
  pilotSessionRef.current = visible && timedPilot && activeQueue?.stage !== 'done' ? activeQueue?.sessionId ?? null : null;
  const [skippingPilot, setSkippingPilot] = useState(false);
  const pilotCameraWholeInterval = useRef(false);
  const pilotCoverage = useRef({ started: 0, last: 0, valid: 0, total: 0, gap: false });
  useEffect(() => {
    setGuideView(followAlong || hasAnatomyGuide(exercise.id) ? 'motion' : 'photo');
  }, [exercise.id, followAlong]);
  const beforeFirst = useRef<string | null>(null);
  const autoAttempt = useRef<string | null>(null);
  const guidedCompleted = useRef<string | null>(null);
  useEffect(() => {
    setFlowPaused(false);
    setPrepUntil(null);
    setReady(false);
    setEndedRest(null);
    setRestTrigger(null);
    autoAttempt.current = null;
    guidedCompleted.current = null;
    beforeFirst.current = null;
  }, [activeQueue?.sessionId]);
  const autoGate=useRef<{rep:number;last:number;since:number}|null>(null);
  const target=useRef({enabled:false,reps:0});
  target.current={enabled:!timedPilot && (followAlong || !!state.settings.autoCompleteAtTargetReps),reps:timedPilot ? 0 : manualReps};
  const [restTrigger, setRestTrigger] = useState<{ id: number; seconds: number } | null>(null);
  const [intervalPreset, setIntervalPreset] = useState<{
    id: number;
    workSec: number;
    restSec: number;
    rounds: number;
  } | null>(null);
  const rotation=state.settings.cooldownRotation??0;
  const rotatedQueue=useRef<string|null>(null);
  useEffect(()=>{
    if(activeQueue && ['cooldown','done'].includes(activeQueue.stage) && rotatedQueue.current!==activeQueue.sessionId) {
      rotatedQueue.current=activeQueue.sessionId;
      updateSettings({cooldownRotation:rotation+1});
    }
  },[activeQueue,rotation,updateSettings]);
  const [longStretch,setLongStretch]=useState(false);
  const [standaloneRoutine, setStandaloneRoutine] = useState<{
    kind: 'warmup' | 'cooldown';
    stepIndex: number;
  } | null>(null);
  const [coachCaption, setCoachCaption] = useState<CoachCaptionEvent | null>(null);
  const routineVisible = activeQueue
    ? (activeQueue.stage === 'warmup' && activeQueue.warmUp.length > 0) ||
      (activeQueue.stage === 'cooldown' && activeQueue.cooldown.length > 0)
    : Boolean(standaloneRoutine);
  const routinePreview = routineVisible && !isSetRunning && !isRecordingClip && walkBackTimer?.status !== 'running';
  const routinePreviewRef = useRef(routinePreview);
  routinePreviewRef.current = routinePreview;
  const timerBarRunningRef = useRef(false);
  const routineRunningRef = useRef(false);
  const recovering = useRef<ActiveSessionDraft | null>(null);
  const [initialSessionId] = useState(() => crypto.randomUUID());
  const activeSessionIdRef = useRef<string>(initialSessionId);
  const setupStartedAtMsRef = useRef<number | null>(null);
  const setStartedAtMsRef = useRef<number | null>(null);
  const setTransitionsRef = useRef<TelemetryStateTransition[]>([]);

  useEffect(() => {
    if (requestedExerciseTarget && !isSetRunningRef.current && !pendingSet) {
      setSelectedExerciseId(requestedExerciseTarget.exerciseId);
    }
  }, [requestedExerciseTarget, pendingSet]);

  const currentSessionSummary = useMemo(() => {
    const targetSessionId = activeQueue?.sessionId ?? activeSessionIdRef.current;
    const all = buildAllSessionSummaries({
      logs: state.workoutLogs,
      sessionRecords: state.workoutSessions,
      exercises: allExercises,
      prMap,
    });
    return (
      all.find((s) => s.id === targetSessionId) ??
      (!activeQueue ? all.find((s) => s.dateKey === todayDateKey()) : undefined) ??
      null
    );
  }, [activeQueue?.sessionId, state.workoutLogs, state.workoutSessions, allExercises, prMap]);

  const voiceConfig = useMemo(() => voiceConfigFromSettings(state.settings), [state.settings]);
  const voiceConfigRef = useRef(voiceConfig);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PoseEngineController | null>(null);
  const attachRoutineCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    engineRef.current?.setRoutineCanvas(canvas);
  }, []);
  useEffect(() => {
    if (!timedPilot && !routineVisible && routineStartedCamera.current && !cameraOpening.current) {
      routineStartedCamera.current = false;
      if (isSetRunning || isRecordingClip || walkBackTimer?.status === 'running') return;
      engineRef.current?.stopCamera();
      setCameraActive(false);
    }
  }, [timedPilot, routineVisible, isSetRunning, isRecordingClip, walkBackTimer]);
  const trackerRef = useRef<MovementTrackerState>(createMovementTrackerState('squat'));
  const isSetRunningRef = useRef(false);
  const isSetPausedRef = useRef(false);
  const exerciseRef = useRef(exercise);
  const speechGraceUntilRef = useRef(0);
  const voiceCtrlRef = useRef<VoiceCommandController | null>(null);
  const voiceHandlerRef = useRef<(action: VoiceCommandAction) => void>(() => {});
  const voiceCtxRef = useRef({
    isSetRunning: false,
    isSetPaused: false,
    hasPendingSet: false,
  });

  useEffect(() => {
    voiceCtxRef.current = {
      isSetRunning,
      isSetPaused,
      hasPendingSet: pendingSet !== null,
    };
  }, [isSetRunning, isSetPaused, pendingSet]);

  useEffect(() => {
    voiceConfigRef.current = voiceConfig;
  }, [voiceConfig]);

  // Subscribe to Voice Coach captions & cancel audio when app goes background
  useEffect(() => {
    let hideTimer: number | null = null;
    const unsub = voiceCoach.subscribeCaptions((ev) => {
      setCoachCaption(ev);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setCoachCaption(null), 5500);
    });
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        voiceCoach.cancelAll();
        setFlowPaused(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisibility);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, []);

  useEffect(() => {
    exerciseRef.current = exercise;
    voiceCoach.cancelAll();
    const last = state.lastUsedWeightsKg[exercise.id];
    if (timedPilot) {
      setWeightInput('0.00');
    } else if (recovering.current?.exerciseId === exercise.id && recovering.current.enteredWeightRaw !== undefined) {
      setWeightInput(recovering.current.enteredWeightRaw);
    } else if (last !== undefined) {
      setWeightInput(last.toFixed(2));
    } else if (followAlong || exercise.loadMode === 'bw_tiered') {
      setWeightInput('0.00');
    }
    if ((exercise.category === 'cardio' || exercise.category === 'hiit') && exercise.defaultWorkSec) {
      setIntervalPreset({
        id: Date.now(),
        workSec: exercise.defaultWorkSec,
        restSec: exercise.defaultRestSec,
        rounds: exercise.defaultSets,
      });
    }
  }, [exercise, state.lastUsedWeightsKg, followAlong, timedPilot]);

  const walkBackRef = useRef<WallClockTimer | null>(null);

  const syncCombinedTimerGuard = useCallback(() => {
    setGuardFlag({ isTimerRunning: timerBarRunningRef.current || routineRunningRef.current });
  }, [setGuardFlag]);

  const trackedRest = useRef<{ token: string; start: number; seconds: number } | null>(null);
  const finishRest = useCallback(() => {
    const rest = trackedRest.current;
    if (!rest) return;
    trackedRest.current = null;
    recordRest(rest.token, Math.max(0, Math.min(rest.seconds, Math.round((Date.now() - rest.start) / 1000))));
  }, [recordRest]);
  const handleTimerRunningChange = useCallback(
    (running: boolean) => {
      if (!running && timerBarRunningRef.current) finishRest();
      timerBarRunningRef.current = running;
      syncCombinedTimerGuard();
    },
    [syncCombinedTimerGuard, finishRest],
  );

  const handleRoutineRunningChange = useCallback(
    (running: boolean) => {
      routineRunningRef.current = running;
      syncCombinedTimerGuard();
    },
    [syncCombinedTimerGuard],
  );

  // Sync Wake Lock with active camera, active set, countdown, OR running Rest/Interval timer (I4)
  const needsWakeLock =
    cameraActive ||
    isSetRunning ||
    walkBackTimer?.status === 'running' ||
    prepUntil !== null || updateGuard.isTimerRunning;
  useEffect(() => {
    if (needsWakeLock) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
    return bindWakeLockVisibility(() => needsWakeLock);
  }, [needsWakeLock]);

  useEffect(() => {
    setGuardFlag({
      isCountingDown: walkBackTimer?.status === 'running' || prepUntil !== null,
      isSetActive: isSetRunning,
    });
  }, [walkBackTimer?.status, prepUntil, isSetRunning, setGuardFlag]);

  // Defense-in-depth cleanup on unmount (C1)
  useEffect(() => {
    return () => {
      setGuardFlag({
        isCountingDown: false,
        isSetActive: false,
        isFinalizingRecording: false,
        isTimerRunning: false,
      });
      void releaseWakeLock();
    };
  }, [setGuardFlag]);

  // Instantiate PoseEngine once
  useEffect(() => {
    const controller = new PoseEngineController({
      onStatusChange: (status) => setPoseStatus(status),
      onFrame: ({ landmarks, dims, timestampMs }) => {
        if (routinePreviewRef.current) {
          const visibleJoint = (index: number) => (landmarks?.[index]?.visibility ?? 0) >= 0.5;
          const trackingOk = (visibleJoint(11) || visibleJoint(12)) && (visibleJoint(23) || visibleJoint(24));
          const statusMessage = trackingOk ? 'Body tracked' : 'Step into frame with shoulders and hips visible';
          setLiveHud(prev => prev.statusMessage === statusMessage ? prev : {
            repCount: 0, kneeAngleDeg: null, torsoLeanDeg: null, trackingOk, statusMessage,
          });
          return;
        }
        const cfg = voiceConfigRef.current;
        const scripts = buildVoiceScripts(cfg.language, cfg.tone);

        const classifyTrackingIssue = (statusMsg: string): TrackingGuidanceKind => {
          const lower = statusMsg.toLowerCase();
          if (lower.includes('side')) return 'front_facing';
          if (lower.includes('not detected')) return 'not_detected';
          return 'occluded';
        };

        const trackKind = exerciseRef.current.formTrackKind;
        if (!exerciseRef.current.formScoringEnabled || !trackKind) {
          setLiveHud((prev) => ({
            ...prev,
            trackingOk: landmarks !== null,
            statusMessage:
              isSetRunningRef.current && isSetPausedRef.current
                ? 'Paused — tap Resume or say Resume'
                : landmarks
                  ? 'Live skeleton active'
                  : 'Step into frame',
          }));
          return;
        }
        if (isSetRunningRef.current && isSetPausedRef.current) {
          setLiveHud((prev) => ({
            ...prev,
            statusMessage: 'Paused — tap Resume or say Resume',
          }));
          return;
        }
        if (!isSetRunningRef.current) {
          const preview = evaluateMovementFrame(
            createMovementTrackerState(trackKind),
            landmarks,
            dims,
            timestampMs,
          );
          setLiveHud({
            repCount: 0,
            kneeAngleDeg: preview.liveHud.kneeAngleDeg,
            torsoLeanDeg: preview.liveHud.torsoLeanDeg,
            trackingOk: preview.liveHud.trackingOk,
            statusMessage: preview.liveHud.trackingOk ? 'Camera Ready' : preview.liveHud.statusMessage,
          });
          if (!preview.liveHud.trackingOk && cfg.mode === 'full') {
            const kind = classifyTrackingIssue(preview.liveHud.statusMessage);
            const clipMap: Record<TrackingGuidanceKind, string> = {
              front_facing: 'form_turn_sideways',
              occluded: 'form_full_body_visible',
              not_detected: 'form_move_back_frame',
            };
            voiceCoach.announce(
              {
                key: `tracking:${kind}`,
                category: 'tracking',
                priority: 'high',
                clipId: clipMap[kind],
                text: scripts.trackingGuidance(kind),
                isStillRelevant: () => !isSetRunningRef.current,
                maxAgeMs: 2500,
                cooldownMs: 7000,
                maxRepeatsPerSet: 3,
              },
              cfg,
            );
          }
          return;
        }

        const step = evaluateMovementFrame(trackerRef.current, landmarks, dims, timestampMs);
        trackerRef.current = step.nextState;
        if (pilotRef.current) {
          const c = pilotCoverage.current;
          const now = performance.now();
          if (now - (c.last || c.started) > 1000) c.gap = true;
          c.last = now;
          c.total++;
          if (step.liveHud.trackingOk) c.valid++;
        }
        // Arm only on a reliable completed cycle. Require continuous frames back at
        // the start position (rack for press, extension for other movements).
        const hud=step.liveHud;
        if (target.current.enabled && step.completedRep?.bottomPhaseReliable && step.completedRep.repIndex===target.current.reps) {
          autoGate.current={rep:hud.repCount,last:timestampMs,since:timestampMs};
        }
        const gate=autoGate.current;
        if(gate){
          const angle=hud.kneeAngleDeg;
          if(!target.current.enabled || target.current.reps!==gate.rep || !hud.trackingOk ||
            hud.phase!=='ready'|| angle===null || (trackKind==='press'?angle>98:angle<158) ||
            timestampMs-gate.last>300 || document.hidden) autoGate.current=null;
          else {
            gate.last=timestampMs;
            if(timestampMs-gate.since>=450){
              autoGate.current=null;
              voiceHandlerRef.current('stop');
            }
          }
        }
        setLiveHud({
          repCount: step.liveHud.repCount,
          kneeAngleDeg: step.liveHud.kneeAngleDeg,
          torsoLeanDeg: step.liveHud.torsoLeanDeg,
          trackingOk: step.liveHud.trackingOk,
          statusMessage: step.liveHud.statusMessage,
        });

        if (!step.liveHud.trackingOk) {
          const kind = classifyTrackingIssue(step.liveHud.statusMessage);
          const clipMap: Record<TrackingGuidanceKind, string> = {
            front_facing: 'form_turn_sideways',
            occluded: 'form_full_body_visible',
            not_detected: 'form_move_back_frame',
          };
          voiceCoach.announce(
            {
              key: `tracking:${kind}`,
              category: 'tracking',
              priority: 'high',
              clipId: clipMap[kind],
              text: scripts.trackingGuidance(kind),
              isStillRelevant: () => isSetRunningRef.current && !isSetPausedRef.current,
              maxAgeMs: 2200,
              cooldownMs: 6500,
              maxRepeatsPerSet: 3,
            },
            cfg,
          );
        }

        if (step.completedRep && (!pilotRef.current || step.completedRep.bottomPhaseReliable)) {
          const repIdx = step.completedRep.repIndex;
          const knownTarget =
            target.current.enabled || Boolean(activeQueueItem && activeQueueItem.targetReps > 0)
              ? target.current.reps
              : 0;
          const remainingReps = knownTarget > 0 ? knownTarget - repIdx : -1;

          let repClipId = getRepClipId(repIdx) ?? undefined;
          let repText = scripts.repCount(repIdx);
          if (cfg.language === 'en-US' && knownTarget >= 4) {
            if (remainingReps === 1) {
              repClipId = 'rep_last_rep';
              repText = 'Last rep.';
            } else if (remainingReps === 2 && knownTarget >= 6) {
              repClipId = 'rep_two_more';
              repText = 'Two more reps.';
            } else if (remainingReps === 3 && knownTarget >= 8) {
              repClipId = 'rep_three_more';
              repText = 'Three more reps.';
            } else if (knownTarget >= 8 && repIdx === Math.floor(knownTarget / 2)) {
              repClipId = 'rep_halfway';
              repText = 'Halfway there.';
            }
          }

          playAudioCue('rep', cfg.volume ?? 0.9);
          voiceCoach.announce(
            {
              key: `rep:${repIdx}`,
              category: 'rep',
              priority: 'normal',
              clipId: repClipId,
              text: repText,
              allowSystemTtsFallback: repIdx > 100,
              isStillRelevant: () => isSetRunningRef.current && !isSetPausedRef.current,
              maxAgeMs: 1200,
            },
            cfg,
          );

          if (!step.completedRep.bottomPhaseReliable) {
            voiceCoach.announce(
              {
                key: 'tracking:rep_occluded',
                category: 'tracking',
                priority: 'high',
                clipId: 'form_full_body_visible',
                text: scripts.repOcclusionCue(),
                isStillRelevant: () => isSetRunningRef.current && !isSetPausedRef.current,
                maxAgeMs: 2200,
                cooldownMs: 6000,
                maxRepeatsPerSet: 2,
              },
              cfg,
            );
          } else {
            const tip = getLiveFormCue(trackKind, step.completedRep);
            if (tip) voiceCoach.announce({
              key: `correction:${tip.id}`, category: 'correction', priority: 'high',
              clipId: tip.clipId, text: cfg.language === 'id-ID' ? tip.idText : tip.en,
              allowSystemTtsFallback: true, maxAgeMs: 2200, cooldownMs: 9000, maxRepeatsPerSet: 1,
              isStillRelevant: () => isSetRunningRef.current && !isSetPausedRef.current,
            }, cfg);
          }
        }
      },
    });
    engineRef.current = controller;

    // Expose production-build smoke-probe helper on window (for verifying Worker + Fallback)
    (window as unknown as Record<string, unknown>).__KF_POSE_PROBE__ = async (
      forceMainThreadFallback = false,
    ) => {
      const probeCtrl = new PoseEngineController();
      try {
        const status = await probeCtrl.initPoseBackend({ forceMainThreadFallback });
        if (status.modelState !== 'ready') {
          return { status, probe: null };
        }
        const testCanvas = document.createElement('canvas');
        testCanvas.width = 320;
        testCanvas.height = 240;
        const c = testCanvas.getContext('2d');
        if (c) {
          c.fillStyle = '#090D16';
          c.fillRect(0, 0, 320, 240);
        }
        const bitmap = await createImageBitmap(testCanvas);
        const probe = await probeCtrl.runSingleBitmapProbe(bitmap);
        return { status, probe };
      } finally {
        probeCtrl.dispose();
      }
    };

    return () => {
      voiceCoach.cancelAll();
      controller.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keep canvas HUD synced with live state so composited recordings show guides & REC badge
  useEffect(() => {
    engineRef.current?.setPerformanceMode(state.settings.performanceMode);
  }, [state.settings.performanceMode]);

  useEffect(() => {
    engineRef.current?.setHudSnapshot({
      repCount: liveHud.repCount,
      kneeAngleDeg: liveHud.kneeAngleDeg,
      statusMessage: liveHud.statusMessage,
      trackingOk: liveHud.trackingOk,
      isRecording: isRecordingClip,
    });
  }, [liveHud, isRecordingClip]);

  const buildSessionDraft = useCallback(
    (phase: ActiveSessionDraft['phase']): ActiveSessionDraft => {
      const nowIso = new Date().toISOString();
      const ex = exerciseRef.current;
      const sync = createSyncMetadata('current', nowIso, 3, DEFAULT_OWNER_ID);
      const q = activeQueue;
      return {
        id: 'current',
        ownerId: sync.ownerId,
        sessionId: activeQueue?.sessionId ?? activeSessionIdRef.current,
        dateKey: q?.dateKey ?? todayDateKey(),
        focusLabel: q?.focusLabel ?? 'Quick Workout',
        exerciseId: ex.id,
        exerciseName: ex.name,
        phase,
        setType: activeQueue?.stage === 'warmup' ? 'warmup' : 'working',
        startedAtIso: setStartedAtMsRef.current
          ? new Date(setStartedAtMsRef.current).toISOString()
          : nowIso,
        lastHeartbeatAtIso: nowIso,
        completedSetsCount: q
          ? Object.values(q.completedSetsByIndex).reduce((s, n) => s + n, 0)
          : 0,
        enteredWeightRaw: weightInput, manualReps,
        transitions: [...setTransitionsRef.current],
        queueSnapshot: q
          ? {
              dateKey: q.dateKey,
              focusLabel: q.focusLabel,
              currentIndex: q.currentIndex,
              stage: q.stage,
              completedSetsByIndex: q.completedSetsByIndex,
              itemExerciseIds: q.items.map((item) => item.exercise.id),
              targets: q.items.map(({ targetSets, targetReps, restSeconds }) => ({ targetSets, targetReps, restSeconds })),
              warmUp: q.warmUp, cooldown: q.cooldown, routineStepIndex: q.routineStepIndex,
            }
          : null,
        createdAtIso: sync.createdAtIso,
        updatedAtIso: sync.updatedAtIso,
        revision: sync.revision,
        schemaVersion: sync.schemaVersion,
      };
    },
    [activeQueue, weightInput, manualReps],
  );

  // Bound the unknown tail after a process kill without counting a hidden tab as active.
  useEffect(() => {
    if (!isSetRunning) return;
    const heartbeat = window.setInterval(() => {
      if (isSetRunningRef.current && document.visibilityState === 'visible') {
        void persistActiveDraft(buildSessionDraft(isSetPausedRef.current ? 'paused' : 'active'));
      }
    }, 15000);
    return () => window.clearInterval(heartbeat);
  }, [isSetRunning, buildSessionDraft, persistActiveDraft]);

  // Track visibility & pagehide lifecycle transitions during an active set (even gaps < 300s!)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!isSetRunningRef.current) return;
      const nowMs = Date.now();
      if (document.visibilityState === 'hidden') {
        const fromPhase = isSetPausedRef.current ? 'paused' : 'active';
        setTransitionsRef.current.push({
          atMs: nowMs,
          from: fromPhase,
          to: 'interrupted',
          reason: 'visibility_hidden',
        });
        void persistActiveDraft(buildSessionDraft('interrupted'));
      } else if (document.visibilityState === 'visible') {
        const toPhase = isSetPausedRef.current ? 'paused' : 'active';
        setTransitionsRef.current.push({
          atMs: nowMs,
          from: 'interrupted',
          to: toPhase,
          reason: 'visibility_visible',
        });
        void persistActiveDraft(buildSessionDraft(toPhase));
      }
    };

    const onPageHide = () => {
      if (!isSetRunningRef.current) return;
      const fromPhase = isSetPausedRef.current ? 'paused' : 'active';
      setTransitionsRef.current.push({
        atMs: Date.now(),
        from: fromPhase,
        to: 'interrupted',
        reason: 'pagehide',
      });
      void persistActiveDraft(buildSessionDraft('interrupted'));
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [buildSessionDraft, persistActiveDraft]);

  const beginLiveSet = useCallback(() => {
    if (isSetRunningRef.current) return;
    isSetRunningRef.current = true;
    isSetPausedRef.current = false;
    const nowMs = Date.now();
    const previous = recovering.current;
    if (previous?.exerciseId === exerciseRef.current.id) {
      setStartedAtMsRef.current = Date.parse(previous.startedAtIso);
      setTransitionsRef.current = [...previous.transitions, {
        atMs: Date.parse(previous.lastHeartbeatAtIso), from: previous.phase, to: 'interrupted', reason: 'recovery',
      }];
    } else setStartedAtMsRef.current = nowMs;
    recovering.current = null;
    setTransitionsRef.current = [
      ...setTransitionsRef.current,
      {
        atMs: nowMs,
        from: previous ? 'interrupted' : setupStartedAtMsRef.current ? 'setup' : 'idle',
        to: 'active',
        reason: 'user',
      },
    ];
    trackerRef.current = createMovementTrackerState(exerciseRef.current.formTrackKind ?? 'squat');
    pilotCameraWholeInterval.current = timedPilot && cameraActive && poseStatus.modelState === 'ready' && liveHud.trackingOk;
    pilotCoverage.current = { started: performance.now(), last: 0, valid: 0, total: 0, gap: false };
    setActualReps('');
    voiceCoach.resetSetCounters();
    setIsSetPaused(false);
    setLiveHud((prev) => ({ ...prev, repCount: 0 }));
    setIsSetRunning(true);
    void persistActiveDraft(buildSessionDraft('active'));
    const cfg = voiceConfigRef.current;
    const scripts = buildVoiceScripts(cfg.language, cfg.tone);
    if (cfg.mode !== 'off' && cfg.timersEnabled !== false) playAudioCue('work_start', cfg.volume ?? 0.9);
    voiceCoach.announce(
      {
        key: `start_set:${Date.now()}`,
        category: 'countdown',
        priority: 'critical',
        clipId: 'timer_begin',
        text: scripts.startSet(),
        isStillRelevant: () => isSetRunningRef.current && !isSetPausedRef.current,
        maxAgeMs: 1200,
      },
      cfg,
    );

    if (followAlong && workSeconds) {
      const seconds = workSeconds;
      workRemaining.current = seconds * 1000;
      workDeadline.current = nowMs + workRemaining.current;
      setWorkLeft(seconds);
    }

    if (!timedPilot && cameraActive && cameraMode === 'vault_rec' && engineRef.current) {
      const recRes = engineRef.current.startRecording();
      if (recRes.ok) {
        setIsRecordingClip(true);
      } else {
        setIsRecordingClip(false);
        setBanner({
          kind: 'warning',
          text: `Recording could not start (${recRes.error}). Tracking & workout logging still work.`,
        });
      }
    }
  }, [buildSessionDraft, cameraActive, cameraMode, persistActiveDraft, setBanner, followAlong, workSeconds, timedPilot, poseStatus.modelState, liveHud.trackingOk]);

  // Walk-back wall-clock countdown (StrictMode-safe & synchronized with wall-clock timer)
  const isWalkBackRunning = walkBackTimer?.status === 'running';
  useEffect(() => {
    if (!isWalkBackRunning) return;
    const interval = window.setInterval(() => {
      const current = walkBackRef.current;
      if (!current || current.status !== 'running') return;
      const hidden = document.visibilityState === 'hidden';
      const step = tickTimer(current, Date.now(), hidden);
      walkBackRef.current = step.nextTimer;
      setWalkBackTimer(step.nextTimer);

      if (step.audioCue === 'tick') {
        const cfg = voiceConfigRef.current;
        const scripts = buildVoiceScripts(cfg.language, cfg.tone);
        playAudioCue('tick', cfg.volume ?? 0.9);
        voiceCoach.announce(
          {
            key: `walkback:${step.remainingSeconds}`,
            category: 'countdown',
            priority: 'critical',
            clipId: getCountdownClipId(step.remainingSeconds) ?? undefined,
            text: scripts.countdownNumber(step.remainingSeconds),
            isStillRelevant: () => walkBackRef.current?.status === 'running',
            maxAgeMs: 850,
          },
          cfg,
        );
      }
      if (step.nextTimer.status === 'completed') {
        walkBackRef.current = null;
        setWalkBackTimer(null);
        if(hidden) {
          setBanner({kind:'warning',text:'Countdown cancelled while hidden. Start when ready.'});
          return;
        }
        beginLiveSet();
      }
    }, 150);
    return () => window.clearInterval(interval);
  }, [isWalkBackRunning, beginLiveSet]);

  const handleToggleCamera = async (nextFacing: CameraFacingMode = facingMode, fromRoutine = false) => {
    voiceCoach.unlock();
    void warmUpEssentialVoiceClips();
    const engine = engineRef.current;
    if (!engine || !videoRef.current || !canvasRef.current || cameraOpening.current) return;
    if (isSetRunningRef.current) pilotCameraWholeInterval.current = false;
    if (cameraActive && nextFacing === facingMode) {
      engine.stopCamera();
      routineStartedCamera.current = false;
      setCameraActive(false);
      setIsRecordingClip(false);
      return;
    }
    setCameraError(null);
    cameraOpening.current = true;
    setOpeningCamera(true);
    routineStartedCamera.current ||= fromRoutine;
    const pilotSessionAtOpen = pilotSessionRef.current;
    const res = await engine.startCamera(videoRef.current, canvasRef.current, nextFacing);
    cameraOpening.current = false;
    setOpeningCamera(false);
    if ((pilotSessionAtOpen && pilotSessionAtOpen !== pilotSessionRef.current) || (routineStartedCamera.current && !routinePreviewRef.current && !pilotRef.current) || engine !== engineRef.current) {
      engine.stopCamera();
      routineStartedCamera.current = false;
      setCameraActive(false);
      return;
    }
    if (!res.ok) {
      routineStartedCamera.current = false;
      setCameraActive(false);
      setCameraError(res.error);
      return;
    }
    setFacingMode(nextFacing);
    setCameraActive(true);
  };

  useEffect(() => {
    if (timedPilot && (activeQueue?.stage === 'done' || !visible)) {
      pilotCameraWholeInterval.current = false;
      engineRef.current?.stopCamera();
      setCameraActive(false);
    }
  }, [timedPilot, activeQueue?.stage, visible]);

  const routineCamera = {
    active: cameraActive && routinePreview,
    busy: openingCamera || !routinePreview,
    attachCanvas: attachRoutineCanvas,
    toggle: () => void handleToggleCamera(facingMode, true),
    message: cameraError ?? (!cameraActive || !routinePreview ? null :
      state.settings.performanceMode === 'mirror_only' ? 'Mirror only · enable Pose AI in Settings for tracking' :
      poseStatus.modelState === 'error' ? 'Pose AI unavailable · camera mirror active' :
      poseStatus.modelState !== 'ready' ? 'Loading Pose AI…' :
      liveHud.statusMessage === 'Body tracked' ? 'Body tracked' : 'Step into frame with shoulders and hips visible'),
  };

  const handleStartSet = (fromFlow = false) => {
    if ((!fromFlow && followAlong) || updateGuard.isFinalizingRecording || interruptedDraft || isSetRunning || walkBackTimer?.status === 'running' || pendingSet !== null) return;
    voiceCoach.unlock();
    void warmUpEssentialVoiceClips();
    voiceCoach.cancelAll();
    setPrepUntil(null);
    const nowMs = Date.now();
    finishRest();
    stopRest(v=>v+1);
    setReady(false);
    autoGate.current=null;
    setTransitionsRef.current = [];
    setupStartedAtMsRef.current = null;
    setStartedAtMsRef.current = null;

    const walkSec = fromFlow ? 0 : state.settings.walkBackSeconds;
    if (walkSec > 0 && cameraActive) {
      setupStartedAtMsRef.current = nowMs;
      setTransitionsRef.current.push({
        atMs: nowMs,
        from: 'idle',
        to: 'setup',
        reason: 'user',
      });
      // Warm up Web Audio inside user gesture so mobile autoplay permits countdown & start tones
      const cfg = voiceConfigRef.current;
      const scripts = buildVoiceScripts(cfg.language, cfg.tone);
      playAudioCue('tick', cfg.volume ?? 0.9);
      const next = createCountdownTimer('walkback', walkSec, Date.now());
      walkBackRef.current = next;
      setWalkBackTimer(next);
      if (cfg.mode === 'full' && walkSec >= 5) {
        const exClip = getExerciseClipId(exercise.id) ?? undefined;
        voiceCoach.announce(
          {
            key: `walkback_prep:${exercise.id}`,
            category: 'instruction',
            priority: 'low',
            clipId: exClip,
            text: exercise.spokenInstructions[cfg.language],
            allowSystemTtsFallback: true,
            isStillRelevant: () => walkBackRef.current?.status === 'running',
            maxAgeMs: 2500,
          },
          cfg,
        );
      } else if (walkSec <= 5) {
        voiceCoach.announce(
          {
            key: `walkback:${walkSec}`,
            category: 'countdown',
            priority: 'critical',
            clipId: getCountdownClipId(walkSec) ?? undefined,
            text: scripts.countdownNumber(walkSec),
            isStillRelevant: () => walkBackRef.current?.status === 'running',
            maxAgeMs: 850,
          },
          cfg,
        );
      }
    } else {
      beginLiveSet();
    }
  };

  const handlePauseSet = () => {
    if (!isSetRunning || isSetPaused) return;
    const nowMs = Date.now();
    setTransitionsRef.current.push({
      atMs: nowMs,
      from: 'active',
      to: 'paused',
      reason: 'user',
    });
    if (workRemaining.current !== null) workRemaining.current = Math.max(0, workDeadline.current - nowMs);
    if (timedPilot) pilotCameraWholeInterval.current = false;
    isSetPausedRef.current = true;
    setIsSetPaused(true);
    autoGate.current=null;
    engineRef.current?.pauseRecording();
    void persistActiveDraft(buildSessionDraft('paused'));
    voiceCoach.cancelAll();
    const cfg = voiceConfigRef.current;
    const scripts = buildVoiceScripts(cfg.language, cfg.tone);
    playAudioCue('tick', cfg.volume ?? 0.9);
    voiceCoach.announce(
      {
        key: `pause_set:${Date.now()}`,
        category: 'rest',
        priority: 'high',
        clipId: 'workout_paused',
        text: scripts.paused(),
        maxAgeMs: 1500,
      },
      cfg,
    );
  };

  const handleResumeSet = () => {
    if (!isSetRunning || !isSetPaused) return;
    voiceCoach.unlock();
    const nowMs = Date.now();
    setTransitionsRef.current.push({
      atMs: nowMs,
      from: 'paused',
      to: 'active',
      reason: 'user',
    });
    isSetPausedRef.current = false;
    if (workRemaining.current !== null) workDeadline.current = nowMs + workRemaining.current;
    setIsSetPaused(false);
    engineRef.current?.resumeRecording();
    void persistActiveDraft(buildSessionDraft('active'));
    const cfg = voiceConfigRef.current;
    const scripts = buildVoiceScripts(cfg.language, cfg.tone);
    playAudioCue('work_start', cfg.volume ?? 0.9);
    voiceCoach.announce(
      {
        key: `resume_set:${Date.now()}`,
        category: 'countdown',
        priority: 'high',
        clipId: 'workout_resumed',
        text: scripts.resumed(),
        isStillRelevant: () => isSetRunningRef.current && !isSetPausedRef.current,
        maxAgeMs: 1500,
      },
      cfg,
    );
  };

  const beginRest = (token:string) => {
    const seconds=activeQueueItem?.restSeconds ?? exercise.defaultRestSec ?? state.settings.defaultRestSeconds;
    const start=Date.now();
    trackedRest.current={token,start,seconds};
    setEndedRest(null);
    setRestTrigger({id:start,seconds});
  };

  const afterSave = (isNewPR?:boolean) => {
    const cfg = voiceConfigRef.current;
    if(isNewPR) {
      playAudioCue('pr', cfg.volume ?? 0.9);
      voiceCoach.announce(
        {
          key: `pr_achieved:${Date.now()}`,
          category: 'motivation',
          priority: 'high',
          clipId: 'motivation_personal_record',
          text: 'Personal record achieved.',
          maxAgeMs: 3000,
        },
        cfg,
      );
    }
    if(pendingSet && !pendingSet.endedAtIso) beginRest(pendingSet.clientToken);
    setReady(true);
  };

  const handleRepeatInstructions = () => {
    voiceCoach.unlock();
    void warmUpEssentialVoiceClips();
    const cfg = voiceConfigRef.current;
    playAudioCue('tick', cfg.volume ?? 0.9);
    voiceCoach.announce(
      {
        key: `manual_instruction:${exercise.id}:${Date.now()}`,
        category: 'manual_instruction',
        priority: 'critical',
        clipId: getExerciseClipId(exercise.id) ?? undefined,
        text: exercise.spokenInstructions[cfg.language],
        allowSystemTtsFallback: true,
        maxAgeMs: 5000,
        fallbackBeep: 'tick',
      },
      cfg,
    );
  };

  const handleFinishSet = async () => {
    if (!isSetRunningRef.current) return;
    isSetRunningRef.current = false;
    isSetPausedRef.current = false;
    const endedAtMs = Date.now();
    const finishedDraft = buildSessionDraft('completed');
    setIsSetRunning(false);
    setIsSetPaused(false);
    setGuardFlag({ isFinalizingRecording: true });
    workRemaining.current = null;
    setWorkLeft(null);

    let formAssessment = undefined;
    const actualCount = /^[1-9]\d{0,2}$/.test(actualReps) ? Number(actualReps) : null;
    let detectedReps = timedPilot ? 0 : followAlong && exercise.defaultWorkSec ? 1 : actualCount ?? manualReps;
    let canAutoSave = timedPilot || Boolean(exercise.defaultWorkSec || actualCount);

    if (cameraActive && exercise.formScoringEnabled && state.settings.performanceMode !== 'mirror_only') {
      formAssessment = summarizeMovementSet(trackerRef.current);
      const reliableReps = trackerRef.current.kind === 'squat'
        ? trackerRef.current.squat.completedReps : trackerRef.current.generic.completedReps;
      const reliableCount = reliableReps.length > 0 && reliableReps.every(rep => rep.bottomPhaseReliable);
      if (timedPilot) {
        const c = pilotCoverage.current;
        const covered = c.total > 0 && c.valid / c.total >= .9 && !c.gap && performance.now() - c.last <= 1000;
        detectedReps = timedPilotReps(formAssessment, reliableCount && pilotCameraWholeInterval.current && covered);
        // Uncertainty is not a reason to interrupt this time-first workout. Never expose an
        // uncertain count in the saved form summary as if it were actual reps.
        if (!detectedReps) formAssessment = undefined;
      } else {
        canAutoSave = formAssessment.status !== 'unable_to_assess' && reliableCount;
        if (formAssessment.repsCounted > 0) detectedReps = formAssessment.repsCounted;
      }
      const cfg = voiceConfigRef.current;
      const scripts = buildVoiceScripts(cfg.language, cfg.tone);
      if (formAssessment && !timedPilot) voiceCoach.announce(
        {
          key: `form_summary:${Date.now()}`,
          category: 'form_summary',
          priority: 'high',
          clipId:
            formAssessment.status === 'unable_to_assess'
              ? 'form_unable_to_assess'
              : 'workout_set_complete',
          text: scripts.formSummary(formAssessment),
          maxAgeMs: 5000,
        },
        cfg,
      );
    }

    const startedAtMs = setStartedAtMsRef.current ?? endedAtMs;
    const computedTiming = computeSetTimingFromTransitions({
      startedAtMs,
      endedAtMs,
      setupStartedAtMs: setupStartedAtMsRef.current,
      transitions: setTransitionsRef.current,
    });
    const trackingMode: TrackingCapability =
      workSeconds && (followAlong || exercise.category === 'cardio' || exercise.category === 'hiit')
        ? 'duration'
        : cameraActive &&
            exercise.formScoringEnabled &&
            state.settings.performanceMode !== 'mirror_only'
          ? 'pose_ai'
          : 'manual_reps_weight';

    setupStartedAtMsRef.current = null;
    setStartedAtMsRef.current = null;

    const pending = {
      clientToken: crypto.randomUUID(),
      exerciseId: exercise.id,
      enteredWeightRaw: timedPilot ? '0.00' : weightInput,
      reps: detectedReps,
      formAssessment,
      sessionId: activeQueue?.sessionId ?? activeSessionIdRef.current,
      setType: finishedDraft.setType,
      trackingMode,
      startedAtIso: new Date(startedAtMs).toISOString(),
      endedAtIso: new Date(endedAtMs).toISOString(),
      setupDurationSec: computedTiming.setupDurationSec,
      activeDurationSec: computedTiming.activeDurationSec,
      pausedDurationSec: computedTiming.pausedDurationSec,
      interruptedDurationSec: computedTiming.interruptedDurationSec,
      unknownElapsedSec: computedTiming.unknownElapsedSec,
      targetDurationSec: workSeconds ?? null,
    };
    if (followAlong && activeQueue?.stage === 'main' && canAutoSave) guidedCompleted.current = pending.clientToken;
    const isFinalGuidedSet = followAlong && activeQueueItem && activeQueue &&
      activeQueue.currentIndex === activeQueue.items.length - 1 &&
      (activeQueue.completedSetsByIndex[activeQueue.currentIndex] ?? 0) + 1 >= activeQueueItem.targetSets;
    if (!isFinalGuidedSet) beginRest(pending.clientToken);
    // Recording finalization may outlive the page. Save the set independently first.
    if (isRecordingClip) void persistActiveDraft({ ...finishedDraft, pendingSetSnapshot: pending });

    let vaultClipId: string | undefined;
    let vaultError: string | null = null;

    if (isRecordingClip && engineRef.current) {
      try {
        const rec = await engineRef.current.stopRecording();
        setIsRecordingClip(false);
        if (rec) {
          const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const input: SaveVaultClipInput = {
            id: clipId,
            exerciseId: exercise.id,
            exerciseName: exercise.name,
            createdAtMs: Date.now(),
            pinned: false,
            mimeType: rec.mimeType,
            durationMs: rec.durationMs,
            formAssessment,
            blob: rec.blob,
          };
          const saved = await saveVaultClipImpl(input);
          if (saved.ok) {
            vaultClipId = saved.clip.id;
            void refreshVault();
          } else {
            vaultError = saved.error;
          }
        }
      } catch (err) {
        setIsRecordingClip(false);
        vaultError = err instanceof Error ? err.message : 'Video recording failed, but your set can still be saved.';
      }
    }

    setGuardFlag({ isFinalizingRecording: false });
    openPendingSet({ ...pending, vaultClipId, vaultError }, finishedDraft);
  };

  const handleVoiceSavePendingSet = async () => {
    if (!pendingSet) return;
    const pendingEx = allExercises.find((e) => e.id === pendingSet.exerciseId) ?? exercise;
    const parsed = parseDecimalWeight(pendingSet.enteredWeightRaw, pendingEx.loadMode);
    if (!parsed.ok) {
      setBanner({ kind: 'warning', text: `Voice save skipped: ${parsed.error}` });
      return;
    }
    const res = await confirmSavePendingSet(parsed.valueKg, pendingSet.reps);
    if (res.ok && !res.duplicateIgnored) {
      afterSave(res.isNewPR);
    }
  };

  // Save exactly once through the existing durable save path. Invalid input or uncertain camera
  // counts deliberately stay open for review; a failed save never starts the next set.
  useEffect(() => {
    if (!followAlong || !pendingSet || guidedCompleted.current !== pendingSet.clientToken ||
      autoAttempt.current === pendingSet.clientToken || updateGuard.isFinalizingRecording) return;
    autoAttempt.current = pendingSet.clientToken;
    void handleVoiceSavePendingSet();
  });

  const pauseFlow = () => {
    setFlowPaused(true);
    setPrepUntil(null);
    voiceCoach.cancelAll();
    if (isSetRunningRef.current && !isSetPausedRef.current) handlePauseSet();
  };

  const abandonPilotStep = async (exit: boolean) => {
    if (!timedPilot || !activeQueue || pendingSet || skippingPilot || updateGuard.isSavingSet || cameraOpening.current) return;
    setSkippingPilot(true);
    pauseFlow();
    isSetRunningRef.current = false;
    isSetPausedRef.current = false;
    setIsSetRunning(false);
    setIsSetPaused(false);
    workRemaining.current = null;
    setWorkLeft(null);
    setPrepUntil(null);
    setStartedAtMsRef.current = null;
    setupStartedAtMsRef.current = null;
    setTransitionsRef.current = [];
    voiceCoach.cancelAll();
    stopRest(v=>v+1);
    const result = await persistActiveDraft(null);
    setSkippingPilot(false);
    if (!result.ok) return;
    setReady(false);
    setEndedRest(null);
    setRestTrigger(null);
    beforeFirst.current = null;
    if (exit) {
      engineRef.current?.stopCamera();
      setCameraActive(false);
      clearWorkoutQueue();
    } else {
      if (activeQueue.currentIndex + 1 < activeQueue.items.length) setQueueIndex(activeQueue.currentIndex + 1);
      else setQueueStage(activeQueue.cooldown.length ? 'cooldown' : 'done');
      setFlowPaused(false);
    }
  };

  const pauseFlowRef = useRef(pauseFlow);
  pauseFlowRef.current = pauseFlow;
  useEffect(() => {
    if (!followAlong || !activeQueue || activeQueue.stage === 'done') return;
    const pauseOnHide = () => { if (document.hidden) pauseFlowRef.current(); };
    document.addEventListener('visibilitychange', pauseOnHide);
    if (!visible) pauseFlowRef.current();
    return () => document.removeEventListener('visibilitychange', pauseOnHide);
  }, [followAlong, activeQueue?.sessionId, activeQueue?.stage, visible]);

  const flowClock = useRef({ start: handleStartSet, finish: handleFinishSet });
  flowClock.current = { start: handleStartSet, finish: handleFinishSet };
  useEffect(() => {
    if (!followAlong || !isSetRunning || isSetPaused || !workSeconds) return;
    if (workRemaining.current == null) return;
    const tick = () => {
      if (document.hidden || !isSetRunningRef.current || isSetPausedRef.current) return;
      const ms = Math.max(0, workDeadline.current - Date.now());
      workRemaining.current = ms;
      setWorkLeft(Math.ceil(ms / 1000));
      if (ms === 0) void flowClock.current.finish();
    };
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
  }, [followAlong, isSetRunning, isSetPaused, workSeconds]);

  const firstSet = activeQueue && beforeFirst.current !== activeQueue.sessionId;
  const rested = nextReady && restTrigger !== null && endedRest === restTrigger.id;
  const flowBlocked = !visible || flowPaused || skippingPilot || isSetRunning || isWalkBackRunning || !!pendingSet ||
    !!interruptedDraft || updateGuard.isFinalizingRecording || updateGuard.isSavingSet;
  useEffect(() => {
    if (!followAlong || !activeQueue || activeQueue.stage !== 'main' || flowBlocked ||
      document.hidden || prepUntil !== null || (!firstSet && !rested) ||
      activeQueueItem?.exercise.id !== exercise.id) return;
    const cfg = voiceConfigRef.current;
    const name = cfg.language === 'id-ID' ? exercise.nameId : exercise.name;
    const instructions = exercise.spokenInstructions[cfg.language];
    const narration = instructions.startsWith(name) ? instructions : `${name}. ${instructions}`;
    const clipId = getExerciseClipId(exercise.id) ?? undefined;
    const seconds = guidedPrepSeconds(narration,
      cfg.mode !== 'off' && cfg.instructionsEnabled !== false && cfg.volume !== 0,
      cfg.language === 'en-US' && clipId ? VOICE_CLIPS[clipId]?.bytes : undefined, cfg.rate);
    setPrepSeconds(seconds);
    setPrepUntil(Date.now() + seconds * 1000);
    voiceCoach.cancelAll();
    voiceCoach.announce({
      key: `guided_prep:${exercise.id}:${Date.now()}`, category: 'workout', priority: 'high',
      text: narration, clipId, allowSystemTtsFallback: true,
      maxAgeMs: 3500, fallbackBeep: cfg.mode === 'off' ? undefined : 'tick',
    }, cfg);
  }, [followAlong, activeQueue, activeQueueItem, exercise, flowBlocked, firstSet, rested, prepUntil]);

  useEffect(() => {
    if (prepUntil === null || flowBlocked || !activeQueue || activeQueue.stage !== 'main') return;
    let last = -1;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const seconds = Math.max(0, Math.ceil((prepUntil - Date.now()) / 1000));
      setPrepSeconds(seconds);
      if (seconds !== last && seconds > 0 && seconds <= 3 && !voiceCoach.isSpeaking()) {
        const cfg = voiceConfigRef.current;
        voiceCoach.announce({
          key: `guided_tick:${prepUntil}:${seconds}`, category: 'countdown', priority: 'critical',
          text: buildVoiceScripts(cfg.language, cfg.tone).countdownNumber(seconds),
          clipId: getCountdownClipId(seconds) ?? undefined, maxAgeMs: 850,
          fallbackBeep: cfg.mode !== 'off' && cfg.timersEnabled !== false ? 'tick' : undefined,
        }, cfg);
      }
      last = seconds;
      if (seconds === 0) {
        window.clearInterval(id);
        beforeFirst.current = activeQueue.sessionId;
        flowClock.current.start(true);
      }
    }, 120);
    return () => clearInterval(id);
  }, [prepUntil, flowBlocked, activeQueue?.stage, activeQueue?.sessionId]);

  voiceHandlerRef.current = (action: VoiceCommandAction) => {
    if (action==='repeat') return handleRepeatInstructions();
    if (action==='skipRest') return stopRest(v=>v+1);
    if (action==='next' && !followAlong && activeQueue && !isWalkBackRunning && !updateGuard.isFinalizingRecording) {
      if(activeQueue.currentIndex+1<activeQueue.items.length) setQueueIndex(activeQueue.currentIndex+1);
      return;
    }
    if (action === 'start') {
      if (!followAlong) handleStartSet();
    } else if (action === 'pause') {
      handlePauseSet();
    } else if (action === 'resume') {
      handleResumeSet();
    } else if (action === 'stop') {
      if (timedPilot) pauseFlow();
      else void handleFinishSet();
    } else if (action === 'save') {
      void handleVoiceSavePendingSet();
    }
  };

  useEffect(() => {
    const ctrl = new VoiceCommandController({
      getContext: () => voiceCtxRef.current,
      shouldIgnore: () => {
        if (voiceCoach.isSpeaking()) {
          speechGraceUntilRef.current = Date.now() + 700;
          return true;
        }
        return Date.now() < speechGraceUntilRef.current;
      },
      onCommand: (action) => voiceHandlerRef.current(action),
      onStatusChange: (status) => {
        setVoiceCmdStatus(status);
        if (!status.listening && status.error) {
          setVoiceCmdEnabled(false);
        }
      },
    });
    voiceCtrlRef.current = ctrl;
    return () => {
      ctrl.stop();
      voiceCtrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    voiceCtrlRef.current?.setLanguage(state.settings.voiceLanguage);
  }, [state.settings.voiceLanguage]);

  const handleToggleVoiceCommands = () => {
    const ctrl = voiceCtrlRef.current;
    if (!ctrl) return;
    if (voiceCmdEnabled) {
      ctrl.stop();
      setVoiceCmdEnabled(false);
      return;
    }
    if (!isVoiceCommandSupported()) {
      setVoiceCmdStatus({
        listening: false,
        error: 'Hands-free voice commands are not supported in this browser.',
      });
      return;
    }
    const res = ctrl.start(state.settings.voiceLanguage);
    setVoiceCmdEnabled(res.ok);
  };

  const handleQuickManualLog = () => {
    if (followAlong || updateGuard.isFinalizingRecording || interruptedDraft) return;
    finishRest();
    openPendingSet({
      clientToken: crypto.randomUUID(),
      exerciseId: exercise.id,
      enteredWeightRaw: weightInput,
      reps: manualReps,
      trackingMode: 'manual_reps_weight',
      setType: activeQueue?.stage === 'warmup' ? 'warmup' : 'working',
      sessionId: activeQueue?.sessionId ?? activeSessionIdRef.current,
    }, buildSessionDraft('completed'));
  };

  const handleSaveCurrentWeight = () => {
    const parsed = parseDecimalWeight(weightInput, exercise.loadMode);
    if (!parsed.ok) {
      setBanner({ kind: 'error', text: parsed.error });
      return;
    }
    const res = saveQuickWeight(parsed.valueKg);
    if (res.ok) {
      setWeightInput(parsed.valueKg.toFixed(2));
      setBanner({ kind: 'success', text: `Saved ${parsed.valueKg.toFixed(2)} kg to quick-pick chips.` });
    }
  };

  const walkBackSec = walkBackTimer?.status === 'running' ? Math.ceil(walkBackTimer.remainingMs / 1000) : null;

  const handleStartCircuit = (workout: GeneratedCircuitWorkout, cameraEnabled: boolean) => {
    if (
      interruptedDraft ||
      isSetRunning ||
      pendingSet !== null ||
      walkBackTimer?.status === 'running'
    ) {
      return;
    }
    voiceCoach.unlock();
    void warmUpEssentialVoiceClips();
    prefetchAnatomyGuides([
      ...workout.warmUp.map((s) => s.id),
      ...workout.queueItems.map((i) => i.exercise.id),
      ...workout.cooldown.map((s) => s.id),
    ]);
    if (!cameraEnabled) {
      prefetchVideoGuides([
        ...workout.warmUp.map((s) => s.id),
        ...workout.queueItems.map((i) => i.exercise.id),
        ...workout.cooldown.map((s) => s.id),
      ]);
    }
    startWorkoutQueue({
      followAlong: false,
      circuitMode: true,
      cameraEnabled,
      dateKey: todayDateKey(),
      focusLabel: workout.title,
      items: workout.queueItems,
      warmUp: workout.warmUp,
      cooldown: workout.cooldown,
      waterBreakAfterIndex: workout.waterBreakAfterIndex,
      blockLabelsByIndex: workout.blockLabelsByIndex,
      cameraZonesByIndex: workout.cameraZonesByIndex,
      initialStage: workout.warmUp.length > 0 ? 'warmup' : 'main',
    });
    if (cameraEnabled && !cameraActive && !cameraOpening.current) {
      void handleToggleCamera();
    }
  };

  const circuitCamera = {
    active: cameraActive,
    opening: openingCamera,
    ready: poseStatus.modelState === 'ready',
    repCount: liveHud.repCount,
    trackingOk: liveHud.trackingOk,
    statusMessage: liveHud.statusMessage,
    error: cameraError,
    toggle: () => {
      void handleToggleCamera();
    },
    startTracking: () => {
      trackerRef.current = createMovementTrackerState(exerciseRef.current.formTrackKind ?? 'squat');
      pilotCameraWholeInterval.current = cameraActive && poseStatus.modelState === 'ready';
      pilotCoverage.current = { started: performance.now(), last: 0, valid: 0, total: 0, gap: false };
      isSetRunningRef.current = true;
      isSetPausedRef.current = false;
    },
    stopTracking: () => {
      isSetRunningRef.current = false;
      isSetPausedRef.current = false;
      return summarizeMovementSet(trackerRef.current);
    },
    wholeIntervalReliable: () => {
      const c = pilotCoverage.current;
      return pilotCameraWholeInterval.current && !c.gap && c.total >= 10 && c.valid / c.total >= 0.7;
    },
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 overflow-x-clip px-3 pb-24 pt-3">
      {!circuitMode && lastBanner && (!timedPilot || lastBanner.kind !== 'success' || activeQueue?.stage === 'done') && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            lastBanner.kind === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-100'
              : lastBanner.kind === 'warning'
                ? 'border-amber-500/35 bg-amber-500/15 text-amber-100'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-100'
          }`}
        >
          <span>{lastBanner.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setBanner(null)}
            className="p-1 text-current opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Live Voice Coach Caption / Text Fallback Pill */}
      {coachCaption && (
        <div
          role="status"
          aria-live="polite"
          data-testid="voice-coach-caption"
          className="flex items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Volume2 className="h-4 w-4 shrink-0 text-cyan-400" />
            <span className="truncate">{coachCaption.text}</span>
          </div>
          {coachCaption.usedFallback && (
            <span className="shrink-0 rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-amber-300">
              Text/Beep
            </span>
          )}
        </div>
      )}

      {/* Dedicated Non-Blocking Circuit Mode Player */}
      {circuitMode && activeQueue ? (
        <div className="space-y-3">
          <CircuitPlayer
            visible={visible}
            queue={activeQueue}
            allLogs={state.workoutLogs}
            allExercises={allExercises}
            lastUsedWeightsKg={state.lastUsedWeightsKg}
            voiceConfig={voiceConfig}
            camera={circuitCamera}
            onSetQueueStage={setQueueStage}
            onSetRoutineStepIndex={setRoutineStepIndex}
            onSetCameraEnabled={setQueueCameraEnabled}
            onCommitInterval={commitCircuitIntervalLog}
            onSaveEditedReps={(setId, reps, weightKg) => {
              editLoggedSet(setId, weightKg, reps);
            }}
            onLogCooldownRecovery={(durationSec) => {
              logRecoverySession('cooldown', durationSec);
            }}
            onActiveStateChange={(active) => setGuardFlag({ isSetActive: active })}
            onExit={() => {
              isSetRunningRef.current = false;
              isSetPausedRef.current = false;
              if (cameraActive) {
                engineRef.current?.stopCamera();
                setCameraActive(false);
              }
              setGuardFlag({ isSetActive: false });
              clearWorkoutQueue();
            }}
            onOpenProgress={() => {
              isSetRunningRef.current = false;
              isSetPausedRef.current = false;
              if (cameraActive) {
                engineRef.current?.stopCamera();
                setCameraActive(false);
              }
              setGuardFlag({ isSetActive: false });
              clearWorkoutQueue();
              onOpenProgress?.();
            }}
          />
          {activeQueue.cameraEnabled && activeQueue.stage !== 'done' && (
            <div className={cameraActive ? 'relative aspect-video max-w-sm overflow-hidden rounded-xl bg-black' : 'relative h-px overflow-hidden'}>
              <video ref={videoRef} data-testid="tracking-camera-video" className="pointer-events-none absolute h-px w-px opacity-0" playsInline muted />
              <canvas ref={canvasRef} className="h-full w-full object-contain" />
            </div>
          )}
        </div>
      ) : (
        <>
      {!activeQueue && !isSetRunning && !pendingSet && !focusMode && (
        <CircuitStartCard
          plan={state.plan}
          logs={state.workoutLogs}
          referenceDateKey={todayDateKey()}
          disabled={!!interruptedDraft}
          onStartCircuit={handleStartCircuit}
          onSaveCircuit={(preset) => {
            updatePlan((prev) => ({
              ...prev,
              savedCircuits: [preset, ...(prev.savedCircuits ?? [])].slice(0, 12),
            }));
            setBanner({ kind: 'success', text: `Saved favorite circuit: ${preset.title}` });
          }}
          onDeleteCircuit={(id) => {
            updatePlan((prev) => ({
              ...prev,
              savedCircuits: (prev.savedCircuits ?? []).filter((c) => c.id !== id),
            }));
          }}
        />
      )}

      {/* Guided Daily Workout Queue Banner (Auto-Populated from Plan Tab) */}
      {activeQueue && activeQueueItem ? (
        <div
          data-testid="active-queue-bar"
          className="space-y-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-emerald-200">{activeQueue.focusLabel}</p>
              <p className="font-mono text-[11px] text-emerald-100/80 tabular-nums">
                {activeQueue.stage === 'warmup'
                  ? `Stage 1/3: Dynamic Warm-Up (${activeQueue.warmUp.length} moves)`
                  : activeQueue.stage === 'cooldown'
                    ? `Stage 3/3: Cooldown Stretch (${activeQueue.cooldown.length} moves)`
                    : activeQueue.stage === 'done'
                      ? 'Workout & Cooldown Complete! Great job!'
                      : `Exercise ${activeQueue.currentIndex + 1}/${activeQueue.items.length}: ${activeQueueItem.exercise.name} · Set ${activeQueue.completedSetsByIndex[activeQueue.currentIndex] ?? 0}/${activeQueueItem.targetSets} ${timedPilot ? `· ${workSeconds}s timed` : `(target ${activeQueueItem.targetReps} reps)`}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {followAlong && activeQueue.stage !== 'done' && <button type="button" onClick={() => {
                if (flowPaused) {
                  voiceCoach.unlock();
                  setFlowPaused(false);
                  if (isSetPaused) handleResumeSet();
                } else pauseFlow();
              }} className="min-h-11 rounded-lg border border-white/20 px-3">
                {flowPaused ? 'Resume follow-along' : 'Pause follow-along'}
              </button>}
              {!followAlong && activeQueue.stage === 'main'  && (
                <>
                  <button
                    type="button"
                    disabled={activeQueue.currentIndex === 0}
                    onClick={() => setQueueIndex(activeQueue.currentIndex - 1)}
                    aria-label="Previous queued exercise"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#090D16] text-slate-200 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={activeQueue.currentIndex >= activeQueue.items.length - 1}
                    onClick={() => setQueueIndex(activeQueue.currentIndex + 1)}
                    aria-label="Next queued exercise"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#090D16] text-slate-200 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={!!pendingSet || updateGuard.isFinalizingRecording || skippingPilot || (followAlong && !timedPilot && isSetRunning)}
                onClick={() => { if(timedPilot) void abandonPilotStep(true); else { pauseFlow(); stopRest(v=>v+1); clearWorkoutQueue(); } }}
                aria-label="Exit workout queue"
                className="flex h-9 items-center rounded-lg border border-white/15 bg-[#090D16] px-2.5 text-[11px] text-slate-300"
              >
                Exit
              </button>
            </div>
          </div>

          {timedPilot && activeQueue.stage !== 'done' && <button type="button" disabled={openingCamera || skippingPilot || !!pendingSet}
            onClick={()=>void handleToggleCamera()} className="min-h-11 rounded-lg border border-teal-500/40 px-3 text-xs font-bold text-teal-100">
            {openingCamera ? 'Opening camera…' : cameraActive ? 'Turn camera off' : 'Optional: count reps with camera'}
          </button>}
          {/* 3-Stage Flow Pills: Warm-Up -> Main -> Cooldown */}
          {!timedPilot && <div className="grid grid-cols-3 gap-1.5">
            {activeQueue.warmUp.length > 0 && (
              <button
                type="button"
                disabled={followAlong}
                onClick={() => setQueueStage('warmup')}
                className={`min-h-[34px] rounded-lg px-2 text-[11px] font-semibold ${
                  activeQueue.stage === 'warmup'
                    ? 'bg-amber-500 text-[#090D16]'
                    : 'border border-white/10 bg-[#090D16] text-slate-300'
                }`}
              >
                1. Warm-Up
              </button>
            )}
            <button
              type="button"
              disabled={followAlong}
                onClick={() => setQueueStage('main')}
              className={`min-h-[34px] rounded-lg px-2 text-[11px] font-semibold ${
                activeQueue.stage === 'main'
                  ? 'bg-emerald-500 text-[#090D16]'
                  : 'border border-white/10 bg-[#090D16] text-slate-300'
              }`}
            >
              2. Main ({activeQueue.currentIndex + 1}/{activeQueue.items.length})
            </button>
            {activeQueue.cooldown.length > 0 && (
              <button
                type="button"
                disabled={followAlong}
                onClick={() => setQueueStage('cooldown')}
                className={`min-h-[34px] rounded-lg px-2 text-[11px] font-semibold ${
                  activeQueue.stage === 'cooldown'
                    ? 'bg-cyan-500 text-[#090D16]'
                    : 'border border-white/10 bg-[#090D16] text-slate-300'
                }`}
              >
                3. Cooldown
              </button>
            )}
          </div>}
        </div>
      ) : (
        /* Standalone Warm-Up / Cooldown Quick Launch Bar when not using a Plan Queue */
        !focusMode && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setStandaloneRoutine((prev) =>
                  prev?.kind === 'warmup' ? null : { kind: 'warmup', stepIndex: 0 },
                )
              }
              className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                standaloneRoutine?.kind === 'warmup'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-[#111827] text-slate-300 hover:border-amber-500/40'
              }`}
            >
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              {standaloneRoutine?.kind === 'warmup' ? 'Hide Warm-Up' : 'Quick Warm-Up'}
            </button>
            <button
              type="button"
              onClick={() =>
                setStandaloneRoutine((prev) =>
                  prev?.kind === 'cooldown' ? null : { kind: 'cooldown', stepIndex: 0 },
                )
              }
              className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                standaloneRoutine?.kind === 'cooldown'
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-white/10 bg-[#111827] text-slate-300 hover:border-cyan-500/40'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              {standaloneRoutine?.kind === 'cooldown' ? 'Hide Cooldown' : 'Quick Cooldown Stretch'}
            </button>
            {currentSessionSummary && (
              <button
                type="button"
                onClick={() => setShowSummaryDrawer((v) => !v)}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                  showSummaryDrawer
                    ? 'border-amber-400 bg-amber-500 text-[#090D16]'
                    : 'border-amber-500/40 bg-[#111827] text-amber-200 hover:border-amber-400'
                }`}
              >
                {showSummaryDrawer ? 'Hide Summary' : 'Workout Summary'}
              </button>
            )}
          </div>
        )
      )}

      {((activeQueue?.stage === 'done' && currentSessionSummary) ||
        (showSummaryDrawer && currentSessionSummary)) && (
        <WorkoutSummaryCard
          summary={currentSessionSummary}
          title={
            activeQueue?.stage === 'done'
              ? `Workout Complete · ${currentSessionSummary.focusLabel}`
              : `Today's Session Summary`
          }
          onClose={() => setShowSummaryDrawer(false)}
          onOpenProgress={onOpenProgress}
        />
      )}

      {!activeQueue&&<label className="flex min-h-11 items-center gap-2 text-xs text-teal-200"><input type="checkbox" checked={longStretch} disabled={!!standaloneRoutine} onChange={e=>setLongStretch(e.target.checked)}/>Extended stretching cooldown</label>}
      {/* Active Guided Warm-Up / Cooldown Runner Card (Queue or Standalone) */}
      {activeQueue && activeQueue.stage === 'warmup' && activeQueue.warmUp.length > 0 && (
        <RoutineRunnerCard
          kind="warmup"
          autoStart={followAlong}
          paused={flowPaused || !visible}
          onPause={pauseFlow}
          onResume={() => setFlowPaused(false)}
          camera={routineCamera}
          steps={activeQueue.warmUp}
          stepIndex={activeQueue.routineStepIndex}
          voiceConfig={voiceConfig}
          onStepIndexChange={setRoutineStepIndex}
          onCompleteStage={() => {
            setQueueStage('main');
            setBanner({ kind: 'success', text: 'Warm-up complete! Ready for Exercise #1.' });
          }}
          onRunningChange={handleRoutineRunningChange}
        />
      )}

      {activeQueue && activeQueue.stage === 'cooldown' && activeQueue.cooldown.length > 0 && (
        <RoutineRunnerCard
          kind="cooldown"
          autoStart={followAlong}
          paused={flowPaused || !visible}
          onPause={pauseFlow}
          onResume={() => setFlowPaused(false)}
          camera={routineCamera}
          steps={activeQueue.cooldown}
          stepIndex={activeQueue.routineStepIndex}
          voiceConfig={voiceConfig}
          onStepIndexChange={setRoutineStepIndex}
          onCompleteStage={() => {
            setQueueStage('done');
            const totalCooldownSec = activeQueue.cooldown.reduce(
              (sum, step) => sum + (step.durationSec ?? 30),
              0,
            );
            logRecoverySession('cooldown', totalCooldownSec);
            setBanner({ kind: 'success', text: 'Cooldown complete! Awesome training session today (+15 XP).' });
          }}
          onRunningChange={handleRoutineRunningChange}
        />
      )}

      {!activeQueue && standaloneRoutine && (
        <RoutineRunnerCard
          kind={standaloneRoutine.kind}
          camera={routineCamera}
          steps={pickWarmupAndCooldown(exerciseFocus(exercise),rotation,longStretch)[standaloneRoutine.kind==='warmup'?'warmUp':'cooldown']}
          stepIndex={standaloneRoutine.stepIndex}
          voiceConfig={voiceConfig}
          onStepIndexChange={(idx) =>
            setStandaloneRoutine((prev) => (prev ? { ...prev, stepIndex: idx } : prev))
          }
          onCompleteStage={() => {
            const doneKind = standaloneRoutine.kind;
            if(doneKind==='cooldown') {
              updateSettings({cooldownRotation:rotation+1});
              logRecoverySession('cooldown');
            }
            setStandaloneRoutine(null);
            setBanner({
              kind: 'success',
              text: doneKind === 'warmup' ? 'Warm-up done! Ready to lift.' : 'Cooldown stretch complete (+15 XP)!',
            });
          }}
          onRunningChange={handleRoutineRunningChange}
        />
      )}

      {/* Pending Set Confirmation Bar (Protected from PWA reload updates) */}
      {pendingSet && (
        <ConfirmSetBar
          exercise={allExercises.find((e) => e.id === pendingSet.exerciseId) ?? exercise}
          onSaved={({ isNewPR }) => afterSave(isNewPR)}
        />
      )}

      {timedPilot ? <section className="space-y-2" data-testid="timed-pilot-player">
        <WorkoutTimerBar defaultRestSeconds={state.settings.defaultRestSeconds} voiceConfig={voiceConfig} skipRest={skipRest}
          externalRestTrigger={restTrigger} compactHidden guided onGuidedRestEnd={setEndedRest} onGuidedRestCancel={pauseFlow} onRunningChange={handleTimerRunningChange} />
        {activeQueue?.stage === 'main' && <div data-testid="follow-along-state" className="rounded-2xl border border-teal-400/40 bg-[#111827] p-3 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-teal-300">{pendingSet ? 'Saving interval' : flowPaused ? 'Paused' : prepUntil !== null ? 'Get ready' : isSetRunning ? 'Work' : 'Up next'}</p>
          <p className="mt-1 text-xl font-bold text-white">{exercise.name}</p>
          <span className="block font-mono text-6xl font-black tabular-nums text-teal-200">{prepUntil !== null ? prepSeconds : workLeft !== null ? workLeft : workSeconds ?? 0}<span className="text-2xl">s</span></span>
          {!isSetRunning && prepUntil === null && <p className="text-xs text-slate-400">Next work interval</p>}
          <div className="mt-2 h-[clamp(150px,27vh,310px)] rounded-xl bg-slate-950">
            <AnatomyGuide key={exercise.id} id={exercise.id} title={exercise.name} active={visible && !flowPaused && !isSetPaused}
              fallback={<StickFigure id={exercise.id} title={exercise.name} active={!flowPaused}/>} />
          </div>
          <p className="mt-2 text-sm text-slate-200">{exercise.cues[0]}</p>
          <p className="mt-2 text-xs text-slate-400">{cameraActive && exercise.formScoringEnabled && state.settings.performanceMode !== 'mirror_only'
            ? `Camera estimate: ${isSetRunning ? liveHud.repCount : 0} reps · ${liveHud.statusMessage}` : 'Time only · reps optional'}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={!!pendingSet || skippingPilot || (!isSetRunning && prepUntil === null)} onClick={()=>void abandonPilotStep(false)}
              className="min-h-11 flex-1 rounded-lg border border-white/20 px-3 text-sm font-bold text-slate-200 disabled:opacity-40">Skip exercise</button>
            {nextReady && restTrigger && endedRest !== restTrigger.id && <button type="button" onClick={()=>stopRest(v=>v+1)} className="min-h-11 flex-1 rounded-lg border border-white/20 px-3 text-sm">Skip rest</button>}
          </div>
        </div>}
        <div className={activeQueue?.stage === 'done' ? 'hidden' : 'rounded-2xl border border-white/10 bg-[#111827] p-2'}>
          <span className="text-xs text-slate-400">Optional camera · all on-device, no video recording</span>
          <div className={cameraActive && !routineCamera.active ? 'relative mt-2 aspect-video max-w-sm overflow-hidden rounded-xl bg-black' : 'relative h-px overflow-hidden'}>
            <video ref={videoRef} data-testid="tracking-camera-video" className="pointer-events-none absolute h-px w-px opacity-0" playsInline muted />
            <canvas ref={canvasRef} className="h-full w-full object-contain" />
          </div>
          {cameraActive && activeQueue?.stage === 'main' && <p className="mt-2 text-xs text-slate-300">{exercise.cameraAngleHint} · {poseStatus.modelState === 'ready' ? liveHud.statusMessage : 'Preparing local pose tracking…'}</p>}
          {cameraError && <p className="mt-2 text-xs text-amber-300">{cameraError} · Time-based workout continues.</p>}
        </div>
      </section> : <div className={focusMode ? 'arena-focus' : 'arena-split'}>
        {/* TOP / LEFT PANEL: Guide, Load Logger & Timers */}
        <section className="min-w-0 space-y-3">
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
            {followAlong && activeQueue?.stage === 'main' && (prepUntil !== null || workLeft !== null || isSetRunning) &&
              <div data-testid="follow-along-state" className="mb-3 rounded-xl border border-teal-400/45 bg-teal-950 p-3 text-teal-100">
                <p className="text-xs font-bold uppercase">{prepUntil !== null ? 'Get ready' : isSetPaused ? 'Paused' : 'Work'}</p>
                <p className="text-lg font-bold">{exercise.name} {prepUntil !== null ? `· ${prepSeconds}s` : workLeft !== null ? `· ${workLeft}s` : ''}</p>
                <p className="text-sm">{exercise.cues[0]}</p>
                {isSetRunning && <button type="button" className="mt-2 min-h-11 rounded-lg border border-white/30 px-3"
                  onClick={() => void handleFinishSet()}>Finish set</button>}
                {isSetRunning && workLeft === null && (!cameraActive || !exercise.formScoringEnabled || state.settings.performanceMode === 'mirror_only') &&
                  <label className="mt-2 flex items-center gap-2 text-sm">Actual reps
                    <input aria-label="Actual reps" inputMode="numeric" value={actualReps}
                      onChange={e => setActualReps(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                      placeholder="Enter after your set" className="min-h-11 w-40 rounded-lg bg-slate-900 px-2" />
                  </label>}
              </div>}
            {followAlong && activeQueue?.stage === 'main' && !isSetRunning && !pendingSet && prepUntil === null && rested === false && nextReady && <p className="mb-3 text-sm text-teal-100">Up next: {exercise.name}</p>}
            {followAlong && activeQueue?.stage === 'main' && nextReady && !pendingSet && restTrigger && endedRest !== restTrigger.id && <button type="button" onClick={() => stopRest(v=>v+1)}
              className="mb-2 min-h-11 rounded-lg border border-white/30 px-3 text-sm">Skip rest</button>}
            {!followAlong&&nextReady&&!pendingSet&&activeQueue?.stage!=='done'&&activeQueue?.stage!=='cooldown'&&<p className="mb-2 text-sm font-semibold text-teal-200">Next up · {exercise.name} · Start when ready</p>}
            {exercise.formScoringEnabled&&<label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={!!state.settings.autoCompleteAtTargetReps} onChange={e=>updateSettings({autoCompleteAtTargetReps:e.target.checked})}/>Auto-finish at {manualReps} tracked reps</label>}
            <Library action="Train this exercise" disabled={isSetRunning || !!pendingSet || isWalkBackRunning || !!activeQueue} choose={setSelectedExerciseId}/>
            {/* Exercise Selector + Focus Toggle */}
            <div className="mb-2.5 flex min-w-0 items-center justify-between gap-2">
              <select
                aria-label="Select exercise"
                value={exercise.id}
                onChange={(e) => setSelectedExerciseId(e.target.value)}
                disabled={isSetRunning || pendingSet !== null || !!activeQueue}
                className="min-h-[44px] min-w-0 flex-1 truncate rounded-xl border border-white/15 bg-[#090D16] px-3 text-sm font-semibold text-slate-100 disabled:opacity-50"
              >
                {allExercises.filter(ex=>!ex.library || ex.id===exercise.id).map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name} {ex.formScoringEnabled ? '· Pose AI' : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setFocusMode((v) => !v)}
                aria-label={focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-[#1E293B] px-3 text-xs font-semibold text-slate-100"
              >
                {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                <span>{focusMode ? 'Split' : 'Focus'}</span>
              </button>
            </div>

            {/* Guide & Badges (Compact in Focus Mode) */}
            {!focusMode && (
              exercise.library ? <div className="space-y-2 text-sm"><h3 className="font-bold capitalize text-teal-200">{exercise.name}</h3>
                <p>{exercise.library.target} · {exercise.library.equipment} · Manual tracking</p>
                <MuscleMap exercise={exercise}/>
                <div ref={setGuideSlot}/>
                <ol className="list-decimal space-y-1 pl-5 text-slate-300">{exercise.cues.map((s,i)=><li key={i}>{s}</li>)}</ol></div> :
              <div className="mb-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-md bg-white/10 px-2 py-0.5 font-semibold uppercase text-slate-200">
                      {exercise.category}
                    </span>
                    <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-medium text-cyan-300">
                      Camera: {exercise.cameraAngleHint}
                    </span>
                    {exercise.formScoringEnabled ? (
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
                        Pose AI Active
                      </span>
                    ) : (
                      <span className="rounded-md bg-slate-700/60 px-2 py-0.5 text-slate-300">
                        Live Skeleton + Manual Log
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {hasMotion && !cameraActive && <div className="flex rounded-lg border border-white/10 bg-[#090D16] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setGuideView('photo')}
                        className={`flex items-center gap-1 rounded-md px-2 py-1 font-semibold ${
                          guideView === 'photo' ? 'bg-[#1E293B] text-white' : 'text-slate-400'
                        }`}
                      >
                        <ImageIcon className="h-3 w-3" />
                        Start Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => setGuideView('motion')}
                        className={`rounded-md px-2 py-1 font-semibold ${
                          guideView === 'motion' ? 'bg-[#1E293B] text-white' : 'text-slate-400'
                        }`}
                      >
                        {hasAnatomyGuide(exercise.id) ? '3D Coach' : 'Motion Loop'}
                      </button>
                    </div>}
                    <button
                      type="button"
                      onClick={handleRepeatInstructions}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Repeat Instructions
                    </button>
                  </div>
                </div>

                {(!hasMotion || cameraActive || guideView === 'photo') ? (
                  <figure className="overflow-hidden rounded-xl border border-white/10 bg-[#090D16]">
                    <img
                      src={`${import.meta.env.BASE_URL}${exercise.startPhotoPath}`}
                      alt={`${exercise.name} start position`}
                      className="aspect-video max-h-48 w-full object-cover"
                    />
                    <figcaption className="border-t border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300">
                      <strong className="text-amber-300">Start Position:</strong> {exercise.startPhotoCaption}
                    </figcaption>
                  </figure>
                ) : (
                  <div ref={setGuideSlot}/>
                )}

                <MuscleMap exercise={exercise}/>
                <ul className="space-y-1 text-xs text-slate-300">
                  {exercise.cues.map((cue) => (
                    <li key={cue} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>{cue}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 2-Decimal Weight Input & Saved Quick-Pick Chips */}
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#090D16] p-2.5">
              <div className="flex min-w-0 items-end gap-2">
                <label className="min-w-0 flex-1 space-y-1">
                  <span className="block text-[11px] text-slate-400">
                    Weight ({exercise.loadMode === 'db_per_hand' ? 'kg / hand' : exercise.loadMode === 'bw_tiered' ? '-kg assisted / 0 BW / +kg' : 'kg total'})
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Weight input kg"
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    placeholder="0.00"
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#111827] px-3 font-mono text-base font-bold text-slate-100 tabular-nums"
                  />
                </label>

                <label className="w-20 space-y-1">
                  <span className="block text-[11px] text-slate-400">Reps</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Target reps"
                    value={manualRepsDraft}
                    onChange={(e) => setManualRepsDraft(e.target.value.replace(/[^\d]/g, ''))}
                    onBlur={() => setManualRepsDraft(String(Math.max(1, Number.parseInt(manualRepsDraft, 10) || 1)))}
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#111827] text-center font-mono text-base font-bold text-slate-100 tabular-nums"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleSaveCurrentWeight}
                  title="Save current weight to quick-pick chips"
                  aria-label="Save weight"
                  className="flex h-[44px] items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                >
                  <BookmarkPlus className="h-4 w-4" />
                  <span className="hidden sm:inline">Save</span>
                </button>
              </div>

              {/* Saved Weight Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWeightInput('0.00')}
                  className={`min-h-[34px] rounded-lg border px-2.5 font-mono text-xs tabular-nums ${
                    weightInput === '0.00'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-[#111827] text-slate-300'
                  }`}
                >
                  BW
                </button>
                {state.savedWeightsKg.map((w) => {
                  const formatted = w.toFixed(2);
                  return (
                    <span key={formatted} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setWeightInput(formatted)}
                        className={`min-h-[34px] rounded-lg border px-2.5 font-mono text-xs tabular-nums ${
                          weightInput === formatted
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-[#111827] text-slate-300'
                        }`}
                      >
                        {formatted} kg
                      </button>
                      {manageWeights && (
                        <button
                          type="button"
                          aria-label={`Remove saved weight ${formatted}`}
                          onClick={() => deleteQuickWeight(w)}
                          className="ml-0.5 rounded bg-rose-500/20 p-1 text-rose-300"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setManageWeights((m) => !m)}
                  className="ml-auto text-[11px] text-slate-400 underline hover:text-slate-200"
                >
                  {manageWeights ? 'Done' : 'Edit chips'}
                </button>
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                <span className="font-mono tabular-nums">
                  {(() => {
                    const p = parseDecimalWeight(weightInput, exercise.loadMode);
                    return p.ok ? formatWeightKg(p.valueKg, exercise.loadMode) : p.error;
                  })()}
                </span>
                <button
                  type="button"
                  onClick={handleQuickManualLog}
                  disabled={followAlong || !!interruptedDraft || isSetRunning || pendingSet !== null || walkBackSec !== null}
                  className="min-h-[40px] rounded-lg bg-[#1E293B] px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                >
                  Quick Manual Log
                </button>
              </div>
            </div>
          </div>

          <WorkoutTimerBar
            defaultRestSeconds={state.settings.defaultRestSeconds}
            voiceConfig={voiceConfig}
            skipRest={skipRest}
            externalRestTrigger={restTrigger}
            externalIntervalPreset={intervalPreset}
            compactHidden={focusMode}
            guided={followAlong}
            onGuidedRestEnd={setEndedRest}
            onGuidedRestCancel={pauseFlow}
            onRunningChange={handleTimerRunningChange}
          />
        </section>

        {/* BOTTOM / RIGHT PANEL: Live Camera, Worker MediaPipe Pose & Composited Vault Rec */}
        <section className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#111827] p-3">
          {/* Camera Controls Header */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isSetRunning || isRecordingClip || walkBackSec !== null}
                onClick={() => void handleToggleCamera()}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-40 ${
                  cameraActive
                    ? 'border border-rose-500/40 bg-rose-500/15 text-rose-200'
                    : 'bg-amber-500 text-[#090D16]'
                }`}
              >
                {cameraActive ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                {cameraActive ? 'Stop Cam' : 'Start Camera'}
              </button>

              {cameraActive && (
                <button
                  type="button"
                  disabled={isSetRunning || isRecordingClip || walkBackSec !== null}
                  onClick={() => void handleToggleCamera(facingMode === 'user' ? 'environment' : 'user')}
                  aria-label="Switch front and rear camera"
                  className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/15 bg-[#1E293B] px-2.5 text-xs text-slate-200 disabled:opacity-40"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {facingMode === 'user' ? 'Front' : 'Rear'}
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleVoiceCommands}
                aria-label={voiceCmdEnabled ? 'Disable Voice Commands' : 'Enable Voice Commands'}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold ${
                  voiceCmdEnabled
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/15 bg-[#1E293B] text-slate-200'
                }`}
              >
                {voiceCmdEnabled ? <Mic className="h-3.5 w-3.5 text-emerald-400" /> : <MicOff className="h-3.5 w-3.5 text-slate-400" />}
                <span>{voiceCmdEnabled ? 'Voice On' : 'Voice Cmd'}</span>
              </button>
            </div>

            <div className="flex rounded-lg border border-white/10 bg-[#090D16] p-0.5 text-[11px]">
              <button
                type="button"
                disabled={isSetRunning || walkBackSec !== null}
                onClick={() => setCameraMode('mirror')}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  cameraMode === 'mirror' ? 'bg-[#1E293B] text-white' : 'text-slate-400'
                }`}
              >
                Live Mirror (0 MB)
              </button>
              <button
                type="button"
                disabled={isSetRunning || walkBackSec !== null}
                onClick={() => setCameraMode('vault_rec')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                  cameraMode === 'vault_rec' ? 'bg-rose-500/25 text-rose-200' : 'text-slate-400'
                }`}
              >
                <Video className="h-3 w-3" />
                Vault Rec
              </button>
            </div>
          </div>

          {/* Camera Viewport */}
          <div
            className={`relative overflow-hidden rounded-xl border border-white/10 bg-[#090D16] ${
              focusMode ? 'min-h-[60vh]' : 'aspect-[3/4] min-h-[340px] sm:aspect-auto sm:min-h-[360px] flex-1'
            }`}
          >
            {/* Avoid display:none so mobile browsers never pause video decoding */}
            <video
              ref={videoRef}
              data-testid="tracking-camera-video"
              className="pointer-events-none absolute h-px w-px opacity-0"
              playsInline
              muted
            />
            <canvas ref={canvasRef} className="h-full w-full object-cover" />

            {routineCamera.active && <div className="absolute inset-0 grid place-items-center bg-slate-950 p-4 text-center text-sm text-teal-200">
              Live camera is in the routine above
            </div>}
            {hasMotion && !routineVisible && <MotionAnimator key={exercise.id} exerciseId={exercise.id} title={exercise.name} clip={clip} camera={cameraActive} slot={guideSlot}
              visible={visible && !routineVisible && activeQueue?.stage !== 'done'} countdown={walkBackSec !== null} focus={focusMode} controls={controls}/>}
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center">
                <Camera className="mb-2 h-8 w-8 text-slate-500" />
                <p className="text-sm font-semibold text-slate-200">On-Device Squat Pose Coach</p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">
                  Start camera for offline skeleton tracking ({exercise.cameraAngleHint}), or use Quick Manual Log anytime without camera.
                </p>
                {cameraError && (
                  <p className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                    {cameraError}
                  </p>
                )}
              </div>
            )}

            {/* Walk-Back Countdown Overlay */}
            {walkBackSec !== null && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 backdrop-blur-xs">
                <span className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Step Back Into Side View
                </span>
                <span className="font-mono text-7xl font-black text-white tabular-nums">
                  {walkBackSec}
                </span>
              </div>
            )}

            {/* Giant Distance-Readable HUD Overlay in Focus Mode */}
            {cameraActive && focusMode && !routineCamera.active && (
              <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-end justify-between">
                <div className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 backdrop-blur-sm">
                  <span className="block text-[10px] uppercase text-slate-400">Reps</span>
                  <span className="font-mono text-4xl font-black text-emerald-400 tabular-nums">
                    {liveHud.repCount}
                  </span>
                </div>
                <div className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-right backdrop-blur-sm">
                  <span className="block text-[10px] uppercase text-slate-400">Knee / Lean</span>
                  <span className="font-mono text-xl font-bold text-slate-100 tabular-nums">
                    {liveHud.kneeAngleDeg ?? '--'}° / {liveHud.torsoLeanDeg ?? '--'}°
                  </span>
                </div>
              </div>
            )}
          </div>

          <div ref={setControls}/>
          {/* Model Status & Live Tracking Message */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className={liveHud.trackingOk ? 'text-emerald-300' : 'text-amber-300'}>
              {poseStatus.modelState === 'error'
                ? `Pose AI error: ${poseStatus.error ?? 'Failed to load local model'}`
                : cameraActive
                  ? liveHud.statusMessage
                  : 'Local MediaPipe assets bundled offline'}
            </span>
            <span className="font-mono">
              AI: {poseStatus.modelState}
              {poseStatus.workerMode !== 'none' ? ` (${poseStatus.workerMode}/${poseStatus.delegate ?? 'CPU'})` : ''}
            </span>
          </div>

          {(voiceCmdEnabled || voiceCmdStatus.error) && (
            <div
              data-testid="voice-cmd-status"
              className={`mt-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                voiceCmdStatus.error
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              {voiceCmdStatus.error ? (
                <span>{voiceCmdStatus.error}</span>
              ) : (
                <span>
                  Listening ({state.settings.voiceLanguage === 'id-ID' ? 'ID' : 'EN'}): say{' '}
                  <strong>
                    {pendingSet
                      ? '"Save"'
                      : !isSetRunning
                        ? '"Start"'
                        : isSetPaused
                          ? '"Resume" or "Stop"'
                          : '"Pause" or "Stop"'}
                  </strong>
                  {voiceCmdStatus.lastHeard ? ` · Last: ${voiceCmdStatus.lastHeard}` : ''}
                </span>
              )}
            </div>
          )}

          {/* Unified Start Set / Pause / Finish Set CTA */}
          <div className="mt-2.5 flex flex-wrap gap-2">
            {!isSetRunning && walkBackSec === null ? (
              <button
                type="button"
                disabled={!!interruptedDraft || pendingSet !== null || followAlong}
                onClick={() => handleStartSet()}
                data-guided={followAlong || undefined}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-[#090D16] hover:bg-emerald-400 disabled:opacity-40"
              >
                <Play className="h-4 w-4" />
                {followAlong ? 'Follow-along controls the start' : `Start Set ${cameraMode === 'vault_rec' && cameraActive ? '(+ Vault Rec)' : ''}`}
              </button>
            ) : (
              <>
                {isSetRunning && (
                  <button
                    type="button"
                    onClick={isSetPaused ? handleResumeSet : handlePauseSet}
                    className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold ${
                      isSetPaused
                        ? 'bg-amber-500 text-[#090D16] hover:bg-amber-400'
                        : 'border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    }`}
                  >
                    {isSetPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {isSetPaused ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (walkBackSec !== null) {
                      voiceCoach.cancelAll();
                      walkBackRef.current = null;
                      setWalkBackTimer(null);
                    } else {
                      void handleFinishSet();
                    }
                  }}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white hover:bg-rose-400"
                >
                  <Square className="h-4 w-4" />
                  {walkBackSec !== null ? 'Cancel Countdown' : followAlong && (actualReps || workLeft !== null) ? 'Finish & Save Set' : 'Finish Set & Review'}
                </button>
              </>
            )}
          </div>
        </section>
      </div>}
        </>
      )}
    </div>
  );
}
