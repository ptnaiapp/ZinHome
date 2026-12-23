import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Columns3,
  History,
  LayoutList,
  Lock,
  RotateCcw,
  Table2,
  X,
} from 'lucide-react';
import { formatVND, isAdminOrSuperAdmin } from '../types';
import { useStore } from '../context/StoreContext';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  BuildingPeriodHistoryRow,
  BuildingRoomPeriodHistoryRow,
  formatPeriodTMMYYYY,
} from '../lib/utilityHistory';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from './BulkSelectionBar';
import { BulkDeleteConfirmModal } from './BulkDeleteConfirmModal';

type HistoryModalMode = 'summary' | 'rooms';
type BldgRoomColKey = 'period' | 'elec' | 'water' | 'total' | 'recordedAt' | 'status';

interface BldgRoomColDef {
  key: BldgRoomColKey;
  label: string;
  colClass: string;
  minWidthPx: number;
}

const BLDG_ROOM_COLUMNS: BldgRoomColDef[] = [
  { key: 'period', label: 'Kỳ', colClass: 'w-[82px]', minWidthPx: 82 },
  { key: 'elec', label: 'Điện (cũ → mới)', colClass: 'w-[126px]', minWidthPx: 126 },
  { key: 'water', label: 'Nước (cũ → mới)', colClass: 'w-[126px]', minWidthPx: 126 },
  { key: 'total', label: 'Tổng tiền', colClass: 'w-[108px]', minWidthPx: 108 },
  { key: 'recordedAt', label: 'Ngày chốt', colClass: 'w-[86px]', minWidthPx: 86 },
  { key: 'status', label: 'Trạng thái', colClass: 'w-[94px]', minWidthPx: 94 },
];

const ALL_BLDG_COL_KEYS: BldgRoomColKey[] = BLDG_ROOM_COLUMNS.map((c) => c.key);
const COMPACT_BLDG_COL_KEYS: BldgRoomColKey[] = ['period', 'elec', 'water', 'total'];

function getStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_bldg_util_cols_${safe}`;
}

function loadVisibleCols(key: string): BldgRoomColKey[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return ALL_BLDG_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_BLDG_COL_KEYS;
    const allowed = new Set<BldgRoomColKey>(ALL_BLDG_COL_KEYS);
    const valid = parsed.filter(
      (k): k is BldgRoomColKey => typeof k === 'string' && allowed.has(k as BldgRoomColKey)
    );
    return valid.length > 0
      ? ALL_BLDG_COL_KEYS.filter((k) => valid.includes(k))
      : COMPACT_BLDG_COL_KEYS;
  } catch {
    return ALL_BLDG_COL_KEYS;
  }
}

function resolveTableMinWidthClass(totalPx: number): string {
  if (totalPx <= 300) return 'min-w-[300px]';
  if (totalPx <= 420) return 'min-w-[400px]';
  if (totalPx <= 520) return 'min-w-[500px]';
  if (totalPx <= 620) return 'min-w-[600px]';
  if (totalPx <= 720) return 'min-w-[680px]';
  return 'min-w-[740px]';
}

interface UtilityHistoryModalProps {
  open: boolean;
  buildingName: string;
  activeMonth: string;
  currentMonth: string;
  rows: BuildingPeriodHistoryRow[];
  roomRows: BuildingRoomPeriodHistoryRow[];
  onClose: () => void;
  onSelectMonth: (monthKey: string) => void;
  onOpenRoomDetail?: (roomId: string) => void;
}

export function UtilityHistoryModal({
  open,
  buildingName,
  activeMonth,
  currentMonth,
  rows,
  roomRows,
  onClose,
  onSelectMonth,
  onOpenRoomDetail,
}: UtilityHistoryModalProps) {
  const { activeAccount, deleteBuildingUtilityPeriodEntriesBatch, showToast } = useStore();
  const isAdmin = isAdminOrSuperAdmin(activeAccount);

  const storageKey = useMemo(
    () => getStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );

  const [mode, setMode] = useState<HistoryModalMode>('summary');
  const [periodFilter, setPeriodFilter] = useState<string>(activeMonth);
  const [visibleCols, setVisibleCols] = useState<BldgRoomColKey[]>(() =>
    loadVisibleCols(storageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCols(loadVisibleCols(storageKey));
    setShowColPicker(false);
  }, [storageKey]);

  useEffect(() => {
    if (!open) return;
    setPeriodFilter(activeMonth);
    setSelectedIds(new Set());
    setShowColPicker(false);
    setBulkDeleteOpen(false);
  }, [open, activeMonth]);

  useEffect(() => {
    if (!open || bulkDeleteOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showColPicker) setShowColPicker(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, bulkDeleteOpen, showColPicker, onClose]);

  useEffect(() => {
    if (!showColPicker) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (colPickerRef.current?.contains(e.target as Node)) return;
      setShowColPicker(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showColPicker]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => set.add(r.monthKey));
    roomRows.forEach((r) => set.add(r.monthKey));
    if (activeMonth) set.add(activeMonth);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [rows, roomRows, activeMonth]);

  const filteredRoomRows = useMemo(() => {
    if (periodFilter === 'all') return roomRows;
    return roomRows.filter((r) => r.monthKey === periodFilter);
  }, [roomRows, periodFilter]);

  // Drop stale selections when rows change after deletion or filter switch
  useEffect(() => {
    const valid = new Set(filteredRoomRows.map((r) => r.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filteredRoomRows]);

  const applyCols = (next: BldgRoomColKey[]) => {
    const normalized = ALL_BLDG_COL_KEYS.filter((k) => next.includes(k));
    const safeNext = normalized.length > 0 ? normalized : [...COMPACT_BLDG_COL_KEYS];
    setVisibleCols(safeNext);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(safeNext));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleCol = (key: BldgRoomColKey) => {
    if (visibleCols.includes(key)) {
      if (visibleCols.length <= 1) return;
      applyCols(visibleCols.filter((k) => k !== key));
    } else {
      applyCols([...visibleCols, key]);
    }
  };

  const visibleColsSet = useMemo(() => new Set<BldgRoomColKey>(visibleCols), [visibleCols]);
  const isAllColsVisible = visibleCols.length === ALL_BLDG_COL_KEYS.length;
  const isCompactActive =
    visibleCols.length === COMPACT_BLDG_COL_KEYS.length &&
    COMPACT_BLDG_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const baseWidth = 34 + 78;
    const dynamicWidth = BLDG_ROOM_COLUMNS.reduce(
      (sum, col) => (visibleColsSet.has(col.key) ? sum + col.minWidthPx : sum),
      0
    );
    return resolveTableMinWidthClass(baseWidth + dynamicWidth);
  }, [visibleColsSet]);

  const selectedRows = useMemo(
    () => filteredRoomRows.filter((r) => selectedIds.has(r.id)),
    [filteredRoomRows, selectedIds]
  );

  const allSelected =
    filteredRoomRows.length > 0 && filteredRoomRows.every((r) => selectedIds.has(r.id));

  const handleToggleAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) filteredRoomRows.forEach((r) => next.delete(r.id));
      else filteredRoomRows.forEach((r) => next.add(r.id));
      return next;
    });
  };

  const handleToggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportExcel = () => {
    if (selectedRows.length === 0) return;
    const cols: ExcelColumnDef<BuildingRoomPeriodHistoryRow>[] = [
      { key: 'roomCode', header: 'Phòng', getValue: (r) => r.roomCode, width: 12 },
    ];
    if (visibleColsSet.has('period')) {
      cols.push({ key: 'period', header: 'Kỳ', getValue: (r) => r.label, width: 12 });
    }
    if (visibleColsSet.has('elec')) {
      cols.push({
        key: 'elec',
        header: 'Điện (cũ → mới)',
        getValue: (r) => `${r.elecOld} → ${r.elecNew} (+${r.elecUsed})`,
        width: 20,
      });
    }
    if (visibleColsSet.has('water')) {
      cols.push({
        key: 'water',
        header: 'Nước (cũ → mới)',
        getValue: (r) =>
          r.waterBillingMode === 'meter'
            ? `${r.waterOld} → ${r.waterNew} (+${r.waterUsed})`
            : r.waterBillingMode === 'per_person'
              ? 'Theo người'
              : 'Khoán phòng',
        width: 20,
      });
    }
    if (visibleColsSet.has('total')) {
      cols.push({
        key: 'total',
        header: 'Tổng tiền (₫)',
        getValue: (r) => r.totalAmount,
        width: 16,
      });
    }
    if (visibleColsSet.has('recordedAt')) {
      cols.push({
        key: 'recordedAt',
        header: 'Ngày chốt',
        getValue: (r) => (r.recordedAt ? formatDateDDMMYY(r.recordedAt) : ''),
        width: 14,
      });
    }
    if (visibleColsSet.has('status')) {
      cols.push({
        key: 'status',
        header: 'Trạng thái',
        getValue: (r) =>
          r.paymentStatus === 'paid'
            ? 'Đã thu'
            : r.paymentStatus === 'debt'
              ? 'Còn nợ'
              : 'Chưa thu',
        width: 14,
      });
    }

    const safeBldg = buildingName
      .replace(/^Zin Home\s*[—–-]\s*/i, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'toa-nha';

    const res = exportToExcelXlsx({
      rows: selectedRows,
      columns: cols,
      sheetName: `Lich su ky`.slice(0, 31),
      filePrefix: `zinhome-lich-su-ky-${safeBldg}`,
    });
    if (res.ok) {
      showToast(`Đã xuất ${res.rowCount} kỳ phòng ra file ${res.fileName}`);
    }
  };

  if (!open) return null;

  const isViewingPastOrOther = activeMonth !== currentMonth;
  const cleanBuildingName = buildingName.replace(/^Zin Home\s*[—–-]\s*/i, '');

  return (
    <div
      className="fixed inset-0 z-[115] bg-[#0F292E]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="utility-history-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`bg-white w-full max-w-full rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden transition-all ${
          mode === 'rooms' ? 'sm:max-w-4xl' : 'sm:max-w-2xl'
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E6F2F3] bg-[#F4FAFB] space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                <History className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2
                  id="utility-history-modal-title"
                  className="text-base font-bold text-[#0F292E] leading-tight truncate"
                >
                  Lịch sử theo kỳ
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {cleanBuildingName} · {rows.length} kỳ · {roomRows.length} bản ghi phòng (từ T01/2027)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng lịch sử theo kỳ"
              className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-white flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-xl border border-[#D9EFF1]">
            <button
              type="button"
              onClick={() => {
                setMode('summary');
                setShowColPicker(false);
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'summary'
                  ? 'bg-[#0FA9B3] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-[#F4FAFB]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5 shrink-0" />
              <span>Tổng hợp kỳ ({rows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('rooms')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'rooms'
                  ? 'bg-[#0FA9B3] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-[#F4FAFB]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Các phòng theo kỳ ({roomRows.length})</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-5 space-y-3 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
          {mode === 'summary' ? (
            <>
              {isViewingPastOrOther && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-amber-900 min-w-0">
                    <CalendarClock className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    <span>
                      Đang xem kỳ <strong>{formatPeriodTMMYYYY(activeMonth)}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMonth(currentMonth);
                      onClose();
                    }}
                    className="min-h-[32px] px-3 py-1 rounded-lg bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Kỳ hiện tại ({formatPeriodTMMYYYY(currentMonth)})</span>
                  </button>
                </div>
              )}

              {rows.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Chưa có dữ liệu chốt điện nước từ T01/2027 cho tòa nhà này.
                </div>
              ) : (
                <div className="space-y-2 min-w-0">
                  {rows.map((row) => {
                    const isActive = row.monthKey === activeMonth;
                    const isCurrent = row.monthKey === currentMonth;
                    return (
                      <div
                        key={row.monthKey}
                        className={`rounded-xl border px-3 py-2.5 sm:px-3.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors min-w-0 ${
                          isActive
                            ? 'bg-[#E6F7F8]/60 border-[#0FA9B3]'
                            : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB]/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-sm font-bold text-[#0F292E] tabular-nums whitespace-nowrap">
                              {row.label}
                            </span>
                            {isActive && (
                              <span className="px-1.5 py-0.5 rounded-md bg-[#0FA9B3] text-white text-[10px] font-bold whitespace-nowrap">
                                Đang xem
                              </span>
                            )}
                            {isCurrent && !isActive && (
                              <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap">
                                Hiện tại
                              </span>
                            )}
                            {row.hasRecordedDocs ? (
                              row.isFullyPaid ? (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>Đã thu đủ</span>
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>Chưa thu ({row.unpaidCount})</span>
                                </span>
                              )
                            ) : (
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold whitespace-nowrap">
                                Chưa chốt
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                            <span>
                              Đã chốt:{' '}
                              <strong className="text-[#0F292E]">
                                {row.closedCount}/{row.totalRooms} phòng
                              </strong>
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span>
                              Tổng:{' '}
                              <strong className="text-[#0B8A93]">
                                {formatVND(row.totalExpected)}
                              </strong>
                            </span>
                            {row.hasRecordedDocs && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span>
                                  Thực thu:{' '}
                                  <strong className="text-emerald-700">
                                    {formatVND(row.totalCollected)}
                                  </strong>
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {row.hasRecordedDocs && (
                            <button
                              type="button"
                              onClick={() => {
                                setPeriodFilter(row.monthKey);
                                setMode('rooms');
                              }}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors"
                            >
                              Đối chiếu
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onSelectMonth(row.monthKey);
                              onClose();
                            }}
                            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                              isActive
                                ? 'bg-white border border-[#0FA9B3] text-[#0B8A93] hover:bg-[#E6F7F8]'
                                : 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                            }`}
                          >
                            {isActive ? 'Đang mở' : 'Xem kỳ này'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Filter & Tools Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <label
                    htmlFor="bldg-history-period-filter"
                    className="text-xs font-semibold text-slate-600 whitespace-nowrap"
                  >
                    Lọc kỳ:
                  </label>
                  <select
                    id="bldg-history-period-filter"
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value)}
                    className="min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-xl border border-[#D9EFF1] bg-white text-xs font-bold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="all">Tất cả kỳ ({roomRows.length})</option>
                    {availablePeriods.map((mk) => {
                      const cnt = roomRows.filter((r) => r.monthKey === mk).length;
                      return (
                        <option key={mk} value={mk}>
                          {formatPeriodTMMYYYY(mk)} ({cnt})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                  <SelectAllToggleButton
                    allSelected={allSelected}
                    totalCount={filteredRoomRows.length}
                    selectedCount={selectedRows.length}
                    onToggle={handleToggleAll}
                    label="Chọn tất cả"
                  />

                  <div ref={colPickerRef} className="relative">
                    <button
                      type="button"
                      aria-expanded={showColPicker}
                      onClick={() => setShowColPicker((p) => !p)}
                      className={`h-[34px] sm:h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        showColPicker || !isAllColsVisible
                          ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                          : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                      }`}
                    >
                      <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                      <span>Ẩn/hiện cột</span>
                      {!isAllColsVisible && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                          {visibleCols.length}/{ALL_BLDG_COL_KEYS.length}
                        </span>
                      )}
                    </button>

                    {showColPicker && (
                      <div
                        role="dialog"
                        aria-label="Chọn cột hiển thị lịch sử các phòng theo kỳ"
                        className="absolute right-0 top-full mt-1.5 z-40 w-[min(280px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-xl p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F292E]">
                            Cột hiển thị ({visibleCols.length}/{ALL_BLDG_COL_KEYS.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowColPicker(false)}
                            aria-label="Đóng bảng chọn cột"
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => applyCols(COMPACT_BLDG_COL_KEYS)}
                            className={`min-h-[30px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                              isCompactActive
                                ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                                : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                            }`}
                          >
                            Gọn
                          </button>
                          <button
                            type="button"
                            onClick={() => applyCols(ALL_BLDG_COL_KEYS)}
                            className={`min-h-[30px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                              isAllColsVisible
                                ? 'bg-[#0FA9B3] border-[#0B8A93] text-white'
                                : 'bg-[#E6F7F8]/60 border-[#B2E5E8] hover:bg-[#E6F7F8] text-[#0B8A93]'
                            }`}
                          >
                            Hiện tất cả
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] text-slate-600">
                          <Lock className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                          <span className="font-semibold text-[#0F292E]">Phòng</span>
                          <span>luôn ghim trái</span>
                        </div>

                        <div className="grid grid-cols-1 gap-1">
                          {BLDG_ROOM_COLUMNS.map((col) => {
                            const active = visibleColsSet.has(col.key);
                            return (
                              <button
                                key={col.key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleCol(col.key)}
                                className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-2 text-left transition-colors ${
                                  active
                                    ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                                    : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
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
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Bulk Selection Bar */}
              <BulkSelectionBar
                selectedCount={selectedRows.length}
                unitLabel="kỳ phòng"
                subtitle="Xuất Excel theo cột đang hiển thị hoặc xóa an toàn"
                showSave={false}
                showDelete={isAdmin}
                onClear={() => setSelectedIds(new Set())}
                onExportExcel={handleExportExcel}
                onDeleteSelected={() => setBulkDeleteOpen(true)}
              />

              {/* Multi-room Period Table */}
              {filteredRoomRows.length === 0 ? (
                <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/50 p-6 text-center space-y-1.5">
                  <CalendarClock className="w-7 h-7 text-[#0FA9B3] mx-auto" />
                  <p className="text-sm font-semibold text-[#0F292E]">
                    Chưa có phòng nào được chốt ở kỳ này
                  </p>
                  <p className="text-xs text-slate-500">
                    Đổi bộ lọc sang &ldquo;Tất cả kỳ&rdquo; hoặc lưu số điện nước để đối chiếu.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-[#D9EFF1] bg-white overflow-x-auto min-w-0 max-w-full">
                  <table className={`w-full table-fixed border-collapse text-left text-xs ${tableMinWidthClass}`}>
                    <colgroup>
                      <col className="w-[34px]" />
                      <col className="w-[78px]" />
                      {BLDG_ROOM_COLUMNS.map((col) =>
                        visibleColsSet.has(col.key) ? (
                          <col key={col.key} className={col.colClass} />
                        ) : null
                      )}
                    </colgroup>
                    <thead className="sticky top-0 z-10 bg-[#0F292E] text-white">
                      <tr>
                        <th className="sticky left-0 z-20 bg-[#0F292E] px-1.5 py-2 text-center border-r border-white/15">
                          <ItemCheckbox
                            checked={allSelected}
                            onToggle={handleToggleAll}
                            ariaLabel="Chọn tất cả kỳ phòng"
                          />
                        </th>
                        <th className="sticky left-[34px] z-20 bg-[#0F292E] px-2 py-2 font-bold border-r border-white/15 whitespace-nowrap">
                          Phòng
                        </th>
                        {visibleColsSet.has('period') && (
                          <th className="px-2 py-2 font-bold border-r border-white/15 whitespace-nowrap">
                            Kỳ
                          </th>
                        )}
                        {visibleColsSet.has('elec') && (
                          <th className="px-2 py-2 font-bold border-r border-white/15 whitespace-nowrap">
                            Điện (cũ → mới)
                          </th>
                        )}
                        {visibleColsSet.has('water') && (
                          <th className="px-2 py-2 font-bold border-r border-white/15 whitespace-nowrap">
                            Nước (cũ → mới)
                          </th>
                        )}
                        {visibleColsSet.has('total') && (
                          <th className="px-2 py-2 font-bold border-r border-white/15 text-right whitespace-nowrap">
                            Tổng tiền
                          </th>
                        )}
                        {visibleColsSet.has('recordedAt') && (
                          <th className="px-2 py-2 font-bold border-r border-white/15 whitespace-nowrap">
                            Ngày chốt
                          </th>
                        )}
                        {visibleColsSet.has('status') && (
                          <th className="px-2 py-2 font-bold text-center whitespace-nowrap">
                            Trạng thái
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6F2F3] tabular-nums">
                      {filteredRoomRows.map((row) => {
                        const isSelected = selectedIds.has(row.id);
                        const statusClass =
                          row.paymentStatus === 'paid'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : row.paymentStatus === 'debt'
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : 'bg-amber-50 border-amber-200 text-amber-800';
                        const statusLabel =
                          row.paymentStatus === 'paid'
                            ? 'Đã thu'
                            : row.paymentStatus === 'debt'
                              ? 'Còn nợ'
                              : 'Chưa thu';
                        const waterText =
                          row.waterBillingMode === 'meter'
                            ? `${row.waterOld} → ${row.waterNew}`
                            : row.waterBillingMode === 'per_person'
                              ? 'Theo người'
                              : 'Khoán phòng';
                        const stickyBg = isSelected ? 'bg-[#E6F7F8]' : 'bg-white';

                        return (
                          <tr
                            key={row.id}
                            className={`transition-colors ${
                              isSelected ? 'bg-[#E6F7F8]/60' : 'hover:bg-[#F4FAFB]/80'
                            }`}
                          >
                            <td
                              className={`sticky left-0 z-10 px-1.5 py-2 text-center border-r border-[#E6F2F3] ${stickyBg}`}
                            >
                              <ItemCheckbox
                                checked={isSelected}
                                onToggle={() => handleToggleRow(row.id)}
                                ariaLabel={`Chọn phòng ${row.roomCode} kỳ ${row.label}`}
                              />
                            </td>
                            <td
                              className={`sticky left-[34px] z-10 px-2 py-2 font-bold border-r border-[#E6F2F3] whitespace-nowrap truncate ${stickyBg}`}
                            >
                              {onOpenRoomDetail ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenRoomDetail(row.roomId);
                                  }}
                                  className="text-[#0B8A93] hover:text-[#0FA9B3] hover:underline font-bold text-left"
                                >
                                  {row.roomCode}
                                </button>
                              ) : (
                                <span className="text-[#0F292E]">{row.roomCode}</span>
                              )}
                            </td>
                            {visibleColsSet.has('period') && (
                              <td className="px-2 py-2 border-r border-[#E6F2F3] font-semibold text-slate-700 whitespace-nowrap">
                                {row.label}
                              </td>
                            )}
                            {visibleColsSet.has('elec') && (
                              <td className="px-2 py-2 border-r border-[#E6F2F3] whitespace-nowrap truncate">
                                <span className="font-semibold text-[#0F292E]">
                                  {row.elecOld} → {row.elecNew}
                                </span>
                                <span className="ml-1 text-[10px] text-[#0B8A93] font-semibold">
                                  (+{row.elecUsed})
                                </span>
                              </td>
                            )}
                            {visibleColsSet.has('water') && (
                              <td className="px-2 py-2 border-r border-[#E6F2F3] whitespace-nowrap truncate">
                                <span className="font-semibold text-[#0F292E]">{waterText}</span>
                                {row.waterBillingMode === 'meter' && (
                                  <span className="ml-1 text-[10px] text-[#0B8A93] font-semibold">
                                    (+{row.waterUsed})
                                  </span>
                                )}
                              </td>
                            )}
                            {visibleColsSet.has('total') && (
                              <td className="px-2 py-2 border-r border-[#E6F2F3] text-right font-bold text-[#0FA9B3] whitespace-nowrap">
                                {formatVND(row.totalAmount)}
                              </td>
                            )}
                            {visibleColsSet.has('recordedAt') && (
                              <td className="px-2 py-2 border-r border-[#E6F2F3] text-slate-600 whitespace-nowrap">
                                {row.recordedAt ? formatDateDDMMYY(row.recordedAt) : '—'}
                              </td>
                            )}
                            {visibleColsSet.has('status') && (
                              <td className="px-2 py-2 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex px-1.5 py-0.5 rounded-md border text-[10.5px] font-bold ${statusClass}`}
                                >
                                  {statusLabel}
                                </span>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Safe Bulk Delete Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && isAdmin}
        title="Xác nhận xóa lịch sử kỳ phòng"
        entityLabel="kỳ phòng"
        items={selectedRows.map((r) => ({
          id: r.id,
          label: `P.${r.roomCode} · ${r.label}`,
          sublabel: formatVND(r.totalAmount),
        }))}
        note="Hóa đơn và lịch sử chốt điện nước của các kỳ phòng đã chọn sẽ bị xóa vĩnh viễn khỏi Cloud Firestore."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const entries = selectedRows.map((r) => ({
            roomId: r.roomId,
            monthKey: r.monthKey,
          }));
          if (entries.length === 0) return;
          const res = await deleteBuildingUtilityPeriodEntriesBatch(entries);
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa các kỳ phòng đã chọn.');
          }
          setSelectedIds(new Set());
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}
