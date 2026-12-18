import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Building2,
  Check,
  Copy,
  FileCheck2,
  IdCard,
  Phone,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  RESIDENCE_STATUS_LABELS,
  ResidenceOpenTarget,
  ResidenceStatus,
  Room,
  findMatchingResidenceForMember,
  getEffectiveBuildingDistrict,
  normalizeLicensePlate,
} from '../types';
import { RoomModalTab } from '../components/RoomActionModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import {
  TenantsVehicleFilter,
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

interface TenantsPageProps {
  initialVehicleOnly?: boolean;
  onConsumeInitial?: () => void;
  onOpenRoom: (roomId: string, tab?: RoomModalTab) => void;
  onOpenResidence?: (target: ResidenceOpenTarget) => void;
}

interface TenantEntry {
  id: string;
  memberId?: string;
  residenceId?: string | null;
  fullName: string;
  phone: string;
  cccdNumber: string;
  vehicleType: string;
  licensePlate: string;
  hasVehicle: boolean;
  isRepresentative: boolean;
  room: Room;
  buildingId: string;
  buildingName: string;
  district: string;
  residenceStatus: ResidenceStatus | 'none';
}

const RESIDENCE_TEXT_CLASS: Record<ResidenceStatus | 'none', string> = {
  registered: 'text-[#0B8A93]',
  expiring: 'text-amber-700',
  unregistered: 'text-rose-700',
  none: 'text-rose-700',
};

