import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock, LogOut, ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmDeleteProvider } from './components/ConfirmDeleteModal';
import { Layout } from './components/Layout';
import { BrandSplashScreen, LoginScreen } from './components/LoginScreen';
import { StoreProvider, useStore } from './context/StoreContext';
import { OverviewPage } from './pages/OverviewPage';
import { TodoPage } from './pages/TodoPage';
import { BuildingsPage } from './pages/BuildingsPage';
import { RoomsPage } from './pages/RoomsPage';
import { UtilityClosingPage } from './pages/UtilityClosingPage';
import { TenantsPage } from './pages/TenantsPage';
import { RoomHistoryPage } from './pages/RoomHistoryPage';
import { TenantBillingPage } from './pages/TenantBillingPage';
import { MaintenanceReportsPage } from './pages/MaintenanceReportsPage';
import { ResidencePage } from './pages/ResidencePage';
import { AssetsPage } from './pages/AssetsPage';
import { DocumentArchivePage } from './pages/DocumentArchivePage';
import { SeoPortalPage } from './pages/SeoPortalPage';
import { CashflowReportPage } from './pages/CashflowReportPage';
import { ShareholdersPage } from './pages/ShareholdersPage';
import { ShareholderPortalPage } from './pages/ShareholderPortalPage';
import { AccountsPage } from './pages/AccountsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RoomModalTab } from './components/RoomActionModal';
import {
  ACCOUNT_ROLE_META,
  NavTab,
  ResidenceOpenTarget,
  canAccountManageShareholder2,
  isAdminOrSuperAdmin,
  isSeoRestrictedAccount,
  isShareholderRoleAccount,
  isTenantAccount,
  resolveAccountPortalKind,
} from './types';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from './lib/navStatePersistence';

