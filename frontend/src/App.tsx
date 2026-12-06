import { useState } from 'react';
import {
  BrowserRouter as Router,
  Navigate,
  Route,
  Routes,
  useParams,
} from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AddItemModal } from './components/modals/AddItemModal';
import { LoginModal } from './components/modals/LoginModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AdminDashboardView } from './views/AdminDashboardView';
import { DisputeView } from './views/DisputeView';
import { HomeFeed } from './views/HomeFeed';
import { InitiativesView } from './views/InitiativesView';
import { MySwapsView } from './views/MySwapsView';
import { ProfileView } from './views/ProfileView';
import { SearchView } from './views/SearchView';

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-100 px-4" dir="rtl">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-800 text-white shadow-lg">
          <span className="material-symbols-outlined text-3xl">diversity_3</span>
        </span>
        <p className="text-sm font-semibold text-stone-600">جارٍ التحقق من الجلسة…</p>
        <p className="text-xs text-stone-400">
          نستخدم كوكي HttpOnly؛ لا نقرأ رموز الدخول من المتصفح.
        </p>
      </div>
    </div>
  );
}

/**
 * Notification deep links may use the backend's aggregate path. Exchanges are
 * not a separate screen in this web client, so route the permitted deep link to
 * the real swap panel rather than inventing an exchange page.
 */
function ExchangeDeepLink() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/swaps?swap=${encodeURIComponent(id ?? '')}`} replace />;
}

function DisputesLanding() {
  return (
    <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
      <span className="material-symbols-outlined mb-3 block text-4xl text-stone-300">
        gavel
      </span>
      <h1 className="text-xl font-bold text-stone-800">ملفات القضايا</h1>
      <p className="mt-2 text-sm leading-6 text-stone-500">
        لا توجد قائمة عامة للقضايا. افتح ملف القضية من تبادل نشط أو من إشعار
        مخوّل يحمل رابط القضية.
      </p>
    </div>
  );
}

function AppContent() {
  const { currentUser, isLoading } = useAuth();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  if (isLoading) return <LoadingScreen />;
  if (!currentUser) return <LoginModal />;

  return (
    <>
      <Routes>
        <Route
          element={
            <AppLayout
              key={currentUser.id}
              openAdd={() => setIsAddOpen(true)}
              dataVersion={dataVersion}
            />
          }
        >
          <Route path="/" element={<HomeFeed />} />
          <Route path="/search" element={<SearchView />} />
          <Route path="/swaps" element={<MySwapsView />} />
          <Route path="/profile" element={<ProfileView />} />
          <Route path="/account" element={<Navigate to="/profile" replace />} />
          <Route path="/admin" element={<AdminDashboardView />} />
          <Route path="/initiatives" element={<InitiativesView />} />
          <Route path="/initiatives/:id" element={<InitiativesView />} />
          <Route path="/disputes" element={<DisputesLanding />} />
          <Route path="/disputes/:id" element={<DisputeView />} />
          <Route path="/exchanges/:id" element={<ExchangeDeepLink />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>

      <AddItemModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onCreated={() => {
          setDataVersion((value) => value + 1);
          setIsAddOpen(false);
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Router>
          <AppContent />
        </Router>
      </ToastProvider>
    </AuthProvider>
  );
}
