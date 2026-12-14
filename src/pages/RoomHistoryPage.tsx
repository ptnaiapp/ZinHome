import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  FileCheck2,
  History,
  Receipt,
  Search,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  RoomHistoryRecord,
  RoomHistoryType,
  formatVND,
  getEffectiveBuildingDistrict,
} from '../types';
import { RoomModalTab } from '../components/RoomActionModal';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

interface RoomHistoryPageProps {
  onOpenRoom: (roomId: string, tab?: RoomModalTab) => void;
}

const TYPE_META: Record<
  RoomHistoryType,
  {
    label: string;
    textClass: string;
    iconBg: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  invoice: {
    label: 'Hóa đơn',
    textClass: 'text-[#0B8A93]',
    iconBg: 'bg-[#E6F7F8] text-[#0FA9B3]',
    icon: Receipt,
  },
  tenant: {
    label: 'Khách thuê',
    textClass: 'text-sky-700',
    iconBg: 'bg-sky-50 text-sky-600',
    icon: Users,
  },
  contract_residence: {
    label: 'HĐ & Tạm trú',
    textClass: 'text-[#0B8A93]',
    iconBg: 'bg-[#E6F7F8] text-[#0B8A93]',
    icon: FileCheck2,
  },
  maintenance: {
    label: 'Bảo trì',
    textClass: 'text-amber-700',
    iconBg: 'bg-amber-50 text-[#F59E0B]',
    icon: Wrench,
  },
};

