import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Download, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import ufscLogo from '../../assets/ufsc-logo.webp';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { detectDevicePlatform } from '../../hooks/usePwaStandalone';
import { PwaInstallTutorialBody } from './PwaInstallGuideSheet';

const APPLE_EASE = [0.23, 1, 0.32, 1] as const;

export interface PwaInstallGateScreenProps {
  dark?: boolean;
  canInstallNative: boolean;
  onNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onRecheck: () => boolean;
  onNotify?: (message: string) => void;
}

/**
 * Fullscreen PWA Follow-up Gate displayed when a user opens Ilumina UFSC inside a regular browser tab.
 * Blocks entry into Onboarding and the Main Campus shell until opened from an installed PWA session.
 */
export const PwaInstallGateScreen: React.FC<PwaInstallGateScreenProps> = ({
  dark = false,
  canInstallNative,
  onNativeInstall,
  onRecheck,
  onNotify,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleRecheck = () => {
    const installedNow = onRecheck();
    if (!installedNow) {
      setStatusMessage(
        'Ainda detectamos acesso pelo navegador. Feche esta aba após instalar e abra o Ilumina UFSC direto pelo ícone na Tela de Início.'
      );
    }
  };

  const handleNativeClick = async () => {
    const outcome = await onNativeInstall();
    if (outcome === 'accepted') {
      onNotify?.('Ilumina UFSC instalado! Abrindo experiência em tela cheia.');
    } else if (outcome === 'dismissed') {
      setStatusMessage(
        'Instalação cancelada. Você pode seguir os 3 passos acima para adicionar o aplicativo quando quiser.'
      );
    }
  };

  return (
    <section
      aria-label="Instalar aplicativo Ilumina UFSC"
      data-testid="pwa-install-gate"
      className={`relative min-h-[100dvh] w-full overflow-x-hidden flex flex-col items-center px-4 py-6 sm:py-10 transition-colors duration-300 ${
        dark ? 'bg-[#0A0A0A] text-white' : 'bg-[#EAEFF6] text-[#0F172A]'
      }`}
      style={{
        paddingTop: 'max(1.5rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.35rem))',
        paddingBottom: 'max(1.75rem, var(--safe-bottom, env(safe-area-inset-bottom, 0px)))',
      }}
    >
      {/* Subtle Apple-grade top atmospheric wash matching WelcomeBackOverlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72"
        style={{
          background: dark
            ? 'radial-gradient(ellipse 80% 60% at 50% 0%, rgba(37, 99, 235, 0.20) 0%, rgba(10, 10, 10, 0) 75%)'
            : 'radial-gradient(ellipse 80% 60% at 50% 0%, rgba(215, 236, 255, 0.95) 0%, rgba(234, 239, 246, 0) 75%)',
        }}
      />

      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={prefersReducedMotion ? { duration: 0.01 } : { duration: 0.34, ease: APPLE_EASE }}
        className="relative z-10 w-full max-w-md space-y-5"
      >
        {/* Top Brand Crest + Browser Detection Pill */}
        <header className="flex flex-col items-center text-center space-y-3 pt-1">
          <div className="flex items-center justify-center gap-2.5">
            <img
              src={ufscLogo}
              alt="UFSC Campus Trindade"
              className="h-9 w-auto object-contain drop-shadow-xs"
            />
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${
                dark
                  ? 'bg-[#F59E0B]/18 text-[#FBBF24] border border-[#F59E0B]/30'
                  : 'bg-[#F59E0B]/15 text-[#B45309] border border-[#F59E0B]/25'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Aberto no navegador</span>
            </span>
          </div>

          <div className="space-y-2 max-w-[360px]">
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] leading-[1.12] text-[var(--label-primary)]">
              Instale o Ilumina UFSC para continuar
            </h1>
            <p className="text-sm text-[var(--label-secondary)] leading-relaxed">
              Para rodar em tela cheia, manter seus alertas de trajeto e garantir acesso rápido à
              noite na UFSC Trindade, o Ilumina UFSC funciona somente como aplicativo instalado (PWA).
            </p>
          </div>
        </header>

        {/* Primary Native 1-tap Prompt when browser supports BeforeInstallPrompt */}
        {canInstallNative && (
          <button
            type="button"
            onClick={() => void handleNativeClick()}
            className="w-full min-h-[52px] px-5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[15px] font-semibold tracking-[-0.012em] shadow-sm active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Instalar Ilumina UFSC agora</span>
          </button>
        )}

        {/* Elevated Glass Card housing the shared interactive step-by-step tutorial */}
        <div
          className={`rounded-[28px] border p-4 sm:p-5 backdrop-blur-xl transition-colors ${
            dark
              ? 'bg-[#14171F]/88 border-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.45)]'
              : 'bg-white/92 border-white/80 shadow-[0_18px_48px_rgba(15,23,42,0.08)]'
          }`}
        >
          <PwaInstallTutorialBody
            dark={dark}
            defaultPlatform={detectDevicePlatform()}
            canInstallNative={false}
            hideStandaloneBanner
            onNotify={onNotify}
          />
        </div>

        {/* Footer verification & reassuring trust note */}
        <div className="space-y-3 pt-1">
          <button
            type="button"
            onClick={handleRecheck}
            className={`w-full min-h-[48px] px-5 rounded-full text-sm font-semibold active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 cursor-pointer ${
              dark
                ? 'bg-white/[0.11] text-white border border-white/15 hover:bg-white/[0.16]'
                : 'bg-[#FFFFFF] text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F8FAFC]'
            }`}
          >
            <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Já instalei — verificar agora</span>
          </button>

          {statusMessage && (
            <p
              role="status"
              aria-live="polite"
              className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium leading-relaxed text-center ${
                dark
                  ? 'bg-[#F59E0B]/18 text-[#FDE68A] border border-[#F59E0B]/30'
                  : 'bg-[#F59E0B]/12 text-[#92400E] border border-[#F59E0B]/25'
              }`}
            >
              {statusMessage}
            </p>
          )}

          <p className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[var(--label-secondary)] text-center">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
            <span>Sem loja de apps • Instalação leve e gratuita pelo navegador</span>
          </p>
        </div>
      </motion.div>
    </section>
  );
};
