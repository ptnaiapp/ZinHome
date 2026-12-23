import React, { useEffect, useMemo, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  FileCheck2,
  History,
  Receipt,
  Search,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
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
import { DistrictFilterBar } from '../components/DistrictFilterBar';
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

const TYPE_META: Record<
  RoomHistoryType,
  {
    label: string;
    textClass: string;
    iconBg: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  invoice: {
    label: 'Hóa đơn',
    textClass: 'text-[#0B8A93]',
    iconBg: 'bg-[#E6F7F8] text-[#0FA9B3]',
    icon: Receipt,
  },
  tenant: {
    label: 'Khách thuê',
    textClass: 'text-sky-700',
    iconBg: 'bg-sky-50 text-sky-600',
    icon: Users,
  },
  contract_residence: {
    label: 'HĐ & Tạm trú',
    textClass: 'text-[#0B8A93]',
    iconBg: 'bg-[#E6F7F8] text-[#0B8A93]',
    icon: FileCheck2,
  },
  maintenance: {
    label: 'Bảo trì',
    textClass: 'text-amber-700',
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
    updateMaintenanceReportStatus,
    deleteMaintenanceReport,
    updateExpense,
    deleteExpense,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const canDeleteHistory = isAdminOrSuperAdmin(activeAccount);
  const canEditHistory = isAdminOrSuperAdmin(activeAccount);

  const [selectedDistrict, setSelectedDistrict] = useState(
    () => loadPersistedNavState().histDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState(
    () => loadPersistedNavState().histBuilding || 'all'
  );
  const [selectedRoomId, setSelectedRoomId] = useState(
    () => loadPersistedNavState().histRoom || 'all'
  );
  const [fromDate, setFromDate] = useState(
    () => loadPersistedNavState().histFromDate || ''
  );
  const [toDate, setToDate] = useState(
    () => loadPersistedNavState().histToDate || ''
  );
  const [typeFilter, setTypeFilter] = useState<'all' | RoomHistoryType>(
    () => (loadPersistedNavState().histType as 'all' | RoomHistoryType) || 'all'
  );
  const [viewMode, setViewMode] = useState<HistoryViewType>(
    () => loadPersistedNavState().histView || 'table'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [editingEntryKey, setEditingEntryKey] = useState<string | null>(null);

  useEffect(() => {
    updatePersistedNavState({
      histDistrict: selectedDistrict,
      histBuilding: selectedBuildingId,
      histRoom: selectedRoomId,
      histFromDate: fromDate,
      histToDate: toDate,
      histType: typeFilter,
      histView: viewMode,
    });
  }, [
    selectedDistrict,
    selectedBuildingId,
    selectedRoomId,
    fromDate,
    toDate,
    typeFilter,
    viewMode,
  ]);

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

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  const roomsInScope = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    return rooms
      .filter((r) => {
        if (selectedDistrict !== 'all' && !allowedBuildingIds.has(r.buildingId)) {
          return false;
        }
        if (selectedBuildingId !== 'all' && r.buildingId !== selectedBuildingId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [rooms, buildingsInDistrict, selectedDistrict, selectedBuildingId]);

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

  const buildingOptions = useMemo<ComboboxOption[]>(() => {
    return buildingsInDistrict.map((b) => ({
      value: b.id,
      label: b.name.replace('Zin Home — ', ''),
      sublabel: b.address || getEffectiveBuildingDistrict(b) || undefined,
    }));
  }, [buildingsInDistrict]);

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

  // Scope + date range + search filtered entries (before tab type filter) so tab counts stay accurate
  const baseFilteredEntries = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    const q = searchQuery.trim().toLowerCase();

    return unifiedEntries.filter((h) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(h.buildingId)) {
        return false;
      }
      if (selectedBuildingId !== 'all' && h.buildingId !== selectedBuildingId) {
        return false;
      }
      if (selectedRoomId !== 'all' && h.roomId !== selectedRoomId) {
        return false;
      }
      if (fromDate || toDate) {
        const entryDate =
          h.occurredAt && /^\d{4}-\d{2}-\d{2}$/.test(h.occurredAt)
            ? h.occurredAt
            : h.monthKey && /^\d{4}-\d{2}$/.test(h.monthKey)
              ? `${h.monthKey}-01`
              : '';
        if (fromDate && (!entryDate || entryDate < fromDate)) return false;
        if (toDate && (!entryDate || entryDate > toDate)) return false;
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
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    unifiedEntries,
    buildingsInDistrict,
    selectedDistrict,
    selectedBuildingId,
    selectedRoomId,
    fromDate,
    toDate,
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

  const summary = useMemo(() => {
    const invoices = filteredRecords.filter((r) => r.type === 'invoice');
    const totalBilled = invoices.reduce((s, r) => s + (r.totalAmount || 0), 0);
    const totalPaid = invoices
      .filter((r) => r.paymentStatus === 'paid')
      .reduce((s, r) => s + (r.totalAmount || 0), 0);
    const maintCost = filteredRecords
      .filter((r) => r.type === 'maintenance')
      .reduce((s, r) => s + (r.maintenanceTotal || 0), 0);
    return {
      count: filteredRecords.length,
      invoiceCount: invoices.length,
      totalBilled,
      totalPaid,
      maintCost,
    };
  }, [filteredRecords]);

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

    // room_history (invoice / maintenance / contract_residence / tenant)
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

    // tenant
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
    <div className="space-y-5 min-w-0 max-w-full overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Lịch sử phòng theo tháng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Bảng tra cứu tổng hợp lịch sử chốt điện nước, hóa đơn (đã khử trùng theo kỳ), trả phòng, hợp đồng & bảo trì.
          </p>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="zin-card px-4 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Tổng lượt ghi nhận</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5">{summary.count}</p>
        </div>
        <div className="zin-card px-4 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Hóa đơn kỳ ({summary.invoiceCount})</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5 truncate">
            {formatVND(summary.totalBilled)}
          </p>
        </div>
        <div className="zin-card px-4 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Đã thu trong danh sách</p>
          <p className="text-xl font-bold text-[#0FA9B3] tabular-nums mt-0.5 truncate">
            {formatVND(summary.totalPaid)}
          </p>
        </div>
        <div className="zin-card px-4 py-3 min-w-0">
          <p className="text-xs text-slate-500 truncate">Chi phí bảo trì</p>
          <p className="text-xl font-bold text-[#F59E0B] tabular-nums mt-0.5 truncate">
            {formatVND(summary.maintCost)}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="zin-card p-3 sm:p-4 space-y-2.5 min-w-0">
        {/* Row 1: 2 Searchable Comboboxes side-by-side (Tất cả tòa nhà | Tất cả phòng) */}
        <div className="grid grid-cols-2 gap-2 min-w-0">
          <SearchableCombobox
            value={selectedBuildingId}
            onChange={(val) => {
              setSelectedBuildingId(val);
              setSelectedRoomId('all');
            }}
            options={buildingOptions}
            allOptionLabel={`Tất cả tòa nhà (${buildingsInDistrict.length})`}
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

        {/* Row 2: Date Range Inputs side-by-side (Từ ngày | Đến ngày) */}
        <div className="grid grid-cols-2 gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="hist-from-date"
                className="block text-[11px] font-semibold text-slate-500"
              >
                Từ ngày
              </label>
              {fromDate && (
                <button
                  type="button"
                  onClick={() => setFromDate('')}
                  className="text-[10px] font-semibold text-[#0B8A93] hover:underline"
                >
                  Xóa
                </button>
              )}
            </div>
            <input
              id="hist-from-date"
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Từ ngày"
              className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="hist-to-date"
                className="block text-[11px] font-semibold text-slate-500"
              >
                Đến ngày
              </label>
              {toDate && (
                <button
                  type="button"
                  onClick={() => setToDate('')}
                  className="text-[10px] font-semibold text-[#0B8A93] hover:underline"
                >
                  Xóa
                </button>
              )}
            </div>
            <input
              id="hist-to-date"
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Đến ngày"
              className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>
        </div>

        {/* Quick Date-Range Shortcuts (unlimited history) */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {(() => {
            const pad = (n: number) => String(n).padStart(2, '0');
            const toIso = (d: Date) =>
              `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            const now = new Date();
            const todayIso = toIso(now);
            const thisMonthStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
            const prevMonthFirst = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const prevMonthLast = new Date(now.getFullYear(), now.getMonth(), 0);
            const threeMonthsStartDate = new Date(now.getFullYear(), now.getMonth() - 2, 1);
            const oneYearAgoDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 365);

            const presets = [
              { key: 'this_month', label: 'Tháng này', start: thisMonthStart, end: todayIso },
              {
                key: 'prev_month',
                label: 'Tháng trước',
                start: toIso(prevMonthFirst),
                end: toIso(prevMonthLast),
              },
              {
                key: '3_months',
                label: '3 tháng',
                start: toIso(threeMonthsStartDate),
                end: todayIso,
              },
              {
                key: '1_year',
                label: '1 năm',
                start: toIso(oneYearAgoDate),
                end: todayIso,
              },
              { key: 'all_time', label: 'Tất cả', start: '', end: '' },
            ];

            return presets.map((p) => {
              const isActive = fromDate === p.start && toDate === p.end;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setFromDate(p.start);
                    setToDate(p.end);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                      : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#E6F7F8]/70 hover:text-[#0B8A93]'
                  }`}
                >
                  {p.label}
                </button>
              );
            });
          })()}
        </div>

        {/* Keyword search bar */}
        <div className="relative min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm số phòng, tên khách, nội dung, ghi chú hỏng..."
            className="w-full min-w-0 min-h-[40px] pl-9 pr-9 py-1.5 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/60 focus:bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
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

        {buildings.length > 0 && (
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={(d) => {
              setSelectedDistrict(d);
              setSelectedBuildingId('all');
              setSelectedRoomId('all');
            }}
            compact
          />
        )}

        <div className="flex items-center justify-between gap-2 min-w-0 pt-0.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0 flex-1">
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
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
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
          <ViewModeIconToggle
            value={viewMode}
            onChange={setViewMode}
            cardsLabel="Dạng thẻ"
            tableLabel="Dạng bảng"
            ariaLabel="Chế độ hiển thị lịch sử phòng"
          />
        </div>
      </div>

      {/* History List: Table or Cards */}
      {filteredRecords.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <History className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Chưa có lịch sử phù hợp trong bộ lọc này
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {typeFilter === 'maintenance'
              ? 'Khi nghiệm thu hoàn thành báo cáo sự cố hoặc ghi nhận chi phí bảo trì, dữ liệu sẽ tự động hiển thị tại đây.'
              : 'Khi chốt chỉ số điện nước, thu tiền phòng, hoàn thành tạm trú hoặc ghi nhận bảo trì, hệ thống sẽ tự động lưu vào đây.'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        /* Table View (internal horizontal scroll on mobile) */
        <div className="zin-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="bg-[#F4FAFB] border-b border-[#D9EFF1] text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                    <th className="py-3 px-4 whitespace-nowrap">Phòng · Tòa nhà</th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      {typeFilter === 'maintenance' ? 'Ngày nghiệm thu / Kỳ' : 'Ngày / Kỳ'}
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">Phân loại</th>
                    <th className="py-3 px-4">
                      {typeFilter === 'maintenance' ? 'Ghi chú hỏng gì & Chi tiết chi phí' : 'Chi tiết'}
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      {typeFilter === 'maintenance' ? 'Tổng chi phí' : 'Số tiền / Trạng thái'}
                    </th>
                    {canDeleteHistory && (
                      <th className="py-3 px-3 text-right whitespace-nowrap w-14">Xóa</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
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

                    return (
                      <tr
                        key={entry.key}
                        onClick={() => setEditingEntryKey(entry.key)}
                        className="transition-colors hover:bg-[#F4FAFB] cursor-pointer"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-bold text-[#0F292E]">
                            {entry.roomCode === 'Toàn tòa' ? 'Toàn tòa' : `Phòng ${entry.roomCode}`}
                          </p>
                          <p className="text-xs text-slate-500">{bldName}</p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          <p className="text-xs font-semibold text-[#0F292E]">
                            {entry.monthKey ? formatMonthVi(entry.monthKey) : '—'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {entry.occurredAt ? formatDateDDMMYY(entry.occurredAt) : '—'}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass}`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{meta.label}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 max-w-md tabular-nums">
                          <p className="truncate font-medium text-[#0F292E]">
                            {describeEntry(entry)}
                          </p>
                          {entry.type === 'maintenance' && (
                            <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                Vật tư: <strong className="text-slate-700">{formatVND(entry.materialCost || 0)}</strong>
                              </span>
                              <span>+</span>
                              <span>
                                Công: <strong className="text-slate-700">{formatVND(entry.laborCost || 0)}</strong>
                              </span>
                              <span>=</span>
                              <strong className="text-[#0B8A93]">
                                {formatVND(entry.maintenanceTotal || 0)}
                              </strong>
                              {entry.expenseSynced && (
                                <span className="px-1.5 py-0.5 rounded bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-semibold">
                                  Đã trừ lợi nhuận {formatMonthVi(entry.monthKey)}
                                </span>
                              )}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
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
                                  className={`text-[11px] font-semibold ${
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
                                <p className="text-[11px] font-semibold text-[#0B8A93]">
                                  Đã nghiệm thu
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-semibold text-[#0B8A93]">
                              Đã xử lý
                            </span>
                          )}
                        </td>
                        {canDeleteHistory && (
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRequestDeleteEntry(entry);
                              }}
                              title="Xóa bản ghi lịch sử"
                              aria-label="Xóa bản ghi lịch sử"
                              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
        /* Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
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
                    : null;

              return (
                <article
                  key={entry.key}
                  onClick={() => setEditingEntryKey(entry.key)}
                  className="w-full min-w-0 overflow-hidden text-left zin-card p-3.5 space-y-2 transition-colors cursor-pointer hover:border-[#0FA9B3]/70"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBg}`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0F292E] truncate">
                          {entry.roomCode === 'Toàn tòa' ? 'Toàn tòa' : `Phòng ${entry.roomCode}`} ·{' '}
                          {bldName}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums truncate">
                          {meta.label} ·{' '}
                          {entry.occurredAt
                            ? formatDateDDMMYY(entry.occurredAt)
                            : formatMonthVi(entry.monthKey)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2 shrink-0">
                      {amount !== null && (
                        <div className="text-right tabular-nums">
                          <p
                            className={`text-sm font-bold ${
                              entry.type === 'maintenance'
                                ? 'text-[#F59E0B]'
                                : 'text-[#0FA9B3]'
                            }`}
                          >
                            {formatVND(amount)}
                          </p>
                          {entry.type === 'invoice' && (
                            <p
                              className={`text-[11px] font-semibold ${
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
                            <p className="text-[10px] font-semibold text-[#0B8A93]">
                              Kỳ {formatMonthVi(entry.monthKey)}
                            </p>
                          )}
                        </div>
                      )}

                      {canDeleteHistory && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestDeleteEntry(entry);
                          }}
                          title="Xóa bản ghi lịch sử"
                          aria-label="Xóa bản ghi lịch sử"
                          className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed break-words tabular-nums">
                    {entry.type === 'maintenance' && (
                      <span className="font-semibold text-[#0B8A93]">Ghi chú hỏng gì: </span>
                    )}
                    {describeEntry(entry)}
                  </p>

                  {entry.type === 'maintenance' && (
                    <div className="rounded-lg bg-[#F0FDFA] border border-[#B2E5E8]/80 px-2.5 py-1.5 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span>
                        Vật tư:{' '}
                        <strong className="text-[#0F292E]">
                          {formatVND(entry.materialCost || 0)}
                        </strong>
                      </span>
                      <span>+</span>
                      <span>
                        Công:{' '}
                        <strong className="text-[#0F292E]">
                          {formatVND(entry.laborCost || 0)}
                        </strong>
                      </span>
                      <span>=</span>
                      <strong className="text-[#0B8A93]">
                        {formatVND(entry.maintenanceTotal || 0)}
                      </strong>
                    </div>
                  )}
                </article>
              );
          })}
        </div>
      )}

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
