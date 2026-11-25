import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { App } from '../App';
import {
  detectDevicePlatform,
  detectPwaStandalone,
  hasPreviewBypass,
} from '../hooks/usePwaStandalone';

describe('PWA Detection & Follow-up Install Gate (Ilumina UFSC)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('detectDevicePlatform', () => {
    it('identifies iPhone, iPad, iPadOS MacIntel touch devices, Android, and Desktop', () => {
      expect(
        detectDevicePlatform(
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
          'iPhone',
          5
        )
      ).toBe('ios');
      expect(
        detectDevicePlatform(
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
          'MacIntel',
          5
        )
      ).toBe('ios');
      expect(
        detectDevicePlatform(
          'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36',
          'Linux armv8l',
          5
        )
      ).toBe('android');
      expect(
        detectDevicePlatform(
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0',
          'MacIntel',
          0
        )
      ).toBe('desktop');
    });
  });

  describe('detectPwaStandalone & hasPreviewBypass', () => {
    it('returns false inside a standard browser window without standalone or preview flags', () => {
      const browserWin = {
        location: { search: '' },
        navigator: { standalone: false },
        document: { referrer: '' },
        matchMedia: () => ({ matches: false }),
      } as unknown as Window;

      expect(hasPreviewBypass('')).toBe(false);
      expect(detectPwaStandalone(browserWin)).toBe(false);
    });

    it('returns true for silent ?preview=app demo flag, iOS standalone, display-mode standalone, and android-app referrer', () => {
      expect(hasPreviewBypass('?preview=app')).toBe(true);
      expect(
        detectPwaStandalone({
          location: { search: '?preview=app' },
          navigator: {},
          document: { referrer: '' },
          matchMedia: () => ({ matches: false }),
        } as unknown as Window)
      ).toBe(true);

      expect(
        detectPwaStandalone({
          location: { search: '' },
          navigator: { standalone: true },
          document: { referrer: '' },
          matchMedia: () => ({ matches: false }),
        } as unknown as Window)
      ).toBe(true);

      expect(
        detectPwaStandalone({
          location: { search: '' },
          navigator: {},
          document: { referrer: '' },
          matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' }),
        } as unknown as Window)
      ).toBe(true);

      expect(
        detectPwaStandalone({
          location: { search: '' },
          navigator: {},
          document: { referrer: 'android-app://br.ufsc.ilumina' },
          matchMedia: () => ({ matches: false }),
        } as unknown as Window)
      ).toBe(true);
    });
  });

  describe('<App /> Browser Blocking & PWA Unlocking', () => {
    it('blocks Onboarding and Main App behind the fullscreen PWA gate when opened in a browser', async () => {
      render(<App forcePwaMode={false} />);

      expect(
        await screen.findByRole(
          'heading',
          { name: /Instale o Ilumina UFSC para continuar/i },
          { timeout: 4000 }
        )
      ).toBeInTheDocument();
      expect(screen.getByText(/Aberto no navegador/i)).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /Seja bem-vindo!/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /continuar no navegador/i })).not.toBeInTheDocument();

      // Switch platform instructions and verify interactive step tutorial works inside gate
      fireEvent.click(screen.getByRole('button', { name: /Android/i }));
      expect(await screen.findByText(/Abra o menu do Chrome/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Próximo passo/i }));
      expect(await screen.findByText(/Toque em "Instalar aplicativo"/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Computador/i }));
      expect(
        await screen.findByText(/Clique em Instalar na barra de endereços/i)
      ).toBeInTheDocument();

      // Clicking "Já instalei — verificar agora" while still in browser reports status feedback
      fireEvent.click(screen.getByRole('button', { name: /Já instalei — verificar agora/i }));
      expect(screen.getByRole('status')).toHaveTextContent(
        /Ainda detectamos acesso pelo navegador/i
      );
    });

    it('unlocks automatically into Ilumina UFSC onboarding when appinstalled event fires', async () => {
      render(<App forcePwaMode={false} />);

      expect(
        await screen.findByRole(
          'heading',
          { name: /Instale o Ilumina UFSC para continuar/i },
          { timeout: 4000 }
        )
      ).toBeInTheDocument();

      await act(async () => {
        window.dispatchEvent(new Event('appinstalled'));
      });

      expect(
        await screen.findByRole('heading', { name: /Seja bem-vindo!/i }, { timeout: 4000 })
      ).toBeInTheDocument();
      expect(screen.getByText(/Te apresentamos o Ilumina UFSC/i)).toBeInTheDocument();
    });

    it('enters app normally when running in standalone PWA mode', async () => {
      render(<App forcePwaMode={true} />);

      expect(
        await screen.findByRole('heading', { name: /Seja bem-vindo!/i }, { timeout: 4000 })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: /Instale o Ilumina UFSC para continuar/i })
      ).not.toBeInTheDocument();
    });
  });
});
