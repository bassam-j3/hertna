import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AdminService } from '../../services/adminService';
import { errorMessage } from '../../services/apiClient';
import { purposeLabel, statusLabel } from '../../utils/labels';
import type { AdminTicket } from '../../types';

export function TicketsInbox() {
  const { ensureCsrf } = useAuth();
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTickets(await AdminService.tickets());
    } catch (err) {
      setTickets([]);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  const resolve = async (ticket: AdminTicket) => {
    setBusyId(ticket.id);
    setError(null);
    try {
      await ensureCsrf();
      await AdminService.resolveTicket(ticket.id);
      setVersion((value) => value + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-stone-900">تذاكر الدعم</h2>
          <p className="mt-1 text-sm leading-6 text-stone-500">
            إسقاط الإشراف يحذف نص الرسالة الخاصة عمداً. لا نعرض محتوى مخترعاً ولا
            ندّعي أن النص مرئي هنا.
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

      {loading && tickets.length === 0 && (
        <p className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-500">جارٍ التحميل…</p>
      )}

      {!loading && !error && tickets.length === 0 && (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
          لا توجد تذاكر دعم ظاهرة.
        </div>
      )}

      <div className="grid gap-2">
        {tickets.map((ticket) => {
          const resolved = ticket.status.toLowerCase() === 'resolved';
          return (
          <article key={ticket.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-bold text-stone-700">
                    {purposeLabel(ticket.type)}
                  </span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                    {statusLabel(ticket.status)}
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-stone-800">
                  {ticket.user?.name ?? 'مستخدم غير معروض'}
                </p>
                <p className="mt-1 break-all font-mono text-[11px] text-stone-400">{ticket.id}</p>
                <p className="mt-1 text-xs text-stone-500">
                  {ticket.createdAt
                    ? new Date(ticket.createdAt).toLocaleString('ar-SY')
                    : 'وقت الإنشاء غير متاح'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId !== null || resolved}
                onClick={() => void resolve(ticket)}
                className="rounded-xl bg-emerald-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                {resolved
                  ? 'محلولة'
                  : busyId === ticket.id
                    ? 'جارٍ الحل…'
                    : 'تعليم كمحلولة'}
              </button>
            </div>
            <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-xs leading-5 text-stone-500">
              نص التذكرة غير مضمّن في إسقاط الإشراف. لا تحاول استنتاجه من اسم
              المستخدم أو نوع التذكرة.
            </p>
          </article>
          );
        })}
      </div>
    </section>
  );
}
