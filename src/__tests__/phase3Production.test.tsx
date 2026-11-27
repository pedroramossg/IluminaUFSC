import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as supabaseClientModule from '../services/supabaseClient';
import { fetchCampusSnapshot } from '../services/campusBackend';
import {
  sanitizeErrorText,
  captureError,
  getRecentCapturedErrors,
  clearCapturedErrors,
} from '../utils/errorMonitor';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import {
  resolveMapTileConfig,
  OSM_TILE_URL,
  ESRI_SATELLITE_TILE_URL,
} from '../utils/mapTiles';
import {
  urlBase64ToUint8Array,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
  getActivePushStatus,
  PUSH_OPTIN_STORAGE_KEY,
} from '../services/pushNotifications';
import { CampusStoreProvider } from '../hooks/useCampusStore';
import { ProfileSheet } from '../components/profile/ProfileSheet';

interface MinimalNodeFs {
  readFileSync(path: string): Uint8Array;
  readFileSync(path: string, encoding: 'utf8'): string;
}

async function readWorkspaceBytes(relativePath: string): Promise<Uint8Array> {
  const fs = (await import(/* @vite-ignore */ ('node:fs' as string))) as MinimalNodeFs;
  const path = (await import(/* @vite-ignore */ ('node:path' as string))) as {
    resolve(...segments: string[]): string;
  };
  return fs.readFileSync(path.resolve(relativePath));
}

async function readWorkspaceUtf8(relativePath: string): Promise<string> {
  const bytes = await readWorkspaceBytes(relativePath);
  return new TextDecoder().decode(bytes);
}

