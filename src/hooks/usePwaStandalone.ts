import { useCallback, useEffect, useState } from 'react';
import { IS_DEMO_ALLOWED } from '../utils/envFlags';

export type DevicePlatform = 'ios' | 'android' | 'desktop';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Detects the active device category for tailored PWA installation instructions.
 */
export function detectDevicePlatform(
  userAgent?: string,
  platform?: string,
  maxTouchPoints?: number
): DevicePlatform {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const navPlatform =
    platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '');
  const touchPoints =
    maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);

  if (
    /iphone|ipad|ipod/i.test(ua) ||
    (navPlatform === 'MacIntel' && touchPoints > 1)
  ) {
    return 'ios';
  }
  if (/android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

/**
 * Silent demo/recording query override (`?preview=app`) so pitch screen captures
 * on desktop browsers can preview the installed experience without exposing a UI skip control.
 */
export function hasPreviewBypass(search?: string): boolean {
  if (!IS_DEMO_ALLOWED) return false;
  const query =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');
  if (!query) return false;
  try {
    return new URLSearchParams(query).get('preview') === 'app';
  } catch {
    return false;
  }
}

/**
 * Returns true when running inside an installed PWA display mode (or silent `?preview=app`).
 */
export function detectPwaStandalone(win?: Window): boolean {
  const target = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) return true;

  if (hasPreviewBypass(target.location?.search)) {
    return true;
  }

  const nav = target.navigator as (Navigator & { standalone?: boolean }) | undefined;
  if (nav?.standalone === true) {
    return true;
  }

  const matchesDisplayMode = (mode: string) =>
    Boolean(target.matchMedia?.(`(display-mode: ${mode})`)?.matches);

  if (
    matchesDisplayMode('standalone') ||
    matchesDisplayMode('fullscreen') ||
    matchesDisplayMode('minimal-ui')
  ) {
    return true;
  }

  if (
    typeof target.document !== 'undefined' &&
    typeof target.document.referrer === 'string' &&
    target.document.referrer.startsWith('android-app://')
  ) {
    return true;
  }

  return false;
}

function resolveInitialStandalone(forcePwaMode?: boolean): boolean {
  if (typeof forcePwaMode === 'boolean') {
    return forcePwaMode;
  }
  if (import.meta.env.MODE === 'test') {
    return true;
  }
  return detectPwaStandalone();
}

export interface UsePwaStandaloneResult {
  isStandalone: boolean;
  platform: DevicePlatform;
  canInstallNative: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  recheckStandalone: () => boolean;
}

/**
 * Tracks installed PWA status, platform type, and Chromium `beforeinstallprompt` lifecycle.
 */
export function usePwaStandalone(forcePwaMode?: boolean): UsePwaStandaloneResult {
  const [platform] = useState<DevicePlatform>(() => detectDevicePlatform());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedViaEvent, setInstalledViaEvent] = useState(false);
  const [detectedStandalone, setDetectedStandalone] = useState<boolean>(() =>
    resolveInitialStandalone(forcePwaMode)
  );

  useEffect(() => {
    setDetectedStandalone(resolveInitialStandalone(forcePwaMode));
  }, [forcePwaMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstalledViaEvent(true);
      setDeferredPrompt(null);
      setDetectedStandalone(true);
    };

    const syncDisplayMode = () => {
      if (forcePwaMode === undefined && import.meta.env.MODE !== 'test') {
        setDetectedStandalone(detectPwaStandalone());
      }
    };

    const queries = ['standalone', 'fullscreen', 'minimal-ui']
      .map((mode) => window.matchMedia?.(`(display-mode: ${mode})`))
      .filter((mq): mq is MediaQueryList => Boolean(mq && typeof mq.addEventListener === 'function'));

    queries.forEach((mq) => mq.addEventListener('change', syncDisplayMode));
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      queries.forEach((mq) => mq.removeEventListener('change', syncDisplayMode));
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [forcePwaMode]);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === 'accepted') {
      setInstalledViaEvent(true);
      setDetectedStandalone(true);
    }
    return outcome;
  }, [deferredPrompt]);

  const recheckStandalone = useCallback((): boolean => {
    const nowStandalone =
      installedViaEvent ||
      (forcePwaMode === true ? true : detectPwaStandalone());
    if (nowStandalone) {
      setDetectedStandalone(true);
    }
    return nowStandalone;
  }, [forcePwaMode, installedViaEvent]);

  const isStandalone =
    installedViaEvent || (forcePwaMode !== undefined ? forcePwaMode : detectedStandalone);

  return {
    isStandalone,
    platform,
    canInstallNative: Boolean(deferredPrompt),
    promptInstall,
    recheckStandalone,
  };
}

