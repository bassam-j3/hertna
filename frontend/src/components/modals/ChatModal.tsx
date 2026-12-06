import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  ExchangeService,
  type DisclosedValues,
  type DisclosureScope,
} from '../../services/exchangeService';
import { errorMessage } from '../../services/apiClient';

interface ChatModalProps {
  swapId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onChanged?: () => void;
  canGrant?: boolean;
  canRevoke?: boolean;
  canDisclose?: boolean;
}

const SCOPES: Array<{ scope: DisclosureScope; label: string; icon: string }> = [
  { scope: 'IDENTITY', label: 'الاسم والصورة', icon: 'badge' },
  { scope: 'PHONE', label: 'رقم الهاتف', icon: 'call' },
  { scope: 'MEETING_POINT', label: 'نقطة لقاء محددة', icon: 'location_on' },
];

export function ChatModal({
  swapId,
  isOpen,
  onClose,
  onChanged,
  canGrant = false,
  canRevoke = false,
  canDisclose = false,
}: ChatModalProps) {
  const { ensureCsrf } = useAuth();
  const [disclosed, setDisclosed] = useState<DisclosedValues>({});
  const [meetingPoint, setMeetingPoint] = useState('');
  const [busyScope, setBusyScope] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!swapId) return;
    setError(null);
    try {
      setDisclosed(await ExchangeService.counterpartDisclosures(swapId));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [swapId]);

  useEffect(() => {
    if (isOpen && swapId) {
      setNotice(null);
      setMeetingPoint('');
      void load();
    }
  }, [isOpen, swapId, load]);

  if (!isOpen || !swapId) return null;

  const grant = async (scope: DisclosureScope) => {
    if (!canDisclose || !canGrant) return;
    if (scope === 'MEETING_POINT' && !meetingPoint.trim()) {
      setError('أدخل نقطة لقاء محددة قبل المشاركة. لا نخمّن الموقع.');
      return;
    }
    setBusyScope(scope);
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      await ExchangeService.upsertDisclosure(
        swapId,
        scope,
        scope === 'MEETING_POINT' ? meetingPoint.trim() : undefined,
      );
      await ExchangeService.grantConsent(swapId, scope);
      setNotice('تمت المشاركة المحددة. يمكنك سحبها في أي وقت.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyScope(null);
    }
  };

  const revoke = async (scope: DisclosureScope) => {
    if (!canRevoke) return;
    setBusyScope(`revoke-${scope}`);
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      await ExchangeService.revokeConsent(swapId, scope);
      setNotice('تم سحب الموافقة على هذا النطاق.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyScope(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="disclosure-heading">
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto max-h-[90vh] w-[min(94vw,38rem)] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="disclosure-heading" className="text-xl font-bold text-stone-900">
              بيانات التواصل المصرّح بها
            </h2>
            <p className="mt-1 text-sm leading-6 text-stone-500">
              لا توجد دردشة داخلية ولا أرقام مستنتجة. كل كشف بيانات يحتاج
              موافقة منفصلة وقابلة للسحب.
            </p>
          </div>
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
          <div role="alert" className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="mb-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {notice}
          </div>
        )}

        <div className="space-y-2">
          {SCOPES.map((row) => (
            <div key={row.scope} className="rounded-2xl border border-stone-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-stone-800">
                  <span className="material-symbols-outlined text-lg text-emerald-700">
                    {row.icon}
                  </span>
                  {row.label}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    disabled={busyScope !== null || !canDisclose || !canGrant}
                    onClick={() => void grant(row.scope)}
                    className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 disabled:opacity-50"
                  >
                    مشاركة
                  </button>
                  <button
                    type="button"
                    disabled={busyScope !== null || !canRevoke}
                    onClick={() => void revoke(row.scope)}
                    className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-700 disabled:opacity-50"
                  >
                    سحب
                  </button>
                </div>
              </div>
              {row.scope === 'MEETING_POINT' && (
                <input
                  value={meetingPoint}
                  onChange={(event) => setMeetingPoint(event.target.value)}
                  placeholder="نقطة اللقاء التي توافق على مشاركتها"
                  className="mt-2 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-2xl bg-stone-50 p-4">
          <h3 className="text-sm font-bold text-stone-900">ما شاركه الطرف الآخر معك الآن</h3>
          {!disclosed.IDENTITY && !disclosed.PHONE && !disclosed.MEETING_POINT ? (
            <p className="mt-2 text-sm text-stone-500">
              لا توجد بيانات مصرّحاً بها حالياً. لن نخمّن اسماً أو رقماً.
            </p>
          ) : (
            <dl className="mt-2 space-y-2 text-sm">
              {disclosed.IDENTITY && (
                <div>
                  <dt className="text-xs text-stone-500">الهوية</dt>
                  <dd className="font-semibold text-stone-800">
                    {disclosed.IDENTITY.name ?? 'اسم غير متاح'}
                  </dd>
                </div>
              )}
              {disclosed.PHONE && (
                <div>
                  <dt className="text-xs text-stone-500">الهاتف</dt>
                  <dd className="font-semibold text-stone-800" dir="ltr">
                    {disclosed.PHONE.phone ?? 'غير متاح'}
                  </dd>
                </div>
              )}
              {disclosed.MEETING_POINT && (
                <div>
                  <dt className="text-xs text-stone-500">نقطة اللقاء</dt>
                  <dd className="font-semibold text-stone-800">
                    {disclosed.MEETING_POINT.meetingPoint ?? 'غير متاحة'}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
