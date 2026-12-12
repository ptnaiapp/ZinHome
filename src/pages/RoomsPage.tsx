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
  createSafeId,
  formatVND,
  getContractExpiryInfo,
  getEffectiveOccupants,
  getEffectiveVehicleCount,
  getResidenceWarning,
  getRoomPaymentStatus,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { RoomActionModal, RoomModalTab } from '../components/RoomActionModal';

type RoomFilterOption = 'all' | RoomStatus | 'contract_expiring' | 'residence_expiring';
type RoomViewMode = 'cards' | 'rows';

interface RoomsPageProps {
  onNavigate?: (tab: NavTab) => void;
}

export function RoomsPage({ onNavigate }: RoomsPageProps) {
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

  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    buildings[0]?.id || ''
  );
  const [statusFilter, setStatusFilter] = useState<RoomFilterOption>('all');
  const [viewMode, setViewMode] = useState<RoomViewMode>(() => {
    try {
      return localStorage.getItem('zinhome_room_view_v2') === 'rows' ? 'rows' : 'cards';
    } catch {
      return 'cards';
    }
  });

  const [activeRoomModal, setActiveRoomModal] = useState<{
    roomId: string;
    tab: RoomModalTab;
  } | null>(null);
  const [roomPendingDelete, setRoomPendingDelete] = useState<Room | null>(null);
  const [copiedPhoneRoomId, setCopiedPhoneRoomId] = useState<string | null>(null);

  // Keep selected building valid if buildings list changes
  useEffect(() => {
    if (buildings.length > 0 && !buildings.some((b) => b.id === selectedBuildingId)) {
      setSelectedBuildingId(buildings[0].id);
    }
  }, [buildings, selectedBuildingId]);

  const handleChangeViewMode = (mode: RoomViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('zinhome_room_view_v2', mode);
    } catch {
      // Ignore storage error
    }
  };

  // Add Room modal state
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [rCode, setRCode] = useState('');
  const [rFloor, setRFloor] = useState('1');
  const [rArea, setRArea] = useState('25');
  const [rOccupants, setROccupants] = useState('1');
  const [rVehicleCount, setRVehicleCount] = useState('1');
  const [rPrice, setRPrice] = useState('4500000');
  const [rStatus, setRStatus] = useState<RoomStatus>('vacant');
  const [rPaymentStatus, setRPaymentStatus] = useState<RoomPaymentStatus>('upcoming');
  const [rTenantName, setRTenantName] = useState('');
  const [rTenantPhone, setRTenantPhone] = useState('');
  const [rLicensePlate, setRLicensePlate] = useState('');
  const [rContractStart, setRContractStart] = useState('');
  const [rContractEnd, setRContractEnd] = useState('');
  const [rResidenceExpiry, setRResidenceExpiry] = useState('');
  const [rImageUrl, setRImageUrl] = useState(ROOM_PRESET_IMAGES[0].url);
  const [rDescription, setRDescription] = useState('');

  const activeBuilding = useMemo(() => {
    return buildings.find((b) => b.id === selectedBuildingId) || buildings[0] || null;
  }, [buildings, selectedBuildingId]);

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
      contract_expiring: 0,
      residence_expiring: 0,
    };
    buildingRooms.forEach((r) => {
      counts[r.status] += 1;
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
    setRStatus('vacant');
    setRPaymentStatus('upcoming');
    setRTenantName('');
    setRTenantPhone('');
    setRLicensePlate('');
    setRContractStart('');
    setRContractEnd('');
    setRResidenceExpiry('');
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
        serviceFee: activeBuilding.defaultServiceFee,
        parkingFee:
          vehiclesCount > 0
            ? vehiclesCount * activeBuilding.defaultParkingFee
            : 0,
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
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
            Sơ đồ phòng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tình trạng phòng, thành viên, biển số xe, hạn hợp đồng và đổi nhanh trạng thái thu tiền 1 chạm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigate && canViewBuildings && (
            <button
              type="button"
              onClick={() => onNavigate('buildings')}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-4 h-4 text-[#0D9488]" />
              <span>Giá & Hồ sơ tòa nhà</span>
            </button>
          )}
          {activeBuilding && canCreateRoom && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm phòng</span>
            </button>
          )}
        </div>
      </div>

      {/* Building Selector Tabs */}
      {buildings.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {buildings.map((bld) => {
            const active = activeBuilding?.id === bld.id;
            const roomCount = rooms.filter((r) => r.buildingId === bld.id).length;
            return (
              <button
                key={bld.id}
                type="button"
                onClick={() => setSelectedBuildingId(bld.id)}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0D9488] border-[#0D9488] text-white'
                    : 'bg-white border-[#E2E8F0] text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span>{bld.name}</span>
                <span
                  className={`text-xs font-medium tabular-nums ${
                    active ? 'text-teal-100' : 'text-slate-400'
                  }`}
                >
                  ({roomCount})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!activeBuilding ? (
        <div className="zin-card p-10 text-center space-y-3">
          <Building2 className="w-10 h-10 text-[#0D9488] mx-auto" />
          <h2 className="text-base font-bold text-slate-900">Chưa có tòa nhà nào</h2>
          <p className="text-sm text-slate-500">
            Hãy thêm tòa nhà ở mục Tòa nhà trước khi tạo sơ đồ phòng và tính tiền hàng tháng.
          </p>
          {onNavigate && canViewBuildings && (
            <button
              type="button"
              onClick={() => onNavigate('buildings')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D9488] text-white text-sm font-semibold"
            >
              Đi tới quản lý Tòa nhà
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Active Building Info Strip */}
          <div className="zin-card px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 min-w-0">
                <MapPin className="w-4 h-4 text-[#0D9488] shrink-0" />
                <span className="truncate">{activeBuilding.address}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span>Điện {formatVND(activeBuilding.defaultElecPrice)}/kWh</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeBuilding.waterMode === 'per_person'
                    ? `Nước ${formatVND(activeBuilding.waterPerPersonPrice)}/người`
                    : `Nước ${formatVND(activeBuilding.defaultWaterPrice)}/m³`}
                </span>
                <span aria-hidden="true">·</span>
                <span>Sinh hoạt {formatVND(activeBuilding.defaultServiceFee)}</span>
                <span aria-hidden="true">·</span>
                <span>Xe {formatVND(activeBuilding.defaultParkingFee)}/chiếc</span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                Đã thu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Sắp tới kỳ
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                Nợ / Chưa thu
              </span>
            </div>
          </div>

          {/* Status Filter & View Switcher */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `Tất cả (${statusCounts.all})`, dot: 'bg-slate-400' },
                  { id: 'vacant', label: `Phòng trống (${statusCounts.vacant})`, dot: 'bg-emerald-600' },
                  { id: 'occupied', label: `Đang ở (${statusCounts.occupied})`, dot: 'bg-sky-600' },
                  { id: 'expiring', label: `Sắp hết hạn (${statusCounts.expiring})`, dot: 'bg-amber-600' },
                  { id: 'maintenance', label: `Đang bảo trì (${statusCounts.maintenance})`, dot: 'bg-rose-600' },
                ] as const
              ).map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-[#E2E8F0] text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${f.dot}`} />
                    <span>{f.label}</span>
                  </button>
                );
              })}

              {statusCounts.contract_expiring > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('contract_expiring')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    statusFilter === 'contract_expiring'
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-orange-50 border-orange-300 text-orange-800 hover:bg-orange-100'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>HĐ ≤ 30 ngày ({statusCounts.contract_expiring})</span>
                </button>
              )}

              {statusCounts.residence_expiring > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('residence_expiring')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    statusFilter === 'residence_expiring'
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                  <span>Hạn tạm trú ({statusCounts.residence_expiring})</span>
                </button>
              )}
            </div>

            {/* View Switcher: Dạng ô vs Dạng dòng */}
            <div
              role="group"
              aria-label="Chế độ hiển thị danh sách phòng"
              className="inline-flex items-center p-1 rounded-xl bg-white border border-[#E2E8F0] self-start xl:self-auto shrink-0"
            >
              <button
                type="button"
                onClick={() => handleChangeViewMode('cards')}
                aria-pressed={viewMode === 'cards'}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'cards'
                    ? 'bg-[#0D9488] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Dạng ô</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('rows')}
                aria-pressed={viewMode === 'rows'}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'rows'
                    ? 'bg-[#0D9488] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Dạng dòng</span>
              </button>
            </div>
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
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D9488] text-white text-sm font-semibold"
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
                const occupants = getEffectiveOccupants(room);
                const vehicles = getEffectiveVehicleCount(room);
                const paymentStatus = getRoomPaymentStatus(room);
                const paymentMeta = ROOM_PAYMENT_META[paymentStatus];
                const isOccupiedLike =
                  room.status === 'occupied' || room.status === 'expiring';
                const hasContractWarning = Boolean(contractInfo?.isWarning);

                const cardSurfaceClass = hasContractWarning
                  ? contractInfo?.isOverdue
                    ? 'border-2 border-rose-500 bg-rose-50/90 hover:bg-rose-50'
                    : 'border-2 border-orange-500 bg-orange-50/85 hover:bg-orange-50'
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
                    className={`rounded-[14px] p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${cardSurfaceClass}`}
                  >
                    {/* Top Row: Code + Area + Status */}
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-lg font-bold text-slate-900 leading-tight">
                              {room.code}
                            </span>
                            <span className="text-xs font-medium text-slate-600 tabular-nums">
                              · {room.area} m²
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[#0D9488] tabular-nums mt-0.5">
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
                          <p className="text-sm font-semibold text-slate-900 truncate">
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
                                className="min-h-[32px] min-w-[32px] px-2 rounded-lg bg-white border border-slate-200 hover:border-[#0D9488] text-[#0D9488] inline-flex items-center justify-center transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={(e) => handleCopyPhone(e, room)}
                                title="Sao chép SĐT"
                                aria-label={`Sao chép số điện thoại phòng ${room.code}`}
                                className="min-h-[32px] min-w-[32px] px-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-600 inline-flex items-center justify-center transition-colors"
                              >
                                {copiedPhoneRoomId === room.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#0D9488]" />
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

                      {/* Occupants, Vehicles & Contract Countdown */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700 pt-1 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {occupants} người
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Bike className="w-3.5 h-3.5 text-slate-400" />
                          {vehicles} xe
                        </span>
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
            /* DẠNG DÒNG (DANH SÁCH NGANG CHI TIẾT) */
            <div className="space-y-3">
              {filteredRooms.map((room) => {
                const statusMeta = ROOM_STATUS_META[room.status];
                const contractInfo = getContractExpiryInfo(room);
                const resWarning = getResidenceWarning(room);
                const occupants = getEffectiveOccupants(room);
                const vehicles = getEffectiveVehicleCount(room);
                const paymentStatus = getRoomPaymentStatus(room);
                const paymentMeta = ROOM_PAYMENT_META[paymentStatus];
                const isOccupiedLike =
                  room.status === 'occupied' || room.status === 'expiring';
                const hasContractWarning = Boolean(contractInfo?.isWarning);

                const rowSurfaceClass = hasContractWarning
                  ? contractInfo?.isOverdue
                    ? 'border-2 border-rose-500 bg-rose-50/90 hover:bg-rose-50'
                    : 'border-2 border-orange-500 bg-orange-50/85 hover:bg-orange-50'
                  : 'border border-[#E2E8F0] bg-white hover:border-slate-300';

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
                    className={`rounded-[14px] p-4 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${rowSurfaceClass}`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                      {/* Left Block: Room Code, Area, Rent, Status & Alerts */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:w-[30%] min-w-0">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-bold text-slate-900">
                              {room.code}
                            </span>
                            <span className="text-xs text-slate-500 tabular-nums">
                              · {room.area} m² · Tầng {room.floor}
                            </span>
                            <span
                              className={`text-xs font-semibold inline-flex items-center gap-1 ${statusMeta.textColor} whitespace-nowrap`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${statusMeta.indicatorColor}`}
                              />
                              {statusMeta.label}
                            </span>
                          </div>

                          <p className="text-sm font-bold text-[#0D9488] tabular-nums">
                            {formatVND(room.rentPrice)}/tháng
                          </p>

                          {(hasContractWarning || resWarning) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {hasContractWarning && contractInfo && (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                                    contractInfo.isOverdue
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-orange-500 text-white'
                                  }`}
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  {contractInfo.label}
                                </span>
                              )}
                              {resWarning && (
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 ${
                                    resWarning.isExpired
                                      ? 'bg-rose-100 border-rose-300 text-rose-800'
                                      : 'bg-amber-100 border-amber-300 text-amber-900'
                                  }`}
                                >
                                  <CalendarClock className="w-3 h-3 shrink-0" />
                                  {resWarning.label}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Middle Block: Tenant + Phone + Occupants + Vehicles + Contract Days */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-1 lg:items-center gap-3 lg:gap-6 min-w-0">
                        <div className="min-w-0 space-y-1 lg:min-w-[190px]">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {room.tenantName || 'Chưa có khách thuê'}
                          </p>
                          {room.tenantPhone ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-slate-600 tabular-nums">
                                {room.tenantPhone}
                              </span>
                              <a
                                href={`tel:${room.tenantPhone.replace(/\s+/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`Gọi ${room.tenantPhone}`}
                                aria-label={`Gọi ${room.tenantName || room.code}`}
                                className="min-h-[30px] min-w-[30px] px-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#0D9488] text-[#0D9488] inline-flex items-center justify-center transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={(e) => handleCopyPhone(e, room)}
                                title="Sao chép SĐT"
                                aria-label={`Sao chép số điện thoại phòng ${room.code}`}
                                className="min-h-[30px] min-w-[30px] px-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-300 text-slate-600 inline-flex items-center justify-center transition-colors"
                              >
                                {copiedPhoneRoomId === room.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#0D9488]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400">Chưa có SĐT</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 tabular-nums">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            {occupants} người
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Bike className="w-3.5 h-3.5 text-slate-400" />
                            {vehicles} xe
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium ${
                              hasContractWarning
                                ? 'text-orange-700 font-bold'
                                : 'text-slate-600'
                            }`}
                          >
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                            {contractInfo ? contractInfo.shortLabel : 'Chưa có HĐ'}
                          </span>
                        </div>
                      </div>

                      {/* Right Block: 1-tap Payment Status + Actions */}
                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                        {isOccupiedLike || room.isPaidThisMonth ? (
                          canUpdatePayment ? (
                            <button
                              type="button"
                              onClick={(e) => handleCyclePayment(e, room)}
                              title="Bấm để chuyển nhanh: Sắp tới kỳ thu → Đã thu → Nợ / Chưa thu"
                              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${paymentMeta.btnClass}`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${paymentMeta.dotClass}`}
                              />
                              <span>{paymentMeta.label}</span>
                            </button>
                          ) : (
                            <span
                              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${paymentMeta.btnClass}`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${paymentMeta.dotClass}`}
                              />
                              <span>{paymentMeta.label}</span>
                            </span>
                          )
                        ) : (
                          <span className="text-xs font-medium text-slate-400 px-2">
                            {room.status === 'maintenance' ? 'Đang bảo trì' : 'Phòng trống'}
                          </span>
                        )}

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveRoomModal({ roomId: room.id, tab: 'edit' });
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0] hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#0D9488]" />
                            <span>Chi tiết</span>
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
                              className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0] hover:border-rose-300 hover:text-rose-600 text-slate-500 inline-flex items-center justify-center transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Add Room Modal */}
      {showAddRoom && canCreateRoom && activeBuilding && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] shadow-xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Thêm phòng mới</h2>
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái ban đầu
                  </label>
                  <select
                    value={rStatus}
                    onChange={(e) => setRStatus(e.target.value as RoomStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái thu tiền
                  </label>
                  <select
                    value={rPaymentStatus}
                    onChange={(e) => setRPaymentStatus(e.target.value as RoomPaymentStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm uppercase focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ảnh đại diện phòng
                  </label>
                  <select
                    value={rImageUrl}
                    onChange={(e) => setRImageUrl(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm focus:outline-none focus:border-[#0D9488]"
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
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddRoom(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold"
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
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-[#E2E8F0] shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">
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
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700 hover:bg-slate-50"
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
          building={activeBuilding}
          initialTab={activeRoomModal?.tab || 'edit'}
          onClose={() => setActiveRoomModal(null)}
        />
      )}
    </div>
  );
}
