import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { InitiativeService } from '../../services/initiativeService';
import {
  errorMessage,
  INITIATIVE_SELF_REVIEW_MESSAGE,
} from '../../services/apiClient';
import { Notice } from '../ui/Notice';
import type { CommunityInitiative } from '../../types';
import {
  INITIATIVE_STATUS_LABELS,
  MODERATION_STATUS_LABELS,
} from '../../types';

export function InitiativesModerationTable() {
  const { canReviewNeighborhood, currentUser, ensureCsrf } = useAuth();
  const [rows, setRows] = useState<CommunityInitiative[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await InitiativeService.list());
    } catch (err) {
      setRows([]);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  const reviewable = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.moderationStatus === 'PENDING' &&
          canReviewNeighborhood(row.neighborhoodId),
      ),
    [rows, canReviewNeighborhood],
  );

  const decide = async (
    row: CommunityInitiative,
    decision: 'approve' | 'reject',
  ) => {
    if (
      row.version === undefined ||
      row.materialRevision === undefined ||
      row.version === null ||
      row.materialRevision === null
    ) {
      setRowError((current) => ({
        ...current,
        [row.id]: 'لا تعرض هذه النسخة مراجع القرار؛ حدّث الصفحة قبل المحاولة.',
      }));
      return;
    }
    if (decision === 'reject') {
      const reference = window.prompt(
        'سبب الرفض (إلزامي):',
        'رفض بعد مراجعة المحتوى',
      );
      if (!reference || !reference.trim()) return;
      setBusyId(row.id);
      setRowError((current) => ({ ...current, [row.id]: '' }));
      try {
        await ensureCsrf();
        await InitiativeService.reject(
          row.id,
          row.materialRevision,
          row.version,
          reference.trim(),
        );
        setVersion((value) => value + 1);
      } catch (err) {
        setRowError((current) => ({ ...current, [row.id]: errorMessage(err) }));
      } finally {
        setBusyId(null);
      }
      return;
    }
    setBusyId(row.id);
    setRowError((current) => ({ ...current, [row.id]: '' }));
    try {
      await ensureCsrf();
      await InitiativeService.approve(
        row.id,
        row.materialRevision,
        row.version,
      );
      setVersion((value) => value + 1);
    } catch (err) {
      setRowError((current) => ({ ...current, [row.id]: errorMessage(err) }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink">مراجعة المبادرات</h2>
          <p className="mt-1 text-sm leading-6 text-ink-2">
            تُدار هذه القائمة عبر مسارات المبادرات الحالية، وليس عبر مسارات
            <span className="mx-1 font-mono text-xs">/admin/initiatives</span>
            المتوقفة. الموافقة لا تنشر مكان اللقاء تلقائياً.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVersion((value) => value + 1)}
          className="rounded-2xl border border-field-line px-3 py-2 text-xs font-bold text-ink-2"
        >
          تحديث
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}
      {loading && rows.length === 0 && (
        <p className="rounded-2xl bg-container px-4 py-3 text-sm text-ink-2">
          جارٍ التحميل…
        </p>
      )}
      {!loading && !error && reviewable.length === 0 && (
        <div className="rounded-2xl border border-dashed border-field-line bg-card p-6 text-center text-sm text-ink-2">
          لا توجد مبادرات معلّقة ضمن الأحياء المسندة إلى صلاحيتك.
        </div>
      )}

      <div className="grid gap-3">
        {reviewable.map((row) => (
          <article key={row.id} className="rounded-2xl border border-line bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-warn-soft px-2.5 py-1 font-bold text-on-warn-soft">
                    {MODERATION_STATUS_LABELS.PENDING}
                  </span>
                  <span className="rounded-full bg-container px-2.5 py-1 text-ink-2">
                    {INITIATIVE_STATUS_LABELS[row.status]}
                  </span>
                  <span className="rounded-full bg-container px-2.5 py-1 text-ink-2">
                    {row.categoryLabel}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-ink">{row.title}</h3>
                <p className="mt-1 text-xs leading-5 text-ink-2">
                  {row.neighborhood?.name ?? 'حي غير معروف'} · {row.date} {row.time} ·
                  نسخة المادة {row.materialRevision ?? '—'}
                </p>
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-ink-2">
                  {row.description}
                </p>
              </div>
              {!row.organizedByMe && (
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row, 'approve')}
                  className="rounded-xl bg-primary-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyId === row.id ? 'جارٍ القرار…' : 'اعتماد'}
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row, 'reject')}
                  className="rounded-xl border border-error/50 bg-error-soft px-3 py-2 text-xs font-bold text-on-error-soft disabled:opacity-50"
                >
                  رفض
                </button>
              </div>
              )}
            </div>
            {row.organizedByMe && (
              <Notice tone="warning" icon="info" className="mt-3">
                {INITIATIVE_SELF_REVIEW_MESSAGE}
              </Notice>
            )}
            {rowError[row.id] && (
              <p role="alert" className="mt-2 rounded-xl bg-error-soft px-3 py-2 text-xs text-on-error-soft">
                {rowError[row.id]}
              </p>
            )}
            {currentUser && !canReviewNeighborhood(row.neighborhoodId) && (
              <p className="mt-2 text-xs text-ink-2">خارج نطاق لجنتك.</p>
            )}
          </article>
        ))}
      </div>

      <details className="rounded-2xl bg-container p-3 text-sm text-ink-2">
        <summary className="cursor-pointer font-bold">
          كل المبادرات التي تعرضها الخدمة ({rows.length})
        </summary>
        <ul className="mt-2 space-y-1 text-xs">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-2 border-b border-line py-1 last:border-0">
              <span>{row.title}</span>
              <span>
                {row.moderationStatus ? MODERATION_STATUS_LABELS[row.moderationStatus] : 'حالة غير متاحة'}
                {' · '}
                {row.neighborhood?.name ?? 'بلا حي'}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
