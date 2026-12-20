import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  DoorClosed,
  Package,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AssetCondition, AssetItem, AssetScope, Building, Room } from '../types';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { AssetGroupCard } from '../components/AssetGroupCard';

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

export function AssetsPage() {
  const { buildings, rooms, assets } = useStore();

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
    if (!activeRoomModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveRoomModal(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeRoomModal]);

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

        {/* Compact Summary Counters */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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

      {/* Building Sections */}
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
                        <button
                          type="button"
                          onClick={() => toggleCommonExpanded(sec.building.id)}
                          className="w-full px-3 py-2.5 bg-gradient-to-r from-[#E6F7F8]/90 via-[#F4FAFB] to-[#FEF3C7]/35 hover:from-[#DCF3F5] transition-colors flex items-center justify-between gap-2 text-left min-w-0"
                        >
                          <div className="flex items-center gap-2 min-w-0">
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
                        </button>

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
                          ({ room: rm, totalUnits, statusInfo }) => (
                            <button
                              key={rm.id}
                              type="button"
                              onClick={() =>
                                setActiveRoomModal({
                                  building: sec.building,
                                  room: rm,
                                })
                              }
                              className={`min-w-0 p-2.5 sm:p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 active:scale-[0.99] ${statusInfo.tileClass}`}
                            >
                              <div className="flex items-start justify-between gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-bold text-[#0F292E] truncate leading-snug">
                                  {formatRoomAssetTitle(rm.code)}
                                </span>
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 mt-1 ${statusInfo.dotClass}`}
                                />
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
                            </button>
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

              <button
                type="button"
                onClick={() => setActiveRoomModal(null)}
                aria-label="Đóng cửa sổ tài sản phòng"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-white transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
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
    </div>
  );
}
