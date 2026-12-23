import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useVisibleRefresh } from '../../hooks/useVisibleRefresh';
import { AdminService } from '../../services/adminService';
import { errorMessage } from '../../services/apiClient';
import type { RegistrationRecord } from '../../types';
import { Icon } from '../ui/Icon';
import { Notice } from '../ui/Notice';

const isPending = (row: RegistrationRecord) =>
  row.verificationStatus === 'PENDING_VERIFICATION';

const DECIDED_LABELS: Record<string, string> = {
  VERIFIED: 'موثّق',
  REJECTED: 'مرفوض',
};

/**
 * A49: neighbors who registered themselves. The server lists the committee's
 * own neighborhoods, or every neighborhood for system administration.
 */
export function AdminRegistrationsPanel({
  onPendingChange,
}: {
  onPendingChange: (count: number) => void;
}) {
  const { ensureCsrf } = useAuth();
  const [rows, setRows] = useState<RegistrationRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  // Only the newest read may write the rows: a slow one must not bring back
  // a request that has just been decided.
  const latestRead = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latestRead.current;
    try {
      const next = await AdminService.registrations();
      if (ticket !== latestRead.current) return;
      setRows(next);
      onPendingChange(next.filter(isPending).length);
    } catch (err) {
      if (ticket !== latestRead.current) return;
      setError(errorMessage(err));
    }
  }, [onPendingChange]);

  useEffect(() => {
    void load();
    return () => {
      latestRead.current += 1;
    };
  }, [load]);
  useVisibleRefresh(useCallback(() => void load(), [load]));

  const decide = async (row: RegistrationRecord, approve: boolean) => {
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      if (approve) await AdminService.approveRegistration(row.id);
      else await AdminService.rejectRegistration(row.id, reason.trim());
      setRejecting(null);
      setReason('');
      setNotice(
        approve
          ? `تم توثيق حساب ${row.name}، ووصله إشعار بذلك.`
          : `رُفض طلب ${row.name}، ووصله إشعار بذلك.`,
      );
    } catch (err) {
      setError(errorMessage(err));
    }
    // Also after a refusal: somebody else may have decided it first.
    await load();
    setBusyId(null);
  };

  const pending = rows?.filter(isPending) ?? [];
  const decided = rows?.filter((row) => !isPending(row)) ?? [];

  const facts = (row: RegistrationRecord) => (
    <div className="min-w-0">
      <h3 className="text-base font-bold leading-7 text-ink [overflow-wrap:anywhere]">
        {row.name}
      </h3>
      <p className="text-sm text-ink-2">
        <bdi dir="ltr">{row.phone}</bdi>
      </p>
      <p className="mt-1 text-xs leading-5 text-ink-2">
        {[row.neighborhoodName, row.city].filter(Boolean).join('، ')}
        {' · '}
        {new Date(row.createdAt).toLocaleString('ar-SY')}
      </p>
    </div>
  );

  return (
    <section className="panel space-y-4 p-5 sm:p-6" aria-labelledby="registrations-heading">
      <div>
        <h2 id="registrations-heading" className="text-lg font-extrabold text-ink">
          طلبات تسجيل الجيران
        </h2>
        <p className="mt-1 text-sm leading-6 text-ink-2">
          أنشأ هؤلاء الجيران حساباتهم بأنفسهم، ويمكنهم التصفح فقط. اتصل بالرقم
          وتأكد أن صاحبه من سكان الحي قبل التوثيق.
        </p>
      </div>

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
      {rows === null && !error && (
        <p className="rounded-2xl bg-container px-4 py-3 text-sm text-ink-2">جارٍ التحميل…</p>
      )}
      {rows !== null && pending.length === 0 && (
        <p className="rounded-2xl border border-dashed border-field-line bg-card p-6 text-center text-sm text-ink-2">
          لا توجد طلبات تسجيل بانتظار التوثيق.
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {pending.map((row) => (
          <article
            key={row.id}
            data-testid="registration-request"
            className="space-y-3 rounded-2xl border border-line bg-card p-4 shadow-sm"
          >
            {facts(row)}
            {rejecting === row.id && (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink-2">
                سبب الرفض (اختياري، يظهر لصاحب الطلب)
                <input
                  className="field"
                  maxLength={300}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {rejecting === row.id ? (
                <>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void decide(row, false)}
                    className="btn btn-danger"
                  >
                    تأكيد الرفض
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => setRejecting(null)}
                    className="btn btn-neutral"
                  >
                    تراجع
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void decide(row, true)}
                    className="btn btn-primary"
                  >
                    <Icon name="verified_user" className="text-lg leading-none" />
                    اعتماد وتوثيق
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => {
                      setReason('');
                      setRejecting(row.id);
                    }}
                    className="btn btn-danger"
                  >
                    رفض
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>

      {decided.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-ink-2">أحدث القرارات</h3>
          {decided.map((row) => (
            <article
              key={row.id}
              data-testid="registration-decided"
              className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-low p-4"
            >
              <div className="min-w-0">
                {facts(row)}
                {row.reason && (
                  <p className="mt-1 text-xs text-ink-2 [overflow-wrap:anywhere]">
                    السبب: {row.reason}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                    row.verificationStatus === 'VERIFIED'
                      ? 'bg-primary-soft text-primary-deep'
                      : 'bg-error-soft text-on-error-soft'
                  }`}
                >
                  {DECIDED_LABELS[row.verificationStatus]}
                </span>
                {row.verificationStatus === 'REJECTED' && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void decide(row, true)}
                    className="btn btn-outline"
                  >
                    اعتماد وتوثيق
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
