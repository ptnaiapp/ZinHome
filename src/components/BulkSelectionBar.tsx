import React from 'react';
import {
  Check,
  CheckSquare,
  FileSpreadsheet,
  Loader2,
  Save,
  Square,
  Trash2,
  X,
} from 'lucide-react';

interface SelectAllToggleButtonProps {
  allSelected: boolean;
  totalCount: number;
  selectedCount: number;
  onToggle: () => void;
  disabled?: boolean;
  label?: string;
}

export function SelectAllToggleButton({
  allSelected,
  totalCount,
  selectedCount,
  onToggle,
  disabled = false,
  label = 'Chọn tất cả',
}: SelectAllToggleButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || totalCount === 0}
      onClick={onToggle}
      aria-pressed={allSelected && totalCount > 0}
      className={`h-[34px] sm:h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums disabled:opacity-45 ${
        allSelected && totalCount > 0
          ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B8A93]'
          : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
      }`}
    >
      {allSelected && totalCount > 0 ? (
        <CheckSquare className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
      ) : (
        <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      )}
      <span>
        {allSelected && totalCount > 0
          ? `Bỏ chọn (${selectedCount})`
          : `${label} (${totalCount})`}
      </span>
    </button>
  );
}

interface ItemCheckboxProps {
  checked: boolean;
  onToggle: (e: React.MouseEvent<HTMLButtonElement>) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function ItemCheckbox({
  checked,
  onToggle,
  ariaLabel,
  size = 'sm',
  className = '',
}: ItemCheckboxProps) {
  const boxSize = size === 'sm' ? 'w-4 h-4 rounded-[5px]' : 'w-5 h-5 rounded-md';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className={`inline-flex items-center justify-center shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3] ${className}`}
    >
      <span
        className={`${boxSize} border flex items-center justify-center transition-colors ${
          checked
            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
            : 'bg-white border-slate-300 hover:border-[#0FA9B3] text-transparent'
        }`}
      >
        <Check className={`${iconSize} stroke-[3]`} />
      </span>
    </button>
  );
}

interface BulkSelectionBarProps {
  selectedCount: number;
  unitLabel?: string;
  subtitle?: string;
  saving?: boolean;
  deleting?: boolean;
  saveLabel?: string;
  exportLabel?: string;
  deleteLabel?: string;
  showSave?: boolean;
  showDelete?: boolean;
  onClear: () => void;
  onQuickSave?: () => void;
  onExportExcel: () => void;
  onDeleteSelected?: () => void;
  extraAction?: React.ReactNode;
}

export function BulkSelectionBar({
  selectedCount,
  unitLabel = 'mục',
  subtitle,
  saving = false,
  deleting = false,
  saveLabel = 'Lưu nhanh',
  exportLabel = 'Xuất Excel (.xlsx)',
  deleteLabel = 'Xóa đã chọn',
  showSave = true,
  showDelete = false,
  onClear,
  onQuickSave,
  onExportExcel,
  onDeleteSelected,
  extraAction,
}: BulkSelectionBarProps) {
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label="Thanh thao tác hàng loạt"
      className="sticky top-14 md:top-3 z-20 rounded-2xl bg-[#0F292E] text-white px-3 py-2.5 sm:px-4 sm:py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0"
    >
      <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#0FA9B3] text-white text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
            {selectedCount}
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold leading-tight truncate tabular-nums">
              Đã chọn {selectedCount} {unitLabel}
            </p>
            {subtitle && (
              <p className="text-[11px] text-white/75 truncate leading-tight mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="sm:hidden min-h-[32px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
        >
          <X className="w-3 h-3" />
          <span>Bỏ chọn</span>
        </button>
      </div>

      <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0">
        <button
          type="button"
          onClick={onClear}
          className="hidden sm:inline-flex min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white items-center gap-1 transition-colors whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          <span>Bỏ chọn</span>
        </button>

        {extraAction}

        {showSave && onQuickSave && (
          <button
            type="button"
            disabled={saving}
            onClick={onQuickSave}
            className="min-h-[34px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Save className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{saving ? 'Đang lưu...' : saveLabel}</span>
          </button>
        )}

        <button
          type="button"
          disabled={deleting}
          onClick={onExportExcel}
          className="min-h-[34px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
          <span>{exportLabel}</span>
        </button>

        {showDelete && onDeleteSelected && (
          <button
            type="button"
            disabled={saving || deleting}
            onClick={onDeleteSelected}
            className="min-h-[34px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {deleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{deleting ? 'Đang xóa...' : deleteLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
