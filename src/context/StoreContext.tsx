import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import {
  AccountPermissions,
  AccountRole,
  AccountStatus,
  AssetItem,
  Building,
  Expense,
  LIMITS,
  ResidenceRecord,
  Room,
  RoomMember,
  RoomPaymentStatus,
  StaffAccount,
  calculateRoomMonthlyTotal,
  countRoomVehicles,
  normalizeAccountPermissions,
} from '../types';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BUILDING_EXTERIOR_SAMPLE,
  DEFAULT_HOUSE_RULES,
  getDefaultSampleAccounts,
  getInitialSampleData,
} from '../data/sampleData';

const TRIAL_STORAGE_KEY = 'zinhome_trial_data_v1';
const ACTIVE_ACCOUNT_STORAGE_KEY = 'zinhome_active_account_v1';

interface WorkspaceData {
  buildings: Building[];
  rooms: Room[];
  expenses: Expense[];
  residences: ResidenceRecord[];
  assets: AssetItem[];
  accounts: StaffAccount[];
}

interface StoreContextValue extends WorkspaceData {
  allBuildings: Building[];
  activeAccount: StaffAccount;
  activePermissions: AccountPermissions;
  authReady: boolean;
  user: User | null;
  loadingData: boolean;
  syncing: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  resetTrialData: () => void;

  switchActiveAccount: (accountId: string) => void;
  loginStaffAccount: (
    identifier: string,
    accessCode: string
  ) => Promise<{ ok: boolean; error?: string }>;
  saveAccount: (account: StaffAccount, isNew: boolean) => Promise<void>;
  toggleAccountStatus: (accountId: string, status: AccountStatus) => Promise<void>;
  deleteAccount: (accountId: string) => Promise<void>;

  saveBuilding: (building: Building, isNew: boolean) => Promise<void>;
  deleteBuilding: (buildingId: string) => Promise<void>;

  saveRoom: (room: Room, isNew: boolean) => Promise<void>;
  updateRoomStatus: (roomId: string, status: Room['status']) => Promise<void>;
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
    }
  ) => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;

  addExpense: (expense: Expense) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;

  saveResidence: (record: ResidenceRecord, isNew: boolean) => Promise<void>;
  deleteResidence: (residenceId: string) => Promise<void>;

  saveAsset: (asset: AssetItem, isNew: boolean) => Promise<void>;
  updateAssetCondition: (
    assetId: string,
    condition: AssetItem['condition'],
    note: string
  ) => Promise<void>;
  deleteAsset: (assetId: string) => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function normalizeBuildingRecord(b: Partial<Building>, fallback?: Building): Building {
  const images =
    Array.isArray(b.images) && b.images.length > 0
      ? b.images
      : fallback?.images || [BUILDING_EXTERIOR_SAMPLE];
  return {
    id: b.id || fallback?.id || '',
    ownerId: b.ownerId || fallback?.ownerId || 'trial_user',
    name: b.name || fallback?.name || 'Zin Home',
    address: b.address || fallback?.address || '',
    totalFloors: Math.max(1, Number(b.totalFloors) || fallback?.totalFloors || 3),
    operationNote: b.operationNote ?? fallback?.operationNote ?? '',
    defaultElecPrice: Number(b.defaultElecPrice) || fallback?.defaultElecPrice || 3800,
    waterMode: b.waterMode === 'per_person' || b.waterMode === 'meter' ? b.waterMode : fallback?.waterMode || 'meter',
    defaultWaterPrice: Number(b.defaultWaterPrice) || fallback?.defaultWaterPrice || 22000,
    waterPerPersonPrice:
      b.waterPerPersonPrice !== undefined
        ? Number(b.waterPerPersonPrice) || 0
        : fallback?.waterPerPersonPrice ?? 100000,
    defaultServiceFee:
      b.defaultServiceFee !== undefined
        ? Number(b.defaultServiceFee) || 0
        : fallback?.defaultServiceFee ?? 150000,
    defaultParkingFee:
      b.defaultParkingFee !== undefined
        ? Number(b.defaultParkingFee) || 0
        : fallback?.defaultParkingFee ?? 120000,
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
    leaseFiles: Array.isArray(b.leaseFiles) ? b.leaseFiles : fallback?.leaseFiles || [],
    pcccItems: Array.isArray(b.pcccItems) ? b.pcccItems : fallback?.pcccItems || [],
    houseRules: b.houseRules ?? fallback?.houseRules ?? DEFAULT_HOUSE_RULES,
  };
}

function normalizeRoomRecord(r: Partial<Room> & { id: string }, fallback?: Room): Room {
  const status = r.status || fallback?.status || 'vacant';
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
    members = r.members;
  } else if (fallback?.members && fallback.members.length > 0) {
    members = fallback.members;
  } else if ((status === 'occupied' || status === 'expiring') && r.tenantName) {
    members = [
      {
        id: `mem_${r.id}_1`,
        fullName: r.tenantName,
        phone: r.tenantPhone || '',
        vehicleType: (Number(r.parkingFee) || 0) > 0 ? 'Xe máy' : 'Không có xe',
        licensePlate: '',
        isRepresentative: true,
      },
    ];
  }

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

  return {
    ...(fallback as Room),
    ...(r as Room),
    status,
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
    members,
    isPaidThisMonth: paymentStatus === 'paid',
  };
}

