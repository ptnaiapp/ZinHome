import { formatDateDDMMYY } from './lib/dateFormat';

export type RoomStatus = 'vacant' | 'occupied' | 'expiring' | 'maintenance';
export type RoomPaymentStatus = 'paid' | 'upcoming' | 'debt';
export type ExpenseCategory =
  | 'master_rent'
  | 'kitchen'
  | 'maintenance'
  | 'electricity_water'
  | 'management'
  | 'rent_service'
  | 'surcharge'
  | 'internet_cleaning'
  | 'other';
export type CashflowEntryType = 'income' | 'expense';
export type ExpenseSourceType =
  | 'manual'
  | 'maintenance'
  | 'room_rent_auto'
  | 'electricity_auto'
  | 'service_fee_auto'
  | 'parking_fee_auto'
  | 'water_fee_auto'
  | 'master_rent_auto'
  | 'electricity_bill_manual'
  | 'property_management_fee_manual';
export type ResidenceStatus = 'unregistered' | 'registered' | 'expiring';
export type AssetScope = 'building' | 'room';
export type AssetCondition = 'good' | 'maintenance' | 'broken';

export type NavTab =
  | 'overview'
  | 'todos'
  | 'buildings'
  | 'tenants'
  | 'rooms'
  | 'utility_closing'
  | 'room_history'
  | 'residence'
  | 'assets'
  | 'documents'
  | 'seo_portal'
  | 'cashflow_report'
  | 'shareholders'
  | 'shareholder_portal'
  | 'shareholder_projects'
  | 'shareholder_team'
  | 'accounts'
  | 'profile'
  | 'tenant_billing'
  | 'maintenance_reports'
  | 'building_rules';
export type WaterMode = 'meter' | 'per_person' | 'per_room';
export type RoomWaterBillingMode =
  | 'building_default'
  | 'meter'
  | 'per_person'
  | 'fixed_monthly';
export type CloudSyncStatus = 'connecting' | 'connected' | 'empty' | 'syncing' | 'error';

export type AccountRole =
  | 'super_admin'
  | 'admin'
  | 'manager'
  | 'accountant'
  | 'staff'
  | 'seo_leader'
  | 'seo'
  | 'viewer'
  | 'shareholder'
  | 'shareholder_1'
  | 'shareholder_2'
  | 'tenant';
export type AccountStatus = 'active' | 'locked';
export type BuildingScopeMode = 'all' | 'specific';

export interface AccountPermissions {
  overview: {
    view: boolean;
    viewProfitAndExpenses: boolean;
  };
  buildings: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    viewLandlordAndLease: boolean;
  };
  rooms: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    updatePayment: boolean;
    editMembers: boolean;
    calculateBilling: boolean;
  };
  residence: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  assets: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  documents?: {
    view: boolean;
    create: boolean;
    delete: boolean;
  };
  seo?: {
    view: boolean;
  };
  accounts: {
    manage: boolean;
  };
}

export interface StaffAccount {
  id: string;
  ownerId: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  password?: string;
  accessCode: string;
  role: AccountRole;
  roleLabel?: string;
  isSuperAdmin?: boolean;
  status: AccountStatus;
  active?: boolean;
  buildingScope: BuildingScopeMode;
  allowedBuildingIds: string[];
  permissions: AccountPermissions;
  note: string;
  createdAt: string;
  seoTeamId?: string;
  createdBy?: string;
  linkedBuildingId?: string;
  linkedRoomId?: string;
  linkedMemberId?: string;
  linkedRoomCode?: string;
  linkedRentPrice?: number;
  linkedDepositAmount?: number;
  linkedPromoRentAmount?: number;
  linkedPromoStartDate?: string;
  linkedPromoEndDate?: string;
  linkedContractStart?: string;
  linkedContractEnd?: string;
  linkedRoomStatus?: RoomStatus;
  linkedBillingDay?: number;
  activeSessionId?: string;
  lastLoginAt?: string;
  lastDeviceInfo?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
  canManageShareholder2?: boolean;
  canManageSubShareholders?: boolean;
  paybackSchedule?: Shareholder2PaybackSchedule;
  shareholder2Schedule?: Shareholder2PaybackSchedule;
}

export interface Shareholder2ScheduleInstallment {
  index: number;
  months: number;
  percent: number;
  expectedDate: string;
  principalAmount: number;
}

export interface Shareholder2PayoutRecord {
  id: string;
  kind: 'principal' | 'interest';
  installmentIndex?: number;
  label: string;
  dueDate: string;
  amount: number;
  percent?: number;
  months?: number;
  status: 'paid' | 'pending';
  paidAt?: string;
}

export interface Shareholder2PaybackSchedule {
  totalCapital: number;
  monthlyInterestPct: number;
  startDate: string;
  installmentCount: number;
  interestOnRemainingPrincipal: boolean;
  installments: Shareholder2ScheduleInstallment[];
  payoutLedger: Shareholder2PayoutRecord[];
  updatedAt?: string;
}

export interface RoomMember {
  id: string;
  fullName: string;
  phone: string;
  vehicleType: string;
  licensePlate: string;
  isRepresentative?: boolean;
  cccdNumber?: string;
  residenceStatus?: ResidenceStatus;
  residenceRegisteredDate?: string;
  residenceExpiryDate?: string;
}

export interface BuildingLeaseFile {
  id: string;
  name: string;
  mimeType: string;
  fileRef: string;
  uploadedAt: string;
  sizeLabel: string;
}

export interface PcccItem {
  id: string;
  name: string;
  quantity: number;
  location: string;
  lastChecked: string;
  expiryDate: string;
  note: string;
}

export type FloorFeatureType = 'stairs_elevator' | 'hallway';

export interface FloorFeatureBlock {
  id: string;
  type: FloorFeatureType;
  label?: string;
  sortOrder: number;
  placement?: 'inline' | 'strip';
}

export interface BuildingFloorConfig {
  floor: number;
  name: string;
  features?: FloorFeatureBlock[];
}

export interface BuildingRentCycle {
  id: string;
  startDate: string;
  endDate: string;
  rentAmount: number;
}

export interface Building {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  district?: string;
  totalFloors: number;
  defaultBillingDay?: number;
  handoverDate?: string;
  effectiveFromMonth?: string;
  periodUnlockDay?: number;
  unlockedMonths?: string[];
  floors?: BuildingFloorConfig[];
  operationNote: string;
  defaultElecPrice: number;
  waterMode: WaterMode;
  defaultWaterPrice: number;
  waterPerPersonPrice: number;
  waterPerRoomPrice?: number;
  defaultServiceFee: number;
  defaultParkingFee: number;
  freeVehiclesPerRoom?: number;
  freeRoomsCount?: number;
  vehicleFee?: number;
  images: string[];
  coverImageIndex: number;
  floorPlanImage: string;
  floorPlanNote: string;
  landlordName: string;
  landlordPhone: string;
  leaseStart: string;
  leaseEnd: string;
  masterDeposit?: number;
  masterRent?: number;
  rentCycles?: BuildingRentCycle[];
  leaseFiles: BuildingLeaseFile[];
  pcccItems: PcccItem[];
  houseRules: string;
  seoCommission?: string;
  totalCapital?: number;
  shareholders?: BuildingShareholder[];
  shareholderUserIds?: string[];
  status?: BuildingLifecycleStatus;
  archivedSummary?: BuildingArchivedSummary;
}

export function normalizeBuildingRentCycles(raw: unknown): BuildingRentCycle[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : createSafeId('rc'),
      startDate:
        typeof item.startDate === 'string' ? item.startDate.trim().slice(0, 10) : '',
      endDate:
        typeof item.endDate === 'string' ? item.endDate.trim().slice(0, 10) : '',
      rentAmount: Math.max(
        0,
        Math.min(1_000_000_000_000, Math.round(Number(item.rentAmount) || 0))
      ),
    }));
}

export function getActiveRentCycleForDate(
  cycles: BuildingRentCycle[] | undefined,
  dateOrMonthIso?: string
): BuildingRentCycle | null {
  if (!Array.isArray(cycles) || cycles.length === 0) return null;
  const target =
    dateOrMonthIso && /^\d{4}-\d{2}-\d{2}$/.test(dateOrMonthIso)
      ? dateOrMonthIso
      : dateOrMonthIso && /^\d{4}-\d{2}$/.test(dateOrMonthIso)
        ? `${dateOrMonthIso}-15`
        : (() => {
            const now = new Date();
            return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
              now.getDate()
            ).padStart(2, '0')}`;
          })();
  for (const cycle of cycles) {
    if (!cycle.startDate && !cycle.endDate) continue;
    const startOk = !cycle.startDate || target >= cycle.startDate;
    const endOk = !cycle.endDate || target <= cycle.endDate;
    if (startOk && endOk) return cycle;
  }
  return null;
}

export function getNextDayIso(dateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return '';
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function formatIsoDateVi(dateIso?: string): string {
  if (!dateIso) return '';
  return formatDateDDMMYY(dateIso, dateIso);
}

export interface ResolvedMonthRent {
  amount: number;
  cycle: BuildingRentCycle | null;
  note: string;
  isFallbackLegacy: boolean;
}

function parseIsoDayUtc(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function formatRentCycleNote(cycle: BuildingRentCycle): string {
  const hasStart = /^\d{4}-\d{2}-\d{2}/.test(cycle.startDate || '');
  const hasEnd = /^\d{4}-\d{2}-\d{2}/.test(cycle.endDate || '');
  if (hasStart && hasEnd) {
    return `Chu kỳ ${formatIsoDateVi(cycle.startDate)} – ${formatIsoDateVi(cycle.endDate)}`;
  }
  if (hasStart) return `Từ ${formatIsoDateVi(cycle.startDate)}`;
  if (hasEnd) return `Đến ${formatIsoDateVi(cycle.endDate)}`;
  return 'Theo hợp đồng gốc';
}

export function resolveRentForMonth(
  building:
    | Pick<Building, 'rentCycles' | 'masterRent' | 'status' | 'leaseStart' | 'leaseEnd'>
    | null
    | undefined,
  monthKey: string
): ResolvedMonthRent {
  if (!building || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return { amount: 0, cycle: null, note: '', isFallbackLegacy: false };
  }
  if (isBuildingArchived(building)) {
    return { amount: 0, cycle: null, note: '', isFallbackLegacy: false };
  }

  const [yearNum, monthNum] = monthKey.split('-').map(Number);
  const lastDayOfMonth = new Date(yearNum, monthNum, 0).getDate();
  const monthStart = `${monthKey}-01`;
  const monthEnd = `${monthKey}-${String(lastDayOfMonth).padStart(2, '0')}`;
  const monthStartUtc = parseIsoDayUtc(monthStart);
  const monthEndUtc = parseIsoDayUtc(monthEnd);

  const normalizedCycles = normalizeBuildingRentCycles(building.rentCycles).filter(
    (c) => Boolean(c.startDate || c.endDate || c.rentAmount > 0)
  );

  if (normalizedCycles.length > 0) {
    let bestCycle: BuildingRentCycle | null = null;
    let bestOverlapDays = -1;
    let bestActiveAtEnd = false;

    for (const cycle of normalizedCycles) {
      const cStart =
        cycle.startDate && /^\d{4}-\d{2}-\d{2}$/.test(cycle.startDate)
          ? cycle.startDate
          : '';
      const cEnd =
        cycle.endDate && /^\d{4}-\d{2}-\d{2}$/.test(cycle.endDate)
          ? cycle.endDate
          : '';

      if (cStart && cStart > monthEnd) continue;
      if (cEnd && cEnd < monthStart) continue;

      const overlapStartUtc = cStart ? Math.max(parseIsoDayUtc(cStart), monthStartUtc) : monthStartUtc;
      const overlapEndUtc = cEnd ? Math.min(parseIsoDayUtc(cEnd), monthEndUtc) : monthEndUtc;
      const overlapDays = overlapEndUtc - overlapStartUtc + 1;
      if (overlapDays <= 0) continue;

      const activeAtEnd = (!cStart || cStart <= monthEnd) && (!cEnd || cEnd >= monthEnd);

      const isBetter =
        overlapDays > bestOverlapDays ||
        (overlapDays === bestOverlapDays && activeAtEnd && !bestActiveAtEnd) ||
        (overlapDays === bestOverlapDays &&
          activeAtEnd === bestActiveAtEnd &&
          cStart > (bestCycle?.startDate || ''));

      if (isBetter) {
        bestCycle = cycle;
        bestOverlapDays = overlapDays;
        bestActiveAtEnd = activeAtEnd;
      }
    }

    if (!bestCycle) {
      return { amount: 0, cycle: null, note: '', isFallbackLegacy: false };
    }

    return {
      amount: Math.max(0, Math.round(Number(bestCycle.rentAmount) || 0)),
      cycle: bestCycle,
      note: formatRentCycleNote(bestCycle),
      isFallbackLegacy: false,
    };
  }

  // Fallback for legacy buildings that do not have rentCycles configured yet
  const legacyRent = Math.max(0, Math.round(Number(building.masterRent) || 0));
  if (legacyRent > 0) {
    const lStart =
      building.leaseStart && /^\d{4}-\d{2}-\d{2}$/.test(building.leaseStart)
        ? building.leaseStart
        : '';
    const lEnd =
      building.leaseEnd && /^\d{4}-\d{2}-\d{2}$/.test(building.leaseEnd)
        ? building.leaseEnd
        : '';
    if ((lStart && lStart > monthEnd) || (lEnd && lEnd < monthStart)) {
      return { amount: 0, cycle: null, note: '', isFallbackLegacy: false };
    }
    const note =
      lStart && lEnd
        ? `Chu kỳ ${formatIsoDateVi(lStart)} – ${formatIsoDateVi(lEnd)}`
        : 'Giá thuê hợp đồng cũ';
    return { amount: legacyRent, cycle: null, note, isFallbackLegacy: true };
  }

  return { amount: 0, cycle: null, note: '', isFallbackLegacy: false };
}

export type BuildingLifecycleStatus = 'active' | 'archived';

export interface ArchivedShareholderSummary {
  userId: string;
  fullName: string;
  percentage: number;
  contributedAmount: number;
  shareProfit: number;
  roiPercent: number | null;
  estimatedDepositReturn: number;
}

export interface ArchivedMonthlyRow {
  monthKey: string;
  revenue: number;
  expenses: number;
  profit: number;
}

export interface BuildingArchivedSummary {
  startDate: string;
  endDate: string;
  archivedAt: string;
  archivedBy?: string;
  totalCapital: number;
  masterDeposit: number;
  totalRevenue: number;
  totalExpenses: number;
  cumulativeProfit: number;
  roiPercent: number | null;
  totalMonths: number;
  roomCount: number;
  deletedTenantAccountsCount: number;
  shareholders: ArchivedShareholderSummary[];
  monthlyBreakdown?: ArchivedMonthlyRow[];
  note?: string;
}

export function isBuildingArchived(
  building?: Pick<Building, 'status'> | null
): boolean {
  return building?.status === 'archived';
}

export interface Room {
  id: string;
  ownerId: string;
  buildingId: string;
  code: string;
  floor: number;
  sortOrder?: number;
  area: number;
  occupants: number;
  vehicleCount: number;
  rentPrice: number;
  promoStartDate?: string;
  promoEndDate?: string;
  promoRentAmount?: number;
  billingDay?: number;
  depositAmount?: number;
  depositManual?: boolean;
  status: RoomStatus;
  tenantName: string;
  tenantPhone: string;
  contractStart: string;
  contractEnd: string;
  residenceExpiry: string;
  paymentStatus: RoomPaymentStatus;
  members: RoomMember[];
  imageUrl: string;
  description: string;
  elecOld: number;
  elecNew: number;
  elecCostOverride?: number;
  waterOld: number;
  waterNew: number;
  waterBillingMode?: RoomWaterBillingMode;
  waterBillingType?: RoomWaterBillingMode;
  customWaterPrice?: number;
  waterQuota?: number;
  waterUnitPriceOverride?: number;
  waterCostOverride?: number;
  serviceFee: number;
  parkingFee: number;
  isPaidThisMonth: boolean;
  paidAmount: number;
  seoEnabled?: boolean;
  seoCommission?: string;
  seoCommissionOverride?: boolean;
  seoImages?: string[];
  seoUpdatedAt?: string;
  renewalConfirmed?: boolean;
  newTenantDeposited?: boolean;
}

export type RoomHistoryType = 'invoice' | 'tenant' | 'maintenance' | 'contract_residence';

export interface RoomHistoryRecord {
  id: string;
  ownerId: string;
  buildingId: string;
  roomId: string;
  roomCode: string;
  type: RoomHistoryType;
  occurredAt: string;
  createdAt: string;
  // Invoice snapshot fields
  monthKey?: string;
  elecOld?: number;
  elecNew?: number;
  elecUsed?: number;
  elecCost?: number;
  elecCostOverride?: number;
  waterMode?: WaterMode;
  waterBillingMode?: RoomWaterBillingMode;
  waterBillingType?: RoomWaterBillingMode;
  customWaterPrice?: number;
  waterOld?: number;
  waterNew?: number;
  waterUsed?: number;
  waterQuota?: number;
  waterUnitPriceOverride?: number;
  waterCost?: number;
  waterCostOverride?: number;
  rentPrice?: number;
  originalRentPrice?: number;
  isPromoApplied?: boolean;
  serviceFee?: number;
  parkingFee?: number;
  occupants?: number;
  totalAmount?: number;
  paymentStatus?: RoomPaymentStatus;
  paidAt?: string;
  // Tenant history fields
  tenantName?: string;
  tenantPhone?: string;
  memberCount?: number;
  contractStart?: string;
  contractEnd?: string;
  moveOutDate?: string;
  depositAmount?: number;
  handoverNote?: string;
  // Maintenance / repair fields
  content?: string;
  cost?: number;
  handler?: string;
  // Shared optional note for invoices/edits
  note?: string;
}

export interface Expense {
  id: string;
  ownerId: string;
  buildingId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  entryType?: CashflowEntryType;
  sourceType?: ExpenseSourceType;
  sourceReportId?: string;
  maintenanceId?: string;
  monthKey?: string;
  materialCost?: number;
  laborCost?: number;
  roomCode?: string;
  note?: string;
  overrideRent?: boolean;
  rentCycleLabel?: string;
  overrideRoomRent?: boolean;
  overrideElectricity?: boolean;
  overrideServiceFee?: boolean;
  overrideParkingFee?: boolean;
  overrideWaterFee?: boolean;
  overrideMaintenance?: boolean;
  autoOriginalAmount?: number;
}

export interface RoomInvoice {
  id: string;
  ownerId: string;
  buildingId: string;
  roomId: string;
  roomCode: string;
  monthKey: string;
  tenantName: string;
  rentPrice: number;
  originalRentPrice?: number;
  isPromoApplied?: boolean;
  elecOld: number;
  elecNew: number;
  elecUsed: number;
  elecCost: number;
  elecCostOverride?: number;
  waterMode: WaterMode;
  waterBillingMode?: RoomWaterBillingMode;
  waterBillingType?: RoomWaterBillingMode;
  customWaterPrice?: number;
  waterOld: number;
  waterNew: number;
  waterUsed: number;
  waterQuota?: number;
  waterUnitPriceOverride?: number;
  waterCostOverride?: number;
  occupants: number;
  waterCost: number;
  serviceFee: number;
  parkingFee: number;
  totalAmount: number;
  paymentStatus: RoomPaymentStatus;
  isPaid: boolean;
  paidAmount: number;
  paidAt: string;
  updatedAt: string;
  note?: string;
}

export interface ResidenceRecord {
  id: string;
  ownerId: string;
  buildingId: string;
  roomId: string;
  roomCode: string;
  memberId?: string;
  tenantName: string;
  cccdNumber: string;
  phone: string;
  status: ResidenceStatus;
  registeredDate: string;
  expiryDate: string;
  cccdFrontRef: string;
  cccdBackRef: string;
  contractRef: string;
  contractRefs?: string[];
  note: string;
  profileCompleted?: boolean;
  completedAt?: string;
}

export interface ResidenceOpenTarget {
  residenceId?: string | null;
  buildingId?: string | null;
  roomId?: string | null;
  memberId?: string | null;
  tenantName?: string | null;
  phone?: string | null;
  cccdNumber?: string | null;
}

export interface AssetItem {
  id: string;
  ownerId: string;
  buildingId: string;
  scope: AssetScope;
  roomId: string;
  roomCode: string;
  name: string;
  category: string;
  quantity: number;
  condition: AssetCondition;
  note: string;
}

export type ArchiveDocumentCategory =
  | 'contract'
  | 'cccd'
  | 'media'
  | 'building_doc'
  | 'other';

export type ArchiveDocumentMediaKind = 'image' | 'video' | 'document';

export interface ArchiveDocument {
  id: string;
  ownerId: string;
  buildingId: string;
  roomId: string;
  roomCode: string;
  tenantName: string;
  category: ArchiveDocumentCategory;
  fileName: string;
  mimeType: string;
  mediaKind: ArchiveDocumentMediaKind;
  fileSize: number;
  inlineDataUrl?: string;
  localFileKey?: string;
  externalUrl?: string;
  note: string;
  uploadedBy: string;
  createdAt: string;
}

export const ARCHIVE_CATEGORY_LABELS: Record<ArchiveDocumentCategory, string> = {
  contract: 'Hợp đồng',
  cccd: 'CCCD',
  media: 'Hình ảnh / Video',
  building_doc: 'Giấy tờ tòa nhà',
  other: 'Khác',
};

export type ShareholderExpenseKey =
  | 'rent'
  | 'maintenance'
  | 'management'
  | 'electricity'
  | 'water'
  | 'internet'
  | 'trash'
  | 'cleaning'
  | 'other';

export const SHAREHOLDER_EXPENSE_CATEGORIES: ReadonlyArray<{
  key: ShareholderExpenseKey;
  label: string;
  placeholder?: string;
}> = [
  { key: 'rent', label: 'Phí thuê nhà', placeholder: 'Tiền thuê mặt bằng / chủ nhà' },
  { key: 'maintenance', label: 'Phí sửa chữa bảo trì', placeholder: 'Sửa điện nước, thiết bị, sơn sửa...' },
  { key: 'management', label: 'Phí quản lý', placeholder: 'Vận hành, quản lý tòa nhà' },
  { key: 'electricity', label: 'Điện', placeholder: 'Hóa đơn điện tổng tòa nhà' },
  { key: 'water', label: 'Nước', placeholder: 'Hóa đơn nước tổng tòa nhà' },
  { key: 'internet', label: 'Internet', placeholder: 'Cước Wi-Fi / mạng cáp quang' },
  { key: 'trash', label: 'Rác', placeholder: 'Phí thu gom rác hằng tháng' },
  { key: 'cleaning', label: 'Vệ sinh', placeholder: 'Dọn dẹp hành lang, khu vực chung' },
  { key: 'other', label: 'Chi phí khác', placeholder: 'Phát sinh khác trong tháng' },
];

export type ShareholderExpenseBreakdown = Record<ShareholderExpenseKey, number>;

export function createEmptyShareholderExpenses(): ShareholderExpenseBreakdown {
  return {
    rent: 0,
    maintenance: 0,
    management: 0,
    electricity: 0,
    water: 0,
    internet: 0,
    trash: 0,
    cleaning: 0,
    other: 0,
  };
}

export const DEFAULT_MIN_REPORT_MONTH = '2027-01';
export const DEFAULT_PERIOD_UNLOCK_DAY = 25;

export function normalizeMonthKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) return undefined;
  return trimmed;
}

export function normalizePeriodUnlockDay(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_PERIOD_UNLOCK_DAY;
  return Math.min(28, n);
}

export function normalizeUnlockedMonths(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const item of raw) {
    const mk = normalizeMonthKey(item);
    if (mk && mk >= DEFAULT_MIN_REPORT_MONTH) set.add(mk);
  }
  return Array.from(set).sort();
}

export function normalizeHandoverDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return undefined;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const check = new Date(y, m - 1, d);
  if (
    check.getFullYear() !== y ||
    check.getMonth() !== m - 1 ||
    check.getDate() !== d
  ) {
    return undefined;
  }
  return trimmed;
}

export function getBuildingEffectiveFromMonth(
  building?: Pick<Building, 'effectiveFromMonth' | 'handoverDate'> | null
): string {
  const handover = normalizeHandoverDate(building?.handoverDate);
  if (handover) return handover.slice(0, 7);
  const valid = normalizeMonthKey(building?.effectiveFromMonth);
  return valid || DEFAULT_MIN_REPORT_MONTH;
}

export interface BuildingBillingPeriodRange {
  monthKey: string;
  handoverDate: string;
  effectiveFromMonth: string;
  billingDay: number;
  startIso: string;
  endIso: string;
  isBeforeHandover: boolean;
  isFirstHandoverMonth: boolean;
  labelVi: string;
}

/**
 * Standard billing period per building:
 * - Before handover month (or effectiveFromMonth): inactive (0 đ).
 * - First handover month (when handoverDate is set): handoverDate -> last day of that month.
 * - Month 2+ (or when no handoverDate is set): billing cycle starting on defaultBillingDay of monthKey
 *   through the day before defaultBillingDay of the following month (or end of month if billingDay === 1).
 */
export function getBuildingBillingPeriodRange(
  building: Pick<Building, 'handoverDate' | 'effectiveFromMonth' | 'defaultBillingDay'> | null | undefined,
  monthKey: string
): BuildingBillingPeriodRange {
  const handoverDate = normalizeHandoverDate(building?.handoverDate) || '';
  const effectiveFromMonth = getBuildingEffectiveFromMonth(building);
  const billingDay = normalizeBillingDay(building?.defaultBillingDay ?? 5);
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  if (!match) {
    return {
      monthKey,
      handoverDate,
      effectiveFromMonth,
      billingDay,
      startIso: '',
      endIso: '',
      isBeforeHandover: false,
      isFirstHandoverMonth: false,
      labelVi: '',
    };
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const daysInMonth = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  const lastDayIso = `${y}-${mm}-${String(daysInMonth).padStart(2, '0')}`;

  if (monthKey < effectiveFromMonth) {
    return {
      monthKey,
      handoverDate,
      effectiveFromMonth,
      billingDay,
      startIso: '',
      endIso: '',
      isBeforeHandover: true,
      isFirstHandoverMonth: false,
      labelVi: handoverDate ? 'Chưa đến ngày nhận bàn giao' : 'Chưa đến kỳ thu',
    };
  }

  if (handoverDate && monthKey === handoverDate.slice(0, 7)) {
    return {
      monthKey,
      handoverDate,
      effectiveFromMonth,
      billingDay,
      startIso: handoverDate,
      endIso: lastDayIso,
      isBeforeHandover: false,
      isFirstHandoverMonth: true,
      labelVi: `${formatDateDdMmYy(handoverDate)} – ${formatDateDdMmYy(lastDayIso)}`,
    };
  }

  const startDay = Math.min(billingDay, daysInMonth);
  const startIso = `${y}-${mm}-${String(startDay).padStart(2, '0')}`;
  let endIso = lastDayIso;
  if (billingDay > 1) {
    const nextDate = new Date(y, m, 1);
    const ny = nextDate.getFullYear();
    const nm = nextDate.getMonth() + 1;
    const daysInNext = new Date(ny, nm, 0).getDate();
    const nextCycleDay = Math.min(billingDay, daysInNext);
    const endDate = new Date(ny, nm - 1, nextCycleDay - 1);
    endIso = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(
      endDate.getDate()
    ).padStart(2, '0')}`;
  }
  return {
    monthKey,
    handoverDate,
    effectiveFromMonth,
    billingDay,
    startIso,
    endIso,
    isBeforeHandover: false,
    isFirstHandoverMonth: false,
    labelVi: `${formatDateDdMmYy(startIso)} – ${formatDateDdMmYy(endIso)}`,
  };
}

