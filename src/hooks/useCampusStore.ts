import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import type {
  PersistedCampusState,
  LampPost,
  LampPostStatus,
  EdgeRatingSummary,
  IncidentReport,
  CompanionMatch,
  GroupMember,
  ChatMessage,
  GovBrSession,
  RouteMode,
  RouteResult,
  ReportCategory,
  Coordinates,
} from '../types/campus';
import { getSeedCampusState, UFSC_LANDMARKS } from '../data/ufscTrindade';
import { findRoute } from '../engine/routing';
import { loadCampusState, saveCampusState, CAMPUS_STORAGE_KEY } from '../security/storage';
import {
  LightRatingSchema,
  ReportSubmissionSchema,
  ChatMessageSchema,
  ScheduledDepartureSchema,
  WalkingGroupCreationSchema,
  CompanionMatchSchema,
  UfscEmailSchema,
  isSafeText,
} from '../security/schemas';
import {
  canUseWomenOnlyGroups,
  isMemberEligibleForWomenOnly,
} from '../security/genderGuard';
import { dataUrlToBlob } from '../security/fileValidation';
import { IS_DEMO_ALLOWED } from '../utils/envFlags';
import {
  blockUserRemote,
  createIncidentReportRemote,
  createWalkingGroupRemote,
  deleteAccountRemote,
  fetchCampusSnapshot,
  fetchCurrentUserProfile,
  fetchScheduledDepartureRemote,
  isBackendActive,
  joinWalkingGroupRemote,
  leaveWalkingGroupRemote,
  removeGroupMemberRemote,
  reportSafetyAbuseRemote,
  sendGroupMessageRemote,
  submitEdgeRatingRemote,
  submitLampPostReportRemote,
  subscribeCampusRealtime,
  toggleMessageReactionRemote,
  uploadReportEvidenceRemote,
  upsertScheduledDepartureRemote,
  upsertUserProfile,
  vouchWomanAccountRemote,
  type SafetyAbuseReason,
} from '../services/campusBackend';
import { PUSH_OPTIN_STORAGE_KEY } from '../services/pushNotifications';
import { getCurrentSupabaseUser, signOutUfscAuth } from '../services/ufscOtpAuth';
import { pickTrioVariant } from '../components/mascot/TrioMascotBadge';
import { useHaptics } from './useHaptics';

