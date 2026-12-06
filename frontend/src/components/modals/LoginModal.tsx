import type React from 'react';
import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';

type LoginTab = 'login' | 'activate' | 'recovery' | 'setup';

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-stone-700">
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs font-normal text-stone-500">{hint}</span>}
    </label>
  );
}

const inputClass =
  'w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-base font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';

export function LoginModal() {
  const {
    login,
    activate,
    ensureCsrf,
    authNotice,
    clearAuthNotice,
  } = useAuth();
  const [tab, setTab] = useState<LoginTab>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [activationToken, setActivationToken] = useState('');
  const [recoveryMode, setRecoveryMode] = useState<
    'REGISTERED_PHONE' | 'LOST_PHONE' | 'PHONE_CHANGE'
  >('REGISTERED_PHONE');
  const [newPhone, setNewPhone] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [setupKind, setSetupKind] = useState<'RECOVERY' | 'PHONE_CHANGE'>(
    'RECOVERY',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    clearAuthNotice();
    try {
      await ensureCsrf();
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitLogin = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (phone.trim().length < 6) throw new Error('PHONE_REQUIRED');
      if (password.length < 6) throw new Error('PASSWORD_REQUIRED');
      await login(phone, password);
    }).catch(() => {
      // `run` already surfaces the safe message.
    });
  };

  const submitActivation = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (!activationToken.trim()) throw new Error('SETUP_TOKEN_REQUIRED');
      await activate(phone, password, activationToken.trim());
    });
  };

  const submitRecovery = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await AuthService.requestRecovery({
        phone: phone.trim(),
        mode: recoveryMode,
        ...(recoveryMode === 'PHONE_CHANGE'
          ? { newPhone: newPhone.trim() }
          : {}),
      });
      setNotice(
        'إذا كان الرقم مؤهلاً فسيُفتح طلب استرداد موثّق. لن نكشف هنا إن كان الرقم مسجلاً أم لا.',
      );
    });
  };

  const submitSetup = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (!setupToken.trim()) throw new Error('SETUP_REQUIRED');
      if (password.length < 6) throw new Error('PASSWORD_REQUIRED');
      if (setupKind === 'RECOVERY') {
        await AuthService.setupCredentials(setupToken.trim(), password);
      } else {
        await AuthService.completePhoneChange(setupToken.trim(), password);
      }
      setNotice('تم تحديث بيانات الدخول. يمكنك الآن تسجيل الدخول.');
      setTab('login');
      setPassword('');
    });
  };

  const displayError =
    error === 'PHONE_REQUIRED'
      ? 'أدخل رقم الهاتف.'
      : error === 'PASSWORD_REQUIRED'
        ? 'كلمة المرور يجب ألا تقل عن 6 محارف.'
        : error === 'SETUP_TOKEN_REQUIRED'
          ? 'أدخل رمز الإعداد الذي صدر بعد التحقق من هاتفك.'
          : error === 'SETUP_REQUIRED'
            ? 'أدخل رمز إعداد الاعتماد.'
            : error;

  const tabs: Array<{ key: LoginTab; label: string }> = [
    { key: 'login', label: 'دخول' },
    { key: 'activate', label: 'تفعيل دعوة' },
    { key: 'recovery', label: 'استرداد حساب' },
    { key: 'setup', label: 'إكمال إعداد' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-100/95 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-heading"
      data-testid="login-screen"
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center py-6">
        <div className="overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-xl">
          <div className="bg-emerald-800 px-6 pb-8 pt-7 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-white/15">
                <img
                  src="/haretna_logo.png"
                  alt="شعار حارتنا"
                  className="h-12 w-12 object-contain"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              </span>
              <div>
                <p className="text-sm text-emerald-100">منصة الحي التعاونية</p>
                <h1 id="login-heading" className="text-2xl font-extrabold">
                  حارتنا
                </h1>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-emerald-50">
              دخول آمن بكوكيز HttpOnly. لا تسجيل مفتوح، ولا اختيار دور من
              الواجهة. الأدوار والصلاحيات تأتي من الخادم.
            </p>
          </div>

          <div className="p-5 sm:p-6">
            {authNotice && (
              <div
                role="status"
                className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                {authNotice}
              </div>
            )}
            {notice && (
              <div
                role="status"
                className="mb-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
              >
                {notice}
              </div>
            )}
            {displayError && (
              <div
                role="alert"
                className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900"
              >
                {displayError}
              </div>
            )}

            <div
              className="mb-5 grid grid-cols-2 gap-2 rounded-2xl bg-stone-100 p-1 text-sm font-semibold"
              role="tablist"
              aria-label="خيارات الدخول"
            >
              {tabs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.key}
                  onClick={() => {
                    setTab(item.key);
                    setError(null);
                    setNotice(null);
                  }}
                  className={`rounded-xl px-2 py-2 transition ${
                    tab === item.key
                      ? 'bg-white text-emerald-800 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab === 'login' && (
              <form className="space-y-4" onSubmit={submitLogin}>
                <Field label="رقم الهاتف">
                  <input
                    id="login-phone"
                    data-testid="login-phone"
                    className={inputClass}
                    inputMode="tel"
                    autoComplete="username"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    required
                  />
                </Field>
                <Field label="كلمة المرور">
                  <input
                    id="login-password"
                    data-testid="login-password"
                    className={inputClass}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </Field>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-2xl bg-emerald-800 px-5 py-3.5 font-bold text-white transition hover:bg-emerald-900 disabled:opacity-60"
                >
                  {busy ? 'جارٍ التحقق…' : 'تسجيل الدخول'}
                </button>
                <p className="text-center text-xs leading-5 text-stone-500">
                  لا توجد حسابات مشتركة أو أدوار قابلة للاختيار. إذا لم تصل
                  دعوتك بعد فتواصل مع لجنة الحي.
                </p>
              </form>
            )}

            {tab === 'activate' && (
              <form className="space-y-4" onSubmit={submitActivation}>
                <Field
                  label="رمز الإعداد"
                  hint="يصدر بعد التحقق من هاتفك عبر الإدارة المختصة. رمز الدعوة وحده لا يكفي."
                >
                  <input
                    data-testid="activation-setup-token"
                    className={inputClass}
                    value={activationToken}
                    onChange={(event) => setActivationToken(event.target.value)}
                    autoComplete="one-time-code"
                    required
                  />
                </Field>
                <Field label="رقم الهاتف">
                  <input
                    className={inputClass}
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    required
                  />
                </Field>
                <Field label="كلمة مرور جديدة">
                  <input
                    className={inputClass}
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={6}
                    required
                  />
                </Field>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-2xl bg-emerald-800 px-5 py-3.5 font-bold text-white transition hover:bg-emerald-900 disabled:opacity-60"
                >
                  {busy ? 'جارٍ التفعيل…' : 'تفعيل الدعوة'}
                </button>
              </form>
            )}

            {tab === 'recovery' && (
              <form className="space-y-4" onSubmit={submitRecovery}>
                <Field label="رقم الهاتف">
                  <input
                    data-testid="recovery-phone"
                    className={inputClass}
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    required
                  />
                </Field>
                <Field label="نوع الطلب">
                  <select
                    className={inputClass}
                    value={recoveryMode}
                    onChange={(event) =>
                      setRecoveryMode(
                        event.target.value as
                          | 'REGISTERED_PHONE'
                          | 'LOST_PHONE'
                          | 'PHONE_CHANGE',
                      )
                    }
                  >
                    <option value="REGISTERED_PHONE">استرداد بالهاتف المسجل</option>
                    <option value="LOST_PHONE">فقدت الهاتف</option>
                    <option value="PHONE_CHANGE">تغيير رقم الهاتف</option>
                  </select>
                </Field>
                {recoveryMode === 'PHONE_CHANGE' && (
                  <Field label="رقم الهاتف الجديد">
                    <input
                      className={inputClass}
                      inputMode="tel"
                      value={newPhone}
                      onChange={(event) => setNewPhone(event.target.value)}
                      required
                    />
                  </Field>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-2xl bg-emerald-800 px-5 py-3.5 font-bold text-white transition hover:bg-emerald-900 disabled:opacity-60"
                >
                  {busy ? 'جارٍ الإرسال…' : 'بدء طلب موثّق'}
                </button>
                <p className="text-xs leading-5 text-stone-500">
                  لا يوجد تجاوز مباشر. تُراجع الطلبات من الإدارة المختصة عبر
                  قنوات التحقق، وقد تتطلب حضوراً أو شاهداً بحسب الحالة.
                </p>
              </form>
            )}

            {tab === 'setup' && (
              <form className="space-y-4" onSubmit={submitSetup}>
                <Field label="نوع الإعداد">
                  <select
                    className={inputClass}
                    value={setupKind}
                    onChange={(event) =>
                      setSetupKind(
                        event.target.value as 'RECOVERY' | 'PHONE_CHANGE',
                      )
                    }
                  >
                    <option value="RECOVERY">استرداد حساب</option>
                    <option value="PHONE_CHANGE">إكمال تغيير الهاتف</option>
                  </select>
                </Field>
                <Field label="رمز الإعداد">
                  <input
                    data-testid="setup-token"
                    className={inputClass}
                    value={setupToken}
                    onChange={(event) => setSetupToken(event.target.value)}
                    autoComplete="one-time-code"
                    required
                  />
                </Field>
                <Field label="كلمة المرور الجديدة">
                  <input
                    className={inputClass}
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={6}
                    required
                  />
                </Field>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-2xl bg-emerald-800 px-5 py-3.5 font-bold text-white transition hover:bg-emerald-900 disabled:opacity-60"
                >
                  {busy ? 'جارٍ الحفظ…' : 'حفظ بيانات الدخول'}
                </button>
              </form>
            )}
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-stone-500">
          الجلسات محمية؛ لا نحفظ رموز الدخول في متصفحك القابل للقراءة.
        </p>
      </div>
    </div>
  );
}
