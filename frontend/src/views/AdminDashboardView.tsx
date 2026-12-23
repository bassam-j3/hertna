import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { InitiativesModerationTable } from '../components/admin/InitiativesModerationTable';
import { TicketsInbox } from '../components/admin/TicketsInbox';
import { UserManagementTable } from '../components/admin/UserManagementTable';
import { AdminInvitationsPanel } from '../components/admin/AdminInvitationsPanel';
import { AdminPhoneChallengesPanel } from '../components/admin/AdminPhoneChallengesPanel';
import { AdminRegistrationsPanel } from '../components/admin/AdminRegistrationsPanel';
import { AdminRecoveriesPanel } from '../components/admin/AdminRecoveriesPanel';
import { Notice } from '../components/ui/Notice';
import { useVisibleRefresh } from '../hooks/useVisibleRefresh';
import { AdminService } from '../services/adminService';
import { roleLabel } from '../utils/roles';

type AdminTab =
  | 'initiatives'
  | 'registrations'
  | 'invitations'
  | 'phone-challenges'
  | 'recoveries'
  | 'users'
  | 'tickets';

export function AdminDashboardView() {
  const { currentUser, isSuperAdmin, isCommittee, neighborhoods } = useAuth();
  const [tab, setTab] = useState<AdminTab>('initiatives');
  const [pendingRecoveries, setPendingRecoveries] = useState(0);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);

  const countRecoveries = useCallback(async () => {
    if (!isCommittee) return;
    try {
      const { pending } = await AdminService.recoverySummary();
      setPendingRecoveries(pending ?? 0);
    } catch {
      // Only a hint: the tab itself reports read errors.
    }
  }, [isCommittee]);

  const countRegistrations = useCallback(async () => {
    if (!isCommittee) return;
    try {
      const rows = await AdminService.registrations();
      setPendingRegistrations(
        rows.filter((row) => row.verificationStatus === 'PENDING_VERIFICATION')
          .length,
      );
    } catch {
      // Only a hint: the tab itself reports read errors.
    }
  }, [isCommittee]);

  const refreshCount = useCallback(() => {
    void countRecoveries();
    void countRegistrations();
  }, [countRecoveries, countRegistrations]);
  useEffect(refreshCount, [refreshCount, tab]);
  useVisibleRefresh(refreshCount);

  if (!currentUser) return null;

  if (!isCommittee) {
    return (
      <div className="rounded-3xl border border-dashed border-field-line bg-card p-10 text-center">
        <span className="material-symbols-outlined mb-3 block text-4xl text-ink-3">
          admin_panel_settings
        </span>
        <h1 className="text-xl font-bold text-ink">لا تملك صلاحية الإدارة</h1>
        <p className="mt-2 text-sm text-ink-2">
          الوصول إلى هذه اللوحة يتطلب تكليف لجنة حي ساري المفعول أو إدارة نظام.
          لا يمكن اختيار دور من الواجهة.
        </p>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; superOnly?: boolean }> = [
    { id: 'initiatives', label: 'مراجعة المبادرات' },
    { id: 'registrations', label: 'طلبات تسجيل الجيران' },
    { id: 'invitations', label: 'الدعوات' },
    { id: 'phone-challenges', label: 'تحديات الهاتف' },
    { id: 'recoveries', label: 'الاسترداد وتغيير الهاتف' },
    { id: 'users', label: 'المستخدمون', superOnly: true },
    { id: 'tickets', label: 'تذاكر الدعم', superOnly: true },
  ];
  const visibleTabs = tabs.filter((item) => !item.superOnly || isSuperAdmin);
  const pendingByTab: Partial<Record<AdminTab, number>> = {
    recoveries: pendingRecoveries,
    registrations: pendingRegistrations,
  };
  const activeTab = visibleTabs.some((item) => item.id === tab)
    ? tab
    : visibleTabs[0]?.id ?? 'initiatives';
  const assignments = currentUser.committeeAssignments ?? [];
  const scopedNeighborhoods = neighborhoods.filter((row) =>
    currentUser.capabilities?.committeeNeighborhoodIds?.includes(row.id),
  );

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-on-warn-soft">
              مساحة إشراف موثّقة
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-ink">
              {isSuperAdmin ? 'لوحة إدارة النظام' : 'لوحة لجنة الحي'}
            </h1>
            <p className="mt-1 text-sm leading-6 text-ink-2">
              الصلاحيات من الخادم: {roleLabel(currentUser.role)}
              {isSuperAdmin
                ? ' · نطاق جميع الأحياء'
                : ` · ${currentUser.capabilities?.committeeNeighborhoodIds?.length ?? 0} حي مسند`}
            </p>
          </div>
          <div className="rounded-2xl bg-low px-4 py-3 text-xs text-ink-2">
            <p className="font-bold text-ink">{currentUser.name}</p>
            <p className="mt-0.5">المستخدم: {currentUser.id.slice(0, 8)}…</p>
            {!isSuperAdmin && (
              <p className="mt-1 max-w-xs">
                الأحياء: {scopedNeighborhoods.map((row) => row.name).join('، ') || 'لا يوجد تكليف ساري'}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="أقسام الإدارة">
          {visibleTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                activeTab === item.id
                  ? 'bg-primary-fill text-white'
                  : 'bg-container text-ink-2 hover:bg-high'
              }`}
            >
              {item.label}
              {(pendingByTab[item.id] ?? 0) > 0 && (
                <span className="ms-2 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-on-accent">
                  {pendingByTab[item.id]}
                </span>
              )}
            </button>
          ))}
        </div>
        {!isSuperAdmin && (
          <p className="mt-2 text-[11px] leading-5 text-ink-2">
            نطاق لجنتك: مراجعة المبادرات، توثيق المسجّلين الجدد، دعوات أحيائك، تحديات الهاتف، ومتابعة
            طلبات الاسترداد وتغيير الهاتف في أحيائك للاطلاع فقط؛ اعتمادها لإدارة
            النظام. قسما المستخدمين والتذاكر مقصوران على إدارة النظام.
            {assignments.length > 0
              ? ` لديك ${assignments.length} تكليف لجنة ساري.`
              : ''}
          </p>
        )}
      </section>

      {pendingRecoveries > 0 && activeTab !== 'recoveries' && (
        <Notice tone="warning" icon="support_agent" role="status">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>
              طلبات استرداد وتغيير هاتف بانتظار المراجعة:{' '}
              <strong>{pendingRecoveries}</strong>
            </span>
            <button
              type="button"
              onClick={() => setTab('recoveries')}
              className="btn btn-primary"
            >
              عرض الطلبات
            </button>
          </span>
        </Notice>
      )}

      {activeTab === 'initiatives' && <InitiativesModerationTable />}
      {activeTab === 'registrations' && (
        <AdminRegistrationsPanel onPendingChange={setPendingRegistrations} />
      )}
      {activeTab === 'invitations' && <AdminInvitationsPanel />}
      {activeTab === 'phone-challenges' && <AdminPhoneChallengesPanel />}
      {activeTab === 'recoveries' && <AdminRecoveriesPanel />}
      {activeTab === 'users' && isSuperAdmin && <UserManagementTable />}
      {activeTab === 'tickets' && isSuperAdmin && <TicketsInbox />}
    </div>
  );
}