export interface BuildingPeriodActivityInfo {
  isActive: boolean;
  handoverDate: string;
  effectiveFromMonth: string;
  periodMonthKey: string;
  reason: 'active' | 'before_handover' | 'future_unstarted';
  labelVi: string;
}

/**
 * Single source of truth determining whether a building is active in a given period ('YYYY-MM' or 'YYYY-MM-DD').
 * - Before handoverDate month (or effectiveFromMonth): inactive (thu = 0, chi = 0, lợi nhuận = 0).
 * - If period is a full date strictly before handoverDate: inactive.
 * - If period is the handover month and today is strictly before handoverDate: inactive (not yet handed over).
 * - If period is strictly after today's operating start month (future unstarted period): inactive.
 */
export function getBuildingPeriodActivityInfo(
  building:
    | Pick<Building, 'handoverDate' | 'effectiveFromMonth' | 'defaultBillingDay' | 'periodUnlockDay' | 'unlockedMonths'>
    | null
    | undefined,
  period: string,
  todayIsoRaw?: string
): BuildingPeriodActivityInfo {
  const handoverDate = normalizeHandoverDate(building?.handoverDate) || '';
  const effectiveFromMonth = getBuildingEffectiveFromMonth(building);
  const trimmed = String(period || '').trim();
  const periodMonthKey = trimmed.slice(0, 7);
  const periodDateIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
  const todayIso =
    todayIsoRaw && /^\d{4}-\d{2}-\d{2}$/.test(todayIsoRaw) ? todayIsoRaw : getLocalTodayIso();

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonthKey)) {
    return {
      isActive: true,
      handoverDate,
      effectiveFromMonth,
      periodMonthKey,
      reason: 'active',
      labelVi: '',
    };
  }

  // Strictly before explicit handoverDate (date or month)
  if (handoverDate) {
    if (periodDateIso && periodDateIso < handoverDate) {
      return {
        isActive: false,
        handoverDate,
        effectiveFromMonth,
        periodMonthKey,
        reason: 'before_handover',
        labelVi: `Bàn giao ${formatDateDdMmYy(handoverDate)}`,
      };
    }
    if (periodMonthKey < handoverDate.slice(0, 7)) {
      return {
        isActive: false,
        handoverDate,
        effectiveFromMonth,
        periodMonthKey,
        reason: 'before_handover',
        labelVi: `Bàn giao ${formatDateDdMmYy(handoverDate)}`,
      };
    }
    if (periodMonthKey === handoverDate.slice(0, 7) && todayIso < handoverDate) {
      return {
        isActive: false,
        handoverDate,
        effectiveFromMonth,
        periodMonthKey,
        reason: 'future_unstarted',
        labelVi: `Bàn giao ${formatDateDdMmYy(handoverDate)}`,
      };
    }
  }

  // Strictly before effectiveFromMonth
  if (periodMonthKey < effectiveFromMonth) {
    return {
      isActive: false,
      handoverDate,
      effectiveFromMonth,
      periodMonthKey,
      reason: 'before_handover',
      labelVi: 'Chưa đến kỳ thu',
    };
  }

  // Future billing cycle check (allow baseline DEFAULT_MIN_REPORT_MONTH if no future handoverDate is set)
  const range = getBuildingBillingPeriodRange(building, periodMonthKey);
  const isBaselineWithoutHandover =
    periodMonthKey === DEFAULT_MIN_REPORT_MONTH && !handoverDate;
  if (!isBaselineWithoutHandover && range.startIso && todayIso < range.startIso) {
    return {
      isActive: false,
      handoverDate,
      effectiveFromMonth,
      periodMonthKey,
      reason: 'future_unstarted',
      labelVi: `Chưa tới kỳ (${formatDateDdMmYy(range.startIso)})`,
    };
  }

  return {
    isActive: true,
    handoverDate,
    effectiveFromMonth,
    periodMonthKey,
    reason: 'active',
    labelVi: range.labelVi,
  };
}

