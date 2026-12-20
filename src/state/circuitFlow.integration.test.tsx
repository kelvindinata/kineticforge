import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clearDataDBForTest } from '../adapters/dataDB';
import { flushMigrationLockForTest } from '../adapters/storageMigration';
import { clearAllVaultClipsForTest } from '../adapters/vaultDB';
import { AppStoreProvider, todayDateKey, useAppStore } from './useAppStore';
import { TrainArena } from '../components/train/TrainArena';
import { getExerciseById } from '../data/exercises';
import type { WorkoutSetLog } from '../types/domain';
import { CircuitPlayer } from '../components/train/CircuitPlayer';

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  }),
}));

function LogsProbe({ onLogs }: { onLogs: (logs: WorkoutSetLog[]) => void }) {
  const { state } = useAppStore();
  onLogs(state.workoutLogs);
  return null;
}

function MiniCircuitHarness({
  waterBreakAfterIndex = 0,
  onLogs,
}: {
  waterBreakAfterIndex?: number | null;
  onLogs: (logs: WorkoutSetLog[]) => void;
}) {
  const {
    state,
    activeQueue,
    startWorkoutQueue,
    commitCircuitIntervalLog,
    editLoggedSet,
    setQueueStage,
    setQueueCameraEnabled,
    setRoutineStepIndex,
    clearWorkoutQueue,
  } = useAppStore();
  const squat = getExerciseById('bodyweight_squat')!;
  const pushup = getExerciseById('pushup')!;

  return (
    <div>
      <LogsProbe onLogs={onLogs} />
      {!activeQueue && (
        <button
          type="button"
          onClick={() =>
            startWorkoutQueue({
              followAlong: false,
              circuitMode: true,
              cameraEnabled: false,
              dateKey: todayDateKey(),
              focusLabel: 'Test Circuit',
              waterBreakAfterIndex,
              blockLabelsByIndex: ['Circuit 1 · Standing', 'Circuit 2 · Floor'],
              cameraZonesByIndex: ['standing', 'floor'],
              items: [
                {
                  originalId: squat.id,
                  exercise: squat,
                  targetSets: 1,
                  targetReps: 0,
                  workSeconds: 2,
                  restSeconds: 2,
                  swappedReason: null,
                  progressionTip: null,
                },
                {
                  originalId: pushup.id,
                  exercise: pushup,
                  targetSets: 1,
                  targetReps: 0,
                  workSeconds: 2,
                  restSeconds: 2,
                  swappedReason: null,
                  progressionTip: null,
                },
              ],
              warmUp: [],
              cooldown: [],
              initialStage: 'main',
            })
          }
        >
          Launch Mini Circuit
        </button>
      )}
      {activeQueue && (
        <CircuitPlayer
          visible
          queue={activeQueue}
          allLogs={state.workoutLogs}
          allExercises={[squat, pushup]}
          lastUsedWeightsKg={state.lastUsedWeightsKg}
          voiceConfig={{
            mode: 'off',
            language: 'en-US',
            tone: 'upbeat',
            voiceUri: null,
            rate: 1,
            volume: 0,
            repCountingEnabled: false,
            timersEnabled: false,
            formFeedbackEnabled: false,
            motivationEnabled: false,
            instructionsEnabled: false,
          }}
          camera={{
            active: false,
            opening: false,
            ready: false,
            repCount: 0,
            trackingOk: false,
            statusMessage: 'Idle',
            error: null,
            toggle: () => {},
            startTracking: () => {},
            stopTracking: () => undefined,
            wholeIntervalReliable: () => false,
          }}
          onSetQueueStage={setQueueStage}
          onSetRoutineStepIndex={setRoutineStepIndex}
          onSetCameraEnabled={setQueueCameraEnabled}
          onCommitInterval={commitCircuitIntervalLog}
          onSaveEditedReps={(setId, reps, weightKg) => {
            editLoggedSet(setId, weightKg, reps);
          }}
          onLogCooldownRecovery={() => {}}
          onExit={clearWorkoutQueue}
          onOpenProgress={() => {}}
        />
      )}
    </div>
  );
}

