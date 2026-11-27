import { pickTrioVariant } from '../components/mascot/TrioMascotBadge';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';
import type {
  ChatMessage,
  CompanionMatch,
  Coordinates,
  EdgeRatingSummary,
  GovBrSession,
  GroupMember,
  IncidentReport,
  LampPost,
  LampPostStatus,
  ReportCategory,
  ReportStatus,
  WomenSpaceStatus,
} from '../types/campus';

export interface CampusRemoteSnapshot {
  posts: LampPost[];
  edgeRatings: Record<string, EdgeRatingSummary>;
  reports: IncidentReport[];
  companionMatches: CompanionMatch[];
  chatMessages: Record<string, ChatMessage[]>;
  blockedUserIds: string[];
}

export type SafetyAbuseReason =
  | 'women_space_intrusion'
  | 'harassment'
  | 'spam'
  | 'doxxing';

interface ProfileRow {
  id: string;
  full_name: string;
  ufsc_email: string;
  affiliation: string;
  women_space_status: WomenSpaceStatus;
  selected_buildings: string[];
  time_slot: string;
  lgpd_terms_version: string;
  lgpd_accepted_at: string;
}

interface PeerProfileRow {
  id: string;
  full_name: string;
  affiliation: string;
  women_space_status: WomenSpaceStatus;
}

interface LampPostRow {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status: LampPostStatus;
  burn_reason: LampPost['burnReason'] | null;
  connected_edge_ids: string[] | null;
  last_updated: string;
}

interface EdgeRatingSummaryRow {
  edge_id: string;
  average_rating: number;
  count: number;
}

interface PublicReportRow {
  id: string;
  category: ReportCategory;
  location_name: string;
  location_node_id: string | null;
  description: string;
  is_confidential: boolean;
  status: ReportStatus;
  photo_storage_path: string | null;
  reported_abuse_count: number;
  created_at: string;
}

interface WalkingGroupRow {
  id: string;
  creator_id: string;
  title: string;
  group_title: string;
  origin_id: string;
  destination_id: string;
  departure_time: string;
  meeting_point: string | null;
  women_only: boolean;
  max_seats: number;
  invite_token: string;
  current_status: CompanionMatch['currentStatus'];
}

interface GroupMemberRow {
  group_id: string;
  user_id: string;
}

interface GroupMessageRow {
  id: string;
  group_id: string;
  sender_id: string | null;
  sender_name: string;
  text: string;
  is_system: boolean;
  reactions: Record<string, string[]> | null;
  created_at: string;
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UF';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function isBackendActive(): boolean {
  return isSupabaseConfigured();
}

export async function upsertUserProfile(params: {
  userId: string;
  name: string;
  ufscEmail: string;
  affiliation: string;
  selectedBuildings: string[];
  timeSlot: string;
  lgpdTermsVersion: string;
  lgpdAcceptedAt: string;
}): Promise<{ womenSpaceStatus: WomenSpaceStatus }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Servidor Supabase não configurado.');
  }

  const { data, error } = await supabase
    .from('profiles')
    .upsert(
      {
        id: params.userId,
        full_name: params.name,
        ufsc_email: params.ufscEmail.trim().toLowerCase(),
        affiliation: params.affiliation,
        selected_buildings: params.selectedBuildings,
        time_slot: params.timeSlot,
        lgpd_terms_version: params.lgpdTermsVersion,
        lgpd_accepted_at: params.lgpdAcceptedAt,
      },
      { onConflict: 'id' }
    )
    .select('women_space_status')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível sincronizar seu perfil institucional.');
  }

  return {
    womenSpaceStatus: (data.women_space_status as WomenSpaceStatus) ?? 'pending',
  };
}