function normalizeAccountRecord(
  a: Partial<StaffAccount> & { id: string },
  fallback?: StaffAccount
): StaffAccount {
  const role: AccountRole =
    a.role === 'admin' ||
    a.role === 'manager' ||
    a.role === 'accountant' ||
    a.role === 'staff' ||
    a.role === 'viewer'
      ? a.role
      : fallback?.role || 'viewer';
  const status: AccountStatus =
    a.status === 'locked' || a.status === 'active'
      ? a.status
      : fallback?.status || 'active';
  const buildingScope =
    a.buildingScope === 'specific' || a.buildingScope === 'all'
      ? a.buildingScope
      : fallback?.buildingScope || 'all';
  const allowedBuildingIds = Array.isArray(a.allowedBuildingIds)
    ? a.allowedBuildingIds.filter((id): id is string => typeof id === 'string')
    : fallback?.allowedBuildingIds || [];

  return {
    id: a.id || fallback?.id || '',
    ownerId: a.ownerId || fallback?.ownerId || 'trial_user',
    fullName: a.fullName || fallback?.fullName || 'Người dùng Zin Home',
    username: a.username || fallback?.username || 'user',
    email: a.email ?? fallback?.email ?? '',
    phone: a.phone ?? fallback?.phone ?? '',
    accessCode: a.accessCode ?? fallback?.accessCode ?? '',
    role,
    status,
    buildingScope,
    allowedBuildingIds,
    permissions: normalizeAccountPermissions(role, a.permissions || fallback?.permissions),
    note: a.note ?? fallback?.note ?? '',
    createdAt: typeof a.createdAt === 'string' ? a.createdAt : fallback?.createdAt || '2026-12-12',
  };
}

function loadTrialData(): WorkspaceData {
  try {
    const raw = localStorage.getItem(TRIAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
      if (parsed && Array.isArray(parsed.buildings) && Array.isArray(parsed.rooms)) {
        const sampleSeed = getInitialSampleData('trial_user');
        const sampleBuildingsById = new Map(sampleSeed.buildings.map((b) => [b.id, b]));
        const sampleRoomsById = new Map(sampleSeed.rooms.map((r) => [r.id, r]));
        const sampleAccountsById = new Map(sampleSeed.accounts.map((a) => [a.id, a]));
        const rawAccounts =
          Array.isArray(parsed.accounts) && parsed.accounts.length > 0
            ? parsed.accounts
            : sampleSeed.accounts;
        return {
          buildings: parsed.buildings.map((b) =>
            normalizeBuildingRecord(b, sampleBuildingsById.get(b.id))
          ),
          rooms: parsed.rooms.map((r) => normalizeRoomRecord(r, sampleRoomsById.get(r.id))),
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : sampleSeed.expenses,
          residences: Array.isArray(parsed.residences) ? parsed.residences : sampleSeed.residences,
          assets: Array.isArray(parsed.assets) ? parsed.assets : sampleSeed.assets,
          accounts: rawAccounts.map((a) =>
            normalizeAccountRecord(a, sampleAccountsById.get(a.id))
          ),
        };
      }
    }
  } catch {
    // Fallback to fresh sample data
  }
  return getInitialSampleData('trial_user');
}

function loadStoredActiveAccountId(): string {
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY) || 'acc_admin';
  } catch {
    return 'acc_admin';
  }
}

