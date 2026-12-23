import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Columns3,
  Copy,
  DoorClosed,
  Edit3,
  Lock,
  Package,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  AssetCondition,
  AssetItem,
  AssetScope,
  Building,
  Room,
  isAdminOrSuperAdmin,
} from '../types';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { AssetGroupCard } from '../components/AssetGroupCard';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import { CopyRoomAssetsModal } from '../components/CopyRoomAssetsModal';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';
import {
  BulkSelectionBar,
  ItemCheckbox,
  SelectAllToggleButton,
} from '../components/BulkSelectionBar';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';

function formatRoomAssetTitle(code: string): string {
  const clean = code.trim();
  if (!clean) return 'Phòng';
  if (/^(phòng|p\.|p\s)/i.test(clean)) return clean;
  if (/^\d{1,3}\s*-\s*/.test(clean) || /mặt bằng|kiot|shophouse/i.test(clean)) {
    return clean;
  }
  return `Phòng ${clean}`;
}

interface StatusBadgeInfo {
  dotClass: string;
  label: string;
  labelClass: string;
  tileClass: string;
}

function getAssetGroupStatusInfo(items: AssetItem[]): StatusBadgeInfo {
  if (items.length === 0) {
    return {
      dotClass: 'bg-slate-300',
      label: 'Chưa có',
      labelClass: 'text-slate-400',
      tileClass: 'bg-white border-[#D9EFF1] hover:border-[#0FA9B3] hover:bg-[#F4FAFB]',
    };
  }
  const brokenCount = items.filter((a) => a.condition === 'broken').length;
  if (brokenCount > 0) {
    return {
      dotClass: 'bg-rose-500',
      label: `${brokenCount} hư hỏng`,
      labelClass: 'text-rose-600',
      tileClass:
        'bg-rose-50/40 border-rose-200 hover:border-rose-400 hover:bg-rose-50/70',
    };
  }
  const maintenanceCount = items.filter((a) => a.condition === 'maintenance').length;
  if (maintenanceCount > 0) {
    return {
      dotClass: 'bg-[#F59E0B]',
      label: `${maintenanceCount} bảo trì`,
      labelClass: 'text-amber-700',
      tileClass:
        'bg-amber-50/40 border-amber-200 hover:border-[#F59E0B] hover:bg-amber-50/70',
    };
  }
  return {
    dotClass: 'bg-[#0FA9B3]',
    label: 'Tốt',
    labelClass: 'text-[#0B8A93]',
    tileClass: 'bg-white border-[#D9EFF1] hover:border-[#0FA9B3] hover:bg-[#F4FAFB]',
  };
}

type AssetsViewMode = 'tiles' | 'grid';

type AssetTableColumnKey =
  | 'building'
  | 'types'
  | 'units'
  | 'status'
  | 'summary'
  | 'note'
  | 'actions';

interface AssetTableColumnDef {
  key: AssetTableColumnKey;
  label: string;
  colClass: string;
  minWidthPx: number;
  headerAlignClass: string;
  cellAlignClass: string;
}

const ASSET_TABLE_COLUMNS: AssetTableColumnDef[] = [
  {
    key: 'building',
    label: 'Tòa nhà',
    colClass: 'w-[104px]',
    minWidthPx: 104,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'types',
    label: 'Số loại',
    colClass: 'w-[64px]',
    minWidthPx: 64,
    headerAlignClass: 'text-center',
    cellAlignClass: 'text-center',
  },
  {
    key: 'units',
    label: 'Tổng món',
    colClass: 'w-[74px]',
    minWidthPx: 74,
    headerAlignClass: 'text-center',
    cellAlignClass: 'text-center',
  },
  {
    key: 'status',
    label: 'Tình trạng',
    colClass: 'w-[102px]',
    minWidthPx: 102,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'summary',
    label: 'Danh sách tóm tắt',
    colClass: 'w-[196px]',
    minWidthPx: 196,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'note',
    label: 'Ghi chú',
    colClass: 'w-[144px]',
    minWidthPx: 144,
    headerAlignClass: 'text-left',
    cellAlignClass: 'text-left',
  },
  {
    key: 'actions',
    label: 'Thao tác',
    colClass: 'w-[108px]',
    minWidthPx: 108,
    headerAlignClass: 'text-center',
    cellAlignClass: 'text-center',
  },
];

const ALL_ASSET_COL_KEYS: AssetTableColumnKey[] = ASSET_TABLE_COLUMNS.map((c) => c.key);
const COMPACT_ASSET_COL_KEYS: AssetTableColumnKey[] = ['types', 'units', 'status'];
const ASSETS_VIEW_STORAGE_KEY = 'zinhome_assets_view_v1';

function getAssetsColsStorageKey(accountIdOrName?: string): string {
  const safe = (accountIdOrName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `zinhome_assets_cols_${safe}`;
}

function loadVisibleAssetCols(storageKey: string): AssetTableColumnKey[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return ALL_ASSET_COL_KEYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ALL_ASSET_COL_KEYS;
    const allowed = new Set<AssetTableColumnKey>(ALL_ASSET_COL_KEYS);
    const valid = parsed.filter(
      (k): k is AssetTableColumnKey => typeof k === 'string' && allowed.has(k as AssetTableColumnKey)
    );
    return ALL_ASSET_COL_KEYS.filter((k) => valid.includes(k));
  } catch {
    return ALL_ASSET_COL_KEYS;
  }
}

