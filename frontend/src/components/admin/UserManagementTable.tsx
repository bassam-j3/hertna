import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { NeighborhoodBrowser } from '../ui/NeighborhoodPicker';
import { AdminService } from '../../services/adminService';
import { errorMessage } from '../../services/apiClient';
import { roleLabel } from '../../utils/roles';
import { accountStatusLabel, statusLabel } from '../../utils/labels';
import type { AccountRole, AdminUser, NeighborhoodAssignment } from '../../types';

// ADR-0001: role/accountStatus are the authority for PILOT users. The legacy
// userType/status pair is shown only for rows where the pilot field is null.
function effectiveRole(user: AdminUser): string {
  return user.role ?? user.userType;
}

function isActive(user: AdminUser): boolean {
  return user.accountStatus != null
    ? user.accountStatus === 'ACTIVE'
    : user.status === 'active';
}

function effectiveStatusLabel(user: AdminUser): string {
  return user.accountStatus != null
    ? accountStatusLabel(user.accountStatus)
    : statusLabel(user.status);
}

export function UserManagementTable() {
  const { currentUser, neighborhoods, ensureCsrf } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [assignmentsFor, setAssignmentsFor] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<NeighborhoodAssignment[]>([]);
  const [selectedNeighborhoods, setSelectedNeighborhoods] = useState<string[]>([]);
  const [assignmentsError, setAssignmentsError] = useState<string | null>(null);
  const [assignmentsBusy, setAssignmentsBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await AdminService.users());
    } catch (err) {
      setUsers([]);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return users;
    return users.filter(
      (user) =>
        user.name.toLowerCase().includes(needle) ||
        (user.city ?? '').toLowerCase().includes(needle) ||
        (user.neighborhood ?? '').toLowerCase().includes(needle),
    );
  }, [users, query]);

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusyId(id);
    setError(null);
    try {
      await ensureCsrf();
      await action();
      setVersion((value) => value + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const openAssignments = async (user: AdminUser) => {
    setAssignmentsFor(user.id);
    setAssignmentsError(null);
    setAssignments([]);
    setSelectedNeighborhoods([]);
    try {
      const response = await AdminService.assignments(user.id);
      setAssignments(response.assignments ?? []);
      setSelectedNeighborhoods(
        (response.assignments ?? [])
          .filter((row) => !row.revokedAt)
          .map((row) => row.neighborhoodId),
      );
    } catch (err) {
      setAssignmentsError(errorMessage(err));
    }
  };

  const saveAssignments = async () => {
    if (!assignmentsFor) return;
    setAssignmentsBusy(true);
    setAssignmentsError(null);
    try {
      await ensureCsrf();
      await AdminService.setAssignments(assignmentsFor, selectedNeighborhoods);
      setAssignmentsFor(null);
      setVersion((value) => value + 1);
    } catch (err) {
      setAssignmentsError(errorMessage(err));
    } finally {
      setAssignmentsBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink">المستخدمون والصلاحيات</h2>
          <p className="mt-1 text-sm leading-6 text-ink-2">
            الأدوار والتكليفات تُحدد من الخادم. لا يمكن ترقية النفس أو تعديل
            حسابك من هذه اللوحة.
          </p>
        </div>
        <div className="flex gap-2">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="بحث بالاسم أو الحي"
            className="w-44 rounded-2xl border border-field-line px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => setVersion((value) => value + 1)}
            className="rounded-2xl border border-field-line px-3 py-2 text-xs font-bold text-ink-2"
          >
            تحديث
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      {loading && users.length === 0 && (
        <p className="rounded-2xl bg-container px-4 py-3 text-sm text-ink-2">جارٍ التحميل…</p>
      )}

      <div className="grid gap-2">
        {visible.map((user) => {
          const isSelf = user.id === currentUser?.id;
          const role = effectiveRole(user);
          const active = isActive(user);
          return (
            <article key={user.id} className="rounded-2xl border border-line bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-ink">{user.name}</p>
                    {isSelf && (
                      <span className="rounded-full bg-high px-2 py-0.5 text-[10px] font-bold text-ink-2">
                        أنت
                      </span>
                    )}
                    <span className="rounded-full bg-container px-2 py-0.5 text-[10px] text-ink-2">
                      {roleLabel(role as AccountRole)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        active
                          ? 'bg-primary-soft text-primary-deep'
                          : 'bg-error-soft text-on-error-soft'
                      }`}
                    >
                      {effectiveStatusLabel(user)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-2">
                    {user.city || 'مدينة غير محددة'} · {user.neighborhood || 'حي غير محدد'}
                    {' · '}تنبيهات: {user.warnings}
                  </p>
                  <p className="mt-1 break-all font-mono text-[10px] text-ink-2">{user.id}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {!isSelf && (
                    <>
                      <select
                        aria-label={`دور ${user.name}`}
                        value={
                          role === 'committee' || role === 'super_admin'
                            ? role
                            : 'user'
                        }
                        disabled={busyId !== null}
                        onChange={(event) => {
                          const nextRole = event.target.value as AccountRole;
                          if (!window.confirm(`تغيير دور ${user.name} إلى ${roleLabel(nextRole)}؟`)) return;
                          void run(user.id, () => AdminService.changeRole(user.id, nextRole));
                        }}
                        className="rounded-xl border border-field-line px-2 py-1.5 text-xs"
                      >
                        <option value="user">جار / جارة</option>
                        <option value="committee">لجنة الحي</option>
                        <option value="super_admin">إدارة النظام</option>
                      </select>
                      {role === 'committee' && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void openAssignments(user)}
                          className="rounded-xl border border-primary/40 bg-primary-soft px-2.5 py-1.5 text-xs font-bold text-primary-deep disabled:opacity-50"
                        >
                          الأحياء المسندة
                        </button>
                      )}
                      {active ? (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            if (!window.confirm(`حظر ${user.name}؟`)) return;
                            void run(user.id, () => AdminService.block(user.id));
                          }}
                          className="rounded-xl border border-error/50 bg-error-soft px-2.5 py-1.5 text-xs font-bold text-on-error-soft disabled:opacity-50"
                        >
                          حظر
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void run(user.id, () => AdminService.activate(user.id))}
                          className="rounded-xl bg-primary-fill px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          تفعيل
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => {
                          if (!window.confirm(`إرسال تنبيه إلى ${user.name}؟`)) return;
                          void run(user.id, () => AdminService.warn(user.id));
                        }}
                        className="rounded-xl border border-accent/40 bg-warn-soft px-2.5 py-1.5 text-xs font-bold text-on-warn-soft disabled:opacity-50"
                      >
                        تنبيه
                      </button>
                    </>
                  )}
                </div>
              </div>

              {assignmentsFor === user.id && (
                <div className="mt-3 rounded-2xl border border-line bg-low p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-ink">الأحياء المسندة</p>
                    <button
                      type="button"
                      onClick={() => setAssignmentsFor(null)}
                      className="text-xs font-bold text-ink-2"
                    >
                      إغلاق
                    </button>
                  </div>
                  {assignmentsError && (
                    <p role="alert" className="mt-2 rounded-xl bg-error-soft px-3 py-2 text-xs text-on-error-soft">
                      {assignmentsError}
                    </p>
                  )}
                  <div className="mt-2 max-h-96 overflow-y-auto p-1">
                    <NeighborhoodBrowser
                      neighborhoods={neighborhoods}
                      renderRow={(row) => (
                      <label className="flex items-center gap-2 rounded-xl bg-card px-3 py-2 text-xs">
                        <input
                          type="checkbox"
                          checked={selectedNeighborhoods.includes(row.id)}
                          onChange={(event) => {
                            setSelectedNeighborhoods((current) =>
                              event.target.checked
                                ? [...new Set([...current, row.id])]
                                : current.filter((id) => id !== row.id),
                            );
                          }}
                        />
                        {row.name} — {row.city}
                      </label>
                      )}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={assignmentsBusy}
                    onClick={() => void saveAssignments()}
                    className="mt-3 rounded-xl bg-primary-fill px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {assignmentsBusy ? 'جارٍ الحفظ…' : 'حفظ التكليفات'}
                  </button>
                  {assignments.length > 0 && (
                    <p className="mt-2 text-[10px] text-ink-2">
                      التكليفات الحالية: {assignments.filter((row) => !row.revokedAt).length}
                    </p>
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
