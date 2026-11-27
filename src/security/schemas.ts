import { z } from 'zod';
import type { PersistedCampusState } from '../types/campus';

/**
 * Validates Brazilian Individual Taxpayer Registry (CPF) with checksum check digits.
 * Rejects repeated sequence digits (e.g. 111.111.111-11) and invalid formats.
 */
export function isValidCpf(cpf: string): boolean {
  if (typeof cpf !== 'string') return false;
  const clean = cpf.replace(/\D/g, '');

  if (clean.length !== 11) return false;

  // Check for repeated sequence digits (e.g. 000.000.000-00, 111.111.111-11)
  if (/^(\d)\1{10}$/.test(clean)) return false;

  // Validate first check digit
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean[i], 10) * (10 - i);
  }
  let rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  if (rem !== parseInt(clean[9], 10)) return false;

  // Validate second check digit
  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean[i], 10) * (11 - i);
  }
  rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  if (rem !== parseInt(clean[10], 10)) return false;

  return true;
}

/**
 * Masks CPF for privacy display, e.g. '123.456.789-09' -> '***.456.789-**'.
 */
export function maskCpf(cpf: string): string {
  if (typeof cpf !== 'string') return '***.***.***-**';
  const clean = cpf.replace(/\D/g, '');
  if (clean.length !== 11) return '***.***.***-**';
  return `***.${clean.slice(3, 6)}.${clean.slice(6, 9)}-**`;
}

/**
 * Validates whether string is safe from HTML tags and active script protocols.
 */
export function isSafeText(val: string): boolean {
  if (typeof val !== 'string') return false;
  if (val.includes('<') || val.includes('>')) return false;
  const lower = val.toLowerCase();
  if (
    lower.includes('javascript:') ||
    lower.includes('data:') ||
    lower.includes('vbscript:') ||
    /on\w+\s*=/i.test(lower)
  ) {
    return false;
  }
  return true;
}

const UFSC_EMAIL_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const UFSC_ALLOWED_EMAIL_DOMAINS = new Set([
  'ufsc.br',
  'grad.ufsc.br',
  'posgrad.ufsc.br',
  'contato.ufsc.br',
  'ctc.ufsc.br',
  'cse.ufsc.br',
  'cfh.ufsc.br',
  'cce.ufsc.br',
  'ccj.ufsc.br',
  'ccs.ufsc.br',
  'ccb.ufsc.br',
  'cca.ufsc.br',
  'cfm.ufsc.br',
  'cds.ufsc.br',
  'ced.ufsc.br',
  'hu.ufsc.br',
]);
const UFSC_EMAIL_ERROR =
  'Use seu e-mail institucional UFSC (@grad.ufsc.br, @posgrad.ufsc.br ou @ufsc.br)';

/**
 * Validates institutional UFSC email addresses against an explicit allowlist of UFSC domains.
 */
export function isValidUfscEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (!isSafeText(trimmed) || !UFSC_EMAIL_REGEX.test(trimmed)) return false;

  const domain = trimmed.split('@')[1]?.toLowerCase() ?? '';
  if (!domain || domain.startsWith('.') || domain.includes('..')) return false;

  return UFSC_ALLOWED_EMAIL_DOMAINS.has(domain);
}

export const UfscEmailSchema = z
  .string({ required_error: UFSC_EMAIL_ERROR })
  .trim()
  .toLowerCase()
  .refine(isValidUfscEmail, UFSC_EMAIL_ERROR);

export const UfscInstitutionalAuthSchema = z.object({
  name: z
    .string({ required_error: 'Nome é obrigatório' })
    .trim()
    .min(2, 'Nome deve ter ao menos 2 caracteres')
    .max(100, 'Nome excede 100 caracteres')
    .refine(isSafeText, 'Nome contém caracteres inválidos (<, >)'),
  ufscEmail: UfscEmailSchema,
  affiliation: z
    .string({ required_error: 'Vínculo UFSC é obrigatório' })
    .trim()
    .min(2, 'Vínculo deve ter ao menos 2 caracteres')
    .max(100, 'Vínculo excede 100 caracteres')
    .refine(isSafeText, 'Vínculo contém caracteres inválidos'),
  lgpdAccepted: z.literal(true, {
    errorMap: () => ({
      message: 'Aceite os Termos de Uso e Política de Privacidade (LGPD) para continuar.',
    }),
  }),
});

