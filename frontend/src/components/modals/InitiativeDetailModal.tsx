import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { InitiativeService } from '../../services/initiativeService';
import { errorMessage, toSafeApiError } from '../../services/apiClient';
import type { CommunityInitiative } from '../../types';
import {
  INITIATIVE_STATUS_LABELS,
  MODERATION_STATUS_LABELS,
} from '../../types';
import { Modal } from '../ui/Modal';
import { Notice } from '../ui/Notice';

interface InitiativeDetailModalProps {
  initiativeId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

/** The meeting place as a joined participant sees it. */
type VenueView = { location: string | null } | 'UNPUBLISHED' | 'FAILED';

async function readVenue(id: string): Promise<VenueView | null> {
  try {
    return await InitiativeService.venue(id);
  } catch (err) {
    const { status } = toSafeApiError(err);
    // 403: no active publication consent. 404: the initiative has ended.
    if (status === 403) return 'UNPUBLISHED';
    return status === 404 ? null : 'FAILED';
  }
}

export function InitiativeDetailModal({
  initiativeId,
  onClose,
  onChanged,
}: InitiativeDetailModalProps) {
  const { currentUser, canReviewNeighborhood, ensureCsrf, restriction } =
    useAuth();
  const [initiative, setInitiative] = useState<CommunityInitiative | null>(null);
  const [venue, setVenue] = useState<VenueView | null>(null);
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
      setVenue(row.myMembership === 'JOINED' ? await readVenue(initiativeId) : null);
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
    <Modal
      title="تفاصيل المبادرة"
      onClose={onClose}
      width="sm:max-w-2xl"
    >
      {error && (
        <div role="alert" className="mb-4 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      {!initiative && !error && (
        <p className="py-10 text-center text-sm text-ink-2">جارٍ التحميل…</p>
      )}

      {initiative && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-container px-3 py-1 text-xs font-bold text-ink-2">
              {initiative.categoryLabel}
            </span>
            <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-deep">
              {INITIATIVE_STATUS_LABELS[initiative.status]}
            </span>
            {initiative.moderationStatus && (
              <span className="rounded-full bg-warn-soft px-3 py-1 text-xs font-bold text-on-warn-soft">
                {MODERATION_STATUS_LABELS[initiative.moderationStatus]}
              </span>
            )}
          </div>
          <div>
            <h3 className="text-2xl font-extrabold leading-9 text-ink">
              {initiative.title}
            </h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-2">
              {initiative.description}
            </p>
          </div>
          <dl className="grid gap-2 rounded-2xl bg-low p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-2">التاريخ</dt>
              <dd className="font-semibold text-ink">{initiative.date} · {initiative.time}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">الحي</dt>
              <dd className="font-semibold text-ink">
                {initiative.neighborhood?.name ?? 'غير محدد'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">المشاركون</dt>
              <dd className="font-semibold text-ink">
                {initiative.participantCount}
                {initiative.maxParticipants ? ` / ${initiative.maxParticipants}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">المنطقة الزمنية</dt>
              <dd className="font-semibold text-ink">{initiative.timeZone ?? '—'}</dd>
            </div>
            {initiative.cancelReason && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-ink-2">سبب الإلغاء</dt>
                <dd className="font-semibold text-on-error-soft">{initiative.cancelReason}</dd>
              </div>
            )}
          </dl>

          {venue && (
            <div className="rounded-2xl border border-primary/40 bg-primary-soft p-4 text-sm text-primary-deep">
              <p className="font-bold">مكان اللقاء</p>
              <p className="mt-1" data-testid="initiative-venue">
                {venue === 'FAILED'
                  ? 'تعذر الاتصال لتحميل المكان الآن. أعد فتح التفاصيل لاحقاً.'
                  : (venue !== 'UNPUBLISHED' && venue.location?.trim()) ||
                    'لم يُحدَّد مكان اللقاء بعد'}
              </p>
              <p className="mt-2 text-xs text-primary-deep">
                لا يظهر هذا المكان إلا للأعضاء المنضمين بموجب موافقة النشر.
              </p>
            </div>
          )}

          {restriction && (
            <Notice tone="warning" icon="lock">
              {restriction}
            </Notice>
          )}
          <div className="flex flex-wrap gap-2">
            {initiative.status !== 'CANCELLED' &&
              initiative.status !== 'COMPLETED' &&
              initiative.moderationStatus === 'APPROVED' &&
              initiative.myMembership !== 'JOINED' && (
                <button
                  type="button"
                  disabled={busy || restriction !== null}
                  onClick={() => void run(() => InitiativeService.join(initiative.id))}
                  className="rounded-2xl bg-primary-fill px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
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
                  className="rounded-2xl border border-field-line px-4 py-2.5 text-sm font-bold text-ink-2 disabled:opacity-60"
                >
                  مغادرة المبادرة
                </button>
              )}
            {initiative.myMembership === 'JOINED' &&
              venue !== null &&
              typeof venue === 'object' &&
              venue.location?.trim() && (
              <span className="rounded-2xl bg-primary-soft px-4 py-2.5 text-xs font-semibold text-primary-deep">
                مكانك متاح ضمن الأعضاء
              </span>
            )}
          </div>

          {canCurate && (
            <div className="rounded-2xl border border-line p-4">
              <h4 className="text-sm font-bold text-ink">إدارة اللجنة</h4>
              <p className="mt-1 text-xs leading-5 text-ink-2">
                الإلغاء متاح للحالات المعلّقة أيضاً. البدء لا يُفعّل إلا بعد
                اعتماد المراجعة. كل تغيير يتحقق من النسخة على الخادم.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {initiative.status === 'UPCOMING' && canStart && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => InitiativeService.start(initiative.id))}
                    className="rounded-xl bg-primary-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                  >
                    بدء المبادرة
                  </button>
                )}
                {initiative.status === 'ACTIVE' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => InitiativeService.complete(initiative.id))}
                    className="rounded-xl bg-primary-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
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
                    className="flex-1 rounded-xl border border-field-line px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy || !cancelReason.trim()}
                    onClick={() =>
                      void run(() => InitiativeService.cancel(initiative.id, cancelReason.trim()))
                    }
                    className="rounded-xl bg-error-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
                  >
                    إلغاء المبادرة
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] leading-5 text-ink-2">
            أنت مسجل باسم {currentUser?.name ?? 'جار / جارة'}. لا يتم عرض
            هوية المنظم أو الحضور خارج ما تسمح به الخدمة.
          </p>
        </div>
      )}
    </Modal>
  );
}
