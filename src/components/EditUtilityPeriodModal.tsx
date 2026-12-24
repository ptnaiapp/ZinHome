import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Droplets,
  Edit3,
  Loader2,
  Save,
  X,
  Zap,
} from 'lucide-react';
import { RoomPaymentStatus, formatVND } from '../types';
import { formatDateDDMMYY } from '../lib/dateFormat';
import { BuildingRoomPeriodHistoryRow } from '../lib/utilityHistory';

function toIsoDateInput(raw?: string): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const trimmed = raw.trim();
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoPrefix) return isoPrefix[1];
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return new Date().toISOString().slice(0, 10);
}

interface EditUtilityPeriodModalProps {
  row: BuildingRoomPeriodHistoryRow | null;
  onClose: () => void;
  onSave: (payload: {
    roomId: string;
    monthKey: string;
    elecOld: number;
    elecNew: number;
    waterOld: number;
    waterNew: number;
    totalAmount: number;
    paymentStatus: RoomPaymentStatus;
    recordedAt: string;
    note: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function EditUtilityPeriodModal({
  row,
  onClose,
  onSave,
}: EditUtilityPeriodModalProps) {
  const [elecOld, setElecOld] = useState('0');
  const [elecNew, setElecNew] = useState('0');
  const [waterOld, setWaterOld] = useState('0');
  const [waterNew, setWaterNew] = useState('0');
  const [totalAmount, setTotalAmount] = useState('0');
  const [paymentStatus, setPaymentStatus] = useState<RoomPaymentStatus>('upcoming');
  const [recordedAt, setRecordedAt] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!row) return;
    setElecOld(String(Math.max(0, Number(row.elecOld) || 0)));
    setElecNew(String(Math.max(0, Number(row.elecNew) || 0)));
    setWaterOld(String(Math.max(0, Number(row.waterOld) || 0)));
    setWaterNew(String(Math.max(0, Number(row.waterNew) || 0)));
    setTotalAmount(String(Math.max(0, Math.round(Number(row.totalAmount) || 0))));
    setPaymentStatus(row.paymentStatus || 'upcoming');
    setRecordedAt(toIsoDateInput(row.recordedAt));
    setNote(row.note || '');
    setSaving(false);
    setErrorMsg('');
  }, [row]);

