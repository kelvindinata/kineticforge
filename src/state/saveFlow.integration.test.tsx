import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { AppStoreProvider, useAppStore, type DataDBAdapter } from './useAppStore';
import { ConfirmSetBar } from '../components/train/ConfirmSetBar';
import { SafeUpdateBanner } from '../components/layout/SafeUpdateBanner';
import { getExerciseById } from '../data/exercises';
import {
  createBackupJson,
  createDefaultState,
  loadPreferences,
  PREFS_STORAGE_KEY,
  STORAGE_KEY,
} from '../adapters/storageAdapter';
import {
  clearDataDBForTest,
  loadAllUserData,
  saveActiveSessionDraft,
} from '../adapters/dataDB';
import { ensureMigratedToIndexedDB, flushMigrationLockForTest } from '../adapters/storageMigration';
import { clearAllVaultClipsForTest } from '../adapters/vaultDB';
import { App } from '../App';
import { TrainArena } from '../components/train/TrainArena';
import { pickWarmupAndCooldown } from '../data/routines';
import type { ActiveSessionDraft } from '../types/telemetry';

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  }),
}));

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

function Harness({
  vaultError,
  vaultClipId,
  simulateSwUpdate = false,
  onReload = vi.fn(),
}: {
  vaultError?: string | null;
  vaultClipId?: string;
  simulateSwUpdate?: boolean;
  onReload?: () => void;
}) {
  const { openPendingSet, state, storageMode, lastBanner, isUpdateBlocked } = useAppStore();
  const squat = getExerciseById('barbell_squat')!;

  return (
    <div>
      <SafeUpdateBanner overrideNeedRefresh={simulateSwUpdate} onOverrideReload={onReload} />
      <span data-testid="storage-mode">{storageMode}</span>
      <span data-testid="update-blocked">{String(isUpdateBlocked)}</span>
      <span data-testid="log-count">{state.workoutLogs.length}</span>
      {lastBanner && <span data-testid="banner-kind">{lastBanner.kind}</span>}
      <button
        type="button"
        onClick={() =>
          openPendingSet({
            clientToken: 'tok-integration-1',
            exerciseId: squat.id,
            enteredWeightRaw: '62,50',
            reps: 8,
            vaultClipId,
            vaultError: vaultError ?? null,
            activeDurationSec: 28,
            pausedDurationSec: 0,
            interruptedDurationSec: 0,
            unknownElapsedSec: 0,
            setType: 'working',
            trackingMode: 'manual_reps_weight',
          })
        }
      >
        Simulate Finish Set
      </button>
      <ConfirmSetBar exercise={squat} onSaved={() => {}} />
    </div>
  );
}

