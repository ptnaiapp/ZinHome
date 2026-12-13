import React, { useState } from 'react';
import {
  Building2,
  Check,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Unlock,
  UserCog,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ACCOUNT_ROLE_META } from '../types';

interface AccountSwitchModalProps {
  onClose: () => void;
}

export function AccountSwitchModal({ onClose }: AccountSwitchModalProps) {
  const {
    accounts,
    allBuildings,
    activeAccount,
    switchActiveAccount,
    loginWithCredentials,
    logout,
  } = useStore();

  const canQuickSwitch = activeAccount.role === 'admin' && activeAccount.status === 'active';
  const [mode, setMode] = useState<'quick' | 'login'>(canQuickSwitch ? 'quick' : 'login');
  const [identifier, setIdentifier] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const buildingMap = new Map(allBuildings.map((b) => [b.id, b.name]));

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    try {
      const res = await loginWithCredentials(identifier, accessCode, true);
      if (!res.ok) {
        setLoginError(res.error || 'Không thể đăng nhập.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-xl max-h-[90vh] sm:rounded-2xl rounded-t-2xl border border-[#E2E8F0] shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#0D9488] flex items-center justify-center shrink-0">
              <UserCog className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Tài khoản làm việc Zin Home
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Đang dùng: {activeAccount.fullName} ({ACCOUNT_ROLE_META[activeAccount.role].shortLabel})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl border border-[#E2E8F0] flex items-center justify-center text-slate-500 hover:bg-slate-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch (Admin only has Quick Switch tab) */}
        {canQuickSwitch && (
          <div className="px-5 pt-4">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMode('quick');
                  setLoginError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'quick'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chuyển nhanh vai trò
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLoginError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng nhập tài khoản khác
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {canQuickSwitch && mode === 'quick' ? (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-500 mb-3">
                Chọn tài khoản bên dưới để xem nhanh giao diện, phạm vi tòa nhà và các quyền đã phân công.
              </p>
              {accounts.map((acc) => {
                const isSelected = acc.id === activeAccount.id;
                const roleMeta = ACCOUNT_ROLE_META[acc.role];
                const scopeLabel =
                  acc.role === 'admin' || acc.buildingScope === 'all'
                    ? 'Tất cả tòa nhà'
                    : acc.allowedBuildingIds
                        .map((id) => buildingMap.get(id))
                        .filter(Boolean)
                        .join(', ') || 'Chưa gán tòa nhà';

                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      switchActiveAccount(acc.id);
                      onClose();
                    }}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors flex items-start justify-between gap-3 ${
                      isSelected
                        ? 'border-[#0D9488] bg-teal-50/60'
                        : acc.status === 'locked'
                          ? 'border-rose-200 bg-rose-50/30 hover:bg-rose-50/60'
                          : 'border-[#E2E8F0] bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{acc.fullName}</span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
                        >
                          {roleMeta.shortLabel}
                        </span>
                        {acc.status === 'locked' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">
                            <Lock className="w-3 h-3" />
                            Tạm khóa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            <Unlock className="w-3 h-3" />
                            Hoạt động
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{scopeLabel}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">@{acc.username}</p>
                    </div>

                    <div className="shrink-0 mt-1">
                      {isSelected ? (
                        <span className="w-7 h-7 rounded-full bg-[#0D9488] text-white flex items-center justify-center">
                          <Check className="w-4 h-4" />
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-[#0D9488]">Chọn</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                Nhập tên đăng nhập, email hoặc số điện thoại cùng mật khẩu được Quản trị viên cấp. Tài khoản đang tạm khóa sẽ bị từ chối đăng nhập.
              </p>

              {loginError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {loginError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên đăng nhập / Email / SĐT
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="VD: quan.vanhanh hoặc phuc@zinhome.vn"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-sm text-slate-900 focus:outline-none focus:border-[#0D9488]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mật khẩu
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                    placeholder="Nhập mật khẩu..."
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#E2E8F0] text-sm text-slate-900 focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{submitting ? 'Đang kiểm tra...' : 'Đăng nhập tài khoản'}</span>
              </button>

              <div className="rounded-xl bg-slate-50 border border-[#E2E8F0] p-3 text-[11px] text-slate-600 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0D9488] shrink-0 mt-0.5" />
                <span>
                  Hệ thống nội bộ Zin Home — Liên hệ Super Admin để được cấp hoặc đặt lại mật khẩu.
                </span>
              </div>
            </form>
          )}
        </div>

        {/* Footer with Explicit Logout */}
        <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">Phiên đăng nhập tự động lưu lâu dài</span>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-xs font-semibold text-rose-600 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </div>
  );
}
