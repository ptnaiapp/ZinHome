import {
  Building,
  DEFAULT_MIN_REPORT_MONTH,
  MaintenanceReport,
  ResidenceRecord,
  Room,
  RoomHistoryRecord,
  RoomInvoice,
  calculateRoomMonthlyTotal,
  getBuildingEffectiveFromMonth,
  getDaysUntil,
  getRoomPaymentStatus,
  resolveRoomWaterConfig,
} from '../types';
import { formatDateDDMMYY } from './dateFormat';

export type TodoCategory = 'maintenance' | 'utility' | 'unpaid' | 'documents';

export interface TodoItem {
  id: string;
  category: TodoCategory;
  urgent: boolean;
  priority: number; // lower = higher priority
  buildingId: string;
  buildingName: string;
  roomId?: string;
  roomCode?: string;
  residenceId?: string;
  title: string;
  subtitle: string;
  detail: string;
  meta?: string;
  amount?: number;
  isPromoActive?: boolean;
  originalRent?: number;
  effectiveRent?: number;
  badgeText: string;
  badgeTone: 'rose' | 'amber' | 'teal' | 'slate';
  report?: MaintenanceReport;
  monthKey?: string;
}

export interface TodoScanResult {
  items: TodoItem[];
  counts: {
    all: number;
    maintenance: number;
    utility: number;
    unpaid: number;
    documents: number;
  };
  periodMonth: string;
}

export interface TodoScanInput {
  buildings: Building[];
  rooms: Room[];
  invoices: RoomInvoice[];
  residences: ResidenceRecord[];
  roomHistories: RoomHistoryRecord[];
  maintenanceReports: MaintenanceReport[];
  periodMonth?: string;
  buildingIdFilter?: string;
  permissions: {
    maintenance: boolean;
    utility: boolean;
    unpaid: boolean;
    documents: boolean;
  };
}

export function getEffectiveTodoMonth(raw?: string): string {
  const now = new Date();
  const currentIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const candidate = raw && /^\d{4}-\d{2}$/.test(raw) ? raw : currentIso;
  return candidate < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : candidate;
}

function formatMonthShort(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `T${m[2]}/${m[1].slice(-2)}`;
}

function formatTenantDisplay(room: Room | null, fallbackName?: string): string {
  const members = room?.members || [];
  const primary =
    fallbackName?.trim() ||
    room?.tenantName?.trim() ||
    members.find((m) => m.isRepresentative)?.fullName ||
    members[0]?.fullName ||
    'Khách thuê';
  const extraCount = members.length > 1 ? ` (+${members.length - 1})` : '';
  return `${primary}${extraCount}`;
}