export async function fetchCurrentUserProfile(userId: string): Promise<{
  session: GovBrSession;
  selectedBuildings: string[];
  timeSlot: string;
} | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, full_name, ufsc_email, affiliation, women_space_status, selected_buildings, time_slot, lgpd_terms_version, lgpd_accepted_at'
    )
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as ProfileRow;

  return {
    session: {
      userId: row.id,
      name: row.full_name,
      ufscEmail: row.ufsc_email,
      affiliation: row.affiliation,
      womenSpaceStatus: row.women_space_status,
      lgpdTermsVersion: row.lgpd_terms_version,
      lgpdAcceptedAt: row.lgpd_accepted_at,
      verifiedAt: row.lgpd_accepted_at,
    },
    selectedBuildings: row.selected_buildings ?? ['bu', 'ru', 'cce'],
    timeSlot: row.time_slot ?? '21h–23h',
  };
}

export async function fetchCampusSnapshot(
  currentUserId?: string
): Promise<CampusRemoteSnapshot | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const [
    postsRes,
    ratingsRes,
    reportsRes,
    groupsRes,
    membersRes,
    peersRes,
    messagesRes,
    blocksRes,
  ] = await Promise.all([
    supabase.from('lamp_posts').select('*').order('id', { ascending: true }),
    supabase.from('edge_rating_summaries').select('*'),
    currentUserId
      ? supabase
          .from('public_incident_reports')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    currentUserId
      ? supabase
          .from('walking_groups')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80)
      : Promise.resolve({ data: [], error: null }),
    currentUserId
      ? supabase.from('group_members').select('group_id, user_id')
      : Promise.resolve({ data: [], error: null }),
    currentUserId
      ? supabase.from('campus_peer_profiles').select('id, full_name, affiliation, women_space_status')
      : Promise.resolve({ data: [], error: null }),
    currentUserId
      ? supabase
          .from('group_messages')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(400)
      : Promise.resolve({ data: [], error: null }),
    currentUserId
      ? supabase.from('user_blocks').select('blocked_id').eq('blocker_id', currentUserId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const posts: LampPost[] = ((postsRes.data ?? []) as LampPostRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    coordinates: [row.lat, row.lng],
    status: row.status,
    ...(row.burn_reason ? { burnReason: row.burn_reason } : {}),
    connectedEdgeIds: row.connected_edge_ids ?? [],
    lastUpdated: row.last_updated,
  }));

  const edgeRatings: Record<string, EdgeRatingSummary> = {};
  for (const row of (ratingsRes.data ?? []) as EdgeRatingSummaryRow[]) {
    edgeRatings[row.edge_id] = {
      averageRating: Number(row.average_rating),
      count: Number(row.count),
    };
  }

  const rawReports = (reportsRes.data ?? []) as PublicReportRow[];
  const storagePaths = rawReports
    .map((r) => r.photo_storage_path)
    .filter((p): p is string => Boolean(p));

  const signedUrlMap = new Map<string, string>();
  if (currentUserId && storagePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from('report-evidence')
      .createSignedUrls(storagePaths, 3600);
    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlMap.set(item.path, item.signedUrl);
      }
    }
  }

  const reports: IncidentReport[] = rawReports.map((row) => ({
    id: row.id,
    category: row.category,
    locationName: row.location_name,
    ...(row.location_node_id ? { locationNodeId: row.location_node_id } : {}),
    description: row.description,
    isConfidential: row.is_confidential,
    createdAt: row.created_at,
    status: row.status,
    ...(row.photo_storage_path ? { photoStoragePath: row.photo_storage_path } : {}),
    ...(row.photo_storage_path && signedUrlMap.get(row.photo_storage_path)
      ? { photoThumbnailUrl: signedUrlMap.get(row.photo_storage_path) }
      : {}),
    reportedAbuseCount: row.reported_abuse_count,
  }));

  const peerMap = new Map<string, PeerProfileRow>();
  for (const peer of (peersRes.data ?? []) as PeerProfileRow[]) {
    peerMap.set(peer.id, peer);
  }

  const membersByGroup = new Map<string, string[]>();
  for (const row of (membersRes.data ?? []) as GroupMemberRow[]) {
    const list = membersByGroup.get(row.group_id) ?? [];
    list.push(row.user_id);
    membersByGroup.set(row.group_id, list);
  }

  const companionMatches: CompanionMatch[] = (
    (groupsRes.data ?? []) as WalkingGroupRow[]
  ).map((grp, gIdx) => {
    const memberIds = membersByGroup.get(grp.id) ?? [];
    const isUserJoined = currentUserId ? memberIds.includes(currentUserId) : false;
    const members: GroupMember[] = memberIds
      .filter((uid) => uid !== currentUserId)
      .map((uid, idx) => {
        const peer = peerMap.get(uid);
        const displayName = peer?.full_name ?? 'Estudante UFSC';
        return {
          id: uid,
          name: displayName,
          initials: makeInitials(displayName),
          mascotVariant: pickTrioVariant(idx + gIdx),
        };
      });

    const creatorName = peerMap.get(grp.creator_id)?.full_name ?? grp.title;

    return {
      id: grp.id,
      name: creatorName,
      initials: makeInitials(grp.group_title || grp.title),
      ufscAffiliation: `${Math.max(1, memberIds.length)} integrantes na rota`,
      isGovBrVerified: true,
      originId: grp.origin_id,
      destinationId: grp.destination_id,
      departureTime: grp.departure_time,
      currentStatus: grp.current_status,
      isUserJoined,
      isGroup: true,
      groupTitle: grp.group_title || grp.title,
      members,
      womenOnly: grp.women_only,
      ...(grp.meeting_point ? { meetingPoint: grp.meeting_point } : {}),
      maxSeats: grp.max_seats,
      creatorId: grp.creator_id,
      inviteToken: grp.invite_token,
    };
  });

  const chatMessages: Record<string, ChatMessage[]> = {};
  for (const row of (messagesRes.data ?? []) as GroupMessageRow[]) {
    const list = chatMessages[row.group_id] ?? [];
    list.push({
      id: row.id,
      senderId: row.sender_id ?? 'system',
      senderName: row.sender_name,
      text: row.text,
      timestamp: row.created_at,
      ...(row.is_system ? { isSystem: true } : {}),
      ...(row.reactions ? { reactions: row.reactions } : {}),
    });
    chatMessages[row.group_id] = list;
  }

  const blockedUserIds = ((blocksRes.data ?? []) as Array<{ blocked_id: string }>).map(
    (b) => b.blocked_id
  );

  return {
    posts,
    edgeRatings,
    reports,
    companionMatches,
    chatMessages,
    blockedUserIds,
  };
}

