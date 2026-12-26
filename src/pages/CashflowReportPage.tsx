import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  ArrowLeft,
  Building2,
  Car,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Edit3,
  FileText,
  Home,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  UserCog,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  Building,
  CASHFLOW_CATEGORY_OPTIONS,
  CashflowEntryType,
  DEFAULT_MIN_REPORT_MONTH,
  EXPENSE_CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  canEditFinance,
  createSafeId,
  formatVND,
  getActiveRentCycleForDate,
  getBuildingEffectiveFromMonth,
  resolveRentForMonth,
} from '../types';
import {
  BuildingMonthCashflowSummary,
  formatMonthKeyVi,
  getAllCashflowMonthKeys,
  getBuildingMonthCashflowSummary,
  getLedgerEntryType,
  getLedgerMonthKey,
  getLedgerSourceType,
  isAutoIncomeSourceType,
  isEndOfMonthManualSourceType,
  shiftMonthKey,
} from '../lib/cashflowLedger';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function formatMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN');
}

function parseMoneyInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Math.max(0, Math.round(Number(digits) || 0));
}

function getDefaultDateForMonth(monthKey: string): string {
  if (monthKey === 'all') return getTodayIso();
  if (monthKey === getCurrentMonthKey()) return getTodayIso();
  return `${monthKey}-01`;
}

interface BuildingRowSummary {
  building: Building;
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  rowCount: number;
  autoElecAmount: number;
  masterRentAmount: number;
  maintenanceAmount: number;
  rows: Expense[];
  isBeforeEffectiveMonth: boolean;
  isPeriodLocked: boolean;
  lockedLabel: string;
  unlockDisplayVi: string;
  effectiveFromMonth: string;
}

