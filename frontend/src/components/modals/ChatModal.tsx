import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  ExchangeService,
  type DisclosedValues,
  type DisclosureScope,
} from '../../services/exchangeService';
import { errorMessage } from '../../services/apiClient';
import { Modal } from '../ui/Modal';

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
    <Modal
      title="بيانات التواصل المصرّح بها"
      description="لا توجد دردشة داخلية ولا أرقام مستنتجة. كل كشف بيانات يحتاج موافقة منفصلة وقابلة للسحب."
      onClose={onClose}
      width="sm:max-w-xl"
    >
      {error && (
        <div role="alert" className="mb-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="mb-3 rounded-2xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          {notice}
        </div>
      )}

      <div className="space-y-2">
        {SCOPES.map((row) => (
          <div key={row.scope} className="rounded-2xl border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-bold text-ink">
                <span className="material-symbols-outlined text-lg text-primary-deep">
                  {row.icon}
                </span>
                {row.label}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={busyScope !== null || !canDisclose || !canGrant}
                  onClick={() => void grant(row.scope)}
                  className="rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary-deep disabled:opacity-50"
                >
                  مشاركة
                </button>
                <button
                  type="button"
                  disabled={busyScope !== null || !canRevoke}
                  onClick={() => void revoke(row.scope)}
                  className="rounded-full bg-container px-3 py-1.5 text-xs font-bold text-ink-2 disabled:opacity-50"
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
                className="mt-2 w-full rounded-xl border border-field-line px-3 py-2 text-sm"
              />
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-2xl bg-low p-4">
        <h3 className="text-sm font-bold text-ink">ما شاركه الطرف الآخر معك الآن</h3>
        {!disclosed.IDENTITY && !disclosed.PHONE && !disclosed.MEETING_POINT ? (
          <p className="mt-2 text-sm text-ink-2">
            لا توجد بيانات مصرّحاً بها حالياً. لن نخمّن اسماً أو رقماً.
          </p>
        ) : (
          <dl className="mt-2 space-y-2 text-sm">
            {disclosed.IDENTITY && (
              <div>
                <dt className="text-xs text-ink-2">الهوية</dt>
                <dd className="font-semibold text-ink">
                  {disclosed.IDENTITY.name ?? 'اسم غير متاح'}
                </dd>
              </div>
            )}
            {disclosed.PHONE && (
              <div>
                <dt className="text-xs text-ink-2">الهاتف</dt>
                <dd className="font-semibold text-ink" dir="ltr">
                  {disclosed.PHONE.phone ?? 'غير متاح'}
                </dd>
              </div>
            )}
            {disclosed.MEETING_POINT && (
              <div>
                <dt className="text-xs text-ink-2">نقطة اللقاء</dt>
                <dd className="font-semibold text-ink">
                  {disclosed.MEETING_POINT.meetingPoint ?? 'غير متاحة'}
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </Modal>
  );
}
