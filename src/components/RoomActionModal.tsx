import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Phone,
  Plus,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Building,
  ROOM_PAYMENT_META,
  ROOM_STATUS_META,
  Room,
  RoomMember,
  RoomPaymentStatus,
  RoomStatus,
  calculateRoomMonthlyTotal,
  countRoomVehicles,
  createSafeId,
  formatVND,
  getContractExpiryInfo,
  getResidenceWarning,
  getRoomPaymentStatus,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { useStore } from '../context/StoreContext';

export type RoomModalTab = 'edit' | 'members' | 'billing' | 'status';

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
    updateRoomStatus,
    updateRoomPaymentStatus,
    updateRoomResidenceExpiry,
    updateRoomBilling,
    saveRoom,
    deleteRoom,
    showToast,
  } = useStore();

  const canEditRoom = activePermissions.rooms.edit;
  const canDeleteRoom = activePermissions.rooms.delete;
  const canUpdatePayment = activePermissions.rooms.updatePayment;
  const canEditMembers = activePermissions.rooms.editMembers;
  const canCalcBilling = activePermissions.rooms.calculateBilling;
  const canEditResExpiry =
    activePermissions.rooms.edit || activePermissions.residence.edit;

  const [activeTab, setActiveTab] = useState<RoomModalTab>(initialTab);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedBill, setCopiedBill] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Room basic & contract states
  const [code, setCode] = useState(room.code);
  const [floor, setFloor] = useState(String(room.floor));
  const [area, setArea] = useState(String(room.area));
  const [rentPrice, setRentPrice] = useState(String(room.rentPrice));
  const [status, setStatus] = useState<RoomStatus>(room.status);
  const [paymentStatus, setPaymentStatus] = useState<RoomPaymentStatus>(
    getRoomPaymentStatus(room)
  );
  const [tenantName, setTenantName] = useState(room.tenantName);
  const [tenantPhone, setTenantPhone] = useState(room.tenantPhone);
  const [contractStart, setContractStart] = useState(room.contractStart || '');
  const [contractEnd, setContractEnd] = useState(room.contractEnd || '');
  const [residenceExpiry, setResidenceExpiry] = useState(room.residenceExpiry || '');
  const [quickResExpiry, setQuickResExpiry] = useState(room.residenceExpiry || '');
  const [imageUrl, setImageUrl] = useState(room.imageUrl);
  const [description, setDescription] = useState(room.description);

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

  const applyMembersUpdate = (nextMembers: RoomMember[]) => {
    setMembers(nextMembers);
    const nextOcc = nextMembers.length;
    const nextVeh = countRoomVehicles(nextMembers);
    setOccupants(String(nextOcc));
    setManualVehicles(String(nextVeh));
    setParkingFee(String(nextVeh * building.defaultParkingFee));

    if (nextMembers.length > 0) {
      const rep = nextMembers.find((m) => m.isRepresentative) || nextMembers[0];
      setTenantName(rep.fullName);
      setTenantPhone(rep.phone);
    }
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
    applyMembersUpdate(next);
    setNewMemberName('');
    setNewMemberPhone('');
    setNewMemberVehicleType('Xe tay ga');
    setNewMemberPlate('');
    showToast('Đã thêm thành viên vào phòng (nhấn Lưu để cập nhật)');
  };

  const handleUpdateMember = (
    memberId: string,
    patch: Partial<RoomMember>
  ) => {
    const next = members.map((m) =>
      m.id === memberId ? { ...m, ...patch } : m
    );
    applyMembersUpdate(next);
  };

  const handleSetRepresentative = (memberId: string) => {
    const next = members.map((m) => ({
      ...m,
      isRepresentative: m.id === memberId,
    }));
    applyMembersUpdate(next);
  };

  const handleRemoveMember = (memberId: string) => {
    const filtered = members.filter((m) => m.id !== memberId);
    if (filtered.length > 0 && !filtered.some((m) => m.isRepresentative)) {
      filtered[0] = { ...filtered[0], isRepresentative: true };
    }
    applyMembersUpdate(filtered);
  };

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

  const statusMeta = ROOM_STATUS_META[room.status];
  const currentPaymentMeta = ROOM_PAYMENT_META[paymentStatus];
  const resWarning = getResidenceWarning(room);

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
        ? `3. Tiền nước: ${billingCalc.occupants} người × ${formatVND(building.waterPerPersonPrice)} = ${formatVND(billingCalc.waterCost)}`
        : `3. Tiền nước: ${waterNew} - ${waterOld} = ${billingCalc.waterUsed} m³ × ${formatVND(building.defaultWaterPrice)} = ${formatVND(billingCalc.waterCost)}`;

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
      `Vui lòng thanh toán trước ngày 05 hàng tháng. Xin cảm ơn!`,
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
      serviceFee: Math.max(0, Number(serviceFee) || 0),
      parkingFee: Math.max(0, Number(parkingFee) || 0),
      paymentStatus: nextPaymentStatus,
      isPaidThisMonth: isPaid,
      paidAmount: isPaid ? billingCalc.total : 0,
    });
    if (isPaid) {
      onClose();
    }
  };

  const persistRoomAndMembers = async (closeAfter = true) => {
    if (!code.trim()) return;
    const isPaid = paymentStatus === 'paid';
    const nextOccupants = syncedCounts.occupants;
    const nextVehicles = syncedCounts.vehicles;
    const nextParkingFee = Math.max(0, Number(parkingFee) || 0);
    const provisionalRoom: Room = {
      ...room,
      code: code.trim(),
      floor: Math.max(0, Number(floor) || 1),
      area: Math.max(1, Number(area) || 1),
      occupants: nextOccupants,
      vehicleCount: nextVehicles,
      rentPrice: Math.max(0, Number(rentPrice) || 0),
      status,
      parkingFee: nextParkingFee,
      serviceFee: Math.max(0, Number(serviceFee) || 0),
      elecOld: Math.max(0, Number(elecOld) || 0),
      elecNew: Math.max(0, Number(elecNew) || 0),
      waterOld: Math.max(0, Number(waterOld) || 0),
      waterNew: Math.max(0, Number(waterNew) || 0),
    };
    const nextPaidAmount = isPaid
      ? calculateRoomMonthlyTotal(provisionalRoom, building).total
      : 0;

    await saveRoom(
      {
        ...provisionalRoom,
        tenantName: tenantName.trim(),
        tenantPhone: tenantPhone.trim(),
        contractStart: contractStart.trim(),
        contractEnd: contractEnd.trim(),
        residenceExpiry: residenceExpiry.trim(),
        paymentStatus,
        isPaidThisMonth: isPaid,
        paidAmount: nextPaidAmount,
        members,
        imageUrl: imageUrl.trim(),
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
    const nextDate = addMonthsToDateStr(quickResExpiry, months);
    setQuickResExpiry(nextDate);
    setResidenceExpiry(nextDate);
  };

  const handleExtendContractMonths = (months: number) => {
    const nextDate = addMonthsToDateStr(contractEnd, months);
    setContractEnd(nextDate);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] shadow-xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900">Phòng {room.code}</h2>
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
            </p>
            {(draftContractInfo?.isWarning || resWarning) && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Modal Tabs */}
        <div className="px-5 pt-2.5 border-b border-[#E2E8F0] flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('edit')}
            className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'edit'
                ? 'border-[#0D9488] text-[#0D9488]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Edit3 className="w-4 h-4" />
            <span>Thông tin & HĐ</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'members'
                ? 'border-[#0D9488] text-[#0D9488]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Thành viên & Xe ({members.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('billing')}
            className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'billing'
                ? 'border-[#0D9488] text-[#0D9488]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span>Tính tiền tháng</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'status'
                ? 'border-[#0D9488] text-[#0D9488]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Trạng thái & Tạm trú</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1">
          {/* TAB 1: THÔNG TIN & HỢP ĐỒNG */}
          {activeTab === 'edit' && (
            <form onSubmit={handleSaveInfo} className="space-y-4">
              {/* 3-color Payment Selector */}
              <div className="space-y-2 pb-3 border-b border-slate-100">
                <span className="block text-xs font-semibold text-slate-700">
                  Trạng thái thu tiền tháng này
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['upcoming', 'paid', 'debt'] as RoomPaymentStatus[]).map((ps) => {
                    const meta = ROOM_PAYMENT_META[ps];
                    const selected = paymentStatus === ps;
                    return (
                      <button
                        key={ps}
                        type="button"
                        disabled={!canUpdatePayment}
                        onClick={() => setPaymentStatus(ps)}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${
                          selected ? meta.activeClass : meta.btnClass
                        }`}
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            selected ? 'bg-white' : meta.dotClass
                          }`}
                        />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số phòng *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEditRoom}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái phòng
                  </label>
                  <select
                    disabled={!canEditRoom}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RoomStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0D9488]"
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
                    disabled={!canEditRoom}
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Diện tích (m²)
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={!canEditRoom}
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                    disabled={!canEditRoom}
                    value={rentPrice}
                    onChange={(e) => setRentPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số người ở & Số xe hiện tại
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm text-slate-800 flex items-center justify-between tabular-nums">
                      <span>
                        {syncedCounts.occupants} người · {syncedCounts.vehicles} xe
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('members')}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[#0F766E] text-xs font-semibold whitespace-nowrap"
                    >
                      {canEditMembers ? 'Sửa thành viên' : 'Xem thành viên'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày bắt đầu hợp đồng
                  </label>
                  <input
                    type="date"
                    disabled={!canEditRoom}
                    value={contractStart}
                    onChange={(e) => setContractStart(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Ngày kết thúc hợp đồng
                    </label>
                    {draftContractInfo && (
                      <span
                        className={`text-[11px] font-bold tabular-nums ${
                          draftContractInfo.isWarning
                            ? 'text-orange-700'
                            : 'text-[#0D9488]'
                        }`}
                      >
                        {draftContractInfo.shortLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      disabled={!canEditRoom}
                      value={contractEnd}
                      onChange={(e) => setContractEnd(e.target.value)}
                      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                    />
                    {canEditRoom && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleExtendContractMonths(6)}
                          title="Gia hạn thêm 6 tháng"
                          className="min-h-[42px] px-2.5 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0"
                        >
                          +6T
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExtendContractMonths(12)}
                          title="Gia hạn thêm 12 tháng"
                          className="min-h-[42px] px-2.5 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0"
                        >
                          +12T
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Người thuê đại diện
                  </label>
                  <input
                    type="text"
                    disabled={!canEditRoom}
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="Để trống nếu chưa có khách"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SĐT người đại diện
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="tel"
                      disabled={!canEditRoom}
                      value={tenantPhone}
                      onChange={(e) => setTenantPhone(e.target.value)}
                      placeholder="09xx xxx xxx"
                      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                    />
                    {tenantPhone.trim() && (
                      <>
                        <a
                          href={`tel:${tenantPhone.replace(/\s+/g, '')}`}
                          aria-label="Gọi khách thuê"
                          className="min-h-[42px] min-w-[42px] rounded-xl border border-[#E2E8F0] hover:border-[#0D9488] text-[#0D9488] flex items-center justify-center shrink-0"
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyPhone}
                          aria-label="Sao chép SĐT"
                          className="min-h-[42px] min-w-[42px] rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-slate-600 flex items-center justify-center shrink-0"
                        >
                          {copiedPhone ? (
                            <Check className="w-4 h-4 text-[#0D9488]" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hết hạn tạm trú
                  </label>
                  <input
                    type="date"
                    disabled={!canEditRoom}
                    value={residenceExpiry}
                    onChange={(e) => {
                      setResidenceExpiry(e.target.value);
                      setQuickResExpiry(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chọn ảnh mẫu phòng
                  </label>
                  <select
                    disabled={!canEditRoom}
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0D9488]"
                  >
                    {ROOM_PRESET_IMAGES.map((img) => (
                      <option key={img.url} value={img.url}>
                        {img.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mô tả nội thất & ghi chú
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canEditRoom}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
                {canDeleteRoom ? (
                  !confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Xóa phòng</span>
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-rose-700">
                        Xóa phòng {room.code}?
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteRoom(room.id);
                          onClose();
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                      >
                        Đồng ý xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-700"
                      >
                        Hủy
                      </button>
                    </div>
                  )
                ) : (
                  <span />
                )}

                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700"
                  >
                    Đóng
                  </button>
                  {canEditRoom && (
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold"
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
              <div className="p-3.5 rounded-xl bg-teal-50/80 border border-teal-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm font-semibold text-slate-800 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#0D9488]" />
                    Tổng số người: <span className="text-[#0D9488]">{syncedCounts.occupants} người</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Bike className="w-4 h-4 text-[#0D9488]" />
                    Tổng số xe: <span className="text-[#0D9488]">{syncedCounts.vehicles} xe</span>
                  </span>
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  Gửi xe đồng bộ:{' '}
                  <span className="font-bold text-slate-900">
                    {formatVND(syncedCounts.vehicles * building.defaultParkingFee)}
                  </span>
                  {building.waterMode === 'per_person' && (
                    <>
                      {' · '}Nước ({billingCalc.occupants} người):{' '}
                      <span className="font-bold text-slate-900">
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
                      className="p-3.5 rounded-xl border border-[#E2E8F0] bg-slate-50/50 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-500 tabular-nums">
                            Thành viên #{index + 1}
                          </span>
                          {member.isRepresentative ? (
                            <span className="text-xs font-bold text-[#0D9488] inline-flex items-center gap-1">
                              <UserCheck className="w-3.5 h-3.5" />
                              Đại diện phòng
                            </span>
                          ) : canEditMembers ? (
                            <button
                              type="button"
                              onClick={() => handleSetRepresentative(member.id)}
                              className="text-xs font-medium text-slate-500 hover:text-[#0D9488] underline"
                            >
                              Đặt làm đại diện
                            </button>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {member.phone.trim() && (
                            <a
                              href={`tel:${member.phone.replace(/\s+/g, '')}`}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0D9488] text-[#0D9488] text-xs font-semibold inline-flex items-center gap-1"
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
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white disabled:bg-slate-100 text-sm focus:outline-none focus:border-[#0D9488]"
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
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white disabled:bg-slate-100 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white disabled:bg-slate-100 text-sm focus:outline-none focus:border-[#0D9488]"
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
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-sm font-mono uppercase disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-[#0D9488]"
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
                  className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
                >
                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#0D9488]" />
                    <span>Thêm người ở mới vào phòng {room.code}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      required
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Họ và tên *"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                    />
                    <input
                      type="tel"
                      value={newMemberPhone}
                      onChange={(e) => setNewMemberPhone(e.target.value)}
                      placeholder="Số điện thoại"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                    />
                    <select
                      value={newMemberVehicleType}
                      onChange={(e) => setNewMemberVehicleType(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm focus:outline-none focus:border-[#0D9488]"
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
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono uppercase disabled:bg-slate-100 focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-[#0F766E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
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
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700"
                >
                  Đóng
                </button>
                {canEditMembers && (
                  <button
                    type="button"
                    onClick={() => persistRoomAndMembers(true)}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold"
                  >
                    Lưu thành viên & Đồng bộ phí
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: TÍNH TIỀN THÁNG */}
          {activeTab === 'billing' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Điện */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">Chỉ số điện (kWh)</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      Đơn giá: {formatVND(building.defaultElecPrice)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Số cũ</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canCalcBilling}
                        value={elecOld}
                        onChange={(e) => setElecOld(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Số mới</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canCalcBilling}
                        value={elecNew}
                        onChange={(e) => setElecNew(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Tiêu thụ: <span className="font-semibold">{billingCalc.elecUsed} kWh</span> ={' '}
                    <span className="font-semibold text-slate-900">{formatVND(billingCalc.elecCost)}</span>
                  </p>
                </div>

                {/* Nước */}
                {building.waterMode === 'per_person' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Bao nước theo đầu người
                      </span>
                      <span className="text-xs text-[#0D9488] font-medium tabular-nums">
                        {formatVND(building.waterPerPersonPrice)}/người/tháng
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Số người đang ở thực tế (không cần chốt đồng hồ nước)
                      </label>
                      {members.length > 0 ? (
                        <div className="min-h-[42px] px-3 py-2 rounded-xl border border-teal-200 bg-teal-50/70 text-sm font-semibold text-slate-900 flex items-center justify-between tabular-nums">
                          <span>{syncedCounts.occupants} người (từ danh sách thành viên)</span>
                          <button
                            type="button"
                            onClick={() => setActiveTab('members')}
                            className="text-xs text-[#0D9488] underline shrink-0 ml-2"
                          >
                            {canEditMembers ? 'Sửa' : 'Xem'}
                          </button>
                        </div>
                      ) : status === 'vacant' || status === 'maintenance' ? (
                        <div className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-medium text-slate-600 flex items-center justify-between tabular-nums">
                          <span>0 người (Phòng chưa có khách)</span>
                          {canEditMembers && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('members')}
                              className="text-xs font-semibold text-[#0D9488] underline shrink-0 ml-2"
                            >
                              Thêm người
                            </button>
                          )}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={1}
                          max={20}
                          disabled={!canCalcBilling}
                          value={occupants}
                          onChange={(e) => setOccupants(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tiền nước:{' '}
                      <span className="font-semibold">
                        {billingCalc.occupants} người × {formatVND(building.waterPerPersonPrice)}
                      </span>{' '}
                      ={' '}
                      <span className="font-semibold text-slate-900">
                        {formatVND(billingCalc.waterCost)}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">Chỉ số nước (m³)</span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        Đơn giá: {formatVND(building.defaultWaterPrice)}/m³
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Số cũ</label>
                        <input
                          type="number"
                          min={0}
                          disabled={!canCalcBilling}
                          value={waterOld}
                          onChange={(e) => setWaterOld(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Số mới</label>
                        <input
                          type="number"
                          min={0}
                          disabled={!canCalcBilling}
                          value={waterNew}
                          onChange={(e) => setWaterNew(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                        />
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tiền nước:{' '}
                      <span className="font-semibold">
                        {billingCalc.waterUsed} m³ × {formatVND(building.defaultWaterPrice)}
                      </span>{' '}
                      ={' '}
                      <span className="font-semibold text-slate-900">
                        {formatVND(billingCalc.waterCost)}
                      </span>
                    </p>
                  </div>
                )}

                {/* Phí sinh hoạt & gửi xe */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phí sinh hoạt (rác, wifi, vệ sinh)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    disabled={!canCalcBilling}
                    value={serviceFee}
                    onChange={(e) => setServiceFee(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Phí gửi xe ({syncedCounts.vehicles} xe)
                    </label>
                    {canCalcBilling && (
                      <button
                        type="button"
                        onClick={() =>
                          setParkingFee(String(syncedCounts.vehicles * building.defaultParkingFee))
                        }
                        className="text-[11px] font-semibold text-[#0D9488] hover:underline tabular-nums"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              {/* Total Receipt Summary */}
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>Tiền thuê phòng</span>
                  <span className="tabular-nums font-medium">
                    {formatVND(Number(rentPrice) || room.rentPrice)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>Tiền điện ({billingCalc.elecUsed} kWh)</span>
                  <span className="tabular-nums font-medium">{formatVND(billingCalc.elecCost)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>
                    {billingCalc.waterMode === 'per_person'
                      ? `Tiền nước (${billingCalc.occupants} người × ${formatVND(building.waterPerPersonPrice)})`
                      : `Tiền nước (${billingCalc.waterUsed} m³ × ${formatVND(building.defaultWaterPrice)})`}
                  </span>
                  <span className="tabular-nums font-medium">{formatVND(billingCalc.waterCost)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>Phí sinh hoạt + Gửi xe ({syncedCounts.vehicles} xe)</span>
                  <span className="tabular-nums font-medium">
                    {formatVND((Number(serviceFee) || 0) + (Number(parkingFee) || 0))}
                  </span>
                </div>
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-base font-bold text-slate-900">Tổng cộng cần thu</span>
                  <span className="text-xl font-bold text-[#0D9488] tabular-nums">
                    {formatVND(billingCalc.total)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-2">
                <div className={`grid grid-cols-1 ${canCalcBilling ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                  <button
                    type="button"
                    onClick={handleCopyBill}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {copiedBill ? <Check className="w-4 h-4 text-[#0D9488]" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedBill ? 'Đã sao chép' : 'Copy phiếu báo'}</span>
                  </button>
                  {canCalcBilling && (
                    <button
                      type="button"
                      onClick={() => handleSaveMeters(paymentStatus)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold transition-colors"
                    >
                      Lưu chỉ số điện nước
                    </button>
                  )}
                </div>

                {canUpdatePayment && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        canCalcBilling
                          ? handleSaveMeters('upcoming')
                          : (setPaymentStatus('upcoming'), updateRoomPaymentStatus(room.id, 'upcoming'))
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                        paymentStatus === 'upcoming'
                          ? ROOM_PAYMENT_META.upcoming.activeClass
                          : ROOM_PAYMENT_META.upcoming.btnClass
                      }`}
                    >
                      Sắp tới kỳ thu
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        canCalcBilling
                          ? handleSaveMeters('paid')
                          : (setPaymentStatus('paid'), updateRoomPaymentStatus(room.id, 'paid'))
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                        paymentStatus === 'paid'
                          ? ROOM_PAYMENT_META.paid.activeClass
                          : ROOM_PAYMENT_META.paid.btnClass
                      }`}
                    >
                      Đã thu tiền
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        canCalcBilling
                          ? handleSaveMeters('debt')
                          : (setPaymentStatus('debt'), updateRoomPaymentStatus(room.id, 'debt'))
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                        paymentStatus === 'debt'
                          ? ROOM_PAYMENT_META.debt.activeClass
                          : ROOM_PAYMENT_META.debt.btnClass
                      }`}
                    >
                      Nợ / Chưa thu
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: TRẠNG THÁI & TẠM TRÚ */}
          {activeTab === 'status' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Đổi nhanh trạng thái phòng
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(Object.keys(ROOM_STATUS_META) as RoomStatus[]).map((st) => {
                    const meta = ROOM_STATUS_META[st];
                    const selected = room.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={!canEditRoom}
                        onClick={() => {
                          setStatus(st);
                          updateRoomStatus(room.id, st);
                        }}
                        className={`min-h-[54px] px-4 py-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors disabled:opacity-75 disabled:cursor-not-allowed ${
                          selected
                            ? `${meta.cardBg} ${meta.cardBorder} ring-2 ring-[#0D9488]/30`
                            : 'bg-white border-[#E2E8F0] hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className={`w-3 h-3 rounded-full shrink-0 ${meta.indicatorColor}`} />
                          <span className="text-sm font-semibold text-slate-900">
                            {meta.label}
                          </span>
                        </div>
                        {selected && <Check className="w-4 h-4 text-[#0D9488]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-tap Payment Status */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Trạng thái thanh toán tháng này
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['upcoming', 'paid', 'debt'] as RoomPaymentStatus[]).map((ps) => {
                    const meta = ROOM_PAYMENT_META[ps];
                    const selected = getRoomPaymentStatus(room) === ps;
                    return (
                      <button
                        key={ps}
                        type="button"
                        disabled={!canUpdatePayment}
                        onClick={() => {
                          setPaymentStatus(ps);
                          updateRoomPaymentStatus(room.id, ps);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${
                          selected ? meta.activeClass : meta.btnClass
                        }`}
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            selected ? 'bg-white' : meta.dotClass
                          }`}
                        />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-4">
                <div className="space-y-2 text-sm">
                  <h3 className="font-semibold text-slate-900">Thông tin khách & Hạn tạm trú</h3>
                  <p className="text-slate-600">
                    Khách đại diện:{' '}
                    <span className="font-medium text-slate-900">
                      {room.tenantName || 'Chưa có khách'}
                    </span>
                  </p>
                  <p className="text-slate-600">
                    Số điện thoại:{' '}
                    <span className="font-medium text-slate-900 tabular-nums">
                      {room.tenantPhone || '—'}
                    </span>
                  </p>
                  <p className="text-slate-600">
                    Thời hạn hợp đồng:{' '}
                    <span className="font-medium text-slate-900 tabular-nums">
                      {room.contractStart || '—'} → {room.contractEnd || '—'}
                    </span>
                  </p>
                </div>

                {/* Temporary Residence Expiry Update / Renewal */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-[#0D9488]" />
                      <span>Ngày hết hạn tạm trú</span>
                    </label>
                    {resWarning && (
                      <span
                        className={`text-xs font-semibold ${
                          resWarning.isExpired ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {resWarning.label}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="date"
                      disabled={!canEditResExpiry}
                      value={quickResExpiry}
                      onChange={(e) => {
                        setQuickResExpiry(e.target.value);
                        setResidenceExpiry(e.target.value);
                      }}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                    />
                    {canEditResExpiry && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExtendResMonths(6)}
                          className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                        >
                          +6 tháng
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExtendResMonths(12)}
                          className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                        >
                          +12 tháng
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRoomResidenceExpiry(room.id, quickResExpiry)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Lưu hạn
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {canDeleteRoom && (
                <div className="pt-4 border-t border-slate-100">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Xóa phòng này</span>
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-sm font-medium text-rose-700">
                        Xác nhận xóa phòng {room.code}?
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteRoom(room.id);
                          onClose();
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                      >
                        Đồng ý xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-medium text-slate-700"
                      >
                        Hủy
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