export function subscribeCampusRealtime(onChange: () => void): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  let timer: ReturnType<typeof setTimeout> | null = null;
  const scheduleRefresh = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, 250);
  };

  const channel = supabase
    .channel('ilumina-campus-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lamp_posts' }, scheduleRefresh)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'incident_reports' },
      scheduleRefresh
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'walking_groups' },
      scheduleRefresh
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'group_members' },
      scheduleRefresh
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'group_messages' },
      scheduleRefresh
    )
    .subscribe();

  return () => {
    if (timer !== null) clearTimeout(timer);
    void supabase.removeChannel(channel);
  };
}

export async function submitLampPostReportRemote(params: {
  postId: string;
  status: LampPostStatus;
  burnReason?: LampPost['burnReason'];
  coords?: Coordinates | null;
}): Promise<{
  success: boolean;
  appliedStatus: LampPostStatus;
  quorumPending: boolean;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase.rpc('report_lamp_post_status', {
    p_post_id: params.postId,
    p_status: params.status,
    p_burn_reason: params.burnReason ?? null,
    p_lat: params.coords?.[0] ?? null,
    p_lng: params.coords?.[1] ?? null,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Falha ao registrar atualização do poste.');
  }

  return {
    success: Boolean(data.success),
    appliedStatus: (data.applied_status as LampPostStatus) ?? params.status,
    quorumPending: Boolean(data.quorum_pending),
  };
}

export async function submitEdgeRatingRemote(params: {
  edgeId: string;
  userId: string;
  rating: number;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('edge_ratings').upsert(
    {
      edge_id: params.edgeId,
      user_id: params.userId,
      rating: params.rating,
    },
    { onConflict: 'edge_id,user_id' }
  );

  if (error) {
    throw new Error(error.message || 'Falha ao salvar avaliação do trecho.');
  }
}

export async function uploadReportEvidenceRemote(
  userId: string,
  blob: Blob
): Promise<{ storagePath: string; signedUrl?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const ext =
    blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
  const fileId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${userId}/${fileId}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('report-evidence')
    .upload(storagePath, blob, {
      contentType: blob.type || 'image/webp',
      upsert: false,
    });

  if (uploadError) {
    throw new Error('Falha ao enviar foto de evidência para armazenamento seguro.');
  }

  const { data: signedData } = await supabase.storage
    .from('report-evidence')
    .createSignedUrl(storagePath, 86400);

  return {
    storagePath,
    signedUrl: signedData?.signedUrl,
  };
}

export async function createIncidentReportRemote(params: {
  userId: string;
  category: ReportCategory;
  locationName: string;
  locationNodeId?: string;
  description: string;
  isConfidential: boolean;
  photoStoragePath?: string;
}): Promise<{ id: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase
    .from('incident_reports')
    .insert({
      user_id: params.userId,
      category: params.category,
      location_name: params.locationName,
      location_node_id: params.locationNodeId ?? null,
      description: params.description,
      is_confidential: params.isConfidential,
      photo_storage_path: params.photoStoragePath ?? null,
    })
    .select('id')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível registrar a denúncia no servidor.');
  }

  return { id: String(data.id) };
}

export async function createWalkingGroupRemote(params: {
  creatorId: string;
  creatorName: string;
  title: string;
  originId: string;
  destinationId: string;
  departureTime: string;
  meetingPoint?: string;
  womenOnly?: boolean;
  maxSeats?: number;
  welcomeText: string;
}): Promise<{ id: string; inviteToken: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase
    .from('walking_groups')
    .insert({
      creator_id: params.creatorId,
      title: params.title,
      group_title: params.title,
      origin_id: params.originId,
      destination_id: params.destinationId,
      departure_time: params.departureTime,
      meeting_point: params.meetingPoint ?? null,
      women_only: Boolean(params.womenOnly),
      max_seats: params.maxSeats ?? 6,
    })
    .select('id, invite_token')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível criar o grupo no servidor.');
  }

  const groupId = String(data.id);

  await supabase.from('group_messages').insert({
    group_id: groupId,
    sender_id: params.creatorId,
    sender_name: params.creatorName,
    text: params.welcomeText,
    is_system: true,
  });

  return {
    id: groupId,
    inviteToken: String(data.invite_token),
  };
}

