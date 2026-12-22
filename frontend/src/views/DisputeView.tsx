import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { DisputeService } from '../services/communityService';
import { errorMessage } from '../services/apiClient';
import {
  caseVisibilityLabel,
  casePurposeLabel,
  disputeOutcomeLabel,
  disputePhaseLabel,
  evidenceVariantLabel,
  mediaTypeLabel,
} from '../utils/labels';
import type { CaseEvidence, DisputeCase } from '../types';

// Mirrors the server upload pipe (POST /uploads): images only, at most 5 MB.
const EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;

interface EvidencePreview {
  evidenceId: string;
  url: string;
  mediaType: string;
}

export function DisputeView() {
  const { id } = useParams<{ id: string }>();
  const { ensureCsrf, currentUser } = useAuth();
  const [caseFile, setCaseFile] = useState<DisputeCase | null>(null);
  const [summary, setSummary] = useState('');
  const [visibility, setVisibility] = useState<'SHARED' | 'RESTRICTED'>('SHARED');
  const [appealReason, setAppealReason] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<EvidencePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      setCaseFile(await DisputeService.get(id));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Evidence bytes only ever live in a blob URL for the open preview; it is
  // revoked as soon as the preview changes or the view unmounts.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  if (!id) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center text-stone-600">
        لا يوجد معرف قضية. افتحها من إشعار أو من تبادل نشط.
      </div>
    );
  }

  const submitStatement = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy('statement');
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      await DisputeService.submit(id, summary.trim(), visibility);
      setSummary('');
      setNotice('تم تسجيل إفادتك ضمن القضية.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const submitAppeal = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy('appeal');
    setError(null);
    setNotice(null);
    try {
      await ensureCsrf();
      await DisputeService.appeal(id, appealReason.trim());
      setAppealReason('');
      setNotice('تم تسجيل الاستئناف ضمن المدة المتاحة.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const submitEvidence = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!evidenceFile) {
      setError('اختر صورة الدليل أولاً.');
      return;
    }
    if (!EVIDENCE_TYPES.includes(evidenceFile.type)) {
      setError('يُقبل الدليل كصورة JPEG أو PNG أو WebP فقط.');
      return;
    }
    if (evidenceFile.size > EVIDENCE_MAX_BYTES) {
      setError('حجم الدليل يتجاوز 5 ميغابايت.');
      return;
    }
    setBusy('evidence');
    try {
      await ensureCsrf();
      const storedObjectId = await DisputeService.uploadEvidenceFile(evidenceFile);
      await ensureCsrf();
      await DisputeService.linkEvidence(id, storedObjectId);
      setEvidenceFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setNotice('أُرفق الدليل بالقضية كملف خاص لا يُعرض إلا عبر القضية.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const viewEvidence = async (evidence: CaseEvidence) => {
    setBusy(`view:${evidence.id}`);
    setError(null);
    try {
      const { blob, mediaType } = await DisputeService.readEvidence(id, evidence.id);
      setPreview({
        evidenceId: evidence.id,
        url: URL.createObjectURL(blob),
        mediaType,
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const isParty =
    !!caseFile?.swap &&
    !!currentUser &&
    (caseFile.swap.borrowerId === currentUser.id ||
      caseFile.swap.lenderId === currentUser.id);

  // Parties may read their own evidence and the counterpart's non-original
  // shared/redacted variants; the server remains the authority either way.
  const canRead = (evidence: CaseEvidence) =>
    !isParty ||
    evidence.submittedById === currentUser?.id ||
    (evidence.variant !== 'ORIGINAL' && evidence.visibility !== 'RESTRICTED');

  const canAppeal =
    !!caseFile &&
    caseFile.phase !== 'CLOSED' &&
    (caseFile.decisions?.length ?? 0) > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-stone-900">ملف القضية</h1>
          <p className="mt-1 text-sm text-stone-500">
            تظهر لك الإفادات المسموح بها فقط. المحتوى المقيد لا يُعاد في واجهة
            الطرف.
          </p>
        </div>
        <Link to="/swaps" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-700">
          العودة للتبادلات
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {!caseFile && !error && (
        <div className="rounded-3xl bg-white p-8 text-center text-sm text-stone-500">
          جارٍ تحميل القضية…
        </div>
      )}

      {caseFile && (
        <>
          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-700">
                {disputePhaseLabel(caseFile.phase)}
              </span>
              {caseFile.held && (
                <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-800">
                  التبادل موقوف
                </span>
              )}
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                {casePurposeLabel(caseFile.purpose)}
              </span>
              {caseFile.finalOutcome && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                  النتيجة النهائية: {disputeOutcomeLabel(caseFile.finalOutcome)}
                </span>
              )}
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-stone-500">رقم القضية</dt>
                <dd className="break-all font-mono text-xs text-stone-700">{caseFile.id}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">التبادل</dt>
                <dd className="break-all font-mono text-xs text-stone-700">{caseFile.swapId}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">فُتحت</dt>
                <dd className="font-semibold text-stone-800">
                  {new Date(caseFile.openedAt).toLocaleString('ar-SY')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">النسخة</dt>
                <dd className="font-semibold text-stone-800">{caseFile.version}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-stone-900">الإفادات</h2>
            {(caseFile.submissions?.length ?? 0) === 0 ? (
              <p className="mt-2 text-sm text-stone-500">
                لا توجد إفادات مرئية بعد. أضف إفادتك بصياغة لا تتضمن بيانات
                حساسة غير لازمة.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {caseFile.submissions?.map((submission) => (
                  <li key={submission.id} className="rounded-2xl bg-stone-50 p-3 text-sm">
                    <p className="whitespace-pre-wrap leading-6 text-stone-700">
                      {submission.redactedSummary || 'إفادة بلا ملخص مرئي.'}
                    </p>
                    <p className="mt-1 text-[11px] text-stone-400">
                      {caseVisibilityLabel(submission.visibility)} ·{' '}
                      {new Date(submission.recordedAt).toLocaleString('ar-SY')}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={submitStatement} className="mt-4 space-y-3">
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                إفادتك (ملخص قابل للمشاركة)
                <textarea
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                  required
                  className="min-h-24 rounded-2xl border border-stone-300 px-4 py-2.5 text-sm"
                  placeholder="اكتب ما حدث دون إرفاق أسرار أو بيانات شخصية غير لازمة."
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                الظهور
                <select
                  value={visibility}
                  onChange={(event) => setVisibility(event.target.value as 'SHARED' | 'RESTRICTED')}
                  className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm"
                >
                  <option value="SHARED">للأطراف</option>
                  <option value="RESTRICTED">مقيد للمراجعة المخولة فقط</option>
                </select>
              </label>
              <button
                type="submit"
                disabled={busy !== null}
                className="rounded-2xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {busy === 'statement' ? 'جارٍ التسجيل…' : 'تسجيل الإفادة'}
              </button>
            </form>
          </section>

          {(caseFile.decisions?.length ?? 0) > 0 && (
            <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-stone-900">القرارات</h2>
              <ul className="mt-3 space-y-2">
                {caseFile.decisions?.map((decision) => (
                  <li key={decision.id} className="rounded-2xl bg-stone-50 p-3 text-sm">
                    <p className="font-bold text-stone-800">
                      {disputeOutcomeLabel(decision.outcome)}
                    </p>
                    <p className="mt-1 leading-6 text-stone-600">{decision.reason}</p>
                    <p className="mt-1 text-[11px] text-stone-400">
                      نسخة {decision.version} · {new Date(decision.decidedAt).toLocaleString('ar-SY')}
                    </p>
                  </li>
                ))}
              </ul>

              {canAppeal && (
                <form onSubmit={submitAppeal} className="mt-4 space-y-2">
                  <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                    سبب الاستئناف
                    <textarea
                      value={appealReason}
                      onChange={(event) => setAppealReason(event.target.value)}
                      required
                      className="min-h-20 rounded-2xl border border-stone-300 px-4 py-2.5 text-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="rounded-2xl bg-stone-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                  >
                    {busy === 'appeal' ? 'جارٍ التسجيل…' : 'تقديم استئناف'}
                  </button>
                </form>
              )}
            </section>
          )}

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-stone-900">الأدلة</h2>
            <p className="mt-1 text-xs leading-5 text-stone-500">
              تُحفظ الأدلة كملفات خاصة ولا تُقرأ إلا عبر القضية. العرض مؤقت داخل
              هذه الصفحة ولا يُخزَّن على جهازك.
            </p>
            {(caseFile.evidence?.length ?? 0) === 0 ? (
              <p className="mt-3 text-sm text-stone-500">لا توجد أدلة مرفقة بعد.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm text-stone-600">
                {caseFile.evidence?.map((evidence) => (
                  <li key={evidence.id} className="rounded-xl bg-stone-50 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {mediaTypeLabel(evidence.storedObject?.mediaType)}
                        {' · '}
                        {evidenceVariantLabel(evidence.variant)}
                        {' · '}
                        {caseVisibilityLabel(evidence.visibility)}
                        {' · '}
                        {evidence.purpose ? casePurposeLabel(evidence.purpose) : 'غرض غير معروض'}
                        {evidence.submittedById && evidence.submittedById === currentUser?.id
                          ? ' · من إرفاقك'
                          : ''}
                      </span>
                      {canRead(evidence) ? (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void viewEvidence(evidence)}
                          className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 disabled:opacity-50"
                        >
                          {busy === `view:${evidence.id}` ? 'جارٍ الفتح…' : 'عرض الدليل'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-400">
                          النسخة الأصلية متاحة للمراجعة المخولة فقط
                        </span>
                      )}
                    </div>
                    {preview?.evidenceId === evidence.id && (
                      <div className="mt-2 space-y-2">
                        {preview.mediaType.startsWith('image/') ? (
                          <img
                            src={preview.url}
                            alt="معاينة الدليل"
                            className="max-h-80 w-auto rounded-xl border border-stone-200"
                          />
                        ) : (
                          <p className="text-xs text-stone-500">
                            لا يمكن معاينة هذا النوع داخل الصفحة.
                          </p>
                        )}
                        <div className="flex gap-2">
                          <a
                            href={preview.url}
                            download={`evidence-${evidence.id}`}
                            className="rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            تنزيل
                          </a>
                          <button
                            type="button"
                            onClick={() => setPreview(null)}
                            className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700"
                          >
                            إغلاق المعاينة
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {caseFile.phase !== 'CLOSED' && (
              <form onSubmit={submitEvidence} className="mt-4 space-y-2">
                <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                  إرفاق دليل (صورة JPEG أو PNG أو WebP حتى 5 ميغابايت)
                  <input
                    ref={fileInput}
                    type="file"
                    accept={EVIDENCE_TYPES.join(',')}
                    data-testid="evidence-file"
                    onChange={(event) => setEvidenceFile(event.target.files?.[0] ?? null)}
                    className="rounded-2xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy !== null || !evidenceFile}
                  className="rounded-2xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {busy === 'evidence' ? 'جارٍ الرفع…' : 'إرفاق الدليل'}
                </button>
              </form>
            )}
          </section>
        </>
      )}
    </div>
  );
}
