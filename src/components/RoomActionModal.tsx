import React, { useMemo, useState } from 'react';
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
  Phone,
  Plus,
  Receipt,
  Star,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  Building,
  ROOM_PAYMENT_META,
  ROOM_STATUS_META,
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
  formatBuildingWaterDefaultLabel,
  formatVND,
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
  normalizeBillingDay,
  normalizeRoomWaterBillingMode,
  resolveRoomWaterConfig,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { useStore } from '../context/StoreContext';
import { compressImageFile } from '../lib/documentStorage';
import { estimateFirestoreDocBytes, MAX_FIRESTORE_DOC_BYTES } from '../lib/firebase';
import { useConfirmDelete } from './ConfirmDeleteModal';

export type RoomModalTab = 'edit' | 'members' | 'history';

interface RoomActionModalProps {
  room: Room;
  building: Building;
  initialTab?: RoomModalTab;
  onClose: () => void;
}

const VEHICLE_TYPES = [
  'Không có xe',
  'Xe tay ga',
  'Xe số',
  'Xe máy',
  'Xe điện',
  'Ô tô',
] as const;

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
  onClose,
}: RoomActionModalProps) {
  const {
    activePermissions,
    roomHistories,
    updateRoomPaymentStatus,
    updateRoomResidenceExpiry,
    updateRoomBilling,
    saveRoom,
    deleteRoom,
    checkoutRoom,
    addRoomHistory,
    deleteRoomHistory,
    showToast,
  } = useStore();

  const canEditRoom = activePermissions.rooms.edit;
  const canDeleteRoom = activePermissions.rooms.delete;
  const canUpdatePayment = activePermissions.rooms.updatePayment;
  const canEditMembers = activePermissions.rooms.editMembers;
  const canCalcBilling = activePermissions.rooms.calculateBilling;
  const canEditResExpiry =
    activePermissions.rooms.edit || activePermissions.residence.edit;

  const { requestDelete, requestConfirm } = useConfirmDelete();
  const [activeTab, setActiveTab] = useState<RoomModalTab>(initialTab);
  const [copiedBill, setCopiedBill] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [showBillingPanel, setShowBillingPanel] = useState(false);
  const [showCheckoutPanel, setShowCheckoutPanel] = useState(false);

  // Room basic & contract states
  const [code, setCode] = useState(room.code);
  const [floor, setFloor] = useState(String(room.floor));
  const [area, setArea] = useState(String(room.area));
  const [rentPrice, setRentPrice] = useState(String(room.rentPrice));
  const [billingDay, setBillingDay] = useState(String(normalizeBillingDay(room.billingDay)));
  const [depositAmount, setDepositAmount] = useState(
    room.depositAmount ? String(room.depositAmount) : ''
  );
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
      ? String(room.customWaterPrice)
      : ''
  );
  const [imageUrl, setImageUrl] = useState(
    room.imageUrl || ROOM_PRESET_IMAGES[0]?.url || ''
  );
  const [description, setDescription] = useState(room.description);
  const [seoEnabled, setSeoEnabled] = useState<boolean>(
    room.status === 'vacant' ? room.seoEnabled !== false : false
  );
  const [seoCommission, setSeoCommission] = useState(room.seoCommission || '');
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
  const [checkoutDeposit, setCheckoutDeposit] = useState(
    String(room.depositAmount || room.rentPrice || 0)
  );
  const [checkoutNote, setCheckoutNote] = useState('');

  // Members & vehicles state
  const [members, setMembers] = useState<RoomMember[]>(() => room.members || []);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');
  const [newMemberVehicleType, setNewMemberVehicleType] = useState<string>('Xe tay ga');
  const [newMemberPlate, setNewMemberPlate] = useState('');

  // Billing states
  const [elecOld, setElecOld] = useState(String(room.elecOld));
  const [elecNew, setElecNew] = useState(String(room.elecNew));
  const [waterOld, setWaterOld] = useState(String(room.waterOld));
  const [waterNew, setWaterNew] = useState(String(room.waterNew));
  const [occupants, setOccupants] = useState(
    String(room.members && room.members.length > 0 ? room.members.length : room.occupants || 1)
  );
  const [manualVehicles, setManualVehicles] = useState(
    String(
      room.members && room.members.length > 0
        ? countRoomVehicles(room.members)
        : room.vehicleCount || 0
    )
  );
  const [serviceFee, setServiceFee] = useState(String(room.serviceFee));
  const [parkingFee, setParkingFee] = useState(String(room.parkingFee));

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

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    const isFirst = members.length === 0;
    const next: RoomMember[] = [
      ...members,
      {
        id: createSafeId('mem'),
        fullName: newMemberName.trim(),
        phone: newMemberPhone.trim(),
        vehicleType: newMemberVehicleType,
        licensePlate: newMemberPlate.trim().toUpperCase(),
        isRepresentative: isFirst,
      },
    ];
    const { autoStatusChanged } = applyMembersUpdate(next);
    setNewMemberName('');
    setNewMemberPhone('');
    setNewMemberVehicleType('Xe tay ga');
    setNewMemberPlate('');
    showToast(
      autoStatusChanged === 'occupied'
        ? 'Đã thêm thành viên & chuyển phòng sang Đang ở (nhấn Lưu để đồng bộ Cloud)'
        : 'Đã thêm thành viên vào phòng (nhấn Lưu để cập nhật)'
    );
  };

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
    requestDelete({
      title: `Xóa thành viên phòng ${room.code}`,
      subtitle: building.name,
      description: (
        <>
          Thành viên <strong>{displayName}</strong> cùng thông tin liên hệ và phương tiện của người này sẽ bị xóa khỏi phòng <strong>{room.code}</strong>.
        </>
      ),
      confirmText: displayName,
      onConfirm: () => {
        const filtered = members.filter((m) => m.id !== memberId);
        if (filtered.length > 0 && !filtered.some((m) => m.isRepresentative)) {
          filtered[0] = { ...filtered[0], isRepresentative: true };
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

  const parsedCustomWaterPrice =
    waterBillingMode !== 'building_default' && customWaterPrice.trim() !== ''
      ? Math.max(0, Number(customWaterPrice) || 0)
      : undefined;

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
        rentPrice: Math.max(0, Number(rentPrice) || 0),
        occupants: syncedCounts.occupants,
        elecOld: Number(elecOld) || 0,
        elecNew: Number(elecNew) || 0,
        waterOld: Number(waterOld) || 0,
        waterNew: Number(waterNew) || 0,
        waterBillingMode,
        waterBillingType: waterBillingMode,
        customWaterPrice: parsedCustomWaterPrice,
        serviceFee: Number(serviceFee) || 0,
        parkingFee: Number(parkingFee) || 0,
      },
      building
    );
  }, [
    room,
    building,
    status,
    members,
    rentPrice,
    syncedCounts.occupants,
    elecOld,
    elecNew,
    waterOld,
    waterNew,
    waterBillingMode,
    parsedCustomWaterPrice,
    serviceFee,
    parkingFee,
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
    return getRoomBillingDueInfo({
      ...room,
      status,
      tenantName,
      paymentStatus,
      isPaidThisMonth: paymentStatus === 'paid',
      billingDay: normalizeBillingDay(Number(billingDay)),
    });
  }, [room, status, tenantName, paymentStatus, billingDay]);

  const statusMeta = ROOM_STATUS_META[room.status];
  const currentPaymentMeta = ROOM_PAYMENT_META[paymentStatus];
  const resWarning = getResidenceWarning(room);

  // Histories for this room sorted newest-first
  const roomHistoryList = useMemo<RoomHistoryRecord[]>(() => {
    return roomHistories
      .filter((h) => h.roomId === room.id)
      .sort((a, b) => {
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

  const handleCopyPhone = async () => {
    if (!tenantPhone.trim()) return;
    try {
      await navigator.clipboard.writeText(tenantPhone.trim());
      setCopiedPhone(true);
      showToast(`Đã sao chép SĐT: ${tenantPhone.trim()}`);
      setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleCopyBill = async () => {
    const waterLine =
      billingCalc.waterMode === 'per_person'
        ? `3. Tiền nước: ${billingCalc.occupants} người × ${formatVND(billingCalc.waterUnitPrice)} = ${formatVND(billingCalc.waterCost)}`
        : billingCalc.waterMode === 'per_room'
          ? `3. Tiền nước (khoán cố định/tháng): ${formatVND(billingCalc.waterCost)}`
          : `3. Tiền nước: ${waterNew} - ${waterOld} = ${billingCalc.waterUsed} m³ × ${formatVND(billingCalc.waterUnitPrice)} = ${formatVND(billingCalc.waterCost)}`;

    const effectiveDueDay = normalizeBillingDay(Number(billingDay));
    const lines = [
      `PHIẾU BÁO TIỀN PHÒNG ${code || room.code} — ${building.name}`,
      tenantName ? `Khách thuê: ${tenantName}` : null,
      `--------------------------------`,
      `1. Tiền thuê phòng: ${formatVND(Number(rentPrice) || room.rentPrice)}`,
      `2. Tiền điện: ${elecNew} - ${elecOld} = ${billingCalc.elecUsed} kWh x ${formatVND(building.defaultElecPrice)} = ${formatVND(billingCalc.elecCost)}`,
      waterLine,
      `4. Phí sinh hoạt: ${formatVND(Number(serviceFee) || 0)}`,
      `5. Phí gửi xe (${syncedCounts.vehicles} xe): ${formatVND(Number(parkingFee) || 0)}`,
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
      serviceFee: Math.max(0, Number(serviceFee) || 0),
      parkingFee: Math.max(0, Number(parkingFee) || 0),
      paymentStatus: nextPaymentStatus,
      isPaidThisMonth: isPaid,
      paidAmount: isPaid ? billingCalc.total : 0,
    });
  };

  const persistRoomAndMembers = async (closeAfter = true) => {
    if (!code.trim()) return;
    const isPaid = paymentStatus === 'paid';
    const nextOccupants = syncedCounts.occupants;
    const nextVehicles = syncedCounts.vehicles;
    const nextParkingFee = Math.max(0, Number(parkingFee) || 0);
    const parsedFloor =
      floor.trim() !== '' && !Number.isNaN(Number(floor))
        ? Math.max(0, Math.round(Number(floor)))
        : 1;
    const namedMembers = members.filter((m) => m.fullName.trim().length > 0);
    const firstRep = namedMembers.find((m) => m.isRepresentative) || namedMembers[0];
    const resolvedTenantName = tenantName.trim() || firstRep?.fullName.trim() || '';
    const resolvedTenantPhone = tenantPhone.trim() || firstRep?.phone.trim() || '';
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

    const provisionalRoom: Room = {
      ...room,
      code: code.trim(),
      floor: parsedFloor,
      area: Math.max(1, Number(area) || 1),
      occupants: nextOccupants,
      vehicleCount: nextVehicles,
      rentPrice: Math.max(0, Number(rentPrice) || 0),
      billingDay: normalizeBillingDay(Number(billingDay)),
      depositAmount: Math.max(0, Number(depositAmount) || 0),
      status: resolvedStatus,
      parkingFee: nextParkingFee,
      serviceFee: Math.max(0, Number(serviceFee) || 0),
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

    await saveRoom(
      {
        ...provisionalRoom,
        tenantName: resolvedTenantName,
        tenantPhone: resolvedTenantPhone,
        contractStart: contractStart.trim(),
        contractEnd: contractEnd.trim(),
        residenceExpiry: residenceExpiry.trim(),
        paymentStatus,
        isPaidThisMonth: isPaid,
        paidAmount: nextPaidAmount,
        members,
        imageUrl: primaryImg,
        seoImages: mergedImages.slice(0, 10),
        seoEnabled: resolvedSeoEnabled,
        seoCommission: seoCommission.trim(),
        renewalConfirmed: inRenewalWindow30 ? renewalConfirmed : false,
        newTenantDeposited: resolvedStatus === 'vacant' && !inRenewalWindow30 ? false : newTenantDeposited,
        description: description.trim(),
      },
      false
    );
    if (closeAfter) {
      onClose();
    }
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditRoom) return;
    await persistRoomAndMembers(true);
  };

  const handleExtendResMonths = (months: number) => {
    const nextDate = addMonthsToDateStr(residenceExpiry, months);
    setResidenceExpiry(nextDate);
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
          depositAmount: Math.max(0, Number(checkoutDeposit) || 0),
          handoverNote: checkoutNote.trim(),
        });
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
    <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col">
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
              <span className="tabular-nums font-medium">{formatVND(room.rentPrice)}/tháng</span>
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

        {/* 3 Equal-Width Large Touch-Friendly Tabs */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB]">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className={`min-h-[46px] px-2 sm:px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'edit'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <Edit3 className="w-4 h-4 shrink-0 hidden sm:inline" />
              <span className="truncate">Thông tin & Hợp đồng</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`min-h-[46px] px-2 sm:px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'members'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0 hidden sm:inline" />
              <span className="truncate">Thành viên & Xe ({members.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[46px] px-2 sm:px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'history'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <History className="w-4 h-4 shrink-0 hidden sm:inline" />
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
                          type="number"
                          min={0}
                          step={10000}
                          disabled={!canCalcBilling}
                          value={serviceFee}
                          onChange={(e) => setServiceFee(e.target.value)}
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
                                setParkingFee(String(policyParkingCalc.parkingFee))
                              }
                              className="text-[11px] font-semibold text-[#0FA9B3] hover:underline"
                            >
                              Tính theo {syncedCounts.vehicles} xe
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          disabled={!canCalcBilling}
                          value={parkingFee}
                          onChange={(e) => setParkingFee(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                        />
                      </div>
                    </div>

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
                            setTenantName('');
                            setTenantPhone('');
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
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Tiền cọc hiện tại (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    disabled={!canEditRoom}
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="VD: 4500000"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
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
                    type="number"
                    min={0}
                    step={50000}
                    disabled={!canEditRoom}
                    value={rentPrice}
                    onChange={(e) => setRentPrice(e.target.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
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
                        type="number"
                        min={0}
                        step={waterBillingMode === 'meter' ? 1000 : 10000}
                        disabled={!canEditRoom}
                        value={customWaterPrice}
                        onChange={(e) => setCustomWaterPrice(e.target.value)}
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

                {/* 5. Người thuê đại diện — SĐT người đại diện */}
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Người thuê đại diện
                  </label>
                  <input
                    type="text"
                    disabled={!canEditRoom}
                    value={tenantName}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setTenantName(nextVal);
                      const hasText = Boolean(nextVal.trim());
                      const hasNamedMembers = members.some((m) => m.fullName.trim().length > 0);
                      if (hasText && status === 'vacant') {
                        setStatus('occupied');
                        setSeoEnabled(false);
                      } else if (!hasText && !hasNamedMembers && status === 'occupied') {
                        setStatus('vacant');
                        setSeoEnabled(room.status === 'vacant' ? room.seoEnabled !== false : true);
                      }
                    }}
                    placeholder="Chưa có khách"
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    SĐT người đại diện
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 min-w-0">
                    <input
                      type="tel"
                      disabled={!canEditRoom}
                      value={tenantPhone}
                      onChange={(e) => setTenantPhone(e.target.value)}
                      placeholder="09xx xxx xxx"
                      className="w-full sm:flex-1 min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                    {tenantPhone.trim() && (
                      <div className="flex items-center gap-1.5 sm:contents">
                        <a
                          href={`tel:${tenantPhone.replace(/\s+/g, '')}`}
                          aria-label="Gọi khách thuê"
                          className="flex-1 sm:flex-none min-h-[32px] sm:min-h-[42px] sm:min-w-[42px] px-2 sm:px-0 rounded-lg sm:rounded-xl border border-[#D9EFF1] hover:border-[#0FA9B3] text-[#0FA9B3] text-[11px] font-semibold flex items-center justify-center gap-1 shrink-0"
                        >
                          <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          <span className="sm:hidden">Gọi</span>
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyPhone}
                          aria-label="Sao chép SĐT"
                          className="flex-1 sm:flex-none min-h-[32px] sm:min-h-[42px] sm:min-w-[42px] px-2 sm:px-0 rounded-lg sm:rounded-xl border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-600 text-[11px] font-semibold flex items-center justify-center gap-1 shrink-0"
                        >
                          {copiedPhone ? (
                            <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0FA9B3] shrink-0" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          )}
                          <span className="sm:hidden">{copiedPhone ? 'Đã chép' : 'Chép'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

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

                {/* 7. Hết hạn tạm trú — Người ở & Xe hiện tại */}
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
                    <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight">
                      Hết hạn tạm trú
                    </label>
                    {resWarning && (
                      <span
                        className={`hidden sm:inline text-[11px] font-semibold shrink-0 ${
                          resWarning.isExpired ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {resWarning.shortLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 min-w-0">
                    <input
                      type="date"
                      lang="vi"
                      disabled={!canEditResExpiry}
                      value={residenceExpiry}
                      onChange={(e) => setResidenceExpiry(e.target.value)}
                      className="w-full sm:flex-1 min-w-0 max-w-full min-h-[42px] px-2 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                    {(canEditResExpiry || resWarning) && (
                      <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap sm:contents">
                        {canEditResExpiry && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleExtendResMonths(6)}
                              className="flex-1 sm:flex-none min-h-[32px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-lg sm:rounded-xl border border-[#D9EFF1] hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-700 shrink-0"
                            >
                              +6T
                            </button>
                            <button
                              type="button"
                              onClick={() => updateRoomResidenceExpiry(room.id, residenceExpiry)}
                              className="flex-1 sm:flex-none min-h-[32px] sm:min-h-[42px] px-2 sm:px-2.5 py-1 sm:py-2 rounded-lg sm:rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] hover:bg-[#D1F2F4] text-[#0B8A93] text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Lưu TT
                            </button>
                          </>
                        )}
                        {resWarning && (
                          <span
                            className={`sm:hidden w-full text-[10px] font-semibold leading-tight ${
                              resWarning.isExpired ? 'text-rose-700' : 'text-amber-700'
                            }`}
                          >
                            {resWarning.shortLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-700 truncate leading-tight mb-1">
                    Người ở & Xe hiện tại
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 min-w-0">
                    <div className="w-full sm:flex-1 min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-slate-50 text-xs sm:text-sm text-slate-800 flex items-center tabular-nums">
                      <span className="truncate">
                        {syncedCounts.occupants} người · {syncedCounts.vehicles} xe
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('members')}
                      className="w-full sm:w-auto min-h-[32px] sm:min-h-[42px] px-2.5 sm:px-3.5 py-1 sm:py-2 rounded-lg sm:rounded-xl border border-[#B2E5E8] bg-[#E6F7F8] hover:bg-[#D1F2F4] text-[#0B8A93] text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 flex items-center justify-center"
                    >
                      {canEditMembers ? 'Sửa thành viên' : 'Xem thành viên'}
                    </button>
                  </div>
                </div>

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
                                } catch {
                                  showToast('Không thể đọc ảnh vừa chọn');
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
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label className="text-xs font-bold text-amber-900">
                        Hoa hồng & Thưởng nóng (Nội bộ SEO)
                      </label>
                      {building.seoCommission && !seoCommission.trim() && (
                        <span className="text-[11px] font-medium text-amber-800">
                          Đang kế thừa tòa nhà: {getEffectiveRoomSeoCommission(null, building)}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={!canEditRoom}
                      value={seoCommission}
                      onChange={(e) => setSeoCommission(e.target.value)}
                      placeholder={
                        building.seoCommission ||
                        'VD: Hoa hồng 50-70-100%, thưởng nóng 1tr (để trống = dùng mức tòa nhà)'
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-amber-200 bg-white disabled:bg-slate-50 text-xs sm:text-sm focus:outline-none focus:border-[#F59E0B]"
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
                        type="number"
                        min={0}
                        step={100000}
                        value={checkoutDeposit}
                        onChange={(e) => setCheckoutDeposit(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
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
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                    >
                      Lưu thay đổi
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: QUẢN LÝ THÀNH VIÊN & BIỂN SỐ XE */}
          {activeTab === 'members' && (
            <div className="space-y-5">
              {/* Auto-calculated summary banner */}
              <div className="p-3.5 rounded-xl bg-[#E6F7F8]/80 border border-[#B2E5E8] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#0FA9B3]" />
                    Tổng số người:{' '}
                    <span className="text-[#0FA9B3]">{syncedCounts.occupants} người</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Bike className="w-4 h-4 text-[#0FA9B3]" />
                    Tổng số xe:{' '}
                    <span className="text-[#0FA9B3]">{syncedCounts.vehicles} xe</span>
                  </span>
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  Gửi xe đồng bộ:{' '}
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
                      {' · '}Nước ({billingCalc.occupants} người):{' '}
                      <span className="font-bold text-[#0F292E]">
                        {formatVND(billingCalc.waterCost)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Member List */}
              {members.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center space-y-1">
                  <p className="text-sm font-semibold text-slate-700">
                    Chưa có thành viên nào trong phòng {room.code}
                  </p>
                  <p className="text-xs text-slate-500">
                    Thêm từng người ở bên dưới để tự động đếm số người, biển số xe và đồng bộ tiền gửi xe / tiền nước.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {members.map((member, index) => (
                    <div
                      key={member.id}
                      className="p-3.5 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-500 tabular-nums">
                            Thành viên #{index + 1}
                          </span>
                          {member.isRepresentative ? (
                            <span className="text-xs font-bold text-[#0FA9B3] inline-flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5" />
                              Đại diện phòng
                            </span>
                          ) : canEditMembers ? (
                            <button
                              type="button"
                              onClick={() => handleSetRepresentative(member.id)}
                              className="text-xs font-medium text-slate-500 hover:text-[#0FA9B3] underline"
                            >
                              Đặt làm đại diện
                            </button>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {member.phone.trim() && (
                            <a
                              href={`tel:${member.phone.replace(/\s+/g, '')}`}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#D9EFF1] hover:border-[#0FA9B3] text-[#0FA9B3] text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" />
                              <span>Gọi</span>
                            </a>
                          )}
                          {canEditMembers && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(member.id)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-500 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Xóa</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Họ và tên
                          </label>
                          <input
                            type="text"
                            disabled={!canEditMembers}
                            value={member.fullName}
                            onChange={(e) =>
                              handleUpdateMember(member.id, { fullName: e.target.value })
                            }
                            placeholder="Nguyễn Văn A"
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-sm focus:outline-none focus:border-[#0FA9B3]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Số điện thoại
                          </label>
                          <input
                            type="tel"
                            disabled={!canEditMembers}
                            value={member.phone}
                            onChange={(e) =>
                              handleUpdateMember(member.id, { phone: e.target.value })
                            }
                            placeholder="09xx xxx xxx"
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Loại xe
                          </label>
                          <select
                            disabled={!canEditMembers}
                            value={member.vehicleType || 'Không có xe'}
                            onChange={(e) =>
                              handleUpdateMember(member.id, {
                                vehicleType: e.target.value,
                                licensePlate:
                                  e.target.value === 'Không có xe' ? '' : member.licensePlate,
                              })
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-sm focus:outline-none focus:border-[#0FA9B3]"
                          >
                            {VEHICLE_TYPES.map((vt) => (
                              <option key={vt} value={vt}>
                                {vt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Biển số xe
                          </label>
                          <input
                            type="text"
                            value={member.licensePlate}
                            disabled={!canEditMembers || member.vehicleType === 'Không có xe'}
                            onChange={(e) =>
                              handleUpdateMember(member.id, {
                                licensePlate: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder={
                              member.vehicleType === 'Không có xe'
                                ? 'Không có xe'
                                : '59B1-123.45'
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-sm font-mono uppercase disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Add Member Form */}
              {canEditMembers && (
                <form
                  onSubmit={handleAddMember}
                  className="p-4 rounded-xl border border-[#D9EFF1] bg-white space-y-3"
                >
                  <p className="text-xs font-bold text-[#0F292E] flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#0FA9B3]" />
                    <span>Thêm người ở mới vào phòng {room.code}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      required
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Họ và tên *"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                    />
                    <input
                      type="tel"
                      value={newMemberPhone}
                      onChange={(e) => setNewMemberPhone(e.target.value)}
                      placeholder="Số điện thoại"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                    <select
                      value={newMemberVehicleType}
                      onChange={(e) => setNewMemberVehicleType(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                    >
                      {VEHICLE_TYPES.map((vt) => (
                        <option key={vt} value={vt}>
                          {vt}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newMemberPlate}
                      disabled={newMemberVehicleType === 'Không có xe'}
                      onChange={(e) => setNewMemberPlate(e.target.value.toUpperCase())}
                      placeholder="Biển số xe (VD: 59B1-482.19)"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-mono uppercase disabled:bg-slate-100 focus:outline-none focus:border-[#0FA9B3]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm thành viên</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Save Members Footer */}
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Đóng
                </button>
                {canEditMembers && (
                  <button
                    type="button"
                    onClick={() => persistRoomAndMembers(true)}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                  >
                    Lưu thành viên & Đồng bộ phí
                  </button>
                )}
              </div>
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
                                  Ghi nhận: {entry.occurredAt}
                                  {entry.paidAt ? ` · Ngày thu: ${entry.paidAt}` : ''}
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
                              Trả phòng: {entry.moveOutDate || entry.occurredAt}
                            </span>
                          </div>

                          <div className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 space-y-1 tabular-nums">
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <span>
                                Hợp đồng: {entry.contractStart || '—'} →{' '}
                                {entry.moveOutDate || entry.contractEnd || '—'}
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
                                  Ngày: {entry.occurredAt}
                                  {entry.handler ? ` · Xử lý: ${entry.handler}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-bold">
                                Đã hoàn thành
                              </span>
                              {canEditRoom && (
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
                                Ngày: {entry.occurredAt}
                                {entry.handler ? ` · Xử lý: ${entry.handler}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold text-amber-700 tabular-nums">
                              {formatVND(entry.cost || 0)}
                            </span>
                            {canEditRoom && (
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
        </div>
      </div>
    </div>
  );
}
