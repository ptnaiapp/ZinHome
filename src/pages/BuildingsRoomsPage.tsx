import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Edit3,
  Grid3X3,
  LayoutGrid,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  Building,
  ROOM_STATUS_META,
  Room,
  RoomStatus,
  createSafeId,
  formatVND,
  getResidenceWarning,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { RoomActionModal } from '../components/RoomActionModal';

type RoomFilterOption = 'all' | RoomStatus | 'residence_expiring';
type RoomViewMode = 'cards' | 'compact';

const SHORT_STATUS_LABELS: Record<RoomStatus, string> = {
  vacant: 'Trống',
  occupied: 'Đang ở',
  expiring: 'Sắp hết HĐ',
  maintenance: 'Bảo trì',
};

export function BuildingsRoomsPage() {
  const { buildings, rooms, saveBuilding, deleteBuilding, saveRoom } = useStore();
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    buildings[0]?.id || ''
  );
  const [statusFilter, setStatusFilter] = useState<RoomFilterOption>('all');
  const [viewMode, setViewMode] = useState<RoomViewMode>(() => {
    try {
      return localStorage.getItem('zinhome_room_view') === 'compact' ? 'compact' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);

  const handleChangeViewMode = (mode: RoomViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('zinhome_room_view', mode);
    } catch {
      // Ignore storage error
    }
  };

  // Building Modal state
  const [buildingModal, setBuildingModal] = useState<{
    open: boolean;
    editing: Building | null;
  }>({ open: false, editing: null });
  const [bName, setBName] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bElec, setBElec] = useState('3800');
  const [bWater, setBWater] = useState('22000');
  const [bService, setBService] = useState('150000');
  const [bParking, setBParking] = useState('120000');

  // Delete building confirmation
  const [confirmDeleteBld, setConfirmDeleteBld] = useState(false);

  // Add Room modal state
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [rCode, setRCode] = useState('');
  const [rFloor, setRFloor] = useState('1');
  const [rArea, setRArea] = useState('25');
  const [rPrice, setRPrice] = useState('4500000');
  const [rStatus, setRStatus] = useState<RoomStatus>('vacant');
  const [rTenantName, setRTenantName] = useState('');
  const [rTenantPhone, setRTenantPhone] = useState('');
  const [rResidenceExpiry, setRResidenceExpiry] = useState('');
  const [rImageUrl, setRImageUrl] = useState(ROOM_PRESET_IMAGES[0].url);
  const [rDescription, setRDescription] = useState('');

  const activeBuilding = useMemo(() => {
    return (
      buildings.find((b) => b.id === selectedBuildingId) || buildings[0] || null
    );
  }, [buildings, selectedBuildingId]);

  const buildingRooms = useMemo(() => {
    if (!activeBuilding) return [];
    return rooms
      .filter((r) => r.buildingId === activeBuilding.id)
      .sort((a, b) => a.code.localeCompare(b.code, 'vi'));
  }, [rooms, activeBuilding]);

  const filteredRooms = useMemo(() => {
    if (statusFilter === 'all') return buildingRooms;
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
      residence_expiring: 0,
    };
    buildingRooms.forEach((r) => {
      counts[r.status] += 1;
      if (getResidenceWarning(r)) {
        counts.residence_expiring += 1;
      }
    });
    return counts;
  }, [buildingRooms]);

  const openBuildingModal = (editing: Building | null) => {
    if (editing) {
      setBName(editing.name);
      setBAddress(editing.address);
      setBElec(String(editing.defaultElecPrice));
      setBWater(String(editing.defaultWaterPrice));
      setBService(String(editing.defaultServiceFee));
      setBParking(String(editing.defaultParkingFee));
    } else {
      setBName('');
      setBAddress('');
      setBElec('3800');
      setBWater('22000');
      setBService('150000');
      setBParking('120000');
    }
    setBuildingModal({ open: true, editing });
  };

  const handleSaveBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim() || !bAddress.trim()) return;
    const isNew = !buildingModal.editing;
    const id = buildingModal.editing?.id || createSafeId('bld');
    await saveBuilding(
      {
        id,
        ownerId: '',
        name: bName.trim(),
        address: bAddress.trim(),
        defaultElecPrice: Number(bElec) || 0,
        defaultWaterPrice: Number(bWater) || 0,
        defaultServiceFee: Number(bService) || 0,
        defaultParkingFee: Number(bParking) || 0,
      },
      isNew
    );
    setSelectedBuildingId(id);
    setBuildingModal({ open: false, editing: null });
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBuilding || !rCode.trim()) return;
    await saveRoom(
      {
        id: createSafeId('rm'),
        ownerId: '',
        buildingId: activeBuilding.id,
        code: rCode.trim(),
        floor: Math.max(0, Number(rFloor) || 1),
        area: Math.max(1, Number(rArea) || 20),
        rentPrice: Math.max(0, Number(rPrice) || 0),
        status: rStatus,
        tenantName: rTenantName.trim(),
        tenantPhone: rTenantPhone.trim(),
        contractEnd: '',
        residenceExpiry: rResidenceExpiry.trim(),
        imageUrl: rImageUrl,
        description: rDescription.trim(),
        elecOld: 0,
        elecNew: 0,
        waterOld: 0,
        waterNew: 0,
        serviceFee: activeBuilding.defaultServiceFee,
        parkingFee: rStatus === 'vacant' ? 0 : activeBuilding.defaultParkingFee,
        isPaidThisMonth: false,
        paidAmount: 0,
      },
      true
    );
    setRCode('');
    setRTenantName('');
    setRTenantPhone('');
    setRResidenceExpiry('');
    setRDescription('');
    setShowAddRoom(false);
  };

  // Sync activeRoom with latest store update
  const syncedActiveRoom = useMemo(() => {
    if (!activeRoom) return null;
    return rooms.find((r) => r.id === activeRoom.id) || null;
  }, [activeRoom, rooms]);

  return (
    <div className="space-y-6">
      {/* Header + Building Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
            Tòa nhà & Sơ đồ phòng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Chạm vào từng phòng để đổi trạng thái, cập nhật thông tin hoặc tính tiền điện nước hàng tháng.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openBuildingModal(null)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-[#E2E8F0] hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[#0D9488]" />
          <span>Thêm tòa nhà</span>
        </button>
      </div>

      {/* Building Tabs */}
      {buildings.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {buildings.map((bld) => {
            const active = activeBuilding?.id === bld.id;
            return (
              <button
                key={bld.id}
                type="button"
                onClick={() => {
                  setSelectedBuildingId(bld.id);
                  setConfirmDeleteBld(false);
                }}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0D9488] border-[#0D9488] text-white'
                    : 'bg-white border-[#E2E8F0] text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>{bld.name}</span>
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
            Hãy thêm tòa nhà đầu tiên để bắt đầu tạo sơ đồ phòng và tính tiền hàng tháng.
          </p>
          <button
            type="button"
            onClick={() => openBuildingModal(null)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D9488] text-white text-sm font-semibold"
          >
            Thêm tòa nhà đầu tiên
          </button>
        </div>
      ) : (
        <>
          {/* Selected Building Info Card */}
          <div className="zin-card p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                <span>{activeBuilding.name}</span>
              </div>
              <p className="text-sm text-slate-600 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{activeBuilding.address}</span>
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 pt-1 tabular-nums">
                <span>Điện: {formatVND(activeBuilding.defaultElecPrice)}/kWh</span>
                <span aria-hidden="true">·</span>
                <span>Nước: {formatVND(activeBuilding.defaultWaterPrice)}/m³</span>
                <span aria-hidden="true">·</span>
                <span>Sinh hoạt: {formatVND(activeBuilding.defaultServiceFee)}</span>
                <span aria-hidden="true">·</span>
                <span>Gửi xe: {formatVND(activeBuilding.defaultParkingFee)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openBuildingModal(activeBuilding)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Sửa tòa nhà</span>
              </button>
              {!confirmDeleteBld ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBld(true)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteBuilding(activeBuilding.id);
                      setConfirmDeleteBld(false);
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                  >
                    Xác nhận xóa
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteBld(false)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-600"
                  >
                    Hủy
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowAddRoom(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm phòng</span>
              </button>
            </div>
          </div>

          {/* Status Filter & View Mode Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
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

              <button
                type="button"
                onClick={() => setStatusFilter('residence_expiring')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  statusFilter === 'residence_expiring'
                    ? 'bg-amber-600 border-amber-600 text-white'
                    : 'bg-amber-50/80 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Sắp hết hạn tạm trú ({statusCounts.residence_expiring})</span>
              </button>
            </div>

            {/* View Switcher: Ô vs Lưới */}
            <div
              role="group"
              aria-label="Chế độ hiển thị danh sách phòng"
              className="inline-flex items-center p-1 rounded-xl bg-white border border-[#E2E8F0] self-start lg:self-auto shrink-0"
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
                <span>Ô</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('compact')}
                aria-pressed={viewMode === 'compact'}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'compact'
                    ? 'bg-[#0D9488] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Lưới</span>
              </button>
            </div>
          </div>

          {/* Room Grid Map */}
          {filteredRooms.length === 0 ? (
            <div className="zin-card p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">
                Không có phòng nào phù hợp với bộ lọc hiện tại.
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
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredRooms.map((room) => {
                const meta = ROOM_STATUS_META[room.status];
                const resWarning = getResidenceWarning(room);
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setActiveRoom(room)}
                    className={`text-left rounded-[14px] border p-4 transition-all flex flex-col justify-between gap-3.5 min-h-[154px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${meta.cardBg} ${meta.cardBorder}`}
                  >
                    <div className="space-y-2.5 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-lg font-bold text-slate-900 block leading-tight">
                            {room.code}
                          </span>
                          <span className="text-xs text-slate-600 tabular-nums">
                            Tầng {room.floor} · {room.area} m²
                          </span>
                        </div>
                        <span
                          className={`text-xs font-semibold inline-flex items-center gap-1.5 ${meta.textColor} whitespace-nowrap`}
                        >
                          <span className={`w-2 h-2 rounded-full ${meta.indicatorColor}`} />
                          {meta.label}
                        </span>
                      </div>

                      {resWarning && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 w-full ${
                            resWarning.isExpired
                              ? 'bg-rose-100/90 border-rose-300 text-rose-800'
                              : 'bg-amber-100/90 border-amber-300 text-amber-900'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{resWarning.label}</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 w-full">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {room.tenantName || 'Chưa có khách thuê'}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/5">
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatVND(room.rentPrice)}
                        </span>
                        {(room.status === 'occupied' || room.status === 'expiring') && (
                          <span
                            className={`text-xs font-semibold ${
                              room.isPaidThisMonth ? 'text-[#0D9488]' : 'text-amber-700'
                            }`}
                          >
                            {room.isPaidThisMonth ? 'Đã thu tiền' : 'Chưa thu tiền'}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Compact Grid Mode ("Lưới") */
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2.5">
              {filteredRooms.map((room) => {
                const meta = ROOM_STATUS_META[room.status];
                const resWarning = getResidenceWarning(room);
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setActiveRoom(room)}
                    title={`Phòng ${room.code} — ${meta.label}${resWarning ? ` · ${resWarning.label}` : ''}`}
                    className={`text-left rounded-[14px] border p-3 transition-all flex flex-col justify-between gap-2 min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${meta.cardBg} ${meta.cardBorder}`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span className="text-base font-bold text-slate-900 leading-none truncate">
                        {room.code}
                      </span>
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.indicatorColor}`}
                        aria-hidden="true"
                      />
                    </div>

                    <div className="space-y-1.5 w-full">
                      <span className={`block text-[11px] font-semibold truncate ${meta.textColor}`}>
                        {SHORT_STATUS_LABELS[room.status]}
                      </span>

                      {resWarning && (
                        <div
                          className={`px-1.5 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 w-full ${
                            resWarning.isExpired
                              ? 'bg-rose-100 border-rose-300 text-rose-800'
                              : 'bg-amber-100 border-amber-300 text-amber-900'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">{resWarning.shortLabel}</span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Building Add/Edit Modal */}
      {buildingModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {buildingModal.editing ? 'Chỉnh sửa tòa nhà' : 'Thêm tòa nhà mới'}
              </h2>
              <button
                type="button"
                onClick={() => setBuildingModal({ open: false, editing: null })}
                aria-label="Đóng biểu mẫu tòa nhà"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBuilding} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên tòa nhà / Khu trọ *
                </label>
                <input
                  type="text"
                  required
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="Ví dụ: Zin Home — Gò Vấp"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Địa chỉ *
                </label>
                <input
                  type="text"
                  required
                  value={bAddress}
                  onChange={(e) => setBAddress(e.target.value)}
                  placeholder="Số nhà, tên đường, phường, quận..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đơn giá điện (đ/kWh)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bElec}
                    onChange={(e) => setBElec(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đơn giá nước (đ/m³)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bWater}
                    onChange={(e) => setBWater(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phí sinh hoạt mặc định
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bService}
                    onChange={(e) => setBService(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phí gửi xe mặc định
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bParking}
                    onChange={(e) => setBParking(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setBuildingModal({ open: false, editing: null })}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold"
                >
                  {buildingModal.editing ? 'Lưu cập nhật' : 'Tạo tòa nhà'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Room Modal */}
      {showAddRoom && activeBuilding && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] shadow-xl max-h-[90vh] flex flex-col">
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
                <div className="col-span-2">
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
                    Tên khách (nếu có)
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
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày hết hạn tạm trú (nếu có)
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

      {/* Room Detail & Billing Modal */}
      {syncedActiveRoom && activeBuilding && (
        <RoomActionModal
          room={syncedActiveRoom}
          building={activeBuilding}
          onClose={() => setActiveRoom(null)}
        />
      )}
    </div>
  );
}