export async function joinWalkingGroupRemote(groupId: string): Promise<{ memberCount?: number }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase.rpc('join_walking_group', {
    p_group_id: groupId,
  });

  if (error) {
    throw new Error(error.message || 'Não foi possível entrar no grupo.');
  }

  return { memberCount: data?.member_count };
}

export async function leaveWalkingGroupRemote(groupId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { error } = await supabase.rpc('leave_walking_group', {
    p_group_id: groupId,
  });

  if (error) {
    throw new Error(error.message || 'Não foi possível sair do grupo.');
  }
}

export async function removeGroupMemberRemote(
  groupId: string,
  memberId: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { error } = await supabase.rpc('remove_group_member', {
    p_group_id: groupId,
    p_member_id: memberId,
  });

  if (error) {
    throw new Error(error.message || 'Não foi possível remover participante.');
  }
}

export async function sendGroupMessageRemote(params: {
  groupId: string;
  senderId: string;
  senderName: string;
  text: string;
  isSystem?: boolean;
}): Promise<{ id: string; createdAt: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase
    .from('group_messages')
    .insert({
      group_id: params.groupId,
      sender_id: params.senderId,
      sender_name: params.senderName,
      text: params.text,
      is_system: Boolean(params.isSystem),
    })
    .select('id, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível enviar a mensagem.');
  }

  return {
    id: String(data.id),
    createdAt: String(data.created_at),
  };
}

