import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { InitiativeService } from '../services/initiativeService';
import { errorMessage } from '../services/apiClient';
import type { CommunityInitiative } from '../types';
import {
  INITIATIVE_STATUS_LABELS,
  MODERATION_STATUS_LABELS,
} from '../types';
import { CreateInitiativeModal } from './modals/CreateInitiativeModal';
import { InitiativeDetailModal } from './modals/InitiativeDetailModal';

interface CommunityInitiativesSectionProps {
  compact?: boolean;
  initialOpenId?: string | null;
  onDetailClose?: () => void;
}

export function CommunityInitiativesSection({
  compact = true,
  initialOpenId = null,
  onDetailClose,
}: CommunityInitiativesSectionProps) {
  const { currentUser, canCurateInitiatives, ensureCsrf } = useAuth();
  const [items, setItems] = useState<CommunityInitiative[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await InitiativeService.list();
      setItems(rows);
    } catch (err) {
      setItems([]);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  useEffect(() => {
    if (initialOpenId) setOpenId(initialOpenId);
  }, [initialOpenId]);

  const visible = compact ? items.slice(0, 3) : items;

  return (
    <section
      aria-labelledby="initiatives-heading"
      className="rounded-[2rem] border border-amber-100 bg-amber-50/60 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="initiatives-heading" className="text-xl font-bold text-stone-900">
            مبادرات الحي
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
            لا يظهر أي شيء قبل اعتماد مستقل. المكان التفصيلي لا يُنشر تلقائياً،
            والانضمام لا يُنشئ حضوراً وهمياً.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCurateInitiatives && (
            <button
              type="button"
              onClick={() => {
                setCreateOpen(true);
                void ensureCsrf().catch(() => undefined);
              }}
              className="rounded-2xl bg-amber-700 px-4 py-2 text-sm font-bold text-white hover:bg-amber-800"
            >
              مبادرة جديدة
            </button>
          )}
          {compact && (
            <Link
              to="/initiatives"
              className="rounded-2xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900"
            >
              عرض الكل
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      {loading && items.length === 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-36 animate-pulse rounded-2xl bg-amber-100" />
          ))}
        </div>
      )}

      {!loading && items.length === 0 && !error && (
        <div className="mt-4 rounded-2xl border border-dashed border-amber-300 bg-white/70 p-6 text-center text-sm text-stone-500">
          لا توجد مبادرات معتمدة أو بانتظار مراجعتك الآن.
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((initiative) => (
          <button
            key={initiative.id}
            type="button"
            onClick={() => setOpenId(initiative.id)}
            className="flex h-full flex-col rounded-2xl border border-amber-100 bg-white p-4 text-right shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                {initiative.categoryLabel}
              </span>
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-bold text-stone-600">
                {INITIATIVE_STATUS_LABELS[initiative.status]}
              </span>
              {initiative.moderationStatus === 'PENDING' && (
                <span className="rounded-full bg-orange-100 px-2.5 py-1 text-[11px] font-bold text-orange-900">
                  {MODERATION_STATUS_LABELS.PENDING}
                </span>
              )}
            </div>
            <h3 className="mt-2 line-clamp-2 text-base font-bold leading-6 text-stone-900">
              {initiative.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-stone-500">
              {initiative.description}
            </p>
            <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-[11px] text-stone-500">
              <span>{initiative.date} · {initiative.time}</span>
              <span>
                {initiative.participantCount}
                {initiative.maxParticipants ? ` / ${initiative.maxParticipants}` : ''} مشارك
              </span>
            </div>
          </button>
        ))}
      </div>

      {currentUser && compact && items.length > 3 && (
        <p className="mt-3 text-center text-xs text-stone-500">
          تظهر هنا أحدث {visible.length} مبادرات. عرض الكل متاح أعلاه.
        </p>
      )}

      <CreateInitiativeModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          setOpenId(created.id);
          setVersion((value) => value + 1);
        }}
      />

      <InitiativeDetailModal
        initiativeId={openId}
        onClose={() => {
          setOpenId(null);
          onDetailClose?.();
        }}
        onChanged={() => setVersion((value) => value + 1)}
      />
    </section>
  );
}
