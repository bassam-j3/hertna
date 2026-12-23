import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AdminService } from '../../services/adminService';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';
import { useVisibleRefresh } from '../../hooks/useVisibleRefresh';
import { statusLabel } from '../../utils/labels';
import type { RecoveryRecord } from '../../types';
import { Notice } from '../ui/Notice';

interface ChallengeState {
  id: string;
  token: string;
  verified: boolean;
}

interface EvidenceState {
  attestorId: string;
  attestationReference: string;
  relationshipEstablishedAt: string;
  attestorPhoneVerifiedAt: string;
  useLostPhoneForExisting: boolean;
}

const inputClass =
  'w-full rounded-xl border border-field-line bg-card px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

const MODE_LABELS: Record<string, string> = {
  REGISTERED_PHONE: 'استرداد بالهاتف المسجل',
  LOST_PHONE: 'فقدان الهاتف',
  PHONE_CHANGE: 'تغيير رقم الهاتف',
};

const emptyEvidence = (): EvidenceState => ({
  attestorId: '',
  attestationReference: '',
  relationshipEstablishedAt: '',
  attestorPhoneVerifiedAt: '',
  useLostPhoneForExisting: false,
});

const isPending = (row: RecoveryRecord) =>
  row.status === 'OPEN' || row.status === 'VERIFIED';

/** Short case reference; the mobile app shows the user the same one. */
const caseReference = (id: string) => id.slice(0, 8).toUpperCase();

type ChallengePurpose = 'RECOVERY' | 'PHONE_CHANGE_EXISTING' | 'PHONE_CHANGE_NEW';

