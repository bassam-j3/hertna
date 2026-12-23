import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AuthService } from '../services/authService';
import { RatingService } from '../services/communityService';
import { errorMessage } from '../services/apiClient';
import { EditProfileModal } from '../components/profile/EditProfileModal';
import { SupportTicketModal } from '../components/profile/SupportTicketModal';
import { useVisibleRefresh } from '../hooks/useVisibleRefresh';
import { roleLabel } from '../utils/roles';
import { clientClassLabel, transportLabel } from '../utils/labels';
import type { AuthSession, Reputation } from '../types';
import { Icon } from '../components/ui/Icon';
import { SegmentedToggle } from '../components/ui/SegmentedToggle';
import { setTheme, useTheme } from '../utils/theme';

export function ProfileView() {
  const {
    currentUser,
    refreshProfile,
    logout,
    logoutAllDevices,
    ensureCsrf,
    isCommittee,
    isSuperAdmin,
    restriction,
  } = useAuth();
  const { choice: themeChoice } = useTheme();
  const navigate = useNavigate();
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
  const userId = currentUser?.id;
  const shownUserId = useRef(userId);
  shownUserId.current = userId;
  const loadReputation = useCallback(
    async (silent: boolean) => {
      if (!userId) return;
      try {
        const row = await RatingService.reputation(userId);
        if (shownUserId.current !== userId) return;
        setReputation(row);
        setReputationError(null);
      } catch (err) {
        // A failed silent read keeps the numbers on screen.
        if (!silent && shownUserId.current === userId) {
          setReputationError(errorMessage(err));
        }
      }
    },
    [userId],
  );
  useEffect(() => {
    setReputation(null);
    setReputationError(null);
    void loadReputation(false);
  }, [loadReputation]);
  // A rating received meanwhile shows up without signing in again.
  useVisibleRefresh(useCallback(() => void loadReputation(true), [loadReputation]));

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

  const signOut = async () => {
    await logout();
    navigate('/');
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
      <section className="panel overflow-hidden">
        <div aria-hidden="true" className="h-20 bg-primary/12" />
        <div className="px-5 pb-5 sm:px-7">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
            <div className="flex min-w-0 items-end gap-4">
              <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-card bg-primary-soft text-3xl font-extrabold text-primary-deep shadow-sm">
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
              <div className="min-w-0 pt-12">
                <h1 className="truncate text-2xl font-extrabold text-ink">
                  {currentUser.name}
                </h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                  <span className="rounded-full bg-container px-2.5 py-1 font-bold text-ink-2">
                    {roleLabel(currentUser.role)}
                  </span>
                  {currentUser.phoneVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 font-bold text-primary-deep">
                      <span className="material-symbols-outlined text-sm">verified</span>
                      هاتف موثّق
                    </span>
                  ) : (
                    <span className="rounded-full bg-warn-soft px-2.5 py-1 font-bold text-on-warn-soft">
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
                disabled={restriction !== null}
                title={restriction ?? undefined}
                className="btn btn-outline"
              >
                تعديل الملف
              </button>
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                disabled={restriction !== null}
                title={restriction ?? undefined}
                className="btn btn-neutral"
              >
                الدعم
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="btn btn-danger"
              >
                <Icon name="logout" className="-scale-x-100 text-lg leading-none" />
                تسجيل الخروج
              </button>
            </div>
          </div>

          {currentUser.bio && (
            <p className="mt-4 max-w-2xl text-sm leading-7 text-ink-2">
              {currentUser.bio}
            </p>
          )}

          {currentUser.warnings > 0 && (
            <div className="mt-4 rounded-2xl border border-accent/40 bg-warn-soft px-4 py-3 text-sm text-on-warn-soft">
              لديك {currentUser.warnings} تنبيه إشرافي. التفاصيل لا تُختلق هنا؛
              يمكن طلبها عبر الدعم.
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl bg-low p-3">
              <p className="text-xs text-ink-2">التقييم الموثّق</p>
              <p className="mt-1 text-lg font-extrabold text-ink">{ratingText}</p>
              <p className="text-[11px] text-ink-2" data-testid="reputation-count">
                {reputation ? `${reputation.ratingCount} تقييم` : reputationError ?? 'جارٍ التحميل'}
              </p>
            </div>
            <div className="rounded-2xl bg-low p-3">
              <p className="text-xs text-ink-2">مساعدات مكتملة</p>
              <p className="mt-1 text-lg font-extrabold text-ink">{reputation ? reputation.completedHelpCount : '…'}</p>
              <p className="text-[11px] text-ink-2">إتمام ثنائي فقط</p>
            </div>
            <div className="rounded-2xl bg-low p-3">
              <p className="text-xs text-ink-2">طلباتي</p>
              <p className="mt-1 text-lg font-extrabold text-ink">{currentUser._count.posts}</p>
              <p className="text-[11px] text-ink-2">كل الحالات</p>
            </div>
            <div className="rounded-2xl bg-low p-3">
              <p className="text-xs text-ink-2">عضو منذ</p>
              <p className="mt-1 text-sm font-extrabold text-ink">
                {new Date(currentUser.joinedDate).toLocaleDateString('ar-SY')}
              </p>
              <p className="text-[11px] text-ink-2">
                {currentUser.city || 'مدينة غير محددة'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {isCommittee && (
        <Link
          to="/admin"
          className="flex items-center justify-between gap-3 rounded-3xl border border-accent/40 bg-warn-soft p-4 text-sm font-bold text-on-warn-soft hover:bg-warn-soft"
        >
          <span className="flex items-center gap-2">
            <span className="material-symbols-outlined">admin_panel_settings</span>
            {isSuperAdmin ? 'لوحة إدارة النظام' : 'لوحة لجنة الحي'}
          </span>
          <span className="material-symbols-outlined">arrow_back</span>
        </Link>
      )}

      <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">المظهر</h2>
          <p className="mt-0.5 text-xs leading-5 text-ink-2">
            يُحفظ اختيارك على هذا المتصفح فقط.
          </p>
        </div>
        <div className="w-full sm:w-96">
          <SegmentedToggle
            label="المظهر"
            value={themeChoice}
            onChange={setTheme}
            segments={[
              { value: 'light', label: 'فاتح', icon: 'light_mode' },
              { value: 'dark', label: 'داكن', icon: 'dark_mode' },
              { value: 'system', label: 'الجهاز', icon: 'contrast' },
            ]}
          />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">الجلسات النشطة</h2>
              <p className="mt-1 text-xs leading-5 text-ink-2">
                لا توجد واجهة لإبطال جلسة منفردة؛ الخادم يوفر إنهاء الجلسة الحالية
                أو كل الجلسات.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="rounded-xl border border-field-line px-3 py-1.5 text-xs font-bold text-ink-2"
            >
              تحديث
            </button>
          </div>

          {sessionsError && (
            <p role="alert" className="mt-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
              {sessionsError}
            </p>
          )}
          {sessionsLoading && (
            <p className="mt-3 text-sm text-ink-2">جارٍ تحميل الجلسات…</p>
          )}
          {!sessionsLoading && sessions.length === 0 && !sessionsError && (
            <p className="mt-3 text-sm text-ink-2">لا توجد جلسات مسجلة.</p>
          )}
          <ul className="mt-3 space-y-2">
            {sessions.map((session) => (
              <li
                key={session.id}
                className={`rounded-2xl border p-3 text-xs ${
                  session.current
                    ? 'border-primary/40 bg-primary-soft'
                    : 'border-line bg-low'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-ink">
                    {clientClassLabel(session.clientClass)} ·{' '}
                    {transportLabel(session.transport)}
                    {session.current ? ' · هذه الجلسة' : ''}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-bold ${
                      session.active
                        ? 'bg-primary-soft text-primary-deep'
                        : 'bg-high text-ink-2'
                    }`}
                  >
                    {session.active ? 'نشطة' : 'منتهية'}
                  </span>
                </div>
                <p className="mt-1 text-ink-2">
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
                if (!window.confirm('إنهاء كل الجلسات على كل الأجهزة؟')) return;
                void logoutAllDevices().catch((err) => {
                  setSessionsError(errorMessage(err));
                });
              }}
              className="btn btn-danger"
            >
              تسجيل الخروج من كل الأجهزة
            </button>
          </div>
        </section>

        <section className="panel p-5">
          <h2 className="text-lg font-bold text-ink">تغيير رقم الهاتف</h2>
          <p className="mt-1 text-xs leading-5 text-ink-2">
            طلب موثّق، وليس تعديلاً فورياً. الرقم الحالي:
            <span dir="ltr" className="mx-1 font-mono font-bold text-ink-2">
              {currentUser.phone || 'غير مسجل'}
            </span>
          </p>

          {phoneError && (
            <p role="alert" className="mt-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
              {phoneError}
            </p>
          )}
          {phoneNotice && (
            <p role="status" className="mt-3 rounded-2xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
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
              className="field min-w-0 flex-1"
              required
            />
            <button
              type="submit"
              disabled={phoneBusy || !currentUser.phone}
              className="btn btn-primary"
            >
              {phoneBusy ? 'جارٍ الإرسال…' : 'طلب التغيير'}
            </button>
          </form>

          <details className="mt-4 rounded-2xl bg-low p-3">
            <summary className="cursor-pointer text-sm font-bold text-ink-2">
              لديّ رمز إعداد لتغيير الهاتف
            </summary>
            <form className="mt-3 space-y-2" onSubmit={completePhoneChange}>
              {setupError && (
                <p role="alert" className="rounded-xl bg-error-soft px-3 py-2 text-xs text-on-error-soft">
                  {setupError}
                </p>
              )}
              {setupNotice && (
                <p role="status" className="rounded-xl bg-primary-soft px-3 py-2 text-xs text-primary-deep">
                  {setupNotice}
                </p>
              )}
              <input
                value={setupToken}
                onChange={(event) => setSetupToken(event.target.value)}
                placeholder="رمز الإعداد"
                className="field"
                required
              />
              <input
                type="password"
                value={setupPassword}
                onChange={(event) => setSetupPassword(event.target.value)}
                placeholder="كلمة المرور الجديدة"
                autoComplete="new-password"
                minLength={6}
                className="field"
                required
              />
              <button
                type="submit"
                disabled={setupBusy}
                className="rounded-xl bg-high px-4 py-2 text-xs font-bold text-ink disabled:opacity-60"
              >
                {setupBusy ? 'جارٍ الإكمال…' : 'إكمال التغيير'}
              </button>
            </form>
          </details>
        </section>
      </div>

      <section className="panel p-5">
        <h2 className="text-lg font-bold text-ink">الخصوصية والبيانات</h2>
        <div className="mt-3 grid gap-3 text-sm leading-6 text-ink-2 sm:grid-cols-3">
          <div className="rounded-2xl bg-low p-3">
            <p className="font-bold text-ink">لا رموز في المتصفح</p>
            <p className="mt-1 text-xs">
              جلسة الدخول في كوكي HttpOnly غير قابل للقراءة من JavaScript.
            </p>
          </div>
          <div className="rounded-2xl bg-low p-3">
            <p className="font-bold text-ink">كشف تدريجي</p>
            <p className="mt-1 text-xs">
              الهوية والهاتف ونقطة اللقاء تُشارك بموافقات منفصلة قابلة للسحب.
            </p>
          </div>
          <div className="rounded-2xl bg-low p-3">
            <p className="font-bold text-ink">مسافة تقريبية</p>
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