export function scanSystemTodos(input: TodoScanInput): TodoScanResult {
  const periodMonth = getEffectiveTodoMonth(input.periodMonth);
  const bldFilter = input.buildingIdFilter && input.buildingIdFilter !== 'all'
    ? input.buildingIdFilter
    : null;

  const activeBuildings = input.buildings.filter(
    (b) => b.status !== 'archived' && (!bldFilter || b.id === bldFilter)
  );
  const buildingMap = new Map<string, Building>();
  activeBuildings.forEach((b) => buildingMap.set(b.id, b));
  const activeBuildingIds = new Set(activeBuildings.map((b) => b.id));

  const scopedRooms = input.rooms.filter((r) => activeBuildingIds.has(r.buildingId));
  const roomMap = new Map<string, Room>();
  scopedRooms.forEach((r) => roomMap.set(r.id, r));

  // Build lookup of invoices & invoice-history entries for periodMonth
  const invoiceByRoom = new Map<string, RoomInvoice>();
  input.invoices.forEach((inv) => {
    if (inv.monthKey === periodMonth && activeBuildingIds.has(inv.buildingId)) {
      invoiceByRoom.set(inv.roomId, inv);
    }
  });

  const histInvoiceByRoom = new Map<string, RoomHistoryRecord>();
  input.roomHistories.forEach((h) => {
    if (
      h.type === 'invoice' &&
      h.monthKey === periodMonth &&
      activeBuildingIds.has(h.buildingId) &&
      !histInvoiceByRoom.has(h.roomId)
    ) {
      histInvoiceByRoom.set(h.roomId, h);
    }
  });

  const items: TodoItem[] = [];

  // 1. Sửa chữa & bảo trì (chưa hoàn thành)
  if (input.permissions.maintenance) {
    input.maintenanceReports.forEach((report) => {
      if (report.status === 'completed') return;
      if (report.buildingId && !activeBuildingIds.has(report.buildingId)) return;
      if (bldFilter && report.buildingId !== bldFilter) return;

      const bld = report.buildingId ? buildingMap.get(report.buildingId) : undefined;
      const bldName =
        bld?.name.replace('Zin Home — ', '') ||
        report.buildingName.replace('Zin Home — ', '') ||
        'Zin Home';
      const room = report.roomId ? roomMap.get(report.roomId) : undefined;
      const roomCode = room?.code || report.roomCode || '';
      const isPending = report.status === 'pending';

      items.push({
        id: `maint_${report.id}`,
        category: 'maintenance',
        urgent: isPending,
        priority: isPending ? 10 : 20,
        buildingId: report.buildingId || '',
        buildingName: bldName,
        roomId: room?.id || report.roomId,
        roomCode: roomCode || undefined,
        title: report.title || 'Báo cáo sự cố cần xử lý',
        subtitle: roomCode ? `Phòng ${roomCode} · ${bldName}` : bldName,
        detail: report.description || 'Chưa có mô tả chi tiết.',
        meta: report.createdAt ? `Gửi lúc ${formatDateDDMMYY(report.createdAt)}` : undefined,
        badgeText: isPending ? 'Chờ xử lý' : 'Đang xử lý',
        badgeTone: isPending ? 'rose' : 'amber',
        report,
      });
    });
  }

  // 2. Tới kỳ ghi điện nước (>= 2027-01)
  if (input.permissions.utility) {
    scopedRooms.forEach((room) => {
      if (room.status !== 'occupied' && room.status !== 'expiring') return;
      const bld = buildingMap.get(room.buildingId);
      if (!bld) return;
      const effFrom = getBuildingEffectiveFromMonth(bld);
      if (periodMonth < effFrom) return;

      const inv = invoiceByRoom.get(room.id);
      const hist = histInvoiceByRoom.get(room.id);
      const waterCfg = resolveRoomWaterConfig(room, bld);
      const isWaterMeter = waterCfg.mode === 'meter';

      const missingReasons: string[] = [];
      if (!inv && !hist) {
        missingReasons.push(`Chưa chốt ${formatMonthShort(periodMonth)}`);
      } else {
        const elecNew = inv?.elecNew ?? hist?.elecNew ?? room.elecNew ?? 0;
        const elecOld = inv?.elecOld ?? hist?.elecOld ?? room.elecOld ?? 0;
        if (elecNew <= 0 || elecNew < elecOld) {
          missingReasons.push(
            elecNew < elecOld ? 'Chỉ số điện mới nhỏ hơn cũ' : 'Chưa nhập số điện mới'
          );
        }
        if (isWaterMeter) {
          const waterNew = inv?.waterNew ?? hist?.waterNew ?? room.waterNew ?? 0;
          const waterOld = inv?.waterOld ?? hist?.waterOld ?? room.waterOld ?? 0;
          if (waterNew <= 0 || waterNew < waterOld) {
            missingReasons.push(
              waterNew < waterOld
                ? 'Chỉ số nước mới nhỏ hơn cũ'
                : 'Chưa nhập số nước mới (m³)'
            );
          }
        }
      }

      if (missingReasons.length > 0) {
        const bldName = bld.name.replace('Zin Home — ', '');
        items.push({
          id: `util_${periodMonth}_${room.id}`,
          category: 'utility',
          urgent: !inv && !hist,
          priority: !inv && !hist ? 25 : 30,
          buildingId: bld.id,
          buildingName: bldName,
          roomId: room.id,
          roomCode: room.code,
          title: `Ghi điện nước · Phòng ${room.code}`,
          subtitle: `${bldName} · ${formatTenantDisplay(room)}`,
          detail: missingReasons.join(' · '),
          meta: isWaterMeter ? 'Nước tính theo m³' : 'Nước khoán',
          badgeText: formatMonthShort(periodMonth),
          badgeTone: 'teal',
          monthKey: periodMonth,
        });
      }
    });
  }

  // 3. Phòng chưa thu (ưu tiên giá giảm nếu đang trong thời gian hiệu lực)
  if (input.permissions.unpaid) {
    scopedRooms.forEach((room) => {
      if (room.status !== 'occupied' && room.status !== 'expiring') return;
      const bld = buildingMap.get(room.buildingId);
      if (!bld) return;
      const effFrom = getBuildingEffectiveFromMonth(bld);
      if (periodMonth < effFrom) return;

      const inv = invoiceByRoom.get(room.id);
      const roomPayStatus = inv ? inv.paymentStatus : getRoomPaymentStatus(room);
      if (roomPayStatus === 'paid') return;

      const billing = calculateRoomMonthlyTotal(room, bld, periodMonth);
      const isDebt = roomPayStatus === 'debt';
      const bldName = bld.name.replace('Zin Home — ', '');
      const dueDay = room.billingDay || bld.defaultBillingDay || 5;

      items.push({
        id: `unpaid_${periodMonth}_${room.id}`,
        category: 'unpaid',
        urgent: isDebt,
        priority: isDebt ? 12 : 28,
        buildingId: bld.id,
        buildingName: bldName,
        roomId: room.id,
        roomCode: room.code,
        title: `Thu tiền · Phòng ${room.code}`,
        subtitle: `${bldName} · ${formatTenantDisplay(room)}`,
        detail: billing.isPromoActive
          ? `Đang áp dụng giá giảm (gốc ${billing.originalRent.toLocaleString('vi-VN')} ₫ → ${billing.effectiveRent.toLocaleString('vi-VN')} ₫)`
          : `Ngày thu định kỳ: ngày ${dueDay} hàng tháng`,
        meta: formatMonthShort(periodMonth),
        amount: billing.total,
        isPromoActive: billing.isPromoActive,
        originalRent: billing.originalRent,
        effectiveRent: billing.effectiveRent,
        badgeText: isDebt ? 'Còn nợ' : 'Chưa thu',
        badgeTone: isDebt ? 'rose' : 'amber',
        monthKey: periodMonth,
      });
    });
  }

  // 4. Giấy tờ & hợp đồng
  if (input.permissions.documents) {
    const coveredRoomIds = new Set<string>();

    input.residences.forEach((res) => {
      if (!activeBuildingIds.has(res.buildingId)) return;
      const linkedRoom = res.roomId ? roomMap.get(res.roomId) || null : null;
      if (linkedRoom && (linkedRoom.status === 'vacant' || linkedRoom.status === 'maintenance')) {
        return;
      }
      if (res.roomId) coveredRoomIds.add(res.roomId);

      const bld = buildingMap.get(res.buildingId);
      const bldName = bld?.name.replace('Zin Home — ', '') || 'Zin Home';
      const expiryDays = getDaysUntil(res.expiryDate);
      const missing: string[] = [];

      if (res.status === 'unregistered') {
        missing.push('Chưa đăng ký tạm trú');
      }
      if (res.status === 'expiring' || (expiryDays !== null && expiryDays <= 15)) {
        if (expiryDays !== null && expiryDays < 0) {
          missing.push(`Quá hạn tạm trú ${Math.abs(expiryDays)} ngày (${formatDateDDMMYY(res.expiryDate)})`);
        } else if (expiryDays === 0) {
          missing.push(`Hết hạn tạm trú hôm nay (${formatDateDDMMYY(res.expiryDate)})`);
        } else if (expiryDays !== null) {
          missing.push(`Tạm trú còn ${expiryDays} ngày (${formatDateDDMMYY(res.expiryDate)})`);
        } else {
          missing.push('Tạm trú sắp hết hạn');
        }
      }
      if (!res.profileCompleted) {
        if (!res.cccdNumber?.trim()) missing.push('Thiếu số CCCD');
        if (!res.cccdFrontRef && !res.cccdBackRef) {
          missing.push('Thiếu ảnh CCCD 2 mặt');
        } else if (!res.cccdFrontRef) {
          missing.push('Thiếu ảnh CCCD mặt trước');
        } else if (!res.cccdBackRef) {
          missing.push('Thiếu ảnh CCCD mặt sau');
        }
      }

      if (missing.length > 0) {
        const isUrgent =
          res.status === 'unregistered' || (expiryDays !== null && expiryDays <= 7);
        items.push({
          id: `doc_res_${res.id}`,
          category: 'documents',
          urgent: isUrgent,
          priority: isUrgent ? 35 : 45,
          buildingId: res.buildingId,
          buildingName: bldName,
          roomId: linkedRoom?.id || res.roomId,
          roomCode: linkedRoom?.code || res.roomCode,
          residenceId: res.id,
          title: `Hồ sơ tạm trú · ${res.tenantName || linkedRoom?.code || 'Khách thuê'}`,
          subtitle: `Phòng ${linkedRoom?.code || res.roomCode} · ${bldName}`,
          detail: missing.join(' · '),
          meta: res.expiryDate ? `Hạn: ${formatDateDDMMYY(res.expiryDate)}` : undefined,
          badgeText: res.status === 'unregistered' ? 'Chưa ĐK' : 'Thiếu/Hết hạn',
          badgeTone: isUrgent ? 'rose' : 'amber',
        });
      }
    });

    // Occupied/expiring rooms missing any residence record
    scopedRooms.forEach((room) => {
      if (room.status !== 'occupied' && room.status !== 'expiring') return;
      const bld = buildingMap.get(room.buildingId);
      const bldName = bld?.name.replace('Zin Home — ', '') || 'Zin Home';

      if (!coveredRoomIds.has(room.id)) {
        items.push({
          id: `doc_missing_res_${room.id}`,
          category: 'documents',
          urgent: true,
          priority: 36,
          buildingId: room.buildingId,
          buildingName: bldName,
          roomId: room.id,
          roomCode: room.code,
          title: `Chưa có hồ sơ tạm trú · Phòng ${room.code}`,
          subtitle: `${bldName} · ${formatTenantDisplay(room)}`,
          detail: 'Phòng đang có khách nhưng chưa tạo hồ sơ tạm trú & ảnh CCCD.',
          badgeText: 'Chưa tạo HS',
          badgeTone: 'rose',
        });
      }

      // Contract expiring within 30 days / overdue / missing contractEnd
      const daysLeft = getDaysUntil(room.contractEnd);
      const missingContractEnd = !room.contractEnd?.trim();
      const shouldWarnContract =
        room.status === 'expiring' || missingContractEnd || (daysLeft !== null && daysLeft <= 30);

      if (shouldWarnContract) {
        let detail = 'Hợp đồng sắp hết hạn';
        if (missingContractEnd) {
          detail = 'Chưa cập nhật ngày hết hạn hợp đồng';
        } else if (daysLeft !== null && daysLeft < 0) {
          detail = `Hợp đồng quá hạn ${Math.abs(daysLeft)} ngày (${formatDateDDMMYY(room.contractEnd)})`;
        } else if (daysLeft === 0) {
          detail = `Hợp đồng hết hạn hôm nay (${formatDateDDMMYY(room.contractEnd)})`;
        } else if (daysLeft !== null) {
          detail = `Hợp đồng còn ${daysLeft} ngày (${formatDateDDMMYY(room.contractEnd)})`;
        }
        const isOverdue = daysLeft !== null && daysLeft < 0;
        items.push({
          id: `doc_contract_${room.id}`,
          category: 'documents',
          urgent: isOverdue || (daysLeft !== null && daysLeft <= 7),
          priority: isOverdue ? 32 : 42,
          buildingId: room.buildingId,
          buildingName: bldName,
          roomId: room.id,
          roomCode: room.code,
          title: `Hợp đồng · Phòng ${room.code}`,
          subtitle: `${bldName} · ${formatTenantDisplay(room)}`,
          detail,
          meta: room.contractEnd ? `Hết hạn: ${formatDateDDMMYY(room.contractEnd)}` : undefined,
          badgeText: isOverdue ? 'Quá hạn HĐ' : missingContractEnd ? 'Thiếu hạn HĐ' : 'Sắp hết hạn',
          badgeTone: isOverdue ? 'rose' : 'amber',
        });
      }
    });
  }

  items.sort((a, b) => {
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (a.roomCode || a.title).localeCompare(b.roomCode || b.title, 'vi', { numeric: true });
  });

  return {
    items,
    counts: {
      all: items.length,
      maintenance: items.filter((i) => i.category === 'maintenance').length,
      utility: items.filter((i) => i.category === 'utility').length,
      unpaid: items.filter((i) => i.category === 'unpaid').length,
      documents: items.filter((i) => i.category === 'documents').length,
    },
    periodMonth,
  };
}
