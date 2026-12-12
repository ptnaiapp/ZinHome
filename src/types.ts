export type RoomStatus = 'vacant' | 'occupied' | 'expiring' | 'maintenance';
export type ExpenseCategory = 'electricity_water' | 'maintenance' | 'internet_cleaning' | 'management' | 'other';
export type ResidenceStatus = 'unregistered' | 'registered' | 'expiring';
export type AssetScope = 'building' | 'room';
export type AssetCondition = 'good' | 'maintenance' | 'broken';

export type NavTab = 'overview' | 'buildings' | 'residence' | 'assets';

export interface Building {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  defaultElecPrice: number;
  defaultWaterPrice: number;
  defaultServiceFee: number;
  defaultParkingFee: number;
}

export interface Room {
  id: string;
  ownerId: string;
  buildingId: string;
  code: string;
  floor: number;
  area: number;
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
  total: number;
} {
  const elecPrice = building?.defaultElecPrice ?? 3800;
  const waterPrice = building?.defaultWaterPrice ?? 22000;
  const elecUsed = Math.max(0, (room.elecNew || 0) - (room.elecOld || 0));
  const waterUsed = Math.max(0, (room.waterNew || 0) - (room.waterOld || 0));
  const elecCost = elecUsed * elecPrice;
  const waterCost = waterUsed * waterPrice;
  const total =
    (room.rentPrice || 0) +
    elecCost +
    waterCost +
    (room.serviceFee || 0) +
    (room.parkingFee || 0);

  return { elecUsed, elecCost, waterUsed, waterCost, total };
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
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
  const parts = room.residenceExpiry.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return null;
  }
  const [year, month, day] = parts;
  const expiryDate = new Date(year, month - 1, day);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.ceil((expiryDate.getTime() - today.getTime()) / 86400000);

  if (daysLeft > 15) {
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

