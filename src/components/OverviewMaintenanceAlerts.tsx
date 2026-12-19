import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquareText,
  Pencil,
  Save,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  MAINTENANCE_PRIORITY_META,
  MAINTENANCE_STATUS_META,
  MaintenancePriority,
  MaintenanceReport,
  MaintenanceStatus,
  NavTab,
  formatVND,
  isAdminOrSuperAdmin,
  isTenantAccount,
} from '../types';
import { DocumentLightbox, LightboxState } from './MemberResidenceFields';
import { useConfirmDelete } from './ConfirmDeleteModal';
import {
  MaintenanceCompletionModal,
  MaintenanceCompletionPayload,
} from './MaintenanceCompletionModal';

interface OverviewMaintenanceAlertsProps {
  scopedBuildingIds: Set<string> | null;
  onOpenRoom?: (roomId: string) => void;
  onNavigate: (tab: NavTab) => void;
}

const PRIORITY_RANK: Record<MaintenancePriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const STATUS_RANK: Record<MaintenanceStatus, number> = {
  pending: 0,
  in_progress: 1,
  completed: 2,
};

function formatDateTimeVi(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function formatMonthVi(monthKey?: string): string {
  if (!monthKey) return '';
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `${m[2]}/${m[1]}`;
}

function getSeverityBadge(priority: MaintenancePriority): {
  label: string;
  title: string;
  className: string;
} {
  if (priority === 'urgent') {
    return {
      label: 'Khẩn',
      title: MAINTENANCE_PRIORITY_META.urgent.label,
      className: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (priority === 'high') {
    return {
      label: 'Khẩn',
      title: MAINTENANCE_PRIORITY_META.high.label,
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Thường',
    title: MAINTENANCE_PRIORITY_META[priority].label,
    className: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]',
  };
}

export function OverviewMaintenanceAlerts({
  scopedBuildingIds,
  onOpenRoom,
  onNavigate,
}: OverviewMaintenanceAlertsProps) {
  const {
    activeAccount,
    activePermissions,
    accounts,
    buildings,
    maintenanceReports,
    updateMaintenanceReportStatus,
    deleteMaintenanceReport,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const isTenant = isTenantAccount(activeAccount);
  const canManage =
    !isTenant &&
    (isAdminOrSuperAdmin(activeAccount) ||
      activePermissions.rooms.edit ||
      activePermissions.assets.edit);
  const canDeleteAny =
    !isTenant &&
    (isAdminOrSuperAdmin(activeAccount) ||
      activePermissions.rooms.edit ||
      activePermissions.assets.delete);

  const [viewTab, setViewTab] = useState<'open' | 'completed'>('open');
  const [showAllBuildings, setShowAllBuildings] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [completingReport, setCompletingReport] = useState<MaintenanceReport | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const buildingNameMap = useMemo(() => {
    const map = new Map<string, string>();
    buildings.forEach((b) => map.set(b.id, b.name.replace('Zin Home — ', '')));
    return map;
  }, [buildings]);

  const accountByIdMap = useMemo(() => {
    const map = new Map<string, (typeof accounts)[number]>();
    accounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [accounts]);

  const sortedAllReports = useMemo(() => {
    return [...maintenanceReports].sort((a, b) => {
      const sDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (sDiff !== 0) return sDiff;
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [maintenanceReports]);

  const inFilterScope = useMemo(() => {
    if (!scopedBuildingIds) return sortedAllReports;
    return sortedAllReports.filter((r) => scopedBuildingIds.has(r.buildingId));
  }, [sortedAllReports, scopedBuildingIds]);

  const effectiveScopeReports =
    scopedBuildingIds && showAllBuildings ? sortedAllReports : inFilterScope;

  const openReports = useMemo(
    () => effectiveScopeReports.filter((r) => r.status !== 'completed'),
    [effectiveScopeReports]
  );

  const completedReports = useMemo(
    () => effectiveScopeReports.filter((r) => r.status === 'completed'),
    [effectiveScopeReports]
  );

  const allOpenCount = useMemo(
    () => sortedAllReports.filter((r) => r.status !== 'completed').length,
    [sortedAllReports]
  );

  const scopedOpenCount = useMemo(
    () => inFilterScope.filter((r) => r.status !== 'completed').length,
    [inFilterScope]
  );

  const otherBuildingsOpenCount = scopedBuildingIds
    ? Math.max(0, allOpenCount - scopedOpenCount)
    : 0;

  const hasUrgentOpen = useMemo(
    () => openReports.some((r) => r.priority === 'urgent' || r.priority === 'high'),
    [openReports]
  );

  const displayedReports = viewTab === 'open' ? openReports : completedReports;

  const handleOpenNoteEditor = (report: MaintenanceReport) => {
    if (expandedId === report.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(report.id);
    setDraftNote(report.adminNote || '');
  };

  const handleSaveNote = async (report: MaintenanceReport) => {
    if (!canManage || savingId) return;
    setSavingId(report.id);
    try {
      const res = await updateMaintenanceReportStatus({
        reportId: report.id,
        status: report.status,
        adminNote: draftNote,
      });
      if (!res.ok) {
        showToast(res.error || 'Không thể lưu ghi chú');
        return;
      }
      setExpandedId(null);
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmCompletion = async (payload: MaintenanceCompletionPayload) => {
    const res = await updateMaintenanceReportStatus({
      reportId: payload.reportId,
      status: 'completed',
      repairNote: payload.repairNote,
      adminNote: payload.repairNote,
      materialCost: payload.materialCost,
      laborCost: payload.laborCost,
      totalCost: payload.totalCost,
      expenseMonthKey: payload.expenseMonthKey,
    });
    if (res.ok) {
      setExpandedId(null);
    }
    return res;
  };

  const handleRequestDeleteReport = (report: MaintenanceReport) => {
    const cleanBld =
      buildingNameMap.get(report.buildingId) ||
      report.buildingName.replace('Zin Home — ', '') ||
      'Zin Home';
    const hasExpense = (report.totalCost ?? 0) > 0;
    requestDelete({
      title: 'Xóa báo cáo sự cố',
      subtitle: `${cleanBld}${report.roomCode ? ` · Phòng ${report.roomCode}` : ''}`,
      confirmText: report.title,
      description: (
        <>
          Báo cáo <strong>{report.title}</strong>
          {hasExpense ? (
            <>
              {' '}
              và khoản chi phí bảo trì liên kết (
              <strong className="tabular-nums">{formatVND(report.totalCost || 0)}</strong>)
            </>
          ) : null}{' '}
          sẽ bị xóa khỏi hệ thống và Cloud Firestore.
        </>
      ),
      onConfirm: async () => {
        const res = await deleteMaintenanceReport(report.id);
        if (!res.ok) {
          showToast(res.error || 'Không thể xóa báo cáo sự cố');
        }
      },
    });
  };

  const openReportLightbox = (report: MaintenanceReport, idx: number) => {
    setLightbox({
      title: `Sự cố: ${report.title}`,
      items: (report.images || []).map((url, i) => ({
        url,
        label: `Ảnh ${i + 1} · Phòng ${report.roomCode || '---'}`,
      })),
      index: idx,
    });
  };

  return (
    <div className="zin-card p-4 sm:p-5 flex flex-col gap-3.5 min-w-0 max-w-full overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              hasUrgentOpen
                ? 'bg-rose-50 text-rose-600'
                : openReports.length > 0
                  ? 'bg-amber-50 text-[#F59E0B]'
                  : 'bg-[#E6F7F8] text-[#0FA9B3]'
            }`}
          >
            <Wrench className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#0F292E] truncate">
              Cảnh báo sự cố ({openReports.length})
            </h3>
            <p className="text-xs text-slate-500 truncate">
              Đồng bộ real-time từ mục Bảo trì của khách thuê
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('maintenance_reports')}
          className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
        >
          <span>Mở trang Bảo trì</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </button>
      </div>

      {/* Filter Pills Row (no confirm modals) */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setViewTab('open')}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
              viewTab === 'open'
                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                : 'bg-[#F4FAFB] border-[#D9EFF1] text-slate-600 hover:border-[#0FA9B3]/50'
            }`}
          >
            Chờ xử lý ({openReports.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('completed')}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
              viewTab === 'completed'
                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                : 'bg-[#F4FAFB] border-[#D9EFF1] text-slate-600 hover:border-[#0FA9B3]/50'
            }`}
          >
            Hoàn thành ({completedReports.length})
          </button>
        </div>

        {scopedBuildingIds && otherBuildingsOpenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAllBuildings((prev) => !prev)}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
              showAllBuildings
                ? 'bg-amber-50 border-[#F59E0B] text-amber-800'
                : 'bg-amber-50/60 border-amber-200 text-amber-800 hover:bg-amber-100/70'
            }`}
          >
            {showAllBuildings
              ? 'Chỉ xem tòa đang lọc'
              : `Xem tất cả (${allOpenCount})`}
          </button>
        )}
      </div>

      {/* Content */}
      {displayedReports.length === 0 ? (
        <div className="py-6 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-[#0F292E]">
            {viewTab === 'open'
              ? 'Không có sự cố chờ xử lý'
              : 'Chưa có sự cố đã hoàn thành'}
          </p>
          <p className="text-xs text-slate-500">
            {viewTab === 'open'
              ? otherBuildingsOpenCount > 0 && !showAllBuildings
                ? `Có ${otherBuildingsOpenCount} sự cố đang mở ở tòa khác.`
                : 'Mọi báo cáo bảo trì từ khách thuê đã được xử lý gọn gàng.'
              : 'Các sự cố hoàn tất sẽ được lưu lại tại đây để tiện tra cứu.'}
          </p>
          {viewTab === 'open' && completedReports.length > 0 && (
            <button
              type="button"
              onClick={() => setViewTab('completed')}
              className="mt-1 min-h-[32px] px-3 py-1 rounded-lg border border-[#B2E5E8] bg-[#E6F7F8]/70 hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold transition-colors"
            >
              Xem lịch sử đã hoàn thành ({completedReports.length})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-0.5 min-w-0">
          {displayedReports.map((report) => {
            const severity = getSeverityBadge(report.priority);
            const statusMeta = MAINTENANCE_STATUS_META[report.status];
            const cleanBld =
              buildingNameMap.get(report.buildingId) ||
              report.buildingName.replace('Zin Home — ', '') ||
              'Zin Home';
            const reporterAcc = accountByIdMap.get(report.reporterAccountId);
            const isExpanded = expandedId === report.id;
            const isSaving = savingId === report.id;
            const images = Array.isArray(report.images) ? report.images : [];
            const repairNoteText = (report.repairNote || report.adminNote || '').trim();
            const matCost = Math.max(0, Number(report.materialCost ?? 0) || 0);
            const labCost = Math.max(0, Number(report.laborCost ?? 0) || 0);
            const totCost = Math.max(0, Number(report.totalCost ?? matCost + labCost) || 0);

            return (
              <article
                key={report.id}
                className={`rounded-xl border p-3 space-y-2 min-w-0 overflow-hidden transition-colors ${
                  report.status === 'completed'
                    ? 'border-slate-200 bg-slate-50/50'
                    : report.priority === 'urgent'
                      ? 'border-rose-200/90 bg-rose-50/20'
                      : 'border-[#D9EFF1] bg-[#F4FAFB]/45'
                }`}
              >
                {/* Row 1: Room · Building + Severity + Status */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-[#0F292E] whitespace-nowrap">
                      P.{report.roomCode || '---'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-medium text-slate-600 truncate max-w-[150px] sm:max-w-[200px]">
                      {cleanBld}
                    </span>
                    <span
                      title={severity.title}
                      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${severity.className}`}
                    >
                      {severity.label}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap shrink-0 ${statusMeta.className}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>

                {/* Row 2: Tenant name / username + timestamp */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 min-w-0">
                  <span className="truncate min-w-0">
                    <strong className="font-semibold text-slate-700">
                      {report.reporterName || 'Khách thuê'}
                    </strong>
                    {reporterAcc?.username ? (
                      <span className="text-slate-500"> · @{reporterAcc.username}</span>
                    ) : null}
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums">
                    <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{formatDateTimeVi(report.createdAt)}</span>
                  </span>
                </div>

                {/* Row 3: Title & Description */}
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs sm:text-[13px] font-bold text-[#0F292E] break-words">
                    {report.title}
                  </p>
                  {report.description && (
                    <p className="text-xs text-slate-600 leading-relaxed break-words line-clamp-3">
                      {report.description}
                    </p>
                  )}
                </div>

                {/* Row 4: Image thumbnails (click opens lightbox, no confirm modal) */}
                {images.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {images.map((url, idx) => (
                      <button
                        key={`${report.id}_img_${idx}`}
                        type="button"
                        onClick={() => openReportLightbox(report, idx)}
                        title={`Xem ảnh ${idx + 1}`}
                        className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden border border-[#D9EFF1] bg-white hover:border-[#0FA9B3] shrink-0 transition-colors"
                      >
                        <img
                          src={url}
                          alt={`Ảnh sự cố ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {/* Row 5: Remediation summary & cost accounting (when completed or note saved) */}
                {report.status === 'completed' ? (
                  <div className="rounded-lg bg-[#F0FDFA] border border-[#B2E5E8]/80 px-2.5 py-2 text-[11px] text-[#0F292E] space-y-1 min-w-0">
                    {repairNoteText && (
                      <p className="break-words">
                        <span className="font-semibold text-[#0B8A93]">Nghiệm thu: </span>
                        <span>{repairNoteText}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums text-slate-600">
                      <span>
                        Vật tư: <strong className="text-[#0F292E]">{formatVND(matCost)}</strong>
                      </span>
                      <span>
                        Công: <strong className="text-[#0F292E]">{formatVND(labCost)}</strong>
                      </span>
                      <span>
                        Tổng: <strong className="text-[#0B8A93]">{formatVND(totCost)}</strong>
                      </span>
                      {report.expenseMonthKey && (
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#B2E5E8] text-[10px] font-semibold text-[#0B8A93]">
                          Kỳ {formatMonthVi(report.expenseMonthKey)}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  report.adminNote &&
                  !isExpanded && (
                    <div className="rounded-lg bg-[#E6F7F8]/70 border border-[#B2E5E8]/80 px-2.5 py-1.5 text-[11px] text-[#0F292E] break-words">
                      <span className="font-semibold text-[#0B8A93]">Ghi chú: </span>
                      <span>{report.adminNote}</span>
                    </div>
                  )
                )}

                {/* Row 6: Actions (No yellow 'Đang xử lý' button) */}
                <div className="pt-1.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {canManage && report.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => setCompletingReport(report)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>Hoàn thành</span>
                      </button>
                    )}

                    {canManage && report.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => setCompletingReport(report)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white border border-[#0FA9B3]/45 hover:bg-[#E6F7F8]/70 text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <Pencil className="w-3 h-3 shrink-0" />
                        <span>Sửa nghiệm thu</span>
                      </button>
                    )}

                    {canManage && report.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => handleOpenNoteEditor(report)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                          isExpanded
                            ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B8A93]'
                            : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                        }`}
                      >
                        {isExpanded ? (
                          <>
                            <X className="w-3 h-3 shrink-0" />
                            <span>Đóng</span>
                          </>
                        ) : (
                          <>
                            <MessageSquareText className="w-3 h-3 shrink-0" />
                            <span>Ghi chú</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {report.roomId && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenRoom ? onOpenRoom(report.roomId) : onNavigate('rooms')
                        }
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white border border-[#0FA9B3]/45 hover:bg-[#E6F7F8]/70 text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <span>Xem phòng</span>
                      </button>
                    )}

                    {canDeleteAny && (
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteReport(report)}
                        title="Xóa báo cáo sự cố"
                        className="min-h-[30px] w-[30px] rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Quick Note Editor (open reports only) */}
                {canManage && isExpanded && report.status !== 'completed' && (
                  <div className="pt-2 border-t border-dashed border-[#B2E5E8] space-y-2 min-w-0">
                    <textarea
                      rows={2}
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      placeholder="Nhập ghi chú phản hồi cho khách thuê..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3] resize-none"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(null)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleSaveNote(report)}
                        className="min-h-[30px] px-3 py-1 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : (
                          <Save className="w-3 h-3 shrink-0" />
                        )}
                        <span>Lưu ghi chú</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <MaintenanceCompletionModal
        report={completingReport}
        buildingLabel={
          completingReport
            ? buildingNameMap.get(completingReport.buildingId) ||
              completingReport.buildingName.replace('Zin Home — ', '')
            : undefined
        }
        onClose={() => setCompletingReport(null)}
        onConfirm={handleConfirmCompletion}
      />

      <DocumentLightbox lightbox={lightbox} onChange={setLightbox} />
    </div>
  );
}
