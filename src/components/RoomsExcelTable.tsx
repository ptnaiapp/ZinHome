import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  Building,
  ROOM_STATUS_META,
  Room,
  RoomPaymentStatus,
  calculateRoomMonthlyTotal,
  formatVND,
  getEffectiveOccupants,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
} from '../types';
import { BatchRoomBillingUpdate, useStore } from '../context/StoreContext';

interface RoomsExcelTableProps {
  rooms: Room[];
  building: Building;
  onOpenRoomDetail: (roomId: string) => void;
}

interface RowDraft {
  elecNewStr: string;
  waterNewStr: string;
}

function getDefaultMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function RoomsExcelTable({
  rooms,
  building,
  onOpenRoomDetail,
}: RoomsExcelTableProps) {
  const {
    activePermissions,
    syncing,
    batchUpdateRoomBilling,
    showToast,
  } = useStore();

  const canCalcBilling = activePermissions.rooms.calculateBilling;
  const canUpdatePayment = activePermissions.rooms.updatePayment;

  const [billingMonth, setBillingMonth] = useState<string>(() => getDefaultMonthKey());
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingAll, setSavingAll] = useState(false);

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Prune drafts for rooms no longer in the list when building changes
  useEffect(() => {
    setDrafts((prev) => {
      const validIds = new Set(rooms.map((r) => r.id));
      const next: Record<string, RowDraft> = {};
      let changed = false;
      for (const [id, val] of Object.entries(prev)) {
        if (validIds.has(id)) {
          next[id] = val;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [rooms]);

  const isMeterWater = building.waterMode === 'meter';

  // Ordered focus keys for Enter / Tab navigation
  const orderedInputKeys = useMemo(() => {
    const keys: string[] = [];
    rooms.forEach((r) => {
      keys.push(`${r.id}:elec`);
      if (isMeterWater) {
        keys.push(`${r.id}:water`);
      }
    });
    return keys;
  }, [rooms, isMeterWater]);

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

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    roomIndex: number,
    field: 'elec' | 'water'
  ) => {
    const currentKey = `${rooms[roomIndex].id}:${field}`;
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
      if (roomIndex + 1 < rooms.length) {
        focusInputByKey(`${rooms[roomIndex + 1].id}:${field}`);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (roomIndex - 1 >= 0) {
        focusInputByKey(`${rooms[roomIndex - 1].id}:${field}`);
      }
    }
  };

  const computedRows = useMemo(() => {
    return rooms.map((room) => {
      const draft = drafts[room.id];
      const elecNewStr =
        draft?.elecNewStr !== undefined ? draft.elecNewStr : String(room.elecNew);
      const waterNewStr =
        draft?.waterNewStr !== undefined ? draft.waterNewStr : String(room.waterNew);

      const parsedElecNew = elecNewStr.trim() === '' ? 0 : Math.max(0, Number(elecNewStr) || 0);
      const parsedWaterNew =
        waterNewStr.trim() === '' ? 0 : Math.max(0, Number(waterNewStr) || 0);

      const elecInvalid = parsedElecNew < (room.elecOld || 0);
      const waterInvalid = isMeterWater && parsedWaterNew < (room.waterOld || 0);
      const hasInvalid = elecInvalid || waterInvalid;

      const isDirty =
        draft !== undefined &&
        (parsedElecNew !== room.elecNew ||
          (isMeterWater && parsedWaterNew !== room.waterNew));

      const calc = calculateRoomMonthlyTotal(
        {
          ...room,
          elecNew: parsedElecNew,
          waterNew: isMeterWater ? parsedWaterNew : room.waterNew,
        },
        building
      );

      const paymentStatus = getRoomPaymentStatus(room);
      const dueInfo = getRoomBillingDueInfo(room);
      const occupants = getEffectiveOccupants(room);

      return {
        room,
        elecNewStr,
        waterNewStr,
        parsedElecNew,
        parsedWaterNew,
        elecInvalid,
        waterInvalid,
        hasInvalid,
        isDirty,
        calc,
        paymentStatus,
        dueInfo,
        occupants,
      };
    });
  }, [rooms, drafts, building, isMeterWater]);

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
            ? `${row.room.id}:elec`
            : `${row.room.id}:water`;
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

  const handleFieldChange = (
    room: Room,
    field: 'elecNewStr' | 'waterNewStr',
    value: string
  ) => {
    setDrafts((prev) => {
      const existing = prev[room.id] || {
        elecNewStr: String(room.elecNew),
        waterNewStr: String(room.waterNew),
      };
      return {
        ...prev,
        [room.id]: {
          ...existing,
          [field]: value,
        },
      };
    });
  };

  const handleResetDrafts = () => {
    setDrafts({});
    showToast('Đã khôi phục lại số liệu chưa lưu');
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
        row.elecInvalid ? `${row.room.id}:elec` : `${row.room.id}:water`
      );
      return;
    }

    const nextStatus: RoomPaymentStatus =
      row.paymentStatus === 'paid' ? 'upcoming' : 'paid';

    await batchUpdateRoomBilling(
      [
        {
          roomId: row.room.id,
          elecNew: row.parsedElecNew,
          waterNew: isMeterWater ? row.parsedWaterNew : undefined,
          paymentStatus: nextStatus,
        },
      ],
      billingMonth,
      nextStatus === 'paid'
        ? `Đã thu tiền phòng ${row.room.code} (${formatVND(row.calc.total)})`
        : `Chuyển phòng ${row.room.code} sang Chưa thu`
    );

    setDrafts((prev) => {
      if (!prev[row.room.id]) return prev;
      const copy = { ...prev };
      delete copy[row.room.id];
      return copy;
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
      showToast('Không có phòng nào đang ở hoặc có thay đổi chỉ số để chốt sổ');
      return;
    }

    const updates: BatchRoomBillingUpdate[] = targetRows.map((row) => ({
      roomId: row.room.id,
      elecNew: row.parsedElecNew,
      waterNew: isMeterWater ? row.parsedWaterNew : undefined,
      paymentStatus: row.paymentStatus,
    }));

    setSavingAll(true);
    try {
      await batchUpdateRoomBilling(
        updates,
        billingMonth,
        `Đã lưu & chốt sổ ${updates.length} phòng kỳ ${billingMonth} lên Cloud`
      );
      setDrafts({});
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
              onChange={(e) => setBillingMonth(e.target.value)}
              className="min-h-[38px] px-2.5 py-1 rounded-xl border border-[#E2E8F0] bg-white text-xs sm:text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-[#0D9488]"
            />
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
            <span className="text-slate-600">
              Tổng dự kiến:{' '}
              <strong className="text-sm text-[#0D9488]">
                {formatVND(summary.totalBillable)}
              </strong>
            </span>
            {summary.dirtyCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                Đang sửa {summary.dirtyCount} phòng
              </span>
            )}
            {summary.invalidCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 font-semibold inline-flex items-center gap-1">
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
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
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
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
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

      {/* Desktop Keyboard Hint */}
      <p className="text-[11px] text-slate-500 px-1 hidden sm:block">
        Mẹo nhập nhanh: Gõ trực tiếp vào ô <strong>Điện mới</strong> / <strong>Nước mới</strong>, nhấn{' '}
        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[10px]">
          Enter
        </kbd>{' '}
        hoặc{' '}
        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[10px]">
          Tab
        </kbd>{' '}
        để nhảy sang ô tiếp theo, hoặc dùng mũi tên lên/xuống giữa các phòng.
      </p>

      {/* Excel-Style Spreadsheet Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white shadow-xs">
        <table className="w-full border-collapse text-left min-w-[960px]">
          <thead>
            <tr className="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wide font-bold border-b border-slate-300">
              <th className="sticky left-0 z-20 bg-slate-100 px-3 py-3 border-r border-slate-300 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] min-w-[175px] sm:min-w-[205px]">
                Phòng & Khách thuê
              </th>
              <th className="px-3 py-3 border-r border-slate-200 text-right whitespace-nowrap w-[95px]">
                Điện cũ
              </th>
              <th className="px-3 py-3 border-r border-slate-200 whitespace-nowrap w-[145px]">
                Điện mới ({formatVND(building.defaultElecPrice)})
              </th>
              <th className="px-3 py-3 border-r border-slate-200 text-right whitespace-nowrap w-[105px]">
                {isMeterWater ? 'Nước cũ' : 'Định mức nước'}
              </th>
              <th className="px-3 py-3 border-r border-slate-200 whitespace-nowrap w-[145px]">
                {isMeterWater
                  ? `Nước mới (${formatVND(building.defaultWaterPrice)})`
                  : `Tiền nước (${formatVND(building.waterPerPersonPrice)}/ng)`}
              </th>
              <th className="px-3 py-3 border-r border-slate-200 text-right whitespace-nowrap w-[140px]">
                Tiền phòng & DV
              </th>
              <th className="px-3 py-3 border-r border-slate-200 text-right whitespace-nowrap w-[140px]">
                Tổng tiền kỳ này
              </th>
              <th className="px-3 py-3 text-center whitespace-nowrap w-[165px]">
                Trạng thái & Thao tác
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 text-sm">
            {computedRows.map((row, rowIndex) => {
              const {
                room,
                elecNewStr,
                waterNewStr,
                elecInvalid,
                waterInvalid,
                hasInvalid,
                isDirty,
                calc,
                paymentStatus,
                dueInfo,
                occupants,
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

              const fixedServiceAndParking =
                (room.serviceFee || 0) + (room.parkingFee || 0);

              return (
                <tr key={room.id} className={`transition-colors ${rowBgClass}`}>
                  {/* 1. Sticky Column: Phòng & Khách thuê */}
                  <td
                    className={`sticky left-0 z-10 px-3 py-2.5 border-r border-slate-300 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] align-top ${stickyBgClass}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-slate-900 text-sm">
                        {room.code}
                      </span>
                      <span
                        className={`text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${statusMeta.textColor}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${statusMeta.indicatorColor}`}
                        />
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5 max-w-[175px]">
                      {room.tenantName || 'Chưa có khách thuê'}
                    </p>
                    {(dueInfo?.state === 'due_soon' || dueInfo?.state === 'overdue') && (
                      <p
                        className={`text-[10px] font-bold mt-0.5 truncate ${
                          dueInfo.state === 'overdue' ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {dueInfo.shortLabel}
                      </p>
                    )}
                  </td>

                  {/* 2. Điện cũ */}
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right align-top tabular-nums">
                    <span className="font-mono text-sm text-slate-400 font-medium">
                      {room.elecOld}
                    </span>
                    <span className="block text-[10px] text-slate-400">kWh</span>
                  </td>

                  {/* 3. Điện mới (Input trực tiếp) */}
                  <td className="px-2.5 py-2 border-r border-slate-200 align-top">
                    <input
                      ref={registerInputRef(`${room.id}:elec`)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      disabled={!canCalcBilling}
                      value={elecNewStr}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        handleFieldChange(room, 'elecNewStr', e.target.value)
                      }
                      onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'elec')}
                      aria-label={`Chỉ số điện mới phòng ${room.code}`}
                      className={`w-full min-h-[38px] px-2.5 py-1 rounded-lg border text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 transition-colors disabled:bg-slate-100 disabled:text-slate-400 ${
                        elecInvalid
                          ? 'border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-300'
                          : 'border-slate-300 bg-white text-slate-900 focus:border-[#0D9488] focus:ring-[#0D9488]/25'
                      }`}
                    />
                    {elecInvalid ? (
                      <p className="text-[10px] font-bold text-rose-600 mt-1">
                        Nhỏ hơn số cũ ({room.elecOld})
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        = <strong>{calc.elecUsed}</strong> kWh ({formatVND(calc.elecCost)})
                      </p>
                    )}
                  </td>

                  {/* 4. Nước cũ / Định mức người */}
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right align-top tabular-nums">
                    {isMeterWater ? (
                      <>
                        <span className="font-mono text-sm text-slate-400 font-medium">
                          {room.waterOld}
                        </span>
                        <span className="block text-[10px] text-slate-400">m³</span>
                      </>
                    ) : (
                      <>
                        <span className="text-xs font-semibold text-slate-700">
                          {occupants} người
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {formatVND(building.waterPerPersonPrice)}/ng
                        </span>
                      </>
                    )}
                  </td>

                  {/* 5. Nước mới (Input trực tiếp nếu theo m³) */}
                  <td className="px-2.5 py-2 border-r border-slate-200 align-top">
                    {isMeterWater ? (
                      <>
                        <input
                          ref={registerInputRef(`${room.id}:water`)}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          disabled={!canCalcBilling}
                          value={waterNewStr}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            handleFieldChange(room, 'waterNewStr', e.target.value)
                          }
                          onKeyDown={(e) => handleCellKeyDown(e, rowIndex, 'water')}
                          aria-label={`Chỉ số nước mới phòng ${room.code}`}
                          className={`w-full min-h-[38px] px-2.5 py-1 rounded-lg border text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 transition-colors disabled:bg-slate-100 disabled:text-slate-400 ${
                            waterInvalid
                              ? 'border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-300'
                              : 'border-slate-300 bg-white text-slate-900 focus:border-[#0D9488] focus:ring-[#0D9488]/25'
                          }`}
                        />
                        {waterInvalid ? (
                          <p className="text-[10px] font-bold text-rose-600 mt-1">
                            Nhỏ hơn số cũ ({room.waterOld})
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            = <strong>{calc.waterUsed}</strong> m³ ({formatVND(calc.waterCost)})
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex flex-col justify-center">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Khoán theo người
                        </span>
                        <span className="text-xs font-bold text-slate-900 tabular-nums">
                          {formatVND(calc.waterCost)}
                        </span>
                      </div>
                    )}
                  </td>

                  {/* 6. Tiền phòng & Dịch vụ */}
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right align-top tabular-nums">
                    <span className="text-xs font-bold text-slate-900">
                      {formatVND(room.rentPrice)}
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      DV+Xe: {formatVND(fixedServiceAndParking)}
                    </span>
                  </td>

                  {/* 7. Tổng tiền kỳ này (Tự động nhảy số) */}
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right align-top tabular-nums">
                    <span
                      className={`text-sm font-bold ${
                        hasInvalid ? 'text-rose-600' : 'text-[#0D9488]'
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

                  {/* 8. Trạng thái & Thao tác nhanh */}
                  <td className="px-2.5 py-2 align-middle">
                    <div className="flex items-center justify-center gap-1.5">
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
                                ? 'Nợ / Chưa thu'
                                : 'Chưa thu'}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400 px-1.5 whitespace-nowrap">
                          {room.status === 'maintenance' ? 'Bảo trì' : 'Phòng trống'}
                        </span>
                      )}

                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => onOpenRoomDetail(room.id)}
                        title={`Mở chi tiết phòng ${room.code}`}
                        aria-label={`Mở chi tiết phòng ${room.code}`}
                        className="min-h-[36px] min-w-[36px] px-2 py-1 rounded-lg bg-white border border-[#E2E8F0] hover:bg-slate-50 text-slate-700 inline-flex items-center justify-center transition-colors shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#0D9488]" />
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
