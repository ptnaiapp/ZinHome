import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  LayoutGrid,
  MapPin,
  Settings2,
  TableProperties,
  Zap,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  NavTab,
  formatBuildingWaterDefaultLabel,
  formatVND,
  getEffectiveBuildingDistrict,
} from '../types';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import {
  ClosingDisplayMode,
  RoomsExcelTable,
} from '../components/RoomsExcelTable';
import { BuildingDetailModal } from '../components/BuildingDetailModal';
import { RoomActionModal } from '../components/RoomActionModal';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

interface UtilityClosingPageProps {
  onNavigate?: (tab: NavTab) => void;
  initialBuildingId?: string | null;
  onConsumeInitial?: () => void;
}

export function UtilityClosingPage({
  onNavigate,
  initialBuildingId,
  onConsumeInitial,
}: UtilityClosingPageProps) {
  const { buildings, rooms, activePermissions } = useStore();

  const canViewBuildings = activePermissions.buildings.view;

  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().utilDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().utilBuilding || buildings[0]?.id || ''
  );
  const [viewMode, setViewMode] = useState<ClosingDisplayMode>(
    () => loadPersistedNavState().utilView || 'excel'
  );
  const [billingMonth, setBillingMonth] = useState<string>(
    () => loadPersistedNavState().utilMonth
  );

  const [showBuildingConfig, setShowBuildingConfig] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  useEffect(() => {
    if (
      buildingsInDistrict.length > 0 &&
      !buildingsInDistrict.some((b) => b.id === selectedBuildingId)
    ) {
      setSelectedBuildingId(buildingsInDistrict[0].id);
    }
  }, [buildingsInDistrict, selectedBuildingId]);

  useEffect(() => {
    updatePersistedNavState({
      utilDistrict: selectedDistrict,
      utilBuilding: selectedBuildingId,
      utilView: viewMode,
      utilMonth: billingMonth,
    });
  }, [selectedDistrict, selectedBuildingId, viewMode, billingMonth]);

  useEffect(() => {
    if (!initialBuildingId) return;
    if (buildings.some((b) => b.id === initialBuildingId)) {
      setSelectedDistrict('all');
      setSelectedBuildingId(initialBuildingId);
    }
    onConsumeInitial?.();
  }, [initialBuildingId, buildings, onConsumeInitial]);

  const activeBuilding = useMemo(() => {
    return (
      buildingsInDistrict.find((b) => b.id === selectedBuildingId) ||
      buildingsInDistrict[0] ||
      null
    );
  }, [buildingsInDistrict, selectedBuildingId]);

  const buildingRooms = useMemo(() => {
    if (!activeBuilding) return [];
    return rooms
      .filter((r) => r.buildingId === activeBuilding.id)
      .sort((a, b) =>
        a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' })
      );
  }, [rooms, activeBuilding]);

  const syncedActiveRoom = useMemo(() => {
    if (!activeRoomId) return null;
    return rooms.find((r) => r.id === activeRoomId) || null;
  }, [activeRoomId, rooms]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/80 text-[#F59E0B] flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
              Chốt điện nước
            </h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Bảng lưới kiểu Excel ưu tiên nhập Số mới trước Số cũ sau, tự tính tiền real-time và lưu đồng bộ Cloud.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* View Mode Switcher: Bảng Excel (Mặc định) vs Dạng thẻ */}
          <div
            role="group"
            aria-label="Chế độ hiển thị chốt điện nước"
            className="inline-flex items-center p-1 rounded-xl bg-white border border-[#D9EFF1]"
          >
            <button
              type="button"
              onClick={() => setViewMode('excel')}
              aria-pressed={viewMode === 'excel'}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'excel'
                  ? 'bg-[#0FA9B3] text-white'
                  : 'text-slate-600 hover:text-[#0F292E]'
              }`}
            >
              <TableProperties className="w-3.5 h-3.5" />
              <span>Bảng Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-[#0FA9B3] text-white'
                  : 'text-slate-600 hover:text-[#0F292E]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Dạng thẻ</span>
            </button>
          </div>

          {canViewBuildings && (activeBuilding || onNavigate) && (
            <button
              type="button"
              onClick={() => {
                if (activeBuilding) {
                  setShowBuildingConfig(true);
                } else if (onNavigate) {
                  onNavigate('buildings');
                }
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-4 h-4 text-[#0FA9B3]" />
              <span>Đơn giá tòa nhà</span>
            </button>
          )}
        </div>
      </div>

      {/* District Quick Filter + Building Selector Tabs */}
      {buildings.length > 0 && (
        <div className="space-y-2.5">
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            compact
          />

          {buildingsInDistrict.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {buildingsInDistrict.map((bld) => {
                const active = activeBuilding?.id === bld.id;
                const roomCount = rooms.filter((r) => r.buildingId === bld.id).length;
                return (
                  <button
                    key={bld.id}
                    type="button"
                    onClick={() => setSelectedBuildingId(bld.id)}
                    className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                        : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                    }`}
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>{bld.name}</span>
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        active ? 'text-[#E6F7F8]' : 'text-slate-400'
                      }`}
                    >
                      ({roomCount})
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!activeBuilding ? (
        buildings.length > 0 ? (
          <div className="zin-card p-8 text-center space-y-3">
            <MapPin className="w-9 h-9 text-[#0FA9B3] mx-auto" />
            <h2 className="text-base font-bold text-[#0F292E]">
              Chưa có tòa nhà nào tại{' '}
              {selectedDistrict === '__unassigned__' ? 'nhóm khác' : selectedDistrict}
            </h2>
            <button
              type="button"
              onClick={() => setSelectedDistrict('all')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
            >
              Xem tất cả quận
            </button>
          </div>
        ) : (
          <div className="zin-card p-10 text-center space-y-3">
            <Building2 className="w-10 h-10 text-[#0FA9B3] mx-auto" />
            <h2 className="text-base font-bold text-[#0F292E]">Chưa có tòa nhà nào</h2>
            <p className="text-sm text-slate-500">
              Hãy thêm tòa nhà trước khi chốt chỉ số điện nước hàng tháng.
            </p>
            {onNavigate && canViewBuildings && (
              <button
                type="button"
                onClick={() => onNavigate('buildings')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
              >
                Đi tới quản lý Tòa nhà
              </button>
            )}
          </div>
        )
      ) : (
        <>
          {/* Active Building Rate Policy Strip */}
          <div className="zin-card px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F292E] min-w-0">
              <MapPin className="w-4 h-4 text-[#0FA9B3] shrink-0" />
              {getEffectiveBuildingDistrict(activeBuilding) && (
                <span className="px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-bold whitespace-nowrap shrink-0">
                  {getEffectiveBuildingDistrict(activeBuilding)}
                </span>
              )}
              <span className="truncate">{activeBuilding.address}</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span>
                Điện <strong className="text-[#0F292E]">{formatVND(activeBuilding.defaultElecPrice)}/kWh</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Nước mặc định{' '}
                <strong className="text-[#0F292E]">
                  {formatBuildingWaterDefaultLabel(activeBuilding)}
                </strong>
                <span className="text-slate-400">
                  {' '}
                  (m³: {formatVND(activeBuilding.defaultWaterPrice)} · người:{' '}
                  {formatVND(activeBuilding.waterPerPersonPrice)} · phòng:{' '}
                  {formatVND(activeBuilding.waterPerRoomPrice ?? 150000)})
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Sinh hoạt <strong className="text-[#0F292E]">{formatVND(activeBuilding.defaultServiceFee)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Xe <strong className="text-[#0F292E]">{formatVND(activeBuilding.vehicleFee ?? activeBuilding.defaultParkingFee)}/chiếc</strong>
                {(activeBuilding.freeVehiclesPerRoom ?? 0) > 0
                  ? ` (miễn ${activeBuilding.freeVehiclesPerRoom} xe/phòng)`
                  : ''}
              </span>
            </div>
          </div>

          {buildingRooms.length === 0 ? (
            <div className="zin-card p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">
                {activeBuilding.name} hiện chưa có phòng nào để chốt điện nước.
              </p>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('rooms')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                >
                  Đi tới Sơ đồ phòng
                </button>
              )}
            </div>
          ) : (
            <RoomsExcelTable
              rooms={buildingRooms}
              building={activeBuilding}
              billingMonth={billingMonth}
              onChangeBillingMonth={setBillingMonth}
              displayMode={viewMode}
              onOpenRoomDetail={(roomId) => setActiveRoomId(roomId)}
            />
          )}
        </>
      )}

      {syncedActiveRoom && activeBuilding && (
        <RoomActionModal
          room={syncedActiveRoom}
          building={activeBuilding}
          initialTab="edit"
          onClose={() => setActiveRoomId(null)}
        />
      )}

      {showBuildingConfig && activeBuilding && (
        <BuildingDetailModal
          building={activeBuilding}
          roomCount={buildingRooms.length}
          vacantCount={buildingRooms.filter((r) => r.status === 'vacant').length}
          initialTab="info"
          onClose={() => setShowBuildingConfig(false)}
        />
      )}
    </div>
  );
}
