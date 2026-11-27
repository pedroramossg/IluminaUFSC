import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Navigation,
  Plus,
  Route as RouteIcon,
  Share2,
  ShieldCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { BottomSheet, SheetDetent } from '../ui/BottomSheet';
import { SfIcon } from '../ui/SfIcon';
import { CompanionChatView } from './CompanionChatView';
import { DropletMascot } from '../mascot/DropletMascot';
import {
  TrioCharacterAvatar,
  TrioMascotStack,
  getTrioVariantForId,
} from '../mascot/TrioMascotBadge';
import { getRouteMascotMood } from '../../mascot/moods';
import { useCampusStore } from '../../hooks/useCampusStore';
import {
  LANDMARK_LABEL_BY_ID,
  buildPeerDisplayName,
  getCompanionOccupiedSeats,
} from '../../hooks/campusStore/campusSync';
import {
  canUseWomenOnlyGroups,
  getWomenSpaceEligibility,
} from '../../security/genderGuard';
import { buildExternalWalkingUrls, buildWhatsAppInvite } from '../../utils/externalMaps';
import { CreateWalkingGroupForm } from './CreateWalkingGroupForm';
import type {
  ChatMessage,
  CompanionMatch,
  RouteMode,
  RouteResult,
} from '../../types/campus';

export interface RouteSheetProps {
  detent: SheetDetent;
  onDetentChange: (detent: SheetDetent) => void;
  isNightMap: boolean;
  activeOriginId: string;
  activeDestinationId: string;
  routeMode: RouteMode;
  brightestRoute: RouteResult;
  fastestRoute: RouteResult;
  activeRoute: RouteResult;
  companionMatches: CompanionMatch[];
  chatMessages: Record<string, ChatMessage[]>;
  activeChatCompanionId: string | null;
  onSelectRouteMode: (mode: RouteMode) => void;
  onToggleJoinCompanion: (companionId: string) => { success: boolean; error?: string } | void;
  onOpenChat: (companionId: string) => void;
  onCloseChat: () => void;
  onSendChatMessage: (companionId: string, text: string) => { success: boolean; error?: string };
  onNotify?: (message: string) => void;
}

/**
 * Single unified BottomSheet for the Map tab (Apple HIG Single-Sheet Rule).
 * Displays route comparison ("Mais Iluminada" vs "Mais Rápida"), walking groups
 * with inline group creation, and transitions in-place to CompanionChatView.
 */
