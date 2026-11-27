export interface RuntimeEnvFlags {
  PROD?: boolean;
  MODE?: string;
  VITE_ENABLE_DEMO_MODE?: string;
}

/**
 * Returns true in test/development or when explicitly opted in via VITE_ENABLE_DEMO_MODE.
 * Always returns false in standard production builds to lock down demo buttons and URL bypasses.
 */
export function isDemoModeAllowed(env?: RuntimeEnvFlags): boolean {
  const target =
    env ?? ((import.meta as unknown as { env?: RuntimeEnvFlags }).env ?? {});
  if (target.MODE === 'test') return true;
  if (target.VITE_ENABLE_DEMO_MODE === 'true') return true;
  if (target.PROD === true || target.MODE === 'production') return false;
  return true;
}

export const IS_DEMO_ALLOWED = isDemoModeAllowed();

