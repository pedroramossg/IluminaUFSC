import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Ensure local developer .env credentials do not trigger live network calls in isolated tests
vi.stubEnv('VITE_SUPABASE_URL', '');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
vi.stubEnv('VITE_MAP_TILE_URL', '');
vi.stubEnv('VITE_VAPID_PUBLIC_KEY', '');
vi.stubEnv('VITE_ERROR_REPORTING_ENDPOINT', '');

if (typeof HTMLCanvasElement !== 'undefined') {
  // JSDOM emits stderr warnings when getContext('2d') is invoked without native canvas bindings
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

// Mock window.matchMedia for jsdom tests
if (typeof window !== 'undefined') {
  window.scrollTo = () => {};

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
