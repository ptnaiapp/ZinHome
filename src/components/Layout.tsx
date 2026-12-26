import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  CloudUpload,
  FileCheck2,
  FolderArchive,
  Home,
  LayoutGrid,
  ListChecks,
  LogOut,
  Megaphone,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Receipt,
  RefreshCw,
  Rocket,
  RotateCcw,
  Settings2,
  ShieldCheck,
  TableProperties,
  User,
  UserCircle2,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  ACCOUNT_ROLE_META,
  NavTab,
  canAccountManageShareholder2,
  isAdminOrSuperAdmin,
  isSeoRestrictedAccount,
  isShareholderRoleAccount,
  isTenantAccount,
} from '../types';
import { useStore } from '../context/StoreContext';
import { ZinHomeBrandMark, ZinHomeWhiteIcon } from './ZinHomeBrandMark';
import { UserAvatar } from './UserAvatar';
import { useConfirmAction } from './ConfirmDeleteModal';
import { PortalBottomNav } from './PortalBottomNav';
import { scanSystemTodos } from '../lib/todoScanner';

interface LayoutProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  onOpenQuickExcel?: () => void;
  children: React.ReactNode;
}

type SidebarGroupId =
  | 'overview_group'
  | 'operations'
  | 'assets_docs'
  | 'finance_seo'
  | 'system';

interface SidebarNavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface SidebarNavGroup {
  id: SidebarGroupId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: SidebarNavItem[];
}

const SIDEBAR_GROUPS: SidebarNavGroup[] = [
  {
    id: 'overview_group',
    label: 'Tổng quan',
    icon: Home,
    items: [
      { id: 'overview', label: 'Tổng quan', icon: Home },
      { id: 'todos', label: 'Việc cần làm', icon: ListChecks },
    ],
  },
  {
    id: 'operations',
    label: 'Vận hành',
    icon: LayoutGrid,
    items: [
      { id: 'rooms', label: 'Sơ đồ phòng', icon: LayoutGrid },
      { id: 'utility_closing', label: 'Chốt điện nước', icon: Zap },
      { id: 'tenants', label: 'Người thuê', icon: Users },
      { id: 'buildings', label: 'Quản lý Tòa nhà', icon: Building2 },
      { id: 'room_history', label: 'Lịch sử phòng', icon: CalendarRange },
    ],
  },
  {
    id: 'assets_docs',
    label: 'Tài sản & Hồ sơ',
    icon: Package,
    items: [
      { id: 'assets', label: 'Tài sản thiết bị', icon: Package },
      { id: 'maintenance_reports', label: 'Báo cáo sự cố', icon: Wrench },
      { id: 'residence', label: 'Tạm trú & Giấy tờ', icon: FileCheck2 },
      { id: 'documents', label: 'Lưu trữ hồ sơ', icon: FolderArchive },
    ],
  },
  {
    id: 'finance_seo',
    label: 'Tài chính & SEO',
    icon: Wallet,
    items: [
      { id: 'cashflow_report', label: 'Thu – Chi & Lãi/Lỗ', icon: Wallet },
      { id: 'shareholders', label: 'Cổ đông & Góp vốn', icon: PieChart },
      { id: 'seo_portal', label: 'Thông tin SEO', icon: Megaphone },
    ],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    icon: Settings2,
    items: [
      { id: 'accounts', label: 'Quản lý tài khoản', icon: ShieldCheck },
      { id: 'profile', label: 'Tài khoản của tôi', icon: UserCircle2 },
    ],
  },
];

const DEFAULT_OPEN_GROUPS: Record<SidebarGroupId, boolean> = {
  overview_group: true,
  operations: true,
  assets_docs: true,
  finance_seo: true,
  system: true,
};

function readStoredSidebarCollapsed(storageKey: string): boolean {
  try {
    return window.localStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

function readStoredSidebarGroups(storageKey: string): Record<SidebarGroupId, boolean> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { ...DEFAULT_OPEN_GROUPS };
    const parsed = JSON.parse(raw) as Partial<Record<SidebarGroupId, unknown>>;
    return {
      overview_group:
        typeof parsed.overview_group === 'boolean'
          ? parsed.overview_group
          : DEFAULT_OPEN_GROUPS.overview_group,
      operations:
        typeof parsed.operations === 'boolean'
          ? parsed.operations
          : DEFAULT_OPEN_GROUPS.operations,
      assets_docs:
        typeof parsed.assets_docs === 'boolean'
          ? parsed.assets_docs
          : DEFAULT_OPEN_GROUPS.assets_docs,
      finance_seo:
        typeof parsed.finance_seo === 'boolean'
          ? parsed.finance_seo
          : DEFAULT_OPEN_GROUPS.finance_seo,
      system:
        typeof parsed.system === 'boolean' ? parsed.system : DEFAULT_OPEN_GROUPS.system,
    };
  } catch {
    return { ...DEFAULT_OPEN_GROUPS };
  }
}

