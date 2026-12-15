import { loadCatalog } from './data/catalog';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';
import { App } from './App';

const root = createRoot(document.getElementById('root')!);
function unavailable(message: string) {
  root.render(<main className="mx-auto max-w-md p-6 text-slate-100" role="alert">
    <h1 className="text-xl font-bold">KineticForge</h1>
    <p className="my-4">{message}</p>
    <button className="rounded-lg bg-amber-400 px-4 py-3 text-black" onClick={() => location.reload()}>Retry</button>
  </main>);
}

// Hold one writer for the entire page lifetime, including hydration and restore.
// A waiting tab must reload a fresh snapshot before it can edit anything.
if (navigator.locks) {
  void navigator.locks.request('kineticforge_writer_v1', { ifAvailable: true }, async lock => {
    if (!lock) return unavailable('KineticForge is open in another tab. Close that tab and retry here.');
    await loadCatalog().catch(() => console.warn('Extended library unavailable'));
    root.render(<StrictMode><App /></StrictMode>);
    await new Promise<void>(() => {}); // Browser releases the lock when this document closes.
  }).catch(() => unavailable('Unable to secure local storage. Check browser permissions and retry.'));
} else {
  unavailable('Safe local editing requires Web Locks. Open this app over HTTPS in a supported browser.');
}