export function AssetsPage() {
  const {
    buildings,
    rooms,
    assets,
    activeAccount,
    activePermissions,
    saveAssetsBatch,
    deleteAssetScopesBatch,
    showToast,
  } = useStore();
  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canBulkCopyAssets = isAdmin;
  const canEditAssets = activePermissions.assets.edit || isAdmin;

  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().astBuilding || 'all'
  );
  const [scopeFilter, setScopeFilter] = useState<'all' | AssetScope>(
    () => (loadPersistedNavState().astScope as 'all' | AssetScope) || 'all'
  );
  const [conditionFilter, setConditionFilter] = useState<'all' | AssetCondition>(
    () => (loadPersistedNavState().astCond as 'all' | AssetCondition) || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedBuildings, setCollapsedBuildings] = useState<Record<string, boolean>>({});
  const [expandedCommonBuildings, setExpandedCommonBuildings] = useState<
    Record<string, boolean>
  >({});
  const [activeRoomModal, setActiveRoomModal] = useState<{
    building: Building;
    room: Room;
  } | null>(null);
  const [activeCommonModalBuildingId, setActiveCommonModalBuildingId] = useState<string | null>(
    null
  );
  const [copyModalState, setCopyModalState] = useState<{
    open: boolean;
    sourceRoomId?: string;
    buildingId?: string;
    targetRoomId?: string;
  }>({ open: false });

  const [assetsViewMode, setAssetsViewMode] = useState<AssetsViewMode>(() => {
    try {
      return window.localStorage.getItem(ASSETS_VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'tiles';
    } catch {
      return 'tiles';
    }
  });
  const assetsColsStorageKey = useMemo(
    () => getAssetsColsStorageKey(activeAccount?.id || activeAccount?.username),
    [activeAccount?.id, activeAccount?.username]
  );
  const [visibleAssetCols, setVisibleAssetCols] = useState<AssetTableColumnKey[]>(() =>
    loadVisibleAssetCols(getAssetsColsStorageKey(activeAccount?.id || activeAccount?.username))
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  useEffect(() => {
    setVisibleAssetCols(loadVisibleAssetCols(assetsColsStorageKey));
  }, [assetsColsStorageKey]);

  useEffect(() => {
    if (!showColPicker) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (colPickerRef.current && !colPickerRef.current.contains(event.target as Node)) {
        setShowColPicker(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowColPicker(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const applyVisibleAssetCols = useCallback(
    (next: AssetTableColumnKey[]) => {
      const normalized = ALL_ASSET_COL_KEYS.filter((k) => next.includes(k));
      setVisibleAssetCols(normalized);
      try {
        window.localStorage.setItem(assetsColsStorageKey, JSON.stringify(normalized));
      } catch {
        // Ignore storage errors in restricted environments
      }
    },
    [assetsColsStorageKey]
  );

  const toggleAssetCol = useCallback(
    (key: AssetTableColumnKey) => {
      const exists = visibleAssetCols.includes(key);
      const next = exists
        ? visibleAssetCols.filter((k) => k !== key)
        : [...visibleAssetCols, key];
      applyVisibleAssetCols(next);
    },
    [visibleAssetCols, applyVisibleAssetCols]
  );

  const visibleAssetColsSet = useMemo(
    () => new Set<AssetTableColumnKey>(visibleAssetCols),
    [visibleAssetCols]
  );
  const isAllAssetColsVisible = visibleAssetCols.length === ALL_ASSET_COL_KEYS.length;
  const isCompactAssetPresetActive =
    visibleAssetCols.length === COMPACT_ASSET_COL_KEYS.length &&
    COMPACT_ASSET_COL_KEYS.every((k) => visibleAssetColsSet.has(k));

  const assetsTableMinWidthClass = useMemo(() => {
    const total =
      126 +
      ASSET_TABLE_COLUMNS.reduce(
        (sum, col) => (visibleAssetColsSet.has(col.key) ? sum + col.minWidthPx : sum),
        0
      );
    if (total <= 260) return 'min-w-[260px] sm:min-w-[290px]';
    if (total <= 380) return 'min-w-[366px] sm:min-w-[396px]';
    if (total <= 490) return 'min-w-[478px] sm:min-w-[508px]';
    if (total <= 600) return 'min-w-[590px] sm:min-w-[620px]';
    if (total <= 720) return 'min-w-[710px] sm:min-w-[740px]';
    if (total <= 820) return 'min-w-[810px] sm:min-w-[840px]';
    return 'min-w-[918px] sm:min-w-[948px]';
  }, [visibleAssetColsSet]);

  const handleChangeAssetsViewMode = (nextMode: AssetsViewMode) => {
    setAssetsViewMode(nextMode);
    if (nextMode !== 'grid') setShowColPicker(false);
    try {
      window.localStorage.setItem(ASSETS_VIEW_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  useEffect(() => {
    updatePersistedNavState({
      astBuilding: selectedBuildingId,
      astScope: scopeFilter,
      astCond: conditionFilter,
    });
  }, [selectedBuildingId, scopeFilter, conditionFilter]);

  useEffect(() => {
    if (
      selectedBuildingId !== 'all' &&
      buildings.length > 0 &&
      !buildings.some((b) => b.id === selectedBuildingId)
    ) {
      setSelectedBuildingId('all');
    }
  }, [buildings, selectedBuildingId]);

  useEffect(() => {
    if (!activeRoomModal && !activeCommonModalBuildingId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveRoomModal(null);
        setActiveCommonModalBuildingId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeRoomModal, activeCommonModalBuildingId]);

  const toggleBuildingCollapse = (buildingId: string) => {
    setCollapsedBuildings((prev) => ({
      ...prev,
      [buildingId]: !prev[buildingId],
    }));
  };

  const toggleCommonExpanded = (buildingId: string) => {
    setExpandedCommonBuildings((prev) => ({
      ...prev,
      [buildingId]: !prev[buildingId],
    }));
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Group rooms and assets by building
  const buildingSections = useMemo(() => {
    const targetBuildings =
      selectedBuildingId === 'all'
        ? buildings
        : buildings.filter((b) => b.id === selectedBuildingId);

    return targetBuildings
      .map((bld) => {
        const bldAssets = assets.filter((a) => a.buildingId === bld.id);
        const commonAssets = bldAssets.filter((a) => a.scope === 'building');
        const commonUnits = commonAssets.reduce(
          (sum, a) => sum + (Number.isFinite(Number(a.quantity)) ? Math.max(0, Math.floor(Number(a.quantity))) : 0),
          0
        );
        const bldRooms = rooms
          .filter((r) => r.buildingId === bld.id)
          .sort((a, b) =>
            a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' })
          );

        const matchesCommonSearch =
          !normalizedQuery ||
          bld.name.toLowerCase().includes(normalizedQuery) ||
          'tài sản chung tòa nhà'.includes(normalizedQuery) ||
          commonAssets.some(
            (a) =>
              a.name.toLowerCase().includes(normalizedQuery) ||
              a.category.toLowerCase().includes(normalizedQuery)
          );

        const matchesCommonCondition =
          conditionFilter === 'all' ||
          commonAssets.some((a) => a.condition === conditionFilter);

        const showCommonBlock =
          (scopeFilter === 'all' || scopeFilter === 'building') &&
          matchesCommonSearch &&
          matchesCommonCondition;

        const visibleRooms =
          scopeFilter === 'all' || scopeFilter === 'room'
            ? bldRooms
                .map((rm) => {
                  const rmAssets = bldAssets.filter(
                    (a) => a.scope === 'room' && a.roomId === rm.id
                  );
                  const rmUnits = rmAssets.reduce(
                    (sum, a) => sum + (Number.isFinite(Number(a.quantity)) ? Math.max(0, Math.floor(Number(a.quantity))) : 0),
                    0
                  );
                  return {
                    room: rm,
                    assets: rmAssets,
                    totalUnits: rmUnits,
                    statusInfo: getAssetGroupStatusInfo(rmAssets),
                  };
                })
                .filter(({ room: rm, assets: rmAssets }) => {
                  const matchesCondition =
                    conditionFilter === 'all' ||
                    rmAssets.some((a) => a.condition === conditionFilter);
                  if (!matchesCondition) return false;

                  if (!normalizedQuery) return true;
                  return (
                    rm.code.toLowerCase().includes(normalizedQuery) ||
                    (rm.tenantName || '').toLowerCase().includes(normalizedQuery) ||
                    bld.name.toLowerCase().includes(normalizedQuery) ||
                    rmAssets.some(
                      (a) =>
                        a.name.toLowerCase().includes(normalizedQuery) ||
                        a.category.toLowerCase().includes(normalizedQuery)
                    )
                  );
                })
            : [];

        const totalAssetRows = bldAssets.length;
        const totalAssetUnits = bldAssets.reduce(
          (sum, a) => sum + (Number.isFinite(Number(a.quantity)) ? Math.max(0, Math.floor(Number(a.quantity))) : 0),
          0
        );
        const maintenanceCount = bldAssets.filter(
          (a) => a.condition === 'maintenance'
        ).length;
        const brokenCount = bldAssets.filter((a) => a.condition === 'broken').length;

        return {
          building: bld,
          commonAssets,
          commonUnits,
          commonStatusInfo: getAssetGroupStatusInfo(commonAssets),
          showCommonBlock,
          visibleRooms,
          totalAssetRows,
          totalAssetUnits,
          maintenanceCount,
          brokenCount,
          hasAnyVisibleCard: showCommonBlock || visibleRooms.length > 0,
        };
      })
      .filter((sec) => {
        if (conditionFilter !== 'all' || normalizedQuery) {
          return sec.hasAnyVisibleCard;
        }
        return true;
      });
  }, [
    buildings,
    rooms,
    assets,
    selectedBuildingId,
    scopeFilter,
    conditionFilter,
    normalizedQuery,
  ]);

  const summary = useMemo(() => {
    const scoped =
      selectedBuildingId === 'all'
        ? assets
        : assets.filter((a) => a.buildingId === selectedBuildingId);
    const totalTypes = scoped.length;
    const totalUnits = scoped.reduce(
      (sum, a) => sum + (Number.isFinite(Number(a.quantity)) ? Math.max(0, Math.floor(Number(a.quantity))) : 0),
      0
    );
    const maintenance = scoped.filter((a) => a.condition === 'maintenance').length;
    const broken = scoped.filter((a) => a.condition === 'broken').length;
    return { totalTypes, totalUnits, maintenance, broken };
  }, [assets, selectedBuildingId]);

  // Keep modal room metadata fresh from live store
  const syncedModalRoom = useMemo(() => {
    if (!activeRoomModal) return null;
    const liveRoom = rooms.find((r) => r.id === activeRoomModal.room.id);
    const liveBuilding = buildings.find((b) => b.id === activeRoomModal.building.id);
    if (!liveRoom || !liveBuilding) return null;
    const rmAssets = assets.filter(
      (a) =>
        a.buildingId === liveBuilding.id &&
        a.scope === 'room' &&
        a.roomId === liveRoom.id
    );
    const totalUnits = rmAssets.reduce(
      (sum, a) => sum + (Number.isFinite(Number(a.quantity)) ? Math.max(0, Math.floor(Number(a.quantity))) : 0),
      0
    );
    return {
      building: liveBuilding,
      room: liveRoom,
      totalTypes: rmAssets.length,
      totalUnits,
    };
  }, [activeRoomModal, rooms, buildings, assets]);

  const syncedCommonModalBuilding = useMemo(() => {
    if (!activeCommonModalBuildingId) return null;
    const liveBuilding = buildings.find((b) => b.id === activeCommonModalBuildingId);
    if (!liveBuilding) return null;
    const commonList = assets.filter(
      (a) => a.buildingId === liveBuilding.id && a.scope === 'building'
    );
    const totalUnits = commonList.reduce(
      (sum, a) =>
        sum + (Number.isFinite(Number(a.quantity)) ? Math.max(0, Math.floor(Number(a.quantity))) : 0),
      0
    );
    return {
      building: liveBuilding,
      totalTypes: commonList.length,
      totalUnits,
    };
  }, [activeCommonModalBuildingId, buildings, assets]);

  interface AssetGridRow {
    id: string;
    scope: AssetScope;
    building: Building;
    room?: Room;
    label: string;
    subLabel: string;
    items: AssetItem[];
    totalTypes: number;
    totalUnits: number;
    statusInfo: StatusBadgeInfo;
    summaryText: string;
    noteText: string;
  }

  const gridRows = useMemo<AssetGridRow[]>(() => {
    const rows: AssetGridRow[] = [];
    buildingSections.forEach((sec) => {
      if (sec.showCommonBlock) {
        const sortedCommon = [...sec.commonAssets].sort((a, b) =>
          a.name.localeCompare(b.name, 'vi')
        );
        const summaryText = sortedCommon
          .map((a) => `${a.name} (${Math.max(0, Math.floor(Number(a.quantity) || 0))})`)
          .join(', ');
        const noteText = sortedCommon
          .map((a) => (a.note || '').trim())
          .filter(Boolean)
          .join('; ');
        rows.push({
          id: `common_${sec.building.id}`,
          scope: 'building',
          building: sec.building,
          label: 'Chung tòa nhà',
          subLabel: 'Khu vực chung',
          items: sortedCommon,
          totalTypes: sortedCommon.length,
          totalUnits: sec.commonUnits,
          statusInfo: sec.commonStatusInfo,
          summaryText,
          noteText,
        });
      }

      sec.visibleRooms.forEach(({ room: rm, assets: rmAssets, totalUnits, statusInfo }) => {
        const sortedRm = [...rmAssets].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
        const summaryText = sortedRm
          .map((a) => `${a.name} (${Math.max(0, Math.floor(Number(a.quantity) || 0))})`)
          .join(', ');
        const noteText = sortedRm
          .map((a) => (a.note || '').trim())
          .filter(Boolean)
          .join('; ');
        rows.push({
          id: `room_${rm.id}`,
          scope: 'room',
          building: sec.building,
          room: rm,
          label: formatRoomAssetTitle(rm.code),
          subLabel: (rm.tenantName || '').trim(),
          items: sortedRm,
          totalTypes: sortedRm.length,
          totalUnits,
          statusInfo,
          summaryText,
          noteText,
        });
      });
    });
    return rows;
  }, [buildingSections]);

  const totalVisibleRoomCount = useMemo(
    () => buildingSections.reduce((sum, sec) => sum + sec.visibleRooms.length, 0),
    [buildingSections]
  );
  const totalVisibleCommonCount = useMemo(
    () => buildingSections.filter((sec) => sec.showCommonBlock).length,
    [buildingSections]
  );

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Tài sản tòa nhà & Phòng
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Chạm vào từng phòng để xem, thêm nhiều dòng hoặc chỉnh sửa tài sản.
          </p>
        </div>

        {/* Compact Summary Counters + Admin Copy Action */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {canBulkCopyAssets && buildings.length > 0 && rooms.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setCopyModalState({
                  open: true,
                  buildingId:
                    selectedBuildingId !== 'all' ? selectedBuildingId : buildings[0]?.id,
                })
              }
              className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Sao chép từ phòng mẫu</span>
            </button>
          )}
          <span className="px-2.5 py-1 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[11px] sm:text-xs font-semibold text-[#0B8A93] tabular-nums whitespace-nowrap">
            {summary.totalTypes} loại · {summary.totalUnits} món
          </span>
          {summary.maintenance > 0 && (
            <button
              type="button"
              onClick={() =>
                setConditionFilter((prev) =>
                  prev === 'maintenance' ? 'all' : 'maintenance'
                )
              }
              className={`px-2.5 py-1 rounded-xl border text-[11px] sm:text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
                conditionFilter === 'maintenance'
                  ? 'bg-[#F59E0B] border-[#F59E0B] text-white'
                  : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
              }`}
            >
              Bảo trì: {summary.maintenance}
            </button>
          )}
          {summary.broken > 0 && (
            <button
              type="button"
              onClick={() =>
                setConditionFilter((prev) => (prev === 'broken' ? 'all' : 'broken'))
              }
              className={`px-2.5 py-1 rounded-xl border text-[11px] sm:text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
                conditionFilter === 'broken'
                  ? 'bg-rose-600 border-rose-600 text-white'
                  : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
              }`}
            >
              Hư hỏng: {summary.broken}
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="space-y-2 min-w-0">
        {/* Scope Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {(
            [
              { id: 'all', label: 'Tất cả tài sản' },
              { id: 'building', label: 'Chung tòa nhà' },
              { id: 'room', label: 'Theo từng phòng' },
            ] as const
          ).map((s) => {
            const active = scopeFilter === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setScopeFilter(s.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                    : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Search + 2 Comboboxes on 1 compact row */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)] gap-2 min-w-0">
          <div className="relative min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm phòng, tài sản..."
              aria-label="Tìm phòng hoặc tài sản"
              className="w-full min-w-0 min-h-[40px] pl-8 pr-7 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 min-w-0">
            <select
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              aria-label="Lọc theo tòa nhà"
              className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-slate-800 truncate focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả tòa nhà</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value as 'all' | AssetCondition)}
              aria-label="Lọc theo tình trạng"
              className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-slate-800 truncate focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Mọi tình trạng</option>
              <option value="good">Hoạt động tốt</option>
              <option value="maintenance">Cần bảo trì</option>
              <option value="broken">Hư hỏng</option>
            </select>
          </div>
        </div>
      </div>

      {/* Display Count + Column Picker (left) + Icon-Only View Toggle Ô / Lưới (right) */}
      {buildings.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-3.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <SelectAllToggleButton
              allSelected={
                gridRows.length > 0 && gridRows.every((r) => selectedIds.has(r.id))
              }
              totalCount={gridRows.length}
              selectedCount={gridRows.filter((r) => selectedIds.has(r.id)).length}
              onToggle={() => {
                const allSel =
                  gridRows.length > 0 && gridRows.every((r) => selectedIds.has(r.id));
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (allSel) gridRows.forEach((r) => next.delete(r.id));
                  else gridRows.forEach((r) => next.add(r.id));
                  return next;
                });
              }}
            />
            <span className="hidden sm:inline text-xs font-bold text-[#0F292E] whitespace-nowrap tabular-nums">
              {scopeFilter === 'building'
                ? `${totalVisibleCommonCount} khu vực chung`
                : `${totalVisibleRoomCount} phòng`}
            </span>
          </div>

          <div className="relative flex items-center gap-1.5 shrink-0">
            {assetsViewMode === 'grid' && (
              <div ref={colPickerRef} className="shrink-0">
                <button
                  type="button"
                  aria-expanded={showColPicker}
                  aria-label="Ẩn hoặc hiện cột bảng tài sản"
                  onClick={() => setShowColPicker((prev) => !prev)}
                  className={`h-[40px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showColPicker || !isAllAssetColsVisible
                      ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                      : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                  <span>Ẩn/hiện cột</span>
                  {!isAllAssetColsVisible && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                      {visibleAssetCols.length}/{ALL_ASSET_COL_KEYS.length}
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
                          ({visibleAssetCols.length}/{ALL_ASSET_COL_KEYS.length})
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
                        onClick={() => applyVisibleAssetCols(COMPACT_ASSET_COL_KEYS)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                          isCompactAssetPresetActive
                            ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                            : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                        }`}
                      >
                        Gọn
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVisibleAssetCols(ALL_ASSET_COL_KEYS)}
                        className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                          isAllAssetColsVisible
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
                      <span className="font-semibold text-[#0F292E]">Phòng / Khu vực</span>
                      <span>luôn hiển thị & ghim trái</span>
                    </div>

                    {/* Column checkboxes */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {ASSET_TABLE_COLUMNS.map((col) => {
                        const active = visibleAssetColsSet.has(col.key);
                        return (
                          <button
                            key={col.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleAssetCol(col.key)}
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
              value={assetsViewMode === 'grid' ? 'table' : 'cards'}
              onChange={(next) =>
                handleChangeAssetsViewMode(next === 'table' ? 'grid' : 'tiles')
              }
              size="sm"
              cardsLabel="Chế độ Ô (nhóm theo tòa nhà)"
              tableLabel="Chế độ Lưới (bảng Excel)"
              ariaLabel="Chuyển đổi chế độ hiển thị Ô hoặc Lưới"
            />
          </div>
        </div>
      )}

      {/* Bulk Action Bar */}
      <BulkSelectionBar
        selectedCount={gridRows.filter((r) => selectedIds.has(r.id)).length}
        subtitle="Lưu nhanh đồng bộ tài sản lên Cloud hoặc xuất file Excel"
        saving={bulkSaving}
        showSave={canEditAssets}
        showDelete={isAdmin}
        onClear={() => setSelectedIds(new Set())}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
        onQuickSave={async () => {
          const targets = gridRows.filter((r) => selectedIds.has(r.id));
          if (targets.length === 0 || bulkSaving) return;
          const itemsToSync = targets.flatMap((row) =>
            row.items.map((asset) => ({ asset, isNew: false }))
          );
          if (itemsToSync.length === 0) {
            showToast('Các mục đã chọn chưa có thiết bị nào để đồng bộ.');
            return;
          }
          setBulkSaving(true);
          try {
            const ok = await saveAssetsBatch(itemsToSync);
            if (ok) {
              setSelectedIds(new Set());
              showToast(`Đã lưu nhanh & đồng bộ ${itemsToSync.length} tài sản lên Cloud.`);
            }
          } finally {
            setBulkSaving(false);
          }
        }}
        onExportExcel={() => {
          const targets = gridRows.filter((r) => selectedIds.has(r.id));
          if (targets.length === 0) return;
          const cols: ExcelColumnDef<AssetGridRow>[] = [
            { key: 'label', header: 'Phòng / Khu vực', getValue: (r) => r.label, width: 22 },
          ];
          if (visibleAssetColsSet.has('building') || assetsViewMode === 'tiles') {
            cols.push({ key: 'building', header: 'Tòa nhà', getValue: (r) => r.building.name, width: 22 });
          }
          if (visibleAssetColsSet.has('types') || assetsViewMode === 'tiles') {
            cols.push({ key: 'types', header: 'Số loại', getValue: (r) => r.totalTypes, width: 10 });
          }
          if (visibleAssetColsSet.has('units') || assetsViewMode === 'tiles') {
            cols.push({ key: 'units', header: 'Tổng món', getValue: (r) => r.totalUnits, width: 12 });
          }
          if (visibleAssetColsSet.has('status') || assetsViewMode === 'tiles') {
            cols.push({ key: 'status', header: 'Tình trạng', getValue: (r) => r.statusInfo.label, width: 16 });
          }
          if (visibleAssetColsSet.has('summary') || assetsViewMode === 'tiles') {
            cols.push({ key: 'summary', header: 'Danh sách tóm tắt', getValue: (r) => r.summaryText, width: 42 });
          }
          if (visibleAssetColsSet.has('note') || assetsViewMode === 'tiles') {
            cols.push({ key: 'note', header: 'Ghi chú', getValue: (r) => r.noteText, width: 28 });
          }
          const res = exportToExcelXlsx({
            rows: targets,
            columns: cols,
            sheetName: 'TaiSan',
            filePrefix: 'zinhome-tai-san',
          });
          if (res.ok) showToast(`Đã xuất ${res.rowCount} mục ra file ${res.fileName}`);
        }}
      />

      {/* Building Sections (Ô) or Excel Table (Lưới) */}
      {buildings.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <Package className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Chưa có tòa nhà nào đang hoạt động
          </h2>
          <p className="text-sm text-slate-500">
            Hãy thêm tòa nhà trước để bắt đầu quản lý tài sản chung và tài sản từng phòng.
          </p>
        </div>
      ) : buildingSections.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <Package className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Không tìm thấy tài sản phù hợp
          </h2>
          <p className="text-sm text-slate-500">
            Thử đổi bộ lọc tình trạng, phạm vi hoặc xóa từ khóa tìm kiếm để xem lại danh sách.
          </p>
          {(conditionFilter !== 'all' || searchQuery || scopeFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setConditionFilter('all');
                setScopeFilter('all');
                setSearchQuery('');
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold"
            >
              Xem tất cả tài sản
            </button>
          )}
        </div>
      ) : assetsViewMode === 'grid' ? (
        <div className="rounded-2xl border border-[#B2E5E8] bg-white overflow-hidden min-w-0 max-w-full">
          {gridRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Không có phòng hoặc khu vực nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
              <table
                className={`w-full table-fixed border-collapse text-left text-xs ${assetsTableMinWidthClass}`}
              >
                <colgroup>
                  <col className="w-[34px]" />
                  <col className="w-[126px] sm:w-[156px]" />
                  {ASSET_TABLE_COLUMNS.map((col) =>
                    visibleAssetColsSet.has(col.key) ? (
                      <col key={col.key} className={col.colClass} />
                    ) : null
                  )}
                </colgroup>
                <thead className="sticky top-0 z-20 bg-[#0F292E] text-white">
                  <tr>
                    <th className="sticky left-0 top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-center">
                      <ItemCheckbox
                        checked={
                          gridRows.length > 0 && gridRows.every((r) => selectedIds.has(r.id))
                        }
                        onToggle={() => {
                          const allSel =
                            gridRows.length > 0 && gridRows.every((r) => selectedIds.has(r.id));
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (allSel) gridRows.forEach((r) => next.delete(r.id));
                            else gridRows.forEach((r) => next.add(r.id));
                            return next;
                          });
                        }}
                        ariaLabel="Chọn tất cả tài sản"
                      />
                    </th>
                    <th className="sticky left-[34px] top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap">
                      Phòng / Khu vực
                    </th>
                    {ASSET_TABLE_COLUMNS.map((col) =>
                      visibleAssetColsSet.has(col.key) ? (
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
                  {gridRows.map((row) => {
                    const isCommon = row.scope === 'building';
                    const isSelected = selectedIds.has(row.id);
                    const handleOpenRow = () => {
                      if (isCommon) {
                        setActiveCommonModalBuildingId(row.building.id);
                      } else if (row.room) {
                        setActiveRoomModal({ building: row.building, room: row.room });
                      }
                    };
                    return (
                      <tr
                        key={row.id}
                        onClick={handleOpenRow}
                        className={`group cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#E6F7F8]/65'
                            : isCommon
                              ? 'bg-[#E6F7F8]/40 hover:bg-[#DCF3F5]/65'
                              : 'even:bg-[#F9FCFD] hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <td
                          className={`sticky left-0 z-10 border-r border-[#D9EFF1] px-1.5 py-2 text-center align-middle ${
                            isSelected
                              ? 'bg-[#E6F7F8]'
                              : isCommon
                                ? 'bg-[#F0FAFB] group-hover:bg-[#E1F5F7]'
                                : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ItemCheckbox
                            checked={isSelected}
                            onToggle={() =>
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(row.id)) next.delete(row.id);
                                else next.add(row.id);
                                return next;
                              })
                            }
                            ariaLabel={`Chọn ${row.label}`}
                          />
                        </td>
                        <td
                          className={`sticky left-[34px] z-10 border-r border-[#D9EFF1] px-1.5 py-2 align-middle ${
                            isSelected
                              ? 'bg-[#E6F7F8]'
                              : isCommon
                                ? 'bg-[#F0FAFB] group-hover:bg-[#E1F5F7]'
                                : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isCommon ? (
                              <Building2 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                            ) : (
                              <DoorClosed className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0 leading-tight">
                              <p className="font-bold text-[#0F292E] truncate">
                                {row.label}
                              </p>
                              {row.subLabel && (
                                <p className="text-[10px] text-slate-500 truncate">
                                  {row.subLabel}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {visibleAssetColsSet.has('building') && (
                          <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-700 font-medium truncate">
                            {row.building.name}
                          </td>
                        )}

                        {visibleAssetColsSet.has('types') && (
                          <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center font-semibold tabular-nums text-[#0F292E]">
                            {row.totalTypes > 0 ? (
                              row.totalTypes
                            ) : (
                              <span className="text-slate-300">0</span>
                            )}
                          </td>
                        )}

                        {visibleAssetColsSet.has('units') && (
                          <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center font-bold tabular-nums text-[#0B8A93]">
                            {row.totalUnits > 0 ? (
                              row.totalUnits
                            ) : (
                              <span className="text-slate-300 font-normal">0</span>
                            )}
                          </td>
                        )}

                        {visibleAssetColsSet.has('status') && (
                          <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle">
                            <div className="inline-flex items-center gap-1 min-w-0 max-w-full">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${row.statusInfo.dotClass}`}
                              />
                              <span
                                className={`text-[11px] font-semibold truncate ${row.statusInfo.labelClass}`}
                              >
                                {row.statusInfo.label}
                              </span>
                            </div>
                          </td>
                        )}

                        {visibleAssetColsSet.has('summary') && (
                          <td
                            className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-600 truncate"
                            title={row.summaryText || undefined}
                          >
                            {row.summaryText || (
                              <span className="text-slate-300">Chưa có tài sản</span>
                            )}
                          </td>
                        )}

                        {visibleAssetColsSet.has('note') && (
                          <td
                            className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-500 truncate"
                            title={row.noteText || undefined}
                          >
                            {row.noteText || <span className="text-slate-300">—</span>}
                          </td>
                        )}

                        {visibleAssetColsSet.has('actions') && (
                          <td
                            className="px-1.5 py-2 align-middle text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={handleOpenRow}
                                aria-label={`Mở chi tiết tài sản ${row.label}`}
                                className="h-7 px-2 rounded-lg border border-[#B2E5E8] bg-[#F4FAFB] hover:bg-[#0FA9B3] hover:border-[#0FA9B3] hover:text-white text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <Edit3 className="w-3 h-3 shrink-0" />
                                <span>Sửa</span>
                              </button>
                              {canBulkCopyAssets && !isCommon && row.room && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCopyModalState({
                                      open: true,
                                      buildingId: row.building.id,
                                      sourceRoomId:
                                        row.totalTypes > 0 ? row.room!.id : undefined,
                                      targetRoomId:
                                        row.totalTypes === 0 ? row.room!.id : undefined,
                                    })
                                  }
                                  title={
                                    row.totalTypes > 0
                                      ? `Sao chép tài sản từ ${row.label} sang phòng khác`
                                      : `Sao chép từ phòng mẫu vào ${row.label}`
                                  }
                                  aria-label={
                                    row.totalTypes > 0
                                      ? `Sao chép tài sản từ ${row.label} sang phòng khác`
                                      : `Sao chép từ phòng mẫu vào ${row.label}`
                                  }
                                  className="w-7 h-7 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#FEF3C7] hover:border-[#F59E0B] text-[#0B8A93] hover:text-[#92400E] inline-flex items-center justify-center transition-colors shrink-0"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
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
          )}
        </div>
      ) : (
        <div className="space-y-4 min-w-0">
          {buildingSections.map((sec) => {
            const isCollapsed = !!collapsedBuildings[sec.building.id];
            const isCommonExpanded =
              !!expandedCommonBuildings[sec.building.id] || scopeFilter === 'building';
            const showHeaderToggle = buildingSections.length > 1;

            return (
              <div
                key={sec.building.id}
                className="zin-card p-3 sm:p-4 space-y-3 min-w-0 overflow-hidden"
              >
                {/* Building Header */}
                <button
                  type="button"
                  onClick={() => {
                    if (showHeaderToggle) toggleBuildingCollapse(sec.building.id);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 text-left min-w-0 ${
                    showHeaderToggle ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                        {sec.building.name}
                      </h2>
                      <p className="text-[11px] text-slate-500 truncate">
                        {sec.visibleRooms.length} phòng · {sec.totalAssetRows} loại ({sec.totalAssetUnits} món)
                        {sec.maintenanceCount > 0 && ` · ${sec.maintenanceCount} bảo trì`}
                        {sec.brokenCount > 0 && ` · ${sec.brokenCount} hư hỏng`}
                      </p>
                    </div>
                  </div>
                  {showHeaderToggle && (
                    <span className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 shrink-0 hover:bg-[#F4FAFB]">
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronUp className="w-4 h-4" />
                      )}
                    </span>
                  )}
                </button>

                {!isCollapsed && (
                  <div className="space-y-3 min-w-0">
                    {/* Compact Collapsible Block for Building Common Assets */}
                    {sec.showCommonBlock && (
                      <div className="rounded-2xl border border-[#B2E5E8] overflow-hidden min-w-0 bg-white">
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={isCommonExpanded}
                          onClick={() => toggleCommonExpanded(sec.building.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleCommonExpanded(sec.building.id);
                            }
                          }}
                          className="w-full px-3 py-2.5 bg-gradient-to-r from-[#E6F7F8]/90 via-[#F4FAFB] to-[#FEF3C7]/35 hover:from-[#DCF3F5] transition-colors flex items-center justify-between gap-2 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3] focus-visible:ring-inset"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <ItemCheckbox
                              checked={selectedIds.has(`common_${sec.building.id}`)}
                              onToggle={(e) => {
                                e.stopPropagation();
                                const cid = `common_${sec.building.id}`;
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(cid)) next.delete(cid);
                                  else next.add(cid);
                                  return next;
                                });
                              }}
                              ariaLabel={`Chọn tài sản chung ${sec.building.name}`}
                            />
                            <div className="w-7 h-7 rounded-lg bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                              <Building2 className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-[#0F292E] truncate leading-tight">
                                Tài sản chung tòa nhà
                              </p>
                              <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${sec.commonStatusInfo.dotClass}`}
                                />
                                <span className={`font-semibold ${sec.commonStatusInfo.labelClass}`}>
                                  {sec.commonStatusInfo.label}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">
                                  {isCommonExpanded ? 'Bấm để thu gọn' : 'Bấm để mở & chỉnh sửa'}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-semibold text-[#0B8A93] bg-white border border-[#B2E5E8] px-2 py-0.5 rounded-lg tabular-nums whitespace-nowrap">
                              {sec.commonUnits} món
                            </span>
                            {isCommonExpanded ? (
                              <ChevronUp className="w-4 h-4 text-[#0B8A93]" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#0B8A93]" />
                            )}
                          </div>
                        </div>

                        {isCommonExpanded && (
                          <div className="border-t border-[#D9EFF1]">
                            <AssetGroupCard
                              embedded
                              hideHeader
                              buildingId={sec.building.id}
                              buildingName={sec.building.name}
                              scope="building"
                              title="Tài sản chung tòa nhà"
                              conditionFilter={conditionFilter}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Compact Room Grid (click to open editor modal) */}
                    {sec.visibleRooms.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 min-w-0">
                        {sec.visibleRooms.map(
                          ({ room: rm, assets: rmAssets, totalUnits, statusInfo }) => (
                            <div
                              key={rm.id}
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                setActiveRoomModal({
                                  building: sec.building,
                                  room: rm,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setActiveRoomModal({
                                    building: sec.building,
                                    room: rm,
                                  });
                                }
                              }}
                              className={`min-w-0 p-2.5 sm:p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 cursor-pointer active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3] ${
                                selectedIds.has(`room_${rm.id}`)
                                  ? 'ring-2 ring-[#0FA9B3] bg-[#E6F7F8]/40 border-[#0FA9B3]'
                                  : statusInfo.tileClass
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1.5 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <ItemCheckbox
                                    checked={selectedIds.has(`room_${rm.id}`)}
                                    onToggle={(e) => {
                                      e.stopPropagation();
                                      const rid = `room_${rm.id}`;
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(rid)) next.delete(rid);
                                        else next.add(rid);
                                        return next;
                                      });
                                    }}
                                    ariaLabel={`Chọn tài sản ${formatRoomAssetTitle(rm.code)}`}
                                  />
                                  <span className="text-xs sm:text-sm font-bold text-[#0F292E] truncate leading-snug">
                                    {formatRoomAssetTitle(rm.code)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {canBulkCopyAssets && rmAssets.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCopyModalState({
                                          open: true,
                                          buildingId: sec.building.id,
                                          sourceRoomId: rm.id,
                                        });
                                      }}
                                      title={`Sao chép tài sản từ ${formatRoomAssetTitle(rm.code)}`}
                                      aria-label={`Sao chép tài sản từ ${formatRoomAssetTitle(rm.code)}`}
                                      className="w-6 h-6 -my-0.5 rounded-md border border-[#D9EFF1] bg-white/90 hover:bg-[#FEF3C7] hover:border-[#F59E0B] text-[#0B8A93] hover:text-[#92400E] inline-flex items-center justify-center transition-colors"
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                  )}
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${statusInfo.dotClass}`}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-1.5 min-w-0">
                                <span
                                  className={`text-[11px] font-semibold truncate ${statusInfo.labelClass}`}
                                >
                                  {statusInfo.label}
                                </span>
                                <span
                                  className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums whitespace-nowrap shrink-0 border ${
                                    totalUnits > 0
                                      ? 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]'
                                      : 'bg-slate-50 border-slate-200 text-slate-500'
                                  }`}
                                >
                                  {totalUnits} món
                                </span>
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {!sec.showCommonBlock && sec.visibleRooms.length === 0 && (
                      <div className="rounded-xl border border-dashed border-[#D9EFF1] px-4 py-5 text-center text-xs text-slate-500">
                        Tòa nhà này chưa có phòng nào khớp bộ lọc hiện tại.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Room Assets Editor Modal / Bottom Sheet */}
      {syncedModalRoom && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActiveRoomModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Tài sản ${formatRoomAssetTitle(syncedModalRoom.room.code)}`}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col overflow-hidden min-w-0"
          >
            {/* Modal Header */}
            <div className="px-4 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-between gap-2 min-w-0 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-[#B2E5E8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                  <DoorClosed className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate leading-tight">
                    {formatRoomAssetTitle(syncedModalRoom.room.code)}
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {syncedModalRoom.building.name}
                    {syncedModalRoom.room.tenantName
                      ? ` · ${syncedModalRoom.room.tenantName}`
                      : ''}
                    {` · ${syncedModalRoom.totalTypes} loại (${syncedModalRoom.totalUnits} món)`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canBulkCopyAssets && (
                  <button
                    type="button"
                    onClick={() =>
                      setCopyModalState({
                        open: true,
                        buildingId: syncedModalRoom.building.id,
                        sourceRoomId:
                          syncedModalRoom.totalTypes > 0
                            ? syncedModalRoom.room.id
                            : undefined,
                        targetRoomId:
                          syncedModalRoom.totalTypes === 0
                            ? syncedModalRoom.room.id
                            : undefined,
                      })
                    }
                    title={
                      syncedModalRoom.totalTypes > 0
                        ? 'Sao chép tài sản phòng này sang phòng khác'
                        : 'Sao chép tài sản từ phòng mẫu vào phòng này'
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Sao chép mẫu</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveRoomModal(null)}
                  aria-label="Đóng cửa sổ tài sản phòng"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-white transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-3 sm:p-4 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
              <AssetGroupCard
                embedded
                hideHeader
                buildingId={syncedModalRoom.building.id}
                buildingName={syncedModalRoom.building.name}
                scope="room"
                roomId={syncedModalRoom.room.id}
                roomCode={syncedModalRoom.room.code}
                title={formatRoomAssetTitle(syncedModalRoom.room.code)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Common Building Assets Modal (opened from Lưới table) */}
      {syncedCommonModalBuilding && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActiveCommonModalBuildingId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Tài sản chung ${syncedCommonModalBuilding.building.name}`}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col overflow-hidden min-w-0"
          >
            <div className="px-4 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-between gap-2 min-w-0 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate leading-tight">
                    Tài sản chung tòa nhà
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {syncedCommonModalBuilding.building.name}
                    {` · ${syncedCommonModalBuilding.totalTypes} loại (${syncedCommonModalBuilding.totalUnits} món)`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCommonModalBuildingId(null)}
                aria-label="Đóng cửa sổ tài sản chung"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-white transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 sm:p-4 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
              <AssetGroupCard
                embedded
                hideHeader
                buildingId={syncedCommonModalBuilding.building.id}
                buildingName={syncedCommonModalBuilding.building.name}
                scope="building"
                title="Tài sản chung tòa nhà"
              />
            </div>
          </div>
        </div>
      )}

      {/* Copy Room Assets Bulk Modal (Admin+) */}
      <CopyRoomAssetsModal
        open={copyModalState.open}
        onClose={() => setCopyModalState({ open: false })}
        initialSourceRoomId={copyModalState.sourceRoomId}
        initialBuildingId={copyModalState.buildingId}
        initialTargetRoomId={copyModalState.targetRoomId}
      />

      {/* Bulk Delete Confirm Modal (Admin+) */}
      <BulkDeleteConfirmModal
        open={bulkDeleteOpen && isAdmin}
        title="Xác nhận xóa tài sản đã chọn"
        entityLabel="nhóm tài sản"
        items={gridRows
          .filter((r) => selectedIds.has(r.id))
          .map((r) => ({
            id: r.id,
            label: r.label,
            sublabel: `${r.building.name.replace('Zin Home — ', '')} · ${r.totalUnits} món (${r.totalTypes} loại)`,
          }))}
        note="Toàn bộ thiết bị/tài sản thuộc các phòng hoặc khu vực chung đã chọn sẽ bị xóa khỏi Cloud Firestore (bản thân phòng và tòa nhà vẫn được giữ nguyên)."
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const targets = gridRows.filter((r) => selectedIds.has(r.id));
          if (targets.length === 0) return;
          const res = await deleteAssetScopesBatch(
            targets.map((r) => ({
              scope: r.scope,
              buildingId: r.building.id,
              roomId: r.room?.id,
            }))
          );
          if (!res.ok) {
            throw new Error(res.error || 'Không thể xóa tài sản đã chọn.');
          }
          setSelectedIds(new Set());
          setBulkDeleteOpen(false);
        }}
      />
    </div>
  );
}