export const RouteSheet: React.FC<RouteSheetProps> = ({
  detent,
  onDetentChange,
  isNightMap,
  activeOriginId,
  activeDestinationId,
  routeMode,
  brightestRoute,
  fastestRoute,
  activeRoute,
  companionMatches,
  chatMessages,
  activeChatCompanionId,
  onSelectRouteMode,
  onToggleJoinCompanion,
  onOpenChat,
  onCloseChat,
  onSendChatMessage,
  onNotify,
}) => {
  const { createWalkingGroup, userSession } = useCampusStore();
  const canAccessWomenOnly = useMemo(
    () => canUseWomenOnlyGroups(userSession),
    [userSession]
  );
  const womenEligibility = useMemo(
    () => getWomenSpaceEligibility(userSession),
    [userSession]
  );

  const individualPeers = useMemo(
    () => companionMatches.filter((c) => !c.isGroup),
    [companionMatches]
  );

  // Companion filter state (Canvas Bloco 9: Todos | Grupo Feminino)
  const [companionFilter, setCompanionFilter] = useState<'all' | 'womenOnly'>('all');
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Inline group creation state (Apple HIG Single-Sheet Rule: no nested modal)
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  const originShort = LANDMARK_LABEL_BY_ID.get(activeOriginId) ?? activeOriginId;
  const destShort = LANDMARK_LABEL_BY_ID.get(activeDestinationId) ?? activeDestinationId;

  const activeChatCompanion = useMemo(
    () => companionMatches.find((c) => c.id === activeChatCompanionId) ?? null,
    [companionMatches, activeChatCompanionId]
  );

  const pathSet = useMemo(() => new Set(activeRoute.path), [activeRoute.path]);

  // Prioritize groups and companions on or intersecting the active route corridor
  // Hide exclusive Grupo Feminino entries when account email does not qualify as female
  const sortedCompanions = useMemo(() => {
    const visiblePool = canAccessWomenOnly
      ? companionMatches
      : companionMatches.filter((c) => !c.womenOnly);

    return [...visiblePool].sort((a, b) => {
      const aGroup = a.isGroup ? 2 : 0;
      const bGroup = b.isGroup ? 2 : 0;
      const aMatch = pathSet.has(a.originId) || pathSet.has(a.destinationId) ? 1 : 0;
      const bMatch = pathSet.has(b.originId) || pathSet.has(b.destinationId) ? 1 : 0;
      return bGroup + bMatch - (aGroup + aMatch);
    });
  }, [canAccessWomenOnly, companionMatches, pathSet]);

  const womenOnlyCount = useMemo(
    () => sortedCompanions.filter((c) => Boolean(c.womenOnly)).length,
    [sortedCompanions]
  );

  const visibleCompanions = useMemo(() => {
    if (canAccessWomenOnly && companionFilter === 'womenOnly') {
      return sortedCompanions.filter((c) => Boolean(c.womenOnly));
    }
    return sortedCompanions;
  }, [canAccessWomenOnly, companionFilter, sortedCompanions]);

  const routeBreadcrumb = useMemo(() => {
    return activeRoute.path.map((id) => LANDMARK_LABEL_BY_ID.get(id) ?? id).join(' → ');
  }, [activeRoute.path]);

  const comparisonRoute = routeMode === 'brightest' ? fastestRoute : brightestRoute;
  const isIdenticalComparison = Boolean(
    activeRoute?.path &&
      comparisonRoute?.path &&
      activeRoute.path.join(',') === comparisonRoute.path.join(',')
  );

  const externalUrls = useMemo(
    () => buildExternalWalkingUrls(activeRoute.coordinates),
    [activeRoute.coordinates]
  );

  const mutedTextClass = isNightMap ? 'text-[#94A3B8]' : 'text-[#475569]';

  const routeMood = useMemo(
    () => getRouteMascotMood(activeRoute, originShort, destShort),
    [activeRoute, originShort, destShort]
  );

  const sheetMascotState =
    sortedCompanions.some((c) => c.isUserJoined) && !routeMood.tremble
      ? 'notify'
      : routeMood.state;

  const handleOpenCreateGroup = () => {
    const next = !isCreatingGroup;
    setIsCreatingGroup(next);
    if (next && detent !== 'expanded') {
      onDetentChange('expanded');
    }
  };

  const handleCopyInvite = (compId: string, inviteText: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(inviteText).catch(() => {});
    }
    setCopiedInviteId(compId);
    onNotify?.('Convite copiado e pronto para enviar!');
  };

  return (
    <BottomSheet
      detent={detent}
      onDetentChange={onDetentChange}
      dark={isNightMap}
      grabberLabel="Alternar painel de rota e colegas"
    >
      {activeChatCompanion ? (
        <CompanionChatView
          companion={activeChatCompanion}
          messages={chatMessages[activeChatCompanion.id] || []}
          isNightMap={isNightMap}
          onBack={onCloseChat}
          onSendMessage={onSendChatMessage}
          onToggleJoin={onToggleJoinCompanion}
          onNotify={onNotify}
        />
      ) : (
        <div className="space-y-4">
          {/* Summary Header + Live Mascot Reaction */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold tracking-tight truncate">
                  {originShort} → {destShort}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    activeRoute.hasDarkWarning
                      ? isNightMap
                        ? 'bg-[#FF3B30]/20 text-[#FCA5A5]'
                        : 'bg-[#FFF1F2] text-[#D70015]'
                      : isNightMap
                        ? 'bg-[#10B981]/20 text-[#6EE7B7]'
                        : 'bg-[#D1FAE5] text-[#065F46]'
                  }`}
                >
                  {activeRoute.hasDarkWarning ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Trecho escuro</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{activeRoute.illuminationPercentage}% iluminada</span>
                    </>
                  )}
                </span>
              </div>
              <p className={`text-xs mt-0.5 truncate ${mutedTextClass}`}>
                {activeRoute.estimatedMinutes} min a pé • {activeRoute.distanceMeters} m •{' '}
                {routeBreadcrumb}
              </p>
            </div>

            <DropletMascot
              state={sheetMascotState}
              expression={routeMood.expression}
              tremble={routeMood.tremble}
              inkColor={isNightMap && !routeMood.tremble ? '#5EC2F3' : routeMood.inkColor}
              paperColor={isNightMap ? '#0B1120' : '#FFFFFF'}
              notifColor={routeMood.notifColor}
              size={58}
              interactive
              ariaLabel="Status animado da rota"
              className="shrink-0"
            />
          </div>

          {/* Mascot Speech Reaction Bubble */}
          <div
            className={`rounded-2xl px-3.5 py-2 text-xs font-medium border ${
              routeMood.tremble
                ? isNightMap
                  ? 'bg-[#FF3B30]/12 border-[#FF3B30]/35 text-[#FECACA]'
                  : 'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]'
                : isNightMap
                  ? 'bg-[#111C34] border-[#1E293B] text-[#E2E8F0]'
                  : 'bg-[#EFF6FF] border-[#DBEAFE] text-[#1E3A8A]'
            }`}
          >
            {routeMood.bubble}
          </div>

          {/* Route Mode Comparison Switcher */}
          <div
            role="group"
            aria-label="Comparação de rotas"
            className="grid grid-cols-2 gap-2.5"
          >
            {/* Mais Iluminada */}
            <button
              type="button"
              onClick={() => onSelectRouteMode('brightest')}
              aria-pressed={routeMode === 'brightest'}
              className={`min-h-[44px] rounded-2xl p-3 text-left border transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                routeMode === 'brightest'
                  ? isNightMap
                    ? 'bg-[#5EC2F3] text-[#0B1120] border-[#5EC2F3] shadow-sm'
                    : 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                  : isNightMap
                    ? 'bg-[#111C34] text-[#F8FAFC] border-[#1E293B] hover:border-[#5EC2F3]/60'
                    : 'bg-[#F8FAFC] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 text-xs font-semibold">
                  <SfIcon name="sun" filled={routeMode === 'brightest'} size={14} />
                  <span>Mais Iluminada</span>
                </span>
                {brightestRoute.hasDarkWarning && (
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-[#D97706] shrink-0"
                    aria-label="Alerta de trecho escuro"
                  />
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="text-lg font-medium">{brightestRoute.estimatedMinutes} min</span>
                <span
                  className={`text-xs ${
                    routeMode === 'brightest'
                      ? isNightMap
                        ? 'text-[#0B1120]/80'
                        : 'text-white/85'
                      : mutedTextClass
                  }`}
                >
                  ({brightestRoute.distanceMeters} m)
                </span>
              </div>
              <p
                className={`text-xs mt-0.5 font-medium ${
                  routeMode === 'brightest'
                    ? isNightMap
                      ? 'text-[#0B1120]'
                      : 'text-[#DBEAFE]'
                    : isNightMap
                      ? 'text-[#34D399]'
                      : 'text-[#059669]'
                }`}
              >
                {brightestRoute.illuminationPercentage}% iluminada
              </p>
              {isIdenticalComparison && routeMode !== 'brightest' && (
                <span
                  className={`mt-1.5 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
                    isNightMap
                      ? 'bg-[#5EC2F3]/15 text-[#93C5FD]'
                      : 'bg-[#DBEAFE] text-[#1E40AF]'
                  }`}
                >
                  Trajeto já é o mais seguro/rápido
                </span>
              )}
            </button>

            {/* Mais Rápida */}
            <button
              type="button"
              onClick={() => onSelectRouteMode('fastest')}
              aria-pressed={routeMode === 'fastest'}
              className={`min-h-[44px] rounded-2xl p-3 text-left border transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                routeMode === 'fastest'
                  ? isNightMap
                    ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                    : 'bg-[#0F172A] text-white border-[#0F172A] shadow-sm'
                  : isNightMap
                    ? 'bg-[#111C34] text-[#F8FAFC] border-[#1E293B] hover:border-[#5EC2F3]/60'
                    : 'bg-[#F8FAFC] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 text-xs font-semibold">
                  <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mais Rápida</span>
                </span>
                {fastestRoute.hasDarkWarning && (
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      routeMode === 'fastest' ? 'text-[#FCD34D]' : 'text-[#D70015]'
                    }`}
                    aria-label="Alerta de trecho escuro"
                  />
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="text-lg font-medium">{fastestRoute.estimatedMinutes} min</span>
                <span
                  className={`text-xs ${
                    routeMode === 'fastest' ? 'text-white/85' : mutedTextClass
                  }`}
                >
                  ({fastestRoute.distanceMeters} m)
                </span>
              </div>
              <p
                className={`text-xs mt-0.5 font-medium ${
                  fastestRoute.hasDarkWarning
                    ? routeMode === 'fastest'
                      ? 'text-[#FDE68A]'
                      : isNightMap
                        ? 'text-[#FCA5A5]'
                        : 'text-[#D70015]'
                    : routeMode === 'fastest'
                      ? 'text-[#A7F3D0]'
                      : mutedTextClass
                }`}
              >
                {fastestRoute.illuminationPercentage}% iluminada
                {fastestRoute.hasDarkWarning ? ' • Alerta escuro' : ''}
              </p>
              {isIdenticalComparison && routeMode !== 'fastest' && (
                <span
                  className={`mt-1.5 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
                    isNightMap
                      ? 'bg-white/10 text-[#CBD5E1]'
                      : 'bg-[#E2E8F0] text-[#334155]'
                  }`}
                >
                  Trajeto já é o mais seguro/rápido
                </span>
              )}
            </button>
          </div>

          {/* External Walking Navigation Export (Google Maps & Apple Maps) */}
          {externalUrls && (
            <div
              role="group"
              aria-label="Abrir trajeto em aplicativo de navegação"
              className="grid grid-cols-2 gap-2.5"
            >
              <a
                href={externalUrls.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Abrir rota no Google Maps"
                className={`min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-all active:scale-[0.98] ${
                  isNightMap
                    ? 'bg-[#111C34] text-[#F8FAFC] border-[#1E293B] hover:border-[#5EC2F3]'
                    : 'bg-[#F8FAFC] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]'
                }`}
              >
                <Navigation
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isNightMap ? 'text-[#5EC2F3]' : 'text-[#2563EB]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Abrir no Google Maps</span>
              </a>

              <a
                href={externalUrls.appleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Abrir rota no Apple Maps"
                className={`min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-all active:scale-[0.98] ${
                  isNightMap
                    ? 'bg-[#111C34] text-[#F8FAFC] border-[#1E293B] hover:border-[#5EC2F3]'
                    : 'bg-[#F8FAFC] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]'
                }`}
              >
                <ExternalLink
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isNightMap ? 'text-[#34D399]' : 'text-[#059669]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Abrir no Apple Maps</span>
              </a>
            </div>
          )}

          {/* Dark Warning Banner when active route passes through dark/burned segments */}
          {activeRoute.hasDarkWarning && (
            <div
              role="note"
              className={`rounded-2xl p-3 border flex items-start gap-2.5 text-xs ${
                isNightMap
                  ? 'bg-[#FF3B30]/15 border-[#FF3B30]/40 text-[#FEE2E2]'
                  : 'bg-[#FFF1F2] border-[#FECDD3] text-[#881337]'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  isNightMap ? 'text-[#FF6B6B]' : 'text-[#D70015]'
                }`}
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Trecho escuro ou poste queimado neste trajeto</p>
                <p className={`mt-0.5 ${isNightMap ? 'text-[#FECACA]' : 'text-[#9F1239]'}`}>
                  Considere a rota Mais Iluminada ou caminhe em grupo pelo corredor central.
                </p>
              </div>
            </div>
          )}

          {/* Walking Groups & Campus Companions Section */}
          <div className="pt-1 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <TrioMascotStack size={22} />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold truncate">Colegas e grupos na rota</h3>
                  <p className={`text-[11px] ${mutedTextClass}`}>
                    {sortedCompanions.length} ativos no campus
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenCreateGroup}
                aria-expanded={isCreatingGroup}
                className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-all active:scale-[0.97] cursor-pointer shrink-0 ${
                  isCreatingGroup
                    ? isNightMap
                      ? 'bg-[#1E293B] text-[#F8FAFC] border-[#334155]'
                      : 'bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#2563EB] text-white border-[#2563EB] hover:bg-[#1D4ED8]'
                }`}
              >
                {isCreatingGroup ? (
                  <>
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cancelar</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Criar grupo</span>
                  </>
                )}
              </button>
            </div>

            {womenEligibility === 'pending' && (
              <div
                role="note"
                className={`rounded-2xl px-3.5 py-2.5 border text-xs leading-relaxed ${
                  isNightMap
                    ? 'bg-[#EC4899]/10 border-[#EC4899]/30 text-[#FBCFE8]'
                    : 'bg-[#FDF2F8] border-[#FBCFE8] text-[#9D174D]'
                }`}
              >
                <span className="font-semibold">Espaço Feminino pendente:</span>{' '}
                peça a 2 colegas verificadas para confirmar seu e-mail <span className="font-mono">@ufsc.br</span> no Perfil (Círculo de Confiança) para desbloquear os Grupos Femininos.
              </div>
            )}

            {joinError && (
              <p
                role="alert"
                className={`text-xs font-medium px-3 py-2 rounded-xl border ${
                  isNightMap
                    ? 'bg-[#2B1215]/90 border-[#EF4444]/40 text-[#FF6961]'
                    : 'bg-red-50 border-red-200 text-[#D70015]'
                }`}
              >
                {joinError}
              </p>
            )}

            {/* Companion Filter Pills: Todos | Grupo Feminino (visível somente para contas femininas) */}
            {canAccessWomenOnly && (
              <div
                role="group"
                aria-label="Filtrar colegas e grupos"
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setCompanionFilter('all')}
                  aria-pressed={companionFilter === 'all'}
                  className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer ${
                    companionFilter === 'all'
                      ? isNightMap
                        ? 'bg-[#5EC2F3] text-[#0B1120] border-[#5EC2F3]'
                        : 'bg-[#0F172A] text-white border-[#0F172A]'
                      : isNightMap
                        ? 'bg-[#111C34] text-[#E2E8F0] border-[#1E293B] hover:border-[#5EC2F3]/60'
                        : 'bg-[#F8FAFC] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]/60'
                  }`}
                >
                  <span>Todos</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      companionFilter === 'all'
                        ? isNightMap
                          ? 'bg-[#0B1120]/15 text-[#0B1120]'
                          : 'bg-white/20 text-white'
                        : isNightMap
                          ? 'bg-white/10 text-[#CBD5E1]'
                          : 'bg-[#E2E8F0] text-[#334155]'
                    }`}
                  >
                    {sortedCompanions.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCompanionFilter('womenOnly')}
                  aria-pressed={companionFilter === 'womenOnly'}
                  className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer ${
                    companionFilter === 'womenOnly'
                      ? isNightMap
                        ? 'bg-[#EC4899] text-white border-[#EC4899]'
                        : 'bg-[#BE185D] text-white border-[#BE185D]'
                      : isNightMap
                        ? 'bg-[#111C34] text-[#FBCFE8] border-[#1E293B] hover:border-[#F472B6]/60'
                        : 'bg-[#FDF2F8] text-[#9D174D] border-[#FBCFE8] hover:border-[#DB2777]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Grupo Feminino</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      companionFilter === 'womenOnly'
                        ? 'bg-white/20 text-white'
                        : isNightMap
                          ? 'bg-[#EC4899]/25 text-[#F9A8D4]'
                          : 'bg-[#FCE7F3] text-[#9D174D]'
                    }`}
                  >
                    {womenOnlyCount}
                  </span>
                </button>
              </div>
            )}

            {/* Inline Group Creation Panel (no nested sheet/modal) */}
            {isCreatingGroup && (
              <CreateWalkingGroupForm
                isNightMap={isNightMap}
                activeOriginId={activeOriginId}
                activeDestinationId={activeDestinationId}
                individualPeers={individualPeers}
                canAccessWomenOnly={canAccessWomenOnly}
                onCreateGroup={createWalkingGroup}
                onGroupCreated={(group) => {
                  setIsCreatingGroup(false);
                  onOpenChat(group.id);
                }}
              />
            )}

            {visibleCompanions.length === 0 ? (
              <div
                className={`rounded-2xl p-4 border text-xs text-center ${
                  isNightMap
                    ? 'bg-[#111C34] border-white/10 text-[#94A3B8]'
                    : 'bg-[#F8FAFC] border-[var(--separator)] text-[#475569]'
                }`}
              >
                Nenhum grupo feminino ativo no momento. Use &ldquo;Criar grupo&rdquo; acima para organizar uma caminhada segura.
              </div>
            ) : (
              <ul
                className={`rounded-2xl overflow-hidden divide-y ${
                  isNightMap
                    ? 'bg-[#111C34] divide-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'bg-[#F8FAFC] divide-[var(--separator)] shadow-[0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.65)]'
                }`}
              >
                {visibleCompanions.map((comp) => {
                  const onCorridor =
                    pathSet.has(comp.originId) || pathSet.has(comp.destinationId);
                  const compOrigin = LANDMARK_LABEL_BY_ID.get(comp.originId) ?? comp.originId;
                  const compDest =
                    LANDMARK_LABEL_BY_ID.get(comp.destinationId) ?? comp.destinationId;
                  const members = comp.isGroup && comp.members ? comp.members : [];
                  const title = comp.groupTitle || comp.name;
                  const occupiedSeats = getCompanionOccupiedSeats(comp);
                  const isGroupFull =
                    typeof comp.maxSeats === 'number' &&
                    occupiedSeats >= comp.maxSeats &&
                    !comp.isUserJoined;
                  const { inviteText, whatsappUrl } = buildWhatsAppInvite({
                    id: comp.id,
                    title,
                    originLabel: compOrigin,
                    destLabel: compDest,
                    departureTime: comp.departureTime,
                    meetingPoint: comp.meetingPoint,
                    womenOnly: comp.womenOnly,
                    inviteToken: comp.inviteToken,
                  });

                  return (
                    <li
                      key={comp.id}
                      className="p-3.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {members.length > 0 ? (
                            <span
                              className="inline-flex items-center -space-x-2 shrink-0 pt-0.5"
                              aria-hidden="true"
                            >
                              {members.slice(0, 3).map((member, idx) => (
                                <TrioCharacterAvatar
                                  key={member.id}
                                  variant={member.mascotVariant}
                                  size={30}
                                  className={idx === 1 ? 'z-10' : ''}
                                />
                              ))}
                            </span>
                          ) : (
                            <TrioCharacterAvatar
                              variant={getTrioVariantForId(comp.id)}
                              size={40}
                              className="shrink-0"
                            />
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold truncate">{title}</span>
                              {comp.womenOnly && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    isNightMap
                                      ? 'bg-[#EC4899]/20 text-[#F9A8D4] border border-[#EC4899]/35'
                                      : 'bg-[#FDF2F8] text-[#BE185D] border border-[#FBCFE8]'
                                  }`}
                                >
                                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                  <span>Grupo feminino</span>
                                </span>
                              )}
                              {comp.isGroup && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                    isNightMap
                                      ? 'bg-[#5EC2F3]/15 text-[#5EC2F3]'
                                      : 'bg-[#EFF6FF] text-[#2563EB]'
                                  }`}
                                >
                                  <Users className="w-3 h-3" aria-hidden="true" />
                                  <span>{members.length + 1} no grupo</span>
                                </span>
                              )}
                              {typeof comp.maxSeats === 'number' && (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums ${
                                    isNightMap
                                      ? 'bg-white/10 text-[#E2E8F0]'
                                      : 'bg-[#E2E8F0]/70 text-[#334155]'
                                  }`}
                                >
                                  {occupiedSeats}/{comp.maxSeats} vagas
                                </span>
                              )}
                              {onCorridor && (
                                <span
                                  className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                    isNightMap
                                      ? 'bg-white/10 text-[#F8FAFC]'
                                      : 'bg-[#F8FAFC] text-[#0F172A] border border-[#D5E0EE]'
                                  }`}
                                >
                                  No seu corredor
                                </span>
                              )}
                            </div>

                            <p className={`text-xs truncate mt-0.5 ${mutedTextClass}`}>
                              {comp.isGroup && members.length > 0
                                ? `Com ${buildPeerDisplayName(members)}`
                                : comp.ufscAffiliation}
                            </p>

                            <p className={`text-xs mt-1 font-medium ${mutedTextClass}`}>
                              {compOrigin} → {compDest} •{' '}
                              <Clock className="inline w-3 h-3 -mt-0.5" aria-hidden="true" />{' '}
                              {comp.departureTime}
                            </p>

                            {comp.meetingPoint && (
                              <p className={`text-xs mt-0.5 truncate ${mutedTextClass}`}>
                                <MapPin className="inline w-3 h-3 -mt-0.5 mr-1" aria-hidden="true" />
                                Encontro: {comp.meetingPoint}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isGroupFull}
                          onClick={() => {
                            const res = onToggleJoinCompanion(comp.id);
                            if (res && typeof res === 'object' && 'success' in res && !res.success) {
                              setJoinError(res.error ?? 'Não foi possível entrar no grupo.');
                            } else {
                              setJoinError(null);
                            }
                          }}
                          aria-pressed={Boolean(comp.isUserJoined)}
                          className={`flex-1 min-w-[116px] min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-all enabled:active:scale-[0.97] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            comp.isUserJoined
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : isNightMap
                                ? 'bg-[#0B1120] text-[#F8FAFC] border-[#1E293B] hover:border-[#5EC2F3]'
                                : 'bg-white text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]'
                          }`}
                        >
                          {comp.isUserJoined && (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {comp.isUserJoined ? 'No grupo' : isGroupFull ? 'Lotado' : 'Entrar no grupo'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenChat(comp.id)}
                          className={`flex-1 min-w-[126px] min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer ${
                            isNightMap
                              ? 'bg-[#F8FAFC] text-[#0B1120] hover:bg-white'
                              : 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Combinar trajeto</span>
                        </button>

                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleCopyInvite(comp.id, inviteText)}
                          aria-label={`Compartilhar no WhatsApp convite de ${title}`}
                          className={`min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-all active:scale-[0.97] shrink-0 ${
                            copiedInviteId === comp.id
                              ? isNightMap
                                ? 'bg-[#10B981]/20 text-[#6EE7B7] border-[#10B981]/45'
                                : 'bg-[#D1FAE5] text-[#065F46] border-[#10B981]/40'
                              : isNightMap
                                ? 'bg-[#0B1120] text-[#E2E8F0] border-[#1E293B] hover:border-[#5EC2F3]'
                                : 'bg-white text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]'
                          }`}
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{copiedInviteId === comp.id ? 'Copiado' : 'Convidar'}</span>
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
