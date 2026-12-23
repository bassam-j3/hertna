import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { ItemService, PHOTO_ACCEPT, photoProblem } from '../../services/itemService';
import { errorMessage } from '../../services/apiClient';
import type { AssistanceKind, RequestPost } from '../../types';
import { ASSISTANCE_ICONS, ASSISTANCE_TYPES, assistanceLabel } from '../../utils/labels';
import { REQUEST_CATEGORIES } from '../../utils/requests';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { NeighborhoodPicker } from '../ui/NeighborhoodPicker';
import { Notice } from '../ui/Notice';

interface AddItemModalProps {
  onClose: () => void;
  onCreated: (post: RequestPost) => void;
}

function ChoiceTile({
  name,
  icon,
  label,
  selected,
  urgent = false,
  onSelect,
}: {
  name: string;
  icon: string;
  label: string;
  selected: boolean;
  urgent?: boolean;
  onSelect: () => void;
}) {
  const tone = !selected
    ? 'border-line bg-card font-medium text-ink-2'
    : urgent
      ? 'border-accent bg-warn-soft font-bold text-on-warn-soft'
      : 'border-primary bg-primary-soft font-bold text-primary-deep';
  return (
    <label
      className={`flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-[1.5px] px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${tone}`}
    >
      <input
        type="radio"
        name={name}
        className="sr-only"
        checked={selected}
        onChange={onSelect}
      />
      <Icon name={icon} className="text-lg leading-none" />
      {label}
    </label>
  );
}

/**
 * The one request form (A42): named and anonymous requests share the same
 * fields. Anonymity hides the author, so only the photo is withheld. Mounted
 * only while open, so every opening starts from a clean form.
 */
