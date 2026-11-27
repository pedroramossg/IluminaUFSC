import React, { useMemo, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';
import { UFSC_LANDMARKS } from '../../data/ufscTrindade';
import type { CreateWalkingGroupInput } from '../../hooks/useCampusStore';
import { isMemberEligibleForWomenOnly } from '../../security/genderGuard';
import type { CompanionMatch } from '../../types/campus';
import { TrioCharacterAvatar, pickTrioVariant } from '../mascot/TrioMascotBadge';

export interface CreateWalkingGroupFormProps {
  isNightMap: boolean;
  activeOriginId: string;
  activeDestinationId: string;
  individualPeers: CompanionMatch[];
  canAccessWomenOnly: boolean;
  onCreateGroup: (
    input: CreateWalkingGroupInput
  ) => { success: boolean; error?: string; group?: CompanionMatch };
  onGroupCreated: (group: CompanionMatch) => void;
}

const SEAT_OPTIONS = [3, 4, 5, 6] as const;

/**
 * Inline walking group creation form rendered inside RouteSheet (Apple HIG Single-Sheet Rule).
 * Supports origin/destination endpoints, departure time, meeting point, 3-6 seats,
 * and automatic male-account email filtering when "Grupo feminino verificado" is toggled.
 */
export const CreateWalkingGroupForm: React.FC<CreateWalkingGroupFormProps> = ({
  isNightMap,
  activeOriginId,
  activeDestinationId,
  individualPeers,
  canAccessWomenOnly,
  onCreateGroup,
  onGroupCreated,
}) => {
  const [groupTitle, setGroupTitle] = useState('');
  const [groupOriginId, setGroupOriginId] = useState(activeOriginId);
  const [groupDestId, setGroupDestId] = useState(activeDestinationId);
  const [groupTime, setGroupTime] = useState('21:30');
  const [groupMeetingPoint, setGroupMeetingPoint] = useState('');
  const [groupMaxSeats, setGroupMaxSeats] = useState<number>(4);
  const [groupWomenOnly, setGroupWomenOnly] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    individualPeers[0] ? [individualPeers[0].id] : []
  );
  const [groupError, setGroupError] = useState<string | null>(null);

  const mutedTextClass = isNightMap ? 'text-[#94A3B8]' : 'text-[#475569]';
  const inputClass = isNightMap
    ? 'bg-[#0B1120] text-[#F8FAFC] border-[#1E293B] placeholder:text-[#64748B] focus:border-[#5EC2F3]'
    : 'bg-[#FFFFFF] text-[#0F172A] border-[#D5E0EE] placeholder:text-[#94A3B8] focus:border-[#2563EB]';

  const selectablePeers = useMemo(
    () => (groupWomenOnly ? individualPeers.filter(isMemberEligibleForWomenOnly) : individualPeers),
    [groupWomenOnly, individualPeers]
  );
  const filteredOutByEmailCount = individualPeers.length - selectablePeers.length;

  const toggleMember = (memberId: string) => {
    setGroupError(null);
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleToggleWomenOnlyGroup = () => {
    if (!canAccessWomenOnly) return;
    setGroupWomenOnly((prev) => {
      const next = !prev;
      if (next) {
        const eligibleIds = new Set(
          individualPeers.filter(isMemberEligibleForWomenOnly).map((p) => p.id)
        );
        const kept = selectedMemberIds.filter((id) => eligibleIds.has(id));
        if (kept.length > 0) {
          setSelectedMemberIds(kept);
        } else {
          const firstEligible = individualPeers.find((p) => eligibleIds.has(p.id));
          setSelectedMemberIds(firstEligible ? [firstEligible.id] : []);
        }
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setGroupError(null);

    const trimmedMeetingPoint = groupMeetingPoint.trim();
    const effectiveWomenOnly = canAccessWomenOnly && groupWomenOnly;
    const eligibleIds = effectiveWomenOnly
      ? new Set(individualPeers.filter(isMemberEligibleForWomenOnly).map((p) => p.id))
      : null;
    const filteredMemberIds = eligibleIds
      ? selectedMemberIds.filter((id) => eligibleIds.has(id))
      : selectedMemberIds;

    const res = onCreateGroup({
      title: groupTitle,
      originId: groupOriginId,
      destinationId: groupDestId,
      departureTime: groupTime,
      memberIds: filteredMemberIds,
      ...(trimmedMeetingPoint ? { meetingPoint: trimmedMeetingPoint } : {}),
      womenOnly: effectiveWomenOnly,
      maxSeats: groupMaxSeats,
    });

    if (!res.success || !res.group) {
      setGroupError(res.error ?? 'Não foi possível criar o grupo.');
      return;
    }

    setGroupTitle('');
    setGroupMeetingPoint('');
    setGroupMaxSeats(4);
    setGroupWomenOnly(false);
    onGroupCreated(res.group);
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={`rounded-2xl p-3.5 border space-y-3 overflow-hidden ${
        isNightMap
          ? 'bg-[#111C34] border-[#334155]'
          : 'bg-[#F8FAFC] border-[#D5E0EE]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold inline-flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
          <span>Novo grupo de caminhada</span>
        </span>
        <span className={`text-[11px] ${mutedTextClass}`}>
          Abre o chat ao criar
        </span>
      </div>

      <div>
        <label htmlFor="group-title-input" className="sr-only">
          Nome do grupo
        </label>
        <input
          id="group-title-input"
          type="text"
          value={groupTitle}
          onChange={(e) => {
            setGroupTitle(e.target.value);
            if (groupError) setGroupError(null);
          }}
          placeholder="Ex: Volta CTC → Terminal"
          aria-label="Nome do grupo"
          className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm outline-none transition-colors ${inputClass}`}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <label
            htmlFor="group-origin-select"
            className={`block text-[11px] font-medium mb-1 ${mutedTextClass}`}
          >
            Saída
          </label>
          <select
            id="group-origin-select"
            value={groupOriginId}
            onChange={(e) => setGroupOriginId(e.target.value)}
            aria-label="Origem do grupo"
            className={`min-w-0 w-full min-h-[44px] px-2.5 rounded-xl border text-xs font-medium outline-none ${inputClass}`}
          >
            {UFSC_LANDMARKS.map((node) => (
              <option key={node.id} value={node.id}>
                {node.shortName}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor="group-dest-select"
            className={`block text-[11px] font-medium mb-1 ${mutedTextClass}`}
          >
            Destino
          </label>
          <select
            id="group-dest-select"
            value={groupDestId}
            onChange={(e) => setGroupDestId(e.target.value)}
            aria-label="Destino do grupo"
            className={`min-w-0 w-full min-h-[44px] px-2.5 rounded-xl border text-xs font-medium outline-none ${inputClass}`}
          >
            {UFSC_LANDMARKS.map((node) => (
              <option key={node.id} value={node.id}>
                {node.shortName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="min-w-0 w-full max-w-full overflow-hidden">
        <label
          htmlFor="group-time-input"
          className={`block text-[11px] font-medium mb-1 ${mutedTextClass}`}
        >
          Horário de saída
        </label>
        <input
          id="group-time-input"
          type="time"
          value={groupTime}
          onChange={(e) => {
            setGroupTime(e.target.value);
            if (groupError) setGroupError(null);
          }}
          aria-label="Horário de saída"
          className={`min-w-0 w-full max-w-full box-border block appearance-none min-h-[44px] px-3 rounded-xl border text-sm outline-none ${inputClass}`}
        />
      </div>

      <div>
        <label
          htmlFor="group-meeting-point-input"
          className={`block text-[11px] font-medium mb-1 ${mutedTextClass}`}
        >
          Ponto de encontro
        </label>
        <input
          id="group-meeting-point-input"
          type="text"
          maxLength={80}
          value={groupMeetingPoint}
          onChange={(e) => {
            setGroupMeetingPoint(e.target.value);
            if (groupError) setGroupError(null);
          }}
          placeholder="Ex: Catraca principal da BU"
          aria-label="Ponto de encontro"
          className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm outline-none transition-colors ${inputClass}`}
        />
      </div>

      <div className="space-y-2">
        <div>
          <p className={`text-[11px] font-medium mb-1 ${mutedTextClass}`}>
            Vagas no grupo
          </p>
          <div
            role="group"
            aria-label="Vagas no grupo"
            className="grid grid-cols-4 gap-1.5"
          >
            {SEAT_OPTIONS.map((seats) => {
              const active = groupMaxSeats === seats;
              return (
                <button
                  key={seats}
                  type="button"
                  onClick={() => setGroupMaxSeats(seats)}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-all active:scale-[0.97] cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : isNightMap
                        ? 'bg-[#0B1120] text-[#E2E8F0] border-[#1E293B] hover:border-[#5EC2F3]'
                        : 'bg-[#FFFFFF] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]'
                  }`}
                >
                  {seats} vagas
                </button>
              );
            })}
          </div>
        </div>

        {canAccessWomenOnly && (
          <button
            type="button"
            onClick={handleToggleWomenOnlyGroup}
            aria-pressed={groupWomenOnly}
            className={`w-full min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-2 transition-all active:scale-[0.98] cursor-pointer ${
              groupWomenOnly
                ? isNightMap
                  ? 'bg-[#EC4899]/20 text-[#FBCFE8] border-[#EC4899]/60'
                  : 'bg-[#FDF2F8] text-[#9D174D] border-[#F472B6]'
                : isNightMap
                  ? 'bg-[#0B1120] text-[#E2E8F0] border-[#1E293B] hover:border-[#F472B6]/50'
                  : 'bg-[#FFFFFF] text-[#0F172A] border-[#D5E0EE] hover:border-[#DB2777]/50'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  groupWomenOnly
                    ? isNightMap
                      ? 'text-[#F472B6]'
                      : 'text-[#BE185D]'
                    : mutedTextClass
                }`}
                aria-hidden="true"
              />
              <span>Grupo feminino verificado</span>
            </span>
            <span className="text-[11px] font-bold">
              {groupWomenOnly ? 'Ativo' : 'Opcional'}
            </span>
          </button>
        )}
      </div>

      <div>
        <p className={`text-[11px] font-medium mb-1.5 ${mutedTextClass}`}>
          Convidar colegas ({selectedMemberIds.length} selecionado
          {selectedMemberIds.length === 1 ? '' : 's'})
        </p>
        <div className="flex flex-wrap gap-1.5">
          {selectablePeers.map((peer, idx) => {
            const selected = selectedMemberIds.includes(peer.id);
            return (
              <button
                key={peer.id}
                type="button"
                onClick={() => toggleMember(peer.id)}
                aria-pressed={selected}
                className={`min-h-[44px] px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border transition-all active:scale-[0.97] cursor-pointer ${
                  selected
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : isNightMap
                      ? 'bg-[#0B1120] text-[#E2E8F0] border-[#1E293B] hover:border-[#5EC2F3]'
                      : 'bg-[#FFFFFF] text-[#0F172A] border-[#D5E0EE] hover:border-[#2563EB]'
                }`}
              >
                <TrioCharacterAvatar
                  variant={pickTrioVariant(idx)}
                  size={20}
                />
                <span>{peer.name.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
        {groupWomenOnly && filteredOutByEmailCount > 0 && (
          <p
            role="status"
            className={`mt-2 text-[11px] leading-snug ${
              isNightMap ? 'text-[#FBCFE8]' : 'text-[#9D174D]'
            }`}
          >
            Filtro por e-mail ativo: {filteredOutByEmailCount} conta(s) com primeiro nome masculino no e-mail @ufsc.br excluída(s) automaticamente.
          </p>
        )}
      </div>

      {groupError && (
        <p
          role="alert"
          className={`text-xs font-medium ${
            isNightMap ? 'text-[#FF6B6B]' : 'text-[#D70015]'
          }`}
        >
          {groupError}
        </p>
      )}

      <button
        type="submit"
        className="w-full min-h-[44px] px-4 rounded-full bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] active:scale-[0.98] transition-all cursor-pointer"
      >
        Criar e abrir chat
      </button>
    </form>
  );
};
