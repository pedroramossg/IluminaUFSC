import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Lightbulb,
  Lock,
  MapPin,
  PhoneCall,
  Search,
  Share2,
  ShieldAlert,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCampusStore } from '../../hooks/useCampusStore';
import { useHaptics } from '../../hooks/useHaptics';
import { CAMPUS_CENTER, UFSC_LANDMARKS } from '../../data/ufscTrindade';
import { ReportSubmissionSchema } from '../../security/schemas';
import { validateEvidenceImage } from '../../security/fileValidation';
import type { Coordinates, ReportCategory, ReportStatus } from '../../types/campus';
import { PillButton } from '../ui/PillButton';
import { IosNavHeader } from '../ui/IosNavHeader';
import { ArcBottomSheet } from '../ui/ArcBottomSheet';
import { VirtualizedList } from '../ui/VirtualizedList';
import { DropletMascot, DROPLET_ALL_STATES } from '../mascot/DropletMascot';
import { TrioCharacterAvatar, TrioMascotStack } from '../mascot/TrioMascotBadge';

type DropletState = (typeof DROPLET_ALL_STATES)[number];

export interface ReportsTabProps {
  onNotify?: (message: string) => void;
}

type FeedFilter = 'all' | ReportCategory;

const CATEGORY_META: Record<
  ReportCategory,
  {
    label: string;
    shortLabel: string;
    Icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
  }
> = {
  iluminacao: {
    label: 'Iluminação precária / poste',
    shortLabel: 'Iluminação',
    Icon: Lightbulb,
    badgeClass: 'bg-[#D97706]/15 text-[#D97706] border-[#D97706]/35',
  },
  assedio: {
    label: 'Assédio ou importunação',
    shortLabel: 'Assédio',
    Icon: ShieldAlert,
    badgeClass: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/35',
  },
  suspeito: {
    label: 'Atividade suspeita',
    shortLabel: 'Suspeito',
    Icon: Eye,
    badgeClass: 'bg-[#D97706]/15 text-[#D97706] border-[#D97706]/35',
  },
  manutencao: {
    label: 'Manutenção / calçada',
    shortLabel: 'Manutenção',
    Icon: Wrench,
    badgeClass: 'bg-[var(--bg-fill-secondary)] text-[var(--label-secondary)] border-[var(--separator)]',
  },
  outro: {
    label: 'Outro incidente',
    shortLabel: 'Outro',
    Icon: AlertTriangle,
    badgeClass: 'bg-[var(--bg-fill-secondary)] text-[var(--label-secondary)] border-[var(--separator)]',
  },
};

const REPORT_STATUS_META: Record<
  ReportStatus,
  {
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
  }
> = {
  pendente: {
    label: 'Pendente',
    Icon: Clock,
    badgeClass: 'bg-[#F7C648]/20 text-[#D97706] border-[#F7C648]/50',
  },
  em_analise: {
    label: 'Em análise',
    Icon: Search,
    badgeClass: 'bg-[#5EC2F3]/20 text-[var(--label-primary)] border-[#5EC2F3]/45',
  },
  resolvido: {
    label: 'Resolvido',
    Icon: CheckCircle2,
    badgeClass: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/35',
  },
};

const QUICK_LOCATIONS = [
  'Túnel do EQA',
  'CDS → BU',
  'Saída pela Elase',
  'CFH ↔ DCE',
  'Entorno do CFM',
  'BU',
  'RU',
  'Bosque',
  'CCE',
  'Santos Dumont',
];

function formatReportDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Agora';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Incident Reports & Safe Emergency Channel:
 * - Emergency trigger opens accessible confirmation modal displaying UFSC Security (48) 3721-9555 & PM 190
 * - Zod-validated incident report form with XSS defense and EXIF-stripped photo upload
 * - Chronological anonymized community feed
 */