export function isBuildingActiveInPeriod(
  building:
    | Pick<Building, 'handoverDate' | 'effectiveFromMonth' | 'defaultBillingDay' | 'periodUnlockDay' | 'unlockedMonths'>
    | null
    | undefined,
  period: string,
  todayIsoRaw?: string
): boolean {
  return getBuildingPeriodActivityInfo(building, period, todayIsoRaw).isActive;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export interface PeriodUnlockInfo {
  monthKey: string;
  monthLabelShort: string;
  unlockDay: number;
  unlockDateIso: string;
  unlockDisplayVi: string;
  isUnlockDayReached: boolean;
}

/**
 * Rule: period YYYY-(MM+1) unlocks on day `periodUnlockDay` (default 25) of previous month YYYY-MM.
 * Example: '2027-02' with unlockDay=25 unlocks on '2027-01-25' ('25/01/2027').
 */
export function getPeriodUnlockInfo(
  monthKey: string,
  unlockDayRaw?: unknown,
  todayIsoRaw?: string
): PeriodUnlockInfo {
  const unlockDay = normalizePeriodUnlockDay(unlockDayRaw);
  const todayIso = todayIsoRaw && /^\d{4}-\d{2}-\d{2}$/.test(todayIsoRaw)
    ? todayIsoRaw
    : getLocalTodayIso();
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    return {
      monthKey,
      monthLabelShort: monthKey,
      unlockDay,
      unlockDateIso: '',
      unlockDisplayVi: '',
      isUnlockDayReached: false,
    };
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const prevDate = new Date(y, m - 2, 1);
  const prevYear = prevDate.getFullYear();
  const prevMonth = prevDate.getMonth() + 1;
  const maxDayInPrev = new Date(prevYear, prevMonth, 0).getDate();
  const clampedDay = Math.min(unlockDay, maxDayInPrev);
  const dd = String(clampedDay).padStart(2, '0');
  const mmPrev = String(prevMonth).padStart(2, '0');
  const unlockDateIso = `${prevYear}-${mmPrev}-${dd}`;
  const unlockDisplayVi = `${dd}/${mmPrev}/${prevYear}`;
  const monthLabelShort = `${match[2]}/${match[1]}`;
  return {
    monthKey,
    monthLabelShort,
    unlockDay: clampedDay,
    unlockDateIso,
    unlockDisplayVi,
    isUnlockDayReached: todayIso >= unlockDateIso,
  };
}

export interface BuildingPeriodLockStatus {
  effectiveFromMonth: string;
  handoverDate: string;
  periodStartIso: string;
  periodEndIso: string;
  periodLabelVi: string;
  isFirstHandoverMonth: boolean;
  isBeforeEffectiveMonth: boolean;
  isEarlyUnlocked: boolean;
  isPeriodLocked: boolean;
  isFutureUnstarted: boolean;
  hasRecordedDocs: boolean;
  unlockDay: number;
  unlockDateIso: string;
  unlockDisplayVi: string;
  monthLabelShort: string;
  lockedLabel: string;
}

export function getBuildingPeriodLockStatus(
  building: Pick<
    Building,
    'id' | 'effectiveFromMonth' | 'periodUnlockDay' | 'unlockedMonths' | 'handoverDate' | 'defaultBillingDay'
  >,
  monthKey: string,
  hasRecordedDocs: boolean,
  todayIsoRaw?: string
): BuildingPeriodLockStatus {
  const todayIso =
    todayIsoRaw && /^\d{4}-\d{2}-\d{2}$/.test(todayIsoRaw) ? todayIsoRaw : getLocalTodayIso();
  const periodRange = getBuildingBillingPeriodRange(building, monthKey);
  const effectiveFromMonth = periodRange.effectiveFromMonth;
  const isValidMonth = /^\d{4}-\d{2}$/.test(monthKey);
  const unlockInfo = getPeriodUnlockInfo(monthKey, building.periodUnlockDay, todayIso);
  const isEarlyUnlocked = Boolean(
    isValidMonth && Array.isArray(building.unlockedMonths) && building.unlockedMonths.includes(monthKey)
  );
  if (!isValidMonth) {
    return {
      effectiveFromMonth,
      handoverDate: periodRange.handoverDate,
      periodStartIso: '',
      periodEndIso: '',
      periodLabelVi: '',
      isFirstHandoverMonth: false,
      isBeforeEffectiveMonth: false,
      isEarlyUnlocked: false,
      isPeriodLocked: false,
      isFutureUnstarted: false,
      hasRecordedDocs,
      unlockDay: unlockInfo.unlockDay,
      unlockDateIso: unlockInfo.unlockDateIso,
      unlockDisplayVi: unlockInfo.unlockDisplayVi,
      monthLabelShort: unlockInfo.monthLabelShort,
      lockedLabel: '',
    };
  }
  if (monthKey < effectiveFromMonth) {
    return {
      effectiveFromMonth,
      handoverDate: periodRange.handoverDate,
      periodStartIso: '',
      periodEndIso: '',
      periodLabelVi: periodRange.labelVi,
      isFirstHandoverMonth: false,
      isBeforeEffectiveMonth: true,
      isEarlyUnlocked: false,
      isPeriodLocked: false,
      isFutureUnstarted: true,
      hasRecordedDocs,
      unlockDay: unlockInfo.unlockDay,
      unlockDateIso: unlockInfo.unlockDateIso,
      unlockDisplayVi: unlockInfo.unlockDisplayVi,
      monthLabelShort: unlockInfo.monthLabelShort,
      lockedLabel: periodRange.handoverDate
        ? `Chưa đến ngày nhận bàn giao (${formatDateDdMmYy(periodRange.handoverDate)})`
        : 'Chưa đến kỳ thu',
    };
  }
  // Future unstarted period check: if today is strictly before the period start date
  const isFutureUnstarted = Boolean(periodRange.startIso && todayIso < periodRange.startIso);
  // Baseline opening month ('2027-01') stays readable/active for buildings without a future handoverDate
  const isBaselineMonth = monthKey === DEFAULT_MIN_REPORT_MONTH && !periodRange.handoverDate;
  const isPeriodLocked =
    !isBaselineMonth &&
    !hasRecordedDocs &&
    !isEarlyUnlocked &&
    (isFutureUnstarted || !unlockInfo.isUnlockDayReached);
  return {
    effectiveFromMonth,
    handoverDate: periodRange.handoverDate,
    periodStartIso: periodRange.startIso,
    periodEndIso: periodRange.endIso,
    periodLabelVi: periodRange.labelVi,
    isFirstHandoverMonth: periodRange.isFirstHandoverMonth,
    isBeforeEffectiveMonth: false,
    isEarlyUnlocked,
    isPeriodLocked,
    isFutureUnstarted,
    hasRecordedDocs,
    unlockDay: unlockInfo.unlockDay,
    unlockDateIso: unlockInfo.unlockDateIso,
    unlockDisplayVi: unlockInfo.unlockDisplayVi,
    monthLabelShort: unlockInfo.monthLabelShort,
    lockedLabel: isPeriodLocked
      ? periodRange.isFirstHandoverMonth && periodRange.handoverDate
        ? `Chưa tới kỳ (bàn giao ${formatDateDdMmYy(periodRange.handoverDate)})`
        : isFutureUnstarted && periodRange.startIso
          ? `Chưa tới kỳ (bắt đầu ${formatDateDdMmYy(periodRange.startIso)})`
          : `Chưa tới kỳ ${unlockInfo.monthLabelShort} (mở từ ${unlockInfo.unlockDisplayVi})`
      : '',
  };
}

export interface BuildingShareholder {
  id: string;
  userId: string;
  shareholderId?: string;
  fullName: string;
  username: string;
  contributedAmount: number;
  percentage: number;
  startMonth?: string;
  endMonth?: string;
  note?: string;
  addedAt: string;
}

export function getShareholderStartMonth(
  sh?: Pick<BuildingShareholder, 'startMonth'> | null
): string {
  return normalizeMonthKey(sh?.startMonth) || DEFAULT_MIN_REPORT_MONTH;
}

export function isShareholderActiveInMonth(
  sh: Pick<BuildingShareholder, 'startMonth' | 'endMonth'>,
  monthKey: string
): boolean {
  const mk = normalizeMonthKey(monthKey);
  if (!mk) return false;
  const start = getShareholderStartMonth(sh);
  if (mk < start) return false;
  const end = normalizeMonthKey(sh.endMonth);
  if (end && mk > end) return false;
  return true;
}

export type ShareholderPayoutStatus = 'paid' | 'unpaid';

export interface ShareholderPayoutRecord {
  status: ShareholderPayoutStatus;
  paidAt?: string;
  updatedBy?: string;
}

export type ShareholderCashflowType = 'expense' | 'income';

export interface ShareholderCashflowEntry {
  id: string;
  type: ShareholderCashflowType;
  category: ShareholderExpenseKey;
  amount: number;
  note?: string;
}

export interface ShareholderMonthlyReport {
  id: string;
  ownerId: string;
  buildingId: string;
  monthKey: string;
  expenses: ShareholderExpenseBreakdown;
  entries?: ShareholderCashflowEntry[];
  otherExpenseNote: string;
  payouts: Record<string, ShareholderPayoutRecord>;
  updatedAt: string;
  updatedBy?: string;
}

export const LIMITS = {
  NAME_MAX: 120,
  ADDRESS_MAX: 240,
  CODE_MAX: 32,
  PHONE_MAX: 24,
  DATE_MAX: 24,
  DESC_MAX: 600,
  NOTE_MAX: 300,
  URL_MAX: 450000,
  TITLE_MAX: 140,
  CATEGORY_MAX: 60,
  OP_NOTE_MAX: 1500,
  FLOORPLAN_NOTE_MAX: 1500,
  HOUSE_RULES_MAX: 4000,
  PLATE_MAX: 32,
  VEHICLE_TYPE_MAX: 48,
  DISTRICT_MAX: 64,
  COMMISSION_MAX: 160,
} as const;

export const ROOM_STATUS_META: Record<
  RoomStatus,
  {
    label: string;
    cardBg: string;
    cardBorder: string;
    textColor: string;
    indicatorColor: string;
  }
> = {
  vacant: {
    label: 'Phòng trống',
    cardBg: 'bg-emerald-50/70 hover:bg-emerald-50',
    cardBorder: 'border-emerald-200',
    textColor: 'text-emerald-800',
    indicatorColor: 'bg-emerald-600',
  },
  occupied: {
    label: 'Đang ở',
    cardBg: 'bg-sky-50/70 hover:bg-sky-50',
    cardBorder: 'border-sky-200',
    textColor: 'text-sky-800',
    indicatorColor: 'bg-sky-600',
  },
  expiring: {
    label: 'Sắp hết hạn',
    cardBg: 'bg-amber-50/75 hover:bg-amber-50',
    cardBorder: 'border-amber-200',
    textColor: 'text-amber-800',
    indicatorColor: 'bg-amber-600',
  },
  maintenance: {
    label: 'Đang bảo trì',
    cardBg: 'bg-rose-50/75 hover:bg-rose-50',
    cardBorder: 'border-rose-200',
    textColor: 'text-rose-800',
    indicatorColor: 'bg-rose-600',
  },
};

export const ROOM_PAYMENT_META: Record<
  RoomPaymentStatus,
  {
    label: string;
    shortLabel: string;
    next: RoomPaymentStatus;
    btnClass: string;
    activeClass: string;
    dotClass: string;
  }
> = {
  upcoming: {
    label: 'Sắp tới kỳ thu',
    shortLabel: 'Sắp tới kỳ thu',
    next: 'paid',
    btnClass: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300',
    activeClass: 'bg-amber-500 text-white border-amber-600',
    dotClass: 'bg-amber-500',
  },
  paid: {
    label: 'Đã thu',
    shortLabel: 'Đã thu',
    next: 'debt',
    btnClass: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300',
    activeClass: 'bg-emerald-600 text-white border-emerald-700',
    dotClass: 'bg-emerald-600',
  },
  debt: {
    label: 'Nợ / Chưa thu',
    shortLabel: 'Nợ / Chưa thu',
    next: 'upcoming',
    btnClass: 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300',
    activeClass: 'bg-rose-600 text-white border-rose-700',
    dotClass: 'bg-rose-600',
  },
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  master_rent: 'Phí thuê mặt bằng',
  kitchen: 'Bếp',
  maintenance: 'Sửa chữa / Bảo trì',
  electricity_water: 'Điện / Nước / Rác',
  management: 'Vận hành',
  rent_service: 'Tiền phòng / Dịch vụ',
  surcharge: 'Phụ thu',
  internet_cleaning: 'Internet / Vệ sinh',
  other: 'Khác',
};

export const CASHFLOW_CATEGORY_OPTIONS: { value: ExpenseCategory; label: string }[] = [
  { value: 'master_rent', label: 'Phí thuê mặt bằng' },
  { value: 'kitchen', label: 'Bếp' },
  { value: 'maintenance', label: 'Sửa chữa / Bảo trì' },
  { value: 'electricity_water', label: 'Điện / Nước / Rác' },
  { value: 'management', label: 'Vận hành' },
  { value: 'rent_service', label: 'Tiền phòng / Dịch vụ' },
  { value: 'surcharge', label: 'Phụ thu' },
  { value: 'other', label: 'Khác' },
];

export const RESIDENCE_STATUS_LABELS: Record<ResidenceStatus, string> = {
  unregistered: 'Chưa đăng ký',
  registered: 'Đã đăng ký',
  expiring: 'Sắp hết hạn',
};

export const ASSET_CONDITION_LABELS: Record<AssetCondition, string> = {
  good: 'Hoạt động tốt',
  maintenance: 'Cần bảo trì',
  broken: 'Hư hỏng',
};

export const ASSET_CATEGORIES = [
  'Điện lạnh',
  'Thiết bị chung',
  'Nội thất',
  'Bếp',
  'An ninh',
  'Thiết bị vệ sinh',
  'Khác',
] as const;

export const HCMC_DISTRICTS = [
  'Quận 1',
  'Quận 3',
  'Quận 4',
  'Quận 5',
  'Quận 6',
  'Quận 7',
  'Quận 8',
  'Quận 10',
  'Quận 11',
  'Quận 12',
  'Gò Vấp',
  'Bình Thạnh',
  'Phú Nhuận',
  'Tân Bình',
  'Tân Phú',
  'Bình Tân',
  'TP. Thủ Đức',
  'Hóc Môn / Bình Chánh / Nhà Bè',
] as const;

export type HcmcDistrict = (typeof HCMC_DISTRICTS)[number];

export function foldVietnameseText(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function normalizePhoneDigits(raw?: string | null): string {
  return (raw || '').replace(/\D/g, '');
}

export function normalizeIdNumber(raw?: string | null): string {
  return (raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function getResidenceContractRefs(
  rec?: Partial<Pick<ResidenceRecord, 'contractRef' | 'contractRefs'>> | null
): string[] {
  if (!rec) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (val?: unknown) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    out.push(trimmed);
  };
  if (Array.isArray(rec.contractRefs)) {
    rec.contractRefs.forEach((item) => push(item));
  }
  push(rec.contractRef);
  return out;
}

export function findMatchingResidenceForMember(
  residences: ResidenceRecord[],
  params: {
    buildingId?: string;
    roomId: string;
    memberId?: string;
    phone?: string;
    cccdNumber?: string;
    fullName?: string;
    excludeIds?: Set<string>;
  }
): ResidenceRecord | undefined {
  if (!params.roomId) return undefined;
  const candidates = residences.filter((res) => {
    if (params.excludeIds?.has(res.id)) return false;
    if (res.roomId !== params.roomId) return false;
    if (params.buildingId && res.buildingId && res.buildingId !== params.buildingId) {
      return false;
    }
    return true;
  });
  if (candidates.length === 0) return undefined;

  const targetMemberId = (params.memberId || '').trim();
  if (targetMemberId) {
    const byId = candidates.find((res) => (res.memberId || '').trim() === targetMemberId);
    if (byId) return byId;
  }

  const unownedOrSame = candidates.filter((res) => {
    const resMid = (res.memberId || '').trim();
    return !resMid || (targetMemberId !== '' && resMid === targetMemberId);
  });

  const targetPhone = normalizePhoneDigits(params.phone);
  if (targetPhone.length >= 7) {
    const byPhone = unownedOrSame.find(
      (res) => normalizePhoneDigits(res.phone) === targetPhone
    );
    if (byPhone) return byPhone;
  }

  const targetCccd = normalizeIdNumber(params.cccdNumber);
  if (targetCccd.length >= 6) {
    const byCccd = unownedOrSame.find(
      (res) => normalizeIdNumber(res.cccdNumber) === targetCccd
    );
    if (byCccd) return byCccd;
  }

  const targetName = foldVietnameseText(params.fullName || '');
  if (targetName) {
    const byName = unownedOrSame.find((res) => {
      if (foldVietnameseText(res.tenantName) !== targetName) return false;
      const resPhone = normalizePhoneDigits(res.phone);
      if (targetPhone.length >= 7 && resPhone.length >= 7 && targetPhone !== resPhone) {
        return false;
      }
      const resCccd = normalizeIdNumber(res.cccdNumber);
      if (targetCccd.length >= 6 && resCccd.length >= 6 && targetCccd !== resCccd) {
        return false;
      }
      return true;
    });
    if (byName) return byName;
  }

  return undefined;
}

export function findMatchingMemberForResidence(
  members: RoomMember[],
  res: Pick<ResidenceRecord, 'memberId' | 'phone' | 'cccdNumber' | 'tenantName'>,
  prev?: Pick<ResidenceRecord, 'memberId' | 'phone' | 'cccdNumber' | 'tenantName'> | null
): number {
  if (!Array.isArray(members) || members.length === 0) return -1;

  const memberIds = [res.memberId, prev?.memberId]
    .map((v) => (v || '').trim())
    .filter(Boolean);
  for (const mid of memberIds) {
    const idx = members.findIndex((m) => (m.id || '').trim() === mid);
    if (idx >= 0) return idx;
  }

  const phones = [res.phone, prev?.phone]
    .map((v) => normalizePhoneDigits(v))
    .filter((v) => v.length >= 7);
  for (const ph of phones) {
    const idx = members.findIndex((m) => normalizePhoneDigits(m.phone) === ph);
    if (idx >= 0) return idx;
  }

  const cccds = [res.cccdNumber, prev?.cccdNumber]
    .map((v) => normalizeIdNumber(v))
    .filter((v) => v.length >= 6);
  for (const idNo of cccds) {
    const idx = members.findIndex((m) => normalizeIdNumber(m.cccdNumber) === idNo);
    if (idx >= 0) return idx;
  }

  const names = [prev?.tenantName, res.tenantName]
    .map((v) => foldVietnameseText(v || ''))
    .filter(Boolean);
  for (const name of names) {
    const idx = members.findIndex((m) => {
      if (foldVietnameseText(m.fullName) !== name) return false;
      const mPhone = normalizePhoneDigits(m.phone);
      if (phones.length > 0 && mPhone.length >= 7 && !phones.includes(mPhone)) {
        return false;
      }
      const mCccd = normalizeIdNumber(m.cccdNumber);
      if (cccds.length > 0 && mCccd.length >= 6 && !cccds.includes(mCccd)) {
        return false;
      }
      return true;
    });
    if (idx >= 0) return idx;
  }

  return -1;
}

export function normalizeHcmcDistrict(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const folded = foldVietnameseText(trimmed);

  for (const d of HCMC_DISTRICTS) {
    if (foldVietnameseText(d) === folded) return d;
  }

  return inferHcmcDistrict(trimmed, '') || trimmed;
}

export function inferHcmcDistrict(address?: string, name?: string): string {
  const combined = `${address || ''} ${name || ''}`.trim();
  if (!combined) return '';

  const checkSource = (text: string): string => {
    const folded = foldVietnameseText(text);
    if (!folded) return '';

    // 1. Named districts (accent-insensitive, full names first)
    if (/\bgo\s*vap\b/.test(folded)) return 'Gò Vấp';
    if (/\bbinh\s*thanh\b/.test(folded)) return 'Bình Thạnh';
    if (/\bphu\s*nhuan\b/.test(folded)) return 'Phú Nhuận';
    if (/\btan\s*binh\b/.test(folded)) return 'Tân Bình';
    if (/\btan\s*phu\b/.test(folded)) return 'Tân Phú';
    if (/\bbinh\s*tan\b/.test(folded)) return 'Bình Tân';
    if (/\bthu\s*duc\b/.test(folded)) return 'TP. Thủ Đức';
    if (/\b(hoc\s*mon|binh\s*chanh|nha\s*be|cu\s*chi|can\s*gio)\b/.test(folded)) {
      return 'Hóc Môn / Bình Chánh / Nhà Bè';
    }

    // 2. Numbered districts (match 10, 11, 12 before 1; require q/quan prefix to avoid matching P.2, P.10 wards)
    const numMatch = folded.match(/\b(?:quan|q)\.?\s*(10|11|12|1|2|3|4|5|6|7|8|9)\b/);
    if (numMatch) {
      const num = numMatch[1];
      if (num === '2' || num === '9') return 'TP. Thủ Đức';
      return `Quận ${num}`;
    }

    // 3. Common shorthand prefixes in building names like "GV. 223 DQH", "BT - 48 NGT", "PN."
    if (/(?:^|[\s\-—–/])gv(?:\.|\b)/.test(folded)) return 'Gò Vấp';
    if (/(?:^|[\s\-—–/])bt(?:\.|\b)/.test(folded)) return 'Bình Thạnh';
    if (/(?:^|[\s\-—–/])pn(?:\.|\b)/.test(folded)) return 'Phú Nhuận';
    if (/(?:^|[\s\-—–/])tb(?:\.|\b)/.test(folded)) return 'Tân Bình';
    if (/(?:^|[\s\-—–/])td(?:\.|\b)/.test(folded)) return 'TP. Thủ Đức';

    // 4. Unambiguous street fallbacks
    if (/\bduong\s*quang\s*ham\b|\bdqh\b/.test(folded)) return 'Gò Vấp';
    if (/\bphan\s*xich\s*long\b/.test(folded)) return 'Phú Nhuận';
    if (/\bnguyen\s*gia\s*tri\b/.test(folded)) return 'Bình Thạnh';

    return '';
  };

  // Prefer address over name when explicit district is present in address
  return checkSource(address || '') || checkSource(name || '') || checkSource(combined);
}

export function getEffectiveBuildingDistrict(building?: Pick<Building, 'district' | 'address' | 'name'> | null): string {
  if (!building) return '';
  if (building.district && building.district.trim()) {
    return normalizeHcmcDistrict(building.district);
  }
  return inferHcmcDistrict(building.address, building.name);
}

export function formatVND(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value || 0)) + ' đ';
}

export function normalizeBuildingWaterMode(raw?: unknown): WaterMode {
  if (raw === 'per_person') return 'per_person';
  if (raw === 'per_room' || raw === 'fixed_monthly') return 'per_room';
  return 'meter';
}

export function normalizeRoomWaterBillingMode(raw?: unknown): RoomWaterBillingMode {
  if (raw === 'meter') return 'meter';
  if (raw === 'per_person') return 'per_person';
  if (raw === 'fixed_monthly' || raw === 'per_room') return 'fixed_monthly';
  return 'building_default';
}

export function formatBuildingWaterDefaultLabel(
  building?: Pick<
    Building,
    'waterMode' | 'defaultWaterPrice' | 'waterPerPersonPrice' | 'waterPerRoomPrice'
  > | null
): string {
  const mode = normalizeBuildingWaterMode(building?.waterMode);
  if (mode === 'per_person') {
    return `${formatVND(building?.waterPerPersonPrice ?? 100000)}/người`;
  }
  if (mode === 'per_room') {
    return `${formatVND(building?.waterPerRoomPrice ?? 150000)}/phòng`;
  }
  return `${formatVND(building?.defaultWaterPrice ?? 22000)}/m³`;
}

export function resolveRoomWaterConfig(
  room: Room,
  building?: Building
): {
  mode: WaterMode;
  roomBillingMode: RoomWaterBillingMode;
  unitPrice: number;
  isCustomMode: boolean;
  isCustomPrice: boolean;
} {
  const buildingMode: WaterMode = normalizeBuildingWaterMode(building?.waterMode);
  const roomBillingMode: RoomWaterBillingMode = normalizeRoomWaterBillingMode(
    room.waterBillingType ?? room.waterBillingMode
  );
  const mode: WaterMode =
    roomBillingMode === 'building_default'
      ? buildingMode
      : roomBillingMode === 'fixed_monthly'
        ? 'per_room'
        : roomBillingMode;

  const buildingUnitPrice =
    mode === 'per_person'
      ? (building?.waterPerPersonPrice ?? 100000)
      : mode === 'per_room'
        ? (building?.waterPerRoomPrice ?? 150000)
        : (building?.defaultWaterPrice ?? 22000);

  const hasCustomPrice =
    roomBillingMode !== 'building_default' &&
    room.customWaterPrice !== undefined &&
    room.customWaterPrice !== null &&
    room.customWaterPrice >= 0;

  const hasLegacyOverride =
    room.waterUnitPriceOverride !== undefined &&
    room.waterUnitPriceOverride !== null &&
    room.waterUnitPriceOverride >= 0;

  const unitPrice = hasCustomPrice
    ? Math.max(0, Number(room.customWaterPrice) || 0)
    : hasLegacyOverride && mode === 'per_person'
      ? Math.max(0, Number(room.waterUnitPriceOverride) || 0)
      : buildingUnitPrice;

  return {
    mode,
    roomBillingMode,
    unitPrice,
    isCustomMode: roomBillingMode !== 'building_default',
    isCustomPrice: hasCustomPrice,
  };
}

export function calculateRoomParkingFee(
  room: Room,
  building?: Building
): {
  vehicleCount: number;
  freeVehicles: number;
  chargeableVehicles: number;
  unitFee: number;
  parkingFee: number;
} {
  const vehicleCount = getEffectiveVehicleCount(room);
  const freeVehicles = Math.max(
    0,
    Math.round(Number(building?.freeVehiclesPerRoom ?? 0) || 0)
  );
  const unitFee = Math.max(
    0,
    Number(building?.vehicleFee ?? building?.defaultParkingFee ?? 0) || 0
  );
  const chargeableVehicles = Math.max(0, vehicleCount - freeVehicles);
  const parkingFee = chargeableVehicles * unitFee;
  return { vehicleCount, freeVehicles, chargeableVehicles, unitFee, parkingFee };
}

export function formatDotNumberInput(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN');
}

export function parseDotNumberInput(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
  }
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Math.max(0, Math.round(Number(digits) || 0));
}

