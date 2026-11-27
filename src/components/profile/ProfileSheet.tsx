import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  ChevronDown,
  Clock,
  Lock,
  LogOut,
  Moon,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useCampusStore } from '../../hooks/useCampusStore';
import { UFSC_LANDMARKS } from '../../data/ufscTrindade';
import { UfscEmailSchema } from '../../security/schemas';
import { getWomenSpaceEligibility } from '../../security/genderGuard';
import { IS_DEMO_ALLOWED } from '../../utils/envFlags';
import {
  getActivePushStatus,
  getNotificationPermission,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../../services/pushNotifications';
import { ArcBottomSheet } from '../ui/ArcBottomSheet';
import { SfIcon } from '../ui/SfIcon';
import { DropletMascot } from '../mascot/DropletMascot';
import { PwaInstallTutorialBody } from '../onboarding/PwaInstallGuideSheet';

export interface ProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  dark?: boolean;
  onOpenWelcomeBack?: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
  onNotify?: (message: string) => void;
}

/**
 * Profile & Privacy Sheet (Single-Sheet compliant):
 * Uses Radix-powered ArcBottomSheet with native detents, scrim, swipe-down, Escape & focus trap.
 * Exposes verified @ufsc.br identity (without CPF), Women's Space vouching circle,
 * LGPD privacy transparency + 2-step account deletion, and dev-only demo reset.
 */