const SYNC_CHANNEL_NAME = 'rua-escura-campus-sync';
const LANDMARK_LABEL_BY_ID = new Map(UFSC_LANDMARKS.map((l) => [l.id, l.shortName]));
const IS_TEST_ENV =
  (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test';

function createMessageId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildContextualReply(
  userText: string,
  responderName: string,
  routeLabel: string
): string {
  const lower = userText.toLowerCase();
  const firstName = responderName.split(' ')[0] || 'Colega';
  if (lower.includes('saio') || lower.includes('min') || lower.includes('cheg')) {
    return `Fechado! Já estou saindo também — te encontro em poucos minutos no trajeto (${routeLabel}).`;
  }
  if (lower.includes('bu') || lower.includes('entrada') || lower.includes('ru') || lower.includes('ctc')) {
    return `Combinado! Passo ali na entrada combinada seguindo por ${routeLabel}. Estou de mochila escura.`;
  }
  if (lower.includes('escuro') || lower.includes('poste') || lower.includes('luz')) {
    return `Boa, vamos pela via mais iluminada mesmo. Se vermos poste apagado já registramos no app.`;
  }
  if (lower.includes('?') || lower.includes('vamos') || lower.includes('bora') || lower.includes('oi')) {
    return `Bora sim! Aqui é ${firstName}, já deixei a rota ${routeLabel} aberta pra irmos juntos.`;
  }
  return `Recebido! Seguindo juntos por ${routeLabel} fica bem mais tranquilo.`;
}

export interface CreateWalkingGroupInput {
  title: string;
  originId: string;
  destinationId: string;
  departureTime: string;
  memberIds: string[];
  meetingPoint?: string;
  womenOnly?: boolean;
  maxSeats?: number;
}

export interface UpdateLampPostOptions {
  burnReason?: LampPost['burnReason'];
  coords?: Coordinates | null;
}

export interface UpdateLampPostResult {
  success: boolean;
  appliedStatus: LampPostStatus;
  quorumPending?: boolean;
  message?: string;
  error?: string;
}

export interface SafetyAbuseInput {
  targetUserId?: string;
  targetGroupId?: string;
  targetReportId?: string;
  reason: SafetyAbuseReason;
  details?: string;
}

export interface CampusStoreContextType {
  version: number;
  onboardingCompleted: boolean;
  selectedBuildings: string[];
  timeSlot: string;
  isNightMap: boolean;
  darkMode: boolean;
  hapticsEnabled: boolean;
  userSession: GovBrSession | null;
  posts: LampPost[];
  edgeRatings: Record<string, EdgeRatingSummary>;
  reports: IncidentReport[];
  companionMatches: CompanionMatch[];
  chatMessages: Record<string, ChatMessage[]>;
  typingByChannel: Record<string, string[]>;
  readByChannel: Record<string, Record<string, string>>;
  activeOriginId: string;
  activeDestinationId: string;
  routeMode: RouteMode;
  scheduledDeparture?: {
    time: string;
    updatedAt: string;
  };
  blockedUserIds: string[];
  vouchedEmails: string[];

  brightestRoute: RouteResult;
  fastestRoute: RouteResult;
  activeRoute: RouteResult;

  completeOnboarding: (params: {
    selectedBuildings: string[];
    timeSlot: string;
    isNightMap: boolean;
    session: GovBrSession;
  }) => void;
  updateLampPostStatus: (
    postId: string,
    status: LampPostStatus,
    burnReasonOrOptions?: LampPost['burnReason'] | UpdateLampPostOptions
  ) => UpdateLampPostResult | Promise<UpdateLampPostResult>;
  rateEdgeLighting: (edgeId: string, rating: number) => { success: boolean; error?: string };
  submitReport: (input: {
    category: ReportCategory;
    location: string;
    description: string;
    isConfidential?: boolean;
    photoThumbnailUrl?: string;
  }) => { success: boolean; error?: string; report?: IncidentReport };
  toggleJoinCompanion: (companionId: string) => { success: boolean; error?: string };
  createWalkingGroup: (
    input: CreateWalkingGroupInput
  ) => { success: boolean; error?: string; group?: CompanionMatch };
  sendChatMessage: (companionId: string, text: string) => { success: boolean; error?: string };
  reactToChatMessage: (channelId: string, messageId: string, emoji: string) => void;
  sendArrivalCheckIn: (channelId: string) => { success: boolean; error?: string };
  setRouteEndpoints: (originId: string, destinationId: string) => void;
  swapEndpoints: () => void;
  setRouteMode: (mode: RouteMode) => void;
  scheduleDeparture: (time: string) => { success: boolean; error?: string };
  toggleNightMap: () => void;
  toggleDarkMode: () => void;
  setHapticsEnabled: (enabled: boolean) => void;
  resetSessionOnly: () => void;
  resetAllDemoData: () => void;
  vouchWomanByEmail: (email: string) => Promise<{
    success: boolean;
    verified?: boolean;
    vouchCount?: number;
    message?: string;
    error?: string;
  }>;
  reportSafetyAbuse: (input: SafetyAbuseInput) => Promise<{
    success: boolean;
    revoked?: boolean;
    error?: string;
  }>;
  blockUser: (userId: string) => Promise<{ success: boolean; error?: string }>;
  removeMemberFromGroup: (
    groupId: string,
    memberId: string
  ) => Promise<{ success: boolean; error?: string }>;
  deleteMyAccount: () => Promise<{ success: boolean; error?: string }>;
}

const CampusStoreContext = createContext<CampusStoreContextType | null>(null);

export interface CampusStoreProviderProps {
  children: React.ReactNode;
  initialState?: PersistedCampusState;
}

export const CampusStoreProvider: React.FC<CampusStoreProviderProps> = ({
  children,
  initialState,
}) => {
  const [state, setState] = useState<PersistedCampusState>(() => {
    if (initialState) return initialState;
    return loadCampusState();
  });
  const [typingByChannel, setTypingByChannel] = useState<Record<string, string[]>>({});
  const [readByChannel, setReadByChannel] = useState<Record<string, Record<string, string>>>({});
  const stateRef = useRef(state);
  stateRef.current = state;

  const haptics = useHaptics();
  const tabIdRef = useRef(createMessageId());
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const timersRef = useRef<number[]>([]);

  const updateState = useCallback(
    (updater: (prev: PersistedCampusState) => PersistedCampusState) => {
      setState((prev) => {
        const next = updater(prev);
        saveCampusState(next);
        return next;
      });
    },
    []
  );

  const refreshFromBackend = useCallback(async (explicitUserId?: string) => {
    if (!isBackendActive() || IS_TEST_ENV) return;
    try {
      const uid = explicitUserId ?? stateRef.current.userSession?.userId;
      const snapshot = await fetchCampusSnapshot(uid);
      if (!snapshot) return;

      updateState((prev) => ({
        ...prev,
        posts: snapshot.posts.length > 0 ? snapshot.posts : prev.posts,
        edgeRatings:
          Object.keys(snapshot.edgeRatings).length > 0
            ? snapshot.edgeRatings
            : prev.edgeRatings,
        reports: snapshot.reports,
        // Em produção conectada ao Supabase autenticado, não injeta colegas fictícios
        companionMatches: uid ? snapshot.companionMatches : [],
        chatMessages: uid ? snapshot.chatMessages : {},
        blockedUserIds: snapshot.blockedUserIds,
      }));
    } catch {
      // Mantém último estado resiliente em offline temporário
    }
  }, [updateState]);

  const broadcastSync = useCallback(
    (
      message:
        | { type: 'chat-message'; companionId: string; chatMessage: ChatMessage }
        | { type: 'group-created'; group: CompanionMatch; initialMessages: ChatMessage[] }
        | { type: 'chat-reaction'; channelId: string; messageId: string; emoji: string; reactorId: string }
    ) => {
      try {
        syncChannelRef.current?.postMessage({ ...message, tabId: tabIdRef.current });
      } catch {
        // Channel may be closed in test teardown
      }
    },
    []
  );

  // Hidratação Supabase + Realtime multiusuário (ativo apenas fora de testes quando env configurada)
  useEffect(() => {
    if (initialState || IS_TEST_ENV || !isBackendActive()) return;

    let disposed = false;
    let unsubscribeRealtime: (() => void) | null = null;

    const initBackend = async () => {
      try {
        const authUser = await getCurrentSupabaseUser();
        if (disposed) return;

        const activeUserId = authUser?.id;
        if (activeUserId) {
          const [profile, remoteDeparture] = await Promise.all([
            fetchCurrentUserProfile(activeUserId),
            fetchScheduledDepartureRemote(activeUserId).catch(() => null),
          ]);
          if (!disposed && (profile || remoteDeparture)) {
            updateState((prev) => {
              let nextScheduledDeparture = prev.scheduledDeparture;
              if (remoteDeparture) {
                const parsedDeparture = ScheduledDepartureSchema.safeParse(remoteDeparture);
                if (parsedDeparture.success) {
                  const localMs = prev.scheduledDeparture?.updatedAt
                    ? Date.parse(prev.scheduledDeparture.updatedAt)
                    : 0;
                  const remoteMs = Date.parse(parsedDeparture.data.updatedAt);
                  const safeLocalMs = Number.isNaN(localMs) ? 0 : localMs;
                  const safeRemoteMs = Number.isNaN(remoteMs) ? 0 : remoteMs;
                  if (!prev.scheduledDeparture || safeRemoteMs > safeLocalMs) {
                    nextScheduledDeparture = parsedDeparture.data;
                  }
                }
              }
              return {
                ...prev,
                ...(profile
                  ? {
                      onboardingCompleted: true,
                      selectedBuildings: profile.selectedBuildings,
                      timeSlot: profile.timeSlot,
                      userSession: profile.session,
                    }
                  : {}),
                ...(nextScheduledDeparture ? { scheduledDeparture: nextScheduledDeparture } : {}),
              };
            });
          }
        }

        await refreshFromBackend(activeUserId);
        if (!disposed) {
          unsubscribeRealtime = subscribeCampusRealtime(() => {
            void refreshFromBackend(stateRef.current.userSession?.userId ?? activeUserId);
          });
        }
      } catch {
        // Mantém resiliência offline
      }
    };

    void initBackend();

    return () => {
      disposed = true;
      unsubscribeRealtime?.();
    };
  }, [initialState, refreshFromBackend, updateState]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === CAMPUS_STORAGE_KEY && event.newValue && !initialState) {
        setState(loadCampusState());
      }
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannelRef.current = channel;
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data || typeof data !== 'object' || data.tabId === tabIdRef.current) return;

        if (data.type === 'chat-message' && typeof data.companionId === 'string' && data.chatMessage) {
          const parsed = ChatMessageSchema.safeParse(data.chatMessage);
          if (!parsed.success) return;
          const incoming = data.chatMessage as ChatMessage;
          setState((prev) => {
            const existing = prev.chatMessages[data.companionId] || [];
            if (existing.some((m) => m.id === incoming.id)) return prev;
            const next = {
              ...prev,
              chatMessages: {
                ...prev.chatMessages,
                [data.companionId]: [...existing, incoming],
              },
            };
            if (!initialState) saveCampusState(next);
            return next;
          });
        } else if (data.type === 'group-created' && data.group) {
          const parsedGroup = CompanionMatchSchema.safeParse(data.group);
          if (!parsedGroup.success) return;
          const incomingGroup = parsedGroup.data;
          const initialMsgs = Array.isArray(data.initialMessages)
            ? (data.initialMessages as ChatMessage[])
            : [];
          setState((prev) => {
            if (prev.companionMatches.some((g) => g.id === incomingGroup.id)) return prev;
            const next = {
              ...prev,
              companionMatches: [incomingGroup, ...prev.companionMatches],
              chatMessages: {
                ...prev.chatMessages,
                [incomingGroup.id]: initialMsgs,
              },
            };
            if (!initialState) saveCampusState(next);
            return next;
          });
        } else if (
          data.type === 'chat-reaction' &&
          typeof data.channelId === 'string' &&
          typeof data.messageId === 'string' &&
          typeof data.emoji === 'string' &&
          typeof data.reactorId === 'string'
        ) {
          setState((prev) => {
            const list = prev.chatMessages[data.channelId];
            if (!list) return prev;
            const updated = list.map((msg) => {
              if (msg.id !== data.messageId) return msg;
              const currentReactions = msg.reactions ?? {};
              const users = currentReactions[data.emoji] ?? [];
              const nextUsers = users.includes(data.reactorId)
                ? users.filter((id) => id !== data.reactorId)
                : [...users, data.reactorId];
              const nextReactions = { ...currentReactions };
              if (nextUsers.length === 0) {
                delete nextReactions[data.emoji];
              } else {
                nextReactions[data.emoji] = nextUsers;
              }
              return { ...msg, reactions: nextReactions };
            });
            const next = {
              ...prev,
              chatMessages: {
                ...prev.chatMessages,
                [data.channelId]: updated,
              },
            };
            if (!initialState) saveCampusState(next);
            return next;
          });
        }
      };
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
      syncChannelRef.current = null;
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [initialState]);

  const completeOnboarding = useCallback(
    ({
      selectedBuildings,
      timeSlot,
      isNightMap,
      session,
    }: {
      selectedBuildings: string[];
      timeSlot: string;
      isNightMap: boolean;
      session: GovBrSession;
    }) => {
      const activeOriginId = selectedBuildings[0] || 'bu';
      const activeDestinationId =
        selectedBuildings[1] || (activeOriginId === 'ru' ? 'bu' : 'ru');

      updateState((prev) => ({
        ...prev,
        onboardingCompleted: true,
        selectedBuildings,
        timeSlot,
        isNightMap,
        userSession: session,
        activeOriginId,
        activeDestinationId,
      }));
      haptics.trigger('success');

      if (!IS_TEST_ENV && isBackendActive() && session.userId && session.ufscEmail) {
        void upsertUserProfile({
          userId: session.userId,
          name: session.name,
          ufscEmail: session.ufscEmail,
          affiliation: session.affiliation,
          selectedBuildings,
          timeSlot,
          lgpdTermsVersion: session.lgpdTermsVersion ?? '2026-11',
          lgpdAcceptedAt: session.lgpdAcceptedAt ?? new Date().toISOString(),
        })
          .then(({ womenSpaceStatus }) => {
            updateState((prev) =>
              prev.userSession
                ? {
                    ...prev,
                    userSession: { ...prev.userSession, womenSpaceStatus },
                  }
                : prev
            );
            return refreshFromBackend(session.userId);
          })
          .catch(() => {});
      }
    },
    [updateState, haptics, refreshFromBackend]
  );

  const updateLampPostStatus = useCallback(
    (
      postId: string,
      status: LampPostStatus,
      burnReasonOrOptions?: LampPost['burnReason'] | UpdateLampPostOptions
    ): UpdateLampPostResult | Promise<UpdateLampPostResult> => {
      const opts: UpdateLampPostOptions =
        typeof burnReasonOrOptions === 'string' || burnReasonOrOptions === undefined
          ? { burnReason: burnReasonOrOptions }
          : burnReasonOrOptions;

      // shortcut: em modo offline/local sem Supabase, aplica otimista sem RPC de quórum distribuído
      updateState((prev) => ({
        ...prev,
        posts: prev.posts.map((post) => {
          if (post.id !== postId) return post;
          const nextBurnReason =
            status === 'queimado' ? opts.burnReason ?? post.burnReason : undefined;
          return {
            ...post,
            status,
            burnReason: nextBurnReason,
            lastUpdated: new Date().toISOString(),
          };
        }),
      }));
      haptics.trigger('medium');

      if (!IS_TEST_ENV && isBackendActive() && stateRef.current.userSession?.userId) {
        return submitLampPostReportRemote({
          postId,
          status,
          burnReason: opts.burnReason,
          coords: opts.coords,
        })
          .then((remoteRes) => {
            if (remoteRes.appliedStatus !== status) {
              updateState((prev) => ({
                ...prev,
                posts: prev.posts.map((post) =>
                  post.id === postId
                    ? {
                        ...post,
                        status: remoteRes.appliedStatus,
                        burnReason:
                          remoteRes.appliedStatus === 'queimado' ? opts.burnReason : undefined,
                        lastUpdated: new Date().toISOString(),
                      }
                    : post
                ),
              }));
            }
            return {
              success: true,
              appliedStatus: remoteRes.appliedStatus,
              quorumPending: remoteRes.quorumPending,
              message: remoteRes.quorumPending
                ? 'Poste em verificação (oscilando) — aguardando 2º relato ou confirmação por GPS próximo.'
                : undefined,
            };
          })
          .catch((err) => {
            void refreshFromBackend();
            return {
              success: false,
              appliedStatus: status,
              error:
                err instanceof Error
                  ? err.message
                  : 'Não foi possível registrar atualização do poste.',
            };
          });
      }

      return { success: true, appliedStatus: status, quorumPending: false };
    },
    [updateState, haptics, refreshFromBackend]
  );

  const rateEdgeLighting = useCallback(
    (edgeId: string, rating: number): { success: boolean; error?: string } => {
      const validation = LightRatingSchema.safeParse({ edgeId, rating });
      if (!validation.success) {
        haptics.trigger('error');
        return {
          success: false,
          error: validation.error.errors[0]?.message ?? 'Avaliação inválida',
        };
      }

      updateState((prev) => {
        const current = prev.edgeRatings[edgeId];
        let updatedSummary: EdgeRatingSummary;
        if (!current || current.count === 0) {
          updatedSummary = {
            averageRating: rating,
            count: 1,
          };
        } else {
          const newCount = current.count + 1;
          const newAvg = Number(
            ((current.averageRating * current.count + rating) / newCount).toFixed(1)
          );
          updatedSummary = {
            averageRating: newAvg,
            count: newCount,
          };
        }

        return {
          ...prev,
          edgeRatings: {
            ...prev.edgeRatings,
            [edgeId]: updatedSummary,
          },
        };
      });

      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid) {
        void submitEdgeRatingRemote({ edgeId, userId: uid, rating }).catch(() => {});
      }

      haptics.trigger('selection');
      return { success: true };
    },
    [updateState, haptics]
  );

  const submitReport = useCallback(
    (input: {
      category: ReportCategory;
      location: string;
      description: string;
      isConfidential?: boolean;
      photoThumbnailUrl?: string;
    }): { success: boolean; error?: string; report?: IncidentReport } => {
      const validation = ReportSubmissionSchema.safeParse(input);
      if (!validation.success) {
        haptics.trigger('error');
        return {
          success: false,
          error: validation.error.errors[0]?.message ?? 'Dados de denúncia inválidos',
        };
      }

      const locationLower = validation.data.location.toLowerCase();
      const matchedNode = UFSC_LANDMARKS.find(
        (node) =>
          node.name.toLowerCase().includes(locationLower) ||
          locationLower.includes(node.shortName.toLowerCase()) ||
          node.id.toLowerCase() === locationLower
      );

      const newId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const newReport: IncidentReport = {
        id: newId,
        category: validation.data.category,
        locationName: validation.data.location,
        locationNodeId: matchedNode?.id,
        description: validation.data.description,
        isConfidential: validation.data.isConfidential ?? true,
        createdAt: new Date().toISOString(),
        status: 'pendente',
        photoThumbnailUrl: validation.data.photoThumbnailUrl,
      };

      updateState((prev) => ({
        ...prev,
        reports: [newReport, ...prev.reports],
      }));

      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid) {
        void (async () => {
          try {
            let photoStoragePath: string | undefined;
            let signedUrl: string | undefined;
            if (
              validation.data.photoThumbnailUrl &&
              validation.data.photoThumbnailUrl.startsWith('data:image/')
            ) {
              const blob = dataUrlToBlob(validation.data.photoThumbnailUrl);
              const uploaded = await uploadReportEvidenceRemote(uid, blob);
              photoStoragePath = uploaded.storagePath;
              signedUrl = uploaded.signedUrl;
            }
            const created = await createIncidentReportRemote({
              userId: uid,
              category: newReport.category,
              locationName: newReport.locationName,
              locationNodeId: newReport.locationNodeId,
              description: newReport.description,
              isConfidential: newReport.isConfidential,
              photoStoragePath,
            });
            updateState((prev) => ({
              ...prev,
              reports: prev.reports.map((rep) =>
                rep.id === newId
                  ? {
                      ...rep,
                      id: created.id,
                      ...(photoStoragePath ? { photoStoragePath } : {}),
                      ...(signedUrl ? { photoThumbnailUrl: signedUrl } : {}),
                    }
                  : rep
              ),
            }));
          } catch {
            // Rollback fica a cargo do próximo refresh caso rate limit ou RLS rejeite
            void refreshFromBackend(uid);
          }
        })();
      }

      haptics.trigger('success');
      return { success: true, report: newReport };
    },
    [updateState, haptics, refreshFromBackend]
  );

  const toggleJoinCompanion = useCallback(
    (companionId: string): { success: boolean; error?: string } => {
      const target = stateRef.current.companionMatches.find((c) => c.id === companionId);
      if (!target) {
        haptics.trigger('error');
        return { success: false, error: 'Grupo ou colega não encontrado.' };
      }

      if (target.womenOnly && !canUseWomenOnlyGroups(stateRef.current.userSession)) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Acesso restrito a contas verificadas no Espaço Feminino.',
        };
      }

      const blockedSet = new Set(stateRef.current.blockedUserIds ?? []);
      if (blockedSet.has(target.creatorId ?? target.id)) {
        haptics.trigger('error');
        return { success: false, error: 'Não é possível ingressar neste grupo.' };
      }

      const occupiedSeats = target.isGroup
        ? (target.members?.length ?? 0) + (target.isUserJoined ? 1 : 0)
        : target.isUserJoined
          ? 2
          : 1;

      if (
        !target.isUserJoined &&
        typeof target.maxSeats === 'number' &&
        occupiedSeats >= target.maxSeats
      ) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Este grupo já atingiu o limite de vagas.',
        };
      }

      const willJoin = !target.isUserJoined;
      updateState((prev) => ({
        ...prev,
        companionMatches: prev.companionMatches.map((comp) =>
          comp.id === companionId ? { ...comp, isUserJoined: willJoin } : comp
        ),
      }));
      haptics.trigger('selection');

      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid && target.isGroup) {
        const remoteCall = willJoin
          ? joinWalkingGroupRemote(companionId)
          : leaveWalkingGroupRemote(companionId);
        void remoteCall.catch(() => {
          void refreshFromBackend(uid);
        });
      }

      return { success: true };
    },
    [updateState, haptics, refreshFromBackend]
  );

  const createWalkingGroup = useCallback(
    (
      input: CreateWalkingGroupInput
    ): { success: boolean; error?: string; group?: CompanionMatch } => {
      const validation = WalkingGroupCreationSchema.safeParse(input);
      if (!validation.success) {
        haptics.trigger('error');
        return {
          success: false,
          error: validation.error.errors[0]?.message ?? 'Dados do grupo inválidos',
        };
      }

      const {
        title,
        originId,
        destinationId,
        departureTime,
        memberIds,
        meetingPoint,
        womenOnly,
        maxSeats,
      } = validation.data;

      if (womenOnly && !canUseWomenOnlyGroups(stateRef.current.userSession)) {
        haptics.trigger('error');
        return {
          success: false,
          error:
            'A criação de grupos exclusivos para mulheres é restrita a contas femininas verificadas pelo e-mail @ufsc.br.',
        };
      }

      const originLabel = LANDMARK_LABEL_BY_ID.get(originId) ?? originId.toUpperCase();
      const destLabel = LANDMARK_LABEL_BY_ID.get(destinationId) ?? destinationId.toUpperCase();
      const routeLabel = `${originLabel} → ${destLabel}`;

      const rawPeers = stateRef.current.companionMatches.filter((c) => !c.isGroup);
      const eligiblePool = womenOnly ? rawPeers.filter(isMemberEligibleForWomenOnly) : rawPeers;
      const selectedPeers = eligiblePool.filter((c) => memberIds.includes(c.id));
      const fallbackPeer = eligiblePool[0];
      const finalPeers = selectedPeers.length > 0 ? selectedPeers : fallbackPeer ? [fallbackPeer] : [];

      if (womenOnly && finalPeers.length === 0 && !isBackendActive()) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Nenhuma colega elegível encontrada para o grupo feminino.',
        };
      }

      const members: GroupMember[] = finalPeers.map((peer, index) => ({
        id: peer.id,
        name: peer.name,
        initials: peer.initials,
        mascotVariant: pickTrioVariant(index),
      }));

      const currentUserId = stateRef.current.userSession?.userId;
      const groupId = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const inviteToken = `inv-${Math.random().toString(36).slice(2, 10)}`;
      const currentUserName = stateRef.current.userSession?.name ?? 'Você';
      const cleanedMeetingPoint = meetingPoint?.trim() || undefined;
      const newGroup: CompanionMatch = {
        id: groupId,
        name: members.map((m) => m.name.split(' ')[0]).join(', ') || currentUserName,
        initials: title.slice(0, 2).toUpperCase(),
        ufscAffiliation: `${members.length + 1} colegas • ${routeLabel}`,
        isGovBrVerified: true,
        originId,
        destinationId,
        departureTime,
        currentStatus: 'aguardando',
        isUserJoined: true,
        isGroup: true,
        groupTitle: title,
        members,
        creatorId: currentUserId ?? 'user-current',
        inviteToken,
        ...(cleanedMeetingPoint ? { meetingPoint: cleanedMeetingPoint } : {}),
        ...(womenOnly ? { womenOnly: true } : {}),
        ...(maxSeats ? { maxSeats } : {}),
      };

      const welcomeText = `${currentUserName} criou o grupo "${title}" (${routeLabel} • saída ${departureTime}).`;
      const welcomeResponder = members[0];
      const welcomeMessages: ChatMessage[] = [
        {
          id: createMessageId(),
          senderId: 'system',
          senderName: 'Grupo criado',
          text: welcomeText,
          timestamp: new Date().toISOString(),
          isSystem: true,
        },
        ...(welcomeResponder && !isBackendActive() && IS_DEMO_ALLOWED
          ? [
              {
                id: createMessageId(),
                senderId: welcomeResponder.id,
                senderName: welcomeResponder.name,
                text: `Oi pessoal! Confirmado para ${departureTime} no trajeto ${routeLabel}.`,
                timestamp: new Date().toISOString(),
              },
            ]
          : []),
      ];

      updateState((prev) => ({
        ...prev,
        companionMatches: [newGroup, ...prev.companionMatches],
        chatMessages: {
          ...prev.chatMessages,
          [groupId]: welcomeMessages,
        },
      }));

      broadcastSync({
        type: 'group-created',
        group: newGroup,
        initialMessages: welcomeMessages,
      });

      if (!IS_TEST_ENV && isBackendActive() && currentUserId) {
        void createWalkingGroupRemote({
          creatorId: currentUserId,
          creatorName: currentUserName,
          title,
          originId,
          destinationId,
          departureTime,
          meetingPoint: cleanedMeetingPoint,
          womenOnly,
          maxSeats,
          welcomeText,
        })
          .then(({ id: remoteGroupId, inviteToken: remoteInvite }) => {
            updateState((prev) => {
              const existingMsgs = prev.chatMessages[groupId] ?? welcomeMessages;
              const nextChatMessages = { ...prev.chatMessages };
              delete nextChatMessages[groupId];
              nextChatMessages[remoteGroupId] = existingMsgs;
              return {
                ...prev,
                companionMatches: prev.companionMatches.map((g) =>
                  g.id === groupId
                    ? { ...g, id: remoteGroupId, inviteToken: remoteInvite }
                    : g
                ),
                chatMessages: nextChatMessages,
              };
            });
          })
          .catch(() => {
            void refreshFromBackend(currentUserId);
          });
      }

      haptics.trigger('success');
      return { success: true, group: newGroup };
    },
    [updateState, broadcastSync, haptics, refreshFromBackend]
  );

  const sendChatMessage = useCallback(
    (companionId: string, text: string): { success: boolean; error?: string } => {
      const channelEntity = stateRef.current.companionMatches.find((c) => c.id === companionId);

      if (channelEntity?.womenOnly && !canUseWomenOnlyGroups(stateRef.current.userSession)) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Mensagens neste grupo são exclusivas para contas femininas verificadas.',
        };
      }

      if (channelEntity?.isGroup && !channelEntity.isUserJoined) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Entre no grupo antes de enviar mensagens.',
        };
      }

      const senderId =
        stateRef.current.userSession?.userId ??
        (stateRef.current.userSession ? 'user-current' : 'demo-user');
      const senderName = stateRef.current.userSession?.name ?? 'Você';

      const validation = ChatMessageSchema.safeParse({
        senderId,
        senderName,
        text,
      });

      if (!validation.success) {
        haptics.trigger('error');
        return {
          success: false,
          error: validation.error.errors[0]?.message ?? 'Mensagem inválida',
        };
      }

      const newMsg: ChatMessage = {
        id: createMessageId(),
        senderId,
        senderName,
        text: validation.data.text,
        timestamp: new Date().toISOString(),
      };

      updateState((prev) => ({
        ...prev,
        chatMessages: {
          ...prev.chatMessages,
          [companionId]: [...(prev.chatMessages[companionId] || []), newMsg],
        },
      }));

      broadcastSync({
        type: 'chat-message',
        companionId,
        chatMessage: newMsg,
      });

      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid) {
        void sendGroupMessageRemote({
          groupId: companionId,
          senderId: uid,
          senderName,
          text: validation.data.text,
        }).catch(() => {});
      }

      // Simulação de resposta automática APENAS em testes ou sem backend (nunca em PROD real)
      if ((IS_TEST_ENV || !isBackendActive()) && IS_DEMO_ALLOWED && channelEntity) {
        const pool =
          channelEntity.members && channelEntity.members.length > 0
            ? channelEntity.members.map((m) => ({ id: m.id, name: m.name }))
            : [{ id: channelEntity.id, name: channelEntity.name }];
        const existingCount = (stateRef.current.chatMessages[companionId] || []).length;
        const responder = pool[existingCount % pool.length] ?? pool[0];

        if (responder) {
          setTypingByChannel((prev) => ({
            ...prev,
            [companionId]: [responder.id],
          }));

          const channelRouteLabel = `${LANDMARK_LABEL_BY_ID.get(channelEntity.originId) ?? channelEntity.originId.toUpperCase()} → ${LANDMARK_LABEL_BY_ID.get(channelEntity.destinationId) ?? channelEntity.destinationId.toUpperCase()}`;

          const timerId = window.setTimeout(() => {
            const replyMsg: ChatMessage = {
              id: createMessageId(),
              senderId: responder.id,
              senderName: responder.name,
              text: buildContextualReply(
                validation.data.text,
                responder.name,
                channelRouteLabel
              ),
              timestamp: new Date().toISOString(),
            };

            updateState((prev) => ({
              ...prev,
              chatMessages: {
                ...prev.chatMessages,
                [companionId]: [...(prev.chatMessages[companionId] || []), replyMsg],
              },
            }));

            setTypingByChannel((prev) => ({
              ...prev,
              [companionId]: [],
            }));

            setReadByChannel((prev) => ({
              ...prev,
              [companionId]: {
                ...(prev[companionId] || {}),
                [responder.id]: newMsg.id,
              },
            }));

            broadcastSync({
              type: 'chat-message',
              companionId,
              chatMessage: replyMsg,
            });
          }, 550);

          timersRef.current.push(timerId);
        }
      }

      haptics.trigger('light');
      return { success: true };
    },
    [updateState, broadcastSync, haptics]
  );

  const reactToChatMessage = useCallback(
    (channelId: string, messageId: string, emoji: string) => {
      const reactorId =
        stateRef.current.userSession?.userId ??
        (stateRef.current.userSession ? 'user-current' : 'demo-user');
      updateState((prev) => {
        const list = prev.chatMessages[channelId];
        if (!list) return prev;
        const updated = list.map((msg) => {
          if (msg.id !== messageId) return msg;
          const currentReactions = msg.reactions ?? {};
          const users = currentReactions[emoji] ?? [];
          const nextUsers = users.includes(reactorId)
            ? users.filter((id) => id !== reactorId)
            : [...users, reactorId];
          const nextReactions = { ...currentReactions };
          if (nextUsers.length === 0) {
            delete nextReactions[emoji];
          } else {
            nextReactions[emoji] = nextUsers;
          }
          return { ...msg, reactions: nextReactions };
        });
        return {
          ...prev,
          chatMessages: {
            ...prev.chatMessages,
            [channelId]: updated,
          },
        };
      });
      broadcastSync({
        type: 'chat-reaction',
        channelId,
        messageId,
        emoji,
        reactorId,
      });

      if (!IS_TEST_ENV && isBackendActive() && stateRef.current.userSession?.userId) {
        void toggleMessageReactionRemote(messageId, emoji).catch(() => {});
      }

      haptics.trigger('selection');
    },
    [updateState, broadcastSync, haptics]
  );

  const sendArrivalCheckIn = useCallback(
    (channelId: string): { success: boolean; error?: string } => {
      const channelEntity = stateRef.current.companionMatches.find((c) => c.id === channelId);

      if (channelEntity?.womenOnly && !canUseWomenOnlyGroups(stateRef.current.userSession)) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Check-in restrito a contas verificadas no Espaço Feminino.',
        };
      }

      if (channelEntity?.isGroup && !channelEntity.isUserJoined) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Entre no grupo antes de enviar check-in de chegada.',
        };
      }

      const senderName = stateRef.current.userSession?.name ?? 'Você';
      const checkInText = `${senderName}: Cheguei bem ao destino pelo trajeto iluminado ✓`;
      const uid = stateRef.current.userSession?.userId;
      const checkInMsg: ChatMessage = {
        id: createMessageId(),
        senderId: uid ?? 'system',
        senderName,
        text: checkInText,
        timestamp: new Date().toISOString(),
        isSystem: true,
      };

      updateState((prev) => ({
        ...prev,
        chatMessages: {
          ...prev.chatMessages,
          [channelId]: [...(prev.chatMessages[channelId] || []), checkInMsg],
        },
      }));

      broadcastSync({
        type: 'chat-message',
        companionId: channelId,
        chatMessage: checkInMsg,
      });

      if (!IS_TEST_ENV && isBackendActive() && uid) {
        void sendGroupMessageRemote({
          groupId: channelId,
          senderId: uid,
          senderName,
          text: checkInText,
          isSystem: true,
        }).catch(() => {});
      }

      haptics.trigger('success');
      return { success: true };
    },
    [updateState, broadcastSync, haptics]
  );

  const vouchWomanByEmail = useCallback(
    async (
      rawEmail: string
    ): Promise<{
      success: boolean;
      verified?: boolean;
      vouchCount?: number;
      message?: string;
      error?: string;
    }> => {
      if (!canUseWomenOnlyGroups(stateRef.current.userSession)) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Apenas contas já verificadas no Espaço Feminino podem confirmar colegas.',
        };
      }

      const parsed = UfscEmailSchema.safeParse(rawEmail);
      if (!parsed.success) {
        haptics.trigger('error');
        return {
          success: false,
          error: parsed.error.errors[0]?.message ?? 'Informe um e-mail @ufsc.br válido.',
        };
      }

      const targetEmail = parsed.data;
      const selfEmail = stateRef.current.userSession?.ufscEmail?.trim().toLowerCase();
      if (selfEmail && targetEmail === selfEmail) {
        haptics.trigger('error');
        return { success: false, error: 'Você não pode confirmar o próprio e-mail.' };
      }

      if ((stateRef.current.vouchedEmails ?? []).includes(targetEmail)) {
        return {
          success: false,
          error: 'Você já registrou confirmação para este e-mail.',
        };
      }

      if (!IS_TEST_ENV && isBackendActive()) {
        try {
          const remote = await vouchWomanAccountRemote(targetEmail);
          updateState((prev) => ({
            ...prev,
            vouchedEmails: [...(prev.vouchedEmails ?? []), targetEmail],
          }));
          haptics.trigger('success');
          return {
            success: true,
            verified: remote.verified,
            vouchCount: remote.vouchCount,
            message: remote.verified
              ? `Acesso de ${targetEmail} desbloqueado no Espaço Feminino!`
              : `Confirmação registrada (${remote.vouchCount}/2) para ${targetEmail}.`,
          };
        } catch (err) {
          haptics.trigger('error');
          return {
            success: false,
            error:
              err instanceof Error
                ? err.message
                : 'Não foi possível confirmar a colega no servidor.',
          };
        }
      }

      updateState((prev) => ({
        ...prev,
        vouchedEmails: [...(prev.vouchedEmails ?? []), targetEmail],
      }));
      haptics.trigger('success');
      return {
        success: true,
        verified: false,
        vouchCount: 1,
        message: `Confirmação local registrada (1/2) para ${targetEmail}.`,
      };
    },
    [updateState, haptics]
  );

  const reportSafetyAbuse = useCallback(
    async (
      input: SafetyAbuseInput
    ): Promise<{ success: boolean; revoked?: boolean; error?: string }> => {
      if (input.details && (!isSafeText(input.details) || input.details.length > 500)) {
        haptics.trigger('error');
        return { success: false, error: 'Detalhes contêm caracteres inválidos ou excedem o limite.' };
      }

      if (!IS_TEST_ENV && isBackendActive() && stateRef.current.userSession?.userId) {
        try {
          const res = await reportSafetyAbuseRemote(input);
          if (input.targetReportId) {
            updateState((prev) => ({
              ...prev,
              reports: prev.reports.map((rep) =>
                rep.id === input.targetReportId
                  ? { ...rep, reportedAbuseCount: (rep.reportedAbuseCount ?? 0) + 1 }
                  : rep
              ),
            }));
          }
          haptics.trigger('success');
          return { success: true, revoked: res.revoked };
        } catch (err) {
          haptics.trigger('error');
          return {
            success: false,
            error:
              err instanceof Error ? err.message : 'Não foi possível registrar a denúncia de segurança.',
          };
        }
      }

      if (input.targetReportId) {
        updateState((prev) => ({
          ...prev,
          reports: prev.reports.map((rep) =>
            rep.id === input.targetReportId
              ? { ...rep, reportedAbuseCount: (rep.reportedAbuseCount ?? 0) + 1 }
              : rep
          ),
        }));
      }
      haptics.trigger('success');
      return { success: true, revoked: false };
    },
    [updateState, haptics]
  );

  const blockUser = useCallback(
    async (targetUserId: string): Promise<{ success: boolean; error?: string }> => {
      if (!targetUserId || targetUserId === stateRef.current.userSession?.userId) {
        return { success: false, error: 'Participante inválido para bloqueio.' };
      }

      updateState((prev) => {
        const nextBlocked = Array.from(new Set([...(prev.blockedUserIds ?? []), targetUserId]));
        return {
          ...prev,
          blockedUserIds: nextBlocked,
          companionMatches: prev.companionMatches.filter(
            (comp) => comp.creatorId !== targetUserId && comp.id !== targetUserId
          ),
        };
      });
      haptics.trigger('warning');

      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid) {
        try {
          await blockUserRemote(uid, targetUserId);
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : 'Não foi possível sincronizar o bloqueio.',
          };
        }
      }

      return { success: true };
    },
    [updateState, haptics]
  );

  const removeMemberFromGroup = useCallback(
    async (
      groupId: string,
      memberId: string
    ): Promise<{ success: boolean; error?: string }> => {
      const targetGroup = stateRef.current.companionMatches.find((g) => g.id === groupId);
      if (!targetGroup || !targetGroup.isGroup) {
        return { success: false, error: 'Grupo não encontrado.' };
      }

      const currentUid = stateRef.current.userSession?.userId ?? 'user-current';
      if (targetGroup.creatorId && targetGroup.creatorId !== currentUid) {
        haptics.trigger('error');
        return {
          success: false,
          error: 'Apenas quem criou o grupo pode remover participantes.',
        };
      }

      const removedMember = targetGroup.members?.find((m) => m.id === memberId);

      updateState((prev) => {
        const noticeMsg: ChatMessage = {
          id: createMessageId(),
          senderId: 'system',
          senderName: 'Moderação do grupo',
          text: `${removedMember?.name ?? 'Participante'} foi removido do grupo.`,
          timestamp: new Date().toISOString(),
          isSystem: true,
        };
        return {
          ...prev,
          companionMatches: prev.companionMatches.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  members: (g.members ?? []).filter((m) => m.id !== memberId),
                }
              : g
          ),
          chatMessages: {
            ...prev.chatMessages,
            [groupId]: [...(prev.chatMessages[groupId] ?? []), noticeMsg],
          },
        };
      });
      haptics.trigger('warning');

      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid) {
        try {
          await removeGroupMemberRemote(groupId, memberId);
        } catch (err) {
          void refreshFromBackend(uid);
          return {
            success: false,
            error: err instanceof Error ? err.message : 'Falha ao remover participante.',
          };
        }
      }

      return { success: true };
    },
    [updateState, haptics, refreshFromBackend]
  );

  const setRouteEndpoints = useCallback(
    (originId: string, destinationId: string) => {
      updateState((prev) => ({
        ...prev,
        activeOriginId: originId,
        activeDestinationId: destinationId,
      }));
      haptics.trigger('selection');
    },
    [updateState, haptics]
  );

  const swapEndpoints = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      activeOriginId: prev.activeDestinationId,
      activeDestinationId: prev.activeOriginId,
    }));
    haptics.trigger('selection');
  }, [updateState, haptics]);

  const setRouteMode = useCallback(
    (mode: RouteMode) => {
      updateState((prev) => ({
        ...prev,
        routeMode: mode,
      }));
      haptics.trigger('selection');
    },
    [updateState, haptics]
  );

  const toggleNightMap = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      isNightMap: !prev.isNightMap,
    }));
    haptics.trigger('light');
  }, [updateState, haptics]);

  const toggleDarkMode = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      darkMode: !(prev.darkMode ?? false),
    }));
    haptics.trigger('light');
  }, [updateState, haptics]);

  const setHapticsEnabled = useCallback(
    (enabled: boolean) => {
      haptics.setEnabled(enabled);
      updateState((prev) => ({
        ...prev,
        hapticsEnabled: enabled,
      }));
    },
    [haptics, updateState]
  );

  const resetSessionOnly = useCallback(() => {
    if (!IS_TEST_ENV && isBackendActive()) {
      void signOutUfscAuth().catch(() => {});
    }
    updateState((prev) => ({
      ...prev,
      onboardingCompleted: false,
      userSession: null,
    }));
    haptics.trigger('warning');
  }, [updateState, haptics]);

  const resetAllDemoData = useCallback(() => {
    const seed = getSeedCampusState();
    updateState(() => seed);
    haptics.trigger('warning');
  }, [updateState, haptics]);

  const deleteMyAccount = useCallback(async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    if (!IS_TEST_ENV && isBackendActive()) {
      try {
        await deleteAccountRemote();
        await signOutUfscAuth().catch(() => {});
      } catch (err) {
        haptics.trigger('error');
        return {
          success: false,
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível excluir seus dados do servidor agora.',
        };
      }
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(CAMPUS_STORAGE_KEY);
        window.localStorage.removeItem(PUSH_OPTIN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage removal errors in restricted webviews
    }

    const cleanSeed = getSeedCampusState();
    setState({
      ...cleanSeed,
      onboardingCompleted: false,
      userSession: null,
      blockedUserIds: [],
      vouchedEmails: [],
    });
    haptics.trigger('warning');
    return { success: true };
  }, [haptics]);

  const scheduleDeparture = useCallback(
    (time: string): { success: boolean; error?: string } => {
      const updatedAt = new Date().toISOString();
      const validation = ScheduledDepartureSchema.safeParse({ time, updatedAt });
      if (!validation.success) {
        haptics.trigger('error');
        return {
          success: false,
          error: validation.error.errors[0]?.message ?? 'Horário inválido',
        };
      }
      updateState((prev) => ({
        ...prev,
        scheduledDeparture: validation.data,
      }));
      const uid = stateRef.current.userSession?.userId;
      if (!IS_TEST_ENV && isBackendActive() && uid) {
        void upsertScheduledDepartureRemote(
          uid,
          validation.data.time,
          validation.data.updatedAt
        ).catch(() => {});
      }
      haptics.trigger('success');
      return { success: true };
    },
    [updateState, haptics]
  );

  const brightestRoute = useMemo(() => {
    return findRoute(
      state.activeOriginId,
      state.activeDestinationId,
      'brightest',
      state.posts,
      state.edgeRatings,
      state.reports
    );
  }, [
    state.activeOriginId,
    state.activeDestinationId,
    state.posts,
    state.edgeRatings,
    state.reports,
  ]);

  const fastestRoute = useMemo(() => {
    return findRoute(
      state.activeOriginId,
      state.activeDestinationId,
      'fastest',
      state.posts,
      state.edgeRatings,
      state.reports
    );
  }, [
    state.activeOriginId,
    state.activeDestinationId,
    state.posts,
    state.edgeRatings,
    state.reports,
  ]);

  const activeRoute = state.routeMode === 'brightest' ? brightestRoute : fastestRoute;

  const contextValue: CampusStoreContextType = {
    version: state.version,
    onboardingCompleted: state.onboardingCompleted,
    selectedBuildings: state.selectedBuildings,
    timeSlot: state.timeSlot,
    isNightMap: state.isNightMap,
    darkMode: state.darkMode ?? false,
    hapticsEnabled: state.hapticsEnabled,
    userSession: state.userSession,
    posts: state.posts,
    edgeRatings: state.edgeRatings,
    reports: state.reports,
    companionMatches: state.companionMatches,
    chatMessages: state.chatMessages,
    typingByChannel,
    readByChannel,
    activeOriginId: state.activeOriginId,
    activeDestinationId: state.activeDestinationId,
    routeMode: state.routeMode,
    scheduledDeparture: state.scheduledDeparture,
    blockedUserIds: state.blockedUserIds ?? [],
    vouchedEmails: state.vouchedEmails ?? [],

    brightestRoute,
    fastestRoute,
    activeRoute,

    completeOnboarding,
    updateLampPostStatus,
    rateEdgeLighting,
    submitReport,
    toggleJoinCompanion,
    createWalkingGroup,
    sendChatMessage,
    reactToChatMessage,
    sendArrivalCheckIn,
    setRouteEndpoints,
    swapEndpoints,
    setRouteMode,
    scheduleDeparture,
    toggleNightMap,
    toggleDarkMode,
    setHapticsEnabled,
    resetSessionOnly,
    resetAllDemoData,
    vouchWomanByEmail,
    reportSafetyAbuse,
    blockUser,
    removeMemberFromGroup,
    deleteMyAccount,
  };

  return React.createElement(
    CampusStoreContext.Provider,
    { value: contextValue },
    children
  );
};

export function useCampusStore(): CampusStoreContextType {
  const context = useContext(CampusStoreContext);
  if (!context) {
    throw new Error('useCampusStore must be used within a CampusStoreProvider');
  }
  return context;
}
