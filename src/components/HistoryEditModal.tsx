import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  Receipt,
  Save,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  Building,
  Room,
  RoomHistoryRecord,
  RoomHistoryType,
  RoomPaymentStatus,
  formatVND,
} from '../types';

export interface HistoryEditEntry {
  key: string;
  sourceKind: 'room_history' | 'maintenance_report' | 'maintenance_expense';
  sourceId: string;
  type: RoomHistoryType;
  buildingId: string;
  roomId: string;
  roomCode: string;
  monthKey: string;
  occurredAt: string;
  roomHistory?: RoomHistoryRecord;
  paymentStatus?: RoomPaymentStatus;
  totalAmount?: number;
  tenantName?: string;
  handoverNote?: string;
  content?: string;
  repairNote?: string;
  materialCost?: number;
  laborCost?: number;
  maintenanceTotal?: number;
  linkedExpenseId?: string;
  handler?: string;
  note?: string;
}

export interface HistoryEditSavePayload {
  // Maintenance
  repairNote?: string;
  materialCost?: number;
  laborCost?: number;
  expenseMonthKey?: string;
  // Invoice
  monthKey?: string;
  occurredAt?: string;
  paymentStatus?: RoomPaymentStatus;
  elecOld?: number;
  elecNew?: number;
  elecCost?: number;
  waterOld?: number;
  waterNew?: number;
  waterCost?: number;
  occupants?: number;
  rentPrice?: number;
  serviceFee?: number;
  parkingFee?: number;
  totalAmount?: number;
  note?: string;
  // Contract & Residence / Tenant
  content?: string;
  handler?: string;
  syncContractEnd?: string;
  syncResidenceNote?: string;
  tenantName?: string;
  tenantPhone?: string;
  depositAmount?: number;
  handoverNote?: string;
}

interface HistoryEditModalProps {
  entry: HistoryEditEntry;
  building?: Building;
  room?: Room;
  residenceNote?: string;
  canEdit: boolean;
  canDelete: boolean;
  onSave: (payload: HistoryEditSavePayload) => Promise<{ ok: boolean; error?: string }>;
  onDelete: () => void;
  onClose: () => void;
}

function formatMoneyInput(raw: string | number | undefined): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const num = Number(digits);
  if (!Number.isFinite(num)) return '';
  return num.toLocaleString('vi-VN');
}

function parseMoneyInput(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
}

