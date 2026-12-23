import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns3,
  FileCheck2,
  FileText,
  IdCard,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  RESIDENCE_STATUS_LABELS,
  ResidenceOpenTarget,
  ResidenceStatus,
  Room,
  getEffectiveBuildingDistrict,
  getResidenceContractRefs,
  isAdminOrSuperAdmin,
} from '../types';
import { getLocalDocImage } from '../lib/documentStorage';
import { formatDateDDMMYY, formatDatesInTextDDMMYY } from '../lib/dateFormat';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';
import { RoomActionModal } from '../components/RoomActionModal';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from '../components/BulkSelectionBar';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';
import {
  DocumentLightbox,
  LightboxItem,
  LightboxState,
} from '../components/MemberResidenceFields';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

type FilterTab = 'all' | ResidenceStatus;
type ResidenceViewMode = 'tiles' | 'grid';
type ResidenceColKey =
  | 'roomBuilding'
  | 'status'
  | 'cccd'
  | 'phone'
  | 'expiry'
  | 'docs'
  | 'actions';

interface ResidenceColDef {
  key: ResidenceColKey;
  label: string;
  colClass: string;
  headerAlignClass: string;
  widthPx: number;
}

const RESIDENCE_TABLE_COLUMNS: ResidenceColDef[] = [
  {
    key: 'roomBuilding',
    label: 'Phòng / Tòa',
    colClass: 'w-[128px]',
    headerAlignClass: 'text-left',
    widthPx: 128,
  },
  {
    key: 'status',
    label: 'Trạng thái',
    colClass: 'w-[116px]',
    headerAlignClass: 'text-left',
    widthPx: 116,
  },
  {
    key: 'cccd',
    label: 'CCCD',
    colClass: 'w-[122px]',
    headerAlignClass: 'text-left',
    widthPx: 122,
  },
  {
    key: 'phone',
    label: 'SĐT',
    colClass: 'w-[106px]',
    headerAlignClass: 'text-left',
    widthPx: 106,
  },
  {
    key: 'expiry',
    label: 'Hạn',
    colClass: 'w-[96px]',
    headerAlignClass: 'text-center',
    widthPx: 96,
  },
  {
    key: 'docs',
    label: 'Giấy tờ',
    colClass: 'w-[144px]',
    headerAlignClass: 'text-center',
    widthPx: 144,
  },
  {
    key: 'actions',
    label: 'Thao tác',
    colClass: 'w-[92px]',
    headerAlignClass: 'text-center',
    widthPx: 92,
  },
];

const ALL_RESIDENCE_COL_KEYS: ResidenceColKey[] = RESIDENCE_TABLE_COLUMNS.map((c) => c.key);
const COMPACT_RESIDENCE_COL_KEYS: ResidenceColKey[] = ['roomBuilding', 'status', 'phone'];

function readStoredResidenceViewMode(storageKey: string): ResidenceViewMode {
  try {
    const val = window.localStorage.getItem(storageKey);
    return val === 'grid' ? 'grid' : 'tiles';
  } catch {
    return 'tiles';
  }
}

function readStoredResidenceCols(storageKey: string): ResidenceColKey[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [...ALL_RESIDENCE_COL_KEYS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...ALL_RESIDENCE_COL_KEYS];
    const valid = parsed.filter((k): k is ResidenceColKey =>
      ALL_RESIDENCE_COL_KEYS.includes(k as ResidenceColKey)
    );
    return valid.length > 0 ? valid : [...ALL_RESIDENCE_COL_KEYS];
  } catch {
    return [...ALL_RESIDENCE_COL_KEYS];
  }
}

function resolveTableMinWidthClass(totalWidthPx: number): string {
  if (totalWidthPx <= 420) return 'min-w-[380px]';
  if (totalWidthPx <= 540) return 'min-w-[500px]';
  if (totalWidthPx <= 660) return 'min-w-[620px]';
  if (totalWidthPx <= 780) return 'min-w-[740px]';
  if (totalWidthPx <= 900) return 'min-w-[860px]';
  return 'min-w-[960px]';
}

const STATUS_STYLE: Record<ResidenceStatus, string> = {
  unregistered: 'text-rose-700',
  registered: 'text-[#0B8A93]',
  expiring: 'text-amber-700',
};

const STATUS_BADGE_BG: Record<ResidenceStatus, string> = {
  unregistered: 'bg-rose-50 border-rose-200/80 text-rose-700',
  registered: 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]',
  expiring: 'bg-amber-50 border-amber-200/90 text-amber-800',
};

const STATUS_DOT: Record<ResidenceStatus, string> = {
  unregistered: 'bg-rose-600',
  registered: 'bg-[#0FA9B3]',
  expiring: 'bg-[#F59E0B]',
};

interface ResidencePageProps {
  initialResidenceId?: string | null;
  initialRoomId?: string | null;
  initialTarget?: ResidenceOpenTarget | null;
  onConsumeInitial?: () => void;
}

