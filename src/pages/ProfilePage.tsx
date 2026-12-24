import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  Eye,
  EyeOff,
  Lock,
  PieChart,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ACCOUNT_ROLE_META,
  isAdminOrSuperAdmin,
  isSuperAdminAccount,
  isTenantAccount,
} from '../types';
import { sanitizeAvatarUrl } from '../lib/documentStorage';
import { UserAvatar } from '../components/UserAvatar';
import { AvatarUploadField } from '../components/AvatarUploadField';

interface ProfilePageProps {
  embedded?: boolean;
  onBack?: () => void;
  backLabel?: string;
}

export function ProfilePage({
  embedded = false,
  onBack,
  backLabel = 'Quay lại',
}: ProfilePageProps) {
  const {
    activeAccount,
    buildings,
    allBuildings,
    rooms,
    canAccessShareholders,
    shareholderBuildings,
    updateMyAccountProfile,
  } = useStore();

  const [fullName, setFullName] = useState(activeAccount.fullName);
  const [email, setEmail] = useState(activeAccount.email || '');
  const [phone, setPhone] = useState(activeAccount.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(sanitizeAvatarUrl(activeAccount.avatarUrl));
  const [bankName, setBankName] = useState(activeAccount.bankName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(
    activeAccount.bankAccountNumber || ''
  );
  const [bankAccountHolder, setBankAccountHolder] = useState(
    activeAccount.bankAccountHolder || ''
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const syncedAvatar = sanitizeAvatarUrl(activeAccount.avatarUrl);

  useEffect(() => {
    setFullName(activeAccount.fullName);
    setEmail(activeAccount.email || '');
    setPhone(activeAccount.phone || '');
    setAvatarUrl(syncedAvatar);
    setBankName(activeAccount.bankName || '');
    setBankAccountNumber(activeAccount.bankAccountNumber || '');
    setBankAccountHolder(activeAccount.bankAccountHolder || '');
  }, [
    activeAccount.id,
    activeAccount.fullName,
    activeAccount.email,
    activeAccount.phone,
    activeAccount.bankName,
    activeAccount.bankAccountNumber,
    activeAccount.bankAccountHolder,
    syncedAvatar,
  ]);

  const roleMeta = ACCOUNT_ROLE_META[activeAccount.role];
  const isSuperAdmin = isSuperAdminAccount(activeAccount);
  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const isTenant = isTenantAccount(activeAccount);

  const tenantBuilding = useMemo(() => {
    if (!isTenant) return null;
    return (
      buildings.find((b) => b.id === activeAccount.linkedBuildingId) || buildings[0] || null
    );
  }, [isTenant, buildings, activeAccount.linkedBuildingId]);

  const tenantRoom = useMemo(() => {
    if (!isTenant) return null;
    return rooms.find((r) => r.id === activeAccount.linkedRoomId) || rooms[0] || null;
  }, [isTenant, rooms, activeAccount.linkedRoomId]);

  const buildingScopeSummary = useMemo(() => {
    if (isTenant) {
      return `Phòng ${tenantRoom?.code || '---'} · ${tenantBuilding?.name || 'Zin Home'}`;
    }
    if (isAdmin || activeAccount.buildingScope === 'all') {
      const count = isAdmin ? allBuildings.length : buildings.length;
      return `Tất cả tòa nhà (${count})`;
    }
    if (buildings.length === 0) {
      return 'Chưa được gán tòa nhà vận hành';
    }
    return buildings.map((b) => b.name).join(', ');
  }, [isTenant, tenantRoom, tenantBuilding, isAdmin, activeAccount.buildingScope, allBuildings.length, buildings]);

  const wantsPasswordChange =
    currentPassword.trim().length > 0 ||
    newPassword.trim().length > 0 ||
    confirmPassword.trim().length > 0;

  const hasChanges =
    fullName.trim() !== activeAccount.fullName.trim() ||
    email.trim() !== (activeAccount.email || '').trim() ||
    phone.trim() !== (activeAccount.phone || '').trim() ||
    bankName.trim() !== (activeAccount.bankName || '').trim() ||
    bankAccountNumber.trim() !== (activeAccount.bankAccountNumber || '').trim() ||
    bankAccountHolder.trim() !== (activeAccount.bankAccountHolder || '').trim() ||
    avatarUrl !== syncedAvatar ||
    wantsPasswordChange;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedSuccess(false);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      setErrorMsg('Vui lòng nhập họ tên hiển thị.');
      return;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Địa chỉ email không đúng định dạng.');
      return;
    }

    if (wantsPasswordChange) {
      if (!currentPassword) {
        setErrorMsg('Vui lòng nhập mật khẩu hiện tại.');
        return;
      }
      if (!newPassword.trim()) {
        setErrorMsg('Vui lòng nhập mật khẩu mới.');
        return;
      }
      if (newPassword.trim().length < 4) {
        setErrorMsg('Mật khẩu mới cần tối thiểu 4 ký tự.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorMsg('Mật khẩu mới và xác nhận mật khẩu không khớp.');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await updateMyAccountProfile({
        fullName: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        avatarUrl,
        bankName: bankName.trim(),
        bankAccountNumber: bankAccountNumber.replace(/\s+/g, ''),
        bankAccountHolder: bankAccountHolder.trim().toUpperCase(),
        currentPassword: wantsPasswordChange ? currentPassword : '',
        newPassword: wantsPasswordChange ? newPassword.trim() : '',
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể cập nhật thông tin cá nhân.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSavedSuccess(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-4 sm:space-y-5">
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B8A93] hover:text-[#0FA9B3] mb-1 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>{backLabel}</span>
              </button>
            )}
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F292E]">
              Tài khoản của tôi
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Cập nhật hồ sơ cá nhân, ảnh đại diện và mật khẩu đăng nhập của riêng bạn.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 min-w-0">
        {/* Left Card: Identity & Read-only Role/Scope */}
        <div className="lg:col-span-4 zin-card p-4 sm:p-5 space-y-4 self-start min-w-0 max-w-full">
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar
              avatarUrl={avatarUrl}
              name={fullName || activeAccount.fullName}
              sizeClass="w-16 h-16"
              textClass="text-xl"
              iconClass="w-7 h-7"
              roundedClass="rounded-2xl"
              className="ring-2 ring-[#E6F7F8] shadow-xs"
            />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#0F292E] truncate">
                {fullName.trim() || activeAccount.fullName}
              </h2>
              <p className="text-xs text-slate-500 truncate">@{activeAccount.username}</p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
                >
                  {roleMeta.label}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                  <UserCheck className="w-3 h-3 shrink-0" />
                  Đang hoạt động
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[#D9EFF1] text-xs">
            <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 space-y-1">
              <span className="text-slate-500 flex items-center gap-1.5 font-semibold">
                <Building2 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                <span>{isTenant ? 'Phòng của tôi' : 'Phạm vi tòa nhà'}</span>
              </span>
              <p className="text-[#0F292E] font-medium leading-relaxed break-words">
                {buildingScopeSummary}
              </p>
            </div>

            {!isTenant && canAccessShareholders && !isSuperAdmin && (
              <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 space-y-1">
                <span className="text-slate-500 flex items-center gap-1.5 font-semibold">
                  <PieChart className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                  <span>Cổ đông & Góp vốn</span>
                </span>
                <p className="text-[#0F292E] font-medium leading-relaxed break-words">
                  {shareholderBuildings.length > 0
                    ? `${shareholderBuildings.length} tòa nhà tham gia góp vốn`
                    : 'Đã kích hoạt quyền cổ đông'}
                </p>
              </div>
            )}

            {!isTenant && activeAccount.seoTeamId && (
              <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 flex items-center justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1.5 font-semibold shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                  <span>Mã nhóm SEO</span>
                </span>
                <span className="font-mono font-semibold text-[#0B8A93] truncate">
                  {activeAccount.seoTeamId}
                </span>
              </div>
            )}

            <p className="rounded-xl bg-amber-50/75 border border-[#F59E0B]/30 px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
              {isTenant
                ? 'Bạn chỉ có thể chỉnh sửa hồ sơ và mật khẩu của chính mình. Thông tin phòng và vai trò do Ban quản lý cập nhật.'
                : 'Bạn chỉ có thể chỉnh sửa hồ sơ của chính mình. Vai trò, trạng thái và quyền truy cập tòa nhà do Quản trị viên quản lý.'}
            </p>
          </div>
        </div>

        {/* Right Card: Editable Profile Form */}
        <div className="lg:col-span-8 zin-card p-4 sm:p-5 min-w-0 max-w-full">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 sm:space-y-5 min-w-0">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#0F292E]">
                Thông tin cá nhân
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mọi thay đổi sau khi lưu sẽ được đồng bộ trực tiếp lên Cloud Firestore.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {errorMsg}
              </div>
            )}

            {savedSuccess && (
              <div
                role="status"
                className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                Đã lưu thông tin tài khoản cá nhân lên Cloud thành công.
              </div>
            )}

            <AvatarUploadField
              avatarUrl={avatarUrl}
              name={fullName || activeAccount.fullName}
              disabled={saving}
              onBusyChange={setAvatarBusy}
              onChange={(nextUrl) => {
                setAvatarUrl(nextUrl);
                setSavedSuccess(false);
                setErrorMsg(null);
              }}
            />

            {/* Paired 2-column basic fields */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 items-start min-w-0">
              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Họ tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    setSavedSuccess(false);
                  }}
                  placeholder="Nhập họ tên..."
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Tên đăng nhập
                </label>
                <div className="relative min-w-0">
                  <input
                    type="text"
                    value={activeAccount.username}
                    readOnly
                    disabled
                    title="Tên đăng nhập không thể tự thay đổi"
                    className="w-full min-w-0 max-w-full min-h-[42px] pl-2.5 sm:pl-3.5 pr-8 py-2 rounded-xl border border-[#D9EFF1] bg-slate-50 text-xs sm:text-sm text-slate-500 cursor-not-allowed"
                  />
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setSavedSuccess(false);
                  }}
                  placeholder="VD: ten@email.com"
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setSavedSuccess(false);
                  }}
                  placeholder="VD: 0908 111 222"
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>
            </div>

            {/* Bank Account for Dividends */}
            {canAccessShareholders && !isTenant && (
              <div className="pt-4 border-t border-[#D9EFF1] space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#0B8A93] truncate">
                    Tài khoản ngân hàng nhận cổ tức
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 min-w-0">
                  <div className="min-w-0">
                    <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                      Ngân hàng
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => {
                        setBankName(e.target.value);
                        setSavedSuccess(false);
                      }}
                      placeholder="VD: Vietcombank, Techcombank..."
                      className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                      Số tài khoản
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={bankAccountNumber}
                      onChange={(e) => {
                        setBankAccountNumber(e.target.value.replace(/\s+/g, ''));
                        setSavedSuccess(false);
                      }}
                      placeholder="VD: 0123456789"
                      className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                      Tên chủ tài khoản
                    </label>
                    <input
                      type="text"
                      value={bankAccountHolder}
                      onChange={(e) => {
                        setBankAccountHolder(e.target.value.toUpperCase());
                        setSavedSuccess(false);
                      }}
                      placeholder="VIẾT HOA KHÔNG DẤU"
                      className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm uppercase text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Password Section */}
            <div className="pt-4 border-t border-[#D9EFF1] space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 truncate">
                  Đổi mật khẩu (tùy chọn)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0FA9B3] hover:text-[#0B8A93] shrink-0"
                >
                  {showPasswords ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ẩn mật khẩu</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Hiện mật khẩu</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 items-start min-w-0">
                <div className="col-span-2 sm:col-span-1 min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Mật khẩu hiện tại
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      setSavedSuccess(false);
                    }}
                    placeholder="Nhập mật khẩu cũ..."
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Mật khẩu mới
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setSavedSuccess(false);
                    }}
                    placeholder="Tối thiểu 4 ký tự..."
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Xác nhận mật khẩu
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setSavedSuccess(false);
                    }}
                    placeholder="Nhập lại..."
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                {hasChanges && (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B] shrink-0" />
                    Có thay đổi chưa lưu
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={saving || avatarBusy}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{saving ? 'Đang lưu...' : 'Lưu thông tin cá nhân'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
