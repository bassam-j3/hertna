import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/** Open dialogs, innermost last: only that one answers the keyboard. */
const openPanels: Array<HTMLDivElement | null> = [];

interface ModalProps {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  /** Tailwind max-width class of the panel. */
  width?: string;
  /** Pinned action area under the scrolling body. */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Shared dialog: a bottom sheet on phones and a centred card from `sm` up
 * (Stitch v2 "Add Item / Request"). Closes on Escape or a backdrop click,
 * keeps Tab inside, and returns focus to the opener.
 */
export function Modal({
  title,
  description,
  onClose,
  width = 'sm:max-w-xl',
  footer,
  children,
}: ModalProps) {
  const headingId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const own = panel.current;
    own?.focus();
    openPanels.push(own);

    const onKeyDown = (event: KeyboardEvent) => {
      const root = panel.current;
      if (!root || openPanels.at(-1) !== root) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (item) => item.offsetParent !== null,
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!root.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (active === first || active === root)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openPanels.splice(openPanels.lastIndexOf(own), 1);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      <div aria-hidden="true" className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-line/60 bg-card text-ink shadow-2xl outline-none sm:max-h-[90dvh] sm:rounded-3xl ${width}`}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1.5 w-12 shrink-0 rounded-full bg-field-line/50 sm:hidden"
        />
        <div className="flex items-start justify-between gap-3 border-b border-line/70 px-5 py-3.5">
          <div className="min-w-0">
            <h2 id={headingId} className="text-lg font-bold leading-8 text-primary-deep">
              {title}
            </h2>
            {description && (
              <p className="text-xs leading-5 text-ink-2">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-high"
            aria-label="إغلاق"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="border-t border-line/70 bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
