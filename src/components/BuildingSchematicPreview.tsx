import React, { useMemo } from 'react';
import { ArrowLeftRight, ArrowUpDown, Bike, Layers } from 'lucide-react';
import {
  Building,
  FloorFeatureBlock,
  Room,
  formatVND,
  getContractExpiryInfo,
  getEffectiveBuildingFloors,
  getEffectiveFloorFeatures,
  getEffectiveVehicleCount,
  getRoomBillingDueInfo,
} from '../types';

interface BuildingSchematicPreviewProps {
  building: Pick<
    Building,
    | 'id'
    | 'name'
    | 'totalFloors'
    | 'defaultBillingDay'
    | 'floors'
    | 'freeVehiclesPerRoom'
    | 'vehicleFee'
    | 'defaultParkingFee'
  >;
  rooms: Room[];
  compact?: boolean;
  onExpand?: () => void;
}

type SchematicInlineItem =
  | { kind: 'room'; room: Room; sortOrder: number }
  | { kind: 'feature'; feature: FloorFeatureBlock; sortOrder: number };

interface SchematicTileVisual {
  cardClass: string;
  statusLabel: string;
  statusTextClass: string;
  dotClass: string;
  subText: string;
}

function formatSchematicCompactRent(price: number): string {
  const val = Math.max(0, Math.round(Number(price) || 0));
  if (val >= 1_000_000) {
    const millions = Math.floor(val / 1_000_000);
    const hundredK = Math.round((val % 1_000_000) / 100_000);
    if (hundredK >= 10) return `${millions + 1}TR`;
    if (hundredK === 0) return `${millions}TR`;
    return `${millions}TR${hundredK}`;
  }
  if (val >= 1_000) {
    return `${Math.round(val / 1_000)}K`;
  }
  return '0đ';
}

function getSchematicTileVisual(room: Room, fallbackBillingDay?: number): SchematicTileVisual {
  const dueInfo = getRoomBillingDueInfo(room, new Date(), fallbackBillingDay);
  const contractInfo = getContractExpiryInfo(room);

  if (room.status === 'vacant') {
    return {
      cardClass: 'border border-emerald-500 bg-emerald-50/85',
      statusLabel: 'Trống',
      statusTextClass: 'text-emerald-700',
      dotClass: 'bg-emerald-500',
      subText: `${room.area} m²`,
    };
  }

  if (room.status === 'maintenance') {
    return {
      cardClass: 'border border-slate-300 bg-slate-100/90',
      statusLabel: 'Bảo trì',
      statusTextClass: 'text-slate-600',
      dotClass: 'bg-slate-400',
      subText: `${room.area} m²`,
    };
  }

  const tenantDisplay = room.tenantName.trim() || 'Đang ở';

  if (dueInfo?.state === 'overdue') {
    const overdueDays = dueInfo.daysLeft < 0 ? Math.abs(dueInfo.daysLeft) : 0;
    return {
      cardClass: 'border border-rose-500 bg-rose-50/90',
      statusLabel: overdueDays > 0 ? `Trễ ${overdueDays}n` : 'Quá hạn',
      statusTextClass: 'text-rose-700',
      dotClass: 'bg-rose-600',
      subText: tenantDisplay,
    };
  }

  if (room.status === 'expiring' || contractInfo?.isWarning) {
    return {
      cardClass: 'border border-[#F59E0B] bg-amber-50/85',
      statusLabel:
        dueInfo?.state === 'paid'
          ? 'Sắp trống'
          : dueInfo?.state === 'due_soon' || dueInfo?.state === 'upcoming'
            ? 'Sắp thu'
            : 'Sắp trống',
      statusTextClass: 'text-amber-700',
      dotClass: 'bg-[#F59E0B]',
      subText: tenantDisplay,
    };
  }

  if (dueInfo?.state === 'paid') {
    return {
      cardClass: 'border border-[#0FA9B3] bg-[#E6F7F8]/85',
      statusLabel: 'Đã thu',
      statusTextClass: 'text-[#0B8A93]',
      dotClass: 'bg-[#0FA9B3]',
      subText: tenantDisplay,
    };
  }

  return {
    cardClass: 'border border-[#F59E0B] bg-amber-50/80',
    statusLabel: 'Sắp thu',
    statusTextClass: 'text-amber-700',
    dotClass: 'bg-[#F59E0B]',
    subText: tenantDisplay,
  };
}