export const ReportsTab: React.FC<ReportsTabProps> = ({ onNotify }) => {
  const {
    reports,
    submitReport,
    hapticsEnabled,
    activeOriginId,
    activeDestinationId,
  } = useCampusStore();
  const haptics = useHaptics();

  // Emergency modal state
  const [isEmergencyDialogOpen, setIsEmergencyDialogOpen] = useState(false);
  const [emergencyActionInfo, setEmergencyActionInfo] = useState<{
    time: string;
    channel: string;
  } | null>(null);
  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{
    message: string;
    mapsUrl: string;
  } | null>(null);

  // Report form state
  const [category, setCategory] = useState<ReportCategory>('iluminacao');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [isConfidential, setIsConfidential] = useState(true);
  const [isPostPartyVandalism, setIsPostPartyVandalism] = useState(false);
  const [photoThumbnailUrl, setPhotoThumbnailUrl] = useState<string | undefined>(undefined);
  const [isValidatingPhoto, setIsValidatingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [mascotMood, setMascotMood] = useState<DropletState>('idle');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const emergencyTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleCloseEmergencyDialog = useCallback(() => {
    setIsEmergencyDialogOpen(false);
    window.requestAnimationFrame(() => {
      emergencyTriggerRef.current?.focus();
    });
  }, []);

  const sortedFilteredReports = useMemo(() => {
    return [...reports]
      .filter((r) => feedFilter === 'all' || r.category === feedFilter)
      .sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [reports, feedFilter]);

  const handleDialEmergency = (channelLabel: string, notifyMessage: string) => {
    if (hapticsEnabled) {
      haptics.trigger('warning');
    }
    const nowLabel = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setEmergencyActionInfo({ time: nowLabel, channel: channelLabel });
    onNotify?.(notifyMessage);
  };

  const handleShareLocation = async () => {
    if (isSharingLocation) return;
    setIsSharingLocation(true);
    setShareFeedback(null);

    try {
      const originNode = UFSC_LANDMARKS.find((n) => n.id === activeOriginId);
      const destNode = UFSC_LANDMARKS.find((n) => n.id === activeDestinationId);
      const corridorLabel = `${originNode?.shortName ?? activeOriginId.toUpperCase()} → ${destNode?.shortName ?? activeDestinationId.toUpperCase()}`;

      let resolvedCoords: Coordinates | null = null;
      let sourceLabel = `corredor ativo (${originNode?.shortName ?? 'Campus Trindade'})`;

      if (
        typeof navigator !== 'undefined' &&
        navigator.geolocation &&
        typeof navigator.geolocation.getCurrentPosition === 'function'
      ) {
        resolvedCoords = await new Promise<Coordinates | null>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve([pos.coords.latitude, pos.coords.longitude]),
            () => resolve(null),
            { enableHighAccuracy: true, maximumAge: 10000, timeout: 6000 }
          );
        });
        if (resolvedCoords) {
          sourceLabel = 'GPS em tempo real';
        }
      }

      const finalCoords: Coordinates =
        resolvedCoords ?? originNode?.coordinates ?? CAMPUS_CENTER;
      const mapsUrl = `https://maps.google.com/?q=${finalCoords[0].toFixed(6)},${finalCoords[1].toFixed(6)}`;
      const shareText = `Emergência Ilumina UFSC (${sourceLabel} • Trajeto ${corridorLabel}): ${mapsUrl}`;

      let sharedMethod: 'native' | 'clipboard' | 'fallback' = 'fallback';

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'Minha localização — Ilumina UFSC',
            text: shareText,
            url: mapsUrl,
          });
          sharedMethod = 'native';
        } catch (err) {
          const errName =
            typeof err === 'object' && err !== null && 'name' in err
              ? String((err as { name?: unknown }).name)
              : '';
          if (errName === 'AbortError') {
            return;
          }
        }
      }

      if (
        sharedMethod !== 'native' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        try {
          await navigator.clipboard.writeText(shareText);
          sharedMethod = 'clipboard';
        } catch {
          sharedMethod = 'fallback';
        }
      }

      if (hapticsEnabled) {
        haptics.trigger('success');
      }

      const message =
        sharedMethod === 'native'
          ? `Localização compartilhada (${sourceLabel}).`
          : sharedMethod === 'clipboard'
            ? `Link do Google Maps copiado para a área de transferência (${sourceLabel}).`
            : `Link de localização pronto para envio (${sourceLabel}).`;

      setShareFeedback({ message, mapsUrl });
      onNotify?.(message);
    } finally {
      setIsSharingLocation(false);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileError(null);

    if (!file) {
      setPhotoThumbnailUrl(undefined);
      return;
    }

    setIsValidatingPhoto(true);
    try {
      const result = await validateEvidenceImage(file);
      if (!result.valid || !result.sanitizedDataUrl) {
        setPhotoThumbnailUrl(undefined);
        setFileError(result.error ?? 'Arquivo de imagem inválido.');
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        return;
      }

      if (
        !result.sanitizedDataUrl.startsWith('data:image/') ||
        result.sanitizedDataUrl.length > 250000
      ) {
        setPhotoThumbnailUrl(undefined);
        setFileError('Miniatura gerada excede o limite permitido.');
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        return;
      }

      setPhotoThumbnailUrl(result.sanitizedDataUrl);
      onNotify?.('Foto validada e metadados EXIF removidos.');
    } finally {
      setIsValidatingPhoto(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoThumbnailUrl(undefined);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const normalizedDesc =
      isPostPartyVandalism && !description.toLowerCase().includes('depredação')
        ? `[Depredação pós-festa] ${description.trim()}`
        : description;

    const payload = {
      category,
      location,
      description: normalizedDesc,
      isConfidential,
      photoThumbnailUrl,
    };

    const preCheck = ReportSubmissionSchema.safeParse(payload);
    if (!preCheck.success) {
      setFormError(preCheck.error.errors[0]?.message ?? 'Dados de denúncia inválidos.');
      return;
    }

    const res = submitReport(preCheck.data);
    if (!res.success) {
      setFormError(res.error ?? 'Não foi possível registrar a denúncia.');
      return;
    }

    setLocation('');
    setDescription('');
    setIsPostPartyVandalism(false);
    setPhotoThumbnailUrl(undefined);
    setFileError(null);
    setMascotMood('notify');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onNotify?.('Denúncia registrada com segurança no canal comunitário.');
  };

  const activeError = formError ?? fileError;

  return (
    <section
      aria-label="Denúncias e emergência"
      className="relative overflow-x-clip min-h-screen bg-[var(--bg-grouped)] text-[var(--label-primary)] pb-28"
    >
      {/* Subtle WelcomeBack-inspired Sky Sunburst Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden"
        style={{
          background:
            'linear-gradient(180deg, var(--hero-sky-start) 0%, var(--hero-sky-mid) 52%, var(--bg-grouped) 100%)',
        }}
      >
        <div
          className="light-only-sunburst absolute -top-10 left-1/2 -translate-x-1/2 w-[170%] h-full opacity-55"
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
          className="dark-only-glow absolute -top-12 left-1/2 -translate-x-1/2 w-[140%] h-full"
          style={{
            background:
              'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(83, 104, 120, 0.36) 0%, rgba(94, 194, 243, 0.10) 42%, transparent 78%)',
          }}
        />
      </div>

      {/* Native iOS 26 Sticky Liquid Glass Bar + Large Title Header */}
      <IosNavHeader
        kicker="Canal seguro e anônimo UFSC"
        title="Denúncias & Emergência"
        subtitle="Registre ocorrências de iluminação ou risco no campus com remoção automática de EXIF."
        trailing={
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <TrioMascotStack size={20} />
            <DropletMascot
              state={isEmergencyDialogOpen ? 'alert' : mascotMood}
              expression={
                isEmergencyDialogOpen
                  ? 'effraye'
                  : mascotMood === 'notify'
                    ? 'fier'
                    : 'attentif'
              }
              tremble={isEmergencyDialogOpen}
              inkColor={isEmergencyDialogOpen ? '#D70015' : '#2563EB'}
              paperColor="var(--bg-elevated)"
              notifColor="#10B981"
              size={52}
              interactive
              ariaLabel="Mascote de apoio a denúncias"
              className="shrink-0"
            />
          </div>
        }
        compactTrailing={<TrioMascotStack size={18} className="shrink-0" />}
        footer={
          <div className="rounded-2xl bg-[var(--bg-elevated)]/85 backdrop-blur-sm border border-[var(--separator)] px-3.5 py-2.5 flex items-center gap-2.5">
            <TrioCharacterAvatar variant="pink" size={24} />
            <p className="text-xs text-[var(--label-secondary)]">
              <span className="font-semibold text-[var(--label-primary)]">Dica de segurança:</span> denúncias confidenciais ocultam sua identidade e recalibram o mapa na hora.
            </p>
          </div>
        }
      />

      <div className="relative z-10 max-w-2xl mx-auto px-4 sm:px-6 space-y-5">

        {/* Emergency Safety Card (Explicit Dialog Confirmation Required — Zero Accidental Dialing) */}
        <section
          aria-labelledby="reports-emergency-heading"
          className="ios-grouped-section ring-1 ring-inset ring-[#D70015]/18 p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-full bg-[#D70015]/12 text-[#D70015] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="reports-emergency-heading"
                  className="text-lg font-semibold text-[var(--label-primary)]"
                >
                  Ajuda imediata no campus
                </h2>
                <p className="text-sm text-[var(--label-secondary)] mt-0.5 leading-relaxed">
                  Segurança Institucional UFSC (Trindade 24h) ou Polícia Militar 190. Requer confirmação explícita antes de acionar.
                </p>
              </div>
            </div>

            <button
              ref={emergencyTriggerRef}
              type="button"
              onClick={() => setIsEmergencyDialogOpen(true)}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-full bg-[#D70015] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#b50012] active:scale-[0.97] transition-all cursor-pointer shrink-0"
            >
              <PhoneCall className="w-4 h-4" aria-hidden="true" />
              <span>Emergência UFSC / 190</span>
            </button>
          </div>

          {emergencyActionInfo && (
            <div
              role="note"
              className="p-3 rounded-2xl bg-[#D70015]/10 border border-[#D70015]/25 text-xs text-[var(--label-primary)] flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-[#D70015] shrink-0" aria-hidden="true" />
              <span>
                Acionamento para {emergencyActionInfo.channel} iniciado às {emergencyActionInfo.time}.
              </span>
            </div>
          )}
        </section>

        {/* Section 1: Validated Incident Report Form */}
        <section
          aria-labelledby="reports-form-heading"
          className="ios-grouped-section p-5 space-y-5"
        >
          <div className="flex items-start gap-3.5">
            <TrioCharacterAvatar variant="blue" size={38} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <h2 id="reports-form-heading" className="text-lg font-semibold text-[var(--label-primary)]">
                Registrar ocorrência
              </h2>
              <p className="text-sm text-[var(--label-secondary)] mt-0.5">
                Entradas validadas contra scripts; dados sensíveis nunca são expostos no feed.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Category */}
            <div>
              <label
                htmlFor="report-category"
                className="block text-xs font-medium text-[var(--label-secondary)] mb-1.5"
              >
                Categoria da ocorrência
              </label>
              <select
                id="report-category"
                aria-label="Categoria da denúncia"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-sm text-[var(--label-primary)] focus:outline-2 focus:outline-[var(--accent-primary)] cursor-pointer"
              >
                {(Object.keys(CATEGORY_META) as ReportCategory[]).map((key) => (
                  <option key={key} value={key}>
                    {CATEGORY_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            {/* Location */}
            <div className="space-y-2">
              <label
                htmlFor="report-location"
                className="block text-xs font-medium text-[var(--label-secondary)]"
              >
                Local no campus
              </label>
              <input
                id="report-location"
                type="text"
                aria-label="Local no campus"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Ex: Trilha do Bosque, entrada da BU"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-sm text-[var(--label-primary)] placeholder:text-[var(--label-tertiary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
              />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_LOCATIONS.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      setLocation(loc);
                      if (formError) setFormError(null);
                    }}
                    className="min-h-[44px] px-3 rounded-full bg-[var(--bg-fill-secondary)] hover:bg-[var(--bg-elevated-secondary)] border border-[var(--separator)] text-xs font-medium text-[var(--label-primary)] cursor-pointer"
                  >
                    {loc}
                  </button>
                ))}
              </div>
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="report-description"
                  className="block text-xs font-medium text-[var(--label-secondary)]"
                >
                  Descrição
                </label>
                <span className="text-xs text-[var(--label-secondary)]">{description.length}/500</span>
              </div>
              <textarea
                id="report-description"
                aria-label="Descrição"
                rows={3}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Descreva o ponto escuro, poste danificado ou situação observada (10 a 500 caracteres)"
                className="w-full min-h-[96px] p-3.5 rounded-xl border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-sm text-[var(--label-primary)] placeholder:text-[var(--label-tertiary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
              />
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setIsPostPartyVandalism((prev) => !prev)}
                  aria-pressed={isPostPartyVandalism}
                  className={`min-h-[44px] px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isPostPartyVandalism
                      ? 'bg-[#D97706]/18 text-[#D97706] border-[#D97706]/45'
                      : 'bg-[var(--bg-fill-secondary)] text-[var(--label-secondary)] border-[var(--separator)] hover:text-[var(--label-primary)]'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Depredação / pós-festa no campus</span>
                </button>
              </div>
            </div>

            {/* Confidentiality Switch */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--bg-fill-secondary)] border border-[var(--separator)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--label-primary)]">Denúncia confidencial</p>
                  <p className="text-xs text-[var(--label-secondary)]">
                    Oculta sua identidade no feed comunitário
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isConfidential}
                aria-label="Denúncia confidencial"
                onClick={() => setIsConfidential((prev) => !prev)}
                className={`min-w-[52px] min-h-[44px] px-1.5 inline-flex items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                  isConfidential ? 'bg-[#2563EB] justify-end' : 'bg-[#64748B]/40 justify-start'
                }`}
              >
                <span className="w-7 h-7 rounded-full bg-white shadow-xs transition-transform" />
              </button>
            </div>

            {/* Evidence Photo Upload (Magic Bytes + EXIF Strip) */}
            <div className="space-y-2">
              <label
                htmlFor="report-evidence-file"
                className="block text-xs font-medium text-[var(--label-secondary)]"
              >
                Anexar foto de evidência (opcional • JPEG, PNG ou WebP até 5 MB)
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-full border border-[var(--separator)] bg-[var(--bg-fill-secondary)] hover:bg-[var(--bg-elevated-secondary)] active:scale-[0.97] text-xs sm:text-sm font-semibold text-[var(--label-primary)] inline-flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isValidatingPhoto ? 'Processando imagem...' : 'Selecionar imagem'}
                  </span>
                </button>
                <input
                  ref={fileInputRef}
                  id="report-evidence-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Anexar foto de evidência"
                  onChange={handlePhotoChange}
                  tabIndex={-1}
                  className="sr-only"
                />

                {photoThumbnailUrl && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="min-h-[44px] px-3.5 rounded-full border border-[var(--separator)] bg-[var(--bg-elevated)] text-xs font-medium text-[#EF4444] inline-flex items-center gap-1.5 hover:bg-[#EF4444]/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remover foto</span>
                  </button>
                )}
              </div>

              {photoThumbnailUrl && (
                <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--bg-fill-secondary)] border border-[var(--separator)]">
                  <img
                    src={photoThumbnailUrl}
                    alt="Prévia da evidência com EXIF removido"
                    loading="lazy"
                    decoding="async"
                    className="w-16 h-16 rounded-xl object-cover border border-[var(--separator)] shrink-0"
                  />
                  <div className="text-xs text-[var(--label-primary)]">
                    <p className="font-semibold text-[#10B981]">
                      Metadados EXIF removidos com segurança
                    </p>
                    <p className="text-[var(--label-secondary)]">
                      Miniatura WebP/JPEG re-codificada localmente antes do envio.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Inline Fail-Fast Validation Error */}
            {activeError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/30 text-xs text-[#EF4444] font-medium"
              >
                {activeError}
              </div>
            )}

            {/* Single Prominent Lime CTA */}
            <PillButton
              type="submit"
              variant="lime"
              size="compact"
              disabled={isValidatingPhoto}
              className="w-full font-medium"
            >
              Enviar denúncia segura
            </PillButton>
          </form>
        </section>

        {/* Section 2: Chronological Community Report Feed */}
        <section aria-labelledby="reports-feed-heading" className="space-y-4">
          <div className="flex items-center gap-3.5">
            <TrioCharacterAvatar variant="gold" size={38} />
            <div>
              <h2 id="reports-feed-heading" className="text-lg font-semibold text-[var(--label-primary)]">
                Feed comunitário ({sortedFilteredReports.length})
              </h2>
              <p className="text-xs text-[var(--label-secondary)]">
                Registros em ordem cronológica, com identidade preservada.
              </p>
            </div>
          </div>

          {/* Category Filter Chips */}
          <div
            className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-[var(--bg-fill-secondary)] border border-[var(--separator)]"
            role="group"
            aria-label="Filtrar denúncias"
          >
            <button
              type="button"
              onClick={() => setFeedFilter('all')}
              aria-pressed={feedFilter === 'all'}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-[0.97] cursor-pointer ${
                feedFilter === 'all'
                  ? 'bg-[var(--bg-elevated)] text-[var(--label-primary)] border-[var(--separator)] shadow-[0_2px_6px_rgba(15,23,42,0.08)]'
                  : 'bg-transparent text-[var(--label-secondary)] border-transparent hover:text-[var(--label-primary)]'
              }`}
            >
              Todas
            </button>
            {(Object.keys(CATEGORY_META) as ReportCategory[]).map((cat) => {
              const active = feedFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFeedFilter(cat)}
                  aria-pressed={active}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-[0.97] cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--label-primary)] border-[var(--separator)] shadow-[0_2px_6px_rgba(15,23,42,0.08)]'
                      : 'bg-transparent text-[var(--label-secondary)] border-transparent hover:text-[var(--label-primary)]'
                  }`}
                >
                  {CATEGORY_META[cat].shortLabel}
                </button>
              );
            })}
          </div>

          <VirtualizedList
            items={sortedFilteredReports}
            pageSize={5}
            getItemKey={(report) => report.id}
            ariaLabel="Feed comunitário de denúncias"
            listClassName="ios-grouped-section ios-grouped-divider"
            loadMoreLabel="Carregar mais denúncias"
            emptyState={
              <div className="ios-grouped-section p-5 text-sm text-[var(--label-secondary)]">
                Nenhuma denúncia registrada para esta categoria.
              </div>
            }
            renderItem={(report) => {
              const catMeta = CATEGORY_META[report.category];
              const CatIcon = catMeta.Icon;
              const stMeta = REPORT_STATUS_META[report.status];
              const StatusIcon = stMeta.Icon;
              const hasSafeThumb =
                typeof report.photoThumbnailUrl === 'string' &&
                (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
                  report.photoThumbnailUrl
                ) ||
                  /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/sign\/report-evidence\/.+$/i.test(
                    report.photoThumbnailUrl
                  ));

              return (
                <article className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${catMeta.badgeClass}`}
                      >
                        <CatIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{catMeta.shortLabel}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${stMeta.badgeClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{stMeta.label}</span>
                      </span>
                    </div>

                    <span className="text-xs text-[var(--label-secondary)]">
                      {formatReportDate(report.createdAt)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-[var(--label-primary)]">
                      {report.locationName}
                    </h3>
                    <p className="text-sm text-[var(--label-secondary)] mt-1 leading-relaxed">
                      {report.description}
                    </p>
                  </div>

                  {hasSafeThumb && (
                    <img
                      src={report.photoThumbnailUrl}
                      alt={`Evidência em ${report.locationName}`}
                      loading="lazy"
                      decoding="async"
                      className="w-24 h-24 rounded-xl object-cover border border-[var(--separator)]"
                    />
                  )}

                  <div className="pt-1 flex items-center gap-1.5 text-xs text-[var(--label-secondary)]">
                    {report.isConfidential ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                        <span>Anônimo • Confidencial</span>
                      </>
                    ) : (
                      <span>Colaborador verificado UFSC</span>
                    )}
                  </div>
                </article>
              );
            }}
          />
        </section>
      </div>

      {/* Explicit Emergency Confirmation Sheet (Radix-powered ArcBottomSheet) */}
      {isEmergencyDialogOpen && (
        <ArcBottomSheet
          open={true}
          onOpenChange={(next) => {
            if (!next) handleCloseEmergencyDialog();
          }}
          detents={[0.68, 0.88]}
          initialDetent={0}
          title="Confirmar acionamento de emergência"
          description="Canais oficiais de segurança no Campus Trindade • Ligação direta e localização"
          closeLabel="Fechar diálogo de emergência"
        >
          <div className="space-y-4 pt-1 pb-2">
            <div className="flex items-center gap-3 rounded-2xl bg-[#D70015]/8 border border-[#D70015]/20 px-4 py-3">
              <div className="w-10 h-10 rounded-full bg-[#D70015]/12 text-[#D70015] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-xs text-[var(--label-secondary)] leading-relaxed">
                Para evitar acionamentos acidentais, nenhuma ligação é disparada automaticamente. Escolha abaixo o canal oficial para abrir o discador ou compartilhe sua localização.
              </p>
            </div>

            <div className="space-y-2.5">
              <a
                href="tel:+554837219555"
                onClick={() =>
                  handleDialEmergency(
                    'Segurança UFSC (48) 3721-9555',
                    'Abrindo discador para Segurança UFSC (48) 3721-9555...'
                  )
                }
                className="w-full min-h-[48px] px-4 rounded-full bg-[#D70015] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#b50012] active:scale-[0.97] transition-all"
              >
                <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Ligar Segurança UFSC • (48) 3721-9555</span>
              </a>

              <a
                href="tel:190"
                onClick={() =>
                  handleDialEmergency(
                    'Polícia Militar 190',
                    'Abrindo discador para Polícia Militar 190...'
                  )
                }
                className="w-full min-h-[48px] px-4 rounded-full bg-[#111827] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 border border-white/15 hover:bg-[#1F2937] active:scale-[0.97] transition-all"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Ligar Polícia Militar • 190</span>
              </a>

              <button
                type="button"
                disabled={isSharingLocation}
                onClick={handleShareLocation}
                className="w-full min-h-[44px] px-4 rounded-full border border-[var(--separator)] bg-[var(--bg-fill-secondary)] text-sm font-semibold text-[var(--label-primary)] inline-flex items-center justify-center gap-2 hover:bg-[var(--bg-elevated-secondary)] active:scale-[0.97] transition-all cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4 text-[#007AFF] shrink-0" aria-hidden="true" />
                <span>
                  {isSharingLocation
                    ? 'Obtendo localização...'
                    : 'Compartilhar minha localização'}
                </span>
              </button>
            </div>

            {shareFeedback && (
              <div
                role="status"
                aria-live="polite"
                className="p-3 rounded-2xl bg-[#10B981]/12 border border-[#10B981]/30 text-xs text-[var(--label-primary)] space-y-1.5"
              >
                <div className="flex items-center gap-1.5 font-semibold text-[#10B981]">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{shareFeedback.message}</span>
                </div>
                <a
                  href={shareFeedback.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block font-mono text-[11px] text-[#007AFF] underline break-all"
                >
                  {shareFeedback.mapsUrl}
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={handleCloseEmergencyDialog}
              className="w-full min-h-[44px] px-4 rounded-full border border-[var(--separator)] bg-[var(--bg-elevated)] text-sm font-semibold text-[var(--label-primary)] hover:bg-[var(--bg-fill-secondary)] active:scale-[0.97] transition-all cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </ArcBottomSheet>
      )}
    </section>
  );
};
