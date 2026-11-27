import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  MapPin,
  Search,
  ShieldAlert,
  Star,
  Users,
  Zap,
} from 'lucide-react';
import { useCampusStore } from '../../hooks/useCampusStore';
import { useDebounce } from '../../hooks/useDebounce';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { UFSC_EDGES, UFSC_LANDMARKS } from '../../data/ufscTrindade';
import { findRoute } from '../../engine/routing';
import { LightRatingSchema } from '../../security/schemas';
import { PillButton } from '../ui/PillButton';
import { SfIcon } from '../ui/SfIcon';
import { DropletMascot } from '../mascot/DropletMascot';
import { TrioCharacterAvatar, TrioMascotStack, pickTrioVariant } from '../mascot/TrioMascotBadge';
import { getRouteMascotMood } from '../../mascot/moods';
import { RouteStatusCard } from './RouteStatusCard';
import type { ExploreSheetMode } from './ScheduleAndDetailsSheet';
import { PwaInstallGuideSheet } from '../onboarding/PwaInstallGuideSheet';

const ScheduleAndDetailsSheet = lazy(() =>
  import('./ScheduleAndDetailsSheet').then((m) => ({ default: m.ScheduleAndDetailsSheet }))
);

export interface ExploreTabProps {
  onOpenMap: () => void;
  onOpenLights: () => void;
  onOpenReports: () => void;
  onOpenProfile: () => void;
  profileTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  onNotify?: (message: string) => void;
}

type HeroTelemetryMode = 'corridor' | 'campus';
type UpdatesFilter = 'all' | 'routes' | 'rating' | 'highlights';

interface QuickRoutePreset {
  originId: string;
  destId: string;
  title: string;
  subtitle: string;
}

const QUICK_ROUTE_PRESETS: QuickRoutePreset[] = [
  {
    originId: 'bu',
    destId: 'santos_dumont',
    title: 'BU → Praça Santos Dumont',
    subtitle: 'Corredor principal para pontos de ônibus',
  },
  {
    originId: 'cfh',
    destId: 'dce',
    title: 'CFH ↔ DCE',
    subtitle: 'Corredor crítico monitorado pela Reitoria',
  },
  {
    originId: 'cds',
    destId: 'bu',
    title: 'CDS → BU Central',
    subtitle: 'Saída noturna de atividades esportivas',
  },
  {
    originId: 'eps',
    destId: 'eqa_tunel',
    title: 'CTC / EPS → Túnel EQA',
    subtitle: 'Desvio iluminado em trechos de manutenção',
  },
  {
    originId: 'cfm',
    destId: 'elase',
    title: 'CFM → Saída Elase',
    subtitle: 'Conexão sul pelo Pantanal com apoio CDS',
  },
  {
    originId: 'ru',
    destId: 'cce',
    title: 'RU → CCE',
    subtitle: 'Via Praça da Cidadania iluminada',
  },
];

const NIGHT_CAMPUS_SPACES = [
  {
    id: 'bu-24h',
    label: 'BU 24h',
    hours: 'Até 23h+',
    originId: 'ru',
    destId: 'bu',
  },
  {
    id: 'ru-jantar',
    label: 'RU Jantar',
    hours: '17h–20h',
    originId: 'bu',
    destId: 'ru',
  },
  {
    id: 'cultura-eventos',
    label: 'Cultura & Eventos',
    hours: '19h–22h30',
    originId: 'bu',
    destId: 'cultura',
  },
  {
    id: 'cds-noturno',
    label: 'CDS Noturno',
    hours: '18h–22h',
    originId: 'cds',
    destId: 'bu',
  },
] as const;

