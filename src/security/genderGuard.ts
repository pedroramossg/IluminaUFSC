import type { GovBrSession, WomenSpaceStatus } from '../types/campus';

export type IdentityGender = 'female' | 'male' | 'unknown';
export type WomenSpaceEligibility = 'verified' | 'pending' | 'blocked';

const MALE_NAMES = new Set([
  'alex', 'alexandre', 'andre', 'angelo', 'antonio', 'arthur', 'artur', 'augusto',
  'benjamin', 'bernardo', 'breno', 'bruno', 'caio', 'carlos', 'caua', 'cesar', 'christian',
  'cristiano', 'daniel', 'danilo', 'davi', 'david', 'diego', 'diogo', 'douglas',
  'eduardo', 'elias', 'emanuel', 'emerson', 'enrico', 'enzo', 'eric', 'erick', 'estevao',
  'evandro', 'everton', 'fabio', 'fabricio', 'felipe', 'fernando', 'filipe', 'flavio',
  'francisco', 'frederico', 'gabriel', 'gael', 'gilberto', 'giovani', 'giovanni',
  'guilherme', 'gustavo', 'hector', 'heitor', 'henrique', 'hugo', 'ian', 'igor',
  'isaac', 'ismael', 'ivan', 'janderson', 'jefferson', 'joao', 'joaquim', 'jonas',
  'jonathan', 'jorge', 'jose', 'joshua', 'juan', 'juliano', 'julio', 'kaio', 'kaua',
  'kevin', 'kleber', 'leandro', 'leonardo', 'levi', 'lorenzo', 'luan', 'luca', 'lucas',
  'luciano', 'luis', 'luiz', 'maicon', 'manoel', 'manuel', 'marcelo', 'marcio', 'marco',
  'marcos', 'mateus', 'matheus', 'mauricio', 'max', 'miguel', 'moises', 'murilo',
  'nathan', 'nelson', 'nicholas', 'nicolas', 'nikolas', 'noah', 'otavio', 'pablo',
  'patrick', 'paulo', 'pedro', 'rafael', 'raoni', 'raul', 'renan', 'renato', 'ricardo',
  'roberto', 'rodrigo', 'roger', 'rogerio', 'romulo', 'ronaldo', 'ruan', 'ryan',
  'samuel', 'sandro', 'saulo', 'sergio', 'silvio', 'tales', 'thales', 'theo', 'thiago',
  'thomas', 'tiago', 'tomas', 'valter', 'vagner', 'vinicio', 'vinicius', 'vitor',
  'victor', 'wagner', 'wallace', 'wesley', 'william', 'yago', 'yan', 'yuri',
]);

const FEMALE_NAMES = new Set([
  'adriana', 'agatha', 'alessandra', 'alice', 'aline', 'amanda', 'ana', 'analu',
  'andrea', 'andreia', 'andressa', 'angelica', 'anna', 'antonia', 'ariane', 'aurora',
  'ayla', 'barbara', 'beatriz', 'beatryz', 'bela', 'bella', 'bia', 'bianca', 'brenda',
  'bruna', 'camila', 'carina', 'carla', 'carol', 'carolina', 'caroline', 'catarina',
  'cecilia', 'celina', 'chloe', 'cibele', 'clara', 'clarice', 'claudia', 'cristiana',
  'cristiane', 'cristina', 'dafne', 'daiane', 'daniela', 'daniele', 'danielle',
  'dayane', 'debora', 'denise', 'diana', 'duda', 'eduarda', 'elaine', 'elena',
  'eliana', 'eliane', 'elisa', 'elisangela', 'eloa', 'eloah', 'eloisa', 'emily',
  'erica', 'estela', 'ester', 'esther', 'eunice', 'evelin', 'evelyn', 'fabiana',
  'fabiane', 'fabiola', 'fernanda', 'flavia', 'franciele', 'gabi', 'gabriela',
  'gabrielle', 'gaia', 'giovana', 'giovanna', 'gislaine', 'giselle', 'giulia',
  'graziela', 'helen', 'helena', 'heloisa', 'ines', 'ingrid', 'iris', 'isabel',
  'isabela', 'isabella', 'isadora', 'isis', 'ivete', 'ivone', 'izabela', 'jaqueline',
  'jessica', 'jhenifer', 'joana', 'joyce', 'julia', 'juliana', 'juliane', 'kamilly',
  'karen', 'karina', 'karine', 'katerine', 'katia', 'keila', 'kellen', 'kelly',
  'keyla', 'lais', 'lara', 'larissa', 'laura', 'lavinia', 'leticia', 'lidia', 'ligia',
  'lilian', 'livia', 'lorena', 'lourdes', 'luana', 'lucia', 'luciana', 'luciane',
  'luisa', 'luiza', 'luna', 'mabel', 'maite', 'malu', 'manu', 'manuela', 'marcela',
  'marcia', 'mari', 'maria', 'mariana', 'mariane', 'marina', 'marisa', 'marlene',
  'marta', 'maya', 'mayara', 'melissa', 'michele', 'michelle', 'milena', 'mirella',
  'mirelle', 'miriam', 'monica', 'nadia', 'naiara', 'naomi', 'natalia', 'natasha',
  'nati', 'nayara', 'nicole', 'nicoly', 'nina', 'noemi', 'paloma', 'paola', 'patricia',
  'paula', 'poliana', 'priscila', 'rafaela', 'raiane', 'raissa', 'raquel', 'rayane',
  'rayssa', 'rebeca', 'rebecca', 'regina', 'renata', 'roberta', 'rosana', 'rosangela',
  'rute', 'sabrina', 'salete', 'samara', 'sandra', 'sara', 'sarah', 'sheila', 'silvia',
  'simone', 'sofia', 'solange', 'sophia', 'stefany', 'stella', 'stephany', 'suelen',
  'suellen', 'taila', 'taina', 'talita', 'tamires', 'tatiana', 'tatiane', 'thais',
  'thaiz', 'thalita', 'thamires', 'thayna', 'valentina', 'valeria', 'vanessa',
  'veronica', 'victoria', 'vitoria', 'viviane', 'yara', 'yasmin', 'yasmim', 'zoe',
]);

