import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ACCOUNT_ROLE_META,
  AccountPermissions,
  AccountRole,
  AccountStatus,
  ArchiveDocument,
  AssetItem,
  Building,
  BuildingFloorConfig,
  BuildingShareholder,
  CapitalProject,
  CapitalRegistration,
  CloudSyncStatus,
  Expense,
  ExpenseCategory,
  LIMITS,
  MaintenancePriority,
  MaintenanceReport,
  MaintenanceStatus,
  ResidenceRecord,
  ResidenceStatus,
  Room,
  RoomHistoryRecord,
  RoomInvoice,
  RoomMember,
  RoomPaymentStatus,
  RoomWaterBillingMode,
  SHAREHOLDER_EXPENSE_CATEGORIES,
  ShareholderCashflowEntry,
  ShareholderExpenseBreakdown,
  ShareholderMonthlyReport,
  ShareholderPayoutRecord,
  ShareholderPayoutStatus,
  Shareholder2PaybackSchedule,
  ShareholderPersonalPayoutItem,
  StaffAccount,
  TENANT_DEFAULT_PASSWORD,
  buildElectricityBillExpenseId,
  buildElectricityIncomeId,
  buildMaintenanceExpenseId,
  buildMasterRentExpenseId,
  buildParkingFeeIncomeId,
  buildPropertyManagementExpenseId,
  buildRoomRentIncomeId,
  buildServiceFeeIncomeId,
  buildShareholderReportId,
  buildWaterFeeIncomeId,
  canAccountManageShareholder2,
  getAllowedManagedShareholderRoles,
  canEditFinance,
  calculateRoomMonthlyTotal,
  calculateRoomParkingFee,
  calculateShareholderPercentage,
  countRoomVehicles,
  createEmptyShareholderExpenses,
  createSafeId,
  findMatchingMemberForResidence,
  findMatchingResidenceForMember,
  findMatchingTenantAccount,
  formatVND,
  generateUniqueTenantUsername,
  getShareholderReportEntries,
  sumShareholderCashflowEntries,
  getDaysUntil,
  getDefaultPermissionsForRole,
  getResidenceContractRefs,
  getRoomSeoAvailability,
  hasTenantAccountMarkers,
  inferHcmcDistrict,
  isAdminOrSuperAdmin,
  isBuildingArchived,
  isSeoRestrictedAccount,
  isShareholderActiveInMonth,
  isShareholderRole,
  isShareholderRoleAccount,
  isSuperAdminAccount,
  isTenantAccount,
  getUserCapitalSummary,
  isUserBuildingShareholder,
  matchShareholderToUser,
  resolveShareholderUserAccount,
  normalizeAccountPermissions,
  normalizeBillingDay,
  normalizeBuildingFloors,
  DEFAULT_MIN_REPORT_MONTH,
  getBuildingEffectiveFromMonth,
  getBuildingPeriodLockStatus,
  getShareholderStartMonth,
  normalizeBuildingRentCycles,
  normalizeBuildingWaterMode,
  normalizeHcmcDistrict,
  normalizeHandoverDate,
  normalizeMonthKey,
  normalizePeriodUnlockDay,
  normalizeRoomWaterBillingMode,
  normalizeUnlockedMonths,
  planTenantAccountsSync,
  resolveRentForMonth,
} from '../types';
import {
  ArchivedBuildingDetails,
  computeBuildingArchivedSummary,
} from '../lib/buildingArchive';
import {
  computeBuildingElectricityAuto,
  computeBuildingParkingFeeAuto,
  computeBuildingRoomRentAuto,
  computeBuildingServiceFeeAuto,
  computeBuildingWaterFeeAuto,
  getBuildingMonthCashflowSummary,
  getLedgerMonthKey,
} from '../lib/cashflowLedger';
import {
  normalizeShareholder2Schedule,
  syncShareholder2PayoutLedger,
} from '../lib/shareholder2Schedule';
import {
  FIRESTORE_COLLECTIONS,
  MAX_FIRESTORE_DOC_BYTES,
  SUPER_ADMIN_DEFAULT_PASS,
  SUPER_ADMIN_FULLNAME,
  SUPER_ADMIN_USERNAME,
  db,
  estimateFirestoreDocBytes,
  formatFirestoreErrorMessage,
  stripUndefined,
  testFirestoreConnection,
} from '../lib/firebase';
import { deleteLocalFileData, sanitizeAvatarUrl } from '../lib/documentStorage';
import { clearPersistedNavState, updatePersistedNavState } from '../lib/navStatePersistence';
import {
  BUILDING_EXTERIOR_SAMPLE,
  DEFAULT_HOUSE_RULES,
  getDefaultSampleAccounts,
  getInitialSampleData,
} from '../data/sampleData';

const TRIAL_STORAGE_KEY = 'zinhome_trial_data_v1';
const ACTIVE_ACCOUNT_STORAGE_KEY = 'zinhome_active_account_v1';
const AUTH_SESSION_STORAGE_KEY = 'zinhome_auth_session_v1';
const REMEMBERED_LOGIN_STORAGE_KEY = 'zinhome_remembered_account_v1';
const DEFAULT_OWNER_ID = 'zinhome_shared';

interface StoredAuthSession {
  accountId: string;
  username: string;
  fullName?: string;
  role?: AccountRole;
  roleLabel?: string;
  isSuperAdmin?: boolean;
  buildingScope?: StaffAccount['buildingScope'];
  allowedBuildingIds?: string[];
  permissions?: AccountPermissions;
  seoTeamId?: string;
  createdBy?: string;
  linkedBuildingId?: string;
  linkedRoomId?: string;
  linkedMemberId?: string;
  activeSessionId: string;
  signedInAt: string;
}

function generateSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `sess_${Date.now()}_${rand}`;
}

function getDeviceInfoLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  const os = /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Thiết bị khác';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
        ? 'Safari'
        : /Firefox\//i.test(ua)
          ? 'Firefox'
          : 'Trình duyệt';
  return `${browser} · ${os}`;
}

export function getRememberedLogin(): { remember: boolean; identifier: string } {
  try {
    const raw = localStorage.getItem(REMEMBERED_LOGIN_STORAGE_KEY);
    if (!raw) return { remember: true, identifier: '' };
    const parsed = JSON.parse(raw) as { remember?: boolean; identifier?: string };
    return {
      remember: parsed.remember !== false,
      identifier: typeof parsed.identifier === 'string' ? parsed.identifier : '',
    };
  } catch {
    return { remember: true, identifier: '' };
  }
}

function readStoredAuthSession(): StoredAuthSession | null {
  try {
    const rawLocal = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    const rawSession = sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    const raw = rawLocal || rawSession;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (!parsed || !parsed.accountId || !parsed.activeSessionId) return null;
    return {
      accountId: parsed.accountId,
      username: parsed.username || '',
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : undefined,
      role: parsed.role,
      roleLabel: typeof parsed.roleLabel === 'string' ? parsed.roleLabel : undefined,
      isSuperAdmin: parsed.isSuperAdmin === true,
      buildingScope: parsed.buildingScope,
      allowedBuildingIds: Array.isArray(parsed.allowedBuildingIds)
        ? parsed.allowedBuildingIds
        : undefined,
      permissions:
        parsed.permissions && typeof parsed.permissions === 'object'
          ? (parsed.permissions as AccountPermissions)
          : undefined,
      seoTeamId: typeof parsed.seoTeamId === 'string' ? parsed.seoTeamId : undefined,
      createdBy: typeof parsed.createdBy === 'string' ? parsed.createdBy : undefined,
      linkedBuildingId:
        typeof parsed.linkedBuildingId === 'string' ? parsed.linkedBuildingId : undefined,
      linkedRoomId: typeof parsed.linkedRoomId === 'string' ? parsed.linkedRoomId : undefined,
      linkedMemberId:
        typeof parsed.linkedMemberId === 'string' ? parsed.linkedMemberId : undefined,
      activeSessionId: parsed.activeSessionId,
      signedInAt: parsed.signedInAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeStoredAuthSession(session: StoredAuthSession, persistent: boolean) {
  const serialized = JSON.stringify(session);
  try {
    if (persistent) {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, serialized);
      localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, session.accountId);
      sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(AUTH_SESSION_STORAGE_KEY, serialized);
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      localStorage.removeItem(ACTIVE_ACCOUNT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function clearStoredAuthSession() {
  try {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_ACCOUNT_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

interface WorkspaceData {
  buildings: Building[];
  rooms: Room[];
  expenses: Expense[];
  invoices: RoomInvoice[];
  residences: ResidenceRecord[];
  assets: AssetItem[];
  accounts: StaffAccount[];
  roomHistories: RoomHistoryRecord[];
  documents: ArchiveDocument[];
  shareholderReports: ShareholderMonthlyReport[];
  maintenanceReports: MaintenanceReport[];
}

interface StoreContextValue extends WorkspaceData {
  allBuildings: Building[];
  activeAccount: StaffAccount;
  activePermissions: AccountPermissions;
  isSuperAdmin: boolean;
  shareholderBuildings: Building[];
  shareholderBuildingIds: string[];
  shareholderArchivedBuildings: Building[];
  archivedBuildings: Building[];
  archivedDetailsByBuildingId: Record<string, ArchivedBuildingDetails>;
  loadingArchivedBuildingId: string | null;
  loadArchivedBuildingDetails: (
    buildingId: string,
    force?: boolean
  ) => Promise<ArchivedBuildingDetails | null>;
  canAccessShareholders: boolean;
  shareholderInvoices: RoomInvoice[];
  shareholderRooms: Room[];
  shareholderExpenses: Expense[];
  shareholderCloudError: string | null;
  accountResolved: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  forcedLogoutNotice: string | null;
  clearForcedLogoutNotice: () => void;
  loadingData: boolean;
  syncing: boolean;
  cloudStatus: CloudSyncStatus;
  cloudError: string | null;
  isCloudEmpty: boolean;
  lastSyncedAt: string | null;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  syncLocalDataToFirebase: () => Promise<void>;
  retryCloudConnection: () => void;
  resetTrialData: () => void;

  loginWithCredentials: (
    identifier: string,
    password: string,
    rememberAccount?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  saveAccount: (account: StaffAccount, isNew: boolean) => Promise<void>;
  toggleAccountStatus: (accountId: string, status: AccountStatus) => Promise<void>;
  deleteAccount: (accountId: string) => Promise<void>;

  seoTeamMembers: StaffAccount[];
  saveSeoTeamMember: (
    member: {
      id?: string;
      fullName: string;
      username: string;
      email?: string;
      phone?: string;
      password?: string;
      status: AccountStatus;
      buildingScope: StaffAccount['buildingScope'];
      allowedBuildingIds: string[];
      note?: string;
    },
    isNew: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleSeoTeamMemberStatus: (
    memberId: string,
    status: AccountStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteSeoTeamMember: (memberId: string) => Promise<{ ok: boolean; error?: string }>;
  updateMyAccountProfile: (input: {
    fullName: string;
    phone: string;
    email?: string;
    avatarUrl?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankAccountHolder?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  saveBuilding: (
    building: Building,
    isNew: boolean,
    options?: { applyBillingDayToAllRooms?: boolean }
  ) => Promise<void>;
  updateBuildingSeoCommission: (buildingId: string, seoCommission: string) => Promise<void>;
  saveBuildingFloors: (
    buildingId: string,
    floors: BuildingFloorConfig[],
    toastLabel?: string
  ) => Promise<void>;
  deleteBuilding: (buildingId: string) => Promise<void>;
  archiveBuilding: (
    buildingId: string,
    options: { endDate: string; note?: string }
  ) => Promise<{
    ok: boolean;
    deletedTenantAccountsCount: number;
    error?: string;
  }>;

  saveRoom: (
    room: Room,
    isNew: boolean,
    options?: {
      residencesToUpsert?: ResidenceRecord[];
      residenceIdsToDelete?: string[];
      skipAutoResidenceSync?: boolean;
    }
  ) => Promise<boolean>;
  updateRoomStatus: (roomId: string, status: Room['status']) => Promise<void>;
  quickToggleRoomSeo: (
    roomId: string,
    seoEnabled: boolean,
    seoCommission?: string
  ) => Promise<void>;
  updateRoomRenewalStatus: (
    roomId: string,
    patch: { renewalConfirmed?: boolean; newTenantDeposited?: boolean }
  ) => Promise<void>;
  updateRoomPaymentStatus: (roomId: string, paymentStatus: RoomPaymentStatus) => Promise<void>;
  updateRoomResidenceExpiry: (roomId: string, residenceExpiry: string) => Promise<void>;
  updateRoomBilling: (
    roomId: string,
    billing: Pick<
      Room,
      | 'elecOld'
      | 'elecNew'
      | 'waterOld'
      | 'waterNew'
      | 'serviceFee'
      | 'parkingFee'
      | 'isPaidThisMonth'
      | 'paidAmount'
    > & {
      occupants?: number;
      vehicleCount?: number;
      paymentStatus?: RoomPaymentStatus;
      members?: RoomMember[];
      tenantName?: string;
      tenantPhone?: string;
      waterBillingMode?: RoomWaterBillingMode;
      waterBillingType?: RoomWaterBillingMode;
      customWaterPrice?: number | null;
    }
  ) => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;
  deleteRoomsBatch: (
    roomIds: string[]
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  deleteTenantEntriesBatch: (
    entries: Array<{
      roomId: string;
      memberId?: string;
      fullName: string;
      phone?: string;
      residenceId?: string | null;
    }>
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  reorderRoomsLayout: (
    updates: Array<{ roomId: string; floor: number; sortOrder: number }>
  ) => Promise<void>;
  batchUpdateRoomBilling: (
    updates: BatchRoomBillingUpdate[],
    monthKey?: string,
    toastLabel?: string
  ) => Promise<void>;
  checkoutRoom: (
    roomId: string,
    options?: {
      moveOutDate?: string;
      depositAmount?: number;
      handoverNote?: string;
    }
  ) => Promise<void>;
  addRoomHistory: (
    entry: Omit<RoomHistoryRecord, 'id' | 'ownerId' | 'createdAt'> & {
      id?: string;
      createdAt?: string;
    }
  ) => Promise<void>;
  deleteRoomHistory: (historyId: string) => Promise<void>;
  deleteRoomUtilityPeriodsBatch: (
    roomId: string,
    monthKeys: string[]
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  deleteBuildingUtilityPeriodEntriesBatch: (
    entries: Array<{ roomId: string; monthKey: string }>
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  updateUtilityPeriodEntry: (payload: {
    roomId: string;
    monthKey: string;
    elecOld: number;
    elecNew: number;
    waterOld: number;
    waterNew: number;
    totalAmount: number;
    paymentStatus: RoomPaymentStatus;
    recordedAt: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteHistoryEntriesBatch: (
    entries: Array<{
      sourceKind: 'room_history' | 'maintenance_report' | 'maintenance_expense';
      sourceId: string;
    }>
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  updateRoomHistory: (
    historyId: string,
    patch: Partial<RoomHistoryRecord>,
    options?: {
      materialCost?: number;
      laborCost?: number;
      linkedExpenseId?: string;
      syncContractEnd?: string;
      syncResidenceNote?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;

  addExpense: (expense: Expense) => Promise<void>;
  updateExpense: (
    expenseId: string,
    patch: Partial<Expense>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteExpense: (expenseId: string) => Promise<void>;
  syncBuildingMasterRentExpenseDocs: (
    targetBuilding: Building,
    monthKeys: string[],
    options?: { forceResetOverride?: boolean }
  ) => Promise<void>;
  saveMasterRentOverride: (
    building: Building,
    monthKey: string,
    amount: number,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  resetMasterRentToContract: (
    building: Building,
    monthKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  saveElectricityOverride: (
    building: Building,
    monthKey: string,
    amount: number,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  resetElectricityToAuto: (
    building: Building,
    monthKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  resetMaintenanceOverride: (
    expenseId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  saveAutoIncomeOverride: (
    sourceType: 'room_rent_auto' | 'service_fee_auto' | 'parking_fee_auto' | 'water_fee_auto',
    building: Building,
    monthKey: string,
    amount: number,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  resetAutoIncomeToFormula: (
    sourceType: 'room_rent_auto' | 'service_fee_auto' | 'parking_fee_auto' | 'water_fee_auto',
    building: Building,
    monthKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  saveEndOfMonthExpense: (
    sourceType: 'electricity_bill_manual' | 'property_management_fee_manual',
    building: Building,
    monthKey: string,
    amount: number,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;

  saveResidence: (record: ResidenceRecord, isNew: boolean) => Promise<boolean>;
  completeResidenceAlert: (params: {
    roomId: string;
    residenceId?: string;
    note?: string;
  }) => Promise<void>;
  renewRoomContract: (params: {
    roomId: string;
    contractEnd: string;
    contractStart?: string;
  }) => Promise<void>;
  deleteResidence: (residenceId: string) => Promise<void>;
  deleteResidencesBatch: (
    residenceIds: string[]
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;

  saveAsset: (asset: AssetItem, isNew: boolean) => Promise<void>;
  saveAssetsBatch: (items: { asset: AssetItem; isNew: boolean }[]) => Promise<boolean>;
  updateAssetCondition: (
    assetId: string,
    condition: AssetItem['condition'],
    note: string
  ) => Promise<void>;
  deleteAsset: (assetId: string) => Promise<void>;
  deleteAssetScopesBatch: (
    scopes: Array<{ scope: 'building' | 'room'; buildingId: string; roomId?: string }>
  ) => Promise<{ ok: boolean; deletedCount: number; deletedAssets: number; error?: string }>;
  copyRoomAssetsBatch: (input: {
    targetRoomIds: string[];
    sourceItems: Array<
      Pick<AssetItem, 'name' | 'category' | 'quantity' | 'condition' | 'note'>
    >;
    mode: 'append' | 'overwrite';
  }) => Promise<boolean>;

  saveArchiveDocument: (docItem: ArchiveDocument, isNew?: boolean) => Promise<boolean>;
  saveArchiveDocumentsBatch: (docItems: ArchiveDocument[]) => Promise<boolean>;
  deleteArchiveDocument: (docId: string) => Promise<void>;
  deleteArchiveDocumentsBatch: (
    docIds: string[]
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;

  saveMaintenanceReport: (input: {
    title: string;
    description: string;
    priority: MaintenancePriority;
    images: string[];
    buildingId?: string;
    roomId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateMaintenanceReportStatus: (input: {
    reportId: string;
    status: MaintenanceStatus;
    adminNote?: string;
    repairNote?: string;
    materialCost?: number;
    laborCost?: number;
    totalCost?: number;
    expenseMonthKey?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteMaintenanceReport: (reportId: string) => Promise<{ ok: boolean; error?: string }>;
  deleteMaintenanceReportsBatch: (
    reportIds: string[]
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
  syncExistingTenantAccounts: (options?: { silent?: boolean }) => Promise<{
    ok: boolean;
    created: number;
    updated: number;
    error?: string;
  }>;
  mergeDuplicateTenantAccounts: (
    primaryAccountId: string,
    duplicateAccountIds: string[]
  ) => Promise<{
    ok: boolean;
    mergedCount: number;
    transferredRefs: number;
    error?: string;
  }>;

  saveBuildingShareholders: (
    buildingId: string,
    totalCapital: number,
    shareholders: BuildingShareholder[]
  ) => Promise<boolean>;
  saveShareholderMonthlyReport: (
    buildingId: string,
    monthKey: string,
    expenses: ShareholderExpenseBreakdown,
    otherExpenseNote: string,
    entries?: ShareholderCashflowEntry[]
  ) => Promise<boolean>;
  toggleShareholderPayout: (
    buildingId: string,
    monthKey: string,
    shareholderId: string,
    nextStatus: ShareholderPayoutStatus
  ) => Promise<boolean>;
  cleanupPre2027CashflowData: () => Promise<{
    ok: boolean;
    deletedExpenses: number;
    deletedReports: number;
    error?: string;
  }>;
  unlockBuildingPeriodsEarly: (buildingIds: string[], monthKey: string) => Promise<boolean>;

  // Cổng Cổ đông (isolated personal capital view + online projects + shareholder_2 delegation)
  myShareholderContributions: Array<{
    entryId: string;
    buildingId: string;
    buildingName: string;
    contributedAmount: number;
    percentage: number;
    startMonth: string;
    endMonth?: string;
  }>;
  myShareholderPayoutHistory: ShareholderPersonalPayoutItem[];
  capitalProjects: CapitalProject[];
  capitalRegistrations: CapitalRegistration[];
  capitalCloudError: string | null;
  saveCapitalProject: (
    project: Omit<CapitalProject, 'id' | 'ownerId' | 'createdAt'> & { id?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleCapitalProjectActive: (
    projectId: string,
    active: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteCapitalProject: (projectId: string) => Promise<{ ok: boolean; error?: string }>;
  submitCapitalRegistration: (input: {
    projectId: string;
    amount: number;
    payoutFrequencyNote?: string;
    note?: string;
  }) => Promise<{ ok: boolean; registration?: CapitalRegistration; error?: string }>;
  approveCapitalRegistration: (
    registrationId: string,
    reviewNote?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  rejectCapitalRegistration: (
    registrationId: string,
    reviewNote?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  managedShareholder2Accounts: StaffAccount[];
  saveShareholder2Account: (
    member: {
      id?: string;
      role?: 'shareholder_1' | 'shareholder_2';
      fullName: string;
      username: string;
      email: string;
      phone: string;
      password: string;
      status: AccountStatus;
      note: string;
      paybackSchedule?: Shareholder2PaybackSchedule;
      shareholder2Schedule?: Shareholder2PaybackSchedule;
    },
    isNew: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleShareholder2Status: (
    accountId: string,
    status: AccountStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteShareholder2Account: (accountId: string) => Promise<{ ok: boolean; error?: string }>;
}

export interface BatchRoomBillingUpdate {
  roomId: string;
  elecOld?: number;
  elecNew: number;
  elecCostOverride?: number | null;
  waterOld?: number;
  waterNew?: number;
  waterBillingMode?: RoomWaterBillingMode;
  waterBillingType?: RoomWaterBillingMode;
  customWaterPrice?: number | null;
  waterQuota?: number;
  waterUnitPriceOverride?: number;
  waterCostOverride?: number | null;
  rentPrice?: number;
  serviceTotal?: number;
  paymentStatus?: RoomPaymentStatus;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function coerceDateString(value: unknown, fallback = '2026-12-12'): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function normalizeBuildingRecord(b: Partial<Building> & { id?: string }, fallback?: Building): Building {
  const images =
    Array.isArray(b.images) && b.images.length > 0
      ? b.images
      : fallback?.images || [BUILDING_EXTERIOR_SAMPLE];
  const resolvedName = b.name || fallback?.name || 'Zin Home';
  const resolvedAddress = b.address || fallback?.address || '';
  const rawDistrict =
    typeof b.district === 'string' && b.district.trim()
      ? normalizeHcmcDistrict(b.district)
      : fallback?.district?.trim()
        ? normalizeHcmcDistrict(fallback.district)
        : inferHcmcDistrict(resolvedAddress, resolvedName);
  return {
    id: b.id || fallback?.id || '',
    ownerId: b.ownerId || fallback?.ownerId || DEFAULT_OWNER_ID,
    name: resolvedName,
    address: resolvedAddress,
    district: rawDistrict,
    totalFloors: Math.max(1, Number(b.totalFloors) || fallback?.totalFloors || 3),
    defaultBillingDay: normalizeBillingDay(b.defaultBillingDay ?? fallback?.defaultBillingDay ?? 5),
    handoverDate: normalizeHandoverDate(b.handoverDate ?? fallback?.handoverDate),
    effectiveFromMonth:
      normalizeHandoverDate(b.handoverDate ?? fallback?.handoverDate)?.slice(0, 7) ??
      normalizeMonthKey(b.effectiveFromMonth) ??
      normalizeMonthKey(fallback?.effectiveFromMonth) ??
      DEFAULT_MIN_REPORT_MONTH,
    periodUnlockDay: normalizePeriodUnlockDay(b.periodUnlockDay ?? fallback?.periodUnlockDay),
    unlockedMonths: normalizeUnlockedMonths(
      Array.isArray(b.unlockedMonths) ? b.unlockedMonths : fallback?.unlockedMonths
    ),
    floors: normalizeBuildingFloors(
      Array.isArray(b.floors) ? b.floors : fallback?.floors
    ),
    operationNote: b.operationNote ?? fallback?.operationNote ?? '',
    defaultElecPrice: Number(b.defaultElecPrice) || fallback?.defaultElecPrice || 3800,
    waterMode: normalizeBuildingWaterMode(b.waterMode ?? fallback?.waterMode),
    defaultWaterPrice: Number(b.defaultWaterPrice) || fallback?.defaultWaterPrice || 22000,
    waterPerPersonPrice:
      b.waterPerPersonPrice !== undefined
        ? Number(b.waterPerPersonPrice) || 0
        : fallback?.waterPerPersonPrice ?? 100000,
    waterPerRoomPrice:
      b.waterPerRoomPrice !== undefined
        ? Math.max(0, Number(b.waterPerRoomPrice) || 0)
        : fallback?.waterPerRoomPrice ?? 150000,
    defaultServiceFee:
      b.defaultServiceFee !== undefined
        ? Number(b.defaultServiceFee) || 0
        : fallback?.defaultServiceFee ?? 150000,
    defaultParkingFee:
      b.vehicleFee !== undefined
        ? Number(b.vehicleFee) || 0
        : b.defaultParkingFee !== undefined
          ? Number(b.defaultParkingFee) || 0
          : fallback?.vehicleFee ?? fallback?.defaultParkingFee ?? 120000,
    freeVehiclesPerRoom:
      b.freeVehiclesPerRoom !== undefined
        ? Math.max(0, Math.round(Number(b.freeVehiclesPerRoom) || 0))
        : fallback?.freeVehiclesPerRoom ?? 0,
    vehicleFee:
      b.vehicleFee !== undefined
        ? Math.max(0, Number(b.vehicleFee) || 0)
        : b.defaultParkingFee !== undefined
          ? Math.max(0, Number(b.defaultParkingFee) || 0)
          : fallback?.vehicleFee ?? fallback?.defaultParkingFee ?? 120000,
    images,
    coverImageIndex: Math.min(
      Math.max(0, Number(b.coverImageIndex) || 0),
      Math.max(0, images.length - 1)
    ),
    floorPlanImage: b.floorPlanImage ?? fallback?.floorPlanImage ?? '',
    floorPlanNote: b.floorPlanNote ?? fallback?.floorPlanNote ?? '',
    landlordName: b.landlordName ?? fallback?.landlordName ?? '',
    landlordPhone: b.landlordPhone ?? fallback?.landlordPhone ?? '',
    leaseStart: b.leaseStart ?? fallback?.leaseStart ?? '',
    leaseEnd: b.leaseEnd ?? fallback?.leaseEnd ?? '',
    masterDeposit: Math.max(
      0,
      Math.round(Number(b.masterDeposit ?? fallback?.masterDeposit ?? 0) || 0)
    ),
    masterRent:
      b.masterRent !== undefined || fallback?.masterRent !== undefined
        ? Math.max(0, Math.round(Number(b.masterRent ?? fallback?.masterRent ?? 0) || 0))
        : undefined,
    rentCycles: normalizeBuildingRentCycles(
      b.rentCycles ?? fallback?.rentCycles ?? []
    ),
    leaseFiles: Array.isArray(b.leaseFiles) ? b.leaseFiles : fallback?.leaseFiles || [],
    pcccItems: Array.isArray(b.pcccItems) ? b.pcccItems : fallback?.pcccItems || [],
    houseRules: b.houseRules ?? fallback?.houseRules ?? DEFAULT_HOUSE_RULES,
    seoCommission:
      typeof b.seoCommission === 'string'
        ? b.seoCommission
        : fallback?.seoCommission ?? '',
    ...(() => {
      const totalCapital = Math.max(
        0,
        Math.round(Number(b.totalCapital ?? fallback?.totalCapital ?? 0) || 0)
      );
      const rawShareholders = Array.isArray(b.shareholders)
        ? b.shareholders
        : Array.isArray(fallback?.shareholders)
          ? fallback.shareholders
          : [];
      const seenEntryIds = new Set<string>();
      const shareholders: BuildingShareholder[] = [];
      for (let idx = 0; idx < rawShareholders.length; idx++) {
        const item = rawShareholders[idx];
        if (!item || typeof item !== 'object') continue;
        const legacyShId = String((item as Partial<BuildingShareholder>).shareholderId || '').trim();
        const rawUserId = String(item.userId || legacyShId || '').trim();
        const rawEntryId = String(item.id || legacyShId || (rawUserId ? `sh_${rawUserId}` : `sh_idx_${idx}`)).trim();
        let entryId = rawEntryId || `sh_idx_${idx}`;
        if (seenEntryIds.has(entryId)) {
          entryId = `${entryId}_${idx}`;
        }
        seenEntryIds.add(entryId);
        const userId = rawUserId || `unlinked_${entryId}`;
        const contributedAmount = Math.max(0, Math.round(Number(item.contributedAmount) || 0));
        const percentage =
          totalCapital > 0
            ? calculateShareholderPercentage(contributedAmount, totalCapital)
            : Math.max(0, Math.round((Number(item.percentage) || 0) * 100) / 100);
        shareholders.push({
          id: entryId,
          userId,
          shareholderId: legacyShId || undefined,
          fullName: String(item.fullName || item.username || 'Cổ đông').trim(),
          username: String(item.username || '').trim().toLowerCase(),
          contributedAmount,
          percentage,
          startMonth: getShareholderStartMonth(item),
          endMonth: normalizeMonthKey(item.endMonth),
          note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
          addedAt:
            typeof item.addedAt === 'string' && item.addedAt.trim()
              ? item.addedAt.trim()
              : new Date().toISOString(),
        });
      }
      const rawUserIds = Array.isArray(b.shareholderUserIds)
        ? b.shareholderUserIds.map((u) => String(u || '').trim()).filter(Boolean)
        : [];
      const shareholderUserIds = Array.from(
        new Set([...rawUserIds, ...shareholders.map((s) => s.userId).filter(Boolean)])
      );
      return { totalCapital, shareholders, shareholderUserIds };
    })(),
    status: b.status === 'archived' || fallback?.status === 'archived' ? 'archived' : 'active',
    archivedSummary: b.archivedSummary ?? fallback?.archivedSummary,
  };
}

function normalizeShareholderReportRecord(
  raw: Partial<ShareholderMonthlyReport> & { id?: string }
): ShareholderMonthlyReport {
  const buildingId = String(raw.buildingId || '').trim();
  const monthKey =
    typeof raw.monthKey === 'string' && /^\d{4}-\d{2}$/.test(raw.monthKey)
      ? raw.monthKey
      : new Date().toISOString().slice(0, 7);
  const baseExpenses = createEmptyShareholderExpenses();
  const rawExpenses = (raw.expenses || {}) as Partial<ShareholderExpenseBreakdown>;
  for (const cat of SHAREHOLDER_EXPENSE_CATEGORIES) {
    baseExpenses[cat.key] = Math.max(0, Math.round(Number(rawExpenses[cat.key]) || 0));
  }
  const payouts: Record<string, ShareholderPayoutRecord> = {};
  if (raw.payouts && typeof raw.payouts === 'object' && !Array.isArray(raw.payouts)) {
    for (const [key, rec] of Object.entries(raw.payouts)) {
      if (!key || !rec || typeof rec !== 'object') continue;
      const status: ShareholderPayoutStatus = rec.status === 'paid' ? 'paid' : 'unpaid';
      payouts[key] = stripUndefined({
        status,
        paidAt: typeof rec.paidAt === 'string' && rec.paidAt.trim() ? rec.paidAt.trim() : undefined,
        updatedBy:
          typeof rec.updatedBy === 'string' && rec.updatedBy.trim()
            ? rec.updatedBy.trim()
            : undefined,
      });
    }
  }
  const normalizedEntries = Array.isArray(raw.entries)
    ? getShareholderReportEntries({ entries: raw.entries })
    : undefined;
  return stripUndefined({
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : buildShareholderReportId(buildingId, monthKey),
    ownerId: String(raw.ownerId || DEFAULT_OWNER_ID),
    buildingId,
    monthKey,
    expenses: baseExpenses,
    entries: normalizedEntries,
    otherExpenseNote: typeof raw.otherExpenseNote === 'string' ? raw.otherExpenseNote : '',
    payouts,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt.trim()
        : new Date().toISOString(),
    updatedBy:
      typeof raw.updatedBy === 'string' && raw.updatedBy.trim() ? raw.updatedBy.trim() : undefined,
  });
}

function sanitizeRoomMember(
  m: Partial<RoomMember>,
  fallbackId?: string
): RoomMember {
  const status: ResidenceStatus | undefined =
    m.residenceStatus === 'unregistered' ||
    m.residenceStatus === 'registered' ||
    m.residenceStatus === 'expiring'
      ? m.residenceStatus
      : undefined;
  const cccdNumber =
    typeof m.cccdNumber === 'string' && m.cccdNumber.trim()
      ? clampStr(m.cccdNumber.trim(), 24)
      : undefined;
  const residenceRegisteredDate =
    typeof m.residenceRegisteredDate === 'string' && m.residenceRegisteredDate.trim()
      ? clampStr(m.residenceRegisteredDate.trim(), LIMITS.DATE_MAX)
      : undefined;
  const residenceExpiryDate =
    typeof m.residenceExpiryDate === 'string' && m.residenceExpiryDate.trim()
      ? clampStr(m.residenceExpiryDate.trim(), LIMITS.DATE_MAX)
      : undefined;

  return stripUndefined({
    id: clampStr((m.id || fallbackId || createSafeId('mem')).trim(), 64),
    fullName: clampStr((m.fullName || '').trim(), LIMITS.NAME_MAX),
    phone: clampStr((m.phone || '').trim(), LIMITS.PHONE_MAX),
    vehicleType: clampStr((m.vehicleType || 'Không có xe').trim(), LIMITS.VEHICLE_TYPE_MAX),
    licensePlate: clampStr((m.licensePlate || '').trim().toUpperCase(), LIMITS.PLATE_MAX),
    isRepresentative: Boolean(m.isRepresentative),
    cccdNumber,
    residenceStatus: status,
    residenceRegisteredDate,
    residenceExpiryDate,
  });
}

function normalizeResidenceRecord(
  raw: Partial<ResidenceRecord> & { id: string }
): ResidenceRecord {
  const status: ResidenceStatus =
    raw.status === 'registered' || raw.status === 'expiring'
      ? raw.status
      : 'unregistered';
  const contractRefs = getResidenceContractRefs(raw)
    .map((u) => clampStr(u, LIMITS.URL_MAX))
    .filter(Boolean)
    .slice(0, 12);
  const memberId =
    typeof raw.memberId === 'string' && raw.memberId.trim()
      ? clampStr(raw.memberId.trim(), 64)
      : undefined;
  return stripUndefined({
    ...(raw as ResidenceRecord),
    id: clampStr(String(raw.id || createSafeId('res')).trim(), 96),
    ownerId: raw.ownerId || DEFAULT_OWNER_ID,
    buildingId: clampStr(String(raw.buildingId || '').trim(), 96),
    roomId: clampStr(String(raw.roomId || '').trim(), 96),
    roomCode: clampStr(String(raw.roomCode || '').trim(), LIMITS.CODE_MAX),
    memberId,
    tenantName: clampStr(String(raw.tenantName || '').trim(), LIMITS.NAME_MAX),
    cccdNumber: clampStr(String(raw.cccdNumber || '').trim(), 24),
    phone: clampStr(String(raw.phone || '').trim(), LIMITS.PHONE_MAX),
    status,
    registeredDate: clampStr(String(raw.registeredDate || '').trim(), LIMITS.DATE_MAX),
    expiryDate: clampStr(String(raw.expiryDate || '').trim(), LIMITS.DATE_MAX),
    cccdFrontRef: clampStr(String(raw.cccdFrontRef || '').trim(), LIMITS.URL_MAX),
    cccdBackRef: clampStr(String(raw.cccdBackRef || '').trim(), LIMITS.URL_MAX),
    contractRef: contractRefs[0] || '',
    contractRefs,
    note: clampStr(String(raw.note || '').trim(), LIMITS.NOTE_MAX),
    profileCompleted: status === 'registered' ? Boolean(raw.profileCompleted) : false,
    completedAt:
      typeof raw.completedAt === 'string' && raw.completedAt.trim()
        ? clampStr(raw.completedAt.trim(), LIMITS.DATE_MAX)
        : undefined,
  });
}

function computeResidenceSyncFromRoom(params: {
  previousRoom?: Room;
  nextRoom: Room;
  residences: ResidenceRecord[];
}): {
  updatedResidences: ResidenceRecord[];
  deletedResidenceIds: string[];
} {
  const { previousRoom, nextRoom, residences } = params;
  const roomResidences = residences.filter((r) => r.roomId === nextRoom.id);
  if (roomResidences.length === 0) {
    return { updatedResidences: [], deletedResidenceIds: [] };
  }

  const prevMembers = previousRoom?.members || [];
  const nextMembers = nextRoom.members || [];
  const claimedResIds = new Set<string>();
  const updatedResidences: ResidenceRecord[] = [];
  const deletedResidenceIds: string[] = [];

  for (const member of nextMembers) {
    const prevMember = prevMembers.find((pm) => pm.id === member.id);
    let matched = findMatchingResidenceForMember(roomResidences, {
      buildingId: nextRoom.buildingId,
      roomId: nextRoom.id,
      memberId: member.id,
      phone: member.phone,
      cccdNumber: member.cccdNumber,
      fullName: member.fullName,
      excludeIds: claimedResIds,
    });
    if (!matched && prevMember) {
      matched = findMatchingResidenceForMember(roomResidences, {
        buildingId: previousRoom?.buildingId || nextRoom.buildingId,
        roomId: nextRoom.id,
        memberId: prevMember.id,
        phone: prevMember.phone,
        cccdNumber: prevMember.cccdNumber,
        fullName: prevMember.fullName,
        excludeIds: claimedResIds,
      });
    }
    if (!matched) continue;
    claimedResIds.add(matched.id);

    const nameChanged = !prevMember || member.fullName !== (prevMember.fullName || '').trim();
    const phoneChanged = !prevMember || member.phone !== (prevMember.phone || '').trim();
    const cccdChanged =
      Boolean(member.cccdNumber) &&
      (!prevMember || (member.cccdNumber || '') !== (prevMember.cccdNumber || '').trim());
    const expiryChanged = Boolean(
      previousRoom &&
        member.isRepresentative &&
        nextRoom.residenceExpiry !== previousRoom.residenceExpiry
    );

    const nextTenantName =
      nameChanged || !matched.tenantName.trim() ? member.fullName : matched.tenantName;
    const nextPhone =
      phoneChanged || !matched.phone.trim() ? member.phone : matched.phone;
    const nextCccd = cccdChanged && member.cccdNumber ? member.cccdNumber : matched.cccdNumber;
    const nextExpiry = expiryChanged ? nextRoom.residenceExpiry : matched.expiryDate;

    const changed =
      matched.buildingId !== nextRoom.buildingId ||
      matched.roomCode !== nextRoom.code ||
      (matched.memberId || '') !== member.id ||
      matched.tenantName !== nextTenantName ||
      matched.phone !== nextPhone ||
      matched.cccdNumber !== nextCccd ||
      matched.expiryDate !== nextExpiry;

    if (changed) {
      const contractRefs = getResidenceContractRefs(matched);
      updatedResidences.push(
        stripUndefined({
          ...matched,
          buildingId: nextRoom.buildingId,
          roomId: nextRoom.id,
          roomCode: nextRoom.code,
          memberId: member.id,
          tenantName: nextTenantName,
          phone: nextPhone,
          cccdNumber: nextCccd,
          expiryDate: nextExpiry,
          contractRef: contractRefs[0] || '',
          contractRefs,
        })
      );
    }
  }

  if (previousRoom) {
    const survivingIds = new Set(nextMembers.map((m) => m.id));
    const removedMembers = prevMembers.filter((pm) => !survivingIds.has(pm.id));
    for (const rm of removedMembers) {
      const match = findMatchingResidenceForMember(roomResidences, {
        buildingId: previousRoom.buildingId || nextRoom.buildingId,
        roomId: nextRoom.id,
        memberId: rm.id,
        phone: rm.phone,
        cccdNumber: rm.cccdNumber,
        fullName: rm.fullName,
        excludeIds: claimedResIds,
      });
      if (match) {
        claimedResIds.add(match.id);
        deletedResidenceIds.push(match.id);
      }
    }
  }

  if (
    previousRoom &&
    (nextRoom.code !== previousRoom.code || nextRoom.buildingId !== previousRoom.buildingId)
  ) {
    for (const res of roomResidences) {
      if (claimedResIds.has(res.id)) continue;
      if (res.buildingId !== nextRoom.buildingId || res.roomCode !== nextRoom.code) {
        updatedResidences.push(
          stripUndefined({
            ...res,
            buildingId: nextRoom.buildingId,
            roomCode: nextRoom.code,
          })
        );
      }
    }
  }

  return { updatedResidences, deletedResidenceIds };
}

function normalizeRoomRecord(r: Partial<Room> & { id: string }, fallback?: Room): Room {
  const rawStatus = r.status || fallback?.status || 'vacant';
  const rawTenantName =
    typeof r.tenantName === 'string'
      ? r.tenantName.trim()
      : (fallback?.tenantName || '').trim();
  const rawTenantPhone =
    typeof r.tenantPhone === 'string'
      ? r.tenantPhone.trim()
      : (fallback?.tenantPhone || '').trim();
  const isPaid = Boolean(r.isPaidThisMonth);
  let paymentStatus: RoomPaymentStatus = fallback?.paymentStatus || (isPaid ? 'paid' : 'upcoming');
  if (r.paymentStatus === 'paid' || r.paymentStatus === 'upcoming' || r.paymentStatus === 'debt') {
    paymentStatus = r.paymentStatus;
  }
  if (isPaid) {
    paymentStatus = 'paid';
  } else if (paymentStatus === 'paid') {
    paymentStatus = 'upcoming';
  }

  let members: RoomMember[] = [];
  if (Array.isArray(r.members)) {
    members = r.members.filter(
      (m): m is RoomMember => Boolean(m && typeof m === 'object' && (m.fullName || '').trim())
    );
  } else if (fallback?.members && fallback.members.length > 0) {
    members = fallback.members.filter(
      (m): m is RoomMember => Boolean(m && typeof m === 'object' && (m.fullName || '').trim())
    );
  }

  const hasOccupant = members.length > 0 || Boolean(rawTenantName);
  const status: Room['status'] = rawStatus === 'vacant' && hasOccupant ? 'occupied' : rawStatus;

  if (members.length === 0 && (status === 'occupied' || status === 'expiring') && rawTenantName) {
    members = [
      {
        id: `mem_${r.id}_1`,
        fullName: rawTenantName,
        phone: rawTenantPhone,
        vehicleType: (Number(r.parkingFee) || 0) > 0 ? 'Xe máy' : 'Không có xe',
        licensePlate: '',
        isRepresentative: true,
      },
    ];
  } else if (members.length > 0 && !members.some((m) => m.isRepresentative)) {
    members = members.map((m, idx) => (idx === 0 ? { ...m, isRepresentative: true } : m));
  }

  const repMember = members.find((m) => m.isRepresentative) || members[0];
  const resolvedTenantName = rawTenantName || repMember?.fullName.trim() || '';
  const resolvedTenantPhone = rawTenantPhone || repMember?.phone.trim() || '';

  const occupants =
    members.length > 0
      ? members.length
      : r.occupants !== undefined
        ? Math.max(0, Number(r.occupants) || 0)
        : fallback?.occupants ?? (status === 'vacant' || status === 'maintenance' ? 0 : 1);

  const vehicleCount =
    members.length > 0
      ? countRoomVehicles(members)
      : r.vehicleCount !== undefined
        ? Math.max(0, Number(r.vehicleCount) || 0)
        : fallback?.vehicleCount ?? 0;

  const normalizedFloor =
    r.floor !== undefined && r.floor !== null && !Number.isNaN(Number(r.floor))
      ? Math.max(0, Math.round(Number(r.floor)))
      : fallback?.floor !== undefined && !Number.isNaN(Number(fallback.floor))
        ? Math.max(0, Math.round(Number(fallback.floor)))
        : 1;

  return {
    ...(fallback as Room),
    ...(r as Room),
    floor: normalizedFloor,
    ownerId: r.ownerId || fallback?.ownerId || DEFAULT_OWNER_ID,
    status,
    tenantName: resolvedTenantName,
    tenantPhone: resolvedTenantPhone,
    occupants,
    vehicleCount,
    contractStart:
      typeof r.contractStart === 'string'
        ? r.contractStart
        : fallback?.contractStart ?? '',
    contractEnd:
      typeof r.contractEnd === 'string'
        ? r.contractEnd
        : fallback?.contractEnd ?? '',
    residenceExpiry:
      typeof r.residenceExpiry === 'string'
        ? r.residenceExpiry
        : fallback?.residenceExpiry ?? '',
    paymentStatus,
    billingDay: normalizeBillingDay(r.billingDay ?? fallback?.billingDay ?? 5),
    promoStartDate:
      typeof r.promoStartDate === 'string' && r.promoStartDate.trim()
        ? r.promoStartDate.trim()
        : undefined,
    promoEndDate:
      typeof r.promoEndDate === 'string' && r.promoEndDate.trim()
        ? r.promoEndDate.trim()
        : undefined,
    promoRentAmount:
      r.promoRentAmount !== undefined &&
      r.promoRentAmount !== null &&
      Number(r.promoRentAmount) > 0
        ? Math.max(0, Math.round(Number(r.promoRentAmount) || 0))
        : undefined,
    depositAmount:
      r.depositAmount !== undefined
        ? Math.max(0, Number(r.depositAmount) || 0)
        : fallback?.depositAmount ?? 0,
    depositManual:
      typeof r.depositManual === 'boolean' ? r.depositManual : fallback?.depositManual,
    waterBillingMode: normalizeRoomWaterBillingMode(
      r.waterBillingType ??
        r.waterBillingMode ??
        fallback?.waterBillingType ??
        fallback?.waterBillingMode
    ),
    waterBillingType: normalizeRoomWaterBillingMode(
      r.waterBillingType ??
        r.waterBillingMode ??
        fallback?.waterBillingType ??
        fallback?.waterBillingMode
    ),
    customWaterPrice:
      r.customWaterPrice !== undefined && r.customWaterPrice !== null
        ? Math.max(0, Number(r.customWaterPrice) || 0)
        : fallback?.customWaterPrice,
    elecCostOverride:
      r.elecCostOverride !== undefined && r.elecCostOverride !== null
        ? Math.max(0, Number(r.elecCostOverride) || 0)
        : fallback?.elecCostOverride,
    sortOrder:
      typeof r.sortOrder === 'number' && !Number.isNaN(r.sortOrder)
        ? Math.max(0, Math.round(r.sortOrder))
        : typeof fallback?.sortOrder === 'number' && !Number.isNaN(fallback.sortOrder)
          ? Math.max(0, Math.round(fallback.sortOrder))
          : undefined,
    members,
    isPaidThisMonth: paymentStatus === 'paid',
    seoEnabled:
      status !== 'vacant'
        ? false
        : typeof r.seoEnabled === 'boolean'
          ? r.seoEnabled
          : typeof fallback?.seoEnabled === 'boolean'
            ? fallback.seoEnabled
            : true,
    seoCommission:
      typeof r.seoCommission === 'string'
        ? r.seoCommission
        : fallback?.seoCommission ?? '',
    seoCommissionOverride:
      typeof r.seoCommissionOverride === 'boolean'
        ? r.seoCommissionOverride
        : fallback?.seoCommissionOverride,
    seoImages: Array.isArray(r.seoImages)
      ? r.seoImages.filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))
      : fallback?.seoImages || (r.imageUrl ? [r.imageUrl] : []),
    seoUpdatedAt:
      typeof r.seoUpdatedAt === 'string'
        ? r.seoUpdatedAt
        : fallback?.seoUpdatedAt ?? '',
    renewalConfirmed: (() => {
      const contractDays = getDaysUntil(
        typeof r.contractEnd === 'string' ? r.contractEnd : fallback?.contractEnd ?? ''
      );
      const inWindow = contractDays !== null && contractDays >= 0 && contractDays <= 30;
      if (status === 'vacant' && !inWindow) return false;
      return Boolean(r.renewalConfirmed ?? fallback?.renewalConfirmed ?? false);
    })(),
    newTenantDeposited: (() => {
      const contractDays = getDaysUntil(
        typeof r.contractEnd === 'string' ? r.contractEnd : fallback?.contractEnd ?? ''
      );
      const inWindow = contractDays !== null && contractDays >= 0 && contractDays <= 30;
      if (status === 'vacant' && !inWindow) return false;
      return Boolean(r.newTenantDeposited ?? fallback?.newTenantDeposited ?? false);
    })(),
  };
}

function normalizeAccountRecord(
  a: Partial<StaffAccount> & { id: string },
  fallback?: StaffAccount
): StaffAccount {
  const rawRole = String(a.role || '').trim().toLowerCase();
  const foldedRole = rawRole
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  const normalizedUsername = (a.username || fallback?.username || 'user').trim().toLowerCase();
  const implicitTenant = hasTenantAccountMarkers({
    id: a.id || fallback?.id,
    role: a.role,
    roleLabel: a.roleLabel || fallback?.roleLabel,
    linkedRoomId: a.linkedRoomId || fallback?.linkedRoomId,
    linkedMemberId: a.linkedMemberId || fallback?.linkedMemberId,
    note: a.note || fallback?.note,
  });
  const parsedRole: AccountRole =
    foldedRole === 'super admin' || foldedRole === 'super_admin' || foldedRole === 'superadmin'
      ? 'super_admin'
      : foldedRole === 'admin'
        ? 'admin'
        : foldedRole === 'manager' ||
            foldedRole === 'accountant' ||
            foldedRole === 'staff' ||
            foldedRole === 'seo_leader'
          ? (foldedRole as AccountRole)
          : foldedRole === 'shareholder_2' ||
              foldedRole === 'shareholder 2' ||
              foldedRole.includes('co dong 2')
            ? 'shareholder_2'
            : foldedRole === 'shareholder_1' ||
                foldedRole === 'shareholder 1' ||
                foldedRole.includes('co dong 1')
              ? 'shareholder_1'
              : foldedRole === 'shareholder' || foldedRole.includes('co dong')
                ? 'shareholder'
                : implicitTenant
                  ? 'tenant'
                  : foldedRole === 'seo' || foldedRole === 'viewer' || foldedRole === 'tenant'
                    ? (foldedRole as AccountRole)
                    : foldedRole.includes('truong nhom seo') || foldedRole.includes('seo leader')
                      ? 'seo_leader'
                      : foldedRole.includes('seo')
                        ? 'seo'
                        : foldedRole.includes('chi xem') ||
                            foldedRole.includes('ctv') ||
                            foldedRole.includes('collab') ||
                            foldedRole.includes('cong tac')
                          ? 'viewer'
                          : fallback?.role || 'viewer';

  const isSuperAdmin =
    parsedRole === 'super_admin' ||
    a.isSuperAdmin === true ||
    fallback?.isSuperAdmin === true ||
    a.id === 'acc_admin' ||
    normalizedUsername === SUPER_ADMIN_USERNAME;
  const role: AccountRole = isSuperAdmin ? 'super_admin' : parsedRole;

  const isPrimaryOwner = a.id === 'acc_admin' || normalizedUsername === SUPER_ADMIN_USERNAME;
  const isLocked = !isPrimaryOwner && (a.active === false || a.status === 'locked');
  const status: AccountStatus = isLocked
    ? 'locked'
    : a.active === true || a.status === 'active' || isPrimaryOwner
      ? 'active'
      : fallback?.status || 'active';

  const buildingScope = isSuperAdmin
    ? 'all'
    : a.buildingScope === 'specific' || a.buildingScope === 'all'
      ? a.buildingScope
      : fallback?.buildingScope || 'all';
  const allowedBuildingIds = isSuperAdmin
    ? []
    : Array.isArray(a.allowedBuildingIds)
      ? a.allowedBuildingIds.filter((id): id is string => typeof id === 'string')
      : fallback?.allowedBuildingIds || [];

  const rawPass =
    typeof a.password === 'string' && a.password
      ? a.password
      : typeof a.accessCode === 'string' && a.accessCode
        ? a.accessCode
        : fallback?.password || fallback?.accessCode || '';

  const resolvedPass =
    isPrimaryOwner && !a.password && rawPass === '123456'
      ? SUPER_ADMIN_DEFAULT_PASS
      : rawPass;

  const resolvedFullName =
    isPrimaryOwner &&
    (!a.fullName || a.fullName === 'Phạm Thanh Nam' || a.fullName === 'Super Admin')
      ? SUPER_ADMIN_FULLNAME
      : a.fullName || fallback?.fullName || 'Người dùng Zin Home';

  const resolvedSeoTeamId =
    typeof a.seoTeamId === 'string' && a.seoTeamId.trim()
      ? a.seoTeamId.trim()
      : fallback?.seoTeamId || (role === 'seo_leader' ? `team_${a.id || fallback?.id || 'default'}` : undefined);
  const resolvedCreatedBy =
    typeof a.createdBy === 'string' && a.createdBy.trim()
      ? a.createdBy.trim()
      : fallback?.createdBy;

  const isTenant = role === 'tenant';
  const resolvedLinkedBuildingId =
    typeof a.linkedBuildingId === 'string' && a.linkedBuildingId.trim()
      ? a.linkedBuildingId.trim()
      : fallback?.linkedBuildingId;
  const resolvedLinkedRoomId =
    typeof a.linkedRoomId === 'string' && a.linkedRoomId.trim()
      ? a.linkedRoomId.trim()
      : fallback?.linkedRoomId;
  const resolvedLinkedMemberId =
    typeof a.linkedMemberId === 'string' && a.linkedMemberId.trim()
      ? a.linkedMemberId.trim()
      : fallback?.linkedMemberId;

  return {
    id: a.id || fallback?.id || '',
    ownerId: a.ownerId || fallback?.ownerId || DEFAULT_OWNER_ID,
    fullName: resolvedFullName,
    username: a.username || fallback?.username || 'user',
    email: a.email ?? fallback?.email ?? '',
    phone: a.phone ?? fallback?.phone ?? '',
    avatarUrl: sanitizeAvatarUrl(a.avatarUrl ?? fallback?.avatarUrl),
    password: resolvedPass,
    accessCode: resolvedPass,
    role,
    roleLabel: isSuperAdmin
      ? ACCOUNT_ROLE_META.super_admin.shortLabel
      : role === 'tenant'
        ? ACCOUNT_ROLE_META.tenant.shortLabel
        : a.roleLabel || ACCOUNT_ROLE_META[role].shortLabel,
    isSuperAdmin,
    status,
    active: status === 'active',
    buildingScope: isTenant ? 'specific' : buildingScope,
    allowedBuildingIds: isTenant
      ? resolvedLinkedBuildingId
        ? [resolvedLinkedBuildingId]
        : allowedBuildingIds.slice(0, 1)
      : allowedBuildingIds,
    permissions: normalizeAccountPermissions(role, a.permissions || fallback?.permissions),
    note: a.note ?? fallback?.note ?? '',
    createdAt: coerceDateString(a.createdAt, fallback?.createdAt || '2026-12-12'),
    seoTeamId: isTenant || isShareholderRole(role) ? undefined : resolvedSeoTeamId,
    createdBy: resolvedCreatedBy,
    linkedBuildingId: resolvedLinkedBuildingId,
    linkedRoomId: resolvedLinkedRoomId,
    linkedMemberId: resolvedLinkedMemberId,
    bankName: typeof a.bankName === 'string' ? a.bankName : fallback?.bankName,
    bankAccountNumber:
      typeof a.bankAccountNumber === 'string' ? a.bankAccountNumber : fallback?.bankAccountNumber,
    bankAccountHolder:
      typeof a.bankAccountHolder === 'string' ? a.bankAccountHolder : fallback?.bankAccountHolder,
    canManageShareholder2: role === 'shareholder_1' ? a.canManageShareholder2 === true : false,
    canManageSubShareholders:
      role === 'shareholder' ? a.canManageSubShareholders === true : false,
    paybackSchedule:
      role === 'shareholder_1'
        ? normalizeShareholder2Schedule(
            a.paybackSchedule ??
              a.shareholder2Schedule ??
              fallback?.paybackSchedule ??
              fallback?.shareholder2Schedule
          )
        : undefined,
    shareholder2Schedule:
      role === 'shareholder_2'
        ? normalizeShareholder2Schedule(a.shareholder2Schedule ?? fallback?.shareholder2Schedule)
        : undefined,
    linkedRoomCode:
      typeof a.linkedRoomCode === 'string' && a.linkedRoomCode.trim()
        ? a.linkedRoomCode.trim()
        : fallback?.linkedRoomCode,
    linkedRentPrice:
      typeof a.linkedRentPrice === 'number' && Number.isFinite(a.linkedRentPrice)
        ? Math.max(0, Math.round(a.linkedRentPrice))
        : fallback?.linkedRentPrice,
    linkedDepositAmount:
      typeof a.linkedDepositAmount === 'number' && Number.isFinite(a.linkedDepositAmount)
        ? Math.max(0, Math.round(a.linkedDepositAmount))
        : fallback?.linkedDepositAmount,
    linkedPromoRentAmount:
      typeof a.linkedPromoRentAmount === 'number' && Number.isFinite(a.linkedPromoRentAmount) && a.linkedPromoRentAmount > 0
        ? Math.max(0, Math.round(a.linkedPromoRentAmount))
        : undefined,
    linkedPromoStartDate:
      typeof a.linkedPromoStartDate === 'string' && a.linkedPromoStartDate.trim()
        ? a.linkedPromoStartDate.trim()
        : undefined,
    linkedPromoEndDate:
      typeof a.linkedPromoEndDate === 'string' && a.linkedPromoEndDate.trim()
        ? a.linkedPromoEndDate.trim()
        : undefined,
    linkedContractStart:
      typeof a.linkedContractStart === 'string'
        ? a.linkedContractStart
        : fallback?.linkedContractStart,
    linkedContractEnd:
      typeof a.linkedContractEnd === 'string'
        ? a.linkedContractEnd
        : fallback?.linkedContractEnd,
    linkedRoomStatus: a.linkedRoomStatus ?? fallback?.linkedRoomStatus,
    linkedBillingDay:
      a.linkedBillingDay !== undefined
        ? normalizeBillingDay(a.linkedBillingDay)
        : fallback?.linkedBillingDay !== undefined
          ? normalizeBillingDay(fallback.linkedBillingDay)
          : undefined,
    activeSessionId: typeof a.activeSessionId === 'string' ? a.activeSessionId : fallback?.activeSessionId,
    lastLoginAt: typeof a.lastLoginAt === 'string' ? a.lastLoginAt : fallback?.lastLoginAt,
    lastDeviceInfo: typeof a.lastDeviceInfo === 'string' ? a.lastDeviceInfo : fallback?.lastDeviceInfo,
  };
}

function buildCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function buildInvoiceForRoom(
  room: Room,
  building?: Building,
  customMonthKey?: string
): RoomInvoice {
  const monthKey =
    customMonthKey && /^\d{4}-\d{2}$/.test(customMonthKey)
      ? customMonthKey
      : buildCurrentMonthKey();
  const calc = calculateRoomMonthlyTotal(room, building, monthKey);
  const nowIso = new Date().toISOString();
  const isPaid = room.paymentStatus === 'paid' || room.isPaidThisMonth;
  return stripUndefined({
    id: `inv_${room.id}_${monthKey}`,
    ownerId: room.ownerId || DEFAULT_OWNER_ID,
    buildingId: room.buildingId,
    roomId: room.id,
    roomCode: room.code,
    monthKey,
    tenantName: room.tenantName || '',
    rentPrice: calc.effectiveRent,
    originalRentPrice: calc.isPromoActive ? calc.originalRent : undefined,
    isPromoApplied: calc.isPromoActive ? true : undefined,
    elecOld: Math.max(0, Number(room.elecOld) || 0),
    elecNew: Math.max(0, Number(room.elecNew) || 0),
    elecUsed: calc.elecUsed,
    elecCost: calc.elecCost,
    elecCostOverride: room.elecCostOverride,
    waterMode: calc.waterMode,
    waterBillingMode: normalizeRoomWaterBillingMode(
      room.waterBillingType ?? room.waterBillingMode
    ),
    waterBillingType: normalizeRoomWaterBillingMode(
      room.waterBillingType ?? room.waterBillingMode
    ),
    customWaterPrice: room.customWaterPrice,
    waterOld: Math.max(0, Number(room.waterOld) || 0),
    waterNew: Math.max(0, Number(room.waterNew) || 0),
    waterUsed: calc.waterUsed,
    waterQuota: room.waterQuota,
    waterUnitPriceOverride: room.waterUnitPriceOverride,
    waterCostOverride: room.waterCostOverride,
    occupants: calc.occupants,
    waterCost: calc.waterCost,
    serviceFee: Math.max(0, Number(room.serviceFee) || 0),
    parkingFee: Math.max(0, Number(room.parkingFee) || 0),
    totalAmount: calc.total,
    paymentStatus: room.paymentStatus,
    isPaid,
    paidAmount: isPaid ? Math.max(0, Number(room.paidAmount) || calc.total) : 0,
    paidAt: isPaid ? nowIso : '',
    updatedAt: nowIso,
  });
}

function buildInitialInvoices(rooms: Room[], buildings: Building[]): RoomInvoice[] {
  const bMap = new Map(buildings.map((b) => [b.id, b]));
  return rooms
    .filter((r) => r.status === 'occupied' || r.status === 'expiring' || r.isPaidThisMonth)
    .map((r) => buildInvoiceForRoom(r, bMap.get(r.buildingId)));
}

function loadLocalWorkspace(): WorkspaceData {
  try {
    const raw = localStorage.getItem(TRIAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
      if (parsed && Array.isArray(parsed.buildings) && Array.isArray(parsed.rooms)) {
        const sampleSeed = getInitialSampleData(DEFAULT_OWNER_ID);
        const sampleBuildingsById = new Map(sampleSeed.buildings.map((b) => [b.id, b]));
        const sampleRoomsById = new Map(sampleSeed.rooms.map((r) => [r.id, r]));
        const sampleAccountsById = new Map(sampleSeed.accounts.map((a) => [a.id, a]));
        const rawAccounts =
          Array.isArray(parsed.accounts) && parsed.accounts.length > 0
            ? parsed.accounts
            : sampleSeed.accounts;
        const normalizedBuildings = parsed.buildings.map((b) =>
          normalizeBuildingRecord(b, sampleBuildingsById.get(b.id))
        );
        const normalizedRooms = parsed.rooms.map((r) =>
          normalizeRoomRecord(r, sampleRoomsById.get(r.id))
        );
        return {
          buildings: normalizedBuildings,
          rooms: normalizedRooms,
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : sampleSeed.expenses,
          invoices:
            Array.isArray(parsed.invoices) && parsed.invoices.length > 0
              ? parsed.invoices
              : buildInitialInvoices(normalizedRooms, normalizedBuildings),
          residences: (
            Array.isArray(parsed.residences) ? parsed.residences : sampleSeed.residences
          ).map((r) => normalizeResidenceRecord(r)),
          assets: Array.isArray(parsed.assets) ? parsed.assets : sampleSeed.assets,
          accounts: rawAccounts.map((a) =>
            normalizeAccountRecord(a, sampleAccountsById.get(a.id))
          ),
          roomHistories: Array.isArray(parsed.roomHistories)
            ? parsed.roomHistories
            : sampleSeed.roomHistories,
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          shareholderReports: Array.isArray(parsed.shareholderReports)
            ? parsed.shareholderReports.map((r) => normalizeShareholderReportRecord(r))
            : [],
          maintenanceReports: Array.isArray(parsed.maintenanceReports)
            ? parsed.maintenanceReports
            : [],
        };
      }
    }
  } catch {
    // Fallback to fresh sample data
  }
  const seed = getInitialSampleData(DEFAULT_OWNER_ID);
  return {
    ...seed,
    invoices: buildInitialInvoices(seed.rooms, seed.buildings),
    documents: [],
    shareholderReports: [],
    maintenanceReports: [],
  };
}

function loadStoredActiveAccountId(): string {
  const session = readStoredAuthSession();
  if (session?.accountId) return session.accountId;
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function clampStr(val: string, max: number): string {
  return (val || '').slice(0, max);
}

type CloudColKey = keyof typeof FIRESTORE_COLLECTIONS;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [localSessionId, setLocalSessionId] = useState<string | null>(null);
  const [forcedLogoutNotice, setForcedLogoutNotice] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [pendingWrites, setPendingWrites] = useState(0);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('connecting');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [shareholderCloudError, setShareholderCloudError] = useState<string | null>(null);
  const [isCloudEmpty, setIsCloudEmpty] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [listenerNonce, setListenerNonce] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [buildingsSnapshotReady, setBuildingsSnapshotReady] = useState(false);
  const [archivedDetailsByBuildingId, setArchivedDetailsByBuildingId] = useState<
    Record<string, ArchivedBuildingDetails>
  >({});
  const [loadingArchivedBuildingId, setLoadingArchivedBuildingId] = useState<string | null>(null);
  const [capitalProjects, setCapitalProjects] = useState<CapitalProject[]>([]);
  const [allCapitalRegistrations, setAllCapitalRegistrations] = useState<CapitalRegistration[]>([]);
  const [capitalCloudError, setCapitalCloudError] = useState<string | null>(null);

  const [data, setData] = useState<WorkspaceData>(() => loadLocalWorkspace());
  const [activeAccountId, setActiveAccountId] = useState<string>(() =>
    loadStoredActiveAccountId()
  );

  const localSessionIdRef = useRef<string | null>(localSessionId);
  localSessionIdRef.current = localSessionId;

  const sessionStartedAtRef = useRef<number>(0);
  const tenantRoleRepairIdsRef = useRef<Set<string>>(new Set());
  const repairedHieuNhatLinkRef = useRef(false);
  const syncedShareholderLinksRef = useRef(false);

  const clearForcedLogoutNotice = useCallback(() => {
    setForcedLogoutNotice(null);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    try {
      localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota issues when large media exists
    }
  }, [data]);

  const dataRef = useRef(data);
  dataRef.current = data;

  const isCloudEmptyRef = useRef(isCloudEmpty);
  isCloudEmptyRef.current = isCloudEmpty;

  const syncing = pendingWrites > 0;

  const beginWrite = useCallback(() => {
    setPendingWrites((n) => n + 1);
  }, []);

  const endWrite = useCallback((failedError?: unknown) => {
    setPendingWrites((n) => Math.max(0, n - 1));
    if (failedError) {
      const msg = formatFirestoreErrorMessage(failedError);
      setCloudError(msg);
      setCloudStatus('error');
      setToastMessage(msg);
    } else {
      setCloudError(null);
      setLastSyncedAt(new Date().toISOString());
      setCloudStatus(isCloudEmptyRef.current ? 'empty' : 'connected');
    }
  }, []);

  const checkPayloadSize = useCallback(
    (payload: unknown): boolean => {
      const bytes = estimateFirestoreDocBytes(payload);
      if (bytes > MAX_FIRESTORE_DOC_BYTES) {
        const msg =
          'Dữ liệu vượt quá giới hạn 1MB của Firestore. Vui lòng giảm số ảnh tải lên hoặc dán link Google Drive.';
        setCloudError(msg);
        showToast(msg);
        return false;
      }
      return true;
    },
    [showToast]
  );

  // Restore durable session from localStorage & auto-seed Super Admin in Firestore `users`
  useEffect(() => {
    let active = true;

    const storedSession = readStoredAuthSession();
    if (storedSession) {
      localSessionIdRef.current = storedSession.activeSessionId;
      sessionStartedAtRef.current = Date.now();
      setLocalSessionId(storedSession.activeSessionId);
      setActiveAccountId(storedSession.accountId);
      setIsAuthenticated(true);
    } else {
      localSessionIdRef.current = null;
      setLocalSessionId(null);
      setIsAuthenticated(false);
    }
    setAuthLoading(false);

    const bootstrapFirestoreAdmin = async () => {
      await testFirestoreConnection();
      try {
        const usersCol = collection(db, FIRESTORE_COLLECTIONS.users);
        const adminSnap = await getDocs(
          query(usersCol, where('username', '==', SUPER_ADMIN_USERNAME))
        );

        if (!active) return;

        const defaultAdmin: StaffAccount = {
          ...getDefaultSampleAccounts(DEFAULT_OWNER_ID)[0],
          id: 'acc_admin',
          fullName: SUPER_ADMIN_FULLNAME,
          username: SUPER_ADMIN_USERNAME,
          password: SUPER_ADMIN_DEFAULT_PASS,
          accessCode: SUPER_ADMIN_DEFAULT_PASS,
          role: 'super_admin',
          roleLabel: 'Super Admin',
          isSuperAdmin: true,
          status: 'active',
          active: true,
        };

        if (adminSnap.empty) {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.users, defaultAdmin.id),
            stripUndefined({ ...defaultAdmin, _updatedAt: serverTimestamp() }),
            { merge: true }
          );
        } else {
          const firstDoc = adminSnap.docs[0];
          const raw = firstDoc.data() as Partial<StaffAccount>;
          const needsBootstrapUpdate =
            !raw.password ||
            raw.accessCode === '123456' ||
            raw.active === undefined ||
            raw.role !== 'super_admin' ||
            raw.isSuperAdmin !== true;
          if (needsBootstrapUpdate) {
            const migratedPass =
              raw.password ||
              (raw.accessCode && raw.accessCode !== '123456'
                ? raw.accessCode
                : SUPER_ADMIN_DEFAULT_PASS);
            await setDoc(
              doc(db, FIRESTORE_COLLECTIONS.users, firstDoc.id),
              stripUndefined({
                ...raw,
                id: firstDoc.id,
                fullName:
                  !raw.fullName || raw.fullName === 'Phạm Thanh Nam' || raw.fullName === 'Super Admin'
                    ? SUPER_ADMIN_FULLNAME
                    : raw.fullName,
                username: SUPER_ADMIN_USERNAME,
                password: migratedPass,
                accessCode: migratedPass,
                role: 'super_admin',
                roleLabel: 'Super Admin',
                isSuperAdmin: true,
                status: 'active',
                active: true,
                buildingScope: 'all',
                allowedBuildingIds: [],
                permissions: getDefaultPermissionsForRole('super_admin'),
                _updatedAt: serverTimestamp(),
              }),
              { merge: true }
            );
          }
        }
      } catch {
        // Non-fatal if Firestore is temporarily unreachable at startup
      }
    };

    void bootstrapFirestoreAdmin();

    return () => {
      active = false;
    };
  }, []);

  // Real-time 1-account-1-device enforcement via onSnapshot on active user document
  useEffect(() => {
    if (!isAuthenticated || !activeAccountId || !localSessionId) return;

    const userDocRef = doc(db, FIRESTORE_COLLECTIONS.users, activeAccountId);
    const unsubscribe = onSnapshot(
      userDocRef,
      (docSnap) => {
        if (!docSnap.exists()) return;
        const remote = docSnap.data() as Partial<StaffAccount>;
        const currentLocalId = localSessionIdRef.current;
        if (!currentLocalId) return;

        if (remote.active === false || remote.status === 'locked') {
          clearStoredAuthSession();
          localSessionIdRef.current = null;
          setLocalSessionId(null);
          setIsAuthenticated(false);
          setForcedLogoutNotice(
            'Tài khoản của bạn đã bị Quản trị viên tạm khóa nên phiên làm việc đã tự động đăng xuất.'
          );
          return;
        }

        const remoteSessionId =
          typeof remote.activeSessionId === 'string' ? remote.activeSessionId : '';

        if (remoteSessionId && remoteSessionId !== currentLocalId) {
          if (docSnap.metadata.fromCache && Date.now() - sessionStartedAtRef.current < 4000) {
            return;
          }
          clearStoredAuthSession();
          localSessionIdRef.current = null;
          setLocalSessionId(null);
          setIsAuthenticated(false);
          setForcedLogoutNotice(
            'Tài khoản của bạn đã được đăng nhập trên một thiết bị khác nên phiên làm việc này đã tự động đăng xuất.'
          );
        }
      },
      () => {
        // Keep current session alive on transient offline/network interruptions
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, activeAccountId, localSessionId]);

  // Real-time Firestore listeners for lightweight global collections (buildings, users, documents)
  // Always load buildings so both active and archived summary cards appear instantly without extra reads.
  useEffect(() => {
    let active = true;
    setLoadingData(true);
    setBuildingsSnapshotReady(false);
    setCloudStatus('connecting');
    setCloudError(null);

    const sampleSeed = getInitialSampleData(DEFAULT_OWNER_ID);
    const sampleBuildingsById = new Map(sampleSeed.buildings.map((b) => [b.id, b]));
    const sampleAccountsById = new Map(sampleSeed.accounts.map((a) => [a.id, a]));

    const globalKeys: CloudColKey[] = ['buildings', 'users', 'documents'];
    const loadedGlobal = new Set<CloudColKey>();
    const globalCache: Record<'buildings' | 'users' | 'documents', Record<string, unknown>[]> = {
      buildings: [],
      users: [],
      documents: [],
    };

    const applyGlobal = () => {
      if (!active) return;
      if (loadedGlobal.size < globalKeys.length) return;

      setBuildingsSnapshotReady(true);
      setLastSyncedAt(new Date().toISOString());

      const buildings = globalCache.buildings.map((raw) =>
        normalizeBuildingRecord(
          raw as Partial<Building> & { id: string },
          sampleBuildingsById.get(String(raw.id || ''))
        )
      );

      const documents = (globalCache.documents as unknown as ArchiveDocument[]).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );

      const repairedIds = new Set<string>();
      const accounts =
        globalCache.users.length > 0
          ? globalCache.users.map((raw) => {
              const typedRaw = raw as Partial<StaffAccount> & { id: string };
              const normalized = normalizeAccountRecord(
                typedRaw,
                sampleAccountsById.get(String(raw.id || ''))
              );
              if (
                normalized.role === 'tenant' &&
                (typedRaw.role !== 'tenant' ||
                  typedRaw.roleLabel !== ACCOUNT_ROLE_META.tenant.shortLabel ||
                  typedRaw.buildingScope !== 'specific' ||
                  Boolean(typedRaw.seoTeamId) ||
                  Boolean(typedRaw.isSuperAdmin))
              ) {
                repairedIds.add(normalized.id);
              }
              return normalized;
            })
          : dataRef.current.accounts.length > 0
            ? dataRef.current.accounts
            : getDefaultSampleAccounts(DEFAULT_OWNER_ID);
      tenantRoleRepairIdsRef.current = repairedIds;

      const totalGlobalDocs =
        globalCache.buildings.length + globalCache.users.length + globalCache.documents.length;
      if (totalGlobalDocs === 0 && buildings.length === 0) {
        setIsCloudEmpty(true);
        setCloudStatus('empty');
        setLoadingData(false);
      } else {
        setIsCloudEmpty(false);
        setCloudError(null);
        setCloudStatus('connected');
      }

      setData((prev) => ({
        ...prev,
        buildings,
        accounts,
        documents,
      }));
    };

    const unsubscribers = globalKeys.map((key) => {
      const colName = FIRESTORE_COLLECTIONS[key];
      return onSnapshot(
        collection(db, colName),
        (snapshot) => {
          if (!active) return;
          globalCache[key as 'buildings' | 'users' | 'documents'] = snapshot.docs.map((d) => ({
            ...(d.data() as Record<string, unknown>),
            id: (d.data().id as string) || d.id,
          }));
          loadedGlobal.add(key);
          applyGlobal();
        },
        (error) => {
          if (!active) return;
          setLoadingData(false);
          setCloudError(formatFirestoreErrorMessage(error));
          setCloudStatus('error');
        }
      );
    });

    return () => {
      active = false;
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [listenerNonce]);

  const hasArchivedBuildings = useMemo(
    () => data.buildings.some((b) => isBuildingArchived(b)),
    [data.buildings]
  );

  const activeBuildingIdsKey = useMemo(
    () =>
      data.buildings
        .filter((b) => !isBuildingArchived(b))
        .map((b) => b.id)
        .sort()
        .join('|'),
    [data.buildings]
  );

  // Real-time Firestore listeners for heavy per-building detail collections.
  // When any building is archived, query ONLY active building IDs (chunks of 30) so ZERO Firestore
  // read units are spent on archived buildings' detail documents during daily operation.
  useEffect(() => {
    if (!buildingsSnapshotReady) return;

    let active = true;
    setShareholderCloudError(null);

    const sampleSeed = getInitialSampleData(DEFAULT_OWNER_ID);
    const sampleRoomsById = new Map(sampleSeed.rooms.map((r) => [r.id, r]));

    const detailKeys: Exclude<CloudColKey, 'buildings' | 'users' | 'documents'>[] = [
      'rooms',
      'expenses',
      'invoices',
      'residents',
      'assets',
      'room_histories',
      'shareholder_reports',
      'maintenance_reports',
    ];

    const activeIds = activeBuildingIdsKey ? activeBuildingIdsKey.split('|').filter(Boolean) : [];

    // All buildings are archived -> do not read any archived detail documents on daily load!
    if (hasArchivedBuildings && activeIds.length === 0) {
      setLoadingData(false);
      setIsCloudEmpty(false);
      setCloudStatus('connected');
      setData((prev) => ({
        ...prev,
        rooms: [],
        expenses: [],
        invoices: [],
        residences: [],
        assets: [],
        roomHistories: [],
        shareholderReports: [],
        maintenanceReports: [],
      }));
      return;
    }

    const loadedCols = new Set<string>();
    const cloudCache: Record<string, Record<string, unknown>[]> = {};
    detailKeys.forEach((k) => {
      cloudCache[k] = [];
    });

    const applyDetailSnapshot = () => {
      if (!active) return;
      if (loadedCols.size < detailKeys.length) return;

      const rooms = cloudCache.rooms.map((raw) =>
        normalizeRoomRecord(
          raw as Partial<Room> & { id: string },
          sampleRoomsById.get(String(raw.id || ''))
        )
      );
      const expenses = cloudCache.expenses as unknown as Expense[];
      const invoices = cloudCache.invoices as unknown as RoomInvoice[];
      const residences = cloudCache.residents.map((raw) =>
        normalizeResidenceRecord(raw as Partial<ResidenceRecord> & { id: string })
      );
      const assets = cloudCache.assets as unknown as AssetItem[];
      const roomHistories = cloudCache.room_histories as unknown as RoomHistoryRecord[];
      const shareholderReports = cloudCache.shareholder_reports.map((raw) =>
        normalizeShareholderReportRecord(
          raw as Partial<ShareholderMonthlyReport> & { id?: string }
        )
      );
      const maintenanceReports = (
        cloudCache.maintenance_reports as unknown as MaintenanceReport[]
      )
        .filter((r) => r && r.id && r.roomId)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      const totalDetailDocs = detailKeys.reduce((sum, k) => sum + cloudCache[k].length, 0);
      setLoadingData(false);
      setLastSyncedAt(new Date().toISOString());
      if (totalDetailDocs > 0 || dataRef.current.buildings.length > 0) {
        setIsCloudEmpty(false);
        setCloudError(null);
        setCloudStatus('connected');
      }

      setData((prev) => ({
        ...prev,
        rooms,
        expenses,
        invoices,
        residences,
        assets,
        roomHistories,
        shareholderReports,
        maintenanceReports,
      }));
    };

    const unsubscribers: Array<() => void> = [];

    if (!hasArchivedBuildings) {
      // No archived buildings yet -> standard single-collection listener
      for (const key of detailKeys) {
        const colName = FIRESTORE_COLLECTIONS[key];
        unsubscribers.push(
          onSnapshot(
            collection(db, colName),
            (snapshot) => {
              if (!active) return;
              if (key === 'shareholder_reports') setShareholderCloudError(null);
              cloudCache[key] = snapshot.docs.map((d) => ({
                ...(d.data() as Record<string, unknown>),
                id: (d.data().id as string) || d.id,
              }));
              loadedCols.add(key);
              applyDetailSnapshot();
            },
            (error) => {
              if (!active) return;
              const msg = formatFirestoreErrorMessage(error);
              if (key === 'shareholder_reports') {
                setShareholderCloudError(msg);
                loadedCols.add(key);
                applyDetailSnapshot();
                return;
              }
              if (key === 'maintenance_reports') {
                loadedCols.add(key);
                applyDetailSnapshot();
                return;
              }
              setLoadingData(false);
              setCloudError(msg);
              setCloudStatus('error');
            }
          )
        );
      }
    } else {
      // Archived buildings exist -> strictly scope reads to active building IDs (chunks of 30)
      const CHUNK_SIZE = 30;
      const idChunks: string[][] = [];
      for (let i = 0; i < activeIds.length; i += CHUNK_SIZE) {
        idChunks.push(activeIds.slice(i, i + CHUNK_SIZE));
      }

      for (const key of detailKeys) {
        const colName = FIRESTORE_COLLECTIONS[key];
        const chunkDocs: Record<string, unknown>[][] = idChunks.map(() => []);
        const loadedChunks = new Set<number>();

        const mergeAndApply = () => {
          const merged = new Map<string, Record<string, unknown>>();
          chunkDocs.forEach((list) =>
            list.forEach((item) => merged.set(String(item.id || ''), item))
          );
          cloudCache[key] = Array.from(merged.values());
          loadedCols.add(key);
          applyDetailSnapshot();
        };

        idChunks.forEach((chunk, chunkIdx) => {
          const q = query(collection(db, colName), where('buildingId', 'in', chunk));
          unsubscribers.push(
            onSnapshot(
              q,
              (snapshot) => {
                if (!active) return;
                if (key === 'shareholder_reports') setShareholderCloudError(null);
                chunkDocs[chunkIdx] = snapshot.docs.map((d) => ({
                  ...(d.data() as Record<string, unknown>),
                  id: (d.data().id as string) || d.id,
                }));
                loadedChunks.add(chunkIdx);
                if (loadedChunks.size >= idChunks.length) {
                  mergeAndApply();
                }
              },
              (error) => {
                if (!active) return;
                const msg = formatFirestoreErrorMessage(error);
                if (key === 'shareholder_reports') {
                  setShareholderCloudError(msg);
                  loadedChunks.add(chunkIdx);
                  if (loadedChunks.size >= idChunks.length) {
                    loadedCols.add(key);
                    applyDetailSnapshot();
                  }
                  return;
                }
                if (key === 'maintenance_reports') {
                  loadedChunks.add(chunkIdx);
                  if (loadedChunks.size >= idChunks.length) {
                    loadedCols.add(key);
                    applyDetailSnapshot();
                  }
                  return;
                }
                setLoadingData(false);
                setCloudError(msg);
                setCloudStatus('error');
              }
            )
          );
        });
      }
    }

    return () => {
      active = false;
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [listenerNonce, buildingsSnapshotReady, hasArchivedBuildings, activeBuildingIdsKey]);

  const retryCloudConnection = useCallback(() => {
    setListenerNonce((n) => n + 1);
  }, []);

  const syncLocalDataToFirebase = useCallback(async () => {
    const snapshot = dataRef.current;
    const invoicesToPush =
      snapshot.invoices.length > 0
        ? snapshot.invoices
        : buildInitialInvoices(snapshot.rooms, snapshot.buildings);

    const ops: Array<{ col: string; id: string; payload: Record<string, unknown> }> = [];

    snapshot.buildings.forEach((b) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.buildings, id: b.id, payload: stripUndefined({ ...b }) })
    );
    snapshot.rooms.forEach((r) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.rooms, id: r.id, payload: stripUndefined({ ...r }) })
    );
    snapshot.expenses.forEach((e) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.expenses, id: e.id, payload: stripUndefined({ ...e }) })
    );
    invoicesToPush.forEach((inv) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.invoices, id: inv.id, payload: stripUndefined({ ...inv }) })
    );
    snapshot.residences.forEach((res) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.residents, id: res.id, payload: stripUndefined({ ...res }) })
    );
    snapshot.assets.forEach((ast) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.assets, id: ast.id, payload: stripUndefined({ ...ast }) })
    );
    snapshot.accounts.forEach((acc) =>
      ops.push({ col: FIRESTORE_COLLECTIONS.users, id: acc.id, payload: stripUndefined({ ...acc }) })
    );
    snapshot.roomHistories.forEach((h) =>
      ops.push({
        col: FIRESTORE_COLLECTIONS.room_histories,
        id: h.id,
        payload: stripUndefined({ ...h }),
      })
    );
    snapshot.documents.forEach((d) =>
      ops.push({
        col: FIRESTORE_COLLECTIONS.documents,
        id: d.id,
        payload: stripUndefined({ ...d }),
      })
    );
    snapshot.shareholderReports.forEach((rep) =>
      ops.push({
        col: FIRESTORE_COLLECTIONS.shareholder_reports,
        id: rep.id,
        payload: stripUndefined({ ...rep }),
      })
    );
    snapshot.maintenanceReports.forEach((mr) =>
      ops.push({
        col: FIRESTORE_COLLECTIONS.maintenance_reports,
        id: mr.id,
        payload: stripUndefined({ ...mr }),
      })
    );

    for (const op of ops) {
      if (!checkPayloadSize(op.payload)) {
        return;
      }
    }

    beginWrite();
    setCloudStatus('syncing');
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((op) => {
          batch.set(doc(db, op.col, op.id), {
            ...op.payload,
            _updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      setIsCloudEmpty(false);
      endWrite();
      showToast('Đã đồng bộ toàn bộ dữ liệu hiện tại lên Firebase Cloud');
    } catch (err) {
      endWrite(err);
    }
  }, [beginWrite, endWrite, checkPayloadSize, showToast]);

  const resetTrialData = useCallback(() => {
    const seed = getInitialSampleData(DEFAULT_OWNER_ID);
    const fresh: WorkspaceData = {
      ...seed,
      invoices: buildInitialInvoices(seed.rooms, seed.buildings),
      documents: [],
      shareholderReports: [],
      maintenanceReports: [],
    };
    setData(fresh);
    setActiveAccountId('acc_admin');
    try {
      localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(fresh));
      localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, 'acc_admin');
    } catch {
      // Ignore storage error
    }
    showToast('Đã khôi phục dữ liệu mẫu ban đầu');
  }, [showToast]);

  const matchedActiveAccount = useMemo(
    () => data.accounts.find((a) => a.id === activeAccountId) || null,
    [data.accounts, activeAccountId]
  );

  const accountResolved = !isAuthenticated || Boolean(matchedActiveAccount);

  const activeAccount = useMemo<StaffAccount>(() => {
    if (matchedActiveAccount) return matchedActiveAccount;
    if (isAuthenticated && activeAccountId) {
      const storedSession = readStoredAuthSession();
      const provisionalIsSuperAdmin =
        storedSession?.isSuperAdmin === true ||
        storedSession?.role === 'super_admin' ||
        activeAccountId === 'acc_admin' ||
        (storedSession?.username || '').trim().toLowerCase() === SUPER_ADMIN_USERNAME;
      const provisionalIsTenant =
        !provisionalIsSuperAdmin &&
        hasTenantAccountMarkers({
          accountId: activeAccountId,
          role: storedSession?.role,
          roleLabel: storedSession?.roleLabel,
          linkedRoomId: storedSession?.linkedRoomId,
          linkedMemberId: storedSession?.linkedMemberId,
        });
      const provisionalRole: AccountRole = provisionalIsSuperAdmin
        ? 'super_admin'
        : provisionalIsTenant
          ? 'tenant'
          : storedSession?.role || 'staff';
      const provisionalPermissions = normalizeAccountPermissions(
        provisionalRole,
        storedSession?.permissions || getDefaultPermissionsForRole(provisionalRole)
      );
      return {
        id: activeAccountId,
        ownerId: DEFAULT_OWNER_ID,
        fullName: storedSession?.fullName || storedSession?.username || 'Tài khoản Zin Home',
        username: storedSession?.username || 'user',
        email: '',
        phone: '',
        accessCode: '',
        role: provisionalRole,
        roleLabel: storedSession?.roleLabel || ACCOUNT_ROLE_META[provisionalRole].shortLabel,
        isSuperAdmin: provisionalIsSuperAdmin,
        status: 'active',
        active: true,
        buildingScope: storedSession?.buildingScope || 'specific',
        allowedBuildingIds: storedSession?.allowedBuildingIds || [],
        permissions: provisionalPermissions,
        note: '',
        createdAt: '',
        seoTeamId:
          provisionalRole === 'tenant'
            ? undefined
            : storedSession?.seoTeamId,
        createdBy: storedSession?.createdBy,
        linkedBuildingId: storedSession?.linkedBuildingId,
        linkedRoomId: storedSession?.linkedRoomId,
        linkedMemberId: storedSession?.linkedMemberId,
      };
    }
    const activeAdmin =
      data.accounts.find((a) => isSuperAdminAccount(a) && a.status === 'active') ||
      data.accounts.find((a) => isAdminOrSuperAdmin(a) && a.status === 'active') ||
      data.accounts[0];
    if (activeAdmin) return activeAdmin;
    return getDefaultSampleAccounts(DEFAULT_OWNER_ID)[0];
  }, [matchedActiveAccount, isAuthenticated, activeAccountId, data.accounts]);

  const isSuperAdmin = useMemo(() => isSuperAdminAccount(activeAccount), [activeAccount]);

  const activePermissions = useMemo<AccountPermissions>(
    () =>
      normalizeAccountPermissions(
        isSuperAdmin ? 'super_admin' : activeAccount.role,
        activeAccount.permissions
      ),
    [isSuperAdmin, activeAccount]
  );

  const scopedWorkspace = useMemo(() => {
    if (isAdminOrSuperAdmin(activeAccount)) {
      return {
        buildings: data.buildings,
        rooms: data.rooms,
        expenses: data.expenses,
        invoices: data.invoices,
        residences: data.residences,
        assets: data.assets,
        roomHistories: data.roomHistories,
        documents: data.documents,
        maintenanceReports: data.maintenanceReports,
      };
    }

    if (isTenantAccount(activeAccount)) {
      const tenantBuildingId =
        activeAccount.linkedBuildingId || activeAccount.allowedBuildingIds[0] || '';
      const tenantRoomId = activeAccount.linkedRoomId || '';
      return {
        buildings: tenantBuildingId
          ? data.buildings.filter((b) => b.id === tenantBuildingId)
          : [],
        rooms: tenantRoomId ? data.rooms.filter((r) => r.id === tenantRoomId) : [],
        expenses: [],
        invoices: tenantRoomId
          ? data.invoices.filter((inv) => inv.roomId === tenantRoomId)
          : [],
        residences: [],
        assets: [],
        roomHistories: [],
        documents: [],
        maintenanceReports: data.maintenanceReports.filter(
          (mr) =>
            (tenantRoomId && mr.roomId === tenantRoomId) ||
            mr.reporterAccountId === activeAccount.id
        ),
      };
    }

    let allowedSet: Set<string> | null =
      activeAccount.buildingScope === 'all'
        ? null
        : new Set(activeAccount.allowedBuildingIds);

    // If member belongs to an SEO team led by a seo_leader, clamp member access within leader's building scope
    if (
      (activeAccount.role === 'seo' || activeAccount.role === 'viewer') &&
      activeAccount.seoTeamId
    ) {
      const teamLeader = data.accounts.find(
        (a) => a.role === 'seo_leader' && a.seoTeamId === activeAccount.seoTeamId
      );
      if (teamLeader && teamLeader.buildingScope === 'specific') {
        const leaderSet = new Set(teamLeader.allowedBuildingIds);
        allowedSet =
          allowedSet === null
            ? leaderSet
            : new Set(Array.from(allowedSet).filter((id) => leaderSet.has(id)));
      }
    }

    const activeOnlyBuildings = data.buildings.filter((b) => !isBuildingArchived(b));
    const archivedIds = new Set(
      data.buildings.filter((b) => isBuildingArchived(b)).map((b) => b.id)
    );
    const activeOnlyRooms = data.rooms.filter((r) => !archivedIds.has(r.buildingId));
    const activeOnlyExpenses = data.expenses.filter((e) => !archivedIds.has(e.buildingId));
    const activeOnlyInvoices = data.invoices.filter((inv) => !archivedIds.has(inv.buildingId));
    const activeOnlyResidences = data.residences.filter((res) => !archivedIds.has(res.buildingId));
    const activeOnlyAssets = data.assets.filter((a) => !archivedIds.has(a.buildingId));
    const activeOnlyRoomHistories = data.roomHistories.filter(
      (h) => !archivedIds.has(h.buildingId)
    );
    const activeOnlyDocuments = data.documents.filter(
      (d) => !d.buildingId || !archivedIds.has(d.buildingId)
    );
    const activeOnlyMaintenance = data.maintenanceReports.filter(
      (mr) => !archivedIds.has(mr.buildingId)
    );

    if (allowedSet === null) {
      return {
        buildings: activeOnlyBuildings,
        rooms: activeOnlyRooms,
        expenses: activeOnlyExpenses,
        invoices: activeOnlyInvoices,
        residences: activeOnlyResidences,
        assets: activeOnlyAssets,
        roomHistories: activeOnlyRoomHistories,
        documents: activeOnlyDocuments,
        maintenanceReports: activeOnlyMaintenance,
      };
    }

    return {
      buildings: activeOnlyBuildings.filter((b) => allowedSet!.has(b.id)),
      rooms: activeOnlyRooms.filter((r) => allowedSet!.has(r.buildingId)),
      expenses: activeOnlyExpenses.filter((e) => allowedSet!.has(e.buildingId)),
      invoices: activeOnlyInvoices.filter((inv) => allowedSet!.has(inv.buildingId)),
      residences: activeOnlyResidences.filter((res) => allowedSet!.has(res.buildingId)),
      assets: activeOnlyAssets.filter((a) => allowedSet!.has(a.buildingId)),
      roomHistories: activeOnlyRoomHistories.filter((h) => allowedSet!.has(h.buildingId)),
      documents: activeOnlyDocuments.filter(
        (d) => !d.buildingId || allowedSet!.has(d.buildingId)
      ),
      maintenanceReports: activeOnlyMaintenance.filter((mr) => allowedSet!.has(mr.buildingId)),
    };
  }, [data, activeAccount]);

  const activeAllBuildings = useMemo(
    () => data.buildings.filter((b) => !isBuildingArchived(b)),
    [data.buildings]
  );

  const archivedBuildings = useMemo<Building[]>(() => {
    const allArchived = data.buildings.filter((b) => isBuildingArchived(b));
    if (isTenantAccount(activeAccount)) return [];
    if (isAdminOrSuperAdmin(activeAccount) || activeAccount.buildingScope === 'all') {
      return allArchived;
    }
    const allowedSet = new Set(activeAccount.allowedBuildingIds);
    return allArchived.filter((b) => allowedSet.has(b.id));
  }, [data.buildings, activeAccount]);

  const exposedAccounts = useMemo<StaffAccount[]>(() => {
    if (isTenantAccount(activeAccount)) {
      return matchedActiveAccount ? [matchedActiveAccount] : [activeAccount];
    }
    if (isShareholderRoleAccount(activeAccount)) {
      const allowedManagedRoles = getAllowedManagedShareholderRoles(activeAccount);
      if (allowedManagedRoles.length > 0) {
        return data.accounts.filter(
          (a) =>
            a.id === activeAccount.id ||
            (allowedManagedRoles.includes(a.role as 'shareholder_1' | 'shareholder_2') &&
              a.createdBy === activeAccount.id)
        );
      }
      return matchedActiveAccount ? [matchedActiveAccount] : [activeAccount];
    }
    if (isSuperAdmin) {
      return data.accounts;
    }
    return data.accounts.filter((a) => !isSuperAdminAccount(a));
  }, [activeAccount, matchedActiveAccount, isSuperAdmin, data.accounts]);

  const managedShareholder2Accounts = useMemo<StaffAccount[]>(() => {
    if (isAdminOrSuperAdmin(activeAccount)) {
      return data.accounts.filter(
        (a) =>
          !isSuperAdminAccount(a) &&
          (a.role === 'shareholder_1' || a.role === 'shareholder_2')
      );
    }
    const allowedManagedRoles = getAllowedManagedShareholderRoles(activeAccount);
    if (allowedManagedRoles.length > 0) {
      return data.accounts.filter(
        (a) =>
          !isSuperAdminAccount(a) &&
          a.id !== activeAccount.id &&
          allowedManagedRoles.includes(a.role as 'shareholder_1' | 'shareholder_2') &&
          a.createdBy === activeAccount.id
      );
    }
    return [];
  }, [activeAccount, data.accounts]);

  // Isolated Firestore listeners for Capital Projects & Online Capital Registrations
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const unsubProjects = onSnapshot(
      collection(db, FIRESTORE_COLLECTIONS.capital_projects),
      (snap) => {
        if (!active) return;
        setCapitalCloudError(null);
        const list = snap.docs
          .map((d) => {
            const raw = d.data() as Partial<CapitalProject>;
            return {
              id: d.id,
              ownerId: String(raw.ownerId || DEFAULT_OWNER_ID),
              name: String(raw.name || 'Dự án Zin Home'),
              location: String(raw.location || ''),
              imageUrl: typeof raw.imageUrl === 'string' && raw.imageUrl.trim() ? raw.imageUrl.trim() : undefined,
              totalTargetCapital: Math.max(0, Math.round(Number(raw.totalTargetCapital) || 0)),
              raisedAmount: Math.max(0, Math.round(Number(raw.raisedAmount) || 0)),
              deadline: typeof raw.deadline === 'string' ? raw.deadline : '',
              expectedReturnNote: String(raw.expectedReturnNote || ''),
              description: typeof raw.description === 'string' ? raw.description : undefined,
              bankName: String(raw.bankName || ''),
              bankAccountNumber: String(raw.bankAccountNumber || ''),
              bankAccountHolder: String(raw.bankAccountHolder || ''),
              linkedBuildingId:
                typeof raw.linkedBuildingId === 'string' && raw.linkedBuildingId.trim()
                  ? raw.linkedBuildingId.trim()
                  : undefined,
              active: raw.active !== false,
              createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
              createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : undefined,
            } as CapitalProject;
          })
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setCapitalProjects(list);
      },
      (err) => {
        if (!active) return;
        setCapitalCloudError(formatFirestoreErrorMessage(err));
      }
    );

    const unsubRegs = onSnapshot(
      collection(db, FIRESTORE_COLLECTIONS.capital_registrations),
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => {
            const raw = d.data() as Partial<CapitalRegistration>;
            const status =
              raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending';
            return {
              id: d.id,
              ownerId: String(raw.ownerId || DEFAULT_OWNER_ID),
              projectId: String(raw.projectId || ''),
              projectName: String(raw.projectName || 'Dự án Zin Home'),
              userId: String(raw.userId || ''),
              fullName: String(raw.fullName || ''),
              username: String(raw.username || ''),
              amount: Math.max(0, Math.round(Number(raw.amount) || 0)),
              payoutFrequencyNote:
                typeof raw.payoutFrequencyNote === 'string' ? raw.payoutFrequencyNote : undefined,
              note: typeof raw.note === 'string' ? raw.note : undefined,
              transferContent: String(raw.transferContent || ''),
              status,
              createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
              reviewedAt: typeof raw.reviewedAt === 'string' ? raw.reviewedAt : undefined,
              reviewedBy: typeof raw.reviewedBy === 'string' ? raw.reviewedBy : undefined,
              reviewNote: typeof raw.reviewNote === 'string' ? raw.reviewNote : undefined,
            } as CapitalRegistration;
          })
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setAllCapitalRegistrations(list);
      },
      (err) => {
        if (!active) return;
        setCapitalCloudError(formatFirestoreErrorMessage(err));
      }
    );

    return () => {
      active = false;
      unsubProjects();
      unsubRegs();
    };
  }, [isAuthenticated, listenerNonce]);

  const capitalRegistrations = useMemo<CapitalRegistration[]>(() => {
    if (isAdminOrSuperAdmin(activeAccount)) return allCapitalRegistrations;
    if (isShareholderRoleAccount(activeAccount)) {
      return allCapitalRegistrations.filter((r) => r.userId === activeAccount.id);
    }
    return [];
  }, [activeAccount, allCapitalRegistrations]);

  // Strictly personal capital entries (never exposes building totalCapital, expenses, or other shareholders)
  const myShareholderContributions = useMemo(() => {
    if (!activeAccount.id) return [];
    const allowFullUsers = isAdminOrSuperAdmin(activeAccount) ? data.accounts : undefined;
    return getUserCapitalSummary(data.buildings, activeAccount, allowFullUsers).items;
  }, [activeAccount, data.buildings, data.accounts]);

  // Strictly personal payout history (never exposes building expenses/revenue/totalCapital)
  const myShareholderPayoutHistory = useMemo<ShareholderPersonalPayoutItem[]>(() => {
    if (!activeAccount.id) return [];
    const allowFullUsers = isAdminOrSuperAdmin(activeAccount) ? data.accounts : undefined;
    const activeBuildings = data.buildings.filter((b) => !isBuildingArchived(b));
    const currentMk = buildCurrentMonthKey();
    const defaultMk = currentMk >= DEFAULT_MIN_REPORT_MONTH ? currentMk : DEFAULT_MIN_REPORT_MONTH;
    const rows: ShareholderPersonalPayoutItem[] = [];

    for (const b of activeBuildings) {
      const myEntries = (b.shareholders || []).filter((sh) =>
        matchShareholderToUser(sh, activeAccount, { allUsers: allowFullUsers })
      );
      if (myEntries.length === 0) continue;

      const bCap = Math.max(0, Number(b.totalCapital) || 0);
      const effFrom = getBuildingEffectiveFromMonth(b);
      const minMk = effFrom > DEFAULT_MIN_REPORT_MONTH ? effFrom : DEFAULT_MIN_REPORT_MONTH;

      const monthSet = new Set<string>([defaultMk]);
      data.shareholderReports.forEach((r) => {
        if (r.buildingId === b.id && /^\d{4}-\d{2}$/.test(r.monthKey) && r.monthKey >= minMk) {
          monthSet.add(r.monthKey);
        }
      });
      data.invoices.forEach((inv) => {
        if (inv.buildingId === b.id && /^\d{4}-\d{2}$/.test(inv.monthKey) && inv.monthKey >= minMk) {
          monthSet.add(inv.monthKey);
        }
      });
      data.expenses.forEach((e) => {
        const mk = getLedgerMonthKey(e);
        if (e.buildingId === b.id && /^\d{4}-\d{2}$/.test(mk) && mk >= minMk) {
          monthSet.add(mk);
        }
      });

      const bRooms = data.rooms.filter((r) => r.buildingId === b.id);
      const bReports = data.shareholderReports.filter((r) => r.buildingId === b.id);
      const bInvoices = data.invoices.filter((inv) => inv.buildingId === b.id);
      const bExpenses = data.expenses.filter((e) => e.buildingId === b.id);

      const months = Array.from(monthSet).sort((a, z) => z.localeCompare(a));
      for (const mk of months) {
        if (mk < minMk) continue;
        const ledger = getBuildingMonthCashflowSummary(
          bExpenses,
          b,
          bInvoices.filter((inv) => inv.monthKey === mk),
          mk,
          bRooms,
          bReports
        );
        if (ledger.isBeforeEffectiveMonth) continue;
        const rep = bReports.find((r) => r.buildingId === b.id && r.monthKey === mk);
        const payouts = rep?.payouts || {};
        const isUpcoming = ledger.isPeriodLocked || ledger.isFutureWithoutActivity;

        for (const sh of myEntries) {
          if (!isShareholderActiveInMonth(sh, mk)) continue;
          const amt = Math.max(0, Number(sh.contributedAmount) || 0);
          const pct = bCap > 0 ? calculateShareholderPercentage(amt, bCap) : Math.max(0, Number(sh.percentage) || 0);
          const payout = payouts[sh.id] || payouts[sh.userId];
          if (isUpcoming && payout?.status !== 'paid') {
            rows.push({
              id: `${b.id}__${sh.id}__${mk}`,
              monthKey: mk,
              buildingId: b.id,
              buildingName: b.name,
              contributedAmount: amt,
              percentage: pct,
              shareAmount: 0,
              status: 'unpaid',
              paidAt: '',
              isUpcoming: true,
              periodLabelVi: ledger.periodLabelVi || undefined,
            });
            continue;
          }
          const shareAmount = Math.round((ledger.netProfit * pct) / 100);
          rows.push({
            id: `${b.id}__${sh.id}__${mk}`,
            monthKey: mk,
            buildingId: b.id,
            buildingName: b.name,
            contributedAmount: amt,
            percentage: pct,
            shareAmount,
            status: payout?.status === 'paid' ? 'paid' : 'unpaid',
            paidAt: payout?.status === 'paid' ? payout.paidAt || '' : '',
            isUpcoming: false,
            periodLabelVi: ledger.periodLabelVi || undefined,
          });
        }
      }
    }

    return rows.sort(
      (a, b) =>
        b.monthKey.localeCompare(a.monthKey) || a.buildingName.localeCompare(b.buildingName, 'vi')
    );
  }, [activeAccount, data.accounts, data.buildings, data.shareholderReports, data.invoices, data.expenses, data.rooms]);

  const seoTeamMembers = useMemo<StaffAccount[]>(() => {
    if (activeAccount.role !== 'seo_leader' || !activeAccount.seoTeamId) {
      return [];
    }
    return data.accounts.filter(
      (a) =>
        a.id !== activeAccount.id &&
        (a.role === 'seo' || a.role === 'viewer') &&
        a.seoTeamId === activeAccount.seoTeamId
    );
  }, [data.accounts, activeAccount.id, activeAccount.role, activeAccount.seoTeamId]);

  const shareholderScope = useMemo(() => {
    const activeBuildings = data.buildings.filter((b) => !isBuildingArchived(b));
    const archivedAll = data.buildings.filter((b) => isBuildingArchived(b));
    const realReports = data.shareholderReports;

    if (isAdminOrSuperAdmin(activeAccount)) {
      const activeIds = new Set(activeBuildings.map((b) => b.id));
      return {
        buildings: activeBuildings,
        buildingIds: activeBuildings.map((b) => b.id),
        archivedBuildings: archivedAll,
        reports: realReports.filter((r) => activeIds.has(r.buildingId)),
        invoices: data.invoices.filter((inv) => activeIds.has(inv.buildingId)),
        rooms: data.rooms.filter((r) => activeIds.has(r.buildingId)),
        expenses: data.expenses.filter((e) => activeIds.has(e.buildingId)),
      };
    }
    const allowedActiveBuildings = activeBuildings.filter((b) =>
      isUserBuildingShareholder(b, activeAccount)
    );
    const allowedArchivedBuildings = archivedAll.filter((b) =>
      isUserBuildingShareholder(b, activeAccount)
    );
    const allowedSet = new Set(allowedActiveBuildings.map((b) => b.id));
    if (allowedSet.size === 0) {
      return {
        buildings: [] as Building[],
        buildingIds: [] as string[],
        archivedBuildings: allowedArchivedBuildings,
        reports: [] as ShareholderMonthlyReport[],
        invoices: [] as RoomInvoice[],
        rooms: [] as Room[],
        expenses: [] as Expense[],
      };
    }
    return {
      buildings: allowedActiveBuildings,
      buildingIds: Array.from(allowedSet),
      archivedBuildings: allowedArchivedBuildings,
      reports: realReports.filter((r) => allowedSet.has(r.buildingId)),
      invoices: data.invoices.filter((inv) => allowedSet.has(inv.buildingId)),
      rooms: data.rooms.filter((r) => allowedSet.has(r.buildingId)),
      expenses: data.expenses.filter((e) => allowedSet.has(e.buildingId)),
    };
  }, [
    activeAccount,
    data.buildings,
    data.shareholderReports,
    data.invoices,
    data.rooms,
    data.expenses,
  ]);

  const canAccessShareholders =
    !isTenantAccount(activeAccount) &&
    (isAdminOrSuperAdmin(activeAccount) ||
      shareholderScope.buildings.length > 0 ||
      shareholderScope.archivedBuildings.length > 0);

  const ensureAdminAccountSeeded = useCallback(async () => {
    const defaultAdmin = getDefaultSampleAccounts(DEFAULT_OWNER_ID)[0];
    const existingAdmin = dataRef.current.accounts.find(
      (a) => a.id === 'acc_admin' || a.username.toLowerCase() === SUPER_ADMIN_USERNAME
    );
    const existingPass = existingAdmin?.password || existingAdmin?.accessCode || '';
    const effectivePass =
      existingPass && existingPass !== '123456' ? existingPass : SUPER_ADMIN_DEFAULT_PASS;

    const adminRecord: StaffAccount = {
      ...(existingAdmin || defaultAdmin),
      id: existingAdmin?.id || 'acc_admin',
      ownerId: existingAdmin?.ownerId || DEFAULT_OWNER_ID,
      fullName: existingAdmin?.fullName || SUPER_ADMIN_FULLNAME,
      username: SUPER_ADMIN_USERNAME,
      email: existingAdmin?.email ?? '',
      password: effectivePass,
      accessCode: effectivePass,
      role: 'super_admin',
      roleLabel: 'Super Admin',
      isSuperAdmin: true,
      status: 'active',
      active: true,
      buildingScope: 'all',
      allowedBuildingIds: [],
      permissions: getDefaultPermissionsForRole('super_admin'),
    };

    setData((prev) => {
      const hasAdmin = prev.accounts.some((a) => a.id === adminRecord.id);
      return {
        ...prev,
        accounts: hasAdmin
          ? prev.accounts.map((a) => (a.id === adminRecord.id ? adminRecord : a))
          : [adminRecord, ...prev.accounts],
      };
    });

    try {
      await setDoc(
        doc(db, FIRESTORE_COLLECTIONS.users, adminRecord.id),
        stripUndefined({ ...adminRecord, _updatedAt: serverTimestamp() }),
        { merge: true }
      );
    } catch {
      // Non-fatal if offline
    }

    return adminRecord;
  }, []);

  const loginWithCredentials = useCallback(
    async (
      identifier: string,
      password: string,
      rememberAccount = true
    ): Promise<{ ok: boolean; error?: string }> => {
      const rawIdentifier = identifier.trim();
      const needle = rawIdentifier.toLowerCase();
      const pass = password;

      if (!needle) {
        return { ok: false, error: 'Vui lòng nhập tên đăng nhập hoặc số điện thoại.' };
      }
      if (!pass.trim()) {
        return { ok: false, error: 'Vui lòng nhập mật khẩu.' };
      }

      try {
        localStorage.setItem(
          REMEMBERED_LOGIN_STORAGE_KEY,
          JSON.stringify({
            remember: rememberAccount,
            identifier: rememberAccount ? rawIdentifier : '',
          })
        );
      } catch {
        // Ignore storage error
      }

      const findMatchInPool = (pool: StaffAccount[]) =>
        pool.find(
          (acc) =>
            acc.username.toLowerCase() === needle ||
            (acc.email && acc.email.toLowerCase() === needle) ||
            (acc.phone && acc.phone.replace(/\s+/g, '') === needle.replace(/\s+/g, ''))
        );

      let match: StaffAccount | undefined;

      // Query Cloud Firestore `users` directly by username & full collection fallback
      try {
        const usersCol = collection(db, FIRESTORE_COLLECTIONS.users);
        const byUsernameSnap = await getDocs(query(usersCol, where('username', '==', needle)));
        if (!byUsernameSnap.empty) {
          const docSnap = byUsernameSnap.docs[0];
          match = normalizeAccountRecord({
            ...(docSnap.data() as Partial<StaffAccount>),
            id: String((docSnap.data().id as string) || docSnap.id),
          });
        } else {
          const allUsersSnap = await getDocs(usersCol);
          if (!allUsersSnap.empty) {
            const remoteAccounts = allUsersSnap.docs.map((d) =>
              normalizeAccountRecord({
                ...(d.data() as Partial<StaffAccount>),
                id: String((d.data().id as string) || d.id),
              })
            );
            match = findMatchInPool(remoteAccounts);
          }
        }
      } catch {
        // Fallback to locally synced accounts if offline
      }

      if (!match) {
        match = findMatchInPool(dataRef.current.accounts);
      }

      // Auto-create default Super Admin on Firestore if `admin` doesn't exist yet
      if (!match && needle === SUPER_ADMIN_USERNAME && pass === SUPER_ADMIN_DEFAULT_PASS) {
        match = await ensureAdminAccountSeeded();
      }

      if (!match) {
        return { ok: false, error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' };
      }

      const expectedPass = match.password ?? match.accessCode ?? '';
      if (expectedPass !== pass) {
        return { ok: false, error: 'Mật khẩu không chính xác. Vui lòng kiểm tra lại.' };
      }

      if (match.active === false || match.status === 'locked') {
        return {
          ok: false,
          error: 'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ Quản trị viên để mở khóa.',
        };
      }

      const newSessionId = generateSessionId();
      const loginTimestamp = new Date().toISOString();
      const deviceInfo = getDeviceInfoLabel();

      const isMatchSuperAdmin = isSuperAdminAccount(match);
      const isMatchTenant = !isMatchSuperAdmin && isTenantAccount(match);
      const updatedMatch: StaffAccount = isMatchSuperAdmin
        ? {
            ...match,
            role: 'super_admin',
            roleLabel: 'Super Admin',
            isSuperAdmin: true,
            status: 'active',
            active: true,
            buildingScope: 'all',
            allowedBuildingIds: [],
            permissions: getDefaultPermissionsForRole('super_admin'),
            activeSessionId: newSessionId,
            lastLoginAt: loginTimestamp,
            lastDeviceInfo: deviceInfo,
          }
        : isMatchTenant
          ? {
              ...match,
              role: 'tenant',
              roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
              isSuperAdmin: false,
              buildingScope: 'specific',
              allowedBuildingIds: match.linkedBuildingId
                ? [match.linkedBuildingId]
                : match.allowedBuildingIds.slice(0, 1),
              seoTeamId: undefined,
              permissions: getDefaultPermissionsForRole('tenant'),
              activeSessionId: newSessionId,
              lastLoginAt: loginTimestamp,
              lastDeviceInfo: deviceInfo,
            }
          : {
              ...match,
              isSuperAdmin: false,
              activeSessionId: newSessionId,
              lastLoginAt: loginTimestamp,
              lastDeviceInfo: deviceInfo,
            };

      localSessionIdRef.current = newSessionId;
      sessionStartedAtRef.current = Date.now();
      setLocalSessionId(newSessionId);

      setData((prev) => {
        const exists = prev.accounts.some((a) => a.id === updatedMatch.id);
        return {
          ...prev,
          accounts: exists
            ? prev.accounts.map((a) => (a.id === updatedMatch.id ? updatedMatch : a))
            : [updatedMatch, ...prev.accounts],
        };
      });

      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.users, updatedMatch.id),
          {
            ...stripUndefined(updatedMatch),
            ...(isMatchTenant
              ? {
                  seoTeamId: deleteField(),
                  isSeo: deleteField(),
                  isSeoLead: deleteField(),
                  seoOnly: deleteField(),
                  seoRole: deleteField(),
                  seoPermissions: deleteField(),
                }
              : {}),
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        // Allow login if network is momentarily degraded; live listener will reconcile once online
      }

      const resolvedMatchPerms = normalizeAccountPermissions(
        updatedMatch.role,
        updatedMatch.permissions
      );
      if (isTenantAccount(updatedMatch)) {
        updatePersistedNavState({ tab: 'tenant_billing' });
      } else if (isSeoRestrictedAccount(updatedMatch, resolvedMatchPerms)) {
        updatePersistedNavState({ tab: 'seo_portal' });
      }

      writeStoredAuthSession(
        {
          accountId: updatedMatch.id,
          username: updatedMatch.username,
          fullName: updatedMatch.fullName,
          role: updatedMatch.role,
          roleLabel: updatedMatch.roleLabel,
          isSuperAdmin: isMatchSuperAdmin,
          buildingScope: updatedMatch.buildingScope,
          allowedBuildingIds: updatedMatch.allowedBuildingIds,
          permissions: resolvedMatchPerms,
          seoTeamId: updatedMatch.seoTeamId,
          createdBy: updatedMatch.createdBy,
          linkedBuildingId: updatedMatch.linkedBuildingId,
          linkedRoomId: updatedMatch.linkedRoomId,
          linkedMemberId: updatedMatch.linkedMemberId,
          activeSessionId: newSessionId,
          signedInAt: loginTimestamp,
        },
        rememberAccount
      );

      setForcedLogoutNotice(null);
      setActiveAccountId(updatedMatch.id);
      setIsAuthenticated(true);

      showToast(`Đăng nhập thành công: ${updatedMatch.fullName}`);
      return { ok: true };
    },
    [ensureAdminAccountSeeded, showToast]
  );

  const logout = useCallback(async () => {
    clearStoredAuthSession();
    clearPersistedNavState();
    localSessionIdRef.current = null;
    setLocalSessionId(null);
    setForcedLogoutNotice(null);
    setIsAuthenticated(false);
    showToast('Đã đăng xuất khỏi hệ thống Zin Home');
  }, [showToast]);

  const saveAccount = useCallback(
    async (account: StaffAccount, isNew: boolean) => {
      const callerIsSuperAdmin = isSuperAdminAccount(activeAccount);
      const callerCanManage = isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage;
      if (!callerCanManage) {
        showToast('Bạn không có quyền quản lý tài khoản.');
        return;
      }

      const cleanUsername = clampStr(account.username.trim().toLowerCase(), 80);
      const cleanEmail = clampStr(account.email.trim(), 160);
      const existingTarget = dataRef.current.accounts.find((a) => a.id === account.id);
      const targetIsSuperAdmin = Boolean(existingTarget && isSuperAdminAccount(existingTarget));

      if (targetIsSuperAdmin && !callerIsSuperAdmin) {
        showToast('Không thể chỉnh sửa hoặc tác động lên tài khoản Super Admin.');
        return;
      }

      const requestsSuperAdmin =
        account.role === 'super_admin' ||
        account.isSuperAdmin === true ||
        account.id === 'acc_admin' ||
        cleanUsername === SUPER_ADMIN_USERNAME;

      if (requestsSuperAdmin && !callerIsSuperAdmin) {
        showToast('Chỉ Super Admin mới có quyền cấp hoặc chỉnh sửa tài khoản Super Admin.');
        return;
      }

      const duplicate = dataRef.current.accounts.find(
        (a) =>
          a.id !== account.id &&
          ((cleanUsername && a.username.toLowerCase() === cleanUsername) ||
            (cleanEmail && a.email.toLowerCase() === cleanEmail.toLowerCase()))
      );
      if (duplicate) {
        showToast('Tên đăng nhập hoặc email đã tồn tại trong hệ thống.');
        return;
      }

      const isPrimaryOwnerTarget =
        account.id === 'acc_admin' ||
        cleanUsername === SUPER_ADMIN_USERNAME ||
        existingTarget?.id === 'acc_admin' ||
        existingTarget?.username.toLowerCase() === SUPER_ADMIN_USERNAME;
      const activeSuperAdminCount = dataRef.current.accounts.filter(
        (a) => isSuperAdminAccount(a) && a.status === 'active'
      ).length;
      const mustPreserveSuperAdmin =
        isPrimaryOwnerTarget ||
        (targetIsSuperAdmin &&
          (existingTarget?.id === activeAccount.id || activeSuperAdminCount <= 1));

      const role: AccountRole = mustPreserveSuperAdmin ? 'super_admin' : account.role;
      const nextIsSuperAdmin = role === 'super_admin' || isPrimaryOwnerTarget;
      const isTenantTarget = role === 'tenant';
      const isShareholderTarget = isShareholderRole(role);
      const isIsolatedTarget = isTenantTarget || isShareholderTarget;
      const cleanPermissions = isIsolatedTarget
        ? getDefaultPermissionsForRole(role)
        : normalizeAccountPermissions(role, account.permissions);
      if (!callerIsSuperAdmin && role !== 'super_admin' && !isIsolatedTarget) {
        cleanPermissions.overview.viewProfitAndExpenses =
          role === 'admin'
            ? false
            : Boolean(existingTarget?.permissions?.overview?.viewProfitAndExpenses);
      }
      const cleanBuildingIds =
        !nextIsSuperAdmin && role !== 'admin' && account.buildingScope === 'specific'
          ? Array.from(new Set(account.allowedBuildingIds)).slice(0, 50)
          : [];
      const cleanPass = clampStr((account.password || account.accessCode || '').trim(), 64);
      const isAccountActive = mustPreserveSuperAdmin
        ? true
        : account.status !== 'locked' && account.active !== false;
      const resolvedSeoTeamId =
        role === 'seo_leader'
          ? clampStr((account.seoTeamId || '').trim(), 128) || createSafeId('team')
          : (role === 'seo' || role === 'viewer') && account.seoTeamId?.trim()
            ? clampStr(account.seoTeamId.trim(), 128)
            : undefined;
      const resolvedCreatedBy =
        clampStr((existingTarget?.createdBy || account.createdBy || activeAccountId || '').trim(), 128) || undefined;

      const resolvedLinkedBuildingId =
        account.linkedBuildingId ?? existingTarget?.linkedBuildingId;
      const resolvedLinkedRoomId =
        account.linkedRoomId ?? existingTarget?.linkedRoomId;
      const resolvedLinkedMemberId =
        account.linkedMemberId ?? existingTarget?.linkedMemberId;
      // Only Admin/Super Admin can toggle delegation flags on shareholder accounts
      const resolvedCanManageShareholder2 =
        role === 'shareholder_1'
          ? isAdminOrSuperAdmin(activeAccount)
            ? Boolean(account.canManageShareholder2)
            : Boolean(existingTarget?.canManageShareholder2)
          : false;
      const resolvedCanManageSubShareholders =
        role === 'shareholder'
          ? isAdminOrSuperAdmin(activeAccount)
            ? Boolean(account.canManageSubShareholders)
            : Boolean(existingTarget?.canManageSubShareholders)
          : false;

      const clean: StaffAccount = stripUndefined({
        id: account.id,
        ownerId: account.ownerId || DEFAULT_OWNER_ID,
        fullName: clampStr(account.fullName.trim(), LIMITS.NAME_MAX),
        username: cleanUsername,
        email: cleanEmail,
        phone: clampStr(account.phone.trim(), LIMITS.PHONE_MAX),
        avatarUrl: sanitizeAvatarUrl(account.avatarUrl),
        password: cleanPass,
        accessCode: cleanPass,
        role,
        roleLabel: ACCOUNT_ROLE_META[role].shortLabel,
        isSuperAdmin: nextIsSuperAdmin,
        status: isAccountActive ? 'active' : 'locked',
        active: isAccountActive,
        buildingScope: isTenantTarget
          ? 'specific'
          : isShareholderTarget
            ? 'specific'
            : nextIsSuperAdmin || role === 'admin' || account.buildingScope !== 'specific'
              ? 'all'
              : 'specific',
        allowedBuildingIds: isTenantTarget
          ? resolvedLinkedBuildingId
            ? [resolvedLinkedBuildingId]
            : cleanBuildingIds.slice(0, 1)
          : isShareholderTarget
            ? []
            : cleanBuildingIds,
        permissions: cleanPermissions,
        note: clampStr(account.note.trim(), LIMITS.NOTE_MAX),
        createdAt: coerceDateString(account.createdAt, new Date().toISOString().slice(0, 10)),
        seoTeamId: isIsolatedTarget ? undefined : resolvedSeoTeamId,
        createdBy: resolvedCreatedBy,
        linkedBuildingId: resolvedLinkedBuildingId,
        linkedRoomId: resolvedLinkedRoomId,
        linkedMemberId: resolvedLinkedMemberId,
        bankName: account.bankName ?? existingTarget?.bankName,
        bankAccountNumber: account.bankAccountNumber ?? existingTarget?.bankAccountNumber,
        bankAccountHolder: account.bankAccountHolder ?? existingTarget?.bankAccountHolder,
        canManageShareholder2: resolvedCanManageShareholder2,
        canManageSubShareholders: resolvedCanManageSubShareholders,
        paybackSchedule:
          role === 'shareholder_1'
            ? (() => {
                const rawSched =
                  account.paybackSchedule ??
                  account.shareholder2Schedule ??
                  existingTarget?.paybackSchedule ??
                  existingTarget?.shareholder2Schedule;
                const norm = normalizeShareholder2Schedule(rawSched);
                if (!norm) return undefined;
                const prevPaidLedger =
                  existingTarget?.paybackSchedule?.payoutLedger ||
                  existingTarget?.shareholder2Schedule?.payoutLedger ||
                  norm.payoutLedger;
                return {
                  ...norm,
                  payoutLedger: syncShareholder2PayoutLedger(norm, prevPaidLedger),
                };
              })()
            : undefined,
        shareholder2Schedule:
          role === 'shareholder_2'
            ? existingTarget?.shareholder2Schedule
            : undefined,
        activeSessionId: account.activeSessionId,
        lastLoginAt: account.lastLoginAt,
        lastDeviceInfo: account.lastDeviceInfo,
      });

      if (estimateFirestoreDocBytes(clean) > MAX_FIRESTORE_DOC_BYTES) {
        showToast('Dữ liệu tài khoản (bao gồm ảnh đại diện) vượt quá giới hạn 1 MB của Firestore. Vui lòng chọn ảnh nhẹ hơn.');
        return;
      }

      setData((prev) => ({
        ...prev,
        accounts: isNew
          ? [clean, ...prev.accounts]
          : prev.accounts.map((a) => (a.id === clean.id ? clean : a)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.users, clean.id),
          {
            ...clean,
            shareholderId: deleteField(),
            isShareholder: deleteField(),
            ...(isIsolatedTarget
              ? {
                  seoTeamId: deleteField(),
                  isSeo: deleteField(),
                  isSeoLead: deleteField(),
                  seoOnly: deleteField(),
                  seoRole: deleteField(),
                  seoPermissions: deleteField(),
                }
              : {}),
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        // Keep local stored session in sync immediately if saving the currently active account
        const currentStored = readStoredAuthSession();
        if (currentStored && currentStored.accountId === clean.id) {
          const isPersistent = (() => {
            try {
              return Boolean(localStorage.getItem(AUTH_SESSION_STORAGE_KEY));
            } catch {
              return false;
            }
          })();
          writeStoredAuthSession(
            {
              ...currentStored,
              username: clean.username,
              fullName: clean.fullName,
              role: clean.role,
              roleLabel: clean.roleLabel,
              isSuperAdmin: Boolean(clean.isSuperAdmin),
              buildingScope: clean.buildingScope,
              allowedBuildingIds: clean.allowedBuildingIds,
              permissions: clean.permissions,
              seoTeamId: clean.seoTeamId,
            },
            isPersistent
          );
          if (isTenantTarget) {
            updatePersistedNavState({ tab: 'tenant_billing' });
          } else if (isSeoRestrictedAccount(clean, clean.permissions)) {
            updatePersistedNavState({ tab: 'seo_portal' });
          }
        }

        endWrite();
        showToast(
          isNew
            ? `Đã cấp tài khoản mới cho ${clean.fullName}`
            : `Đã cập nhật phân quyền cho ${clean.fullName}`
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [activeAccount, activePermissions.accounts.manage, activeAccountId, beginWrite, endWrite, showToast]
  );

  const toggleAccountStatus = useCallback(
    async (accountId: string, status: AccountStatus) => {
      const callerIsSuperAdmin = isSuperAdminAccount(activeAccount);
      const callerCanManage = isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage;
      if (!callerCanManage) {
        showToast('Bạn không có quyền khóa hoặc mở khóa tài khoản.');
        return;
      }

      const target = dataRef.current.accounts.find((a) => a.id === accountId);
      if (target && isSuperAdminAccount(target)) {
        if (!callerIsSuperAdmin) {
          showToast('Không có quyền khóa hoặc mở khóa tài khoản Super Admin.');
          return;
        }
        const activeSuperCount = dataRef.current.accounts.filter(
          (a) => isSuperAdminAccount(a) && a.status === 'active'
        ).length;
        if (
          status === 'locked' &&
          (target.id === activeAccount.id ||
            target.id === 'acc_admin' ||
            target.username.toLowerCase() === SUPER_ADMIN_USERNAME ||
            activeSuperCount <= 1)
        ) {
          showToast('Không thể tạm khóa tài khoản Super Admin chủ hệ thống.');
          return;
        }
      }

      if (target && target.id === activeAccount.id && status === 'locked') {
        showToast('Không thể tự khóa tài khoản đang đăng nhập.');
        return;
      }

      const nextActive = status === 'active';
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, status, active: nextActive } : a
        ),
      }));

      beginWrite();
      try {
        if (target) {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.users, accountId),
            stripUndefined({
              ...target,
              status,
              active: nextActive,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await updateDoc(doc(db, FIRESTORE_COLLECTIONS.users, accountId), {
            status,
            active: nextActive,
            _updatedAt: serverTimestamp(),
          });
        }
        endWrite();
        showToast(
          status === 'locked'
            ? `Đã tạm khóa tài khoản ${target?.fullName || ''}`.trim()
            : `Đã mở khóa tài khoản ${target?.fullName || ''}`.trim()
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [activeAccount, activePermissions.accounts.manage, beginWrite, endWrite, showToast]
  );

  const deleteAccount = useCallback(
    async (accountId: string) => {
      const callerIsSuperAdmin = isSuperAdminAccount(activeAccount);
      const callerCanManage = isAdminOrSuperAdmin(activeAccount) && activePermissions.accounts.manage;
      if (!callerCanManage) {
        showToast('Bạn không có quyền xóa tài khoản.');
        return;
      }

      const target = dataRef.current.accounts.find((a) => a.id === accountId);
      if (target && isSuperAdminAccount(target)) {
        if (!callerIsSuperAdmin) {
          showToast('Không có quyền xóa tài khoản Super Admin.');
          return;
        }
        const superCount = dataRef.current.accounts.filter((a) => isSuperAdminAccount(a)).length;
        if (
          target.id === activeAccount.id ||
          target.id === 'acc_admin' ||
          target.username.toLowerCase() === SUPER_ADMIN_USERNAME ||
          superCount <= 1
        ) {
          showToast('Không thể xóa tài khoản Super Admin chủ hệ thống.');
          return;
        }
      }

      if (target && target.id === activeAccount.id) {
        showToast('Không thể xóa tài khoản đang đăng nhập.');
        return;
      }

      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== accountId),
      }));

      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.users, accountId));
        endWrite();
        showToast('Đã xóa tài khoản người dùng');
      } catch (err) {
        endWrite(err);
      }
    },
    [activeAccount, activePermissions.accounts.manage, beginWrite, endWrite, showToast]
  );

  const saveSeoTeamMember = useCallback(
    async (
      member: {
        id?: string;
        fullName: string;
        username: string;
        email?: string;
        phone?: string;
        password?: string;
        status: AccountStatus;
        buildingScope: StaffAccount['buildingScope'];
        allowedBuildingIds: string[];
        note?: string;
      },
      isNew: boolean
    ): Promise<{ ok: boolean; error?: string }> => {
      if (activeAccount.role !== 'seo_leader' || !activeAccount.seoTeamId) {
        return { ok: false, error: 'Chỉ Trưởng nhóm SEO mới có quyền quản lý thành viên nhóm.' };
      }

      const fullName = clampStr(member.fullName.trim(), LIMITS.NAME_MAX);
      const username = clampStr(member.username.trim().toLowerCase().replace(/\s+/g, ''), 80);
      const email = clampStr((member.email || '').trim(), 160);
      const phone = clampStr((member.phone || '').trim(), LIMITS.PHONE_MAX);
      const note = clampStr((member.note || '').trim(), LIMITS.NOTE_MAX);

      if (!fullName) {
        return { ok: false, error: 'Vui lòng nhập họ tên thành viên.' };
      }
      if (!username) {
        return { ok: false, error: 'Vui lòng nhập tên đăng nhập cho thành viên.' };
      }

      const targetId = isNew ? createSafeId('acc') : (member.id || '').trim();
      const existingTarget = !isNew
        ? dataRef.current.accounts.find((a) => a.id === targetId)
        : undefined;

      if (!isNew) {
        if (
          !existingTarget ||
          isSuperAdminAccount(existingTarget) ||
          existingTarget.id === activeAccount.id ||
          existingTarget.seoTeamId !== activeAccount.seoTeamId ||
          (existingTarget.role !== 'seo' && existingTarget.role !== 'viewer')
        ) {
          return {
            ok: false,
            error: 'Không tìm thấy thành viên hợp lệ trong nhóm SEO của bạn.',
          };
        }
      }

      const duplicate = dataRef.current.accounts.find(
        (a) =>
          a.id !== targetId &&
          (a.username.toLowerCase() === username ||
            (email && a.email.toLowerCase() === email.toLowerCase()))
      );
      if (duplicate) {
        return { ok: false, error: 'Tên đăng nhập hoặc email đã tồn tại trong hệ thống.' };
      }

      const rawPassword = (member.password ?? '').trim();
      const resolvedPass = isNew
        ? clampStr(rawPassword, 64)
        : rawPassword
          ? clampStr(rawPassword, 64)
          : existingTarget?.password || existingTarget?.accessCode || '';

      if (!resolvedPass) {
        return { ok: false, error: 'Vui lòng nhập mật khẩu cho tài khoản mới.' };
      }

      let finalScope: StaffAccount['buildingScope'] = 'specific';
      let finalBuildingIds: string[] = [];

      if (activeAccount.buildingScope === 'all') {
        finalScope = member.buildingScope === 'specific' ? 'specific' : 'all';
        finalBuildingIds =
          finalScope === 'specific'
            ? Array.from(new Set(member.allowedBuildingIds)).slice(0, 50)
            : [];
        if (finalScope === 'specific' && finalBuildingIds.length === 0) {
          return {
            ok: false,
            error: 'Vui lòng chọn ít nhất 1 tòa nhà hoặc chọn Tất cả tòa nhà.',
          };
        }
      } else {
        const leaderAllowedSet = new Set(activeAccount.allowedBuildingIds);
        finalScope = 'specific';
        finalBuildingIds =
          member.buildingScope === 'all'
            ? [...activeAccount.allowedBuildingIds]
            : Array.from(new Set(member.allowedBuildingIds)).filter((id) =>
                leaderAllowedSet.has(id)
              );
        if (finalBuildingIds.length === 0 && activeAccount.allowedBuildingIds.length > 0) {
          return {
            ok: false,
            error: 'Vui lòng chọn ít nhất 1 tòa nhà nằm trong phạm vi nhóm của bạn.',
          };
        }
      }

      const isMemberActive = member.status !== 'locked';
      const clean: StaffAccount = stripUndefined({
        id: targetId,
        ownerId: activeAccount.ownerId || DEFAULT_OWNER_ID,
        fullName,
        username,
        email,
        phone,
        password: resolvedPass,
        accessCode: resolvedPass,
        role: 'seo',
        roleLabel: ACCOUNT_ROLE_META.seo.shortLabel,
        status: isMemberActive ? 'active' : 'locked',
        active: isMemberActive,
        buildingScope: finalScope,
        allowedBuildingIds: finalBuildingIds,
        permissions: getDefaultPermissionsForRole('seo'),
        note,
        createdAt: coerceDateString(
          existingTarget?.createdAt,
          new Date().toISOString().slice(0, 10)
        ),
        seoTeamId: activeAccount.seoTeamId,
        createdBy: existingTarget?.createdBy || activeAccount.id,
        avatarUrl: sanitizeAvatarUrl(existingTarget?.avatarUrl),
        activeSessionId: existingTarget?.activeSessionId,
        lastLoginAt: existingTarget?.lastLoginAt,
        lastDeviceInfo: existingTarget?.lastDeviceInfo,
      });

      setData((prev) => ({
        ...prev,
        accounts: isNew
          ? [clean, ...prev.accounts]
          : prev.accounts.map((a) => (a.id === clean.id ? clean : a)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.users, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(
          isNew
            ? `Đã thêm thành viên SEO: ${clean.fullName}`
            : `Đã cập nhật thành viên SEO: ${clean.fullName}`
        );
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const toggleSeoTeamMemberStatus = useCallback(
    async (
      memberId: string,
      status: AccountStatus
    ): Promise<{ ok: boolean; error?: string }> => {
      if (activeAccount.role !== 'seo_leader' || !activeAccount.seoTeamId) {
        return { ok: false, error: 'Bạn không có quyền thao tác trên thành viên nhóm.' };
      }
      const target = dataRef.current.accounts.find((a) => a.id === memberId);
      if (
        !target ||
        isSuperAdminAccount(target) ||
        target.id === activeAccount.id ||
        target.seoTeamId !== activeAccount.seoTeamId ||
        (target.role !== 'seo' && target.role !== 'viewer')
      ) {
        return { ok: false, error: 'Không tìm thấy thành viên hợp lệ trong nhóm của bạn.' };
      }

      const nextActive = status === 'active';
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === memberId ? { ...a, status, active: nextActive } : a
        ),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.users, memberId),
          stripUndefined({
            ...target,
            status,
            active: nextActive,
            _updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        endWrite();
        showToast(
          status === 'locked'
            ? `Đã tạm khóa thành viên ${target.fullName}`
            : `Đã mở khóa thành viên ${target.fullName}`
        );
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteSeoTeamMember = useCallback(
    async (memberId: string): Promise<{ ok: boolean; error?: string }> => {
      if (activeAccount.role !== 'seo_leader' || !activeAccount.seoTeamId) {
        return { ok: false, error: 'Bạn không có quyền xóa thành viên nhóm.' };
      }
      const target = dataRef.current.accounts.find((a) => a.id === memberId);
      if (
        !target ||
        isSuperAdminAccount(target) ||
        target.id === activeAccount.id ||
        target.seoTeamId !== activeAccount.seoTeamId ||
        (target.role !== 'seo' && target.role !== 'viewer')
      ) {
        return { ok: false, error: 'Không tìm thấy thành viên hợp lệ trong nhóm của bạn.' };
      }

      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== memberId),
      }));

      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.users, memberId));
        endWrite();
        showToast(`Đã xóa thành viên ${target.fullName}`);
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  // Scoped CRUD for Cổ đông 1 & Cổ đông 2 accounts
  // (Admin/Super Admin OR shareholder with canManageSubShareholders === true OR shareholder_1 with canManageShareholder2 === true for Cổ đông 2)
  const saveShareholder2Account = useCallback(
    async (
      member: {
        id?: string;
        role?: 'shareholder_1' | 'shareholder_2';
        fullName: string;
        username: string;
        email: string;
        phone: string;
        password: string;
        status: AccountStatus;
        note: string;
        paybackSchedule?: Shareholder2PaybackSchedule;
        shareholder2Schedule?: Shareholder2PaybackSchedule;
      },
      isNew: boolean
    ): Promise<{ ok: boolean; error?: string }> => {
      const allowedManagedRoles = getAllowedManagedShareholderRoles(activeAccount);
      if (allowedManagedRoles.length === 0) {
        return { ok: false, error: 'Bạn chưa được cấp quyền quản lý tài khoản Cổ đông tuyến dưới.' };
      }
      const isAdminCaller = isAdminOrSuperAdmin(activeAccount);
      const fullName = clampStr(member.fullName.trim(), LIMITS.NAME_MAX);
      const username = clampStr(member.username.trim().toLowerCase(), 80);
      const email = clampStr(member.email.trim(), 160);
      const phone = clampStr(member.phone.trim(), LIMITS.PHONE_MAX);
      const password = clampStr(member.password.trim(), 64);
      const note = clampStr(member.note.trim(), LIMITS.NOTE_MAX);

      if (!fullName || !username) {
        return { ok: false, error: 'Vui lòng nhập đầy đủ họ tên và tên đăng nhập.' };
      }
      if (username === SUPER_ADMIN_USERNAME) {
        return { ok: false, error: 'Tên đăng nhập không hợp lệ.' };
      }

      const requestedRole: 'shareholder_1' | 'shareholder_2' =
        member.role === 'shareholder_1' ? 'shareholder_1' : 'shareholder_2';
      if (!allowedManagedRoles.includes(requestedRole)) {
        return {
          ok: false,
          error: `Bạn chưa được cấp quyền quản lý nhóm ${ACCOUNT_ROLE_META[requestedRole].shortLabel}.`,
        };
      }

      const targetId = isNew
        ? createSafeId(requestedRole === 'shareholder_1' ? 'acc_sh1' : 'acc_sh2')
        : String(member.id || '').trim();
      const existingTarget = isNew
        ? undefined
        : dataRef.current.accounts.find((a) => a.id === targetId);
      if (!isNew) {
        if (
          !existingTarget ||
          isSuperAdminAccount(existingTarget) ||
          !allowedManagedRoles.includes(existingTarget.role as 'shareholder_1' | 'shareholder_2') ||
          (!isAdminCaller && existingTarget.createdBy !== activeAccount.id)
        ) {
          return {
            ok: false,
            error: 'Chỉ được phép chỉnh sửa tài khoản Cổ đông thuộc phạm vi quản lý của bạn.',
          };
        }
      }

      const resolvedRole: 'shareholder_1' | 'shareholder_2' = isNew
        ? requestedRole
        : (existingTarget?.role === 'shareholder_1' ? 'shareholder_1' : 'shareholder_2');
      const roleShortLabel = ACCOUNT_ROLE_META[resolvedRole].shortLabel;

      const dup = dataRef.current.accounts.find(
        (a) =>
          a.id !== targetId &&
          ((username && a.username.toLowerCase() === username) ||
            (email && a.email && a.email.toLowerCase() === email.toLowerCase()))
      );
      if (dup) {
        return { ok: false, error: 'Tên đăng nhập hoặc email đã tồn tại.' };
      }

      const resolvedPass = password || existingTarget?.password || existingTarget?.accessCode || '';
      if (!resolvedPass) {
        return { ok: false, error: 'Vui lòng nhập mật khẩu đăng nhập.' };
      }

      const isActive = member.status !== 'locked';
      const clean: StaffAccount = stripUndefined({
        id: targetId,
        ownerId: activeAccount.ownerId || DEFAULT_OWNER_ID,
        fullName,
        username,
        email,
        phone,
        password: resolvedPass,
        accessCode: resolvedPass,
        role: resolvedRole,
        roleLabel: roleShortLabel,
        isSuperAdmin: false,
        status: isActive ? 'active' : 'locked',
        active: isActive,
        buildingScope: 'specific',
        allowedBuildingIds: [],
        permissions: getDefaultPermissionsForRole(resolvedRole),
        note,
        createdAt: coerceDateString(
          existingTarget?.createdAt,
          new Date().toISOString().slice(0, 10)
        ),
        createdBy: existingTarget?.createdBy || activeAccount.id,
        canManageShareholder2:
          resolvedRole === 'shareholder_1' ? Boolean(existingTarget?.canManageShareholder2) : false,
        canManageSubShareholders: false,
        paybackSchedule:
          resolvedRole === 'shareholder_1'
            ? (() => {
                const rawSched =
                  member.paybackSchedule ??
                  member.shareholder2Schedule ??
                  existingTarget?.paybackSchedule ??
                  existingTarget?.shareholder2Schedule;
                const norm = normalizeShareholder2Schedule(rawSched);
                if (!norm) return undefined;
                const prevPaidLedger =
                  existingTarget?.paybackSchedule?.payoutLedger ||
                  existingTarget?.shareholder2Schedule?.payoutLedger ||
                  norm.payoutLedger;
                return {
                  ...norm,
                  payoutLedger: syncShareholder2PayoutLedger(norm, prevPaidLedger),
                };
              })()
            : undefined,
        shareholder2Schedule:
          resolvedRole === 'shareholder_2'
            ? existingTarget?.shareholder2Schedule
            : undefined,
        avatarUrl: sanitizeAvatarUrl(existingTarget?.avatarUrl),
        bankName: existingTarget?.bankName,
        bankAccountNumber: existingTarget?.bankAccountNumber,
        bankAccountHolder: existingTarget?.bankAccountHolder,
        activeSessionId: existingTarget?.activeSessionId,
        lastLoginAt: existingTarget?.lastLoginAt,
        lastDeviceInfo: existingTarget?.lastDeviceInfo,
      });

      setData((prev) => ({
        ...prev,
        accounts: isNew
          ? [clean, ...prev.accounts]
          : prev.accounts.map((a) => (a.id === clean.id ? clean : a)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.users, clean.id),
          {
            ...clean,
            seoTeamId: deleteField(),
            isSeo: deleteField(),
            isSeoLead: deleteField(),
            seoOnly: deleteField(),
            seoRole: deleteField(),
            seoPermissions: deleteField(),
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(
          isNew
            ? `Đã thêm tài khoản ${roleShortLabel}: ${clean.fullName}`
            : `Đã cập nhật tài khoản ${roleShortLabel}: ${clean.fullName}`
        );
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const toggleShareholder2Status = useCallback(
    async (accountId: string, status: AccountStatus): Promise<{ ok: boolean; error?: string }> => {
      const allowedManagedRoles = getAllowedManagedShareholderRoles(activeAccount);
      if (allowedManagedRoles.length === 0) {
        return { ok: false, error: 'Bạn chưa được cấp quyền thao tác trên tài khoản Cổ đông tuyến dưới.' };
      }
      const isAdminCaller = isAdminOrSuperAdmin(activeAccount);
      const target = dataRef.current.accounts.find((a) => a.id === accountId);
      if (
        !target ||
        isSuperAdminAccount(target) ||
        target.id === activeAccount.id ||
        !allowedManagedRoles.includes(target.role as 'shareholder_1' | 'shareholder_2') ||
        (!isAdminCaller && target.createdBy !== activeAccount.id)
      ) {
        return { ok: false, error: 'Không tìm thấy tài khoản Cổ đông hợp lệ trong phạm vi của bạn.' };
      }
      const roleShortLabel = ACCOUNT_ROLE_META[target.role].shortLabel;
      const nextActive = status === 'active';
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, status, active: nextActive } : a
        ),
      }));
      beginWrite();
      try {
        await updateDoc(doc(db, FIRESTORE_COLLECTIONS.users, accountId), {
          status,
          active: nextActive,
          _updatedAt: serverTimestamp(),
        });
        endWrite();
        showToast(
          status === 'locked'
            ? `Đã tạm khóa ${roleShortLabel}: ${target.fullName}`
            : `Đã mở khóa ${roleShortLabel}: ${target.fullName}`
        );
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteShareholder2Account = useCallback(
    async (accountId: string): Promise<{ ok: boolean; error?: string }> => {
      const allowedManagedRoles = getAllowedManagedShareholderRoles(activeAccount);
      if (allowedManagedRoles.length === 0) {
        return { ok: false, error: 'Bạn chưa được cấp quyền xóa tài khoản Cổ đông tuyến dưới.' };
      }
      const isAdminCaller = isAdminOrSuperAdmin(activeAccount);
      const target = dataRef.current.accounts.find((a) => a.id === accountId);
      if (
        !target ||
        isSuperAdminAccount(target) ||
        target.id === activeAccount.id ||
        !allowedManagedRoles.includes(target.role as 'shareholder_1' | 'shareholder_2') ||
        (!isAdminCaller && target.createdBy !== activeAccount.id)
      ) {
        return { ok: false, error: 'Không tìm thấy tài khoản Cổ đông hợp lệ trong phạm vi của bạn.' };
      }
      const roleShortLabel = ACCOUNT_ROLE_META[target.role].shortLabel;
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== accountId),
      }));
      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.users, accountId));
        endWrite();
        showToast(`Đã xóa tài khoản ${roleShortLabel}: ${target.fullName}`);
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  // Admin Capital Project CRUD & Online Capital Registration Review
  const saveCapitalProject = useCallback(
    async (
      project: Omit<CapitalProject, 'id' | 'ownerId' | 'createdAt'> & { id?: string }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ Admin mới có quyền tạo hoặc chỉnh sửa dự án góp vốn.' };
      }
      const isNew = !project.id;
      const id = project.id || createSafeId('proj');
      const existing = capitalProjects.find((p) => p.id === id);
      const clean: CapitalProject = stripUndefined({
        id,
        ownerId: activeAccount.ownerId || DEFAULT_OWNER_ID,
        name: clampStr(project.name.trim(), LIMITS.NAME_MAX),
        location: clampStr(project.location.trim(), 200),
        imageUrl: project.imageUrl?.trim() ? project.imageUrl.trim() : undefined,
        totalTargetCapital: Math.max(0, Math.round(Number(project.totalTargetCapital) || 0)),
        raisedAmount: Math.max(0, Math.round(Number(project.raisedAmount) || 0)),
        deadline: project.deadline || '',
        expectedReturnNote: clampStr(project.expectedReturnNote.trim(), 300),
        description: project.description?.trim()
          ? clampStr(project.description.trim(), LIMITS.NOTE_MAX)
          : undefined,
        bankName: clampStr(project.bankName.trim(), 120),
        bankAccountNumber: clampStr(project.bankAccountNumber.trim(), 60),
        bankAccountHolder: clampStr(project.bankAccountHolder.trim(), 120),
        linkedBuildingId: project.linkedBuildingId?.trim() || undefined,
        active: project.active !== false,
        createdAt: existing?.createdAt || new Date().toISOString(),
        createdBy: existing?.createdBy || activeAccount.id,
      });
      if (!clean.name || clean.totalTargetCapital <= 0) {
        return { ok: false, error: 'Vui lòng nhập tên dự án và tổng vốn đầu tư dự kiến hợp lệ.' };
      }
      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.capital_projects, id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(isNew ? `Đã tạo dự án: ${clean.name}` : `Đã cập nhật dự án: ${clean.name}`);
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, capitalProjects, beginWrite, endWrite, showToast]
  );

  const toggleCapitalProjectActive = useCallback(
    async (projectId: string, active: boolean): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ Admin mới có quyền bật/tắt dự án.' };
      }
      beginWrite();
      try {
        await updateDoc(doc(db, FIRESTORE_COLLECTIONS.capital_projects, projectId), {
          active,
          _updatedAt: serverTimestamp(),
        });
        endWrite();
        showToast(active ? 'Đã mở lại dự án gọi vốn' : 'Đã tạm đóng dự án gọi vốn');
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteCapitalProject = useCallback(
    async (projectId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ Admin mới có quyền xóa dự án.' };
      }
      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.capital_projects, projectId));
        endWrite();
        showToast('Đã xóa dự án gọi vốn');
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const submitCapitalRegistration = useCallback(
    async (input: {
      projectId: string;
      amount: number;
      payoutFrequencyNote?: string;
      note?: string;
    }): Promise<{ ok: boolean; registration?: CapitalRegistration; error?: string }> => {
      if (!isShareholderRoleAccount(activeAccount) && !isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản Cổ đông mới có thể đăng ký góp vốn online.' };
      }
      const project = capitalProjects.find((p) => p.id === input.projectId && p.active);
      if (!project) {
        return { ok: false, error: 'Dự án không còn mở nhận vốn.' };
      }
      const amount = Math.max(0, Math.round(Number(input.amount) || 0));
      if (amount <= 0) {
        return { ok: false, error: 'Vui lòng nhập số tiền góp vốn hợp lệ.' };
      }
      const id = createSafeId('capreg');
      const shortCode = id.slice(-5).toUpperCase();
      const safeUser = (activeAccount.username || 'CD').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const safeProj = project.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim()
        .toUpperCase()
        .slice(0, 20);
      const transferContent = `GV ${safeProj || 'ZINHOME'} ${safeUser} ${shortCode}`.trim();

      const reg: CapitalRegistration = stripUndefined({
        id,
        ownerId: activeAccount.ownerId || DEFAULT_OWNER_ID,
        projectId: project.id,
        projectName: project.name,
        userId: activeAccount.id,
        fullName: activeAccount.fullName,
        username: activeAccount.username,
        amount,
        payoutFrequencyNote: input.payoutFrequencyNote?.trim() || undefined,
        note: input.note?.trim() ? clampStr(input.note.trim(), LIMITS.NOTE_MAX) : undefined,
        transferContent,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });

      beginWrite();
      try {
        await setDoc(doc(db, FIRESTORE_COLLECTIONS.capital_registrations, id), {
          ...reg,
          _updatedAt: serverTimestamp(),
        });
        endWrite();
        showToast('Đã gửi đăng ký góp vốn — Chờ Admin duyệt');
        return { ok: true, registration: reg };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, capitalProjects, beginWrite, endWrite, showToast]
  );

  const approveCapitalRegistration = useCallback(
    async (
      registrationId: string,
      reviewNote?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ Admin mới có quyền duyệt đăng ký góp vốn.' };
      }
      const reg = allCapitalRegistrations.find((r) => r.id === registrationId);
      if (!reg) return { ok: false, error: 'Không tìm thấy yêu cầu đăng ký góp vốn.' };
      if (reg.status !== 'pending') {
        return { ok: false, error: 'Yêu cầu này đã được xử lý trước đó.' };
      }

      const project = capitalProjects.find((p) => p.id === reg.projectId);
      beginWrite();
      try {
        await updateDoc(doc(db, FIRESTORE_COLLECTIONS.capital_registrations, reg.id), stripUndefined({
          status: 'approved',
          reviewedAt: new Date().toISOString(),
          reviewedBy: activeAccount.fullName || activeAccount.username,
          reviewNote: reviewNote?.trim() || undefined,
          _updatedAt: serverTimestamp(),
        }));

        if (project) {
          const nextRaised = Math.max(0, project.raisedAmount + reg.amount);
          await updateDoc(doc(db, FIRESTORE_COLLECTIONS.capital_projects, project.id), {
            raisedAmount: nextRaised,
            _updatedAt: serverTimestamp(),
          });

          if (project.linkedBuildingId) {
            const targetBld = dataRef.current.buildings.find(
              (b) => b.id === project.linkedBuildingId
            );
            if (targetBld) {
              const existingList = [...(targetBld.shareholders || [])];
              const idx = existingList.findIndex((s) => s.userId === reg.userId);
              const nextSum =
                existingList.reduce((acc, s) => acc + Math.max(0, Number(s.contributedAmount) || 0), 0) +
                reg.amount;
              const nextTotalCapital = Math.max(
                Math.max(0, Number(targetBld.totalCapital) || 0),
                nextSum
              );
              const curMk = buildCurrentMonthKey();
              const startMk = curMk >= DEFAULT_MIN_REPORT_MONTH ? curMk : DEFAULT_MIN_REPORT_MONTH;
              if (idx >= 0) {
                const prev = existingList[idx];
                existingList[idx] = {
                  ...prev,
                  contributedAmount: Math.max(0, Number(prev.contributedAmount) || 0) + reg.amount,
                };
              } else {
                existingList.push({
                  id: createSafeId('sh'),
                  userId: reg.userId,
                  fullName: reg.fullName || reg.username || 'Cổ đông',
                  username: reg.username || '',
                  contributedAmount: reg.amount,
                  percentage: calculateShareholderPercentage(reg.amount, nextTotalCapital),
                  startMonth: startMk,
                  note: `Góp vốn online: ${reg.projectName} (${reg.transferContent})`,
                  addedAt: new Date().toISOString(),
                });
              }
              const recomputed = existingList.map((s) => ({
                ...s,
                percentage: calculateShareholderPercentage(s.contributedAmount, nextTotalCapital),
              }));
              const shUserIds = Array.from(new Set(recomputed.map((s) => s.userId).filter(Boolean)));
              await setDoc(
                doc(db, FIRESTORE_COLLECTIONS.buildings, targetBld.id),
                stripUndefined({
                  totalCapital: nextTotalCapital,
                  shareholders: recomputed,
                  shareholderUserIds: shUserIds,
                  _updatedAt: serverTimestamp(),
                }),
                { merge: true }
              );
            }
          }
        }
        endWrite();
        showToast(`Đã duyệt khoản góp vốn ${formatVND(reg.amount)} của ${reg.fullName}`);
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, allCapitalRegistrations, capitalProjects, beginWrite, endWrite, showToast]
  );

  const rejectCapitalRegistration = useCallback(
    async (
      registrationId: string,
      reviewNote?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ Admin mới có quyền từ chối đăng ký góp vốn.' };
      }
      const reg = allCapitalRegistrations.find((r) => r.id === registrationId);
      if (!reg) return { ok: false, error: 'Không tìm thấy yêu cầu đăng ký góp vốn.' };
      if (reg.status !== 'pending') {
        return { ok: false, error: 'Yêu cầu này đã được xử lý trước đó.' };
      }
      beginWrite();
      try {
        await updateDoc(doc(db, FIRESTORE_COLLECTIONS.capital_registrations, reg.id), stripUndefined({
          status: 'rejected',
          reviewedAt: new Date().toISOString(),
          reviewedBy: activeAccount.fullName || activeAccount.username,
          reviewNote: reviewNote?.trim() || undefined,
          _updatedAt: serverTimestamp(),
        }));
        endWrite();
        showToast(`Đã từ chối khoản góp vốn của ${reg.fullName}`);
        return { ok: true };
      } catch (err) {
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, allCapitalRegistrations, beginWrite, endWrite, showToast]
  );

  const updateMyAccountProfile = useCallback(
    async (input: {
      fullName: string;
      phone: string;
      email?: string;
      avatarUrl?: string;
      bankName?: string;
      bankAccountNumber?: string;
      bankAccountHolder?: string;
      currentPassword?: string;
      newPassword?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!isAuthenticated || !matchedActiveAccount || !matchedActiveAccount.id) {
        return { ok: false, error: 'Không xác định được tài khoản đang đăng nhập.' };
      }
      const target = matchedActiveAccount;

      const cleanFullName = clampStr(input.fullName.trim(), LIMITS.NAME_MAX);
      const cleanPhone = clampStr(input.phone.trim(), LIMITS.PHONE_MAX);
      const cleanEmail =
        input.email !== undefined
          ? clampStr(input.email.trim(), 160)
          : clampStr((target.email || '').trim(), 160);

      if (!cleanFullName) {
        return { ok: false, error: 'Vui lòng nhập họ tên hiển thị.' };
      }
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'Địa chỉ email không đúng định dạng.' };
      }
      if (cleanEmail) {
        const emailTaken = dataRef.current.accounts.some(
          (a) =>
            a.id !== target.id &&
            a.email &&
            a.email.trim().toLowerCase() === cleanEmail.toLowerCase()
        );
        if (emailTaken) {
          return { ok: false, error: 'Email này đã được sử dụng bởi tài khoản khác.' };
        }
      }

      let cleanAvatarUrl = sanitizeAvatarUrl(target.avatarUrl);
      if (input.avatarUrl !== undefined) {
        const trimmedAvatar = input.avatarUrl.trim();
        if (trimmedAvatar === '') {
          cleanAvatarUrl = '';
        } else {
          const sanitized = sanitizeAvatarUrl(trimmedAvatar);
          if (!sanitized) {
            return {
              ok: false,
              error: 'Ảnh đại diện không hợp lệ hoặc vượt quá giới hạn đồng bộ.',
            };
          }
          cleanAvatarUrl = sanitized;
        }
      }

      const existingPass = target.password ?? target.accessCode ?? '';
      const requestedNewPass = (input.newPassword || '').trim();
      let finalPass = existingPass;

      if (requestedNewPass) {
        if ((input.currentPassword || '') !== existingPass) {
          return { ok: false, error: 'Mật khẩu hiện tại không chính xác.' };
        }
        if (requestedNewPass.length < 4) {
          return { ok: false, error: 'Mật khẩu mới cần tối thiểu 4 ký tự.' };
        }
        finalPass = clampStr(requestedNewPass, 64);
      }

      const cleanBankName =
        input.bankName !== undefined
          ? clampStr(input.bankName.trim(), 120)
          : target.bankName || '';
      const cleanBankAccountNumber =
        input.bankAccountNumber !== undefined
          ? clampStr(input.bankAccountNumber.replace(/\s+/g, ''), 48)
          : target.bankAccountNumber || '';
      const cleanBankAccountHolder =
        input.bankAccountHolder !== undefined
          ? clampStr(input.bankAccountHolder.trim().toUpperCase(), 120)
          : target.bankAccountHolder || '';

      const updated: StaffAccount = stripUndefined({
        ...target,
        fullName: cleanFullName,
        email: cleanEmail,
        phone: cleanPhone,
        avatarUrl: cleanAvatarUrl,
        bankName: cleanBankName || undefined,
        bankAccountNumber: cleanBankAccountNumber || undefined,
        bankAccountHolder: cleanBankAccountHolder || undefined,
        password: finalPass,
        accessCode: finalPass,
      });

      if (estimateFirestoreDocBytes(updated) > MAX_FIRESTORE_DOC_BYTES) {
        return {
          ok: false,
          error: 'Dữ liệu hồ sơ (kèm ảnh đại diện) vượt quá giới hạn 1 MB của Firestore. Vui lòng chọn ảnh khác.',
        };
      }

      const patchPayload: Record<string, unknown> = {
        fullName: cleanFullName,
        email: cleanEmail,
        phone: cleanPhone,
        avatarUrl: cleanAvatarUrl,
        bankName: cleanBankName || deleteField(),
        bankAccountNumber: cleanBankAccountNumber || deleteField(),
        bankAccountHolder: cleanBankAccountHolder || deleteField(),
        _updatedAt: serverTimestamp(),
      };
      if (requestedNewPass) {
        patchPayload.password = finalPass;
        patchPayload.accessCode = finalPass;
      }

      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === updated.id ? updated : a)),
      }));

      const currentStored = readStoredAuthSession();
      if (currentStored && currentStored.accountId === updated.id) {
        const isPersistent = Boolean(localStorage.getItem(AUTH_SESSION_STORAGE_KEY));
        writeStoredAuthSession(
          {
            ...currentStored,
            fullName: updated.fullName,
          },
          isPersistent
        );
      }

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.users, updated.id),
          stripUndefined(patchPayload),
          { merge: true }
        );
        endWrite();
        showToast(
          requestedNewPass
            ? 'Đã cập nhật thông tin cá nhân & mật khẩu mới'
            : 'Đã cập nhật thông tin tài khoản cá nhân'
        );
        return { ok: true };
      } catch (err) {
        setData((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => (a.id === target.id ? target : a)),
        }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [isAuthenticated, matchedActiveAccount, beginWrite, endWrite, showToast]
  );

  const syncBuildingElectricityIncomeDocs = useCallback(
    async (
      targetBuilding: Building,
      monthKeys: string[],
      invoicesOverride?: RoomInvoice[]
    ) => {
      const uniqueMonths = Array.from(
        new Set(monthKeys.filter((mk) => /^\d{4}-\d{2}$/.test(mk)))
      );
      if (uniqueMonths.length === 0) return;

      const sourceInvoices = invoicesOverride || dataRef.current.invoices;
      const currentExpenses = dataRef.current.expenses;
      const toUpsert: Expense[] = [];
      const toDeleteIds: string[] = [];

      for (const mk of uniqueMonths) {
        const docId = buildElectricityIncomeId(targetBuilding.id, mk);
        const existingDoc = currentExpenses.find((e) => e.id === docId);
        // Never overwrite an admin's manual electricity income override for this month
        if (existingDoc?.overrideElectricity) {
          continue;
        }
        const info = computeBuildingElectricityAuto(targetBuilding, sourceInvoices, mk);
        if (info.entry && info.autoAmount > 0) {
          toUpsert.push(
            stripUndefined({
              ...info.entry,
              ownerId: targetBuilding.ownerId || DEFAULT_OWNER_ID,
            })
          );
        } else {
          toDeleteIds.push(info.docId);
        }
      }

      if (toUpsert.length === 0 && toDeleteIds.length === 0) return;

      setData((prev) => {
        const upsertMap = new Map(toUpsert.map((e) => [e.id, e]));
        const deleteSet = new Set(toDeleteIds);
        const filtered = prev.expenses.filter(
          (e) => !deleteSet.has(e.id) && !upsertMap.has(e.id)
        );
        return {
          ...prev,
          expenses: [...toUpsert, ...filtered],
        };
      });

      try {
        const batch = writeBatch(db);
        toUpsert.forEach((entry) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.expenses, entry.id),
            {
              ...entry,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });
        toDeleteIds.forEach((docId) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, docId));
        });
        await batch.commit();
      } catch (err) {
        console.warn('Could not sync auto electricity income:', err);
      }
    },
    []
  );

  const syncBuildingMasterRentExpenseDocs = useCallback(
    async (
      targetBuilding: Building,
      monthKeys: string[],
      options?: { forceResetOverride?: boolean }
    ) => {
      const effectiveFromMonth = getBuildingEffectiveFromMonth(targetBuilding);
      const uniqueMonths = Array.from(
        new Set(
          monthKeys.filter((mk) => {
            if (!/^\d{4}-\d{2}$/.test(mk)) return false;
            if (mk < DEFAULT_MIN_REPORT_MONTH || mk < effectiveFromMonth) return false;
            const hasDocs =
              dataRef.current.expenses.some(
                (e) => e.buildingId === targetBuilding.id && getLedgerMonthKey(e) === mk
              ) ||
              dataRef.current.invoices.some(
                (inv) => inv.buildingId === targetBuilding.id && inv.monthKey === mk
              ) ||
              dataRef.current.shareholderReports.some(
                (r) => r.buildingId === targetBuilding.id && r.monthKey === mk
              );
            const st = getBuildingPeriodLockStatus(targetBuilding, mk, hasDocs);
            if (st.isBeforeEffectiveMonth || st.isPeriodLocked) return false;
            if (st.isFutureUnstarted && !hasDocs) return false;
            return true;
          })
        )
      );
      if (uniqueMonths.length === 0) return;

      const currentExpenses = dataRef.current.expenses;
      const toUpsert: Expense[] = [];
      const toDeleteIds: string[] = [];

      for (const mk of uniqueMonths) {
        const docId = buildMasterRentExpenseId(targetBuilding.id, mk);
        const existingDoc = currentExpenses.find((e) => e.id === docId);

        if (existingDoc?.overrideRent && !options?.forceResetOverride) {
          continue;
        }

        const resolved = resolveRentForMonth(targetBuilding, mk);
        if (resolved.amount > 0 && !isBuildingArchived(targetBuilding)) {
          const nextDoc: Expense = stripUndefined({
            id: docId,
            ownerId: targetBuilding.ownerId || existingDoc?.ownerId || DEFAULT_OWNER_ID,
            buildingId: targetBuilding.id,
            title: 'Phí thuê mặt bằng',
            category: 'master_rent',
            amount: resolved.amount,
            expenseDate: `${mk}-01`,
            monthKey: mk,
            entryType: 'expense',
            sourceType: 'master_rent_auto',
            overrideRent: false,
            rentCycleLabel: resolved.note || undefined,
            note: resolved.note || undefined,
          });
          // Skip no-op Firestore writes when stored doc already matches
          if (
            existingDoc &&
            existingDoc.amount === nextDoc.amount &&
            existingDoc.sourceType === 'master_rent_auto' &&
            existingDoc.category === 'master_rent' &&
            !existingDoc.overrideRent &&
            (existingDoc.note || '') === (nextDoc.note || '')
          ) {
            continue;
          }
          toUpsert.push(nextDoc);
        } else if (existingDoc) {
          toDeleteIds.push(docId);
        }
      }

      if (toUpsert.length === 0 && toDeleteIds.length === 0) return;

      setData((prev) => {
        const upsertMap = new Map(toUpsert.map((e) => [e.id, e]));
        const deleteSet = new Set(toDeleteIds);
        const filtered = prev.expenses.filter(
          (e) => !deleteSet.has(e.id) && !upsertMap.has(e.id)
        );
        return {
          ...prev,
          expenses: [...toUpsert, ...filtered],
        };
      });

      try {
        const batch = writeBatch(db);
        toUpsert.forEach((entry) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.expenses, entry.id),
            {
              ...entry,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });
        toDeleteIds.forEach((docId) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, docId));
        });
        await batch.commit();
      } catch (err) {
        console.warn('Could not sync auto master rent expense:', err);
      }
    },
    []
  );

  const saveMasterRentOverride = useCallback(
    async (
      building: Building,
      monthKey: string,
      amount: number,
      note?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được sửa tiền thuê tháng này.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const docId = buildMasterRentExpenseId(building.id, monthKey);
      const resolved = resolveRentForMonth(building, monthKey);
      const safeAmount = Math.max(0, Math.min(1_000_000_000_000, Math.round(Number(amount) || 0)));
      const cleanNote = clampStr(
        (note ?? '').trim() || resolved.note || 'Đã điều chỉnh riêng tháng này',
        LIMITS.NOTE_MAX
      );

      const entry: Expense = stripUndefined({
        id: docId,
        ownerId: building.ownerId || DEFAULT_OWNER_ID,
        buildingId: building.id,
        title: 'Phí thuê mặt bằng',
        category: 'master_rent',
        amount: safeAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'expense',
        sourceType: 'master_rent_auto',
        overrideRent: true,
        rentCycleLabel: resolved.note || undefined,
        note: cleanNote,
      });

      const prevExpenses = dataRef.current.expenses;
      setData((prev) => ({
        ...prev,
        expenses: [entry, ...prev.expenses.filter((e) => e.id !== docId)],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.expenses, docId),
          {
            ...entry,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast('Đã ghi đè tiền thuê tháng & đồng bộ báo cáo');
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const resetMasterRentToContract = useCallback(
    async (
      building: Building,
      monthKey: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được khôi phục tiền thuê theo HĐ.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const docId = buildMasterRentExpenseId(building.id, monthKey);
      const resolved = resolveRentForMonth(building, monthKey);
      const prevExpenses = dataRef.current.expenses;

      if (resolved.amount > 0 && !isBuildingArchived(building)) {
        const restored: Expense = stripUndefined({
          id: docId,
          ownerId: building.ownerId || DEFAULT_OWNER_ID,
          buildingId: building.id,
          title: 'Phí thuê mặt bằng',
          category: 'master_rent',
          amount: resolved.amount,
          expenseDate: `${monthKey}-01`,
          monthKey,
          entryType: 'expense',
          sourceType: 'master_rent_auto',
          overrideRent: false,
          rentCycleLabel: resolved.note || undefined,
          note: resolved.note || undefined,
        });
        setData((prev) => ({
          ...prev,
          expenses: [restored, ...prev.expenses.filter((e) => e.id !== docId)],
        }));

        beginWrite();
        try {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.expenses, docId),
            {
              ...restored,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          endWrite();
          showToast('Đã khôi phục tiền thuê theo hợp đồng');
          return { ok: true };
        } catch (err) {
          setData((prev) => ({ ...prev, expenses: prevExpenses }));
          endWrite(err);
          return { ok: false, error: formatFirestoreErrorMessage(err) };
        }
      }

      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== docId),
      }));
      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.expenses, docId));
        endWrite();
        showToast('Đã khôi phục theo hợp đồng (tháng ngoài chu kỳ = 0 đ)');
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const saveElectricityOverride = useCallback(
    async (
      building: Building,
      monthKey: string,
      amount: number,
      note?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được sửa Thu tiền điện.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const docId = buildElectricityIncomeId(building.id, monthKey);
      const autoInfo = computeBuildingElectricityAuto(
        building,
        dataRef.current.invoices,
        monthKey
      );
      const safeAmount = Math.max(0, Math.min(1_000_000_000_000, Math.round(Number(amount) || 0)));
      const cleanNote = clampStr(
        (note ?? '').trim() || autoInfo.note || 'Đã điều chỉnh riêng tháng này',
        LIMITS.NOTE_MAX
      );

      const entry: Expense = stripUndefined({
        id: docId,
        ownerId: building.ownerId || DEFAULT_OWNER_ID,
        buildingId: building.id,
        title: 'Thu tiền điện',
        category: 'electricity_water',
        amount: safeAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'income',
        sourceType: 'electricity_auto',
        overrideElectricity: true,
        autoOriginalAmount: autoInfo.autoAmount,
        note: cleanNote,
      });

      const prevExpenses = dataRef.current.expenses;
      setData((prev) => ({
        ...prev,
        expenses: [entry, ...prev.expenses.filter((e) => e.id !== docId)],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.expenses, docId),
          {
            ...entry,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast('Đã ghi đè Thu tiền điện & đồng bộ báo cáo');
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const resetElectricityToAuto = useCallback(
    async (
      building: Building,
      monthKey: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được khôi phục Thu tiền điện.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const docId = buildElectricityIncomeId(building.id, monthKey);
      const autoInfo = computeBuildingElectricityAuto(
        building,
        dataRef.current.invoices,
        monthKey
      );
      const prevExpenses = dataRef.current.expenses;

      if (autoInfo.autoAmount > 0) {
        const restored: Expense = stripUndefined({
          id: docId,
          ownerId: building.ownerId || DEFAULT_OWNER_ID,
          buildingId: building.id,
          title: 'Thu tiền điện',
          category: 'electricity_water',
          amount: autoInfo.autoAmount,
          expenseDate: `${monthKey}-01`,
          monthKey,
          entryType: 'income',
          sourceType: 'electricity_auto',
          overrideElectricity: false,
          autoOriginalAmount: autoInfo.autoAmount,
          note: autoInfo.note || undefined,
        });
        setData((prev) => ({
          ...prev,
          expenses: [restored, ...prev.expenses.filter((e) => e.id !== docId)],
        }));

        beginWrite();
        try {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.expenses, docId),
            {
              ...restored,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          endWrite();
          showToast('Đã khôi phục Thu tiền điện theo công thức tự động');
          return { ok: true };
        } catch (err) {
          setData((prev) => ({ ...prev, expenses: prevExpenses }));
          endWrite(err);
          return { ok: false, error: formatFirestoreErrorMessage(err) };
        }
      }

      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== docId),
      }));
      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.expenses, docId));
        endWrite();
        showToast('Đã khôi phục Thu tiền điện tự động (0 đ)');
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const resetMaintenanceOverride = useCallback(
    async (expenseId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được khôi phục chi phí bảo trì.' };
      }
      const target = dataRef.current.expenses.find((e) => e.id === expenseId);
      if (!target) {
        return { ok: false, error: 'Không tìm thấy dòng chi phí bảo trì.' };
      }
      const linkedReportId = target.maintenanceId || target.sourceReportId;
      const report = linkedReportId
        ? dataRef.current.maintenanceReports.find((r) => r.id === linkedReportId)
        : undefined;
      const restoredAmount = report
        ? Math.max(
            0,
            Math.round(
              Number(
                report.totalCost ??
                  (Number(report.materialCost) || 0) + (Number(report.laborCost) || 0)
              ) || 0
            )
          )
        : Math.max(0, Math.round(Number(target.autoOriginalAmount ?? target.amount) || 0));

      const roomLabel = report?.roomCode || target.roomCode ? ` P.${report?.roomCode || target.roomCode}` : '';
      const cleanMat = report ? Math.max(0, Math.round(Number(report.materialCost) || 0)) : target.materialCost;
      const cleanLab = report ? Math.max(0, Math.round(Number(report.laborCost) || 0)) : target.laborCost;
      const restoredTitle =
        report && cleanMat !== undefined && cleanLab !== undefined
          ? clampStr(
              `[Bảo trì${roomLabel}] ${report.repairNote || report.title} (VT ${formatVND(cleanMat)} + Công ${formatVND(cleanLab)})`,
              200
            )
          : target.title;
      const restoredNote = report ? clampStr((report.repairNote || '').trim(), LIMITS.NOTE_MAX) : target.note;

      const restored: Expense = stripUndefined({
        ...target,
        title: restoredTitle,
        amount: restoredAmount,
        materialCost: cleanMat,
        laborCost: cleanLab,
        note: restoredNote || undefined,
        overrideMaintenance: false,
        autoOriginalAmount: restoredAmount,
      });

      const prevExpenses = dataRef.current.expenses;
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === expenseId ? restored : e)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.expenses, expenseId),
          {
            ...restored,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast('Đã khôi phục chi phí bảo trì tự động');
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const saveAutoIncomeOverride = useCallback(
    async (
      sourceType: 'room_rent_auto' | 'service_fee_auto' | 'parking_fee_auto' | 'water_fee_auto',
      building: Building,
      monthKey: string,
      amount: number,
      note?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được sửa dòng thu tự động.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const info =
        sourceType === 'room_rent_auto'
          ? computeBuildingRoomRentAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey)
          : sourceType === 'service_fee_auto'
            ? computeBuildingServiceFeeAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey)
            : sourceType === 'parking_fee_auto'
              ? computeBuildingParkingFeeAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey)
              : computeBuildingWaterFeeAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey);

      const docId =
        sourceType === 'room_rent_auto'
          ? buildRoomRentIncomeId(building.id, monthKey)
          : sourceType === 'service_fee_auto'
            ? buildServiceFeeIncomeId(building.id, monthKey)
            : sourceType === 'parking_fee_auto'
              ? buildParkingFeeIncomeId(building.id, monthKey)
              : buildWaterFeeIncomeId(building.id, monthKey);

      const title =
        sourceType === 'room_rent_auto'
          ? 'Thu tiền phòng'
          : sourceType === 'service_fee_auto'
            ? 'Phí dịch vụ'
            : sourceType === 'parking_fee_auto'
              ? 'Phí xe'
              : 'Thu tiền nước';
      const category: ExpenseCategory =
        sourceType === 'water_fee_auto' ? 'electricity_water' : 'rent_service';

      const safeAmount = Math.max(0, Math.min(1_000_000_000_000, Math.round(Number(amount) || 0)));
      const cleanNote = clampStr((note ?? '').trim() || info.note || 'Đã điều chỉnh riêng tháng này', LIMITS.NOTE_MAX);

      const entry: Expense = stripUndefined({
        id: docId,
        ownerId: building.ownerId || DEFAULT_OWNER_ID,
        buildingId: building.id,
        title,
        category,
        amount: safeAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'income',
        sourceType,
        overrideRoomRent: sourceType === 'room_rent_auto' ? true : undefined,
        overrideServiceFee: sourceType === 'service_fee_auto' ? true : undefined,
        overrideParkingFee: sourceType === 'parking_fee_auto' ? true : undefined,
        overrideWaterFee: sourceType === 'water_fee_auto' ? true : undefined,
        autoOriginalAmount: info.autoAmount,
        note: cleanNote,
      });

      const prevExpenses = dataRef.current.expenses;
      setData((prev) => ({
        ...prev,
        expenses: [entry, ...prev.expenses.filter((e) => e.id !== docId)],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.expenses, docId),
          {
            ...entry,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(`Đã ghi đè ${title} & đồng bộ báo cáo`);
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const resetAutoIncomeToFormula = useCallback(
    async (
      sourceType: 'room_rent_auto' | 'service_fee_auto' | 'parking_fee_auto' | 'water_fee_auto',
      building: Building,
      monthKey: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được khôi phục dòng thu tự động.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const info =
        sourceType === 'room_rent_auto'
          ? computeBuildingRoomRentAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey)
          : sourceType === 'service_fee_auto'
            ? computeBuildingServiceFeeAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey)
            : sourceType === 'parking_fee_auto'
              ? computeBuildingParkingFeeAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey)
              : computeBuildingWaterFeeAuto(building, dataRef.current.rooms, dataRef.current.invoices, monthKey);

      const docId =
        sourceType === 'room_rent_auto'
          ? buildRoomRentIncomeId(building.id, monthKey)
          : sourceType === 'service_fee_auto'
            ? buildServiceFeeIncomeId(building.id, monthKey)
            : sourceType === 'parking_fee_auto'
              ? buildParkingFeeIncomeId(building.id, monthKey)
              : buildWaterFeeIncomeId(building.id, monthKey);

      const title =
        sourceType === 'room_rent_auto'
          ? 'Thu tiền phòng'
          : sourceType === 'service_fee_auto'
            ? 'Phí dịch vụ'
            : sourceType === 'parking_fee_auto'
              ? 'Phí xe'
              : 'Thu tiền nước';
      const prevExpenses = dataRef.current.expenses;

      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== docId),
      }));

      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.expenses, docId));
        endWrite();
        showToast(
          `Đã khôi phục ${title} tự động (${formatVND(info.autoAmount)})`
        );
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const saveEndOfMonthExpense = useCallback(
    async (
      sourceType: 'electricity_bill_manual' | 'property_management_fee_manual',
      building: Building,
      monthKey: string,
      amount: number,
      note?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được nhập chi phí cuối tháng.' };
      }
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Tháng không hợp lệ.' };
      }

      const isElecBill = sourceType === 'electricity_bill_manual';
      const docId = isElecBill
        ? buildElectricityBillExpenseId(building.id, monthKey)
        : buildPropertyManagementExpenseId(building.id, monthKey);
      const title = isElecBill ? 'Chi điện' : 'Phí quản lý hộ';
      const category: ExpenseCategory = isElecBill ? 'electricity_water' : 'management';
      const defaultNote = isElecBill
        ? 'Tiền điện thực tế đóng cho điện lực'
        : 'Tiền công người trông coi / quản lý hộ';

      const safeAmount = Math.max(0, Math.min(1_000_000_000_000, Math.round(Number(amount) || 0)));
      const prevExpenses = dataRef.current.expenses;

      if (safeAmount === 0) {
        setData((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== docId),
        }));
        beginWrite();
        try {
          await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.expenses, docId));
          endWrite();
          showToast(`Đã đặt ${title} về 0 đ`);
          return { ok: true };
        } catch (err) {
          setData((prev) => ({ ...prev, expenses: prevExpenses }));
          endWrite(err);
          return { ok: false, error: formatFirestoreErrorMessage(err) };
        }
      }

      const cleanNote = clampStr((note ?? '').trim() || defaultNote, LIMITS.NOTE_MAX);
      const entry: Expense = stripUndefined({
        id: docId,
        ownerId: building.ownerId || DEFAULT_OWNER_ID,
        buildingId: building.id,
        title,
        category,
        amount: safeAmount,
        expenseDate: `${monthKey}-01`,
        monthKey,
        entryType: 'expense',
        sourceType,
        note: cleanNote,
      });

      setData((prev) => ({
        ...prev,
        expenses: [entry, ...prev.expenses.filter((e) => e.id !== docId)],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.expenses, docId),
          {
            ...entry,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(`Đã lưu ${title} & đồng bộ báo cáo`);
        return { ok: true };
      } catch (err) {
        setData((prev) => ({ ...prev, expenses: prevExpenses }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const saveBuilding = useCallback(
    async (
      building: Building,
      isNew: boolean,
      options?: { applyBillingDayToAllRooms?: boolean }
    ) => {
      const cleanImages = (building.images || [])
        .map((img) => clampStr(img.trim(), LIMITS.URL_MAX))
        .filter(Boolean)
        .slice(0, 15);
      const cleanCoverIdx =
        cleanImages.length > 0
          ? Math.min(Math.max(0, Number(building.coverImageIndex) || 0), cleanImages.length - 1)
          : 0;
      const cleanLeaseFiles = (building.leaseFiles || []).slice(0, 15).map((f) => ({
        id: clampStr(f.id, 64),
        name: clampStr(f.name.trim(), LIMITS.TITLE_MAX),
        mimeType: clampStr(f.mimeType, 80),
        fileRef: clampStr(f.fileRef, LIMITS.URL_MAX),
        uploadedAt: clampStr(f.uploadedAt, LIMITS.DATE_MAX),
        sizeLabel: clampStr(f.sizeLabel || '', 32),
      }));
      const cleanPccc = (building.pcccItems || []).slice(0, 50).map((p) => ({
        id: clampStr(p.id, 64),
        name: clampStr(p.name.trim(), LIMITS.NAME_MAX),
        quantity: Math.max(1, Number(p.quantity) || 1),
        location: clampStr(p.location.trim(), LIMITS.ADDRESS_MAX),
        lastChecked: clampStr(p.lastChecked.trim(), LIMITS.DATE_MAX),
        expiryDate: clampStr(p.expiryDate.trim(), LIMITS.DATE_MAX),
        note: clampStr(p.note.trim(), LIMITS.NOTE_MAX),
      }));

      const trimmedName = clampStr(building.name.trim(), LIMITS.NAME_MAX);
      const trimmedAddress = clampStr(building.address.trim(), LIMITS.ADDRESS_MAX);
      const resolvedDistrict = clampStr(
        building.district && building.district.trim()
          ? normalizeHcmcDistrict(building.district)
          : inferHcmcDistrict(trimmedAddress, trimmedName),
        LIMITS.DISTRICT_MAX
      );

      const cleanFloors = normalizeBuildingFloors(building.floors);
      const computedTotalFloors = Math.min(
        100,
        Math.max(1, Number(building.totalFloors) || 1, cleanFloors.length)
      );

      const existingBuilding = !isNew
        ? dataRef.current.buildings.find((b) => b.id === building.id)
        : undefined;

      const clean: Building = stripUndefined({
        id: building.id,
        ownerId: building.ownerId || DEFAULT_OWNER_ID,
        name: trimmedName,
        address: trimmedAddress,
        district: resolvedDistrict,
        totalFloors: computedTotalFloors,
        defaultBillingDay: normalizeBillingDay(
          building.defaultBillingDay ?? existingBuilding?.defaultBillingDay ?? 5
        ),
        handoverDate: normalizeHandoverDate(
          building.handoverDate !== undefined
            ? building.handoverDate
            : existingBuilding?.handoverDate
        ),
        effectiveFromMonth:
          normalizeHandoverDate(
            building.handoverDate !== undefined
              ? building.handoverDate
              : existingBuilding?.handoverDate
          )?.slice(0, 7) ??
          normalizeMonthKey(building.effectiveFromMonth) ??
          normalizeMonthKey(existingBuilding?.effectiveFromMonth) ??
          DEFAULT_MIN_REPORT_MONTH,
        periodUnlockDay: normalizePeriodUnlockDay(
          building.periodUnlockDay ?? existingBuilding?.periodUnlockDay
        ),
        unlockedMonths: normalizeUnlockedMonths(
          Array.isArray(building.unlockedMonths)
            ? building.unlockedMonths
            : existingBuilding?.unlockedMonths
        ),
        floors: cleanFloors,
        operationNote: clampStr((building.operationNote || '').trim(), LIMITS.OP_NOTE_MAX),
        defaultElecPrice: Math.max(0, Number(building.defaultElecPrice) || 0),
        waterMode: normalizeBuildingWaterMode(building.waterMode),
        defaultWaterPrice: Math.max(0, Number(building.defaultWaterPrice) || 0),
        waterPerPersonPrice: Math.max(0, Number(building.waterPerPersonPrice) || 0),
        waterPerRoomPrice: Math.max(0, Number(building.waterPerRoomPrice ?? 150000) || 0),
        defaultServiceFee: Math.max(0, Number(building.defaultServiceFee) || 0),
        defaultParkingFee: Math.max(
          0,
          Number(building.vehicleFee ?? building.defaultParkingFee) || 0
        ),
        freeVehiclesPerRoom: Math.max(
          0,
          Math.round(Number(building.freeVehiclesPerRoom ?? 0) || 0)
        ),
        vehicleFee: Math.max(
          0,
          Number(building.vehicleFee ?? building.defaultParkingFee) || 0
        ),
        images: cleanImages,
        coverImageIndex: cleanCoverIdx,
        floorPlanImage: clampStr((building.floorPlanImage || '').trim(), LIMITS.URL_MAX),
        floorPlanNote: clampStr((building.floorPlanNote || '').trim(), LIMITS.FLOORPLAN_NOTE_MAX),
        landlordName: clampStr((building.landlordName || '').trim(), LIMITS.NAME_MAX),
        landlordPhone: clampStr((building.landlordPhone || '').trim(), LIMITS.PHONE_MAX),
        leaseStart: clampStr((building.leaseStart || '').trim(), LIMITS.DATE_MAX),
        leaseEnd: clampStr((building.leaseEnd || '').trim(), LIMITS.DATE_MAX),
        masterDeposit: Math.max(
          0,
          Math.min(1_000_000_000_000, Math.round(Number(building.masterDeposit) || 0))
        ),
        masterRent:
          building.masterRent !== undefined || existingBuilding?.masterRent !== undefined
            ? Math.max(
                0,
                Math.min(
                  1_000_000_000_000,
                  Math.round(
                    Number(building.masterRent ?? existingBuilding?.masterRent ?? 0) || 0
                  )
                )
              )
            : undefined,
        rentCycles: normalizeBuildingRentCycles(building.rentCycles ?? []),
        leaseFiles: cleanLeaseFiles,
        pcccItems: cleanPccc,
        houseRules: clampStr((building.houseRules || '').trim(), LIMITS.HOUSE_RULES_MAX),
        seoCommission: clampStr((building.seoCommission || '').trim(), LIMITS.COMMISSION_MAX),
        totalCapital: existingBuilding?.totalCapital ?? 0,
        shareholders: existingBuilding?.shareholders ?? [],
        shareholderUserIds: existingBuilding?.shareholderUserIds ?? [],
        status: existingBuilding?.status ?? building.status ?? 'active',
        archivedSummary: existingBuilding?.archivedSummary ?? building.archivedSummary,
      });

      if (!checkPayloadSize(clean)) {
        return;
      }

      const shouldApplyBillingDay = Boolean(options?.applyBillingDayToAllRooms && !isNew);
      const nextDefaultBillingDay = normalizeBillingDay(clean.defaultBillingDay);
      const prevCommission = (existingBuilding?.seoCommission || '').trim();
      const nextCommission = (clean.seoCommission || '').trim();
      const shouldSyncSeoCommission = !isNew && prevCommission !== nextCommission;
      const seoSyncRooms = shouldSyncSeoCommission
        ? dataRef.current.rooms.filter((r) => {
            if (r.buildingId !== clean.id) return false;
            if (r.seoCommissionOverride === true) return false;
            if (r.seoCommissionOverride === false) return true;
            const rVal = (r.seoCommission || '').trim();
            return !rVal || rVal === prevCommission;
          })
        : [];
      const seoSyncRoomIdSet = new Set(seoSyncRooms.map((r) => r.id));

      const affectedRooms = shouldApplyBillingDay
        ? dataRef.current.rooms.filter((r) => r.buildingId === clean.id)
        : [];
      const affectedRoomIds = new Set(affectedRooms.map((r) => r.id));
      const affectedTenantAccounts = shouldApplyBillingDay
        ? dataRef.current.accounts.filter(
            (acc) =>
              acc.role === 'tenant' &&
              !isSuperAdminAccount(acc) &&
              (acc.linkedBuildingId === clean.id ||
                Boolean(acc.linkedRoomId && affectedRoomIds.has(acc.linkedRoomId)))
          )
        : [];
      const affectedTenantIds = new Set(affectedTenantAccounts.map((acc) => acc.id));

      setData((prev) => ({
        ...prev,
        buildings: isNew
          ? [...prev.buildings, clean]
          : prev.buildings.map((b) => (b.id === clean.id ? clean : b)),
        rooms:
          shouldApplyBillingDay || seoSyncRoomIdSet.size > 0
            ? prev.rooms.map((r) => {
                if (r.buildingId !== clean.id) return r;
                let updated = r;
                if (shouldApplyBillingDay) {
                  updated = { ...updated, billingDay: nextDefaultBillingDay };
                }
                if (seoSyncRoomIdSet.has(r.id)) {
                  updated = {
                    ...updated,
                    seoCommission: nextCommission,
                    seoCommissionOverride: false,
                  };
                }
                return updated;
              })
            : prev.rooms,
        accounts: shouldApplyBillingDay
          ? prev.accounts.map((acc) =>
              affectedTenantIds.has(acc.id)
                ? { ...acc, linkedBillingDay: nextDefaultBillingDay }
                : acc
            )
          : prev.accounts,
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.buildings, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        if (
          (shouldApplyBillingDay && (affectedRooms.length > 0 || affectedTenantAccounts.length > 0)) ||
          seoSyncRooms.length > 0
        ) {
          const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
          const touchedRoomIds = new Set<string>([
            ...affectedRoomIds,
            ...seoSyncRoomIdSet,
          ]);
          touchedRoomIds.forEach((roomId) => {
            const patch: Record<string, unknown> = { _updatedAt: serverTimestamp() };
            if (shouldApplyBillingDay && affectedRoomIds.has(roomId)) {
              patch.billingDay = nextDefaultBillingDay;
            }
            if (seoSyncRoomIdSet.has(roomId)) {
              patch.seoCommission = nextCommission;
              patch.seoCommissionOverride = false;
            }
            ops.push((b) => {
              b.set(doc(db, FIRESTORE_COLLECTIONS.rooms, roomId), patch, { merge: true });
            });
          });
          affectedTenantAccounts.forEach((acc) => {
            ops.push((b) => {
              b.set(
                doc(db, FIRESTORE_COLLECTIONS.users, acc.id),
                {
                  linkedBillingDay: nextDefaultBillingDay,
                  _updatedAt: serverTimestamp(),
                },
                { merge: true }
              );
            });
          });
          const CHUNK_SIZE = 450;
          for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
            const batch = writeBatch(db);
            ops.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
            await batch.commit();
          }
        }
        endWrite();
        showToast(
          isNew
            ? 'Đã thêm tòa nhà mới'
            : shouldApplyBillingDay && affectedRooms.length > 0
              ? `Đã lưu hồ sơ & áp dụng ngày thu ${nextDefaultBillingDay} cho ${affectedRooms.length} phòng`
              : seoSyncRooms.length > 0
                ? `Đã lưu hồ sơ & đồng bộ hoa hồng mặc định cho ${seoSyncRooms.length} phòng`
                : 'Đã lưu hồ sơ tòa nhà'
        );
        // If electricity rate changed on an existing building, re-sync auto electricity income docs
        if (
          !isNew &&
          existingBuilding &&
          Number(existingBuilding.defaultElecPrice) !== Number(clean.defaultElecPrice)
        ) {
          const affectedMonths = dataRef.current.invoices
            .filter((inv) => inv.buildingId === clean.id && /^\d{4}-\d{2}$/.test(inv.monthKey))
            .map((inv) => inv.monthKey);
          void syncBuildingElectricityIncomeDocs(clean, affectedMonths);
        }
        // If rentCycles / lease window / masterRent changed, re-sync non-overridden master_rent_auto docs
        if (!isNew && existingBuilding) {
          const prevCyclesSig = JSON.stringify(
            normalizeBuildingRentCycles(existingBuilding.rentCycles ?? []).map((c) => [
              c.startDate,
              c.endDate,
              c.rentAmount,
            ])
          );
          const nextCyclesSig = JSON.stringify(
            normalizeBuildingRentCycles(clean.rentCycles ?? []).map((c) => [
              c.startDate,
              c.endDate,
              c.rentAmount,
            ])
          );
          if (
            prevCyclesSig !== nextCyclesSig ||
            (existingBuilding.leaseStart || '') !== (clean.leaseStart || '') ||
            (existingBuilding.leaseEnd || '') !== (clean.leaseEnd || '') ||
            (existingBuilding.handoverDate || '') !== (clean.handoverDate || '') ||
            (existingBuilding.effectiveFromMonth || '') !== (clean.effectiveFromMonth || '') ||
            Number(existingBuilding.masterRent || 0) !== Number(clean.masterRent || 0)
          ) {
            const effFrom = getBuildingEffectiveFromMonth(clean);
            const curMk = buildCurrentMonthKey();
            const monthSet = new Set<string>();
            if (curMk >= effFrom && curMk >= DEFAULT_MIN_REPORT_MONTH) {
              const curStatus = getBuildingPeriodLockStatus(clean, curMk, false);
              if (!curStatus.isPeriodLocked) monthSet.add(curMk);
            }
            dataRef.current.expenses
              .filter((e) => e.buildingId === clean.id)
              .forEach((e) => {
                const mk = e.monthKey || (e.expenseDate || '').slice(0, 7);
                if (/^\d{4}-\d{2}$/.test(mk) && mk >= effFrom) monthSet.add(mk);
              });
            dataRef.current.invoices
              .filter(
                (inv) =>
                  inv.buildingId === clean.id &&
                  /^\d{4}-\d{2}$/.test(inv.monthKey) &&
                  inv.monthKey >= effFrom
              )
              .forEach((inv) => monthSet.add(inv.monthKey));
            dataRef.current.shareholderReports
              .filter(
                (r) =>
                  r.buildingId === clean.id &&
                  /^\d{4}-\d{2}$/.test(r.monthKey) &&
                  r.monthKey >= effFrom
              )
              .forEach((r) => monthSet.add(r.monthKey));
            if (monthSet.size > 0) {
              void syncBuildingMasterRentExpenseDocs(clean, Array.from(monthSet));
            }
          }
        }
      } catch (err) {
        endWrite(err);
      }
    },
    [
      beginWrite,
      endWrite,
      checkPayloadSize,
      showToast,
      syncBuildingElectricityIncomeDocs,
      syncBuildingMasterRentExpenseDocs,
    ]
  );

  const updateBuildingSeoCommission = useCallback(
    async (buildingId: string, seoCommission: string) => {
      const target = dataRef.current.buildings.find((b) => b.id === buildingId);
      if (!target) return;
      const prevCommission = (target.seoCommission || '').trim();
      const cleanCommission = clampStr(seoCommission.trim(), LIMITS.COMMISSION_MAX);

      const syncRooms = dataRef.current.rooms.filter((r) => {
        if (r.buildingId !== buildingId) return false;
        if (r.seoCommissionOverride === true) return false;
        if (r.seoCommissionOverride === false) return true;
        const rVal = (r.seoCommission || '').trim();
        return !rVal || rVal === prevCommission;
      });
      const syncRoomIds = new Set(syncRooms.map((r) => r.id));

      setData((prev) => ({
        ...prev,
        buildings: prev.buildings.map((b) =>
          b.id === buildingId ? { ...b, seoCommission: cleanCommission } : b
        ),
        rooms:
          syncRoomIds.size > 0
            ? prev.rooms.map((r) =>
                syncRoomIds.has(r.id)
                  ? { ...r, seoCommission: cleanCommission, seoCommissionOverride: false }
                  : r
              )
            : prev.rooms,
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.buildings, buildingId),
          stripUndefined({
            ...target,
            seoCommission: cleanCommission,
            _updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        if (syncRooms.length > 0) {
          const CHUNK_SIZE = 450;
          for (let i = 0; i < syncRooms.length; i += CHUNK_SIZE) {
            const batch = writeBatch(db);
            syncRooms.slice(i, i + CHUNK_SIZE).forEach((r) => {
              batch.set(
                doc(db, FIRESTORE_COLLECTIONS.rooms, r.id),
                {
                  seoCommission: cleanCommission,
                  seoCommissionOverride: false,
                  _updatedAt: serverTimestamp(),
                },
                { merge: true }
              );
            });
            await batch.commit();
          }
        }
        endWrite();
        showToast(
          syncRooms.length > 0
            ? `Đã lưu hoa hồng mặc định & đồng bộ cho ${syncRooms.length} phòng`
            : 'Đã cập nhật hoa hồng & thưởng nóng mặc định tòa nhà'
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [beginWrite, endWrite, showToast]
  );

  const saveBuildingFloors = useCallback(
    async (
      buildingId: string,
      floors: BuildingFloorConfig[],
      toastLabel?: string
    ) => {
      const target = data.buildings.find((b) => b.id === buildingId);
      if (!target) return;

      const cleanFloors = normalizeBuildingFloors(floors).slice(0, 50);
      const nextTotalFloors = Math.min(
        100,
        Math.max(1, cleanFloors.length || target.totalFloors || 1)
      );

      setData((prev) => ({
        ...prev,
        buildings: prev.buildings.map((b) =>
          b.id === buildingId
            ? { ...b, floors: cleanFloors, totalFloors: nextTotalFloors }
            : b
        ),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.buildings, buildingId),
          stripUndefined({
            ...target,
            floors: cleanFloors,
            totalFloors: nextTotalFloors,
            _updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        endWrite();
        showToast(toastLabel || 'Đã lưu danh sách tầng tòa nhà lên Cloud');
      } catch (err) {
        endWrite(err);
      }
    },
    [data.buildings, beginWrite, endWrite, showToast]
  );

  const deleteBuilding = useCallback(
    async (buildingId: string) => {
      const roomIdsToDelete = data.rooms
        .filter((r) => r.buildingId === buildingId)
        .map((r) => r.id);
      const expenseIdsToDelete = data.expenses
        .filter((e) => e.buildingId === buildingId)
        .map((e) => e.id);
      const invoiceIdsToDelete = data.invoices
        .filter((inv) => inv.buildingId === buildingId)
        .map((inv) => inv.id);
      const resIdsToDelete = data.residences
        .filter((r) => r.buildingId === buildingId)
        .map((r) => r.id);
      const assetIdsToDelete = data.assets
        .filter((a) => a.buildingId === buildingId)
        .map((a) => a.id);
      const historyIdsToDelete = data.roomHistories
        .filter((h) => h.buildingId === buildingId)
        .map((h) => h.id);
      const docIdsToDelete = data.documents
        .filter((d) => d.buildingId === buildingId)
        .map((d) => d.id);
      const reportIdsToDelete = data.shareholderReports
        .filter((r) => r.buildingId === buildingId)
        .map((r) => r.id);

      setData((prev) => ({
        ...prev,
        buildings: prev.buildings.filter((b) => b.id !== buildingId),
        rooms: prev.rooms.filter((r) => r.buildingId !== buildingId),
        expenses: prev.expenses.filter((e) => e.buildingId !== buildingId),
        invoices: prev.invoices.filter((inv) => inv.buildingId !== buildingId),
        residences: prev.residences.filter((r) => r.buildingId !== buildingId),
        assets: prev.assets.filter((a) => a.buildingId !== buildingId),
        roomHistories: prev.roomHistories.filter((h) => h.buildingId !== buildingId),
        documents: prev.documents.filter((d) => d.buildingId !== buildingId),
        shareholderReports: prev.shareholderReports.filter((r) => r.buildingId !== buildingId),
      }));

      beginWrite();
      try {
        const refs = [
          doc(db, FIRESTORE_COLLECTIONS.buildings, buildingId),
          ...roomIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.rooms, id)),
          ...expenseIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.expenses, id)),
          ...invoiceIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.invoices, id)),
          ...resIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.residents, id)),
          ...assetIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.assets, id)),
          ...historyIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.room_histories, id)),
          ...docIdsToDelete.map((id) => doc(db, FIRESTORE_COLLECTIONS.documents, id)),
          ...reportIdsToDelete.map((id) =>
            doc(db, FIRESTORE_COLLECTIONS.shareholder_reports, id)
          ),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          refs.slice(i, i + CHUNK_SIZE).forEach((r) => batch.delete(r));
          await batch.commit();
        }
        endWrite();
        showToast('Đã xóa tòa nhà và các phòng liên quan');
      } catch (err) {
        endWrite(err);
      }
    },
    [
      data.rooms,
      data.expenses,
      data.invoices,
      data.residences,
      data.assets,
      data.roomHistories,
      data.documents,
      data.shareholderReports,
      beginWrite,
      endWrite,
      showToast,
    ]
  );

  const loadArchivedBuildingDetails = useCallback(
    async (
      buildingId: string,
      force = false
    ): Promise<ArchivedBuildingDetails | null> => {
      if (!buildingId) return null;
      if (!force && archivedDetailsByBuildingId[buildingId]) {
        return archivedDetailsByBuildingId[buildingId];
      }

      setLoadingArchivedBuildingId(buildingId);
      try {
        const [roomsSnap, invoicesSnap, expensesSnap, reportsSnap, historiesSnap, maintSnap] =
          await Promise.all([
            getDocs(
              query(collection(db, FIRESTORE_COLLECTIONS.rooms), where('buildingId', '==', buildingId))
            ),
            getDocs(
              query(
                collection(db, FIRESTORE_COLLECTIONS.invoices),
                where('buildingId', '==', buildingId)
              )
            ),
            getDocs(
              query(
                collection(db, FIRESTORE_COLLECTIONS.expenses),
                where('buildingId', '==', buildingId)
              )
            ),
            getDocs(
              query(
                collection(db, FIRESTORE_COLLECTIONS.shareholder_reports),
                where('buildingId', '==', buildingId)
              )
            ),
            getDocs(
              query(
                collection(db, FIRESTORE_COLLECTIONS.room_histories),
                where('buildingId', '==', buildingId)
              )
            ),
            getDocs(
              query(
                collection(db, FIRESTORE_COLLECTIONS.maintenance_reports),
                where('buildingId', '==', buildingId)
              )
            ),
          ]);

        const sampleSeed = getInitialSampleData(DEFAULT_OWNER_ID);
        const sampleRoomsById = new Map(sampleSeed.rooms.map((r) => [r.id, r]));

        const details: ArchivedBuildingDetails = {
          buildingId,
          rooms: roomsSnap.docs.map((d) =>
            normalizeRoomRecord(
              { ...(d.data() as Partial<Room> & { id: string }), id: (d.data().id as string) || d.id },
              sampleRoomsById.get(d.id)
            )
          ),
          invoices: invoicesSnap.docs.map((d) => ({
            ...(d.data() as unknown as RoomInvoice),
            id: (d.data().id as string) || d.id,
          })),
          expenses: expensesSnap.docs.map((d) => ({
            ...(d.data() as unknown as Expense),
            id: (d.data().id as string) || d.id,
          })),
          shareholderReports: reportsSnap.docs.map((d) =>
            normalizeShareholderReportRecord({
              ...(d.data() as Partial<ShareholderMonthlyReport> & { id?: string }),
              id: (d.data().id as string) || d.id,
            })
          ),
          roomHistories: historiesSnap.docs.map((d) => ({
            ...(d.data() as unknown as RoomHistoryRecord),
            id: (d.data().id as string) || d.id,
          })),
          maintenanceReports: maintSnap.docs
            .map((d) => ({
              ...(d.data() as unknown as MaintenanceReport),
              id: (d.data().id as string) || d.id,
            }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
          loadedAt: new Date().toISOString(),
        };

        setArchivedDetailsByBuildingId((prev) => ({
          ...prev,
          [buildingId]: details,
        }));
        return details;
      } catch (err) {
        showToast(formatFirestoreErrorMessage(err));
        return null;
      } finally {
        setLoadingArchivedBuildingId((prev) => (prev === buildingId ? null : prev));
      }
    },
    [archivedDetailsByBuildingId, showToast]
  );

  const archiveBuilding = useCallback(
    async (
      buildingId: string,
      options: { endDate: string; note?: string }
    ): Promise<{ ok: boolean; deletedTenantAccountsCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        const msg = 'Chỉ Admin hoặc Super Admin mới có quyền kết thúc hợp đồng / trả nhà.';
        showToast(msg);
        return { ok: false, deletedTenantAccountsCount: 0, error: msg };
      }

      const targetBuilding = dataRef.current.buildings.find((b) => b.id === buildingId);
      if (!targetBuilding) {
        return { ok: false, deletedTenantAccountsCount: 0, error: 'Không tìm thấy tòa nhà.' };
      }
      if (isBuildingArchived(targetBuilding)) {
        return { ok: false, deletedTenantAccountsCount: 0, error: 'Tòa nhà này đã được lưu trữ.' };
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(options.endDate || '')
        ? options.endDate
        : todayStr;

      // Gather complete data for this building so lifetime totals are 100% accurate
      const bRoomsLocal = dataRef.current.rooms.filter((r) => r.buildingId === buildingId);
      const bInvoicesLocal = dataRef.current.invoices.filter((i) => i.buildingId === buildingId);
      const bExpensesLocal = dataRef.current.expenses.filter((e) => e.buildingId === buildingId);
      const bReportsLocal = dataRef.current.shareholderReports.filter(
        (r) => r.buildingId === buildingId
      );

      // Identify ONLY Người thuê accounts belonging to this building — strictly protect all internal & superadmin accounts
      const roomIdSet = new Set(bRoomsLocal.map((r) => r.id));
      const tenantAccountsToDelete = dataRef.current.accounts.filter((acc) => {
        if (isSuperAdminAccount(acc)) return false;
        if (acc.username.toLowerCase() === 'admin') return false;
        if (acc.role !== 'tenant' && !hasTenantAccountMarkers(acc)) return false;
        if (acc.role !== 'tenant') return false; // Extra safeguard: never delete non-tenant roles
        if (acc.linkedBuildingId === buildingId) return true;
        if (acc.linkedRoomId && roomIdSet.has(acc.linkedRoomId)) return true;
        if (
          acc.buildingScope === 'specific' &&
          acc.allowedBuildingIds.length === 1 &&
          acc.allowedBuildingIds[0] === buildingId
        ) {
          return true;
        }
        return false;
      });
      const tenantAccountIdsToDelete = new Set(tenantAccountsToDelete.map((a) => a.id));

      const rawSummary = computeBuildingArchivedSummary({
        building: targetBuilding,
        rooms: bRoomsLocal,
        invoices: bInvoicesLocal,
        expenses: bExpensesLocal,
        shareholderReports: bReportsLocal,
        endDate,
        archivedBy: activeAccount.fullName || activeAccount.username,
        deletedTenantAccountsCount: tenantAccountsToDelete.length,
        note: options.note,
      });

      const updatedBuilding: Building = stripUndefined({
        ...targetBuilding,
        leaseEnd: endDate,
        status: 'archived',
        archivedSummary: rawSummary,
      });

      if (!checkPayloadSize(updatedBuilding)) {
        // Fallback: drop monthlyBreakdown if doc is extraordinarily close to 1MB limit
        updatedBuilding.archivedSummary = stripUndefined({
          ...rawSummary,
          monthlyBreakdown: undefined,
        });
        if (!checkPayloadSize(updatedBuilding)) {
          return {
            ok: false,
            deletedTenantAccountsCount: 0,
            error: 'Dữ liệu tòa nhà vượt quá giới hạn 1MB của Cloud Firestore.',
          };
        }
      }

      beginWrite();
      try {
        // 1. Update building doc to archived with compact summary
        const buildingPayload = stripUndefined({ ...updatedBuilding });
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.buildings, buildingId),
          {
            ...buildingPayload,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        // 2. Delete ONLY Người thuê login accounts of this building (history text snapshots stay intact!)
        if (tenantAccountsToDelete.length > 0) {
          const CHUNK_SIZE = 400;
          for (let i = 0; i < tenantAccountsToDelete.length; i += CHUNK_SIZE) {
            const batch = writeBatch(db);
            tenantAccountsToDelete.slice(i, i + CHUNK_SIZE).forEach((acc) => {
              batch.delete(doc(db, FIRESTORE_COLLECTIONS.users, acc.id));
            });
            await batch.commit();
          }
        }

        // Update local state immediately
        setData((prev) => ({
          ...prev,
          buildings: prev.buildings.map((b) => (b.id === buildingId ? updatedBuilding : b)),
          accounts: prev.accounts.filter((a) => !tenantAccountIdsToDelete.has(a.id)),
          rooms: prev.rooms.filter((r) => r.buildingId !== buildingId),
          expenses: prev.expenses.filter((e) => e.buildingId !== buildingId),
          invoices: prev.invoices.filter((inv) => inv.buildingId !== buildingId),
          residences: prev.residences.filter((res) => res.buildingId !== buildingId),
          assets: prev.assets.filter((a) => a.buildingId !== buildingId),
          roomHistories: prev.roomHistories.filter((h) => h.buildingId !== buildingId),
          shareholderReports: prev.shareholderReports.filter((r) => r.buildingId !== buildingId),
          maintenanceReports: prev.maintenanceReports.filter((m) => m.buildingId !== buildingId),
        }));

        endWrite();
        const extraMsg =
          tenantAccountsToDelete.length > 0
            ? ` · Đã xóa ${tenantAccountsToDelete.length} TK người thuê`
            : '';
        showToast(`Đã kết thúc HĐ & lưu trữ "${targetBuilding.name}"${extraMsg}`);
        return {
          ok: true,
          deletedTenantAccountsCount: tenantAccountsToDelete.length,
        };
      } catch (err) {
        endWrite(err);
        const msg = formatFirestoreErrorMessage(err);
        return { ok: false, deletedTenantAccountsCount: 0, error: msg };
      }
    },
    [activeAccount, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const saveRoom = useCallback(
    async (
      room: Room,
      isNew: boolean,
      options?: {
        residencesToUpsert?: ResidenceRecord[];
        residenceIdsToDelete?: string[];
        skipAutoResidenceSync?: boolean;
      }
    ): Promise<boolean> => {
      const previousRoom = !isNew
        ? dataRef.current.rooms.find((r) => r.id === room.id)
        : undefined;
      const inputTenantName = clampStr((room.tenantName || '').trim(), LIMITS.NAME_MAX);
      const inputTenantPhone = clampStr((room.tenantPhone || '').trim(), LIMITS.PHONE_MAX);

      let cleanMembers: RoomMember[] = (room.members || [])
        .slice(0, 20)
        .map((m, idx) => sanitizeRoomMember(m, `mem_${room.id}_${idx + 1}`))
        .filter((m) => m.fullName.length > 0);

      const membersUntouchedRef =
        room.members === undefined || room.members === previousRoom?.members;
      const explicitVacantReset = Boolean(
        room.status === 'vacant' &&
          previousRoom &&
          previousRoom.status !== 'vacant' &&
          !inputTenantName &&
          membersUntouchedRef
      );
      if (explicitVacantReset) {
        cleanMembers = [];
      }

      const hasOccupantNow = cleanMembers.length > 0 || Boolean(inputTenantName);
      const hadOccupantBefore = Boolean(
        previousRoom &&
          (previousRoom.tenantName.trim() ||
            (previousRoom.members || []).some((m) => (m.fullName || '').trim().length > 0))
      );

      let resolvedStatus: Room['status'] = room.status;
      if (hasOccupantNow && resolvedStatus === 'vacant') {
        resolvedStatus = 'occupied';
      } else if (
        !hasOccupantNow &&
        hadOccupantBefore &&
        (resolvedStatus === 'occupied' || resolvedStatus === 'expiring')
      ) {
        resolvedStatus = 'vacant';
      }

      if (
        cleanMembers.length === 0 &&
        (resolvedStatus === 'occupied' || resolvedStatus === 'expiring') &&
        inputTenantName
      ) {
        cleanMembers = [
          {
            id: `mem_${room.id}_1`,
            fullName: inputTenantName,
            phone: inputTenantPhone,
            vehicleType: (Number(room.parkingFee) || 0) > 0 ? 'Xe máy' : 'Không có xe',
            licensePlate: '',
            isRepresentative: true,
          },
        ];
      } else if (cleanMembers.length > 0 && !cleanMembers.some((m) => m.isRepresentative)) {
        cleanMembers[0] = { ...cleanMembers[0], isRepresentative: true };
      }

      const repMember =
        cleanMembers.find((m) => m.isRepresentative) || cleanMembers[0] || null;

      const cleanOccupants =
        cleanMembers.length > 0
          ? cleanMembers.length
          : resolvedStatus === 'vacant' || resolvedStatus === 'maintenance'
            ? 0
            : Math.min(20, Math.max(1, Number(room.occupants) || 1));

      const cleanVehicles =
        cleanMembers.length > 0
          ? countRoomVehicles(cleanMembers)
          : resolvedStatus === 'vacant'
            ? 0
            : Math.min(20, Math.max(0, Number(room.vehicleCount) || 0));

      const cleanPaymentStatus: RoomPaymentStatus =
        room.paymentStatus === 'paid' ||
        room.paymentStatus === 'upcoming' ||
        room.paymentStatus === 'debt'
          ? room.paymentStatus
          : room.isPaidThisMonth
            ? 'paid'
            : 'upcoming';
      const isPaid = cleanPaymentStatus === 'paid';
      const targetBuilding = data.buildings.find((b) => b.id === room.buildingId);
      const provisionalRoom: Room = {
        ...room,
        status: resolvedStatus,
        occupants: cleanOccupants,
        vehicleCount: cleanVehicles,
      };
      const cleanPaidAmount = isPaid
        ? Math.max(
            0,
            Number(room.paidAmount) > 0
              ? Number(room.paidAmount)
              : calculateRoomMonthlyTotal(provisionalRoom, targetBuilding).total
          )
        : 0;
      const cleanWaterBillingMode: RoomWaterBillingMode = normalizeRoomWaterBillingMode(
        room.waterBillingType ?? room.waterBillingMode
      );
      const cleanCustomWaterPrice =
        cleanWaterBillingMode !== 'building_default' &&
        room.customWaterPrice !== undefined &&
        room.customWaterPrice !== null &&
        !Number.isNaN(Number(room.customWaterPrice))
          ? Math.max(0, Number(room.customWaterPrice) || 0)
          : undefined;
      const cleanElecCostOverride =
        room.elecCostOverride !== undefined &&
        room.elecCostOverride !== null &&
        !Number.isNaN(Number(room.elecCostOverride))
          ? Math.max(0, Number(room.elecCostOverride) || 0)
          : undefined;

      const cleanFloor =
        room.floor !== undefined &&
        room.floor !== null &&
        String(room.floor).trim() !== '' &&
        !Number.isNaN(Number(room.floor))
          ? Math.max(0, Math.round(Number(room.floor)))
          : 1;
      const rawSortOrder =
        room.sortOrder !== undefined && !Number.isNaN(Number(room.sortOrder))
          ? Math.max(0, Math.round(Number(room.sortOrder)))
          : previousRoom && previousRoom.floor === cleanFloor
            ? previousRoom.sortOrder
            : undefined;

      const rawSeoImages = Array.isArray(room.seoImages)
        ? room.seoImages
        : previousRoom?.seoImages || [];
      const seenImg = new Set<string>();
      const cleanSeoImages: string[] = [];
      const pushRoomImg = (raw?: string) => {
        const cleanU = clampStr((raw || '').trim(), LIMITS.URL_MAX);
        if (!cleanU || seenImg.has(cleanU)) return;
        seenImg.add(cleanU);
        cleanSeoImages.push(cleanU);
      };
      pushRoomImg(room.imageUrl);
      rawSeoImages.forEach((u) => pushRoomImg(u));
      const finalSeoImages = cleanSeoImages.slice(0, 10);
      const primaryImageUrl = clampStr(
        (room.imageUrl || finalSeoImages[0] || '').trim(),
        LIMITS.URL_MAX
      );

      const cleanSeoCommission = clampStr(
        (room.seoCommission ?? previousRoom?.seoCommission ?? '').trim(),
        LIMITS.COMMISSION_MAX
      );
      const becameVacant = Boolean(
        resolvedStatus === 'vacant' && previousRoom && previousRoom.status !== 'vacant'
      );
      const nextSeoEnabled =
        resolvedStatus !== 'vacant'
          ? false
          : becameVacant && room.seoEnabled === undefined
            ? true
            : room.seoEnabled !== undefined
              ? Boolean(room.seoEnabled)
              : previousRoom?.seoEnabled ?? true;

      const cleanContractEnd = clampStr((room.contractEnd || '').trim(), LIMITS.DATE_MAX);
      const nextTenantNameClean = clampStr(
        (inputTenantName || repMember?.fullName || '').trim(),
        LIMITS.NAME_MAX
      );
      const nextTenantPhoneClean = clampStr(
        (inputTenantPhone || repMember?.phone || '').trim(),
        LIMITS.PHONE_MAX
      );
      const replacedTenantEarly = Boolean(
        previousRoom?.tenantName?.trim() &&
          nextTenantNameClean &&
          nextTenantNameClean.toLowerCase() !== previousRoom.tenantName.trim().toLowerCase()
      );
      const nextContractDays = cleanContractEnd ? getDaysUntil(cleanContractEnd) : null;
      const inRenewalWindow30 =
        nextContractDays !== null && nextContractDays >= 0 && nextContractDays <= 30;
      const extendedBeyond30 = Boolean(
        nextContractDays !== null &&
          nextContractDays > 30 &&
          cleanContractEnd !== (previousRoom?.contractEnd || '')
      );
      const nextRenewalConfirmed =
        (resolvedStatus === 'vacant' && !inRenewalWindow30) ||
        replacedTenantEarly ||
        extendedBeyond30
          ? false
          : room.renewalConfirmed !== undefined
            ? Boolean(room.renewalConfirmed)
            : Boolean(previousRoom?.renewalConfirmed ?? false);
      const nextNewTenantDeposited =
        (resolvedStatus === 'vacant' && !inRenewalWindow30) || replacedTenantEarly
          ? false
          : room.newTenantDeposited !== undefined
            ? Boolean(room.newTenantDeposited)
            : Boolean(previousRoom?.newTenantDeposited ?? false);

      const prevSeoAvailable = previousRoom
        ? getRoomSeoAvailability(previousRoom).available
        : false;
      const nextSeoAvailable = getRoomSeoAvailability({
        status: resolvedStatus,
        seoEnabled: nextSeoEnabled,
        contractEnd: cleanContractEnd,
        renewalConfirmed: nextRenewalConfirmed,
        newTenantDeposited: nextNewTenantDeposited,
      }).available;

      const seoContentChanged =
        isNew ||
        becameVacant ||
        prevSeoAvailable !== nextSeoAvailable ||
        previousRoom?.seoEnabled !== nextSeoEnabled ||
        previousRoom?.rentPrice !== Math.max(0, Number(room.rentPrice) || 0) ||
        (previousRoom?.seoCommission || '') !== cleanSeoCommission ||
        (previousRoom?.description || '') !== clampStr((room.description || '').trim(), LIMITS.DESC_MAX) ||
        (previousRoom?.imageUrl || '') !== primaryImageUrl ||
        JSON.stringify(previousRoom?.seoImages || []) !== JSON.stringify(finalSeoImages);

      const nextSeoUpdatedAt =
        nextSeoAvailable && (!prevSeoAvailable || seoContentChanged)
          ? new Date().toISOString()
          : (room.seoUpdatedAt || previousRoom?.seoUpdatedAt || '');

      const cleanPromoStart = clampStr((room.promoStartDate || '').trim(), LIMITS.DATE_MAX);
      const cleanPromoEnd = clampStr((room.promoEndDate || '').trim(), LIMITS.DATE_MAX);
      const rawPromoAmount = Math.max(0, Math.round(Number(room.promoRentAmount) || 0));
      const hasValidPromo =
        rawPromoAmount > 0 &&
        (Boolean(cleanPromoStart) || Boolean(cleanPromoEnd)) &&
        (!cleanPromoStart || !cleanPromoEnd || cleanPromoStart <= cleanPromoEnd);
      const cleanDepositManual =
        typeof room.depositManual === 'boolean'
          ? room.depositManual
          : previousRoom?.depositManual;

      const cleanDraft: Room = {
        ...room,
        status: resolvedStatus,
        ownerId: room.ownerId || DEFAULT_OWNER_ID,
        code: clampStr(room.code.trim(), LIMITS.CODE_MAX),
        floor: cleanFloor,
        sortOrder: rawSortOrder,
        area: Math.max(1, Number(room.area) || 1),
        occupants: cleanOccupants,
        waterQuota:
          previousRoom && cleanOccupants !== previousRoom.occupants
            ? cleanOccupants
            : room.waterQuota !== undefined
              ? Math.max(0, Math.round(Number(room.waterQuota) || 0))
              : cleanOccupants,
        vehicleCount: cleanVehicles,
        rentPrice: Math.max(0, Number(room.rentPrice) || 0),
        promoStartDate: hasValidPromo ? cleanPromoStart || undefined : undefined,
        promoEndDate: hasValidPromo ? cleanPromoEnd || undefined : undefined,
        promoRentAmount: hasValidPromo ? rawPromoAmount : undefined,
        billingDay: normalizeBillingDay(
          room.billingDay ??
            previousRoom?.billingDay ??
            dataRef.current.buildings.find((b) => b.id === room.buildingId)?.defaultBillingDay ??
            5
        ),
        depositAmount: Math.max(
          0,
          Number(room.depositAmount ?? previousRoom?.depositAmount ?? 0) || 0
        ),
        depositManual: cleanDepositManual,
        tenantName: nextTenantNameClean,
        tenantPhone: nextTenantPhoneClean,
        contractStart: clampStr((room.contractStart || '').trim(), LIMITS.DATE_MAX),
        contractEnd: cleanContractEnd,
        residenceExpiry: clampStr((room.residenceExpiry || '').trim(), LIMITS.DATE_MAX),
        paymentStatus: cleanPaymentStatus,
        members: cleanMembers,
        imageUrl: primaryImageUrl,
        description: clampStr((room.description || '').trim(), LIMITS.DESC_MAX),
        elecOld: Math.max(0, Number(room.elecOld) || 0),
        elecNew: Math.max(0, Number(room.elecNew) || 0),
        elecCostOverride: cleanElecCostOverride,
        waterOld: Math.max(0, Number(room.waterOld) || 0),
        waterNew: Math.max(0, Number(room.waterNew) || 0),
        waterBillingMode: cleanWaterBillingMode,
        waterBillingType: cleanWaterBillingMode,
        customWaterPrice: cleanCustomWaterPrice,
        serviceFee: Math.max(0, Number(room.serviceFee) || 0),
        parkingFee: Math.max(0, Number(room.parkingFee) || 0),
        isPaidThisMonth: isPaid,
        paidAmount: cleanPaidAmount,
        seoEnabled: nextSeoEnabled,
        seoCommission: cleanSeoCommission,
        seoCommissionOverride:
          typeof room.seoCommissionOverride === 'boolean'
            ? room.seoCommissionOverride
            : previousRoom?.seoCommissionOverride,
        seoImages: finalSeoImages,
        seoUpdatedAt: nextSeoUpdatedAt,
        renewalConfirmed: nextRenewalConfirmed,
        newTenantDeposited: nextNewTenantDeposited,
      };
      if (rawSortOrder === undefined) {
        delete cleanDraft.sortOrder;
      }
      if (!hasValidPromo) {
        delete cleanDraft.promoStartDate;
        delete cleanDraft.promoEndDate;
        delete cleanDraft.promoRentAmount;
      }
      if (cleanDepositManual === undefined) {
        delete cleanDraft.depositManual;
      }
      if (cleanCustomWaterPrice === undefined) {
        delete cleanDraft.customWaterPrice;
      }
      if (cleanElecCostOverride === undefined) {
        delete cleanDraft.elecCostOverride;
      }
      const clean: Room = stripUndefined(cleanDraft);

      if (!checkPayloadSize(clean)) {
        return false;
      }

      // Auto-record outgoing tenant when replaced by another tenant or cleared to vacant
      let tenantHistoryEntry: RoomHistoryRecord | null = null;
      if (previousRoom && previousRoom.tenantName.trim()) {
        const prevName = previousRoom.tenantName.trim();
        const nextName = clean.tenantName.trim();
        const replacedTenant = Boolean(nextName) && nextName.toLowerCase() !== prevName.toLowerCase();
        const clearedTenant = !nextName && clean.status === 'vacant';
        if (replacedTenant || clearedTenant) {
          const todayStr = new Date().toISOString().slice(0, 10);
          tenantHistoryEntry = stripUndefined({
            id: createSafeId('hist'),
            ownerId: clean.ownerId,
            buildingId: clean.buildingId,
            roomId: clean.id,
            roomCode: clean.code,
            type: 'tenant' as const,
            occurredAt: todayStr,
            createdAt: new Date().toISOString(),
            tenantName: prevName,
            tenantPhone: previousRoom.tenantPhone || '',
            memberCount:
              previousRoom.members && previousRoom.members.length > 0
                ? previousRoom.members.length
                : Math.max(1, previousRoom.occupants || 1),
            contractStart: previousRoom.contractStart || '',
            contractEnd: previousRoom.contractEnd || '',
            moveOutDate: todayStr,
            depositAmount: Math.max(0, Number(previousRoom.depositAmount) || 0),
            handoverNote: replacedTenant
              ? `Chuyển giao sang khách mới (${nextName}).`
              : 'Khách trả phòng (cập nhật trạng thái Trống).',
          });
        }
      }

      let upsertedResidences: ResidenceRecord[] = [];
      let deletedResidenceIds: string[] = [];

      if (options?.skipAutoResidenceSync) {
        const deleteSet = new Set(
          (options.residenceIdsToDelete || [])
            .map((id) => String(id || '').trim())
            .filter(Boolean)
        );
        const seenUpsert = new Set<string>();
        for (const rawRes of options.residencesToUpsert || []) {
          const normalized = normalizeResidenceRecord({
            ...rawRes,
            id: rawRes.id || createSafeId('res'),
            ownerId: rawRes.ownerId || clean.ownerId || DEFAULT_OWNER_ID,
            buildingId: clean.buildingId,
            roomId: clean.id,
            roomCode: clean.code,
          });
          if (!normalized.id || seenUpsert.has(normalized.id)) continue;
          if (!checkPayloadSize(normalized)) {
            return false;
          }
          seenUpsert.add(normalized.id);
          deleteSet.delete(normalized.id);
          upsertedResidences.push(normalized);
        }
        deletedResidenceIds = Array.from(deleteSet);
      } else {
        const synced = computeResidenceSyncFromRoom({
          previousRoom,
          nextRoom: clean,
          residences: dataRef.current.residences,
        });
        upsertedResidences = synced.updatedResidences;
        deletedResidenceIds = synced.deletedResidenceIds;
      }

      const upsertedResMap = new Map(upsertedResidences.map((r) => [r.id, r]));
      const deletedResSet = new Set(deletedResidenceIds);
      const hasResidenceSync = upsertedResidences.length > 0 || deletedResidenceIds.length > 0;

      // Auto-create / sync / clean up tenant login accounts linked to room members
      const prevMemberIds = new Set(
        (previousRoom?.members || []).map((m) => (m.id || '').trim()).filter(Boolean)
      );
      const nextMemberIds = new Set(clean.members.map((m) => (m.id || '').trim()).filter(Boolean));
      const existingAccounts = dataRef.current.accounts;
      const usedUsernames = new Set(
        existingAccounts.map((a) => (a.username || '').trim().toLowerCase()).filter(Boolean)
      );

      const createdTenantAccounts: StaffAccount[] = [];
      const updatedTenantAccounts: StaffAccount[] = [];
      const deletedTenantAccountIds: string[] = [];

      const todayIso = new Date().toISOString().slice(0, 10);

      const tenantAccountsPool = existingAccounts.filter(
        (a) =>
          !isSuperAdminAccount(a) &&
          a.username.toLowerCase() !== 'admin' &&
          (a.role === 'tenant' || hasTenantAccountMarkers(a))
      );
      const claimedTenantAccIds = new Set<string>();
      // Strict rule: 1 room = 1 Người thuê account linked by buildingId + roomId
      const existingRoomTenantAccounts = tenantAccountsPool.filter(
        (acc) => acc.linkedRoomId === clean.id
      );

      if (clean.status === 'vacant' && !clean.tenantName && clean.members.length === 0) {
        existingRoomTenantAccounts.forEach((acc) => {
          deletedTenantAccountIds.push(acc.id);
        });
        if (previousRoom && prevMemberIds.size > 0) {
          existingAccounts.forEach((acc) => {
            if (
              acc.role === 'tenant' &&
              !isSuperAdminAccount(acc) &&
              acc.linkedMemberId &&
              prevMemberIds.has(acc.linkedMemberId) &&
              !deletedTenantAccountIds.includes(acc.id)
            ) {
              deletedTenantAccountIds.push(acc.id);
            }
          });
        }
      } else if (repMember && repMember.fullName.trim()) {
        const repId = (repMember.id || `mem_${clean.id}_1`).trim();
        const repName = clampStr(repMember.fullName.trim(), LIMITS.NAME_MAX);
        const repPhone = clampStr((repMember.phone || clean.tenantPhone || '').trim(), LIMITS.PHONE_MAX);

        // Pick existing primary tenant account for this room (preferring exact room link)
        const primaryAcc =
          existingRoomTenantAccounts.find((acc) => acc.linkedMemberId === repId) ||
          existingRoomTenantAccounts[0] ||
          findMatchingTenantAccount(
            tenantAccountsPool,
            {
              memberId: repId,
              fullName: repName,
              phone: repPhone,
              roomId: clean.id,
              roomCode: clean.code,
              buildingId: clean.buildingId,
              isSoleRoomCandidate: true,
            },
            claimedTenantAccIds
          );

        const syncedNote = clampStr(
          `TK khách thuê phòng ${clean.code}${
            clean.contractEnd ? ` · HĐ đến ${clean.contractEnd}` : ''
          }`,
          LIMITS.NOTE_MAX
        );

        const syncedRoomMeta = {
          linkedBuildingId: clean.buildingId,
          linkedRoomId: clean.id,
          linkedMemberId: repId,
          linkedRoomCode: clean.code,
          linkedRentPrice: Math.max(0, Math.round(clean.rentPrice || 0)),
          linkedDepositAmount: Math.max(0, Math.round(clean.depositAmount || 0)),
          linkedPromoRentAmount: clean.promoRentAmount,
          linkedPromoStartDate: clean.promoStartDate,
          linkedPromoEndDate: clean.promoEndDate,
          linkedContractStart: clean.contractStart || '',
          linkedContractEnd: clean.contractEnd || '',
          linkedRoomStatus: clean.status,
          linkedBillingDay: normalizeBillingDay(clean.billingDay),
        };

        if (primaryAcc) {
          claimedTenantAccIds.add(primaryAcc.id);
          const nextAcc: StaffAccount = stripUndefined({
            ...primaryAcc,
            role: 'tenant',
            roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
            isSuperAdmin: false,
            seoTeamId: undefined,
            status: 'active',
            active: true,
            fullName: repName,
            phone: repPhone || primaryAcc.phone,
            buildingScope: 'specific',
            allowedBuildingIds: clean.buildingId ? [clean.buildingId] : [],
            ...syncedRoomMeta,
            note: syncedNote,
            permissions: getDefaultPermissionsForRole('tenant'),
          });
          if (!clean.promoRentAmount) {
            delete nextAcc.linkedPromoRentAmount;
            delete nextAcc.linkedPromoStartDate;
            delete nextAcc.linkedPromoEndDate;
          }
          const needsUpdate =
            primaryAcc.role !== 'tenant' ||
            primaryAcc.status !== 'active' ||
            primaryAcc.fullName !== nextAcc.fullName ||
            primaryAcc.phone !== nextAcc.phone ||
            primaryAcc.linkedBuildingId !== nextAcc.linkedBuildingId ||
            primaryAcc.linkedRoomId !== nextAcc.linkedRoomId ||
            primaryAcc.linkedMemberId !== nextAcc.linkedMemberId ||
            primaryAcc.linkedRoomCode !== nextAcc.linkedRoomCode ||
            primaryAcc.linkedRentPrice !== nextAcc.linkedRentPrice ||
            primaryAcc.linkedDepositAmount !== nextAcc.linkedDepositAmount ||
            primaryAcc.linkedPromoRentAmount !== nextAcc.linkedPromoRentAmount ||
            primaryAcc.linkedPromoStartDate !== nextAcc.linkedPromoStartDate ||
            primaryAcc.linkedPromoEndDate !== nextAcc.linkedPromoEndDate ||
            primaryAcc.linkedContractStart !== nextAcc.linkedContractStart ||
            primaryAcc.linkedContractEnd !== nextAcc.linkedContractEnd ||
            primaryAcc.linkedRoomStatus !== nextAcc.linkedRoomStatus ||
            primaryAcc.linkedBillingDay !== nextAcc.linkedBillingDay ||
            primaryAcc.note !== nextAcc.note;

          if (needsUpdate) {
            updatedTenantAccounts.push(nextAcc);
          }

          // Remove any extra duplicate tenant accounts linked to this same room
          existingRoomTenantAccounts.forEach((acc) => {
            if (acc.id !== primaryAcc.id && !deletedTenantAccountIds.includes(acc.id)) {
              deletedTenantAccountIds.push(acc.id);
            }
          });
        } else {
          // Only create a new tenant account if we have an occupant on a new room or newly added tenant
          const hadAnyTenantBefore = Boolean(previousRoom && prevMemberIds.size > 0);
          if (isNew || !hadAnyTenantBefore || !prevMemberIds.has(repId)) {
            const username = generateUniqueTenantUsername(
              repName,
              clean.code,
              usedUsernames,
              repPhone
            );
            usedUsernames.add(username);

            const newTenantAcc: StaffAccount = stripUndefined({
              id: `acc_ten_${repId}`,
              ownerId: clean.ownerId || DEFAULT_OWNER_ID,
              fullName: repName,
              username,
              email: '',
              phone: repPhone,
              avatarUrl: '',
              password: TENANT_DEFAULT_PASSWORD,
              accessCode: TENANT_DEFAULT_PASSWORD,
              role: 'tenant',
              roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
              isSuperAdmin: false,
              status: 'active',
              active: true,
              buildingScope: 'specific',
              allowedBuildingIds: clean.buildingId ? [clean.buildingId] : [],
              ...syncedRoomMeta,
              permissions: getDefaultPermissionsForRole('tenant'),
              note: syncedNote,
              createdAt: todayIso,
              createdBy: activeAccountId || undefined,
            });
            tenantAccountsPool.push(newTenantAcc);
            claimedTenantAccIds.add(newTenantAcc.id);
            createdTenantAccounts.push(newTenantAcc);
          }
        }
      }

      const deletedTenantAccSet = new Set(deletedTenantAccountIds);
      const updatedTenantAccMap = new Map(updatedTenantAccounts.map((a) => [a.id, a]));
      const hasTenantAccSync =
        createdTenantAccounts.length > 0 ||
        updatedTenantAccounts.length > 0 ||
        deletedTenantAccountIds.length > 0;

      setData((prev) => {
        const nextResidences = hasResidenceSync
          ? (() => {
              const existingIds = new Set<string>();
              const updatedExisting = prev.residences
                .filter((res) => !deletedResSet.has(res.id))
                .map((res) => {
                  existingIds.add(res.id);
                  return upsertedResMap.get(res.id) ?? res;
                });
              const newlyAdded = upsertedResidences.filter((res) => !existingIds.has(res.id));
              return newlyAdded.length > 0 ? [...newlyAdded, ...updatedExisting] : updatedExisting;
            })()
          : prev.residences;

        const nextAccounts = hasTenantAccSync
          ? (() => {
              const existingIds = new Set<string>();
              const updatedExisting = prev.accounts
                .filter((acc) => !deletedTenantAccSet.has(acc.id))
                .map((acc) => {
                  existingIds.add(acc.id);
                  return updatedTenantAccMap.get(acc.id) ?? acc;
                });
              const newlyAdded = createdTenantAccounts.filter((acc) => !existingIds.has(acc.id));
              return newlyAdded.length > 0 ? [...newlyAdded, ...updatedExisting] : updatedExisting;
            })()
          : prev.accounts;

        const nextState: WorkspaceData = {
          ...prev,
          rooms: isNew
            ? [...prev.rooms, clean]
            : prev.rooms.map((r) => (r.id === clean.id ? clean : r)),
          residences: nextResidences,
          accounts: nextAccounts,
          roomHistories: tenantHistoryEntry
            ? [tenantHistoryEntry, ...prev.roomHistories]
            : prev.roomHistories,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.rooms, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          }
        );
        upsertedResidences.forEach((res) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.residents, res.id),
            stripUndefined({
              ...res,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        });
        deletedResidenceIds.forEach((resId) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.residents, resId));
        });
        createdTenantAccounts.forEach((acc) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.users, acc.id),
            stripUndefined({
              ...acc,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        });
        updatedTenantAccounts.forEach((acc) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.users, acc.id),
            {
              role: 'tenant',
              roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
              isSuperAdmin: false,
              status: 'active',
              active: true,
              fullName: acc.fullName,
              phone: acc.phone,
              buildingScope: acc.buildingScope,
              allowedBuildingIds: acc.allowedBuildingIds,
              linkedBuildingId: acc.linkedBuildingId,
              linkedRoomId: acc.linkedRoomId,
              linkedMemberId: acc.linkedMemberId ?? deleteField(),
              linkedRoomCode: acc.linkedRoomCode ?? deleteField(),
              linkedRentPrice: acc.linkedRentPrice ?? 0,
              linkedDepositAmount: acc.linkedDepositAmount ?? 0,
              linkedPromoRentAmount: acc.linkedPromoRentAmount ?? deleteField(),
              linkedPromoStartDate: acc.linkedPromoStartDate ?? deleteField(),
              linkedPromoEndDate: acc.linkedPromoEndDate ?? deleteField(),
              linkedContractStart: acc.linkedContractStart ?? '',
              linkedContractEnd: acc.linkedContractEnd ?? '',
              linkedRoomStatus: acc.linkedRoomStatus ?? 'occupied',
              linkedBillingDay: normalizeBillingDay(acc.linkedBillingDay ?? clean.billingDay),
              note: acc.note || '',
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });
        deletedTenantAccountIds.forEach((accId) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.users, accId));
        });
        if (tenantHistoryEntry) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.room_histories, tenantHistoryEntry.id),
            {
              ...tenantHistoryEntry,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();
        if (createdTenantAccounts.length === 1) {
          showToast(
            `Đã lưu phòng ${clean.code} & tạo TK khách: ${createdTenantAccounts[0].username} (MK: ${TENANT_DEFAULT_PASSWORD})`
          );
        } else if (createdTenantAccounts.length > 1) {
          const listLabel = createdTenantAccounts.map((a) => a.username).join(', ');
          showToast(
            `Đã lưu phòng ${clean.code} & tạo ${createdTenantAccounts.length} TK khách: ${listLabel} (MK: ${TENANT_DEFAULT_PASSWORD})`
          );
        } else {
          showToast(
            isNew
              ? `Đã thêm phòng ${clean.code}`
              : hasResidenceSync
                ? `Đã lưu phòng ${clean.code} & đồng bộ hồ sơ tạm trú`
                : `Đã lưu thông tin ${clean.code}`
          );
        }
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [data.buildings, activeAccountId, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const updateRoomStatus = useCallback(
    async (roomId: string, status: Room['status']) => {
      const targetRoom = data.rooms.find((r) => r.id === roomId);
      const nextSeoEnabled = status === 'vacant';
      const nextRenewalConfirmed = status === 'vacant' ? false : Boolean(targetRoom?.renewalConfirmed);
      const nextNewTenantDeposited = status === 'vacant' ? false : Boolean(targetRoom?.newTenantDeposited);
      const nextSeoUpdatedAt =
        status === 'vacant' ? new Date().toISOString() : targetRoom?.seoUpdatedAt || '';

      const vacantResetPatch: Partial<Room> =
        status === 'vacant'
          ? {
              tenantName: '',
              tenantPhone: '',
              members: [],
              occupants: 0,
              vehicleCount: 0,
              parkingFee: 0,
            }
          : {};

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                ...vacantResetPatch,
                status,
                seoEnabled: nextSeoEnabled,
                seoUpdatedAt: nextSeoUpdatedAt,
                renewalConfirmed: nextRenewalConfirmed,
                newTenantDeposited: nextNewTenantDeposited,
              }
            : r
        ),
      }));

      beginWrite();
      try {
        if (targetRoom) {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
            stripUndefined({
              ...targetRoom,
              ...vacantResetPatch,
              status,
              seoEnabled: nextSeoEnabled,
              seoUpdatedAt: nextSeoUpdatedAt,
              renewalConfirmed: nextRenewalConfirmed,
              newTenantDeposited: nextNewTenantDeposited,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await updateDoc(doc(db, FIRESTORE_COLLECTIONS.rooms, roomId), {
            ...vacantResetPatch,
            status,
            seoEnabled: nextSeoEnabled,
            seoUpdatedAt: nextSeoUpdatedAt,
            renewalConfirmed: nextRenewalConfirmed,
            newTenantDeposited: nextNewTenantDeposited,
            _updatedAt: serverTimestamp(),
          });
        }
        endWrite();
        showToast(
          status === 'vacant'
            ? 'Đã chuyển Trống & tự động mở lên Thông tin SEO'
            : 'Đã cập nhật trạng thái & áp dụng quy tắc SEO 2 mốc'
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, beginWrite, endWrite, showToast]
  );

  const quickToggleRoomSeo = useCallback(
    async (roomId: string, seoEnabled: boolean, seoCommission?: string) => {
      const targetRoom = data.rooms.find((r) => r.id === roomId);
      if (!targetRoom) return;
      const effectiveEnabled = targetRoom.status === 'vacant' ? seoEnabled : false;
      const nowIso = new Date().toISOString();
      const nextSeoUpdatedAt = effectiveEnabled
        ? nowIso
        : targetRoom.seoUpdatedAt || '';
      const cleanCommission =
        seoCommission !== undefined
          ? clampStr(seoCommission.trim(), LIMITS.COMMISSION_MAX)
          : targetRoom.seoCommission;

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                seoEnabled: effectiveEnabled,
                seoUpdatedAt: nextSeoUpdatedAt,
                ...(cleanCommission !== undefined ? { seoCommission: cleanCommission } : {}),
              }
            : r
        ),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
          stripUndefined({
            ...targetRoom,
            seoEnabled: effectiveEnabled,
            seoUpdatedAt: nextSeoUpdatedAt,
            ...(cleanCommission !== undefined ? { seoCommission: cleanCommission } : {}),
            _updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
        endWrite();
        showToast(
          effectiveEnabled
            ? `Đã bật Mở cho SEO phòng ${targetRoom.code}`
            : `Đã tắt đẩy SEO phòng ${targetRoom.code}`
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, beginWrite, endWrite, showToast]
  );

  const updateRoomRenewalStatus = useCallback(
    async (
      roomId: string,
      patch: { renewalConfirmed?: boolean; newTenantDeposited?: boolean }
    ) => {
      const targetRoom = data.rooms.find((r) => r.id === roomId);
      if (!targetRoom) return;

      const nextRenewalConfirmed =
        patch.renewalConfirmed !== undefined
          ? Boolean(patch.renewalConfirmed)
          : Boolean(targetRoom.renewalConfirmed);
      const nextNewTenantDeposited =
        patch.newTenantDeposited !== undefined
          ? Boolean(patch.newTenantDeposited)
          : Boolean(targetRoom.newTenantDeposited);

      const prevAvail = getRoomSeoAvailability(targetRoom).available;
      const nextAvail = getRoomSeoAvailability({
        ...targetRoom,
        renewalConfirmed: nextRenewalConfirmed,
        newTenantDeposited: nextNewTenantDeposited,
      }).available;

      const nextSeoUpdatedAt =
        !prevAvail && nextAvail
          ? new Date().toISOString()
          : targetRoom.seoUpdatedAt || '';

      const updatedRoom: Room = stripUndefined({
        ...targetRoom,
        renewalConfirmed: nextRenewalConfirmed,
        newTenantDeposited: nextNewTenantDeposited,
        seoUpdatedAt: nextSeoUpdatedAt,
      });

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? updatedRoom : r)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
          {
            ...updatedRoom,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();

        if (patch.renewalConfirmed !== undefined) {
          showToast(
            nextRenewalConfirmed
              ? `Đã xác nhận khách gia hạn phòng ${targetRoom.code} — không đẩy lên SEO`
              : nextAvail
                ? `Đã bỏ xác nhận gia hạn — phòng ${targetRoom.code} đã tự động đẩy sang SEO`
                : `Đã bỏ xác nhận gia hạn phòng ${targetRoom.code}`
          );
        } else if (patch.newTenantDeposited !== undefined) {
          showToast(
            nextNewTenantDeposited
              ? `Đã đánh dấu khách mới đặt cọc phòng ${targetRoom.code} — ẩn khỏi SEO`
              : nextAvail
                ? `Đã bỏ giữ chỗ — phòng ${targetRoom.code} đã tự động đẩy sang SEO`
                : `Đã bỏ trạng thái cọc giữ chỗ phòng ${targetRoom.code}`
          );
        }
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, beginWrite, endWrite, showToast]
  );

  const updateRoomPaymentStatus = useCallback(
    async (roomId: string, paymentStatus: RoomPaymentStatus) => {
      const targetRoom = data.rooms.find((r) => r.id === roomId);
      const targetBuilding = targetRoom
        ? data.buildings.find((b) => b.id === targetRoom.buildingId)
        : undefined;
      const isPaid = paymentStatus === 'paid';
      const nextPaidAmount =
        isPaid && targetRoom
          ? calculateRoomMonthlyTotal(targetRoom, targetBuilding).total
          : 0;

      const updatedRoom = targetRoom
        ? {
            ...targetRoom,
            paymentStatus,
            isPaidThisMonth: isPaid,
            paidAmount: nextPaidAmount,
          }
        : null;
      const invoice = updatedRoom ? buildInvoiceForRoom(updatedRoom, targetBuilding) : null;
      const invoiceHistoryEntry: RoomHistoryRecord | null =
        invoice && paymentStatus === 'paid'
          ? stripUndefined({
              id: createSafeId('hist'),
              ownerId: invoice.ownerId,
              buildingId: invoice.buildingId,
              roomId: invoice.roomId,
              roomCode: invoice.roomCode,
              type: 'invoice' as const,
              occurredAt: new Date().toISOString().slice(0, 10),
              createdAt: new Date().toISOString(),
              monthKey: invoice.monthKey,
              elecOld: invoice.elecOld,
              elecNew: invoice.elecNew,
              elecUsed: invoice.elecUsed,
              waterMode: invoice.waterMode,
              waterBillingMode: invoice.waterBillingMode,
              waterBillingType: invoice.waterBillingType,
              customWaterPrice: invoice.customWaterPrice,
              waterOld: invoice.waterOld,
              waterNew: invoice.waterNew,
              waterUsed: invoice.waterUsed,
              occupants: invoice.occupants,
              totalAmount: invoice.totalAmount,
              paymentStatus: invoice.paymentStatus,
              paidAt: new Date().toISOString().slice(0, 10),
            })
          : null;

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                paymentStatus,
                isPaidThisMonth: isPaid,
                paidAmount: nextPaidAmount,
              }
            : r
        ),
        invoices: invoice
          ? prev.invoices.some((inv) => inv.id === invoice.id)
            ? prev.invoices.map((inv) => (inv.id === invoice.id ? invoice : inv))
            : [invoice, ...prev.invoices]
          : prev.invoices,
        roomHistories: invoiceHistoryEntry
          ? [invoiceHistoryEntry, ...prev.roomHistories]
          : prev.roomHistories,
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        if (updatedRoom) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
            stripUndefined({ ...updatedRoom, _updatedAt: serverTimestamp() }),
            { merge: true }
          );
        } else {
          batch.update(doc(db, FIRESTORE_COLLECTIONS.rooms, roomId), {
            paymentStatus,
            isPaidThisMonth: isPaid,
            paidAmount: nextPaidAmount,
            _updatedAt: serverTimestamp(),
          });
        }
        if (invoice) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.invoices, invoice.id),
            stripUndefined({ ...invoice, _updatedAt: serverTimestamp() }),
            { merge: true }
          );
        }
        if (invoiceHistoryEntry) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.room_histories, invoiceHistoryEntry.id),
            stripUndefined({ ...invoiceHistoryEntry, _updatedAt: serverTimestamp() }),
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();

        const labelMap: Record<RoomPaymentStatus, string> = {
          paid: `Đã thu tiền phòng ${targetRoom?.code || ''}`.trim(),
          upcoming: `Chuyển ${targetRoom?.code || 'phòng'} sang Sắp tới kỳ thu`,
          debt: `Đánh dấu ${targetRoom?.code || 'phòng'} Nợ / Chưa thu`,
        };
        showToast(labelMap[paymentStatus]);
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, data.buildings, beginWrite, endWrite, showToast]
  );

  const updateRoomResidenceExpiry = useCallback(
    async (roomId: string, residenceExpiry: string) => {
      const cleanDate = clampStr(residenceExpiry.trim(), LIMITS.DATE_MAX);
      const targetRoom = dataRef.current.rooms.find((r) => r.id === roomId);
      const matchingResidences = dataRef.current.residences.filter((res) => res.roomId === roomId);
      const updatedRoomMembers = targetRoom
        ? (targetRoom.members || []).map((m, idx) =>
            m.isRepresentative || idx === 0
              ? stripUndefined({
                  ...m,
                  residenceExpiryDate: cleanDate || undefined,
                  residenceStatus: cleanDate ? ('registered' as const) : m.residenceStatus,
                })
              : m
          )
        : undefined;

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                residenceExpiry: cleanDate,
                ...(updatedRoomMembers ? { members: updatedRoomMembers } : {}),
              }
            : r
        ),
        residences: prev.residences.map((res) =>
          res.roomId === roomId
            ? {
                ...res,
                expiryDate: cleanDate,
                status: cleanDate ? 'registered' : res.status,
              }
            : res
        ),
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        if (targetRoom) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
            stripUndefined({
              ...targetRoom,
              residenceExpiry: cleanDate,
              ...(updatedRoomMembers ? { members: updatedRoomMembers } : {}),
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          batch.update(doc(db, FIRESTORE_COLLECTIONS.rooms, roomId), {
            residenceExpiry: cleanDate,
            _updatedAt: serverTimestamp(),
          });
        }
        matchingResidences.forEach((res) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.residents, res.id),
            stripUndefined({
              ...res,
              expiryDate: cleanDate,
              status: cleanDate ? 'registered' : res.status,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        });
        await batch.commit();
        endWrite();
        showToast('Đã cập nhật hạn tạm trú của phòng');
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, data.residences, beginWrite, endWrite, showToast]
  );

  const updateRoomBilling = useCallback(
    async (
      roomId: string,
      billing: Pick<
        Room,
        | 'elecOld'
        | 'elecNew'
        | 'waterOld'
        | 'waterNew'
        | 'serviceFee'
        | 'parkingFee'
        | 'isPaidThisMonth'
        | 'paidAmount'
      > & {
        occupants?: number;
        vehicleCount?: number;
        paymentStatus?: RoomPaymentStatus;
        members?: RoomMember[];
      tenantName?: string;
        tenantPhone?: string;
        waterBillingMode?: RoomWaterBillingMode;
        waterBillingType?: RoomWaterBillingMode;
        customWaterPrice?: number | null;
      }
    ) => {
      const existingRoom = data.rooms.find((r) => r.id === roomId);
      const targetBuilding = existingRoom
        ? data.buildings.find((b) => b.id === existingRoom.buildingId)
        : undefined;
      const isPaid = Boolean(billing.isPaidThisMonth);
      const resolvedPaymentStatus: RoomPaymentStatus =
        billing.paymentStatus ||
        (isPaid
          ? 'paid'
          : existingRoom?.paymentStatus === 'debt'
            ? 'debt'
            : 'upcoming');

      const cleanBilling: Partial<Room> = {
        elecOld: Math.max(0, Number(billing.elecOld) || 0),
        elecNew: Math.max(0, Number(billing.elecNew) || 0),
        waterOld: Math.max(0, Number(billing.waterOld) || 0),
        waterNew: Math.max(0, Number(billing.waterNew) || 0),
        serviceFee: Math.max(0, Number(billing.serviceFee) || 0),
        parkingFee: Math.max(0, Number(billing.parkingFee) || 0),
        paymentStatus: resolvedPaymentStatus,
        isPaidThisMonth: isPaid,
        paidAmount: isPaid ? Math.max(0, Number(billing.paidAmount) || 0) : 0,
      };
      if (billing.waterBillingType !== undefined || billing.waterBillingMode !== undefined) {
        const normalizedMode = normalizeRoomWaterBillingMode(
          billing.waterBillingType ?? billing.waterBillingMode
        );
        cleanBilling.waterBillingMode = normalizedMode;
        cleanBilling.waterBillingType = normalizedMode;
        if (normalizedMode === 'building_default') {
          cleanBilling.customWaterPrice = undefined;
        }
      }
      if (billing.customWaterPrice !== undefined) {
        cleanBilling.customWaterPrice =
          billing.customWaterPrice === null ||
          cleanBilling.waterBillingMode === 'building_default'
            ? undefined
            : Math.max(0, Number(billing.customWaterPrice) || 0);
      }
      if (billing.members !== undefined) {
        const cleanMembers = billing.members
          .slice(0, 20)
          .map((m, idx) => sanitizeRoomMember(m, `mem_${roomId}_${idx + 1}`))
          .filter((m) => m.fullName.length > 0);
        if (cleanMembers.length > 0 && !cleanMembers.some((m) => m.isRepresentative)) {
          cleanMembers[0] = { ...cleanMembers[0], isRepresentative: true };
        }
        cleanBilling.members = cleanMembers;
        if (cleanMembers.length > 0) {
          cleanBilling.occupants = cleanMembers.length;
          cleanBilling.vehicleCount = countRoomVehicles(cleanMembers);
        }
      }
      if (billing.occupants !== undefined && cleanBilling.occupants === undefined) {
        cleanBilling.occupants = Math.min(20, Math.max(0, Number(billing.occupants) || 0));
      }
      if (billing.vehicleCount !== undefined && cleanBilling.vehicleCount === undefined) {
        cleanBilling.vehicleCount = Math.min(20, Math.max(0, Number(billing.vehicleCount) || 0));
      }
      if (billing.tenantName !== undefined) {
        cleanBilling.tenantName = clampStr(billing.tenantName.trim(), LIMITS.NAME_MAX);
      }
      if (billing.tenantPhone !== undefined) {
        cleanBilling.tenantPhone = clampStr(billing.tenantPhone.trim(), LIMITS.PHONE_MAX);
      }

      if (existingRoom && (billing.members !== undefined || billing.tenantName !== undefined)) {
        const finalMembers =
          cleanBilling.members !== undefined ? cleanBilling.members : existingRoom.members || [];
        const namedFinalMembers = finalMembers.filter((m) => (m.fullName || '').trim().length > 0);
        const repMember =
          namedFinalMembers.find((m) => m.isRepresentative) || namedFinalMembers[0] || null;
        let finalTenantName =
          cleanBilling.tenantName !== undefined
            ? cleanBilling.tenantName
            : (existingRoom.tenantName || '').trim();
        if (!finalTenantName && repMember) {
          finalTenantName = repMember.fullName;
          cleanBilling.tenantName = repMember.fullName;
          const currentPhone =
            cleanBilling.tenantPhone !== undefined
              ? cleanBilling.tenantPhone
              : (existingRoom.tenantPhone || '').trim();
          if (!currentPhone && repMember.phone) {
            cleanBilling.tenantPhone = repMember.phone;
          }
        }
        const hasOccupantNow = namedFinalMembers.length > 0 || Boolean(finalTenantName);
        const hadOccupantBefore =
          Boolean((existingRoom.tenantName || '').trim()) ||
          (existingRoom.members || []).some((m) => (m.fullName || '').trim().length > 0);
        if (hasOccupantNow && existingRoom.status === 'vacant') {
          cleanBilling.status = 'occupied';
          cleanBilling.seoEnabled = false;
        } else if (
          !hasOccupantNow &&
          hadOccupantBefore &&
          (existingRoom.status === 'occupied' || existingRoom.status === 'expiring')
        ) {
          cleanBilling.status = 'vacant';
          cleanBilling.seoEnabled = true;
          cleanBilling.seoUpdatedAt = new Date().toISOString();
          cleanBilling.occupants = 0;
          cleanBilling.vehicleCount = 0;
        }
      }

      const mergedRoom: Room | null = existingRoom
        ? stripUndefined({ ...existingRoom, ...cleanBilling })
        : null;
      const invoice = mergedRoom ? buildInvoiceForRoom(mergedRoom, targetBuilding) : null;
      const todayStr = new Date().toISOString().slice(0, 10);
      const invoiceHistoryEntry: RoomHistoryRecord | null = invoice
        ? stripUndefined({
            id: createSafeId('hist'),
            ownerId: invoice.ownerId,
            buildingId: invoice.buildingId,
            roomId: invoice.roomId,
            roomCode: invoice.roomCode,
            type: 'invoice' as const,
            occurredAt: todayStr,
            createdAt: new Date().toISOString(),
            monthKey: invoice.monthKey,
            elecOld: invoice.elecOld,
            elecNew: invoice.elecNew,
            elecUsed: invoice.elecUsed,
            waterMode: invoice.waterMode,
            waterBillingMode: invoice.waterBillingMode,
            waterBillingType: invoice.waterBillingType,
            customWaterPrice: invoice.customWaterPrice,
            waterOld: invoice.waterOld,
            waterNew: invoice.waterNew,
            waterUsed: invoice.waterUsed,
            occupants: invoice.occupants,
            totalAmount: invoice.totalAmount,
            paymentStatus: invoice.paymentStatus,
            paidAt: invoice.isPaid ? todayStr : '',
          })
        : null;

      const billingResSync =
        existingRoom &&
        mergedRoom &&
        (billing.members !== undefined || billing.tenantName !== undefined)
          ? computeResidenceSyncFromRoom({
              previousRoom: existingRoom,
              nextRoom: mergedRoom,
              residences: dataRef.current.residences,
            })
          : { updatedResidences: [], deletedResidenceIds: [] };
      const billingUpdatedResMap = new Map(
        billingResSync.updatedResidences.map((r) => [r.id, r])
      );
      const billingDeletedResSet = new Set(billingResSync.deletedResidenceIds);
      const hasBillingResSync =
        billingResSync.updatedResidences.length > 0 ||
        billingResSync.deletedResidenceIds.length > 0;

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? (mergedRoom ?? stripUndefined({ ...r, ...cleanBilling })) : r
        ),
        residences: hasBillingResSync
          ? prev.residences
              .filter((res) => !billingDeletedResSet.has(res.id))
              .map((res) => billingUpdatedResMap.get(res.id) ?? res)
          : prev.residences,
        invoices: invoice
          ? prev.invoices.some((inv) => inv.id === invoice.id)
            ? prev.invoices.map((inv) => (inv.id === invoice.id ? invoice : inv))
            : [invoice, ...prev.invoices]
          : prev.invoices,
        roomHistories: invoiceHistoryEntry
          ? [invoiceHistoryEntry, ...prev.roomHistories]
          : prev.roomHistories,
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        if (mergedRoom) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
            {
              ...mergedRoom,
              _updatedAt: serverTimestamp(),
            }
          );
        } else {
          batch.update(
            doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
            stripUndefined({
              ...cleanBilling,
              _updatedAt: serverTimestamp(),
            })
          );
        }
        billingResSync.updatedResidences.forEach((res) => {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.residents, res.id),
            stripUndefined({
              ...res,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        });
        billingResSync.deletedResidenceIds.forEach((resId) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.residents, resId));
        });
        if (invoice) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.invoices, invoice.id),
            stripUndefined({
              ...invoice,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
        if (invoiceHistoryEntry) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.room_histories, invoiceHistoryEntry.id),
            stripUndefined({
              ...invoiceHistoryEntry,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();
        if (invoice) {
          const bldObj = dataRef.current.buildings.find((b) => b.id === invoice.buildingId);
          if (bldObj) {
            const nextInvs = [
              invoice,
              ...dataRef.current.invoices.filter((i) => i.id !== invoice.id),
            ];
            void syncBuildingElectricityIncomeDocs(bldObj, [invoice.monthKey], nextInvs);
          }
        }
        showToast(
          cleanBilling.isPaidThisMonth
            ? 'Đã xác nhận thu tiền & lưu lịch sử hóa đơn'
            : 'Đã lưu chỉ số điện nước & ghi nhận lịch sử'
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, data.buildings, beginWrite, endWrite, showToast, syncBuildingElectricityIncomeDocs]
  );

  const deleteRoom = useCallback(
    async (roomId: string) => {
      const invoiceIds = data.invoices.filter((i) => i.roomId === roomId).map((i) => i.id);
      const resIds = data.residences.filter((r) => r.roomId === roomId).map((r) => r.id);
      const assetIds = data.assets.filter((a) => a.roomId === roomId).map((a) => a.id);
      const historyIds = data.roomHistories.filter((h) => h.roomId === roomId).map((h) => h.id);

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== roomId),
        invoices: prev.invoices.filter((i) => i.roomId !== roomId),
        residences: prev.residences.filter((res) => res.roomId !== roomId),
        assets: prev.assets.filter((a) => a.roomId !== roomId),
        roomHistories: prev.roomHistories.filter((h) => h.roomId !== roomId),
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, FIRESTORE_COLLECTIONS.rooms, roomId));
        invoiceIds.forEach((id) => batch.delete(doc(db, FIRESTORE_COLLECTIONS.invoices, id)));
        resIds.forEach((id) => batch.delete(doc(db, FIRESTORE_COLLECTIONS.residents, id)));
        assetIds.forEach((id) => batch.delete(doc(db, FIRESTORE_COLLECTIONS.assets, id)));
        historyIds.forEach((id) =>
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.room_histories, id))
        );
        await batch.commit();
        endWrite();
        showToast('Đã xóa phòng');
      } catch (err) {
        endWrite(err);
      }
    },
    [data.invoices, data.residences, data.assets, data.roomHistories, beginWrite, endWrite, showToast]
  );

  const reorderRoomsLayout = useCallback(
    async (updates: Array<{ roomId: string; floor: number; sortOrder: number }>) => {
      if (updates.length === 0) return;
      const roomsMap = new Map(data.rooms.map((r) => [r.id, r]));
      const changedRooms: Room[] = [];

      updates.forEach((upd) => {
        const existing = roomsMap.get(upd.roomId);
        if (!existing) return;
        const cleanFloor = Math.max(0, Math.round(Number(upd.floor) || 0));
        const cleanOrder = Math.max(0, Math.round(Number(upd.sortOrder) || 0));
        if (existing.floor === cleanFloor && existing.sortOrder === cleanOrder) {
          return;
        }
        changedRooms.push(
          stripUndefined({
            ...existing,
            floor: cleanFloor,
            sortOrder: cleanOrder,
          })
        );
      });

      if (changedRooms.length === 0) return;

      const changedById = new Map(changedRooms.map((r) => [r.id, r]));
      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => changedById.get(r.id) || r),
      }));

      beginWrite();
      try {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < changedRooms.length; i += CHUNK_SIZE) {
          const chunk = changedRooms.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((rm) => {
            batch.set(doc(db, FIRESTORE_COLLECTIONS.rooms, rm.id), {
              ...rm,
              _updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        endWrite();
        showToast('Đã lưu vị trí sơ đồ phòng lên Cloud');
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, beginWrite, endWrite, showToast]
  );

  const checkoutRoom = useCallback(
    async (
      roomId: string,
      options?: {
        moveOutDate?: string;
        depositAmount?: number;
        handoverNote?: string;
      }
    ) => {
      const targetRoom = data.rooms.find((r) => r.id === roomId);
      if (!targetRoom) return;

      const todayStr = new Date().toISOString().slice(0, 10);
      const moveOutDate = clampStr((options?.moveOutDate || todayStr).trim(), LIMITS.DATE_MAX);
      const depositAmount = Math.max(
        0,
        Number(options?.depositAmount ?? targetRoom.depositAmount ?? targetRoom.rentPrice) || 0
      );
      const handoverNote = clampStr((options?.handoverNote || '').trim(), LIMITS.NOTE_MAX);

      const tenantHistoryEntry: RoomHistoryRecord | null = targetRoom.tenantName.trim()
        ? stripUndefined({
            id: createSafeId('hist'),
            ownerId: targetRoom.ownerId || DEFAULT_OWNER_ID,
            buildingId: targetRoom.buildingId,
            roomId: targetRoom.id,
            roomCode: targetRoom.code,
            type: 'tenant' as const,
            occurredAt: moveOutDate,
            createdAt: new Date().toISOString(),
            tenantName: targetRoom.tenantName.trim(),
            tenantPhone: targetRoom.tenantPhone.trim(),
            memberCount:
              targetRoom.members && targetRoom.members.length > 0
                ? targetRoom.members.length
                : Math.max(1, targetRoom.occupants || 1),
            contractStart: targetRoom.contractStart || '',
            contractEnd: targetRoom.contractEnd || '',
            moveOutDate,
            depositAmount,
            handoverNote:
              handoverNote || 'Khách trả phòng, kết thúc hợp đồng và bàn giao phòng trống.',
          })
        : null;

      const resetRoom: Room = stripUndefined({
        ...targetRoom,
        status: 'vacant',
        occupants: 0,
        vehicleCount: 0,
        tenantName: '',
        tenantPhone: '',
        contractStart: '',
        contractEnd: '',
        residenceExpiry: '',
        depositAmount: 0,
        depositManual: false,
        promoStartDate: undefined,
        promoEndDate: undefined,
        promoRentAmount: undefined,
        members: [],
        paymentStatus: 'upcoming',
        isPaidThisMonth: false,
        paidAmount: 0,
        elecOld: targetRoom.elecNew,
        waterOld: targetRoom.waterNew,
        seoEnabled: true,
        seoUpdatedAt: new Date().toISOString(),
        renewalConfirmed: false,
        newTenantDeposited: false,
      });

      const checkoutDeleteAccountIds = dataRef.current.accounts
        .filter(
          (acc) =>
            !isSuperAdminAccount(acc) &&
            acc.username.toLowerCase() !== 'admin' &&
            (acc.role === 'tenant' || hasTenantAccountMarkers(acc)) &&
            acc.linkedRoomId === roomId
        )
        .map((acc) => acc.id);
      const checkoutDeleteAccSet = new Set(checkoutDeleteAccountIds);

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? resetRoom : r)),
        accounts:
          checkoutDeleteAccSet.size > 0
            ? prev.accounts.filter((acc) => !checkoutDeleteAccSet.has(acc.id))
            : prev.accounts,
        roomHistories: tenantHistoryEntry
          ? [tenantHistoryEntry, ...prev.roomHistories]
          : prev.roomHistories,
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.rooms, roomId),
          {
            ...resetRoom,
            promoStartDate: deleteField(),
            promoEndDate: deleteField(),
            promoRentAmount: deleteField(),
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        checkoutDeleteAccountIds.forEach((accId) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.users, accId));
        });
        if (tenantHistoryEntry) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.room_histories, tenantHistoryEntry.id),
            {
              ...tenantHistoryEntry,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();
        showToast(
          checkoutDeleteAccountIds.length > 0
            ? `Đã trả phòng ${targetRoom.code}, xóa tài khoản khách thuê & lưu lịch sử`
            : `Đã trả phòng ${targetRoom.code} và lưu lịch sử khách thuê`
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, beginWrite, endWrite, showToast]
  );

  const addRoomHistory = useCallback(
    async (
      entry: Omit<RoomHistoryRecord, 'id' | 'ownerId' | 'createdAt'> & {
        id?: string;
        createdAt?: string;
      }
    ) => {
      const clean: RoomHistoryRecord = stripUndefined({
        ...entry,
        id: entry.id || createSafeId('hist'),
        ownerId: DEFAULT_OWNER_ID,
        roomCode: clampStr(entry.roomCode.trim(), LIMITS.CODE_MAX),
        occurredAt: clampStr(
          entry.occurredAt.trim() || new Date().toISOString().slice(0, 10),
          LIMITS.DATE_MAX
        ),
        createdAt: entry.createdAt || new Date().toISOString(),
        content: entry.content ? clampStr(entry.content.trim(), LIMITS.DESC_MAX) : undefined,
        handler: entry.handler ? clampStr(entry.handler.trim(), LIMITS.NAME_MAX) : undefined,
        handoverNote: entry.handoverNote
          ? clampStr(entry.handoverNote.trim(), LIMITS.NOTE_MAX)
          : undefined,
        cost: entry.cost !== undefined ? Math.max(0, Number(entry.cost) || 0) : undefined,
      });

      setData((prev) => ({
        ...prev,
        roomHistories: [clean, ...prev.roomHistories],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.room_histories, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast('Đã lưu ghi nhận vào lịch sử phòng');
      } catch (err) {
        endWrite(err);
      }
    },
    [beginWrite, endWrite, showToast]
  );

  const deleteRoomHistory = useCallback(
    async (historyId: string) => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        showToast('Chỉ Admin hoặc Super Admin mới có quyền xóa lịch sử.');
        return;
      }
      const target = dataRef.current.roomHistories.find((h) => h.id === historyId);
      const linkedExpId = `exp_rh_${historyId}`;
      const linkedExp = dataRef.current.expenses.find((e) => e.id === linkedExpId);
      setData((prev) => ({
        ...prev,
        roomHistories: prev.roomHistories.filter((h) => h.id !== historyId),
        expenses: linkedExp ? prev.expenses.filter((e) => e.id !== linkedExpId) : prev.expenses,
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, FIRESTORE_COLLECTIONS.room_histories, historyId));
        if (linkedExp) {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, linkedExpId));
        }
        await batch.commit();
        endWrite();
        showToast('Đã xóa mục lịch sử');
      } catch (err) {
        if (target) {
          setData((prev) => ({
            ...prev,
            roomHistories: [target, ...prev.roomHistories],
            expenses: linkedExp ? [linkedExp, ...prev.expenses] : prev.expenses,
          }));
        }
        endWrite(err);
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const updateRoomHistory = useCallback(
    async (
      historyId: string,
      patch: Partial<RoomHistoryRecord>,
      options?: {
        materialCost?: number;
        laborCost?: number;
        linkedExpenseId?: string;
        syncContractEnd?: string;
        syncResidenceNote?: string;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return { ok: false, error: 'Chỉ Admin hoặc Super Admin mới có quyền chỉnh sửa lịch sử.' };
      }

      const prevState = dataRef.current;
      const target = prevState.roomHistories.find((h) => h.id === historyId);
      if (!target) {
        return { ok: false, error: 'Không tìm thấy bản ghi lịch sử cần sửa.' };
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const currentMonthKey = buildCurrentMonthKey();

      const updatedHistory: RoomHistoryRecord = stripUndefined({
        ...target,
        ...patch,
        id: target.id,
        ownerId: target.ownerId,
        buildingId: target.buildingId,
        roomId: target.roomId,
        roomCode: patch.roomCode ?? target.roomCode,
      });

      const targetRoom = prevState.rooms.find((r) => r.id === target.roomId);
      const targetBuilding = prevState.buildings.find((b) => b.id === target.buildingId);

      let updatedRoom: Room | null = null;
      let upsertedInvoice: RoomInvoice | null = null;
      let upsertedExpense: Expense | null = null;
      let expenseIdToDelete: string | null = null;
      let updatedResidence: ResidenceRecord | null = null;

      if (target.type === 'invoice') {
        const nextMonthKey =
          updatedHistory.monthKey && /^\d{4}-\d{2}$/.test(updatedHistory.monthKey)
            ? updatedHistory.monthKey
            : (updatedHistory.occurredAt || todayIso).slice(0, 7);
        const elecOld = Math.max(0, Number(updatedHistory.elecOld ?? 0) || 0);
        const elecNew = Math.max(0, Number(updatedHistory.elecNew ?? elecOld) || 0);
        const elecUsed = Math.max(0, elecNew - elecOld);
        const waterOld = Math.max(0, Number(updatedHistory.waterOld ?? 0) || 0);
        const waterNew = Math.max(0, Number(updatedHistory.waterNew ?? waterOld) || 0);
        const waterUsed = Math.max(0, waterNew - waterOld);
        const rentPrice = Math.max(0, Number(updatedHistory.rentPrice ?? 0) || 0);
        const elecCost = Math.max(0, Number(updatedHistory.elecCost ?? 0) || 0);
        const waterCost = Math.max(0, Number(updatedHistory.waterCost ?? 0) || 0);
        const serviceFee = Math.max(0, Number(updatedHistory.serviceFee ?? 0) || 0);
        const parkingFee = Math.max(0, Number(updatedHistory.parkingFee ?? 0) || 0);
        const totalAmount =
          patch.totalAmount !== undefined
            ? Math.max(0, Number(patch.totalAmount) || 0)
            : rentPrice + elecCost + waterCost + serviceFee + parkingFee;
        const paymentStatus: RoomPaymentStatus = updatedHistory.paymentStatus || 'upcoming';
        const isPaid = paymentStatus === 'paid';
        const paidAt = isPaid ? updatedHistory.paidAt || todayIso : '';

        updatedHistory.monthKey = nextMonthKey;
        updatedHistory.elecOld = elecOld;
        updatedHistory.elecNew = elecNew;
        updatedHistory.elecUsed = elecUsed;
        updatedHistory.elecCost = elecCost;
        updatedHistory.waterOld = waterOld;
        updatedHistory.waterNew = waterNew;
        updatedHistory.waterUsed = waterUsed;
        updatedHistory.waterCost = waterCost;
        updatedHistory.rentPrice = rentPrice;
        updatedHistory.serviceFee = serviceFee;
        updatedHistory.parkingFee = parkingFee;
        updatedHistory.totalAmount = totalAmount;
        updatedHistory.paymentStatus = paymentStatus;
        updatedHistory.paidAt = paidAt;

        const existingInv = prevState.invoices.find(
          (inv) =>
            inv.roomId === target.roomId &&
            inv.buildingId === target.buildingId &&
            inv.monthKey === (target.monthKey || nextMonthKey)
        );
        const invId =
          existingInv?.id || `inv_${target.roomId}_${nextMonthKey.replace('-', '')}`;
        upsertedInvoice = stripUndefined({
          id: invId,
          ownerId: existingInv?.ownerId || target.ownerId || DEFAULT_OWNER_ID,
          buildingId: target.buildingId,
          roomId: target.roomId,
          roomCode: updatedHistory.roomCode || targetRoom?.code || '',
          monthKey: nextMonthKey,
          tenantName: updatedHistory.tenantName || existingInv?.tenantName || targetRoom?.tenantName || '',
          rentPrice,
          elecOld,
          elecNew,
          elecUsed,
          elecCost,
          waterMode: updatedHistory.waterMode || existingInv?.waterMode || targetBuilding?.waterMode || 'meter',
          waterBillingMode: updatedHistory.waterBillingMode ?? existingInv?.waterBillingMode,
          waterBillingType: updatedHistory.waterBillingType ?? existingInv?.waterBillingType,
          customWaterPrice: updatedHistory.customWaterPrice ?? existingInv?.customWaterPrice,
          waterOld,
          waterNew,
          waterUsed,
          waterQuota: updatedHistory.waterQuota ?? existingInv?.waterQuota,
          waterUnitPriceOverride: updatedHistory.waterUnitPriceOverride ?? existingInv?.waterUnitPriceOverride,
          occupants: updatedHistory.occupants ?? existingInv?.occupants ?? targetRoom?.occupants ?? 0,
          waterCost,
          serviceFee,
          parkingFee,
          totalAmount,
          paymentStatus,
          isPaid,
          paidAmount: isPaid ? totalAmount : 0,
          paidAt,
          updatedAt: nowIso,
          note: updatedHistory.note,
        });

        // Sync back to room if this is the current or latest billed month for this room
        if (targetRoom) {
          const roomMonths = prevState.invoices
            .filter((i) => i.roomId === targetRoom.id)
            .map((i) => i.monthKey)
            .sort();
          const latestMonth = roomMonths[roomMonths.length - 1] || currentMonthKey;
          if (nextMonthKey >= latestMonth || nextMonthKey === currentMonthKey) {
            updatedRoom = stripUndefined({
              ...targetRoom,
              elecOld,
              elecNew,
              waterOld,
              waterNew,
              rentPrice,
              serviceFee,
              parkingFee,
              paymentStatus,
              isPaidThisMonth: isPaid,
              paidAmount: isPaid ? totalAmount : 0,
            });
          }
        }
      } else if (target.type === 'maintenance') {
        const cleanMat = Math.max(0, Math.round(Number(options?.materialCost ?? 0) || 0));
        const cleanLab = Math.max(0, Math.round(Number(options?.laborCost ?? 0) || 0));
        const computedTotal =
          options?.materialCost !== undefined || options?.laborCost !== undefined
            ? cleanMat + cleanLab
            : Math.max(0, Math.round(Number(updatedHistory.cost ?? 0) || 0));
        const resolvedMonthKey =
          updatedHistory.monthKey && /^\d{4}-\d{2}$/.test(updatedHistory.monthKey)
            ? updatedHistory.monthKey
            : (updatedHistory.occurredAt || todayIso).slice(0, 7);
        const repairText = clampStr((updatedHistory.content || '').trim(), 1000);
        const expenseId = options?.linkedExpenseId || `exp_rh_${target.id}`;
        const existingExp = prevState.expenses.find((e) => e.id === expenseId);

        updatedHistory.cost = computedTotal;
        updatedHistory.monthKey = resolvedMonthKey;
        updatedHistory.content = repairText;
        updatedHistory.occurredAt =
          resolvedMonthKey === currentMonthKey ? todayIso : `${resolvedMonthKey}-01`;

        if (computedTotal > 0) {
          const roomLabel = updatedHistory.roomCode ? ` P.${updatedHistory.roomCode}` : '';
          upsertedExpense = stripUndefined({
            id: expenseId,
            ownerId: existingExp?.ownerId || target.ownerId || DEFAULT_OWNER_ID,
            buildingId: target.buildingId,
            title: clampStr(
              `[Bảo trì${roomLabel}] ${repairText || 'Sửa chữa bảo trì'} (VT ${formatVND(cleanMat)} + Công ${formatVND(cleanLab)})`,
              200
            ),
            category: 'maintenance',
            amount: computedTotal,
            expenseDate:
              resolvedMonthKey === currentMonthKey ? todayIso : `${resolvedMonthKey}-01`,
            monthKey: resolvedMonthKey,
            materialCost: cleanMat,
            laborCost: cleanLab,
            roomCode: updatedHistory.roomCode || undefined,
          });
        } else if (existingExp) {
          expenseIdToDelete = existingExp.id;
        }
      } else if (target.type === 'contract_residence') {
        if (options?.syncContractEnd !== undefined && targetRoom) {
          updatedRoom = stripUndefined({
            ...targetRoom,
            contractEnd: options.syncContractEnd,
          });
        }
        if (options?.syncResidenceNote !== undefined) {
          const roomRes = prevState.residences.find((r) => r.roomId === target.roomId);
          if (roomRes) {
            updatedResidence = stripUndefined({
              ...roomRes,
              note: clampStr(options.syncResidenceNote, 1000),
            });
          }
        }
      } else if (target.type === 'tenant' && targetRoom) {
        const oldName = (target.tenantName || '').trim().toLowerCase();
        const currentName = (targetRoom.tenantName || '').trim().toLowerCase();
        if (targetRoom.status !== 'vacant' && (!oldName || oldName === currentName)) {
          updatedRoom = stripUndefined({
            ...targetRoom,
            tenantName: updatedHistory.tenantName ?? targetRoom.tenantName,
            tenantPhone: updatedHistory.tenantPhone ?? targetRoom.tenantPhone,
            depositAmount: updatedHistory.depositAmount ?? targetRoom.depositAmount,
          });
        }
      }

      // Optimistic state update
      setData((prev) => {
        let nextInvoices = prev.invoices;
        if (upsertedInvoice) {
          const exists = prev.invoices.some((i) => i.id === upsertedInvoice!.id);
          nextInvoices = exists
            ? prev.invoices.map((i) => (i.id === upsertedInvoice!.id ? upsertedInvoice! : i))
            : [upsertedInvoice!, ...prev.invoices];
        }

        let nextExpenses = prev.expenses;
        if (upsertedExpense) {
          const exists = prev.expenses.some((e) => e.id === upsertedExpense!.id);
          nextExpenses = exists
            ? prev.expenses.map((e) => (e.id === upsertedExpense!.id ? upsertedExpense! : e))
            : [upsertedExpense!, ...prev.expenses];
        } else if (expenseIdToDelete) {
          nextExpenses = prev.expenses.filter((e) => e.id !== expenseIdToDelete);
        }

        return {
          ...prev,
          roomHistories: prev.roomHistories.map((h) =>
            h.id === updatedHistory.id ? updatedHistory : h
          ),
          rooms: updatedRoom
            ? prev.rooms.map((r) => (r.id === updatedRoom!.id ? updatedRoom! : r))
            : prev.rooms,
          invoices: nextInvoices,
          expenses: nextExpenses,
          residences: updatedResidence
            ? prev.residences.map((res) =>
                res.id === updatedResidence!.id ? updatedResidence! : res
              )
            : prev.residences,
        };
      });

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.room_histories, updatedHistory.id),
          { ...stripUndefined(updatedHistory), _updatedAt: serverTimestamp() },
          { merge: true }
        );
        if (upsertedInvoice) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.invoices, upsertedInvoice.id),
            { ...stripUndefined(upsertedInvoice), _updatedAt: serverTimestamp() },
            { merge: true }
          );
        }
        if (updatedRoom) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.rooms, updatedRoom.id),
            { ...stripUndefined(updatedRoom), _updatedAt: serverTimestamp() },
            { merge: true }
          );
        }
        if (upsertedExpense) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.expenses, upsertedExpense.id),
            { ...stripUndefined(upsertedExpense), _updatedAt: serverTimestamp() },
            { merge: true }
          );
        } else if (expenseIdToDelete) {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, expenseIdToDelete));
        }
        if (updatedResidence) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.residents, updatedResidence.id),
            { ...stripUndefined(updatedResidence), _updatedAt: serverTimestamp() },
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();
        showToast('Đã cập nhật bản ghi lịch sử và đồng bộ Cloud');
        return { ok: true };
      } catch (err) {
        // Rollback snapshot
        setData((prev) => ({
          ...prev,
          roomHistories: prevState.roomHistories,
          rooms: prevState.rooms,
          invoices: prevState.invoices,
          expenses: prevState.expenses,
          residences: prevState.residences,
        }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const batchUpdateRoomBilling = useCallback(
    async (
      updates: BatchRoomBillingUpdate[],
      monthKey?: string,
      toastLabel?: string
    ) => {
      if (updates.length === 0) return;
      const targetMonthKey =
        monthKey && /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : buildCurrentMonthKey();
      const todayStr = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();

      const buildingsMap = new Map(data.buildings.map((b) => [b.id, b]));
      const roomsMap = new Map(data.rooms.map((r) => [r.id, r]));
      const existingHistoryByRoomMonth = new Map<string, RoomHistoryRecord>();
      data.roomHistories.forEach((h) => {
        if (h.type === 'invoice' && h.monthKey === targetMonthKey) {
          if (!existingHistoryByRoomMonth.has(h.roomId)) {
            existingHistoryByRoomMonth.set(h.roomId, h);
          }
        }
      });

      const updatedRoomsMap = new Map<string, Room>();
      const newInvoices: RoomInvoice[] = [];
      const newHistories: RoomHistoryRecord[] = [];

      updates.forEach((upd) => {
        const existingRoom = roomsMap.get(upd.roomId);
        if (!existingRoom) return;
        const targetBuilding = buildingsMap.get(existingRoom.buildingId);
        const nextElecOld =
          upd.elecOld !== undefined
            ? Math.max(0, Number(upd.elecOld) || 0)
            : existingRoom.elecOld;
        const nextElecNew = Math.max(0, Number(upd.elecNew) || 0);
        const nextElecCostOverride =
          upd.elecCostOverride === null
            ? undefined
            : upd.elecCostOverride !== undefined
              ? Math.max(0, Number(upd.elecCostOverride) || 0)
              : existingRoom.elecCostOverride;
        const nextWaterOld =
          upd.waterOld !== undefined
            ? Math.max(0, Number(upd.waterOld) || 0)
            : existingRoom.waterOld;
        const nextWaterNew =
          upd.waterNew !== undefined
            ? Math.max(0, Number(upd.waterNew) || 0)
            : existingRoom.waterNew;
        const nextRentPrice =
          upd.rentPrice !== undefined
            ? Math.max(0, Number(upd.rentPrice) || 0)
            : existingRoom.rentPrice;

        let nextServiceFee = existingRoom.serviceFee;
        let nextParkingFee = existingRoom.parkingFee;
        if (upd.serviceTotal !== undefined) {
          const targetTotal = Math.max(0, Number(upd.serviceTotal) || 0);
          const policyParking = calculateRoomParkingFee(existingRoom, targetBuilding).parkingFee;
          nextParkingFee = targetTotal >= policyParking ? policyParking : Math.max(0, targetTotal);
          nextServiceFee = Math.max(0, targetTotal - nextParkingFee);
        }

        const nextWaterBillingMode: RoomWaterBillingMode =
          upd.waterBillingType !== undefined || upd.waterBillingMode !== undefined
            ? normalizeRoomWaterBillingMode(upd.waterBillingType ?? upd.waterBillingMode)
            : normalizeRoomWaterBillingMode(
                existingRoom.waterBillingType ?? existingRoom.waterBillingMode
              );
        const nextCustomWaterPrice =
          nextWaterBillingMode === 'building_default' || upd.customWaterPrice === null
            ? undefined
            : upd.customWaterPrice !== undefined
              ? Math.max(0, Number(upd.customWaterPrice) || 0)
              : existingRoom.customWaterPrice;

        const nextWaterQuota =
          upd.waterQuota !== undefined
            ? Math.max(0, Number(upd.waterQuota) || 0)
            : existingRoom.waterQuota;
        const nextWaterUnitPriceOverride =
          upd.waterUnitPriceOverride !== undefined
            ? Math.max(0, Number(upd.waterUnitPriceOverride) || 0)
            : existingRoom.waterUnitPriceOverride;
        const nextWaterCostOverride =
          upd.waterCostOverride === null
            ? undefined
            : upd.waterCostOverride !== undefined
              ? Math.max(0, Number(upd.waterCostOverride) || 0)
              : existingRoom.waterCostOverride;

        const nextOccupants =
          existingRoom.members.length === 0 && upd.waterQuota !== undefined
            ? Math.max(0, Number(upd.waterQuota) || 0)
            : existingRoom.occupants;

        const nextPaymentStatus: RoomPaymentStatus =
          upd.paymentStatus || existingRoom.paymentStatus || 'upcoming';
        const isPaid = nextPaymentStatus === 'paid';

        const provisionalRoom: Room = {
          ...existingRoom,
          elecOld: nextElecOld,
          elecNew: nextElecNew,
          elecCostOverride: nextElecCostOverride,
          waterOld: nextWaterOld,
          waterNew: nextWaterNew,
          waterBillingMode: nextWaterBillingMode,
          waterBillingType: nextWaterBillingMode,
          customWaterPrice: nextCustomWaterPrice,
          waterQuota: nextWaterQuota,
          waterUnitPriceOverride: nextWaterUnitPriceOverride,
          waterCostOverride: nextWaterCostOverride,
          rentPrice: nextRentPrice,
          serviceFee: nextServiceFee,
          parkingFee: nextParkingFee,
          occupants: nextOccupants,
          paymentStatus: nextPaymentStatus,
          isPaidThisMonth: isPaid,
        };
        if (nextElecCostOverride === undefined) {
          delete provisionalRoom.elecCostOverride;
        }
        if (nextCustomWaterPrice === undefined) {
          delete provisionalRoom.customWaterPrice;
        }
        if (nextWaterCostOverride === undefined) {
          delete provisionalRoom.waterCostOverride;
        }
        const calc = calculateRoomMonthlyTotal(provisionalRoom, targetBuilding);
        const mergedRoom: Room = stripUndefined({
          ...provisionalRoom,
          paidAmount: isPaid ? calc.total : 0,
        });

        const invoice = buildInvoiceForRoom(mergedRoom, targetBuilding, targetMonthKey);
        const existingHist = existingHistoryByRoomMonth.get(existingRoom.id);
        const historyId =
          existingHist?.id ||
          `hist_${existingRoom.id}_inv_${targetMonthKey.replace('-', '')}`;

        const historyEntry: RoomHistoryRecord = stripUndefined({
          id: historyId,
          ownerId: invoice.ownerId,
          buildingId: invoice.buildingId,
          roomId: invoice.roomId,
          roomCode: invoice.roomCode,
          type: 'invoice' as const,
          occurredAt: todayStr,
          createdAt: existingHist?.createdAt || nowIso,
          monthKey: targetMonthKey,
          rentPrice: invoice.rentPrice,
          elecOld: invoice.elecOld,
          elecNew: invoice.elecNew,
          elecUsed: invoice.elecUsed,
          elecCost: invoice.elecCost,
          elecCostOverride: invoice.elecCostOverride,
          waterMode: invoice.waterMode,
          waterBillingMode: invoice.waterBillingMode,
          waterBillingType: invoice.waterBillingType,
          customWaterPrice: invoice.customWaterPrice,
          waterOld: invoice.waterOld,
          waterNew: invoice.waterNew,
          waterUsed: invoice.waterUsed,
          waterQuota: invoice.waterQuota,
          waterUnitPriceOverride: invoice.waterUnitPriceOverride,
          waterCost: invoice.waterCost,
          waterCostOverride: invoice.waterCostOverride,
          serviceFee: invoice.serviceFee,
          parkingFee: invoice.parkingFee,
          occupants: invoice.occupants,
          totalAmount: invoice.totalAmount,
          paymentStatus: invoice.paymentStatus,
          paidAt: isPaid ? todayStr : '',
        });

        updatedRoomsMap.set(mergedRoom.id, mergedRoom);
        newInvoices.push(invoice);
        newHistories.push(historyEntry);
      });

      if (updatedRoomsMap.size === 0) return;

      const invoicesById = new Map(newInvoices.map((inv) => [inv.id, inv]));
      const historiesById = new Map(newHistories.map((h) => [h.id, h]));

      setData((prev) => {
        const mergedInvoices = prev.invoices.map(
          (inv) => invoicesById.get(inv.id) || inv
        );
        const existingInvIds = new Set(prev.invoices.map((i) => i.id));
        const addedInvoices = newInvoices.filter((inv) => !existingInvIds.has(inv.id));

        const mergedHistories = prev.roomHistories.map(
          (h) => historiesById.get(h.id) || h
        );
        const existingHistIds = new Set(prev.roomHistories.map((h) => h.id));
        const addedHistories = newHistories.filter((h) => !existingHistIds.has(h.id));

        return {
          ...prev,
          rooms: prev.rooms.map((r) => updatedRoomsMap.get(r.id) || r),
          invoices: [...addedInvoices, ...mergedInvoices],
          roomHistories: [...addedHistories, ...mergedHistories],
        };
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string; payload: Record<string, unknown> }> = [];
        updatedRoomsMap.forEach((rm) => {
          ops.push({
            col: FIRESTORE_COLLECTIONS.rooms,
            id: rm.id,
            payload: stripUndefined({ ...rm }),
          });
        });
        newInvoices.forEach((inv) => {
          ops.push({
            col: FIRESTORE_COLLECTIONS.invoices,
            id: inv.id,
            payload: stripUndefined({ ...inv }),
          });
        });
        newHistories.forEach((hist) => {
          ops.push({
            col: FIRESTORE_COLLECTIONS.room_histories,
            id: hist.id,
            payload: stripUndefined({ ...hist }),
          });
        });

        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const chunk = ops.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((op) => {
            batch.set(doc(db, op.col, op.id), {
              ...op.payload,
              _updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        endWrite();
        // Auto-sync monthly electricity income doc per affected building
        if (newInvoices.length > 0) {
          const newInvMap = new Map(newInvoices.map((inv) => [inv.id, inv]));
          const combinedInvoices = [
            ...newInvoices,
            ...dataRef.current.invoices.filter((inv) => !newInvMap.has(inv.id)),
          ];
          const affectedBldIds = Array.from(new Set(newInvoices.map((inv) => inv.buildingId)));
          affectedBldIds.forEach((bId) => {
            const bldObj = dataRef.current.buildings.find((b) => b.id === bId);
            if (bldObj) {
              const monthsForBld = newInvoices
                .filter((inv) => inv.buildingId === bId)
                .map((inv) => inv.monthKey);
              void syncBuildingElectricityIncomeDocs(bldObj, monthsForBld, combinedInvoices);
            }
          });
        }
        showToast(
          toastLabel ||
            `Đã chốt sổ ${updatedRoomsMap.size} phòng (kỳ ${targetMonthKey}) lên Cloud`
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.buildings, data.rooms, data.roomHistories, beginWrite, endWrite, showToast, syncBuildingElectricityIncomeDocs]
  );

  const addExpense = useCallback(
    async (expense: Expense) => {
      if (!canEditFinance(activeAccount)) {
        showToast('Chỉ tài khoản admin trở lên mới được thêm khoản thu / chi.');
        return;
      }
      const derivedMonthKey =
        expense.monthKey && /^\d{4}-\d{2}$/.test(expense.monthKey)
          ? expense.monthKey
          : expense.expenseDate && /^\d{4}-\d{2}/.test(expense.expenseDate)
            ? expense.expenseDate.slice(0, 7)
            : buildCurrentMonthKey();
      const entryType = expense.entryType === 'income' ? 'income' : 'expense';
      const clean: Expense = stripUndefined({
        ...expense,
        ownerId: expense.ownerId || DEFAULT_OWNER_ID,
        title: clampStr(expense.title.trim(), LIMITS.TITLE_MAX),
        amount: Math.max(0, Math.round(Number(expense.amount) || 0)),
        expenseDate: clampStr(expense.expenseDate, LIMITS.DATE_MAX),
        monthKey: derivedMonthKey,
        entryType,
        sourceType: expense.sourceType || 'manual',
        note: expense.note !== undefined ? clampStr(expense.note.trim(), LIMITS.NOTE_MAX) : undefined,
      });

      setData((prev) => ({
        ...prev,
        expenses: [clean, ...prev.expenses],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.expenses, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(entryType === 'income' ? 'Đã thêm khoản thu' : 'Đã thêm khoản chi phí');
      } catch (err) {
        endWrite(err);
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const updateExpense = useCallback(
    async (
      expenseId: string,
      patch: Partial<Expense>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canEditFinance(activeAccount)) {
        return { ok: false, error: 'Chỉ tài khoản admin trở lên mới được sửa khoản thu / chi.' };
      }
      const target = dataRef.current.expenses.find((e) => e.id === expenseId);
      if (!target) {
        return { ok: false, error: 'Không tìm thấy khoản thu / chi.' };
      }

      const isMaintenanceRow =
        target.sourceType === 'maintenance' ||
        Boolean(target.sourceReportId) ||
        Boolean(target.maintenanceId) ||
        target.id.startsWith('exp_mr_');
      const isMaintOverride = isMaintenanceRow && Boolean(patch.overrideMaintenance);

      const nextAmount = Math.max(
        0,
        Math.round(Number(patch.amount ?? target.amount) || 0)
      );
      if (nextAmount === 0 && !isMaintOverride) {
        setData((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expenseId),
        }));
        beginWrite();
        try {
          await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.expenses, expenseId));
          endWrite();
          showToast('Số tiền bằng 0 — đã gỡ dòng khỏi báo cáo');
          return { ok: true };
        } catch (err) {
          setData((prev) => ({ ...prev, expenses: [target, ...prev.expenses] }));
          endWrite(err);
          return { ok: false, error: formatFirestoreErrorMessage(err) };
        }
      }

      const nextExpenseDate = clampStr(patch.expenseDate ?? target.expenseDate, LIMITS.DATE_MAX);
      const nextMonthKey =
        patch.monthKey && /^\d{4}-\d{2}$/.test(patch.monthKey)
          ? patch.monthKey
          : nextExpenseDate && /^\d{4}-\d{2}/.test(nextExpenseDate)
            ? nextExpenseDate.slice(0, 7)
            : target.monthKey;

      const updated: Expense = stripUndefined({
        ...target,
        ...patch,
        id: target.id,
        ownerId: target.ownerId,
        buildingId: target.buildingId,
        title: clampStr((patch.title ?? target.title).trim(), LIMITS.TITLE_MAX),
        amount: nextAmount,
        expenseDate: nextExpenseDate,
        monthKey: nextMonthKey,
        note:
          patch.note !== undefined
            ? clampStr(patch.note.trim(), LIMITS.NOTE_MAX)
            : target.note,
      });

      const linkedReportId = updated.maintenanceId || updated.sourceReportId;
      const shouldSyncReport = Boolean(linkedReportId && !isMaintOverride);
      const originalMaintAmount = isMaintOverride
        ? (() => {
            if (target.autoOriginalAmount !== undefined) return target.autoOriginalAmount;
            const rep = linkedReportId
              ? dataRef.current.maintenanceReports.find((r) => r.id === linkedReportId)
              : undefined;
            if (rep) {
              return Math.max(
                0,
                Math.round(
                  Number(
                    rep.totalCost ??
                      (Number(rep.materialCost) || 0) + (Number(rep.laborCost) || 0)
                  ) || 0
                )
              );
            }
            return target.amount;
          })()
        : updated.autoOriginalAmount;

      const finalUpdated: Expense = isMaintOverride
        ? stripUndefined({
            ...updated,
            overrideMaintenance: true,
            autoOriginalAmount: originalMaintAmount,
          })
        : updated;

      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === expenseId ? finalUpdated : e)),
        maintenanceReports: shouldSyncReport
          ? prev.maintenanceReports.map((r) =>
              r.id === linkedReportId
                ? {
                    ...r,
                    totalCost: finalUpdated.amount,
                    expenseMonthKey: finalUpdated.monthKey || r.expenseMonthKey,
                  }
                : r
            )
          : prev.maintenanceReports,
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.expenses, expenseId),
          { ...finalUpdated, _updatedAt: serverTimestamp() },
          { merge: true }
        );
        if (shouldSyncReport && linkedReportId) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.maintenance_reports, linkedReportId),
            {
              totalCost: finalUpdated.amount,
              expenseMonthKey: finalUpdated.monthKey || null,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();
        showToast(
          isMaintOverride
            ? 'Đã ghi đè chi phí bảo trì & đồng bộ báo cáo'
            : 'Đã cập nhật & đồng bộ báo cáo'
        );
        return { ok: true };
      } catch (err) {
        setData((prev) => ({
          ...prev,
          expenses: prev.expenses.map((e) => (e.id === expenseId ? target : e)),
        }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      if (!canEditFinance(activeAccount)) {
        showToast('Chỉ tài khoản admin trở lên mới được xóa khoản thu / chi.');
        return;
      }
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== expenseId),
      }));

      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.expenses, expenseId));
        endWrite();
        showToast('Đã xóa khoản thu / chi');
      } catch (err) {
        endWrite(err);
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const saveResidence = useCallback(
    async (record: ResidenceRecord, isNew: boolean): Promise<boolean> => {
      const currentRooms = dataRef.current.rooms;
      const currentResidences = dataRef.current.residences;
      const previousRes = !isNew
        ? currentResidences.find((r) => r.id === record.id)
        : undefined;
      const contractRefs = getResidenceContractRefs(record)
        .map((u) => clampStr(u, LIMITS.URL_MAX))
        .filter(Boolean)
        .slice(0, 12);
      const rawMemberId =
        typeof record.memberId === 'string' && record.memberId.trim()
          ? clampStr(record.memberId.trim(), 64)
          : previousRes?.memberId
            ? clampStr(previousRes.memberId.trim(), 64)
            : undefined;

      const cleanDraft: ResidenceRecord = {
        ...record,
        ownerId: record.ownerId || DEFAULT_OWNER_ID,
        roomCode: clampStr(record.roomCode.trim(), LIMITS.CODE_MAX),
        memberId: rawMemberId,
        tenantName: clampStr(record.tenantName.trim(), LIMITS.NAME_MAX),
        cccdNumber: clampStr(record.cccdNumber.trim(), 24),
        phone: clampStr(record.phone.trim(), LIMITS.PHONE_MAX),
        registeredDate: clampStr(record.registeredDate.trim(), LIMITS.DATE_MAX),
        expiryDate: clampStr(record.expiryDate.trim(), LIMITS.DATE_MAX),
        cccdFrontRef: clampStr(record.cccdFrontRef.trim(), LIMITS.URL_MAX),
        cccdBackRef: clampStr(record.cccdBackRef.trim(), LIMITS.URL_MAX),
        contractRef: contractRefs[0] || '',
        contractRefs,
        note: clampStr(record.note.trim(), LIMITS.NOTE_MAX),
        profileCompleted:
          record.status === 'registered' ? Boolean(record.profileCompleted) : false,
      };

      const targetRoom = currentRooms.find((rm) => rm.id === cleanDraft.roomId);
      let updatedRoom: Room | null = null;
      let syncedMember = false;

      if (targetRoom) {
        const nextMembers = [...(targetRoom.members || [])].map((m, idx) =>
          sanitizeRoomMember(m, `mem_${targetRoom.id}_${idx + 1}`)
        );
        const matchIdx = findMatchingMemberForResidence(nextMembers, cleanDraft, previousRes);
        let matchedIsRep = false;
        let syncedRepName = targetRoom.tenantName;
        let syncedRepPhone = targetRoom.tenantPhone;

        if (matchIdx >= 0) {
          const existing = nextMembers[matchIdx];
          const phoneClearedExplicitly = Boolean(
            previousRes && previousRes.phone.trim() && !cleanDraft.phone
          );
          const nextPhone =
            cleanDraft.phone || phoneClearedExplicitly ? cleanDraft.phone : existing.phone;
          const nextName = cleanDraft.tenantName || existing.fullName;
          const cccdClearedExplicitly = Boolean(
            previousRes && previousRes.cccdNumber.trim() && !cleanDraft.cccdNumber
          );
          const nextCccd =
            cleanDraft.cccdNumber || cccdClearedExplicitly
              ? cleanDraft.cccdNumber || undefined
              : existing.cccdNumber;

          nextMembers[matchIdx] = stripUndefined({
            ...existing,
            fullName: nextName,
            phone: nextPhone,
            cccdNumber: nextCccd,
            residenceStatus: cleanDraft.status,
            residenceRegisteredDate: cleanDraft.registeredDate || undefined,
            residenceExpiryDate: cleanDraft.expiryDate || undefined,
          });
          cleanDraft.memberId = existing.id;
          matchedIsRep = Boolean(existing.isRepresentative || matchIdx === 0);
          if (matchedIsRep) {
            syncedRepName = nextName;
            syncedRepPhone = nextPhone;
          }
          syncedMember = true;
        } else if (cleanDraft.tenantName) {
          const newMemberId = cleanDraft.memberId || createSafeId('mem');
          const isFirst = nextMembers.length === 0;
          nextMembers.push(
            stripUndefined({
              id: newMemberId,
              fullName: cleanDraft.tenantName,
              phone: cleanDraft.phone,
              vehicleType: 'Không có xe',
              licensePlate: '',
              isRepresentative: isFirst,
              cccdNumber: cleanDraft.cccdNumber || undefined,
              residenceStatus: cleanDraft.status,
              residenceRegisteredDate: cleanDraft.registeredDate || undefined,
              residenceExpiryDate: cleanDraft.expiryDate || undefined,
            })
          );
          cleanDraft.memberId = newMemberId;
          matchedIsRep = isFirst;
          if (isFirst) {
            syncedRepName = cleanDraft.tenantName;
            syncedRepPhone = cleanDraft.phone;
          }
          syncedMember = true;
        }

        const shouldOccupy =
          targetRoom.status === 'vacant' &&
          nextMembers.some((m) => m.fullName.trim().length > 0);
        const nextRoomExpiry =
          matchedIsRep || !targetRoom.residenceExpiry
            ? cleanDraft.expiryDate
            : targetRoom.residenceExpiry;

        updatedRoom = stripUndefined({
          ...targetRoom,
          status: shouldOccupy ? 'occupied' : targetRoom.status,
          seoEnabled: shouldOccupy ? false : targetRoom.seoEnabled,
          tenantName: syncedRepName,
          tenantPhone: syncedRepPhone,
          members: nextMembers,
          occupants: nextMembers.length > 0 ? nextMembers.length : targetRoom.occupants,
          vehicleCount:
            nextMembers.length > 0 ? countRoomVehicles(nextMembers) : targetRoom.vehicleCount,
          residenceExpiry: nextRoomExpiry,
        });
      }

      const clean: ResidenceRecord = stripUndefined(cleanDraft);

      if (!checkPayloadSize(clean)) {
        return false;
      }
      if (updatedRoom && !checkPayloadSize(updatedRoom)) {
        return false;
      }

      setData((prev) => {
        const exists = prev.residences.some((r) => r.id === clean.id);
        const nextState: WorkspaceData = {
          ...prev,
          residences: exists
            ? prev.residences.map((r) => (r.id === clean.id ? clean : r))
            : [clean, ...prev.residences],
          rooms: prev.rooms.map((rm) =>
            rm.id === clean.roomId
              ? updatedRoom ?? { ...rm, residenceExpiry: clean.expiryDate }
              : rm
          ),
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.residents, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        if (clean.roomId) {
          if (updatedRoom) {
            batch.set(
              doc(db, FIRESTORE_COLLECTIONS.rooms, clean.roomId),
              {
                ...updatedRoom,
                _updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } else {
            batch.update(doc(db, FIRESTORE_COLLECTIONS.rooms, clean.roomId), {
              residenceExpiry: clean.expiryDate,
              _updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        endWrite();
        showToast(
          isNew
            ? syncedMember
              ? 'Đã thêm hồ sơ tạm trú & đồng bộ thành viên phòng'
              : 'Đã thêm hồ sơ tạm trú'
            : syncedMember
              ? 'Đã cập nhật hồ sơ & đồng bộ thành viên phòng'
              : 'Đã cập nhật hồ sơ & giấy tờ'
        );
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const completeResidenceAlert = useCallback(
    async (params: { roomId: string; residenceId?: string; note?: string }) => {
      const targetRoom = data.rooms.find((rm) => rm.id === params.roomId);
      const existingRes =
        (params.residenceId
          ? data.residences.find((r) => r.id === params.residenceId)
          : undefined) || data.residences.find((r) => r.roomId === params.roomId);

      if (!targetRoom && !existingRes) return;

      const todayStr = new Date().toISOString().slice(0, 10);
      const addOneYearFromToday = () => {
        const d = new Date();
        const next = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
        const y = next.getFullYear();
        const m = String(next.getMonth() + 1).padStart(2, '0');
        const day = String(next.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      };

      const candidateExpiry =
        existingRes?.expiryDate || targetRoom?.residenceExpiry || '';
      const candidateDays = getDaysUntil(candidateExpiry);
      const contractDays = targetRoom?.contractEnd
        ? getDaysUntil(targetRoom.contractEnd)
        : null;

      const nextExpiry =
        candidateExpiry && candidateDays !== null && candidateDays > 15
          ? candidateExpiry
          : targetRoom?.contractEnd && contractDays !== null && contractDays > 15
            ? targetRoom.contractEnd
            : addOneYearFromToday();

      const resolvedTenantName =
        existingRes?.tenantName ||
        targetRoom?.tenantName ||
        targetRoom?.members?.[0]?.fullName ||
        'Khách thuê';

      const completedNote = clampStr(
        (
          params.note ||
          existingRes?.note ||
          `Đã hoàn tất thủ tục tạm trú & bổ sung hồ sơ ngày ${todayStr}.`
        ).trim(),
        LIMITS.NOTE_MAX
      );

      const existingContractRefs = getResidenceContractRefs(existingRes);
      const upsertedRes: ResidenceRecord = stripUndefined({
        id: existingRes?.id || createSafeId('res'),
        ownerId:
          existingRes?.ownerId || targetRoom?.ownerId || DEFAULT_OWNER_ID,
        buildingId: existingRes?.buildingId || targetRoom?.buildingId || '',
        roomId: targetRoom?.id || existingRes?.roomId || params.roomId,
        roomCode: clampStr(
          (targetRoom?.code || existingRes?.roomCode || 'Phòng').trim(),
          LIMITS.CODE_MAX
        ),
        memberId: existingRes?.memberId || targetRoom?.members?.[0]?.id || undefined,
        tenantName: clampStr(resolvedTenantName.trim(), LIMITS.NAME_MAX),
        cccdNumber: clampStr((existingRes?.cccdNumber || '').trim(), 24),
        phone: clampStr(
          (
            existingRes?.phone ||
            targetRoom?.tenantPhone ||
            targetRoom?.members?.[0]?.phone ||
            ''
          ).trim(),
          LIMITS.PHONE_MAX
        ),
        status: 'registered',
        registeredDate: existingRes?.registeredDate || todayStr,
        expiryDate: nextExpiry,
        cccdFrontRef: existingRes?.cccdFrontRef || '',
        cccdBackRef: existingRes?.cccdBackRef || '',
        contractRef: existingContractRefs[0] || '',
        contractRefs: existingContractRefs,
        note: completedNote,
        profileCompleted: true,
        completedAt: todayStr,
      });

      const updatedRoom: Room | null = targetRoom
        ? (() => {
            const nextMembers = [...(targetRoom.members || [])].map((m, idx) =>
              sanitizeRoomMember(m, `mem_${targetRoom.id}_${idx + 1}`)
            );
            const mIdx = findMatchingMemberForResidence(nextMembers, upsertedRes, existingRes);
            if (mIdx >= 0) {
              nextMembers[mIdx] = stripUndefined({
                ...nextMembers[mIdx],
                residenceStatus: 'registered' as const,
                residenceRegisteredDate: upsertedRes.registeredDate || undefined,
                residenceExpiryDate: nextExpiry || undefined,
              });
            }
            return stripUndefined({
              ...targetRoom,
              members: nextMembers,
              residenceExpiry: nextExpiry,
              contractStart:
                targetRoom.contractStart?.trim() ||
                existingRes?.registeredDate ||
                todayStr,
            });
          })()
        : null;

      const historyEntry: RoomHistoryRecord = stripUndefined({
        id: createSafeId('hist'),
        ownerId: upsertedRes.ownerId,
        buildingId: upsertedRes.buildingId,
        roomId: upsertedRes.roomId,
        roomCode: upsertedRes.roomCode,
        type: 'contract_residence',
        occurredAt: todayStr,
        createdAt: new Date().toISOString(),
        tenantName: upsertedRes.tenantName,
        content: `Đã hoàn tất thủ tục tạm trú & hồ sơ CCCD cho ${upsertedRes.tenantName} (hạn tạm trú đến ${nextExpiry}).`,
        handler: activeAccount.fullName,
      });

      setData((prev) => {
        const resExists = prev.residences.some((r) => r.id === upsertedRes.id);
        return {
          ...prev,
          residences: resExists
            ? prev.residences.map((r) => (r.id === upsertedRes.id ? upsertedRes : r))
            : [upsertedRes, ...prev.residences],
          rooms: updatedRoom
            ? prev.rooms.map((rm) => (rm.id === updatedRoom.id ? updatedRoom : rm))
            : prev.rooms,
          roomHistories: [historyEntry, ...prev.roomHistories],
        };
      });

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.residents, upsertedRes.id),
          {
            ...upsertedRes,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        if (updatedRoom) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.rooms, updatedRoom.id),
            {
              ...updatedRoom,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.room_histories, historyEntry.id),
          {
            ...historyEntry,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await batch.commit();
        endWrite();
        showToast(
          `Đã hoàn tất hồ sơ tạm trú phòng ${upsertedRes.roomCode} & đồng bộ Cloud`
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, data.residences, activeAccount.fullName, beginWrite, endWrite, showToast]
  );

  const renewRoomContract = useCallback(
    async (params: {
      roomId: string;
      contractEnd: string;
      contractStart?: string;
    }) => {
      const targetRoom = data.rooms.find((rm) => rm.id === params.roomId);
      if (!targetRoom) return;

      const todayStr = new Date().toISOString().slice(0, 10);
      const nextEnd = clampStr(params.contractEnd.trim(), LIMITS.DATE_MAX);
      const nextStart = clampStr(
        (params.contractStart ?? targetRoom.contractStart ?? todayStr).trim() ||
          todayStr,
        LIMITS.DATE_MAX
      );

      const renewedDaysLeft = nextEnd ? getDaysUntil(nextEnd) : null;
      const updatedRoom: Room = stripUndefined({
        ...targetRoom,
        status: 'occupied',
        contractStart: nextStart,
        contractEnd: nextEnd,
        renewalConfirmed: renewedDaysLeft !== null && renewedDaysLeft <= 30,
        newTenantDeposited: false,
      });

      const resolvedTenant =
        targetRoom.tenantName ||
        targetRoom.members?.[0]?.fullName ||
        'Khách thuê';

      const historyEntry: RoomHistoryRecord = stripUndefined({
        id: createSafeId('hist'),
        ownerId: updatedRoom.ownerId || DEFAULT_OWNER_ID,
        buildingId: updatedRoom.buildingId,
        roomId: updatedRoom.id,
        roomCode: updatedRoom.code,
        type: 'contract_residence',
        occurredAt: todayStr,
        createdAt: new Date().toISOString(),
        tenantName: resolvedTenant,
        contractStart: nextStart,
        contractEnd: nextEnd,
        content: `Đã gia hạn / cập nhật hợp đồng phòng ${updatedRoom.code} (${resolvedTenant}) đến ngày ${nextEnd}.`,
        handler: activeAccount.fullName,
      });

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((rm) => (rm.id === updatedRoom.id ? updatedRoom : rm)),
        roomHistories: [historyEntry, ...prev.roomHistories],
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.rooms, updatedRoom.id),
          {
            ...updatedRoom,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.room_histories, historyEntry.id),
          {
            ...historyEntry,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await batch.commit();
        endWrite();
        showToast(
          `Đã gia hạn hợp đồng phòng ${updatedRoom.code} đến ${nextEnd}`
        );
      } catch (err) {
        endWrite(err);
      }
    },
    [data.rooms, activeAccount.fullName, beginWrite, endWrite, showToast]
  );

  const deleteResidence = useCallback(
    async (residenceId: string) => {
      const targetRes = dataRef.current.residences.find((r) => r.id === residenceId);
      const targetRoom = targetRes
        ? dataRef.current.rooms.find((rm) => rm.id === targetRes.roomId)
        : undefined;
      let updatedRoom: Room | null = null;
      if (targetRes && targetRoom && (targetRoom.members || []).length > 0) {
        const nextMembers = [...targetRoom.members];
        const mIdx = findMatchingMemberForResidence(nextMembers, targetRes);
        if (mIdx >= 0) {
          nextMembers[mIdx] = stripUndefined({
            ...nextMembers[mIdx],
            residenceStatus: undefined,
            residenceRegisteredDate: undefined,
            residenceExpiryDate: undefined,
          });
          updatedRoom = stripUndefined({
            ...targetRoom,
            members: nextMembers,
          });
        }
      }

      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          residences: prev.residences.filter((r) => r.id !== residenceId),
          rooms: updatedRoom
            ? prev.rooms.map((rm) => (rm.id === updatedRoom!.id ? updatedRoom! : rm))
            : prev.rooms,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, FIRESTORE_COLLECTIONS.residents, residenceId));
        if (updatedRoom) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.rooms, updatedRoom.id),
            {
              ...updatedRoom,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();
        endWrite();
        showToast('Đã xóa hồ sơ tạm trú');
      } catch (err) {
        endWrite(err);
      }
    },
    [beginWrite, endWrite, showToast]
  );

  const saveAsset = useCallback(
    async (asset: AssetItem, isNew: boolean) => {
      const clean: AssetItem = stripUndefined({
        ...asset,
        ownerId: asset.ownerId || DEFAULT_OWNER_ID,
        roomCode: clampStr(asset.roomCode.trim(), LIMITS.CODE_MAX),
        name: clampStr(asset.name.trim(), LIMITS.NAME_MAX),
        category: clampStr(asset.category.trim(), LIMITS.CATEGORY_MAX),
        quantity: Math.max(0, Math.floor(Number(asset.quantity) || 0)),
        note: clampStr(asset.note.trim(), LIMITS.NOTE_MAX),
      });

      setData((prev) => ({
        ...prev,
        assets: isNew
          ? [clean, ...prev.assets]
          : prev.assets.map((a) => (a.id === clean.id ? clean : a)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.assets, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(isNew ? 'Đã thêm tài sản mới' : 'Đã cập nhật thông tin tài sản');
      } catch (err) {
        endWrite(err);
      }
    },
    [beginWrite, endWrite, showToast]
  );

  const saveAssetsBatch = useCallback(
    async (items: { asset: AssetItem; isNew: boolean }[]): Promise<boolean> => {
      if (items.length === 0) return true;

      const normalized = items.map(({ asset, isNew }) => ({
        isNew,
        clean: stripUndefined({
          ...asset,
          id: asset.id || createSafeId('ast'),
          ownerId: asset.ownerId || DEFAULT_OWNER_ID,
          roomCode: clampStr(asset.roomCode.trim(), LIMITS.CODE_MAX),
          name: clampStr(asset.name.trim(), LIMITS.NAME_MAX),
          category: clampStr(asset.category.trim(), LIMITS.CATEGORY_MAX),
          quantity: Math.max(0, Math.floor(Number(asset.quantity) || 0)),
          note: clampStr((asset.note || '').trim(), LIMITS.NOTE_MAX),
        }) as AssetItem,
      }));

      setData((prev) => {
        const nextMap = new Map<string, AssetItem>();
        prev.assets.forEach((a) => nextMap.set(a.id, a));
        const added: AssetItem[] = [];
        normalized.forEach(({ clean, isNew }) => {
          if (isNew && !nextMap.has(clean.id)) {
            added.push(clean);
            nextMap.set(clean.id, clean);
          } else {
            nextMap.set(clean.id, clean);
          }
        });
        const updatedExisting = prev.assets.map((a) => nextMap.get(a.id) || a);
        return {
          ...prev,
          assets: [...added, ...updatedExisting],
        };
      });

      beginWrite();
      try {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < normalized.length; i += CHUNK_SIZE) {
          const chunk = normalized.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach(({ clean }) => {
            batch.set(
              doc(db, FIRESTORE_COLLECTIONS.assets, clean.id),
              {
                ...clean,
                _updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          });
          await batch.commit();
        }
        endWrite();
        const addedCount = normalized.filter((n) => n.isNew).length;
        const editedCount = normalized.length - addedCount;
        if (addedCount > 0 && editedCount > 0) {
          showToast(`Đã lưu ${addedCount} tài sản mới & cập nhật ${editedCount} dòng`);
        } else if (addedCount > 0) {
          showToast(`Đã thêm ${addedCount} tài sản mới`);
        } else {
          showToast(`Đã cập nhật ${editedCount} tài sản`);
        }
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [beginWrite, endWrite, showToast]
  );

  const updateAssetCondition = useCallback(
    async (assetId: string, condition: AssetItem['condition'], note: string) => {
      const cleanNote = clampStr(note.trim(), LIMITS.NOTE_MAX);
      const targetAsset = data.assets.find((a) => a.id === assetId);

      setData((prev) => ({
        ...prev,
        assets: prev.assets.map((a) =>
          a.id === assetId ? { ...a, condition, note: cleanNote } : a
        ),
      }));

      beginWrite();
      try {
        if (targetAsset) {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.assets, assetId),
            stripUndefined({
              ...targetAsset,
              condition,
              note: cleanNote,
              _updatedAt: serverTimestamp(),
            }),
            { merge: true }
          );
        } else {
          await updateDoc(doc(db, FIRESTORE_COLLECTIONS.assets, assetId), {
            condition,
            note: cleanNote,
            _updatedAt: serverTimestamp(),
          });
        }
        endWrite();
        showToast('Đã cập nhật tình trạng tài sản');
      } catch (err) {
        endWrite(err);
      }
    },
    [data.assets, beginWrite, endWrite, showToast]
  );

  const deleteAsset = useCallback(
    async (assetId: string) => {
      setData((prev) => ({
        ...prev,
        assets: prev.assets.filter((a) => a.id !== assetId),
      }));

      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.assets, assetId));
        endWrite();
        showToast('Đã xóa tài sản');
      } catch (err) {
        endWrite(err);
      }
    },
    [beginWrite, endWrite, showToast]
  );

  const copyRoomAssetsBatch = useCallback(
    async (input: {
      targetRoomIds: string[];
      sourceItems: Array<
        Pick<AssetItem, 'name' | 'category' | 'quantity' | 'condition' | 'note'>
      >;
      mode: 'append' | 'overwrite';
    }): Promise<boolean> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        showToast('Chỉ tài khoản quản trị mới được sao chép tài sản hàng loạt');
        return false;
      }

      const cleanItems = input.sourceItems
        .map((item) => ({
          name: clampStr((item.name || '').trim(), LIMITS.NAME_MAX),
          category: clampStr((item.category || '').trim(), LIMITS.CATEGORY_MAX),
          quantity: Math.max(0, Math.floor(Number(item.quantity) || 0)),
          condition: item.condition,
          note: clampStr((item.note || '').trim(), LIMITS.NOTE_MAX),
        }))
        .filter((item) => item.name.length > 0);

      if (cleanItems.length === 0) {
        showToast('Chưa chọn món tài sản nào để sao chép');
        return false;
      }

      const uniqueTargetIds = Array.from(new Set(input.targetRoomIds.filter(Boolean)));
      const targetRooms = uniqueTargetIds
        .map((id) => data.rooms.find((r) => r.id === id))
        .filter((r): r is Room => Boolean(r));

      if (targetRooms.length === 0) {
        showToast('Vui lòng chọn ít nhất 1 phòng đích hợp lệ');
        return false;
      }

      const targetIdSet = new Set(targetRooms.map((r) => r.id));
      const deleteIds =
        input.mode === 'overwrite'
          ? data.assets
              .filter((a) => a.scope === 'room' && targetIdSet.has(a.roomId))
              .map((a) => a.id)
          : [];

      const createdAssets: AssetItem[] = [];
      targetRooms.forEach((room) => {
        cleanItems.forEach((item) => {
          createdAssets.push(
            stripUndefined({
              id: createSafeId('ast'),
              ownerId: DEFAULT_OWNER_ID,
              buildingId: room.buildingId,
              scope: 'room',
              roomId: room.id,
              roomCode: clampStr(room.code.trim(), LIMITS.CODE_MAX),
              name: item.name,
              category: item.category,
              quantity: item.quantity,
              condition: item.condition,
              note: item.note,
            }) as AssetItem
          );
        });
      });

      const deleteIdSet = new Set(deleteIds);
      setData((prev) => ({
        ...prev,
        assets: [
          ...createdAssets,
          ...prev.assets.filter((a) => !deleteIdSet.has(a.id)),
        ],
      }));

      beginWrite();
      try {
        type BatchOp =
          | { kind: 'delete'; id: string }
          | { kind: 'set'; asset: AssetItem };
        const ops: BatchOp[] = [
          ...deleteIds.map((id) => ({ kind: 'delete' as const, id })),
          ...createdAssets.map((asset) => ({ kind: 'set' as const, asset })),
        ];

        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const chunk = ops.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((op) => {
            if (op.kind === 'delete') {
              batch.delete(doc(db, FIRESTORE_COLLECTIONS.assets, op.id));
            } else {
              batch.set(
                doc(db, FIRESTORE_COLLECTIONS.assets, op.asset.id),
                {
                  ...op.asset,
                  _updatedAt: serverTimestamp(),
                },
                { merge: true }
              );
            }
          });
          await batch.commit();
        }
        endWrite();
        showToast(
          `Đã sao chép ${cleanItems.length} món sang ${targetRooms.length} phòng (${
            input.mode === 'overwrite' ? 'ghi đè' : 'thêm vào'
          })`
        );
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [activeAccount, data.rooms, data.assets, beginWrite, endWrite, showToast]
  );

  const saveArchiveDocument = useCallback(
    async (docItem: ArchiveDocument, isNew = true): Promise<boolean> => {
      const clean: ArchiveDocument = stripUndefined({
        ...docItem,
        id: docItem.id || createSafeId('doc'),
        ownerId: docItem.ownerId || DEFAULT_OWNER_ID,
        buildingId: docItem.buildingId || '',
        roomId: docItem.roomId || '',
        roomCode: clampStr((docItem.roomCode || '').trim(), LIMITS.CODE_MAX),
        tenantName: clampStr((docItem.tenantName || '').trim(), LIMITS.NAME_MAX),
        fileName: clampStr((docItem.fileName || 'tai-lieu').trim(), 200),
        mimeType: clampStr(docItem.mimeType || 'application/octet-stream', 120),
        note: clampStr((docItem.note || '').trim(), LIMITS.NOTE_MAX),
        uploadedBy: clampStr((docItem.uploadedBy || activeAccount.fullName).trim(), LIMITS.NAME_MAX),
        createdAt: docItem.createdAt || new Date().toISOString(),
      });

      if (!checkPayloadSize(clean)) {
        return false;
      }

      setData((prev) => ({
        ...prev,
        documents: isNew
          ? [clean, ...prev.documents]
          : prev.documents.map((d) => (d.id === clean.id ? clean : d)),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.documents, clean.id),
          {
            ...clean,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast(isNew ? `Đã lưu hồ sơ "${clean.fileName}"` : `Đã cập nhật "${clean.fileName}"`);
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [activeAccount.fullName, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const saveArchiveDocumentsBatch = useCallback(
    async (docItems: ArchiveDocument[]): Promise<boolean> => {
      if (docItems.length === 0) return true;
      const cleaned = docItems.map((docItem) =>
        stripUndefined({
          ...docItem,
          id: docItem.id || createSafeId('doc'),
          ownerId: docItem.ownerId || DEFAULT_OWNER_ID,
          buildingId: docItem.buildingId || '',
          roomId: docItem.roomId || '',
          roomCode: clampStr((docItem.roomCode || '').trim(), LIMITS.CODE_MAX),
          tenantName: clampStr((docItem.tenantName || '').trim(), LIMITS.NAME_MAX),
          fileName: clampStr((docItem.fileName || 'tai-lieu').trim(), 200),
          mimeType: clampStr(docItem.mimeType || 'application/octet-stream', 120),
          note: clampStr((docItem.note || '').trim(), LIMITS.NOTE_MAX),
          uploadedBy: clampStr((docItem.uploadedBy || activeAccount.fullName).trim(), LIMITS.NAME_MAX),
          createdAt: docItem.createdAt || new Date().toISOString(),
        })
      );

      for (const item of cleaned) {
        if (!checkPayloadSize(item)) return false;
      }

      setData((prev) => ({
        ...prev,
        documents: [...cleaned, ...prev.documents],
      }));

      beginWrite();
      try {
        const CHUNK_SIZE = 100;
        for (let i = 0; i < cleaned.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          cleaned.slice(i, i + CHUNK_SIZE).forEach((item) => {
            batch.set(
              doc(db, FIRESTORE_COLLECTIONS.documents, item.id),
              {
                ...item,
                _updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          });
          await batch.commit();
        }
        endWrite();
        showToast(`Đã tải lên & đồng bộ ${cleaned.length} tệp hồ sơ lên Cloud`);
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [activeAccount.fullName, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const deleteArchiveDocument = useCallback(
    async (docId: string) => {
      const target = data.documents.find((d) => d.id === docId);
      setData((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== docId),
      }));
      if (target?.localFileKey) {
        void deleteLocalFileData(target.localFileKey);
      }

      beginWrite();
      try {
        await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.documents, docId));
        endWrite();
        showToast('Đã xóa tệp khỏi Lưu trữ hồ sơ');
      } catch (err) {
        endWrite(err);
      }
    },
    [data.documents, beginWrite, endWrite, showToast]
  );

  const saveBuildingShareholders = useCallback(
    async (
      buildingId: string,
      totalCapital: number,
      shareholders: BuildingShareholder[]
    ): Promise<boolean> => {
      if (!isSuperAdminAccount(activeAccount) && activeAccount.role !== 'admin') {
        showToast('Chỉ tài khoản Admin mới có quyền chỉnh sửa vốn góp và danh sách cổ đông.');
        return false;
      }
      const target = dataRef.current.buildings.find((b) => b.id === buildingId);
      if (!target) return false;

      const cleanCapital = Math.max(0, Math.round(Number(totalCapital) || 0));
      const seenEntryIds = new Set<string>();
      const cleanShareholders: BuildingShareholder[] = [];
      for (let idx = 0; idx < shareholders.length; idx++) {
        const item = shareholders[idx];
        if (!item || typeof item !== 'object') continue;
        const legacyShId = clampStr(String(item.shareholderId || '').trim(), 128);
        const rawUserId = clampStr(String(item.userId || legacyShId || '').trim(), 128);
        const rawEntryId = clampStr(
          String(item.id || legacyShId || (rawUserId ? `sh_${rawUserId}` : `sh_idx_${idx}`)).trim(),
          128
        );
        let entryId = rawEntryId || `sh_idx_${idx}`;
        if (seenEntryIds.has(entryId)) {
          entryId = `${entryId}_${idx}`;
        }
        seenEntryIds.add(entryId);
        const userId = rawUserId || `unlinked_${entryId}`;
        const contributedAmount = Math.max(0, Math.round(Number(item.contributedAmount) || 0));
        cleanShareholders.push(
          stripUndefined({
            id: entryId,
            userId,
            shareholderId: legacyShId || undefined,
            fullName: clampStr(
              String(item.fullName || item.username || 'Cổ đông').trim(),
              LIMITS.NAME_MAX
            ),
            username: clampStr(String(item.username || '').trim().toLowerCase(), 80),
            contributedAmount,
            percentage: calculateShareholderPercentage(contributedAmount, cleanCapital),
            startMonth: getShareholderStartMonth(item),
            endMonth: (() => {
              const s = getShareholderStartMonth(item);
              const e = normalizeMonthKey(item.endMonth);
              return e && e >= s ? e : undefined;
            })(),
            note: item.note && item.note.trim() ? clampStr(item.note.trim(), LIMITS.NOTE_MAX) : undefined,
            addedAt:
              item.addedAt && item.addedAt.trim()
                ? clampStr(item.addedAt.trim(), 48)
                : new Date().toISOString(),
          })
        );
      }
      const shareholderUserIds = Array.from(new Set(cleanShareholders.map((s) => s.userId).filter(Boolean)));

      const patchPayload = stripUndefined({
        totalCapital: cleanCapital,
        shareholders: cleanShareholders,
        shareholderUserIds,
      });
      if (!checkPayloadSize({ ...target, ...patchPayload })) {
        return false;
      }

      setData((prev) => ({
        ...prev,
        buildings: prev.buildings.map((b) =>
          b.id === buildingId ? { ...b, ...patchPayload } : b
        ),
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.buildings, buildingId),
          {
            ...patchPayload,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        endWrite();
        showToast('Đã lưu vốn đầu tư & danh sách cổ đông lên Cloud');
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [activeAccount, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const cleanupPre2027CashflowData = useCallback(async () => {
    if (!canEditFinance(activeAccount)) {
      const error = 'Chỉ tài khoản Admin trở lên mới có quyền dọn dữ liệu trước năm 2027.';
      showToast(error);
      return { ok: false, deletedExpenses: 0, deletedReports: 0, error };
    }

    const oldExpenses = dataRef.current.expenses.filter((e) => {
      const mk = getLedgerMonthKey(e);
      return /^\d{4}-\d{2}$/.test(mk) && mk < DEFAULT_MIN_REPORT_MONTH;
    });
    const oldReports = dataRef.current.shareholderReports.filter(
      (r) => /^\d{4}-\d{2}$/.test(r.monthKey) && r.monthKey < DEFAULT_MIN_REPORT_MONTH
    );

    if (oldExpenses.length === 0 && oldReports.length === 0) {
      showToast('Không còn dữ liệu Thu – Chi hoặc chốt kỳ nào trước 01/2027.');
      return { ok: true, deletedExpenses: 0, deletedReports: 0 };
    }

    const deleteTargets: Array<{ col: string; id: string }> = [
      ...oldExpenses.map((e) => ({ col: FIRESTORE_COLLECTIONS.expenses, id: e.id })),
      ...oldReports.map((r) => ({ col: FIRESTORE_COLLECTIONS.shareholder_reports, id: r.id })),
    ];
    const oldExpenseIds = new Set(oldExpenses.map((e) => e.id));
    const oldReportIds = new Set(oldReports.map((r) => r.id));

    beginWrite();
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < deleteTargets.length; i += CHUNK_SIZE) {
        const chunk = deleteTargets.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const t of chunk) {
          batch.delete(doc(db, t.col, t.id));
        }
        await batch.commit();
      }
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => !oldExpenseIds.has(e.id)),
        shareholderReports: prev.shareholderReports.filter((r) => !oldReportIds.has(r.id)),
      }));
      endWrite();
      showToast(
        `Đã xóa ${oldExpenses.length} bản ghi Thu – Chi và ${oldReports.length} kỳ chốt trước 01/2027.`
      );
      return {
        ok: true,
        deletedExpenses: oldExpenses.length,
        deletedReports: oldReports.length,
      };
    } catch (err) {
      endWrite(err);
      return {
        ok: false,
        deletedExpenses: 0,
        deletedReports: 0,
        error: formatFirestoreErrorMessage(err),
      };
    }
  }, [activeAccount, beginWrite, endWrite, showToast]);

  const unlockBuildingPeriodsEarly = useCallback(
    async (buildingIds: string[], monthKey: string): Promise<boolean> => {
      if (!canEditFinance(activeAccount)) {
        showToast('Chỉ tài khoản Admin trở lên mới có quyền mở kỳ sớm.');
        return false;
      }
      const cleanMk = normalizeMonthKey(monthKey);
      if (!cleanMk || cleanMk < DEFAULT_MIN_REPORT_MONTH) {
        showToast('Kỳ báo cáo không hợp lệ (chỉ mở được từ 01/2027 trở đi).');
        return false;
      }
      const targetBuildings = dataRef.current.buildings.filter((b) => {
        if (!buildingIds.includes(b.id)) return false;
        const effFrom = getBuildingEffectiveFromMonth(b);
        return cleanMk >= effFrom;
      });
      if (targetBuildings.length === 0) {
        showToast('Không có tòa nhà nào đủ điều kiện mở kỳ này.');
        return false;
      }

      const updatedById = new Map<string, string[]>();
      for (const b of targetBuildings) {
        const nextMonths = normalizeUnlockedMonths([...(b.unlockedMonths || []), cleanMk]);
        updatedById.set(b.id, nextMonths);
      }

      setData((prev) => ({
        ...prev,
        buildings: prev.buildings.map((b) => {
          const next = updatedById.get(b.id);
          return next ? { ...b, unlockedMonths: next } : b;
        }),
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        for (const [bId, nextMonths] of updatedById.entries()) {
          batch.update(doc(db, FIRESTORE_COLLECTIONS.buildings, bId), {
            unlockedMonths: nextMonths,
            _updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        endWrite();
        showToast(
          `Đã mở kỳ ${cleanMk.slice(5, 7)}/${cleanMk.slice(0, 4)} cho ${targetBuildings.length} tòa nhà.`
        );
        return true;
      } catch (err) {
        endWrite(err);
        return false;
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const saveShareholderMonthlyReport = useCallback(
    async (
      buildingId: string,
      monthKey: string,
      expenses: ShareholderExpenseBreakdown,
      otherExpenseNote: string,
      entries?: ShareholderCashflowEntry[]
    ): Promise<boolean> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        showToast('Chỉ Admin trở lên mới có quyền cập nhật thu/chi vận hành cổ đông.');
        return false;
      }
      if (!buildingId || !/^\d{4}-\d{2}$/.test(monthKey)) {
        return false;
      }
      const reportId = buildShareholderReportId(buildingId, monthKey);
      const existing = dataRef.current.shareholderReports.find(
        (r) => r.id === reportId || (r.buildingId === buildingId && r.monthKey === monthKey)
      );

      let cleanEntries: ShareholderCashflowEntry[] | undefined;
      let cleanExpenses = createEmptyShareholderExpenses();
      let resolvedOtherNote = clampStr((otherExpenseNote || '').trim(), 1000);

      if (Array.isArray(entries)) {
        const validKeys = new Set<string>(SHAREHOLDER_EXPENSE_CATEGORIES.map((c) => c.key));
        cleanEntries = entries
          .map((raw, idx) => {
            const catKey = validKeys.has(String(raw.category))
              ? raw.category
              : 'other';
            const cleanNote = clampStr((raw.note || '').trim(), 1000);
            const amt = Math.max(0, Math.round(Number(raw.amount) || 0));
            return stripUndefined({
              id:
                typeof raw.id === 'string' && raw.id.trim()
                  ? clampStr(raw.id.trim(), 80)
                  : `cf_${idx}_${catKey}`,
              type: raw.type === 'income' ? ('income' as const) : ('expense' as const),
              category: catKey,
              amount: amt,
              note: cleanNote || undefined,
            });
          })
          .filter((e) => e.amount > 0 || Boolean(e.note));

        const summed = sumShareholderCashflowEntries(cleanEntries);
        cleanExpenses = summed.expenseByCategory;
        if (!resolvedOtherNote) {
          resolvedOtherNote = clampStr(
            cleanEntries
              .filter((e) => e.category === 'other' && e.note)
              .map((e) => e.note as string)
              .join(' · '),
            1000
          );
        }
      } else {
        for (const cat of SHAREHOLDER_EXPENSE_CATEGORIES) {
          cleanExpenses[cat.key] = Math.max(0, Math.round(Number(expenses[cat.key]) || 0));
        }
      }

      const cleanReport: ShareholderMonthlyReport = stripUndefined({
        id: existing?.id || reportId,
        ownerId: existing?.ownerId || DEFAULT_OWNER_ID,
        buildingId,
        monthKey,
        expenses: cleanExpenses,
        entries: cleanEntries,
        otherExpenseNote: resolvedOtherNote,
        payouts: existing?.payouts || {},
        updatedAt: new Date().toISOString(),
        updatedBy: activeAccount.fullName || activeAccount.username,
      });

      if (!checkPayloadSize(cleanReport)) return false;

      setData((prev) => ({
        ...prev,
        shareholderReports: prev.shareholderReports.some((r) => r.id === cleanReport.id)
          ? prev.shareholderReports.map((r) => (r.id === cleanReport.id ? cleanReport : r))
          : [...prev.shareholderReports, cleanReport],
      }));

      beginWrite();
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.shareholder_reports, cleanReport.id),
          {
            ...cleanReport,
            _updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setShareholderCloudError(null);
        endWrite();
        showToast(
          `Đã lưu thu/chi vận hành tháng ${monthKey.slice(5)}/${monthKey.slice(0, 4)} lên Cloud`
        );
        return true;
      } catch (err) {
        setShareholderCloudError(formatFirestoreErrorMessage(err));
        endWrite(err);
        return false;
      }
    },
    [activeAccount, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const toggleShareholderPayout = useCallback(
    async (
      buildingId: string,
      monthKey: string,
      shareholderId: string,
      nextStatus: ShareholderPayoutStatus
    ): Promise<boolean> => {
      if (!isSuperAdminAccount(activeAccount) && activeAccount.role !== 'admin') {
        showToast('Chỉ tài khoản Admin mới có quyền cập nhật trạng thái chi trả lợi nhuận.');
        return false;
      }
      if (!buildingId || !shareholderId || !/^\d{4}-\d{2}$/.test(monthKey)) {
        return false;
      }
      const reportId = buildShareholderReportId(buildingId, monthKey);
      const existing = dataRef.current.shareholderReports.find(
        (r) => r.id === reportId || (r.buildingId === buildingId && r.monthKey === monthKey)
      );
      const nowIso = new Date().toISOString();
      const nextPayouts: Record<string, ShareholderPayoutRecord> = {
        ...(existing?.payouts || {}),
        [shareholderId]: stripUndefined({
          status: nextStatus,
          paidAt: nextStatus === 'paid' ? nowIso : undefined,
          updatedBy: activeAccount.fullName || activeAccount.username,
        }),
      };

      const cleanReport: ShareholderMonthlyReport = stripUndefined({
        ...existing,
        id: existing?.id || reportId,
        ownerId: existing?.ownerId || DEFAULT_OWNER_ID,
        buildingId,
        monthKey,
        expenses: existing?.expenses || createEmptyShareholderExpenses(),
        otherExpenseNote: existing?.otherExpenseNote || '',
        payouts: nextPayouts,
        updatedAt: nowIso,
        updatedBy: activeAccount.fullName || activeAccount.username,
      });

      if (!checkPayloadSize(cleanReport)) return false;

      setData((prev) => ({
        ...prev,
        shareholderReports: prev.shareholderReports.some((r) => r.id === cleanReport.id)
          ? prev.shareholderReports.map((r) => (r.id === cleanReport.id ? cleanReport : r))
          : [...prev.shareholderReports, cleanReport],
      }));

      beginWrite();
      try {
        await setDoc(doc(db, FIRESTORE_COLLECTIONS.shareholder_reports, cleanReport.id), {
          ...cleanReport,
          _updatedAt: serverTimestamp(),
        });
        setShareholderCloudError(null);
        endWrite();
        showToast(
          nextStatus === 'paid'
            ? 'Đã đánh dấu Đã chuyển khoản lợi nhuận'
            : 'Đã chuyển trạng thái chi trả về Chưa chi'
        );
        return true;
      } catch (err) {
        setShareholderCloudError(formatFirestoreErrorMessage(err));
        endWrite(err);
        return false;
      }
    },
    [activeAccount, beginWrite, endWrite, checkPayloadSize, showToast]
  );

  const saveMaintenanceReport = useCallback(
    async (input: {
      title: string;
      description: string;
      priority: MaintenancePriority;
      images: string[];
      buildingId?: string;
      roomId?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!isAuthenticated) {
        return { ok: false, error: 'Vui lòng đăng nhập để gửi báo cáo.' };
      }

      const isTenant = isTenantAccount(activeAccount);
      const resolvedBuildingId = isTenant
        ? activeAccount.linkedBuildingId || activeAccount.allowedBuildingIds[0] || ''
        : (input.buildingId || '').trim();
      const resolvedRoomId = isTenant
        ? activeAccount.linkedRoomId || ''
        : (input.roomId || '').trim();

      if (!resolvedBuildingId || !resolvedRoomId) {
        return { ok: false, error: 'Không xác định được phòng của báo cáo sự cố.' };
      }

      const targetBuilding = dataRef.current.buildings.find((b) => b.id === resolvedBuildingId);
      const targetRoom = dataRef.current.rooms.find((r) => r.id === resolvedRoomId);

      const cleanTitle = clampStr((input.title || '').trim(), 160);
      const cleanDesc = clampStr((input.description || '').trim(), 2000);
      if (!cleanTitle) {
        return { ok: false, error: 'Vui lòng nhập tiêu đề sự cố.' };
      }
      if (!cleanDesc) {
        return { ok: false, error: 'Vui lòng nhập mô tả chi tiết sự cố.' };
      }

      const cleanImages = (Array.isArray(input.images) ? input.images : [])
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => u.startsWith('data:image/') || u.startsWith('https://') || u.startsWith('http://'))
        .slice(0, 4);

      const nowIso = new Date().toISOString();
      const report: MaintenanceReport = stripUndefined({
        id: createSafeId('mnt'),
        ownerId: targetRoom?.ownerId || DEFAULT_OWNER_ID,
        buildingId: resolvedBuildingId,
        buildingName: targetBuilding?.name || 'Zin Home',
        roomId: resolvedRoomId,
        roomCode: targetRoom?.code || '',
        memberId: isTenant ? activeAccount.linkedMemberId : undefined,
        reporterAccountId: activeAccount.id,
        reporterName: activeAccount.fullName,
        reporterPhone: activeAccount.phone || '',
        title: cleanTitle,
        description: cleanDesc,
        priority: input.priority || 'medium',
        status: 'pending',
        images: cleanImages,
        adminNote: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (estimateFirestoreDocBytes(report) > MAX_FIRESTORE_DOC_BYTES) {
        return {
          ok: false,
          error: 'Dung lượng ảnh đính kèm vượt quá giới hạn 1 MB của Cloud Firestore. Vui lòng bớt số ảnh.',
        };
      }

      setData((prev) => ({
        ...prev,
        maintenanceReports: [report, ...prev.maintenanceReports],
      }));

      beginWrite();
      try {
        await setDoc(doc(db, FIRESTORE_COLLECTIONS.maintenance_reports, report.id), {
          ...report,
          _updatedAt: serverTimestamp(),
        });
        endWrite();
        showToast('Đã gửi báo cáo sự cố thành công');
        return { ok: true };
      } catch (err) {
        setData((prev) => ({
          ...prev,
          maintenanceReports: prev.maintenanceReports.filter((r) => r.id !== report.id),
        }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [isAuthenticated, activeAccount, beginWrite, endWrite, showToast]
  );

  const updateMaintenanceReportStatus = useCallback(
    async (input: {
      reportId: string;
      status: MaintenanceStatus;
      adminNote?: string;
      repairNote?: string;
      materialCost?: number;
      laborCost?: number;
      totalCost?: number;
      expenseMonthKey?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (
        isTenantAccount(activeAccount) ||
        isSeoRestrictedAccount(activeAccount, activePermissions)
      ) {
        return { ok: false, error: 'Bạn không có quyền cập nhật trạng thái sự cố.' };
      }
      const canManage =
        isAdminOrSuperAdmin(activeAccount) ||
        activePermissions.rooms.edit ||
        activePermissions.assets.edit;
      if (!canManage) {
        return { ok: false, error: 'Tài khoản chưa được cấp quyền xử lý báo cáo sự cố.' };
      }

      const target = dataRef.current.maintenanceReports.find((r) => r.id === input.reportId);
      if (!target) {
        return { ok: false, error: 'Không tìm thấy báo cáo sự cố.' };
      }

      const nowIso = new Date().toISOString();
      const prevExpenses = dataRef.current.expenses;
      const isCompleting = input.status === 'completed';

      const fixedExpenseId = target.expenseId || buildMaintenanceExpenseId(target.id);
      const linkedExistingExpenses = prevExpenses.filter(
        (e) => e.id === fixedExpenseId || e.sourceReportId === target.id
      );

      let cleanRepairNote = target.repairNote;
      let materialCost = target.materialCost;
      let laborCost = target.laborCost;
      let totalCost = target.totalCost;
      let expenseMonthKey = target.expenseMonthKey;
      let nextExpenseId = target.expenseId;
      let expenseToUpsert: Expense | null = null;
      let shouldDeleteLinkedExpenses = false;

      if (isCompleting) {
        const currentMonthKey = buildCurrentMonthKey();
        const rawMonthKey = input.expenseMonthKey ?? target.expenseMonthKey ?? currentMonthKey;
        const resolvedMonthKey = /^\d{4}-\d{2}$/.test(rawMonthKey)
          ? rawMonthKey
          : currentMonthKey;
        const cleanMat = Math.max(0, Math.round(Number(input.materialCost ?? target.materialCost ?? 0) || 0));
        const cleanLab = Math.max(0, Math.round(Number(input.laborCost ?? target.laborCost ?? 0) || 0));
        const computedTotal = cleanMat + cleanLab;
        const repairText = clampStr(
          (input.repairNote ?? target.repairNote ?? input.adminNote ?? target.adminNote ?? '').trim(),
          1000
        );
        const todayIso = nowIso.slice(0, 10);
        const expenseDate =
          resolvedMonthKey === currentMonthKey ? todayIso : `${resolvedMonthKey}-01`;

        cleanRepairNote = repairText;
        materialCost = cleanMat;
        laborCost = cleanLab;
        totalCost = computedTotal;
        expenseMonthKey = resolvedMonthKey;

        const hasMaintOverride = linkedExistingExpenses.some((e) => Boolean(e.overrideMaintenance));
        if (hasMaintOverride) {
          // Keep admin's Cashflow override untouched; report still saves fresh formula totals for restore
          nextExpenseId = fixedExpenseId;
        } else if (computedTotal > 0) {
          nextExpenseId = fixedExpenseId;
          const roomLabel = target.roomCode ? ` P.${target.roomCode}` : '';
          const summaryLabel = repairText || target.title;
          expenseToUpsert = stripUndefined({
            id: fixedExpenseId,
            ownerId: target.ownerId || DEFAULT_OWNER_ID,
            buildingId: target.buildingId,
            title: clampStr(
              `[Bảo trì${roomLabel}] ${summaryLabel} (VT ${formatVND(cleanMat)} + Công ${formatVND(cleanLab)})`,
              200
            ),
            category: 'maintenance',
            amount: computedTotal,
            expenseDate,
            entryType: 'expense',
            sourceType: 'maintenance',
            sourceReportId: target.id,
            maintenanceId: target.id,
            monthKey: resolvedMonthKey,
            materialCost: cleanMat,
            laborCost: cleanLab,
            roomCode: target.roomCode || undefined,
            note: repairText || undefined,
          });
        } else {
          nextExpenseId = undefined;
          shouldDeleteLinkedExpenses = linkedExistingExpenses.length > 0;
        }
      }

      const cleanNote = clampStr(
        (input.adminNote !== undefined
          ? input.adminNote
          : isCompleting
            ? cleanRepairNote || target.adminNote || ''
            : target.adminNote || ''
        ).trim(),
        1000
      );

      const updated: MaintenanceReport = stripUndefined({
        ...target,
        status: input.status,
        adminNote: cleanNote,
        repairNote: cleanRepairNote,
        materialCost,
        laborCost,
        totalCost,
        expenseMonthKey,
        expenseId: nextExpenseId,
        updatedAt: nowIso,
        resolvedAt: isCompleting ? target.resolvedAt || nowIso : undefined,
      });

      setData((prev) => {
        let nextExpenses = prev.expenses;
        if (expenseToUpsert) {
          const exists = prev.expenses.some(
            (e) => e.id === expenseToUpsert!.id || e.sourceReportId === target.id
          );
          if (exists) {
            const replacedIds = new Set<string>();
            nextExpenses = prev.expenses
              .map((e) => {
                if (e.id === expenseToUpsert!.id || e.sourceReportId === target.id) {
                  if (replacedIds.has(expenseToUpsert!.id)) return null;
                  replacedIds.add(expenseToUpsert!.id);
                  return expenseToUpsert!;
                }
                return e;
              })
              .filter((e): e is Expense => e !== null);
          } else {
            nextExpenses = [expenseToUpsert!, ...prev.expenses];
          }
        } else if (shouldDeleteLinkedExpenses) {
          nextExpenses = prev.expenses.filter(
            (e) => e.id !== fixedExpenseId && e.sourceReportId !== target.id
          );
        }

        return {
          ...prev,
          maintenanceReports: prev.maintenanceReports.map((r) =>
            r.id === updated.id ? updated : r
          ),
          expenses: nextExpenses,
        };
      });

      beginWrite();
      try {
        const batch = writeBatch(db);
        const reportPayload: Record<string, unknown> = {
          status: updated.status,
          adminNote: updated.adminNote ?? '',
          updatedAt: updated.updatedAt,
          resolvedAt: updated.resolvedAt ?? null,
          _updatedAt: serverTimestamp(),
        };
        if (isCompleting) {
          reportPayload.repairNote = updated.repairNote ?? '';
          reportPayload.materialCost = updated.materialCost ?? 0;
          reportPayload.laborCost = updated.laborCost ?? 0;
          reportPayload.totalCost = updated.totalCost ?? 0;
          reportPayload.expenseMonthKey = updated.expenseMonthKey ?? null;
          reportPayload.expenseId = updated.expenseId ?? null;
        }
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.maintenance_reports, updated.id),
          reportPayload,
          { merge: true }
        );

        if (expenseToUpsert) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.expenses, expenseToUpsert.id),
            {
              ...expenseToUpsert,
              _updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          // Clean up any legacy duplicate expenses pointing to this report with a different ID
          linkedExistingExpenses.forEach((dup) => {
            if (dup.id !== expenseToUpsert!.id) {
              batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, dup.id));
            }
          });
        } else if (shouldDeleteLinkedExpenses) {
          linkedExistingExpenses.forEach((oldExp) => {
            batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, oldExp.id));
          });
        }

        await batch.commit();
        endWrite();
        if (isCompleting && expenseToUpsert) {
          const [yy, mm] = (expenseToUpsert.monthKey || '').split('-');
          const periodLabel = mm && yy ? `${mm}/${yy}` : '';
          showToast(
            `Đã nghiệm thu & hạch toán ${formatVND(expenseToUpsert.amount)}${periodLabel ? ` vào kỳ ${periodLabel}` : ''}`
          );
        } else if (isCompleting) {
          showToast('Đã nghiệm thu hoàn thành sự cố (chi phí 0 đ)');
        } else {
          showToast('Đã cập nhật báo cáo sự cố');
        }
        return { ok: true };
      } catch (err) {
        setData((prev) => ({
          ...prev,
          maintenanceReports: prev.maintenanceReports.map((r) =>
            r.id === target.id ? target : r
          ),
          expenses: prevExpenses,
        }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, activePermissions, beginWrite, endWrite, showToast]
  );

  const deleteMaintenanceReport = useCallback(
    async (reportId: string): Promise<{ ok: boolean; error?: string }> => {
      const target = dataRef.current.maintenanceReports.find((r) => r.id === reportId);
      if (!target) {
        return { ok: false, error: 'Không tìm thấy báo cáo sự cố.' };
      }

      const isTenant = isTenantAccount(activeAccount);
      const canDelete = isTenant
        ? target.reporterAccountId === activeAccount.id && target.status === 'pending'
        : isAdminOrSuperAdmin(activeAccount) ||
          activePermissions.rooms.edit ||
          activePermissions.assets.delete;
      if (!canDelete) {
        return {
          ok: false,
          error: isTenant
            ? 'Chỉ có thể xóa yêu cầu khi còn ở trạng thái Chờ tiếp nhận.'
            : 'Bạn không có quyền xóa báo cáo sự cố này.',
        };
      }

      const fixedExpenseId = target.expenseId || buildMaintenanceExpenseId(target.id);
      const prevExpenses = dataRef.current.expenses;
      const linkedExpenses = isTenant
        ? []
        : prevExpenses.filter(
            (e) => e.id === fixedExpenseId || e.sourceReportId === target.id
          );

      setData((prev) => ({
        ...prev,
        maintenanceReports: prev.maintenanceReports.filter((r) => r.id !== reportId),
        expenses:
          linkedExpenses.length > 0
            ? prev.expenses.filter(
                (e) => e.id !== fixedExpenseId && e.sourceReportId !== target.id
              )
            : prev.expenses,
      }));

      beginWrite();
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, FIRESTORE_COLLECTIONS.maintenance_reports, reportId));
        linkedExpenses.forEach((exp) => {
          batch.delete(doc(db, FIRESTORE_COLLECTIONS.expenses, exp.id));
        });
        await batch.commit();
        endWrite();
        showToast(
          linkedExpenses.length > 0
            ? 'Đã xóa báo cáo sự cố & khoản chi phí liên kết'
            : 'Đã xóa báo cáo sự cố'
        );
        return { ok: true };
      } catch (err) {
        setData((prev) => ({
          ...prev,
          maintenanceReports: [target, ...prev.maintenanceReports],
          expenses: prevExpenses,
        }));
        endWrite(err);
        return { ok: false, error: formatFirestoreErrorMessage(err) };
      }
    },
    [activeAccount, activePermissions, beginWrite, endWrite, showToast]
  );

  const autoBackfillKeyRef = useRef<string>('');
  const syncExistingTenantAccounts = useCallback(
    async (options?: {
      silent?: boolean;
    }): Promise<{ ok: boolean; created: number; updated: number; error?: string }> => {
      if (!isAuthenticated || !isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          created: 0,
          updated: 0,
          error: 'Chỉ Admin hoặc Super Admin mới có quyền đồng bộ tài khoản khách thuê.',
        };
      }

      const snap = dataRef.current;
      const plan = planTenantAccountsSync(snap.buildings, snap.rooms, snap.accounts, {
        ownerId: DEFAULT_OWNER_ID,
        createdBy: activeAccountId || undefined,
      });

      const rawRepairIds = tenantRoleRepairIdsRef.current;
      const toUpdateMap = new Map<string, StaffAccount>(
        plan.toUpdate.map((acc) => [acc.id, acc])
      );
      if (rawRepairIds.size > 0) {
        snap.accounts.forEach((acc) => {
          if (rawRepairIds.has(acc.id) && acc.role === 'tenant' && !toUpdateMap.has(acc.id)) {
            toUpdateMap.set(acc.id, {
              ...acc,
              role: 'tenant',
              roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
              isSuperAdmin: false,
              seoTeamId: undefined,
              buildingScope: 'specific',
              allowedBuildingIds: acc.linkedBuildingId
                ? [acc.linkedBuildingId]
                : acc.allowedBuildingIds.slice(0, 1),
              permissions: getDefaultPermissionsForRole('tenant'),
            });
          }
        });
      }
      const finalToUpdate = Array.from(toUpdateMap.values());

      if (plan.toCreate.length === 0 && finalToUpdate.length === 0) {
        if (!options?.silent) {
          showToast('Tất cả khách thuê hiện có đã có tài khoản đầy đủ');
        }
        return { ok: true, created: 0, updated: 0 };
      }

      const ops: Array<{ id: string; payload: StaffAccount }> = [
        ...plan.toCreate.map((acc) => ({ id: acc.id, payload: stripUndefined(acc) })),
        ...finalToUpdate.map((acc) => ({ id: acc.id, payload: stripUndefined(acc) })),
      ];

      setData((prev) => {
        const updateMap = new Map(finalToUpdate.map((a) => [a.id, a]));
        const existingIds = new Set<string>();
        const nextExisting = prev.accounts.map((a) => {
          existingIds.add(a.id);
          return updateMap.get(a.id) ?? a;
        });
        const newlyCreated = plan.toCreate.filter((a) => !existingIds.has(a.id));
        return {
          ...prev,
          accounts: newlyCreated.length > 0 ? [...newlyCreated, ...nextExisting] : nextExisting,
        };
      });

      beginWrite();
      try {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          const slice = ops.slice(i, i + CHUNK_SIZE);
          slice.forEach((op) => {
            batch.set(
              doc(db, FIRESTORE_COLLECTIONS.users, op.id),
              {
                ...op.payload,
                _updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          });
          await batch.commit();
        }
        finalToUpdate.forEach((acc) => {
          tenantRoleRepairIdsRef.current.delete(acc.id);
        });
        endWrite();
        if (!options?.silent || plan.toCreate.length > 0) {
          const parts: string[] = [];
          if (plan.toCreate.length > 0) {
            parts.push(`tạo mới ${plan.toCreate.length} TK (MK mặc định: abc123)`);
          }
          if (finalToUpdate.length > 0) {
            parts.push(`cập nhật liên kết ${finalToUpdate.length} TK`);
          }
          showToast(`Đã đồng bộ khách thuê: ${parts.join(', ')}`);
        }
        return {
          ok: true,
          created: plan.toCreate.length,
          updated: finalToUpdate.length,
        };
      } catch (err) {
        endWrite(err);
        return {
          ok: false,
          created: 0,
          updated: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [isAuthenticated, activeAccount, activeAccountId, beginWrite, endWrite, showToast]
  );

  // Run safe idempotent backfill once per admin session after Cloud Firestore finishes loading
  useEffect(() => {
    if (!isAuthenticated || !accountResolved || loadingData || isCloudEmpty) return;
    if (!isAdminOrSuperAdmin(activeAccount)) return;
    if (cloudStatus !== 'connected') return;
    const sessionKey = `${activeAccount.id}_${data.rooms.length}_${data.buildings.length}`;
    if (autoBackfillKeyRef.current === sessionKey) return;
    autoBackfillKeyRef.current = sessionKey;

    const plan = planTenantAccountsSync(data.buildings, data.rooms, data.accounts, {
      ownerId: DEFAULT_OWNER_ID,
      createdBy: activeAccountId || undefined,
    });
    if (
      plan.toCreate.length === 0 &&
      plan.toUpdate.length === 0 &&
      tenantRoleRepairIdsRef.current.size === 0
    ) {
      return;
    }
    void syncExistingTenantAccounts({ silent: true });
  }, [
    isAuthenticated,
    accountResolved,
    loadingData,
    isCloudEmpty,
    cloudStatus,
    activeAccount,
    activeAccountId,
    data.buildings,
    data.rooms,
    data.accounts,
    syncExistingTenantAccounts,
  ]);

  // Auto-rewrite disabled to prevent accidentally collapsing or colliding shareholder userIds
  useEffect(() => {
    repairedHieuNhatLinkRef.current = true;
  }, []);

  // Safe, idempotent Admin-only sync: repairs ONLY blank/unlinked/orphaned userId or drifted username
  // when resolveShareholderUserAccount finds a single unambiguous StaffAccount. Never cross-matches.
  useEffect(() => {
    if (
      syncedShareholderLinksRef.current ||
      !isAuthenticated ||
      !accountResolved ||
      loadingData ||
      isCloudEmpty ||
      cloudStatus !== 'connected' ||
      !isAdminOrSuperAdmin(activeAccount) ||
      data.accounts.length === 0 ||
      data.buildings.length === 0
    ) {
      return;
    }

    syncedShareholderLinksRef.current = true;
    const validAccountIds = new Set(data.accounts.map((a) => a.id));
    const patches: Array<{
      buildingId: string;
      nextShareholders: BuildingShareholder[];
      nextUserIds: string[];
    }> = [];

    for (const b of data.buildings) {
      const currentList = b.shareholders || [];
      if (currentList.length === 0) continue;
      let changed = false;

      const nextShareholders = currentList.map((sh) => {
        const matched = resolveShareholderUserAccount(sh, data.accounts);
        if (!matched) return sh;

        const currentUid = String(sh.userId || '').trim();
        const isCurrentUidValid =
          Boolean(currentUid) &&
          !currentUid.startsWith('unlinked_') &&
          validAccountIds.has(currentUid);
        // Never overwrite a valid link pointing to a different real account
        if (isCurrentUidValid && currentUid !== matched.id) {
          return sh;
        }

        const expectedUsername = String(matched.username || '').trim().toLowerCase();
        const currentUsername = String(sh.username || '').trim().toLowerCase();
        const needsUidFix = currentUid !== matched.id;
        const needsUsernameFix = Boolean(expectedUsername) && currentUsername !== expectedUsername;

        if (!needsUidFix && !needsUsernameFix) {
          return sh;
        }

        changed = true;
        return stripUndefined({
          ...sh,
          userId: matched.id,
          username: expectedUsername || sh.username,
        });
      });

      if (!changed) continue;
      const nextUserIds = Array.from(
        new Set(nextShareholders.map((s) => String(s.userId || '').trim()).filter(Boolean))
      );
      const existingUserIds = Array.isArray(b.shareholderUserIds) ? b.shareholderUserIds : [];
      const userIdsChanged =
        nextUserIds.length !== existingUserIds.length ||
        nextUserIds.some((id) => !existingUserIds.includes(id));

      if (changed || userIdsChanged) {
        patches.push({ buildingId: b.id, nextShareholders, nextUserIds });
      }
    }

    if (patches.length === 0) return;

    setData((prev) => ({
      ...prev,
      buildings: prev.buildings.map((b) => {
        const patch = patches.find((p) => p.buildingId === b.id);
        if (!patch) return b;
        return {
          ...b,
          shareholders: patch.nextShareholders,
          shareholderUserIds: patch.nextUserIds,
        };
      }),
    }));

    void (async () => {
      for (const patch of patches) {
        try {
          await setDoc(
            doc(db, FIRESTORE_COLLECTIONS.buildings, patch.buildingId),
            stripUndefined({
              shareholders: patch.nextShareholders,
              shareholderUserIds: patch.nextUserIds,
            }),
            { merge: true }
          );
        } catch (err) {
          console.error('[Zin Home] sync shareholder links error:', err);
        }
      }
    })();
  }, [
    isAuthenticated,
    accountResolved,
    loadingData,
    isCloudEmpty,
    cloudStatus,
    activeAccount,
    data.accounts,
    data.buildings,
  ]);


  const mergeDuplicateTenantAccounts = useCallback(
    async (
      primaryAccountId: string,
      duplicateAccountIds: string[]
    ): Promise<{
      ok: boolean;
      mergedCount: number;
      transferredRefs: number;
      error?: string;
    }> => {
      if (!isAuthenticated || !isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          mergedCount: 0,
          transferredRefs: 0,
          error: 'Chỉ Admin hoặc Super Admin mới có quyền gộp tài khoản trùng.',
        };
      }

      const snap = dataRef.current;
      const primary = snap.accounts.find((a) => a.id === primaryAccountId);
      if (!primary || isSuperAdminAccount(primary) || primary.username.toLowerCase() === 'admin') {
        return {
          ok: false,
          mergedCount: 0,
          transferredRefs: 0,
          error: 'Tài khoản chính không hợp lệ.',
        };
      }

      const uniqueDupIds = Array.from(
        new Set(duplicateAccountIds.filter((id) => id && id !== primaryAccountId))
      );
      const duplicates = uniqueDupIds
        .map((id) => snap.accounts.find((a) => a.id === id))
        .filter(
          (a): a is StaffAccount =>
            Boolean(a) &&
            !isSuperAdminAccount(a!) &&
            a!.username.toLowerCase() !== 'admin' &&
            (a!.role === 'tenant' || hasTenantAccountMarkers(a!))
        );

      if (duplicates.length === 0) {
        return {
          ok: false,
          mergedCount: 0,
          transferredRefs: 0,
          error: 'Không có tài khoản phụ hợp lệ để gộp.',
        };
      }

      const dupIdSet = new Set(duplicates.map((d) => d.id));
      const dupMemberIds = new Set(
        duplicates.map((d) => (d.linkedMemberId || '').trim()).filter(Boolean)
      );
      const dupNamesLower = new Set(
        duplicates.map((d) => (d.fullName || '').trim().toLowerCase()).filter(Boolean)
      );
      const dupRoomIds = new Set(
        duplicates.map((d) => (d.linkedRoomId || '').trim()).filter(Boolean)
      );

      // Merge profile fields into primary without losing any useful data
      const mergedPhone =
        (primary.phone || '').trim() ||
        duplicates.map((d) => (d.phone || '').trim()).find(Boolean) ||
        '';
      const mergedEmail =
        (primary.email || '').trim() ||
        duplicates.map((d) => (d.email || '').trim()).find(Boolean) ||
        '';
      const mergedAvatar =
        (primary.avatarUrl || '').trim() ||
        duplicates.map((d) => (d.avatarUrl || '').trim()).find(Boolean) ||
        '';
      const mergedLinkedBuildingId =
        primary.linkedBuildingId ||
        duplicates.map((d) => d.linkedBuildingId).find(Boolean);
      const mergedLinkedRoomId =
        primary.linkedRoomId ||
        duplicates.map((d) => d.linkedRoomId).find(Boolean);
      const mergedLinkedMemberId =
        primary.linkedMemberId ||
        duplicates.map((d) => d.linkedMemberId).find(Boolean);
      const mergedAllowedBuildings = mergedLinkedBuildingId
        ? [mergedLinkedBuildingId]
        : Array.from(
            new Set([
              ...(primary.allowedBuildingIds || []),
              ...duplicates.flatMap((d) => d.allowedBuildingIds || []),
            ])
          ).slice(0, 1);
      const mergedStatus: AccountStatus =
        primary.status === 'active' || duplicates.some((d) => d.status === 'active')
          ? 'active'
          : 'locked';
      const mergedNote =
        (primary.note || '').trim() ||
        duplicates.map((d) => (d.note || '').trim()).find(Boolean) ||
        '';

      const mergedPrimary: StaffAccount = stripUndefined({
        ...primary,
        role: 'tenant',
        roleLabel: ACCOUNT_ROLE_META.tenant.shortLabel,
        isSuperAdmin: false,
        seoTeamId: undefined,
        phone: mergedPhone,
        email: mergedEmail,
        avatarUrl: mergedAvatar,
        status: mergedStatus,
        active: mergedStatus === 'active',
        buildingScope: 'specific',
        allowedBuildingIds: mergedAllowedBuildings,
        linkedBuildingId: mergedLinkedBuildingId,
        linkedRoomId: mergedLinkedRoomId,
        linkedMemberId: mergedLinkedMemberId,
        permissions: getDefaultPermissionsForRole('tenant'),
        note: mergedNote,
      });

      // Collect linked updates across collections
      const updatedReports: MaintenanceReport[] = [];
      for (const mr of snap.maintenanceReports) {
        const hitReporter = dupIdSet.has(mr.reporterAccountId);
        const hitMember = Boolean(mr.memberId && dupMemberIds.has(mr.memberId));
        if (!hitReporter && !hitMember) continue;
        updatedReports.push(
          stripUndefined({
            ...mr,
            reporterAccountId: mergedPrimary.id,
            reporterName: mergedPrimary.fullName || mr.reporterName,
            reporterPhone: mergedPrimary.phone || mr.reporterPhone,
            memberId: mergedPrimary.linkedMemberId || mr.memberId,
          })
        );
      }

      const updatedResidences: ResidenceRecord[] = [];
      for (const res of snap.residences) {
        if (res.memberId && dupMemberIds.has(res.memberId)) {
          updatedResidences.push(
            stripUndefined({
              ...res,
              memberId: mergedPrimary.linkedMemberId || res.memberId,
              phone: mergedPrimary.phone || res.phone,
            })
          );
        }
      }

      const updatedInvoices: RoomInvoice[] = [];
      for (const inv of snap.invoices) {
        const invNameLower = (inv.tenantName || '').trim().toLowerCase();
        if (
          dupRoomIds.has(inv.roomId) &&
          invNameLower &&
          dupNamesLower.has(invNameLower) &&
          mergedPrimary.fullName &&
          inv.tenantName !== mergedPrimary.fullName
        ) {
          updatedInvoices.push({ ...inv, tenantName: mergedPrimary.fullName });
        }
      }

      const updatedHistories: RoomHistoryRecord[] = [];
      for (const hist of snap.roomHistories) {
        const histNameLower = (hist.tenantName || '').trim().toLowerCase();
        if (
          dupRoomIds.has(hist.roomId) &&
          histNameLower &&
          dupNamesLower.has(histNameLower) &&
          mergedPrimary.fullName &&
          hist.tenantName !== mergedPrimary.fullName
        ) {
          updatedHistories.push({ ...hist, tenantName: mergedPrimary.fullName });
        }
      }

      const transferredRefs =
        updatedReports.length +
        updatedResidences.length +
        updatedInvoices.length +
        updatedHistories.length;

      // Optimistic local state update
      const repMap = new Map(updatedReports.map((r) => [r.id, r]));
      const resMap = new Map(updatedResidences.map((r) => [r.id, r]));
      const invMap = new Map(updatedInvoices.map((i) => [i.id, i]));
      const histMap = new Map(updatedHistories.map((h) => [h.id, h]));

      setData((prev) => ({
        ...prev,
        accounts: prev.accounts
          .filter((a) => !dupIdSet.has(a.id))
          .map((a) => (a.id === mergedPrimary.id ? mergedPrimary : a)),
        maintenanceReports:
          repMap.size > 0
            ? prev.maintenanceReports.map((r) => repMap.get(r.id) || r)
            : prev.maintenanceReports,
        residences:
          resMap.size > 0
            ? prev.residences.map((r) => resMap.get(r.id) || r)
            : prev.residences,
        invoices:
          invMap.size > 0
            ? prev.invoices.map((i) => invMap.get(i.id) || i)
            : prev.invoices,
        roomHistories:
          histMap.size > 0
            ? prev.roomHistories.map((h) => histMap.get(h.id) || h)
            : prev.roomHistories,
      }));

      // Commit to Cloud Firestore in safe batches
      beginWrite();
      try {
        const ops: Array<
          | { kind: 'set'; col: string; id: string; payload: Record<string, unknown> }
          | { kind: 'delete'; col: string; id: string }
        > = [
          {
            kind: 'set',
            col: FIRESTORE_COLLECTIONS.users,
            id: mergedPrimary.id,
            payload: stripUndefined({ ...mergedPrimary }),
          },
          ...updatedReports.map((r) => ({
            kind: 'set' as const,
            col: FIRESTORE_COLLECTIONS.maintenance_reports,
            id: r.id,
            payload: stripUndefined({ ...r }),
          })),
          ...updatedResidences.map((r) => ({
            kind: 'set' as const,
            col: FIRESTORE_COLLECTIONS.residents,
            id: r.id,
            payload: stripUndefined({ ...r }),
          })),
          ...updatedInvoices.map((i) => ({
            kind: 'set' as const,
            col: FIRESTORE_COLLECTIONS.invoices,
            id: i.id,
            payload: stripUndefined({ ...i }),
          })),
          ...updatedHistories.map((h) => ({
            kind: 'set' as const,
            col: FIRESTORE_COLLECTIONS.room_histories,
            id: h.id,
            payload: stripUndefined({ ...h }),
          })),
          ...duplicates.map((d) => ({
            kind: 'delete' as const,
            col: FIRESTORE_COLLECTIONS.users,
            id: d.id,
          })),
        ];

        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            if (op.kind === 'set') {
              batch.set(
                doc(db, op.col, op.id),
                { ...op.payload, _updatedAt: serverTimestamp() },
                { merge: true }
              );
            } else {
              batch.delete(doc(db, op.col, op.id));
            }
          }
          await batch.commit();
        }
        endWrite();
        showToast(
          `Đã gộp ${duplicates.length} tài khoản phụ vào @${mergedPrimary.username}${
            transferredRefs > 0 ? ` và chuyển ${transferredRefs} liên kết` : ''
          }`
        );
        return { ok: true, mergedCount: duplicates.length, transferredRefs };
      } catch (err) {
        endWrite(err);
        return {
          ok: false,
          mergedCount: 0,
          transferredRefs: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [isAuthenticated, activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteRoomsBatch = useCallback(
    async (
      roomIds: string[]
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt.',
        };
      }
      const uniqueRoomIds = Array.from(new Set(roomIds.filter(Boolean)));
      if (uniqueRoomIds.length === 0) {
        return { ok: true, deletedCount: 0 };
      }
      const roomIdSet = new Set(uniqueRoomIds);
      const snapshot = dataRef.current;
      const existingRooms = snapshot.rooms.filter((r) => roomIdSet.has(r.id));
      if (existingRooms.length === 0) {
        return { ok: true, deletedCount: 0 };
      }
      const existingRoomIdSet = new Set(existingRooms.map((r) => r.id));
      const invoiceIds = snapshot.invoices
        .filter((i) => existingRoomIdSet.has(i.roomId))
        .map((i) => i.id);
      const resIds = snapshot.residences
        .filter((r) => existingRoomIdSet.has(r.roomId))
        .map((r) => r.id);
      const assetIds = snapshot.assets
        .filter((a) => existingRoomIdSet.has(a.roomId))
        .map((a) => a.id);
      const historyIds = snapshot.roomHistories
        .filter((h) => existingRoomIdSet.has(h.roomId))
        .map((h) => h.id);

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          rooms: prev.rooms.filter((r) => !existingRoomIdSet.has(r.id)),
          invoices: prev.invoices.filter((i) => !existingRoomIdSet.has(i.roomId)),
          residences: prev.residences.filter((res) => !existingRoomIdSet.has(res.roomId)),
          assets: prev.assets.filter((a) => !existingRoomIdSet.has(a.roomId)),
          roomHistories: prev.roomHistories.filter((h) => !existingRoomIdSet.has(h.roomId)),
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string }> = [
          ...existingRooms.map((r) => ({ col: FIRESTORE_COLLECTIONS.rooms, id: r.id })),
          ...invoiceIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.invoices, id })),
          ...resIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.residents, id })),
          ...assetIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.assets, id })),
          ...historyIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.room_histories, id })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, op.col, op.id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${existingRooms.length} mục`);
        return { ok: true, deletedCount: existingRooms.length };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteTenantEntriesBatch = useCallback(
    async (
      entries: Array<{
        roomId: string;
        memberId?: string;
        fullName: string;
        phone?: string;
        residenceId?: string | null;
      }>
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt.',
        };
      }
      if (entries.length === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const norm = (s?: string | null) =>
        (s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
      const entriesByRoom = new Map<string, typeof entries>();
      entries.forEach((e) => {
        if (!e.roomId) return;
        const arr = entriesByRoom.get(e.roomId) || [];
        arr.push(e);
        entriesByRoom.set(e.roomId, arr);
      });

      const snapshot = dataRef.current;
      const updatedRooms: Room[] = [];
      const residenceIdsToDelete = new Set<string>();
      let removedCount = 0;

      entriesByRoom.forEach((roomEntries, roomId) => {
        const targetRoom = snapshot.rooms.find((r) => r.id === roomId);
        if (!targetRoom) return;

        let nextMembers = [...(targetRoom.members || [])];
        let nextTenantName = targetRoom.tenantName || '';
        let nextTenantPhone = targetRoom.tenantPhone || '';
        let touched = false;

        roomEntries.forEach((entry) => {
          if (entry.residenceId) {
            residenceIdsToDelete.add(entry.residenceId);
          }
          const eName = norm(entry.fullName);
          const ePhone = (entry.phone || '').replace(/\D/g, '');
          const idx = nextMembers.findIndex((m) => {
            if (entry.memberId && m.id === entry.memberId) return true;
            const mName = norm(m.fullName);
            const mPhone = (m.phone || '').replace(/\D/g, '');
            if (eName && mName === eName && (!ePhone || !mPhone || mPhone === ePhone)) {
              return true;
            }
            return false;
          });
          if (idx >= 0) {
            nextMembers.splice(idx, 1);
            removedCount += 1;
            touched = true;
          } else if (eName && norm(nextTenantName) === eName) {
            nextTenantName = '';
            nextTenantPhone = '';
            removedCount += 1;
            touched = true;
          } else if (entry.residenceId) {
            // Even if member record was only matched via residence
            removedCount += 1;
            touched = true;
          }

          if (eName && norm(nextTenantName) === eName) {
            const rep = nextMembers.find((m) => m.isRepresentative) || nextMembers[0];
            nextTenantName = rep ? rep.fullName : '';
            nextTenantPhone = rep ? rep.phone || '' : '';
          }
        });

        if (nextMembers.length > 0 && !nextMembers.some((m) => m.isRepresentative)) {
          nextMembers = nextMembers.map((m, i) => ({
            ...m,
            isRepresentative: i === 0,
          }));
          if (!nextTenantName) {
            nextTenantName = nextMembers[0].fullName || '';
            nextTenantPhone = nextMembers[0].phone || '';
          }
        }

        if (touched) {
          updatedRooms.push(
            stripUndefined({
              ...targetRoom,
              members: nextMembers,
              tenantName: nextTenantName,
              tenantPhone: nextTenantPhone,
              occupants: nextMembers.length > 0 ? nextMembers.length : targetRoom.tenantName ? Math.max(0, targetRoom.occupants - roomEntries.length) : 0,
            })
          );
        }
      });

      const validResIds = Array.from(residenceIdsToDelete).filter((id) =>
        snapshot.residences.some((r) => r.id === id)
      );
      if (updatedRooms.length === 0 && validResIds.length === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const prevState = snapshot;
      const updatedRoomMap = new Map(updatedRooms.map((r) => [r.id, r]));
      const delResSet = new Set(validResIds);
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          rooms: prev.rooms.map((r) => updatedRoomMap.get(r.id) || r),
          residences:
            delResSet.size > 0
              ? prev.residences.filter((r) => !delResSet.has(r.id))
              : prev.residences,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<
          | { kind: 'set'; col: string; id: string; payload: Record<string, unknown> }
          | { kind: 'delete'; col: string; id: string }
        > = [
          ...updatedRooms.map((r) => ({
            kind: 'set' as const,
            col: FIRESTORE_COLLECTIONS.rooms,
            id: r.id,
            payload: stripUndefined({ ...r }),
          })),
          ...validResIds.map((id) => ({
            kind: 'delete' as const,
            col: FIRESTORE_COLLECTIONS.residents,
            id,
          })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            if (op.kind === 'set') {
              batch.set(
                doc(db, op.col, op.id),
                { ...op.payload, _updatedAt: serverTimestamp() },
                { merge: true }
              );
            } else {
              batch.delete(doc(db, op.col, op.id));
            }
          }
          await batch.commit();
        }
        endWrite();
        const finalCount = removedCount > 0 ? removedCount : entries.length;
        showToast(`Đã xóa ${finalCount} mục`);
        return { ok: true, deletedCount: finalCount };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteResidencesBatch = useCallback(
    async (
      residenceIds: string[]
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt.',
        };
      }
      const uniqueIds = Array.from(new Set(residenceIds.filter(Boolean)));
      if (uniqueIds.length === 0) return { ok: true, deletedCount: 0 };

      const snapshot = dataRef.current;
      const targetResList = snapshot.residences.filter((r) => uniqueIds.includes(r.id));
      if (targetResList.length === 0) return { ok: true, deletedCount: 0 };
      const delSet = new Set(targetResList.map((r) => r.id));

      const roomUpdates = new Map<string, Room>();
      targetResList.forEach((targetRes) => {
        const baseRoom =
          roomUpdates.get(targetRes.roomId) ||
          snapshot.rooms.find((rm) => rm.id === targetRes.roomId);
        if (baseRoom && (baseRoom.members || []).length > 0) {
          const nextMembers = [...baseRoom.members];
          const mIdx = findMatchingMemberForResidence(nextMembers, targetRes);
          if (mIdx >= 0) {
            nextMembers[mIdx] = stripUndefined({
              ...nextMembers[mIdx],
              residenceStatus: undefined,
              residenceRegisteredDate: undefined,
              residenceExpiryDate: undefined,
            });
            roomUpdates.set(
              baseRoom.id,
              stripUndefined({
                ...baseRoom,
                members: nextMembers,
              })
            );
          }
        }
      });

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          residences: prev.residences.filter((r) => !delSet.has(r.id)),
          rooms:
            roomUpdates.size > 0
              ? prev.rooms.map((rm) => roomUpdates.get(rm.id) || rm)
              : prev.rooms,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<
          | { kind: 'delete'; col: string; id: string }
          | { kind: 'set'; col: string; id: string; payload: Record<string, unknown> }
        > = [
          ...Array.from(delSet).map((id) => ({
            kind: 'delete' as const,
            col: FIRESTORE_COLLECTIONS.residents,
            id,
          })),
          ...Array.from(roomUpdates.values()).map((rm) => ({
            kind: 'set' as const,
            col: FIRESTORE_COLLECTIONS.rooms,
            id: rm.id,
            payload: stripUndefined({ ...rm }),
          })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            if (op.kind === 'delete') {
              batch.delete(doc(db, op.col, op.id));
            } else {
              batch.set(
                doc(db, op.col, op.id),
                { ...op.payload, _updatedAt: serverTimestamp() },
                { merge: true }
              );
            }
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${delSet.size} mục`);
        return { ok: true, deletedCount: delSet.size };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteAssetScopesBatch = useCallback(
    async (
      scopes: Array<{ scope: 'building' | 'room'; buildingId: string; roomId?: string }>
    ): Promise<{ ok: boolean; deletedCount: number; deletedAssets: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          deletedAssets: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt.',
        };
      }
      if (scopes.length === 0) {
        return { ok: true, deletedCount: 0, deletedAssets: 0 };
      }
      const buildingScopes = new Set(
        scopes.filter((s) => s.scope === 'building').map((s) => s.buildingId)
      );
      const roomScopes = new Set(
        scopes.filter((s) => s.scope === 'room' && s.roomId).map((s) => s.roomId!)
      );

      const snapshot = dataRef.current;
      const assetsToDelete = snapshot.assets.filter((a) =>
        a.scope === 'building'
          ? buildingScopes.has(a.buildingId)
          : Boolean(a.roomId && roomScopes.has(a.roomId))
      );
      const assetIdSet = new Set(assetsToDelete.map((a) => a.id));

      if (assetIdSet.size === 0) {
        showToast(`Đã xóa 0 tài sản (các mục đã chọn chưa có thiết bị)`);
        return { ok: true, deletedCount: scopes.length, deletedAssets: 0 };
      }

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          assets: prev.assets.filter((a) => !assetIdSet.has(a.id)),
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ids = Array.from(assetIdSet);
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const id of ids.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, FIRESTORE_COLLECTIONS.assets, id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${scopes.length} mục`);
        return { ok: true, deletedCount: scopes.length, deletedAssets: ids.length };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          deletedAssets: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteArchiveDocumentsBatch = useCallback(
    async (
      docIds: string[]
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt.',
        };
      }
      const uniqueIds = Array.from(new Set(docIds.filter(Boolean)));
      if (uniqueIds.length === 0) return { ok: true, deletedCount: 0 };

      const snapshot = dataRef.current;
      const targets = snapshot.documents.filter((d) => uniqueIds.includes(d.id));
      if (targets.length === 0) return { ok: true, deletedCount: 0 };
      const delSet = new Set(targets.map((d) => d.id));

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          documents: prev.documents.filter((d) => !delSet.has(d.id)),
        };
        dataRef.current = nextState;
        return nextState;
      });
      targets.forEach((t) => {
        if (t.localFileKey) void deleteLocalFileData(t.localFileKey);
      });

      beginWrite();
      try {
        const ids = Array.from(delSet);
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const id of ids.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, FIRESTORE_COLLECTIONS.documents, id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${ids.length} mục`);
        return { ok: true, deletedCount: ids.length };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteMaintenanceReportsBatch = useCallback(
    async (
      reportIds: string[]
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt.',
        };
      }
      const uniqueIds = Array.from(new Set(reportIds.filter(Boolean)));
      if (uniqueIds.length === 0) return { ok: true, deletedCount: 0 };

      const snapshot = dataRef.current;
      const targets = snapshot.maintenanceReports.filter((r) => uniqueIds.includes(r.id));
      if (targets.length === 0) return { ok: true, deletedCount: 0 };
      const delReportSet = new Set(targets.map((r) => r.id));

      const linkedExpenseIdSet = new Set<string>();
      targets.forEach((target) => {
        const fixedId = target.expenseId || buildMaintenanceExpenseId(target.id);
        snapshot.expenses.forEach((exp) => {
          if (exp.id === fixedId || exp.sourceReportId === target.id) {
            linkedExpenseIdSet.add(exp.id);
          }
        });
      });

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          maintenanceReports: prev.maintenanceReports.filter((r) => !delReportSet.has(r.id)),
          expenses:
            linkedExpenseIdSet.size > 0
              ? prev.expenses.filter((e) => !linkedExpenseIdSet.has(e.id))
              : prev.expenses,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string }> = [
          ...Array.from(delReportSet).map((id) => ({
            col: FIRESTORE_COLLECTIONS.maintenance_reports,
            id,
          })),
          ...Array.from(linkedExpenseIdSet).map((id) => ({
            col: FIRESTORE_COLLECTIONS.expenses,
            id,
          })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, op.col, op.id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${delReportSet.size} mục`);
        return { ok: true, deletedCount: delReportSet.size };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteRoomUtilityPeriodsBatch = useCallback(
    async (
      roomId: string,
      monthKeys: string[]
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa lịch sử kỳ chốt.',
        };
      }
      const uniqueMonths = Array.from(new Set(monthKeys.filter(Boolean)));
      if (!roomId || uniqueMonths.length === 0) {
        return { ok: true, deletedCount: 0 };
      }
      const monthSet = new Set(uniqueMonths);
      const snapshot = dataRef.current;

      const invIds = snapshot.invoices
        .filter((inv) => inv.roomId === roomId && monthSet.has(inv.monthKey))
        .map((inv) => inv.id);
      const histIds = snapshot.roomHistories
        .filter(
          (h) =>
            h.roomId === roomId &&
            h.type === 'invoice' &&
            Boolean(h.monthKey && monthSet.has(h.monthKey))
        )
        .map((h) => h.id);

      const invSet = new Set(invIds);
      const histSet = new Set(histIds);

      if (invSet.size === 0 && histSet.size === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          invoices: invSet.size > 0 ? prev.invoices.filter((i) => !invSet.has(i.id)) : prev.invoices,
          roomHistories:
            histSet.size > 0
              ? prev.roomHistories.filter((h) => !histSet.has(h.id))
              : prev.roomHistories,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string }> = [
          ...invIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.invoices, id })),
          ...histIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.room_histories, id })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, op.col, op.id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${uniqueMonths.length} kỳ`);
        return { ok: true, deletedCount: uniqueMonths.length };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteBuildingUtilityPeriodEntriesBatch = useCallback(
    async (
      entries: Array<{ roomId: string; monthKey: string }>
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa lịch sử kỳ chốt.',
        };
      }
      const pairSet = new Set<string>();
      entries.forEach((e) => {
        if (e.roomId && e.monthKey) {
          pairSet.add(`${e.roomId}__${e.monthKey}`);
        }
      });
      if (pairSet.size === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const snapshot = dataRef.current;
      const invIds = snapshot.invoices
        .filter((inv) => pairSet.has(`${inv.roomId}__${inv.monthKey}`))
        .map((inv) => inv.id);
      const histIds = snapshot.roomHistories
        .filter(
          (h) =>
            h.type === 'invoice' &&
            Boolean(h.monthKey && pairSet.has(`${h.roomId}__${h.monthKey}`))
        )
        .map((h) => h.id);

      const invSet = new Set(invIds);
      const histSet = new Set(histIds);

      if (invSet.size === 0 && histSet.size === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          invoices: invSet.size > 0 ? prev.invoices.filter((i) => !invSet.has(i.id)) : prev.invoices,
          roomHistories:
            histSet.size > 0
              ? prev.roomHistories.filter((h) => !histSet.has(h.id))
              : prev.roomHistories,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string }> = [
          ...invIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.invoices, id })),
          ...histIds.map((id) => ({ col: FIRESTORE_COLLECTIONS.room_histories, id })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, op.col, op.id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${pairSet.size} kỳ phòng`);
        return { ok: true, deletedCount: pairSet.size };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const updateUtilityPeriodEntry = useCallback(
    async (payload: {
      roomId: string;
      monthKey: string;
      elecOld: number;
      elecNew: number;
      waterOld: number;
      waterNew: number;
      totalAmount: number;
      paymentStatus: RoomPaymentStatus;
      recordedAt: string;
      note?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          error: 'Chỉ tài khoản quản trị mới có quyền chỉnh sửa lịch sử kỳ chốt.',
        };
      }
      const { roomId, monthKey } = payload;
      if (!roomId || !monthKey) {
        return { ok: false, error: 'Thiếu thông tin phòng hoặc kỳ chốt.' };
      }

      const elecOld = Math.max(0, Math.round(Number(payload.elecOld) || 0));
      const elecNew = Math.max(0, Math.round(Number(payload.elecNew) || 0));
      const elecUsed = Math.max(0, elecNew - elecOld);
      const waterOld = Math.max(0, Math.round(Number(payload.waterOld) || 0));
      const waterNew = Math.max(0, Math.round(Number(payload.waterNew) || 0));
      const waterUsed = Math.max(0, waterNew - waterOld);
      const totalAmount = Math.max(0, Math.round(Number(payload.totalAmount) || 0));
      const paymentStatus: RoomPaymentStatus =
        payload.paymentStatus === 'paid'
          ? 'paid'
          : payload.paymentStatus === 'debt'
            ? 'debt'
            : 'upcoming';
      const isPaid = paymentStatus === 'paid';
      const paidAmount = isPaid ? totalAmount : 0;
      const recordedDate = (payload.recordedAt || '').trim() || new Date().toISOString().slice(0, 10);
      const note = (payload.note || '').trim();

      const snapshot = dataRef.current;
      const matchingInvoices = snapshot.invoices.filter(
        (inv) => inv.roomId === roomId && inv.monthKey === monthKey
      );
      const matchingHistories = snapshot.roomHistories.filter(
        (h) => h.roomId === roomId && h.type === 'invoice' && h.monthKey === monthKey
      );

      if (matchingInvoices.length === 0 && matchingHistories.length === 0) {
        return {
          ok: false,
          error: 'Không tìm thấy bản ghi kỳ chốt tương ứng trên Cloud Firestore.',
        };
      }

      const invPatchBase = {
        elecOld,
        elecNew,
        elecUsed,
        waterOld,
        waterNew,
        waterUsed,
        totalAmount,
        paymentStatus,
        isPaid,
        paidAmount,
        updatedAt: recordedDate,
        note,
      };
      const histPatchBase = {
        elecOld,
        elecNew,
        elecUsed,
        waterOld,
        waterNew,
        waterUsed,
        totalAmount,
        paymentStatus,
        occurredAt: recordedDate,
        note,
      };

      const invIds = new Set(matchingInvoices.map((i) => i.id));
      const histIds = new Set(matchingHistories.map((h) => h.id));
      const prevState = snapshot;

      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          invoices: prev.invoices.map((inv) => {
            if (!invIds.has(inv.id)) return inv;
            return {
              ...inv,
              ...invPatchBase,
              paidAt: isPaid ? inv.paidAt || recordedDate : '',
            };
          }),
          roomHistories: prev.roomHistories.map((h) => {
            if (!histIds.has(h.id)) return h;
            return {
              ...h,
              ...histPatchBase,
              paidAt: isPaid ? h.paidAt || recordedDate : '',
            };
          }),
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string; data: Record<string, unknown> }> = [
          ...matchingInvoices.map((inv) => ({
            col: FIRESTORE_COLLECTIONS.invoices,
            id: inv.id,
            data: {
              ...invPatchBase,
              paidAt: isPaid ? inv.paidAt || recordedDate : '',
            },
          })),
          ...matchingHistories.map((h) => ({
            col: FIRESTORE_COLLECTIONS.room_histories,
            id: h.id,
            data: {
              ...histPatchBase,
              paidAt: isPaid ? h.paidAt || recordedDate : '',
            },
          })),
        ];

        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            batch.update(doc(db, op.col, op.id), op.data);
          }
          await batch.commit();
        }

        endWrite();
        const [yr, mo] = monthKey.split('-');
        const periodLabel = yr && mo ? `T${mo}/${yr}` : monthKey;
        const rmCode =
          matchingInvoices[0]?.roomCode || matchingHistories[0]?.roomCode || roomId;
        showToast(`Đã cập nhật P.${rmCode} · ${periodLabel}`);
        return { ok: true };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  const deleteHistoryEntriesBatch = useCallback(
    async (
      entries: Array<{
        sourceKind: 'room_history' | 'maintenance_report' | 'maintenance_expense';
        sourceId: string;
      }>
    ): Promise<{ ok: boolean; deletedCount: number; error?: string }> => {
      if (!isAdminOrSuperAdmin(activeAccount)) {
        return {
          ok: false,
          deletedCount: 0,
          error: 'Chỉ tài khoản quản trị mới có quyền xóa hàng loạt lịch sử.',
        };
      }
      if (!entries || entries.length === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const snapshot = dataRef.current;
      const rhIdSet = new Set<string>();
      const mrIdSet = new Set<string>();
      const expIdSet = new Set<string>();

      entries.forEach((e) => {
        if (!e.sourceId) return;
        if (e.sourceKind === 'room_history') {
          if (snapshot.roomHistories.some((h) => h.id === e.sourceId)) {
            rhIdSet.add(e.sourceId);
            const linkedExpId = `exp_rh_${e.sourceId}`;
            if (snapshot.expenses.some((ex) => ex.id === linkedExpId)) {
              expIdSet.add(linkedExpId);
            }
          }
        } else if (e.sourceKind === 'maintenance_report') {
          const target = snapshot.maintenanceReports.find((r) => r.id === e.sourceId);
          if (target) {
            mrIdSet.add(target.id);
            const fixedId = target.expenseId || buildMaintenanceExpenseId(target.id);
            snapshot.expenses.forEach((ex) => {
              if (ex.id === fixedId || ex.sourceReportId === target.id) {
                expIdSet.add(ex.id);
              }
            });
          }
        } else if (e.sourceKind === 'maintenance_expense') {
          if (snapshot.expenses.some((ex) => ex.id === e.sourceId)) {
            expIdSet.add(e.sourceId);
          }
        }
      });

      const deletedItemCount =
        entries.filter((e) => {
          if (e.sourceKind === 'room_history') return rhIdSet.has(e.sourceId);
          if (e.sourceKind === 'maintenance_report') return mrIdSet.has(e.sourceId);
          return expIdSet.has(e.sourceId);
        }).length;

      if (rhIdSet.size === 0 && mrIdSet.size === 0 && expIdSet.size === 0) {
        return { ok: true, deletedCount: 0 };
      }

      const prevState = snapshot;
      setData((prev) => {
        const nextState: WorkspaceData = {
          ...prev,
          roomHistories:
            rhIdSet.size > 0
              ? prev.roomHistories.filter((h) => !rhIdSet.has(h.id))
              : prev.roomHistories,
          maintenanceReports:
            mrIdSet.size > 0
              ? prev.maintenanceReports.filter((r) => !mrIdSet.has(r.id))
              : prev.maintenanceReports,
          expenses:
            expIdSet.size > 0
              ? prev.expenses.filter((ex) => !expIdSet.has(ex.id))
              : prev.expenses,
        };
        dataRef.current = nextState;
        return nextState;
      });

      beginWrite();
      try {
        const ops: Array<{ col: string; id: string }> = [
          ...Array.from(rhIdSet).map((id) => ({
            col: FIRESTORE_COLLECTIONS.room_histories,
            id,
          })),
          ...Array.from(mrIdSet).map((id) => ({
            col: FIRESTORE_COLLECTIONS.maintenance_reports,
            id,
          })),
          ...Array.from(expIdSet).map((id) => ({
            col: FIRESTORE_COLLECTIONS.expenses,
            id,
          })),
        ];
        const CHUNK_SIZE = 400;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + CHUNK_SIZE)) {
            batch.delete(doc(db, op.col, op.id));
          }
          await batch.commit();
        }
        endWrite();
        showToast(`Đã xóa ${deletedItemCount} mục`);
        return { ok: true, deletedCount: deletedItemCount };
      } catch (err) {
        dataRef.current = prevState;
        setData(prevState);
        endWrite(err);
        return {
          ok: false,
          deletedCount: 0,
          error: formatFirestoreErrorMessage(err),
        };
      }
    },
    [activeAccount, beginWrite, endWrite, showToast]
  );

  return (
    <StoreContext.Provider
      value={{
        buildings: scopedWorkspace.buildings,
        rooms: scopedWorkspace.rooms,
        expenses: scopedWorkspace.expenses,
        invoices: scopedWorkspace.invoices,
        residences: scopedWorkspace.residences,
        assets: scopedWorkspace.assets,
        roomHistories: scopedWorkspace.roomHistories,
        documents: scopedWorkspace.documents,
        maintenanceReports: scopedWorkspace.maintenanceReports,
        shareholderReports: shareholderScope.reports,
        accounts: exposedAccounts,
        allBuildings: isTenantAccount(activeAccount)
          ? scopedWorkspace.buildings
          : activeAllBuildings,
        activeAccount,
        activePermissions,
        isSuperAdmin,
        shareholderBuildings: shareholderScope.buildings,
        shareholderBuildingIds: shareholderScope.buildingIds,
        shareholderArchivedBuildings: shareholderScope.archivedBuildings,
        archivedBuildings,
        archivedDetailsByBuildingId,
        loadingArchivedBuildingId,
        loadArchivedBuildingDetails,
        canAccessShareholders,
        shareholderInvoices: shareholderScope.invoices,
        shareholderRooms: shareholderScope.rooms,
        shareholderExpenses: shareholderScope.expenses,
        shareholderCloudError,
        accountResolved,
        authLoading,
        isAuthenticated,
        forcedLogoutNotice,
        clearForcedLogoutNotice,
        loadingData,
        syncing,
        cloudStatus,
        cloudError,
        isCloudEmpty,
        lastSyncedAt,
        toastMessage,
        showToast,
        syncLocalDataToFirebase,
        retryCloudConnection,
        resetTrialData,
        loginWithCredentials,
        logout,
        saveAccount,
        toggleAccountStatus,
        deleteAccount,
        seoTeamMembers,
        saveSeoTeamMember,
        toggleSeoTeamMemberStatus,
        deleteSeoTeamMember,
        updateMyAccountProfile,
        saveBuilding,
        updateBuildingSeoCommission,
        saveBuildingFloors,
        deleteBuilding,
        archiveBuilding,
        saveRoom,
        updateRoomStatus,
        quickToggleRoomSeo,
        updateRoomRenewalStatus,
        updateRoomPaymentStatus,
        updateRoomResidenceExpiry,
        updateRoomBilling,
        deleteRoom,
        deleteRoomsBatch,
        deleteTenantEntriesBatch,
        reorderRoomsLayout,
        batchUpdateRoomBilling,
        checkoutRoom,
        addRoomHistory,
        deleteRoomHistory,
        deleteRoomUtilityPeriodsBatch,
        deleteBuildingUtilityPeriodEntriesBatch,
        updateUtilityPeriodEntry,
        deleteHistoryEntriesBatch,
        updateRoomHistory,
        addExpense,
        updateExpense,
        deleteExpense,
        syncBuildingMasterRentExpenseDocs,
        saveMasterRentOverride,
        resetMasterRentToContract,
        saveElectricityOverride,
        resetElectricityToAuto,
        resetMaintenanceOverride,
        saveAutoIncomeOverride,
        resetAutoIncomeToFormula,
        saveEndOfMonthExpense,
        saveResidence,
        completeResidenceAlert,
        renewRoomContract,
        deleteResidence,
        deleteResidencesBatch,
        saveAsset,
        saveAssetsBatch,
        updateAssetCondition,
        deleteAsset,
        deleteAssetScopesBatch,
        copyRoomAssetsBatch,
        saveArchiveDocument,
        saveArchiveDocumentsBatch,
        deleteArchiveDocument,
        deleteArchiveDocumentsBatch,
        saveBuildingShareholders,
        saveShareholderMonthlyReport,
        toggleShareholderPayout,
        cleanupPre2027CashflowData,
        unlockBuildingPeriodsEarly,
        saveMaintenanceReport,
        updateMaintenanceReportStatus,
        deleteMaintenanceReport,
        deleteMaintenanceReportsBatch,
        syncExistingTenantAccounts,
        mergeDuplicateTenantAccounts,
        myShareholderContributions,
        myShareholderPayoutHistory,
        capitalProjects,
        capitalRegistrations,
        capitalCloudError,
        saveCapitalProject,
        toggleCapitalProjectActive,
        deleteCapitalProject,
        submitCapitalRegistration,
        approveCapitalRegistration,
        rejectCapitalRegistration,
        managedShareholder2Accounts,
        saveShareholder2Account,
        toggleShareholder2Status,
        deleteShareholder2Account,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
