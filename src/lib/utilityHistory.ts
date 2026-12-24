import {
  Building,
  DEFAULT_MIN_REPORT_MONTH,
  Room,
  RoomHistoryRecord,
  RoomInvoice,
  RoomPaymentStatus,
  RoomWaterBillingMode,
  WaterMode,
  normalizeRoomWaterBillingMode,
} from '../types';

export interface BuildingPeriodHistoryRow {
  monthKey: string;
  label: string;
  closedCount: number;
  totalRooms: number;
  totalExpected: number;
  totalCollected: number;
  paidCount: number;
  unpaidCount: number;
  isFullyPaid: boolean;
  hasRecordedDocs: boolean;
}

export interface RoomPeriodHistoryRow {
  monthKey: string;
  label: string;
  elecOld: number;
  elecNew: number;
  elecUsed: number;
  waterOld: number;
  waterNew: number;
  waterUsed: number;
  waterMode: WaterMode;
  waterBillingMode: RoomWaterBillingMode;
  totalAmount: number;
  recordedAt: string;
  paymentStatus: RoomPaymentStatus;
}

export interface BuildingRoomPeriodHistoryRow extends RoomPeriodHistoryRow {
  id: string;
  buildingId: string;
  buildingName: string;
  roomId: string;
  roomCode: string;
  tenantName: string;
  note: string;
  floor: number;
}

