import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarClock,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  FileCheck2,
  Home,
  LayoutGrid,
  MapPin,
  Megaphone,
  MessageSquareText,
  Package,
  PieChart,
  Plus,
  Receipt,
  Trash2,
  TrendingUp,
  Trophy,
  UserCircle2,
  UserPlus,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ACCOUNT_ROLE_META,
  DEFAULT_MIN_REPORT_MONTH,
  EXPENSE_CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  NavTab,
  ROOM_STATUS_META,
  ResidenceRecord,
  Room,
  SeoAndVacantBuildingGroup,
  SeoAndVacantRoomEntry,
  buildTenantSeoRoomListingText,
  calculateRoomMonthlyTotal,
  createSafeId,
  formatDateDdMmYy,
  formatSeoVacantCountLabel,
  formatVND,
  getBuildingPeriodActivityInfo,
  getDaysUntil,
  getEffectiveBuildingDistrict,
  getEffectiveOccupants,
  getEffectiveRoomSeoCommission,
  getRoomSeoAvailability,
  getSeoAndVacantRooms,
  isAdminOrSuperAdmin,
  isBuildingActiveInPeriod,
  isSeoRestrictedAccount,
  normalizeHandoverDate,
} from '../types';
import { getLedgerMonthKey, getLedgerSourceType } from '../lib/cashflowLedger';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { ZinHomeBrandMark } from '../components/ZinHomeBrandMark';
import { UserAvatar } from '../components/UserAvatar';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { OverviewMaintenanceAlerts } from '../components/OverviewMaintenanceAlerts';

interface OverviewPageProps {
  onNavigate: (tab: NavTab) => void;
  onOpenResidence: (residenceId: string | null, roomId?: string) => void;
  onOpenRoom?: (roomId: string) => void;
  onOpenQuickExcel?: (buildingId?: string) => void;
  onOpenVehicles?: () => void;
  onOpenAddBuilding?: () => void;
}

type Top5Criterion = 'profit_desc' | 'profit_asc' | 'occ_desc' | 'occ_asc' | 'lease_asc';

interface ContractAlertItem {
  key: string;
  room: Room;
  buildingName: string;
  tenantDisplay: string;
  daysLeft: number | null;
  isOverdue: boolean;
  missingContractEnd: boolean;
  detailText: string;
}

interface ResidenceAlertItem {
  key: string;
  room: Room | null;
  residence: ResidenceRecord | null;
  roomId: string;
  roomCode: string;
  buildingName: string;
  tenantDisplay: string;
  missingItems: string[];
  isUrgent: boolean;
}

