import { Outlet, useOutletContext } from 'react-router-dom';
import { VerificationBanner } from './VerificationBanner';
import { TopAppBar } from './TopAppBar';
import { BottomNav } from './BottomNav';

export interface AppOutletContext {
  openAdd: () => void;
  dataVersion: number;
}

export function useAppOutlet() {
  return useOutletContext<AppOutletContext>();
}

export function AppLayout({
  openAdd,
  dataVersion,
}: {
  openAdd: () => void;
  dataVersion: number;
}) {
  return (
    <div className="min-h-screen pb-24 md:pb-0">
      <TopAppBar onAdd={openAdd} />
      <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
        <VerificationBanner />
        <Outlet context={{ openAdd, dataVersion } satisfies AppOutletContext} />
      </main>
      <BottomNav onAdd={openAdd} />
    </div>
  );
}
