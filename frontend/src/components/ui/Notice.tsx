import type { ReactNode } from 'react';
import { Icon } from './Icon';

type NoticeTone = 'info' | 'warning' | 'error' | 'neutral';

const TONES: Record<NoticeTone, { box: string; icon: string }> = {
  info: { box: 'bg-primary-soft/60 text-ink', icon: 'info' },
  warning: { box: 'bg-warn-soft text-on-warn-soft', icon: 'warning' },
  error: { box: 'bg-error-soft text-on-error-soft', icon: 'error' },
  neutral: { box: 'bg-low text-ink-2', icon: 'shield' },
};

/** Inline message strip. Pass `role` for live messages (alert / status). */
export function Notice({
  tone = 'info',
  icon,
  role,
  className = '',
  children,
}: {
  tone?: NoticeTone;
  icon?: string;
  role?: 'alert' | 'status';
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      className={`flex items-start gap-2 rounded-xl px-3.5 py-3 text-sm leading-6 ${TONES[tone].box} ${className}`}
    >
      <Icon name={icon ?? TONES[tone].icon} className="mt-0.5 shrink-0 text-lg leading-none" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