export async function toggleMessageReactionRemote(
  messageId: string,
  emoji: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  await supabase.rpc('toggle_message_reaction', {
    p_message_id: messageId,
    p_emoji: emoji,
  });
}

export async function vouchWomanAccountRemote(targetEmail: string): Promise<{
  success: boolean;
  verified: boolean;
  vouchCount: number;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase.rpc('vouch_for_woman_account', {
    p_target_email: targetEmail.trim().toLowerCase(),
  });

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível registrar a confirmação da colega.');
  }

  return {
    success: Boolean(data.success),
    verified: Boolean(data.verified),
    vouchCount: Number(data.vouch_count ?? 1),
  };
}

export async function reportSafetyAbuseRemote(params: {
  targetUserId?: string;
  targetGroupId?: string;
  targetReportId?: string;
  reason: SafetyAbuseReason;
  details?: string;
}): Promise<{ success: boolean; revoked: boolean }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { data, error } = await supabase.rpc('report_safety_abuse', {
    p_reason: params.reason,
    p_target_user_id: params.targetUserId ?? null,
    p_target_group_id: params.targetGroupId ?? null,
    p_target_report_id: params.targetReportId ?? null,
    p_details: params.details ?? null,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível enviar a denúncia de segurança.');
  }

  return {
    success: Boolean(data.success),
    revoked: Boolean(data.revoked),
  };
}

export async function blockUserRemote(
  blockerId: string,
  blockedId: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Servidor Supabase não configurado.');

  const { error } = await supabase
    .from('user_blocks')
    .upsert(
      { blocker_id: blockerId, blocked_id: blockedId },
      { onConflict: 'blocker_id,blocked_id' }
    );

  if (error) {
    throw new Error(error.message || 'Não foi possível bloquear o participante.');
  }
}

export async function deleteAccountRemote(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error: fnError } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
  });

  if (!fnError) return;

  // Fallback quando Edge Function ainda não está publicada: apaga todos os dados de negócio via RPC LGPD
  // shortcut: requer Edge Function `delete-account` publicada para apagar também `auth.users` com service_role
  const { error: rpcError } = await supabase.rpc('delete_my_account_data');
  if (rpcError) {
    throw new Error(rpcError.message || 'Não foi possível excluir sua conta.');
  }
}

export async function upsertScheduledDepartureRemote(
  userId: string,
  time: string,
  updatedAt: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('scheduled_departures').upsert(
    {
      user_id: userId,
      departure_time: time,
      updated_at: updatedAt,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    throw new Error(error.message || 'Não foi possível sincronizar seu horário programado.');
  }
}

export async function fetchScheduledDepartureRemote(
  userId: string
): Promise<{ time: string; updatedAt: string } | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('scheduled_departures')
    .select('departure_time, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as { departure_time: string; updated_at: string };
  return {
    time: row.departure_time,
    updatedAt: row.updated_at,
  };
}

export async function savePushSubscriptionRemote(
  userId: string,
  sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string }
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: sub.userAgent ?? null,
    },
    { onConflict: 'user_id,endpoint' }
  );

  if (error) {
    throw new Error(error.message || 'Não foi possível registrar assinatura de notificações.');
  }
}

export async function deletePushSubscriptionRemote(
  userId: string,
  endpoint?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  let query = supabase.from('push_subscriptions').delete().eq('user_id', userId);
  if (endpoint) {
    query = query.eq('endpoint', endpoint);
  }
  const { error } = await query;

  if (error) {
    throw new Error(error.message || 'Não foi possível remover assinatura de notificações.');
  }
}