export function CashflowReportPage() {
  const {
    buildings,
    rooms,
    invoices,
    expenses,
    shareholderReports,
    activeAccount,
    addExpense,
    updateExpense,
    deleteExpense,
    saveMasterRentOverride,
    resetMasterRentToContract,
    saveElectricityOverride,
    resetElectricityToAuto,
    resetMaintenanceOverride,
    saveAutoIncomeOverride,
    resetAutoIncomeToFormula,
    saveEndOfMonthExpense,
    cleanupPre2027CashflowData,
    unlockBuildingPeriodsEarly,
    showToast,
  } = useStore();
  const { requestConfirm } = useConfirmDelete();

  const canEdit = canEditFinance(activeAccount);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const raw = getCurrentMonthKey();
    const earliest = buildings
      .map((b) => getBuildingEffectiveFromMonth(b))
      .filter((mk) => mk >= DEFAULT_MIN_REPORT_MONTH)
      .sort()[0];
    if (raw >= DEFAULT_MIN_REPORT_MONTH) return raw;
    return earliest || DEFAULT_MIN_REPORT_MONTH;
  });
  const [cleaningPre2027, setCleaningPre2027] = useState(false);
  const [unlockingEarly, setUnlockingEarly] = useState(false);
  const [isAllMonths, setIsAllMonths] = useState(false);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [detailBuildingId, setDetailBuildingId] = useState<string | null>(null);
  const addFormContainerRef = useRef<HTMLDivElement | null>(null);

  // Add / Edit form state inside detail modal
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [formType, setFormType] = useState<CashflowEntryType>('expense');
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('electricity_water');
  const [formAmountText, setFormAmountText] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formDate, setFormDate] = useState(() => getTodayIso());
  const [submitting, setSubmitting] = useState(false);

  // Quick inline drafts for the 2 end-of-month manual rows (Chi điện & Phí quản lý hộ)
  const [quickDrafts, setQuickDrafts] = useState<Record<string, string>>({});
  const [quickSavingId, setQuickSavingId] = useState<string | null>(null);

  // Keep selected building valid if list changes
  useEffect(() => {
    if (
      selectedBuildingId !== 'all' &&
      buildings.length > 0 &&
      !buildings.some((b) => b.id === selectedBuildingId)
    ) {
      setSelectedBuildingId('all');
    }
  }, [buildings, selectedBuildingId]);

  // Reset inline form if user leaves detail view
  useEffect(() => {
    if (!detailBuildingId) return;
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // Ignore scroll errors in embedded frames
    }
  }, [detailBuildingId]);

  // Smoothly scroll add form into view once mounted after clicking the bottom-right FAB
  useEffect(() => {
    if (!showAddForm) return;
    const id = window.setTimeout(() => {
      try {
        addFormContainerRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      } catch {
        // Ignore scroll errors in embedded frames
      }
    }, 30);
    return () => window.clearTimeout(id);
  }, [showAddForm]);

  const allMonthKeys = useMemo(
    () => getAllCashflowMonthKeys(expenses, invoices, shareholderReports),
    [expenses, invoices, shareholderReports]
  );

  const pre2027Stats = useMemo(() => {
    const expenseCount = expenses.filter((e) => {
      const mk = getLedgerMonthKey(e);
      return /^\d{4}-\d{2}$/.test(mk) && mk < DEFAULT_MIN_REPORT_MONTH;
    }).length;
    const reportCount = shareholderReports.filter(
      (r) => /^\d{4}-\d{2}$/.test(r.monthKey) && r.monthKey < DEFAULT_MIN_REPORT_MONTH
    ).length;
    return { expenseCount, reportCount, total: expenseCount + reportCount };
  }, [expenses, shareholderReports]);

  const handleCleanupPre2027 = () => {
    if (!canEdit || cleaningPre2027) return;
    requestConfirm({
      title: 'Dọn dữ liệu Thu – Chi trước năm 2027',
      subtitle: `${pre2027Stats.expenseCount} bản ghi Thu – Chi · ${pre2027Stats.reportCount} kỳ chốt`,
      tone: 'amber',
      confirmLabel: 'Xóa dữ liệu cũ',
      description:
        pre2027Stats.total > 0
          ? `Hệ thống sẽ xóa vĩnh viễn toàn bộ ${pre2027Stats.expenseCount} bản ghi Thu – Chi / ghi đè tháng và ${pre2027Stats.reportCount} bản ghi chốt kỳ cổ đông có tháng trước 01/2027 trên Cloud Firestore. Dữ liệu từ 01/2027 trở đi được giữ nguyên.`
          : 'Hiện không có bản ghi Thu – Chi hay chốt kỳ nào trước 01/2027 cần dọn.',
      onConfirm: async () => {
        if (pre2027Stats.total === 0) return;
        setCleaningPre2027(true);
        await cleanupPre2027CashflowData();
        setCleaningPre2027(false);
        if (selectedMonth < DEFAULT_MIN_REPORT_MONTH) {
          setSelectedMonth(DEFAULT_MIN_REPORT_MONTH);
        }
      },
    });
  };

  const visibleBuildings = useMemo(() => {
    if (selectedBuildingId === 'all') return buildings;
    return buildings.filter((b) => b.id === selectedBuildingId);
  }, [buildings, selectedBuildingId]);

  const handleUnlockEarly = (targetBuildingIds: string[], targetLabel: string, unlockDisplayVi: string) => {
    if (!canEdit || unlockingEarly || targetBuildingIds.length === 0) return;
    const shortMk = `${selectedMonth.slice(5, 7)}/${selectedMonth.slice(0, 4)}`;
    requestConfirm({
      title: `Mở sớm kỳ ${shortMk}`,
      subtitle: `${targetLabel} · Lịch mở tự động: ${unlockDisplayVi || 'ngày 25 tháng trước'}`,
      tone: 'amber',
      confirmLabel: 'Xác nhận mở kỳ',
      description: `Kỳ ${shortMk} chưa đến ngày mở kỳ theo quy tắc ngày 25. Khi xác nhận, hệ thống sẽ cho phép tính toán và ghi nhận Thu – Chi / Cổ đông cho kỳ ${shortMk} của ${targetLabel} trên Cloud Firestore.`,
      onConfirm: async () => {
        setUnlockingEarly(true);
        await unlockBuildingPeriodsEarly(targetBuildingIds, selectedMonth);
        setUnlockingEarly(false);
      },
    });
  };

  // Compute row summaries per active building
  const buildingRows = useMemo<BuildingRowSummary[]>(() => {
    return visibleBuildings.map((bld) => {
      if (!isAllMonths) {
        const s: BuildingMonthCashflowSummary = getBuildingMonthCashflowSummary(
          expenses,
          bld,
          invoices,
          selectedMonth,
          rooms,
          shareholderReports
        );
        return {
          building: bld,
          totalIncome: s.totalIncome,
          totalExpense: s.totalExpense,
          netProfit: s.netProfit,
          rowCount: s.rowCount,
          autoElecAmount: s.autoElectricityAmount,
          masterRentAmount: s.autoMasterRentAmount,
          maintenanceAmount: s.maintenanceTotal,
          rows: s.allRows,
          isBeforeEffectiveMonth: s.isBeforeEffectiveMonth,
          isPeriodLocked: s.isPeriodLocked || s.isFutureWithoutActivity,
          lockedLabel: s.lockedLabel || (s.isFutureWithoutActivity ? 'Chưa tới kỳ' : ''),
          unlockDisplayVi: s.unlockDisplayVi,
          effectiveFromMonth: s.effectiveFromMonth,
        };
      }

      // Lifetime mode ("Tất cả") — aggregate across every effective month >= effectiveFromMonth
      const effFrom = getBuildingEffectiveFromMonth(bld);
      const bldMonths = getAllCashflowMonthKeys(
        expenses,
        invoices,
        shareholderReports,
        bld.id
      ).filter((mk) => mk >= effFrom);
      let totalIncome = 0;
      let totalExpense = 0;
      let autoElecAmount = 0;
      let masterRentAmount = 0;
      let maintenanceAmount = 0;
      const combinedRows: Expense[] = [];

      for (const mk of bldMonths) {
        const s = getBuildingMonthCashflowSummary(
          expenses,
          bld,
          invoices,
          mk,
          rooms,
          shareholderReports
        );
        if (s.isBeforeEffectiveMonth || s.isPeriodLocked || s.isFutureWithoutActivity) continue;
        totalIncome += s.totalIncome;
        totalExpense += s.totalExpense;
        autoElecAmount += s.autoElectricityAmount;
        masterRentAmount += s.autoMasterRentAmount;
        maintenanceAmount += s.maintenanceTotal;
        const rowsForMonth = s.allRows.filter((r) => {
          const rSrc = getLedgerSourceType(r);
          if (rSrc === 'master_rent_auto' && r.amount === 0 && !r.overrideRent) return false;
          if (rSrc === 'room_rent_auto' && r.amount === 0 && !r.overrideRoomRent) return false;
          if (rSrc === 'service_fee_auto' && r.amount === 0 && !r.overrideServiceFee) return false;
          if (rSrc === 'parking_fee_auto' && r.amount === 0 && !r.overrideParkingFee) return false;
          if (rSrc === 'water_fee_auto' && r.amount === 0 && !r.overrideWaterFee) return false;
          if (isEndOfMonthManualSourceType(rSrc) && r.amount === 0) return false;
          return true;
        });
        combinedRows.push(...rowsForMonth);
      }

      if (combinedRows.length === 0) {
        const fallbackMk = getCurrentMonthKey() >= effFrom ? getCurrentMonthKey() : effFrom;
        const fallbackMonth = getBuildingMonthCashflowSummary(
          expenses,
          bld,
          invoices,
          fallbackMk,
          rooms,
          shareholderReports
        );
        if (fallbackMonth.autoMasterRent.entry) {
          combinedRows.push(fallbackMonth.autoMasterRent.entry);
        }
      }

      combinedRows.sort(
        (a, b) =>
          (b.expenseDate || b.monthKey || '').localeCompare(
            a.expenseDate || a.monthKey || ''
          ) || (b.id || '').localeCompare(a.id || '')
      );

      return {
        building: bld,
        totalIncome,
        totalExpense,
        netProfit: totalIncome - totalExpense,
        rowCount: combinedRows.length,
        autoElecAmount,
        masterRentAmount,
        maintenanceAmount,
        rows: combinedRows,
        isBeforeEffectiveMonth: false,
        isPeriodLocked: false,
        lockedLabel: '',
        unlockDisplayVi: '',
        effectiveFromMonth: effFrom,
      };
    });
  }, [visibleBuildings, isAllMonths, selectedMonth, expenses, invoices, shareholderReports, rooms]);

  // Period navigation (<, >, month selector) is strictly read-only:
  // never auto-create Firestore documents or initialize future periods on month switch.

  const lockedVisibleRows = useMemo(
    () => (isAllMonths ? [] : buildingRows.filter((r) => r.isPeriodLocked)),
    [buildingRows, isAllMonths]
  );

  const grandTotals = useMemo(() => {
    return buildingRows.reduce(
      (acc, row) => {
        if (row.isBeforeEffectiveMonth || row.isPeriodLocked) return acc;
        return {
          totalIncome: acc.totalIncome + row.totalIncome,
          totalExpense: acc.totalExpense + row.totalExpense,
          netProfit: acc.netProfit + row.netProfit,
          rowCount: acc.rowCount + row.rowCount,
          activeBuildingsCount: acc.activeBuildingsCount + 1,
        };
      },
      { totalIncome: 0, totalExpense: 0, netProfit: 0, rowCount: 0, activeBuildingsCount: 0 }
    );
  }, [buildingRows]);

  const activeDetail = useMemo<BuildingRowSummary | null>(() => {
    if (!detailBuildingId) return null;
    const fromVisible = buildingRows.find((r) => r.building.id === detailBuildingId);
    if (fromVisible) return fromVisible;
    const bld = buildings.find((b) => b.id === detailBuildingId);
    if (!bld) return null;

    if (!isAllMonths) {
      const s: BuildingMonthCashflowSummary = getBuildingMonthCashflowSummary(
        expenses,
        bld,
        invoices,
        selectedMonth,
        rooms,
        shareholderReports
      );
      return {
        building: bld,
        totalIncome: s.totalIncome,
        totalExpense: s.totalExpense,
        netProfit: s.netProfit,
        rowCount: s.rowCount,
        autoElecAmount: s.autoElectricityAmount,
        masterRentAmount: s.autoMasterRentAmount,
        maintenanceAmount: s.maintenanceTotal,
        rows: s.allRows,
        isBeforeEffectiveMonth: s.isBeforeEffectiveMonth,
        isPeriodLocked: s.isPeriodLocked || s.isFutureWithoutActivity,
        lockedLabel: s.lockedLabel || (s.isFutureWithoutActivity ? 'Chưa tới kỳ' : ''),
        unlockDisplayVi: s.unlockDisplayVi,
        effectiveFromMonth: s.effectiveFromMonth,
      };
    }

    const effFrom = getBuildingEffectiveFromMonth(bld);
    const bldMonths = getAllCashflowMonthKeys(
      expenses,
      invoices,
      shareholderReports,
      bld.id
    ).filter((mk) => mk >= effFrom);
    let totalIncome = 0;
    let totalExpense = 0;
    let autoElecAmount = 0;
    let masterRentAmount = 0;
    let maintenanceAmount = 0;
    const combinedRows: Expense[] = [];

    for (const mk of bldMonths) {
      const s = getBuildingMonthCashflowSummary(
        expenses,
        bld,
        invoices,
        mk,
        rooms,
        shareholderReports
      );
      if (s.isBeforeEffectiveMonth || s.isPeriodLocked || s.isFutureWithoutActivity) continue;
      totalIncome += s.totalIncome;
      totalExpense += s.totalExpense;
      autoElecAmount += s.autoElectricityAmount;
      masterRentAmount += s.autoMasterRentAmount;
      maintenanceAmount += s.maintenanceTotal;
      const rowsForMonth = s.allRows.filter((r) => {
        const rSrc = getLedgerSourceType(r);
        if (rSrc === 'master_rent_auto' && r.amount === 0 && !r.overrideRent) return false;
        if (rSrc === 'room_rent_auto' && r.amount === 0 && !r.overrideRoomRent) return false;
        if (rSrc === 'service_fee_auto' && r.amount === 0 && !r.overrideServiceFee) return false;
        if (rSrc === 'parking_fee_auto' && r.amount === 0 && !r.overrideParkingFee) return false;
        if (rSrc === 'water_fee_auto' && r.amount === 0 && !r.overrideWaterFee) return false;
        if (isEndOfMonthManualSourceType(rSrc) && r.amount === 0) return false;
        return true;
      });
      combinedRows.push(...rowsForMonth);
    }

    if (combinedRows.length === 0) {
      const fallbackMk = getCurrentMonthKey() >= effFrom ? getCurrentMonthKey() : effFrom;
      const fallbackMonth = getBuildingMonthCashflowSummary(
        expenses,
        bld,
        invoices,
        fallbackMk,
        rooms,
        shareholderReports
      );
      if (fallbackMonth.autoMasterRent.entry) {
        combinedRows.push(fallbackMonth.autoMasterRent.entry);
      }
    }

    combinedRows.sort(
      (a, b) =>
        (b.expenseDate || b.monthKey || '').localeCompare(
          a.expenseDate || a.monthKey || ''
        ) || (b.id || '').localeCompare(a.id || '')
    );

    return {
      building: bld,
      totalIncome,
      totalExpense,
      netProfit: totalIncome - totalExpense,
      rowCount: combinedRows.length,
      autoElecAmount,
      masterRentAmount,
      maintenanceAmount,
      rows: combinedRows,
      isBeforeEffectiveMonth: false,
      isPeriodLocked: false,
      lockedLabel: '',
      unlockDisplayVi: '',
      effectiveFromMonth: effFrom,
    };
  }, [
    detailBuildingId,
    buildingRows,
    buildings,
    isAllMonths,
    selectedMonth,
    expenses,
    invoices,
    shareholderReports,
    rooms,
  ]);

  const resetForm = () => {
    setShowAddForm(false);
    setEditingEntryId(null);
    setFormType('expense');
    setFormCategory('electricity_water');
    setFormAmountText('');
    setFormNote('');
    setFormDate(getDefaultDateForMonth(isAllMonths ? 'all' : selectedMonth));
    setQuickDrafts({});
  };

  const openBuildingDetail = (buildingId: string) => {
    resetForm();
    setDetailBuildingId(buildingId);
  };

  const switchDetailBuilding = (buildingId: string) => {
    if (!buildingId || buildingId === detailBuildingId) return;
    resetForm();
    setDetailBuildingId(buildingId);
  };

  const closeBuildingDetail = () => {
    resetForm();
    setDetailBuildingId(null);
  };

  const openAddRow = () => {
    if (!canEdit) return;
    setEditingEntryId(null);
    setFormType('expense');
    setFormCategory('electricity_water');
    setFormAmountText('');
    setFormNote('');
    setFormDate(getDefaultDateForMonth(isAllMonths ? 'all' : selectedMonth));
    setShowAddForm(true);
  };

  const openEditRow = (entry: Expense) => {
    if (!canEdit) return;
    const src = getLedgerSourceType(entry);
    setShowAddForm(false);
    setEditingEntryId(entry.id);
    setFormType(
      src === 'master_rent_auto' || isEndOfMonthManualSourceType(src)
        ? 'expense'
        : isAutoIncomeSourceType(src)
          ? 'income'
          : getLedgerEntryType(entry)
    );
    setFormCategory(
      src === 'master_rent_auto'
        ? 'master_rent'
        : src === 'electricity_auto' || src === 'water_fee_auto' || src === 'electricity_bill_manual'
          ? 'electricity_water'
          : src === 'room_rent_auto' || src === 'service_fee_auto' || src === 'parking_fee_auto'
            ? 'rent_service'
            : src === 'property_management_fee_manual'
              ? 'management'
              : src === 'maintenance'
                ? 'maintenance'
                : entry.category || 'other'
    );
    setFormAmountText(
      entry.amount > 0 ? formatMoneyInput(String(Math.round(entry.amount))) : '0'
    );
    const rawNote = entry.note || (src === 'manual' ? entry.title : '');
    setFormNote(
      src === 'master_rent_auto' && rawNote === 'Chưa có chu kỳ áp dụng — bấm sửa để nhập'
        ? ''
        : rawNote
    );
    setFormDate(
      entry.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(entry.expenseDate)
        ? entry.expenseDate
        : getDefaultDateForMonth(getLedgerMonthKey(entry) || selectedMonth)
    );
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !activeDetail || submitting) return;

    const existing = editingEntryId
      ? activeDetail.rows.find((r) => r.id === editingEntryId)
      : undefined;
    const src = existing ? getLedgerSourceType(existing) : 'manual';
    const isMasterRent = src === 'master_rent_auto';
    const isAutoElec = src === 'electricity_auto';
    const isOtherAutoIncome =
      src === 'room_rent_auto' ||
      src === 'service_fee_auto' ||
      src === 'parking_fee_auto' ||
      src === 'water_fee_auto';
    const isEndMonthManual = isEndOfMonthManualSourceType(src);
    const isMaint = src === 'maintenance';
    const isCanonicalOrAuto =
      isMasterRent || isAutoElec || isOtherAutoIncome || isEndMonthManual || isMaint;

    const amount = parseMoneyInput(formAmountText);
    if (!isCanonicalOrAuto && amount <= 0) {
      showToast('Vui lòng nhập số tiền lớn hơn 0 đ');
      return;
    }

    const cleanDate =
      formDate && /^\d{4}-\d{2}-\d{2}$/.test(formDate)
        ? formDate
        : getDefaultDateForMonth(isAllMonths ? 'all' : selectedMonth);
    const derivedMonthKey =
      isMasterRent || isAutoElec || isOtherAutoIncome || isEndMonthManual
        ? getLedgerMonthKey(existing!) || selectedMonth
        : cleanDate.slice(0, 7);
    const catLabel = EXPENSE_CATEGORY_LABELS[formCategory] || 'Khác';
    const cleanNote = formNote.trim();

    setSubmitting(true);
    try {
      if (editingEntryId) {
        if (isMasterRent) {
          const res = await saveMasterRentOverride(
            activeDetail.building,
            derivedMonthKey,
            amount,
            cleanNote
          );
          if (res.ok) resetForm();
          return;
        }
        if (isAutoElec) {
          const res = await saveElectricityOverride(
            activeDetail.building,
            derivedMonthKey,
            amount,
            cleanNote
          );
          if (res.ok) resetForm();
          return;
        }
        if (isOtherAutoIncome) {
          const res = await saveAutoIncomeOverride(
            src,
            activeDetail.building,
            derivedMonthKey,
            amount,
            cleanNote
          );
          if (res.ok) resetForm();
          return;
        }
        if (isEndMonthManual) {
          const res = await saveEndOfMonthExpense(
            src,
            activeDetail.building,
            derivedMonthKey,
            amount,
            cleanNote
          );
          if (res.ok) resetForm();
          return;
        }
        const res = await updateExpense(editingEntryId, {
          entryType: isMaint ? 'expense' : formType,
          category: isMaint ? 'maintenance' : formCategory,
          title: isMaint ? existing!.title : cleanNote || catLabel,
          amount,
          expenseDate: cleanDate,
          monthKey: derivedMonthKey,
          note: cleanNote,
          ...(isMaint ? { overrideMaintenance: true } : {}),
        });
        if (res.ok) resetForm();
      } else {
        const newEntry: Expense = {
          id: createSafeId(formType === 'income' ? 'inc' : 'exp'),
          ownerId: activeDetail.building.ownerId || '',
          buildingId: activeDetail.building.id,
          title: cleanNote || catLabel,
          category: formCategory,
          amount,
          expenseDate: cleanDate,
          monthKey: derivedMonthKey,
          entryType: formType,
          sourceType: 'manual',
          note: cleanNote || undefined,
        };
        await addExpense(newEntry);
        resetForm();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSaveEndMonth = async (entry: Expense) => {
    if (!canEdit || !activeDetail || quickSavingId) return;
    const src = getLedgerSourceType(entry);
    if (!isEndOfMonthManualSourceType(src)) return;
    const mk = getLedgerMonthKey(entry) || selectedMonth;
    const raw =
      quickDrafts[entry.id] !== undefined
        ? quickDrafts[entry.id]
        : entry.amount > 0
          ? String(Math.round(entry.amount))
          : '0';
    const nextAmount = parseMoneyInput(raw);
    setQuickSavingId(entry.id);
    try {
      const res = await saveEndOfMonthExpense(
        src,
        activeDetail.building,
        mk,
        nextAmount,
        entry.note
      );
      if (res.ok) {
        setQuickDrafts((prev) => {
          const next = { ...prev };
          delete next[entry.id];
          return next;
        });
      }
    } finally {
      setQuickSavingId(null);
    }
  };

  const handleResetAutoRow = (entry: Expense, closeFormAfter = false) => {
    if (!canEdit || !activeDetail) return;
    const src = getLedgerSourceType(entry);
    const mk = getLedgerMonthKey(entry) || selectedMonth;

    if (src === 'master_rent_auto') {
      const resolved = resolveRentForMonth(activeDetail.building, mk);
      requestConfirm({
        title: 'Khôi phục Phí thuê mặt bằng tự động',
        subtitle: `${activeDetail.building.name} · ${formatMonthKeyVi(mk)}`,
        targetName:
          resolved.amount > 0
            ? `${formatVND(resolved.amount)} (${resolved.note || 'Theo chu kỳ HĐ'})`
            : '0 đ (tháng ngoài chu kỳ hợp đồng)',
        tone: 'teal',
        confirmLabel: 'Đồng ý',
        cancelLabel: 'Không đồng ý',
        description:
          'Bỏ số tiền ghi đè riêng của tháng này và lấy lại đúng giá thuê theo Lộ trình giá thuê hợp đồng trên Cloud Firestore.',
        onConfirm: async () => {
          const res = await resetMasterRentToContract(activeDetail.building, mk);
          if (res.ok && closeFormAfter) resetForm();
        },
      });
      return;
    }

    if (src === 'electricity_auto') {
      const autoAmount = Math.max(0, Math.round(Number(entry.autoOriginalAmount) || 0));
      requestConfirm({
        title: 'Khôi phục Thu tiền điện tự động',
        subtitle: `${activeDetail.building.name} · ${formatMonthKeyVi(mk)}`,
        targetName:
          autoAmount > 0 ? formatVND(autoAmount) : 'Tính lại theo kWh × đơn giá điện',
        tone: 'teal',
        confirmLabel: 'Đồng ý',
        cancelLabel: 'Không đồng ý',
        description:
          'Gỡ cờ ghi đè và tính lại dòng Thu tiền điện theo đúng tổng kWh chốt điện nước × đơn giá điện của tòa nhà.',
        onConfirm: async () => {
          const res = await resetElectricityToAuto(activeDetail.building, mk);
          if (res.ok && closeFormAfter) resetForm();
        },
      });
      return;
    }

    if (
      src === 'room_rent_auto' ||
      src === 'service_fee_auto' ||
      src === 'parking_fee_auto' ||
      src === 'water_fee_auto'
    ) {
      const autoAmount = Math.max(0, Math.round(Number(entry.autoOriginalAmount) || 0));
      const label =
        src === 'room_rent_auto'
          ? 'Thu tiền phòng'
          : src === 'service_fee_auto'
            ? 'Phí dịch vụ'
            : src === 'parking_fee_auto'
              ? 'Phí xe'
              : 'Thu tiền nước';
      requestConfirm({
        title: `Khôi phục ${label} tự động`,
        subtitle: `${activeDetail.building.name} · ${formatMonthKeyVi(mk)}`,
        targetName: formatVND(autoAmount),
        tone: 'teal',
        confirmLabel: 'Đồng ý',
        cancelLabel: 'Không đồng ý',
        description:
          src === 'room_rent_auto'
            ? 'Gỡ cờ ghi đè và tính lại Thu tiền phòng theo danh sách phòng đang ở (ưu tiên giá giảm tạm thời nếu giao với tháng đang xem).'
            : `Gỡ cờ ghi đè và tính lại ${label} theo đúng cấu hình tòa nhà & danh sách phòng đang ở.`,
        onConfirm: async () => {
          const res = await resetAutoIncomeToFormula(src, activeDetail.building, mk);
          if (res.ok && closeFormAfter) resetForm();
        },
      });
      return;
    }

    if (src === 'maintenance') {
      const autoAmount =
        entry.autoOriginalAmount !== undefined
          ? Math.max(0, Math.round(Number(entry.autoOriginalAmount) || 0))
          : null;
      requestConfirm({
        title: 'Khôi phục chi phí bảo trì tự động',
        subtitle: `${activeDetail.building.name} · ${formatMonthKeyVi(mk)}`,
        targetName:
          autoAmount !== null ? formatVND(autoAmount) : 'Theo Báo cáo sự cố & Bảo trì',
        tone: 'teal',
        confirmLabel: 'Đồng ý',
        cancelLabel: 'Không đồng ý',
        description:
          'Gỡ cờ ghi đè và lấy lại chi phí gốc từ Báo cáo sự cố & Bảo trì liên kết.',
        onConfirm: async () => {
          const res = await resetMaintenanceOverride(entry.id);
          if (res.ok && closeFormAfter) resetForm();
        },
      });
    }
  };

  const handleDeleteEntry = (entry: Expense) => {
    if (!canEdit || !activeDetail) return;
    const isMaint = getLedgerSourceType(entry) === 'maintenance';
    requestConfirm({
      title: 'Xác nhận xóa dòng Thu – Chi',
      subtitle: `${activeDetail.building.name} · ${
        entry.expenseDate
          ? formatDateDDMMYY(entry.expenseDate)
          : formatMonthKeyVi(getLedgerMonthKey(entry))
      }`,
      targetName: `${entry.title || EXPENSE_CATEGORY_LABELS[entry.category]} (${formatVND(entry.amount)})`,
      tone: 'danger',
      confirmLabel: 'Đồng ý',
      cancelLabel: 'Không đồng ý',
      description: isMaint
        ? 'Dòng chi này được đồng bộ từ Báo cáo sự cố & Bảo trì. Xóa dòng sẽ gỡ khoản chi khỏi báo cáo Thu – Chi và Cổ đông.'
        : 'Khoản này sẽ bị xóa khỏi báo cáo Thu – Chi & Lãi/Lỗ trên Cloud Firestore.',
      onConfirm: async () => {
        await deleteExpense(entry.id);
      },
    });
  };

  const isEntryOverridden = (entry: Expense): boolean => {
    const src = getLedgerSourceType(entry);
    return Boolean(
      (src === 'room_rent_auto' && entry.overrideRoomRent) ||
        (src === 'electricity_auto' && entry.overrideElectricity) ||
        (src === 'service_fee_auto' && entry.overrideServiceFee) ||
        (src === 'parking_fee_auto' && entry.overrideParkingFee) ||
        (src === 'water_fee_auto' && entry.overrideWaterFee) ||
        (src === 'master_rent_auto' && entry.overrideRent) ||
        (src === 'maintenance' && entry.overrideMaintenance)
    );
  };

  const renderSourceBadge = (entry: Expense) => {
    const src = getLedgerSourceType(entry);
    const type = getLedgerEntryType(entry);
    const overriddenBadge = isEntryOverridden(entry) ? (
      <span
        title="Đã ghi đè riêng tháng này"
        className="inline-flex items-center px-1 py-px rounded bg-[#FEF3C7] border border-[#F59E0B]/45 text-[#92400E] text-[9px] font-bold leading-tight whitespace-nowrap shrink-0"
      >
        Ghi đè
      </span>
    ) : null;

    if (src === 'room_rent_auto') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Thu tiền phòng tự động (ưu tiên chu kỳ giảm giá nếu có)"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <Home className="w-2.5 h-2.5 shrink-0" />
            Phòng tự động
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (src === 'electricity_auto') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Thu tiền điện tự động"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <Zap className="w-2.5 h-2.5 shrink-0" />
            Điện
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (src === 'service_fee_auto') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Phí dịch vụ tự động"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <Layers className="w-2.5 h-2.5 shrink-0" />
            DV
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (src === 'parking_fee_auto') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Phí xe tự động"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <Car className="w-2.5 h-2.5 shrink-0" />
            Xe
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (src === 'water_fee_auto') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Thu tiền nước tự động"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <Droplets className="w-2.5 h-2.5 shrink-0" />
            Nước
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (src === 'master_rent_auto') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Phí thuê mặt bằng theo hợp đồng"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-slate-100 border border-[#B2E5E8] text-[#0F292E] text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <FileText className="w-2.5 h-2.5 text-[#0FA9B3] shrink-0" />
            HĐ
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (src === 'electricity_bill_manual') {
      return (
        <span
          title="Nhập tay cuối tháng"
          className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-amber-50 border border-[#F59E0B]/45 text-amber-800 text-[10px] font-bold leading-tight whitespace-nowrap shrink-0"
        >
          <Zap className="w-2.5 h-2.5 text-[#F59E0B] shrink-0" />
          <span className="hidden sm:inline">Cuối tháng</span>
          <span className="sm:hidden">CT</span>
        </span>
      );
    }
    if (src === 'property_management_fee_manual') {
      return (
        <span
          title="Nhập tay cuối tháng"
          className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-amber-50 border border-[#F59E0B]/45 text-amber-800 text-[10px] font-bold leading-tight whitespace-nowrap shrink-0"
        >
          <UserCog className="w-2.5 h-2.5 text-[#F59E0B] shrink-0" />
          <span className="hidden sm:inline">Cuối tháng</span>
          <span className="sm:hidden">CT</span>
        </span>
      );
    }
    if (src === 'maintenance') {
      return (
        <span className="inline-flex items-center gap-1 shrink-0">
          <span
            title="Đồng bộ từ Báo cáo sự cố & Bảo trì"
            className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold leading-tight whitespace-nowrap"
          >
            <Wrench className="w-2.5 h-2.5 shrink-0" />
            BT
          </span>
          {overriddenBadge}
        </span>
      );
    }
    if (type === 'income') {
      return (
        <span className="inline-flex items-center px-1.5 py-px rounded bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-bold leading-tight whitespace-nowrap shrink-0">
          Thu
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-px rounded bg-slate-100 text-slate-700 text-[10px] font-bold leading-tight whitespace-nowrap shrink-0">
        Chi
      </span>
    );
  };

  const renderInlineForm = (isEditMode: boolean) => {
    const existing = editingEntryId
      ? activeDetail?.rows.find((r) => r.id === editingEntryId)
      : undefined;
    const src = existing ? getLedgerSourceType(existing) : 'manual';
    const isMaint = src === 'maintenance';
    const isMasterRent = src === 'master_rent_auto';
    const isAutoIncome = isAutoIncomeSourceType(src);
    const isEndMonthManual = isEndOfMonthManualSourceType(src);
    const isAutoRow = isMaint || isMasterRent || isAutoIncome;
    const isLockedType = isAutoRow || isEndMonthManual;

    return (
      <form
        onSubmit={handleSaveEntry}
        className="rounded-xl border border-[#0FA9B3]/50 bg-[#F4FAFB] p-3 space-y-2.5 min-w-0"
      >
        {isMasterRent && (
          <p className="text-[11px] font-medium text-[#0B8A93] leading-snug">
            Ghi đè riêng tiền thuê cho tháng này (có thể nhập <strong>0</strong> nếu được miễn). Số đã sửa sẽ được giữ nguyên khi tải lại trang hoặc đổi chu kỳ HĐ.
          </p>
        )}
        {isAutoIncome && (
          <p className="text-[11px] font-medium text-[#0B8A93] leading-snug">
            Ghi đè riêng <strong>{existing?.title}</strong> cho tháng này (có thể nhập <strong>0</strong>). Số ghi đè luôn được giữ nguyên cho tới khi bấm <strong>Khôi phục tự động</strong>.
          </p>
        )}
        {isEndMonthManual && (
          <p className="text-[11px] font-medium text-amber-800 leading-snug">
            Nhập số tiền <strong>{existing?.title}</strong> thực tế cuối tháng (có thể nhập <strong>0</strong>). Tự động cộng vào Tổng chi, Lãi/Lỗ ròng và Cổ đông.
          </p>
        )}
        {isMaint && (
          <p className="text-[11px] font-medium text-amber-800 leading-snug">
            Ghi đè chi phí bảo trì cho dòng này trên báo cáo Thu – Chi (có thể nhập <strong>0</strong>). Báo cáo sự cố gốc được giữ nguyên để có thể <strong>Khôi phục tự động</strong> bất kỳ lúc nào.
          </p>
        )}
        {/* Row 1: Loại · Hạng mục · Số tiền VNĐ */}
        <div className="grid grid-cols-[88px_minmax(0,1fr)] sm:grid-cols-[96px_minmax(0,1fr)_minmax(130px,0.9fr)] gap-2 min-w-0">
          <select
            aria-label="Loại thu hoặc chi"
            value={formType}
            disabled={isLockedType}
            onChange={(e) => {
              const next = e.target.value as CashflowEntryType;
              setFormType(next);
              if (next === 'income' && formCategory === 'maintenance') {
                setFormCategory('rent_service');
              }
            }}
            className="w-full min-w-0 min-h-[38px] px-2 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs font-bold text-[#0F292E] disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
          >
            <option value="expense">Chi</option>
            <option value="income">Thu</option>
          </select>

          <select
            aria-label="Hạng mục"
            value={formCategory}
            disabled={isLockedType}
            onChange={(e) => setFormCategory(e.target.value as ExpenseCategory)}
            className="w-full min-w-0 min-h-[38px] px-2 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs text-slate-800 truncate disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
          >
            {CASHFLOW_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="relative col-span-2 sm:col-span-1 min-w-0">
            <input
              type="text"
              inputMode="numeric"
              required
              aria-label="Số tiền VNĐ"
              value={formAmountText}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '');
                setFormAmountText(
                  digits === '0' && isLockedType
                    ? '0'
                    : formatMoneyInput(e.target.value)
                );
              }}
              placeholder={isLockedType ? '0' : 'Số tiền...'}
              className="w-full min-w-0 min-h-[38px] pl-2.5 pr-10 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none">
              VNĐ
            </span>
          </div>
        </div>

        {/* Row 2: Ghi chú ngắn + Ngày */}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_148px] gap-2 min-w-0">
          <input
            type="text"
            aria-label="Ghi chú ngắn"
            value={formNote}
            onChange={(e) => setFormNote(e.target.value)}
            placeholder={
              isLockedType
                ? 'Ghi chú / lý do điều chỉnh tháng này...'
                : 'Ghi chú ngắn (vd: Mua thiết bị, vệ sinh...)'
            }
            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
          />
          <input
            type="date"
            aria-label="Ngày phát sinh"
            value={formDate}
            disabled={isMasterRent || isAutoIncome || isEndMonthManual}
            onChange={(e) => setFormDate(e.target.value)}
            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs text-slate-800 tabular-nums disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            {isEditMode && isAutoRow && existing && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleResetAutoRow(existing, true)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] disabled:opacity-50 text-[#0B8A93] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục tự động</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={submitting}
              onClick={resetForm}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[34px] px-4 py-1 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? 'Đang lưu...'
                  : isAutoRow
                    ? 'Lưu ghi đè'
                    : isEndMonthManual
                      ? 'Lưu tháng'
                      : isEditMode
                        ? 'Cập nhật'
                        : 'Lưu dòng'}
              </span>
            </button>
          </div>
        </div>
      </form>
    );
  };

  // Dedicated Full Page View for a single building's monthly Cashflow detail
  if (activeDetail) {
    const resolvedSubtitle = (() => {
      if (isAllMonths) {
        const activeCycle = getActiveRentCycleForDate(activeDetail.building.rentCycles);
        return activeCycle
          ? ` · Giá thuê hiện tại: ${formatVND(activeCycle.rentAmount)}`
          : '';
      }
      const resolved = resolveRentForMonth(activeDetail.building, selectedMonth);
      return resolved.amount > 0 ? ` · Giá thuê HĐ: ${formatVND(resolved.amount)}` : '';
    })();

    return (
      <div className="min-h-screen space-y-3 min-w-0 max-w-full pb-8">
        {/* Full Page Compact Header with Quick Building Switcher */}
        <div className="zin-card p-3 sm:p-3.5 space-y-2.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={closeBuildingDetail}
              aria-label="Quay lại Báo cáo Thu – Chi"
              className="min-h-[38px] px-2.5 sm:px-3 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0F292E] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-[#0FA9B3]" />
              <span>Quay lại</span>
            </button>

            <div className="relative flex-1 min-w-0 flex items-center">
              <Building2 className="w-4 h-4 text-[#0FA9B3] absolute left-2.5 pointer-events-none shrink-0" />
              <select
                aria-label="Chọn tòa nhà"
                value={activeDetail.building.id}
                onChange={(e) => switchDetailBuilding(e.target.value)}
                className="w-full min-w-0 min-h-[38px] pl-8 pr-7 py-1 rounded-xl border border-[#B2E5E8] bg-white hover:bg-[#F4FAFB] text-sm sm:text-base font-bold text-[#0F292E] truncate focus:outline-none focus:border-[#0FA9B3] transition-colors"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 truncate tabular-nums">
            {isAllMonths
              ? `Tất cả (${allMonthKeys.length} tháng)`
              : formatMonthKeyVi(selectedMonth)}{' '}
            · Điện: {formatVND(activeDetail.building.defaultElecPrice || 0)}/kWh
            {resolvedSubtitle}
          </p>

          {/* Inline Month Switcher inside Full Page View */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 min-w-0">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => {
                setIsAllMonths(false);
                resetForm();
                setSelectedMonth((prev) => shiftMonthKey(prev, -1));
              }}
              className="min-w-[36px] min-h-[36px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 flex items-center justify-center shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <input
              type="month"
              aria-label="Chọn tháng năm"
              value={selectedMonth}
              onChange={(e) => {
                if (!e.target.value) return;
                setIsAllMonths(false);
                resetForm();
                setSelectedMonth(e.target.value);
              }}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl border text-xs sm:text-sm font-semibold tabular-nums min-w-0 flex-1 sm:flex-none sm:w-[160px] focus:outline-none focus:border-[#0FA9B3] ${
                isAllMonths
                  ? 'bg-slate-50 border-[#D9EFF1] text-slate-400'
                  : 'bg-white border-[#B2E5E8] text-[#0F292E]'
              }`}
            />

            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => {
                setIsAllMonths(false);
                resetForm();
                setSelectedMonth((prev) => shiftMonthKey(prev, 1));
              }}
              className="min-w-[36px] min-h-[36px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 flex items-center justify-center shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                resetForm();
                setIsAllMonths((prev) => !prev);
              }}
              className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                isAllMonths
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              Tất cả
            </button>

            <span className="text-[11px] font-semibold text-slate-500 ml-auto hidden sm:inline tabular-nums">
              {activeDetail.rows.length} dòng ghi nhận
            </span>
          </div>
        </div>

        {/* 3-Column Compact KPI Strip */}
        <div className="grid grid-cols-3 gap-2 min-w-0">
          <div className="rounded-xl bg-[#E6F7F8]/80 border border-[#B2E5E8] px-2.5 sm:px-3.5 py-2 min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold text-[#0B8A93]">Tổng thu</p>
            <p className="text-xs sm:text-base font-extrabold text-[#0FA9B3] tabular-nums truncate mt-0.5">
              {formatVND(activeDetail.totalIncome)}
            </p>
          </div>
          <div className="rounded-xl bg-white border border-[#D9EFF1] px-2.5 sm:px-3.5 py-2 min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500">Tổng chi</p>
            <p className="text-xs sm:text-base font-extrabold text-slate-800 tabular-nums truncate mt-0.5">
              {formatVND(activeDetail.totalExpense)}
            </p>
          </div>
          <div
            className={`rounded-xl border px-2.5 sm:px-3.5 py-2 min-w-0 ${
              activeDetail.netProfit >= 0
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-rose-50 border-rose-200'
            }`}
          >
            <p
              className={`text-[10px] sm:text-[11px] font-semibold ${
                activeDetail.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              Lãi / Lỗ
            </p>
            <p
              className={`text-xs sm:text-base font-extrabold tabular-nums truncate mt-0.5 ${
                activeDetail.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {activeDetail.netProfit > 0 ? '+' : ''}
              {formatVND(activeDetail.netProfit)}
            </p>
          </div>
        </div>

        {/* Grouped Compact Spreadsheet Thu & Chi Tables */}
        {(() => {
          const incomeRows = activeDetail.rows.filter(
            (r) => getLedgerEntryType(r) === 'income'
          );
          const expenseRows = activeDetail.rows.filter(
            (r) => getLedgerEntryType(r) === 'expense'
          );

          const buildCompactMetaLine = (entry: Expense): string => {
            const src = getLedgerSourceType(entry);
            const isAutoIncome = isAutoIncomeSourceType(src);
            const isMasterRent = src === 'master_rent_auto';
            const isEndMonthManual = isEndOfMonthManualSourceType(src);
            const periodLabel =
              isMasterRent || isAutoIncome || isEndMonthManual
                ? formatMonthKeyVi(getLedgerMonthKey(entry)).replace('Tháng ', 'T')
                : entry.expenseDate
                  ? formatDateDDMMYY(entry.expenseDate)
                  : getLedgerMonthKey(entry);
            const parts: string[] = [periodLabel];

            if (entry.note && entry.note !== entry.title) {
              parts.push(entry.note);
            } else if (isMasterRent && entry.amount === 0) {
              parts.push('Chưa có chu kỳ giá thuê trong tab Chủ nhà & HĐ');
            }

            if (isAutoIncome && isEntryOverridden(entry) && entry.autoOriginalAmount !== undefined) {
              parts.push(`Gốc: ${formatVND(entry.autoOriginalAmount)}`);
            } else if (isMasterRent && entry.overrideRent) {
              const orig = resolveRentForMonth(
                activeDetail.building,
                getLedgerMonthKey(entry)
              ).amount;
              parts.push(`HĐ gốc: ${formatVND(orig)}`);
            } else if (
              src === 'maintenance' &&
              entry.overrideMaintenance &&
              entry.autoOriginalAmount !== undefined
            ) {
              parts.push(`Gốc BT: ${formatVND(entry.autoOriginalAmount)}`);
            }

            return parts.join(' · ');
          };

          const renderEntryRow = (entry: Expense) => {
            const src = getLedgerSourceType(entry);
            const isIncome = getLedgerEntryType(entry) === 'income';
            const isAutoIncome = isAutoIncomeSourceType(src);
            const isMasterRent = src === 'master_rent_auto';
            const isEndMonthManual = isEndOfMonthManualSourceType(src);
            const isOverridden = isEntryOverridden(entry);
            const isEditing = editingEntryId === entry.id;

            if (isEditing) {
              return (
                <div key={entry.id} className="p-2 bg-[#F4FAFB]/70">
                  {renderInlineForm(true)}
                </div>
              );
            }

            const draftVal = quickDrafts[entry.id];
            const displayDraft =
              draftVal !== undefined
                ? draftVal
                : entry.amount > 0
                  ? formatMoneyInput(String(Math.round(entry.amount)))
                  : '';
            const isQuickDirty =
              isEndMonthManual &&
              draftVal !== undefined &&
              parseMoneyInput(draftVal) !== entry.amount;

            const compactMeta = buildCompactMetaLine(entry);
            const rowTint = isAutoIncome
              ? 'bg-[#E6F7F8]/25 hover:bg-[#E6F7F8]/45'
              : isMasterRent
                ? 'bg-[#F4FAFB]/70 hover:bg-[#E6F7F8]/35'
                : isEndMonthManual
                  ? 'bg-[#FFFBEB]/60 hover:bg-[#FEF3C7]/45'
                  : src === 'maintenance'
                    ? 'bg-amber-50/35 hover:bg-amber-50/60'
                    : 'bg-white hover:bg-[#F4FAFB]/70';

            return (
              <div
                key={entry.id}
                className={`px-2.5 sm:px-3 py-1.5 sm:py-2 min-w-0 transition-colors ${rowTint}`}
              >
                {/* Main 1-line spreadsheet row */}
                <div className="flex items-center justify-between gap-2 min-w-0 flex-wrap sm:flex-nowrap">
                  {/* Left: [Badge] + Title */}
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {renderSourceBadge(entry)}
                    <span
                      title={entry.title || EXPENSE_CATEGORY_LABELS[entry.category]}
                      className="text-xs sm:text-[13px] font-bold text-[#0F292E] truncate min-w-0"
                    >
                      {entry.title || EXPENSE_CATEGORY_LABELS[entry.category]}
                    </span>
                  </div>

                  {/* Right: Inline input + Save (for 2 end-of-month rows) OR Amount + compact icons */}
                  {isEndMonthManual && canEdit && !isAllMonths ? (
                    <div className="flex items-center gap-1 shrink-0 w-full sm:w-auto justify-end mt-1 sm:mt-0">
                      <div className="relative flex-1 sm:flex-none sm:w-[126px] min-w-0">
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Nhập số tiền ${entry.title}`}
                          value={displayDraft}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '');
                            setQuickDrafts((prev) => ({
                              ...prev,
                              [entry.id]:
                                digits === '0' ? '0' : formatMoneyInput(e.target.value),
                            }));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleQuickSaveEndMonth(entry);
                            }
                          }}
                          placeholder="0"
                          className="w-full min-w-0 h-[30px] pl-2 pr-5 rounded-lg border border-[#F59E0B]/55 bg-white text-xs font-bold text-[#0F292E] tabular-nums text-right focus:outline-none focus:border-[#0FA9B3]"
                        />
                        <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none">
                          đ
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={quickSavingId === entry.id}
                        onClick={() => void handleQuickSaveEndMonth(entry)}
                        className={`h-[30px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors ${
                          isQuickDirty
                            ? 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                            : 'bg-white border border-[#D9EFF1] hover:bg-[#E6F7F8] text-[#0B8A93]'
                        }`}
                      >
                        <Save className="w-3 h-3" />
                        <span>{quickSavingId === entry.id ? '...' : 'Lưu'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditRow(entry)}
                        title="Sửa ghi chú"
                        aria-label={`Sửa ghi chú ${entry.title}`}
                        className="h-[30px] w-[30px] rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-500 hover:text-[#0FA9B3] inline-flex items-center justify-center shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <span
                        className={`text-xs sm:text-[13px] font-extrabold tabular-nums whitespace-nowrap ${
                          entry.amount === 0
                            ? 'text-slate-400'
                            : isIncome
                              ? 'text-[#0FA9B3]'
                              : 'text-slate-800'
                        }`}
                      >
                        {entry.amount === 0
                          ? formatVND(0)
                          : `${isIncome ? '+' : '-'}${formatVND(entry.amount)}`}
                      </span>

                      {canEdit && (
                        <div className="flex items-center gap-1 shrink-0">
                          {isOverridden && (
                            <button
                              type="button"
                              onClick={() => handleResetAutoRow(entry, false)}
                              title="Khôi phục tự động"
                              aria-label={`Khôi phục tự động ${entry.title}`}
                              className="h-[26px] w-[26px] rounded-md border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] text-[#0B8A93] inline-flex items-center justify-center"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditRow(entry)}
                            title="Sửa"
                            aria-label={`Sửa ${entry.title}`}
                            className="h-[26px] w-[26px] rounded-md border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-500 hover:text-[#0FA9B3] inline-flex items-center justify-center"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          {!isMasterRent && !isAutoIncome && !isEndMonthManual && (
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(entry)}
                              title="Xóa"
                              aria-label={`Xóa ${entry.title}`}
                              className="h-[26px] w-[26px] rounded-md border border-[#D9EFF1] bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Single compact truncated formula/note line */}
                {compactMeta && (
                  <p
                    title={compactMeta}
                    className="text-[10px] sm:text-[11px] text-slate-500 truncate mt-0.5 tabular-nums leading-tight"
                  >
                    {compactMeta}
                  </p>
                )}
              </div>
            );
          };

          return (
            <div className="zin-card p-3 sm:p-3.5 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Wallet className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                  <h2 className="text-sm font-bold text-[#0F292E] truncate">
                    Bảng Thu – Chi chi tiết
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-semibold">
                    <Zap className="w-2.5 h-2.5" />
                    Tự động
                  </span>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-px rounded bg-amber-50 border border-[#F59E0B]/45 text-amber-800 text-[10px] font-semibold">
                    <UserCog className="w-2.5 h-2.5 text-[#F59E0B]" />
                    Cuối tháng
                  </span>
                </div>
              </div>

              {activeDetail.isBeforeEffectiveMonth && (
                <div className="rounded-xl border border-[#F59E0B]/45 bg-[#FEF3C7]/60 px-3 py-2.5 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="font-bold">Chưa đến kỳ thu.</strong> Tòa nhà bắt đầu áp dụng
                    Thu – Chi từ <strong>{formatMonthKeyVi(activeDetail.effectiveFromMonth)}</strong>{' '}
                    (kỳ này hiển thị 0 ₫ và không cộng vào Tổng cộng / Cổ đông).
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAllMonths(false);
                      setSelectedMonth(activeDetail.effectiveFromMonth);
                    }}
                    className="min-h-[30px] px-2.5 rounded-lg bg-white border border-[#F59E0B]/50 text-[#92400E] font-bold hover:bg-amber-50 whitespace-nowrap"
                  >
                    Tới {formatMonthKeyVi(activeDetail.effectiveFromMonth)}
                  </button>
                </div>
              )}

              {activeDetail.isPeriodLocked && (
                <div className="rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7]/75 px-3 py-2.5 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Lock className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold">{activeDetail.lockedLabel}</p>
                      <p className="text-[11px] text-[#92400E]/90 mt-0.5">
                        Hệ thống không tự tạo dữ liệu hoặc tính lãi/lỗ cho kỳ tương lai chưa mở (hiển thị 0 ₫).
                      </p>
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={unlockingEarly}
                      onClick={() =>
                        handleUnlockEarly(
                          [activeDetail.building.id],
                          activeDetail.building.name,
                          activeDetail.unlockDisplayVi
                        )
                      }
                      className="min-h-[32px] px-3 rounded-lg bg-white border border-[#F59E0B]/60 text-[#92400E] font-bold hover:bg-amber-50 whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      {unlockingEarly ? 'Đang mở...' : 'Mở kỳ sớm (có xác nhận)'}
                    </button>
                  )}
                </div>
              )}

              {canEdit &&
                showAddForm &&
                !activeDetail.isBeforeEffectiveMonth &&
                !activeDetail.isPeriodLocked && (
                <div ref={addFormContainerRef} className="min-w-0">
                  {renderInlineForm(false)}
                </div>
              )}

              {/* Section 1: Thu */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#0B8A93]">
                    Các dòng Thu ({incomeRows.length})
                  </span>
                  <span className="text-xs sm:text-[13px] font-extrabold text-[#0FA9B3] tabular-nums">
                    +{formatVND(activeDetail.totalIncome)}
                  </span>
                </div>
                {incomeRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D9EFF1] px-4 py-4 text-center text-xs text-slate-500">
                    Chưa có dòng Thu nào trong kỳ này.
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#D9EFF1] overflow-hidden divide-y divide-slate-100 bg-white min-w-0">
                    {incomeRows.map(renderEntryRow)}
                  </div>
                )}
              </div>

              {/* Section 2: Chi */}
              <div className="space-y-1.5 pt-1 min-w-0">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700">
                    Các dòng Chi ({expenseRows.length})
                  </span>
                  <span className="text-xs sm:text-[13px] font-extrabold text-slate-800 tabular-nums">
                    -{formatVND(activeDetail.totalExpense)}
                  </span>
                </div>
                {expenseRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D9EFF1] px-4 py-4 text-center text-xs text-slate-500">
                    Chưa có dòng Chi nào trong kỳ này.
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#D9EFF1] overflow-hidden divide-y divide-slate-100 bg-white min-w-0">
                    {expenseRows.map(renderEntryRow)}
                  </div>
                )}
              </div>

              {canEdit &&
                !showAddForm &&
                !activeDetail.isBeforeEffectiveMonth &&
                !activeDetail.isPeriodLocked && (
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={openAddRow}
                    aria-label="Thêm dòng Thu hoặc Chi"
                    className="min-h-[38px] px-4 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] active:scale-[0.98] text-white text-xs sm:text-sm font-bold shadow-sm inline-flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>Thêm</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-[26px] font-bold tracking-tight text-[#0F292E] flex items-center gap-2">
            <Wallet className="w-6 h-6 text-[#0FA9B3] shrink-0" />
            <span className="truncate">Báo cáo Thu – Chi & Lãi/Lỗ</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Tự động tính Thu tiền phòng, Thu điện, Phí dịch vụ, Phí xe, Thu nước, Phí thuê mặt bằng và liên thông bảo trì, Chi điện & Phí quản lý hộ.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={cleaningPre2027}
            onClick={handleCleanupPre2027}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 self-start shrink-0 transition-colors ${
              pre2027Stats.total > 0
                ? 'bg-[#FEF3C7] border-[#F59E0B]/55 text-[#92400E] hover:bg-amber-100'
                : 'bg-white border-[#D9EFF1] text-slate-500 hover:bg-[#F4FAFB]'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">
              {cleaningPre2027
                ? 'Đang dọn...'
                : pre2027Stats.total > 0
                  ? `Dọn dữ liệu < 2027 (${pre2027Stats.total})`
                  : 'Dọn dữ liệu < 2027'}
            </span>
          </button>
        )}
      </div>

      {/* Compact 1-row Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => {
              setIsAllMonths(false);
              setSelectedMonth((prev) => shiftMonthKey(prev, -1));
            }}
            className="min-w-[38px] min-h-[38px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 flex items-center justify-center shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <input
            type="month"
            aria-label="Chọn tháng năm"
            value={selectedMonth}
            onChange={(e) => {
              if (!e.target.value) return;
              setIsAllMonths(false);
              setSelectedMonth(e.target.value);
            }}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold tabular-nums min-w-0 flex-1 sm:flex-none sm:w-[155px] focus:outline-none focus:border-[#0FA9B3] ${
              isAllMonths
                ? 'bg-slate-50 border-[#D9EFF1] text-slate-400'
                : 'bg-white border-[#B2E5E8] text-[#0F292E]'
            }`}
          />

          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => {
              setIsAllMonths(false);
              setSelectedMonth((prev) => shiftMonthKey(prev, 1));
            }}
            className="min-w-[38px] min-h-[38px] rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 flex items-center justify-center shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsAllMonths((prev) => !prev)}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              isAllMonths
                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
            }`}
          >
            Tất cả
          </button>
        </div>

        <select
          aria-label="Lọc theo tòa nhà"
          value={selectedBuildingId}
          onChange={(e) => setSelectedBuildingId(e.target.value)}
          className="w-full sm:flex-1 sm:max-w-[260px] min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-slate-800 truncate sm:ml-auto focus:outline-none focus:border-[#0FA9B3]"
        >
          <option value="all">Tất cả tòa nhà ({buildings.length})</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* Period Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500">
        <span>
          Đang xem:{' '}
          <strong className="text-[#0F292E]">
            {isAllMonths
              ? `Tất cả (${allMonthKeys.length} tháng)`
              : formatMonthKeyVi(selectedMonth)}
          </strong>
        </span>
        <span className="truncate">
          {canEdit
            ? 'Bấm vào dòng tòa nhà để xem, thêm hoặc sửa Thu / Chi'
            : 'Bấm vào dòng tòa nhà để xem chi tiết (chế độ chỉ xem)'}
        </span>
      </div>

      {/* Locked Future Period Banner */}
      {lockedVisibleRows.length > 0 && (
        <div className="rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7]/75 px-3.5 py-2.5 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-start gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-bold">
                {lockedVisibleRows[0].lockedLabel}
              </p>
              <p className="text-[11px] text-[#92400E]/90 mt-0.5">
                Đổi tháng chỉ để xem — hệ thống đã chặn tự khởi tạo kỳ mới cho{' '}
                <strong>{lockedVisibleRows.length} tòa</strong> (hiển thị 0 ₫ và không cộng vào Tổng cộng / Cổ đông).
              </p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={unlockingEarly}
              onClick={() =>
                handleUnlockEarly(
                  lockedVisibleRows.map((r) => r.building.id),
                  lockedVisibleRows.length === 1
                    ? lockedVisibleRows[0].building.name
                    : `${lockedVisibleRows.length} tòa nhà đang khóa`,
                  lockedVisibleRows[0].unlockDisplayVi
                )
              }
              className="min-h-[34px] px-3 rounded-lg bg-white border border-[#F59E0B]/60 text-[#92400E] font-bold hover:bg-amber-50 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {unlockingEarly ? 'Đang mở...' : 'Mở kỳ sớm (có xác nhận)'}
            </button>
          )}
        </div>
      )}

      {/* Row-based Building Cashflow Table */}
      <div className="zin-card overflow-hidden min-w-0">
        {/* Desktop Header */}
        <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.5fr)_minmax(115px,0.9fr)_minmax(115px,0.9fr)_minmax(125px,0.95fr)_24px] gap-2 px-4 py-2.5 bg-[#F4FAFB] border-b border-[#D9EFF1] text-[11px] font-bold uppercase tracking-wide text-slate-500">
          <span>Tòa nhà</span>
          <span className="text-right">Tổng thu</span>
          <span className="text-right">Tổng chi</span>
          <span className="text-right">Lãi / Lỗ ròng</span>
          <span className="sr-only">Chi tiết</span>
        </div>

        {buildingRows.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <Building2 className="w-9 h-9 text-[#0FA9B3] mx-auto" />
            <p className="text-sm font-bold text-[#0F292E]">Chưa có tòa nhà đang kinh doanh</p>
            <p className="text-xs text-slate-500">
              Hãy thêm tòa nhà để bắt đầu theo dõi Thu – Chi & Lãi/Lỗ theo tháng.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {buildingRows.map((row) => {
              const isPositive = row.netProfit >= 0;
              const isPreEff = row.isBeforeEffectiveMonth;
              const isLocked = row.isPeriodLocked;
              const isMuted = isPreEff || isLocked;
              return (
                <button
                  key={row.building.id}
                  type="button"
                  onClick={() => openBuildingDetail(row.building.id)}
                  className={`w-full px-3.5 sm:px-4 py-3 text-left hover:bg-[#F4FAFB]/85 active:bg-[#E6F7F8]/60 transition-colors min-w-0 ${
                    isMuted ? 'opacity-75 bg-slate-50/50' : ''
                  }`}
                >
                  {/* Desktop 1-line row */}
                  <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.5fr)_minmax(115px,0.9fr)_minmax(115px,0.9fr)_minmax(125px,0.95fr)_24px] gap-2 items-center min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-[#0F292E] truncate">
                        {row.building.name}
                      </span>
                      {isPreEff ? (
                        <span
                          title={`Áp dụng từ ${formatMonthKeyVi(row.effectiveFromMonth)}`}
                          className="text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/40 px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0"
                        >
                          Chưa đến kỳ thu
                        </span>
                      ) : isLocked ? (
                        <span
                          title={row.lockedLabel}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/40 px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0"
                        >
                          <Lock className="w-2.5 h-2.5 shrink-0" />
                          {row.lockedLabel}
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                          {row.rowCount} khoản
                        </span>
                      )}
                      {!isMuted && row.autoElecAmount > 0 && (
                        <span
                          title="Có dòng Thu tiền điện tự động"
                          className="w-5 h-5 rounded-md bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0"
                        >
                          <Zap className="w-3 h-3" />
                        </span>
                      )}
                      {!isMuted && row.masterRentAmount > 0 && (
                        <span
                          title="Có chi phí thuê nhà theo HĐ"
                          className="w-5 h-5 rounded-md bg-slate-100 text-[#0F292E] border border-[#B2E5E8] flex items-center justify-center shrink-0"
                        >
                          <FileText className="w-3 h-3 text-[#0FA9B3]" />
                        </span>
                      )}
                      {!isMuted && row.maintenanceAmount > 0 && (
                        <span
                          title="Có chi phí bảo trì tự động"
                          className="w-5 h-5 rounded-md bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0"
                        >
                          <Wrench className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <span
                      className={`text-right text-sm font-bold tabular-nums truncate ${
                        isMuted ? 'text-slate-400' : 'text-[#0FA9B3]'
                      }`}
                    >
                      {formatVND(row.totalIncome)}
                    </span>

                    <span
                      className={`text-right text-sm font-semibold tabular-nums truncate ${
                        isMuted ? 'text-slate-400' : 'text-slate-700'
                      }`}
                    >
                      {formatVND(row.totalExpense)}
                    </span>

                    <span
                      className={`text-right text-sm font-extrabold tabular-nums truncate ${
                        isMuted
                          ? 'text-slate-400'
                          : isPositive
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                      }`}
                    >
                      {!isMuted && isPositive && row.netProfit > 0 ? '+' : ''}
                      {formatVND(row.netProfit)}
                    </span>

                    <ChevronRight className="w-4 h-4 text-slate-400 justify-self-end" />
                  </div>

                  {/* Mobile compact 2-line row */}
                  <div className="sm:hidden space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-[#0F292E] truncate">
                          {row.building.name}
                        </span>
                        {isPreEff ? (
                          <span className="text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/40 px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0">
                            Chưa đến kỳ thu
                          </span>
                        ) : isLocked ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/40 px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0">
                            <Lock className="w-2.5 h-2.5 shrink-0" />
                            Chưa mở kỳ
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                            {row.rowCount}
                          </span>
                        )}
                        {!isMuted && row.autoElecAmount > 0 && (
                          <Zap className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                        )}
                        {!isMuted && row.masterRentAmount > 0 && (
                          <FileText className="w-3 h-3 text-[#0F292E] shrink-0" />
                        )}
                        {!isMuted && row.maintenanceAmount > 0 && (
                          <Wrench className="w-3 h-3 text-[#F59E0B] shrink-0" />
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[11px] min-w-0">
                      <div className="min-w-0">
                        <span className="block text-[10px] text-slate-400">Tổng thu</span>
                        <span
                          className={`block font-bold tabular-nums truncate ${
                            isMuted ? 'text-slate-400' : 'text-[#0FA9B3]'
                          }`}
                        >
                          {formatVND(row.totalIncome)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] text-slate-400">Tổng chi</span>
                        <span
                          className={`block font-semibold tabular-nums truncate ${
                            isMuted ? 'text-slate-400' : 'text-slate-700'
                          }`}
                        >
                          {formatVND(row.totalExpense)}
                        </span>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="block text-[10px] text-slate-400">Lãi / Lỗ</span>
                        <span
                          className={`block font-extrabold tabular-nums truncate ${
                            isMuted
                              ? 'text-slate-400'
                              : isPositive
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                          }`}
                        >
                          {!isMuted && isPositive && row.netProfit > 0 ? '+' : ''}
                          {formatVND(row.netProfit)}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* TỔNG CỘNG Footer Row */}
        {buildingRows.length > 0 && (
          <div className="px-3.5 sm:px-4 py-3 bg-gradient-to-r from-[#E6F7F8] via-[#F4FAFB] to-[#FEF3C7]/45 border-t-2 border-[#0FA9B3]/35 min-w-0">
            <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.5fr)_minmax(115px,0.9fr)_minmax(115px,0.9fr)_minmax(125px,0.95fr)_24px] gap-2 items-center min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-[#0F292E]">
                  TỔNG CỘNG
                </span>
                <span className="text-[11px] font-semibold text-[#0B8A93] bg-white border border-[#B2E5E8] px-1.5 py-0.5 rounded-md tabular-nums">
                  {grandTotals.activeBuildingsCount} tòa đến kỳ · {grandTotals.rowCount} khoản
                </span>
              </div>
              <span className="text-right text-sm font-extrabold text-[#0FA9B3] tabular-nums">
                {formatVND(grandTotals.totalIncome)}
              </span>
              <span className="text-right text-sm font-extrabold text-slate-800 tabular-nums">
                {formatVND(grandTotals.totalExpense)}
              </span>
              <span
                className={`text-right text-sm font-extrabold tabular-nums ${
                  grandTotals.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {grandTotals.netProfit > 0 ? '+' : ''}
                {formatVND(grandTotals.netProfit)}
              </span>
              <span />
            </div>

            <div className="sm:hidden space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-[#0F292E]">
                  TỔNG CỘNG ({grandTotals.activeBuildingsCount} tòa)
                </span>
                <span className="text-[10px] font-semibold text-[#0B8A93] tabular-nums">
                  {grandTotals.rowCount} khoản
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] min-w-0">
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500">Tổng thu</span>
                  <span className="block font-extrabold text-[#0FA9B3] tabular-nums truncate">
                    {formatVND(grandTotals.totalIncome)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-500">Tổng chi</span>
                  <span className="block font-extrabold text-slate-800 tabular-nums truncate">
                    {formatVND(grandTotals.totalExpense)}
                  </span>
                </div>
                <div className="min-w-0 text-right">
                  <span className="block text-[10px] text-slate-500">Lãi / Lỗ</span>
                  <span
                    className={`block font-extrabold tabular-nums truncate ${
                      grandTotals.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {grandTotals.netProfit > 0 ? '+' : ''}
                    {formatVND(grandTotals.netProfit)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
