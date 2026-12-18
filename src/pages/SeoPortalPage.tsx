import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Building2,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Droplets,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  Megaphone,
  ParkingCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import {
  ACCOUNT_ROLE_META,
  AccountStatus,
  Building,
  BuildingScopeMode,
  Room,
  StaffAccount,
  foldVietnameseText,
  formatBuildingWaterDefaultLabel,
  formatVND,
  getDefaultFloorLabel,
  getEffectiveBuildingDistrict,
  getEffectiveBuildingFloors,
  getEffectiveRoomSeoCommission,
  getRoomSeoAvailability,
  getRoomSeoImages,
  isRoomNewlyUpdatedForSeo,
  isSeoRestrictedAccount,
  isSeoTeamLeader,
  resolveRoomWaterConfig,
} from '../types';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { triggerBrowserDownload } from '../lib/documentStorage';

type SeoPortalSubTab = 'listings' | 'team' | 'profile';

type SeoPriceFilter = 'all' | 'under_4m' | '4m_to_6m' | 'over_6m';
type SeoAvailabilityFilter = 'all' | 'vacant_now' | 'expiring_soon';

interface SeoVacantRoomPublic {
  id: string;
  buildingId: string;
  code: string;
  floor: number;
  floorLabel: string;
  sortOrder?: number;
  area: number;
  rentPrice: number;
  waterLabel: string;
  hasCustomWater: boolean;
  serviceFee: number;
  images: string[];
  description: string;
  seoCommission: string;
  seoUpdatedAt: string;
  isNew: boolean;
  seoKind: 'vacant' | 'expiring_soon';
  daysLeft: number | null;
  availableFromDisplay: string;
}

interface SeoBuildingPublicGroup {
  id: string;
  name: string;
  address: string;
  district: string;
  elecPrice: number;
  waterLabel: string;
  serviceFee: number;
  parkingFee: number;
  freeVehiclesPerRoom: number;
  amenitiesNote: string;
  seoCommission: string;
  images: string[];
  latestSeoUpdatedAt: string;
  rooms: SeoVacantRoomPublic[];
}

function formatWaterUnit(mode: 'meter' | 'per_person' | 'per_room', price: number): string {
  if (mode === 'per_person') return `${formatVND(price)}/người`;
  if (mode === 'per_room') return `${formatVND(price)}/phòng`;
  return `${formatVND(price)}/m³`;
}

function sanitizeBuildingParkingLabel(
  parkingFee: number,
  freeVehiclesPerRoom: number
): string {
  if (freeVehiclesPerRoom > 0 && parkingFee > 0) {
    return `Miễn phí ${freeVehiclesPerRoom} xe · Thêm ${formatVND(parkingFee)}/xe`;
  }
  if (freeVehiclesPerRoom > 0 && parkingFee <= 0) {
    return `Miễn phí ${freeVehiclesPerRoom} xe`;
  }
  if (parkingFee <= 0) {
    return 'Miễn phí';
  }
  return `${formatVND(parkingFee)}/xe`;
}

function formatSeoRelativeTime(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 5) return 'Vừa cập nhật';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays <= 2) return `${diffDays} ngày trước`;
  return '';
}

