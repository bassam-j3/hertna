import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AuthService } from '../services/authService';
import { RatingService } from '../services/communityService';
import { errorMessage } from '../services/apiClient';
import { EditProfileModal } from '../components/profile/EditProfileModal';
import { SupportTicketModal } from '../components/profile/SupportTicketModal';
import { roleLabel } from '../utils/roles';
import { clientClassLabel, transportLabel } from '../utils/labels';
import type { AuthSession, Reputation } from '../types';

export function ProfileView() {
  const {
    currentUser,
    refreshProfile,
    logout,
    logoutAllDevices,
    ensureCsrf,
    isCommittee,
    isSuperAdmin,
  } = useAuth();
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneNotice, setPhoneNotice] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [setupToken, setSetupToken] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupNotice, setSetupNotice] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [reputation, setReputation] = useState<Reputation | null>(null);
  const [reputationError, setReputationError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      setSessions(await AuthService.sessions());
    } catch (err) {
      setSessions([]);
      setSessionsError(errorMessage(err));
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions, currentUser?.id]);

  // Reputation comes from the dedicated ratings projection (verified PILOT
  // completions only), not from client-side arithmetic.
  useEffect(() => {
    const userId = currentUser?.id;
    setReputation(null);
    setReputationError(null);
    if (!userId) return;
    let active = true;
    RatingService.reputation(userId)
      .then((row) => {
        if (active) setReputation(row);
      })
      .catch((err) => {
        if (active) setReputationError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id]);

  if (!currentUser) return null;

  const requestPhoneChange = async (event: React.FormEvent) => {
    event.preventDefault();
    setPhoneBusy(true);
    setPhoneError(null);
    setPhoneNotice(null);
    if (!currentUser.phone) {
      setPhoneError('لا يوجد رقم مسجل لهذا الحساب؛ استخدم مسار الاسترداد من شاشة الدخول.');
      setPhoneBusy(false);
      return;
    }
    try {
      await ensureCsrf();
      await AuthService.requestRecovery({
        phone: currentUser.phone,
        mode: 'PHONE_CHANGE',
        newPhone: newPhone.trim(),
      });
      setPhoneNotice(
        'سُجّل طلب تغيير الهاتف. لا يتغير الرقم حتى تتحقق الإدارة المختصة ويسلّمك رمز الإعداد.',
      );
      setNewPhone('');
      await loadSessions();
    } catch (err) {
      setPhoneError(errorMessage(err));
    } finally {
      setPhoneBusy(false);
    }
  };

  const completePhoneChange = async (event: React.FormEvent) => {
    event.preventDefault();
    setSetupBusy(true);
    setSetupError(null);
    setSetupNotice(null);
    try {
      await ensureCsrf();
      await AuthService.completePhoneChange(setupToken.trim(), setupPassword);
      setSetupNotice('تم إكمال تغيير الهاتف. سجّل الدخول من جديد بالرقم الجديد.');
      setSetupToken('');
      setSetupPassword('');
      await logout();
    } catch (err) {
      setSetupError(errorMessage(err));
    } finally {
      setSetupBusy(false);
    }
  };

  const ratingText = !reputation
    ? reputationError
      ? 'غير متاح'
      : '…'
    : reputation.ratingCount === 0 || reputation.ratingAverage === null
      ? 'لا توجد تقييمات بعد'
      : `${reputation.ratingAverage.toLocaleString('ar-SY')} من 5`;

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-sm">
        <div className="h-24 bg-gradient-to-l from-emerald-800 via-emerald-700 to-lime-700" />
        <div className="px-5 pb-5 sm:px-7">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
            <div className="flex min-w-0 items-end gap-4">
              <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-3xl border-4 border-white bg-stone-100 text-3xl font-extrabold text-emerald-800 shadow-sm">
                {currentUser.avatar ? (
                  <img
                    src={currentUser.avatar}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  currentUser.name.slice(0, 1)
                )}
              </span>
              <div className="min-w-0 pb-1">
                <h1 className="truncate text-2xl font-extrabold text-stone-900">
                  {currentUser.name}
                </h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 font-bold text-stone-700">
                    {roleLabel(currentUser.role)}
                  </span>
                  {currentUser.phoneVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                      <span className="material-symbols-outlined text-sm">verified</span>
                      هاتف موثّق
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-800">
                      الهاتف غير موثّق
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pb-1">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-bold text-stone-700 hover:bg-stone-50"
              >
                تعديل الملف
              </button>
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                className="rounded-2xl bg-stone-800 px-4 py-2 text-sm font-bold text-white hover:bg-stone-900"
              >
                الدعم
              </button>
            </div>
          </div>

          {currentUser.bio && (
            <p className="mt-4 max-w-2xl text-sm leading-7 text-stone-600">
              {currentUser.bio}
            </p>
          )}

          {currentUser.warnings > 0 && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              لديك {currentUser.warnings} تنبيه إشرافي. التفاصيل لا تُختلق هنا؛
              يمكن طلبها عبر الدعم.
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl bg-stone-50 p-3">
              <p className="text-xs text-stone-500">التقييم الموثّق</p>
              <p className="mt-1 text-lg font-extrabold text-stone-900">{ratingText}</p>
              <p className="text-[11px] text-stone-400" data-testid="reputation-count">
                {reputation ? `${reputation.ratingCount} تقييم` : reputationError ?? 'جارٍ التحميل'}
              </p>
            </div>
            <div className="rounded-2xl bg-stone-50 p-3">
              <p className="text-xs text-stone-500">مساعدات مكتملة</p>
              <p className="mt-1 text-lg font-extrabold text-stone-900">{reputation ? reputation.completedHelpCount : '…'}</p>
              <p className="text-[11px] text-stone-400">إتمام ثنائي فقط</p>
            </div>
            <div className="rounded-2xl bg-stone-50 p-3">
              <p className="text-xs text-stone-500">طلباتي</p>
              <p className="mt-1 text-lg font-extrabold text-stone-900">{currentUser._count.posts}</p>
              <p className="text-[11px] text-stone-400">كل الحالات</p>
            </div>
            <div className="rounded-2xl bg-stone-50 p-3">
              <p className="text-xs text-stone-500">عضو منذ</p>
              <p className="mt-1 text-sm font-extrabold text-stone-900">
                {new Date(currentUser.joinedDate).toLocaleDateString('ar-SY')}
              </p>
              <p className="text-[11px] text-stone-400">
                {currentUser.city || 'مدينة غير محددة'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {isCommittee && (
        <Link
          to="/admin"
          className="flex items-center justify-between gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900 hover:bg-amber-100"
        >
          <span className="flex items-center gap-2">
            <span className="material-symbols-outlined">admin_panel_settings</span>
            {isSuperAdmin ? 'لوحة إدارة النظام' : 'لوحة لجنة الحي'}
          </span>
          <span className="material-symbols-outlined">arrow_back</span>
        </Link>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-stone-900">الجلسات النشطة</h2>
              <p className="mt-1 text-xs leading-5 text-stone-500">
                لا توجد واجهة لإبطال جلسة منفردة؛ الخادم يوفر إنهاء الجلسة الحالية
                أو كل الجلسات.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-600"
            >
              تحديث
            </button>
          </div>

          {sessionsError && (
            <p role="alert" className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
              {sessionsError}
            </p>
          )}
          {sessionsLoading && (
            <p className="mt-3 text-sm text-stone-500">جارٍ تحميل الجلسات…</p>
          )}
          {!sessionsLoading && sessions.length === 0 && !sessionsError && (
            <p className="mt-3 text-sm text-stone-500">لا توجد جلسات مسجلة.</p>
          )}
          <ul className="mt-3 space-y-2">
            {sessions.map((session) => (
              <li
                key={session.id}
                className={`rounded-2xl border p-3 text-xs ${
                  session.current
                    ? 'border-emerald-200 bg-emerald-50'
                    : 'border-stone-200 bg-stone-50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-stone-800">
                    {clientClassLabel(session.clientClass)} ·{' '}
                    {transportLabel(session.transport)}
                    {session.current ? ' · هذه الجلسة' : ''}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-bold ${
                      session.active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    {session.active ? 'نشطة' : 'منتهية'}
                  </span>
                </div>
                <p className="mt-1 text-stone-500">
                  بدأت: {new Date(session.authenticatedAt).toLocaleString('ar-SY')}
                  {' · '}تنتهي: {new Date(session.absoluteExpiresAt).toLocaleString('ar-SY')}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (!window.confirm('تسجيل الخروج من هذه الجلسة؟')) return;
                void logout();
              }}
              className="rounded-2xl bg-stone-800 px-4 py-2 text-sm font-bold text-white"
            >
              خروج من هذه الجلسة
            </button>
            <button
              type="button"
              onClick={() => {
                if (!window.confirm('إنهاء كل الجلسات على كل الأجهزة؟')) return;
                void logoutAllDevices().catch((err) => {
                  setSessionsError(errorMessage(err));
                });
              }}
              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-bold text-rose-800"
            >
              خروج من كل الأجهزة
            </button>
          </div>
        </section>

        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-stone-900">تغيير رقم الهاتف</h2>
          <p className="mt-1 text-xs leading-5 text-stone-500">
            طلب موثّق، وليس تعديلاً فورياً. الرقم الحالي:
            <span dir="ltr" className="mx-1 font-mono font-bold text-stone-700">
              {currentUser.phone || 'غير مسجل'}
            </span>
          </p>

          {phoneError && (
            <p role="alert" className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
              {phoneError}
            </p>
          )}
          {phoneNotice && (
            <p role="status" className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              {phoneNotice}
            </p>
          )}

          <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={requestPhoneChange}>
            <input
              value={newPhone}
              onChange={(event) => setNewPhone(event.target.value)}
              placeholder="رقم الهاتف الجديد"
              inputMode="tel"
              dir="ltr"
              className="flex-1 rounded-2xl border border-stone-300 px-4 py-2.5 text-sm"
              required
            />
            <button
              type="submit"
              disabled={phoneBusy || !currentUser.phone}
              className="rounded-2xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {phoneBusy ? 'جارٍ الإرسال…' : 'طلب التغيير'}
            </button>
          </form>

          <details className="mt-4 rounded-2xl bg-stone-50 p-3">
            <summary className="cursor-pointer text-sm font-bold text-stone-700">
              لديّ رمز إعداد لتغيير الهاتف
            </summary>
            <form className="mt-3 space-y-2" onSubmit={completePhoneChange}>
              {setupError && (
                <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-900">
                  {setupError}
                </p>
              )}
              {setupNotice && (
                <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  {setupNotice}
                </p>
              )}
              <input
                value={setupToken}
                onChange={(event) => setSetupToken(event.target.value)}
                placeholder="رمز الإعداد"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="password"
                value={setupPassword}
                onChange={(event) => setSetupPassword(event.target.value)}
                placeholder="كلمة المرور الجديدة"
                autoComplete="new-password"
                minLength={6}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                required
              />
              <button
                type="submit"
                disabled={setupBusy}
                className="rounded-xl bg-stone-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {setupBusy ? 'جارٍ الإكمال…' : 'إكمال التغيير'}
              </button>
            </form>
          </details>
        </section>
      </div>

      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-stone-900">الخصوصية والبيانات</h2>
        <div className="mt-3 grid gap-3 text-sm leading-6 text-stone-600 sm:grid-cols-3">
          <div className="rounded-2xl bg-stone-50 p-3">
            <p className="font-bold text-stone-800">لا رموز في المتصفح</p>
            <p className="mt-1 text-xs">
              جلسة الدخول في كوكي HttpOnly غير قابل للقراءة من JavaScript.
            </p>
          </div>
          <div className="rounded-2xl bg-stone-50 p-3">
            <p className="font-bold text-stone-800">كشف تدريجي</p>
            <p className="mt-1 text-xs">
              الهوية والهاتف ونقطة اللقاء تُشارك بموافقات منفصلة قابلة للسحب.
            </p>
          </div>
          <div className="rounded-2xl bg-stone-50 p-3">
            <p className="font-bold text-stone-800">مسافة تقريبية</p>
            <p className="mt-1 text-xs">
              نطاقات الحي فقط؛ لا تُحسب من موقعك الشخصي ولا تُعرض إحداثياتك.
            </p>
          </div>
        </div>
      </section>

      <EditProfileModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          await refreshProfile();
        }}
      />
      <SupportTicketModal
        isOpen={supportOpen}
        onClose={() => setSupportOpen(false)}
      />
    </div>
  );
}
