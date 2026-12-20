import {
  Building,
  CashflowEntryType,
  Expense,
  ExpenseCategory,
  ExpenseSourceType,
  RoomInvoice,
  ShareholderExpenseKey,
  ShareholderMonthlyReport,
  buildElectricityIncomeId,
  buildMasterRentExpenseId,
  createEmptyShareholderExpenses,
  resolveRentForMonth,
} from '../types';

export function getLedgerEntryType(exp: Expense): CashflowEntryType {
  if (exp.sourceType === 'master_rent_auto' || exp.id.startsWith('exp_rent_')) {
    return 'expense';
  }
  if (exp.entryType === 'income' || exp.sourceType === 'electricity_auto') {
    return 'income';
  }
  return 'expense';
}

export function getLedgerSourceType(exp: Expense): ExpenseSourceType {
  if (exp.sourceType === 'electricity_auto') return 'electricity_auto';
  if (exp.sourceType === 'master_rent_auto' || exp.id.startsWith('exp_rent_')) {
    return 'master_rent_auto';
  }
  if (
    exp.sourceType === 'maintenance' ||
    Boolean(exp.sourceReportId) ||
    Boolean(exp.maintenanceId) ||
    exp.id.startsWith('exp_mr_')
  ) {
    return 'maintenance';
  }
  return 'manual';
}

export function getLedgerMonthKey(exp: Expense): string {
  if (exp.monthKey && /^\d{4}-\d{2}$/.test(exp.monthKey)) return exp.monthKey;
  if (exp.expenseDate && /^\d{4}-\d{2}/.test(exp.expenseDate)) {
    return exp.expenseDate.slice(0, 7);
  }
  return '';
}

export function mapExpenseCategoryToShareholderKey(
  category: ExpenseCategory
): ShareholderExpenseKey {
  switch (category) {
    case 'master_rent':
      return 'rent';
    case 'maintenance':
      return 'maintenance';
    case 'electricity_water':
      return 'electricity';
    case 'management':
    case 'internet_cleaning':
      return 'management';
    case 'kitchen':
    case 'rent_service':
    case 'surcharge':
    case 'other':
    default:
      return 'other';
  }
}

export interface BuildingElectricityAutoInfo {
  docId: string;
  totalKwh: number;
  elecRate: number;
  amount: number;
  note: string;
  paidElecInInvoices: number;
  invoiceCount: number;
  entry: Expense | null;
}

export function computeBuildingElectricityAuto(
  building: Building,
  invoices: RoomInvoice[],
  monthKey: string
): BuildingElectricityAutoInfo {
  const docId = buildElectricityIncomeId(building.id, monthKey);
  const elecRate = Math.max(0, Math.round(Number(building.defaultElecPrice) || 0));

  let totalKwh = 0;
  let paidElecInInvoices = 0;
  let invoiceCount = 0;

  for (const inv of invoices) {
    if (inv.buildingId !== building.id) continue;
    if (inv.monthKey !== monthKey) continue;

    invoiceCount += 1;
    const rawUsed = Number(inv.elecUsed);
    const derivedUsed = Math.max(
      0,
      (Number(inv.elecNew) || 0) - (Number(inv.elecOld) || 0)
    );
    const kwh = Number.isFinite(rawUsed) && rawUsed > 0 ? rawUsed : derivedUsed;
    if (kwh > 0) {
      totalKwh += kwh;
    }

    const isPaid =
      inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (isPaid) {
      const invElecCost =
        inv.elecCostOverride !== undefined && inv.elecCostOverride !== null
          ? Math.max(0, Math.round(Number(inv.elecCostOverride) || 0))
          : Math.max(
              0,
              Math.round(Number(inv.elecCost) || kwh * elecRate)
            );
      paidElecInInvoices += invElecCost;
    }
  }

  const roundedKwh = Math.round(totalKwh * 100) / 100;
  const amount = Math.round(roundedKwh * elecRate);
  const note =
    roundedKwh > 0 && elecRate > 0
      ? `Tổng ${roundedKwh.toLocaleString('vi-VN')} kWh × ${elecRate.toLocaleString('vi-VN')} đ/kWh`
      : '';

  const entry: Expense | null =
    amount > 0
      ? {
          id: docId,
          ownerId: building.ownerId || '',
          buildingId: building.id,
          title: 'Thu tiền điện',
          category: 'electricity_water',
          amount,
          expenseDate: `${monthKey}-01`,
          monthKey,
          entryType: 'income',
          sourceType: 'electricity_auto',
          note,
        }
      : null;

  return {
    docId,
    totalKwh: roundedKwh,
    elecRate,
    amount,
    note,
    paidElecInInvoices,
    invoiceCount,
    entry,
  };
}

export interface BuildingMasterRentAutoInfo {
  docId: string;
  resolvedRent: number;
  effectiveAmount: number;
  cycleLabel: string;
  isOverridden: boolean;
  isFallbackLegacy: boolean;
  entry: Expense | null;
}