export function SeoPortalPage() {
  const {
    buildings,
    rooms,
    activeAccount,
    activePermissions,
    seoTeamMembers,
    saveSeoTeamMember,
    toggleSeoTeamMemberStatus,
    deleteSeoTeamMember,
    updateMyAccountProfile,
    showToast,
  } = useStore();

  const isLeader = isSeoTeamLeader(activeAccount);
  const isSeoUser = isSeoRestrictedAccount(activeAccount, activePermissions);

  const [portalTab, setPortalTab] = useState<SeoPortalSubTab>('listings');

  useEffect(() => {
    setPortalTab('listings');
  }, [activeAccount.id, activeAccount.role]);

  const effectivePortalTab: SeoPortalSubTab =
    portalTab === 'team' && !isLeader
      ? 'listings'
      : portalTab === 'profile' && !isSeoUser
        ? 'listings'
        : portalTab;

  const [searchText, setSearchText] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().seoDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().seoBuilding || 'all'
  );
  const [priceFilter, setPriceFilter] = useState<SeoPriceFilter>(
    () => (loadPersistedNavState().seoPrice as SeoPriceFilter) || 'all'
  );
  const [availabilityFilter, setAvailabilityFilter] =
    useState<SeoAvailabilityFilter>('all');
  const [onlyNewFilter, setOnlyNewFilter] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [copiedBuildingId, setCopiedBuildingId] = useState<string | null>(null);
  const [activePhotoIndexByRoom, setActivePhotoIndexByRoom] = useState<Record<string, number>>({});
  const [failedImageKeys, setFailedImageKeys] = useState<Record<string, boolean>>({});
  const [downloadingRoomId, setDownloadingRoomId] = useState<string | null>(null);
  const [previewGallery, setPreviewGallery] = useState<{
    images: string[];
    index: number;
    title: string;
    subtitle: string;
    roomCode: string;
  } | null>(null);

  useEffect(() => {
    updatePersistedNavState({
      seoDistrict: selectedDistrict,
      seoBuilding: selectedBuildingId,
      seoPrice: priceFilter,
    });
  }, [selectedDistrict, selectedBuildingId, priceFilter]);

  /**
   * STRICT SANITIZATION & REAL-TIME VISIBILITY LAYER:
   * - Only shows buildings within the user's scoped `buildings` list.
   * - Shows vacant rooms (`seoEnabled !== false`) AND occupied/expiring rooms at ≤ 23 days
   *   when neither `renewalConfirmed` nor `newTenantDeposited` is set.
   * - Automatically strips tenant details, contracts, debt/overdue alerts,
   *   residence records, landlord info, and internal financials.
   */
  const { allVacantBuildingGroups, districtSourceBuildings } = useMemo(() => {
    const buildingById = new Map<string, Building>(buildings.map((b) => [b.id, b]));
    const seoRoomsByBuilding = new Map<
      string,
      Array<{ room: Room; seoKind: 'vacant' | 'expiring_soon'; daysLeft: number | null; availableFromDisplay: string }>
    >();

    rooms.forEach((room) => {
      if (!buildingById.has(room.buildingId)) return;
      const seoAvail = getRoomSeoAvailability(room);
      if (!seoAvail.available || seoAvail.kind === 'none') return;
      const bucket = seoRoomsByBuilding.get(room.buildingId) || [];
      bucket.push({
        room,
        seoKind: seoAvail.kind,
        daysLeft: seoAvail.daysLeft,
        availableFromDisplay: seoAvail.availableFromDisplay,
      });
      seoRoomsByBuilding.set(room.buildingId, bucket);
    });

    const groups: SeoBuildingPublicGroup[] = [];
    const sourceBuildingsWithVacants: Building[] = [];

    seoRoomsByBuilding.forEach((rawEntries, buildingId) => {
      const bld = buildingById.get(buildingId);
      if (!bld || rawEntries.length === 0) return;

      sourceBuildingsWithVacants.push(bld);

      const effectiveFloors = getEffectiveBuildingFloors(
        bld,
        rawEntries.map((entry) => entry.room)
      );
      const floorLabelMap = new Map<number, string>(
        effectiveFloors.map((f) => [f.floor, f.name])
      );

      const buildingWaterLabel = formatBuildingWaterDefaultLabel(bld);
      const elecPrice = Math.max(0, Number(bld.defaultElecPrice ?? 3800) || 0);
      const buildingServiceFee = Math.max(0, Number(bld.defaultServiceFee ?? 0) || 0);
      const parkingFee = Math.max(
        0,
        Number(bld.vehicleFee ?? bld.defaultParkingFee ?? 0) || 0
      );
      const freeVehiclesPerRoom = Math.max(
        0,
        Math.round(Number(bld.freeVehiclesPerRoom ?? 0) || 0)
      );

      const sanitizedRooms: SeoVacantRoomPublic[] = rawEntries
        .map(({ room: r, seoKind, daysLeft, availableFromDisplay }) => {
          const waterCfg = resolveRoomWaterConfig(r, bld);
          const hasCustomWater = waterCfg.isCustomMode || waterCfg.isCustomPrice;
          const roomWaterLabel = hasCustomWater
            ? formatWaterUnit(waterCfg.mode, waterCfg.unitPrice)
            : buildingWaterLabel;

          return {
            id: r.id,
            buildingId: r.buildingId,
            code: r.code,
            floor: r.floor,
            floorLabel: floorLabelMap.get(r.floor) || getDefaultFloorLabel(r.floor),
            sortOrder: r.sortOrder,
            area: Math.max(0, Number(r.area) || 0),
            rentPrice: Math.max(0, Number(r.rentPrice) || 0),
            waterLabel: roomWaterLabel,
            hasCustomWater,
            serviceFee:
              r.serviceFee !== undefined && r.serviceFee !== null && r.serviceFee >= 0
                ? Number(r.serviceFee)
                : buildingServiceFee,
            images: getRoomSeoImages(r, bld),
            description: (r.description || '').trim(),
            seoCommission: getEffectiveRoomSeoCommission(r, bld),
            seoUpdatedAt: (r.seoUpdatedAt || '').trim(),
            isNew: isRoomNewlyUpdatedForSeo(r, 48),
            seoKind,
            daysLeft,
            availableFromDisplay,
          };
        })
        .sort((a, b) => {
          // Urgent expiring-soon rooms sorted nearest-first; vacant rooms sorted by Mới / update time
          if (a.seoKind !== b.seoKind) {
            return a.seoKind === 'vacant' ? -1 : 1;
          }
          if (a.seoKind === 'expiring_soon' && b.seoKind === 'expiring_soon') {
            const aDays = a.daysLeft ?? Number.MAX_SAFE_INTEGER;
            const bDays = b.daysLeft ?? Number.MAX_SAFE_INTEGER;
            if (aDays !== bDays) return aDays - bDays;
          }
          if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
          if (a.seoUpdatedAt !== b.seoUpdatedAt) {
            return b.seoUpdatedAt.localeCompare(a.seoUpdatedAt);
          }
          if (a.floor !== b.floor) return a.floor - b.floor;
          const aOrder =
            typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
          const bOrder =
            typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
          if (aOrder !== bOrder) return aOrder - bOrder;
          return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
        });

      const latestSeoUpdatedAt = sanitizedRooms.reduce(
        (latest, rm) => (rm.seoUpdatedAt > latest ? rm.seoUpdatedAt : latest),
        ''
      );

      const rawBuildingImages = Array.isArray(bld.images)
        ? bld.images.map((u) => (u || '').trim()).filter(Boolean)
        : [];
      const coverIdx = Math.min(
        Math.max(0, Number(bld.coverImageIndex) || 0),
        Math.max(0, rawBuildingImages.length - 1)
      );
      const orderedBuildingImages =
        rawBuildingImages.length > 1 && coverIdx > 0
          ? [
              rawBuildingImages[coverIdx],
              ...rawBuildingImages.filter((_, idx) => idx !== coverIdx),
            ]
          : rawBuildingImages;

      groups.push({
        id: bld.id,
        name: bld.name || 'Zin Home',
        address: (bld.address || '').trim(),
        district: getEffectiveBuildingDistrict(bld),
        elecPrice,
        waterLabel: buildingWaterLabel,
        serviceFee: buildingServiceFee,
        parkingFee,
        freeVehiclesPerRoom,
        amenitiesNote: (bld.operationNote || '').trim(),
        seoCommission: (bld.seoCommission || '').trim(),
        images: orderedBuildingImages,
        latestSeoUpdatedAt,
        rooms: sanitizedRooms,
      });
    });

    groups.sort((a, b) => {
      const aHasNew = a.rooms.some((r) => r.isNew);
      const bHasNew = b.rooms.some((r) => r.isNew);
      if (aHasNew !== bHasNew) return aHasNew ? -1 : 1;
      if (a.latestSeoUpdatedAt !== b.latestSeoUpdatedAt) {
        return b.latestSeoUpdatedAt.localeCompare(a.latestSeoUpdatedAt);
      }
      return a.name.localeCompare(b.name, 'vi', { numeric: true, sensitivity: 'base' });
    });

    return {
      allVacantBuildingGroups: groups,
      districtSourceBuildings: sourceBuildingsWithVacants,
    };
  }, [buildings, rooms]);

  const { totalNewRoomsCount, totalVacantNowCount, totalExpiringSoonCount } = useMemo(() => {
    let newCount = 0;
    let vacantNow = 0;
    let expiringSoon = 0;
    allVacantBuildingGroups.forEach((g) => {
      g.rooms.forEach((r) => {
        if (r.isNew) newCount += 1;
        if (r.seoKind === 'expiring_soon') {
          expiringSoon += 1;
        } else {
          vacantNow += 1;
        }
      });
    });
    return {
      totalNewRoomsCount: newCount,
      totalVacantNowCount: vacantNow,
      totalExpiringSoonCount: expiringSoon,
    };
  }, [allVacantBuildingGroups]);

  const districtMatchedGroups = useMemo(() => {
    if (selectedDistrict === 'all') return allVacantBuildingGroups;
    if (selectedDistrict === '__unassigned__') {
      return allVacantBuildingGroups.filter((g) => !g.district);
    }
    return allVacantBuildingGroups.filter((g) => g.district === selectedDistrict);
  }, [allVacantBuildingGroups, selectedDistrict]);

  useEffect(() => {
    if (
      selectedBuildingId !== 'all' &&
      !districtMatchedGroups.some((g) => g.id === selectedBuildingId)
    ) {
      setSelectedBuildingId('all');
    }
  }, [districtMatchedGroups, selectedBuildingId]);

  const filteredGroups = useMemo(() => {
    const queryFolded = foldVietnameseText(searchText.trim());

    return districtMatchedGroups
      .filter((group) => {
        if (selectedBuildingId !== 'all' && group.id !== selectedBuildingId) {
          return false;
        }
        return true;
      })
      .map((group) => {
        const buildingMatchesQuery =
          !queryFolded ||
          foldVietnameseText(group.name).includes(queryFolded) ||
          foldVietnameseText(group.address).includes(queryFolded) ||
          foldVietnameseText(group.district).includes(queryFolded) ||
          foldVietnameseText(group.amenitiesNote).includes(queryFolded);

        const matchingRooms = group.rooms.filter((room) => {
          if (availabilityFilter === 'vacant_now' && room.seoKind !== 'vacant') {
            return false;
          }
          if (availabilityFilter === 'expiring_soon' && room.seoKind !== 'expiring_soon') {
            return false;
          }
          if (onlyNewFilter && !room.isNew) return false;
          if (priceFilter === 'under_4m' && room.rentPrice >= 4_000_000) return false;
          if (
            priceFilter === '4m_to_6m' &&
            (room.rentPrice < 4_000_000 || room.rentPrice > 6_000_000)
          ) {
            return false;
          }
          if (priceFilter === 'over_6m' && room.rentPrice <= 6_000_000) return false;

          if (!queryFolded || buildingMatchesQuery) return true;

          return (
            foldVietnameseText(room.code).includes(queryFolded) ||
            foldVietnameseText(room.floorLabel).includes(queryFolded) ||
            foldVietnameseText(room.description).includes(queryFolded)
          );
        });

        const sortedMatchingRooms =
          availabilityFilter === 'expiring_soon'
            ? [...matchingRooms].sort(
                (a, b) =>
                  (a.daysLeft ?? Number.MAX_SAFE_INTEGER) -
                  (b.daysLeft ?? Number.MAX_SAFE_INTEGER)
              )
            : matchingRooms;

        return {
          ...group,
          rooms: sortedMatchingRooms,
        };
      })
      .filter((group) => group.rooms.length > 0);
  }, [
    districtMatchedGroups,
    selectedBuildingId,
    availabilityFilter,
    priceFilter,
    onlyNewFilter,
    searchText,
  ]);

  const summary = useMemo(() => {
    let totalVacant = 0;
    let minRent: number | null = null;
    filteredGroups.forEach((group) => {
      totalVacant += group.rooms.length;
      group.rooms.forEach((room) => {
        if (room.rentPrice > 0 && (minRent === null || room.rentPrice < minRent)) {
          minRent = room.rentPrice;
        }
      });
    });
    return {
      totalVacant,
      buildingCount: filteredGroups.length,
      minRent,
    };
  }, [filteredGroups]);

  // Tenant-facing listing copy: STRICTLY strips commission/hot bonus
  const handleCopyRoomListing = async (
    group: SeoBuildingPublicGroup,
    room: SeoVacantRoomPublic
  ) => {
    const parkingText = sanitizeBuildingParkingLabel(
      group.parkingFee,
      group.freeVehiclesPerRoom
    );
    const serviceFeeValue = room.serviceFee > 0 ? room.serviceFee : group.serviceFee;
    const serviceText =
      serviceFeeValue > 0 ? `${formatVND(serviceFeeValue)}/tháng` : 'Miễn phí';

    const isExpiringSoon = room.seoKind === 'expiring_soon' && room.daysLeft !== null;
    const moveInLine = isExpiringSoon
      ? `Thời gian nhận phòng: Từ ngày ${room.availableFromDisplay} (còn ${room.daysLeft} ngày)`
      : null;

    const lines = [
      isExpiringSoon
        ? `CHO THUÊ PHÒNG SẮP TRỐNG ${room.code} — ${group.name}`
        : `CHO THUÊ PHÒNG TRỐNG ${room.code} — ${group.name}`,
      group.address ? `Địa chỉ: ${group.address}` : null,
      moveInLine,
      `Vị trí & Diện tích: ${room.floorLabel}${room.area > 0 ? ` · ${room.area} m²` : ''}`,
      `Giá thuê: ${formatVND(room.rentPrice)}/tháng`,
      `Phí dịch vụ chuẩn: Điện ${formatVND(group.elecPrice)}/kWh · Nước ${room.waterLabel} · Dịch vụ ${serviceText} · Gửi xe ${parkingText}`,
      `Nội thất & Tiện ích: ${
        room.description ||
        group.amenitiesNote ||
        'Phòng sạch đẹp, thoáng mát, khóa vân tay an ninh, giờ giấc tự do.'
      }`,
      `Liên hệ xem phòng trực tiếp ngay hôm nay!`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedRoomId(room.id);
      showToast(`Đã copy tin chuẩn SEO phòng ${room.code} (đã ẩn hoa hồng)`);
      setTimeout(() => {
        setCopiedRoomId((prev) => (prev === room.id ? null : prev));
      }, 2200);
    } catch {
      showToast('Không thể truy cập bộ nhớ tạm trên trình duyệt này');
    }
  };

  const handleCopyBuildingListing = async (group: SeoBuildingPublicGroup) => {
    const parkingText = sanitizeBuildingParkingLabel(
      group.parkingFee,
      group.freeVehiclesPerRoom
    );
    const serviceText =
      group.serviceFee > 0 ? `${formatVND(group.serviceFee)}/phòng` : 'Miễn phí';

    const roomLines = group.rooms.map((r) => {
      const details = [
        r.floorLabel,
        r.area > 0 ? `${r.area} m²` : null,
        `${formatVND(r.rentPrice)}/tháng`,
        r.seoKind === 'expiring_soon' && r.daysLeft !== null
          ? `Nhận phòng từ ${r.availableFromDisplay} (còn ${r.daysLeft} ngày)`
          : 'Ở ngay',
      ]
        .filter(Boolean)
        .join(' · ');
      const desc = r.description ? ` — ${r.description}` : '';
      return `• Phòng ${r.code}: ${details}${desc}`;
    });

    const lines = [
      `DANH SÁCH PHÒNG TRỐNG — ${group.name} (${group.rooms.length} phòng)`,
      group.address ? `Địa chỉ: ${group.address}` : null,
      `Phí dịch vụ chuẩn: Điện ${formatVND(group.elecPrice)}/kWh · Nước ${group.waterLabel} · Dịch vụ ${serviceText} · Gửi xe ${parkingText}`,
      group.amenitiesNote ? `Tiện ích tòa nhà: ${group.amenitiesNote}` : null,
      `--------------------------------`,
      ...roomLines,
      `--------------------------------`,
      `Inbox / gọi ngay để giữ phòng đẹp & hẹn lịch xem trực tiếp!`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedBuildingId(group.id);
      showToast(`Đã copy tin tổng hợp ${group.name}`);
      setTimeout(() => {
        setCopiedBuildingId((prev) => (prev === group.id ? null : prev));
      }, 2200);
    } catch {
      showToast('Không thể truy cập bộ nhớ tạm trên trình duyệt này');
    }
  };

  const handleDownloadRoomImages = async (
    room: SeoVacantRoomPublic,
    selectedOnlyIndex?: number
  ) => {
    if (room.images.length === 0) return;
    setDownloadingRoomId(room.id);
    try {
      const targets =
        selectedOnlyIndex !== undefined && room.images[selectedOnlyIndex]
          ? [{ url: room.images[selectedOnlyIndex], idx: selectedOnlyIndex }]
          : room.images.map((url, idx) => ({ url, idx }));

      let downloaded = 0;
      for (const item of targets) {
        const safeCode = room.code.replace(/[^a-zA-Z0-9_-]/g, '');
        const ok = await triggerBrowserDownload(
          item.url,
          `zinhome-${safeCode}-anh-${item.idx + 1}.jpg`
        );
        if (ok) downloaded += 1;
        if (targets.length > 1) {
          await new Promise((r) => setTimeout(r, 180));
        }
      }
      showToast(
        downloaded > 1
          ? `Đã tải ${downloaded} ảnh phòng ${room.code}`
          : downloaded === 1
            ? `Đã tải ảnh phòng ${room.code}`
            : 'Không thể tải ảnh từ nguồn này'
      );
    } finally {
      setDownloadingRoomId(null);
    }
  };

  const hasActiveFilters =
    searchText.trim().length > 0 ||
    selectedDistrict !== 'all' ||
    selectedBuildingId !== 'all' ||
    priceFilter !== 'all' ||
    availabilityFilter !== 'all' ||
    onlyNewFilter;

  const roleMeta = ACCOUNT_ROLE_META[activeAccount.role];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="zin-card p-4 sm:p-5 bg-gradient-to-br from-[#E6F7F8]/75 via-white to-[#FEF3C7]/25 border-[#B2E5E8] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0FA9B3] text-white flex items-center justify-center shadow-[0_6px_18px_rgba(15,169,179,0.28)] shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F292E]">
                  Thông tin SEO
                </h1>
                <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#B45309] text-[11px] font-bold">
                  Đồng bộ nguồn hàng thực tế
                </span>
                {isSeoUser && (
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${roleMeta.badgeClass}`}
                  >
                    {roleMeta.label}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Nguồn hàng phòng trống đang mở đẩy SEO kèm ảnh tòa nhà, bộ ảnh phòng HD, hoa hồng/thưởng nóng nội bộ và nút Copy tin chuẩn (tự động ẩn hoa hồng khi gửi khách).
              </p>
            </div>
          </div>

          {/* Public Vacant Metrics */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0">
            <div className="rounded-xl bg-white border border-[#D9EFF1] px-3 py-2 text-center min-w-[92px]">
              <span className="block text-[11px] font-medium text-slate-500">
                Đang mở SEO
              </span>
              <span className="block text-lg sm:text-xl font-bold text-[#0FA9B3] tabular-nums">
                {summary.totalVacant}
              </span>
            </div>
            <div className="rounded-xl bg-white border border-[#D9EFF1] px-3 py-2 text-center min-w-[92px]">
              <span className="block text-[11px] font-medium text-slate-500">
                Tòa còn trống
              </span>
              <span className="block text-lg sm:text-xl font-bold text-[#0F292E] tabular-nums">
                {summary.buildingCount}
              </span>
            </div>
            <div className="rounded-xl bg-white border border-[#D9EFF1] px-3 py-2 text-center min-w-[104px]">
              <span className="block text-[11px] font-medium text-slate-500">
                Giá từ
              </span>
              <span className="block text-sm sm:text-base font-bold text-[#F59E0B] tabular-nums mt-0.5 truncate">
                {summary.minRent !== null ? formatVND(summary.minRent) : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {effectivePortalTab === 'team' && isLeader ? (
        <SeoTeamManagementSection
          leaderAccount={activeAccount}
          scopedBuildings={buildings}
          members={seoTeamMembers}
          onSaveMember={saveSeoTeamMember}
          onToggleStatus={toggleSeoTeamMemberStatus}
          onDeleteMember={deleteSeoTeamMember}
        />
      ) : effectivePortalTab === 'profile' && isSeoUser ? (
        <SeoPersonalProfileSection
          account={activeAccount}
          scopedBuildings={buildings}
          onSaveProfile={updateMyAccountProfile}
        />
      ) : (
        <>

      {/* Search & Public Filters: District -> Building -> Price */}
      <div className="zin-card p-4 space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm mã phòng, tên tòa nhà, đường/quận, nội thất..."
              className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="md:col-span-7 flex flex-wrap items-center gap-2">
            <select
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              aria-label="Chọn tòa nhà"
              className="flex-1 min-w-[180px] min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">
                Tất cả tòa nhà ({districtMatchedGroups.length})
              </option>
              {districtMatchedGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.rooms.length} trống)
                </option>
              ))}
            </select>

            <select
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value as SeoPriceFilter)}
              aria-label="Lọc theo tầm giá thuê"
              className="flex-1 min-w-[155px] min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả mức giá</option>
              <option value="under_4m">Dưới 4 triệu / tháng</option>
              <option value="4m_to_6m">Từ 4 - 6 triệu / tháng</option>
              <option value="over_6m">Trên 6 triệu / tháng</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlyNewFilter((v) => !v)}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                onlyNewFilter
                  ? 'bg-[#F59E0B] border-[#F59E0B] text-white'
                  : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Mới ({totalNewRoomsCount})</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setSelectedDistrict('all');
                  setSelectedBuildingId('all');
                  setPriceFilter('all');
                  setAvailabilityFilter('all');
                  setOnlyNewFilter(false);
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Đặt lại
              </button>
            )}
          </div>
        </div>

        {/* Availability Filter: Trống ngay vs Sắp trống (≤ 23 ngày) */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
            Tình trạng:
          </span>
          <button
            type="button"
            onClick={() => setAvailabilityFilter('all')}
            className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              availabilityFilter === 'all'
                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
            }`}
          >
            Tất cả ({totalVacantNowCount + totalExpiringSoonCount})
          </button>
          <button
            type="button"
            onClick={() => setAvailabilityFilter('vacant_now')}
            className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              availabilityFilter === 'vacant_now'
                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                : 'bg-[#E6F7F8]/60 border-[#B2E5E8] text-[#0B8A93] hover:bg-[#E6F7F8]'
            }`}
          >
            Trống ngay ({totalVacantNowCount})
          </button>
          <button
            type="button"
            onClick={() => setAvailabilityFilter('expiring_soon')}
            className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
              availabilityFilter === 'expiring_soon'
                ? 'bg-[#F59E0B] border-[#F59E0B] text-white'
                : 'bg-[#FEF3C7]/75 border-[#F59E0B]/45 text-[#92400E] hover:bg-[#FEF3C7]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Sắp trống ({totalExpiringSoonCount})</span>
          </button>
        </div>

        {districtSourceBuildings.length > 0 && (
          <div className="pt-1 border-t border-slate-100">
            <DistrictFilterBar
              buildings={districtSourceBuildings}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={(d) => {
                setSelectedDistrict(d);
                setSelectedBuildingId('all');
              }}
              compact
            />
          </div>
        )}
      </div>

      {/* Building Vacant Listings */}
      {filteredGroups.length === 0 ? (
        <div className="zin-card p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <Home className="w-6 h-6" />
          </div>
          <h2 className="text-base sm:text-lg font-bold text-[#0F292E]">
            {allVacantBuildingGroups.length === 0
              ? 'Hiện tại chưa có phòng trống nào mở cho SEO'
              : 'Không có phòng trống khớp bộ lọc'}
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {allVacantBuildingGroups.length === 0
              ? 'Hệ thống đồng bộ thời gian thực từ Quản lý Tòa nhà. Ngay khi quản lý mở phòng trống hoặc nhập nguồn hàng mới, danh sách sẽ tự động xuất hiện tại đây.'
              : 'Thử xóa bộ lọc quận, tòa nhà, mức giá, thẻ Mới hoặc từ khóa để xem toàn bộ nguồn hàng đang mở.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchText('');
                setSelectedDistrict('all');
                setSelectedBuildingId('all');
                setPriceFilter('all');
                setAvailabilityFilter('all');
                setOnlyNewFilter(false);
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors"
            >
              Xem tất cả nguồn hàng SEO
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {filteredGroups.map((group) => {
            const isBuildingCopied = copiedBuildingId === group.id;
            const parkingSummary = sanitizeBuildingParkingLabel(
              group.parkingFee,
              group.freeVehiclesPerRoom
            );

            return (
              <section
                key={group.id}
                aria-label={group.name}
                className="zin-card p-4 sm:p-5 space-y-4"
              >
                {/* Building Header + Copy All */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 pb-3.5 border-b border-[#E8F4F5]">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0 mt-0.5">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base sm:text-lg font-bold text-[#0F292E] leading-snug">
                          {group.name}
                        </h2>
                        {group.district && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] font-semibold text-[#0B8A93]">
                            {group.district}
                          </span>
                        )}
                        <span className="px-2.5 py-0.5 rounded-md bg-[#FEF3C7]/85 border border-[#F59E0B]/40 text-[#B45309] text-xs font-bold tabular-nums">
                          {(() => {
                            const vCount = group.rooms.filter((rm) => rm.seoKind === 'vacant').length;
                            const eCount = group.rooms.length - vCount;
                            if (vCount > 0 && eCount > 0) {
                              return `${vCount} trống ngay · ${eCount} sắp trống`;
                            }
                            if (eCount > 0) {
                              return `${eCount} phòng sắp trống`;
                            }
                            return `${vCount} phòng trống`;
                          })()}
                        </span>
                      </div>
                      {group.address && (
                        <p className="text-xs sm:text-sm text-slate-600 flex items-start gap-1.5 leading-relaxed">
                          <MapPin className="w-4 h-4 text-[#0FA9B3] shrink-0 mt-0.5" />
                          <span>{group.address}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyBuildingListing(group)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start ${
                      isBuildingCopied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#FEF3C7]/80 hover:bg-[#FEF3C7] border border-[#F59E0B]/45 text-[#92400E]'
                    }`}
                  >
                    {isBuildingCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Đã copy tin tòa nhà</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy tin cả tòa ({group.rooms.length})</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Building Photos Strip (if available) */}
                {group.images.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Hình ảnh tòa nhà ({group.images.length} ảnh)
                    </span>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {group.images.map((bImg, bIdx) => (
                        <button
                          key={`${group.id}_bimg_${bIdx}`}
                          type="button"
                          onClick={() =>
                            setPreviewGallery({
                              images: group.images,
                              index: bIdx,
                              title: `Hình ảnh tòa nhà — ${group.name}`,
                              subtitle: group.address || group.district || 'Zin Home',
                              roomCode: group.name.replace(/\s+/g, '_'),
                            })
                          }
                          className="relative w-28 h-20 sm:w-32 sm:h-22 rounded-xl overflow-hidden border border-[#D9EFF1] hover:border-[#0FA9B3] shrink-0 group transition-all"
                          aria-label={`Xem ảnh tòa nhà ${group.name} (${bIdx + 1})`}
                        >
                          <img
                            src={bImg}
                            alt={`${group.name} - ảnh ${bIdx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          {bIdx === 0 && (
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#0F292E]/75 text-white text-[9px] font-semibold">
                              Ảnh tòa
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Building Standard Service Fee Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] text-slate-500">Giá điện</span>
                      <span className="block text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums truncate">
                        {formatVND(group.elecPrice)}/kWh
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Droplets className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] text-slate-500">Giá nước chuẩn</span>
                      <span className="block text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums truncate">
                        {group.waterLabel}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Wrench className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] text-slate-500">Phí dịch vụ / QL</span>
                      <span className="block text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums truncate">
                        {group.serviceFee > 0
                          ? `${formatVND(group.serviceFee)}/phòng`
                          : 'Miễn phí'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0">
                      <ParkingCircle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] text-slate-500">Gửi xe</span>
                      <span className="block text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums truncate">
                        {parkingSummary}
                      </span>
                    </div>
                  </div>
                </div>

                {group.amenitiesNote && (
                  <div className="rounded-xl bg-[#E6F7F8]/55 border border-[#B2E5E8]/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#0F292E]">
                    <Sparkles className="w-4 h-4 text-[#0FA9B3] shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      <span className="font-bold text-[#0B8A93]">Tiện ích chung tòa nhà: </span>
                      <span>{group.amenitiesNote}</span>
                    </div>
                  </div>
                )}

                {group.seoCommission && (
                  <div className="rounded-xl bg-[#FEF3C7]/75 border border-[#F59E0B]/45 px-3.5 py-2.5 flex items-start gap-2 text-xs">
                    <Award className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                    <div className="min-w-0 leading-relaxed">
                      <span className="font-extrabold uppercase tracking-wider text-[10px] text-[#92400E] mr-1.5">
                        Hoa hồng & Thưởng nóng tòa nhà (Nội bộ SEO):
                      </span>
                      <span className="font-bold text-[#78350F]">{group.seoCommission}</span>
                    </div>
                  </div>
                )}

                {/* Vacant Room Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {group.rooms.map((room) => {
                    const isCopied = copiedRoomId === room.id;
                    const activePhotoIdx = Math.min(
                      activePhotoIndexByRoom[room.id] || 0,
                      Math.max(0, room.images.length - 1)
                    );
                    const activePhotoUrl = room.images[activePhotoIdx] || '';
                    const failKey = `${room.id}_${activePhotoIdx}`;
                    const imgFailed = failedImageKeys[failKey] || !activePhotoUrl;
                    const hasCustomService =
                      room.serviceFee !== group.serviceFee && room.serviceFee >= 0;
                    const relativeUpdatedLabel = formatSeoRelativeTime(room.seoUpdatedAt);

                    return (
                      <article
                        key={room.id}
                        className={`rounded-2xl border bg-white overflow-hidden flex flex-col justify-between shadow-[0_2px_10px_rgba(15,41,46,0.03)] transition-colors ${
                          room.isNew
                            ? 'border-[#F59E0B]/70 ring-1 ring-[#F59E0B]/20'
                            : 'border-[#D9EFF1] hover:border-[#0FA9B3]/60'
                        }`}
                      >
                        <div>
                          {/* HD Room Photo Carousel */}
                          <div className="relative h-48 w-full bg-slate-100 overflow-hidden group">
                            {!imgFailed ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewGallery({
                                    images: room.images,
                                    index: activePhotoIdx,
                                    title: `Phòng ${room.code} — ${group.name}`,
                                    subtitle: `${room.floorLabel}${
                                      room.area > 0 ? ` · ${room.area} m²` : ''
                                    } · ${formatVND(room.rentPrice)}/tháng`,
                                    roomCode: room.code,
                                  })
                                }
                                className="w-full h-full block text-left focus:outline-none"
                                aria-label={`Phóng to bộ ảnh phòng ${room.code}`}
                              >
                                <img
                                  src={activePhotoUrl}
                                  alt={`Ảnh phòng ${room.code} - ${group.name}`}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedImageKeys((prev) => ({
                                      ...prev,
                                      [failKey]: true,
                                    }))
                                  }
                                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                />
                                <span className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg bg-[#0F292E]/65 text-white flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity">
                                  <Maximize2 className="w-4 h-4" />
                                </span>
                              </button>
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-[#E6F7F8] to-[#F4FAFB] flex flex-col items-center justify-center gap-1.5 text-slate-400">
                                <Building2 className="w-8 h-8 text-[#0FA9B3]/55" />
                                <span className="text-xs font-semibold text-slate-500">
                                  Phòng {room.code} (chưa có ảnh)
                                </span>
                              </div>
                            )}

                            {/* Top-left New / Expiring / Photo Count Badges */}
                            <div className="absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-center gap-1.5 pointer-events-none">
                              {room.seoKind === 'expiring_soon' && room.daysLeft !== null ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F59E0B] text-white text-[11px] font-extrabold shadow-sm tabular-nums">
                                  <CalendarClock className="w-3 h-3" />
                                  <span>Sắp trống · Còn {room.daysLeft} ngày</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0FA9B3] text-white text-[11px] font-extrabold shadow-sm">
                                  <span>Trống ngay</span>
                                </span>
                              )}
                              {room.isNew && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0F292E]/85 text-[#FDE68A] text-[10px] font-extrabold shadow-sm">
                                  <Sparkles className="w-3 h-3" />
                                  <span>Mới</span>
                                </span>
                              )}
                              {room.images.length > 1 && (
                                <span className="px-2 py-0.5 rounded-md bg-[#0F292E]/75 text-white text-[10px] font-bold tabular-nums">
                                  {activePhotoIdx + 1}/{room.images.length} ảnh
                                </span>
                              )}
                            </div>

                            {/* Prev/Next controls when multiple photos exist */}
                            {room.images.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  aria-label="Ảnh trước"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActivePhotoIndexByRoom((prev) => ({
                                      ...prev,
                                      [room.id]:
                                        (activePhotoIdx - 1 + room.images.length) %
                                        room.images.length,
                                    }));
                                  }}
                                  className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-[#0F292E] shadow flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <ChevronLeft className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Ảnh tiếp theo"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActivePhotoIndexByRoom((prev) => ({
                                      ...prev,
                                      [room.id]: (activePhotoIdx + 1) % room.images.length,
                                    }));
                                  }}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-[#0F292E] shadow flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </button>
                              </>
                            )}

                            {/* Floor & Area Badges */}
                            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0F292E]/80 backdrop-blur-xs text-white text-[11px] font-semibold">
                                <Layers className="w-3 h-3 text-[#38D4DD]" />
                                <span>{room.floorLabel}</span>
                              </span>
                              {room.area > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-[#0F292E]/80 backdrop-blur-xs text-white text-[11px] font-semibold tabular-nums">
                                  {room.area} m²
                                </span>
                              )}
                            </div>
                          </div>

                          {/* HD Thumbnail Switcher when >= 2 photos */}
                          {room.images.length > 1 && (
                            <div className="px-3 pt-2.5 flex items-center gap-1.5 overflow-x-auto">
                              {room.images.map((thumbUrl, tIdx) => (
                                <button
                                  key={`${room.id}_thumb_${tIdx}`}
                                  type="button"
                                  onClick={() =>
                                    setActivePhotoIndexByRoom((prev) => ({
                                      ...prev,
                                      [room.id]: tIdx,
                                    }))
                                  }
                                  className={`w-12 h-9 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                                    tIdx === activePhotoIdx
                                      ? 'border-[#0FA9B3] ring-1 ring-[#0FA9B3]/30'
                                      : 'border-[#D9EFF1] opacity-75 hover:opacity-100'
                                  }`}
                                >
                                  <img
                                    src={thumbUrl}
                                    alt={`Ảnh thu nhỏ ${tIdx + 1}`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Room Public Info */}
                          <div className="p-3.5 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h3 className="text-base font-bold text-[#0F292E]">
                                    Phòng {room.code}
                                  </h3>
                                  {relativeUpdatedLabel && (
                                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                      {relativeUpdatedLabel}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-500">
                                  {room.floorLabel}
                                  {room.area > 0 ? ` · Diện tích ${room.area} m²` : ''}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="block text-base sm:text-lg font-bold text-[#0FA9B3] tabular-nums">
                                  {formatVND(room.rentPrice)}
                                </span>
                                <span className="block text-[10px] font-medium text-slate-400">
                                  / tháng
                                </span>
                              </div>
                            </div>

                            {/* Expiring Soon Availability Badge */}
                            {room.seoKind === 'expiring_soon' && room.daysLeft !== null && (
                              <div className="rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/60 px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#92400E] tabular-nums">
                                <CalendarClock className="w-4 h-4 text-[#D97706] shrink-0" />
                                <span>
                                  Sắp trống · Còn {room.daysLeft} ngày (Từ {room.availableFromDisplay})
                                </span>
                              </div>
                            )}

                            {/* Room-level fee overrides if any */}
                            {(room.hasCustomWater || hasCustomService) && (
                              <div className="flex flex-wrap gap-1.5 text-[11px]">
                                {room.hasCustomWater && (
                                  <span className="px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] font-semibold">
                                    Nước riêng: {room.waterLabel}
                                  </span>
                                )}
                                {hasCustomService && (
                                  <span className="px-2 py-0.5 rounded-md bg-[#F4FAFB] border border-[#D9EFF1] text-slate-700 font-semibold">
                                    Dịch vụ:{' '}
                                    {room.serviceFee > 0
                                      ? `${formatVND(room.serviceFee)}/tháng`
                                      : 'Miễn phí'}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Furnishings & Room Utilities */}
                            <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1]/80 p-2.5 space-y-1">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Nội thất & Tiện ích phòng
                              </span>
                              <p className="text-xs text-[#0F292E] leading-relaxed whitespace-pre-line">
                                {room.description ||
                                  'Phòng thoáng mát, sạch đẹp, nội thất cơ bản sẵn dọn vào ở ngay.'}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Actions Footer: Commission & Bonus + Copy Clean SEO Ad + Download Photos */}
                        <div className="px-3.5 pb-3.5 pt-1 space-y-2.5">
                          {/* Internal SEO Commission & Hot Bonus Callout (right above Copy tin / Tải ảnh, NOT copied to tenant text) */}
                          {room.seoCommission && (
                            <div className="rounded-xl bg-[#FEF3C7]/80 border border-[#F59E0B]/50 px-3 py-2 flex items-start gap-2">
                              <Award className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#92400E]">
                                  Hoa hồng & Thưởng nóng (Nội bộ SEO)
                                </span>
                                <p className="text-xs font-bold text-[#78350F] leading-snug">
                                  {room.seoCommission}
                                </p>
                              </div>
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyRoomListing(group, room)}
                            className={`flex-1 min-h-[42px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                              isCopied
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                            }`}
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-4 h-4 shrink-0" />
                                <span>Đã copy tin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4 shrink-0" />
                                <span>Copy tin</span>
                              </>
                            )}
                          </button>

                          {room.images.length > 0 && (
                            <button
                              type="button"
                              disabled={downloadingRoomId === room.id}
                              onClick={() => void handleDownloadRoomImages(room)}
                              title={`Tải xuống ${room.images.length} ảnh phòng ${room.code}`}
                              className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
                            >
                              <Download className="w-4 h-4 shrink-0" />
                              <span>
                                {downloadingRoomId === room.id
                                  ? 'Đang tải...'
                                  : room.images.length > 1
                                    ? `Tải ${room.images.length} ảnh`
                                    : 'Tải ảnh'}
                              </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Room HD Gallery Zoom Lightbox */}
      {previewGallery && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewGallery(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewGallery.title}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl rounded-2xl border border-[#D9EFF1] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#D9EFF1] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                  {previewGallery.title} ({previewGallery.index + 1}/
                  {previewGallery.images.length})
                </h3>
                <p className="text-xs text-slate-500 truncate">{previewGallery.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const currentUrl = previewGallery.images[previewGallery.index];
                    const safeCode = previewGallery.roomCode.replace(/[^a-zA-Z0-9_-]/g, '');
                    void triggerBrowserDownload(
                      currentUrl,
                      `zinhome-${safeCode}-anh-${previewGallery.index + 1}.jpg`
                    );
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải ảnh này</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewGallery(null)}
                  aria-label="Đóng ảnh"
                  className="min-h-[38px] min-w-[38px] rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-600 hover:bg-[#F4FAFB] shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="relative bg-slate-950 flex items-center justify-center max-h-[72vh] min-h-[260px]">
              <img
                src={previewGallery.images[previewGallery.index]}
                alt={previewGallery.title}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto object-contain"
              />
              {previewGallery.images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Ảnh trước"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? {
                              ...prev,
                              index:
                                (prev.index - 1 + prev.images.length) %
                                prev.images.length,
                            }
                          : null
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#0F292E] shadow-lg flex items-center justify-center"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Ảnh tiếp theo"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index + 1) % prev.images.length,
                            }
                          : null
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#0F292E] shadow-lg flex items-center justify-center"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Fixed Bottom Navigation Bar Dedicated to SEO Accounts */}
      {isSeoUser && (
        <nav
          aria-label="Thanh điều hướng khu vực SEO"
          className="fixed bottom-0 left-0 right-0 z-40 px-3 pb-2.5 sm:pb-3.5 pb-safe pointer-events-none"
        >
          <div className="max-w-lg mx-auto pointer-events-auto rounded-2xl bg-white/95 backdrop-blur-md border border-[#B2E5E8] shadow-[0_8px_28px_rgba(15,41,46,0.14)] p-1.5">
            <div className={`grid ${isLeader ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5`}>
              <button
                type="button"
                onClick={() => {
                  setPortalTab('listings');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={effectivePortalTab === 'listings' ? 'page' : undefined}
                className={`min-h-[52px] px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
                  effectivePortalTab === 'listings'
                    ? 'bg-[#0FA9B3] text-white shadow-[0_4px_12px_rgba(15,169,179,0.28)]'
                    : 'text-slate-600 hover:bg-[#F4FAFB] hover:text-[#0B8A93]'
                }`}
              >
                <Megaphone
                  className={`w-5 h-5 shrink-0 ${
                    effectivePortalTab === 'listings' ? 'stroke-[2.25]' : 'stroke-[1.9]'
                  }`}
                />
                <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full">
                  Thông tin SEO
                </span>
              </button>

              {isLeader && (
                <button
                  type="button"
                  onClick={() => {
                    setPortalTab('team');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  aria-current={effectivePortalTab === 'team' ? 'page' : undefined}
                  className={`relative min-h-[52px] px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
                    effectivePortalTab === 'team'
                      ? 'bg-[#0FA9B3] text-white shadow-[0_4px_12px_rgba(15,169,179,0.28)]'
                      : 'text-slate-600 hover:bg-[#F4FAFB] hover:text-[#0B8A93]'
                  }`}
                >
                  <div className="relative inline-flex items-center justify-center">
                    <UserPlus
                      className={`w-5 h-5 shrink-0 ${
                        effectivePortalTab === 'team' ? 'stroke-[2.25]' : 'stroke-[1.9]'
                      }`}
                    />
                    <span
                      className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold leading-none tabular-nums ${
                        effectivePortalTab === 'team'
                          ? 'bg-[#F59E0B] text-white'
                          : 'bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40'
                      }`}
                    >
                      {seoTeamMembers.length}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full">
                    Thêm tài khoản
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPortalTab('profile');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={effectivePortalTab === 'profile' ? 'page' : undefined}
                className={`min-h-[52px] px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
                  effectivePortalTab === 'profile'
                    ? 'bg-[#0FA9B3] text-white shadow-[0_4px_12px_rgba(15,169,179,0.28)]'
                    : 'text-slate-600 hover:bg-[#F4FAFB] hover:text-[#0B8A93]'
                }`}
              >
                <UserCog
                  className={`w-5 h-5 shrink-0 ${
                    effectivePortalTab === 'profile' ? 'stroke-[2.25]' : 'stroke-[1.9]'
                  }`}
                />
                <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full">
                  Tài khoản của tôi
                </span>
              </button>
            </div>
          </div>
        </nav>
      )}
    </div>
  );
}

