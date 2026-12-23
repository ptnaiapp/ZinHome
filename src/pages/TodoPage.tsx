import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  DoorOpen,
  FileCheck2,
  Filter,
  ListChecks,
  Loader2,
  MessageSquareText,
  Receipt,
  Search,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_MIN_REPORT_MONTH,
  MaintenanceReport,
  MaintenanceStatus,
  NavTab,
  formatVND,
  getEffectiveBuildingDistrict,
  isAdminOrSuperAdmin,
} from '../types';
import { RoomModalTab } from '../components/RoomActionModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import {
  MaintenanceCompletionModal,
  MaintenanceCompletionPayload,
} from '../components/MaintenanceCompletionModal';
import {
  TodoCategory,
  TodoItem,
  getEffectiveTodoMonth,
  scanSystemTodos,
} from '../lib/todoScanner';

type TodoFilterTab = 'all' | TodoCategory;

interface TodoPageProps {
  onNavigate: (tab: NavTab) => void;
  onOpenRoom: (roomId: string, tab?: RoomModalTab) => void;
  onOpenResidence: (residenceId: string | null, roomId?: string) => void;
  onOpenQuickExcel: (buildingId?: string, monthKey?: string) => void;
}

const BADGE_TONE_CLASSES: Record<TodoItem['badgeTone'], string> = {
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  teal: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

const CATEGORY_ICON_META: Record<
  TodoCategory,
  {
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBoxClass: string;
    activeCardClass: string;
    accentTextClass: string;
  }
> = {
  unpaid: {
    label: 'Phòng chưa thu',
    shortLabel: 'Chưa thu',
    icon: Receipt,
    iconBoxClass: 'bg-amber-50 text-[#D97706] border-amber-200',
    activeCardClass: 'border-[#F59E0B] bg-amber-50/45 ring-1 ring-[#F59E0B]/30',
    accentTextClass: 'text-[#D97706]',
  },
  utility: {
    label: 'Tới kỳ ghi điện nước',
    shortLabel: 'Điện nước',
    icon: Zap,
    iconBoxClass: 'bg-[#E6F7F8] text-[#0FA9B3] border-[#B2E5E8]',
    activeCardClass: 'border-[#0FA9B3] bg-[#E6F7F8]/55 ring-1 ring-[#0FA9B3]/30',
    accentTextClass: 'text-[#0B8A93]',
  },
  maintenance: {
    label: 'Sửa chữa & bảo trì',
    shortLabel: 'Bảo trì',
    icon: Wrench,
    iconBoxClass: 'bg-rose-50 text-rose-600 border-rose-200',
    activeCardClass: 'border-rose-400 bg-rose-50/40 ring-1 ring-rose-300/60',
    accentTextClass: 'text-rose-600',
  },
  documents: {
    label: 'Giấy tờ & hợp đồng',
    shortLabel: 'Giấy tờ',
    icon: FileCheck2,
    iconBoxClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeCardClass: 'border-sky-400 bg-sky-50/45 ring-1 ring-sky-300/60',
    accentTextClass: 'text-sky-700',
  },
};

function formatMonthLabelVi(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `T${m[2]}/${m[1]}`;
}

export function TodoPage({
  onNavigate,
  onOpenRoom,
  onOpenResidence,
  onOpenQuickExcel,
}: TodoPageProps) {
  const {
    activeAccount,
    activePermissions,
    buildings,
    rooms,
    invoices,
    residences,
    roomHistories,
    maintenanceReports,
    updateMaintenanceReportStatus,
    showToast,
  } = useStore();

  const [selectedDistrict, setSelectedDistrict] = useState<string>('all');
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [periodMonth, setPeriodMonth] = useState<string>(() => getEffectiveTodoMonth());
  const [activeFilter, setActiveFilter] = useState<TodoFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [completingReport, setCompletingReport] = useState<MaintenanceReport | null>(null);
  const [noteModalReport, setNoteModalReport] = useState<MaintenanceReport | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [noteStatusDraft, setNoteStatusDraft] = useState<MaintenanceStatus>('in_progress');
  const [savingNote, setSavingNote] = useState(false);

  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canViewRooms = activePermissions.rooms.view;
  const canViewResidence = activePermissions.residence.view;
  const canManageMaintenance =
    isAdmin || activePermissions.rooms.edit || activePermissions.assets.edit;

  const permFlags = useMemo(
    () => ({
      maintenance: isAdmin || canViewRooms || activePermissions.assets.view,
      utility: canViewRooms,
      unpaid: canViewRooms,
      documents: canViewResidence || canViewRooms,
    }),
    [isAdmin, canViewRooms, canViewResidence, activePermissions.assets.view]
  );

  const activeBuildings = useMemo(
    () => buildings.filter((b) => b.status !== 'archived'),
    [buildings]
  );

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return activeBuildings;
    if (selectedDistrict === '__unassigned__') {
      return activeBuildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return activeBuildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [activeBuildings, selectedDistrict]);

  const effectiveBuildingFilter = useMemo(() => {
    if (selectedBuildingId === 'all') return 'all';
    return buildingsInDistrict.some((b) => b.id === selectedBuildingId)
      ? selectedBuildingId
      : 'all';
  }, [buildingsInDistrict, selectedBuildingId]);

  const scopedBuildings = useMemo(() => {
    if (effectiveBuildingFilter !== 'all') {
      return buildingsInDistrict.filter((b) => b.id === effectiveBuildingFilter);
    }
    return buildingsInDistrict;
  }, [buildingsInDistrict, effectiveBuildingFilter]);

  const scanResult = useMemo(
    () =>
      scanSystemTodos({
        buildings: scopedBuildings,
        rooms,
        invoices,
        residences,
        roomHistories,
        maintenanceReports,
        periodMonth,
        buildingIdFilter: effectiveBuildingFilter,
        permissions: permFlags,
      }),
    [
      scopedBuildings,
      rooms,
      invoices,
      residences,
      roomHistories,
      maintenanceReports,
      periodMonth,
      effectiveBuildingFilter,
      permFlags,
    ]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    return scanResult.items.filter((item) => {
      if (activeFilter !== 'all' && item.category !== activeFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = `${item.title} ${item.subtitle} ${item.detail} ${item.buildingName} ${item.roomCode || ''} ${item.badgeText}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [scanResult.items, activeFilter, normalizedQuery]);

  const urgentCount = useMemo(
    () => scanResult.items.filter((i) => i.urgent).length,
    [scanResult.items]
  );

  const unpaidTotalAmount = useMemo(
    () =>
      scanResult.items
        .filter((i) => i.category === 'unpaid')
        .reduce((sum, i) => sum + (i.amount || 0), 0),
    [scanResult.items]
  );

  const handleOpenNoteModal = (report: MaintenanceReport) => {
    setNoteModalReport(report);
    setNoteDraft(report.adminNote || '');
    setNoteStatusDraft(report.status === 'pending' ? 'in_progress' : report.status);
  };

  const handleSaveMaintenanceNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModalReport) return;
    setSavingNote(true);
    try {
      const res = await updateMaintenanceReportStatus({
        reportId: noteModalReport.id,
        status: noteStatusDraft,
        adminNote: noteDraft.trim(),
      });
      if (!res.ok) {
        showToast(res.error || 'Không thể lưu ghi chú xử lý sự cố.');
        return;
      }
      showToast('Đã lưu ghi chú xử lý sự cố.');
      setNoteModalReport(null);
    } finally {
      setSavingNote(false);
    }
  };

  const handleConfirmComplete = async (
    payload: MaintenanceCompletionPayload
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await updateMaintenanceReportStatus({
      reportId: payload.reportId,
      status: 'completed',
      repairNote: payload.repairNote,
      materialCost: payload.materialCost,
      laborCost: payload.laborCost,
      totalCost: payload.totalCost,
      expenseMonthKey: payload.expenseMonthKey,
    });
    if (res.ok) {
      showToast('Đã đánh dấu hoàn thành sự cố & đồng bộ chi phí.');
      setCompletingReport(null);
    }
    return res;
  };

  const filterTabs: Array<{ id: TodoFilterTab; label: string; count: number }> = [
    { id: 'all', label: 'Tất cả', count: scanResult.counts.all },
    { id: 'unpaid', label: 'Chưa thu', count: scanResult.counts.unpaid },
    { id: 'utility', label: 'Điện nước', count: scanResult.counts.utility },
    { id: 'maintenance', label: 'Bảo trì', count: scanResult.counts.maintenance },
    { id: 'documents', label: 'Giấy tờ', count: scanResult.counts.documents },
  ];

  const kpiCards: Array<{
    id: TodoCategory;
    label: string;
    count: number;
    subLabel: string;
  }> = [
    {
      id: 'unpaid',
      label: 'Chưa thu',
      count: scanResult.counts.unpaid,
      subLabel: unpaidTotalAmount > 0 ? formatVND(unpaidTotalAmount) : 'Không có công nợ',
    },
    {
      id: 'utility',
      label: 'Điện nước',
      count: scanResult.counts.utility,
      subLabel: `Thiếu chỉ số ${formatMonthLabelVi(scanResult.periodMonth)}`,
    },
    {
      id: 'maintenance',
      label: 'Bảo trì',
      count: scanResult.counts.maintenance,
      subLabel:
        scanResult.counts.maintenance > 0 ? 'Sự cố chưa hoàn thành' : 'Không có sự cố tồn',
    },
    {
      id: 'documents',
      label: 'Giấy tờ',
      count: scanResult.counts.documents,
      subLabel:
        scanResult.counts.documents > 0 ? 'Tạm trú, CCCD & hợp đồng' : 'Hồ sơ đầy đủ',
    },
  ];

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0FA9B3] to-[#0B8A93] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(15,169,179,0.24)] shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F292E] truncate">
                Việc cần làm
              </h1>
              {scanResult.counts.all > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#B45309] border border-[#F59E0B]/30 text-xs font-bold tabular-nums">
                  {scanResult.counts.all} việc
                </span>
              )}
              {urgentCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold tabular-nums">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {urgentCount} ưu tiên
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">
              Tổng hợp cảnh báo thời gian thực: thu tiền, điện nước, bảo trì và hồ sơ tạm trú kỳ{' '}
              <span className="font-semibold text-[#0B8A93] tabular-nums">
                {formatMonthLabelVi(scanResult.periodMonth)}
              </span>
            </p>
          </div>
        </div>

        {/* Period Picker */}
        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#D9EFF1] shadow-2xs shrink-0 self-start sm:self-auto">
          <Calendar className="w-4 h-4 text-[#0FA9B3] shrink-0" />
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Kỳ xem</span>
          <input
            type="month"
            min={DEFAULT_MIN_REPORT_MONTH}
            value={periodMonth}
            onChange={(e) => setPeriodMonth(getEffectiveTodoMonth(e.target.value))}
            aria-label="Chọn kỳ tháng cần rà soát"
            className="text-xs sm:text-sm font-bold text-[#0F292E] bg-transparent focus:outline-none tabular-nums"
          />
        </label>
      </div>

      {/* District Filter */}
      <DistrictFilterBar
        buildings={activeBuildings}
        selectedDistrict={selectedDistrict}
        onSelectDistrict={(d) => {
          setSelectedDistrict(d);
          setSelectedBuildingId('all');
        }}
        compact
      />

      {/* Building & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-2 min-w-0">
        <div className="relative sm:w-56 shrink-0 min-w-0">
          <Filter className="w-4 h-4 text-[#0FA9B3] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <select
            value={effectiveBuildingFilter}
            onChange={(e) => setSelectedBuildingId(e.target.value)}
            aria-label="Lọc theo tòa nhà"
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-white border border-[#D9EFF1] focus:border-[#0FA9B3] focus:outline-none text-xs sm:text-sm font-semibold text-[#0F292E] truncate"
          >
            <option value="all">Tất cả ({buildingsInDistrict.length})</option>
            {buildingsInDistrict.map((bld) => (
              <option key={bld.id} value={bld.id}>
                {bld.name.replace('Zin Home — ', '')}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo phòng, tòa nhà, tên khách, nội dung..."
            aria-label="Tìm việc cần làm"
            className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-xl bg-white border border-[#D9EFF1] focus:border-[#0FA9B3] focus:outline-none text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact 4-card KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 min-w-0">
        {kpiCards.map((card) => {
          const meta = CATEGORY_ICON_META[card.id];
          const Icon = meta.icon;
          const isSelected = activeFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveFilter(isSelected ? 'all' : card.id)}
              className={`zin-card p-3 sm:p-3.5 text-left transition-all min-w-0 hover:border-[#0FA9B3]/70 ${
                isSelected ? meta.activeCardClass : 'bg-white border-[#D9EFF1]'
              }`}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                    {card.label}
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold leading-none tabular-nums ${
                      card.count > 0 ? meta.accentTextClass : 'text-slate-400'
                    }`}
                  >
                    {card.count}
                  </p>
                </div>
                <span
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconBoxClass}`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 truncate tabular-nums">
                {card.subLabel}
              </p>
            </button>
          );
        })}
      </div>

      {/* Quick Filter Tabs */}
      <div
        role="tablist"
        aria-label="Lọc loại công việc"
        className="flex items-center gap-1.5 flex-nowrap overflow-x-auto pb-1 min-w-0 max-w-full"
      >
        {filterTabs.map((tab) => {
          const active = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveFilter(tab.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                active
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-600 hover:border-[#0FA9B3]/60 hover:text-[#0B8A93]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                  active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Todo Items List */}
      {filteredItems.length === 0 ? (
        <div className="zin-card p-8 sm:p-10 text-center bg-white space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#0F292E]">
            {scanResult.counts.all === 0
              ? 'Không có việc tồn đọng trong kỳ này'
              : 'Không có mục phù hợp với bộ lọc'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            {scanResult.counts.all === 0
              ? `Toàn bộ phòng, chỉ số điện nước, bảo trì và hồ sơ tạm trú kỳ ${formatMonthLabelVi(scanResult.periodMonth)} đã được xử lý.`
              : 'Thử đổi tab phân loại, tòa nhà hoặc xóa từ khóa tìm kiếm để xem thêm cảnh báo khác.'}
          </p>
          {(activeFilter !== 'all' || searchQuery || selectedBuildingId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setActiveFilter('all');
                setSearchQuery('');
                setSelectedBuildingId('all');
              }}
              className="mt-2 inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-[#E6F7F8] hover:bg-[#0FA9B3] text-[#0B8A93] hover:text-white text-xs font-semibold transition-colors"
            >
              Xem tất cả cảnh báo
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 min-w-0">
          {filteredItems.map((item) => {
            const catMeta = CATEGORY_ICON_META[item.category];
            const CatIcon = catMeta.icon;
            const badgeClass = BADGE_TONE_CLASSES[item.badgeTone];

            return (
              <article
                key={item.id}
                className={`zin-card p-3 sm:p-3.5 bg-white min-w-0 border transition-colors hover:border-[#0FA9B3]/60 ${
                  item.urgent ? 'border-l-[3px] border-l-rose-500' : 'border-l-[3px] border-l-[#0FA9B3]/60'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-3 min-w-0">
                  {/* Left: Icon + Content */}
                  <div className="flex items-start gap-2.5 flex-1 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${catMeta.iconBoxClass}`}
                    >
                      <CatIcon className="w-4 h-4" />
                    </span>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-[#0F292E] leading-snug break-words">
                            {item.title}
                          </h3>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap shrink-0 ${badgeClass}`}
                        >
                          {item.badgeText}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed break-words">
                        {item.detail}
                      </p>

                      {/* Metadata & Amount Row */}
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {item.meta && (
                          <span className="font-medium text-slate-600">{item.meta}</span>
                        )}
                        {item.category === 'unpaid' && typeof item.amount === 'number' && (
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#0F292E]">
                            <span>{formatVND(item.amount)}</span>
                            {item.isPromoActive && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[#B45309] text-[10px] font-bold">
                                <Sparkles className="w-2.5 h-2.5" />
                                Giá giảm
                              </span>
                            )}
                          </span>
                        )}
                        {item.category === 'maintenance' && item.report?.adminNote && (
                          <span className="text-[#0B8A93] font-medium truncate max-w-full">
                            Ghi chú: {item.report.adminNote}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right / Bottom: Action Buttons */}
                  <div className="flex items-center flex-wrap sm:justify-end gap-1.5 shrink-0 sm:max-w-[260px] pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    {item.category === 'maintenance' && item.report && (
                      <>
                        {item.roomId && canViewRooms && (
                          <button
                            type="button"
                            onClick={() => onOpenRoom(item.roomId!, 'edit')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <DoorOpen className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                            Mở phòng
                          </button>
                        )}
                        {canManageMaintenance ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenNoteModal(item.report!)}
                              className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-[#B45309] text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                              Ghi chú
                            </button>
                            <button
                              type="button"
                              onClick={() => setCompletingReport(item.report!)}
                              className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Hoàn thành
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate('maintenance_reports')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <Wrench className="w-3.5 h-3.5 shrink-0" />
                            Xem sự cố
                          </button>
                        )}
                      </>
                    )}

                    {item.category === 'utility' && (
                      <>
                        {item.roomId && canViewRooms && (
                          <button
                            type="button"
                            onClick={() => onOpenRoom(item.roomId!, 'edit')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <DoorOpen className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                            Mở phòng
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenQuickExcel(item.buildingId, item.monthKey)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Zap className="w-3.5 h-3.5 shrink-0" />
                          Chốt điện nước
                        </button>
                      </>
                    )}

                    {item.category === 'unpaid' && (
                      <>
                        {item.roomId && canViewRooms && (
                          <button
                            type="button"
                            onClick={() => onOpenRoom(item.roomId!, 'edit')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <DoorOpen className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                            Mở phòng
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenQuickExcel(item.buildingId, item.monthKey)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Zap className="w-3.5 h-3.5 shrink-0" />
                          Chốt & thu
                        </button>
                      </>
                    )}

                    {item.category === 'documents' && (
                      <>
                        {item.roomId && canViewRooms && (
                          <button
                            type="button"
                            onClick={() => onOpenRoom(item.roomId!, 'members')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <DoorOpen className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                            Mở phòng
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (item.residenceId && canViewResidence) {
                              onOpenResidence(item.residenceId, item.roomId);
                            } else if (canViewResidence) {
                              onOpenResidence(null, item.roomId);
                            } else if (item.roomId && canViewRooms) {
                              onOpenRoom(item.roomId, 'members');
                            } else {
                              onNavigate('residence');
                            }
                          }}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                          Cập nhật hồ sơ
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Maintenance Note / Status Modal */}
      {noteModalReport && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !savingNote && setNoteModalReport(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Ghi chú xử lý sự cố"
            onSubmit={handleSaveMaintenanceNote}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#D9EFF1] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0F292E] truncate">
                  Ghi chú xử lý sự cố
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  {noteModalReport.roomCode ? `Phòng ${noteModalReport.roomCode} · ` : ''}
                  {noteModalReport.title}
                </p>
              </div>
              <button
                type="button"
                disabled={savingNote}
                onClick={() => setNoteModalReport(null)}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Trạng thái xử lý
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'pending', label: 'Chờ xử lý' },
                      { id: 'in_progress', label: 'Đang xử lý' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNoteStatusDraft(opt.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        noteStatusDraft === opt.id
                          ? opt.id === 'pending'
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : 'bg-amber-50 border-amber-300 text-[#B45309]'
                          : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="todo-maint-note"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Ghi chú điều phối / lịch thợ
                </label>
                <textarea
                  id="todo-maint-note"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Ví dụ: Đã gọi thợ điện hẹn 14h hôm nay..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] focus:border-[#0FA9B3] focus:outline-none text-sm text-[#0F292E] placeholder:text-slate-400 resize-none"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingNote}
                onClick={() => setNoteModalReport(null)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Lưu ghi chú
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Maintenance Completion Modal */}
      <MaintenanceCompletionModal
        report={completingReport}
        buildingLabel={completingReport?.buildingName.replace('Zin Home — ', '')}
        onClose={() => setCompletingReport(null)}
        onConfirm={handleConfirmComplete}
      />
    </div>
  );
}
