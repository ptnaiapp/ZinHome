import {
  Building,
  CashflowEntryType,
  Expense,
  ExpenseCategory,
  ExpenseSourceType,
  Room,
  RoomInvoice,
  ShareholderExpenseKey,
  ShareholderMonthlyReport,
  buildElectricityBillExpenseId,
  buildElectricityIncomeId,
  buildMasterRentExpenseId,
  buildParkingFeeIncomeId,
  buildPropertyManagementExpenseId,
  buildRoomRentIncomeId,
  buildServiceFeeIncomeId,
  buildWaterFeeIncomeId,
  DEFAULT_MIN_REPORT_MONTH,
  createEmptyShareholderExpenses,
  formatVND,
  getBuildingEffectiveFromMonth,
  getBuildingPeriodLockStatus,
  getEffectiveOccupants,
  getEffectiveVehicleCount,
  isBuildingArchived,
  resolveEffectiveRoomRent,
  resolveRentForMonth,
  resolveRoomWaterConfig,
} from '../types';

export function isRoomOccupiedForBilling(room: Room): boolean {
  return room.status === 'occupied' || room.status === 'expiring';
}

export function isAutoIncomeSourceType(
  src: ExpenseSourceType
): src is
  | 'room_rent_auto'
  | 'electricity_auto'
  | 'service_fee_auto'
  | 'parking_fee_auto'
  | 'water_fee_auto' {
  return (
    src === 'room_rent_auto' ||
    src === 'electricity_auto' ||
    src === 'service_fee_auto' ||
    src === 'parking_fee_auto' ||
    src === 'water_fee_auto'
  );
}

export function isEndOfMonthManualSourceType(
  src: ExpenseSourceType
): src is 'electricity_bill_manual' | 'property_management_fee_manual' {
  return (
    src === 'electricity_bill_manual' ||
    src === 'property_management_fee_manual'
  );
}

export function getLedgerEntryType(exp: Expense): CashflowEntryType {
  if (
    exp.sourceType === 'master_rent_auto' ||
    exp.id.startsWith('exp_rent_') ||
    exp.sourceType === 'electricity_bill_manual' ||
    exp.id.startsWith('exp_ebill_') ||
    exp.sourceType === 'property_management_fee_manual' ||
    exp.id.startsWith('exp_mgmt_')
  ) {
    return 'expense';
  }
  if (
    exp.entryType === 'income' ||
    exp.sourceType === 'room_rent_auto' ||
    exp.id.startsWith('inc_rrent_') ||
    exp.sourceType === 'electricity_auto' ||
    exp.id.startsWith('inc_elec_') ||
    exp.sourceType === 'service_fee_auto' ||
    exp.id.startsWith('inc_svc_') ||
    exp.sourceType === 'parking_fee_auto' ||
    exp.id.startsWith('inc_pkg_') ||
    exp.sourceType === 'water_fee_auto' ||
    exp.id.startsWith('inc_wtr_')
  ) {
    return 'income';
  }
  return 'expense';
}