export interface EffectiveRoomRentInfo {
  effectiveRent: number;
  originalRent: number;
  isPromoActive: boolean;
  promoRentAmount: number;
  promoStartDate: string;
  promoEndDate: string;
  promoStatus: 'none' | 'active' | 'upcoming' | 'expired';
}

export function resolveEffectiveRoomRent(
  room: Pick<Room, 'rentPrice' | 'promoStartDate' | 'promoEndDate' | 'promoRentAmount'>,
  targetDateOrMonthKey?: string
): EffectiveRoomRentInfo {
  const originalRent = Math.max(0, Math.round(Number(room.rentPrice) || 0));
  const promoRentAmount = Math.max(0, Math.round(Number(room.promoRentAmount) || 0));
  const promoStartDate = (room.promoStartDate || '').trim();
  const promoEndDate = (room.promoEndDate || '').trim();

  if (promoRentAmount <= 0 || (!promoStartDate && !promoEndDate)) {
    return {
      effectiveRent: originalRent,
      originalRent,
      isPromoActive: false,
      promoRentAmount: 0,
      promoStartDate,
      promoEndDate,
      promoStatus: 'none',
    };
  }

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const ref = (targetDateOrMonthKey || todayIso).trim();

  const lowerBound = promoStartDate && /^\d{4}-\d{2}-\d{2}$/.test(promoStartDate) ? promoStartDate : '0000-01-01';
  const upperBound = promoEndDate && /^\d{4}-\d{2}-\d{2}$/.test(promoEndDate) ? promoEndDate : '9999-12-31';

  if (lowerBound > upperBound) {
    return {
      effectiveRent: originalRent,
      originalRent,
      isPromoActive: false,
      promoRentAmount,
      promoStartDate,
      promoEndDate,
      promoStatus: 'none',
    };
  }

  let isMatched = false;
  let promoStatus: 'none' | 'active' | 'upcoming' | 'expired' = 'none';

  if (/^\d{4}-\d{2}$/.test(ref)) {
    const [yStr, mStr] = ref.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const lastDay = new Date(year, month, 0).getDate();
    const monthStart = `${ref}-01`;
    const monthEnd = `${ref}-${String(lastDay).padStart(2, '0')}`;
    isMatched = monthEnd >= lowerBound && monthStart <= upperBound;
    if (isMatched) {
      promoStatus = 'active';
    } else if (monthEnd < lowerBound) {
      promoStatus = 'upcoming';
    } else {
      promoStatus = 'expired';
    }
  } else {
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(ref) ? ref : todayIso;
    isMatched = dateKey >= lowerBound && dateKey <= upperBound;
    if (isMatched) {
      promoStatus = 'active';
    } else if (dateKey < lowerBound) {
      promoStatus = 'upcoming';
    } else {
      promoStatus = 'expired';
    }
  }

  return {
    effectiveRent: isMatched ? promoRentAmount : originalRent,
    originalRent,
    isPromoActive: isMatched,
    promoRentAmount,
    promoStartDate,
    promoEndDate,
    promoStatus,
  };
}