export function Layout({
  activeTab,
  onChangeTab,
  onOpenQuickExcel,
  children,
}: LayoutProps) {
  const {
    activeAccount,
    activePermissions,
    canAccessShareholders,
    buildings,
    rooms,
    invoices,
    residences,
    roomHistories,
    maintenanceReports,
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

  const { requestConfirm } = useConfirmAction();
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);

  const safeAccountStorageKey = useMemo(
    () => (activeAccount.id || activeAccount.username || 'default').replace(/[^a-zA-Z0-9_-]/g, '_'),
    [activeAccount.id, activeAccount.username]
  );
  const collapsedStorageKey = `zinhome_sidebar_collapsed_${safeAccountStorageKey}`;
  const groupsStorageKey = `zinhome_sidebar_groups_${safeAccountStorageKey}`;

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    readStoredSidebarCollapsed(collapsedStorageKey)
  );
  const [openGroups, setOpenGroups] = useState<Record<SidebarGroupId, boolean>>(() =>
    readStoredSidebarGroups(groupsStorageKey)
  );
  const [popoverGroup, setPopoverGroup] = useState<{
    id: SidebarGroupId;
    top: number;
    left: number;
  } | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const sidebarNavRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setSidebarCollapsed(readStoredSidebarCollapsed(collapsedStorageKey));
    setOpenGroups(readStoredSidebarGroups(groupsStorageKey));
    setPopoverGroup(null);
  }, [collapsedStorageKey, groupsStorageKey]);

  const setAndPersistSidebarCollapsed = (next: boolean) => {
    setSidebarCollapsed(next);
    if (!next) {
      setPopoverGroup(null);
    }
    try {
      window.localStorage.setItem(collapsedStorageKey, next ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleGroup = (groupId: SidebarGroupId) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        window.localStorage.setItem(groupsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!popoverGroup) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (sidebarNavRef.current?.contains(target)) return;
      setPopoverGroup(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverGroup(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverGroup]);

  const handleOpenGroupPopover = (
    groupId: SidebarGroupId,
    buttonEl: HTMLButtonElement
  ) => {
    if (popoverGroup?.id === groupId) {
      setPopoverGroup(null);
      return;
    }
    const rect = buttonEl.getBoundingClientRect();
    const maxTop = Math.max(12, window.innerHeight - 280);
    setPopoverGroup({
      id: groupId,
      top: Math.min(Math.max(12, rect.top), maxTop),
      left: rect.right + 10,
    });
  };

  const handleSelectNavItem = (tab: NavTab, expandIfCollapsed = false) => {
    setPopoverGroup(null);
    if (expandIfCollapsed && sidebarCollapsed) {
      setAndPersistSidebarCollapsed(false);
    }
    onChangeTab(tab);
  };

  const handleRequestLogout = () => {
    requestConfirm({
      title: 'Xác nhận đăng xuất',
      targetName: `${activeAccount.fullName} (@${activeAccount.username})`,
      tone: 'danger',
      changes: [
        {
          label: 'Phiên đăng nhập',
          from: 'Đang đăng nhập',
          to: 'Đăng xuất khỏi thiết bị này',
        },
      ],
      description: 'Bạn có chắc chắn muốn đăng xuất tài khoản khỏi thiết bị này không?',
      onConfirm: async () => {
        await logout();
      },
    });
  };

  const canViewTab = (id: NavTab): boolean => {
    switch (id) {
      case 'overview':
        return activePermissions.overview.view;
      case 'todos':
        return (
          isAdminOrSuperAdmin(activeAccount) ||
          activePermissions.rooms.view ||
          activePermissions.residence.view ||
          activePermissions.assets.view
        );
      case 'buildings':
        return activePermissions.buildings.view;
      case 'tenants':
        return activePermissions.rooms.view || activePermissions.residence.view;
      case 'rooms':
        return activePermissions.rooms.view;
      case 'utility_closing':
        return activePermissions.rooms.view;
      case 'room_history':
        return activePermissions.rooms.view;
      case 'maintenance_reports':
        return (
          isAdminOrSuperAdmin(activeAccount) ||
          activePermissions.rooms.view ||
          activePermissions.assets.view
        );
      case 'residence':
        return activePermissions.residence.view;
      case 'assets':
        return activePermissions.assets.view;
      case 'documents':
        return (
          isAdminOrSuperAdmin(activeAccount) ||
          (activePermissions.documents?.view ?? true)
        );
      case 'seo_portal':
        if (isTenantAccount(activeAccount)) return false;
        return (
          isAdminOrSuperAdmin(activeAccount) ||
          activeAccount.role === 'seo_leader' ||
          activeAccount.role === 'seo' ||
          activeAccount.role === 'viewer' ||
          (activePermissions.seo?.view ?? activeAccount.role !== 'accountant')
        );
      case 'cashflow_report':
        if (isTenantAccount(activeAccount)) return false;
        return (
          isAdminOrSuperAdmin(activeAccount) ||
          activePermissions.overview.viewProfitAndExpenses
        );
      case 'shareholders':
        return canAccessShareholders;
      case 'accounts':
        return isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage;
      case 'profile':
        return true;
      default:
        return false;
    }
  };

  const isTenantOnlyUser = isTenantAccount(activeAccount);
  const isShareholderOnlyUser =
    !isTenantOnlyUser && isShareholderRoleAccount(activeAccount);
  const canShareholderManage2 =
    isShareholderOnlyUser && canAccountManageShareholder2(activeAccount);
  const isSeoOnlyUser =
    !isTenantOnlyUser &&
    !isShareholderOnlyUser &&
    isSeoRestrictedAccount(activeAccount, activePermissions);
  const isMinimalPortalUser =
    isTenantOnlyUser || isShareholderOnlyUser || isSeoOnlyUser;

  const shareholderNavItems = useMemo(
    () =>
      canShareholderManage2
        ? [
            { id: 'shareholder_portal' as NavTab, label: 'Báo cáo Góp vốn', shortLabel: 'Góp vốn', icon: PieChart },
            { id: 'shareholder_projects' as NavTab, label: 'Dự án mới', shortLabel: 'Dự án', icon: Rocket },
            {
              id: 'shareholder_team' as NavTab,
              label: activeAccount.role === 'shareholder' ? 'QL Cổ đông 1 & 2' : 'QL Cổ đông 2',
              shortLabel: activeAccount.role === 'shareholder' ? 'Cổ đông' : 'Cổ đông 2',
              icon: Users,
            },
            { id: 'profile' as NavTab, label: 'Tài khoản', shortLabel: 'Tài khoản', icon: UserCircle2 },
          ]
        : [
            { id: 'shareholder_portal' as NavTab, label: 'Báo cáo Góp vốn', shortLabel: 'Góp vốn', icon: PieChart },
            { id: 'shareholder_projects' as NavTab, label: 'Dự án mới', shortLabel: 'Dự án mới', icon: Rocket },
            { id: 'profile' as NavTab, label: 'Tài khoản của tôi', shortLabel: 'Tài khoản', icon: UserCircle2 },
          ],
    [canShareholderManage2, activeAccount.role]
  );

  const pendingMaintenanceCount = useMemo(
    () =>
      isMinimalPortalUser
        ? 0
        : maintenanceReports.filter((r) => r.status === 'pending').length,
    [isMinimalPortalUser, maintenanceReports]
  );

  const totalTodoCount = useMemo(() => {
    if (isMinimalPortalUser) return 0;
    const isAdmin = isAdminOrSuperAdmin(activeAccount);
    return scanSystemTodos({
      buildings,
      rooms,
      invoices,
      residences,
      roomHistories,
      maintenanceReports,
      permissions: {
        maintenance: isAdmin || activePermissions.rooms.view || activePermissions.assets.view,
        utility: activePermissions.rooms.view,
        unpaid: activePermissions.rooms.view,
        documents: activePermissions.residence.view || activePermissions.rooms.view,
      },
    }).counts.all;
  }, [
    isMinimalPortalUser,
    activeAccount,
    activePermissions,
    buildings,
    rooms,
    invoices,
    residences,
    roomHistories,
    maintenanceReports,
  ]);

  const visibleSidebarGroups = useMemo(
    () =>
      isMinimalPortalUser
        ? []
        : SIDEBAR_GROUPS.map((group) => ({
            ...group,
            items: group.items.filter((item) => canViewTab(item.id)),
          })).filter((group) => group.items.length > 0),
    [isMinimalPortalUser, activePermissions, activeAccount, canAccessShareholders]
  );

  const activePopoverGroupData = useMemo(
    () =>
      popoverGroup
        ? visibleSidebarGroups.find((g) => g.id === popoverGroup.id) || null
        : null,
    [popoverGroup, visibleSidebarGroups]
  );

  const getGroupBadgeCount = (group: SidebarNavGroup): number => {
    if (group.items.some((i) => i.id === 'todos')) return totalTodoCount;
    if (group.items.some((i) => i.id === 'maintenance_reports')) return pendingMaintenanceCount;
    return 0;
  };

  // Ensure the group containing the active tab stays expanded when switching tabs
  useEffect(() => {
    if (isMinimalPortalUser) return;
    const owner = visibleSidebarGroups.find((g) => g.items.some((i) => i.id === activeTab));
    if (!owner) return;
    setOpenGroups((prev) => {
      if (prev[owner.id]) return prev;
      const next = { ...prev, [owner.id]: true };
      try {
        window.localStorage.setItem(groupsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, [activeTab, isMinimalPortalUser, groupsStorageKey, visibleSidebarGroups]);

  const roleMeta = ACCOUNT_ROLE_META[activeAccount.role];
  const isDrawerRouteActive =
    activeTab === 'rooms' ||
    activeTab === 'tenants' ||
    activeTab === 'buildings' ||
    activeTab === 'room_history' ||
    activeTab === 'maintenance_reports' ||
    activeTab === 'residence' ||
    activeTab === 'documents' ||
    activeTab === 'seo_portal' ||
    activeTab === 'shareholders' ||
    activeTab === 'accounts' ||
    activeTab === 'profile';

  const renderCloudBadge = (compact = false) => {
    if (cloudStatus === 'error') {
      if (compact) {
        return (
          <button
            type="button"
            onClick={retryCloudConnection}
            title="Mất kết nối Cloud Firestore · Bấm thử lại"
            aria-label="Mất kết nối Cloud Firestore · Bấm thử lại"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition-colors hover:bg-rose-100 shrink-0"
          >
            <CloudOff className="w-4 h-4 shrink-0" />
          </button>
        );
      }

      return (
        <button
          type="button"
          onClick={retryCloudConnection}
          className="w-full min-h-[38px] px-3 py-1.5 text-xs justify-center inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-semibold transition-colors hover:bg-rose-100"
        >
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Mất kết nối Cloud · Thử lại</span>
        </button>
      );
    }

    if (cloudStatus === 'connecting' || syncing || cloudStatus === 'syncing') {
      if (compact) {
        return (
          <div
            role="status"
            title="Đang đồng bộ Cloud Firestore..."
            aria-label="Đang đồng bộ Cloud Firestore..."
            className="relative min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-[#B2E5E8] bg-[#E6F7F8] text-[#0FA9B3] shrink-0"
          >
            <Cloud className="w-4 h-4 animate-pulse shrink-0" />
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-ping" />
          </div>
        );
      }

      return (
        <div className="w-full min-h-[38px] px-3 py-1.5 text-xs justify-center inline-flex items-center gap-1.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8] text-[#0B8A93] font-semibold">
          <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
          <span className="truncate">Đang đồng bộ Cloud...</span>
        </div>
      );
    }

    if (isCloudEmpty || cloudStatus === 'empty') {
      if (compact) {
        return (
          <div
            role="status"
            title="Cloud Firestore sẵn sàng (chưa có dữ liệu)"
            aria-label="Cloud Firestore sẵn sàng (chưa có dữ liệu)"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-[#F59E0B] shrink-0"
          >
            <CloudUpload className="w-4 h-4 shrink-0" />
          </div>
        );
      }

      return (
        <div className="w-full min-h-[38px] px-3 py-1.5 text-xs justify-center inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 font-semibold">
          <CloudUpload className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
          <span className="truncate">Cloud sẵn sàng (chưa có dữ liệu)</span>
        </div>
      );
    }

    if (compact) {
      return (
        <div
          role="status"
          title="Đã kết nối Cloud Firestore"
          aria-label="Đã kết nối Cloud Firestore"
          className="relative min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/80 text-[#0FA9B3] shrink-0"
        >
          <Cloud className="w-4 h-4 shrink-0" />
          <span className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 ring-1 ring-white" />
        </div>
      );
    }

    return (
      <div className="w-full min-h-[38px] px-3 py-1.5 text-xs justify-center inline-flex items-center gap-1.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/80 text-[#0B8A93] font-semibold">
        <Cloud className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
        <span className="truncate">Đã kết nối Cloud (Firebase)</span>
      </div>
    );
  };

  const handleNavigateFromDrawer = (tab: NavTab) => {
    setShowMobileDrawer(false);
    onChangeTab(tab);
  };

  const isOverviewTab = activeTab === 'overview';

  return (
    <div className={`min-h-screen max-w-full overflow-x-clip bg-[#F4FAFB] text-[#0F292E] flex flex-col ${isMinimalPortalUser ? '' : 'md:flex-row'}`}>
      {/* Desktop / Tablet Left Sidebar (hidden for SEO-locked & Tenant accounts) */}
      {!isMinimalPortalUser && (
        <aside
          className={`hidden md:flex shrink-0 flex-col bg-white border-r border-[#D9EFF1] sticky top-0 h-screen transition-all duration-200 ease-in-out ${
            sidebarCollapsed ? 'w-14' : 'md:w-64 lg:w-68'
          }`}
        >
          {/* Sidebar Header + Collapse/Expand Toggle */}
          {sidebarCollapsed ? (
            <div className="px-1.5 py-3 border-b border-[#D9EFF1] bg-gradient-to-br from-[#E6F7F8]/65 via-white to-white flex flex-col items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAndPersistSidebarCollapsed(false)}
                title="Mở rộng menu trái"
                aria-label="Mở rộng menu trái"
                className="w-9 h-9 rounded-xl bg-white border border-[#B2E5E8] shadow-[0_3px_10px_rgba(15,169,179,0.12)] flex items-center justify-center shrink-0 hover:bg-[#E6F7F8]/60 transition-colors"
              >
                <ZinHomeBrandMark className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={() => setAndPersistSidebarCollapsed(false)}
                title="Mở rộng menu trái"
                aria-label="Mở rộng menu trái"
                className="w-9 h-8 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#E6F7F8] hover:border-[#0FA9B3]/60 text-[#0B8A93] flex items-center justify-center transition-colors shrink-0"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="px-4 py-4 border-b border-[#D9EFF1] bg-gradient-to-br from-[#E6F7F8]/65 via-white to-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#B2E5E8] shadow-[0_4px_12px_rgba(15,169,179,0.12)] flex items-center justify-center shrink-0">
                  <ZinHomeBrandMark className="w-7 h-7" />
                </div>
                <div className="min-w-0">
                  <span className="block text-lg font-bold tracking-tight text-[#0F292E] whitespace-nowrap truncate">
                    Zin Home
                  </span>
                  <span className="block text-xs text-slate-500 truncate">
                    Quản lý BĐS cho thuê
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAndPersistSidebarCollapsed(true)}
                title="Thu gọn menu trái"
                aria-label="Thu gọn menu trái"
                className="w-8 h-8 rounded-lg border border-[#D9EFF1] bg-white/90 hover:bg-[#E6F7F8] hover:border-[#0FA9B3]/60 text-slate-500 hover:text-[#0B8A93] flex items-center justify-center transition-colors shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Sidebar Navigation Groups */}
          <nav
            ref={sidebarNavRef}
            className={`flex-1 overflow-y-auto overflow-x-hidden ${
              sidebarCollapsed ? 'px-1.5 py-3 space-y-2' : 'px-3 py-3.5 space-y-2.5'
            }`}
            aria-label="Điều hướng chính"
          >
            {visibleSidebarGroups.map((group) => {
              const GroupIcon = group.icon;
              const isGroupOpen = openGroups[group.id] ?? true;
              const groupHasActive = group.items.some((item) => item.id === activeTab);
              const groupBadge = getGroupBadgeCount(group);

              if (sidebarCollapsed) {
                const isPopoverOpen = popoverGroup?.id === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={(e) => handleOpenGroupPopover(group.id, e.currentTarget)}
                    title={group.label}
                    aria-label={group.label}
                    aria-expanded={isPopoverOpen}
                    aria-haspopup="menu"
                    className={`relative w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-all shrink-0 ${
                      groupHasActive
                        ? 'bg-[#0FA9B3] text-white shadow-[0_6px_16px_rgba(15,169,179,0.24)]'
                        : isPopoverOpen
                          ? 'bg-[#E6F7F8] text-[#0B8A93] border border-[#0FA9B3]/60'
                          : 'text-slate-500 hover:bg-[#E6F7F8]/80 hover:text-[#0B8A93]'
                    }`}
                  >
                    <GroupIcon className="w-5 h-5 shrink-0" />
                    {groupBadge > 0 && (
                      <span
                        className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold inline-flex items-center justify-center tabular-nums ring-2 ring-white ${
                          groupHasActive
                            ? 'bg-[#F59E0B] text-white'
                            : 'bg-[#F59E0B] text-white'
                        }`}
                      >
                        {groupBadge > 99 ? '99+' : groupBadge}
                      </span>
                    )}
                  </button>
                );
              }

              return (
                <div key={group.id} className="space-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isGroupOpen}
                    className={`w-full min-h-[28px] px-2.5 py-1 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                      groupHasActive && !isGroupOpen
                        ? 'bg-[#E6F7F8]/70 text-[#0B8A93]'
                        : 'text-slate-500 hover:bg-slate-50 hover:text-[#0F292E]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                          groupHasActive ? 'text-[#0B8A93]' : 'text-slate-500'
                        }`}
                      >
                        {group.label}
                      </span>
                      {groupHasActive && !isGroupOpen && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0FA9B3] shrink-0" />
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {!isGroupOpen && groupBadge > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F59E0B] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                          {groupBadge > 99 ? '99+' : groupBadge}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-150 ${
                          isGroupOpen ? 'rotate-0 text-slate-400' : '-rotate-90 text-slate-400'
                        }`}
                      />
                    </span>
                  </button>

                  {isGroupOpen && (
                    <div className="space-y-1 pl-0.5 min-w-0">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        const isOverview = item.id === 'overview';
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectNavItem(item.id, false)}
                            title={item.label}
                            aria-label={item.label}
                            className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-all whitespace-nowrap min-w-0 ${
                              active
                                ? isOverview
                                  ? 'bg-gradient-to-r from-[#0FA9B3] to-[#0B8A93] text-white font-bold shadow-[0_6px_18px_rgba(15,169,179,0.28)]'
                                  : 'bg-[#0FA9B3] text-white font-semibold shadow-[0_6px_16px_rgba(15,169,179,0.22)]'
                                : isOverview
                                  ? 'font-semibold text-[#0B8A93] bg-[#E6F7F8]/60 border border-[#B2E5E8]/70 hover:bg-[#E6F7F8]'
                                  : 'font-medium text-slate-600 hover:bg-[#E6F7F8]/70 hover:text-[#0B8A93]'
                            }`}
                          >
                            <Icon
                              className={`w-[18px] h-[18px] shrink-0 ${
                                active
                                  ? 'text-white'
                                  : isOverview
                                    ? 'text-[#0FA9B3]'
                                    : 'text-slate-400'
                              }`}
                            />
                            <span className="flex-1 text-left truncate min-w-0">{item.label}</span>
                            {item.id === 'todos' && totalTodoCount > 0 && (
                              <span
                                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums shrink-0 ${
                                  active ? 'bg-white text-[#0B8A93]' : 'bg-[#F59E0B] text-white'
                                }`}
                              >
                                {totalTodoCount > 99 ? '99+' : totalTodoCount}
                              </span>
                            )}
                            {item.id === 'maintenance_reports' && pendingMaintenanceCount > 0 && (
                              <span
                                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums shrink-0 ${
                                  active ? 'bg-white text-[#0B8A93]' : 'bg-[#F59E0B] text-white'
                                }`}
                              >
                                {pendingMaintenanceCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Sidebar Footer */}
          {sidebarCollapsed ? (
            <div className="p-1.5 border-t border-[#D9EFF1] flex flex-col items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectNavItem('profile', true)}
                title={`${activeAccount.fullName} · Tài khoản của tôi`}
                aria-label="Mở Tài khoản của tôi"
                className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-colors shrink-0 ${
                  activeTab === 'profile'
                    ? 'border-[#0FA9B3] ring-2 ring-[#0FA9B3]/25'
                    : 'border-[#D9EFF1] hover:border-[#0FA9B3]/60'
                }`}
              >
                <UserAvatar
                  avatarUrl={activeAccount.avatarUrl}
                  name={activeAccount.fullName}
                  sizeClass="w-8 h-8"
                  textClass="text-[11px]"
                  iconClass="w-4 h-4"
                  roundedClass="rounded-[10px]"
                />
              </button>
              {renderCloudBadge(true)}
              <button
                type="button"
                onClick={handleRequestLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="w-9 h-9 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 flex items-center justify-center transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4 shrink-0" />
              </button>
            </div>
          ) : (
            <div className="p-4 border-t border-[#D9EFF1] space-y-3 shrink-0">
              <div
                className={`rounded-xl bg-[#F4FAFB] border p-3 space-y-2.5 transition-colors ${
                  activeTab === 'profile' ? 'border-[#0FA9B3] bg-[#E6F7F8]/55' : 'border-[#D9EFF1]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectNavItem('profile', false)}
                  title="Mở Tài khoản của tôi"
                  className="w-full flex items-center gap-2.5 text-left rounded-lg -m-1 p-1 hover:bg-white/80 transition-colors group"
                >
                  <UserAvatar
                    avatarUrl={activeAccount.avatarUrl}
                    name={activeAccount.fullName}
                    sizeClass="w-9 h-9"
                    textClass="text-xs"
                    iconClass="w-4 h-4"
                    roundedClass="rounded-xl"
                    className="ring-1 ring-[#D9EFF1]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#0F292E] truncate group-hover:text-[#0B8A93] transition-colors">
                      {activeAccount.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {roleMeta.shortLabel} · @{activeAccount.username}
                    </p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0FA9B3] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={handleRequestLogout}
                  className="w-full min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-600 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Đăng xuất</span>
                </button>
              </div>

              <div className="space-y-2">
                {renderCloudBadge(false)}

                {isCloudEmpty && cloudStatus !== 'error' && !isMinimalPortalUser && (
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
                      onClick={() =>
                        requestConfirm({
                          title: 'Khôi phục dữ liệu mẫu',
                          targetName: 'Dữ liệu thử nghiệm cục bộ',
                          tone: 'amber',
                          changes: [
                            {
                              label: 'Trạng thái dữ liệu',
                              from: 'Dữ liệu hiện tại trên thiết bị',
                              to: 'Khôi phục bộ dữ liệu mẫu ban đầu',
                            },
                          ],
                          description:
                            'Các thay đổi cục bộ chưa đồng bộ sẽ được đặt lại về bộ dữ liệu mẫu Zin Home.',
                          onConfirm: () => {
                            resetTrialData();
                          },
                        })
                      }
                      className="w-full min-h-[36px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-[#0F292E] hover:bg-[#E6F7F8]/60 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Khôi phục dữ liệu mẫu</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Collapsed Sidebar Quick-Pick Group Popover */}
      {!isMinimalPortalUser && sidebarCollapsed && popoverGroup && activePopoverGroupData && (
        <div
          ref={popoverRef}
          role="menu"
          aria-label={`Chọn nhanh nhóm ${activePopoverGroupData.label}`}
          className="hidden md:flex fixed z-50 w-56 flex-col rounded-2xl bg-white border border-[#D9EFF1] shadow-[0_14px_38px_rgba(15,41,46,0.16)] p-2 space-y-1"
          style={{ top: popoverGroup.top, left: popoverGroup.left }}
        >
          <div className="px-2.5 py-1.5 border-b border-[#D9EFF1] flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B8A93] truncate">
              {activePopoverGroupData.label}
            </span>
            <button
              type="button"
              onClick={() => setAndPersistSidebarCollapsed(false)}
              title="Mở rộng menu trái"
              aria-label="Mở rộng menu trái"
              className="p-1 rounded-md text-slate-400 hover:text-[#0B8A93] hover:bg-[#E6F7F8] shrink-0"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
            </button>
          </div>
          {activePopoverGroupData.items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => handleSelectNavItem(item.id, true)}
                className={`w-full min-h-[38px] px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left text-[13px] transition-colors ${
                  active
                    ? 'bg-[#0FA9B3] text-white font-semibold'
                    : 'text-slate-700 font-medium hover:bg-[#E6F7F8] hover:text-[#0B8A93]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.id === 'todos' && totalTodoCount > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums shrink-0 ${
                      active ? 'bg-white text-[#0B8A93]' : 'bg-[#F59E0B] text-white'
                    }`}
                  >
                    {totalTodoCount > 99 ? '99+' : totalTodoCount}
                  </span>
                )}
                {item.id === 'maintenance_reports' && pendingMaintenanceCount > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums shrink-0 ${
                      active ? 'bg-white text-[#0B8A93]' : 'bg-[#F59E0B] text-white'
                    }`}
                  >
                    {pendingMaintenanceCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Minimal top header for Tenant-locked or SEO-locked accounts */}
      {isMinimalPortalUser ? (
        <>
          <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#D9EFF1] px-3.5 sm:px-6 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                onChangeTab(
                  isTenantOnlyUser
                    ? 'tenant_billing'
                    : isShareholderOnlyUser
                      ? 'shareholder_portal'
                      : 'seo_portal'
                )
              }
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-white border border-[#B2E5E8] shadow-xs flex items-center justify-center shrink-0">
                <ZinHomeBrandMark className="w-6 h-6" />
              </div>
              <span className="text-base font-bold tracking-tight text-[#0F292E] whitespace-nowrap truncate">
                Zin Home
              </span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!isTenantOnlyUser && !isShareholderOnlyUser && (
                <button
                  type="button"
                  onClick={() => onChangeTab(activeTab === 'profile' ? 'seo_portal' : 'profile')}
                  aria-label="Tài khoản của tôi"
                  title="Tài khoản của tôi"
                  className={`min-h-[36px] px-1.5 sm:px-2.5 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors shrink-0 ${
                    activeTab === 'profile'
                      ? 'border-[#0FA9B3] bg-[#E6F7F8] text-[#0B8A93]'
                      : 'border-[#D9EFF1] bg-[#F4FAFB] text-[#0F292E] hover:border-[#0FA9B3]/60'
                  }`}
                >
                  <UserAvatar
                    avatarUrl={activeAccount.avatarUrl}
                    name={activeAccount.fullName}
                    sizeClass="w-6 h-6"
                    textClass="text-[10px]"
                    iconClass="w-3.5 h-3.5"
                    roundedClass="rounded-lg"
                  />
                  <span className="hidden sm:inline max-w-[120px] truncate">
                    {activeAccount.fullName}
                  </span>
                </button>
              )}

              {renderCloudBadge(true)}

              <button
                type="button"
                onClick={handleRequestLogout}
                aria-label="Thoát"
                title="Thoát"
                className="min-h-[36px] px-2.5 sm:px-3 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Thoát</span>
              </button>
            </div>
          </header>

          {/* Desktop 3-tab horizontal navigation bar strictly for tenant accounts */}
          {isTenantOnlyUser && (
            <nav
              aria-label="Điều hướng khách thuê"
              className="hidden md:flex sticky top-14 z-20 bg-white/95 backdrop-blur-md border-b border-[#D9EFF1] justify-center px-4 py-2"
            >
              <div className="flex items-center gap-2 max-w-2xl w-full justify-center">
                {(
                  [
                    { id: 'tenant_billing' as NavTab, label: 'Tiền phòng', icon: Receipt },
                    { id: 'maintenance_reports' as NavTab, label: 'Bảo trì', icon: Wrench },
                    { id: 'profile' as NavTab, label: 'Tài khoản của tôi', icon: UserCircle2 },
                  ]
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeTab(item.id)}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0FA9B3] text-white font-semibold shadow-xs'
                          : 'text-slate-600 font-medium hover:bg-[#E6F7F8]/80 hover:text-[#0B8A93]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}

          {/* Desktop horizontal navigation bar strictly for Cổng Cổ đông */}
          {isShareholderOnlyUser && (
            <nav
              aria-label="Điều hướng Cổng Cổ đông"
              className="hidden md:flex sticky top-14 z-20 bg-white/95 backdrop-blur-md border-b border-[#D9EFF1] justify-center px-4 py-2"
            >
              <div className="flex items-center gap-2 max-w-3xl w-full justify-center">
                {shareholderNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeTab(item.id)}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0FA9B3] text-white font-semibold shadow-xs'
                          : 'text-slate-600 font-medium hover:bg-[#E6F7F8]/80 hover:text-[#0B8A93]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </>
      ) : (
        !isOverviewTab && (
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
              <button
                type="button"
                onClick={() => onChangeTab('profile')}
                aria-label="Tài khoản của tôi"
                title="Tài khoản của tôi"
                className={`min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center border transition-colors shrink-0 ${
                  activeTab === 'profile'
                    ? 'border-[#0FA9B3] ring-2 ring-[#0FA9B3]/25'
                    : 'border-[#D9EFF1] hover:border-[#0FA9B3]/60'
                }`}
              >
                <UserAvatar
                  avatarUrl={activeAccount.avatarUrl}
                  name={activeAccount.fullName}
                  sizeClass="w-8 h-8"
                  textClass="text-xs"
                  iconClass="w-4 h-4"
                  roundedClass="rounded-[10px]"
                />
              </button>

              {renderCloudBadge(true)}

              <button
                type="button"
                onClick={handleRequestLogout}
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="min-h-[36px] px-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Thoát</span>
              </button>
            </div>
          </header>
        )
      )}

      {/* Main Content Viewport */}
      <main className={`flex-1 min-w-0 max-w-full overflow-x-clip ${isShareholderOnlyUser ? 'pb-20 md:pb-12' : isMinimalPortalUser ? 'pb-28 md:pb-12' : 'pb-28 md:pb-10'}`}>
        <div
          className={
            isOverviewTab
              ? 'max-w-7xl w-full min-w-0 mx-auto px-0 pt-0 pb-5 md:px-6 lg:px-8 lg:py-7 space-y-5'
              : 'max-w-7xl w-full min-w-0 mx-auto px-3.5 py-5 sm:px-6 lg:px-8 lg:py-7 space-y-5'
          }
        >
          {/* Firestore Error Banner */}
          {cloudError && (
            <div className={isOverviewTab ? 'px-4 pt-4 md:px-0 md:pt-0' : ''}>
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
            </div>
          )}

          {/* Initial Empty Cloud Migration Banner */}
          {isCloudEmpty && cloudStatus !== 'error' && !isMinimalPortalUser && (
            <div className={isOverviewTab ? 'px-4 pt-4 md:px-0 md:pt-0' : ''}>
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
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-normal sm:whitespace-nowrap text-center"
                >
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>
                    {syncing ? 'Đang đồng bộ...' : 'Đồng bộ dữ liệu hiện tại lên Firebase'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {children}
        </div>
      </main>

      {/* Mobile Fixed 3-Slot Bottom Navigation strictly for tenant accounts */}
      {isTenantOnlyUser && (
        <PortalBottomNav<NavTab>
          ariaLabel="Thanh điều hướng khách thuê"
          mobileOnly
          scrollToTop
          activeId={activeTab}
          onSelect={onChangeTab}
          items={[
            { id: 'tenant_billing', label: 'Tiền phòng', icon: Receipt },
            { id: 'maintenance_reports', label: 'Bảo trì', icon: Wrench },
            { id: 'profile', label: 'Tài khoản của tôi', icon: UserCircle2 },
          ]}
        />
      )}

      {/* Mobile Fixed 3-Slot Bottom Navigation strictly for Cổng Cổ đông */}
      {isShareholderOnlyUser && (
        <nav
          aria-label="Thanh điều hướng Cổng Cổ đông"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_16px_rgba(15,41,46,0.06)] pb-safe"
        >
          <div className="grid grid-cols-3 items-end h-14 px-1">
            {/* Slot 1: Dự án mới */}
            <button
              type="button"
              onClick={() => {
                onChangeTab('shareholder_projects');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-current={activeTab === 'shareholder_projects' ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-14 min-w-0 px-1 transition-colors ${
                activeTab === 'shareholder_projects'
                  ? 'text-[#0FA9B3]'
                  : 'text-slate-500 hover:text-[#0B8A93]'
              }`}
            >
              <Building2
                className={`w-5 h-5 shrink-0 ${
                  activeTab === 'shareholder_projects' ? 'stroke-[2.15]' : 'stroke-[1.75]'
                }`}
              />
              <span
                className={`text-[11px] leading-none whitespace-nowrap truncate max-w-full ${
                  activeTab === 'shareholder_projects' ? 'font-bold' : 'font-medium'
                }`}
              >
                Dự án mới
              </span>
            </button>

            {/* Slot 2: Tổng quan (Compact borderless rounded-full #0FA9B3 center button) */}
            <div className="relative flex flex-col items-center justify-end h-14 pb-1 min-w-0 overflow-visible">
              <button
                type="button"
                onClick={() => {
                  onChangeTab('shareholder_portal');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-label="Tổng quan"
                aria-current={activeTab === 'shareholder_portal' ? 'page' : undefined}
                className="group flex flex-col items-center justify-end focus:outline-none min-w-0"
              >
                <span
                  className={`-mt-3 w-11 h-11 rounded-full bg-gradient-to-br from-[#14BCC6] via-[#0FA9B3] to-[#0B8A93] flex items-center justify-center transition-transform active:scale-95 ${
                    activeTab === 'shareholder_portal'
                      ? 'shadow-[0_6px_18px_rgba(15,169,179,0.42)] ring-2 ring-[#0FA9B3]/25'
                      : 'shadow-[0_4px_14px_rgba(15,169,179,0.3)]'
                  }`}
                >
                  <ZinHomeWhiteIcon className="w-5 h-5" />
                </span>
                <span className="text-[11px] leading-none mt-1 whitespace-nowrap font-bold text-[#0FA9B3]">
                  Tổng quan
                </span>
              </button>
            </div>

            {/* Slot 3: Tài khoản */}
            <button
              type="button"
              onClick={() => {
                onChangeTab('profile');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-14 min-w-0 px-1 transition-colors ${
                activeTab === 'profile'
                  ? 'text-[#0FA9B3]'
                  : 'text-slate-500 hover:text-[#0B8A93]'
              }`}
            >
              <User
                className={`w-5 h-5 shrink-0 ${
                  activeTab === 'profile' ? 'stroke-[2.15]' : 'stroke-[1.75]'
                }`}
              />
              <span
                className={`text-[11px] leading-none whitespace-nowrap truncate max-w-full ${
                  activeTab === 'profile' ? 'font-bold' : 'font-medium'
                }`}
              >
                Tài khoản
              </span>
            </button>
          </div>
        </nav>
      )}

      {/* Mobile Fixed 5-Slot Bottom Navigation with Protruding Center Tổng quan */}
      {!isMinimalPortalUser && (
        <nav
          aria-label="Thanh điều hướng di động"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D9EFF1] shadow-[0_-4px_20px_rgba(15,41,46,0.06)] pb-safe"
        >
        <div className="grid grid-cols-5 items-end h-16 px-1">
          {/* Slot 1: Chốt điện nước */}
          <button
            type="button"
            disabled={!canViewTab('utility_closing')}
            onClick={() => {
              setShowMobileDrawer(false);
              onChangeTab('utility_closing');
            }}
            className={`relative flex flex-col items-center justify-center gap-1 h-full min-h-[44px] min-w-0 px-0.5 transition-colors disabled:opacity-40 ${
              activeTab === 'utility_closing'
                ? 'text-[#0FA9B3]'
                : 'text-slate-500 hover:text-[#0B8A93]'
            }`}
          >
            <Zap
              className={`w-5 h-5 shrink-0 ${activeTab === 'utility_closing' ? 'stroke-[2.25]' : 'stroke-[1.8]'}`}
            />
            <span
              className={`text-[9.5px] sm:text-[10px] leading-tight whitespace-nowrap truncate max-w-full ${
                activeTab === 'utility_closing' ? 'font-bold' : 'font-medium'
              }`}
            >
              Chốt điện nước
            </span>
          </button>

          {/* Slot 2: Việc cần làm */}
          <button
            type="button"
            disabled={!canViewTab('todos')}
            onClick={() => {
              setShowMobileDrawer(false);
              onChangeTab('todos');
            }}
            className={`relative flex flex-col items-center justify-center gap-1 h-full min-h-[44px] min-w-0 px-0.5 transition-colors disabled:opacity-40 ${
              activeTab === 'todos'
                ? 'text-[#0FA9B3]'
                : 'text-slate-500 hover:text-[#0B8A93]'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <ListChecks
                className={`w-5 h-5 shrink-0 ${activeTab === 'todos' ? 'stroke-[2.25]' : 'stroke-[1.8]'}`}
              />
              {totalTodoCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#F59E0B] text-white text-[9px] font-bold inline-flex items-center justify-center tabular-nums ring-2 ring-white">
                  {totalTodoCount > 99 ? '99+' : totalTodoCount}
                </span>
              )}
            </span>
            <span
              className={`text-[9.5px] sm:text-[10px] leading-tight whitespace-nowrap truncate max-w-full ${
                activeTab === 'todos' ? 'font-bold' : 'font-medium'
              }`}
            >
              Việc cần làm
            </span>
          </button>

          {/* Slot 3: Tổng quan (Protruding center floating circle) */}
          <div className="relative flex flex-col items-center justify-end h-full pb-1.5">
            <button
              type="button"
              disabled={!canViewTab('overview')}
              onClick={() => {
                setShowMobileDrawer(false);
                onChangeTab('overview');
              }}
              aria-label="Tổng quan"
              className="group flex flex-col items-center justify-end focus:outline-none disabled:opacity-40"
            >
              <span
                className={`-mt-6 w-14 h-14 rounded-full bg-gradient-to-br from-[#14BCC6] via-[#0FA9B3] to-[#0B8A93] border-4 border-white flex items-center justify-center transition-transform active:scale-95 ${
                  activeTab === 'overview'
                    ? 'shadow-[0_8px_22px_rgba(15,169,179,0.45)] ring-2 ring-[#0FA9B3]/30'
                    : 'shadow-[0_6px_18px_rgba(15,169,179,0.32)]'
                }`}
              >
                <ZinHomeWhiteIcon className="w-7 h-7" />
              </span>
              <span
                className={`text-[10px] leading-none mt-1 whitespace-nowrap ${
                  activeTab === 'overview' ? 'font-bold text-[#0FA9B3]' : 'font-semibold text-slate-600'
                }`}
              >
                Tổng quan
              </span>
            </button>
          </div>

          {/* Slot 4: Tài sản */}
          <button
            type="button"
            disabled={!canViewTab('assets')}
            onClick={() => {
              setShowMobileDrawer(false);
              onChangeTab('assets');
            }}
            className={`relative flex flex-col items-center justify-center gap-1 h-full min-h-[44px] px-0.5 transition-colors disabled:opacity-40 ${
              activeTab === 'assets'
                ? 'text-[#0FA9B3]'
                : 'text-slate-500 hover:text-[#0B8A93]'
            }`}
          >
            <Package
              className={`w-5 h-5 ${activeTab === 'assets' ? 'stroke-[2.25]' : 'stroke-[1.8]'}`}
            />
            <span
              className={`text-[10px] leading-none whitespace-nowrap truncate max-w-full ${
                activeTab === 'assets' ? 'font-bold' : 'font-medium'
              }`}
            >
              Tài sản
            </span>
          </button>

          {/* Slot 5: Menu (Opens Bottom Sheet Drawer) */}
          <button
            type="button"
            onClick={() => setShowMobileDrawer(true)}
            aria-expanded={showMobileDrawer}
            className={`relative flex flex-col items-center justify-center gap-1 h-full min-h-[44px] px-0.5 transition-colors ${
              showMobileDrawer || isDrawerRouteActive
                ? 'text-[#0FA9B3]'
                : 'text-slate-500 hover:text-[#0B8A93]'
            }`}
          >
            <Menu
              className={`w-5 h-5 ${
                showMobileDrawer || isDrawerRouteActive ? 'stroke-[2.25]' : 'stroke-[1.8]'
              }`}
            />
            <span
              className={`text-[10px] leading-none whitespace-nowrap truncate max-w-full ${
                showMobileDrawer || isDrawerRouteActive ? 'font-bold' : 'font-medium'
              }`}
            >
              Menu
            </span>
          </button>
        </div>
      </nav>
      )}

      {/* Mobile Expanded Menu Drawer / Bottom Sheet */}
      {!isMinimalPortalUser && showMobileDrawer && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-end"
          onClick={() => setShowMobileDrawer(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu chức năng chuyên sâu"
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white rounded-t-3xl border-t border-[#D9EFF1] shadow-2xl max-h-[86vh] flex flex-col pb-safe"
          >
            {/* Grab Handle */}
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 mb-1 shrink-0" />

            {/* Sheet Header */}
            <div className="px-5 py-3 border-b border-[#D9EFF1] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleNavigateFromDrawer('profile')}
                className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-xl hover:bg-[#F4FAFB] p-1 -m-1 transition-colors"
              >
                <UserAvatar
                  avatarUrl={activeAccount.avatarUrl}
                  name={activeAccount.fullName}
                  sizeClass="w-10 h-10"
                  textClass="text-sm"
                  roundedClass="rounded-xl"
                  className="ring-1 ring-[#B2E5E8]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#0F292E] truncate">
                    {activeAccount.fullName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {roleMeta.shortLabel} · @{activeAccount.username}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setShowMobileDrawer(false)}
                aria-label="Đóng menu"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Deep Module Navigation List */}
            <div className="p-4 overflow-y-auto space-y-2.5">
              {canViewTab('rooms') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('rooms')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'rooms'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <LayoutGrid className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Sơ đồ phòng
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Xem trạng thái phòng, giá thuê, hợp đồng & thành viên
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('tenants') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('tenants')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'tenants'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Người thuê
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Danh sách khách thuê, số điện thoại & phương tiện
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('buildings') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('buildings')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'buildings'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Quản lý Tòa nhà
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Thêm/sửa tòa nhà, cấu hình điện/nước/xe & lọc Quận
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('assets') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('assets')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'assets'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Tài sản tòa nhà & Phòng
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Theo dõi thiết bị chung, nội thất và tài sản từng phòng
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('utility_closing') && (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenQuickExcel) {
                      setShowMobileDrawer(false);
                      onOpenQuickExcel();
                    } else {
                      handleNavigateFromDrawer('utility_closing');
                    }
                  }}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'utility_closing'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'border-[#B2E5E8] bg-[#E6F7F8]/60 hover:bg-[#E6F7F8]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                      <TableProperties className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Chốt điện nước (Bảng Excel)
                      </p>
                      <p className="text-xs text-[#0B8A93] truncate">
                        Nhập số mới trước số cũ sau & lưu đồng bộ Cloud
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                </button>
              )}

              {canViewTab('room_history') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('room_history')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'room_history'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0">
                      <CalendarRange className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Lịch sử phòng theo tháng
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Bảng tra cứu hóa đơn, khách thuê & bảo trì từng phòng
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('maintenance_reports') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('maintenance_reports')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'maintenance_reports'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Wrench className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Báo cáo sự cố & Bảo trì
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Tiếp nhận và phản hồi yêu cầu sửa chữa từ người thuê
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pendingMaintenanceCount > 0 && (
                      <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[#F59E0B] text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                        {pendingMaintenanceCount}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              )}

              {canViewTab('cashflow_report') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('cashflow_report')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'cashflow_report'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Thu – Chi & Lãi/Lỗ
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Tổng hợp theo tháng, tự động điện & liên thông bảo trì
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('residence') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('residence')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'residence'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <FileCheck2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Tạm trú & Giấy tờ
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Quản lý CCCD, khai báo tạm trú & hợp đồng thuê
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('documents') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('documents')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'documents'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <FolderArchive className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Lưu trữ hồ sơ
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Kho hợp đồng, CCCD, ảnh/video & tải xuống hàng loạt
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('seo_portal') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('seo_portal')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'seo_portal'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0">
                      <Megaphone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Thông tin SEO
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Nguồn hàng phòng trống, ảnh HD, hoa hồng & copy tin đăng SEO
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('shareholders') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('shareholders')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'shareholders'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#E6F7F8] to-amber-50 text-[#0B8A93] border border-[#F59E0B]/40 flex items-center justify-center shrink-0">
                      <PieChart className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Cổ đông & Góp vốn
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Vốn đầu tư, tỷ lệ góp vốn & chia lợi nhuận theo từng tòa nhà
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              {canViewTab('accounts') && (
                <button
                  type="button"
                  onClick={() => handleNavigateFromDrawer('accounts')}
                  className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    activeTab === 'accounts'
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        Quản lý tài khoản & Phân quyền
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        Cấp quyền nhân viên, quản lý & theo dõi phiên đăng nhập
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={() => handleNavigateFromDrawer('profile')}
                className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors ${
                  activeTab === 'profile'
                    ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                    : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-[#0F292E]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                    <UserCircle2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0F292E] truncate">
                      Tài khoản của tôi
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      Thông tin cá nhân, ảnh đại diện & đổi mật khẩu
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <div className="pt-2">{renderCloudBadge(false)}</div>
            </div>

            {/* Bottom Logout Action */}
            <div className="p-4 border-t border-[#D9EFF1] bg-[#F4FAFB]/70">
              <button
                type="button"
                onClick={() => {
                  setShowMobileDrawer(false);
                  handleRequestLogout();
                }}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightweight Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 ${isMinimalPortalUser ? 'md:bottom-24' : 'md:bottom-6'} right-4 left-4 md:left-auto md:w-auto z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#0F292E] border border-[#0FA9B3]/30 text-white text-sm font-medium shadow-lg`}
        >
          <CheckCircle2 className="w-4 h-4 text-[#F59E0B] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

    </div>
  );
}