export function getLedgerSourceType(exp: Expense): ExpenseSourceType {
  if (exp.sourceType === 'room_rent_auto' || exp.id.startsWith('inc_rrent_')) {
    return 'room_rent_auto';
  }
  if (exp.sourceType === 'electricity_auto' || exp.id.startsWith('inc_elec_')) {
    return 'electricity_auto';
  }
  if (exp.sourceType === 'service_fee_auto' || exp.id.startsWith('inc_svc_')) {
    return 'service_fee_auto';
  }
  if (exp.sourceType === 'parking_fee_auto' || exp.id.startsWith('inc_pkg_')) {
    return 'parking_fee_auto';
  }
  if (exp.sourceType === 'water_fee_auto' || exp.id.startsWith('inc_wtr_')) {
    return 'water_fee_auto';
  }
  if (exp.sourceType === 'master_rent_auto' || exp.id.startsWith('exp_rent_')) {
    return 'master_rent_auto';
  }
  if (exp.sourceType === 'electricity_bill_manual' || exp.id.startsWith('exp_ebill_')) {
    return 'electricity_bill_manual';
  }
  if (exp.sourceType === 'property_management_fee_manual' || exp.id.startsWith('exp_mgmt_')) {
    return 'property_management_fee_manual';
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

function matchesDocForMonth(
  exp: Expense,
  buildingId: string,
  docId: string,
  sourceType: ExpenseSourceType,
  monthKey: string
): boolean {
  if (exp.buildingId !== buildingId) return false;
  const eMk = getLedgerMonthKey(exp);
  if (exp.id === docId) {
    return !eMk || eMk === monthKey;
  }
  return getLedgerSourceType(exp) === sourceType && eMk === monthKey;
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
  /** Original formula amount (kWh × rate) */
  autoAmount: number;
  /** Effective amount (overridden if overrideElectricity === true, otherwise autoAmount) */
  amount: number;
  isOverridden: boolean;
  note: string;
  paidElecInInvoices: number;
  invoiceCount: number;
  entry: Expense | null;
}

export function computeBuildingElectricityAuto(
  building: Building,
  invoices: RoomInvoice[],
  monthKey: string,
  expenses?: Expense[]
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
  const autoAmount = Math.round(roundedKwh * elecRate);
  const autoNote =
    roundedKwh > 0 && elecRate > 0
      ? `Tổng ${roundedKwh.toLocaleString('vi-VN')} kWh × ${elecRate.toLocaleString('vi-VN')} đ/kWh`
      : '';

  const matchingDocs = (expenses || []).filter((e) =>
    matchesDocForMonth(e, building.id, docId, 'electricity_auto', monthKey)
  );
  const overriddenDoc = matchingDocs.find((e) => Boolean(e.overrideElectricity));

  if (overriddenDoc) {
    const overrideAmount = Math.max(0, Math.round(Number(overriddenDoc.amount) || 0));
    const overrideNote =
      overriddenDoc.note !== undefined && overriddenDoc.note.trim() !== ''
        ? overriddenDoc.note.trim()
        : autoNote || 'Đã điều chỉnh riêng tháng này';
    const entry: Expense = {
      ...overriddenDoc,
      id: docId,
      ownerId: building.ownerId || overriddenDoc.ownerId || '',
      buildingId: building.id,
      title: 'Thu tiền điện',
      category: 'electricity_water',
      amount: overrideAmount,
      expenseDate:
        overriddenDoc.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(overriddenDoc.expenseDate)
          ? overriddenDoc.expenseDate
          : `${monthKey}-01`,
      monthKey,
      entryType: 'income',
      sourceType: 'electricity_auto',
      overrideElectricity: true,
      autoOriginalAmount: autoAmount,
      note: overrideNote,
    };
    return {
      docId,
      totalKwh: roundedKwh,
      elecRate,
      autoAmount,
      amount: overrideAmount,
      isOverridden: true,
      note: overrideNote,
      paidElecInInvoices,
      invoiceCount,
      entry,
    };
  }

  const entry: Expense | null =
    autoAmount > 0
      ? {
          id: docId,
          ownerId: building.ownerId || '',
          buildingId: building.id,
          title: 'Thu tiền điện',
          category: 'electricity_water',
          amount: autoAmount,
          expenseDate: `${monthKey}-01`,
          monthKey,
          entryType: 'income',
          sourceType: 'electricity_auto',
          overrideElectricity: false,
          autoOriginalAmount: autoAmount,
          note: autoNote,
        }
      : null;

  return {
    docId,
    totalKwh: roundedKwh,
    elecRate,
    autoAmount,
    amount: autoAmount,
    isOverridden: false,
    note: autoNote,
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
  const matchingDocs = expenses.filter((e) =>
    matchesDocForMonth(e, building.id, docId, 'master_rent_auto', monthKey)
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
      title: 'Phí thuê mặt bằng',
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
      title: 'Phí thuê mặt bằng',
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

  // Always show a default Phí thuê mặt bằng row at 0 đ for active buildings
  // when no rent cycle matches the selected month so users can immediately see and edit it.
  if (!isBuildingArchived(building) && /^\d{4}-\d{2}$/.test(monthKey)) {
    const entry: Expense = {
      id: docId,
      ownerId: building.ownerId || storedDoc?.ownerId || '',
      buildingId: building.id,
      title: 'Phí thuê mặt bằng',
      category: 'master_rent',
      amount: 0,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'expense',
      sourceType: 'master_rent_auto',
      overrideRent: false,
      rentCycleLabel: '',
      note: 'Chưa có chu kỳ áp dụng — bấm sửa để nhập',
    };
    return {
      docId,
      resolvedRent: 0,
      effectiveAmount: 0,
      cycleLabel: '',
      isOverridden: false,
      isFallbackLegacy: false,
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

export interface BuildingAutoIncomeInfo {
  docId: string;
  sourceType: 'room_rent_auto' | 'service_fee_auto' | 'parking_fee_auto' | 'water_fee_auto';
  title: string;
  autoAmount: number;
  amount: number;
  isOverridden: boolean;
  note: string;
  paidInInvoices: number;
  entry: Expense | null;
}

export interface BuildingRoomRentAutoInfo extends BuildingAutoIncomeInfo {
  sourceType: 'room_rent_auto';
  activeRoomsCount: number;
  promoRoomsCount: number;
  promoRoomCodes: string[];
  originalTotal: number;
  totalDiscount: number;
}

export interface BuildingServiceFeeAutoInfo extends BuildingAutoIncomeInfo {
  sourceType: 'service_fee_auto';
  unitFee: number;
  occupiedRoomsCount: number;
}

export interface BuildingParkingFeeAutoInfo extends BuildingAutoIncomeInfo {
  sourceType: 'parking_fee_auto';
  unitFee: number;
  occupiedRoomsCount: number;
  totalVehicles: number;
  freeVehiclesPerRoom: number;
  freeRoomsCount: number;
  chargeableVehicles: number;
}

export interface BuildingWaterFeeAutoInfo extends BuildingAutoIncomeInfo {
  sourceType: 'water_fee_auto';
  flatResidents: number;
  flatPersonTotal: number;
  flatRoomsCount: number;
  flatRoomTotal: number;
  totalWaterM3: number;
  meterWaterTotal: number;
}

function getOccupiedBuildingRooms(building: Building, rooms: Room[]): Room[] {
  return rooms
    .filter((r) => r.buildingId === building.id && isRoomOccupiedForBilling(r))
    .sort((a, b) => (a.code || '').localeCompare(b.code || '', 'vi', { numeric: true }));
}

function getCurrentMonthKeyLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function computeBuildingRoomRentAuto(
  building: Building,
  rooms: Room[],
  invoices: RoomInvoice[],
  monthKey: string,
  expenses?: Expense[]
): BuildingRoomRentAutoInfo {
  const docId = buildRoomRentIncomeId(building.id, monthKey);
  const occupiedRooms = getOccupiedBuildingRooms(building, rooms);
  const bldInvoices = invoices.filter(
    (inv) => inv.buildingId === building.id && inv.monthKey === monthKey
  );
  const invoicedRoomIds = new Set<string>();
  const processedRoomIds = new Set<string>();

  let paidInInvoices = 0;
  for (const inv of bldInvoices) {
    invoicedRoomIds.add(inv.roomId);
    const isPaid =
      inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (isPaid) {
      paidInInvoices += Math.max(0, Math.round(Number(inv.rentPrice) || 0));
    }
  }

  let autoAmount = 0;
  let originalTotal = 0;
  let activeRoomsCount = 0;
  let promoRoomsCount = 0;
  const promoRoomCodes: string[] = [];
  const isCurrentMonth = monthKey === getCurrentMonthKeyLocal();

  for (const room of occupiedRooms) {
    processedRoomIds.add(room.id);
    const rentInfo = resolveEffectiveRoomRent(room, monthKey);
    activeRoomsCount += 1;
    autoAmount += rentInfo.effectiveRent;
    originalTotal += rentInfo.originalRent;
    if (rentInfo.isPromoActive) {
      promoRoomsCount += 1;
      if (room.code) promoRoomCodes.push(room.code);
    }

    // Match ShareholdersPage direct-paid current-month fallback (rooms marked paid without invoice yet)
    if (
      isCurrentMonth &&
      !invoicedRoomIds.has(room.id) &&
      (room.isPaidThisMonth || room.paymentStatus === 'paid')
    ) {
      paidInInvoices += rentInfo.effectiveRent;
    }
  }

  // Include invoices from rooms that checked out after being billed in this month
  for (const inv of bldInvoices) {
    if (processedRoomIds.has(inv.roomId)) continue;
    const invRent = Math.max(0, Math.round(Number(inv.rentPrice) || 0));
    if (invRent <= 0) continue;
    const invOrig = Math.max(
      invRent,
      Math.round(Number(inv.originalRentPrice ?? inv.rentPrice) || 0)
    );
    activeRoomsCount += 1;
    autoAmount += invRent;
    originalTotal += invOrig;
    if (inv.isPromoApplied || invOrig > invRent) {
      promoRoomsCount += 1;
      if (inv.roomCode) promoRoomCodes.push(inv.roomCode);
    }
  }

  const totalDiscount = Math.max(0, originalTotal - autoAmount);
  const promoPreview =
    promoRoomCodes.length > 0
      ? promoRoomCodes.length <= 3
        ? `: ${promoRoomCodes.join(', ')}`
        : `: ${promoRoomCodes.slice(0, 3).join(', ')}...`
      : '';
  const autoNote =
    activeRoomsCount === 0
      ? 'Chưa có phòng đang ở / có HĐ hiệu lực trong kỳ'
      : promoRoomsCount > 0
        ? `${activeRoomsCount} phòng (${promoRoomsCount} phòng giảm giá${promoPreview}${
            totalDiscount > 0 ? ` · giảm ${formatVND(totalDiscount)}` : ''
          })`
        : `${activeRoomsCount} phòng đang ở · theo giá thuê gốc`;

  const matchingDocs = (expenses || []).filter((e) =>
    matchesDocForMonth(e, building.id, docId, 'room_rent_auto', monthKey)
  );
  const overriddenDoc = matchingDocs.find((e) => Boolean(e.overrideRoomRent));

  if (overriddenDoc) {
    const overrideAmount = Math.max(0, Math.round(Number(overriddenDoc.amount) || 0));
    const overrideNote =
      overriddenDoc.note !== undefined && overriddenDoc.note.trim() !== ''
        ? overriddenDoc.note.trim()
        : autoNote;
    const entry: Expense = {
      ...overriddenDoc,
      id: docId,
      ownerId: building.ownerId || overriddenDoc.ownerId || '',
      buildingId: building.id,
      title: 'Thu tiền phòng',
      category: 'rent_service',
      amount: overrideAmount,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'income',
      sourceType: 'room_rent_auto',
      overrideRoomRent: true,
      autoOriginalAmount: autoAmount,
      note: overrideNote,
    };
    return {
      docId,
      sourceType: 'room_rent_auto',
      title: 'Thu tiền phòng',
      activeRoomsCount,
      promoRoomsCount,
      promoRoomCodes,
      originalTotal,
      totalDiscount,
      autoAmount,
      amount: overrideAmount,
      isOverridden: true,
      note: overrideNote,
      paidInInvoices,
      entry,
    };
  }

  const showRow =
    autoAmount > 0 ||
    (!isBuildingArchived(building) && /^\d{4}-\d{2}$/.test(monthKey));
  const entry: Expense | null = showRow
    ? {
        id: docId,
        ownerId: building.ownerId || '',
        buildingId: building.id,
        title: 'Thu tiền phòng',
        category: 'rent_service',
        amount: autoAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'income',
        sourceType: 'room_rent_auto',
        overrideRoomRent: false,
        autoOriginalAmount: autoAmount,
        note: autoNote,
      }
    : null;

  return {
    docId,
    sourceType: 'room_rent_auto',
    title: 'Thu tiền phòng',
    activeRoomsCount,
    promoRoomsCount,
    promoRoomCodes,
    originalTotal,
    totalDiscount,
    autoAmount,
    amount: autoAmount,
    isOverridden: false,
    note: autoNote,
    paidInInvoices,
    entry,
  };
}

export function computeBuildingServiceFeeAuto(
  building: Building,
  rooms: Room[],
  invoices: RoomInvoice[],
  monthKey: string,
  expenses?: Expense[]
): BuildingServiceFeeAutoInfo {
  const docId = buildServiceFeeIncomeId(building.id, monthKey);
  const unitFee = Math.max(0, Math.round(Number(building.defaultServiceFee) || 0));
  const occupiedRooms = getOccupiedBuildingRooms(building, rooms);
  const occupiedRoomsCount = occupiedRooms.length;
  const autoAmount = Math.round(unitFee * occupiedRoomsCount);

  let paidInInvoices = 0;
  for (const inv of invoices) {
    if (inv.buildingId !== building.id || inv.monthKey !== monthKey) continue;
    const isPaid =
      inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (isPaid) {
      paidInInvoices += Math.max(0, Math.round(Number(inv.serviceFee) || 0));
    }
  }

  const autoNote =
    occupiedRoomsCount > 0 && unitFee > 0
      ? `${occupiedRoomsCount} phòng đang ở × ${formatVND(unitFee)}/phòng`
      : occupiedRoomsCount === 0
        ? 'Chưa có phòng đang ở trong tháng'
        : 'Chưa cấu hình phí dịch vụ tòa nhà';

  const matchingDocs = (expenses || []).filter((e) =>
    matchesDocForMonth(e, building.id, docId, 'service_fee_auto', monthKey)
  );
  const overriddenDoc = matchingDocs.find((e) => Boolean(e.overrideServiceFee));

  if (overriddenDoc) {
    const overrideAmount = Math.max(0, Math.round(Number(overriddenDoc.amount) || 0));
    const overrideNote =
      overriddenDoc.note !== undefined && overriddenDoc.note.trim() !== ''
        ? overriddenDoc.note.trim()
        : autoNote;
    const entry: Expense = {
      ...overriddenDoc,
      id: docId,
      ownerId: building.ownerId || overriddenDoc.ownerId || '',
      buildingId: building.id,
      title: 'Phí dịch vụ',
      category: 'rent_service',
      amount: overrideAmount,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'income',
      sourceType: 'service_fee_auto',
      overrideServiceFee: true,
      autoOriginalAmount: autoAmount,
      note: overrideNote,
    };
    return {
      docId,
      sourceType: 'service_fee_auto',
      title: 'Phí dịch vụ',
      unitFee,
      occupiedRoomsCount,
      autoAmount,
      amount: overrideAmount,
      isOverridden: true,
      note: overrideNote,
      paidInInvoices,
      entry,
    };
  }

  const showRow =
    autoAmount > 0 ||
    (!isBuildingArchived(building) && /^\d{4}-\d{2}$/.test(monthKey) && unitFee > 0);
  const entry: Expense | null = showRow
    ? {
        id: docId,
        ownerId: building.ownerId || '',
        buildingId: building.id,
        title: 'Phí dịch vụ',
        category: 'rent_service',
        amount: autoAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'income',
        sourceType: 'service_fee_auto',
        overrideServiceFee: false,
        autoOriginalAmount: autoAmount,
        note: autoNote,
      }
    : null;

  return {
    docId,
    sourceType: 'service_fee_auto',
    title: 'Phí dịch vụ',
    unitFee,
    occupiedRoomsCount,
    autoAmount,
    amount: autoAmount,
    isOverridden: false,
    note: autoNote,
    paidInInvoices,
    entry,
  };
}

export function computeBuildingParkingFeeAuto(
  building: Building,
  rooms: Room[],
  invoices: RoomInvoice[],
  monthKey: string,
  expenses?: Expense[]
): BuildingParkingFeeAutoInfo {
  const docId = buildParkingFeeIncomeId(building.id, monthKey);
  const unitFee = Math.max(
    0,
    Math.round(Number(building.vehicleFee ?? building.defaultParkingFee ?? 0) || 0)
  );
  const freeVehiclesPerRoom = Math.max(
    0,
    Math.round(Number(building.freeVehiclesPerRoom ?? 0) || 0)
  );
  const freeRoomsCount = Math.max(
    0,
    Math.round(Number(building.freeRoomsCount ?? 0) || 0)
  );
  const occupiedRooms = getOccupiedBuildingRooms(building, rooms);
  const occupiedRoomsCount = occupiedRooms.length;

  let totalVehicles = 0;
  let chargeableVehicles = 0;

  occupiedRooms.forEach((room, idx) => {
    const vCount = getEffectiveVehicleCount(room);
    totalVehicles += vCount;
    if (freeRoomsCount > 0 && idx < freeRoomsCount) {
      return;
    }
    chargeableVehicles += Math.max(0, vCount - freeVehiclesPerRoom);
  });

  const autoAmount = Math.round(chargeableVehicles * unitFee);

  let paidInInvoices = 0;
  for (const inv of invoices) {
    if (inv.buildingId !== building.id || inv.monthKey !== monthKey) continue;
    const isPaid =
      inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (isPaid) {
      paidInInvoices += Math.max(0, Math.round(Number(inv.parkingFee) || 0));
    }
  }

  const ruleParts: string[] = [];
  if (freeRoomsCount > 0) ruleParts.push(`miễn ${freeRoomsCount} phòng`);
  if (freeVehiclesPerRoom > 0) ruleParts.push(`miễn ${freeVehiclesPerRoom} xe/phòng`);
  const ruleSuffix = ruleParts.length > 0 ? ` (${ruleParts.join(', ')})` : '';
  const autoNote =
    occupiedRoomsCount === 0
      ? 'Chưa có phòng đang ở trong tháng'
      : unitFee === 0
        ? `${totalVehicles} xe · Chưa cấu hình đơn giá xe`
        : `${totalVehicles} xe${ruleSuffix} → ${chargeableVehicles} xe tính phí × ${formatVND(unitFee)}/xe`;

  const matchingDocs = (expenses || []).filter((e) =>
    matchesDocForMonth(e, building.id, docId, 'parking_fee_auto', monthKey)
  );
  const overriddenDoc = matchingDocs.find((e) => Boolean(e.overrideParkingFee));

  if (overriddenDoc) {
    const overrideAmount = Math.max(0, Math.round(Number(overriddenDoc.amount) || 0));
    const overrideNote =
      overriddenDoc.note !== undefined && overriddenDoc.note.trim() !== ''
        ? overriddenDoc.note.trim()
        : autoNote;
    const entry: Expense = {
      ...overriddenDoc,
      id: docId,
      ownerId: building.ownerId || overriddenDoc.ownerId || '',
      buildingId: building.id,
      title: 'Phí xe',
      category: 'rent_service',
      amount: overrideAmount,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'income',
      sourceType: 'parking_fee_auto',
      overrideParkingFee: true,
      autoOriginalAmount: autoAmount,
      note: overrideNote,
    };
    return {
      docId,
      sourceType: 'parking_fee_auto',
      title: 'Phí xe',
      unitFee,
      occupiedRoomsCount,
      totalVehicles,
      freeVehiclesPerRoom,
      freeRoomsCount,
      chargeableVehicles,
      autoAmount,
      amount: overrideAmount,
      isOverridden: true,
      note: overrideNote,
      paidInInvoices,
      entry,
    };
  }

  const showRow =
    autoAmount > 0 ||
    (!isBuildingArchived(building) && /^\d{4}-\d{2}$/.test(monthKey) && unitFee > 0);
  const entry: Expense | null = showRow
    ? {
        id: docId,
        ownerId: building.ownerId || '',
        buildingId: building.id,
        title: 'Phí xe',
        category: 'rent_service',
        amount: autoAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'income',
        sourceType: 'parking_fee_auto',
        overrideParkingFee: false,
        autoOriginalAmount: autoAmount,
        note: autoNote,
      }
    : null;

  return {
    docId,
    sourceType: 'parking_fee_auto',
    title: 'Phí xe',
    unitFee,
    occupiedRoomsCount,
    totalVehicles,
    freeVehiclesPerRoom,
    freeRoomsCount,
    chargeableVehicles,
    autoAmount,
    amount: autoAmount,
    isOverridden: false,
    note: autoNote,
    paidInInvoices,
    entry,
  };
}

export function computeBuildingWaterFeeAuto(
  building: Building,
  rooms: Room[],
  invoices: RoomInvoice[],
  monthKey: string,
  expenses?: Expense[]
): BuildingWaterFeeAutoInfo {
  const docId = buildWaterFeeIncomeId(building.id, monthKey);
  const occupiedRooms = getOccupiedBuildingRooms(building, rooms);
  const bldInvoices = invoices.filter(
    (inv) => inv.buildingId === building.id && inv.monthKey === monthKey
  );
  const invByRoomId = new Map<string, RoomInvoice>();
  let paidInInvoices = 0;

  for (const inv of bldInvoices) {
    invByRoomId.set(inv.roomId, inv);
    const isPaid =
      inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (isPaid) {
      paidInInvoices += Math.max(0, Math.round(Number(inv.waterCost) || 0));
    }
  }

  let flatResidents = 0;
  let flatPersonTotal = 0;
  let flatRoomsCount = 0;
  let flatRoomTotal = 0;
  let totalWaterM3 = 0;
  let meterWaterTotal = 0;
  const processedRoomIds = new Set<string>();

  const defaultPersonRate = Math.max(0, Math.round(Number(building.waterPerPersonPrice) || 0));
  const defaultRoomRate = Math.max(0, Math.round(Number(building.waterPerRoomPrice) || 0));
  const defaultMeterRate = Math.max(0, Math.round(Number(building.defaultWaterPrice) || 0));

  for (const room of occupiedRooms) {
    processedRoomIds.add(room.id);
    const inv = invByRoomId.get(room.id);
    const cfg = resolveRoomWaterConfig(room, building);
    const mode = inv?.waterMode || cfg.mode;

    if (mode === 'per_person') {
      const occ = inv
        ? Math.max(
            0,
            Number(inv.waterQuota ?? inv.occupants ?? getEffectiveOccupants(room)) || 0
          )
        : Math.max(0, Number(room.waterQuota ?? getEffectiveOccupants(room)) || 0);
      const rate =
        inv?.waterUnitPriceOverride !== undefined && inv.waterUnitPriceOverride >= 0
          ? Math.max(0, Math.round(Number(inv.waterUnitPriceOverride) || 0))
          : cfg.isCustomPrice
            ? Math.max(0, Math.round(cfg.unitPrice))
            : defaultPersonRate;
      flatResidents += occ;
      flatPersonTotal +=
        inv?.waterCostOverride !== undefined && inv.waterCostOverride !== null
          ? Math.max(0, Math.round(Number(inv.waterCostOverride) || 0))
          : Math.round(occ * rate);
    } else if (mode === 'per_room') {
      const rate = cfg.isCustomPrice
        ? Math.max(0, Math.round(cfg.unitPrice))
        : defaultRoomRate;
      flatRoomsCount += 1;
      flatRoomTotal +=
        inv?.waterCostOverride !== undefined && inv.waterCostOverride !== null
          ? Math.max(0, Math.round(Number(inv.waterCostOverride) || 0))
          : Math.round(rate);
    } else {
      const m3 = inv
        ? Math.max(
            0,
            Number(inv.waterUsed) > 0
              ? Number(inv.waterUsed)
              : (Number(inv.waterNew) || 0) - (Number(inv.waterOld) || 0)
          )
        : Math.max(0, (Number(room.waterNew) || 0) - (Number(room.waterOld) || 0));
      const rate = cfg.isCustomPrice
        ? Math.max(0, Math.round(cfg.unitPrice))
        : defaultMeterRate;
      totalWaterM3 += m3;
      meterWaterTotal +=
        inv?.waterCostOverride !== undefined && inv.waterCostOverride !== null
          ? Math.max(0, Math.round(Number(inv.waterCostOverride) || 0))
          : Math.round(m3 * rate);
    }
  }

  // Include metered invoices from rooms that checked out mid-month so no m³ usage is lost
  for (const inv of bldInvoices) {
    if (processedRoomIds.has(inv.roomId)) continue;
    const mode = inv.waterMode;
    if (mode === 'meter') {
      const m3 = Math.max(
        0,
        Number(inv.waterUsed) > 0
          ? Number(inv.waterUsed)
          : (Number(inv.waterNew) || 0) - (Number(inv.waterOld) || 0)
      );
      if (m3 > 0 || (Number(inv.waterCost) || 0) > 0) {
        totalWaterM3 += m3;
        meterWaterTotal +=
          inv.waterCostOverride !== undefined && inv.waterCostOverride !== null
            ? Math.max(0, Math.round(Number(inv.waterCostOverride) || 0))
            : Math.max(0, Math.round(Number(inv.waterCost) || m3 * defaultMeterRate));
      }
    } else if (mode === 'per_person') {
      const occ = Math.max(0, Number(inv.waterQuota ?? inv.occupants) || 0);
      if (occ > 0 || (Number(inv.waterCost) || 0) > 0) {
        flatResidents += occ;
        flatPersonTotal +=
          inv.waterCostOverride !== undefined && inv.waterCostOverride !== null
            ? Math.max(0, Math.round(Number(inv.waterCostOverride) || 0))
            : Math.max(0, Math.round(Number(inv.waterCost) || occ * defaultPersonRate));
      }
    } else if (mode === 'per_room' && (Number(inv.waterCost) || 0) > 0) {
      flatRoomsCount += 1;
      flatRoomTotal +=
        inv.waterCostOverride !== undefined && inv.waterCostOverride !== null
          ? Math.max(0, Math.round(Number(inv.waterCostOverride) || 0))
          : Math.max(0, Math.round(Number(inv.waterCost) || defaultRoomRate));
    }
  }

  const roundedM3 = Math.round(totalWaterM3 * 100) / 100;
  const autoAmount = Math.round(flatPersonTotal + flatRoomTotal + meterWaterTotal);

  const formulaParts: string[] = [];
  if (flatResidents > 0) {
    formulaParts.push(
      `${flatResidents} người × ${formatVND(defaultPersonRate)}`
    );
  }
  if (flatRoomsCount > 0) {
    formulaParts.push(`${flatRoomsCount} phòng khoán (${formatVND(flatRoomTotal)})`);
  }
  if (roundedM3 > 0) {
    formulaParts.push(
      `${roundedM3.toLocaleString('vi-VN')} m³ × ${formatVND(defaultMeterRate)}`
    );
  }
  const autoNote =
    formulaParts.length > 0
      ? formulaParts.join(' + ')
      : occupiedRooms.length === 0
        ? 'Chưa có phòng đang ở trong tháng'
        : 'Chưa có chỉ số nước hoặc định mức nước khoán';

  const matchingDocs = (expenses || []).filter((e) =>
    matchesDocForMonth(e, building.id, docId, 'water_fee_auto', monthKey)
  );
  const overriddenDoc = matchingDocs.find((e) => Boolean(e.overrideWaterFee));

  if (overriddenDoc) {
    const overrideAmount = Math.max(0, Math.round(Number(overriddenDoc.amount) || 0));
    const overrideNote =
      overriddenDoc.note !== undefined && overriddenDoc.note.trim() !== ''
        ? overriddenDoc.note.trim()
        : autoNote;
    const entry: Expense = {
      ...overriddenDoc,
      id: docId,
      ownerId: building.ownerId || overriddenDoc.ownerId || '',
      buildingId: building.id,
      title: 'Thu tiền nước',
      category: 'electricity_water',
      amount: overrideAmount,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'income',
      sourceType: 'water_fee_auto',
      overrideWaterFee: true,
      autoOriginalAmount: autoAmount,
      note: overrideNote,
    };
    return {
      docId,
      sourceType: 'water_fee_auto',
      title: 'Thu tiền nước',
      flatResidents,
      flatPersonTotal,
      flatRoomsCount,
      flatRoomTotal,
      totalWaterM3: roundedM3,
      meterWaterTotal,
      autoAmount,
      amount: overrideAmount,
      isOverridden: true,
      note: overrideNote,
      paidInInvoices,
      entry,
    };
  }

  const hasWaterPricing =
    defaultPersonRate > 0 || defaultRoomRate > 0 || defaultMeterRate > 0;
  const showRow =
    autoAmount > 0 ||
    (!isBuildingArchived(building) && /^\d{4}-\d{2}$/.test(monthKey) && hasWaterPricing);
  const entry: Expense | null = showRow
    ? {
        id: docId,
        ownerId: building.ownerId || '',
        buildingId: building.id,
        title: 'Thu tiền nước',
        category: 'electricity_water',
        amount: autoAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'income',
        sourceType: 'water_fee_auto',
        overrideWaterFee: false,
        autoOriginalAmount: autoAmount,
        note: autoNote,
      }
    : null;

  return {
    docId,
    sourceType: 'water_fee_auto',
    title: 'Thu tiền nước',
    flatResidents,
    flatPersonTotal,
    flatRoomsCount,
    flatRoomTotal,
    totalWaterM3: roundedM3,
    meterWaterTotal,
    autoAmount,
    amount: autoAmount,
    isOverridden: false,
    note: autoNote,
    paidInInvoices,
    entry,
  };
}

export function computeEndOfMonthExpenseRow(
  building: Building,
  expenses: Expense[],
  monthKey: string,
  sourceType: 'electricity_bill_manual' | 'property_management_fee_manual'
): { docId: string; amount: number; isSaved: boolean; entry: Expense | null } {
  const isElecBill = sourceType === 'electricity_bill_manual';
  const docId = isElecBill
    ? buildElectricityBillExpenseId(building.id, monthKey)
    : buildPropertyManagementExpenseId(building.id, monthKey);
  const title = isElecBill ? 'Chi điện' : 'Phí quản lý hộ';
  const category: ExpenseCategory = isElecBill ? 'electricity_water' : 'management';
  const defaultNote = isElecBill
    ? 'Tiền điện thực tế đóng cho điện lực'
    : 'Tiền công người trông coi / quản lý hộ';

  const matching = expenses.find((e) =>
    matchesDocForMonth(e, building.id, docId, sourceType, monthKey)
  );

  if (matching) {
    const amount = Math.max(0, Math.round(Number(matching.amount) || 0));
    const entry: Expense = {
      ...matching,
      id: docId,
      ownerId: building.ownerId || matching.ownerId || '',
      buildingId: building.id,
      title,
      category,
      amount,
      expenseDate:
        matching.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(matching.expenseDate)
          ? matching.expenseDate
          : `${monthKey}-01`,
      monthKey,
      entryType: 'expense',
      sourceType,
      note:
        matching.note !== undefined && matching.note.trim() !== ''
          ? matching.note.trim()
          : defaultNote,
    };
    return { docId, amount, isSaved: true, entry };
  }

  if (!isBuildingArchived(building) && /^\d{4}-\d{2}$/.test(monthKey)) {
    const entry: Expense = {
      id: docId,
      ownerId: building.ownerId || '',
      buildingId: building.id,
      title,
      category,
      amount: 0,
      expenseDate: `${monthKey}-01`,
      monthKey,
      entryType: 'expense',
      sourceType,
      note: defaultNote,
    };
    return { docId, amount: 0, isSaved: false, entry };
  }

  return { docId, amount: 0, isSaved: false, entry: null };
}

export interface BuildingMonthCashflowSummary {
  buildingId: string;
  monthKey: string;
  autoRoomRent: BuildingRoomRentAutoInfo;
  autoElectricity: BuildingElectricityAutoInfo;
  autoServiceFee: BuildingServiceFeeAutoInfo;
  autoParkingFee: BuildingParkingFeeAutoInfo;
  autoWaterFee: BuildingWaterFeeAutoInfo;
  autoMasterRent: BuildingMasterRentAutoInfo;
  electricityBillManual: { docId: string; amount: number; isSaved: boolean; entry: Expense | null };
  propertyManagementFeeManual: { docId: string; amount: number; isSaved: boolean; entry: Expense | null };
  manualIncomeRows: Expense[];
  maintenanceAutoRows: Expense[];
  manualExpenseRows: Expense[];
  allRows: Expense[];
  totalIncome: number;
  manualIncomeTotal: number;
  autoRoomRentAmount: number;
  autoElectricityAmount: number;
  autoServiceFeeAmount: number;
  autoParkingFeeAmount: number;
  autoWaterFeeAmount: number;
  totalExpense: number;
  autoMasterRentAmount: number;
  electricityBillAmount: number;
  propertyManagementFeeAmount: number;
  maintenanceTotal: number;
  manualExpenseTotal: number;
  netProfit: number;
  expenseByShareholderKey: Record<ShareholderExpenseKey, number>;
  /** Extra income NOT already counted in paid room invoices baseRevenue */
  extraIncomeForShareholders: number;
  /** Recorded non-rent expenses saved for this exact monthKey (excludes auto projected master rent) */
  actualNonRentExpenseTotal: number;
  /** Whether any paid invoice, manual income/expense, saved end-of-month doc, or overridden auto doc exists in this exact monthKey */
  hasRecordedActivityInMonth: boolean;
  /** Paid amounts inside room invoices for reconciliation */
  paidInInvoicesTotal: number;
  /** True when monthKey is strictly before the building's effectiveFromMonth */
  isBeforeEffectiveMonth: boolean;
  /** True when monthKey is a future uncreated period before unlock day (default 25th of previous month) */
  isPeriodLocked: boolean;
  /** True when today is before the period start date AND no real revenue/expense activity exists yet */
  isFutureWithoutActivity: boolean;
  isEarlyUnlocked: boolean;
  unlockDisplayVi: string;
  lockedLabel: string;
  effectiveFromMonth: string;
  periodStartIso: string;
  periodEndIso: string;
  periodLabelVi: string;
  isFirstHandoverMonth: boolean;
  rowCount: number;
}

export function getBuildingMonthCashflowSummary(
  expenses: Expense[],
  building: Building,
  invoices: RoomInvoice[],
  monthKey: string,
  rooms: Room[] = [],
  reports: ShareholderMonthlyReport[] = []
): BuildingMonthCashflowSummary {
  const effectiveFromMonth = getBuildingEffectiveFromMonth(building);
  const isValidMonthKey = /^\d{4}-\d{2}$/.test(monthKey);
  const isOverriddenExpenseDoc = (e: Expense) =>
    Boolean(
      e.overrideRent ||
        e.overrideRoomRent ||
        e.overrideElectricity ||
        e.overrideServiceFee ||
        e.overrideParkingFee ||
        e.overrideWaterFee
    );
  const hasRealRecordedDocs = isValidMonthKey
    ? expenses.some((e) => {
        if (e.buildingId !== building.id || getLedgerMonthKey(e) !== monthKey) return false;
        const src = getLedgerSourceType(e);
        if (
          src === 'master_rent_auto' ||
          src === 'room_rent_auto' ||
          src === 'electricity_auto' ||
          src === 'service_fee_auto' ||
          src === 'parking_fee_auto' ||
          src === 'water_fee_auto'
        ) {
          return isOverriddenExpenseDoc(e);
        }
        return (Math.round(Number(e.amount) || 0) > 0) || src === 'maintenance' || src === 'manual';
      }) ||
      invoices.some(
        (inv) =>
          inv.buildingId === building.id &&
          inv.monthKey === monthKey &&
          (inv.isPaid ||
            inv.paymentStatus === 'paid' ||
            Math.round(Number(inv.paidAmount) || 0) > 0 ||
            Math.round(Number(inv.totalAmount) || 0) > 0)
      ) ||
      reports.some(
        (r) =>
          r.buildingId === building.id &&
          r.monthKey === monthKey &&
          (Object.values(r.payouts || {}).some((p) => p?.status === 'paid') ||
            (Array.isArray(r.entries) && r.entries.some((ce) => (Number(ce.amount) || 0) > 0)))
      )
    : false;
  const lockStatus = getBuildingPeriodLockStatus(building, monthKey, hasRealRecordedDocs);
  if (isValidMonthKey && (lockStatus.isBeforeEffectiveMonth || lockStatus.isPeriodLocked)) {
    const reasonNote = lockStatus.isBeforeEffectiveMonth
      ? lockStatus.handoverDate
        ? `Chưa đến ngày nhận bàn giao (${lockStatus.lockedLabel})`
        : `Chưa đến kỳ thu (áp dụng từ ${formatMonthKeyVi(effectiveFromMonth)})`
      : lockStatus.lockedLabel;
    return {
      buildingId: building.id,
      monthKey,
      autoRoomRent: {
        docId: buildRoomRentIncomeId(building.id, monthKey),
        sourceType: 'room_rent_auto',
        title: 'Thu tiền phòng',
        activeRoomsCount: 0,
        promoRoomsCount: 0,
        promoRoomCodes: [],
        originalTotal: 0,
        totalDiscount: 0,
        autoAmount: 0,
        amount: 0,
        isOverridden: false,
        note: reasonNote,
        paidInInvoices: 0,
        entry: null,
      },
      autoElectricity: {
        docId: buildElectricityIncomeId(building.id, monthKey),
        totalKwh: 0,
        elecRate: 0,
        autoAmount: 0,
        amount: 0,
        isOverridden: false,
        note: '',
        paidElecInInvoices: 0,
        invoiceCount: 0,
        entry: null,
      },
      autoServiceFee: {
        docId: buildServiceFeeIncomeId(building.id, monthKey),
        sourceType: 'service_fee_auto',
        title: 'Phí dịch vụ',
        unitFee: 0,
        occupiedRoomsCount: 0,
        autoAmount: 0,
        amount: 0,
        isOverridden: false,
        note: '',
        paidInInvoices: 0,
        entry: null,
      },
      autoParkingFee: {
        docId: buildParkingFeeIncomeId(building.id, monthKey),
        sourceType: 'parking_fee_auto',
        title: 'Phí xe',
        unitFee: 0,
        occupiedRoomsCount: 0,
        totalVehicles: 0,
        freeVehiclesPerRoom: 0,
        freeRoomsCount: 0,
        chargeableVehicles: 0,
        autoAmount: 0,
        amount: 0,
        isOverridden: false,
        note: '',
        paidInInvoices: 0,
        entry: null,
      },
      autoWaterFee: {
        docId: buildWaterFeeIncomeId(building.id, monthKey),
        sourceType: 'water_fee_auto',
        title: 'Thu tiền nước',
        flatResidents: 0,
        flatPersonTotal: 0,
        flatRoomsCount: 0,
        flatRoomTotal: 0,
        totalWaterM3: 0,
        meterWaterTotal: 0,
        autoAmount: 0,
        amount: 0,
        isOverridden: false,
        note: '',
        paidInInvoices: 0,
        entry: null,
      },
      autoMasterRent: {
        docId: buildMasterRentExpenseId(building.id, monthKey),
        resolvedRent: 0,
        effectiveAmount: 0,
        cycleLabel: '',
        isOverridden: false,
        isFallbackLegacy: false,
        entry: null,
      },
      electricityBillManual: {
        docId: buildElectricityBillExpenseId(building.id, monthKey),
        amount: 0,
        isSaved: false,
        entry: null,
      },
      propertyManagementFeeManual: {
        docId: buildPropertyManagementExpenseId(building.id, monthKey),
        amount: 0,
        isSaved: false,
        entry: null,
      },
      manualIncomeRows: [],
      maintenanceAutoRows: [],
      manualExpenseRows: [],
      allRows: [],
      totalIncome: 0,
      manualIncomeTotal: 0,
      autoRoomRentAmount: 0,
      autoElectricityAmount: 0,
      autoServiceFeeAmount: 0,
      autoParkingFeeAmount: 0,
      autoWaterFeeAmount: 0,
      totalExpense: 0,
      autoMasterRentAmount: 0,
      electricityBillAmount: 0,
      propertyManagementFeeAmount: 0,
      maintenanceTotal: 0,
      manualExpenseTotal: 0,
      netProfit: 0,
      expenseByShareholderKey: createEmptyShareholderExpenses(),
      extraIncomeForShareholders: 0,
      actualNonRentExpenseTotal: 0,
      hasRecordedActivityInMonth: false,
      paidInInvoicesTotal: 0,
      isBeforeEffectiveMonth: lockStatus.isBeforeEffectiveMonth,
      isPeriodLocked: lockStatus.isPeriodLocked,
      isFutureWithoutActivity: lockStatus.isFutureUnstarted && !hasRealRecordedDocs,
      isEarlyUnlocked: lockStatus.isEarlyUnlocked,
      unlockDisplayVi: lockStatus.unlockDisplayVi,
      lockedLabel: lockStatus.lockedLabel,
      effectiveFromMonth,
      periodStartIso: lockStatus.periodStartIso,
      periodEndIso: lockStatus.periodEndIso,
      periodLabelVi: lockStatus.periodLabelVi,
      isFirstHandoverMonth: lockStatus.isFirstHandoverMonth,
      rowCount: 0,
    };
  }

  const autoRoomRent = computeBuildingRoomRentAuto(building, rooms, invoices, monthKey, expenses);
  const autoElectricity = computeBuildingElectricityAuto(building, invoices, monthKey, expenses);
  const autoServiceFee = computeBuildingServiceFeeAuto(building, rooms, invoices, monthKey, expenses);
  const autoParkingFee = computeBuildingParkingFeeAuto(building, rooms, invoices, monthKey, expenses);
  const autoWaterFee = computeBuildingWaterFeeAuto(building, rooms, invoices, monthKey, expenses);
  const autoMasterRent = computeBuildingMasterRentAuto(building, expenses, monthKey);
  const electricityBillManual = computeEndOfMonthExpenseRow(
    building,
    expenses,
    monthKey,
    'electricity_bill_manual'
  );
  const propertyManagementFeeManual = computeEndOfMonthExpenseRow(
    building,
    expenses,
    monthKey,
    'property_management_fee_manual'
  );

  const bldMonthExpenses = expenses.filter(
    (e) => e.buildingId === building.id && getLedgerMonthKey(e) === monthKey
  );

  const manualIncomeRows: Expense[] = [];
  const manualExpenseRows: Expense[] = [];
  const maintenanceByKey = new Map<string, Expense>();

  for (const exp of bldMonthExpenses) {
    const src = getLedgerSourceType(exp);
    // Ignore stored canonical docs so there is NEVER a duplicate or stale amount
    if (
      src === 'room_rent_auto' ||
      exp.id === autoRoomRent.docId ||
      src === 'electricity_auto' ||
      exp.id === autoElectricity.docId ||
      src === 'service_fee_auto' ||
      exp.id === autoServiceFee.docId ||
      src === 'parking_fee_auto' ||
      exp.id === autoParkingFee.docId ||
      src === 'water_fee_auto' ||
      exp.id === autoWaterFee.docId ||
      src === 'master_rent_auto' ||
      exp.id === autoMasterRent.docId ||
      src === 'electricity_bill_manual' ||
      exp.id === electricityBillManual.docId ||
      src === 'property_management_fee_manual' ||
      exp.id === propertyManagementFeeManual.docId
    ) {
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
  const autoRoomRentAmount = autoRoomRent.amount;
  const autoElectricityAmount = autoElectricity.amount;
  const autoServiceFeeAmount = autoServiceFee.amount;
  const autoParkingFeeAmount = autoParkingFee.amount;
  const autoWaterFeeAmount = autoWaterFee.amount;
  const totalIncome =
    autoRoomRentAmount +
    autoElectricityAmount +
    autoServiceFeeAmount +
    autoParkingFeeAmount +
    autoWaterFeeAmount +
    manualIncomeTotal;

  const autoMasterRentAmount = autoMasterRent.effectiveAmount;
  const electricityBillAmount = electricityBillManual.amount;
  const propertyManagementFeeAmount = propertyManagementFeeManual.amount;
  const maintenanceTotal = maintenanceAutoRows.reduce(
    (sum, r) => sum + Math.max(0, Math.round(Number(r.amount) || 0)),
    0
  );
  const manualExpenseTotal = manualExpenseRows.reduce(
    (sum, r) => sum + Math.max(0, Math.round(Number(r.amount) || 0)),
    0
  );
  const totalExpense =
    autoMasterRentAmount +
    electricityBillAmount +
    propertyManagementFeeAmount +
    maintenanceTotal +
    manualExpenseTotal;

  const expenseByShareholderKey: Record<ShareholderExpenseKey, number> =
    createEmptyShareholderExpenses();

  expenseByShareholderKey.rent += autoMasterRentAmount;
  expenseByShareholderKey.electricity += electricityBillAmount;
  expenseByShareholderKey.management += propertyManagementFeeAmount;
  for (const r of maintenanceAutoRows) {
    expenseByShareholderKey.maintenance += Math.max(0, Math.round(Number(r.amount) || 0));
  }
  for (const r of manualExpenseRows) {
    const key = mapExpenseCategoryToShareholderKey(r.category);
    expenseByShareholderKey[key] += Math.max(0, Math.round(Number(r.amount) || 0));
  }

  const allRows: Expense[] = [
    ...(autoRoomRent.entry ? [autoRoomRent.entry] : []),
    ...(autoElectricity.entry ? [autoElectricity.entry] : []),
    ...(autoServiceFee.entry ? [autoServiceFee.entry] : []),
    ...(autoParkingFee.entry ? [autoParkingFee.entry] : []),
    ...(autoWaterFee.entry ? [autoWaterFee.entry] : []),
    ...manualIncomeRows,
    ...(autoMasterRent.entry ? [autoMasterRent.entry] : []),
    ...(electricityBillManual.entry ? [electricityBillManual.entry] : []),
    ...(propertyManagementFeeManual.entry ? [propertyManagementFeeManual.entry] : []),
    ...maintenanceAutoRows,
    ...manualExpenseRows,
  ];

  // For ShareholdersPage: baseRevenue already contains paid invoices' room rent + elec/service/parking/water fees,
  // so only add the delta (unpaid/room-configured difference or admin override delta) + manual Thu entries.
  const calcExtra = (info: { isOverridden: boolean; amount: number }, paidInInv: number) =>
    info.isOverridden ? info.amount - paidInInv : Math.max(0, info.amount - paidInInv);

  const extraIncomeForShareholders =
    manualIncomeTotal +
    calcExtra(autoRoomRent, autoRoomRent.paidInInvoices) +
    calcExtra(autoElectricity, autoElectricity.paidElecInInvoices) +
    calcExtra(autoServiceFee, autoServiceFee.paidInInvoices) +
    calcExtra(autoParkingFee, autoParkingFee.paidInInvoices) +
    calcExtra(autoWaterFee, autoWaterFee.paidInInvoices);

  const paidInInvoicesTotal =
    autoRoomRent.paidInInvoices +
    autoElectricity.paidElecInInvoices +
    autoServiceFee.paidInInvoices +
    autoParkingFee.paidInInvoices +
    autoWaterFee.paidInInvoices;

  const actualNonRentExpenseTotal =
    (electricityBillManual.isSaved ? electricityBillAmount : 0) +
    (propertyManagementFeeManual.isSaved ? propertyManagementFeeAmount : 0) +
    maintenanceTotal +
    manualExpenseTotal;

  const hasAnyOverriddenAuto =
    autoRoomRent.isOverridden ||
    autoElectricity.isOverridden ||
    autoServiceFee.isOverridden ||
    autoParkingFee.isOverridden ||
    autoWaterFee.isOverridden ||
    autoMasterRent.isOverridden;

  const hasRecordedActivityInMonth =
    paidInInvoicesTotal > 0 ||
    manualIncomeTotal > 0 ||
    actualNonRentExpenseTotal > 0 ||
    hasAnyOverriddenAuto;

  // Guard against fake future profit/loss when a future period is unlocked early
  // (or visited before its start date) without any real recorded revenue/expense activity.
  const isFutureWithoutActivity =
    isValidMonthKey && lockStatus.isFutureUnstarted && !hasRecordedActivityInMonth && !hasRealRecordedDocs;

  if (isFutureWithoutActivity) {
    return {
      buildingId: building.id,
      monthKey,
      autoRoomRent,
      autoElectricity,
      autoServiceFee,
      autoParkingFee,
      autoWaterFee,
      autoMasterRent: {
        ...autoMasterRent,
        effectiveAmount: 0,
        entry: autoMasterRent.entry ? { ...autoMasterRent.entry, amount: 0 } : null,
      },
      electricityBillManual,
      propertyManagementFeeManual,
      manualIncomeRows,
      maintenanceAutoRows,
      manualExpenseRows,
      allRows,
      totalIncome: 0,
      manualIncomeTotal: 0,
      autoRoomRentAmount: 0,
      autoElectricityAmount: 0,
      autoServiceFeeAmount: 0,
      autoParkingFeeAmount: 0,
      autoWaterFeeAmount: 0,
      totalExpense: 0,
      autoMasterRentAmount: 0,
      electricityBillAmount: 0,
      propertyManagementFeeAmount: 0,
      maintenanceTotal: 0,
      manualExpenseTotal: 0,
      netProfit: 0,
      expenseByShareholderKey: createEmptyShareholderExpenses(),
      extraIncomeForShareholders: 0,
      actualNonRentExpenseTotal: 0,
      hasRecordedActivityInMonth: false,
      paidInInvoicesTotal: 0,
      isBeforeEffectiveMonth: false,
      isPeriodLocked: false,
      isFutureWithoutActivity: true,
      isEarlyUnlocked: lockStatus.isEarlyUnlocked,
      unlockDisplayVi: lockStatus.unlockDisplayVi,
      lockedLabel: lockStatus.periodStartIso
        ? `Chưa tới kỳ (bắt đầu ${lockStatus.periodLabelVi.split(' – ')[0]})`
        : 'Chưa tới kỳ',
      effectiveFromMonth,
      periodStartIso: lockStatus.periodStartIso,
      periodEndIso: lockStatus.periodEndIso,
      periodLabelVi: lockStatus.periodLabelVi,
      isFirstHandoverMonth: lockStatus.isFirstHandoverMonth,
      rowCount: allRows.length,
    };
  }

  return {
    buildingId: building.id,
    monthKey,
    autoRoomRent,
    autoElectricity,
    autoServiceFee,
    autoParkingFee,
    autoWaterFee,
    autoMasterRent,
    electricityBillManual,
    propertyManagementFeeManual,
    manualIncomeRows,
    maintenanceAutoRows,
    manualExpenseRows,
    allRows,
    totalIncome,
    manualIncomeTotal,
    autoRoomRentAmount,
    autoElectricityAmount,
    autoServiceFeeAmount,
    autoParkingFeeAmount,
    autoWaterFeeAmount,
    totalExpense,
    autoMasterRentAmount,
    electricityBillAmount,
    propertyManagementFeeAmount,
    maintenanceTotal,
    manualExpenseTotal,
    netProfit: totalIncome - totalExpense,
    expenseByShareholderKey,
    extraIncomeForShareholders,
    actualNonRentExpenseTotal,
    hasRecordedActivityInMonth,
    paidInInvoicesTotal,
    isBeforeEffectiveMonth: false,
    isPeriodLocked: false,
    isFutureWithoutActivity: false,
    isEarlyUnlocked: lockStatus.isEarlyUnlocked,
    unlockDisplayVi: lockStatus.unlockDisplayVi,
    lockedLabel: '',
    effectiveFromMonth,
    periodStartIso: lockStatus.periodStartIso,
    periodEndIso: lockStatus.periodEndIso,
    periodLabelVi: lockStatus.periodLabelVi,
    isFirstHandoverMonth: lockStatus.isFirstHandoverMonth,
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
  const rawCurrent = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const defaultMonth = rawCurrent < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : rawCurrent;
  const set = new Set<string>([defaultMonth]);

  for (const exp of expenses) {
    if (buildingId && buildingId !== 'all' && exp.buildingId !== buildingId) continue;
    const mk = getLedgerMonthKey(exp);
    if (/^\d{4}-\d{2}$/.test(mk) && mk >= DEFAULT_MIN_REPORT_MONTH) set.add(mk);
  }
  for (const inv of invoices) {
    if (buildingId && buildingId !== 'all' && inv.buildingId !== buildingId) continue;
    if (/^\d{4}-\d{2}$/.test(inv.monthKey) && inv.monthKey >= DEFAULT_MIN_REPORT_MONTH) set.add(inv.monthKey);
  }
  for (const rep of reports) {
    if (buildingId && buildingId !== 'all' && rep.buildingId !== buildingId) continue;
    if (/^\d{4}-\d{2}$/.test(rep.monthKey) && rep.monthKey >= DEFAULT_MIN_REPORT_MONTH) set.add(rep.monthKey);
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
