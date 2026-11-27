import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { haversineDistanceMeters, findNearestCampusNode } from '../hooks/useCampusGeolocation';
import { extractQrPostCode, QrCodeInputSchema } from '../security/schemas';
import { QrCameraScanner } from '../components/lights/QrCameraScanner';
import { isDemoModeAllowed } from '../utils/envFlags';
import { detectPwaStandalone, hasPreviewBypass } from '../hooks/usePwaStandalone';
import { isStudioFrameMode } from '../utils/studioMode';

describe('Phase 2 Sensors, QR Extraction & Production Locks', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Geolocation Haversine & Nearest UFSC Node', () => {
    it('computes accurate campus distances and matches BU / CTC landmarks cleanly', () => {
      const distSame = haversineDistanceMeters([-27.6002, -48.5194], [-27.6002, -48.5194]);
      expect(distSame).toBe(0);

      // Coordinates right next to Biblioteca Central (BU)
      const nearBu = findNearestCampusNode([-27.5999, -48.5198]);
      expect(nearBu.node.id).toBe('bu');
      expect(nearBu.distanceMeters).toBeLessThan(120);

      // Coordinates right next to CTC / EPS
      const nearCtc = findNearestCampusNode([-27.6004, -48.5177]);
      expect(nearCtc.node.id).toBe('eps');
      expect(nearCtc.distanceMeters).toBeLessThan(150);
    });
  });

  describe('QR Code Post Extraction & Safe Schema', () => {
    it('extracts POSTE codes from raw strings and HTTPS URLs while blocking traversal/XSS', () => {
      expect(extractQrPostCode('POSTE-BU-01')).toBe('POSTE-BU-01');
      expect(extractQrPostCode('https://ilumina.ufsc.br/poste/POSTE-RU-03')).toBe('POSTE-RU-03');
      expect(extractQrPostCode('https://ilumina.ufsc.br/?poste=POSTE-CCE-02')).toBe('POSTE-CCE-02');

      expect(QrCodeInputSchema.safeParse('https://ilumina.ufsc.br/poste/POSTE-RU-03').success).toBe(true);
      expect(QrCodeInputSchema.safeParse('https://ilumina.ufsc.br/?poste=POSTE-CCE-02').success).toBe(true);
      expect(QrCodeInputSchema.safeParse('../etc/passwd').success).toBe(false);
      expect(QrCodeInputSchema.safeParse('<script>alert(1)</script>').success).toBe(false);
    });
  });

  describe('QrCameraScanner (On-Demand Permission & Track Cleanup)', () => {
    it('requests camera only on mount, stops all MediaStream tracks on close/unmount, and handles denied permission cleanly', async () => {
      const stopMock = vi.fn();
      const mockStream = {
        getTracks: () => [{ stop: stopMock }],
      } as unknown as MediaStream;

      const getUserMediaMock = vi.fn().mockResolvedValue(mockStream);
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: getUserMediaMock },
      });

      const onDetected = vi.fn();
      const onClose = vi.fn();
      const { unmount } = render(<QrCameraScanner onDetected={onDetected} onClose={onClose} />);

      await waitFor(() => {
        expect(getUserMediaMock).toHaveBeenCalledTimes(1);
      });

      fireEvent.click(screen.getByRole('button', { name: /Fechar câmera/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(stopMock).toHaveBeenCalledTimes(1);
      unmount();

      // Permission denied renders inline accessible error without crashing
      const deniedErr = new Error('Permission denied');
      deniedErr.name = 'NotAllowedError';
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: vi.fn().mockRejectedValue(deniedErr) },
      });

      render(<QrCameraScanner onDetected={onDetected} onClose={vi.fn()} />);
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/Permissão da câmera negada/i);
      });
    });
  });

  describe('Production Environment Lockdown', () => {
    it('disables demo/bypass flags in production builds unless explicitly opted in', () => {
      expect(isDemoModeAllowed({ PROD: true, MODE: 'production' })).toBe(false);
      expect(
        isDemoModeAllowed({ PROD: true, MODE: 'production', VITE_ENABLE_DEMO_MODE: 'false' })
      ).toBe(false);
      expect(
        isDemoModeAllowed({ PROD: true, MODE: 'production', VITE_ENABLE_DEMO_MODE: 'true' })
      ).toBe(true);
      expect(isDemoModeAllowed({ PROD: false, MODE: 'development' })).toBe(true);
      expect(isDemoModeAllowed({ PROD: true, MODE: 'test' })).toBe(true);

      // In test mode IS_DEMO_ALLOWED is true so preview/studio helpers stay testable
      expect(hasPreviewBypass('?preview=app')).toBe(true);
      expect(isStudioFrameMode('?studio=iphone')).toBe(true);
      expect(
        detectPwaStandalone({
          location: { search: '' },
          navigator: { standalone: true },
        } as unknown as Window)
      ).toBe(true);
    });
  });
});

