import {
  deletePushSubscriptionRemote,
  isBackendActive,
  savePushSubscriptionRemote,
} from './campusBackend';

export const PUSH_OPTIN_STORAGE_KEY = 'ilumina_push_optin';

export type PushNotificationMode = 'web-push' | 'local-only' | 'off';

export interface ActivePushStatus {
  enabled: boolean;
  permission: NotificationPermission | 'unsupported';
  mode: PushNotificationMode;
}

export interface SubscribePushResult {
  success: boolean;
  mode?: 'web-push' | 'local-only';
  error?: string;
}

function readPushOptInFlag(): boolean {
  try {
    return typeof window !== 'undefined' &&
      window.localStorage?.getItem(PUSH_OPTIN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writePushOptInFlag(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (enabled) {
      window.localStorage.setItem(PUSH_OPTIN_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(PUSH_OPTIN_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted webview storage errors
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return globalThis.btoa(binary);
}

async function getReadyRegistration(
  timeoutMs: number,
  onlyIfRegistered: boolean
): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushManagerSupported()) return null;
  try {
    if (typeof navigator.serviceWorker.getRegistration === 'function') {
      const reg = await navigator.serviceWorker.getRegistration();
      if (onlyIfRegistered) return reg ?? null;
      if (!reg) return null;
    }
  } catch {
    return null;
  }

  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        timerId = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

/** Returns true when the browser exposes the Web Notifications API. */
export function isPushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/** Returns true when both Service Worker and PushManager APIs are available. */
export function isWebPushManagerSupported(): boolean {
  return (
    isPushSupported() &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

/** Reads current notification permission without triggering a prompt. */
export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  try {
    return window.Notification.permission;
  } catch {
    return 'unsupported';
  }
}

/** Reads the optional VAPID public key configured for Web Push. */
export function getPushPublicKey(): string | null {
  const raw = import.meta.env?.VITE_VAPID_PUBLIC_KEY;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

/** Converts a base64url-encoded VAPID public key into a Uint8Array backed by ArrayBuffer. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const normalized = base64String.trim();
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const base64 = (normalized + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = globalThis.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/** Passively inspects active push subscription and opt-in state without prompting. */
export async function getActivePushStatus(): Promise<ActivePushStatus> {
  const permission = getNotificationPermission();
  if (permission !== 'granted') {
    return {
      enabled: false,
      permission,
      mode: 'off',
    };
  }

  const reg = await getReadyRegistration(250, true);
  if (reg?.pushManager) {
    try {
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        return {
          enabled: true,
          permission,
          mode: 'web-push',
        };
      }
    } catch {
      // Ignore PushManager inspection errors and fall back to local flag
    }
  }

  if (readPushOptInFlag()) {
    return {
      enabled: true,
      permission,
      mode: 'local-only',
    };
  }

  return {
    enabled: false,
    permission,
    mode: 'off',
  };
}

/** Requests permission on demand and activates Web Push (or local-only fallback). */
export async function subscribeToPushNotifications(
  userId?: string
): Promise<SubscribePushResult> {
  if (!isPushSupported()) {
    return {
      success: false,
      error: 'Notificações não são suportadas neste navegador.',
    };
  }

  let permission: NotificationPermission;
  try {
    permission = await window.Notification.requestPermission();
  } catch {
    return {
      success: false,
      error: 'Não foi possível solicitar permissão de notificações.',
    };
  }

  if (permission !== 'granted') {
    writePushOptInFlag(false);
    return {
      success: false,
      error: 'Permissão de notificações negada nos ajustes do aparelho.',
    };
  }

  const vapidKey = getPushPublicKey();
  if (vapidKey && isWebPushManagerSupported()) {
    const reg = await getReadyRegistration(2000, false);
    if (reg?.pushManager) {
      try {
        const subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
        const jsonKeys =
          typeof subscription.toJSON === 'function' ? subscription.toJSON().keys : undefined;
        const p256dh =
          arrayBufferToBase64(subscription.getKey?.('p256dh') ?? null) ||
          jsonKeys?.p256dh ||
          '';
        const auth =
          arrayBufferToBase64(subscription.getKey?.('auth') ?? null) ||
          jsonKeys?.auth ||
          '';

        if (subscription.endpoint && p256dh && auth && userId && isBackendActive()) {
          try {
            await savePushSubscriptionRemote(userId, {
              endpoint: subscription.endpoint,
              p256dh,
              auth,
              userAgent:
                typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 240) : undefined,
            });
          } catch {
            // Tolerante caso tabela remota ainda não aplicada no Supabase
          }
        }

        writePushOptInFlag(true);
        return { success: true, mode: 'web-push' };
      } catch {
        // Mantém fallback local-only se o serviço de push do navegador recusar a inscrição
      }
    }
  }

  // shortcut: configurar VITE_VAPID_PUBLIC_KEY + Edge Function de disparo Web Push para alertas em segundo plano
  writePushOptInFlag(true);
  return { success: true, mode: 'local-only' };
}

/** Unsubscribes active Web Push registration, deletes remote record, and clears opt-in flag. */
export async function unsubscribeFromPushNotifications(userId?: string): Promise<void> {
  let endpoint: string | undefined;

  if (isWebPushManagerSupported()) {
    const reg = await getReadyRegistration(250, true);
    if (reg?.pushManager) {
      try {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint || undefined;
          try {
            await sub.unsubscribe();
          } catch {
            // Ignore browser unsubscribe errors
          }
        }
      } catch {
        // Ignore PushManager lookup errors
      }
    }
  }

  if (userId && isBackendActive()) {
    try {
      await deletePushSubscriptionRemote(userId, endpoint);
    } catch {
      // Tolerante caso tabela remota ainda não aplicada no Supabase
    }
  }

  writePushOptInFlag(false);
}