export const GovBrAuthSchema = z.object({
  name: z
    .string({ required_error: 'Nome é obrigatório' })
    .trim()
    .min(2, 'Nome deve ter ao menos 2 caracteres')
    .max(100, 'Nome excede 100 caracteres')
    .refine(isSafeText, 'Nome contém caracteres inválidos (<, >)'),
  cpf: z
    .string({ required_error: 'CPF é obrigatório' })
    .trim()
    .refine(isValidCpf, 'CPF inválido ou com dígitos verificadores incorretos'),
  affiliation: z
    .string({ required_error: 'Vínculo UFSC é obrigatório' })
    .trim()
    .min(2, 'Vínculo deve ter ao menos 2 caracteres')
    .max(100, 'Vínculo excede 100 caracteres')
    .refine(isSafeText, 'Vínculo contém caracteres inválidos'),
  ufscEmail: UfscEmailSchema.optional(),
});

/**
 * Safely extracts a lamp post code (e.g. `POSTE-BU-01`) from either raw text or an HTTPS QR URL
 * while leaving unsafe or malformed inputs untouched so QrCodeInputSchema rejects them cleanly.
 */
export function extractQrPostCode(raw: string): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || !isSafeText(trimmed)) return trimmed;

  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        const queryPost = parsed.searchParams.get('poste')?.trim();
        if (queryPost) return queryPost.toUpperCase();
        const pathMatch = parsed.pathname.match(/^\/(?:poste|postes)\/([A-Za-z0-9-]+)\/?$/i);
        if (pathMatch?.[1]) return pathMatch[1].toUpperCase();
      }
    } catch {
      return trimmed;
    }
    return trimmed;
  }

  return trimmed.toUpperCase();
}

const QrCodeRawSchema = z
  .string({ required_error: 'Código QR é obrigatório' })
  .trim()
  .min(5, 'Código de poste muito curto')
  .max(30, 'Código excede tamanho máximo')
  .regex(/^POSTE-[A-Z0-9]+(-[A-Z0-9]+)*$/, 'Formato de QR code inválido. Exemplo: POSTE-BU-01')
  .refine(isSafeText, 'Código contém caracteres proibidos');

export const QrCodeInputSchema = z.preprocess((val) => {
  const raw =
    typeof val === 'object' && val !== null && 'code' in val
      ? (val as { code: unknown }).code
      : val;
  return typeof raw === 'string' ? extractQrPostCode(raw) : raw;
}, QrCodeRawSchema);

export const LightRatingSchema = z.object({
  edgeId: z.string().min(1, 'Identificador de trecho obrigatório').max(100),
  rating: z
    .number({ required_error: 'Nota é obrigatória' })
    .int('Avaliação deve ser um número inteiro')
    .min(1, 'Avaliação mínima é 1')
    .max(5, 'Avaliação máxima é 5'),
});

const SAFE_THUMBNAIL_DATA_URL_REGEX = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const SAFE_SUPABASE_SIGNED_URL_REGEX =
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/sign\/report-evidence\/.+$/;

const SafePhotoThumbnailSchema = z
  .string()
  .max(250000)
  .refine(
    (val) =>
      SAFE_THUMBNAIL_DATA_URL_REGEX.test(val) ||
      SAFE_SUPABASE_SIGNED_URL_REGEX.test(val),
    'Formato de miniatura inválido (permitido apenas WebP, JPEG, PNG ou URL assinada).'
  );

