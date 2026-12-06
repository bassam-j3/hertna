import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ExchangeService } from '../services/exchangeService';
import { ItemService, findOwnRequestForReopen } from '../services/itemService';
import { errorMessage } from '../services/apiClient';
import { assistanceLabel } from '../utils/labels';
import { ChatModal } from '../components/modals/ChatModal';
import { RateNeighborModal } from '../components/modals/RateNeighborModal';
import { ReturnReminderModal } from '../components/modals/ReturnReminderModal';
import type {
  AssistanceKind,
  MySwapsResponse,
  SwapSnapshot,
} from '../types';
import { SWAP_STATUS_LABELS } from '../types';

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';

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
    fulfillment: 'تأكيد الإتمام',
    reopen: 'إعادة فتح الطلب',
  };
  return labels[action] ?? action;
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
        className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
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
  currentUserId,
  selectedNeighborhoodId,
  onReload,
}: {
  swap: SwapSnapshot;
  initiallyExpanded: boolean;
  currentUserId: string;
  selectedNeighborhoodId: string;
  onReload: () => Promise<void>;
}) {
  const { ensureCsrf } = useAuth();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [termsOpen, setTermsOpen] = useState(false);
  const [assistanceKind, setAssistanceKind] = useState<AssistanceKind>(
    swap.proposedTerms?.assistanceKind ?? 'LOAN',
  );
  const [returnRequired, setReturnRequired] = useState(
    swap.proposedTerms?.returnRequired ?? true,
  );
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

  useEffect(() => {
    if (assistanceKind === 'LOAN' && !returnRequired) setReturnRequired(true);
    if (assistanceKind !== 'LOAN' && returnRequired) setReturnRequired(false);
    if (assistanceKind !== 'LOAN' && dueAt) setDueAt('');
  }, [assistanceKind, returnRequired, dueAt]);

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

  const can = (action: string) => swap.allowedActions.includes(action);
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
      setError('الاستعارة تتطلب موعد إعادة.');
      return;
    }
    if (assistanceKind !== 'LOAN' && dueAt) {
      setError('الشروط غير الاستعارية لا تحمل موعد إعادة.');
      return;
    }
    void run(
      'proposeTerms',
      () =>
        ExchangeService.proposeTerms(
          swap.id,
          {
            assistanceKind,
            returnRequired,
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
      if (!swap.title) {
        throw new Error('تعذر العثور على عنوان الطلب الأصلي بأمان.');
      }
      const ownPost = await findOwnRequestForReopen(
        swap.title,
        currentUserId,
        selectedNeighborhoodId || undefined,
      );
      if (!ownPost) {
        throw new Error(
          'تعذر مطابقة الطلب الأصلي ضمن طلباتك الحالية. لم نرسل إعادة فتح عشوائية.',
        );
      }
      await ItemService.reopenPost(ownPost.id, swap.id);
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

  const statusTone =
    swap.status === 'COMPLETED'
      ? 'bg-emerald-100 text-emerald-900'
      : swap.status === 'CANCELLED'
        ? 'bg-stone-200 text-stone-600'
        : swap.status === 'PENDING'
          ? 'bg-amber-100 text-amber-900'
          : 'bg-sky-100 text-sky-900';

  return (
    <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-start justify-between gap-3 text-right"
        aria-expanded={expanded}
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${statusTone}`}>
              {SWAP_STATUS_LABELS[swap.status]}
            </span>
            <span className="rounded-full bg-stone-100 px-3 py-1 text-[11px] text-stone-500">
              نسخة {swap.version}
            </span>
            {swap.caseHold && (
              <span className="rounded-full bg-rose-100 px-3 py-1 text-[11px] font-bold text-rose-800">
                موقوف بقضية
              </span>
            )}
          </span>
          <span className="mt-2 block truncate text-base font-bold text-stone-900">
            {swap.title ?? 'تبادل بلا عنوان'}
          </span>
          <span className="mt-1 block text-xs text-stone-500">
            دورك: {swap.myRole === 'requester' ? 'طالب المساعدة' : 'مقدّم المساعدة'}
            {' · '}
            الطرف الآخر: {swap.counterpart.alias === 'requester' ? 'الطالب' : 'المساعد'}
          </span>
        </span>
        <span className="material-symbols-outlined shrink-0 text-stone-400">
          {expanded ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {expanded && (
        <div className="mt-4 space-y-4 border-t border-stone-100 pt-4">
          {error && (
            <div role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              {notice}
            </div>
          )}
          {swap.caseHold && (
            <div className="rounded-2xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-900">
              التبادل موقوف بسبب قضية مفتوحة. بعض الإجراءات محجوبة حتى انتهاء
              المراجعة؛ لا يمكن تجاوز الوقف من الواجهة.
            </div>
          )}

          {swap.terms ? (
            <div className="rounded-2xl bg-stone-50 p-3 text-sm">
              <p className="mb-2 font-bold text-stone-800">الشروط المقبولة</p>
              <div className="grid gap-1.5 text-xs text-stone-600 sm:grid-cols-2">
                <p>النوع: {assistanceLabel(swap.terms.assistanceKind)}</p>
                <p>إعادة مطلوبة: {swap.terms.returnRequired ? 'نعم' : 'لا'}</p>
                <p>البداية: {swap.terms.plannedStartAt ? new Date(swap.terms.plannedStartAt).toLocaleString('ar-SY') : 'غير محددة'}</p>
                <p>الإعادة: {dueLabel ?? 'غير مطلوبة'}</p>
                <p className="sm:col-span-2">الشروط: {swap.terms.conditions}</p>
              </div>
            </div>
          ) : swap.proposedTerms ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="mb-1 font-bold text-amber-900">
                شروط مقترحة (نسخة {swap.proposedTerms.version}) من {swap.proposedTerms.proposerAlias === 'helper' ? 'المساعد' : 'الطالب'}
              </p>
              <p className="text-xs leading-6 text-amber-900">
                النوع: {assistanceLabel(swap.proposedTerms.assistanceKind)}
                {' · '}إعادة: {swap.proposedTerms.returnRequired ? 'نعم' : 'لا'}
                {' · '}الشروط: {swap.proposedTerms.conditions}
              </p>
            </div>
          ) : (
            <p className="rounded-2xl bg-stone-50 p-3 text-sm text-stone-500">
              لا توجد شروط بعد. المساعد هو من يقترح الشروط أولاً، ولا يوجد قبول
              تلقائي.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {swap.terms && dueLabel && (
              <button
                type="button"
                onClick={() => setReminderOpen(true)}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900"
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
                className="rounded-xl bg-emerald-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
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
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800 disabled:opacity-40"
              >
                رفض
              </button>
            )}
            {can('proposeTerms') && (
              <button
                type="button"
                onClick={() => setTermsOpen((value) => !value)}
                className="rounded-xl bg-stone-800 px-3 py-2 text-xs font-bold text-white"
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
                className="rounded-xl bg-sky-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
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
                    'سُجّل تأكيد التسليم من طرفك. يكتمل بعد تأكيد الطرف الآخر.',
                  )
                }
                className="rounded-xl bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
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
                    'سُجّل تأكيدك. لا يُعتبر التبادل مكتملاً حتى يؤكد الطرف الآخر.',
                  )
                }
                className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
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
                className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-40"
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
                className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-40"
              >
                {actionLabel('cancel')}
              </button>
            )}
            {can('reopen') && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void reopen()}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 disabled:opacity-40"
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
            {swap.status !== 'COMPLETED' && swap.status !== 'CANCELLED' && (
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
                className="rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-800 disabled:opacity-40"
              >
                فتح قضية
              </button>
            )}
            {swap.status === 'COMPLETED' && (
              <button
                type="button"
                onClick={() => setRatingOpen(true)}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900"
              >
                تقييم الطرف الآخر
              </button>
            )}
          </div>

          {termsOpen && (
            <form onSubmit={submitTerms} className="space-y-3 rounded-2xl border border-stone-200 p-3">
              <p className="text-sm font-bold text-stone-900">اقتراح شروط متبادلة</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
                  نوع المساعدة
                  <select
                    className={inputClass}
                    value={assistanceKind}
                    onChange={(event) => setAssistanceKind(event.target.value as AssistanceKind)}
                  >
                    <option value="LOAN">استعارة</option>
                    <option value="DONATION">تبرع</option>
                    <option value="SERVICE">خدمة</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
                  البداية المخططة
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={plannedStart}
                    onChange={(event) => setPlannedStart(event.target.value)}
                  />
                </label>
                {assistanceKind === 'LOAN' && (
                  <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
                    موعد الإعادة (إلزامي للاستعارة)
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
              {assistanceKind === 'LOAN' && (
                <label className="flex items-center gap-2 text-xs font-semibold text-stone-600">
                  <input type="checkbox" checked={returnRequired} readOnly />
                  الإعادة مطلوبة (ثابتة للاستعارة)
                </label>
              )}
              <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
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
                className="rounded-xl bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
              >
                {busy === 'proposeTerms' ? 'جارٍ الإرسال…' : 'إرسال المقترح'}
              </button>
            </form>
          )}

          <div className="grid gap-2 text-xs text-stone-500 sm:grid-cols-2">
            <p>
              تأكيد التسليم:{' '}
              {swap.confirmationState.handover.length > 0
                ? swap.confirmationState.handover.join(' + ')
                : 'لم يسجل بعد'}
            </p>
            <p>
              تأكيد الإتمام:{' '}
              {swap.confirmationState.fulfillment.length > 0
                ? swap.confirmationState.fulfillment.join(' + ')
                : 'لم يسجل بعد'}
            </p>
          </div>

          {swap.termsHistory.length > 1 && (
            <details className="rounded-2xl bg-stone-50 p-3 text-xs text-stone-600">
              <summary className="cursor-pointer font-bold text-stone-700">
                سجل الشروط ({swap.termsHistory.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {swap.termsHistory.map((term) => (
                  <li key={term.version}>
                    نسخة {term.version} · {term.proposerAlias} · {term.conditions}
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
        counterpartAlias={swap.counterpart.alias}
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
  const { currentUser, selectedNeighborhoodId } = useAuth();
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await ExchangeService.mySwaps();
      setData(rows);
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
  }, [focusedId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const list = tab === 'requester' ? data.asBorrower : data.asLender;

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-stone-900">تبادلاتي</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-500">
              الشروط، الإقرار، التسليم، والإتمام كلها خطوات خادمية منفصلة. لا
              يوجد زر «تم التسليم» يكتمل بمفرده.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setVersion((value) => value + 1)}
            className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            تحديث
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-stone-100 p-1 text-sm font-semibold">
          <button
            type="button"
            onClick={() => setTab('requester')}
            className={`rounded-xl px-3 py-2 ${
              tab === 'requester' ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'
            }`}
          >
            طلباتي ({data.asBorrower.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('helper')}
            className={`rounded-xl px-3 py-2 ${
              tab === 'helper' ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'
            }`}
          >
            أساعد فيها ({data.asLender.length})
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      {loading && list.length === 0 && (
        <div className="space-y-3">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-28 animate-pulse rounded-3xl bg-stone-200/70" />
          ))}
        </div>
      )}

      {!loading && list.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <span className="material-symbols-outlined mb-3 block text-4xl text-stone-300">
            handshake
          </span>
          <p className="font-semibold text-stone-700">
            {tab === 'requester' ? 'لا توجد تبادلات طلبتها بعد.' : 'لا توجد تبادلات تساعد فيها بعد.'}
          </p>
          <p className="mt-1 text-sm text-stone-500">
            تقدّم لمساعدة من الرئيسية أو انشر طلباً؛ كل عرض يبدأ بانتظار شروط
            وموافقة.
          </p>
        </div>
      )}

      <div className="space-y-3">
        {list.map((swap) => (
          <SwapCard
            key={swap.id}
            swap={swap}
            initiallyExpanded={swap.id === focusedId}
            currentUserId={currentUser?.id ?? ''}
            selectedNeighborhoodId={selectedNeighborhoodId}
            onReload={load}
          />
        ))}
      </div>

      {focusedId && !list.some((row) => row.id === focusedId) && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
          التبادل المفتوح من الإشعار قد يكون في تبويب آخر أو لم يعد متاحاً
          بصلاحيتك الحالية.
        </p>
      )}
    </div>
  );
}
