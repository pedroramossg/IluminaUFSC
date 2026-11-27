import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

interface EnvRecord {
  MODE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_ALLOW_SUPABASE_IN_TEST?: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

function isPrivateOrLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === '::1' ||
    lower === '::'
  ) {
    return true;
  }

  // IPv6 private/link-local ranges (fc00::/7, fe80::/10)
  if (lower.includes(':')) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
      return true;
    }
  }

  if (/^\d+\.\d+\.\d+\.\d+$/.test(lower)) {
    const [a, b] = lower.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }

  return false;
}

/**
 * Validates and returns the runtime Supabase configuration from Vite env vars.
 * Enforces HTTPS, rejects embedded credentials, non-443 ports, and private/loopback hosts.
 */
export function getSupabaseConfig(overrideEnv?: EnvRecord): SupabaseConfig | null {
  const env = overrideEnv ?? (import.meta as unknown as { env?: EnvRecord }).env;
  if (!overrideEnv && env?.MODE === 'test' && env?.VITE_ALLOW_SUPABASE_IN_TEST !== 'true') {
    return null;
  }
  const rawUrl = env?.VITE_SUPABASE_URL?.trim();
  const anonKey = env?.VITE_SUPABASE_ANON_KEY?.trim();

  if (!rawUrl || !anonKey) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    if (isPrivateOrLoopbackHostname(parsed.hostname)) return null;

    return {
      url: parsed.origin,
      anonKey,
    };
  } catch {
    return null;
  }
}

/**
 * True when both `VITE_SUPABASE_URL` (valid HTTPS) and `VITE_SUPABASE_ANON_KEY` are configured.
 */
export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

/**
 * Returns a singleton Supabase client configured for persistent institutional auth,
 * or `null` when Supabase env vars are missing/invalid.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config) {
    cachedClient = null;
    cachedKey = '';
    return null;
  }

  const nextKey = `${config.url}|${config.anonKey}`;
  if (cachedClient && cachedKey === nextKey) {
    return cachedClient;
  }

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'ilumina-ufsc-supabase-auth',
    },
    realtime: {
      params: {
        eventsPerSecond: 5,
      },
    },
  });
  cachedKey = nextKey;

  return cachedClient;
}

/**
 * Clears the cached singleton client (used in unit tests).
 */
export function resetSupabaseClientForTests(): void {
  cachedClient = null;
  cachedKey = '';
}

