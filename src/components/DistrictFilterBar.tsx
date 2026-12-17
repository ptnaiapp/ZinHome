import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, MapPin } from 'lucide-react';
import {
  Building,
  HCMC_DISTRICTS,
  getEffectiveBuildingDistrict,
} from '../types';

interface DistrictFilterBarProps {
  buildings: Building[];
  selectedDistrict: string;
  onSelectDistrict: (district: string) => void;
  compact?: boolean;
}

export function DistrictFilterBar({
  buildings,
  selectedDistrict,
  onSelectDistrict,
  compact = false,
}: DistrictFilterBarProps) {
  const [showAllDistricts, setShowAllDistricts] = useState(false);

  const { activeEntries, unassignedCount, countsMap } = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;

    buildings.forEach((b) => {
      const d = getEffectiveBuildingDistrict(b);
      if (!d) {
        unassigned += 1;
        return;
      }
      counts.set(d, (counts.get(d) || 0) + 1);
    });

    // Prioritize districts that currently have buildings (highest count first, then HCMC order)
    const active = Array.from(counts.entries())
      .map(([district, count]) => ({
        district,
        count,
        order: HCMC_DISTRICTS.indexOf(district as (typeof HCMC_DISTRICTS)[number]),
      }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        const ao = a.order === -1 ? 999 : a.order;
        const bo = b.order === -1 ? 999 : b.order;
        return ao - bo;
      });

    return { activeEntries: active, unassignedCount: unassigned, countsMap: counts };
  }, [buildings]);

  const remainingDistricts = useMemo(
    () => HCMC_DISTRICTS.filter((d) => !countsMap.has(d)),
    [countsMap]
  );

  if (buildings.length === 0) return null;

  const btnPadding = compact ? 'min-h-[34px] px-3 py-1 text-xs' : 'min-h-[38px] px-3.5 py-1.5 text-xs sm:text-[13px]';

  return (
    <div className="space-y-2 min-w-0 max-w-full">
      <div className="flex items-center gap-2 flex-nowrap overflow-x-auto pb-1 min-w-0 max-w-full">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0 pr-0.5">
          <MapPin className="w-3.5 h-3.5 text-[#0FA9B3]" />
          <span>Quận:</span>
        </span>

        <button
          type="button"
          onClick={() => onSelectDistrict('all')}
          className={`${btnPadding} rounded-xl border font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
            selectedDistrict === 'all'
              ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
              : 'bg-white border-[#D9EFF1] text-slate-700 hover:border-[#0FA9B3]/60 hover:text-[#0B8A93]'
          }`}
        >
          <span>Tất cả ({buildings.length})</span>
        </button>

        {activeEntries.map(({ district, count }) => {
          const active = selectedDistrict === district;
          return (
            <button
              key={district}
              type="button"
              onClick={() => onSelectDistrict(active ? 'all' : district)}
              className={`${btnPadding} rounded-xl border font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                active
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                  : 'bg-white border-[#D9EFF1] text-slate-700 hover:border-[#0FA9B3]/60 hover:text-[#0B8A93]'
              }`}
            >
              <span>{district}</span>
              <span className={active ? 'text-white/85' : 'text-slate-400'}>({count})</span>
            </button>
          );
        })}

        {unassignedCount > 0 && (
          <button
            type="button"
            onClick={() =>
              onSelectDistrict(
                selectedDistrict === '__unassigned__' ? 'all' : '__unassigned__'
              )
            }
            className={`${btnPadding} rounded-xl border font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              selectedDistrict === '__unassigned__'
                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                : 'bg-white border-[#D9EFF1] text-slate-600 hover:border-[#0FA9B3]/60'
            }`}
          >
            <span>Khác ({unassignedCount})</span>
          </button>
        )}

        {remainingDistricts.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAllDistricts((prev) => !prev)}
            className={`${btnPadding} rounded-xl border border-dashed border-[#B2E5E8] bg-[#F4FAFB] hover:bg-white text-slate-600 hover:text-[#0B8A93] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0`}
          >
            <span>{showAllDistricts ? 'Thu gọn quận' : 'Xem tất cả quận Sài Gòn'}</span>
            {showAllDistricts ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        )}
      </div>

      {showAllDistricts && remainingDistricts.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap rounded-xl bg-white border border-[#D9EFF1] p-2.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1 whitespace-nowrap">
            Các quận khác tại TP.HCM:
          </span>
          {remainingDistricts.map((district) => {
            const active = selectedDistrict === district;
            return (
              <button
                key={district}
                type="button"
                onClick={() => onSelectDistrict(active ? 'all' : district)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white font-semibold'
                    : 'bg-[#F4FAFB] border-[#D9EFF1] text-slate-600 hover:bg-white hover:border-[#0FA9B3]/60 hover:text-[#0B8A93]'
                }`}
              >
                {district} (0)
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
