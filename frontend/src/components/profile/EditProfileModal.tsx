import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AuthService } from '../../services/authService';
import { errorMessage } from '../../services/apiClient';
import { Modal } from '../ui/Modal';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

const inputClass = 'field';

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
    <Modal
      title="تعديل الملف الشخصي"
      description="الحي القانوني والصلاحيات لا تُعدّل من هنا؛ تأتي من إدارة النظام أو لجنة الحي."
      onClose={onClose}
      width="sm:max-w-xl"
    >
      {error && (
        <div role="alert" className="mb-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      <form className="space-y-3" onSubmit={submit}>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
          الاسم
          <input
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
            المدينة (نص الملف)
            <input
              className={inputClass}
              value={city}
              onChange={(event) => setCity(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
            الحي (نص الملف)
            <input
              className={inputClass}
              value={neighborhood}
              onChange={(event) => setNeighborhood(event.target.value)}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
          نبذة
          <textarea
            className={`${inputClass} min-h-24`}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={500}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
          رابط الصورة الرمزية (اختياري)
          <input
            className={inputClass}
            dir="ltr"
            value={avatar}
            onChange={(event) => setAvatar(event.target.value)}
            placeholder="https://…"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
          الهاتف
          <input
            className={`${inputClass} bg-container`}
            dir="ltr"
            value={currentUser.phone ?? ''}
            readOnly
          />
          <span className="text-[11px] font-normal text-ink-2">
            تغيير الهاتف يمر بطلب استرداد موثّق مستقل.
          </span>
        </label>
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-field-line px-4 py-2.5 text-sm font-bold text-ink-2"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-[1.4] rounded-2xl bg-primary-fill px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
