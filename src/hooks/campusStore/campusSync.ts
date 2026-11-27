import { UFSC_LANDMARKS } from '../../data/ufscTrindade';
import { pickTrioVariant } from '../../components/mascot/TrioMascotBadge';
import { isMemberEligibleForWomenOnly } from '../../security/genderGuard';
import {
  ChatMessageSchema,
  CompanionMatchSchema,
  ScheduledDepartureSchema,
} from '../../security/schemas';
import type { CampusRemoteSnapshot } from '../../services/campusBackend';
import type {
  CampusNode,
  ChatMessage,
  CompanionMatch,
  EdgeRatingSummary,
  GovBrSession,
  GroupMember,
  IncidentReport,
  LampPost,
  LampPostStatus,
  PersistedCampusState,
} from '../../types/campus';

export const SYNC_CHANNEL_NAME = 'rua-escura-campus-sync';

export const LANDMARK_LABEL_BY_ID = new Map(
  UFSC_LANDMARKS.map((landmark) => [landmark.id, landmark.shortName])
);

export type CampusSyncMessage =
  | { type: 'chat-message'; companionId: string; chatMessage: ChatMessage }
  | { type: 'group-created'; group: CompanionMatch; initialMessages: ChatMessage[] }
  | {
      type: 'chat-reaction';
      channelId: string;
      messageId: string;
      emoji: string;
      reactorId: string;
    };

export type CampusSyncPayload = CampusSyncMessage & {
  tabId: string;
};

/** Generates a unique identifier for chat messages and tab sessions. */
export function createMessageId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Generates a unique identifier for optimistic incident reports. */
export function createReportId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Formats an origin → destination route label using UFSC landmark short names. */
export function formatRouteLabel(originId: string, destinationId: string): string {
  const originLabel = LANDMARK_LABEL_BY_ID.get(originId) ?? originId.toUpperCase();
  const destLabel = LANDMARK_LABEL_BY_ID.get(destinationId) ?? destinationId.toUpperCase();
  return `${originLabel} → ${destLabel}`;
}

/** Builds a comma-separated display name from group members' first names. */
export function buildPeerDisplayName(
  members: ReadonlyArray<Pick<GroupMember, 'name'>>,
  fallbackName = 'Você'
): string {
  const firstNames = members
    .map((member) => member.name.trim().split(' ')[0])
    .filter(Boolean);
  return firstNames.length > 0 ? firstNames.join(', ') : fallbackName;
}