export function isValidMonthKey(raw?: string | null): raw is string {
  return Boolean(raw && /^\d{4}-\d{2}$/.test(raw));
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  if (!isValidMonthKey(monthKey)) return DEFAULT_MIN_REPORT_MONTH;
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return DEFAULT_MIN_REPORT_MONTH;
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function getEffectiveCurrentBillingMonth(): string {
  const now = new Date();
  const currentIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return currentIso < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : currentIso;
}

export function formatPeriodTMMYYYY(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey || '—';
  const [y, m] = monthKey.split('-');
  return `T${m}/${y}`;
}

function normalizePaymentStatus(
  status?: RoomPaymentStatus,
  isPaid?: boolean
): RoomPaymentStatus {
  if (isPaid || status === 'paid') return 'paid';
  if (status === 'debt') return 'debt';
  return 'upcoming';
}

export function buildBuildingUtilityPeriodHistory(params: {
  building: Building;
  rooms: Room[];
  invoices: RoomInvoice[];
  roomHistories: RoomHistoryRecord[];
  activeMonthKey?: string;
}): BuildingPeriodHistoryRow[] {
  const { building, rooms, invoices, roomHistories, activeMonthKey } = params;
  const totalRooms = rooms.length;
  const validRoomIds = new Set(rooms.map((r) => r.id));

  // Map monthKey -> roomId -> snapshot (invoice takes priority over roomHistory)
  const monthRoomMap = new Map<
    string,
    Map<string, { totalAmount: number; paidAmount: number; paymentStatus: RoomPaymentStatus }>
  >();

  const ensureMonth = (mk: string) => {
    let map = monthRoomMap.get(mk);
    if (!map) {
      map = new Map();
      monthRoomMap.set(mk, map);
    }
    return map;
  };

  // First fill from roomHistories (type === 'invoice')
  roomHistories.forEach((h) => {
    if (h.type !== 'invoice') return;
    if (h.buildingId !== building.id && !validRoomIds.has(h.roomId)) return;
    if (!isValidMonthKey(h.monthKey) || h.monthKey < DEFAULT_MIN_REPORT_MONTH) return;
    const roomMap = ensureMonth(h.monthKey);
    if (roomMap.has(h.roomId)) return;
    const status = normalizePaymentStatus(h.paymentStatus, h.paymentStatus === 'paid');
    const total = Math.max(0, Number(h.totalAmount) || 0);
    roomMap.set(h.roomId, {
      totalAmount: total,
      paidAmount: status === 'paid' ? total : 0,
      paymentStatus: status,
    });
  });

  // Override with authoritative invoices
  invoices.forEach((inv) => {
    if (inv.buildingId !== building.id && !validRoomIds.has(inv.roomId)) return;
    if (!isValidMonthKey(inv.monthKey) || inv.monthKey < DEFAULT_MIN_REPORT_MONTH) return;
    const roomMap = ensureMonth(inv.monthKey);
    const status = normalizePaymentStatus(inv.paymentStatus, inv.isPaid);
    const total = Math.max(0, Number(inv.totalAmount) || 0);
    const paid =
      status === 'paid'
        ? Math.max(0, Number(inv.paidAmount) || total)
        : Math.max(0, Number(inv.paidAmount) || 0);
    roomMap.set(inv.roomId, {
      totalAmount: total,
      paidAmount: paid,
      paymentStatus: status,
    });
  });

  // Always include baseline/current month and currently viewed month (>= 2027-01)
  const currentMonth = getEffectiveCurrentBillingMonth();
  ensureMonth(currentMonth);
  if (isValidMonthKey(activeMonthKey) && activeMonthKey >= DEFAULT_MIN_REPORT_MONTH) {
    ensureMonth(activeMonthKey);
  }

  const rows: BuildingPeriodHistoryRow[] = [];
  monthRoomMap.forEach((roomMap, monthKey) => {
    const entries = Array.from(roomMap.values());
    const closedCount = entries.length;
    const totalExpected = entries.reduce((sum, e) => sum + e.totalAmount, 0);
    const totalCollected = entries.reduce((sum, e) => sum + e.paidAmount, 0);
    const paidCount = entries.filter((e) => e.paymentStatus === 'paid').length;
    const unpaidCount = closedCount - paidCount;

    rows.push({
      monthKey,
      label: formatPeriodTMMYYYY(monthKey),
      closedCount,
      totalRooms,
      totalExpected,
      totalCollected,
      paidCount,
      unpaidCount,
      isFullyPaid: closedCount > 0 && unpaidCount === 0,
      hasRecordedDocs: closedCount > 0,
    });
  });

  rows.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  return rows;
}

export function buildRoomUtilityPeriodHistory(params: {
  roomId: string;
  invoices: RoomInvoice[];
  roomHistories: RoomHistoryRecord[];
}): RoomPeriodHistoryRow[] {
  const { roomId, invoices, roomHistories } = params;
  const byMonth = new Map<string, RoomPeriodHistoryRow>();

  // First fill from roomHistories (type === 'invoice')
  roomHistories.forEach((h) => {
    if (h.roomId !== roomId || h.type !== 'invoice') return;
    if (!isValidMonthKey(h.monthKey) || h.monthKey < DEFAULT_MIN_REPORT_MONTH) return;
    if (byMonth.has(h.monthKey)) return;
    const elecOld = Math.max(0, Number(h.elecOld) || 0);
    const elecNew = Math.max(0, Number(h.elecNew) || 0);
    const waterOld = Math.max(0, Number(h.waterOld) || 0);
    const waterNew = Math.max(0, Number(h.waterNew) || 0);
    const waterBillingMode = normalizeRoomWaterBillingMode(
      h.waterBillingType ?? h.waterBillingMode ?? h.waterMode
    );
    byMonth.set(h.monthKey, {
      monthKey: h.monthKey,
      label: formatPeriodTMMYYYY(h.monthKey),
      elecOld,
      elecNew,
      elecUsed: Math.max(0, Number(h.elecUsed ?? elecNew - elecOld) || 0),
      waterOld,
      waterNew,
      waterUsed: Math.max(0, Number(h.waterUsed ?? waterNew - waterOld) || 0),
      waterMode: h.waterMode || 'meter',
      waterBillingMode,
      totalAmount: Math.max(0, Number(h.totalAmount) || 0),
      recordedAt: h.occurredAt || h.createdAt || h.paidAt || '',
      paymentStatus: normalizePaymentStatus(h.paymentStatus, h.paymentStatus === 'paid'),
    });
  });

  // Override with authoritative invoices
  invoices.forEach((inv) => {
    if (inv.roomId !== roomId) return;
    if (!isValidMonthKey(inv.monthKey) || inv.monthKey < DEFAULT_MIN_REPORT_MONTH) return;
    const elecOld = Math.max(0, Number(inv.elecOld) || 0);
    const elecNew = Math.max(0, Number(inv.elecNew) || 0);
    const waterOld = Math.max(0, Number(inv.waterOld) || 0);
    const waterNew = Math.max(0, Number(inv.waterNew) || 0);
    const waterBillingMode = normalizeRoomWaterBillingMode(
      inv.waterBillingType ?? inv.waterBillingMode ?? inv.waterMode
    );
    byMonth.set(inv.monthKey, {
      monthKey: inv.monthKey,
      label: formatPeriodTMMYYYY(inv.monthKey),
      elecOld,
      elecNew,
      elecUsed: Math.max(0, Number(inv.elecUsed ?? elecNew - elecOld) || 0),
      waterOld,
      waterNew,
      waterUsed: Math.max(0, Number(inv.waterUsed ?? waterNew - waterOld) || 0),
      waterMode: inv.waterMode || 'meter',
      waterBillingMode,
      totalAmount: Math.max(0, Number(inv.totalAmount) || 0),
      recordedAt: inv.updatedAt || inv.paidAt || '',
      paymentStatus: normalizePaymentStatus(inv.paymentStatus, inv.isPaid),
    });
  });

  return Array.from(byMonth.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

export function buildBuildingRoomUtilityHistoryRows(params: {
  building: Building;
  rooms: Room[];
  invoices: RoomInvoice[];
  roomHistories: RoomHistoryRecord[];
}): BuildingRoomPeriodHistoryRow[] {
  const { building, rooms, invoices, roomHistories } = params;
  return buildAllBuildingsRoomUtilityHistoryRows({
    buildings: [building],
    rooms,
    invoices: invoices.filter(
      (inv) =>
        inv.buildingId === building.id ||
        rooms.some((r) => r.id === inv.roomId)
    ),
    roomHistories: roomHistories.filter(
      (h) =>
        h.buildingId === building.id ||
        rooms.some((r) => r.id === h.roomId)
    ),
  });
}

export function buildAllBuildingsRoomUtilityHistoryRows(params: {
  buildings: Building[];
  rooms: Room[];
  invoices: RoomInvoice[];
  roomHistories: RoomHistoryRecord[];
}): BuildingRoomPeriodHistoryRow[] {
  const { buildings, rooms, invoices, roomHistories } = params;
  const buildingById = new Map<string, Building>();
  buildings.forEach((b) => buildingById.set(b.id, b));
  const roomById = new Map<string, Room>();
  rooms.forEach((r) => roomById.set(r.id, r));
  const rowMap = new Map<string, BuildingRoomPeriodHistoryRow>();

  const makeKey = (roomId: string, monthKey: string) => `${roomId}__${monthKey}`;
  const getBuildingName = (buildingId: string, rm?: Room) => {
    const resolvedId = buildingId || rm?.buildingId || '';
    const b = buildingById.get(resolvedId);
    return (b?.name || '').replace(/^Zin Home\s*[—–-]\s*/i, '').trim() || 'Tòa nhà';
  };

  // First fill from roomHistories (type === 'invoice')
  roomHistories.forEach((h) => {
    if (h.type !== 'invoice') return;
    const rm = roomById.get(h.roomId);
    const resolvedBuildingId = h.buildingId || rm?.buildingId || '';
    if (!buildingById.has(resolvedBuildingId) && !rm) return;
    if (!isValidMonthKey(h.monthKey) || h.monthKey < DEFAULT_MIN_REPORT_MONTH) return;
    const key = makeKey(h.roomId, h.monthKey);
    if (rowMap.has(key)) return;
    const elecOld = Math.max(0, Number(h.elecOld) || 0);
    const elecNew = Math.max(0, Number(h.elecNew) || 0);
    const waterOld = Math.max(0, Number(h.waterOld) || 0);
    const waterNew = Math.max(0, Number(h.waterNew) || 0);
    const waterBillingMode = normalizeRoomWaterBillingMode(
      h.waterBillingType ?? h.waterBillingMode ?? h.waterMode
    );
    rowMap.set(key, {
      id: key,
      buildingId: resolvedBuildingId,
      buildingName: getBuildingName(resolvedBuildingId, rm),
      roomId: h.roomId,
      roomCode: rm?.code || h.roomCode || h.roomId,
      tenantName: (h.tenantName || rm?.tenantName || '').trim(),
      note: (h.note || '').trim(),
      floor: rm?.floor ?? 0,
      monthKey: h.monthKey,
      label: formatPeriodTMMYYYY(h.monthKey),
      elecOld,
      elecNew,
      elecUsed: Math.max(0, Number(h.elecUsed ?? elecNew - elecOld) || 0),
      waterOld,
      waterNew,
      waterUsed: Math.max(0, Number(h.waterUsed ?? waterNew - waterOld) || 0),
      waterMode: h.waterMode || 'meter',
      waterBillingMode,
      totalAmount: Math.max(0, Number(h.totalAmount) || 0),
      recordedAt: h.occurredAt || h.createdAt || h.paidAt || '',
      paymentStatus: normalizePaymentStatus(h.paymentStatus, h.paymentStatus === 'paid'),
    });
  });

  // Override with authoritative invoices
  invoices.forEach((inv) => {
    const rm = roomById.get(inv.roomId);
    const resolvedBuildingId = inv.buildingId || rm?.buildingId || '';
    if (!buildingById.has(resolvedBuildingId) && !rm) return;
    if (!isValidMonthKey(inv.monthKey) || inv.monthKey < DEFAULT_MIN_REPORT_MONTH) return;
    const key = makeKey(inv.roomId, inv.monthKey);
    const elecOld = Math.max(0, Number(inv.elecOld) || 0);
    const elecNew = Math.max(0, Number(inv.elecNew) || 0);
    const waterOld = Math.max(0, Number(inv.waterOld) || 0);
    const waterNew = Math.max(0, Number(inv.waterNew) || 0);
    const waterBillingMode = normalizeRoomWaterBillingMode(
      inv.waterBillingType ?? inv.waterBillingMode ?? inv.waterMode
    );
    rowMap.set(key, {
      id: key,
      buildingId: resolvedBuildingId,
      buildingName: getBuildingName(resolvedBuildingId, rm),
      roomId: inv.roomId,
      roomCode: rm?.code || inv.roomCode || inv.roomId,
      tenantName: (inv.tenantName || rm?.tenantName || '').trim(),
      note: (inv.note || '').trim(),
      floor: rm?.floor ?? 0,
      monthKey: inv.monthKey,
      label: formatPeriodTMMYYYY(inv.monthKey),
      elecOld,
      elecNew,
      elecUsed: Math.max(0, Number(inv.elecUsed ?? elecNew - elecOld) || 0),
      waterOld,
      waterNew,
      waterUsed: Math.max(0, Number(inv.waterUsed ?? waterNew - waterOld) || 0),
      waterMode: inv.waterMode || 'meter',
      waterBillingMode,
      totalAmount: Math.max(0, Number(inv.totalAmount) || 0),
      recordedAt: inv.updatedAt || inv.paidAt || '',
      paymentStatus: normalizePaymentStatus(inv.paymentStatus, inv.isPaid),
    });
  });

  return Array.from(rowMap.values()).sort((a, b) => {
    const monthCmp = b.monthKey.localeCompare(a.monthKey);
    if (monthCmp !== 0) return monthCmp;
    const bldgCmp = a.buildingName.localeCompare(b.buildingName, 'vi', { numeric: true });
    if (bldgCmp !== 0) return bldgCmp;
    return a.roomCode.localeCompare(b.roomCode, 'vi', { numeric: true });
  });
}

export function hasBuildingRecordedMonth(
  buildingId: string,
  monthKey: string,
  invoices: RoomInvoice[],
  roomHistories: RoomHistoryRecord[]
): boolean {
  if (!isValidMonthKey(monthKey)) return false;
  if (invoices.some((i) => i.buildingId === buildingId && i.monthKey === monthKey)) {
    return true;
  }
  return roomHistories.some(
    (h) => h.buildingId === buildingId && h.type === 'invoice' && h.monthKey === monthKey
  );
}