export const ProfileSheet: React.FC<ProfileSheetProps> = ({
  isOpen,
  onClose,
  dark,
  onOpenWelcomeBack,
  returnFocusRef,
  onNotify,
}) => {
  const {
    userSession,
    selectedBuildings,
    timeSlot,
    isNightMap,
    darkMode,
    hapticsEnabled,
    toggleNightMap,
    toggleDarkMode,
    setHapticsEnabled,
    resetSessionOnly,
    resetAllDemoData,
    vouchWomanByEmail,
    deleteMyAccount,
  } = useCampusStore();

  const isDarkSurface = dark ?? (darkMode || isNightMap);
  const uid = useId().replace(/:/g, '');
  const vouchInputId = `${uid}-vouch-email`;
  const lgpdPolicyId = `${uid}-lgpd-policy`;

  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showLgpdPolicy, setShowLgpdPolicy] = useState(false);
  const [showPwaTutorial, setShowPwaTutorial] = useState(false);

  const [vouchEmail, setVouchEmail] = useState('');
  const [isVouching, setIsVouching] = useState(false);
  const [vouchFeedback, setVouchFeedback] = useState<string | null>(null);
  const [vouchError, setVouchError] = useState<string | null>(null);

  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [isUpdatingPush, setIsUpdatingPush] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void getActivePushStatus()
      .then((status) => {
        if (cancelled) return;
        setPushEnabled((prev) => (prev === status.enabled ? prev : status.enabled));
        setPushPermission((prev) => (prev === status.permission ? prev : status.permission));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleClose = useCallback(() => {
    setConfirmReset(false);
    setConfirmDeleteAccount(false);
    setDeleteError(null);
    setShowLgpdPolicy(false);
    setShowPwaTutorial(false);
    setVouchError(null);
    setVouchFeedback(null);
    onClose();
    window.requestAnimationFrame(() => {
      returnFocusRef?.current?.focus();
    });
  }, [onClose, returnFocusRef]);

  const buildingLabels = useMemo(() => {
    const landmarkMap = new Map(UFSC_LANDMARKS.map((n) => [n.id, n.shortName]));
    return selectedBuildings.map((id) => landmarkMap.get(id) ?? id.toUpperCase());
  }, [selectedBuildings]);

  const womenEligibility = useMemo(
    () => getWomenSpaceEligibility(userSession),
    [userSession]
  );

  if (!isOpen) {
    return null;
  }

  const handleResetSessionOnly = () => {
    setConfirmReset(false);
    setConfirmDeleteAccount(false);
    resetSessionOnly();
    onNotify?.('Sessão UFSC encerrada. Registros do campus mantidos.');
    onClose();
  };

  const handleResetAllDemo = () => {
    setConfirmReset(false);
    setConfirmDeleteAccount(false);
    resetAllDemoData();
    onNotify?.('Dados de demonstração restaurados ao padrão inicial.');
    onClose();
  };

  const handleVouchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVouching) return;
    setVouchError(null);
    setVouchFeedback(null);

    const parsed = UfscEmailSchema.safeParse(vouchEmail);
    if (!parsed.success) {
      setVouchError(
        parsed.error.errors[0]?.message ??
          'Use um e-mail institucional UFSC (@grad.ufsc.br, @posgrad.ufsc.br ou @ufsc.br).'
      );
      return;
    }

    if (
      userSession?.ufscEmail &&
      parsed.data === userSession.ufscEmail.trim().toLowerCase()
    ) {
      setVouchError('Você não pode confirmar o próprio e-mail.');
      return;
    }

    if (!vouchWomanByEmail) {
      setVouchError('Confirmação indisponível no momento.');
      return;
    }

    setIsVouching(true);
    try {
      const result = await vouchWomanByEmail(parsed.data);
      if (!result.success) {
        setVouchError(result.error ?? 'Não foi possível confirmar este e-mail.');
        return;
      }
      setVouchEmail('');
      setVouchFeedback(
        result.message ??
          (result.verified
            ? 'Acesso da colega desbloqueado no Espaço Feminino!'
            : `Confirmação registrada (${result.vouchCount ?? 1}/2).`)
      );
    } catch (err) {
      setVouchError(
        err instanceof Error ? err.message : 'Falha ao enviar confirmação. Tente novamente.'
      );
    } finally {
      setIsVouching(false);
    }
  };

  const handleTogglePush = async () => {
    if (isUpdatingPush) return;
    setIsUpdatingPush(true);
    try {
      if (pushEnabled) {
        await unsubscribeFromPushNotifications(userSession?.userId);
        setPushEnabled(false);
        setPushPermission(getNotificationPermission());
        onNotify?.('Notificações push desativadas.');
      } else {
        const result = await subscribeToPushNotifications(userSession?.userId);
        setPushPermission(getNotificationPermission());
        if (result.success) {
          setPushEnabled(true);
          onNotify?.(
            result.mode === 'web-push'
              ? 'Notificações push ativadas para grupos e alertas.'
              : 'Notificações ativadas neste aparelho.'
          );
        } else {
          setPushEnabled(false);
          onNotify?.(result.error ?? 'Não foi possível ativar as notificações.');
        }
      }
    } finally {
      setIsUpdatingPush(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (isDeletingAccount) return;
    setDeleteError(null);

    if (!deleteMyAccount) {
      setDeleteError('Exclusão de conta indisponível no momento.');
      return;
    }

    setIsDeletingAccount(true);
    try {
      const result = await deleteMyAccount();
      if (!result.success) {
        setDeleteError(
          result.error ?? 'Não foi possível excluir sua conta agora. Tente novamente.'
        );
        return;
      }
      await unsubscribeFromPushNotifications().catch(() => {});
      setPushEnabled(false);
      setPushPermission(getNotificationPermission());
      setConfirmDeleteAccount(false);
      onNotify?.('Sua conta e dados pessoais foram excluídos conforme a LGPD.');
      onClose();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Erro ao excluir sua conta. Tente novamente.'
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <ArcBottomSheet
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
      dark={isDarkSurface}
      detents={[0.82, 0.94]}
      initialDetent={0}
      title={showPwaTutorial ? 'Instalar app no celular' : 'Perfil & Privacidade'}
      description={
        showPwaTutorial
          ? 'Tutorial animado para iOS e Android (PWA)'
          : 'Conta verificada UFSC Trindade'
      }
      closeLabel="Fechar perfil"
    >
      {showPwaTutorial ? (
        <PwaInstallTutorialBody
          dark={isDarkSurface}
          onBack={() => setShowPwaTutorial(false)}
          onNotify={onNotify}
        />
      ) : (
      <div className="space-y-5 pt-1 pb-4">
        {/* Identity Card (Mascot + UFSC Verification Badge + Institutional Email Only) */}
        <div className="ios-grouped-section ios-grouped-divider">
          <div className="px-4 py-3.5 flex items-center gap-3">
            <DropletMascot
              state={isNightMap ? 'sleep' : 'play'}
              expression={isNightMap ? 'somnolent' : 'heureux'}
              inkColor={isDarkSurface ? '#5EC2F3' : '#2563EB'}
              paperColor="var(--bg-elevated)"
              notifColor="#10B981"
              size={52}
              interactive
              ariaLabel="Mascote do perfil"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--bg-fill-secondary)] text-[var(--accent-primary)] border border-[var(--separator)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                  <span>UFSC verificada</span>
                </span>
                {womenEligibility === 'verified' && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                      isDarkSurface
                        ? 'bg-[#10B981]/18 border-[#10B981]/35 text-[#6EE7B7]'
                        : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    }`}
                  >
                    <UserCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Grupo Feminino verificado</span>
                  </span>
                )}
              </div>
              <p className="text-base font-semibold text-[var(--label-primary)] mt-1.5 truncate">
                {userSession?.name ?? 'Estudante UFSC'}
              </p>
              <p className="text-sm text-[var(--label-secondary)] truncate">
                {userSession?.affiliation ?? 'UFSC Campus Trindade'}
              </p>
            </div>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--label-tertiary)] shrink-0">E-mail UFSC verificado</span>
            <span className="font-medium text-[var(--label-primary)] truncate">
              {userSession?.ufscEmail ?? 'Conta local'}
            </span>
          </div>

          <div className="px-4 py-3 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--label-tertiary)]">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Horário habitual</span>
            </span>
            <span className="font-medium text-[var(--label-primary)]">{timeSlot}</span>
          </div>

          <div className="px-4 py-3 flex items-start justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--label-tertiary)] shrink-0 pt-1">
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Prédios frequentes</span>
            </span>
            <div className="flex flex-wrap justify-end gap-1.5">
              {buildingLabels.map((label) => (
                <span
                  key={label}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--bg-fill-secondary)] text-xs font-medium text-[var(--label-primary)]"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Women's Space Trust Circle (only for verified or pending — omitted when blocked) */}
        {womenEligibility === 'verified' && (
          <div className="ios-grouped-section px-4 py-3.5 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[var(--label-primary)]">
                  Círculo de Confiança (Espaço Feminino)
                </h3>
              </div>
              <p className="text-xs text-[var(--label-secondary)] leading-relaxed">
                Confirme o e-mail <span className="font-mono">@ufsc.br</span> de uma colega para ajudar a desbloquear o Espaço Feminino quando o e-mail usar iniciais, matrícula ou nome social (2 confirmações).
              </p>
            </div>

            <form onSubmit={(e) => void handleVouchSubmit(e)} className="space-y-2.5" noValidate>
              <div>
                <label htmlFor={vouchInputId} className="sr-only">
                  E-mail @ufsc.br da colega
                </label>
                <input
                  id={vouchInputId}
                  type="email"
                  inputMode="email"
                  aria-label="E-mail @ufsc.br da colega"
                  value={vouchEmail}
                  onChange={(e) => {
                    setVouchEmail(e.target.value);
                    if (vouchError) setVouchError(null);
                    if (vouchFeedback) setVouchFeedback(null);
                  }}
                  placeholder="ex: colega@grad.ufsc.br"
                  disabled={isVouching}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-2xl text-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                    isDarkSurface
                      ? 'bg-[#0E1319] border-white/14 text-[#E5E4E2] placeholder:text-[#6C8193]'
                      : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8]'
                  }`}
                />
              </div>

              <button
                type="submit"
                disabled={isVouching}
                className={`w-full min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-semibold active:scale-[0.97] transition-[transform,background-color] duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                  isDarkSurface
                    ? 'bg-white text-[#0A0A0A] hover:bg-white/92'
                    : 'bg-[#111827] text-white hover:bg-[#1F2937]'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isVouching ? 'Confirmando...' : 'Confirmar colega'}</span>
              </button>

              {vouchError && (
                <p
                  role="alert"
                  className={`text-xs font-medium px-3 py-2 rounded-xl border ${
                    isDarkSurface
                      ? 'bg-[#2B1215]/90 border-[#EF4444]/35 text-[#FF6961]'
                      : 'bg-red-50 border-red-200 text-[#D70015]'
                  }`}
                >
                  {vouchError}
                </p>
              )}

              {!vouchError && vouchFeedback && (
                <p
                  role="status"
                  className={`text-xs font-medium px-3 py-2 rounded-xl border ${
                    isDarkSurface
                      ? 'bg-[#0F2418]/90 border-[#10B981]/35 text-[#6EE7B7]'
                      : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                  }`}
                >
                  {vouchFeedback}
                </p>
              )}
            </form>
          </div>
        )}

        {womenEligibility === 'pending' && (
          <div className="ios-grouped-section px-4 py-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[var(--label-primary)]">
                Espaço Feminino: verificação pendente
              </h3>
            </div>
            <p className="text-xs text-[var(--label-secondary)] leading-relaxed">
              2 colegas já verificadas podem desbloquear seu acesso pelo e-mail institucional (ideal para e-mails com inicial, matrícula ou nomes como Thaiz e nomes sociais).
            </p>
            <div
              className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                isDarkSurface
                  ? 'bg-[#0E1319]/80 border-white/10'
                  : 'bg-[#F8FAFC] border-[#E2E8F0]'
              }`}
            >
              <span className="text-[var(--label-tertiary)] shrink-0">Informe às colegas:</span>
              <span className="font-mono font-medium text-[var(--label-primary)] truncate">
                {userSession?.ufscEmail ?? 'Seu e-mail @ufsc.br'}
              </span>
            </div>
          </div>
        )}

        {/* Preferences Toggles */}
        <div className="ios-grouped-section ios-grouped-divider">
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <SfIcon
                name={darkMode ? 'moon' : 'sun'}
                filled
                size={16}
                className="text-[var(--accent-primary)]"
              />
              <div>
                <p className="text-sm font-medium text-[var(--label-primary)]">Modo Escuro</p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              aria-label="Modo Escuro"
              onClick={toggleDarkMode}
              className={`min-w-[52px] min-h-[44px] px-1.5 inline-flex items-center rounded-full active:scale-[0.97] transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${darkMode ? 'bg-[#2563EB] justify-end' : 'bg-[#64748B]/40 justify-start'
                }`}
            >
              <span className="w-7 h-7 rounded-full bg-white shadow-xs transition-transform" />
            </button>
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Moon className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-[var(--label-primary)]">Luz Noturna no mapa</p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isNightMap}
              aria-label="Luz Noturna no mapa"
              onClick={toggleNightMap}
              className={`min-w-[52px] min-h-[44px] px-1.5 inline-flex items-center rounded-full active:scale-[0.97] transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${isNightMap ? 'bg-[#2563EB] justify-end' : 'bg-[#64748B]/40 justify-start'
                }`}
            >
              <span className="w-7 h-7 rounded-full bg-white shadow-xs transition-transform" />
            </button>
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-[var(--label-primary)]">
                  Feedback tátil (hápticos)
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={hapticsEnabled}
              aria-label="Feedback tátil (hápticos)"
              onClick={() => setHapticsEnabled(!hapticsEnabled)}
              className={`min-w-[52px] min-h-[44px] px-1.5 inline-flex items-center rounded-full active:scale-[0.97] transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${hapticsEnabled ? 'bg-[#2563EB] justify-end' : 'bg-[#64748B]/40 justify-start'
                }`}
            >
              <span className="w-7 h-7 rounded-full bg-white shadow-xs transition-transform" />
            </button>
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--label-primary)]">
                  Notificações Push
                </p>
                <p className="text-xs text-[var(--label-secondary)] truncate">
                  {pushPermission === 'denied'
                    ? 'Bloqueado nos Ajustes do aparelho'
                    : 'Alertas de grupos e postes próximos'}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={pushEnabled}
              aria-label="Notificações Push"
              disabled={isUpdatingPush}
              onClick={() => void handleTogglePush()}
              className={`min-w-[52px] min-h-[44px] px-1.5 inline-flex items-center rounded-full active:scale-[0.97] transition-all cursor-pointer shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${pushEnabled ? 'bg-[#2563EB] justify-end' : 'bg-[#64748B]/40 justify-start'
                }`}
            >
              <span className="w-7 h-7 rounded-full bg-white shadow-xs transition-transform" />
            </button>
          </div>
        </div>

        {/* App Utilities */}
        <div className="ios-grouped-section ios-grouped-divider">
          <button
            type="button"
            onClick={() => setShowPwaTutorial(true)}
            className="w-full min-h-[48px] px-4 py-3 text-sm font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-fill-secondary)]/60 active:bg-[var(--bg-fill-secondary)] active:scale-[0.99] inline-flex items-center justify-start gap-2.5 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Instalar app no celular (PWA)</span>
          </button>

          {onOpenWelcomeBack && (
            <button
              type="button"
              onClick={onOpenWelcomeBack}
              className="w-full min-h-[48px] px-4 py-3 text-sm font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-fill-secondary)]/60 active:bg-[var(--bg-fill-secondary)] active:scale-[0.99] inline-flex items-center justify-start gap-2.5 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <span>Abrir tela de boas-vindas</span>
            </button>
          )}
        </div>

        {/* Privacidade & LGPD + Session & Account Deletion + Dev Demo Reset */}
        <div className="ios-grouped-section ios-grouped-divider">
          <div className="px-4 py-3 flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--label-secondary)]">
              Privacidade &amp; LGPD
            </h3>
          </div>

          <div>
            <button
              type="button"
              aria-expanded={showLgpdPolicy}
              aria-controls={lgpdPolicyId}
              onClick={() => setShowLgpdPolicy((prev) => !prev)}
              className="w-full min-h-[48px] px-4 py-3 text-sm font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-fill-secondary)]/60 active:bg-[var(--bg-fill-secondary)] active:scale-[0.99] inline-flex items-center justify-between gap-2 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <span>Ver Política de Privacidade (LGPD)</span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 transition-transform ${showLgpdPolicy ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {showLgpdPolicy && (
              <div
                id={lgpdPolicyId}
                className={`px-4 pb-3.5 pt-1 text-xs leading-relaxed space-y-1.5 ${
                  isDarkSurface ? 'text-[#C8D3DC]' : 'text-[#475569]'
                }`}
              >
                <p>
                  <strong className="font-semibold text-[var(--label-primary)]">Dados coletados:</strong>{' '}
                  apenas nome, vínculo universitário e e-mail <span className="font-mono">@ufsc.br</span> (sem CPF).
                </p>
                <p>
                  <strong className="font-semibold text-[var(--label-primary)]">Finalidade e transparência:</strong>{' '}
                  identificação entre estudantes da UFSC para caminhada segura no campus Trindade (LGPD Art. 7º), sem rastreamento passivo em segundo plano.
                </p>
                <p>
                  <strong className="font-semibold text-[var(--label-primary)]">Seus direitos (Art. 18):</strong>{' '}
                  você pode encerrar sua sessão ou excluir permanentemente sua conta e dados abaixo.
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleResetSessionOnly}
            className="w-full min-h-[48px] px-4 py-3 text-sm font-medium text-[var(--label-primary)] hover:bg-[var(--bg-fill-secondary)]/60 active:bg-[var(--bg-fill-secondary)] active:scale-[0.99] inline-flex items-center justify-start gap-2.5 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <LogOut className="w-4 h-4 text-[var(--label-secondary)] shrink-0" aria-hidden="true" />
            <span>Encerrar sessão UFSC</span>
          </button>

          {!confirmDeleteAccount ? (
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteAccount(true);
                setConfirmReset(false);
                setDeleteError(null);
              }}
              className="w-full min-h-[48px] px-4 py-3 text-sm font-medium text-[#EF4444] hover:bg-[#EF4444]/8 active:bg-[#EF4444]/14 active:scale-[0.99] inline-flex items-center justify-start gap-2.5 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444]"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Excluir minha conta e dados (LGPD)</span>
            </button>
          ) : (
            <div className="px-4 py-3.5 space-y-2.5 bg-[#EF4444]/6">
              <p className="text-xs font-medium text-[var(--label-primary)] leading-snug">
                Esta ação apaga permanentemente seu perfil, vínculo de verificação e dados pessoais vinculados à conta. Deseja continuar?
              </p>
              {deleteError && (
                <p
                  role="alert"
                  className={`text-xs font-medium px-3 py-2 rounded-xl border ${
                    isDarkSurface
                      ? 'bg-[#2B1215]/90 border-[#EF4444]/35 text-[#FF6961]'
                      : 'bg-red-50 border-red-200 text-[#D70015]'
                  }`}
                >
                  {deleteError}
                </p>
              )}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={() => void handleDeleteAccount()}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-full bg-[#EF4444] text-white text-xs sm:text-sm font-semibold hover:bg-[#DC2626] active:scale-[0.97] inline-flex items-center justify-center gap-1.5 transition-[transform,background-color] duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444]"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{isDeletingAccount ? 'Excluindo...' : 'Confirmar exclusão definitiva'}</span>
                </button>
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={() => {
                    setConfirmDeleteAccount(false);
                    setDeleteError(null);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[var(--bg-fill-secondary)] text-[var(--label-primary)] text-xs sm:text-sm font-medium hover:bg-[var(--bg-fill-secondary)]/80 active:scale-[0.97] inline-flex items-center justify-center transition-[transform,background-color] duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {IS_DEMO_ALLOWED && (
            !confirmReset ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(true);
                  setConfirmDeleteAccount(false);
                }}
                className="w-full min-h-[48px] px-4 py-3 text-sm font-medium text-[#EF4444] hover:bg-[#EF4444]/8 active:bg-[#EF4444]/14 active:scale-[0.99] inline-flex items-center justify-start gap-2.5 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444]"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Resetar dados demo</span>
              </button>
            ) : (
              <div className="px-4 py-3.5 space-y-2.5 bg-[#EF4444]/6">
                <p className="text-xs font-medium text-[var(--label-primary)] leading-snug">
                  Restaurar postes, rotas e denúncias ao estado inicial?
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleResetAllDemo}
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-full bg-[#EF4444] text-white text-xs sm:text-sm font-semibold hover:bg-[#DC2626] active:scale-[0.97] inline-flex items-center justify-center gap-1.5 transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444]"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Confirmar restauração</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[var(--bg-fill-secondary)] text-[var(--label-primary)] text-xs sm:text-sm font-medium hover:bg-[var(--bg-fill-secondary)]/80 active:scale-[0.97] inline-flex items-center justify-center transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </div>
      )}
    </ArcBottomSheet>
  );
};