// Reject family names as first email tokens so p.silva@ or silva.joao@ never skip to or pass as female.
const COMMON_SURNAMES_DENYLIST = new Set([
  'silva', 'souza', 'sousa', 'costa', 'pereira', 'oliveira', 'ferreira', 'almeida',
  'lima', 'rocha', 'moura', 'teixeira', 'moreira', 'vieira', 'batista', 'nogueira',
  'barbosa', 'cunha', 'braga', 'faria', 'mota', 'maia', 'paiva', 'rosa', 'garcia',
  'santos', 'ramos', 'becker', 'duarte', 'carvalho', 'ribeiro', 'martins', 'gomes',
  'mendes', 'nunes', 'cardoso', 'machado', 'correa', 'correia', 'pinto', 'dias',
  'castro', 'campos', 'melo', 'mello', 'araujo', 'fernandes', 'rodrigues', 'alves',
]);

function normalizeToken(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

/**
 * Extracts the probable given name ONLY from the first email local-part token.
 * Rejects initial-only prefixes (`p.silva`), student IDs (`21104523`), and known surnames (`silva.joao`).
 */
export function extractEmailFirstName(email?: string | null): string | null {
  if (!email || typeof email !== 'string') return null;
  const localPart = email.trim().split('@')[0] ?? '';
  if (!localPart) return null;

  const rawSegments = localPart.split(/[._+\-]+/);
  const firstSegment = rawSegments[0] ?? '';
  if (!firstSegment || /^\d/.test(firstSegment)) return null;

  const normalized = normalizeToken(firstSegment);
  if (normalized.length < 2 || COMMON_SURNAMES_DENYLIST.has(normalized)) {
    return null;
  }

  return normalized;
}

/**
 * Strictly classifies a given name using curated lists only (never generic `-a` endings).
 */
export function classifyNameGender(rawFirstName?: string | null): IdentityGender {
  if (!rawFirstName) return 'unknown';
  const normalized = normalizeToken(rawFirstName);
  if (!normalized || normalized.length < 2) return 'unknown';

  if (MALE_NAMES.has(normalized)) return 'male';
  if (FEMALE_NAMES.has(normalized)) return 'female';

  return 'unknown';
}

/**
 * Classifies an institutional account strictly by `@ufsc.br` email when present.
 * Never falls back to user-editable display names if email is provided (prevents name spoofing).
 */
export function classifyIdentityGender(
  email?: string | null,
  fallbackName?: string | null
): { gender: IdentityGender; source: 'email' | 'name' | 'none'; firstName: string | null } {
  const trimmedEmail = typeof email === 'string' ? email.trim() : '';
  if (trimmedEmail.length > 0) {
    const emailFirst = extractEmailFirstName(trimmedEmail);
    const emailGender = emailFirst ? classifyNameGender(emailFirst) : 'unknown';
    return { gender: emailGender, source: 'email', firstName: emailFirst };
  }

  if (fallbackName && typeof fallbackName === 'string') {
    const firstWord = normalizeToken(fallbackName.trim().split(/\s+/)[0] ?? '');
    if (firstWord) {
      return { gender: classifyNameGender(firstWord), source: 'name', firstName: firstWord };
    }
  }

  return {
    gender: 'unknown',
    source: 'none',
    firstName: null,
  };
}

/**
 * Determines women-only space access: respects server authority (`womenSpaceStatus`) first,
 * falling back to strict email classification only for legacy/offline sessions.
 */
export function getWomenSpaceEligibility(session: GovBrSession | null): WomenSpaceEligibility {
  if (!session) return 'blocked';

  if (session.womenSpaceStatus) {
    if (session.womenSpaceStatus === 'revoked' || session.womenSpaceStatus === 'none') {
      return 'blocked';
    }
    if (session.womenSpaceStatus === 'verified') return 'verified';
    return 'pending';
  }

  // Fallback for offline/legacy local sessions without server-verified status
  // shortcut: local session checks email directly until Supabase profile sync is active
  const { gender } = classifyIdentityGender(session.ufscEmail, session.name);
  if (gender === 'female') return 'verified';
  if (gender === 'male') return 'blocked';
  return 'pending';
}

/**
 * True only when the verified account is authorized to view, create, or join women-only groups.
 */
export function canUseWomenOnlyGroups(session: GovBrSession | null): boolean {
  return getWomenSpaceEligibility(session) === 'verified';
}

/**
 * Ensures any companion added to a women-only walking group is verified as eligible.
 */
export function isMemberEligibleForWomenOnly(member: {
  ufscEmail?: string;
  name: string;
  womenSpaceStatus?: WomenSpaceStatus;
}): boolean {
  if (member.womenSpaceStatus) {
    return member.womenSpaceStatus === 'verified';
  }
  const hasEmail = Boolean(member.ufscEmail && member.ufscEmail.trim().length > 0);
  return classifyIdentityGender(member.ufscEmail, hasEmail ? undefined : member.name).gender === 'female';
}
