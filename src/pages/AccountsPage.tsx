import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  GitMerge,
  Lock,
  Pencil,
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
  Building,
  BuildingScopeMode,
  DuplicateTenantGroup,
  DuplicateTenantReason,
  StaffAccount,
  TENANT_DEFAULT_PASSWORD,
  createSafeId,
  detectDuplicateTenantGroups,
  formatVND,
  getDefaultPermissionsForRole,
  getUserCapitalSummary,
  isAdminOrSuperAdmin,
  isSeoRestrictedAccount,
  isShareholderRoleAccount,
  isSuperAdminAccount,
  isTenantAccount,
  normalizeAccountPermissions,
  normalizeTenantPhoneKey,
} from '../types';
import {
  AccountsViewType,
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { UserAvatar } from '../components/UserAvatar';
import { AvatarUploadField } from '../components/AvatarUploadField';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import { Shareholder2ScheduleEditor } from '../components/Shareholder2ScheduleEditor';

const ADMIN_ROLE_OPTIONS: AccountRole[] = [
  'admin',
  'manager',
  'accountant',
  'staff',
  'seo_leader',
  'shareholder',
  'shareholder_1',
  'shareholder_2',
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
    mergeDuplicateTenantAccounts,
    showToast,
  } = useStore();
  const [syncingTenants, setSyncingTenants] = useState(false);
  const [copiedAccId, setCopiedAccId] = useState<string | null>(null);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [dismissedDupGroupIds, setDismissedDupGroupIds] = useState<string[]>([]);
  const [mergingGroupId, setMergingGroupId] = useState<string | null>(null);
  const [primaryByGroupId, setPrimaryByGroupId] = useState<Record<string, string>>({});

  const [searchText, setSearchText] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AccountRole>(
    () => (loadPersistedNavState().accRole as 'all' | AccountRole) || 'all'
  );
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>(
    () => (loadPersistedNavState().accStatus as 'all' | AccountStatus) || 'all'
  );
  const [viewMode, setViewMode] = useState<AccountsViewType>(
    () => loadPersistedNavState().accView || 'cards'
  );
  const { requestDelete, requestConfirm } = useConfirmDelete();

  useEffect(() => {
    updatePersistedNavState({
      accRole: roleFilter,
      accStatus: statusFilter,
      accView: viewMode,
    });
  }, [roleFilter, statusFilter, viewMode]);

  const [editingAccount, setEditingAccount] = useState<StaffAccount | null>(null);
  const [isNewAccount, setIsNewAccount] = useState(false);

  const isCurrentUserSuperAdmin = isSuperAdminAccount(activeAccount);
  const isAdminAccess = isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage;

  // Hide all Super Admin accounts completely from the displayed list
  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !isSuperAdminAccount(a)),
    [accounts]
  );

  const duplicateGroups = useMemo(
    () => detectDuplicateTenantGroups(visibleAccounts),
    [visibleAccounts]
  );

  const activeDuplicateGroups = useMemo(
    () => duplicateGroups.filter((g) => !dismissedDupGroupIds.includes(g.id)),
    [duplicateGroups, dismissedDupGroupIds]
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
    const withLegacy = hasLegacySeoAccounts
      ? [...ADMIN_ROLE_OPTIONS, ...LEGACY_SEO_ROLES]
      : ADMIN_ROLE_OPTIONS;
    return withLegacy.includes('tenant') ? withLegacy : [...withLegacy, 'tenant'];
  }, [hasLegacySeoAccounts]);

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
      if (isSuperAdminAccount(acc)) return false;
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
  }, [visibleAccounts, searchText, effectiveRoleFilter, statusFilter]);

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

  const capitalSummaryByAccountId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getUserCapitalSummary>>();
    for (const acc of accounts) {
      if (isShareholderRoleAccount(acc)) {
        map.set(acc.id, getUserCapitalSummary(allBuildings, acc, accounts));
      }
    }
    return map;
  }, [accounts, allBuildings]);

  const getShareholderScopeInfo = (acc: StaffAccount): { text: string; title: string } => {
    const summary =
      capitalSummaryByAccountId.get(acc.id) || getUserCapitalSummary(allBuildings, acc, accounts);
    if (summary.buildingCount === 0) {
      return { text: 'Chưa gán tòa nhà nào', title: 'Chưa gán tòa nhà nào' };
    }
    const uniqueNames = Array.from(
      new Set(
        summary.items
          .map((item) => item.buildingName.replace('Zin Home — ', '').trim())
          .filter(Boolean)
      )
    );
    if (uniqueNames.length === 0) {
      const label = `${summary.buildingCount} tòa`;
      return { text: label, title: label };
    }
    const fullLabel = `${summary.buildingCount} tòa (${uniqueNames.join(', ')})`;
    if (uniqueNames.length > 3) {
      return { text: `${summary.buildingCount} tòa`, title: fullLabel };
    }
    return { text: fullLabel, title: fullLabel };
  };

  const getScopeSummary = (acc: StaffAccount) => {
    if (isShareholderRoleAccount(acc)) {
      return getShareholderScopeInfo(acc).text;
    }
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

  const getScopeTitle = (acc: StaffAccount) => {
    if (isShareholderRoleAccount(acc)) {
      return getShareholderScopeInfo(acc).title;
    }
    return getScopeSummary(acc);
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

  const handleOpenDuplicateScan = () => {
    setDismissedDupGroupIds([]);
    setShowDuplicateModal(true);
  };

  const handleDismissDuplicateGroup = (groupId: string) => {
    setDismissedDupGroupIds((prev) => (prev.includes(groupId) ? prev : [...prev, groupId]));
  };

  const handleMergeDuplicateGroup = (group: DuplicateTenantGroup, primaryId: string) => {
    const primaryAcc = group.accounts.find((a) => a.id === primaryId);
    const duplicateAccs = group.accounts.filter((a) => a.id !== primaryId);
    if (!primaryAcc || duplicateAccs.length === 0 || mergingGroupId) return;

    const duplicateIds = duplicateAccs.map((a) => a.id);
    const dupUsernamesText = duplicateAccs.map((a) => `@${a.username}`).join(', ');

    requestConfirm({
      title: 'Xác nhận gộp & xóa tài khoản trùng',
      subtitle: `${duplicateAccs.length} bản phụ sẽ được gộp vào tài khoản chính`,
      targetName: `${primaryAcc.fullName} (@${primaryAcc.username})`,
      tone: 'danger',
      changes: [
        {
          label: 'Tài khoản phụ bị xóa vĩnh viễn',
          from: dupUsernamesText,
          to: `Gộp vào @${primaryAcc.username}`,
        },
      ],
      description: (
        <>
          Hệ thống sẽ chuyển toàn bộ liên kết phòng, báo cáo bảo trì, tạm trú và dữ liệu liên quan từ{' '}
          <strong className="text-[#0F292E]">{dupUsernamesText}</strong> sang tài khoản chính{' '}
          <strong className="text-[#0B8A93]">@{primaryAcc.username}</strong>, sau đó{' '}
          <strong className="text-rose-600">xóa vĩnh viễn</strong> các bản phụ trên Cloud Firestore.
        </>
      ),
      confirmLabel: 'Đồng ý',
      cancelLabel: 'Không đồng ý',
      onConfirm: async () => {
        setMergingGroupId(group.id);
        try {
          const res = await mergeDuplicateTenantAccounts(primaryId, duplicateIds);
          if (!res.ok) {
            throw new Error(res.error || 'Không thể gộp tài khoản trùng lúc này.');
          }
          setPrimaryByGroupId((prev) => {
            const next = { ...prev };
            delete next[group.id];
            return next;
          });
        } finally {
          setMergingGroupId(null);
        }
      },
    });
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
          {isAdminAccess && (
            <button
              type="button"
              onClick={handleOpenDuplicateScan}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#F59E0B]/45 bg-amber-50/75 hover:bg-amber-50 text-[#B45309] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <GitMerge className="w-4 h-4 shrink-0 text-[#F59E0B]" />
              <span>Quét tài khoản trùng</span>
              {duplicateGroups.length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#F59E0B] text-white text-[11px] font-bold tabular-nums leading-none">
                  {duplicateGroups.length}
                </span>
              )}
            </button>
          )}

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
      <div className="zin-card p-3 sm:p-4 space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-6 relative min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm theo họ tên, tên đăng nhập, email, SĐT..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>

          <div className="md:col-span-6 grid grid-cols-2 gap-2 min-w-0">
            <select
              value={effectiveRoleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | AccountRole)}
              className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả vai trò</option>
              {filterRoleOptions.map((r) => (
                <option key={r} value={r}>
                  {ACCOUNT_ROLE_META[r].label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
              className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Tạm khóa</option>
            </select>
          </div>
        </div>

        {/* Dedicated View Switcher Row (icon-only top-right above list/table) */}
        <div className="flex items-center justify-between gap-2 pt-0.5 min-w-0">
          <span className="text-xs text-slate-500 font-medium truncate">
            Hiển thị <strong className="text-[#0F292E] tabular-nums">{filteredAccounts.length}</strong> tài khoản
          </span>
          <ViewModeIconToggle
            value={viewMode === 'grid' ? 'table' : 'cards'}
            onChange={(next) => setViewMode(next === 'table' ? 'grid' : 'cards')}
            cardsLabel="Dạng thẻ"
            tableLabel="Dạng bảng"
            ariaLabel="Chế độ hiển thị danh sách tài khoản"
          />
        </div>
      </div>

      {/* Account List (Dạng ô / Dạng lưới) */}
      {filteredAccounts.length === 0 ? (
        <div className="zin-card p-8 text-center space-y-2">
          <p className="text-base font-semibold text-slate-800">
            Không tìm thấy tài khoản phù hợp
          </p>
          <p className="text-sm text-slate-500">
            Thử thay đổi bộ lọc tìm kiếm hoặc cấp một tài khoản mới.
          </p>
        </div>
      ) : viewMode === 'cards' ? (
        /* Dạng ô: 2 accounts per row on mobile & medium screens, 3 on xl */
        <div className="grid grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-3">
          {filteredAccounts.map((acc) => {
            const roleMeta = ACCOUNT_ROLE_META[acc.role];
            const isPrimaryOwner = acc.id === 'acc_admin' || acc.username.toLowerCase() === 'admin';
            const isCurrent = acc.id === activeAccount.id;
            const isLastActiveAdmin =
              isAdminOrSuperAdmin(acc) && acc.status === 'active' && activeAdminCount <= 1;
            const canEdit = true;
            const canLockToggle =
              !(isCurrent && acc.status === 'active') && !isPrimaryOwner && !isLastActiveAdmin;
            const canDelete = !isCurrent && !isPrimaryOwner && !isLastActiveAdmin;
            const permSummary = getPermSummaryList(acc);
            const permCount = permSummary.length;
            const rawScopeText = getScopeSummary(acc);
            const rawScopeTitle = getScopeTitle(acc);
            const roomPrefix =
              isTenantAccount(acc) && acc.linkedRoomId && roomByIdMap.get(acc.linkedRoomId)
                ? `P.${roomByIdMap.get(acc.linkedRoomId)?.code} · `
                : '';
            const scopeText = `${roomPrefix}${rawScopeText}`;
            const scopeTitle = `${roomPrefix}${rawScopeTitle}`;
            const isTenant = isTenantAccount(acc);
            const isActive = acc.status === 'active';

            return (
              <div
                key={acc.id}
                className={`zin-card min-w-0 overflow-hidden p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition-colors ${
                  isActive
                    ? 'bg-white border-[#D9EFF1]'
                    : 'bg-slate-50/70 border-slate-200/90'
                }`}
              >
                <div className="space-y-2 min-w-0">
                  {/* Header: 32px circular avatar + Name/dot + @username/badge row */}
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar
                      avatarUrl={acc.avatarUrl}
                      name={acc.fullName}
                      sizeClass="w-8 h-8"
                      textClass="text-xs"
                      iconClass="w-4 h-4"
                      roundedClass="rounded-full"
                      fallbackClassName={
                        isActive
                          ? acc.role === 'admin'
                            ? 'bg-[#0FA9B3] text-white'
                            : 'bg-[#E6F7F8] text-[#0B8A93]'
                          : 'bg-slate-200 text-slate-600'
                      }
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {/* Line 1: Name + status dot */}
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h2
                          className="text-xs sm:text-[13px] font-semibold text-[#0F292E] truncate min-w-0 flex-1 leading-tight"
                          title={acc.fullName}
                        >
                          {acc.fullName}
                        </h2>
                        <span
                          role="img"
                          aria-label={isActive ? 'Đang hoạt động' : 'Tạm khóa'}
                          title={isActive ? 'Đang hoạt động' : 'Tạm khóa'}
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isActive ? 'bg-[#0FA9B3]' : 'bg-[#F59E0B]'
                          }`}
                        />
                      </div>

                      {/* Line 2: @username + X quyền (+ Copy for tenant) on 1 line */}
                      <div className="flex items-center gap-1 min-w-0 flex-nowrap">
                        <span
                          className="text-[10px] sm:text-[11px] text-slate-500 truncate min-w-0"
                          title={`@${acc.username}`}
                        >
                          @{acc.username}
                        </span>
                        <span
                          title={permSummary.length > 0 ? permSummary.join(' · ') : 'Chưa được cấp quyền'}
                          className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-semibold tabular-nums whitespace-nowrap shrink-0 leading-tight bg-[#E6F7F8] text-[#0B8A93]"
                        >
                          {permCount} quyền
                        </span>
                        {isTenant && (
                          <button
                            type="button"
                            onClick={() => void handleCopyTenantCredentials(acc)}
                            title="Sao chép tài khoản khách thuê"
                            className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-semibold whitespace-nowrap shrink-0 leading-tight"
                          >
                            {copiedAccId === acc.id ? (
                              <Check className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Copy className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span>{copiedAccId === acc.id ? 'Đã copy' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Single clean Role · Scope strip */}
                  <div
                    className="w-full min-w-0 rounded-lg px-2 py-1 text-[11px] leading-snug bg-[#F0FDFA] line-clamp-2 break-words"
                    title={`${roleMeta.label} · ${scopeTitle}`}
                  >
                    <span className="font-semibold text-[#0B8A93]">
                      {roleMeta.label}
                    </span>
                    <span className="text-slate-400 mx-1">·</span>
                    <span className="text-slate-700">{scopeText}</span>
                  </div>
                </div>

                {/* Bottom row: 3 equal subtle outlined buttons (Sửa | Khóa/Mở | Xóa) */}
                <div className="pt-1.5 border-t border-[#D9EFF1]/70 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleOpenEdit(acc)}
                    title="Sửa & Phân quyền"
                    className="min-h-[30px] min-w-0 px-1 py-1 rounded-lg bg-transparent border border-[#0FA9B3]/45 hover:bg-[#E6F7F8]/70 text-[#0B8A93] text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Pencil className="w-3 h-3 shrink-0" />
                    <span className="truncate">Sửa</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canLockToggle}
                    onClick={() => handleToggleLock(acc)}
                    title={
                      !canLockToggle
                        ? 'Không thể khóa tài khoản Admin đang đăng nhập hoặc Admin duy nhất'
                        : isActive
                          ? 'Tạm khóa tài khoản này'
                          : 'Mở khóa tài khoản này'
                    }
                    className={`min-h-[30px] min-w-0 px-1 py-1 rounded-lg bg-transparent border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap disabled:border-slate-200 disabled:text-slate-400 disabled:bg-transparent disabled:opacity-50 disabled:cursor-not-allowed ${
                      isActive
                        ? 'border-[#F59E0B]/55 text-[#B45309] hover:bg-amber-50/70'
                        : 'border-[#0FA9B3]/45 text-[#0B8A93] hover:bg-[#E6F7F8]/70'
                    }`}
                  >
                    {isActive ? (
                      <>
                        <Lock className="w-3 h-3 shrink-0" />
                        <span className="truncate">Khóa</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3 h-3 shrink-0" />
                        <span className="truncate">Mở</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!canDelete}
                    onClick={() => {
                      if (!canDelete) return;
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
                    title={
                      !canDelete
                        ? 'Không thể xóa tài khoản đang đăng nhập hoặc Admin duy nhất'
                        : 'Xóa tài khoản'
                    }
                    className="min-h-[30px] min-w-0 px-1 py-1 rounded-lg bg-transparent border border-rose-200 hover:bg-rose-50/70 text-[11px] font-medium text-rose-600 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap disabled:border-slate-200 disabled:text-slate-400 disabled:bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">Xóa</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Dạng lưới: Excel-style bordered table with internal horizontal scroll */
        <div className="zin-card overflow-hidden min-w-0 max-w-full">
          <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[#E6F7F8] text-[#0F292E]">
                  <th
                    scope="col"
                    className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-2.5 py-2 font-bold whitespace-nowrap"
                  >
                    Tài khoản
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-2.5 py-2 font-bold whitespace-nowrap text-center"
                  >
                    Ngày tạo
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-2.5 py-2 font-bold whitespace-nowrap text-center"
                  >
                    Số quyền
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-2.5 py-2 font-bold whitespace-nowrap"
                  >
                    Vai trò & Phạm vi
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-2.5 py-2 font-bold whitespace-nowrap text-center"
                  >
                    Trạng thái
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-2.5 py-2 font-bold whitespace-nowrap text-right"
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.map((acc) => {
                  const roleMeta = ACCOUNT_ROLE_META[acc.role];
                  const isPrimaryOwner = acc.id === 'acc_admin' || acc.username.toLowerCase() === 'admin';
                  const isCurrent = acc.id === activeAccount.id;
                  const isLastActiveAdmin =
                    isAdminOrSuperAdmin(acc) && acc.status === 'active' && activeAdminCount <= 1;
                  const canEdit = true;
                  const canLockToggle =
                    !(isCurrent && acc.status === 'active') && !isPrimaryOwner && !isLastActiveAdmin;
                  const canDelete = !isCurrent && !isPrimaryOwner && !isLastActiveAdmin;
                  const permSummary = getPermSummaryList(acc);
                  const permCount = permSummary.length;
                  const rawScopeText = getScopeSummary(acc);
                  const rawScopeTitle = getScopeTitle(acc);
                  const roomPrefix =
                    isTenantAccount(acc) && acc.linkedRoomId && roomByIdMap.get(acc.linkedRoomId)
                      ? `Phòng ${roomByIdMap.get(acc.linkedRoomId)?.code} · `
                      : '';
                  const scopeText = `${roomPrefix}${rawScopeText}`;
                  const scopeTitle = `${roomPrefix}${rawScopeTitle}`;
                  const isTenant = isTenantAccount(acc);

                  return (
                    <tr
                      key={acc.id}
                      className={`transition-colors ${
                        acc.status === 'locked'
                          ? 'bg-rose-50/35 hover:bg-rose-50/60'
                          : 'bg-white even:bg-[#F9FCFD] hover:bg-[#F0F9FA]'
                      }`}
                    >
                      <td className="border border-[#D9EFF1] px-2.5 py-2 align-middle">
                        <div className="flex items-center gap-2 min-w-[170px]">
                          <UserAvatar
                            avatarUrl={acc.avatarUrl}
                            name={acc.fullName}
                            sizeClass="w-8 h-8"
                            textClass="text-xs"
                            iconClass="w-4 h-4"
                            roundedClass="rounded-full"
                            fallbackClassName={
                              acc.status === 'locked'
                                ? 'bg-slate-200 text-slate-600'
                                : acc.role === 'admin'
                                  ? 'bg-[#0FA9B3] text-white'
                                  : 'bg-[#E6F7F8] text-[#0B8A93]'
                            }
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-[#0F292E] truncate max-w-[180px]">
                                {acc.fullName}
                              </span>
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  acc.status === 'active' ? 'bg-[#0FA9B3]' : 'bg-[#F59E0B]'
                                }`}
                              />
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                              <span className="truncate">@{acc.username}</span>
                              {isTenant && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyTenantCredentials(acc)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[#B2E5E8] bg-[#E6F7F8]/70 hover:bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-semibold whitespace-nowrap shrink-0"
                                >
                                  {copiedAccId === acc.id ? (
                                    <Check className="w-2.5 h-2.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-2.5 h-2.5" />
                                  )}
                                  <span>{copiedAccId === acc.id ? 'Đã copy' : 'Copy'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="border border-[#D9EFF1] px-2.5 py-2 align-middle text-center whitespace-nowrap text-[11px] text-slate-600 tabular-nums">
                        {acc.createdAt || '—'}
                      </td>

                      <td className="border border-[#D9EFF1] px-2.5 py-2 align-middle text-center whitespace-nowrap">
                        <span
                          title={permSummary.length > 0 ? permSummary.join(' · ') : 'Chưa được cấp quyền'}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8] text-[11px] font-semibold tabular-nums"
                        >
                          {permCount} quyền
                        </span>
                      </td>

                      <td className="border border-[#D9EFF1] px-2.5 py-2 align-middle">
                        <div className="flex items-center gap-1.5 min-w-[180px] max-w-[340px]">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0 ${roleMeta.badgeClass}`}
                          >
                            {roleMeta.label}
                          </span>
                          <span className="text-slate-400 shrink-0">·</span>
                          <span className="text-[#0F292E] font-medium truncate min-w-0" title={scopeTitle}>
                            {scopeText}
                          </span>
                        </div>
                      </td>

                      <td className="border border-[#D9EFF1] px-2.5 py-2 align-middle text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            acc.status === 'active'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {acc.status === 'active' ? (
                            <Unlock className="w-3 h-3 shrink-0" />
                          ) : (
                            <Lock className="w-3 h-3 shrink-0" />
                          )}
                          <span>{acc.status === 'active' ? 'Đang hoạt động' : 'Tạm khóa'}</span>
                        </span>
                      </td>

                      <td className="border border-[#D9EFF1] px-2.5 py-2 align-middle whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(acc)}
                              title="Sửa & Phân quyền"
                              className="min-h-[30px] px-2 py-1 rounded-lg bg-transparent border border-[#0FA9B3]/45 hover:bg-[#E6F7F8]/70 text-[#0B8A93] text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                            >
                              <Pencil className="w-3 h-3 shrink-0" />
                              <span>Sửa</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canLockToggle}
                            onClick={() => handleToggleLock(acc)}
                            title={
                              !canLockToggle
                                ? 'Không thể khóa tài khoản Admin đang đăng nhập hoặc Admin duy nhất'
                                : acc.status === 'active'
                                  ? 'Tạm khóa tài khoản này'
                                  : 'Mở khóa tài khoản này'
                            }
                            className={`min-h-[30px] px-2 py-1 rounded-lg bg-transparent border text-[11px] font-medium inline-flex items-center gap-1 transition-colors disabled:border-slate-200 disabled:text-slate-400 disabled:bg-transparent disabled:opacity-50 disabled:cursor-not-allowed ${
                              acc.status === 'active'
                                ? 'border-[#F59E0B]/55 text-[#B45309] hover:bg-amber-50/70'
                                : 'border-[#0FA9B3]/45 text-[#0B8A93] hover:bg-[#E6F7F8]/70'
                            }`}
                          >
                            {acc.status === 'active' ? (
                              <>
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>Khóa</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3 shrink-0" />
                                <span>Mở</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => {
                              if (!canDelete) return;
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
                            title={
                              !canDelete
                                ? 'Không thể xóa tài khoản đang đăng nhập hoặc Admin duy nhất'
                                : 'Xóa tài khoản'
                            }
                            className="min-h-[30px] px-2 py-1 rounded-lg bg-transparent border border-rose-200 hover:bg-rose-50/70 text-[11px] font-medium text-rose-600 inline-flex items-center gap-1 transition-colors disabled:border-slate-200 disabled:text-slate-400 disabled:bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3 h-3 shrink-0" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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

      {showDuplicateModal && (
        <DuplicateTenantAccountsModal
          groups={activeDuplicateGroups}
          totalDetectedCount={duplicateGroups.length}
          dismissedCount={duplicateGroups.length - activeDuplicateGroups.length}
          primaryByGroupId={primaryByGroupId}
          mergingGroupId={mergingGroupId}
          buildingNameMap={buildingNameMap}
          roomByIdMap={roomByIdMap}
          onSelectPrimary={(groupId, accountId) =>
            setPrimaryByGroupId((prev) => ({ ...prev, [groupId]: accountId }))
          }
          onDismissGroup={handleDismissDuplicateGroup}
          onRestoreDismissed={() => setDismissedDupGroupIds([])}
          onMergeGroup={handleMergeDuplicateGroup}
          onClose={() => setShowDuplicateModal(false)}
        />
      )}
    </div>
  );
}

interface AccountEditorModalProps {
  initialAccount: StaffAccount;
  isNew: boolean;
  existingAccounts: StaffAccount[];
  allBuildings: Building[];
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
      canManageShareholder2:
        nextRole === 'shareholder_1' ? Boolean(prev.canManageShareholder2) : false,
      canManageSubShareholders:
        nextRole === 'shareholder' ? Boolean(prev.canManageSubShareholders) : false,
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

  const isShareholderLockedRole =
    form.role === 'shareholder' ||
    form.role === 'shareholder_1' ||
    form.role === 'shareholder_2';

  const capitalSummary = useMemo(
    () =>
      isNew
        ? { buildingCount: 0, totalContributedAmount: 0, items: [] }
        : getUserCapitalSummary(allBuildings, form, existingAccounts),
    [isNew, allBuildings, form, existingAccounts]
  );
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
                        className={`text-left rounded-xl p-3 border transition-colors min-w-0 ${
                          selected
                            ? 'border-[#0FA9B3] bg-[#E6F7F8]/70'
                            : 'border-[#D9EFF1] bg-white hover:bg-[#F4FAFB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-xs font-bold text-[#0F292E] truncate">
                            {meta.label}
                          </span>
                          {selected && <Check className="w-4 h-4 shrink-0 text-[#0FA9B3]" />}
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

                {isShareholderLockedRole && (
                  <div className="rounded-xl border border-[#0FA9B3]/40 bg-[#E6F7F8]/60 px-3.5 py-3 space-y-2.5 text-xs">
                    <p className="text-[#0F292E] leading-relaxed">
                      <strong>Cô lập Cổng Cổ đông:</strong> Tài khoản{' '}
                      <strong>{ACCOUNT_ROLE_META[form.role].shortLabel}</strong> chỉ truy cập Cổng Cổ đông (Báo cáo Góp vốn, Dự án mới, Tài khoản của tôi), ẩn toàn bộ menu quản trị nội bộ và không xem được dữ liệu của cổ đông khác.
                    </p>
                    {form.role === 'shareholder' && (
                      <label className="flex items-start gap-2.5 pt-2 border-t border-[#B2E5E8] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(form.canManageSubShareholders)}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              canManageSubShareholders: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-[#0FA9B3] text-[#0FA9B3] focus:ring-[#0FA9B3]"
                        />
                        <span>
                          <strong className="text-[#0B8A93] block">
                            Được quản lý Cổ đông 1 & Cổ đông 2
                          </strong>
                          <span className="text-[11px] text-slate-600">
                            Chỉ Admin mới bật/tắt được. Cho phép thêm, sửa, khóa và quản lý các tài khoản Cổ đông 1 và Cổ đông 2 thuộc phạm vi được cấp.
                          </span>
                        </span>
                      </label>
                    )}
                    {form.role === 'shareholder_1' && (
                      <div className="space-y-2.5 pt-2 border-t border-[#B2E5E8]">
                        <Shareholder2ScheduleEditor
                          value={form.paybackSchedule ?? form.shareholder2Schedule}
                          onChange={(nextSchedule) =>
                            setForm((prev) => ({
                              ...prev,
                              paybackSchedule: nextSchedule,
                            }))
                          }
                        />
                        <label className="flex items-start gap-2.5 pt-2 border-t border-[#B2E5E8]/80 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(form.canManageShareholder2)}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                canManageShareholder2: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-[#0FA9B3] text-[#0FA9B3] focus:ring-[#0FA9B3]"
                          />
                          <span>
                            <strong className="text-[#0B8A93] block">
                              Được quản lý tài khoản Cổ đông 2
                            </strong>
                            <span className="text-[11px] text-slate-600">
                              Chỉ Admin mới bật/tắt được. Cho phép thêm, sửa, khóa, đổi mật khẩu và xóa các tài khoản Cổ đông 2 do người này quản lý.
                            </span>
                          </span>
                        </label>
                      </div>
                    )}
                    {form.role === 'shareholder_2' && (
                      <div className="pt-2 border-t border-[#B2E5E8]">
                        <div className="rounded-xl border border-dashed border-[#B2E5E8] bg-white/80 px-3 py-2.5 text-[11px] text-slate-500">
                          Tạm thời chưa cấu hình lãi và lộ trình hoàn vốn riêng cho <strong className="text-slate-700">Cổ đông 2</strong>. Phần này sẽ được thiết lập sau.
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!isNew && (isShareholderLockedRole || capitalSummary.items.length > 0) && (
                  <div className="rounded-xl border border-[#D9EFF1] bg-white px-3.5 py-3 space-y-2.5 text-xs min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Building2 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                        <span className="font-bold text-[#0F292E] truncate">
                          Vốn góp đã liên kết
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] font-semibold text-[11px] tabular-nums shrink-0">
                          {capitalSummary.buildingCount} tòa nhà
                        </span>
                      </div>
                      {capitalSummary.items.length > 0 && (
                        <div className="text-right tabular-nums shrink-0">
                          <span className="text-[11px] text-slate-500 mr-1">Tổng vốn góp:</span>
                          <span className="font-bold text-[#0B8A93]">
                            {formatVND(capitalSummary.totalContributedAmount)}
                          </span>
                        </div>
                      )}
                    </div>

                    {capitalSummary.items.length === 0 ? (
                      <p className="text-[11px] text-[#92400E] bg-[#FEF3C7]/60 border border-[#F59E0B]/35 rounded-lg px-2.5 py-2">
                        Chưa có khoản góp vốn nào khớp với tài khoản này.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#EEF6F7] border border-[#E6F0F1] rounded-lg overflow-hidden">
                        {capitalSummary.items.map((item) => {
                          const shortName = item.buildingName.replace('Zin Home — ', '');
                          const pctLabel = item.percentage.toLocaleString('vi-VN', {
                            minimumFractionDigits: item.percentage % 1 === 0 ? 0 : 1,
                            maximumFractionDigits: 2,
                          });
                          return (
                            <div
                              key={item.entryId}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#F8FCFC] min-w-0"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-semibold text-[#0F292E] truncate block">
                                  {shortName}
                                </span>
                                <span className="text-[10px] text-slate-500 tabular-nums">
                                  Tỷ lệ: {pctLabel}%
                                </span>
                              </div>
                              <span className="font-bold text-[#0F292E] tabular-nums shrink-0">
                                {formatVND(item.contributedAmount)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Building Access Scope (hidden for shareholder portal roles) */}
                {!isShareholderLockedRole && (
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
                )}
              </>
            )}
          </div>

          {/* Section 3: Granular Per-Menu & Action Permissions */}
          {!isTenantRole && !isShareholderLockedRole && (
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

const DUPLICATE_REASON_META: Record<
  DuplicateTenantReason,
  { label: string; className: string }
> = {
  phone: {
    label: 'Trùng SĐT',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  room: {
    label: 'Trùng phòng',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  username_suffix: {
    label: 'Hậu tố _2/_3',
    className: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]',
  },
  same_name: {
    label: 'Trùng tên',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function formatPhoneLast4(phone?: string): string {
  const key = normalizeTenantPhoneKey(phone);
  if (!key || key.length < 4) {
    const digits = (phone || '').replace(/\D+/g, '');
    if (digits.length >= 4) return `••••${digits.slice(-4)}`;
    return 'Chưa có SĐT';
  }
  return `••••${key.slice(-4)}`;
}

interface DuplicateTenantAccountsModalProps {
  groups: DuplicateTenantGroup[];
  totalDetectedCount: number;
  dismissedCount: number;
  primaryByGroupId: Record<string, string>;
  mergingGroupId: string | null;
  buildingNameMap: Map<string, string>;
  roomByIdMap: Map<string, { code: string; buildingId: string }>;
  onSelectPrimary: (groupId: string, accountId: string) => void;
  onDismissGroup: (groupId: string) => void;
  onRestoreDismissed: () => void;
  onMergeGroup: (group: DuplicateTenantGroup, primaryId: string) => void;
  onClose: () => void;
}

function DuplicateTenantAccountsModal({
  groups,
  totalDetectedCount,
  dismissedCount,
  primaryByGroupId,
  mergingGroupId,
  buildingNameMap,
  roomByIdMap,
  onSelectPrimary,
  onDismissGroup,
  onRestoreDismissed,
  onMergeGroup,
  onClose,
}: DuplicateTenantAccountsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mergingGroupId) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mergingGroupId, onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#0F292E]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
      onClick={() => {
        if (!mergingGroupId) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dup-tenant-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-2xl max-w-full rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8F4F5] flex items-start justify-between gap-3 shrink-0 bg-gradient-to-r from-[#F4FAFB] to-white">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-[#F59E0B] flex items-center justify-center shrink-0">
              <GitMerge className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="dup-tenant-modal-title"
                className="text-base font-bold text-[#0F292E] leading-snug"
              >
                Quét & Gộp tài khoản Người thuê trùng
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Phát hiện <strong className="text-[#0F292E] tabular-nums">{totalDetectedCount}</strong>{' '}
                nhóm nghi trùng (đã ẩn tài khoản Super Admin).
                {dismissedCount > 0 && (
                  <>
                    {' '}
                    · Đã bỏ qua <strong className="tabular-nums">{dismissedCount}</strong> nhóm.
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(mergingGroupId)}
            onClick={onClose}
            aria-label="Đóng"
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-3.5 flex-1 min-w-0">
          {groups.length === 0 ? (
            <div className="rounded-2xl border border-[#D9EFF1] bg-[#F4FAFB]/70 px-4 py-10 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
                <UserCheck className="w-6 h-6" />
              </div>
              <p className="text-sm sm:text-base font-bold text-[#0F292E]">
                {totalDetectedCount === 0
                  ? 'Không phát hiện tài khoản Người thuê bị trùng'
                  : 'Đã xử lý xong các nhóm đang hiển thị'}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                {totalDetectedCount === 0
                  ? 'Hệ thống cũng đã tự động chặn sinh hậu tố _2, _3 khi tạo hoặc đồng bộ hợp đồng phòng mới.'
                  : 'Bạn có thể mở lại các nhóm đã bấm Giữ nguyên nếu muốn kiểm tra lại.'}
              </p>
              {dismissedCount > 0 && (
                <button
                  type="button"
                  onClick={onRestoreDismissed}
                  className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] text-xs font-semibold text-[#0B8A93] transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Hiện lại {dismissedCount} nhóm đã bỏ qua</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2 flex items-start gap-2 text-xs text-amber-900 leading-relaxed min-w-0">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                <span className="min-w-0">
                  Hãy kiểm tra <strong>mã phòng</strong> và <strong>4 số cuối SĐT</strong> trước khi gộp. Nếu là 2 khách thật trùng tên, bấm <strong>Giữ nguyên</strong>.
                </span>
              </div>

              {groups.map((group, groupIdx) => {
                const selectedPrimaryId = group.accounts.some(
                  (a) => a.id === primaryByGroupId[group.id]
                )
                  ? primaryByGroupId[group.id]
                  : group.suggestedPrimaryId;
                const duplicateCount = group.accounts.length - 1;
                const isMergingThis = mergingGroupId === group.id;
                const isOnlySameName =
                  group.reasons.length === 1 && group.reasons[0] === 'same_name';

                return (
                  <div
                    key={group.id}
                    className={`rounded-2xl border p-3 sm:p-3.5 space-y-2.5 min-w-0 ${
                      isOnlySameName
                        ? 'border-slate-200 bg-slate-50/50'
                        : 'border-[#B2E5E8] bg-white'
                    }`}
                  >
                    {/* Group Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#0F292E]">
                          Nhóm #{groupIdx + 1}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          ({group.accounts.length} tài khoản)
                        </span>
                        {group.reasons.map((reason) => {
                          const meta = DUPLICATE_REASON_META[reason];
                          return (
                            <span
                              key={reason}
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${meta.className}`}
                            >
                              {meta.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Account Radio List */}
                    <div className="space-y-1.5 min-w-0">
                      {group.accounts.map((acc) => {
                        const isPrimary = acc.id === selectedPrimaryId;
                        const roomInfo = acc.linkedRoomId
                          ? roomByIdMap.get(acc.linkedRoomId)
                          : undefined;
                        const bName = acc.linkedBuildingId
                          ? buildingNameMap.get(acc.linkedBuildingId)
                          : roomInfo?.buildingId
                            ? buildingNameMap.get(roomInfo.buildingId)
                            : undefined;
                        const roomLabel = roomInfo
                          ? bName
                            ? `P.${roomInfo.code} · ${bName}`
                            : `P.${roomInfo.code}`
                          : bName || 'Chưa gắn phòng';
                        const phoneLast4 = formatPhoneLast4(acc.phone);

                        return (
                          <label
                            key={acc.id}
                            className={`flex items-start gap-2.5 rounded-xl border px-2.5 py-2 cursor-pointer transition-colors min-w-0 ${
                              isPrimary
                                ? 'border-[#0FA9B3] bg-[#E6F7F8]/55'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`dup_primary_${group.id}`}
                              checked={isPrimary}
                              disabled={Boolean(mergingGroupId)}
                              onChange={() => onSelectPrimary(group.id, acc.id)}
                              className="mt-1 h-4 w-4 text-[#0FA9B3] border-slate-300 focus:ring-[#0FA9B3] shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                  <span className="text-xs sm:text-sm font-semibold text-[#0F292E] break-words">
                                    {acc.fullName}
                                  </span>
                                  <span className="text-[11px] text-slate-500 font-mono break-all">
                                    @{acc.username}
                                  </span>
                                </div>
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 ${
                                    isPrimary
                                      ? 'bg-[#0FA9B3] text-white'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}
                                >
                                  {isPrimary ? 'Giữ lại (Chính)' : 'Sẽ gộp & xóa'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 min-w-0">
                                <span className="truncate max-w-full font-medium text-[#0B8A93]">
                                  {roomLabel}
                                </span>
                                <span className="tabular-nums font-medium">
                                  SĐT: {phoneLast4}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 font-medium ${
                                    acc.status === 'active'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      acc.status === 'active'
                                        ? 'bg-[#0FA9B3]'
                                        : 'bg-[#F59E0B]'
                                    }`}
                                  />
                                  {acc.status === 'active' ? 'Đang hoạt động' : 'Đang khóa'}
                                </span>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {/* Group Actions */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1 min-w-0">
                      <button
                        type="button"
                        disabled={Boolean(mergingGroupId)}
                        onClick={() => onDismissGroup(group.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        Giữ nguyên
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(mergingGroupId) || duplicateCount <= 0}
                        onClick={() => onMergeGroup(group, selectedPrimaryId)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-55"
                      >
                        <GitMerge className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isMergingThis
                            ? 'Đang gộp...'
                            : `Gộp & Xóa bản phụ (${duplicateCount})`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E8F4F5] bg-[#F9FCFD] flex flex-wrap items-center justify-between gap-2 shrink-0 pb-safe">
          <div className="min-w-0">
            {dismissedCount > 0 && groups.length > 0 && (
              <button
                type="button"
                onClick={onRestoreDismissed}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B8A93] hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Hiện lại {dismissedCount} nhóm đã bỏ qua</span>
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={Boolean(mergingGroupId)}
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-sm font-semibold text-slate-700 transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