function clampStr(val: string, max: number): string {
  return (val || '').slice(0, max);
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [data, setData] = useState<WorkspaceData>(() => loadTrialData());
  const [activeAccountId, setActiveAccountId] = useState<string>(() =>
    loadStoredActiveAccountId()
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 2800);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!user && authReady) {
      try {
        localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(data));
      } catch {
        // Ignore storage quota issues
      }
    }
  }, [data, user, authReady]);

  const loadUserWorkspace = useCallback(async (currentUser: User) => {
    const uid = currentUser.uid;
    setLoadingData(true);
    try {
      const userDocRef = doc(db, 'users', uid);
      let userSnap;
      try {
        userSnap = await getDoc(userDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }

      if (!userSnap.exists() || !userSnap.data()?.seeded) {
        const seed = getInitialSampleData(uid);
        const batch = writeBatch(db);
        const now = serverTimestamp();

        batch.set(userDocRef, {
          uid,
          displayName: clampStr(currentUser.displayName || 'Chủ nhà Zin Home', LIMITS.NAME_MAX),
          email: clampStr(currentUser.email || 'user@zinhome.vn', 160),
          seeded: true,
          createdAt: now,
          updatedAt: now,
        });

        for (const b of seed.buildings) {
          batch.set(doc(db, 'users', uid, 'buildings', b.id), {
            ...b,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        for (const r of seed.rooms) {
          batch.set(doc(db, 'users', uid, 'rooms', r.id), {
            ...r,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        for (const e of seed.expenses) {
          batch.set(doc(db, 'users', uid, 'expenses', e.id), {
            ...e,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        for (const res of seed.residences) {
          batch.set(doc(db, 'users', uid, 'residences', res.id), {
            ...res,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        for (const ast of seed.assets) {
          batch.set(doc(db, 'users', uid, 'assets', ast.id), {
            ...ast,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        for (const acc of seed.accounts) {
          batch.set(doc(db, 'users', uid, 'accounts', acc.id), {
            ...acc,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }

        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/seed`);
        }
        setData(seed);
        return;
      }

      const fetchCol = async <T,>(colName: string): Promise<T[]> => {
        const path = `users/${uid}/${colName}`;
        try {
          const q = query(
            collection(db, 'users', uid, colName),
            where('ownerId', '==', uid),
            limit(100)
          );
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as T);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      };

      const [rawBuildings, rawRooms, expenses, residences, assets, rawAccounts] = await Promise.all([
        fetchCol<Building>('buildings'),
        fetchCol<Room>('rooms'),
        fetchCol<Expense>('expenses'),
        fetchCol<ResidenceRecord>('residences'),
        fetchCol<AssetItem>('assets'),
        fetchCol<StaffAccount>('accounts'),
      ]);

      const sampleFallback = getInitialSampleData(uid);
      const sampleBuildingsById = new Map(sampleFallback.buildings.map((b) => [b.id, b]));
      const sampleRoomsById = new Map(sampleFallback.rooms.map((r) => [r.id, r]));
      const sampleAccountsById = new Map(sampleFallback.accounts.map((a) => [a.id, a]));

      let accounts: StaffAccount[];
      if (rawAccounts.length === 0) {
        const defaultAccs = getDefaultSampleAccounts(uid);
        const batch = writeBatch(db);
        const now = serverTimestamp();
        for (const acc of defaultAccs) {
          batch.set(doc(db, 'users', uid, 'accounts', acc.id), {
            ...acc,
            ownerId: uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/accounts_seed`);
        }
        accounts = defaultAccs;
      } else {
        accounts = rawAccounts.map((a) =>
          normalizeAccountRecord(a, sampleAccountsById.get(a.id))
        );
      }

      const buildings = rawBuildings.map((b) =>
        normalizeBuildingRecord(b, sampleBuildingsById.get(b.id))
      );
      const rooms = rawRooms.map((r) =>
        normalizeRoomRecord(r, sampleRoomsById.get(r.id))
      );

      setData({ buildings, rooms, expenses, residences, assets, accounts });
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        loadUserWorkspace(u);
      } else {
        setData(loadTrialData());
      }
    });
    return unsub;
  }, [loadUserWorkspace]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Đã đăng nhập và đồng bộ dữ liệu Zin Home');
    } catch (err) {
      console.error('Lỗi đăng nhập Google:', err);
      showToast('Chưa thể đăng nhập Google. Bạn vẫn có thể dùng thử bình thường.');
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setData(loadTrialData());
    showToast('Đã đăng xuất về chế độ dùng thử');
  }, [showToast]);

  const resetTrialData = useCallback(() => {
    const fresh = getInitialSampleData('trial_user');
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

  const activeAccount = useMemo<StaffAccount>(() => {
    const found = data.accounts.find((a) => a.id === activeAccountId);
    if (found) return found;
    const activeAdmin =
      data.accounts.find((a) => a.role === 'admin' && a.status === 'active') ||
      data.accounts[0];
    if (activeAdmin) return activeAdmin;
    return getDefaultSampleAccounts(user?.uid || 'trial_user')[0];
  }, [data.accounts, activeAccountId, user]);

  const activePermissions = useMemo<AccountPermissions>(
    () => normalizeAccountPermissions(activeAccount.role, activeAccount.permissions),
    [activeAccount]
  );

  const scopedWorkspace = useMemo(() => {
    const isUnrestricted =
      activeAccount.role === 'admin' || activeAccount.buildingScope === 'all';
    if (isUnrestricted) {
      return {
        buildings: data.buildings,
        rooms: data.rooms,
        expenses: data.expenses,
        residences: data.residences,
        assets: data.assets,
      };
    }
    const allowedSet = new Set(activeAccount.allowedBuildingIds);
    return {
      buildings: data.buildings.filter((b) => allowedSet.has(b.id)),
      rooms: data.rooms.filter((r) => allowedSet.has(r.buildingId)),
      expenses: data.expenses.filter((e) => allowedSet.has(e.buildingId)),
      residences: data.residences.filter((res) => allowedSet.has(res.buildingId)),
      assets: data.assets.filter((a) => allowedSet.has(a.buildingId)),
    };
  }, [data, activeAccount]);

  const switchActiveAccount = useCallback(
    (accountId: string) => {
      const target = data.accounts.find((a) => a.id === accountId);
      if (!target) return;
      setActiveAccountId(target.id);
      try {
        localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, target.id);
      } catch {
        // Ignore storage error
      }
      if (target.status === 'locked') {
        showToast(`Tài khoản ${target.fullName} đang bị tạm khóa`);
      } else {
        showToast(`Đã chuyển sang tài khoản ${target.fullName}`);
      }
    },
    [data.accounts, showToast]
  );

  const loginStaffAccount = useCallback(
    async (
      identifier: string,
      accessCode: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const needle = identifier.trim().toLowerCase();
      const pass = accessCode.trim();
      if (!needle) {
        return { ok: false, error: 'Vui lòng nhập tên đăng nhập, email hoặc số điện thoại.' };
      }
      const match = data.accounts.find(
        (acc) =>
          acc.username.toLowerCase() === needle ||
          acc.email.toLowerCase() === needle ||
          acc.phone.replace(/\s+/g, '') === needle.replace(/\s+/g, '')
      );
      if (!match) {
        return { ok: false, error: 'Không tìm thấy tài khoản phù hợp.' };
      }
      if (match.accessCode && match.accessCode !== pass) {
        return { ok: false, error: 'Mã truy cập / mật khẩu chưa chính xác.' };
      }
      if (match.status === 'locked') {
        return {
          ok: false,
          error: 'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ Admin để mở khóa.',
        };
      }
      setActiveAccountId(match.id);
      try {
        localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, match.id);
      } catch {
        // Ignore storage error
      }
      showToast(`Đăng nhập thành công: ${match.fullName}`);
      return { ok: true };
    },
    [data.accounts, showToast]
  );

  const saveAccount = useCallback(
    async (account: StaffAccount, isNew: boolean) => {
      const uid = user?.uid || 'trial_user';
      const role = account.role;
      const cleanPermissions = normalizeAccountPermissions(role, account.permissions);
      const cleanBuildingIds =
        account.buildingScope === 'specific'
          ? Array.from(new Set(account.allowedBuildingIds)).slice(0, 50)
          : [];

      const clean: StaffAccount = {
        id: account.id,
        ownerId: uid,
        fullName: clampStr(account.fullName.trim(), LIMITS.NAME_MAX),
        username: clampStr(account.username.trim().toLowerCase(), 80),
        email: clampStr(account.email.trim(), 160),
        phone: clampStr(account.phone.trim(), LIMITS.PHONE_MAX),
        accessCode: clampStr(account.accessCode.trim(), 64),
        role,
        status: account.status === 'locked' ? 'locked' : 'active',
        buildingScope: account.buildingScope === 'specific' ? 'specific' : 'all',
        allowedBuildingIds: cleanBuildingIds,
        permissions: cleanPermissions,
        note: clampStr(account.note.trim(), LIMITS.NOTE_MAX),
        createdAt: account.createdAt || '2026-12-12',
      };

      setData((prev) => ({
        ...prev,
        accounts: isNew
          ? [clean, ...prev.accounts]
          : prev.accounts.map((a) => (a.id === clean.id ? clean : a)),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/accounts/${clean.id}`;
        try {
          if (isNew) {
            await setDoc(doc(db, 'users', uid, 'accounts', clean.id), {
              id: clean.id,
              ownerId: clean.ownerId,
              fullName: clean.fullName,
              username: clean.username,
              email: clean.email,
              phone: clean.phone,
              accessCode: clean.accessCode,
              role: clean.role,
              status: clean.status,
              buildingScope: clean.buildingScope,
              allowedBuildingIds: clean.allowedBuildingIds,
              permissions: clean.permissions,
              note: clean.note,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', uid, 'accounts', clean.id), {
              fullName: clean.fullName,
              username: clean.username,
              email: clean.email,
              phone: clean.phone,
              accessCode: clean.accessCode,
              role: clean.role,
              status: clean.status,
              buildingScope: clean.buildingScope,
              allowedBuildingIds: clean.allowedBuildingIds,
              permissions: clean.permissions,
              note: clean.note,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(
        isNew
          ? `Đã cấp tài khoản mới cho ${clean.fullName}`
          : `Đã cập nhật phân quyền cho ${clean.fullName}`
      );
    },
    [user, showToast]
  );

  const toggleAccountStatus = useCallback(
    async (accountId: string, status: AccountStatus) => {
      const uid = user?.uid || 'trial_user';
      const target = data.accounts.find((a) => a.id === accountId);
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === accountId ? { ...a, status } : a
        ),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/accounts/${accountId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'accounts', accountId), {
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(
        status === 'locked'
          ? `Đã tạm khóa tài khoản ${target?.fullName || ''}`.trim()
          : `Đã mở khóa tài khoản ${target?.fullName || ''}`.trim()
      );
    },
    [user, data.accounts, showToast]
  );

  const deleteAccount = useCallback(
    async (accountId: string) => {
      const uid = user?.uid || 'trial_user';
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== accountId),
      }));

      if (user) {
        setSyncing(true);
        try {
          await deleteDoc(doc(db, 'users', uid, 'accounts', accountId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/accounts/${accountId}`);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã xóa tài khoản người dùng');
    },
    [user, showToast]
  );

  const saveBuilding = useCallback(
    async (building: Building, isNew: boolean) => {
      const uid = user?.uid || 'trial_user';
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

      const clean: Building = {
        id: building.id,
        ownerId: uid,
        name: clampStr(building.name.trim(), LIMITS.NAME_MAX),
        address: clampStr(building.address.trim(), LIMITS.ADDRESS_MAX),
        totalFloors: Math.min(100, Math.max(1, Number(building.totalFloors) || 1)),
        operationNote: clampStr((building.operationNote || '').trim(), LIMITS.OP_NOTE_MAX),
        defaultElecPrice: Math.max(0, Number(building.defaultElecPrice) || 0),
        waterMode: building.waterMode === 'per_person' ? 'per_person' : 'meter',
        defaultWaterPrice: Math.max(0, Number(building.defaultWaterPrice) || 0),
        waterPerPersonPrice: Math.max(0, Number(building.waterPerPersonPrice) || 0),
        defaultServiceFee: Math.max(0, Number(building.defaultServiceFee) || 0),
        defaultParkingFee: Math.max(0, Number(building.defaultParkingFee) || 0),
        images: cleanImages,
        coverImageIndex: cleanCoverIdx,
        floorPlanImage: clampStr((building.floorPlanImage || '').trim(), LIMITS.URL_MAX),
        floorPlanNote: clampStr((building.floorPlanNote || '').trim(), LIMITS.FLOORPLAN_NOTE_MAX),
        landlordName: clampStr((building.landlordName || '').trim(), LIMITS.NAME_MAX),
        landlordPhone: clampStr((building.landlordPhone || '').trim(), LIMITS.PHONE_MAX),
        leaseStart: clampStr((building.leaseStart || '').trim(), LIMITS.DATE_MAX),
        leaseEnd: clampStr((building.leaseEnd || '').trim(), LIMITS.DATE_MAX),
        leaseFiles: cleanLeaseFiles,
        pcccItems: cleanPccc,
        houseRules: clampStr((building.houseRules || '').trim(), LIMITS.HOUSE_RULES_MAX),
      };

      setData((prev) => ({
        ...prev,
        buildings: isNew
          ? [...prev.buildings, clean]
          : prev.buildings.map((b) => (b.id === clean.id ? clean : b)),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/buildings/${clean.id}`;
        try {
          if (isNew) {
            await setDoc(doc(db, 'users', uid, 'buildings', clean.id), {
              ...clean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', uid, 'buildings', clean.id), {
              name: clean.name,
              address: clean.address,
              totalFloors: clean.totalFloors,
              operationNote: clean.operationNote,
              defaultElecPrice: clean.defaultElecPrice,
              waterMode: clean.waterMode,
              defaultWaterPrice: clean.defaultWaterPrice,
              waterPerPersonPrice: clean.waterPerPersonPrice,
              defaultServiceFee: clean.defaultServiceFee,
              defaultParkingFee: clean.defaultParkingFee,
              images: clean.images,
              coverImageIndex: clean.coverImageIndex,
              floorPlanImage: clean.floorPlanImage,
              floorPlanNote: clean.floorPlanNote,
              landlordName: clean.landlordName,
              landlordPhone: clean.landlordPhone,
              leaseStart: clean.leaseStart,
              leaseEnd: clean.leaseEnd,
              leaseFiles: clean.leaseFiles,
              pcccItems: clean.pcccItems,
              houseRules: clean.houseRules,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(isNew ? 'Đã thêm tòa nhà mới' : 'Đã lưu hồ sơ tòa nhà');
    },
    [user, showToast]
  );

  const deleteBuilding = useCallback(
    async (buildingId: string) => {
      const uid = user?.uid || 'trial_user';
      const roomIdsToDelete = data.rooms
        .filter((r) => r.buildingId === buildingId)
        .map((r) => r.id);
      const expenseIdsToDelete = data.expenses
        .filter((e) => e.buildingId === buildingId)
        .map((e) => e.id);
      const resIdsToDelete = data.residences
        .filter((r) => r.buildingId === buildingId)
        .map((r) => r.id);
      const assetIdsToDelete = data.assets
        .filter((a) => a.buildingId === buildingId)
        .map((a) => a.id);

      setData((prev) => ({
        ...prev,
        buildings: prev.buildings.filter((b) => b.id !== buildingId),
        rooms: prev.rooms.filter((r) => r.buildingId !== buildingId),
        expenses: prev.expenses.filter((e) => e.buildingId !== buildingId),
        residences: prev.residences.filter((r) => r.buildingId !== buildingId),
        assets: prev.assets.filter((a) => a.buildingId !== buildingId),
      }));

      if (user) {
        setSyncing(true);
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'users', uid, 'buildings', buildingId));
          roomIdsToDelete.forEach((id) => batch.delete(doc(db, 'users', uid, 'rooms', id)));
          expenseIdsToDelete.forEach((id) => batch.delete(doc(db, 'users', uid, 'expenses', id)));
          resIdsToDelete.forEach((id) => batch.delete(doc(db, 'users', uid, 'residences', id)));
          assetIdsToDelete.forEach((id) => batch.delete(doc(db, 'users', uid, 'assets', id)));
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/buildings/${buildingId}`);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã xóa tòa nhà và các phòng liên quan');
    },
    [user, data.rooms, data.expenses, data.residences, data.assets, showToast]
  );

  const saveRoom = useCallback(
    async (room: Room, isNew: boolean) => {
      const uid = user?.uid || 'trial_user';
      let cleanMembers: RoomMember[] = (room.members || []).slice(0, 20).map((m) => ({
        id: clampStr(m.id || `mem_${Date.now()}`, 64),
        fullName: clampStr((m.fullName || '').trim(), LIMITS.NAME_MAX),
        phone: clampStr((m.phone || '').trim(), LIMITS.PHONE_MAX),
        vehicleType: clampStr((m.vehicleType || 'Không có xe').trim(), LIMITS.VEHICLE_TYPE_MAX),
        licensePlate: clampStr((m.licensePlate || '').trim().toUpperCase(), LIMITS.PLATE_MAX),
        isRepresentative: Boolean(m.isRepresentative),
      }));

      if (room.status === 'vacant' && !room.tenantName.trim()) {
        cleanMembers = [];
      } else if (
        cleanMembers.length === 0 &&
        (room.status === 'occupied' || room.status === 'expiring') &&
        room.tenantName.trim()
      ) {
        cleanMembers = [
          {
            id: `mem_${room.id}_1`,
            fullName: clampStr(room.tenantName.trim(), LIMITS.NAME_MAX),
            phone: clampStr(room.tenantPhone.trim(), LIMITS.PHONE_MAX),
            vehicleType: (Number(room.parkingFee) || 0) > 0 ? 'Xe máy' : 'Không có xe',
            licensePlate: '',
            isRepresentative: true,
          },
        ];
      }

      const repMember =
        cleanMembers.find((m) => m.isRepresentative) || cleanMembers[0] || null;

      const cleanOccupants =
        cleanMembers.length > 0
          ? cleanMembers.length
          : room.status === 'vacant' || room.status === 'maintenance'
            ? Math.min(20, Math.max(0, Number(room.occupants) || 0))
            : Math.min(20, Math.max(1, Number(room.occupants) || 1));

      const cleanVehicles =
        cleanMembers.length > 0
          ? countRoomVehicles(cleanMembers)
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

      const clean: Room = {
        ...room,
        ownerId: uid,
        code: clampStr(room.code.trim(), LIMITS.CODE_MAX),
        floor: Math.max(0, Number(room.floor) || 1),
        area: Math.max(1, Number(room.area) || 1),
        occupants: cleanOccupants,
        vehicleCount: cleanVehicles,
        rentPrice: Math.max(0, Number(room.rentPrice) || 0),
        tenantName: clampStr((room.tenantName || repMember?.fullName || '').trim(), LIMITS.NAME_MAX),
        tenantPhone: clampStr((room.tenantPhone || repMember?.phone || '').trim(), LIMITS.PHONE_MAX),
        contractStart: clampStr((room.contractStart || '').trim(), LIMITS.DATE_MAX),
        contractEnd: clampStr((room.contractEnd || '').trim(), LIMITS.DATE_MAX),
        residenceExpiry: clampStr((room.residenceExpiry || '').trim(), LIMITS.DATE_MAX),
        paymentStatus: cleanPaymentStatus,
        members: cleanMembers,
        imageUrl: clampStr((room.imageUrl || '').trim(), LIMITS.URL_MAX),
        description: clampStr((room.description || '').trim(), LIMITS.DESC_MAX),
        elecOld: Math.max(0, Number(room.elecOld) || 0),
        elecNew: Math.max(0, Number(room.elecNew) || 0),
        waterOld: Math.max(0, Number(room.waterOld) || 0),
        waterNew: Math.max(0, Number(room.waterNew) || 0),
        serviceFee: Math.max(0, Number(room.serviceFee) || 0),
        parkingFee: Math.max(0, Number(room.parkingFee) || 0),
        isPaidThisMonth: isPaid,
        paidAmount: cleanPaidAmount,
      };

      setData((prev) => ({
        ...prev,
        rooms: isNew
          ? [...prev.rooms, clean]
          : prev.rooms.map((r) => (r.id === clean.id ? clean : r)),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/rooms/${clean.id}`;
        try {
          if (isNew) {
            await setDoc(doc(db, 'users', uid, 'rooms', clean.id), {
              ...clean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', uid, 'rooms', clean.id), {
              code: clean.code,
              floor: clean.floor,
              area: clean.area,
              occupants: clean.occupants,
              vehicleCount: clean.vehicleCount,
              rentPrice: clean.rentPrice,
              status: clean.status,
              tenantName: clean.tenantName,
              tenantPhone: clean.tenantPhone,
              contractStart: clean.contractStart,
              contractEnd: clean.contractEnd,
              residenceExpiry: clean.residenceExpiry,
              paymentStatus: clean.paymentStatus,
              isPaidThisMonth: clean.isPaidThisMonth,
              paidAmount: clean.paidAmount,
              elecOld: clean.elecOld,
              elecNew: clean.elecNew,
              waterOld: clean.waterOld,
              waterNew: clean.waterNew,
              serviceFee: clean.serviceFee,
              parkingFee: clean.parkingFee,
              members: clean.members,
              imageUrl: clean.imageUrl,
              description: clean.description,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(isNew ? `Đã thêm phòng ${clean.code}` : `Đã lưu thông tin ${clean.code}`);
    },
    [user, data.buildings, showToast]
  );

  const updateRoomStatus = useCallback(
    async (roomId: string, status: Room['status']) => {
      const uid = user?.uid || 'trial_user';
      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, status } : r)),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/rooms/${roomId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'rooms', roomId), {
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã cập nhật trạng thái phòng');
    },
    [user, showToast]
  );

  const updateRoomPaymentStatus = useCallback(
    async (roomId: string, paymentStatus: RoomPaymentStatus) => {
      const uid = user?.uid || 'trial_user';
      const targetRoom = data.rooms.find((r) => r.id === roomId);
      const targetBuilding = targetRoom
        ? data.buildings.find((b) => b.id === targetRoom.buildingId)
        : undefined;
      const isPaid = paymentStatus === 'paid';
      const nextPaidAmount =
        isPaid && targetRoom
          ? calculateRoomMonthlyTotal(targetRoom, targetBuilding).total
          : 0;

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
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/rooms/${roomId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'rooms', roomId), {
            paymentStatus,
            isPaidThisMonth: isPaid,
            paidAmount: nextPaidAmount,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }

      const labelMap: Record<RoomPaymentStatus, string> = {
        paid: `Đã thu tiền phòng ${targetRoom?.code || ''}`.trim(),
        upcoming: `Chuyển ${targetRoom?.code || 'phòng'} sang Sắp tới kỳ thu`,
        debt: `Đánh dấu ${targetRoom?.code || 'phòng'} Nợ / Chưa thu`,
      };
      showToast(labelMap[paymentStatus]);
    },
    [user, data.rooms, data.buildings, showToast]
  );

  const updateRoomResidenceExpiry = useCallback(
    async (roomId: string, residenceExpiry: string) => {
      const uid = user?.uid || 'trial_user';
      const cleanDate = clampStr(residenceExpiry.trim(), LIMITS.DATE_MAX);

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? { ...r, residenceExpiry: cleanDate } : r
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

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/rooms/${roomId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'rooms', roomId), {
            residenceExpiry: cleanDate,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã cập nhật hạn tạm trú của phòng');
    },
    [user, showToast]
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
      }
    ) => {
      const uid = user?.uid || 'trial_user';
      const existingRoom = data.rooms.find((r) => r.id === roomId);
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
      if (billing.members !== undefined) {
        const cleanMembers = billing.members.slice(0, 20).map((m) => ({
          id: clampStr(m.id || `mem_${Date.now()}`, 64),
          fullName: clampStr((m.fullName || '').trim(), LIMITS.NAME_MAX),
          phone: clampStr((m.phone || '').trim(), LIMITS.PHONE_MAX),
          vehicleType: clampStr((m.vehicleType || 'Không có xe').trim(), LIMITS.VEHICLE_TYPE_MAX),
          licensePlate: clampStr((m.licensePlate || '').trim().toUpperCase(), LIMITS.PLATE_MAX),
          isRepresentative: Boolean(m.isRepresentative),
        }));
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

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? { ...r, ...cleanBilling } : r
        ),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/rooms/${roomId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'rooms', roomId), {
            ...cleanBilling,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(
        cleanBilling.isPaidThisMonth
          ? 'Đã xác nhận thu tiền phòng tháng này'
          : 'Đã lưu chỉ số điện nước'
      );
    },
    [user, data.rooms, showToast]
  );

  const deleteRoom = useCallback(
    async (roomId: string) => {
      const uid = user?.uid || 'trial_user';
      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== roomId),
        residences: prev.residences.filter((res) => res.roomId !== roomId),
        assets: prev.assets.filter((a) => a.roomId !== roomId),
      }));

      if (user) {
        setSyncing(true);
        try {
          await deleteDoc(doc(db, 'users', uid, 'rooms', roomId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/rooms/${roomId}`);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã xóa phòng');
    },
    [user, showToast]
  );

  const addExpense = useCallback(
    async (expense: Expense) => {
      const uid = user?.uid || 'trial_user';
      const clean: Expense = {
        ...expense,
        ownerId: uid,
        title: clampStr(expense.title.trim(), LIMITS.TITLE_MAX),
        amount: Math.max(0, Number(expense.amount) || 0),
        expenseDate: clampStr(expense.expenseDate, LIMITS.DATE_MAX),
      };

      setData((prev) => ({
        ...prev,
        expenses: [clean, ...prev.expenses],
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/expenses/${clean.id}`;
        try {
          await setDoc(doc(db, 'users', uid, 'expenses', clean.id), {
            ...clean,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã thêm khoản chi phí');
    },
    [user, showToast]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      const uid = user?.uid || 'trial_user';
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== expenseId),
      }));

      if (user) {
        setSyncing(true);
        try {
          await deleteDoc(doc(db, 'users', uid, 'expenses', expenseId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/expenses/${expenseId}`);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã xóa khoản chi phí');
    },
    [user, showToast]
  );

  const saveResidence = useCallback(
    async (record: ResidenceRecord, isNew: boolean) => {
      const uid = user?.uid || 'trial_user';
      const clean: ResidenceRecord = {
        ...record,
        ownerId: uid,
        roomCode: clampStr(record.roomCode.trim(), LIMITS.CODE_MAX),
        tenantName: clampStr(record.tenantName.trim(), LIMITS.NAME_MAX),
        cccdNumber: clampStr(record.cccdNumber.trim(), 24),
        phone: clampStr(record.phone.trim(), LIMITS.PHONE_MAX),
        registeredDate: clampStr(record.registeredDate.trim(), LIMITS.DATE_MAX),
        expiryDate: clampStr(record.expiryDate.trim(), LIMITS.DATE_MAX),
        cccdFrontRef: clampStr(record.cccdFrontRef, 200),
        cccdBackRef: clampStr(record.cccdBackRef, 200),
        contractRef: clampStr(record.contractRef, 200),
        note: clampStr(record.note.trim(), LIMITS.NOTE_MAX),
      };

      setData((prev) => ({
        ...prev,
        residences: isNew
          ? [clean, ...prev.residences]
          : prev.residences.map((r) => (r.id === clean.id ? clean : r)),
        rooms: prev.rooms.map((rm) =>
          rm.id === clean.roomId
            ? { ...rm, residenceExpiry: clean.expiryDate }
            : rm
        ),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/residences/${clean.id}`;
        try {
          if (isNew) {
            await setDoc(doc(db, 'users', uid, 'residences', clean.id), {
              ...clean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', uid, 'residences', clean.id), {
              tenantName: clean.tenantName,
              cccdNumber: clean.cccdNumber,
              phone: clean.phone,
              status: clean.status,
              registeredDate: clean.registeredDate,
              expiryDate: clean.expiryDate,
              cccdFrontRef: clean.cccdFrontRef,
              cccdBackRef: clean.cccdBackRef,
              contractRef: clean.contractRef,
              note: clean.note,
              updatedAt: serverTimestamp(),
            });
          }
          if (clean.roomId) {
            await updateDoc(doc(db, 'users', uid, 'rooms', clean.roomId), {
              residenceExpiry: clean.expiryDate,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(isNew ? 'Đã thêm hồ sơ tạm trú' : 'Đã cập nhật hồ sơ & giấy tờ');
    },
    [user, showToast]
  );

  const deleteResidence = useCallback(
    async (residenceId: string) => {
      const uid = user?.uid || 'trial_user';
      setData((prev) => ({
        ...prev,
        residences: prev.residences.filter((r) => r.id !== residenceId),
      }));

      if (user) {
        setSyncing(true);
        try {
          await deleteDoc(doc(db, 'users', uid, 'residences', residenceId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/residences/${residenceId}`);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã xóa hồ sơ tạm trú');
    },
    [user, showToast]
  );

  const saveAsset = useCallback(
    async (asset: AssetItem, isNew: boolean) => {
      const uid = user?.uid || 'trial_user';
      const clean: AssetItem = {
        ...asset,
        ownerId: uid,
        roomCode: clampStr(asset.roomCode.trim(), LIMITS.CODE_MAX),
        name: clampStr(asset.name.trim(), LIMITS.NAME_MAX),
        category: clampStr(asset.category.trim(), LIMITS.CATEGORY_MAX),
        quantity: Math.max(1, Number(asset.quantity) || 1),
        note: clampStr(asset.note.trim(), LIMITS.NOTE_MAX),
      };

      setData((prev) => ({
        ...prev,
        assets: isNew
          ? [clean, ...prev.assets]
          : prev.assets.map((a) => (a.id === clean.id ? clean : a)),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/assets/${clean.id}`;
        try {
          if (isNew) {
            await setDoc(doc(db, 'users', uid, 'assets', clean.id), {
              ...clean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', uid, 'assets', clean.id), {
              buildingId: clean.buildingId,
              scope: clean.scope,
              roomId: clean.roomId,
              roomCode: clean.roomCode,
              name: clean.name,
              category: clean.category,
              quantity: clean.quantity,
              condition: clean.condition,
              note: clean.note,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(isNew ? 'Đã thêm tài sản mới' : 'Đã cập nhật thông tin tài sản');
    },
    [user, showToast]
  );

  const updateAssetCondition = useCallback(
    async (assetId: string, condition: AssetItem['condition'], note: string) => {
      const uid = user?.uid || 'trial_user';
      const cleanNote = clampStr(note.trim(), LIMITS.NOTE_MAX);
      setData((prev) => ({
        ...prev,
        assets: prev.assets.map((a) =>
          a.id === assetId ? { ...a, condition, note: cleanNote } : a
        ),
      }));

      if (user) {
        setSyncing(true);
        const path = `users/${uid}/assets/${assetId}`;
        try {
          await updateDoc(doc(db, 'users', uid, 'assets', assetId), {
            condition,
            note: cleanNote,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã cập nhật tình trạng tài sản');
    },
    [user, showToast]
  );

  const deleteAsset = useCallback(
    async (assetId: string) => {
      const uid = user?.uid || 'trial_user';
      setData((prev) => ({
        ...prev,
        assets: prev.assets.filter((a) => a.id !== assetId),
      }));

      if (user) {
        setSyncing(true);
        try {
          await deleteDoc(doc(db, 'users', uid, 'assets', assetId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/assets/${assetId}`);
        } finally {
          setSyncing(false);
        }
      }
      showToast('Đã xóa tài sản');
    },
    [user, showToast]
  );

  return (
    <StoreContext.Provider
      value={{
        buildings: scopedWorkspace.buildings,
        rooms: scopedWorkspace.rooms,
        expenses: scopedWorkspace.expenses,
        residences: scopedWorkspace.residences,
        assets: scopedWorkspace.assets,
        accounts: data.accounts,
        allBuildings: data.buildings,
        activeAccount,
        activePermissions,
        authReady,
        user,
        loadingData,
        syncing,
        toastMessage,
        showToast,
        signInWithGoogle,
        signOutUser,
        resetTrialData,
        switchActiveAccount,
        loginStaffAccount,
        saveAccount,
        toggleAccountStatus,
        deleteAccount,
        saveBuilding,
        deleteBuilding,
        saveRoom,
        updateRoomStatus,
        updateRoomPaymentStatus,
        updateRoomResidenceExpiry,
        updateRoomBilling,
        deleteRoom,
        addExpense,
        deleteExpense,
        saveResidence,
        deleteResidence,
        saveAsset,
        updateAssetCondition,
        deleteAsset,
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
