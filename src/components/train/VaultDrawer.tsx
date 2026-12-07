import { useEffect, useState } from 'react';
import { Download, HardDrive, Pin, Play, Trash2, X } from 'lucide-react';
import { getVaultClipBlob, type VaultClipSummary } from '../../adapters/vaultDB';
import { useAppStore } from '../../state/useAppStore';

interface VaultDrawerProps {
  open: boolean;
  onClose: () => void;
}

function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function daysRemaining(expiresAtMs: number): number {
  return Math.max(0, Math.ceil((expiresAtMs - Date.now()) / (24 * 60 * 60 * 1000)));
}

export function VaultDrawer({ open, onClose }: VaultDrawerProps) {
  const { vaultClips, vaultStorage, pinVaultClip, removeVaultClip, refreshVault } = useAppStore();
  const [playing, setPlaying] = useState<{ clip: VaultClipSummary; url: string } | null>(null);

  useEffect(() => {
    if (open) {
      void refreshVault();
    }
  }, [open, refreshVault]);

  useEffect(() => {
    return () => {
      if (playing?.url) URL.revokeObjectURL(playing.url);
    };
  }, [playing]);

  if (!open) return null;

  const handlePlay = async (clip: VaultClipSummary) => {
    if (playing?.url) URL.revokeObjectURL(playing.url);
    const data = await getVaultClipBlob(clip.id);
    if (!data) return;
    const url = URL.createObjectURL(data.blob);
    setPlaying({ clip, url });
  };

  const handleDownload = async (clip: VaultClipSummary) => {
    const data = await getVaultClipBlob(clip.id);
    if (!data) return;
    const url = URL.createObjectURL(data.blob);
    const a = document.createElement('a');
    a.href = url;
    const dateSlug = new Date(clip.createdAtMs).toISOString().slice(0, 10);
    a.download = `kineticforge-${clip.exerciseId}-${dateSlug}.${data.fileExtension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Delay revocation so Android Chrome's async download manager can finish reading the blob
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="7-Day Video Vault"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] p-4 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-bold">7-Day Video Vault</h2>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {vaultStorage.clipCount} clips · {formatMB(vaultStorage.usedBytes)} stored
                {vaultStorage.persisted ? ' · Persistent' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Video Vault"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#1E293B] text-slate-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-3 rounded-xl border border-white/10 bg-[#090D16] px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          Unpinned clips are <strong className="text-slate-200">eligible for deletion after 7 days</strong> and cleaned up automatically when the app launches and before new recordings. Pin clips to keep them, or download them directly to your phone.
        </p>

        {playing && (
          <div className="mb-4 overflow-hidden rounded-xl border border-cyan-500/40 bg-black">
            <video src={playing.url} controls autoPlay playsInline className="max-h-72 w-full object-contain" />
            <div className="flex items-center justify-between bg-[#090D16] px-3 py-2 text-xs">
              <span className="font-semibold text-slate-200">
                {playing.clip.exerciseName} (.{playing.clip.fileExtension})
              </span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(playing.url);
                  setPlaying(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                Close player
              </button>
            </div>
          </div>
        )}

        {vaultClips.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-[#090D16] p-6 text-center text-xs text-slate-400">
            No form-check recordings stored yet. Enable <strong className="text-slate-200">Vault Rec</strong> on the Train tab to capture composited skeleton videos.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {vaultClips.map((clip) => (
              <li
                key={clip.id}
                className="rounded-xl border border-white/10 bg-[#090D16] p-3"
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-100">{clip.exerciseName}</p>
                    <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {new Date(clip.createdAtMs).toLocaleString()} · {formatMB(clip.sizeBytes)} · .{clip.fileExtension}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {clip.formAssessment?.status === 'assessed' && (
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                        Form {clip.formAssessment.score}/100
                      </span>
                    )}
                    {clip.formAssessment?.status === 'unable_to_assess' && (
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        Unable to assess
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {clip.pinned ? 'Pinned (kept)' : `${daysRemaining(clip.expiresAtMs)}d left`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePlay(clip)}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E293B] px-2.5 text-xs font-semibold text-slate-100"
                  >
                    <Play className="h-3.5 w-3.5 text-cyan-400" />
                    Play
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload(clip)}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E293B] px-2.5 text-xs font-semibold text-slate-100"
                  >
                    <Download className="h-3.5 w-3.5 text-amber-400" />
                    .{clip.fileExtension}
                  </button>
                  <button
                    type="button"
                    aria-label={clip.pinned ? 'Unpin clip' : 'Pin clip'}
                    onClick={() => void pinVaultClip(clip.id)}
                    className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                      clip.pinned
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                        : 'border-white/10 bg-[#111827] text-slate-400'
                    }`}
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete clip"
                    onClick={() => void removeVaultClip(clip.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#111827] text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
