import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Edit3, RotateCcw, Save } from 'lucide-react';
import {
  Building,
  ROOM_STATUS_META,
  Room,
  RoomHistoryRecord,
  RoomInvoice,
  RoomPaymentStatus,
  WaterMode,
  calculateRoomMonthlyTotal,
  calculateRoomParkingFee,
  formatVND,
  getEffectiveOccupants,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
  resolveRoomWaterConfig,
} from '../types';
import { BatchRoomBillingUpdate, useStore } from '../context/StoreContext';

interface RoomsExcelTableProps {
  rooms: Room[];
  building: Building;
  billingMonth?: string;
  onChangeBillingMonth?: (month: string) => void;
  onOpenRoomDetail: (roomId: string) => void;
}

type CellField =
  | 'elecOld'
  | 'elecNew'
  | 'elecCost'
  | 'waterOld'
  | 'waterNew'
  | 'waterQuota'
  | 'waterCost'
  | 'rentPrice'
  | 'serviceTotal';

interface RowDraft {
  elecOldStr?: string;
  elecNewStr?: string;
  elecCostOverrideStr?: string | null;
  waterOldStr?: string;
  waterNewStr?: string;
  waterQuotaStr?: string;
  waterCostOverrideStr?: string | null;
  rentPriceStr?: string;
  serviceTotalStr?: string;
}

interface RoomBaseline {
  elecOld: number;
  elecNew: number;
  elecCostOverride: number | null;
  waterOld: number;
  waterNew: number;
  waterQuota: number;
  waterCostOverride: number | null;
  rentPrice: number;
  serviceTotal: number;
  sourceLabel: string;
}

function getDefaultMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function parseNonNegInt(raw: string, fallback = 0): number {
  if (raw.trim() === '') return 0;
  const n = Number(raw);
  if (Number.isNaN(n)) return fallback;
  return Math.max(0, Math.round(n));
}

function getRowCellOrder(waterMode: WaterMode): CellField[] {
  return waterMode === 'meter'
    ? [
        'elecOld',
        'elecNew',
        'elecCost',
        'waterOld',
        'waterNew',
        'waterCost',
        'rentPrice',
        'serviceTotal',
      ]
    : [
        'elecOld',
        'elecNew',
        'elecCost',
        'waterQuota',
        'waterCost',
        'rentPrice',
        'serviceTotal',
      ];
}

