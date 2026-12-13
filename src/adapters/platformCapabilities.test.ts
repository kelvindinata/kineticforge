import { describe, expect, it } from 'vitest';
import {
  detectPlatformCapabilities,
  type CapabilityEnvSnapshot,
} from './platformCapabilities';

function makeEnv(overrides: Partial<CapabilityEnvSnapshot> = {}): CapabilityEnvSnapshot {
  return {
    hasWorker: true,
    hasCreateImageBitmap: true,
    hasWakeLock: true,
    hasPersistStorage: true,
    hasSpeechSynthesis: true,
    hasSpeechRecognition: true,
    hasBeforeInstallPrompt: true,
    isStandalone: false,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; OPPO Find X8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    supportedMimeTypes: ['video/webm;codecs=vp8', 'video/webm'],
    hasMediaRecorder: true,
    hasMediaRecorderPause: true,
    isSecureContext: true,
    ...overrides,
  };
}

describe('platformCapabilities (M3.2)', () => {
  it('detects full capabilities on Android Chrome without manual A2HS fallback', () => {
    const caps = detectPlatformCapabilities(makeEnv());
    expect(caps.supportsWorkerPose).toBe(true);
    expect(caps.supportsWakeLock).toBe(true);
    expect(caps.supportsPersistentStorage).toBe(true);
    expect(caps.supportsSpeechSynthesis).toBe(true);
    expect(caps.supportsSpeechRecognition).toBe(true);
    expect(caps.mediaRecorderMimeType).toBe('video/webm;codecs=vp8');
    expect(caps.supportsMediaRecorderPause).toBe(true);
    expect(caps.isIPadOSOrSafari).toBe(false);
    expect(caps.requiresManualAddToHomeScreen).toBe(false);
  });

  it('detects iPadOS desktop-class Safari cleanly and flags MP4 + manual Add to Home Screen', () => {
    const caps = detectPlatformCapabilities(
      makeEnv({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
        maxTouchPoints: 5,
        hasBeforeInstallPrompt: false,
        hasSpeechRecognition: false,
        supportedMimeTypes: ['video/mp4'],
        hasMediaRecorderPause: false,
      }),
    );

    expect(caps.isIPadOSOrSafari).toBe(true);
    expect(caps.requiresManualAddToHomeScreen).toBe(true);
    expect(caps.mediaRecorderMimeType).toBe('video/mp4');
    expect(caps.supportsMediaRecorderPause).toBe(false);
    expect(caps.supportsSpeechRecognition).toBe(false);
  });

  it('disables worker pose fallback cleanly when createImageBitmap or Worker is unavailable', () => {
    const noBitmap = detectPlatformCapabilities(makeEnv({ hasCreateImageBitmap: false }));
    expect(noBitmap.supportsWorkerPose).toBe(false);

    const noWorker = detectPlatformCapabilities(makeEnv({ hasWorker: false }));
    expect(noWorker.supportsWorkerPose).toBe(false);
  });

  it('hides manual A2HS hint once app is already running in standalone display mode', () => {
    const standaloneIPad = detectPlatformCapabilities(
      makeEnv({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
        maxTouchPoints: 5,
        hasBeforeInstallPrompt: false,
        isStandalone: true,
      }),
    );
    expect(standaloneIPad.requiresManualAddToHomeScreen).toBe(false);
  });
});
