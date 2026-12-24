import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Edit3,
  FileCheck2,
  History,
  Lock,
  Receipt,
  Search,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_MIN_REPORT_MONTH,
  Expense,
  RoomHistoryRecord,
  RoomHistoryType,
  buildMaintenanceExpenseId,
  dedupeInvoiceRoomHistories,
  formatVND,
  getEffectiveBuildingDistrict,
  isAdminOrSuperAdmin,
} from '../types';
import { RoomModalTab } from '../components/RoomActionModal';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import { SearchableCombobox, ComboboxOption } from '../components/SearchableCombobox';
import {
  HistoryEditModal,
  HistoryEditSavePayload,
} from '../components/HistoryEditModal';
import {
  HistoryViewType,
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from '../components/BulkSelectionBar';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';

interface RoomHistoryPageProps {
  onOpenRoom: (roomId: string, tab?: RoomModalTab) => void;
}

type HistorySourceKind = 'room_history' | 'maintenance_report' | 'maintenance_expense';

interface UnifiedHistoryEntry {
  key: string;
  sourceKind: HistorySourceKind;
  sourceId: string;
  type: RoomHistoryType;
  buildingId: string;
  roomId: string;
  roomCode: string;
  monthKey: string;
  occurredAt: string;
  sortKey: string;
  // Optional room_history payload
  roomHistory?: RoomHistoryRecord;
  // Invoice / tenant summary
  paymentStatus?: RoomHistoryRecord['paymentStatus'];
  totalAmount?: number;
  tenantName?: string;
  handoverNote?: string;
  content?: string;
  // Maintenance accounting fields
  repairNote?: string;
  materialCost?: number;
  laborCost?: number;
  maintenanceTotal?: number;
  expenseSynced?: boolean;
  linkedExpenseId?: string;
  handler?: string;
  note?: string;
}

type HistoryColKey = 'period' | 'type' | 'detail' | 'amount' | 'actions';

interface HistoryColDef {
  key: HistoryColKey;
  label: string;
  colClass: string;
  minWidthPx: number;
  adminOnly?: boolean;
}

const HISTORY_COLUMNS: HistoryColDef[] = [
  { key: 'period', label: 'Ngày / Kỳ', colClass: 'w-[96px]', minWidthPx: 96 },
  { key: 'type', label: 'Phân loại', colClass: 'w-[120px]', minWidthPx: 120 },
  { key: 'detail', label: 'Chi tiết', colClass: 'w-[280px]', minWidthPx: 240 },
  { key: 'amount', label: 'Số tiền / Trạng thái', colClass: 'w-[144px]', minWidthPx: 144 },
  { key: 'actions', label: 'Thao tác', colClass: 'w-[116px]', minWidthPx: 116, adminOnly: true },
];

const ALL_HISTORY_COL_KEYS: HistoryColKey[] = HISTORY_COLUMNS.map((c) => c.key);
const COMPACT_HISTORY_COL_KEYS: HistoryColKey[] = ['period', 'amount', 'actions'];

function getColStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_hist_page_cols_${safe}`;
}

function loadVisibleCols(key: string): HistoryColKey[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return ALL_HISTORY_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_HISTORY_COL_KEYS;
    const allowed = new Set<HistoryColKey>(ALL_HISTORY_COL_KEYS);
    const valid = parsed.filter(
      (k): k is HistoryColKey => typeof k === 'string' && allowed.has(k as HistoryColKey)
    );
    return valid.length > 0
      ? ALL_HISTORY_COL_KEYS.filter((k) => valid.includes(k))
      : COMPACT_HISTORY_COL_KEYS;
  } catch {
    return ALL_HISTORY_COL_KEYS;
  }
}

function resolveTableMinWidthClass(totalPx: number): string {
  if (totalPx <= 420) return 'min-w-[400px]';
  if (totalPx <= 560) return 'min-w-[540px]';
  if (totalPx <= 700) return 'min-w-[680px]';
  if (totalPx <= 840) return 'min-w-[800px]';
  return 'min-w-[920px]';
}

const TYPE_META: Record<
  RoomHistoryType,
  {
    label: string;
    textClass: string;
    badgeClass: string;
    iconBg: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  invoice: {
    label: 'Hóa đơn',
    textClass: 'text-[#0B8A93]',
    badgeClass: 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]',
    iconBg: 'bg-[#E6F7F8] text-[#0FA9B3]',
    icon: Receipt,
  },
  tenant: {
    label: 'Khách thuê',
    textClass: 'text-sky-700',
    badgeClass: 'bg-sky-50 border-sky-200 text-sky-700',
    iconBg: 'bg-sky-50 text-sky-600',
    icon: Users,
  },
  contract_residence: {
    label: 'HĐ & Tạm trú',
    textClass: 'text-[#0B8A93]',
    badgeClass: 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]',
    iconBg: 'bg-[#E6F7F8] text-[#0B8A93]',
    icon: FileCheck2,
  },
  maintenance: {
    label: 'Bảo trì',
    textClass: 'text-amber-700',
    badgeClass: 'bg-amber-50 border-amber-200 text-amber-800',
    iconBg: 'bg-amber-50 text-[#F59E0B]',
    icon: Wrench,
  },
};

function formatMonthVi(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey || '—';
  return `T${m[2]}/${m[1]}`;
}

function getExpenseMonthKey(exp: Expense): string {
  if (exp.monthKey && /^\d{4}-\d{2}$/.test(exp.monthKey)) return exp.monthKey;
  if (/^\d{4}-\d{2}/.test(exp.expenseDate || '')) return exp.expenseDate.slice(0, 7);
  return '';
}

function normalizeRoomCodeToken(code?: string): string {
  return (code || '').trim().toLowerCase();
}

function isValidOperatingMonth(raw?: string | null): raw is string {
  return Boolean(raw && /^\d{4}-\d{2}$/.test(raw) && raw >= DEFAULT_MIN_REPORT_MONTH);
}

export function RoomHistoryPage({ onOpenRoom: _onOpenRoom }: RoomHistoryPageProps) {
  const {
    activeAccount,
    buildings,
    rooms,
    roomHistories,
    maintenanceReports,
    expenses,
    residences,
    updateRoomHistory,
    deleteRoomHistory,
    deleteHistoryEntriesBatch,
    updateMaintenanceReportStatus,
    deleteMaintenanceReport,
    updateExpense,
    deleteExpense,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const canDeleteHistory = isAdminOrSuperAdmin(activeAccount);
  const canEditHistory = isAdminOrSuperAdmin(activeAccount);

  const colStorageKey = useMemo(
    () => getColStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );

  const [selectedBuildingId, setSelectedBuildingId] = useState(
    () => loadPersistedNavState().histBuilding || 'all'
  );
  const [selectedRoomId, setSelectedRoomId] = useState(
    () => loadPersistedNavState().histRoom || 'all'
  );
  // Period selection strictly >= 2027-01 or 'all' (never defaults back to 12/2026)
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    const saved = loadPersistedNavState().histMonth;
    if (saved === 'all') return 'all';
    if (isValidOperatingMonth(saved)) return saved;
    return '__auto__';
  });
  const [typeFilter, setTypeFilter] = useState<'all' | RoomHistoryType>(
    () => (loadPersistedNavState().histType as 'all' | RoomHistoryType) || 'all'
  );
  const [viewMode, setViewMode] = useState<HistoryViewType>(
    () => loadPersistedNavState().histView || 'table'
  );
  const [visibleCols, setVisibleCols] = useState<HistoryColKey[]>(() =>
    loadVisibleCols(colStorageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingEntryKey, setEditingEntryKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCols(loadVisibleCols(colStorageKey));
    setShowColPicker(false);
  }, [colStorageKey]);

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

  const buildingMap = useMemo(() => {
    const map = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => map.set(b.id, b));
    return map;
  }, [buildings]);

  const roomByIdMap = useMemo(() => {
    const map = new Map<string, (typeof rooms)[number]>();
    rooms.forEach((r) => map.set(r.id, r));
    return map;
  }, [rooms]);

  const roomsInScope = useMemo(() => {
    return rooms
      .filter((r) => selectedBuildingId === 'all' || r.buildingId === selectedBuildingId)
      .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [rooms, selectedBuildingId]);

  // Build unified history list:
  // - roomHistories with invoice deduplication (1 latest row per building + room + monthKey)
  // - completed maintenanceReports cross-referenced with category='maintenance' expenses
  // - remaining manual roomHistories maintenance entries & unlinked maintenance expenses
  const unifiedEntries = useMemo<UnifiedHistoryEntry[]>(() => {
    const dedupedHistories = dedupeInvoiceRoomHistories(roomHistories);
    const maintenanceExpenses = expenses.filter((e) => e.category === 'maintenance');
    const consumedExpenseIds = new Set<string>();
    const results: UnifiedHistoryEntry[] = [];

    // 1. Add non-maintenance room histories (deduped invoices + all tenant + all contract_residence)
    const manualMaintHistories: RoomHistoryRecord[] = [];
    dedupedHistories.forEach((h) => {
      if (h.type === 'maintenance') {
        manualMaintHistories.push(h);
        return;
      }
      const mKey =
        h.monthKey && /^\d{4}-\d{2}$/.test(h.monthKey)
          ? h.monthKey
          : (h.occurredAt || '').slice(0, 7);
      results.push({
        key: `rh_${h.id}`,
        sourceKind: 'room_history',
        sourceId: h.id,
        type: h.type,
        buildingId: h.buildingId,
        roomId: h.roomId,
        roomCode: h.roomCode || roomByIdMap.get(h.roomId)?.code || '',
        monthKey: mKey,
        occurredAt: (h.occurredAt || h.createdAt || '').slice(0, 10),
        sortKey: h.paidAt || h.createdAt || h.occurredAt || '',
        roomHistory: h,
        paymentStatus: h.paymentStatus,
        totalAmount: h.type === 'invoice' ? h.totalAmount || 0 : h.depositAmount || 0,
        tenantName: h.tenantName,
        handoverNote: h.handoverNote,
        content: h.content,
        handler: h.handler,
        note: h.note,
      });
    });

    // Helper to find matching maintenance expense for a completed report
    const matchExpenseForReport = (
      buildingId: string,
      roomCode: string,
      monthKey: string,
      reportId: string,
      expenseId?: string
    ): Expense | undefined => {
      const fixedId = expenseId || buildMaintenanceExpenseId(reportId);
      const exact = maintenanceExpenses.find(
        (e) =>
          !consumedExpenseIds.has(e.id) &&
          (e.id === fixedId || e.sourceReportId === reportId)
      );
      if (exact) return exact;

      const normCode = normalizeRoomCodeToken(roomCode);
      if (!normCode) return undefined;
      return maintenanceExpenses.find((e) => {
        if (consumedExpenseIds.has(e.id)) return false;
        if (e.buildingId !== buildingId) return false;
        if (monthKey && getExpenseMonthKey(e) !== monthKey) return false;
        const expRoom = normalizeRoomCodeToken(e.roomCode);
        if (expRoom && expRoom === normCode) return true;
        const lowerTitle = (e.title || '').toLowerCase();
        return (
          lowerTitle.includes(`p.${normCode}`) ||
          lowerTitle.includes(`phòng ${normCode}`)
        );
      });
    };

    // 2. Add completed/accepted maintenance reports synced with building expenses
    maintenanceReports
      .filter((r) => r.status === 'completed')
      .forEach((report) => {
        const resolvedDate = (
          report.resolvedAt ||
          report.updatedAt ||
          report.createdAt ||
          ''
        ).slice(0, 10);
        const monthKey =
          report.expenseMonthKey && /^\d{4}-\d{2}$/.test(report.expenseMonthKey)
            ? report.expenseMonthKey
            : resolvedDate.slice(0, 7);
        const roomCode = report.roomCode || roomByIdMap.get(report.roomId)?.code || '';
        const matchedExpense = matchExpenseForReport(
          report.buildingId,
          roomCode,
          monthKey,
          report.id,
          report.expenseId
        );
        if (matchedExpense) {
          consumedExpenseIds.add(matchedExpense.id);
        }

        const matCost = Math.max(
          0,
          Number(report.materialCost ?? matchedExpense?.materialCost ?? 0) || 0
        );
        const labCost = Math.max(
          0,
          Number(report.laborCost ?? matchedExpense?.laborCost ?? 0) || 0
        );
        const totalCost = matchedExpense
          ? Math.max(0, Number(matchedExpense.amount) || 0)
          : Math.max(0, Number(report.totalCost ?? matCost + labCost) || 0);
        const repairNote = (
          report.repairNote ||
          report.adminNote ||
          report.description ||
          report.title ||
          ''
        ).trim();

        results.push({
          key: `mr_${report.id}`,
          sourceKind: 'maintenance_report',
          sourceId: report.id,
          type: 'maintenance',
          buildingId: report.buildingId,
          roomId: report.roomId,
          roomCode,
          monthKey,
          occurredAt: resolvedDate,
          sortKey: report.resolvedAt || report.updatedAt || report.createdAt || '',
          tenantName: report.reporterName,
          content: report.title,
          repairNote,
          materialCost: matCost,
          laborCost: labCost,
          maintenanceTotal: totalCost,
          totalAmount: totalCost,
          expenseSynced: Boolean(matchedExpense),
          linkedExpenseId: matchedExpense?.id,
        });
      });

    // 3. Keep manual/legacy maintenance roomHistories (reconciling unconsumed expense if found)
    manualMaintHistories.forEach((h) => {
      const mKey =
        h.monthKey && /^\d{4}-\d{2}$/.test(h.monthKey)
          ? h.monthKey
          : (h.occurredAt || '').slice(0, 7);
      const roomCode = h.roomCode || roomByIdMap.get(h.roomId)?.code || '';
      const normCode = normalizeRoomCodeToken(roomCode);
      const matchedExp = maintenanceExpenses.find((e) => {
        if (consumedExpenseIds.has(e.id)) return false;
        if (e.buildingId !== h.buildingId) return false;
        if (mKey && getExpenseMonthKey(e) !== mKey) return false;
        if (normCode) {
          const expRoom = normalizeRoomCodeToken(e.roomCode);
          if (expRoom === normCode) return true;
          const lower = (e.title || '').toLowerCase();
          return lower.includes(`p.${normCode}`) || lower.includes(`phòng ${normCode}`);
        }
        return false;
      });
      if (matchedExp) {
        consumedExpenseIds.add(matchedExp.id);
      }

      const matCost = Math.max(0, Number(matchedExp?.materialCost ?? 0) || 0);
      const labCost = Math.max(0, Number(matchedExp?.laborCost ?? 0) || 0);
      const totalCost = Math.max(0, Number(matchedExp?.amount ?? h.cost ?? 0) || 0);

      results.push({
        key: `rh_${h.id}`,
        sourceKind: 'room_history',
        sourceId: h.id,
        type: 'maintenance',
        buildingId: h.buildingId,
        roomId: h.roomId,
        roomCode,
        monthKey: mKey,
        occurredAt: (h.occurredAt || h.createdAt || '').slice(0, 10),
        sortKey: h.createdAt || h.occurredAt || '',
        roomHistory: h,
        content: h.content,
        repairNote: h.content,
        materialCost: matCost,
        laborCost: labCost,
        maintenanceTotal: totalCost,
        totalAmount: totalCost,
        expenseSynced: Boolean(matchedExp),
        linkedExpenseId: matchedExp?.id,
        handler: h.handler,
      });
    });

    // 4. Include any remaining unlinked maintenance expenses so profit deductions reconcile 100%
    maintenanceExpenses.forEach((exp) => {
      if (consumedExpenseIds.has(exp.id)) return;
      const mKey = getExpenseMonthKey(exp);
      const matchedRoom = exp.roomCode
        ? rooms.find(
            (r) =>
              r.buildingId === exp.buildingId &&
              normalizeRoomCodeToken(r.code) === normalizeRoomCodeToken(exp.roomCode)
          )
        : undefined;
      const matCost = Math.max(0, Number(exp.materialCost ?? 0) || 0);
      const labCost = Math.max(0, Number(exp.laborCost ?? 0) || 0);
      const totalCost = Math.max(0, Number(exp.amount) || 0);

      results.push({
        key: `exp_${exp.id}`,
        sourceKind: 'maintenance_expense',
        sourceId: exp.id,
        type: 'maintenance',
        buildingId: exp.buildingId,
        roomId: matchedRoom?.id || '',
        roomCode: exp.roomCode || matchedRoom?.code || 'Toàn tòa',
        monthKey: mKey,
        occurredAt: (exp.expenseDate || mKey).slice(0, 10),
        sortKey: exp.expenseDate || mKey || '',
        content: exp.title,
        repairNote: exp.title,
        materialCost: matCost,
        laborCost: labCost,
        maintenanceTotal: totalCost,
        totalAmount: totalCost,
        expenseSynced: true,
        linkedExpenseId: exp.id,
      });
    });

    return results.sort((a, b) => {
      const dCmp = (b.occurredAt || '').localeCompare(a.occurredAt || '');
      if (dCmp !== 0) return dCmp;
      return (b.sortKey || '').localeCompare(a.sortKey || '');
    });
  }, [roomHistories, maintenanceReports, expenses, rooms, roomByIdMap]);

  // Available periods strictly >= 2027-01 (ascending & descending)
  const availablePeriodsAsc = useMemo(() => {
    const set = new Set<string>();
    unifiedEntries.forEach((e) => {
      if (isValidOperatingMonth(e.monthKey)) set.add(e.monthKey);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [unifiedEntries]);

  const availablePeriodsDesc = useMemo(
    () => [...availablePeriodsAsc].reverse(),
    [availablePeriodsAsc]
  );

  // Resolve initial '__auto__' strictly to newest period with data >= 2027-01 (or 'all' if none yet)
  const effectivePeriod = useMemo(() => {
    if (selectedPeriod === 'all') return 'all';
    if (selectedPeriod === '__auto__') {
      return availablePeriodsDesc[0] || 'all';
    }
    if (isValidOperatingMonth(selectedPeriod)) return selectedPeriod;
    return availablePeriodsDesc[0] || 'all';
  }, [selectedPeriod, availablePeriodsDesc]);

  useEffect(() => {
    updatePersistedNavState({
      histDistrict: 'all',
      histBuilding: selectedBuildingId,
      histRoom: selectedRoomId,
      histMonth: effectivePeriod,
      histFromDate: '',
      histToDate: '',
      histType: typeFilter,
      histView: viewMode,
    });
  }, [
    selectedBuildingId,
    selectedRoomId,
    effectivePeriod,
    typeFilter,
    viewMode,
  ]);

  const currentPeriodIdxAsc =
    effectivePeriod === 'all' ? -1 : availablePeriodsAsc.indexOf(effectivePeriod);
  const prevPeriodKey =
    effectivePeriod === 'all'
      ? availablePeriodsDesc[0] || null
      : currentPeriodIdxAsc > 0
        ? availablePeriodsAsc[currentPeriodIdxAsc - 1]
        : null;
  const nextPeriodKey =
    effectivePeriod === 'all'
      ? null
      : currentPeriodIdxAsc >= 0 && currentPeriodIdxAsc < availablePeriodsAsc.length - 1
        ? availablePeriodsAsc[currentPeriodIdxAsc + 1]
        : null;

  const buildingOptions = useMemo<ComboboxOption[]>(() => {
    return buildings.map((b) => ({
      value: b.id,
      label: b.name.replace('Zin Home — ', ''),
      sublabel: b.address || getEffectiveBuildingDistrict(b) || undefined,
    }));
  }, [buildings]);

  const roomOptions = useMemo<ComboboxOption[]>(() => {
    return roomsInScope.map((r) => {
      const bShort =
        buildingMap.get(r.buildingId)?.name.replace('Zin Home — ', '') || '';
      return {
        value: r.id,
        label: `Phòng ${r.code}`,
        sublabel: selectedBuildingId === 'all' && bShort ? bShort : r.tenantName || undefined,
      };
    });
  }, [roomsInScope, buildingMap, selectedBuildingId]);

  // Scope + period + search filtered entries (before tab type filter) so tab counts stay accurate
  const baseFilteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return unifiedEntries.filter((h) => {
      if (selectedBuildingId !== 'all' && h.buildingId !== selectedBuildingId) {
        return false;
      }
      if (selectedRoomId !== 'all' && h.roomId !== selectedRoomId) {
        return false;
      }
      if (effectivePeriod !== 'all') {
        if (h.monthKey !== effectivePeriod) return false;
      } else {
        // Even in "Tất cả kỳ", keep operating history aligned >= 2027-01 if such data exists
        if (availablePeriodsDesc.length > 0 && h.monthKey && h.monthKey < DEFAULT_MIN_REPORT_MONTH) {
          return false;
        }
      }
      if (q) {
        const bName = buildingMap.get(h.buildingId)?.name || '';
        const haystack = [
          h.roomCode,
          bName,
          h.tenantName || '',
          h.content || '',
          h.repairNote || '',
          h.handoverNote || '',
          h.handler || '',
          h.note || '',
          h.monthKey || '',
          formatMonthVi(h.monthKey || ''),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    unifiedEntries,
    selectedBuildingId,
    selectedRoomId,
    effectivePeriod,
    availablePeriodsDesc.length,
    searchQuery,
    buildingMap,
  ]);

  const tabCounts = useMemo(() => {
    return {
      all: baseFilteredEntries.length,
      invoice: baseFilteredEntries.filter((r) => r.type === 'invoice').length,
      tenant: baseFilteredEntries.filter((r) => r.type === 'tenant').length,
      contract_residence: baseFilteredEntries.filter((r) => r.type === 'contract_residence').length,
      maintenance: baseFilteredEntries.filter((r) => r.type === 'maintenance').length,
    };
  }, [baseFilteredEntries]);

  const filteredRecords = useMemo(() => {
    if (typeFilter === 'all') return baseFilteredEntries;
    return baseFilteredEntries.filter((r) => r.type === typeFilter);
  }, [baseFilteredEntries, typeFilter]);

  // Drop stale selections when filtered list changes
  useEffect(() => {
    const valid = new Set(filteredRecords.map((r) => r.key));
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((k) => {
        if (valid.has(k)) next.add(k);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filteredRecords]);

  const summary = useMemo(() => {
    const invs = filteredRecords.filter((r) => r.type === 'invoice');
    const totalBilled = invs.reduce((s, r) => s + (r.totalAmount || 0), 0);
    const totalPaid = invs
      .filter((r) => r.paymentStatus === 'paid')
      .reduce((s, r) => s + (r.totalAmount || 0), 0);
    const maintCost = filteredRecords
      .filter((r) => r.type === 'maintenance')
      .reduce((s, r) => s + (r.maintenanceTotal || 0), 0);
    return {
      count: filteredRecords.length,
      invoiceCount: invs.length,
      totalBilled,
      totalPaid,
      maintCost,
    };
  }, [filteredRecords]);

  const columnDefsForRole = useMemo(
    () => HISTORY_COLUMNS.filter((c) => !c.adminOnly || canEditHistory || canDeleteHistory),
    [canEditHistory, canDeleteHistory]
  );
  const allowedColKeysForRole = useMemo(
    () => columnDefsForRole.map((c) => c.key),
    [columnDefsForRole]
  );
  const compactColKeysForRole = useMemo(
    () => COMPACT_HISTORY_COL_KEYS.filter((k) => allowedColKeysForRole.includes(k)),
    [allowedColKeysForRole]
  );

  const applyCols = (next: HistoryColKey[]) => {
    const normalized = ALL_HISTORY_COL_KEYS.filter((k) => next.includes(k));
    const safeNext = normalized.length > 0 ? normalized : [...COMPACT_HISTORY_COL_KEYS];
    setVisibleCols(safeNext);
    try {
      window.localStorage.setItem(colStorageKey, JSON.stringify(safeNext));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleCol = (key: HistoryColKey) => {
    if (visibleCols.includes(key)) {
      const visibleForRole = visibleCols.filter((k) => allowedColKeysForRole.includes(k));
      if (visibleForRole.length <= 1) return;
      applyCols(visibleCols.filter((k) => k !== key));
    } else {
      applyCols([...visibleCols, key]);
    }
  };

  const visibleColsSet = useMemo(() => new Set<HistoryColKey>(visibleCols), [visibleCols]);
  const visibleCountForRole = useMemo(
    () => allowedColKeysForRole.filter((k) => visibleColsSet.has(k)).length,
    [allowedColKeysForRole, visibleColsSet]
  );
  const isAllColsVisible = visibleCountForRole === allowedColKeysForRole.length;
  const isCompactActive =
    visibleCountForRole === compactColKeysForRole.length &&
    compactColKeysForRole.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const baseWidth = 36 + 150;
    const dynamicWidth = columnDefsForRole.reduce(
      (sum, col) => (visibleColsSet.has(col.key) ? sum + col.minWidthPx : sum),
      0
    );
    return resolveTableMinWidthClass(baseWidth + dynamicWidth);
  }, [columnDefsForRole, visibleColsSet]);

  const selectedRecords = useMemo(
    () => filteredRecords.filter((r) => selectedKeys.has(r.key)),
    [filteredRecords, selectedKeys]
  );
  const allSelected =
    filteredRecords.length > 0 && filteredRecords.every((r) => selectedKeys.has(r.key));

  const handleToggleAll = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allSelected) filteredRecords.forEach((r) => next.delete(r.key));
      else filteredRecords.forEach((r) => next.add(r.key));
      return next;
    });
  };

  const handleToggleRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const describeEntry = (entry: UnifiedHistoryEntry): string => {
    if (entry.type === 'invoice' && entry.roomHistory) {
      const h = entry.roomHistory;
      const elecText = `Điện ${h.elecOld ?? 0}→${h.elecNew ?? 0} (${h.elecUsed ?? 0} kWh)`;
      const waterText =
        h.waterMode === 'per_person'
          ? `Nước ${h.occupants ?? 0} người`
          : h.waterMode === 'per_room'
            ? 'Nước Khoán tháng'
            : `Nước ${h.waterOld ?? 0}→${h.waterNew ?? 0} (${h.waterUsed ?? 0} m³)`;
      const noteSuffix = h.note ? ` · ${h.note}` : '';
      return `${elecText} · ${waterText}${noteSuffix}`;
    }
    if (entry.type === 'tenant') {
      return `Khách ${entry.tenantName || 'thuê'} trả phòng · ${entry.handoverNote || 'Hoàn tất bàn giao'}`;
    }
    if (entry.type === 'maintenance') {
      return entry.repairNote || entry.content || 'Nghiệm thu bảo trì';
    }
    return entry.content || 'Cập nhật vận hành phòng';
  };

  const handleExportExcel = () => {
    if (selectedRecords.length === 0) return;
    const cols: ExcelColumnDef<UnifiedHistoryEntry>[] = [
      {
        key: 'room',
        header: 'Phòng',
        getValue: (r) => (r.roomCode === 'Toàn tòa' ? 'Toàn tòa' : `P.${r.roomCode}`),
        width: 12,
      },
      {
        key: 'building',
        header: 'Tòa nhà',
        getValue: (r) =>
          buildingMap.get(r.buildingId)?.name.replace('Zin Home — ', '') || 'Zin Home',
        width: 18,
      },
    ];
    if (viewMode === 'cards' || visibleColsSet.has('period')) {
      cols.push({
        key: 'period',
        header: 'Kỳ',
        getValue: (r) => (r.monthKey ? formatMonthVi(r.monthKey) : '—'),
        width: 11,
      });
      cols.push({
        key: 'date',
        header: 'Ngày',
        getValue: (r) => (r.occurredAt ? formatDateDDMMYY(r.occurredAt) : '—'),
        width: 12,
      });
    }
    if (viewMode === 'cards' || visibleColsSet.has('type')) {
      cols.push({
        key: 'type',
        header: 'Phân loại',
        getValue: (r) => TYPE_META[r.type]?.label || r.type,
        width: 14,
      });
    }
    if (viewMode === 'cards' || visibleColsSet.has('detail')) {
      cols.push({
        key: 'detail',
        header: 'Chi tiết',
        getValue: (r) => describeEntry(r),
        width: 40,
      });
    }
    if (viewMode === 'cards' || visibleColsSet.has('amount')) {
      cols.push({
        key: 'amount',
        header: 'Số tiền (₫)',
        getValue: (r) =>
          r.type === 'invoice'
            ? r.totalAmount || 0
            : r.type === 'maintenance'
              ? r.maintenanceTotal || 0
              : r.type === 'tenant'
                ? r.totalAmount || 0
                : 0,
        width: 15,
      });
      cols.push({
        key: 'status',
        header: 'Trạng thái',
        getValue: (r) => {
          if (r.type === 'invoice') {
            return r.paymentStatus === 'paid'
              ? 'Đã thu'
              : r.paymentStatus === 'debt'
                ? 'Còn nợ'
                : 'Chưa thu';
          }
          if (r.type === 'maintenance') return 'Đã nghiệm thu';
          return 'Đã xử lý';
        },
        width: 14,
      });
    }
    const res = exportToExcelXlsx({
      rows: selectedRecords,
      columns: cols,
      sheetName: 'Lich su phong',
      filePrefix: 'zinhome-lich-su-phong',
    });
    if (res.ok) {
      showToast(`Đã xuất ${res.rowCount} mục ra file ${res.fileName}`);
    }
  };

  const handleRequestDeleteEntry = (entry: UnifiedHistoryEntry) => {
    if (!canDeleteHistory) {
      showToast('Chỉ Admin hoặc Super Admin mới có quyền xóa lịch sử.');
      return;
    }
    const bldName =
      buildingMap.get(entry.buildingId)?.name.replace('Zin Home — ', '') || 'Zin Home';
    const metaLabel = TYPE_META[entry.type]?.label || 'Lịch sử';
    const confirmLabel =
      entry.type === 'maintenance'
        ? (entry.content || entry.repairNote || `Bao tri ${entry.occurredAt}`).trim()
        : `${metaLabel} ${entry.roomCode} ${entry.occurredAt}`.trim() || 'XOA LICH SU';

    requestDelete({
      title: `Xóa bản ghi ${metaLabel.toLowerCase()}`,
      subtitle: `${entry.roomCode ? `Phòng ${entry.roomCode} · ` : ''}${bldName}`,
      description: (
        <>
          Bản ghi <strong>{metaLabel}</strong>
          {entry.roomCode ? (
            <>
              {' '}
              của phòng <strong>{entry.roomCode}</strong>
            </>
          ) : null}{' '}
          ({entry.occurredAt ? formatDateDDMMYY(entry.occurredAt) : entry.monthKey})
          {entry.type === 'maintenance' && (entry.maintenanceTotal || 0) > 0 ? (
            <>
              {' '}
              và khoản chi bảo trì liên kết (
              <strong className="tabular-nums">
                {formatVND(entry.maintenanceTotal || 0)}
              </strong>
              )
            </>
          ) : null}{' '}
          sẽ bị xóa khỏi hệ thống và Cloud Firestore.
        </>
      ),
      confirmText: confirmLabel,
      onConfirm: async () => {
        if (entry.sourceKind === 'room_history') {
          await deleteRoomHistory(entry.sourceId);
        } else if (entry.sourceKind === 'maintenance_report') {
          const res = await deleteMaintenanceReport(entry.sourceId);
          if (!res.ok && res.error) showToast(res.error);
        } else if (entry.sourceKind === 'maintenance_expense') {
          await deleteExpense(entry.sourceId);
        }
        if (editingEntryKey === entry.key) {
          setEditingEntryKey(null);
        }
      },
    });
  };

  const editingEntry = useMemo(
    () => (editingEntryKey ? unifiedEntries.find((e) => e.key === editingEntryKey) || null : null),
    [editingEntryKey, unifiedEntries]
  );

  const handleSaveEditedEntry = async (
    entry: UnifiedHistoryEntry,
    payload: HistoryEditSavePayload
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canEditHistory) {
      return { ok: false, error: 'Chỉ Admin hoặc Super Admin mới có quyền chỉnh sửa lịch sử.' };
    }

    if (entry.sourceKind === 'maintenance_report') {
      const mat = Math.max(0, Math.round(payload.materialCost ?? 0));
      const lab = Math.max(0, Math.round(payload.laborCost ?? 0));
      return updateMaintenanceReportStatus({
        reportId: entry.sourceId,
        status: 'completed',
        repairNote: payload.repairNote ?? entry.repairNote ?? '',
        adminNote: payload.repairNote ?? entry.repairNote ?? '',
        materialCost: mat,
        laborCost: lab,
        totalCost: mat + lab,
        expenseMonthKey: payload.expenseMonthKey || entry.monthKey,
      });
    }

    if (entry.sourceKind === 'maintenance_expense') {
      const mat = Math.max(0, Math.round(payload.materialCost ?? 0));
      const lab = Math.max(0, Math.round(payload.laborCost ?? 0));
      const total = mat + lab;
      const resolvedMonth =
        payload.expenseMonthKey && /^\d{4}-\d{2}$/.test(payload.expenseMonthKey)
          ? payload.expenseMonthKey
          : entry.monthKey;
      const currentMonthKey = new Date().toISOString().slice(0, 7);
      const expenseDate =
        resolvedMonth === currentMonthKey
          ? new Date().toISOString().slice(0, 10)
          : `${resolvedMonth}-01`;
      const roomLabel =
        entry.roomCode && entry.roomCode !== 'Toàn tòa' ? ` P.${entry.roomCode}` : '';
      return updateExpense(entry.sourceId, {
        title: `[Bảo trì${roomLabel}] ${(payload.repairNote || 'Sửa chữa bảo trì').trim()} (VT ${formatVND(mat)} + Công ${formatVND(lab)})`,
        materialCost: mat,
        laborCost: lab,
        amount: total,
        monthKey: resolvedMonth,
        expenseDate,
      });
    }

    if (entry.type === 'maintenance') {
      const mat = Math.max(0, Math.round(payload.materialCost ?? 0));
      const lab = Math.max(0, Math.round(payload.laborCost ?? 0));
      return updateRoomHistory(
        entry.sourceId,
        {
          content: payload.repairNote ?? entry.content ?? '',
          monthKey: payload.expenseMonthKey || entry.monthKey,
          cost: mat + lab,
        },
        {
          materialCost: mat,
          laborCost: lab,
          linkedExpenseId: entry.linkedExpenseId,
        }
      );
    }

    if (entry.type === 'invoice') {
      return updateRoomHistory(entry.sourceId, {
        monthKey: payload.monthKey,
        occurredAt: payload.occurredAt,
        paymentStatus: payload.paymentStatus,
        elecOld: payload.elecOld,
        elecNew: payload.elecNew,
        elecCost: payload.elecCost,
        waterOld: payload.waterOld,
        waterNew: payload.waterNew,
        waterCost: payload.waterCost,
        occupants: payload.occupants,
        rentPrice: payload.rentPrice,
        serviceFee: payload.serviceFee,
        parkingFee: payload.parkingFee,
        totalAmount: payload.totalAmount,
        note: payload.note,
      });
    }

    if (entry.type === 'contract_residence') {
      return updateRoomHistory(
        entry.sourceId,
        {
          occurredAt: payload.occurredAt,
          content: payload.content,
          handler: payload.handler,
        },
        {
          syncContractEnd: payload.syncContractEnd,
          syncResidenceNote: payload.syncResidenceNote,
        }
      );
    }

    return updateRoomHistory(entry.sourceId, {
      occurredAt: payload.occurredAt,
      tenantName: payload.tenantName,
      tenantPhone: payload.tenantPhone,
      depositAmount: payload.depositAmount,
      handoverNote: payload.handoverNote,
      content: payload.handoverNote,
    });
  };

  return (
    <div className="space-y-4 min-w-0 max-w-full overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Lịch sử phòng theo tháng
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tra cứu tổng hợp hóa đơn (đã khử trùng theo kỳ), khách thuê, hợp đồng & bảo trì từ T01/2027.
          </p>
        </div>
      </div>

      {/* 4 Dynamic KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="zin-card px-3.5 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Tổng lượt ghi nhận</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5">{summary.count}</p>
        </div>
        <div className="zin-card px-3.5 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Hóa đơn kỳ ({summary.invoiceCount})</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5 truncate">
            {formatVND(summary.totalBilled)}
          </p>
        </div>
        <div className="zin-card px-3.5 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Đã thu trong danh sách</p>
          <p className="text-xl font-bold text-[#0FA9B3] tabular-nums mt-0.5 truncate">
            {formatVND(summary.totalPaid)}
          </p>
        </div>
        <div className="zin-card px-3.5 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Chi phí bảo trì</p>
          <p className="text-xl font-bold text-[#F59E0B] tabular-nums mt-0.5 truncate">
            {formatVND(summary.maintCost)}
          </p>
        </div>
      </div>

      {/* Filter Toolbar (compact 2-row lookup) */}
      <div className="zin-card p-3 sm:p-4 space-y-2.5 min-w-0">
        {/* Hàng 1: Combobox Tòa nhà + Combobox Phòng */}
        <div className="grid grid-cols-2 gap-2 min-w-0">
          <SearchableCombobox
            value={selectedBuildingId}
            onChange={(val) => {
              setSelectedBuildingId(val);
              setSelectedRoomId('all');
            }}
            options={buildingOptions}
            allOptionLabel={`Tất cả tòa nhà (${buildings.length})`}
            placeholder="Tất cả tòa nhà"
            ariaLabel="Chọn hoặc tìm tòa nhà"
            emptyText="Không tìm thấy tòa nhà"
          />

          <SearchableCombobox
            value={selectedRoomId}
            onChange={setSelectedRoomId}
            options={roomOptions}
            allOptionLabel={`Tất cả phòng (${roomsInScope.length})`}
            placeholder="Tất cả phòng"
            ariaLabel="Chọn hoặc tìm phòng"
            emptyText="Không tìm thấy phòng"
          />
        </div>

        {/* Hàng 2: Tìm kiếm nhanh (có ×) + cụm < / Kỳ / > */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm số phòng, tên khách, kỳ, nội dung, ghi chú..."
              aria-label="Tìm kiếm nhanh lịch sử"
              className="w-full min-w-0 h-[40px] pl-9 pr-9 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/60 focus:bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Cụm < / Kỳ / > (mốc >= 2027-01, có Tất cả kỳ) */}
          <div className="inline-flex items-center gap-1 shrink-0 min-w-0">
            <button
              type="button"
              disabled={!prevPeriodKey}
              onClick={() => {
                if (prevPeriodKey) setSelectedPeriod(prevPeriodKey);
              }}
              title={
                prevPeriodKey
                  ? `Lùi về ${formatMonthVi(prevPeriodKey)}`
                  : `Không có kỳ trước ${formatMonthVi(DEFAULT_MIN_REPORT_MONTH)}`
              }
              aria-label="Chuyển về kỳ trước"
              className="h-[40px] w-[34px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#E6F7F8] disabled:opacity-35 disabled:cursor-not-allowed text-[#0F292E] inline-flex items-center justify-center shrink-0 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <select
              aria-label="Chọn kỳ lịch sử"
              value={effectivePeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="h-[40px] flex-1 sm:flex-none min-w-[126px] px-2.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả kỳ</option>
              {availablePeriodsDesc.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthVi(mk)}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!nextPeriodKey}
              onClick={() => {
                if (nextPeriodKey) setSelectedPeriod(nextPeriodKey);
              }}
              title={
                nextPeriodKey
                  ? `Tiến tới ${formatMonthVi(nextPeriodKey)}`
                  : 'Đang ở kỳ mới nhất'
              }
              aria-label="Chuyển sang kỳ tiếp theo"
              className="h-[40px] w-[34px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#E6F7F8] disabled:opacity-35 disabled:cursor-not-allowed text-[#0F292E] inline-flex items-center justify-center shrink-0 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Chip lọc loại nằm gọn riêng ở trên */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-1 border-t border-[#E6F2F3] min-w-0">
          {(
            [
              { id: 'all', label: 'Tất cả', count: tabCounts.all },
              { id: 'invoice', label: 'Hóa đơn', count: tabCounts.invoice },
              { id: 'tenant', label: 'Khách thuê', count: tabCounts.tenant },
              { id: 'contract_residence', label: 'HĐ & Tạm trú', count: tabCounts.contract_residence },
              { id: 'maintenance', label: 'Bảo trì', count: tabCounts.maintenance },
            ] as const
          ).map((tab) => {
            const active = typeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  active
                    ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                    : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Bulk Selection Bar */}
      <BulkSelectionBar
        selectedCount={selectedRecords.length}
        subtitle="Xuất Excel đúng cột đang hiện hoặc xóa an toàn"
        showSave={false}
        showDelete={canDeleteHistory}
        onClear={() => setSelectedKeys(new Set())}
        onExportExcel={handleExportExcel}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
      />

      {/* Hàng thanh công cụ riêng ngay sát trên bảng/lưới */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <SelectAllToggleButton
          allSelected={allSelected}
          totalCount={filteredRecords.length}
          selectedCount={selectedRecords.length}
          onToggle={handleToggleAll}
          label="Chọn tất cả"
        />

        <div className="flex items-center gap-1.5 shrink-0">
          {viewMode === 'table' && (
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
                    {visibleCountForRole}/{allowedColKeysForRole.length}
                  </span>
                )}
              </button>

              {showColPicker && (
                <div
                  role="dialog"
                  aria-label="Chọn cột hiển thị lịch sử phòng"
                  className="absolute right-0 top-full mt-1.5 z-40 w-[min(270px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F292E]">
                      Cột hiển thị ({visibleCountForRole}/{allowedColKeysForRole.length})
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
                      onClick={() => applyCols(compactColKeysForRole)}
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
                      onClick={() => applyCols(allowedColKeysForRole)}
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
                    <span className="font-semibold text-[#0F292E]">Phòng · Tòa nhà</span>
                    <span>luôn ghim trái</span>
                  </div>

                  <div className="grid grid-cols-1 gap-1">
                    {columnDefsForRole.map((col) => {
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
          )}

          <ViewModeIconToggle
            value={viewMode}
            onChange={setViewMode}
            cardsLabel="Chế độ Ô"
            tableLabel="Chế độ Lưới"
            ariaLabel="Chế độ hiển thị lịch sử phòng"
          />
        </div>
      </div>

      {/* History List: Table (Lưới) or Cards (Ô 2 cột cố định) */}
      {filteredRecords.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <History className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Chưa có lịch sử phù hợp trong bộ lọc này
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {typeFilter === 'maintenance'
              ? 'Khi nghiệm thu hoàn thành báo cáo sự cố hoặc ghi nhận chi phí bảo trì, dữ liệu sẽ tự động hiển thị tại đây.'
              : 'Thử chọn “Tất cả kỳ” hoặc đổi bộ lọc tòa nhà, phòng, từ khóa.'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        /* Lưới View (table-fixed, sticky left, internal horizontal scroll) */
        <div className="zin-card overflow-hidden min-w-0 max-w-full">
          <div className="overflow-x-auto min-w-0 max-w-full">
            <table className={`w-full table-fixed text-left border-collapse text-xs ${tableMinWidthClass}`}>
              <colgroup>
                <col className="w-[36px]" />
                <col className="w-[150px]" />
                {columnDefsForRole.map((col) =>
                  visibleColsSet.has(col.key) ? (
                    <col key={col.key} className={col.colClass} />
                  ) : null
                )}
              </colgroup>
              <thead className="sticky top-0 z-10 bg-[#0F292E] text-white">
                <tr>
                  <th className="sticky left-0 z-20 bg-[#0F292E] py-2.5 px-1.5 text-center border-r border-white/15">
                    <ItemCheckbox
                      checked={allSelected}
                      onToggle={handleToggleAll}
                      ariaLabel="Chọn tất cả bản ghi lịch sử"
                    />
                  </th>
                  <th className="sticky left-[36px] z-20 bg-[#0F292E] py-2.5 px-2.5 font-bold border-r border-white/15 whitespace-nowrap">
                    Phòng · Tòa nhà
                  </th>
                  {visibleColsSet.has('period') && (
                    <th className="py-2.5 px-2.5 font-bold border-r border-white/15 whitespace-nowrap">
                      {typeFilter === 'maintenance' ? 'Nghiệm thu / Kỳ' : 'Ngày / Kỳ'}
                    </th>
                  )}
                  {visibleColsSet.has('type') && (
                    <th className="py-2.5 px-2.5 font-bold border-r border-white/15 whitespace-nowrap">
                      Phân loại
                    </th>
                  )}
                  {visibleColsSet.has('detail') && (
                    <th className="py-2.5 px-2.5 font-bold border-r border-white/15 whitespace-nowrap">
                      {typeFilter === 'maintenance' ? 'Hỏng gì & Chi tiết' : 'Chi tiết'}
                    </th>
                  )}
                  {visibleColsSet.has('amount') && (
                    <th className="py-2.5 px-2.5 font-bold border-r border-white/15 text-right whitespace-nowrap">
                      Số tiền / Trạng thái
                    </th>
                  )}
                  {(canEditHistory || canDeleteHistory) && visibleColsSet.has('actions') && (
                    <th className="py-2.5 px-2 font-bold text-center whitespace-nowrap">
                      Thao tác
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6F2F3] tabular-nums">
                {filteredRecords.map((entry) => {
                  const meta = TYPE_META[entry.type] || TYPE_META.maintenance;
                  const Icon = meta.icon;
                  const bldName =
                    buildingMap.get(entry.buildingId)?.name.replace('Zin Home — ', '') ||
                    'Zin Home';
                  const amount =
                    entry.type === 'invoice'
                      ? entry.totalAmount || 0
                      : entry.type === 'maintenance'
                        ? entry.maintenanceTotal || 0
                        : entry.type === 'tenant'
                          ? entry.totalAmount || 0
                          : null;
                  const isSelected = selectedKeys.has(entry.key);
                  const stickyBg = isSelected ? 'bg-[#E6F7F8]' : 'bg-white';

                  return (
                    <tr
                      key={entry.key}
                      onClick={() => setEditingEntryKey(entry.key)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#E6F7F8]/60' : 'hover:bg-[#F4FAFB]'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 py-2.5 px-1.5 text-center border-r border-[#E6F2F3] ${stickyBg}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ItemCheckbox
                          checked={isSelected}
                          onToggle={() => handleToggleRow(entry.key)}
                          ariaLabel={`Chọn ${meta.label} ${entry.roomCode}`}
                        />
                      </td>
                      <td
                        className={`sticky left-[36px] z-10 py-2.5 px-2.5 border-r border-[#E6F2F3] ${stickyBg}`}
                      >
                        <p className="font-bold text-[#0F292E] truncate">
                          {entry.roomCode === 'Toàn tòa' ? 'Toàn tòa' : `Phòng ${entry.roomCode}`}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{bldName}</p>
                      </td>
                      {visibleColsSet.has('period') && (
                        <td className="py-2.5 px-2.5 border-r border-[#E6F2F3] whitespace-nowrap">
                          <p className="font-semibold text-[#0F292E]">
                            {entry.monthKey ? formatMonthVi(entry.monthKey) : '—'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {entry.occurredAt ? formatDateDDMMYY(entry.occurredAt) : '—'}
                          </p>
                        </td>
                      )}
                      {visibleColsSet.has('type') && (
                        <td className="py-2.5 px-2.5 border-r border-[#E6F2F3] whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            <Icon className="w-3 h-3 shrink-0" />
                            <span className="truncate">{meta.label}</span>
                          </span>
                        </td>
                      )}
                      {visibleColsSet.has('detail') && (
                        <td className="py-2.5 px-2.5 border-r border-[#E6F2F3] text-slate-600">
                          <p className="truncate font-medium text-[#0F292E]">
                            {describeEntry(entry)}
                          </p>
                          {entry.type === 'maintenance' && (
                            <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                              VT {formatVND(entry.materialCost || 0)} + Công{' '}
                              {formatVND(entry.laborCost || 0)}
                              {entry.expenseSynced
                                ? ` · Đã trừ ${formatMonthVi(entry.monthKey)}`
                                : ''}
                            </p>
                          )}
                        </td>
                      )}
                      {visibleColsSet.has('amount') && (
                        <td className="py-2.5 px-2.5 border-r border-[#E6F2F3] text-right whitespace-nowrap">
                          {amount !== null ? (
                            <div>
                              <span
                                className={`font-bold ${
                                  entry.type === 'maintenance'
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#0F292E]'
                                }`}
                              >
                                {formatVND(amount)}
                              </span>
                              {entry.type === 'invoice' && (
                                <p
                                  className={`text-[10.5px] font-semibold ${
                                    entry.paymentStatus === 'paid'
                                      ? 'text-[#0FA9B3]'
                                      : entry.paymentStatus === 'debt'
                                        ? 'text-rose-600'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {entry.paymentStatus === 'paid'
                                    ? 'Đã thu'
                                    : entry.paymentStatus === 'debt'
                                      ? 'Còn nợ'
                                      : 'Chưa thu'}
                                </p>
                              )}
                              {entry.type === 'maintenance' && (
                                <p className="text-[10.5px] font-semibold text-[#0B8A93]">
                                  Đã nghiệm thu
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#0B8A93]">
                              Đã xử lý
                            </span>
                          )}
                        </td>
                      )}
                      {(canEditHistory || canDeleteHistory) && visibleColsSet.has('actions') && (
                        <td
                          className="py-2 px-1.5 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {canEditHistory && (
                              <button
                                type="button"
                                onClick={() => setEditingEntryKey(entry.key)}
                                title="Sửa bản ghi lịch sử"
                                aria-label="Sửa bản ghi lịch sử"
                                className="h-7 px-2 inline-flex items-center gap-1 rounded-lg border border-[#B2E5E8] bg-[#E6F7F8]/80 hover:bg-[#0FA9B3] text-[#0B8A93] hover:text-white text-[11px] font-bold transition-colors"
                              >
                                <Edit3 className="w-3 h-3 shrink-0" />
                                <span>Sửa</span>
                              </button>
                            )}
                            {canDeleteHistory && (
                              <button
                                type="button"
                                onClick={() => handleRequestDeleteEntry(entry)}
                                title="Xóa bản ghi lịch sử"
                                aria-label="Xóa bản ghi lịch sử"
                                className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Ô View: 2 thẻ/hàng cố định */
        <div className="grid grid-cols-2 gap-2 min-w-0 max-w-full">
          {filteredRecords.map((entry) => {
            const meta = TYPE_META[entry.type] || TYPE_META.maintenance;
            const bldName =
              buildingMap.get(entry.buildingId)?.name.replace('Zin Home — ', '') ||
              'Zin Home';
            const amount =
              entry.type === 'invoice'
                ? entry.totalAmount || 0
                : entry.type === 'maintenance'
                  ? entry.maintenanceTotal || 0
                  : null;
            const isSelected = selectedKeys.has(entry.key);
            const topStatusLabel =
              entry.type === 'invoice'
                ? entry.paymentStatus === 'paid'
                  ? 'Đã thu'
                  : entry.paymentStatus === 'debt'
                    ? 'Còn nợ'
                    : 'Chưa thu'
                : meta.label;
            const topStatusClass =
              entry.type === 'invoice'
                ? entry.paymentStatus === 'paid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : entry.paymentStatus === 'debt'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                : meta.badgeClass;

            return (
              <article
                key={entry.key}
                onClick={() => setEditingEntryKey(entry.key)}
                className={`min-w-0 max-w-full overflow-hidden rounded-2xl border p-2.5 sm:p-3 flex flex-col gap-1.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#E6F7F8]/60 border-[#0FA9B3] shadow-xs'
                    : 'bg-white border-[#D9EFF1] hover:border-[#0FA9B3]/70'
                }`}
              >
                {/* Top row: checkbox + title | status badge top-right */}
                <div className="flex items-start justify-between gap-1.5 min-w-0">
                  <div className="flex items-start gap-1.5 min-w-0 flex-1">
                    <span
                      className="pt-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ItemCheckbox
                        checked={isSelected}
                        onToggle={() => handleToggleRow(entry.key)}
                        ariaLabel={`Chọn ${meta.label} ${entry.roomCode}`}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-[#0F292E] leading-tight truncate">
                        {entry.roomCode === 'Toàn tòa' ? 'Toàn tòa' : `P.${entry.roomCode}`}
                      </p>
                      <p className="text-[10.5px] sm:text-[11px] text-slate-500 truncate leading-tight">
                        {bldName}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-md border text-[9.5px] sm:text-[10px] font-bold whitespace-nowrap shrink-0 ${topStatusClass}`}
                  >
                    {topStatusLabel}
                  </span>
                </div>

                {/* Period + Date (dd/mm/yy) + Amount */}
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] tabular-nums min-w-0">
                  <span className="text-slate-500 truncate">
                    {entry.monthKey ? formatMonthVi(entry.monthKey) : '—'} ·{' '}
                    {entry.occurredAt ? formatDateDDMMYY(entry.occurredAt) : '—'}
                  </span>
                  {amount !== null && (
                    <span
                      className={`font-bold whitespace-nowrap ${
                        entry.type === 'maintenance' ? 'text-[#F59E0B]' : 'text-[#0FA9B3]'
                      }`}
                    >
                      {formatVND(amount)}
                    </span>
                  )}
                </div>

                {/* Detail */}
                <p className="text-[11px] text-slate-700 leading-snug line-clamp-2 break-words tabular-nums">
                  {describeEntry(entry)}
                </p>

                {entry.type === 'maintenance' && (
                  <p className="text-[10px] text-slate-500 bg-[#F0FDFA] border border-[#B2E5E8]/70 rounded-lg px-2 py-1 truncate tabular-nums">
                    VT {formatVND(entry.materialCost || 0)} + Công{' '}
                    {formatVND(entry.laborCost || 0)}
                  </p>
                )}

                {/* Actions (Admin+) */}
                {(canEditHistory || canDeleteHistory) && (
                  <div
                    className="mt-auto pt-1 flex items-center justify-end gap-1 border-t border-slate-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canEditHistory && (
                      <button
                        type="button"
                        onClick={() => setEditingEntryKey(entry.key)}
                        className="h-7 px-2 rounded-lg border border-[#B2E5E8] bg-[#E6F7F8]/80 hover:bg-[#0FA9B3] text-[#0B8A93] hover:text-white text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                      >
                        <Edit3 className="w-3 h-3 shrink-0" />
                        <span>Sửa</span>
                      </button>
                    )}
                    {canDeleteHistory && (
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteEntry(entry)}
                        aria-label="Xóa bản ghi lịch sử"
                        title="Xóa bản ghi lịch sử"
                        className="h-7 w-7 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center transition-colors shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Safe Bulk Delete Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && canDeleteHistory}
        title="Xác nhận xóa lịch sử đã chọn"
        entityLabel="mục"
        items={selectedRecords.map((r) => {
          const metaLabel = TYPE_META[r.type]?.label || 'Lịch sử';
          const bName =
            buildingMap.get(r.buildingId)?.name.replace('Zin Home — ', '') || 'Zin Home';
          return {
            id: r.key,
            label: `${metaLabel} ${r.roomCode} ${r.monthKey ? formatMonthVi(r.monthKey) : ''}`.trim(),
            sublabel: `${bName} · ${r.occurredAt ? formatDateDDMMYY(r.occurredAt) : '—'}`,
          };
        })}
        note="Các bản ghi lịch sử (và khoản chi bảo trì liên kết nếu có) sẽ bị xóa vĩnh viễn khỏi Cloud Firestore."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const res = await deleteHistoryEntriesBatch(
            selectedRecords.map((r) => ({
              sourceKind: r.sourceKind,
              sourceId: r.sourceId,
            }))
          );
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa các mục đã chọn.');
          }
          setSelectedKeys(new Set());
          setBulkDeleteOpen(false);
        }}
      />

      {editingEntry && (
        <HistoryEditModal
          entry={editingEntry}
          building={buildingMap.get(editingEntry.buildingId)}
          room={editingEntry.roomId ? roomByIdMap.get(editingEntry.roomId) : undefined}
          residenceNote={
            editingEntry.roomId
              ? residences.find((r) => r.roomId === editingEntry.roomId)?.note
              : undefined
          }
          canEdit={canEditHistory}
          canDelete={canDeleteHistory}
          onSave={(payload) => handleSaveEditedEntry(editingEntry, payload)}
          onDelete={() => handleRequestDeleteEntry(editingEntry)}
          onClose={() => setEditingEntryKey(null)}
        />
      )}
    </div>
  );
}
