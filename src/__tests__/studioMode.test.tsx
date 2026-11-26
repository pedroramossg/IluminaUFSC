import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { StudioIphoneStage } from '../components/studio/StudioIphoneStage';
import { StudioTouchOverlay } from '../components/studio/StudioTouchOverlay';
import {
  buildStudioIframeSrc,
  getInitialStudioCursorMode,
  isDarkRgb,
  isStudioFrameMode,
  isStudioInnerMode,
  parseFirstCssColor,
} from '../utils/studioMode';

describe('iPhone Studio Recording Mode', () => {
  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.studioInner;
    delete document.documentElement.dataset.studioCursor;
    vi.restoreAllMocks();
  });

  describe('studioMode helpers', () => {
    it('distinguishes outer studio=iphone frame from inner studioInner=1 frame without recursion', () => {
      expect(isStudioFrameMode('?studio=iphone')).toBe(true);
      expect(isStudioFrameMode('?preview=app&studio=iphone')).toBe(true);
      expect(isStudioFrameMode('?studio=iphone&studioInner=1')).toBe(false);
      expect(isStudioFrameMode('')).toBe(false);

      expect(isStudioInnerMode('?studioInner=1')).toBe(true);
      expect(isStudioInnerMode('?preview=app&studioInner=1')).toBe(true);
      expect(isStudioInnerMode('?studio=iphone')).toBe(false);
    });

    it('parses cursor mode with touch as safe default and builds recursion-safe iframe URLs', () => {
      expect(getInitialStudioCursorMode('')).toBe('touch');
      expect(getInitialStudioCursorMode('?studioCursor=ripple')).toBe('ripple');
      expect(getInitialStudioCursorMode('?studioCursor=invalid')).toBe('touch');

      const appSrc = buildStudioIframeSrc('/', '?preview=app&studio=iphone', {
        previewApp: true,
        cursorMode: 'touch',
      });
      expect(appSrc).toContain('studioInner=1');
      expect(appSrc).toContain('preview=app');
      expect(appSrc).toContain('studioCursor=touch');
      expect(appSrc).not.toContain('studio=iphone');

      const gateSrc = buildStudioIframeSrc('/', '?preview=app&studio=iphone', {
        previewApp: false,
        cursorMode: 'ripple',
        resetNonce: 2,
      });
      expect(gateSrc).toContain('studioInner=1');
      expect(gateSrc).toContain('_r=2');
      expect(gateSrc).not.toContain('preview=app');
      expect(gateSrc).not.toContain('studio=iphone');
    });

    it('parses hex, rgb/rgba, gradients, and classifies surface luminance cleanly', () => {
      expect(parseFirstCssColor('transparent')).toBeNull();
      expect(parseFirstCssColor('rgba(0, 0, 0, 0)')).toBeNull();
      expect(parseFirstCssColor('#FFF')).toEqual([255, 255, 255]);
      expect(parseFirstCssColor('rgba(215, 236, 255, 0.95)')).toEqual([215, 236, 255]);
      expect(
        parseFirstCssColor('linear-gradient(180deg, #CDE7FF 0%, #FFFFFF 100%)')
      ).toEqual([205, 231, 255]);

      expect(isDarkRgb([10, 10, 10])).toBe(true);
      expect(isDarkRgb([37, 99, 235])).toBe(true);
      expect(isDarkRgb([234, 239, 246])).toBe(false);
    });
  });

  describe('<StudioIphoneStage />', () => {
    it('renders 9:41 iOS status bar, isolated iframe, flow switch, live cursor mode, backdrops, and H HUD toggle', () => {
      render(<StudioIphoneStage />);

      expect(screen.getByText('9:41')).toBeInTheDocument();
      const statusBar = screen.getByLabelText('Barra de status do iPhone');
      expect(statusBar).toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)' });

      const iframe = screen.getByTitle('Ilumina UFSC — Simulação iPhone') as HTMLIFrameElement;
      expect(iframe.className).toContain('h-[874px]');
      const initialSrc = iframe.getAttribute('src') ?? '';
      expect(initialSrc).toContain('studioInner=1');
      expect(initialSrc).not.toContain('studio=iphone');

      // Toggle Gate PWA vs App (Demo) updates iframe flow cleanly
      fireEvent.click(screen.getByRole('button', { name: /Gate PWA/i }));
      expect(iframe.getAttribute('src')).not.toContain('preview=app');

      fireEvent.click(screen.getByRole('button', { name: /App \(Demo\)/i }));
      expect(iframe.getAttribute('src')).toContain('preview=app');

      // Cursor switch sends postMessage without reloading the iframe src
      const srcBeforeCursor = iframe.getAttribute('src');
      const postSpy = vi.fn();
      Object.defineProperty(iframe, 'contentWindow', {
        value: { postMessage: postSpy },
        configurable: true,
      });

      fireEvent.click(screen.getByRole('button', { name: /Só clique/i }));
      expect(iframe.getAttribute('src')).toBe(srcBeforeCursor);
      expect(postSpy).toHaveBeenCalledWith(
        { type: 'ILUMINA_STUDIO_CURSOR', mode: 'ripple' },
        window.location.origin
      );

      // Backdrop switcher updates stage background (e.g. Chroma key green)
      fireEvent.click(screen.getByRole('button', { name: /Chroma/i }));
      expect(screen.getByTestId('studio-iphone-stage')).toHaveStyle({
        backgroundColor: 'rgb(0, 255, 0)',
      });

      // Hide HUD button hides dock and H key restores it
      fireEvent.click(screen.getByRole('button', { name: /Ocultar \(H\)/i }));
      expect(
        screen.queryByRole('complementary', { name: /Controles do modo Studio/i })
      ).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Mostrar controles \(H\)/i })).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'h' });
      expect(
        screen.getByRole('complementary', { name: /Controles do modo Studio/i })
      ).toBeInTheDocument();
    });
  });

  describe('<StudioTouchOverlay />', () => {
    it('sets studio dataset attributes, updates cursor mode via postMessage, and renders tap ripples', () => {
      render(<StudioTouchOverlay />);

      expect(document.documentElement.dataset.studioInner).toBe('true');
      expect(document.documentElement.dataset.studioCursor).toBe('touch');

      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { type: 'ILUMINA_STUDIO_CURSOR', mode: 'ripple' },
            origin: window.location.origin,
          })
        );
      });
      expect(document.documentElement.dataset.studioCursor).toBe('ripple');

      const overlay = screen.getByTestId('studio-touch-overlay');
      fireEvent.pointerDown(window, { clientX: 120, clientY: 260 });
      expect(overlay.querySelector('.studio-tap-ripple')).toBeInTheDocument();
    });
  });
});

