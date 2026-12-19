import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  Pencil,
  Phone,
  Send,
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
  formatVND,
  isAdminOrSuperAdmin,
  isTenantAccount,
} from '../types';
import {
  MAX_IMAGE_FILE_BYTES,
  formatFileSize,
  smartCompressImageFile,
} from '../lib/documentStorage';
import { DocumentLightbox, LightboxState } from '../components/MemberResidenceFields';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import {
  MaintenanceCompletionModal,
  MaintenanceCompletionPayload,
} from '../components/MaintenanceCompletionModal';

const PRIORITY_OPTIONS: MaintenancePriority[] = ['low', 'medium', 'high', 'urgent'];
const STATUS_OPTIONS: MaintenanceStatus[] = ['pending', 'in_progress', 'completed'];
const MAX_REPORT_IMAGES = 4;
const MAX_SINGLE_REPORT_IMAGE_CHARS = 190_000;

function formatDateTimeVi(iso?: string): string {
  if (!iso) return '';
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

export function MaintenanceReportsPage() {
  const {
    activeAccount,
    activePermissions,
    buildings,
    rooms,
    maintenanceReports,
    saveMaintenanceReport,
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

  const tenantBuilding = useMemo(() => {
    if (!isTenant) return null;
    return (
      buildings.find((b) => b.id === activeAccount.linkedBuildingId) || buildings[0] || null
    );
  }, [isTenant, buildings, activeAccount.linkedBuildingId]);

  const tenantRoom = useMemo(() => {
    if (!isTenant) return null;
    return rooms.find((r) => r.id === activeAccount.linkedRoomId) || rooms[0] || null;
  }, [isTenant, rooms, activeAccount.linkedRoomId]);

  // Tenant Create Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<MaintenancePriority>('medium');
  const [images, setImages] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Admin Filter State
  const [buildingFilter, setBuildingFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MaintenanceStatus>('all');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [completingReport, setCompletingReport] = useState<MaintenanceReport | null>(null);

  // Lightbox
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const visibleReports = useMemo(() => {
    const sorted = [...maintenanceReports].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    if (isTenant) return sorted;
    return sorted.filter((r) => {
      if (buildingFilter !== 'all' && r.buildingId !== buildingFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [maintenanceReports, isTenant, buildingFilter, statusFilter]);

  const counts = useMemo(() => {
    const scope = isTenant
      ? maintenanceReports
      : buildingFilter === 'all'
        ? maintenanceReports
        : maintenanceReports.filter((r) => r.buildingId === buildingFilter);
    return {
      total: scope.length,
      pending: scope.filter((r) => r.status === 'pending').length,
      inProgress: scope.filter((r) => r.status === 'in_progress').length,
      completed: scope.filter((r) => r.status === 'completed').length,
    };
  }, [maintenanceReports, isTenant, buildingFilter]);

  const handleSelectImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = MAX_REPORT_IMAGES - images.length;
    if (remaining <= 0) {
      setFormError(`Mỗi báo cáo đính kèm tối đa ${MAX_REPORT_IMAGES} ảnh.`);
      return;
    }

    const chosen = files.slice(0, remaining);
    if (files.length > remaining) {
      showToast(`Chỉ chọn thêm được ${remaining} ảnh (tối đa ${MAX_REPORT_IMAGES} ảnh)`);
    }

    setFormError(null);
    setUploadingImages(true);
    try {
      const nextUrls: string[] = [];
      for (const file of chosen) {
        if (file.size > MAX_IMAGE_FILE_BYTES) {
          throw new Error(
            `Ảnh "${file.name}" vượt quá giới hạn tối đa 200 MB (${formatFileSize(file.size)}).`
          );
        }
        const result = await smartCompressImageFile(file, {
          maxLongEdge: 1280,
          quality: 0.78,
          skipIfUnderBytes: 120 * 1024,
          maxDataUrlChars: MAX_SINGLE_REPORT_IMAGE_CHARS,
        });
        nextUrls.push(result.dataUrl);
      }
      setImages((prev) => [...prev, ...nextUrls].slice(0, MAX_REPORT_IMAGES));
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể nén hoặc đọc ảnh đã chọn.'
      );
    } finally {
      setUploadingImages(false);
    }
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || uploadingImages) return;

    setFormError(null);
    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    if (!cleanTitle) {
      setFormError('Vui lòng nhập tiêu đề sự cố (VD: Vòi nước bị rỉ, máy lạnh không mát).');
      return;
    }
    if (!cleanDesc) {
      setFormError('Vui lòng mô tả chi tiết tình trạng sự cố để đội kỹ thuật xử lý nhanh.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await saveMaintenanceReport({
        title: cleanTitle,
        description: cleanDesc,
        priority,
        images,
      });
      if (!res.ok) {
        setFormError(res.error || 'Không thể gửi báo cáo sự cố. Vui lòng thử lại.');
        return;
      }
      setTitle('');
      setDescription('');
      setPriority('medium');
      setImages([]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSaveNote = async (report: MaintenanceReport) => {
    if (!canManage || updatingId) return;
    const nextNote = draftNotes[report.id] ?? report.adminNote ?? '';
    setUpdatingId(report.id);
    try {
      const res = await updateMaintenanceReportStatus({
        reportId: report.id,
        status: report.status,
        adminNote: nextNote,
      });
      if (!res.ok) {
        showToast(res.error || 'Không thể cập nhật ghi chú báo cáo');
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmCompletion = async (payload: MaintenanceCompletionPayload) => {
    return updateMaintenanceReportStatus({
      reportId: payload.reportId,
      status: 'completed',
      repairNote: payload.repairNote,
      adminNote: payload.repairNote,
      materialCost: payload.materialCost,
      laborCost: payload.laborCost,
      totalCost: payload.totalCost,
      expenseMonthKey: payload.expenseMonthKey,
    });
  };

  const handleRequestDeleteReport = (report: MaintenanceReport) => {
    const hasExpense = (report.totalCost ?? 0) > 0;
    requestDelete({
      title: 'Xóa báo cáo sự cố',
      subtitle: `${report.buildingName}${report.roomCode ? ` · Phòng ${report.roomCode}` : ''}`,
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
      items: report.images.map((url, i) => ({
        url,
        label: `Ảnh ${i + 1} · Phòng ${report.roomCode || '---'}`,
      })),
      index: idx,
    });
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F292E] flex items-center gap-2">
            <Wrench className="w-5 h-5 sm:w-6 sm:h-6 text-[#0FA9B3] shrink-0" />
            <span className="truncate">Báo cáo sự cố & Bảo trì</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isTenant
              ? 'Gửi yêu cầu sửa chữa kèm hình ảnh và theo dõi tiến độ xử lý trực tiếp từ Ban quản lý.'
              : 'Tiếp nhận, phản hồi và cập nhật tiến độ sửa chữa do cư dân gửi lên.'}
          </p>
        </div>
      </div>

      {/* Tenant Room Banner */}
      {isTenant && (
        <div className="rounded-2xl border border-[#B2E5E8] bg-gradient-to-r from-[#E6F7F8] via-white to-[#FEF3C7]/35 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F292E] truncate">
                Phòng {tenantRoom?.code || '---'} · {tenantBuilding?.name || 'Zin Home'}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {tenantBuilding?.address || 'Báo cáo sẽ tự động gắn đúng phòng của bạn'}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#D9EFF1] text-[11px] font-semibold text-[#0B8A93] whitespace-nowrap">
            Khách thuê: {activeAccount.fullName}
          </span>
        </div>
      )}

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5 min-w-0">
        <div className="zin-card p-3.5 min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Tổng báo cáo</p>
          <p className="text-xl sm:text-2xl font-bold text-[#0F292E] mt-1 tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="zin-card p-3.5 min-w-0 border-amber-200/80">
          <p className="text-[11px] sm:text-xs font-medium text-amber-800 truncate">Chờ tiếp nhận</p>
          <p className="text-xl sm:text-2xl font-bold text-[#F59E0B] mt-1 tabular-nums">
            {counts.pending}
          </p>
        </div>
        <div className="zin-card p-3.5 min-w-0 border-[#B2E5E8]">
          <p className="text-[11px] sm:text-xs font-medium text-[#0B8A93] truncate">Đang xử lý</p>
          <p className="text-xl sm:text-2xl font-bold text-[#0FA9B3] mt-1 tabular-nums">
            {counts.inProgress}
          </p>
        </div>
        <div className="zin-card p-3.5 min-w-0 border-emerald-200/80">
          <p className="text-[11px] sm:text-xs font-medium text-emerald-700 truncate">Hoàn thành</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
            {counts.completed}
          </p>
        </div>
      </div>

      {/* Tenant Create Report Form */}
      {isTenant && (
        <form
          onSubmit={(e) => void handleSubmitReport(e)}
          className="zin-card p-4 sm:p-5 space-y-3.5 min-w-0 max-w-full"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#0F292E]">
              Gửi báo cáo sự cố mới
            </h2>
            <span className="text-[11px] text-slate-400">
              Tối đa {MAX_REPORT_IMAGES} ảnh · ≤ 200 MB/ảnh
            </span>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
            <div className="sm:col-span-2 min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tiêu đề sự cố <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Vòi nước bồn rửa bị rỉ, máy lạnh không lạnh..."
                className="w-full min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mức độ ưu tiên
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as MaintenancePriority)}
                className="w-full min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {MAINTENANCE_PRIORITY_META[p].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mô tả chi tiết <span className="text-rose-500">*</span>
            </label>
            <textarea
              required
              rows={3}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi rõ vị trí hư hỏng, thời điểm phát hiện và khung giờ thuận tiện để kỹ thuật ghé sửa..."
              className="w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D9EFF1] text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] resize-y"
            />
          </div>

          {/* Photo Attachments */}
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#0FA9B3]" />
                <span>Hình ảnh sự cố ({images.length}/{MAX_REPORT_IMAGES})</span>
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleSelectImages(e)}
                className="hidden"
              />
              {images.length < MAX_REPORT_IMAGES && (
                <button
                  type="button"
                  disabled={uploadingImages || submitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/70 hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {uploadingImages ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang nén ảnh...</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Thêm ảnh</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {images.map((url, idx) => (
                  <div
                    key={`${idx}-${url.slice(0, 24)}`}
                    className="relative aspect-square rounded-xl overflow-hidden border border-[#D9EFF1] bg-slate-50 group"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          title: 'Xem ảnh đính kèm',
                          items: images.map((u, i) => ({ url: u, label: `Ảnh ${i + 1}` })),
                          index: idx,
                        })
                      }
                      className="w-full h-full block"
                    >
                      <img
                        src={url}
                        alt={`Ảnh sự cố ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      aria-label={`Xóa ảnh ${idx + 1}`}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-[#0F292E]/75 hover:bg-rose-600 text-white inline-flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#D9EFF1] flex justify-end">
            <button
              type="submit"
              disabled={submitting || uploadingImages}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang gửi...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Gửi báo cáo sự cố</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Admin Filters */}
      {!isTenant && (
        <div className="zin-card p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tòa nhà</label>
            <select
              value={buildingFilter}
              onChange={(e) => setBuildingFilter(e.target.value)}
              className="w-full min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả tòa nhà ({buildings.length})</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Trạng thái xử lý
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MaintenanceStatus)}
              className="w-full min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {MAINTENANCE_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Reports List */}
      <div className="space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-[#0F292E]">
            {isTenant ? 'Lịch sử yêu cầu của phòng bạn' : 'Danh sách báo cáo sự cố'}
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {visibleReports.length} báo cáo
          </span>
        </div>

        {visibleReports.length === 0 ? (
          <div className="zin-card p-8 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-[#0F292E]">
              {isTenant ? 'Chưa có báo cáo sự cố nào' : 'Không có báo cáo sự cố phù hợp'}
            </p>
            <p className="text-xs text-slate-500">
              {isTenant
                ? 'Khi phòng có thiết bị cần sửa chữa hoặc bảo trì, hãy gửi báo cáo ở biểu mẫu phía trên.'
                : 'Thử thay đổi bộ lọc tòa nhà hoặc trạng thái xử lý.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3 min-w-0">
            {visibleReports.map((report) => {
              const priorityMeta = MAINTENANCE_PRIORITY_META[report.priority] || MAINTENANCE_PRIORITY_META.medium;
              const statusMeta = MAINTENANCE_STATUS_META[report.status] || MAINTENANCE_STATUS_META.pending;
              const currentDraftNote = draftNotes[report.id] ?? report.adminNote ?? '';
              const hasAdminNoteChange =
                currentDraftNote.trim() !== (report.adminNote || '').trim();
              const canDeleteThis = isTenant
                ? report.reporterAccountId === activeAccount.id && report.status === 'pending'
                : canDeleteAny;

              return (
                <article
                  key={report.id}
                  className="zin-card p-4 sm:p-5 space-y-3 min-w-0 max-w-full overflow-hidden"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${priorityMeta.className}`}
                        >
                          Ưu tiên: {priorityMeta.label}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-[#0F292E] break-words">
                        {report.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="font-medium text-[#0B8A93]">
                          Phòng {report.roomCode || '---'} · {report.buildingName}
                        </span>
                        {!isTenant && (
                          <span className="inline-flex items-center gap-1.5">
                            <span>{report.reporterName}</span>
                            {report.reporterPhone && (
                              <a
                                href={`tel:${report.reporterPhone.replace(/\s+/g, '')}`}
                                className="inline-flex items-center gap-1 text-[#0FA9B3] font-semibold hover:underline"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{report.reporterPhone}</span>
                              </a>
                            )}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{formatDateTimeVi(report.createdAt)}</span>
                        </span>
                      </div>
                    </div>

                    {canDeleteThis && (
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteReport(report)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-500 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed break-words">
                    {report.description}
                  </p>

                  {report.images && report.images.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {report.images.map((url, idx) => (
                        <button
                          key={`${report.id}-img-${idx}`}
                          type="button"
                          onClick={() => openReportLightbox(report, idx)}
                          className="aspect-square rounded-xl overflow-hidden border border-[#D9EFF1] bg-slate-50 hover:border-[#0FA9B3] transition-colors"
                        >
                          <img
                            src={url}
                            alt={`Ảnh báo cáo ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Admin Response Note (Tenant view — real-time from Cloud Firestore) */}
                  {isTenant && (report.repairNote || report.adminNote || '').trim() && (
                    <div className="rounded-xl bg-[#F4FAFB] border border-[#B2E5E8] px-3.5 py-2.5 text-xs space-y-1">
                      <p className="font-bold text-[#0B8A93]">Phản hồi từ Ban quản lý:</p>
                      <p className="text-[#0F292E] whitespace-pre-line leading-relaxed break-words">
                        {(report.repairNote || report.adminNote || '').trim()}
                      </p>
                    </div>
                  )}

                  {/* Manager Completed Remediation & Accounting Summary */}
                  {!isTenant && report.status === 'completed' && (
                    <div className="rounded-xl bg-[#F0FDFA] border border-[#B2E5E8] px-3.5 py-2.5 text-xs space-y-1.5 min-w-0">
                      {(report.repairNote || report.adminNote || '').trim() && (
                        <p className="text-[#0F292E] break-words">
                          <span className="font-bold text-[#0B8A93]">Ghi chú hỏng gì: </span>
                          <span>{(report.repairNote || report.adminNote || '').trim()}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums text-slate-600">
                        <span>
                          Vật tư:{' '}
                          <strong className="text-[#0F292E]">
                            {formatVND(Math.max(0, Number(report.materialCost ?? 0) || 0))}
                          </strong>
                        </span>
                        <span>
                          Công:{' '}
                          <strong className="text-[#0F292E]">
                            {formatVND(Math.max(0, Number(report.laborCost ?? 0) || 0))}
                          </strong>
                        </span>
                        <span>
                          Tổng chi phí:{' '}
                          <strong className="text-[#0B8A93]">
                            {formatVND(
                              Math.max(
                                0,
                                Number(
                                  report.totalCost ??
                                    (Number(report.materialCost ?? 0) || 0) +
                                      (Number(report.laborCost ?? 0) || 0)
                                ) || 0
                              )
                            )}
                          </strong>
                        </span>
                        {report.expenseMonthKey && /^\d{4}-\d{2}$/.test(report.expenseMonthKey) && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#B2E5E8] text-[11px] font-semibold text-[#0B8A93]">
                            Kỳ {report.expenseMonthKey.slice(5)}/{report.expenseMonthKey.slice(0, 4)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Admin Controls (no yellow Đang xử lý button; Hoàn thành opens accounting modal) */}
                  {canManage && (
                    <div className="pt-3 border-t border-[#D9EFF1] space-y-2.5 min-w-0">
                      {report.status !== 'completed' && (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end min-w-0">
                          <div className="sm:col-span-9 min-w-0">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Ghi chú phản hồi cho khách
                            </label>
                            <input
                              type="text"
                              value={currentDraftNote}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({
                                  ...prev,
                                  [report.id]: e.target.value,
                                }))
                              }
                              placeholder="VD: Kỹ thuật sẽ ghé kiểm tra lúc 14h hôm nay..."
                              className="w-full min-w-0 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D9EFF1] text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
                            />
                          </div>

                          <div className="sm:col-span-3 min-w-0">
                            <button
                              type="button"
                              disabled={!hasAdminNoteChange || updatingId === report.id}
                              onClick={() => void handleAdminSaveNote(report)}
                              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#0FA9B3]/50 bg-white hover:bg-[#E6F7F8] disabled:opacity-45 text-[#0B8A93] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              {updatingId === report.id ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Đang lưu...</span>
                                </>
                              ) : (
                                <span>Lưu ghi chú</span>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {report.status !== 'completed' ? (
                          <button
                            type="button"
                            onClick={() => setCompletingReport(report)}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Hoàn thành</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCompletingReport(report)}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-[#0FA9B3]/50 bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5 shrink-0" />
                            <span>Sửa nghiệm thu & chi phí</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <MaintenanceCompletionModal
        report={completingReport}
        onClose={() => setCompletingReport(null)}
        onConfirm={handleConfirmCompletion}
      />

      <DocumentLightbox lightbox={lightbox} onChange={setLightbox} />
    </div>
  );
}
