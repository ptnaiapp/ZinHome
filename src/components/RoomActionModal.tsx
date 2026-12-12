import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Trash2,
  X,
} from 'lucide-react';
import {
  Building,
  ROOM_STATUS_META,
  Room,
  RoomStatus,
  calculateRoomMonthlyTotal,
  formatVND,
  getResidenceWarning,
} from '../types';
import { ROOM_PRESET_IMAGES } from '../data/sampleData';
import { useStore } from '../context/StoreContext';

interface RoomActionModalProps {
  room: Room;
  building: Building;
  onClose: () => void;
}

type ModalTab = 'status' | 'billing' | 'edit';

export function RoomActionModal({ room, building, onClose }: RoomActionModalProps) {
  const {
    updateRoomStatus,
    updateRoomResidenceExpiry,
    updateRoomBilling,
    saveRoom,
    deleteRoom,
    showToast,
  } = useStore();
  const [activeTab, setActiveTab] = useState<ModalTab>('billing');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedBill, setCopiedBill] = useState(false);

  // Billing states
  const [elecOld, setElecOld] = useState(String(room.elecOld));
  const [elecNew, setElecNew] = useState(String(room.elecNew));
  const [waterOld, setWaterOld] = useState(String(room.waterOld));
  const [waterNew, setWaterNew] = useState(String(room.waterNew));
  const [occupants, setOccupants] = useState(String(room.occupants || 1));
  const [serviceFee, setServiceFee] = useState(String(room.serviceFee));
  const [parkingFee, setParkingFee] = useState(String(room.parkingFee));

  // Edit info states
  const [code, setCode] = useState(room.code);
  const [floor, setFloor] = useState(String(room.floor));
  const [area, setArea] = useState(String(room.area));
  const [rentPrice, setRentPrice] = useState(String(room.rentPrice));
  const [status, setStatus] = useState<RoomStatus>(room.status);
  const [tenantName, setTenantName] = useState(room.tenantName);
  const [tenantPhone, setTenantPhone] = useState(room.tenantPhone);
  const [contractEnd, setContractEnd] = useState(room.contractEnd);
  const [residenceExpiry, setResidenceExpiry] = useState(room.residenceExpiry || '');
  const [quickResExpiry, setQuickResExpiry] = useState(room.residenceExpiry || '');
  const [imageUrl, setImageUrl] = useState(room.imageUrl);
  const [description, setDescription] = useState(room.description);

  const billingCalc = useMemo(() => {
    return calculateRoomMonthlyTotal(
      {
        ...room,
        occupants: Math.max(1, Number(occupants) || 1),
        elecOld: Number(elecOld) || 0,
        elecNew: Number(elecNew) || 0,
        waterOld: Number(waterOld) || 0,
        waterNew: Number(waterNew) || 0,
        serviceFee: Number(serviceFee) || 0,
        parkingFee: Number(parkingFee) || 0,
      },
      building
    );
  }, [room, building, occupants, elecOld, elecNew, waterOld, waterNew, serviceFee, parkingFee]);

  const handleCopyBill = async () => {
    const waterLine =
      billingCalc.waterMode === 'per_person'
        ? `3. Tiền nước trọn gói: ${billingCalc.occupants} người x ${formatVND(building.waterPerPersonPrice)} = ${formatVND(billingCalc.waterCost)}`
        : `3. Tiền nước: ${waterNew} - ${waterOld} = ${billingCalc.waterUsed} m³ x ${formatVND(building.defaultWaterPrice)} = ${formatVND(billingCalc.waterCost)}`;

    const lines = [
      `PHIẾU BÁO TIỀN PHÒNG ${room.code} — ${building.name}`,
      room.tenantName ? `Khách thuê: ${room.tenantName}` : null,
      `--------------------------------`,
      `1. Tiền thuê phòng: ${formatVND(room.rentPrice)}`,
      `2. Tiền điện: ${elecNew} - ${elecOld} = ${billingCalc.elecUsed} kWh x ${formatVND(building.defaultElecPrice)} = ${formatVND(billingCalc.elecCost)}`,
      waterLine,
      `4. Phí sinh hoạt: ${formatVND(Number(serviceFee) || 0)}`,
      `5. Phí gửi xe: ${formatVND(Number(parkingFee) || 0)}`,
      `--------------------------------`,
      `TỔNG CỘNG THANH TOÁN: ${formatVND(billingCalc.total)}`,
      `Vui lòng thanh toán trước ngày 05 hàng tháng. Xin cảm ơn!`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedBill(true);
      showToast(`Đã sao chép phiếu báo tiền ${room.code}`);
      setTimeout(() => setCopiedBill(false), 2200);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  const handleSaveMeters = async (markPaid: boolean) => {
    await updateRoomBilling(room.id, {
      occupants: Math.max(1, Number(occupants) || 1),
      elecOld: Math.max(0, Number(elecOld) || 0),
      elecNew: Math.max(0, Number(elecNew) || 0),
      waterOld: Math.max(0, Number(waterOld) || 0),
      waterNew: Math.max(0, Number(waterNew) || 0),
      serviceFee: Math.max(0, Number(serviceFee) || 0),
      parkingFee: Math.max(0, Number(parkingFee) || 0),
      isPaidThisMonth: markPaid,
      paidAmount: markPaid ? billingCalc.total : 0,
    });
    if (markPaid) {
      onClose();
    }
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    await saveRoom(
      {
        ...room,
        code: code.trim(),
        floor: Math.max(0, Number(floor) || 1),
        area: Math.max(1, Number(area) || 1),
        occupants: Math.max(1, Number(occupants) || 1),
        rentPrice: Math.max(0, Number(rentPrice) || 0),
        status,
        tenantName: tenantName.trim(),
        tenantPhone: tenantPhone.trim(),
        contractEnd: contractEnd.trim(),
        residenceExpiry: residenceExpiry.trim(),
        imageUrl: imageUrl.trim(),
        description: description.trim(),
      },
      false
    );
    onClose();
  };

  const statusMeta = ROOM_STATUS_META[room.status];
  const resWarning = getResidenceWarning(room);

  const handleExtendMonths = (months: number) => {
    const base = quickResExpiry ? new Date(quickResExpiry) : new Date();
    const target = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
    const yyyy = target.getFullYear();
    const mm = String(target.getMonth() + 1).padStart(2, '0');
    const dd = String(target.getDate()).padStart(2, '0');
    const nextDate = `${yyyy}-${mm}-${dd}`;
    setQuickResExpiry(nextDate);
    setResidenceExpiry(nextDate);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] shadow-xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold text-slate-900">Phòng {room.code}</h2>
              <span className={`text-xs font-semibold ${statusMeta.textColor}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {building.name} · Tầng {room.floor} · {room.area} m² ·{' '}
              <span className="tabular-nums font-medium">{formatVND(room.rentPrice)}/tháng</span>
            </p>
            {resWarning && (
              <p
                className={`text-xs font-semibold mt-1 inline-flex items-center gap-1.5 ${
                  resWarning.isExpired ? 'text-rose-700' : 'text-amber-700'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{resWarning.label}</span>
              </p>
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
        <div className="px-5 pt-3 border-b border-[#E2E8F0] flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('billing')}
            className={`min-h-[42px] px-3.5 py-2 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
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
            className={`min-h-[42px] px-3.5 py-2 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'status'
                ? 'border-[#0D9488] text-[#0D9488]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Trạng thái phòng</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('edit')}
            className={`min-h-[42px] px-3.5 py-2 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'edit'
                ? 'border-[#0D9488] text-[#0D9488]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Edit3 className="w-4 h-4" />
            <span>Sửa thông tin</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1">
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
                        value={elecOld}
                        onChange={(e) => setElecOld(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Số mới</label>
                      <input
                        type="number"
                        min={0}
                        value={elecNew}
                        onChange={(e) => setElecNew(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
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
                        Nước theo đầu người
                      </span>
                      <span className="text-xs text-[#0D9488] font-medium tabular-nums">
                        {formatVND(building.waterPerPersonPrice)}/người/tháng
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Số người đang ở thực tế
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={occupants}
                        onChange={(e) => setOccupants(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                      />
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tính tiền:{' '}
                      <span className="font-semibold">{billingCalc.occupants} người</span> ={' '}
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
                        Đơn giá: {formatVND(building.defaultWaterPrice)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Số cũ</label>
                        <input
                          type="number"
                          min={0}
                          value={waterOld}
                          onChange={(e) => setWaterOld(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Số mới</label>
                        <input
                          type="number"
                          min={0}
                          value={waterNew}
                          onChange={(e) => setWaterNew(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                        />
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Tiêu thụ: <span className="font-semibold">{billingCalc.waterUsed} m³</span> ={' '}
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
                    value={serviceFee}
                    onChange={(e) => setServiceFee(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phí gửi xe
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={parkingFee}
                    onChange={(e) => setParkingFee(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm font-mono tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              {/* Total Receipt Summary */}
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>Tiền thuê phòng</span>
                  <span className="tabular-nums font-medium">{formatVND(room.rentPrice)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>Tiền điện ({billingCalc.elecUsed} kWh)</span>
                  <span className="tabular-nums font-medium">{formatVND(billingCalc.elecCost)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>
                    {billingCalc.waterMode === 'per_person'
                      ? `Tiền nước (${billingCalc.occupants} người)`
                      : `Tiền nước (${billingCalc.waterUsed} m³)`}
                  </span>
                  <span className="tabular-nums font-medium">{formatVND(billingCalc.waterCost)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-slate-600">
                  <span>Phí sinh hoạt + Gửi xe</span>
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleCopyBill}
                  className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {copiedBill ? <Check className="w-4 h-4 text-[#0D9488]" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedBill ? 'Đã sao chép' : 'Copy phiếu báo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveMeters(room.isPaidThisMonth)}
                  className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold transition-colors"
                >
                  Lưu chỉ số
                </button>
                {room.isPaidThisMonth ? (
                  <button
                    type="button"
                    onClick={() => handleSaveMeters(false)}
                    className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
                  >
                    Hủy đã thu tiền
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSaveMeters(true)}
                    className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition-colors"
                  >
                    Đã thu tiền
                  </button>
                )}
              </div>
            </div>
          )}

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
                        onClick={() => updateRoomStatus(room.id, st)}
                        className={`min-h-[54px] px-4 py-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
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

              <div className="pt-4 border-t border-slate-100 space-y-4">
                <div className="space-y-2 text-sm">
                  <h3 className="font-semibold text-slate-900">Thông tin khách & Hạn tạm trú</h3>
                  <p className="text-slate-600">
                    Khách thuê:{' '}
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
                    Hết hạn hợp đồng:{' '}
                    <span className="font-medium text-slate-900 tabular-nums">
                      {room.contractEnd || '—'}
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
                      value={quickResExpiry}
                      onChange={(e) => {
                        setQuickResExpiry(e.target.value);
                        setResidenceExpiry(e.target.value);
                      }}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleExtendMonths(6)}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                      >
                        +6 tháng
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExtendMonths(12)}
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
                  </div>
                </div>
              </div>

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
            </div>
          )}

          {activeTab === 'edit' && (
            <form onSubmit={handleSaveInfo} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã phòng *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RoomStatus)}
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
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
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
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số người ở
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={occupants}
                    onChange={(e) => setOccupants(e.target.value)}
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
                    value={rentPrice}
                    onChange={(e) => setRentPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm tabular-nums focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hết hạn hợp đồng
                  </label>
                  <input
                    type="date"
                    value={contractEnd}
                    onChange={(e) => setContractEnd(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hết hạn tạm trú
                  </label>
                  <input
                    type="date"
                    value={residenceExpiry}
                    onChange={(e) => {
                      setResidenceExpiry(e.target.value);
                      setQuickResExpiry(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên khách thuê
                  </label>
                  <input
                    type="text"
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="Để trống nếu chưa có khách"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SĐT khách thuê
                  </label>
                  <input
                    type="tel"
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chọn ảnh mẫu phòng (hiển thị khi đăng tin)
                  </label>
                  <select
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm focus:outline-none focus:border-[#0D9488]"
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
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold"
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
