import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AdminService } from '../../services/adminService';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';
import { purposeLabel, statusLabel } from '../../utils/labels';
import type { InvitationRecord, IssuedSecretResponse } from '../../types';

interface ChallengeState {
  id: string;
  token: string;
  verified: boolean;
}

const inputClass =
  'w-full rounded-xl border border-field-line bg-card px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

function StatusPill({ status }: { status: string }) {
  const tone =
    status === 'ACTIVE'
      ? 'bg-primary-soft text-primary-deep'
      : status === 'CONSUMED'
        ? 'bg-high text-ink-2'
        : 'bg-container text-ink-2';
  return (
    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${tone}`}>
      {statusLabel(status)}
    </span>
  );
}

export function AdminInvitationsPanel() {
  const { neighborhoods, isSuperAdmin, currentUser, ensureCsrf } = useAuth();
  const [rows, setRows] = useState<InvitationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [phone, setPhone] = useState('');
  const [neighborhoodId, setNeighborhoodId] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [created, setCreated] = useState<IssuedSecretResponse | null>(null);
  const [challenges, setChallenges] = useState<Record<string, ChallengeState>>({});
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [setups, setSetups] = useState<Record<string, IssuedSecretResponse>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await AdminService.invitations());
    } catch (err) {
      setRows([]);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  useEffect(() => {
    if (!neighborhoodId && neighborhoods.length > 0) {
      setNeighborhoodId(neighborhoods[0].id);
    }
  }, [neighborhoods, neighborhoodId]);

  const createInvitation = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateBusy(true);
    setError(null);
    setCreated(null);
    try {
      await ensureCsrf();
      const response = await AuthService.issueInvitation(phone.trim(), neighborhoodId);
      setCreated(response);
      setPhone('');
      setVersion((value) => value + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreateBusy(false);
    }
  };

  const issueChallenge = async (invitation: InvitationRecord) => {
    setBusyId(invitation.id);
    setError(null);
    setRowError((current) => ({ ...current, [invitation.id]: '' }));
    try {
      await ensureCsrf();
      const response = await AuthService.issueChallenge({
        purpose: 'ADMISSION',
        invitationId: invitation.id,
      });
      setChallenges((current) => ({
        ...current,
        [invitation.id]: {
          id: response.id,
          token: response.challengeToken,
          verified: false,
        },
      }));
    } catch (err) {
      setRowError((current) => ({
        ...current,
        [invitation.id]: errorMessage(err),
      }));
    } finally {
      setBusyId(null);
    }
  };

  const verify = async (invitation: InvitationRecord) => {
    const challenge = challenges[invitation.id];
    const code = codes[invitation.id]?.trim();
    if (!challenge || !code) return;
    setBusyId(invitation.id);
    setError(null);
    setRowError((current) => ({ ...current, [invitation.id]: '' }));
    try {
      await ensureCsrf();
      await AuthService.verifyChallenge(
        challenge.id,
        code,
        'IN_PERSON_VERIFICATION',
      );
      setChallenges((current) => ({
        ...current,
        [invitation.id]: { ...challenge, verified: true },
      }));
      setCodes((current) => ({ ...current, [invitation.id]: '' }));
    } catch (err) {
      setRowError((current) => ({
        ...current,
        [invitation.id]: errorMessage(err),
      }));
    } finally {
      setBusyId(null);
    }
  };

  const issueSetup = async (invitation: InvitationRecord) => {
    setBusyId(invitation.id);
    setError(null);
    setRowError((current) => ({ ...current, [invitation.id]: '' }));
    try {
      await ensureCsrf();
      const response = await AuthService.issueInvitationSetup(invitation.id);
      setSetups((current) => ({ ...current, [invitation.id]: response }));
    } catch (err) {
      setRowError((current) => ({
        ...current,
        [invitation.id]: errorMessage(err),
      }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink">دعوات الانضمام</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">
            الدعوة ليست كلمة مرور. التفعيل يحتاج تحقق هاتف موثّقاً ثم رمز إعداد
            يُسلَّم لمرة واحدة. لا يوجد تسجيل مفتوح.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVersion((value) => value + 1)}
          className="rounded-2xl border border-field-line px-3 py-2 text-xs font-bold text-ink-2"
        >
          تحديث
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      {isSuperAdmin ? (
        <form
          onSubmit={createInvitation}
          className="rounded-2xl border border-line bg-card p-4 shadow-sm"
        >
          <h3 className="text-sm font-bold text-ink">إصدار دعوة جديدة</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
              هاتف المدعو
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className={inputClass}
                inputMode="tel"
                dir="ltr"
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
              الحي
              <select
                value={neighborhoodId}
                onChange={(event) => setNeighborhoodId(event.target.value)}
                className={inputClass}
                required
              >
                {neighborhoods.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} — {row.city}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={createBusy}
              className="self-end rounded-xl bg-primary-fill px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {createBusy ? 'جارٍ الإصدار…' : 'إصدار دعوة'}
            </button>
          </div>
          {created?.invitationToken && (
            <div className="mt-3 rounded-2xl border border-accent/40 bg-warn-soft p-3 text-xs leading-6 text-on-warn-soft">
              <p className="font-bold">رمز الدعوة (يظهر مرة واحدة):</p>
              <code className="mt-1 block select-all break-all rounded-lg bg-card px-2 py-1 font-mono">
                {created.invitationToken}
              </code>
              <p className="mt-1">
                لا يُخزن في هذه الصفحة بعد التحديث. سلّمه للشخص عبر قناة موثوقة.
              </p>
            </div>
          )}
        </form>
      ) : (
        <div className="rounded-2xl border border-line bg-high px-4 py-3 text-sm text-ink-2">
          صلاحيتك تسمح بعرض دعوات أحيائك ومتابعة التحقق، لكن إصدار دعوة جديدة
          مقصور على إدارة النظام.
        </div>
      )}

      {loading && rows.length === 0 && (
        <p className="rounded-2xl bg-container px-4 py-3 text-sm text-ink-2">جارٍ التحميل…</p>
      )}
      {!loading && !error && rows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-field-line bg-card p-6 text-center text-sm text-ink-2">
          لا توجد دعوات ضمن نطاقك.
        </div>
      )}

      <div className="grid gap-3">
        {rows.map((row) => {
          const challenge = challenges[row.id];
          const setup = setups[row.id];
          return (
            <article key={row.id} className="rounded-2xl border border-line bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={row.status} />
                    <span className="rounded-full bg-container px-2.5 py-1 text-[11px] text-ink-2">
                      {purposeLabel(row.purpose)}
                    </span>
                    {row.consumedAt && (
                      <span className="text-[11px] text-ink-2">مستهلكة</span>
                    )}
                  </div>
                  <p className="mt-2 font-mono text-xs text-ink-2" dir="ltr">
                    {row.normalizedPhone}
                  </p>
                  <p className="mt-1 text-xs text-ink-2">
                    الحي: {neighborhoods.find((n) => n.id === row.neighborhoodId)?.name ?? row.neighborhoodId}
                    {' · '}تنتهي: {new Date(row.expiresAt).toLocaleString('ar-SY')}
                  </p>
                  {row.subjectUserId && (
                    <p className="mt-1 break-all font-mono text-[10px] text-ink-2">
                      subject: {row.subjectUserId}
                    </p>
                  )}
                </div>
                <span className="text-[10px] text-ink-2" title="لن يعرض الاسم إن لم يقدمه الخادم">
                  #{row.id.slice(0, 8)}
                </span>
              </div>

              {rowError[row.id] && (
                <p role="alert" className="mt-2 rounded-xl bg-error-soft px-3 py-2 text-xs text-on-error-soft">
                  {rowError[row.id]}
                </p>
              )}

              {row.status === 'ACTIVE' && (
                <div className="mt-3 space-y-2 rounded-2xl bg-low p-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void issueChallenge(row)}
                      className="rounded-xl bg-high px-3 py-2 text-xs font-bold text-ink disabled:opacity-50"
                    >
                      {challenge ? 'إصدار تحدي جديد' : 'إصدار تحقق هاتف'}
                    </button>
                    {challenge?.verified && isSuperAdmin && (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void issueSetup(row)}
                        className="rounded-xl bg-primary-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        إصدار رمز الإعداد
                      </button>
                    )}
                  </div>

                  {challenge && (
                    <div className="rounded-xl border border-accent/40 bg-warn-soft p-2 text-xs text-on-warn-soft">
                      <p>
                        التحدي <span className="font-mono">{challenge.id.slice(0, 8)}</span>
                        {' · '}
                        {challenge.verified ? 'تم التحقق' : 'بانتظار التحقق'}
                      </p>
                      <code className="mt-1 block select-all break-all rounded bg-card px-2 py-1 font-mono">
                        {challenge.token}
                      </code>
                      {!challenge.verified && (
                        <div className="mt-2 flex flex-col gap-1 sm:flex-row">
                          <input
                            value={codes[row.id] ?? ''}
                            onChange={(event) =>
                              setCodes((current) => ({
                                ...current,
                                [row.id]: event.target.value,
                              }))
                            }
                            placeholder="رمز التحقق"
                            className="flex-1 rounded-lg border border-accent/40 px-2 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyId !== null || !(codes[row.id] ?? '').trim()}
                            onClick={() => void verify(row)}
                            className="rounded-lg bg-secondary px-3 py-1.5 text-xs font-bold text-on-secondary disabled:opacity-50"
                          >
                            تحقق
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {setup?.setupToken && isSuperAdmin && (
                    <div className="rounded-xl border border-primary/40 bg-primary-soft p-2 text-xs leading-6 text-primary-deep">
                      <p className="font-bold">رمز إعداد الاعتماد (مرة واحدة):</p>
                      <code className="mt-1 block select-all break-all rounded bg-card px-2 py-1 font-mono">
                        {setup.setupToken}
                      </code>
                    </div>
                  )}
                  {challenge?.verified && !isSuperAdmin && (
                    <p className="text-[11px] leading-5 text-ink-2">
                      تم التحقق من الهاتف. إصدار رمز الإعداد مقصور على إدارة
                      النظام؛ لن نعرض زراً سيرفضه الخادم.
                    </p>
                  )}
                  {challenge?.verified && isSuperAdmin && !setups[row.id]?.setupToken && (
                    <p className="text-[11px] text-ink-2">
                      بعد التحقق، أصدر رمز الإعداد وسلّمه للمستخدم. لا تعرض كلمة
                      المرور.
                    </p>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <p className="text-[11px] leading-5 text-ink-2">
        أنت تتصرف باسم {currentUser?.name ?? 'مستخدم إداري'}. كل إجراء يتحقق من
        الصلاحية والحي على الخادم؛ الإخفاء هنا ليس بديلاً عن الخادم.
      </p>
    </section>
  );
}
