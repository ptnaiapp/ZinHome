import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Clock,
  Droplets,
  FileText,
  Flame,
  Layers,
  MapPin,
  Megaphone,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  Building,
  WaterMode,
  createSafeId,
  formatBuildingWaterDefaultLabel,
  formatVND,
  getBuildingAlerts,
  getEffectiveBuildingDistrict,
  inferHcmcDistrict,
} from '../types';
import {
  BUILDING_EXTERIOR_SAMPLE,
  DEFAULT_HOUSE_RULES,
  ROOM_PRESET_IMAGES,
} from '../data/sampleData';
import { getLocalDocImage } from '../lib/documentStorage';
import { BuildingDetailModal } from '../components/BuildingDetailModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { DistrictPicker } from '../components/DistrictPicker';
import { QuickSeoImportModal } from '../components/QuickSeoImportModal';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

function BuildingCoverImage({ refOrUrl, alt }: { refOrUrl: string; alt: string }) {
  const [src, setSrc] = useState<string>(() =>
    refOrUrl && (refOrUrl.startsWith('/') || refOrUrl.startsWith('http') || refOrUrl.startsWith('data:'))
      ? refOrUrl
      : ''
  );

  useEffect(() => {
    let active = true;
    if (!refOrUrl) {
      setSrc('');
      return;
    }
    if (refOrUrl.startsWith('/') || refOrUrl.startsWith('http') || refOrUrl.startsWith('data:')) {
      setSrc(refOrUrl);
      return;
    }
    getLocalDocImage(refOrUrl).then((resolved) => {
      if (active) setSrc(resolved || '');
    });
    return () => {
      active = false;
    };
  }, [refOrUrl]);

  if (!src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#E6F7F8] to-[#F4FAFB] flex items-center justify-center">
        <Building2 className="w-10 h-10 text-[#0FA9B3]/60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      referrerPolicy="no-referrer"
    />
  );
}

interface BuildingsPageProps {
  initialOpenCreate?: boolean;
  onConsumeInitial?: () => void;
}

