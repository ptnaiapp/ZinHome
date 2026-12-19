import React, { useEffect, useState } from 'react';
import { Calculator, CheckCircle2, Loader2, Wrench, X } from 'lucide-react';
import { MaintenanceReport, formatVND } from '../types';

export interface MaintenanceCompletionPayload {
  reportId: string;
  repairNote: string;
  materialCost: number;
  laborCost: number;
  totalCost: number;
  expenseMonthKey: string;
}

interface MaintenanceCompletionModalProps {
  report: MaintenanceReport | null;
  buildingLabel?: string;
  onClose: () => void;
  onConfirm: (payload: MaintenanceCompletionPayload) => Promise<{ ok: boolean; error?: string }>;
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function parseDigits(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

function formatThousandInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN');
}

function formatMonthVi(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `${m[2]}/${m[1]}`;
}

export function MaintenanceCompletionModal({
  report,
  buildingLabel,
  onClose,
  onConfirm,
}: MaintenanceCompletionModalProps) {
  const [repairNote, setRepairNote] = useState('');
  const [materialInput, setMaterialInput] = useState('0');
  const [laborInput, setLaborInput] = useState('0');
  const [expenseMonthKey, setExpenseMonthKey] = useState(getCurrentMonthKey());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!report) return;
    setRepairNote(report.repairNote ?? report.adminNote ?? '');
    const mat = Math.max(0, Math.round(Number(report.materialCost ?? 0) || 0));
    const lab = Math.max(0, Math.round(Number(report.laborCost ?? 0) || 0));
    setMaterialInput(mat > 0 ? mat.toLocaleString('vi-VN') : '0');
    setLaborInput(lab > 0 ? lab.toLocaleString('vi-VN') : '0');

    const fallbackMonth = getCurrentMonthKey();
    const initialMonth =
      report.expenseMonthKey && /^\d{4}-\d{2}$/.test(report.expenseMonthKey)
        ? report.expenseMonthKey
        : fallbackMonth;
    setExpenseMonthKey(initialMonth);
    setErrorMsg(null);
  }, [report]);

  if (!report) return null;

  const materialCost = parseDigits(materialInput);
  const laborCost = parseDigits(laborInput);
  const totalCost = materialCost + laborCost;
  const isEditingCompleted = report.status === 'completed';
  const cleanBld =
    buildingLabel || report.buildingName.replace('Zin Home — ', '') || 'Zin Home';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!/^\d{4}-\d{2}$/.test(expenseMonthKey)) {
      setErrorMsg('Vui lòng chọn kỳ áp dụng (Tháng/Năm) hợp lệ.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await onConfirm({
        reportId: report.id,
        repairNote: repairNote.trim(),
        materialCost,
        laborCost,
        totalCost,
        expenseMonthKey,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể lưu nghiệm thu bảo trì.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="maintenance-completion-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg max-h-[92vh] sm:rounded-2xl rounded-t-2xl border border-[#D9EFF1] shadow-xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#D9EFF1] flex items-start justify-between gap-3 shrink-0 bg-[#F4FAFB]/70">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="maintenance-completion-title"
                className="text-base font-bold text-[#0F292E] truncate"
              >
                Nghiệm thu & Hạch toán bảo trì
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 truncate">
                P.{report.roomCode || '---'} · {cleanBld} — {report.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg border border-[#D9EFF1] bg-white hover:bg-slate-50 flex items-center justify-center text-slate-500 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-w-0"
        >
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Ghi chú hỏng gì */}
          <div className="space-y-1.5 min-w-0">
            <label className="block text-xs font-semibold text-[#0F292E]">
              Ghi chú hỏng gì
            </label>
            <textarea
              rows={3}
              value={repairNote}
              onChange={(e) => setRepairNote(e.target.value)}
              placeholder="Mô tả thực tế đã sửa chữa / thay thế (VD: Thay van xả bồn cầu, bơm gas máy lạnh...)"
              className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3] resize-none"
            />
            <p className="text-[11px] text-slate-500">
              Nội dung này sẽ hiển thị ngay trên mục Bảo trì của khách thuê và trên phiếu chi.
            </p>
          </div>

          {/* Material + Labor Costs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-semibold text-[#0F292E]">
                Tổng tiền vật tư (VNĐ)
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={materialInput}
                  onChange={(e) => setMaterialInput(formatThousandInput(e.target.value))}
                  onBlur={() => {
                    if (!materialInput.trim()) setMaterialInput('0');
                  }}
                  placeholder="0"
                  className="w-full min-h-[42px] pl-3 pr-9 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                  đ
                </span>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-semibold text-[#0F292E]">
                Tổng tiền công (VNĐ)
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={laborInput}
                  onChange={(e) => setLaborInput(formatThousandInput(e.target.value))}
                  onBlur={() => {
                    if (!laborInput.trim()) setLaborInput('0');
                  }}
                  placeholder="0"
                  className="w-full min-h-[42px] pl-3 pr-9 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                  đ
                </span>
              </div>
            </div>
          </div>

          {/* Period Month/Year */}
          <div className="space-y-1.5 min-w-0">
            <label className="block text-xs font-semibold text-[#0F292E]">
              Kỳ áp dụng (Tháng/Năm)
            </label>
            <input
              type="month"
              value={expenseMonthKey}
              onChange={(e) => setExpenseMonthKey(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>

          {/* Auto Total Summary */}
          <div className="rounded-xl bg-[#F0FDFA] border border-[#B2E5E8] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B8A93]">
                <Calculator className="w-4 h-4 shrink-0" />
                <span>Tổng chi phí = Vật tư + Công</span>
              </span>
              <span className="text-lg font-bold text-[#0F292E] tabular-nums">
                {formatVND(totalCost)}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {totalCost > 0
                ? `Tự động ${isEditingCompleted ? 'cập nhật' : 'ghi nhận'} vào sổ chi phí Sửa chữa / Bảo trì kỳ ${formatMonthVi(expenseMonthKey)} của tòa ${cleanBld} (không cộng trùng) và trừ trực tiếp vào lợi nhuận kỳ đó.`
                : 'Tổng chi phí = 0 đ: hệ thống sẽ không tạo khoản chi mới (khoản chi cũ liên kết nếu có sẽ được xóa).'}
            </p>
          </div>

          {/* Footer Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{isEditingCompleted ? 'Cập nhật nghiệm thu' : 'Lưu nghiệm thu'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