export const ReportSubmissionSchema = z.object({
  category: z.enum(['iluminacao', 'assedio', 'suspeito', 'manutencao', 'outro'], {
    errorMap: () => ({ message: 'Categoria de denúncia inválida' }),
  }),
  location: z
    .string({ required_error: 'Localização é obrigatória' })
    .trim()
    .min(2, 'Local deve ter ao menos 2 caracteres')
    .max(120, 'Local excede 120 caracteres')
    .refine(isSafeText, 'Local contém caracteres proibidos (<, >)'),
  description: z
    .string({ required_error: 'Descrição é obrigatória' })
    .trim()
    .min(10, 'Descrição deve ter ao menos 10 caracteres')
    .max(500, 'Descrição excede 500 caracteres')
    .refine(
      isSafeText,
      'Descrição contém caracteres inválidos ou scripts (<, >, javascript:)'
    ),
  isConfidential: z.boolean().default(true),
  photoThumbnailUrl: SafePhotoThumbnailSchema.optional(),
});

export const ChatMessageSchema = z.object({
  senderId: z.string().min(1).max(100),
  senderName: z
    .string()
    .trim()
    .min(1, 'Nome do remetente obrigatório')
    .max(100)
    .refine(isSafeText, 'Nome contém caracteres inválidos'),
  text: z
    .string({ required_error: 'Mensagem não pode ser vazia' })
    .trim()
    .min(1, 'Mensagem não pode ser vazia')
    .max(240, 'Mensagem excede 240 caracteres')
    .refine(isSafeText, 'Mensagem contém caracteres inválidos ou scripts (<, >, javascript:)'),
});

const CoordinatesSchema = z.tuple([z.number(), z.number()]);

const LampPostSchema = z.object({
  id: z.string(),
  name: z.string(),
  coordinates: CoordinatesSchema,
  status: z.enum(['aceso', 'oscilando', 'queimado']),
  burnReason: z.enum(['depredacao_festa', 'falha_eletrica']).optional(),
  connectedEdgeIds: z.array(z.string()),
  lastUpdated: z.string(),
});

const EdgeRatingSummarySchema = z.object({
  averageRating: z.number().min(1).max(5),
  count: z.number().nonnegative(),
});

const IncidentReportSchema = z.object({
  id: z.string(),
  category: z.enum(['iluminacao', 'assedio', 'suspeito', 'manutencao', 'outro']),
  locationName: z.string().refine(isSafeText, 'Localização contém caracteres inválidos (<, >)'),
  locationNodeId: z.string().optional(),
  description: z.string().refine(isSafeText, 'Descrição contém caracteres inválidos (<, >)'),
  isConfidential: z.boolean(),
  createdAt: z.string(),
  status: z.enum(['pendente', 'em_analise', 'resolvido']),
  photoThumbnailUrl: SafePhotoThumbnailSchema.optional(),
  photoStoragePath: z.string().max(240).optional(),
  reportedAbuseCount: z.number().int().nonnegative().optional(),
});

const WomenSpaceStatusSchema = z.enum(['none', 'pending', 'verified', 'revoked']);

const GroupMemberSchema = z.object({
  id: z.string(),
  name: z.string().refine(isSafeText, 'Nome de integrante inválido'),
  initials: z.string().refine(isSafeText, 'Iniciais inválidas'),
  mascotVariant: z.enum(['blue', 'gold', 'pink']),
});

export const CompanionMatchSchema = z.object({
  id: z.string(),
  name: z.string().refine(isSafeText, 'Nome contém caracteres inválidos'),
  initials: z.string().refine(isSafeText, 'Iniciais contêm caracteres inválidos'),
  ufscAffiliation: z.string().refine(isSafeText, 'Vínculo contém caracteres inválidos'),
  isGovBrVerified: z.boolean(),
  originId: z.string(),
  destinationId: z.string(),
  departureTime: z.string(),
  currentStatus: z.enum(['aguardando', 'a_caminho', 'concluido']),
  isUserJoined: z.boolean().optional(),
  isGroup: z.boolean().optional(),
  groupTitle: z.string().refine(isSafeText, 'Título do grupo contém caracteres inválidos').optional(),
  members: z.array(GroupMemberSchema).optional(),
  womenOnly: z.boolean().optional(),
  meetingPoint: z
    .string()
    .max(100, 'Ponto de encontro excede 100 caracteres')
    .refine(isSafeText, 'Ponto de encontro contém caracteres inválidos')
    .optional(),
  maxSeats: z.number().int().min(2).max(12).optional(),
  ufscEmail: z.string().max(120).refine(isSafeText, 'E-mail contém caracteres inválidos').optional(),
  userId: z.string().max(100).optional(),
  creatorId: z.string().max(100).optional(),
  inviteToken: z.string().max(80).optional(),
  blockedMemberIds: z.array(z.string()).optional(),
  womenSpaceStatus: WomenSpaceStatusSchema.optional(),
});

