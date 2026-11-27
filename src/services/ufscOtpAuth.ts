import type { User } from '@supabase/supabase-js';
import { z } from 'zod';
import { UfscEmailSchema } from '../security/schemas';
import type { WomenSpaceStatus } from '../types/campus';
import { IS_DEMO_ALLOWED, isDemoModeAllowed } from '../utils/envFlags';
import { getSupabaseClient } from './supabaseClient';

export const OTP_CODE_LENGTH = 6;
export const DEMO_UFSC_EMAIL = 'mariana.silva@grad.ufsc.br';
export const DEMO_OTP_CODE = '573914';

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
const UNAVAILABLE_AUTH_ERROR =
  'Autenticação institucional indisponível no momento. Configure o servidor de verificação @ufsc.br.';

const WomenSpaceStatusSchema = z.enum(['none', 'pending', 'verified', 'revoked']);

export interface OtpChallenge {
  email: string;
  maskedEmail: string;
  mode: 'supabase' | 'sandbox';
  expiresAt: number;
  devCodeHint?: string;
}

export interface OtpVerifyResult {
  verified: true;
  mode: 'supabase' | 'sandbox';
  email: string;
  userId?: string;
  accessToken?: string;
  refreshToken?: string;
  womenSpaceStatus?: WomenSpaceStatus;
}

interface SandboxChallengeRecord {
  email: string;
  code: string;
  expiresAt: number;
  attempts: number;
}

const sandboxChallenges = new Map<string, SandboxChallengeRecord>();

function canUseSandboxOtp(): boolean {
  return IS_DEMO_ALLOWED && isDemoModeAllowed();
}

/**
 * Masks an email address for UI confirmation while keeping institutional domain legible.
 */
export function maskEmail(email: string): string {
  const [local = '', domain = 'ufsc.br'] = email.trim().toLowerCase().split('@');
  if (local.length <= 2) {
    return `${local.slice(0, 1)}***@${domain}`;
  }
  return `${local.slice(0, 3)}***@${domain}`;
}

function generateSecureOtpCode(email: string): string {
  if (email === DEMO_UFSC_EMAIL) {
    return DEMO_OTP_CODE;
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const num = 100000 + (bytes[0] % 900000);
    return String(num);
  }

  return DEMO_OTP_CODE;
}

/**
 * Clears in-memory sandbox OTP challenges (used in unit tests).
 */
export function clearOtpChallenges(): void {
  sandboxChallenges.clear();
}

/**
 * Dispatches a 6-digit verification OTP to a validated `@ufsc.br` email address.
 * Uses real Supabase Auth when configured; sandbox fallback is strictly disabled in production.
 */
export async function sendUfscOtpCode(rawEmail: string): Promise<OtpChallenge> {
  const email = UfscEmailSchema.parse(rawEmail);
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  const supabase = getSupabaseClient();

  if (supabase) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
      },
    });

    if (error) {
      throw new Error('Não foi possível enviar o código pelo servidor. Tente novamente em instantes.');
    }

    return {
      email,
      maskedEmail: maskEmail(email),
      mode: 'supabase',
      expiresAt,
    };
  }

  if (!canUseSandboxOtp()) {
    throw new Error(UNAVAILABLE_AUTH_ERROR);
  }

  // shortcut: modo sandbox gera código local 6 dígitos apenas quando IS_DEMO_ALLOWED=true (test/dev), remover se dev usar Supabase local
  const code = generateSecureOtpCode(email);
  sandboxChallenges.set(email, {
    email,
    code,
    expiresAt,
    attempts: 0,
  });

  return {
    email,
    maskedEmail: maskEmail(email),
    mode: 'sandbox',
    expiresAt,
    devCodeHint: code,
  };
}

/**
 * Verifies a 6-digit OTP code against Supabase Auth (preserving JWT/userId) or local sandbox.
 */
export async function verifyUfscOtpCode(
  rawEmail: string,
  rawCode: string
): Promise<OtpVerifyResult> {
  const email = UfscEmailSchema.parse(rawEmail);
  const code = rawCode.replace(/\D/g, '').slice(0, OTP_CODE_LENGTH);

  if (code.length !== OTP_CODE_LENGTH) {
    throw new Error(`Digite os ${OTP_CODE_LENGTH} dígitos do código enviado para o seu e-mail UFSC.`);
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token: code,
      type: 'email',
    });

    if (error) {
      throw new Error('Código inválido ou expirado. Confira seu e-mail UFSC ou solicite um novo.');
    }

    const userId = data.user?.id;
    const accessToken = data.session?.access_token;
    const refreshToken = data.session?.refresh_token;

    if (!userId || !accessToken) {
      throw new Error('Sessão institucional não retornada pelo servidor. Solicite um novo código.');
    }

    let womenSpaceStatus: WomenSpaceStatus | undefined;
    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('women_space_status')
        .eq('id', userId)
        .maybeSingle();
      const parsedStatus = WomenSpaceStatusSchema.safeParse(profile?.women_space_status);
      if (parsedStatus.success) {
        womenSpaceStatus = parsedStatus.data;
      }
    } catch {
      // Perfil pode ainda não existir no primeiro acesso antes do upsertUserProfile
    }

    return {
      verified: true,
      mode: 'supabase',
      email,
      userId,
      accessToken,
      refreshToken,
      ...(womenSpaceStatus ? { womenSpaceStatus } : {}),
    };
  }

  if (!canUseSandboxOtp()) {
    throw new Error(UNAVAILABLE_AUTH_ERROR);
  }

  const record = sandboxChallenges.get(email);
  if (!record) {
    throw new Error('Código expirado. Toque em "Reenviar código" para gerar um novo.');
  }

  if (Date.now() > record.expiresAt) {
    sandboxChallenges.delete(email);
    throw new Error('Este código expirou. Toque em "Reenviar código".');
  }

  if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
    sandboxChallenges.delete(email);
    throw new Error('Muitas tentativas incorretas. Solicite um novo código.');
  }

  if (code !== record.code) {
    record.attempts += 1;
    throw new Error(`Código incorreto. Confira os ${OTP_CODE_LENGTH} dígitos e tente novamente.`);
  }

  sandboxChallenges.delete(email);
  return { verified: true, mode: 'sandbox', email };
}

/**
 * Signs out the active Supabase Auth session if configured.
 */
export async function signOutUfscAuth(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error('Não foi possível encerrar a sessão institucional com segurança.');
  }
}

/**
 * Returns the currently authenticated Supabase user from the persisted JWT session, or `null`.
 */
export async function getCurrentSupabaseUser(): Promise<User | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