export function calculateRoomMonthlyTotal(
  room: Room,
  building?: Building,
  targetDateOrMonthKey?: string
): {
  effectiveRent: number;
  originalRent: number;
  isPromoActive: boolean;
  elecUsed: number;
  elecCost: number;
  waterUsed: number;
  waterCost: number;
  waterMode: WaterMode;
  waterUnitPrice: number;
  occupants: number;
  total: number;
} {
  const rentInfo = resolveEffectiveRoomRent(room, targetDateOrMonthKey);
  const elecPrice = building?.defaultElecPrice ?? 3800;
  const waterConfig = resolveRoomWaterConfig(room, building);
  const waterMode = waterConfig.mode;
  const waterUnitPrice = waterConfig.unitPrice;
  const occupants = getEffectiveOccupants(room);
  const billingOccupants =
    room.waterQuota !== undefined && room.waterQuota >= 0
      ? room.waterQuota
      : occupants;

  const elecUsed = Math.max(0, (room.elecNew || 0) - (room.elecOld || 0));
  const waterUsed = Math.max(0, (room.waterNew || 0) - (room.waterOld || 0));
  const autoElecCost = elecUsed * elecPrice;
  const elecCost =
    room.elecCostOverride !== undefined && room.elecCostOverride >= 0
      ? room.elecCostOverride
      : autoElecCost;
  const autoWaterCost =
    waterMode === 'per_person'
      ? billingOccupants * waterUnitPrice
      : waterMode === 'per_room'
        ? waterUnitPrice
        : waterUsed * waterUnitPrice;
  const waterCost =
    room.waterCostOverride !== undefined && room.waterCostOverride >= 0
      ? room.waterCostOverride
      : autoWaterCost;
  const total =
    rentInfo.effectiveRent +
    elecCost +
    waterCost +
    (room.serviceFee || 0) +
    (room.parkingFee || 0);

  return {
    effectiveRent: rentInfo.effectiveRent,
    originalRent: rentInfo.originalRent,
    isPromoActive: rentInfo.isPromoActive,
    elecUsed,
    elecCost,
    waterUsed,
    waterCost,
    waterMode,
    waterUnitPrice,
    occupants: billingOccupants,
    total,
  };
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getDaysUntil(dateStr: string): number | null {
  const clean = (dateStr || '').trim();
  if (!clean) return null;
  const match = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) {
    return null;
  }
  const target = new Date(year, month - 1, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export interface BuildingAlertsSummary {
  leaseDaysLeft: number | null;
  leaseAlertLabel: string | null;
  leaseSeverity: 'none' | 'warning' | 'danger';
  pcccWarningCount: number;
  pcccExpiredCount: number;
  pcccAlertLabel: string | null;
  hasAnyWarning: boolean;
}

export function getBuildingAlerts(building: Building): BuildingAlertsSummary {
  const leaseDaysLeft = getDaysUntil(building.leaseEnd);
  let leaseAlertLabel: string | null = null;
  let leaseSeverity: 'none' | 'warning' | 'danger' = 'none';

  if (leaseDaysLeft !== null) {
    if (leaseDaysLeft < 0) {
      leaseSeverity = 'danger';
      leaseAlertLabel = `HĐ nguyên căn quá hạn ${Math.abs(leaseDaysLeft)} ngày`;
    } else if (leaseDaysLeft === 0) {
      leaseSeverity = 'danger';
      leaseAlertLabel = 'HĐ nguyên căn hết hạn hôm nay';
    } else if (leaseDaysLeft <= 30) {
      leaseSeverity = 'danger';
      leaseAlertLabel = `HĐ nguyên căn còn ${leaseDaysLeft} ngày`;
    } else if (leaseDaysLeft <= 60) {
      leaseSeverity = 'warning';
      leaseAlertLabel = `HĐ nguyên căn còn ${leaseDaysLeft} ngày`;
    }
  }

  let pcccWarningCount = 0;
  let pcccExpiredCount = 0;
  let nearestPcccDays: number | null = null;

  (building.pcccItems || []).forEach((item) => {
    const d = getDaysUntil(item.expiryDate);
    if (d !== null && d <= 30) {
      pcccWarningCount += 1;
      if (d < 0) pcccExpiredCount += 1;
      if (nearestPcccDays === null || d < nearestPcccDays) {
        nearestPcccDays = d;
      }
    }
  });

  let pcccAlertLabel: string | null = null;
  if (pcccExpiredCount > 0) {
    pcccAlertLabel = `${pcccExpiredCount} thiết bị PCCC quá hạn kiểm định`;
  } else if (pcccWarningCount > 0 && nearestPcccDays !== null) {
    pcccAlertLabel = `${pcccWarningCount} thiết bị PCCC sắp đến hạn (${nearestPcccDays} ngày)`;
  }

  return {
    leaseDaysLeft,
    leaseAlertLabel,
    leaseSeverity,
    pcccWarningCount,
    pcccExpiredCount,
    pcccAlertLabel,
    hasAnyWarning: leaseSeverity !== 'none' || pcccWarningCount > 0,
  };
}

export interface ResidenceWarning {
  isExpired: boolean;
  daysLeft: number;
  label: string;
  shortLabel: string;
}

export function getResidenceWarning(room: Room): ResidenceWarning | null {
  if (!room.residenceExpiry || room.status === 'vacant' || room.status === 'maintenance') {
    return null;
  }
  const daysLeft = getDaysUntil(room.residenceExpiry);
  if (daysLeft === null || daysLeft > 15) {
    return null;
  }

  if (daysLeft < 0) {
    const overdue = Math.abs(daysLeft);
    return {
      isExpired: true,
      daysLeft,
      label: `Quá hạn tạm trú ${overdue} ngày`,
      shortLabel: `Quá hạn ${overdue}n`,
    };
  }

  if (daysLeft === 0) {
    return {
      isExpired: true,
      daysLeft: 0,
      label: 'Hết hạn tạm trú hôm nay',
      shortLabel: 'Hết hạn TT',
    };
  }

  return {
    isExpired: false,
    daysLeft,
    label: `Sắp hết hạn tạm trú (${daysLeft} ngày)`,
    shortLabel: `Tạm trú ${daysLeft}n`,
  };
}

export function countRoomVehicles(members: RoomMember[]): number {
  return members.filter(
    (m) =>
      Boolean(m.licensePlate?.trim()) ||
      (Boolean(m.vehicleType?.trim()) && m.vehicleType.trim() !== 'Không có xe')
  ).length;
}

export function getEffectiveOccupants(room: Room): number {
  if (Array.isArray(room.members) && room.members.length > 0) {
    return room.members.length;
  }
  if (room.status === 'vacant' || room.status === 'maintenance') {
    return 0;
  }
  return Math.max(1, Number(room.occupants) || 1);
}

export function getEffectiveVehicleCount(room: Room): number {
  if (Array.isArray(room.members) && room.members.length > 0) {
    return countRoomVehicles(room.members);
  }
  if (room.status === 'vacant' || room.status === 'maintenance') {
    return 0;
  }
  return Math.max(0, Number(room.vehicleCount) || 0);
}

export function getRoomPaymentStatus(room: Room): RoomPaymentStatus {
  if (room.paymentStatus === 'paid' || room.paymentStatus === 'upcoming' || room.paymentStatus === 'debt') {
    if (room.isPaidThisMonth && room.paymentStatus !== 'paid') return 'paid';
    if (!room.isPaidThisMonth && room.paymentStatus === 'paid') return 'upcoming';
    return room.paymentStatus;
  }
  return room.isPaidThisMonth ? 'paid' : 'upcoming';
}

export function normalizeBillingDay(value?: number): number {
  const n = Math.round(Number(value) || 5);
  return Math.min(31, Math.max(1, n));
}

export type RoomBillingDueState = 'paid' | 'due_soon' | 'overdue' | 'upcoming';

export interface RoomBillingDueInfo {
  state: RoomBillingDueState;
  billingDay: number;
  effectiveDay: number;
  daysLeft: number;
  label: string;
  shortLabel: string;
}

export function getRoomBillingDueInfo(
  room: Room,
  referenceDate: Date = new Date(),
  fallbackBillingDay?: number
): RoomBillingDueInfo | null {
  const hasActiveOccupancy =
    room.status === 'occupied' ||
    room.status === 'expiring' ||
    room.isPaidThisMonth ||
    Boolean(room.tenantName?.trim());

  if (!hasActiveOccupancy) {
    return null;
  }

  const billingDay = normalizeBillingDay(room.billingDay ?? fallbackBillingDay ?? 5);
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const effectiveDay = Math.min(billingDay, daysInMonth);

  const today = new Date(year, month, referenceDate.getDate());
  const dueDate = new Date(year, month, effectiveDay);
  const daysLeft = Math.round((dueDate.getTime() - today.getTime()) / 86400000);

  const paymentStatus = getRoomPaymentStatus(room);

  if (paymentStatus === 'paid') {
    return {
      state: 'paid',
      billingDay,
      effectiveDay,
      daysLeft,
      label: `Đã thu kỳ tháng ${month + 1} (Ngày ${effectiveDay})`,
      shortLabel: 'Đã thu',
    };
  }

  if (daysLeft < 0) {
    const overdue = Math.abs(daysLeft);
    return {
      state: 'overdue',
      billingDay,
      effectiveDay,
      daysLeft,
      label: `Quá hạn thu ${overdue} ngày (Ngày ${effectiveDay})`,
      shortLabel: `Quá hạn ${overdue} ngày`,
    };
  }

  if (paymentStatus === 'debt') {
    return {
      state: 'overdue',
      billingDay,
      effectiveDay,
      daysLeft,
      label: `Nợ / Chưa thu (Hạn ngày ${effectiveDay})`,
      shortLabel: 'Quá hạn / Nợ',
    };
  }

  if (daysLeft <= 5) {
    return {
      state: 'due_soon',
      billingDay,
      effectiveDay,
      daysLeft,
      label:
        daysLeft === 0
          ? `Hôm nay tới kỳ thu (Ngày ${effectiveDay})`
          : `Còn ${daysLeft} ngày tới kỳ thu (Ngày ${effectiveDay})`,
      shortLabel:
        daysLeft === 0 ? 'Hôm nay tới kỳ thu' : `Còn ${daysLeft} ngày tới kỳ`,
    };
  }

  return {
    state: 'upcoming',
    billingDay,
    effectiveDay,
    daysLeft,
    label: `Kỳ thu ngày ${effectiveDay} hàng tháng (còn ${daysLeft} ngày)`,
    shortLabel: `Thu ngày ${effectiveDay}`,
  };
}

export interface ContractExpiryInfo {
  daysLeft: number | null;
  label: string;
  shortLabel: string;
  isWarning: boolean;
  isOverdue: boolean;
}

export function getContractExpiryInfo(room: Room): ContractExpiryInfo | null {
  if ((room.status === 'vacant' || room.status === 'maintenance') && !room.contractEnd) {
    return null;
  }
  if (!room.contractEnd) {
    return {
      daysLeft: null,
      label: 'Chưa có ngày hết hạn HĐ',
      shortLabel: 'Chưa có HĐ',
      isWarning: false,
      isOverdue: false,
    };
  }
  const daysLeft = getDaysUntil(room.contractEnd);
  if (daysLeft === null) return null;

  if (daysLeft < 0) {
    const overdue = Math.abs(daysLeft);
    return {
      daysLeft,
      label: `Quá hạn HĐ ${overdue} ngày`,
      shortLabel: `Quá hạn ${overdue} ngày`,
      isWarning: true,
      isOverdue: true,
    };
  }
  if (daysLeft === 0) {
    return {
      daysLeft: 0,
      label: 'Hết hạn HĐ hôm nay',
      shortLabel: 'Hết hạn hôm nay',
      isWarning: true,
      isOverdue: true,
    };
  }
  if (daysLeft <= 30) {
    return {
      daysLeft,
      label: `Sắp hết hạn HĐ (còn ${daysLeft} ngày)`,
      shortLabel: `Còn ${daysLeft} ngày`,
      isWarning: true,
      isOverdue: false,
    };
  }
  return {
    daysLeft,
    label: `Còn ${daysLeft} ngày`,
    shortLabel: `Còn ${daysLeft} ngày`,
    isWarning: false,
    isOverdue: false,
  };
}

export const ACCOUNT_ROLE_META: Record<
  AccountRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
  }
> = {
  super_admin: {
    label: 'Quản trị viên',
    shortLabel: 'Quản trị viên',
    description: 'Quản trị toàn bộ hệ thống và tài khoản người dùng.',
    badgeClass: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]',
  },
  admin: {
    label: 'Admin (Quản trị viên)',
    shortLabel: 'Admin',
    description: 'Quản trị vận hành toàn hệ thống, hợp đồng gốc và tài khoản nhân sự (không tự động xem doanh thu/lợi nhuận & cổ đông).',
    badgeClass: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]',
  },
  manager: {
    label: 'Quản lý vận hành',
    shortLabel: 'Quản lý',
    description: 'Quản lý tòa nhà, phòng, khách thuê, tạm trú và tài sản thiết bị.',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  accountant: {
    label: 'Kế toán / Thu tiền',
    shortLabel: 'Kế toán',
    description: 'Theo dõi thu chi, lợi nhuận, chốt điện nước và cập nhật trạng thái thu tiền.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  staff: {
    label: 'NV chốt điện nước & tạm trú',
    shortLabel: 'Nhân viên',
    description: 'Chốt chỉ số điện nước, cập nhật thành viên/xe, tạm trú và kiểm tra tài sản.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  seo_leader: {
    label: 'Trưởng nhóm SEO',
    shortLabel: 'Trưởng nhóm SEO',
    description: 'Khóa cứng Trang thông tin SEO theo phạm vi tòa nhà được cấp và quản lý nhóm Thành viên SEO riêng.',
    badgeClass: 'bg-[#E6F7F8] text-[#0B8A93] border-[#0FA9B3]/45',
  },
  seo: {
    label: 'Thành viên SEO',
    shortLabel: 'Thành viên SEO',
    description: 'Khóa cứng trang Thông tin SEO: xem phòng trống mở SEO, ảnh HD, hoa hồng, copy tin và sửa hồ sơ cá nhân.',
    badgeClass: 'bg-[#FEF3C7]/85 text-[#B45309] border-[#F59E0B]/40',
  },
  viewer: {
    label: 'Chỉ xem / Cộng tác viên SEO',
    shortLabel: 'CTV SEO',
    description: 'Tự động khóa cứng trang Thông tin SEO theo phạm vi tòa nhà được cấp, ẩn toàn bộ dữ liệu nội bộ.',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  shareholder: {
    label: 'Cổ đông',
    shortLabel: 'Cổ đông',
    description: 'Nhóm cổ đông gốc / đồng sáng lập. Tự động vào Cổng Cổ đông (Báo cáo Góp vốn, Dự án mới, Tài khoản của tôi).',
    badgeClass: 'bg-[#E6F7F8] text-[#0B8A93] border-[#0FA9B3]/50',
  },
  shareholder_1: {
    label: 'Cổ đông 1',
    shortLabel: 'Cổ đông 1',
    description: 'Nhóm cổ đông tiếp theo. Chỉ xem vốn & lãi cá nhân; Admin có thể bật quyền quản lý tài khoản Cổ đông 2.',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  shareholder_2: {
    label: 'Cổ đông 2',
    shortLabel: 'Cổ đông 2',
    description: 'Nhóm cổ đông tuyến sau. Chỉ truy cập Cổng Cổ đông để xem đúng vốn góp & lợi nhuận của bản thân.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  tenant: {
    label: 'Người thuê phòng',
    shortLabel: 'Người thuê',
    description: 'Chỉ truy cập 3 chức năng: Báo cáo sự cố/Bảo trì của phòng mình, xem Nội quy tòa nhà (chỉ đọc) và Tài khoản của tôi.',
    badgeClass: 'bg-[#E6F7F8] text-[#0B8A93] border-[#0FA9B3]/45',
  },
};

export function getDefaultPermissionsForRole(role: AccountRole): AccountPermissions {
  switch (role) {
    case 'super_admin':
      return {
        overview: { view: true, viewProfitAndExpenses: true },
        buildings: { view: true, create: true, edit: true, delete: true, viewLandlordAndLease: true },
        rooms: {
          view: true,
          create: true,
          edit: true,
          delete: true,
          updatePayment: true,
          editMembers: true,
          calculateBilling: true,
        },
        residence: { view: true, create: true, edit: true, delete: true },
        assets: { view: true, create: true, edit: true, delete: true },
        documents: { view: true, create: true, delete: true },
        seo: { view: true },
        accounts: { manage: true },
      };
    case 'admin':
      return {
        overview: { view: true, viewProfitAndExpenses: false },
        buildings: { view: true, create: true, edit: true, delete: true, viewLandlordAndLease: true },
        rooms: {
          view: true,
          create: true,
          edit: true,
          delete: true,
          updatePayment: true,
          editMembers: true,
          calculateBilling: true,
        },
        residence: { view: true, create: true, edit: true, delete: true },
        assets: { view: true, create: true, edit: true, delete: true },
        documents: { view: true, create: true, delete: true },
        seo: { view: true },
        accounts: { manage: true },
      };
    case 'manager':
      return {
        overview: { view: true, viewProfitAndExpenses: false },
        buildings: { view: true, create: false, edit: true, delete: false, viewLandlordAndLease: false },
        rooms: {
          view: true,
          create: true,
          edit: true,
          delete: false,
          updatePayment: true,
          editMembers: true,
          calculateBilling: true,
        },
        residence: { view: true, create: true, edit: true, delete: false },
        assets: { view: true, create: true, edit: true, delete: false },
        documents: { view: true, create: true, delete: false },
        seo: { view: true },
        accounts: { manage: false },
      };
    case 'accountant':
      return {
        overview: { view: true, viewProfitAndExpenses: true },
        buildings: { view: true, create: false, edit: false, delete: false, viewLandlordAndLease: false },
        rooms: {
          view: true,
          create: false,
          edit: false,
          delete: false,
          updatePayment: true,
          editMembers: false,
          calculateBilling: true,
        },
        residence: { view: true, create: false, edit: false, delete: false },
        assets: { view: true, create: false, edit: false, delete: false },
        documents: { view: true, create: false, delete: false },
        seo: { view: false },
        accounts: { manage: false },
      };
    case 'staff':
      return {
        overview: { view: true, viewProfitAndExpenses: false },
        buildings: { view: true, create: false, edit: false, delete: false, viewLandlordAndLease: false },
        rooms: {
          view: true,
          create: false,
          edit: false,
          delete: false,
          updatePayment: false,
          editMembers: true,
          calculateBilling: true,
        },
        residence: { view: true, create: true, edit: true, delete: false },
        assets: { view: true, create: false, edit: true, delete: false },
        documents: { view: true, create: true, delete: false },
        seo: { view: true },
        accounts: { manage: false },
      };
    case 'shareholder':
    case 'shareholder_1':
    case 'shareholder_2':
    case 'tenant':
      return {
        overview: { view: false, viewProfitAndExpenses: false },
        buildings: { view: false, create: false, edit: false, delete: false, viewLandlordAndLease: false },
        rooms: {
          view: false,
          create: false,
          edit: false,
          delete: false,
          updatePayment: false,
          editMembers: false,
          calculateBilling: false,
        },
        residence: { view: false, create: false, edit: false, delete: false },
        assets: { view: false, create: false, edit: false, delete: false },
        documents: { view: false, create: false, delete: false },
        seo: { view: false },
        accounts: { manage: false },
      };
    case 'seo_leader':
    case 'seo':
    case 'viewer':
    default:
      return {
        overview: { view: false, viewProfitAndExpenses: false },
        buildings: { view: false, create: false, edit: false, delete: false, viewLandlordAndLease: false },
        rooms: {
          view: false,
          create: false,
          edit: false,
          delete: false,
          updatePayment: false,
          editMembers: false,
          calculateBilling: false,
        },
        residence: { view: false, create: false, edit: false, delete: false },
        assets: { view: false, create: false, edit: false, delete: false },
        documents: { view: false, create: false, delete: false },
        seo: { view: true },
        accounts: { manage: false },
      };
  }
}

export function hasAnyManagementPermission(
  permissions?: Partial<AccountPermissions> | null
): boolean {
  if (!permissions) return false;
  return Boolean(
    permissions.overview?.view ||
      permissions.overview?.viewProfitAndExpenses ||
      permissions.buildings?.view ||
      permissions.buildings?.create ||
      permissions.buildings?.edit ||
      permissions.buildings?.delete ||
      permissions.buildings?.viewLandlordAndLease ||
      permissions.rooms?.view ||
      permissions.rooms?.create ||
      permissions.rooms?.edit ||
      permissions.rooms?.delete ||
      permissions.rooms?.updatePayment ||
      permissions.rooms?.editMembers ||
      permissions.rooms?.calculateBilling ||
      permissions.residence?.view ||
      permissions.residence?.create ||
      permissions.residence?.edit ||
      permissions.residence?.delete ||
      permissions.assets?.view ||
      permissions.assets?.create ||
      permissions.assets?.edit ||
      permissions.assets?.delete ||
      permissions.accounts?.manage
  );
}

export function normalizeAccountPermissions(
  role: AccountRole,
  raw?: Partial<AccountPermissions> | null
): AccountPermissions {
  const base = getDefaultPermissionsForRole(role);
  if (
    role === 'seo_leader' ||
    role === 'seo' ||
    role === 'viewer' ||
    role === 'tenant'
  ) {
    return base;
  }
  if (!raw) return base;
  const normalized: AccountPermissions = {
    overview: {
      view: raw.overview?.view ?? base.overview.view,
      viewProfitAndExpenses:
        role === 'super_admin'
          ? true
          : role === 'admin'
            ? false
            : (raw.overview?.viewProfitAndExpenses ?? base.overview.viewProfitAndExpenses),
    },
    buildings: {
      view: raw.buildings?.view ?? base.buildings.view,
      create: raw.buildings?.create ?? base.buildings.create,
      edit: raw.buildings?.edit ?? base.buildings.edit,
      delete: raw.buildings?.delete ?? base.buildings.delete,
      viewLandlordAndLease:
        raw.buildings?.viewLandlordAndLease ?? base.buildings.viewLandlordAndLease,
    },
    rooms: {
      view: raw.rooms?.view ?? base.rooms.view,
      create: raw.rooms?.create ?? base.rooms.create,
      edit: raw.rooms?.edit ?? base.rooms.edit,
      delete: raw.rooms?.delete ?? base.rooms.delete,
      updatePayment: raw.rooms?.updatePayment ?? base.rooms.updatePayment,
      editMembers: raw.rooms?.editMembers ?? base.rooms.editMembers,
      calculateBilling: raw.rooms?.calculateBilling ?? base.rooms.calculateBilling,
    },
    residence: {
      view: raw.residence?.view ?? base.residence.view,
      create: raw.residence?.create ?? base.residence.create,
      edit: raw.residence?.edit ?? base.residence.edit,
      delete: raw.residence?.delete ?? base.residence.delete,
    },
    assets: {
      view: raw.assets?.view ?? base.assets.view,
      create: raw.assets?.create ?? base.assets.create,
      edit: raw.assets?.edit ?? base.assets.edit,
      delete: raw.assets?.delete ?? base.assets.delete,
    },
    documents: {
      view: raw.documents?.view ?? base.documents?.view ?? true,
      create: raw.documents?.create ?? base.documents?.create ?? false,
      delete: raw.documents?.delete ?? base.documents?.delete ?? false,
    },
    seo: {
      view: raw.seo?.view ?? base.seo?.view ?? (role !== 'accountant'),
    },
    accounts: {
      manage: role === 'super_admin' || role === 'admin',
    },
  };

  if (
    role !== 'super_admin' &&
    role !== 'admin' &&
    !hasAnyManagementPermission(normalized) &&
    normalized.seo?.view === true
  ) {
    normalized.documents = { view: false, create: false, delete: false };
  }

  return normalized;
}

export function isSuperAdminAccount(
  account?: Pick<StaffAccount, 'id' | 'role' | 'username' | 'isSuperAdmin'> | null
): boolean {
  if (!account) return false;
  return (
    account.role === 'super_admin' ||
    account.isSuperAdmin === true ||
    account.id === 'acc_admin' ||
    (account.username || '').trim().toLowerCase() === 'admin'
  );
}

export function isAdminOrSuperAdmin(
  account?: Pick<StaffAccount, 'id' | 'role' | 'username' | 'isSuperAdmin'> | null
): boolean {
  if (!account) return false;
  return isSuperAdminAccount(account) || account.role === 'admin';
}

export function canEditFinance(
  account?: Pick<StaffAccount, 'id' | 'role' | 'username' | 'isSuperAdmin'> | null
): boolean {
  if (!account) return false;
  const role = String(account.role || '')
    .trim()
    .toLowerCase();
  return (
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'superadmin' ||
    isSuperAdminAccount(account)
  );
}

export function isSeoTeamLeader(
  account?: Pick<StaffAccount, 'role'> | null
): boolean {
  return account?.role === 'seo_leader';
}

export const SHAREHOLDER_ROLES: readonly AccountRole[] = [
  'shareholder',
  'shareholder_1',
  'shareholder_2',
];

export function isShareholderRole(role?: string | null): boolean {
  return role === 'shareholder' || role === 'shareholder_1' || role === 'shareholder_2';
}

export function isShareholderRoleAccount(
  account?: Pick<StaffAccount, 'id' | 'role' | 'username' | 'isSuperAdmin'> | null
): boolean {
  if (!account) return false;
  if (isAdminOrSuperAdmin(account)) return false;
  return isShareholderRole(account.role);
}

export function canAccountManageSubShareholders(
  account?: Pick<
    StaffAccount,
    'id' | 'role' | 'username' | 'isSuperAdmin' | 'canManageSubShareholders'
  > | null
): boolean {
  if (!account) return false;
  if (isAdminOrSuperAdmin(account)) return true;
  return account.role === 'shareholder' && account.canManageSubShareholders === true;
}

export function getAllowedManagedShareholderRoles(
  account?: Pick<
    StaffAccount,
    'id' | 'role' | 'username' | 'isSuperAdmin' | 'canManageShareholder2' | 'canManageSubShareholders'
  > | null
): Array<'shareholder_1' | 'shareholder_2'> {
  if (!account) return [];
  if (isAdminOrSuperAdmin(account)) return ['shareholder_1', 'shareholder_2'];
  if (account.role === 'shareholder' && account.canManageSubShareholders === true) {
    return ['shareholder_1', 'shareholder_2'];
  }
  if (account.role === 'shareholder_1' && account.canManageShareholder2 === true) {
    return ['shareholder_2'];
  }
  return [];
}

export function canAccountManageShareholder2(
  account?: Pick<
    StaffAccount,
    'id' | 'role' | 'username' | 'isSuperAdmin' | 'canManageShareholder2' | 'canManageSubShareholders'
  > | null
): boolean {
  return getAllowedManagedShareholderRoles(account).length > 0;
}

export type AccountPortalKind = 'admin' | 'tenant' | 'shareholder' | 'seo' | 'staff';

/**
 * Detects tenant accounts robustly — including legacy/corrupted Firestore docs
 * whose `role` was blank or accidentally saved as `viewer` / `seo` / `seo_member`.
 * Never coerces explicit admin/manager/accountant/staff/seo_leader/shareholder roles.
 */
export function hasTenantAccountMarkers(
  account?: {
    id?: string | null;
    accountId?: string | null;
    role?: string | null;
    roleLabel?: string | null;
    linkedRoomId?: string | null;
    linkedMemberId?: string | null;
    note?: string | null;
  } | null
): boolean {
  if (!account) return false;
  const foldedRole = String(account.role || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

  if (
    foldedRole === 'super admin' ||
    foldedRole === 'super_admin' ||
    foldedRole === 'superadmin' ||
    foldedRole === 'admin' ||
    foldedRole === 'manager' ||
    foldedRole === 'accountant' ||
    foldedRole === 'staff' ||
    foldedRole === 'seo_leader' ||
    foldedRole === 'seo leader' ||
    foldedRole === 'shareholder' ||
    foldedRole === 'shareholder_1' ||
    foldedRole === 'shareholder_2' ||
    foldedRole.includes('co dong') ||
    foldedRole.includes('truong nhom seo')
  ) {
    return false;
  }

  if (
    foldedRole === 'tenant' ||
    foldedRole.includes('nguoi thue') ||
    foldedRole.includes('khach thue')
  ) {
    return true;
  }

  const accId = String(account.id || account.accountId || '').trim().toLowerCase();
  if (accId.startsWith('acc_ten_')) return true;
  if (String(account.linkedMemberId || '').trim()) return true;
  if (String(account.linkedRoomId || '').trim()) return true;

  const foldedLabel = String(account.roleLabel || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (
    foldedLabel.includes('nguoi thue') ||
    foldedLabel.includes('khach thue') ||
    foldedLabel === 'tenant'
  ) {
    return true;
  }

  const foldedNote = String(account.note || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (
    foldedNote.includes('tu dong tao cho khach thue') ||
    foldedNote.includes('tai khoan khach thue')
  ) {
    return true;
  }

  return false;
}

export function isTenantAccount(
  account?: Pick<
    StaffAccount,
    'id' | 'role' | 'roleLabel' | 'linkedRoomId' | 'linkedMemberId' | 'note'
  > | null
): boolean {
  if (!account) return false;
  if (account.role === 'tenant') return true;
  if (isShareholderRole(account.role)) return false;
  return hasTenantAccountMarkers(account);
}

export function isSeoRestrictedAccount(
  account?: Pick<
    StaffAccount,
    | 'id'
    | 'role'
    | 'roleLabel'
    | 'username'
    | 'isSuperAdmin'
    | 'permissions'
    | 'linkedRoomId'
    | 'linkedMemberId'
    | 'note'
  > | null,
  permissions?: AccountPermissions | null
): boolean {
  if (!account) return false;
  if (isAdminOrSuperAdmin(account)) return false;
  if (isTenantAccount(account)) return false;
  if (isShareholderRoleAccount(account)) return false;
  if (account.role === 'seo_leader' || account.role === 'seo' || account.role === 'viewer') {
    return true;
  }

  const effectivePerms = permissions ?? account.permissions;
  if (!effectivePerms) return false;

  return !hasAnyManagementPermission(effectivePerms) && Boolean(effectivePerms.seo?.view);
}

/**
 * Strict ordered role-routing classifier (never uses catch-all `else -> seo`):
 *  1. super_admin / admin                          -> 'admin'
 *  2. tenant                                       -> 'tenant'      (locked Tenant Portal: 3 tabs)
 *  3. shareholder / shareholder_1 / shareholder_2  -> 'shareholder' (locked Cổng Cổ đông — strictly BEFORE SEO!)
 *  4. seo_leader / seo / viewer                    -> 'seo'         (locked SEO Portal)
 *  5. manager / staff / accountant                 -> 'staff'
 */
export function resolveAccountPortalKind(
  account?: StaffAccount | null,
  permissions?: AccountPermissions | null
): AccountPortalKind {
  if (!account) return 'staff';
  if (isAdminOrSuperAdmin(account)) return 'admin';
  if (isTenantAccount(account)) return 'tenant';
  if (isShareholderRoleAccount(account)) return 'shareholder';
  if (isSeoRestrictedAccount(account, permissions)) return 'seo';
  return 'staff';
}

export const TENANT_DEFAULT_PASSWORD = 'abc123';

export type MaintenancePriority = 'low' | 'medium' | 'high' | 'urgent';
export type MaintenanceStatus = 'pending' | 'in_progress' | 'completed';

export interface MaintenanceReport {
  id: string;
  ownerId: string;
  buildingId: string;
  buildingName: string;
  roomId: string;
  roomCode: string;
  memberId?: string;
  reporterAccountId: string;
  reporterName: string;
  reporterPhone?: string;
  title: string;
  description: string;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  images: string[];
  adminNote?: string;
  repairNote?: string;
  materialCost?: number;
  laborCost?: number;
  totalCost?: number;
  expenseMonthKey?: string;
  expenseId?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export function buildMaintenanceExpenseId(reportId: string): string {
  const safeId = reportId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `exp_mr_${safeId}`;
}

export function buildRoomRentIncomeId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `inc_rrent_${safeBld}_${safeMonth}`;
}

export function buildElectricityIncomeId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `inc_elec_${safeBld}_${safeMonth}`;
}

export function buildMasterRentExpenseId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `exp_rent_${safeBld}_${safeMonth}`;
}

export function buildServiceFeeIncomeId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `inc_svc_${safeBld}_${safeMonth}`;
}

export function buildParkingFeeIncomeId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `inc_pkg_${safeBld}_${safeMonth}`;
}

export function buildWaterFeeIncomeId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `inc_wtr_${safeBld}_${safeMonth}`;
}

export function buildElectricityBillExpenseId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `exp_ebill_${safeBld}_${safeMonth}`;
}

export function buildPropertyManagementExpenseId(buildingId: string, monthKey: string): string {
  const safeBld = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `exp_mgmt_${safeBld}_${safeMonth}`;
}

function parseHistorySortTimestamp(value?: string): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getInvoiceStatusRank(status?: RoomPaymentStatus): number {
  if (status === 'paid') return 3;
  if (status === 'debt') return 2;
  return 1;
}

