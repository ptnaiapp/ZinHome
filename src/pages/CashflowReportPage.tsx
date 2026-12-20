import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileText,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  Building,
  CASHFLOW_CATEGORY_OPTIONS,
  CashflowEntryType,
  EXPENSE_CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  createSafeId,
  formatVND,
  getActiveRentCycleForDate,
  isAdminOrSuperAdmin,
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
}

export function CashflowReportPage() {
  const {
    buildings,
    invoices,
    expenses,
    shareholderReports,
    activeAccount,
    activePermissions,
    addExpense,
    updateExpense,
    deleteExpense,
    syncBuildingMasterRentExpenseDocs,
    saveMasterRentOverride,
    resetMasterRentToContract,
    showToast,
  } = useStore();
  const { requestConfirm } = useConfirmDelete();

  const canModify =
    isAdminOrSuperAdmin(activeAccount) ||
    activePermissions.overview.viewProfitAndExpenses;

  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [isAllMonths, setIsAllMonths] = useState(false);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [detailBuildingId, setDetailBuildingId] = useState<string | null>(null);
  const syncedRentSigRef = useRef<Set<string>>(new Set());

  // Add / Edit form state inside detail modal
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [formType, setFormType] = useState<CashflowEntryType>('expense');
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('electricity_water');
  const [formAmountText, setFormAmountText] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formDate, setFormDate] = useState(() => getTodayIso());
  const [submitting, setSubmitting] = useState(false);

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

  useEffect(() => {
    if (!detailBuildingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailBuildingId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailBuildingId]);

  const allMonthKeys = useMemo(
    () => getAllCashflowMonthKeys(expenses, invoices, shareholderReports),
    [expenses, invoices, shareholderReports]
  );

  const visibleBuildings = useMemo(() => {
    if (selectedBuildingId === 'all') return buildings;
    return buildings.filter((b) => b.id === selectedBuildingId);
  }, [buildings, selectedBuildingId]);

  // Compute row summaries per active building
  const buildingRows = useMemo<BuildingRowSummary[]>(() => {
    return visibleBuildings.map((bld) => {
      if (!isAllMonths) {
        const s: BuildingMonthCashflowSummary = getBuildingMonthCashflowSummary(
          expenses,
          bld,
          invoices,
          selectedMonth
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
        };
      }

      // Lifetime mode ("Tất cả") — aggregate across every month that has data for this building
      const bldMonths = getAllCashflowMonthKeys(
        expenses,
        invoices,
        shareholderReports,
        bld.id
      );
      let totalIncome = 0;
      let totalExpense = 0;
      let autoElecAmount = 0;
      let masterRentAmount = 0;
      let maintenanceAmount = 0;
      const combinedRows: Expense[] = [];

      for (const mk of bldMonths) {
        const s = getBuildingMonthCashflowSummary(expenses, bld, invoices, mk);
        totalIncome += s.totalIncome;
        totalExpense += s.totalExpense;
        autoElecAmount += s.autoElectricityAmount;
        masterRentAmount += s.autoMasterRentAmount;
        maintenanceAmount += s.maintenanceTotal;
        combinedRows.push(...s.allRows);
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
      };
    });
  }, [visibleBuildings, isAllMonths, selectedMonth, expenses, invoices, shareholderReports]);

  // Silently persist non-overridden master_rent_auto docs to Cloud Firestore once per signature
  useEffect(() => {
    if (!canModify || visibleBuildings.length === 0) return;
    const monthsToCheck = isAllMonths ? allMonthKeys : [selectedMonth];
    for (const bld of visibleBuildings) {
      const pendingMonths: string[] = [];
      for (const mk of monthsToCheck) {
        if (!/^\d{4}-\d{2}$/.test(mk)) continue;
        const resolved = resolveRentForMonth(bld, mk);
        const sig = `${bld.id}|${mk}|${resolved.amount}|${resolved.note}`;
        if (syncedRentSigRef.current.has(sig)) continue;
        syncedRentSigRef.current.add(sig);
        if (resolved.amount > 0) {
          pendingMonths.push(mk);
        }
      }
      if (pendingMonths.length > 0) {
        void syncBuildingMasterRentExpenseDocs(bld, pendingMonths);
      }
    }
  }, [
    canModify,
    visibleBuildings,
    isAllMonths,
    allMonthKeys,
    selectedMonth,
    syncBuildingMasterRentExpenseDocs,
  ]);

  const grandTotals = useMemo(() => {
    return buildingRows.reduce(
      (acc, row) => ({
        totalIncome: acc.totalIncome + row.totalIncome,
        totalExpense: acc.totalExpense + row.totalExpense,
        netProfit: acc.netProfit + row.netProfit,
        rowCount: acc.rowCount + row.rowCount,
      }),
      { totalIncome: 0, totalExpense: 0, netProfit: 0, rowCount: 0 }
    );
  }, [buildingRows]);

  const activeDetail = useMemo(() => {
    if (!detailBuildingId) return null;
    return buildingRows.find((r) => r.building.id === detailBuildingId) || null;
  }, [detailBuildingId, buildingRows]);

  const resetForm = () => {
    setShowAddForm(false);
    setEditingEntryId(null);
    setFormType('expense');
    setFormCategory('electricity_water');
    setFormAmountText('');
    setFormNote('');
    setFormDate(getDefaultDateForMonth(isAllMonths ? 'all' : selectedMonth));
  };

  const openBuildingDetail = (buildingId: string) => {
    resetForm();
    setDetailBuildingId(buildingId);
  };

  const openAddRow = () => {
    setEditingEntryId(null);
    setFormType('expense');
    setFormCategory('electricity_water');
    setFormAmountText('');
    setFormNote('');
    setFormDate(getDefaultDateForMonth(isAllMonths ? 'all' : selectedMonth));
    setShowAddForm(true);
  };

  const openEditRow = (entry: Expense) => {
    const src = getLedgerSourceType(entry);
    setShowAddForm(false);
    setEditingEntryId(entry.id);
    setFormType(src === 'master_rent_auto' ? 'expense' : getLedgerEntryType(entry));
    setFormCategory(src === 'master_rent_auto' ? 'master_rent' : entry.category || 'other');
    setFormAmountText(
      entry.amount > 0 ? formatMoneyInput(String(Math.round(entry.amount))) : '0'
    );
    setFormNote(entry.note || (src === 'manual' ? entry.title : ''));
    setFormDate(
      entry.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(entry.expenseDate)
        ? entry.expenseDate
        : getDefaultDateForMonth(getLedgerMonthKey(entry) || selectedMonth)
    );
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canModify || !activeDetail || submitting) return;

    const existing = editingEntryId
      ? activeDetail.rows.find((r) => r.id === editingEntryId)
      : undefined;
    const isMasterRent = Boolean(
      existing && getLedgerSourceType(existing) === 'master_rent_auto'
    );
    const amount = parseMoneyInput(formAmountText);
    if (!isMasterRent && amount <= 0) {
      showToast('Vui lòng nhập số tiền lớn hơn 0 đ');
      return;
    }

    const cleanDate =
      formDate && /^\d{4}-\d{2}-\d{2}$/.test(formDate)
        ? formDate
        : getDefaultDateForMonth(isAllMonths ? 'all' : selectedMonth);
    const derivedMonthKey = isMasterRent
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
        const isMaint = existing && getLedgerSourceType(existing) === 'maintenance';
        const res = await updateExpense(editingEntryId, {
          entryType: isMaint ? 'expense' : formType,
          category: isMaint ? 'maintenance' : formCategory,
          title: isMaint ? existing.title : cleanNote || catLabel,
          amount,
          expenseDate: cleanDate,
          monthKey: derivedMonthKey,
          note: cleanNote,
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

  const handleResetMasterRent = (entry: Expense) => {
    if (!canModify || !activeDetail) return;
    const mk = getLedgerMonthKey(entry) || selectedMonth;
    const resolved = resolveRentForMonth(activeDetail.building, mk);
    requestConfirm({
      title: 'Khôi phục tiền thuê theo HĐ',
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
        await resetMasterRentToContract(activeDetail.building, mk);
      },
    });
  };

  const handleDeleteEntry = (entry: Expense) => {
    if (!canModify || !activeDetail) return;
    const isMaint = getLedgerSourceType(entry) === 'maintenance';
    requestConfirm({
      title: 'Xác nhận xóa dòng Thu – Chi',
      subtitle: `${activeDetail.building.name} · ${entry.expenseDate || formatMonthKeyVi(getLedgerMonthKey(entry))}`,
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

  const renderSourceBadge = (entry: Expense) => {
    const src = getLedgerSourceType(entry);
    const type = getLedgerEntryType(entry);
    if (src === 'electricity_auto') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold whitespace-nowrap">
          <Zap className="w-2.5 h-2.5" />
          Điện tự động
        </span>
      );
    }
    if (src === 'master_rent_auto') {
      return (
        <span className="inline-flex items-center gap-1 flex-wrap">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 border border-[#B2E5E8] text-[#0F292E] text-[10px] font-bold whitespace-nowrap">
            <FileText className="w-2.5 h-2.5 text-[#0FA9B3]" />
            HĐ tự động
          </span>
          {entry.overrideRent && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#FEF3C7] border border-[#F59E0B]/45 text-[#92400E] text-[10px] font-bold whitespace-nowrap">
              Đã ghi đè
            </span>
          )}
        </span>
      );
    }
    if (src === 'maintenance') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold whitespace-nowrap">
          <Wrench className="w-2.5 h-2.5" />
          Bảo trì tự động
        </span>
      );
    }
    if (type === 'income') {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-bold whitespace-nowrap">
          Thu
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold whitespace-nowrap">
        Chi
      </span>
    );
  };

  const renderInlineForm = (isEditMode: boolean) => {
    const existing = editingEntryId
      ? activeDetail?.rows.find((r) => r.id === editingEntryId)
      : undefined;
    const isMaint = Boolean(existing && getLedgerSourceType(existing) === 'maintenance');
    const isMasterRent = Boolean(
      existing && getLedgerSourceType(existing) === 'master_rent_auto'
    );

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
        {/* Row 1: Loại · Hạng mục · Số tiền VNĐ */}
        <div className="grid grid-cols-[88px_minmax(0,1fr)] sm:grid-cols-[96px_minmax(0,1fr)_minmax(130px,0.9fr)] gap-2 min-w-0">
          <select
            aria-label="Loại thu hoặc chi"
            value={formType}
            disabled={isMaint || isMasterRent}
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
            disabled={isMaint || isMasterRent}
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
                  digits === '0' && isMasterRent
                    ? '0'
                    : formatMoneyInput(e.target.value)
                );
              }}
              placeholder={isMasterRent ? '0' : 'Số tiền...'}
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
              isMasterRent
                ? 'Lý do điều chỉnh riêng tháng này...'
                : 'Ghi chú ngắn (vd: Đóng tiền điện lực, mua bếp từ...)'
            }
            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
          />
          <input
            type="date"
            aria-label="Ngày phát sinh"
            value={formDate}
            disabled={isMasterRent}
            onChange={(e) => setFormDate(e.target.value)}
            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs text-slate-800 tabular-nums disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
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
                : isMasterRent
                  ? 'Lưu ghi đè'
                  : isEditMode
                    ? 'Cập nhật'
                    : 'Lưu dòng'}
            </span>
          </button>
        </div>
      </form>
    );
  };

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Page Header */}
      <div className="min-w-0">
        <h1 className="text-xl sm:text-[26px] font-bold tracking-tight text-[#0F292E] flex items-center gap-2">
          <Wallet className="w-6 h-6 text-[#0FA9B3] shrink-0" />
          <span className="truncate">Báo cáo Thu – Chi & Lãi/Lỗ</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Theo dõi dòng tiền từng tòa nhà theo tháng. Tự động tính Thu tiền điện và liên thông chi phí bảo trì.
        </p>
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
        <span className="truncate">Bấm vào dòng tòa nhà để xem, thêm hoặc sửa Thu / Chi</span>
      </div>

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
              return (
                <button
                  key={row.building.id}
                  type="button"
                  onClick={() => openBuildingDetail(row.building.id)}
                  className="w-full px-3.5 sm:px-4 py-3 text-left hover:bg-[#F4FAFB]/85 active:bg-[#E6F7F8]/60 transition-colors min-w-0"
                >
                  {/* Desktop 1-line row */}
                  <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.5fr)_minmax(115px,0.9fr)_minmax(115px,0.9fr)_minmax(125px,0.95fr)_24px] gap-2 items-center min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-[#0F292E] truncate">
                        {row.building.name}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                        {row.rowCount} khoản
                      </span>
                      {row.autoElecAmount > 0 && (
                        <span
                          title="Có dòng Thu tiền điện tự động"
                          className="w-5 h-5 rounded-md bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0"
                        >
                          <Zap className="w-3 h-3" />
                        </span>
                      )}
                      {row.masterRentAmount > 0 && (
                        <span
                          title="Có chi phí thuê nhà theo HĐ"
                          className="w-5 h-5 rounded-md bg-slate-100 text-[#0F292E] border border-[#B2E5E8] flex items-center justify-center shrink-0"
                        >
                          <FileText className="w-3 h-3 text-[#0FA9B3]" />
                        </span>
                      )}
                      {row.maintenanceAmount > 0 && (
                        <span
                          title="Có chi phí bảo trì tự động"
                          className="w-5 h-5 rounded-md bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0"
                        >
                          <Wrench className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <span className="text-right text-sm font-bold text-[#0FA9B3] tabular-nums truncate">
                      {formatVND(row.totalIncome)}
                    </span>

                    <span className="text-right text-sm font-semibold text-slate-700 tabular-nums truncate">
                      {formatVND(row.totalExpense)}
                    </span>

                    <span
                      className={`text-right text-sm font-extrabold tabular-nums truncate ${
                        isPositive ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {isPositive && row.netProfit > 0 ? '+' : ''}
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
                        <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                          {row.rowCount}
                        </span>
                        {row.autoElecAmount > 0 && (
                          <Zap className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                        )}
                        {row.masterRentAmount > 0 && (
                          <FileText className="w-3 h-3 text-[#0F292E] shrink-0" />
                        )}
                        {row.maintenanceAmount > 0 && (
                          <Wrench className="w-3 h-3 text-[#F59E0B] shrink-0" />
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[11px] min-w-0">
                      <div className="min-w-0">
                        <span className="block text-[10px] text-slate-400">Tổng thu</span>
                        <span className="block font-bold text-[#0FA9B3] tabular-nums truncate">
                          {formatVND(row.totalIncome)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] text-slate-400">Tổng chi</span>
                        <span className="block font-semibold text-slate-700 tabular-nums truncate">
                          {formatVND(row.totalExpense)}
                        </span>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="block text-[10px] text-slate-400">Lãi / Lỗ</span>
                        <span
                          className={`block font-extrabold tabular-nums truncate ${
                            isPositive ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {isPositive && row.netProfit > 0 ? '+' : ''}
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
                  {buildingRows.length} tòa · {grandTotals.rowCount} khoản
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
                  TỔNG CỘNG ({buildingRows.length} tòa)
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

      {/* Building Detail Drawer / Modal */}
      {activeDetail && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDetailBuildingId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết Thu - Chi ${activeDetail.building.name}`}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col overflow-hidden min-w-0"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-between gap-2 shrink-0 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                    {activeDetail.building.name}
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    {isAllMonths ? 'Tất cả các tháng' : formatMonthKeyVi(selectedMonth)} · Giá điện:{' '}
                    {formatVND(activeDetail.building.defaultElecPrice || 0)}/kWh
                    {(() => {
                      if (isAllMonths) {
                        const activeCycle = getActiveRentCycleForDate(
                          activeDetail.building.rentCycles
                        );
                        return activeCycle
                          ? ` · Giá thuê chu kỳ hiện tại: ${formatVND(activeCycle.rentAmount)}`
                          : '';
                      }
                      const resolved = resolveRentForMonth(activeDetail.building, selectedMonth);
                      return resolved.amount > 0
                        ? ` · Giá thuê HĐ: ${formatVND(resolved.amount)}`
                        : '';
                    })()}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDetailBuildingId(null)}
                aria-label="Đóng chi tiết Thu - Chi"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-white shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3-Column KPI Strip */}
            <div className="grid grid-cols-3 gap-2 px-4 py-2.5 border-b border-slate-100 bg-white shrink-0 min-w-0">
              <div className="rounded-xl bg-[#E6F7F8]/70 border border-[#B2E5E8] px-2.5 py-2 min-w-0">
                <p className="text-[10px] font-semibold text-[#0B8A93]">Tổng thu</p>
                <p className="text-xs sm:text-sm font-extrabold text-[#0FA9B3] tabular-nums truncate">
                  {formatVND(activeDetail.totalIncome)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-2 min-w-0">
                <p className="text-[10px] font-semibold text-slate-500">Tổng chi</p>
                <p className="text-xs sm:text-sm font-extrabold text-slate-800 tabular-nums truncate">
                  {formatVND(activeDetail.totalExpense)}
                </p>
              </div>
              <div
                className={`rounded-xl border px-2.5 py-2 min-w-0 ${
                  activeDetail.netProfit >= 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-rose-50 border-rose-200'
                }`}
              >
                <p
                  className={`text-[10px] font-semibold ${
                    activeDetail.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  Lãi / Lỗ ròng
                </p>
                <p
                  className={`text-xs sm:text-sm font-extrabold tabular-nums truncate ${
                    activeDetail.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {activeDetail.netProfit > 0 ? '+' : ''}
                  {formatVND(activeDetail.netProfit)}
                </p>
              </div>
            </div>

            {/* Body */}
            <div className="p-3 sm:p-4 overflow-y-auto overflow-x-hidden flex-1 space-y-3 min-w-0">
              {canModify && !showAddForm && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    {activeDetail.rows.length} dòng ghi nhận
                  </span>
                  <button
                    type="button"
                    onClick={openAddRow}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm dòng</span>
                  </button>
                </div>
              )}

              {showAddForm && renderInlineForm(false)}

              {activeDetail.rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D9EFF1] px-4 py-8 text-center text-xs text-slate-500">
                  Chưa có dòng Thu / Chi nào trong kỳ này. Bấm <strong>+ Thêm dòng</strong> để ghi nhận.
                </div>
              ) : (
                <div className="space-y-2 min-w-0">
                  {activeDetail.rows.map((entry) => {
                    const src = getLedgerSourceType(entry);
                    const isIncome = getLedgerEntryType(entry) === 'income';
                    const isAutoElec = src === 'electricity_auto';
                    const isMasterRent = src === 'master_rent_auto';
                    const isEditing = editingEntryId === entry.id;

                    if (isEditing) {
                      return <div key={entry.id}>{renderInlineForm(true)}</div>;
                    }

                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl border px-3 py-2.5 flex items-start justify-between gap-2.5 min-w-0 ${
                          isAutoElec
                            ? 'bg-[#E6F7F8]/45 border-[#B2E5E8]'
                            : isMasterRent
                              ? 'bg-[#F4FAFB] border-[#B2E5E8]'
                              : src === 'maintenance'
                                ? 'bg-amber-50/45 border-amber-200/90'
                                : 'bg-white border-[#D9EFF1]'
                        }`}
                      >
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {renderSourceBadge(entry)}
                            <span className="text-[11px] font-semibold text-slate-500 truncate">
                              {isAutoElec
                                ? 'Thu tiền điện'
                                : EXPENSE_CATEGORY_LABELS[entry.category] || 'Khác'}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              · {isMasterRent ? formatMonthKeyVi(getLedgerMonthKey(entry)) : entry.expenseDate || getLedgerMonthKey(entry)}
                            </span>
                          </div>

                          <p className="text-xs sm:text-sm font-bold text-[#0F292E] break-words leading-snug">
                            {entry.title || EXPENSE_CATEGORY_LABELS[entry.category]}
                          </p>

                          {entry.note && entry.note !== entry.title && (
                            <p className="text-[11px] text-slate-600 break-words">
                              {entry.note}
                            </p>
                          )}

                          {isAutoElec && (
                            <p className="text-[10px] text-[#0B8A93]">
                              Tự động từ Chốt điện nước × Đơn giá điện tòa nhà. Nhập tiền điện lực thực tế ở dòng Chi (Điện / Nước / Rác).
                            </p>
                          )}
                          {isMasterRent && (
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {entry.overrideRent
                                ? `Đã điều chỉnh riêng tháng này${entry.rentCycleLabel ? ` (HĐ gốc: ${formatVND(resolveRentForMonth(activeDetail.building, getLedgerMonthKey(entry)).amount)})` : ''}.`
                                : 'Tự động lấy từ Lộ trình giá thuê theo chu kỳ trong hồ sơ tòa nhà.'}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span
                            className={`text-xs sm:text-sm font-extrabold tabular-nums whitespace-nowrap ${
                              isIncome ? 'text-[#0FA9B3]' : 'text-slate-800'
                            }`}
                          >
                            {isIncome ? '+' : '-'}
                            {formatVND(entry.amount)}
                          </span>

                          {canModify && !isAutoElec && (
                            <div className="flex items-center gap-1 flex-wrap justify-end">
                              {isMasterRent && entry.overrideRent && (
                                <button
                                  type="button"
                                  onClick={() => handleResetMasterRent(entry)}
                                  className="min-h-[28px] px-2 rounded-lg border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Khôi phục theo HĐ
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditRow(entry)}
                                aria-label={`Sửa ${entry.title}`}
                                className="w-7 h-7 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-500 hover:text-[#0FA9B3] flex items-center justify-center"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {!isMasterRent && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(entry)}
                                  aria-label={`Xóa ${entry.title}`}
                                  className="w-7 h-7 rounded-lg border border-[#D9EFF1] bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 border-t border-[#D9EFF1] bg-[#F4FAFB] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setDetailBuildingId(null)}
                className="min-h-[40px] px-4 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
