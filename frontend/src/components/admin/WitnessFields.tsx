import { useCallback, useEffect, useId, useState } from 'react';
import { AdminService } from '../../services/adminService';
import { errorMessage } from '../../services/apiClient';
import type { RecoveryRecord, RecoveryWitness } from '../../types';

export interface WitnessEvidence {
  attestorId: string;
  attestationReference: string;
  relationshipEstablishedAt: string;
}

const inputClass =
  'w-full rounded-xl border border-field-line bg-card px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

const MINUTE = 60_000;

/** `datetime-local` value (local time, whole minutes). */
function localMinute(ms: number): string {
  const offset = new Date(ms).getTimezoneOffset() * MINUTE;
  return new Date(ms - offset).toISOString().slice(0, 16);
}

const witnessLabel = (row: RecoveryWitness) => `${row.name} — ${row.phone}`;

/**
 * Evidence for an account whose phone is lost: an eligible resident of the
 * case's neighborhood, the committee's written reference and the date of the
 * earlier relationship. Only residents the server would accept are offered.
 */
export function WitnessFields({
  row,
  value,
  onChange,
}: {
  row: RecoveryRecord;
  value: WitnessEvidence;
  onChange: (patch: Partial<WitnessEvidence>) => void;
}) {
  const id = useId();
  const [witnesses, setWitnesses] = useState<RecoveryWitness[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      setWitnesses(await AdminService.recoveryWitnesses(row.id));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [row.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const query = search.trim().toLowerCase();
  const chosen = witnesses?.find((w) => w.id === value.attestorId);
  // The chosen witness stays listed, so searching never clears the choice.
  const options = (witnesses ?? []).filter(
    (w) => w.id === value.attestorId || witnessLabel(w).toLowerCase().includes(query),
  );

  // The server accepts dates from the later of the two accounts' start up to
  // the request itself.
  const earliest = chosen
    ? Math.ceil(new Date(chosen.relationshipFrom).getTime() / MINUTE) * MINUTE
    : null;
  const latest = new Date(row.createdAt).getTime();
  const when = (ms: number) =>
    new Date(ms).toLocaleString('ar-SY', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="grid gap-3 rounded-xl border border-accent/40 bg-warn-soft p-3 text-xs text-on-warn-soft sm:grid-cols-2">
      <p className="sm:col-span-2">
        يحتاج هذا الطلب إلى شاهد من سكان الحي يعرف صاحب الحساب. لا تملأ هذه
        الحقول من دون تحقق فعلي.
      </p>

      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor={`${id}-witness`} className="font-bold">
          الشاهد من سكان الحي
        </label>
        {error ? (
          <p role="alert">
            {error}{' '}
            <button type="button" onClick={() => void load()} className="font-bold underline">
              إعادة المحاولة
            </button>
          </p>
        ) : witnesses === null ? (
          <p>جارٍ تحميل السكان المؤهلين…</p>
        ) : witnesses.length === 0 ? (
          <p data-testid="no-witnesses">
            لا يوجد ساكن مؤهل للشهادة في هذا الحي. يجب أن يكون الشاهد حساباً
            نشطاً موثّق الهاتف انضم إلى الحي قبل تقديم الطلب.
          </p>
        ) : (
          <>
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="ابحث عن شاهد بالاسم أو الهاتف"
              placeholder="ابحث بالاسم أو رقم الهاتف"
              className={inputClass}
            />
            <select
              id={`${id}-witness`}
              value={value.attestorId}
              onChange={(event) => onChange({ attestorId: event.target.value })}
              className={inputClass}
            >
              <option value="">
                {options.length === 0 ? 'لا نتائج لهذا البحث' : 'اختر الشاهد'}
              </option>
              {options.map((w) => (
                <option key={w.id} value={w.id}>
                  {witnessLabel(w)}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-reference`} className="font-bold">
          مرجع التوكيل
        </label>
        <input
          id={`${id}-reference`}
          value={value.attestationReference}
          onChange={(event) => onChange({ attestationReference: event.target.value })}
          placeholder="مثال: محضر رقم 12"
          aria-describedby={`${id}-reference-hint`}
          className={inputClass}
        />
        <span id={`${id}-reference-hint`}>
          رقم المحضر أو التوثيق الصادر عن لجنة الحي.
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-date`} className="font-bold">
          تاريخ العلاقة السابقة
        </label>
        <input
          id={`${id}-date`}
          type="datetime-local"
          value={value.relationshipEstablishedAt}
          min={earliest === null ? undefined : localMinute(earliest)}
          max={localMinute(latest)}
          onChange={(event) => onChange({ relationshipEstablishedAt: event.target.value })}
          aria-describedby={`${id}-date-hint`}
          className={inputClass}
        />
        <span id={`${id}-date-hint`}>
          تاريخ معرفة الشاهد بصاحب الحساب أو أول تعامل موثّق بينهما بعد
          انضمامهما إلى حارتنا.
          {earliest !== null && (
            <>
              {' '}
              المقبول: من {when(earliest)} إلى {when(latest)}.
            </>
          )}
        </span>
      </div>
    </div>
  );
}
