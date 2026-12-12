import React, { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { StoreProvider, useStore } from './context/StoreContext';
import { OverviewPage } from './pages/OverviewPage';
import { BuildingsPage } from './pages/BuildingsPage';
import { RoomsPage } from './pages/RoomsPage';
import { ResidencePage } from './pages/ResidencePage';
import { AssetsPage } from './pages/AssetsPage';
import { NavTab } from './types';

function MainAppContent() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [targetResidenceId, setTargetResidenceId] = useState<string | null>(null);
  const { loadingData } = useStore();

  const handleOpenResidence = (residenceId: string) => {
    setTargetResidenceId(residenceId);
    setActiveTab('residence');
  };

  return (
    <Layout activeTab={activeTab} onChangeTab={setActiveTab}>
      {loadingData ? (
        <div className="space-y-4">
          <div className="h-8 w-56 rounded-xl bg-slate-200/70 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="zin-card h-32 p-5 bg-white animate-pulse" />
            ))}
          </div>
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <OverviewPage
              onNavigate={setActiveTab}
              onOpenResidence={handleOpenResidence}
            />
          )}
          {activeTab === 'buildings' && <BuildingsPage />}
          {activeTab === 'rooms' && <RoomsPage onNavigate={setActiveTab} />}
          {activeTab === 'residence' && (
            <ResidencePage
              initialResidenceId={targetResidenceId}
              onConsumeInitial={() => setTargetResidenceId(null)}
            />
          )}
          {activeTab === 'assets' && <AssetsPage />}
        </>
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <MainAppContent />
      </StoreProvider>
    </ErrorBoundary>
  );
}