function MainAppContent() {
  const [activeTab, setActiveTab] = useState<NavTab>(
    () => loadPersistedNavState().tab
  );
  const [targetResidenceId, setTargetResidenceId] = useState<string | null>(null);
  const [targetResidenceRoomId, setTargetResidenceRoomId] = useState<string | null>(null);
  const [targetResidence, setTargetResidence] = useState<ResidenceOpenTarget | null>(null);
  const [targetRoomId, setTargetRoomId] = useState<string | null>(null);
  const [targetRoomTab, setTargetRoomTab] = useState<RoomModalTab | null>(null);
  const [targetRoomsBuildingId, setTargetRoomsBuildingId] = useState<string | null>(null);
  const [targetTenantsVehicleOnly, setTargetTenantsVehicleOnly] = useState(false);
  const [targetAddBuilding, setTargetAddBuilding] = useState(false);

  const {
    authLoading,
    isAuthenticated,
    accountResolved,
    loadingData,
    activeAccount,
    activePermissions,
    canAccessShareholders,
    logout,
  } = useStore();

  const wasAuthenticatedRef = useRef(isAuthenticated);

  // Strict ordered role routing:
  // 1. super_admin / admin                          -> full management
  // 2. tenant                                       -> mandatory Tenant Portal (3 tabs)
  // 3. shareholder / shareholder_1 / shareholder_2  -> mandatory Cổng Cổ đông (3 or 4 tabs, BEFORE SEO!)
  // 4. seo_leader / seo / viewer                    -> SEO Portal only
  // 5. staff/manager/acct                           -> permitted management tabs
  const portalKind = useMemo(
    () => resolveAccountPortalKind(activeAccount, activePermissions),
    [activeAccount, activePermissions]
  );

  const isTenantLocked = portalKind === 'tenant' || isTenantAccount(activeAccount);
  const isShareholderLocked =
    !isTenantLocked &&
    (portalKind === 'shareholder' || isShareholderRoleAccount(activeAccount));
  const canManageSh2 =
    isShareholderLocked && canAccountManageShareholder2(activeAccount);
  const isSeoLocked =
    !isTenantLocked &&
    !isShareholderLocked &&
    (portalKind === 'seo' || isSeoRestrictedAccount(activeAccount, activePermissions));

  const permittedTabs = useMemo<NavTab[]>(() => {
    if (isTenantLocked) {
      return ['tenant_billing', 'maintenance_reports', 'profile'];
    }
    if (isShareholderLocked) {
      return canManageSh2
        ? ['shareholder_portal', 'shareholder_projects', 'shareholder_team', 'profile']
        : ['shareholder_portal', 'shareholder_projects', 'profile'];
    }
    if (isSeoLocked) {
      return ['seo_portal', 'profile'];
    }
    const tabs: NavTab[] = [];
    if (activePermissions.overview.view) tabs.push('overview');
    if (
      isAdminOrSuperAdmin(activeAccount) ||
      activePermissions.rooms.view ||
      activePermissions.residence.view ||
      activePermissions.assets.view
    ) {
      tabs.push('todos');
    }
    if (activePermissions.buildings.view) tabs.push('buildings');
    if (activePermissions.rooms.view || activePermissions.residence.view) {
      tabs.push('tenants');
    }
    if (activePermissions.rooms.view) {
      tabs.push('rooms');
      tabs.push('utility_closing');
      tabs.push('room_history');
    }
    if (
      isAdminOrSuperAdmin(activeAccount) ||
      activePermissions.rooms.view ||
      activePermissions.assets.view
    ) {
      tabs.push('maintenance_reports');
    }
    if (activePermissions.residence.view) tabs.push('residence');
    if (activePermissions.assets.view) tabs.push('assets');
    if (isAdminOrSuperAdmin(activeAccount) || (activePermissions.documents?.view ?? true)) {
      tabs.push('documents');
    }
    if (
      !isTenantLocked &&
      (isAdminOrSuperAdmin(activeAccount) ||
        activeAccount.role === 'seo_leader' ||
        activeAccount.role === 'seo' ||
        activeAccount.role === 'viewer' ||
        (activePermissions.seo?.view ?? activeAccount.role !== 'accountant'))
    ) {
      tabs.push('seo_portal');
    }
    if (
      !isTenantLocked &&
      (isAdminOrSuperAdmin(activeAccount) ||
        activePermissions.overview.viewProfitAndExpenses)
    ) {
      tabs.push('cashflow_report');
    }
    if (!isTenantLocked && canAccessShareholders) {
      tabs.push('shareholders');
    }
    if (isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage) {
      tabs.push('accounts');
    }
    tabs.push('profile');
    return tabs;
  }, [isTenantLocked, isShareholderLocked, canManageSh2, isSeoLocked, activePermissions, activeAccount, canAccessShareholders]);

  // Reset active tab cleanly when user logs out (or session ends)
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      setActiveTab('overview');
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Hard-lock tenant, shareholder, and SEO accounts into their dedicated portals
  useEffect(() => {
    if (authLoading || !isAuthenticated || !accountResolved) return;
    if (isTenantLocked) {
      const allowedTenantTab: NavTab =
        activeTab === 'maintenance_reports' || activeTab === 'profile'
          ? activeTab
          : 'tenant_billing';
      if (activeTab !== allowedTenantTab) {
        setActiveTab(allowedTenantTab);
      }
      updatePersistedNavState({ tab: allowedTenantTab });
      return;
    }
    if (isShareholderLocked) {
      const allowedShTab: NavTab =
        activeTab === 'shareholder_projects' ||
        activeTab === 'profile' ||
        (canManageSh2 && activeTab === 'shareholder_team')
          ? activeTab
          : 'shareholder_portal';
      if (activeTab !== allowedShTab) {
        setActiveTab(allowedShTab);
      }
      updatePersistedNavState({ tab: allowedShTab });
      return;
    }
    if (isSeoLocked) {
      const allowedSeoTab: NavTab = activeTab === 'profile' ? 'profile' : 'seo_portal';
      if (activeTab !== allowedSeoTab) {
        setActiveTab(allowedSeoTab);
      }
      updatePersistedNavState({ tab: allowedSeoTab });
    }
  }, [authLoading, isAuthenticated, accountResolved, isTenantLocked, isShareholderLocked, canManageSh2, isSeoLocked, activeTab]);

  // Enforce permittedTabs and sync URL after authentication & permissions finish loading
  useEffect(() => {
    if (authLoading || !isAuthenticated || !accountResolved || loadingData) return;
    if (permittedTabs.length === 0) return;

    if (isTenantLocked) {
      const allowedTenantTab: NavTab =
        activeTab === 'maintenance_reports' || activeTab === 'profile'
          ? activeTab
          : 'tenant_billing';
      if (activeTab !== allowedTenantTab) {
        setActiveTab(allowedTenantTab);
      }
      updatePersistedNavState({ tab: allowedTenantTab });
      return;
    }

    if (isShareholderLocked) {
      const allowedShTab: NavTab =
        activeTab === 'shareholder_projects' ||
        activeTab === 'profile' ||
        (canManageSh2 && activeTab === 'shareholder_team')
          ? activeTab
          : 'shareholder_portal';
      if (activeTab !== allowedShTab) {
        setActiveTab(allowedShTab);
      }
      updatePersistedNavState({ tab: allowedShTab });
      return;
    }

    if (isSeoLocked) {
      const allowedSeoTab: NavTab = activeTab === 'profile' ? 'profile' : 'seo_portal';
      if (activeTab !== allowedSeoTab) {
        setActiveTab(allowedSeoTab);
      }
      updatePersistedNavState({ tab: allowedSeoTab });
      return;
    }

    if (activeTab === 'shareholders' && !canAccessShareholders) {
      updatePersistedNavState({ tab: 'shareholders' });
      return;
    }

    if (!permittedTabs.includes(activeTab)) {
      const fallback = permittedTabs[0];
      setActiveTab(fallback);
      updatePersistedNavState({ tab: fallback });
      return;
    }

    updatePersistedNavState({ tab: activeTab });
  }, [
    authLoading,
    isAuthenticated,
    accountResolved,
    loadingData,
    isTenantLocked,
    isShareholderLocked,
    canManageSh2,
    isSeoLocked,
    permittedTabs,
    activeTab,
    canAccessShareholders,
  ]);

  const handleSelectTab = useCallback(
    (nextTab: NavTab) => {
      if (isTenantLocked) {
        const targetTenantTab: NavTab =
          nextTab === 'maintenance_reports' || nextTab === 'profile'
            ? nextTab
            : 'tenant_billing';
        setActiveTab(targetTenantTab);
        updatePersistedNavState({ tab: targetTenantTab });
        return;
      }
      if (isShareholderLocked) {
        const targetShTab: NavTab =
          nextTab === 'shareholder_projects' ||
          nextTab === 'profile' ||
          (canManageSh2 && nextTab === 'shareholder_team')
            ? nextTab
            : 'shareholder_portal';
        setActiveTab(targetShTab);
        updatePersistedNavState({ tab: targetShTab });
        return;
      }
      if (isSeoLocked) {
        const targetSeoTab: NavTab = nextTab === 'profile' ? 'profile' : 'seo_portal';
        setActiveTab(targetSeoTab);
        updatePersistedNavState({ tab: targetSeoTab });
        return;
      }
      if (!permittedTabs.includes(nextTab)) return;
      if (nextTab === 'tenants') {
        setTargetTenantsVehicleOnly(false);
      }
      setActiveTab(nextTab);
      updatePersistedNavState({ tab: nextTab });
    },
    [isTenantLocked, isShareholderLocked, canManageSh2, isSeoLocked, permittedTabs]
  );

  if (authLoading || (isAuthenticated && !accountResolved)) {
    return <BrandSplashScreen />;
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const handleOpenResidence = (residenceId: string | null, roomId?: string) => {
    if (isTenantLocked || isSeoLocked) return;
    if (activePermissions.rooms.view && roomId) {
      handleOpenRoom(roomId, 'members');
      return;
    }
    if (!activePermissions.residence.view) return;
    setTargetResidence(null);
    setTargetResidenceId(residenceId);
    setTargetResidenceRoomId(roomId || null);
    handleSelectTab('residence');
  };

  const handleOpenResidenceTarget = (target: ResidenceOpenTarget) => {
    if (isTenantLocked || isSeoLocked) return;
    if (activePermissions.rooms.view && target.roomId) {
      handleOpenRoom(target.roomId, 'members');
      return;
    }
    if (!activePermissions.residence.view) return;
    setTargetResidenceId(null);
    setTargetResidenceRoomId(null);
    setTargetResidence(target);
    handleSelectTab('residence');
  };

  const handleOpenRoom = (roomId: string, tab: RoomModalTab = 'edit') => {
    if (isTenantLocked || isSeoLocked || !activePermissions.rooms.view) return;
    setTargetRoomId(roomId);
    setTargetRoomTab(tab);
    handleSelectTab('rooms');
  };

  const handleOpenQuickExcel = (buildingId?: string, monthKey?: string) => {
    if (isTenantLocked || isSeoLocked || !activePermissions.rooms.view) return;
    setTargetRoomsBuildingId(buildingId || null);
    updatePersistedNavState({
      tab: 'utility_closing',
      utilView: 'excel',
      ...(buildingId ? { utilBuilding: buildingId } : {}),
      ...(monthKey ? { utilMonth: monthKey } : {}),
    });
    setActiveTab('utility_closing');
  };

  const handleOpenVehicles = () => {
    if (isTenantLocked || isSeoLocked || (!activePermissions.rooms.view && !activePermissions.residence.view)) return;
    setTargetTenantsVehicleOnly(true);
    updatePersistedNavState({
      tab: 'tenants',
      tenDistrict: 'all',
      tenBuilding: 'all',
      tenVeh: 'all',
    });
    setActiveTab('tenants');
  };

  const handleOpenAddBuilding = () => {
    if (isTenantLocked || isSeoLocked || !activePermissions.buildings.view) return;
    setTargetAddBuilding(true);
    handleSelectTab('buildings');
  };

  if (activeAccount.status === 'locked') {
    return (
      <div className="min-h-screen bg-[#F4FAFB] flex items-center justify-center p-4">
        <div className="zin-card max-w-md w-full p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-[#0F292E]">
              Tài khoản đang bị tạm khóa
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tài khoản <span className="font-semibold text-[#0F292E]">{activeAccount.fullName}</span>{' '}
              (@{activeAccount.username}) hiện đã bị Admin tạm khóa quyền truy cập hệ thống Zin Home.
            </p>
            {activeAccount.note && (
              <p className="text-xs text-slate-500 pt-1">Ghi chú: {activeAccount.note}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    );
  }

  const effectiveTab: NavTab = isTenantLocked
    ? activeTab === 'maintenance_reports' || activeTab === 'profile'
      ? activeTab
      : 'tenant_billing'
    : isShareholderLocked
      ? activeTab === 'shareholder_projects' ||
        activeTab === 'profile' ||
        (canManageSh2 && activeTab === 'shareholder_team')
        ? activeTab
        : 'shareholder_portal'
      : isSeoLocked
        ? activeTab === 'profile'
          ? 'profile'
          : 'seo_portal'
        : activeTab === 'shareholders'
          ? 'shareholders'
          : permittedTabs.includes(activeTab)
            ? activeTab
            : permittedTabs[0] || 'profile';

  return (
    <Layout
      activeTab={effectiveTab}
      onChangeTab={handleSelectTab}
      onOpenQuickExcel={() => handleOpenQuickExcel()}
    >
      {loadingData ? (
        <div className="space-y-4 p-4 md:p-0">
          <div className="h-8 w-56 rounded-xl bg-[#D9EFF1]/70 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="zin-card h-32 p-5 bg-white animate-pulse" />
            ))}
          </div>
        </div>
      ) : permittedTabs.length === 0 && effectiveTab !== 'shareholders' ? (
        <div className="zin-card max-w-lg mx-auto m-4 md:my-8 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#F59E0B] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-[#0F292E]">
            Chưa có menu nào được cấp quyền
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Tài khoản <span className="font-semibold">{activeAccount.fullName}</span> (
            {ACCOUNT_ROLE_META[activeAccount.role].label}) hiện chưa được bật quyền xem mục nào. Vui lòng liên hệ Admin để cập nhật phân quyền.
          </p>
        </div>
      ) : (
        <>
          {isShareholderLocked && effectiveTab === 'shareholder_portal' && (
            <ShareholderPortalPage view="report" />
          )}
          {isShareholderLocked && effectiveTab === 'shareholder_projects' && (
            <ShareholderPortalPage view="projects" />
          )}
          {isShareholderLocked && effectiveTab === 'shareholder_team' && canManageSh2 && (
            <ShareholderPortalPage view="team" />
          )}
          {!isTenantLocked && !isShareholderLocked && !isSeoLocked && effectiveTab === 'overview' && activePermissions.overview.view && (
            <OverviewPage
              onNavigate={handleSelectTab}
              onOpenResidence={handleOpenResidence}
              onOpenRoom={(roomId) => handleOpenRoom(roomId, 'edit')}
              onOpenQuickExcel={handleOpenQuickExcel}
              onOpenVehicles={handleOpenVehicles}
              onOpenAddBuilding={handleOpenAddBuilding}
            />
          )}
          {!isTenantLocked &&
            !isSeoLocked &&
            effectiveTab === 'todos' &&
            permittedTabs.includes('todos') && (
              <TodoPage
                onNavigate={handleSelectTab}
                onOpenRoom={handleOpenRoom}
                onOpenResidence={handleOpenResidence}
                onOpenQuickExcel={handleOpenQuickExcel}
              />
            )}
          {!isTenantLocked && !isSeoLocked && effectiveTab === 'buildings' && activePermissions.buildings.view && (
            <BuildingsPage
              initialOpenCreate={targetAddBuilding}
              onConsumeInitial={() => setTargetAddBuilding(false)}
            />
          )}
          {!isTenantLocked &&
            !isSeoLocked &&
            effectiveTab === 'tenants' &&
            (activePermissions.rooms.view || activePermissions.residence.view) && (
              <TenantsPage
                initialVehicleOnly={targetTenantsVehicleOnly}
                onConsumeInitial={() => setTargetTenantsVehicleOnly(false)}
                onOpenRoom={handleOpenRoom}
                onOpenResidence={handleOpenResidenceTarget}
              />
            )}
          {!isTenantLocked && !isSeoLocked && effectiveTab === 'rooms' && activePermissions.rooms.view && (
            <RoomsPage
              onNavigate={handleSelectTab}
              initialRoomId={targetRoomId}
              initialRoomModalTab={targetRoomTab}
              initialBuildingId={targetRoomsBuildingId}
              onConsumeInitial={() => {
                setTargetRoomId(null);
                setTargetRoomTab(null);
                setTargetRoomsBuildingId(null);
              }}
            />
          )}
          {!isTenantLocked &&
            !isSeoLocked &&
            effectiveTab === 'utility_closing' &&
            activePermissions.rooms.view && (
              <UtilityClosingPage
                onNavigate={handleSelectTab}
                initialBuildingId={targetRoomsBuildingId}
                onConsumeInitial={() => {
                  setTargetRoomsBuildingId(null);
                }}
              />
            )}
          {!isTenantLocked && !isSeoLocked && effectiveTab === 'room_history' && activePermissions.rooms.view && (
            <RoomHistoryPage onOpenRoom={handleOpenRoom} />
          )}
          {isTenantLocked && effectiveTab === 'tenant_billing' && (
            <TenantBillingPage />
          )}
          {effectiveTab === 'maintenance_reports' && permittedTabs.includes('maintenance_reports') && (
            <MaintenanceReportsPage />
          )}
          {!isTenantLocked && !isSeoLocked && effectiveTab === 'residence' && activePermissions.residence.view && (
            <ResidencePage
              initialResidenceId={targetResidenceId}
              initialRoomId={targetResidenceRoomId}
              initialTarget={targetResidence}
              onConsumeInitial={() => {
                setTargetResidenceId(null);
                setTargetResidenceRoomId(null);
                setTargetResidence(null);
              }}
            />
          )}
          {!isTenantLocked && !isSeoLocked && effectiveTab === 'assets' && activePermissions.assets.view && (
            <AssetsPage />
          )}
          {!isTenantLocked &&
            !isSeoLocked &&
            effectiveTab === 'documents' &&
            (isAdminOrSuperAdmin(activeAccount) || (activePermissions.documents?.view ?? true)) && (
              <DocumentArchivePage />
            )}
          {!isTenantLocked &&
            effectiveTab === 'seo_portal' &&
            permittedTabs.includes('seo_portal') && <SeoPortalPage />}
          {!isTenantLocked &&
            !isSeoLocked &&
            effectiveTab === 'cashflow_report' &&
            permittedTabs.includes('cashflow_report') && <CashflowReportPage />}
          {!isTenantLocked && !isShareholderLocked && !isSeoLocked && effectiveTab === 'shareholders' && (
            <ShareholdersPage
              onBackOverview={
                permittedTabs.includes('overview') ? () => handleSelectTab('overview') : undefined
              }
            />
          )}
          {!isTenantLocked &&
            !isShareholderLocked &&
            !isSeoLocked &&
            effectiveTab === 'accounts' &&
            isAdminOrSuperAdmin(activeAccount) &&
            activePermissions.accounts.manage && <AccountsPage />}
          {effectiveTab === 'profile' && (
            <ProfilePage
              onBack={
                isTenantLocked
                  ? () => handleSelectTab('tenant_billing')
                  : isShareholderLocked
                    ? () => handleSelectTab('shareholder_portal')
                    : isSeoLocked
                      ? () => handleSelectTab('seo_portal')
                      : undefined
              }
              backLabel={
                isTenantLocked
                  ? 'Quay lại Tiền phòng'
                  : isShareholderLocked
                    ? 'Quay lại Cổng Cổ đông'
                    : 'Quay lại Thông tin SEO'
              }
            />
          )}
        </>
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <ConfirmDeleteProvider>
          <MainAppContent />
        </ConfirmDeleteProvider>
      </StoreProvider>
    </ErrorBoundary>
  );
}
