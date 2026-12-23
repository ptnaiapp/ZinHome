import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Columns3,
  DoorOpen,
  FileCheck2,
  Filter,
  ListChecks,
  Loader2,
  Lock,
  MessageSquareText,
  Receipt,
  Search,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_MIN_REPORT_MONTH,
  MaintenanceReport,
  MaintenanceStatus,
  NavTab,
  formatVND,
  getEffectiveBuildingDistrict,
  isAdminOrSuperAdmin,
} from '../types';
import { RoomModalTab } from '../components/RoomActionModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import {
  MaintenanceCompletionModal,
  MaintenanceCompletionPayload,
} from '../components/MaintenanceCompletionModal';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from '../components/BulkSelectionBar';
import { useConfirmAction } from '../components/ConfirmDeleteModal';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import {
  TodoCategory,
  TodoItem,
  getEffectiveTodoMonth,
  scanSystemTodos,
} from '../lib/todoScanner';

type TodoFilterTab = 'all' | TodoCategory;
type TodoViewMode = 'tiles' | 'grid';
type TodoColKey =
  | 'category'
  | 'roomBuilding'
  | 'status'
  | 'detail'
  | 'meta'
  | 'amount'
  | 'actions';

interface TodoColDef {
  key: TodoColKey;
  label: string;
  colClass: string;
  headerAlignClass: string;
  widthPx: number;
}

const TODO_TABLE_COLUMNS: TodoColDef[] = [
  {
    key: 'category',
    label: 'Phân loại',
    colClass: 'w-[100px]',
    headerAlignClass: 'text-left',
    widthPx: 100,
  },
  {
    key: 'roomBuilding',
    label: 'Phòng / Tòa',
    colClass: 'w-[126px]',
    headerAlignClass: 'text-left',
    widthPx: 126,
  },
  {
    key: 'status',
    label: 'Trạng thái',
    colClass: 'w-[104px]',
    headerAlignClass: 'text-center',
    widthPx: 104,
  },
  {
    key: 'detail',
    label: 'Chi tiết',
    colClass: 'w-[196px]',
    headerAlignClass: 'text-left',
    widthPx: 196,
  },
  {
    key: 'meta',
    label: 'Hạn / Ngày',
    colClass: 'w-[104px]',
    headerAlignClass: 'text-center',
    widthPx: 104,
  },
  {
    key: 'amount',
    label: 'Số tiền',
    colClass: 'w-[112px]',
    headerAlignClass: 'text-right',
    widthPx: 112,
  },
  {
    key: 'actions',
    label: 'Thao tác',
    colClass: 'w-[196px]',
    headerAlignClass: 'text-center',
    widthPx: 196,
  },
];

const ALL_TODO_COL_KEYS: TodoColKey[] = TODO_TABLE_COLUMNS.map((c) => c.key);
const COMPACT_TODO_COL_KEYS: TodoColKey[] = ['category', 'status', 'actions'];

function readStoredTodoViewMode(key: string): TodoViewMode {
  try {
    return window.localStorage.getItem(key) === 'grid' ? 'grid' : 'tiles';
  } catch {
    return 'tiles';
  }
}

function readStoredTodoCols(key: string): TodoColKey[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [...ALL_TODO_COL_KEYS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...ALL_TODO_COL_KEYS];
    const valid = parsed.filter((k): k is TodoColKey =>
      ALL_TODO_COL_KEYS.includes(k as TodoColKey)
    );
    return valid.length > 0 ? ALL_TODO_COL_KEYS.filter((k) => valid.includes(k)) : [...ALL_TODO_COL_KEYS];
  } catch {
    return [...ALL_TODO_COL_KEYS];
  }
}

function resolveTableMinWidthClass(totalWidthPx: number): string {
  if (totalWidthPx <= 480) return 'min-w-[440px]';
  if (totalWidthPx <= 620) return 'min-w-[580px]';
  if (totalWidthPx <= 760) return 'min-w-[720px]';
  if (totalWidthPx <= 900) return 'min-w-[860px]';
  if (totalWidthPx <= 1040) return 'min-w-[980px]';
  return 'min-w-[1080px]';
}

interface TodoPageProps {
  onNavigate: (tab: NavTab) => void;
  onOpenRoom: (roomId: string, tab?: RoomModalTab) => void;
  onOpenResidence: (residenceId: string | null, roomId?: string) => void;
  onOpenQuickExcel: (buildingId?: string, monthKey?: string) => void;
}