export function ResidencePage({
  initialResidenceId,
  initialRoomId,
  initialTarget,
  onConsumeInitial,
}: ResidencePageProps) {
  const {
    activeAccount,
    buildings,
    rooms,
    residences,
    activePermissions,
    saveResidence,
    deleteResidence,
    deleteResidencesBatch,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canCreate = activePermissions.residence.create;
  const canEdit = activePermissions.residence.edit;
  const canDelete = activePermissions.residence.delete;

  const safeAccountStorageKey = useMemo(
    () => (activeAccount.id || activeAccount.username || 'default').replace(/[^a-zA-Z0-9_-]/g, '_'),
    [activeAccount.id, activeAccount.username]
  );
  const viewModeStorageKey = `zinhome_residence_view_${safeAccountStorageKey}`;
  const colsStorageKey = `zinhome_residence_cols_${safeAccountStorageKey}`;

  const [viewMode, setViewMode] = useState<ResidenceViewMode>(() =>
    readStoredResidenceViewMode(viewModeStorageKey)
  );
  const [visibleCols, setVisibleCols] = useState<ResidenceColKey[]>(() =>
    readStoredResidenceCols(colsStorageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef<HTMLDivElement | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  useEffect(() => {
    setViewMode(readStoredResidenceViewMode(viewModeStorageKey));
    setVisibleCols(readStoredResidenceCols(colsStorageKey));
    setShowColPicker(false);
  }, [viewModeStorageKey, colsStorageKey]);

  useEffect(() => {
    if (!showColPicker) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (colPickerRef.current?.contains(e.target as Node)) return;
      setShowColPicker(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColPicker(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const handleChangeViewMode = (next: ResidenceViewMode) => {
    setViewMode(next);
    if (next !== 'grid') {
      setShowColPicker(false);
    }
    try {
      window.localStorage.setItem(viewModeStorageKey, next);
    } catch {
      // Ignore storage quota errors
    }
  };

  const applyVisibleCols = (next: ResidenceColKey[]) => {
    const normalized = ALL_RESIDENCE_COL_KEYS.filter((k) => next.includes(k));
    const safeNext = normalized.length > 0 ? normalized : [...COMPACT_RESIDENCE_COL_KEYS];
    setVisibleCols(safeNext);
    try {
      window.localStorage.setItem(colsStorageKey, JSON.stringify(safeNext));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleCol = (key: ResidenceColKey) => {
    setVisibleCols((prev) => {
      const exists = prev.includes(key);
      if (exists && prev.length <= 1) return prev;
      const next = exists
        ? prev.filter((k) => k !== key)
        : ALL_RESIDENCE_COL_KEYS.filter((k) => k === key || prev.includes(k));
      try {
        window.localStorage.setItem(colsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const visibleColsSet = useMemo(() => new Set(visibleCols), [visibleCols]);
  const isAllColsVisible = visibleCols.length === ALL_RESIDENCE_COL_KEYS.length;
  const isCompactPresetActive =
    visibleCols.length === COMPACT_RESIDENCE_COL_KEYS.length &&
    COMPACT_RESIDENCE_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const colsWidth = RESIDENCE_TABLE_COLUMNS.reduce(
      (sum, col) => sum + (visibleColsSet.has(col.key) ? col.widthPx : 0),
      156
    );
    return resolveTableMinWidthClass(colsWidth);
  }, [visibleColsSet]);

  const [filter, setFilter] = useState<FilterTab>(
    () => (loadPersistedNavState().resStatus as FilterTab) || 'all'
  );
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().resDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().resBuilding || 'all'
  );

  useEffect(() => {
    updatePersistedNavState({
      resDistrict: selectedDistrict,
      resBuilding: selectedBuildingId,
      resStatus: filter,
    });
  }, [selectedDistrict, selectedBuildingId, filter]);

  // Unified room modal (opens directly on "Thành viên, Xe & Tạm trú" tab)
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  // Compact inline room picker (replaces separate residence creation modal)
  const [showRoomPicker, setShowRoomPicker] = useState(false);
  const [pickerBuildingId, setPickerBuildingId] = useState('');
  const [pickerRoomId, setPickerRoomId] = useState('');

  // Quick-view fullscreen lightbox for CCCD / contract photos on cards
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const buildingMap = useMemo(() => {
    const m = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => m.set(b.id, b));
    return m;
  }, [buildings]);

  const roomMap = useMemo(() => {
    const m = new Map<string, Room>();
    rooms.forEach((r) => m.set(r.id, r));
    return m;
  }, [rooms]);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  const counts = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    const scoped = residences.filter((r) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(r.buildingId)) return false;
      return selectedBuildingId === 'all' || r.buildingId === selectedBuildingId;
    });
    return {
      all: scoped.length,
      unregistered: scoped.filter((r) => r.status === 'unregistered').length,
      registered: scoped.filter((r) => r.status === 'registered').length,
      expiring: scoped.filter((r) => r.status === 'expiring').length,
    };
  }, [residences, buildingsInDistrict, selectedDistrict, selectedBuildingId]);

  const filteredList = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    return residences.filter((r) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(r.buildingId)) return false;
      if (selectedBuildingId !== 'all' && r.buildingId !== selectedBuildingId) return false;
      if (filter !== 'all' && r.status !== filter) return false;
      return true;
    });
  }, [residences, buildingsInDistrict, selectedDistrict, selectedBuildingId, filter]);

  const pickDefaultRoomForBuilding = useCallback(
    (buildingId: string): Room | undefined => {
      const list = rooms.filter((r) => r.buildingId === buildingId);
      return list.find((r) => r.status === 'occupied' || r.status === 'expiring') || list[0];
    },
    [rooms]
  );

  const pickerRooms = useMemo(
    () => rooms.filter((r) => r.buildingId === pickerBuildingId),
    [rooms, pickerBuildingId]
  );

  const openRoomForResidence = useCallback(
    (roomId: string | undefined | null) => {
      if (!roomId || !roomMap.has(roomId)) {
        showToast('Không tìm thấy phòng gắn với hồ sơ này.');
        return;
      }
      setShowRoomPicker(false);
      setActiveRoomId(roomId);
    },
    [roomMap, showToast]
  );

  const handleToggleRoomPicker = () => {
    if (showRoomPicker) {
      setShowRoomPicker(false);
      return;
    }
    const preferredBldId =
      selectedBuildingId !== 'all'
        ? selectedBuildingId
        : buildingsInDistrict[0]?.id || buildings[0]?.id || '';
    const defaultRoom = pickDefaultRoomForBuilding(preferredBldId) || rooms[0];
    setPickerBuildingId(defaultRoom?.buildingId || preferredBldId);
    setPickerRoomId(defaultRoom?.id || '');
    setShowRoomPicker(true);
  };

  useEffect(() => {
    if (!initialTarget && !initialResidenceId && !initialRoomId) return;

    let resolvedRoomId: string | undefined;
    if (initialTarget) {
      if (initialTarget.roomId) {
        resolvedRoomId = initialTarget.roomId;
      } else if (initialTarget.residenceId) {
        resolvedRoomId = residences.find((r) => r.id === initialTarget.residenceId)?.roomId;
      } else if (initialTarget.buildingId) {
        resolvedRoomId = pickDefaultRoomForBuilding(initialTarget.buildingId)?.id;
      }
    } else if (initialRoomId) {
      resolvedRoomId = initialRoomId;
    } else if (initialResidenceId) {
      resolvedRoomId = residences.find((r) => r.id === initialResidenceId)?.roomId;
    }

    if (resolvedRoomId && roomMap.has(resolvedRoomId)) {
      setActiveRoomId(resolvedRoomId);
    }
    onConsumeInitial?.();
  }, [
    initialTarget,
    initialResidenceId,
    initialRoomId,
    residences,
    roomMap,
    pickDefaultRoomForBuilding,
    onConsumeInitial,
  ]);

  const handleOpenSingleDoc = async (title: string, refKey: string) => {
    if (!refKey) {
      showToast('Hồ sơ này chưa tải lên tài liệu');
      return;
    }
    const url = await getLocalDocImage(refKey);
    if (!url) {
      showToast('Không tìm thấy tệp ảnh trên thiết bị này. Vui lòng tải lại ảnh.');
      return;
    }
    setLightbox({ title, items: [{ url, label: title }], index: 0 });
  };

  const handleOpenContractGallery = async (
    title: string,
    refs: string[],
    startIndex = 0
  ) => {
    if (refs.length === 0) {
      showToast('Hồ sơ này chưa tải lên ảnh hợp đồng');
      return;
    }
    const resolved = await Promise.all(
      refs.map(async (ref, idx) => {
        const url = await getLocalDocImage(ref);
        return url
          ? {
              url,
              label: refs.length > 1 ? `Trang ${idx + 1} / ${refs.length}` : title,
            }
          : null;
      })
    );
    const items: LightboxItem[] = resolved.filter(
      (item): item is NonNullable<typeof item> => item !== null
    );
    if (items.length === 0) {
      showToast('Không tìm thấy tệp hợp đồng trên thiết bị này. Vui lòng tải lại ảnh.');
      return;
    }
    setLightbox({
      title,
      items,
      index: Math.max(0, Math.min(startIndex, items.length - 1)),
    });
  };

  const confirmDeleteOrphan = (rec: (typeof residences)[number]) => {
    const confirmName = rec.tenantName.trim() || 'XOA HO SO';
    requestDelete({
      title: 'Xóa hồ sơ tạm trú',
      subtitle: rec.tenantName || undefined,
      description: (
        <>
          Hồ sơ tạm trú của khách <strong>{rec.tenantName || confirmName}</strong> sẽ bị xóa khỏi hệ
          thống.
        </>
      ),
      confirmText: confirmName,
      onConfirm: async () => {
        await deleteResidence(rec.id);
      },
    });
  };

  const activeRoom = activeRoomId ? roomMap.get(activeRoomId) : undefined;
  const activeRoomBuilding = activeRoom ? buildingMap.get(activeRoom.buildingId) : undefined;

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Tạm trú &amp; Giấy tờ
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tình trạng tạm trú và mở trực tiếp tab Thành viên, Xe &amp; Tạm trú của từng phòng để cập nhật giấy tờ.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={handleToggleRoomPicker}
            disabled={rooms.length === 0}
            aria-expanded={showRoomPicker}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {showRoomPicker ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showRoomPicker ? 'Đóng chọn phòng' : 'Thêm hồ sơ tạm trú'}</span>
          </button>
        )}
      </div>

      {/* Inline Room Picker Bar (no separate residence modal) */}
      {canCreate && showRoomPicker && (
        <div className="zin-card p-3.5 sm:p-4 border-[#B2E5E8] bg-[#F4FAFB]/80 space-y-2.5">
          <p className="text-xs font-bold text-[#0F292E]">
            Chọn phòng để thêm hoặc cập nhật tạm trú
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2.5 items-end">
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 truncate mb-1">
                Tòa nhà
              </label>
              <select
                value={pickerBuildingId}
                onChange={(e) => {
                  const bId = e.target.value;
                  setPickerBuildingId(bId);
                  setPickerRoomId(pickDefaultRoomForBuilding(bId)?.id || '');
                }}
                className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 truncate mb-1">
                Phòng
              </label>
              <select
                value={pickerRoomId}
                onChange={(e) => setPickerRoomId(e.target.value)}
                className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
              >
                {pickerRooms.length === 0 ? (
                  <option value="">Chưa có phòng</option>
                ) : (
                  pickerRooms.map((rm) => (
                    <option key={rm.id} value={rm.id}>
                      {rm.code} {rm.tenantName ? `(${rm.tenantName})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            <button
              type="button"
              disabled={!pickerRoomId}
              onClick={() => openRoomForResidence(pickerRoomId)}
              className="col-span-2 sm:col-span-1 min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              Mở phòng
            </button>
          </div>
        </div>
      )}

      {/* District Quick Filter + Filters Row */}
      <div className="space-y-2.5 min-w-0">
        {buildings.length > 0 && (
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={(d) => {
              setSelectedDistrict(d);
              setSelectedBuildingId('all');
            }}
            compact
          />
        )}

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            {(
              [
                { id: 'unregistered', label: 'Chưa đăng ký', count: counts.unregistered },
                { id: 'registered', label: 'Đã đăng ký', count: counts.registered },
                { id: 'expiring', label: 'Sắp hết hạn', count: counts.expiring },
                { id: 'all', label: 'Tất cả hồ sơ', count: counts.all },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                      : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {buildingsInDistrict.length > 0 && (
            <select
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              aria-label="Lọc theo tòa nhà"
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3] min-w-0 max-w-full"
            >
              <option value="all">Tất cả tòa nhà ({buildingsInDistrict.length})</option>
              {buildingsInDistrict.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Display Bar: Select All + Count on left, Column Picker (in Lưới mode) + Icon View Toggle on right */}
        <div className="flex items-center justify-between gap-2 pt-0.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <SelectAllToggleButton
              allSelected={
                filteredList.length > 0 && filteredList.every((r) => selectedIds.has(r.id))
              }
              totalCount={filteredList.length}
              selectedCount={filteredList.filter((r) => selectedIds.has(r.id)).length}
              onToggle={() => {
                const allSel =
                  filteredList.length > 0 && filteredList.every((r) => selectedIds.has(r.id));
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (allSel) filteredList.forEach((r) => next.delete(r.id));
                  else filteredList.forEach((r) => next.add(r.id));
                  return next;
                });
              }}
            />
            <p className="hidden sm:block text-xs text-slate-500 font-medium truncate tabular-nums min-w-0">
              Hiển thị <span className="font-bold text-[#0F292E]">{filteredList.length}</span> hồ sơ
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {viewMode === 'grid' && (
              <div ref={colPickerRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-expanded={showColPicker}
                  aria-label="Ẩn hoặc hiện cột bảng tạm trú"
                  onClick={() => setShowColPicker((prev) => !prev)}
                  className={`h-[40px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showColPicker || !isAllColsVisible
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                  <span>Ẩn/hiện cột</span>
                  {!isAllColsVisible && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                      {visibleCols.length}/{ALL_RESIDENCE_COL_KEYS.length}
                    </span>
                  )}
                </button>

                {showColPicker && (
                  <div
                    role="dialog"
                    aria-label="Chọn cột hiển thị"
                    className="absolute right-0 top-full mt-1.5 z-40 w-[min(310px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-lg p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#0F292E] truncate">
                          Cột hiển thị
                        </span>
                        <span className="text-[11px] font-semibold text-[#0B8A93] tabular-nums shrink-0">
                          ({visibleCols.length}/{ALL_RESIDENCE_COL_KEYS.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowColPicker(false)}
                        aria-label="Đóng bảng chọn cột"
                        className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* One-tap quick presets */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyVisibleCols(COMPACT_RESIDENCE_COL_KEYS)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                          isCompactPresetActive
                            ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                            : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                        }`}
                      >
                        Gọn
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVisibleCols(ALL_RESIDENCE_COL_KEYS)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                          isAllColsVisible
                            ? 'bg-[#0FA9B3] border-[#0B8A93] text-white'
                            : 'bg-[#E6F7F8]/60 border-[#B2E5E8] hover:bg-[#E6F7F8] text-[#0B8A93]'
                        }`}
                      >
                        Hiện tất cả
                      </button>
                    </div>

                    {/* Pinned column notice */}
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] text-slate-600">
                      <Lock className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                      <span className="font-semibold text-[#0F292E]">Họ tên</span>
                      <span>luôn hiển thị &amp; ghim trái</span>
                    </div>

                    {/* Column checkboxes */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {RESIDENCE_TABLE_COLUMNS.map((col) => {
                        const active = visibleColsSet.has(col.key);
                        return (
                          <button
                            key={col.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleCol(col.key)}
                            className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 text-left transition-colors min-w-0 ${
                              active
                                ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                                : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${
                                active
                                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {active && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <span className="truncate">{col.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[10px] text-slate-400 leading-snug pt-1 border-t border-[#E6F2F3]">
                      Tự động lưu theo tài khoản trên thiết bị này.
                    </p>
                  </div>
                )}
              </div>
            )}

            <ViewModeIconToggle
              value={viewMode === 'grid' ? 'table' : 'cards'}
              onChange={(next) => handleChangeViewMode(next === 'table' ? 'grid' : 'tiles')}
              size="sm"
              cardsLabel="Chế độ Ô (2 thẻ/hàng)"
              tableLabel="Chế độ Lưới (bảng Excel)"
              ariaLabel="Chuyển đổi chế độ hiển thị Ô hoặc Lưới"
            />
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      <BulkSelectionBar
        selectedCount={filteredList.filter((r) => selectedIds.has(r.id)).length}
        subtitle="Lưu nhanh đồng bộ hồ sơ lên Cloud hoặc xuất file Excel"
        saving={bulkSaving}
        showSave={canEdit}
        showDelete={isAdmin}
        onClear={() => setSelectedIds(new Set())}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
        onQuickSave={async () => {
          const targets = filteredList.filter((r) => selectedIds.has(r.id));
          if (targets.length === 0 || bulkSaving) return;
          setBulkSaving(true);
          let okCount = 0;
          try {
            for (const rec of targets) {
              const ok = await saveResidence(rec, false);
              if (ok) okCount += 1;
            }
            setSelectedIds(new Set());
            showToast(`Đã lưu nhanh & đồng bộ ${okCount}/${targets.length} hồ sơ tạm trú.`);
          } finally {
            setBulkSaving(false);
          }
        }}
        onExportExcel={() => {
          const targets = filteredList.filter((r) => selectedIds.has(r.id));
          if (targets.length === 0) return;
          const cols: ExcelColumnDef<(typeof filteredList)[number]>[] = [
            { key: 'tenantName', header: 'Họ tên', getValue: (r) => r.tenantName, width: 24 },
          ];
          if (visibleColsSet.has('roomBuilding') || viewMode === 'tiles') {
            cols.push({
              key: 'roomBuilding',
              header: 'Phòng / Tòa',
              getValue: (r) => {
                const shortBld = (buildingMap.get(r.buildingId)?.name || 'Zin Home').replace('Zin Home — ', '');
                return `${r.roomCode} · ${shortBld}`;
              },
              width: 22,
            });
          }
          if (visibleColsSet.has('status') || viewMode === 'tiles') {
            cols.push({
              key: 'status',
              header: 'Trạng thái',
              getValue: (r) => RESIDENCE_STATUS_LABELS[r.status],
              width: 16,
            });
          }
          if (visibleColsSet.has('cccd') || viewMode === 'tiles') {
            cols.push({ key: 'cccd', header: 'CCCD', getValue: (r) => r.cccdNumber || '', width: 16 });
          }
          if (visibleColsSet.has('phone') || viewMode === 'tiles') {
            cols.push({ key: 'phone', header: 'SĐT', getValue: (r) => r.phone || '', width: 14 });
          }
          if (visibleColsSet.has('expiry') || viewMode === 'tiles') {
            cols.push({
              key: 'expiry',
              header: 'Hạn tạm trú',
              getValue: (r) => (r.expiryDate ? formatDateDDMMYY(r.expiryDate) : ''),
              width: 14,
            });
          }
          if (visibleColsSet.has('docs') || viewMode === 'tiles') {
            cols.push({
              key: 'docs',
              header: 'Giấy tờ',
              getValue: (r) => {
                const parts: string[] = [];
                if (r.cccdFrontRef) parts.push('Trước');
                if (r.cccdBackRef) parts.push('Sau');
                const hd = getResidenceContractRefs(r).length;
                if (hd > 0) parts.push(`HĐ(${hd})`);
                return parts.join(', ');
              },
              width: 18,
            });
          }
          cols.push({
            key: 'note',
            header: 'Ghi chú',
            getValue: (r) => (r.note ? formatDatesInTextDDMMYY(r.note) : ''),
            width: 28,
          });
          const res = exportToExcelXlsx({
            rows: targets,
            columns: cols,
            sheetName: 'TamTru',
            filePrefix: 'zinhome-tam-tru',
          });
          if (res.ok) showToast(`Đã xuất ${res.rowCount} hồ sơ ra file ${res.fileName}`);
        }}
      />

      {/* Records List: Tiles (2/row compact) or Excel Grid */}
      {filteredList.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <FileCheck2 className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Không có hồ sơ trong mục này
          </h2>
          <p className="text-sm text-slate-500">
            Chọn bộ lọc khác hoặc mở một phòng để thêm hồ sơ khai báo tạm trú mới.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="zin-card overflow-hidden min-w-0">
          <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
            <table
              className={`w-full table-fixed border-collapse text-left text-xs ${tableMinWidthClass}`}
            >
              <colgroup>
                <col className="w-[34px]" />
                <col className="w-[132px] sm:w-[156px]" />
                {RESIDENCE_TABLE_COLUMNS.map((col) =>
                  visibleColsSet.has(col.key) ? (
                    <col key={col.key} className={col.colClass} />
                  ) : null
                )}
              </colgroup>
              <thead className="sticky top-0 z-20 bg-[#0F292E] text-white">
                <tr>
                  <th className="sticky left-0 top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-center">
                    <ItemCheckbox
                      checked={
                        filteredList.length > 0 && filteredList.every((r) => selectedIds.has(r.id))
                      }
                      onToggle={() => {
                        const allSel =
                          filteredList.length > 0 &&
                          filteredList.every((r) => selectedIds.has(r.id));
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (allSel) filteredList.forEach((r) => next.delete(r.id));
                          else filteredList.forEach((r) => next.add(r.id));
                          return next;
                        });
                      }}
                      ariaLabel="Chọn tất cả hồ sơ tạm trú"
                    />
                  </th>
                  <th className="sticky left-[34px] top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap">
                    Họ tên
                  </th>
                  {RESIDENCE_TABLE_COLUMNS.map((col) =>
                    visibleColsSet.has(col.key) ? (
                      <th
                        key={col.key}
                        className={`border-b border-r last:border-r-0 border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap ${col.headerAlignClass}`}
                      >
                        {col.label}
                      </th>
                    ) : null
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6F2F3]">
                {filteredList.map((rec) => {
                  const bld = buildingMap.get(rec.buildingId);
                  const shortBld = (bld?.name || 'Zin Home').replace('Zin Home — ', '');
                  const contractList = getResidenceContractRefs(rec);
                  const hasRoom = roomMap.has(rec.roomId);
                  const isSelected = selectedIds.has(rec.id);

                  return (
                    <tr
                      key={rec.id}
                      onClick={() => {
                        if (hasRoom) openRoomForResidence(rec.roomId);
                      }}
                      className={`group transition-colors ${
                        hasRoom ? 'cursor-pointer' : ''
                      } ${isSelected ? 'bg-[#E6F7F8]/60' : 'bg-white even:bg-[#F9FCFD] hover:bg-[#EDF8F9]'}`}
                    >
                      <td
                        className={`sticky left-0 z-10 border-r border-[#D9EFF1] px-1.5 py-2 text-center align-middle ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ItemCheckbox
                          checked={isSelected}
                          onToggle={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(rec.id)) next.delete(rec.id);
                              else next.add(rec.id);
                              return next;
                            })
                          }
                          ariaLabel={`Chọn ${rec.tenantName}`}
                        />
                      </td>
                      {/* Pinned Left: Họ tên */}
                      <td
                        className={`sticky left-[34px] z-10 border-r border-[#D9EFF1] px-1.5 py-2 align-middle transition-colors ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className="font-bold text-[#0F292E] truncate leading-tight"
                            title={rec.tenantName}
                          >
                            {rec.tenantName || 'Chưa đặt tên'}
                          </p>
                          {rec.note && (
                            <p
                              className="text-[10px] text-slate-400 truncate leading-tight mt-0.5"
                              title={formatDatesInTextDDMMYY(rec.note)}
                            >
                              {formatDatesInTextDDMMYY(rec.note)}
                            </p>
                          )}
                        </div>
                      </td>

                      {visibleColsSet.has('roomBuilding') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle truncate text-slate-700"
                          title={`Phòng ${rec.roomCode} · ${shortBld}`}
                        >
                          <span className="font-semibold text-[#0F292E]">{rec.roomCode}</span>
                          <span className="text-slate-400"> · {shortBld}</span>
                        </td>
                      )}

                      {visibleColsSet.has('status') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle">
                          <span
                            className={`inline-flex items-center gap-1 max-w-full text-[11px] font-semibold whitespace-nowrap ${STATUS_STYLE[rec.status]}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[rec.status]}`}
                            />
                            <span className="truncate">{RESIDENCE_STATUS_LABELS[rec.status]}</span>
                          </span>
                        </td>
                      )}

                      {visibleColsSet.has('cccd') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle tabular-nums text-slate-700 truncate"
                          title={rec.cccdNumber || undefined}
                        >
                          {rec.cccdNumber || <span className="text-slate-300">—</span>}
                        </td>
                      )}

                      {visibleColsSet.has('phone') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle tabular-nums text-slate-700 truncate"
                          title={rec.phone || undefined}
                        >
                          {rec.phone || <span className="text-slate-300">—</span>}
                        </td>
                      )}

                      {visibleColsSet.has('expiry') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center tabular-nums text-slate-700 whitespace-nowrap">
                          {rec.expiryDate ? (
                            formatDateDDMMYY(rec.expiryDate)
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      )}

                      {visibleColsSet.has('docs') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              title="Xem CCCD mặt trước"
                              onClick={() =>
                                void handleOpenSingleDoc(
                                  `CCCD mặt trước — ${rec.tenantName}`,
                                  rec.cccdFrontRef
                                )
                              }
                              className={`h-6 px-1.5 rounded-md border text-[10px] font-semibold transition-colors whitespace-nowrap ${
                                rec.cccdFrontRef
                                  ? 'border-[#B2E5E8] bg-[#E6F7F8]/70 text-[#0B8A93] hover:bg-[#E6F7F8]'
                                  : 'border-dashed border-slate-200 text-slate-400 hover:bg-slate-50'
                              }`}
                            >
                              Trước
                            </button>
                            <button
                              type="button"
                              title="Xem CCCD mặt sau"
                              onClick={() =>
                                void handleOpenSingleDoc(
                                  `CCCD mặt sau — ${rec.tenantName}`,
                                  rec.cccdBackRef
                                )
                              }
                              className={`h-6 px-1.5 rounded-md border text-[10px] font-semibold transition-colors whitespace-nowrap ${
                                rec.cccdBackRef
                                  ? 'border-[#B2E5E8] bg-[#E6F7F8]/70 text-[#0B8A93] hover:bg-[#E6F7F8]'
                                  : 'border-dashed border-slate-200 text-slate-400 hover:bg-slate-50'
                              }`}
                            >
                              Sau
                            </button>
                            <button
                              type="button"
                              title="Xem hợp đồng"
                              onClick={() =>
                                void handleOpenContractGallery(
                                  `Hợp đồng thuê — ${rec.roomCode}`,
                                  contractList,
                                  0
                                )
                              }
                              className={`h-6 px-1.5 rounded-md border text-[10px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                                contractList.length > 0
                                  ? 'border-[#F59E0B]/40 bg-amber-50 text-amber-800 hover:bg-amber-100/80'
                                  : 'border-dashed border-slate-200 text-slate-400 hover:bg-slate-50'
                              }`}
                            >
                              {contractList.length > 1 ? `HĐ(${contractList.length})` : 'HĐ'}
                            </button>
                          </div>
                        </td>
                      )}

                      {visibleColsSet.has('actions') && (
                        <td
                          className="px-1.5 py-2 align-middle text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            {hasRoom ? (
                              <button
                                type="button"
                                onClick={() => openRoomForResidence(rec.roomId)}
                                className="h-7 px-2 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
                              >
                                {canEdit ? 'Cập nhật' : 'Xem'}
                              </button>
                            ) : canDelete ? (
                              <button
                                type="button"
                                onClick={() => confirmDeleteOrphan(rec)}
                                aria-label={`Xóa hồ sơ ${rec.tenantName}`}
                                className="h-7 px-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3 shrink-0" />
                                <span>Xóa</span>
                              </button>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:gap-2.5 min-w-0 w-full">
          {filteredList.map((rec) => {
            const bld = buildingMap.get(rec.buildingId);
            const shortBld = (bld?.name || 'Zin Home').replace('Zin Home — ', '');
            const contractList = getResidenceContractRefs(rec);
            const hasRoom = roomMap.has(rec.roomId);
            const isSelected = selectedIds.has(rec.id);
            return (
              <article
                key={rec.id}
                className={`zin-card p-2 sm:p-3 flex flex-col justify-between gap-2 min-w-0 transition-colors ${
                  isSelected ? 'bg-[#E6F7F8]/45 border-[#0FA9B3] ring-1 ring-[#0FA9B3]/30' : ''
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-start justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <ItemCheckbox
                        checked={isSelected}
                        onToggle={() =>
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(rec.id)) next.delete(rec.id);
                            else next.add(rec.id);
                            return next;
                          })
                        }
                        ariaLabel={`Chọn ${rec.tenantName}`}
                      />
                      <h3
                        className="text-xs sm:text-sm font-bold text-[#0F292E] truncate leading-tight min-w-0 flex-1"
                        title={rec.tenantName}
                      >
                        {rec.tenantName}
                      </h3>
                    </div>
                    <span
                      className={`px-1.5 sm:px-2 py-0.5 rounded-md sm:rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 leading-tight ${STATUS_BADGE_BG[rec.status]}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[rec.status]}`}
                      />
                      <span>{RESIDENCE_STATUS_LABELS[rec.status]}</span>
                    </span>
                  </div>

                  <p
                    className="text-[11px] text-slate-500 truncate leading-tight"
                    title={`Phòng ${rec.roomCode} · ${shortBld}`}
                  >
                    <span className="font-semibold text-slate-800">{rec.roomCode}</span> ·{' '}
                    {shortBld}
                  </p>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 tabular-nums leading-tight min-w-0 pt-0.5">
                    <span className="truncate min-w-0" title={rec.cccdNumber || undefined}>
                      CCCD:{' '}
                      <span className="font-medium text-slate-800">
                        {rec.cccdNumber || 'Chưa có'}
                      </span>
                    </span>
                    <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="truncate min-w-0">
                      SĐT: <span className="font-medium text-slate-800">{rec.phone || '—'}</span>
                    </span>
                    {rec.expiryDate && (
                      <>
                        <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="truncate min-w-0">
                          Hạn:{' '}
                          <span className="font-medium text-slate-800">
                            {formatDateDDMMYY(rec.expiryDate)}
                          </span>
                        </span>
                      </>
                    )}
                  </div>

                  {rec.note && (
                    <p
                      className="text-[10px] sm:text-[11px] text-slate-500 line-clamp-1 leading-tight"
                      title={formatDatesInTextDDMMYY(rec.note)}
                    >
                      {formatDatesInTextDDMMYY(rec.note)}
                    </p>
                  )}
                </div>

                {/* Compact Document View & Actions */}
                <div className="pt-1.5 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 min-w-0">
                  <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1 min-w-0">
                    <button
                      type="button"
                      title="Xem CCCD mặt trước"
                      onClick={() =>
                        void handleOpenSingleDoc(
                          `CCCD mặt trước — ${rec.tenantName}`,
                          rec.cccdFrontRef
                        )
                      }
                      className={`h-7 sm:h-8 px-1 sm:px-2 rounded-md sm:rounded-lg border text-[10px] sm:text-[11px] font-medium inline-flex items-center justify-center gap-0.5 sm:gap-1 transition-colors whitespace-nowrap min-w-0 ${
                        rec.cccdFrontRef
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <IdCard className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#0FA9B3] shrink-0 hidden sm:inline" />
                      <span className="truncate">Trước</span>
                    </button>
                    <button
                      type="button"
                      title="Xem CCCD mặt sau"
                      onClick={() =>
                        void handleOpenSingleDoc(
                          `CCCD mặt sau — ${rec.tenantName}`,
                          rec.cccdBackRef
                        )
                      }
                      className={`h-7 sm:h-8 px-1 sm:px-2 rounded-md sm:rounded-lg border text-[10px] sm:text-[11px] font-medium inline-flex items-center justify-center gap-0.5 sm:gap-1 transition-colors whitespace-nowrap min-w-0 ${
                        rec.cccdBackRef
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <IdCard className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#0FA9B3] shrink-0 hidden sm:inline" />
                      <span className="truncate">Sau</span>
                    </button>
                    <button
                      type="button"
                      title="Xem hợp đồng"
                      onClick={() =>
                        void handleOpenContractGallery(
                          `Hợp đồng thuê — ${rec.roomCode}`,
                          contractList,
                          0
                        )
                      }
                      className={`h-7 sm:h-8 px-1 sm:px-2 rounded-md sm:rounded-lg border text-[10px] sm:text-[11px] font-medium inline-flex items-center justify-center gap-0.5 sm:gap-1 transition-colors whitespace-nowrap tabular-nums min-w-0 ${
                        contractList.length > 0
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <FileText className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#0FA9B3] shrink-0 hidden sm:inline" />
                      <span className="truncate">
                        {contractList.length > 1 ? `HĐ(${contractList.length})` : 'HĐ'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 min-w-0">
                    {!hasRoom && canDelete && (
                      <button
                        type="button"
                        onClick={() => confirmDeleteOrphan(rec)}
                        aria-label={`Xóa hồ sơ ${rec.tenantName}`}
                        className="flex-1 sm:flex-none h-7 sm:h-8 px-2 rounded-md sm:rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3 shrink-0" />
                        <span>Xóa</span>
                      </button>
                    )}
                    {hasRoom && (
                      <button
                        type="button"
                        onClick={() => openRoomForResidence(rec.roomId)}
                        className="flex-1 sm:flex-none h-7 sm:h-8 px-2 sm:px-2.5 rounded-md sm:rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-[11px] font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap"
                      >
                        {canEdit ? 'Cập nhật' : 'Xem'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Unified Room Detail Modal (opens directly on Thành viên, Xe & Tạm trú) */}
      {activeRoom && activeRoomBuilding && (
        <RoomActionModal
          key={activeRoom.id}
          room={activeRoom}
          building={activeRoomBuilding}
          initialTab="members"
          onClose={() => setActiveRoomId(null)}
        />
      )}

      {/* Shared Fullscreen Document Lightbox Viewer */}
      <DocumentLightbox lightbox={lightbox} onChange={setLightbox} />

      {/* Bulk Delete Confirm Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && isAdmin}
        title="Xác nhận xóa hồ sơ tạm trú đã chọn"
        entityLabel="hồ sơ tạm trú"
        items={filteredList
          .filter((r) => selectedIds.has(r.id))
          .map((r) => ({
            id: r.id,
            label: r.tenantName,
            sublabel: `P.${r.roomCode} · ${(buildingMap.get(r.buildingId)?.name || 'Zin Home').replace('Zin Home — ', '')}`,
          }))}
        note="Trạng thái tạm trú gắn trên thành viên phòng tương ứng cũng sẽ được gỡ bỏ đồng bộ."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const targets = filteredList.filter((r) => selectedIds.has(r.id));
          if (targets.length === 0) return;
          const res = await deleteResidencesBatch(targets.map((r) => r.id));
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa hồ sơ tạm trú đã chọn.');
          }
          setSelectedIds(new Set());
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}
