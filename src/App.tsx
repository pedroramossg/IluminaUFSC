import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { CampusStoreProvider, useCampusStore } from './hooks/useCampusStore';
import { useHaptics } from './hooks/useHaptics';
import { usePrefersReducedMotion } from './hooks/usePrefersReducedMotion';
import { usePwaStandalone } from './hooks/usePwaStandalone';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { FloatingTabBar, TabId } from './components/ui/FloatingTabBar';
import { LiquidGlassSurface } from './components/ui/LiquidGlassSurface';
import { TabSkeleton } from './components/ui/Skeleton';
import {
  WelcomeBackOverlay,
  getWelcomeDayPeriod,
  getWelcomeTopColor,
} from './components/onboarding/WelcomeBackOverlay';
import { initErrorMonitor } from './utils/errorMonitor';
import { initPerfObservers } from './utils/perfMonitor';
import { isStudioFrameMode, isStudioInnerMode } from './utils/studioMode';
import type { PersistedCampusState } from './types/campus';

const StudioIphoneStage = lazy(() =>
  import('./components/studio/StudioIphoneStage').then((m) => ({
    default: m.StudioIphoneStage,
  }))
);
const StudioTouchOverlay = lazy(() =>
  import('./components/studio/StudioTouchOverlay').then((m) => ({
    default: m.StudioTouchOverlay,
  }))
);
const PwaInstallGateScreen = lazy(() =>
  import('./components/onboarding/PwaInstallGateScreen').then((m) => ({
    default: m.PwaInstallGateScreen,
  }))
);
const OnboardingFlow = lazy(() =>
  import('./components/onboarding/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);
const ExploreTab = lazy(() =>
  import('./components/explore/ExploreTab').then((m) => ({ default: m.ExploreTab }))
);
const MapTab = lazy(() =>
  import('./components/map/MapTab').then((m) => ({ default: m.MapTab }))
);
const LightsTab = lazy(() =>
  import('./components/lights/LightsTab').then((m) => ({ default: m.LightsTab }))
);
const ReportsTab = lazy(() =>
  import('./components/reports/ReportsTab').then((m) => ({ default: m.ReportsTab }))
);
const ProfileSheet = lazy(() =>
  import('./components/profile/ProfileSheet').then((m) => ({ default: m.ProfileSheet }))
);

export interface AppProps {
  initialState?: PersistedCampusState;
  /** Overrides PWA standalone detection in tests/demos; omit in production. */
  forcePwaMode?: boolean;
}

/**
 * Inner reactive application shell consuming CampusStoreProvider.
 */
export function AppShell({ forcePwaMode }: { forcePwaMode?: boolean }) {
  const {
    onboardingCompleted,
    isNightMap,
    darkMode,
    hapticsEnabled,
    posts,
    reports,
    timeSlot,
    userSession,
  } = useCampusStore();

  const {
    isStandalone,
    canInstallNative,
    promptInstall,
    recheckStandalone,
  } = usePwaStandalone(forcePwaMode);

  const haptics = useHaptics();
  const [activeTab, setActiveTab] = useState<TabId>('explorar');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [showWelcomeBack, setShowWelcomeBack] = useState<boolean>(onboardingCompleted);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [swUpdate, setSwUpdate] = useState<{ applyUpdate?: () => void } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);

  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const cleanupObservers = initPerfObservers();
    const cleanupErrorMonitor = initErrorMonitor();
    return () => {
      cleanupObservers();
      cleanupErrorMonitor();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSwUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<{ applyUpdate?: () => void } | undefined>;
      setSwUpdate({ applyUpdate: customEvent.detail?.applyUpdate });
    };
    window.addEventListener('ilumina-sw-update', handleSwUpdate);
    return () => {
      window.removeEventListener('ilumina-sw-update', handleSwUpdate);
    };
  }, []);

  const handleApplySwUpdate = useCallback(() => {
    const apply = swUpdate?.applyUpdate;
    setSwUpdate(null);
    apply?.();
  }, [swUpdate]);

  useEffect(() => {
    if (!onboardingCompleted) {
      setIsProfileOpen(false);
      setActiveTab('explorar');
    }
  }, [onboardingCompleted]);

  const isMapTab = activeTab === 'mapa';
  const isDarkSurface = darkMode || (isMapTab && isNightMap);
  const isWelcomeBackVisible = isStandalone && onboardingCompleted && showWelcomeBack;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';

    let surfaceBg = darkMode ? '#0A0A0A' : '#EAEFF6';
    let themeColor = surfaceBg;

    if (isWelcomeBackVisible) {
      const period = getWelcomeDayPeriod();
      surfaceBg = darkMode ? '#070B12' : '#FFFFFF';
      themeColor = getWelcomeTopColor(period, darkMode);
    } else if (!darkMode && isStandalone && onboardingCompleted && isMapTab && isNightMap) {
      surfaceBg = '#0B1120';
      themeColor = '#0B1120';
    }

    document.documentElement.style.backgroundColor = surfaceBg;
    document.body.style.backgroundColor = surfaceBg;

    let metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!metaTheme) {
      metaTheme = document.createElement('meta');
      metaTheme.name = 'theme-color';
      document.head.appendChild(metaTheme);
    }
    metaTheme.setAttribute('content', themeColor);
  }, [darkMode, isWelcomeBackVisible, isStandalone, onboardingCompleted, isMapTab, isNightMap]);

  const notify = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const handleTabChange = useCallback(
    (nextTab: TabId) => {
      setIsProfileOpen(false);
      if (hapticsEnabled) {
        haptics.trigger('selection');
      }
      setActiveTab(nextTab);
    },
    [haptics, hapticsEnabled]
  );

  const alertCount = useMemo(() => {
    const activeReports = reports.filter((r) => r.status !== 'resolvido').length;
    const burnedPosts = posts.filter((p) => p.status === 'queimado').length;
    return activeReports + burnedPosts;
  }, [reports, posts]);

  const renderSwUpdatePill = (darkPill: boolean) => {
    if (!swUpdate) return null;
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-x-4 z-[56] pointer-events-none flex justify-center"
        style={{
          bottom:
            'calc(max(1rem, calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.5rem)) + 4.5rem)',
        }}
      >
        <LiquidGlassSurface
          variant="pill"
          dark={darkPill}
          className="pointer-events-auto pl-3.5 pr-1.5 py-1 inline-flex items-center gap-2 max-w-md"
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              darkPill
                ? 'bg-[#5EC2F3] shadow-[0_0_8px_rgba(94,194,243,0.55)]'
                : 'bg-[#2563EB] shadow-[0_0_8px_rgba(37,99,235,0.45)]'
            }`}
          />
          <span className="text-xs sm:text-sm font-medium leading-snug">
            Nova versão disponível
          </span>
          <button
            type="button"
            onClick={handleApplySwUpdate}
            className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-all duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 ${
              darkPill
                ? 'bg-[#5EC2F3] text-[#0F172A] hover:bg-[#87D7FA] focus-visible:outline-[#5EC2F3]'
                : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8] focus-visible:outline-[#2563EB]'
            }`}
          >
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => setSwUpdate(null)}
            aria-label="Fechar aviso de atualização"
            className={`min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
              darkPill
                ? 'text-[#9BB0C1] hover:text-[#E5E4E2] hover:bg-white/10 focus-visible:outline-[#5EC2F3]'
                : 'text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-black/5 focus-visible:outline-[#2563EB]'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </LiquidGlassSurface>
      </div>
    );
  };

  if (!isStandalone) {
    return (
      <main className="min-h-screen bg-[var(--bg-grouped)] text-[var(--label-primary)]">
        <Suspense fallback={<TabSkeleton label="Preparando guia de instalação..." />}>
          <PwaInstallGateScreen
            dark={darkMode}
            canInstallNative={canInstallNative}
            onNativeInstall={promptInstall}
            onRecheck={recheckStandalone}
            onNotify={notify}
          />
        </Suspense>
        {renderSwUpdatePill(darkMode)}
      </main>
    );
  }

  if (!onboardingCompleted) {
    return (
      <main className="min-h-screen bg-[var(--bg-grouped)] text-[var(--label-primary)]">
        <Suspense fallback={<TabSkeleton label="Carregando boas-vindas..." />}>
          <OnboardingFlow
            onComplete={() => {
              setShowWelcomeBack(false);
              notify('Bem-vindo ao Ilumina UFSC — Campus Trindade.');
            }}
          />
        </Suspense>
        {renderSwUpdatePill(darkMode)}
      </main>
    );
  }

  if (showWelcomeBack) {
    return (
      <main
        className={`min-h-screen ${
          darkMode ? 'bg-[#070B12] text-[#F8FAFC]' : 'bg-white text-[#454954]'
        }`}
      >
        <WelcomeBackOverlay
          userName={userSession?.name}
          timeSlot={timeSlot}
          safeRoutesCount={posts.filter((p) => p.status === 'aceso').length}
          dark={darkMode}
          onContinue={(targetTab) => {
            setShowWelcomeBack(false);
            if (targetTab) setActiveTab(targetTab);
          }}
        />
        {renderSwUpdatePill(darkMode)}
      </main>
    );
  }

  return (
    <div
      className={`min-h-screen relative transition-colors duration-200 ${
        darkMode
          ? 'bg-[#0A0A0A] text-[#E5E4E2]'
          : isMapTab && isNightMap
            ? 'bg-[#0B1120] text-[#F8FAFC]'
            : 'bg-[var(--bg-grouped)] text-[var(--label-primary)]'
      }`}
    >

      {/* Global Polite Liquid Glass Status Pill */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed inset-x-4 z-[55] pointer-events-none flex justify-center"
        style={{ top: 'max(1rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.25rem))' }}
      >
        <AnimatePresence mode="wait">
          {toastMessage && (
            <motion.div
              key={toastMessage}
              role="status"
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -14, scale: 0.94 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, y: 0, scale: 1 }
              }
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -10, scale: 0.96 }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.12 }
                  : { type: 'spring', stiffness: 420, damping: 32, mass: 0.85 }
              }
              className={`max-w-md w-fit px-4 py-2.5 rounded-full inline-flex items-center gap-2 text-xs sm:text-sm font-medium tracking-[-0.01em] ${
                isDarkSurface
                  ? 'liquid-glass-dark text-[#E5E4E2]'
                  : 'liquid-glass text-[var(--label-primary)]'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#10B981] shrink-0 shadow-[0_0_8px_rgba(16,185,129,0.55)]"
              />
              <span className="leading-snug">{toastMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Active Tab Content (MapTab is unmounted on other tabs to preserve single-sheet rule) */}
      <main>
        <Suspense fallback={<TabSkeleton />}>
          <motion.div
            key={activeTab}
            initial={
              prefersReducedMotion
                ? false
                : isMapTab
                  ? { opacity: 0 }
                  : { opacity: 0, y: 10, filter: 'blur(4px)' }
            }
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={
              prefersReducedMotion
                ? { duration: 0.01 }
                : { duration: 0.24, ease: [0.23, 1, 0.32, 1] }
            }
          >
            {activeTab === 'explorar' && (
              <ExploreTab
                onOpenMap={() => handleTabChange('mapa')}
                onOpenLights={() => handleTabChange('postes')}
                onOpenReports={() => handleTabChange('denuncias')}
                onOpenProfile={() => setIsProfileOpen(true)}
                profileTriggerRef={profileTriggerRef}
                onNotify={notify}
              />
            )}

            {activeTab === 'mapa' && (
              <MapTab onOpenReportsShortcut={() => handleTabChange('denuncias')} />
            )}

            {activeTab === 'postes' && (
              <LightsTab
                onOpenMap={() => handleTabChange('mapa')}
                onNotify={notify}
              />
            )}

            {activeTab === 'denuncias' && <ReportsTab onNotify={notify} />}
          </motion.div>
        </Suspense>
      </main>

      {/* Single-Sheet Profile Drawer (only rendered when opened outside MapTab) */}
      {isProfileOpen && !isMapTab && (
        <Suspense fallback={null}>
          <ProfileSheet
            isOpen={true}
            dark={isDarkSurface}
            onClose={() => setIsProfileOpen(false)}
            onOpenWelcomeBack={() => {
              setIsProfileOpen(false);
              setShowWelcomeBack(true);
            }}
            returnFocusRef={profileTriggerRef}
            onNotify={notify}
          />
        </Suspense>
      )}

      {/* Persistent Floating Liquid Glass Tab Bar */}
      <FloatingTabBar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        alertCount={alertCount}
        dark={isDarkSurface}
      />

      {renderSwUpdatePill(isDarkSurface)}
    </div>
  );
}

/**
 * Root Ilumina UFSC application shell wrapped in CampusStoreProvider.
 */
export function App({ initialState, forcePwaMode }: AppProps) {
  const search = typeof window !== 'undefined' ? window.location.search : '';

  if (forcePwaMode === undefined && isStudioFrameMode(search)) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<TabSkeleton label="Preparando mockup iPhone..." />}>
          <StudioIphoneStage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  const studioInner = isStudioInnerMode(search);

  return (
    <ErrorBoundary>
      <CampusStoreProvider initialState={initialState}>
        <AppShell forcePwaMode={forcePwaMode} />
        {studioInner && (
          <Suspense fallback={null}>
            <StudioTouchOverlay />
          </Suspense>
        )}
      </CampusStoreProvider>
    </ErrorBoundary>
  );
}

export default App;
