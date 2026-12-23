import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ExchangeService } from '../services/exchangeService';
import { ItemService } from '../services/itemService';
import { errorMessage, SWAP_FROZEN_MESSAGE } from '../services/apiClient';
import { ASSISTANCE_TYPES, assistanceLabel } from '../utils/labels';
import { ChatModal } from '../components/modals/ChatModal';
import { RateNeighborModal } from '../components/modals/RateNeighborModal';
import { ReturnReminderModal } from '../components/modals/ReturnReminderModal';
import type {
  AssistanceKind,
  MySwapsResponse,
  SwapRating,
  SwapSnapshot,
  SwapStatus,
} from '../types';
import { SWAP_STATUS_LABELS } from '../types';
import { SwapStageProgress } from '../components/swaps/SwapStageProgress';
import { Icon } from '../components/ui/Icon';
import { Notice } from '../components/ui/Notice';
import { Pill, type Tone } from '../components/ui/Pill';
import { SegmentedToggle } from '../components/ui/SegmentedToggle';
import { relativeTime } from '../utils/requests';

const inputClass = 'field';

const STATUS_VIEW: Record<SwapStatus, { tone: Tone; icon: string }> = {
  PENDING: { tone: 'urgent', icon: 'hourglass_top' },
  ACCEPTED: { tone: 'primary', icon: 'handshake' },
  ACTIVE: { tone: 'primary', icon: 'sync' },
  COMPLETED: { tone: 'primary', icon: 'verified' },
  CANCELLED: { tone: 'neutral', icon: 'block' },
};

/** Dashboard grouping of the server statuses, same as the mobile app. */
const BUCKETS: Array<{ id: string; label: string; statuses: SwapStatus[] }> = [
  {
    id: 'all',
    label: 'الكل',
    statuses: ['PENDING', 'ACCEPTED', 'ACTIVE', 'COMPLETED', 'CANCELLED'],
  },
  { id: 'active', label: 'نشطة', statuses: ['ACCEPTED', 'ACTIVE'] },
  { id: 'waiting', label: 'بانتظار', statuses: ['PENDING'] },
  { id: 'ended', label: 'منتهية', statuses: ['COMPLETED', 'CANCELLED'] },
];

/** Never offered during an open dispute (A48). */
const FROZEN_ACTIONS = new Set([
  'accept',
  'decline',
  'proposeTerms',
  'acknowledgeTerms',
  'withdraw',
  'handover',
  'fulfillment',
  'cancel',
]);

/** Only a loan has a step between the handover and completion. */
function needsReturn(swap: SwapSnapshot): boolean {
  return (
    (swap.terms ?? swap.proposedTerms)?.returnRequired === true ||
    swap.allowedActions.includes('fulfillment')
  );
}

/** Notice after the viewer confirms, given what the other side already did. */
function confirmedNotice(swap: SwapSnapshot, phase: 'handover' | 'fulfillment') {
  if (!swap.confirmationState[phase].includes(swap.counterpart.alias)) {
    return 'سُجّل تأكيدك. بانتظار تأكيد الطرف الآخر.';
  }
  return phase === 'handover' && needsReturn(swap)
    ? 'اكتمل التسليم من الطرفين. يبقى التبادل مفتوحاً حتى تأكيد الإرجاع.'
    : 'اكتمل التبادل. يمكنك الآن تقييم الطرف الآخر.';
}

