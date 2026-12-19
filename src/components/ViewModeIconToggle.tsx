import React from 'react';
import { LayoutGrid, Table2 } from 'lucide-react';

export type ViewModeOption = 'cards' | 'table';

interface ViewModeIconToggleProps {
  value: ViewModeOption;
  onChange: (next: ViewModeOption) => void;
  size?: 'sm' | 'md';
  cardsLabel?: string;
  tableLabel?: string;
  ariaLabel?: string;
  className?: string;
}

export function ViewModeIconToggle({
  value,
  onChange,
  size = 'md',
  cardsLabel = 'Dạng thẻ',
  tableLabel = 'Dạng bảng',
  ariaLabel = 'Chuyển đổi chế độ hiển thị',
  className = '',
}: ViewModeIconToggleProps) {
  const buttonSizeClass =
    size === 'sm' ? 'w-8 h-8' : 'w-8 h-8 sm:w-9 sm:h-9';
  const iconSizeClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-[#D9EFF1] shrink-0 ${className}`}
    >
      <button
        type="button"
        onClick={() => onChange('cards')}
        aria-pressed={value === 'cards'}
        aria-label={cardsLabel}
        title={cardsLabel}
        className={`${buttonSizeClass} shrink-0 rounded-lg border inline-flex items-center justify-center transition-colors ${
          value === 'cards'
            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
            : 'bg-[#F4FAFB] border-[#D9EFF1] text-slate-600 hover:text-[#0F292E] hover:border-[#0FA9B3]/50'
        }`}
      >
        <LayoutGrid className={iconSizeClass} aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => onChange('table')}
        aria-pressed={value === 'table'}
        aria-label={tableLabel}
        title={tableLabel}
        className={`${buttonSizeClass} shrink-0 rounded-lg border inline-flex items-center justify-center transition-colors ${
          value === 'table'
            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
            : 'bg-[#F4FAFB] border-[#D9EFF1] text-slate-600 hover:text-[#0F292E] hover:border-[#0FA9B3]/50'
        }`}
      >
        <Table2 className={iconSizeClass} aria-hidden="true" />
      </button>
    </div>
  );
}
