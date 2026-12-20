import {
  ArchivedMonthlyRow,
  ArchivedShareholderSummary,
  Building,
  BuildingArchivedSummary,
  Expense,
  MaintenanceReport,
  Room,
  RoomHistoryRecord,
  RoomInvoice,
  ShareholderMonthlyReport,
  calculateRoomMonthlyTotal,
  calculateShareholderPercentage,
  getShareholderReportEntries,
  sumShareholderCashflowEntries,
} from '../types';

export interface ArchivedBuildingDetails {
  buildingId: string;
  rooms: Room[];
  invoices: RoomInvoice[];
  expenses: Expense[];
  shareholderReports: ShareholderMonthlyReport[];
  roomHistories: RoomHistoryRecord[];
  maintenanceReports: MaintenanceReport[];
  loadedAt: string;
}

function getCurrentMonthKeyLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getExpenseMonthKeyShared(exp: Expense): string {
  if (exp.monthKey && /^\d{4}-\d{2}$/.test(exp.monthKey)) return exp.monthKey;
  if (exp.expenseDate && /^\d{4}-\d{2}/.test(exp.expenseDate)) {
    return exp.expenseDate.slice(0, 7);
  }
  return '';
}

export function getBuildingLedgerMaintenanceTotalShared(
  expenses: Expense[],
  buildingId: string,
  monthKey: string
): number {
  return expenses.reduce((sum, exp) => {
    if (exp.buildingId !== buildingId) return sum;
    if (exp.category !== 'maintenance') return sum;
    if (getExpenseMonthKeyShared(exp) !== monthKey) return sum;
    return sum + Math.max(0, Math.round(Number(exp.amount) || 0));
  }, 0);
}

export interface BuildingMonthlyRevenueShared {
  totalRevenue: number;
  paidCount: number;
  totalRooms: number;
}

export function computeBuildingMonthlyRevenueShared(
  building: Building,
  allRooms: Room[],
  allInvoices: RoomInvoice[],
  monthKey: string,
  allowCurrentMonthRoomFallback = true
): BuildingMonthlyRevenueShared {
  const buildingRooms = allRooms.filter((r) => r.buildingId === building.id);
  const buildingInvoices = allInvoices.filter(
    (inv) => inv.buildingId === building.id && inv.monthKey === monthKey
  );

  const invoicedRoomIds = new Set<string>();
  let totalRevenue = 0;
  let paidCount = 0;

  for (const inv of buildingInvoices) {
    invoicedRoomIds.add(inv.roomId);
    const isPaid = inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (!isPaid) continue;
    const amount = Math.max(
      0,
      Number(inv.paidAmount) > 0
        ? Math.round(Number(inv.paidAmount))
        : Math.round(Number(inv.totalAmount) || 0)
    );
    if (amount <= 0) continue;
    totalRevenue += amount;
    paidCount += 1;
  }

  if (allowCurrentMonthRoomFallback && monthKey === getCurrentMonthKeyLocal()) {
    for (const room of buildingRooms) {
      if (invoicedRoomIds.has(room.id)) continue;
      if (!room.isPaidThisMonth && room.paymentStatus !== 'paid') continue;
      const amount = Math.max(
        0,
        Number(room.paidAmount) > 0
          ? Math.round(Number(room.paidAmount))
          : Math.round(calculateRoomMonthlyTotal(room, building).total)
      );
      if (amount <= 0) continue;
      totalRevenue += amount;
      paidCount += 1;
    }
  }

  return {
    totalRevenue,
    paidCount,
    totalRooms: buildingRooms.length,
  };
}