function getRoomBaselineForMonth(
  room: Room,
  building: Building,
  waterMode: WaterMode,
  parkingFeePolicy: number,
  billingMonth: string,
  currentMonthKey: string,
  invoices: RoomInvoice[],
  roomHistories: RoomHistoryRecord[]
): RoomBaseline {
  const roomOccupants =
    room.waterQuota !== undefined ? room.waterQuota : getEffectiveOccupants(room);
  const currentServiceTotal = (room.serviceFee || 0) + parkingFeePolicy;

  const roomInvoices = invoices.filter((inv) => inv.roomId === room.id);
  const roomInvoiceHistories = roomHistories.filter(
    (h) => h.roomId === room.id && h.type === 'invoice' && Boolean(h.monthKey)
  );

  const exactInv = roomInvoices.find((inv) => inv.monthKey === billingMonth);
  const exactHist = roomInvoiceHistories.find((h) => h.monthKey === billingMonth);

  if (billingMonth === currentMonthKey) {
    return {
      elecOld: Math.max(0, room.elecOld || 0),
      elecNew: Math.max(0, room.elecNew || 0),
      elecCostOverride:
        room.elecCostOverride !== undefined && room.elecCostOverride >= 0
          ? room.elecCostOverride
          : null,
      waterOld: Math.max(0, room.waterOld || 0),
      waterNew: Math.max(0, room.waterNew || 0),
      waterQuota: Math.max(0, roomOccupants),
      waterCostOverride:
        room.waterCostOverride !== undefined && room.waterCostOverride >= 0
          ? room.waterCostOverride
          : null,
      rentPrice: Math.max(0, room.rentPrice || 0),
      serviceTotal: Math.max(0, currentServiceTotal),
      sourceLabel: exactInv || exactHist ? `Kỳ ${billingMonth}` : 'Kỳ hiện tại',
    };
  }

  if (exactInv || exactHist) {
    const invService =
      exactInv !== undefined
        ? (exactInv.serviceFee || 0) + (exactInv.parkingFee || 0)
        : exactHist?.serviceFee !== undefined || exactHist?.parkingFee !== undefined
          ? (exactHist.serviceFee || 0) + (exactHist.parkingFee || 0)
          : currentServiceTotal;

    return {
      elecOld: Math.max(0, exactInv?.elecOld ?? exactHist?.elecOld ?? room.elecOld),
      elecNew: Math.max(0, exactInv?.elecNew ?? exactHist?.elecNew ?? room.elecNew),
      elecCostOverride:
        exactInv?.elecCostOverride !== undefined && exactInv.elecCostOverride >= 0
          ? exactInv.elecCostOverride
          : exactHist?.elecCostOverride !== undefined && exactHist.elecCostOverride >= 0
            ? exactHist.elecCostOverride
            : null,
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
      serviceTotal: Math.max(0, invService),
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
    const priorBaseService = bestPrior.serviceFee ?? room.serviceFee ?? 0;

    return {
      elecOld: carriedElec,
      elecNew: carriedElec,
      elecCostOverride: null,
      waterOld: waterMode === 'meter' ? carriedWater : 0,
      waterNew: waterMode === 'meter' ? carriedWater : 0,
      waterQuota: Math.max(
        0,
        bestPrior.waterQuota ?? bestPrior.occupants ?? roomOccupants
      ),
      waterCostOverride: null,
      rentPrice: Math.max(0, bestPrior.rentPrice ?? room.rentPrice),
      serviceTotal: Math.max(0, priorBaseService + parkingFeePolicy),
      sourceLabel: `Từ kỳ ${bestPrior.monthKey}`,
    };
  }

  const carryForward = billingMonth > currentMonthKey;
  return {
    elecOld: Math.max(0, carryForward ? room.elecNew : room.elecOld),
    elecNew: Math.max(0, room.elecNew || 0),
    elecCostOverride: null,
    waterOld: Math.max(0, carryForward ? room.waterNew : room.waterOld),
    waterNew: Math.max(0, room.waterNew || 0),
    waterQuota: Math.max(0, roomOccupants),
    waterCostOverride: null,
    rentPrice: Math.max(0, room.rentPrice || 0),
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
}: RoomsExcelTableProps) {
  const {
    activePermissions,
    invoices,
    roomHistories,
    syncing,
    batchUpdateRoomBilling,
    showToast,
  } = useStore();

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

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const currentDrafts = draftsByMonth[billingMonth] || {};

  const computedRows = useMemo(() => {
    const elecUnitPrice = building.defaultElecPrice ?? 3800;

    return rooms.map((room) => {
      const waterConfig = resolveRoomWaterConfig(room, building);
      const isMeterWater = waterConfig.mode === 'meter';
      const parkingCalc = calculateRoomParkingFee(room, building);

      const baseline = getRoomBaselineForMonth(
        room,
        building,
        waterConfig.mode,
        parkingCalc.parkingFee,
        billingMonth,
        currentMonthKey,
        invoices,
        roomHistories
      );
      const draft = currentDrafts[room.id];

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
      const rentPriceStr =
        draft?.rentPriceStr !== undefined ? draft.rentPriceStr : String(baseline.rentPrice);
      const serviceTotalStr =
        draft?.serviceTotalStr !== undefined
          ? draft.serviceTotalStr
          : String(baseline.serviceTotal);

      const elecOld = parseNonNegInt(elecOldStr, baseline.elecOld);
      const elecNew = parseNonNegInt(elecNewStr, baseline.elecNew);
      const waterOld = isMeterWater
        ? parseNonNegInt(waterOldStr, baseline.waterOld)
        : baseline.waterOld;
      const waterNew = isMeterWater
        ? parseNonNegInt(waterNewStr, baseline.waterNew)
        : baseline.waterNew;
      const waterQuota = isMeterWater
        ? baseline.waterQuota
        : parseNonNegInt(waterQuotaStr, baseline.waterQuota);
      const rentPrice = parseNonNegInt(rentPriceStr, baseline.rentPrice);
      const serviceTotal = parseNonNegInt(serviceTotalStr, baseline.serviceTotal);

      const autoElecCost = Math.max(0, elecNew - elecOld) * elecUnitPrice;
      let activeElecCostOverride: number | null = baseline.elecCostOverride;
      if (draft?.elecCostOverrideStr === null) {
        activeElecCostOverride = null;
      } else if (draft?.elecCostOverrideStr !== undefined) {
        activeElecCostOverride = parseNonNegInt(draft.elecCostOverrideStr, autoElecCost);
      }

      const elecCostStr =
        draft?.elecCostOverrideStr !== undefined && draft.elecCostOverrideStr !== null
          ? draft.elecCostOverrideStr
          : activeElecCostOverride !== null
            ? String(activeElecCostOverride)
            : String(autoElecCost);
      const isElecOverridden = activeElecCostOverride !== null;

      const autoWaterCost = isMeterWater
        ? Math.max(0, waterNew - waterOld) * waterConfig.unitPrice
        : waterQuota * waterConfig.unitPrice;
      let activeWaterCostOverride: number | null = baseline.waterCostOverride;
      if (draft?.waterCostOverrideStr === null) {
        activeWaterCostOverride = null;
      } else if (draft?.waterCostOverrideStr !== undefined) {
        activeWaterCostOverride = parseNonNegInt(draft.waterCostOverrideStr, autoWaterCost);
      }

      const waterCostStr =
        draft?.waterCostOverrideStr !== undefined && draft.waterCostOverrideStr !== null
          ? draft.waterCostOverrideStr
          : activeWaterCostOverride !== null
            ? String(activeWaterCostOverride)
            : String(autoWaterCost);
      const isWaterOverridden = activeWaterCostOverride !== null;

      const elecInvalid = elecNew < elecOld;
      const waterInvalid = isMeterWater && waterNew < waterOld;
      const hasInvalid = elecInvalid || waterInvalid;

      const calc = calculateRoomMonthlyTotal(
        {
          ...room,
          elecOld,
          elecNew,
          elecCostOverride:
            activeElecCostOverride !== null ? activeElecCostOverride : undefined,
          waterOld,
          waterNew,
          waterQuota,
          waterCostOverride:
            activeWaterCostOverride !== null ? activeWaterCostOverride : undefined,
          rentPrice,
          serviceFee: serviceTotal,
          parkingFee: 0,
        },
        building
      );

      const isDirty =
        draft !== undefined &&
        (elecOld !== baseline.elecOld ||
          elecNew !== baseline.elecNew ||
          activeElecCostOverride !== baseline.elecCostOverride ||
          (isMeterWater
            ? waterOld !== baseline.waterOld || waterNew !== baseline.waterNew
            : waterQuota !== baseline.waterQuota) ||
          activeWaterCostOverride !== baseline.waterCostOverride ||
          rentPrice !== baseline.rentPrice ||
          serviceTotal !== baseline.serviceTotal);

      const paymentStatus = getRoomPaymentStatus(room);
      const dueInfo = getRoomBillingDueInfo(room);

      return {
        room,
        waterConfig,
        isMeterWater,
        parkingCalc,
        baseline,
        elecOldStr,
        elecNewStr,
        elecCostStr,
        waterOldStr,
        waterNewStr,
        waterQuotaStr,
        waterCostStr,
        rentPriceStr,
        serviceTotalStr,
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
        serviceTotal,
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

  const orderedInputKeys = useMemo(() => {
    const keys: string[] = [];
    computedRows.forEach((row) => {
      getRowCellOrder(row.waterConfig.mode).forEach((field) => {
        keys.push(`${row.room.id}:${field}`);
      });
    });
    return keys;
  }, [computedRows]);

  const registerInputRef = (key: string) => (el: HTMLInputElement | null) => {
    if (el) {
      inputRefs.current.set(key, el);
    } else {
      inputRefs.current.delete(key);
    }
  };

  const focusInputByKey = (key: string) => {
    const target = inputRefs.current.get(key);
    if (target) {
      target.focus();
      target.select();
    }
  };

  const resolveVerticalField = (
    targetMode: WaterMode,
    currentField: CellField
  ): CellField => {
    if (targetMode === 'meter' && currentField === 'waterQuota') {
      return 'waterNew';
    }
    if (
      targetMode === 'per_person' &&
      (currentField === 'waterOld' || currentField === 'waterNew')
    ) {
      return 'waterQuota';
    }
    return currentField;
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: CellField
  ) => {
    const currentKey = `${computedRows[rowIndex].room.id}:${field}`;
    if (e.key === 'Enter') {
      e.preventDefault();
      const idx = orderedInputKeys.indexOf(currentKey);
      if (idx === -1) return;
      const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
      if (nextIdx >= 0 && nextIdx < orderedInputKeys.length) {
        focusInputByKey(orderedInputKeys[nextIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIndex + 1 < computedRows.length) {
        const nextRow = computedRows[rowIndex + 1];
        const nextField = resolveVerticalField(nextRow.waterConfig.mode, field);
        focusInputByKey(`${nextRow.room.id}:${nextField}`);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rowIndex - 1 >= 0) {
        const prevRow = computedRows[rowIndex - 1];
        const prevField = resolveVerticalField(prevRow.waterConfig.mode, field);
        focusInputByKey(`${prevRow.room.id}:${prevField}`);
      }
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
    waterOld: row.isMeterWater ? row.waterOld : undefined,
    waterNew: row.isMeterWater ? row.waterNew : undefined,
    waterQuota: !row.isMeterWater ? row.waterQuota : undefined,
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

    await batchUpdateRoomBilling(
      [buildRowUpdatePayload(row, nextStatus)],
      billingMonth,
      nextStatus === 'paid'
        ? `Đã thu tiền phòng ${row.room.code} (${formatVND(row.calc.total)})`
        : `Chuyển phòng ${row.room.code} sang Chưa thu`
    );

    clearRoomDraft(row.room.id);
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
      showToast('Không có phòng nào đang ở hoặc có thay đổi để chốt sổ');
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
        `Đã lưu & chốt sổ ${updates.length} phòng kỳ ${billingMonth} lên Cloud`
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
      {/* Excel Quick-Closing Toolbar */}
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
              <span className="text-amber-800 font-semibold">
                · Đang sửa {summary.dirtyCount} phòng
              </span>
            )}
            {summary.invalidCount > 0 && (
              <span className="text-rose-700 font-semibold inline-flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                {summary.invalidCount} phòng lỗi chỉ số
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
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingAll
                  ? 'Đang lưu...'
                  : summary.dirtyCount > 0
                    ? `Lưu & Chốt sổ toàn bộ (${summary.dirtyCount} thay đổi)`
                    : 'Lưu & Chốt sổ toàn bộ'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Keyboard & Policy Hint */}
      <p className="text-[11px] text-slate-500 px-1 hidden sm:block">
        Đơn giá điện, nước & chính sách xe được lấy tự động từ Tòa nhà hoặc cấu hình riêng của từng Phòng. Nhấn{' '}
        <kbd className="px-1.5 py-0.5 rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0F292E] font-mono text-[10px]">
          Enter
        </kbd>{' '}
        /{' '}
        <kbd className="px-1.5 py-0.5 rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0F292E] font-mono text-[10px]">
          Tab
        </kbd>{' '}
        để nhảy ô, mũi tên lên/xuống để chuyển giữa các phòng.
      </p>

      {/* Excel-Style Spreadsheet Table */}
      <div className="overflow-x-auto rounded-xl border border-[#D9EFF1] bg-white">
        <table className="w-full border-collapse text-left min-w-[1380px]">
          <thead>
            <tr className="bg-[#E6F7F8] text-[#0F292E] text-[11px] font-bold border-b border-[#B2E5E8]">
              <th className="sticky left-0 z-20 bg-[#E6F7F8] px-3 py-3 border-r border-[#B2E5E8] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.08)] min-w-[175px] sm:min-w-[200px]">
                Phòng & Khách thuê
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[96px]">
                Điện cũ
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[112px]">
                Điện mới
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[132px]">
                Tiền điện ({formatVND(building.defaultElecPrice)})
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[196px]">
                Chỉ số / SL nước
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[134px]">
                Tiền nước
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[134px]">
                Tiền phòng
              </th>
              <th className="px-2.5 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[170px]">
                Dịch vụ
              </th>
              <th className="px-3 py-3 border-r border-[#D9EFF1] text-right whitespace-nowrap w-[136px]">
                Tổng tiền kỳ này
              </th>
              <th className="px-2.5 py-3 text-center whitespace-nowrap w-[172px]">
                Trạng thái & Thao tác
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#D9EFF1] text-sm">
            {computedRows.map((row, rowIndex) => {
              const {
                room,
                waterConfig,
                isMeterWater,
                parkingCalc,
                baseline,
                elecOldStr,
                elecNewStr,
                elecCostStr,
                waterOldStr,
                waterNewStr,
                waterQuotaStr,
                waterCostStr,
                rentPriceStr,
                serviceTotalStr,
                elecOld,
                activeElecCostOverride,
                isElecOverridden,
                waterOld,
                waterQuota,
                isWaterOverridden,
                rentPrice,
                serviceTotal,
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
                        : 'bg-white hover:bg-slate-50/70';

              const isRowSaving = savingRowId === room.id;

              return (
                <tr key={room.id} className={`transition-colors ${rowBgClass}`}>
                  {/* 1. Sticky Column: Phòng & Khách thuê */}
                  <td
                    className={`sticky left-0 z-10 px-3 py-2.5 border-r border-[#B2E5E8] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.06)] align-top ${stickyBgClass}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-[#0F292E] text-sm whitespace-nowrap">
                        {room.code}
                      </span>
                      <span
                        className={`text-[10px] font-bold whitespace-nowrap ${statusMeta.textColor}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5 max-w-[172px]">
                      {room.tenantName || 'Chưa có khách thuê'}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate mt-0.5">
                      {baseline.sourceLabel}
                      {dueInfo &&
                        (dueInfo.state === 'due_soon' || dueInfo.state === 'overdue') && (
                          <span
                            className={`ml-1 font-bold ${
                              dueInfo.state === 'overdue'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                            }`}
                          >
                            · {dueInfo.shortLabel}
                          </span>
                        )}
                    </p>
                    {waterConfig.isCustomMode && (
                      <p className="text-[10px] font-semibold text-[#0B8A93] truncate mt-0.5">
                        Nước riêng:{' '}
                        {waterConfig.mode === 'per_person'
                          ? `${formatVND(waterConfig.unitPrice)}/người`
                          : `${formatVND(waterConfig.unitPrice)}/m³`}
                      </p>
                    )}
                  </td>

                  {/* 2. Điện cũ (Editable) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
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
                      className={`${INPUT_BASE_CLASS} border-[#D9EFF1] bg-[#F4FAFB] text-slate-700 focus:bg-white focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25`}
                    />
                    <span className="block text-[10px] text-slate-400 text-right mt-1">
                      kWh cũ
                    </span>
                  </td>

                  {/* 3. Điện mới (Editable + Live diff) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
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
                      className={`${INPUT_BASE_CLASS} ${
                        elecInvalid
                          ? 'border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-300'
                          : 'border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                      }`}
                    />
                    {elecInvalid ? (
                      <p className="text-[10px] font-bold text-rose-600 text-right mt-1">
                        Nhỏ hơn cũ ({elecOld})
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500 text-right mt-1 tabular-nums">
                        = <strong>{calc.elecUsed}</strong> kWh
                      </p>
                    )}
                  </td>

                  {/* 4. Tiền điện (Auto + Editable Override) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
                    <input
                      ref={registerInputRef(`${room.id}:elecCost`)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={!canCalcBilling}
                      value={elecCostStr}
                      onWheel={(e) => e.currentTarget.blur()}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        updateRoomDraft(room.id, {
                          elecCostOverrideStr: e.target.value,
                        })
                      }
                      onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'elecCost')}
                      aria-label={`Tiền điện phòng ${room.code}`}
                      className={`${INPUT_BASE_CLASS} ${
                        isElecOverridden
                          ? 'border-amber-400 bg-amber-50/70 text-amber-900 focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                          : 'border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                      }`}
                    />
                    <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] tabular-nums">
                      {isElecOverridden ? (
                        <>
                          <span className="text-amber-700 font-semibold">Chỉnh tay</span>
                          {canCalcBilling && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() =>
                                updateRoomDraft(room.id, { elecCostOverrideStr: null })
                              }
                              className="text-[#0FA9B3] hover:underline font-semibold"
                            >
                              Tự động
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500">
                          {calc.elecUsed} × {formatVND(building.defaultElecPrice)}
                        </span>
                      )}
                    </div>
                    {activeElecCostOverride !== null && elecInvalid && (
                      <span className="block text-[9px] text-rose-600 text-right">
                        Kiểm tra số điện mới
                      </span>
                    )}
                  </td>

                  {/* 5. Chỉ số / SL nước (Adaptive per room water mode, no Đơn giá khoán column) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
                    {isMeterWater ? (
                      <>
                        <div className="grid grid-cols-2 gap-1.5">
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
                            className={`${INPUT_BASE_CLASS} border-[#D9EFF1] bg-[#F4FAFB] text-slate-700 focus:bg-white focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25`}
                          />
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
                            className={`${INPUT_BASE_CLASS} ${
                              waterInvalid
                                ? 'border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-300'
                                : 'border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                            }`}
                          />
                        </div>
                        {waterInvalid ? (
                          <p className="text-[10px] font-bold text-rose-600 text-right mt-1">
                            Mới nhỏ hơn cũ ({waterOld})
                          </p>
                        ) : (
                          <p className="text-[10px] text-slate-500 text-right mt-1 tabular-nums">
                            Cũ / Mới · = <strong>{calc.waterUsed}</strong> m³ (
                            {formatVND(waterConfig.unitPrice)})
                          </p>
                        )}
                      </>
                    ) : (
                      <>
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
                          className={`${INPUT_BASE_CLASS} border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25`}
                        />
                        <p className="text-[10px] text-slate-500 text-right mt-1 tabular-nums">
                          SL người × {formatVND(waterConfig.unitPrice)}
                        </p>
                      </>
                    )}
                  </td>

                  {/* 6. Tiền nước (Auto + Editable Override) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
                    <input
                      ref={registerInputRef(`${room.id}:waterCost`)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={!canCalcBilling}
                      value={waterCostStr}
                      onWheel={(e) => e.currentTarget.blur()}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        updateRoomDraft(room.id, {
                          waterCostOverrideStr: e.target.value,
                        })
                      }
                      onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'waterCost')}
                      aria-label={`Tiền nước phòng ${room.code}`}
                      className={`${INPUT_BASE_CLASS} ${
                        isWaterOverridden
                          ? 'border-amber-400 bg-amber-50/70 text-amber-900 focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                          : 'border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25'
                      }`}
                    />
                    <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] tabular-nums">
                      {isWaterOverridden ? (
                        <>
                          <span className="text-amber-700 font-semibold">Chỉnh tay</span>
                          {canCalcBilling && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() =>
                                updateRoomDraft(room.id, { waterCostOverrideStr: null })
                              }
                              className="text-[#0FA9B3] hover:underline font-semibold"
                            >
                              Tự động
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500">
                          {isMeterWater
                            ? `${calc.waterUsed} m³ × ${formatVND(waterConfig.unitPrice)}`
                            : `${waterQuota} × ${formatVND(waterConfig.unitPrice)}`}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 7. Tiền phòng (Separated & Editable) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
                    <input
                      ref={registerInputRef(`${room.id}:rentPrice`)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={!canCalcBilling}
                      value={rentPriceStr}
                      onWheel={(e) => e.currentTarget.blur()}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        updateRoomDraft(room.id, { rentPriceStr: e.target.value })
                      }
                      onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'rentPrice')}
                      aria-label={`Tiền phòng ${room.code}`}
                      className={`${INPUT_BASE_CLASS} border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25`}
                    />
                    <span className="block text-[10px] text-slate-500 text-right mt-1 tabular-nums">
                      {formatVND(rentPrice)}
                    </span>
                  </td>

                  {/* 8. Dịch vụ (Auto-includes Parking Fee minus Free Vehicles + Editable) */}
                  <td className="px-2 py-2 border-r border-[#D9EFF1] align-top">
                    <input
                      ref={registerInputRef(`${room.id}:serviceTotal`)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={!canCalcBilling}
                      value={serviceTotalStr}
                      onWheel={(e) => e.currentTarget.blur()}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        updateRoomDraft(room.id, { serviceTotalStr: e.target.value })
                      }
                      onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'serviceTotal')}
                      aria-label={`Phí dịch vụ phòng ${room.code}`}
                      className={`${INPUT_BASE_CLASS} border-[#B2E5E8] bg-white text-[#0F292E] focus:border-[#0FA9B3] focus:ring-[#0FA9B3]/25`}
                    />
                    <p className="text-[10px] text-slate-500 text-right mt-1 tabular-nums leading-snug">
                      {parkingCalc.vehicleCount > 0 ? (
                        parkingCalc.parkingFee > 0 ? (
                          <span>
                            Đã gồm phí xe:{' '}
                            <strong className="text-slate-700">
                              {formatVND(parkingCalc.parkingFee)}
                            </strong>{' '}
                            ({parkingCalc.vehicleCount} xe
                            {parkingCalc.freeVehicles > 0
                              ? ` - miễn phí ${parkingCalc.freeVehicles}`
                              : ''}
                            )
                          </span>
                        ) : (
                          <span className="text-[#0B8A93] font-medium">
                            Miễn phí gửi xe ({parkingCalc.vehicleCount}/
                            {parkingCalc.freeVehicles} xe)
                          </span>
                        )
                      ) : (
                        <span>{formatVND(serviceTotal)} (0 xe)</span>
                      )}
                    </p>
                  </td>

                  {/* 9. Tổng tiền kỳ này */}
                  <td className="px-3 py-2.5 border-r border-[#D9EFF1] text-right align-top tabular-nums">
                    <span
                      className={`text-sm font-bold ${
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

                  {/* 10. Trạng thái & Thao tác nhanh */}
                  <td className="px-2 py-2 align-middle">
                    <div className="flex items-center justify-center gap-1">
                      {isOccupiedLike || room.isPaidThisMonth ? (
                        <button
                          type="button"
                          tabIndex={-1}
                          disabled={!canUpdatePayment}
                          onClick={() => handleQuickTogglePayment(row)}
                          title={
                            isPaid
                              ? 'Bấm để chuyển về Chưa thu'
                              : 'Bấm để xác nhận Đã thu tiền'
                          }
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-60 ${
                            isPaid
                              ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                              : paymentStatus === 'debt'
                                ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                                : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          {isPaid && <Check className="w-3.5 h-3.5 shrink-0" />}
                          <span>
                            {isPaid
                              ? 'Đã thu'
                              : paymentStatus === 'debt'
                                ? 'Nợ'
                                : 'Chưa thu'}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400 px-1 whitespace-nowrap">
                          {room.status === 'maintenance' ? 'Bảo trì' : 'Trống'}
                        </span>
                      )}

                      {isDirty && canCalcBilling && (
                        <button
                          type="button"
                          tabIndex={-1}
                          disabled={isRowSaving || savingAll || row.hasInvalid}
                          onClick={() => handleSaveSingleRow(row)}
                          title={`Lưu riêng phòng ${room.code}`}
                          aria-label={`Lưu riêng phòng ${room.code}`}
                          className="min-h-[36px] px-2 py-1 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{isRowSaving ? '...' : 'Lưu'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => onOpenRoomDetail(room.id)}
                        title={`Mở chi tiết phòng ${room.code}`}
                        aria-label={`Mở chi tiết phòng ${room.code}`}
                        className="min-h-[36px] min-w-[36px] px-2 py-1 rounded-lg bg-white border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700 inline-flex items-center justify-center transition-colors shrink-0"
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
    </div>
  );
}