function parseNum(raw: string): number {
  const cleaned = raw.replace(',', '.').replace(/[^\d.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

const HEADER_META: Record<
  RoomHistoryType,
  { label: string; iconBg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  invoice: {
    label: 'Hóa đơn kỳ',
    iconBg: 'bg-[#E6F7F8] text-[#0FA9B3]',
    icon: Receipt,
  },
  maintenance: {
    label: 'Bảo trì & Nghiệm thu',
    iconBg: 'bg-amber-50 text-[#F59E0B]',
    icon: Wrench,
  },
  contract_residence: {
    label: 'HĐ & Tạm trú',
    iconBg: 'bg-[#E6F7F8] text-[#0B8A93]',
    icon: FileCheck2,
  },
  tenant: {
    label: 'Khách thuê',
    iconBg: 'bg-sky-50 text-sky-600',
    icon: Users,
  },
};

export function HistoryEditModal({
  entry,
  building,
  room,
  residenceNote,
  canEdit,
  canDelete,
  onSave,
  onDelete,
  onClose,
}: HistoryEditModalProps) {
  const meta = HEADER_META[entry.type] || HEADER_META.maintenance;
  const HeaderIcon = meta.icon;
  const bldShort = building?.name.replace('Zin Home — ', '') || 'Zin Home';
  const rh = entry.roomHistory;
  const defaultMonth =
    entry.monthKey && /^\d{4}-\d{2}$/.test(entry.monthKey)
      ? entry.monthKey
      : new Date().toISOString().slice(0, 7);

  // Common state
  const [occurredAt, setOccurredAt] = useState(
    entry.occurredAt || new Date().toISOString().slice(0, 10)
  );
  const [monthKey, setMonthKey] = useState(defaultMonth);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Maintenance fields
  const [repairNote, setRepairNote] = useState(
    entry.repairNote || entry.content || ''
  );
  const [materialStr, setMaterialStr] = useState(
    formatMoneyInput(entry.materialCost ?? 0)
  );
  const [laborStr, setLaborStr] = useState(
    formatMoneyInput(entry.laborCost ?? (entry.maintenanceTotal && !entry.materialCost ? entry.maintenanceTotal : 0))
  );

  // Invoice fields
  const [paymentStatus, setPaymentStatus] = useState<RoomPaymentStatus>(
    entry.paymentStatus || rh?.paymentStatus || 'upcoming'
  );
  const [elecOldStr, setElecOldStr] = useState(String(rh?.elecOld ?? 0));
  const [elecNewStr, setElecNewStr] = useState(String(rh?.elecNew ?? 0));
  const [elecCostStr, setElecCostStr] = useState(formatMoneyInput(rh?.elecCost ?? 0));
  const [waterOldStr, setWaterOldStr] = useState(String(rh?.waterOld ?? 0));
  const [waterNewStr, setWaterNewStr] = useState(String(rh?.waterNew ?? 0));
  const [occupantsStr, setOccupantsStr] = useState(String(rh?.occupants ?? room?.occupants ?? 0));
  const [waterCostStr, setWaterCostStr] = useState(formatMoneyInput(rh?.waterCost ?? 0));
  const [rentPriceStr, setRentPriceStr] = useState(formatMoneyInput(rh?.rentPrice ?? 0));
  const [serviceFeeStr, setServiceFeeStr] = useState(formatMoneyInput(rh?.serviceFee ?? 0));
  const [parkingFeeStr, setParkingFeeStr] = useState(formatMoneyInput(rh?.parkingFee ?? 0));
  const [invoiceNote, setInvoiceNote] = useState(rh?.note || entry.note || '');

  // Contract / Residence fields
  const [content, setContent] = useState(entry.content || rh?.content || '');
  const [handler, setHandler] = useState(entry.handler || rh?.handler || '');
  const [contractEnd, setContractEnd] = useState(room?.contractEnd || '');
  const [resNote, setResNote] = useState(residenceNote || '');

  // Tenant fields
  const [tenantName, setTenantName] = useState(entry.tenantName || rh?.tenantName || '');
  const [tenantPhone, setTenantPhone] = useState(rh?.tenantPhone || '');
  const [depositStr, setDepositStr] = useState(formatMoneyInput(rh?.depositAmount ?? entry.totalAmount ?? 0));
  const [handoverNote, setHandoverNote] = useState(entry.handoverNote || rh?.handoverNote || '');

  const materialNum = parseMoneyInput(materialStr);
  const laborNum = parseMoneyInput(laborStr);
  const maintenanceTotal = materialNum + laborNum;

  const waterMode = rh?.waterMode || building?.waterMode || 'meter';
  const elecRate = building?.defaultElecPrice ?? 3800;
  const waterMeterRate = building?.defaultWaterPrice ?? 22000;
  const waterPersonRate = building?.waterPerPersonPrice ?? 100000;
  const waterRoomRate = building?.waterPerRoomPrice ?? 150000;

  const invoiceTotal = useMemo(() => {
    return (
      parseMoneyInput(rentPriceStr) +
      parseMoneyInput(elecCostStr) +
      parseMoneyInput(waterCostStr) +
      parseMoneyInput(serviceFeeStr) +
      parseMoneyInput(parkingFeeStr)
    );
  }, [rentPriceStr, elecCostStr, waterCostStr, serviceFeeStr, parkingFeeStr]);

  const recalcElecCost = (nextOld: string, nextNew: string) => {
    const used = Math.max(0, parseNum(nextNew) - parseNum(nextOld));
    setElecCostStr(formatMoneyInput(Math.round(used * elecRate)));
  };

  const recalcWaterCost = (nextOld: string, nextNew: string, nextOcc: string) => {
    if (waterMode === 'per_person') {
      setWaterCostStr(formatMoneyInput(Math.round(parseNum(nextOcc) * waterPersonRate)));
    } else if (waterMode === 'per_room') {
      setWaterCostStr(formatMoneyInput(waterRoomRate));
    } else {
      const used = Math.max(0, parseNum(nextNew) - parseNum(nextOld));
      setWaterCostStr(formatMoneyInput(Math.round(used * waterMeterRate)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setErrorMsg('');

    if (entry.type === 'maintenance' && !repairNote.trim()) {
      setErrorMsg('Vui lòng nhập ghi chú hỏng gì / nội dung sửa chữa.');
      return;
    }

    setSaving(true);
    try {
      let payload: HistoryEditSavePayload;
      if (entry.type === 'maintenance') {
        payload = {
          repairNote: repairNote.trim(),
          materialCost: materialNum,
          laborCost: laborNum,
          expenseMonthKey: monthKey,
        };
      } else if (entry.type === 'invoice') {
        payload = {
          monthKey,
          occurredAt,
          paymentStatus,
          elecOld: parseNum(elecOldStr),
          elecNew: parseNum(elecNewStr),
          elecCost: parseMoneyInput(elecCostStr),
          waterOld: parseNum(waterOldStr),
          waterNew: parseNum(waterNewStr),
          waterCost: parseMoneyInput(waterCostStr),
          occupants: Math.round(parseNum(occupantsStr)),
          rentPrice: parseMoneyInput(rentPriceStr),
          serviceFee: parseMoneyInput(serviceFeeStr),
          parkingFee: parseMoneyInput(parkingFeeStr),
          totalAmount: invoiceTotal,
          note: invoiceNote.trim(),
        };
      } else if (entry.type === 'contract_residence') {
        payload = {
          occurredAt,
          content: content.trim(),
          handler: handler.trim(),
          syncContractEnd: room ? contractEnd : undefined,
          syncResidenceNote: resNote.trim(),
        };
      } else {
        payload = {
          occurredAt,
          tenantName: tenantName.trim(),
          tenantPhone: tenantPhone.trim(),
          depositAmount: parseMoneyInput(depositStr),
          handoverNote: handoverNote.trim(),
          content: handoverNote.trim(),
        };
      }

      const res = await onSave(payload);
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể lưu thay đổi. Vui lòng thử lại.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chỉnh sửa ${meta.label}`}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#D9EFF1] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBg}`}>
              <HeaderIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                {canEdit ? `Chỉnh sửa ${meta.label}` : `Chi tiết ${meta.label}`}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {entry.roomCode === 'Toàn tòa' ? 'Toàn tòa' : `Phòng ${entry.roomCode}`} · {bldShort}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng modal"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
          {!canEdit && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
              Chế độ chỉ xem. Chỉ Admin hoặc Super Admin mới có quyền sửa/xóa bản ghi lịch sử.
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
              {errorMsg}
            </div>
          )}

          {entry.type === 'maintenance' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú hỏng gì *
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={repairNote}
                  onChange={(e) => setRepairNote(e.target.value)}
                  placeholder="Mô tả thực tế thiết bị hỏng và hạng mục đã sửa/thay..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tổng tiền vật tư (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={materialStr}
                    onChange={(e) => setMaterialStr(formatMoneyInput(e.target.value))}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tổng tiền công (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={laborStr}
                    onChange={(e) => setLaborStr(formatMoneyInput(e.target.value))}
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kỳ áp dụng (Tháng/Năm)
                </label>
                <input
                  type="month"
                  disabled={!canEdit}
                  value={monthKey}
                  onChange={(e) => {
                    if (e.target.value) setMonthKey(e.target.value);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                />
              </div>

              <div className="rounded-xl bg-[#F0FDFA] border border-[#B2E5E8] px-3.5 py-2.5 flex items-center justify-between gap-2 tabular-nums">
                <span className="text-xs font-semibold text-[#0B8A93]">
                  Tổng chi phí (Vật tư + Công)
                </span>
                <span className="text-base font-bold text-[#0F292E]">
                  {formatVND(maintenanceTotal)}
                </span>
              </div>
              {maintenanceTotal === 0 && (
                <p className="text-[11px] text-amber-700">
                  Khi tổng chi phí bằng 0 đ, khoản chi bảo trì liên kết sẽ tự động được gỡ khỏi lợi nhuận kỳ này.
                </p>
              )}
            </>
          )}

          {entry.type === 'invoice' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái thu
                  </label>
                  <select
                    disabled={!canEdit}
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as RoomPaymentStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  >
                    <option value="upcoming">Chưa thu</option>
                    <option value="paid">Đã thu</option>
                    <option value="debt">Còn nợ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kỳ hóa đơn
                  </label>
                  <input
                    type="month"
                    disabled={!canEdit}
                    value={monthKey}
                    onChange={(e) => {
                      if (e.target.value) setMonthKey(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Điện cũ
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!canEdit}
                    value={elecOldStr}
                    onChange={(e) => {
                      setElecOldStr(e.target.value);
                      recalcElecCost(e.target.value, elecNewStr);
                    }}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Điện mới
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!canEdit}
                    value={elecNewStr}
                    onChange={(e) => {
                      setElecNewStr(e.target.value);
                      recalcElecCost(elecOldStr, e.target.value);
                    }}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tiền điện
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={elecCostStr}
                    onChange={(e) => setElecCostStr(formatMoneyInput(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {waterMode === 'per_person' ? (
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Số người (khoán nước)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={!canEdit}
                      value={occupantsStr}
                      onChange={(e) => {
                        setOccupantsStr(e.target.value);
                        recalcWaterCost(waterOldStr, waterNewStr, e.target.value);
                      }}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Nước cũ
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canEdit}
                        value={waterOldStr}
                        onChange={(e) => {
                          setWaterOldStr(e.target.value);
                          recalcWaterCost(e.target.value, waterNewStr, occupantsStr);
                        }}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Nước mới
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canEdit}
                        value={waterNewStr}
                        onChange={(e) => {
                          setWaterNewStr(e.target.value);
                          recalcWaterCost(waterOldStr, e.target.value, occupantsStr);
                        }}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tiền nước
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={waterCostStr}
                    onChange={(e) => setWaterCostStr(formatMoneyInput(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tiền phòng
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={rentPriceStr}
                    onChange={(e) => setRentPriceStr(formatMoneyInput(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Sinh hoạt
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={serviceFeeStr}
                    onChange={(e) => setServiceFeeStr(formatMoneyInput(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Gửi xe
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={parkingFeeStr}
                    onChange={(e) => setParkingFeeStr(formatMoneyInput(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày ghi nhận
                  </label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={occurredAt}
                    onChange={(e) => setOccurredAt(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ghi chú hóa đơn
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={invoiceNote}
                    onChange={(e) => setInvoiceNote(e.target.value)}
                    placeholder="Ví dụ: Đã chuyển khoản VCB..."
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#F0FDFA] border border-[#B2E5E8] px-3.5 py-2.5 flex items-center justify-between gap-2 tabular-nums">
                <span className="text-xs font-semibold text-[#0B8A93]">Tổng cộng hóa đơn</span>
                <span className="text-base font-bold text-[#0F292E]">
                  {formatVND(invoiceTotal)}
                </span>
              </div>
            </>
          )}

          {entry.type === 'contract_residence' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày ghi nhận
                  </label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={occurredAt}
                    onChange={(e) => setOccurredAt(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hết hạn HĐ (đồng bộ phòng)
                  </label>
                  <input
                    type="date"
                    disabled={!canEdit || !room}
                    value={contractEnd}
                    onChange={(e) => setContractEnd(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nội dung lịch sử HĐ & tạm trú
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú hồ sơ tạm trú (đồng bộ cư dân)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={resNote}
                  onChange={(e) => setResNote(e.target.value)}
                  placeholder="Ghi chú hồ sơ tạm trú hiện tại..."
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Người xử lý
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={handler}
                  onChange={(e) => setHandler(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                />
              </div>
            </>
          )}

          {entry.type === 'tenant' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày ghi nhận
                  </label>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={occurredAt}
                    onChange={(e) => setOccurredAt(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tiền cọc (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!canEdit}
                    value={depositStr}
                    onChange={(e) => setDepositStr(formatMoneyInput(e.target.value))}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên khách thuê
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    disabled={!canEdit}
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú bàn giao / trả phòng
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-50"
                />
              </div>
            </>
          )}

          {/* Footer Buttons */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
            {canDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold"
              >
                {canEdit ? 'Hủy' : 'Đóng'}
              </button>
              {canEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
