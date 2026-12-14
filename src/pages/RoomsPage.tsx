import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Building2,
  CalendarClock,
  Check,
  Copy,
  Edit3,
  LayoutGrid,
  List,
  MapPin,
  Phone,
  Plus,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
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
  getEffectiveBuildingDistrict,
  getEffectiveOccupants,
  getEffectiveVehicleCount,
  getResidenceWarning,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
  normalizeBillingDay,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { RoomActionModal, RoomModalTab } from '../components/RoomActionModal';
import { RoomsExcelTable } from '../components/RoomsExcelTable';
import { BuildingDetailModal } from '../components/BuildingDetailModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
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
type RoomViewMode = 'cards' | 'rows';

interface RoomsPageProps {
  onNavigate?: (tab: NavTab) => void;
  initialRoomId?: string | null;
  initialRoomModalTab?: RoomModalTab | null;
  initialBuildingId?: string | null;
  initialViewMode?: RoomViewMode | null;
  onConsumeInitial?: () => void;
}

export function RoomsPage({
  onNavigate,
  initialRoomId,
  initialRoomModalTab,
  initialBuildingId,
  initialViewMode,
  onConsumeInitial,
}: RoomsPageProps) {
  const {
    buildings,
    rooms,
    activePermissions,
    saveRoom,
    deleteRoom,
    updateRoomPaymentStatus,
    showToast,
  } = useStore();

  const canViewBuildings = activePermissions.buildings.view;
  const canCreateRoom = activePermissions.rooms.create;
  const canEditRoom = activePermissions.rooms.edit;
  const canDeleteRoom = activePermissions.rooms.delete;
  const canUpdatePayment = activePermissions.rooms.updatePayment;

  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().roomsDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().roomsBuilding || buildings[0]?.id || ''
  );
  const [statusFilter, setStatusFilter] = useState<RoomFilterOption>(
    () => (loadPersistedNavState().roomsStatus as RoomFilterOption) || 'all'
  );
  const [viewMode, setViewMode] = useState<RoomViewMode>(
    () => loadPersistedNavState().roomsView || 'cards'
  );
  const [billingMonth, setBillingMonth] = useState<string>(
    () => loadPersistedNavState().roomsMonth
  );

  const [activeRoomModal, setActiveRoomModal] = useState<{
    roomId: string;
    tab: RoomModalTab;
  } | null>(null);
  const [roomPendingDelete, setRoomPendingDelete] = useState<Room | null>(null);
  const [copiedPhoneRoomId, setCopiedPhoneRoomId] = useState<string | null>(null);
  const [showBuildingConfig, setShowBuildingConfig] = useState(false);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  // Keep selected building valid when buildings list or district filter changes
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
      roomsView: viewMode,
      roomsStatus: statusFilter,
      roomsMonth: billingMonth,
    });
  }, [selectedDistrict, selectedBuildingId, viewMode, statusFilter, billingMonth]);

  useEffect(() => {
    if (
      !initialRoomId &&
      !initialRoomModalTab &&
      !initialBuildingId &&
      !initialViewMode
    ) {
      return;
    }

    if (initialViewMode) {
      handleChangeViewMode(initialViewMode);
    }

    if (initialRoomId) {
      const targetRoom = rooms.find((r) => r.id === initialRoomId);
      if (targetRoom) {
        setSelectedDistrict('all');
        setSelectedBuildingId(targetRoom.buildingId);
        setStatusFilter('all');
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
  }, [
    initialRoomId,
    initialRoomModalTab,
    initialBuildingId,
    initialViewMode,
    rooms,
    buildings,
    onConsumeInitial,
  ]);

  const handleChangeViewMode = (mode: RoomViewMode) => {
    setViewMode(mode);
    updatePersistedNavState({ roomsView: mode });
  };

  // Add Room modal state
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [rCode, setRCode] = useState('');
  const [rFloor, setRFloor] = useState('1');
  const [rArea, setRArea] = useState('25');
  const [rOccupants, setROccupants] = useState('1');
  const [rVehicleCount, setRVehicleCount] = useState('1');
  const [rPrice, setRPrice] = useState('4500000');
  const [rBillingDay, setRBillingDay] = useState('5');
  const [rDepositAmount, setRDepositAmount] = useState('');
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
      .sort((a, b) =>
        a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' })
      );
  }, [rooms, activeBuilding]);

  const filteredRooms = useMemo(() => {
    if (statusFilter === 'all') return buildingRooms;
    if (statusFilter === 'payment_paid') {
      return buildingRooms.filter((r) => getRoomBillingDueInfo(r)?.state === 'paid');
    }
    if (statusFilter === 'payment_due') {
      return buildingRooms.filter((r) => {
        const due = getRoomBillingDueInfo(r);
        return due?.state === 'due_soon' || due?.state === 'upcoming';
      });
    }
    if (statusFilter === 'payment_overdue') {
      return buildingRooms.filter((r) => getRoomBillingDueInfo(r)?.state === 'overdue');
    }
    if (statusFilter === 'contract_expiring') {
      return buildingRooms.filter((r) => Boolean(getContractExpiryInfo(r)?.isWarning));
    }
    if (statusFilter === 'residence_expiring') {
      return buildingRooms.filter((r) => Boolean(getResidenceWarning(r)));
    }
    return buildingRooms.filter((r) => r.status === statusFilter);
  }, [buildingRooms, statusFilter]);

  const statusCounts = useMemo(() => {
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
      const due = getRoomBillingDueInfo(r);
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
  }, [buildingRooms]);

  const handleOpenAddModal = () => {
    setRCode('');
    setRFloor('1');
    setRArea('25');
    setROccupants('1');
    setRVehicleCount('1');
    setRPrice('4500000');
    setRBillingDay('5');
    setRDepositAmount('');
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

    const isOccupiedLike = rStatus === 'occupied' || rStatus === 'expiring';
    const hasTenant = Boolean(rTenantName.trim());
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
        ? Math.max(0, Number(rCustomWaterPrice) || 0)
        : undefined;

    await saveRoom(
      {
        id: createSafeId('rm'),
        ownerId: '',
        buildingId: activeBuilding.id,
        code: rCode.trim(),
        floor: Math.max(0, Number(rFloor) || 1),
        area: Math.max(1, Number(rArea) || 20),
        occupants: occupantsCount,
        vehicleCount: vehiclesCount,
        rentPrice: Math.max(0, Number(rPrice) || 0),
        billingDay: normalizeBillingDay(Number(rBillingDay)),
        depositAmount: Math.max(0, Number(rDepositAmount) || 0),
        status: rStatus,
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
      },
      true
    );
    setShowAddRoom(false);
  };

  const handleCopyPhone = async (e: React.MouseEvent, room: Room) => {
    e.stopPropagation();
    if (!room.tenantPhone) return;
    try {
      await navigator.clipboard.writeText(room.tenantPhone);
      setCopiedPhoneRoomId(room.id);
      showToast(`Đã sao chép SĐT phòng ${room.code}: ${room.tenantPhone}`);
      setTimeout(() => {
        setCopiedPhoneRoomId((prev) => (prev === room.id ? null : prev));
      }, 2000);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleCyclePayment = async (e: React.MouseEvent, room: Room) => {
    e.stopPropagation();
    const currentStatus = getRoomPaymentStatus(room);
    const nextStatus = ROOM_PAYMENT_META[currentStatus].next;
    await updateRoomPaymentStatus(room.id, nextStatus);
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

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Sơ đồ phòng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tình trạng phòng, thành viên, biển số xe, hạn hợp đồng và đổi nhanh trạng thái thu tiền 1 chạm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canViewBuildings && (activeBuilding || onNavigate) && (
            <button
              type="button"
              onClick={() => {
                if (activeBuilding) {
                  setShowBuildingConfig(true);
                } else if (onNavigate) {
                  onNavigate('buildings');
                }
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-4 h-4 text-[#0FA9B3]" />
              <span>Giá & Hồ sơ tòa nhà</span>
            </button>
          )}
          {activeBuilding && canCreateRoom && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm phòng</span>
            </button>
          )}
        </div>
      </div>

      {/* District Quick Filter + Building Selector Tabs */}
      {buildings.length > 0 && (
        <div className="space-y-2.5">
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            compact
          />

          {buildingsInDistrict.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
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
              Chưa có tòa nhà nào tại {selectedDistrict === '__unassigned__' ? 'nhóm khác' : selectedDistrict}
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
          {/* Active Building Info Strip + View Switcher */}
          <div className="zin-card px-4 py-3 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[#0F292E] min-w-0">
                <MapPin className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                {getEffectiveBuildingDistrict(activeBuilding) && (
                  <span className="px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-bold whitespace-nowrap shrink-0">
                    {getEffectiveBuildingDistrict(activeBuilding)}
                  </span>
                )}
                <span className="truncate">{activeBuilding.address}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span>Điện {formatVND(activeBuilding.defaultElecPrice)}/kWh</span>
                <span aria-hidden="true">·</span>
                <span>Nước {formatBuildingWaterDefaultLabel(activeBuilding)}</span>
                <span aria-hidden="true">·</span>
                <span>Sinh hoạt {formatVND(activeBuilding.defaultServiceFee)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Xe {formatVND(activeBuilding.vehicleFee ?? activeBuilding.defaultParkingFee)}/chiếc
                  {(activeBuilding.freeVehiclesPerRoom ?? 0) > 0
                    ? ` (miễn ${activeBuilding.freeVehiclesPerRoom} xe/phòng)`
                    : ''}
                </span>
              </div>
            </div>

            {/* View Switcher: Dạng ô vs Dạng dòng */}
            <div
              role="group"
              aria-label="Chế độ hiển thị danh sách phòng"
              className="inline-flex items-center p-1 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] self-start lg:self-auto shrink-0"
            >
              <button
                type="button"
                onClick={() => handleChangeViewMode('cards')}
                aria-pressed={viewMode === 'cards'}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'cards'
                    ? 'bg-[#0FA9B3] text-white'
                    : 'text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Dạng ô</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('rows')}
                aria-pressed={viewMode === 'rows'}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'rows'
                    ? 'bg-[#0FA9B3] text-white'
                    : 'text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Dạng dòng</span>
              </button>
            </div>
          </div>

          {/* Single-Row Consolidated Status Filter & Color Legend Bar */}
          <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto pb-1">
            {(
              [
                { id: 'all', label: `Tất cả (${statusCounts.all})`, dot: 'bg-slate-400' },
                { id: 'vacant', label: `Trống (${statusCounts.vacant})`, dot: 'bg-emerald-500' },
                { id: 'occupied', label: `Đang ở (${statusCounts.occupied})`, dot: 'bg-sky-600' },
                { id: 'payment_paid', label: `Đã thu (${statusCounts.payment_paid})`, dot: 'bg-emerald-600' },
                { id: 'payment_due', label: `Sắp tới kỳ (${statusCounts.payment_due})`, dot: 'bg-amber-500' },
                { id: 'payment_overdue', label: `Quá hạn / Nợ (${statusCounts.payment_overdue})`, dot: 'bg-rose-600' },
                { id: 'maintenance', label: `Bảo trì (${statusCounts.maintenance})`, dot: 'bg-rose-500' },
                { id: 'expiring', label: `Sắp hết hạn (${statusCounts.expiring})`, dot: 'bg-orange-500' },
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

          {/* Room List / Grid */}
          {filteredRooms.length === 0 ? (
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
          ) : viewMode === 'cards' ? (
            /* DẠNG Ô (LƯỚI THẺ CHI TIẾT) */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredRooms.map((room) => {
                const statusMeta = ROOM_STATUS_META[room.status];
                const contractInfo = getContractExpiryInfo(room);
                const resWarning = getResidenceWarning(room);
                const dueInfo = getRoomBillingDueInfo(room);
                const occupants = getEffectiveOccupants(room);
                const vehicles = getEffectiveVehicleCount(room);
                const paymentStatus = getRoomPaymentStatus(room);
                const paymentMeta = ROOM_PAYMENT_META[paymentStatus];
                const isOccupiedLike =
                  room.status === 'occupied' || room.status === 'expiring';
                const hasContractWarning = Boolean(contractInfo?.isWarning);
                const isBillingOverdue = dueInfo?.state === 'overdue';
                const isBillingDueSoon = dueInfo?.state === 'due_soon';

                const cardSurfaceClass =
                  isBillingOverdue || contractInfo?.isOverdue
                    ? 'border-2 border-rose-500 bg-rose-50/90 hover:bg-rose-50'
                    : isBillingDueSoon || hasContractWarning
                      ? 'border-2 border-amber-500 bg-amber-50/90 hover:bg-amber-50'
                      : `border ${statusMeta.cardBorder} ${statusMeta.cardBg}`;

                return (
                  <div
                    key={room.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveRoomModal({ roomId: room.id, tab: 'edit' })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveRoomModal({ roomId: room.id, tab: 'edit' });
                      }
                    }}
                    className={`rounded-[14px] p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3] ${cardSurfaceClass}`}
                  >
                    {/* Top Row: Code + Area + Status */}
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-lg font-bold text-[#0F292E] leading-tight">
                              {room.code}
                            </span>
                            <span className="text-xs font-medium text-slate-600 tabular-nums">
                              · {room.area} m²
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[#0FA9B3] tabular-nums mt-0.5">
                            {formatVND(room.rentPrice)}/tháng
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`text-xs font-semibold inline-flex items-center gap-1.5 ${statusMeta.textColor} whitespace-nowrap`}
                          >
                            <span className={`w-2 h-2 rounded-full ${statusMeta.indicatorColor}`} />
                            {statusMeta.label}
                          </span>
                        </div>
                      </div>

                      {/* Billing Due Soon / Overdue Alert Banner */}
                      {(isBillingDueSoon || isBillingOverdue) && dueInfo && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                            isBillingOverdue
                              ? 'bg-rose-600 border-rose-700 text-white'
                              : 'bg-amber-500 border-amber-600 text-white'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{dueInfo.label}</span>
                        </div>
                      )}

                      {/* Contract <= 30 days alert banner */}
                      {hasContractWarning && contractInfo && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                            contractInfo.isOverdue
                              ? 'bg-rose-600 border-rose-700 text-white'
                              : 'bg-orange-500 border-orange-600 text-white'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{contractInfo.label}</span>
                        </div>
                      )}

                      {/* Temporary residence expiry warning if any */}
                      {resWarning && (
                        <div
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                            resWarning.isExpired
                              ? 'bg-rose-100 border-rose-300 text-rose-800'
                              : 'bg-amber-100 border-amber-300 text-amber-900'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{resWarning.label}</span>
                        </div>
                      )}

                      {/* Tenant & Phone */}
                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0F292E] truncate">
                            {room.tenantName || 'Chưa có khách thuê'}
                          </p>
                          <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                            Tầng {room.floor}
                          </span>
                        </div>

                        {room.tenantPhone ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-700 tabular-nums truncate">
                              {room.tenantPhone}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={`tel:${room.tenantPhone.replace(/\s+/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`Gọi ${room.tenantPhone}`}
                                aria-label={`Gọi ${room.tenantName || room.code}`}
                                className="min-h-[32px] min-w-[32px] px-2 rounded-lg bg-white border border-[#D9EFF1] hover:border-[#0FA9B3] text-[#0FA9B3] inline-flex items-center justify-center transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={(e) => handleCopyPhone(e, room)}
                                title="Sao chép SĐT"
                                aria-label={`Sao chép số điện thoại phòng ${room.code}`}
                                className="min-h-[32px] min-w-[32px] px-2 rounded-lg bg-white border border-[#D9EFF1] hover:border-[#B2E5E8] text-slate-600 inline-flex items-center justify-center transition-colors"
                              >
                                {copiedPhoneRoomId === room.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#0FA9B3]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400">Chưa có SĐT liên hệ</p>
                        )}
                      </div>

                      {/* Occupants, Vehicles, Billing Day & Contract Countdown */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700 pt-1 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {occupants} người
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Bike className="w-3.5 h-3.5 text-slate-400" />
                          {vehicles} xe
                        </span>
                        {dueInfo && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            Thu ngày {dueInfo.effectiveDay}
                          </span>
                        )}
                        {contractInfo && !hasContractWarning && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                            HĐ: {contractInfo.shortLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Footer: 1-tap 3-color Payment Button + Edit/Delete */}
                    <div className="pt-2.5 border-t border-black/10 flex items-center justify-between gap-2">
                      {isOccupiedLike || room.isPaidThisMonth ? (
                        canUpdatePayment ? (
                          <button
                            type="button"
                            onClick={(e) => handleCyclePayment(e, room)}
                            title="Bấm để chuyển nhanh: Sắp tới kỳ thu → Đã thu → Nợ / Chưa thu"
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${paymentMeta.btnClass}`}
                          >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${paymentMeta.dotClass}`} />
                            <span>{paymentMeta.label}</span>
                          </button>
                        ) : (
                          <span
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${paymentMeta.btnClass}`}
                          >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${paymentMeta.dotClass}`} />
                            <span>{paymentMeta.label}</span>
                          </span>
                        )
                      ) : (
                        <span className="text-xs font-medium text-slate-500">
                          {room.status === 'maintenance' ? 'Đang sửa chữa' : 'Sẵn sàng cho thuê'}
                        </span>
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveRoomModal({ roomId: room.id, tab: 'edit' });
                          }}
                          title={canEditRoom ? 'Chi tiết & Sửa phòng' : 'Xem chi tiết phòng'}
                          aria-label={canEditRoom ? `Sửa phòng ${room.code}` : `Xem phòng ${room.code}`}
                          className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-white/90 border border-slate-200 hover:bg-white text-slate-700 inline-flex items-center justify-center transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {canDeleteRoom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRoomPendingDelete(room);
                            }}
                            title="Xóa phòng"
                            aria-label={`Xóa phòng ${room.code}`}
                            className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-white/90 border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-500 inline-flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* DẠNG DÒNG (BẢNG NHẬP LIỆU NHANH KIỂU EXCEL) */
            <RoomsExcelTable
              rooms={filteredRooms}
              building={activeBuilding}
              billingMonth={billingMonth}
              onChangeBillingMonth={setBillingMonth}
              onOpenRoomDetail={(roomId) =>
                setActiveRoomModal({ roomId, tab: 'edit' })
              }
            />
          )}
        </>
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

            <form onSubmit={handleCreateRoom} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã phòng *
                  </label>
                  <input
                    type="text"
                    required
                    value={rCode}
                    onChange={(e) => setRCode(e.target.value)}
                    placeholder="Ví dụ: P.402"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái ban đầu
                  </label>
                  <select
                    value={rStatus}
                    onChange={(e) => setRStatus(e.target.value as RoomStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(Object.keys(ROOM_STATUS_META) as RoomStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {ROOM_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tầng</label>
                  <input
                    type="number"
                    min={0}
                    value={rFloor}
                    onChange={(e) => setRFloor(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Diện tích (m²)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={rArea}
                    onChange={(e) => setRArea(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giá thuê (VNĐ/tháng)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={rPrice}
                    onChange={(e) => setRPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày thu tiền định kỳ hàng tháng (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={rBillingDay}
                    onChange={(e) => setRBillingDay(e.target.value)}
                    placeholder="VD: 5, 10, 15"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tiền cọc (VNĐ, nếu có)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    value={rDepositAmount}
                    onChange={(e) => setRDepositAmount(e.target.value)}
                    placeholder="VD: 4500000"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái thu tiền
                  </label>
                  <select
                    value={rPaymentStatus}
                    onChange={(e) => setRPaymentStatus(e.target.value as RoomPaymentStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(Object.keys(ROOM_PAYMENT_META) as RoomPaymentStatus[]).map((ps) => (
                      <option key={ps} value={ps}>
                        {ROOM_PAYMENT_META[ps].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số người ở
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={rOccupants}
                    onChange={(e) => setROccupants(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số lượng xe
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={rVehicleCount}
                    onChange={(e) => setRVehicleCount(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Khách đại diện (nếu có)
                  </label>
                  <input
                    type="text"
                    value={rTenantName}
                    onChange={(e) => setRTenantName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SĐT khách
                  </label>
                  <input
                    type="tel"
                    value={rTenantPhone}
                    onChange={(e) => setRTenantPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày bắt đầu HĐ
                  </label>
                  <input
                    type="date"
                    value={rContractStart}
                    onChange={(e) => setRContractStart(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày kết thúc HĐ
                  </label>
                  <input
                    type="date"
                    value={rContractEnd}
                    onChange={(e) => setRContractEnd(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Biển số xe đại diện
                  </label>
                  <input
                    type="text"
                    value={rLicensePlate}
                    onChange={(e) => setRLicensePlate(e.target.value)}
                    placeholder="59B1-123.45"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm uppercase focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hạn tạm trú (nếu có)
                  </label>
                  <input
                    type="date"
                    value={rResidenceExpiry}
                    onChange={(e) => setRResidenceExpiry(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="col-span-2 p-3 rounded-xl bg-slate-50 border border-[#D9EFF1] space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cách tính nước của phòng
                    </label>
                    <select
                      value={rWaterMode}
                      onChange={(e) => setRWaterMode(e.target.value as RoomWaterBillingMode)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                    >
                      <option value="building_default">
                        Theo mặc định tòa nhà ({formatBuildingWaterDefaultLabel(activeBuilding)})
                      </option>
                      <option value="meter">Theo đồng hồ (m³)</option>
                      <option value="per_person">Khoán theo người (đ/người/tháng)</option>
                      <option value="fixed_monthly">Khoán cố định / tháng (đ/tháng)</option>
                    </select>
                  </div>
                  {rWaterMode !== 'building_default' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {rWaterMode === 'meter'
                          ? 'Đơn giá nước riêng (đ/m³)'
                          : rWaterMode === 'per_person'
                            ? 'Đơn giá khoán riêng (đ/người/tháng)'
                            : 'Mức khoán cố định riêng (đ/tháng)'}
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
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                  )}
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ảnh đại diện phòng
                  </label>
                  <select
                    value={rImageUrl}
                    onChange={(e) => setRImageUrl(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {ROOM_PRESET_IMAGES.map((img) => (
                      <option key={img.url} value={img.url}>
                        {img.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mô tả phòng
                  </label>
                  <textarea
                    rows={2}
                    value={rDescription}
                    onChange={(e) => setRDescription(e.target.value)}
                    placeholder="Ban công thoáng, đầy đủ nội thất..."
                    className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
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
      {roomPendingDelete && canDeleteRoom && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-[#D9EFF1] shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-[#0F292E]">
                Xóa phòng {roomPendingDelete.code}?
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Phòng {roomPendingDelete.code} cùng dữ liệu thành viên, chỉ số điện nước và tài sản gắn với phòng này sẽ bị xóa khỏi danh sách.
              </p>
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRoomPendingDelete(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700 hover:bg-[#F4FAFB]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteRoom}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}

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

      {/* Building Pricing & Profile Modal */}
      {showBuildingConfig && activeBuilding && (
        <BuildingDetailModal
          building={activeBuilding}
          roomCount={buildingRooms.length}
          vacantCount={statusCounts.vacant}
          initialTab="info"
          onClose={() => setShowBuildingConfig(false)}
        />
      )}
    </div>
  );
}