export const WalkingGroupCreationSchema = z.object({
  title: z
    .string({ required_error: 'Nome do grupo é obrigatório' })
    .trim()
    .min(3, 'Nome do grupo deve ter ao menos 3 caracteres')
    .max(60, 'Nome do grupo excede 60 caracteres')
    .refine(isSafeText, 'Nome do grupo contém caracteres inválidos (<, >)'),
  originId: z.string().min(1),
  destinationId: z.string().min(1),
  departureTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM)'),
  memberIds: z.array(z.string()).min(1, 'Selecione ao menos 1 colega para o grupo'),
  meetingPoint: z
    .string()
    .trim()
    .max(80, 'Ponto de encontro excede 80 caracteres')
    .refine(isSafeText, 'Ponto de encontro contém caracteres inválidos (<, >)')
    .optional(),
  womenOnly: z.boolean().optional(),
  maxSeats: z.number().int().min(2).max(12).optional(),
});

const GovBrSessionSchema = z.object({
  name: z.string().refine(isSafeText, 'Nome contém caracteres inválidos'),
  cpfMasked: z.string().refine(isSafeText, 'CPF contém caracteres inválidos').optional(),
  affiliation: z.string().refine(isSafeText, 'Vínculo contém caracteres inválidos'),
  verifiedAt: z.string(),
  ufscEmail: z.string().max(120).refine(isSafeText, 'E-mail contém caracteres inválidos').optional(),
  userId: z.string().max(100).optional(),
  womenSpaceStatus: WomenSpaceStatusSchema.optional(),
  lgpdAcceptedAt: z.string().optional(),
  lgpdTermsVersion: z.string().max(30).optional(),
});

export const ScheduledDepartureSchema = z.object({
  time: z
    .string({ required_error: 'Horário de saída é obrigatório' })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato de horário inválido (use HH:MM)'),
  updatedAt: z.string(),
});

export const PersistedCampusStateSchema: z.ZodType<PersistedCampusState> = z
  .object({
    version: z.number().int().positive(),
    onboardingCompleted: z.boolean(),
    selectedBuildings: z.array(z.string()),
    timeSlot: z.string(),
    isNightMap: z.boolean(),
    darkMode: z.boolean().optional(),
    hapticsEnabled: z.boolean(),
    userSession: GovBrSessionSchema.nullable(),
    posts: z.array(LampPostSchema),
    edgeRatings: z.record(z.string(), EdgeRatingSummarySchema),
    reports: z.array(IncidentReportSchema),
    companionMatches: z.array(CompanionMatchSchema),
    chatMessages: z.record(
      z.string(),
      z.array(
        z.object({
          id: z.string(),
          senderId: z.string(),
          senderName: z.string().refine(isSafeText, 'Nome contém caracteres inválidos'),
          text: z.string().refine(isSafeText, 'Mensagem contém caracteres inválidos ou scripts (<, >, javascript:)'),
          timestamp: z.string(),
          isSystem: z.boolean().optional(),
          reactions: z.record(z.string(), z.array(z.string())).optional(),
        })
      )
    ),
    activeOriginId: z.string(),
    activeDestinationId: z.string(),
    routeMode: z.enum(['brightest', 'fastest']),
    scheduledDeparture: ScheduledDepartureSchema.optional(),
    blockedUserIds: z.array(z.string()).optional(),
    vouchedEmails: z.array(z.string()).optional(),
  })
  .refine(
    (data) => {
      // Prototype pollution defense: verify object does not contain prototype properties
      const keys = Object.getOwnPropertyNames(data);
      return !keys.includes('__proto__') && !keys.includes('constructor') && !keys.includes('prototype');
    },
    { message: 'Objeto de estado inválido ou corrompido' }
  );
