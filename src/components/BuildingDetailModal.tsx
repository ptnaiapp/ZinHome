import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  AlertTriangle,
  Archive,
  CalendarX2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  Flame,
  ImagePlus,
  Link2,
  Map as MapIcon,
  Maximize2,
  Megaphone,
  Phone,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Building,
  BuildingLeaseFile,
  PcccItem,
  WaterMode,
  createSafeId,
  formatVND,
  getActiveRentCycleForDate,
  getBuildingAlerts,
  getBuildingEffectiveFromMonth,
  getDaysUntil,
  getDefaultFloorLabel,
  getEffectiveBuildingDistrict,
  getEffectiveBuildingFloors,
  getEffectiveRoomSeoCommission,
  getNextDayIso,
  hasTenantAccountMarkers,
  inferHcmcDistrict,
  isAdminOrSuperAdmin,
  isBuildingArchived,
  isSuperAdminAccount,
  formatDateDdMmYy,
  getBuildingBillingPeriodRange,
  normalizeBillingDay,
  normalizeBuildingFloors,
  normalizeBuildingRentCycles,
  normalizeHandoverDate,
  normalizeMonthKey,
  normalizePeriodUnlockDay,
} from '../types';
import { useStore } from '../context/StoreContext';
import {
  deleteLocalFileData,
  getLocalDocImage,
  readLeaseAttachmentFile,
  compressImageFile,
} from '../lib/documentStorage';
import { estimateFirestoreDocBytes, MAX_FIRESTORE_DOC_BYTES } from '../lib/firebase';
import { BUILDING_FLOORPLAN_SAMPLE, DEFAULT_HOUSE_RULES } from '../data/sampleData';
import { DistrictPicker } from './DistrictPicker';
import { BuildingSchematicPreview } from './BuildingSchematicPreview';
import { QuickSeoImportModal } from './QuickSeoImportModal';
import { useConfirmDelete } from './ConfirmDeleteModal';

export type BuildingDetailTab = 'media' | 'info' | 'landlord' | 'pccc' | 'rules';

interface BuildingDetailModalProps {
  building: Building;
  roomCount: number;
  vacantCount: number;
  initialTab?: BuildingDetailTab;
  onClose: () => void;
}

type DetailTab = BuildingDetailTab;

function useResolvedSrc(refOrUrl: string): string {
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

  return src;
}