export function RoomHistoryPage({ onOpenRoom }: RoomHistoryPageProps) {
  const { buildings, rooms, roomHistories } = useStore();

  const [selectedDistrict, setSelectedDistrict] = useState(
    () => loadPersistedNavState().histDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState(
    () => loadPersistedNavState().histBuilding || 'all'
  );
  const [selectedRoomId, setSelectedRoomId] = useState(
    () => loadPersistedNavState().histRoom || 'all'
  );
  const [selectedYear, setSelectedYear] = useState(
    () => loadPersistedNavState().histYear || 'all'
  );
  const [selectedMonth, setSelectedMonth] = useState(
    () => loadPersistedNavState().histMonth || 'all'
  );
  const [typeFilter, setTypeFilter] = useState<'all' | RoomHistoryType>(
    () => (loadPersistedNavState().histType as 'all' | RoomHistoryType) || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    updatePersistedNavState({
      histDistrict: selectedDistrict,
      histBuilding: selectedBuildingId,
      histRoom: selectedRoomId,
      histYear: selectedYear,
      histMonth: selectedMonth,
      histType: typeFilter,
    });
  }, [
    selectedDistrict,
    selectedBuildingId,
    selectedRoomId,
    selectedYear,
    selectedMonth,
    typeFilter,
  ]);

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

  const roomsInScope = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    return rooms
      .filter((r) => {
        if (selectedDistrict !== 'all' && !allowedBuildingIds.has(r.buildingId)) {
          return false;
        }
        if (selectedBuildingId !== 'all' && r.buildingId !== selectedBuildingId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [rooms, buildingsInDistrict, selectedDistrict, selectedBuildingId]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    roomHistories.forEach((h) => {
      const y = (h.monthKey || h.occurredAt || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [roomHistories]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    roomHistories.forEach((h) => {
      const m = (h.monthKey || h.occurredAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) {
        if (selectedYear === 'all' || m.startsWith(selectedYear)) {
          set.add(m);
        }
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [roomHistories, selectedYear]);

  const filteredRecords = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    const q = searchQuery.trim().toLowerCase();

    return [...roomHistories]
      .filter((h) => {
        if (selectedDistrict !== 'all' && !allowedBuildingIds.has(h.buildingId)) {
          return false;
        }
        if (selectedBuildingId !== 'all' && h.buildingId !== selectedBuildingId) {
          return false;
        }
        if (selectedRoomId !== 'all' && h.roomId !== selectedRoomId) {
          return false;
        }
        if (selectedYear !== 'all') {
          const itemYear = (h.monthKey || h.occurredAt || '').slice(0, 4);
          if (itemYear !== selectedYear) return false;
        }
        if (selectedMonth !== 'all') {
          const itemMonth = (h.monthKey || h.occurredAt || '').slice(0, 7);
          if (itemMonth !== selectedMonth) return false;
        }
        if (typeFilter !== 'all' && h.type !== typeFilter) {
          return false;
        }
        if (q) {
          const bName = buildingMap.get(h.buildingId)?.name || '';
          const haystack = [
            h.roomCode,
            bName,
            h.tenantName || '',
            h.content || '',
            h.handoverNote || '',
            h.handler || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dCmp = (b.occurredAt || '').localeCompare(a.occurredAt || '');
        if (dCmp !== 0) return dCmp;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [
    roomHistories,
    buildingsInDistrict,
    selectedDistrict,
    selectedBuildingId,
    selectedRoomId,
    selectedYear,
    selectedMonth,
    typeFilter,
    searchQuery,
    buildingMap,
  ]);

  const summary = useMemo(() => {
    const invoices = filteredRecords.filter((r) => r.type === 'invoice');
    const totalBilled = invoices.reduce((s, r) => s + (r.totalAmount || 0), 0);
    const totalPaid = invoices
      .filter((r) => r.paymentStatus === 'paid')
      .reduce((s, r) => s + (r.totalAmount || 0), 0);
    const maintCost = filteredRecords
      .filter((r) => r.type === 'maintenance')
      .reduce((s, r) => s + (r.cost || 0), 0);
    return {
      count: filteredRecords.length,
      invoiceCount: invoices.length,
      totalBilled,
      totalPaid,
      maintCost,
    };
  }, [filteredRecords]);

  const describeEntry = (entry: RoomHistoryRecord): string => {
    if (entry.type === 'invoice') {
      const elecText = `Điện ${entry.elecOld ?? 0}→${entry.elecNew ?? 0} (${entry.elecUsed ?? 0} kWh)`;
      const waterText =
        entry.waterMode === 'per_person'
          ? `Nước ${entry.occupants ?? 0} người`
          : entry.waterMode === 'per_room'
            ? 'Nước Khoán tháng'
            : `Nước ${entry.waterOld ?? 0}→${entry.waterNew ?? 0} (${entry.waterUsed ?? 0} m³)`;
      return `${elecText} · ${waterText}`;
    }
    if (entry.type === 'tenant') {
      return `Khách ${entry.tenantName || 'thuê'} trả phòng · ${entry.handoverNote || 'Hoàn tất bàn giao'}`;
    }
    return entry.content || 'Cập nhật vận hành phòng';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Lịch sử phòng theo tháng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Bảng tra cứu tổng hợp lịch sử chốt điện nước, hóa đơn, trả phòng, hợp đồng & bảo trì từng phòng.
          </p>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Tổng lượt ghi nhận</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5">{summary.count}</p>
        </div>
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Hóa đơn kỳ ({summary.invoiceCount})</p>
          <p className="text-xl font-bold text-[#0F292E] tabular-nums mt-0.5">
            {formatVND(summary.totalBilled)}
          </p>
        </div>
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Đã thu trong danh sách</p>
          <p className="text-xl font-bold text-[#0FA9B3] tabular-nums mt-0.5">
            {formatVND(summary.totalPaid)}
          </p>
        </div>
        <div className="zin-card px-4 py-3">
          <p className="text-xs text-slate-500">Chi phí bảo trì</p>
          <p className="text-xl font-bold text-[#F59E0B] tabular-nums mt-0.5">
            {formatVND(summary.maintCost)}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="zin-card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="sm:col-span-2 lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm số phòng, tên khách, nội dung..."
              className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/60 focus:bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="lg:col-span-3">
            <select
              value={selectedBuildingId}
              onChange={(e) => {
                setSelectedBuildingId(e.target.value);
                setSelectedRoomId('all');
              }}
              aria-label="Lọc theo tòa nhà"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả tòa nhà ({buildingsInDistrict.length})</option>
              {buildingsInDistrict.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedRoomId}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              aria-label="Lọc theo phòng"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả phòng ({roomsInScope.length})</option>
              {roomsInScope.map((r) => {
                const bShort =
                  buildingMap.get(r.buildingId)?.name.replace('Zin Home — ', '') || '';
                return (
                  <option key={r.id} value={r.id}>
                    {r.code}
                    {selectedBuildingId === 'all' && bShort ? ` · ${bShort}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="lg:col-span-1">
            <select
              value={selectedYear}
              onChange={(e) => {
                const nextYear = e.target.value;
                setSelectedYear(nextYear);
                if (
                  nextYear !== 'all' &&
                  selectedMonth !== 'all' &&
                  !selectedMonth.startsWith(nextYear)
                ) {
                  setSelectedMonth('all');
                }
              }}
              aria-label="Lọc theo năm"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Cả năm</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedMonth}
              onChange={(e) => {
                const nextMonth = e.target.value;
                setSelectedMonth(nextMonth);
                if (nextMonth !== 'all') {
                  setSelectedYear(nextMonth.slice(0, 4));
                }
              }}
              aria-label="Lọc theo tháng"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-medium text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả tháng</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  Tháng {m.slice(5, 7)}/{m.slice(0, 4)}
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
              setSelectedRoomId('all');
            }}
            compact
          />
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'invoice', label: 'Hóa đơn' },
              { id: 'tenant', label: 'Khách thuê' },
              { id: 'contract_residence', label: 'HĐ & Tạm trú' },
              { id: 'maintenance', label: 'Bảo trì' },
            ] as const
          ).map((tab) => {
            const active = typeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                    : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Table (Desktop) & Cards (Mobile) */}
      {filteredRecords.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <History className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Chưa có lịch sử phù hợp trong bộ lọc này
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Khi chốt chỉ số điện nước, thu tiền phòng, hoàn thành tạm trú hoặc ghi nhận bảo trì, hệ thống sẽ tự động lưu vào đây.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block zin-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F4FAFB] border-b border-[#D9EFF1] text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                    <th className="py-3 px-4">Phòng & Tòa nhà</th>
                    <th className="py-3 px-4">Ngày / Kỳ</th>
                    <th className="py-3 px-4">Phân loại</th>
                    <th className="py-3 px-4">Chi tiết</th>
                    <th className="py-3 px-4 text-right">Số tiền / Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRecords.map((entry) => {
                    const meta = TYPE_META[entry.type] || TYPE_META.maintenance;
                    const Icon = meta.icon;
                    const bldName =
                      buildingMap.get(entry.buildingId)?.name.replace('Zin Home — ', '') ||
                      'Zin Home';
                    const amount =
                      entry.type === 'invoice'
                        ? entry.totalAmount || 0
                        : entry.type === 'maintenance'
                          ? entry.cost || 0
                          : entry.type === 'tenant'
                            ? entry.depositAmount || 0
                            : null;

                    return (
                      <tr
                        key={entry.id}
                        onClick={() => onOpenRoom(entry.roomId, 'history')}
                        className="hover:bg-[#F4FAFB] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-bold text-[#0F292E]">{entry.roomCode}</p>
                          <p className="text-xs text-slate-500">{bldName}</p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          <p className="text-xs font-semibold text-[#0F292E]">
                            {entry.monthKey || entry.occurredAt.slice(0, 7)}
                          </p>
                          <p className="text-[11px] text-slate-500">{entry.occurredAt}</p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{meta.label}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 max-w-md truncate tabular-nums">
                          {describeEntry(entry)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
                          {amount !== null ? (
                            <div>
                              <span className="font-bold text-[#0F292E]">
                                {formatVND(amount)}
                              </span>
                              {entry.type === 'invoice' && (
                                <p
                                  className={`text-[11px] font-semibold ${
                                    entry.paymentStatus === 'paid'
                                      ? 'text-[#0FA9B3]'
                                      : entry.paymentStatus === 'debt'
                                        ? 'text-rose-600'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {entry.paymentStatus === 'paid'
                                    ? 'Đã thu'
                                    : entry.paymentStatus === 'debt'
                                      ? 'Còn nợ'
                                      : 'Chưa thu'}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-semibold text-[#0B8A93]">
                              Đã xử lý
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredRecords.map((entry) => {
              const meta = TYPE_META[entry.type] || TYPE_META.maintenance;
              const Icon = meta.icon;
              const bldName =
                buildingMap.get(entry.buildingId)?.name.replace('Zin Home — ', '') ||
                'Zin Home';
              const amount =
                entry.type === 'invoice'
                  ? entry.totalAmount || 0
                  : entry.type === 'maintenance'
                    ? entry.cost || 0
                    : null;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onOpenRoom(entry.roomId, 'history')}
                  className="w-full text-left zin-card p-4 space-y-2 hover:border-[#0FA9B3]/70 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBg}`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0F292E] truncate">
                          Phòng {entry.roomCode} · {bldName}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {meta.label} · {entry.occurredAt}
                        </p>
                      </div>
                    </div>
                    {amount !== null && (
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-sm font-bold text-[#0FA9B3]">{formatVND(amount)}</p>
                        {entry.type === 'invoice' && (
                          <p className="text-[11px] font-semibold text-slate-500">
                            {entry.paymentStatus === 'paid'
                              ? 'Đã thu'
                              : entry.paymentStatus === 'debt'
                                ? 'Còn nợ'
                                : 'Chưa thu'}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
                    {describeEntry(entry)}
                  </p>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
