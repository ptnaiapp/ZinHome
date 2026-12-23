import React, { useEffect } from 'react';
import { CalendarClock, CheckCircle2, Clock, History, RotateCcw, X } from 'lucide-react';
import { formatVND } from '../types';
import { BuildingPeriodHistoryRow, formatPeriodTMMYYYY } from '../lib/utilityHistory';

interface UtilityHistoryModalProps {
  open: boolean;
  buildingName: string;
  activeMonth: string;
  currentMonth: string;
  rows: BuildingPeriodHistoryRow[];
  onClose: () => void;
  onSelectMonth: (monthKey: string) => void;
}

export function UtilityHistoryModal({
  open,
  buildingName,
  activeMonth,
  currentMonth,
  rows,
  onClose,
  onSelectMonth,
}: UtilityHistoryModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isViewingPastOrOther = activeMonth !== currentMonth;

  return (
    <div
      className="fixed inset-0 z-[115] bg-[#0F292E]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="utility-history-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-xl max-w-full rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-[#E6F2F3] bg-[#F4FAFB] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="utility-history-modal-title"
                className="text-base font-bold text-[#0F292E] leading-tight truncate"
              >
                Lịch sử chốt điện nước theo kỳ
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {buildingName} · {rows.length} kỳ (mới nhất trước)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lịch sử chốt điện nước"
            className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-white flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
          {isViewingPastOrOther && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 text-xs text-amber-900 min-w-0">
                <CalendarClock className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>
                  Đang xem kỳ <strong>{formatPeriodTMMYYYY(activeMonth)}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectMonth(currentMonth);
                  onClose();
                }}
                className="min-h-[32px] px-3 py-1 rounded-lg bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Kỳ hiện tại ({formatPeriodTMMYYYY(currentMonth)})</span>
              </button>
            </div>
          )}

          {rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Chưa có dữ liệu chốt điện nước từ T01/2027 cho tòa nhà này.
            </div>
          ) : (
            <div className="space-y-2 min-w-0">
              {rows.map((row) => {
                const isActive = row.monthKey === activeMonth;
                const isCurrent = row.monthKey === currentMonth;
                return (
                  <div
                    key={row.monthKey}
                    className={`rounded-xl border px-3 py-2.5 sm:px-3.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors min-w-0 ${
                      isActive
                        ? 'bg-[#E6F7F8]/60 border-[#0FA9B3]'
                        : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB]/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-[#0F292E] tabular-nums whitespace-nowrap">
                          {row.label}
                        </span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#0FA9B3] text-white text-[10px] font-bold whitespace-nowrap">
                            Đang xem
                          </span>
                        )}
                        {isCurrent && !isActive && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap">
                            Hiện tại
                          </span>
                        )}
                        {row.hasRecordedDocs ? (
                          row.isFullyPaid ? (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Đã thu đủ</span>
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>Còn chưa thu ({row.unpaidCount})</span>
                            </span>
                          )
                        ) : (
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold whitespace-nowrap">
                            Chưa chốt
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                        <span>
                          Đã chốt:{' '}
                          <strong className="text-[#0F292E]">
                            {row.closedCount}/{row.totalRooms} phòng
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span>
                          Tổng:{' '}
                          <strong className="text-[#0B8A93]">
                            {formatVND(row.totalExpected)}
                          </strong>
                        </span>
                        {row.hasRecordedDocs && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span>
                              Thực thu:{' '}
                              <strong className="text-emerald-700">
                                {formatVND(row.totalCollected)}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectMonth(row.monthKey);
                        onClose();
                      }}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                        isActive
                          ? 'bg-white border border-[#0FA9B3] text-[#0B8A93] hover:bg-[#E6F7F8]'
                          : 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white'
                      }`}
                    >
                      {isActive ? 'Đang mở' : 'Xem kỳ này'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