export function AdminRecoveriesPanel({
  phoneChangesOnly = false,
}: {
  phoneChangesOnly?: boolean;
}) {
  const { currentUser, neighborhoods, isSuperAdmin, ensureCsrf } = useAuth();
  const [rows, setRows] = useState<RecoveryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [challenges, setChallenges] = useState<
    Record<string, Partial<Record<ChallengePurpose, ChallengeState>>>
  >({});
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [setups, setSetups] = useState<Record<string, string>>({});
  const [evidence, setEvidence] = useState<Record<string, EvidenceState>>({});

  // Only the newest read may write the rows, so a slow silent read can never
  // undo the reload that follows an approval.
  const latestRead = useRef(0);
  const visibleRead = useRef(false);

  const load = useCallback(
    async (silent: boolean) => {
      // Never let a silent read replace one the user is waiting for.
      if (silent && visibleRead.current) return;
      const ticket = ++latestRead.current;
      if (!silent) {
        visibleRead.current = true;
        setLoading(true);
        setError(null);
      }
      try {
        const next = phoneChangesOnly
          ? await AdminService.phoneChanges()
          : await AdminService.recoveries();
        if (ticket !== latestRead.current) return;
        setRows(next);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (ticket !== latestRead.current) return;
        // A failed silent read keeps the rows; the next one corrects them.
        if (!silent) {
          setRows([]);
          setError(errorMessage(err));
        }
        setLoading(false);
      } finally {
        if (ticket === latestRead.current) visibleRead.current = false;
      }
    },
    [phoneChangesOnly],
  );

  useEffect(() => {
    void load(false);
    return () => {
      latestRead.current += 1;
      visibleRead.current = false;
    };
  }, [load, version]);

  const refreshSilently = useCallback(() => void load(true), [load]);
  useVisibleRefresh(refreshSilently);

  // Pending cases first, newest first within each group (server order). A case
  // whose one-time setup token is on screen stays with them.
  const scopeNames = neighborhoods
    .filter((row) =>
      currentUser?.capabilities?.committeeNeighborhoodIds?.includes(row.id),
    )
    .map((row) => row.name)
    .join('، ');

  const isOnTop = (row: RecoveryRecord) => isPending(row) || Boolean(setups[row.id]);
  const orderedRows = [
    ...rows.filter(isOnTop),
    ...rows.filter((row) => !isOnTop(row)),
  ];

  const patchChallenge = (
    rowId: string,
    purpose: ChallengePurpose,
    challenge: ChallengeState,
  ) => {
    setChallenges((current) => ({
      ...current,
      [rowId]: { ...(current[rowId] ?? {}), [purpose]: challenge },
    }));
  };

  const issue = async (row: RecoveryRecord, purpose: ChallengePurpose) => {
    setBusyId(row.id);
    setError(null);
    setRowError((current) => ({ ...current, [row.id]: '' }));
    try {
      await ensureCsrf();
      const response = await AuthService.issueChallenge({
        purpose,
        recoveryCaseId: row.id,
      });
      patchChallenge(row.id, purpose, {
        id: response.id,
        token: response.challengeToken,
        verified: false,
      });
    } catch (err) {
      setRowError((current) => ({ ...current, [row.id]: errorMessage(err) }));
    } finally {
      setBusyId(null);
    }
  };

  const verify = async (row: RecoveryRecord, purpose: ChallengePurpose) => {
    const challenge = challenges[row.id]?.[purpose];
    const key = `${row.id}:${purpose}`;
    const code = codes[key]?.trim();
    if (!challenge || !code) return;
    setBusyId(row.id);
    setError(null);
    setRowError((current) => ({ ...current, [row.id]: '' }));
    try {
      await ensureCsrf();
      await AuthService.verifyChallenge(
        challenge.id,
        code,
        'IN_PERSON_VERIFICATION',
      );
      patchChallenge(row.id, purpose, { ...challenge, verified: true });
      setCodes((current) => ({ ...current, [key]: '' }));
    } catch (err) {
      setRowError((current) => ({ ...current, [row.id]: errorMessage(err) }));
    } finally {
      setBusyId(null);
    }
  };

  const authorize = async (row: RecoveryRecord) => {
    if (!isSuperAdmin) {
      setRowError((current) => ({
        ...current,
        [row.id]: 'اعتماد الاسترداد مقصور على إدارة النظام.',
      }));
      return;
    }
    const form = evidence[row.id] ?? emptyEvidence();
    const recoveryChallenge = challenges[row.id]?.RECOVERY;
    const existingChallenge = challenges[row.id]?.PHONE_CHANGE_EXISTING;
    const newChallenge = challenges[row.id]?.PHONE_CHANGE_NEW;
    const body: Record<string, unknown> = {
      verificationReference: 'SUPERVISED_FRONTEND_EVIDENCE',
    };
    setBusyId(row.id);
    setError(null);
    setRowError((current) => ({ ...current, [row.id]: '' }));
    try {
      await ensureCsrf();
      if (row.mode === 'REGISTERED_PHONE') {
        if (!recoveryChallenge?.verified) {
          throw new Error('تحقق أولاً من تحدي الاسترداد.');
        }
        body.proofChallengeId = recoveryChallenge.id;
      } else if (row.mode === 'LOST_PHONE') {
        if (
          !form.attestorId.trim() ||
          !form.attestationReference.trim() ||
          !form.relationshipEstablishedAt
        ) {
          throw new Error(
            'فقدان الهاتف يحتاج شاهداً ومرجع توكيل وتاريخ علاقة سابقة لفتح الحالة.',
          );
        }
        body.attestorId = form.attestorId.trim();
        body.attestationReference = form.attestationReference.trim();
        body.relationshipEstablishedAt = new Date(
          form.relationshipEstablishedAt,
        ).toISOString();
        if (form.attestorPhoneVerifiedAt) {
          body.attestorPhoneVerifiedAt = new Date(
            form.attestorPhoneVerifiedAt,
          ).toISOString();
        }
      } else if (row.mode === 'PHONE_CHANGE') {
        if (!newChallenge?.verified) {
          throw new Error('تحقق أولاً من تحدي الهاتف الجديد.');
        }
        body.newProofChallengeId = newChallenge.id;
        if (existingChallenge?.verified) {
          body.existingProofChallengeId = existingChallenge.id;
        } else if (form.useLostPhoneForExisting) {
          body.existingPhoneProofId = null;
          body.useLostPhoneForExisting = true;
          if (
            !form.attestorId.trim() ||
            !form.attestationReference.trim() ||
            !form.relationshipEstablishedAt
          ) {
            throw new Error(
              'اخترت إثبات الهاتف القديم بشاهد؛ أكمل بيانات الشاهد والتوكيل.',
            );
          }
          body.attestorId = form.attestorId.trim();
          body.attestationReference = form.attestationReference.trim();
          body.relationshipEstablishedAt = new Date(
            form.relationshipEstablishedAt,
          ).toISOString();
          if (form.attestorPhoneVerifiedAt) {
            body.attestorPhoneVerifiedAt = new Date(
              form.attestorPhoneVerifiedAt,
            ).toISOString();
          }
        }
      }
      const response =
        row.mode === 'PHONE_CHANGE'
          ? await AuthService.authorizePhoneChange(row.id, body)
          : await AuthService.authorizeRecovery(row.id, body);
      const setupToken = (response as { setupToken?: string })?.setupToken;
      if (setupToken) {
        setSetups((current) => ({ ...current, [row.id]: setupToken }));
      }
      setVersion((value) => value + 1);
    } catch (err) {
      setRowError((current) => ({ ...current, [row.id]: errorMessage(err) }));
    } finally {
      setBusyId(null);
    }
  };

  const updateEvidence = (id: string, patch: Partial<EvidenceState>) => {
    setEvidence((current) => ({
      ...current,
      [id]: { ...(current[id] ?? emptyEvidence()), ...patch },
    }));
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink">
            {phoneChangesOnly ? 'تغييرات الهاتف' : 'حالات الاسترداد'}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">
            الاسترداد لا يُفتح بكلمة مرور فقط. التحقق والاعتماد مساران منفصلان،
            ورمز الإعداد يظهر مرة واحدة.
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

      {!isSuperAdmin && (
        <Notice tone="neutral">
          تعرض هذه القائمة طلبات أحيائك للاطلاع فقط. تتولى إدارة النظام التحقق
          والاعتماد وإصدار رمز الإعداد.
        </Notice>
      )}

      {loading && rows.length === 0 && (
        <p className="rounded-2xl bg-container px-4 py-3 text-sm text-ink-2">جارٍ التحميل…</p>
      )}
      {!loading && !error && rows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-field-line bg-card p-6 text-center text-sm text-ink-2">
          {isSuperAdmin
            ? 'لا توجد طلبات استرداد أو تغيير هاتف في أي حي.'
            : `لا توجد طلبات في أحيائك: ${scopeNames || 'لا يوجد تكليف ساري'}. طلبات الأحياء الأخرى تظهر للجانها ولإدارة النظام.`}
        </div>
      )}

      <div className="grid gap-3">
        {orderedRows.map((row) => {
          const challengeSet = challenges[row.id] ?? {};
          const form = evidence[row.id] ?? emptyEvidence();
          const closed =
            row.consumedAt !== null ||
            row.revokedAt !== null ||
            ['CONSUMED', 'REVOKED', 'EXPIRED'].includes(row.status);
          return (
            <article
              key={row.id}
              data-testid="recovery-case"
              data-case-id={row.id}
              className="rounded-2xl border border-line bg-card p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-container px-2.5 py-1 text-[11px] font-bold text-ink-2">
                      {MODE_LABELS[row.mode] ?? row.mode}
                    </span>
                    <span className="rounded-full bg-warn-soft px-2.5 py-1 text-[11px] font-bold text-on-warn-soft">
                      {statusLabel(row.status)}
                    </span>
                    {closed && (
                      <span className="rounded-full bg-high px-2.5 py-1 text-[11px] text-ink-2">
                        مغلقة
                      </span>
                    )}
                  </div>
                  {row.subjectName && (
                    <p className="mt-2 text-sm font-bold text-ink">{row.subjectName}</p>
                  )}
                  <p className="mt-2 font-mono text-xs text-ink-2" dir="ltr">
                    {row.normalizedPhone}
                    {row.newNormalizedPhone ? ` → ${row.newNormalizedPhone}` : ''}
                  </p>
                  <p className="mt-1 text-xs text-ink-2">
                    {neighborhoods.find((n) => n.id === row.neighborhoodId)?.name ?? row.neighborhoodId}
                    {' · '}أُنشئت: {new Date(row.createdAt).toLocaleString('ar-SY')}
                    {' · '}تنتهي: {new Date(row.expiresAt).toLocaleString('ar-SY')}
                  </p>
                  {row.authorizedAt && (
                    <p className="mt-1 text-[11px] text-primary-deep">
                      اعتماد موثّق: {new Date(row.authorizedAt).toLocaleString('ar-SY')}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-container px-2.5 py-1 text-xs font-bold text-ink">
                  المرجع: <bdi>{caseReference(row.id)}</bdi>
                </span>
              </div>

              {isSuperAdmin && row.newPhoneInUse === true && !closed && (
                <Notice tone="warning" icon="warning" className="mt-3">
                  الرقم الجديد المطلوب مرتبط بحساب آخر، ولا يمكن اعتماد هذا الطلب
                  به.
                </Notice>
              )}

              {rowError[row.id] && (
                <p role="alert" className="mt-2 rounded-xl bg-error-soft px-3 py-2 text-xs text-on-error-soft">
                  {rowError[row.id]}
                </p>
              )}

              {!closed && isSuperAdmin && (
                <div className="mt-3 space-y-3 rounded-2xl bg-low p-3">
                  {row.mode === 'REGISTERED_PHONE' && (
                    <ChallengeBlock
                      label="تحدي الهاتف المسجل"
                      purpose="RECOVERY"
                      challenge={challengeSet.RECOVERY}
                      code={codes[`${row.id}:RECOVERY`] ?? ''}
                      busy={busyId !== null}
                      onIssue={() => void issue(row, 'RECOVERY')}
                      onVerify={() => void verify(row, 'RECOVERY')}
                      onCode={(value) =>
                        setCodes((current) => ({
                          ...current,
                          [`${row.id}:RECOVERY`]: value,
                        }))
                      }
                    />
                  )}

                  {row.mode === 'PHONE_CHANGE' && (
                    <>
                      <ChallengeBlock
                        label="تحقق الهاتف القديم"
                        purpose="PHONE_CHANGE_EXISTING"
                        challenge={challengeSet.PHONE_CHANGE_EXISTING}
                        code={codes[`${row.id}:PHONE_CHANGE_EXISTING`] ?? ''}
                        busy={busyId !== null}
                        onIssue={() => void issue(row, 'PHONE_CHANGE_EXISTING')}
                        onVerify={() => void verify(row, 'PHONE_CHANGE_EXISTING')}
                        onCode={(value) =>
                          setCodes((current) => ({
                            ...current,
                            [`${row.id}:PHONE_CHANGE_EXISTING`]: value,
                          }))
                        }
                      />
                      <ChallengeBlock
                        label="تحقق الهاتف الجديد"
                        purpose="PHONE_CHANGE_NEW"
                        challenge={challengeSet.PHONE_CHANGE_NEW}
                        code={codes[`${row.id}:PHONE_CHANGE_NEW`] ?? ''}
                        busy={busyId !== null}
                        onIssue={() => void issue(row, 'PHONE_CHANGE_NEW')}
                        onVerify={() => void verify(row, 'PHONE_CHANGE_NEW')}
                        onCode={(value) =>
                          setCodes((current) => ({
                            ...current,
                            [`${row.id}:PHONE_CHANGE_NEW`]: value,
                          }))
                        }
                      />
                      <label className="flex items-center gap-2 text-xs font-semibold text-ink-2">
                        <input
                          type="checkbox"
                          checked={form.useLostPhoneForExisting}
                          onChange={(event) =>
                            updateEvidence(row.id, {
                              useLostPhoneForExisting: event.target.checked,
                            })
                          }
                        />
                        تعذر التحقق من الهاتف القديم (سأوثق شاهداً)
                      </label>
                    </>
                  )}

                  {(row.mode === 'LOST_PHONE' ||
                    (row.mode === 'PHONE_CHANGE' &&
                      form.useLostPhoneForExisting)) && (
                    <div className="grid gap-2 rounded-xl border border-accent/40 bg-warn-soft p-3 text-xs sm:grid-cols-2">
                      <p className="sm:col-span-2 text-on-warn-soft">
                        يتطلب شاهداً مؤهلاً في الحي وعلاقة سابقة موثقة. لا تملأ
                        هذه الحقول من دون تحقق فعلي.
                      </p>
                      <label className="flex flex-col gap-1 text-on-warn-soft">
                        معرف الشاهد (UUID)
                        <input
                          value={form.attestorId}
                          onChange={(event) =>
                            updateEvidence(row.id, { attestorId: event.target.value })
                          }
                          className={inputClass}
                          dir="ltr"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-on-warn-soft">
                        مرجع التوكيل
                        <input
                          value={form.attestationReference}
                          onChange={(event) =>
                            updateEvidence(row.id, {
                              attestationReference: event.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-on-warn-soft">
                        تاريخ العلاقة السابقة
                        <input
                          type="datetime-local"
                          value={form.relationshipEstablishedAt}
                          onChange={(event) =>
                            updateEvidence(row.id, {
                              relationshipEstablishedAt: event.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-on-warn-soft">
                        وقت توثيق هاتف الشاهد (اختياري)
                        <input
                          type="datetime-local"
                          value={form.attestorPhoneVerifiedAt}
                          onChange={(event) =>
                            updateEvidence(row.id, {
                              attestorPhoneVerifiedAt: event.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </label>
                    </div>
                  )}

                  {setups[row.id] ? (
                    <div className="rounded-xl border border-primary/40 bg-primary-soft p-3 text-xs leading-6 text-primary-deep">
                      <p className="font-bold">رمز إعداد الاسترداد (مرة واحدة):</p>
                      <code className="mt-1 block select-all break-all rounded bg-card px-2 py-1 font-mono">
                        {setups[row.id]}
                      </code>
                      <p className="mt-1">
                        {row.mode === 'PHONE_CHANGE'
                          ? 'سلّمه للمستخدم لإكمال تغيير الهاتف عبر شاشة الدخول.'
                          : 'سلّمه للمستخدم لإعداد كلمة مرور جديدة عبر شاشة الدخول.'}
                      </p>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void authorize(row)}
                      className="rounded-xl bg-primary-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {busyId === row.id ? 'جارٍ الاعتماد…' : 'اعتماد الاسترداد وإصدار رمز الإعداد'}
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function ChallengeBlock({
  label,
  challenge,
  code,
  busy,
  onIssue,
  onVerify,
  onCode,
}: {
  label: string;
  purpose: ChallengePurpose;
  challenge: ChallengeState | undefined;
  code: string;
  busy: boolean;
  onIssue: () => void;
  onVerify: () => void;
  onCode: (value: string) => void;
}) {
  return (
    <div className="rounded-xl border border-line bg-card p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink-2">{label}</span>
        <span className="text-ink-2">
          {challenge ? (challenge.verified ? 'تم التحقق' : 'بانتظار التحقق') : 'غير صادر'}
        </span>
      </div>
      {!challenge ? (
        <button
          type="button"
          disabled={busy}
          onClick={onIssue}
          className="mt-2 rounded-lg bg-high px-3 py-1.5 text-xs font-bold text-ink disabled:opacity-50"
        >
          إصدار التحدي
        </button>
      ) : (
        <div className="mt-2 space-y-1.5">
          <code className="block select-all break-all rounded bg-warn-soft px-2 py-1 font-mono text-on-warn-soft">
            {challenge.token}
          </code>
          {!challenge.verified && (
            <div className="flex flex-col gap-1 sm:flex-row">
              <input
                value={code}
                onChange={(event) => onCode(event.target.value)}
                placeholder="رمز التحقق"
                className="flex-1 rounded-lg border border-field-line px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={busy || !code.trim()}
                onClick={onVerify}
                className="rounded-lg bg-secondary px-3 py-1.5 text-xs font-bold text-on-secondary disabled:opacity-50"
              >
                تحقق
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onIssue}
            className="text-[11px] font-bold text-ink-2 underline-offset-2 hover:underline"
          >
            إصدار تحدي بديل
          </button>
        </div>
      )}
    </div>
  );
}
