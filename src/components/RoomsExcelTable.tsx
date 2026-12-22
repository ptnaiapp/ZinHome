import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Droplets,
  Edit3,
  Lock,
  RotateCcw,
  Save,
  Zap,
} from 'lucide-react';
import {
  Building,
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
  getEffectiveOccupants,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
  normalizeBuildingWaterMode,
  normalizeRoomWaterBillingMode,
  resolveEffectiveRoomRent,
  resolveRoomWaterConfig,
} from '../types';
import { BatchRoomBillingUpdate, useStore } from '../context/StoreContext';
import { useConfirmAction } from './ConfirmDeleteModal';
import { ViewModeIconToggle } from './ViewModeIconToggle';

export type ClosingDisplayMode = 'excel' | 'cards';

interface RoomsExcelTableProps {
  rooms: Room[];
  building: Building;
  billingMonth?: string;
  onChangeBillingMonth?: (month: string) => void;
  onOpenRoomDetail: (roomId: string) => void;
  displayMode?: ClosingDisplayMode;
  onChangeDisplayMode?: (mode: ClosingDisplayMode) => void;
}

type CellField = 'elecNew' | 'elecOld' | 'waterNew' | 'waterOld' | 'waterQuota';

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
  waterMode: WaterMode,
  parkingFeePolicy: number,
  billingMonth: string,
  currentMonthKey: string,
  invoices: RoomInvoice[],
  roomHistories: RoomHistoryRecord[]
): RoomBaseline {
  const roomOccupants =
    room.waterQuota !== undefined ? room.waterQuota : getEffectiveOccupants(room);
  const currentServiceBase = Math.max(0, room.serviceFee || 0);
  const currentServiceTotal = currentServiceBase + parkingFeePolicy;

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
      waterQuota: Math.max(0, roomOccupants),
      waterCostOverride:
        room.waterCostOverride !== undefined && room.waterCostOverride >= 0
          ? room.waterCostOverride
          : null,
      rentPrice: resolveEffectiveRoomRent(room, billingMonth).effectiveRent,
      serviceFeeBase: currentServiceBase,
      parkingFee: parkingFeePolicy,
      serviceTotal: Math.max(0, currentServiceTotal),
      sourceLabel: exactInv || exactHist ? `Kỳ ${billingMonth}` : 'Kỳ hiện tại',
    };
  }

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
        : currentCustomWaterPrice;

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
      waterQuota: Math.max(
        0,
        exactInv?.waterQuota ??
          exactHist?.waterQuota ??
          exactInv?.occupants ??
          exactHist?.occupants ??
          roomOccupants
      ),
      waterCostOverride:
        exactInv?.waterCostOverride !== undefined && exactInv.waterCostOverride >= 0
          ? exactInv.waterCostOverride
          : exactHist?.waterCostOverride !== undefined && exactHist.waterCostOverride >= 0
            ? exactHist.waterCostOverride
            : null,
      rentPrice: Math.max(0, exactInv?.rentPrice ?? exactHist?.rentPrice ?? room.rentPrice),
      serviceFeeBase: invServiceBase,
      parkingFee: invParking,
      serviceTotal: Math.max(0, invServiceBase + invParking),
      sourceLabel: `Đã lưu kỳ ${billingMonth}`,
    };
  }

  type PriorSnapshot = {
    monthKey: string;
    elecNew: number;
    waterNew: number;
    waterQuota?: number;
    occupants?: number;
    rentPrice?: number;
    serviceFee?: number;
  };

  const priorCandidates: PriorSnapshot[] = [];
  roomInvoices.forEach((inv) => {
    if (inv.monthKey < billingMonth) {
      priorCandidates.push({
        monthKey: inv.monthKey,
        elecNew: inv.elecNew,
        waterNew: inv.waterNew,
        waterQuota: inv.waterQuota,
        occupants: inv.occupants,
        rentPrice: inv.rentPrice,
        serviceFee: inv.serviceFee,
      });
    }
  });
  roomInvoiceHistories.forEach((h) => {
    if (h.monthKey && h.monthKey < billingMonth) {
      priorCandidates.push({
        monthKey: h.monthKey,
        elecNew: h.elecNew ?? room.elecNew,
        waterNew: h.waterNew ?? room.waterNew,
        waterQuota: h.waterQuota,
        occupants: h.occupants,
        rentPrice: h.rentPrice,
        serviceFee: h.serviceFee,
      });
    }
  });

  priorCandidates.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  const bestPrior = priorCandidates[0];

  if (bestPrior) {
    const carriedElec = Math.max(0, bestPrior.elecNew);
    const carriedWater = Math.max(0, bestPrior.waterNew);
    const priorBaseService = Math.max(0, bestPrior.serviceFee ?? room.serviceFee ?? 0);

    return {
      elecOld: carriedElec,
      elecNew: carriedElec,
      elecCostOverride: null,
      waterBillingMode: currentWaterBillingMode,
      customWaterPrice: currentCustomWaterPrice,
      waterOld: waterMode === 'meter' ? carriedWater : Math.max(0, room.waterOld || 0),
      waterNew: waterMode === 'meter' ? carriedWater : Math.max(0, room.waterNew || 0),
      waterQuota: Math.max(
        0,
        bestPrior.waterQuota ?? bestPrior.occupants ?? roomOccupants
      ),
      waterCostOverride: null,
      rentPrice: resolveEffectiveRoomRent(room, billingMonth).isPromoActive
        ? resolveEffectiveRoomRent(room, billingMonth).effectiveRent
        : Math.max(0, bestPrior.rentPrice ?? room.rentPrice),
      serviceFeeBase: priorBaseService,
      parkingFee: parkingFeePolicy,
      serviceTotal: Math.max(0, priorBaseService + parkingFeePolicy),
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
    waterQuota: Math.max(0, roomOccupants),
    waterCostOverride: null,
    rentPrice: resolveEffectiveRoomRent(room, billingMonth).effectiveRent,
    serviceFeeBase: currentServiceBase,
    parkingFee: parkingFeePolicy,
    serviceTotal: Math.max(0, currentServiceTotal),
    sourceLabel: carryForward ? 'Chuyển từ kỳ hiện tại' : 'Số liệu phòng',
  };
}

