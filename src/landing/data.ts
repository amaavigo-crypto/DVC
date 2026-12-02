import { Eye, FileClock, GitBranch, History, Lightbulb, ClipboardCheck, ScrollText, Users } from 'lucide-react';
import type { ComponentType } from 'react';
import { useMemo } from 'react';
import { FAQ_COUNT } from '../../shared/landingContent';
import { useT } from './content';

export type IconType = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

export interface Card {
  icon: IconType;
  title: string;
  text: string;
}

/** Icons stay in code; all wording lives in shared/landingContent.ts and can be changed from the admin screen. */
const cardsFor = (t: (k: string) => string, prefix: string, icons: IconType[]): Card[] =>
  icons.map((icon, i) => ({ icon, title: t(`${prefix}.${i + 1}.title`), text: t(`${prefix}.${i + 1}.text`) }));

export function useWhyCards(): Card[] {
  const t = useT();
  return useMemo(() => cardsFor(t, 'home.why', [GitBranch, ClipboardCheck, Users, FileClock]), [t]);
}

export function useFeatureCards(): Card[] {
  const t = useT();
  return useMemo(() => cardsFor(t, 'features.card', [History, ClipboardCheck, Users, ScrollText, Lightbulb, Eye]), [t]);
}

export function useSecurityCards(): Card[] {
  const t = useT();
  return useMemo(() => cardsFor(t, 'security.point', [Users, ClipboardCheck, Eye, FileClock]), [t]);
}

export function useSteps(prefix: 'home.how' | 'how.step'): { title: string; text: string }[] {
  const t = useT();
  return useMemo(() => [1, 2, 3, 4].map((i) => ({ title: t(`${prefix}.${i}.title`), text: t(`${prefix}.${i}.text`) })), [t, prefix]);
}

export function useFaqs(): { q: string; a: string }[] {
  const t = useT();
  return useMemo(() => Array.from({ length: FAQ_COUNT }, (_, i) => ({ q: t(`faq.${i + 1}.q`), a: t(`faq.${i + 1}.a`) })), [t]);
}
