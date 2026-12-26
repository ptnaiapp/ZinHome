import {
  Shareholder2PaybackSchedule,
  Shareholder2PayoutRecord,
  Shareholder2ScheduleInstallment,
} from '../types';

export const DEFAULT_SH2_INSTALLMENT_COUNT = 4;
export const DEFAULT_SH2_FIRST_MONTHS = 13;
export const DEFAULT_SH2_NEXT_MONTHS = 12;

export function addMonthsToIsoDate(startIso: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startIso || '').trim());
  if (!match) return '';
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const safeAdd = Math.max(0, Math.round(Number(monthsToAdd) || 0));
  const totalMonths = y * 12 + (m - 1) + safeAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = new Date(targetYear, targetMonth, 0).getDate();
  const clampedDay = Math.min(d, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function distributeEqualPercents(count: number): number[] {
  const safeCount = Math.max(1, Math.min(12, Math.round(count) || 1));
  const base = Math.floor((100 / safeCount) * 100) / 100;
  const result = Array.from({ length: safeCount }, () => base);
  const used = round2(base * (safeCount - 1));
  result[safeCount - 1] = round2(100 - used);
  return result;
}

/**
 * Re-distribute remaining % evenly across pending installments while keeping paid ones locked.
 */
export function rebalancePendingPercents(
  installments: Shareholder2ScheduleInstallment[],
  paidIndexes: Set<number>
): Shareholder2ScheduleInstallment[] {
  const lockedSum = installments.reduce(
    (sum, inst) => (paidIndexes.has(inst.index) ? sum + (Number(inst.percent) || 0) : sum),
    0
  );
  const remainingTarget = Math.max(0, round2(100 - lockedSum));
  const pendingItems = installments.filter((inst) => !paidIndexes.has(inst.index));
  if (pendingItems.length === 0) return installments;

  const base = Math.floor((remainingTarget / pendingItems.length) * 100) / 100;
  const lastPct = round2(remainingTarget - base * (pendingItems.length - 1));
  const pendingPctMap = new Map<number, number>();
  pendingItems.forEach((inst, idx) => {
    pendingPctMap.set(inst.index, idx === pendingItems.length - 1 ? lastPct : base);
  });

  return installments.map((inst) =>
    paidIndexes.has(inst.index)
      ? inst
      : { ...inst, percent: pendingPctMap.get(inst.index) ?? inst.percent }
  );
}

export function recalculateScheduleInstallments(
  rawInstallments: Array<{ index?: number; months: number; percent: number }>,
  startDate: string,
  totalCapital: number
): Shareholder2ScheduleInstallment[] {
  const safeCapital = Math.max(0, Math.round(Number(totalCapital) || 0));
  const safeStart = /^\d{4}-\d{2}-\d{2}$/.test(String(startDate || '').trim())
    ? startDate.trim()
    : getLocalTodayIsoSafe();

  let cursorDate = safeStart;
  const totalPct = round2(
    rawInstallments.reduce((sum, item) => sum + Math.max(0, Number(item.percent) || 0), 0)
  );
  const isExact100 = Math.abs(totalPct - 100) < 0.01;
  let runningAmount = 0;

  return rawInstallments.map((item, idx) => {
    const months = Math.max(1, Math.min(120, Math.round(Number(item.months) || (idx === 0 ? DEFAULT_SH2_FIRST_MONTHS : DEFAULT_SH2_NEXT_MONTHS))));
    const percent = Math.max(0, Math.min(100, round2(Number(item.percent) || 0)));
    cursorDate = addMonthsToIsoDate(cursorDate, months);

    let principalAmount = Math.round((safeCapital * percent) / 100);
    if (isExact100 && idx === rawInstallments.length - 1) {
      principalAmount = Math.max(0, safeCapital - runningAmount);
    }
    runningAmount += principalAmount;

    return {
      index: idx + 1,
      months,
      percent,
      expectedDate: cursorDate,
      principalAmount,
    };
  });
}

function getLocalTodayIsoSafe(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function createDefaultShareholder2Schedule(
  overrides?: Partial<Shareholder2PaybackSchedule>
): Shareholder2PaybackSchedule {
  const startDate =
    overrides?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(overrides.startDate)
      ? overrides.startDate
      : getLocalTodayIsoSafe();
  const totalCapital = Math.max(0, Math.round(Number(overrides?.totalCapital) || 0));
  const monthlyInterestPct = Math.max(0, round2(Number(overrides?.monthlyInterestPct) || 0));
  const count = Math.max(
    1,
    Math.min(12, Math.round(Number(overrides?.installmentCount) || DEFAULT_SH2_INSTALLMENT_COUNT))
  );
  const equalPercents = distributeEqualPercents(count);
  const rawInstallments = Array.from({ length: count }, (_, idx) => ({
    index: idx + 1,
    months: idx === 0 ? DEFAULT_SH2_FIRST_MONTHS : DEFAULT_SH2_NEXT_MONTHS,
    percent: equalPercents[idx],
  }));
  const installments = recalculateScheduleInstallments(rawInstallments, startDate, totalCapital);
  const base: Shareholder2PaybackSchedule = {
    totalCapital,
    monthlyInterestPct,
    startDate,
    installmentCount: count,
    interestOnRemainingPrincipal: Boolean(overrides?.interestOnRemainingPrincipal),
    installments,
    payoutLedger: [],
    updatedAt: overrides?.updatedAt,
  };
  return {
    ...base,
    payoutLedger: syncShareholder2PayoutLedger(base, overrides?.payoutLedger || []),
  };
}

/**
 * Syncs principal return milestones ("Hoàn vốn") into payoutLedger:
 * - Preserves EVERY existing `paid` record verbatim (status, paidAt, amount, dueDate).
 * - Creates or updates `pending` ("Chờ chi trả") milestones for every unpaid installment 1..N.
 * - Removes obsolete `pending` principal milestones if installmentCount decreases.
 */
export function syncShareholder2PayoutLedger(
  schedule: Shareholder2PaybackSchedule,
  existingLedger: Shareholder2PayoutRecord[] = []
): Shareholder2PayoutRecord[] {
  const safeExisting = Array.isArray(existingLedger) ? existingLedger : [];
  const paidByIndex = new Map<number, Shareholder2PayoutRecord>();
  const keptOtherRecords: Shareholder2PayoutRecord[] = [];

  for (const rec of safeExisting) {
    if (!rec || typeof rec !== 'object') continue;
    if (rec.kind === 'principal' && typeof rec.installmentIndex === 'number') {
      if (rec.status === 'paid') {
        paidByIndex.set(rec.installmentIndex, rec);
      }
      continue;
    }
    // Preserve any non-principal records (e.g., interest records)
    keptOtherRecords.push(rec);
  }

  const syncedPrincipalRecords: Shareholder2PayoutRecord[] = [];
  const usedPaidIndexes = new Set<number>();

  for (const inst of schedule.installments) {
    const paidExisting = paidByIndex.get(inst.index);
    if (paidExisting) {
      usedPaidIndexes.add(inst.index);
      syncedPrincipalRecords.push(paidExisting);
    } else {
      syncedPrincipalRecords.push({
        id: `sh2_prin_${inst.index}`,
        kind: 'principal',
        installmentIndex: inst.index,
        label: `Hoàn vốn đợt ${inst.index}`,
        dueDate: inst.expectedDate,
        amount: inst.principalAmount,
        percent: inst.percent,
        months: inst.months,
        status: 'pending',
      });
    }
  }

  // Never drop an already-paid milestone even if installmentCount was reduced
  for (const [idx, rec] of paidByIndex.entries()) {
    if (!usedPaidIndexes.has(idx)) {
      syncedPrincipalRecords.push(rec);
    }
  }

  syncedPrincipalRecords.sort(
    (a, b) => (a.installmentIndex || 999) - (b.installmentIndex || 999)
  );

  return [...syncedPrincipalRecords, ...keptOtherRecords];
}

export function normalizeShareholder2Schedule(
  raw: unknown
): Shareholder2PaybackSchedule | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<Shareholder2PaybackSchedule>;
  const totalCapital = Math.max(0, Math.round(Number(obj.totalCapital) || 0));
  const monthlyInterestPct = Math.max(0, round2(Number(obj.monthlyInterestPct) || 0));
  const startDate =
    typeof obj.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.startDate.trim())
      ? obj.startDate.trim()
      : getLocalTodayIsoSafe();
  const rawList = Array.isArray(obj.installments) ? obj.installments : [];
  const rawCount = Math.max(
    1,
    Math.min(12, Math.round(Number(obj.installmentCount) || rawList.length || DEFAULT_SH2_INSTALLMENT_COUNT))
  );
  const equalFallback = distributeEqualPercents(rawCount);
  const cleanedRawList = Array.from({ length: rawCount }, (_, idx) => {
    const existing = rawList[idx];
    return {
      index: idx + 1,
      months:
        existing && Number.isFinite(Number(existing.months)) && Number(existing.months) >= 1
          ? Math.round(Number(existing.months))
          : idx === 0
            ? DEFAULT_SH2_FIRST_MONTHS
            : DEFAULT_SH2_NEXT_MONTHS,
      percent:
        existing && Number.isFinite(Number(existing.percent)) && Number(existing.percent) >= 0
          ? round2(Number(existing.percent))
          : equalFallback[idx],
    };
  });

  const existingLedger: Shareholder2PayoutRecord[] = Array.isArray(obj.payoutLedger)
    ? obj.payoutLedger
        .filter((r): r is Shareholder2PayoutRecord => Boolean(r && typeof r === 'object' && r.id))
        .map((r) => ({
          id: String(r.id),
          kind: r.kind === 'interest' ? 'interest' : 'principal',
          installmentIndex:
            typeof r.installmentIndex === 'number' && Number.isFinite(r.installmentIndex)
              ? Math.round(r.installmentIndex)
              : undefined,
          label: String(r.label || 'Hoàn vốn'),
          dueDate: typeof r.dueDate === 'string' ? r.dueDate : '',
          amount: Math.max(0, Math.round(Number(r.amount) || 0)),
          percent: typeof r.percent === 'number' ? round2(r.percent) : undefined,
          months: typeof r.months === 'number' ? Math.round(r.months) : undefined,
          status: r.status === 'paid' ? 'paid' : 'pending',
          paidAt: typeof r.paidAt === 'string' && r.paidAt ? r.paidAt : undefined,
        }))
    : [];

  const installments = recalculateScheduleInstallments(cleanedRawList, startDate, totalCapital);
  const normalized: Shareholder2PaybackSchedule = {
    totalCapital,
    monthlyInterestPct,
    startDate,
    installmentCount: rawCount,
    interestOnRemainingPrincipal: Boolean(obj.interestOnRemainingPrincipal),
    installments,
    payoutLedger: [],
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };

  return {
    ...normalized,
    payoutLedger: syncShareholder2PayoutLedger(normalized, existingLedger),
  };
}

