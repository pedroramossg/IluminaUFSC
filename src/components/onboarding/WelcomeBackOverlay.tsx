import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import ufscLogo from '../../assets/ufsc-logo.webp';
import type { TabId } from '../ui/FloatingTabBar';
import { WelcomeBackTrioShowcase, useWelcomeBackGaze } from './WelcomeBackTrioShowcase';

export type WelcomeDayPeriod = 'morning' | 'afternoon' | 'night';

export interface WelcomeTimeTheme {
  greeting: string;
  defaultHint: string;
  backdropGradient: string;
  rayGradient: string;
  darkGlowGradient: string;
}

export interface WelcomeBackOverlayProps {
  userName?: string | null;
  timeSlot: string;
  safeRoutesCount?: number;
  dark?: boolean;
  onContinue: (targetTab?: TabId) => void;
}

/**
 * Classifies local time into morning (5..11), afternoon (12..17), or night (18..4).
 */
export function getWelcomeDayPeriod(date: Date = new Date()): WelcomeDayPeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 17) return 'afternoon';
  return 'night';
}

const WELCOME_TOP_COLORS: Record<WelcomeDayPeriod, { light: string; dark: string }> = {
  morning: { light: '#FFF1D6', dark: '#1A1728' },
  afternoon: { light: '#CDE7FF', dark: '#0E1C30' },
  night: { light: '#D9E2FF', dark: '#0D1428' },
};

/**
 * Returns the exact top sky color for Safari/PWA status-bar & overscroll syncing.
 */
export function getWelcomeTopColor(period: WelcomeDayPeriod, dark: boolean): string {
  return dark ? WELCOME_TOP_COLORS[period].dark : WELCOME_TOP_COLORS[period].light;
}

/**
 * Returns period- and theme-aware greetings, default hints, and sky gradients.
 */