export function BuildingSchematicPreview({
  building,
  rooms,
  compact = false,
  onExpand,
}: BuildingSchematicPreviewProps) {
  const sortedBuildingRooms = useMemo(() => {
    return [...rooms].sort((a, b) => {
      if (a.floor !== b.floor) return a.floor - b.floor;
      const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
    });
  }, [rooms]);

  const floorSections = useMemo(() => {
    const floorConfigs = getEffectiveBuildingFloors(building, sortedBuildingRooms);
    return [...floorConfigs]
      .sort((a, b) => b.floor - a.floor)
      .map((cfg) => {
        const floorRooms = sortedBuildingRooms.filter((r) => r.floor === cfg.floor);
        const features = getEffectiveFloorFeatures(cfg, floorRooms.length);
        const inlineFeatures = features.filter((f) => f.placement !== 'strip');
        const stripFeatures = features.filter((f) => f.placement === 'strip');

        const inlineItems: SchematicInlineItem[] = [
          ...floorRooms.map((room, idx) => ({
            kind: 'room' as const,
            room,
            sortOrder: typeof room.sortOrder === 'number' ? room.sortOrder : idx * 2,
          })),
          ...inlineFeatures.map((feature, idx) => ({
            kind: 'feature' as const,
            feature,
            sortOrder: typeof feature.sortOrder === 'number' ? feature.sortOrder : idx,
          })),
        ].sort((a, b) => {
          if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
          if (a.kind !== b.kind) return a.kind === 'room' ? -1 : 1;
          return 0;
        });

        const vacantCount = floorRooms.filter((r) => r.status === 'vacant').length;
        return {
          floor: cfg.floor,
          label: cfg.name,
          floorRooms,
          inlineItems,
          stripFeatures,
          vacantCount,
        };
      });
  }, [building, sortedBuildingRooms]);

  const stats = useMemo(() => {
    const vacant = sortedBuildingRooms.filter((r) => r.status === 'vacant').length;
    const totalVehicles = sortedBuildingRooms.reduce(
      (sum, r) => sum + getEffectiveVehicleCount(r),
      0
    );
    return {
      totalRooms: sortedBuildingRooms.length,
      vacant,
      totalVehicles,
    };
  }, [sortedBuildingRooms]);

  const parkingFee = building.vehicleFee ?? building.defaultParkingFee ?? 0;

  return (
    <div
      onClick={compact && onExpand ? onExpand : undefined}
      className={`w-full rounded-xl border border-[#B2E5E8] bg-white overflow-hidden flex flex-col ${
        compact && onExpand ? 'cursor-zoom-in' : ''
      }`}
    >
      {/* Top Architectural Header */}
      <div
        className={`bg-[#0F292E] text-white flex items-center justify-between gap-2 shrink-0 ${
          compact ? 'px-2.5 py-1.5 pr-24' : 'px-4 py-2.5'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-[#0FA9B3] shrink-0`} />
          <span
            className={`${
              compact ? 'text-[11px]' : 'text-xs sm:text-sm'
            } font-bold truncate`}
          >
            Sơ đồ tầng · {building.name}
          </span>
        </div>
        <div
          className={`${
            compact ? 'text-[10px]' : 'text-xs'
          } text-[#D9EFF1] font-semibold tabular-nums shrink-0`}
        >
          {floorSections.length} tầng · {stats.totalRooms} phòng
          {stats.vacant > 0 ? ` (${stats.vacant} trống)` : ''}
        </div>
      </div>

      {/* Floor-by-Floor Cross Section */}
      <div
        className={`divide-y divide-[#D9EFF1] bg-white ${
          compact ? 'max-h-[250px] sm:max-h-[270px] overflow-y-auto' : ''
        }`}
      >
        {floorSections.map(({ floor, label, floorRooms, inlineItems, stripFeatures, vacantCount }) => (
          <div key={floor} className="flex flex-row items-stretch">
            {/* Left Floor Tag Column */}
            <div
              className={`shrink-0 bg-[#E6F7F8]/80 border-r border-[#D9EFF1] flex flex-col items-center justify-center text-center ${
                compact ? 'w-14 px-1 py-1.5 gap-0.5' : 'w-20 sm:w-28 px-1.5 sm:px-2 py-2.5 gap-1'
              }`}
            >
              <span
                className={`${
                  compact ? 'text-[10px]' : 'text-xs sm:text-sm'
                } font-extrabold uppercase tracking-wide text-[#0F292E] leading-tight`}
              >
                {label}
              </span>
              <span
                className={`${
                  compact ? 'text-[9px]' : 'text-[10px]'
                } font-semibold text-slate-500 tabular-nums leading-tight`}
              >
                {floorRooms.length}p{vacantCount > 0 ? ` · ${vacantCount} tr` : ''}
              </span>
            </div>

            {/* Right Floor Canvas: Rooms + Inline Features + Corridor Strips */}
            <div
              className={`flex-1 min-w-0 flex flex-col justify-between ${
                compact ? 'p-1.5 gap-1' : 'p-2 sm:p-2.5 gap-2'
              }`}
            >
              {floorRooms.length === 0 && inlineItems.length === 0 ? (
                <div
                  className={`rounded-lg border border-dashed border-[#D9EFF1] bg-[#F4FAFB]/70 flex items-center justify-center text-slate-400 font-medium text-center ${
                    compact ? 'min-h-[38px] text-[10px] px-2' : 'min-h-[64px] text-xs px-3'
                  }`}
                >
                  Chưa có phòng ở {label}
                </div>
              ) : (
                <div
                  className={
                    compact
                      ? 'flex flex-wrap items-stretch gap-1 min-w-0'
                      : 'grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0'
                  }
                >
                  {inlineItems.map((item) => {
                    if (item.kind === 'room') {
                      const visual = getSchematicTileVisual(item.room, building.defaultBillingDay);
                      return (
                        <div
                          key={item.room.id}
                          className={`rounded-lg flex flex-col justify-between min-w-0 ${visual.cardClass} ${
                            compact
                              ? 'flex-1 min-w-[66px] max-w-[128px] px-1.5 py-1 gap-0.5'
                              : 'w-full min-w-0 px-2 sm:px-2.5 py-1.5 sm:py-2 gap-1'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 min-w-0">
                            <span
                              className={`${
                                compact ? 'text-[11px]' : 'text-sm'
                              } font-extrabold text-[#0F292E] truncate leading-tight`}
                            >
                              {item.room.code}
                            </span>
                            <span
                              className={`${
                                compact ? 'w-1.5 h-1.5' : 'w-2 h-2'
                              } rounded-full shrink-0 ${visual.dotClass}`}
                            />
                          </div>

                          <div className="flex items-baseline justify-between gap-1 min-w-0 tabular-nums">
                            <span
                              className={`${
                                compact ? 'text-[10px]' : 'text-xs'
                              } font-bold text-[#0F292E] whitespace-nowrap`}
                            >
                              {formatSchematicCompactRent(item.room.rentPrice)}
                            </span>
                            <span
                              className={`${
                                compact ? 'text-[9px]' : 'text-[10px]'
                              } font-bold truncate ${visual.statusTextClass}`}
                            >
                              {visual.statusLabel}
                            </span>
                          </div>

                          {!compact && (
                            <p className="text-[11px] font-medium text-slate-600 truncate leading-tight">
                              {visual.subText}
                            </p>
                          )}
                        </div>
                      );
                    }

                    const isHallway = item.feature.type === 'hallway';
                    return (
                      <div
                        key={item.feature.id}
                        className={`rounded-lg border border-dashed flex flex-col items-center justify-center text-center shrink-0 ${
                          isHallway
                            ? 'border-[#0FA9B3]/60 bg-[#E6F7F8]/60'
                            : 'border-[#B2E5E8] bg-[#F4FAFB]'
                        } ${compact ? 'w-[54px] px-1 py-1 gap-0.5' : 'w-full min-w-0 px-1.5 py-2 gap-1'}`}
                      >
                        <div
                          className={`${
                            compact ? 'w-4 h-4' : 'w-6 h-6'
                          } rounded bg-white border border-[#D9EFF1] flex items-center justify-center text-[#0FA9B3]`}
                        >
                          {isHallway ? (
                            <ArrowLeftRight className={compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} />
                          ) : (
                            <ArrowUpDown className={compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} />
                          )}
                        </div>
                        <span
                          className={`${
                            compact ? 'text-[8px]' : 'text-[10px]'
                          } font-bold leading-tight ${
                            isHallway ? 'text-[#0B8A93] uppercase' : 'text-slate-600'
                          }`}
                        >
                          {compact
                            ? isHallway
                              ? 'Hành lang'
                              : 'Thang'
                            : item.feature.label ||
                              (isHallway ? 'HÀNH LANG' : 'Thang bộ · Thang máy')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Corridor Strips (HÀNH LANG) */}
              {stripFeatures.map((stripFt) => (
                <div
                  key={stripFt.id}
                  className={`rounded border border-dashed border-[#B2E5E8] bg-[#F4FAFB] text-[#0B8A93]/90 flex items-center justify-between font-bold uppercase min-w-0 overflow-hidden ${
                    compact
                      ? 'h-4 px-2 text-[8px] tracking-[0.14em]'
                      : 'h-6 px-2 sm:px-3 text-[9px] sm:text-[10px] tracking-[0.12em] sm:tracking-[0.18em]'
                  }`}
                >
                  <span aria-hidden="true" className="shrink-0">•••</span>
                  <span className="truncate px-1">{stripFt.label || 'HÀNH LANG'}</span>
                  <span aria-hidden="true" className="shrink-0">•••</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Basement Footer Strip: HẦM XE */}
      <div
        className={`bg-[#0F292E] text-white flex flex-wrap items-center justify-between gap-2 shrink-0 ${
          compact ? 'px-2.5 py-1.5' : 'px-3 sm:px-4 py-2.5'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <div
            className={`${
              compact ? 'w-5 h-5' : 'w-7 h-7'
            } rounded-md bg-[#0FA9B3]/20 text-[#0FA9B3] flex items-center justify-center shrink-0`}
          >
            <Bike className={compact ? 'w-3 h-3' : 'w-4 h-4'} />
          </div>
          <span
            className={`${
              compact ? 'text-[10px]' : 'text-xs sm:text-sm'
            } font-extrabold tracking-[0.16em] uppercase`}
          >
            HẦM XE
          </span>
        </div>
        <div
          className={`${
            compact ? 'text-[10px]' : 'text-xs'
          } text-[#D9EFF1] tabular-nums truncate`}
        >
          {stats.totalVehicles} xe ·{' '}
          {(building.freeVehiclesPerRoom ?? 0) > 0
            ? `Miễn ${building.freeVehiclesPerRoom} xe/p · `
            : ''}
          {formatVND(parkingFee)}/xe
        </div>
      </div>
    </div>
  );
}
