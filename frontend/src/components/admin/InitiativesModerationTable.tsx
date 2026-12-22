import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { InitiativeService } from '../../services/initiativeService';
import { errorMessage } from '../../services/apiClient';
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
          <h2 className="text-xl font-bold text-stone-900">مراجعة المبادرات</h2>
          <p className="mt-1 text-sm leading-6 text-stone-500">
            تُدار هذه القائمة عبر مسارات المبادرات الحالية، وليس عبر مسارات
            <span className="mx-1 font-mono text-xs">/admin/initiatives</span>
            المتوقفة. الموافقة لا تنشر مكان اللقاء تلقائياً.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVersion((value) => value + 1)}
          className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-700"
        >
          تحديث
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}
      {loading && rows.length === 0 && (
        <p className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-500">
          جارٍ التحميل…
        </p>
      )}
      {!loading && !error && reviewable.length === 0 && (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
          لا توجد مبادرات معلّقة ضمن الأحياء المسندة إلى صلاحيتك.
        </div>
      )}

      <div className="grid gap-3">
        {reviewable.map((row) => (
          <article key={row.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-900">
                    {MODERATION_STATUS_LABELS.PENDING}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">
                    {INITIATIVE_STATUS_LABELS[row.status]}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">
                    {row.categoryLabel}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-stone-900">{row.title}</h3>
                <p className="mt-1 text-xs leading-5 text-stone-500">
                  {row.neighborhood?.name ?? 'حي غير معروف'} · {row.date} {row.time} ·
                  نسخة المادة {row.materialRevision ?? '—'}
                </p>
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-stone-600">
                  {row.description}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row, 'approve')}
                  className="rounded-xl bg-emerald-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyId === row.id ? 'جارٍ القرار…' : 'اعتماد'}
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row, 'reject')}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800 disabled:opacity-50"
                >
                  رفض
                </button>
              </div>
            </div>
            {rowError[row.id] && (
              <p role="alert" className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-900">
                {rowError[row.id]}
              </p>
            )}
            {currentUser && !canReviewNeighborhood(row.neighborhoodId) && (
              <p className="mt-2 text-xs text-stone-400">خارج نطاق لجنتك.</p>
            )}
          </article>
        ))}
      </div>

      <details className="rounded-2xl bg-stone-100 p-3 text-sm text-stone-600">
        <summary className="cursor-pointer font-bold">
          كل المبادرات التي تعرضها الخدمة ({rows.length})
        </summary>
        <ul className="mt-2 space-y-1 text-xs">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-2 border-b border-stone-200 py-1 last:border-0">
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
