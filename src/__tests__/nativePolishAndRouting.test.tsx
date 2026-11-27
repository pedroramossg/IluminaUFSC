import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import {
  initNativePwaGestures,
  isInsideMapElement,
} from '../utils/nativePwaGestures';
import {
  WelcomeBackOverlay,
  getWelcomeDayPeriod,
  getWelcomeTimeTheme,
} from '../components/onboarding/WelcomeBackOverlay';
import { App } from '../App';
import { getSeedCampusState } from '../data/ufscTrindade';
import { InteractiveCrewSignUp } from '../components/onboarding/crew/InteractiveCrewSignUp';
import { BottomSheet, type SheetDetent } from '../components/ui/BottomSheet';
import { findRoute } from '../engine/routing';
import {
  INITIAL_EDGE_RATINGS,
  INITIAL_LAMP_POSTS,
  INITIAL_REPORTS,
} from '../data/ufscTrindade';

describe('Native iOS PWA Polish, WelcomeBack Dark/Time, Webmail Link, Sheet Drag & Route Calibration', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  describe('Native PWA Zoom & Gesture Guards (outside map)', () => {
    it('blocks gesturestart, multi-touch touchmove, and double-tap outside .leaflet-container while allowing them inside map', () => {
      const cleanup = initNativePwaGestures();

      const outsideEl = document.createElement('div');
      const mapEl = document.createElement('div');
      mapEl.className = 'leaflet-container';
      const mapInner = document.createElement('div');
      mapEl.appendChild(mapInner);
      document.body.append(outsideEl, mapEl);

      expect(isInsideMapElement(outsideEl)).toBe(false);
      expect(isInsideMapElement(mapInner)).toBe(true);

      // 1. gesturestart blocked outside map, allowed inside map
      const gestureOutside = new Event('gesturestart', { bubbles: true, cancelable: true });
      outsideEl.dispatchEvent(gestureOutside);
      expect(gestureOutside.defaultPrevented).toBe(true);

      const gestureInside = new Event('gesturestart', { bubbles: true, cancelable: true });
      mapInner.dispatchEvent(gestureInside);
      expect(gestureInside.defaultPrevented).toBe(false);

      // 2. Multi-touch pinch touchmove blocked outside map, allowed inside map
      const touchMoveOutside = new Event('touchmove', { bubbles: true, cancelable: true });
      Object.defineProperty(touchMoveOutside, 'touches', { value: [{ clientX: 10 }, { clientX: 20 }] });
      outsideEl.dispatchEvent(touchMoveOutside);
      expect(touchMoveOutside.defaultPrevented).toBe(true);

      const touchMoveInside = new Event('touchmove', { bubbles: true, cancelable: true });
      Object.defineProperty(touchMoveInside, 'touches', { value: [{ clientX: 10 }, { clientX: 20 }] });
      mapInner.dispatchEvent(touchMoveInside);
      expect(touchMoveInside.defaultPrevented).toBe(false);

      // 3. Double-tap touchend blocked outside map on non-control elements
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-27T12:00:00.000Z'));

      const firstTap = new Event('touchend', { bubbles: true, cancelable: true });
      Object.defineProperty(firstTap, 'changedTouches', { value: [{ clientX: 100, clientY: 100 }] });
      outsideEl.dispatchEvent(firstTap);
      expect(firstTap.defaultPrevented).toBe(false);

      vi.advanceTimersByTime(150);
      const secondTap = new Event('touchend', { bubbles: true, cancelable: true });
      Object.defineProperty(secondTap, 'changedTouches', { value: [{ clientX: 104, clientY: 102 }] });
      outsideEl.dispatchEvent(secondTap);
      expect(secondTap.defaultPrevented).toBe(true);

      cleanup();
    });
  });

  describe('WelcomeBackOverlay (Time-of-Day, Dark Mode & Eager Render Without Skeleton)', () => {
    it('classifies morning (08h), afternoon (14h), and night (21h) themes cleanly and renders dark mode', () => {
      expect(getWelcomeDayPeriod(new Date(2026, 10, 27, 8, 0))).toBe('morning');
      expect(getWelcomeDayPeriod(new Date(2026, 10, 27, 14, 0))).toBe('afternoon');
      expect(getWelcomeDayPeriod(new Date(2026, 10, 27, 21, 0))).toBe('night');

      const nightDarkTheme = getWelcomeTimeTheme('night', true);
      expect(nightDarkTheme.greeting).toBe('Boa noite');
      expect(nightDarkTheme.defaultHint).toContain('NOITE');
      expect(nightDarkTheme.backdropGradient).toContain('#05080F');

      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 10, 27, 21, 15));

      render(
        <WelcomeBackOverlay
          userName="Pedro Ramos"
          timeSlot="21h–23h"
          safeRoutesCount={8}
          dark={true}
          onContinue={() => {}}
        />
      );

      const screenEl = screen.getByTestId('welcome-back-screen');
      expect(screenEl).toHaveAttribute('data-day-period', 'night');
      expect(screenEl).toHaveAttribute('data-theme-mode', 'dark');
      expect(screen.getByRole('heading', { name: /Boa noite, Pedro/i })).toBeInTheDocument();
    });

    it('renders WelcomeBackOverlay immediately for returning authenticated users without flashing TabSkeleton', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 10, 27, 9, 30));

      const seed = getSeedCampusState();
      render(
        <App
          forcePwaMode={true}
          initialState={{
            ...seed,
            onboardingCompleted: true,
            darkMode: true,
            userSession: {
              name: 'Pedro Ramos',
              ufscEmail: 'pedro@grad.ufsc.br',
              affiliation: 'SIN • UFSC',
              verifiedAt: '2026-11-27T10:00:00Z',
            },
          }}
        />
      );

      expect(screen.getByTestId('welcome-back-screen')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /Bom dia, Pedro/i })).toBeInTheDocument();
      expect(screen.queryByRole('status', { name: /Preparando seu campus/i })).not.toBeInTheDocument();
    });
  });

  describe('UFSC Webmail Discovery Link in Login', () => {
    it('renders https://webmail.ufsc.br link directly under the institutional email field', () => {
      render(
        <InteractiveCrewSignUp
          name=""
          onNameChange={() => {}}
          ufscEmail=""
          onUfscEmailChange={() => {}}
          affiliation=""
          onAffiliationChange={() => {}}
          lgpdAccepted={false}
          onLgpdAcceptedChange={() => {}}
          error={null}
          errorShakeKey={0}
          isVerifying={false}
          checklistStep={0}
          onAutofillDemo={() => {}}
          onSubmit={(e) => e?.preventDefault()}
          onBack={() => {}}
        />
      );

      const webmailLink = screen.getByRole('link', { name: /webmail\.ufsc\.br/i });
      expect(webmailLink).toHaveAttribute('href', 'https://webmail.ufsc.br');
      expect(webmailLink).toHaveAttribute('target', '_blank');
      expect(webmailLink).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  describe('Apple Maps Style BottomSheet Whole-Box Drag & Opaque Skirt', () => {
    it('expands when dragged upward from inside the sheet body and includes opaque bottom skirt', () => {
      function TestSheet() {
        const [detent, setDetent] = useState<SheetDetent>('medium');
        return (
          <BottomSheet detent={detent} onDetentChange={setDetent} dark={true}>
            <div data-testid="sheet-inner-box" style={{ height: 300 }}>
              Conteúdo arrastável do painel
            </div>
          </BottomSheet>
        );
      }

      render(<TestSheet />);

      const sheet = screen.getByTestId('bottom-sheet');
      const body = screen.getByTestId('sheet-inner-box');

      expect(sheet).toHaveAttribute('data-detent', 'medium');
      expect(sheet.className).toContain('after:top-full');
      expect(sheet.className).toContain('after:bg-[#0B1120]');

      fireEvent.touchStart(body, { touches: [{ clientX: 150, clientY: 360 }] });
      fireEvent.touchMove(body, { touches: [{ clientX: 150, clientY: 260 }] });
      fireEvent.touchEnd(body, { changedTouches: [{ clientX: 150, clientY: 220 }] });

      expect(sheet).toHaveAttribute('data-detent', 'expanded');

      fireEvent.touchStart(body, { touches: [{ clientX: 150, clientY: 200 }] });
      fireEvent.touchMove(body, { touches: [{ clientX: 150, clientY: 310 }] });
      fireEvent.touchEnd(body, { changedTouches: [{ clientX: 150, clientY: 360 }] });

      expect(sheet).toHaveAttribute('data-detent', 'medium');
    });
  });

  describe('UFSC Trindade Brightest vs Fastest Route Calibration', () => {
    it('produces distinct safer illuminated vs shorter faster paths across main UFSC campus pairs', () => {
      const pairs: Array<[string, string]> = [
        ['bu', 'ru'],
        ['cfm', 'eps'],
        ['ru', 'eps'],
        ['bu', 'eps'],
        ['cce', 'eps'],
        ['cce', 'ru'],
        ['cfm', 'elase'],
      ];

      for (const [originId, destId] of pairs) {
        const brightest = findRoute(
          originId,
          destId,
          'brightest',
          INITIAL_LAMP_POSTS,
          INITIAL_EDGE_RATINGS,
          INITIAL_REPORTS
        );
        const fastest = findRoute(
          originId,
          destId,
          'fastest',
          INITIAL_LAMP_POSTS,
          INITIAL_EDGE_RATINGS,
          INITIAL_REPORTS
        );

        expect(brightest.path).not.toEqual(fastest.path);
        expect(brightest.illuminationPercentage).toBeGreaterThan(fastest.illuminationPercentage);
        expect(fastest.distanceMeters).toBeLessThanOrEqual(brightest.distanceMeters);
        expect(brightest.hasDarkWarning).toBe(false);
      }
    });
  });
});
