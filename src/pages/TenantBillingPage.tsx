import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Droplets,
  Home,
  MapPin,
  Receipt,
  ScrollText,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  calculateRoomMonthlyTotal,
  formatVND,
  getRoomBillingDueInfo,
  getRoomPaymentStatus,
} from '../types';

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

export function TenantBillingPage() {
  const { activeAccount, buildings, rooms, invoices, showToast } = useStore();
  const [copiedNotice, setCopiedNotice] = useState(false);

  const building = useMemo(
    () => buildings.find((b) => b.id === activeAccount.linkedBuildingId) || buildings[0] || null,
    [buildings, activeAccount.linkedBuildingId]
  );

  const room = useMemo(
    () => rooms.find((r) => r.id === activeAccount.linkedRoomId) || rooms[0] || null,
    [rooms, activeAccount.linkedRoomId]
  );

  const now = useMemo(() => new Date(), []);
  const monthLabel = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

  const billing = useMemo(
    () => (room ? calculateRoomMonthlyTotal(room, building || undefined) : null),
    [room, building]
  );

  const dueInfo = useMemo(
    () => (room ? getRoomBillingDueInfo(room, now, building?.defaultBillingDay) : null),
    [room, now, building?.defaultBillingDay]
  );
  const paymentStatus = useMemo(() => (room ? getRoomPaymentStatus(room) : 'upcoming'), [room]);

  const statusMeta = useMemo(() => {
    if (paymentStatus === 'paid') {
      return {
        label: 'Đã thu',
        desc: `Cảm ơn bạn đã hoàn tất tiền phòng kỳ tháng ${monthLabel}.`,
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        cardBorder: 'border-emerald-200',
        icon: CheckCircle2,
        iconClass: 'text-emerald-600',
      };
    }
    if (paymentStatus === 'debt' || dueInfo?.state === 'overdue') {
      return {
        label: 'Trễ hạn',
        desc: dueInfo?.label || `Kỳ tháng ${monthLabel} đã quá hạn thanh toán.`,
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        cardBorder: 'border-rose-200',
        icon: AlertCircle,
        iconClass: 'text-rose-600',
      };
    }
    return {
      label: 'Chờ đóng',
      desc: dueInfo?.label || `Vui lòng thanh toán đúng hạn kỳ tháng ${monthLabel}.`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      cardBorder: 'border-[#F59E0B]/40',
      icon: Clock,
      iconClass: 'text-[#F59E0B]',
    };
  }, [paymentStatus, dueInfo, monthLabel]);

  const waterDetailLabel = useMemo(() => {
    if (!room || !billing) return '';
    if (billing.waterMode === 'per_person') {
      return `${billing.occupants} người × ${formatVND(billing.waterUnitPrice)}`;
    }
    if (billing.waterMode === 'per_room') {
      return `Khoán cố định theo phòng (${formatVND(billing.waterUnitPrice)})`;
    }
    return `${room.waterOld || 0} → ${room.waterNew || 0} (${billing.waterUsed} m³ × ${formatVND(billing.waterUnitPrice)})`;
  }, [room, billing]);

  const ruleLines = useMemo(() => {
    const raw = (building?.houseRules || '').trim();
    if (!raw) return [];
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [building?.houseRules]);

  const recentInvoices = useMemo(
    () =>
      [...invoices]
        .sort((a, b) => (b.monthKey || '').localeCompare(a.monthKey || ''))
        .slice(0, 6),
    [invoices]
  );

  const handleCopyBillingNotice = async () => {
    if (!room || !billing) return;
    const elecPrice = building?.defaultElecPrice ?? 3800;
    const lines = [
      `THÔNG BÁO TIỀN PHÒNG THÁNG ${monthLabel}`,
      `${building?.name || 'Zin Home'} - Phòng ${room.code}`,
      `Khách thuê: ${activeAccount.fullName}`,
      `Trạng thái: ${statusMeta.label}`,
      dueInfo ? `Hạn đóng: Ngày ${dueInfo.effectiveDay}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}` : null,
      '------------------------',
      billing.isPromoActive
        ? `1. Tiền phòng (Đang giảm giá): ${formatVND(billing.effectiveRent)} (gốc ${formatVND(billing.originalRent)})`
        : `1. Tiền phòng: ${formatVND(billing.effectiveRent)}`,
      `2. Tiền điện (${room.elecOld || 0} → ${room.elecNew || 0}, ${billing.elecUsed} kWh × ${formatVND(elecPrice)}): ${formatVND(billing.elecCost)}`,
      `3. Tiền nước (${waterDetailLabel}): ${formatVND(billing.waterCost)}`,
      room.serviceFee > 0 ? `4. Phí dịch vụ: ${formatVND(room.serviceFee)}` : null,
      room.parkingFee > 0 ? `5. Phí gửi xe: ${formatVND(room.parkingFee)}` : null,
      '------------------------',
      `TỔNG CỘNG: ${formatVND(billing.total)}`,
    ].filter(Boolean);

    const ok = await copyTextSafe(lines.join('\n'));
    if (ok) {
      setCopiedNotice(true);
      showToast('Đã sao chép thông báo tiền phòng');
      window.setTimeout(() => setCopiedNotice(false), 1800);
    }
  };

  const StatusIcon = statusMeta.icon;

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-4 sm:space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0FA9B3] via-[#0E9CA6] to-[#0B8A93] text-white p-4 sm:p-5 shadow-[0_8px_24px_rgba(15,169,179,0.22)] space-y-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
              Cổng khách hàng Zin Home · Kỳ {monthLabel}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
              Phòng {room?.code || '---'}
            </h1>
            <p className="text-xs sm:text-sm text-white/90 flex items-center gap-1.5 min-w-0">
              <Building2 className="w-3.5 h-3.5 shrink-0 text-[#FCD34D]" />
              <span className="truncate">{building?.name || 'Zin Home'}</span>
            </p>
            {building?.address && (
              <p className="text-[11px] text-white/75 flex items-start gap-1 break-words">
                <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-[#FCD34D]" />
                <span>{building.address}</span>
              </p>
            )}
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold bg-white shadow-xs whitespace-nowrap ${
              paymentStatus === 'paid'
                ? 'text-emerald-700 border-emerald-200'
                : paymentStatus === 'debt' || dueInfo?.state === 'overdue'
                  ? 'text-rose-700 border-rose-200'
                  : 'text-amber-800 border-amber-200'
            }`}
          >
            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMeta.label}</span>
          </span>
        </div>

        {room && billing && (
          <div className="pt-3 border-t border-white/20 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-white/80">Tổng tiền cần thanh toán kỳ {monthLabel}</p>
              <p className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums mt-0.5">
                {formatVND(billing.total)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyBillingNotice()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/95 hover:bg-white text-[#0B8A93] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors shrink-0"
            >
              {copiedNotice ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Đã sao chép</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy thông báo</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {!room || !billing ? (
        <div className="zin-card p-8 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <Home className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-[#0F292E]">
            Chưa tìm thấy thông tin phòng liên kết
          </p>
          <p className="text-xs text-slate-500">
            Vui lòng liên hệ Ban quản lý để kiểm tra lại phòng gắn với tài khoản @{activeAccount.username}.
          </p>
        </div>
      ) : (
        <>
          {/* Due Date & Status Notice */}
          <div
            className={`zin-card p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 border ${statusMeta.cardBorder}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <CalendarClock className={`w-5 h-5 shrink-0 mt-0.5 ${statusMeta.iconClass}`} />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                  {dueInfo
                    ? `Hạn đóng: Ngày ${dueInfo.effectiveDay}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`
                    : `Kỳ thu tháng ${monthLabel}`}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 break-words">{statusMeta.desc}</p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {/* Itemized Breakdown */}
          <div className="zin-card p-4 sm:p-5 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#0F292E] flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                <span>Chi tiết khoản thu kỳ {monthLabel}</span>
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                Cọc: {formatVND(room.depositAmount || 0)}
              </span>
            </div>

            <div className="divide-y divide-[#E6F2F3] text-xs sm:text-sm">
              <div className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F292E] flex items-center gap-1.5 flex-wrap">
                    <span>Tiền thuê phòng</span>
                    {billing.isPromoActive && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] border border-[#F59E0B]/45 text-[#92400E] text-[10px] font-bold">
                        Đang giảm giá
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Phòng {room.code} · {room.area ? `${room.area} m²` : 'Tiêu chuẩn'}
                    {billing.isPromoActive && (
                      <span className="ml-1.5 line-through text-slate-400 tabular-nums">
                        Gốc: {formatVND(billing.originalRent)}
                      </span>
                    )}
                  </p>
                </div>
                <span className="font-bold text-[#0F292E] tabular-nums shrink-0">
                  {formatVND(billing.effectiveRent)}
                </span>
              </div>

              <div className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F292E] flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    <span>Tiền điện</span>
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {room.elecOld || 0} → {room.elecNew || 0} ({billing.elecUsed} kWh ×{' '}
                    {formatVND(building?.defaultElecPrice ?? 3800)})
                  </p>
                </div>
                <span className="font-bold text-[#0F292E] tabular-nums shrink-0">
                  {formatVND(billing.elecCost)}
                </span>
              </div>

              <div className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F292E] flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                    <span>Tiền nước</span>
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums break-words">
                    {waterDetailLabel}
                  </p>
                </div>
                <span className="font-bold text-[#0F292E] tabular-nums shrink-0">
                  {formatVND(billing.waterCost)}
                </span>
              </div>

              <div className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F292E] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                    <span>Phí dịch vụ</span>
                  </p>
                  <p className="text-[11px] text-slate-500">Wifi, rác, vệ sinh, hành lang</p>
                </div>
                <span className="font-bold text-[#0F292E] tabular-nums shrink-0">
                  {formatVND(room.serviceFee || 0)}
                </span>
              </div>

              {(room.parkingFee || 0) > 0 && (
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F292E]">Phí gửi xe</p>
                    <p className="text-[11px] text-slate-500">
                      Số lượng xe đăng ký: {room.vehicleCount || 0}
                    </p>
                  </div>
                  <span className="font-bold text-[#0F292E] tabular-nums shrink-0">
                    {formatVND(room.parkingFee || 0)}
                  </span>
                </div>
              )}

              <div className="pt-3 flex items-center justify-between gap-3">
                <span className="text-sm font-bold text-[#0F292E]">Tổng cộng kỳ {monthLabel}</span>
                <span className="text-lg sm:text-xl font-extrabold text-[#0B8A93] tabular-nums shrink-0">
                  {formatVND(billing.total)}
                </span>
              </div>
            </div>

            {paymentStatus === 'paid' && (room.paidAmount || 0) > 0 && (
              <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                Đã ghi nhận thanh toán: <strong className="tabular-nums">{formatVND(room.paidAmount || 0)}</strong>
              </p>
            )}
          </div>

          {/* Recent Billing History (own room only) */}
          {recentInvoices.length > 0 && (
            <div className="zin-card p-4 sm:p-5 space-y-3 min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0F292E]">
                Lịch sử kỳ thu gần đây
              </h2>
              <div className="space-y-2">
                {recentInvoices.map((inv) => {
                  const invPaid = inv.isPaid || inv.paymentStatus === 'paid';
                  const invDebt = !invPaid && inv.paymentStatus === 'debt';
                  return (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#0F292E]">Kỳ {inv.monthKey}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Tổng: {formatVND(inv.totalAmount || 0)}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                          invPaid
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : invDebt
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {invPaid ? 'Đã thu' : invDebt ? 'Trễ hạn' : 'Chờ đóng'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Read-only Building Rules Block */}
      <section className="zin-card p-4 sm:p-5 space-y-3.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-[#0F292E] flex items-center gap-2 min-w-0">
            <ScrollText className="w-4 h-4 text-[#0FA9B3] shrink-0" />
            <span className="truncate">Nội quy tòa nhà</span>
          </h2>
          <span className="px-2 py-0.5 rounded-md bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
            Chỉ xem
          </span>
        </div>

        {ruleLines.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">
            Ban quản lý chưa cập nhật nội quy cho tòa nhà này. Nội quy sẽ hiển thị tại đây ngay khi được đăng tải.
          </p>
        ) : (
          <ul className="space-y-2 min-w-0">
            {ruleLines.map((line, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl bg-[#F4FAFB]/80 border border-[#D9EFF1] min-w-0"
              >
                <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-[#0FA9B3]/15 text-[#0B8A93] text-[11px] sm:text-xs font-bold flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                  {idx + 1}
                </span>
                <p className="text-xs sm:text-sm text-[#0F292E] leading-relaxed break-words min-w-0 flex-1">
                  {line}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