interface SeoTeamManagementSectionProps {
  leaderAccount: StaffAccount;
  scopedBuildings: Building[];
  members: StaffAccount[];
  onSaveMember: (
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
  onToggleStatus: (
    memberId: string,
    status: AccountStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteMember: (memberId: string) => Promise<{ ok: boolean; error?: string }>;
}

function SeoTeamManagementSection({
  leaderAccount,
  scopedBuildings,
  members,
  onSaveMember,
  onToggleStatus,
  onDeleteMember,
}: SeoTeamManagementSectionProps) {
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const { requestDelete, requestConfirm } = useConfirmDelete();
  const [editingMember, setEditingMember] = useState<StaffAccount | null>(null);
  const [isNewMember, setIsNewMember] = useState(false);

  const buildingNameMap = useMemo(
    () => new Map(scopedBuildings.map((b) => [b.id, b.name])),
    [scopedBuildings]
  );

  const stats = useMemo(() => {
    const total = members.length;
    const active = members.filter((m) => m.status === 'active').length;
    const locked = members.filter((m) => m.status === 'locked').length;
    return { total, active, locked };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.note.toLowerCase().includes(q)
      );
    });
  }, [members, searchText, statusFilter]);

  const getMemberScopeLabel = (m: StaffAccount) => {
    if (leaderAccount.buildingScope === 'all' && m.buildingScope === 'all') {
      return 'Tất cả tòa nhà';
    }
    const allowedIds = (m.allowedBuildingIds || []).filter((id) =>
      buildingNameMap.has(id)
    );
    if (
      leaderAccount.buildingScope === 'specific' &&
      m.buildingScope === 'all'
    ) {
      return scopedBuildings.length > 0
        ? `Toàn bộ tòa nhà của nhóm (${scopedBuildings.length})`
        : 'Chưa có tòa nhà nào';
    }
    if (allowedIds.length === 0) {
      return 'Chưa gán tòa nhà nào';
    }
    return allowedIds.map((id) => buildingNameMap.get(id)!).join(', ');
  };

  const handleOpenCreateMember = () => {
    setIsNewMember(true);
    setEditingMember({
      id: '',
      ownerId: leaderAccount.ownerId || '',
      fullName: '',
      username: '',
      email: '',
      phone: '',
      password: '',
      accessCode: '',
      role: 'seo',
      roleLabel: ACCOUNT_ROLE_META.seo.shortLabel,
      status: 'active',
      buildingScope: leaderAccount.buildingScope === 'all' ? 'all' : 'specific',
      allowedBuildingIds: scopedBuildings.map((b) => b.id),
      permissions: leaderAccount.permissions,
      note: '',
      createdAt: new Date().toISOString().slice(0, 10),
      seoTeamId: leaderAccount.seoTeamId,
      createdBy: leaderAccount.id,
    });
  };

  const handleOpenEditMember = (m: StaffAccount) => {
    setIsNewMember(false);
    const allowedSet = new Set(scopedBuildings.map((b) => b.id));
    setEditingMember({
      ...m,
      allowedBuildingIds: (m.allowedBuildingIds || []).filter((id) =>
        allowedSet.has(id)
      ),
    });
  };

  return (
    <div className="space-y-4">
      {/* Leader Team Banner */}
      <div className="zin-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-[#0F292E]">
              Nhóm SEO của tôi
            </h2>
            {leaderAccount.seoTeamId && (
              <span className="px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-mono font-semibold">
                {leaderAccount.seoTeamId}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500">
            Tạo và quản lý các tài khoản <strong>Thành viên SEO</strong> thuộc nhóm riêng của bạn. Thành viên chỉ xem được các tòa nhà được bạn chia sẻ trong phạm vi được Admin cấp ({scopedBuildings.length} tòa nhà).
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateMember}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Thêm thành viên SEO</span>
        </button>
      </div>

      {/* Team KPIs */}
      <div className="grid grid-cols-3 gap-3">
        <div className="zin-card p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Thành viên nhóm</span>
            <Users className="w-4 h-4 text-[#0FA9B3]" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[#0F292E] mt-1.5 tabular-nums">
            {stats.total}
          </p>
        </div>

        <div className="zin-card p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Đang hoạt động</span>
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {stats.active}
          </p>
        </div>

        <div className="zin-card p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Tạm khóa</span>
            <Lock className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-rose-700 mt-1.5 tabular-nums">
            {stats.locked}
          </p>
        </div>
      </div>

      {/* Team Search & Filter */}
      <div className="zin-card p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm thành viên theo họ tên, tên đăng nhập, SĐT..."
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Tạm khóa</option>
            </select>
          </div>
        </div>
      </div>

      {/* Member Cards */}
      {filteredMembers.length === 0 ? (
        <div className="zin-card p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#0F292E]">
            {members.length === 0
              ? 'Nhóm của bạn chưa có Thành viên SEO nào'
              : 'Không tìm thấy thành viên phù hợp'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {members.length === 0
              ? 'Nhấn "Thêm thành viên SEO" để cấp tài khoản cho cộng tác viên đăng tin trong nhóm của bạn.'
              : 'Thử xóa từ khóa tìm kiếm hoặc đổi bộ lọc trạng thái.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredMembers.map((m) => (
            <div
              key={m.id}
              className={`zin-card p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
                m.status === 'locked' ? 'bg-rose-50/30 border-rose-200/80' : ''
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold text-base shrink-0 ${
                        m.status === 'locked'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8]'
                      }`}
                    >
                      {m.fullName.trim().slice(0, 1).toUpperCase() || 'S'}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#0F292E] truncate">
                        {m.fullName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        @{m.username} • Tạo ngày {m.createdAt || '—'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold shrink-0 ${
                      m.status === 'active'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {m.status === 'active' ? (
                      <Unlock className="w-3 h-3" />
                    ) : (
                      <Lock className="w-3 h-3" />
                    )}
                    <span>{m.status === 'active' ? 'Đang hoạt động' : 'Tạm khóa'}</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2.5">
                    <span className="text-slate-500 block">Vai trò</span>
                    <span
                      className={`inline-flex items-center mt-1 px-2 py-0.5 rounded-md border font-semibold ${ACCOUNT_ROLE_META[m.role].badgeClass}`}
                    >
                      {ACCOUNT_ROLE_META[m.role].label}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] px-3 py-2.5">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      Phạm vi tòa nhà
                    </span>
                    <p className="text-[#0F292E] font-semibold mt-1 line-clamp-2">
                      {getMemberScopeLabel(m)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                  {m.phone && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{m.phone}</span>
                    </span>
                  )}
                  {m.email && (
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{m.email}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                    <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      Mật khẩu: <strong className="tracking-widest">••••••••</strong>
                    </span>
                  </span>
                </div>

                {m.note && (
                  <p className="text-xs text-slate-500 italic">Ghi chú: {m.note}</p>
                )}
              </div>

              <div className="pt-3 border-t border-[#D9EFF1] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenEditMember(m)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Sửa & Phân tòa nhà</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus: AccountStatus =
                        m.status === 'active' ? 'locked' : 'active';
                      requestConfirm({
                        title:
                          nextStatus === 'locked'
                            ? 'Xác nhận tạm khóa thành viên SEO'
                            : 'Xác nhận mở khóa thành viên SEO',
                        targetName: `${m.fullName} (@${m.username})`,
                        tone: nextStatus === 'locked' ? 'amber' : 'teal',
                        changes: [
                          {
                            label: 'Trạng thái tài khoản',
                            from: m.status === 'active' ? 'Đang hoạt động' : 'Tạm khóa',
                            to: nextStatus === 'locked' ? 'Tạm khóa' : 'Đang hoạt động',
                          },
                        ],
                        description:
                          nextStatus === 'locked'
                            ? 'Thành viên này sẽ tạm thời không thể đăng nhập vào hệ thống SEO.'
                            : 'Thành viên này sẽ được mở khóa và truy cập lại Trang thông tin SEO.',
                        onConfirm: async () => {
                          await onToggleStatus(m.id, nextStatus);
                        },
                      });
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                      m.status === 'active'
                        ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {m.status === 'active' ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Tạm khóa</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Mở khóa</span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const confirmUsername = m.username.trim() || 'XOA THANH VIEN';
                    requestDelete({
                      title: `Xóa thành viên SEO @${m.username}`,
                      subtitle: m.fullName,
                      description: (
                        <>
                          Tài khoản thành viên <strong>{m.fullName}</strong> (
                          <strong>{m.username}</strong>) sẽ bị xóa khỏi nhóm SEO và không thể đăng nhập nữa.
                        </>
                      ),
                      confirmText: confirmUsername,
                      onConfirm: async () => {
                        await onDeleteMember(m.id);
                      },
                    });
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editingMember && (
        <SeoTeamMemberModal
          initialMember={editingMember}
          isNew={isNewMember}
          leaderFullName={leaderAccount.fullName}
          leaderTeamId={leaderAccount.seoTeamId || ''}
          leaderBuildingScope={leaderAccount.buildingScope}
          scopedBuildings={scopedBuildings}
          onClose={() => setEditingMember(null)}
          onSave={async (payload) => {
            const res = await onSaveMember(payload, isNewMember);
            if (res.ok) {
              setEditingMember(null);
            }
            return res;
          }}
        />
      )}
    </div>
  );
}

interface SeoTeamMemberModalProps {
  initialMember: StaffAccount;
  isNew: boolean;
  leaderFullName: string;
  leaderTeamId: string;
  leaderBuildingScope: BuildingScopeMode;
  scopedBuildings: Building[];
  onClose: () => void;
  onSave: (member: {
    id?: string;
    fullName: string;
    username: string;
    email?: string;
    phone?: string;
    password?: string;
    status: AccountStatus;
    buildingScope: BuildingScopeMode;
    allowedBuildingIds: string[];
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

function SeoTeamMemberModal({
  initialMember,
  isNew,
  leaderFullName,
  leaderTeamId,
  leaderBuildingScope,
  scopedBuildings,
  onClose,
  onSave,
}: SeoTeamMemberModalProps) {
  const { requestConfirm } = useConfirmDelete();
  const [fullName, setFullName] = useState(initialMember.fullName);
  const [username, setUsername] = useState(initialMember.username);
  const [phone, setPhone] = useState(initialMember.phone);
  const [email, setEmail] = useState(initialMember.email);
  const [password, setPassword] = useState(isNew ? '' : initialMember.password ?? '');
  const [showPass, setShowPass] = useState(false);
  const [status, setStatus] = useState<AccountStatus>(initialMember.status);
  const [buildingScope, setBuildingScope] = useState<BuildingScopeMode>(
    initialMember.buildingScope
  );
  const [allowedBuildingIds, setAllowedBuildingIds] = useState<string[]>(
    initialMember.allowedBuildingIds || []
  );
  const [note, setNote] = useState(initialMember.note);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleBuildingId = (buildingId: string) => {
    setAllowedBuildingIds((prev) =>
      prev.includes(buildingId)
        ? prev.filter((id) => id !== buildingId)
        : [...prev, buildingId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await onSave({
        id: isNew ? undefined : initialMember.id,
        fullName,
        username,
        phone,
        email,
        password,
        status,
        buildingScope,
        allowedBuildingIds,
        note,
      });
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] sm:rounded-2xl rounded-t-2xl border border-[#D9EFF1] shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-[#0F292E]">
              {isNew
                ? 'Thêm Thành viên SEO mới'
                : `Chỉnh sửa thành viên: ${initialMember.fullName}`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tài khoản con tự động thuộc nhóm của Trưởng nhóm {leaderFullName}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-500 hover:bg-[#F4FAFB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-xs text-[#92400E] leading-relaxed">
            <strong>Tự động gắn nhóm & khóa quyền SEO:</strong> Tài khoản này tự động kế thừa mã nhóm{' '}
            <strong className="font-mono">{leaderTeamId || 'SEO'}</strong> ({leaderFullName}), chỉ xem được trang{' '}
            <strong>Thông tin SEO</strong> và <strong>Tài khoản của tôi</strong> trong phạm vi tòa nhà được chọn bên dưới.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Họ tên thành viên <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Trần Hải Nam"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tên đăng nhập <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="VD: nam.seo"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Số điện thoại / Zalo
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="VD: 0909 123 456"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email <span className="font-normal text-slate-400">(không bắt buộc)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Không bắt buộc..."
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mật khẩu đăng nhập {isNew && <span className="text-rose-500">*</span>}
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required={isNew}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isNew ? 'Nhập mật khẩu...' : 'Để trống nếu giữ nguyên'}
                  className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Trạng thái tài khoản
              </label>
              <select
                value={status}
                onChange={(e) => {
                  const nextStatus = e.target.value as AccountStatus;
                  if (nextStatus === status) return;
                  if (isNew) {
                    setStatus(nextStatus);
                    return;
                  }
                  requestConfirm({
                    title: 'Xác nhận đổi trạng thái thành viên SEO',
                    targetName: `${fullName || initialMember.fullName} (@${username || initialMember.username})`,
                    tone: nextStatus === 'locked' ? 'amber' : 'teal',
                    changes: [
                      {
                        label: 'Trạng thái tài khoản',
                        from: status === 'active' ? 'Đang hoạt động' : 'Tạm khóa',
                        to: nextStatus === 'locked' ? 'Tạm khóa' : 'Đang hoạt động',
                      },
                    ],
                    description:
                      'Hãy bấm lưu thay đổi sau khi đồng ý để đồng bộ trạng thái mới lên Cloud Firestore.',
                    onConfirm: () => {
                      setStatus(nextStatus);
                    },
                  });
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              >
                <option value="active">Đang hoạt động</option>
                <option value="locked">Tạm khóa</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Phụ trách đăng tin khu vực Bình Thạnh - Gò Vấp..."
              className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>

          {/* Building Scope strictly limited to leader's buildings */}
          <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F292E]">
                Tòa nhà được phép xem nguồn hàng
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBuildingScope('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    buildingScope === 'all'
                      ? 'bg-[#0FA9B3] text-white border-[#0FA9B3]'
                      : 'bg-white text-slate-700 border-[#D9EFF1]'
                  }`}
                >
                  {leaderBuildingScope === 'all'
                    ? 'Tất cả tòa nhà'
                    : `Toàn bộ tòa của nhóm (${scopedBuildings.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBuildingScope('specific');
                    setAllowedBuildingIds((prev) =>
                      prev.length > 0
                        ? prev
                        : scopedBuildings[0]
                          ? [scopedBuildings[0].id]
                          : []
                    );
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    buildingScope === 'specific'
                      ? 'bg-[#0FA9B3] text-white border-[#0FA9B3]'
                      : 'bg-white text-slate-700 border-[#D9EFF1]'
                  }`}
                >
                  Chỉ định tòa nhà
                </button>
              </div>
            </div>

            {buildingScope === 'specific' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
                {scopedBuildings.map((b) => {
                  const checked = allowedBuildingIds.includes(b.id);
                  return (
                    <label
                      key={b.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-white border-[#0FA9B3]'
                          : 'bg-white/70 border-[#D9EFF1] hover:bg-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBuildingId(b.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3]"
                      />
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold text-[#0F292E] truncate">
                          {b.name}
                        </span>
                        <span className="block text-[11px] text-slate-500 truncate">
                          {b.address}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#D9EFF1] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-semibold text-slate-700 hover:bg-[#F4FAFB]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>
                {saving
                  ? 'Đang lưu...'
                  : isNew
                    ? 'Tạo Thành viên SEO'
                    : 'Lưu thay đổi'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SeoPersonalProfileSectionProps {
  account: StaffAccount;
  scopedBuildings: Building[];
  onSaveProfile: (input: {
    fullName: string;
    phone: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

function SeoPersonalProfileSection({
  account,
  scopedBuildings,
  onSaveProfile,
}: SeoPersonalProfileSectionProps) {
  const [fullName, setFullName] = useState(account.fullName);
  const [phone, setPhone] = useState(account.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setFullName(account.fullName);
    setPhone(account.phone || '');
  }, [account.id, account.fullName, account.phone]);

  const roleMeta = ACCOUNT_ROLE_META[account.role];

  const buildingScopeSummary = useMemo(() => {
    if (account.buildingScope === 'all') {
      return `Tất cả tòa nhà (${scopedBuildings.length})`;
    }
    if (scopedBuildings.length === 0) {
      return 'Chưa được gán tòa nhà nào';
    }
    return scopedBuildings.map((b) => b.name).join(', ');
  }, [account.buildingScope, scopedBuildings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedSuccess(false);

    const wantsPasswordChange =
      currentPassword.trim().length > 0 ||
      newPassword.trim().length > 0 ||
      confirmPassword.trim().length > 0;

    if (wantsPasswordChange) {
      if (!currentPassword) {
        setErrorMsg('Vui lòng nhập mật khẩu hiện tại.');
        return;
      }
      if (!newPassword.trim()) {
        setErrorMsg('Vui lòng nhập mật khẩu mới.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorMsg('Mật khẩu mới và xác nhận mật khẩu không khớp.');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await onSaveProfile({
        fullName,
        phone,
        currentPassword: wantsPasswordChange ? currentPassword : '',
        newPassword: wantsPasswordChange ? newPassword.trim() : '',
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể cập nhật thông tin cá nhân.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSavedSuccess(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Card: Identity & Scope Summary */}
      <div className="lg:col-span-5 zin-card p-5 space-y-4 self-start">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[#0FA9B3] text-white flex items-center justify-center text-xl font-bold shrink-0">
            {account.fullName.trim().slice(0, 1).toUpperCase() || 'U'}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#0F292E] truncate">
              {account.fullName}
            </h2>
            <p className="text-xs text-slate-500 truncate">@{account.username}</p>
            <span
              className={`inline-flex items-center mt-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${roleMeta.badgeClass}`}
            >
              {roleMeta.label}
            </span>
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-[#D9EFF1] text-xs">
          <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5 font-semibold">
              <Building2 className="w-3.5 h-3.5 text-[#0FA9B3]" />
              <span>Phạm vi tòa nhà được cấp</span>
            </span>
            <p className="text-[#0F292E] font-medium leading-relaxed">
              {buildingScopeSummary}
            </p>
          </div>

          {account.seoTeamId && (
            <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0FA9B3]" />
                <span>Mã nhóm SEO</span>
              </span>
              <span className="font-mono font-semibold text-[#0B8A93]">
                {account.seoTeamId}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right Card: Edit Info & Password */}
      <div className="lg:col-span-7 zin-card p-5">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F292E]">
              Cập nhật thông tin tài khoản cá nhân
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chỉnh sửa họ tên hiển thị, SĐT/Zalo liên hệ hoặc đổi mật khẩu đăng nhập của riêng bạn.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {savedSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              Đã lưu thông tin tài khoản cá nhân lên Cloud thành công.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Họ tên hiển thị <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Số điện thoại / Zalo
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="VD: 0908 111 222"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#D9EFF1] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Đổi mật khẩu (tùy chọn)
              </h3>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0FA9B3] hover:text-[#0B8A93]"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Ẩn mật khẩu</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Hiện mật khẩu</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mật khẩu hiện tại
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Nhập mật khẩu cũ..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mật khẩu mới
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 4 ký tự..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Xác nhận mật khẩu
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : 'Lưu thông tin cá nhân'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
