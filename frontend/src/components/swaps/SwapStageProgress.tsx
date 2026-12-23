import type { SwapStatus } from '../../types';
import { Icon } from '../ui/Icon';

const STAGES = ['الشروط', 'التسليم', 'مكتمل'];
/** A loan stays open after the handover until it is returned. */
const LOAN_STAGES = ['الشروط', 'التسليم', 'الإرجاع', 'مكتمل'];
const CURRENT: Record<SwapStatus, number> = {
  PENDING: 0,
  ACCEPTED: 1,
  ACTIVE: 2,
  COMPLETED: LOAN_STAGES.length,
  CANCELLED: -1,
};

/** Read-only stage strip; the status pill carries the same fact in text. */
export function SwapStageProgress({
  status,
  needsReturn,
}: {
  status: SwapStatus;
  needsReturn: boolean;
}) {
  const stages = needsReturn ? LOAN_STAGES : STAGES;
  const current = CURRENT[status];
  return (
    <span aria-hidden="true" className="flex">
      {stages.map((label, index) => {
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
                className={`h-0.5 flex-1 ${index === stages.length - 1 ? '' : index < current ? 'bg-primary' : 'bg-line'}`}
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