export function AddItemModal({ onClose, onCreated }: AddItemModalProps) {
  const {
    currentUser,
    neighborhoods,
    selectedNeighborhoodId,
    refreshNeighborhoods,
    ensureCsrf,
  } = useAuth();
  const formId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [anonymous, setAnonymous] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('أدوات');
  // No default: the requester states what they need.
  const [assistanceType, setAssistanceType] = useState<AssistanceKind | null>(null);
  const [urgent, setUrgent] = useState(false);
  // One's own neighborhood, even while browsing another one.
  const [neighborhoodId, setNeighborhoodId] = useState(() =>
    neighborhoods.some((row) => row.id === currentUser?.neighborhoodId)
      ? (currentUser?.neighborhoodId ?? '')
      : selectedNeighborhoodId,
  );
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const close = () => {
    if (!busy) onClose();
  };

  const pickPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;
    const problem = photoProblem(file);
    setError(problem);
    if (!problem) setPhoto(file);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!title.trim()) {
      setError('أدخل عنوان الطلب.');
      return;
    }
    if (!assistanceType) {
      setError('اختر نوع المساعدة المطلوبة.');
      return;
    }
    if (!neighborhoodId) {
      setError('اختر الحي من قائمة الأحياء المفعّلة.');
      return;
    }
    setBusy(true);
    try {
      await ensureCsrf();
      const image =
        !anonymous && photo ? await ItemService.uploadRequestImage(photo) : undefined;
      const created = await ItemService.createPost({
        type: 'REQUEST',
        assistanceType,
        isAnonymous: anonymous,
        title: title.trim(),
        category,
        urgent,
        neighborhoodId,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(image ? { image } : {}),
      });
      onCreated(created);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="طلب مساعدة جديد"
      description="حدد نوع المساعدة التي تحتاجها؛ يلتزم بها من يعرض المساعدة."
      onClose={close}
      footer={
        <>
          {error && (
            <Notice tone="error" role="alert" className="mb-3">
              {error}
            </Notice>
          )}
          <button
            type="submit"
            form={formId}
            disabled={busy}
            className="btn btn-primary w-full !min-h-12 text-base"
          >
            <Icon name="send" className="text-xl leading-none -scale-x-100" />
            {busy ? 'جارٍ النشر…' : 'نشر الطلب'}
          </button>
        </>
      }
    >
      <form id={formId} className="space-y-5" onSubmit={submit}>
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 ${
            anonymous ? 'border-primary bg-primary-soft/60' : 'border-line bg-card'
          }`}
        >
          <Icon
            name="visibility_off"
            className={`mt-0.5 ${anonymous ? 'fill text-primary-deep' : 'text-ink-2'}`}
          />
          <span className="min-w-0 flex-1">
            <span id={`${formId}-anonymous`} className="block text-[15px] font-bold text-ink">
              طلب مجهول الهوية
            </span>
            <span
              id={`${formId}-anonymous-hint`}
              className="mt-0.5 block text-xs leading-5 text-ink-2"
            >
              يُخفي اسمك ورقم هاتفك وصورتك الشخصية عن الجيران. العنوان والوصف
              يظهران لهم، فلا تكتب فيهما ما يدل عليك.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-labelledby={`${formId}-anonymous`}
            aria-describedby={`${formId}-anonymous-hint`}
            checked={anonymous}
            onChange={(event) => {
              setAnonymous(event.target.checked);
              // A photo can identify its owner.
              if (event.target.checked) setPhoto(null);
            }}
            className="relative mt-1 h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border border-field-line bg-high transition before:absolute before:start-1 before:top-1/2 before:h-4.5 before:w-4.5 before:-translate-y-1/2 before:rounded-full before:bg-ink-3 before:transition-all checked:border-primary-fill checked:bg-primary-fill checked:before:start-6 checked:before:bg-white"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold text-ink-2">
          <span>عنوان الطلب</span>
          <input
            className="field !min-h-12"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            placeholder="ماذا تحتاج؟"
            required
          />
        </label>

        <fieldset>
          <legend className="mb-2 text-[13.5px] font-semibold text-ink-2">
            نوع المساعدة المطلوبة
          </legend>
          <div className="grid grid-cols-3 gap-2.5">
            {ASSISTANCE_TYPES.map((type) => (
              <ChoiceTile
                key={type}
                name="request-assistance"
                icon={ASSISTANCE_ICONS[type]}
                label={assistanceLabel(type)}
                selected={assistanceType === type}
                onSelect={() => setAssistanceType(type)}
              />
            ))}
          </div>
          <p className="mt-1.5 text-xs leading-5 text-ink-2">
            التبرع لا يُعاد، والإعارة تُعاد في موعد يُتفق عليه، والخدمة عمل يقدمه
            الجار.
          </p>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-[13.5px] font-semibold text-ink-2">الفئة</legend>
          <div className="flex flex-wrap gap-2">
            {REQUEST_CATEGORIES.map((row) => (
              <label
                key={row.code}
                className={`flex min-h-9 cursor-pointer items-center rounded-full border px-3.5 text-[13px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${
                  category === row.label
                    ? 'border-primary-fill bg-primary-fill font-bold text-white'
                    : 'border-line bg-card font-medium text-ink hover:border-primary'
                }`}
              >
                <input
                  type="radio"
                  name="request-category"
                  className="sr-only"
                  value={row.label}
                  checked={category === row.label}
                  onChange={() => setCategory(row.label)}
                />
                {row.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold text-ink-2">
          <span>تفاصيل مفيدة (اختياري)</span>
          <textarea
            className="field min-h-24 resize-y leading-6"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            placeholder="اذكر التفاصيل دون معلومات اتصال أو موقع دقيق."
          />
        </label>

        <div>
          <p className="mb-1.5 text-[13.5px] font-semibold text-ink-2">صورة (اختياري)</p>
          {anonymous ? (
            <Notice icon="no_photography">
              لا يمكن إرفاق صورة بطلب مجهول، لأن الصورة قد تكشف هويتك.
            </Notice>
          ) : photoUrl ? (
            <div className="relative overflow-hidden rounded-xl border border-line">
              <img src={photoUrl} alt="معاينة صورة الطلب" className="h-40 w-full object-cover" />
              <button
                type="button"
                onClick={() => setPhoto(null)}
                aria-label="إزالة الصورة"
                className="absolute end-2 top-2 flex h-10 w-10 items-center justify-center rounded-full bg-card text-ink shadow-md hover:bg-high"
              >
                <Icon name="delete" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-field-line/70 bg-low px-4 py-5 text-center hover:border-primary"
            >
              <Icon name="add_photo_alternate" className="text-4xl leading-none text-primary" />
              <span className="text-sm font-medium text-ink">اضغط لإضافة صورة</span>
              <span className="text-xs text-ink-2">
                صورة واحدة JPG أو PNG أو WEBP حتى 5 ميغابايت
              </span>
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept={PHOTO_ACCEPT}
            onChange={pickPhoto}
            data-testid="request-photo"
            aria-label="ملف صورة الطلب"
            tabIndex={-1}
            className="hidden"
          />
        </div>

        <div className="flex flex-col gap-1.5 text-[13.5px] font-semibold text-ink-2">
          <span aria-hidden="true">الحي</span>
          <NeighborhoodPicker
            label="الحي"
            value={neighborhoodId}
            onChange={setNeighborhoodId}
            onOpen={refreshNeighborhoods}
            neighborhoods={neighborhoods}
          />
        </div>

        <fieldset>
          <legend className="mb-2 text-[13.5px] font-semibold text-ink-2">الأولوية</legend>
          <div className="grid grid-cols-2 gap-2.5">
            <ChoiceTile
              name="request-urgency"
              icon="schedule"
              label="عادي"
              selected={!urgent}
              onSelect={() => setUrgent(false)}
            />
            <ChoiceTile
              name="request-urgency"
              icon="priority_high"
              label="طلب عاجل"
              selected={urgent}
              urgent
              onSelect={() => setUrgent(true)}
            />
          </div>
          <p className="mt-1.5 text-xs leading-5 text-ink-2">
            تظهر علامة عاجل للجيران، ولا تغيّر شروط التبادل.
          </p>
        </fieldset>
      </form>
    </Modal>
  );
}
