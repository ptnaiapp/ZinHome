import React, { useMemo } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Minus,
  Percent,
  Plus,
  Scale,
  TrendingUp,
} from 'lucide-react';
import {
  Shareholder2PaybackSchedule,
  formatDateDdMmYy,
  formatVND,
} from '../types';
import {
  DEFAULT_SH2_FIRST_MONTHS,
  DEFAULT_SH2_NEXT_MONTHS,
  createDefaultShareholder2Schedule,
  getPaidInstallmentIndexes,
  getScheduleTotals,
  rebalancePendingPercents,
  recalculateScheduleInstallments,
  round2,
  syncShareholder2PayoutLedger,
} from '../lib/shareholder2Schedule';

interface Shareholder2ScheduleEditorProps {
  value: Shareholder2PaybackSchedule | undefined;
  onChange: (next: Shareholder2PaybackSchedule) => void;
  disabled?: boolean;
}

function formatGroupedNumber(num: number): string {
  const clean = Math.max(0, Math.round(Number(num) || 0));
  return clean === 0 ? '' : clean.toLocaleString('vi-VN');
}

function parseGroupedNumber(raw: string): number {
  const digits = String(raw || '').replace(/\D+/g, '');
  return digits ? Math.max(0, Math.round(Number(digits) || 0)) : 0;
}

