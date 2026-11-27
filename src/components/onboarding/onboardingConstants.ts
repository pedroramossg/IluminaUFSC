import React, { useEffect, useState } from 'react';
import { motion, useIsPresent, type Transition, type Variants } from 'motion/react';
import type { StateId } from '../../mascot/bloub/states';
import type { WomenSpaceStatus } from '../../types/campus';
import { getWomenSpaceEligibility } from '../../security/genderGuard';

export type OnboardingStep = 1 | 2 | 3 | 4 | 5;

export interface UfscBuildingOption {
  id: string;
  label: string;
  shortName: string;
  name: string;
}

export interface StepSlideProps {
  direction: number;
  variants: Variants;
  transition: Transition;
  children: React.ReactNode;
}

export const STEPS: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];

export const APPLE_EASE = [0.23, 1, 0.32, 1] as const;

export const UFSC_OPTIONS: UfscBuildingOption[] = [
  { id: 'bu', label: 'BU', shortName: 'BU', name: 'Biblioteca Central' },
  { id: 'ru', label: 'RU', shortName: 'RU', name: 'Restaurante Universitário' },
  { id: 'eps', label: 'CTC / EPS', shortName: 'CTC / EPS', name: 'Centro Tecnológico (CTC / EPS)' },
  { id: 'cce', label: 'CCE', shortName: 'CCE', name: 'Centro de Comunicação e Expressão' },
  { id: 'cse', label: 'CSE', shortName: 'CSE', name: 'Centro Socioeconômico' },
  { id: 'ccj', label: 'CCJ', shortName: 'CCJ', name: 'Centro de Ciências Jurídicas' },
  { id: 'cfh', label: 'CFH', shortName: 'CFH', name: 'Centro de Filosofia e Ciências Humanas' },
  { id: 'cfm', label: 'CFM', shortName: 'CFM', name: 'CFM — Química, Física e Matemática' },
  { id: 'eqa_tunel', label: 'Túnel EQA', shortName: 'Túnel EQA', name: 'Túnel do EQA' },
  { id: 'cds', label: 'CDS', shortName: 'CDS', name: 'Centro de Desportos' },
  { id: 'dce', label: 'DCE', shortName: 'DCE', name: 'DCE Luiz Travassos' },
  { id: 'elase', label: 'Elase', shortName: 'Elase', name: 'Saída pela Elase' },
  { id: 'cultura', label: 'Cultura', shortName: 'Cultura', name: 'Centro de Cultura e Eventos' },
  { id: 'certi', label: 'CERTI', shortName: 'CERTI', name: 'Fundação CERTI' },
  { id: 'hu', label: 'HU', shortName: 'HU', name: 'Hospital Universitário' },
  { id: 'reitoria', label: 'Reitoria', shortName: 'Reitoria', name: 'Gabinete da Reitoria' },
  { id: 'bosque', label: 'Bosque', shortName: 'Bosque', name: 'Bosque e Planetário' },
  { id: 'aplicacao', label: 'Aplicação', shortName: 'Aplicação', name: 'Colégio de Aplicação' },
];

export const TIME_SLOTS = ['17h–19h', '19h–21h', '21h–23h'];

export const HERO_DROPLET_STATES: StateId[] = [
  'orbit',
  'play',
  'wink',
  'comet',
  'egg',
  'hexagon',
  'idle',
];

/**
 * Animated slide wrapper that disables pointer/keyboard focus on exiting onboarding steps.
 */
export const StepSlide = React.forwardRef<HTMLDivElement, StepSlideProps>(
  ({ direction, variants, transition, children }, ref) => {
    const isPresent = useIsPresent();
    return React.createElement(
      motion.div,
      {
        ref,
        custom: direction,
        variants,
        initial: 'enter',
        animate: 'center',
        exit: 'exit',
        transition,
        'aria-hidden': !isPresent,
        inert: !isPresent || undefined,
        className: !isPresent ? 'pointer-events-none select-none' : undefined,
      },
      children
    );
  }
);
StepSlide.displayName = 'StepSlide';

/**
 * Smooth ease-out count-up for numeric metrics while keeping DOM labels immediately mounted.
 */
export function useCountUp(target: number, active: boolean, reducedMotion: boolean): number {
  const [value, setValue] = useState<number>(target);

  useEffect(() => {
    if (
      !active ||
      reducedMotion ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      setValue(target);
      return;
    }

    const startValue = Math.max(0, Math.round(target * 0.45));
    const duration = 420;
    let startTime: number | null = null;
    let rafId = 0;

    setValue(startValue);

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(startValue + (target - startValue) * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, active, reducedMotion]);

  return value;
}

/**
 * Resolves women-only space access status from server confirmation or local @ufsc.br fallback.
 */
export function resolveWomenSpaceStatus(
  email: string,
  name: string,
  serverStatus?: WomenSpaceStatus
): WomenSpaceStatus {
  if (serverStatus) return serverStatus;
  const eligibility = getWomenSpaceEligibility({
    name,
    affiliation: 'UFSC',
    ufscEmail: email,
    verifiedAt: '',
  });
  if (eligibility === 'verified') return 'verified';
  if (eligibility === 'pending') return 'pending';
  return 'none';
}
