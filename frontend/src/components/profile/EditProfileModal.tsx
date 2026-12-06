import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

const inputClass =
  'w-full rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';

export function EditProfileModal({
  isOpen,
  onClose,
  onSaved,
}: EditProfileModalProps) {
  const { currentUser, ensureCsrf } = useAuth();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !currentUser) return;
    setName(currentUser.name ?? '');
    setCity(currentUser.city ?? '');
    setNeighborhood(currentUser.neighborhood ?? '');
    setBio(currentUser.bio ?? '');
    setAvatar(currentUser.avatar ?? '');
    setError(null);
  }, [isOpen, currentUser]);

  if (!isOpen || !currentUser) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await ensureCsrf();
      await AuthService.updateProfile({
        name: name.trim(),
        city: city.trim(),
        neighborhood: neighborhood.trim(),
        bio: bio.trim(),
        avatar: avatar.trim(),
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-heading"
    >
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto max-h-[90vh] w-[min(94vw,34rem)] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="edit-profile-heading" className="text-xl font-bold text-stone-900">
              تعديل الملف الشخصي
            </h2>
            <p className="mt-1 text-xs leading-5 text-stone-500">
              الحي القانوني والصلاحيات لا تُعدّل من هنا؛ تأتي من إدارة النظام أو
              لجنة الحي.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
            aria-label="إغلاق"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        <form className="space-y-3" onSubmit={submit}>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            الاسم
            <input
              className={inputClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              المدينة (نص الملف)
              <input
                className={inputClass}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              الحي (نص الملف)
              <input
                className={inputClass}
                value={neighborhood}
                onChange={(event) => setNeighborhood(event.target.value)}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            نبذة
            <textarea
              className={`${inputClass} min-h-24`}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={500}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            رابط الصورة الرمزية (اختياري)
            <input
              className={inputClass}
              dir="ltr"
              value={avatar}
              onChange={(event) => setAvatar(event.target.value)}
              placeholder="https://…"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-500">
            الهاتف
            <input
              className={`${inputClass} bg-stone-100`}
              dir="ltr"
              value={currentUser.phone ?? ''}
              readOnly
            />
            <span className="text-[11px] font-normal text-stone-400">
              تغيير الهاتف يمر بطلب استرداد موثّق مستقل.
            </span>
          </label>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-bold text-stone-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-[1.4] rounded-2xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