export function getPaidInstallmentIndexes(
  schedule?: Shareholder2PaybackSchedule | null
): Set<number> {
  const set = new Set<number>();
  if (!schedule || !Array.isArray(schedule.payoutLedger)) return set;
  for (const rec of schedule.payoutLedger) {
    if (rec.kind === 'principal' && rec.status === 'paid' && typeof rec.installmentIndex === 'number') {
      set.add(rec.installmentIndex);
    }
  }
  return set;
}

export function getScheduleTotals(schedule: Shareholder2PaybackSchedule): {
  totalMonths: number;
  totalPercent: number;
  estimatedMonthlyInterest: number;
  paidCount: number;
  pendingCount: number;
} {
  const totalMonths = schedule.installments.reduce(
    (sum, inst) => sum + Math.max(0, Number(inst.months) || 0),
    0
  );
  const totalPercent = round2(
    schedule.installments.reduce((sum, inst) => sum + Math.max(0, Number(inst.percent) || 0), 0)
  );
  const estimatedMonthlyInterest = Math.round(
    (Math.max(0, schedule.totalCapital) * Math.max(0, schedule.monthlyInterestPct)) / 100
  );
  const paidIndexes = getPaidInstallmentIndexes(schedule);
  const paidCount = schedule.installments.filter((i) => paidIndexes.has(i.index)).length;
  const pendingCount = Math.max(0, schedule.installments.length - paidCount);
  return { totalMonths, totalPercent, estimatedMonthlyInterest, paidCount, pendingCount };
}