export function dedupeInvoiceRoomHistories(
  records: RoomHistoryRecord[]
): RoomHistoryRecord[] {
  const bestByKey = new Map<string, RoomHistoryRecord>();
  const nonInvoices: RoomHistoryRecord[] = [];

  for (const rec of records) {
    if (rec.type !== 'invoice') {
      nonInvoices.push(rec);
      continue;
    }

    const rawMonth =
      rec.monthKey && /^\d{4}-\d{2}$/.test(rec.monthKey)
        ? rec.monthKey
        : /^\d{4}-\d{2}/.test(rec.occurredAt || '')
          ? (rec.occurredAt || '').slice(0, 7)
          : '';
    const dedupeKey =
      rec.buildingId && rec.roomId && rawMonth
        ? `inv|${rec.buildingId}|${rec.roomId}|${rawMonth}`
        : `inv_id|${rec.id}`;

    const existing = bestByKey.get(dedupeKey);
    if (!existing) {
      bestByKey.set(dedupeKey, rec);
      continue;
    }

    const nextTs = Math.max(
      parseHistorySortTimestamp(rec.paidAt),
      parseHistorySortTimestamp(rec.createdAt),
      parseHistorySortTimestamp(rec.occurredAt)
    );
    const prevTs = Math.max(
      parseHistorySortTimestamp(existing.paidAt),
      parseHistorySortTimestamp(existing.createdAt),
      parseHistorySortTimestamp(existing.occurredAt)
    );

    if (nextTs > prevTs) {
      bestByKey.set(dedupeKey, rec);
    } else if (nextTs === prevTs) {
      const nextRank = getInvoiceStatusRank(rec.paymentStatus);
      const prevRank = getInvoiceStatusRank(existing.paymentStatus);
      if (nextRank > prevRank) {
        bestByKey.set(dedupeKey, rec);
      } else if (nextRank === prevRank) {
        const nextLex = rec.createdAt || rec.paidAt || rec.occurredAt || rec.id;
        const prevLex = existing.createdAt || existing.paidAt || existing.occurredAt || existing.id;
        if (nextLex.localeCompare(prevLex) > 0) {
          bestByKey.set(dedupeKey, rec);
        }
      }
    }
  }

  return [...Array.from(bestByKey.values()), ...nonInvoices];
}

export const MAINTENANCE_PRIORITY_META: Record<
  MaintenancePriority,
  { label: string; className: string }
