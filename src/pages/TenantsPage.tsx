import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Building2,
  Check,
  Columns3,
  Copy,
  FileCheck2,
  IdCard,
  Lock,
  Phone,
  Plus,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  Building,
  RESIDENCE_STATUS_LABELS,
  ResidenceOpenTarget,
  ResidenceRecord,
  ResidenceStatus,
  Room,
  RoomMember,
  findMatchingResidenceForMember,
  getEffectiveBuildingDistrict,
  getResidenceContractRefs,
  isAdminOrSuperAdmin,
  normalizeLicensePlate,
  normalizePhoneDigits,
} from '../types';
import { RoomModalTab } from '../components/RoomActionModal';
import { AddTenantModal, AddedTenantInfo } from '../components/AddTenantModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from '../components/BulkSelectionBar';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import { TenantsVehicleFilter, updatePersistedNavState } from '../lib/navStatePersistence';

interface TenantsPageProps {
  initialVehicleOnly?: boolean;
  onConsumeInitial?: () => void;
  onOpenRoom: (roomId: string, tab?: RoomModalTab) => void;
  onOpenResidence?: (target: ResidenceOpenTarget) => void;
}

export interface TenantEntry {
  id: string;
  memberId?: string;
  residenceId?: string | null;
  fullName: string;
  phone: string;
  cccdNumber: string;
  vehicleType: string;
  licensePlate: string;
  hasVehicle: boolean;
  isRepresentative: boolean;
  room: Room;
  buildingId: string;
  buildingName: string;
  district: string;
  residenceStatus: ResidenceStatus | 'none';
  contractRefs: string[];
}

type LegacyRoomMember = Partial<RoomMember> & {
  name?: string;
  tenantName?: string;
};

type RoomWithLegacyTenants = Room & {
  tenants?: LegacyRoomMember[];
};

type TenantsViewMode = 'cards' | 'table';

const TENANTS_VIEW_STORAGE_KEY = 'zinhome_tenants_view_v2';

type TenantColumnKey = 'roomBuilding' | 'phone' | 'vehicle' | 'residence' | 'actions';

interface TenantColumnDef {
  key: TenantColumnKey;
  label: string;
  minWidthPx: number;
  colClass: string;
}

const TENANT_COLUMNS: TenantColumnDef[] = [
  { key: 'roomBuilding', label: 'Phòng / Tòa', minWidthPx: 120, colClass: 'w-[120px]' },
  { key: 'phone', label: 'SĐT', minWidthPx: 138, colClass: 'w-[138px]' },
  { key: 'vehicle', label: 'Xe', minWidthPx: 128, colClass: 'w-[128px]' },
  { key: 'residence', label: 'Tạm trú', minWidthPx: 128, colClass: 'w-[128px]' },
  { key: 'actions', label: 'Thao tác', minWidthPx: 132, colClass: 'w-[132px]' },
];

const ALL_TENANT_COL_KEYS: TenantColumnKey[] = TENANT_COLUMNS.map((c) => c.key);
const COMPACT_TENANT_COL_KEYS: TenantColumnKey[] = ['roomBuilding', 'phone'];

function getTenantColsStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_tenants_cols_${safe}`;
}

function loadVisibleTenantCols(storageKey: string): TenantColumnKey[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return ALL_TENANT_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_TENANT_COL_KEYS;
    const allowed = new Set<TenantColumnKey>(ALL_TENANT_COL_KEYS);
    const valid = parsed.filter(
      (k): k is TenantColumnKey => typeof k === 'string' && allowed.has(k as TenantColumnKey)
    );
    return ALL_TENANT_COL_KEYS.filter((k) => valid.includes(k));
  } catch {
    return ALL_TENANT_COL_KEYS;
  }
}

const RESIDENCE_TEXT_CLASS: Record<ResidenceStatus | 'none', string> = {
  registered: 'text-[#0B8A93]',
  expiring: 'text-amber-700',
  unregistered: 'text-rose-600',
  none: 'text-rose-600',
};

function normalizeComparableName(raw?: string | null): string {
  return (raw || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildTenantList(
  buildings: Building[],
  rooms: Room[],
  residences: ResidenceRecord[]
): TenantEntry[] {
  const buildingMap = new Map<string, Building>();
  (Array.isArray(buildings) ? buildings : []).forEach((b) => {
    if (b?.id) buildingMap.set(b.id, b);
  });

  const safeResidences = Array.isArray(residences) ? residences : [];
  const list: TenantEntry[] = [];

  (Array.isArray(rooms) ? rooms : []).forEach((rawRoom) => {
    if (!rawRoom || !rawRoom.id) return;
    const room = rawRoom as RoomWithLegacyTenants;
    const roomCode = (room.code ?? '').toString().trim();
    const normalizedRoom = roomCode === room.code ? room : { ...room, code: roomCode };
    const repName = (room.tenantName ?? '').toString().trim();
    const repPhone = (room.tenantPhone ?? '').toString().trim();

    const primaryMembers = Array.isArray(room.members) ? room.members : [];
    const legacyTenants = Array.isArray(room.tenants) ? room.tenants : [];
    const rawMembers: LegacyRoomMember[] = [];
    const seenPrimaryIds = new Set<string>();
    const seenPrimaryNames = new Set<string>();
    const seenPrimaryPhones = new Set<string>();

    primaryMembers.forEach((m) => {
      if (!m || typeof m !== 'object') return;
      const name = (m.fullName ?? '').toString().trim();
      const phone = (m.phone ?? '').toString().trim();
      const cccd = (m.cccdNumber ?? '').toString().trim();
      const plate = normalizeLicensePlate(m.licensePlate || '');
      if (!name && !phone && !cccd && !plate) return;

      const idKey = (m.id ?? '').toString().trim();
      if (idKey) {
        if (seenPrimaryIds.has(idKey)) return;
        seenPrimaryIds.add(idKey);
      }
      const normName = normalizeComparableName(name);
      const normPhone = normalizePhoneDigits(phone);
      if (normName) seenPrimaryNames.add(normName);
      if (normPhone.length >= 7) seenPrimaryPhones.add(normPhone);

      rawMembers.push({ ...m, fullName: name, phone });
    });

    legacyTenants.forEach((m) => {
      if (!m || typeof m !== 'object') return;
      const name = (m.fullName ?? m.name ?? m.tenantName ?? '').toString().trim();
      const phone = (m.phone ?? '').toString().trim();
      const cccd = (m.cccdNumber ?? '').toString().trim();
      const plate = normalizeLicensePlate(m.licensePlate || '');
      if (!name && !phone && !cccd && !plate) return;

      const idKey = (m.id ?? '').toString().trim();
      const normName = normalizeComparableName(name);
      const normPhone = normalizePhoneDigits(phone);
      if (idKey && seenPrimaryIds.has(idKey)) return;
      if (normName && seenPrimaryNames.has(normName)) return;
      if (normPhone.length >= 7 && seenPrimaryPhones.has(normPhone)) return;

      if (idKey) seenPrimaryIds.add(idKey);
      if (normName) seenPrimaryNames.add(normName);
      if (normPhone.length >= 7) seenPrimaryPhones.add(normPhone);

      rawMembers.push({ ...m, fullName: name, phone });
    });

    const hasNamedMember = rawMembers.some((m) => (m.fullName || '').trim().length > 0);
    const hasAnyMember = rawMembers.length > 0;
    const isInactiveStatus = room.status === 'vacant' || room.status === 'maintenance';

    // Only skip vacant/maintenance rooms when they truly contain no members and no tenantName
    if (isInactiveStatus && !hasNamedMember && !repName) {
      return;
    }

    const bld = buildingMap.get(room.buildingId);
    const buildingName = (bld?.name || 'Zin Home').toString().trim();
    const district = bld ? getEffectiveBuildingDistrict(bld) : '';
    const usedResIds = new Set<string>();
    const roomEntries: TenantEntry[] = [];

    const findUnusedRoomResidence = (): ResidenceRecord | undefined =>
      safeResidences.find(
        (r) =>
          r.roomId === room.id &&
          (!room.buildingId || !r.buildingId || r.buildingId === room.buildingId) &&
          !usedResIds.has(r.id)
      );

    if (hasAnyMember) {
      const hasExplicitRep = rawMembers.some((m) => Boolean(m.isRepresentative));

      rawMembers.forEach((m, index) => {
        const isRep = hasExplicitRep ? Boolean(m.isRepresentative) : index === 0;
        const memberName = (m.fullName || '').trim();
        const memberPhone = (m.phone || '').trim();
        const resolvedName = memberName || (isRep ? repName : '') || 'Khách thuê';
        const resolvedPhone = memberPhone || (isRep ? repPhone : '') || '';
        const matchedRes = findMatchingResidenceForMember(safeResidences, {
          buildingId: room.buildingId,
          roomId: room.id,
          memberId: m.id,
          phone: resolvedPhone,
          cccdNumber: m.cccdNumber,
          fullName: resolvedName,
          excludeIds: usedResIds,
        });
        if (matchedRes) {
          usedResIds.add(matchedRes.id);
        }

        const vehicleType = (m.vehicleType ?? 'Không có xe').toString().trim() || 'Không có xe';
        const plate = normalizeLicensePlate(m.licensePlate || '');
        const hasVehicle =
          (vehicleType !== '' && vehicleType !== 'Không có xe') || plate !== '';

        roomEntries.push({
          id: `${room.id}_${(m.id ?? '').toString().trim() || index}`,
          memberId: m.id ? String(m.id) : undefined,
          residenceId: matchedRes?.id || null,
          fullName: resolvedName,
          phone: resolvedPhone,
          cccdNumber: (matchedRes?.cccdNumber || m.cccdNumber || '').toString().trim(),
          vehicleType,
          licensePlate: plate,
          hasVehicle,
          isRepresentative: isRep,
          room: normalizedRoom,
          buildingId: room.buildingId || '',
          buildingName,
          district,
          residenceStatus: matchedRes?.status || m.residenceStatus || 'none',
          contractRefs: matchedRes ? getResidenceContractRefs(matchedRes) : [],
        });
      });

      // Synthesize and prepend representative entry if room.tenantName is missing from room.members
      if (repName) {
        const normRepName = normalizeComparableName(repName);
        const normRepPhone = normalizePhoneDigits(repPhone);
        const matchedIdx = roomEntries.findIndex((entry) => {
          if (normalizeComparableName(entry.fullName) === normRepName) return true;
          const entryPhone = normalizePhoneDigits(entry.phone);
          return normRepPhone.length >= 7 && entryPhone === normRepPhone;
        });

        if (matchedIdx === -1) {
          const matchedRes =
            findMatchingResidenceForMember(safeResidences, {
              buildingId: room.buildingId,
              roomId: room.id,
              phone: repPhone,
              fullName: repName,
              excludeIds: usedResIds,
            }) || findUnusedRoomResidence();
          if (matchedRes) {
            usedResIds.add(matchedRes.id);
          }
          if (!hasExplicitRep) {
            roomEntries.forEach((entry) => {
              entry.isRepresentative = false;
            });
          }
          roomEntries.unshift({
            id: `${room.id}_rep`,
            residenceId: matchedRes?.id || null,
            fullName: repName,
            phone: repPhone,
            cccdNumber: (matchedRes?.cccdNumber || '').toString().trim(),
            vehicleType: 'Không có xe',
            licensePlate: '',
            hasVehicle: false,
            isRepresentative: true,
            room: normalizedRoom,
            buildingId: room.buildingId || '',
            buildingName,
            district,
            residenceStatus: matchedRes?.status || 'none',
            contractRefs: matchedRes ? getResidenceContractRefs(matchedRes) : [],
          });
        } else if (!hasExplicitRep && matchedIdx > 0) {
          roomEntries.forEach((entry, idx) => {
            entry.isRepresentative = idx === matchedIdx;
          });
        }
      }
    } else if (repName) {
      const matchedRes =
        findMatchingResidenceForMember(safeResidences, {
          buildingId: room.buildingId,
          roomId: room.id,
          phone: repPhone,
          fullName: repName,
        }) || findUnusedRoomResidence();
      if (matchedRes) {
        usedResIds.add(matchedRes.id);
      }
      const hasVehicle = (Number(room.vehicleCount) || 0) > 0;
      roomEntries.push({
        id: `${room.id}_rep`,
        residenceId: matchedRes?.id || null,
        fullName: repName,
        phone: repPhone,
        cccdNumber: (matchedRes?.cccdNumber || '').toString().trim(),
        vehicleType: hasVehicle ? 'Xe máy' : 'Không có xe',
        licensePlate: '',
        hasVehicle,
        isRepresentative: true,
        room: normalizedRoom,
        buildingId: room.buildingId || '',
        buildingName,
        district,
        residenceStatus: matchedRes?.status || 'none',
        contractRefs: matchedRes ? getResidenceContractRefs(matchedRes) : [],
      });
    }

    // Fallback for a sole representative in a room who still has no matched residence record
    if (roomEntries.length === 1 && roomEntries[0].isRepresentative && !roomEntries[0].residenceId) {
      const fallbackRes = findUnusedRoomResidence();
      if (fallbackRes) {
        usedResIds.add(fallbackRes.id);
        roomEntries[0].residenceId = fallbackRes.id;
        roomEntries[0].residenceStatus = fallbackRes.status || roomEntries[0].residenceStatus;
        if (!roomEntries[0].cccdNumber && fallbackRes.cccdNumber) {
          roomEntries[0].cccdNumber = fallbackRes.cccdNumber.trim();
        }
        roomEntries[0].contractRefs = getResidenceContractRefs(fallbackRes);
      }
    }

    list.push(...roomEntries);
  });

  return list.sort((a, b) => {
    const bCmp = a.buildingName.localeCompare(b.buildingName, 'vi');
    if (bCmp !== 0) return bCmp;
    const rCmp = (a.room.code || '').localeCompare(b.room.code || '', 'vi', { numeric: true });
    if (rCmp !== 0) return rCmp;
    return a.isRepresentative === b.isRepresentative ? 0 : a.isRepresentative ? -1 : 1;
  });
}

export function TenantsPage({
  initialVehicleOnly,
  onConsumeInitial,
  onOpenRoom,
  onOpenResidence,
}: TenantsPageProps) {
  const {
    activeAccount,
    buildings,
    rooms,
    residences,
    activePermissions,
    saveRoom,
    deleteTenantEntriesBatch,
    showToast,
  } = useStore();

  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canEditMembers = activePermissions.rooms.editMembers;

  const colStorageKey = useMemo(
    () => getTenantColsStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );

  const [visibleCols, setVisibleCols] = useState<TenantColumnKey[]>(() =>
    loadVisibleTenantCols(colStorageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCols(loadVisibleTenantCols(colStorageKey));
  }, [colStorageKey]);

  useEffect(() => {
    if (!showColPicker) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (colPickerRef.current && !colPickerRef.current.contains(event.target as Node)) {
        setShowColPicker(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowColPicker(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const applyVisibleCols = (next: TenantColumnKey[]) => {
    const normalized = ALL_TENANT_COL_KEYS.filter((k) => next.includes(k));
    setVisibleCols(normalized);
    try {
      window.localStorage.setItem(colStorageKey, JSON.stringify(normalized));
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const toggleTenantCol = (key: TenantColumnKey) => {
    if (visibleCols.includes(key)) {
      applyVisibleCols(visibleCols.filter((k) => k !== key));
    } else {
      applyVisibleCols([...visibleCols, key]);
    }
  };

  const visibleColsSet = useMemo(() => new Set<TenantColumnKey>(visibleCols), [visibleCols]);
  const isAllColsVisible = visibleCols.length === ALL_TENANT_COL_KEYS.length;
  const isCompactPresetActive =
    visibleCols.length === COMPACT_TENANT_COL_KEYS.length &&
    COMPACT_TENANT_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const total =
      132 +
      TENANT_COLUMNS.reduce(
        (sum, col) => (visibleColsSet.has(col.key) ? sum + col.minWidthPx : sum),
        0
      );
    if (total <= 260) return 'min-w-[260px]';
    if (total <= 390) return 'min-w-[390px] sm:min-w-[422px]';
    if (total <= 520) return 'min-w-[520px] sm:min-w-[552px]';
    if (total <= 650) return 'min-w-[650px] sm:min-w-[682px]';
    return 'min-w-[778px] sm:min-w-[810px]';
  }, [visibleColsSet]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('all');
  const [selectedBuildingId, setSelectedBuildingId] = useState('all');
  const [vehicleFilter, setVehicleFilter] = useState<TenantsVehicleFilter>(() =>
    initialVehicleOnly ? 'with_vehicle' : 'all'
  );
  const [viewMode, setViewMode] = useState<TenantsViewMode>(() => {
    try {
      return window.localStorage.getItem(TENANTS_VIEW_STORAGE_KEY) === 'table' ? 'table' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [showAddTenant, setShowAddTenant] = useState(false);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);

  const handleChangeViewMode = (mode: TenantsViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(TENANTS_VIEW_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const handleResetAllFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedDistrict('all');
    setSelectedBuildingId('all');
    setVehicleFilter('all');
  }, []);

  // Clear stale persisted tenant filters on mount so opening this page never stays locked on a narrow filter
  useEffect(() => {
    updatePersistedNavState({
      tenDistrict: 'all',
      tenBuilding: 'all',
      tenVeh: 'all',
    });
  }, []);

  useEffect(() => {
    if (initialVehicleOnly) {
      setSearchQuery('');
      setSelectedDistrict('all');
      setSelectedBuildingId('all');
      setVehicleFilter('with_vehicle');
      onConsumeInitial?.();
    }
  }, [initialVehicleOnly, onConsumeInitial]);

  const buildingMap = useMemo(() => {
    const map = new Map<string, Building>();
    buildings.forEach((b) => map.set(b.id, b));
    return map;
  }, [buildings]);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  useEffect(() => {
    if (selectedBuildingId !== 'all' && !buildings.some((b) => b.id === selectedBuildingId)) {
      setSelectedBuildingId('all');
    }
  }, [buildings, selectedBuildingId]);

  useEffect(() => {
    if (selectedDistrict !== 'all' && buildings.length > 0 && buildingsInDistrict.length === 0) {
      setSelectedDistrict('all');
      setSelectedBuildingId('all');
    }
  }, [buildings.length, buildingsInDistrict.length, selectedDistrict]);

  const allTenants = useMemo<TenantEntry[]>(
    () => buildTenantList(buildings, rooms, residences),
    [buildings, rooms, residences]
  );

  const scopedTenants = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    return allTenants.filter((t) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(t.buildingId)) {
        return false;
      }
      if (selectedBuildingId !== 'all' && t.buildingId !== selectedBuildingId) {
        return false;
      }
      return true;
    });
  }, [allTenants, buildingsInDistrict, selectedDistrict, selectedBuildingId]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTenants.filter((t) => {
      if (vehicleFilter === 'with_vehicle' && !t.hasVehicle) return false;
      if (!q) return true;
      const haystack = [
        t.fullName,
        t.phone,
        t.cccdNumber,
        t.licensePlate,
        t.vehicleType,
        t.room.code,
        t.buildingName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [scopedTenants, vehicleFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = scopedTenants.length;
    const withVehicle = scopedTenants.filter((t) => t.hasVehicle).length;
    const pendingRes = scopedTenants.filter(
      (t) => t.isRepresentative && t.residenceStatus !== 'registered'
    ).length;
    return { total, withVehicle, pendingRes };
  }, [scopedTenants]);

  const handleCopyPhone = async (e: React.MouseEvent, tenant: TenantEntry) => {
    e.stopPropagation();
    if (!tenant.phone) return;
    try {
      await navigator.clipboard.writeText(tenant.phone);
      setCopiedPhoneId(tenant.id);
      showToast(`Đã sao chép SĐT của ${tenant.fullName}: ${tenant.phone}`);
      setTimeout(() => {
        setCopiedPhoneId((prev) => (prev === tenant.id ? null : prev));
      }, 2000);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleTenantSaved = useCallback(
    (info: AddedTenantInfo) => {
      const savedBuilding = buildingMap.get(info.buildingId);
      const savedDistrict = savedBuilding ? getEffectiveBuildingDistrict(savedBuilding) : '';
      const districtMismatch =
        selectedDistrict !== 'all' &&
        (selectedDistrict === '__unassigned__'
          ? savedDistrict !== ''
          : savedDistrict !== selectedDistrict);
      const buildingMismatch =
        selectedBuildingId !== 'all' && selectedBuildingId !== info.buildingId;
      const vehicleMismatch = vehicleFilter === 'with_vehicle' && !info.hasVehicle;
      const hasSearch = searchQuery.trim().length > 0;

      if (districtMismatch) setSelectedDistrict('all');
      if (buildingMismatch || districtMismatch) setSelectedBuildingId('all');
      if (vehicleMismatch) setVehicleFilter('all');
      if (hasSearch) setSearchQuery('');
    },
    [buildingMap, selectedDistrict, selectedBuildingId, vehicleFilter, searchQuery]
  );

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    selectedDistrict !== 'all' ||
    selectedBuildingId !== 'all' ||
    vehicleFilter !== 'all';

  const isVehicleOnlyEmpty =
    stats.total > 0 && vehicleFilter === 'with_vehicle' && searchQuery.trim().length === 0;

  const defaultModalBuildingId =
    selectedBuildingId !== 'all'
      ? selectedBuildingId
      : buildingsInDistrict[0]?.id || buildings[0]?.id;

  return (
    <div className="space-y-3.5 sm:space-y-4 min-w-0 max-w-full overflow-x-clip">
      {/* Page Header */}
      <div className="space-y-1 min-w-0">
        <div className="flex items-center justify-between gap-2.5 min-w-0">
          <h1 className="text-xl sm:text-[26px] font-bold tracking-tight text-[#0F292E] truncate min-w-0">
            Danh sách người thuê
          </h1>
          {canEditMembers && buildings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddTenant(true)}
              className="min-h-[40px] sm:min-h-[42px] px-3 sm:px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Thêm người thuê</span>
            </button>
          )}
        </div>
        <p className="text-xs sm:text-sm text-slate-500">
          Tra cứu nhanh khách thuê theo tên, số điện thoại, CCCD, biển số xe và số phòng toàn hệ thống.
        </p>
      </div>

      {/* Quick Summary Strip */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="zin-card px-3 sm:px-4 py-2.5 sm:py-3 min-w-0">
          <p className="text-[11px] sm:text-xs text-slate-500 truncate">Tổng người thuê</p>
          <p className="text-lg sm:text-xl font-bold text-[#0F292E] tabular-nums mt-0.5">
            {stats.total}
          </p>
        </div>
        <div className="zin-card px-3 sm:px-4 py-2.5 sm:py-3 min-w-0">
          <p className="text-[11px] sm:text-xs text-slate-500 truncate">Xe đăng ký</p>
          <p className="text-lg sm:text-xl font-bold text-[#0FA9B3] tabular-nums mt-0.5">
            {stats.withVehicle}
          </p>
        </div>
        <div className="zin-card px-3 sm:px-4 py-2.5 sm:py-3 min-w-0">
          <p className="text-[11px] sm:text-xs text-slate-500 truncate">Chờ hoàn tất tạm trú</p>
          <p className="text-lg sm:text-xl font-bold text-[#F59E0B] tabular-nums mt-0.5">
            {stats.pendingRes}
          </p>
        </div>
      </div>

      {/* Search + Building + District + View Mode Filters */}
      <div className="zin-card p-3 sm:p-4 space-y-2.5 sm:space-y-3 min-w-0 max-w-full">
        {/* Row 1: Search & Building select on one balanced row */}
        <div className="grid grid-cols-2 gap-2 min-w-0 max-w-full">
          <div className="relative min-w-0">
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên khách, SĐT, số CCCD, biển số xe, mã phòng..."
              className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-[44px] pl-8 sm:pl-10 pr-8 sm:pr-10 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/60 focus:bg-white text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3] truncate"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            )}
          </div>

          <div className="min-w-0">
            <select
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              aria-label="Lọc theo tòa nhà"
              className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] truncate"
            >
              <option value="all">
                {selectedDistrict === 'all'
                  ? `Tất cả tòa nhà (${buildings.length})`
                  : selectedDistrict === '__unassigned__'
                    ? `Tất cả tòa nhà chưa gán quận (${buildingsInDistrict.length})`
                    : `Tất cả tòa nhà thuộc ${selectedDistrict} (${buildingsInDistrict.length})`}
              </option>
              {buildingsInDistrict.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Dedicated District filter row */}
        {buildings.length > 0 && (
          <div className="min-w-0 max-w-full">
            <DistrictFilterBar
              buildings={buildings}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={(d) => {
                if (d === 'all') {
                  handleResetAllFilters();
                  return;
                }
                setSelectedDistrict(d);
                setSelectedBuildingId('all');
              }}
              compact
            />
          </div>
        )}

        {/* Row 3: Select All + Count/filter summary + icon-only view mode toggle at right */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <SelectAllToggleButton
              allSelected={
                filteredTenants.length > 0 && filteredTenants.every((t) => selectedIds.has(t.id))
              }
              totalCount={filteredTenants.length}
              selectedCount={filteredTenants.filter((t) => selectedIds.has(t.id)).length}
              onToggle={() => {
                const allSel =
                  filteredTenants.length > 0 &&
                  filteredTenants.every((t) => selectedIds.has(t.id));
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (allSel) filteredTenants.forEach((t) => next.delete(t.id));
                  else filteredTenants.forEach((t) => next.add(t.id));
                  return next;
                });
              }}
            />
            {vehicleFilter === 'with_vehicle' ? (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Bike className="w-3.5 h-3.5 shrink-0" />
                <span>Chỉ có xe ({stats.withVehicle})</span>
                <X className="w-3 h-3 shrink-0" />
              </button>
            ) : (
              <span className="hidden sm:inline text-xs text-slate-500 font-medium truncate">
                Hiển thị <strong className="text-[#0F292E] tabular-nums">{filteredTenants.length}</strong> người thuê
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {viewMode === 'table' && (
              <div ref={colPickerRef} className="relative">
                <button
                  type="button"
                  aria-expanded={showColPicker}
                  aria-label="Ẩn hoặc hiện cột bảng danh sách người thuê"
                  onClick={() => setShowColPicker((prev) => !prev)}
                  className={`h-[34px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showColPicker || !isAllColsVisible
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                  <span>Ẩn/hiện cột</span>
                  {!isAllColsVisible && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                      {visibleCols.length}/{ALL_TENANT_COL_KEYS.length}
                    </span>
                  )}
                </button>

                {showColPicker && (
                  <div
                    role="dialog"
                    aria-label="Chọn cột hiển thị"
                    className="absolute right-0 top-full mt-1.5 z-40 w-[min(300px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-lg p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#0F292E] truncate">
                          Cột hiển thị
                        </span>
                        <span className="text-[11px] font-semibold text-[#0B8A93] tabular-nums shrink-0">
                          ({visibleCols.length}/{ALL_TENANT_COL_KEYS.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowColPicker(false)}
                        aria-label="Đóng bảng chọn cột"
                        className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Quick presets */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyVisibleCols(COMPACT_TENANT_COL_KEYS)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                          isCompactPresetActive
                            ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                            : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                        }`}
                      >
                        Xem gọn
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVisibleCols(ALL_TENANT_COL_KEYS)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                          isAllColsVisible
                            ? 'bg-[#0FA9B3] border-[#0B8A93] text-white'
                            : 'bg-[#E6F7F8]/60 border-[#B2E5E8] hover:bg-[#E6F7F8] text-[#0B8A93]'
                        }`}
                      >
                        Hiện tất cả
                      </button>
                    </div>

                    {/* Pinned column notice */}
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] text-slate-600">
                      <Lock className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                      <span className="font-semibold text-[#0F292E]">Họ tên</span>
                      <span>luôn hiển thị & ghim trái</span>
                    </div>

                    {/* Column toggles */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {TENANT_COLUMNS.map((col) => {
                        const active = visibleColsSet.has(col.key);
                        return (
                          <button
                            key={col.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleTenantCol(col.key)}
                            className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 text-left transition-colors min-w-0 ${
                              active
                                ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                                : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${
                                active
                                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {active && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <span className="truncate">{col.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[10px] text-slate-400 leading-snug pt-1 border-t border-[#E6F2F3]">
                      Tự động lưu theo tài khoản trên thiết bị này.
                    </p>
                  </div>
                )}
              </div>
            )}

            <ViewModeIconToggle
              value={viewMode}
              onChange={(next) => handleChangeViewMode(next)}
              cardsLabel="Dạng thẻ"
              tableLabel="Dạng bảng"
              ariaLabel="Chế độ hiển thị danh sách người thuê"
            />
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      <BulkSelectionBar
        selectedCount={filteredTenants.filter((t) => selectedIds.has(t.id)).length}
        subtitle="Lưu nhanh đồng bộ phòng/khách thuê lên Cloud hoặc xuất Excel"
        saving={bulkSaving}
        showSave={canEditMembers}
        showDelete={isAdmin}
        onClear={() => setSelectedIds(new Set())}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
        onQuickSave={async () => {
          const targets = filteredTenants.filter((t) => selectedIds.has(t.id));
          if (targets.length === 0 || bulkSaving) return;
          const uniqueRooms = Array.from(
            new Map(targets.map((t) => [t.room.id, t.room])).values()
          );
          setBulkSaving(true);
          try {
            for (const rm of uniqueRooms) {
              await saveRoom(rm, false);
            }
            setSelectedIds(new Set());
            showToast(`Đã lưu nhanh & đồng bộ ${uniqueRooms.length} phòng khách thuê lên Cloud.`);
          } finally {
            setBulkSaving(false);
          }
        }}
        onExportExcel={() => {
          const targets = filteredTenants.filter((t) => selectedIds.has(t.id));
          if (targets.length === 0) return;
          const cols: ExcelColumnDef<TenantEntry>[] = [
            { key: 'fullName', header: 'Họ tên', getValue: (t) => t.fullName, width: 24 },
            { key: 'rep', header: 'Đại diện', getValue: (t) => (t.isRepresentative ? 'Có' : ''), width: 10 },
          ];
          if (visibleColsSet.has('roomBuilding') || viewMode === 'cards') {
            cols.push({
              key: 'roomBuilding',
              header: 'Phòng / Tòa',
              getValue: (t) => `P.${t.room.code} · ${t.buildingName.replace('Zin Home — ', '')}`,
              width: 22,
            });
          }
          if (visibleColsSet.has('phone') || viewMode === 'cards') {
            cols.push({ key: 'phone', header: 'SĐT', getValue: (t) => t.phone || '', width: 14 });
          }
          if (visibleColsSet.has('vehicle') || viewMode === 'cards') {
            cols.push({
              key: 'vehicle',
              header: 'Xe / Biển số',
              getValue: (t) =>
                t.hasVehicle
                  ? `${t.vehicleType}${t.licensePlate ? ` · ${t.licensePlate}` : ''}`
                  : 'Không có xe',
              width: 22,
            });
          }
          if (visibleColsSet.has('residence') || viewMode === 'cards') {
            cols.push({
              key: 'residence',
              header: 'Tạm trú',
              getValue: (t) =>
                t.residenceStatus === 'none'
                  ? 'Chưa khai báo tạm trú'
                  : RESIDENCE_STATUS_LABELS[t.residenceStatus],
              width: 20,
            });
          }
          const res = exportToExcelXlsx({
            rows: targets,
            columns: cols,
            sheetName: 'NguoiThue',
            filePrefix: 'zinhome-nguoi-thue',
          });
          if (res.ok) showToast(`Đã xuất ${res.rowCount} người thuê ra file ${res.fileName}`);
        }}
      />

      {/* Tenant Directory Cards / Grid */}
      {filteredTenants.length === 0 ? (
        <div className="zin-card p-8 sm:p-10 text-center space-y-3">
          {isVehicleOnlyEmpty ? (
            <Bike className="w-10 h-10 text-[#F59E0B] mx-auto" />
          ) : (
            <Users className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          )}
          <h2 className="text-base font-bold text-[#0F292E]">
            {isVehicleOnlyEmpty
              ? 'Chưa có người thuê đăng ký xe'
              : allTenants.length === 0
                ? 'Chưa có người thuê nào'
                : 'Không tìm thấy người thuê phù hợp'}
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {isVehicleOnlyEmpty
              ? `Hiện có ${stats.total} người thuê trong phạm vi đang chọn nhưng chưa ai khai báo xe hoặc biển số.`
              : allTenants.length === 0
                ? 'Thêm người thuê đầu tiên để đồng bộ danh sách khách, sơ đồ phòng và hồ sơ tạm trú.'
                : 'Thử đổi từ khóa tìm kiếm hoặc chọn quận/tòa nhà khác để xem danh sách khách đang lưu trú.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isVehicleOnlyEmpty ? (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Users className="w-4 h-4" />
                <span>Xem tất cả người thuê ({stats.total})</span>
              </button>
            ) : (
              hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-sm font-semibold"
                >
                  Xóa bộ lọc
                </button>
              )
            )}
            {canEditMembers && buildings.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAddTenant(true)}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 ${
                  isVehicleOnlyEmpty
                    ? 'border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700'
                    : 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Thêm người thuê</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        /* Dạng ô: Compact Card View — 2 cols on mobile, 3 cols on tablet & desktop */
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-2.5 min-w-0 max-w-full">
          {filteredTenants.map((tenant) => {
            const shortBuilding = tenant.buildingName.replace('Zin Home — ', '');
            const resLabelFull =
              tenant.residenceStatus === 'none'
                ? 'Chưa khai báo tạm trú'
                : RESIDENCE_STATUS_LABELS[tenant.residenceStatus];
            const resLabelCompact =
              tenant.residenceStatus === 'none' || tenant.residenceStatus === 'unregistered'
                ? 'Chưa khai báo'
                : RESIDENCE_STATUS_LABELS[tenant.residenceStatus];

            const isSelected = selectedIds.has(tenant.id);
            return (
              <article
                key={tenant.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenRoom(tenant.room.id, 'members')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenRoom(tenant.room.id, 'members');
                  }
                }}
                className={`zin-card p-2.5 sm:p-3 flex flex-col justify-between gap-2 min-w-0 max-w-full overflow-hidden cursor-pointer hover:border-[#0FA9B3]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3] ${
                  isSelected ? 'bg-[#E6F7F8]/45 border-[#0FA9B3] ring-1 ring-[#0FA9B3]/30' : ''
                }`}
              >
                <div className="space-y-1 min-w-0">
                  {/* Name + Representative */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ItemCheckbox
                      checked={isSelected}
                      onToggle={(e) => {
                        e.stopPropagation();
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(tenant.id)) next.delete(tenant.id);
                          else next.add(tenant.id);
                          return next;
                        });
                      }}
                      ariaLabel={`Chọn ${tenant.fullName}`}
                    />
                    <h3
                      title={tenant.fullName}
                      className="text-xs sm:text-sm font-bold text-[#0F292E] truncate leading-tight min-w-0 flex-1"
                    >
                      {tenant.fullName}
                    </h3>
                    {tenant.isRepresentative && (
                      <span
                        title="Người đại diện hợp đồng"
                        className="inline-flex items-center gap-0.5 text-[9.5px] sm:text-[10.5px] font-semibold text-[#0B8A93] whitespace-nowrap shrink-0"
                      >
                        <UserCheck className="w-3 h-3 shrink-0" />
                        <span>Đại diện</span>
                      </span>
                    )}
                  </div>

                  {/* Room · Building */}
                  <p
                    title={`Phòng ${tenant.room.code} · ${shortBuilding}`}
                    className="text-[10.5px] sm:text-xs text-slate-500 flex items-center gap-1 min-w-0 truncate leading-tight"
                  >
                    <Building2 className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                    <span className="font-bold text-[#0F292E] whitespace-nowrap shrink-0">
                      <span className="sm:hidden">P.{tenant.room.code}</span>
                      <span className="hidden sm:inline">Phòng {tenant.room.code}</span>
                    </span>
                    <span aria-hidden="true" className="shrink-0">
                      ·
                    </span>
                    <span className="truncate">{shortBuilding}</span>
                  </p>

                  {/* Vehicle */}
                  <div className="flex items-center gap-1 text-[10.5px] sm:text-xs min-w-0 leading-tight pt-0.5">
                    <Bike
                      className={`w-3 h-3 shrink-0 ${
                        tenant.hasVehicle ? 'text-[#F59E0B]' : 'text-slate-400'
                      }`}
                    />
                    {tenant.hasVehicle ? (
                      <span
                        title={`${tenant.vehicleType}${tenant.licensePlate ? ` · ${tenant.licensePlate}` : ''}`}
                        className="font-medium text-[#0F292E] tabular-nums truncate min-w-0"
                      >
                        <span className="sm:hidden">
                          {tenant.licensePlate || tenant.vehicleType}
                        </span>
                        <span className="hidden sm:inline">
                          {tenant.vehicleType}
                          {tenant.licensePlate ? ` · ${tenant.licensePlate}` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400 truncate">Không có xe</span>
                    )}
                  </div>

                  {/* Residence Status */}
                  <div className="flex items-center gap-1 text-[10.5px] sm:text-xs min-w-0 leading-tight">
                    <FileCheck2
                      className={`w-3 h-3 shrink-0 ${RESIDENCE_TEXT_CLASS[tenant.residenceStatus]}`}
                    />
                    <span
                      title={resLabelFull}
                      className={`font-semibold truncate min-w-0 ${RESIDENCE_TEXT_CLASS[tenant.residenceStatus]}`}
                    >
                      <span className="sm:hidden">{resLabelCompact}</span>
                      <span className="hidden sm:inline">{resLabelFull}</span>
                    </span>
                  </div>
                </div>

                {/* Phone + Compact Actions */}
                <div className="pt-1.5 border-t border-slate-100 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    {tenant.phone ? (
                      <>
                        <span className="text-[10.5px] sm:text-xs font-semibold text-[#0F292E] tabular-nums truncate min-w-0">
                          {tenant.phone}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={`tel:${tenant.phone.replace(/\s+/g, '')}`}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Gọi ${tenant.fullName}`}
                            title="Gọi điện"
                            className="w-6 h-6 sm:w-7 sm:h-7 rounded-md border border-[#D9EFF1] bg-[#F4FAFB] hover:border-[#0FA9B3] text-[#0FA9B3] inline-flex items-center justify-center transition-colors shrink-0"
                          >
                            <Phone className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            onClick={(e) => handleCopyPhone(e, tenant)}
                            aria-label={`Sao chép SĐT ${tenant.fullName}`}
                            title="Copy SĐT / Zalo"
                            className="w-6 h-6 sm:w-7 sm:h-7 rounded-md border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 inline-flex items-center justify-center transition-colors shrink-0"
                          >
                            {copiedPhoneId === tenant.id ? (
                              <Check className="w-3 h-3 text-[#0FA9B3]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </>
                    ) : (
                      <span className="text-[10.5px] sm:text-xs text-slate-400 truncate">
                        Chưa có SĐT
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    {onOpenResidence && activePermissions.residence.view && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenResidence({
                            residenceId: tenant.residenceId || null,
                            buildingId: tenant.buildingId,
                            roomId: tenant.room.id,
                            memberId: tenant.memberId || null,
                            tenantName: tenant.fullName,
                            phone: tenant.phone,
                            cccdNumber: tenant.cccdNumber,
                          });
                        }}
                        className="min-h-[28px] sm:min-h-[30px] px-1.5 sm:px-2 py-0.5 rounded-md border border-[#D9EFF1] bg-[#F4FAFB] hover:border-[#0FA9B3] text-[#0B8A93] text-[10px] sm:text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <IdCard className="w-3 h-3 shrink-0" />
                        <span>Tạm trú</span>
                      </button>
                    )}
                    <span className="text-[10.5px] sm:text-xs font-semibold text-[#0FA9B3] whitespace-nowrap shrink-0 ml-auto">
                      Phòng →
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Dạng lưới: Excel-style compact bordered table with sticky left Họ tên + customizable columns */
        <div className="zin-card overflow-hidden min-w-0 max-w-full">
          <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
            <table className={`w-full table-fixed border-collapse text-left text-xs ${tableMinWidthClass}`}>
              <colgroup>
                <col className="w-[34px]" />
                <col className="w-[132px] sm:w-[164px]" />
                {TENANT_COLUMNS.map((col) =>
                  visibleColsSet.has(col.key) ? (
                    <col key={col.key} className={col.colClass} />
                  ) : null
                )}
              </colgroup>
              <thead>
                <tr className="bg-[#E6F7F8] text-[#0F292E] text-[11px]">
                  <th
                    scope="col"
                    className="sticky left-0 top-0 z-30 bg-[#E6F7F8] border border-[#C6E6EA] px-1.5 py-2 text-center"
                  >
                    <ItemCheckbox
                      checked={
                        filteredTenants.length > 0 &&
                        filteredTenants.every((t) => selectedIds.has(t.id))
                      }
                      onToggle={() => {
                        const allSel =
                          filteredTenants.length > 0 &&
                          filteredTenants.every((t) => selectedIds.has(t.id));
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (allSel) filteredTenants.forEach((t) => next.delete(t.id));
                          else filteredTenants.forEach((t) => next.add(t.id));
                          return next;
                        });
                      }}
                      ariaLabel="Chọn tất cả người thuê"
                    />
                  </th>
                  <th
                    scope="col"
                    className="sticky left-[34px] top-0 z-30 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.10)] px-1.5 sm:px-2 py-2 font-bold whitespace-nowrap"
                  >
                    Họ tên
                  </th>
                  {visibleColsSet.has('roomBuilding') && (
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-1.5 py-2 font-bold whitespace-nowrap"
                    >
                      Phòng / Tòa
                    </th>
                  )}
                  {visibleColsSet.has('phone') && (
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-1.5 py-2 font-bold whitespace-nowrap"
                    >
                      SĐT
                    </th>
                  )}
                  {visibleColsSet.has('vehicle') && (
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-1.5 py-2 font-bold whitespace-nowrap"
                    >
                      Xe
                    </th>
                  )}
                  {visibleColsSet.has('residence') && (
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-1.5 py-2 font-bold whitespace-nowrap"
                    >
                      Tạm trú
                    </th>
                  )}
                  {visibleColsSet.has('actions') && (
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#E6F7F8] border border-[#C6E6EA] shadow-[inset_0_-1px_0_0_#C6E6EA] px-1.5 py-2 font-bold whitespace-nowrap text-right"
                    >
                      Thao tác
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredTenants.map((tenant) => {
                  const shortBuilding = tenant.buildingName.replace('Zin Home — ', '');
                  const resLabel =
                    tenant.residenceStatus === 'none'
                      ? 'Chưa khai báo tạm trú'
                      : RESIDENCE_STATUS_LABELS[tenant.residenceStatus];
                  const resLabelCompact =
                    tenant.residenceStatus === 'none' || tenant.residenceStatus === 'unregistered'
                      ? 'Chưa khai báo'
                      : RESIDENCE_STATUS_LABELS[tenant.residenceStatus];

                  const isSelected = selectedIds.has(tenant.id);
                  return (
                    <tr
                      key={tenant.id}
                      onClick={() => onOpenRoom(tenant.room.id, 'members')}
                      className={`group transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#E6F7F8]/60' : 'odd:bg-white even:bg-[#F9FCFD] hover:bg-[#EDF8F9]'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 border border-[#D9EFF1] px-1.5 py-1.5 text-center align-middle ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ItemCheckbox
                          checked={isSelected}
                          onToggle={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(tenant.id)) next.delete(tenant.id);
                              else next.add(tenant.id);
                              return next;
                            })
                          }
                          ariaLabel={`Chọn ${tenant.fullName}`}
                        />
                      </td>
                      {/* Họ tên + Đại diện (Always visible & sticky left) */}
                      <td
                        className={`sticky left-[34px] z-10 border border-[#D9EFF1] shadow-[2px_0_6px_-2px_rgba(15,41,46,0.06)] px-1.5 sm:px-2 py-1.5 align-middle min-w-0 ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1 min-w-0">
                          <span
                            title={tenant.fullName}
                            className="font-bold text-[#0F292E] truncate min-w-0 leading-tight"
                          >
                            {tenant.fullName}
                          </span>
                          {tenant.isRepresentative && (
                            <span
                              title="Người đại diện hợp đồng"
                              className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-[#0B8A93] whitespace-nowrap shrink-0 leading-tight"
                            >
                              <UserCheck className="w-2.5 h-2.5 shrink-0" />
                              <span>Đại diện</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Phòng / Tòa */}
                      {visibleColsSet.has('roomBuilding') && (
                        <td className="border border-[#D9EFF1] px-1.5 py-1.5 align-middle text-slate-600 min-w-0">
                          <div
                            title={`P.${tenant.room.code} · ${shortBuilding}`}
                            className="flex items-center gap-1 min-w-0 truncate leading-tight"
                          >
                            <span className="font-bold text-[#0F292E] shrink-0">
                              P.{tenant.room.code}
                            </span>
                            <span aria-hidden="true" className="text-slate-400 shrink-0">
                              ·
                            </span>
                            <span className="truncate">{shortBuilding}</span>
                          </div>
                        </td>
                      )}

                      {/* SĐT */}
                      {visibleColsSet.has('phone') && (
                        <td className="border border-[#D9EFF1] px-1.5 py-1.5 align-middle min-w-0">
                          {tenant.phone ? (
                            <div className="flex items-center justify-between gap-1 min-w-0">
                              <span
                                title={tenant.phone}
                                className="font-semibold text-[#0F292E] tabular-nums text-[11px] truncate min-w-0"
                              >
                                {tenant.phone}
                              </span>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <a
                                  href={`tel:${tenant.phone.replace(/\s+/g, '')}`}
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label={`Gọi ${tenant.fullName}`}
                                  title="Gọi điện"
                                  className="w-6 h-6 rounded border border-[#D9EFF1] bg-[#F4FAFB] hover:border-[#0FA9B3] text-[#0FA9B3] inline-flex items-center justify-center transition-colors shrink-0"
                                >
                                  <Phone className="w-3 h-3" />
                                </a>
                                <button
                                  type="button"
                                  onClick={(e) => handleCopyPhone(e, tenant)}
                                  aria-label={`Sao chép SĐT ${tenant.fullName}`}
                                  title="Copy SĐT / Zalo"
                                  className="w-6 h-6 rounded border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 inline-flex items-center justify-center transition-colors shrink-0"
                                >
                                  {copiedPhoneId === tenant.id ? (
                                    <Check className="w-3 h-3 text-[#0FA9B3]" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 truncate block">
                              Chưa có SĐT
                            </span>
                          )}
                        </td>
                      )}

                      {/* Xe */}
                      {visibleColsSet.has('vehicle') && (
                        <td className="border border-[#D9EFF1] px-1.5 py-1.5 align-middle min-w-0">
                          {tenant.hasVehicle ? (
                            <div
                              title={`${tenant.vehicleType}${tenant.licensePlate ? ` · ${tenant.licensePlate}` : ''}`}
                              className="flex items-center gap-1 font-medium text-[#0F292E] tabular-nums min-w-0"
                            >
                              <Bike className="w-3 h-3 text-[#F59E0B] shrink-0" />
                              <span className="truncate text-[11px]">
                                {tenant.licensePlate
                                  ? tenant.licensePlate
                                  : tenant.vehicleType}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 truncate block">
                              Không có xe
                            </span>
                          )}
                        </td>
                      )}

                      {/* Tạm trú */}
                      {visibleColsSet.has('residence') && (
                        <td className="border border-[#D9EFF1] px-1.5 py-1.5 align-middle min-w-0">
                          <div title={resLabel} className="flex items-center gap-1 min-w-0">
                            <FileCheck2
                              className={`w-3 h-3 shrink-0 ${RESIDENCE_TEXT_CLASS[tenant.residenceStatus]}`}
                            />
                            <span
                              className={`font-semibold text-[11px] truncate ${RESIDENCE_TEXT_CLASS[tenant.residenceStatus]}`}
                            >
                              {resLabelCompact}
                            </span>
                          </div>
                        </td>
                      )}

                      {/* Thao tác */}
                      {visibleColsSet.has('actions') && (
                        <td className="border border-[#D9EFF1] px-1.5 py-1.5 align-middle text-right min-w-0">
                          <div className="flex items-center justify-end gap-1 flex-nowrap">
                            {onOpenResidence && activePermissions.residence.view && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenResidence({
                                    residenceId: tenant.residenceId || null,
                                    buildingId: tenant.buildingId,
                                    roomId: tenant.room.id,
                                    memberId: tenant.memberId || null,
                                    tenantName: tenant.fullName,
                                    phone: tenant.phone,
                                    cccdNumber: tenant.cccdNumber,
                                  });
                                }}
                                className="h-[26px] px-1.5 rounded border border-[#D9EFF1] bg-[#F4FAFB] hover:border-[#0FA9B3] text-[#0B8A93] text-[10.5px] font-semibold inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                              >
                                <IdCard className="w-3 h-3 shrink-0" />
                                <span>Tạm trú</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenRoom(tenant.room.id, 'members');
                              }}
                              className="h-[26px] px-1 text-[10.5px] font-semibold text-[#0FA9B3] hover:text-[#0B8A93] whitespace-nowrap shrink-0"
                            >
                              Phòng →
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAddTenant && canEditMembers && buildings.length > 0 && (
        <AddTenantModal
          defaultBuildingId={defaultModalBuildingId}
          onSaved={handleTenantSaved}
          onClose={() => setShowAddTenant(false)}
        />
      )}

      {/* Bulk Delete Confirm Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && isAdmin}
        title="Xác nhận xóa người thuê đã chọn"
        entityLabel="người thuê"
        items={filteredTenants
          .filter((t) => selectedIds.has(t.id))
          .map((t) => ({
            id: t.id,
            label: t.fullName,
            sublabel: `P.${t.room.code} · ${t.buildingName.replace('Zin Home — ', '')}`,
          }))}
        note="Thành viên đã chọn sẽ bị gỡ khỏi danh sách phòng và hồ sơ tạm trú liên kết (nếu có) sẽ bị xóa khỏi hệ thống."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const targets = filteredTenants.filter((t) => selectedIds.has(t.id));
          if (targets.length === 0) return;
          const res = await deleteTenantEntriesBatch(
            targets.map((t) => ({
              roomId: t.room.id,
              memberId: t.memberId,
              fullName: t.fullName,
              phone: t.phone,
              residenceId: t.residenceId,
            }))
          );
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa người thuê đã chọn.');
          }
          setSelectedIds(new Set());
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}
