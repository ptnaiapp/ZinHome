import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Package,
  RotateCcw,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { ACCOUNT_ROLE_META, NavTab } from '../types';
import { useStore } from '../context/StoreContext';
import { AccountSwitchModal } from './AccountSwitchModal';

interface LayoutProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Tổng quan', mobileLabel: 'Tổng quan', icon: Home },
  { id: 'buildings', label: 'Tòa nhà', mobileLabel: 'Tòa nhà', icon: Building2 },
  { id: 'rooms', label: 'Sơ đồ phòng', mobileLabel: 'Phòng', icon: LayoutGrid },
  { id: 'residence', label: 'Tạm trú & Giấy tờ', mobileLabel: 'Tạm trú', icon: FileCheck2 },
  { id: 'assets', label: 'Tài sản thiết bị', mobileLabel: 'Tài sản', icon: Package },
  { id: 'accounts', label: 'Quản lý tài khoản', mobileLabel: 'Tài khoản', icon: ShieldCheck },
];

export function Layout({ activeTab, onChangeTab, children }: LayoutProps) {
  const {
    user,
    activeAccount,
    activePermissions,
    signInWithGoogle,
    signOutUser,
    resetTrialData,
    toastMessage,
  } = useStore();

  const [showSwitchModal, setShowSwitchModal] = useState(false);

  const visibleNavItems = useMemo(() => {
    return NAV_ITEMS.filter((item) => {
      switch (item.id) {
        case 'overview':
          return activePermissions.overview.view;
        case 'buildings':
          return activePermissions.buildings.view;
        case 'rooms':
          return activePermissions.rooms.view;
        case 'residence':
          return activePermissions.residence.view;
        case 'assets':
          return activePermissions.assets.view;
        case 'accounts':
          return activeAccount.role === 'admin' && activePermissions.accounts.manage;
        default:
          return false;
      }
    });
  }, [activePermissions, activeAccount.role]);

  const roleMeta = ACCOUNT_ROLE_META[activeAccount.role];

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex flex-col md:flex-row">
      {/* Desktop / Tablet Left Sidebar */}
      <aside className="hidden md:flex md:w-64 lg:w-68 shrink-0 flex-col bg-white border-r border-[#E2E8F0] sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0D9488] flex items-center justify-center text-white font-bold text-base shrink-0">
              Z
            </div>
            <div className="min-w-0">
              <span className="block text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                Zin Home
              </span>
              <span className="block text-xs text-slate-500 truncate">
                Quản lý nhà trọ & căn hộ
              </span>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto" aria-label="Điều hướng chính">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0D9488]/10 text-[#0D9488] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#0D9488]' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2E8F0] space-y-3">
          {/* Active Staff Account & Switcher */}
          <div className="rounded-xl bg-slate-50 border border-[#E2E8F0] p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {activeAccount.fullName}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {roleMeta.shortLabel} · @{activeAccount.username}
                </p>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${roleMeta.badgeClass}`}
              >
                {roleMeta.shortLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSwitchModal(true)}
              className="w-full min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#E2E8F0] hover:border-[#0D9488] text-xs font-semibold text-slate-700 hover:text-[#0D9488] transition-colors whitespace-nowrap"
            >
              <UserCog className="w-3.5 h-3.5 shrink-0" />
              <span>Đổi tài khoản / Đăng nhập</span>
            </button>
          </div>

          {user ? (
            <div className="space-y-2">
              <div className="px-1">
                <p className="text-[11px] font-semibold text-slate-700 truncate">
                  Đồng bộ: {user.displayName || 'Chủ nhà Zin Home'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={signOutUser}
                className="w-full min-h-[38px] flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất Google</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Đăng nhập Google</span>
              </button>
              <button
                type="button"
                onClick={resetTrialData}
                className="w-full min-h-[36px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục dữ liệu mẫu</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Compact Top Header (< 15% cap) */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0D9488] flex items-center justify-center text-white font-bold text-sm shrink-0">
            Z
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            Zin Home
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSwitchModal(true)}
            className="min-h-[38px] max-w-[140px] px-2.5 py-1 rounded-xl border border-[#E2E8F0] bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 truncate"
          >
            <UserCog className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
            <span className="truncate">{roleMeta.shortLabel}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={signOutUser}
              aria-label="Đăng xuất Google"
              className="min-h-[38px] px-2.5 py-1 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="min-h-[38px] px-2.5 py-1 rounded-xl bg-[#0D9488] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Google</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 pb-24 md:pb-10">
        <div className="max-w-7xl mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      {visibleNavItems.length > 0 && (
        <nav
          aria-label="Thanh điều hướng di động"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] pb-safe"
        >
          <div
            className="grid h-16"
            style={{
              gridTemplateColumns: `repeat(${visibleNavItems.length}, minmax(0, 1fr))`,
            }}
          >
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[44px] px-0.5 transition-colors ${
                    active ? 'text-[#0D9488]' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                  <span
                    className={`text-[10px] leading-none whitespace-nowrap truncate max-w-full ${
                      active ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Lightweight Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:w-auto z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-medium shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-[#2DD4BF] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {showSwitchModal && (
        <AccountSwitchModal onClose={() => setShowSwitchModal(false)} />
      )}
    </div>
  );
}
