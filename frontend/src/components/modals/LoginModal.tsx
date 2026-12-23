import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';
import type { Neighborhood } from '../../types';
import { Icon } from '../ui/Icon';
import { NeighborhoodPicker } from '../ui/NeighborhoodPicker';
import { Notice } from '../ui/Notice';
import { ThemeToggle } from '../ui/ThemeToggle';

type LoginTab = 'login' | 'signup' | 'activate' | 'recovery' | 'setup';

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
    <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold text-ink-2">
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs font-normal text-ink-2">{hint}</span>}
    </label>
  );
}

const inputClass = 'field !min-h-12 !text-base';

export function LoginModal() {
  const {
    login,
    activate,
    signup,
    ensureCsrf,
    authNotice,
    clearAuthNotice,
  } = useAuth();
  const [tab, setTab] = useState<LoginTab>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [neighborhoodId, setNeighborhoodId] = useState('');
  const [neighborhoods, setNeighborhoods] = useState<Neighborhood[]>([]);
  const [hoodsFailed, setHoodsFailed] = useState(false);
  const [hoodsRead, setHoodsRead] = useState(0);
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

  useEffect(() => {
    if (tab !== 'signup') return;
    let active = true;
    setHoodsFailed(false);
    AuthService.signupNeighborhoods()
      .then((rows) => {
        if (active) setNeighborhoods(rows);
      })
      .catch(() => {
        if (active) setHoodsFailed(true);
      });
    return () => {
      active = false;
    };
  }, [tab, hoodsRead]);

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

  const submitSignup = (event: React.FormEvent) => {
    event.preventDefault();
    const problem =
      name.trim().length < 2
        ? 'أدخل اسمك الكامل.'
        : !neighborhoodId
          ? 'اختر المدينة والحي.'
          : password.length < 6
            ? 'كلمة المرور يجب ألا تقل عن 6 محارف.'
            : password !== confirmPassword
              ? 'كلمتا المرور غير متطابقتين.'
              : null;
    if (problem) {
      setNotice(null);
      setError(problem);
      return;
    }
    void run(() =>
      signup({
        name: name.trim(),
        phone: phone.trim(),
        neighborhoodId,
        password,
      }),
    );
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
    { key: 'signup', label: 'إنشاء حساب جديد' },
    { key: 'activate', label: 'تفعيل دعوة' },
    { key: 'recovery', label: 'استرداد حساب' },
    { key: 'setup', label: 'إكمال إعداد' },
  ];

  const intro: Record<LoginTab, { title: string; text: string }> = {
    login: { title: 'أهلاً بك من جديد', text: 'ادخل برقم هاتفك وكلمة المرور.' },
    signup: {
      title: 'إنشاء حساب جديد',
      text: 'أنشئ حسابك باسمك ورقمك وحيّك، من دون رمز دعوة.',
    },
    activate: {
      title: 'تفعيل حسابك',
      text: 'أدخل رمز الإعداد الذي استلمته واختر كلمة مرور.',
    },
    recovery: {
      title: 'استعادة الوصول',
      text: 'سجّل طلباً لاستعادة حسابك أو تغيير رقم هاتفك.',
    },
    setup: {
      title: 'إكمال الإعداد',
      text: 'أدخل رمز الإعداد الذي استلمته بعد مراجعة طلبك.',
    },
  };

  return (
    <main
      className="relative min-h-screen bg-page"
      aria-labelledby="login-heading"
      data-testid="login-screen"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-72 bg-linear-to-b from-primary-soft/60 to-page"
      />
      <div className="absolute end-3 top-3 z-10">
        <ThemeToggle />
      </div>
      <div className="relative mx-auto flex min-h-screen w-full max-w-[29rem] flex-col justify-center px-4 py-8 sm:px-5">
        {/* The artwork is drawn for white, so it keeps a white tile in dark mode. */}
        <div className="mx-auto rounded-[2rem] bg-white p-2 shadow-[0_8px_24px_rgb(46_125_50/0.12)]">
          <img
            src="/haretna_logo.png"
            alt="شعار حارتنا"
            width={148}
            height={148}
            className="h-36 w-36 rounded-3xl"
          />
        </div>
        <p className="mb-5 mt-3 text-center text-sm font-semibold text-ink-2">
          تطبيق الجيران للطلبات والمساعدة
        </p>

        {authNotice && (
          <Notice tone="warning" role="status" className="mb-3">
            {authNotice}
          </Notice>
        )}
        {notice && (
          <Notice role="status" icon="check_circle" className="mb-3">
            {notice}
          </Notice>
        )}
        {displayError && (
          <Notice tone="error" role="alert" className="mb-3">
            {displayError}
          </Notice>
        )}

        <div className="panel p-4 sm:p-6">
          <div
            className="mb-5 grid grid-cols-6 gap-1 rounded-2xl border border-line/60 bg-low p-1 text-[13px]"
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
                className={`min-h-10 whitespace-nowrap rounded-xl px-1 transition ${
                  item.key === 'login' || item.key === 'signup'
                    ? 'col-span-3'
                    : 'col-span-2'
                } ${
                  tab === item.key
                    ? 'bg-primary-fill font-bold text-white'
                    : 'font-semibold text-ink-2 hover:bg-high'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <h1 id="login-heading" className="text-center text-lg font-extrabold text-ink">
            {intro[tab].title}
          </h1>
          <p className="mb-4 mt-0.5 text-center text-[13px] leading-6 text-ink-2">{intro[tab].text}</p>

          {tab === 'login' && (
            <form className="space-y-4" onSubmit={submitLogin}>
              <Field label="رقم الهاتف">
                <input
                  id="login-phone"
                  data-testid="login-phone"
                  className={inputClass}
                  inputMode="tel"
                  placeholder="مثال: 09xxxxxxxx"
                  autoComplete="username"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  required
                />
              </Field>
              <Field label="كلمة المرور">
                <span className="relative">
                  <input
                    id="login-password"
                    data-testid="login-password"
                    className={`${inputClass} !pe-12`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute end-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-ink-2 hover:bg-high"
                  >
                    <Icon name={showPassword ? 'visibility_off' : 'visibility'} />
                  </button>
                </span>
              </Field>
              <button
                type="submit"
                disabled={busy}
                className="btn btn-primary w-full !min-h-12 text-base"
              >
                {busy ? 'جارٍ التحقق…' : 'تسجيل الدخول'}
              </button>
              <p className="text-center text-xs leading-5 text-ink-2">
                ليس لديك حساب؟ أنشئه من «إنشاء حساب جديد»، أو فعّل دعوتك إن
                وصلتك من لجنة الحي.
              </p>
            </form>
          )}

          {tab === 'signup' && (
            <form className="space-y-4" onSubmit={submitSignup}>
              <Field label="الاسم الكامل">
                <input
                  data-testid="signup-name"
                  className={inputClass}
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </Field>
              <Field label="رقم الهاتف">
                <input
                  data-testid="signup-phone"
                  className={inputClass}
                  inputMode="tel"
                  placeholder="مثال: 09xxxxxxxx"
                  autoComplete="username"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  required
                />
              </Field>
              <div className="flex flex-col gap-1.5 text-[13.5px] font-semibold text-ink-2">
                <span>المدينة والحي</span>
                {hoodsFailed ? (
                  <Notice tone="error" role="alert">
                    تعذر تحميل قائمة الأحياء.{' '}
                    <button
                      type="button"
                      className="font-bold underline"
                      onClick={() => setHoodsRead((value) => value + 1)}
                    >
                      إعادة المحاولة
                    </button>
                  </Notice>
                ) : (
                  <NeighborhoodPicker
                    label="المدينة والحي"
                    value={neighborhoodId}
                    onChange={setNeighborhoodId}
                    neighborhoods={neighborhoods}
                    emptyLabel="اختر المدينة والحي"
                    className={`${inputClass} font-normal`}
                    testId="signup-neighborhood"
                  />
                )}
              </div>
              <Field label="كلمة المرور" hint="6 محارف على الأقل.">
                <input
                  data-testid="signup-password"
                  className={inputClass}
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={6}
                  required
                />
              </Field>
              <Field label="تأكيد كلمة المرور">
                <input
                  data-testid="signup-confirm"
                  className={inputClass}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
              </Field>
              <Notice>
                بعد إنشاء الحساب، ستتمكن من تصفح الطلبات فوراً، وستُفتح لك
                صلاحية النشر والمساعدة بعد موافقة لجنة الحي.
              </Notice>
              <button
                type="submit"
                disabled={busy}
                className="btn btn-primary w-full !min-h-12 text-base"
              >
                {busy ? 'جارٍ إنشاء الحساب…' : 'إنشاء الحساب'}
              </button>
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
                className="btn btn-primary w-full !min-h-12 text-base"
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
                className="btn btn-primary w-full !min-h-12 text-base"
              >
                {busy ? 'جارٍ الإرسال…' : 'بدء طلب موثّق'}
              </button>
              <p className="text-xs leading-5 text-ink-2">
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
                className="btn btn-primary w-full !min-h-12 text-base"
              >
                {busy ? 'جارٍ الحفظ…' : 'حفظ بيانات الدخول'}
              </button>
            </form>
          )}
        </div>
        <p className="mt-4 flex items-start justify-center gap-1.5 text-center text-xs leading-5 text-ink-2">
          <Icon name="shield" className="text-base leading-5 text-primary" />
          الجلسات محمية؛ لا نحفظ رموز الدخول في متصفحك.
        </p>
      </div>
    </main>
  );
}