export function computeBuildingArchivedSummary(params: {
  building: Building;
  rooms: Room[];
  invoices: RoomInvoice[];
  expenses: Expense[];
  shareholderReports: ShareholderMonthlyReport[];
  endDate: string;
  archivedBy?: string;
  deletedTenantAccountsCount: number;
  note?: string;
}): BuildingArchivedSummary {
  const {
    building,
    rooms,
    invoices,
    expenses,
    shareholderReports,
    endDate,
    archivedBy,
    deletedTenantAccountsCount,
    note,
  } = params;

  const bId = building.id;
  const bRooms = rooms.filter((r) => r.buildingId === bId);
  const bInvoices = invoices.filter((inv) => inv.buildingId === bId);
  const bReports = shareholderReports.filter((r) => r.buildingId === bId);
  const bMaintExpenses = expenses.filter(
    (e) => e.buildingId === bId && e.category === 'maintenance'
  );

  const monthKeySet = new Set<string>();
  const endMonthKey = /^\d{4}-\d{2}/.test(endDate) ? endDate.slice(0, 7) : '';

  for (const r of bReports) {
    if (/^\d{4}-\d{2}$/.test(r.monthKey) && (!endMonthKey || r.monthKey <= endMonthKey)) {
      monthKeySet.add(r.monthKey);
    }
  }
  for (const inv of bInvoices) {
    if (/^\d{4}-\d{2}$/.test(inv.monthKey) && (!endMonthKey || inv.monthKey <= endMonthKey)) {
      monthKeySet.add(inv.monthKey);
    }
  }
  for (const exp of bMaintExpenses) {
    const mKey = getExpenseMonthKeyShared(exp);
    if (/^\d{4}-\d{2}$/.test(mKey) && (!endMonthKey || mKey <= endMonthKey)) {
      monthKeySet.add(mKey);
    }
  }

  const reportByMonth = new Map(bReports.map((r) => [r.monthKey, r]));
  const sortedMonths = Array.from(monthKeySet).sort();

  const monthlyBreakdown: ArchivedMonthlyRow[] = [];
  let totalRevenue = 0;
  let totalExpenses = 0;

  for (const mKey of sortedMonths) {
    const rep = reportByMonth.get(mKey);
    const baseRevenue = computeBuildingMonthlyRevenueShared(
      building,
      bRooms,
      bInvoices,
      mKey
    ).totalRevenue;
    const repEntries = getShareholderReportEntries(rep);
    const repSum = sumShareholderCashflowEntries(repEntries);
    const repMaint = Math.max(0, Number(repSum.expenseByCategory.maintenance) || 0);
    const ledgerMaint = getBuildingLedgerMaintenanceTotalShared(bMaintExpenses, bId, mKey);

    const mRevenue = baseRevenue + repSum.totalIncome;
    const mExpenses = repSum.totalExpense + Math.max(0, ledgerMaint - repMaint);
    const mProfit = mRevenue - mExpenses;

    if (mRevenue > 0 || mExpenses > 0 || Boolean(rep)) {
      monthlyBreakdown.push({
        monthKey: mKey,
        revenue: mRevenue,
        expenses: mExpenses,
        profit: mProfit,
      });
    }
    totalRevenue += mRevenue;
    totalExpenses += mExpenses;
  }

  const cumulativeProfit = totalRevenue - totalExpenses;
  const totalCapital = Math.max(0, Math.round(Number(building.totalCapital) || 0));
  const masterDeposit = Math.max(0, Math.round(Number(building.masterDeposit) || 0));
  const roiPercent =
    totalCapital > 0 ? Math.round((cumulativeProfit / totalCapital) * 10000) / 100 : null;

  const rawStart =
    building.leaseStart && /^\d{4}-\d{2}-\d{2}$/.test(building.leaseStart)
      ? building.leaseStart
      : monthlyBreakdown.length > 0
        ? `${monthlyBreakdown[0].monthKey}-01`
        : sortedMonths.length > 0
          ? `${sortedMonths[0]}-01`
          : endDate;

  const shareholders: ArchivedShareholderSummary[] = (building.shareholders || []).map((sh) => {
    const contributedAmount = Math.max(0, Math.round(Number(sh.contributedAmount) || 0));
    const percentage =
      totalCapital > 0
        ? calculateShareholderPercentage(contributedAmount, totalCapital)
        : Math.max(0, Math.round((Number(sh.percentage) || 0) * 100) / 100);
    const shareProfit = Math.round(cumulativeProfit * (percentage / 100));
    const shRoi =
      contributedAmount > 0
        ? Math.round((shareProfit / contributedAmount) * 10000) / 100
        : null;
    const estimatedDepositReturn = Math.round(masterDeposit * (percentage / 100));
    return {
      userId: sh.userId,
      fullName: sh.fullName || sh.username || 'Cổ đông',
      percentage,
      contributedAmount,
      shareProfit,
      roiPercent: shRoi,
      estimatedDepositReturn,
    };
  });

  return {
    startDate: rawStart,
    endDate,
    archivedAt: new Date().toISOString(),
    archivedBy: archivedBy || undefined,
    totalCapital,
    masterDeposit,
    totalRevenue,
    totalExpenses,
    cumulativeProfit,
    roiPercent,
    totalMonths: monthlyBreakdown.length,
    roomCount: bRooms.length,
    deletedTenantAccountsCount,
    shareholders,
    monthlyBreakdown,
    note: note?.trim() || undefined,
  };
}
