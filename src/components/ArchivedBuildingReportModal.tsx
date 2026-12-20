import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Building2,
  Calendar,
  FileText,
  History,
  Loader2,
  MapPin,
  Receipt,
  TrendingDown,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  Building,
  calculateShareholderPercentage,
  formatVND,
  getEffectiveBuildingDistrict,
  getShareholderReportEntries,
  sumShareholderCashflowEntries,
} from '../types';
import { useStore } from '../context/StoreContext';
import {
  computeBuildingMonthlyRevenueShared,
  getBuildingLedgerMaintenanceTotalShared,
  getExpenseMonthKeyShared,
} from '../lib/buildingArchive';

function formatDateVn(iso?: string): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatMonthVn(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `T${m[2]}/${m[1]}`;
}

function formatSignedPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const rounded = Math.round(val * 100) / 100;
  return `${rounded > 0 ? '+' : ''}${rounded.toLocaleString('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}%`;
}

interface ArchivedBuildingReportModalProps {
  building: Building;
  onClose: () => void;
  onOpenBuildingProfile?: (building: Building) => void;
}

type DetailViewTab = 'summary' | 'monthly' | 'history' | 'maintenance';

export function ArchivedBuildingReportModal({
  building,
  onClose,
  onOpenBuildingProfile,
}: ArchivedBuildingReportModalProps) {
  const {
    archivedDetailsByBuildingId,
    loadingArchivedBuildingId,
    loadArchivedBuildingDetails,
    activeAccount,
    isSuperAdmin,
  } = useStore();

  const [tab, setTab] = useState<DetailViewTab>('summary');
  const details = archivedDetailsByBuildingId[building.id];
  const isLoading = loadingArchivedBuildingId === building.id && !details;
  const summary = building.archivedSummary;

  useEffect(() => {
    void loadArchivedBuildingDetails(building.id);
  }, [building.id, loadArchivedBuildingDetails]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const shortName = building.name.replace('Zin Home — ', '');
  const district = getEffectiveBuildingDistrict(building);

  const monthlyRows = useMemo(() => {
    if (details) {
      const bId = building.id;
      const bRooms = details.rooms;
      const bInvoices = details.invoices;
      const bReports = details.shareholderReports;
      const bMaint = details.expenses.filter((e) => e.category === 'maintenance');

      const keys = new Set<string>();
      for (const r of bReports) if (/^\d{4}-\d{2}$/.test(r.monthKey)) keys.add(r.monthKey);
      for (const inv of bInvoices) if (/^\d{4}-\d{2}$/.test(inv.monthKey)) keys.add(inv.monthKey);
      for (const exp of bMaint) {
        const mk = getExpenseMonthKeyShared(exp);
        if (/^\d{4}-\d{2}$/.test(mk)) keys.add(mk);
      }
      const reportByMonth = new Map(bReports.map((r) => [r.monthKey, r]));
      return Array.from(keys)
        .sort()
        .map((monthKey) => {
          const rep = reportByMonth.get(monthKey);
          const baseRev = computeBuildingMonthlyRevenueShared(
            building,
            bRooms,
            bInvoices,
            monthKey,
            false
          ).totalRevenue;
          const repSum = sumShareholderCashflowEntries(getShareholderReportEntries(rep));
          const repMaint = Math.max(0, Number(repSum.expenseByCategory.maintenance) || 0);
          const ledgerMaint = getBuildingLedgerMaintenanceTotalShared(bMaint, bId, monthKey);
          const revenue = baseRev + repSum.totalIncome;
          const expenses = repSum.totalExpense + Math.max(0, ledgerMaint - repMaint);
          return {
            monthKey,
            revenue,
            expenses,
            profit: revenue - expenses,
          };
        })
        .filter((row) => row.revenue > 0 || row.expenses > 0)
        .reverse();
    }
    return [...(summary?.monthlyBreakdown || [])].reverse();
  }, [details, building, summary?.monthlyBreakdown]);

  const totalCapital = summary?.totalCapital ?? Math.max(0, Number(building.totalCapital) || 0);
  const masterDeposit =
    summary?.masterDeposit ?? Math.max(0, Number(building.masterDeposit) || 0);
  const totalRevenue =
    summary?.totalRevenue ?? monthlyRows.reduce((s, r) => s + r.revenue, 0);
  const totalExpenses =
    summary?.totalExpenses ?? monthlyRows.reduce((s, r) => s + r.expenses, 0);
  const cumulativeProfit = summary?.cumulativeProfit ?? totalRevenue - totalExpenses;
  const roiPercent =
    summary?.roiPercent ??
    (totalCapital > 0 ? Math.round((cumulativeProfit / totalCapital) * 10000) / 100 : null);
  const isLoss = cumulativeProfit < 0;

  const shareholderRows = useMemo(() => {
    const raw =
      summary?.shareholders && summary.shareholders.length > 0
        ? summary.shareholders
        : (building.shareholders || []).map((sh) => {
            const contributedAmount = Math.max(0, Number(sh.contributedAmount) || 0);
            const percentage =
              totalCapital > 0
                ? calculateShareholderPercentage(contributedAmount, totalCapital)
                : Number(sh.percentage) || 0;
            const shareProfit = Math.round(cumulativeProfit * (percentage / 100));
            return {
              userId: sh.userId,
              fullName: sh.fullName || sh.username || 'Cổ đông',
              percentage,
              contributedAmount,
              shareProfit,
              roiPercent:
                contributedAmount > 0
                  ? Math.round((shareProfit / contributedAmount) * 10000) / 100
                  : null,
              estimatedDepositReturn: Math.round(masterDeposit * (percentage / 100)),
            };
          });
    // Non-superadmin shareholders only see their own row
    if (!isSuperAdmin) {
      const own = raw.filter((s) => s.userId === activeAccount.id);
      if (own.length > 0) return own;
    }
    return raw;
  }, [
    summary?.shareholders,
    building.shareholders,
    totalCapital,
    cumulativeProfit,
    masterDeposit,
    isSuperAdmin,
    activeAccount.id,
  ]);

  const sortedHistories = useMemo(() => {
    if (!details) return [];
    return [...details.roomHistories].sort((a, b) =>
      (b.occurredAt || b.createdAt || '').localeCompare(a.occurredAt || a.createdAt || '')
    );
  }, [details]);

  const maintenanceList = useMemo(() => {
    if (!details) return [];
    return [...details.maintenanceReports].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [details]);

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#0F292E]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-3xl max-w-full rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8F4F5] flex items-start justify-between gap-3 bg-gradient-to-r from-amber-50/70 via-white to-[#F4FAFB] shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 text-[#F59E0B] flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-base sm:text-lg font-bold text-[#0F292E] leading-snug break-words">
                  {shortName}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap">
                  Đã lưu trữ
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {district && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {district}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3 h-3 text-[#F59E0B] shrink-0" />
                  {formatDateVn(summary?.startDate || building.leaseStart)} →{' '}
                  {formatDateVn(summary?.endDate || building.leaseEnd)}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-4 sm:px-5 py-2 border-b border-[#E8F4F5] bg-[#F9FCFD] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {(
            [
              { id: 'summary', label: 'Tổng kết', icon: Building2 },
              {
                id: 'monthly',
                label: `Theo tháng (${monthlyRows.length})`,
                icon: Receipt,
              },
              {
                id: 'history',
                label: `Lịch sử phòng${details ? ` (${sortedHistories.length})` : ''}`,
                icon: History,
              },
              {
                id: 'maintenance',
                label: `Bảo trì${details ? ` (${maintenanceList.length})` : ''}`,
                icon: Wrench,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#0FA9B3] text-white'
                    : 'bg-white border border-[#D9EFF1] text-slate-600 hover:bg-[#E6F7F8]/70 hover:text-[#0B8A93]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden flex-1 space-y-4 min-w-0">
          {tab === 'summary' && (
            <>
              {/* 4 KPI Cards (2x2 grid) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[#D9EFF1] bg-[#F4FAFB]/70 p-3 space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Tổng vốn đầu tư</p>
                  <p className="text-sm sm:text-lg font-bold text-[#0F292E] tabular-nums break-words">
                    {formatVND(totalCapital)}
                  </p>
                  <p className="text-[11px] font-semibold text-[#0B8A93] tabular-nums">
                    Cọc thu hồi: {formatVND(masterDeposit)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#D9EFF1] bg-white p-3 space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Tổng doanh thu</p>
                  <p className="text-sm sm:text-lg font-bold text-[#0F292E] tabular-nums break-words">
                    {formatVND(totalRevenue)}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {summary?.totalMonths || monthlyRows.length} kỳ tháng
                  </p>
                </div>

                <div className="rounded-2xl border border-[#D9EFF1] bg-white p-3 space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">Tổng chi phí</p>
                  <p className="text-sm sm:text-lg font-bold text-amber-800 tabular-nums break-words">
                    {formatVND(totalExpenses)}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {summary?.roomCount ?? (details?.rooms.length || 0)} phòng
                  </p>
                </div>

                <div
                  className={`rounded-2xl border p-3 space-y-1 min-w-0 ${
                    isLoss
                      ? 'border-rose-200 bg-rose-50/70'
                      : 'border-[#B2E5E8] bg-[#E6F7F8]/65'
                  }`}
                >
                  <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                    {isLoss ? (
                      <TrendingDown className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    ) : (
                      <TrendingUp className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                    )}
                    <span>Lợi nhuận lũy kế &amp; ROI</span>
                  </p>
                  <p
                    className={`text-sm sm:text-lg font-extrabold tabular-nums break-words ${
                      isLoss ? 'text-rose-600' : 'text-[#0B8A93]'
                    }`}
                  >
                    {cumulativeProfit > 0 ? `+${formatVND(cumulativeProfit)}` : formatVND(cumulativeProfit)}
                  </p>
                  <p
                    className={`text-[11px] font-bold tabular-nums ${
                      isLoss ? 'text-rose-600' : 'text-[#0B8A93]'
                    }`}
                  >
                    ROI: {formatSignedPct(roiPercent)}
                  </p>
                </div>
              </div>

              {summary?.note && (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                  <FileText className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                  <span className="leading-relaxed break-words">
                    <strong>Ghi chú thanh lý:</strong> {summary.note}
                  </span>
                </div>
              )}

              {/* Shareholder Summary */}
              {shareholderRows.length > 0 && (
                <div className="space-y-2 min-w-0">
                  <h3 className="text-xs sm:text-sm font-bold text-[#0F292E] flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#0FA9B3]" />
                    <span>Tổng kết theo cổ đông ({shareholderRows.length})</span>
                  </h3>
                  <div className="space-y-2">
                    {shareholderRows.map((sh) => {
                      const shLoss = sh.shareProfit < 0;
                      return (
                        <div
                          key={sh.userId}
                          className="rounded-xl border border-[#D9EFF1] bg-white p-3 space-y-1.5 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-xs sm:text-sm font-bold text-[#0F292E] truncate">
                              {sh.fullName}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#E6F7F8] text-[#0B8A93] text-[11px] font-bold tabular-nums shrink-0">
                              {sh.percentage.toLocaleString('vi-VN', {
                                maximumFractionDigits: 2,
                              })}
                              %
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                            <div>
                              <span className="text-slate-500 block">Vốn góp</span>
                              <span className="font-semibold text-[#0F292E]">
                                {formatVND(sh.contributedAmount)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Cọc dự tính thu</span>
                              <span className="font-semibold text-[#0B8A93]">
                                {formatVND(sh.estimatedDepositReturn)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Lợi nhuận lũy kế</span>
                              <span
                                className={`font-bold ${shLoss ? 'text-rose-600' : 'text-[#0B8A93]'}`}
                              >
                                {sh.shareProfit > 0 ? `+${formatVND(sh.shareProfit)}` : formatVND(sh.shareProfit)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">ROI cá nhân</span>
                              <span
                                className={`font-bold ${shLoss ? 'text-rose-600' : 'text-[#0B8A93]'}`}
                              >
                                {formatSignedPct(sh.roiPercent)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {summary && (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Chốt lưu trữ ngày {formatDateVn(summary.archivedAt)}
                  {summary.archivedBy ? ` bởi ${summary.archivedBy}` : ''}
                  {summary.deletedTenantAccountsCount > 0
                    ? ` · Đã xóa ${summary.deletedTenantAccountsCount} tài khoản Người thuê (giữ nguyên toàn bộ lịch sử)`
                    : ''}
                  .
                </p>
              )}
            </>
          )}

          {tab === 'monthly' && (
            <div className="space-y-2 min-w-0">
              {isLoading && (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0FA9B3]" />
                  <span>Đang tải chi tiết theo tháng từ Cloud Firestore...</span>
                </div>
              )}
              {!isLoading && monthlyRows.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Chưa có dữ liệu thu/chi theo tháng được ghi nhận.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#D9EFF1]">
                  <table className="w-full min-w-[420px] text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#E6F7F8] text-[#0F292E]">
                        <th className="px-3 py-2 text-left font-bold border-b border-[#D9EFF1]">
                          Kỳ tháng
                        </th>
                        <th className="px-3 py-2 text-right font-bold border-b border-[#D9EFF1]">
                          Doanh thu
                        </th>
                        <th className="px-3 py-2 text-right font-bold border-b border-[#D9EFF1]">
                          Chi phí
                        </th>
                        <th className="px-3 py-2 text-right font-bold border-b border-[#D9EFF1]">
                          Lợi nhuận
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlyRows.map((row) => (
                        <tr key={row.monthKey} className="bg-white even:bg-[#F9FCFD]">
                          <td className="px-3 py-2 font-semibold text-[#0F292E] border-b border-[#E8F4F5] tabular-nums">
                            {formatMonthVn(row.monthKey)}
                          </td>
                          <td className="px-3 py-2 text-right text-[#0F292E] border-b border-[#E8F4F5] tabular-nums">
                            {formatVND(row.revenue)}
                          </td>
                          <td className="px-3 py-2 text-right text-amber-800 border-b border-[#E8F4F5] tabular-nums">
                            {formatVND(row.expenses)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-bold border-b border-[#E8F4F5] tabular-nums ${
                              row.profit < 0 ? 'text-rose-600' : 'text-[#0B8A93]'
                            }`}
                          >
                            {row.profit > 0 ? `+${formatVND(row.profit)}` : formatVND(row.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-2 min-w-0">
              {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0FA9B3]" />
                  <span>Đang tải lịch sử phòng từ Cloud Firestore...</span>
                </div>
              ) : sortedHistories.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Không có bản ghi lịch sử phòng nào.
                </p>
              ) : (
                sortedHistories.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-[#D9EFF1] bg-white px-3 py-2.5 space-y-1 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#0F292E]">
                        P.{h.roomCode || '—'} · {h.tenantName || 'Khách thuê'}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {formatDateVn(h.occurredAt || h.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed break-words">
                      {h.content ||
                        h.handoverNote ||
                        (h.totalAmount ? `Tổng tiền: ${formatVND(h.totalAmount)}` : 'Bản ghi lịch sử')}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'maintenance' && (
            <div className="space-y-2 min-w-0">
              {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0FA9B3]" />
                  <span>Đang tải báo cáo bảo trì từ Cloud Firestore...</span>
                </div>
              ) : maintenanceList.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Không có báo cáo bảo trì nào.
                </p>
              ) : (
                maintenanceList.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[#D9EFF1] bg-white px-3 py-2.5 space-y-1 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#0F292E] truncate">
                        P.{m.roomCode || '—'} · {m.title}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {formatDateVn(m.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 break-words">
                      {m.description || m.repairNote || '—'}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E8F4F5] bg-[#F9FCFD] flex flex-wrap items-center justify-between gap-2 shrink-0 pb-safe">
          <div>
            {onOpenBuildingProfile && (
              <button
                type="button"
                onClick={() => onOpenBuildingProfile(building)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/70 hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold transition-colors"
              >
                Xem hồ sơ tòa nhà
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-sm font-semibold text-slate-700"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
