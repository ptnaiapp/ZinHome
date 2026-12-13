import React, { useEffect, useMemo, useState } from 'react';
import { Lock, LogOut, ShieldAlert, UserCog } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { AccountSwitchModal } from './components/AccountSwitchModal';
import { BrandSplashScreen, LoginScreen } from './components/LoginScreen';
import { StoreProvider, useStore } from './context/StoreContext';
import { OverviewPage } from './pages/OverviewPage';
import { BuildingsPage } from './pages/BuildingsPage';
import { RoomsPage } from './pages/RoomsPage';
import { ResidencePage } from './pages/ResidencePage';
import { AssetsPage } from './pages/AssetsPage';
import { AccountsPage } from './pages/AccountsPage';
import { ACCOUNT_ROLE_META, NavTab } from './types';

function MainAppContent() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [targetResidenceId, setTargetResidenceId] = useState<string | null>(null);
  const [showLockedSwitchModal, setShowLockedSwitchModal] = useState(false);

  const {
    authLoading,
    isAuthenticated,
    loadingData,
    activeAccount,
    activePermissions,
    logout,
  } = useStore();

  const permittedTabs = useMemo<NavTab[]>(() => {
    const tabs: NavTab[] = [];
    if (activePermissions.overview.view) tabs.push('overview');
    if (activePermissions.buildings.view) tabs.push('buildings');
    if (activePermissions.rooms.view) tabs.push('rooms');
    if (activePermissions.residence.view) tabs.push('residence');
    if (activePermissions.assets.view) tabs.push('assets');
    if (activeAccount.role === 'admin' && activePermissions.accounts.manage) {
      tabs.push('accounts');
    }
    return tabs;
  }, [activePermissions, activeAccount.role]);

  useEffect(() => {
    if (permittedTabs.length > 0 && !permittedTabs.includes(activeTab)) {
      setActiveTab(permittedTabs[0]);
    }
  }, [permittedTabs, activeTab]);

  if (authLoading) {
    return <BrandSplashScreen />;
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const handleOpenResidence = (residenceId: string) => {
    if (!activePermissions.residence.view) return;
    setTargetResidenceId(residenceId);
    setActiveTab('residence');
  };

  if (activeAccount.status === 'locked') {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-4">
        <div className="zin-card max-w-md w-full p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900">
              Tài khoản đang bị tạm khóa
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tài khoản <span className="font-semibold text-slate-900">{activeAccount.fullName}</span>{' '}
              (@{activeAccount.username}) hiện đã bị Admin tạm khóa quyền truy cập hệ thống Zin Home.
            </p>
            {activeAccount.note && (
              <p className="text-xs text-slate-500 pt-1">Ghi chú: {activeAccount.note}</p>
            )}
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setShowLockedSwitchModal(true)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition-colors"
            >
              <UserCog className="w-4 h-4" />
              <span>Đăng nhập tài khoản khác</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>

        {showLockedSwitchModal && (
          <AccountSwitchModal onClose={() => setShowLockedSwitchModal(false)} />
        )}
      </div>
    );
  }

  const effectiveTab = permittedTabs.includes(activeTab) ? activeTab : permittedTabs[0];

  return (
    <Layout activeTab={effectiveTab || 'overview'} onChangeTab={setActiveTab}>
      {loadingData ? (
        <div className="space-y-4">
          <div className="h-8 w-56 rounded-xl bg-slate-200/70 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="zin-card h-32 p-5 bg-white animate-pulse" />
            ))}
          </div>
        </div>
      ) : permittedTabs.length === 0 ? (
        <div className="zin-card max-w-lg mx-auto p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Chưa có menu nào được cấp quyền
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Tài khoản <span className="font-semibold">{activeAccount.fullName}</span> (
            {ACCOUNT_ROLE_META[activeAccount.role].label}) hiện chưa được bật quyền xem mục nào. Vui lòng liên hệ Admin để cập nhật phân quyền.
          </p>
        </div>
      ) : (
        <>
          {effectiveTab === 'overview' && activePermissions.overview.view && (
            <OverviewPage
              onNavigate={setActiveTab}
              onOpenResidence={handleOpenResidence}
            />
          )}
          {effectiveTab === 'buildings' && activePermissions.buildings.view && <BuildingsPage />}
          {effectiveTab === 'rooms' && activePermissions.rooms.view && (
            <RoomsPage onNavigate={setActiveTab} />
          )}
          {effectiveTab === 'residence' && activePermissions.residence.view && (
            <ResidencePage
              initialResidenceId={targetResidenceId}
              onConsumeInitial={() => setTargetResidenceId(null)}
            />
          )}
          {effectiveTab === 'assets' && activePermissions.assets.view && <AssetsPage />}
          {effectiveTab === 'accounts' &&
            activeAccount.role === 'admin' &&
            activePermissions.accounts.manage && <AccountsPage />}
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