export function Shareholder2ScheduleEditor({
  value,
  onChange,
  disabled = false,
}: Shareholder2ScheduleEditorProps) {
  const schedule = useMemo(
    () => value ?? createDefaultShareholder2Schedule(),
    [value]
  );

  const paidIndexes = useMemo(() => getPaidInstallmentIndexes(schedule), [schedule]);
  const totals = useMemo(() => getScheduleTotals(schedule), [schedule]);
  const isBalanced = Math.abs(totals.totalPercent - 100) < 0.01;
  const maxPaidIndex = useMemo(() => {
    let max = 0;
    paidIndexes.forEach((idx) => {
      if (idx > max) max = idx;
    });
    return max;
  }, [paidIndexes]);

  // Compute uniform pending % for Row 3 quick input
  const pendingInstallments = useMemo(
    () => schedule.installments.filter((inst) => !paidIndexes.has(inst.index)),
    [schedule.installments, paidIndexes]
  );
  const uniformPendingPercent = useMemo(() => {
    if (pendingInstallments.length === 0) return '';
    const first = pendingInstallments[0].percent;
    const allSame = pendingInstallments.every((inst) => Math.abs(inst.percent - first) < 0.01);
    return allSame ? String(first) : '';
  }, [pendingInstallments]);

  const commit = (
    patch: Partial<Shareholder2PaybackSchedule>,
    rawInstallments?: Array<{ index?: number; months: number; percent: number }>
  ) => {
    const nextCapital =
      patch.totalCapital !== undefined ? Math.max(0, Math.round(patch.totalCapital)) : schedule.totalCapital;
    const nextInterestPct =
      patch.monthlyInterestPct !== undefined
        ? Math.max(0, round2(patch.monthlyInterestPct))
        : schedule.monthlyInterestPct;
    const nextStartDate = patch.startDate ?? schedule.startDate;
    const nextOnRemaining =
      patch.interestOnRemainingPrincipal !== undefined
        ? Boolean(patch.interestOnRemainingPrincipal)
        : schedule.interestOnRemainingPrincipal;

    const sourceList = rawInstallments ?? schedule.installments;
    const recalculated = recalculateScheduleInstallments(sourceList, nextStartDate, nextCapital);

    // Keep paid installment amounts/dates/months/percents locked verbatim
    const mergedInstallments = recalculated.map((inst) => {
      const paidRec = schedule.payoutLedger.find(
        (r) => r.kind === 'principal' && r.status === 'paid' && r.installmentIndex === inst.index
      );
      if (!paidRec) return inst;
      return {
        ...inst,
        months: paidRec.months ?? inst.months,
        percent: paidRec.percent ?? inst.percent,
        expectedDate: paidRec.dueDate || inst.expectedDate,
        principalAmount: paidRec.amount,
      };
    });

    const nextBase: Shareholder2PaybackSchedule = {
      totalCapital: nextCapital,
      monthlyInterestPct: nextInterestPct,
      startDate: nextStartDate,
      installmentCount: mergedInstallments.length,
      interestOnRemainingPrincipal: nextOnRemaining,
      installments: mergedInstallments,
      payoutLedger: [],
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    onChange({
      ...nextBase,
      payoutLedger: syncShareholder2PayoutLedger(nextBase, schedule.payoutLedger),
    });
  };

  const handleAdjustCount = (delta: number) => {
    if (disabled) return;
    const minAllowed = Math.max(1, maxPaidIndex);
    const nextCount = Math.max(minAllowed, Math.min(12, schedule.installmentCount + delta));
    if (nextCount === schedule.installmentCount) return;

    const nextRaw = schedule.installments.slice(0, nextCount).map((inst) => ({
      index: inst.index,
      months: inst.months,
      percent: inst.percent,
    }));

    while (nextRaw.length < nextCount) {
      const idx = nextRaw.length;
      nextRaw.push({
        index: idx + 1,
        months: idx === 0 ? DEFAULT_SH2_FIRST_MONTHS : DEFAULT_SH2_NEXT_MONTHS,
        percent: 0,
      });
    }

    const rebalanced = rebalancePendingPercents(
      recalculateScheduleInstallments(nextRaw, schedule.startDate, schedule.totalCapital),
      paidIndexes
    );
    commit({ installmentCount: nextCount }, rebalanced);
  };

  const handleApplyUniformPendingPercent = (raw: string) => {
    if (disabled || pendingInstallments.length === 0) return;
    const normalized = raw.replace(',', '.');
    const num = Number(normalized);
    const safePct = Number.isFinite(num) ? Math.max(0, Math.min(100, round2(num))) : 0;
    const nextList = schedule.installments.map((inst) =>
      paidIndexes.has(inst.index) ? inst : { ...inst, percent: safePct }
    );
    commit({}, nextList);
  };

  const handleUpdateInstallmentMonths = (index: number, raw: string) => {
    if (disabled || paidIndexes.has(index)) return;
    const parsed = Math.max(1, Math.min(120, Math.round(Number(raw) || 1)));
    const nextList = schedule.installments.map((inst) =>
      inst.index === index ? { ...inst, months: parsed } : inst
    );
    commit({}, nextList);
  };

  const handleUpdateInstallmentPercent = (index: number, raw: string) => {
    if (disabled || paidIndexes.has(index)) return;
    const normalized = raw.replace(',', '.');
    const num = Number(normalized);
    const safePct = Number.isFinite(num) ? Math.max(0, Math.min(100, round2(num))) : 0;
    const nextList = schedule.installments.map((inst) =>
      inst.index === index ? { ...inst, percent: safePct } : inst
    );
    commit({}, nextList);
  };

  const handleEqualize100 = () => {
    if (disabled) return;
    const rebalanced = rebalancePendingPercents(schedule.installments, paidIndexes);
    commit({}, rebalanced);
  };

  return (
    <div className="rounded-2xl border border-[#B2E5E8] bg-gradient-to-br from-[#F4FAFB] via-white to-[#FFFBEB]/40 p-3 sm:p-4 space-y-3 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#0FA9B3]/12 text-[#0FA9B3] flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-bold text-[#0F292E] truncate">
              Lộ trình hoàn vốn (Cổ đông 1)
            </h4>
            <p className="text-[10.5px] text-slate-500 truncate">
              Đồng bộ tự động vào sổ chi trả khi lưu tài khoản
            </p>
          </div>
        </div>
        {totals.paidCount > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold tabular-nums shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            Đã trả {totals.paidCount}/{schedule.installmentCount} đợt
          </span>
        )}
      </div>

      {/* Dòng 1: Tổng số vốn | % Lãi/tháng */}
      <div className="grid grid-cols-2 gap-3 min-w-0">
        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
            Tổng số vốn (VNĐ)
          </label>
          <input
            type="text"
            inputMode="numeric"
            disabled={disabled}
            value={formatGroupedNumber(schedule.totalCapital)}
            placeholder="500.000.000"
            onChange={(e) => commit({ totalCapital: parseGroupedNumber(e.target.value) })}
            className="w-full min-w-0 h-9 px-2.5 sm:px-3 rounded-xl border border-[#B2E5E8] bg-white text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] disabled:bg-slate-100"
          />
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1 mb-1 min-w-0">
            <label className="block text-[11px] font-semibold text-slate-700 truncate">
              % Lãi/tháng
            </label>
            <span className="text-[10px] font-bold text-[#0B8A93] tabular-nums truncate shrink-0">
              {totals.estimatedMonthlyInterest > 0
                ? `≈ ${formatVND(totals.estimatedMonthlyInterest)}`
                : '0 ₫'}
            </span>
          </div>
          <div className="relative">
            <input
              type="number"
              min={0}
              max={100}
              step={0.05}
              disabled={disabled}
              value={schedule.monthlyInterestPct || ''}
              placeholder="1.5"
              onChange={(e) => {
                const v = Number(e.target.value);
                commit({ monthlyInterestPct: Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0 });
              }}
              className="w-full min-w-0 h-9 pl-2.5 sm:pl-3 pr-7 rounded-xl border border-[#B2E5E8] bg-white text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] disabled:bg-slate-100"
            />
            <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Dòng 2: Ngày bắt đầu | Số kỳ (- / +) */}
      <div className="grid grid-cols-2 gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1 mb-1 min-w-0">
            <label className="block text-[11px] font-semibold text-slate-700 truncate">
              Ngày bắt đầu
            </label>
            {schedule.startDate && (
              <span className="text-[10px] font-bold text-[#0B8A93] bg-[#E6F7F8] px-1.5 py-0.5 rounded tabular-nums shrink-0">
                {formatDateDdMmYy(schedule.startDate)}
              </span>
            )}
          </div>
          <input
            type="date"
            disabled={disabled}
            value={schedule.startDate}
            onChange={(e) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                commit({ startDate: e.target.value });
              }
            }}
            className="w-full min-w-0 h-9 px-2 sm:px-2.5 rounded-xl border border-[#B2E5E8] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] disabled:bg-slate-100"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
            Số kỳ
          </label>
          <div className="h-9 rounded-xl border border-[#B2E5E8] bg-white flex items-center justify-between px-1">
            <button
              type="button"
              disabled={disabled || schedule.installmentCount <= Math.max(1, maxPaidIndex)}
              onClick={() => handleAdjustCount(-1)}
              aria-label="Giảm số kỳ"
              className="w-7 h-7 rounded-lg bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] flex items-center justify-center disabled:opacity-35 transition-colors shrink-0"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs sm:text-sm font-bold text-[#0F292E] tabular-nums">
              {schedule.installmentCount} kỳ
            </span>
            <button
              type="button"
              disabled={disabled || schedule.installmentCount >= 12}
              onClick={() => handleAdjustCount(1)}
              aria-label="Tăng số kỳ"
              className="w-7 h-7 rounded-lg bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] flex items-center justify-center disabled:opacity-35 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Dòng 3: % Hoàn vốn (mặc định chia đều theo số kỳ) */}
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1 min-w-0">
          <label className="block text-[11px] font-semibold text-slate-700 truncate">
            % Hoàn vốn mỗi kỳ
          </label>
          {!disabled && pendingInstallments.length > 0 && (
            <button
              type="button"
              onClick={handleEqualize100}
              className="text-[10.5px] font-semibold text-[#0B8A93] hover:underline shrink-0"
            >
              Chia đều {Math.round((100 / Math.max(1, schedule.installmentCount)) * 100) / 100}%
            </button>
          )}
        </div>
        <div className="relative">
          <input
            type="number"
            min={0}
            max={100}
            step={0.01}
            disabled={disabled || pendingInstallments.length === 0}
            value={uniformPendingPercent}
            placeholder={
              pendingInstallments.length === 0
                ? 'Đã khóa (đã chi trả hết)'
                : `Tùy chỉnh theo từng đợt (mặc định ${round2(100 / Math.max(1, schedule.installmentCount))}%)`
            }
            onChange={(e) => handleApplyUniformPendingPercent(e.target.value)}
            className="w-full min-w-0 h-9 pl-3 pr-8 rounded-xl border border-[#B2E5E8] bg-white text-xs sm:text-sm font-bold text-[#0B8A93] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] disabled:bg-slate-100"
          />
          <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Công tắc: Tính lãi trên gốc còn lại (mặc định tắt) */}
      <div
        onClick={() => {
          if (!disabled) {
            commit({ interestOnRemainingPrincipal: !schedule.interestOnRemainingPrincipal });
          }
        }}
        className={`flex items-center justify-between gap-3 rounded-xl border border-[#D9EFF1] bg-white px-3 py-2 min-w-0 ${
          disabled ? 'opacity-65' : 'cursor-pointer hover:border-[#0FA9B3]/60'
        }`}
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#0F292E] truncate">
            Tính lãi trên gốc còn lại
          </p>
          <p className="text-[10.5px] text-slate-500 leading-snug">
            {schedule.interestOnRemainingPrincipal
              ? 'Bật: tiền lãi giảm dần sau mỗi đợt hoàn vốn.'
              : 'Tắt (mặc định): tính lãi cố định trên tổng số vốn ban đầu.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={schedule.interestOnRemainingPrincipal}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            commit({ interestOnRemainingPrincipal: !schedule.interestOnRemainingPrincipal });
          }}
          className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] focus:ring-offset-1 ${
            schedule.interestOnRemainingPrincipal ? 'bg-[#0FA9B3]' : 'bg-slate-200'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform ${
              schedule.interestOnRemainingPrincipal ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Lộ trình từng đợt dạng hàng dọc (tự sinh đúng bằng Số kỳ, không cuộn ngang) */}
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#0F292E] flex items-center gap-1">
            <CalendarDays className="w-3.5 h-3.5 text-[#0FA9B3]" />
            Lộ trình từng đợt ({schedule.installments.length} đợt)
          </span>
        </div>

        <div className="space-y-1.5 min-w-0">
          {schedule.installments.map((inst) => {
            const isPaid = paidIndexes.has(inst.index);
            return (
              <div
                key={inst.index}
                className={`rounded-xl border px-2.5 py-2 transition-colors min-w-0 ${
                  isPaid
                    ? 'bg-emerald-50/55 border-emerald-200'
                    : 'bg-white border-[#D9EFF1] hover:border-[#0FA9B3]/60'
                }`}
              >
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 min-w-0">
                  {/* Đợt X + Số tháng + % hoàn vốn */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                        isPaid
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-[#E6F7F8] text-[#0B8A93]'
                      }`}
                    >
                      {isPaid && <CheckCircle2 className="w-3 h-3" />}
                      Đợt {inst.index}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={120}
                        disabled={disabled || isPaid}
                        value={inst.months}
                        aria-label={`Số tháng đợt ${inst.index}`}
                        onChange={(e) => handleUpdateInstallmentMonths(inst.index, e.target.value)}
                        className="w-12 h-7 px-1 rounded-lg border border-[#D9EFF1] bg-[#F8FCFC] text-xs font-bold text-[#0F292E] tabular-nums text-center focus:outline-none focus:border-[#0FA9B3] focus:bg-white disabled:opacity-65"
                      />
                      <span className="text-[10.5px] text-slate-500">th</span>
                    </div>

                    <div className="relative flex items-center shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        disabled={disabled || isPaid}
                        value={inst.percent}
                        aria-label={`% hoàn vốn đợt ${inst.index}`}
                        onChange={(e) => handleUpdateInstallmentPercent(inst.index, e.target.value)}
                        className="w-14 h-7 pl-1.5 pr-4 rounded-lg border border-[#D9EFF1] bg-[#F8FCFC] text-xs font-bold text-[#0B8A93] tabular-nums text-center focus:outline-none focus:border-[#0FA9B3] focus:bg-white disabled:opacity-65"
                      />
                      <span className="text-[10px] font-semibold text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none">
                        %
                      </span>
                    </div>
                  </div>

                  {/* Ngày dự kiến + Số tiền + Trạng thái */}
                  <div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0 tabular-nums">
                    <span className="text-[11px] font-bold text-[#0F292E]">
                      {formatVND(inst.principalAmount)}
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#92400E] bg-[#FEF3C7]/80 border border-[#F59E0B]/30 px-1.5 py-0.5 rounded-md">
                      {formatDateDdMmYy(inst.expectedDate)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold whitespace-nowrap ${
                        isPaid ? 'text-emerald-700' : 'text-[#B45309]'
                      }`}
                    >
                      {isPaid ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          Đã chi trả
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          Chờ chi trả
                        </>
                      )}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Summary bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] tabular-nums min-w-0 ${
          isBalanced
            ? 'bg-[#E6F7F8]/75 border-[#B2E5E8] text-[#0F292E]'
            : 'bg-[#FEF3C7]/80 border-[#F59E0B]/50 text-[#92400E]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold min-w-0">
          <span>
            Tổng thời gian: <strong className="text-[#0B8A93]">{totals.totalMonths} tháng</strong>
          </span>
          <span className="opacity-45">·</span>
          <span>
            Tổng hoàn vốn:{' '}
            <strong className={isBalanced ? 'text-emerald-700' : 'text-[#B45309]'}>
              {totals.totalPercent.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%
            </strong>
          </span>
        </div>

        {!isBalanced && !disabled && (
          <button
            type="button"
            onClick={handleEqualize100}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#F59E0B]/60 hover:bg-amber-50 text-[#B45309] text-[10.5px] font-bold whitespace-nowrap shrink-0 transition-colors"
          >
            <Scale className="w-3 h-3" />
            Chia đều 100%
          </button>
        )}
      </div>
    </div>
  );
}
