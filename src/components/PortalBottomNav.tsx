import React from 'react';
import type { LucideIcon } from 'lucide-react';

export interface PortalBottomNavItem<T extends string = string> {
  id: T;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

interface PortalBottomNavProps<T extends string> {
  ariaLabel: string;
  items: ReadonlyArray<PortalBottomNavItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
  /** Hide on md+ screens when desktop top nav is rendered separately */
  mobileOnly?: boolean;
  /** Scroll window back to top on tab switch */
  scrollToTop?: boolean;
}

export function PortalBottomNav<T extends string>({
  ariaLabel,
  items,
  activeId,
  onSelect,
  mobileOnly = false,
  scrollToTop = false,
}: PortalBottomNavProps<T>) {
  const gridColsClass =
    items.length === 2
      ? 'grid-cols-2'
      : items.length === 4
        ? 'grid-cols-4'
        : 'grid-cols-3';

  return (
    <nav
      aria-label={ariaLabel}
      className={`${
        mobileOnly ? 'md:hidden ' : ''
      }fixed bottom-0 left-0 right-0 z-40 px-3 pb-2.5 sm:pb-3.5 pb-safe pointer-events-none`}
    >
      <div className="max-w-lg mx-auto pointer-events-auto rounded-2xl bg-white/95 backdrop-blur-md border border-[#B2E5E8] shadow-[0_8px_28px_rgba(15,41,46,0.14)] p-1.5">
        <div className={`grid ${gridColsClass} gap-1.5 min-w-0`}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeId === item.id;
            const hasBadge = typeof item.badge === 'number';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  if (scrollToTop) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[52px] min-w-0 px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all ${
                  active
                    ? 'bg-[#0FA9B3] text-white shadow-[0_4px_12px_rgba(15,169,179,0.28)]'
                    : 'text-slate-600 hover:bg-[#F4FAFB] hover:text-[#0B8A93]'
                }`}
              >
                <div className="relative inline-flex items-center justify-center">
                  <Icon
                    className={`w-5 h-5 shrink-0 ${
                      active ? 'stroke-[2.25]' : 'stroke-[1.9]'
                    }`}
                  />
                  {hasBadge && (
                    <span
                      className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold leading-none tabular-nums ${
                        active
                          ? 'bg-[#F59E0B] text-white'
                          : 'bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