  useEffect(() => {
    if (!row) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [row, saving, onClose]);

  if (!row) return null;

  const parsedElecOld = Number(elecOld);
  const parsedElecNew = Number(elecNew);
  const parsedWaterOld = Number(waterOld);
  const parsedWaterNew = Number(waterNew);
  const parsedTotal = Number(totalAmount);

  const elecInvalid =
    Number.isNaN(parsedElecOld) ||
    Number.isNaN(parsedElecNew) ||
    parsedElecOld < 0 ||
    parsedElecNew < 0 ||
    parsedElecNew < parsedElecOld;
  const waterMeterMode = row.waterBillingMode === 'meter';
  const waterInvalid =
    Number.isNaN(parsedWaterOld) ||
    Number.isNaN(parsedWaterNew) ||
    parsedWaterOld < 0 ||
    parsedWaterNew < 0 ||
    (waterMeterMode && parsedWaterNew < parsedWaterOld);
  const totalInvalid = Number.isNaN(parsedTotal) || parsedTotal < 0;

  const elecUsed = Math.max(0, (Number.isFinite(parsedElecNew) ? parsedElecNew : 0) - (Number.isFinite(parsedElecOld) ? parsedElecOld : 0));
  const waterUsed = Math.max(0, (Number.isFinite(parsedWaterNew) ? parsedWaterNew : 0) - (Number.isFinite(parsedWaterOld) ? parsedWaterOld : 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (elecInvalid) {
      setErrorMsg('Chỉ số điện mới phải lớn hơn hoặc bằng điện cũ và không âm.');
      return;
    }
    if (waterInvalid) {
      setErrorMsg('Chỉ số nước mới phải lớn hơn hoặc bằng nước cũ và không âm.');
      return;
    }
    if (totalInvalid) {
      setErrorMsg('Tổng tiền không hợp lệ.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await onSave({
        roomId: row.roomId,
        monthKey: row.monthKey,
        elecOld: Math.round(parsedElecOld),
        elecNew: Math.round(parsedElecNew),
        waterOld: Math.round(parsedWaterOld),
        waterNew: Math.round(parsedWaterNew),
        totalAmount: Math.round(parsedTotal),
        paymentStatus,
        recordedAt: recordedAt || toIsoDateInput(''),
        note: note.trim(),
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể lưu thay đổi.');
        setSaving(false);
        return;
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu thay đổi.');
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-[#0F292E]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
      onClick={() => {
        if (!saving) onClose();
      }}
      role="presentation"
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-utility-period-title"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg max-w-full rounded-t-2xl sm:rounded-2xl border border-[#B2E5E8] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E6F2F3] bg-[#F4FAFB] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="edit-utility-period-title"
                className="text-base font-bold text-[#0F292E] leading-tight truncate"
              >
                Sửa lịch sử chốt điện nước
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                {row.buildingName} · P.{row.roomCode} · Kỳ {row.label}
                {row.tenantName ? ` · ${row.tenantName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Đóng hộp chỉnh sửa"
            className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-white flex items-center justify-center shrink-0 transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
          {/* Electricity */}
          <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F292E] inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Chỉ số điện (kWh)</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                  elecInvalid
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8]'
                }`}
              >
                {elecInvalid ? 'Chưa hợp lệ' : `Tiêu thụ: +${elecUsed} kWh`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Điện cũ
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={elecOld}
                  onChange={(e) => setElecOld(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Điện mới
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={elecNew}
                  onChange={(e) => setElecNew(e.target.value)}
                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none ${
                    elecInvalid
                      ? 'border-rose-400 focus:border-rose-500'
                      : 'border-[#D9EFF1] focus:border-[#0FA9B3]'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Water */}
          <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#0F292E] inline-flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-[#0FA9B3]" />
                <span>Chỉ số nước</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                  waterInvalid
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8]'
                }`}
              >
                {waterMeterMode
                  ? waterInvalid
                    ? 'Chưa hợp lệ'
                    : `Tiêu thụ: +${waterUsed} m³`
                  : row.waterBillingMode === 'per_person'
                    ? 'Tính theo người'
                    : 'Khoán theo phòng'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nước cũ
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={waterOld}
                  onChange={(e) => setWaterOld(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nước mới
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={waterNew}
                  onChange={(e) => setWaterNew(e.target.value)}
                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none ${
                    waterInvalid
                      ? 'border-rose-400 focus:border-rose-500'
                      : 'border-[#D9EFF1] focus:border-[#0FA9B3]'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Total, Payment Status & Recorded Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="edit-util-total"
                  className="text-xs font-semibold text-slate-700"
                >
                  Tổng tiền (₫)
                </label>
                <span className="text-[11px] font-bold text-[#0B8A93] tabular-nums">
                  {Number.isFinite(parsedTotal) && parsedTotal >= 0
                    ? formatVND(Math.round(parsedTotal))
                    : '—'}
                </span>
              </div>
              <input
                id="edit-util-total"
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-util-status"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Trạng thái thu
              </label>
              <select
                id="edit-util-status"
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as RoomPaymentStatus)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              >
                <option value="paid">Đã thu</option>
                <option value="upcoming">Chưa thu</option>
                <option value="debt">Còn nợ</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="edit-util-date"
                  className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#0FA9B3]" />
                  <span>Ngày chốt</span>
                </label>
                <span className="px-1.5 py-0.5 rounded bg-[#E6F7F8] text-[#0B8A93] text-[10.5px] font-bold tabular-nums">
                  {formatDateDDMMYY(recordedAt)}
                </span>
              </div>
              <input
                id="edit-util-date"
                type="date"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-util-note"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Ghi chú (tùy chọn)
              </label>
              <input
                id="edit-util-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Chỉnh lại chỉ số..."
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E6F2F3] bg-[#F4FAFB] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition-colors disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving || elecInvalid || waterInvalid || totalInvalid}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Lưu thay đổi</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
