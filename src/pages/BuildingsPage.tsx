import React, { useEffect, useMemo, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  AlertTriangle,
  Archive,
  Building2,
  ChevronRight,
  Clock,
  Droplets,
  FileText,
  Flame,
  Layers,
  MapPin,
  Plus,
  Search,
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
  formatDateDdMmYy,
  getBuildingAlerts,
  getEffectiveBuildingDistrict,
  inferHcmcDistrict,
  normalizeBillingDay,
  normalizeHandoverDate,
} from '../types';
import {
  BUILDING_EXTERIOR_SAMPLE,
  DEFAULT_HOUSE_RULES,
  ROOM_PRESET_IMAGES,
} from '../data/sampleData';
import { getLocalDocImage } from '../lib/documentStorage';
import { BuildingDetailModal } from '../components/BuildingDetailModal';
import { ArchivedBuildingReportModal } from '../components/ArchivedBuildingReportModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { DistrictPicker } from '../components/DistrictPicker';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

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
  const { buildings, archivedBuildings, rooms, saveBuilding, activePermissions } = useStore();
  const canCreateBuilding = activePermissions.buildings.create;
  const canViewLandlordAndLease = activePermissions.buildings.viewLandlordAndLease;
  const [lifecycleTab, setLifecycleTab] = useState<'active' | 'archived'>('active');
  const [activeBuildingId, setActiveBuildingId] = useState<string | null>(null);
  const [inspectingArchivedBuilding, setInspectingArchivedBuilding] = useState<Building | null>(
    null
  );
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().bldDistrict || 'all'
  );
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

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
  const [bHandoverDate, setBHandoverDate] = useState('');
  const [bBillingDay, setBBillingDay] = useState('5');
  const [bLeaseEnd, setBLeaseEnd] = useState('');

  const filteredBuildings = useMemo(() => {
    const byDistrict =
      selectedDistrict === 'all'
        ? buildings
        : selectedDistrict === '__unassigned__'
          ? buildings.filter((b) => !getEffectiveBuildingDistrict(b))
          : buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);

    const normalizedQuery = normalizeSearchText(searchQuery);
    if (!normalizedQuery) return byDistrict;

    return byDistrict.filter((b) => {
      const district = getEffectiveBuildingDistrict(b);
      const haystack = [
        b.name,
        b.address,
        district,
        b.district || '',
        canViewLandlordAndLease ? b.landlordName || '' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return normalizeSearchText(haystack).includes(normalizedQuery);
    });
  }, [buildings, selectedDistrict, searchQuery, canViewLandlordAndLease]);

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
    () =>
      buildings.find((b) => b.id === activeBuildingId) ||
      archivedBuildings.find((b) => b.id === activeBuildingId) ||
      null,
    [buildings, archivedBuildings, activeBuildingId]
  );

  const filteredArchivedBuildings = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery);
    if (!normalizedQuery) return archivedBuildings;
    return archivedBuildings.filter((b) => {
      const district = getEffectiveBuildingDistrict(b);
      const haystack = [b.name, b.address, district, b.district || ''].filter(Boolean).join(' ');
      return normalizeSearchText(haystack).includes(normalizedQuery);
    });
  }, [archivedBuildings, searchQuery]);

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
    setBHandoverDate('');
    setBBillingDay('5');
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
      defaultBillingDay: normalizeBillingDay(Number(bBillingDay) || 5),
      handoverDate: normalizeHandoverDate(bHandoverDate),
      effectiveFromMonth: normalizeHandoverDate(bHandoverDate)?.slice(0, 7),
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
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Quản lý Tòa nhà
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý hồ sơ chi tiết, hình ảnh, mặt bằng, đơn giá điện nước, chủ nhà, hợp đồng nguyên căn, PCCC và nội quy.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setLifecycleTab('active')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              lifecycleTab === 'active'
                ? 'bg-[#0FA9B3] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B8A93]'
            }`}
          >
            Đang kinh doanh ({buildings.length})
          </button>
          <button
            type="button"
            onClick={() => setLifecycleTab('archived')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              lifecycleTab === 'archived'
                ? 'bg-[#F59E0B] text-white shadow-xs'
                : 'text-slate-600 hover:text-amber-700'
            }`}
          >
            Đã lưu trữ ({archivedBuildings.length})
          </button>
        </div>
      </div>

      {/* Inline Instant Search (Left) + Add Building Button (Right) */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tên tòa nhà, địa chỉ, quận/phường, chủ nhà..."
            aria-label="Tìm kiếm tòa nhà"
            className="w-full min-w-0 min-h-[42px] pl-9 pr-9 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3] focus:ring-2 focus:ring-[#0FA9B3]/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
              title="Xóa tìm kiếm"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 absolute right-1 top-1/2 -translate-y-1/2"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {canCreateBuilding && (
          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setShowCreateModal(true);
            }}
            className="min-h-[42px] px-3 sm:px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Thêm tòa nhà</span>
          </button>
        )}
      </div>

      {/* Quick District Filter Bar (active tab only) */}
      {lifecycleTab === 'active' && (
        <DistrictFilterBar
          buildings={buildings}
          selectedDistrict={selectedDistrict}
          onSelectDistrict={setSelectedDistrict}
        />
      )}

      {/* Buildings Grid */}
      {lifecycleTab === 'archived' ? (
        filteredArchivedBuildings.length === 0 ? (
          <div className="zin-card p-10 text-center space-y-2.5">
            <Archive className="w-10 h-10 text-[#F59E0B]/70 mx-auto" />
            <h2 className="text-base font-bold text-[#0F292E]">
              {searchQuery.trim()
                ? `Không tìm thấy tòa nhà đã lưu trữ phù hợp với "${searchQuery.trim()}"`
                : 'Chưa có tòa nhà nào đã trả nhà / lưu trữ'}
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Khi Admin kết thúc HĐ / trả nhà trong tab Chủ nhà &amp; HĐ, tòa nhà sẽ được chốt tổng kết gọn và chuyển vào mục này để không làm nặng tốc độ tải dữ liệu hằng ngày.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 min-w-0">
            {filteredArchivedBuildings.map((bld) => {
              const s = bld.archivedSummary;
              const districtLabel = getEffectiveBuildingDistrict(bld);
              const totalCapital = s?.totalCapital ?? Math.max(0, Number(bld.totalCapital) || 0);
              const masterDeposit =
                s?.masterDeposit ?? Math.max(0, Number(bld.masterDeposit) || 0);
              const cumProfit = s?.cumulativeProfit ?? 0;
              const roi = s?.roiPercent ?? null;
              const isLoss = cumProfit < 0;
              const formatIsoVn = (iso?: string) => {
                if (!iso) return '—';
                const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
                return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
              };

              return (
                <article
                  key={bld.id}
                  onClick={() => setInspectingArchivedBuilding(bld)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setInspectingArchivedBuilding(bld);
                    }
                  }}
                  className="zin-card p-4 space-y-3 cursor-pointer hover:border-[#F59E0B]/70 transition-all min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                        {bld.name}
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                        {districtLabel ? `${districtLabel} · ` : ''}
                        {s ? `${formatIsoVn(s.startDate)} → ${formatIsoVn(s.endDate)}` : 'Đã thanh lý'}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap shrink-0">
                      Đã lưu trữ
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold text-slate-500 block">
                        Tổng vốn đầu tư
                      </span>
                      <span className="font-bold text-[#0F292E] truncate block">
                        {formatVND(totalCapital)}
                      </span>
                      <span className="text-[10px] font-semibold text-[#0B8A93] truncate block">
                        Cọc: {formatVND(masterDeposit)}
                      </span>
                    </div>
                    <div
                      className={`rounded-xl border p-2.5 min-w-0 ${
                        isLoss
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-[#E6F7F8]/65 border-[#B2E5E8]'
                      }`}
                    >
                      <span className="text-[10px] font-semibold text-slate-600 block">
                        Lợi nhuận lũy kế
                      </span>
                      <span
                        className={`font-extrabold truncate block ${
                          isLoss ? 'text-rose-600' : 'text-[#0B8A93]'
                        }`}
                      >
                        {cumProfit > 0 ? `+${formatVND(cumProfit)}` : formatVND(cumProfit)}
                      </span>
                      <span
                        className={`text-[10px] font-bold truncate block ${
                          isLoss ? 'text-rose-600' : 'text-[#0B8A93]'
                        }`}
                      >
                        ROI: {roi !== null ? `${roi > 0 ? '+' : ''}${roi.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-[#0B8A93]">
                    <span>Xem tổng kết &amp; lịch sử trọn đời</span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : buildings.length === 0 ? (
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
          {searchQuery.trim() ? (
            <Search className="w-9 h-9 text-[#0FA9B3] mx-auto" />
          ) : (
            <MapPin className="w-9 h-9 text-[#0FA9B3] mx-auto" />
          )}
          <h2 className="text-base font-bold text-[#0F292E]">
            {searchQuery.trim()
              ? `Không tìm thấy tòa nhà phù hợp với "${searchQuery.trim()}"`
              : `Chưa có tòa nhà nào tại ${selectedDistrict === '__unassigned__' ? 'nhóm khác' : selectedDistrict}`}
          </h2>
          <p className="text-sm text-slate-500">
            {searchQuery.trim()
              ? 'Thử tìm theo tên tòa nhà, địa chỉ, quận/phường hoặc chủ nhà khác.'
              : 'Bạn có thể chọn quận khác hoặc bấm nút bên dưới để xem toàn bộ danh sách tòa nhà.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedDistrict('all');
              setSearchQuery('');
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors"
          >
            Xem tất cả tòa nhà ({buildings.length})
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 min-w-0">
          {filteredBuildings.map((bld) => {
            const stat = roomStatsByBuilding.get(bld.id) || { total: 0, vacant: 0, occupied: 0 };
            const occupancyPct =
              stat.total > 0 ? Math.round((stat.occupied / stat.total) * 100) : 0;
            const coverRef =
              bld.images?.[bld.coverImageIndex] || bld.images?.[0] || BUILDING_EXTERIOR_SAMPLE;
            const alerts = getBuildingAlerts(bld);
            const districtLabel = getEffectiveBuildingDistrict(bld);

            const leaseDays = alerts.leaseDaysLeft;
            let leaseBadgeText = 'Chưa có HĐ';
            let leaseBadgeClass = 'bg-[#0F292E]/75 backdrop-blur-xs';

            if (leaseDays !== null) {
              if (leaseDays < 0) {
                leaseBadgeText = `Quá hạn ${Math.abs(leaseDays)}n`;
                leaseBadgeClass = 'bg-rose-600';
              } else if (leaseDays === 0) {
                leaseBadgeText = 'Hết hạn';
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
                className="group zin-card min-w-0 overflow-hidden flex flex-col cursor-pointer hover:border-[#0FA9B3]/60 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
              >
                {/* Compact Cover Image */}
                <div className="h-24 sm:h-28 w-full bg-slate-100 overflow-hidden relative shrink-0">
                  <BuildingCoverImage refOrUrl={coverRef} alt={bld.name} />

                  {/* Top Corner Badges: District (Left) + Lease Status (Right) */}
                  <div className="absolute top-1.5 left-1.5 right-1.5 flex items-start justify-between gap-1 pointer-events-none">
                    {districtLabel ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#0FA9B3]/95 border border-white/75 text-white text-[10px] font-bold shadow-xs truncate max-w-[50%]">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{districtLabel}</span>
                      </span>
                    ) : (
                      <span />
                    )}

                    {canViewLandlordAndLease && (
                      <span
                        title={
                          bld.leaseEnd
                            ? `Hạn hợp đồng nguyên căn: ${formatDateDDMMYY(bld.leaseEnd)}`
                            : 'Chưa nhập ngày hết hạn hợp đồng nguyên căn'
                        }
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-white/75 text-white text-[10px] font-bold shadow-xs tabular-nums whitespace-nowrap shrink-0 max-w-[52%] truncate ${leaseBadgeClass}`}
                      >
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{leaseBadgeText}</span>
                      </span>
                    )}
                  </div>

                  {/* Bottom Corner Badge: Floors */}
                  <div className="absolute bottom-1.5 right-1.5 pointer-events-none">
                    <span className="px-1.5 py-0.5 rounded-md bg-white/95 text-slate-800 text-[10px] font-bold tabular-nums inline-flex items-center gap-0.5 shadow-xs">
                      <Layers className="w-2.5 h-2.5 text-[#0FA9B3] shrink-0" />
                      <span>{bld.totalFloors} tầng</span>
                    </span>
                  </div>
                </div>

                {/* Compact Card Body (all fields preserved) */}
                <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1.5 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    {/* 1. Name + Address */}
                    <div className="min-w-0">
                      <h2 className="text-[13px] sm:text-sm font-bold text-[#0F292E] group-hover:text-[#0FA9B3] transition-colors truncate leading-snug">
                        {bld.name}
                      </h2>
                      <p
                        title={bld.address}
                        className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 min-w-0"
                      >
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{bld.address}</span>
                      </p>
                    </div>

                    {/* 2. Rooms · Vacant (% Occupancy) */}
                    <p
                      title={`${stat.total} phòng · ${stat.vacant} phòng trống · ${occupancyPct}% lấp đầy`}
                      className="text-[11px] font-semibold text-[#0F292E] tabular-nums truncate"
                    >
                      <span>{stat.total} phòng</span>
                      <span className="text-slate-400 font-normal"> · </span>
                      <span className={stat.vacant > 0 ? 'text-[#F59E0B]' : 'text-[#0B8A93]'}>
                        {stat.vacant} trống
                      </span>
                      <span className="text-slate-500 font-medium">
                        {' '}
                        ({occupancyPct}% lấp đầy)
                      </span>
                    </p>

                    {/* 3. PCCC (and Lease Alert if urgent) */}
                    {((canViewLandlordAndLease && Boolean(alerts.leaseAlertLabel)) ||
                      Boolean(alerts.pcccAlertLabel)) && (
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {alerts.pcccAlertLabel && (
                          <div
                            title={alerts.pcccAlertLabel}
                            className={`max-w-full px-1.5 py-0.5 rounded-md border text-[10px] font-semibold flex items-center gap-1 min-w-0 ${
                              alerts.pcccExpiredCount > 0
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <Flame className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{alerts.pcccAlertLabel}</span>
                          </div>
                        )}
                        {canViewLandlordAndLease && alerts.leaseAlertLabel && (
                          <div
                            title={alerts.leaseAlertLabel}
                            className={`max-w-full px-1.5 py-0.5 rounded-md border text-[10px] font-semibold flex items-center gap-1 min-w-0 ${
                              alerts.leaseSeverity === 'danger'
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{alerts.leaseAlertLabel}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 4. Electricity & Water Prices */}
                    <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] sm:text-[11px] text-slate-600 tabular-nums min-w-0">
                      <span className="inline-flex items-center gap-1 min-w-0 truncate">
                        <Zap className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate">{formatVND(bld.defaultElecPrice)}/kWh</span>
                      </span>
                      <span className="inline-flex items-center gap-1 min-w-0 truncate">
                        <Droplets className="w-3 h-3 text-sky-500 shrink-0" />
                        <span className="truncate">{formatBuildingWaterDefaultLabel(bld)}</span>
                      </span>
                    </div>
                  </div>

                  {/* 5. Landlord + Detail Link */}
                  <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] min-w-0">
                    <span className="text-slate-500 truncate inline-flex items-center gap-1 min-w-0">
                      <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {canViewLandlordAndLease
                          ? bld.landlordName
                            ? bld.landlordName
                            : 'Chưa cập nhật chủ nhà'
                          : 'Bảo mật chủ nhà'}
                      </span>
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

      {/* Archived Building Summary & Lazy-Loaded Lifetime History Modal */}
      {inspectingArchivedBuilding && (
        <ArchivedBuildingReportModal
          building={inspectingArchivedBuilding}
          onClose={() => setInspectingArchivedBuilding(null)}
          onOpenBuildingProfile={(bld) => {
            setInspectingArchivedBuilding(null);
            setActiveBuildingId(bld.id);
          }}
        />
      )}

      {/* Building Detail Modal */}
      {syncedActiveBuilding && (
        <BuildingDetailModal
          building={syncedActiveBuilding}
          roomCount={
            syncedActiveBuilding.archivedSummary?.roomCount ??
            roomStatsByBuilding.get(syncedActiveBuilding.id)?.total ??
            0
          }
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
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-slate-700 truncate">
                      Ngày nhận bàn giao / Bắt đầu vận hành
                    </label>
                    {normalizeHandoverDate(bHandoverDate) && (
                      <span className="text-[10px] font-bold text-[#0B8A93] bg-[#E6F7F8] px-1.5 py-0.5 rounded tabular-nums shrink-0">
                        {formatDateDdMmYy(bHandoverDate)}
                      </span>
                    )}
                  </div>
                  <input
                    type="date"
                    value={bHandoverDate}
                    onChange={(e) => setBHandoverDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 truncate">
                    Ngày thu tiền (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={bBillingDay}
                    onChange={(e) => setBBillingDay(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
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
    </div>
  );
}
