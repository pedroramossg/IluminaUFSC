import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CampusStoreProvider } from '../hooks/useCampusStore';
import { ExploreTab } from '../components/explore/ExploreTab';
import { LightsTab } from '../components/lights/LightsTab';
import { ReportsTab } from '../components/reports/ReportsTab';
import { ProfileSheet } from '../components/profile/ProfileSheet';
import { App } from '../App';
import { getSeedCampusState } from '../data/ufscTrindade';
import { CAMPUS_STORAGE_KEY } from '../security/storage';
import type { PersistedCampusState } from '../types/campus';

function createVerifiedState(): PersistedCampusState {
  const state = getSeedCampusState();
  return {
    ...state,
    onboardingCompleted: true,
    selectedBuildings: ['bu', 'ru', 'cce'],
    timeSlot: '21h–23h',
    userSession: {
      name: 'Mariana Silva',
      ufscEmail: 'mariana.silva@grad.ufsc.br',
      affiliation: 'Ciência da Computação • 6ª fase UFSC',
      verifiedAt: '2026-11-16T20:00:00Z',
      womenSpaceStatus: 'verified',
      lgpdAcceptedAt: '2026-11-16T20:00:00Z',
      lgpdTermsVersion: '2026-11',
    },
  };
}

describe('Task 5: Explore, Lights QR Reporter, Reports, ProfileSheet & App Shell', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('ExploreTab', () => {
    it('renders verified greeting, hero route summary, quick safe routes, rating bar, and triggers navigation', () => {
      const state = createVerifiedState();
      const onOpenMap = vi.fn();
      const onOpenLights = vi.fn();
      const onOpenReports = vi.fn();
      const onOpenProfile = vi.fn();
      const onNotify = vi.fn();

      render(
        <CampusStoreProvider initialState={state}>
          <ExploreTab
            onOpenMap={onOpenMap}
            onOpenLights={onOpenLights}
            onOpenReports={onOpenReports}
            onOpenProfile={onOpenProfile}
            onNotify={onNotify}
          />
        </CampusStoreProvider>
      );

      expect(screen.getByText(/Mariana/i)).toBeInTheDocument();
      expect(screen.queryByText('Gov.br')).not.toBeInTheDocument();
      expect(screen.getByText(/Campus em Grupo/i)).toBeInTheDocument();

      // Profile trigger button >= 44px
      const profileBtn = screen.getByRole('button', { name: /Abrir perfil/i });
      expect(profileBtn.className).toMatch(/min-h-\[44px\]/);
      fireEvent.click(profileBtn);
      expect(onOpenProfile).toHaveBeenCalledTimes(1);

      // Primary hero CTA to Map
      const heroMapBtn = screen.getByRole('button', { name: /Abrir rota no Mapa/i });
      fireEvent.click(heroMapBtn);
      expect(onOpenMap).toHaveBeenCalledTimes(1);

      // Rate edge lighting optimistically (rating 5)
      const rateBtn5 = screen.getByRole('button', { name: /Avaliar trecho com nota 5 de 5/i });
      fireEvent.click(rateBtn5);
      const storedAfterRate = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(storedAfterRate.edgeRatings['edge-bu-reitoria'].count).toBeGreaterThan(
        state.edgeRatings['edge-bu-reitoria'].count
      );
      expect(onNotify).toHaveBeenCalled();

      // Quick safe corridor card selects endpoints and opens Map
      const quickRouteCard = screen.getByRole('button', { name: /BU → Praça Santos Dumont/i });
      fireEvent.click(quickRouteCard);
      const storedAfterQuick = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(storedAfterQuick.activeOriginId).toBe('bu');
      expect(storedAfterQuick.activeDestinationId).toBe('santos_dumont');
      expect(onOpenMap).toHaveBeenCalledTimes(2);
    });
  });

  describe('LightsTab (QR Lamp Post Reporter)', () => {
    it('selects POSTE-BU-01 and tapping Queimado updates post status and route state optimistically', () => {
      const state = createVerifiedState();
      const onOpenMap = vi.fn();
      const onNotify = vi.fn();

      render(
        <CampusStoreProvider initialState={state}>
          <LightsTab onOpenMap={onOpenMap} onNotify={onNotify} />
        </CampusStoreProvider>
      );

      // Quick-select POSTE-BU-01 pill
      const quickPill = screen.getByRole('button', { name: /^POSTE-BU-01$/i });
      fireEvent.click(quickPill);

      const initialBanner = screen.getByText(/Rota iluminada atual:/i).textContent;

      // Tap Queimado button
      const queimadoBtn = screen.getByRole('button', { name: /^Queimado$/i });
      expect(queimadoBtn.className).toMatch(/min-h-\[44px\]/);
      fireEvent.click(queimadoBtn);

      expect(queimadoBtn).toHaveAttribute('aria-pressed', 'true');
      expect(onNotify).toHaveBeenCalledWith(expect.stringMatching(/POSTE-BU-01.*Queimado/i));
      const updatedBanner = screen.getByText(/Rota iluminada atual:/i).textContent;
      expect(updatedBanner).not.toBe(initialBanner);

      // Persisted optimistically in localStorage
      const stored = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      const post = stored.posts.find((p: { id: string }) => p.id === 'POSTE-BU-01');
      expect(post?.status).toBe('queimado');

      // Directory filter shows burned post under Queimados filter
      const burnedFilter = screen.getByRole('button', { name: /Queimados/i });
      fireEvent.click(burnedFilter);
      const directoryList = screen.getByRole('list');
      expect(within(directoryList).getByText(/Poste BU Entrada Oeste/i)).toBeInTheDocument();
    });

    it('validates manual QR code input fail-fast via QrCodeInputSchema and blocks malicious/invalid inputs', () => {
      const state = createVerifiedState();

      render(
        <CampusStoreProvider initialState={state}>
          <LightsTab onOpenMap={vi.fn()} />
        </CampusStoreProvider>
      );

      const qrInput = screen.getByLabelText(/Código QR do poste/i) as HTMLInputElement;
      const scanBtn = screen.getByRole('button', { name: /Ler QR/i });

      // Malicious XSS attempt
      fireEvent.change(qrInput, { target: { value: '<script>alert(1)</script>' } });
      fireEvent.click(scanBtn);

      expect(screen.getByRole('alert')).toHaveTextContent(/inválido|formato/i);

      // Path traversal attempt
      fireEvent.change(qrInput, { target: { value: '../etc/passwd' } });
      fireEvent.click(scanBtn);
      expect(screen.getByRole('alert')).toBeInTheDocument();

      // Valid QR code selects target post
      fireEvent.change(qrInput, { target: { value: 'POSTE-RU-03' } });
      fireEvent.click(scanBtn);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText(/Atualizar status de POSTE-RU-03/i)).toBeInTheDocument();
    });
  });

  describe('ReportsTab (Emergency Dialog, Zod XSS Defense, Safe Upload & Feed)', () => {
    it('opens explicit confirmation dialog with real tel:+554837219555, tel:190 and location share without auto-dialing', async () => {
      const state = createVerifiedState();
      const onNotify = vi.fn();

      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: writeTextMock },
      });

      render(
        <CampusStoreProvider initialState={state}>
          <ReportsTab onNotify={onNotify} />
        </CampusStoreProvider>
      );

      // Emergency trigger must remain a BUTTON (never direct tel: on first tap)
      const emergencyTrigger = screen.getByRole('button', { name: /Emergência UFSC \/ 190/i });
      expect(emergencyTrigger.tagName).toBe('BUTTON');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Clicking opens confirmation dialog with real callable links + location share (no "simulado")
      fireEvent.click(emergencyTrigger);
      const dialog = screen.getByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(within(dialog).queryByText(/simulado/i)).not.toBeInTheDocument();

      const ufscTelLink = within(dialog).getByRole('link', {
        name: /Ligar Segurança UFSC.*3721-9555/i,
      });
      const pmTelLink = within(dialog).getByRole('link', {
        name: /Ligar Polícia Militar.*190/i,
      });
      expect(ufscTelLink).toHaveAttribute('href', 'tel:+554837219555');
      expect(pmTelLink).toHaveAttribute('href', 'tel:190');

      // Share location button produces Google Maps URL feedback without auto-closing
      const shareLocationBtn = within(dialog).getByRole('button', {
        name: /Compartilhar minha localização/i,
      });
      fireEvent.click(shareLocationBtn);

      await waitFor(() => {
        expect(
          within(dialog).getByRole('link', { name: /maps\.google\.com\/\?q=/i })
        ).toBeInTheDocument();
      });

      fireEvent.click(within(dialog).getByRole('button', { name: /^Cancelar$/i }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('blocks XSS payloads with inline role="alert" and appends valid confidential reports to feed', () => {
      const state = createVerifiedState();
      const onNotify = vi.fn();

      render(
        <CampusStoreProvider initialState={state}>
          <ReportsTab onNotify={onNotify} />
        </CampusStoreProvider>
      );

      const locationInput = screen.getByLabelText(/Local no campus/i) as HTMLInputElement;
      const descInput = screen.getByLabelText(/Descrição/i) as HTMLTextAreaElement;
      const submitBtn = screen.getByRole('button', { name: /Enviar denúncia segura/i });

      // 1. XSS payload blocked fail-fast
      fireEvent.change(locationInput, { target: { value: 'Passarela CCE' } });
      fireEvent.change(descInput, { target: { value: '<script>alert(1)</script>' } });
      fireEvent.click(submitBtn);

      expect(screen.getByRole('alert')).toHaveTextContent(/inválidos|scripts/i);
      const feedList = screen.getByRole('list');
      expect(within(feedList).queryByText('<script>alert(1)</script>')).not.toBeInTheDocument();

      // 1b. javascript: scheme blocked fail-fast
      fireEvent.change(descInput, { target: { value: 'Veja detalhes em javascript:alert(1)' } });
      fireEvent.click(submitBtn);
      expect(screen.getByRole('alert')).toHaveTextContent(/inválidos|scripts/i);
      expect(within(feedList).queryByText(/javascript:alert/i)).not.toBeInTheDocument();

      // 2. Valid report appends to community feed
      fireEvent.change(descInput, {
        target: { value: 'Dois postes apagados perto da passarela do CCE após as 21h.' },
      });
      fireEvent.click(submitBtn);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(
        within(feedList).getByText('Dois postes apagados perto da passarela do CCE após as 21h.')
      ).toBeInTheDocument();
      expect(onNotify).toHaveBeenCalled();

      // Persisted cleanly in localStorage
      const stored = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(stored.reports[0].locationName).toBe('Passarela CCE');
      expect(stored.reports[0].isConfidential).toBe(true);
    });

    it('rejects spoofed/oversized evidence files via validateEvidenceImage while preserving form state', async () => {
      const state = createVerifiedState();

      render(
        <CampusStoreProvider initialState={state}>
          <ReportsTab />
        </CampusStoreProvider>
      );

      const locationInput = screen.getByLabelText(/Local no campus/i) as HTMLInputElement;
      const descInput = screen.getByLabelText(/Descrição/i) as HTMLTextAreaElement;
      fireEvent.change(locationInput, { target: { value: 'Entrada RU' } });
      fireEvent.change(descInput, { target: { value: 'Poste com fiação exposta e luz falhando.' } });

      const fileInput = screen.getByLabelText(/Anexar foto de evidência/i) as HTMLInputElement;
      const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
      const spoofedFile = new File([exeBytes], 'evil.jpg', { type: 'image/jpeg' });

      fireEvent.change(fileInput, { target: { files: [spoofedFile] } });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/magic bytes|inválido/i);
      });

      // Form inputs remain intact
      expect(locationInput.value).toBe('Entrada RU');
      expect(descInput.value).toBe('Poste com fiação exposta e luz falhando.');

      // Reject > 5 MB file
      const oversizedBytes = new Uint8Array(5 * 1024 * 1024 + 1);
      oversizedBytes[0] = 0xff;
      oversizedBytes[1] = 0xd8;
      oversizedBytes[2] = 0xff;
      const oversizedFile = new File([oversizedBytes], 'huge.jpg', { type: 'image/jpeg' });
      fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/5MB/i);
      });

      // Accept valid JPEG magic bytes (EXIF-stripped via fallback in jsdom)
      const validJpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
      const validFile = new File([validJpegBytes], 'evidence.jpg', { type: 'image/jpeg' });
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      await waitFor(() => {
        expect(screen.getByText(/Metadados EXIF removidos com segurança/i)).toBeInTheDocument();
      });

      // Submit the validated report with attached EXIF-stripped JPEG thumbnail
      const submitBtn = screen.getByRole('button', { name: /Enviar denúncia segura/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        const thumbImg = screen.getByAltText(/Evidência em Entrada RU/i) as HTMLImageElement;
        expect(thumbImg).toBeInTheDocument();
        expect(thumbImg.getAttribute('src')).toMatch(/^data:image\/(webp|jpeg);base64,/);
      });
    });
  });

  describe('ProfileSheet (Verified UFSC Email, Women Trust Circle & LGPD Deletion)', () => {
    it('displays verified @ufsc.br email without CPF, supports Women Trust Circle vouching, session reset, demo reset and 2-step LGPD account deletion', async () => {
      const state = createVerifiedState();
      // Add a custom report so we can verify resetSessionOnly preserves campus data vs resetAllDemoData restores seed
      state.reports = [
        {
          id: 'rep-custom-1',
          category: 'iluminacao',
          locationName: 'Praça da Cidadania',
          description: 'Lâmpada queimada no poste central',
          isConfidential: true,
          createdAt: '2026-11-16T21:00:00Z',
          status: 'pendente',
        },
        ...state.reports,
      ];

      const onClose = vi.fn();
      const onNotify = vi.fn();

      const { rerender } = render(
        <CampusStoreProvider initialState={state}>
          <ProfileSheet isOpen={true} onClose={onClose} onNotify={onNotify} />
        </CampusStoreProvider>
      );

      expect(screen.getByText('mariana.silva@grad.ufsc.br')).toBeInTheDocument();
      expect(screen.getByText(/Círculo de Confiança/i)).toBeInTheDocument();

      // Women's Space Trust Circle vouching rejects invalid email and accepts valid @ufsc.br peer
      const vouchInput = screen.getByLabelText(/E-mail @ufsc\.br da colega/i);
      const vouchBtn = screen.getByRole('button', { name: /Confirmar colega/i });
      fireEvent.change(vouchInput, { target: { value: 'externa@gmail.com' } });
      fireEvent.click(vouchBtn);
      expect(screen.getByRole('alert')).toHaveTextContent(/ufsc\.br/i);

      fireEvent.change(vouchInput, { target: { value: 't.silva@grad.ufsc.br' } });
      fireEvent.click(vouchBtn);
      await waitFor(() => {
        expect(
          screen.getByText(/Confirmação local registrada.*t\.silva@grad\.ufsc\.br/i)
        ).toBeInTheDocument();
      });

      // Toggle Dark Mode, Night Map and Haptics switches
      const darkModeSwitch = screen.getByRole('switch', { name: /Modo Escuro/i });
      const nightSwitch = screen.getByRole('switch', { name: /Luz Noturna no mapa/i });
      const hapticsSwitch = screen.getByRole('switch', { name: /Feedback tátil/i });
      expect(darkModeSwitch).toHaveAttribute('aria-checked', 'false');
      expect(nightSwitch).toHaveAttribute('aria-checked', 'false');
      expect(hapticsSwitch).toHaveAttribute('aria-checked', 'true');

      fireEvent.click(darkModeSwitch);
      fireEvent.click(nightSwitch);
      fireEvent.click(hapticsSwitch);
      expect(darkModeSwitch).toHaveAttribute('aria-checked', 'true');
      expect(nightSwitch).toHaveAttribute('aria-checked', 'true');
      expect(hapticsSwitch).toHaveAttribute('aria-checked', 'false');

      // 1. Encerrar sessão UFSC -> resets session/onboarding only, preserves reports
      fireEvent.click(screen.getByRole('button', { name: /Encerrar sessão UFSC/i }));
      expect(onClose).toHaveBeenCalledTimes(1);

      let stored = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(stored.onboardingCompleted).toBe(false);
      expect(stored.userSession).toBeNull();
      expect(stored.reports[0].id).toBe('rep-custom-1');

      // 2. Demo reset restores initial seed
      rerender(
        <CampusStoreProvider initialState={state}>
          <ProfileSheet isOpen={true} onClose={onClose} onNotify={onNotify} />
        </CampusStoreProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: /Resetar dados demo/i }));
      fireEvent.click(screen.getByRole('button', { name: /Confirmar restauração/i }));
      stored = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(stored.onboardingCompleted).toBe(false);
      expect(stored.reports.length).toBe(getSeedCampusState().reports.length);
      expect(stored.reports[0].id).toBe('rep-init-1');

      // 3. 2-step LGPD Account Deletion erases persisted state completely
      rerender(
        <CampusStoreProvider initialState={state}>
          <ProfileSheet isOpen={true} onClose={onClose} onNotify={onNotify} />
        </CampusStoreProvider>
      );
      fireEvent.click(screen.getByRole('button', { name: /Excluir minha conta e dados \(LGPD\)/i }));
      fireEvent.click(screen.getByRole('button', { name: /Confirmar exclusão definitiva/i }));
      await waitFor(() => {
        expect(onNotify).toHaveBeenCalledWith(expect.stringMatching(/excluídos conforme a LGPD/i));
      });
      expect(localStorage.getItem(CAMPUS_STORAGE_KEY)).toBeNull();
    });
  });

  describe('App Integration Smoke Tests', () => {
    it('renders OnboardingFlow when unverified', async () => {
      render(<App />);
      expect(
        await screen.findByRole('heading', { name: /Seja bem-vindo!/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/Te apresentamos o Ilumina UFSC/i)).toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    });

    it('renders 4-tab shell when verified, preserves single-sheet rule across tab switches', async () => {
      const verifiedState = createVerifiedState();
      localStorage.setItem(CAMPUS_STORAGE_KEY, JSON.stringify(verifiedState));

      render(<App />);

      // Returning verified user sees the WelcomeBackOverlay first, then enters Explorar
      const enterCampusBtn = await screen.findByRole('button', { name: /Entrar no campus/i });
      fireEvent.click(enterCampusBtn);

      // Starts in Explorar tab with 4-tab FloatingTabBar
      const tabs = await screen.findAllByRole('tab');
      expect(tabs).toHaveLength(4);
      expect(await screen.findByText(/Mariana/i)).toBeInTheDocument();
      expect(screen.queryAllByTestId('bottom-sheet')).toHaveLength(0);

      // Open ProfileSheet from Explorar -> strictly 1 modal BottomSheet, then dismiss via close button
      fireEvent.click(screen.getByRole('button', { name: /Abrir perfil/i }));
      expect(await screen.findAllByTestId('bottom-sheet', {}, { timeout: 10000 })).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: /Fechar perfil/i }));
      expect(screen.queryAllByTestId('bottom-sheet')).toHaveLength(0);

      // Switch to Mapa -> MapTab renders its own single non-modal RouteSheet
      fireEvent.click(screen.getByRole('tab', { name: /Mapa/i }));
      expect(await screen.findByTestId('campus-map')).toBeInTheDocument();
      expect(screen.getAllByTestId('bottom-sheet')).toHaveLength(1);

      // Switch to Postes
      fireEvent.click(screen.getByRole('tab', { name: /Postes/i }));
      expect(await screen.findByText(/Postes & QR Code/i)).toBeInTheDocument();
      expect(screen.queryAllByTestId('bottom-sheet')).toHaveLength(0);

      // Switch to Denúncias
      fireEvent.click(screen.getByRole('tab', { name: /Denúncias/i }));
      expect(await screen.findByText(/Denúncias & Emergência/i)).toBeInTheDocument();

      // Switch back to Explorar, open ProfileSheet and reset session -> returns cleanly to OnboardingFlow
      fireEvent.click(screen.getByRole('tab', { name: /Explorar/i }));
      fireEvent.click(await screen.findByRole('button', { name: /Abrir perfil/i }));
      fireEvent.click(await screen.findByRole('button', { name: /Encerrar sessão UFSC/i }));

      expect(
        await screen.findByRole('heading', { name: /Seja bem-vindo!/i })
      ).toBeInTheDocument();
    }, 15000);
  });

  describe('Opal Dark Mode (Light-by-Default + Avatar Quick Toggle + Settings Switch)', () => {
    it('defaults to light theme even when isNightMap is true, and toggles dark mode via Avatar quick button and ProfileSheet switch', async () => {
      const verifiedState = createVerifiedState();
      verifiedState.isNightMap = true;
      localStorage.setItem(CAMPUS_STORAGE_KEY, JSON.stringify(verifiedState));

      render(<App />);

      // App starts primordially in light mode (ignores OS & isNightMap)
      expect(document.documentElement.dataset.theme).toBe('light');

      const enterCampusBtn = await screen.findByRole('button', { name: /Entrar no campus/i });
      fireEvent.click(enterCampusBtn);

      // Quick toggle beside avatar in ExploreTab (>= 44px)
      const quickToggle = await screen.findByRole('button', { name: /Ativar modo escuro/i });
      expect(quickToggle.className).toMatch(/min-w-\[44px\]/);
      expect(quickToggle.className).toMatch(/min-h-\[44px\]/);
      fireEvent.click(quickToggle);

      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(screen.getByRole('button', { name: /Ativar modo claro/i })).toBeInTheDocument();
      const storedAfterToggle = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(storedAfterToggle.darkMode).toBe(true);

      // ProfileSheet switch toggles darkMode back to light
      fireEvent.click(screen.getByRole('button', { name: /Abrir perfil/i }));
      const darkSwitch = await screen.findByRole('switch', { name: /Modo Escuro/i });
      expect(darkSwitch).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(darkSwitch);
      expect(darkSwitch).toHaveAttribute('aria-checked', 'false');
      expect(document.documentElement.dataset.theme).toBe('light');
    });

    it('supports tagging burned lamp post as depredacao_festa in LightsTab and displays Campus a noite presets in ExploreTab', () => {
      const state = createVerifiedState();
      render(
        <CampusStoreProvider initialState={state}>
          <LightsTab onOpenMap={vi.fn()} />
        </CampusStoreProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: /Depredado \(pós-festa\)/i }));
      const storedAfterVandalism = JSON.parse(localStorage.getItem(CAMPUS_STORAGE_KEY) || '{}');
      expect(storedAfterVandalism.posts[0].status).toBe('queimado');
      expect(storedAfterVandalism.posts[0].burnReason).toBe('depredacao_festa');
      expect(screen.getAllByText(/Depredação pós-festa/i).length).toBeGreaterThan(0);

      render(
        <CampusStoreProvider initialState={state}>
          <ExploreTab
            onOpenMap={vi.fn()}
            onOpenLights={vi.fn()}
            onOpenReports={vi.fn()}
            onOpenProfile={vi.fn()}
          />
        </CampusStoreProvider>
      );

      expect(screen.getByText(/Campus à noite/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /BU 24h/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /CDS Noturno/i })).toBeInTheDocument();
    });

    it('dynamically anchors safe route suggestions to activeOriginId and navigates interactive PWA install guide in ProfileSheet', async () => {
      const state = createVerifiedState();
      state.activeOriginId = 'eps';
      state.activeDestinationId = 'bu';

      render(
        <CampusStoreProvider initialState={state}>
          <ExploreTab
            onOpenMap={vi.fn()}
            onOpenLights={vi.fn()}
            onOpenReports={vi.fn()}
            onOpenProfile={vi.fn()}
          />
          <ProfileSheet isOpen={true} onClose={vi.fn()} />
        </CampusStoreProvider>
      );

      // ExploreTab suggests genuinely safe routes departing from CTC / EPS (the first point of planned route)
      expect(screen.getAllByText(/Saindo de CTC \/ EPS/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/^CTC \/ EPS → CSE$/i)).toBeInTheDocument();

      // Open interactive PWA tutorial inside ProfileSheet and step through iOS & Android guides
      fireEvent.click(screen.getByRole('button', { name: /Instalar app no celular \(PWA\)/i }));
      expect(screen.getByTestId('pwa-install-tutorial')).toBeInTheDocument();
      expect(screen.getByText(/Abra no Safari e toque em Compartilhar/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Próximo passo/i }));
      expect(
        await screen.findByText(/Escolha "Adicionar à Tela de Início"/i)
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Android \(Chrome\)/i }));
      expect(await screen.findByText(/Abra o menu do Chrome/i)).toBeInTheDocument();
    });

    it('renders light-only sunburst and dark-only glow layers across ExploreTab, LightsTab, and ReportsTab', () => {
      const state = createVerifiedState();

      const { container: exploreContainer } = render(
        <CampusStoreProvider initialState={state}>
          <ExploreTab
            onOpenMap={vi.fn()}
            onOpenLights={vi.fn()}
            onOpenReports={vi.fn()}
            onOpenProfile={vi.fn()}
          />
        </CampusStoreProvider>
      );
      expect(exploreContainer.querySelector('.light-only-sunburst')).toBeInTheDocument();
      expect(exploreContainer.querySelector('.dark-only-glow')).toBeInTheDocument();

      const { container: lightsContainer } = render(
        <CampusStoreProvider initialState={state}>
          <LightsTab onOpenMap={vi.fn()} />
        </CampusStoreProvider>
      );
      expect(lightsContainer.querySelector('.light-only-sunburst')).toBeInTheDocument();
      expect(lightsContainer.querySelector('.dark-only-glow')).toBeInTheDocument();

      const { container: reportsContainer } = render(
        <CampusStoreProvider initialState={state}>
          <ReportsTab />
        </CampusStoreProvider>
      );
      expect(reportsContainer.querySelector('.light-only-sunburst')).toBeInTheDocument();
      expect(reportsContainer.querySelector('.dark-only-glow')).toBeInTheDocument();
    });
  });
});