export function computeBuildingMasterRentAuto(
  building: Building,
  expenses: Expense[],
  monthKey: string
): BuildingMasterRentAutoInfo {
  const docId = buildMasterRentExpenseId(building.id, monthKey);
  const resolved = resolveRentForMonth(building, monthKey);

  // Locate any stored master_rent_auto doc for this building + monthKey
  const matchingDocs = expenses.filter(
    (e) =>
      e.buildingId === building.id &&
      (e.id === docId ||
        (getLedgerSourceType(e) === 'master_rent_auto' &&
          getLedgerMonthKey(e) === monthKey))
  );
  // Prefer an overridden doc if multiple stale docs ever existed
  const overriddenDoc = matchingDocs.find((e) => Boolean(e.overrideRent));
  const storedDoc = overriddenDoc || matchingDocs.find((e) => e.id === docId) || matchingDocs[0];

  if (overriddenDoc) {
    const overrideAmount = Math.max(0, Math.round(Number(overriddenDoc.amount) || 0));
    const entry: Expense = {
      ...overriddenDoc,
      id: docId,
      ownerId: building.ownerId || overriddenDoc.ownerId || '',
      buildingId: building.id,
      title: 'Thuê nhà / Mặt bằng',
      category: 'master_rent',
      amount: overrideAmount,
      expenseDate:
        overriddenDoc.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(overriddenDoc.expenseDate)
          ? overriddenDoc.expenseDate
          : `${monthKey}-01`,
      monthKey,
      entryType: 'expense',
      sourceType: 'master_rent_auto',
      overrideRent: true,
      rentCycleLabel: resolved.note || overriddenDoc.rentCycleLabel,
      note:
        overriddenDoc.note !== undefined && overriddenDoc.note.trim() !== ''
          ? overriddenDoc.note.trim()
          : resolved.note || 'Đã điều chỉnh riêng tháng này',
    };
    return {
      docId,
      resolvedRent: resolved.amount,
      effectiveAmount: overrideAmount,
      cycleLabel: resolved.note,
      isOverridden: true,
      isFallbackLegacy: resolved.isFallbackLegacy,
      entry,
    };
  }

  if (resolved.amount > 0) {
    const entry: Expense = {
      id: docId,
      ownerId: building.ownerId || storedDoc?.ownerId || '',
      buildingId: building.id,
      title: 'Thuê nhà / Mặt bằng',
      category: 'master_rent',
      amount: resolved.amount,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'expense',
      sourceType: 'master_rent_auto',
      overrideRent: false,
      rentCycleLabel: resolved.note,
      note: resolved.note,
    };
    return {
      docId,
      resolvedRent: resolved.amount,
      effectiveAmount: resolved.amount,
      cycleLabel: resolved.note,
      isOverridden: false,
      isFallbackLegacy: resolved.isFallbackLegacy,
      entry,
    };
  }

  return {
    docId,
    resolvedRent: 0,
    effectiveAmount: 0,
    cycleLabel: '',
    isOverridden: false,
    isFallbackLegacy: false,
    entry: null,
  };
}

export interface BuildingMonthCashflowSummary {
  buildingId: string;
  monthKey: string;
  autoElectricity: BuildingElectricityAutoInfo;
  autoMasterRent: BuildingMasterRentAutoInfo;
  manualIncomeRows: Expense[];
  maintenanceAutoRows: Expense[];
  manualExpenseRows: Expense[];
  allRows: Expense[];
  totalIncome: number;
  manualIncomeTotal: number;
  autoElectricityAmount: number;
  totalExpense: number;
  autoMasterRentAmount: number;
  maintenanceTotal: number;
  manualExpenseTotal: number;
  netProfit: number;
  expenseByShareholderKey: Record<ShareholderExpenseKey, number>;
  /** Extra income NOT already counted in paid room invoices baseRevenue */
  extraIncomeForShareholders: number;
  rowCount: number;
}

