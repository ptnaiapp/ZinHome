import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ACCOUNT_ROLE_META,
  AccountPermissions,
  AccountRole,
  AccountStatus,
  BuildingScopeMode,
  StaffAccount,
  TENANT_DEFAULT_PASSWORD,
  createSafeId,
  getDefaultPermissionsForRole,
  isAdminOrSuperAdmin,
  isSeoRestrictedAccount,
  isSuperAdminAccount,
  isTenantAccount,
  normalizeAccountPermissions,
} from '../types';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { UserAvatar } from '../components/UserAvatar';
import { AvatarUploadField } from '../components/AvatarUploadField';

const ADMIN_ROLE_OPTIONS: AccountRole[] = [
  'admin',
  'manager',
  'accountant',
  'staff',
  'seo_leader',
];

const SUPER_ADMIN_ROLE_OPTIONS: AccountRole[] = [
  'super_admin',
  ...ADMIN_ROLE_OPTIONS,
];

const LEGACY_SEO_ROLES: AccountRole[] = ['seo', 'viewer'];

export function AccountsPage() {
  const {
    accounts,
    allBuildings,
    rooms,
    activeAccount,
    activePermissions,
    saveAccount,
    toggleAccountStatus,
    deleteAccount,
    syncExistingTenantAccounts,
    showToast,
  } = useStore();
  const [syncingTenants, setSyncingTenants] = useState(false);
  const [copiedAccId, setCopiedAccId] = useState<string | null>(null);

  const [searchText, setSearchText] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AccountRole>(
    () => (loadPersistedNavState().accRole as 'all' | AccountRole) || 'all'
  );
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>(
    () => (loadPersistedNavState().accStatus as 'all' | AccountStatus) || 'all'
  );
  const { requestDelete, requestConfirm } = useConfirmDelete();

  useEffect(() => {
    updatePersistedNavState({
      accRole: roleFilter,
      accStatus: statusFilter,
    });
  }, [roleFilter, statusFilter]);

  const [editingAccount, setEditingAccount] = useState<StaffAccount | null>(null);
  const [isNewAccount, setIsNewAccount] = useState(false);

  const isCurrentUserSuperAdmin = isSuperAdminAccount(activeAccount);
  const isAdminAccess = isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage;

  // Hide all Super Admin accounts completely from any non-Super-Admin account
  const visibleAccounts = useMemo(
    () => (isCurrentUserSuperAdmin ? accounts : accounts.filter((a) => !isSuperAdminAccount(a))),
    [accounts, isCurrentUserSuperAdmin]
  );

  const buildingNameMap = useMemo(
    () => new Map(allBuildings.map((b) => [b.id, b.name])),
    [allBuildings]
  );

  const roomByIdMap = useMemo(
    () => new Map(rooms.map((r) => [r.id, r])),
    [rooms]
  );

  const seoLeaderByTeamId = useMemo(() => {
    const map = new Map<string, StaffAccount>();
    visibleAccounts.forEach((a) => {
      if (a.role === 'seo_leader' && a.seoTeamId) {
        map.set(a.seoTeamId, a);
      }
    });
    return map;
  }, [visibleAccounts]);

  const teamMemberCountByTeamId = useMemo(() => {
    const counts = new Map<string, number>();
    visibleAccounts.forEach((a) => {
      if ((a.role === 'seo' || a.role === 'viewer') && a.seoTeamId) {
        counts.set(a.seoTeamId, (counts.get(a.seoTeamId) || 0) + 1);
      }
    });
    return counts;
  }, [visibleAccounts]);

  const hasLegacySeoAccounts = useMemo(
    () => visibleAccounts.some((a) => a.role === 'seo' || a.role === 'viewer'),
    [visibleAccounts]
  );

  const filterRoleOptions = useMemo<AccountRole[]>(() => {
    const baseRoles = isCurrentUserSuperAdmin ? SUPER_ADMIN_ROLE_OPTIONS : ADMIN_ROLE_OPTIONS;
    const withLegacy = hasLegacySeoAccounts ? [...baseRoles, ...LEGACY_SEO_ROLES] : baseRoles;
    return withLegacy.includes('tenant') ? withLegacy : [...withLegacy, 'tenant'];
  }, [hasLegacySeoAccounts, isCurrentUserSuperAdmin]);

  const effectiveRoleFilter: 'all' | AccountRole =
    roleFilter === 'all' || filterRoleOptions.includes(roleFilter)
      ? roleFilter
      : 'all';

  const activeSuperAdminCount = useMemo(
    () => accounts.filter((a) => isSuperAdminAccount(a) && a.status === 'active').length,
    [accounts]
  );

  const activeAdminCount = useMemo(
    () => visibleAccounts.filter((a) => isAdminOrSuperAdmin(a) && a.status === 'active').length,
    [visibleAccounts]
  );

  const stats = useMemo(() => {
    const total = visibleAccounts.length;
    const active = visibleAccounts.filter((a) => a.status === 'active').length;
    const locked = visibleAccounts.filter((a) => a.status === 'locked').length;
    const admins = visibleAccounts.filter((a) => isAdminOrSuperAdmin(a)).length;
    return { total, active, locked, admins };
  }, [visibleAccounts]);

  const filteredAccounts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return visibleAccounts.filter((acc) => {
      if (!isCurrentUserSuperAdmin && isSuperAdminAccount(acc)) return false;
      if (effectiveRoleFilter !== 'all' && acc.role !== effectiveRoleFilter) return false;
      if (statusFilter !== 'all' && acc.status !== statusFilter) return false;
      if (!q) return true;
      return (
        acc.fullName.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.phone.toLowerCase().includes(q) ||
        acc.note.toLowerCase().includes(q)
      );
    });
  }, [visibleAccounts, isCurrentUserSuperAdmin, searchText, effectiveRoleFilter, statusFilter]);

  if (!isAdminAccess) {
    return (
      <div className="zin-card p-6 sm:p-8 max-w-xl mx-auto text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-[#0F292E]">
          Chỉ Admin mới có quyền Quản lý tài khoản
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Tài khoản hiện tại (<span className="font-semibold">{activeAccount.fullName}</span>) thuộc nhóm{' '}
          <span className="font-semibold">{ACCOUNT_ROLE_META[activeAccount.role].label}</span> nên không
          thể xem hoặc chỉnh sửa danh sách tài khoản hệ thống.
        </p>
      </div>
    );
  }

  const handleOpenCreate = () => {
    setIsNewAccount(true);
    setEditingAccount({
      id: createSafeId('acc'),
      ownerId: activeAccount.ownerId || 'trial_user',
      fullName: '',
      username: '',
      email: '',
      phone: '',
      avatarUrl: '',
      password: '',
      accessCode: '',
      role: 'staff',
      status: 'active',
      buildingScope: 'all',
      allowedBuildingIds: allBuildings.map((b) => b.id),
      permissions: getDefaultPermissionsForRole('staff'),
      note: '',
      createdAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleOpenEdit = (acc: StaffAccount) => {
    if (isSuperAdminAccount(acc) && !isCurrentUserSuperAdmin) return;
    setIsNewAccount(false);
    setEditingAccount({
      ...acc,
      allowedBuildingIds: [...(acc.allowedBuildingIds || [])],
      permissions: normalizeAccountPermissions(acc.role, acc.permissions),
    });
  };

  const handleToggleLock = async (acc: StaffAccount) => {
    const targetIsSuper = isSuperAdminAccount(acc);
    if (targetIsSuper && !isCurrentUserSuperAdmin) return;
    const isPrimaryOwner = acc.id === 'acc_admin' || acc.username.toLowerCase() === 'admin';
    if (targetIsSuper && acc.status === 'active' && (isPrimaryOwner || activeSuperAdminCount <= 1)) {
      return;
    }
    if (acc.id === activeAccount.id && acc.status === 'active') return;
    if (isAdminOrSuperAdmin(acc) && acc.status === 'active' && activeAdminCount <= 1) return;
    const nextStatus: AccountStatus = acc.status === 'active' ? 'locked' : 'active';
    requestConfirm({
      title:
        nextStatus === 'locked' ? 'Xác nhận tạm khóa tài khoản' : 'Xác nhận mở khóa tài khoản',
      subtitle: ACCOUNT_ROLE_META[acc.role]?.shortLabel,
      targetName: `${acc.fullName} (@${acc.username})`,
      tone: nextStatus === 'locked' ? 'amber' : 'teal',
      changes: [
        {
          label: 'Trạng thái tài khoản',
          from: acc.status === 'active' ? 'Đang hoạt động' : 'Tạm khóa',
          to: nextStatus === 'locked' ? 'Tạm khóa' : 'Đang hoạt động',
        },
      ],
      description:
        nextStatus === 'locked'
          ? 'Tài khoản này sẽ bị tạm khóa và không thể đăng nhập cho đến khi được mở khóa lại.'
          : 'Tài khoản này sẽ được kích hoạt trở lại và có thể đăng nhập bình thường.',
      onConfirm: async () => {
        await toggleAccountStatus(acc.id, nextStatus);
      },
    });
  };

  const handleConfirmDelete = async (acc: StaffAccount) => {
    const targetIsSuper = isSuperAdminAccount(acc);
    if (targetIsSuper && !isCurrentUserSuperAdmin) return;
    const isPrimaryOwner = acc.id === 'acc_admin' || acc.username.toLowerCase() === 'admin';
    if (targetIsSuper && (isPrimaryOwner || activeSuperAdminCount <= 1)) return;
    if (acc.id === activeAccount.id) return;
    if (isAdminOrSuperAdmin(acc) && acc.status === 'active' && activeAdminCount <= 1) return;
    await deleteAccount(acc.id);
  };

  const getScopeSummary = (acc: StaffAccount) => {
    if (isAdminOrSuperAdmin(acc) || acc.buildingScope === 'all') {
      return 'Tất cả tòa nhà';
    }
    if (!acc.allowedBuildingIds || acc.allowedBuildingIds.length === 0) {
      return 'Chưa gán tòa nhà nào';
    }
    const names = acc.allowedBuildingIds
      .map((id) => buildingNameMap.get(id))
      .filter((name): name is string => Boolean(name));
    if (names.length === 0) return `${acc.allowedBuildingIds.length} tòa nhà`;
    return names.join(', ');
  };

  const getPermSummaryList = (acc: StaffAccount): string[] => {
    const p = normalizeAccountPermissions(acc.role, acc.permissions);
    if (isSeoRestrictedAccount(acc, p)) {
      return ['Thông tin SEO (Khóa cứng)'];
    }
    const items: string[] = [];
    if (isSuperAdminAccount(acc)) {
      items.push('Super Admin tối cao (Cấp Admin & Bảo vệ hệ thống)');
    }
    if (p.overview.view) {
      items.push(p.overview.viewProfitAndExpenses ? 'Tổng quan (gồm lợi nhuận)' : 'Tổng quan (ẩn tài chính)');
    }
    if (p.buildings.view) {
      const bActs = [
        p.buildings.create ? 'Thêm' : '',
        p.buildings.edit ? 'Sửa' : '',
        p.buildings.delete ? 'Xóa' : '',
      ].filter(Boolean);
      items.push(
        `Tòa nhà${bActs.length ? ` (${bActs.join('/')})` : ' (Chỉ xem)'}${
          p.buildings.viewLandlordAndLease ? '' : ' • Ẩn HĐ gốc'
        }`
      );
    }
    if (p.rooms.view) {
      const rActs = [
        p.rooms.create ? 'Thêm' : '',
        p.rooms.edit ? 'Sửa' : '',
        p.rooms.updatePayment ? 'Thu tiền' : '',
        p.rooms.calculateBilling ? 'Chốt ĐN' : '',
        p.rooms.editMembers ? 'Thành viên' : '',
      ].filter(Boolean);
      items.push(`Phòng${rActs.length ? ` (${rActs.join(', ')})` : ' (Chỉ xem)'}`);
    }
    if (p.residence.view) items.push('Tạm trú');
    if (p.assets.view) items.push('Tài sản & PCCC');
    if (p.seo?.view) items.push('Thông tin SEO');
    if (isTenantAccount(acc)) {
      return ['Tiền phòng & Nội quy (chỉ xem)', 'Bảo trì sự cố', 'Tài khoản của tôi'];
    }
    if (isAdminOrSuperAdmin(acc) && p.accounts.manage) items.push('Quản lý tài khoản');
    return items;
  };

  const handleSyncExistingTenants = async () => {
    if (syncingTenants) return;
    setSyncingTenants(true);
    try {
      const res = await syncExistingTenantAccounts({ silent: false });
      if (!res.ok && res.error) {
        showToast(res.error);
      }
    } finally {
      setSyncingTenants(false);
    }
  };

  const handleCopyTenantCredentials = async (acc: StaffAccount) => {
    const isDefaultPw = (acc.password || acc.accessCode || '') === TENANT_DEFAULT_PASSWORD;
    const text = isDefaultPw
      ? `Tài khoản: ${acc.username} | Mật khẩu: ${TENANT_DEFAULT_PASSWORD}`
      : `Tài khoản: ${acc.username} (người thuê đã đổi mật khẩu)`;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedAccId(acc.id);
      showToast('Đã sao chép thông tin đăng nhập');
      window.setTimeout(() => setCopiedAccId((prev) => (prev === acc.id ? null : prev)), 1800);
    } catch {
      showToast('Không thể sao chép tự động');
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Quản lý tài khoản & Phân quyền
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Cấp tài khoản nhân viên, giới hạn tòa nhà phụ trách và phân quyền chi tiết từng chức năng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={syncingTenants}
            onClick={() => void handleSyncExistingTenants()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/80 hover:bg-[#E6F7F8] disabled:opacity-60 text-[#0B8A93] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${syncingTenants ? 'animate-spin' : ''}`} />
            <span>{syncingTenants ? 'Đang đồng bộ...' : 'Đồng bộ TK khách thuê'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Cấp tài khoản mới</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Tổng tài khoản</span>
            <Users className="w-4 h-4 text-[#0FA9B3]" />
          </div>
          <p className="text-2xl font-bold text-[#0F292E] mt-2 tabular-nums">{stats.total}</p>
        </div>

        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Đang hoạt động</span>
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-2 tabular-nums">{stats.active}</p>
        </div>

        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Đang tạm khóa</span>
            <Lock className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-700 mt-2 tabular-nums">{stats.locked}</p>
        </div>

        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Quản trị Admin</span>
            <ShieldCheck className="w-4 h-4 text-[#0FA9B3]" />
          </div>
          <p className="text-2xl font-bold text-[#0F292E] mt-2 tabular-nums">{stats.admins}</p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="zin-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm theo họ tên, tên đăng nhập, email, SĐT..."
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={effectiveRoleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | AccountRole)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả vai trò</option>
              {filterRoleOptions.map((r) => (
                <option key={r} value={r}>
                  {ACCOUNT_ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Tạm khóa</option>
            </select>
          </div>
        </div>
      </div>

      {/* Account Cards List */}
      {filteredAccounts.length === 0 ? (
        <div className="zin-card p-8 text-center space-y-2">
          <p className="text-base font-semibold text-slate-800">
            Không tìm thấy tài khoản phù hợp
          </p>
          <p className="text-sm text-slate-500">
            Thử thay đổi bộ lọc tìm kiếm hoặc cấp một tài khoản mới.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredAccounts.map((acc) => {
            const roleMeta = ACCOUNT_ROLE_META[acc.role];
            const targetIsSuperAdmin = isSuperAdminAccount(acc);
            const isProtectedSuperAdmin = targetIsSuperAdmin && !isCurrentUserSuperAdmin;
            const isPrimaryOwner = acc.id === 'acc_admin' || acc.username.toLowerCase() === 'admin';
            const isCurrent = acc.id === activeAccount.id;
            const isLastActiveAdmin =
              isAdminOrSuperAdmin(acc) && acc.status === 'active' && activeAdminCount <= 1;
            const isLastActiveSuper =
              targetIsSuperAdmin && acc.status === 'active' && activeSuperAdminCount <= 1;
            const canEdit = !isProtectedSuperAdmin;
            const canLockToggle =
              !isProtectedSuperAdmin &&
              !(isCurrent && acc.status === 'active') &&
              !isPrimaryOwner &&
              !isLastActiveAdmin &&
              !isLastActiveSuper;
            const canDelete =
              !isProtectedSuperAdmin &&
              !isCurrent &&
              !isPrimaryOwner &&
              !isLastActiveAdmin &&
              !isLastActiveSuper;
            const permSummary = getPermSummaryList(acc);

            return (
              <div
                key={acc.id}
                className={`zin-card p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
                  acc.status === 'locked'
                    ? 'bg-rose-50/30 border-rose-200/80'
                    : targetIsSuperAdmin
                      ? 'border-[#0FA9B3]/60 bg-gradient-to-br from-white via-white to-[#F4FAFB]'
                      : ''
                }`}
              >
                <div className="space-y-3.5">
                  {/* Top Row: Identity + Role + Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <UserAvatar
                        avatarUrl={acc.avatarUrl}
                        name={acc.fullName}
                        sizeClass="w-11 h-11"
                        textClass="text-base"
                        iconClass="w-5 h-5"
                        roundedClass="rounded-xl"
                        className={
                          acc.status !== 'locked' && targetIsSuperAdmin
                            ? 'ring-2 ring-[#F59E0B]/60'
                            : ''
                        }
                        fallbackClassName={
                          acc.status === 'locked'
                            ? 'bg-rose-100 text-rose-700'
                            : targetIsSuperAdmin || acc.role === 'admin'
                              ? 'bg-[#0FA9B3] text-white'
                              : 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8]'
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-[#0F292E] truncate">
                            {acc.fullName}
                          </h2>
                          {targetIsSuperAdmin && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/50 text-[11px] font-bold">
                              <ShieldCheck className="w-3 h-3" />
                              Super Admin
                            </span>
                          )}
                          {isCurrent && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8] text-[11px] font-semibold">
                              Đang đăng nhập
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          @{acc.username} • Tạo ngày {acc.createdAt || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                          acc.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {acc.status === 'active' ? (
                          <Unlock className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        <span>{acc.status === 'active' ? 'Đang hoạt động' : 'Tạm khóa'}</span>
                      </span>
                    </div>
                  </div>

                  {/* Role & Building Scope */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2.5">
                      <span className="text-slate-500 block">Vai trò phụ trách</span>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border font-semibold ${roleMeta.badgeClass}`}
                        >
                          {roleMeta.label}
                        </span>
                        {acc.role === 'seo_leader' && acc.seoTeamId && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold tabular-nums">
                            {teamMemberCountByTeamId.get(acc.seoTeamId) || 0} thành viên
                          </span>
                        )}
                        {(acc.role === 'seo' || acc.role === 'viewer') && acc.seoTeamId && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-semibold truncate max-w-full">
                            Nhóm: {seoLeaderByTeamId.get(acc.seoTeamId)?.fullName || acc.seoTeamId}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2.5">
                      <span className="text-slate-500 flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        {isTenantAccount(acc) ? 'Phòng & Tòa nhà' : 'Phạm vi tòa nhà'}
                      </span>
                      <p className="text-[#0F292E] font-semibold mt-1 line-clamp-2">
                        {isTenantAccount(acc) && acc.linkedRoomId && roomByIdMap.get(acc.linkedRoomId)
                          ? `Phòng ${roomByIdMap.get(acc.linkedRoomId)?.code} · ${getScopeSummary(acc)}`
                          : getScopeSummary(acc)}
                      </p>
                    </div>
                  </div>

                  {/* Contact & Access Code */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                    {acc.email && (
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{acc.email}</span>
                      </span>
                    )}
                    {acc.phone && (
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{acc.phone}</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        Mật khẩu:{' '}
                        <strong
                          className={
                            isTenantAccount(acc) &&
                            (acc.password || acc.accessCode || '') === TENANT_DEFAULT_PASSWORD
                              ? 'font-mono text-amber-700'
                              : 'tracking-widest'
                          }
                        >
                          {isTenantAccount(acc) &&
                          (acc.password || acc.accessCode || '') === TENANT_DEFAULT_PASSWORD
                            ? TENANT_DEFAULT_PASSWORD
                            : '••••••••'}
                        </strong>
                      </span>
                    </span>
                    {isTenantAccount(acc) && (
                      <button
                        type="button"
                        onClick={() => void handleCopyTenantCredentials(acc)}
                        className="min-h-[28px] px-2 py-0.5 rounded-md border border-[#B2E5E8] bg-[#E6F7F8]/70 hover:bg-[#E6F7F8] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {copiedAccId === acc.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Đã copy</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy TK</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Permission Summary */}
                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2.5 space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Quyền được cấp ({permSummary.length} mục)
                    </span>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {permSummary.length > 0
                        ? permSummary.join(' · ')
                        : 'Chưa được cấp quyền menu nào'}
                    </p>
                  </div>

                  {acc.note && (
                    <p className="text-xs text-slate-500 italic">Ghi chú: {acc.note}</p>
                  )}
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-[#D9EFF1] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(acc)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Sửa & Phân quyền</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canLockToggle}
                      onClick={() => handleToggleLock(acc)}
                      title={
                        !canLockToggle
                          ? targetIsSuperAdmin
                            ? 'Tài khoản Super Admin được bảo vệ không thể tạm khóa'
                            : 'Không thể khóa tài khoản Admin đang đăng nhập hoặc Admin duy nhất'
                          : acc.status === 'active'
                            ? 'Tạm khóa tài khoản này'
                            : 'Mở khóa tài khoản này'
                      }
                      className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                        acc.status === 'active'
                          ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {acc.status === 'active' ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Tạm khóa</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Mở khóa</span>
                        </>
                      )}
                    </button>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        const confirmUsername = acc.username.trim() || 'XOA TAI KHOAN';
                        requestDelete({
                          title: `Xóa tài khoản @${acc.username}`,
                          subtitle: acc.fullName,
                          description: (
                            <>
                              Tài khoản <strong>{acc.fullName}</strong> (
                              <strong>{acc.username}</strong>) sẽ bị xóa khỏi hệ thống và không thể đăng nhập nữa.
                            </>
                          ),
                          confirmText: confirmUsername,
                          onConfirm: () => handleConfirmDelete(acc),
                        });
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Account Create / Edit + Granular Permission Modal */}
      {editingAccount && (
        <AccountEditorModal
          initialAccount={editingAccount}
          isNew={isNewAccount}
          existingAccounts={accounts}
          allBuildings={allBuildings}
          seoLeaderByTeamId={seoLeaderByTeamId}
          isCurrentAccount={editingAccount.id === activeAccount.id}
          isCurrentUserSuperAdmin={isCurrentUserSuperAdmin}
          isLastActiveAdmin={
            isAdminOrSuperAdmin(editingAccount) &&
            editingAccount.status === 'active' &&
            activeAdminCount <= 1
          }
          isProtectedPrimarySuperAdmin={
            isSuperAdminAccount(editingAccount) &&
            (editingAccount.id === 'acc_admin' ||
              editingAccount.username.toLowerCase() === 'admin' ||
              activeSuperAdminCount <= 1)
          }
          onClose={() => setEditingAccount(null)}
          onSave={async (acc) => {
            await saveAccount(acc, isNewAccount);
            setEditingAccount(null);
          }}
        />
      )}
    </div>
  );
}

interface AccountEditorModalProps {
  initialAccount: StaffAccount;
  isNew: boolean;
  existingAccounts: StaffAccount[];
  allBuildings: { id: string; name: string; address: string }[];
  seoLeaderByTeamId: Map<string, StaffAccount>;
  isCurrentAccount: boolean;
  isCurrentUserSuperAdmin: boolean;
  isLastActiveAdmin: boolean;
  isProtectedPrimarySuperAdmin: boolean;
  onClose: () => void;
  onSave: (account: StaffAccount) => Promise<void>;
}

function AccountEditorModal({
  initialAccount,
  isNew,
  existingAccounts,
  allBuildings,
  seoLeaderByTeamId,
  isCurrentAccount,
  isCurrentUserSuperAdmin,
  isLastActiveAdmin,
  isProtectedPrimarySuperAdmin,
  onClose,
  onSave,
}: AccountEditorModalProps) {
  const { requestConfirm } = useConfirmDelete();
  const [form, setForm] = useState<StaffAccount>(initialAccount);
  const [showCode, setShowCode] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectableRoles = isCurrentUserSuperAdmin
    ? SUPER_ADMIN_ROLE_OPTIONS
    : ADMIN_ROLE_OPTIONS;

  const isAdminPreset = form.role === 'super_admin' || form.role === 'admin';
  const isTenantRole = isTenantAccount(form);

  const handleRoleChange = (nextRole: AccountRole) => {
    if (isTenantRole) return;
    if (nextRole === 'super_admin' && !isCurrentUserSuperAdmin) {
      setErrorMsg('Chỉ Super Admin mới có quyền cấp vai trò Super Admin.');
      return;
    }
    if (isProtectedPrimarySuperAdmin && nextRole !== 'super_admin') {
      setErrorMsg('Không thể hạ vai trò của tài khoản Super Admin chủ hệ thống.');
      return;
    }
    if (isCurrentAccount && isAdminOrSuperAdmin(initialAccount) && nextRole !== 'admin' && nextRole !== 'super_admin') {
      setErrorMsg('Bạn đang đăng nhập bằng tài khoản Quản trị này nên không thể hạ vai trò của chính mình.');
      return;
    }
    if (isLastActiveAdmin && nextRole !== 'admin' && nextRole !== 'super_admin') {
      setErrorMsg('Hệ thống cần ít nhất 1 tài khoản Quản trị đang hoạt động.');
      return;
    }
    setErrorMsg(null);
    setForm((prev) => ({
      ...prev,
      role: nextRole,
      roleLabel: ACCOUNT_ROLE_META[nextRole].shortLabel,
      isSuperAdmin: nextRole === 'super_admin',
      buildingScope: nextRole === 'super_admin' || nextRole === 'admin' ? 'all' : prev.buildingScope,
      seoTeamId:
        nextRole === 'seo_leader'
          ? prev.seoTeamId || createSafeId('team')
          : undefined,
      permissions: (() => {
        const nextPerms = getDefaultPermissionsForRole(nextRole);
        if (!isCurrentUserSuperAdmin && nextRole !== 'super_admin') {
          nextPerms.overview.viewProfitAndExpenses = false;
        }
        return nextPerms;
      })(),
    }));
  };

  const handleApplyPreset = () => {
    setForm((prev) => {
      const nextPerms = getDefaultPermissionsForRole(prev.role);
      if (!isCurrentUserSuperAdmin && prev.role !== 'super_admin') {
        nextPerms.overview.viewProfitAndExpenses = false;
      }
      return {
        ...prev,
        permissions: nextPerms,
      };
    });
  };

  const toggleBuildingId = (buildingId: string) => {
    setForm((prev) => {
      const exists = prev.allowedBuildingIds.includes(buildingId);
      const nextIds = exists
        ? prev.allowedBuildingIds.filter((id) => id !== buildingId)
        : [...prev.allowedBuildingIds, buildingId];
      return { ...prev, allowedBuildingIds: nextIds };
    });
  };

  const isSeoLockedRole =
    form.role === 'seo_leader' || form.role === 'seo' || form.role === 'viewer';
  const isSeoOnlyEffective = isSeoRestrictedAccount(
    form,
    normalizeAccountPermissions(form.role, form.permissions)
  );

  const updatePerm = <K extends keyof AccountPermissions>(
    section: K,
    key: keyof NonNullable<AccountPermissions[K]>,
    value: boolean
  ) => {
    if (isAdminPreset || isSeoLockedRole) return;
    setForm((prev) => {
      const next = {
        ...prev.permissions,
        [section]: {
          ...(prev.permissions[section] || {}),
          [key]: value,
        },
      };

      // Keep menu view coherent with sub-permissions
      if (section === 'overview') {
        if (key === 'view' && !value) {
          next.overview.viewProfitAndExpenses = false;
        } else if (key === 'viewProfitAndExpenses' && value) {
          if (!isCurrentUserSuperAdmin) {
            next.overview.viewProfitAndExpenses = false;
          } else {
            next.overview.view = true;
          }
        }
      } else if (section === 'buildings') {
        if (key === 'view' && !value) {
          next.buildings.create = false;
          next.buildings.edit = false;
          next.buildings.delete = false;
          next.buildings.viewLandlordAndLease = false;
        } else if (key !== 'view' && value) {
          next.buildings.view = true;
        }
      } else if (section === 'rooms') {
        if (key === 'view' && !value) {
          next.rooms.create = false;
          next.rooms.edit = false;
          next.rooms.delete = false;
          next.rooms.updatePayment = false;
          next.rooms.editMembers = false;
          next.rooms.calculateBilling = false;
        } else if (key !== 'view' && value) {
          next.rooms.view = true;
        }
      } else if (section === 'residence') {
        if (key === 'view' && !value) {
          next.residence.create = false;
          next.residence.edit = false;
          next.residence.delete = false;
        } else if (key !== 'view' && value) {
          next.residence.view = true;
        }
      } else if (section === 'assets') {
        if (key === 'view' && !value) {
          next.assets.create = false;
          next.assets.edit = false;
          next.assets.delete = false;
        } else if (key !== 'view' && value) {
          next.assets.view = true;
        }
      }

      return { ...prev, permissions: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (avatarBusy) return;
    const fullName = form.fullName.trim();
    const username = form.username.trim().toLowerCase();
    const email = form.email.trim();
    const phone = form.phone.trim();

    if (!fullName) {
      setErrorMsg('Vui lòng nhập họ tên người dùng.');
      return;
    }
    if (!username && !phone && !email) {
      setErrorMsg('Vui lòng nhập Tên đăng nhập.');
      return;
    }
    const resolvedUsername =
      username ||
      phone.replace(/\s+/g, '') ||
      email.split('@')[0]?.toLowerCase() ||
      `user_${Date.now()}`;

    const duplicate = existingAccounts.find(
      (a) =>
        a.id !== form.id &&
        ((resolvedUsername && a.username.toLowerCase() === resolvedUsername) ||
          (email && a.email.toLowerCase() === email.toLowerCase()))
    );
    if (duplicate) {
      setErrorMsg('Tên đăng nhập hoặc email đã tồn tại trong hệ thống.');
      return;
    }
    if (!isCurrentUserSuperAdmin && (form.role === 'super_admin' || resolvedUsername === 'admin')) {
      setErrorMsg('Tên đăng nhập này không khả dụng hoặc bạn không đủ quyền cấp.');
      return;
    }
    const cleanCode = (form.password ?? form.accessCode ?? '').trim();
    if (isNew && !cleanCode) {
      setErrorMsg('Vui lòng nhập mật khẩu đăng nhập cho tài khoản mới.');
      return;
    }
    if (
      !isAdminPreset &&
      !isTenantRole &&
      form.buildingScope === 'specific' &&
      form.allowedBuildingIds.length === 0
    ) {
      setErrorMsg('Vui lòng chọn ít nhất 1 tòa nhà được phép truy cập hoặc chọn Tất cả tòa nhà.');
      return;
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      const cleanPermissions = isTenantRole
        ? getDefaultPermissionsForRole('tenant')
        : normalizeAccountPermissions(form.role, form.permissions);
      await onSave({
        ...form,
        role: isTenantRole ? 'tenant' : form.role,
        fullName,
        username: resolvedUsername,
        email,
        phone,
        avatarUrl: form.avatarUrl || '',
        password: cleanCode,
        accessCode: cleanCode,
        roleLabel: ACCOUNT_ROLE_META[isTenantRole ? 'tenant' : form.role].shortLabel,
        isSuperAdmin: !isTenantRole && form.role === 'super_admin',
        buildingScope: isTenantRole
          ? 'specific'
          : isAdminPreset
            ? 'all'
            : form.buildingScope,
        allowedBuildingIds: isTenantRole
          ? form.linkedBuildingId
            ? [form.linkedBuildingId]
            : form.allowedBuildingIds.slice(0, 1)
          : isAdminPreset || form.buildingScope === 'all'
            ? []
            : form.allowedBuildingIds,
        seoTeamId: isTenantRole ? undefined : form.seoTeamId,
        permissions: cleanPermissions,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-3xl max-h-[92vh] sm:rounded-2xl rounded-t-2xl border border-[#D9EFF1] shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#D9EFF1] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F292E] truncate">
              {isNew ? 'Cấp tài khoản người dùng mới' : `Chỉnh sửa & Phân quyền: ${initialAccount.fullName}`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
              Chọn vai trò mẫu hoặc tùy chỉnh chi tiết quyền từng menu và tòa nhà phụ trách.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-500 hover:bg-[#F4FAFB] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-5 sm:space-y-6"
        >
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Section 1: Basic Info */}
          <div className="space-y-3.5 min-w-0">
            <h3 className="text-sm font-bold text-[#0F292E]">1. Thông tin tài khoản</h3>

            <AvatarUploadField
              compact
              avatarUrl={form.avatarUrl}
              name={form.fullName || initialAccount.fullName}
              disabled={saving}
              onBusyChange={setAvatarBusy}
              onChange={(nextUrl) => setForm((prev) => ({ ...prev, avatarUrl: nextUrl }))}
            />

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 items-start min-w-0">
              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Họ tên người dùng <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="VD: Nguyễn Minh Quân"
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Tên đăng nhập <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.replace(/\s+/g, '') })}
                  placeholder="VD: quan.vanhanh"
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Không bắt buộc..."
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="VD: 0908 111 222"
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Mật khẩu đăng nhập <span className="text-rose-500">*</span>
                </label>
                <div className="relative min-w-0">
                  <input
                    type={showCode ? 'text' : 'password'}
                    value={form.password ?? form.accessCode}
                    onChange={(e) =>
                      setForm({ ...form, password: e.target.value, accessCode: e.target.value })
                    }
                    placeholder="Nhập mật khẩu..."
                    className="w-full min-w-0 max-w-full min-h-[42px] pl-2.5 sm:pl-3.5 pr-9 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCode((s) => !s)}
                    aria-label={showCode ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  >
                    {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                  Trạng thái tài khoản
                </label>
                <select
                  value={form.status}
                  disabled={
                    (isCurrentAccount && form.status === 'active') ||
                    isLastActiveAdmin ||
                    isProtectedPrimarySuperAdmin
                  }
                  onChange={(e) => {
                    const nextStatus = e.target.value as AccountStatus;
                    if (nextStatus === form.status) return;
                    if (isNew) {
                      setForm({ ...form, status: nextStatus });
                      return;
                    }
                    requestConfirm({
                      title: 'Xác nhận đổi trạng thái tài khoản',
                      targetName: `${form.fullName || initialAccount.fullName} (@${form.username || initialAccount.username})`,
                      tone: nextStatus === 'locked' ? 'amber' : 'teal',
                      changes: [
                        {
                          label: 'Trạng thái tài khoản',
                          from: form.status === 'active' ? 'Đang hoạt động' : 'Tạm khóa',
                          to: nextStatus === 'locked' ? 'Tạm khóa' : 'Đang hoạt động',
                        },
                      ],
                      description:
                        'Hãy bấm lưu tài khoản sau khi đồng ý để đồng bộ trạng thái mới lên Cloud Firestore.',
                      onConfirm: () => {
                        setForm((prev) => ({ ...prev, status: nextStatus }));
                      },
                    });
                  }}
                  className="w-full min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50 disabled:text-slate-500"
                >
                  <option value="active">Đang hoạt động</option>
                  <option value="locked">Tạm khóa</option>
                </select>
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                Ghi chú
              </label>
              <input
                type="text"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="VD: Phụ trách chốt điện nước ngày 25 hàng tháng..."
                className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>
          </div>

          {/* Section 2: Role Preset & Building Scope */}
          <div className="space-y-4 pt-4 border-t border-[#D9EFF1]">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F292E]">
                2. Vai trò mẫu & Phạm vi tòa nhà
              </h3>
              {!isAdminPreset && !isTenantRole && (
                <button
                  type="button"
                  onClick={handleApplyPreset}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0FA9B3] hover:text-[#0B8A93]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Áp dụng lại quyền mẫu theo vai trò</span>
                </button>
              )}
            </div>

            {isTenantRole ? (
              <div className="rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/65 p-3.5 space-y-2 text-xs text-[#0F292E]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md border font-semibold ${ACCOUNT_ROLE_META.tenant.badgeClass}`}>
                    {ACCOUNT_ROLE_META.tenant.label}
                  </span>
                  <span className="text-slate-600">
                    Tòa nhà:{' '}
                    <strong>
                      {allBuildings.find((b) => b.id === form.linkedBuildingId)?.name || 'Chưa liên kết'}
                    </strong>
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Tài khoản người thuê được hệ thống tự động tạo khi thêm thành viên vào phòng hoặc đồng bộ khách thuê có sẵn. Vai trò và phòng liên kết được khóa cố định — chỉ mở 3 mục: <strong>Tiền phòng & Nội quy</strong> (chỉ xem), <strong>Bảo trì</strong> và <strong>Tài khoản của tôi</strong>. Bạn có thể tạm khóa, đặt lại mật khẩu, ghi chú hoặc xóa tài khoản này.
                </p>
              </div>
            ) : (
              <>
                {!isNew && (form.role === 'seo' || form.role === 'viewer') && (
                  <div className="rounded-xl border border-[#F59E0B]/45 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-xs text-[#92400E] leading-relaxed">
                    <strong>Tài khoản thành viên SEO hiện có:</strong> Đang giữ vai trò{' '}
                    <strong>{ACCOUNT_ROLE_META[form.role].label}</strong>
                    {form.seoTeamId
                      ? ` · Thuộc nhóm ${seoLeaderByTeamId.get(form.seoTeamId)?.fullName || form.seoTeamId}`
                      : ''}
                    . Tài khoản con mới do <strong>Trưởng nhóm SEO</strong> tự tạo trong mục{' '}
                    <strong>Nhóm của tôi</strong>. Bạn có thể giữ nguyên hoặc chuyển sang vai trò khác bên dưới.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {selectableRoles.map((roleKey) => {
                    const meta = ACCOUNT_ROLE_META[roleKey];
                    const selected = form.role === roleKey;
                    return (
                      <button
                        key={roleKey}
                        type="button"
                        onClick={() => handleRoleChange(roleKey)}
                        className={`text-left rounded-xl p-3 border transition-colors ${
                          selected
                            ? 'border-[#0FA9B3] bg-[#E6F7F8]/70'
                            : 'border-[#D9EFF1] bg-white hover:bg-[#F4FAFB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F292E]">{meta.label}</span>
                          {selected && <Check className="w-4 h-4 text-[#0FA9B3] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          {meta.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {form.role === 'seo_leader' && (
                  <div className="rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/65 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[#0F292E]">
                      <span className="font-bold text-[#0B8A93]">Mã nhóm SEO riêng: </span>
                      <span className="font-mono font-semibold bg-white px-2 py-0.5 rounded border border-[#D9EFF1]">
                        {form.seoTeamId || 'Tự động tạo khi lưu'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-600">
                      Trưởng nhóm tự tạo & quản lý Thành viên SEO trong phạm vi tòa nhà được cấp.
                    </span>
                  </div>
                )}

                {/* Building Access Scope */}
                <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F292E]">
                      Phạm vi tòa nhà được phép truy cập
                    </span>
                    {isAdminPreset ? (
                      <span className="text-xs font-semibold text-[#0B8A93]">
                        {form.role === 'super_admin' ? 'Super Admin' : 'Admin'} mặc định truy cập toàn bộ tòa nhà
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, buildingScope: 'all' })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            form.buildingScope === 'all'
                              ? 'bg-[#0FA9B3] text-white border-[#0FA9B3]'
                              : 'bg-white text-slate-700 border-[#D9EFF1]'
                          }`}
                        >
                          Tất cả tòa nhà
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              buildingScope: 'specific' as BuildingScopeMode,
                              allowedBuildingIds:
                                prev.allowedBuildingIds.length > 0
                                  ? prev.allowedBuildingIds
                                  : allBuildings[0]
                                    ? [allBuildings[0].id]
                                    : [],
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            form.buildingScope === 'specific'
                              ? 'bg-[#0FA9B3] text-white border-[#0FA9B3]'
                              : 'bg-white text-slate-700 border-[#D9EFF1]'
                          }`}
                        >
                          Chỉ định tòa nhà
                        </button>
                      </div>
                    )}
                  </div>

                  {!isAdminPreset && form.buildingScope === 'specific' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {allBuildings.map((b) => {
                        const checked = form.allowedBuildingIds.includes(b.id);
                        return (
                          <label
                            key={b.id}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                              checked
                                ? 'bg-white border-[#0FA9B3]'
                                : 'bg-white/70 border-[#D9EFF1] hover:bg-white'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleBuildingId(b.id)}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3]"
                            />
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold text-[#0F292E] truncate">
                                {b.name}
                              </span>
                              <span className="block text-[11px] text-slate-500 truncate">
                                {b.address}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Section 3: Granular Per-Menu & Action Permissions */}
          {!isTenantRole && (
          <div className="space-y-3.5 pt-4 border-t border-[#D9EFF1]">
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <h3 className="text-sm font-bold text-[#0F292E]">
                  3. Phân quyền chi tiết theo từng Menu & Chức năng
                </h3>
                {isAdminPreset && (
                  <span className="text-xs font-semibold text-[#0B8A93]">
                    {form.role === 'super_admin'
                      ? 'Vai trò Super Admin tự động có toàn quyền (gồm tài chính & cổ đông)'
                      : 'Admin quản trị vận hành; riêng doanh thu/lợi nhuận & cổ đông do Super Admin cấp theo từng tòa nhà'}
                  </span>
                )}
              </div>

              {form.role === 'admin' && !isSuperAdminAccount(form) && (
                <div className="rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/60 px-3.5 py-2.5 text-xs text-[#0F292E] leading-relaxed">
                  <strong>Tách biệt quyền tài chính & cổ đông:</strong> Tài khoản{' '}
                  <strong>Admin</strong> không tự động xem được doanh thu, chi phí, lợi nhuận hay
                  danh sách cổ đông. Chỉ khi <strong>Super Admin</strong> thêm trực tiếp vào danh
                  sách cổ đông của một tòa nhà trong mục <strong>Cổ đông & Góp vốn</strong> thì tài
                  khoản này mới xem được tòa nhà đó (chế độ chỉ xem).
                </div>
              )}

              {isSeoLockedRole ? (
                <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-xs text-[#92400E] leading-relaxed">
                  <strong>Khóa cứng giao diện SEO:</strong> Vai trò{' '}
                  <strong>{ACCOUNT_ROLE_META[form.role].label}</strong> tự động áp dụng bộ quyền chỉ xem trang{' '}
                  <strong>Thông tin SEO</strong> theo phạm vi tòa nhà được cấp. Toàn bộ trang quản trị nội bộ, Tổng quan, tài chính và khách thuê đều bị chặn.
                </div>
              ) : (
                isSeoOnlyEffective && (
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-xs text-[#92400E] leading-relaxed">
                    <strong>Tự động nhận diện tài khoản SEO:</strong> Tài khoản này chỉ có quyền{' '}
                    <strong>Xem trang thông tin SEO</strong> (không có quyền quản trị nào khác), nên khi đăng nhập sẽ tự động khóa thẳng vào{' '}
                    <strong>Trang thông tin SEO</strong> và ẩn toàn bộ menu quản trị.
                  </div>
                )
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Tổng quan */}
              <PermissionGroupCard
                title="Tổng quan"
                disabled={isAdminPreset || isSeoLockedRole}
                items={[
                  {
                    label: 'Xem trang Tổng quan',
                    checked: form.permissions.overview.view,
                    onChange: (v) => updatePerm('overview', 'view', v),
                  },
                  {
                    label: 'Xem doanh thu, chi phí, lợi nhuận ròng & quản lý chi phí tháng',
                    checked:
                      form.role === 'super_admin'
                        ? true
                        : form.role === 'admin'
                          ? false
                          : form.permissions.overview.viewProfitAndExpenses,
                    disabled: !isCurrentUserSuperAdmin || form.role === 'admin',
                    onChange: (v) => updatePerm('overview', 'viewProfitAndExpenses', v),
                  },
                ]}
              />

              {/* Tòa nhà */}
              <PermissionGroupCard
                title="Tòa nhà"
                disabled={isAdminPreset || isSeoLockedRole}
                items={[
                  {
                    label: 'Xem danh sách & thông tin tòa nhà',
                    checked: form.permissions.buildings.view,
                    onChange: (v) => updatePerm('buildings', 'view', v),
                  },
                  {
                    label: 'Thêm tòa nhà mới',
                    checked: form.permissions.buildings.create,
                    onChange: (v) => updatePerm('buildings', 'create', v),
                  },
                  {
                    label: 'Sửa thông tin, đơn giá, ảnh & PCCC',
                    checked: form.permissions.buildings.edit,
                    onChange: (v) => updatePerm('buildings', 'edit', v),
                  },
                  {
                    label: 'Xóa tòa nhà',
                    checked: form.permissions.buildings.delete,
                    onChange: (v) => updatePerm('buildings', 'delete', v),
                  },
                  {
                    label: 'Xem thông tin chủ nhà & hợp đồng thuê gốc',
                    checked: form.permissions.buildings.viewLandlordAndLease,
                    onChange: (v) => updatePerm('buildings', 'viewLandlordAndLease', v),
                  },
                ]}
              />

              {/* Phòng */}
              <PermissionGroupCard
                title="Sơ đồ phòng"
                disabled={isAdminPreset || isSeoLockedRole}
                items={[
                  {
                    label: 'Xem danh sách & chi tiết phòng',
                    checked: form.permissions.rooms.view,
                    onChange: (v) => updatePerm('rooms', 'view', v),
                  },
                  {
                    label: 'Thêm phòng mới / Tạo hợp đồng',
                    checked: form.permissions.rooms.create,
                    onChange: (v) => updatePerm('rooms', 'create', v),
                  },
                  {
                    label: 'Sửa thông tin phòng, giá thuê, trạng thái',
                    checked: form.permissions.rooms.edit,
                    onChange: (v) => updatePerm('rooms', 'edit', v),
                  },
                  {
                    label: 'Xóa phòng',
                    checked: form.permissions.rooms.delete,
                    onChange: (v) => updatePerm('rooms', 'delete', v),
                  },
                  {
                    label: 'Cập nhật trạng thái thu tiền (1 chạm)',
                    checked: form.permissions.rooms.updatePayment,
                    onChange: (v) => updatePerm('rooms', 'updatePayment', v),
                  },
                  {
                    label: 'Sửa danh sách thành viên & biển số xe',
                    checked: form.permissions.rooms.editMembers,
                    onChange: (v) => updatePerm('rooms', 'editMembers', v),
                  },
                  {
                    label: 'Chốt điện nước & tính tiền tháng',
                    checked: form.permissions.rooms.calculateBilling,
                    onChange: (v) => updatePerm('rooms', 'calculateBilling', v),
                  },
                ]}
              />

              {/* Tạm trú & Tài sản */}
              <div className="space-y-3">
                <PermissionGroupCard
                  title="Tạm trú & Giấy tờ"
                  disabled={isAdminPreset || isSeoLockedRole}
                  items={[
                    {
                      label: 'Xem danh sách tạm trú & giấy tờ',
                      checked: form.permissions.residence.view,
                      onChange: (v) => updatePerm('residence', 'view', v),
                    },
                    {
                      label: 'Thêm hồ sơ tạm trú',
                      checked: form.permissions.residence.create,
                      onChange: (v) => updatePerm('residence', 'create', v),
                    },
                    {
                      label: 'Sửa hồ sơ & tải ảnh giấy tờ',
                      checked: form.permissions.residence.edit,
                      onChange: (v) => updatePerm('residence', 'edit', v),
                    },
                    {
                      label: 'Xóa hồ sơ tạm trú',
                      checked: form.permissions.residence.delete,
                      onChange: (v) => updatePerm('residence', 'delete', v),
                    },
                  ]}
                />

                <PermissionGroupCard
                  title="Tài sản thiết bị & PCCC"
                  disabled={isAdminPreset || isSeoLockedRole}
                  items={[
                    {
                      label: 'Xem danh sách tài sản thiết bị',
                      checked: form.permissions.assets.view,
                      onChange: (v) => updatePerm('assets', 'view', v),
                    },
                    {
                      label: 'Thêm tài sản / PCCC mới',
                      checked: form.permissions.assets.create,
                      onChange: (v) => updatePerm('assets', 'create', v),
                    },
                    {
                      label: 'Sửa thông tin & tình trạng tài sản',
                      checked: form.permissions.assets.edit,
                      onChange: (v) => updatePerm('assets', 'edit', v),
                    },
                    {
                      label: 'Xóa tài sản / PCCC',
                      checked: form.permissions.assets.delete,
                      onChange: (v) => updatePerm('assets', 'delete', v),
                    },
                  ]}
                />

                <PermissionGroupCard
                  title="Thông tin SEO (Đội SEO)"
                  disabled={isAdminPreset || isSeoLockedRole}
                  items={[
                    {
                      label: 'Xem nguồn hàng phòng trống SEO, ảnh HD, hoa hồng & copy tin đăng (ẩn thông tin nội bộ)',
                      checked: form.permissions.seo?.view ?? form.role !== 'accountant',
                      onChange: (v) => updatePerm('seo', 'view', v),
                    },
                  ]}
                />

                <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F292E]">Quản lý tài khoản</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        isAdminPreset ? 'text-[#0B8A93]' : 'text-slate-500'
                      }`}
                    >
                      {isAdminPreset ? 'Có toàn quyền' : 'Chỉ dành cho Admin'}
                    </span>
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={isAdminPreset}
                      disabled
                      className="h-4 w-4 rounded border-slate-300 text-[#0FA9B3]"
                    />
                    <span>Cấp mới, sửa, khóa/mở và xóa tài khoản khác</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* Sticky Footer inside Form */}
          <div className="pt-4 border-t border-[#D9EFF1] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-semibold text-slate-700 hover:bg-[#F4FAFB]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : isNew ? 'Cấp tài khoản' : 'Lưu thay đổi'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PermissionGroupCard({
  title,
  disabled,
  items,
}: {
  title: string;
  disabled: boolean;
  items: { label: string; checked: boolean; disabled?: boolean; onChange: (val: boolean) => void }[];
}) {
  return (
    <div className="rounded-xl border border-[#D9EFF1] bg-white p-3.5 space-y-2.5">
      <div className="text-xs font-bold text-[#0F292E] border-b border-[#D9EFF1]/70 pb-2">
        {title}
      </div>
      <div className="space-y-2">
        {items.map((item) => {
          const itemDisabled = disabled || Boolean(item.disabled);
          return (
            <label
              key={item.label}
              className={`flex items-start gap-2.5 text-xs ${
                itemDisabled ? 'text-slate-500 cursor-not-allowed' : 'text-slate-700 cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={item.checked}
                disabled={itemDisabled}
                onChange={(e) => item.onChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3] disabled:opacity-60"
              />
              <span className="leading-snug">{item.label}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