function SlideThumbnail({
  refOrUrl,
  isActive,
  isCover,
  onSelect,
}: {
  refOrUrl: string;
  isActive: boolean;
  isCover: boolean;
  onSelect: () => void;
}) {
  const src = useResolvedSrc(refOrUrl);
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative w-20 h-14 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
        isActive ? 'border-[#0FA9B3] ring-2 ring-[#0FA9B3]/25' : 'border-[#D9EFF1] opacity-80 hover:opacity-100'
      }`}
    >
      {src ? (
        <img src={src} alt="Ảnh thu nhỏ tòa nhà" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <div className="w-full h-full bg-slate-100" />
      )}
      {isCover && (
        <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-[#0FA9B3] text-white flex items-center justify-center">
          <Star className="w-2.5 h-2.5 fill-current" />
        </span>
      )}
    </button>
  );
}

export function BuildingDetailModal({
  building,
  roomCount,
  vacantCount,
  initialTab = 'media',
  onClose,
}: BuildingDetailModalProps) {
  const {
    activeAccount,
    accounts,
    buildings,
    rooms,
    saveBuilding,
    updateBuildingSeoCommission,
    quickToggleRoomSeo,
    deleteBuilding,
    archiveBuilding,
    showToast,
    activePermissions,
  } = useStore();
  const liveBuilding = useMemo(
    () => buildings.find((b) => b.id === building.id) || building,
    [buildings, building]
  );
  const isArchived = isBuildingArchived(liveBuilding);
  const canArchiveBuilding = isAdminOrSuperAdmin(activeAccount) && !isArchived;
  const canEdit = activePermissions.buildings.edit && !isArchived;
  const canDelete = activePermissions.buildings.delete;
  const canViewLandlordAndLease = activePermissions.buildings.viewLandlordAndLease;
  const canAddPccc =
    !isArchived && (activePermissions.buildings.edit || activePermissions.assets.create);
  const canEditPccc =
    !isArchived && (activePermissions.buildings.edit || activePermissions.assets.edit);
  const canDeletePccc =
    !isArchived && (activePermissions.buildings.edit || activePermissions.assets.delete);
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archiveEndDate, setArchiveEndDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [archiveNote, setArchiveNote] = useState('');
  const [archiving, setArchiving] = useState(false);

  const buildingTenantAccountsCount = useMemo(() => {
    const roomIds = new Set(
      rooms.filter((r) => r.buildingId === liveBuilding.id).map((r) => r.id)
    );
    return accounts.filter((acc) => {
      if (isSuperAdminAccount(acc)) return false;
      if (acc.username.toLowerCase() === 'admin') return false;
      if (acc.role !== 'tenant' && !hasTenantAccountMarkers(acc)) return false;
      if (acc.role !== 'tenant') return false;
      if (acc.linkedBuildingId === liveBuilding.id) return true;
      if (acc.linkedRoomId && roomIds.has(acc.linkedRoomId)) return true;
      if (
        acc.buildingScope === 'specific' &&
        acc.allowedBuildingIds.length === 1 &&
        acc.allowedBuildingIds[0] === liveBuilding.id
      ) {
        return true;
      }
      return false;
    }).length;
  }, [accounts, rooms, liveBuilding.id]);
  const [draft, setDraft] = useState<Building>(() => ({
    ...building,
    district: getEffectiveBuildingDistrict(building),
    handoverDate: normalizeHandoverDate(building.handoverDate),
    effectiveFromMonth: getBuildingEffectiveFromMonth(building),
    periodUnlockDay: normalizePeriodUnlockDay(building.periodUnlockDay),
    freeVehiclesPerRoom: building.freeVehiclesPerRoom ?? 0,
    vehicleFee: building.vehicleFee ?? building.defaultParkingFee ?? 0,
  }));
  const [floorsInput, setFloorsInput] = useState<string>(() =>
    String(Math.max(1, Number(building.totalFloors) || 1))
  );
  const [floorsError, setFloorsError] = useState<string>('');
  const [billingDayInput, setBillingDayInput] = useState<string>(() =>
    String(normalizeBillingDay(building.defaultBillingDay ?? 5))
  );
  const [billingDayError, setBillingDayError] = useState<string>('');
  const [applyBillingDayToAllRooms, setApplyBillingDayToAllRooms] = useState<boolean>(false);
  const [slideIdx, setSlideIdx] = useState<number>(building.coverImageIndex || 0);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [floorPlanUrlInput, setFloorPlanUrlInput] = useState('');
  const [leaseLinkTitle, setLeaseLinkTitle] = useState('');
  const [leaseLinkUrl, setLeaseLinkUrl] = useState('');
  const [zoomImageSrc, setZoomImageSrc] = useState<string | null>(null);
  const [zoomTitle, setZoomTitle] = useState('');
  const [zoomSchematic, setZoomSchematic] = useState(false);
  const [viewerLeaseFile, setViewerLeaseFile] = useState<{
    file: BuildingLeaseFile;
    dataUrl: string;
  } | null>(null);
  const { requestDelete, requestConfirm } = useConfirmDelete();
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showQuickSeoImport, setShowQuickSeoImport] = useState(false);

  // Keep structural floor/layout metadata synced when Firestore updates liveBuilding externally
  const lastSyncedStructureRef = useRef<string>(
    JSON.stringify({
      floors: liveBuilding.floors ?? null,
      totalFloors: liveBuilding.totalFloors,
      defaultBillingDay: normalizeBillingDay(liveBuilding.defaultBillingDay ?? 5),
      handoverDate: normalizeHandoverDate(liveBuilding.handoverDate) || '',
      effectiveFromMonth: getBuildingEffectiveFromMonth(liveBuilding),
    })
  );
  useEffect(() => {
    const incomingBillingDay = normalizeBillingDay(liveBuilding.defaultBillingDay ?? 5);
    const incomingHandoverDate = normalizeHandoverDate(liveBuilding.handoverDate);
    const incomingEffectiveMonth = getBuildingEffectiveFromMonth(liveBuilding);
    const incomingSig = JSON.stringify({
      floors: liveBuilding.floors ?? null,
      totalFloors: liveBuilding.totalFloors,
      defaultBillingDay: incomingBillingDay,
      handoverDate: incomingHandoverDate || '',
      effectiveFromMonth: incomingEffectiveMonth,
    });
    if (incomingSig === lastSyncedStructureRef.current) return;
    lastSyncedStructureRef.current = incomingSig;
    setDraft((prev) => ({
      ...prev,
      floors: liveBuilding.floors,
      totalFloors: liveBuilding.totalFloors,
      defaultBillingDay: incomingBillingDay,
      handoverDate: incomingHandoverDate,
      effectiveFromMonth: incomingEffectiveMonth,
      freeVehiclesPerRoom: liveBuilding.freeVehiclesPerRoom ?? prev.freeVehiclesPerRoom,
      vehicleFee: liveBuilding.vehicleFee ?? liveBuilding.defaultParkingFee ?? prev.vehicleFee,
      defaultParkingFee: liveBuilding.defaultParkingFee,
    }));
    setFloorsInput(String(Math.max(1, Number(liveBuilding.totalFloors) || 1)));
    setFloorsError('');
    setBillingDayInput(String(incomingBillingDay));
    setBillingDayError('');
  }, [
    liveBuilding.floors,
    liveBuilding.totalFloors,
    liveBuilding.defaultBillingDay,
    liveBuilding.handoverDate,
    liveBuilding.effectiveFromMonth,
    liveBuilding.freeVehiclesPerRoom,
    liveBuilding.vehicleFee,
    liveBuilding.defaultParkingFee,
  ]);

  // PCCC form state
  const [showAddPccc, setShowAddPccc] = useState(false);
  const [editingPcccId, setEditingPcccId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pQty, setPQty] = useState('2');
  const [pLocation, setPLocation] = useState('');
  const [pLastChecked, setPLastChecked] = useState('2026-12-12');
  const [pExpiryDate, setPExpiryDate] = useState('');
  const [pNote, setPNote] = useState('');

  const slideUploadRef = useRef<HTMLInputElement | null>(null);
  const floorPlanUploadRef = useRef<HTMLInputElement | null>(null);
  const leaseFileUploadRef = useRef<HTMLInputElement | null>(null);

  const safeSlideIdx =
    draft.images.length > 0 ? Math.min(Math.max(0, slideIdx), draft.images.length - 1) : 0;
  const activeSlideSrc = useResolvedSrc(draft.images[safeSlideIdx] || '');
  const floorPlanSrc = useResolvedSrc(draft.floorPlanImage || '');
  const trimmedFloorPlan = (draft.floorPlanImage || '').trim();
  const hasCustomFloorPlan =
    Boolean(floorPlanSrc) &&
    trimmedFloorPlan !== BUILDING_FLOORPLAN_SAMPLE &&
    !draft.images.includes(trimmedFloorPlan);

  const buildingRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.buildingId === draft.id)
        .sort((a, b) => {
          if (a.floor !== b.floor) return a.floor - b.floor;
          const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
          const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
          if (aOrder !== bOrder) return aOrder - bOrder;
          return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
        }),
    [rooms, draft.id]
  );

  const liveRoomCount = buildingRooms.length || roomCount;
  const liveVacantCount =
    buildingRooms.length > 0
      ? buildingRooms.filter((r) => r.status === 'vacant').length
      : vacantCount;

  const effectiveFloors = useMemo(
    () => getEffectiveBuildingFloors(draft, buildingRooms),
    [draft, buildingRooms]
  );

  const floorSafetyInfo = useMemo(() => {
    const roomsCountByFloor = new Map<number, number>();
    buildingRooms.forEach((rm) => {
      const f = Number.isNaN(Number(rm.floor)) ? 1 : Math.max(0, Math.round(Number(rm.floor)));
      roomsCountByFloor.set(f, (roomsCountByFloor.get(f) || 0) + 1);
    });

    const highestOccupiedFloorIdx = effectiveFloors.reduce((lastIdx, fl, idx) => {
      return (roomsCountByFloor.get(fl.floor) || 0) > 0 ? idx : lastIdx;
    }, -1);

    const minSafeFloors = highestOccupiedFloorIdx >= 0 ? highestOccupiedFloorIdx + 1 : 1;
    const rawTrimmed = floorsInput.trim();
    const parsedValue = rawTrimmed ? Number(rawTrimmed) : null;
    const isBelowOccupied =
      parsedValue !== null &&
      Number.isFinite(parsedValue) &&
      parsedValue >= 1 &&
      parsedValue < minSafeFloors;

    const affectedOccupiedFloors = isBelowOccupied
      ? effectiveFloors
          .slice(parsedValue)
          .map((fl) => ({ ...fl, count: roomsCountByFloor.get(fl.floor) || 0 }))
          .filter((fl) => fl.count > 0)
      : [];

    const affectedEmptyFloors =
      parsedValue !== null &&
      Number.isFinite(parsedValue) &&
      parsedValue >= 1 &&
      parsedValue < effectiveFloors.length &&
      !isBelowOccupied
        ? effectiveFloors.slice(parsedValue)
        : [];

    return {
      roomsCountByFloor,
      minSafeFloors,
      isBelowOccupied,
      affectedOccupiedFloors,
      affectedEmptyFloors,
    };
  }, [buildingRooms, effectiveFloors, floorsInput]);

  const alerts = useMemo(() => getBuildingAlerts(draft), [draft]);

  const persistDraftImmediate = async (next: Building) => {
    setDraft(next);
    await saveBuilding(next, false);
  };

  const buildFloorsForTotal = (targetTotal: number) => {
    const normalizedExisting = normalizeBuildingFloors(draft.floors);
    const baseFloors = normalizedExisting.length > 0 ? normalizedExisting : effectiveFloors;

    if (targetTotal > baseFloors.length) {
      if (normalizedExisting.length === 0 && targetTotal >= effectiveFloors.length) {
        return draft.floors;
      }
      const floorSet = new Set(baseFloors.map((f) => f.floor));
      const nextFloors = [...baseFloors];
      let candidate = 1;
      while (nextFloors.length < targetTotal && candidate <= 99) {
        if (!floorSet.has(candidate)) {
          floorSet.add(candidate);
          nextFloors.push({
            floor: candidate,
            name: getDefaultFloorLabel(candidate),
          });
        }
        candidate += 1;
      }
      return nextFloors.sort((a, b) => a.floor - b.floor);
    }

    if (targetTotal < baseFloors.length) {
      return baseFloors.slice(0, targetTotal);
    }

    return draft.floors;
  };

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft.name.trim() || !draft.address.trim()) {
      showToast('Vui lòng nhập đầy đủ tên và địa chỉ tòa nhà');
      return;
    }

    const rawFloors = floorsInput.trim();
    const fallbackTotal = Math.max(1, Math.min(100, Math.round(Number(draft.totalFloors) || 1)));
    if (!rawFloors) {
      setFloorsInput(String(fallbackTotal));
      setFloorsError(`Vui lòng nhập số tầng hợp lệ (tối thiểu 1). Đã khôi phục ${fallbackTotal} tầng.`);
      setActiveTab('info');
      showToast('Vui lòng nhập số tầng hợp lệ (từ 1 đến 100)');
      return;
    }

    const parsedFloors = Math.round(Number(rawFloors));
    if (!Number.isFinite(parsedFloors) || parsedFloors < 1 || parsedFloors > 100) {
      const clamped = Number.isFinite(parsedFloors)
        ? Math.min(100, Math.max(1, parsedFloors))
        : fallbackTotal;
      setFloorsInput(String(clamped));
      setFloorsError('Số tầng hợp lệ từ 1 đến 100.');
      setActiveTab('info');
      showToast('Số tầng phải nằm trong khoảng từ 1 đến 100');
      return;
    }

    const rawBillingDay = billingDayInput.trim();
    const fallbackBillingDay = normalizeBillingDay(draft.defaultBillingDay ?? 5);
    if (!rawBillingDay) {
      setBillingDayInput(String(fallbackBillingDay));
      setBillingDayError(
        `Vui lòng nhập ngày thu tiền (1–31). Đã khôi phục ngày ${fallbackBillingDay}.`
      );
      setActiveTab('info');
      showToast('Vui lòng nhập ngày thu tiền hàng tháng từ 1 đến 31');
      return;
    }
    const parsedBillingDay = Math.round(Number(rawBillingDay));
    if (!Number.isFinite(parsedBillingDay) || parsedBillingDay < 1 || parsedBillingDay > 31) {
      const clampedDay = Number.isFinite(parsedBillingDay)
        ? Math.min(31, Math.max(1, parsedBillingDay))
        : fallbackBillingDay;
      setBillingDayInput(String(clampedDay));
      setBillingDayError('Ngày thu tiền hợp lệ từ 1 đến 31.');
      setActiveTab('info');
      showToast('Ngày thu tiền hàng tháng phải từ 1 đến 31');
      return;
    }

    const nextFloors = buildFloorsForTotal(parsedFloors);
    const normalizedCurrent = normalizeBuildingFloors(draft.floors);
    const currentBaseFloors = normalizedCurrent.length > 0 ? normalizedCurrent : effectiveFloors;

    if (parsedFloors < currentBaseFloors.length) {
      const removedFloors = currentBaseFloors.slice(parsedFloors);
      const protectedRemoved = removedFloors
        .map((fl) => ({
          ...fl,
          count: floorSafetyInfo.roomsCountByFloor.get(fl.floor) || 0,
        }))
        .filter((fl) => fl.count > 0);

      if (protectedRemoved.length > 0) {
        const floorList = protectedRemoved.map((fl) => `${fl.name} (${fl.count} phòng)`).join(', ');
        const msg = `Không thể giảm xuống ${parsedFloors} tầng vì đang có phòng tại: ${floorList}. Dữ liệu phòng và cư dân vẫn được giữ nguyên.`;
        setFloorsError(msg);
        setActiveTab('info');
        showToast('Không thể giảm số tầng thấp hơn tầng đang có phòng');
        return;
      }

      const nextDistrict =
        (draft.district || '').trim() || inferHcmcDistrict(draft.address, draft.name);
      const cleanFloorPlanImage =
        trimmedFloorPlan &&
        trimmedFloorPlan !== BUILDING_FLOORPLAN_SAMPLE &&
        !draft.images.includes(trimmedFloorPlan)
          ? trimmedFloorPlan
          : '';
      const emptyNames = removedFloors.map((fl) => fl.name).join(', ');
      requestConfirm({
        title: 'Xác nhận giảm số tầng tòa nhà',
        subtitle: draft.name,
        targetName: `Giảm từ ${currentBaseFloors.length} tầng xuống ${parsedFloors} tầng`,
        tone: 'amber',
        changes: [
          {
            label: 'Số tầng',
            from: `${currentBaseFloors.length} tầng`,
            to: `${parsedFloors} tầng`,
          },
          {
            label: 'Tầng trống sẽ xóa khỏi sơ đồ',
            from: emptyNames,
            to: 'Đã gỡ bỏ',
          },
        ],
        description:
          'Các tầng bị gỡ bỏ hiện không có phòng nào. Dữ liệu phòng và cư dân ở các tầng còn lại được giữ nguyên và đồng bộ lên Cloud Firestore.',
        onConfirm: async () => {
          setFloorsError('');
          setBillingDayError('');
          await saveBuilding(
            {
              ...draft,
              totalFloors: parsedFloors,
              defaultBillingDay: parsedBillingDay,
              handoverDate: normalizeHandoverDate(draft.handoverDate),
              effectiveFromMonth:
                normalizeHandoverDate(draft.handoverDate)?.slice(0, 7) ||
                normalizeMonthKey(draft.effectiveFromMonth) ||
                getBuildingEffectiveFromMonth(draft),
              periodUnlockDay: normalizePeriodUnlockDay(draft.periodUnlockDay),
              floors: nextFloors,
              district: nextDistrict,
              floorPlanImage: cleanFloorPlanImage,
            },
            false,
            { applyBillingDayToAllRooms: applyBillingDayToAllRooms && buildingRooms.length > 0 }
          );
          onClose();
        },
      });
      return;
    }

    const nextDistrict =
      (draft.district || '').trim() || inferHcmcDistrict(draft.address, draft.name);
    const cleanFloorPlanImage =
      trimmedFloorPlan &&
      trimmedFloorPlan !== BUILDING_FLOORPLAN_SAMPLE &&
      !draft.images.includes(trimmedFloorPlan)
        ? trimmedFloorPlan
        : '';
    setFloorsError('');
    setBillingDayError('');
    await saveBuilding(
      {
        ...draft,
        totalFloors: parsedFloors,
        defaultBillingDay: parsedBillingDay,
        handoverDate: normalizeHandoverDate(draft.handoverDate),
        effectiveFromMonth:
          normalizeHandoverDate(draft.handoverDate)?.slice(0, 7) ||
          normalizeMonthKey(draft.effectiveFromMonth) ||
          getBuildingEffectiveFromMonth(draft),
        periodUnlockDay: normalizePeriodUnlockDay(draft.periodUnlockDay),
        floors: nextFloors,
        district: nextDistrict,
        floorPlanImage: cleanFloorPlanImage,
      },
      false,
      { applyBillingDayToAllRooms: applyBillingDayToAllRooms && buildingRooms.length > 0 }
    );
    onClose();
  };

  // --- Media handlers ---
  const handleUploadSlideImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    try {
      const addedRefs: string[] = [];
      for (const file of Array.from(files)) {
        if (draft.images.length + addedRefs.length >= 15) break;
        const dataUrl = await compressImageFile(file, 140_000);
        const candidateDoc = { ...draft, images: [...draft.images, ...addedRefs, dataUrl] };
        if (estimateFirestoreDocBytes(candidateDoc) > MAX_FIRESTORE_DOC_BYTES) {
          showToast('Đã đạt ngưỡng 1MB của Firestore cho tòa nhà này. Vui lòng dán link ảnh bên dưới.');
          break;
        }
        addedRefs.push(dataUrl);
      }
      if (addedRefs.length > 0) {
        const nextImages = [...draft.images, ...addedRefs].slice(0, 15);
        const next = {
          ...draft,
          images: nextImages,
        };
        await persistDraftImmediate(next);
        setSlideIdx(nextImages.length - 1);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc tệp ảnh vừa chọn');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleAddSlideUrl = async () => {
    const url = imageUrlInput.trim();
    if (!url) return;
    if (draft.images.length >= 15) {
      showToast('Tối đa 15 ảnh trong bộ sưu tập tòa nhà');
      return;
    }
    const nextImages = [...draft.images, url];
    const next = {
      ...draft,
      images: nextImages,
    };
    setImageUrlInput('');
    await persistDraftImmediate(next);
    setSlideIdx(nextImages.length - 1);
  };

  const handleSetCover = async (idx: number) => {
    const next = { ...draft, coverImageIndex: idx };
    await persistDraftImmediate(next);
  };

  const handleRemoveSlideImage = (idx: number) => {
    const label = `Ảnh ${idx + 1}`;
    requestDelete({
      title: `Xóa ${label.toLowerCase()} tòa nhà`,
      subtitle: draft.name,
      description: (
        <>
          <strong>{label}</strong> trong thư viện ảnh của tòa nhà{' '}
          <strong>{draft.name}</strong> sẽ bị xóa khỏi hồ sơ và Trang thông tin SEO.
        </>
      ),
      confirmText: label,
      onConfirm: async () => {
        const removed = draft.images[idx];
        if (removed?.startsWith('idb_')) {
          await deleteLocalFileData(removed);
        }
        const nextImages = draft.images.filter((_, i) => i !== idx);
        const nextCover =
          nextImages.length === 0
            ? 0
            : draft.coverImageIndex >= nextImages.length
              ? 0
              : draft.coverImageIndex;
        const next = { ...draft, images: nextImages, coverImageIndex: nextCover };
        setSlideIdx(Math.max(0, Math.min(idx, nextImages.length - 1)));
        await persistDraftImmediate(next);
      },
    });
  };

  const handleUploadFloorPlan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const dataUrl = await compressImageFile(file, 150_000);
      const candidate = { ...draft, floorPlanImage: dataUrl };
      if (estimateFirestoreDocBytes(candidate) > MAX_FIRESTORE_DOC_BYTES) {
        showToast('Hồ sơ tòa nhà sắp vượt ngưỡng 1MB của Firestore. Vui lòng dán link ảnh mặt bằng.');
        return;
      }
      if (draft.floorPlanImage.startsWith('idb_')) {
        await deleteLocalFileData(draft.floorPlanImage);
      }
      await persistDraftImmediate(candidate);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tải ảnh mặt bằng');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleSetFloorPlanUrl = async () => {
    const url = floorPlanUrlInput.trim();
    if (!url) return;
    setFloorPlanUrlInput('');
    await persistDraftImmediate({ ...draft, floorPlanImage: url });
  };

  // --- Lease File handlers ---
  const handleUploadLeaseFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingMedia(true);
    try {
      const added: BuildingLeaseFile[] = [];
      for (const file of Array.from(files)) {
        if (draft.leaseFiles.length + added.length >= 15) break;
        const { dataUrl, mimeType, sizeLabel } = await readLeaseAttachmentFile(file);
        const newItem: BuildingLeaseFile = {
          id: createSafeId('lf'),
          name: file.name,
          mimeType,
          fileRef: dataUrl,
          uploadedAt: new Date().toISOString().slice(0, 10),
          sizeLabel,
        };
        const candidate = {
          ...draft,
          leaseFiles: [...added, newItem, ...draft.leaseFiles].slice(0, 15),
        };
        if (estimateFirestoreDocBytes(candidate) > MAX_FIRESTORE_DOC_BYTES) {
          showToast('Tệp vượt ngưỡng 1MB của Firestore. Hãy tải lên Google Drive và dán link.');
          break;
        }
        added.push(newItem);
      }
      if (added.length > 0) {
        await persistDraftImmediate({
          ...draft,
          leaseFiles: [...added, ...draft.leaseFiles].slice(0, 15),
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tải tệp hợp đồng');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleAddLeaseLink = async () => {
    const url = leaseLinkUrl.trim();
    if (!url) return;
    if (draft.leaseFiles.length >= 15) {
      showToast('Tối đa 15 tệp hợp đồng cho mỗi tòa nhà');
      return;
    }
    const isPdf = url.toLowerCase().includes('.pdf');
    const newItem: BuildingLeaseFile = {
      id: createSafeId('lf'),
      name: leaseLinkTitle.trim() || 'Link hợp đồng nguyên căn (Google Drive)',
      mimeType: isPdf ? 'application/pdf' : 'text/uri-list',
      fileRef: url,
      uploadedAt: new Date().toISOString().slice(0, 10),
      sizeLabel: 'Link Drive',
    };
    setLeaseLinkTitle('');
    setLeaseLinkUrl('');
    await persistDraftImmediate({
      ...draft,
      leaseFiles: [newItem, ...draft.leaseFiles].slice(0, 15),
    });
  };

  const handleViewLeaseFile = async (file: BuildingLeaseFile) => {
    const resolved = await getLocalDocImage(file.fileRef);
    if (!resolved) {
      showToast('Không tìm thấy dữ liệu tệp trên thiết bị này');
      return;
    }
    setViewerLeaseFile({ file, dataUrl: resolved });
  };

  const handleDownloadLeaseFile = async (file: BuildingLeaseFile) => {
    const resolved = await getLocalDocImage(file.fileRef);
    if (!resolved) {
      showToast('Không tìm thấy tệp để tải xuống');
      return;
    }
    const link = document.createElement('a');
    link.href = resolved;
    if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } else {
      link.download = file.name || 'hop-dong-thue-nguyen-can';
    }
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDeleteLeaseFile = (file: BuildingLeaseFile) => {
    const confirmName = file.name.trim() || 'XOA HOP DONG';
    requestDelete({
      title: 'Xóa tệp hợp đồng thuê',
      subtitle: draft.name,
      description: (
        <>
          Tệp hợp đồng <strong>{file.name || confirmName}</strong> của tòa nhà{' '}
          <strong>{draft.name}</strong> sẽ bị xóa khỏi hồ sơ.
        </>
      ),
      confirmText: confirmName,
      onConfirm: async () => {
        if (file.fileRef.startsWith('idb_')) {
          await deleteLocalFileData(file.fileRef);
        }
        await persistDraftImmediate({
          ...draft,
          leaseFiles: draft.leaseFiles.filter((f) => f.id !== file.id),
        });
      },
    });
  };

  // --- PCCC handlers ---
  const openPcccForm = (item?: PcccItem) => {
    if (item) {
      setEditingPcccId(item.id);
      setPName(item.name);
      setPQty(String(item.quantity));
      setPLocation(item.location);
      setPLastChecked(item.lastChecked || '2026-12-12');
      setPExpiryDate(item.expiryDate || '');
      setPNote(item.note || '');
    } else {
      setEditingPcccId(null);
      setPName('');
      setPQty('2');
      setPLocation('');
      setPLastChecked('2026-12-12');
      setPExpiryDate('2027-06-12');
      setPNote('');
    }
    setShowAddPccc(true);
  };

  const handleSavePccc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    const item: PcccItem = {
      id: editingPcccId || createSafeId('pccc'),
      name: pName.trim(),
      quantity: Math.max(1, Number(pQty) || 1),
      location: pLocation.trim(),
      lastChecked: pLastChecked,
      expiryDate: pExpiryDate,
      note: pNote.trim(),
    };
    const nextList = editingPcccId
      ? draft.pcccItems.map((p) => (p.id === editingPcccId ? item : p))
      : [item, ...draft.pcccItems];
    setShowAddPccc(false);
    setEditingPcccId(null);
    await persistDraftImmediate({ ...draft, pcccItems: nextList });
  };

  const handleExtendPccc = async (item: PcccItem, months: number) => {
    const base = item.expiryDate ? new Date(item.expiryDate) : new Date();
    const target = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
    const nextExpiry = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
    const nextList = draft.pcccItems.map((p) =>
      p.id === item.id ? { ...p, lastChecked: '2026-12-12', expiryDate: nextExpiry } : p
    );
    await persistDraftImmediate({ ...draft, pcccItems: nextList });
  };

  const handleDeletePccc = (id: string) => {
    const target = draft.pcccItems.find((p) => p.id === id);
    const confirmName = target?.name.trim() || 'XOA PCCC';
    requestDelete({
      title: 'Xóa thiết bị PCCC',
      subtitle: draft.name,
      description: (
        <>
          Hạng mục PCCC <strong>{target?.name || confirmName}</strong> của tòa nhà{' '}
          <strong>{draft.name}</strong> sẽ bị xóa khỏi danh sách theo dõi.
        </>
      ),
      confirmText: confirmName,
      onConfirm: async () => {
        await persistDraftImmediate({
          ...draft,
          pcccItems: draft.pcccItems.filter((p) => p.id !== id),
        });
      },
    });
  };

  // --- Copy handlers ---
  const handleCopyPhone = async () => {
    if (!draft.landlordPhone) return;
    try {
      await navigator.clipboard.writeText(draft.landlordPhone);
      setCopiedPhone(true);
      showToast('Đã sao chép số điện thoại chủ nhà');
      setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleCopyHouseRules = async () => {
    try {
      await navigator.clipboard.writeText(draft.houseRules || DEFAULT_HOUSE_RULES);
      setCopiedRules(true);
      showToast('Đã sao chép nội quy tòa nhà để gửi Zalo');
      setTimeout(() => setCopiedRules(false), 2000);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const tabs: { id: DetailTab; label: string; alertDot?: boolean }[] = [
    { id: 'media', label: 'Ảnh & Mặt bằng' },
    { id: 'info', label: 'Thông tin & Giá DV' },
    ...(canViewLandlordAndLease
      ? [
          {
            id: 'landlord' as const,
            label: 'Chủ nhà & HĐ',
            alertDot: alerts.leaseSeverity !== 'none',
          },
        ]
      : []),
    {
      id: 'pccc',
      label: `Thiết bị PCCC (${draft.pcccItems.length})`,
      alertDot: alerts.pcccWarningCount > 0,
    },
    { id: 'rules', label: 'Nội quy' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-4xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl max-h-[93vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-start justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold text-[#0F292E] truncate">{draft.name || 'Hồ sơ tòa nhà'}</h2>
              {getEffectiveBuildingDistrict(draft) && (
                <span className="text-xs font-bold text-white bg-[#0FA9B3] px-2.5 py-0.5 rounded-lg whitespace-nowrap">
                  {getEffectiveBuildingDistrict(draft)}
                </span>
              )}
              <span className="text-xs font-semibold text-[#0FA9B3] bg-[#E6F7F8] px-2.5 py-1 rounded-lg tabular-nums">
                {liveRoomCount} phòng · Còn {liveVacantCount} trống
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 truncate">{draft.address}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hồ sơ tòa nhà"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-2 border-b border-[#D9EFF1] flex items-center gap-1 overflow-x-auto bg-slate-50/50 shrink-0">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#0FA9B3] text-[#0FA9B3] bg-white rounded-t-lg'
                    : 'border-transparent text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.alertDot && (
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-6">
          {/* TAB 1: HÌNH ẢNH SLIDE & MẶT BẰNG */}
          {activeTab === 'media' && (
            <div className="space-y-7">
              {/* Carousel */}
              <section className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F292E]">
                      Bộ sưu tập hình ảnh tòa nhà ({draft.images.length}/15)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Chọn ảnh làm ảnh bìa hiển thị ngoài danh sách hoặc phóng to để xem chi tiết.
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={slideUploadRef}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleUploadSlideImages}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => slideUploadRef.current?.click()}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span>{uploadingMedia ? 'Đang xử lý...' : 'Tải ảnh từ máy'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Main Carousel Viewer */}
                {draft.images.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center space-y-2">
                    <ImagePlus className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-medium text-slate-600">Chưa có hình ảnh nào cho tòa nhà</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-slate-100 border border-[#D9EFF1]">
                      {activeSlideSrc ? (
                        <img
                          src={activeSlideSrc}
                          alt={`${draft.name} - ảnh ${safeSlideIdx + 1}`}
                          onClick={() => {
                            setZoomImageSrc(activeSlideSrc);
                            setZoomTitle(`${draft.name} (${safeSlideIdx + 1}/${draft.images.length})`);
                          }}
                          className="w-full h-full object-cover cursor-zoom-in"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                          Đang tải ảnh...
                        </div>
                      )}

                      {/* Left / Right Nav */}
                      {draft.images.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setSlideIdx((prev) => (prev - 1 + draft.images.length) % draft.images.length)
                            }
                            aria-label="Ảnh trước"
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#0F292E] shadow-md flex items-center justify-center transition-colors"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSlideIdx((prev) => (prev + 1) % draft.images.length)}
                            aria-label="Ảnh tiếp theo"
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#0F292E] shadow-md flex items-center justify-center transition-colors"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </>
                      )}

                      {/* Top Action Bar inside Slide */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                        <span className="px-2.5 py-1 rounded-lg bg-[#0F292E]/70 text-white text-xs font-semibold tabular-nums">
                          {safeSlideIdx + 1} / {draft.images.length}
                          {draft.coverImageIndex === safeSlideIdx ? ' · Ảnh bìa' : ''}
                        </span>
                        <div className="flex items-center gap-1.5 pointer-events-auto">
                          {activeSlideSrc && (
                            <button
                              type="button"
                              onClick={() => {
                                setZoomImageSrc(activeSlideSrc);
                                setZoomTitle(`${draft.name} — Ảnh ${safeSlideIdx + 1}`);
                              }}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-800 text-xs font-semibold inline-flex items-center gap-1 shadow-sm"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Phóng to</span>
                            </button>
                          )}
                          {canEdit && draft.coverImageIndex !== safeSlideIdx && (
                            <button
                              type="button"
                              onClick={() => handleSetCover(safeSlideIdx)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white/90 hover:bg-white text-[#0FA9B3] text-xs font-semibold inline-flex items-center gap-1 shadow-sm"
                            >
                              <Star className="w-3.5 h-3.5" />
                              <span>Đặt ảnh bìa</span>
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSlideImage(safeSlideIdx)}
                              aria-label="Xóa ảnh đang xem"
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white/90 hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1 shadow-sm"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Indicator Dots */}
                      {draft.images.length > 1 && (
                        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0F292E]/45">
                          {draft.images.map((_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setSlideIdx(idx)}
                              aria-label={`Chuyển tới ảnh ${idx + 1}`}
                              className={`h-2 rounded-full transition-all ${
                                idx === safeSlideIdx ? 'w-5 bg-white' : 'w-2 bg-white/55 hover:bg-white/80'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Thumbnails */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {draft.images.map((img, idx) => (
                        <SlideThumbnail
                          key={`${img}_${idx}`}
                          refOrUrl={img}
                          isActive={idx === safeSlideIdx}
                          isCover={idx === draft.coverImageIndex}
                          onSelect={() => setSlideIdx(idx)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Add by URL */}
                {canEdit && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="url"
                        value={imageUrlInput}
                        onChange={(e) => setImageUrlInput(e.target.value)}
                        placeholder="Hoặc dán đường dẫn ảnh (https://...)"
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddSlideUrl}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap"
                    >
                      + Thêm link ảnh
                    </button>
                  </div>
                )}
              </section>

              {/* Floor Plan Section */}
              <section className="pt-6 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-2">
                      <MapIcon className="w-4 h-4 text-[#0FA9B3]" />
                      <span>Mặt bằng tòa nhà & Ghi chú kết cấu</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Lưu sơ đồ mặt bằng từng tầng để tiện tra cứu khi vận hành hoặc dẫn khách xem phòng.
                    </p>
                  </div>
                  {canEdit && (
                    <div>
                      <input
                        ref={floorPlanUploadRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadFloorPlan}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => floorPlanUploadRef.current?.click()}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#0FA9B3]" />
                        <span>Tải ảnh mặt bằng</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div className="space-y-2">
                    <div className="rounded-2xl border border-[#D9EFF1] bg-white p-2 overflow-hidden">
                      {hasCustomFloorPlan ? (
                        <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-50 border border-slate-100">
                          <img
                            src={floorPlanSrc}
                            alt={`Mặt bằng ${draft.name}`}
                            onClick={() => {
                              setZoomImageSrc(floorPlanSrc);
                              setZoomTitle(`Mặt bằng tòa nhà — ${draft.name}`);
                            }}
                            className="w-full h-full object-contain bg-white cursor-zoom-in rounded-xl"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute top-2 right-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setZoomImageSrc(floorPlanSrc);
                                setZoomTitle(`Mặt bằng tòa nhà — ${draft.name}`);
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/95 border border-[#D9EFF1] text-slate-800 text-xs font-semibold inline-flex items-center gap-1 shadow-xs"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span>Phóng to</span>
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  requestDelete({
                                    title: 'Xóa ảnh mặt bằng tòa nhà',
                                    subtitle: draft.name,
                                    description: (
                                      <>
                                        Ảnh mặt bằng hiện tại của tòa nhà{' '}
                                        <strong>{draft.name}</strong> sẽ bị xóa và quay lại hiển thị sơ đồ phòng tự động.
                                      </>
                                    ),
                                    confirmText: 'Ảnh mặt bằng',
                                    onConfirm: async () => {
                                      if (draft.floorPlanImage.startsWith('idb_')) {
                                        await deleteLocalFileData(draft.floorPlanImage);
                                      }
                                      await persistDraftImmediate({ ...draft, floorPlanImage: '' });
                                    },
                                  });
                                }}
                                aria-label="Xóa ảnh mặt bằng để hiển thị sơ đồ phòng"
                                title="Xóa ảnh mặt bằng để dùng sơ đồ phòng"
                                className="min-h-[34px] px-2 py-1 rounded-lg bg-white/95 border border-[#D9EFF1] text-rose-600 text-xs font-semibold shadow-xs"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="relative">
                          <BuildingSchematicPreview
                            building={draft}
                            rooms={buildingRooms}
                            compact
                            onExpand={() => setZoomSchematic(true)}
                          />
                          <button
                            type="button"
                            onClick={() => setZoomSchematic(true)}
                            className="absolute top-1.5 right-1.5 min-h-[28px] px-2 py-1 rounded-lg bg-white/95 hover:bg-white border border-[#D9EFF1] text-[#0F292E] text-[11px] font-semibold inline-flex items-center gap-1 shadow-xs"
                          >
                            <Maximize2 className="w-3 h-3 text-[#0FA9B3]" />
                            <span>Phóng to</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="px-3 py-2 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] font-medium text-slate-600 leading-relaxed">
                      {hasCustomFloorPlan ? (
                        <>
                          Đang ưu tiên hiển thị <strong>ảnh sơ đồ mặt bằng</strong> do bạn cung cấp. Bấm biểu tượng thùng rác nếu muốn quay về sơ đồ phòng trực tiếp.
                        </>
                      ) : (
                        <>
                          Đang ánh xạ trực tiếp sơ đồ <strong>{effectiveFloors.length} tầng · {buildingRooms.length} phòng</strong> của tòa nhà. Tải ảnh mặt bằng riêng nếu muốn ưu tiên hiển thị bản vẽ.
                        </>
                      )}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ghi chú mặt bằng / kết cấu tầng / diện tích
                      </label>
                      <textarea
                        rows={4}
                        disabled={!canEdit}
                        value={draft.floorPlanNote}
                        onChange={(e) => setDraft({ ...draft, floorPlanNote: e.target.value })}
                        placeholder="Ví dụ: Tầng 1 để xe + 2 phòng, tầng 2-4 mỗi tầng 4 phòng, lối thoát hiểm phía sau..."
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D9EFF1] text-sm disabled:bg-slate-50 focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    {canEdit && (
                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={floorPlanUrlInput}
                          onChange={(e) => setFloorPlanUrlInput(e.target.value)}
                          placeholder="Hoặc dán link ảnh mặt bằng..."
                          className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs focus:outline-none focus:border-[#0FA9B3]"
                        />
                        <button
                          type="button"
                          onClick={handleSetFloorPlanUrl}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                        >
                          Áp dụng link
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: THÔNG TIN CƠ BẢN & CẤU HÌNH GIÁ ĐIỆN, NƯỚC, DỊCH VỤ */}
          {activeTab === 'info' && (
            <fieldset disabled={!canEdit} className="space-y-6 disabled:opacity-90">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 min-w-0">
                <div className="sm:col-span-2 min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên tòa nhà / Cơ sở *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="w-full min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="sm:col-span-2 min-w-0 space-y-2">
                  <div className="grid grid-cols-2 gap-2 sm:gap-3 min-w-0">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1 truncate">
                        Số tầng
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={3}
                        value={floorsInput}
                        placeholder="Nhập số tầng (1–100)"
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D+/g, '').slice(0, 3);
                          setFloorsInput(digitsOnly);
                          setFloorsError('');
                        }}
                        onBlur={() => {
                          const fallbackTotal = Math.max(
                            1,
                            Math.min(100, Math.round(Number(draft.totalFloors) || 1))
                          );
                          const raw = floorsInput.trim();
                          if (!raw) {
                            setFloorsInput(String(fallbackTotal));
                            setFloorsError(
                              `Không được để trống. Đã khôi phục ${fallbackTotal} tầng.`
                            );
                            return;
                          }
                          const parsed = Math.round(Number(raw));
                          if (!Number.isFinite(parsed) || parsed < 1) {
                            setFloorsInput(String(fallbackTotal));
                            setFloorsError('Số tầng tối thiểu là 1.');
                            return;
                          }
                          const clamped = Math.min(100, parsed);
                          setFloorsInput(String(clamped));
                          if (parsed > 100) {
                            setFloorsError('Số tầng tối đa là 100.');
                          }
                        }}
                        className={`w-full min-w-0 min-h-[42px] px-3 py-2 rounded-xl border text-sm tabular-nums focus:outline-none transition-colors ${
                          floorSafetyInfo.isBelowOccupied || floorsError
                            ? 'border-[#F59E0B] focus:border-[#D97706] bg-amber-50/40'
                            : 'border-[#D9EFF1] focus:border-[#0FA9B3]'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-slate-700 mb-1 truncate">
                        Ngày thu tiền (1–31)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={2}
                        value={billingDayInput}
                        placeholder="Mặc định 5"
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D+/g, '').slice(0, 2);
                          setBillingDayInput(digitsOnly);
                          setBillingDayError('');
                          const parsed = Math.round(Number(digitsOnly));
                          if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 31) {
                            setDraft((prev) => ({ ...prev, defaultBillingDay: parsed }));
                          }
                        }}
                        onBlur={() => {
                          const fallbackDay = normalizeBillingDay(
                            liveBuilding.defaultBillingDay ?? 5
                          );
                          const raw = billingDayInput.trim();
                          if (!raw) {
                            setBillingDayInput(String(fallbackDay));
                            setDraft((prev) => ({ ...prev, defaultBillingDay: fallbackDay }));
                            setBillingDayError(
                              `Không được để trống. Đã khôi phục ngày ${fallbackDay}.`
                            );
                            return;
                          }
                          const parsed = Math.round(Number(raw));
                          if (!Number.isFinite(parsed) || parsed < 1) {
                            setBillingDayInput('1');
                            setDraft((prev) => ({ ...prev, defaultBillingDay: 1 }));
                            setBillingDayError('Ngày thu tối thiểu là 1.');
                            return;
                          }
                          const clamped = Math.min(31, parsed);
                          setBillingDayInput(String(clamped));
                          setDraft((prev) => ({ ...prev, defaultBillingDay: clamped }));
                          if (parsed > 31) {
                            setBillingDayError('Ngày thu tối đa là 31.');
                          }
                        }}
                        className={`w-full min-w-0 min-h-[42px] px-3 py-2 rounded-xl border text-sm tabular-nums focus:outline-none transition-colors ${
                          billingDayError
                            ? 'border-[#F59E0B] focus:border-[#D97706] bg-amber-50/40'
                            : 'border-[#D9EFF1] focus:border-[#0FA9B3]'
                        }`}
                      />
                    </div>
                  </div>

                  {floorSafetyInfo.isBelowOccupied ? (
                    <p className="text-[11px] font-medium text-[#B45309] leading-snug flex items-start gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                      <span>
                        Đang có phòng ở tầng cao hơn (
                        {floorSafetyInfo.affectedOccupiedFloors
                          .map((fl) => `${fl.name}: ${fl.count} phòng`)
                          .join(', ')}
                        ). Giữ tối thiểu <strong>{floorSafetyInfo.minSafeFloors} tầng</strong> hoặc
                        chuyển/xóa phòng trước để không mất dữ liệu.
                      </span>
                    </p>
                  ) : floorsError ? (
                    <p className="text-[11px] font-medium text-[#B45309] leading-snug">
                      {floorsError}
                    </p>
                  ) : floorSafetyInfo.affectedEmptyFloors.length > 0 ? (
                    <p className="text-[11px] font-medium text-[#0B8A93] leading-snug">
                      Khi lưu sẽ gỡ {floorSafetyInfo.affectedEmptyFloors.length} tầng trống (
                      {floorSafetyInfo.affectedEmptyFloors.map((fl) => fl.name).join(', ')}) khỏi
                      sơ đồ.
                    </p>
                  ) : null}

                  {billingDayError && (
                    <p className="text-[11px] font-medium text-[#B45309] leading-snug">
                      {billingDayError}
                    </p>
                  )}

                  {canEdit && buildingRooms.length > 0 && (() => {
                    const savedDay = normalizeBillingDay(liveBuilding.defaultBillingDay ?? 5);
                    const previewDay = normalizeBillingDay(
                      Number(billingDayInput) || draft.defaultBillingDay || savedDay
                    );
                    const isChanged = previewDay !== savedDay;
                    return (
                      <label
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] sm:text-xs cursor-pointer transition-colors min-w-0 ${
                          applyBillingDayToAllRooms
                            ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B6B73]'
                            : isChanged
                              ? 'bg-amber-50/70 border-[#F59E0B]/60 text-[#92400E]'
                              : 'bg-[#F6FBFB] border-[#D9EFF1] text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={applyBillingDayToAllRooms}
                          onChange={(e) => setApplyBillingDayToAllRooms(e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3] shrink-0"
                        />
                        <span className="leading-snug min-w-0">
                          Áp dụng <strong>ngày thu {previewDay}</strong> cho toàn bộ{' '}
                          <strong className="tabular-nums">{buildingRooms.length} phòng</strong>{' '}
                          hiện tại (các phòng vẫn chỉnh riêng được khi cần).
                        </span>
                      </label>
                    );
                  })()}
                </div>
                <div className="sm:col-span-2 min-w-0">
                  <div className="rounded-xl border border-[#D9EFF1] bg-[#F6FBFB] px-3 py-2.5 space-y-2.5 min-w-0">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <label
                            htmlFor="bld-handover-date"
                            className="block text-xs font-semibold text-slate-700 truncate"
                          >
                            Ngày nhận bàn giao / Bắt đầu vận hành
                          </label>
                          {normalizeHandoverDate(draft.handoverDate) && (
                            <span className="text-[10px] font-bold text-[#0B8A93] bg-[#E6F7F8] px-1.5 py-0.5 rounded tabular-nums shrink-0">
                              {formatDateDdMmYy(draft.handoverDate)}
                            </span>
                          )}
                        </div>
                        <input
                          id="bld-handover-date"
                          type="date"
                          disabled={!canEdit}
                          value={normalizeHandoverDate(draft.handoverDate) || ''}
                          onChange={(e) => {
                            const val = normalizeHandoverDate(e.target.value);
                            setDraft((prev) => ({
                              ...prev,
                              handoverDate: val,
                              effectiveFromMonth: val ? val.slice(0, 7) : prev.effectiveFromMonth,
                            }));
                          }}
                          className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#B2E5E8] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 min-w-0">
                        <div className="min-w-0">
                          <label
                            htmlFor="bld-effective-from-month"
                            className="block text-xs font-semibold text-slate-700 mb-1 truncate"
                          >
                            Từ kỳ thu
                          </label>
                          <input
                            id="bld-effective-from-month"
                            type="month"
                            disabled={!canEdit || Boolean(normalizeHandoverDate(draft.handoverDate))}
                            value={getBuildingEffectiveFromMonth(draft)}
                            onChange={(e) => {
                              const mk = normalizeMonthKey(e.target.value);
                              if (mk) {
                                setDraft((prev) => ({ ...prev, effectiveFromMonth: mk }));
                              }
                            }}
                            className="w-full min-w-0 min-h-[40px] px-2 py-1.5 rounded-xl border border-[#B2E5E8] bg-white text-xs font-semibold text-[#0F292E] tabular-nums disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
                          />
                        </div>
                        <div className="min-w-0">
                          <label
                            htmlFor="bld-period-unlock-day"
                            className="block text-xs font-semibold text-slate-700 mb-1 truncate"
                          >
                            Mở kỳ kế
                          </label>
                          <input
                            id="bld-period-unlock-day"
                            type="number"
                            min={1}
                            max={28}
                            disabled={!canEdit}
                            value={normalizePeriodUnlockDay(draft.periodUnlockDay)}
                            onChange={(e) => {
                              setDraft((prev) => ({
                                ...prev,
                                periodUnlockDay: normalizePeriodUnlockDay(e.target.value),
                              }));
                            }}
                            className="w-full min-w-0 min-h-[40px] px-2 py-1.5 rounded-xl border border-[#B2E5E8] bg-white text-xs font-semibold text-[#0F292E] tabular-nums disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
                          />
                        </div>
                      </div>
                    </div>
                    {(() => {
                      const hd = normalizeHandoverDate(draft.handoverDate);
                      const billingDay = normalizeBillingDay(
                        Number(billingDayInput) || draft.defaultBillingDay || 5
                      );
                      if (hd) {
                        const firstMk = hd.slice(0, 7);
                        const firstRange = getBuildingBillingPeriodRange(
                          { ...draft, handoverDate: hd, defaultBillingDay: billingDay },
                          firstMk
                        );
                        const [fy, fm] = firstMk.split('-').map(Number);
                        const nextD = new Date(fy, fm, 1);
                        const nextMk = `${nextD.getFullYear()}-${String(nextD.getMonth() + 1).padStart(2, '0')}`;
                        const nextRange = getBuildingBillingPeriodRange(
                          { ...draft, handoverDate: hd, defaultBillingDay: billingDay },
                          nextMk
                        );
                        return (
                          <p className="text-[11px] text-slate-600 leading-snug min-w-0">
                            Trước <strong className="tabular-nums">{formatDateDdMmYy(hd)}</strong> tính{' '}
                            <strong>0 ₫</strong>. Tháng đầu{' '}
                            <strong className="text-[#0B8A93] tabular-nums">
                              T{firstMk.slice(5, 7)}/{firstMk.slice(0, 4)}
                            </strong>
                            : <strong className="tabular-nums">{firstRange.labelVi}</strong>. Từ{' '}
                            <strong className="tabular-nums">
                              T{nextMk.slice(5, 7)}/{nextMk.slice(0, 4)}
                            </strong>
                            : theo ngày thu <strong>{billingDay}</strong> ({nextRange.labelVi}). Kỳ tương lai chưa có phát sinh sẽ không tự tính lỗ ảo.
                          </p>
                        );
                      }
                      return (
                        <p className="text-[11px] text-slate-600 leading-snug min-w-0">
                          Trước mốc hiệu lực hiển thị <strong>0 ₫</strong> (
                          <span className="font-semibold text-[#92400E]">Chưa đến kỳ thu</span>). Kỳ
                          tương lai chưa tới ngày bắt đầu hoặc chưa có phát sinh thực tế sẽ hiển thị{' '}
                          <strong>Chưa tới kỳ</strong> và không tự tính lỗ ảo.
                        </p>
                      );
                    })()}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Địa chỉ đầy đủ *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.address}
                    onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <DistrictPicker
                    value={draft.district || ''}
                    address={draft.address}
                    buildingName={draft.name}
                    disabled={!canEdit}
                    onChange={(district) => setDraft({ ...draft, district })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ghi chú vận hành
                  </label>
                  <textarea
                    rows={2}
                    value={draft.operationNote}
                    onChange={(e) => setDraft({ ...draft, operationNote: e.target.value })}
                    placeholder="Ví dụ: Khóa vân tay 2 lớp, giờ thu rác, thông tin đồng hồ tổng..."
                    className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              {/* Utility Pricing Configuration */}
              <div className="pt-5 border-t border-slate-100 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0F292E]">
                    Cấu hình đơn giá điện, nước & dịch vụ mặc định
                  </h3>
                  <p className="text-xs text-slate-500">
                    Đơn giá tại đây được đồng bộ tự động vào màn hình tính tiền hàng tháng của toàn bộ phòng thuộc tòa nhà.
                  </p>
                </div>

                {/* Water Calculation Mode Switcher */}
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                    <span className="block text-xs font-semibold text-slate-700">
                      Cách tính nước mặc định của tòa nhà
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Từng phòng vẫn chỉnh riêng được
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 min-w-0">
                    {(
                      [
                        {
                          id: 'meter' as WaterMode,
                          title: 'Theo khối (m³)',
                          desc: 'Mới − cũ × giá m³',
                        },
                        {
                          id: 'per_person' as WaterMode,
                          title: 'Khoán theo người',
                          desc: 'Số người × đơn giá',
                        },
                        {
                          id: 'per_room' as WaterMode,
                          title: 'Khoán theo phòng',
                          desc: 'Cố định / phòng',
                        },
                      ] as const
                    ).map((opt) => {
                      const active = draft.waterMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDraft({ ...draft, waterMode: opt.id })}
                          className={`min-w-0 p-2 sm:p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                            active
                              ? 'border-[#0FA9B3] bg-[#E6F7F8]/75 ring-2 ring-[#0FA9B3]/20'
                              : 'border-[#D9EFF1] bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1 min-w-0">
                            <p className="text-[11px] sm:text-[13px] font-semibold text-[#0F292E] leading-tight min-w-0 break-words">
                              {opt.title}
                            </p>
                            <span
                              className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                                active
                                  ? 'border-[#0FA9B3] bg-[#0FA9B3] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {active && <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3" />}
                            </span>
                          </div>
                          <p className="text-[10px] sm:text-[11px] text-slate-600 leading-snug min-w-0">
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Parallel Water Rates & Utility Pricing Grid (2 columns per row) */}
                <div className="p-3 sm:p-3.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-[#0F292E]">
                      Bảng đơn giá nước song song & định mức
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Dùng cho cả phòng theo khối và phòng khoán
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:gap-3 min-w-0">
                    {/* Hàng 1: Nước theo khối | Khoán theo người */}
                    <div className="min-w-0">
                      <label
                        title="Nước theo khối (đ/m³)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                      >
                        Nước theo khối (đ/m³)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={draft.defaultWaterPrice}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            defaultWaterPrice: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3] ${
                          draft.waterMode === 'meter'
                            ? 'border-[#0FA9B3] bg-white ring-1 ring-[#0FA9B3]/20'
                            : 'border-[#D9EFF1] bg-white'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <label
                        title="Khoán theo người (đ/ng/tháng)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                      >
                        Khoán theo người (đ/ng/tháng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={draft.waterPerPersonPrice}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            waterPerPersonPrice: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3] ${
                          draft.waterMode === 'per_person'
                            ? 'border-[#0FA9B3] bg-white ring-1 ring-[#0FA9B3]/20'
                            : 'border-[#D9EFF1] bg-white'
                        }`}
                      />
                    </div>

                    {/* Hàng 2: Khoán theo phòng | Đơn giá điện */}
                    <div className="min-w-0">
                      <label
                        title="Khoán theo phòng (đ/phòng/tháng)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                      >
                        Khoán theo phòng (đ/phòng/tháng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={draft.waterPerRoomPrice ?? 150000}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            waterPerRoomPrice: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3] ${
                          draft.waterMode === 'per_room'
                            ? 'border-[#0FA9B3] bg-white ring-1 ring-[#0FA9B3]/20'
                            : 'border-[#D9EFF1] bg-white'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <label
                        title="Đơn giá điện (đ/kWh)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                      >
                        Đơn giá điện (đ/kWh)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={draft.defaultElecPrice}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            defaultElecPrice: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>

                    {/* Hàng 3: Phí dịch vụ / sinh hoạt mặc định | Đơn giá gửi xe */}
                    <div className="min-w-0">
                      <label
                        title="Phí dịch vụ / sinh hoạt mặc định (đ/tháng)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                      >
                        Phí dịch vụ / sinh hoạt mặc định
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={draft.defaultServiceFee}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            defaultServiceFee: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div className="min-w-0">
                      <label
                        title="Đơn giá gửi xe (đ/xe/tháng)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                      >
                        Đơn giá gửi xe (đ/xe/tháng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={draft.vehicleFee ?? draft.defaultParkingFee}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setDraft({ ...draft, vehicleFee: val, defaultParkingFee: val });
                        }}
                        className="w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>

                    {/* Hàng 4: Số xe miễn phí / phòng (xe) | Ghi chú cân đối */}
                    <div className="min-w-0">
                      <label
                        title="Số xe miễn phí / phòng (xe)"
                        className="block text-[11px] sm:text-xs font-semibold text-slate-800 mb-1 truncate"
                      >
                        Số xe miễn phí / phòng (xe)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={1}
                        value={draft.freeVehiclesPerRoom ?? 0}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            freeVehiclesPerRoom: Math.max(
                              0,
                              Math.round(Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div className="min-w-0 flex flex-col justify-end">
                      <div className="min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/80 border border-dashed border-[#B2E5E8] flex items-center text-[11px] text-slate-600 leading-tight tabular-nums">
                        {(draft.freeVehiclesPerRoom ?? 0) > 0
                          ? `Miễn ${draft.freeVehiclesPerRoom} xe · Thu từ xe thứ ${(draft.freeVehiclesPerRoom ?? 0) + 1}`
                          : '0 = thu phí từ chiếc xe đầu tiên'}
                      </div>
                    </div>
                  </div>

                  {/* Dòng tóm tắt chính sách tính phí xe tự động */}
                  <div className="p-2.5 sm:p-3 rounded-xl bg-[#E6F7F8]/70 border border-[#B2E5E8]/80 text-[11px] sm:text-xs text-slate-600 leading-relaxed tabular-nums min-w-0">
                    <span className="font-semibold text-[#0F292E]">
                      Chính sách tính phí xe tự động:{' '}
                    </span>
                    {(draft.freeVehiclesPerRoom ?? 0) > 0 ? (
                      <span>
                        Miễn phí{' '}
                        <strong className="text-[#0B8A93]">
                          {draft.freeVehiclesPerRoom} xe/phòng
                        </strong>
                        . Từ xe thứ {(draft.freeVehiclesPerRoom ?? 0) + 1} trở đi tính{' '}
                        <strong className="text-[#0F292E]">
                          {formatVND(draft.vehicleFee ?? draft.defaultParkingFee)}
                        </strong>
                        /xe/tháng.
                      </span>
                    ) : (
                      <span>
                        Chưa miễn phí xe (0 xe). Mỗi xe tính{' '}
                        <strong className="text-[#0F292E]">
                          {formatVND(draft.vehicleFee ?? draft.defaultParkingFee)}
                        </strong>
                        /xe/tháng.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* SEO Inventory Sync & Building-Wide Commission */}
              <div className="pt-5 border-t border-slate-100 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4 text-[#0FA9B3]" />
                      <span>Đồng bộ Đội SEO & Hoa hồng tòa nhà</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Thiết lập hoa hồng/thưởng nóng mặc định và bật/tắt đẩy phòng trống lên trang Thông tin SEO.
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setShowQuickSeoImport(true)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FEF3C7]/90 hover:bg-[#FEF3C7] border border-[#F59E0B]/50 text-[#92400E] text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>+ Nhập nhanh nguồn hàng</span>
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/55 p-3.5 space-y-2">
                  <label className="block text-xs font-bold text-amber-900">
                    Hoa hồng & Thưởng nóng mặc định tòa nhà (chỉ hiển thị cho Đội SEO)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draft.seoCommission || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, seoCommission: e.target.value })
                      }
                      placeholder="VD: Hoa hồng 50-70-100%, thưởng nóng 1tr"
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-amber-200 bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#F59E0B]"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateBuildingSeoCommission(
                            draft.id,
                            draft.seoCommission || ''
                          )
                        }
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-bold whitespace-nowrap shrink-0"
                      >
                        Lưu hoa hồng
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick Mở cho SEO Toggles for Vacant Rooms */}
                {(() => {
                  const vacantRoomsInBld = buildingRooms.filter(
                    (r) => r.status === 'vacant'
                  );
                  if (vacantRoomsInBld.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 px-3 py-2 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1]">
                        Hiện tòa nhà chưa có phòng trống nào để đẩy lên SEO.
                      </p>
                    );
                  }
                  return (
                    <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F292E]">
                          Phòng trống hiện có ({vacantRoomsInBld.length})
                        </span>
                        <span className="text-slate-500">
                          Bật công tắc để hiển thị ngay trên Thông tin SEO
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {vacantRoomsInBld.map((rm) => {
                          const enabled = rm.seoEnabled !== false;
                          return (
                            <div
                              key={rm.id}
                              className="rounded-xl border border-[#D9EFF1] bg-white px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#0F292E] truncate">
                                  Phòng {rm.code} · {formatVND(rm.rentPrice)}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {getEffectiveRoomSeoCommission(rm, draft) ||
                                    'Chưa ghi hoa hồng riêng'}
                                  {rm.seoCommissionOverride === true && (
                                    <span className="ml-1 text-[10px] font-semibold text-amber-700">
                                      (Mức riêng)
                                    </span>
                                  )}
                                </p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={enabled}
                                disabled={!canEdit}
                                onClick={() => {
                                  const nextEnabled = !enabled;
                                  requestConfirm({
                                    title: 'Xác nhận đổi trạng thái Mở cho SEO',
                                    subtitle: draft.name.replace('Zin Home — ', ''),
                                    targetName: `Phòng ${rm.code}`,
                                    tone: nextEnabled ? 'teal' : 'amber',
                                    changes: [
                                      {
                                        label: 'Hiển thị trên Trang thông tin SEO',
                                        from: enabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                                        to: nextEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                                      },
                                    ],
                                    description: nextEnabled
                                      ? 'Phòng sẽ hiển thị ngay trên Trang thông tin SEO cho đội ngũ kinh doanh.'
                                      : 'Phòng sẽ tạm ẩn khỏi Trang thông tin SEO cho đến khi được mở lại.',
                                    onConfirm: async () => {
                                      await quickToggleRoomSeo(rm.id, nextEnabled);
                                    },
                                  });
                                }}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                                  enabled ? 'bg-[#0FA9B3]' : 'bg-slate-300'
                                }`}
                              >
                                <span
                                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                    enabled ? 'translate-x-6' : 'translate-x-1'
                                  }`}
                                />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </fieldset>
          )}

          {/* TAB 3: CHỦ NHÀ & HỢP ĐỒNG THUÊ NGUYÊN CĂN */}
          {activeTab === 'landlord' && canViewLandlordAndLease && (
            <div className="space-y-6">
              {/* Lease Status Banner */}
              {alerts.leaseAlertLabel && (
                <div
                  className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-sm font-semibold ${
                    alerts.leaseSeverity === 'danger'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{alerts.leaseAlertLabel} — Hãy liên hệ chủ nhà để thương lượng gia hạn sớm.</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:gap-3 min-w-0">
                {/* Hàng 1: Họ tên chủ nhà | Số điện thoại chủ nhà */}
                <div className="min-w-0">
                  <label
                    title="Họ tên chủ nhà"
                    className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                  >
                    Họ tên chủ nhà
                  </label>
                  <input
                    type="text"
                    value={draft.landlordName}
                    onChange={(e) => setDraft({ ...draft, landlordName: e.target.value })}
                    placeholder="Ông/Bà..."
                    className="w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    title="Số điện thoại chủ nhà"
                    className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                  >
                    Số điện thoại chủ nhà
                  </label>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <input
                      type="tel"
                      value={draft.landlordPhone}
                      onChange={(e) => setDraft({ ...draft, landlordPhone: e.target.value })}
                      placeholder="09xx xxx xxx"
                      className="flex-1 min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                    {draft.landlordPhone && (
                      <>
                        <a
                          href={`tel:${draft.landlordPhone.replace(/\s+/g, '')}`}
                          aria-label="Gọi chủ nhà"
                          className="min-h-[42px] w-9 sm:w-auto sm:px-2.5 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] hover:bg-teal-100 inline-flex items-center justify-center gap-1 text-xs font-semibold shrink-0"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Gọi</span>
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyPhone}
                          aria-label="Sao chép SĐT chủ nhà"
                          className="hidden sm:inline-flex min-h-[42px] px-2.5 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-slate-700 items-center justify-center gap-1 text-xs font-semibold shrink-0"
                        >
                          {copiedPhone ? (
                            <Check className="w-3.5 h-3.5 text-[#0FA9B3]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Hàng 2: Ngày bắt đầu thuê nguyên căn | Ngày hết hạn hợp đồng nguyên căn */}
                <div className="min-w-0">
                  <label
                    title="Ngày bắt đầu thuê nguyên căn"
                    className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1 truncate"
                  >
                    Ngày bắt đầu thuê
                  </label>
                  <input
                    type="date"
                    value={draft.leaseStart}
                    onChange={(e) => setDraft({ ...draft, leaseStart: e.target.value })}
                    className="w-full min-w-0 min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-1 min-w-0">
                    <label
                      title="Ngày hết hạn hợp đồng nguyên căn"
                      className="text-[11px] sm:text-xs font-semibold text-slate-700 truncate"
                    >
                      Ngày hết hạn HĐ
                    </label>
                    {alerts.leaseDaysLeft !== null && (
                      <span
                        className={`text-[10px] sm:text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                          alerts.leaseSeverity === 'danger'
                            ? 'text-rose-600'
                            : alerts.leaseSeverity === 'warning'
                              ? 'text-amber-700'
                              : 'text-[#0FA9B3]'
                        }`}
                      >
                        {alerts.leaseDaysLeft >= 0
                          ? `Còn ${alerts.leaseDaysLeft} ngày`
                          : `Quá hạn ${Math.abs(alerts.leaseDaysLeft)}n`}
                      </span>
                    )}
                  </div>
                  <input
                    type="date"
                    value={draft.leaseEnd}
                    onChange={(e) => setDraft({ ...draft, leaseEnd: e.target.value })}
                    className="w-full min-w-0 min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* Hàng 3: Tiền cọc thuê nguyên căn (VNĐ) */}
                <div className="col-span-2 min-w-0">
                  <label
                    htmlFor="building-master-deposit"
                    className="block text-[11px] sm:text-xs font-semibold text-slate-700 mb-1"
                  >
                    Tiền cọc thuê nguyên căn (VNĐ)
                  </label>
                  <div className="relative">
                    <input
                      id="building-master-deposit"
                      type="text"
                      inputMode="numeric"
                      value={
                        Math.max(0, Math.round(Number(draft.masterDeposit) || 0)) > 0
                          ? Math.max(0, Math.round(Number(draft.masterDeposit) || 0)).toLocaleString(
                              'vi-VN'
                            )
                          : ''
                      }
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^\d]/g, '');
                        const parsed = digits
                          ? Math.min(1_000_000_000_000, Math.max(0, Number(digits) || 0))
                          : 0;
                        setDraft({ ...draft, masterDeposit: parsed });
                      }}
                      placeholder="0"
                      className="w-full min-w-0 min-h-[42px] pl-3 pr-12 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                      VNĐ
                    </span>
                  </div>
                </div>

                {/* Lộ trình giá thuê theo chu kỳ (bậc thang tăng giá) */}
                {(() => {
                  const cycles = normalizeBuildingRentCycles(draft.rentCycles);
                  const activeCycle = getActiveRentCycleForDate(cycles);
                  const updateCycleAt = (
                    idx: number,
                    patch: Partial<(typeof cycles)[number]>
                  ) => {
                    const next = cycles.map((c, i) => (i === idx ? { ...c, ...patch } : c));
                    setDraft({ ...draft, rentCycles: next });
                  };
                  const handleAddCycle = () => {
                    const last = cycles[cycles.length - 1];
                    const suggestedStart =
                      last && last.endDate
                        ? getNextDayIso(last.endDate)
                        : cycles.length === 0
                          ? draft.leaseStart || ''
                          : '';
                    setDraft({
                      ...draft,
                      rentCycles: [
                        ...cycles,
                        {
                          id: createSafeId('rc'),
                          startDate: suggestedStart,
                          endDate: '',
                          rentAmount: 0,
                        },
                      ],
                    });
                  };
                  const handleRemoveCycle = (idx: number) => {
                    if (cycles.length <= 1) return;
                    setDraft({
                      ...draft,
                      rentCycles: cycles.filter((_, i) => i !== idx),
                    });
                  };

                  return (
                    <div className="col-span-2 rounded-2xl border border-[#D9EFF1] bg-[#F9FCFD] p-3 space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-[#0F292E]">
                            Lộ trình giá thuê theo chu kỳ
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            {activeCycle
                              ? `Giá đang áp dụng: ${formatVND(activeCycle.rentAmount)}/tháng`
                              : 'Ghi nhận bậc thang tăng giá theo từng giai đoạn hợp đồng.'}
                          </p>
                        </div>
                        {activeCycle && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold whitespace-nowrap shrink-0">
                            Đang áp dụng
                          </span>
                        )}
                      </div>

                      {cycles.length > 0 && (
                        <div className="space-y-1.5 min-w-0">
                          {/* Compact 3-column Header */}
                          <div
                            className={`grid gap-1.5 px-1 text-[10px] font-semibold text-slate-500 ${
                              cycles.length > 1
                                ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.05fr)_26px]'
                                : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.05fr)]'
                            }`}
                          >
                            <span>Bắt đầu</span>
                            <span>Kết thúc</span>
                            <span className="truncate">Giá thuê (VNĐ)</span>
                            {cycles.length > 1 && <span className="sr-only">Xóa</span>}
                          </div>

                          {cycles.map((cycle, idx) => {
                            const isCurrent = activeCycle?.id === cycle.id;
                            return (
                              <div
                                key={cycle.id}
                                className={`rounded-xl border p-1.5 space-y-1 min-w-0 transition-colors ${
                                  isCurrent
                                    ? 'bg-[#E6F7F8]/45 border-[#0FA9B3]/60'
                                    : 'bg-white border-[#D9EFF1]'
                                }`}
                              >
                                <div
                                  className={`grid gap-1.5 items-center min-w-0 ${
                                    cycles.length > 1
                                      ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.05fr)_26px]'
                                      : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.05fr)]'
                                  }`}
                                >
                                  <input
                                    type="date"
                                    disabled={!canEdit}
                                    aria-label={`Ngày bắt đầu chu kỳ ${idx + 1}`}
                                    value={cycle.startDate}
                                    onChange={(e) =>
                                      updateCycleAt(idx, { startDate: e.target.value })
                                    }
                                    className="w-full min-w-0 min-h-[36px] px-1 sm:px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-[11px] sm:text-xs text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                                  />

                                  <input
                                    type="date"
                                    disabled={!canEdit}
                                    aria-label={`Ngày kết thúc chu kỳ ${idx + 1}`}
                                    value={cycle.endDate}
                                    onChange={(e) =>
                                      updateCycleAt(idx, { endDate: e.target.value })
                                    }
                                    className="w-full min-w-0 min-h-[36px] px-1 sm:px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-[11px] sm:text-xs text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                                  />

                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    disabled={!canEdit}
                                    aria-label={`Giá thuê VNĐ chu kỳ ${idx + 1}`}
                                    value={
                                      cycle.rentAmount > 0
                                        ? cycle.rentAmount.toLocaleString('vi-VN')
                                        : ''
                                    }
                                    onChange={(e) => {
                                      const digits = e.target.value.replace(/[^\d]/g, '');
                                      const parsed = digits
                                        ? Math.min(1_000_000_000_000, Math.max(0, Number(digits) || 0))
                                        : 0;
                                      updateCycleAt(idx, { rentAmount: parsed });
                                    }}
                                    placeholder="0"
                                    className="w-full min-w-0 min-h-[36px] px-1.5 sm:px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-[11px] sm:text-xs font-bold text-[#0F292E] text-right tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                                  />

                                  {cycles.length > 1 && (
                                    <button
                                      type="button"
                                      disabled={!canEdit}
                                      onClick={() => handleRemoveCycle(idx)}
                                      aria-label={`Xóa chu kỳ ${idx + 1}`}
                                      className="w-[26px] h-[30px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 transition-colors shrink-0"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>

                                {isCurrent && (
                                  <div className="flex items-center justify-between px-1">
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0B8A93]">
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#0FA9B3]" />
                                      Đang áp dụng
                                    </span>
                                    <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                                      Chu kỳ #{idx + 1}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={handleAddCycle}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-dashed border-[#0FA9B3]/60 bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Thêm chu kỳ</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Archived Read-only Banner or Kết thúc HĐ / Trả nhà Action */}
              {isArchived && liveBuilding.archivedSummary ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/75 p-4 space-y-2 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                    <Archive className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    <span>Tòa nhà đã kết thúc HĐ &amp; lưu trữ</span>
                  </div>
                  <p className="text-xs text-amber-800 leading-relaxed tabular-nums">
                    Thời gian vận hành:{' '}
                    <strong>
                      {formatDateDDMMYY(liveBuilding.archivedSummary.startDate)} →{' '}
                      {formatDateDDMMYY(liveBuilding.archivedSummary.endDate)}
                    </strong>{' '}
                    · Lợi nhuận lũy kế:{' '}
                    <strong
                      className={
                        liveBuilding.archivedSummary.cumulativeProfit < 0
                          ? 'text-rose-700'
                          : 'text-[#0B8A93]'
                      }
                    >
                      {formatVND(liveBuilding.archivedSummary.cumulativeProfit)}
                    </strong>{' '}
                    · ROI:{' '}
                    <strong>
                      {liveBuilding.archivedSummary.roiPercent !== null
                        ? `${liveBuilding.archivedSummary.roiPercent > 0 ? '+' : ''}${liveBuilding.archivedSummary.roiPercent.toFixed(2)}%`
                        : '—'}
                    </strong>
                    {liveBuilding.archivedSummary.note ? ` · ${liveBuilding.archivedSummary.note}` : ''}
                  </p>
                </div>
              ) : canArchiveBuilding ? (
                <div className="rounded-2xl border border-amber-200/90 bg-amber-50/55 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-1.5">
                      <CalendarX2 className="w-4 h-4 text-[#F59E0B] shrink-0" />
                      <span>Kết thúc hợp đồng nguyên căn / Trả nhà</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Tòa nhà sẽ chuyển sang mục <strong>Đã lưu trữ</strong>, chốt bản tổng kết lợi nhuận/ROI trọn đời và xóa các tài khoản <strong>Người thuê</strong> còn tồn đọng (giữ nguyên toàn bộ lịch sử &amp; tài khoản nội bộ).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveEndDate(new Date().toISOString().slice(0, 10));
                      setArchiveNote('');
                      setShowArchiveModal(true);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-600 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                  >
                    <Archive className="w-4 h-4 shrink-0" />
                    <span>Kết thúc HĐ / Trả nhà</span>
                  </button>
                </div>
              ) : null}

              {/* Master Lease Files (Images & PDF) */}
              <div className="pt-5 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F292E]">
                      File hợp đồng thuê nhà nguyên căn ({draft.leaseFiles.length}/15)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Tải ảnh chụp/PDF nhỏ (&le; 520KB) để đồng bộ qua Cloud, hoặc dán link Google Drive cho tệp dung lượng lớn.
                    </p>
                  </div>
                  {canEdit && (
                    <div>
                      <input
                        ref={leaseFileUploadRef}
                        type="file"
                        accept="image/*,.pdf,application/pdf"
                        multiple
                        onChange={handleUploadLeaseFiles}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => leaseFileUploadRef.current?.click()}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Upload className="w-4 h-4" />
                        <span>{uploadingMedia ? 'Đang tải...' : 'Tải lên Hợp đồng (Ảnh / PDF)'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={leaseLinkTitle}
                      onChange={(e) => setLeaseLinkTitle(e.target.value)}
                      placeholder="Tên file (VD: HĐ thuê nguyên căn PDF)"
                      className="sm:col-span-4 min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs focus:outline-none focus:border-[#0FA9B3]"
                    />
                    <input
                      type="url"
                      value={leaseLinkUrl}
                      onChange={(e) => setLeaseLinkUrl(e.target.value)}
                      placeholder="Dán link Google Drive / PDF (https://...)"
                      className="sm:col-span-6 min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs focus:outline-none focus:border-[#0FA9B3]"
                    />
                    <button
                      type="button"
                      onClick={handleAddLeaseLink}
                      className="sm:col-span-2 min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                    >
                      + Lưu link
                    </button>
                  </div>
                )}

                {draft.leaseFiles.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
                    <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm text-slate-600">Chưa có tệp hợp đồng nào được đính kèm.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-[#D9EFF1] overflow-hidden bg-white">
                    {draft.leaseFiles.map((file) => {
                      const isPdf = file.mimeType === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
                      return (
                        <div
                          key={file.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                isPdf ? 'bg-rose-50 text-rose-600' : 'bg-[#E6F7F8] text-[#0FA9B3]'
                              }`}
                            >
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#0F292E] truncate">{file.name}</p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {isPdf ? 'Tài liệu PDF' : 'Hình ảnh'} · {file.sizeLabel || 'Đã lưu'} · Tải lên{' '}
                                {file.uploadedAt}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleViewLeaseFile(file)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E6F7F8] hover:bg-teal-100 text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Xem hợp đồng</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadLeaseFile(file)}
                              aria-label={`Tải xuống ${file.name}`}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Tải xuống</span>
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleDeleteLeaseFile(file)}
                                aria-label={`Xóa ${file.name}`}
                                className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: NHẮC THỜI HẠN THIẾT BỊ PCCC */}
          {activeTab === 'pccc' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-2">
                    <Flame className="w-4 h-4 text-amber-600" />
                    <span>Theo dõi hạn kiểm định & bảo dưỡng thiết bị PCCC</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Tự động cảnh báo các thiết bị sắp đến hạn nạp sạc, thay pin hoặc quá hạn kiểm định trong 30 ngày.
                  </p>
                </div>
                {canAddPccc && (
                  <button
                    type="button"
                    onClick={() => openPcccForm()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm thiết bị PCCC</span>
                  </button>
                )}
              </div>

              {showAddPccc && (
                <form
                  onSubmit={handleSavePccc}
                  className="p-4 rounded-2xl border border-[#0FA9B3]/30 bg-[#E6F7F8]/35 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-[#0F292E]">
                      {editingPcccId ? 'Cập nhật thiết bị PCCC' : 'Thêm thiết bị PCCC mới'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddPccc(false);
                        setEditingPcccId(null);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tên thiết bị PCCC *
                      </label>
                      <input
                        type="text"
                        required
                        value={pName}
                        onChange={(e) => setPName(e.target.value)}
                        placeholder="Ví dụ: Bình chữa cháy bột ABC 4kg, Đèn sự cố..."
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Số lượng</label>
                      <input
                        type="number"
                        min={1}
                        value={pQty}
                        onChange={(e) => setPQty(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Vị trí lắp đặt</label>
                      <input
                        type="text"
                        value={pLocation}
                        onChange={(e) => setPLocation(e.target.value)}
                        placeholder="Hành lang tầng 1-3..."
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ngày kiểm tra / nạp gần nhất
                      </label>
                      <input
                        type="date"
                        value={pLastChecked}
                        onChange={(e) => setPLastChecked(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ngày hết hạn / kiểm định lại *
                      </label>
                      <input
                        type="date"
                        required
                        value={pExpiryDate}
                        onChange={(e) => setPExpiryDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
                      <input
                        type="text"
                        value={pNote}
                        onChange={(e) => setPNote(e.target.value)}
                        placeholder="Đơn vị nạp bình, tình trạng áp suất..."
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddPccc(false)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs font-semibold text-slate-700"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] text-white text-xs font-semibold"
                    >
                      {editingPcccId ? 'Lưu thiết bị' : 'Thêm thiết bị'}
                    </button>
                  </div>
                </form>
              )}

              {draft.pcccItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
                  <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-600">Chưa có thiết bị PCCC nào được theo dõi.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {draft.pcccItems.map((item) => {
                    const daysLeft = getDaysUntil(item.expiryDate);
                    const isExpired = daysLeft !== null && daysLeft < 0;
                    const isExpiring = daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
                    return (
                      <div
                        key={item.id}
                        className={`p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                          isExpired
                            ? 'bg-rose-50/65 border-rose-200'
                            : isExpiring
                              ? 'bg-amber-50/75 border-amber-200'
                              : 'bg-white border-[#D9EFF1]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[#0F292E]">{item.name}</span>
                            <span className="text-xs font-semibold text-slate-600 tabular-nums">
                              · SL: {item.quantity}
                            </span>
                            {daysLeft !== null && (
                              <span
                                className={`text-xs font-semibold tabular-nums ${
                                  isExpired
                                    ? 'text-rose-700'
                                    : isExpiring
                                      ? 'text-amber-800'
                                      : 'text-[#0FA9B3]'
                                }`}
                              >
                                ·{' '}
                                {isExpired
                                  ? `Quá hạn ${Math.abs(daysLeft)} ngày`
                                  : isExpiring
                                    ? `Còn ${daysLeft} ngày đến hạn`
                                    : `Còn ${daysLeft} ngày`}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            Vị trí: <span className="font-medium">{item.location || 'Chưa ghi vị trí'}</span> · Kiểm tra:{' '}
                            <span className="tabular-nums">
                              {item.lastChecked ? formatDateDDMMYY(item.lastChecked) : '—'}
                            </span>{' '}
                            · Hết hạn:{' '}
                            <span className="font-semibold tabular-nums">
                              {item.expiryDate ? formatDateDDMMYY(item.expiryDate) : '—'}
                            </span>
                          </p>
                          {item.note && <p className="text-xs text-slate-500">{item.note}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {canEditPccc && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleExtendPccc(item, 6)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                              >
                                +6 tháng
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExtendPccc(item, 12)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                              >
                                +12 tháng
                              </button>
                              <button
                                type="button"
                                onClick={() => openPcccForm(item)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                              >
                                Sửa
                              </button>
                            </>
                          )}
                          {canDeletePccc && (
                            <button
                              type="button"
                              onClick={() => handleDeletePccc(item.id)}
                              aria-label={`Xóa ${item.name}`}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: NỘI QUY TÒA NHÀ */}
          {activeTab === 'rules' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0F292E]">Nội quy sinh hoạt & An toàn tòa nhà</h3>
                  <p className="text-xs text-slate-500">
                    Chỉnh sửa linh hoạt theo từng tòa nhà và sao chép nhanh để gửi khách mới qua Zalo.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, houseRules: DEFAULT_HOUSE_RULES })}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      Dùng mẫu chuẩn
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyHouseRules}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E6F7F8] hover:bg-teal-100 border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {copiedRules ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedRules ? 'Đã sao chép nội quy' : 'Sao chép nội quy gửi Zalo'}</span>
                  </button>
                </div>
              </div>

              <textarea
                rows={11}
                disabled={!canEdit}
                value={draft.houseRules}
                onChange={(e) => setDraft({ ...draft, houseRules: e.target.value })}
                placeholder="Nhập nội quy giờ giấc, gửi xe, PCCC, giữ vệ sinh chung..."
                className="w-full px-4 py-3 rounded-2xl border border-[#D9EFF1] text-sm leading-relaxed disabled:bg-slate-50 focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-[#D9EFF1] bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  const confirmName = building.name.trim() || 'XOA TOA NHA';
                  requestDelete({
                    title: `Xóa tòa nhà ${building.name}`,
                    subtitle: `${liveRoomCount} phòng thuộc tòa nhà này`,
                    description: (
                      <>
                        Tòa nhà <strong>{building.name}</strong> cùng toàn bộ{' '}
                        <strong className="tabular-nums">{liveRoomCount} phòng</strong>, thông tin khách thuê, chi phí, tạm trú và tài sản liên quan sẽ bị xóa khỏi hệ thống.
                      </>
                    ),
                    confirmText: confirmName,
                    onConfirm: async () => {
                      await deleteBuilding(building.id);
                      onClose();
                    },
                  });
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa tòa nhà</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => handleSaveAll()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-4 h-4" />
                <span>Lưu hồ sơ tòa nhà</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Archive / Return Building Modal */}
      {showArchiveModal && canArchiveBuilding && (
        <div
          className="fixed inset-0 z-[70] bg-[#0F292E]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
          onClick={() => {
            if (!archiving) setShowArchiveModal(false);
          }}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8F4F5] flex items-start justify-between gap-3 bg-amber-50/60">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 text-[#F59E0B] flex items-center justify-center shrink-0">
                  <Archive className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#0F292E] leading-snug">
                    Kết thúc HĐ / Trả nhà
                  </h3>
                  <p className="text-xs text-slate-600 truncate mt-0.5">{liveBuilding.name}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={archiving}
                onClick={() => setShowArchiveModal(false)}
                aria-label="Đóng"
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-white/80 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5">
              <div className="space-y-1">
                <label
                  htmlFor="archive-end-date"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Ngày kết thúc / trả nhà
                </label>
                <input
                  id="archive-end-date"
                  type="date"
                  value={archiveEndDate}
                  onChange={(e) => setArchiveEndDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="archive-note"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Ghi chú thanh lý (không bắt buộc)
                </label>
                <textarea
                  id="archive-note"
                  rows={2}
                  value={archiveNote}
                  onChange={(e) => setArchiveNote(e.target.value)}
                  placeholder="Ví dụ: Đã nhận lại đủ tiền cọc nguyên căn, bàn giao chìa khóa..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 text-xs text-slate-700 space-y-1 leading-relaxed">
                <p>
                  • Tiền cọc nguyên căn chốt thu hồi:{' '}
                  <strong className="text-[#0B8A93] tabular-nums">
                    {formatVND(Math.max(0, Number(liveBuilding.masterDeposit) || 0))}
                  </strong>
                </p>
                <p>
                  • Tài khoản <strong>Người thuê</strong> sẽ bị xóa:{' '}
                  <strong className="text-rose-600 tabular-nums">
                    {buildingTenantAccountsCount} tài khoản
                  </strong>{' '}
                  (giữ nguyên lịch sử văn bản &amp; tài khoản nội bộ).
                </p>
                <p>
                  • Tòa nhà sẽ ẩn khỏi danh sách vận hành và chuyển vào mục{' '}
                  <strong>Đã lưu trữ</strong>.
                </p>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[#E8F4F5] bg-slate-50/70 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                disabled={archiving}
                onClick={() => setShowArchiveModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
              >
                Không đồng ý
              </button>
              <button
                type="button"
                disabled={archiving || !archiveEndDate}
                onClick={() => {
                  const chosenDate = archiveEndDate;
                  const chosenNote = archiveNote;
                  requestConfirm({
                    title: 'Xác nhận Kết thúc HĐ / Trả nhà',
                    subtitle: liveBuilding.name,
                    targetName: liveBuilding.name,
                    tone: 'amber',
                    changes: [
                      {
                        label: 'Trạng thái tòa nhà',
                        from: 'Đang kinh doanh',
                        to: `Đã lưu trữ (${formatDateDDMMYY(chosenDate)})`,
                      },
                      {
                        label: 'Tài khoản Người thuê còn lại',
                        from: `${buildingTenantAccountsCount} tài khoản`,
                        to: 'Xóa đăng nhập (giữ snapshot lịch sử)',
                      },
                    ],
                    description: (
                      <>
                        Hệ thống sẽ chốt bản tổng kết vốn, tiền cọc thu hồi, doanh thu, chi phí,{' '}
                        <strong>Tổng lợi nhuận lũy kế</strong> và <strong>ROI %</strong> trọn đời
                        trên Cloud Firestore. Không xóa tài khoản nội bộ.
                      </>
                    ),
                    confirmLabel: 'Đồng ý',
                    cancelLabel: 'Không đồng ý',
                    onConfirm: async () => {
                      setArchiving(true);
                      try {
                        const res = await archiveBuilding(liveBuilding.id, {
                          endDate: chosenDate,
                          note: chosenNote,
                        });
                        if (!res.ok) {
                          throw new Error(res.error || 'Không thể lưu trữ tòa nhà.');
                        }
                        setShowArchiveModal(false);
                        onClose();
                      } finally {
                        setArchiving(false);
                      }
                    },
                  });
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-600 text-white text-sm font-semibold disabled:opacity-60"
              >
                {archiving ? 'Đang xử lý...' : 'Đồng ý'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox for Zooming Slide or Floorplan Image */}
      {zoomImageSrc && (
        <div
          onClick={() => setZoomImageSrc(null)}
          className="fixed inset-0 z-[60] bg-slate-950/85 p-4 flex flex-col items-center justify-center gap-3"
        >
          <div className="w-full max-w-5xl flex items-center justify-between text-white">
            <span className="text-sm font-semibold truncate">{zoomTitle}</span>
            <button
              type="button"
              onClick={() => setZoomImageSrc(null)}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={zoomImageSrc}
            alt={zoomTitle}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-xl object-contain bg-white"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      {/* Lightbox for Zooming Live Building Floor & Room Schematic */}
      {zoomSchematic && (
        <div
          onClick={() => setZoomSchematic(false)}
          className="fixed inset-0 z-[60] bg-[#0F292E]/85 backdrop-blur-xs p-3 sm:p-6 flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-5xl max-h-[90vh] rounded-2xl border border-[#D9EFF1] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#D9EFF1] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                  Sơ đồ mặt bằng — {draft.name}
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  Ánh xạ trực tiếp {effectiveFloors.length} tầng · {buildingRooms.length} phòng từ Sơ đồ phòng
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomSchematic(false)}
                aria-label="Đóng sơ đồ phóng to"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[#D9EFF1] text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-5 bg-[#F4FAFB] overflow-y-auto flex-1 space-y-3">
              <BuildingSchematicPreview building={draft} rooms={buildingRooms} />

              <div className="rounded-xl border border-[#D9EFF1] bg-white px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                <span className="font-bold text-[#0F292E]">Ký hiệu:</span>
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span className="w-3 h-3 rounded bg-emerald-50 border border-emerald-500" />
                  Còn trống
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span className="w-3 h-3 rounded bg-[#E6F7F8] border border-[#0FA9B3]" />
                  Đang ở / Đã thu
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span className="w-3 h-3 rounded bg-amber-50 border border-[#F59E0B]" />
                  Sắp trống / Sắp thu
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span className="w-3 h-3 rounded bg-rose-50 border border-rose-500" />
                  Quá hạn
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300" />
                  Bảo trì
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Lease Document Viewer Modal (Images & PDF) */}
      {viewerLeaseFile && (
        <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs p-3 sm:p-6 flex items-center justify-center">
          <div className="bg-white w-full max-w-4xl h-[88vh] rounded-2xl border border-[#D9EFF1] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#D9EFF1] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0F292E] truncate">{viewerLeaseFile.file.name}</p>
                <p className="text-xs text-slate-500">Hợp đồng thuê nhà nguyên căn · {draft.name}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadLeaseFile(viewerLeaseFile.file)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải xuống</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewerLeaseFile(null)}
                  aria-label="Đóng xem hợp đồng"
                  className="min-h-[38px] min-w-[38px] rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 overflow-auto p-3 sm:p-5 flex items-center justify-center">
              {viewerLeaseFile.dataUrl.startsWith('http://') ||
              viewerLeaseFile.dataUrl.startsWith('https://') ? (
                <div className="bg-white rounded-2xl border border-[#D9EFF1] p-6 max-w-md w-full text-center space-y-4">
                  <FileText className="w-10 h-10 text-[#0FA9B3] mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#0F292E]">{viewerLeaseFile.file.name}</p>
                    <p className="text-xs text-slate-500 break-all">{viewerLeaseFile.dataUrl}</p>
                  </div>
                  <a
                    href={viewerLeaseFile.dataUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>Mở liên kết tài liệu</span>
                  </a>
                </div>
              ) : viewerLeaseFile.file.mimeType === 'application/pdf' ||
                viewerLeaseFile.file.name.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  title={viewerLeaseFile.file.name}
                  src={viewerLeaseFile.dataUrl}
                  className="w-full h-full rounded-xl bg-white border border-[#D9EFF1]"
                />
              ) : (
                <img
                  src={viewerLeaseFile.dataUrl}
                  alt={viewerLeaseFile.file.name}
                  className="max-h-full max-w-full object-contain rounded-xl bg-white shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {showQuickSeoImport && (
        <QuickSeoImportModal
          initialBuildingId={draft.id}
          onClose={() => setShowQuickSeoImport(false)}
        />
      )}
    </div>
  );
}