export function BuildingsPage({
  initialOpenCreate,
  onConsumeInitial,
}: BuildingsPageProps = {}) {
  const { buildings, rooms, saveBuilding, activePermissions } = useStore();
  const canCreateBuilding = activePermissions.buildings.create;
  const canViewLandlordAndLease = activePermissions.buildings.viewLandlordAndLease;
  const [activeBuildingId, setActiveBuildingId] = useState<string | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().bldDistrict || 'all'
  );
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showQuickSeoImport, setShowQuickSeoImport] = useState(false);

  useEffect(() => {
    updatePersistedNavState({ bldDistrict: selectedDistrict });
  }, [selectedDistrict]);

  // Quick Create Building form states
  const [bName, setBName] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bDistrict, setBDistrict] = useState('');
  const [districtTouched, setDistrictTouched] = useState(false);
  const [bFloors, setBFloors] = useState('4');
  const [bElec, setBElec] = useState('3800');
  const [bWaterMode, setBWaterMode] = useState<WaterMode>('meter');
  const [bWaterPrice, setBWaterPrice] = useState('22000');
  const [bWaterPerPerson, setBWaterPerPerson] = useState('100000');
  const [bWaterPerRoom, setBWaterPerRoom] = useState('150000');
  const [bService, setBService] = useState('150000');
  const [bParking, setBParking] = useState('120000');
  const [bFreeVehicles, setBFreeVehicles] = useState('0');
  const [bLandlordName, setBLandlordName] = useState('');
  const [bLandlordPhone, setBLandlordPhone] = useState('');
  const [bLeaseEnd, setBLeaseEnd] = useState('');

  const filteredBuildings = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  const roomStatsByBuilding = useMemo(() => {
    const map = new Map<string, { total: number; vacant: number; occupied: number }>();
    buildings.forEach((b) => map.set(b.id, { total: 0, vacant: 0, occupied: 0 }));
    rooms.forEach((r) => {
      const entry = map.get(r.buildingId);
      if (!entry) return;
      entry.total += 1;
      if (r.status === 'vacant') entry.vacant += 1;
      if (r.status === 'occupied' || r.status === 'expiring') entry.occupied += 1;
    });
    return map;
  }, [buildings, rooms]);

  const syncedActiveBuilding = useMemo(
    () => buildings.find((b) => b.id === activeBuildingId) || null,
    [buildings, activeBuildingId]
  );

  const resetCreateForm = () => {
    setBName('');
    setBAddress('');
    setBDistrict('');
    setDistrictTouched(false);
    setBFloors('4');
    setBElec('3800');
    setBWaterMode('meter');
    setBWaterPrice('22000');
    setBWaterPerPerson('100000');
    setBWaterPerRoom('150000');
    setBService('150000');
    setBParking('120000');
    setBFreeVehicles('0');
    setBLandlordName('');
    setBLandlordPhone('');
    setBLeaseEnd('');
  };

  useEffect(() => {
    if (!initialOpenCreate) return;
    if (canCreateBuilding) {
      resetCreateForm();
      setShowCreateModal(true);
    }
    onConsumeInitial?.();
  }, [initialOpenCreate, canCreateBuilding, onConsumeInitial]);

  const handleCreateBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim() || !bAddress.trim()) return;
    const id = createSafeId('bld');
    const resolvedDistrict =
      bDistrict.trim() || inferHcmcDistrict(bAddress.trim(), bName.trim());
    const created: Building = {
      id,
      ownerId: '',
      name: bName.trim(),
      address: bAddress.trim(),
      district: resolvedDistrict,
      totalFloors: Math.max(1, Number(bFloors) || 3),
      operationNote: '',
      defaultElecPrice: Math.max(0, Number(bElec) || 0),
      waterMode: bWaterMode,
      defaultWaterPrice: Math.max(0, Number(bWaterPrice) || 0),
      waterPerPersonPrice: Math.max(0, Number(bWaterPerPerson) || 0),
      waterPerRoomPrice: Math.max(0, Number(bWaterPerRoom) || 0),
      defaultServiceFee: Math.max(0, Number(bService) || 0),
      defaultParkingFee: Math.max(0, Number(bParking) || 0),
      freeVehiclesPerRoom: Math.max(0, Math.round(Number(bFreeVehicles) || 0)),
      vehicleFee: Math.max(0, Number(bParking) || 0),
      images: [BUILDING_EXTERIOR_SAMPLE, ROOM_PRESET_IMAGES[0].url],
      coverImageIndex: 0,
      floorPlanImage: '',
      floorPlanNote: '',
      landlordName: bLandlordName.trim(),
      landlordPhone: bLandlordPhone.trim(),
      leaseStart: '2026-12-12',
      leaseEnd: bLeaseEnd.trim(),
      leaseFiles: [],
      pcccItems: [],
      houseRules: DEFAULT_HOUSE_RULES,
    };
    await saveBuilding(created, true);
    setShowCreateModal(false);
    resetCreateForm();
    setActiveBuildingId(id);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Quản lý Tòa nhà
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý hồ sơ chi tiết, hình ảnh, mặt bằng, đơn giá điện nước, chủ nhà, hợp đồng nguyên căn, PCCC và nội quy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {buildings.length > 0 && activePermissions.rooms.create && (
            <button
              type="button"
              onClick={() => setShowQuickSeoImport(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FEF3C7]/90 hover:bg-[#FEF3C7] border border-[#F59E0B]/50 text-[#92400E] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Megaphone className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>+ Nhập nhanh nguồn hàng</span>
            </button>
          )}
          {canCreateBuilding && (
            <button
              type="button"
              onClick={() => {
                resetCreateForm();
                setShowCreateModal(true);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Thêm tòa nhà</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick District Filter Bar */}
      <DistrictFilterBar
        buildings={buildings}
        selectedDistrict={selectedDistrict}
        onSelectDistrict={setSelectedDistrict}
      />

      {/* Buildings Grid */}
      {buildings.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <Building2 className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">Chưa có tòa nhà nào</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Hãy thêm tòa nhà đầu tiên để lưu hồ sơ chủ nhà, cấu hình điện nước, thiết bị PCCC và quản lý phòng.
          </p>
          {canCreateBuilding && (
            <button
              type="button"
              onClick={() => {
                resetCreateForm();
                setShowCreateModal(true);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Thêm tòa nhà đầu tiên</span>
            </button>
          )}
        </div>
      ) : filteredBuildings.length === 0 ? (
        <div className="zin-card p-8 text-center space-y-3">
          <MapPin className="w-9 h-9 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Chưa có tòa nhà nào tại {selectedDistrict === '__unassigned__' ? 'nhóm khác' : selectedDistrict}
          </h2>
          <p className="text-sm text-slate-500">
            Bạn có thể chọn quận khác hoặc bấm nút bên dưới để xem toàn bộ danh sách tòa nhà.
          </p>
          <button
            type="button"
            onClick={() => setSelectedDistrict('all')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors"
          >
            Xem tất cả tòa nhà ({buildings.length})
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredBuildings.map((bld) => {
            const stat = roomStatsByBuilding.get(bld.id) || { total: 0, vacant: 0, occupied: 0 };
            const vacancyPct = stat.total > 0 ? Math.round((stat.vacant / stat.total) * 100) : 0;
            const coverRef =
              bld.images?.[bld.coverImageIndex] || bld.images?.[0] || BUILDING_EXTERIOR_SAMPLE;
            const alerts = getBuildingAlerts(bld);
            const districtLabel = getEffectiveBuildingDistrict(bld);

            const leaseDays = alerts.leaseDaysLeft;
            let leaseBadgeText = 'Chưa có HĐ';
            let leaseBadgeClass = 'bg-[#0F292E]/75 backdrop-blur-xs';

            if (leaseDays !== null) {
              if (leaseDays < 0) {
                leaseBadgeText = `Quá hạn ${Math.abs(leaseDays)} ngày`;
                leaseBadgeClass = 'bg-rose-600';
              } else if (leaseDays === 0) {
                leaseBadgeText = 'Hết hạn hôm nay';
                leaseBadgeClass = 'bg-rose-600';
              } else if (leaseDays <= 60) {
                leaseBadgeText = `Còn ${leaseDays} ngày`;
                leaseBadgeClass = 'bg-[#F59E0B]';
              } else {
                leaseBadgeText = `Còn ${leaseDays} ngày`;
                leaseBadgeClass = 'bg-[#0FA9B3]';
              }
            }

            return (
              <article
                key={bld.id}
                onClick={() => setActiveBuildingId(bld.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveBuildingId(bld.id);
                  }
                }}
                className="group zin-card overflow-hidden flex flex-col cursor-pointer hover:border-[#0FA9B3]/60 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
              >
                {/* Cover Image */}
                <div className="aspect-[16/9] w-full bg-slate-100 overflow-hidden relative">
                  <BuildingCoverImage refOrUrl={coverRef} alt={bld.name} />

                  {/* Top Badges: District (Left) + Lease Countdown (Right) */}
                  <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2 pointer-events-none">
                    {districtLabel ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0FA9B3] border border-white/80 text-white text-[11px] sm:text-xs font-bold shadow-sm whitespace-nowrap truncate max-w-[46%]">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{districtLabel}</span>
                      </span>
                    ) : (
                      <span />
                    )}

                    {canViewLandlordAndLease && (
                      <span
                        title={
                          bld.leaseEnd
                            ? `Hạn hợp đồng nguyên căn: ${bld.leaseEnd}`
                            : 'Chưa nhập ngày hết hạn hợp đồng nguyên căn'
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/80 text-white text-[11px] sm:text-xs font-bold shadow-sm tabular-nums whitespace-nowrap shrink-0 ${leaseBadgeClass}`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{leaseBadgeText}</span>
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#0F292E]/75 backdrop-blur-xs text-white text-xs font-semibold tabular-nums">
                      {stat.total} phòng · {stat.vacant} trống ({vacancyPct}%)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white/95 text-slate-800 text-xs font-semibold tabular-nums inline-flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-[#0FA9B3]" />
                      {bld.totalFloors} tầng
                    </span>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <h2 className="text-base font-bold text-[#0F292E] group-hover:text-[#0FA9B3] transition-colors truncate">
                        {bld.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-1 flex items-start gap-1.5 leading-relaxed">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{bld.address}</span>
                      </p>
                    </div>

                    {/* Quick Warning Alerts */}
                    {((canViewLandlordAndLease && Boolean(alerts.leaseAlertLabel)) ||
                      Boolean(alerts.pcccAlertLabel)) && (
                      <div className="space-y-1.5">
                        {canViewLandlordAndLease && alerts.leaseAlertLabel && (
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                              alerts.leaseSeverity === 'danger'
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{alerts.leaseAlertLabel}</span>
                          </div>
                        )}
                        {alerts.pcccAlertLabel && (
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                              alerts.pcccExpiredCount > 0
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <Flame className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{alerts.pcccAlertLabel}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Utility Snapshot */}
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-600 tabular-nums">
                      <div className="flex items-center gap-1.5 truncate">
                        <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>Điện: {formatVND(bld.defaultElecPrice)}/kWh</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span>Nước: {formatBuildingWaterDefaultLabel(bld)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 truncate inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {canViewLandlordAndLease
                        ? bld.landlordName
                          ? `Chủ nhà: ${bld.landlordName}`
                          : 'Chưa cập nhật chủ nhà'
                        : 'Thông tin chủ nhà được bảo mật'}
                    </span>
                    <span className="font-semibold text-[#0FA9B3] shrink-0 whitespace-nowrap">
                      Chi tiết &rarr;
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Building Detail Modal */}
      {syncedActiveBuilding && (
        <BuildingDetailModal
          building={syncedActiveBuilding}
          roomCount={roomStatsByBuilding.get(syncedActiveBuilding.id)?.total || 0}
          vacantCount={roomStatsByBuilding.get(syncedActiveBuilding.id)?.vacant || 0}
          onClose={() => setActiveBuildingId(null)}
        />
      )}

      {/* Create New Building Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0F292E]">Thêm tòa nhà mới</h2>
                <p className="text-xs text-slate-500">
                  Sau khi tạo, bạn có thể bổ sung thêm slide ảnh, mặt bằng, file hợp đồng và PCCC.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Đóng biểu mẫu thêm tòa nhà"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBuilding} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên tòa nhà / Cơ sở *
                  </label>
                  <input
                    type="text"
                    required
                    value={bName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBName(val);
                      if (!districtTouched) {
                        const inferred = inferHcmcDistrict(bAddress, val);
                        if (inferred) setBDistrict(inferred);
                      }
                    }}
                    placeholder="Ví dụ: Zin Home — 223 DQH"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Số tầng</label>
                  <input
                    type="number"
                    min={1}
                    value={bFloors}
                    onChange={(e) => setBFloors(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Địa chỉ đầy đủ *
                </label>
                <input
                  type="text"
                  required
                  value={bAddress}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBAddress(val);
                    if (!districtTouched) {
                      const inferred = inferHcmcDistrict(val, bName);
                      if (inferred) setBDistrict(inferred);
                    }
                  }}
                  placeholder="Số nhà, tên đường, phường, quận..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <DistrictPicker
                value={bDistrict}
                address={bAddress}
                buildingName={bName}
                onChange={(val) => {
                  setBDistrict(val);
                  setDistrictTouched(true);
                }}
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giá điện (đ/kWh)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bElec}
                    onChange={(e) => setBElec(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cách tính nước mặc định
                  </label>
                  <select
                    value={bWaterMode}
                    onChange={(e) => setBWaterMode(e.target.value as WaterMode)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="meter">Theo khối m³ (đ/m³)</option>
                    <option value="per_person">Khoán theo người (đ/người/tháng)</option>
                    <option value="per_room">Khoán theo phòng (đ/phòng/tháng)</option>
                  </select>
                </div>
                <div className="col-span-2 p-3 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F292E]">
                      Đơn giá nước song song (dùng chung cho tòa nhà)
                    </span>
                    <span className="text-[11px] text-slate-500">Hỗ trợ phòng trộn nhiều cách tính</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Theo khối (đ/m³)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={bWaterPrice}
                        onChange={(e) => setBWaterPrice(e.target.value)}
                        className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border text-sm tabular-nums focus:outline-none ${
                          bWaterMode === 'meter'
                            ? 'border-[#0FA9B3] bg-white font-semibold'
                            : 'border-[#D9EFF1] bg-white'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Khoán người (đ/ng/tháng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={bWaterPerPerson}
                        onChange={(e) => setBWaterPerPerson(e.target.value)}
                        className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border text-sm tabular-nums focus:outline-none ${
                          bWaterMode === 'per_person'
                            ? 'border-[#0FA9B3] bg-white font-semibold'
                            : 'border-[#D9EFF1] bg-white'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Khoán phòng (đ/phòng/tháng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={bWaterPerRoom}
                        onChange={(e) => setBWaterPerRoom(e.target.value)}
                        className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border text-sm tabular-nums focus:outline-none ${
                          bWaterMode === 'per_room'
                            ? 'border-[#0FA9B3] bg-white font-semibold'
                            : 'border-[#D9EFF1] bg-white'
                        }`}
                      />
                    </div>
                  </div>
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đơn giá gửi xe (đ/xe/tháng)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bParking}
                    onChange={(e) => setBParking(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số xe miễn phí / phòng
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={1}
                    value={bFreeVehicles}
                    onChange={(e) => setBFreeVehicles(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên chủ nhà (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={bLandlordName}
                    onChange={(e) => setBLandlordName(e.target.value)}
                    placeholder="Ông/Bà..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SĐT chủ nhà (tùy chọn)
                  </label>
                  <input
                    type="tel"
                    value={bLandlordPhone}
                    onChange={(e) => setBLandlordPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hết hạn hợp đồng nguyên căn (tùy chọn)
                  </label>
                  <input
                    type="date"
                    value={bLeaseEnd}
                    onChange={(e) => setBLeaseEnd(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                >
                  Tạo & mở hồ sơ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showQuickSeoImport && buildings.length > 0 && (
        <QuickSeoImportModal
          initialBuildingId={activeBuildingId || buildings[0].id}
          onClose={() => setShowQuickSeoImport(false)}
        />
      )}
    </div>
  );
}