/** Generates a contextual demo reply from a companion for offline/test chat simulation. */
export function buildContextualReply(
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

/** Selects the next simulated responder for a chat channel in offline/demo mode. */
export function pickSimulatedResponder(
  channelEntity: CompanionMatch,
  existingMessageCount: number
): { id: string; name: string } | null {
  const pool =
    channelEntity.members && channelEntity.members.length > 0
      ? channelEntity.members.map((member) => ({ id: member.id, name: member.name }))
      : [{ id: channelEntity.id, name: channelEntity.name }];
  return pool[existingMessageCount % pool.length] ?? pool[0] ?? null;
}

/** Resolves eligible walking group members from individual campus peers. */
export function buildGroupMembers(
  companionMatches: CompanionMatch[],
  memberIds: string[],
  womenOnly?: boolean
): GroupMember[] {
  const rawPeers = companionMatches.filter((comp) => !comp.isGroup);
  const eligiblePool = womenOnly ? rawPeers.filter(isMemberEligibleForWomenOnly) : rawPeers;
  const selectedPeers = eligiblePool.filter((comp) => memberIds.includes(comp.id));
  const fallbackPeer = eligiblePool[0];
  const finalPeers = selectedPeers.length > 0 ? selectedPeers : fallbackPeer ? [fallbackPeer] : [];

  return finalPeers.map((peer, index) => ({
    id: peer.id,
    name: peer.name,
    initials: peer.initials,
    mascotVariant: pickTrioVariant(index),
  }));
}

/** Builds the initial system welcome message and optional simulated greeting for a new group. */
export function buildGroupWelcomeMessages(params: {
  creatorName: string;
  title: string;
  routeLabel: string;
  departureTime: string;
  welcomeResponder?: GroupMember;
  includeSimulatedReply: boolean;
}): { welcomeText: string; messages: ChatMessage[] } {
  const {
    creatorName,
    title,
    routeLabel,
    departureTime,
    welcomeResponder,
    includeSimulatedReply,
  } = params;
  const welcomeText = `${creatorName} criou o grupo "${title}" (${routeLabel} • saída ${departureTime}).`;
  const messages: ChatMessage[] = [
    {
      id: createMessageId(),
      senderId: 'system',
      senderName: 'Grupo criado',
      text: welcomeText,
      timestamp: new Date().toISOString(),
      isSystem: true,
    },
    ...(welcomeResponder && includeSimulatedReply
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

  return { welcomeText, messages };
}

/** Computes currently occupied seats for a group or 1:1 companion match. */
export function getCompanionOccupiedSeats(companion: CompanionMatch): number {
  return companion.isGroup
    ? (companion.members?.length ?? 0) + (companion.isUserJoined ? 1 : 0)
    : companion.isUserJoined
      ? 2
      : 1;
}

/** Appends a chat message to a channel, optionally skipping duplicates by message id. */
export function appendChatMessage(
  prev: PersistedCampusState,
  channelId: string,
  message: ChatMessage,
  deduplicate = false
): PersistedCampusState {
  const existing = prev.chatMessages[channelId] || [];
  if (deduplicate && existing.some((existingMsg) => existingMsg.id === message.id)) {
    return prev;
  }
  return {
    ...prev,
    chatMessages: {
      ...prev.chatMessages,
      [channelId]: [...existing, message],
    },
  };
}

/** Toggles an emoji reaction by a user on a single chat message within state. */
export function toggleChatMessageReaction(
  prev: PersistedCampusState,
  channelId: string,
  messageId: string,
  emoji: string,
  reactorId: string
): PersistedCampusState {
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
}

/** Validates and applies an incoming BroadcastChannel payload to the campus store state. */
export function applyCampusSyncPayload(
  prev: PersistedCampusState,
  rawData: unknown,
  currentTabId: string
): PersistedCampusState {
  if (!rawData || typeof rawData !== 'object') return prev;
  const data = rawData as Partial<CampusSyncPayload> & Record<string, unknown>;
  if (data.tabId === currentTabId) return prev;

  if (data.type === 'chat-message' && typeof data.companionId === 'string' && data.chatMessage) {
    const parsed = ChatMessageSchema.safeParse(data.chatMessage);
    if (!parsed.success) return prev;
    return appendChatMessage(prev, data.companionId, data.chatMessage as ChatMessage, true);
  }

  if (data.type === 'group-created' && data.group) {
    const parsedGroup = CompanionMatchSchema.safeParse(data.group);
    if (!parsedGroup.success) return prev;
    const incomingGroup = parsedGroup.data;
    if (prev.companionMatches.some((existingGroup) => existingGroup.id === incomingGroup.id)) {
      return prev;
    }
    const initialMsgs = Array.isArray(data.initialMessages)
      ? (data.initialMessages as ChatMessage[])
      : [];
    return {
      ...prev,
      companionMatches: [incomingGroup, ...prev.companionMatches],
      chatMessages: {
        ...prev.chatMessages,
        [incomingGroup.id]: initialMsgs,
      },
    };
  }

  if (
    data.type === 'chat-reaction' &&
    typeof data.channelId === 'string' &&
    typeof data.messageId === 'string' &&
    typeof data.emoji === 'string' &&
    typeof data.reactorId === 'string'
  ) {
    return toggleChatMessageReaction(
      prev,
      data.channelId,
      data.messageId,
      data.emoji,
      data.reactorId
    );
  }

  return prev;
}

/** Updates a single lamp post's status and burn reason inside a post array. */
export function updateLampPostStatusInList(
  posts: LampPost[],
  postId: string,
  status: LampPostStatus,
  burnReason: LampPost['burnReason'],
  preserveExistingBurnReason: boolean
): LampPost[] {
  return posts.map((post) => {
    if (post.id !== postId) return post;
    const nextBurnReason =
      status === 'queimado'
        ? preserveExistingBurnReason
          ? burnReason ?? post.burnReason
          : burnReason
        : undefined;
    return {
      ...post,
      status,
      burnReason: nextBurnReason,
      lastUpdated: new Date().toISOString(),
    };
  });
}

/** Computes the next aggregate rating summary for an edge after a new user rating. */
export function computeNextEdgeRating(
  current: EdgeRatingSummary | undefined,
  rating: number
): EdgeRatingSummary {
  if (!current || current.count === 0) {
    return {
      averageRating: rating,
      count: 1,
    };
  }
  const newCount = current.count + 1;
  const newAvg = Number(
    ((current.averageRating * current.count + rating) / newCount).toFixed(1)
  );
  return {
    averageRating: newAvg,
    count: newCount,
  };
}

/** Finds a UFSC landmark node matching a free-text incident report location. */
export function matchLandmarkByLocation(location: string): CampusNode | undefined {
  const locationLower = location.toLowerCase();
  return UFSC_LANDMARKS.find(
    (node) =>
      node.name.toLowerCase().includes(locationLower) ||
      locationLower.includes(node.shortName.toLowerCase()) ||
      node.id.toLowerCase() === locationLower
  );
}

/** Increments the abuse report counter for a specific incident report. */
export function incrementReportAbuseCount(
  reports: IncidentReport[],
  targetReportId: string
): IncidentReport[] {
  return reports.map((rep) =>
    rep.id === targetReportId
      ? { ...rep, reportedAbuseCount: (rep.reportedAbuseCount ?? 0) + 1 }
      : rep
  );
}

/** Merges a remote Supabase snapshot into local persisted campus state. */
export function mergeRemoteSnapshot(
  prev: PersistedCampusState,
  snapshot: CampusRemoteSnapshot,
  uid?: string
): PersistedCampusState {
  return {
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
  };
}

/** Merges remote user profile and latest scheduled departure into local state. */
export function mergeRemoteProfileAndDeparture(
  prev: PersistedCampusState,
  profile: {
    session: GovBrSession;
    selectedBuildings: string[];
    timeSlot: string;
  } | null,
  remoteDeparture: unknown
): PersistedCampusState {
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
}
