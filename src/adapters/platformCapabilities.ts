import { probeSupportedRecorderMimeType } from './vaultDB';

export interface CapabilityEnvSnapshot {
  hasWorker: boolean;
  hasCreateImageBitmap: boolean;
  hasWakeLock: boolean;
  hasPersistStorage: boolean;
  hasSpeechSynthesis: boolean;
  hasSpeechRecognition: boolean;
  hasBeforeInstallPrompt: boolean;
  isStandalone: boolean;
  userAgent: string;
  maxTouchPoints: number;
  supportedMimeTypes: string[];
  hasMediaRecorder: boolean;
  hasMediaRecorderPause: boolean;
  isSecureContext: boolean;
}

export interface PlatformCapabilities {
  supportsWorkerPose: boolean;
  supportsWakeLock: boolean;
  supportsPersistentStorage: boolean;
  supportsSpeechSynthesis: boolean;
  supportsSpeechRecognition: boolean;
  mediaRecorderMimeType: string | null;
  supportsMediaRecorderPause: boolean;
  isIPadOSOrSafari: boolean;
  requiresManualAddToHomeScreen: boolean;
  isStandalone: boolean;
  isSecureContext: boolean;
}

function captureBrowserEnv(): CapabilityEnvSnapshot {
  const hasWindow = typeof window !== 'undefined';
  const hasNav = typeof navigator !== 'undefined';
  const nav = hasNav ? navigator : undefined;
  const win = hasWindow ? (window as unknown as Record<string, unknown>) : {};

  const isStandalone = hasWindow
    ? Boolean(
        window.matchMedia?.('(display-mode: standalone)').matches ||
          (nav as Navigator & { standalone?: boolean } | undefined)?.standalone === true,
      )
    : false;

  const hasSpeechRecognition = hasWindow
    ? typeof (win.SpeechRecognition ?? win.webkitSpeechRecognition) === 'function'
    : false;

  const detectedMime = probeSupportedRecorderMimeType();
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined';
  const hasMediaRecorderPause =
    hasMediaRecorder && typeof MediaRecorder.prototype?.pause === 'function';

  return {
    hasWorker: typeof Worker !== 'undefined',
    hasCreateImageBitmap: typeof createImageBitmap === 'function',
    hasWakeLock: Boolean(nav && 'wakeLock' in nav),
    hasPersistStorage: Boolean(nav?.storage && typeof nav.storage.persist === 'function'),
    hasSpeechSynthesis: hasWindow && 'speechSynthesis' in window,
    hasSpeechRecognition,
    hasBeforeInstallPrompt: hasWindow && 'onbeforeinstallprompt' in window,
    isStandalone,
    userAgent: nav?.userAgent ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    supportedMimeTypes: detectedMime ? [detectedMime] : [],
    hasMediaRecorder,
    hasMediaRecorderPause,
    isSecureContext: hasWindow ? Boolean(window.isSecureContext) : true,
  };
}

function pickSupportedMime(candidates: string[]): string | null {
  for (const m of candidates) {
    if (m) return m;
  }
  return null;
}

/**
 * Pure feature detection across Android Chrome, iPadOS Safari, and Desktop browsers.
 * Never claims compatibility from User-Agent alone: Worker pose, WakeLock, storage.persist,
 * MediaRecorder codecs/pause, and Speech APIs are checked by runtime capability.
 */
export function detectPlatformCapabilities(
  env: CapabilityEnvSnapshot = captureBrowserEnv(),
): PlatformCapabilities {
  const ua = env.userAgent || '';
  const isIPadTouchMac = /Macintosh/i.test(ua) && env.maxTouchPoints > 1;
  const isAppleMobileOrSafari =
    isIPadTouchMac ||
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|Android/i.test(ua));

  const mediaRecorderMimeType = env.hasMediaRecorder
    ? pickSupportedMime(env.supportedMimeTypes)
    : null;

  return {
    supportsWorkerPose: env.hasWorker && env.hasCreateImageBitmap,
    supportsWakeLock: env.hasWakeLock && env.isSecureContext,
    supportsPersistentStorage: env.hasPersistStorage,
    supportsSpeechSynthesis: env.hasSpeechSynthesis,
    supportsSpeechRecognition: env.hasSpeechRecognition,
    mediaRecorderMimeType,
    supportsMediaRecorderPause: env.hasMediaRecorder && env.hasMediaRecorderPause,
    isIPadOSOrSafari: isAppleMobileOrSafari,
    requiresManualAddToHomeScreen:
      isAppleMobileOrSafari && !env.hasBeforeInstallPrompt && !env.isStandalone,
    isStandalone: env.isStandalone,
    isSecureContext: env.isSecureContext,
  };
}