export function TenantsPage({
  initialVehicleOnly,
  onConsumeInitial,
  onOpenRoom,
  onOpenResidence,
}: TenantsPageProps) {
  const { buildings, rooms, residences, activePermissions, showToast } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState(
    () => loadPersistedNavState().tenDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState(
    () => loadPersistedNavState().tenBuilding || 'all'
  );
  const [vehicleFilter, setVehicleFilter] = useState<TenantsVehicleFilter>(
    () => loadPersistedNavState().tenVeh || 'all'
  );
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);

  useEffect(() => {
    updatePersistedNavState({
      tenDistrict: selectedDistrict,
      tenBuilding: selectedBuildingId,
      tenVeh: vehicleFilter,
    });
  }, [selectedDistrict, selectedBuildingId, vehicleFilter]);

  useEffect(() => {
    if (initialVehicleOnly) {
      setVehicleFilter('with_vehicle');
      onConsumeInitial?.();
    }
  }, [initialVehicleOnly, onConsumeInitial]);

  const buildingMap = useMemo(() => {
    const map = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => map.set(b.id, b));
    return map;
  }, [buildings]);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  const allTenants = useMemo<TenantEntry[]>(() => {
    const list: TenantEntry[] = [];

    rooms.forEach((room) => {
      if (room.status === 'vacant' || room.status === 'maintenance') return;

      const bld = buildingMap.get(room.buildingId);
      const buildingName = bld?.name || 'Zin Home';
      const district = bld ? getEffectiveBuildingDistrict(bld) : '';

      if (room.members && room.members.length > 0) {
        const usedResIds = new Set<string>();
        room.members.forEach((m, index) => {
          const isRep = Boolean(m.isRepresentative || index === 0);
          const resolvedName = m.fullName || (isRep ? room.tenantName : '') || 'Khách thuê';
          const resolvedPhone = m.phone || (isRep ? room.tenantPhone : '') || '';
          const matchedRes = findMatchingResidenceForMember(residences, {
            buildingId: room.buildingId,
            roomId: room.id,
            memberId: m.id,
            phone: resolvedPhone,
            cccdNumber: m.cccdNumber,
            fullName: resolvedName,
            excludeIds: usedResIds,
          });
          if (matchedRes) {
            usedResIds.add(matchedRes.id);
          }

          const vehicleType = (m.vehicleType || 'Không có xe').trim();
          const plate = normalizeLicensePlate(m.licensePlate || '');
          const hasVehicle =
            (vehicleType !== '' && vehicleType !== 'Không có xe') || plate !== '';
          list.push({
            id: `${room.id}_${m.id || index}`,
            memberId: m.id,
            residenceId: matchedRes?.id || null,
            fullName: resolvedName,
            phone: resolvedPhone,
            cccdNumber: matchedRes?.cccdNumber || m.cccdNumber || '',
            vehicleType,
            licensePlate: plate,
            hasVehicle,
            isRepresentative: isRep,
            room,
            buildingId: room.buildingId,
            buildingName,
            district,
            residenceStatus: matchedRes?.status || m.residenceStatus || 'none',
          });
        });
      } else if (room.tenantName.trim()) {
        const matchedRes =
          findMatchingResidenceForMember(residences, {
            buildingId: room.buildingId,
            roomId: room.id,
            phone: room.tenantPhone,
            fullName: room.tenantName,
          }) || residences.find((r) => r.roomId === room.id);
        const hasVehicle = (room.vehicleCount || 0) > 0;
        list.push({
          id: `${room.id}_rep`,
          residenceId: matchedRes?.id || null,
          fullName: room.tenantName.trim(),
          phone: room.tenantPhone || '',
          cccdNumber: matchedRes?.cccdNumber || '',
          vehicleType: hasVehicle ? 'Xe máy' : 'Không có xe',
          licensePlate: '',
          hasVehicle,
          isRepresentative: true,
          room,
          buildingId: room.buildingId,
          buildingName,
          district,
          residenceStatus: matchedRes?.status || 'none',
        });
      }
    });

    return list.sort((a, b) => {
      const bCmp = a.buildingName.localeCompare(b.buildingName, 'vi');
      if (bCmp !== 0) return bCmp;
      const rCmp = a.room.code.localeCompare(b.room.code, 'vi', { numeric: true });
      if (rCmp !== 0) return rCmp;
      return a.isRepresentative === b.isRepresentative ? 0 : a.isRepresentative ? -1 : 1;
    });
  }, [rooms, buildingMap, residences]);

  const scopedTenants = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    return allTenants.filter((t) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(t.buildingId)) {
        return false;
      }
      if (selectedBuildingId !== 'all' && t.buildingId !== selectedBuildingId) {
        return false;
      }
      return true;
    });
  }, [allTenants, buildingsInDistrict, selectedDistrict, selectedBuildingId]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTenants.filter((t) => {
      if (vehicleFilter === 'with_vehicle' && !t.hasVehicle) return false;
      if (!q) return true;
      const haystack = [
        t.fullName,
        t.phone,
        t.cccdNumber,
        t.licensePlate,
        t.vehicleType,
        t.room.code,
        t.buildingName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [scopedTenants, vehicleFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = scopedTenants.length;
    const withVehicle = scopedTenants.filter((t) => t.hasVehicle).length;
    const pendingRes = scopedTenants.filter(
      (t) => t.isRepresentative && t.residenceStatus !== 'registered'
    ).length;
    return { total, withVehicle, pendingRes };
  }, [scopedTenants]);

  const handleCopyPhone = async (e: React.MouseEvent, tenant: TenantEntry) => {
    e.stopPropagation();
    if (!tenant.phone) return;
    try {
      await navigator.clipboard.writeText(tenant.phone);
      setCopiedPhoneId(tenant.id);
      showToast(`Đã sao chép SĐT của ${tenant.fullName}: ${tenant.phone}`);
      setTimeout(() => {
        setCopiedPhoneId((prev) => (prev === tenant.id ? null : prev));
      }, 2000);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            {vehicleFilter === 'with_vehicle'
              ? 'Danh sách xe & Biển số'
              : 'Danh sách người thuê'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tra cứu nhanh khách thuê theo tên, số điện thoại, CCCD, biển số xe và số phòng toàn hệ thống.
          </p>
        </div>

        {/* Mode Switch: All Tenants vs Vehicles */}
        <div className="inline-flex items-center p-1 rounded-xl bg-white border border-[#D9EFF1] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setVehicleFilter('all')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              vehicleFilter === 'all'
                ? 'bg-[#0FA9B3] text-white'
                : 'text-slate-600 hover:text-[#0F292E]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Tất cả ({stats.total})</span>
          </button>
          <button
            type="button"
            onClick={() => setVehicleFilter('with_vehicle')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              vehicleFilter === 'with_vehicle'
                ? 'bg-[#F59E0B] text-white'
                : 'text-slate-600 hover:text-[#0F292E]'
            }`}
          >
            <Bike className="w-3.5 h-3.5" />
            <span>Có xe / Biển số ({stats.withVehicle})</span>
          </button>
        </div>
      </div>

      {/* Quick Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Tổng người thuê</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5">{stats.total}</p>
        </div>
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Xe đăng ký</p>
          <p className="text-xl font-bold text-[#0FA9B3] tabular-nums mt-0.5">
            {stats.withVehicle}
          </p>
        </div>
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Chờ hoàn tất tạm trú</p>
          <p className="text-xl font-bold text-[#F59E0B] tabular-nums mt-0.5">
            {stats.pendingRes}
          </p>
        </div>
      </div>

      {/* Search + District + Building Filters */}
      <div className="zin-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên khách, SĐT, số CCCD, biển số xe, mã phòng..."
              className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/60 focus:bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="md:col-span-5">
            <select
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              aria-label="Lọc theo tòa nhà"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">
                {selectedDistrict === 'all'
                  ? `Tất cả tòa nhà (${buildings.length})`
                  : `Tất cả tòa nhà thuộc ${selectedDistrict} (${buildingsInDistrict.length})`}
              </option>
              {buildingsInDistrict.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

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
      </div>

      {/* Tenant Directory Cards */}
      {filteredTenants.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Không tìm thấy người thuê phù hợp
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Thử đổi từ khóa tìm kiếm hoặc chọn tòa nhà khác để xem danh sách khách đang lưu trú.
          </p>
          {(searchQuery || selectedDistrict !== 'all' || selectedBuildingId !== 'all' || vehicleFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedDistrict('all');
                setSelectedBuildingId('all');
                setVehicleFilter('all');
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTenants.map((tenant) => {
            const resLabel =
              tenant.residenceStatus === 'none'
                ? 'Chưa khai báo tạm trú'
                : RESIDENCE_STATUS_LABELS[tenant.residenceStatus];

            return (
              <article
                key={tenant.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenRoom(tenant.room.id, 'members')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenRoom(tenant.room.id, 'members');
                  }
                }}
                className="zin-card p-4 sm:p-5 flex flex-col justify-between gap-3.5 cursor-pointer hover:border-[#0FA9B3]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
              >
                <div className="space-y-2.5">
                  {/* Name + Room */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-base font-bold text-[#0F292E] truncate">
                          {tenant.fullName}
                        </h3>
                        {tenant.isRepresentative && (
                          <span
                            title="Người đại diện hợp đồng"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B8A93]"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Đại diện</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                        <Building2 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                        <span className="font-bold text-[#0F292E]">
                          Phòng {tenant.room.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {tenant.buildingName.replace('Zin Home — ', '')}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Metadata lines (unboxed typographic style) */}
                  <div className="space-y-1.5 text-xs text-slate-600 pt-1">
                    <div className="flex items-center gap-2">
                      <Bike
                        className={`w-3.5 h-3.5 shrink-0 ${
                          tenant.hasVehicle ? 'text-[#F59E0B]' : 'text-slate-400'
                        }`}
                      />
                      {tenant.hasVehicle ? (
                        <span className="font-medium text-[#0F292E] tabular-nums">
                          {tenant.vehicleType}
                          {tenant.licensePlate ? ` · Biển số ${tenant.licensePlate}` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-400">Không đăng ký xe</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                      <span className={`font-semibold ${RESIDENCE_TEXT_CLASS[tenant.residenceStatus]}`}>
                        {resLabel}
                      </span>
                      {tenant.cccdNumber && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-600">
                            CCCD {tenant.cccdNumber}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Actions: Call / Copy / Room Detail */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {tenant.phone ? (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-semibold text-[#0F292E] tabular-nums truncate">
                        {tenant.phone}
                      </span>
                      <a
                        href={`tel:${tenant.phone.replace(/\s+/g, '')}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Gọi ${tenant.fullName}`}
                        title="Gọi điện"
                        className="min-h-[36px] min-w-[36px] rounded-lg border border-[#D9EFF1] bg-[#F4FAFB] hover:border-[#0FA9B3] text-[#0FA9B3] inline-flex items-center justify-center transition-colors shrink-0"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={(e) => handleCopyPhone(e, tenant)}
                        aria-label={`Sao chép SĐT ${tenant.fullName}`}
                        title="Copy SĐT / Zalo"
                        className="min-h-[36px] min-w-[36px] rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 inline-flex items-center justify-center transition-colors shrink-0"
                      >
                        {copiedPhoneId === tenant.id ? (
                          <Check className="w-3.5 h-3.5 text-[#0FA9B3]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Chưa có SĐT</span>
                  )}

                  <div className="flex items-center gap-2 shrink-0">
                    {onOpenResidence && activePermissions.residence.view && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenResidence({
                            residenceId: tenant.residenceId || null,
                            buildingId: tenant.buildingId,
                            roomId: tenant.room.id,
                            memberId: tenant.memberId || null,
                            tenantName: tenant.fullName,
                            phone: tenant.phone,
                            cccdNumber: tenant.cccdNumber,
                          });
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-[#F4FAFB] hover:border-[#0FA9B3] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <IdCard className="w-3.5 h-3.5" />
                        <span>Tạm trú</span>
                      </button>
                    )}
                    <span className="text-xs font-semibold text-[#0FA9B3] whitespace-nowrap">
                      Phòng →
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
