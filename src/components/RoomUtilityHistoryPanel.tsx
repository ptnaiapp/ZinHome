import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Check, Columns3, Lock, X } from 'lucide-react';
import { Room, formatVND, isAdminOrSuperAdmin } from '../types';
import { useStore } from '../context/StoreContext';
import { formatDateDDMMYY } from '../lib/dateFormat';
import { RoomPeriodHistoryRow } from '../lib/utilityHistory';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from './BulkSelectionBar';
import { BulkDeleteConfirmModal } from './BulkDeleteConfirmModal';

type PeriodColKey = 'elec' | 'water' | 'total' | 'recordedAt' | 'status';

interface PeriodColDef {
  key: PeriodColKey;
  label: string;
  colClass: string;
  minWidthPx: number;
}

const PERIOD_COLUMNS: PeriodColDef[] = [
  { key: 'elec', label: 'Điện (cũ → mới)', colClass: 'w-[126px]', minWidthPx: 126 },
  { key: 'water', label: 'Nước (cũ → mới)', colClass: 'w-[126px]', minWidthPx: 126 },
  { key: 'total', label: 'Tổng tiền', colClass: 'w-[108px]', minWidthPx: 108 },
  { key: 'recordedAt', label: 'Ngày chốt', colClass: 'w-[86px]', minWidthPx: 86 },
  { key: 'status', label: 'Trạng thái', colClass: 'w-[96px]', minWidthPx: 96 },
];

const ALL_PERIOD_COL_KEYS: PeriodColKey[] = PERIOD_COLUMNS.map((c) => c.key);
const COMPACT_PERIOD_COL_KEYS: PeriodColKey[] = ['elec', 'water', 'total'];

function getStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_room_util_cols_${safe}`;
}

function loadVisibleCols(key: string): PeriodColKey[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return ALL_PERIOD_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_PERIOD_COL_KEYS;
    const allowed = new Set<PeriodColKey>(ALL_PERIOD_COL_KEYS);
    const valid = parsed.filter(
      (k): k is PeriodColKey => typeof k === 'string' && allowed.has(k as PeriodColKey)
    );
    return valid.length > 0 ? ALL_PERIOD_COL_KEYS.filter((k) => valid.includes(k)) : COMPACT_PERIOD_COL_KEYS;
  } catch {
    return ALL_PERIOD_COL_KEYS;
  }
}

function resolveTableMinWidthClass(totalPx: number): string {
  if (totalPx <= 260) return 'min-w-[260px]';
  if (totalPx <= 380) return 'min-w-[360px]';
  if (totalPx <= 480) return 'min-w-[460px]';
  if (totalPx <= 580) return 'min-w-[560px]';
  if (totalPx <= 680) return 'min-w-[650px]';
  return 'min-w-[700px]';
}

interface RoomUtilityHistoryPanelProps {
  room: Room;
  rows: RoomPeriodHistoryRow[];
  onSelectBillingMonth?: (monthKey: string) => void;
  onClose: () => void;
}

export function RoomUtilityHistoryPanel({
  room,
  rows,
  onSelectBillingMonth,
  onClose,
}: RoomUtilityHistoryPanelProps) {
  const { activeAccount, deleteRoomUtilityPeriodsBatch, showToast } = useStore();
  const isAdmin = isAdminOrSuperAdmin(activeAccount);

  const storageKey = useMemo(
    () => getStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );

  const [visibleCols, setVisibleCols] = useState<PeriodColKey[]>(() =>
    loadVisibleCols(storageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const [selectedMonths, setSelectedMonths] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCols(loadVisibleCols(storageKey));
    setShowColPicker(false);
  }, [storageKey]);

  // Drop stale selections when rows change after deletion
  useEffect(() => {
    const valid = new Set(rows.map((r) => r.monthKey));
    setSelectedMonths((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((mk) => {
        if (valid.has(mk)) next.add(mk);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [rows]);

  useEffect(() => {
    if (!showColPicker) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (colPickerRef.current?.contains(e.target as Node)) return;
      setShowColPicker(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColPicker(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const applyCols = (next: PeriodColKey[]) => {
    const normalized = ALL_PERIOD_COL_KEYS.filter((k) => next.includes(k));
    const safeNext = normalized.length > 0 ? normalized : [...COMPACT_PERIOD_COL_KEYS];
    setVisibleCols(safeNext);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(safeNext));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleCol = (key: PeriodColKey) => {
    if (visibleCols.includes(key)) {
      if (visibleCols.length <= 1) return;
      applyCols(visibleCols.filter((k) => k !== key));
    } else {
      applyCols([...visibleCols, key]);
    }
  };

  const visibleColsSet = useMemo(() => new Set<PeriodColKey>(visibleCols), [visibleCols]);
  const isAllColsVisible = visibleCols.length === ALL_PERIOD_COL_KEYS.length;
  const isCompactActive =
    visibleCols.length === COMPACT_PERIOD_COL_KEYS.length &&
    COMPACT_PERIOD_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const baseWidth = 34 + 86 + (onSelectBillingMonth ? 72 : 0);
    const dynamicWidth = PERIOD_COLUMNS.reduce(
      (sum, col) => (visibleColsSet.has(col.key) ? sum + col.minWidthPx : sum),
      0
    );
    return resolveTableMinWidthClass(baseWidth + dynamicWidth);
  }, [visibleColsSet, onSelectBillingMonth]);

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedMonths.has(r.monthKey)),
    [rows, selectedMonths]
  );

  const allSelected = rows.length > 0 && rows.every((r) => selectedMonths.has(r.monthKey));

  const handleToggleAll = () => {
    setSelectedMonths((prev) => {
      const next = new Set(prev);
      if (allSelected) rows.forEach((r) => next.delete(r.monthKey));
      else rows.forEach((r) => next.add(r.monthKey));
      return next;
    });
  };

  const handleToggleRow = (monthKey: string) => {
    setSelectedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(monthKey)) next.delete(monthKey);
      else next.add(monthKey);
      return next;
    });
  };

  const handleExportExcel = () => {
    if (selectedRows.length === 0) return;
    const cols: ExcelColumnDef<RoomPeriodHistoryRow>[] = [
      { key: 'period', header: 'Kỳ', getValue: (r) => r.label, width: 12 },
    ];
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
    const res = exportToExcelXlsx({
      rows: selectedRows,
      columns: cols,
      sheetName: `Phong ${room.code}`.slice(0, 31),
      filePrefix: `zinhome-theo-ky-phong-${room.code}`,
    });
    if (res.ok) {
      showToast(`Đã xuất ${res.rowCount} kỳ ra file ${res.fileName}`);
    }
  };

  return (
    <div className="space-y-3 min-w-0 max-w-full">
      {/* Header + Toolbar (Select All + Column Picker) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 min-w-0">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0F292E] truncate">
            Lịch sử chốt điện nước · Phòng {room.code}
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            Đối chiếu nhanh chỉ số điện/nước, tổng tiền và trạng thái thu (từ T01/2027).
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-1.5 shrink-0">
          <SelectAllToggleButton
            allSelected={allSelected}
            totalCount={rows.length}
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
                  {visibleCols.length}/{ALL_PERIOD_COL_KEYS.length}
                </span>
              )}
            </button>

            {showColPicker && (
              <div
                role="dialog"
                aria-label="Chọn cột hiển thị lịch sử theo kỳ"
                className="absolute right-0 top-full mt-1.5 z-40 w-[min(290px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-xl p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F292E]">
                    Cột hiển thị ({visibleCols.length}/{ALL_PERIOD_COL_KEYS.length})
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
                    onClick={() => applyCols(COMPACT_PERIOD_COL_KEYS)}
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
                    onClick={() => applyCols(ALL_PERIOD_COL_KEYS)}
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
                  <span className="font-semibold text-[#0F292E]">Kỳ</span>
                  <span>luôn ghim trái</span>
                </div>

                <div className="grid grid-cols-1 gap-1">
                  {PERIOD_COLUMNS.map((col) => {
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

      {/* Bulk Action Bar (unit: kỳ) */}
      <BulkSelectionBar
        selectedCount={selectedRows.length}
        unitLabel="kỳ"
        subtitle="Xuất Excel theo cột đang hiển thị hoặc xóa an toàn"
        showSave={false}
        showDelete={isAdmin}
        onClear={() => setSelectedMonths(new Set())}
        onExportExcel={handleExportExcel}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
      />

      {/* Table */}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/50 p-6 text-center space-y-1.5">
          <CalendarClock className="w-7 h-7 text-[#0FA9B3] mx-auto" />
          <p className="text-sm font-semibold text-[#0F292E]">
            Chưa có kỳ chốt điện nước nào được lưu
          </p>
          <p className="text-xs text-slate-500">
            Khi bấm Lưu ở bảng Chốt điện nước, lịch sử theo kỳ của phòng sẽ tự hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-[#D9EFF1] bg-white overflow-x-auto min-w-0 max-w-full">
          <table className={`w-full table-fixed border-collapse text-left text-xs ${tableMinWidthClass}`}>
            <colgroup>
              <col className="w-[34px]" />
              <col className="w-[86px]" />
              {PERIOD_COLUMNS.map((col) =>
                visibleColsSet.has(col.key) ? (
                  <col key={col.key} className={col.colClass} />
                ) : null
              )}
              {onSelectBillingMonth && <col className="w-[72px]" />}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-[#0F292E] text-white">
              <tr>
                <th className="sticky left-0 z-20 bg-[#0F292E] px-1.5 py-2 text-center border-r border-white/15">
                  <ItemCheckbox
                    checked={allSelected}
                    onToggle={handleToggleAll}
                    ariaLabel="Chọn tất cả kỳ"
                  />
                </th>
                <th className="sticky left-[34px] z-20 bg-[#0F292E] px-2 py-2 font-bold border-r border-white/15 whitespace-nowrap">
                  Kỳ
                </th>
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
                {onSelectBillingMonth && (
                  <th className="px-1.5 py-2 font-bold text-center whitespace-nowrap">
                    Mở
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6F2F3] tabular-nums">
              {rows.map((row) => {
                const isSelected = selectedMonths.has(row.monthKey);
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
                    key={row.monthKey}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#E6F7F8]/60' : 'hover:bg-[#F4FAFB]/80'
                    }`}
                  >
                    <td
                      className={`sticky left-0 z-10 px-1.5 py-2 text-center border-r border-[#E6F2F3] ${stickyBg}`}
                    >
                      <ItemCheckbox
                        checked={isSelected}
                        onToggle={() => handleToggleRow(row.monthKey)}
                        ariaLabel={`Chọn kỳ ${row.label}`}
                      />
                    </td>
                    <td
                      className={`sticky left-[34px] z-10 px-2 py-2 font-bold text-[#0F292E] border-r border-[#E6F2F3] whitespace-nowrap ${stickyBg}`}
                    >
                      {row.label}
                    </td>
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
                    {onSelectBillingMonth && (
                      <td className="px-1.5 py-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectBillingMonth(row.monthKey)}
                          className="h-7 px-2 rounded-lg bg-[#E6F7F8] hover:bg-[#0FA9B3] text-[#0B8A93] hover:text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                        >
                          Xem kỳ
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="pt-1 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700 hover:bg-[#F4FAFB] transition-colors"
        >
          Đóng
        </button>
      </div>

      {/* Bulk Delete Confirm Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && isAdmin}
        title="Xác nhận xóa kỳ chốt điện nước"
        entityLabel="kỳ"
        items={selectedRows.map((r) => ({
          id: r.monthKey,
          label: r.label,
          sublabel: `Phòng ${room.code} · ${formatVND(r.totalAmount)}`,
        }))}
        note="Hóa đơn và lịch sử chốt điện nước của các kỳ đã chọn ở phòng này sẽ bị xóa vĩnh viễn khỏi Cloud Firestore."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const monthKeys = selectedRows.map((r) => r.monthKey);
          if (monthKeys.length === 0) return;
          const res = await deleteRoomUtilityPeriodsBatch(room.id, monthKeys);
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa các kỳ đã chọn.');
          }
          setSelectedMonths(new Set());
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}