> = {
  low: { label: 'Thấp', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  medium: { label: 'Trung bình', className: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]' },
  high: { label: 'Cao', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  urgent: { label: 'Khẩn cấp', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const MAINTENANCE_STATUS_META: Record<
  MaintenanceStatus,
  { label: string; className: string }
> = {
  pending: { label: 'Chờ tiếp nhận', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_progress: { label: 'Đang xử lý', className: 'bg-[#E6F7F8] text-[#0B8A93] border-[#0FA9B3]/40' },
  completed: { label: 'Hoàn thành', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

function stripVietnameseDiacritics(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd');
}

export function extractCompactRoomCode(rawRoomCode: string): string {
  const trimmed = (rawRoomCode || '').trim();
  if (!trimmed) return 'phong';
  const firstSegment = trimmed.split(/[\s\-_/|,.;:()]+/).find(Boolean) || trimmed;
  const cleaned = stripVietnameseDiacritics(firstSegment)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (cleaned) return cleaned;
  const fallback = stripVietnameseDiacritics(trimmed)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return fallback || 'phong';
}

export function buildTenantUsernameBase(fullName: string, roomCode: string): string {
  const words = stripVietnameseDiacritics(fullName || '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  const firstName = words.length > 0 ? words[words.length - 1] : 'khach';
  const initials = words.length > 1 ? words.slice(0, -1).map((w) => w[0]).join('') : '';
  const code = extractCompactRoomCode(roomCode);
  return `${firstName}.${initials}${code}`;
}

export function stripTenantUsernameSuffix(raw?: string | null): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/_\d+$/, '');
}

export function normalizeTenantPhoneKey(raw?: string | null): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (digits.length < 8) return '';
  // Normalize +84 / 84 / 0 prefixes to last 9 digits for reliable matching
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

export function generateUniqueTenantUsername(
  fullName: string,
  roomCode: string,
  existingUsernames: Iterable<string>,
  phone?: string
): string {
  const used = new Set<string>();
  for (const name of existingUsernames) {
    const clean = (name || '').trim().toLowerCase();
    if (clean) used.add(clean);
  }
  const base = buildTenantUsernameBase(fullName, roomCode);
  if (!used.has(base)) return base;
  const phoneDigits = (phone || '').replace(/\D+/g, '');
  if (phoneDigits.length >= 4) {
    const phoneCandidate = `${base}.${phoneDigits.slice(-4)}`;
    if (!used.has(phoneCandidate)) return phoneCandidate;
  }
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export interface TenantAccountSyncPlan {
  toCreate: StaffAccount[];
  toUpdate: StaffAccount[];
}

function normalizeMatchName(raw?: string | null): string {
  return stripVietnameseDiacritics(raw || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMatchPhone(raw?: string | null): string {
  return normalizeTenantPhoneKey(raw);
}

export function findMatchingTenantAccount(
  tenantAccounts: ReadonlyArray<StaffAccount>,
  candidate: {
    memberId?: string;
    fullName: string;
    phone?: string;
    roomId: string;
    roomCode: string;
    buildingId?: string;
    isSoleRoomCandidate?: boolean;
  },
  claimedIds?: ReadonlySet<string>
): StaffAccount | undefined {
  const normName = normalizeMatchName(candidate.fullName);
  const normPhone = normalizeMatchPhone(candidate.phone);
  const baseUsername = buildTenantUsernameBase(candidate.fullName, candidate.roomCode);

  const isAvailable = (acc: StaffAccount) =>
    !claimedIds?.has(acc.id) &&
    !isSuperAdminAccount(acc) &&
    acc.username.toLowerCase() !== 'admin';

  // 1. Direct linkedMemberId match
  if (candidate.memberId) {
    const byMember = tenantAccounts.find(
      (acc) => isAvailable(acc) && acc.linkedMemberId === candidate.memberId
    );
    if (byMember) return byMember;
  }

  // 2. Normalized phone match (same room/building or unassigned building)
  if (normPhone.length >= 8) {
    const byPhoneSameRoom = tenantAccounts.find(
      (acc) =>
        isAvailable(acc) &&
        acc.linkedRoomId === candidate.roomId &&
        normalizeMatchPhone(acc.phone) === normPhone
    );
    if (byPhoneSameRoom) return byPhoneSameRoom;

    const byPhone = tenantAccounts.find((acc) => {
      if (!isAvailable(acc)) return false;
      if (acc.linkedRoomId && acc.linkedRoomId !== candidate.roomId) return false;
      if (
        !acc.linkedRoomId &&
        acc.allowedBuildingIds?.length > 0 &&
        candidate.buildingId &&
        !acc.allowedBuildingIds.includes(candidate.buildingId)
      ) {
        return false;
      }
      return normalizeMatchPhone(acc.phone) === normPhone;
    });
    if (byPhone) return byPhone;
  }

  // 3. Same roomId (+ buildingId if set) with matching normalized name
  if (normName) {
    const byRoomName = tenantAccounts.find((acc) => {
      if (!isAvailable(acc)) return false;
      if (acc.linkedRoomId !== candidate.roomId) return false;
      if (
        candidate.buildingId &&
        acc.linkedBuildingId &&
        acc.linkedBuildingId !== candidate.buildingId
      ) {
        return false;
      }
      return normalizeMatchName(acc.fullName) === normName;
    });
    if (byRoomName) return byRoomName;
  }

  // 4. Matching base username (ignoring _2, _3 suffix) in same room or same building without conflicting room
  if (baseUsername) {
    const byBaseSameRoom = tenantAccounts.find((acc) => {
      if (!isAvailable(acc)) return false;
      if (acc.linkedRoomId !== candidate.roomId) return false;
      return stripTenantUsernameSuffix(acc.username) === baseUsername;
    });
    if (byBaseSameRoom) return byBaseSameRoom;

    const byBaseNoConflict = tenantAccounts.find((acc) => {
      if (!isAvailable(acc)) return false;
      if (acc.linkedRoomId && acc.linkedRoomId !== candidate.roomId) return false;
      if (
        candidate.buildingId &&
        acc.linkedBuildingId &&
        acc.linkedBuildingId !== candidate.buildingId
      ) {
        return false;
      }
      return stripTenantUsernameSuffix(acc.username) === baseUsername;
    });
    if (byBaseNoConflict) return byBaseNoConflict;
  }

  // 5. Sole-occupant room slot match (same roomId + buildingId, when phone doesn't conflict)
  if (candidate.isSoleRoomCandidate && candidate.buildingId) {
    const byRoomSlot = tenantAccounts.find((acc) => {
      if (!isAvailable(acc)) return false;
      if (acc.linkedRoomId !== candidate.roomId) return false;
      if (acc.linkedBuildingId && acc.linkedBuildingId !== candidate.buildingId) return false;
      const accPhone = normalizeMatchPhone(acc.phone);
      if (normPhone && accPhone && normPhone !== accPhone) return false;
      return normalizeMatchName(acc.fullName) === normName;
    });
    if (byRoomSlot) return byRoomSlot;
  }

  return undefined;
}

export type DuplicateTenantReason = 'phone' | 'room' | 'username_suffix' | 'same_name';

export interface DuplicateTenantGroup {
  id: string;
  reasons: DuplicateTenantReason[];
  accounts: StaffAccount[];
  suggestedPrimaryId: string;
}

export function detectDuplicateTenantGroups(
  accounts: ReadonlyArray<StaffAccount>
): DuplicateTenantGroup[] {
  // Strictly exclude superadmin and only inspect Người thuê accounts
  const tenantAccounts = accounts.filter(
    (acc) =>
      !isSuperAdminAccount(acc) &&
      acc.username.toLowerCase() !== 'admin' &&
      (acc.role === 'tenant' || hasTenantAccountMarkers(acc))
  );
  if (tenantAccounts.length < 2) return [];

  const n = tenantAccounts.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) {
      const next = parent[x];
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const pairReasons = new Map<string, Set<DuplicateTenantReason>>();
  const addPairReason = (i: number, j: number, reason: DuplicateTenantReason) => {
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    let set = pairReasons.get(key);
    if (!set) {
      set = new Set();
      pairReasons.set(key, set);
    }
    set.add(reason);
    union(i, j);
  };

  for (let i = 0; i < n; i++) {
    const a = tenantAccounts[i];
    const phoneA = normalizeTenantPhoneKey(a.phone);
    const nameA = normalizeMatchName(a.fullName);
    const baseA = stripTenantUsernameSuffix(a.username);
    const hasSuffixA = /_\d+$/.test((a.username || '').trim().toLowerCase());

    for (let j = i + 1; j < n; j++) {
      const b = tenantAccounts[j];
      const phoneB = normalizeTenantPhoneKey(b.phone);
      const nameB = normalizeMatchName(b.fullName);
      const baseB = stripTenantUsernameSuffix(b.username);
      const hasSuffixB = /_\d+$/.test((b.username || '').trim().toLowerCase());

      if (phoneA && phoneB && phoneA === phoneB) {
        addPairReason(i, j, 'phone');
      }

      const sameRoom = Boolean(a.linkedRoomId && b.linkedRoomId && a.linkedRoomId === b.linkedRoomId);
      if (
        sameRoom &&
        ((phoneA && phoneB && phoneA === phoneB) ||
          (nameA && nameB && nameA === nameB) ||
          (baseA && baseB && baseA === baseB))
      ) {
        addPairReason(i, j, 'room');
      }

      if (baseA && baseB && baseA === baseB && (hasSuffixA || hasSuffixB || a.username !== b.username)) {
        addPairReason(i, j, 'username_suffix');
      }

      // Soft warning: identical full name (allow admin to keep if 2 different people)
      if (nameA && nameB && nameA === nameB && (sameRoom || !phoneA || !phoneB || phoneA === phoneB)) {
        addPairReason(i, j, 'same_name');
      }
    }
  }

  const buckets = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = buckets.get(root) || [];
    list.push(i);
    buckets.set(root, list);
  }

  const groups: DuplicateTenantGroup[] = [];
  buckets.forEach((indices) => {
    if (indices.length < 2) return;
    const reasonSet = new Set<DuplicateTenantReason>();
    for (let x = 0; x < indices.length; x++) {
      for (let y = x + 1; y < indices.length; y++) {
        const i = indices[x];
        const j = indices[y];
        const key = i < j ? `${i}:${j}` : `${j}:${i}`;
        pairReasons.get(key)?.forEach((r) => reasonSet.add(r));
      }
    }
    const members = indices
      .map((idx) => tenantAccounts[idx])
      .sort((a, b) => {
        // Prefer account WITHOUT _2/_3 suffix
        const aHasSuffix = /_\d+$/.test((a.username || '').trim().toLowerCase());
        const bHasSuffix = /_\d+$/.test((b.username || '').trim().toLowerCase());
        if (aHasSuffix !== bHasSuffix) return aHasSuffix ? 1 : -1;
        // Prefer active account
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        // Prefer account with phone & room link
        const scoreA = (a.phone ? 2 : 0) + (a.linkedRoomId ? 1 : 0) + (a.linkedMemberId ? 1 : 0);
        const scoreB = (b.phone ? 2 : 0) + (b.linkedRoomId ? 1 : 0) + (b.linkedMemberId ? 1 : 0);
        if (scoreA !== scoreB) return scoreB - scoreA;
        // Prefer older createdAt
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    const reasonOrder: DuplicateTenantReason[] = ['phone', 'room', 'username_suffix', 'same_name'];
    groups.push({
      id: `dup_${members.map((m) => m.id).sort().join('_')}`,
      reasons: reasonOrder.filter((r) => reasonSet.has(r)),
      accounts: members,
      suggestedPrimaryId: members[0].id,
    });
  });

  // Sort high-confidence duplicates (phone/room/suffix) before soft same_name matches
  const weight = (g: DuplicateTenantGroup) =>
    (g.reasons.includes('phone') ? 8 : 0) +
    (g.reasons.includes('room') ? 4 : 0) +
    (g.reasons.includes('username_suffix') ? 2 : 0) +
    (g.reasons.includes('same_name') ? 1 : 0);
  return groups.sort((a, b) => weight(b) - weight(a));
}

function sanitizeAccountIdSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'member';
}

export function planTenantAccountsSync(
  buildings: Building[],
  rooms: Room[],
  accounts: StaffAccount[],
  options?: { ownerId?: string; createdBy?: string }
): TenantAccountSyncPlan {
  const buildingIdSet = new Set(buildings.map((b) => b.id));
  const usedUsernames = new Set<string>();
  const existingAccountIds = new Set<string>();
  const tenantAccounts: StaffAccount[] = [];

  for (const acc of accounts) {
    existingAccountIds.add(acc.id);
    const uname = (acc.username || '').trim().toLowerCase();
    if (uname) usedUsernames.add(uname);
    if (
      !isSuperAdminAccount(acc) &&
      acc.username.toLowerCase() !== 'admin' &&
      (acc.role === 'tenant' || hasTenantAccountMarkers(acc))
    ) {
      tenantAccounts.push(acc);
    }
  }

  const claimedTenantAccIds = new Set<string>();
  const toCreate: StaffAccount[] = [];
  const toUpdate: StaffAccount[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const fallbackOwnerId = options?.ownerId || 'owner_zinhome';

  for (const room of rooms) {
    if (!room || !room.id) continue;
    if (room.buildingId && buildingIdSet.size > 0 && !buildingIdSet.has(room.buildingId)) {
      continue;
    }

    const candidates: Array<{ memberId: string; fullName: string; phone: string }> = [];
    const seenNormNames = new Set<string>();
    const rawMembers = Array.isArray(room.members) ? room.members : [];

    rawMembers.forEach((m, idx) => {
      const cleanName = (m?.fullName || '').trim();
      if (!cleanName) return;
      const cleanPhone = (m?.phone || '').trim();
      const memberId = (m?.id || '').trim() || `mem_${room.id}_${idx + 1}`;
      candidates.push({ memberId, fullName: cleanName, phone: cleanPhone });
      seenNormNames.add(normalizeMatchName(cleanName));
    });

    const repName = (room.tenantName || '').trim();
    const repPhone = (room.tenantPhone || '').trim();
    if (repName) {
      const normRep = normalizeMatchName(repName);
      if (candidates.length === 0) {
        candidates.push({
          memberId: `mem_${room.id}_1`,
          fullName: repName,
          phone: repPhone,
        });
      } else if (normRep && !seenNormNames.has(normRep)) {
        candidates.push({
          memberId: `mem_${room.id}_rep`,
          fullName: repName,
          phone: repPhone,
        });
      }
    }

    if (candidates.length === 0) continue;

    for (const candidate of candidates) {
      const matched = findMatchingTenantAccount(
        tenantAccounts,
        {
          memberId: candidate.memberId,
          fullName: candidate.fullName,
          phone: candidate.phone,
          roomId: room.id,
          roomCode: room.code,
          buildingId: room.buildingId,
          isSoleRoomCandidate: candidates.length === 1,
        },
        claimedTenantAccIds
      );

      if (matched) {
        claimedTenantAccIds.add(matched.id);
        const nextAllowedBuildingIds = room.buildingId
          ? [room.buildingId]
          : matched.allowedBuildingIds || [];
        const needsBuildingLink = !matched.linkedBuildingId && Boolean(room.buildingId);
        const needsRoomLink = !matched.linkedRoomId;
        const needsMemberLink = !matched.linkedMemberId;
        const needsScopeFix =
          matched.buildingScope !== 'specific' ||
          (Boolean(room.buildingId) &&
            (matched.allowedBuildingIds.length !== 1 ||
              matched.allowedBuildingIds[0] !== room.buildingId));
        const needsRoleRepair =
          matched.role !== 'tenant' ||
          matched.roleLabel !== ACCOUNT_ROLE_META.tenant.shortLabel ||
          Boolean(matched.seoTeamId) ||
          Boolean(matched.isSuperAdmin);
        const needsName = !(matched.fullName || '').trim() && Boolean(candidate.fullName);
        const needsPhone = !(matched.phone || '').trim() && Boolean(candidate.phone);

        if (
          needsBuildingLink ||
          needsRoomLink ||
          needsMemberLink ||
          needsScopeFix ||
          needsRoleRepair ||
          needsName ||
          needsPhone
        ) {
          toUpdate.push({
            ...matched,
            role: 'tenant',
            roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
            isSuperAdmin: false,
            seoTeamId: undefined,
            fullName: needsName ? candidate.fullName : matched.fullName,
            phone: needsPhone ? candidate.phone : matched.phone,
            buildingScope: 'specific',
            allowedBuildingIds: nextAllowedBuildingIds,
            linkedBuildingId: matched.linkedBuildingId || room.buildingId,
            linkedRoomId: matched.linkedRoomId || room.id,
            linkedMemberId: matched.linkedMemberId || candidate.memberId,
            permissions: getDefaultPermissionsForRole('tenant'),
          });
        }
        continue;
      }

      const username = generateUniqueTenantUsername(
        candidate.fullName,
        room.code,
        usedUsernames,
        candidate.phone
      );
      usedUsernames.add(username);

      const baseId = `acc_ten_${sanitizeAccountIdSegment(candidate.memberId)}`;
      let accountId = baseId;
      let idSuffix = 2;
      while (existingAccountIds.has(accountId)) {
        accountId = `${baseId}_${idSuffix}`;
        idSuffix += 1;
      }
      existingAccountIds.add(accountId);

      const newAcc: StaffAccount = {
        id: accountId,
        ownerId: room.ownerId || fallbackOwnerId,
        fullName: candidate.fullName,
        username,
        email: '',
        phone: candidate.phone,
        avatarUrl: '',
        password: TENANT_DEFAULT_PASSWORD,
        accessCode: TENANT_DEFAULT_PASSWORD,
        role: 'tenant',
        roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
        isSuperAdmin: false,
        status: 'active',
        active: true,
        buildingScope: 'specific',
        allowedBuildingIds: room.buildingId ? [room.buildingId] : [],
        linkedBuildingId: room.buildingId,
        linkedRoomId: room.id,
        linkedMemberId: candidate.memberId,
        permissions: getDefaultPermissionsForRole('tenant'),
        note: `Tự động tạo cho khách thuê phòng ${room.code}`,
        createdAt: todayIso,
        createdBy: options?.createdBy || undefined,
      };
      tenantAccounts.push(newAcc);
      claimedTenantAccIds.add(newAcc.id);
      toCreate.push(newAcc);
    }
  }

  return { toCreate, toUpdate };
}

export function normalizeLicensePlate(raw?: string | null): string {
  return (raw || '').trim().toUpperCase();
}

export function getDefaultFloorLabel(floor: number): string {
  const n = Math.max(0, Math.round(Number(floor) || 0));
  return n === 0 ? 'Trệt' : `Lầu ${n}`;
}

export function normalizeFloorFeatures(
  rawFeatures?: FloorFeatureBlock[] | null
): FloorFeatureBlock[] | undefined {
  if (!Array.isArray(rawFeatures)) return undefined;
  const seenIds = new Set<string>();
  const cleaned: FloorFeatureBlock[] = [];
  rawFeatures.forEach((f, idx) => {
    if (!f || typeof f !== 'object') return;
    const type: FloorFeatureType =
      f.type === 'hallway' ? 'hallway' : 'stairs_elevator';
    const rawId = String(f.id || '').trim().slice(0, 64) || `feat_${type}_${idx}`;
    if (seenIds.has(rawId)) return;
    seenIds.add(rawId);
    const sortOrder =
      typeof f.sortOrder === 'number' && !Number.isNaN(f.sortOrder)
        ? Math.max(0, Math.round(f.sortOrder))
        : idx;
    const label =
      typeof f.label === 'string' && f.label.trim()
        ? f.label.trim().slice(0, 48)
        : undefined;
    const placement: 'inline' | 'strip' =
      f.placement === 'inline' || f.placement === 'strip'
        ? f.placement
        : type === 'hallway'
          ? 'strip'
          : 'inline';
    const block: FloorFeatureBlock = {
      id: rawId,
      type,
      sortOrder,
      placement,
    };
    if (label) block.label = label;
    cleaned.push(block);
  });
  return cleaned.sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getDefaultFloorFeatures(
  floor: number,
  roomCount: number
): FloorFeatureBlock[] {
  const safeCount = Math.max(0, roomCount);
  const mid = Math.ceil(safeCount / 2);
  return [
    {
      id: `default_stairs_${floor}`,
      type: 'stairs_elevator',
      label: 'Thang bộ · Thang máy',
      sortOrder: mid,
      placement: 'inline',
    },
    {
      id: `default_hallway_${floor}`,
      type: 'hallway',
      label: 'HÀNH LANG',
      sortOrder: safeCount + 10,
      placement: 'strip',
    },
  ];
}

export function getEffectiveFloorFeatures(
  floorCfg: Pick<BuildingFloorConfig, 'floor' | 'features'>,
  roomCount: number
): FloorFeatureBlock[] {
  if (Array.isArray(floorCfg.features)) {
    return [...floorCfg.features].sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return getDefaultFloorFeatures(floorCfg.floor, roomCount);
}

export function normalizeBuildingFloors(
  rawFloors?: BuildingFloorConfig[] | null
): BuildingFloorConfig[] {
  if (!Array.isArray(rawFloors) || rawFloors.length === 0) return [];
  const byFloor = new Map<number, BuildingFloorConfig>();
  rawFloors.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const rawNum = Number(item.floor);
    if (Number.isNaN(rawNum) || rawNum < 0) return;
    const floor = Math.min(99, Math.max(0, Math.round(rawNum)));
    const cleanName = String(item.name || '').trim().slice(0, 48) || getDefaultFloorLabel(floor);
    const normalizedFeatures = normalizeFloorFeatures(item.features);
    const entry: BuildingFloorConfig = { floor, name: cleanName };
    if (normalizedFeatures !== undefined) {
      entry.features = normalizedFeatures;
    }
    byFloor.set(floor, entry);
  });
  return Array.from(byFloor.values()).sort((a, b) => a.floor - b.floor);
}

export function getEffectiveBuildingFloors(
  building?: Pick<Building, 'floors' | 'totalFloors'> | null,
  rooms: Array<Pick<Room, 'floor'>> = []
): BuildingFloorConfig[] {
  const byFloor = new Map<number, BuildingFloorConfig>();
  const saved = normalizeBuildingFloors(building?.floors);

  if (saved.length > 0) {
    saved.forEach((f) => byFloor.set(f.floor, f));
  } else {
    const configuredTotal = Math.max(1, Math.min(50, Math.round(Number(building?.totalFloors) || 1)));
    for (let f = 1; f <= configuredTotal; f += 1) {
      byFloor.set(f, { floor: f, name: getDefaultFloorLabel(f) });
    }
  }

  rooms.forEach((r) => {
    const rawF = Number(r.floor);
    const f = Number.isNaN(rawF) ? 1 : Math.max(0, Math.round(rawF));
    if (!byFloor.has(f)) {
      byFloor.set(f, { floor: f, name: getDefaultFloorLabel(f) });
    }
  });

  return Array.from(byFloor.values()).sort((a, b) => a.floor - b.floor);
}

export function parseFloorNameInput(
  rawName: string,
  existingFloors: BuildingFloorConfig[] = []
): { floor: number; name: string } {
  const trimmed = (rawName || '').trim().slice(0, 48);
  const folded = foldVietnameseText(trimmed);

  if (!trimmed) {
    const maxExisting = existingFloors.reduce((mx, item) => Math.max(mx, item.floor), 0);
    const nextFloor = maxExisting + 1;
    return { floor: nextFloor, name: getDefaultFloorLabel(nextFloor) };
  }

  if (/^(?:tang\s*)?tret$|^t0$|^floor\s*0$|^0$/.test(folded)) {
    return { floor: 0, name: trimmed === '0' ? 'Trệt' : trimmed };
  }

  const numInLabel = folded.match(/(?:lau|tang|floor|l|t|f)\s*(\d+)/);
  if (numInLabel) {
    const num = Math.min(99, Math.max(0, Number(numInLabel[1])));
    return { floor: num, name: trimmed };
  }

  const pureNum = folded.match(/^(\d+)$/);
  if (pureNum) {
    const num = Math.min(99, Math.max(0, Number(pureNum[1])));
    return { floor: num, name: getDefaultFloorLabel(num) };
  }

  const maxExisting = existingFloors.reduce((mx, item) => Math.max(mx, item.floor), 0);
  return { floor: Math.min(99, maxExisting + 1), name: trimmed };
}

export function formatIsoToDdMmYyyy(isoDate?: string | null): string {
  const clean = (isoDate || '').trim();
  if (!clean) return '';
  return formatDateDDMMYY(clean, clean);
}

export type RoomSeoAvailabilityKind = 'vacant' | 'expiring_soon' | 'none';

export interface RoomSeoAvailability {
  available: boolean;
  kind: RoomSeoAvailabilityKind;
  daysLeft: number | null;
  availableFromIso: string;
  availableFromDisplay: string;
}

export function getRoomSeoAvailability(
  room: Pick<
    Room,
    'status' | 'seoEnabled' | 'contractEnd' | 'renewalConfirmed' | 'newTenantDeposited'
  >
): RoomSeoAvailability {
  const contractEndIso = (room.contractEnd || '').trim();
  const daysLeft = getDaysUntil(contractEndIso);
  const inExpiringWindow = daysLeft !== null && daysLeft >= 0 && daysLeft <= 23;

  // Never list maintenance rooms
  if (room.status === 'maintenance') {
    return {
      available: false,
      kind: 'none',
      daysLeft,
      availableFromIso: '',
      availableFromDisplay: '',
    };
  }

  // 1. Rooms with contract ending in 0-23 days (not blocked by status === 'vacant')
  if (inExpiringWindow) {
    if (
      room.renewalConfirmed ||
      room.newTenantDeposited ||
      (room.status === 'vacant' && room.seoEnabled === false)
    ) {
      return {
        available: false,
        kind: 'none',
        daysLeft,
        availableFromIso: '',
        availableFromDisplay: '',
      };
    }

    return {
      available: true,
      kind: 'expiring_soon',
      daysLeft,
      availableFromIso: contractEndIso,
      availableFromDisplay: formatIsoToDdMmYyyy(contractEndIso),
    };
  }

  // 2. Immediately vacant rooms (not in the 0-23 day future contract window)
  if (room.status === 'vacant') {
    if (room.seoEnabled !== false) {
      return {
        available: true,
        kind: 'vacant',
        daysLeft: null,
        availableFromIso: '',
        availableFromDisplay: '',
      };
    }
    return {
      available: false,
      kind: 'none',
      daysLeft: null,
      availableFromIso: '',
      availableFromDisplay: '',
    };
  }

  // 3. Rooms explicitly flagged 'expiring' (Sắp trống) without renewal/deposit
  // and not sitting in the 24-30+ day waiting window
  if (
    room.status === 'expiring' &&
    !room.renewalConfirmed &&
    !room.newTenantDeposited &&
    (daysLeft === null || daysLeft <= 23)
  ) {
    return {
      available: true,
      kind: 'expiring_soon',
      daysLeft,
      availableFromIso: contractEndIso,
      availableFromDisplay: contractEndIso ? formatIsoToDdMmYyyy(contractEndIso) : '',
    };
  }

  // 4. Occupied rooms explicitly marked seoEnabled === true (defensive sync)
  if (
    room.seoEnabled === true &&
    !room.renewalConfirmed &&
    !room.newTenantDeposited &&
    (daysLeft === null || daysLeft <= 23)
  ) {
    return {
      available: true,
      kind: 'expiring_soon',
      daysLeft,
      availableFromIso: contractEndIso,
      availableFromDisplay: contractEndIso ? formatIsoToDdMmYyyy(contractEndIso) : '',
    };
  }

  return {
    available: false,
    kind: 'none',
    daysLeft,
    availableFromIso: '',
    availableFromDisplay: '',
  };
}

export function isRoomAvailableForSeo(
  room: Pick<
    Room,
    'status' | 'seoEnabled' | 'contractEnd' | 'renewalConfirmed' | 'newTenantDeposited'
  >
): boolean {
  return getRoomSeoAvailability(room).available;
}

export interface SeoAndVacantRoomEntry {
  room: Room;
  building: Building;
  id: string;
  buildingId: string;
  code: string;
  floor: number;
  floorLabel: string;
  sortOrder?: number;
  area: number;
  rentPrice: number;
  waterLabel: string;
  hasCustomWater: boolean;
  serviceFee: number;
  images: string[];
  description: string;
  seoCommission: string;
  seoUpdatedAt: string;
  isNew: boolean;
  seoKind: 'vacant' | 'expiring_soon';
  daysLeft: number | null;
  availableFromIso: string;
  availableFromDisplay: string;
}

export interface SeoAndVacantBuildingGroup {
  id: string;
  building: Building;
  name: string;
  address: string;
  district: string;
  elecPrice: number;
  waterLabel: string;
  serviceFee: number;
  parkingFee: number;
  freeVehiclesPerRoom: number;
  amenitiesNote: string;
  seoCommission: string;
  images: string[];
  latestSeoUpdatedAt: string;
  vacantCount: number;
  expiringSoonCount: number;
  rooms: SeoAndVacantRoomEntry[];
}

export interface SeoAndVacantRoomsResult {
  groups: SeoAndVacantBuildingGroup[];
  allEntries: SeoAndVacantRoomEntry[];
  sourceBuildings: Building[];
  totalCount: number;
  vacantCount: number;
  expiringSoonCount: number;
  newCount: number;
}

export function formatSeoWaterUnitLabel(
  mode: 'meter' | 'per_person' | 'per_room',
  price: number
): string {
  if (mode === 'per_person') return `${formatVND(price)}/người`;
  if (mode === 'per_room') return `${formatVND(price)}/phòng`;
  return `${formatVND(price)}/m³`;
}

export function formatSeoVacantCountLabel(
  vacantCount: number,
  expiringSoonCount: number
): string {
  if (vacantCount > 0 && expiringSoonCount > 0) {
    return `${vacantCount} phòng trống · ${expiringSoonCount} sắp trống`;
  }
  if (expiringSoonCount > 0) {
    return `${expiringSoonCount} sắp trống`;
  }
  return `${vacantCount} phòng trống`;
}

/**
 * Single source of truth for both Overview ("Danh sách phòng trống") and "Thông tin SEO".
 * Includes:
 *  - Vacant rooms with `seoEnabled !== false`
 *  - Rooms expiring in <= 23 days (0..23 inclusive) without `renewalConfirmed` or `newTenantDeposited`
 *  - Rooms explicitly flagged `expiring` / `seoEnabled` without renewal/deposit (and not in 24-30+ day window)
 */
export function getSeoAndVacantRooms(
  buildings: Building[],
  rooms: Room[]
): SeoAndVacantRoomsResult {
  const buildingById = new Map<string, Building>(buildings.map((b) => [b.id, b]));
  const buckets = new Map<
    string,
    Array<{
      room: Room;
      seoKind: 'vacant' | 'expiring_soon';
      daysLeft: number | null;
      availableFromIso: string;
      availableFromDisplay: string;
    }>
  >();

  rooms.forEach((room) => {
    if (!buildingById.has(room.buildingId)) return;
    const seoAvail = getRoomSeoAvailability(room);
    if (!seoAvail.available || seoAvail.kind === 'none') return;
    const list = buckets.get(room.buildingId) || [];
    list.push({
      room,
      seoKind: seoAvail.kind,
      daysLeft: seoAvail.daysLeft,
      availableFromIso: seoAvail.availableFromIso,
      availableFromDisplay: seoAvail.availableFromDisplay,
    });
    buckets.set(room.buildingId, list);
  });

  const groups: SeoAndVacantBuildingGroup[] = [];
  const sourceBuildings: Building[] = [];
  const allEntries: SeoAndVacantRoomEntry[] = [];
  let vacantCount = 0;
  let expiringSoonCount = 0;
  let newCount = 0;

  buckets.forEach((rawEntries, buildingId) => {
    const bld = buildingById.get(buildingId);
    if (!bld || rawEntries.length === 0) return;

    sourceBuildings.push(bld);

    const effectiveFloors = getEffectiveBuildingFloors(
      bld,
      rawEntries.map((entry) => entry.room)
    );
    const floorLabelMap = new Map<number, string>(
      effectiveFloors.map((f) => [f.floor, f.name])
    );

    const buildingWaterLabel = formatBuildingWaterDefaultLabel(bld);
    const elecPrice = Math.max(0, Number(bld.defaultElecPrice ?? 3800) || 0);
    const buildingServiceFee = Math.max(0, Number(bld.defaultServiceFee ?? 0) || 0);
    const parkingFee = Math.max(
      0,
      Number(bld.vehicleFee ?? bld.defaultParkingFee ?? 0) || 0
    );
    const freeVehiclesPerRoom = Math.max(
      0,
      Math.round(Number(bld.freeVehiclesPerRoom ?? 0) || 0)
    );

    const entries: SeoAndVacantRoomEntry[] = rawEntries
      .map(({ room: r, seoKind, daysLeft, availableFromIso, availableFromDisplay }) => {
        const waterCfg = resolveRoomWaterConfig(r, bld);
        const hasCustomWater = waterCfg.isCustomMode || waterCfg.isCustomPrice;
        const roomWaterLabel = hasCustomWater
          ? formatSeoWaterUnitLabel(waterCfg.mode, waterCfg.unitPrice)
          : buildingWaterLabel;

        return {
          room: r,
          building: bld,
          id: r.id,
          buildingId: r.buildingId,
          code: r.code,
          floor: r.floor,
          floorLabel: floorLabelMap.get(r.floor) || getDefaultFloorLabel(r.floor),
          sortOrder: r.sortOrder,
          area: Math.max(0, Number(r.area) || 0),
          rentPrice: Math.max(0, Number(r.rentPrice) || 0),
          waterLabel: roomWaterLabel,
          hasCustomWater,
          serviceFee:
            r.serviceFee !== undefined && r.serviceFee !== null && r.serviceFee >= 0
              ? Number(r.serviceFee)
              : buildingServiceFee,
          images: getRoomSeoImages(r, bld),
          description: (r.description || '').trim(),
          seoCommission: getEffectiveRoomSeoCommission(r, bld),
          seoUpdatedAt: (r.seoUpdatedAt || '').trim(),
          isNew: isRoomNewlyUpdatedForSeo(r, 48),
          seoKind,
          daysLeft,
          availableFromIso,
          availableFromDisplay,
        };
      })
      .sort((a, b) => {
        if (a.seoKind !== b.seoKind) {
          return a.seoKind === 'vacant' ? -1 : 1;
        }
        if (a.seoKind === 'expiring_soon' && b.seoKind === 'expiring_soon') {
          const aDays = a.daysLeft ?? Number.MAX_SAFE_INTEGER;
          const bDays = b.daysLeft ?? Number.MAX_SAFE_INTEGER;
          if (aDays !== bDays) return aDays - bDays;
        }
        if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
        if (a.seoUpdatedAt !== b.seoUpdatedAt) {
          return b.seoUpdatedAt.localeCompare(a.seoUpdatedAt);
        }
        if (a.floor !== b.floor) return a.floor - b.floor;
        const aOrder =
          typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
        const bOrder =
          typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
      });

    let grpVacant = 0;
    let grpExpiring = 0;
    entries.forEach((entry) => {
      allEntries.push(entry);
      if (entry.isNew) newCount += 1;
      if (entry.seoKind === 'expiring_soon') {
        grpExpiring += 1;
        expiringSoonCount += 1;
      } else {
        grpVacant += 1;
        vacantCount += 1;
      }
    });

    const latestSeoUpdatedAt = entries.reduce(
      (latest, rm) => (rm.seoUpdatedAt > latest ? rm.seoUpdatedAt : latest),
      ''
    );

    const rawBuildingImages = Array.isArray(bld.images)
      ? bld.images.map((u) => (u || '').trim()).filter(Boolean)
      : [];
    const coverIdx = Math.min(
      Math.max(0, Number(bld.coverImageIndex) || 0),
      Math.max(0, rawBuildingImages.length - 1)
    );
    const orderedBuildingImages =
      rawBuildingImages.length > 1 && coverIdx > 0
        ? [
            rawBuildingImages[coverIdx],
            ...rawBuildingImages.filter((_, idx) => idx !== coverIdx),
          ]
        : rawBuildingImages;

    groups.push({
      id: bld.id,
      building: bld,
      name: bld.name || 'Zin Home',
      address: (bld.address || '').trim(),
      district: getEffectiveBuildingDistrict(bld),
      elecPrice,
      waterLabel: buildingWaterLabel,
      serviceFee: buildingServiceFee,
      parkingFee,
      freeVehiclesPerRoom,
      amenitiesNote: (bld.operationNote || '').trim(),
      seoCommission: (bld.seoCommission || '').trim(),
      images: orderedBuildingImages,
      latestSeoUpdatedAt,
      vacantCount: grpVacant,
      expiringSoonCount: grpExpiring,
      rooms: entries,
    });
  });

  groups.sort((a, b) => {
    const aHasNew = a.rooms.some((r) => r.isNew);
    const bHasNew = b.rooms.some((r) => r.isNew);
    if (aHasNew !== bHasNew) return aHasNew ? -1 : 1;
    if (a.latestSeoUpdatedAt !== b.latestSeoUpdatedAt) {
      return b.latestSeoUpdatedAt.localeCompare(a.latestSeoUpdatedAt);
    }
    return a.name.localeCompare(b.name, 'vi', { numeric: true, sensitivity: 'base' });
  });

  return {
    groups,
    allEntries,
    sourceBuildings,
    totalCount: allEntries.length,
    vacantCount,
    expiringSoonCount,
    newCount,
  };
}

export function getEffectiveRoomSeoCommission(
  room?: Pick<Room, 'seoCommission' | 'seoCommissionOverride'> | null,
  building?: Pick<Building, 'seoCommission'> | null
): string {
  const buildingVal = (building?.seoCommission || '').trim();
  const roomVal = (room?.seoCommission || '').trim();
  if (room?.seoCommissionOverride === true) {
    return roomVal || buildingVal;
  }
  if (room?.seoCommissionOverride === false) {
    return buildingVal || roomVal;
  }
  if (roomVal) return roomVal;
  return buildingVal;
}

export function sanitizeBuildingParkingLabel(
  parkingFee: number,
  freeVehiclesPerRoom: number
): string {
  if (freeVehiclesPerRoom > 0 && parkingFee > 0) {
    return `Miễn phí ${freeVehiclesPerRoom} xe · Thêm ${formatVND(parkingFee)}/xe`;
  }
  if (freeVehiclesPerRoom > 0 && parkingFee <= 0) {
    return `Miễn phí ${freeVehiclesPerRoom} xe`;
  }
  if (parkingFee <= 0) {
    return 'Miễn phí';
  }
  return `${formatVND(parkingFee)}/xe`;
}

/**
 * Shared tenant-facing listing copy for both Overview ("Danh sách phòng trống")
 * and "Thông tin SEO". STRICTLY strips internal SEO commission & hot bonus.
 */
export function buildTenantSeoRoomListingText(
  group: Pick<
    SeoAndVacantBuildingGroup,
    'name' | 'address' | 'elecPrice' | 'serviceFee' | 'parkingFee' | 'freeVehiclesPerRoom' | 'amenitiesNote'
  >,
  room: Pick<
    SeoAndVacantRoomEntry,
    | 'code'
    | 'seoKind'
    | 'daysLeft'
    | 'availableFromDisplay'
    | 'floorLabel'
    | 'area'
    | 'rentPrice'
    | 'waterLabel'
    | 'serviceFee'
    | 'description'
  >
): string {
  const parkingText = sanitizeBuildingParkingLabel(
    group.parkingFee,
    group.freeVehiclesPerRoom
  );
  const serviceFeeValue = room.serviceFee > 0 ? room.serviceFee : group.serviceFee;
  const serviceText =
    serviceFeeValue > 0 ? `${formatVND(serviceFeeValue)}/tháng` : 'Miễn phí';

  const isExpiringSoon = room.seoKind === 'expiring_soon';
  const moveInLine = isExpiringSoon
    ? room.daysLeft !== null && room.availableFromDisplay
      ? `Thời gian nhận phòng: Từ ngày ${room.availableFromDisplay} (${
          room.daysLeft === 0 ? 'hôm nay' : `còn ${room.daysLeft} ngày`
        })`
      : room.availableFromDisplay
        ? `Thời gian nhận phòng: Từ ngày ${room.availableFromDisplay}`
        : 'Tình trạng: Phòng sắp trống (liên hệ xác nhận ngày nhận phòng)'
    : null;

  return [
    isExpiringSoon
      ? `CHO THUÊ PHÒNG SẮP TRỐNG ${room.code} — ${group.name}`
      : `CHO THUÊ PHÒNG TRỐNG ${room.code} — ${group.name}`,
    group.address ? `Địa chỉ: ${group.address}` : null,
    moveInLine,
    `Vị trí & Diện tích: ${room.floorLabel}${room.area > 0 ? ` · ${room.area} m²` : ''}`,
    `Giá thuê: ${formatVND(room.rentPrice)}/tháng`,
    `Phí dịch vụ chuẩn: Điện ${formatVND(group.elecPrice)}/kWh · Nước ${room.waterLabel} · Dịch vụ ${serviceText} · Gửi xe ${parkingText}`,
    `Nội thất & Tiện ích: ${
      room.description ||
      group.amenitiesNote ||
      'Phòng sạch đẹp, thoáng mát, khóa vân tay an ninh, giờ giấc tự do.'
    }`,
    `Liên hệ xem phòng trực tiếp ngay hôm nay!`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function getRoomSeoImages(
  room?: Pick<Room, 'imageUrl' | 'seoImages'> | null,
  building?: Pick<Building, 'images' | 'coverImageIndex'> | null
): string[] {
  if (!room && !building) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  const pushImg = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };
  if (room) {
    pushImg(room.imageUrl);
    if (Array.isArray(room.seoImages)) {
      room.seoImages.forEach((img) => pushImg(img));
    }
  }
  if (building && Array.isArray(building.images)) {
    const rawBuildingImages = building.images
      .map((u) => (u || '').trim())
      .filter(Boolean);
    if (rawBuildingImages.length > 0) {
      const coverIdx = Math.min(
        Math.max(0, Number(building.coverImageIndex) || 0),
        rawBuildingImages.length - 1
      );
      if (coverIdx > 0) {
        pushImg(rawBuildingImages[coverIdx]);
      }
      rawBuildingImages.forEach((img) => pushImg(img));
    }
  }
  return result;
}

export function isRoomNewlyUpdatedForSeo(
  room?: Pick<Room, 'seoUpdatedAt'> | null,
  hoursThreshold = 48
): boolean {
  const raw = (room?.seoUpdatedAt || '').trim();
  if (!raw) return false;
  const ts = Date.parse(raw);
  if (Number.isNaN(ts)) return false;
  const diffMs = Date.now() - ts;
  return diffMs >= 0 && diffMs <= hoursThreshold * 3600 * 1000;
}

export function calculateShareholderPercentage(
  contributedAmount: number,
  totalCapital: number
): number {
  const safeAmount = Math.max(0, Number(contributedAmount) || 0);
  const safeCapital = Math.max(0, Number(totalCapital) || 0);
  if (safeCapital <= 0 || safeAmount <= 0) return 0;
  return Math.round((safeAmount / safeCapital) * 10000) / 100;
}

export function sumShareholderExpenses(
  expenses?: Partial<ShareholderExpenseBreakdown> | null
): number {
  if (!expenses) return 0;
  return SHAREHOLDER_EXPENSE_CATEGORIES.reduce(
    (sum, cat) => sum + Math.max(0, Number(expenses[cat.key]) || 0),
    0
  );
}

export function getShareholderReportEntries(
  report?: Partial<ShareholderMonthlyReport> | null
): ShareholderCashflowEntry[] {
  if (report?.entries && Array.isArray(report.entries)) {
    const validKeys = new Set<string>(SHAREHOLDER_EXPENSE_CATEGORIES.map((c) => c.key));
    return report.entries.map((raw, idx) => {
      const catKey = validKeys.has(String(raw?.category))
        ? (raw.category as ShareholderExpenseKey)
        : 'other';
      const note = typeof raw?.note === 'string' && raw.note.trim() ? raw.note : undefined;
      return {
        id:
          typeof raw?.id === 'string' && raw.id.trim()
            ? raw.id.trim()
            : `cf_${idx}_${catKey}`,
        type: raw?.type === 'income' ? 'income' : 'expense',
        category: catKey,
        amount: Math.max(0, Math.round(Number(raw?.amount) || 0)),
        ...(note ? { note } : {}),
      };
    });
  }
  const legacy: ShareholderCashflowEntry[] = [];
  const exp = report?.expenses;
  if (exp) {
    for (const cat of SHAREHOLDER_EXPENSE_CATEGORIES) {
      const amt = Math.max(0, Math.round(Number(exp[cat.key]) || 0));
      const note =
        cat.key === 'other' && report?.otherExpenseNote?.trim()
          ? report.otherExpenseNote.trim()
          : undefined;
      if (amt > 0 || note) {
        legacy.push({
          id: `legacy_${cat.key}`,
          type: 'expense',
          category: cat.key,
          amount: amt,
          ...(note ? { note } : {}),
        });
      }
    }
  }
  return legacy;
}

export function sumShareholderCashflowEntries(
  entries: ReadonlyArray<ShareholderCashflowEntry>
): {
  totalExpense: number;
  totalIncome: number;
  expenseByCategory: ShareholderExpenseBreakdown;
} {
  const expenseByCategory = createEmptyShareholderExpenses();
  let totalExpense = 0;
  let totalIncome = 0;
  for (const entry of entries) {
    const amt = Math.max(0, Math.round(Number(entry.amount) || 0));
    if (entry.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      expenseByCategory[entry.category] = (expenseByCategory[entry.category] || 0) + amt;
    }
  }
  return { totalExpense, totalIncome, expenseByCategory };
}

export type ShareholderMatchableUser = Pick<StaffAccount, 'id' | 'username' | 'fullName'>;

export interface ShareholderMatchOptions {
  allUsers?: ReadonlyArray<ShareholderMatchableUser>;
}

function normalizeShareholderMatchText(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFC');
}

function isUsableLinkedUserId(value?: string | null): boolean {
  const trimmed = String(value || '').trim();
  return Boolean(trimmed) && !trimmed.startsWith('unlinked_');
}

/**
 * Canonical resolver: maps a BuildingShareholder record to the single unambiguous StaffAccount.
 * Priority:
 *  1. Exact userId / legacy shareholderId match.
 *  2. If userId is missing, `unlinked_*`, or orphaned (not found in users), exact normalized username (unique).
 *  3. Exact normalized fullName (unique, strict equality — never substring/fuzzy).
 */
export function resolveShareholderUserAccount<T extends ShareholderMatchableUser>(
  sh?: Partial<Pick<BuildingShareholder, 'userId' | 'shareholderId' | 'username' | 'fullName'>> | null,
  users?: ReadonlyArray<T>
): T | undefined {
  if (!sh || !users || users.length === 0) return undefined;

  const rawUserId = String(sh.userId || '').trim();
  const rawLegacyId = String(sh.shareholderId || '').trim();

  if (isUsableLinkedUserId(rawUserId)) {
    const exactById = users.find((u) => u.id === rawUserId);
    if (exactById) return exactById;
  }
  if (isUsableLinkedUserId(rawLegacyId)) {
    const exactByLegacy = users.find((u) => u.id === rawLegacyId);
    if (exactByLegacy) return exactByLegacy;
  }

  const targetUsername = normalizeShareholderMatchText(sh.username);
  if (targetUsername) {
    const byUsername = users.filter(
      (u) => normalizeShareholderMatchText(u.username) === targetUsername
    );
    if (byUsername.length === 1) return byUsername[0];
  }

  const targetFullName = normalizeShareholderMatchText(sh.fullName);
  if (targetFullName) {
    const byName = users.filter(
      (u) => normalizeShareholderMatchText(u.fullName) === targetFullName
    );
    if (byName.length === 1) return byName[0];
  }

  return undefined;
}

/**
 * Single canonical matcher shared across ShareholdersPage, AccountsPage, ShareholderPortalPage, and StoreContext.
 * Never cross-matches a record whose valid userId already points to a different existing user.
 */
export function matchShareholderToUser(
  sh?: Partial<Pick<BuildingShareholder, 'userId' | 'shareholderId' | 'username' | 'fullName'>> | null,
  user?: ShareholderMatchableUser | null,
  options?: ShareholderMatchOptions
): boolean {
  if (!sh || !user) return false;
  const uid = String(user.id || '').trim();
  const rawUserId = String(sh.userId || '').trim();
  const rawLegacyId = String(sh.shareholderId || '').trim();

  if (uid) {
    if (isUsableLinkedUserId(rawUserId) && rawUserId === uid) return true;
    if (isUsableLinkedUserId(rawLegacyId) && rawLegacyId === uid) return true;
  }

  if (options?.allUsers && options.allUsers.length > 0) {
    const resolved = resolveShareholderUserAccount(sh, options.allUsers);
    return Boolean(resolved && uid && resolved.id === uid);
  }

  // Without allUsers, only allow username/fullName fallback when the record has no real userId
  if (isUsableLinkedUserId(rawUserId) || isUsableLinkedUserId(rawLegacyId)) {
    return false;
  }

  const shUsername = normalizeShareholderMatchText(sh.username);
  const userUsername = normalizeShareholderMatchText(user.username);
  if (shUsername && userUsername && shUsername === userUsername) {
    return true;
  }

  const shName = normalizeShareholderMatchText(sh.fullName);
  const userName = normalizeShareholderMatchText(user.fullName);
  if (shName && userName && shName === userName) {
    return true;
  }

  return false;
}

export interface UserCapitalSummaryItem {
  entryId: string;
  buildingId: string;
  buildingName: string;
  contributedAmount: number;
  percentage: number;
  startMonth: string;
  endMonth?: string;
}

export interface UserCapitalSummary {
  buildingCount: number;
  totalContributedAmount: number;
  items: UserCapitalSummaryItem[];
}

export function getUserCapitalSummary(
  buildings: ReadonlyArray<Building>,
  user?: ShareholderMatchableUser | null,
  allUsers?: ReadonlyArray<ShareholderMatchableUser>
): UserCapitalSummary {
  if (!user || !Array.isArray(buildings) || buildings.length === 0) {
    return { buildingCount: 0, totalContributedAmount: 0, items: [] };
  }

  const items: UserCapitalSummaryItem[] = [];
  const buildingIds = new Set<string>();
  let totalContributedAmount = 0;

  for (const b of buildings) {
    if (isBuildingArchived(b)) continue;
    const bCap = Math.max(0, Number(b.totalCapital) || 0);
    for (const sh of b.shareholders || []) {
      if (!matchShareholderToUser(sh, user, { allUsers })) continue;
      const amt = Math.max(0, Number(sh.contributedAmount) || 0);
      const pct =
        bCap > 0 ? calculateShareholderPercentage(amt, bCap) : Math.max(0, Number(sh.percentage) || 0);
      buildingIds.add(b.id);
      totalContributedAmount += amt;
      items.push({
        entryId: sh.id,
        buildingId: b.id,
        buildingName: b.name,
        contributedAmount: amt,
        percentage: pct,
        startMonth: getShareholderStartMonth(sh),
        endMonth: normalizeMonthKey(sh.endMonth),
      });
    }
  }

  items.sort((a, b) => a.buildingName.localeCompare(b.buildingName, 'vi'));
  return {
    buildingCount: buildingIds.size,
    totalContributedAmount,
    items,
  };
}

export function isUserBuildingShareholder(
  building?: Pick<Building, 'shareholders' | 'shareholderUserIds'> | null,
  userOrId?: string | ShareholderMatchableUser | null,
  allUsers?: ReadonlyArray<ShareholderMatchableUser>
): boolean {
  if (!building || !userOrId) return false;
  if (typeof userOrId === 'string') {
    const trimmed = userOrId.trim();
    if (!trimmed) return false;
    if (Array.isArray(building.shareholderUserIds) && building.shareholderUserIds.includes(trimmed)) {
      return true;
    }
    if (Array.isArray(building.shareholders)) {
      return building.shareholders.some(
        (s) => s.userId === trimmed || (s.shareholderId && s.shareholderId === trimmed)
      );
    }
    return false;
  }

  const uid = String(userOrId.id || '').trim();
  if (uid && Array.isArray(building.shareholderUserIds) && building.shareholderUserIds.includes(uid)) {
    return true;
  }
  if (Array.isArray(building.shareholders)) {
    return building.shareholders.some((s) => matchShareholderToUser(s, userOrId, { allUsers }));
  }
  return false;
}

export function buildShareholderReportId(buildingId: string, monthKey: string): string {
  const safeBuilding = buildingId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = monthKey.replace(/[^0-9-]/g, '');
  return `${safeBuilding}__${safeMonth}`;
}

export type CapitalRegistrationStatus = 'pending' | 'approved' | 'rejected';

export interface CapitalProject {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  imageUrl?: string;
  totalTargetCapital: number;
  raisedAmount: number;
  deadline: string; // YYYY-MM-DD
  expectedReturnNote: string;
  description?: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  linkedBuildingId?: string;
  active: boolean;
  createdAt: string;
  createdBy?: string;
}

export interface CapitalRegistration {
  id: string;
  ownerId: string;
  projectId: string;
  projectName: string;
  userId: string;
  fullName: string;
  username: string;
  amount: number;
  payoutFrequencyNote?: string;
  note?: string;
  transferContent: string;
  status: CapitalRegistrationStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}

export interface ShareholderPersonalPayoutItem {
  id: string;
  monthKey: string;
  buildingId: string;
  buildingName: string;
  contributedAmount: number;
  percentage: number;
  shareAmount: number;
  status: ShareholderPayoutStatus;
  paidAt: string;
  /** True when the period has not started yet and has no real recorded revenue/expense activity */
  isUpcoming?: boolean;
  /** Human-readable period range (dd/mm/yy – dd/mm/yy) */
  periodLabelVi?: string;
}

export function formatDateDdMmYy(value?: string | null): string {
  if (!value) return '---';
  const trimmed = String(value).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1].slice(2)}`;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(2);
  return `${dd}/${mm}/${yy}`;
}