const INPUT_BASE_CLASS =
  'w-full min-h-[38px] px-2 py-1 rounded-lg border text-xs sm:text-sm font-mono font-semibold tabular-nums text-right focus:outline-none focus:ring-2 transition-colors disabled:bg-slate-100 disabled:text-slate-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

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

  const currentMonthKey = useMemo(() => getDefaultMonthKey(), []);
  const [internalBillingMonth, setInternalBillingMonth] = useState<string>(currentMonthKey);
  const billingMonth =
    controlledBillingMonth && /^\d{4}-\d{2}$/.test(controlledBillingMonth)
      ? controlledBillingMonth
      : internalBillingMonth;
  const setBillingMonth = (nextMonth: string) => {
    setInternalBillingMonth(nextMonth);
    onChangeBillingMonth?.(nextMonth);
  };

  const [draftsByMonth, setDraftsByMonth] = useState<
    Record<string, Record<string, RowDraft>>
  >({});
  const [savingAll, setSavingAll] = useState(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [copiedZaloRoomId, setCopiedZaloRoomId] = useState<string | null>(null);

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const currentDrafts = draftsByMonth[billingMonth] || {};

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
      const initialWaterConfig = resolveRoomWaterConfig(room, building);

      const baseline = getRoomBaselineForMonth(
        room,
        initialWaterConfig.mode,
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

      const paymentStatus = getRoomPaymentStatus(room);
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

    computedRows.forEach((row) => {
      if (row.isDirty) dirtyCount += 1;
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
        row.room.isPaidThisMonth
      ) {
        totalBillable += row.calc.total;
      }
    });

    return { dirtyCount, invalidCount, totalBillable, firstInvalidKey };
  }, [computedRows]);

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
      {/* Toolbar: Kỳ chốt sổ + Tổng dự kiến + Lưu tất cả */}
      <div className="zin-card px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="excel-billing-month"
              className="text-xs font-bold text-slate-700 whitespace-nowrap"
            >
              Kỳ chốt sổ:
            </label>
            <input
              id="excel-billing-month"
              type="month"
              value={billingMonth}
              onChange={(e) => {
                if (e.target.value) setBillingMonth(e.target.value);
              }}
              className="min-h-[38px] px-2.5 py-1 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            />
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
        </div>
      </div>

      {/* Row above Table / Cards: Hint/Count on left + icon-only ViewModeIconToggle on right */}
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

      {displayMode === 'excel' ? (
        /* EXCEL-STYLE SPREADSHEET TABLE (12 EXACT COLUMNS: SỐ MỚI TRƯỚC - SỐ CŨ SAU) */
        <div className="overflow-x-auto rounded-xl border border-[#D9EFF1] bg-white shadow-xs">
          <table className="w-full border-collapse text-left min-w-[1440px]">
            <thead>
              <tr className="bg-[#E6F7F8] text-[#0F292E] text-[11px] font-bold border-b border-[#B2E5E8]">
                {/* 1. Phòng */}
                <th className="sticky left-0 z-20 bg-[#E6F7F8] px-3 py-3 border-r border-[#B2E5E8] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.10)] min-w-[162px] sm:min-w-[186px]">
                  1. Phòng
                </th>
                {/* 2. Điện mới */}
                <th className="px-2 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[112px] text-[#0B8A93]">
                  2. Điện mới
                </th>
                {/* 3. Điện cũ */}
                <th className="px-2 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[94px]">
                  3. Điện cũ
                </th>
                {/* 4. kWh */}
                <th className="px-2 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[78px]">
                  4. kWh
                </th>
                {/* 5. Tiền điện */}
                <th className="px-2.5 py-3 border-r border-[#B2E5E8] text-right whitespace-nowrap w-[118px]">
                  5. Tiền điện
                </th>
                {/* 6. Nước mới */}
                <th className="px-2 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[124px] text-[#0B8A93]">
                  6. Nước mới
                </th>
                {/* 7. Nước cũ */}
                <th className="px-2 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[94px]">
                  7. Nước cũ
                </th>
                {/* 8. Nước (SL) */}
                <th className="px-2 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[94px]">
                  8. Nước (SL)
                </th>
                {/* 9. Tiền nước */}
                <th className="px-2.5 py-3 border-r border-[#B2E5E8] text-right whitespace-nowrap w-[114px]">
                  9. Tiền nước
                </th>
                {/* 10. Phòng & DV */}
                <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[166px]">
                  10. Phòng & DV
                </th>
                {/* 11. Tổng cộng */}
                <th className="px-3 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[128px]">
                  11. Tổng cộng
                </th>
                {/* 12. Thao tác */}
                <th className="px-2.5 py-3 text-center whitespace-nowrap w-[206px]">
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
                      className={`sticky left-0 z-10 px-3 py-2.5 border-r border-[#B2E5E8] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.08)] align-middle ${stickyBgClass}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenRoomDetail(room.id)}
                          className="font-bold text-[#0F292E] hover:text-[#0FA9B3] text-sm whitespace-nowrap text-left transition-colors"
                        >
                          {room.code}
                        </button>
                        <span
                          className={`text-[10px] font-bold whitespace-nowrap ${statusMeta.textColor}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5 max-w-[162px]">
                        {room.tenantName || 'Chưa có khách thuê'}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[10px] text-slate-400 truncate">
                          {baseline.sourceLabel}
                        </span>
                        {isOccupiedLike && (
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={!canUpdatePayment}
                            onClick={() => handleQuickTogglePayment(row)}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border transition-colors ${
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
                    </td>

                    {/* 2. Điện mới (Prominent first numeric input) */}
                    <td className="px-2 py-2 border-r border-[#D9EFF1] align-middle">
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
                        <p className="text-[10px] font-bold text-rose-600 text-right mt-1 whitespace-nowrap">
                          Mới &lt; cũ ({elecOld})
                        </p>
                      )}
                    </td>

                    {/* 3. Điện cũ (Right next to Điện mới for verification) */}
                    <td className="px-2 py-2 border-r border-[#D9EFF1] align-middle">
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

                    {/* 4. kWh (Live difference) */}
                    <td className="px-2 py-2 border-r border-[#D9EFF1] text-right align-middle tabular-nums">
                      {elecInvalid ? (
                        <span className="text-xs font-bold text-rose-600 whitespace-nowrap">
                          Lỗi chỉ số
                        </span>
                      ) : (
                        <span className="text-sm font-bold text-[#0F292E]">
                          {calc.elecUsed}
                        </span>
                      )}
                    </td>

                    {/* 5. Tiền điện (Auto-calculated by building rate) */}
                    <td className="px-2.5 py-2 border-r border-[#B2E5E8] text-right align-middle tabular-nums">
                      <p className="text-xs sm:text-sm font-bold text-[#0F292E] whitespace-nowrap">
                        {formatVND(calc.elecCost)}
                      </p>
                      <p className="text-[10px] text-slate-400 whitespace-nowrap">
                        {formatVND(building.defaultElecPrice)}/kWh
                      </p>
                    </td>

                    {/* 6. Nước mới (Số mới cho phòng đồng hồ; badge Khoán cho phòng khoán; kèm chuyển nhanh cách tính) */}
                    <td className="px-2 py-2 border-r border-[#D9EFF1] align-middle">
                      <div className="space-y-1">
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
                              <p className="text-[10px] font-bold text-rose-600 text-right whitespace-nowrap">
                                Mới &lt; cũ ({waterOld})
                              </p>
                            )}
                          </>
                        ) : isPerPersonWater ? (
                          <div
                            title="Phòng tính nước khoán theo đầu người"
                            className="min-h-[34px] px-2 py-1 rounded-lg border border-[#D9EFF1] bg-[#E6F7F8]/60 text-[#0F292E] flex items-center justify-end gap-1 text-[11px] font-semibold"
                          >
                            <Lock className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                            <span className="truncate">Khoán · {waterQuota} ng</span>
                          </div>
                        ) : (
                          <div
                            title="Phòng tính nước khoán cố định theo tháng"
                            className="min-h-[34px] px-2 py-1 rounded-lg border border-amber-200 bg-amber-50/70 text-amber-900 flex items-center justify-end gap-1 text-[11px] font-semibold"
                          >
                            <Lock className="w-3 h-3 text-[#F59E0B] shrink-0" />
                            <span className="truncate">Khoán tháng</span>
                          </div>
                        )}

                        {canCalcBilling && (
                          <select
                            tabIndex={-1}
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
                            className="w-full px-1.5 py-0.5 rounded-md border border-[#D9EFF1] bg-white text-[10px] font-semibold text-slate-600 focus:outline-none focus:border-[#0FA9B3] cursor-pointer"
                          >
                            <option value="building_default">
                              Mặc định ({buildingDefaultShortLabel})
                            </option>
                            <option value="meter">Theo khối (m³)</option>
                            <option value="per_person">Khoán người</option>
                            <option value="fixed_monthly">Khoán tháng</option>
                          </select>
                        )}
                      </div>
                    </td>

                    {/* 7. Nước cũ (Right next to Nước mới for verification) */}
                    <td className="px-2 py-2 border-r border-[#D9EFF1] align-middle">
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
                        <div className="min-h-[38px] flex items-center justify-end text-xs text-slate-400 font-medium px-2">
                          —
                        </div>
                      )}
                    </td>

                    {/* 8. Nước (SL) (m³ consumed, headcount, or monthly flat) */}
                    <td className="px-2 py-2 border-r border-[#D9EFF1] text-right align-middle tabular-nums">
                      {isMeterWater ? (
                        waterInvalid ? (
                          <span className="text-xs font-bold text-rose-600 whitespace-nowrap">
                            Lỗi chỉ số
                          </span>
                        ) : (
                          <span className="text-sm font-bold text-[#0F292E] whitespace-nowrap">
                            {calc.waterUsed}{' '}
                            <span className="text-[11px] font-medium text-slate-500">m³</span>
                          </span>
                        )
                      ) : isPerPersonWater ? (
                        <div className="flex items-center justify-end gap-1">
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
                            className="w-12 min-h-[34px] px-1.5 py-0.5 rounded-lg border border-[#B2E5E8] bg-white text-xs font-mono font-bold text-right text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                          />
                          <span className="text-[11px] text-slate-500 font-medium">ng</span>
                        </div>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold whitespace-nowrap">
                          1 tháng
                        </span>
                      )}
                    </td>

                    {/* 9. Tiền nước (Auto-calculated by m³, per-person, or fixed monthly) */}
                    <td className="px-2.5 py-2 border-r border-[#B2E5E8] text-right align-middle tabular-nums">
                      <p className="text-xs sm:text-sm font-bold text-[#0F292E] whitespace-nowrap">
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
                          className="mt-1 w-24 min-h-[26px] px-1.5 py-0.5 rounded-md border border-[#D9EFF1] bg-[#F4FAFB] focus:bg-white text-[10px] font-mono text-right text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                        />
                      ) : (
                        <p className="text-[10px] text-slate-400 whitespace-nowrap">
                          {isMeterWater
                            ? `${formatVND(waterConfig.unitPrice)}/m³`
                            : isPerPersonWater
                              ? `${formatVND(waterConfig.unitPrice)}/ng`
                              : `${formatVND(waterConfig.unitPrice)}/tháng`}
                        </p>
                      )}
                    </td>

                    {/* 10. Phòng & DV (Rent + Service + Parking after free vehicles) */}
                    <td className="px-2.5 py-2 border-r border-[#D9EFF1] text-right align-middle tabular-nums">
                      <p className="text-xs sm:text-sm font-bold text-[#0F292E] whitespace-nowrap">
                        {formatVND(roomAndServiceTotal)}
                      </p>
                      <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                        P {formatVND(rentPrice)}
                        {row.isPromoRow && (
                          <span className="ml-1 inline-flex items-center px-1 py-px rounded bg-[#FEF3C7] text-[#92400E] text-[9px] font-bold">
                            Đang giảm giá
                          </span>
                        )}
                        {row.isPromoRow && row.promoOriginalRent > 0 && (
                          <span className="ml-1 line-through text-slate-400">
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

                    {/* 11. Tổng cộng (Real-time Điện + Nước + Phòng & DV) */}
                    <td className="px-3 py-2.5 border-r border-[#D9EFF1] text-right align-middle tabular-nums">
                      <span
                        className={`text-sm font-bold whitespace-nowrap ${
                          hasInvalid ? 'text-rose-600' : 'text-[#0FA9B3]'
                        }`}
                      >
                        {formatVND(calc.total)}
                      </span>
                      {isDirty && (
                        <span className="block text-[10px] font-semibold text-amber-700 mt-0.5">
                          Chưa lưu
                        </span>
                      )}
                    </td>

                    {/* 12. Thao tác (Lưu nhanh từng dòng + Copy Zalo) */}
                    <td className="px-2.5 py-2 align-middle">
                      <div className="flex items-center justify-center gap-1.5">
                        {canCalcBilling && (
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={isRowSaving || savingAll || hasInvalid}
                            onClick={() => handleSaveSingleRow(row)}
                            title={`Lưu chỉ số & hóa đơn phòng ${room.code}`}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-50 ${
                              isDirty
                                ? 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                                : 'bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93]'
                            }`}
                          >
                            <Save className="w-3.5 h-3.5 shrink-0" />
                            <span>{isRowSaving ? '...' : 'Lưu'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleCopyZaloRow(row)}
                          title={`Sao chép phiếu báo tiền Zalo phòng ${room.code}`}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                            isZaloCopied
                              ? 'bg-emerald-600 border-emerald-700 text-white'
                              : 'bg-white border-amber-200 hover:bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isZaloCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>Đã copy</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 shrink-0 text-[#F59E0B]" />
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
                          className="min-h-[34px] min-w-[34px] px-1.5 py-1 rounded-lg bg-white border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-600 inline-flex items-center justify-center transition-colors shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#0FA9B3]" />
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
                      onClick={() => onOpenRoomDetail(room.id)}
                      className="text-sm font-bold text-[#0F292E] hover:text-[#0FA9B3] transition-colors shrink-0 tabular-nums"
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
    </div>
  );
}