async function readPngHeader(relativePath: string) {
  const bytes = await readWorkspaceBytes(relativePath);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magicHex = Array.from(bytes.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join(
    ''
  );
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  const colorType = view.getUint8(25);
  return {
    byteLength: bytes.byteLength,
    magicHex,
    width,
    height,
    colorType,
  };
}

describe('Phase 3 Production Readiness (PWA, Map Tiles, Push, Zero-PII Telemetry, Snapshot RLS)', () => {
  const originalNotification = globalThis.Notification;

  beforeEach(() => {
    localStorage.clear();
    clearCapturedErrors();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalNotification) {
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        writable: true,
        value: originalNotification,
      });
    } else {
      delete (globalThis as { Notification?: unknown }).Notification;
    }
  });

  describe('PWA Raster Icons, Manifest, HTML Meta, SW & Headers', () => {
    it('ships valid opaque PNGs at 180x180, 192x192 and 512x512 plus maskable variant', async () => {
      const appleIcon = await readPngHeader('public/icons/apple-touch-icon-180.png');
      const icon192 = await readPngHeader('public/icons/icon-192.png');
      const icon512 = await readPngHeader('public/icons/icon-512.png');
      const maskable512 = await readPngHeader('public/icons/icon-maskable-512.png');

      for (const png of [appleIcon, icon192, icon512, maskable512]) {
        expect(png.magicHex).toBe('89504e470d0a1a0a');
        expect(png.byteLength).toBeGreaterThan(1024);
        // colorType 2 = 24-bit opaque RGB (no transparent corners on iOS apple-touch-icon)
        expect(png.colorType).toBe(2);
      }

      expect(appleIcon.width).toBe(180);
      expect(appleIcon.height).toBe(180);
      expect(icon192.width).toBe(192);
      expect(icon192.height).toBe(192);
      expect(icon512.width).toBe(512);
      expect(icon512.height).toBe(512);
      expect(maskable512.width).toBe(512);
      expect(maskable512.height).toBe(512);
    });

    it('declares PNG + maskable icons in manifest.webmanifest and apple-touch-icon in index.html', async () => {
      const manifest = JSON.parse(await readWorkspaceUtf8('public/manifest.webmanifest')) as {
        icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
      };

      expect(
        manifest.icons.some(
          (i) => i.src === '/icons/icon-192.png' && i.sizes === '192x192' && i.type === 'image/png'
        )
      ).toBe(true);
      expect(
        manifest.icons.some(
          (i) =>
            i.src === '/icons/icon-maskable-512.png' &&
            i.sizes === '512x512' &&
            i.purpose?.includes('maskable')
        )
      ).toBe(true);

      const indexHtml = await readWorkspaceUtf8('index.html');
      expect(indexHtml).toContain('href="/icons/apple-touch-icon-180.png"');
      expect(indexHtml).toContain('https://api.maptiler.com');

      const swJs = await readWorkspaceUtf8('public/sw.js');
      expect(swJs).toContain('ilumina-ufsc-shell-v2');
      expect(swJs).toContain('SKIP_WAITING');
      expect(swJs).toContain("addEventListener('push'");
      expect(swJs).toContain("addEventListener('notificationclick'");

      const headers = await readWorkspaceUtf8('public/_headers');
      expect(headers).toContain('Content-Security-Policy:');
      expect(headers).toContain("frame-ancestors 'none'");
      expect(headers).toContain('/sw.js');
    });
  });

  describe('Live Supabase Anon Guard (fetchCampusSnapshot)', () => {
    it('skips authenticated-only tables including public_incident_reports when currentUserId is undefined', async () => {
      const queriedTables: string[] = [];

      const makeChain = () => {
        const result = { data: [], error: null };
        const chain = {
          select: () => chain,
          order: () => chain,
          limit: () => Promise.resolve(result),
          eq: () => Promise.resolve(result),
          then: (resolve: (val: typeof result) => unknown) => Promise.resolve(result).then(resolve),
        };
        return chain;
      };

      const fakeSupabase = {
        from: (table: string) => {
          queriedTables.push(table);
          return makeChain();
        },
      };

      vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue(
        fakeSupabase as unknown as ReturnType<typeof supabaseClientModule.getSupabaseClient>
      );

      await fetchCampusSnapshot(undefined);

      expect(queriedTables).toContain('lamp_posts');
      expect(queriedTables).toContain('edge_rating_summaries');
      expect(queriedTables).not.toContain('public_incident_reports');
      expect(queriedTables).not.toContain('walking_groups');
      expect(queriedTables).not.toContain('group_messages');
      expect(queriedTables).not.toContain('user_blocks');

      queriedTables.length = 0;
      await fetchCampusSnapshot('user-uuid-123');
      expect(queriedTables).toContain('public_incident_reports');
    });
  });

  describe('Zero-PII Error Observability & ErrorBoundary', () => {
    it('redacts emails, CPFs, Bearer JWTs, and query strings from captured error payloads', () => {
      const dirty =
        'Auth fail for mariana.silva@grad.ufsc.br CPF 123.456.789-00 Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.signature123 at https://llkzlwdisiohoaivaopr.supabase.co/auth?token=abc&user=test';

      const clean = sanitizeErrorText(dirty);
      expect(clean).not.toContain('mariana.silva@grad.ufsc.br');
      expect(clean).not.toContain('123.456.789-00');
      expect(clean).not.toContain('eyJhbGciOiJIUzI1NiJ9');
      expect(clean).not.toContain('token=abc');
      expect(clean).toContain('[redacted-email]');
      expect(clean).toContain('[redacted-cpf]');
      expect(clean).toContain('[redacted-token]');
      expect(clean).toContain('?[redacted]');

      for (let i = 0; i < 30; i += 1) {
        captureError(new Error(`Failure #${i} pedro@ufsc.br`), { source: 'unit-test' });
      }
      const recent = getRecentCapturedErrors();
      expect(recent).toHaveLength(25);
      expect(recent[recent.length - 1]?.message).toBe('Failure #29 [redacted-email]');
    });

    it('renders Apple HIG recovery screen on child throw and resets cleanly on retry', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let shouldThrow = true;

      function FlakyChild() {
        if (shouldThrow) {
          throw new Error('Crash for estudante@ufsc.br');
        }
        return <div>Campus carregado com sucesso</div>;
      }

      render(
        <ErrorBoundary>
          <FlakyChild />
        </ErrorBoundary>
      );

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/Algo não saiu como esperado/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Recarregar aplicativo/i })).toBeInTheDocument();

      const captured = getRecentCapturedErrors();
      expect(captured).toHaveLength(1);
      expect(captured[0]?.source).toBe('react-error-boundary');
      expect(captured[0]?.message).toBe('Crash for [redacted-email]');

      shouldThrow = false;
      fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }));
      expect(screen.getByText('Campus carregado com sucesso')).toBeInTheDocument();

      consoleErrorSpy.mockRestore();
    });
  });

  describe('Production Map Tile Resolver (resolveMapTileConfig)', () => {
    it('accepts allowlisted HTTPS tile templates and falls back on unsafe or Carto URLs', () => {
      const custom = resolveMapTileConfig(
        'osm',
        'https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=pub_123'
      );
      expect(custom.isCustomProvider).toBe(true);
      expect(custom.attribution).toContain('MapTiler');
      expect(custom.fallbackUrl).toBe(OSM_TILE_URL);

      const cartoRejected = resolveMapTileConfig(
        'osm',
        'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
      );
      expect(cartoRejected.isCustomProvider).toBe(false);
      expect(cartoRejected.primaryUrl).toBe(OSM_TILE_URL);

      const httpRejected = resolveMapTileConfig(
        'osm',
        'http://evil.example.com/{z}/{x}/{y}.png'
      );
      expect(httpRejected.isCustomProvider).toBe(false);
      expect(httpRejected.primaryUrl).toBe(OSM_TILE_URL);

      const satellite = resolveMapTileConfig('satellite');
      expect(satellite.primaryUrl).toBe(ESRI_SATELLITE_TILE_URL);
      expect(satellite.isCustomProvider).toBe(false);
    });
  });

  describe('Web Push Opt-In & On-Demand ProfileSwitch', () => {
    it('decodes base64url VAPID public keys accurately and supports local-only opt-in/out', async () => {
      // Standard 65-byte uncompressed P-256 test public key in base64url
      const sampleVapidBase64Url =
        'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
      const bytes = urlBase64ToUint8Array(sampleVapidBase64Url);
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBe(65);
      expect(bytes[0]).toBe(0x04);

      const requestPermission = vi.fn().mockResolvedValue('granted');
      let currentPerm: NotificationPermission = 'default';
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        writable: true,
        value: {
          get permission() {
            return currentPerm;
          },
          requestPermission: async () => {
            const res = await requestPermission();
            currentPerm = res;
            return res;
          },
        },
      });

      const before = await getActivePushStatus();
      expect(before.enabled).toBe(false);
      expect(requestPermission).not.toHaveBeenCalled();

      const res = await subscribeToPushNotifications();
      expect(res).toEqual({ success: true, mode: 'local-only' });
      expect(localStorage.getItem(PUSH_OPTIN_STORAGE_KEY)).toBe('1');

      const active = await getActivePushStatus();
      expect(active).toEqual({
        enabled: true,
        permission: 'granted',
        mode: 'local-only',
      });

      await unsubscribeFromPushNotifications();
      expect(localStorage.getItem(PUSH_OPTIN_STORAGE_KEY)).toBeNull();
    });

    it('renders Push switch in ProfileSheet without prompting on mount, requesting only on tap', async () => {
      const requestPermission = vi.fn().mockResolvedValue('granted');
      let currentPerm: NotificationPermission = 'default';
      Object.defineProperty(globalThis, 'Notification', {
        configurable: true,
        writable: true,
        value: {
          get permission() {
            return currentPerm;
          },
          requestPermission: async () => {
            const res = await requestPermission();
            currentPerm = res;
            return res;
          },
        },
      });

      const onNotify = vi.fn();

      render(
        <CampusStoreProvider>
          <ProfileSheet isOpen={true} onClose={() => {}} onNotify={onNotify} />
        </CampusStoreProvider>
      );

      const pushSwitch = screen.getByRole('switch', { name: /Notificações Push/i });
      expect(pushSwitch).toHaveAttribute('aria-checked', 'false');
      expect(requestPermission).not.toHaveBeenCalled();

      fireEvent.click(pushSwitch);

      await waitFor(() => {
        expect(requestPermission).toHaveBeenCalledTimes(1);
        expect(pushSwitch).toHaveAttribute('aria-checked', 'true');
      });
    });
  });
});
