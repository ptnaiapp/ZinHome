import React, { useMemo, useState } from 'react';
import { Check, MapPin, Search, Sparkles } from 'lucide-react';
import { HCMC_DISTRICTS, inferHcmcDistrict } from '../types';

interface DistrictPickerProps {
  value: string;
  onChange: (district: string) => void;
  address?: string;
  buildingName?: string;
  disabled?: boolean;
}

export function DistrictPicker({
  value,
  onChange,
  address,
  buildingName,
  disabled = false,
}: DistrictPickerProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const inferredSuggestion = useMemo(() => {
    if (!address && !buildingName) return '';
    return inferHcmcDistrict(address, buildingName);
  }, [address, buildingName]);

  const filteredDistricts = useMemo(() => {
    const q = searchTerm
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
    if (!q) return HCMC_DISTRICTS;
    return HCMC_DISTRICTS.filter((d) =>
      d
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .includes(q)
    );
  }, [searchTerm]);

  return (
    <div className="rounded-2xl border border-[#D9EFF1] bg-[#F4FAFB] p-3.5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <MapPin className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
          <span className="text-xs font-semibold text-[#0F292E]">
            Quận / Khu vực (TP.HCM)
          </span>
          {value && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-bold whitespace-nowrap">
              {value}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!disabled && inferredSuggestion && inferredSuggestion !== value && (
            <button
              type="button"
              onClick={() => onChange(inferredSuggestion)}
              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#E6F7F8] hover:bg-[#D2F2F4] border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Gợi ý: {inferredSuggestion}</span>
            </button>
          )}

          {!disabled && (
            <div className="relative w-full sm:w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm nhanh quận..."
                className="w-full min-h-[32px] pl-8 pr-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>
          )}
        </div>
      </div>

      {filteredDistricts.length === 0 ? (
        <p className="text-xs text-slate-500 py-1">
          Không tìm thấy quận phù hợp với &ldquo;{searchTerm}&rdquo;.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {filteredDistricts.map((district) => {
            const active = value === district;
            return (
              <button
                key={district}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onChange(active ? '' : district)}
                className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-60 ${
                  active
                    ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white shadow-xs'
                    : 'bg-white border-[#D9EFF1] text-slate-700 hover:border-[#0FA9B3]/60 hover:text-[#0B8A93]'
                }`}
              >
                {active && <Check className="w-3 h-3 shrink-0" />}
                <span>{district}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
