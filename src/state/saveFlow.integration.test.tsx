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
});
