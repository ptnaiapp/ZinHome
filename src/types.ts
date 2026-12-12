export type RoomStatus = 'vacant' | 'occupied' | 'expiring' | 'maintenance';
export type ExpenseCategory = 'electricity_water' | 'maintenance' | 'internet_cleaning' | 'management' | 'other';
export type ResidenceStatus = 'unregistered' | 'registered' | 'expiring';
export type AssetScope = 'building' | 'room';
export type AssetCondition = 'good' | 'maintenance' | 'broken';

export type NavTab = 'overview' | 'buildings' | 'rooms' | 'residence' | 'assets';
export type WaterMode = 'meter' | 'per_person';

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

export interface Building {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  totalFloors: number;
  operationNote: string;
  defaultElecPrice: number;
  waterMode: WaterMode;
  defaultWaterPrice: number;
  waterPerPersonPrice: number;
  defaultServiceFee: number;
  defaultParkingFee: number;
  images: string[];
  coverImageIndex: number;
  floorPlanImage: string;
  floorPlanNote: string;
  landlordName: string;
  landlordPhone: string;
  leaseStart: string;
  leaseEnd: string;
  leaseFiles: BuildingLeaseFile[];
  pcccItems: PcccItem[];
  houseRules: string;
}

export interface Room {
  id: string;
  ownerId: string;
  buildingId: string;
  code: string;
  floor: number;
  area: number;
  occupants: number;
  rentPrice: number;
  status: RoomStatus;
  tenantName: string;
  tenantPhone: string;
  contractEnd: string;
  residenceExpiry: string;
  imageUrl: string;
  description: string;
  elecOld: number;
  elecNew: number;
  waterOld: number;
  waterNew: number;
  serviceFee: number;
  parkingFee: number;
  isPaidThisMonth: boolean;
  paidAmount: number;
}

export interface Expense {
  id: string;
  ownerId: string;
  buildingId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
}

export interface ResidenceRecord {
  id: string;
  ownerId: string;
  buildingId: string;
  roomId: string;
  roomCode: string;
  tenantName: string;
  cccdNumber: string;
  phone: string;
  status: ResidenceStatus;
  registeredDate: string;
  expiryDate: string;
  cccdFrontRef: string;
  cccdBackRef: string;
  contractRef: string;
  note: string;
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

export const LIMITS = {
  NAME_MAX: 120,
  ADDRESS_MAX: 240,
  CODE_MAX: 32,
  PHONE_MAX: 24,
  DATE_MAX: 24,
  DESC_MAX: 600,
  NOTE_MAX: 300,
  URL_MAX: 300,
  TITLE_MAX: 140,
  CATEGORY_MAX: 60,
  OP_NOTE_MAX: 1500,
  FLOORPLAN_NOTE_MAX: 1500,
  HOUSE_RULES_MAX: 4000,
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

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  electricity_water: 'Điện / Nước tổng',
  maintenance: 'Sửa chữa / Bảo trì',
  internet_cleaning: 'Internet / Vệ sinh',
  management: 'Quản lý / Vận hành',
  other: 'Chi phí khác',
};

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

export function formatVND(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value || 0)) + ' đ';
}

export function calculateRoomMonthlyTotal(room: Room, building?: Building): {
  elecUsed: number;
  elecCost: number;
  waterUsed: number;
  waterCost: number;
  waterMode: WaterMode;
  occupants: number;
  total: number;
} {
  const elecPrice = building?.defaultElecPrice ?? 3800;
  const waterMode: WaterMode = building?.waterMode ?? 'meter';
  const waterPrice = building?.defaultWaterPrice ?? 22000;
  const waterPerPersonPrice = building?.waterPerPersonPrice ?? 100000;
  const occupants = Math.max(1, Number(room.occupants) || 1);

  const elecUsed = Math.max(0, (room.elecNew || 0) - (room.elecOld || 0));
  const waterUsed = Math.max(0, (room.waterNew || 0) - (room.waterOld || 0));
  const elecCost = elecUsed * elecPrice;
  const waterCost =
    waterMode === 'per_person' ? occupants * waterPerPersonPrice : waterUsed * waterPrice;
  const total =
    (room.rentPrice || 0) +
    elecCost +
    waterCost +
    (room.serviceFee || 0) +
    (room.parkingFee || 0);

  return { elecUsed, elecCost, waterUsed, waterCost, waterMode, occupants, total };
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getDaysUntil(dateStr: string): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return null;
  }
  const [year, month, day] = parts;
  const target = new Date(year, month - 1, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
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

