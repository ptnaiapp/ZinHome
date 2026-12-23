import React, { useMemo, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  AlertTriangle,
  Bike,
  Calculator,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FileCheck2,
  History,
  ImagePlus,
  Link2,
  LogOut,
  Megaphone,
  Package,
  Plus,
  Receipt,
  Star,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  Building,
  ROOM_PAYMENT_META,
  ROOM_STATUS_META,
  ResidenceRecord,
  Room,
  RoomHistoryRecord,
  RoomHistoryType,
  RoomMember,
  RoomPaymentStatus,
  RoomStatus,
  RoomWaterBillingMode,
  calculateRoomMonthlyTotal,
  calculateRoomParkingFee,
  countRoomVehicles,
  createSafeId,
  dedupeInvoiceRoomHistories,
  findMatchingResidenceForMember,
  formatBuildingWaterDefaultLabel,
  formatDotNumberInput,
  formatVND,
  generateUniqueTenantUsername,
  getContractExpiryInfo,
  getDaysUntil,
  getDefaultFloorLabel,
  getEffectiveBuildingFloors,
  getEffectiveRoomSeoCommission,
  getResidenceWarning,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
  getRoomSeoAvailability,
  getRoomSeoImages,
  isAdminOrSuperAdmin,
  normalizeBillingDay,
  normalizeRoomWaterBillingMode,
  parseDotNumberInput,
  resolveEffectiveRoomRent,
  resolveRoomWaterConfig,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { useStore } from '../context/StoreContext';
import { compressImageFile } from '../lib/documentStorage';
import { estimateFirestoreDocBytes, MAX_FIRESTORE_DOC_BYTES } from '../lib/firebase';
import { useConfirmDelete } from './ConfirmDeleteModal';
import {
  DocumentLightbox,
  LightboxState,
  MemberResidenceDraft,
  createDraftFromResidence,
  createEmptyMemberResidenceDraft,
  hasMeaningfulResidenceDraft,
} from './MemberResidenceFields';
import { MemberUnifiedForm, createEmptyMemberDraft } from './MemberUnifiedForm';
import { AssetGroupCard } from './AssetGroupCard';
import { RoomUtilityHistoryPanel } from './RoomUtilityHistoryPanel';
import { buildRoomUtilityPeriodHistory } from '../lib/utilityHistory';

export type RoomModalTab = 'edit' | 'members' | 'assets' | 'history' | 'utility_history';

interface RoomActionModalProps {
  room: Room;
  building: Building;
  initialTab?: RoomModalTab;
  onSelectBillingMonth?: (monthKey: string) => void;
  onClose: () => void;
}

function addMonthsToDateStr(baseStr: string, months: number): string {
  const base = baseStr ? new Date(baseStr) : new Date();
  const target = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function RoomActionModal({
  room,
  building,
  initialTab = 'edit',
  onSelectBillingMonth,
  onClose,
}: RoomActionModalProps) {
  const {
    accounts,
    activeAccount,
    activePermissions,
    assets,
    invoices,
    residences,
    roomHistories,
    updateRoomPaymentStatus,
    updateRoomBilling,
    saveRoom,
    deleteRoom,
    checkoutRoom,
    addRoomHistory,
    deleteRoomHistory,
    showToast,
  } = useStore();

  const canDeleteHistory = isAdminOrSuperAdmin(activeAccount);
  const canEditRoom = activePermissions.rooms.edit;
  const canDeleteRoom = activePermissions.rooms.delete;
  const canUpdatePayment = activePermissions.rooms.updatePayment;
  const canEditMembers = activePermissions.rooms.editMembers;
  const canCalcBilling = activePermissions.rooms.calculateBilling;
  const canEditResidence =
    activePermissions.residence.create || activePermissions.residence.edit;
  const canViewResidence =
    activePermissions.residence.view || canEditResidence || canEditMembers;

  const { requestDelete, requestConfirm } = useConfirmDelete();
  const [activeTab, setActiveTab] = useState<RoomModalTab>(initialTab);
  const [copiedBill, setCopiedBill] = useState(false);
  const [showBillingPanel, setShowBillingPanel] = useState(false);
  const [showCheckoutPanel, setShowCheckoutPanel] = useState(false);

  const roomAssetsCount = useMemo(
    () =>
      assets.filter(
        (a) =>
          a.buildingId === building.id &&
          a.scope === 'room' &&
          a.roomId === room.id
      ).length,
    [assets, building.id, room.id]
  );

  const roomUtilityPeriods = useMemo(
    () =>
      buildRoomUtilityPeriodHistory({
        roomId: room.id,
        invoices,
        roomHistories,
      }),
    [room.id, invoices, roomHistories]
  );

  // Room basic & contract states
  const [code, setCode] = useState(room.code);
  const [floor, setFloor] = useState(String(room.floor));
  const [area, setArea] = useState(String(room.area));
  const [rentPrice, setRentPrice] = useState(() => formatDotNumberInput(room.rentPrice));
  const [promoStartDate, setPromoStartDate] = useState(room.promoStartDate || '');
  const [promoEndDate, setPromoEndDate] = useState(room.promoEndDate || '');
  const [promoRentAmount, setPromoRentAmount] = useState(() =>
    room.promoRentAmount && room.promoRentAmount > 0
      ? formatDotNumberInput(room.promoRentAmount)
      : ''
  );
  const [billingDay, setBillingDay] = useState(
    String(normalizeBillingDay(room.billingDay ?? building?.defaultBillingDay ?? 5))
  );
  const [depositManual, setDepositManual] = useState<boolean>(() => {
    if (typeof room.depositManual === 'boolean') return room.depositManual;
    const savedDeposit = Math.max(0, Math.round(Number(room.depositAmount) || 0));
    const savedRent = Math.max(0, Math.round(Number(room.rentPrice) || 0));
    return savedDeposit > 0 && savedDeposit !== savedRent;
  });
  const [depositAmount, setDepositAmount] = useState(() => {
    const savedDeposit = Math.max(0, Math.round(Number(room.depositAmount) || 0));
    if (savedDeposit > 0) return formatDotNumberInput(savedDeposit);
    if (room.depositManual === true) return '';
    return room.rentPrice > 0 ? formatDotNumberInput(room.rentPrice) : '';
  });
  const [status, setStatus] = useState<RoomStatus>(room.status);
  const [paymentStatus, setPaymentStatus] = useState<RoomPaymentStatus>(
    getRoomPaymentStatus(room)
  );
  const [tenantName, setTenantName] = useState(room.tenantName);
  const [tenantPhone, setTenantPhone] = useState(room.tenantPhone);
  const [contractStart, setContractStart] = useState(room.contractStart || '');
  const [contractEnd, setContractEnd] = useState(room.contractEnd || '');
  const [residenceExpiry, setResidenceExpiry] = useState(room.residenceExpiry || '');
  const [waterBillingMode, setWaterBillingMode] = useState<RoomWaterBillingMode>(
    normalizeRoomWaterBillingMode(room.waterBillingType ?? room.waterBillingMode)
  );
  const [customWaterPrice, setCustomWaterPrice] = useState(
    room.customWaterPrice !== undefined && room.customWaterPrice !== null
      ? formatDotNumberInput(room.customWaterPrice)
      : ''
  );
  const [imageUrl, setImageUrl] = useState(
    room.imageUrl || ROOM_PRESET_IMAGES[0]?.url || ''
  );
  const [description, setDescription] = useState(room.description);
  const [seoEnabled, setSeoEnabled] = useState<boolean>(
    room.status === 'vacant' ? room.seoEnabled !== false : false
  );
  const [seoCommissionOverride, setSeoCommissionOverride] = useState<boolean>(() => {
    if (typeof room.seoCommissionOverride === 'boolean') return room.seoCommissionOverride;
    const rVal = (room.seoCommission || '').trim();
    const bVal = (building.seoCommission || '').trim();
    return Boolean(rVal) && rVal !== bVal;
  });
  const [seoCommission, setSeoCommission] = useState<string>(() => {
    const rVal = (room.seoCommission || '').trim();
    const bVal = (building.seoCommission || '').trim();
    if (room.seoCommissionOverride === true) return room.seoCommission || '';
    if (room.seoCommissionOverride === false) return bVal || rVal;
    if (rVal) return rVal;
    return bVal;
  });
  const [renewalConfirmed, setRenewalConfirmed] = useState<boolean>(
    Boolean(room.renewalConfirmed)
  );
  const [newTenantDeposited, setNewTenantDeposited] = useState<boolean>(
    Boolean(room.newTenantDeposited)
  );
  const [seoImages, setSeoImages] = useState<string[]>(() => {
    const imgs = getRoomSeoImages(room);
    if (imgs.length > 0) return imgs;
    const defaultPreset = ROOM_PRESET_IMAGES[0]?.url || '';
    return defaultPreset ? [defaultPreset] : [];
  });
  const [presetFallbackUrl, setPresetFallbackUrl] = useState<string>(() => {
    const matched = [room.imageUrl, ...(room.seoImages || [])].find((u) =>
      ROOM_PRESET_IMAGES.some((p) => p.url === u)
    );
    return matched || ROOM_PRESET_IMAGES[0]?.url || '';
  });
  const [seoUrlInput, setSeoUrlInput] = useState('');
  const [uploadingSeoImages, setUploadingSeoImages] = useState(false);
  const seoPhotoInputRef = React.useRef<HTMLInputElement | null>(null);

  // Checkout states
  const todayIso = new Date().toISOString().slice(0, 10);
  const [checkoutDate, setCheckoutDate] = useState(todayIso);
  const [checkoutDeposit, setCheckoutDeposit] = useState(() =>
    formatDotNumberInput(room.depositAmount || room.rentPrice || 0)
  );
  const [checkoutNote, setCheckoutNote] = useState('');

  // Members, vehicles & inline residence drafts state
  const [initialMembersBundle] = useState(() => {
    const seededMembers: RoomMember[] =
      room.members && room.members.length > 0
        ? room.members
        : room.tenantName && room.tenantName.trim()
          ? [
              {
                id: `mem_${room.id}_1`,
                fullName: room.tenantName.trim(),
                phone: (room.tenantPhone || '').trim(),
                vehicleType:
                  (Number(room.parkingFee) || 0) > 0 || (Number(room.vehicleCount) || 0) > 0
                    ? 'Xe máy'
                    : 'Không có xe',
                licensePlate: '',
                isRepresentative: true,
                residenceExpiryDate: room.residenceExpiry || undefined,
              },
            ]
          : [];
    const drafts: Record<string, MemberResidenceDraft> = {};
    const matchedResIds = new Set<string>();
    const hasAnyRoomResidence = residences.some((r) => r.roomId === room.id);
    const anyMemberHasExpiry = seededMembers.some((m) =>
      Boolean((m.residenceExpiryDate || '').trim())
    );
    seededMembers.forEach((m, idx) => {
      const matched = findMatchingResidenceForMember(residences, {
        buildingId: room.buildingId,
        roomId: room.id,
        memberId: m.id,
        phone: m.phone,
        cccdNumber: m.cccdNumber,
        fullName: m.fullName,
        excludeIds: matchedResIds,
      });
      if (matched) {
        matchedResIds.add(matched.id);
        drafts[m.id] = createDraftFromResidence(matched);
      } else {
        const isRep = Boolean(m.isRepresentative || idx === 0);
        drafts[m.id] = createEmptyMemberResidenceDraft({
          ...m,
          fallbackExpiry:
            isRep && !hasAnyRoomResidence && !anyMemberHasExpiry
              ? room.residenceExpiry || ''
              : '',
        });
      }
    });
    return {
      seededMembers,
      drafts,
      matchedResIds: Array.from(matchedResIds),
    };
  });

  const [members, setMembers] = useState<RoomMember[]>(
    () => initialMembersBundle.seededMembers
  );
  const [memberResDrafts, setMemberResDrafts] = useState<
    Record<string, MemberResidenceDraft>
  >(() => initialMembersBundle.drafts);
  const initialMatchedResIdsRef = React.useRef<Set<string>>(
    new Set(initialMembersBundle.matchedResIds)
  );
  const touchedResMemberIdsRef = React.useRef<Set<string>>(new Set());
  const [membersDirty, setMembersDirty] = useState(false);
  const [resDraftsDirty, setResDraftsDirty] = useState(false);
  const [newMemberDraft, setNewMemberDraft] = useState<RoomMember | null>(() =>
    canEditMembers && initialMembersBundle.seededMembers.length === 0
      ? createEmptyMemberDraft(true)
      : null
  );
  const [newMemberResDraft, setNewMemberResDraft] = useState<MemberResidenceDraft>(() =>
    createEmptyMemberResidenceDraft()
  );
  const newMemberResTouchedRef = React.useRef(false);
  const [uploadingMemberIds, setUploadingMemberIds] = useState<Set<string>>(() => new Set());
  const [savingModal, setSavingModal] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  React.useEffect(() => {
    if (canEditMembers && members.length === 0 && !newMemberDraft) {
      setNewMemberDraft(createEmptyMemberDraft(true));
      setNewMemberResDraft(createEmptyMemberResidenceDraft());
      newMemberResTouchedRef.current = false;
    }
  }, [canEditMembers, members.length, newMemberDraft]);

  // Billing states
  const [elecOld, setElecOld] = useState(String(room.elecOld));
  const [elecNew, setElecNew] = useState(String(room.elecNew));
  const [waterOld, setWaterOld] = useState(String(room.waterOld));
  const [waterNew, setWaterNew] = useState(String(room.waterNew));
  const [occupants, setOccupants] = useState(
    String(
      room.members && room.members.length > 0
        ? room.members.length
        : room.status === 'vacant' && !room.tenantName.trim()
          ? Math.max(0, Number(room.occupants) || 0)
          : room.occupants || 1
    )
  );
  const [manualVehicles, setManualVehicles] = useState(
    String(
      room.members && room.members.length > 0
        ? countRoomVehicles(room.members)
        : room.vehicleCount || 0
    )
  );
  const [serviceFee, setServiceFee] = useState(() => formatDotNumberInput(room.serviceFee));
  const [parkingFee, setParkingFee] = useState(() => formatDotNumberInput(room.parkingFee));

  // History filter & add maintenance states
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | RoomHistoryType>('all');
  const [historyYearFilter, setHistoryYearFilter] = useState<string>('all');
  const [showAddMaintenance, setShowAddMaintenance] = useState(false);
  const [maintDate, setMaintDate] = useState(todayIso);
  const [maintContent, setMaintContent] = useState('');
  const [maintCost, setMaintCost] = useState('');
  const [maintHandler, setMaintHandler] = useState('');

  const syncedCounts = useMemo(() => {
    if (members.length > 0) {
      const occ = members.length;
      const veh = countRoomVehicles(members);
      return { occupants: occ, vehicles: veh, fromMembers: true };
    }
    return {
      occupants: Math.max(0, Number(occupants) || 0),
      vehicles: Math.max(0, Number(manualVehicles) || 0),
      fromMembers: false,
    };
  }, [members, occupants, manualVehicles]);

  const applyMembersUpdate = (
    nextMembers: RoomMember[],
    options?: {
      syncRep?: boolean;
      prevRepName?: string;
      prevRepPhone?: string;
      removedMemberName?: string;
      removedWasRep?: boolean;
    }
  ): { autoStatusChanged: 'occupied' | 'vacant' | null } => {
    setMembers(nextMembers);
    setMembersDirty(true);
    const namedMembers = nextMembers.filter((m) => m.fullName.trim().length > 0);
    const nextOcc = nextMembers.length;
    const nextVeh = countRoomVehicles(nextMembers);
    setOccupants(String(nextOcc));
    setManualVehicles(String(nextVeh));

    const currentTenant = tenantName.trim();
    const currentPhone = tenantPhone.trim();
    let nextTenantName = tenantName;
    let nextTenantPhone = tenantPhone;

    if (nextMembers.length > 0) {
      const rep = nextMembers.find((m) => m.isRepresentative) || nextMembers[0];
      const matchesPrevRep = Boolean(
        options?.prevRepName?.trim() &&
          currentTenant.toLowerCase() === options.prevRepName.trim().toLowerCase()
      );
      const matchesPrevPhone = Boolean(
        options?.prevRepPhone?.trim() && currentPhone === options.prevRepPhone.trim()
      );
      if (options?.syncRep || !currentTenant || matchesPrevRep) {
        nextTenantName = rep.fullName;
        setTenantName(rep.fullName);
      }
      if (options?.syncRep || !currentPhone || matchesPrevPhone || matchesPrevRep) {
        nextTenantPhone = rep.phone;
        setTenantPhone(rep.phone);
      }
    } else {
      const removedMatchesTenant = Boolean(
        options?.removedMemberName?.trim() &&
          currentTenant.toLowerCase() === options.removedMemberName.trim().toLowerCase()
      );
      if (removedMatchesTenant || options?.removedWasRep) {
        nextTenantName = '';
        nextTenantPhone = '';
        setTenantName('');
        setTenantPhone('');
      }
    }

    let nextStatus: RoomStatus = status;
    let autoStatusChanged: 'occupied' | 'vacant' | null = null;
    if (namedMembers.length > 0 && status === 'vacant') {
      nextStatus = 'occupied';
      setStatus('occupied');
      setSeoEnabled(false);
      autoStatusChanged = 'occupied';
    } else if (
      namedMembers.length === 0 &&
      !nextTenantName.trim() &&
      (status === 'occupied' || status === 'expiring')
    ) {
      nextStatus = 'vacant';
      setStatus('vacant');
      setSeoEnabled(room.status === 'vacant' ? room.seoEnabled !== false : true);
      autoStatusChanged = 'vacant';
    }

    const policyParking = calculateRoomParkingFee(
      {
        ...room,
        status: nextStatus,
        tenantName: nextTenantName,
        tenantPhone: nextTenantPhone,
        members: nextMembers,
        vehicleCount: nextVeh,
      },
      building
    );
    setParkingFee(String(policyParking.parkingFee));
    return { autoStatusChanged };
  };

  const handleUpdateMemberResDraft = React.useCallback(
    (memberId: string, updater: (prev: MemberResidenceDraft) => MemberResidenceDraft) => {
      touchedResMemberIdsRef.current.add(memberId);
      setResDraftsDirty(true);
      setMemberResDrafts((prev) => {
        const current = prev[memberId] || createEmptyMemberResidenceDraft();
        return { ...prev, [memberId]: updater(current) };
      });
    },
    []
  );

  const handleMemberUploadingChange = React.useCallback((memberId: string, busy: boolean) => {
    setUploadingMemberIds((prev) => {
      const has = prev.has(memberId);
      if (busy === has) return prev;
      const next = new Set(prev);
      if (busy) next.add(memberId);
      else next.delete(memberId);
      return next;
    });
  }, []);

  const handleOpenAddMember = () => {
    setNewMemberDraft(createEmptyMemberDraft(members.length === 0));
    setNewMemberResDraft(createEmptyMemberResidenceDraft());
    newMemberResTouchedRef.current = false;
  };

  const handleCancelAddMember = () => {
    if (newMemberDraft) {
      handleMemberUploadingChange(newMemberDraft.id, false);
    }
    setNewMemberDraft(null);
    setNewMemberResDraft(createEmptyMemberResidenceDraft());
    newMemberResTouchedRef.current = false;
  };

  const promoteNewMemberAndOpenNext = () => {
    if (!newMemberDraft || !newMemberDraft.fullName.trim()) return;
    if (uploadingMemberIds.has(newMemberDraft.id)) {
      showToast('Vui lòng chờ nén ảnh xong rồi thêm thành viên tiếp theo');
      return;
    }
    const promoted: RoomMember = {
      ...newMemberDraft,
      fullName: newMemberDraft.fullName.trim(),
      phone: newMemberDraft.phone.trim(),
      vehicleType: newMemberDraft.vehicleType || 'Không có xe',
      licensePlate:
        newMemberDraft.vehicleType === 'Không có xe'
          ? ''
          : newMemberDraft.licensePlate.trim().toUpperCase(),
      isRepresentative: members.length === 0,
    };
    const draftSnapshot = newMemberResDraft;
    setMemberResDrafts((prev) => ({
      ...prev,
      [promoted.id]: draftSnapshot,
    }));
    if (newMemberResTouchedRef.current || hasMeaningfulResidenceDraft(draftSnapshot)) {
      touchedResMemberIdsRef.current.add(promoted.id);
      setResDraftsDirty(true);
    }
    applyMembersUpdate([...members, promoted]);
    setNewMemberDraft(createEmptyMemberDraft(false));
    setNewMemberResDraft(createEmptyMemberResidenceDraft());
    newMemberResTouchedRef.current = false;
    showToast(`Đã giữ ${promoted.fullName} vào danh sách · mời nhập thành viên tiếp theo`);
  };

  const handleAddMemberButtonClick = () => {
    if (!newMemberDraft) {
      handleOpenAddMember();
      return;
    }
    if (newMemberDraft.fullName.trim()) {
      promoteNewMemberAndOpenNext();
      return;
    }
    if (members.length > 0) {
      handleCancelAddMember();
      return;
    }
    showToast('Vui lòng nhập họ và tên thành viên đầu tiên trước khi thêm người tiếp theo');
  };

  const handleUpdateNewMember = (patch: Partial<RoomMember>) => {
    setNewMemberDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleUpdateNewMemberResDraft = React.useCallback(
    (updater: (prev: MemberResidenceDraft) => MemberResidenceDraft) => {
      newMemberResTouchedRef.current = true;
      setNewMemberResDraft((prev) => updater(prev));
    },
    []
  );

  const handleUpdateMember = (memberId: string, patch: Partial<RoomMember>) => {
    const prevRep = members.find((m) => m.isRepresentative) || members[0];
    const next = members.map((m) => (m.id === memberId ? { ...m, ...patch } : m));
    applyMembersUpdate(next, {
      prevRepName: prevRep?.fullName,
      prevRepPhone: prevRep?.phone,
    });
  };

  const handleSetRepresentative = (memberId: string) => {
    const next = members.map((m) => ({
      ...m,
      isRepresentative: m.id === memberId,
    }));
    applyMembersUpdate(next, { syncRep: true });
  };

  const handleRemoveMember = (memberId: string) => {
    const memberIndex = members.findIndex((m) => m.id === memberId);
    const target = memberIndex >= 0 ? members[memberIndex] : undefined;
    const displayName =
      target?.fullName.trim() || `Thành viên #${memberIndex >= 0 ? memberIndex + 1 : 1}`;
    const existingResId = target ? memberResDrafts[target.id]?.existingId : undefined;
    const linkedRes = existingResId
      ? residences.find((r) => r.id === existingResId)
      : undefined;
    const linkedTenantAcc = target
      ? accounts.find((a) => a.role === 'tenant' && a.linkedMemberId === target.id)
      : undefined;
    requestDelete({
      title: `Xóa thành viên phòng ${room.code}`,
      subtitle: building.name,
      description: (
        <>
          Thành viên <strong>{displayName}</strong> cùng thông tin liên hệ và phương tiện của người này sẽ bị xóa khỏi phòng <strong>{room.code}</strong>.
          {linkedRes && (
            <> Hồ sơ tạm trú tương ứng của người này cũng sẽ bị xóa khi bạn nhấn Lưu.</>
          )}
          {linkedTenantAcc && (
            <> Tài khoản đăng nhập <strong>@{linkedTenantAcc.username}</strong> của người thuê này cũng sẽ bị xóa khi bạn nhấn Lưu.</>
          )}
        </>
      ),
      confirmText: displayName,
      onConfirm: () => {
        const filtered = members.filter((m) => m.id !== memberId);
        if (filtered.length > 0 && !filtered.some((m) => m.isRepresentative)) {
          filtered[0] = { ...filtered[0], isRepresentative: true };
        }
        setMemberResDrafts((prev) => {
          if (!(memberId in prev)) return prev;
          const copy = { ...prev };
          delete copy[memberId];
          return copy;
        });
        touchedResMemberIdsRef.current.delete(memberId);
        handleMemberUploadingChange(memberId, false);
        if (existingResId) {
          setResDraftsDirty(true);
        }
        const { autoStatusChanged } = applyMembersUpdate(filtered, {
          prevRepName: target?.isRepresentative ? target.fullName : undefined,
          prevRepPhone: target?.isRepresentative ? target.phone : undefined,
          removedMemberName: target?.fullName || '',
          removedWasRep: Boolean(target?.isRepresentative),
        });
        if (autoStatusChanged === 'vacant') {
          showToast('Đã xóa hết thành viên · phòng sẽ chuyển sang Trống khi nhấn Lưu');
        }
      },
    });
  };

  const parsedRentPrice = parseDotNumberInput(rentPrice);
  const parsedDepositAmount = parseDotNumberInput(depositAmount);
  const parsedPromoRentAmount = parseDotNumberInput(promoRentAmount);
  const parsedServiceFee = parseDotNumberInput(serviceFee);
  const parsedParkingFee = parseDotNumberInput(parkingFee);

  const parsedCustomWaterPrice =
    waterBillingMode !== 'building_default' && customWaterPrice.trim() !== ''
      ? parseDotNumberInput(customWaterPrice)
      : undefined;

  const livePromoInfo = useMemo(
    () =>
      resolveEffectiveRoomRent({
        rentPrice: parsedRentPrice,
        promoStartDate: promoStartDate.trim(),
        promoEndDate: promoEndDate.trim(),
        promoRentAmount: parsedPromoRentAmount > 0 ? parsedPromoRentAmount : undefined,
      }),
    [parsedRentPrice, promoStartDate, promoEndDate, parsedPromoRentAmount]
  );

  const resolvedWaterConfig = useMemo(() => {
    return resolveRoomWaterConfig(
      {
        ...room,
        waterBillingMode,
        waterBillingType: waterBillingMode,
        customWaterPrice: parsedCustomWaterPrice,
      },
      building
    );
  }, [room, building, waterBillingMode, parsedCustomWaterPrice]);

  const policyParkingCalc = useMemo(() => {
    return calculateRoomParkingFee(
      {
        ...room,
        status,
        members,
        vehicleCount: syncedCounts.vehicles,
      },
      building
    );
  }, [room, status, members, syncedCounts.vehicles, building]);

  const billingCalc = useMemo(() => {
    return calculateRoomMonthlyTotal(
      {
        ...room,
        status,
        members,
        rentPrice: parsedRentPrice,
        promoStartDate: promoStartDate.trim() || undefined,
        promoEndDate: promoEndDate.trim() || undefined,
        promoRentAmount: parsedPromoRentAmount > 0 ? parsedPromoRentAmount : undefined,
        occupants: syncedCounts.occupants,
        elecOld: Number(elecOld) || 0,
        elecNew: Number(elecNew) || 0,
        waterOld: Number(waterOld) || 0,
        waterNew: Number(waterNew) || 0,
        waterBillingMode,
        waterBillingType: waterBillingMode,
        customWaterPrice: parsedCustomWaterPrice,
        serviceFee: parsedServiceFee,
        parkingFee: parsedParkingFee,
      },
      building
    );
  }, [
    room,
    building,
    status,
    members,
    parsedRentPrice,
    promoStartDate,
    promoEndDate,
    parsedPromoRentAmount,
    syncedCounts.occupants,
    elecOld,
    elecNew,
    waterOld,
    waterNew,
    waterBillingMode,
    parsedCustomWaterPrice,
    parsedServiceFee,
    parsedParkingFee,
  ]);

  const draftContractInfo = useMemo(() => {
    return getContractExpiryInfo({
      ...room,
      status,
      contractEnd,
    });
  }, [room, status, contractEnd]);

  const draftContractDaysLeft = useMemo(
    () => getDaysUntil(contractEnd.trim()),
    [contractEnd]
  );

  const draftSeoAvailability = useMemo(
    () =>
      getRoomSeoAvailability({
        status,
        seoEnabled,
        contractEnd: contractEnd.trim(),
        renewalConfirmed,
        newTenantDeposited,
      }),
    [status, seoEnabled, contractEnd, renewalConfirmed, newTenantDeposited]
  );

  const draftDueInfo = useMemo(() => {
    return getRoomBillingDueInfo(
      {
        ...room,
        status,
        tenantName,
        paymentStatus,
        isPaidThisMonth: paymentStatus === 'paid',
        billingDay: normalizeBillingDay(Number(billingDay)),
      },
      new Date(),
      building?.defaultBillingDay
    );
  }, [room, status, tenantName, paymentStatus, billingDay, building?.defaultBillingDay]);

  const liveResidenceExpiry = useMemo(() => {
    if (members.length > 0) {
      const rep = members.find((m) => m.isRepresentative) || members[0];
      const repExp = (
        memberResDrafts[rep.id]?.expiryDate ??
        rep.residenceExpiryDate ??
        ''
      ).trim();
      if (repExp) return repExp;
      for (const m of members) {
        const exp = (
          memberResDrafts[m.id]?.expiryDate ??
          m.residenceExpiryDate ??
          ''
        ).trim();
        if (exp) return exp;
      }
      if (!membersDirty && !resDraftsDirty && status !== 'vacant') {
        return residenceExpiry.trim();
      }
      return '';
    }
    return status === 'vacant' ? '' : residenceExpiry.trim();
  }, [members, memberResDrafts, membersDirty, resDraftsDirty, status, residenceExpiry]);

  const statusMeta = ROOM_STATUS_META[status];
  const currentPaymentMeta = ROOM_PAYMENT_META[paymentStatus];
  const resWarning = useMemo(
    () => getResidenceWarning({ ...room, residenceExpiry: liveResidenceExpiry }),
    [room, liveResidenceExpiry]
  );

  // Histories for this room sorted newest-first (dedupe invoice rows per month)
  const roomHistoryList = useMemo<RoomHistoryRecord[]>(() => {
    return dedupeInvoiceRoomHistories(
      roomHistories.filter((h) => h.roomId === room.id)
    ).sort((a, b) => {
      const dCmp = (b.occurredAt || '').localeCompare(a.occurredAt || '');
      if (dCmp !== 0) return dCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [roomHistories, room.id]);

  const availableHistoryYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    roomHistoryList.forEach((h) => {
      const y = (h.occurredAt || h.monthKey || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) {
        years.add(y);
      }
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [roomHistoryList]);

  const filteredHistories = useMemo(() => {
    return roomHistoryList.filter((h) => {
      if (historyTypeFilter !== 'all' && h.type !== historyTypeFilter) return false;
      if (historyYearFilter !== 'all') {
        const itemYear = (h.occurredAt || h.monthKey || '').slice(0, 4);
        if (itemYear !== historyYearFilter) return false;
      }
      return true;
    });
  }, [roomHistoryList, historyTypeFilter, historyYearFilter]);

  const handleCopyBill = async () => {
    const waterLine =
      billingCalc.waterMode === 'per_person'
        ? `3. Tiền nước: ${billingCalc.occupants} người × ${formatVND(billingCalc.waterUnitPrice)} = ${formatVND(billingCalc.waterCost)}`
        : billingCalc.waterMode === 'per_room'
          ? `3. Tiền nước (khoán cố định/tháng): ${formatVND(billingCalc.waterCost)}`
          : `3. Tiền nước: ${waterNew} - ${waterOld} = ${billingCalc.waterUsed} m³ × ${formatVND(billingCalc.waterUnitPrice)} = ${formatVND(billingCalc.waterCost)}`;

    const effectiveDueDay = normalizeBillingDay(Number(billingDay));
    const rentBillLine = billingCalc.isPromoActive
      ? `1. Tiền thuê phòng (Đang giảm giá): ${formatVND(billingCalc.effectiveRent)} (gốc ${formatVND(billingCalc.originalRent)})`
      : `1. Tiền thuê phòng: ${formatVND(billingCalc.effectiveRent)}`;
    const lines = [
      `PHIẾU BÁO TIỀN PHÒNG ${code || room.code} — ${building.name}`,
      tenantName ? `Khách thuê: ${tenantName}` : null,
      `--------------------------------`,
      rentBillLine,
      `2. Tiền điện: ${elecNew} - ${elecOld} = ${billingCalc.elecUsed} kWh x ${formatVND(building.defaultElecPrice)} = ${formatVND(billingCalc.elecCost)}`,
      waterLine,
      `4. Phí sinh hoạt: ${formatVND(parsedServiceFee)}`,
      `5. Phí gửi xe (${syncedCounts.vehicles} xe): ${formatVND(parsedParkingFee)}`,
      `--------------------------------`,
      `TỔNG CỘNG THANH TOÁN: ${formatVND(billingCalc.total)}`,
      `Vui lòng thanh toán trước ngày ${String(effectiveDueDay).padStart(2, '0')} hàng tháng. Xin cảm ơn!`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedBill(true);
      showToast(`Đã sao chép phiếu báo tiền ${code || room.code}`);
      setTimeout(() => setCopiedBill(false), 2200);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleSaveMeters = async (nextPaymentStatus: RoomPaymentStatus) => {
    const isPaid = nextPaymentStatus === 'paid';
    setPaymentStatus(nextPaymentStatus);
    await updateRoomBilling(room.id, {
      occupants: syncedCounts.occupants,
      vehicleCount: syncedCounts.vehicles,
      members,
      tenantName: tenantName.trim(),
      tenantPhone: tenantPhone.trim(),
      elecOld: Math.max(0, Number(elecOld) || 0),
      elecNew: Math.max(0, Number(elecNew) || 0),
      waterOld: Math.max(0, Number(waterOld) || 0),
      waterNew: Math.max(0, Number(waterNew) || 0),
      waterBillingMode,
      waterBillingType: waterBillingMode,
      customWaterPrice: parsedCustomWaterPrice ?? null,
      serviceFee: parsedServiceFee,
      parkingFee: parsedParkingFee,
      paymentStatus: nextPaymentStatus,
      isPaidThisMonth: isPaid,
      paidAmount: isPaid ? billingCalc.total : 0,
    });
  };

  const persistRoomAndMembers = async (closeAfter = true, includeNewMember = true) => {
    if (!code.trim() || savingModal || uploadingMemberIds.size > 0) return;
    const isPaid = paymentStatus === 'paid';
    const pendingMember: RoomMember | null =
      includeNewMember && newMemberDraft && newMemberDraft.fullName.trim().length > 0
        ? {
            ...newMemberDraft,
            fullName: newMemberDraft.fullName.trim(),
            phone: newMemberDraft.phone.trim(),
            vehicleType: newMemberDraft.vehicleType || 'Không có xe',
            licensePlate:
              newMemberDraft.vehicleType === 'Không có xe'
                ? ''
                : newMemberDraft.licensePlate.trim().toUpperCase(),
            isRepresentative: members.length === 0,
          }
        : null;
    const effectiveMembers = pendingMember ? [...members, pendingMember] : members;
    const effectiveResDrafts: Record<string, MemberResidenceDraft> = pendingMember
      ? { ...memberResDrafts, [pendingMember.id]: newMemberResDraft }
      : memberResDrafts;

    const nextOccupants = pendingMember ? effectiveMembers.length : syncedCounts.occupants;
    const nextVehicles = pendingMember
      ? countRoomVehicles(effectiveMembers)
      : syncedCounts.vehicles;
    const parsedFloor =
      floor.trim() !== '' && !Number.isNaN(Number(floor))
        ? Math.max(0, Math.round(Number(floor)))
        : 1;

    const syncedMembers: RoomMember[] = effectiveMembers.map((m) => {
      const draft = effectiveResDrafts[m.id];
      if (!draft) return m;
      const isPendingNew = pendingMember !== null && m.id === pendingMember.id;
      const shouldCarryMeta =
        Boolean(draft.existingId) ||
        touchedResMemberIdsRef.current.has(m.id) ||
        (isPendingNew && hasMeaningfulResidenceDraft(draft)) ||
        Boolean(
          m.cccdNumber ||
            m.residenceStatus ||
            m.residenceRegisteredDate ||
            m.residenceExpiryDate
        );
      if (!shouldCarryMeta) return m;
      return {
        ...m,
        cccdNumber: draft.cccdNumber.trim() || undefined,
        residenceStatus: draft.status,
        residenceRegisteredDate: draft.registeredDate.trim() || undefined,
        residenceExpiryDate: draft.expiryDate.trim() || undefined,
      };
    });

    const namedMembers = syncedMembers.filter((m) => m.fullName.trim().length > 0);
    const firstRep = namedMembers.find((m) => m.isRepresentative) || namedMembers[0];
    const resolvedTenantName =
      namedMembers.length > 0
        ? firstRep?.fullName.trim() || ''
        : membersDirty
          ? ''
          : tenantName.trim();
    const resolvedTenantPhone =
      namedMembers.length > 0
        ? firstRep?.phone.trim() || ''
        : membersDirty
          ? ''
          : tenantPhone.trim();
    const hasOccupantNow = Boolean(resolvedTenantName) || namedMembers.length > 0;
    const hadOccupantBefore =
      Boolean(room.tenantName.trim()) ||
      (room.members || []).some((m) => m.fullName.trim().length > 0);
    let resolvedStatus: RoomStatus = status;
    if (hasOccupantNow && resolvedStatus === 'vacant') {
      resolvedStatus = 'occupied';
    } else if (
      !hasOccupantNow &&
      hadOccupantBefore &&
      (resolvedStatus === 'occupied' || resolvedStatus === 'expiring')
    ) {
      resolvedStatus = 'vacant';
    }
    const resolvedSeoEnabled =
      resolvedStatus === 'vacant' ? (status !== 'vacant' ? true : seoEnabled) : false;

    const nextParkingFee = pendingMember
      ? calculateRoomParkingFee(
          {
            ...room,
            status: resolvedStatus,
            tenantName: resolvedTenantName,
            tenantPhone: resolvedTenantPhone,
            members: syncedMembers,
            vehicleCount: nextVehicles,
          },
          building
        ).parkingFee
      : parsedParkingFee;

    let resolvedResidenceExpiry =
      resolvedStatus === 'vacant' && !hasOccupantNow ? '' : liveResidenceExpiry;
    if (pendingMember && !(resolvedStatus === 'vacant' && !hasOccupantNow)) {
      const repExpiry = firstRep
        ? (
            effectiveResDrafts[firstRep.id]?.expiryDate ??
            firstRep.residenceExpiryDate ??
            ''
          ).trim()
        : '';
      if (repExpiry) {
        resolvedResidenceExpiry = repExpiry;
      } else {
        const anyExpiry = syncedMembers
          .map((m) => (effectiveResDrafts[m.id]?.expiryDate ?? m.residenceExpiryDate ?? '').trim())
          .find(Boolean);
        resolvedResidenceExpiry = anyExpiry || liveResidenceExpiry;
      }
    }

    const finalOccupants =
      !pendingMember && resolvedStatus === 'vacant' && !hasOccupantNow ? 0 : nextOccupants;
    const finalVehicles =
      !pendingMember && resolvedStatus === 'vacant' && !hasOccupantNow ? 0 : nextVehicles;

    const cleanCode = code.trim();
    const cleanPromoStart = promoStartDate.trim();
    const cleanPromoEnd = promoEndDate.trim();
    if (cleanPromoStart && cleanPromoEnd && cleanPromoStart > cleanPromoEnd) {
      showToast('Ngày bắt đầu ưu đãi không được lớn hơn ngày kết thúc');
      return;
    }
    const cleanPromoRent =
      parsedPromoRentAmount > 0 && (cleanPromoStart || cleanPromoEnd)
        ? parsedPromoRentAmount
        : undefined;

    const provisionalRoom: Room = {
      ...room,
      code: cleanCode,
      floor: parsedFloor,
      area: Math.max(1, Number(area) || 1),
      occupants: finalOccupants,
      waterQuota: finalOccupants,
      vehicleCount: finalVehicles,
      rentPrice: parsedRentPrice,
      promoStartDate: cleanPromoRent ? cleanPromoStart || undefined : undefined,
      promoEndDate: cleanPromoRent ? cleanPromoEnd || undefined : undefined,
      promoRentAmount: cleanPromoRent,
      billingDay: normalizeBillingDay(Number(billingDay)),
      depositAmount: depositManual ? parsedDepositAmount : parsedDepositAmount || parsedRentPrice,
      depositManual,
      status: resolvedStatus,
      parkingFee: nextParkingFee,
      serviceFee: parsedServiceFee,
      elecOld: Math.max(0, Number(elecOld) || 0),
      elecNew: Math.max(0, Number(elecNew) || 0),
      waterOld: Math.max(0, Number(waterOld) || 0),
      waterNew: Math.max(0, Number(waterNew) || 0),
      waterBillingMode,
      waterBillingType: waterBillingMode,
      customWaterPrice: parsedCustomWaterPrice,
    };
    const nextPaidAmount = isPaid
      ? calculateRoomMonthlyTotal(provisionalRoom, building).total
      : 0;

    const mergedImages = seoImages.length > 0 ? seoImages : imageUrl.trim() ? [imageUrl.trim()] : [];
    const primaryImg = (mergedImages[0] || imageUrl.trim()).trim();
    const inRenewalWindow30 =
      Boolean(contractEnd.trim()) &&
      draftContractDaysLeft !== null &&
      draftContractDaysLeft >= 1 &&
      draftContractDaysLeft <= 30;

    const nextRoomPayload: Room = {
      ...provisionalRoom,
      tenantName: resolvedTenantName,
      tenantPhone: resolvedTenantPhone,
      contractStart: contractStart.trim(),
      contractEnd: contractEnd.trim(),
      residenceExpiry: resolvedResidenceExpiry,
      paymentStatus,
      isPaidThisMonth: isPaid,
      paidAmount: nextPaidAmount,
      members: syncedMembers,
      imageUrl: primaryImg,
      seoImages: mergedImages.slice(0, 10),
      seoEnabled: resolvedSeoEnabled,
      seoCommission: (() => {
        const trimmed = seoCommission.trim();
        const bVal = (building.seoCommission || '').trim();
        if (!trimmed) return bVal;
        return trimmed;
      })(),
      seoCommissionOverride: (() => {
        const trimmed = seoCommission.trim();
        const bVal = (building.seoCommission || '').trim();
        if (!trimmed) return false;
        if (!seoCommissionOverride && trimmed === bVal) return false;
        return trimmed !== bVal;
      })(),
      renewalConfirmed: inRenewalWindow30 ? renewalConfirmed : false,
      newTenantDeposited:
        resolvedStatus === 'vacant' && !inRenewalWindow30 ? false : newTenantDeposited,
      description: description.trim(),
    };

    const shouldSyncExplicitResidences = membersDirty || resDraftsDirty || pendingMember !== null;
    let saveOptions:
      | {
          residencesToUpsert: ResidenceRecord[];
          residenceIdsToDelete: string[];
          skipAutoResidenceSync: true;
        }
      | undefined;

    if (shouldSyncExplicitResidences) {
      const residencesToUpsert: ResidenceRecord[] = [];
      const survivingResIds = new Set<string>();

      for (const m of namedMembers) {
        const draft = effectiveResDrafts[m.id];
        if (!draft) continue;
        const wasTouched =
          touchedResMemberIdsRef.current.has(m.id) ||
          (pendingMember !== null &&
            m.id === pendingMember.id &&
            (newMemberResTouchedRef.current || hasMeaningfulResidenceDraft(draft)));
        const cleanContracts = draft.contractRefs.map((r) => r.trim()).filter(Boolean);
        const cleanName = m.fullName.trim();
        const cleanPhone = m.phone.trim();

        if (draft.existingId) {
          survivingResIds.add(draft.existingId);
          const orig = residences.find((r) => r.id === draft.existingId);
          const metaChanged =
            !orig ||
            orig.buildingId !== room.buildingId ||
            orig.roomId !== room.id ||
            orig.roomCode !== cleanCode ||
            (orig.memberId || '') !== m.id ||
            orig.tenantName !== cleanName ||
            orig.phone !== cleanPhone;
          if (!wasTouched && !metaChanged) continue;

          residencesToUpsert.push({
            id: draft.existingId,
            ownerId: draft.ownerId || orig?.ownerId || room.ownerId || '',
            buildingId: room.buildingId,
            roomId: room.id,
            roomCode: cleanCode,
            memberId: m.id,
            tenantName: cleanName,
            cccdNumber: draft.cccdNumber.trim(),
            phone: cleanPhone,
            status: draft.status,
            registeredDate: draft.registeredDate.trim(),
            expiryDate: draft.expiryDate.trim(),
            cccdFrontRef: draft.cccdFrontRef.trim(),
            cccdBackRef: draft.cccdBackRef.trim(),
            contractRef: cleanContracts[0] || '',
            contractRefs: cleanContracts,
            note: draft.note.trim(),
            profileCompleted: draft.profileCompleted,
            completedAt: draft.completedAt,
          });
        } else if (canEditResidence && wasTouched && hasMeaningfulResidenceDraft(draft)) {
          residencesToUpsert.push({
            id: createSafeId('res'),
            ownerId: room.ownerId || '',
            buildingId: room.buildingId,
            roomId: room.id,
            roomCode: cleanCode,
            memberId: m.id,
            tenantName: cleanName,
            cccdNumber: draft.cccdNumber.trim(),
            phone: cleanPhone,
            status: draft.status,
            registeredDate: draft.registeredDate.trim(),
            expiryDate: draft.expiryDate.trim(),
            cccdFrontRef: draft.cccdFrontRef.trim(),
            cccdBackRef: draft.cccdBackRef.trim(),
            contractRef: cleanContracts[0] || '',
            contractRefs: cleanContracts,
            note: draft.note.trim(),
          });
        }
      }

      const deleteIds = new Set<string>();
      initialMatchedResIdsRef.current.forEach((resId) => {
        if (!survivingResIds.has(resId)) {
          deleteIds.add(resId);
        }
      });
      if (resolvedStatus === 'vacant' && namedMembers.length === 0) {
        residences.forEach((r) => {
          if (r.roomId === room.id && !survivingResIds.has(r.id)) {
            deleteIds.add(r.id);
          }
        });
      }

      saveOptions = {
        residencesToUpsert,
        residenceIdsToDelete: Array.from(deleteIds),
        skipAutoResidenceSync: true,
      };
    }

    setSavingModal(true);
    try {
      const ok = await saveRoom(nextRoomPayload, false, saveOptions);
      if (ok) {
        if (closeAfter) {
          onClose();
        } else if (pendingMember) {
          setMemberResDrafts(effectiveResDrafts);
          applyMembersUpdate(syncedMembers);
          setMembersDirty(false);
          setResDraftsDirty(false);
          touchedResMemberIdsRef.current.clear();
          handleCancelAddMember();
        }
      }
    } finally {
      setSavingModal(false);
    }
  };

  const handleSubmitNewMember = async () => {
    const hasName = Boolean(newMemberDraft && newMemberDraft.fullName.trim());
    if (!hasName) {
      if (members.length === 0) {
        const hasPartialDraft = Boolean(
          newMemberDraft &&
            (newMemberDraft.phone.trim() ||
              newMemberDraft.licensePlate.trim() ||
              hasMeaningfulResidenceDraft(newMemberResDraft))
        );
        if (hasPartialDraft) {
          showToast('Vui lòng nhập họ và tên thành viên trước khi lưu');
          return;
        }
        await persistRoomAndMembers(true, false);
        return;
      }
      showToast('Vui lòng nhập họ và tên thành viên');
      return;
    }
    await persistRoomAndMembers(true, true);
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditRoom) return;
    await persistRoomAndMembers(true);
  };

  const handleExtendContractMonths = (months: number) => {
    const nextDate = addMonthsToDateStr(contractEnd, months);
    setContractEnd(nextDate);
    const nextDays = getDaysUntil(nextDate);
    if (nextDays !== null && nextDays > 30) {
      setRenewalConfirmed(false);
    }
  };

  const handleConfirmCheckout = () => {
    const shortBld = building.name.replace('Zin Home — ', '');
    requestConfirm({
      title: 'Xác nhận trả phòng',
      subtitle: shortBld,
      targetName: `Phòng ${room.code}${room.tenantName ? ` · ${room.tenantName}` : ''}`,
      tone: 'amber',
      changes: [
        {
          label: 'Trạng thái phòng',
          from: ROOM_STATUS_META[room.status].label,
          to: ROOM_STATUS_META.vacant.label,
        },
      ],
      description:
        'Thông tin khách thuê hiện tại sẽ được lưu vào Lịch sử phòng, đồng thời phòng được đặt lại về trạng thái Phòng trống và mở cho thuê trên Cloud Firestore.',
      onConfirm: async () => {
        await checkoutRoom(room.id, {
          moveOutDate: checkoutDate,
          depositAmount: parseDotNumberInput(checkoutDeposit),
          handoverNote: checkoutNote.trim(),
        });
        handleCancelAddMember();
        setShowCheckoutPanel(false);
        setActiveTab('history');
      },
    });
  };

  const handleAddMaintenanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintContent.trim()) return;
    await addRoomHistory({
      buildingId: room.buildingId,
      roomId: room.id,
      roomCode: code || room.code,
      type: 'maintenance',
      occurredAt: maintDate || todayIso,
      content: maintContent.trim(),
      cost: Math.max(0, Number(maintCost) || 0),
      handler: maintHandler.trim() || 'Đội kỹ thuật Zin Home',
    });
    setMaintContent('');
    setMaintCost('');
    setMaintHandler('');
    setShowAddMaintenance(false);
  };

  const canCheckout =
    canEditRoom &&
    (Boolean(room.tenantName.trim()) ||
      room.status === 'occupied' ||
      room.status === 'expiring');

  return (
    <>
    <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] overflow-x-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-[#D9EFF1] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-[#0F292E]">Phòng {room.code}</h2>
              <span className={`text-xs font-semibold ${statusMeta.textColor}`}>
                · {statusMeta.label}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-bold inline-flex items-center gap-1 ${currentPaymentMeta.btnClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${currentPaymentMeta.dotClass}`} />
                {currentPaymentMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              {building.name} · Tầng {room.floor} · {room.area} m² ·{' '}
              {livePromoInfo.isPromoActive ? (
                <span className="tabular-nums">
                  <span className="font-bold text-[#92400E]">
                    {formatVND(livePromoInfo.effectiveRent)}/tháng
                  </span>{' '}
                  <span className="line-through text-slate-400">
                    {formatVND(livePromoInfo.originalRent)}
                  </span>
                </span>
              ) : (
                <span className="tabular-nums font-medium">
                  {formatVND(parsedRentPrice || room.rentPrice)}/tháng
                </span>
              )}
              {' · '}
              <span className="tabular-nums font-medium">
                {syncedCounts.occupants} người · {syncedCounts.vehicles} xe
              </span>
              {' · '}
              <span className="tabular-nums font-medium">
                Thu ngày {normalizeBillingDay(Number(billingDay))}
              </span>
            </p>
            {(draftDueInfo?.state === 'due_soon' ||
              draftDueInfo?.state === 'overdue' ||
              draftContractInfo?.isWarning ||
              resWarning) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                {(draftDueInfo?.state === 'due_soon' || draftDueInfo?.state === 'overdue') && (
                  <span
                    className={`text-xs font-bold inline-flex items-center gap-1 ${
                      draftDueInfo.state === 'overdue' ? 'text-rose-700' : 'text-amber-700'
                    }`}
                  >
                    <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                    {draftDueInfo.label}
                  </span>
                )}
                {draftContractInfo?.isWarning && (
                  <span
                    className={`text-xs font-bold inline-flex items-center gap-1 ${
                      draftContractInfo.isOverdue ? 'text-rose-700' : 'text-orange-700'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {draftContractInfo.label}
                  </span>
                )}
                {resWarning && (
                  <span
                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                      resWarning.isExpired ? 'text-rose-700' : 'text-amber-700'
                    }`}
                  >
                    <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                    {resWarning.label}
                  </span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết phòng"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#F4FAFB] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Touch-Friendly Tabs (5 tabs, horizontal scroll safe on narrow phones) */}
        <div className="px-2.5 sm:px-5 py-2.5 sm:py-3 border-b border-[#D9EFF1] bg-[#F4FAFB]">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-5 sm:gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className={`min-h-[40px] sm:min-h-[44px] min-w-0 px-2.5 sm:px-2 py-2 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                activeTab === 'edit'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span className="truncate sm:hidden">Thông tin</span>
              <span className="truncate hidden sm:inline">Thông tin & HĐ</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`min-h-[40px] sm:min-h-[44px] min-w-0 px-2.5 sm:px-2 py-2 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                activeTab === 'members'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span className="truncate sm:hidden">Ở ({members.length})</span>
              <span className="truncate hidden sm:inline">Thành viên ({members.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('assets')}
              className={`min-h-[40px] sm:min-h-[44px] min-w-0 px-2.5 sm:px-2 py-2 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                activeTab === 'assets'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span className="truncate">Tài sản ({roomAssetsCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('utility_history')}
              className={`min-h-[40px] sm:min-h-[44px] min-w-0 px-2.5 sm:px-2 py-2 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                activeTab === 'utility_history'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span className="truncate sm:hidden">Theo kỳ ({roomUtilityPeriods.length})</span>
              <span className="truncate hidden sm:inline">Lịch sử theo kỳ ({roomUtilityPeriods.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[40px] sm:min-h-[44px] min-w-0 px-2.5 sm:px-2 py-2 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                activeTab === 'history'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span className="truncate">Lịch sử ({roomHistoryList.length})</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden flex-1">
          {/* TAB 1: THÔNG TIN & HỢP ĐỒNG */}
          {activeTab === 'edit' && (
            <form onSubmit={handleSaveInfo} className="space-y-4">
              {/* 3-color Payment Selector */}
              <div className="space-y-2 pb-3 border-b border-slate-100">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-700">
                    Trạng thái thu tiền tháng này
                  </span>
                  {draftDueInfo && (
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        draftDueInfo.state === 'overdue'
                          ? 'text-rose-700'
                          : draftDueInfo.state === 'due_soon'
                            ? 'text-amber-700'
                            : draftDueInfo.state === 'paid'
                              ? 'text-emerald-700'
                              : 'text-slate-600'
                      }`}
                    >
                      {draftDueInfo.label}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['upcoming', 'paid', 'debt'] as RoomPaymentStatus[]).map((ps) => {
                    const meta = ROOM_PAYMENT_META[ps];
                    const selected = paymentStatus === ps;
                    return (
                      <button
                        key={ps}
                        type="button"
                        disabled={!canUpdatePayment}
                        onClick={() => {
                          if (ps === paymentStatus) return;
                          requestConfirm({
                            title: 'Xác nhận đổi trạng thái thanh toán',
                            subtitle: building.name.replace('Zin Home — ', ''),
                            targetName: `Phòng ${code.trim() || room.code}`,
                            tone: ps === 'paid' ? 'teal' : ps === 'debt' ? 'danger' : 'amber',
                            changes: [
                              {
                                label: 'Trạng thái thanh toán',
                                from: ROOM_PAYMENT_META[paymentStatus].label,
                                to: ROOM_PAYMENT_META[ps].label,
                              },
                            ],
                            description:
                              'Trạng thái thu tiền của phòng sẽ được cập nhật ngay lên Cloud Firestore.',
                            onConfirm: async () => {
                              setPaymentStatus(ps);
                              await updateRoomPaymentStatus(room.id, ps);
                            },
                          });
                        }}
                        className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${
                          selected ? meta.activeClass : meta.btnClass
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            selected ? 'bg-white' : meta.dotClass
                          }`}
                        />
                        <span className="truncate">{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Embedded Monthly Meter & Invoice Panel */}
              <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowBillingPanel((v) => !v)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#E6F7F8]/60 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Calculator className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-[#0F292E]">
                      Chốt điện nước & Tính tiền tháng
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs sm:text-sm font-bold text-[#0FA9B3] tabular-nums">
                      {formatVND(billingCalc.total)}
                    </span>
                    {showBillingPanel ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {showBillingPanel && (
                  <div className="p-3.5 pt-2 border-t border-[#D9EFF1] bg-white space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {/* Điện */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700">
                            Chỉ số điện (kWh)
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {formatVND(building.defaultElecPrice)}/kWh
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-0.5">
                              Số cũ
                            </label>
                            <input
                              type="number"
                              min={0}
                              disabled={!canCalcBilling}
                              value={elecOld}
                              onChange={(e) => setElecOld(e.target.value)}
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-0.5">
                              Số mới
                            </label>
                            <input
                              type="number"
                              min={0}
                              disabled={!canCalcBilling}
                              value={elecNew}
                              onChange={(e) => setElecNew(e.target.value)}
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                            />
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 tabular-nums">
                          {billingCalc.elecUsed} kWh ={' '}
                          <span className="font-semibold text-[#0F292E]">
                            {formatVND(billingCalc.elecCost)}
                          </span>
                        </p>
                      </div>

                      {/* Nước */}
                      {resolvedWaterConfig.mode === 'per_person' ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-700">
                              Khoán nước theo người
                            </span>
                            <span className="text-[11px] text-[#0FA9B3] font-medium tabular-nums">
                              {formatVND(billingCalc.waterUnitPrice)}/người
                            </span>
                          </div>
                          {members.length > 0 ? (
                            <div className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#B2E5E8] bg-[#E6F7F8]/70 text-xs font-semibold text-[#0F292E] flex items-center justify-between tabular-nums">
                              <span>{syncedCounts.occupants} người (theo Thành viên)</span>
                              <button
                                type="button"
                                onClick={() => setActiveTab('members')}
                                className="text-[#0B8A93] underline ml-2"
                              >
                                Sửa
                              </button>
                            </div>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              max={20}
                              disabled={!canCalcBilling}
                              value={occupants}
                              onChange={(e) => setOccupants(e.target.value)}
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                            />
                          )}
                          <p className="text-xs text-slate-600 tabular-nums">
                            {billingCalc.occupants} người ={' '}
                            <span className="font-semibold text-[#0F292E]">
                              {formatVND(billingCalc.waterCost)}
                            </span>
                          </p>
                        </div>
                      ) : resolvedWaterConfig.mode === 'per_room' ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-700">
                              Nước khoán cố định / tháng
                            </span>
                            <span className="text-[11px] text-[#0FA9B3] font-medium tabular-nums">
                              {formatVND(billingCalc.waterUnitPrice)}/tháng
                            </span>
                          </div>
                          <div className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#B2E5E8] bg-[#E6F7F8]/70 text-xs font-semibold text-[#0F292E] flex items-center justify-between tabular-nums">
                            <span>Không cần nhập chỉ số đồng hồ</span>
                            <span className="text-[#0B8A93] font-bold">
                              {formatVND(billingCalc.waterCost)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 tabular-nums">
                            Khoán theo tháng ={' '}
                            <span className="font-semibold text-[#0F292E]">
                              {formatVND(billingCalc.waterCost)}
                            </span>
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-700">
                              Chỉ số nước (m³)
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {formatVND(billingCalc.waterUnitPrice)}/m³
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-0.5">
                                Số cũ
                              </label>
                              <input
                                type="number"
                                min={0}
                                disabled={!canCalcBilling}
                                value={waterOld}
                                onChange={(e) => setWaterOld(e.target.value)}
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-0.5">
                                Số mới
                              </label>
                              <input
                                type="number"
                                min={0}
                                disabled={!canCalcBilling}
                                value={waterNew}
                                onChange={(e) => setWaterNew(e.target.value)}
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                              />
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 tabular-nums">
                            {billingCalc.waterUsed} m³ ={' '}
                            <span className="font-semibold text-[#0F292E]">
                              {formatVND(billingCalc.waterCost)}
                            </span>
                          </p>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Phí sinh hoạt (rác, wifi)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={!canCalcBilling}
                          value={serviceFee}
                          onChange={(e) => setServiceFee(formatDotNumberInput(e.target.value))}
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Phí gửi xe ({syncedCounts.vehicles} xe
                            {policyParkingCalc.freeVehicles > 0
                              ? `, miễn ${policyParkingCalc.freeVehicles}`
                              : ''}
                            )
                          </label>
                          {canCalcBilling && (
                            <button
                              type="button"
                              onClick={() =>
                                setParkingFee(formatDotNumberInput(policyParkingCalc.parkingFee))
                              }
                              className="text-[11px] font-semibold text-[#0FA9B3] hover:underline"
                            >
                              Tính theo {syncedCounts.vehicles} xe
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={!canCalcBilling}
                          value={parkingFee}
                          onChange={(e) => setParkingFee(formatDotNumberInput(e.target.value))}
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                        />
                      </div>
                    </div>

                    {billingCalc.isPromoActive && (
                      <div className="px-3 py-2 rounded-xl bg-[#FEF3C7]/75 border border-[#F59E0B]/45 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#92400E] inline-flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#F59E0B] text-white text-[10px] font-extrabold">
                            Đang giảm giá
                          </span>
                          <span>Tiền phòng áp dụng: {formatVND(billingCalc.effectiveRent)}</span>
                        </span>
                        <span className="text-[11px] text-amber-900 tabular-nums">
                          Giá gốc: <span className="line-through">{formatVND(billingCalc.originalRent)}</span>
                        </span>
                      </div>
                    )}

                    <div className="pt-2.5 border-t border-[#D9EFF1] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs text-slate-500 block">Tổng cần thu tháng này</span>
                        <span className="text-lg font-bold text-[#0FA9B3] tabular-nums">
                          {formatVND(billingCalc.total)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCopyBill}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-[#0F292E] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          {copiedBill ? (
                            <Check className="w-3.5 h-3.5 text-[#0FA9B3]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedBill ? 'Đã copy' : 'Copy Zalo'}</span>
                        </button>
                        {canCalcBilling && (
                          <button
                            type="button"
                            onClick={() => handleSaveMeters(paymentStatus)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold"
                          >
                            Lưu chỉ số
                          </button>
                        )}
                        {canUpdatePayment && canCalcBilling && (
                          <button
                            type="button"
                            onClick={() => {
                              if (paymentStatus === 'paid') {
                                void handleSaveMeters('paid');
                                return;
                              }
                              requestConfirm({
                                title: 'Xác nhận thu tiền & đổi trạng thái',
                                subtitle: building.name.replace('Zin Home — ', ''),
                                targetName: `Phòng ${code.trim() || room.code}`,
                                tone: 'teal',
                                changes: [
                                  {
                                    label: 'Trạng thái thanh toán',
                                    from: ROOM_PAYMENT_META[paymentStatus].label,
                                    to: ROOM_PAYMENT_META.paid.label,
                                  },
                                ],
                                description: (
                                  <span>
                                    Lưu chỉ số điện nước mới và ghi nhận đã thu{' '}
                                    <strong className="text-[#0F292E] tabular-nums">
                                      {formatVND(billingCalc.total)}
                                    </strong>{' '}
                                    lên Cloud Firestore.
                                  </span>
                                ),
                                onConfirm: async () => {
                                  await handleSaveMeters('paid');
                                },
                              });
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            Thu tiền & Lưu
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Room & Contract Fields (Paired 2-column compact layout on mobile & desktop) */}
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-3 sm:gap-3 items-start min-w-0">
                {/* 1. Số phòng * — Trạng thái phòng */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Số phòng *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEditRoom}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Trạng thái phòng
                  </label>
                  <select
                    disabled={!canEditRoom}
                    value={status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as RoomStatus;
                      if (nextStatus === status) return;
                      const currentSeoActive = status === 'vacant' && seoEnabled;
                      const nextSeoActive = nextStatus === 'vacant';
                      const hasCurrentOccupants =
                        Boolean(tenantName.trim()) ||
                        members.some((m) => m.fullName.trim().length > 0);
                      const changes = [
                        {
                          label: 'Trạng thái phòng',
                          from: ROOM_STATUS_META[status].label,
                          to: ROOM_STATUS_META[nextStatus].label,
                        },
                      ];
                      if (nextStatus === 'vacant' && hasCurrentOccupants) {
                        changes.push({
                          label: 'Người thuê & Thành viên',
                          from:
                            tenantName.trim() ||
                            `${members.filter((m) => m.fullName.trim()).length} thành viên`,
                          to: 'Xóa khỏi phòng (về trạng thái trống)',
                        });
                      }
                      if (currentSeoActive !== nextSeoActive) {
                        changes.push({
                          label: 'Mở cho SEO',
                          from: currentSeoActive ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                          to: nextSeoActive ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                        });
                      }
                      requestConfirm({
                        title: 'Xác nhận đổi trạng thái phòng',
                        subtitle: building.name.replace('Zin Home — ', ''),
                        targetName: `Phòng ${code.trim() || room.code}`,
                        tone: nextStatus === 'maintenance' ? 'danger' : nextStatus === 'vacant' ? 'teal' : 'amber',
                        changes,
                        description:
                          nextStatus === 'vacant' && hasCurrentOccupants
                            ? 'Khi đồng ý, tên người đại diện và danh sách thành viên hiện tại sẽ được xóa khỏi phòng. Hãy bấm "Lưu thay đổi" ở cuối khung để đồng bộ lên Cloud Firestore.'
                            : 'Thay đổi sẽ được áp dụng trên biểu mẫu. Hãy bấm "Lưu thay đổi" ở cuối khung để đồng bộ lên Cloud Firestore.',
                        onConfirm: () => {
                          setStatus(nextStatus);
                          setSeoEnabled(nextStatus === 'vacant');
                          if (nextStatus === 'vacant') {
                            setMembers([]);
                            setMemberResDrafts({});
                            touchedResMemberIdsRef.current.clear();
                            setUploadingMemberIds(new Set());
                            setMembersDirty(true);
                            setResDraftsDirty(true);
                            handleCancelAddMember();
                            setTenantName('');
                            setTenantPhone('');
                            setResidenceExpiry('');
                            setOccupants('0');
                            setManualVehicles('0');
                            setParkingFee('0');
                          }
                        },
                      });
                    }}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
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
                    disabled={!canEditRoom}
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(() => {
                      const baseFloors = getEffectiveBuildingFloors(building, [room]);
                      const floorMap = new Map(baseFloors.map((f) => [f.floor, f.name]));
                      if (!floorMap.has(0)) {
                        floorMap.set(0, 'Trệt');
                      }
                      const currentNum =
                        floor.trim() !== '' && !Number.isNaN(Number(floor))
                          ? Math.max(0, Math.round(Number(floor)))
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
                    {canEditRoom && (
                      <button
                        type="button"
                        onClick={() => {
                          setDepositManual(false);
                          setDepositAmount(rentPrice);
                        }}
                        title="Đặt tiền cọc bằng 1 tháng tiền thuê"
                        className="text-[10px] font-bold text-[#0B8A93] hover:underline whitespace-nowrap shrink-0"
                      >
                        = 1 tháng
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEditRoom}
                    value={depositAmount}
                    onChange={(e) => {
                      setDepositManual(true);
                      setDepositAmount(formatDotNumberInput(e.target.value));
                    }}
                    placeholder="VD: 4.500.000"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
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
                    disabled={!canEditRoom}
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Giá thuê (VNĐ/tháng)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEditRoom}
                    value={rentPrice}
                    onChange={(e) => {
                      const formatted = formatDotNumberInput(e.target.value);
                      setRentPrice(formatted);
                      if (!depositManual) {
                        setDepositAmount(formatted);
                      }
                    }}
                    placeholder="VD: 12.000.000"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 3b. Giá tạm thời / Giảm giá (compact block right under Giá thuê) */}
                <div
                  className={`col-span-2 min-w-0 max-w-full rounded-xl border p-2.5 sm:p-3 space-y-2 ${
                    livePromoInfo.isPromoActive
                      ? 'bg-[#FFFBEB] border-[#F59E0B]/55'
                      : 'bg-[#F4FAFB]/80 border-[#D9EFF1]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[11px] sm:text-xs font-bold text-[#0F292E]">
                        Giá tạm thời / Giảm giá
                      </span>
                      {livePromoInfo.promoStatus === 'active' && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B] text-white text-[10px] font-bold whitespace-nowrap">
                          Đang giảm giá
                        </span>
                      )}
                      {livePromoInfo.promoStatus === 'upcoming' && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[10px] font-bold whitespace-nowrap">
                          Sắp áp dụng
                        </span>
                      )}
                      {livePromoInfo.promoStatus === 'expired' && (
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[10px] font-bold whitespace-nowrap">
                          Đã hết hạn
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 min-w-0">
                    <div className="min-w-0">
                      <label className="block text-[10px] sm:text-[11px] font-semibold text-slate-600 mb-1 truncate">
                        Từ ngày
                      </label>
                      <input
                        type="date"
                        disabled={!canEditRoom}
                        value={promoStartDate}
                        onChange={(e) => setPromoStartDate(e.target.value)}
                        className="w-full min-w-0 max-w-full min-h-[38px] px-2 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] sm:text-[11px] font-semibold text-slate-600 mb-1 truncate">
                        Đến ngày
                      </label>
                      <input
                        type="date"
                        disabled={!canEditRoom}
                        value={promoEndDate}
                        onChange={(e) => setPromoEndDate(e.target.value)}
                        className="w-full min-w-0 max-w-full min-h-[38px] px-2 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                  </div>

                  <div className="flex items-end gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <label className="block text-[10px] sm:text-[11px] font-semibold text-slate-600 mb-1 truncate">
                        Giá tạm thời (VNĐ)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={!canEditRoom}
                        value={promoRentAmount}
                        onChange={(e) =>
                          setPromoRentAmount(formatDotNumberInput(e.target.value))
                        }
                        placeholder="VD: 10.000.000"
                        className="w-full min-w-0 max-w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    {canEditRoom && (
                      <button
                        type="button"
                        disabled={!promoStartDate && !promoEndDate && !promoRentAmount}
                        onClick={() => {
                          setPromoStartDate('');
                          setPromoEndDate('');
                          setPromoRentAmount('');
                        }}
                        className="min-h-[38px] px-2.5 rounded-lg border border-[#D9EFF1] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 disabled:opacity-40 text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0 transition-colors"
                      >
                        Xóa ưu đãi
                      </button>
                    )}
                  </div>

                  {livePromoInfo.isPromoActive ? (
                    <p className="text-[11px] font-medium text-[#92400E] tabular-nums leading-snug">
                      Hóa đơn tháng trong giai đoạn ưu đãi tự động áp dụng{' '}
                      <strong>{formatVND(livePromoInfo.effectiveRent)}</strong> (giá gốc:{' '}
                      <span className="line-through">
                        {formatVND(livePromoInfo.originalRent)}
                      </span>
                      ). Hết hạn sẽ tự quay về giá gốc.
                    </p>
                  ) : (
                    <p className="text-[10px] sm:text-[11px] text-slate-500 leading-snug">
                      Giữ nguyên giá gốc ở trên. Nếu ngày/tháng thu nằm trong khoảng ưu đãi, hệ thống tự động tính theo giá tạm thời.
                    </p>
                  )}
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
                    disabled={!canEditRoom}
                    value={billingDay}
                    onChange={(e) => setBillingDay(e.target.value)}
                    placeholder="VD: 5, 10, 15"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Cách tính nước
                  </label>
                  <select
                    disabled={!canEditRoom}
                    value={waterBillingMode}
                    onChange={(e) =>
                      setWaterBillingMode(e.target.value as RoomWaterBillingMode)
                    }
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="meter">Theo khối (m³)</option>
                    <option value="per_person">Khoán theo người</option>
                    <option value="fixed_monthly">Khoán cố định / tháng</option>
                    <option value="building_default">
                      Theo mặc định tòa nhà ({formatBuildingWaterDefaultLabel(building)})
                    </option>
                  </select>
                </div>

                {/* Conditional water price override when custom water mode is chosen */}
                {waterBillingMode !== 'building_default' && (
                  <div className="col-span-2 min-w-0 max-w-full p-3 rounded-xl bg-[#F4FAFB] border border-[#B2E5E8] grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-[#0B8A93] mb-1">
                        {waterBillingMode === 'fixed_monthly'
                          ? 'Mức nước khoán (VNĐ/tháng)'
                          : waterBillingMode === 'meter'
                            ? 'Đơn giá nước riêng (đ/m³)'
                            : 'Đơn giá khoán riêng (đ/người/tháng)'}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={!canEditRoom}
                        value={customWaterPrice}
                        onChange={(e) =>
                          setCustomWaterPrice(formatDotNumberInput(e.target.value))
                        }
                        placeholder={`Trống = dùng giá tòa nhà (${formatVND(
                          waterBillingMode === 'meter'
                            ? building.defaultWaterPrice
                            : waterBillingMode === 'per_person'
                              ? building.waterPerPersonPrice
                              : building.waterPerRoomPrice ?? 150000
                        )})`}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#B2E5E8] bg-white disabled:bg-slate-50 text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Áp dụng tự động tại trang <strong className="text-[#0F292E]">Chốt điện nước</strong>:{' '}
                      <span className="font-bold text-[#0B8A93] tabular-nums">
                        {resolvedWaterConfig.mode === 'meter'
                          ? `${formatVND(resolvedWaterConfig.unitPrice)}/m³`
                          : resolvedWaterConfig.mode === 'per_person'
                            ? `${formatVND(resolvedWaterConfig.unitPrice)}/người/tháng`
                            : `${formatVND(resolvedWaterConfig.unitPrice)}/tháng`}
                      </span>
                    </p>
                  </div>
                )}

                {/* 6. Ngày bắt đầu hợp đồng — Ngày kết thúc hợp đồng */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Ngày bắt đầu hợp đồng
                  </label>
                  <input
                    type="date"
                    lang="vi"
                    disabled={!canEditRoom}
                    value={contractStart}
                    onChange={(e) => setContractStart(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
                    <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight">
                      Ngày kết thúc hợp đồng
                    </label>
                    {draftContractInfo && (
                      <span
                        className={`hidden sm:inline text-[11px] font-bold tabular-nums shrink-0 ${
                          draftContractInfo.isWarning
                            ? 'text-orange-700'
                            : 'text-[#0FA9B3]'
                        }`}
                      >
                        {draftContractInfo.shortLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 min-w-0">
                    <input
                      type="date"
                      lang="vi"
                      disabled={!canEditRoom}
                      value={contractEnd}
                      onChange={(e) => setContractEnd(e.target.value)}
                      className="w-full sm:flex-1 min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                    {(canEditRoom || draftContractInfo) && (
                      <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap sm:contents">
                        {canEditRoom && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleExtendContractMonths(6)}
                              title="Gia hạn thêm 6 tháng"
                              className="flex-1 sm:flex-none min-h-[32px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-lg sm:rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-700 shrink-0"
                            >
                              +6T
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExtendContractMonths(12)}
                              title="Gia hạn thêm 12 tháng"
                              className="flex-1 sm:flex-none min-h-[32px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-lg sm:rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-700 shrink-0"
                            >
                              +12T
                            </button>
                          </>
                        )}
                        {draftContractInfo && (
                          <span
                            className={`sm:hidden w-full text-[10px] font-bold tabular-nums leading-tight ${
                              draftContractInfo.isWarning
                                ? 'text-orange-700'
                                : 'text-[#0FA9B3]'
                            }`}
                          >
                            {draftContractInfo.shortLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 2-Milestone Renewal & Deposit Checkboxes (only visible when contractEnd is set and 1-30 days remaining) */}
                {Boolean(contractEnd.trim()) &&
                  draftContractDaysLeft !== null &&
                  draftContractDaysLeft >= 1 &&
                  draftContractDaysLeft <= 30 && (
                    <div className="col-span-2 min-w-0 max-w-full rounded-2xl border border-[#F59E0B]/45 bg-[#FEF3C7]/45 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F292E] inline-flex items-center gap-1.5">
                          <CalendarClock className="w-4 h-4 text-[#D97706] shrink-0" />
                          <span>
                            Quy tắc 2 mốc đẩy SEO (HĐ còn {draftContractDaysLeft} ngày)
                          </span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            renewalConfirmed
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : newTenantDeposited
                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                : draftContractDaysLeft <= 23
                                  ? 'bg-[#F59E0B] text-white border-[#F59E0B]'
                                  : 'bg-white text-amber-800 border-amber-300'
                          }`}
                        >
                          {renewalConfirmed
                            ? 'Đã XN gia hạn · Không đẩy SEO'
                            : newTenantDeposited
                              ? 'Khách mới đã đặt cọc · Không đẩy SEO'
                              : draftContractDaysLeft <= 23
                                ? 'Mốc ≤ 23 ngày · Tự động đẩy SEO'
                                : 'Mốc 24–30 ngày · Chờ hỏi gia hạn'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label
                          className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                            renewalConfirmed
                              ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
                              : 'bg-white border-amber-200/80 text-slate-800'
                          } ${canEditRoom ? 'cursor-pointer hover:border-[#0FA9B3]' : 'opacity-65'}`}
                        >
                          <input
                            type="checkbox"
                            disabled={!canEditRoom}
                            checked={renewalConfirmed}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              requestConfirm({
                                title: 'Xác nhận trạng thái gia hạn hợp đồng',
                                subtitle: building.name.replace('Zin Home — ', ''),
                                targetName: `Phòng ${code.trim() || room.code}`,
                                tone: nextChecked ? 'teal' : 'amber',
                                changes: [
                                  {
                                    label: 'Gia hạn / Tái ký hợp đồng',
                                    from: renewalConfirmed ? 'Đã xác nhận gia hạn' : 'Chưa xác nhận',
                                    to: nextChecked ? 'Đã xác nhận gia hạn' : 'Chưa xác nhận',
                                  },
                                ],
                                description: nextChecked
                                  ? 'Phòng sẽ không tự động đẩy sang Trang thông tin SEO cho kỳ hợp đồng hiện tại. Bấm "Lưu thay đổi" để đồng bộ lên Cloud.'
                                  : 'Bỏ xác nhận gia hạn hợp đồng. Bấm "Lưu thay đổi" để đồng bộ lên Cloud.',
                                onConfirm: () => {
                                  setRenewalConfirmed(nextChecked);
                                },
                              });
                            }}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3]"
                          />
                          <span className="leading-snug">
                            <strong className="block font-bold">
                              Xác nhận gia hạn / Tái ký hợp đồng (Không đẩy SEO)
                            </strong>
                            <span className="text-[11px] text-slate-600">
                              Khóa không đẩy phòng sang Trang thông tin SEO cho kỳ hợp đồng hiện tại.
                            </span>
                          </span>
                        </label>

                        <label
                          className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                            newTenantDeposited
                              ? 'bg-sky-50/90 border-sky-300 text-sky-950'
                              : 'bg-white border-amber-200/80 text-slate-800'
                          } ${canEditRoom ? 'cursor-pointer hover:border-[#0FA9B3]' : 'opacity-65'}`}
                        >
                          <input
                            type="checkbox"
                            disabled={!canEditRoom}
                            checked={newTenantDeposited}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              requestConfirm({
                                title: 'Xác nhận trạng thái đặt cọc mới',
                                subtitle: building.name.replace('Zin Home — ', ''),
                                targetName: `Phòng ${code.trim() || room.code}`,
                                tone: nextChecked ? 'teal' : 'amber',
                                changes: [
                                  {
                                    label: 'Khách mới đặt cọc giữ chỗ',
                                    from: newTenantDeposited
                                      ? 'Đã có khách mới đặt cọc'
                                      : 'Chưa có khách đặt cọc',
                                    to: nextChecked
                                      ? 'Đã có khách mới đặt cọc'
                                      : 'Chưa có khách đặt cọc',
                                  },
                                ],
                                description: nextChecked
                                  ? 'Phòng sẽ được ẩn khỏi Trang thông tin SEO vì đã có khách cọc giữ chỗ. Bấm "Lưu thay đổi" để đồng bộ lên Cloud.'
                                  : 'Bỏ đánh dấu khách mới đặt cọc. Bấm "Lưu thay đổi" để đồng bộ lên Cloud.',
                                onConfirm: () => {
                                  setNewTenantDeposited(nextChecked);
                                },
                              });
                            }}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0FA9B3] focus:ring-[#0FA9B3]"
                          />
                          <span className="leading-snug">
                            <strong className="block font-bold">
                              Khách mới đã đặt cọc giữ chỗ
                            </strong>
                            <span className="text-[11px] text-slate-600">
                              Ẩn phòng ngay khỏi Trang thông tin SEO vì đã có khách cọc giữ.
                            </span>
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                {/* 8. Nguồn hình ảnh duy nhất: Hình ảnh phòng · Tự động dùng cho SEO */}
                {(() => {
                  const presetUrls = new Set(ROOM_PRESET_IMAGES.map((img) => img.url));
                  const hasCustomPhoto = seoImages.some((u) => !presetUrls.has(u));
                  const selectedPresetValue = presetUrls.has(imageUrl)
                    ? imageUrl
                    : presetUrls.has(presetFallbackUrl)
                      ? presetFallbackUrl
                      : ROOM_PRESET_IMAGES[0]?.url || '';
                  const buildingPhotoCount = Array.isArray(building.images)
                    ? building.images.filter((u) => Boolean((u || '').trim())).length
                    : 0;

                  return (
                    <div className="col-span-2 min-w-0 max-w-full rounded-2xl border border-[#B2E5E8] bg-[#F4FAFB]/80 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0 mt-0.5">
                            <ImagePlus className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                              Hình ảnh phòng · Tự động dùng cho SEO ({seoImages.length}/10)
                            </p>
                            <p className="text-[11px] text-slate-600 leading-relaxed">
                              Chọn ảnh mẫu hoặc tải ảnh thực tế 1 lần — tự động đồng bộ sang Sơ đồ phòng & Trang thông tin SEO
                              {buildingPhotoCount > 0
                                ? ` (tự kèm thêm ${buildingPhotoCount} ảnh tòa nhà).`
                                : '.'}
                            </p>
                          </div>
                        </div>

                        {canEditRoom && (
                          <>
                            <input
                              ref={seoPhotoInputRef}
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={async (e) => {
                                const files = Array.from(e.target.files || []);
                                e.target.value = '';
                                if (files.length === 0) return;
                                setUploadingSeoImages(true);
                                try {
                                  const onlyPresetsBefore =
                                    seoImages.length === 0 ||
                                    seoImages.every((u) => presetUrls.has(u));
                                  const working = onlyPresetsBefore ? [] : [...seoImages];
                                  for (const file of files) {
                                    if (working.length >= 10) break;
                                    const compressed = await compressImageFile(file, 145_000);
                                    if (
                                      estimateFirestoreDocBytes({
                                        ...room,
                                        seoImages: [...working, compressed],
                                      }) >
                                      MAX_FIRESTORE_DOC_BYTES - 60_000
                                    ) {
                                      showToast(
                                        'Đã đạt giới hạn dung lượng Firestore cho bộ ảnh — dùng link URL để thêm thêm ảnh HD.'
                                      );
                                      break;
                                    }
                                    working.push(compressed);
                                  }
                                  if (working.length > 0) {
                                    setSeoImages(working);
                                    if (onlyPresetsBefore || !imageUrl || presetUrls.has(imageUrl)) {
                                      setImageUrl(working[0]);
                                    }
                                  }
                                } catch (err) {
                                  showToast(
                                    err instanceof Error ? err.message : 'Không thể đọc ảnh vừa chọn'
                                  );
                                } finally {
                                  setUploadingSeoImages(false);
                                }
                              }}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={uploadingSeoImages || seoImages.length >= 10}
                              onClick={() => seoPhotoInputRef.current?.click()}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{uploadingSeoImages ? 'Đang nén...' : 'Tải ảnh thực tế'}</span>
                            </button>
                          </>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Ảnh mẫu phòng (tự động dùng khi chưa có ảnh thực tế)
                          </label>
                          {hasCustomPhoto && (
                            <span className="text-[11px] font-semibold text-[#0B8A93]">
                              Đang ưu tiên ảnh thực tế phòng
                            </span>
                          )}
                        </div>
                        <select
                          disabled={!canEditRoom}
                          value={selectedPresetValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPresetFallbackUrl(val);
                            setImageUrl(val);
                            setSeoImages((prev) => {
                              const customOnly = prev.filter((u) => !presetUrls.has(u));
                              return val ? [val, ...customOnly].slice(0, 10) : customOnly;
                            });
                          }}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-xs sm:text-sm font-medium focus:outline-none focus:border-[#0FA9B3]"
                        >
                          {ROOM_PRESET_IMAGES.map((img) => (
                            <option key={img.url} value={img.url}>
                              {img.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {seoImages.length > 0 && (
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {seoImages.map((img, idx) => (
                            <div
                              key={`${idx}_${img.slice(0, 24)}`}
                              className={`relative w-22 h-16 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-100 ${
                                idx === 0 ? 'border-[#0FA9B3]' : 'border-[#D9EFF1]'
                              }`}
                            >
                              <img
                                src={img}
                                alt={`Ảnh phòng ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              {idx === 0 && (
                                <span className="absolute bottom-0.5 left-0.5 px-1.5 py-0.5 rounded bg-[#0FA9B3]/90 text-white text-[9px] font-bold">
                                  Ảnh chính
                                </span>
                              )}
                              {canEditRoom && idx !== 0 && (
                                <button
                                  type="button"
                                  title="Đặt làm ảnh chính"
                                  onClick={() => {
                                    const picked = seoImages[idx];
                                    const reordered = [
                                      picked,
                                      ...seoImages.filter((_, i) => i !== idx),
                                    ];
                                    setSeoImages(reordered);
                                    setImageUrl(picked);
                                  }}
                                  className="absolute top-0.5 left-0.5 w-5 h-5 rounded bg-white/90 text-[#0FA9B3] flex items-center justify-center shadow-xs"
                                >
                                  <Star className="w-2.5 h-2.5" />
                                </button>
                              )}
                              {canEditRoom && (
                                <button
                                  type="button"
                                  aria-label="Xóa ảnh"
                                  onClick={() => {
                                    const label = `Ảnh ${idx + 1}`;
                                    requestDelete({
                                      title: `Xóa ${label.toLowerCase()} phòng ${room.code}`,
                                      subtitle: building.name,
                                      description: (
                                        <>
                                          <strong>{label}</strong> trong bộ ảnh phòng{' '}
                                          <strong>{room.code}</strong> sẽ bị xóa khỏi phòng và Trang thông tin SEO sau khi lưu.
                                        </>
                                      ),
                                      confirmText: label,
                                      onConfirm: () => {
                                        const next = seoImages.filter((_, i) => i !== idx);
                                        if (next.length === 0 && !presetUrls.has(img) && selectedPresetValue) {
                                          setSeoImages([selectedPresetValue]);
                                          setImageUrl(selectedPresetValue);
                                        } else {
                                          setSeoImages(next);
                                          if (next[0] && imageUrl === img) {
                                            setImageUrl(next[0]);
                                          } else if (next.length === 0) {
                                            setImageUrl('');
                                          }
                                        }
                                      },
                                    });
                                  }}
                                  className="absolute top-0.5 right-0.5 w-5 h-5 rounded bg-white/90 text-rose-600 flex items-center justify-center shadow-xs"
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {canEditRoom && (
                        <div className="flex gap-1.5">
                          <div className="relative flex-1 min-w-0">
                            <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="url"
                              value={seoUrlInput}
                              onChange={(e) => setSeoUrlInput(e.target.value)}
                              placeholder="Dán link ảnh phòng (https://...)"
                              className="w-full min-h-[36px] pl-8 pr-2.5 py-1 rounded-xl border border-[#D9EFF1] bg-white text-xs focus:outline-none focus:border-[#0FA9B3]"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const clean = seoUrlInput.trim();
                              if (!clean) return;
                              if (!/^https?:\/\//i.test(clean)) {
                                showToast('Link ảnh cần bắt đầu bằng http:// hoặc https://');
                                return;
                              }
                              const onlyPresetsBefore =
                                seoImages.length === 0 ||
                                seoImages.every((u) => presetUrls.has(u));
                              const base = onlyPresetsBefore ? [] : seoImages;
                              if (!base.includes(clean)) {
                                const next = [...base, clean].slice(0, 10);
                                setSeoImages(next);
                                if (onlyPresetsBefore || !imageUrl || presetUrls.has(imageUrl)) {
                                  setImageUrl(clean);
                                }
                              }
                              setSeoUrlInput('');
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                          >
                            + Link
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Mô tả nội thất & ghi chú */}
                <div className="col-span-2 min-w-0 max-w-full">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mô tả nội thất & ghi chú
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canEditRoom}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* Đồng bộ Đội SEO & Bộ ảnh HD */}
                <div className="col-span-2 min-w-0 max-w-full rounded-2xl border border-[#B2E5E8] bg-gradient-to-br from-[#E6F7F8]/65 via-white to-[#FEF3C7]/25 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                        <Megaphone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                          Mở cho SEO & Nguồn hàng đăng tin
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {draftSeoAvailability.available && draftSeoAvailability.kind === 'expiring_soon'
                            ? `Tự động đẩy SEO: Sắp trống · Còn ${draftSeoAvailability.daysLeft} ngày (Từ ${draftSeoAvailability.availableFromDisplay}).`
                            : renewalConfirmed &&
                                draftContractDaysLeft !== null &&
                                draftContractDaysLeft >= 1 &&
                                draftContractDaysLeft <= 30
                              ? 'Đã khóa đẩy SEO vì đã xác nhận gia hạn / tái ký hợp đồng.'
                              : newTenantDeposited &&
                                  draftContractDaysLeft !== null &&
                                  draftContractDaysLeft >= 1 &&
                                  draftContractDaysLeft <= 30
                                ? 'Đã khóa đẩy SEO vì đã có khách mới đặt cọc giữ chỗ.'
                                : status === 'vacant'
                                  ? seoEnabled
                                    ? 'Phòng đang mở hiển thị trên trang Thông tin SEO.'
                                    : 'Đang tắt — phòng sẽ không hiện cho Đội SEO.'
                                  : (status === 'occupied' || status === 'expiring') &&
                                      draftContractDaysLeft !== null &&
                                      draftContractDaysLeft >= 24 &&
                                      draftContractDaysLeft <= 30
                                    ? `Mốc hỏi gia hạn (${draftContractDaysLeft} ngày): Chưa đẩy SEO cho đến mốc ≤ 23 ngày.`
                                    : 'Phòng đang thuê chỉ tự động đẩy SEO khi hợp đồng còn ≤ 23 ngày (chưa gia hạn & chưa cọc mới).'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={status === 'vacant' && seoEnabled}
                      disabled={!canEditRoom || status !== 'vacant'}
                      onClick={() => {
                        const nextEnabled = !seoEnabled;
                        requestConfirm({
                          title: 'Xác nhận đổi trạng thái Mở cho SEO',
                          subtitle: building.name.replace('Zin Home — ', ''),
                          targetName: `Phòng ${code.trim() || room.code}`,
                          tone: nextEnabled ? 'teal' : 'amber',
                          changes: [
                            {
                              label: 'Hiển thị trên Trang thông tin SEO',
                              from: seoEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                              to: nextEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                            },
                          ],
                          description:
                            'Hãy bấm "Lưu thay đổi" ở cuối khung sau khi đồng ý để đồng bộ lên Cloud Firestore.',
                          onConfirm: () => {
                            setSeoEnabled(nextEnabled);
                          },
                        });
                      }}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-45 ${
                        status === 'vacant' && seoEnabled ? 'bg-[#0FA9B3]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          status === 'vacant' && seoEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Hoa hồng & Thưởng nóng */}
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                      <label className="text-xs font-bold text-amber-900">
                        Hoa hồng & Thưởng nóng (Nội bộ SEO)
                      </label>
                      {seoCommissionOverride ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900">
                            Mức riêng
                          </span>
                          {canEditRoom && (
                            <button
                              type="button"
                              onClick={() => {
                                setSeoCommissionOverride(false);
                                setSeoCommission(building.seoCommission || '');
                              }}
                              className="text-[11px] font-semibold text-[#0B8A93] hover:text-[#0FA9B3] underline underline-offset-2 whitespace-nowrap"
                            >
                              Dùng mặc định tòa nhà
                            </button>
                          )}
                        </div>
                      ) : (building.seoCommission || '').trim() ? (
                        <span className="text-[11px] font-medium text-[#0B8A93] truncate">
                          Kế thừa mặc định tòa nhà
                        </span>
                      ) : null}
                    </div>
                    <input
                      type="text"
                      disabled={!canEditRoom}
                      value={seoCommission}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        const bVal = (building.seoCommission || '').trim();
                        setSeoCommission(nextVal);
                        setSeoCommissionOverride(
                          Boolean(nextVal.trim()) && nextVal.trim() !== bVal
                        );
                      }}
                      placeholder={
                        building.seoCommission ||
                        'VD: Hoa hồng 50-70-100%, thưởng nóng 1tr (để trống = dùng mức tòa nhà)'
                      }
                      className="w-full min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl border border-amber-200 bg-white disabled:bg-slate-50 text-xs sm:text-sm focus:outline-none focus:border-[#F59E0B]"
                    />
                  </div>
                </div>
              </div>

              {/* Inline Checkout / End Contract Panel */}
              {canCheckout && showCheckoutPanel && (
                <div className="p-4 rounded-xl border-2 border-amber-300 bg-amber-50/70 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#0F292E] inline-flex items-center gap-1.5">
                      <LogOut className="w-4 h-4 text-amber-700" />
                      <span>Trả phòng & Lưu lịch sử khách thuê ({room.tenantName || room.code})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowCheckoutPanel(false)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ngày trả phòng thực tế
                      </label>
                      <input
                        type="date"
                        value={checkoutDate}
                        onChange={(e) => setCheckoutDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tiền cọc quyết toán / hoàn trả (VNĐ)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={checkoutDeposit}
                        onChange={(e) =>
                          setCheckoutDeposit(formatDotNumberInput(e.target.value))
                        }
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ghi chú bàn giao phòng & thiết bị
                      </label>
                      <input
                        type="text"
                        value={checkoutNote}
                        onChange={(e) => setCheckoutNote(e.target.value)}
                        placeholder="VD: Đã kiểm tra phòng sạch sẽ, trả đủ chìa khóa, hoàn cọc 100%..."
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCheckoutPanel(false)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs font-semibold text-slate-700"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCheckout}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                    >
                      Xác nhận trả phòng & Chuyển sang Trống
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {canCheckout && !showCheckoutPanel && (
                    <button
                      type="button"
                      onClick={() => setShowCheckoutPanel(true)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Trả phòng / Kết thúc HĐ</span>
                    </button>
                  )}

                  {canDeleteRoom && (
                    <button
                      type="button"
                      onClick={() => {
                        const confirmName = room.code.trim() || 'XOA PHONG';
                        requestDelete({
                          title: `Xóa phòng ${room.code}`,
                          subtitle: building.name,
                          description: (
                            <>
                              Phòng <strong>{room.code}</strong> cùng dữ liệu thành viên, chỉ số điện nước, lịch sử và tài sản gắn với phòng này sẽ bị xóa khỏi hệ thống.
                            </>
                          ),
                          confirmText: confirmName,
                          onConfirm: async () => {
                            await deleteRoom(room.id);
                            onClose();
                          },
                        });
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Xóa phòng</span>
                    </button>
                  )}
                </div>

                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                  >
                    Đóng
                  </button>
                  {canEditRoom && (
                    <button
                      type="submit"
                      disabled={savingModal || uploadingMemberIds.size > 0 || uploadingSeoImages}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-sm font-semibold"
                    >
                      {savingModal ? 'Đang lưu...' : 'Lưu thay đổi'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: THÀNH VIÊN, XE & TẠM TRÚ (GỘP 1 TAB DUY NHẤT) */}
          {activeTab === 'members' && (
            <div className="space-y-4 min-w-0 max-w-full">
              {/* Summary banner + Add Member (+) trigger */}
              <div className="p-3 sm:p-3.5 rounded-xl bg-[#E6F7F8]/80 border border-[#B2E5E8] flex items-center justify-between gap-2.5 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                      <span>
                        <span className="text-[#0FA9B3]">{syncedCounts.occupants}</span> người
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Bike className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                      <span>
                        <span className="text-[#0FA9B3]">{syncedCounts.vehicles}</span> xe
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 tabular-nums truncate">
                    Gửi xe:{' '}
                    <span className="font-bold text-[#0F292E]">
                      {formatVND(policyParkingCalc.parkingFee)}
                    </span>
                    {policyParkingCalc.freeVehicles > 0 && (
                      <span className="text-[#0B8A93]">
                        {' '}
                        (miễn {policyParkingCalc.freeVehicles} xe)
                      </span>
                    )}
                    {resolvedWaterConfig.mode === 'per_person' && (
                      <>
                        {' · '}Nước:{' '}
                        <span className="font-bold text-[#0F292E]">
                          {formatVND(billingCalc.waterCost)}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {canEditMembers && (() => {
                  const canCloseExtraForm =
                    members.length > 0 &&
                    Boolean(newMemberDraft) &&
                    !newMemberDraft?.fullName.trim();
                  return (
                    <button
                      type="button"
                      onClick={handleAddMemberButtonClick}
                      aria-expanded={Boolean(newMemberDraft)}
                      aria-label={
                        canCloseExtraForm ? 'Đóng form thêm thành viên' : 'Thêm thành viên mới'
                      }
                      title="Thêm thành viên mới"
                      className={`min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                        canCloseExtraForm
                          ? 'bg-white border-[#0FA9B3] text-[#0B8A93]'
                          : 'bg-[#0FA9B3] hover:bg-[#0B8A93] border-[#0FA9B3] text-white shadow-xs'
                      }`}
                    >
                      {canCloseExtraForm ? (
                        <X className="w-4 h-4 shrink-0" />
                      ) : (
                        <Plus className="w-4 h-4 shrink-0" />
                      )}
                      <span className="hidden sm:inline">
                        {canCloseExtraForm ? 'Đóng' : 'Thêm thành viên'}
                      </span>
                    </button>
                  );
                })()}
              </div>

              {/* Unified Full Member Form — Create Mode (auto-opened for vacant rooms, toggled via + for occupied rooms) */}
              {canEditMembers && newMemberDraft && (
                <MemberUnifiedForm
                  key={newMemberDraft.id}
                  mode="create"
                  member={newMemberDraft}
                  residenceDraft={newMemberResDraft}
                  buildingId={room.buildingId}
                  roomId={room.id}
                  roomCode={code.trim() || room.code}
                  canEditMember={canEditMembers}
                  canViewResidence={canViewResidence}
                  canEditResidence={canEditResidence}
                  hasExistingResidence={false}
                  isFirstMember={members.length === 0}
                  allowEmptySubmit={members.length === 0}
                  autoFocusName={members.length > 0}
                  cancelLabel={members.length === 0 ? 'Đóng' : 'Hủy'}
                  onChangeMember={handleUpdateNewMember}
                  onChangeResidence={handleUpdateNewMemberResDraft}
                  onOpenLightbox={setLightbox}
                  onUploadingChange={(busy) =>
                    handleMemberUploadingChange(newMemberDraft.id, busy)
                  }
                  onCancelCreate={members.length === 0 ? onClose : handleCancelAddMember}
                  onSubmitCreate={() => void handleSubmitNewMember()}
                  saving={savingModal}
                  uploading={uploadingMemberIds.size > 0}
                  accountPreviewUsername={
                    newMemberDraft.fullName.trim()
                      ? generateUniqueTenantUsername(
                          newMemberDraft.fullName,
                          code.trim() || room.code,
                          accounts.map((a) => a.username)
                        )
                      : ''
                  }
                />
              )}

              {/* Unified Full Member Form — Edit Mode */}
              {members.length === 0 ? (
                !canEditMembers && (
                  <p className="py-6 text-xs text-slate-500 text-center">
                    Phòng hiện chưa có thông tin người thuê.
                  </p>
                )
              ) : (
                <div className="space-y-3">
                  {members.map((member, index) => {
                    const draft =
                      memberResDrafts[member.id] || createEmptyMemberResidenceDraft(member);
                    const linkedTenantAcc =
                      accounts.find(
                        (a) => a.role === 'tenant' && a.linkedMemberId === member.id
                      ) || null;
                    return (
                      <MemberUnifiedForm
                        key={member.id}
                        mode="edit"
                        index={index}
                        member={member}
                        residenceDraft={draft}
                        buildingId={room.buildingId}
                        roomId={room.id}
                        roomCode={code.trim() || room.code}
                        canEditMember={canEditMembers}
                        canViewResidence={canViewResidence}
                        canEditResidence={canEditResidence}
                        hasExistingResidence={Boolean(draft.existingId)}
                        tenantAccount={linkedTenantAcc}
                        onChangeMember={(patch) => handleUpdateMember(member.id, patch)}
                        onChangeResidence={(updater) =>
                          handleUpdateMemberResDraft(member.id, updater)
                        }
                        onSetRepresentative={() => handleSetRepresentative(member.id)}
                        onRemove={() => handleRemoveMember(member.id)}
                        onOpenLightbox={setLightbox}
                        onUploadingChange={(busy) =>
                          handleMemberUploadingChange(member.id, busy)
                        }
                      />
                    );
                  })}
                </div>
              )}

              {/* Save Footer (hidden when empty room has create form open to avoid duplicate Save buttons) */}
              {(members.length > 0 || !newMemberDraft) && (
                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                  >
                    Đóng
                  </button>
                  {(canEditMembers || canEditResidence) && (
                    <button
                      type="button"
                      disabled={savingModal || uploadingMemberIds.size > 0}
                      onClick={() => void persistRoomAndMembers(true)}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-sm font-semibold"
                    >
                      {savingModal
                        ? 'Đang lưu...'
                        : uploadingMemberIds.size > 0
                          ? 'Đang nén ảnh...'
                          : 'Lưu thành viên & Tạm trú'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LỊCH SỬ PHÒNG (HÓA ĐƠN, KHÁCH THUÊ, BẢO TRÌ) */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              {/* Filter & Add Maintenance Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto pb-0.5">
                  <select
                    aria-label="Lọc theo năm"
                    value={historyYearFilter}
                    onChange={(e) => setHistoryYearFilter(e.target.value)}
                    className="min-h-[36px] px-2.5 py-1 rounded-full border border-[#D9EFF1] bg-white text-xs font-semibold text-slate-700 shrink-0 focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="all">Tất cả năm</option>
                    {availableHistoryYears.map((yr) => (
                      <option key={yr} value={yr}>
                        Năm {yr}
                      </option>
                    ))}
                  </select>

                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'invoice', label: 'Hóa đơn' },
                      { id: 'tenant', label: 'Khách thuê' },
                      { id: 'contract_residence', label: 'HĐ & Tạm trú' },
                      { id: 'maintenance', label: 'Bảo trì' },
                    ] as const
                  ).map((item) => {
                    const active = historyTypeFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setHistoryTypeFilter(item.id)}
                        className={`min-h-[36px] px-3 py-1 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                            : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {canEditRoom && (
                  <button
                    type="button"
                    onClick={() => setShowAddMaintenance((v) => !v)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ghi nhận bảo trì / sự cố</span>
                  </button>
                )}
              </div>

              {/* Inline Add Maintenance Form */}
              {showAddMaintenance && canEditRoom && (
                <form
                  onSubmit={handleAddMaintenanceSubmit}
                  className="p-4 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/40 space-y-3"
                >
                  <p className="text-xs font-bold text-[#0F292E] flex items-center gap-1.5">
                    <Wrench className="w-4 h-4 text-[#0FA9B3]" />
                    <span>Thêm nhật ký bảo trì / thay thế thiết bị phòng {room.code}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Ngày thực hiện
                      </label>
                      <input
                        type="date"
                        value={maintDate}
                        onChange={(e) => setMaintDate(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Chi phí (VNĐ)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={maintCost}
                        onChange={(e) => setMaintCost(e.target.value)}
                        placeholder="VD: 350000"
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Người xử lý
                      </label>
                      <input
                        type="text"
                        value={maintHandler}
                        onChange={(e) => setMaintHandler(e.target.value)}
                        placeholder="VD: Anh Tuấn (Kỹ thuật)"
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Nội dung sửa chữa / thay thế *
                      </label>
                      <input
                        type="text"
                        required
                        value={maintContent}
                        onChange={(e) => setMaintContent(e.target.value)}
                        placeholder="VD: Thay vòi sen inox, vệ sinh máy lạnh..."
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddMaintenance(false)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs font-semibold text-slate-700"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-bold"
                    >
                      Lưu lịch sử bảo trì
                    </button>
                  </div>
                </form>
              )}

              {/* History Timeline List */}
              {filteredHistories.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center space-y-1.5">
                  <History className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    Chưa có dữ liệu lịch sử phù hợp cho phòng {room.code}
                  </p>
                  <p className="text-xs text-slate-500">
                    Khi chốt điện nước, thu tiền, trả phòng hoặc thêm bảo trì, hệ thống sẽ tự động lưu mốc lịch sử tại đây.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredHistories.map((entry) => {
                    if (entry.type === 'invoice') {
                      const invPaymentStatus = entry.paymentStatus || 'upcoming';
                      const invPaid = invPaymentStatus === 'paid';
                      const invDebt = invPaymentStatus === 'debt';
                      return (
                        <div
                          key={entry.id}
                          className="p-3.5 rounded-xl border border-[#D9EFF1] bg-white space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                                <Receipt className="w-3.5 h-3.5" />
                              </span>
                              <div>
                                <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                                  Hóa đơn kỳ {entry.monthKey || entry.occurredAt.slice(0, 7)}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  Ghi nhận: {formatDateDDMMYY(entry.occurredAt)}
                                  {entry.paidAt ? ` · Ngày thu: ${formatDateDDMMYY(entry.paidAt)}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#0FA9B3] tabular-nums">
                                {formatVND(entry.totalAmount || 0)}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                  invPaid
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : invDebt
                                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                }`}
                              >
                                {invPaid ? 'Đã thu' : invDebt ? 'Còn nợ' : 'Chưa thu'}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 tabular-nums">
                            <span>
                              Điện: {entry.elecOld ?? 0} → {entry.elecNew ?? 0} (
                              <strong>{entry.elecUsed ?? 0} kWh</strong>)
                            </span>
                            <span>
                              {entry.waterMode === 'per_person'
                                ? `Nước: theo ${entry.occupants ?? 0} người`
                                : entry.waterMode === 'per_room'
                                  ? 'Nước: Khoán tháng'
                                  : `Nước: ${entry.waterOld ?? 0} → ${entry.waterNew ?? 0} (${entry.waterUsed ?? 0} m³)`}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    if (entry.type === 'tenant') {
                      return (
                        <div
                          key={entry.id}
                          className="p-3.5 rounded-xl border border-[#D9EFF1] bg-white space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                                <Users className="w-3.5 h-3.5" />
                              </span>
                              <div>
                                <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                                  Khách thuê trước: {entry.tenantName || 'Khách thuê'}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  {entry.tenantPhone || 'Không có SĐT'} ·{' '}
                                  {entry.memberCount || 1} người ở
                                </p>
                              </div>
                            </div>

                            <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold tabular-nums">
                              Trả phòng: {formatDateDDMMYY(entry.moveOutDate || entry.occurredAt)}
                            </span>
                          </div>

                          <div className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 space-y-1 tabular-nums">
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <span>
                                Hợp đồng: {formatDateDDMMYY(entry.contractStart)} →{' '}
                                {formatDateDDMMYY(entry.moveOutDate || entry.contractEnd)}
                              </span>
                              <span>
                                Tiền cọc: <strong>{formatVND(entry.depositAmount || 0)}</strong>
                              </span>
                            </div>
                            {entry.handoverNote && (
                              <p className="text-slate-700">Bàn giao: {entry.handoverNote}</p>
                            )}
                          </div>
                        </div>
                      );
                    }

                    if (entry.type === 'contract_residence') {
                      return (
                        <div
                          key={entry.id}
                          className="p-3.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/35 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] flex items-center justify-center shrink-0">
                                <FileCheck2 className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                                  Hợp đồng & Tạm trú
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  Ngày: {formatDateDDMMYY(entry.occurredAt)}
                                  {entry.handler ? ` · Xử lý: ${entry.handler}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-bold">
                                Đã hoàn thành
                              </span>
                              {canDeleteHistory && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const confirmName =
                                      `Hợp đồng ${entry.occurredAt || ''}`.trim() || 'XOA LICH SU';
                                    requestDelete({
                                      title: 'Xóa ghi nhận lịch sử',
                                      subtitle: `Phòng ${room.code} · ${building.name}`,
                                      description: (
                                        <>
                                          Ghi nhận <strong>Hợp đồng &amp; Tạm trú</strong> ngày{' '}
                                          <strong>{entry.occurredAt || 'không rõ'}</strong> sẽ bị xóa khỏi lịch sử phòng.
                                        </>
                                      ),
                                      confirmText: confirmName,
                                      onConfirm: async () => {
                                        await deleteRoomHistory(entry.id);
                                      },
                                    });
                                  }}
                                  title="Xóa ghi nhận lịch sử"
                                  aria-label="Xóa ghi nhận lịch sử"
                                  className="min-h-[30px] min-w-[30px] rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-400 flex items-center justify-center transition-colors bg-white"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          {entry.content && (
                            <p className="text-xs text-[#0F292E] bg-white rounded-lg border border-[#D9EFF1] px-3 py-2">
                              {entry.content}
                            </p>
                          )}
                        </div>
                      );
                    }

                    // maintenance
                    return (
                      <div
                        key={entry.id}
                        className="p-3.5 rounded-xl border border-[#D9EFF1] bg-white space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                              <Wrench className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                                Bảo trì / Sửa chữa
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                Ngày: {formatDateDDMMYY(entry.occurredAt)}
                                {entry.handler ? ` · Xử lý: ${entry.handler}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold text-amber-700 tabular-nums">
                              {formatVND(entry.cost || 0)}
                            </span>
                            {canDeleteHistory && (
                              <button
                                type="button"
                                onClick={() => {
                                  const confirmName =
                                    `Bảo trì ${entry.occurredAt || ''}`.trim() || 'XOA BAO TRI';
                                  requestDelete({
                                    title: 'Xóa ghi nhận bảo trì',
                                    subtitle: `Phòng ${room.code} · ${building.name}`,
                                    description: (
                                      <>
                                        Ghi nhận <strong>Bảo trì / Sửa chữa</strong> ngày{' '}
                                        <strong>{entry.occurredAt || 'không rõ'}</strong> sẽ bị xóa khỏi lịch sử phòng.
                                      </>
                                    ),
                                    confirmText: confirmName,
                                    onConfirm: async () => {
                                      await deleteRoomHistory(entry.id);
                                    },
                                  });
                                }}
                                title="Xóa ghi nhận bảo trì"
                                aria-label="Xóa ghi nhận bảo trì"
                                className="min-h-[30px] min-w-[30px] rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-400 flex items-center justify-center transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
                          {entry.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          {/* TAB: TÀI SẢN PHÒNG (ĐỒNG BỘ 2 CHIỀU VỚI TRANG TÀI SẢN TÒA NHÀ & PHÒNG) */}
          {activeTab === 'assets' && (
            <div className="space-y-4 min-w-0 max-w-full">
              <AssetGroupCard
                embedded
                buildingId={building.id}
                buildingName={building.name}
                scope="room"
                roomId={room.id}
                roomCode={code.trim() || room.code}
                title={`Tài sản phòng ${code.trim() || room.code}`}
                subtitle="Đồng bộ trực tiếp với trang Tài sản tòa nhà & Phòng"
                canCreateOverride={activePermissions.assets.create || canEditRoom}
                canEditOverride={activePermissions.assets.edit || canEditRoom}
                canDeleteOverride={activePermissions.assets.delete || canEditRoom}
              />

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}
          {/* TAB: LỊCH SỬ ĐIỆN NƯỚC THEO KỲ */}
          {activeTab === 'utility_history' && (
            <RoomUtilityHistoryPanel
              room={room}
              rows={roomUtilityPeriods}
              onSelectBillingMonth={onSelectBillingMonth}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </div>
    <DocumentLightbox lightbox={lightbox} onChange={setLightbox} />
    </>
  );
}