describe('Circuit Flow Integration', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await flushMigrationLockForTest();
    await clearDataDBForTest();
    await clearAllVaultClipsForTest();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('launches a full circuit from CircuitStartCard into warm-up and main work interval with target badge', async () => {
    render(
      <AppStoreProvider>
        <TrainArena visible onOpenProgress={() => {}} />
      </AppStoreProvider>,
    );

    const startBtn = await screen.findByTestId('start-circuit-btn');
    fireEvent.click(startBtn);

    expect(await screen.findByTestId('circuit-player')).toBeTruthy();

    // Advance out of warm-up using the RoutineRunnerCard skip/next stage button if present
    const skipStage = screen.queryByRole('button', { name: /Skip Warm-Up|Start Main/i });
    if (skipStage) {
      fireEvent.click(skipStage);
      expect(await screen.findByTestId('circuit-work-panel')).toBeTruthy();
      expect(screen.getByTestId('circuit-target-badge')).toBeTruthy();
    }
  });

  it('hands-free rest expiry commits unconfirmed 0 reps, shows water break, supports manual quick tap, and promotes on recap', async () => {
    let latestLogs: WorkoutSetLog[] = [];
    render(
      <AppStoreProvider>
        <MiniCircuitHarness waterBreakAfterIndex={0} onLogs={(l) => (latestLogs = l)} />
      </AppStoreProvider>,
    );

    const launchBtn = await screen.findByRole('button', { name: 'Launch Mini Circuit' });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    fireEvent.click(launchBtn);

    expect(screen.getByTestId('circuit-work-panel')).toBeTruthy();
    expect(screen.getByTestId('circuit-target-badge').textContent).toContain('baseline');

    // Review Focus #2: toggle camera mid-interval — countdown must continue ticking!
    fireEvent.click(screen.getByRole('button', { name: /Timer Only/i }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('circuit-work-panel').textContent).toContain('1s');

    // Toggle back to Timer Only and let work timer expire naturally
    fireEvent.click(screen.getByRole('button', { name: /Camera On/i }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    // Now in REST with CircuitRestStrip (NOT ConfirmSetBar)
    expect(screen.getByTestId('circuit-rest-strip')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save Set' })).toBeNull();

    // Review Focus #1: do NOT tap anything — let rest expire hands-free
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    vi.useRealTimers();

    // Wait for IndexedDB commit -> Water Break appears!
    await waitFor(() => {
      expect(latestLogs.length).toBe(1);
    });
    expect(latestLogs[0].reps).toBe(0);
    expect(latestLogs[0].repConfidence).toBe('unconfirmed');

    const waterBreak = await screen.findByTestId('circuit-water-break');
    expect(waterBreak.textContent).toContain('tilt phone down');

    // Skip break into floor push-up
    fireEvent.click(screen.getByRole('button', { name: /Skip Break/i }));
    expect(await screen.findByTestId('circuit-work-panel')).toBeTruthy();
    expect(screen.getByText('Push-up')).toBeTruthy();

    // Finish interval manually and tap Increase reps during rest
    fireEvent.click(screen.getByRole('button', { name: /Finish Interval Now/i }));
    expect(await screen.findByTestId('circuit-rest-strip')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Increase reps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase reps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip Rest' }));

    await waitFor(() => {
      expect(latestLogs.length).toBe(2);
    });
    const pushupLog = latestLogs.find((l) => l.exerciseId === 'pushup')!;
    expect(pushupLog.reps).toBe(2);
    expect(pushupLog.repConfidence).toBe('confirmed');

    // Recap card renders with unconfirmed squat row + progression targets for push-up
    const recap = await screen.findByTestId('circuit-recap-card');
    expect(recap).toBeTruthy();
    const targets = screen.getByTestId('recap-progression-targets');
    expect(targets.textContent).toContain('Push-up');
    expect(targets.textContent).toContain('Aim for 3 reps');

    // Fill missed reps on recap and save -> promotes squat to confirmed & updates progression targets!
    const squatLog = latestLogs.find((l) => l.exerciseId === 'bodyweight_squat')!;
    const unconfirmedRow = screen.getByTestId(`recap-unconfirmed-${squatLog.id}`);
    const incBtn = unconfirmedRow.querySelector('button[aria-label^="Increase reps"]')!;
    fireEvent.click(incBtn);
    fireEvent.click(unconfirmedRow.querySelector('button:last-of-type')!);

    await waitFor(() => {
      const updated = latestLogs.find((l) => l.id === squatLog.id)!;
      expect(updated.reps).toBe(11);
      expect(updated.repConfidence).toBe('confirmed');
    });
    expect(screen.getByTestId('recap-progression-targets').textContent).toContain('Bodyweight / Calisthenics Squat');
  });
});
