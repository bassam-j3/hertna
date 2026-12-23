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

  // Everyone gets the same published list, as in the mobile app. Staff also
  // receive initiatives still under review; those are listed apart.
  const isPublished = (row: CommunityInitiative) =>
    !row.moderationStatus || row.moderationStatus === 'APPROVED';
  const published = items.filter(isPublished);
  const unpublished = compact ? [] : items.filter((row) => !isPublished(row));
  const visible = compact ? published.slice(0, 3) : published;

  const card = (initiative: CommunityInitiative) => (
    <button
      key={initiative.id}
      type="button"
      onClick={() => setOpenId(initiative.id)}
      className="flex h-full flex-col rounded-2xl border border-line/70 bg-low p-4 text-start transition hover:border-accent/60"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-bold text-on-warn-soft">
          {initiative.categoryLabel}
        </span>
        <span className="rounded-full bg-container px-2.5 py-1 text-[11px] font-bold text-ink-2">
          {INITIATIVE_STATUS_LABELS[initiative.status]}
        </span>
        {initiative.moderationStatus === 'PENDING' && (
          <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-bold text-on-warn-soft">
            {MODERATION_STATUS_LABELS.PENDING}
          </span>
        )}
      </div>
      <h3 className="mt-2 line-clamp-2 text-base font-bold leading-6 text-ink">
        {initiative.title}
      </h3>
      <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-2">
        {initiative.description}
      </p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-[11px] text-ink-2">
        <span>{initiative.date} · {initiative.time}</span>
        <span>
          {initiative.participantCount}
          {initiative.maxParticipants ? ` / ${initiative.maxParticipants}` : ''} مشارك
        </span>
      </div>
    </button>
  );

  return (
    <section
      aria-labelledby="initiatives-heading"
      className="panel p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="initiatives-heading" className="text-xl font-bold text-ink">
            مبادرات الحي
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">
            مبادرات يعتمدها الحي قبل ظهورها. يظهر المكان التفصيلي للمنضمين
            بموافقة النشر فقط.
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
              className="rounded-2xl bg-secondary px-4 py-2 text-sm font-bold text-on-secondary hover:opacity-90"
            >
              مبادرة جديدة
            </button>
          )}
          {compact && (
            <Link
              to="/initiatives"
              className="rounded-2xl border border-accent/40 bg-card px-4 py-2 text-sm font-bold text-on-warn-soft"
            >
              عرض الكل
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      {loading && items.length === 0 && (
        <div className={`mt-4 grid gap-3 sm:grid-cols-2 ${compact ? 'lg:grid-cols-1' : 'lg:grid-cols-3'}`}>
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-36 animate-pulse rounded-2xl bg-high" />
          ))}
        </div>
      )}

      {!loading && published.length === 0 && !error && (
        <div className="mt-4 rounded-2xl border border-dashed border-line bg-low p-6 text-center text-sm text-ink-2">
          لا توجد مبادرات معتمدة الآن.
        </div>
      )}

      <div className={`mt-4 grid gap-3 sm:grid-cols-2 ${compact ? 'lg:grid-cols-1' : 'lg:grid-cols-3'}`}>
        {visible.map(card)}
      </div>

      {unpublished.length > 0 && (
        <div data-testid="initiatives-under-review" className="mt-6 border-t border-line pt-4">
          <h3 className="text-base font-bold text-ink">غير منشورة</h3>
          <p className="mt-1 text-sm leading-6 text-ink-2">
            لا يراها السكان على الويب ولا في التطبيق حتى تُعتمد من لوحة الإدارة.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unpublished.map(card)}
          </div>
        </div>
      )}

      {currentUser && compact && published.length > 3 && (
        <p className="mt-3 text-center text-xs text-ink-2">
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
