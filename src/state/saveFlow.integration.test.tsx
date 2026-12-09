import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AppStoreProvider, useAppStore } from './useAppStore';
import { ConfirmSetBar } from '../components/train/ConfirmSetBar';
import { SafeUpdateBanner } from '../components/layout/SafeUpdateBanner';
import { getExerciseById } from '../data/exercises';
import { loadState } from '../adapters/storageAdapter';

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
  simulateSwUpdate = false,
  onReload = vi.fn(),
}: {
  vaultError?: string | null;
  simulateSwUpdate?: boolean;
  onReload?: () => void;
}) {
  const { openPendingSet, state, lastBanner, isUpdateBlocked } = useAppStore();
  const squat = getExerciseById('barbell_squat')!;

  return (
    <div>
      <SafeUpdateBanner overrideNeedRefresh={simulateSwUpdate} onOverrideReload={onReload} />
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
            vaultError: vaultError ?? null,
          })
        }
      >
        Simulate Finish Set
      </button>
      <ConfirmSetBar exercise={squat} onSaved={() => {}} />
    </div>
  );
}

import { App } from '../App';
import { STORAGE_KEY } from '../adapters/storageAdapter';

describe('Milestone 1 Save Flow & Update Guard Integration', () => {
  afterEach(() => {
    cleanup();
  });

  it('saves workout set and survives reload even when video vault storage failed', () => {
    const storage = createMemoryStorage();

    const { unmount } = render(
      <AppStoreProvider storageOverride={storage}>
        <Harness vaultError="Device storage is low — video clip could not be saved, but your workout set can still be saved." />
      </AppStoreProvider>,
    );

    fireEvent.click(screen.getByText('Simulate Finish Set'));
    expect(screen.getByText(/video clip could not be saved/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /save set/i }));
    expect(screen.getByTestId('log-count').textContent).toBe('1');
    expect(screen.queryByTestId('confirm-set-bar')).toBeNull();

    // Simulate full app reload from same storage
    unmount();
    const reloaded = loadState(storage);
    expect(reloaded.recoveredFromCorruptData).toBe(false);
    expect(reloaded.state.workoutLogs).toHaveLength(1);
    expect(reloaded.state.workoutLogs[0].enteredWeightKg).toBe(62.5);
    expect(reloaded.state.workoutLogs[0].reps).toBe(8);
  });

  it('retains pending set and shows unsaved/retry error when workout persistence fails (never reports success)', () => {
    const failingStorage: Storage = {
      ...createMemoryStorage(),
      setItem() {
        const err = new Error('Storage full');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };

    render(
      <AppStoreProvider storageOverride={failingStorage}>
        <Harness />
      </AppStoreProvider>,
    );

    fireEvent.click(screen.getByText('Simulate Finish Set'));
    fireEvent.click(screen.getByRole('button', { name: /save set/i }));

    // Pending confirmation bar MUST remain open with retry button & error banner
    expect(screen.getByTestId('confirm-set-bar')).toBeTruthy();
    expect(screen.getByRole('button', { name: /retry save set/i })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/could not save workout locally/i);
    expect(screen.getByTestId('banner-kind').textContent).toBe('error');
    expect(screen.getByTestId('log-count').textContent).toBe('0');
  });

  it('blocks PWA reload update between Finish Set and Save Set so pending set cannot be discarded', () => {
    const storage = createMemoryStorage();
    const onReload = vi.fn();

    render(
      <AppStoreProvider storageOverride={storage}>
        <Harness simulateSwUpdate={true} onReload={onReload} />
      </AppStoreProvider>,
    );

    // Before finishing a set (idle), update banner is visible
    expect(screen.getByRole('button', { name: /reload/i })).toBeTruthy();
    expect(screen.getByTestId('update-blocked').textContent).toBe('false');

    // Finish Set opens pending confirmation -> update banner MUST be blocked/hidden immediately
    fireEvent.click(screen.getByText('Simulate Finish Set'));
    expect(screen.getByTestId('update-blocked').textContent).toBe('true');
    expect(screen.queryByRole('button', { name: /reload/i })).toBeNull();
    expect(onReload).not.toHaveBeenCalled();

    // Once user saves the pending set, update prompt safely reappears
    fireEvent.click(screen.getByRole('button', { name: /save set/i }));
    expect(screen.getByTestId('update-blocked').textContent).toBe('false');
    expect(screen.getByRole('button', { name: /reload/i })).toBeTruthy();
  });

  it('C2: blocks synchronous rapid double-tap on Save Set so only one set is saved and onSaved fires once', () => {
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

    fireEvent.click(screen.getByText('Open Pending'));
    const saveBtn = screen.getByRole('button', { name: /save set/i });
    // Two synchronous clicks in same tick
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(screen.getByTestId('log-count').textContent).toBe('1');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('C4: surfaces corrupt JSON recovery banner on main screen and refuses to overwrite raw storage until acknowledged', () => {
    const rawCorrupt = '{"schemaVersion":1, corrupted';
    window.localStorage.setItem(STORAGE_KEY, rawCorrupt);

    render(<App />);

    // Visible immediately on main screen without opening Settings
    expect(screen.getByRole('alert').textContent).toMatch(/corrupt local data/i);
    // Attempting to save a quick weight must NOT silently destroy the raw corrupt snapshot
    fireEvent.click(screen.getByRole('button', { name: /save weight/i }));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawCorrupt);

    window.localStorage.removeItem(STORAGE_KEY);
  });

  it('C1 & I5: keeps WorkoutTimerBar alive across Focus Mode & tab switches and disables Quick Manual Log while pendingSet is open', () => {
    window.localStorage.removeItem(STORAGE_KEY);
    render(<App />);

    // Start Rest Timer
    fireEvent.click(screen.getByRole('button', { name: /start .* rest/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();

    // Toggle Focus Mode on and off -> timer MUST stay running (not unmounted!)
    fireEvent.click(screen.getByRole('button', { name: /enter focus mode/i }));
    fireEvent.click(screen.getByRole('button', { name: /exit focus mode/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();

    // Switch to History tab and back -> timer MUST still be running
    fireEvent.click(screen.getByRole('button', { name: /^history$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^train$/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();

    // Stop timer cleanly
    fireEvent.click(screen.getByRole('button', { name: /stop timer/i }));

    // Open Quick Manual Log -> Quick Manual Log & Start Set must be disabled while pendingSet is open
    const quickLogBtn = screen.getByRole('button', { name: /quick manual log/i }) as HTMLButtonElement;
    fireEvent.click(quickLogBtn);
    expect(quickLogBtn.disabled).toBe(true);
  });

  it('Voice Coach UI: Repeat Instructions, Bahasa Indonesia toggle, mode/speed persistence, and unavailable-TTS Test Voice fallback', () => {
    window.localStorage.removeItem(STORAGE_KEY);
    render(<App />);

    // Open Settings/Backup in TopHudBar, switch to Full + Bahasa Indonesia + 1.15x speed, click Test Voice
    fireEvent.click(screen.getByRole('button', { name: /open settings and backup/i }));
    fireEvent.click(screen.getByRole('button', { name: /^full$/i }));
    fireEvent.change(screen.getByLabelText(/coach language/i), { target: { value: 'id-ID' } });
    fireEvent.change(screen.getByLabelText(/speech speed/i), { target: { value: '1.15' } });
    fireEvent.click(screen.getByRole('button', { name: /test voice/i }));

    // In jsdom, speechSynthesis is unavailable -> must fall back gracefully to beep/caption note
    expect(screen.getByTestId('voice-test-note').textContent).toMatch(/fell back to audio beep/i);

    // Close settings and click Repeat Instructions -> Bahasa Indonesia caption appears on TrainArena
    fireEvent.click(screen.getByRole('button', { name: /close settings/i }));
    fireEvent.click(screen.getByRole('button', { name: /repeat instructions/i }));
    expect(screen.getByTestId('voice-coach-caption').textContent).toMatch(/dumbbell goblet squat/i);

    // Verify Start Position photo renders by default on Train tab
    expect(screen.getByAltText(/dumbbell goblet squat start position/i)).toBeTruthy();

    // Verify Voice Coach settings persisted to storage
    const saved = loadState(window.localStorage);
    expect(saved.state.settings.voiceCoachMode).toBe('full');
    expect(saved.state.settings.voiceLanguage).toBe('id-ID');
    expect(saved.state.settings.voiceRate).toBe(1.15);
  });

  it('Milestone 2 Plan -> Train Guided Queue: adding Ghost Jump Rope + launching Warm-Up -> Main -> Cooldown flow', () => {
    window.localStorage.removeItem(STORAGE_KEY);
    render(<App />);

    // Open Plan tab and pick Monday (guaranteed training day in default Upper/Lower split)
    fireEvent.click(screen.getByRole('button', { name: /^plan$/i }));
    fireEvent.click(screen.getByRole('button', { name: /mon/i }));

    // Warm-Up & Cooldown blocks should be shown on the training day
    expect(screen.getByText(/1\. warm-up before workout/i)).toBeTruthy();
    expect(screen.getByText(/3\. cooldown stretch after workout/i)).toBeTruthy();

    // Add Ghost Jump Rope as a home Cardio / HIIT finisher for today
    fireEvent.click(screen.getByRole('button', { name: /\+ add cardio \/ hiit/i }));
    fireEvent.click(screen.getByRole('button', { name: /ghost jump rope/i }));
    expect(screen.getByRole('button', { name: /remove ghost jump rope/i })).toBeTruthy();

    // Launch Monday's full session into Train
    fireEvent.click(screen.getByRole('button', { name: /start mon.*workout/i }));

    // Starts in Guided Warm-Up stage first
    expect(screen.getByTestId('warmup-runner-card')).toBeTruthy();
    expect(screen.getByTestId('active-queue-bar').textContent).toMatch(/dynamic warm-up/i);

    // Skip/finish Warm-Up -> enters Main workout queue with Exercise 1/5 (4 base + Ghost Jump Rope)
    fireEvent.click(screen.getByRole('button', { name: /skip to main workout/i }));
    expect(screen.getByTestId('active-queue-bar').textContent).toMatch(/exercise 1\/5/i);

    // Switch to Cooldown stage -> Guided Cooldown Stretch card renders
    fireEvent.click(screen.getByRole('button', { name: /3\. cooldown/i }));
    expect(screen.getByTestId('cooldown-runner-card')).toBeTruthy();
  });

  it('Meals tab: removes Copy Gemini Photo Prompt button, always shows Submit & Log Meal, and logs pasted Gemini markdown', () => {
    window.localStorage.removeItem(STORAGE_KEY);
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /^meals$/i }));

    // Copy Gemini Photo Prompt button must NOT exist
    expect(screen.queryByRole('button', { name: /copy gemini photo prompt/i })).toBeNull();

    // Submit & Log Meal button must be immediately visible even before typing
    const submitBtn = screen.getByRole('button', { name: /submit & log meal/i });
    expect(submitBtn).toBeTruthy();

    // Paste realistic markdown Gemini output and submit
    const textarea = screen.getByLabelText(/meal input or paste gemini macro output/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'Estimated nutrition for **Chicken Rice Bowl**:\n* **Total Calories:** ~580 - 620 kcal\n* **Protein:** ~42g\n* **Carbs:** 60g\n* **Fat:** 16g',
      },
    });
    fireEvent.click(submitBtn);

    // Appears in Logged Today with 600 kcal & 42g P
    expect(screen.getByText(/600 kcal · 42g P/i)).toBeTruthy();
  });

  it('Plan Rest Auto-Start + Pause/Resume + Voice Cmd unsupported fallback in TrainArena', () => {
    window.localStorage.removeItem(STORAGE_KEY);
    render(<App />);

    // Open Plan -> Monday (Barbell Squat has 120s rest vs default 90s)
    fireEvent.click(screen.getByRole('button', { name: /^plan$/i }));
    fireEvent.click(screen.getByRole('button', { name: /mon/i }));
    fireEvent.click(screen.getByRole('button', { name: /start mon.*workout/i }));
    fireEvent.click(screen.getByRole('button', { name: /skip to main workout/i }));

    // Test Voice Cmd button gracefully handles unsupported SpeechRecognition in jsdom
    fireEvent.click(screen.getByRole('button', { name: /enable voice commands/i }));
    expect(screen.getByTestId('voice-cmd-status').textContent).toMatch(/not supported/i);

    // Test Start Set -> Pause -> Resume -> Finish Set & Review
    fireEvent.click(screen.getByRole('button', { name: /^start set/i }));
    fireEvent.click(screen.getByRole('button', { name: /^pause$/i }));
    expect(screen.getByRole('button', { name: /^resume$/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^resume$/i }));
    expect(screen.getByRole('button', { name: /^pause$/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /finish set & review/i }));

    // Save set -> Rest Timer must auto-start at 02:00 (120s prescribed for Barbell Squat, not 01:30 default!)
    fireEvent.click(screen.getByRole('button', { name: /save set/i }));
    expect(screen.getByRole('button', { name: /stop timer/i })).toBeTruthy();
    expect(screen.getByText('02:00')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /stop timer/i }));
  });
});