describe('Milestone 1 & 2.5A Save Flow, Migration & Update Guard Integration', () => {
  beforeEach(async () => {
    await flushMigrationLockForTest();
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(PREFS_STORAGE_KEY);
    await clearDataDBForTest();
    await clearAllVaultClipsForTest();
  });

  afterEach(async () => {
    cleanup();
    await flushMigrationLockForTest();
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(PREFS_STORAGE_KEY);
    await clearDataDBForTest();
  });

  it('saves workout set durably to IndexedDB and preserves Vault link even when video storage failed on a later clip', async () => {
    const storage = createMemoryStorage();

    const { unmount } = render(
      <AppStoreProvider storageOverride={storage}>
        <Harness
          vaultClipId="clip_assoc_1"
          vaultError="Device storage is low — video clip could not be saved, but your workout set can still be saved."
        />
      </AppStoreProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Opening local data...')).toBeNull(), { timeout: 5000 });

    fireEvent.click(screen.getByText('Simulate Finish Set'));
    expect(screen.getByText(/video clip could not be saved/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /save set/i }));

    await waitFor(
      () => {
        expect(screen.getByTestId('log-count').textContent).toBe('1');
        expect(screen.queryByTestId('confirm-set-bar')).toBeNull();
      },
      { timeout: 5000 },
    );

    // Simulate full app reload directly from IndexedDB
    unmount();
    const reloaded = await loadAllUserData();
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) {
      expect(reloaded.snapshot.workoutLogs).toHaveLength(1);
      expect(reloaded.snapshot.workoutLogs[0].enteredWeightKg).toBe(62.5);
      expect(reloaded.snapshot.workoutLogs[0].reps).toBe(8);
      expect(reloaded.snapshot.workoutLogs[0].vaultClipId).toBe('clip_assoc_1');
      expect(reloaded.snapshot.workoutLogs[0].activeDurationSec).toBe(28);
    }
  });

  it('blocks editing when authoritative hydration fails', async () => {
    render(<AppStoreProvider dbOverride={{ loadAllUserData: async () => ({ ok: false, error: 'read denied' }) }}>
      <Harness />
    </AppStoreProvider>);
    expect((await screen.findByRole('alert')).textContent).toContain('read denied');
    expect(screen.queryByText('Simulate Finish Set')).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('persists pending confirmation and its session across a cold restart', async () => {
    const view = render(<AppStoreProvider><Harness /></AppStoreProvider>);
    fireEvent.click(await screen.findByText('Simulate Finish Set'));
    await waitFor(async () => {
      const data = await loadAllUserData();
      expect(data.ok && data.snapshot.activeDraft?.pendingSetSnapshot?.reps).toBe(8);
    });
    view.unmount();
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });
    fireEvent.click(await screen.findByRole('button', { name: /resume workout/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^save set$/i }));
    await waitFor(async () => {
      const data = await loadAllUserData();
      expect(data.ok && data.snapshot.activeDraft).toBeNull();
      if (data.ok) {
        expect(data.snapshot.workoutLogs[0].activeDurationSec).toBe(28);
        expect(data.snapshot.workoutSessions[0].workingSetIds).toEqual([data.snapshot.workoutLogs[0].id]);
      }
    });
  });

  it('retains pending set and shows retry error when IndexedDB write fails (never reports success)', async () => {
    const storage = createMemoryStorage();
    const failingDb: Partial<DataDBAdapter> = {
      commitWorkoutLog: async () => ({
        ok: false,
        isQuotaError: true,
        error: 'Device storage quota exceeded while saving workout data.',
      }),
    };

    render(
      <AppStoreProvider storageOverride={storage} dbOverride={failingDb}>
        <Harness />
      </AppStoreProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Opening local data...')).toBeNull(), { timeout: 5000 });

    fireEvent.click(screen.getByText('Simulate Finish Set'));
    fireEvent.click(screen.getByRole('button', { name: /save set/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /retry save set/i })).toBeTruthy();
    });
    expect(screen.getByTestId('confirm-set-bar')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/could not save workout locally/i);
    expect(screen.getByTestId('banner-kind').textContent).toBe('error');
    expect(screen.getByTestId('log-count').textContent).toBe('0');
  });

  it('blocks PWA reload update between Finish Set and Save Set so pending set cannot be discarded', async () => {
    const storage = createMemoryStorage();
    const onReload = vi.fn();

    render(
      <AppStoreProvider storageOverride={storage}>
        <Harness simulateSwUpdate={true} onReload={onReload} />
      </AppStoreProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Opening local data...')).toBeNull(), { timeout: 5000 });

    expect(screen.getByRole('button', { name: /reload/i })).toBeTruthy();
    expect(screen.getByTestId('update-blocked').textContent).toBe('false');

    fireEvent.click(screen.getByText('Simulate Finish Set'));
    expect(screen.getByTestId('update-blocked').textContent).toBe('true');
    expect(screen.queryByRole('button', { name: /reload/i })).toBeNull();
    expect(onReload).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /save set/i }));
    await waitFor(() => {
      expect(screen.getByTestId('update-blocked').textContent).toBe('false');
    });
    expect(screen.getByRole('button', { name: /reload/i })).toBeTruthy();
  });

  it('C2: blocks synchronous rapid double-tap on Save Set so only one set is saved and onSaved fires once', async () => {
    const storage = createMemoryStorage();
    const onSaved = vi.fn();
    const squat = getExerciseById('barbell_squat')!;

    function DoubleTapHarness() {
      const { openPendingSet, state } = useAppStore();
      return (
        <div>
          <span data-testid="log-count">{state.workoutLogs.length}</span>
          <button
            type="button"
            onClick={() =>
              openPendingSet({
                clientToken: 'tok-double-tap',
                exerciseId: squat.id,
                enteredWeightRaw: '50.00',
                reps: 6,
              })
            }
          >
            Open Pending
          </button>
          <ConfirmSetBar exercise={squat} onSaved={onSaved} />
        </div>
      );
    }

    render(
      <AppStoreProvider storageOverride={storage}>
        <DoubleTapHarness />
      </AppStoreProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Opening local data...')).toBeNull(), { timeout: 5000 });

    fireEvent.click(screen.getByText('Open Pending'));
    const saveBtn = screen.getByRole('button', { name: /save set/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByTestId('log-count').textContent).toBe('1');
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('C4: surfaces corrupt JSON recovery banner on main screen and refuses to overwrite raw storage until acknowledged', async () => {
    const rawCorrupt = '{"schemaVersion":1, corrupted';
    window.localStorage.setItem(STORAGE_KEY, rawCorrupt);

    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/corrupt local data/i);
    });
    fireEvent.click(screen.getByRole('button', { name: /save weight/i }));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawCorrupt);
  });

  it('M2.5A: migrates existing v2 localStorage data automatically on boot while keeping legacy snapshot intact', async () => {
    const v2State = {
      ...createDefaultState(),
      schemaVersion: 2,
      workoutLogs: [
        {
          id: 'v2_boot_1',
          clientToken: 'tok_v2_boot_1',
          timestampIso: '2026-12-08T12:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total' as const,
          enteredWeightKg: 70,
          reps: 5,
          volumeKg: 350,
          estimated1RM: 81.67,
          vaultClipId: 'clip_v2_boot',
        },
      ],
    };
    const rawLegacy = JSON.stringify(v2State);
    const storage = createMemoryStorage({ [STORAGE_KEY]: rawLegacy });

    render(
      <AppStoreProvider storageOverride={storage}>
        <Harness />
      </AppStoreProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Opening local data...')).toBeNull(), { timeout: 5000 });

    await waitFor(() => {
      expect(screen.getByTestId('storage-mode').textContent).toBe('indexeddb');
      expect(screen.getByTestId('log-count').textContent).toBe('1');
    });
    expect(storage.getItem(STORAGE_KEY)).toBe(rawLegacy);

    const dbData = await loadAllUserData();
    expect(dbData.ok).toBe(true);
    if (dbData.ok) {
      expect(dbData.snapshot.workoutLogs).toHaveLength(1);
      expect(dbData.snapshot.workoutLogs[0].vaultClipId).toBe('clip_v2_boot');
    }
  });

  it('M2.5A: shows interrupted workout recovery banner requiring explicit confirmation without auto-activating camera or mic', async () => {
    const draft: ActiveSessionDraft = {
      id: 'current',
      ownerId: 'local',
      sessionId: 'sess_recover_1',
      dateKey: '2026-12-09',
      focusLabel: 'Upper Push',
      exerciseId: 'pushup',
      exerciseName: 'Standard Push-Up',
      phase: 'interrupted',
      setType: 'working',
      startedAtIso: '2026-12-09T01:00:00.000Z',
      lastHeartbeatAtIso: '2026-12-09T01:04:00.000Z',
      completedSetsCount: 2,
      transitions: [{ atMs: 1_000, from: 'idle', to: 'active', reason: 'user' }],
      createdAtIso: '2026-12-09T01:00:00.000Z',
      updatedAtIso: '2026-12-09T01:04:00.000Z',
      revision: 1,
      schemaVersion: 3,
    };
    await ensureMigratedToIndexedDB();
    await saveActiveSessionDraft(draft);

    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    await waitFor(() => {
      expect(screen.getByTestId('interrupted-draft-banner')).toBeTruthy();
    });
    expect(screen.getByTestId('interrupted-draft-banner').textContent).toMatch(/Standard Push-Up/i);

    // Explicit confirmation button
    fireEvent.click(screen.getByRole('button', { name: /resume workout/i }));

    await waitFor(() => {
      expect(screen.queryByTestId('interrupted-draft-banner')).toBeNull();
    });
    // Camera & tracking MUST NOT auto-activate on recovery
    expect(screen.getByRole('button', { name: /start camera/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /finish set/i })).toBeNull();
  });

  it('M2.5A: restoring the same backup JSON twice remains idempotent without duplicate records', async () => {
    const backupState = {
      ...createDefaultState(),
      workoutLogs: [
        {
          id: 'b1',
          clientToken: 'tok_b1',
          timestampIso: '2026-12-09T01:00:00.000Z',
          dateKey: '2026-12-09',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total' as const,
          enteredWeightKg: 60,
          reps: 8,
          volumeKg: 480,
          estimated1RM: 76,
        },
      ],
    };
    const json = createBackupJson(backupState, '2026-12-09T02:00:00.000Z');

    function RestoreHarness() {
      const { previewBackup, applyBackupReplace, state } = useAppStore();
      return (
        <div>
          <span data-testid="restored-count">{state.workoutLogs.length}</span>
          <button
            type="button"
            onClick={async () => {
              const p = previewBackup(json);
              if (p.ok) await applyBackupReplace(p.state);
            }}
          >
            Restore Twice
          </button>
        </div>
      );
    }

    render(
      <AppStoreProvider>
        <RestoreHarness />
      </AppStoreProvider>,
    );
    await waitFor(() => expect(screen.queryByText('Opening local data...')).toBeNull(), { timeout: 5000 });

    const btn = screen.getByRole('button', { name: /restore twice/i });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.getByTestId('restored-count').textContent).toBe('1');
    });

    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.getByTestId('restored-count').textContent).toBe('1');
    });
    const dbData = await loadAllUserData();
    expect(dbData.ok).toBe(true);
    if (dbData.ok) {
      expect(dbData.snapshot.workoutLogs).toHaveLength(1);
    }
  });

  it('C1 & I5: keeps WorkoutTimerBar alive across Focus Mode & tab switches and disables Quick Manual Log while pendingSet is open', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    fireEvent.click(screen.getByRole('button', { name: /start .* rest/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /enter focus mode/i }));
    fireEvent.click(screen.getByRole('button', { name: /exit focus mode/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^progress$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^train$/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /stop timer/i }));

    const quickLogBtn = screen.getByRole('button', { name: /quick manual log/i }) as HTMLButtonElement;
    fireEvent.click(quickLogBtn);
    expect(quickLogBtn.disabled).toBe(true);
  });

  it('Voice Coach UI: Repeat Instructions, Bahasa Indonesia toggle, mode/volume/category persistence, and Test Voice phrase', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    fireEvent.click(screen.getByRole('button', { name: /open settings and backup/i }));
    expect(screen.getByTestId('voice-coach-settings-section').textContent).toMatch(/Brian Neural/i);
    fireEvent.click(screen.getByRole('button', { name: /^full$/i }));
    fireEvent.change(screen.getByLabelText(/voice volume/i), { target: { value: '0.75' } });
    fireEvent.click(screen.getByLabelText(/enable motivational voice cues/i));
    fireEvent.change(screen.getByLabelText(/coach language/i), { target: { value: 'id-ID' } });
    fireEvent.change(screen.getByLabelText(/speech speed/i), { target: { value: '1.15' } });
    fireEvent.click(screen.getByRole('button', { name: /test voice/i }));

    expect(screen.getByTestId('voice-test-note').textContent).toMatch(/fell back|unavailable/i);

    fireEvent.click(screen.getByRole('button', { name: /close settings/i }));
    fireEvent.click(screen.getByRole('button', { name: /repeat instructions/i }));
    expect(screen.getByTestId('voice-coach-caption').textContent).toMatch(/dumbbell goblet squat/i);
    fireEvent.click(screen.getByRole('button', {name:/start photo/i}));
    expect(screen.getByAltText(/dumbbell goblet squat start position/i)).toBeTruthy();

    await waitFor(() => {
      const prefs = loadPreferences(window.localStorage);
      expect(prefs.settings.voiceCoachMode).toBe('full');
      expect(prefs.settings.voiceLanguage).toBe('id-ID');
      expect(prefs.settings.voiceRate).toBe(1.15);
      expect(prefs.settings.voiceVolume).toBe(0.75);
      expect(prefs.settings.voiceMotivationEnabled).toBe(false);
    });
  });

  it('Milestone 2 Plan -> Train Guided Queue: adding Ghost Jump Rope + launching Warm-Up -> Main -> Cooldown flow', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    fireEvent.click(screen.getByRole('button', { name: /^plan$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^mon \d{4}-/i }));

    expect(screen.getByText(/1\. warm-up before workout/i)).toBeTruthy();
    expect(screen.getByText(/3\. cooldown stretch after workout/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /\+ add cardio \/ hiit/i }));
    fireEvent.click(screen.getByRole('button', { name: /ghost jump rope/i }));
    expect(screen.getByRole('button', { name: /remove ghost jump rope/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /start mon.*workout/i }));

    expect(screen.getByTestId('warmup-runner-card')).toBeTruthy();
    expect(screen.getByTestId('active-queue-bar').textContent).toMatch(/dynamic warm-up/i);

    fireEvent.click(screen.getByRole('button', { name: /skip to main workout/i }));
    expect(screen.getByTestId('active-queue-bar').textContent).toMatch(/exercise 1\/5/i);
    expect(screen.getByTestId('follow-along-state').textContent).toMatch(/get ready/i);
  });

  it('Plan muscle targets update for a date-only workout change and distinguish recovery days', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /^plan$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^thu \d{4}-/i }));
    const summary = () => screen.getByTestId('planned-muscle-summary');
    expect(within(summary()).getByTestId('planned-primary-muscles').textContent).toMatch(/quads/i);
    expect(within(summary()).getByTestId('planned-primary-muscles').textContent).not.toMatch(/chest/i);
    fireEvent.change(screen.getByLabelText(/workout type.*this date only/i), { target: { value: 'full_body' } });
    expect(within(summary()).getByTestId('planned-primary-muscles').textContent).toMatch(/chest/i);
    fireEvent.click(screen.getByRole('button', { name: /^wed \d{4}-/i }));
    expect(summary().textContent).toMatch(/no working exercises planned/i);
    fireEvent.click(screen.getByRole('button', { name: /^thu \d{4}-/i }));
    fireEvent.click(screen.getByRole('button', { name: /reset day/i }));
    expect(within(summary()).getByTestId('planned-primary-muscles').textContent).not.toMatch(/chest/i);
  });

  it('Meals tab: removes Copy Gemini Photo Prompt button, always shows Submit & Log Meal, and logs pasted Gemini markdown', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    fireEvent.click(screen.getByRole('button', { name: /^meals$/i }));

    expect(screen.queryByRole('button', { name: /copy gemini photo prompt/i })).toBeNull();
    const submitBtn = screen.getByRole('button', { name: /submit & log meal/i });
    expect(submitBtn).toBeTruthy();

    const textarea = screen.getByLabelText(/meal input or paste gemini macro output/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'Estimated nutrition for **Chicken Rice Bowl**:\n* **Total Calories:** ~580 - 620 kcal\n* **Protein:** ~42g\n* **Carbs:** 60g\n* **Fat:** 16g',
      },
    });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/600 kcal · 42g P/i)).toBeTruthy();
  });

  it('follows warm-up, rest, rep sets, a timed exercise and cooldown without inventing reps', { timeout: 16000 }, async () => {
    const realNow = Date.now.bind(Date);
    let offset = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
    const leap = () => { offset += 20000; };
    const ready = () => waitFor(() => expect(screen.getByTestId('follow-along-state').textContent).toMatch(/get ready/i));
    const work = () => waitFor(() => expect(screen.getByTestId('follow-along-state').textContent).toMatch(/actual reps/i));
    function GuidedHarness() {
      const {storageMode,startWorkoutQueue,updateSettings} = useAppStore();
      const routine = pickWarmupAndCooldown('full_body');
      const exercise = getExerciseById('pushup')!;
      return <>
        <button disabled={storageMode !== 'indexeddb'} onClick={() => {
          updateSettings({voiceCoachMode:'off'});
          startWorkoutQueue({
            dateKey:'2026-12-17', focusLabel:'Test Follow-Along', followAlong:true,
            items:[
              { exercise, originalId:exercise.id, targetSets:2, targetReps:12, restSeconds:5, swappedReason:null, progressionTip:null },
              { exercise:{...getExerciseById('plank_interval')!,defaultWorkSec:3}, originalId:'plank_interval',
                targetSets:1, targetReps:1, restSeconds:5, swappedReason:null, progressionTip:null },
            ],
            warmUp:routine.warmUp.slice(0,2).map(step=>({...step,durationSec:2})),
            cooldown:routine.cooldown.slice(0,2).map(step=>({...step,durationSec:2})),
          });
        }}>Begin guided test workout</button>
        <TrainArena/>
      </>;
    }
    try {
      render(<AppStoreProvider><GuidedHarness/></AppStoreProvider>);
      const start = await screen.findByRole('button',{name:'Begin guided test workout'}) as HTMLButtonElement;
      await waitFor(()=>expect(start.disabled).toBe(false));
      fireEvent.click(start);
      const routineLeg = async(kind: 'warmup'|'cooldown', step:number) => {
        const card = () => screen.getByTestId(kind + '-runner-card');
        await waitFor(()=>expect(card().textContent).toContain('Step ' + step + '/2'));
        await waitFor(()=>expect(card().textContent).toContain('Get Ready'));
        leap();
        await waitFor(()=>expect(card().textContent).not.toContain('Get Ready'));
        leap();
      };
      await routineLeg('warmup', 1);
      await routineLeg('warmup', 2);
      await ready();
      fireEvent.click(screen.getByRole('button',{name:'Pause follow-along'}));
      leap();
      expect(screen.queryByLabelText('Actual reps')).toBeNull();
      fireEvent.click(screen.getByRole('button',{name:'Resume follow-along'}));
      await ready();
      leap();
      await work();
      fireEvent.click(screen.getByRole('button',{name:/^pause$/i}));
      expect(screen.getByRole('button',{name:/^resume$/i})).toBeTruthy();
      fireEvent.click(screen.getByRole('button',{name:/^resume$/i}));
      fireEvent.change(screen.getByLabelText('Actual reps'),{target:{value:'7'}});
      fireEvent.click(screen.getByRole('button',{name:/finish & save set/i}));
      await waitFor(async()=> {
        const read = await loadAllUserData();
        expect(read.ok && read.snapshot.workoutLogs.map(log=>log.reps)).toEqual([7]);
        expect(screen.queryByTestId('confirm-set-bar')).toBeNull();
      });
      leap(); // Let rest run to zero without touching Start Set.
      await ready();
      leap();
      await work();
      fireEvent.click(screen.getByRole('button',{name:/finish set & review/i}));
      await screen.findByTestId('confirm-set-bar');
      const read = await loadAllUserData();
      expect(read.ok && read.snapshot.workoutLogs.length).toBe(1);
      const bar = within(screen.getByTestId('confirm-set-bar'));
      fireEvent.click(bar.getByRole('button',{name:/save set/i}));
      await waitFor(()=>expect(screen.queryByTestId('confirm-set-bar')).toBeNull());
      leap(); // Rest ends, then a different exercise starts without a button press.
      await ready();
      expect(screen.getByTestId('follow-along-state').textContent).toMatch(/plank core hold/i);
      leap();
      await waitFor(()=>expect(screen.getByTestId('follow-along-state').textContent).toMatch(/work.*3s/i));
      leap(); // A timed hold ends and is logged automatically.
      await routineLeg('cooldown',1);
      await routineLeg('cooldown',2);
      await waitFor(()=>expect(screen.getByTestId('active-queue-bar').textContent).toMatch(/workout & cooldown complete/i));
      const completed = await loadAllUserData();
      expect(completed.ok && completed.snapshot.workoutLogs.length).toBe(3);
      expect(completed.ok && completed.snapshot.workoutLogs.find(log=>log.exerciseId==='plank_interval')?.trackingMode).toBe('duration');
      expect(completed.ok && completed.snapshot.workoutSessions[0].source).toBe('planned');
    } finally { clock.mockRestore(); }
  });

  it('time-first pilot auto-saves completed intervals with no fabricated reps, then skips without a log', { timeout: 12000 }, async () => {
    const realNow = Date.now.bind(Date);
    let offset = 0;
    const clock = vi.spyOn(Date,'now').mockImplementation(()=>realNow()+offset);
    const leap = () => { offset += 20000; };
    function PilotHarness() {
      const { storageMode, startWorkoutQueue, updateSettings } = useAppStore();
      const exercise = getExerciseById('pushup')!;
      const hold = getExerciseById('plank_interval')!;
      return <><button disabled={storageMode!=='indexeddb'} onClick={()=>{
        updateSettings({voiceCoachMode:'off'});
        startWorkoutQueue({dateKey:'2026-12-18',focusLabel:'Timed full-body test',followAlong:true,timedPilot:true,initialStage:'main',
          items:[exercise,hold].map(ex=>({exercise:ex,originalId:ex.id,targetSets:1,targetReps:0,workSeconds:4,restSeconds:3,swappedReason:null,progressionTip:null}))});
      }}>Launch pilot</button><TrainArena/></>;
    }
    const status=()=>screen.getByTestId('follow-along-state').textContent;
    try {
      render(<AppStoreProvider><PilotHarness/></AppStoreProvider>);
      const start=await screen.findByRole('button',{name:'Launch pilot'}) as HTMLButtonElement;
      await waitFor(()=>expect(start.disabled).toBe(false));
      fireEvent.click(start);
      await waitFor(()=>expect(status()).toMatch(/get ready/i));
      expect(screen.queryByLabelText('Target reps')).toBeNull();
      leap(); await waitFor(()=>expect(status()).toMatch(/Work.*Push-up/i));
      fireEvent.click(screen.getByRole('button',{name:'Pause follow-along'}));
      leap();
      const before=await loadAllUserData();
      expect(before.ok && before.snapshot.workoutLogs.length).toBe(0);
      fireEvent.click(screen.getByRole('button',{name:'Resume follow-along'}));
      leap();
      await waitFor(async()=> {
        const read=await loadAllUserData();
        expect(read.ok && read.snapshot.workoutLogs.length).toBe(1);
        if(read.ok) expect(read.snapshot.workoutLogs[0]).toMatchObject({exerciseId:'pushup',reps:0,trackingMode:'duration',estimated1RM:null,volumeKg:0,targetDurationSec:4});
      });
      leap(); await waitFor(()=>expect(status()).toMatch(/get ready.*Plank/i));
      leap(); await waitFor(()=>expect(status()).toMatch(/Work.*Plank/i));
      fireEvent.click(screen.getByRole('button',{name:'Skip exercise'}));
      await waitFor(()=>expect(screen.getByTestId('active-queue-bar').textContent).toMatch(/workout & cooldown complete/i));
      const after=await loadAllUserData();
      expect(after.ok && after.snapshot.workoutLogs.length).toBe(1);
    } finally { clock.mockRestore(); }
  });

  it('M2.8 & M2.9: logs Warm-Up & Working sets, opens Train summary, inspects Progress Sessions/Charts/Muscles, and reconciles delete', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /open settings and backup/i }, { timeout: 5000 });

    // Log 1 Warm-Up set via Quick Manual Log toggle
    fireEvent.click(screen.getByRole('button', { name: /quick manual log/i }));
    fireEvent.click(screen.getByRole('button', { name: /^warm-up$/i }));
    fireEvent.click(screen.getByRole('button', { name: /save set/i }));
    await waitFor(() => expect(screen.queryByTestId('confirm-set-bar')).toBeNull(), {
      timeout: 5000,
    });

    // Log 1 Working set
    fireEvent.click(screen.getByRole('button', { name: /quick manual log/i }));
    fireEvent.click(screen.getByRole('button', { name: /save set/i }));
    await waitFor(() => expect(screen.queryByTestId('confirm-set-bar')).toBeNull(), {
      timeout: 5000,
    });

    // Open Workout Summary card directly from Train
    fireEvent.click(screen.getByRole('button', { name: /workout summary/i }));
    expect(screen.getByTestId('workout-summary-card')).toBeTruthy();

    // Jump to Progress -> Sessions
    fireEvent.click(screen.getByRole('button', { name: /^progress$/i }));
    const sessionsPanel = screen.getByTestId('sessions-panel');
    expect(sessionsPanel).toBeTruthy();
    expect(within(sessionsPanel).getByTestId('progress-charts')).toBeTruthy();
    expect(within(sessionsPanel).getByTestId('workout-summary-card').textContent).toMatch(/1 work · 1 warm/i);

    // Switch to Workout Timeline tab inside summary
    fireEvent.click(within(sessionsPanel).getByRole('button', { name: /workout timeline/i }));
    expect(within(sessionsPanel).getByText(/#1/)).toBeTruthy();

    // Switch to Progress -> Muscles and drill down on Quads
    fireEvent.click(screen.getByTestId('progress-tab-muscles'));
    const musclesPanel = screen.getByTestId('muscles-panel');
    expect(musclesPanel).toBeTruthy();
    expect(within(musclesPanel).getByTestId('muscle-heatmap')).toBeTruthy();
    fireEvent.click(within(musclesPanel).getAllByRole('button', { name: /quads: 1/i })[0]);
    expect(within(musclesPanel).getByTestId('selected-muscle-detail').textContent).toMatch(/1 work/i);

    // Return to Sessions and delete working set -> Quads drops to 0 on Muscles tab
    fireEvent.click(screen.getByTestId('progress-tab-sessions'));
    const deleteBtns = within(screen.getByTestId('sessions-panel')).getAllByRole('button', {
      name: /^delete set/i,
    });
    fireEvent.click(deleteBtns[0]);
    fireEvent.click(screen.getByTestId('progress-tab-muscles'));
    expect(screen.getByTestId('muscles-panel').textContent).toMatch(/0 sets/i);
  });

  it('M2.9: renders Unavailable cleanly for legacy pre-v3 sessions missing timing and setType', async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        ...createDefaultState(),
        schemaVersion: 2,
        workoutLogs: [
          {
            id: 'leg_summary_1',
            clientToken: 'tok_leg_summary_1',
            timestampIso: '2026-12-01T10:00:00.000Z',
            dateKey: '2026-12-01',
            exerciseId: 'barbell_squat',
            loadMode: 'bb_total',
            enteredWeightKg: 50,
            reps: 8,
            volumeKg: 400,
            estimated1RM: 63.33,
          },
        ],
      }),
    });

    render(
      <AppStoreProvider storageOverride={storage}>
        <App />
      </AppStoreProvider>,
    );
    await screen.findByRole('button', { name: /^progress$/i }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /^progress$/i }));

    await waitFor(() => {
      const card = screen.getByTestId('workout-summary-card');
      expect(card.textContent).toMatch(/legacy date group/i);
      expect(card.textContent).toMatch(/unavailable/i);
    });
  });

  it('M3.0-3.2: displays Level & Goals XP progression, preserves historical goal XP on edit, logs recovery XP, and shows Settings Sync/Compatibility', async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        ...createDefaultState(),
        workoutLogs: [1, 2, 3, 4].map((n) => ({
          id: `hist_${n}`,
          clientToken: `tok_hist_${n}`,
          timestampIso: `2026-12-01T10:0${n}:00.000Z`,
          dateKey: '2026-12-01',
          exerciseId: 'goblet_squat',
          loadMode: 'db_per_hand' as const,
          enteredWeightKg: 14,
          reps: 10,
          volumeKg: 280,
          estimated1RM: 18.67,
          setType: 'working' as const,
          trackingMode: 'manual_reps_weight' as const,
        })),
      }),
    });

    render(
      <AppStoreProvider storageOverride={storage}>
        <App />
      </AppStoreProvider>,
    );

    await screen.findByRole('button', { name: /^progress$/i }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /^progress$/i }));
    fireEvent.click(screen.getByTestId('progress-tab-progression'));

    const panel = await screen.findByTestId('progression-panel');
    expect(panel.textContent).toMatch(/Level 1/);
    expect(screen.getByTestId('progression-total-xp').textContent).toMatch(/105 XP/);

    // Edit daily goal target to 8 from today forward -> historical 2026-12-01 XP stays 105 XP!
    fireEvent.change(screen.getByTestId('daily-goal-input'), { target: { value: '8' } });
    fireEvent.click(screen.getByTestId('save-goals-btn'));
    expect(screen.getByTestId('progression-total-xp').textContent).toMatch(/105 XP/);

    // Log mobility/recovery session -> +15 XP = 120 XP
    fireEvent.click(screen.getByTestId('log-recovery-btn'));
    expect(screen.getByTestId('progression-total-xp').textContent).toMatch(/120 XP/);

    // Open Settings & inspect Optional Cloud Sync (Local-Only) + Device Compatibility readout
    fireEvent.click(screen.getByRole('button', { name: /open settings and backup/i }));
    expect(screen.getByTestId('cloud-sync-settings-section').textContent).toMatch(/Local-Only Mode/i);
    expect(screen.getByTestId('device-compatibility-section').textContent).toMatch(/Feature Detection/i);
  });
});