export function getWelcomeTimeTheme(period: WelcomeDayPeriod, dark: boolean): WelcomeTimeTheme {
  if (period === 'morning') {
    return {
      greeting: 'Bom dia',
      defaultHint: 'COMO ESTÁ SEU TRAJETO NESTA MANHÃ?',
      backdropGradient: dark
        ? 'linear-gradient(180deg, #1A1728 0%, #0B1220 56%, #070B12 100%)'
        : 'linear-gradient(180deg, #FFF1D6 0%, #EAF4FF 56%, #FFFFFF 100%)',
      rayGradient: dark
        ? 'repeating-conic-gradient(from 138deg at 50% 0%, rgba(251,191,36,0.10) 0deg 8deg, rgba(94,194,243,0.06) 8deg 19deg)'
        : 'repeating-conic-gradient(from 138deg at 50% 0%, rgba(255,255,255,0.48) 0deg 8deg, rgba(253,213,154,0.22) 8deg 19deg)',
      darkGlowGradient: dark
        ? 'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(245, 158, 11, 0.22) 0%, rgba(94, 194, 243, 0.14) 44%, transparent 78%)'
        : 'none',
    };
  }

  if (period === 'afternoon') {
    return {
      greeting: 'Boa tarde',
      defaultHint: 'COMO ESTÁ SEU TRAJETO HOJE?',
      backdropGradient: dark
        ? 'linear-gradient(180deg, #0E1C30 0%, #0A1322 56%, #070B12 100%)'
        : 'linear-gradient(180deg, #CDE7FF 0%, #E8F4FF 56%, #FFFFFF 100%)',
      rayGradient: dark
        ? 'repeating-conic-gradient(from 138deg at 50% 0%, rgba(94,194,243,0.12) 0deg 8deg, rgba(37,99,235,0.06) 8deg 19deg)'
        : 'repeating-conic-gradient(from 138deg at 50% 0%, rgba(255,255,255,0.44) 0deg 8deg, rgba(168,214,255,0.20) 8deg 19deg)',
      darkGlowGradient: dark
        ? 'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(94, 194, 243, 0.22) 0%, rgba(37, 99, 235, 0.12) 45%, transparent 78%)'
        : 'none',
    };
  }

  return {
    greeting: 'Boa noite',
    defaultHint: 'VAMOS ILUMINAR SEU TRAJETO ESTA NOITE?',
    backdropGradient: dark
      ? 'linear-gradient(180deg, #0D1428 0%, #080E1B 56%, #05080F 100%)'
      : 'linear-gradient(180deg, #D9E2FF 0%, #EEF2FF 56%, #FFFFFF 100%)',
    rayGradient: dark
      ? 'repeating-conic-gradient(from 138deg at 50% 0%, rgba(203,213,225,0.10) 0deg 7deg, rgba(99,102,241,0.05) 7deg 18deg)'
      : 'repeating-conic-gradient(from 138deg at 50% 0%, rgba(255,255,255,0.40) 0deg 8deg, rgba(180,198,255,0.20) 8deg 19deg)',
    darkGlowGradient: dark
      ? 'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(165, 180, 252, 0.16) 0%, rgba(94, 194, 243, 0.10) 44%, transparent 78%)'
      : 'none',
  };
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * Welcome-back screen matched to Reference Image 2:
 * Radiant top sky sunburst/aurora fading into light or deep dark ground, minimal frosted corner actions,
 * UFSC crest, generous breathing room above a lower-third greeting,
 * and three soft-diffused pastel mascots emerging organically from the screen edges.
 */
export const WelcomeBackOverlay: React.FC<WelcomeBackOverlayProps> = ({
  userName,
  timeSlot,
  safeRoutesCount = 5,
  dark = false,
  onContinue,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const period = getWelcomeDayPeriod();
  const theme = getWelcomeTimeTheme(period, dark);
  const [customHint, setCustomHint] = useState<string | null>(null);

  const firstName = userName?.trim().split(/\s+/)[0] || 'Estudante';
  const hint = customHint ?? theme.defaultHint;

  // Subtle pointer parallax & gaze shift (non-touch only, disabled under reduced motion)
  const gaze = useWelcomeBackGaze(prefersReducedMotion);

  const enterText = (delay: number, y = 12) =>
    prefersReducedMotion
      ? { initial: { opacity: 1 }, animate: { opacity: 1 } }
      : {
          initial: { opacity: 0, y, filter: 'blur(4px)' },
          animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
          transition: { duration: 0.4, delay, ease: EASE_OUT },
        };

  const cornerButtonClass = `w-11 h-11 rounded-[14px] border backdrop-blur-sm flex items-center justify-center enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
    dark
      ? 'border-white/15 bg-white/10 text-[#E5E4E2] hover:bg-white/18 focus-visible:outline-[#5EC2F3]'
      : 'border-white/80 bg-white/35 text-[#334155] hover:bg-white/55 focus-visible:outline-[#1E293B]'
  }`;

  return (
    <motion.div
      data-testid="welcome-back-screen"
      data-day-period={period}
      data-theme-mode={dark ? 'dark' : 'light'}
      onPointerMove={gaze.handlePointerMove}
      onPointerLeave={gaze.handlePointerLeave}
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      className={`min-h-[100dvh] w-full flex flex-col justify-between relative overflow-x-clip select-none transition-colors duration-300 ${
        dark ? 'bg-[#070B12] text-[#F8FAFC]' : 'bg-white text-[#454954]'
      }`}
    >
      {/* Top Radiant Sky Sunburst / Aurora Stage with upward bleed (-top-24) to prevent iOS overscroll black bar */}
      <motion.div
        aria-hidden="true"
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={
          prefersReducedMotion
            ? { duration: 0.01 }
            : { duration: 0.45, delay: 0, ease: EASE_OUT }
        }
        className="pointer-events-none absolute inset-x-0 -top-24 h-[calc(46%+6rem)] overflow-hidden"
        style={{
          background: theme.backdropGradient,
          ...(dark && period === 'night'
            ? {
                maskImage: 'linear-gradient(180deg, #000 0%, #000 76%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(180deg, #000 0%, #000 76%, transparent 100%)',
              }
            : {}),
        }}
      >
        <div
          className={`absolute top-16 left-1/2 -translate-x-1/2 w-[170%] h-full ${
            dark ? 'opacity-75' : 'opacity-90'
          }`}
          style={{
            background: theme.rayGradient,
            maskImage:
              'radial-gradient(ellipse 90% 92% at 50% 0%, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 88%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 90% 92% at 50% 0%, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 88%)',
          }}
        />
        {dark && (
          <div
            className="absolute top-12 left-1/2 -translate-x-1/2 w-[140%] h-full"
            style={{
              background: theme.darkGlowGradient,
            }}
          />
        )}
      </motion.div>

      {/* Minimal Header Row */}
      <motion.header
        initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0.01 }
            : { duration: 0.36, delay: 0.06, ease: EASE_OUT }
        }
        className="relative z-20 px-5 flex items-center justify-between max-w-lg w-full mx-auto"
        style={{ paddingTop: 'max(1.5rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.35rem))' }}
      >
        <button
          type="button"
          onClick={() => onContinue('explorar')}
          aria-label="Ir para explorar campus"
          className={cornerButtonClass}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3.2c1.45 0 2.35 1.85 1.95 3.35 1.5-.4 3.3.5 3.75 1.88.44 1.38-.68 2.95-2.18 3.25.95 1.18.88 3.1-.38 4.02-1.26.92-3.05.3-3.64-1.08-.59 1.38-2.38 2-3.64 1.08-1.26-.92-1.33-2.84-.38-4.02-1.5-.3-2.62-1.87-2.18-3.25.45-1.38 2.25-2.28 3.75-1.88C9.65 5.05 10.55 3.2 12 3.2Z" />
            <circle cx="12" cy="11.2" r="1.45" />
          </svg>
        </button>

        <div
          role="img"
          aria-label={`UFSC • Ilumina UFSC • Turno ${timeSlot}`}
          title={`UFSC • Ilumina UFSC • ${timeSlot}`}
          className="flex items-center justify-center px-2 py-1"
        >
          <img
            src={ufscLogo}
            alt=""
            width={119}
            height={160}
            decoding="async"
            className={`h-11 sm:h-12 w-auto object-contain select-none pointer-events-none ${
              dark
                ? 'brightness-0 invert opacity-95 drop-shadow-[0_2px_10px_rgba(94,194,243,0.22)]'
                : ''
            }`}
          />
        </div>

        <button
          type="button"
          onClick={() => onContinue('mapa')}
          aria-label={`Abrir mapa (${safeRoutesCount} postes ativos)`}
          className={cornerButtonClass}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="7" y1="9.5" x2="17" y2="9.5" />
            <line x1="7" y1="14.5" x2="17" y2="14.5" />
          </svg>
        </button>
      </motion.header>

      {/* Lower-Third Greeting & Single Sleek CTA */}
      <main className="relative z-20 px-6 pb-2 flex flex-col items-center text-center max-w-md mx-auto w-full mt-30">
        <div className="space-y-1.5">
          <motion.h1
            {...enterText(0.14, 12)}
            className={`text-[40px] sm:text-[46px] font-semibold tracking-[-0.03em] leading-[1.06] ${
              dark ? 'text-[#F8FAFC]' : 'text-[#454954]'
            }`}
          >
            {theme.greeting}, {firstName}
          </motion.h1>
          <motion.p
            {...enterText(0.22, 10)}
            aria-live="polite"
            className={`text-[11px] sm:text-xs font-medium uppercase tracking-[0.06em] ${
              dark ? 'text-[#9BB0C1]' : 'text-[#8E95A2]'
            }`}
          >
            {hint}
          </motion.p>
        </div>

        <motion.div {...enterText(0.30, 10)} className="mt-5">
          <button
            type="button"
            onClick={() => onContinue('explorar')}
            className={`min-h-[46px] px-7 rounded-full text-sm font-medium inline-flex items-center gap-2 shadow-md enabled:active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
              dark
                ? 'bg-white text-[#0B1120] hover:bg-[#E2E8F0] focus-visible:outline-white'
                : 'bg-[#111827] hover:bg-[#1F2937] text-white focus-visible:outline-[#111827]'
            }`}
          >
            <span>Entrar no campus</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </motion.div>
      </main>

      {/* 3 Soft-Diffused Ambient Mascots Emerging from Edges (clipped only at bottom/sides, keeping top bleed intact) */}
      <div className="relative z-10 w-full overflow-hidden pt-36 -mt-36 pointer-events-none">
        <WelcomeBackTrioShowcase
          variant="edges"
          gaze={gaze}
          onBlueClick={() => setCustomHint(`${safeRoutesCount} POSTES ACESOS AGORA NA TRINDADE`)}
          onGoldClick={() => onContinue('explorar')}
          onPinkClick={() => setCustomHint('COLEGAS VERIFICADOS UFSC NO SEU HORÁRIO')}
        />
      </div>
    </motion.div>
  );
};