const BADGE_TONE_CLASSES: Record<TodoItem['badgeTone'], string> = {
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  teal: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

const CATEGORY_ICON_META: Record<
  TodoCategory,
  {
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBoxClass: string;
    activeCardClass: string;
    accentTextClass: string;
  }
> = {
  unpaid: {
    label: 'Phòng chưa thu',
    shortLabel: 'Chưa thu',
    icon: Receipt,
    iconBoxClass: 'bg-amber-50 text-[#D97706] border-amber-200',
    activeCardClass: 'border-[#F59E0B] bg-amber-50/45 ring-1 ring-[#F59E0B]/30',
    accentTextClass: 'text-[#D97706]',
  },
  utility: {
    label: 'Tới kỳ ghi điện nước',
    shortLabel: 'Điện nước',
    icon: Zap,
    iconBoxClass: 'bg-[#E6F7F8] text-[#0FA9B3] border-[#B2E5E8]',
    activeCardClass: 'border-[#0FA9B3] bg-[#E6F7F8]/55 ring-1 ring-[#0FA9B3]/30',
    accentTextClass: 'text-[#0B8A93]',
  },
  maintenance: {
    label: 'Sửa chữa & bảo trì',
    shortLabel: 'Bảo trì',
    icon: Wrench,
    iconBoxClass: 'bg-rose-50 text-rose-600 border-rose-200',
    activeCardClass: 'border-rose-400 bg-rose-50/40 ring-1 ring-rose-300/60',
    accentTextClass: 'text-rose-600',
  },
  documents: {
    label: 'Giấy tờ & hợp đồng',
    shortLabel: 'Giấy tờ',
    icon: FileCheck2,
    iconBoxClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeCardClass: 'border-sky-400 bg-sky-50/45 ring-1 ring-sky-300/60',
    accentTextClass: 'text-sky-700',
  },
};

function formatMonthLabelVi(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `T${m[2]}/${m[1]}`;
}

export function TodoPage({
  onNavigate,
  onOpenRoom,
  onOpenResidence,
  onOpenQuickExcel,
}: TodoPageProps) {
  const {
    activeAccount,
    activePermissions,
    buildings,
    rooms,
    invoices,
    residences,
    roomHistories,
    maintenanceReports,
    updateMaintenanceReportStatus,
    updateRoomPaymentStatus,
    deleteMaintenanceReportsBatch,
    deleteResidencesBatch,
    showToast,
  } = useStore();
  const { requestConfirm } = useConfirmAction();

  const safeAccountStorageKey = useMemo(
    () => (activeAccount.id || activeAccount.username || 'default').replace(/[^a-zA-Z0-9_-]/g, '_'),
    [activeAccount.id, activeAccount.username]
  );
  const viewModeStorageKey = `zinhome_todo_view_${safeAccountStorageKey}`;
  const colsStorageKey = `zinhome_todo_cols_${safeAccountStorageKey}`;

  const [viewMode, setViewMode] = useState<TodoViewMode>(() =>
    readStoredTodoViewMode(viewModeStorageKey)
  );
  const [visibleCols, setVisibleCols] = useState<TodoColKey[]>(() =>
    readStoredTodoCols(colsStorageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setViewMode(readStoredTodoViewMode(viewModeStorageKey));
    setVisibleCols(readStoredTodoCols(colsStorageKey));
    setShowColPicker(false);
  }, [viewModeStorageKey, colsStorageKey]);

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

  const handleChangeViewMode = (next: TodoViewMode) => {
    setViewMode(next);
    if (next !== 'grid') setShowColPicker(false);
    try {
      window.localStorage.setItem(viewModeStorageKey, next);
    } catch {
      // Ignore storage quota errors
    }
  };

  const applyVisibleCols = (next: TodoColKey[]) => {
    const normalized = ALL_TODO_COL_KEYS.filter((k) => next.includes(k));
    const safeNext = normalized.length > 0 ? normalized : [...COMPACT_TODO_COL_KEYS];
    setVisibleCols(safeNext);
    try {
      window.localStorage.setItem(colsStorageKey, JSON.stringify(safeNext));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleCol = (key: TodoColKey) => {
    setVisibleCols((prev) => {
      const exists = prev.includes(key);
      if (exists && prev.length <= 1) return prev;
      const next = exists
        ? prev.filter((k) => k !== key)
        : ALL_TODO_COL_KEYS.filter((k) => k === key || prev.includes(k));
      try {
        window.localStorage.setItem(colsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const visibleColsSet = useMemo(() => new Set(visibleCols), [visibleCols]);
  const isAllColsVisible = visibleCols.length === ALL_TODO_COL_KEYS.length;
  const isCompactPresetActive =
    visibleCols.length === COMPACT_TODO_COL_KEYS.length &&
    COMPACT_TODO_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const colsWidth = TODO_TABLE_COLUMNS.filter((c) => visibleColsSet.has(c.key)).reduce(
      (sum, c) => sum + c.widthPx,
      0
    );
    return resolveTableMinWidthClass(colsWidth + 206);
  }, [visibleColsSet]);

  const [selectedDistrict, setSelectedDistrict] = useState<string>('all');
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [periodMonth, setPeriodMonth] = useState<string>(() => getEffectiveTodoMonth());
  const [activeFilter, setActiveFilter] = useState<TodoFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const [completingReport, setCompletingReport] = useState<MaintenanceReport | null>(null);
  const [noteModalReport, setNoteModalReport] = useState<MaintenanceReport | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [noteStatusDraft, setNoteStatusDraft] = useState<MaintenanceStatus>('in_progress');
  const [savingNote, setSavingNote] = useState(false);

  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canViewRooms = activePermissions.rooms.view;
  const canEditRooms = activePermissions.rooms.edit;
  const canViewResidence = activePermissions.residence.view;
  const canManageMaintenance =
    isAdmin || activePermissions.rooms.edit || activePermissions.assets.edit;

  const permFlags = useMemo(
    () => ({
      maintenance: isAdmin || canViewRooms || activePermissions.assets.view,
      utility: canViewRooms,
      unpaid: canViewRooms,
      documents: canViewResidence || canViewRooms,
    }),
    [isAdmin, canViewRooms, canViewResidence, activePermissions.assets.view]
  );

  const activeBuildings = useMemo(
    () => buildings.filter((b) => b.status !== 'archived'),
    [buildings]
  );

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return activeBuildings;
    if (selectedDistrict === '__unassigned__') {
      return activeBuildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return activeBuildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [activeBuildings, selectedDistrict]);

  const effectiveBuildingFilter = useMemo(() => {
    if (selectedBuildingId === 'all') return 'all';
    return buildingsInDistrict.some((b) => b.id === selectedBuildingId)
      ? selectedBuildingId
      : 'all';
  }, [buildingsInDistrict, selectedBuildingId]);

  const scopedBuildings = useMemo(() => {
    if (effectiveBuildingFilter !== 'all') {
      return buildingsInDistrict.filter((b) => b.id === effectiveBuildingFilter);
    }
    return buildingsInDistrict;
  }, [buildingsInDistrict, effectiveBuildingFilter]);

  const scanResult = useMemo(
    () =>
      scanSystemTodos({
        buildings: scopedBuildings,
        rooms,
        invoices,
        residences,
        roomHistories,
        maintenanceReports,
        periodMonth,
        buildingIdFilter: effectiveBuildingFilter,
        permissions: permFlags,
      }),
    [
      scopedBuildings,
      rooms,
      invoices,
      residences,
      roomHistories,
      maintenanceReports,
      periodMonth,
      effectiveBuildingFilter,
      permFlags,
    ]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    return scanResult.items.filter((item) => {
      if (activeFilter !== 'all' && item.category !== activeFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = `${item.title} ${item.subtitle} ${item.detail} ${item.buildingName} ${item.roomCode || ''} ${item.badgeText}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [scanResult.items, activeFilter, normalizedQuery]);

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((i) => selectedIds.has(i.id));

  const selectedItems = useMemo(
    () => filteredItems.filter((i) => selectedIds.has(i.id)),
    [filteredItems, selectedIds]
  );

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredItems.forEach((item) => next.delete(item.id));
      } else {
        filteredItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  };

  const handleBulkQuickSave = () => {
    if (selectedItems.length === 0 || bulkSaving) return;
    const maintTargets = canManageMaintenance
      ? selectedItems.filter((i) => i.category === 'maintenance' && i.report)
      : [];
    const unpaidTargets = canEditRooms
      ? selectedItems.filter((i) => i.category === 'unpaid' && i.roomId)
      : [];
    const otherCount = selectedItems.length - maintTargets.length - unpaidTargets.length;

    if (maintTargets.length === 0 && unpaidTargets.length === 0) {
      showToast(
        'Các mục đã chọn (điện nước/giấy tờ) cần mở trang xử lý chi tiết hoặc xuất Excel để theo dõi.'
      );
      return;
    }

    const changeLines: Array<{ label: string; from: string; to: string }> = [];
    if (maintTargets.length > 0) {
      changeLines.push({
        label: 'Bảo trì & sự cố',
        from: `${maintTargets.length} mục chưa hoàn thành`,
        to: 'Đánh dấu Hoàn thành',
      });
    }
    if (unpaidTargets.length > 0) {
      changeLines.push({
        label: 'Phòng chưa thu',
        from: `${unpaidTargets.length} phòng chưa thu/còn nợ`,
        to: 'Đánh dấu Đã thu',
      });
    }
    if (otherCount > 0) {
      changeLines.push({
        label: 'Mục khác giữ nguyên',
        from: `${otherCount} mục điện nước / giấy tờ`,
        to: 'Không thay đổi tự động',
      });
    }

    requestConfirm({
      title: 'Lưu nhanh & đồng bộ hàng loạt',
      targetName: `${selectedItems.length} việc đã chọn`,
      tone: 'teal',
      changes: changeLines,
      description:
        'Trạng thái sẽ được cập nhật trực tiếp lên Cloud Firestore cho các mục bảo trì và thu tiền đủ quyền xử lý.',
      onConfirm: async () => {
        setBulkSaving(true);
        let okCount = 0;
        let failCount = 0;
        try {
          for (const item of maintTargets) {
            if (!item.report) continue;
            const res = await updateMaintenanceReportStatus({
              reportId: item.report.id,
              status: 'completed',
              repairNote: item.report.repairNote || item.report.adminNote || 'Hoàn thành nhanh từ Việc cần làm',
            });
            if (res.ok) okCount += 1;
            else failCount += 1;
          }
          for (const item of unpaidTargets) {
            if (!item.roomId) continue;
            await updateRoomPaymentStatus(item.roomId, 'paid');
            okCount += 1;
          }
          setSelectedIds(new Set());
          if (failCount > 0) {
            showToast(`Đã lưu ${okCount} mục · ${failCount} mục lỗi chưa cập nhật được.`);
          } else {
            showToast(`Đã lưu nhanh & đồng bộ ${okCount} mục lên Cloud.`);
          }
        } finally {
          setBulkSaving(false);
        }
      },
    });
  };

  const handleExportSelectedExcel = () => {
    if (selectedItems.length === 0) return;
    const cols: ExcelColumnDef<TodoItem>[] = [
      { key: 'title', header: 'Tiêu đề', getValue: (i) => i.title, width: 32 },
    ];
    if (visibleColsSet.has('category') || viewMode === 'tiles') {
      cols.push({
        key: 'category',
        header: 'Phân loại',
        getValue: (i) => CATEGORY_ICON_META[i.category].shortLabel,
        width: 14,
      });
    }
    if (visibleColsSet.has('roomBuilding') || viewMode === 'tiles') {
      cols.push({
        key: 'roomBuilding',
        header: 'Phòng / Tòa',
        getValue: (i) => i.subtitle,
        width: 24,
      });
    }
    if (visibleColsSet.has('status') || viewMode === 'tiles') {
      cols.push({
        key: 'status',
        header: 'Trạng thái',
        getValue: (i) => i.badgeText,
        width: 16,
      });
    }
    if (visibleColsSet.has('detail') || viewMode === 'tiles') {
      cols.push({
        key: 'detail',
        header: 'Chi tiết',
        getValue: (i) => i.detail,
        width: 40,
      });
    }
    if (visibleColsSet.has('meta') || viewMode === 'tiles') {
      cols.push({
        key: 'meta',
        header: 'Hạn / Ngày',
        getValue: (i) => i.meta || '',
        width: 18,
      });
    }
    if (visibleColsSet.has('amount') || viewMode === 'tiles') {
      cols.push({
        key: 'amount',
        header: 'Số tiền (₫)',
        getValue: (i) => (typeof i.amount === 'number' ? i.amount : ''),
        width: 16,
      });
    }

    const res = exportToExcelXlsx({
      rows: selectedItems,
      columns: cols,
      sheetName: 'ViecCanLam',
      filePrefix: 'zinhome-viec-can-lam',
    });
    if (res.ok) {
      showToast(`Đã xuất ${res.rowCount} mục ra file ${res.fileName}`);
    }
  };

  const urgentCount = useMemo(
    () => scanResult.items.filter((i) => i.urgent).length,
    [scanResult.items]
  );

  const unpaidTotalAmount = useMemo(
    () =>
      scanResult.items
        .filter((i) => i.category === 'unpaid')
        .reduce((sum, i) => sum + (i.amount || 0), 0),
    [scanResult.items]
  );

  const handleOpenNoteModal = (report: MaintenanceReport) => {
    setNoteModalReport(report);
    setNoteDraft(report.adminNote || '');
    setNoteStatusDraft(report.status === 'pending' ? 'in_progress' : report.status);
  };

  const handleSaveMaintenanceNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModalReport) return;
    setSavingNote(true);
    try {
      const res = await updateMaintenanceReportStatus({
        reportId: noteModalReport.id,
        status: noteStatusDraft,
        adminNote: noteDraft.trim(),
      });
      if (!res.ok) {
        showToast(res.error || 'Không thể lưu ghi chú xử lý sự cố.');
        return;
      }
      showToast('Đã lưu ghi chú xử lý sự cố.');
      setNoteModalReport(null);
    } finally {
      setSavingNote(false);
    }
  };

  const handleConfirmComplete = async (
    payload: MaintenanceCompletionPayload
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await updateMaintenanceReportStatus({
      reportId: payload.reportId,
      status: 'completed',
      repairNote: payload.repairNote,
      materialCost: payload.materialCost,
      laborCost: payload.laborCost,
      totalCost: payload.totalCost,
      expenseMonthKey: payload.expenseMonthKey,
    });
    if (res.ok) {
      showToast('Đã đánh dấu hoàn thành sự cố & đồng bộ chi phí.');
      setCompletingReport(null);
    }
    return res;
  };

  const filterTabs: Array<{ id: TodoFilterTab; label: string; count: number }> = [
    { id: 'all', label: 'Tất cả', count: scanResult.counts.all },
    { id: 'unpaid', label: 'Chưa thu', count: scanResult.counts.unpaid },
    { id: 'utility', label: 'Điện nước', count: scanResult.counts.utility },
    { id: 'maintenance', label: 'Bảo trì', count: scanResult.counts.maintenance },
    { id: 'documents', label: 'Giấy tờ', count: scanResult.counts.documents },
  ];

  const kpiCards: Array<{
    id: TodoCategory;
    label: string;
    count: number;
    subLabel: string;
  }> = [
    {
      id: 'unpaid',
      label: 'Chưa thu',
      count: scanResult.counts.unpaid,
      subLabel: unpaidTotalAmount > 0 ? formatVND(unpaidTotalAmount) : 'Không có công nợ',
    },
    {
      id: 'utility',
      label: 'Điện nước',
      count: scanResult.counts.utility,
      subLabel: `Thiếu chỉ số ${formatMonthLabelVi(scanResult.periodMonth)}`,
    },
    {
      id: 'maintenance',
      label: 'Bảo trì',
      count: scanResult.counts.maintenance,
      subLabel:
        scanResult.counts.maintenance > 0 ? 'Sự cố chưa hoàn thành' : 'Không có sự cố tồn',
    },
    {
      id: 'documents',
      label: 'Giấy tờ',
      count: scanResult.counts.documents,
      subLabel:
        scanResult.counts.documents > 0 ? 'Tạm trú, CCCD & hợp đồng' : 'Hồ sơ đầy đủ',
    },
  ];

  const renderItemActions = (item: TodoItem, compact = false) => {
    const btnBase = compact
      ? 'min-h-[28px] px-1.5 py-1 rounded-md text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap'
      : 'min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap';
    const iconCls = compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0';

    if (item.category === 'maintenance' && item.report) {
      return (
        <>
          {item.roomId && canViewRooms && (
            <button
              type="button"
              onClick={() => onOpenRoom(item.roomId!, 'edit')}
              className={`${btnBase} border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700`}
            >
              <DoorOpen className={`${iconCls} text-[#0FA9B3]`} />
              Mở phòng
            </button>
          )}
          {canManageMaintenance ? (
            <>
              <button
                type="button"
                onClick={() => handleOpenNoteModal(item.report!)}
                className={`${btnBase} border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-[#B45309]`}
              >
                <MessageSquareText className={iconCls} />
                Ghi chú
              </button>
              <button
                type="button"
                onClick={() => setCompletingReport(item.report!)}
                className={`${btnBase} bg-[#0FA9B3] hover:bg-[#0B8A93] text-white`}
              >
                <CheckCircle2 className={iconCls} />
                Hoàn thành
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('maintenance_reports')}
              className={`${btnBase} bg-[#0FA9B3] hover:bg-[#0B8A93] text-white`}
            >
              <Wrench className={iconCls} />
              Xem sự cố
            </button>
          )}
        </>
      );
    }

    if (item.category === 'utility') {
      return (
        <>
          {item.roomId && canViewRooms && (
            <button
              type="button"
              onClick={() => onOpenRoom(item.roomId!, 'edit')}
              className={`${btnBase} border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700`}
            >
              <DoorOpen className={`${iconCls} text-[#0FA9B3]`} />
              Mở phòng
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenQuickExcel(item.buildingId, item.monthKey)}
            className={`${btnBase} bg-[#0FA9B3] hover:bg-[#0B8A93] text-white`}
          >
            <Zap className={iconCls} />
            Chốt điện nước
          </button>
        </>
      );
    }

    if (item.category === 'unpaid') {
      return (
        <>
          {item.roomId && canViewRooms && (
            <button
              type="button"
              onClick={() => onOpenRoom(item.roomId!, 'edit')}
              className={`${btnBase} border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700`}
            >
              <DoorOpen className={`${iconCls} text-[#0FA9B3]`} />
              Mở phòng
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenQuickExcel(item.buildingId, item.monthKey)}
            className={`${btnBase} bg-[#F59E0B] hover:bg-[#D97706] text-white`}
          >
            <Zap className={iconCls} />
            Chốt & thu
          </button>
        </>
      );
    }

    return (
      <>
        {item.roomId && canViewRooms && (
          <button
            type="button"
            onClick={() => onOpenRoom(item.roomId!, 'members')}
            className={`${btnBase} border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700`}
          >
            <DoorOpen className={`${iconCls} text-[#0FA9B3]`} />
            Mở phòng
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (item.residenceId && canViewResidence) {
              onOpenResidence(item.residenceId, item.roomId);
            } else if (canViewResidence) {
              onOpenResidence(null, item.roomId);
            } else if (item.roomId && canViewRooms) {
              onOpenRoom(item.roomId, 'members');
            } else {
              onNavigate('residence');
            }
          }}
          className={`${btnBase} bg-[#0FA9B3] hover:bg-[#0B8A93] text-white`}
        >
          <FileCheck2 className={iconCls} />
          Cập nhật hồ sơ
        </button>
      </>
    );
  };

  return (
    <div className="space-y-3.5 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0FA9B3] to-[#0B8A93] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(15,169,179,0.24)] shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F292E] truncate">
                Việc cần làm
              </h1>
              {scanResult.counts.all > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#B45309] border border-[#F59E0B]/30 text-xs font-bold tabular-nums">
                  {scanResult.counts.all} việc
                </span>
              )}
              {urgentCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold tabular-nums">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {urgentCount} ưu tiên
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">
              Tổng hợp cảnh báo thời gian thực: thu tiền, điện nước, bảo trì và hồ sơ tạm trú kỳ{' '}
              <span className="font-semibold text-[#0B8A93] tabular-nums">
                {formatMonthLabelVi(scanResult.periodMonth)}
              </span>
            </p>
          </div>
        </div>

        {/* Period Picker */}
        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#D9EFF1] shadow-2xs shrink-0 self-start sm:self-auto">
          <Calendar className="w-4 h-4 text-[#0FA9B3] shrink-0" />
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Kỳ xem</span>
          <input
            type="month"
            min={DEFAULT_MIN_REPORT_MONTH}
            value={periodMonth}
            onChange={(e) => setPeriodMonth(getEffectiveTodoMonth(e.target.value))}
            aria-label="Chọn kỳ tháng cần rà soát"
            className="text-xs sm:text-sm font-bold text-[#0F292E] bg-transparent focus:outline-none tabular-nums"
          />
        </label>
      </div>

      {/* District Filter */}
      <DistrictFilterBar
        buildings={activeBuildings}
        selectedDistrict={selectedDistrict}
        onSelectDistrict={(d) => {
          setSelectedDistrict(d);
          setSelectedBuildingId('all');
        }}
        compact
      />

      {/* Building & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-2 min-w-0">
        <div className="relative sm:w-56 shrink-0 min-w-0">
          <Filter className="w-4 h-4 text-[#0FA9B3] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <select
            value={effectiveBuildingFilter}
            onChange={(e) => setSelectedBuildingId(e.target.value)}
            aria-label="Lọc theo tòa nhà"
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-white border border-[#D9EFF1] focus:border-[#0FA9B3] focus:outline-none text-xs sm:text-sm font-semibold text-[#0F292E] truncate"
          >
            <option value="all">Tất cả ({buildingsInDistrict.length})</option>
            {buildingsInDistrict.map((bld) => (
              <option key={bld.id} value={bld.id}>
                {bld.name.replace('Zin Home — ', '')}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo phòng, tòa nhà, tên khách, nội dung..."
            aria-label="Tìm việc cần làm"
            className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-xl bg-white border border-[#D9EFF1] focus:border-[#0FA9B3] focus:outline-none text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact 4-card KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 min-w-0">
        {kpiCards.map((card) => {
          const meta = CATEGORY_ICON_META[card.id];
          const Icon = meta.icon;
          const isSelected = activeFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveFilter(isSelected ? 'all' : card.id)}
              className={`zin-card p-3 text-left transition-all min-w-0 hover:border-[#0FA9B3]/70 ${
                isSelected ? meta.activeCardClass : 'bg-white border-[#D9EFF1]'
              }`}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                    {card.label}
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold leading-none tabular-nums ${
                      card.count > 0 ? meta.accentTextClass : 'text-slate-400'
                    }`}
                  >
                    {card.count}
                  </p>
                </div>
                <span
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconBoxClass}`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 truncate tabular-nums">
                {card.subLabel}
              </p>
            </button>
          );
        })}
      </div>

      {/* Quick Filter Tabs */}
      <div
        role="tablist"
        aria-label="Lọc loại công việc"
        className="flex items-center gap-1.5 flex-nowrap overflow-x-auto pb-1 min-w-0 max-w-full"
      >
        {filterTabs.map((tab) => {
          const active = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveFilter(tab.id)}
              className={`min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                active
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-600 hover:border-[#0FA9B3]/60 hover:text-[#0B8A93]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                  active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Display Bar: Select All on left, Column Picker (in Lưới mode) + ViewModeIconToggle on right */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <SelectAllToggleButton
            allSelected={allFilteredSelected}
            totalCount={filteredItems.length}
            selectedCount={selectedItems.length}
            onToggle={handleToggleSelectAll}
          />
          <span className="hidden sm:inline text-xs text-slate-500 font-medium truncate tabular-nums">
            Hiển thị <span className="font-bold text-[#0F292E]">{filteredItems.length}</span> mục
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {viewMode === 'grid' && (
            <div ref={colPickerRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={showColPicker}
                aria-label="Ẩn hoặc hiện cột bảng việc cần làm"
                onClick={() => setShowColPicker((prev) => !prev)}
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
                    {visibleCols.length}/{ALL_TODO_COL_KEYS.length}
                  </span>
                )}
              </button>

              {showColPicker && (
                <div
                  role="dialog"
                  aria-label="Chọn cột hiển thị"
                  className="absolute right-0 top-full mt-1.5 z-40 w-[min(310px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-lg p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-[#0F292E] truncate">
                        Cột hiển thị
                      </span>
                      <span className="text-[11px] font-semibold text-[#0B8A93] tabular-nums shrink-0">
                        ({visibleCols.length}/{ALL_TODO_COL_KEYS.length})
                      </span>
                    </div>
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
                      onClick={() => applyVisibleCols(COMPACT_TODO_COL_KEYS)}
                      className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                        isCompactPresetActive
                          ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                          : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                      }`}
                    >
                      Gọn
                    </button>
                    <button
                      type="button"
                      onClick={() => applyVisibleCols(ALL_TODO_COL_KEYS)}
                      className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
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
                    <span className="font-semibold text-[#0F292E]">Công việc</span>
                    <span>luôn hiển thị &amp; ghim trái</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {TODO_TABLE_COLUMNS.map((col) => {
                      const active = visibleColsSet.has(col.key);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleCol(col.key)}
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
                    Tự động lưu theo tài khoản trên thiết bị này.
                  </p>
                </div>
              )}
            </div>
          )}

          <ViewModeIconToggle
            value={viewMode === 'grid' ? 'table' : 'cards'}
            onChange={(next) => handleChangeViewMode(next === 'table' ? 'grid' : 'tiles')}
            size="sm"
            cardsLabel="Chế độ Ô (2 thẻ/hàng)"
            tableLabel="Chế độ Lưới (bảng Excel)"
            ariaLabel="Chuyển đổi chế độ hiển thị Ô hoặc Lưới"
          />
        </div>
      </div>

      {/* Bulk Action Bar */}
      <BulkSelectionBar
        selectedCount={selectedItems.length}
        subtitle="Lưu nhanh bảo trì/thu tiền hoặc xuất Excel các mục đang chọn"
        saving={bulkSaving}
        showDelete={isAdmin}
        onClear={() => setSelectedIds(new Set())}
        onQuickSave={handleBulkQuickSave}
        onExportExcel={handleExportSelectedExcel}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
      />

      {/* Todo Items: Empty / Lưới (Excel) / Ô (Fixed 2-col) */}
      {filteredItems.length === 0 ? (
        <div className="zin-card p-8 sm:p-10 text-center bg-white space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#0F292E]">
            {scanResult.counts.all === 0
              ? 'Không có việc tồn đọng trong kỳ này'
              : 'Không có mục phù hợp với bộ lọc'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            {scanResult.counts.all === 0
              ? `Toàn bộ phòng, chỉ số điện nước, bảo trì và hồ sơ tạm trú kỳ ${formatMonthLabelVi(scanResult.periodMonth)} đã được xử lý.`
              : 'Thử đổi tab phân loại, tòa nhà hoặc xóa từ khóa tìm kiếm để xem thêm cảnh báo khác.'}
          </p>
          {(activeFilter !== 'all' || searchQuery || selectedBuildingId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setActiveFilter('all');
                setSearchQuery('');
                setSelectedBuildingId('all');
              }}
              className="mt-2 inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-[#E6F7F8] hover:bg-[#0FA9B3] text-[#0B8A93] hover:text-white text-xs font-semibold transition-colors"
            >
              Xem tất cả cảnh báo
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="zin-card overflow-hidden min-w-0 max-w-full">
          <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
            <table
              className={`w-full table-fixed border-collapse text-left text-xs ${tableMinWidthClass}`}
            >
              <colgroup>
                <col className="w-[34px]" />
                <col className="w-[152px] sm:w-[172px]" />
                {TODO_TABLE_COLUMNS.map((col) =>
                  visibleColsSet.has(col.key) ? (
                    <col key={col.key} className={col.colClass} />
                  ) : null
                )}
              </colgroup>
              <thead className="sticky top-0 z-20 bg-[#0F292E] text-white">
                <tr>
                  <th className="sticky left-0 top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-center">
                    <ItemCheckbox
                      checked={allFilteredSelected}
                      onToggle={handleToggleSelectAll}
                      ariaLabel="Chọn tất cả việc cần làm"
                    />
                  </th>
                  <th className="sticky left-[34px] top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap">
                    Công việc
                  </th>
                  {TODO_TABLE_COLUMNS.map((col) =>
                    visibleColsSet.has(col.key) ? (
                      <th
                        key={col.key}
                        className={`border-b border-r last:border-r-0 border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap ${col.headerAlignClass}`}
                      >
                        {col.label}
                      </th>
                    ) : null
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6F2F3]">
                {filteredItems.map((item) => {
                  const catMeta = CATEGORY_ICON_META[item.category];
                  const CatIcon = catMeta.icon;
                  const isSelected = selectedIds.has(item.id);
                  return (
                    <tr
                      key={item.id}
                      className={`group transition-colors ${
                        isSelected
                          ? 'bg-[#E6F7F8]/60'
                          : 'bg-white even:bg-[#F9FCFD] hover:bg-[#EDF8F9]'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 border-r border-[#D9EFF1] px-1.5 py-2 text-center align-middle ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <ItemCheckbox
                          checked={isSelected}
                          onToggle={() => toggleSelectItem(item.id)}
                          ariaLabel={`Chọn ${item.title}`}
                        />
                      </td>
                      <td
                        className={`sticky left-[34px] z-10 border-r border-[#D9EFF1] px-1.5 py-2 align-middle ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${catMeta.iconBoxClass}`}
                          >
                            <CatIcon className="w-3.5 h-3.5" />
                          </span>
                          <p
                            className="font-bold text-[#0F292E] leading-tight line-clamp-2 break-words"
                            title={item.title}
                          >
                            {item.title}
                          </p>
                        </div>
                      </td>

                      {visibleColsSet.has('category') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle">
                          <span className={`text-[11px] font-semibold ${catMeta.accentTextClass}`}>
                            {catMeta.shortLabel}
                          </span>
                        </td>
                      )}

                      {visibleColsSet.has('roomBuilding') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-700 truncate"
                          title={item.subtitle}
                        >
                          {item.subtitle}
                        </td>
                      )}

                      {visibleColsSet.has('status') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${BADGE_TONE_CLASSES[item.badgeTone]}`}
                          >
                            {item.badgeText}
                          </span>
                        </td>
                      )}

                      {visibleColsSet.has('detail') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-600"
                          title={item.detail}
                        >
                          <p className="line-clamp-2 leading-snug break-words">{item.detail}</p>
                        </td>
                      )}

                      {visibleColsSet.has('meta') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                          {item.meta || <span className="text-slate-300">—</span>}
                        </td>
                      )}

                      {visibleColsSet.has('amount') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-right tabular-nums whitespace-nowrap">
                          {typeof item.amount === 'number' ? (
                            <div className="flex flex-col items-end leading-tight">
                              <span className="font-bold text-[#0F292E]">
                                {formatVND(item.amount)}
                              </span>
                              {item.isPromoActive && (
                                <span className="text-[10px] font-bold text-[#B45309]">
                                  Giá giảm
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      )}

                      {visibleColsSet.has('actions') && (
                        <td className="px-1.5 py-2 align-middle">
                          <div className="flex items-center justify-center flex-wrap gap-1">
                            {renderItemActions(item, true)}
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
        <div className="grid grid-cols-2 gap-2 min-w-0 w-full">
          {filteredItems.map((item) => {
            const catMeta = CATEGORY_ICON_META[item.category];
            const CatIcon = catMeta.icon;
            const badgeClass = BADGE_TONE_CLASSES[item.badgeTone];
            const isSelected = selectedIds.has(item.id);

            return (
              <article
                key={item.id}
                className={`zin-card p-2 sm:p-3 flex flex-col justify-between gap-2 min-w-0 border transition-colors ${
                  isSelected
                    ? 'bg-[#E6F7F8]/45 border-[#0FA9B3] ring-1 ring-[#0FA9B3]/30'
                    : 'bg-white hover:border-[#0FA9B3]/60'
                } ${item.urgent ? 'border-l-[3px] border-l-rose-500' : 'border-l-[3px] border-l-[#0FA9B3]/60'}`}
              >
                <div className="space-y-1 min-w-0">
                  {/* Top Row: Checkbox + Icon + Badge */}
                  <div className="flex items-start justify-between gap-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ItemCheckbox
                        checked={isSelected}
                        onToggle={() => toggleSelectItem(item.id)}
                        ariaLabel={`Chọn ${item.title}`}
                      />
                      <span
                        className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${catMeta.iconBoxClass}`}
                      >
                        <CatIcon className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[9.5px] sm:text-[10.5px] font-semibold whitespace-nowrap shrink-0 leading-tight ${badgeClass}`}
                    >
                      {item.badgeText}
                    </span>
                  </div>

                  {/* Title & Room / Building */}
                  <div className="min-w-0">
                    <h3 className="text-[11.5px] sm:text-xs font-bold text-[#0F292E] leading-tight break-words">
                      {item.title}
                    </h3>
                    <p
                      className="text-[10.5px] sm:text-[11px] text-slate-500 leading-tight break-words mt-0.5"
                      title={item.subtitle}
                    >
                      {item.subtitle}
                    </p>
                  </div>

                  {/* Detail Description */}
                  <p className="text-[10.5px] sm:text-[11px] text-slate-700 leading-snug break-words">
                    {item.detail}
                  </p>

                  {/* Meta / Amount / Admin Note */}
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] text-slate-500 tabular-nums leading-tight">
                    {item.meta && (
                      <span className="font-medium text-slate-600">{item.meta}</span>
                    )}
                    {item.category === 'unpaid' && typeof item.amount === 'number' && (
                      <span className="inline-flex items-center flex-wrap gap-1 font-bold text-[#0F292E]">
                        <span>{formatVND(item.amount)}</span>
                        {item.isPromoActive && (
                          <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#B45309] text-[9.5px] font-bold">
                            <Sparkles className="w-2.5 h-2.5" />
                            Giá giảm
                          </span>
                        )}
                      </span>
                    )}
                    {item.category === 'maintenance' && item.report?.adminNote && (
                      <span className="text-[#0B8A93] font-medium break-words">
                        Ghi chú: {item.report.adminNote}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center flex-wrap gap-1 pt-1.5 border-t border-slate-100 min-w-0">
                  {renderItemActions(item, true)}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Maintenance Note / Status Modal */}
      {noteModalReport && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !savingNote && setNoteModalReport(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Ghi chú xử lý sự cố"
            onSubmit={handleSaveMaintenanceNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#D9EFF1] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0F292E] truncate">
                  Ghi chú xử lý sự cố
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  {noteModalReport.roomCode ? `Phòng ${noteModalReport.roomCode} · ` : ''}
                  {noteModalReport.title}
                </p>
              </div>
              <button
                type="button"
                disabled={savingNote}
                onClick={() => setNoteModalReport(null)}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Trạng thái xử lý
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'pending', label: 'Chờ xử lý' },
                      { id: 'in_progress', label: 'Đang xử lý' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNoteStatusDraft(opt.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        noteStatusDraft === opt.id
                          ? opt.id === 'pending'
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : 'bg-amber-50 border-amber-300 text-[#B45309]'
                          : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="todo-maint-note"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Ghi chú điều phối / lịch thợ
                </label>
                <textarea
                  id="todo-maint-note"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Ví dụ: Đã gọi thợ điện hẹn 14h hôm nay..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] focus:border-[#0FA9B3] focus:outline-none text-sm text-[#0F292E] placeholder:text-slate-400 resize-none"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingNote}
                onClick={() => setNoteModalReport(null)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Lưu ghi chú
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Maintenance Completion Modal */}
      <MaintenanceCompletionModal
        report={completingReport}
        buildingLabel={completingReport?.buildingName.replace('Zin Home — ', '')}
        onClose={() => setCompletingReport(null)}
        onConfirm={handleConfirmComplete}
      />

      {/* Bulk Delete Confirm Modal (Admin+) */}
      {(() => {
        const deletableReports = selectedItems.filter(
          (i) => i.category === 'maintenance' && i.report?.id
        );
        const deletableResidences = selectedItems.filter(
          (i) => i.category === 'documents' && i.residenceId
        );
        const nonDeletableCount =
          selectedItems.length - deletableReports.length - deletableResidences.length;
        const canDeleteAny = deletableReports.length > 0 || deletableResidences.length > 0;
        const noteText =
          nonDeletableCount > 0 && canDeleteAny
            ? `Lưu ý: ${nonDeletableCount} mục cảnh báo điện nước / thu tiền / hợp đồng gắn trực tiếp với phòng sẽ được giữ nguyên để bảo vệ dữ liệu tài chính. Chỉ xóa ${deletableReports.length} báo cáo bảo trì và ${deletableResidences.length} hồ sơ tạm trú.`
            : !canDeleteAny && selectedItems.length > 0
              ? 'Các mục đã chọn (điện nước / thu tiền / hợp đồng / thiếu hồ sơ) gắn trực tiếp với phòng nên không thể xóa trực tiếp tại trang Việc cần làm để tránh mất dữ liệu phòng. Vui lòng chọn báo cáo bảo trì hoặc hồ sơ tạm trú.'
              : 'Xóa báo cáo bảo trì sẽ đồng thời gỡ khoản chi phí sửa chữa liên kết (nếu có).';
        return (
          <BulkDeleteConfirmModal
            open={bulkDeleteOpen && isAdmin}
            title="Xác nhận xóa việc cần làm đã chọn"
            entityLabel="việc cần làm"
            items={selectedItems.map((item) => ({
              id: item.id,
              label: item.title,
              sublabel: `${item.buildingName}${item.roomCode ? ` · P.${item.roomCode}` : ''}`,
            }))}
            note={noteText}
            confirmDisabled={!canDeleteAny}
            onClose={() => setBulkDeleteOpen(false)}
            onConfirm={async () => {
              const reportIds = deletableReports.map((i) => i.report!.id);
              const resIds = deletableResidences.map((i) => i.residenceId!);
              if (reportIds.length > 0) {
                const r = await deleteMaintenanceReportsBatch(reportIds);
                if (!r.ok) {
                  throw new Error(r.error || 'Không thể xóa báo cáo bảo trì đã chọn.');
                }
              }
              if (resIds.length > 0) {
                const r = await deleteResidencesBatch(resIds);
                if (!r.ok) {
                  throw new Error(r.error || 'Không thể xóa hồ sơ tạm trú đã chọn.');
                }
              }
              setSelectedIds(new Set());
              setBulkDeleteOpen(false);
            }}
          />
        );
      })()}
    </div>
  );
}
