import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** Same tones as the mobile app's HaretnaPill. */
export type Tone = 'primary' | 'neutral' | 'urgent' | 'error' | 'gold';

const TONES: Record<Tone, string> = {
  primary: 'bg-primary-soft text-primary-deep',
  neutral: 'bg-high text-ink-2',
  urgent: 'bg-warn-soft text-on-warn-soft',
  error: 'bg-error-soft text-on-error-soft',
  gold: 'bg-gold/20 text-ink',
};

export function Pill({
  tone = 'primary',
  icon,
  children,
}: {
  tone?: Tone;
  icon?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[tone]}`}
    >
      {icon && <Icon name={icon} className="text-[14px] leading-none" />}
      <span className="truncate">{children}</span>
    </span>
  );
}