/** The viewer's next step, read only from the server's status and actions. */
function nextStep(swap: SwapSnapshot): { text: string; mine: boolean } {
  const can = (action: string) => swap.allowedActions.includes(action);
  if (swap.caseHold) {
    return { text: 'موقوف بنزاع — بانتظار قرار المراجعة', mine: false };
  }
  if (can('proposeTerms') && !swap.terms) {
    return { text: 'الخطوة التالية: قدّم شروط التبادل', mine: true };
  }
  if (can('accept') && swap.proposedTerms) {
    return { text: 'الخطوة التالية: راجع الشروط المقترحة', mine: true };
  }
  if (can('acknowledgeTerms')) {
    return { text: 'الخطوة التالية: أقرّ تعديل الشروط', mine: true };
  }
  if (can('handover')) return { text: 'الخطوة التالية: أكّد التسليم', mine: true };
  if (can('fulfillment')) return { text: 'الخطوة التالية: أكّد الإرجاع', mine: true };
  switch (swap.status) {
    case 'PENDING':
      return { text: 'بانتظار الطرف الآخر', mine: false };
    case 'ACCEPTED':
    case 'ACTIVE':
      return { text: 'بانتظار تأكيد الطرف الآخر', mine: false };
    default:
      return { text: 'انتهى التبادل', mine: false };
  }
}

function TermFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="text-[13px] font-semibold text-ink">{value}</dd>
    </div>
  );
}

function dateText(value: string | null, fallback: string): string {
  return value ? new Date(value).toLocaleString('ar-SY') : fallback;
}

function isoOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function localDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    accept: 'قبول الشروط',
    decline: 'رفض',
    proposeTerms: 'اقتراح شروط',
    acknowledgeTerms: 'إقرار الشروط',
    withdraw: 'انسحاب',
    cancel: 'إلغاء التبادل',
    handover: 'تأكيد التسليم',
    fulfillment: 'تأكيد الإرجاع',
    reopen: 'إعادة فتح الطلب',
  };
  return labels[action] ?? action;
}

function aliasLabel(alias: string): string {
  return alias === 'requester' ? 'صاحب الطلب' : alias === 'helper' ? 'المساعد' : alias;
}

function RatingCard({
  title,
  rating,
  testId,
}: {
  title: string;
  rating: SwapRating;
  testId: string;
}) {
  return (
    <section data-testid={testId} className="rounded-2xl bg-low p-4">
      <h3 className="text-[13px] font-bold text-ink">{title}</h3>
      <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-2">
        <span aria-hidden="true" className="text-accent">
          {'★'.repeat(rating.rating)}
          {'☆'.repeat(5 - rating.rating)}
        </span>
        {rating.rating} من 5
      </p>
      {rating.comment && (
        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-ink [overflow-wrap:anywhere]">
          {rating.comment}
        </p>
      )}
    </section>
  );
}

function CounterpartDisclosure({
  swapId,
  allowedActions,
  onChanged,
}: {
  swapId: string;
  allowedActions: string[];
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!allowedActions.includes('readCounterpartDisclosures')) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-outline"
      >
        بيانات التواصل المصرّح بها
      </button>
      <ChatModal
        swapId={swapId}
        isOpen={open}
        onClose={() => setOpen(false)}
        onChanged={onChanged}
        canGrant={allowedActions.includes('grantConsent')}
        canRevoke={allowedActions.includes('revokeConsent')}
        canDisclose={allowedActions.includes('disclose')}
      />
    </>
  );
}

