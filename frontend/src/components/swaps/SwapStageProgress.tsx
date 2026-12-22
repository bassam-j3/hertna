import type { SwapStatus } from '../../types';
import { Icon } from '../ui/Icon';

const STAGES = ['الشروط', 'التسليم', 'التنفيذ', 'الإنجاز'];
const CURRENT: Record<SwapStatus, number> = {
  PENDING: 0,
  ACCEPTED: 1,
  ACTIVE: 2,
  COMPLETED: 4,
  CANCELLED: -1,
};

/** Read-only four-stage strip; the status pill carries the same fact in text. */
export function SwapStageProgress({ status }: { status: SwapStatus }) {
  const current = CURRENT[status];
  return (
    <span aria-hidden="true" className="flex">
      {STAGES.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <span key={label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="flex w-full items-center">
              <span
                className={`h-0.5 flex-1 ${index === 0 ? '' : index <= current ? 'bg-primary' : 'bg-line'}`}
              />
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold leading-none ${
                  done
                    ? 'bg-primary-fill text-white'
                    : active
                      ? 'border-2 border-primary bg-primary-soft text-primary-deep'
                      : 'border border-line bg-low text-ink-2'
                }`}
              >
                {done ? <Icon name="check" className="text-sm leading-none" /> : index + 1}
              </span>
              <span
                className={`h-0.5 flex-1 ${index === STAGES.length - 1 ? '' : index < current ? 'bg-primary' : 'bg-line'}`}
              />
            </span>
            <span
              className={`text-[11px] ${active ? 'font-bold text-ink' : 'font-medium text-ink-2'}`}
            >
              {label}
            </span>
          </span>
        );
      })}
    </span>
  );
}
