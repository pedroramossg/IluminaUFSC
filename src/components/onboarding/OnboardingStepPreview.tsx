import React from 'react';
import { motion, type Transition } from 'motion/react';
import { ArrowRight, ChevronLeft, Clock, Lightbulb, MapPin, Users } from 'lucide-react';
import { DropletMascot } from '../mascot/DropletMascot';
import type { StateId } from '../../mascot/bloub/states';
import { useCountUp } from './onboardingConstants';

export interface OnboardingStepPreviewProps {
  isActive: boolean;
  darkMode: boolean;
  prefersReducedMotion: boolean;
  sharedSpring: Transition;
  contextPill: React.ReactNode;
  corridorLabel: string;
  timeSlot: string;
  appTheme: 'claro' | 'escuro';
  illuminationPercentage: number;
  estimatedMinutes: number;
  distanceMeters: number;
  verifiedPeersCount: number;
  companionHighlighted: boolean;
  onToggleCompanionHighlight: () => void;
  onBack: () => void;
  onContinue: () => void;
}

/**
 * Step 3 ("Aha! Preview"): displays calculated corridor illumination, walking time,
 * and active verified peers before requesting institutional @ufsc.br verification.
 */
export const OnboardingStepPreview: React.FC<OnboardingStepPreviewProps> = ({
  isActive,
  darkMode,
  prefersReducedMotion,
  sharedSpring,
  contextPill,
  corridorLabel,
  timeSlot,
  appTheme,
  illuminationPercentage,
  estimatedMinutes,
  distanceMeters,
  verifiedPeersCount,
  companionHighlighted,
  onToggleCompanionHighlight,
  onBack,
  onContinue,
}) => {
  const animatedIllum = useCountUp(illuminationPercentage, isActive, prefersReducedMotion);
  const animatedMinutes = useCountUp(estimatedMinutes, isActive, prefersReducedMotion);
  const animatedPeers = useCountUp(verifiedPeersCount, isActive, prefersReducedMotion);

  const step3MascotState: StateId = companionHighlighted ? 'hexagon' : 'play';

  return (
    <>
      {/* Top Navigation Row (matches Step 2 & Step 4 top-left iOS Back placement) */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={onBack}
          className={`min-h-[44px] inline-flex items-center gap-0.5 pl-1.5 pr-3 py-2 rounded-full text-sm font-medium active:scale-[0.96] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
            darkMode
              ? 'text-[#5EC2F3] bg-white/10 hover:bg-white/15 border border-white/15'
              : 'text-[#2563EB] bg-[#EFF6FF]/90 hover:bg-[#DBEAFE]/80 border border-[#DBEAFE]/80'
          }`}
        >
          <ChevronLeft className="w-5 h-5 -ml-0.5 shrink-0" aria-hidden="true" />
          <span>Voltar</span>
        </button>
        {contextPill}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="block text-xs uppercase tracking-wider font-semibold text-[var(--label-secondary)] mb-1">
            Aha! Preview
          </span>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--label-primary)]">
            Seu corredor inteligente
          </h2>
          <p className="text-sm text-[var(--label-secondary)] mt-1">
            Trajeto seguro calculado para seu perfil
          </p>
        </div>

        <motion.div
          layoutId={prefersReducedMotion ? undefined : 'onboard-hero-mascot'}
          transition={sharedSpring}
          className="shrink-0"
        >
          <DropletMascot
            state={step3MascotState}
            expression={companionHighlighted ? 'fier' : 'heureux'}
            size={76}
            inkColor={darkMode ? '#5EC2F3' : '#2563EB'}
            paperColor={darkMode ? '#14191F' : '#FFFFFF'}
            notifColor="#10B981"
            interactive
            onTap={onToggleCompanionHighlight}
            ariaLabel="Mascote celebrando seu corredor seguro"
          />
        </motion.div>
      </div>

      {/* Personalized Recap & Progressive Calibration Strip */}
      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl border text-xs ${
          darkMode ? 'bg-[#101D2C] border-[#5EC2F3]/20' : 'bg-[#EFF6FF] border-[#DBEAFE]'
        }`}
      >
        <span className={`font-medium ${darkMode ? 'text-[#BAE6FD]' : 'text-[#1E3A8A]'}`}>
          Construído para o seu trajeto:{' '}
          <strong className="font-semibold">
            {corridorLabel} • {timeSlot} • {appTheme === 'escuro' ? 'Modo Escuro' : 'Modo Claro'}
          </strong>
        </span>
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
            darkMode
              ? 'text-[#6EE7B7] bg-[#0B1F19] border-[#10B981]/30'
              : 'text-[#065F46] bg-white border-[#A7F3D0]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full bg-[#10B981] ${
              prefersReducedMotion ? '' : 'animate-pulse'
            }`}
          />
          Calibrado com postes da Trindade
        </span>
      </div>

      {/* Corridor Origin/Destination Card */}
      <div className="mt-3.5 p-4 rounded-2xl bg-[var(--bg-elevated-secondary)] border border-[var(--separator)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin
              className={`w-4 h-4 ${darkMode ? 'text-[#5EC2F3]' : 'text-[#2563EB]'}`}
              aria-hidden="true"
            />
            <span className="text-sm font-semibold uppercase text-[var(--label-primary)]">
              {corridorLabel}
            </span>
          </div>
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full border border-[var(--separator)] ${
              darkMode ? 'bg-[#0E1319] text-[#5EC2F3]' : 'bg-white text-[#2563EB]'
            }`}
          >
            {timeSlot}
          </span>
        </div>

        {/* Illumination & Distance Stat with smooth count-up */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div
            className={`p-3 rounded-xl border border-[var(--separator)] ${
              darkMode ? 'bg-[#0E1319]/90' : 'bg-white'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs text-[var(--label-secondary)] font-medium">
              <Lightbulb className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span>Iluminação</span>
            </div>
            <div className="text-2xl font-semibold text-[var(--label-primary)] mt-1 tabular-nums">
              {animatedIllum}
              <span className="text-sm font-normal text-[var(--label-secondary)]">% iluminado</span>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border border-[var(--separator)] ${
              darkMode ? 'bg-[#0E1319]/90' : 'bg-white'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs text-[var(--label-secondary)] font-medium">
              <Clock
                className={`w-3.5 h-3.5 ${darkMode ? 'text-[#5EC2F3]' : 'text-[#2563EB]'}`}
                aria-hidden="true"
              />
              <span>Caminhada</span>
            </div>
            <div className="text-2xl font-semibold text-[var(--label-primary)] mt-1 tabular-nums">
              ~{animatedMinutes}{' '}
              <span className="text-sm font-normal text-[var(--label-secondary)]">min a pé</span>
            </div>
            <div className="text-xs text-[var(--label-secondary)]">
              {distanceMeters}m de extensão
            </div>
          </div>
        </div>

        {/* Interactive Verified Peers Preview Card */}
        <button
          type="button"
          aria-pressed={companionHighlighted}
          onClick={onToggleCompanionHighlight}
          className={`w-full min-h-[44px] p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-[transform,background-color,border-color,color] duration-150 enabled:active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
            companionHighlighted
              ? darkMode
                ? 'bg-[#5EC2F3] text-[#0A0A0A] border-[#5EC2F3]'
                : 'bg-[#2563EB] text-white border-[#2563EB]'
              : darkMode
                ? 'bg-[#0E1319]/90 text-[var(--label-primary)] border-[var(--separator)] hover:border-[#5EC2F3]/50'
                : 'bg-white text-[#111827] border-[#E5EAF4] hover:border-[#2563EB]/40'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Users
              className={`w-4 h-4 shrink-0 ${
                companionHighlighted
                  ? darkMode
                    ? 'text-[#0A0A0A]'
                    : 'text-white'
                  : darkMode
                    ? 'text-[#5EC2F3]'
                    : 'text-[#2563EB]'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-sm font-medium tabular-nums">
                {animatedPeers} estudantes verificados
              </div>
              <div
                className={`text-xs ${
                  companionHighlighted
                    ? darkMode
                      ? 'text-[#0A0A0A]/80'
                      : 'text-white/85'
                    : 'text-[var(--label-secondary)]'
                }`}
              >
                Caminhando no seu horário
              </div>
            </div>
          </div>
          <div className="flex -space-x-1.5 overflow-hidden shrink-0" aria-hidden="true">
            <span
              className={`inline-block h-6 w-6 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold text-center leading-6 ring-2 ${
                darkMode ? 'ring-[#0E1319]' : 'ring-white'
              }`}
            >
              MS
            </span>
            <span
              className={`inline-block h-6 w-6 rounded-full bg-[#111827] text-white text-[10px] font-semibold text-center leading-6 ring-2 ${
                darkMode ? 'ring-[#0E1319]' : 'ring-white'
              }`}
            >
              CD
            </span>
            <span
              className={`inline-block h-6 w-6 rounded-full bg-[#10B981] text-white text-[10px] font-semibold text-center leading-6 ring-2 ${
                darkMode ? 'ring-[#0E1319]' : 'ring-white'
              }`}
            >
              GS
            </span>
          </div>
        </button>
      </div>

      {/* Trust statement */}
      <p className="text-xs text-[var(--label-secondary)] mt-4 leading-relaxed">
        Você não precisa caminhar no escuro ou sozinho. Complete a verificação institucional UFSC para
        entrar em grupos de caminhada monitorada.
      </p>

      {/* Primary Full-Width Apple Pill CTA */}
      <div className="mt-7">
        <button
          type="button"
          onClick={onContinue}
          className={`w-full min-h-[48px] px-4 rounded-full text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 enabled:active:scale-[0.97] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
            darkMode
              ? 'bg-white text-[#0A0A0A] hover:bg-white/92 shadow-sm'
              : 'bg-[#111827] text-white hover:bg-[#1F2937] shadow-sm'
          }`}
        >
          <span>Validar acesso UFSC</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </>
  );
};