const RATEABLE_EDGE_IDS = [
  'edge-bu-reitoria',
  'edge-reitoria-ru',
  'edge-bosque-reitoria',
  'edge-cce-bu',
  'edge-ccj-reitoria',
  'edge-bu-ru-shortcut',
];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function getInitials(name?: string | null): string {
  if (!name) return 'UF';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Home Telemetry & Editorial Hub inspired by Reference 4f402bbc ("001" Sky-Blue Telemetry):
 * - Sky-blue atmospheric header fading cleanly to pure white
 * - Segmented glass switcher (Corredor | Campus) with layoutId spring physics
 * - Oversized animated count-up metric + 3 frosted telemetry tiles + single primary CTA
 * - Continuous safety gradient bar with subtle reactive mascot companion
 */
export const ExploreTab: React.FC<ExploreTabProps> = ({
  onOpenMap,
  onOpenLights,
  onOpenReports,
  onOpenProfile,
  profileTriggerRef,
  onNotify,
}) => {
  const {
    userSession,
    timeSlot,
    posts,
    reports,
    edgeRatings,
    companionMatches,
    activeOriginId,
    activeDestinationId,
    brightestRoute,
    scheduledDeparture,
    darkMode,
    toggleDarkMode,
    setRouteEndpoints,
    swapEndpoints,
    scheduleDeparture,
    rateEdgeLighting,
  } = useCampusStore();

  const prefersReducedMotion = usePrefersReducedMotion();
  const [heroMode, setHeroMode] = useState<HeroTelemetryMode>('corridor');
  const [updatesFilter, setUpdatesFilter] = useState<UpdatesFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 180);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>('edge-bu-reitoria');
  const [lastRatedScore, setLastRatedScore] = useState<number | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<ExploreSheetMode>(null);
  const [isPwaGuideOpen, setIsPwaGuideOpen] = useState(false);

  const landmarkMap = useMemo(
    () => new Map(UFSC_LANDMARKS.map((n) => [n.id, n])),
    []
  );

  const firstName = userSession?.name?.trim().split(/\s+/)[0] || 'Estudante';
  const initials = getInitials(userSession?.name);
  const originNode = landmarkMap.get(activeOriginId);
  const destNode = landmarkMap.get(activeDestinationId);
  const originShort = originNode?.shortName ?? activeOriginId.toUpperCase();
  const destShort = destNode?.shortName ?? activeDestinationId.toUpperCase();
  const originName = originNode?.name ?? originShort;
  const destName = destNode?.name ?? destShort;

  const litPostsCount = useMemo(
    () => posts.filter((p) => p.status === 'aceso').length,
    [posts]
  );
  const oscillatingPostsCount = useMemo(
    () => posts.filter((p) => p.status === 'oscilando').length,
    [posts]
  );
  const burnedPostsCount = useMemo(
    () => posts.filter((p) => p.status === 'queimado').length,
    [posts]
  );

  const routeLitPostsCount = useMemo(
    () => brightestRoute.posts.filter((p) => p.status === 'aceso').length,
    [brightestRoute.posts]
  );

  const routeMood = useMemo(
    () => getRouteMascotMood(brightestRoute, originShort, destShort),
    [brightestRoute, originShort, destShort]
  );

  const matchingLandmarks = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return UFSC_LANDMARKS.filter(
      (node) =>
        node.shortName.toLowerCase().includes(q) ||
        node.name.toLowerCase().includes(q) ||
        node.id.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [debouncedSearchQuery]);

  // Context-aware routes anchored to the user's selected origin (first stop of the planned route)
  const quickRoutes = useMemo(() => {
    const seenPairs = new Set<string>();
    const ordered: QuickRoutePreset[] = [];

    const pushPreset = (preset: QuickRoutePreset) => {
      if (preset.originId === preset.destId) return;
      const key = `${preset.originId}->${preset.destId}`;
      if (seenPairs.has(key)) return;
      seenPairs.add(key);
      ordered.push(preset);
    };

    // 1. Direct campus corridors starting from or directly connected to activeOriginId
    for (const preset of QUICK_ROUTE_PRESETS) {
      if (preset.originId === activeOriginId) {
        pushPreset(preset);
      } else if (preset.destId === activeOriginId) {
        const fromShort = landmarkMap.get(activeOriginId)?.shortName ?? activeOriginId;
        const toShort = landmarkMap.get(preset.originId)?.shortName ?? preset.originId;
        pushPreset({
          originId: activeOriginId,
          destId: preset.originId,
          title: `${fromShort} → ${toShort}`,
          subtitle: `Saindo de ${fromShort} • ${preset.subtitle}`,
        });
      }
    }

    // 2. Neighboring hubs connected directly via UFSC_EDGES from activeOriginId
    for (const edge of UFSC_EDGES) {
      const neighborId =
        edge.from === activeOriginId
          ? edge.to
          : edge.to === activeOriginId
            ? edge.from
            : null;
      if (!neighborId) continue;
      const fromShort = landmarkMap.get(activeOriginId)?.shortName ?? activeOriginId;
      const toShort = landmarkMap.get(neighborId)?.shortName ?? neighborId;
      pushPreset({
        originId: activeOriginId,
        destId: neighborId,
        title: `${fromShort} → ${toShort}`,
        subtitle: `Trecho próximo saindo de ${fromShort}`,
      });
    }

    // 3. Remaining popular UFSC corridors as secondary fallback
    for (const preset of QUICK_ROUTE_PRESETS) {
      pushPreset(preset);
    }

    return ordered
      .map((preset) => ({
        ...preset,
        route: findRoute(
          preset.originId,
          preset.destId,
          'brightest',
          posts,
          edgeRatings,
          reports
        ),
      }))
      .sort((a, b) => {
        const aFromOrigin = a.originId === activeOriginId ? 2 : 0;
        const bFromOrigin = b.originId === activeOriginId ? 2 : 0;
        const aSafe = !a.route.hasDarkWarning && a.route.illuminationPercentage >= 65 ? 4 : 0;
        const bSafe = !b.route.hasDarkWarning && b.route.illuminationPercentage >= 65 ? 4 : 0;
        return bFromOrigin + bSafe - (aFromOrigin + aSafe);
      })
      .slice(0, 6);
  }, [activeOriginId, landmarkMap, posts, edgeRatings, reports]);

  const rateableEdges = useMemo(() => {
    return RATEABLE_EDGE_IDS.map((edgeId) => {
      const edge = UFSC_EDGES.find((e) => e.id === edgeId);
      if (!edge) return null;
      const fromShort = landmarkMap.get(edge.from)?.shortName ?? edge.from;
      const toShort = landmarkMap.get(edge.to)?.shortName ?? edge.to;
      return {
        id: edge.id,
        label:
          edge.id === 'edge-bu-ru-shortcut'
            ? `${fromShort} ↔ ${toShort} (Atalho)`
            : `${fromShort} ↔ ${toShort}`,
      };
    }).filter((item): item is { id: string; label: string } => item !== null);
  }, [landmarkMap]);

  const selectedEdgeSummary = edgeRatings[selectedEdgeId];
  const latestReport = reports[0];

  const handleJumpToLandmark = (destId: string) => {
    const nextOrigin =
      destId === activeOriginId ? (destId === 'bu' ? 'ru' : 'bu') : activeOriginId;
    setRouteEndpoints(nextOrigin, destId);
    const destName = landmarkMap.get(destId)?.shortName ?? destId;
    onNotify?.(`Destino atualizado para ${destName}.`);
    setSearchQuery('');
    onOpenMap();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (matchingLandmarks.length > 0) {
      handleJumpToLandmark(matchingLandmarks[0].id);
      return;
    }
    onOpenMap();
  };

  const handleSelectQuickRoute = (originId: string, destId: string, title: string) => {
    setRouteEndpoints(originId, destId);
    onNotify?.(`Trajeto selecionado: ${title}.`);
    onOpenMap();
  };

  const handleRateEdge = (score: number) => {
    setRatingError(null);
    const check = LightRatingSchema.safeParse({ edgeId: selectedEdgeId, rating: score });
    if (!check.success) {
      setRatingError(check.error.errors[0]?.message ?? 'Nota inválida.');
      return;
    }

    const res = rateEdgeLighting(selectedEdgeId, score);
    if (!res.success) {
      setRatingError(res.error ?? 'Não foi possível registrar a avaliação.');
      return;
    }

    setLastRatedScore(score);
    const edgeLabel = rateableEdges.find((e) => e.id === selectedEdgeId)?.label ?? selectedEdgeId;
    onNotify?.(`Nota ${score}/5 registrada para ${edgeLabel}.`);
  };

  const showRoutes = updatesFilter === 'all' || updatesFilter === 'routes';
  const showRating = updatesFilter === 'all' || updatesFilter === 'rating';
  const showHighlights = updatesFilter === 'all' || updatesFilter === 'highlights';

  const enter = (delay: number) =>
    prefersReducedMotion
      ? { initial: { opacity: 1 }, animate: { opacity: 1 } }
      : {
          initial: { opacity: 0, y: 12, filter: 'blur(4px)' },
          animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
          transition: { duration: 0.34, delay, ease: EASE_OUT },
        };

  const heroBackdropStyle: React.CSSProperties = darkMode
    ? {
        background: 'linear-gradient(180deg, #0D1620 0%, #0A0A0A 100%)',
      }
    : routeMood.tone === 'danger'
      ? {
          background:
            'linear-gradient(180deg, var(--hero-danger-start) 0%, var(--hero-danger-mid) 52%, var(--bg-grouped) 100%)',
        }
      : {
          background:
            'linear-gradient(180deg, var(--hero-sky-start) 0%, var(--hero-sky-mid) 52%, var(--bg-grouped) 100%)',
        };

  const markerPercent = Math.min(96, Math.max(4, brightestRoute.illuminationPercentage));

  const [isScrolled, setIsScrolled] = useState(
    () => typeof window !== 'undefined' && window.scrollY > 64
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      const next = window.scrollY > 64;
      setIsScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const openProfileClean = () => {
    setSheetMode(null);
    onOpenProfile();
  };

  const openMapClean = () => {
    setSheetMode(null);
    onOpenMap();
  };

  return (
    <section
      aria-label="Explorar campus UFSC Trindade"
      className="relative min-h-screen bg-[var(--bg-grouped)] text-[var(--label-primary)] pb-28"
    >
      {/* Top overscroll bleed extension matching the hero top stop so iOS pull-down / Dynamic Island shows zero black strip */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-64 h-64 transition-colors duration-300"
        style={{
          backgroundColor: darkMode
            ? '#0D1620'
            : routeMood.tone === 'danger'
              ? 'var(--hero-danger-start)'
              : 'var(--hero-sky-start)',
        }}
      />
      {/* Collapsed Compact Liquid Glass Bar (shown only when scrolled past 64px) */}
      {isScrolled && (
        <div
          className="fixed top-0 inset-x-0 z-30 border-b border-[var(--separator)] transition-opacity duration-200"
          style={{
            paddingTop: 'max(0.5rem, var(--safe-top, env(safe-area-inset-top, 0px)))',
            backgroundColor: 'var(--glass-surface)',
            backdropFilter: 'blur(24px) saturate(180%)',
            WebkitBackdropFilter: 'blur(24px) saturate(180%)',
          }}
        >
          <div className="max-w-2xl mx-auto px-4 sm:px-6 h-11 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="min-w-0" />
            <span
              aria-hidden="true"
              className="text-[17px] font-semibold tracking-tight text-[var(--label-primary)] truncate text-center"
            >
              Olá, {firstName}
            </span>
            <div className="flex items-center justify-end gap-1 min-w-0">
              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
                aria-pressed={darkMode}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center shrink-0 enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors duration-150 ${
                    darkMode
                      ? 'liquid-glass-dark text-[#5EC2F3]'
                      : 'liquid-glass text-[var(--label-primary)]'
                  }`}
                >
                  <SfIcon name={darkMode ? 'sun' : 'moon'} filled size={18} />
                </span>
              </button>
              <button
                type="button"
                onClick={openProfileClean}
                aria-label="Abrir perfil e privacidade"
                className="min-w-[44px] min-h-[44px] w-11 h-11 -mr-1.5 rounded-full flex items-center justify-center shrink-0 enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
              >
                <span className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] text-[var(--label-primary)] text-xs font-semibold flex items-center justify-center border border-[var(--separator)] shadow-xs">
                  {initials}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top WelcomeBack-Inspired Sky Sunburst Wash + RouteStatusCard Hero */}
      <div
        className="relative overflow-hidden px-4 pb-6 sm:px-6 transition-colors duration-300"
        style={{
          ...heroBackdropStyle,
          paddingTop: 'max(1.25rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.35rem))',
        }}
      >
        <div
          aria-hidden="true"
          className="light-only-sunburst pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-[170%] h-72 opacity-60"
          style={{
            background:
              'repeating-conic-gradient(from 138deg at 50% 0%, rgba(255,255,255,0.42) 0deg 8deg, rgba(168,214,255,0.18) 8deg 19deg)',
            maskImage:
              'radial-gradient(ellipse 90% 92% at 50% 0%, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 88%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 90% 92% at 50% 0%, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 88%)',
          }}
        />
        <div
          aria-hidden="true"
          className="dark-only-glow pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-[140%] h-72"
          style={{
            background:
              'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(83, 104, 120, 0.36) 0%, rgba(94, 194, 243, 0.10) 42%, transparent 78%)',
          }}
        />
        <div className="relative z-10 max-w-2xl mx-auto space-y-4">
          {/* Compact Top Greeting + Trio Companion Stack + Theme Toggle + Profile Avatar */}
          <header className="flex items-center justify-between gap-3 text-[var(--label-primary)]">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--label-primary)]">
                  Olá, {firstName}
                </h1>
                <TrioMascotStack size={26} />
              </div>
              <p className="text-xs font-medium text-[var(--label-secondary)] truncate mt-0.5">
                UFSC Trindade • {scheduledDeparture ? `Saída ${scheduledDeparture.time}` : timeSlot}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
                aria-pressed={darkMode}
                className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center shrink-0 enabled:active:scale-[0.96] transition-[transform,background-color,color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
                  darkMode
                    ? 'liquid-glass-dark text-[#5EC2F3] hover:text-[#E5E4E2]'
                    : 'liquid-glass text-[var(--label-primary)] hover:bg-white/90'
                }`}
              >
                <SfIcon name={darkMode ? 'sun' : 'moon'} filled size={18} />
              </button>

              <button
                ref={profileTriggerRef}
                type="button"
                onClick={openProfileClean}
                aria-label="Abrir perfil e privacidade"
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-[var(--bg-elevated)] text-[var(--label-primary)] text-sm font-semibold flex items-center justify-center shrink-0 border border-[var(--separator)] shadow-[0_2px_8px_rgba(15,23,42,0.08)] hover:bg-[var(--bg-elevated-secondary)] enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
              >
                {initials}
              </button>
            </div>
          </header>

          {/* High-Contrast Segmented Mode Switcher (Corredor | Campus) */}
          <div className="flex justify-center">
            <div
              role="group"
              aria-label="Modo de leitura do painel"
              className="inline-flex items-center p-1 rounded-full bg-[var(--bg-fill-secondary)] border border-[var(--separator)] shadow-inner"
            >
              {(
                [
                  { id: 'corridor', label: 'Corredor' },
                  { id: 'campus', label: 'Campus' },
                ] as const
              ).map((tab) => {
                const isActive = heroMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setHeroMode(tab.id)}
                    className={`relative min-h-[36px] px-4 rounded-full text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                      isActive ? 'text-[var(--label-primary)]' : 'text-[var(--label-secondary)] hover:text-[var(--label-primary)]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={prefersReducedMotion ? undefined : 'hero-telemetry-pill'}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.01 }
                            : { type: 'spring', duration: 0.3, bounce: 0 }
                        }
                        className="absolute inset-0 rounded-full bg-[var(--bg-elevated)] border border-[var(--separator)] shadow-[0_2px_6px_rgba(15,23,42,0.08)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hero Switch: RouteStatusCard vs Campus Network */}
          {heroMode === 'corridor' ? (
            <RouteStatusCard
              dark={darkMode}
              originShort={originShort}
              destShort={destShort}
              originName={originName}
              destName={destName}
              estimatedMinutes={brightestRoute.estimatedMinutes}
              distanceMeters={brightestRoute.distanceMeters}
              litPostsCount={routeLitPostsCount}
              totalPostsCount={brightestRoute.posts.length}
              companionsCount={companionMatches.length}
              hasDarkWarning={brightestRoute.hasDarkWarning}
              progress={brightestRoute.illuminationPercentage}
              scheduledTime={scheduledDeparture?.time}
              timeSlot={timeSlot}
              onSwapRoute={() => {
                swapEndpoints();
                onNotify?.(`Sentido invertido: ${destShort} → ${originShort}.`);
              }}
              onOpenSchedule={() => setSheetMode('schedule')}
              onOpenDetails={() => setSheetMode('details')}
            />
          ) : (
            <motion.div
              {...enter(0.05)}
              className="opal-hero-card rounded-[28px] bg-[var(--bg-elevated)] border border-[var(--separator)] p-5 shadow-[0_4px_16px_rgba(15,23,42,0.06),0_1px_3px_rgba(15,23,42,0.04)] space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
                    Rede UFSC Trindade
                  </p>
                  <p className="text-base font-semibold text-[var(--label-primary)] mt-0.5">
                    {litPostsCount} de {posts.length} postes ativos agora
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetMode('schedule')}
                  className="min-h-[44px] px-3.5 rounded-full bg-[var(--bg-fill-secondary)] hover:bg-[var(--bg-elevated-secondary)] border border-[var(--separator)] text-xs font-semibold text-[var(--label-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>{scheduledDeparture?.time ? `Saída ${scheduledDeparture.time}` : 'Marcar horário'}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenLights}
                  className="rounded-2xl bg-[#10B981]/14 border border-[#10B981]/30 px-3 py-3 text-center hover:bg-[#10B981]/20 enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-[var(--label-secondary)]">Acesos</p>
                  <p className="text-lg font-semibold text-[#10B981] mt-0.5 tabular-nums">
                    {litPostsCount}
                  </p>
                  <p className="text-[11px] text-[var(--label-secondary)]">operando</p>
                </button>

                <button
                  type="button"
                  onClick={onOpenLights}
                  className="rounded-2xl bg-[#F59E0B]/14 border border-[#F59E0B]/30 px-3 py-3 text-center hover:bg-[#F59E0B]/20 enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-[var(--label-secondary)]">Oscilando</p>
                  <p className="text-lg font-semibold text-[#D97706] mt-0.5 tabular-nums">
                    {oscillatingPostsCount}
                  </p>
                  <p className="text-[11px] text-[var(--label-secondary)]">em alerta</p>
                </button>

                <button
                  type="button"
                  onClick={onOpenReports}
                  className="rounded-2xl bg-[#EF4444]/14 border border-[#EF4444]/30 px-3 py-3 text-center hover:bg-[#EF4444]/20 enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-[var(--label-secondary)]">Queimados</p>
                  <p className="text-lg font-semibold text-[#EF4444] mt-0.5 tabular-nums">
                    {burnedPostsCount}
                  </p>
                  <p className="text-[11px] text-[var(--label-secondary)]">desviando</p>
                </button>
              </div>
            </motion.div>
          )}

          {/* Single Prominent Primary CTA + Clean Quick Search */}
          <motion.div {...enter(0.14)} className="space-y-3 pt-1">
            <PillButton
              variant="lime"
              size="compact"
              onClick={openMapClean}
              className="w-full font-semibold gap-2 shadow-md"
            >
              <span>Abrir rota no Mapa</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </PillButton>

            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-2 bg-[var(--bg-elevated)] border border-[var(--separator)] rounded-full p-1.5 pl-4 shadow-[0_4px_16px_rgba(15,23,42,0.06),0_1px_3px_rgba(15,23,42,0.04)]"
            >
              <Search className="w-4 h-4 text-[var(--label-tertiary)] shrink-0" aria-hidden="true" />
              <label htmlFor="explore-destination-search" className="sr-only">
                Para onde você vai na UFSC?
              </label>
              <input
                id="explore-destination-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Para onde você vai? Ex: RU, CCE, Santos Dumont"
                className="flex-1 min-w-0 min-h-[44px] bg-transparent text-sm text-[var(--label-primary)] placeholder:text-[var(--label-tertiary)] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-full bg-[var(--bg-fill-secondary)] hover:bg-[var(--bg-elevated-secondary)] border border-[var(--separator)] enabled:active:scale-[0.96] text-xs sm:text-sm font-semibold text-[var(--label-primary)] shrink-0 transition-[transform,background-color] duration-150 cursor-pointer"
              >
                Ir ao Mapa
              </button>
            </form>

            {matchingLandmarks.length > 0 && (
              <div
                role="region"
                aria-label="Destinos encontrados"
                className="bg-[var(--bg-elevated)] border border-[var(--separator)] rounded-2xl p-2 flex flex-wrap gap-2 shadow-[0_4px_16px_rgba(15,23,42,0.06)]"
              >
                {matchingLandmarks.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => handleJumpToLandmark(node.id)}
                    className="min-h-[44px] px-3.5 rounded-full bg-[var(--bg-fill-secondary)] hover:bg-[var(--bg-elevated-secondary)] border border-[var(--separator)] text-sm font-medium text-[var(--label-primary)] inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>{node.shortName}</span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        </div>
      </div>

      {/* Grouped Lower Canvas: Campus em Grupo Strip + Daily Updates + Sub-tabs */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 space-y-6 pt-2">
        {/* Campus em Grupo Companion Strip (Unified Trio Identity) */}
        <article
          aria-label="Campus em Grupo"
          className="ios-grouped-section p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <TrioMascotStack size={28} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-[var(--label-primary)]">Campus em Grupo</h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-fill-secondary)] text-[var(--accent-primary)] border border-[var(--separator)]">
                  {companionMatches.length} colegas na rota
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                {companionMatches
                  .filter(
                    (comp) =>
                      comp.name.trim().split(/\s+/)[0]?.toLowerCase() !==
                      firstName.toLowerCase()
                  )
                  .slice(0, 3)
                  .map((comp, idx) => (
                    <span
                      key={comp.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-fill-secondary)] border border-[var(--separator)] text-[11px] font-medium text-[var(--label-primary)]"
                    >
                      <TrioCharacterAvatar variant={pickTrioVariant(idx)} size={16} />
                      <span>{comp.name.split(' ')[0]}</span>
                      <span className="text-[var(--label-secondary)]">{comp.departureTime}</span>
                    </span>
                  ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={openMapClean}
            className="min-h-[44px] px-4 rounded-full bg-[var(--bg-fill-secondary)] hover:bg-[var(--bg-elevated-secondary)] border border-[var(--separator)] enabled:active:scale-[0.96] text-xs font-semibold text-[var(--label-primary)] inline-flex items-center justify-center gap-1.5 shrink-0 transition-[transform,background-color] duration-150 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Combinar saída</span>
          </button>
        </article>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-[var(--label-primary)]">
              Atualizações do Campus
            </h2>
            <span className="text-xs font-medium text-[var(--label-secondary)]">Tempo real</span>
          </div>

          {/* High-Contrast Segmented Sub-Tab Strip */}
          <div
            role="group"
            aria-label="Filtrar seções do campus"
            className="grid grid-cols-4 p-1 rounded-2xl bg-[var(--bg-fill-secondary)] border border-[var(--separator)]"
          >
            {(
              [
                { id: 'all', label: 'Tudo' },
                { id: 'routes', label: 'Rotas' },
                { id: 'rating', label: 'Avaliar' },
                { id: 'highlights', label: 'Alertas' },
              ] as const
            ).map((tab) => {
              const active = updatesFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUpdatesFilter(tab.id)}
                  aria-pressed={active}
                  className={`relative min-h-[38px] rounded-xl text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    active ? 'text-[var(--label-primary)]' : 'text-[var(--label-secondary)] hover:text-[var(--label-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={prefersReducedMotion ? undefined : 'updates-segment-pill'}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.01 }
                          : { type: 'spring', duration: 0.3, bounce: 0 }
                      }
                      className="absolute inset-0 rounded-xl bg-[var(--bg-elevated)] shadow-[0_2px_6px_rgba(15,23,42,0.08)] border border-[var(--separator)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Continuous Safety Gradient Card + Subtle Mascot */}
        <article
          aria-label="Seu corredor agora"
          className="ios-grouped-section p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--label-primary)]">
                Índice de Iluminação ({originShort} → {destShort})
              </p>
              <p className="text-xs text-[var(--label-secondary)] mt-0.5">{routeMood.bubble}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSheetMode('details')}
                className="min-h-[36px] px-3 rounded-full bg-[var(--bg-fill-secondary)] border border-[var(--separator)] text-xs font-semibold text-[var(--label-primary)] tabular-nums hover:bg-[var(--bg-elevated-secondary)] cursor-pointer"
              >
                {routeLitPostsCount}/{brightestRoute.posts.length} postes
              </button>
              <DropletMascot
                state={routeMood.state}
                expression={routeMood.expression}
                tremble={routeMood.tremble}
                inkColor={routeMood.inkColor}
                paperColor="var(--bg-elevated)"
                notifColor={routeMood.notifColor}
                size={40}
                interactive
                ariaLabel="Mascote indicador do corredor"
              />
            </div>
          </div>

          {/* Animated Gradient Bar Gauge */}
          <div className="space-y-2 pt-1">
            <div className="relative h-2.5 w-full rounded-full bg-gradient-to-r from-[#FB923C] via-[#93C5FD] to-[#10B981]">
              <motion.div
                initial={false}
                animate={{ left: `${markerPercent}%` }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.01 }
                    : { type: 'spring', duration: 0.45, bounce: 0 }
                }
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--label-primary)] shadow-sm"
                aria-hidden="true"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--label-secondary)]">
              <span>0% Escuro</span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  routeMood.tone === 'danger' ? 'text-[#EA580C]' : 'text-[#10B981]'
                }`}
              >
                <span aria-hidden="true" className="inline-block w-1.5 h-1.5 rounded-full bg-current" />
                <span>{routeMood.tone === 'danger' ? 'Trecho com alerta' : 'Caminho seguro'}</span>
              </span>
              <span>100% Claro</span>
            </div>
          </div>
        </article>

        <AnimatePresence initial={false}>
          {showRoutes && (
            <motion.section
              key="section-routes"
              aria-labelledby="explore-safe-routes-heading"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="space-y-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  id="explore-safe-routes-heading"
                  className="text-base font-semibold text-[var(--label-primary)]"
                >
                  Rotas seguras perto de você
                </h2>
                <span className="text-xs text-[var(--label-secondary)]">
                  Saindo de {originShort}
                </span>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
                {quickRoutes.map((item) => (
                  <button
                    key={`${item.originId}-${item.destId}`}
                    type="button"
                    onClick={() => handleSelectQuickRoute(item.originId, item.destId, item.title)}
                    className="min-w-[232px] max-w-[248px] shrink-0 min-h-[44px] bg-[var(--bg-elevated)] rounded-[22px] p-4 text-left transition-[transform,box-shadow] duration-150 enabled:active:scale-[0.96] cursor-pointer flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.65)] hover:shadow-[0_6px_18px_rgba(37,99,235,0.10),inset_0_1px_0_rgba(255,255,255,0.85)]"
                  >
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          item.route.hasDarkWarning || item.route.illuminationPercentage < 65
                            ? 'bg-[#F59E0B]/15 text-[#D97706] border-[#F59E0B]/30'
                            : 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30'
                        }`}
                      >
                        <Zap className="w-3 h-3" aria-hidden="true" />
                        <span>{item.route.illuminationPercentage}% iluminada</span>
                      </span>
                      <h3 className="text-base font-semibold text-[var(--label-primary)] mt-2.5">{item.title}</h3>
                      <p className="text-xs text-[var(--label-secondary)] mt-1">{item.subtitle}</p>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[var(--label-secondary)] pt-2 border-t border-[var(--separator)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>~{item.route.estimatedMinutes} min</span>
                      </span>
                      <span>{item.route.distanceMeters} m</span>
                    </div>
                  </button>
                ))}
              </div>

              {/* Campus à noite (Canvas Bloco 6): aproveitamento dos espaços noturnos com segurança */}
              <div className="pt-1 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--label-secondary)]">
                    Campus à noite
                  </span>
                  <span className="text-[11px] text-[var(--label-secondary)]">
                    Aproveite a UFSC no claro
                  </span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
                  {NIGHT_CAMPUS_SPACES.map((space) => (
                    <button
                      key={space.id}
                      type="button"
                      onClick={() => handleSelectQuickRoute(space.originId, space.destId, space.label)}
                      className="min-h-[44px] px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--separator)] hover:border-[var(--accent-primary)] active:scale-[0.97] transition-all cursor-pointer shrink-0 inline-flex items-center gap-2 text-xs font-semibold text-[var(--label-primary)]"
                    >
                      <span>{space.label}</span>
                      <span className="text-[11px] font-normal text-[var(--label-secondary)]">
                        {space.hours}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.section>
          )}

          {showRating && (
            <motion.section
              key="section-rating"
              aria-labelledby="explore-rating-heading"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="ios-grouped-section p-5 space-y-4"
            >
              <div className="flex items-start gap-3.5">
                <TrioCharacterAvatar variant="gold" size={38} className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <h2 id="explore-rating-heading" className="text-base font-semibold text-[var(--label-primary)]">
                    Avaliar iluminação de um trecho
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--label-secondary)] mt-0.5">
                    Sua nota de 1 a 5 recalibra o peso das rotas no grafo da UFSC.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="explore-rate-edge"
                    className="block text-xs font-medium text-[var(--label-secondary)] mb-1.5"
                  >
                    Trecho caminhado
                  </label>
                  <select
                    id="explore-rate-edge"
                    aria-label="Trecho para avaliar"
                    value={selectedEdgeId}
                    onChange={(e) => {
                      setSelectedEdgeId(e.target.value);
                      setLastRatedScore(null);
                      setRatingError(null);
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-sm text-[var(--label-primary)] focus:outline-2 focus:outline-[var(--accent-primary)] cursor-pointer"
                  >
                    {rateableEdges.map((edge) => (
                      <option key={edge.id} value={edge.id}>
                        {edge.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5" role="group" aria-label="Nota de iluminação">
                    {[1, 2, 3, 4, 5].map((score) => {
                      const isActive = lastRatedScore === score;
                      return (
                        <button
                          key={score}
                          type="button"
                          onClick={() => handleRateEdge(score)}
                          aria-label={`Avaliar trecho com nota ${score} de 5`}
                          aria-pressed={isActive}
                          className={`min-w-[44px] min-h-[44px] px-2.5 rounded-full border text-sm font-semibold inline-flex items-center justify-center gap-1 transition-[transform,background-color,border-color] duration-150 enabled:active:scale-[0.96] cursor-pointer ${
                            isActive
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-[var(--bg-fill-secondary)] text-[var(--label-primary)] border-[var(--separator)] hover:border-[var(--accent-primary)]'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{score}</span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-xs text-[var(--label-secondary)]">
                    {selectedEdgeSummary
                      ? `Média ${selectedEdgeSummary.averageRating.toFixed(1)}/5 (${selectedEdgeSummary.count} votos)`
                      : 'Sem avaliações ainda'}
                  </span>
                </div>

                {lastRatedScore !== null && !ratingError && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Nota {lastRatedScore}/5 salva no grafo</span>
                  </div>
                )}

                {ratingError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/30 text-xs text-[#EF4444] font-medium"
                  >
                    {ratingError}
                  </div>
                )}
              </div>
            </motion.section>
          )}

          {showHighlights && (
            <motion.section
              key="section-highlights"
              aria-labelledby="explore-highlights-heading"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="space-y-3"
            >
              <h2 id="explore-highlights-heading" className="text-base font-semibold text-[var(--label-primary)]">
                Destaques do campus agora
              </h2>

              <div className="ios-grouped-section ios-grouped-divider px-5">
                {/* Row 1: Lamp Posts */}
                <div className="py-4 flex items-start gap-3.5">
                  <TrioCharacterAvatar variant="blue" size={36} className="mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-semibold text-[var(--label-primary)] inline-flex items-center gap-1.5">
                        <Lightbulb className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                        <span>Rede de postes monitorados</span>
                      </h3>
                      <button
                        type="button"
                        onClick={onOpenLights}
                        className="min-h-[44px] px-3 rounded-full text-xs font-semibold border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-[var(--label-primary)] hover:bg-[var(--bg-elevated-secondary)] enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer"
                      >
                        Ver postes
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--label-secondary)] mt-1">
                      {litPostsCount} de {posts.length} postes operando normalmente
                      {burnedPostsCount > 0 ? ` • ${burnedPostsCount} queimado(s) desviando rotas` : ''}.
                    </p>
                  </div>
                </div>

                {/* Row 2: Latest Incident Report */}
                <div className="py-4 flex items-start gap-3.5">
                  <TrioCharacterAvatar variant="gold" size={36} className="mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-semibold text-[var(--label-primary)] inline-flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                        <span>Último registro comunitário</span>
                      </h3>
                      <button
                        type="button"
                        onClick={onOpenReports}
                        className="min-h-[44px] px-3 rounded-full text-xs font-semibold border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-[var(--label-primary)] hover:bg-[var(--bg-elevated-secondary)] enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer"
                      >
                        Ver denúncias
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--label-secondary)] mt-1">
                      {latestReport
                        ? `${latestReport.locationName}: ${latestReport.description}`
                        : 'Nenhuma ocorrência recente registrada no campus.'}
                    </p>
                  </div>
                </div>

                {/* Row 3: Verified Companions */}
                <div className="py-4 flex items-start gap-3.5">
                  <TrioCharacterAvatar variant="pink" size={36} className="mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-semibold text-[var(--label-primary)] inline-flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>Caminhada acompanhada</span>
                      </h3>
                      <button
                        type="button"
                        onClick={onOpenMap}
                        className="min-h-[44px] px-3 rounded-full text-xs font-semibold border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-[var(--label-primary)] hover:bg-[var(--bg-elevated-secondary)] enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer"
                      >
                        Ver colegas
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--label-secondary)] mt-1">
                      {companionMatches.length === 1
                        ? '1 estudante confirmado'
                        : `${companionMatches.length} estudantes confirmados`}{' '}
                      na rota com saída entre{' '}
                      {companionMatches[0]?.departureTime ?? '21:30'} e 22:00.
                    </p>
                  </div>
                </div>

                {/* Row 4: Animated PWA Install Onboarding Guide */}
                <div className="py-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-semibold text-[var(--label-primary)]">
                      Instalar no celular (PWA)
                    </h3>
                    <p className="text-xs sm:text-sm text-[var(--label-secondary)] mt-0.5">
                      Use o Ilumina UFSC em tela cheia como aplicativo no celular ou computador.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetMode(null);
                      setIsPwaGuideOpen(true);
                    }}
                    className="min-h-[44px] px-3.5 rounded-full text-xs font-semibold bg-[#111827] text-white hover:bg-[#1F2937] shrink-0 enabled:active:scale-[0.96] transition-all cursor-pointer"
                  >
                    Ver passo a passo
                  </button>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* Single-Sheet Schedule Departure, Route Details & PWA Tutorial UIArc Bottom Sheets */}
      {sheetMode !== null && (
        <Suspense fallback={null}>
          <ScheduleAndDetailsSheet
            mode={sheetMode}
            onClose={() => setSheetMode(null)}
            onSwitchMode={(next) => setSheetMode(next)}
            originShort={originShort}
            destShort={destShort}
            route={brightestRoute}
            edgeRatings={edgeRatings}
            companions={companionMatches}
            scheduledTime={scheduledDeparture?.time}
            onConfirmDeparture={(timeHHMM) => {
              const res = scheduleDeparture(timeHHMM);
              if (res.success) {
                onNotify?.(`Saída marcada para ${timeHHMM} (${originShort} → ${destShort}).`);
              }
            }}
            onOpenMap={openMapClean}
          />
        </Suspense>
      )}

      {sheetMode === null && isPwaGuideOpen && (
        <PwaInstallGuideSheet
          open={isPwaGuideOpen}
          onClose={() => setIsPwaGuideOpen(false)}
          dark={darkMode}
          onNotify={onNotify}
        />
      )}
    </section>
  );
};
