import React from 'react';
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
} from 'lucide-react';
import { NavTab } from '../types';
import { useStore } from '../context/StoreContext';

interface LayoutProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Tổng quan', mobileLabel: 'Tổng quan', icon: Home },
  { id: 'buildings', label: 'Tòa nhà', mobileLabel: 'Tòa nhà', icon: Building2 },
  { id: 'rooms', label: 'Sơ đồ phòng', mobileLabel: 'Phòng', icon: LayoutGrid },
  { id: 'residence', label: 'Tạm trú & Giấy tờ', mobileLabel: 'Tạm trú', icon: FileCheck2 },
  { id: 'assets', label: 'Tài sản thiết bị', mobileLabel: 'Tài sản', icon: Package },
];

export function Layout({ activeTab, onChangeTab, children }: LayoutProps) {
  const { user, signInWithGoogle, signOutUser, resetTrialData, toastMessage } = useStore();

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

        <nav className="flex-1 px-3 py-5 space-y-1.5" aria-label="Điều hướng chính">
          {NAV_ITEMS.map((item) => {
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
          {user ? (
            <div className="space-y-2.5">
              <div className="px-2">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {user.displayName || 'Chủ nhà Zin Home'}
                </p>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={signOutUser}
                className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-500 px-1 leading-relaxed">
                Đang dùng dữ liệu mẫu cục bộ. Đăng nhập để lưu đám mây.
              </p>
              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full min-h-[42px] flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Đăng nhập Google</span>
              </button>
              <button
                type="button"
                onClick={resetTrialData}
                className="w-full min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục dữ liệu mẫu</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Compact Top Header (< 15% cap) */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0D9488] flex items-center justify-center text-white font-bold text-sm shrink-0">
            Z
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            Zin Home
          </span>
        </div>

        {user ? (
          <button
            type="button"
            onClick={signOutUser}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={signInWithGoogle}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#0D9488] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Đồng bộ Google</span>
          </button>
        )}
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 pb-24 md:pb-10">
        <div className="max-w-7xl mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom 5-Tab Bar */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  active ? 'text-[#0D9488]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className={`text-[11px] leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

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
    </div>
  );
}
