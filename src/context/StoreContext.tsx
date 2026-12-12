import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
  AssetItem,
  Building,
  Expense,
  LIMITS,
  ResidenceRecord,
  Room,
} from '../types';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { getInitialSampleData } from '../data/sampleData';

const TRIAL_STORAGE_KEY = 'zinhome_trial_data_v1';

interface WorkspaceData {
  buildings: Building[];
  rooms: Room[];
  expenses: Expense[];
  residences: ResidenceRecord[];
  assets: AssetItem[];
}

interface StoreContextValue extends WorkspaceData {
  authReady: boolean;
  user: User | null;
  loadingData: boolean;
  syncing: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  resetTrialData: () => void;

  saveBuilding: (building: Building, isNew: boolean) => Promise<void>;
  deleteBuilding: (buildingId: string) => Promise<void>;

  saveRoom: (room: Room, isNew: boolean) => Promise<void>;
  updateRoomStatus: (roomId: string, status: Room['status']) => Promise<void>;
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
    >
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

function loadTrialData(): WorkspaceData {
  try {
    const raw = localStorage.getItem(TRIAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceData;
      if (parsed && Array.isArray(parsed.buildings) && Array.isArray(parsed.rooms)) {
        const sampleSeed = getInitialSampleData('trial_user');
        const sampleById = new Map(sampleSeed.rooms.map((r) => [r.id, r]));
        return {
          ...parsed,
          rooms: parsed.rooms.map((r) => ({
            ...r,
            residenceExpiry:
              typeof r.residenceExpiry === 'string'
                ? r.residenceExpiry
                : sampleById.get(r.id)?.residenceExpiry ?? '',
          })),
        };
      }
    }
  } catch {
    // Fallback to fresh sample data
  }
  return getInitialSampleData('trial_user');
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

      const [buildings, rawRooms, expenses, residences, assets] = await Promise.all([
        fetchCol<Building>('buildings'),
        fetchCol<Room>('rooms'),
        fetchCol<Expense>('expenses'),
        fetchCol<ResidenceRecord>('residences'),
        fetchCol<AssetItem>('assets'),
      ]);

      const rooms = rawRooms.map((r) => ({
        ...r,
        residenceExpiry: r.residenceExpiry ?? '',
      }));

      setData({ buildings, rooms, expenses, residences, assets });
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
    localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(fresh));
    showToast('Đã khôi phục dữ liệu mẫu ban đầu');
  }, [showToast]);

  const saveBuilding = useCallback(
    async (building: Building, isNew: boolean) => {
      const uid = user?.uid || 'trial_user';
      const clean: Building = {
        id: building.id,
        ownerId: uid,
        name: clampStr(building.name.trim(), LIMITS.NAME_MAX),
        address: clampStr(building.address.trim(), LIMITS.ADDRESS_MAX),
        defaultElecPrice: Math.max(0, Number(building.defaultElecPrice) || 0),
        defaultWaterPrice: Math.max(0, Number(building.defaultWaterPrice) || 0),
        defaultServiceFee: Math.max(0, Number(building.defaultServiceFee) || 0),
        defaultParkingFee: Math.max(0, Number(building.defaultParkingFee) || 0),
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
              defaultElecPrice: clean.defaultElecPrice,
              defaultWaterPrice: clean.defaultWaterPrice,
              defaultServiceFee: clean.defaultServiceFee,
              defaultParkingFee: clean.defaultParkingFee,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
        } finally {
          setSyncing(false);
        }
      }
      showToast(isNew ? 'Đã thêm tòa nhà mới' : 'Đã cập nhật thông tin tòa nhà');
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
      const clean: Room = {
        ...room,
        ownerId: uid,
        code: clampStr(room.code.trim(), LIMITS.CODE_MAX),
        floor: Math.max(0, Number(room.floor) || 1),
        area: Math.max(1, Number(room.area) || 1),
        rentPrice: Math.max(0, Number(room.rentPrice) || 0),
        tenantName: clampStr(room.tenantName.trim(), LIMITS.NAME_MAX),
        tenantPhone: clampStr(room.tenantPhone.trim(), LIMITS.PHONE_MAX),
        contractEnd: clampStr(room.contractEnd.trim(), LIMITS.DATE_MAX),
        residenceExpiry: clampStr((room.residenceExpiry || '').trim(), LIMITS.DATE_MAX),
        imageUrl: clampStr(room.imageUrl.trim(), LIMITS.URL_MAX),
        description: clampStr(room.description.trim(), LIMITS.DESC_MAX),
        elecOld: Math.max(0, Number(room.elecOld) || 0),
        elecNew: Math.max(0, Number(room.elecNew) || 0),
        waterOld: Math.max(0, Number(room.waterOld) || 0),
        waterNew: Math.max(0, Number(room.waterNew) || 0),
        serviceFee: Math.max(0, Number(room.serviceFee) || 0),
        parkingFee: Math.max(0, Number(room.parkingFee) || 0),
        paidAmount: Math.max(0, Number(room.paidAmount) || 0),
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
              rentPrice: clean.rentPrice,
              status: clean.status,
              tenantName: clean.tenantName,
              tenantPhone: clean.tenantPhone,
              contractEnd: clean.contractEnd,
              residenceExpiry: clean.residenceExpiry,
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
    [user, showToast]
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
      >
    ) => {
      const uid = user?.uid || 'trial_user';
      const cleanBilling = {
        elecOld: Math.max(0, Number(billing.elecOld) || 0),
        elecNew: Math.max(0, Number(billing.elecNew) || 0),
        waterOld: Math.max(0, Number(billing.waterOld) || 0),
        waterNew: Math.max(0, Number(billing.waterNew) || 0),
        serviceFee: Math.max(0, Number(billing.serviceFee) || 0),
        parkingFee: Math.max(0, Number(billing.parkingFee) || 0),
        isPaidThisMonth: Boolean(billing.isPaidThisMonth),
        paidAmount: Math.max(0, Number(billing.paidAmount) || 0),
      };

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, ...cleanBilling } : r)),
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
    [user, showToast]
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
        ...data,
        authReady,
        user,
        loadingData,
        syncing,
        toastMessage,
        showToast,
        signInWithGoogle,
        signOutUser,
        resetTrialData,
        saveBuilding,
        deleteBuilding,
        saveRoom,
        updateRoomStatus,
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
