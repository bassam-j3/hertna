import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { InitiativesModerationTable } from '../components/admin/InitiativesModerationTable';
import { TicketsInbox } from '../components/admin/TicketsInbox';
import { UserManagementTable } from '../components/admin/UserManagementTable';
import { AdminInvitationsPanel } from '../components/admin/AdminInvitationsPanel';
import { AdminPhoneChallengesPanel } from '../components/admin/AdminPhoneChallengesPanel';
import { AdminRecoveriesPanel } from '../components/admin/AdminRecoveriesPanel';
import { roleLabel } from '../utils/roles';

type AdminTab =
  | 'initiatives'
  | 'invitations'
  | 'phone-challenges'
  | 'recoveries'
  | 'users'
  | 'tickets';

export function AdminDashboardView() {
  const { currentUser, isSuperAdmin, isCommittee, neighborhoods } = useAuth();
  const [tab, setTab] = useState<AdminTab>('initiatives');

  if (!currentUser) return null;

  if (!isCommittee) {
    return (
      <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
        <span className="material-symbols-outlined mb-3 block text-4xl text-stone-300">
          admin_panel_settings
        </span>
        <h1 className="text-xl font-bold text-stone-800">لا تملك صلاحية الإدارة</h1>
        <p className="mt-2 text-sm text-stone-500">
          الوصول إلى هذه اللوحة يتطلب تكليف لجنة حي ساري المفعول أو إدارة نظام.
          لا يمكن اختيار دور من الواجهة.
        </p>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; superOnly?: boolean }> = [
    { id: 'initiatives', label: 'مراجعة المبادرات' },
    { id: 'invitations', label: 'الدعوات' },
    { id: 'phone-challenges', label: 'تحديات الهاتف' },
    { id: 'recoveries', label: 'الاسترداد وتغيير الهاتف', superOnly: true },
    { id: 'users', label: 'المستخدمون', superOnly: true },
    { id: 'tickets', label: 'تذاكر الدعم', superOnly: true },
  ];
  const visibleTabs = tabs.filter((item) => !item.superOnly || isSuperAdmin);
  const activeTab = visibleTabs.some((item) => item.id === tab)
    ? tab
    : visibleTabs[0]?.id ?? 'initiatives';
  const assignments = currentUser.committeeAssignments ?? [];
  const scopedNeighborhoods = neighborhoods.filter((row) =>
    currentUser.capabilities?.committeeNeighborhoodIds?.includes(row.id),
  );

  return (
    <div className="space-y-5">
      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
              مساحة إشراف موثّقة
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-stone-900">
              {isSuperAdmin ? 'لوحة إدارة النظام' : 'لوحة لجنة الحي'}
            </h1>
            <p className="mt-1 text-sm leading-6 text-stone-500">
              الصلاحيات من الخادم: {roleLabel(currentUser.role)}
              {isSuperAdmin
                ? ' · نطاق جميع الأحياء'
                : ` · ${currentUser.capabilities?.committeeNeighborhoodIds?.length ?? 0} حي مسند`}
            </p>
          </div>
          <div className="rounded-2xl bg-stone-50 px-4 py-3 text-xs text-stone-600">
            <p className="font-bold text-stone-800">{currentUser.name}</p>
            <p className="mt-0.5">المستخدم: {currentUser.id.slice(0, 8)}…</p>
            {!isSuperAdmin && (
              <p className="mt-1 max-w-xs">
                الأحياء: {scopedNeighborhoods.map((row) => row.name).join('، ') || 'لا يوجد تكليف ساري'}
              </p>
            )}
          </div>
        </div>

        <div className="hide-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="أقسام الإدارة">
          {visibleTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                activeTab === item.id
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {!isSuperAdmin && (
          <p className="mt-2 text-[11px] leading-5 text-stone-400">
            نطاق لجنتك: دعوات أحيائك، تحديات الهاتف، ومراجعة المبادرات فقط.
            أقسام المستخدمين والتذاكر والاسترداد لا تظهر لأن الخدمة تقصرها على
            إدارة النظام.
            {assignments.length > 0
              ? ` لديك ${assignments.length} تكليف لجنة ساري.`
              : ''}
          </p>
        )}
      </section>

      {activeTab === 'initiatives' && <InitiativesModerationTable />}
      {activeTab === 'invitations' && <AdminInvitationsPanel />}
      {activeTab === 'phone-challenges' && <AdminPhoneChallengesPanel />}
      {activeTab === 'recoveries' && isSuperAdmin && <AdminRecoveriesPanel />}
      {activeTab === 'users' && isSuperAdmin && <UserManagementTable />}
      {activeTab === 'tickets' && isSuperAdmin && <TicketsInbox />}
    </div>
  );
}
