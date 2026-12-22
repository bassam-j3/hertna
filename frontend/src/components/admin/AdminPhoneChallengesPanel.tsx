import type React from 'react';
import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';

type ChallengePurpose =
  | 'ADMISSION'
  | 'RECOVERY'
  | 'PHONE_CHANGE_EXISTING'
  | 'PHONE_CHANGE_NEW';

interface ChallengeState {
  id: string;
  purpose: string;
  token: string;
  expiresAt: string;
  verified: boolean;
}

const inputClass =
  'w-full rounded-xl border border-field-line bg-card px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

const PURPOSE_LABELS: Record<ChallengePurpose, string> = {
  ADMISSION: 'تحقق قبول دعوة',
  RECOVERY: 'تحقق استرداد',
  PHONE_CHANGE_EXISTING: 'تحقق الهاتف القديم',
  PHONE_CHANGE_NEW: 'تحقق الهاتف الجديد',
};

export function AdminPhoneChallengesPanel() {
  const { currentUser, ensureCsrf } = useAuth();
  const [purpose, setPurpose] = useState<ChallengePurpose>('ADMISSION');
  const [bindingId, setBindingId] = useState('');
  const [challenge, setChallenge] = useState<ChallengeState | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const bindingIsInvitation = purpose === 'ADMISSION';

  const issue = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy('issue');
    setError(null);
    setNotice(null);
    setChallenge(null);
    try {
      if (!bindingId.trim()) {
        throw new Error(
          bindingIsInvitation
            ? 'أدخل معرف الدعوة الصادرة ضمن أحيائك.'
            : 'أدخل معرف حالة الاسترداد ضمن أحيائك.',
        );
      }
      await ensureCsrf();
      const response = await AuthService.issueChallenge({
        purpose,
        ...(bindingIsInvitation
          ? { invitationId: bindingId.trim() }
          : { recoveryCaseId: bindingId.trim() }),
      });
      setChallenge({
        id: response.id,
        purpose: response.purpose,
        token: response.challengeToken,
        expiresAt: response.expiresAt,
        verified: false,
      });
      setNotice('صدر التحدي. سلّم رمزه للشخص عبر قناة موثوقة ثم سجّل التحقق.');
    } catch (err) {
      setError(
        err instanceof Error && !('isAxiosError' in err)
          ? err.message
          : errorMessage(err),
      );
    } finally {
      setBusy(null);
    }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!challenge || !code.trim()) return;
    setBusy('verify');
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      await AuthService.verifyChallenge(
        challenge.id,
        code.trim(),
        'IN_PERSON_VERIFICATION',
      );
      setChallenge({ ...challenge, verified: true });
      setCode('');
      setNotice('تم التحقق من الهاتف. لا يمنح هذا وحده اعتماد الاسترداد أو التفعيل.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">تحديات الهاتف</h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">
          إصدار التحقق وتسجيل نتيجته فقط. لا تُنشئ هذه الشاشة حسابات ولا تختار
          أدواراً ولا تعتمد استرداداً. كل تحقق مقيد بالأحياء المسندة إلى صلاحيتك.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-2xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          {notice}
        </div>
      )}

      <form
        onSubmit={issue}
        className="rounded-2xl border border-line bg-card p-4 shadow-sm"
      >
        <h3 className="text-sm font-bold text-ink">إصدار تحدي</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
            الغرض
            <select
              value={purpose}
              onChange={(event) => {
                setPurpose(event.target.value as ChallengePurpose);
                setChallenge(null);
                setCode('');
                setError(null);
                setNotice(null);
              }}
              className={inputClass}
            >
              {Object.entries(PURPOSE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
            {bindingIsInvitation ? 'معرف الدعوة' : 'معرف حالة الاسترداد'}
            <input
              value={bindingId}
              onChange={(event) => setBindingId(event.target.value)}
              className={inputClass}
              dir="ltr"
              placeholder="UUID"
              required
            />
          </label>
          <button
            type="submit"
            disabled={busy !== null}
            className="self-end rounded-xl bg-primary-fill px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy === 'issue' ? 'جارٍ الإصدار…' : 'إصدار التحدي'}
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-ink-2">
          {bindingIsInvitation
            ? 'تُعرض معرفات دعوات أحيائك في قسم الدعوات.'
            : 'حالات الاسترداد وتغيير الهاتف يعرضها المشرف الأعلى؛ لا تُخمّن معرفاتها.'}
        </p>
      </form>

      {challenge && (
        <div className="rounded-2xl border border-accent/40 bg-warn-soft p-4 text-sm text-on-warn-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              {PURPOSE_LABELS[challenge.purpose as ChallengePurpose] ??
                challenge.purpose}
            </p>
            <span className="rounded-full bg-card px-2.5 py-1 text-[11px] font-bold">
              {challenge.verified ? 'تم التحقق' : 'بانتظار التحقق'}
            </span>
          </div>
          <code className="mt-2 block select-all break-all rounded-xl bg-card px-3 py-2 font-mono text-xs">
            {challenge.token}
          </code>
          <p className="mt-1 text-[11px]">
            تنتهي: {new Date(challenge.expiresAt).toLocaleString('ar-SY')} · تُعرض
            مرة واحدة ولا تُحفظ في المتصفح.
          </p>
          {!challenge.verified && (
            <form onSubmit={verify} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="رمز التحقق الذي استلمه الشخص"
                className="flex-1 rounded-xl border border-accent/40 bg-card px-3 py-2 text-sm"
                autoComplete="one-time-code"
              />
              <button
                type="submit"
                disabled={busy !== null || !code.trim()}
                className="rounded-xl bg-secondary px-4 py-2 text-xs font-bold text-on-secondary disabled:opacity-50"
              >
                {busy === 'verify' ? 'جارٍ التحقق…' : 'تسجيل التحقق'}
              </button>
            </form>
          )}
        </div>
      )}

      <p className="text-[11px] leading-5 text-ink-2">
        أنت تتصرف باسم {currentUser?.name ?? 'مستخدم إداري'}. الخادم يتحقق من
        الحي والصلاحية في كل طلب؛ إخفاء الأزرار ليس بديلاً عن ذلك.
      </p>
    </section>
  );
}