function addMonthsIso(baseStr: string, months: number): string {
  let base: Date;
  if (baseStr && /^\d{4}-\d{2}-\d{2}$/.test(baseStr)) {
    const [y, m, d] = baseStr.split('-').map(Number);
    base = new Date(y, m - 1, d);
  } else {
    base = new Date();
  }
  const target = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function OverviewPage({
  onNavigate,
  onOpenResidence,
  onOpenRoom,
  onOpenQuickExcel,
  onOpenAddBuilding,
}: OverviewPageProps) {
  const {
    buildings,
    rooms,
    expenses,
    residences,
    saveRoom,
    updateRoomBilling,
    addExpense,
    deleteExpense,
    saveResidence,
    completeResidenceAlert,
    renewRoomContract,
    updateRoomRenewalStatus,
    showToast,
    activePermissions,
    activeAccount,
    isSuperAdmin,
    canAccessShareholders,
    cloudStatus,
    isCloudEmpty,
    syncing,
    retryCloudConnection,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();

  const isRegularAdmin = activeAccount.role === 'admin' && !isSuperAdmin;
  const canViewFinance =
    isSuperAdmin || (!isRegularAdmin && activePermissions.overview.viewProfitAndExpenses);
  const canViewRevenueCard = canViewFinance;
  const canCalcBilling = activePermissions.rooms.calculateBilling;
  const canUpdatePayment = activePermissions.rooms.updatePayment;
  const canManageContracts = activePermissions.rooms.create || activePermissions.rooms.edit;
  const canEditRoom = activePermissions.rooms.edit;
  const canManageResidence =
    activePermissions.residence.create ||
    activePermissions.residence.edit ||
    activePermissions.rooms.edit;
  const canViewRooms = activePermissions.rooms.view;
  const canViewResidence = activePermissions.residence.view;
  const canViewBuildings = activePermissions.buildings.view;
  const canCreateBuilding = activePermissions.buildings.create;
  const canViewAssets = activePermissions.assets.view;
  const canViewSeoPortal =
    isAdminOrSuperAdmin(activeAccount) ||
    activeAccount.role === 'seo_leader' ||
    activeAccount.role === 'seo' ||
    activeAccount.role === 'viewer' ||
    (activePermissions.seo?.view ?? activeAccount.role !== 'accountant');

  const [scopePickerOpen, setScopePickerOpen] = useState(false);
  const [top5Criterion, setTop5Criterion] = useState<Top5Criterion>(
    canViewFinance ? 'profit_desc' : 'occ_desc'
  );

  const directoryRef = useRef<HTMLElement | null>(null);
  const actionCenterRef = useRef<HTMLElement | null>(null);
  const financeSectionRef = useRef<HTMLElement | null>(null);
  const vacantSliderRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Global Overview Scope states (always default to 'all' when opening Tổng quan)
  const [selectedDistrictFilter, setSelectedDistrictFilter] = useState<string>('all');
  const [selectedBuildingFilter, setSelectedBuildingFilter] = useState<string>('all');
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [copiedReminderId, setCopiedReminderId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Expense Modal state
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expBuildingId, setExpBuildingId] = useState<string>(buildings[0]?.id || '');
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('maintenance');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState('2026-12-12');

  // Quick Billing / Utility Meter Modal state (used by "+ Chốt điện nước" & "+ Tạo hóa đơn & Gửi Zalo")
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [billingModalFocus, setBillingModalFocus] = useState<'meters' | 'invoice'>('meters');
  const [billingRoomId, setBillingRoomId] = useState<string>('');
  const [bElecOld, setBElecOld] = useState('0');
  const [bElecNew, setBElecNew] = useState('0');
  const [bWaterOld, setBWaterOld] = useState('0');
  const [bWaterNew, setBWaterNew] = useState('0');
  const [bOccupants, setBOccupants] = useState('1');
  const [bServiceFee, setBServiceFee] = useState('0');
  const [bParkingFee, setBParkingFee] = useState('0');
  const [copiedModalInvoice, setCopiedModalInvoice] = useState(false);

  // New Tenant / Contract Modal state (used by "+ Thêm khách / Hợp đồng")
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [cRoomId, setCRoomId] = useState<string>('');
  const [cTenantName, setCTenantName] = useState('');
  const [cTenantPhone, setCTenantPhone] = useState('');
  const [cRentPrice, setCRentPrice] = useState('');
  const [cContractEnd, setCContractEnd] = useState('');
  const [cResidenceExpiry, setCResidenceExpiry] = useState('');
  const [cCccd, setCCccd] = useState('');

  // Quick Contract Renewal confirmation/action modal
  const [renewRoom, setRenewRoom] = useState<Room | null>(null);
  const [renewStartDate, setRenewStartDate] = useState('');
  const [renewDate, setRenewDate] = useState('');
  const [renewSubmitting, setRenewSubmitting] = useState(false);
  const [completingKey, setCompletingKey] = useState<string | null>(null);

  const buildingMap = useMemo(() => {
    const map = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => map.set(b.id, b));
    return map;
  }, [buildings]);

  const buildingsInSelectedDistrict = useMemo(() => {
    if (selectedDistrictFilter === 'all') return buildings;
    if (selectedDistrictFilter === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter(
      (b) => getEffectiveBuildingDistrict(b) === selectedDistrictFilter
    );
  }, [buildings, selectedDistrictFilter]);

  const scopedBuildingIds = useMemo(() => {
    if (selectedBuildingFilter !== 'all') {
      return new Set<string>([selectedBuildingFilter]);
    }
    if (selectedDistrictFilter !== 'all') {
      return new Set<string>(buildingsInSelectedDistrict.map((b) => b.id));
    }
    return null;
  }, [selectedBuildingFilter, selectedDistrictFilter, buildingsInSelectedDistrict]);

  const scopedBuildings = useMemo(
    () =>
      scopedBuildingIds
        ? buildings.filter((b) => scopedBuildingIds.has(b.id))
        : buildings,
    [buildings, scopedBuildingIds]
  );

  const scopedRooms = useMemo(
    () =>
      scopedBuildingIds
        ? rooms.filter((r) => scopedBuildingIds.has(r.buildingId))
        : rooms,
    [rooms, scopedBuildingIds]
  );

  const scopedExpenses = useMemo(
    () =>
      scopedBuildingIds
        ? expenses.filter((e) => scopedBuildingIds.has(e.buildingId))
        : expenses,
    [expenses, scopedBuildingIds]
  );

  const scopedResidences = useMemo(
    () =>
      scopedBuildingIds
        ? residences.filter((res) => scopedBuildingIds.has(res.buildingId))
        : residences,
    [residences, scopedBuildingIds]
  );

  const activeScopeSummary = useMemo(() => {
    if (selectedBuildingFilter !== 'all') {
      const b = buildingMap.get(selectedBuildingFilter);
      if (b) {
        const dist = getEffectiveBuildingDistrict(b);
        const shortName = b.name.replace('Zin Home — ', '');
        return dist ? `${dist} — ${shortName}` : shortName;
      }
    }
    if (selectedDistrictFilter !== 'all') {
      const distName =
        selectedDistrictFilter === '__unassigned__' ? 'Chưa gắn quận' : selectedDistrictFilter;
      return `${distName} (${buildingsInSelectedDistrict.length} tòa nhà)`;
    }
    return `Tất cả tòa nhà (${buildings.length})`;
  }, [
    selectedBuildingFilter,
    selectedDistrictFilter,
    buildingsInSelectedDistrict.length,
    buildings.length,
    buildingMap,
  ]);

  // Active operating period for Dashboard Admin KPIs & Top 5 ranking
  const activePeriod = useMemo(() => {
    const now = new Date();
    const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return cur >= DEFAULT_MIN_REPORT_MONTH ? cur : DEFAULT_MIN_REPORT_MONTH;
  }, []);

  // Helper: filter a building's expenses for the active operating period, honoring handoverDate
  // and preventing premature unoverridden auto master-rent docs from causing fake losses.
  const getActivePeriodExpensesForBuilding = useMemo(() => {
    return (b: (typeof buildings)[number], bRooms: Room[], allExp: Expense[]): Expense[] => {
      if (!isBuildingActiveInPeriod(b, activePeriod)) return [];
      const handoverDate = normalizeHandoverDate(b.handoverDate);
      const isHandoverMonth = Boolean(handoverDate && handoverDate.slice(0, 7) === activePeriod);
      const hasPaidRoom = bRooms.some((r) => r.isPaidThisMonth && (Number(r.paidAmount) || 0) > 0);
      const periodExps = allExp.filter((e) => {
        if (e.buildingId !== b.id) return false;
        const mk = getLedgerMonthKey(e);
        if (mk !== activePeriod) return false;
        if (isHandoverMonth && handoverDate && e.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(e.expenseDate)) {
          if (e.expenseDate < handoverDate && getLedgerSourceType(e) !== 'master_rent_auto') {
            return false;
          }
        }
        return true;
      });
      const hasRealNonAutoExpense = periodExps.some((e) => {
        const src = getLedgerSourceType(e);
        if (src === 'master_rent_auto') return Boolean(e.overrideRent);
        if (
          src === 'room_rent_auto' ||
          src === 'electricity_auto' ||
          src === 'service_fee_auto' ||
          src === 'parking_fee_auto' ||
          src === 'water_fee_auto'
        ) {
          return false;
        }
        return (Math.round(Number(e.amount) || 0) > 0);
      });
      const hasRealOperatingActivity = hasPaidRoom || hasRealNonAutoExpense;
      return periodExps.filter((e) => {
        const src = getLedgerSourceType(e);
        if (src === 'master_rent_auto' && !e.overrideRent && !hasRealOperatingActivity) {
          return false;
        }
        return true;
      });
    };
  }, [activePeriod]);

  // Tier 2 KPIs & Active calculations (gated by isBuildingActiveInPeriod(building, activePeriod))
  const stats = useMemo(() => {
    const activeBuildings = scopedBuildings.filter((b) =>
      isBuildingActiveInPeriod(b, activePeriod)
    );
    const activeBuildingIds = new Set(activeBuildings.map((b) => b.id));
    const activePeriodRooms = scopedRooms.filter((r) => activeBuildingIds.has(r.buildingId));

    const totalRooms = activePeriodRooms.length;
    const activeRooms = activePeriodRooms.filter(
      (r) => r.status === 'occupied' || r.status === 'expiring'
    );
    const occupiedCount = activeRooms.length;
    const vacantCount = activePeriodRooms.filter((r) => r.status === 'vacant').length;
    const occupancyRate = totalRooms > 0 ? Math.round((occupiedCount / totalRooms) * 100) : 0;

    const paidRooms = activePeriodRooms.filter((r) => r.isPaidThisMonth);
    const unpaidRooms = activeRooms.filter((r) => !r.isPaidThisMonth);

    const actualCollected = paidRooms.reduce((sum, r) => sum + (r.paidAmount || 0), 0);
    const unpaidExpected = unpaidRooms.reduce((sum, r) => {
      const bld = buildingMap.get(r.buildingId);
      return sum + calculateRoomMonthlyTotal(r, bld).total;
    }, 0);
    const expectedTotal = actualCollected + unpaidExpected;
    const collectionProgress =
      expectedTotal > 0 ? Math.min(100, Math.round((actualCollected / expectedTotal) * 100)) : 0;

    const activePeriodExpenses: Expense[] = [];
    for (const b of activeBuildings) {
      const bRooms = activePeriodRooms.filter((r) => r.buildingId === b.id);
      activePeriodExpenses.push(...getActivePeriodExpensesForBuilding(b, bRooms, scopedExpenses));
    }
    const totalExpense = activePeriodExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const netProfit = actualCollected - totalExpense;
    const inactiveBuildingsCount = Math.max(0, scopedBuildings.length - activeBuildings.length);

    return {
      totalRooms,
      occupiedCount,
      vacantCount,
      occupancyRate,
      paidCount: paidRooms.length,
      unpaidCount: unpaidRooms.length,
      actualCollected,
      expectedTotal,
      collectionProgress,
      totalExpense,
      netProfit,
      unpaidRooms,
      activeRooms,
      activePeriodExpenses,
      inactiveBuildingsCount,
    };
  }, [
    scopedBuildings,
    scopedRooms,
    scopedExpenses,
    buildingMap,
    activePeriod,
    getActivePeriodExpensesForBuilding,
  ]);

  // Per-building metrics for Top 5 căn nhà ranking across all permitted buildings (gated by handoverDate)
  const buildingMetrics = useMemo(() => {
    return buildings.map((b) => {
      const activityInfo = getBuildingPeriodActivityInfo(b, activePeriod);
      const isActiveInPeriod = isBuildingActiveInPeriod(b, activePeriod);
      const bRooms = rooms.filter((r) => r.buildingId === b.id);
      const totalRooms = isActiveInPeriod ? bRooms.length : 0;
      const occupiedCount = isActiveInPeriod
        ? bRooms.filter((r) => r.status === 'occupied' || r.status === 'expiring').length
        : 0;
      const vacantCount = isActiveInPeriod
        ? bRooms.filter((r) => r.status === 'vacant').length
        : 0;
      const occupancyRate =
        totalRooms > 0 ? Math.round((occupiedCount / totalRooms) * 100) : 0;
      const bActiveExpenses = isActiveInPeriod
        ? getActivePeriodExpensesForBuilding(b, bRooms, expenses)
        : [];
      const actualCollected = isActiveInPeriod
        ? bRooms
            .filter((r) => r.isPaidThisMonth)
            .reduce((sum, r) => sum + (r.paidAmount || 0), 0)
        : 0;
      const totalExpense = isActiveInPeriod
        ? bActiveExpenses.reduce((sum, e) => sum + (e.amount || 0), 0)
        : 0;
      const netProfit = isActiveInPeriod ? actualCollected - totalExpense : 0;
      const leaseDaysLeft = getDaysUntil(b.leaseEnd);

      return {
        building: b,
        shortName: b.name.replace('Zin Home — ', ''),
        district: getEffectiveBuildingDistrict(b),
        isActiveInPeriod,
        inactiveLabel: activityInfo.labelVi,
        rawRoomsCount: bRooms.length,
        totalRooms,
        occupiedCount,
        vacantCount,
        occupancyRate,
        actualCollected,
        totalExpense,
        netProfit,
        leaseDaysLeft,
      };
    });
  }, [buildings, rooms, expenses, activePeriod, getActivePeriodExpensesForBuilding]);

  const effectiveTop5Criterion: Top5Criterion =
    !canViewFinance &&
    (top5Criterion === 'profit_desc' || top5Criterion === 'profit_asc')
      ? 'occ_desc'
      : top5Criterion;

  const top5Buildings = useMemo(() => {
    const list = [...buildingMetrics];
    const activeFirst = (a: (typeof list)[number], b: (typeof list)[number]) =>
      Number(b.isActiveInPeriod) - Number(a.isActiveInPeriod);
    switch (effectiveTop5Criterion) {
      case 'profit_desc':
        list.sort((a, b) => activeFirst(a, b) || b.netProfit - a.netProfit || b.actualCollected - a.actualCollected);
        break;
      case 'profit_asc':
        list.sort((a, b) => activeFirst(a, b) || a.netProfit - b.netProfit || a.actualCollected - b.actualCollected);
        break;
      case 'occ_desc':
        list.sort((a, b) => activeFirst(a, b) || b.occupancyRate - a.occupancyRate || b.occupiedCount - a.occupiedCount);
        break;
      case 'occ_asc':
        list.sort((a, b) => activeFirst(a, b) || a.occupancyRate - b.occupancyRate || b.vacantCount - a.vacantCount);
        break;
      case 'lease_asc':
        list.sort((a, b) => {
          if (a.leaseDaysLeft !== null && b.leaseDaysLeft !== null) {
            return a.leaseDaysLeft - b.leaseDaysLeft;
          }
          if (a.leaseDaysLeft !== null) return -1;
          if (b.leaseDaysLeft !== null) return 1;
          return a.shortName.localeCompare(b.shortName, 'vi');
        });
        break;
    }
    return list.slice(0, 5);
  }, [buildingMetrics, effectiveTop5Criterion]);

  // Tier 3 Right Column: Comprehensive Real-Data Scan for Contracts & Residence/CCCD
  const operationalAlerts = useMemo(() => {
    const roomById = new Map<string, Room>();
    scopedRooms.forEach((r) => roomById.set(r.id, r));

    const formatTenantDisplay = (room: Room | null, fallbackName?: string) => {
      const members = room?.members || [];
      const primary =
        fallbackName?.trim() ||
        room?.tenantName?.trim() ||
        members.find((m) => m.isRepresentative)?.fullName ||
        members[0]?.fullName ||
        'Khách thuê';
      const extraCount = members.length > 1 ? ` (+${members.length - 1} thành viên)` : '';
      return `${primary}${extraCount}`;
    };

    const contractAlerts: ContractAlertItem[] = scopedRooms
      .filter((r) => {
        if (r.status === 'maintenance') return false;
        if (r.status === 'vacant') {
          const days = getDaysUntil(r.contractEnd || '');
          return days !== null && days >= 1 && days <= 30;
        }
        if (r.status === 'expiring') return true;
        if (!r.contractEnd?.trim()) return true;
        const days = getDaysUntil(r.contractEnd);
        return days !== null && days <= 30;
      })
      .map((r) => {
        const bld = buildingMap.get(r.buildingId);
        const buildingName = bld?.name.replace('Zin Home — ', '') || 'Zin Home';
        const daysLeft = getDaysUntil(r.contractEnd);
        const missingContractEnd = !r.contractEnd?.trim();
        const isOverdue = daysLeft !== null && daysLeft < 0;

        let detailText = 'Sắp hết hạn hợp đồng';
        if (missingContractEnd) {
          detailText = 'Chưa cập nhật ngày hết hạn hợp đồng';
        } else if (daysLeft !== null && daysLeft < 0) {
          detailText = `Quá hạn ${Math.abs(daysLeft)} ngày (${formatDateDDMMYY(r.contractEnd)})`;
        } else if (daysLeft === 0) {
          detailText = `Hết hạn hôm nay (${formatDateDDMMYY(r.contractEnd)})`;
        } else if (daysLeft !== null) {
          detailText = `Còn ${daysLeft} ngày (${formatDateDDMMYY(r.contractEnd)})`;
        }

        return {
          key: `contract_${r.id}`,
          room: r,
          buildingName,
          tenantDisplay: formatTenantDisplay(r),
          daysLeft,
          isOverdue,
          missingContractEnd,
          detailText,
        };
      })
      .sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
        if (a.daysLeft !== null) return -1;
        if (b.daysLeft !== null) return 1;
        return a.room.code.localeCompare(b.room.code, 'vi', { numeric: true });
      });

    const residenceAlerts: ResidenceAlertItem[] = [];
    const coveredRoomIds = new Set<string>();

    scopedResidences.forEach((res) => {
      const linkedRoom = roomById.get(res.roomId) || null;
      if (linkedRoom && (linkedRoom.status === 'vacant' || linkedRoom.status === 'maintenance')) {
        return;
      }
      if (res.roomId) {
        coveredRoomIds.add(res.roomId);
      }

      const bld = buildingMap.get(res.buildingId);
      const buildingName = bld?.name.replace('Zin Home — ', '') || 'Zin Home';
      const expiryDays = getDaysUntil(res.expiryDate);
      const missingItems: string[] = [];

      if (res.status === 'unregistered') {
        missingItems.push('Chưa đăng ký tạm trú');
      }

      if (res.status === 'expiring' || (expiryDays !== null && expiryDays <= 15)) {
        if (expiryDays !== null && expiryDays < 0) {
          missingItems.push(
            `Tạm trú quá hạn ${Math.abs(expiryDays)} ngày (${formatDateDDMMYY(res.expiryDate)})`
          );
        } else if (expiryDays === 0) {
          missingItems.push(`Tạm trú hết hạn hôm nay (${formatDateDDMMYY(res.expiryDate)})`);
        } else if (expiryDays !== null) {
          missingItems.push(
            `Tạm trú còn ${expiryDays} ngày (${formatDateDDMMYY(res.expiryDate)})`
          );
        } else {
          missingItems.push('Tạm trú sắp hết hạn');
        }
      }

      if (!res.profileCompleted) {
        if (!res.cccdNumber?.trim()) {
          missingItems.push('Thiếu số CCCD');
        }
        if (!res.cccdFrontRef && !res.cccdBackRef) {
          missingItems.push('Thiếu ảnh CCCD 2 mặt');
        } else if (!res.cccdFrontRef) {
          missingItems.push('Thiếu ảnh CCCD mặt trước');
        } else if (!res.cccdBackRef) {
          missingItems.push('Thiếu ảnh CCCD mặt sau');
        }
      }

      if (linkedRoom && !linkedRoom.contractStart?.trim()) {
        missingItems.push('Chưa cập nhật ngày nhận phòng');
      }

      if (missingItems.length > 0) {
        residenceAlerts.push({
          key: `res_${res.id}`,
          room: linkedRoom,
          residence: res,
          roomId: res.roomId,
          roomCode: linkedRoom?.code || res.roomCode,
          buildingName,
          tenantDisplay: formatTenantDisplay(linkedRoom, res.tenantName),
          missingItems,
          isUrgent:
            res.status === 'unregistered' ||
            (expiryDays !== null && expiryDays <= 7),
        });
      }
    });

    // Scan active rooms that do not yet have any ResidenceRecord
    scopedRooms.forEach((r) => {
      if (r.status === 'vacant' || r.status === 'maintenance') return;
      if (coveredRoomIds.has(r.id)) return;

      const bld = buildingMap.get(r.buildingId);
      const buildingName = bld?.name.replace('Zin Home — ', '') || 'Zin Home';
      const missingItems: string[] = ['Chưa đăng ký tạm trú', 'Thiếu thông tin CCCD'];
      if (!r.contractStart?.trim()) {
        missingItems.push('Chưa cập nhật ngày nhận phòng');
      }
      const resDays = getDaysUntil(r.residenceExpiry);
      if (resDays !== null && resDays <= 15) {
        missingItems.push(
          resDays < 0
            ? `Tạm trú quá hạn ${Math.abs(resDays)} ngày`
            : `Tạm trú còn ${resDays} ngày`
        );
      }

      residenceAlerts.push({
        key: `room_res_${r.id}`,
        room: r,
        residence: null,
        roomId: r.id,
        roomCode: r.code,
        buildingName,
        tenantDisplay: formatTenantDisplay(r),
        missingItems,
        isUrgent: true,
      });
    });

    residenceAlerts.sort((a, b) => {
      if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1;
      return a.roomCode.localeCompare(b.roomCode, 'vi', { numeric: true });
    });

    return { contractAlerts, residenceAlerts };
  }, [scopedRooms, scopedResidences, buildingMap]);

  const pendingActionCount =
    stats.unpaidRooms.length +
    operationalAlerts.contractAlerts.length +
    operationalAlerts.residenceAlerts.length;

  const roleMeta = ACCOUNT_ROLE_META[activeAccount.role];

  // Overdue days calculation relative to 5th of current month
  const overdueDays = useMemo(() => {
    const dayOfMonth = new Date().getDate();
    return dayOfMonth > 5 ? dayOfMonth - 5 : 0;
  }, []);

  // Tier 4 vacant & expiring-soon rooms — SINGLE SOURCE OF TRUTH shared with "Thông tin SEO"
  const vacantAndSeo = useMemo(
    () => getSeoAndVacantRooms(scopedBuildings, scopedRooms),
    [scopedBuildings, scopedRooms]
  );
  const vacantRooms = vacantAndSeo.allEntries;
  const vacantBuildingGroups = vacantAndSeo.groups;

  const scrollVacantSlider = (buildingId: string, direction: -1 | 1) => {
    const container = vacantSliderRefs.current[buildingId];
    if (!container) return;
    container.scrollBy({
      left: direction * Math.max(220, Math.round(container.clientWidth * 0.72)),
      behavior: 'smooth',
    });
  };

  const scrollToVacantRooms = () => {
    directoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Sync Billing Modal fields when changing selected room
  const selectBillingRoom = (rm: Room) => {
    setBillingRoomId(rm.id);
    setBElecOld(String(rm.elecOld));
    setBElecNew(String(rm.elecNew));
    setBWaterOld(String(rm.waterOld));
    setBWaterNew(String(rm.waterNew));
    setBOccupants(String(getEffectiveOccupants(rm)));
    setBServiceFee(String(rm.serviceFee));
    setBParkingFee(String(rm.parkingFee));
    setCopiedModalInvoice(false);
  };

  const openQuickBillingModal = (focus: 'meters' | 'invoice', targetRoom?: Room) => {
    const candidate =
      targetRoom ||
      stats.unpaidRooms[0] ||
      stats.activeRooms[0] ||
      rooms[0];
    if (!candidate) {
      showToast('Chưa có phòng nào để chốt điện nước');
      return;
    }
    setBillingModalFocus(focus);
    selectBillingRoom(candidate);
    setBillingModalOpen(true);
  };

  const selectedBillingRoom = useMemo(
    () => rooms.find((r) => r.id === billingRoomId) || null,
    [rooms, billingRoomId]
  );

  const selectedBillingBuilding = useMemo(
    () => (selectedBillingRoom ? buildingMap.get(selectedBillingRoom.buildingId) : undefined),
    [selectedBillingRoom, buildingMap]
  );

  const resolvedModalOccupants = useMemo(() => {
    if (!selectedBillingRoom) return 0;
    if (selectedBillingRoom.members && selectedBillingRoom.members.length > 0) {
      return selectedBillingRoom.members.length;
    }
    if (selectedBillingRoom.status === 'vacant' || selectedBillingRoom.status === 'maintenance') {
      return Math.max(0, Number(bOccupants) || 0);
    }
    return Math.max(1, Number(bOccupants) || 1);
  }, [selectedBillingRoom, bOccupants]);

  const modalBillingCalc = useMemo(() => {
    if (!selectedBillingRoom) {
      return {
        elecUsed: 0,
        elecCost: 0,
        waterUsed: 0,
        waterCost: 0,
        waterMode: 'meter' as const,
        waterUnitPrice: 22000,
        occupants: 1,
        total: 0,
      };
    }
    return calculateRoomMonthlyTotal(
      {
        ...selectedBillingRoom,
        occupants: resolvedModalOccupants,
        elecOld: Number(bElecOld) || 0,
        elecNew: Number(bElecNew) || 0,
        waterOld: Number(bWaterOld) || 0,
        waterNew: Number(bWaterNew) || 0,
        serviceFee: Number(bServiceFee) || 0,
        parkingFee: Number(bParkingFee) || 0,
      },
      selectedBillingBuilding
    );
  }, [
    selectedBillingRoom,
    selectedBillingBuilding,
    resolvedModalOccupants,
    bElecOld,
    bElecNew,
    bWaterOld,
    bWaterNew,
    bServiceFee,
    bParkingFee,
  ]);

  const buildZaloBillText = (room: Room, overrides?: {
    occupants?: number;
    elecOld: number;
    elecNew: number;
    waterOld: number;
    waterNew: number;
    serviceFee: number;
    parkingFee: number;
  }) => {
    const bld = buildingMap.get(room.buildingId);
    const merged = overrides ? { ...room, ...overrides } : room;
    const calc = calculateRoomMonthlyTotal(merged, bld);
    const elecPrice = bld?.defaultElecPrice ?? 3800;
    const waterLine =
      calc.waterMode === 'per_person'
        ? `3. Tiền nước (khoán): ${calc.occupants} người × ${formatVND(calc.waterUnitPrice)} = ${formatVND(calc.waterCost)}`
        : calc.waterMode === 'per_room'
          ? `3. Tiền nước (khoán tháng): ${formatVND(calc.waterCost)}`
          : `3. Tiền nước: ${merged.waterNew} - ${merged.waterOld} = ${calc.waterUsed} m³ × ${formatVND(calc.waterUnitPrice)} = ${formatVND(calc.waterCost)}`;

    return [
      `THÔNG BÁO TIỀN PHÒNG THÁNG 12 — ${room.code} (${bld?.name || 'Zin Home'})`,
      room.tenantName ? `Kính gửi anh/chị: ${room.tenantName}` : null,
      `--------------------------------`,
      `1. Tiền thuê phòng: ${formatVND(merged.rentPrice)}`,
      `2. Tiền điện: ${merged.elecNew} - ${merged.elecOld} = ${calc.elecUsed} kWh x ${formatVND(elecPrice)} = ${formatVND(calc.elecCost)}`,
      waterLine,
      `4. Phí sinh hoạt: ${formatVND(merged.serviceFee)}`,
      `5. Phí gửi xe: ${formatVND(merged.parkingFee)}`,
      `--------------------------------`,
      `TỔNG CỘNG THANH TOÁN: ${formatVND(calc.total)}`,
      `Vui lòng chuyển khoản thanh toán sớm giúp Zin Home. Xin cảm ơn!`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyUnpaidReminder = async (room: Room) => {
    try {
      await navigator.clipboard.writeText(buildZaloBillText(room));
      setCopiedReminderId(room.id);
      showToast(`Đã sao chép tin nhắn nhắc tiền ${room.code}`);
      setTimeout(() => {
        setCopiedReminderId((prev) => (prev === room.id ? null : prev));
      }, 2200);
    } catch {
      showToast('Không thể truy cập bộ nhớ tạm trên trình duyệt này');
    }
  };

  const handleQuickMarkPaid = (room: Room) => {
    const bld = buildingMap.get(room.buildingId);
    const calc = calculateRoomMonthlyTotal(room, bld);
    const shortBld = (bld?.name || '').replace('Zin Home — ', '');
    const currentLabel =
      room.paymentStatus === 'debt' ? 'Nợ / Chưa thu' : 'Chưa thu / Sắp tới kỳ';
    requestConfirm({
      title: 'Xác nhận đã thu tiền phòng',
      subtitle: shortBld || undefined,
      targetName: `Phòng ${room.code}${room.tenantName ? ` · ${room.tenantName}` : ''}`,
      tone: 'teal',
      changes: [
        {
          label: 'Trạng thái thu tiền tháng này',
          from: currentLabel,
          to: 'Đã thu',
        },
      ],
      description: (
        <span>
          Tổng số tiền ghi nhận đã thu:{' '}
          <strong className="text-[#0F292E] tabular-nums">{formatVND(calc.total)}</strong>. Cập nhật
          ngay lên Cloud Firestore?
        </span>
      ),
      onConfirm: async () => {
        await updateRoomBilling(room.id, {
          elecOld: room.elecOld,
          elecNew: room.elecNew,
          waterOld: room.waterOld,
          waterNew: room.waterNew,
          serviceFee: room.serviceFee,
          parkingFee: room.parkingFee,
          isPaidThisMonth: true,
          paidAmount: calc.total,
        });
      },
    });
  };

  const executeSaveQuickBilling = async (room: Room, markPaid: boolean) => {
    await updateRoomBilling(room.id, {
      occupants: resolvedModalOccupants,
      elecOld: Math.max(0, Number(bElecOld) || 0),
      elecNew: Math.max(0, Number(bElecNew) || 0),
      waterOld: Math.max(0, Number(bWaterOld) || 0),
      waterNew: Math.max(0, Number(bWaterNew) || 0),
      serviceFee: Math.max(0, Number(bServiceFee) || 0),
      parkingFee: Math.max(0, Number(bParkingFee) || 0),
      isPaidThisMonth: markPaid,
      paidAmount: markPaid ? modalBillingCalc.total : 0,
    });
    if (markPaid) {
      setBillingModalOpen(false);
    }
  };

  const handleSaveQuickBilling = async (markPaid: boolean) => {
    if (!selectedBillingRoom) return;
    if (markPaid && !selectedBillingRoom.isPaidThisMonth) {
      const target = selectedBillingRoom;
      const bld = buildingMap.get(target.buildingId);
      const shortBld = (bld?.name || '').replace('Zin Home — ', '');
      requestConfirm({
        title: 'Xác nhận đã thu tiền phòng',
        subtitle: shortBld || undefined,
        targetName: `Phòng ${target.code}${target.tenantName ? ` · ${target.tenantName}` : ''}`,
        tone: 'teal',
        changes: [
          {
            label: 'Trạng thái thu tiền tháng này',
            from: target.paymentStatus === 'debt' ? 'Nợ / Chưa thu' : 'Chưa thu',
            to: 'Đã thu',
          },
        ],
        description: (
          <span>
            Lưu chỉ số mới và ghi nhận đã thu{' '}
            <strong className="text-[#0F292E] tabular-nums">
              {formatVND(modalBillingCalc.total)}
            </strong>{' '}
            lên Cloud Firestore.
          </span>
        ),
        onConfirm: async () => {
          await executeSaveQuickBilling(target, true);
        },
      });
      return;
    }
    await executeSaveQuickBilling(selectedBillingRoom, markPaid);
  };

  const handleCopyModalInvoice = async () => {
    if (!selectedBillingRoom) return;
    const text = buildZaloBillText(selectedBillingRoom, {
      occupants: resolvedModalOccupants,
      elecOld: Math.max(0, Number(bElecOld) || 0),
      elecNew: Math.max(0, Number(bElecNew) || 0),
      waterOld: Math.max(0, Number(bWaterOld) || 0),
      waterNew: Math.max(0, Number(bWaterNew) || 0),
      serviceFee: Math.max(0, Number(bServiceFee) || 0),
      parkingFee: Math.max(0, Number(bParkingFee) || 0),
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedModalInvoice(true);
      showToast(`Đã sao chép hóa đơn Zalo phòng ${selectedBillingRoom.code}`);
      setTimeout(() => setCopiedModalInvoice(false), 2200);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const openNewContractModal = () => {
    const candidate = rooms.find((r) => r.status === 'vacant') || rooms[0];
    if (!candidate) {
      showToast('Vui lòng thêm tòa nhà và phòng trước khi tạo hợp đồng');
      return;
    }
    setCRoomId(candidate.id);
    setCTenantName('');
    setCTenantPhone('');
    setCRentPrice(String(candidate.rentPrice));
    setCContractEnd(addMonthsIso('', 12));
    setCResidenceExpiry(addMonthsIso('', 12));
    setCCccd('');
    setContractModalOpen(true);
  };

  const handleSubmitNewContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetRoom = rooms.find((r) => r.id === cRoomId);
    if (!targetRoom || !cTenantName.trim()) return;

    const todayIso = new Date().toISOString().slice(0, 10);
    await saveRoom(
      {
        ...targetRoom,
        status: 'occupied',
        tenantName: cTenantName.trim(),
        tenantPhone: cTenantPhone.trim(),
        rentPrice: Math.max(0, Number(cRentPrice) || targetRoom.rentPrice),
        contractStart: targetRoom.contractStart?.trim() || todayIso,
        contractEnd: cContractEnd,
        residenceExpiry: cResidenceExpiry,
      },
      false
    );

    const existingRes = residences.find((res) => res.roomId === targetRoom.id);
    await saveResidence(
      {
        id: existingRes?.id || createSafeId('res'),
        ownerId: '',
        buildingId: targetRoom.buildingId,
        roomId: targetRoom.id,
        roomCode: targetRoom.code,
        memberId: existingRes?.memberId,
        tenantName: cTenantName.trim(),
        cccdNumber: cCccd.trim(),
        phone: cTenantPhone.trim(),
        status: 'unregistered',
        registeredDate: '',
        expiryDate: cResidenceExpiry,
        cccdFrontRef: existingRes?.cccdFrontRef || '',
        cccdBackRef: existingRes?.cccdBackRef || '',
        contractRef: existingRes?.contractRef || '',
        contractRefs: existingRes?.contractRefs,
        note: 'Khách mới ký hợp đồng, cần hoàn tất khai báo tạm trú.',
      },
      !existingRes
    );

    setContractModalOpen(false);
    showToast(`Đã tạo hợp đồng thuê cho phòng ${targetRoom.code}`);
  };

  const handleCopyListing = async (
    group: SeoAndVacantBuildingGroup,
    entry: SeoAndVacantRoomEntry
  ) => {
    const listingText = buildTenantSeoRoomListingText(group, entry);

    try {
      await navigator.clipboard.writeText(listingText);
      setCopiedRoomId(entry.room.id);
      showToast(`Đã copy tin chuẩn SEO phòng ${entry.room.code} (đã ẩn hoa hồng)`);
      setTimeout(() => {
        setCopiedRoomId((prev) => (prev === entry.room.id ? null : prev));
      }, 2200);
    } catch {
      showToast('Không thể truy cập bộ nhớ tạm trên trình duyệt này');
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBuildingId = expBuildingId || buildings[0]?.id;
    if (!targetBuildingId || !expTitle.trim() || !expAmount) return;

    await addExpense({
      id: createSafeId('exp'),
      ownerId: '',
      buildingId: targetBuildingId,
      title: expTitle.trim(),
      category: expCategory,
      amount: Number(expAmount) || 0,
      expenseDate: expDate || '2026-12-12',
    });

    setExpTitle('');
    setExpAmount('');
  };

  const handleCompleteResidenceItem = (item: ResidenceAlertItem) => {
    if (completingKey) return;
    requestConfirm({
      title: 'Xác nhận hoàn thành tạm trú',
      subtitle: item.buildingName,
      targetName: `Phòng ${item.roomCode} · ${item.tenantDisplay}`,
      tone: 'teal',
      changes: [
        {
          label: 'Trạng thái hồ sơ tạm trú',
          from: item.missingItems.join(' · ') || 'Chưa hoàn tất',
          to: 'Đã đăng ký / Hoàn thành',
        },
      ],
      description:
        'Hồ sơ tạm trú của phòng sẽ được đánh dấu hoàn thành và ẩn khỏi danh sách cảnh báo thiếu giấy tờ.',
      onConfirm: async () => {
        setCompletingKey(item.key);
        try {
          await completeResidenceAlert({
            roomId: item.roomId,
            residenceId: item.residence?.id,
          });
        } finally {
          setCompletingKey((prev) => (prev === item.key ? null : prev));
        }
      },
    });
  };

  const handleOpenRenewContract = (room: Room) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    setRenewRoom(room);
    setRenewStartDate(room.contractStart?.trim() || todayIso);
    setRenewDate(
      room.contractEnd?.trim()
        ? addMonthsIso(room.contractEnd, 6)
        : addMonthsIso(todayIso, 12)
    );
  };

  const handleConfirmRenewContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewRoom || !renewDate || renewSubmitting) return;
    setRenewSubmitting(true);
    try {
      await renewRoomContract({
        roomId: renewRoom.id,
        contractStart: renewStartDate.trim() || undefined,
        contractEnd: renewDate,
      });
      setRenewRoom(null);
    } finally {
      setRenewSubmitting(false);
    }
  };

  const handleRequestMarkRoomVacant = (room: Room) => {
    const bld = buildingMap.get(room.buildingId);
    const shortBld = (bld?.name || '').replace('Zin Home — ', '');
    requestConfirm({
      title: `Xác nhận báo trống phòng ${room.code}`,
      subtitle: shortBld || undefined,
      targetName: `Phòng ${room.code}${room.tenantName ? ` · Khách ${room.tenantName}` : ''}`,
      tone: 'amber',
      changes: [
        {
          label: 'Trạng thái phòng',
          from: ROOM_STATUS_META[room.status].label,
          to: ROOM_STATUS_META.vacant.label,
        },
      ],
      description: (
        <>
          Phòng <strong>{room.code}</strong> (khách{' '}
          <strong className="text-[#0F292E]">{room.tenantName || 'hiện tại'}</strong>) sẽ chuyển
          sang trạng thái <strong>Phòng trống</strong>, xóa thông tin khách thuê hiện tại khỏi thẻ
          phòng và hiển thị ở danh sách sẵn sàng cho thuê.
        </>
      ),
      onConfirm: async () => {
        await saveRoom(
          {
            ...room,
            status: 'vacant',
            tenantName: '',
            tenantPhone: '',
            members: [],
            occupants: 0,
            vehicleCount: 0,
            parkingFee: 0,
            contractEnd: '',
            residenceExpiry: '',
            seoEnabled: true,
            seoUpdatedAt: new Date().toISOString(),
            renewalConfirmed: false,
            newTenantDeposited: false,
          },
          false
        );
        showToast(`Đã chuyển phòng ${room.code} sang Trống & mở lên Thông tin SEO`);
      },
    });
  };

  const unifiedQuickIconClass =
    'bg-[#F8FCFC] border-[#DCEEEF] text-[#0FA9B3] group-hover:bg-[#E6F7F8]/70 group-hover:border-[#0FA9B3]/45';

  const quickActions = [
    // Hàng 1: QL phòng, Chốt điện, Thu – Chi, Thông tin SEO, Tạm trú & CCCD
    {
      id: 'rooms',
      label: 'QL phòng',
      icon: LayoutGrid,
      onClick: () => {
        if (!canViewRooms) {
          showToast('Tài khoản chưa được cấp quyền xem Quản lý phòng');
          return;
        }
        onNavigate('rooms');
      },
    },
    {
      id: 'excel_billing',
      label: 'Chốt điện',
      icon: Zap,
      onClick: () => {
        if (!canViewRooms) {
          openQuickBillingModal('meters');
          return;
        }
        if (onOpenQuickExcel) {
          onOpenQuickExcel(
            selectedBuildingFilter !== 'all' ? selectedBuildingFilter : undefined
          );
        } else {
          openQuickBillingModal('meters');
        }
      },
    },
    {
      id: 'finance',
      label: 'Thu – Chi',
      icon: Wallet,
      onClick: () => {
        if (canViewFinance || isAdminOrSuperAdmin(activeAccount)) {
          onNavigate('cashflow_report');
        } else {
          showToast('Tài khoản chưa được cấp quyền xem Thu – Chi & Lãi/Lỗ.');
        }
      },
    },
    {
      id: 'seo_portal',
      label: 'Thông tin SEO',
      icon: Megaphone,
      onClick: () => {
        if (!canViewSeoPortal) {
          showToast('Tài khoản chưa được cấp quyền xem Thông tin SEO');
          return;
        }
        onNavigate('seo_portal');
      },
    },
    {
      id: 'residence',
      label: 'Tạm trú & CCCD',
      icon: FileCheck2,
      onClick: () => {
        if (!canViewResidence) {
          showToast('Tài khoản chưa được cấp quyền xem Tạm trú & Giấy tờ');
          return;
        }
        onNavigate('residence');
      },
    },
    // Hàng 2: Lịch sử phòng, Tòa nhà, Tài sản, Cổ đông, Tài khoản của tôi
    {
      id: 'room_history',
      label: 'Lịch sử phòng',
      icon: CalendarRange,
      onClick: () => {
        if (!canViewRooms) {
          showToast('Tài khoản chưa được cấp quyền xem Lịch sử phòng');
          return;
        }
        onNavigate('room_history');
      },
    },
    {
      id: 'buildings',
      label: 'Tòa nhà',
      icon: Building2,
      onClick: () => {
        if (canViewBuildings) {
          onNavigate('buildings');
        } else if (canCreateBuilding && onOpenAddBuilding) {
          onOpenAddBuilding();
        } else {
          showToast('Tài khoản chưa được cấp quyền xem Quản lý Tòa nhà');
        }
      },
    },
    {
      id: 'assets',
      label: 'Tài sản',
      icon: Package,
      onClick: () => {
        if (!canViewAssets) {
          showToast('Tài khoản chưa được cấp quyền xem Quản lý tài sản');
          return;
        }
        onNavigate('assets');
      },
    },
    {
      id: 'shareholders',
      label: 'Cổ đông',
      icon: PieChart,
      onClick: () => {
        if (!canAccessShareholders) {
          showToast('Tài khoản chưa được cấp quyền xem Cổ đông & Góp vốn');
          return;
        }
        onNavigate('shareholders');
      },
    },
    {
      id: 'my_profile',
      label: 'Tài khoản của tôi',
      icon: UserCircle2,
      onClick: () => onNavigate('profile'),
    },
  ];

  const scrollToActionCenter = () => {
    actionCenterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (isSeoRestrictedAccount(activeAccount, activePermissions)) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* HERO HEADER + FLOATING BUILDING / DISTRICT SELECTOR */}
      <div>
        <header className="relative overflow-hidden bg-gradient-to-br from-[#14BCC6] via-[#0FA9B3] to-[#0B8A93] text-white rounded-b-[28px] md:rounded-3xl px-4 pt-5 pb-12 sm:px-6 sm:pt-6 sm:pb-14 shadow-[0_12px_32px_-12px_rgba(15,169,179,0.45)]">
          {/* Decorative contour wave background matching LoginScreen */}
          <svg
            viewBox="0 0 1200 320"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
            fill="none"
            aria-hidden="true"
          >
            {[0, 14, 28, 42, 56, 70].map((offset, idx) => (
              <path
                key={offset}
                d={`M -60 ${240 + offset * 0.9} C 260 ${120 + offset * 0.7}, 580 ${
                  290 - offset * 0.6
                }, 920 ${150 + offset * 0.8} C 1080 ${90 + offset * 0.7}, 1180 60, 1280 ${
                  40 + offset * 0.6
                }`}
                stroke="white"
                strokeOpacity={0.35 - idx * 0.04}
                strokeWidth="1.4"
              />
            ))}
          </svg>

          <div className="relative z-10 flex items-center justify-between gap-2.5 sm:gap-3">
            {/* Left: Zin Home Logo + Greeting */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white shadow-[0_6px_18px_rgba(15,41,46,0.14)] flex items-center justify-center shrink-0">
                <ZinHomeBrandMark className="w-7 h-7 sm:w-8 sm:h-8" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-white/85 uppercase tracking-wider">
                    Zin Home
                  </span>
                  <span aria-hidden="true" className="text-white/50 text-xs">
                    ·
                  </span>
                  <span className="text-[11px] font-medium text-white/85 truncate">
                    {roleMeta.shortLabel}
                  </span>
                </div>
                <h1 className="text-base sm:text-xl font-bold tracking-tight text-white truncate">
                  Xin chào, {activeAccount.fullName}
                </h1>
              </div>
            </div>

            {/* Right: Cloud Status + Notification Bell */}
            <div className="flex items-center gap-2 shrink-0">
              {cloudStatus === 'error' ? (
                <button
                  type="button"
                  onClick={retryCloudConnection}
                  aria-label="Mất kết nối Cloud Firestore · Bấm để thử lại"
                  title="Mất kết nối Cloud Firestore · Bấm để thử lại"
                  className="min-h-[38px] min-w-[38px] rounded-full bg-rose-500/90 hover:bg-rose-600 text-white inline-flex items-center justify-center transition-colors"
                >
                  <CloudOff className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <div
                  role="status"
                  aria-label={
                    cloudStatus === 'connecting' || syncing
                      ? 'Đang đồng bộ Cloud Firestore'
                      : isCloudEmpty || cloudStatus === 'empty'
                        ? 'Cloud Firestore sẵn sàng (chưa có dữ liệu)'
                        : 'Đã kết nối Cloud Firestore'
                  }
                  title={
                    cloudStatus === 'connecting' || syncing
                      ? 'Đang đồng bộ Cloud Firestore'
                      : isCloudEmpty || cloudStatus === 'empty'
                        ? 'Cloud Firestore sẵn sàng (chưa có dữ liệu)'
                        : 'Đã kết nối Cloud Firestore'
                  }
                  className="relative min-h-[38px] min-w-[38px] rounded-full bg-white/15 border border-white/25 backdrop-blur-xs text-white inline-flex items-center justify-center"
                >
                  {cloudStatus === 'connecting' || syncing ? (
                    <>
                      <Cloud className="w-4 h-4 animate-pulse shrink-0" />
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F59E0B] animate-ping" />
                    </>
                  ) : isCloudEmpty || cloudStatus === 'empty' ? (
                    <CloudUpload className="w-4 h-4 text-[#FBBF24] shrink-0" />
                  ) : (
                    <>
                      <Cloud className="w-4 h-4 shrink-0" />
                      <span className="absolute bottom-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-1 ring-[#0FA9B3]" />
                    </>
                  )}
                </div>
              )}

              {/* Notification Bell (pending tasks count) */}
              <button
                type="button"
                onClick={scrollToActionCenter}
                aria-label={`Có ${pendingActionCount} việc cần xử lý ngay`}
                title="Xem việc cần xử lý ngay"
                className="relative min-h-[38px] min-w-[38px] rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white transition-colors"
              >
                <Bell className="w-4 h-4" />
                {pendingActionCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F59E0B] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#0FA9B3] tabular-nums">
                    {pendingActionCount > 99 ? '99+' : pendingActionCount}
                  </span>
                )}
              </button>

              {/* Profile Avatar Shortcut */}
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                aria-label="Tài khoản của tôi"
                title="Tài khoản của tôi"
                className="min-h-[38px] min-w-[38px] rounded-full ring-2 ring-white/45 hover:ring-white/85 flex items-center justify-center transition-all shrink-0"
              >
                <UserAvatar
                  avatarUrl={activeAccount.avatarUrl}
                  name={activeAccount.fullName}
                  sizeClass="w-9 h-9"
                  textClass="text-xs"
                  iconClass="w-4 h-4"
                  roundedClass="rounded-full"
                  fallbackClassName="bg-white/20 text-white"
                />
              </button>
            </div>
          </div>
        </header>

        {/* FLOATING BUILDING / DISTRICT QUICK SELECTOR BAR */}
        <div className="relative z-10 -mt-7 mx-4 md:mx-6">
          <div className="bg-white rounded-2xl border border-[#D9EFF1] shadow-[0_8px_24px_-6px_rgba(15,41,46,0.10)] p-3 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setScopePickerOpen((v) => !v)}
                className="flex items-center gap-3 text-left min-w-0 flex-1 group"
              >
                <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-slate-500">
                    Tòa nhà / Quận đang theo dõi
                  </p>
                  <p className="text-sm sm:text-[15px] font-bold text-[#0F292E] truncate group-hover:text-[#0FA9B3] transition-colors">
                    {activeScopeSummary}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] text-xs font-semibold text-[#0B8A93] shrink-0">
                  <span>{scopePickerOpen ? 'Thu gọn' : 'Đổi tòa'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      scopePickerOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {(selectedDistrictFilter !== 'all' || selectedBuildingFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDistrictFilter('all');
                    setSelectedBuildingFilter('all');
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold whitespace-nowrap self-start sm:self-auto shrink-0"
                >
                  Xem tất cả tòa nhà
                </button>
              )}
            </div>

            {scopePickerOpen && buildings.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <DistrictFilterBar
                  buildings={buildings}
                  selectedDistrict={selectedDistrictFilter}
                  onSelectDistrict={(d) => {
                    setSelectedDistrictFilter(d);
                    setSelectedBuildingFilter('all');
                  }}
                  compact
                />

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBuildingFilter('all');
                      setScopePickerOpen(false);
                    }}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      selectedBuildingFilter === 'all'
                        ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                        : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                    }`}
                  >
                    {selectedDistrictFilter === 'all'
                      ? `Tất cả tòa nhà (${buildings.length})`
                      : `Tất cả quận này (${buildingsInSelectedDistrict.length})`}
                  </button>
                  {buildingsInSelectedDistrict.map((b) => {
                    const active = selectedBuildingFilter === b.id;
                    const dist = getEffectiveBuildingDistrict(b);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBuildingFilter(b.id);
                          setScopePickerOpen(false);
                        }}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                            : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                        }`}
                      >
                        {dist ? `${dist} — ` : ''}
                        {b.name.replace('Zin Home — ', '')}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MAIN BODY CONTENT (padded cleanly on mobile below full-bleed header) */}
      <div className="px-4 md:px-0 space-y-6">
        {/* CHỨC NĂNG NHANH (lưới 5 cột × 2 hàng = đủ 10 chức năng, đồng bộ 1 hệ màu #0FA9B3) */}
        <section
          aria-label="Chức năng nhanh"
          className="zin-card max-w-full overflow-hidden px-3 py-3.5 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h2 className="text-base font-bold text-[#0F292E] truncate">Chức năng nhanh</h2>
            {canManageContracts && (
              <button
                type="button"
                onClick={openNewContractModal}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Khách mới</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 min-w-0">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="group min-w-0 flex flex-col items-center text-center gap-1.5 px-0.5 py-1.5 sm:p-2 rounded-xl hover:bg-[#F4FAFB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
                >
                  <span
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 transition-all group-hover:-translate-y-0.5 group-active:scale-95 ${unifiedQuickIconClass}`}
                  >
                    <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5" strokeWidth={1.75} />
                  </span>
                  <span className="text-[10.5px] sm:text-xs font-semibold text-[#0F292E] leading-tight line-clamp-2 max-w-full break-words">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* TẦNG 2: Hàng thẻ chỉ số KPI (2 cặp trên 2 hàng cho cả Mobile & Desktop) */}
        <section
          ref={financeSectionRef}
          aria-label="Thống kê tổng quan"
          className="grid grid-cols-2 gap-3 sm:gap-4"
        >
          {/* Thẻ 1 - Tỷ lệ lấp phòng */}
          <button
            type="button"
            onClick={scrollToVacantRooms}
            className="zin-card p-3.5 sm:p-5 text-left flex flex-col justify-between gap-3 hover:border-[#0FA9B3]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs sm:text-sm font-medium text-slate-500 leading-snug">
                Tỷ lệ lấp phòng
              </span>
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#E6F7F8] border border-[#0FA9B3]/15 text-[#0FA9B3] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" strokeWidth={1.75} />
              </div>
            </div>
            <div className="w-full min-w-0">
              <p className="text-xl sm:text-[26px] font-bold text-[#0F292E] tabular-nums tracking-tight">
                {stats.occupancyRate}%
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums leading-snug">
                {stats.occupiedCount}/{stats.totalRooms} phòng ·{' '}
                <span className="font-semibold text-[#0FA9B3]">
                  Trống {stats.vacantCount}
                </span>
                {stats.inactiveBuildingsCount > 0 && (
                  <span className="text-amber-700"> · {stats.inactiveBuildingsCount} tòa chưa tới kỳ</span>
                )}
              </p>
            </div>
          </button>

          {/* Thẻ 2 - Thực thu tháng này (ẩn số tiền VNĐ nếu không có quyền xem tài chính) */}
          {canViewRevenueCard ? (
            <div className="zin-card p-3.5 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-slate-500 leading-snug">
                  Thực thu tháng này
                </span>
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#E6F7F8] border border-[#0FA9B3]/15 text-[#0FA9B3] flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-baseline gap-1 flex-wrap">
                  <p className="text-base sm:text-[26px] font-bold text-[#0F292E] tabular-nums tracking-tight break-words">
                    {formatVND(stats.actualCollected)}
                  </p>
                  <span className="hidden sm:inline text-xs text-slate-400 tabular-nums">
                    / {formatVND(stats.expectedTotal)}
                  </span>
                </div>

                <div className="w-full h-1.5 sm:h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0FA9B3] transition-all duration-300"
                    style={{ width: `${stats.collectionProgress}%` }}
                  />
                </div>

                <p className="text-[11px] sm:text-xs text-slate-500 tabular-nums flex items-center justify-between gap-1.5">
                  <span className="truncate">
                    {stats.unpaidCount > 0 ? (
                      <>
                        <span className="font-semibold text-amber-700">
                          {stats.unpaidCount} phòng chưa đóng
                        </span>
                      </>
                    ) : (
                      <span className="font-semibold text-[#0FA9B3]">Thu đủ 100%</span>
                    )}
                  </span>
                  <span className="font-semibold text-slate-700 shrink-0">
                    {stats.collectionProgress}%
                  </span>
                </p>
              </div>
            </div>
          ) : (
            (() => {
              const roomTotalForBilling = stats.paidCount + stats.unpaidCount;
              const roomProgress =
                roomTotalForBilling > 0
                  ? Math.min(100, Math.round((stats.paidCount / roomTotalForBilling) * 100))
                  : 0;
              return (
                <div className="zin-card p-3.5 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-medium text-slate-500 leading-snug">
                      Tiến độ đóng tiền
                    </span>
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#E6F7F8] border border-[#0FA9B3]/15 text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-xl sm:text-[26px] font-bold text-[#0F292E] tabular-nums tracking-tight">
                      {stats.paidCount}/{roomTotalForBilling} phòng
                    </p>
                    <div className="w-full h-1.5 sm:h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0FA9B3] transition-all duration-300"
                        style={{ width: `${roomProgress}%` }}
                      />
                    </div>
                    <p className="text-[11px] sm:text-xs text-slate-500 tabular-nums flex items-center justify-between gap-1.5">
                      <span className="truncate">
                        {stats.unpaidCount > 0 ? (
                          <span className="font-semibold text-amber-700">
                            {stats.unpaidCount} phòng chưa đóng
                          </span>
                        ) : (
                          <span className="font-semibold text-[#0FA9B3]">Đã đóng đủ</span>
                        )}
                      </span>
                      <span className="font-semibold text-slate-700 shrink-0">{roomProgress}%</span>
                    </p>
                  </div>
                </div>
              );
            })()
          )}

          {/* Thẻ 3 - Tổng chi phí tháng (chỉ hiện nếu có quyền xem tài chính) */}
          {canViewFinance && (
            <button
              type="button"
              onClick={() => {
                setExpBuildingId(
                  selectedBuildingFilter !== 'all'
                    ? selectedBuildingFilter
                    : buildings[0]?.id || ''
                );
                setShowExpenseModal(true);
              }}
              className="zin-card p-3.5 sm:p-5 text-left flex flex-col justify-between gap-3 hover:border-[#0FA9B3]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs sm:text-sm font-medium text-slate-500 leading-snug">
                  Tổng chi phí tháng
                </span>
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/25 text-[#F59E0B] flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="w-full min-w-0">
                <p className="text-base sm:text-[26px] font-bold text-[#0F292E] tabular-nums tracking-tight break-words">
                  {formatVND(stats.totalExpense)}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums leading-snug">
                  {stats.activePeriodExpenses.length} khoản chi · Bấm để xem
                </p>
              </div>
            </button>
          )}

          {/* Thẻ 4 - Lợi nhuận tạm tính (chỉ hiện nếu có quyền xem tài chính) */}
          {canViewFinance && (
            <div className="zin-card p-3.5 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-medium text-slate-500 leading-snug">
                  Lợi nhuận tạm tính
                </span>
                <div
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                    stats.netProfit >= 0
                      ? 'bg-[#E6F7F8] border-[#0FA9B3]/15 text-[#0FA9B3]'
                      : 'bg-[#FFFBEB] border-[#F59E0B]/25 text-[#F59E0B]'
                  }`}
                >
                  <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="min-w-0">
                <p
                  className={`text-base sm:text-[26px] font-bold tabular-nums tracking-tight break-words ${
                    stats.netProfit >= 0 ? 'text-[#0FA9B3]' : 'text-rose-600'
                  }`}
                >
                  {formatVND(stats.netProfit)}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1 leading-snug">
                  {stats.netProfit >= 0
                    ? 'Thực thu trừ tổng chi phí'
                    : 'Chi phí vượt thực thu'}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* TOP 5 CĂN NHÀ (Xếp hạng theo tiêu chí vận hành & tài chính) */}
        {buildings.length > 0 && (
          <section aria-label="Top 5 căn nhà" className="zin-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 text-[#F59E0B] flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#0F292E]">Top 5 căn nhà</h2>
                  <p className="text-xs text-slate-500">
                    Xếp hạng hiệu suất vận hành theo tiêu chí (chạm để lọc nhanh)
                  </p>
                </div>
              </div>
              {canViewBuildings && (
                <button
                  type="button"
                  onClick={() => onNavigate('buildings')}
                  className="min-h-[34px] px-3 py-1 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-xs font-semibold text-[#0B8A93] inline-flex items-center gap-1 self-start sm:self-auto shrink-0 transition-colors"
                >
                  <span>Quản lý tòa nhà</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 5 Ranking Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  ...(canViewFinance
                    ? ([
                        { id: 'profit_desc', label: 'Lợi nhuận cao nhất' },
                        { id: 'profit_asc', label: 'Lợi nhuận thấp nhất' },
                      ] as const)
                    : []),
                  { id: 'occ_desc', label: 'Lấp phòng cao nhất' },
                  { id: 'occ_asc', label: 'Lấp phòng thấp nhất' },
                  { id: 'lease_asc', label: 'Sắp hết hạn hợp đồng' },
                ] as const
              ).map((tab) => {
                const active = effectiveTop5Criterion === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTop5Criterion(tab.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                        : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Top 5 Rows */}
            <div className="divide-y divide-slate-100 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/40 overflow-hidden">
              {top5Buildings.map((item, idx) => {
                const isScoped = selectedBuildingFilter === item.building.id;
                const rank = idx + 1;
                const isLeaseTab = effectiveTop5Criterion === 'lease_asc';
                const isOccTab =
                  effectiveTop5Criterion === 'occ_desc' ||
                  effectiveTop5Criterion === 'occ_asc';

                let leaseBadgeText = 'Chưa có ngày hết hạn';
                let leaseBadgeClass = 'bg-slate-100 text-slate-600 border-slate-200';
                if (item.leaseDaysLeft !== null) {
                  if (item.leaseDaysLeft < 0) {
                    leaseBadgeText = `Quá hạn ${Math.abs(item.leaseDaysLeft)} ngày`;
                    leaseBadgeClass = 'bg-rose-50 text-rose-700 border-rose-200';
                  } else if (item.leaseDaysLeft === 0) {
                    leaseBadgeText = 'Hết hạn hôm nay';
                    leaseBadgeClass = 'bg-rose-50 text-rose-700 border-rose-200';
                  } else if (item.leaseDaysLeft <= 30) {
                    leaseBadgeText = `Còn ${item.leaseDaysLeft} ngày`;
                    leaseBadgeClass = 'bg-rose-50 text-rose-700 border-rose-200';
                  } else if (item.leaseDaysLeft <= 60) {
                    leaseBadgeText = `Còn ${item.leaseDaysLeft} ngày`;
                    leaseBadgeClass = 'bg-amber-50 text-amber-800 border-amber-200';
                  } else {
                    leaseBadgeText = `Còn ${item.leaseDaysLeft} ngày`;
                    leaseBadgeClass = 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]';
                  }
                }

                return (
                  <button
                    key={item.building.id}
                    type="button"
                    onClick={() => {
                      setSelectedDistrictFilter('all');
                      setSelectedBuildingFilter(item.building.id);
                      showToast(`Đang lọc tổng quan theo ${item.shortName}`);
                    }}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      isScoped ? 'bg-[#E6F7F8]/70' : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                          rank === 1
                            ? 'bg-[#F59E0B] text-white'
                            : rank === 2
                              ? 'bg-[#0FA9B3] text-white'
                              : rank === 3
                                ? 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8]'
                                : 'bg-white text-slate-600 border border-[#D9EFF1]'
                        }`}
                      >
                        #{rank}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-[#0F292E] truncate">
                            {item.shortName}
                          </span>
                          {item.district && (
                            <span className="px-1.5 py-0.5 rounded bg-white border border-[#D9EFF1] text-[10px] font-semibold text-[#0B8A93] whitespace-nowrap">
                              {item.district}
                            </span>
                          )}
                          {!item.isActiveInPeriod && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-[#F59E0B]/40 text-[10px] font-semibold text-[#92400E] whitespace-nowrap">
                              {item.inactiveLabel || 'Chưa tới kỳ'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 tabular-nums truncate">
                          {item.isActiveInPeriod
                            ? `${item.occupiedCount}/${item.totalRooms} phòng đang ở · Trống ${item.vacantCount}`
                            : item.building.handoverDate
                              ? `Dự kiến bàn giao ${formatDateDdMmYy(item.building.handoverDate)}`
                              : 'Chưa bắt đầu vận hành kỳ này'}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {isLeaseTab ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold tabular-nums ${leaseBadgeClass}`}
                          >
                            <Clock className="w-3 h-3" />
                            {leaseBadgeText}
                          </span>
                          {item.building.leaseEnd && (
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              Hết hạn: {formatDateDDMMYY(item.building.leaseEnd)}
                            </span>
                          )}
                        </div>
                      ) : !item.isActiveInPeriod ? (
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-slate-400 tabular-nums">
                            0 ₫
                          </p>
                          <p className="text-[10px] text-amber-700 font-medium">
                            Chưa tới kỳ
                          </p>
                        </div>
                      ) : isOccTab ? (
                        <div>
                          <p className="text-sm font-bold text-[#0FA9B3] tabular-nums">
                            {item.occupancyRate}%
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {item.occupiedCount}/{item.totalRooms} phòng
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p
                            className={`text-xs sm:text-sm font-bold tabular-nums ${
                              item.netProfit >= 0 ? 'text-[#0FA9B3]' : 'text-rose-600'
                            }`}
                          >
                            {formatVND(item.netProfit)}
                          </p>
                          <p className="hidden sm:block text-[11px] text-slate-500 tabular-nums">
                            Thu {formatVND(item.actualCollected)} · Chi {formatVND(item.totalExpense)}
                          </p>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* TẦNG 3: Khu vực "Việc cần xử lý ngay" (Action Center - 2 cột) */}
        <section
          ref={actionCenterRef}
          aria-label="Việc cần xử lý ngay"
          className="space-y-3.5 scroll-mt-16"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#0F292E]">Việc cần xử lý ngay</h2>
              <p className="text-sm text-slate-500">
                Thu tiền phòng trễ hẹn và xử lý các hợp đồng, hồ sơ tạm trú cần hoàn thành.
              </p>
            </div>
            {canCalcBilling && (
              <button
                type="button"
                onClick={() => openQuickBillingModal('invoice')}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#F4FAFB] border border-[#D9EFF1] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors self-start sm:self-auto shrink-0"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Tạo hóa đơn & Gửi Zalo</span>
              </button>
            )}
          </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Cột trái - Phòng chưa đóng tiền + Cảnh báo sự cố */}
          <div className="flex flex-col gap-5 min-w-0">
          <div className="zin-card p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#0F292E] truncate">
                    Phòng chưa đóng tiền ({stats.unpaidRooms.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    {overdueDays > 0
                      ? `Hạn thu ngày 05 · Đang trễ ${overdueDays} ngày`
                      : 'Nhắc thanh toán và đánh dấu đã thu 1 chạm'}
                  </p>
                </div>
              </div>
            </div>

            {stats.unpaidRooms.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0FA9B3] flex items-center justify-center mx-auto">
                  <Check className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#0F292E]">
                  Tất cả phòng đang ở đã đóng tiền tháng này
                </p>
                <p className="text-xs text-slate-500">
                  Không còn công nợ tồn đọng cần nhắc.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {stats.unpaidRooms.map((room) => {
                  const bld = buildingMap.get(room.buildingId);
                  const calc = calculateRoomMonthlyTotal(room, bld);
                  const isCopied = copiedReminderId === room.id;

                  return (
                    <div
                      key={room.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[#0F292E]">
                            {room.code}
                          </span>
                          <span className="text-xs text-slate-500 truncate">
                            {bld?.name.replace('Zin Home — ', '') || 'Zin Home'}
                          </span>
                          {overdueDays > 0 && (
                            <span className="text-xs font-semibold text-rose-600 tabular-nums">
                              · Trễ {overdueDays} ngày
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 truncate">
                          {room.tenantName || 'Khách thuê'} ·{' '}
                          <span className="font-bold text-[#0F292E] tabular-nums">
                            {formatVND(calc.total)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyUnpaidReminder(room)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#0FA9B3]" />
                              <span>Đã copy</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-slate-500" />
                              <span>Copy nhắc nợ</span>
                            </>
                          )}
                        </button>
                        {canUpdatePayment && (
                          <button
                            type="button"
                            onClick={() => handleQuickMarkPaid(room)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Đã thu</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cảnh báo sự cố real-time từ mục Bảo trì của khách thuê */}
          <OverviewMaintenanceAlerts
            scopedBuildingIds={scopedBuildingIds}
            onOpenRoom={onOpenRoom}
            onNavigate={onNavigate}
          />
          </div>

          {/* Cột phải - Cảnh báo vận hành (Hợp đồng & Tạm trú) */}
          <div className="zin-card p-5 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#0F292E] truncate">
                    Cảnh báo hợp đồng & tạm trú (
                    {operationalAlerts.contractAlerts.length +
                      operationalAlerts.residenceAlerts.length}
                    )
                  </h3>
                  <p className="text-xs text-slate-500">
                    Hợp đồng sắp hết hạn / thiếu ngày và hồ sơ thiếu tạm trú, CCCD
                  </p>
                </div>
              </div>
            </div>

            {operationalAlerts.contractAlerts.length === 0 &&
            operationalAlerts.residenceAlerts.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0FA9B3] flex items-center justify-center mx-auto">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#0F292E]">
                  Hồ sơ & hợp đồng đều ổn định
                </p>
                <p className="text-xs text-slate-500">
                  Chưa có hợp đồng sắp hết hạn hay hồ sơ tạm trú cần bổ sung.
                </p>
              </div>
            ) : (
              <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
                {/* Nhóm 1: Hợp đồng sắp hết hạn / cần cập nhật */}
                {operationalAlerts.contractAlerts.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">
                        <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                        Hợp đồng sắp hết hạn / cần gia hạn (
                        {operationalAlerts.contractAlerts.length})
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/50">
                      {operationalAlerts.contractAlerts.map((item) => {
                        const isRenewalWindow =
                          item.daysLeft !== null &&
                          item.daysLeft >= 0 &&
                          item.daysLeft <= 30;
                        const seoAvail = getRoomSeoAvailability(item.room);
                        const renewalChecked = Boolean(item.room.renewalConfirmed);
                        const depositedChecked = Boolean(item.room.newTenantDeposited);

                        return (
                          <div
                            key={item.key}
                            className="p-3 flex flex-col gap-2.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-bold text-[#0F292E]">
                                    {item.room.code}
                                  </span>
                                  <span className="text-xs text-slate-500 truncate">
                                    ({item.buildingName})
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                      item.isOverdue
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    {item.isOverdue
                                      ? 'Quá hạn HĐ'
                                      : item.missingContractEnd
                                        ? 'Thiếu hạn HĐ'
                                        : 'HĐ sắp hết hạn'}
                                  </span>
                                  {isRenewalWindow && (
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                        renewalChecked
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : depositedChecked
                                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                                            : seoAvail.available
                                              ? 'bg-[#F59E0B] text-white border-[#F59E0B]'
                                              : 'bg-white text-amber-800 border-amber-300'
                                      }`}
                                    >
                                      {renewalChecked
                                        ? 'Đã XN gia hạn · Không đẩy SEO'
                                        : depositedChecked
                                          ? 'Đã có khách cọc · Không đẩy SEO'
                                          : seoAvail.available
                                            ? 'Đang tự động đẩy SEO (≤23n)'
                                            : 'Chờ hỏi gia hạn (24–30n)'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-700 truncate">
                                  <span className="font-semibold text-[#0F292E]">
                                    {item.tenantDisplay}
                                  </span>{' '}
                                  ·{' '}
                                  <span
                                    className={`font-medium tabular-nums ${
                                      item.isOverdue ? 'text-rose-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {item.detailText}
                                  </span>
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {canEditRoom && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenRenewContract(item.room)}
                                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Hoàn thành</span>
                                  </button>
                                )}
                                {canViewRooms && onOpenRoom && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenRoom(item.room.id)}
                                    className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap"
                                  >
                                    Xem phòng
                                  </button>
                                )}
                                {canEditRoom && (
                                  <button
                                    type="button"
                                    onClick={() => handleRequestMarkRoomVacant(item.room)}
                                    className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors whitespace-nowrap"
                                  >
                                    Báo trống
                                  </button>
                                )}
                              </div>
                            </div>

                            {isRenewalWindow && (
                              <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-200/70">
                                <label
                                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                                    renewalChecked
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                      : 'bg-white border-slate-200 text-slate-700'
                                  } ${canEditRoom ? 'cursor-pointer hover:border-[#0FA9B3]' : 'opacity-65'}`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!canEditRoom}
                                    checked={renewalChecked}
                                    onChange={(e) => {
                                      const nextChecked = e.target.checked;
                                      const bldName = (
                                        buildingMap.get(item.room.buildingId)?.name || ''
                                      ).replace('Zin Home — ', '');
                                      requestConfirm({
                                        title: 'Xác nhận trạng thái gia hạn hợp đồng',
                                        subtitle: bldName || undefined,
                                        targetName: `Phòng ${item.room.code}`,
                                        tone: nextChecked ? 'teal' : 'amber',
                                        changes: [
                                          {
                                            label: 'Gia hạn / Tái ký hợp đồng',
                                            from: renewalChecked
                                              ? 'Đã xác nhận gia hạn'
                                              : 'Chưa xác nhận',
                                            to: nextChecked
                                              ? 'Đã xác nhận gia hạn'
                                              : 'Chưa xác nhận',
                                          },
                                        ],
                                        description: nextChecked
                                          ? 'Phòng sẽ không tự động đẩy sang Trang thông tin SEO trong kỳ hợp đồng hiện tại.'
                                          : 'Bỏ xác nhận gia hạn; nếu hợp đồng còn 1–23 ngày phòng sẽ tự động hiển thị trên Trang thông tin SEO.',
                                        onConfirm: async () => {
                                          await updateRoomRenewalStatus(item.room.id, {
                                            renewalConfirmed: nextChecked,
                                          });
                                        },
                                      });
                                    }}
                                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3]"
                                  />
                                  <span>Xác nhận gia hạn / Tái ký hợp đồng (Không đẩy SEO)</span>
                                </label>

                                <label
                                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                                    depositedChecked
                                      ? 'bg-sky-50 border-sky-300 text-sky-900'
                                      : 'bg-white border-slate-200 text-slate-700'
                                  } ${canEditRoom ? 'cursor-pointer hover:border-[#0FA9B3]' : 'opacity-65'}`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!canEditRoom}
                                    checked={depositedChecked}
                                    onChange={(e) => {
                                      const nextChecked = e.target.checked;
                                      const bldName = (
                                        buildingMap.get(item.room.buildingId)?.name || ''
                                      ).replace('Zin Home — ', '');
                                      requestConfirm({
                                        title: 'Xác nhận trạng thái đặt cọc mới',
                                        subtitle: bldName || undefined,
                                        targetName: `Phòng ${item.room.code}`,
                                        tone: nextChecked ? 'teal' : 'amber',
                                        changes: [
                                          {
                                            label: 'Khách mới đặt cọc giữ chỗ',
                                            from: depositedChecked
                                              ? 'Đã có khách mới đặt cọc'
                                              : 'Chưa có khách đặt cọc',
                                            to: nextChecked
                                              ? 'Đã có khách mới đặt cọc'
                                              : 'Chưa có khách đặt cọc',
                                          },
                                        ],
                                        description: nextChecked
                                          ? 'Phòng sẽ tạm ẩn khỏi Trang thông tin SEO vì đã có khách mới đặt cọc giữ chỗ.'
                                          : 'Bỏ đánh dấu khách mới đặt cọc.',
                                        onConfirm: async () => {
                                          await updateRoomRenewalStatus(item.room.id, {
                                            newTenantDeposited: nextChecked,
                                          });
                                        },
                                      });
                                    }}
                                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3]"
                                  />
                                  <span>Khách mới đã đặt cọc</span>
                                </label>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Nhóm 2: Thiếu hồ sơ tạm trú / CCCD */}
                {operationalAlerts.residenceAlerts.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-700">
                        <span className="w-2 h-2 rounded-full bg-rose-600" />
                        Thiếu hồ sơ tạm trú / CCCD (
                        {operationalAlerts.residenceAlerts.length})
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/50">
                      {operationalAlerts.residenceAlerts.map((item) => {
                        const isSaving = completingKey === item.key;
                        return (
                          <div
                            key={item.key}
                            className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-bold text-[#0F292E]">
                                  {item.roomCode}
                                </span>
                                <span className="text-xs text-slate-500 truncate">
                                  ({item.buildingName})
                                </span>
                                <span className="text-xs font-semibold text-[#0F292E] truncate">
                                  · {item.tenantDisplay}
                                </span>
                              </div>
                              <p className="text-xs text-rose-700 font-medium leading-snug">
                                {item.missingItems.join(' · ')}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {canManageResidence && (
                                <button
                                  type="button"
                                  disabled={Boolean(completingKey)}
                                  onClick={() => handleCompleteResidenceItem(item)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{isSaving ? 'Đang lưu...' : 'Hoàn thành'}</span>
                                </button>
                              )}
                              {canViewResidence && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenResidence(item.residence?.id || null, item.roomId)
                                  }
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5 text-[#0FA9B3]" />
                                  <span>Mở hồ sơ</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

        {/* TẦNG 4: Khu vực "Danh sách phòng trống (X)" — Đồng bộ 100% với "Thông tin SEO" */}
        <section
          ref={directoryRef}
          aria-label={`Danh sách phòng trống (${vacantAndSeo.totalCount})`}
          className="space-y-3.5 scroll-mt-16"
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-[#0F292E] tabular-nums">
                    Danh sách phòng trống ({vacantAndSeo.totalCount})
                  </h2>
                  {vacantAndSeo.totalCount > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {vacantAndSeo.vacantCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-bold tabular-nums">
                          {vacantAndSeo.vacantCount} trống
                        </span>
                      )}
                      {vacantAndSeo.expiringSoonCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#F59E0B]/50 text-[#92400E] text-[11px] font-bold tabular-nums">
                          <CalendarClock className="w-3 h-3 text-[#D97706]" />
                          <span>{vacantAndSeo.expiringSoonCount} sắp trống</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-500">
                  Đồng bộ trực tiếp với trang Thông tin SEO (gồm phòng trống và phòng sắp hết hạn ≤ 23 ngày chưa gia hạn/cọc mới).
                </p>
              </div>
              {canViewSeoPortal && (
                <button
                  type="button"
                  onClick={() => onNavigate('seo_portal')}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FEF3C7]/75 hover:bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-colors whitespace-nowrap"
                >
                  <Megaphone className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Thông tin SEO</span>
                </button>
              )}
            </div>

            {/* Quick District Filter Row */}
            {buildings.length > 0 && (
              <DistrictFilterBar
                buildings={buildings}
                selectedDistrict={selectedDistrictFilter}
                onSelectDistrict={(d) => {
                  setSelectedDistrictFilter(d);
                  setSelectedBuildingFilter('all');
                }}
                compact
              />
            )}
          </div>

          {vacantRooms.length === 0 ? (
            <div className="zin-card p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
                <Home className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-[#0F292E]">
                Không có phòng trống hoặc sắp trống trong khu vực đang chọn
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Tất cả phòng thuộc phạm vi này hiện đang có khách ở ổn định, đã gia hạn/cọc mới hoặc đang bảo trì.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {(selectedDistrictFilter !== 'all' || selectedBuildingFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDistrictFilter('all');
                      setSelectedBuildingFilter('all');
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    Xem tất cả quận & tòa nhà
                  </button>
                )}
                {canViewRooms && (
                  <button
                    type="button"
                    onClick={() => onNavigate('rooms')}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-[#0B8A93] text-xs sm:text-sm font-semibold transition-colors"
                  >
                    Mở sơ đồ phòng
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {vacantBuildingGroups.map((group) => {
                const bldShort = group.name.replace('Zin Home — ', '') || 'Zin Home';
                const groupCountText = formatSeoVacantCountLabel(
                  group.vacantCount,
                  group.expiringSoonCount
                );
                return (
                  <div
                    key={group.id}
                    className="zin-card p-3.5 sm:p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
                  >
                    {/* Building Header: Name, Full Address & Exact Vacant / Expiring-Soon Count */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#E8F4F5]">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0 mt-0.5">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm sm:text-base font-bold text-[#0F292E] leading-snug">
                              {group.name}
                            </h3>
                            {group.district && (
                              <span className="px-1.5 py-0.5 rounded-md bg-[#F4FAFB] border border-[#D9EFF1] text-[10px] font-semibold text-[#0B8A93]">
                                {group.district}
                              </span>
                            )}
                          </div>
                          {group.address && (
                            <p className="text-xs text-slate-500 flex items-start gap-1 leading-relaxed">
                              <MapPin className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0 mt-0.5" />
                              <span>{group.address}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-11 sm:pl-0">
                        <span
                          className={`px-2.5 py-1 rounded-lg border text-xs font-bold tabular-nums whitespace-nowrap ${
                            group.expiringSoonCount > 0
                              ? 'bg-[#FEF3C7]/85 border-[#F59E0B]/45 text-[#92400E]'
                              : 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]'
                          }`}
                        >
                          {groupCountText}
                        </span>

                        {group.rooms.length > 2 && (
                          <div className="hidden sm:flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => scrollVacantSlider(group.id, -1)}
                              aria-label={`Trượt trái danh sách phòng trống ${bldShort}`}
                              className="w-7 h-7 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 hover:text-[#0F292E] flex items-center justify-center transition-colors"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => scrollVacantSlider(group.id, 1)}
                              aria-label={`Trượt phải danh sách phòng trống ${bldShort}`}
                              className="w-7 h-7 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 hover:text-[#0F292E] flex items-center justify-center transition-colors"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Horizontal Slide Strip of Vacant & Expiring-Soon Room Thumbnails */}
                    <div
                      ref={(el) => {
                        vacantSliderRefs.current[group.id] = el;
                      }}
                      className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-1 px-1"
                    >
                      {group.rooms.map((entry) => {
                        const { room } = entry;
                        const isCopied = copiedRoomId === room.id;
                        const isExpiringSoon = entry.seoKind === 'expiring_soon';
                        const previewImage = entry.images[0] || room.imageUrl || '';
                        const imgFailed = failedImages[room.id] || !previewImage;
                        const locationLine = group.district
                          ? `${group.district} · ${bldShort}`
                          : bldShort;
                        const shortExpiryDate = entry.availableFromDisplay
                          ? formatDateDDMMYY(entry.availableFromDisplay, '')
                          : '';
                        const expiryMetaText = isExpiringSoon
                          ? entry.daysLeft === 0
                            ? shortExpiryDate
                              ? `Hết hạn hôm nay · ${shortExpiryDate}`
                              : 'Hết hạn hôm nay'
                            : entry.daysLeft !== null
                              ? shortExpiryDate
                                ? `Còn ${entry.daysLeft} ngày · Hết hạn ${shortExpiryDate}`
                                : `Còn ${entry.daysLeft} ngày`
                              : 'Chờ xác nhận ngày trả phòng'
                          : '';

                        return (
                          <article
                            key={room.id}
                            className={`w-[184px] sm:w-[222px] shrink-0 snap-start rounded-2xl border bg-white overflow-hidden flex flex-col transition-colors ${
                              isExpiringSoon
                                ? 'border-[#F59E0B]/60'
                                : 'border-[#D9EFF1]'
                            }`}
                          >
                            {/* Compact Rounded Room Photo */}
                            <div className="h-28 sm:h-36 w-full bg-slate-100 overflow-hidden relative shrink-0">
                              {!imgFailed ? (
                                <img
                                  src={previewImage}
                                  alt={`Phòng ${room.code} - ${bldShort}`}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedImages((prev) => ({ ...prev, [room.id]: true }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-[#E6F7F8] to-[#F4FAFB] flex flex-col items-center justify-center gap-1 text-slate-400">
                                  <Building2 className="w-6 h-6 text-[#0FA9B3]/60" />
                                  <span className="text-[11px] font-semibold text-slate-500">
                                    {room.code}
                                  </span>
                                </div>
                              )}
                              {/* Top-left Status Badge: Trống (teal) vs Sắp trống (amber) */}
                              <div className="absolute top-1.5 left-1.5 flex items-center gap-1 pointer-events-none">
                                {isExpiringSoon ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#F59E0B] text-white text-[10px] font-extrabold shadow-xs">
                                    <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                    <span>Sắp trống</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#0FA9B3] text-white text-[10px] font-extrabold shadow-xs">
                                    Trống
                                  </span>
                                )}
                              </div>
                              {entry.area > 0 && (
                                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-[#0F292E]/75 backdrop-blur-xs text-white text-[10px] font-semibold tabular-nums">
                                  {entry.area} m²
                                </span>
                              )}
                            </div>

                            {/* Compact Card Body */}
                            <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2 min-w-0">
                              <div className="min-w-0 space-y-0.5">
                                <h4 className="text-xs sm:text-sm font-bold text-[#0F292E] truncate">
                                  Phòng {room.code}
                                </h4>
                                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                                  {locationLine}
                                </p>
                                {isExpiringSoon && (
                                  <p className="text-[10.5px] font-semibold text-[#B45309] bg-[#FEF3C7]/75 border border-[#F59E0B]/35 rounded-md px-1.5 py-0.5 tabular-nums truncate">
                                    {expiryMetaText}
                                  </p>
                                )}
                                <p className="text-sm sm:text-base font-bold text-[#0FA9B3] tabular-nums pt-0.5 truncate">
                                  {formatVND(entry.rentPrice)}
                                </p>
                                {(() => {
                                  const effectiveSeoCommission =
                                    entry.seoCommission ||
                                    getEffectiveRoomSeoCommission(room, group.building);
                                  if (!effectiveSeoCommission) return null;
                                  return (
                                    <p
                                      title={`Hoa hồng SEO: ${effectiveSeoCommission}`}
                                      className="text-[10.5px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#F59E0B]/35 rounded-md px-1.5 py-0.5 tabular-nums truncate"
                                    >
                                      HH SEO: {effectiveSeoCommission}
                                    </p>
                                  );
                                })()}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleCopyListing(group, entry)}
                                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                                  isCopied
                                    ? 'bg-emerald-600 text-white'
                                    : isExpiringSoon
                                      ? 'bg-[#F59E0B] hover:bg-[#D97706] text-white'
                                      : 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                                }`}
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                    <span>Đã copy</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5 shrink-0" />
                                    <span>Copy tin</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* MODAL 1: Quick Utility Meter & Zalo Invoice Modal */}
      {billingModalOpen && selectedBillingRoom && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F292E]">
                  {billingModalFocus === 'meters'
                    ? 'Chốt điện nước tháng'
                    : 'Tạo hóa đơn & Gửi Zalo'}
                </h2>
                <p className="text-xs text-slate-500">
                  Nhập chỉ số mới, sao chép phiếu báo tiền hoặc xác nhận đã thu tiền ngay.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBillingModalOpen(false)}
                aria-label="Đóng hộp thoại chốt điện nước"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Chọn phòng cần chốt số / lập hóa đơn
                </label>
                <select
                  value={billingRoomId}
                  onChange={(e) => {
                    const rm = rooms.find((r) => r.id === e.target.value);
                    if (rm) selectBillingRoom(rm);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                >
                  {rooms.map((rm) => {
                    const bld = buildingMap.get(rm.buildingId);
                    return (
                      <option key={rm.id} value={rm.id}>
                        {rm.code} — {bld?.name.replace('Zin Home — ', '')}
                        {rm.tenantName ? ` (${rm.tenantName})` : ' (Phòng trống)'}
                        {rm.isPaidThisMonth ? ' · Đã thu' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Điện (kWh)</span>
                    <span className="text-slate-500 tabular-nums">
                      {formatVND(selectedBillingBuilding?.defaultElecPrice || 3800)}/kWh
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Số cũ</label>
                      <input
                        type="number"
                        min={0}
                        value={bElecOld}
                        onChange={(e) => setBElecOld(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Số mới</label>
                      <input
                        type="number"
                        min={0}
                        value={bElecNew}
                        onChange={(e) => setBElecNew(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Tiêu thụ: {modalBillingCalc.elecUsed} kWh ={' '}
                    <span className="font-semibold text-[#0F292E]">
                      {formatVND(modalBillingCalc.elecCost)}
                    </span>
                  </p>
                </div>

                {modalBillingCalc.waterMode === 'per_person' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">Khoán nước theo đầu người</span>
                      <span className="text-[#0FA9B3] font-medium tabular-nums">
                        {formatVND(modalBillingCalc.waterUnitPrice)}/người/tháng
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Số người đang ở thực tế
                      </label>
                      {selectedBillingRoom.members && selectedBillingRoom.members.length > 0 ? (
                        <div className="min-h-[42px] px-3 py-2 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/70 text-sm font-semibold text-[#0F292E] flex items-center justify-between tabular-nums">
                          <span>{selectedBillingRoom.members.length} người</span>
                          <span className="text-[11px] font-medium text-[#0FA9B3]">
                            Theo danh sách thành viên
                          </span>
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={
                            selectedBillingRoom.status === 'vacant' ||
                            selectedBillingRoom.status === 'maintenance'
                              ? 0
                              : 1
                          }
                          max={20}
                          value={bOccupants}
                          onChange={(e) => setBOccupants(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tiền nước: {modalBillingCalc.occupants} người ×{' '}
                      {formatVND(modalBillingCalc.waterUnitPrice)} ={' '}
                      <span className="font-semibold text-[#0F292E]">
                        {formatVND(modalBillingCalc.waterCost)}
                      </span>
                    </p>
                  </div>
                ) : modalBillingCalc.waterMode === 'per_room' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">Nước khoán cố định / tháng</span>
                      <span className="text-[#0FA9B3] font-medium tabular-nums">
                        {formatVND(modalBillingCalc.waterUnitPrice)}/tháng
                      </span>
                    </div>
                    <div className="min-h-[42px] px-3 py-2 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/70 text-sm font-semibold text-[#0F292E] flex items-center justify-between tabular-nums">
                      <span>Không cần chốt chỉ số m³</span>
                      <span className="text-[#0B8A93] font-bold">
                        {formatVND(modalBillingCalc.waterCost)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tiền nước (khoán tháng):{' '}
                      <span className="font-semibold text-[#0F292E]">
                        {formatVND(modalBillingCalc.waterCost)}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">Nước (m³)</span>
                      <span className="text-slate-500 tabular-nums">
                        {formatVND(modalBillingCalc.waterUnitPrice)}/m³
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Số cũ</label>
                        <input
                          type="number"
                          min={0}
                          value={bWaterOld}
                          onChange={(e) => setBWaterOld(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Số mới</label>
                        <input
                          type="number"
                          min={0}
                          value={bWaterNew}
                          onChange={(e) => setBWaterNew(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                        />
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tiền nước: {modalBillingCalc.waterUsed} m³ ×{' '}
                      {formatVND(modalBillingCalc.waterUnitPrice)} ={' '}
                      <span className="font-semibold text-[#0F292E]">
                        {formatVND(modalBillingCalc.waterCost)}
                      </span>
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phí sinh hoạt
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={bServiceFee}
                    onChange={(e) => setBServiceFee(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phí gửi xe
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={bParkingFee}
                    onChange={(e) => setBParkingFee(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-700">
                  Tổng hóa đơn ({selectedBillingRoom.code})
                </span>
                <span className="text-xl font-bold text-[#0FA9B3] tabular-nums">
                  {formatVND(modalBillingCalc.total)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyModalInvoice}
                  className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {copiedModalInvoice ? (
                    <Check className="w-4 h-4 text-[#0FA9B3]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedModalInvoice ? 'Đã sao chép' : 'Copy gửi Zalo'}</span>
                </button>
                {canCalcBilling && (
                  <button
                    type="button"
                    onClick={() => handleSaveQuickBilling(selectedBillingRoom.isPaidThisMonth)}
                    className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#D9EFF1] bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold transition-colors"
                  >
                    Lưu chỉ số
                  </button>
                )}
                {canUpdatePayment && (
                  <button
                    type="button"
                    onClick={() => handleSaveQuickBilling(true)}
                    className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors"
                  >
                    Đã thu tiền
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Add Tenant / New Contract Modal */}
      {contractModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0F292E]">
                  Thêm khách & Hợp đồng thuê mới
                </h2>
                <p className="text-xs text-slate-500">
                  Tự động chuyển trạng thái phòng sang Đang ở và tạo hồ sơ tạm trú.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContractModalOpen(false)}
                aria-label="Đóng biểu mẫu thêm hợp đồng"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitNewContract} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chọn phòng *
                </label>
                <select
                  value={cRoomId}
                  onChange={(e) => {
                    const rm = rooms.find((r) => r.id === e.target.value);
                    setCRoomId(e.target.value);
                    if (rm) setCRentPrice(String(rm.rentPrice));
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                >
                  {rooms.map((rm) => {
                    const bld = buildingMap.get(rm.buildingId);
                    return (
                      <option key={rm.id} value={rm.id}>
                        {rm.code} — {bld?.name.replace('Zin Home — ', '')} ({ROOM_STATUS_META[rm.status].label})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ tên khách thuê *
                  </label>
                  <input
                    type="text"
                    required
                    value={cTenantName}
                    onChange={(e) => setCTenantName(e.target.value)}
                    placeholder="Nguyễn Minh Anh"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại *
                  </label>
                  <input
                    type="tel"
                    required
                    value={cTenantPhone}
                    onChange={(e) => setCTenantPhone(e.target.value)}
                    placeholder="0909 xxx xxx"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giá thuê chốt (VNĐ/tháng)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={cRentPrice}
                    onChange={(e) => setCRentPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số CCCD (nếu có)
                  </label>
                  <input
                    type="text"
                    value={cCccd}
                    onChange={(e) => setCCccd(e.target.value)}
                    placeholder="07909xxxxxxx"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày hết hạn hợp đồng
                  </label>
                  <input
                    type="date"
                    value={cContractEnd}
                    onChange={(e) => setCContractEnd(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hạn tạm trú dự kiến
                  </label>
                  <input
                    type="date"
                    value={cResidenceExpiry}
                    onChange={(e) => setCResidenceExpiry(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setContractModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                >
                  Lưu hợp đồng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Renew Contract Modal */}
      {renewRoom && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#0F292E] truncate">
                    Gia hạn hợp đồng — {renewRoom.code}
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    {buildingMap.get(renewRoom.buildingId)?.name.replace('Zin Home — ', '') ||
                      'Zin Home'}{' '}
                    · {renewRoom.tenantName || 'Khách thuê'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRenewRoom(null)}
                aria-label="Đóng hộp thoại gia hạn"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmRenewContract} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ngày bắt đầu hợp đồng / nhận phòng
                </label>
                <input
                  type="date"
                  value={renewStartDate}
                  onChange={(e) => setRenewStartDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ngày hết hạn hợp đồng mới *
                </label>
                <input
                  type="date"
                  required
                  value={renewDate}
                  onChange={(e) => setRenewDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
                <div className="flex items-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRenewDate(
                        addMonthsIso(
                          renewRoom.contractEnd || renewStartDate,
                          6
                        )
                      )
                    }
                    className="min-h-[36px] px-3 py-1 rounded-lg border border-[#D9EFF1] text-xs font-semibold text-slate-700 hover:bg-[#F4FAFB]"
                  >
                    +6 tháng
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRenewDate(
                        addMonthsIso(
                          renewRoom.contractEnd || renewStartDate,
                          12
                        )
                      )
                    }
                    className="min-h-[36px] px-3 py-1 rounded-lg border border-[#D9EFF1] text-xs font-semibold text-slate-700 hover:bg-[#F4FAFB]"
                  >
                    +12 tháng
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRenewRoom(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={renewSubmitting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{renewSubmitting ? 'Đang lưu...' : 'Xác nhận hoàn thành'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* MODAL 5: Monthly Expenses Modal */}
      {showExpenseModal && canViewFinance && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F292E]">Chi phí vận hành tháng</h2>
                <p className="text-xs text-slate-500">
                  Tổng chi hiện tại:{' '}
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {formatVND(stats.totalExpense)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                aria-label="Đóng hộp thoại chi phí"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-6">
              {/* Add Expense Form */}
              <form onSubmit={handleCreateExpense} className="space-y-3 pb-5 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-[#0F292E]">Thêm khoản chi mới</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tòa nhà
                    </label>
                    <select
                      value={expBuildingId || buildings[0]?.id || ''}
                      onChange={(e) => setExpBuildingId(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                    >
                      {buildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Nhóm chi phí
                    </label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                    >
                      {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Nội dung chi
                    </label>
                    <input
                      type="text"
                      required
                      value={expTitle}
                      onChange={(e) => setExpTitle(e.target.value)}
                      placeholder="Ví dụ: Sửa máy bơm nước, tiền rác tháng 12..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Số tiền (VNĐ)
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      step={1000}
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="500000"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Ngày chi
                    </label>
                    <input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={buildings.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ghi nhận chi phí</span>
                </button>
              </form>

              {/* Expense List */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#0F292E]">
                  Danh sách đã chi (Kỳ {activePeriod.slice(5)}/{activePeriod.slice(0, 4)})
                </h3>
                {stats.activePeriodExpenses.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4 text-center">
                    Chưa có khoản chi phí nào phát sinh trong kỳ này.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {stats.activePeriodExpenses.map((exp) => {
                      const bld = buildingMap.get(exp.buildingId);
                      return (
                        <div
                          key={exp.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <p className="text-sm font-medium text-[#0F292E] truncate">
                                {exp.title}
                              </p>
                              {exp.sourceReportId && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-semibold whitespace-nowrap shrink-0">
                                  Từ bảo trì
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {bld?.name || 'Toàn hệ thống'} · {EXPENSE_CATEGORY_LABELS[exp.category]} ·{' '}
                              {exp.monthKey && /^\d{4}-\d{2}$/.test(exp.monthKey)
                                ? `Kỳ ${exp.monthKey.slice(5)}/${exp.monthKey.slice(0, 4)}`
                                : exp.expenseDate}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-semibold text-[#0F292E] tabular-nums">
                              {formatVND(exp.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const confirmName = exp.title.trim() || 'XOA CHI PHI';
                                requestDelete({
                                  title: 'Xóa khoản chi phí',
                                  subtitle: `${bld?.name || 'Toàn hệ thống'} · ${formatVND(exp.amount)}`,
                                  description: (
                                    <>
                                      Khoản chi <strong>{exp.title || confirmName}</strong> trị giá{' '}
                                      <strong className="tabular-nums">{formatVND(exp.amount)}</strong>{' '}
                                      ({formatDateDDMMYY(exp.expenseDate)}) sẽ bị xóa khỏi sổ thu chi lãi lỗ.
                                    </>
                                  ),
                                  confirmText: confirmName,
                                  onConfirm: async () => {
                                    await deleteExpense(exp.id);
                                  },
                                });
                              }}
                              aria-label={`Xóa khoản chi ${exp.title}`}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
