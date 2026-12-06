import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { InitiativeService } from '../../services/initiativeService';
import { errorMessage } from '../../services/apiClient';
import type { CommunityInitiative, InitiativeVenue } from '../../types';
import {
  INITIATIVE_STATUS_LABELS,
  MODERATION_STATUS_LABELS,
} from '../../types';

interface InitiativeDetailModalProps {
  initiativeId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

export function InitiativeDetailModal({
  initiativeId,
  onClose,
  onChanged,
}: InitiativeDetailModalProps) {
  const { currentUser, canReviewNeighborhood, ensureCsrf } = useAuth();
  const [initiative, setInitiative] = useState<CommunityInitiative | null>(null);
  const [venue, setVenue] = useState<InitiativeVenue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    if (!initiativeId) {
      setInitiative(null);
      setVenue(null);
      return;
    }
    setError(null);
    try {
      const row = await InitiativeService.get(initiativeId);
      setInitiative(row);
      if (row.myMembership === 'JOINED') {
        try {
          setVenue(await InitiativeService.venue(initiativeId));
        } catch {
          setVenue(null);
        }
      } else {
        setVenue(null);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [initiativeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!initiativeId) return null;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await ensureCsrf();
      await action();
      await load();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const canCurate =
    !!initiative && canReviewNeighborhood(initiative.neighborhoodId);
  const canStart =
    canCurate && initiative?.moderationStatus === 'APPROVED';

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="initiative-detail-heading">
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto max-h-[90vh] w-[min(94vw,42rem)] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="initiative-detail-heading" className="text-xl font-bold text-stone-900">
            تفاصيل المبادرة
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
            aria-label="إغلاق"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        {!initiative && !error && (
          <p className="py-10 text-center text-sm text-stone-500">جارٍ التحميل…</p>
        )}

        {initiative && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-700">
                {initiative.categoryLabel}
              </span>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                {INITIATIVE_STATUS_LABELS[initiative.status]}
              </span>
              {initiative.moderationStatus && (
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  {MODERATION_STATUS_LABELS[initiative.moderationStatus]}
                </span>
              )}
            </div>
            <div>
              <h3 className="text-2xl font-extrabold leading-9 text-stone-900">
                {initiative.title}
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-stone-700">
                {initiative.description}
              </p>
            </div>
            <dl className="grid gap-2 rounded-2xl bg-stone-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-stone-500">التاريخ</dt>
                <dd className="font-semibold text-stone-800">{initiative.date} · {initiative.time}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">الحي</dt>
                <dd className="font-semibold text-stone-800">
                  {initiative.neighborhood?.name ?? 'غير محدد'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">المشاركون</dt>
                <dd className="font-semibold text-stone-800">
                  {initiative.participantCount}
                  {initiative.maxParticipants ? ` / ${initiative.maxParticipants}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">المنطقة الزمنية</dt>
                <dd className="font-semibold text-stone-800">{initiative.timeZone ?? '—'}</dd>
              </div>
              {initiative.cancelReason && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-stone-500">سبب الإلغاء</dt>
                  <dd className="font-semibold text-rose-800">{initiative.cancelReason}</dd>
                </div>
              )}
            </dl>

            {venue && (
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900">
                <p className="font-bold">مكان اللقاء المنشور</p>
                <p className="mt-1">{venue.venue ?? 'لم يُنشر المكان'}</p>
                <p className="mt-2 text-xs text-emerald-700">
                  لا يظهر هذا المكان إلا للأعضاء المنضمين بموجب موافقة النشر.
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {initiative.status !== 'CANCELLED' &&
                initiative.status !== 'COMPLETED' &&
                initiative.moderationStatus === 'APPROVED' &&
                initiative.myMembership !== 'JOINED' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => InitiativeService.join(initiative.id))}
                    className="rounded-2xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                  >
                    انضم للمبادرة
                  </button>
                )}
              {initiative.myMembership === 'JOINED' &&
                initiative.status !== 'CANCELLED' &&
                initiative.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => InitiativeService.leave(initiative.id))}
                    className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-bold text-stone-700 disabled:opacity-60"
                  >
                    مغادرة المبادرة
                  </button>
                )}
              {initiative.myMembership === 'JOINED' && venue && (
                <span className="rounded-2xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
                  مكانك متاح ضمن الأعضاء
                </span>
              )}
            </div>

            {canCurate && (
              <div className="rounded-2xl border border-stone-200 p-4">
                <h4 className="text-sm font-bold text-stone-900">إدارة اللجنة</h4>
                <p className="mt-1 text-xs leading-5 text-stone-500">
                  الإلغاء متاح للحالات المعلّقة أيضاً. البدء لا يُفعّل إلا بعد
                  اعتماد المراجعة. كل تغيير يتحقق من النسخة على الخادم.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {initiative.status === 'UPCOMING' && canStart && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run(() => InitiativeService.start(initiative.id))}
                      className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      بدء المبادرة
                    </button>
                  )}
                  {initiative.status === 'ACTIVE' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run(() => InitiativeService.complete(initiative.id))}
                      className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      إكمال المبادرة
                    </button>
                  )}
                </div>
                {initiative.status !== 'CANCELLED' && initiative.status !== 'COMPLETED' && (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      value={cancelReason}
                      onChange={(event) => setCancelReason(event.target.value)}
                      placeholder="سبب الإلغاء (إلزامي)"
                      className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busy || !cancelReason.trim()}
                      onClick={() =>
                        void run(() => InitiativeService.cancel(initiative.id, cancelReason.trim()))
                      }
                      className="rounded-xl bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
                    >
                      إلغاء المبادرة
                    </button>
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] leading-5 text-stone-400">
              أنت مسجل باسم {currentUser?.name ?? 'جار / جارة'}. لا يتم عرض
              هوية المنظم أو الحضور خارج ما تسمح به الخدمة.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