export function getBuildingMonthCashflowSummary(
  expenses: Expense[],
  building: Building,
  invoices: RoomInvoice[],
  monthKey: string
): BuildingMonthCashflowSummary {
  const autoElectricity = computeBuildingElectricityAuto(building, invoices, monthKey);
  const autoMasterRent = computeBuildingMasterRentAuto(building, expenses, monthKey);
  const bldMonthExpenses = expenses.filter(
    (e) => e.buildingId === building.id && getLedgerMonthKey(e) === monthKey
  );

  const manualIncomeRows: Expense[] = [];
  const manualExpenseRows: Expense[] = [];
  const maintenanceByKey = new Map<string, Expense>();

  for (const exp of bldMonthExpenses) {
    const src = getLedgerSourceType(exp);
    // Always ignore stored electricity_auto & master_rent_auto docs here and use the single
    // canonical computed row so there is NEVER a duplicate or stale amount.
    if (src === 'electricity_auto' || exp.id === autoElectricity.docId) {
      continue;
    }
    if (src === 'master_rent_auto' || exp.id === autoMasterRent.docId) {
      continue;
    }

    const type = getLedgerEntryType(exp);
    if (type === 'income') {
      manualIncomeRows.push(exp);
      continue;
    }

    if (src === 'maintenance') {
      const dedupeKey = exp.maintenanceId || exp.sourceReportId || exp.id;
      const existing = maintenanceByKey.get(dedupeKey);
      if (!existing || exp.amount > 0) {
        maintenanceByKey.set(dedupeKey, exp);
      }
      continue;
    }

    manualExpenseRows.push(exp);
  }

  const maintenanceAutoRows = Array.from(maintenanceByKey.values());

  const sortByDateDesc = (a: Expense, b: Expense) =>
    (b.expenseDate || '').localeCompare(a.expenseDate || '') ||
    (b.id || '').localeCompare(a.id || '');

  manualIncomeRows.sort(sortByDateDesc);
  maintenanceAutoRows.sort(sortByDateDesc);
  manualExpenseRows.sort(sortByDateDesc);

  const manualIncomeTotal = manualIncomeRows.reduce(
    (sum, r) => sum + Math.max(0, Math.round(Number(r.amount) || 0)),
    0
  );
  const autoElectricityAmount = autoElectricity.amount;
  const totalIncome = autoElectricityAmount + manualIncomeTotal;

  const autoMasterRentAmount = autoMasterRent.effectiveAmount;
  const maintenanceTotal = maintenanceAutoRows.reduce(
    (sum, r) => sum + Math.max(0, Math.round(Number(r.amount) || 0)),
    0
  );
  const manualExpenseTotal = manualExpenseRows.reduce(
    (sum, r) => sum + Math.max(0, Math.round(Number(r.amount) || 0)),
    0
  );
  const totalExpense = autoMasterRentAmount + maintenanceTotal + manualExpenseTotal;

  const expenseByShareholderKey: Record<ShareholderExpenseKey, number> =
    createEmptyShareholderExpenses();

  expenseByShareholderKey.rent += autoMasterRentAmount;
  for (const r of maintenanceAutoRows) {
    expenseByShareholderKey.maintenance += Math.max(0, Math.round(Number(r.amount) || 0));
  }
  for (const r of manualExpenseRows) {
    const key = mapExpenseCategoryToShareholderKey(r.category);
    expenseByShareholderKey[key] += Math.max(0, Math.round(Number(r.amount) || 0));
  }

  const allRows: Expense[] = [
    ...(autoElectricity.entry ? [autoElectricity.entry] : []),
    ...manualIncomeRows,
    ...(autoMasterRent.entry ? [autoMasterRent.entry] : []),
    ...maintenanceAutoRows,
    ...manualExpenseRows,
  ];

  // For ShareholdersPage: baseRevenue already contains paid invoices' elecCost,
  // so only add the delta electricity income (e.g. unpaid/closed readings) + manual Thu entries.
  const extraElecIncome = Math.max(
    0,
    autoElectricityAmount - autoElectricity.paidElecInInvoices
  );
  const extraIncomeForShareholders = manualIncomeTotal + extraElecIncome;

  return {
    buildingId: building.id,
    monthKey,
    autoElectricity,
    autoMasterRent,
    manualIncomeRows,
    maintenanceAutoRows,
    manualExpenseRows,
    allRows,
    totalIncome,
    manualIncomeTotal,
    autoElectricityAmount,
    totalExpense,
    autoMasterRentAmount,
    maintenanceTotal,
    manualExpenseTotal,
    netProfit: totalIncome - totalExpense,
    expenseByShareholderKey,
    extraIncomeForShareholders,
    rowCount: allRows.length,
  };
}

export function getAllCashflowMonthKeys(
  expenses: Expense[],
  invoices: RoomInvoice[],
  reports: ShareholderMonthlyReport[] = [],
  buildingId?: string
): string[] {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const set = new Set<string>([currentMonth]);

  for (const exp of expenses) {
    if (buildingId && buildingId !== 'all' && exp.buildingId !== buildingId) continue;
    const mk = getLedgerMonthKey(exp);
    if (/^\d{4}-\d{2}$/.test(mk)) set.add(mk);
  }
  for (const inv of invoices) {
    if (buildingId && buildingId !== 'all' && inv.buildingId !== buildingId) continue;
    if (/^\d{4}-\d{2}$/.test(inv.monthKey)) set.add(inv.monthKey);
  }
  for (const rep of reports) {
    if (buildingId && buildingId !== 'all' && rep.buildingId !== buildingId) continue;
    if (/^\d{4}-\d{2}$/.test(rep.monthKey)) set.add(rep.monthKey);
  }

  return Array.from(set).sort();
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  const y = Number(match[1]);
  const m = Number(match[2]) - 1 + deltaMonths;
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthKeyVi(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  return `Tháng ${match[2]}/${match[1]}`;
}
