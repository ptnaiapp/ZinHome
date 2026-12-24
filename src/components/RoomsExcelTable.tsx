import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Copy,
  Droplets,
  Edit3,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  X,
  Zap,
} from 'lucide-react';
import {
  Building,
  DEFAULT_MIN_REPORT_MONTH,
  ROOM_STATUS_META,
  Room,
  RoomHistoryRecord,
  RoomInvoice,
  RoomPaymentStatus,
  RoomWaterBillingMode,
  WaterMode,
  calculateRoomMonthlyTotal,
  calculateRoomParkingFee,
  formatVND,
  getBuildingPeriodLockStatus,
  getEffectiveOccupants,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
  normalizeBillingDay,
  normalizeBuildingWaterMode,
  normalizeRoomWaterBillingMode,
  resolveEffectiveRoomRent,
  resolveRoomWaterConfig,
} from '../types';
import { BatchRoomBillingUpdate, useStore } from '../context/StoreContext';
import { useConfirmAction } from './ConfirmDeleteModal';
import { ViewModeIconToggle } from './ViewModeIconToggle';
import { UtilityHistoryModal } from './UtilityHistoryModal';
import { RoomModalTab } from './RoomActionModal';
import {
  buildBuildingRoomUtilityHistoryRows,
  buildBuildingUtilityPeriodHistory,
  formatPeriodTMMYYYY,
  getEffectiveCurrentBillingMonth,
  hasBuildingRecordedMonth,
  shiftMonthKey,
} from '../lib/utilityHistory';

export type ClosingDisplayMode = 'excel' | 'cards';

interface RoomsExcelTableProps {
  rooms: Room[];
  building: Building;
  billingMonth?: string;
  onChangeBillingMonth?: (month: string) => void;
  onOpenRoomDetail: (roomId: string, tab?: RoomModalTab) => void;
  displayMode?: ClosingDisplayMode;
  onChangeDisplayMode?: (mode: ClosingDisplayMode) => void;
}

type CellField = 'elecNew' | 'elecOld' | 'waterNew' | 'waterOld' | 'waterQuota';

type UtilityColumnKey =
  | 'elecNew'
  | 'elecOld'
  | 'kwh'
  | 'elecCost'
  | 'waterNew'
  | 'waterOld'
  | 'waterQty'
  | 'waterCost'
  | 'roomService'
  | 'total';

interface UtilityColumnDef {
  key: UtilityColumnKey;
  label: string;
  minWidthPx: number;
  colClass: string;
}

const UTILITY_COLUMNS: UtilityColumnDef[] = [
  { key: 'elecNew', label: '2. Điện mới', minWidthPx: 76, colClass: 'w-[76px]' },
  { key: 'elecOld', label: '3. Điện cũ', minWidthPx: 76, colClass: 'w-[76px]' },
  { key: 'kwh', label: '4. kWh', minWidthPx: 60, colClass: 'w-[60px]' },
  { key: 'elecCost', label: '5. Tiền điện', minWidthPx: 96, colClass: 'w-[96px]' },
  { key: 'waterNew', label: '6. Nước mới', minWidthPx: 116, colClass: 'w-[116px]' },
  { key: 'waterOld', label: '7. Nước cũ', minWidthPx: 76, colClass: 'w-[76px]' },
  { key: 'waterQty', label: '8. Nước (SL)', minWidthPx: 60, colClass: 'w-[60px]' },
  { key: 'waterCost', label: '9. Tiền nước', minWidthPx: 96, colClass: 'w-[96px]' },
  { key: 'roomService', label: '10. Phòng & DV', minWidthPx: 106, colClass: 'w-[106px]' },
  { key: 'total', label: '11. Tổng cộng', minWidthPx: 102, colClass: 'w-[102px]' },
];

const ALL_UTILITY_COL_KEYS: UtilityColumnKey[] = UTILITY_COLUMNS.map((c) => c.key);
const QUICK_FIELD_COL_KEYS: UtilityColumnKey[] = [
  'elecNew',
  'elecOld',
  'waterNew',
  'waterQty',
];

function getUtilityColsStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_utility_cols_${safe}`;
}

function loadVisibleUtilityCols(storageKey: string): UtilityColumnKey[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return ALL_UTILITY_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_UTILITY_COL_KEYS;
    const allowed = new Set<UtilityColumnKey>(ALL_UTILITY_COL_KEYS);
    const valid = parsed.filter(
      (k): k is UtilityColumnKey => typeof k === 'string' && allowed.has(k as UtilityColumnKey)
    );
    return ALL_UTILITY_COL_KEYS.filter((k) => valid.includes(k));
  } catch {
    return ALL_UTILITY_COL_KEYS;
  }
}

interface RowDraft {
  elecOldStr?: string;
  elecNewStr?: string;
  elecCostOverrideStr?: string | null;
  waterBillingMode?: RoomWaterBillingMode;
  customWaterPriceStr?: string | null;
  waterOldStr?: string;
  waterNewStr?: string;
  waterQuotaStr?: string;
  waterCostOverrideStr?: string | null;
}

interface RoomBaseline {
  elecOld: number;
  elecNew: number;
  elecCostOverride: number | null;
  waterBillingMode: RoomWaterBillingMode;
  customWaterPrice: number | null;
  waterOld: number;
  waterNew: number;
  waterQuota: number;
  waterCostOverride: number | null;
  rentPrice: number;
  serviceFeeBase: number;
  parkingFee: number;
  serviceTotal: number;
  billingDay: number;
  depositAmount: number;
  paymentStatus: RoomPaymentStatus;
  isLockedSnapshot: boolean;
  hasProfileDrift: boolean;
  syncedFromProfile: boolean;
  sourceLabel: string;
}

function getDefaultMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthDisplay(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  return `${Number(m)}/${y}`;
}

function parseNonNegInt(raw: string, fallback = 0): number {
  if (raw.trim() === '') return 0;
  const n = Number(raw);
  if (Number.isNaN(n)) return fallback;
  return Math.max(0, Math.round(n));
}

function getRoomBaselineForMonth(
  room: Room,
  building: Building,
  parkingFeePolicy: number,
  billingMonth: string,
  currentMonthKey: string,
  invoices: RoomInvoice[],
  roomHistories: RoomHistoryRecord[]
): RoomBaseline {
  const liveOccupants = getEffectiveOccupants(room);
  const currentServiceBase = Math.max(0, room.serviceFee || 0);
  const currentServiceTotal = currentServiceBase + parkingFeePolicy;
  const liveRentInfo = resolveEffectiveRoomRent(room, billingMonth);
  const liveBillingDay = normalizeBillingDay(room.billingDay ?? building.defaultBillingDay ?? 5);
  const liveDepositAmount = Math.max(0, Math.round(Number(room.depositAmount) || 0));

  const roomInvoices = invoices.filter((inv) => inv.roomId === room.id);
  const roomInvoiceHistories = roomHistories.filter(
    (h) => h.roomId === room.id && h.type === 'invoice' && Boolean(h.monthKey)
  );

  const exactInv = roomInvoices.find((inv) => inv.monthKey === billingMonth);
  const exactHist = roomInvoiceHistories.find((h) => h.monthKey === billingMonth);

  const currentWaterBillingMode = normalizeRoomWaterBillingMode(
    room.waterBillingType ?? room.waterBillingMode
  );
  const currentCustomWaterPrice =
    currentWaterBillingMode !== 'building_default' &&
    room.customWaterPrice !== undefined &&
    room.customWaterPrice !== null &&
    room.customWaterPrice >= 0
      ? Math.max(0, Number(room.customWaterPrice) || 0)
      : null;
  const resolvedLiveWater = resolveRoomWaterConfig(room, building);

  const periodPaymentStatus: RoomPaymentStatus =
    billingMonth === currentMonthKey
      ? getRoomPaymentStatus(room)
      : (exactInv?.paymentStatus ?? exactHist?.paymentStatus ?? 'upcoming');

  const isExactPaid =
    exactInv?.paymentStatus === 'paid' || exactHist?.paymentStatus === 'paid';
  const isLockedSnapshot =
    Boolean(exactInv || exactHist) &&
    (isExactPaid || (billingMonth === currentMonthKey && periodPaymentStatus === 'paid'));

  if (exactInv || exactHist) {
    const invParking =
      exactInv !== undefined
        ? Math.max(0, exactInv.parkingFee || 0)
        : exactHist?.parkingFee !== undefined
          ? Math.max(0, exactHist.parkingFee || 0)
          : parkingFeePolicy;
    const invServiceBase =
      exactInv !== undefined
        ? Math.max(0, exactInv.serviceFee || 0)
        : exactHist?.serviceFee !== undefined
          ? Math.max(0, exactHist.serviceFee || 0)
          : currentServiceBase;
    const exactWaterBillingMode = normalizeRoomWaterBillingMode(
      exactInv?.waterBillingType ??
        exactInv?.waterBillingMode ??
        exactHist?.waterBillingType ??
        exactHist?.waterBillingMode ??
        currentWaterBillingMode
    );
    const rawExactCustomWater =
      exactInv?.customWaterPrice ?? exactHist?.customWaterPrice;
    const exactCustomWater =
      exactWaterBillingMode !== 'building_default' &&
      rawExactCustomWater !== undefined &&
      rawExactCustomWater !== null &&
      rawExactCustomWater >= 0
        ? Math.max(0, Number(rawExactCustomWater) || 0)
        : null;
    const exactRent = Math.max(
      0,
      exactInv?.rentPrice ?? exactHist?.rentPrice ?? liveRentInfo.effectiveRent
    );
    const exactQuota = Math.max(
      0,
      exactInv?.waterQuota ??
        exactHist?.waterQuota ??
        exactInv?.occupants ??
        exactHist?.occupants ??
        liveOccupants
    );

    const hasProfileDrift =
      exactWaterBillingMode !== currentWaterBillingMode ||
      exactCustomWater !== currentCustomWaterPrice ||
      exactRent !== liveRentInfo.effectiveRent ||
      (resolvedLiveWater.mode === 'per_person' && exactQuota !== liveOccupants) ||
      invServiceBase !== currentServiceBase ||
      invParking !== parkingFeePolicy;

    // Paid / locked periods NEVER silently overwrite saved snapshot values
    if (isLockedSnapshot) {
      return {
        elecOld: Math.max(0, exactInv?.elecOld ?? exactHist?.elecOld ?? room.elecOld),
        elecNew: Math.max(0, exactInv?.elecNew ?? exactHist?.elecNew ?? room.elecNew),
        elecCostOverride:
          exactInv?.elecCostOverride !== undefined && exactInv.elecCostOverride >= 0
            ? exactInv.elecCostOverride
            : exactHist?.elecCostOverride !== undefined && exactHist.elecCostOverride >= 0
              ? exactHist.elecCostOverride
              : null,
        waterBillingMode: exactWaterBillingMode,
        customWaterPrice: exactCustomWater,
        waterOld: Math.max(0, exactInv?.waterOld ?? exactHist?.waterOld ?? room.waterOld),
        waterNew: Math.max(0, exactInv?.waterNew ?? exactHist?.waterNew ?? room.waterNew),
        waterQuota: exactQuota,
        waterCostOverride:
          exactInv?.waterCostOverride !== undefined && exactInv.waterCostOverride >= 0
            ? exactInv.waterCostOverride
            : exactHist?.waterCostOverride !== undefined && exactHist.waterCostOverride >= 0
              ? exactHist.waterCostOverride
              : null,
        rentPrice: exactRent,
        serviceFeeBase: invServiceBase,
        parkingFee: invParking,
        serviceTotal: Math.max(0, invServiceBase + invParking),
        billingDay: liveBillingDay,
        depositAmount: liveDepositAmount,
        paymentStatus: periodPaymentStatus,
        isLockedSnapshot: true,
        hasProfileDrift,
        syncedFromProfile: false,
        sourceLabel: `Đã thu kỳ ${billingMonth}`,
      };
    }

    // Open / unpaid periods automatically inherit live room profile while preserving manual meter readings
    return {
      elecOld: Math.max(
        0,
        billingMonth === currentMonthKey
          ? room.elecOld
          : (exactInv?.elecOld ?? exactHist?.elecOld ?? room.elecOld)
      ),
      elecNew: Math.max(
        0,
        billingMonth === currentMonthKey
          ? room.elecNew
          : (exactInv?.elecNew ?? exactHist?.elecNew ?? room.elecNew)
      ),
      elecCostOverride:
        billingMonth === currentMonthKey
          ? room.elecCostOverride !== undefined && room.elecCostOverride >= 0
            ? room.elecCostOverride
            : null
          : exactInv?.elecCostOverride !== undefined && exactInv.elecCostOverride >= 0
            ? exactInv.elecCostOverride
            : exactHist?.elecCostOverride !== undefined && exactHist.elecCostOverride >= 0
              ? exactHist.elecCostOverride
              : null,
      waterBillingMode: currentWaterBillingMode,
      customWaterPrice: currentCustomWaterPrice,
      waterOld: Math.max(
        0,
        billingMonth === currentMonthKey
          ? room.waterOld
          : (exactInv?.waterOld ?? exactHist?.waterOld ?? room.waterOld)
      ),
      waterNew: Math.max(
        0,
        billingMonth === currentMonthKey
          ? room.waterNew
          : (exactInv?.waterNew ?? exactHist?.waterNew ?? room.waterNew)
      ),
      waterQuota: Math.max(0, liveOccupants),
      waterCostOverride:
        billingMonth === currentMonthKey
          ? room.waterCostOverride !== undefined && room.waterCostOverride >= 0
            ? room.waterCostOverride
            : null
          : exactInv?.waterCostOverride !== undefined && exactInv.waterCostOverride >= 0
            ? exactInv.waterCostOverride
            : exactHist?.waterCostOverride !== undefined && exactHist.waterCostOverride >= 0
              ? exactHist.waterCostOverride
              : null,
      rentPrice: liveRentInfo.effectiveRent,
      serviceFeeBase: currentServiceBase,
      parkingFee: parkingFeePolicy,
      serviceTotal: Math.max(0, currentServiceTotal),
      billingDay: liveBillingDay,
      depositAmount: liveDepositAmount,
      paymentStatus: periodPaymentStatus,
      isLockedSnapshot: false,
      hasProfileDrift: false,
      syncedFromProfile: true,
      sourceLabel: hasProfileDrift
        ? 'Theo hồ sơ phòng'
        : billingMonth === currentMonthKey
          ? `Kỳ ${billingMonth}`
          : `Đã lưu ${billingMonth}`,
    };
  }

  if (billingMonth === currentMonthKey) {
    return {
      elecOld: Math.max(0, room.elecOld || 0),
      elecNew: Math.max(0, room.elecNew || 0),
      elecCostOverride:
        room.elecCostOverride !== undefined && room.elecCostOverride >= 0
          ? room.elecCostOverride
          : null,
      waterBillingMode: currentWaterBillingMode,
      customWaterPrice: currentCustomWaterPrice,
      waterOld: Math.max(0, room.waterOld || 0),
      waterNew: Math.max(0, room.waterNew || 0),
      waterQuota: Math.max(0, liveOccupants),
      waterCostOverride:
        room.waterCostOverride !== undefined && room.waterCostOverride >= 0
          ? room.waterCostOverride
          : null,
      rentPrice: liveRentInfo.effectiveRent,
      serviceFeeBase: currentServiceBase,
      parkingFee: parkingFeePolicy,
      serviceTotal: Math.max(0, currentServiceTotal),
      billingDay: liveBillingDay,
      depositAmount: liveDepositAmount,
      paymentStatus: periodPaymentStatus,
      isLockedSnapshot: false,
      hasProfileDrift: false,
      syncedFromProfile: true,
      sourceLabel: 'Theo hồ sơ phòng',
    };
  }

  type PriorSnapshot = {
    monthKey: string;
    elecNew: number;
    waterNew: number;
  };

  const priorCandidates: PriorSnapshot[] = [];
  roomInvoices.forEach((inv) => {
    if (inv.monthKey < billingMonth) {
      priorCandidates.push({
        monthKey: inv.monthKey,
        elecNew: inv.elecNew,
        waterNew: inv.waterNew,
      });
    }
  });
  roomInvoiceHistories.forEach((h) => {
    if (h.monthKey && h.monthKey < billingMonth) {
      priorCandidates.push({
        monthKey: h.monthKey,
        elecNew: h.elecNew ?? room.elecNew,
        waterNew: h.waterNew ?? room.waterNew,
      });
    }
  });

  priorCandidates.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  const bestPrior = priorCandidates[0];

  if (bestPrior) {
    const carriedElec = Math.max(0, bestPrior.elecNew);
    const carriedWater = Math.max(0, bestPrior.waterNew);
    const isRoomMeter = resolvedLiveWater.mode === 'meter';

    return {
      elecOld: carriedElec,
      elecNew: carriedElec,
      elecCostOverride: null,
      waterBillingMode: currentWaterBillingMode,
      customWaterPrice: currentCustomWaterPrice,
      waterOld: isRoomMeter ? carriedWater : Math.max(0, room.waterOld || 0),
      waterNew: isRoomMeter ? carriedWater : Math.max(0, room.waterNew || 0),
      waterQuota: Math.max(0, liveOccupants),
      waterCostOverride: null,
      rentPrice: liveRentInfo.effectiveRent,
      serviceFeeBase: currentServiceBase,
      parkingFee: parkingFeePolicy,
      serviceTotal: Math.max(0, currentServiceTotal),
      billingDay: liveBillingDay,
      depositAmount: liveDepositAmount,
      paymentStatus: periodPaymentStatus,
      isLockedSnapshot: false,
      hasProfileDrift: false,
      syncedFromProfile: true,
      sourceLabel: `Từ kỳ ${bestPrior.monthKey}`,
    };
  }

  const carryForward = billingMonth > currentMonthKey;
  return {
    elecOld: Math.max(0, carryForward ? room.elecNew : room.elecOld),
    elecNew: Math.max(0, room.elecNew || 0),
    elecCostOverride: null,
    waterBillingMode: currentWaterBillingMode,
    customWaterPrice: currentCustomWaterPrice,
    waterOld: Math.max(0, carryForward ? room.waterNew : room.waterOld),
    waterNew: Math.max(0, room.waterNew || 0),
    waterQuota: Math.max(0, liveOccupants),
    waterCostOverride: null,
    rentPrice: liveRentInfo.effectiveRent,
    serviceFeeBase: currentServiceBase,
    parkingFee: parkingFeePolicy,
    serviceTotal: Math.max(0, currentServiceTotal),
    billingDay: liveBillingDay,
    depositAmount: liveDepositAmount,
    paymentStatus: periodPaymentStatus,
    isLockedSnapshot: false,
    hasProfileDrift: false,
    syncedFromProfile: true,
    sourceLabel: carryForward ? 'Theo hồ sơ · kỳ mới' : 'Theo hồ sơ phòng',
  };
}

const INPUT_BASE_CLASS =
  'w-full min-w-0 min-h-[34px] px-1 py-0.5 rounded-md border text-xs font-mono font-semibold tabular-nums text-right focus:outline-none focus:ring-2 transition-colors disabled:bg-slate-100 disabled:text-slate-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

export function RoomsExcelTable({
  rooms,
  building,
  billingMonth: controlledBillingMonth,
  onChangeBillingMonth,
  onOpenRoomDetail,
  displayMode = 'excel',
  onChangeDisplayMode,
}: RoomsExcelTableProps) {
  const {
    activeAccount,
    isSuperAdmin,
    activePermissions,
    invoices,
    roomHistories,
    syncing,
    batchUpdateRoomBilling,
    showToast,
  } = useStore();
  const { requestConfirm } = useConfirmAction();

  const canCalcBilling = activePermissions.rooms.calculateBilling;
  const canUpdatePayment = activePermissions.rooms.updatePayment;
  const canForceSyncLocked = isSuperAdmin || activeAccount?.role === 'admin';

  const colStorageKey = useMemo(
    () => getUtilityColsStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );

  const [visibleCols, setVisibleCols] = useState<UtilityColumnKey[]>(() =>
    loadVisibleUtilityCols(colStorageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCols(loadVisibleUtilityCols(colStorageKey));
  }, [colStorageKey]);

  useEffect(() => {
    if (!showColPicker) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (colPickerRef.current && !colPickerRef.current.contains(event.target as Node)) {
        setShowColPicker(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowColPicker(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const applyVisibleCols = (next: UtilityColumnKey[]) => {
    const normalized = ALL_UTILITY_COL_KEYS.filter((k) => next.includes(k));
    setVisibleCols(normalized);
    try {
      localStorage.setItem(colStorageKey, JSON.stringify(normalized));
    } catch {
      // Ignore storage errors (private mode / quota)
    }
  };

  const toggleUtilityCol = (key: UtilityColumnKey) => {
    if (visibleCols.includes(key)) {
      applyVisibleCols(visibleCols.filter((k) => k !== key));
    } else {
      applyVisibleCols([...visibleCols, key]);
    }
  };

  const visibleColsSet = useMemo(() => new Set<UtilityColumnKey>(visibleCols), [visibleCols]);

  const isAllColsVisible = visibleCols.length === ALL_UTILITY_COL_KEYS.length;
  const isQuickPresetActive =
    visibleCols.length === QUICK_FIELD_COL_KEYS.length &&
    QUICK_FIELD_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const total =
      124 +
      174 +
      UTILITY_COLUMNS.reduce(
        (sum, col) => (visibleColsSet.has(col.key) ? sum + col.minWidthPx : sum),
        0
      );
    if (total <= 340) return 'min-w-[340px]';
    if (total <= 480) return 'min-w-[480px]';
    if (total <= 626) return 'min-w-[626px] sm:min-w-[652px]';
    if (total <= 760) return 'min-w-[760px]';
    if (total <= 900) return 'min-w-[900px]';
    if (total <= 1040) return 'min-w-[1040px]';
    return 'min-w-[1162px] sm:min-w-[1188px]';
  }, [visibleColsSet]);

  const buildingDefaultTinyLabel = useMemo(() => {
    const bMode = normalizeBuildingWaterMode(building.waterMode);
    if (bMode === 'per_person') return 'ng';
    if (bMode === 'per_room') return 'thg';
    return 'm³';
  }, [building.waterMode]);

  const currentMonthKey = useMemo(() => getEffectiveCurrentBillingMonth(), []);
  const [internalBillingMonth, setInternalBillingMonth] = useState<string>(currentMonthKey);
  const billingMonth =
    controlledBillingMonth &&
    /^\d{4}-\d{2}$/.test(controlledBillingMonth) &&
    controlledBillingMonth >= DEFAULT_MIN_REPORT_MONTH
      ? controlledBillingMonth
      : internalBillingMonth;
  const setBillingMonth = (rawMonth: string) => {
    const nextMonth =
      rawMonth && rawMonth < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : rawMonth;
    if (rawMonth && rawMonth < DEFAULT_MIN_REPORT_MONTH) {
      showToast(`Chỉ hỗ trợ chốt & xem lịch sử từ kỳ ${formatPeriodTMMYYYY(DEFAULT_MIN_REPORT_MONTH)}.`);
    }
    setInternalBillingMonth(nextMonth);
    onChangeBillingMonth?.(nextMonth);
  };

  const prevMonthKey = useMemo(() => shiftMonthKey(billingMonth, -1), [billingMonth]);
  const nextMonthKey = useMemo(() => shiftMonthKey(billingMonth, 1), [billingMonth]);
  const canGoPrevMonth = billingMonth > DEFAULT_MIN_REPORT_MONTH;

  const currentMonthLockStatus = useMemo(() => {
    const hasDocs = hasBuildingRecordedMonth(building.id, billingMonth, invoices, roomHistories);
    return getBuildingPeriodLockStatus(building, billingMonth, hasDocs);
  }, [building, billingMonth, invoices, roomHistories]);

  const nextMonthLockStatus = useMemo(() => {
    const hasDocs = hasBuildingRecordedMonth(building.id, nextMonthKey, invoices, roomHistories);
    return getBuildingPeriodLockStatus(building, nextMonthKey, hasDocs);
  }, [building, nextMonthKey, invoices, roomHistories]);

  const canGoNextMonth = !nextMonthLockStatus.isPeriodLocked;

  const buildingHistoryRows = useMemo(
    () =>
      buildBuildingUtilityPeriodHistory({
        building,
        rooms,
        invoices,
        roomHistories,
        activeMonthKey: billingMonth,
      }),
    [building, rooms, invoices, roomHistories, billingMonth]
  );

  const buildingRoomHistoryRows = useMemo(
    () =>
      buildBuildingRoomUtilityHistoryRows({
        building,
        rooms,
        invoices,
        roomHistories,
      }),
    [building, rooms, invoices, roomHistories]
  );

  const activePeriodStats = useMemo(() => {
    const matched = buildingHistoryRows.find((r) => r.monthKey === billingMonth);
    const closedCount = matched?.closedCount ?? 0;
    const totalRooms = rooms.length;
    const totalExpected = matched?.hasRecordedDocs
      ? matched.totalExpected
      : 0;
    const totalCollected = matched?.totalCollected ?? 0;
    const unpaidCount = matched?.unpaidCount ?? 0;
    const unpaidAmount = Math.max(0, totalExpected - totalCollected);
    const isFullyPaid = Boolean(matched?.isFullyPaid);
    const hasRecordedDocs = Boolean(matched?.hasRecordedDocs);
    return {
      closedCount,
      totalRooms,
      totalExpected,
      totalCollected,
      unpaidCount,
      unpaidAmount,
      isFullyPaid,
      hasRecordedDocs,
    };
  }, [buildingHistoryRows, billingMonth, rooms.length]);

  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const [draftsByMonth, setDraftsByMonth] = useState<
    Record<string, Record<string, RowDraft>>
  >({});
  const [savingAll, setSavingAll] = useState(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [copiedZaloRoomId, setCopiedZaloRoomId] = useState<string | null>(null);

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const roomProfileSigsRef = useRef<Map<string, string>>(new Map());
  const currentDrafts = draftsByMonth[billingMonth] || {};

  // Auto-clear stale profile-derived draft overrides (water mode/price/quota) when a room's profile changes
  useEffect(() => {
    const changedRoomIds: string[] = [];
    const nextMap = new Map<string, string>();
    rooms.forEach((r) => {
      const sig = [
        normalizeRoomWaterBillingMode(r.waterBillingType ?? r.waterBillingMode),
        r.customWaterPrice ?? '',
        r.rentPrice ?? 0,
        r.promoStartDate ?? '',
        r.promoEndDate ?? '',
        r.promoRentAmount ?? '',
        r.serviceFee ?? 0,
        getEffectiveOccupants(r),
        r.billingDay ?? '',
        r.depositAmount ?? 0,
        r.vehicleCount ?? 0,
      ].join('|');
      nextMap.set(r.id, sig);
      const prevSig = roomProfileSigsRef.current.get(r.id);
      if (prevSig !== undefined && prevSig !== sig) {
        changedRoomIds.push(r.id);
      }
    });
    roomProfileSigsRef.current = nextMap;

    if (changedRoomIds.length > 0) {
      setDraftsByMonth((prev) => {
        const monthDrafts = prev[billingMonth];
        if (!monthDrafts) return prev;
        let touched = false;
        const nextMonth = { ...monthDrafts };
        changedRoomIds.forEach((roomId) => {
          const existing = nextMonth[roomId];
          if (!existing) return;
          const cleaned: RowDraft = { ...existing };
          delete cleaned.waterBillingMode;
          delete cleaned.customWaterPriceStr;
          delete cleaned.waterQuotaStr;
          delete cleaned.waterCostOverrideStr;
          touched = true;
          if (Object.keys(cleaned).length === 0) {
            delete nextMonth[roomId];
          } else {
            nextMonth[roomId] = cleaned;
          }
        });
        if (!touched) return prev;
        return { ...prev, [billingMonth]: nextMonth };
      });
    }
  }, [rooms, billingMonth]);

  const buildingDefaultShortLabel = useMemo(() => {
    const bMode = normalizeBuildingWaterMode(building.waterMode);
    if (bMode === 'per_person') return 'Khoán người';
    if (bMode === 'per_room') return 'Khoán phòng';
    return 'Theo m³';
  }, [building.waterMode]);

  const computedRows = useMemo(() => {
    const elecUnitPrice = building.defaultElecPrice ?? 3800;

    return rooms.map((room) => {
      const parkingCalc = calculateRoomParkingFee(room, building);

      const baseline = getRoomBaselineForMonth(
        room,
        building,
        parkingCalc.parkingFee,
        billingMonth,
        currentMonthKey,
        invoices,
        roomHistories
      );
      const draft = currentDrafts[room.id];

      const activeWaterBillingMode: RoomWaterBillingMode =
        draft?.waterBillingMode !== undefined
          ? draft.waterBillingMode
          : baseline.waterBillingMode;

      let activeCustomWaterPrice: number | null = baseline.customWaterPrice;
      if (activeWaterBillingMode === 'building_default') {
        activeCustomWaterPrice = null;
      } else if (draft?.customWaterPriceStr === null) {
        activeCustomWaterPrice = null;
      } else if (draft?.customWaterPriceStr !== undefined) {
        activeCustomWaterPrice =
          draft.customWaterPriceStr.trim() === ''
            ? null
            : parseNonNegInt(draft.customWaterPriceStr, 0);
      }

      const customWaterPriceStr =
        draft?.customWaterPriceStr !== undefined
          ? draft.customWaterPriceStr ?? ''
          : activeCustomWaterPrice !== null
            ? String(activeCustomWaterPrice)
            : '';

      const waterConfig = resolveRoomWaterConfig(
        {
          ...room,
          waterBillingMode: activeWaterBillingMode,
          waterBillingType: activeWaterBillingMode,
          customWaterPrice: activeCustomWaterPrice ?? undefined,
        },
        building
      );
      const isMeterWater = waterConfig.mode === 'meter';
      const isPerPersonWater = waterConfig.mode === 'per_person';
      const isPerRoomWater = waterConfig.mode === 'per_room';

      const elecOldStr =
        draft?.elecOldStr !== undefined ? draft.elecOldStr : String(baseline.elecOld);
      const elecNewStr =
        draft?.elecNewStr !== undefined ? draft.elecNewStr : String(baseline.elecNew);
      const waterOldStr =
        draft?.waterOldStr !== undefined ? draft.waterOldStr : String(baseline.waterOld);
      const waterNewStr =
        draft?.waterNewStr !== undefined ? draft.waterNewStr : String(baseline.waterNew);
      const waterQuotaStr =
        draft?.waterQuotaStr !== undefined
          ? draft.waterQuotaStr
          : String(baseline.waterQuota);

      const elecOld = parseNonNegInt(elecOldStr, baseline.elecOld);
      const elecNew = parseNonNegInt(elecNewStr, baseline.elecNew);
      const waterOld = isMeterWater
        ? parseNonNegInt(waterOldStr, baseline.waterOld)
        : baseline.waterOld;
      const waterNew = isMeterWater
        ? parseNonNegInt(waterNewStr, baseline.waterNew)
        : baseline.waterNew;
      const waterQuota = isPerPersonWater
        ? parseNonNegInt(waterQuotaStr, baseline.waterQuota)
        : baseline.waterQuota;

      const rentPrice = baseline.rentPrice;
      const serviceTotal = baseline.serviceTotal;
      const roomAndServiceTotal = rentPrice + serviceTotal;

      const autoElecCost = Math.max(0, elecNew - elecOld) * elecUnitPrice;
      let activeElecCostOverride: number | null = baseline.elecCostOverride;
      if (draft?.elecCostOverrideStr === null) {
        activeElecCostOverride = null;
      } else if (draft?.elecCostOverrideStr !== undefined) {
        activeElecCostOverride = parseNonNegInt(draft.elecCostOverrideStr, autoElecCost);
      }
      const isElecOverridden = activeElecCostOverride !== null;

      let activeWaterCostOverride: number | null = baseline.waterCostOverride;
      if (draft?.waterCostOverrideStr === null) {
        activeWaterCostOverride = null;
      } else if (draft?.waterCostOverrideStr !== undefined) {
        const autoWater = isMeterWater
          ? Math.max(0, waterNew - waterOld) * waterConfig.unitPrice
          : isPerPersonWater
            ? waterQuota * waterConfig.unitPrice
            : waterConfig.unitPrice;
        activeWaterCostOverride = parseNonNegInt(draft.waterCostOverrideStr, autoWater);
      }
      const isWaterOverridden = activeWaterCostOverride !== null;

      const elecInvalid = elecNew < elecOld;
      const waterInvalid = isMeterWater && waterNew < waterOld;
      const hasInvalid = elecInvalid || waterInvalid;

      const promoInfo = resolveEffectiveRoomRent(room, billingMonth);
      const calc = calculateRoomMonthlyTotal(
        {
          ...room,
          elecOld,
          elecNew,
          elecCostOverride:
            activeElecCostOverride !== null ? activeElecCostOverride : undefined,
          waterOld,
          waterNew,
          waterBillingMode: activeWaterBillingMode,
          waterBillingType: activeWaterBillingMode,
          customWaterPrice:
            activeCustomWaterPrice !== null ? activeCustomWaterPrice : undefined,
          waterQuota,
          waterCostOverride:
            activeWaterCostOverride !== null ? activeWaterCostOverride : undefined,
          rentPrice,
          promoStartDate: undefined,
          promoEndDate: undefined,
          promoRentAmount: undefined,
          serviceFee: serviceTotal,
          parkingFee: 0,
        },
        building,
        billingMonth
      );
      const isPromoRow =
        promoInfo.isPromoActive && rentPrice === promoInfo.effectiveRent;

      const isDirty =
        draft !== undefined &&
        (elecOld !== baseline.elecOld ||
          elecNew !== baseline.elecNew ||
          activeElecCostOverride !== baseline.elecCostOverride ||
          activeWaterBillingMode !== baseline.waterBillingMode ||
          activeCustomWaterPrice !== baseline.customWaterPrice ||
          (isMeterWater
            ? waterOld !== baseline.waterOld || waterNew !== baseline.waterNew
            : isPerPersonWater
              ? waterQuota !== baseline.waterQuota
              : false) ||
          activeWaterCostOverride !== baseline.waterCostOverride);

      const paymentStatus = baseline.paymentStatus;
      const dueInfo = getRoomBillingDueInfo(room, new Date(), building?.defaultBillingDay);

      return {
        room,
        waterConfig,
        activeWaterBillingMode,
        activeCustomWaterPrice,
        customWaterPriceStr,
        isMeterWater,
        isPerPersonWater,
        isPerRoomWater,
        parkingCalc,
        baseline,
        elecOldStr,
        elecNewStr,
        waterOldStr,
        waterNewStr,
        waterQuotaStr,
        elecOld,
        elecNew,
        activeElecCostOverride,
        isElecOverridden,
        waterOld,
        waterNew,
        waterQuota,
        activeWaterCostOverride,
        isWaterOverridden,
        rentPrice,
        isPromoRow,
        promoOriginalRent: promoInfo.originalRent,
        serviceTotal,
        roomAndServiceTotal,
        elecInvalid,
        waterInvalid,
        hasInvalid,
        isDirty,
        calc,
        paymentStatus,
        dueInfo,
      };
    });
  }, [rooms, building, billingMonth, currentMonthKey, invoices, roomHistories, currentDrafts]);

  const registerInputRef = (key: string) => (el: HTMLInputElement | null) => {
    if (el) {
      inputRefs.current.set(key, el);
    } else {
      inputRefs.current.delete(key);
    }
  };

  const focusInputByKey = (key: string): boolean => {
    const target = inputRefs.current.get(key);
    if (target && !target.disabled) {
      target.focus();
      target.select();
      return true;
    }
    return false;
  };

  const getNextVerticalKey = (
    startRowIndex: number,
    field: CellField,
    step: 1 | -1
  ): string | null => {
    let idx = startRowIndex + step;
    while (idx >= 0 && idx < computedRows.length) {
      const candidate = computedRows[idx];
      const key = `${candidate.room.id}:${field}`;
      const el = inputRefs.current.get(key);
      if (el && !el.disabled) {
        return key;
      }
      idx += step;
    }
    return null;
  };

  const getFirstKeyInColumn = (field: CellField, fromEnd = false): string | null => {
    const indices = fromEnd
      ? Array.from({ length: computedRows.length }, (_, i) => computedRows.length - 1 - i)
      : Array.from({ length: computedRows.length }, (_, i) => i);
    for (const idx of indices) {
      const key = `${computedRows[idx].room.id}:${field}`;
      const el = inputRefs.current.get(key);
      if (el && !el.disabled) return key;
    }
    return null;
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: CellField
  ) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      const direction: 1 | -1 = e.shiftKey ? -1 : 1;
      const nextVertical = getNextVerticalKey(rowIndex, field, direction);
      if (nextVertical) {
        e.preventDefault();
        focusInputByKey(nextVertical);
        return;
      }

      // Wrap cleanly from bottom of Điện mới -> top of Nước mới (or Số người) for fast continuous entry
      if (direction === 1 && field === 'elecNew') {
        const waterTarget =
          getFirstKeyInColumn('waterNew') || getFirstKeyInColumn('waterQuota');
        if (waterTarget) {
          e.preventDefault();
          focusInputByKey(waterTarget);
          return;
        }
      }

      if (direction === -1 && (field === 'waterNew' || field === 'waterQuota')) {
        const elecLast = getFirstKeyInColumn('elecNew', true);
        if (elecLast) {
          e.preventDefault();
          focusInputByKey(elecLast);
          return;
        }
      }

      if (e.key === 'Enter') {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextKey = getNextVerticalKey(rowIndex, field, 1);
      if (nextKey) focusInputByKey(nextKey);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevKey = getNextVerticalKey(rowIndex, field, -1);
      if (prevKey) focusInputByKey(prevKey);
    }
  };

  const summary = useMemo(() => {
    let dirtyCount = 0;
    let invalidCount = 0;
    let totalBillable = 0;
    let firstInvalidKey: string | null = null;
    let driftedLockedCount = 0;

    computedRows.forEach((row) => {
      if (row.isDirty) dirtyCount += 1;
      if (row.baseline.isLockedSnapshot && row.baseline.hasProfileDrift) {
        driftedLockedCount += 1;
      }
      if (row.hasInvalid) {
        invalidCount += 1;
        if (!firstInvalidKey) {
          firstInvalidKey = row.elecInvalid
            ? `${row.room.id}:elecNew`
            : `${row.room.id}:waterNew`;
        }
      }
      if (
        row.room.status === 'occupied' ||
        row.room.status === 'expiring' ||
        row.isDirty ||
        row.paymentStatus === 'paid'
      ) {
        totalBillable += row.calc.total;
      }
    });

    return { dirtyCount, invalidCount, totalBillable, firstInvalidKey, driftedLockedCount };
  }, [computedRows]);

  const handleSyncLockedRowsFromProfile = (targetRows?: (typeof computedRows)[number][]) => {
    if (!canForceSyncLocked || savingAll || syncing) return;
    const rowsToSync = (
      targetRows ||
      computedRows.filter((r) => r.baseline.isLockedSnapshot && r.baseline.hasProfileDrift)
    ).filter((r) => !r.hasInvalid);
    if (rowsToSync.length === 0) return;

    const buildProfilePayload = (r: (typeof computedRows)[number]): BatchRoomBillingUpdate => {
      const liveMode = normalizeRoomWaterBillingMode(
        r.room.waterBillingType ?? r.room.waterBillingMode
      );
      const liveCustomWater =
        liveMode !== 'building_default' &&
        r.room.customWaterPrice !== undefined &&
        r.room.customWaterPrice !== null &&
        r.room.customWaterPrice >= 0
          ? Math.max(0, Number(r.room.customWaterPrice) || 0)
          : null;
      const liveWaterCfg = resolveRoomWaterConfig(r.room, building);
      const liveOcc = getEffectiveOccupants(r.room);
      const liveRent = resolveEffectiveRoomRent(r.room, billingMonth).effectiveRent;
      const liveServiceTotal =
        Math.max(0, r.room.serviceFee || 0) + r.parkingCalc.parkingFee;
      return {
        roomId: r.room.id,
        elecOld: r.elecOld,
        elecNew: r.elecNew,
        elecCostOverride: r.activeElecCostOverride !== null ? r.activeElecCostOverride : null,
        waterBillingMode: liveMode,
        waterBillingType: liveMode,
        customWaterPrice: liveCustomWater,
        waterOld: liveWaterCfg.mode === 'meter' ? r.waterOld : undefined,
        waterNew: liveWaterCfg.mode === 'meter' ? r.waterNew : undefined,
        waterQuota: liveWaterCfg.mode === 'per_person' ? liveOcc : undefined,
        waterCostOverride: null,
        rentPrice: liveRent,
        serviceTotal: liveServiceTotal,
        paymentStatus: r.paymentStatus,
      };
    };

    requestConfirm({
      title: 'Cập nhật kỳ đã thu theo hồ sơ phòng',
      subtitle: `${building.name.replace('Zin Home — ', '')} · Kỳ ${billingMonth}`,
      targetName:
        rowsToSync.length === 1
          ? `Phòng ${rowsToSync[0].room.code}`
          : `${rowsToSync.length} phòng đã thu/chốt có lệch hồ sơ`,
      tone: 'amber',
      changes: [
        {
          label: 'Dữ liệu áp dụng mới',
          from: 'Bản chụp hóa đơn cũ',
          to: 'Cách tính nước, giá thuê/giảm giá, số người & phí DV hiện tại',
        },
        {
          label: 'Chỉ số điện/nước & trạng thái thu',
          from: 'Giữ nguyên',
          to: 'Không thay đổi',
        },
      ],
      description: 'Chỉ áp dụng cho các phòng được chọn. Dữ liệu sẽ được tính lại và đồng bộ lên Cloud Firestore.',
      confirmLabel: 'Cập nhật theo hồ sơ phòng',
      onConfirm: async () => {
        setSavingAll(true);
        try {
          await batchUpdateRoomBilling(
            rowsToSync.map(buildProfilePayload),
            billingMonth,
            `Đã cập nhật ${rowsToSync.length} phòng kỳ ${billingMonth} theo hồ sơ phòng`
          );
          rowsToSync.forEach((r) => clearRoomDraft(r.room.id));
        } finally {
          setSavingAll(false);
        }
      },
    });
  };

  const updateRoomDraft = (roomId: string, patch: Partial<RowDraft>) => {
    setDraftsByMonth((prev) => {
      const monthDrafts = prev[billingMonth] || {};
      const existing = monthDrafts[roomId] || {};
      return {
        ...prev,
        [billingMonth]: {
          ...monthDrafts,
          [roomId]: {
            ...existing,
            ...patch,
          },
        },
      };
    });
  };

  const clearRoomDraft = (roomId: string) => {
    setDraftsByMonth((prev) => {
      const monthDrafts = prev[billingMonth];
      if (!monthDrafts || !monthDrafts[roomId]) return prev;
      const nextMonth = { ...monthDrafts };
      delete nextMonth[roomId];
      return {
        ...prev,
        [billingMonth]: nextMonth,
      };
    });
  };

  const handleResetDrafts = () => {
    setDraftsByMonth((prev) => {
      if (!prev[billingMonth]) return prev;
      const next = { ...prev };
      delete next[billingMonth];
      return next;
    });
    showToast(`Đã hoàn tác các thay đổi chưa lưu kỳ ${billingMonth}`);
  };

  const buildRowUpdatePayload = (
    row: (typeof computedRows)[number],
    paymentStatusOverride?: RoomPaymentStatus
  ): BatchRoomBillingUpdate => ({
    roomId: row.room.id,
    elecOld: row.elecOld,
    elecNew: row.elecNew,
    elecCostOverride:
      row.activeElecCostOverride !== null ? row.activeElecCostOverride : null,
    waterBillingMode: row.activeWaterBillingMode,
    waterBillingType: row.activeWaterBillingMode,
    customWaterPrice:
      row.activeWaterBillingMode === 'building_default' ||
      row.activeCustomWaterPrice === null
        ? null
        : row.activeCustomWaterPrice,
    waterOld: row.isMeterWater ? row.waterOld : undefined,
    waterNew: row.isMeterWater ? row.waterNew : undefined,
    waterQuota: row.isPerPersonWater ? row.waterQuota : undefined,
    waterCostOverride:
      row.activeWaterCostOverride !== null ? row.activeWaterCostOverride : null,
    rentPrice: row.rentPrice,
    serviceTotal: row.serviceTotal,
    paymentStatus: paymentStatusOverride ?? row.paymentStatus,
  });

  const handleSaveSingleRow = async (row: (typeof computedRows)[number]) => {
    if (!canCalcBilling || savingRowId || savingAll) return;
    if (row.hasInvalid) {
      showToast(
        `Phòng ${row.room.code} có chỉ số mới nhỏ hơn số cũ, vui lòng kiểm tra lại!`
      );
      focusInputByKey(
        row.elecInvalid ? `${row.room.id}:elecNew` : `${row.room.id}:waterNew`
      );
      return;
    }

    setSavingRowId(row.room.id);
    try {
      await batchUpdateRoomBilling(
        [buildRowUpdatePayload(row)],
        billingMonth,
        `Đã lưu phòng ${row.room.code} (${formatVND(row.calc.total)}) lên Cloud`
      );
      clearRoomDraft(row.room.id);
    } finally {
      setSavingRowId(null);
    }
  };

  const handleCopyZaloRow = async (row: (typeof computedRows)[number]) => {
    if (row.hasInvalid) {
      showToast(
        `Phòng ${row.room.code} có chỉ số mới nhỏ hơn số cũ, vui lòng kiểm tra lại trước khi gửi Zalo!`
      );
      focusInputByKey(
        row.elecInvalid ? `${row.room.id}:elecNew` : `${row.room.id}:waterNew`
      );
      return;
    }

    const bldShort = building.name.replace('Zin Home — ', '');
    const elecUnitPrice = building.defaultElecPrice ?? 3800;
    const monthLabel = formatMonthDisplay(billingMonth);

    const waterLine = row.isMeterWater
      ? `3. Tiền nước: ${row.waterNew} - ${row.waterOld} = ${row.calc.waterUsed} m³ × ${formatVND(
          row.waterConfig.unitPrice
        )} = ${formatVND(row.calc.waterCost)}`
      : row.isPerPersonWater
        ? `3. Tiền nước (khoán): ${row.waterQuota} người × ${formatVND(
            row.waterConfig.unitPrice
          )} = ${formatVND(row.calc.waterCost)}`
        : `3. Tiền nước (khoán tháng): ${formatVND(row.calc.waterCost)}`;

    const serviceParts = [`Phòng ${formatVND(row.rentPrice)}`];
    if (row.baseline.serviceFeeBase > 0) {
      serviceParts.push(`DV ${formatVND(row.baseline.serviceFeeBase)}`);
    }
    if (row.parkingCalc.vehicleCount > 0) {
      if (row.parkingCalc.parkingFee > 0) {
        serviceParts.push(
          `Xe ${formatVND(row.parkingCalc.parkingFee)} (${row.parkingCalc.vehicleCount} xe${
            row.parkingCalc.freeVehicles > 0
              ? `, miễn ${row.parkingCalc.freeVehicles}`
              : ''
          })`
        );
      } else {
        serviceParts.push(`Miễn phí ${row.parkingCalc.vehicleCount} xe`);
      }
    }

    const zaloMessage = [
      `THÔNG BÁO TIỀN PHÒNG THÁNG ${monthLabel} — ${row.room.code} (${bldShort})`,
      row.room.tenantName ? `Kính gửi anh/chị: ${row.room.tenantName}` : null,
      `--------------------------------`,
      `1. Tiền phòng & DV: ${formatVND(row.roomAndServiceTotal)} (${serviceParts.join(' · ')})`,
      `2. Tiền điện: ${row.elecNew} - ${row.elecOld} = ${row.calc.elecUsed} kWh × ${formatVND(
        elecUnitPrice
      )} = ${formatVND(row.calc.elecCost)}`,
      waterLine,
      `--------------------------------`,
      `TỔNG CỘNG THANH TOÁN: ${formatVND(row.calc.total)}`,
      `Vui lòng chuyển khoản thanh toán sớm giúp Zin Home. Xin cảm ơn!`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(zaloMessage);
      setCopiedZaloRoomId(row.room.id);
      showToast(`Đã sao chép phiếu báo tiền Zalo phòng ${row.room.code}`);
      setTimeout(() => {
        setCopiedZaloRoomId((prev) => (prev === row.room.id ? null : prev));
      }, 2200);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm trên trình duyệt này');
    }
  };

  const handleQuickTogglePayment = async (
    row: (typeof computedRows)[number]
  ) => {
    if (!canUpdatePayment) return;
    if (row.hasInvalid) {
      showToast(
        `Phòng ${row.room.code} có chỉ số mới nhỏ hơn số cũ, vui lòng kiểm tra lại!`
      );
      focusInputByKey(
        row.elecInvalid ? `${row.room.id}:elecNew` : `${row.room.id}:waterNew`
      );
      return;
    }

    const nextStatus: RoomPaymentStatus =
      row.paymentStatus === 'paid' ? 'upcoming' : 'paid';
    const currentLabel =
      row.paymentStatus === 'paid'
        ? 'Đã thu'
        : row.paymentStatus === 'debt'
          ? 'Nợ / Chưa thu'
          : 'Chưa thu';
    const nextLabel = nextStatus === 'paid' ? 'Đã thu' : 'Chưa thu';

    requestConfirm({
      title: 'Xác nhận đổi trạng thái thanh toán',
      subtitle: `${building.name.replace('Zin Home — ', '')} · Kỳ ${billingMonth}`,
      targetName: `Phòng ${row.room.code}${row.room.tenantName ? ` · ${row.room.tenantName}` : ''}`,
      tone: nextStatus === 'paid' ? 'teal' : 'amber',
      changes: [
        {
          label: `Thanh toán kỳ ${billingMonth}`,
          from: currentLabel,
          to: nextLabel,
        },
      ],
      description: (
        <span>
          Tổng số tiền kỳ này:{' '}
          <strong className="text-[#0F292E] tabular-nums">{formatVND(row.calc.total)}</strong>. Cập
          nhật trạng thái thanh toán lên Cloud Firestore?
        </span>
      ),
      onConfirm: async () => {
        await batchUpdateRoomBilling(
          [buildRowUpdatePayload(row, nextStatus)],
          billingMonth,
          nextStatus === 'paid'
            ? `Đã thu tiền phòng ${row.room.code} (${formatVND(row.calc.total)})`
            : `Chuyển phòng ${row.room.code} sang Chưa thu`
        );
        clearRoomDraft(row.room.id);
      },
    });
  };

  const handleSaveAllClosing = async () => {
    if (!canCalcBilling || savingAll) return;

    if (summary.invalidCount > 0) {
      showToast(
        `Có ${summary.invalidCount} phòng nhập số mới nhỏ hơn số cũ. Vui lòng kiểm tra ô tô đỏ!`
      );
      if (summary.firstInvalidKey) {
        focusInputByKey(summary.firstInvalidKey);
      }
      return;
    }

    const targetRows = computedRows.filter(
      (row) =>
        row.isDirty ||
        row.room.status === 'occupied' ||
        row.room.status === 'expiring' ||
        row.room.isPaidThisMonth
    );

    if (targetRows.length === 0) {
      showToast('Không có phòng nào đang ở hoặc có thay đổi để lưu');
      return;
    }

    const updates: BatchRoomBillingUpdate[] = targetRows.map((row) =>
      buildRowUpdatePayload(row)
    );

    setSavingAll(true);
    try {
      await batchUpdateRoomBilling(
        updates,
        billingMonth,
        `Đã lưu tất cả ${updates.length} phòng kỳ ${billingMonth} lên Cloud & Lịch sử phòng`
      );
      setDraftsByMonth((prev) => {
        const next = { ...prev };
        delete next[billingMonth];
        return next;
      });
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: Kỳ chốt sổ + Tổng dự kiến + Lịch sử + Lưu tất cả */}
      <div className="zin-card px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <label
              htmlFor="excel-billing-month"
              className="text-xs font-bold text-slate-700 whitespace-nowrap"
            >
              Kỳ chốt số:
            </label>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={!canGoPrevMonth}
                onClick={() => {
                  if (canGoPrevMonth) setBillingMonth(prevMonthKey);
                }}
                title={
                  canGoPrevMonth
                    ? `Xem tháng trước (${formatPeriodTMMYYYY(prevMonthKey)})`
                    : `Không có dữ liệu trước ${formatPeriodTMMYYYY(DEFAULT_MIN_REPORT_MONTH)}`
                }
                aria-label="Chuyển sang tháng trước"
                className="h-[38px] w-[32px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] disabled:opacity-35 disabled:cursor-not-allowed text-[#0F292E] inline-flex items-center justify-center shrink-0 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                id="excel-billing-month"
                type="month"
                min={DEFAULT_MIN_REPORT_MONTH}
                value={billingMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  if (val < DEFAULT_MIN_REPORT_MONTH) {
                    setBillingMonth(DEFAULT_MIN_REPORT_MONTH);
                    return;
                  }
                  const hasDocs = hasBuildingRecordedMonth(building.id, val, invoices, roomHistories);
                  const lockInfo = getBuildingPeriodLockStatus(building, val, hasDocs);
                  if (lockInfo.isPeriodLocked) {
                    showToast(lockInfo.lockedLabel);
                    return;
                  }
                  setBillingMonth(val);
                }}
                className="min-h-[38px] px-2 py-1 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
              />
              <button
                type="button"
                disabled={!canGoNextMonth}
                onClick={() => {
                  if (canGoNextMonth) setBillingMonth(nextMonthKey);
                }}
                title={
                  canGoNextMonth
                    ? `Xem tháng sau (${formatPeriodTMMYYYY(nextMonthKey)})`
                    : nextMonthLockStatus.lockedLabel
                }
                aria-label="Chuyển sang tháng sau"
                className="h-[38px] w-[32px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] disabled:opacity-35 disabled:cursor-not-allowed text-[#0F292E] inline-flex items-center justify-center shrink-0 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            {billingMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => setBillingMonth(currentMonthKey)}
                title={`Quay về kỳ hiện tại (${formatPeriodTMMYYYY(currentMonthKey)})`}
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="w-3 h-3 text-[#F59E0B] shrink-0" />
                <span>Kỳ hiện tại</span>
              </button>
            )}
            {currentMonthLockStatus.isPeriodLocked && (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap">
                <Lock className="w-3 h-3 shrink-0" />
                <span>{currentMonthLockStatus.lockedLabel}</span>
              </span>
            )}
          </div>

          <div className="h-5 w-px bg-[#D9EFF1] hidden sm:block" />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
            <span className="text-slate-600">
              Tổng dự kiến:{' '}
              <strong className="text-sm text-[#0FA9B3]">
                {formatVND(summary.totalBillable)}
              </strong>
            </span>
            {summary.dirtyCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                {summary.dirtyCount} dòng chưa lưu
              </span>
            )}
            {summary.invalidCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-semibold inline-flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                {summary.invalidCount} lỗi chỉ số
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap min-w-0 shrink-0">
          {summary.dirtyCount > 0 && (
            <button
              type="button"
              onClick={handleResetDrafts}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Hoàn tác</span>
            </button>
          )}

          {canCalcBilling && (
            <button
              type="button"
              disabled={savingAll || syncing || summary.invalidCount > 0}
              onClick={handleSaveAllClosing}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-[0_4px_12px_rgba(15,169,179,0.25)]"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingAll
                  ? 'Đang lưu...'
                  : summary.dirtyCount > 0
                    ? `Lưu tất cả (${summary.dirtyCount} thay đổi)`
                    : 'Lưu tất cả'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#0FA9B3] bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <History className="w-4 h-4 text-[#0FA9B3] shrink-0" />
            <span>Xem lịch sử các kỳ</span>
          </button>
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/85 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs tabular-nums min-w-0">
          <span className="inline-flex items-center gap-1.5 text-slate-600 whitespace-nowrap">
            <span>Đã chốt:</span>
            <strong className="text-[#0F292E]">
              {activePeriodStats.closedCount}/{activePeriodStats.totalRooms}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600 whitespace-nowrap">
            <span>Tổng tiền:</span>
            <strong className="text-[#0B8A93]">
              {formatVND(
                activePeriodStats.hasRecordedDocs
                  ? activePeriodStats.totalExpected
                  : summary.totalBillable
              )}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
            ·
          </span>
          {activePeriodStats.hasRecordedDocs ? (
            activePeriodStats.isFullyPaid ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Đã thu đủ</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Chưa thu: {activePeriodStats.unpaidCount} phòng
                  {activePeriodStats.unpaidAmount > 0
                    ? ` (${formatVND(activePeriodStats.unpaidAmount)})`
                    : ''}
                </span>
              </span>
            )
          ) : (
            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 text-[11px] font-semibold whitespace-nowrap">
              Chưa thu: —
            </span>
          )}
        </div>
      </div>

      {/* Drift guard banner for paid/locked periods */}
      {summary.driftedLockedCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-start gap-2 min-w-0 text-xs text-amber-900 leading-snug">
            <AlertCircle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
            <p className="min-w-0">
              Có <strong className="tabular-nums">{summary.driftedLockedCount}</strong> phòng{' '}
              <strong>đã thu / chốt kỳ {formatMonthDisplay(billingMonth)}</strong> khác với hồ sơ phòng mới (cách tính nước, giá thuê, số người hoặc phí DV). Hệ thống giữ nguyên số đã chốt.
            </p>
          </div>
          {canForceSyncLocked && (
            <button
              type="button"
              disabled={savingAll || syncing}
              onClick={() => handleSyncLockedRowsFromProfile()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>Cập nhật theo hồ sơ phòng</span>
            </button>
          )}
        </div>
      )}

      {/* Row above Table / Cards: Hint/Count on left + Column Picker + ViewModeIconToggle on right */}
      <div className="flex items-center justify-between gap-2 px-1 min-w-0">
        {displayMode === 'excel' ? (
          <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <span>
              Thứ tự cột: <strong className="text-[#0F292E]">Số mới → Số cũ</strong>.
            </span>
            <span className="hidden sm:inline">
              Nhấn{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0F292E] font-mono text-[10px]">
                Enter
              </kbd>{' '}
              /{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0F292E] font-mono text-[10px]">
                Tab
              </kbd>{' '}
              để nhảy xuống phòng tiếp theo, mũi tên ↑/↓ để di chuyển giữa các dòng.
            </span>
          </p>
        ) : (
          <span className="text-xs text-slate-500 font-medium truncate">
            Hiển thị <strong className="text-[#0F292E] tabular-nums">{rooms.length}</strong> phòng
          </span>
        )}
        <div className="flex items-center gap-1.5 shrink-0">
          {displayMode === 'excel' && (
            <div ref={colPickerRef} className="relative">
              <button
                type="button"
                aria-expanded={showColPicker}
                aria-label="Ẩn hoặc hiện cột bảng chốt điện nước"
                onClick={() => setShowColPicker((prev) => !prev)}
                className={`h-[34px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  showColPicker || !isAllColsVisible
                    ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                    : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                <span>Ẩn/hiện cột</span>
                {!isAllColsVisible && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                    {visibleCols.length}/{ALL_UTILITY_COL_KEYS.length}
                  </span>
                )}
              </button>

              {showColPicker && (
                <div
                  role="dialog"
                  aria-label="Chọn cột hiển thị"
                  className="absolute right-0 top-full mt-1.5 z-40 w-[min(320px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-lg p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-[#0F292E] truncate">
                        Cột hiển thị
                      </span>
                      <span className="text-[11px] font-semibold text-[#0B8A93] tabular-nums shrink-0">
                        ({visibleCols.length}/{ALL_UTILITY_COL_KEYS.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowColPicker(false)}
                      aria-label="Đóng bảng chọn cột"
                      className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Quick presets */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyVisibleCols(QUICK_FIELD_COL_KEYS)}
                      className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                        isQuickPresetActive
                          ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                          : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                      }`}
                    >
                      Ghi điện nước nhanh
                    </button>
                    <button
                      type="button"
                      onClick={() => applyVisibleCols(ALL_UTILITY_COL_KEYS)}
                      className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                        isAllColsVisible
                          ? 'bg-[#0FA9B3] border-[#0B8A93] text-white'
                          : 'bg-[#E6F7F8]/60 border-[#B2E5E8] hover:bg-[#E6F7F8] text-[#0B8A93]'
                      }`}
                    >
                      Hiện tất cả
                    </button>
                  </div>

                  {/* Pinned column notice */}
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] text-slate-600">
                    <Lock className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                    <span className="font-semibold text-[#0F292E]">1. Phòng</span>
                    <span>luôn hiển thị & ghim trái</span>
                  </div>

                  {/* Column toggles 2..11 */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {UTILITY_COLUMNS.map((col) => {
                      const active = visibleColsSet.has(col.key);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleUtilityCol(col.key)}
                          className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 text-left transition-colors min-w-0 ${
                            active
                              ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                              : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${
                              active
                                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {active && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span className="truncate">{col.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[10px] text-slate-400 leading-snug pt-1 border-t border-[#E6F2F3]">
                    Tự động lưu theo tài khoản. Ẩn cột không ảnh hưởng tính tiền, Lưu tất cả hay đồng bộ Cloud.
                  </p>
                </div>
              )}
            </div>
          )}

          {onChangeDisplayMode && (
            <ViewModeIconToggle
              value={displayMode === 'excel' ? 'table' : 'cards'}
              onChange={(next) =>
                onChangeDisplayMode(next === 'table' ? 'excel' : 'cards')
              }
              cardsLabel="Dạng thẻ"
              tableLabel="Dạng bảng"
              ariaLabel="Chế độ hiển thị chốt điện nước"
            />
          )}
        </div>
      </div>

      {displayMode === 'excel' ? (
        /* EXCEL-STYLE SPREADSHEET TABLE (COMPACT table-fixed + colgroup, SỐ MỚI TRƯỚC - SỐ CŨ SAU) */
        <div className="overflow-x-auto rounded-xl border border-[#D9EFF1] bg-white shadow-xs min-w-0">
          <table className={`w-full table-fixed border-collapse text-left ${tableMinWidthClass}`}>
            <colgroup>
              <col className="w-[124px] sm:w-[150px]" />
              {UTILITY_COLUMNS.map((col) =>
                visibleColsSet.has(col.key) ? (
                  <col key={col.key} className={col.colClass} />
                ) : null
              )}
              <col className="w-[174px]" />
            </colgroup>
            <thead>
              <tr className="bg-[#E6F7F8] text-[#0F292E] text-[10.5px] font-bold border-b border-[#B2E5E8]">
                {/* 1. Phòng (Always visible & sticky left) */}
                <th className="sticky left-0 z-20 bg-[#E6F7F8] px-1.5 sm:px-2 py-2 border-r border-[#B2E5E8] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.10)] whitespace-nowrap">
                  1. Phòng
                </th>
                {/* 2. Điện mới */}
                {visibleColsSet.has('elecNew') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap text-[#0B8A93]">
                    2. Điện mới
                  </th>
                )}
                {/* 3. Điện cũ */}
                {visibleColsSet.has('elecOld') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap">
                    3. Điện cũ
                  </th>
                )}
                {/* 4. kWh */}
                {visibleColsSet.has('kwh') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap">
                    4. kWh
                  </th>
                )}
                {/* 5. Tiền điện */}
                {visibleColsSet.has('elecCost') && (
                  <th className="px-1.5 py-2 border-r border-[#B2E5E8] text-right whitespace-nowrap">
                    5. Tiền điện
                  </th>
                )}
                {/* 6. Nước mới */}
                {visibleColsSet.has('waterNew') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap text-[#0B8A93]">
                    6. Nước mới
                  </th>
                )}
                {/* 7. Nước cũ */}
                {visibleColsSet.has('waterOld') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap">
                    7. Nước cũ
                  </th>
                )}
                {/* 8. Nước (SL) */}
                {visibleColsSet.has('waterQty') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap">
                    8. SL nước
                  </th>
                )}
                {/* 9. Tiền nước */}
                {visibleColsSet.has('waterCost') && (
                  <th className="px-1.5 py-2 border-r border-[#B2E5E8] text-right whitespace-nowrap">
                    9. Tiền nước
                  </th>
                )}
                {/* 10. Phòng & DV */}
                {visibleColsSet.has('roomService') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap">
                    10. Phòng & DV
                  </th>
                )}
                {/* 11. Tổng cộng */}
                {visibleColsSet.has('total') && (
                  <th className="px-1.5 py-2 border-r border-[#D9EFF1] text-right whitespace-nowrap">
                    11. Tổng cộng
                  </th>
                )}
                {/* 12. Thao tác */}
                <th className="px-1.5 py-2 text-center whitespace-nowrap">
                  12. Thao tác
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#D9EFF1] text-sm">
              {computedRows.map((row, rowIndex) => {
                const {
                  room,
                  waterConfig,
                  activeWaterBillingMode,
                  customWaterPriceStr,
                  isMeterWater,
                  isPerPersonWater,
                  parkingCalc,
                  baseline,
                  elecOldStr,
                  elecNewStr,
                  waterOldStr,
                  waterNewStr,
                  waterQuotaStr,
                  elecOld,
                  waterOld,
                  waterQuota,
                  rentPrice,
                  roomAndServiceTotal,
                  elecInvalid,
                  waterInvalid,
                  hasInvalid,
                  isDirty,
                  calc,
                  paymentStatus,
                  dueInfo,
                } = row;

                const statusMeta = ROOM_STATUS_META[room.status];
                const isPaid = paymentStatus === 'paid';
                const isOccupiedLike =
                  room.status === 'occupied' || room.status === 'expiring';
                const isRowSaving = savingRowId === room.id;
                const isZaloCopied = copiedZaloRoomId === room.id;

                // Opaque row background so sticky column never bleeds through on horizontal scroll
                const stickyBgClass = hasInvalid
                  ? 'bg-[#FFF1F2]'
                  : isDirty || dueInfo?.state === 'due_soon'
                    ? 'bg-[#FFFBEB]'
                    : dueInfo?.state === 'overdue'
                      ? 'bg-[#FFF1F2]'
                      : isPaid
                        ? 'bg-[#F0FDF4]'
                        : 'bg-white';

                const rowBgClass = hasInvalid
                  ? 'bg-rose-50/70'
                  : isDirty
                    ? 'bg-amber-50/60'
                    : dueInfo?.state === 'overdue'
                      ? 'bg-rose-50/50'
                      : dueInfo?.state === 'due_soon'
                        ? 'bg-amber-50/50'
                        : isPaid
                          ? 'bg-emerald-50/30'
                          : 'bg-white hover:bg-[#F4FAFB]/70';

                return (
                  <tr key={room.id} className={`transition-colors ${rowBgClass}`}>
                    {/* 1. Phòng (Sticky Left Column) */}
                    <td
                      className={`sticky left-0 z-10 px-1.5 sm:px-2 py-1.5 border-r border-[#B2E5E8] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.08)] align-middle min-w-0 ${stickyBgClass}`}
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenRoomDetail(room.id, 'utility_history')}
                          title={`Xem lịch sử điện nước theo kỳ · Phòng ${room.code}`}
                          className="font-bold text-[#0F292E] hover:text-[#0FA9B3] text-xs whitespace-nowrap text-left truncate transition-colors min-w-0 underline decoration-dotted decoration-[#0FA9B3]/40 underline-offset-2"
                        >
                          {room.code}
                        </button>
                        <span
                          className={`text-[9px] font-bold whitespace-nowrap shrink-0 ${statusMeta.textColor}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-600 truncate leading-tight mt-0.5">
                        {room.tenantName || 'Chưa có khách'}
                      </p>
                      <div className="flex items-center justify-between gap-1 mt-0.5 min-w-0">
                        <span
                          title={
                            baseline.isLockedSnapshot && baseline.hasProfileDrift
                              ? 'Đã thu kỳ này nhưng hồ sơ phòng đã đổi (không tự ghi đè)'
                              : `Thu ngày ${baseline.billingDay} · Cọc ${formatVND(baseline.depositAmount)}`
                          }
                          className={`text-[9px] truncate min-w-0 ${
                            baseline.isLockedSnapshot && baseline.hasProfileDrift
                              ? 'text-amber-700 font-bold'
                              : baseline.syncedFromProfile
                                ? 'text-[#0B8A93] font-semibold'
                                : 'text-slate-400'
                          }`}
                        >
                          {baseline.isLockedSnapshot && baseline.hasProfileDrift
                            ? 'Lệch hồ sơ'
                            : baseline.sourceLabel}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {baseline.isLockedSnapshot &&
                            baseline.hasProfileDrift &&
                            canForceSyncLocked && (
                              <button
                                type="button"
                                tabIndex={-1}
                                disabled={savingAll || syncing}
                                onClick={() => handleSyncLockedRowsFromProfile([row])}
                                title="Cập nhật dòng này theo hồ sơ phòng"
                                aria-label={`Cập nhật phòng ${room.code} theo hồ sơ phòng`}
                                className="w-4 h-4 rounded bg-amber-100 hover:bg-amber-200 text-amber-800 inline-flex items-center justify-center shrink-0"
                              >
                                <RefreshCw className="w-2.5 h-2.5" />
                              </button>
                            )}
                          {isOccupiedLike && (
                            <button
                              type="button"
                              tabIndex={-1}
                              disabled={!canUpdatePayment}
                              onClick={() => handleQuickTogglePayment(row)}
                              className={`text-[9px] font-bold px-1 py-px rounded border whitespace-nowrap shrink-0 leading-tight transition-colors ${
                                isPaid
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : paymentStatus === 'debt'
                                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                                    : 'bg-amber-50 border-amber-200 text-amber-800'
                              }`}
                            >
                              {isPaid ? 'Đã thu' : paymentStatus === 'debt' ? 'Nợ' : 'Chưa thu'}
                            </button>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* 2. Điện mới (Prominent first numeric input) */}
                    {visibleColsSet.has('elecNew') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] align-middle min-w-0">
                        <input
                          ref={registerInputRef(`${room.id}:elecNew`)}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          disabled={!canCalcBilling}
                          value={elecNewStr}
                          onWheel={(e) => e.currentTarget.blur()}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            updateRoomDraft(room.id, {
                              elecNewStr: e.target.value,
                              elecCostOverrideStr: null,
                            })
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'elecNew')}
                          aria-label={`Chỉ số điện mới phòng ${room.code}`}
                          className={`${INPUT_BASE_CLASS} border-2 ${
                            elecInvalid
                              ? 'border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-300'
                              : 'border-[#0FA9B3]/70 bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                          }`}
                        />
                        {elecInvalid && (
                          <p className="text-[9px] font-bold text-rose-600 text-right mt-0.5 truncate">
                            &lt; {elecOld}
                          </p>
                        )}
                      </td>
                    )}

                    {/* 3. Điện cũ (Right next to Điện mới for verification) */}
                    {visibleColsSet.has('elecOld') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] align-middle min-w-0">
                        <input
                          ref={registerInputRef(`${room.id}:elecOld`)}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          disabled={!canCalcBilling}
                          value={elecOldStr}
                          onWheel={(e) => e.currentTarget.blur()}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            updateRoomDraft(room.id, {
                              elecOldStr: e.target.value,
                              elecCostOverrideStr: null,
                            })
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'elecOld')}
                          aria-label={`Chỉ số điện cũ phòng ${room.code}`}
                          className={`${INPUT_BASE_CLASS} ${
                            elecInvalid
                              ? 'border-rose-400 bg-rose-50/70 text-rose-800 focus:ring-rose-200'
                              : 'border-[#D9EFF1] bg-[#F4FAFB] text-slate-600 focus:bg-white focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                          }`}
                        />
                      </td>
                    )}

                    {/* 4. kWh (Live difference) */}
                    {visibleColsSet.has('kwh') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] text-right align-middle tabular-nums min-w-0">
                        {elecInvalid ? (
                          <span className="text-[10px] font-bold text-rose-600 whitespace-nowrap">
                            Lỗi
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-[#0F292E] whitespace-nowrap">
                            {calc.elecUsed}
                          </span>
                        )}
                      </td>
                    )}

                    {/* 5. Tiền điện (Auto-calculated by building rate) */}
                    {visibleColsSet.has('elecCost') && (
                      <td className="px-1.5 py-1.5 border-r border-[#B2E5E8] text-right align-middle tabular-nums min-w-0">
                        <p className="text-xs font-bold text-[#0F292E] whitespace-nowrap">
                          {formatVND(calc.elecCost)}
                        </p>
                        <p className="text-[9.5px] text-slate-400 whitespace-nowrap truncate">
                          {formatVND(building.defaultElecPrice)}/kWh
                        </p>
                      </td>
                    )}

                    {/* 6. Nước mới (Số mới cho phòng đồng hồ; badge Khoán cho phòng khoán; kèm chuyển nhanh cách tính) */}
                    {visibleColsSet.has('waterNew') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] align-middle min-w-0">
                        <div className="space-y-1 min-w-0">
                          {isMeterWater ? (
                            <>
                              <input
                                ref={registerInputRef(`${room.id}:waterNew`)}
                                type="number"
                                inputMode="numeric"
                                min={0}
                                disabled={!canCalcBilling}
                                value={waterNewStr}
                                onWheel={(e) => e.currentTarget.blur()}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) =>
                                  updateRoomDraft(room.id, {
                                    waterNewStr: e.target.value,
                                    waterCostOverrideStr: null,
                                  })
                                }
                                onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterNew')}
                                aria-label={`Chỉ số nước mới phòng ${room.code}`}
                                className={`${INPUT_BASE_CLASS} border-2 ${
                                  waterInvalid
                                    ? 'border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-300'
                                    : 'border-[#0FA9B3]/70 bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                                }`}
                              />
                              {waterInvalid && (
                                <p className="text-[9px] font-bold text-rose-600 text-right truncate">
                                  &lt; {waterOld}
                                </p>
                              )}
                            </>
                          ) : isPerPersonWater ? (
                            <div
                              title="Phòng tính nước khoán theo đầu người"
                              className="min-h-[30px] px-1.5 py-0.5 rounded-md border border-[#D9EFF1] bg-[#E6F7F8]/60 text-[#0F292E] flex items-center justify-end gap-1 text-[10px] font-semibold min-w-0"
                            >
                              <Lock className="w-2.5 h-2.5 text-[#0FA9B3] shrink-0" />
                              <span className="truncate">Khoán · {waterQuota} ng</span>
                            </div>
                          ) : (
                            <div
                              title="Phòng tính nước khoán cố định theo tháng"
                              className="min-h-[30px] px-1.5 py-0.5 rounded-md border border-amber-200 bg-amber-50/70 text-amber-900 flex items-center justify-end gap-1 text-[10px] font-semibold min-w-0"
                            >
                              <Lock className="w-2.5 h-2.5 text-[#F59E0B] shrink-0" />
                              <span className="truncate">Khoán tháng</span>
                            </div>
                          )}

                          {canCalcBilling && (
                            <select
                              tabIndex={-1}
                              value={activeWaterBillingMode}
                              aria-label={`Cách tính nước phòng ${room.code}`}
                              title={`Cách tính nước (Mặc định: ${buildingDefaultShortLabel})`}
                              onChange={(e) => {
                                const nextMode = e.target.value as RoomWaterBillingMode;
                                updateRoomDraft(room.id, {
                                  waterBillingMode: nextMode,
                                  customWaterPriceStr:
                                    nextMode === 'building_default' ? null : undefined,
                                  waterCostOverrideStr: null,
                                });
                              }}
                              className="w-full min-w-0 px-1 py-0.5 rounded border border-[#D9EFF1] bg-white text-[10px] font-semibold text-slate-600 focus:outline-none focus:border-[#0FA9B3] cursor-pointer leading-tight"
                            >
                              <option value="building_default">
                                Mặc định ({buildingDefaultTinyLabel})
                              </option>
                              <option value="meter">Theo m³</option>
                              <option value="per_person">Khoán ng</option>
                              <option value="fixed_monthly">Khoán thg</option>
                            </select>
                          )}
                        </div>
                      </td>
                    )}

                    {/* 7. Nước cũ (Right next to Nước mới for verification) */}
                    {visibleColsSet.has('waterOld') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] align-middle min-w-0">
                        {isMeterWater ? (
                          <input
                            ref={registerInputRef(`${room.id}:waterOld`)}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            disabled={!canCalcBilling}
                            value={waterOldStr}
                            onWheel={(e) => e.currentTarget.blur()}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              updateRoomDraft(room.id, {
                                waterOldStr: e.target.value,
                                waterCostOverrideStr: null,
                              })
                            }
                            onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterOld')}
                            aria-label={`Chỉ số nước cũ phòng ${room.code}`}
                            className={`${INPUT_BASE_CLASS} ${
                              waterInvalid
                                ? 'border-rose-400 bg-rose-50/70 text-rose-800 focus:ring-rose-200'
                                : 'border-[#D9EFF1] bg-[#F4FAFB] text-slate-600 focus:bg-white focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                            }`}
                          />
                        ) : (
                          <div className="min-h-[34px] flex items-center justify-end text-xs text-slate-400 font-medium px-1">
                            —
                          </div>
                        )}
                      </td>
                    )}

                    {/* 8. Nước (SL) (m³ consumed, headcount, or monthly flat) */}
                    {visibleColsSet.has('waterQty') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] text-right align-middle tabular-nums min-w-0">
                        {isMeterWater ? (
                          waterInvalid ? (
                            <span className="text-[10px] font-bold text-rose-600 whitespace-nowrap">
                              Lỗi
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-[#0F292E] whitespace-nowrap">
                              {calc.waterUsed}
                              <span className="text-[10px] font-medium text-slate-500 ml-0.5">
                                m³
                              </span>
                            </span>
                          )
                        ) : isPerPersonWater ? (
                          <div className="flex items-center justify-end gap-0.5 min-w-0">
                            <input
                              ref={registerInputRef(`${room.id}:waterQuota`)}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              disabled={!canCalcBilling}
                              value={waterQuotaStr}
                              onWheel={(e) => e.currentTarget.blur()}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) =>
                                updateRoomDraft(room.id, {
                                  waterQuotaStr: e.target.value,
                                  waterCostOverrideStr: null,
                                })
                              }
                              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterQuota')}
                              aria-label={`Số người tính nước phòng ${room.code}`}
                              className="w-8 min-h-[30px] px-1 py-0.5 rounded border border-[#B2E5E8] bg-white text-[11px] font-mono font-bold text-right text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <span className="text-[10px] text-slate-500 font-medium shrink-0">
                              ng
                            </span>
                          </div>
                        ) : (
                          <span className="inline-block px-1 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[9.5px] font-semibold whitespace-nowrap">
                            1 thg
                          </span>
                        )}
                      </td>
                    )}

                    {/* 9. Tiền nước (Auto-calculated by m³, per-person, or fixed monthly) */}
                    {visibleColsSet.has('waterCost') && (
                      <td className="px-1.5 py-1.5 border-r border-[#B2E5E8] text-right align-middle tabular-nums min-w-0">
                        <p className="text-xs font-bold text-[#0F292E] whitespace-nowrap">
                          {formatVND(calc.waterCost)}
                        </p>
                        {activeWaterBillingMode === 'fixed_monthly' && canCalcBilling ? (
                          <input
                            type="number"
                            tabIndex={-1}
                            min={0}
                            step={10000}
                            value={customWaterPriceStr}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) =>
                              updateRoomDraft(room.id, {
                                customWaterPriceStr: e.target.value,
                                waterCostOverrideStr: null,
                              })
                            }
                            placeholder={`${building.waterPerRoomPrice ?? 150000}`}
                            aria-label={`Mức khoán nước tháng phòng ${room.code}`}
                            title="Nhập mức khoán riêng (để trống = dùng giá khoán phòng của tòa nhà)"
                            className="mt-0.5 w-full min-h-[24px] px-1 py-0.5 rounded border border-[#D9EFF1] bg-[#F4FAFB] focus:bg-white text-[9.5px] font-mono text-right text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        ) : (
                          <p className="text-[9.5px] text-slate-400 whitespace-nowrap truncate">
                            {isMeterWater
                              ? `${formatVND(waterConfig.unitPrice)}/m³`
                              : isPerPersonWater
                                ? `${formatVND(waterConfig.unitPrice)}/ng`
                                : `${formatVND(waterConfig.unitPrice)}/thg`}
                          </p>
                        )}
                      </td>
                    )}

                    {/* 10. Phòng & DV (Rent + Service + Parking after free vehicles) */}
                    {visibleColsSet.has('roomService') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] text-right align-middle tabular-nums min-w-0">
                        <p className="text-xs font-bold text-[#0F292E] whitespace-nowrap">
                          {formatVND(roomAndServiceTotal)}
                        </p>
                        <p
                          className="text-[9.5px] text-slate-500 leading-tight mt-0.5 line-clamp-2"
                          title={`Phòng ${formatVND(rentPrice)}${
                            baseline.serviceFeeBase > 0
                              ? ` · DV ${formatVND(baseline.serviceFeeBase)}`
                              : ''
                          }${
                            parkingCalc.vehicleCount > 0
                              ? parkingCalc.parkingFee > 0
                                ? ` · Xe ${formatVND(parkingCalc.parkingFee)}`
                                : ` · Miễn ${parkingCalc.vehicleCount} xe`
                              : ''
                          } · Thu ngày ${baseline.billingDay} · Cọc ${formatVND(baseline.depositAmount)}`}
                        >
                          P {formatVND(rentPrice)}
                          {row.isPromoRow && (
                            <span className="ml-0.5 inline-flex items-center px-1 rounded bg-[#FEF3C7] text-[#92400E] text-[8.5px] font-bold">
                              Giảm giá
                            </span>
                          )}
                          {row.isPromoRow && row.promoOriginalRent > 0 && (
                            <span className="ml-0.5 line-through text-slate-400">
                              {formatVND(row.promoOriginalRent)}
                            </span>
                          )}
                          {baseline.serviceFeeBase > 0
                            ? ` · DV ${formatVND(baseline.serviceFeeBase)}`
                            : ''}
                          {parkingCalc.vehicleCount > 0 &&
                            (parkingCalc.parkingFee > 0
                              ? ` · Xe ${formatVND(parkingCalc.parkingFee)}`
                              : ` · Miễn ${parkingCalc.vehicleCount} xe`)}
                        </p>
                      </td>
                    )}

                    {/* 11. Tổng cộng (Real-time Điện + Nước + Phòng & DV) */}
                    {visibleColsSet.has('total') && (
                      <td className="px-1.5 py-1.5 border-r border-[#D9EFF1] text-right align-middle tabular-nums min-w-0">
                        <span
                          className={`text-xs font-bold whitespace-nowrap ${
                            hasInvalid ? 'text-rose-600' : 'text-[#0FA9B3]'
                          }`}
                        >
                          {formatVND(calc.total)}
                        </span>
                        {isDirty && (
                          <span className="block text-[9.5px] font-semibold text-amber-700 leading-tight mt-0.5">
                            Chưa lưu
                          </span>
                        )}
                      </td>
                    )}

                    {/* 12. Thao tác (Lưu nhanh từng dòng + Copy Zalo) */}
                    <td className="px-1.5 py-1.5 align-middle min-w-0">
                      <div className="flex items-center justify-center gap-1 flex-nowrap">
                        {canCalcBilling && (
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={isRowSaving || savingAll || hasInvalid}
                            onClick={() => handleSaveSingleRow(row)}
                            title={`Lưu chỉ số & hóa đơn phòng ${room.code}`}
                            className={`h-[30px] px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-0.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                              isDirty
                                ? 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                                : 'bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93]'
                            }`}
                          >
                            <Save className="w-3 h-3 shrink-0" />
                            <span>{isRowSaving ? '...' : 'Lưu'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleCopyZaloRow(row)}
                          title={`Sao chép phiếu báo tiền Zalo phòng ${room.code}`}
                          className={`h-[30px] px-1.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-0.5 transition-colors whitespace-nowrap shrink-0 ${
                            isZaloCopied
                              ? 'bg-emerald-600 border-emerald-700 text-white'
                              : 'bg-white border-amber-200 hover:bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isZaloCopied ? (
                            <>
                              <Check className="w-3 h-3 shrink-0" />
                              <span>Đã copy</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3 shrink-0 text-[#F59E0B]" />
                              <span>Copy Zalo</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => onOpenRoomDetail(room.id)}
                          title={`Mở chi tiết phòng ${room.code}`}
                          aria-label={`Mở chi tiết phòng ${room.code}`}
                          className="h-[30px] w-[28px] rounded-md bg-white border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-600 inline-flex items-center justify-center transition-colors shrink-0"
                        >
                          <Edit3 className="w-3 h-3 text-[#0FA9B3]" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* DẠNG THẺ CHỐT ĐIỆN NƯỚC (Bố cục 4 hàng siêu gọn, vẫn giữ Số mới trước Số cũ & chung state nháp) */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {computedRows.map((row, rowIndex) => {
            const {
              room,
              waterConfig,
              activeWaterBillingMode,
              customWaterPriceStr,
              isMeterWater,
              isPerPersonWater,
              parkingCalc,
              elecOldStr,
              elecNewStr,
              waterOldStr,
              waterNewStr,
              waterQuotaStr,
              elecOld,
              waterOld,
              waterQuota,
              roomAndServiceTotal,
              elecInvalid,
              waterInvalid,
              hasInvalid,
              isDirty,
              calc,
              paymentStatus,
            } = row;

            const statusMeta = ROOM_STATUS_META[room.status];
            const isPaid = paymentStatus === 'paid';
            const isOccupiedLike =
              room.status === 'occupied' || room.status === 'expiring';
            const isRowSaving = savingRowId === room.id;
            const isZaloCopied = copiedZaloRoomId === room.id;

            const compactInputClass =
              'w-full min-w-0 h-[30px] px-1.5 rounded-md text-xs font-mono font-bold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]/25 transition-colors disabled:bg-slate-100 disabled:text-slate-400';

            return (
              <article
                key={room.id}
                className={`zin-card p-2.5 sm:p-3 flex flex-col gap-1.5 min-w-0 max-w-full overflow-hidden ${
                  hasInvalid
                    ? 'border-2 border-rose-400 bg-rose-50/40'
                    : isDirty
                      ? 'border-2 border-amber-400 bg-amber-50/25'
                      : ''
                }`}
              >
                {/* Hàng 1: Mã phòng + trạng thái + tên khách | Badge trạng thái thu */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onOpenRoomDetail(room.id, 'utility_history')}
                      title={`Xem lịch sử điện nước theo kỳ · Phòng ${room.code}`}
                      className="text-sm font-bold text-[#0F292E] hover:text-[#0FA9B3] transition-colors shrink-0 tabular-nums underline decoration-dotted decoration-[#0FA9B3]/40 underline-offset-2"
                    >
                      {room.code}
                    </button>
                    <span
                      className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${statusMeta.textColor}`}
                    >
                      · {statusMeta.label}
                    </span>
                    {room.tenantName && (
                      <span className="text-[11px] text-slate-600 truncate min-w-0">
                        · {room.tenantName}
                      </span>
                    )}
                    {isDirty && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0 whitespace-nowrap">
                        Chưa lưu
                      </span>
                    )}
                    {!isDirty && row.baseline.isLockedSnapshot && row.baseline.hasProfileDrift && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold shrink-0 whitespace-nowrap">
                        Lệch hồ sơ
                      </span>
                    )}
                  </div>

                  {isOccupiedLike && (
                    <button
                      type="button"
                      disabled={!canUpdatePayment}
                      onClick={() => handleQuickTogglePayment(row)}
                      className={`min-h-[26px] px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                        isPaid
                          ? 'bg-emerald-600 border-emerald-700 text-white'
                          : paymentStatus === 'debt'
                            ? 'bg-rose-50 border-rose-300 text-rose-800'
                            : 'bg-amber-50 border-amber-300 text-amber-800'
                      }`}
                    >
                      {isPaid ? 'Đã thu' : paymentStatus === 'debt' ? 'Nợ' : 'Chờ đóng'}
                    </button>
                  )}
                </div>

                {/* Hàng 2: Điện (Mới | Cũ nằm ngang gọn, kết quả căn phải) */}
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1 pt-1.5 border-t border-[#E6F2F3] min-w-0">
                  <div className="flex items-center gap-1 min-w-0 shrink-0">
                    <Zap className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    <span className="text-[11px] font-bold text-[#0F292E] whitespace-nowrap">
                      Điện{' '}
                      <span className="font-medium text-slate-500">
                        ({formatVND(building.defaultElecPrice)}/kWh)
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-1 justify-end min-w-0">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[10px] font-semibold text-[#0B8A93] shrink-0">
                        Mới
                      </span>
                      <input
                        ref={registerInputRef(`${room.id}:elecNew`)}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={`Điện mới phòng ${room.code}`}
                        disabled={!canCalcBilling}
                        value={elecNewStr}
                        onWheel={(e) => e.currentTarget.blur()}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          updateRoomDraft(room.id, {
                            elecNewStr: e.target.value,
                            elecCostOverrideStr: null,
                          })
                        }
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'elecNew')}
                        className={`${compactInputClass} w-[58px] sm:w-[66px] border ${
                          elecInvalid
                            ? 'border-rose-500 bg-rose-50 text-rose-800'
                            : 'border-[#0FA9B3]/70 bg-white text-[#0F292E]'
                        }`}
                      />
                    </div>
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[10px] font-medium text-slate-500 shrink-0">
                        Cũ
                      </span>
                      <input
                        ref={registerInputRef(`${room.id}:elecOld`)}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={`Điện cũ phòng ${room.code}`}
                        disabled={!canCalcBilling}
                        value={elecOldStr}
                        onWheel={(e) => e.currentTarget.blur()}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          updateRoomDraft(room.id, {
                            elecOldStr: e.target.value,
                            elecCostOverrideStr: null,
                          })
                        }
                        onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'elecOld')}
                        className={`${compactInputClass} w-[58px] sm:w-[66px] border ${
                          elecInvalid
                            ? 'border-rose-400 bg-rose-50/70 text-rose-800'
                            : 'border-[#D9EFF1] bg-white text-slate-600'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-bold tabular-nums text-right whitespace-nowrap shrink-0 min-w-[78px] ${
                        elecInvalid ? 'text-rose-600' : 'text-[#0FA9B3]'
                      }`}
                    >
                      {elecInvalid
                        ? `Lỗi (<${elecOld})`
                        : `${calc.elecUsed} kWh · ${formatVND(calc.elecCost)}`}
                    </span>
                  </div>
                </div>

                {/* Hàng 3: Nước / Khoán (Dropdown + input nằm ngang gọn, kết quả căn phải) */}
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1 pt-1.5 border-t border-[#E6F2F3] min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <Droplets className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                    {canCalcBilling ? (
                      <select
                        value={activeWaterBillingMode}
                        aria-label={`Cách tính nước phòng ${room.code}`}
                        onChange={(e) => {
                          const nextMode = e.target.value as RoomWaterBillingMode;
                          updateRoomDraft(room.id, {
                            waterBillingMode: nextMode,
                            customWaterPriceStr:
                              nextMode === 'building_default' ? null : undefined,
                            waterCostOverrideStr: null,
                          });
                        }}
                        className="h-[30px] min-w-0 max-w-[168px] flex-1 px-1.5 py-0.5 rounded-md border border-[#D9EFF1] bg-white text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-[#0FA9B3]"
                      >
                        <option value="building_default">
                          Mặc định ({buildingDefaultShortLabel})
                        </option>
                        <option value="meter">Đồng hồ (m³)</option>
                        <option value="per_person">Khoán người</option>
                        <option value="fixed_monthly">Khoán tháng</option>
                      </select>
                    ) : (
                      <span className="text-[11px] font-bold text-[#0F292E] truncate">
                        {isMeterWater
                          ? `Nước (${formatVND(waterConfig.unitPrice)}/m³)`
                          : isPerPersonWater
                            ? `Khoán người (${formatVND(waterConfig.unitPrice)}/ng)`
                            : `Khoán tháng (${formatVND(waterConfig.unitPrice)})`}
                      </span>
                    )}

                    {isMeterWater ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-semibold text-[#0B8A93]">Mới</span>
                        <input
                          ref={registerInputRef(`${room.id}:waterNew`)}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          aria-label={`Nước mới phòng ${room.code}`}
                          disabled={!canCalcBilling}
                          value={waterNewStr}
                          onWheel={(e) => e.currentTarget.blur()}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            updateRoomDraft(room.id, {
                              waterNewStr: e.target.value,
                              waterCostOverrideStr: null,
                            })
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterNew')}
                          className={`${compactInputClass} w-[50px] sm:w-[56px] border ${
                            waterInvalid
                              ? 'border-rose-500 bg-rose-50 text-rose-800'
                              : 'border-[#0FA9B3]/70 bg-white text-[#0F292E]'
                          }`}
                        />
                        <span className="text-[10px] font-medium text-slate-500">Cũ</span>
                        <input
                          ref={registerInputRef(`${room.id}:waterOld`)}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          aria-label={`Nước cũ phòng ${room.code}`}
                          disabled={!canCalcBilling}
                          value={waterOldStr}
                          onWheel={(e) => e.currentTarget.blur()}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            updateRoomDraft(room.id, {
                              waterOldStr: e.target.value,
                              waterCostOverrideStr: null,
                            })
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterOld')}
                          className={`${compactInputClass} w-[50px] sm:w-[56px] border ${
                            waterInvalid
                              ? 'border-rose-400 bg-rose-50/70 text-rose-800'
                              : 'border-[#D9EFF1] bg-white text-slate-600'
                          }`}
                        />
                      </div>
                    ) : isPerPersonWater ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] font-medium text-slate-500 whitespace-nowrap">
                          Số người
                        </span>
                        <input
                          ref={registerInputRef(`${room.id}:waterQuota`)}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          aria-label={`Số người nước phòng ${room.code}`}
                          disabled={!canCalcBilling}
                          value={waterQuotaStr}
                          onWheel={(e) => e.currentTarget.blur()}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            updateRoomDraft(room.id, {
                              waterQuotaStr: e.target.value,
                              waterCostOverrideStr: null,
                            })
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterQuota')}
                          className={`${compactInputClass} w-11 border border-[#B2E5E8] bg-white text-[#0F292E]`}
                        />
                      </div>
                    ) : activeWaterBillingMode === 'fixed_monthly' && canCalcBilling ? (
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        aria-label={`Giá khoán tháng phòng ${room.code}`}
                        value={customWaterPriceStr}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) =>
                          updateRoomDraft(room.id, {
                            customWaterPriceStr: e.target.value,
                            waterCostOverrideStr: null,
                          })
                        }
                        placeholder={`${building.waterPerRoomPrice ?? 150000}`}
                        className={`${compactInputClass} w-[88px] border border-[#B2E5E8] bg-white text-[#0F292E] shrink-0`}
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800 shrink-0">
                        <Lock className="w-3 h-3 text-[#F59E0B]" />
                        <span>Khoán</span>
                      </span>
                    )}
                  </div>

                  <span
                    className={`text-[11px] font-bold tabular-nums text-right whitespace-nowrap shrink-0 ml-auto ${
                      waterInvalid ? 'text-rose-600' : 'text-[#0FA9B3]'
                    }`}
                  >
                    {isMeterWater
                      ? waterInvalid
                        ? `Lỗi (<${waterOld})`
                        : `${calc.waterUsed} m³ · ${formatVND(calc.waterCost)}`
                      : isPerPersonWater
                        ? `${waterQuota} người · ${formatVND(calc.waterCost)}`
                        : `1 tháng · ${formatVND(calc.waterCost)}`}
                  </span>
                </div>

                {/* Hàng 4: Phòng & DV + Tổng cộng | 2 nút Lưu & Copy Zalo cùng 1 hàng */}
                <div className="pt-1.5 border-t border-[#D9EFF1] flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums min-w-0">
                    <span className="text-slate-500 whitespace-nowrap">
                      Phòng & DV:{' '}
                      <strong className="text-[#0F292E]">
                        {formatVND(roomAndServiceTotal)}
                      </strong>
                    </span>
                    {parkingCalc.vehicleCount > 0 && (
                      <span className="text-[10px] text-slate-400 whitespace-nowrap">
                        {parkingCalc.parkingFee > 0
                          ? `Xe ${formatVND(parkingCalc.parkingFee)}`
                          : `Free ${parkingCalc.vehicleCount} xe`}
                      </span>
                    )}
                    <span className="whitespace-nowrap inline-flex items-baseline gap-1">
                      <span className="text-slate-500">Tổng:</span>
                      <strong
                        className={`text-sm font-extrabold ${
                          hasInvalid ? 'text-rose-600' : 'text-[#0FA9B3]'
                        }`}
                      >
                        {formatVND(calc.total)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    {canCalcBilling && (
                      <button
                        type="button"
                        disabled={isRowSaving || savingAll || hasInvalid}
                        onClick={() => handleSaveSingleRow(row)}
                        className={`h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-50 whitespace-nowrap ${
                          isDirty
                            ? 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                            : 'bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93]'
                        }`}
                      >
                        <Save className="w-3 h-3 shrink-0" />
                        <span>{isRowSaving ? 'Lưu...' : 'Lưu'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyZaloRow(row)}
                      className={`h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                        isZaloCopied
                          ? 'bg-emerald-600 border-emerald-700 text-white'
                          : 'bg-white border-amber-200 hover:bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isZaloCopied ? (
                        <>
                          <Check className="w-3 h-3 shrink-0" />
                          <span>Đã copy</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-[#F59E0B] shrink-0" />
                          <span>Copy Zalo</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <UtilityHistoryModal
        open={showHistoryModal}
        buildingId={building.id}
        buildingName={building.name}
        activeMonth={billingMonth}
        currentMonth={currentMonthKey}
        rows={buildingHistoryRows}
        roomRows={buildingRoomHistoryRows}
        onClose={() => setShowHistoryModal(false)}
        onSelectMonth={(mk) => setBillingMonth(mk)}
        onOpenRoomDetail={(roomId) => onOpenRoomDetail(roomId, 'utility_history')}
      />
    </div>
  );
}
