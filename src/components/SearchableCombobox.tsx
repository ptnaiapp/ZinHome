import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  allOptionLabel: string;
  allOptionValue?: string;
  placeholder?: string;
  ariaLabel?: string;
  emptyText?: string;
  className?: string;
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function SearchableCombobox({
  value,
  onChange,
  options,
  allOptionLabel,
  allOptionValue = 'all',
  placeholder,
  ariaLabel,
  emptyText = 'Không tìm thấy kết quả',
  className = '',
}: SearchableComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedOption = useMemo(
    () => (value === allOptionValue ? null : options.find((o) => o.value === value) || null),
    [options, value, allOptionValue]
  );

  // Sync display text when closed or selection changes externally
  useEffect(() => {
    if (!open) {
      setQuery(selectedOption ? selectedOption.label : '');
    }
  }, [open, selectedOption]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = normalizeText(query);
    if (!q || (selectedOption && query === selectedOption.label)) {
      return options;
    }
    return options.filter((opt) =>
      normalizeText(`${opt.label} ${opt.sublabel || ''}`).includes(q)
    );
  }, [options, query, selectedOption]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    if (val === allOptionValue) {
      setQuery('');
    } else {
      const found = options.find((o) => o.value === val);
      setQuery(found ? found.label : '');
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onChange(allOptionValue);
    setQuery('');
    setOpen(false);
  };

  const hasClearable = value !== allOptionValue || query.trim().length > 0;

  return (
    <div ref={containerRef} className={`relative min-w-0 w-full ${className}`}>
      <div className="relative flex items-center min-w-0">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel || allOptionLabel}
          autoComplete="off"
          value={query}
          placeholder={placeholder || allOptionLabel}
          onFocus={() => {
            setOpen(true);
            if (selectedOption && query === selectedOption.label) {
              setQuery('');
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              if (filteredOptions.length > 0) {
                handleSelect(filteredOptions[0].value);
              } else {
                handleSelect(allOptionValue);
              }
            }
          }}
          className="w-full min-w-0 min-h-[42px] pl-3 pr-14 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-[#0F292E] placeholder:text-slate-500 placeholder:font-normal focus:outline-none focus:border-[#0FA9B3] focus:ring-2 focus:ring-[#0FA9B3]/15 truncate"
        />

        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {hasClearable && (
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={handleClear}
              aria-label={`Xóa lọc ${allOptionLabel}`}
              title="Xóa chọn"
              className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              if (open) {
                setOpen(false);
              } else {
                setOpen(true);
                inputRef.current?.focus();
              }
            }}
            aria-label={`Mở danh sách ${allOptionLabel}`}
            className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 max-h-60 overflow-y-auto rounded-xl border border-[#D9EFF1] bg-white shadow-lg py-1"
        >
          <li role="option" aria-selected={value === allOptionValue}>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(allOptionValue);
              }}
              className={`w-full text-left px-3 py-2 text-xs sm:text-sm transition-colors flex items-center justify-between gap-2 ${
                value === allOptionValue
                  ? 'bg-[#E6F7F8] text-[#0B8A93] font-semibold'
                  : 'text-slate-700 hover:bg-[#F4FAFB]'
              }`}
            >
              <span className="truncate">{allOptionLabel}</span>
            </button>
          </li>

          {filteredOptions.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-slate-400 text-center">
              {emptyText}
            </li>
          ) : (
            filteredOptions.map((opt) => {
              const active = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(opt.value);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs sm:text-sm transition-colors ${
                      active
                        ? 'bg-[#E6F7F8] text-[#0B8A93] font-semibold'
                        : 'text-[#0F292E] hover:bg-[#F4FAFB]'
                    }`}
                  >
                    <p className="truncate">{opt.label}</p>
                    {opt.sublabel && (
                      <p className="text-[11px] text-slate-500 font-normal truncate">
                        {opt.sublabel}
                      </p>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