function SwapCard({
  swap,
  initiallyExpanded,
  onReload,
}: {
  swap: SwapSnapshot;
  initiallyExpanded: boolean;
  onReload: () => Promise<void>;
}) {
  const { ensureCsrf } = useAuth();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [termsOpen, setTermsOpen] = useState(false);
  const [chosenKind, setChosenKind] = useState<AssistanceKind>(
    swap.proposedTerms?.assistanceKind ?? 'LOAN',
  );
  // The requester decides the type (A46). Only a request that never stated
  // one still leaves the choice to the helper.
  const assistanceKind = swap.assistanceType ?? chosenKind;
  const [plannedStart, setPlannedStart] = useState(
    localDateTime(swap.proposedTerms?.plannedStartAt),
  );
  const [dueAt, setDueAt] = useState(
    localDateTime(swap.proposedTerms?.dueAt),
  );
  const [conditions, setConditions] = useState(
    swap.proposedTerms?.conditions ?? '',
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);

  useEffect(() => {
    if (initiallyExpanded) setExpanded(true);
  }, [initiallyExpanded]);

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      await action();
      await onReload();
      setNotice(success);
      setTermsOpen(false);
    } catch (err) {
      if (
        err instanceof Error &&
        !('isAxiosError' in err) &&
        err.message.startsWith('تعذر')
      ) {
        setError(err.message);
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const can = (action: string) =>
    swap.allowedActions.includes(action) &&
    !(swap.caseHold && FROZEN_ACTIONS.has(action));
  const dueLabel = swap.terms?.dueAt
    ? new Date(swap.terms.dueAt).toLocaleString('ar-SY')
    : null;

  const submitTerms = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!conditions.trim()) {
      setError('وصف الشروط مطلوب.');
      return;
    }
    if (assistanceKind === 'LOAN' && !dueAt) {
      setError('الإعارة تتطلب موعد إعادة.');
      return;
    }
    void run(
      'proposeTerms',
      () =>
        ExchangeService.proposeTerms(
          swap.id,
          {
            assistanceKind,
            returnRequired: assistanceKind === 'LOAN',
            plannedStartAt: isoOrNull(plannedStart),
            dueAt: assistanceKind === 'LOAN' ? isoOrNull(dueAt) : null,
            conditions: conditions.trim(),
          },
          swap.version,
        ),
      'أُرسل مقترح الشروط. الطرف الآخر هو من يقبل أو يرفض.',
    );
  };

  const reopen = async () => {
    setBusy('reopen');
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      // Only the requester's snapshot carries postId; reopen never guesses.
      if (!swap.postId) {
        throw new Error('تعذر تحديد الطلب الأصلي لهذا التبادل.');
      }
      await ItemService.reopenPost(swap.postId, swap.id);
      await onReload();
      setNotice('أُعيد فتح الطلب الأصلي بعد إغلاق التبادل.');
    } catch (err) {
      if (
        err instanceof Error &&
        !('isAxiosError' in err) &&
        err.message.startsWith('تعذر')
      ) {
        setError(err.message);
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const status = STATUS_VIEW[swap.status];
  const step = nextStep(swap);
  const currentTerms = swap.terms ?? swap.proposedTerms;

  return (
    <article
      data-testid="swap-card"
      data-swap-id={swap.id}
      data-swap-status={swap.status}
      className={`panel overflow-hidden ${expanded ? 'lg:col-span-2' : ''}`}
    >
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="block w-full rounded-[1.25rem] text-start -outline-offset-2"
        aria-expanded={expanded}
      >
        <span className="block space-y-3.5 p-4">
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 flex-wrap gap-1.5">
              <Pill tone={status.tone} icon={status.icon}>
                {SWAP_STATUS_LABELS[swap.status]}
              </Pill>
              {swap.caseHold && (
                <Pill tone="error" icon="pause_circle">
                  موقوف بنزاع
                </Pill>
              )}
              {swap.terms && swap.proposedTerms && (
                <Pill tone="urgent">تعديل شروط بانتظار الإقرار</Pill>
              )}
            </span>
            <span className="shrink-0 text-xs text-ink-2">
              {relativeTime(swap.updatedAt ?? swap.createdAt)}
            </span>
          </span>
          <span className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <Icon name="swap_horiz" />
            </span>
            <span className="min-w-0">
              <span className="line-clamp-2 text-base font-bold leading-7 text-ink [overflow-wrap:anywhere]">
                {swap.title ?? 'تبادل بلا عنوان'}
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-ink-2">
                الطرف الآخر: {aliasLabel(swap.counterpart.alias)} • دورك:{' '}
                {aliasLabel(swap.myRole)}
              </span>
              <span className="block text-xs leading-5 text-ink-2">
                {currentTerms
                  ? `${assistanceLabel(currentTerms.assistanceKind)} • النسخة ${currentTerms.version}`
                  : 'لم تُقترح شروط بعد'}
              </span>
            </span>
          </span>
          <SwapStageProgress status={swap.status} needsReturn={needsReturn(swap)} />
        </span>
        <span
          className={`flex items-center gap-2 border-t border-line/60 px-4 py-2.5 text-[13px] ${
            step.mine
              ? 'bg-primary-soft/55 font-bold text-primary-deep'
              : 'bg-low font-medium text-ink-2'
          }`}
        >
          <Icon
            name={
              step.mine
                ? 'touch_app'
                : swap.status === 'COMPLETED' || swap.status === 'CANCELLED'
                  ? 'flag'
                  : 'hourglass_empty'
            }
            className="text-lg leading-none"
          />
          <span className="flex-1">{step.text}</span>
          <Icon
            name={expanded ? 'expand_less' : 'expand_more'}
            className="text-xl leading-none"
          />
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-line/60 p-4 sm:p-5">
          {error && (
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          )}
          {notice && (
            <Notice role="status" icon="check_circle">
              {notice}
            </Notice>
          )}
          {swap.caseHold && (
            <Notice tone="error" icon="pause_circle">
              <span data-testid="swap-frozen">{SWAP_FROZEN_MESSAGE}</span>
            </Notice>
          )}

          {swap.terms && (
            <section className="rounded-2xl bg-low p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                <Icon name="description" className="text-xl leading-none text-primary" />
                الشروط المقبولة
              </h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <TermFact label="نوع المساعدة" value={assistanceLabel(swap.terms.assistanceKind)} />
                <TermFact
                  label="الإعادة"
                  value={swap.terms.returnRequired ? 'مطلوبة' : 'غير مطلوبة'}
                />
                <TermFact label="البداية" value={dateText(swap.terms.plannedStartAt, 'غير محددة')} />
                <TermFact label="موعد الإعادة" value={dueLabel ?? '—'} />
              </dl>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-ink-2 [overflow-wrap:anywhere]">
                {swap.terms.conditions}
              </p>
            </section>
          )}
          {swap.proposedTerms && (
            <section className="rounded-2xl border border-accent/40 bg-warn-soft p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-on-warn-soft">
                <Icon name="edit_note" className="text-xl leading-none" />
                {swap.terms ? 'تعديل مقترح على الشروط' : 'شروط مقترحة'} (نسخة{' '}
                {swap.proposedTerms.version}) من {aliasLabel(swap.proposedTerms.proposerAlias)}
              </h3>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <TermFact
                  label="نوع المساعدة"
                  value={assistanceLabel(swap.proposedTerms.assistanceKind)}
                />
                <TermFact
                  label="الإعادة"
                  value={swap.proposedTerms.returnRequired ? 'مطلوبة' : 'غير مطلوبة'}
                />
                <TermFact
                  label="البداية"
                  value={dateText(swap.proposedTerms.plannedStartAt, 'غير محددة')}
                />
                <TermFact label="موعد الإعادة" value={dateText(swap.proposedTerms.dueAt, '—')} />
              </dl>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-ink [overflow-wrap:anywhere]">
                {swap.proposedTerms.conditions}
              </p>
            </section>
          )}
          {!swap.terms && !swap.proposedTerms && (
            <Notice tone="neutral" icon="description">
              لا توجد شروط بعد. المساعد هو من يقترح الشروط أولاً، ولا يوجد قبول
              تلقائي.
            </Notice>
          )}

          <div className="grid gap-2 text-[13px] text-ink-2 sm:grid-cols-2">
            <p className="rounded-xl bg-low px-3.5 py-2.5">
              تأكيد التسليم:{' '}
              <strong className="text-ink">
                {swap.confirmationState.handover.length > 0
                  ? swap.confirmationState.handover.map(aliasLabel).join(' + ')
                  : 'لم يسجل بعد'}
              </strong>
            </p>
            {needsReturn(swap) && (
              <p className="rounded-xl bg-low px-3.5 py-2.5">
                تأكيد الإرجاع:{' '}
                <strong className="text-ink">
                  {swap.confirmationState.fulfillment.length > 0
                    ? swap.confirmationState.fulfillment.map(aliasLabel).join(' + ')
                    : 'لم يسجل بعد'}
                </strong>
              </p>
            )}
            <p className="px-1 text-xs leading-5 sm:col-span-2">
              {needsReturn(swap)
                ? 'بعد تأكيد التسليم من الطرفين تبقى الإعارة مفتوحة، وتكتمل عند تأكيد الإرجاع من الطرفين.'
                : 'يكتمل التبادل تلقائياً بمجرد تأكيد التسليم من الطرفين.'}
            </p>
          </div>

          {swap.status === 'COMPLETED' &&
            (swap.ratings?.received || swap.ratings?.given) && (
              <div className="grid gap-2 sm:grid-cols-2">
                {swap.ratings.received && (
                  <RatingCard
                    testId="rating-received"
                    title="تقييم الطرف الآخر لك"
                    rating={swap.ratings.received}
                  />
                )}
                {swap.ratings.given && (
                  <RatingCard
                    testId="rating-given"
                    title="تقييمك للطرف الآخر"
                    rating={swap.ratings.given}
                  />
                )}
              </div>
            )}

          <div className="flex flex-wrap gap-2">
            {swap.terms && dueLabel && !swap.caseHold && (
              <button
                type="button"
                onClick={() => setReminderOpen(true)}
                className="btn border-accent/50 bg-warn-soft text-on-warn-soft"
              >
                تذكير موعد الإعادة
              </button>
            )}
            {can('accept') && (
              <button
                type="button"
                disabled={busy !== null || !swap.proposedTerms}
                onClick={() =>
                  void run(
                    'accept',
                    () =>
                      ExchangeService.accept(
                        swap.id,
                        swap.proposedTerms!.version,
                        swap.version,
                      ),
                    'تم قبول الشروط. تبدأ مرحلة الإقرار ثم التسليم.',
                  )
                }
                className="btn btn-primary"
              >
                {busy === 'accept' ? 'جارٍ القبول…' : actionLabel('accept')}
              </button>
            )}
            {can('decline') && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  if (!window.confirm('رفض الشروط وإغلاق هذا التبادل؟')) return;
                  void run(
                    'decline',
                    () => ExchangeService.decline(swap.id, swap.version),
                    'تم رفض الشروط.',
                  );
                }}
                className="btn btn-danger"
              >
                رفض
              </button>
            )}
            {can('proposeTerms') && (
              <button
                type="button"
                onClick={() => setTermsOpen((value) => !value)}
                className="btn btn-neutral"
              >
                {actionLabel('proposeTerms')}
              </button>
            )}
            {can('acknowledgeTerms') &&
              (swap.proposedTerms || swap.terms) && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'acknowledge',
                    () =>
                      ExchangeService.acknowledge(
                        swap.id,
                        swap.proposedTerms?.version ?? swap.terms!.version,
                        swap.version,
                      ),
                    'تم تسجيل إقرارك على الشروط.',
                  )
                }
                className="btn btn-primary"
              >
                {busy === 'acknowledge' ? 'جارٍ الإقرار…' : actionLabel('acknowledgeTerms')}
              </button>
            )}
            {can('handover') && swap.terms && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'handover',
                    () =>
                      ExchangeService.handover(
                        swap.id,
                        swap.terms!.version,
                        swap.version,
                      ),
                    confirmedNotice(swap, 'handover'),
                  )
                }
                className="btn btn-primary"
              >
                {busy === 'handover' ? 'جارٍ التسجيل…' : actionLabel('handover')}
              </button>
            )}
            {can('fulfillment') && swap.terms && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'fulfillment',
                    () =>
                      ExchangeService.fulfillment(
                        swap.id,
                        swap.terms!.version,
                        swap.version,
                      ),
                    confirmedNotice(swap, 'fulfillment'),
                  )
                }
                className="btn btn-primary"
              >
                {busy === 'fulfillment' ? 'جارٍ التسجيل…' : actionLabel('fulfillment')}
              </button>
            )}
            {can('withdraw') && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  if (!window.confirm('الانسحاب من هذا التبادل؟')) return;
                  void run(
                    'withdraw',
                    () => ExchangeService.withdraw(swap.id, swap.version),
                    'تم الانسحاب.',
                  );
                }}
                className="btn btn-neutral"
              >
                انسحاب
              </button>
            )}
            {can('cancel') && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  if (!window.confirm('إلغاء هذا التبادل؟')) return;
                  void run(
                    'cancel',
                    () => ExchangeService.cancel(swap.id, swap.version),
                    'تم إلغاء التبادل.',
                  );
                }}
                className="btn btn-danger"
              >
                {actionLabel('cancel')}
              </button>
            )}
            {can('reopen') && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void reopen()}
                className="btn btn-outline"
              >
                {busy === 'reopen' ? 'جارٍ إعادة الفتح…' : actionLabel('reopen')}
              </button>
            )}
            {(swap.status === 'PENDING' ||
              swap.status === 'ACCEPTED' ||
              swap.status === 'ACTIVE') && (
              <CounterpartDisclosure
                swapId={swap.id}
                allowedActions={swap.allowedActions}
                onChanged={onReload}
              />
            )}
            {swap.openCaseId && (
              <button
                type="button"
                onClick={() => navigate(`/disputes/${swap.openCaseId}`)}
                className="btn btn-outline"
              >
                عرض النزاع المفتوح
              </button>
            )}
            {!swap.caseHold &&
              swap.status !== 'COMPLETED' &&
              swap.status !== 'CANCELLED' && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'dispute',
                    async () => {
                      const dispute = await ExchangeService.openDispute(swap.id);
                      navigate(`/disputes/${dispute.id}`);
                    },
                    'تم فتح القضية.',
                  )
                }
                className="btn btn-danger"
              >
                فتح قضية
              </button>
            )}
            {swap.status === 'COMPLETED' && !swap.ratings?.given && (
              <button
                type="button"
                onClick={() => setRatingOpen(true)}
                className="btn border-accent/50 bg-warn-soft text-on-warn-soft"
              >
                تقييم الطرف الآخر
              </button>
            )}
          </div>

          {termsOpen && can('proposeTerms') && (
            <form onSubmit={submitTerms} className="space-y-3 rounded-2xl border border-line p-4">
              <p className="text-sm font-bold text-ink">اقتراح شروط متبادلة</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {swap.assistanceType ? (
                  <div
                    data-testid="locked-assistance-type"
                    className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2"
                  >
                    نوع المساعدة
                    <span className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-low px-3.5 text-sm font-bold text-ink">
                      <Icon name="lock" className="text-lg leading-none text-ink-2" />
                      {assistanceLabel(swap.assistanceType)}
                    </span>
                    <span className="text-xs font-normal">حدده صاحب الطلب، ولا يمكن تغييره.</span>
                  </div>
                ) : (
                  <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2">
                    نوع المساعدة
                    <select
                      className={inputClass}
                      value={assistanceKind}
                      onChange={(event) => setChosenKind(event.target.value as AssistanceKind)}
                    >
                      {ASSISTANCE_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {assistanceLabel(type)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2">
                  البداية المخططة
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={plannedStart}
                    onChange={(event) => setPlannedStart(event.target.value)}
                  />
                </label>
                {assistanceKind === 'LOAN' && (
                  <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2">
                    موعد الإعادة (إلزامي للإعارة)
                    <input
                      type="datetime-local"
                      className={inputClass}
                      value={dueAt}
                      onChange={(event) => setDueAt(event.target.value)}
                      required
                    />
                  </label>
                )}
              </div>
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2">
                الشروط
                <textarea
                  className={`${inputClass} min-h-20`}
                  value={conditions}
                  onChange={(event) => setConditions(event.target.value)}
                  maxLength={4000}
                  required
                />
              </label>
              <button
                type="submit"
                disabled={busy !== null}
                className="btn btn-primary"
              >
                {busy === 'proposeTerms' ? 'جارٍ الإرسال…' : 'إرسال المقترح'}
              </button>
            </form>
          )}

          {swap.termsHistory.length > 1 && (
            <details className="rounded-2xl bg-low p-3 text-xs text-ink-2">
              <summary className="cursor-pointer font-bold text-ink-2">
                سجل الشروط ({swap.termsHistory.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {swap.termsHistory.map((term) => (
                  <li key={term.version}>
                    نسخة {term.version} · {aliasLabel(term.proposerAlias)} · {term.conditions}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <RateNeighborModal
        isOpen={ratingOpen}
        swapId={swap.id}
        counterpartAlias={aliasLabel(swap.counterpart.alias)}
        onClose={() => setRatingOpen(false)}
        onRated={onReload}
      />
      <ReturnReminderModal
        isOpen={reminderOpen}
        swap={swap}
        onClose={() => setReminderOpen(false)}
      />
    </article>
  );
}

export function MySwapsView() {
  const { currentUser, selectedNeighborhood, refreshStats } = useAuth();
  const [searchParams] = useSearchParams();
  const focusedId = searchParams.get('swap');
  const [data, setData] = useState<MySwapsResponse>({
    asBorrower: [],
    asLender: [],
  });
  const [tab, setTab] = useState<'requester' | 'helper'>('requester');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [bucketId, setBucketId] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await ExchangeService.mySwaps();
      setData(rows);
      // The header shows the account's own score and completed exchanges.
      void refreshStats();
      if (focusedId) {
        if (rows.asBorrower.some((row) => row.id === focusedId)) setTab('requester');
        else if (rows.asLender.some((row) => row.id === focusedId)) setTab('helper');
      }
    } catch (err) {
      setData({ asBorrower: [], asLender: [] });
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [focusedId, refreshStats]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const roleSwaps = tab === 'requester' ? data.asBorrower : data.asLender;
  const bucket = BUCKETS.find((row) => row.id === bucketId) ?? BUCKETS[0];
  const list = roleSwaps.filter((row) => bucket.statuses.includes(row.status));
  const homeName =
    currentUser?.neighborhood ?? selectedNeighborhood?.name ?? 'حي غير محدد';

  return (
    <div className="space-y-5">
      <section className="panel relative overflow-hidden p-4 sm:p-5">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-14 bg-primary/8" />
        <div className="relative flex flex-wrap items-center gap-x-6 gap-y-4">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
            <span className="relative shrink-0">
              <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 border-card bg-primary-soft text-primary-deep">
                {currentUser?.avatar ? (
                  <img src={currentUser.avatar} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Icon name="person" className="text-3xl leading-none" />
                )}
              </span>
              {currentUser?.phoneVerified && (
                <span
                  title="هاتف موثّق"
                  className="absolute -bottom-0.5 -end-0.5 flex h-5.5 w-5.5 items-center justify-center rounded-full border-2 border-card bg-primary-fill text-white"
                >
                  <Icon name="verified" className="fill text-xs leading-none" />
                </span>
              )}
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold leading-7 text-ink">تبادلاتي</h1>
              <p className="truncate text-[13px] text-ink-2">
                {currentUser?.name} • {homeName}
              </p>
            </div>
          </div>
          <dl className="grid flex-1 basis-72 grid-cols-2 gap-2">
            <div className="flex flex-col-reverse rounded-xl border border-line/60 bg-low px-3 py-2.5">
              <dt className="mt-0.5 text-xs text-ink-2">التقييم الموثّق</dt>
              <dd className="flex items-center gap-1 text-sm font-bold text-primary-deep">
                <Icon name="star" className="fill text-base leading-none text-gold" />
                {currentUser && currentUser.ratingCount > 0 && currentUser.ratingAverage !== null
                  ? `${currentUser.ratingAverage.toFixed(1)} من 5`
                  : 'لا تقييمات بعد'}
              </dd>
            </div>
            <div className="flex flex-col-reverse rounded-xl border border-line/60 bg-low px-3 py-2.5">
              <dt className="mt-0.5 text-xs text-ink-2">مساعدات مكتملة</dt>
              <dd className="flex items-center gap-1 text-sm font-bold text-primary-deep">
                <Icon name="task_alt" className="text-base leading-none text-primary" />
                {currentUser?.completedHelpCount ?? 0}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <SegmentedToggle
        label="دوري في التبادلات"
        value={tab}
        onChange={(next) => {
          setTab(next);
          setBucketId('all');
        }}
        segments={[
          {
            value: 'requester',
            label: `طلباتي (${data.asBorrower.length})`,
            icon: 'inbox',
          },
          {
            value: 'helper',
            label: `أساعد فيها (${data.asLender.length})`,
            icon: 'volunteer_activism',
          },
        ]}
      />

      <div className="flex items-center gap-2">
        <div
          role="group"
          aria-label="حالة التبادل"
          className="hide-scrollbar -mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-1"
        >
          {BUCKETS.map((row) => {
            const selected = row.id === bucketId;
            const count = roleSwaps.filter((swap) =>
              row.statuses.includes(swap.status),
            ).length;
            return (
              <button
                key={row.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setBucketId(row.id)}
                className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[13px] ${
                  selected
                    ? 'border-primary-fill bg-primary-fill font-bold text-white'
                    : 'border-line bg-card font-medium text-ink-2 hover:border-primary'
                }`}
              >
                {row.label} {count}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setVersion((value) => value + 1)}
          aria-label="تحديث التبادلات"
          title="تحديث"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-high"
        >
          <Icon name="refresh" />
        </button>
      </div>

      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}

      {loading && roleSwaps.length === 0 && (
        <div className="grid gap-3 lg:grid-cols-2" aria-hidden="true">
          {[0, 1].map((row) => (
            <div key={row} className="h-52 animate-pulse rounded-2xl bg-high" />
          ))}
        </div>
      )}

      {!loading && !error && list.length === 0 && (
        <div className="flex flex-col items-center px-6 py-8 text-center">
          <span className="flex h-18 w-18 items-center justify-center rounded-full bg-primary-soft/60 text-primary-deep">
            <Icon name="handshake" className="text-4xl leading-none" />
          </span>
          <p className="mt-3.5 max-w-sm text-sm leading-6 text-ink-2">
            {roleSwaps.length > 0
              ? `لا توجد تبادلات في تصنيف «${bucket.label}».`
              : tab === 'helper'
                ? 'لم تتقدم لمساعدة أي طلب بعد. افتح طلباً من الرئيسية وقدّم مساعدتك.'
                : 'لا توجد طلبات مساعدة لك بعد. أنشئ طلباً من الرئيسية ثم تابع من يقدم المساعدة.'}
          </p>
        </div>
      )}

      <div className="grid items-start gap-3 lg:grid-cols-2">
        {list.map((swap) => (
          <SwapCard
            key={swap.id}
            swap={swap}
            initiallyExpanded={swap.id === focusedId}
            onReload={load}
          />
        ))}
      </div>

      {!loading && focusedId && !roleSwaps.some((row) => row.id === focusedId) && (
        <p className="rounded-2xl bg-warn-soft p-3 text-sm text-on-warn-soft">
          التبادل المفتوح من الإشعار قد يكون في تبويب آخر أو لم يعد متاحاً
          بصلاحيتك الحالية.
        </p>
      )}
    </div>
  );
}
