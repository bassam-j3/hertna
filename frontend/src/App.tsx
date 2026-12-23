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
import { ToastProvider, useToast } from './contexts/ToastContext';
import { AdminDashboardView } from './views/AdminDashboardView';
import { DisputeView } from './views/DisputeView';
import { HomeFeed } from './views/HomeFeed';
import { InitiativesView } from './views/InitiativesView';
import { MySwapsView } from './views/MySwapsView';
import { ProfileView } from './views/ProfileView';
import { SearchView } from './views/SearchView';

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <img src="/haretna_emblem.png" alt="" width={88} height={88} className="rounded-full dark:bg-white dark:p-1" />
      <p className="text-sm font-semibold text-ink-2">جارٍ التحقق من الجلسة…</p>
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
    <div className="panel p-10 text-center">
      <span className="material-symbols-outlined mb-3 block text-4xl text-ink-3">
        gavel
      </span>
      <h1 className="text-xl font-bold text-ink">ملفات القضايا</h1>
      <p className="mt-2 text-sm leading-6 text-ink-2">
        لا توجد قائمة عامة للقضايا. افتح ملف القضية من تبادل نشط أو من إشعار
        مخوّل يحمل رابط القضية.
      </p>
    </div>
  );
}

function AppContent() {
  const { currentUser, isLoading, restriction } = useAuth();
  const { showSuccess, showInfo } = useToast();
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
              openAdd={() =>
                restriction ? showInfo(restriction) : setIsAddOpen(true)
              }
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

      {isAddOpen && (
        <AddItemModal
          onClose={() => setIsAddOpen(false)}
          onCreated={() => {
            setDataVersion((value) => value + 1);
            setIsAddOpen(false);
            // The default feed never lists the viewer's own requests.
            showSuccess('نُشر طلبك. تجده في «طلباتي» على الصفحة الرئيسية.');
          }}
        />
      )}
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
