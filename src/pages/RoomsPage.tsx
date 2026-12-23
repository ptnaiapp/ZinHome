import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  Bike,
  Building2,
  CalendarClock,
  Check,
  Columns3,
  Copy,
  Edit3,
  FileText,
  GripVertical,
  Info,
  Layers,
  Lock,
  MapPin,
  Megaphone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  BuildingFloorConfig,
  FloorFeatureBlock,
  FloorFeatureType,
  NavTab,
  ROOM_PAYMENT_META,
  ROOM_STATUS_META,
  Room,
  RoomPaymentStatus,
  RoomStatus,
  RoomWaterBillingMode,
  createSafeId,
  formatBuildingWaterDefaultLabel,
  formatVND,
  getContractExpiryInfo,
  getDefaultFloorLabel,
  getEffectiveBuildingDistrict,
  getEffectiveBuildingFloors,
  formatDotNumberInput,
  getEffectiveFloorFeatures,
  getEffectiveOccupants,
  getEffectiveVehicleCount,
  getResidenceWarning,
  getRoomBillingDueInfo,
  getRoomSeoAvailability,
  isAdminOrSuperAdmin,
  normalizeBillingDay,
  parseDotNumberInput,
  parseFloorNameInput,
  resolveEffectiveRoomRent,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { RoomActionModal, RoomModalTab } from '../components/RoomActionModal';
import { BuildingDetailModal, BuildingDetailTab } from '../components/BuildingDetailModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { ConfirmDeleteModal, useConfirmDelete } from '../components/ConfirmDeleteModal';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from '../components/BulkSelectionBar';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

type RoomFilterOption =
  | 'all'
  | RoomStatus
  | 'payment_paid'
  | 'payment_due'
  | 'payment_overdue'
  | 'contract_expiring'
  | 'residence_expiring';

type SortDropMode = 'insert' | 'swap';

type RoomsViewMode = 'tiles' | 'grid';

type RoomTableColumnKey =
  | 'floor'
  | 'status'
  | 'rent'
  | 'promo'
  | 'deposit'
  | 'tenant'
  | 'occupants'
  | 'billingDay'
  | 'actions';

interface RoomTableColumnDef {
  key: RoomTableColumnKey;
  label: string;
  colClass: string;
  minWidthPx: number;
  headerAlignClass: string;
  cellAlignClass: string;
}

const ROOM_TABLE_COLUMNS: RoomTableColumnDef[] = [
  {
    key: 'floor',
    label: 'Tầng',
    colClass: 'w-[76px]',
    minWidthPx: 76,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'status',
    label: 'Trạng thái',
    colClass: 'w-[100px]',
    minWidthPx: 100,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'rent',
    label: 'Giá thuê',
    colClass: 'w-[98px]',
    minWidthPx: 98,
    headerAlignClass: 'text-right',
    cellAlignClass: 'text-right',
  },
  {
    key: 'promo',
    label: 'Giảm giá',
    colClass: 'w-[114px]',
    minWidthPx: 114,
    headerAlignClass: 'text-right',
    cellAlignClass: 'text-right',
  },
  {
    key: 'deposit',
    label: 'Tiền cọc',
    colClass: 'w-[98px]',
    minWidthPx: 98,
    headerAlignClass: 'text-right',
    cellAlignClass: 'text-right',
  },
  {
    key: 'tenant',
    label: 'Khách thuê',
    colClass: 'w-[132px]',
    minWidthPx: 132,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'occupants',
    label: 'Số người',
    colClass: 'w-[72px]',
    minWidthPx: 72,
    headerAlignClass: 'text-center',
    cellAlignClass: 'text-center',
  },
  {
    key: 'billingDay',
    label: 'Ngày thu',
    colClass: 'w-[74px]',
    minWidthPx: 74,
    headerAlignClass: 'text-center',
    cellAlignClass: 'text-center',
  },
  {
    key: 'actions',
    label: 'Thao tác',
    colClass: 'w-[74px]',
    minWidthPx: 74,
    headerAlignClass: 'text-center',
    cellAlignClass: 'text-center',
  },
];

const ALL_ROOM_COL_KEYS: RoomTableColumnKey[] = ROOM_TABLE_COLUMNS.map((c) => c.key);
const COMPACT_ROOM_COL_KEYS: RoomTableColumnKey[] = ['status', 'rent', 'tenant'];
const ROOMS_VIEW_STORAGE_KEY = 'zinhome_rooms_view_v1';

function getRoomsColsStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_rooms_cols_${safe}`;
}

function loadVisibleRoomCols(storageKey: string): RoomTableColumnKey[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return ALL_ROOM_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_ROOM_COL_KEYS;
    const allowed = new Set<RoomTableColumnKey>(ALL_ROOM_COL_KEYS);
    const valid = parsed.filter(
      (k): k is RoomTableColumnKey => typeof k === 'string' && allowed.has(k as RoomTableColumnKey)
    );
    return ALL_ROOM_COL_KEYS.filter((k) => valid.includes(k));
  } catch {
    return ALL_ROOM_COL_KEYS;
  }
}

function formatShortPromoDate(iso?: string): string {
  if (!iso || !iso.trim()) return '';
  return formatDateDDMMYY(iso, '');
}

interface RoomsPageProps {
  onNavigate?: (tab: NavTab) => void;
  initialRoomId?: string | null;
  initialRoomModalTab?: RoomModalTab | null;
  initialBuildingId?: string | null;
  onConsumeInitial?: () => void;
}

interface DragState {
  kind: 'room' | 'feature';
  itemId: string;
  sourceFloor: number;
  featureSnapshot?: FloorFeatureBlock;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  active: boolean;
}

type DropTarget =
  | {
      type: 'item';
      kind: 'room' | 'feature';
      itemId: string;
      floor: number;
      position: 'before' | 'after';
    }
  | { type: 'floor'; floor: number };

type FloorInlineItem =
  | { kind: 'room'; room: Room; sortOrder: number }
  | { kind: 'feature'; feature: FloorFeatureBlock; sortOrder: number };

interface TileVisualState {
  cardClass: string;
  statusLabel: string;
  statusTextClass: string;
  dotClass: string;
  subText: string;
  isOverdue?: boolean;
  overdueDays?: number;
}

function formatCompactRent(price: number): string {
  const val = Math.max(0, Math.round(Number(price) || 0));
  if (val >= 1_000_000) {
    const millions = Math.floor(val / 1_000_000);
    const hundredK = Math.round((val % 1_000_000) / 100_000);
    if (hundredK >= 10) return `${millions + 1}TR`;
    if (hundredK === 0) return `${millions}TR`;
    return `${millions}TR${hundredK}`;
  }
  if (val >= 1_000) {
    return `${Math.round(val / 1_000)}K`;
  }
  return '0đ';
}

function getFloorPlanTileVisual(room: Room, fallbackBillingDay?: number): TileVisualState {
  const dueInfo = getRoomBillingDueInfo(room, new Date(), fallbackBillingDay);
  const contractInfo = getContractExpiryInfo(room);

  if (room.status === 'vacant') {
    return {
      cardClass:
        'border-2 border-emerald-500 bg-emerald-50/75 hover:bg-emerald-100/75',
      statusLabel: 'Trống',
      statusTextClass: 'text-emerald-700',
      dotClass: 'bg-emerald-500',
      subText: `${room.area} m²`,
    };
  }

  if (room.status === 'maintenance') {
    return {
      cardClass: 'border-2 border-slate-300 bg-slate-100/85 hover:bg-slate-200/70',
      statusLabel: 'Bảo trì',
      statusTextClass: 'text-slate-600',
      dotClass: 'bg-slate-400',
      subText: `${room.area} m²`,
    };
  }

  const repMember =
    (room.members || []).find((m) => m.isRepresentative && m.fullName.trim()) ||
    (room.members || []).find((m) => m.fullName.trim());
  const tenantDisplay = room.tenantName.trim() || repMember?.fullName.trim() || 'Đang ở';

  if (dueInfo?.state === 'overdue') {
    const overdueDays = dueInfo.daysLeft < 0 ? Math.abs(dueInfo.daysLeft) : 0;
    return {
      cardClass: 'border-2 border-rose-500 bg-rose-50/85 hover:bg-rose-100/70',
      statusLabel: overdueDays > 0 ? `Trễ ${overdueDays} ngày` : 'Quá hạn',
      statusTextClass: 'text-rose-700',
      dotClass: 'bg-rose-600',
      subText: tenantDisplay,
      isOverdue: true,
      overdueDays,
    };
  }

  if (room.status === 'expiring' || contractInfo?.isWarning) {
    return {
      cardClass: 'border-2 border-[#F59E0B] bg-amber-50/80 hover:bg-amber-100/70',
      statusLabel:
        dueInfo?.state === 'paid'
          ? 'Sắp trống'
          : dueInfo?.state === 'due_soon' || dueInfo?.state === 'upcoming'
            ? 'Sắp thu'
            : 'Sắp trống',
      statusTextClass: 'text-amber-700',
      dotClass: 'bg-[#F59E0B]',
      subText: tenantDisplay,
    };
  }

  if (dueInfo?.state === 'paid') {
    return {
      cardClass: 'border-2 border-[#0FA9B3] bg-[#E6F7F8]/80 hover:bg-[#D1F2F4]/80',
      statusLabel: 'Đã thu',
      statusTextClass: 'text-[#0B8A93]',
      dotClass: 'bg-[#0FA9B3]',
      subText: tenantDisplay,
    };
  }

  return {
    cardClass: 'border-2 border-[#F59E0B] bg-amber-50/75 hover:bg-amber-100/65',
    statusLabel: 'Sắp thu',
    statusTextClass: 'text-amber-700',
    dotClass: 'bg-[#F59E0B]',
    subText: tenantDisplay,
  };
}

export function RoomsPage({
  onNavigate,
  initialRoomId,
  initialRoomModalTab,
  initialBuildingId,
  onConsumeInitial,
}: RoomsPageProps) {
  const {
    buildings,
    rooms,
    activeAccount,
    activePermissions,
    saveBuildingFloors,
    saveRoom,
    quickToggleRoomSeo,
    deleteRoom,
    deleteRoomsBatch,
    reorderRoomsLayout,
    showToast,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();

  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canViewBuildings = activePermissions.buildings.view;
  const canEditBuilding = activePermissions.buildings.edit;
  const canCreateRoom = activePermissions.rooms.create;
  const canEditRoom = activePermissions.rooms.edit;
  const canDeleteRoom = activePermissions.rooms.delete;
  const canManageFloors = canEditRoom || canEditBuilding;

  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().roomsDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().roomsBuilding || buildings[0]?.id || ''
  );
  const [statusFilter, setStatusFilter] = useState<RoomFilterOption>(
    () => (loadPersistedNavState().roomsStatus as RoomFilterOption) || 'all'
  );

  const [isSortMode, setIsSortMode] = useState(false);
  const [sortDropMode, setSortDropMode] = useState<SortDropMode>('insert');
  const [roomsViewMode, setRoomsViewMode] = useState<RoomsViewMode>(() => {
    try {
      return window.localStorage.getItem(ROOMS_VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'tiles';
    } catch {
      return 'tiles';
    }
  });
  const roomsColsStorageKey = useMemo(
    () => getRoomsColsStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );
  const [visibleRoomCols, setVisibleRoomCols] = useState<RoomTableColumnKey[]>(() =>
    loadVisibleRoomCols(getRoomsColsStorageKey(activeAccount?.id || activeAccount?.username))
  );
  const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());
  const [bulkSavingRooms, setBulkSavingRooms] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleRoomCols(loadVisibleRoomCols(roomsColsStorageKey));
  }, [roomsColsStorageKey]);

  useEffect(() => {
    if (!showColPicker) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (colPickerRef.current && !colPickerRef.current.contains(event.target as Node)) {
        setShowColPicker(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowColPicker(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const applyVisibleRoomCols = useCallback(
    (next: RoomTableColumnKey[]) => {
      const normalized = ALL_ROOM_COL_KEYS.filter((k) => next.includes(k));
      setVisibleRoomCols(normalized);
      try {
        window.localStorage.setItem(roomsColsStorageKey, JSON.stringify(normalized));
      } catch {
        // Ignore storage errors in restricted environments
      }
    },
    [roomsColsStorageKey]
  );

  const toggleRoomCol = useCallback(
    (key: RoomTableColumnKey) => {
      const exists = visibleRoomCols.includes(key);
      const next = exists
        ? visibleRoomCols.filter((k) => k !== key)
        : [...visibleRoomCols, key];
      applyVisibleRoomCols(next);
    },
    [visibleRoomCols, applyVisibleRoomCols]
  );

  const visibleRoomColsSet = useMemo(
    () => new Set<RoomTableColumnKey>(visibleRoomCols),
    [visibleRoomCols]
  );
  const isAllRoomColsVisible = visibleRoomCols.length === ALL_ROOM_COL_KEYS.length;
  const isCompactRoomPresetActive =
    visibleRoomCols.length === COMPACT_ROOM_COL_KEYS.length &&
    COMPACT_ROOM_COL_KEYS.every((k) => visibleRoomColsSet.has(k));

  const roomsTableMinWidthClass = useMemo(() => {
    const total =
      92 +
      ROOM_TABLE_COLUMNS.reduce(
        (sum, col) => (visibleRoomColsSet.has(col.key) ? sum + col.minWidthPx : sum),
        0
      );
    if (total <= 270) return 'min-w-[270px] sm:min-w-[286px]';
    if (total <= 360) return 'min-w-[360px] sm:min-w-[376px]';
    if (total <= 430) return 'min-w-[422px] sm:min-w-[438px]';
    if (total <= 520) return 'min-w-[520px] sm:min-w-[536px]';
    if (total <= 620) return 'min-w-[620px] sm:min-w-[636px]';
    if (total <= 720) return 'min-w-[720px] sm:min-w-[736px]';
    if (total <= 820) return 'min-w-[820px] sm:min-w-[836px]';
    return 'min-w-[930px] sm:min-w-[946px]';
  }, [visibleRoomColsSet]);

  const handleChangeRoomsViewMode = (nextMode: RoomsViewMode) => {
    setRoomsViewMode(nextMode);
    if (nextMode === 'grid') {
      setIsSortMode(false);
      setDragState(null);
      setDropTarget(null);
    } else {
      setShowColPicker(false);
    }
    try {
      window.localStorage.setItem(ROOMS_VIEW_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const [mobileGridCols, setMobileGridCols] = useState<2 | 3>(() => {
    try {
      return window.localStorage.getItem('zinhome_floorplan_mobile_cols') === '3' ? 3 : 2;
    } catch {
      return 2;
    }
  });
  const handleChangeMobileGridCols = (cols: 2 | 3) => {
    setMobileGridCols(cols);
    try {
      window.localStorage.setItem('zinhome_floorplan_mobile_cols', String(cols));
    } catch {
      // Ignore storage errors in restricted environments
    }
  };
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [copiedPolicy, setCopiedPolicy] = useState(false);

  const [showAddFloorModal, setShowAddFloorModal] = useState(false);
  const [floorNameInput, setFloorNameInput] = useState('');
  const [floorNumberInput, setFloorNumberInput] = useState('2');
  const [floorPendingDelete, setFloorPendingDelete] = useState<{
    floor: number;
    label: string;
    rooms: Room[];
  } | null>(null);
  const [deleteTargetFloor, setDeleteTargetFloor] = useState<string>('');
  const [isDeletingFloor, setIsDeletingFloor] = useState(false);

  const dragStateRef = useRef<DragState | null>(null);
  const dropTargetRef = useRef<DropTarget | null>(null);
  const sortDropModeRef = useRef<SortDropMode>(sortDropMode);
  const holdTimerRef = useRef<number | null>(null);
  const schematicScrollRef = useRef<HTMLDivElement | null>(null);
  dragStateRef.current = dragState;
  dropTargetRef.current = dropTarget;
  sortDropModeRef.current = sortDropMode;

  const [activeRoomModal, setActiveRoomModal] = useState<{
    roomId: string;
    tab: RoomModalTab;
  } | null>(null);
  const [roomPendingDelete, setRoomPendingDelete] = useState<Room | null>(null);
  const [buildingConfigTab, setBuildingConfigTab] = useState<BuildingDetailTab | null>(null);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  useEffect(() => {
    if (
      buildingsInDistrict.length > 0 &&
      !buildingsInDistrict.some((b) => b.id === selectedBuildingId)
    ) {
      setSelectedBuildingId(buildingsInDistrict[0].id);
    }
  }, [buildingsInDistrict, selectedBuildingId]);

  useEffect(() => {
    updatePersistedNavState({
      roomsDistrict: selectedDistrict,
      roomsBuilding: selectedBuildingId,
      roomsStatus: statusFilter,
    });
  }, [selectedDistrict, selectedBuildingId, statusFilter]);

  useEffect(() => {
    if (!initialRoomId && !initialRoomModalTab && !initialBuildingId) {
      return;
    }

    if (initialRoomId) {
      const targetRoom = rooms.find((r) => r.id === initialRoomId);
      if (targetRoom) {
        setSelectedDistrict('all');
        setSelectedBuildingId(targetRoom.buildingId);
        setStatusFilter('all');
        setIsSortMode(false);
        setActiveRoomModal({
          roomId: targetRoom.id,
          tab: initialRoomModalTab || 'edit',
        });
      }
    } else if (initialBuildingId) {
      const hasBuilding = buildings.some((b) => b.id === initialBuildingId);
      if (hasBuilding) {
        setSelectedDistrict('all');
        setSelectedBuildingId(initialBuildingId);
      }
    }

    onConsumeInitial?.();
  }, [initialRoomId, initialRoomModalTab, initialBuildingId, rooms, buildings, onConsumeInitial]);

  useEffect(() => {
    setDragState(null);
    setDropTarget(null);
    setShowAddFloorModal(false);
    setFloorPendingDelete(null);
  }, [selectedBuildingId]);

  // Add Room modal state
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [rCode, setRCode] = useState('');
  const [rFloor, setRFloor] = useState('1');
  const [rArea, setRArea] = useState('25');
  const [rOccupants, setROccupants] = useState('1');
  const [rVehicleCount, setRVehicleCount] = useState('1');
  const [rPrice, setRPrice] = useState('4.500.000');
  const [rBillingDay, setRBillingDay] = useState('5');
  const [rDepositManual, setRDepositManual] = useState(false);
  const [rDepositAmount, setRDepositAmount] = useState('4.500.000');
  const [rStatus, setRStatus] = useState<RoomStatus>('vacant');
  const [rPaymentStatus, setRPaymentStatus] = useState<RoomPaymentStatus>('upcoming');
  const [rTenantName, setRTenantName] = useState('');
  const [rTenantPhone, setRTenantPhone] = useState('');
  const [rLicensePlate, setRLicensePlate] = useState('');
  const [rContractStart, setRContractStart] = useState('');
  const [rContractEnd, setRContractEnd] = useState('');
  const [rResidenceExpiry, setRResidenceExpiry] = useState('');
  const [rWaterMode, setRWaterMode] = useState<RoomWaterBillingMode>('building_default');
  const [rCustomWaterPrice, setRCustomWaterPrice] = useState('');
  const [rImageUrl, setRImageUrl] = useState(ROOM_PRESET_IMAGES[0].url);
  const [rDescription, setRDescription] = useState('');

  const activeBuilding = useMemo(() => {
    return (
      buildingsInDistrict.find((b) => b.id === selectedBuildingId) ||
      buildingsInDistrict[0] ||
      null
    );
  }, [buildingsInDistrict, selectedBuildingId]);

  const buildingRooms = useMemo(() => {
    if (!activeBuilding) return [];
    return rooms
      .filter((r) => r.buildingId === activeBuilding.id)
      .sort((a, b) => {
        if (a.floor !== b.floor) return a.floor - b.floor;
        const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
        const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
      });
  }, [rooms, activeBuilding]);

  const filteredRooms = useMemo(() => {
    const defaultBillingDay = activeBuilding?.defaultBillingDay;
    if (isSortMode || statusFilter === 'all') return buildingRooms;
    if (statusFilter === 'payment_paid') {
      return buildingRooms.filter(
        (r) => getRoomBillingDueInfo(r, new Date(), defaultBillingDay)?.state === 'paid'
      );
    }
    if (statusFilter === 'payment_due') {
      return buildingRooms.filter((r) => {
        const due = getRoomBillingDueInfo(r, new Date(), defaultBillingDay);
        return due?.state === 'due_soon' || due?.state === 'upcoming';
      });
    }
    if (statusFilter === 'payment_overdue') {
      return buildingRooms.filter(
        (r) => getRoomBillingDueInfo(r, new Date(), defaultBillingDay)?.state === 'overdue'
      );
    }
    if (statusFilter === 'contract_expiring') {
      return buildingRooms.filter((r) => Boolean(getContractExpiryInfo(r)?.isWarning));
    }
    if (statusFilter === 'residence_expiring') {
      return buildingRooms.filter((r) => Boolean(getResidenceWarning(r)));
    }
    return buildingRooms.filter((r) => r.status === statusFilter);
  }, [buildingRooms, activeBuilding?.defaultBillingDay, statusFilter, isSortMode]);

  const statusCounts = useMemo(() => {
    const defaultBillingDay = activeBuilding?.defaultBillingDay;
    const counts: Record<RoomFilterOption, number> = {
      all: buildingRooms.length,
      vacant: 0,
      occupied: 0,
      expiring: 0,
      maintenance: 0,
      payment_paid: 0,
      payment_due: 0,
      payment_overdue: 0,
      contract_expiring: 0,
      residence_expiring: 0,
    };
    buildingRooms.forEach((r) => {
      counts[r.status] += 1;
      const due = getRoomBillingDueInfo(r, new Date(), defaultBillingDay);
      if (due?.state === 'paid') counts.payment_paid += 1;
      if (due?.state === 'due_soon' || due?.state === 'upcoming') counts.payment_due += 1;
      if (due?.state === 'overdue') counts.payment_overdue += 1;
      if (getContractExpiryInfo(r)?.isWarning) {
        counts.contract_expiring += 1;
      }
      if (getResidenceWarning(r)) {
        counts.residence_expiring += 1;
      }
    });
    return counts;
  }, [buildingRooms, activeBuilding?.defaultBillingDay]);

  const buildingFloorConfigs = useMemo<BuildingFloorConfig[]>(() => {
    if (!activeBuilding) return [];
    return getEffectiveBuildingFloors(activeBuilding, buildingRooms);
  }, [activeBuilding, buildingRooms]);

  // Group rooms & architectural features by floor sorted DESCENDING (Highest floor -> Lầu 1 -> TRỆT)
  const floorSections = useMemo(() => {
    const roomsByFloor = new Map<number, Room[]>();
    filteredRooms.forEach((r) => {
      const f = Math.max(0, Math.round(Number(r.floor) || 0));
      const arr = roomsByFloor.get(f) || [];
      arr.push(r);
      roomsByFloor.set(f, arr);
    });

    const floorConfigMap = new Map<number, BuildingFloorConfig>(
      buildingFloorConfigs.map((cfg) => [cfg.floor, cfg])
    );

    const floorSet = new Set<number>(roomsByFloor.keys());
    if (statusFilter === 'all' || isSortMode) {
      buildingFloorConfigs.forEach((cfg) => floorSet.add(cfg.floor));
    }

    const allByFloorStats = new Map<number, { total: number; occupied: number; vacant: number }>();
    buildingRooms.forEach((r) => {
      const f = Math.max(0, Math.round(Number(r.floor) || 0));
      const cur = allByFloorStats.get(f) || { total: 0, occupied: 0, vacant: 0 };
      cur.total += 1;
      if (r.status === 'vacant') cur.vacant += 1;
      if (r.status === 'occupied' || r.status === 'expiring') cur.occupied += 1;
      allByFloorStats.set(f, cur);
    });

    return Array.from(floorSet)
      .sort((a, b) => b - a) // Highest floor on top -> TRỆT (0) at bottom
      .map((floor) => {
        const floorRooms = roomsByFloor.get(floor) || [];
        const cfg = floorConfigMap.get(floor) || {
          floor,
          name: getDefaultFloorLabel(floor),
        };
        const stats = allByFloorStats.get(floor) || { total: 0, occupied: 0, vacant: 0 };
        const features = getEffectiveFloorFeatures(cfg, floorRooms.length);
        const inlineFeatures = features.filter((ft) => ft.placement !== 'strip');
        const stripFeatures = features.filter((ft) => ft.placement === 'strip');

        const inlineItems: FloorInlineItem[] = [
          ...floorRooms.map((room, idx) => ({
            kind: 'room' as const,
            room,
            sortOrder: typeof room.sortOrder === 'number' ? room.sortOrder : idx,
          })),
          ...inlineFeatures.map((feature) => ({
            kind: 'feature' as const,
            feature,
            sortOrder: feature.sortOrder,
          })),
        ].sort((a, b) => {
          if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
          if (a.kind !== b.kind) return a.kind === 'feature' ? -1 : 1;
          return 0;
        });

        return {
          floor,
          label: cfg.name,
          rooms: floorRooms,
          inlineItems,
          stripFeatures,
          stats,
        };
      });
  }, [filteredRooms, buildingRooms, buildingFloorConfigs, statusFilter, isSortMode]);

  const maxFloorNumber = useMemo(() => {
    if (buildingFloorConfigs.length === 0) return Math.max(1, activeBuilding?.totalFloors || 1);
    return Math.max(...buildingFloorConfigs.map((s) => s.floor));
  }, [buildingFloorConfigs, activeBuilding]);

  const hasGroundFloor = useMemo(
    () => buildingFloorConfigs.some((s) => s.floor === 0),
    [buildingFloorConfigs]
  );

  const buildingStats = useMemo(() => {
    let totalVehicles = 0;
    let minRent = Number.MAX_SAFE_INTEGER;
    let maxRent = 0;
    const depositValues: number[] = [];

    buildingRooms.forEach((r) => {
      totalVehicles += getEffectiveVehicleCount(r);
      if (r.rentPrice > 0) {
        if (r.rentPrice < minRent) minRent = r.rentPrice;
        if (r.rentPrice > maxRent) maxRent = r.rentPrice;
      }
      if (r.depositAmount && r.depositAmount > 0) {
        depositValues.push(r.depositAmount);
      }
    });

    return {
      totalVehicles,
      minRent: minRent === Number.MAX_SAFE_INTEGER ? 0 : minRent,
      maxRent,
      minDeposit: depositValues.length > 0 ? Math.min(...depositValues) : 0,
      maxDeposit: depositValues.length > 0 ? Math.max(...depositValues) : 0,
    };
  }, [buildingRooms]);

  const commitLayoutDrop = useCallback(
    async (dragged: DragState, target: DropTarget, mode: SortDropMode) => {
      if (!activeBuilding) return;

      const sourceFloor = Math.max(0, Math.round(Number(dragged.sourceFloor) || 0));
      const targetFloor = Math.max(0, Math.round(Number(target.floor) || 0));

      const floorRoomsMap = new Map<number, Room[]>();
      buildingRooms.forEach((r) => {
        const f = Math.max(0, Math.round(Number(r.floor) || 0));
        const list = floorRoomsMap.get(f) || [];
        list.push(r);
        floorRoomsMap.set(f, list);
      });

      const floorCfgMap = new Map<number, BuildingFloorConfig>(
        buildingFloorConfigs.map((cfg) => [cfg.floor, cfg])
      );

      const buildFloorState = (fl: number) => {
        const fRooms = floorRoomsMap.get(fl) || [];
        const cfg = floorCfgMap.get(fl) || { floor: fl, name: getDefaultFloorLabel(fl) };
        const features = getEffectiveFloorFeatures(cfg, fRooms.length);
        const inlineFeatures = features.filter((ft) => ft.placement !== 'strip');
        const stripFeatures = features.filter((ft) => ft.placement === 'strip');
        const inline: FloorInlineItem[] = [
          ...fRooms.map((room, idx) => ({
            kind: 'room' as const,
            room,
            sortOrder: typeof room.sortOrder === 'number' ? room.sortOrder : idx,
          })),
          ...inlineFeatures.map((feature) => ({
            kind: 'feature' as const,
            feature,
            sortOrder: feature.sortOrder,
          })),
        ].sort((a, b) => {
          if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
          if (a.kind !== b.kind) return a.kind === 'feature' ? -1 : 1;
          return 0;
        });

        return { inline, strip: [...stripFeatures] };
      };

      const stateByFloor = new Map<number, { inline: FloorInlineItem[]; strip: FloorFeatureBlock[] }>();
      stateByFloor.set(sourceFloor, buildFloorState(sourceFloor));
      if (targetFloor !== sourceFloor) {
        stateByFloor.set(targetFloor, buildFloorState(targetFloor));
      }

      const srcState = stateByFloor.get(sourceFloor)!;
      const tgtState = stateByFloor.get(targetFloor)!;

      // Swap mode when dropped onto another inline or strip item
      if (mode === 'swap' && target.type === 'item') {
        if (dragged.itemId === target.itemId && dragged.kind === target.kind) return;

        const srcInlineIdx = srcState.inline.findIndex(
          (it) =>
            it.kind === dragged.kind &&
            (it.kind === 'room' ? it.room.id : it.feature.id) === dragged.itemId
        );
        const srcStripIdx =
          srcInlineIdx === -1 && dragged.kind === 'feature'
            ? srcState.strip.findIndex((ft) => ft.id === dragged.itemId)
            : -1;

        const tgtInlineIdx = tgtState.inline.findIndex(
          (it) =>
            it.kind === target.kind &&
            (it.kind === 'room' ? it.room.id : it.feature.id) === target.itemId
        );
        const tgtStripIdx =
          tgtInlineIdx === -1 && target.kind === 'feature'
            ? tgtState.strip.findIndex((ft) => ft.id === target.itemId)
            : -1;

        if ((srcInlineIdx === -1 && srcStripIdx === -1) || (tgtInlineIdx === -1 && tgtStripIdx === -1)) {
          return;
        }

        if (srcInlineIdx !== -1 && tgtInlineIdx !== -1) {
          const srcEntry = srcState.inline[srcInlineIdx];
          const tgtEntry = tgtState.inline[tgtInlineIdx];
          srcState.inline[srcInlineIdx] =
            tgtEntry.kind === 'room'
              ? { ...tgtEntry, room: { ...tgtEntry.room, floor: sourceFloor } }
              : tgtEntry;
          tgtState.inline[tgtInlineIdx] =
            srcEntry.kind === 'room'
              ? { ...srcEntry, room: { ...srcEntry.room, floor: targetFloor } }
              : srcEntry;
        } else if (srcStripIdx !== -1 && tgtStripIdx !== -1) {
          const srcFt = srcState.strip[srcStripIdx];
          const tgtFt = tgtState.strip[tgtStripIdx];
          srcState.strip[srcStripIdx] = tgtFt;
          tgtState.strip[tgtStripIdx] = srcFt;
        } else {
          // One inline item & one strip feature: exchange floors cleanly
          const srcIsStrip = srcStripIdx !== -1;
          if (srcIsStrip) {
            const [srcFt] = srcState.strip.splice(srcStripIdx, 1);
            const [tgtEntry] = tgtState.inline.splice(tgtInlineIdx, 1);
            tgtState.inline.splice(tgtInlineIdx, 0, {
              kind: 'feature',
              feature: { ...srcFt, placement: 'inline' },
              sortOrder: tgtEntry.sortOrder,
            });
            if (tgtEntry.kind === 'feature') {
              srcState.strip.splice(srcStripIdx, 0, {
                ...tgtEntry.feature,
                placement: tgtEntry.feature.type === 'hallway' ? 'strip' : 'inline',
              });
            } else {
              srcState.inline.push({
                kind: 'room',
                room: { ...tgtEntry.room, floor: sourceFloor },
                sortOrder: srcState.inline.length,
              });
            }
          } else {
            const [tgtFt] = tgtState.strip.splice(tgtStripIdx, 1);
            const [srcEntry] = srcState.inline.splice(srcInlineIdx, 1);
            srcState.inline.splice(srcInlineIdx, 0, {
              kind: 'feature',
              feature: { ...tgtFt, placement: 'inline' },
              sortOrder: srcEntry.sortOrder,
            });
            if (srcEntry.kind === 'feature') {
              tgtState.strip.splice(tgtStripIdx, 0, {
                ...srcEntry.feature,
                placement: srcEntry.feature.type === 'hallway' ? 'strip' : 'inline',
              });
            } else {
              tgtState.inline.push({
                kind: 'room',
                room: { ...srcEntry.room, floor: targetFloor },
                sortOrder: tgtState.inline.length,
              });
            }
          }
        }
      } else {
        // Insert / transfer mode
        let movedEntry: FloorInlineItem | null = null;
        const srcInlineIdx = srcState.inline.findIndex(
          (it) =>
            it.kind === dragged.kind &&
            (it.kind === 'room' ? it.room.id : it.feature.id) === dragged.itemId
        );
        if (srcInlineIdx !== -1) {
          movedEntry = srcState.inline.splice(srcInlineIdx, 1)[0];
        } else if (dragged.kind === 'feature') {
          const srcStripIdx = srcState.strip.findIndex((ft) => ft.id === dragged.itemId);
          if (srcStripIdx !== -1) {
            const [ft] = srcState.strip.splice(srcStripIdx, 1);
            movedEntry = { kind: 'feature', feature: ft, sortOrder: 0 };
          }
        }
        if (!movedEntry) return;

        if (movedEntry.kind === 'room') {
          movedEntry = {
            kind: 'room',
            room: { ...movedEntry.room, floor: targetFloor },
            sortOrder: 0,
          };
        }

        const droppingHallwayAsStrip =
          movedEntry.kind === 'feature' &&
          movedEntry.feature.type === 'hallway' &&
          target.type === 'floor';

        if (droppingHallwayAsStrip && movedEntry.kind === 'feature') {
          tgtState.strip.push({ ...movedEntry.feature, placement: 'strip' });
        } else {
          if (movedEntry.kind === 'feature') {
            movedEntry = {
              kind: 'feature',
              feature: { ...movedEntry.feature, placement: 'inline' },
              sortOrder: 0,
            };
          }

          if (target.type === 'item') {
            const targetIdx = tgtState.inline.findIndex(
              (it) =>
                it.kind === target.kind &&
                (it.kind === 'room' ? it.room.id : it.feature.id) === target.itemId
            );
            if (targetIdx === -1) {
              tgtState.inline.push(movedEntry);
            } else {
              const insertIdx = target.position === 'after' ? targetIdx + 1 : targetIdx;
              tgtState.inline.splice(insertIdx, 0, movedEntry);
            }
          } else {
            tgtState.inline.push(movedEntry);
          }
        }
      }

      const affectedFloors =
        sourceFloor === targetFloor ? [sourceFloor] : [sourceFloor, targetFloor];
      const roomUpdates: Array<{ roomId: string; floor: number; sortOrder: number }> = [];
      const updatedFloorFeatures = new Map<number, FloorFeatureBlock[]>();

      affectedFloors.forEach((fl) => {
        const st = stateByFloor.get(fl)!;
        const featuresOnFloor: FloorFeatureBlock[] = [];
        st.inline.forEach((it, idx) => {
          if (it.kind === 'room') {
            roomUpdates.push({ roomId: it.room.id, floor: fl, sortOrder: idx });
          } else {
            featuresOnFloor.push({ ...it.feature, sortOrder: idx, placement: 'inline' });
          }
        });
        st.strip.forEach((ft, sIdx) => {
          featuresOnFloor.push({
            ...ft,
            sortOrder: st.inline.length + sIdx,
            placement: 'strip',
          });
        });
        updatedFloorFeatures.set(fl, featuresOnFloor);
      });

      const nextBuildingFloors: BuildingFloorConfig[] = buildingFloorConfigs.map((cfg) => {
        if (!updatedFloorFeatures.has(cfg.floor)) return cfg;
        return {
          ...cfg,
          features: updatedFloorFeatures.get(cfg.floor)!,
        };
      });

      affectedFloors.forEach((fl) => {
        if (!nextBuildingFloors.some((cfg) => cfg.floor === fl)) {
          nextBuildingFloors.push({
            floor: fl,
            name: getDefaultFloorLabel(fl),
            features: updatedFloorFeatures.get(fl) || [],
          });
        }
      });

      if (roomUpdates.length > 0) {
        await reorderRoomsLayout(roomUpdates);
      }
      await saveBuildingFloors(
        activeBuilding.id,
        nextBuildingFloors.sort((a, b) => a.floor - b.floor),
        dragged.kind === 'feature'
          ? 'Đã cập nhật vị trí khối tiện ích trên sơ đồ'
          : undefined
      );
    },
    [activeBuilding, buildingRooms, buildingFloorConfigs, reorderRoomsLayout, saveBuildingFloors]
  );

  // Global pointer & touch drag listeners when dragging starts
  const isDragging = dragState !== null;
  useEffect(() => {
    if (!isDragging) return;

    const updateDropTargetAtPoint = (
      clientX: number,
      clientY: number,
      dragged: DragState
    ) => {
      const el = document.elementFromPoint(clientX, clientY);
      const itemEl = el?.closest('[data-drag-item-id]') as HTMLElement | null;
      if (itemEl) {
        const targetItemId = itemEl.getAttribute('data-drag-item-id') || '';
        const targetKind: 'room' | 'feature' =
          itemEl.getAttribute('data-drag-kind') === 'feature' ? 'feature' : 'room';
        const targetFloor = Number(itemEl.getAttribute('data-floor'));
        const targetPlacement = itemEl.getAttribute('data-feature-placement');

        if (targetItemId === dragged.itemId && targetKind === dragged.kind) {
          dropTargetRef.current = null;
          setDropTarget(null);
          return;
        }

        if (targetItemId && !Number.isNaN(targetFloor)) {
          if (targetPlacement === 'strip') {
            if (sortDropModeRef.current === 'swap' || dragged.kind === 'feature') {
              const nextDrop: DropTarget =
                sortDropModeRef.current === 'swap'
                  ? {
                      type: 'item',
                      kind: targetKind,
                      itemId: targetItemId,
                      floor: targetFloor,
                      position: 'after',
                    }
                  : { type: 'floor', floor: targetFloor };
              dropTargetRef.current = nextDrop;
              setDropTarget(nextDrop);
              return;
            }
          } else {
            const rect = itemEl.getBoundingClientRect();
            const position: 'before' | 'after' =
              clientX < rect.left + rect.width / 2 ? 'before' : 'after';
            const nextDrop: DropTarget = {
              type: 'item',
              kind: targetKind,
              itemId: targetItemId,
              floor: targetFloor,
              position,
            };
            dropTargetRef.current = nextDrop;
            setDropTarget(nextDrop);
            return;
          }
        }
      }

      const floorEl = el?.closest('[data-floor-drop]') as HTMLElement | null;
      if (floorEl) {
        const targetFloor = Number(floorEl.getAttribute('data-floor-drop'));
        if (!Number.isNaN(targetFloor)) {
          const nextDrop: DropTarget = { type: 'floor', floor: targetFloor };
          dropTargetRef.current = nextDrop;
          setDropTarget(nextDrop);
          return;
        }
      }

      dropTargetRef.current = null;
      setDropTarget(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragStateRef.current;
      if (!current) return;

      if (e.pointerType !== 'mouse' && e.cancelable) {
        e.preventDefault();
      }

      const dist = Math.hypot(e.clientX - current.startX, e.clientY - current.startY);
      const nextActive = current.active || dist >= 4;

      if (nextActive) {
        if (holdTimerRef.current !== null) {
          window.clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
        }

        // Vertical window auto-scroll near top/bottom edges
        if (e.clientY < 88) {
          window.scrollBy({ top: -14, behavior: 'auto' });
        } else if (e.clientY > window.innerHeight - 88) {
          window.scrollBy({ top: 14, behavior: 'auto' });
        }

        // Horizontal auto-scroll inside schematic container on narrow mobile screens
        const scroller = schematicScrollRef.current;
        if (scroller && scroller.scrollWidth > scroller.clientWidth) {
          const scRect = scroller.getBoundingClientRect();
          if (e.clientX < scRect.left + 44) {
            scroller.scrollLeft = Math.max(0, scroller.scrollLeft - 12);
          } else if (e.clientX > scRect.right - 44) {
            scroller.scrollLeft = Math.min(
              scroller.scrollWidth - scroller.clientWidth,
              scroller.scrollLeft + 12
            );
          }
        }

        updateDropTargetAtPoint(e.clientX, e.clientY, current);
      }

      const updated: DragState = {
        ...current,
        currentX: e.clientX,
        currentY: e.clientY,
        active: nextActive,
      };
      dragStateRef.current = updated;
      setDragState(updated);
    };

    // Prevent iOS Safari / Android Chrome from hijacking touch drag as page scroll
    const handleTouchMovePreventScroll = (e: TouchEvent) => {
      if (dragStateRef.current && e.cancelable) {
        e.preventDefault();
      }
    };

    const handlePointerEnd = () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      const current = dragStateRef.current;
      const target = dropTargetRef.current;
      if (current?.active && target) {
        void commitLayoutDrop(current, target, sortDropModeRef.current);
      }
      dragStateRef.current = null;
      dropTargetRef.current = null;
      setDragState(null);
      setDropTarget(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('touchmove', handleTouchMovePreventScroll, { passive: false });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);

    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('touchmove', handleTouchMovePreventScroll);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [isDragging, commitLayoutDrop]);

  const handleToggleSortMode = () => {
    if (!canManageFloors) return;
    if (roomsViewMode === 'grid') {
      handleChangeRoomsViewMode('tiles');
      setStatusFilter('all');
      setIsSortMode(true);
      return;
    }
    setIsSortMode((prev) => {
      const next = !prev;
      if (next) {
        setStatusFilter('all');
      } else {
        setDragState(null);
        setDropTarget(null);
      }
      return next;
    });
  };

  const handleQuickAddFloor = async (floorNum: number, floorName: string) => {
    if (!activeBuilding || !canManageFloors) return;
    const existing = buildingFloorConfigs.find((f) => f.floor === floorNum);
    const nextFloors = existing
      ? buildingFloorConfigs.map((f) =>
          f.floor === floorNum ? { ...f, name: floorName } : f
        )
      : [...buildingFloorConfigs, { floor: floorNum, name: floorName }].sort(
          (a, b) => a.floor - b.floor
        );
    await saveBuildingFloors(
      activeBuilding.id,
      nextFloors,
      `Đã thêm ${floorName} vào ${activeBuilding.name}`
    );
  };

  const handleOpenAddFloorModal = () => {
    const nextNum = maxFloorNumber + 1;
    setFloorNameInput(getDefaultFloorLabel(nextNum));
    setFloorNumberInput(String(nextNum));
    setShowAddFloorModal(true);
  };

  const handleFloorNameChange = (value: string) => {
    setFloorNameInput(value);
    const parsed = parseFloorNameInput(value, buildingFloorConfigs);
    setFloorNumberInput(String(parsed.floor));
  };

  const handleSubmitAddFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBuilding || !canManageFloors) return;
    const trimmed = floorNameInput.trim();
    const parsedFromName = parseFloorNameInput(trimmed, buildingFloorConfigs);
    const resolvedFloor =
      floorNumberInput.trim() !== '' && !Number.isNaN(Number(floorNumberInput))
        ? Math.min(99, Math.max(0, Math.round(Number(floorNumberInput))))
        : parsedFromName.floor;
    const resolvedName = trimmed || getDefaultFloorLabel(resolvedFloor);

    await handleQuickAddFloor(resolvedFloor, resolvedName);
    setShowAddFloorModal(false);
  };

  const handleOpenDeleteFloorModal = (floorNum: number, floorLabel: string) => {
    if (!activeBuilding || !canManageFloors) return;
    const roomsOnFloor = buildingRooms.filter(
      (r) => Math.max(0, Math.round(Number(r.floor) || 0)) === floorNum
    );
    const remaining = buildingFloorConfigs.filter((f) => f.floor !== floorNum);
    setFloorPendingDelete({
      floor: floorNum,
      label: floorLabel,
      rooms: roomsOnFloor,
    });
    setDeleteTargetFloor(remaining.length > 0 ? String(remaining[0].floor) : '');
  };

  const handleConfirmDeleteFloor = async () => {
    if (!activeBuilding || !canManageFloors || !floorPendingDelete) return;
    const remainingFloors = buildingFloorConfigs.filter(
      (f) => f.floor !== floorPendingDelete.floor
    );
    if (remainingFloors.length === 0) {
      showToast('Tòa nhà cần ít nhất 1 tầng. Hãy thêm tầng mới trước khi xóa tầng này.');
      return;
    }

    setIsDeletingFloor(true);
    try {
      if (floorPendingDelete.rooms.length > 0) {
        const destFloorNum = Number(deleteTargetFloor);
        if (
          deleteTargetFloor === '' ||
          Number.isNaN(destFloorNum) ||
          destFloorNum === floorPendingDelete.floor
        ) {
          showToast('Vui lòng chọn tầng nhận phòng trước khi xóa tầng.');
          setIsDeletingFloor(false);
          return;
        }
        const existingDestRooms = buildingRooms.filter(
          (r) => Math.max(0, Math.round(Number(r.floor) || 0)) === destFloorNum
        );
        const startOrder = existingDestRooms.length;
        const updates = floorPendingDelete.rooms.map((rm, idx) => ({
          roomId: rm.id,
          floor: destFloorNum,
          sortOrder: startOrder + idx,
        }));
        await reorderRoomsLayout(updates);
        const destLabel =
          remainingFloors.find((f) => f.floor === destFloorNum)?.name ||
          getDefaultFloorLabel(destFloorNum);
        await saveBuildingFloors(
          activeBuilding.id,
          remainingFloors,
          `Đã chuyển ${floorPendingDelete.rooms.length} phòng sang ${destLabel} và xóa ${floorPendingDelete.label}`
        );
      } else {
        await saveBuildingFloors(
          activeBuilding.id,
          remainingFloors,
          `Đã xóa ${floorPendingDelete.label} khỏi ${activeBuilding.name}`
        );
      }
      setFloorPendingDelete(null);
    } finally {
      setIsDeletingFloor(false);
    }
  };

  const handleAddFloorFeature = async (
    floorNum: number,
    featureType: FloorFeatureType
  ) => {
    if (!activeBuilding || !canManageFloors) return;
    const roomsCount = buildingRooms.filter(
      (r) => Math.max(0, Math.round(Number(r.floor) || 0)) === floorNum
    ).length;
    const floorCfg = buildingFloorConfigs.find((f) => f.floor === floorNum) || {
      floor: floorNum,
      name: getDefaultFloorLabel(floorNum),
    };
    const currentFeatures = getEffectiveFloorFeatures(floorCfg, roomsCount);
    const hasStripHallway = currentFeatures.some(
      (ft) => ft.type === 'hallway' && ft.placement === 'strip'
    );
    const nextPlacement: 'inline' | 'strip' =
      featureType === 'hallway' && !hasStripHallway ? 'strip' : 'inline';
    const maxOrder = Math.max(
      roomsCount,
      ...currentFeatures.map((ft) => ft.sortOrder + 1),
      0
    );
    const newFeature: FloorFeatureBlock = {
      id: createSafeId(featureType === 'hallway' ? 'hall' : 'stair'),
      type: featureType,
      label: featureType === 'hallway' ? 'HÀNH LANG' : 'Thang bộ · Thang máy',
      sortOrder: maxOrder,
      placement: nextPlacement,
    };

    const nextFeatures = [...currentFeatures, newFeature];
    const nextFloors = buildingFloorConfigs.some((f) => f.floor === floorNum)
      ? buildingFloorConfigs.map((f) =>
          f.floor === floorNum ? { ...f, features: nextFeatures } : f
        )
      : [
          ...buildingFloorConfigs,
          { floor: floorNum, name: getDefaultFloorLabel(floorNum), features: nextFeatures },
        ].sort((a, b) => a.floor - b.floor);

    await saveBuildingFloors(
      activeBuilding.id,
      nextFloors,
      featureType === 'hallway'
        ? `Đã thêm Hành lang vào ${floorCfg.name}`
        : `Đã thêm Thang bộ / Thang máy vào ${floorCfg.name}`
    );
  };

  const handleDeleteFloorFeature = (floorNum: number, featureId: string) => {
    if (!activeBuilding || !canManageFloors) return;
    const roomsCount = buildingRooms.filter(
      (r) => Math.max(0, Math.round(Number(r.floor) || 0)) === floorNum
    ).length;
    const floorCfg = buildingFloorConfigs.find((f) => f.floor === floorNum) || {
      floor: floorNum,
      name: getDefaultFloorLabel(floorNum),
    };
    const currentFeatures = getEffectiveFloorFeatures(floorCfg, roomsCount);
    const targetFeature = currentFeatures.find((ft) => ft.id === featureId);
    if (!targetFeature) return;
    const isHallway = targetFeature.type === 'hallway';
    const featureLabel =
      targetFeature.label?.trim() || (isHallway ? 'HÀNH LANG' : 'Thang bộ · Thang máy');

    requestDelete({
      title: `Xóa ${featureLabel}`,
      subtitle: `${floorCfg.name} · ${activeBuilding.name}`,
      description: (
        <>
          Khối tiện ích <strong>{featureLabel}</strong> tại <strong>{floorCfg.name}</strong> sẽ bị xóa khỏi sơ đồ mặt bằng.
        </>
      ),
      confirmText: featureLabel,
      onConfirm: async () => {
        const nextFeatures = currentFeatures.filter((ft) => ft.id !== featureId);
        const nextFloors = buildingFloorConfigs.some((f) => f.floor === floorNum)
          ? buildingFloorConfigs.map((f) =>
              f.floor === floorNum ? { ...f, features: nextFeatures } : f
            )
          : [
              ...buildingFloorConfigs,
              { floor: floorNum, name: getDefaultFloorLabel(floorNum), features: nextFeatures },
            ].sort((a, b) => a.floor - b.floor);

        await saveBuildingFloors(
          activeBuilding.id,
          nextFloors,
          `Đã xóa khối tiện ích khỏi ${floorCfg.name}`
        );
      },
    });
  };

  const handleDragItemPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: 'room' | 'feature',
    itemId: string,
    floor: number,
    featureSnapshot?: FloorFeatureBlock
  ) => {
    if (!isSortMode || !canManageFloors) return;
    if (kind === 'room' && !canEditRoom) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (e.pointerType !== 'mouse' && e.cancelable) {
      e.preventDefault();
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on browsers where pointer capture is unavailable
    }

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const initial: DragState = {
      kind,
      itemId,
      sourceFloor: Math.max(0, Math.round(Number(floor) || 0)),
      featureSnapshot,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
    };
    dragStateRef.current = initial;
    setDragState(initial);

    // Subtle lift-up on touch-and-hold (160ms) so mobile users get immediate drag feedback
    holdTimerRef.current = window.setTimeout(() => {
      const cur = dragStateRef.current;
      if (!cur || cur.itemId !== itemId || cur.kind !== kind || cur.active) return;
      const lifted: DragState = { ...cur, active: true };
      dragStateRef.current = lifted;
      setDragState(lifted);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore vibration errors
        }
      }
    }, 160);
  };

  const handleCopyBuildingPolicy = async () => {
    if (!activeBuilding) return;
    const vacantRooms = buildingRooms.filter((r) => r.status === 'vacant');
    const lines = [
      `THÔNG TIN TÒA NHÀ: ${activeBuilding.name}`,
      `Địa chỉ: ${activeBuilding.address}`,
      `--------------------------------`,
      `• Điện: ${formatVND(activeBuilding.defaultElecPrice)}/kWh`,
      `• Nước: ${formatBuildingWaterDefaultLabel(activeBuilding)}`,
      `• Phí dịch vụ/quản lý: ${formatVND(activeBuilding.defaultServiceFee)}/phòng`,
      `• Gửi xe: ${formatVND(
        activeBuilding.vehicleFee ?? activeBuilding.defaultParkingFee
      )}/xe${
        (activeBuilding.freeVehiclesPerRoom ?? 0) > 0
          ? ` (miễn ${activeBuilding.freeVehiclesPerRoom} xe/phòng)`
          : ''
      }`,
      vacantRooms.length > 0
        ? `• Phòng đang trống (${vacantRooms.length}): ${vacantRooms
            .map((r) => `${r.code} (${formatCompactRent(r.rentPrice)} - ${r.area}m²)`)
            .join(', ')}`
        : `• Tình trạng: Hiện tại hết phòng trống`,
      activeBuilding.operationNote ? `--------------------------------\nTiện ích: ${activeBuilding.operationNote}` : null,
      activeBuilding.houseRules ? `--------------------------------\n${activeBuilding.houseRules}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedPolicy(true);
      showToast(`Đã sao chép bảng phí & quy định ${activeBuilding.name}`);
      setTimeout(() => setCopiedPolicy(false), 2200);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleOpenAddModal = () => {
    setRCode('');
    setRFloor('1');
    setRArea('25');
    setROccupants('1');
    setRVehicleCount('1');
    setRPrice('4.500.000');
    setRBillingDay(String(normalizeBillingDay(activeBuilding?.defaultBillingDay ?? 5)));
    setRDepositManual(false);
    setRDepositAmount('4.500.000');
    setRStatus('vacant');
    setRPaymentStatus('upcoming');
    setRTenantName('');
    setRTenantPhone('');
    setRLicensePlate('');
    setRContractStart('');
    setRContractEnd('');
    setRResidenceExpiry('');
    setRWaterMode('building_default');
    setRCustomWaterPrice('');
    setRDescription('');
    setShowAddRoom(true);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBuilding || !rCode.trim()) return;

    const hasTenant = Boolean(rTenantName.trim());
    const effectiveStatus: RoomStatus = hasTenant && rStatus === 'vacant' ? 'occupied' : rStatus;
    const isOccupiedLike = effectiveStatus === 'occupied' || effectiveStatus === 'expiring';
    const initialMembers =
      hasTenant || isOccupiedLike
        ? hasTenant
          ? [
              {
                id: createSafeId('mem'),
                fullName: rTenantName.trim(),
                phone: rTenantPhone.trim(),
                vehicleType:
                  Number(rVehicleCount) > 0 || rLicensePlate.trim()
                    ? 'Xe máy'
                    : 'Không có xe',
                licensePlate: rLicensePlate.trim().toUpperCase(),
                isRepresentative: true,
              },
            ]
          : []
        : [];

    const occupantsCount =
      initialMembers.length > 0
        ? initialMembers.length
        : isOccupiedLike
          ? Math.max(1, Number(rOccupants) || 1)
          : 0;
    const vehiclesCount =
      initialMembers.length > 0
        ? Number(rVehicleCount) > 0 || rLicensePlate.trim()
          ? 1
          : 0
        : isOccupiedLike
          ? Math.max(0, Number(rVehicleCount) || 0)
          : 0;

    const finalPaymentStatus: RoomPaymentStatus = isOccupiedLike
      ? rPaymentStatus
      : 'upcoming';

    const freeVehicles = Math.max(
      0,
      Math.round(Number(activeBuilding.freeVehiclesPerRoom ?? 0) || 0)
    );
    const vehicleUnitFee = Math.max(
      0,
      Number(activeBuilding.vehicleFee ?? activeBuilding.defaultParkingFee ?? 0) || 0
    );
    const chargeableVehicles = Math.max(0, vehiclesCount - freeVehicles);
    const parsedCustomWaterPrice =
      rWaterMode !== 'building_default' && rCustomWaterPrice.trim() !== ''
        ? parseDotNumberInput(rCustomWaterPrice)
        : undefined;

    const targetFloor =
      rFloor.trim() !== '' && !Number.isNaN(Number(rFloor))
        ? Math.max(0, Math.round(Number(rFloor)))
        : 1;
    const sameFloorRooms = buildingRooms.filter((r) => r.floor === targetFloor);
    const nextSortOrder =
      sameFloorRooms.length > 0
        ? Math.max(
            ...sameFloorRooms.map((r, idx) =>
              typeof r.sortOrder === 'number' ? r.sortOrder : idx
            )
          ) + 1
        : 0;

    const cleanNewRent = parseDotNumberInput(rPrice);
    const cleanNewDeposit = rDepositManual
      ? parseDotNumberInput(rDepositAmount)
      : parseDotNumberInput(rDepositAmount) || cleanNewRent;

    await saveRoom(
      {
        id: createSafeId('rm'),
        ownerId: '',
        buildingId: activeBuilding.id,
        code: rCode.trim(),
        floor: targetFloor,
        sortOrder: nextSortOrder,
        area: Math.max(1, Number(rArea) || 20),
        occupants: occupantsCount,
        vehicleCount: vehiclesCount,
        rentPrice: cleanNewRent,
        billingDay: normalizeBillingDay(Number(rBillingDay)),
        depositAmount: cleanNewDeposit,
        depositManual: rDepositManual,
        status: effectiveStatus,
        tenantName: rTenantName.trim(),
        tenantPhone: rTenantPhone.trim(),
        contractStart: rContractStart.trim(),
        contractEnd: rContractEnd.trim(),
        residenceExpiry: rResidenceExpiry.trim(),
        paymentStatus: finalPaymentStatus,
        members: initialMembers,
        imageUrl: rImageUrl,
        description: rDescription.trim(),
        elecOld: 0,
        elecNew: 0,
        waterOld: 0,
        waterNew: 0,
        waterBillingMode: rWaterMode,
        waterBillingType: rWaterMode,
        customWaterPrice: parsedCustomWaterPrice,
        serviceFee: activeBuilding.defaultServiceFee,
        parkingFee: chargeableVehicles * vehicleUnitFee,
        isPaidThisMonth: finalPaymentStatus === 'paid',
        paidAmount: 0,
        seoEnabled: effectiveStatus === 'vacant',
      },
      true
    );
    setShowAddRoom(false);
  };

  const handleConfirmDeleteRoom = async () => {
    if (!roomPendingDelete) return;
    await deleteRoom(roomPendingDelete.id);
    if (activeRoomModal?.roomId === roomPendingDelete.id) {
      setActiveRoomModal(null);
    }
    setRoomPendingDelete(null);
  };

  const syncedActiveRoom = useMemo(() => {
    if (!activeRoomModal) return null;
    return rooms.find((r) => r.id === activeRoomModal.roomId) || null;
  }, [activeRoomModal, rooms]);

  const draggingRoom = useMemo(() => {
    if (!dragState?.active || dragState.kind !== 'room') return null;
    return buildingRooms.find((r) => r.id === dragState.itemId) || null;
  }, [dragState, buildingRooms]);

  const draggingFeature = useMemo(() => {
    if (!dragState?.active || dragState.kind !== 'feature') return null;
    return dragState.featureSnapshot || null;
  }, [dragState]);

  const renderRoomTile = (room: Room, floor: number, compactMobile = false) => {
    const visual = getFloorPlanTileVisual(room, activeBuilding?.defaultBillingDay);
    const isBeingDragged =
      Boolean(dragState?.active) &&
      dragState?.kind === 'room' &&
      dragState?.itemId === room.id;
    const isDropTarget =
      Boolean(dragState?.active) &&
      dropTarget?.type === 'item' &&
      dropTarget.kind === 'room' &&
      dropTarget.itemId === room.id;
    const dropPosition = isDropTarget ? dropTarget.position : null;
    const isSwapHighlight = isDropTarget && sortDropMode === 'swap';
    const line2Text =
      room.status === 'vacant'
        ? `Trống · ${room.area}m²`
        : room.status === 'maintenance'
          ? `Bảo trì · ${room.area}m²`
          : visual.subText;

    return (
      <div
        key={room.id}
        data-drag-item-id={room.id}
        data-drag-kind="room"
        data-floor={floor}
        role={isSortMode ? undefined : 'button'}
        tabIndex={isSortMode ? -1 : 0}
        onPointerDown={(e) => handleDragItemPointerDown(e, 'room', room.id, floor)}
        onContextMenu={(e) => {
          if (isSortMode) e.preventDefault();
        }}
        onClick={() => {
          if (isSortMode) return;
          setActiveRoomModal({ roomId: room.id, tab: 'edit' });
        }}
        onKeyDown={(e) => {
          if (isSortMode) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setActiveRoomModal({ roomId: room.id, tab: 'edit' });
          }
        }}
        aria-label={
          isSortMode ? `Kéo thả phòng ${room.code}` : `Mở chi tiết phòng ${room.code}`
        }
        className={`relative w-full min-w-0 max-w-full min-h-[50px] sm:min-h-[54px] rounded-lg sm:rounded-xl ${
          compactMobile ? 'px-1 py-1 sm:px-2 sm:py-1.5' : 'px-2 py-1.5'
        } flex flex-col justify-center gap-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3] ${
          visual.cardClass
        } ${
          isSortMode
            ? 'cursor-grab active:cursor-grabbing touch-none select-none ring-1 ring-[#F59E0B]/40'
            : 'overflow-hidden cursor-pointer'
        } ${isBeingDragged ? 'opacity-30 scale-[0.97] border-dashed' : ''} ${
          isSwapHighlight
            ? 'ring-2 ring-[#F59E0B] bg-amber-100/60'
            : isDropTarget
              ? 'ring-2 ring-[#0FA9B3]'
              : ''
        }`}
      >
        {!isSwapHighlight && dropPosition === 'before' && (
          <span
            aria-hidden="true"
            className="absolute -left-1 top-1 bottom-1 w-1 rounded-full bg-[#0FA9B3] z-10 pointer-events-none"
          />
        )}
        {!isSwapHighlight && dropPosition === 'after' && (
          <span
            aria-hidden="true"
            className="absolute -right-1 top-1 bottom-1 w-1 rounded-full bg-[#0FA9B3] z-10 pointer-events-none"
          />
        )}

        {/* Line 1: Room Code + Compact Rent + Status Dot / Grip */}
        <div
          className={`flex items-center justify-between gap-1 min-w-0 ${
            isSortMode ? 'pointer-events-none' : ''
          }`}
        >
          <div className="flex items-center gap-1 min-w-0 overflow-hidden">
            {!isSortMode && (
              <ItemCheckbox
                checked={selectedRoomIds.has(room.id)}
                onToggle={(e) => {
                  e.stopPropagation();
                  setSelectedRoomIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(room.id)) next.delete(room.id);
                    else next.add(room.id);
                    return next;
                  });
                }}
                ariaLabel={`Chọn phòng ${room.code}`}
                className="shrink-0"
              />
            )}
            <div className="flex items-baseline gap-1 min-w-0 overflow-hidden">
              <span
                className={`${
                  compactMobile ? 'text-[10px] sm:text-xs' : 'text-[11px] sm:text-xs'
                } font-extrabold text-[#0F292E] leading-none truncate`}
              >
                {room.code}
              </span>
              <span
                className={`${
                  compactMobile ? 'text-[8.5px] sm:text-[11px]' : 'text-[9.5px] sm:text-[11px]'
                } font-bold text-slate-600 leading-none whitespace-nowrap shrink-0 tabular-nums`}
              >
                {formatCompactRent(room.rentPrice)}
              </span>
            </div>
          </div>
          {isSortMode ? (
            <GripVertical className="w-3 h-3 text-[#F59E0B] shrink-0" />
          ) : (
            <span
              title={visual.statusLabel}
              aria-label={visual.statusLabel}
              className={`${
                compactMobile ? 'w-1.5 h-1.5 sm:w-2 sm:h-2' : 'w-2 h-2'
              } rounded-full shrink-0 ${visual.dotClass}`}
            />
          )}
        </div>

        {/* Line 2: Tenant Name (or Trống · m²) + SEO / Trễ indicator */}
        <div
          className={`flex items-center justify-between gap-1 min-w-0 ${
            isSortMode ? 'pointer-events-none' : ''
          }`}
        >
          <p
            title={`${line2Text} · ${visual.statusLabel}`}
            className={`${
              compactMobile ? 'text-[8.5px] sm:text-[11px]' : 'text-[9.5px] sm:text-[11px]'
            } font-medium truncate leading-tight min-w-0 ${
              room.status === 'vacant' ? 'text-emerald-800/90' : 'text-slate-600'
            }`}
          >
            {line2Text}
          </p>
          {room.status === 'vacant' &&
            !isSortMode &&
            (() => {
              const seoAvail = getRoomSeoAvailability(room);
              if (
                room.renewalConfirmed &&
                seoAvail.daysLeft !== null &&
                seoAvail.daysLeft >= 1 &&
                seoAvail.daysLeft <= 30
              ) {
                return (
                  <span
                    title="Đã xác nhận gia hạn / tái ký hợp đồng (Không đẩy SEO)"
                    className="text-emerald-700 text-[8.5px] sm:text-[9px] font-bold leading-none whitespace-nowrap shrink-0"
                  >
                    Gia hạn
                  </span>
                );
              }
              if (
                room.newTenantDeposited &&
                seoAvail.daysLeft !== null &&
                seoAvail.daysLeft >= 1 &&
                seoAvail.daysLeft <= 30
              ) {
                return (
                  <span
                    title="Khách mới đã đặt cọc giữ chỗ (Không đẩy SEO)"
                    className="text-sky-700 text-[8.5px] sm:text-[9px] font-bold leading-none whitespace-nowrap shrink-0"
                  >
                    Đã cọc
                  </span>
                );
              }
              return (
                <button
                  type="button"
                  disabled={!canEditRoom}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!canEditRoom) return;
                    const currentlyEnabled = room.seoEnabled !== false;
                    const nextEnabled = !currentlyEnabled;
                    const bldName = (
                      buildings.find((b) => b.id === room.buildingId)?.name ||
                      activeBuilding?.name ||
                      ''
                    ).replace('Zin Home — ', '');
                    requestConfirm({
                      title: 'Xác nhận đổi trạng thái Mở cho SEO',
                      subtitle: bldName || undefined,
                      targetName: `Phòng ${room.code}`,
                      tone: nextEnabled ? 'teal' : 'amber',
                      changes: [
                        {
                          label: 'Hiển thị trên Trang thông tin SEO',
                          from: currentlyEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                          to: nextEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                        },
                      ],
                      description: nextEnabled
                        ? 'Phòng sẽ hiển thị công khai cho đội SEO xem, tải ảnh và chia sẻ.'
                        : 'Phòng sẽ tạm ẩn khỏi Trang thông tin SEO cho đến khi được mở lại.',
                      onConfirm: async () => {
                        await quickToggleRoomSeo(room.id, nextEnabled);
                      },
                    });
                  }}
                  title={
                    seoAvail.available && seoAvail.kind === 'expiring_soon'
                      ? `Tự động đẩy SEO (Sắp trống · Còn ${seoAvail.daysLeft} ngày) — bấm để tạm tắt`
                      : room.seoEnabled !== false
                        ? 'Đang mở cho Đội SEO — bấm để tạm tắt'
                        : 'Đang tắt SEO — bấm để mở cho Đội SEO'
                  }
                  className={`px-1 sm:px-1.5 py-[1px] sm:py-0.5 rounded border text-[8.5px] sm:text-[9px] font-bold leading-tight inline-flex items-center gap-0.5 shrink-0 tabular-nums transition-colors disabled:opacity-60 ${
                    room.seoEnabled === false
                      ? 'bg-white border-slate-300 text-slate-500 hover:border-[#0FA9B3] hover:text-[#0B8A93]'
                      : seoAvail.available && seoAvail.kind === 'expiring_soon'
                        ? 'bg-[#F59E0B] border-[#F59E0B] text-white hover:bg-amber-600'
                        : 'bg-[#0FA9B3] border-[#0FA9B3] text-white hover:bg-[#0B8A93]'
                  }`}
                >
                  <Megaphone className="w-2.5 h-2.5 hidden sm:inline shrink-0" />
                  <span>
                    {room.seoEnabled === false
                      ? 'Tắt'
                      : seoAvail.available && seoAvail.kind === 'expiring_soon'
                        ? `SEO·${seoAvail.daysLeft}n`
                        : 'SEO'}
                  </span>
                </button>
              );
            })()}
          {(room.status === 'occupied' || room.status === 'expiring') &&
            !isSortMode &&
            (() => {
              const seoAvail = getRoomSeoAvailability(room);
              if (visual.isOverdue) {
                return (
                  <span
                    title={visual.statusLabel}
                    className="px-1 sm:px-1.5 py-[1px] rounded bg-rose-600 text-white text-[8.5px] sm:text-[9px] font-bold leading-tight whitespace-nowrap shrink-0 tabular-nums"
                  >
                    Trễ
                    {visual.overdueDays && visual.overdueDays > 0 ? (
                      <span className="hidden sm:inline"> {visual.overdueDays}n</span>
                    ) : null}
                  </span>
                );
              }
              if (seoAvail.available && seoAvail.kind === 'expiring_soon') {
                return (
                  <span
                    title={`Tự động đẩy sang Thông tin SEO (Sắp trống · Còn ${seoAvail.daysLeft} ngày)`}
                    className="px-1 sm:px-1.5 py-[1px] rounded bg-[#F59E0B] text-white text-[8.5px] sm:text-[9px] font-bold leading-tight inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Megaphone className="w-2.5 h-2.5 hidden sm:inline shrink-0" />
                    <span>SEO·{seoAvail.daysLeft}n</span>
                  </span>
                );
              }
              if (room.renewalConfirmed) {
                return (
                  <span
                    title="Đã xác nhận gia hạn / tái ký hợp đồng (Không đẩy SEO)"
                    className="text-emerald-700 text-[8.5px] sm:text-[9px] font-bold leading-none whitespace-nowrap shrink-0"
                  >
                    Gia hạn
                  </span>
                );
              }
              if (room.newTenantDeposited) {
                return (
                  <span
                    title="Khách mới đã đặt cọc giữ chỗ (Không đẩy SEO)"
                    className="text-sky-700 text-[8.5px] sm:text-[9px] font-bold leading-none whitespace-nowrap shrink-0"
                  >
                    Đã cọc
                  </span>
                );
              }
              return null;
            })()}
        </div>
      </div>
    );
  };

  const renderInlineFeatureBlock = (
    feature: FloorFeatureBlock,
    floor: number,
    compactSide = false
  ) => {
    const isBeingDragged =
      Boolean(dragState?.active) &&
      dragState?.kind === 'feature' &&
      dragState?.itemId === feature.id;
    const isDropTarget =
      Boolean(dragState?.active) &&
      dropTarget?.type === 'item' &&
      dropTarget.kind === 'feature' &&
      dropTarget.itemId === feature.id;
    const dropPosition = isDropTarget ? dropTarget.position : null;
    const isSwapHighlight = isDropTarget && sortDropMode === 'swap';
    const isHallway = feature.type === 'hallway';
    const featureLabel = feature.label || (isHallway ? 'HÀNH LANG' : 'Thang bộ · Thang máy');

    return (
      <div
        key={feature.id}
        data-drag-item-id={feature.id}
        data-drag-kind="feature"
        data-floor={floor}
        data-feature-placement="inline"
        onPointerDown={(e) =>
          handleDragItemPointerDown(e, 'feature', feature.id, floor, feature)
        }
        onContextMenu={(e) => {
          if (isSortMode) e.preventDefault();
        }}
        onClick={() => {
          if (!isSortMode && canManageFloors) {
            setIsSortMode(true);
            setStatusFilter('all');
            showToast('Đã bật Sắp xếp sơ đồ — kéo thả hoặc bấm × để xóa khối tiện ích');
          }
        }}
        title={featureLabel}
        className={`relative w-full min-w-0 ${
          compactSide
            ? 'flex-1 h-full min-h-[52px] sm:min-h-[58px] rounded-lg px-1 py-1 gap-0.5'
            : 'min-h-[52px] sm:min-h-[58px] rounded-lg sm:rounded-xl px-1.5 py-1.5 gap-0.5'
        } border border-dashed flex flex-col items-center justify-center text-center transition-all ${
          isHallway
            ? 'border-[#0FA9B3]/60 bg-[#E6F7F8]/55'
            : 'border-[#B2E5E8] bg-[#F4FAFB]/95'
        } ${
          isSortMode
            ? 'cursor-grab active:cursor-grabbing touch-none select-none ring-1 ring-[#F59E0B]/45'
            : canManageFloors
              ? 'cursor-pointer hover:border-[#0FA9B3]'
              : ''
        } ${isBeingDragged ? 'opacity-30 scale-[0.97]' : ''} ${
          isSwapHighlight
            ? 'ring-2 ring-[#F59E0B] bg-amber-100/60'
            : isDropTarget
              ? 'ring-2 ring-[#0FA9B3]'
              : ''
        }`}
      >
        {!isSwapHighlight && dropPosition === 'before' && (
          <span
            aria-hidden="true"
            className="absolute -left-1 top-1 bottom-1 w-1 rounded-full bg-[#0FA9B3] z-10 pointer-events-none"
          />
        )}
        {!isSwapHighlight && dropPosition === 'after' && (
          <span
            aria-hidden="true"
            className="absolute -right-1 top-1 bottom-1 w-1 rounded-full bg-[#0FA9B3] z-10 pointer-events-none"
          />
        )}

        {isSortMode && canManageFloors && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              void handleDeleteFloorFeature(floor, feature.id);
            }}
            title="Xóa khối này"
            aria-label={`Xóa ${feature.label || (isHallway ? 'Hành lang' : 'Thang bộ / Thang máy')}`}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-rose-300 text-rose-600 hover:bg-rose-600 hover:text-white flex items-center justify-center shadow-xs z-20 transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        )}

        <div
          className={`w-5 h-5 rounded bg-white border border-[#D9EFF1] flex items-center justify-center shrink-0 ${
            isSortMode ? 'text-[#F59E0B] pointer-events-none' : 'text-[#0FA9B3]'
          }`}
        >
          {isSortMode ? (
            <GripVertical className="w-3 h-3" />
          ) : isHallway ? (
            <ArrowLeftRight className="w-3 h-3" />
          ) : (
            <ArrowUpDown className="w-3 h-3" />
          )}
        </div>
        <span
          className={`${
            compactSide ? 'text-[8px] sm:text-[9.5px]' : 'text-[9px] sm:text-[10px]'
          } font-bold leading-[1.15] break-words w-full ${
            isHallway ? 'text-[#0B8A93] uppercase tracking-wider' : 'text-slate-600'
          } ${isSortMode ? 'pointer-events-none' : ''}`}
        >
          {featureLabel}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-4 max-w-full overflow-x-clip">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
          Sơ đồ phòng
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Mặt cắt sơ đồ kiến trúc từng tầng — theo dõi trạng thái phòng, hành lang, thang máy và chính sách tòa nhà.
        </p>
      </div>

      {/* District Quick Filter + Building Selector Tabs */}
      {buildings.length > 0 && (
        <div className="space-y-2.5 min-w-0 max-w-full">
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            compact
          />

          {buildingsInDistrict.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 min-w-0 max-w-full">
              {buildingsInDistrict.map((bld) => {
                const active = activeBuilding?.id === bld.id;
                const roomCount = rooms.filter((r) => r.buildingId === bld.id).length;
                return (
                  <button
                    key={bld.id}
                    type="button"
                    onClick={() => setSelectedBuildingId(bld.id)}
                    className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                        : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                    }`}
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>{bld.name}</span>
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        active ? 'text-[#E6F7F8]' : 'text-slate-400'
                      }`}
                    >
                      ({roomCount})
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!activeBuilding ? (
        buildings.length > 0 ? (
          <div className="zin-card p-8 text-center space-y-3">
            <MapPin className="w-9 h-9 text-[#0FA9B3] mx-auto" />
            <h2 className="text-base font-bold text-[#0F292E]">
              Chưa có tòa nhà nào tại{' '}
              {selectedDistrict === '__unassigned__' ? 'nhóm khác' : selectedDistrict}
            </h2>
            <p className="text-sm text-slate-500">
              Chọn quận khác hoặc bấm nút bên dưới để xem lại toàn bộ tòa nhà và sơ đồ phòng.
            </p>
            <button
              type="button"
              onClick={() => setSelectedDistrict('all')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
            >
              Xem tất cả quận
            </button>
          </div>
        ) : (
          <div className="zin-card p-10 text-center space-y-3">
            <Building2 className="w-10 h-10 text-[#0FA9B3] mx-auto" />
            <h2 className="text-base font-bold text-[#0F292E]">Chưa có tòa nhà nào</h2>
            <p className="text-sm text-slate-500">
              Hãy thêm tòa nhà ở mục Tòa nhà trước khi tạo sơ đồ phòng và tính tiền hàng tháng.
            </p>
            {onNavigate && canViewBuildings && (
              <button
                type="button"
                onClick={() => onNavigate('buildings')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
              >
                Đi tới quản lý Tòa nhà
              </button>
            )}
          </div>
        )
      ) : (
        <>
          {/* Active Building Toolbar Strip + Sort Layout Toggle */}
          <div className="zin-card max-w-full overflow-hidden px-4 py-3 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[#0F292E] min-w-0">
                <MapPin className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                {getEffectiveBuildingDistrict(activeBuilding) && (
                  <span className="text-xs font-bold text-[#0B8A93] whitespace-nowrap shrink-0">
                    {getEffectiveBuildingDistrict(activeBuilding)} ·
                  </span>
                )}
                <span className="truncate">{activeBuilding.address}</span>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                {buildingRooms.length} phòng · {statusCounts.occupied + statusCounts.expiring} đang ở ·{' '}
                {statusCounts.vacant} trống
              </span>
            </div>

            {(canCreateRoom || (canManageFloors && roomsViewMode === 'tiles')) && (
              <div className="flex items-center gap-2 flex-wrap min-w-0 w-full lg:w-auto lg:justify-end">
                {canCreateRoom && (
                  <button
                    type="button"
                    onClick={handleOpenAddModal}
                    className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Thêm phòng</span>
                  </button>
                )}

                {canManageFloors && roomsViewMode === 'tiles' && (
                  <button
                    type="button"
                    onClick={handleToggleSortMode}
                    aria-pressed={isSortMode}
                    className={`min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      isSortMode
                        ? 'bg-[#F59E0B] border-[#F59E0B] text-white hover:bg-amber-600'
                        : 'bg-[#F4FAFB] border-[#B2E5E8] text-[#0B8A93] hover:bg-[#E6F7F8]'
                    }`}
                  >
                    {isSortMode ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Xong sắp xếp</span>
                      </>
                    ) : (
                      <>
                        <ArrowUpDown className="w-4 h-4 shrink-0" />
                        <span>Sắp xếp sơ đồ</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Sort Mode Controls Banner */}
          {isSortMode && (
            <div className="max-w-full overflow-hidden px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 text-xs sm:text-sm">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <GripVertical className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5 sm:mt-0" />
                <div className="space-y-0.5 min-w-0">
                  <span>
                    <strong>Đang bật Sắp xếp sơ đồ:</strong> Chạm giữ và kéo phòng, thang máy hoặc hành lang để đổi vị trí hoặc chuyển tầng; dùng nút trên từng tầng để thêm/xóa khối tiện ích.
                  </span>
                  {dragState?.active && (draggingRoom || draggingFeature) && (
                    <p className="text-[11px] font-bold text-[#0B8A93]">
                      {draggingRoom
                        ? `Đang kéo phòng ${draggingRoom.code}`
                        : `Đang kéo ${
                            draggingFeature?.label ||
                            (draggingFeature?.type === 'hallway'
                              ? 'Hành lang'
                              : 'Thang bộ · Thang máy')
                          }`}
                      {dropTarget
                        ? ` → thả vào ${
                            buildingFloorConfigs.find((f) => f.floor === dropTarget.floor)
                              ?.name || getDefaultFloorLabel(dropTarget.floor)
                          }`
                        : ' — di chuyển tới vị trí hoặc tầng mong muốn'}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <div
                  role="group"
                  aria-label="Kiểu kéo thả"
                  className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-white border border-amber-300 max-w-full"
                >
                  <button
                    type="button"
                    onClick={() => setSortDropMode('insert')}
                    className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      sortDropMode === 'insert'
                        ? 'bg-[#0FA9B3] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chèn & chuyển tầng
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortDropMode('swap')}
                    className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                      sortDropMode === 'swap'
                        ? 'bg-[#F59E0B] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Hoán đổi 2 ô</span>
                  </button>
                </div>

                {!hasGroundFloor && (
                  <button
                    type="button"
                    onClick={() => void handleQuickAddFloor(0, 'Trệt')}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-semibold whitespace-nowrap"
                  >
                    + Thêm TRỆT
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nextFloor = maxFloorNumber + 1;
                    void handleQuickAddFloor(nextFloor, getDefaultFloorLabel(nextFloor));
                  }}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-semibold whitespace-nowrap"
                >
                  + Thêm Lầu {maxFloorNumber + 1}
                </button>
              </div>
            </div>
          )}

          {/* Status Filter Strip */}
          {!isSortMode && (
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {(
                [
                  { id: 'all', label: `Tất cả (${statusCounts.all})`, dot: 'bg-slate-400' },
                  { id: 'vacant', label: `Trống (${statusCounts.vacant})`, dot: 'bg-emerald-500' },
                  { id: 'occupied', label: `Đang ở (${statusCounts.occupied})`, dot: 'bg-[#0FA9B3]' },
                  { id: 'payment_paid', label: `Đã thu (${statusCounts.payment_paid})`, dot: 'bg-[#0FA9B3]' },
                  { id: 'payment_due', label: `Sắp thu (${statusCounts.payment_due})`, dot: 'bg-[#F59E0B]' },
                  { id: 'payment_overdue', label: `Quá hạn (${statusCounts.payment_overdue})`, dot: 'bg-rose-600' },
                  { id: 'maintenance', label: `Bảo trì (${statusCounts.maintenance})`, dot: 'bg-slate-500' },
                  { id: 'expiring', label: `Sắp trống (${statusCounts.expiring})`, dot: 'bg-[#F59E0B]' },
                ] as const
              ).map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                        : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${f.dot}`} />
                    <span>{f.label}</span>
                  </button>
                );
              })}

              {statusCounts.contract_expiring > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('contract_expiring')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    statusFilter === 'contract_expiring'
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-orange-50 border-orange-300 text-orange-800 hover:bg-orange-100'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>HĐ ≤30n ({statusCounts.contract_expiring})</span>
                </button>
              )}

              {statusCounts.residence_expiring > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('residence_expiring')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    statusFilter === 'residence_expiring'
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <CalendarClock className="w-3 h-3 shrink-0" />
                  <span>Tạm trú ({statusCounts.residence_expiring})</span>
                </button>
              )}
            </div>
          )}

          {/* Main Architectural Floor Plan (Left) + Building Policy Panel (Right) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start min-w-0 max-w-full">
            {/* Left: Toolbar + Building Cross-Section Schematic (Ô) or Excel Grid Table (Lưới) + Color Legend */}
            <div className="xl:col-span-8 space-y-2.5 min-w-0 max-w-full">
              {/* Shared Display Count + Icon-Only View Toggle (Ô / Lưới) + Column Picker */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-3.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <SelectAllToggleButton
                    allSelected={
                      filteredRooms.length > 0 &&
                      filteredRooms.every((r) => selectedRoomIds.has(r.id))
                    }
                    totalCount={filteredRooms.length}
                    selectedCount={filteredRooms.filter((r) => selectedRoomIds.has(r.id)).length}
                    onToggle={() => {
                      const allSel =
                        filteredRooms.length > 0 &&
                        filteredRooms.every((r) => selectedRoomIds.has(r.id));
                      setSelectedRoomIds((prev) => {
                        const next = new Set(prev);
                        if (allSel) filteredRooms.forEach((r) => next.delete(r.id));
                        else filteredRooms.forEach((r) => next.add(r.id));
                        return next;
                      });
                    }}
                  />
                  <span className="hidden sm:inline text-xs font-bold text-[#0F292E] whitespace-nowrap tabular-nums">
                    {filteredRooms.length} phòng
                  </span>
                </div>

                <div className="relative flex items-center gap-1.5 shrink-0">
                  {roomsViewMode === 'grid' && (
                    <div ref={colPickerRef} className="shrink-0">
                      <button
                        type="button"
                        aria-expanded={showColPicker}
                        aria-label="Ẩn hoặc hiện cột bảng sơ đồ phòng"
                        onClick={() => setShowColPicker((prev) => !prev)}
                        className={`h-[40px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          showColPicker || !isAllRoomColsVisible
                            ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                            : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                        }`}
                      >
                        <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                        <span>Ẩn/hiện cột</span>
                        {!isAllRoomColsVisible && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                            {visibleRoomCols.length}/{ALL_ROOM_COL_KEYS.length}
                          </span>
                        )}
                      </button>

                      {showColPicker && (
                        <div
                          role="dialog"
                          aria-label="Chọn cột hiển thị"
                          className="absolute right-0 top-full mt-1.5 z-40 w-[min(310px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-lg p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-bold text-[#0F292E] truncate">
                                Cột hiển thị
                              </span>
                              <span className="text-[11px] font-semibold text-[#0B8A93] tabular-nums shrink-0">
                                ({visibleRoomCols.length}/{ALL_ROOM_COL_KEYS.length})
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

                          {/* One-tap quick presets */}
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => applyVisibleRoomCols(COMPACT_ROOM_COL_KEYS)}
                              className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                                isCompactRoomPresetActive
                                  ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                                  : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                              }`}
                            >
                              Gọn
                            </button>
                            <button
                              type="button"
                              onClick={() => applyVisibleRoomCols(ALL_ROOM_COL_KEYS)}
                              className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                                isAllRoomColsVisible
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
                            <span className="font-semibold text-[#0F292E]">Phòng</span>
                            <span>luôn hiển thị & ghim trái</span>
                          </div>

                          {/* Column checkboxes */}
                          <div className="grid grid-cols-2 gap-1.5">
                            {ROOM_TABLE_COLUMNS.map((col) => {
                              const active = visibleRoomColsSet.has(col.key);
                              return (
                                <button
                                  key={col.key}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => toggleRoomCol(col.key)}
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
                    value={roomsViewMode === 'grid' ? 'table' : 'cards'}
                    onChange={(next) =>
                      handleChangeRoomsViewMode(next === 'table' ? 'grid' : 'tiles')
                    }
                    size="sm"
                    cardsLabel="Chế độ Ô (sơ đồ mặt bằng)"
                    tableLabel="Chế độ Lưới (bảng Excel)"
                    ariaLabel="Chuyển đổi chế độ hiển thị Ô hoặc Lưới"
                  />
                </div>
              </div>

              <BulkSelectionBar
                selectedCount={filteredRooms.filter((r) => selectedRoomIds.has(r.id)).length}
                subtitle="Lưu nhanh đồng bộ phòng lên Cloud hoặc xuất file Excel"
                saving={bulkSavingRooms}
                showSave={canEditRoom}
                showDelete={isAdmin}
                onClear={() => setSelectedRoomIds(new Set())}
                onDeleteSelected={() => setBulkDeleteOpen(true)}
                onQuickSave={async () => {
                  const targets = filteredRooms.filter((r) => selectedRoomIds.has(r.id));
                  if (targets.length === 0 || bulkSavingRooms) return;
                  setBulkSavingRooms(true);
                  try {
                    for (const rm of targets) {
                      await saveRoom(rm, false);
                    }
                    setSelectedRoomIds(new Set());
                    showToast(`Đã lưu nhanh & đồng bộ ${targets.length} phòng lên Cloud.`);
                  } finally {
                    setBulkSavingRooms(false);
                  }
                }}
                onExportExcel={() => {
                  const targets = filteredRooms.filter((r) => selectedRoomIds.has(r.id));
                  if (targets.length === 0) return;
                  const cols: ExcelColumnDef<Room>[] = [
                    { key: 'code', header: 'Phòng', getValue: (r) => r.code, width: 14 },
                    { key: 'area', header: 'Diện tích (m²)', getValue: (r) => r.area || '', width: 14 },
                  ];
                  if (visibleRoomColsSet.has('floor') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'floor',
                      header: 'Tầng',
                      getValue: (r) => {
                        const floorNum = Math.max(0, Math.round(Number(r.floor) || 0));
                        return (
                          buildingFloorConfigs.find((f) => f.floor === floorNum)?.name ||
                          getDefaultFloorLabel(floorNum)
                        );
                      },
                      width: 14,
                    });
                  }
                  if (visibleRoomColsSet.has('status') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'status',
                      header: 'Trạng thái',
                      getValue: (r) =>
                        getFloorPlanTileVisual(r, activeBuilding.defaultBillingDay).statusLabel,
                      width: 16,
                    });
                  }
                  if (visibleRoomColsSet.has('rent') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'rent',
                      header: 'Giá thuê (₫)',
                      getValue: (r) => r.rentPrice,
                      width: 15,
                    });
                  }
                  if (visibleRoomColsSet.has('promo') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'promo',
                      header: 'Giá giảm (₫)',
                      getValue: (r) => (r.promoRentAmount && r.promoRentAmount > 0 ? r.promoRentAmount : ''),
                      width: 15,
                    });
                  }
                  if (visibleRoomColsSet.has('deposit') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'deposit',
                      header: 'Tiền cọc (₫)',
                      getValue: (r) => r.depositAmount || '',
                      width: 15,
                    });
                  }
                  if (visibleRoomColsSet.has('tenant') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'tenant',
                      header: 'Khách thuê',
                      getValue: (r) => (r.status === 'vacant' ? '' : r.tenantName || ''),
                      width: 22,
                    });
                  }
                  if (visibleRoomColsSet.has('occupants') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'occupants',
                      header: 'Số người',
                      getValue: (r) => (r.status === 'vacant' ? 0 : getEffectiveOccupants(r)),
                      width: 10,
                    });
                  }
                  if (visibleRoomColsSet.has('billingDay') || roomsViewMode === 'tiles') {
                    cols.push({
                      key: 'billingDay',
                      header: 'Ngày thu',
                      getValue: (r) => `Ngày ${normalizeBillingDay(r.billingDay ?? activeBuilding.defaultBillingDay ?? 5)}`,
                      width: 12,
                    });
                  }
                  const res = exportToExcelXlsx({
                    rows: targets,
                    columns: cols,
                    sheetName: 'SoDoPhong',
                    filePrefix: `zinhome-so-do-phong-${activeBuilding.name.replace('Zin Home — ', '')}`,
                  });
                  if (res.ok) showToast(`Đã xuất ${res.rowCount} phòng ra file ${res.fileName}`);
                }}
              />

              {roomsViewMode === 'grid' ? (
                <div className="rounded-2xl border border-[#B2E5E8] bg-white overflow-hidden min-w-0 max-w-full">

                  {filteredRooms.length === 0 ? (
                    <div className="p-8 text-center space-y-3">
                      <p className="text-sm text-slate-500">
                        Không có phòng nào phù hợp với bộ lọc hiện tại trong {activeBuilding.name}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('all')}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                      >
                        Xem tất cả phòng
                      </button>
                    </div>
                  ) : (
                    <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
                      <table
                        className={`w-full table-fixed border-collapse text-left text-xs ${roomsTableMinWidthClass}`}
                      >
                        <colgroup>
                          <col className="w-[34px]" />
                          <col className="w-[92px] sm:w-[108px]" />
                          {ROOM_TABLE_COLUMNS.map((col) =>
                            visibleRoomColsSet.has(col.key) ? (
                              <col key={col.key} className={col.colClass} />
                            ) : null
                          )}
                        </colgroup>
                        <thead className="sticky top-0 z-20 bg-[#0F292E] text-white">
                          <tr>
                            <th className="sticky left-0 top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-center">
                              <ItemCheckbox
                                checked={
                                  filteredRooms.length > 0 &&
                                  filteredRooms.every((r) => selectedRoomIds.has(r.id))
                                }
                                onToggle={() => {
                                  const allSel =
                                    filteredRooms.length > 0 &&
                                    filteredRooms.every((r) => selectedRoomIds.has(r.id));
                                  setSelectedRoomIds((prev) => {
                                    const next = new Set(prev);
                                    if (allSel) filteredRooms.forEach((r) => next.delete(r.id));
                                    else filteredRooms.forEach((r) => next.add(r.id));
                                    return next;
                                  });
                                }}
                                ariaLabel="Chọn tất cả phòng"
                              />
                            </th>
                            <th className="sticky left-[34px] top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap">
                              Phòng
                            </th>
                            {ROOM_TABLE_COLUMNS.map((col) =>
                              visibleRoomColsSet.has(col.key) ? (
                                <th
                                  key={col.key}
                                  className={`border-b border-r last:border-r-0 border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap ${col.headerAlignClass}`}
                                >
                                  {col.label}
                                </th>
                              ) : null
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6F2F3]">
                          {filteredRooms.map((room) => {
                            const floorNum = Math.max(0, Math.round(Number(room.floor) || 0));
                            const floorLabel =
                              buildingFloorConfigs.find((f) => f.floor === floorNum)?.name ||
                              getDefaultFloorLabel(floorNum);
                            const visual = getFloorPlanTileVisual(
                              room,
                              activeBuilding.defaultBillingDay
                            );
                            const rentInfo = resolveEffectiveRoomRent(room, currentMonthKey);
                            const promoRawAmount = Math.max(
                              0,
                              Math.round(Number(room.promoRentAmount) || 0)
                            );
                            const hasPromoConfig =
                              promoRawAmount > 0 &&
                              Boolean(
                                (room.promoStartDate || '').trim() ||
                                  (room.promoEndDate || '').trim()
                              );
                            const promoStartShort = formatShortPromoDate(room.promoStartDate);
                            const promoEndShort = formatShortPromoDate(room.promoEndDate);
                            const promoRangeText =
                              promoStartShort && promoEndShort
                                ? `${promoStartShort}–${promoEndShort}`
                                : promoStartShort
                                  ? `Từ ${promoStartShort}`
                                  : promoEndShort
                                    ? `Đến ${promoEndShort}`
                                    : '';
                            const repMember =
                              (room.members || []).find(
                                (m) => m.isRepresentative && m.fullName.trim()
                              ) || (room.members || []).find((m) => m.fullName.trim());
                            const tenantDisplay =
                              room.tenantName.trim() || repMember?.fullName.trim() || '';
                            const tenantPhone =
                              room.tenantPhone.trim() || repMember?.phone.trim() || '';
                            const occupantsCount =
                              room.status === 'vacant' ? 0 : getEffectiveOccupants(room);
                            const vehicleCount =
                              room.status === 'vacant' ? 0 : getEffectiveVehicleCount(room);
                            const billingDayVal = normalizeBillingDay(
                              room.billingDay ?? activeBuilding.defaultBillingDay ?? 5
                            );
                            const depositVal = Math.max(
                              0,
                              Math.round(Number(room.depositAmount) || 0)
                            );

                            const isSelected = selectedRoomIds.has(room.id);
                            return (
                              <tr
                                key={room.id}
                                onClick={() =>
                                  setActiveRoomModal({ roomId: room.id, tab: 'edit' })
                                }
                                className={`group cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-[#E6F7F8]/60'
                                    : 'even:bg-[#F9FCFD] hover:bg-[#EDF8F9]'
                                }`}
                              >
                                <td
                                  className={`sticky left-0 z-10 border-r border-[#D9EFF1] px-1.5 py-2 text-center align-middle ${
                                    isSelected
                                      ? 'bg-[#E6F7F8]'
                                      : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                                  }`}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <ItemCheckbox
                                    checked={isSelected}
                                    onToggle={() =>
                                      setSelectedRoomIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(room.id)) next.delete(room.id);
                                        else next.add(room.id);
                                        return next;
                                      })
                                    }
                                    ariaLabel={`Chọn phòng ${room.code}`}
                                  />
                                </td>
                                <td
                                  className={`sticky left-[34px] z-10 border-r border-[#D9EFF1] px-1.5 py-2 align-middle ${
                                    isSelected
                                      ? 'bg-[#E6F7F8]'
                                      : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                                  }`}
                                >
                                  <div className="flex flex-col min-w-0 leading-tight">
                                    <span className="font-bold text-[#0F292E] truncate tabular-nums">
                                      {room.code}
                                    </span>
                                    {room.area > 0 && (
                                      <span className="text-[10px] text-slate-400 tabular-nums truncate">
                                        {room.area}m²
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {visibleRoomColsSet.has('floor') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-700 font-medium truncate">
                                    {floorLabel}
                                  </td>
                                )}

                                {visibleRoomColsSet.has('status') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle">
                                    <div className="inline-flex items-center gap-1 min-w-0 max-w-full">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${visual.dotClass}`}
                                      />
                                      <span
                                        className={`text-[11px] font-semibold truncate ${visual.statusTextClass}`}
                                      >
                                        {visual.statusLabel}
                                      </span>
                                    </div>
                                  </td>
                                )}

                                {visibleRoomColsSet.has('rent') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-right font-semibold tabular-nums whitespace-nowrap">
                                    <span
                                      className={
                                        rentInfo.isPromoActive
                                          ? 'line-through text-slate-400 font-medium text-[11px]'
                                          : 'text-[#0F292E]'
                                      }
                                    >
                                      {formatVND(room.rentPrice)}
                                    </span>
                                  </td>
                                )}

                                {visibleRoomColsSet.has('promo') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-right tabular-nums">
                                    {hasPromoConfig ? (
                                      <div className="flex flex-col items-end leading-tight min-w-0">
                                        <span
                                          className={`font-bold whitespace-nowrap ${
                                            rentInfo.isPromoActive
                                              ? 'text-[#B45309]'
                                              : 'text-slate-500 font-medium'
                                          }`}
                                        >
                                          {formatVND(promoRawAmount)}
                                        </span>
                                        {promoRangeText && (
                                          <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                            {promoRangeText}
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                )}

                                {visibleRoomColsSet.has('deposit') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-right tabular-nums whitespace-nowrap text-slate-700 font-medium">
                                    {depositVal > 0 ? (
                                      formatVND(depositVal)
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                )}

                                {visibleRoomColsSet.has('tenant') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle">
                                    {room.status === 'vacant' || !tenantDisplay ? (
                                      <span className="text-slate-300">—</span>
                                    ) : (
                                      <div className="flex flex-col leading-tight min-w-0">
                                        <span className="font-semibold text-[#0F292E] truncate">
                                          {tenantDisplay}
                                        </span>
                                        {tenantPhone && (
                                          <span className="text-[10px] text-slate-500 tabular-nums truncate">
                                            {tenantPhone}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                )}

                                {visibleRoomColsSet.has('occupants') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center tabular-nums">
                                    {occupantsCount > 0 ? (
                                      <div className="inline-flex flex-col items-center leading-tight">
                                        <span className="font-semibold text-[#0F292E]">
                                          {occupantsCount}
                                        </span>
                                        {vehicleCount > 0 && (
                                          <span className="text-[10px] text-slate-400">
                                            {vehicleCount} xe
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-300">0</span>
                                    )}
                                  </td>
                                )}

                                {visibleRoomColsSet.has('billingDay') && (
                                  <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center tabular-nums whitespace-nowrap text-slate-700 font-medium">
                                    Ngày {billingDayVal}
                                  </td>
                                )}

                                {visibleRoomColsSet.has('actions') && (
                                  <td
                                    className="px-1.5 py-2 align-middle text-center"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveRoomModal({ roomId: room.id, tab: 'edit' })
                                      }
                                      aria-label={`Mở chi tiết phòng ${room.code}`}
                                      className="h-7 px-2 rounded-lg border border-[#B2E5E8] bg-[#F4FAFB] hover:bg-[#0FA9B3] hover:border-[#0FA9B3] hover:text-white text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                    >
                                      <Edit3 className="w-3 h-3 shrink-0" />
                                      <span>Sửa</span>
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : floorSections.length === 0 ? (
                <div className="zin-card p-8 text-center space-y-3">
                  <p className="text-sm text-slate-500">
                    Không có phòng nào phù hợp với bộ lọc hiện tại trong {activeBuilding.name}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                  >
                    Xem tất cả phòng
                  </button>
                </div>
              ) : (
                <div className="w-full max-w-full rounded-2xl border-2 border-[#0FA9B3]/40 bg-white overflow-hidden">
                  {/* Architectural Roof / Elevation Header */}
                  <div className="bg-[#0F292E] text-white px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0FA9B3] shrink-0" />
                      <span className="text-[11px] sm:text-sm font-bold tracking-wide uppercase truncate">
                        Mặt bằng tầng — {activeBuilding.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] sm:text-[11px] font-semibold text-[#B2E5E8] whitespace-nowrap tabular-nums">
                        <span className="sm:hidden">
                          {floorSections.length}T · {buildingRooms.length}P
                        </span>
                        <span className="hidden sm:inline">
                          {floorSections.length} tầng · {buildingRooms.length} phòng
                        </span>
                      </span>
                      <div
                        role="group"
                        aria-label="Số cột phòng trên điện thoại"
                        className="sm:hidden inline-flex items-center p-0.5 rounded-md bg-white/10 border border-white/15"
                      >
                        <button
                          type="button"
                          aria-pressed={mobileGridCols === 2}
                          onClick={() => handleChangeMobileGridCols(2)}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold leading-none whitespace-nowrap transition-colors ${
                            mobileGridCols === 2
                              ? 'bg-[#0FA9B3] text-white'
                              : 'text-[#D9EFF1] hover:text-white'
                          }`}
                        >
                          2 cột
                        </button>
                        <button
                          type="button"
                          aria-pressed={mobileGridCols === 3}
                          onClick={() => handleChangeMobileGridCols(3)}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold leading-none whitespace-nowrap transition-colors ${
                            mobileGridCols === 3
                              ? 'bg-[#0FA9B3] text-white'
                              : 'text-[#D9EFF1] hover:text-white'
                          }`}
                        >
                          3 cột
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Responsive cross-section fitting cleanly on mobile and desktop */}
                  <div ref={schematicScrollRef} className="w-full max-w-full overflow-x-hidden">
                    <div className="w-full max-w-full divide-y-2 divide-[#D9EFF1]">
                      {floorSections.map(
                        ({ floor, label, rooms: floorRooms, inlineItems, stripFeatures, stats }) => {
                          const isFloorHovered =
                            Boolean(dragState?.active) && dropTarget?.floor === floor;
                          const roomItems = inlineItems.filter(
                            (item): item is Extract<FloorInlineItem, { kind: 'room' }> =>
                              item.kind === 'room'
                          );
                          const sideFeatures = inlineItems.filter(
                            (item): item is Extract<FloorInlineItem, { kind: 'feature' }> =>
                              item.kind === 'feature'
                          );
                          const isCompact3Col = !isSortMode && mobileGridCols === 3;
                          const renderStripCorridors = () =>
                            stripFeatures.map((stripFt) => {
                              const isStripDragged =
                                Boolean(dragState?.active) &&
                                dragState?.kind === 'feature' &&
                                dragState?.itemId === stripFt.id;
                              const isStripSwapTarget =
                                Boolean(dragState?.active) &&
                                dropTarget?.type === 'item' &&
                                dropTarget.kind === 'feature' &&
                                dropTarget.itemId === stripFt.id;

                              return (
                                <div
                                  key={stripFt.id}
                                  data-drag-item-id={stripFt.id}
                                  data-drag-kind="feature"
                                  data-floor={floor}
                                  data-feature-placement="strip"
                                  onPointerDown={(e) =>
                                    handleDragItemPointerDown(
                                      e,
                                      'feature',
                                      stripFt.id,
                                      floor,
                                      stripFt
                                    )
                                  }
                                  onContextMenu={(e) => {
                                    if (isSortMode) e.preventDefault();
                                  }}
                                  onClick={() => {
                                    if (!isSortMode && canManageFloors) {
                                      setIsSortMode(true);
                                      setStatusFilter('all');
                                      showToast(
                                        'Đã bật Sắp xếp sơ đồ — kéo thả hoặc bấm × để xóa Hành lang'
                                      );
                                    }
                                  }}
                                  className={`relative h-[18px] sm:h-5 rounded border border-dashed px-1.5 sm:px-2.5 flex items-center justify-between text-[8px] sm:text-[9px] font-bold tracking-[0.1em] sm:tracking-[0.16em] min-w-0 overflow-hidden transition-all ${
                                    isSortMode
                                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B8A93] cursor-grab active:cursor-grabbing touch-none select-none'
                                      : 'bg-[#F4FAFB] border-[#B2E5E8] text-[#0B8A93]/85 select-none'
                                  } ${isStripDragged ? 'opacity-30' : ''} ${
                                    isStripSwapTarget ? 'ring-2 ring-[#F59E0B] bg-amber-100/70' : ''
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1 pointer-events-none shrink-0">
                                    {isSortMode && (
                                      <GripVertical className="w-2.5 h-2.5 text-[#F59E0B]" />
                                    )}
                                    <span aria-hidden="true">•••</span>
                                  </span>
                                  <span className="pointer-events-none uppercase truncate px-1">
                                    {stripFt.label || 'HÀNH LANG'}
                                  </span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span aria-hidden="true" className="pointer-events-none">
                                      •••
                                    </span>
                                    {isSortMode && canManageFloors && (
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleDeleteFloorFeature(floor, stripFt.id);
                                        }}
                                        title="Xóa hành lang"
                                        aria-label="Xóa hành lang"
                                        className="w-3.5 h-3.5 rounded bg-white border border-rose-300 text-rose-600 hover:bg-rose-600 hover:text-white inline-flex items-center justify-center transition-colors"
                                      >
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            });

                          return (
                            <div
                              key={floor}
                              data-floor-drop={floor}
                              className={`flex items-stretch min-w-0 max-w-full transition-colors ${
                                isFloorHovered
                                  ? 'bg-[#E6F7F8] ring-2 ring-inset ring-[#0FA9B3]'
                                  : 'bg-white'
                              }`}
                            >
                              {/* Left Column: Compact Floor Label (~76px) + Safe Delete Floor button */}
                              <div
                                className={`${
                                  isCompact3Col ? 'w-[70px] sm:w-[96px] px-0.5 sm:px-2' : 'w-[76px] sm:w-[96px] px-1 sm:px-2'
                                } shrink-0 border-r border-[#D9EFF1] py-1.5 sm:py-2 flex flex-col items-center justify-center text-center gap-0.5 transition-colors ${
                                  isFloorHovered
                                    ? 'bg-[#0FA9B3] text-white'
                                    : floor === 0
                                      ? 'bg-amber-50/70'
                                      : 'bg-[#F4FAFB]'
                                }`}
                              >
                                <span
                                  title={label}
                                  className={`text-[11px] sm:text-xs font-extrabold uppercase tracking-tight leading-tight truncate w-full ${
                                    isFloorHovered
                                      ? 'text-white'
                                      : floor === 0
                                        ? 'text-amber-800'
                                        : 'text-[#0F292E]'
                                  }`}
                                >
                                  {label}
                                </span>
                                <span
                                  className={`text-[9.5px] sm:text-[10px] font-semibold tabular-nums leading-tight whitespace-nowrap ${
                                    isFloorHovered ? 'text-[#E6F7F8]' : 'text-slate-500'
                                  }`}
                                >
                                  {stats.vacant > 0 ? (
                                    <>
                                      <span>{stats.total}p</span>
                                      <span aria-hidden="true"> · </span>
                                      <span
                                        className={
                                          isFloorHovered ? 'text-white' : 'text-emerald-700'
                                        }
                                      >
                                        {stats.vacant} trống
                                      </span>
                                    </>
                                  ) : (
                                    `${stats.total} phòng`
                                  )}
                                </span>

                                {canManageFloors && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenDeleteFloorModal(floor, label);
                                    }}
                                    title={`Xóa ${label}`}
                                    className={`mt-0.5 px-1 sm:px-1.5 py-[2px] rounded border text-[8.5px] sm:text-[9.5px] font-semibold leading-none inline-flex items-center justify-center gap-0.5 whitespace-nowrap transition-colors ${
                                      isFloorHovered
                                        ? 'border-white/50 bg-white/15 text-white hover:bg-white/25'
                                        : 'border-rose-200 bg-white/90 text-rose-600 hover:bg-rose-50 hover:border-rose-300'
                                    }`}
                                  >
                                    <Trash2 className="w-2.5 h-2.5 shrink-0" />
                                    <span>Xóa tầng</span>
                                  </button>
                                )}
                              </div>

                              {/* Middle + Right: Single-row layout in normal view; full sortable grid in sort mode */}
                              {isSortMode ? (
                                <div className="flex-1 p-1.5 sm:p-2 flex flex-col justify-between gap-1.5 min-w-0">
                                  {floorRooms.length === 0 && inlineItems.length <= 1 ? (
                                    <div className="flex items-stretch gap-1.5 min-w-0">
                                      <div
                                        className={`flex-1 min-w-0 min-h-[52px] sm:min-h-[58px] rounded-lg border-2 border-dashed flex items-center justify-center text-[11px] font-semibold px-2 py-1.5 text-center ${
                                          isFloorHovered
                                            ? 'border-[#0FA9B3] bg-white text-[#0B8A93]'
                                            : 'border-[#D9EFF1] bg-[#F4FAFB]/60 text-slate-400'
                                        }`}
                                      >
                                        Kéo thả phòng vào {label}
                                      </div>
                                      {inlineItems.length > 0 && (
                                        <div className="w-[72px] sm:w-[92px] shrink-0 min-w-0">
                                          {inlineItems.map((item) =>
                                            item.kind === 'room'
                                              ? renderRoomTile(item.room, floor)
                                              : renderInlineFeatureBlock(item.feature, floor, true)
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(155px,1fr))] sm:gap-2 min-w-0">
                                      {inlineItems.map((item) =>
                                        item.kind === 'room'
                                          ? renderRoomTile(item.room, floor)
                                          : renderInlineFeatureBlock(item.feature, floor)
                                      )}
                                    </div>
                                  )}

                                  {renderStripCorridors()}

                                  {canManageFloors && (
                                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleAddFloorFeature(floor, 'stairs_elevator')
                                        }
                                        className="px-2 py-0.5 rounded-md border border-[#B2E5E8] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
                                      >
                                        <Plus className="w-2.5 h-2.5" />
                                        <span>Thang bộ/máy</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleAddFloorFeature(floor, 'hallway')}
                                        className="px-2 py-0.5 rounded-md border border-[#B2E5E8] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
                                      >
                                        <Plus className="w-2.5 h-2.5" />
                                        <span>Hành lang</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div
                                  className={`flex-1 flex items-stretch ${
                                    isCompact3Col ? 'gap-1 p-1 sm:gap-2 sm:p-2' : 'gap-1.5 p-1.5 sm:gap-2 sm:p-2'
                                  } min-w-0 max-w-full overflow-hidden`}
                                >
                                  {/* Middle Column: Auto-wrapping multi-column room grid + optional thin corridor strip */}
                                  <div className="flex-1 flex flex-col justify-center gap-1 min-w-0 max-w-full">
                                    {roomItems.length === 0 ? (
                                      <div className="flex-1 min-h-[50px] sm:min-h-[54px] rounded-lg border border-dashed border-[#D9EFF1] bg-[#F4FAFB]/60 flex items-center justify-center text-[10.5px] sm:text-xs font-medium text-slate-400 px-2 py-1 text-center">
                                        Trống — chưa có phòng
                                      </div>
                                    ) : (
                                      <div
                                        className={`grid ${
                                          isCompact3Col ? 'grid-cols-3 gap-1' : 'grid-cols-2 gap-1.5'
                                        } sm:grid-cols-[repeat(auto-fill,minmax(155px,1fr))] sm:gap-2 min-w-0 max-w-full`}
                                      >
                                        {roomItems.map((item) =>
                                          renderRoomTile(item.room, floor, isCompact3Col)
                                        )}
                                      </div>
                                    )}

                                    {renderStripCorridors()}
                                  </div>

                                  {/* Right Column: Slim Stairs / Elevator / Inline Hallway strip */}
                                  {sideFeatures.length > 0 && (
                                    <div
                                      className={`${
                                        isCompact3Col ? 'w-[58px] sm:w-[84px]' : 'w-[68px] sm:w-[84px]'
                                      } shrink-0 flex flex-col items-stretch justify-center gap-1 min-w-0`}
                                    >
                                      {sideFeatures.map((item) =>
                                        renderInlineFeatureBlock(item.feature, floor, true)
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        }
                      )}

                      {/* Basement Footer Band: HẦM XE */}
                      <div className="bg-[#0F292E] text-white px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="w-7 h-7 rounded-lg bg-[#0FA9B3]/20 text-[#0FA9B3] flex items-center justify-center shrink-0">
                            <Bike className="w-4 h-4" />
                          </div>
                          <span className="text-xs sm:text-sm font-extrabold tracking-[0.18em] uppercase">
                            HẦM XE
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-xs text-[#D9EFF1] tabular-nums">
                          <span>{buildingStats.totalVehicles} xe đang gửi</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {(activeBuilding.freeVehiclesPerRoom ?? 0) > 0
                              ? `Miễn ${activeBuilding.freeVehiclesPerRoom} xe/phòng · `
                              : ''}
                            {formatVND(
                              activeBuilding.vehicleFee ?? activeBuilding.defaultParkingFee
                            )}
                            /xe
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Color Legend Strip directly underneath the architectural floor plan */}
              <div className="zin-card px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                <span className="font-bold text-[#0F292E]">Ký hiệu màu sắc:</span>
                <div className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md bg-emerald-50 border-2 border-emerald-500 shrink-0" />
                  <span className="font-semibold text-slate-700">Còn trống</span>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md bg-amber-50 border-2 border-[#F59E0B] shrink-0" />
                  <span className="font-semibold text-slate-700">Sắp trống / Sắp tới kỳ thu</span>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md bg-[#E6F7F8] border-2 border-[#0FA9B3] shrink-0" />
                  <span className="font-semibold text-slate-700">Đang ở / Đã thu</span>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md bg-rose-50 border-2 border-rose-500 shrink-0" />
                  <span className="font-semibold text-slate-700">Quá hạn thu tiền</span>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md bg-slate-100 border-2 border-slate-300 shrink-0" />
                  <span className="font-semibold text-slate-700">Đang bảo trì</span>
                </div>
              </div>
            </div>

            {/* Right / Bottom Panel: Building Service Fees, Utilities & House Rules */}
            <aside className="xl:col-span-4 min-w-0 max-w-full overflow-hidden zin-card p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E8F4F5]">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#0F292E] leading-snug">
                    Phí dịch vụ & Quy định tòa nhà
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {activeBuilding.name}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyBuildingPolicy}
                    title="Sao chép nhanh thông tin & phí dịch vụ cho Sale/Khách"
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    {copiedPolicy ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedPolicy ? 'Đã chép' : 'Copy'}</span>
                  </button>
                  {canViewBuildings && (
                    <button
                      type="button"
                      onClick={() => setBuildingConfigTab('info')}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                    >
                      Sửa
                    </button>
                  )}
                </div>
              </div>

              {/* Service Fees Summary Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-[#0B8A93] flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  <span>Bảng phí dịch vụ chuẩn</span>
                </h3>
                <div className="rounded-xl border border-[#D9EFF1] divide-y divide-[#E8F4F5] bg-[#F4FAFB]/50 text-xs sm:text-[13px]">
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-600">Giá điện</span>
                    <span className="font-bold text-[#0F292E] tabular-nums">
                      {formatVND(activeBuilding.defaultElecPrice)} / kWh
                    </span>
                  </div>
                  <div className="px-3 py-2 flex items-start justify-between gap-2">
                    <span className="text-slate-600 shrink-0">Giá nước mặc định</span>
                    <div className="text-right tabular-nums">
                      <p className="font-bold text-[#0F292E]">
                        {formatBuildingWaterDefaultLabel(activeBuilding)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatVND(activeBuilding.defaultWaterPrice)}/m³ · Khoán{' '}
                        {formatVND(activeBuilding.waterPerPersonPrice)}/ng
                      </p>
                    </div>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-600">Phí quản lý / sinh hoạt</span>
                    <span className="font-bold text-[#0F292E] tabular-nums">
                      {formatVND(activeBuilding.defaultServiceFee)} / phòng
                    </span>
                  </div>
                  <div className="px-3 py-2 flex items-start justify-between gap-2">
                    <span className="text-slate-600 shrink-0">Phí gửi xe</span>
                    <div className="text-right tabular-nums">
                      <p className="font-bold text-[#0F292E]">
                        {formatVND(
                          activeBuilding.vehicleFee ?? activeBuilding.defaultParkingFee
                        )}{' '}
                        / xe
                      </p>
                      {(activeBuilding.freeVehiclesPerRoom ?? 0) > 0 && (
                        <p className="text-[11px] text-[#0B8A93] font-semibold">
                          Miễn phí {activeBuilding.freeVehiclesPerRoom} xe/phòng
                        </p>
                      )}
                    </div>
                  </div>
                  {buildingStats.maxRent > 0 && (
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">Khung giá thuê phòng</span>
                      <span className="font-bold text-[#0FA9B3] tabular-nums">
                        {buildingStats.minRent === buildingStats.maxRent
                          ? formatVND(buildingStats.minRent)
                          : `${formatCompactRent(buildingStats.minRent)} – ${formatCompactRent(
                              buildingStats.maxRent
                            )}`}
                      </span>
                    </div>
                  )}
                  {buildingStats.maxDeposit > 0 && (
                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">Tiền cọc hiện hành</span>
                      <span className="font-bold text-[#0F292E] tabular-nums">
                        {buildingStats.minDeposit === buildingStats.maxDeposit
                          ? formatVND(buildingStats.minDeposit)
                          : `${formatCompactRent(buildingStats.minDeposit)} – ${formatCompactRent(
                              buildingStats.maxDeposit
                            )}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Deposit & House Rules */}
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-[#0B8A93] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Quy định & Nội quy tòa nhà</span>
                </h3>
                <div className="rounded-xl border border-[#D9EFF1] bg-white p-3 max-h-56 overflow-y-auto text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                  {activeBuilding.houseRules?.trim() ||
                    'Chưa có nội quy tòa nhà. Bấm "Sửa" để cập nhật quy định cọc & nội quy.'}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      {/* Floating Drag Ghost Preview */}
      {dragState?.active && draggingRoom && (() => {
        const ghostVisual = getFloorPlanTileVisual(draggingRoom, activeBuilding?.defaultBillingDay);
        return (
          <div
            aria-hidden="true"
            style={{
              left: dragState.currentX - dragState.offsetX,
              top: dragState.currentY - dragState.offsetY,
              width: dragState.width,
              minHeight: dragState.height,
            }}
            className={`fixed z-50 pointer-events-none rounded-lg sm:rounded-xl px-2 py-1.5 flex flex-col justify-center gap-1 shadow-2xl scale-[1.04] opacity-95 ${ghostVisual.cardClass}`}
          >
            <div className="flex items-center justify-between gap-1 min-w-0">
              <div className="flex items-baseline gap-1 min-w-0 overflow-hidden">
                <span className="text-xs font-extrabold text-[#0F292E] leading-none truncate">
                  {draggingRoom.code}
                </span>
                <span className="text-[10px] font-bold text-slate-600 leading-none whitespace-nowrap shrink-0 tabular-nums">
                  {formatCompactRent(draggingRoom.rentPrice)}
                </span>
              </div>
              <GripVertical className="w-3 h-3 text-[#F59E0B] shrink-0" />
            </div>
            <p className="text-[10px] font-medium text-slate-600 truncate leading-tight">
              {draggingRoom.status === 'vacant'
                ? `Trống · ${draggingRoom.area}m²`
                : draggingRoom.status === 'maintenance'
                  ? `Bảo trì · ${draggingRoom.area}m²`
                  : ghostVisual.subText}
            </p>
          </div>
        );
      })()}

      {dragState?.active && draggingFeature && (
        <div
          aria-hidden="true"
          style={{
            left: dragState.currentX - dragState.offsetX,
            top: dragState.currentY - dragState.offsetY,
            width: dragState.width,
            minHeight: dragState.height,
          }}
          className="fixed z-50 pointer-events-none rounded-xl border-2 border-[#0FA9B3] bg-[#E6F7F8] px-2.5 py-2 flex flex-col items-center justify-center gap-1 shadow-2xl scale-[1.03] opacity-95 text-center"
        >
          <GripVertical className="w-4 h-4 text-[#F59E0B]" />
          <span className="text-[11px] font-bold text-[#0F292E]">
            {draggingFeature.label ||
              (draggingFeature.type === 'hallway' ? 'HÀNH LANG' : 'Thang bộ · Thang máy')}
          </span>
        </div>
      )}

      {/* Add Room Modal */}
      {showAddRoom && canCreateRoom && activeBuilding && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0F292E]">Thêm phòng mới</h2>
                <p className="text-xs text-slate-500">{activeBuilding.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRoom(false)}
                aria-label="Đóng biểu mẫu thêm phòng"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-4">
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-3 sm:gap-3 items-start min-w-0">
                {/* 1. Số phòng * — Trạng thái phòng */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Số phòng *
                  </label>
                  <input
                    type="text"
                    required
                    value={rCode}
                    onChange={(e) => setRCode(e.target.value)}
                    placeholder="Ví dụ: P.402"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Trạng thái phòng
                  </label>
                  <select
                    value={rStatus}
                    onChange={(e) => setRStatus(e.target.value as RoomStatus)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(Object.keys(ROOM_STATUS_META) as RoomStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {ROOM_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Tầng — Tiền cọc hiện tại (VNĐ) */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Tầng
                  </label>
                  <select
                    value={rFloor}
                    onChange={(e) => setRFloor(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(() => {
                      const floorMap = new Map(
                        buildingFloorConfigs.map((cfg) => [cfg.floor, cfg.name])
                      );
                      if (!floorMap.has(0)) {
                        floorMap.set(0, 'Trệt');
                      }
                      const currentNum =
                        rFloor.trim() !== '' && !Number.isNaN(Number(rFloor))
                          ? Math.max(0, Math.round(Number(rFloor)))
                          : 1;
                      if (!floorMap.has(currentNum)) {
                        floorMap.set(currentNum, getDefaultFloorLabel(currentNum));
                      }
                      return Array.from(floorMap.entries())
                        .sort((a, b) => a[0] - b[0])
                        .map(([num, name]) => (
                          <option key={num} value={String(num)}>
                            {name} (Tầng {num})
                          </option>
                        ));
                    })()}
                  </select>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-1 min-w-0">
                    <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight">
                      Tiền cọc hiện tại (VNĐ)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRDepositManual(false);
                        setRDepositAmount(rPrice);
                      }}
                      className="text-[10px] font-bold text-[#0B8A93] hover:underline whitespace-nowrap shrink-0"
                    >
                      = 1 tháng
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={rDepositAmount}
                    onChange={(e) => {
                      setRDepositManual(true);
                      setRDepositAmount(formatDotNumberInput(e.target.value));
                    }}
                    placeholder="VD: 4.500.000"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 3. Diện tích (m²) — Giá thuê (VNĐ/tháng) */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Diện tích (m²)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={rArea}
                    onChange={(e) => setRArea(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Giá thuê (VNĐ/tháng)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={rPrice}
                    onChange={(e) => {
                      const formatted = formatDotNumberInput(e.target.value);
                      setRPrice(formatted);
                      if (!rDepositManual) {
                        setRDepositAmount(formatted);
                      }
                    }}
                    placeholder="VD: 4.500.000"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 4. Ngày thu tiền (1–31) — Cách tính nước */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Ngày thu tiền (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={rBillingDay}
                    onChange={(e) => setRBillingDay(e.target.value)}
                    placeholder="VD: 5, 10, 15"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Cách tính nước
                  </label>
                  <select
                    value={rWaterMode}
                    onChange={(e) => setRWaterMode(e.target.value as RoomWaterBillingMode)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="meter">Theo khối (m³)</option>
                    <option value="per_person">Khoán theo người</option>
                    <option value="fixed_monthly">Khoán cố định / tháng</option>
                    <option value="building_default">
                      Theo mặc định tòa nhà ({formatBuildingWaterDefaultLabel(activeBuilding)})
                    </option>
                  </select>
                </div>

                {rWaterMode !== 'building_default' && (
                  <div className="col-span-2 min-w-0 max-w-full p-3 rounded-xl bg-[#F4FAFB] border border-[#B2E5E8]">
                    <label className="block text-xs font-semibold text-[#0B8A93] mb-1">
                      {rWaterMode === 'fixed_monthly'
                        ? 'Mức nước khoán (VNĐ/tháng)'
                        : rWaterMode === 'meter'
                          ? 'Đơn giá nước riêng (đ/m³)'
                          : 'Đơn giá khoán riêng (đ/người/tháng)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={rWaterMode === 'meter' ? 1000 : 10000}
                      value={rCustomWaterPrice}
                      onChange={(e) => setRCustomWaterPrice(e.target.value)}
                      placeholder={`Trống = dùng giá tòa nhà (${formatVND(
                        rWaterMode === 'meter'
                          ? activeBuilding?.defaultWaterPrice ?? 22000
                          : rWaterMode === 'per_person'
                            ? activeBuilding?.waterPerPersonPrice ?? 100000
                            : activeBuilding?.waterPerRoomPrice ?? 150000
                      )})`}
                      className="w-full min-w-0 max-w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#B2E5E8] bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                )}

                {/* 5. Người thuê đại diện — SĐT người đại diện */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Người thuê đại diện
                  </label>
                  <input
                    type="text"
                    value={rTenantName}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setRTenantName(nextVal);
                      if (nextVal.trim() && rStatus === 'vacant') {
                        setRStatus('occupied');
                      } else if (!nextVal.trim() && rStatus === 'occupied') {
                        setRStatus('vacant');
                      }
                    }}
                    placeholder="Nguyễn Văn A"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    SĐT người đại diện
                  </label>
                  <input
                    type="tel"
                    value={rTenantPhone}
                    onChange={(e) => setRTenantPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 6. Ngày bắt đầu hợp đồng — Ngày kết thúc hợp đồng */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Ngày bắt đầu hợp đồng
                  </label>
                  <input
                    type="date"
                    lang="vi"
                    value={rContractStart}
                    onChange={(e) => setRContractStart(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Ngày kết thúc hợp đồng
                  </label>
                  <input
                    type="date"
                    lang="vi"
                    value={rContractEnd}
                    onChange={(e) => setRContractEnd(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 7. Hết hạn tạm trú — Biển số xe đại diện */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Hết hạn tạm trú
                  </label>
                  <input
                    type="date"
                    lang="vi"
                    value={rResidenceExpiry}
                    onChange={(e) => setRResidenceExpiry(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Biển số xe đại diện
                  </label>
                  <input
                    type="text"
                    value={rLicensePlate}
                    onChange={(e) => setRLicensePlate(e.target.value)}
                    placeholder="59B1-123.45"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm uppercase focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 8. Số người ở — Số lượng xe */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Số người ở
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={rOccupants}
                    onChange={(e) => setROccupants(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Số lượng xe
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={rVehicleCount}
                    onChange={(e) => setRVehicleCount(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 9. Trạng thái thu tiền — Ảnh đại diện phòng */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Trạng thái thu tiền
                  </label>
                  <select
                    value={rPaymentStatus}
                    onChange={(e) => setRPaymentStatus(e.target.value as RoomPaymentStatus)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(Object.keys(ROOM_PAYMENT_META) as RoomPaymentStatus[]).map((ps) => (
                      <option key={ps} value={ps}>
                        {ROOM_PAYMENT_META[ps].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Ảnh đại diện phòng
                  </label>
                  <select
                    value={rImageUrl}
                    onChange={(e) => setRImageUrl(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {ROOM_PRESET_IMAGES.map((img) => (
                      <option key={img.url} value={img.url}>
                        {img.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 10. Mô tả phòng */}
                <div className="col-span-2 min-w-0 max-w-full">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mô tả phòng
                  </label>
                  <textarea
                    rows={2}
                    value={rDescription}
                    onChange={(e) => setRDescription(e.target.value)}
                    placeholder="Ban công thoáng, đầy đủ nội thất..."
                    className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddRoom(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                >
                  Thêm phòng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Room Confirmation Dialog */}
      <ConfirmDeleteModal
        open={Boolean(roomPendingDelete && canDeleteRoom)}
        title={roomPendingDelete ? `Xóa phòng ${roomPendingDelete.code}` : 'Xóa phòng'}
        subtitle={activeBuilding?.name}
        description={
          roomPendingDelete ? (
            <>
              Phòng <strong>{roomPendingDelete.code}</strong> cùng dữ liệu thành viên, chỉ số điện nước và tài sản gắn với phòng này sẽ bị xóa khỏi danh sách.
            </>
          ) : null
        }
        confirmText={roomPendingDelete?.code.trim() || 'XOA PHONG'}
        onClose={() => setRoomPendingDelete(null)}
        onConfirm={handleConfirmDeleteRoom}
      />

      {/* Room Detail, Members, Billing & Edit Modal */}
      {syncedActiveRoom && activeBuilding && (
        <RoomActionModal
          room={syncedActiveRoom}
          building={
            buildings.find((b) => b.id === syncedActiveRoom.buildingId) || activeBuilding
          }
          initialTab={activeRoomModal?.tab || 'edit'}
          onClose={() => setActiveRoomModal(null)}
        />
      )}

      {/* Add / Manage Floors Modal */}
      {showAddFloorModal && canManageFloors && activeBuilding && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#0F292E]">Thêm & Quản lý tầng</h2>
                  <p className="text-xs text-slate-500 truncate">{activeBuilding.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddFloorModal(false)}
                aria-label="Đóng hộp thoại thêm tầng"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAddFloor} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên tầng mới *
                  </label>
                  <input
                    type="text"
                    required
                    value={floorNameInput}
                    onChange={(e) => handleFloorNameChange(e.target.value)}
                    placeholder="VD: Trệt, Lầu 1, Lầu 2, Lầu 3..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Thứ tự (0 = Trệt)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={floorNumberInput}
                    onChange={(e) => setFloorNumberInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-slate-500">
                  Chọn nhanh tên tầng:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { floor: 0, name: 'Trệt' },
                    { floor: 1, name: 'Lầu 1' },
                    { floor: 2, name: 'Lầu 2' },
                    { floor: 3, name: 'Lầu 3' },
                    { floor: 4, name: 'Lầu 4' },
                    { floor: 5, name: 'Lầu 5' },
                    { floor: maxFloorNumber + 1, name: 'Sân thượng' },
                  ].map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => {
                        setFloorNameInput(preset.name);
                        setFloorNumberInput(String(preset.floor));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold transition-colors"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  Các tầng hiện có ({buildingFloorConfigs.length} tầng)
                </span>
                <div className="rounded-xl border border-[#D9EFF1] divide-y divide-[#E8F4F5] max-h-48 overflow-y-auto">
                  {[...buildingFloorConfigs]
                    .sort((a, b) => b.floor - a.floor)
                    .map((cfg) => {
                      const countOnFloor = buildingRooms.filter(
                        (r) => Math.max(0, Math.round(Number(r.floor) || 0)) === cfg.floor
                      ).length;
                      return (
                        <div
                          key={cfg.floor}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-[#0F292E] truncate">{cfg.name}</span>
                            <span className="text-slate-400 tabular-nums">
                              (Tầng {cfg.floor})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-semibold text-slate-600 tabular-nums">
                              {countOnFloor} phòng
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setShowAddFloorModal(false);
                                handleOpenDeleteFloorModal(cfg.floor, cfg.name);
                              }}
                              title={`Xóa ${cfg.name}`}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddFloorModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Lưu tầng</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Delete Floor Modal */}
      {floorPendingDelete && canManageFloors && activeBuilding && (() => {
        const remainingFloors = buildingFloorConfigs
          .filter((f) => f.floor !== floorPendingDelete.floor)
          .sort((a, b) => b.floor - a.floor);
        const hasRoomsOnFloor = floorPendingDelete.rooms.length > 0;
        const canMoveAndDelete = remainingFloors.length > 0;

        return (
          <ConfirmDeleteModal
            open
            title={`Xóa ${floorPendingDelete.label}`}
            subtitle={activeBuilding.name}
            confirmText={floorPendingDelete.label.trim() || `Tầng ${floorPendingDelete.floor}`}
            confirmDisabled={isDeletingFloor}
            hideConfirmInput={!canMoveAndDelete}
            description={
              !canMoveAndDelete ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                  <strong>Không thể xóa tầng duy nhất:</strong> Tòa nhà phải có ít nhất 1 tầng.
                  {hasRoomsOnFloor
                    ? ` Tầng này hiện còn ${floorPendingDelete.rooms.length} phòng.`
                    : ''}{' '}
                  Hãy bấm <strong>Thêm tầng mới</strong> để tạo tầng khác trước khi xóa{' '}
                  <strong>{floorPendingDelete.label}</strong>.
                </div>
              ) : !hasRoomsOnFloor ? (
                <>
                  Tầng <strong>{floorPendingDelete.label}</strong> hiện chưa có phòng nào và sẽ bị xóa khỏi sơ đồ tòa nhà trên Cloud Firestore.
                </>
              ) : undefined
            }
            extraContent={
              canMoveAndDelete && hasRoomsOnFloor ? (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2 leading-relaxed">
                    <p>
                      <strong>{floorPendingDelete.label}</strong> hiện đang có{' '}
                      <strong className="tabular-nums">
                        {floorPendingDelete.rooms.length} phòng
                      </strong>
                      . Vui lòng chọn tầng đích để chuyển toàn bộ các phòng sang trước khi xóa tầng:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {floorPendingDelete.rooms.map((rm) => (
                        <span
                          key={rm.id}
                          className="px-2 py-0.5 rounded-md bg-white border border-amber-300 font-bold text-[#0F292E]"
                        >
                          {rm.code}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Chuyển toàn bộ {floorPendingDelete.rooms.length} phòng sang tầng *
                    </label>
                    <select
                      value={deleteTargetFloor}
                      onChange={(e) => setDeleteTargetFloor(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium focus:outline-none focus:border-[#0FA9B3]"
                    >
                      {remainingFloors.map((cfg) => (
                        <option key={cfg.floor} value={String(cfg.floor)}>
                          {cfg.name} (Tầng {cfg.floor})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : undefined
            }
            primaryAction={
              !canMoveAndDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    setFloorPendingDelete(null);
                    handleOpenAddFloorModal();
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm tầng mới</span>
                </button>
              ) : undefined
            }
            onClose={() => setFloorPendingDelete(null)}
            onConfirm={handleConfirmDeleteFloor}
          />
        );
      })()}

      {/* Building Pricing & Profile Modal */}
      {buildingConfigTab && activeBuilding && (
        <BuildingDetailModal
          building={activeBuilding}
          roomCount={buildingRooms.length}
          vacantCount={statusCounts.vacant}
          initialTab={buildingConfigTab}
          onClose={() => setBuildingConfigTab(null)}
        />
      )}

      {/* Bulk Delete Confirm Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && isAdmin}
        title="Xác nhận xóa phòng đã chọn"
        entityLabel="phòng"
        items={filteredRooms
          .filter((r) => selectedRoomIds.has(r.id))
          .map((r) => ({
            id: r.id,
            label: r.code,
            sublabel: `${activeBuilding?.name.replace('Zin Home — ', '') || 'Zin Home'}${
              r.status !== 'vacant' && r.tenantName ? ` · ${r.tenantName}` : ' · Phòng trống'
            }`,
          }))}
        note="Xóa phòng sẽ đồng thời xóa toàn bộ hóa đơn, hồ sơ tạm trú, tài sản và lịch sử gắn với các phòng này."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const targets = filteredRooms.filter((r) => selectedRoomIds.has(r.id));
          if (targets.length === 0) return;
          const res = await deleteRoomsBatch(targets.map((r) => r.id));
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa các phòng đã chọn.');
          }
          setSelectedRoomIds(new Set());
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}
