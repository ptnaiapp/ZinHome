import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  FileCheck2,
  Home,
  LayoutGrid,
  LogOut,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { ACCOUNT_ROLE_META, NavTab } from '../types';
import { useStore } from '../context/StoreContext';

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

function ZinHomeBrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M21 54L60 22L99 54"
        stroke="#0FA9B3"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 45V30H39V39"
        fill="#0FA9B3"
        stroke="#0FA9B3"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M33 52V92H44"
        stroke="#0FA9B3"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M87 52V92H63"
        stroke="#0FA9B3"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M52 96C50.5 85 52.5 75.5 60 66.5C68 57 77.5 47 81.5 29C90 46 89 65.5 76.5 78.5C69 86.2 61.5 88.5 57.5 96H52Z"
        fill="#F59E0B"
      />
      <path
        d="M54.5 92C56.2 77 65 65 77 45"
        stroke="#FFFFFF"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Layout({ activeTab, onChangeTab, children }: LayoutProps) {
  const {
    activeAccount,
    activePermissions,
    cloudStatus,
    cloudError,
    isCloudEmpty,
    syncing,
    syncLocalDataToFirebase,
    retryCloudConnection,
    resetTrialData,
    logout,
    toastMessage,
  } = useStore();

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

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

  const renderCloudBadge = (compact = false) => {
    if (cloudStatus === 'error') {
      return (
        <button
          type="button"
          onClick={retryCloudConnection}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-semibold transition-colors hover:bg-rose-100 ${
            compact ? 'min-h-[36px] px-2.5 py-1 text-[11px]' : 'w-full min-h-[38px] px-3 py-1.5 text-xs justify-center'
          }`}
        >
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{compact ? 'Lỗi Cloud' : 'Mất kết nối Cloud · Thử lại'}</span>
        </button>
      );
    }

    if (cloudStatus === 'connecting' || syncing || cloudStatus === 'syncing') {
      return (
        <div
          className={`inline-flex items-center gap-1.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8] text-[#0B8A93] font-semibold ${
            compact ? 'min-h-[36px] px-2.5 py-1 text-[11px]' : 'w-full min-h-[38px] px-3 py-1.5 text-xs justify-center'
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
          <span className="truncate">{compact ? 'Đang đồng bộ' : 'Đang đồng bộ Cloud...'}</span>
        </div>
      );
    }

    if (isCloudEmpty || cloudStatus === 'empty') {
      return (
        <div
          className={`inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 font-semibold ${
            compact ? 'min-h-[36px] px-2.5 py-1 text-[11px]' : 'w-full min-h-[38px] px-3 py-1.5 text-xs justify-center'
          }`}
        >
          <CloudUpload className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
          <span className="truncate">{compact ? 'Cloud trống' : 'Cloud sẵn sàng (chưa có dữ liệu)'}</span>
        </div>
      );
    }

    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/80 text-[#0B8A93] font-semibold ${
          compact ? 'min-h-[36px] px-2.5 py-1 text-[11px]' : 'w-full min-h-[38px] px-3 py-1.5 text-xs justify-center'
        }`}
      >
        <Cloud className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
        <span className="truncate">
          {compact ? 'Đã kết nối Cloud' : 'Đã kết nối Cloud (Firebase)'}
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4FAFB] text-[#0F292E] flex flex-col md:flex-row">
      {/* Desktop / Tablet Left Sidebar */}
      <aside className="hidden md:flex md:w-64 lg:w-68 shrink-0 flex-col bg-white border-r border-[#D9EFF1] sticky top-0 h-screen">
        <div className="px-5 py-4 border-b border-[#D9EFF1] bg-gradient-to-br from-[#E6F7F8]/65 via-white to-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#B2E5E8] shadow-[0_4px_12px_rgba(15,169,179,0.12)] flex items-center justify-center shrink-0">
              <ZinHomeBrandMark className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <span className="block text-lg font-bold tracking-tight text-[#0F292E] whitespace-nowrap">
                Zin Home
              </span>
              <span className="block text-xs text-slate-500 truncate">
                Quản lý BĐS cho thuê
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
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#0FA9B3] text-white font-semibold shadow-[0_6px_16px_rgba(15,169,179,0.22)]'
                    : 'font-medium text-slate-600 hover:bg-[#E6F7F8]/70 hover:text-[#0B8A93]'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#D9EFF1] space-y-3">
          {/* Active Staff Account & Single Logout Button */}
          <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F292E] truncate">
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
              onClick={() => setShowLogoutConfirm(true)}
              className="w-full min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-600 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Đăng xuất</span>
            </button>
          </div>

          {/* Firebase Cloud Sync Status & Initial Migration */}
          <div className="space-y-2">
            {renderCloudBadge(false)}

            {isCloudEmpty && cloudStatus !== 'error' && (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={syncLocalDataToFirebase}
                  className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                >
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>Đồng bộ lên Firebase</span>
                </button>
                <button
                  type="button"
                  onClick={resetTrialData}
                  className="w-full min-h-[36px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-[#0F292E] hover:bg-[#E6F7F8]/60 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Khôi phục dữ liệu mẫu</span>
                </button>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Compact Top Header (< 15% cap) */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#D9EFF1] px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white border border-[#B2E5E8] shadow-xs flex items-center justify-center shrink-0">
            <ZinHomeBrandMark className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-bold tracking-tight text-[#0F292E] whitespace-nowrap truncate">
              Zin Home
            </span>
            <span className="block text-[10px] text-slate-500 truncate">
              {activeAccount.fullName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {renderCloudBadge(true)}

          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            aria-label="Đăng xuất"
            title="Đăng xuất"
            className="min-h-[36px] px-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Thoát</span>
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 pb-24 md:pb-10">
        <div className="max-w-7xl mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7 space-y-5">
          {/* Firestore Error Banner */}
          {cloudError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-rose-800 leading-relaxed">
                  <p className="font-bold text-rose-900">Lỗi đồng bộ Cloud Firestore</p>
                  <p>{cloudError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={retryCloudConnection}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Thử kết nối lại</span>
              </button>
            </div>
          )}

          {/* Initial Empty Cloud Migration Banner */}
          {isCloudEmpty && cloudStatus !== 'error' && (
            <div className="rounded-2xl border border-[#B2E5E8] bg-[#E6F7F8]/85 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <CloudUpload className="w-5 h-5 text-[#0FA9B3] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <p className="font-bold text-[#0F292E]">
                    Cloud Firestore (zinhome-598d4) đang trống
                  </p>
                  <p>
                    Nhấn nút bên cạnh để đẩy toàn bộ dữ liệu hiện có trên trình duyệt lên Firebase và bắt đầu đồng bộ thời gian thực giữa các thiết bị.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={syncing}
                onClick={syncLocalDataToFirebase}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
              >
                <CloudUpload className="w-4 h-4 shrink-0" />
                <span>
                  {syncing ? 'Đang đồng bộ...' : 'Đồng bộ dữ liệu hiện tại lên Firebase'}
                </span>
              </button>
            </div>
          )}

          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      {visibleNavItems.length > 0 && (
        <nav
          aria-label="Thanh điều hướng di động"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D9EFF1] pb-safe"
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
                  className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] px-0.5 transition-colors ${
                    active ? 'text-[#0FA9B3]' : 'text-slate-500 hover:text-[#0B8A93]'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-[#0FA9B3]" />
                  )}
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
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:w-auto z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#0F292E] border border-[#0FA9B3]/30 text-white text-sm font-medium shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-[#F59E0B] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Logout Confirmation Dialog */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            className="bg-white w-full max-w-sm rounded-2xl border border-[#D9EFF1] shadow-xl p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 id="logout-confirm-title" className="text-base font-bold text-[#0F292E]">
                  Xác nhận đăng xuất
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Bạn có chắc muốn đăng xuất tài khoản{' '}
                  <span className="font-semibold text-[#0F292E]">{activeAccount.fullName}</span>{' '}
                  khỏi thiết bị này không?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-xs font-semibold text-slate-700 hover:bg-[#F4FAFB]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutConfirm(false);
                  void logout();
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
