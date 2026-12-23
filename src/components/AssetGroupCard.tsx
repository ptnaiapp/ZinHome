import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  DoorClosed,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  ASSET_CONDITION_LABELS,
  AssetCondition,
  AssetItem,
  AssetScope,
  createSafeId,
} from '../types';
import { useStore } from '../context/StoreContext';
import { useConfirmDelete } from './ConfirmDeleteModal';

const CONDITION_DOT: Record<AssetCondition, string> = {
  good: 'bg-[#0FA9B3]',
  maintenance: 'bg-[#F59E0B]',
  broken: 'bg-rose-500',
};

const CONDITION_TEXT: Record<AssetCondition, string> = {
  good: 'text-[#0B8A93]',
  maintenance: 'text-amber-700',
  broken: 'text-rose-700',
};

const ROOM_ASSET_SUGGESTIONS = [
  'Máy lạnh Inverter',
  'Tủ lạnh',
  'Máy nước nóng',
  'Giường ngủ',
  'Nệm cao su',
  'Tủ quần áo',
  'Bàn ăn',
  'Bàn làm việc',
  'Ghế',
  'Máy giặt',
  'Bếp từ / Bếp điện',
  'Máy hút mùi',
  'Tủ bếp',
  'Kệ chén',
  'Rèm cửa',
  'Gương soi',
  'Vòi sen / Thiết bị vệ sinh',
  'Khóa vân tay',
];

const BUILDING_ASSET_SUGGESTIONS = [
  'Máy giặt dùng chung',
  'Máy sấy quần áo',
  'Hệ thống Camera an ninh',
  'Khóa vân tay cổng chính',
  'Cục phát WiFi / Modem',
  'Bình chữa cháy',
  'Đèn hành lang cảm ứng',
  'Máy bơm nước',
  'Khu vực bếp chung',
  'Kệ để giày dép',
];

function inferAssetCategory(name: string): string {
  const s = name
    .normalize('NFC')
    .toLowerCase()
    .trim();
  if (!s) return 'Khác';

  if (
    /(máy lạnh|điều hòa|tủ lạnh|quạt|máy giặt|máy sấy|nước nóng|nóng lạnh|hút ẩm|tivi|tv)/.test(s)
  ) {
    return 'Điện lạnh';
  }
  if (
    /(bếp|hút mùi|kệ chén|lò vi sóng|nồi cơm|ấm đun|chén|bồn rửa)/.test(s)
  ) {
    return 'Bếp';
  }
  if (
    /(vòi sen|bồn cầu|lavabo|gương|vệ sinh|vòi nước|bồn tắm)/.test(s)
  ) {
    return 'Thiết bị vệ sinh';
  }
  if (
    /(camera|khóa vân tay|khóa cửa|báo cháy|chữa cháy|chuông|cổng)/.test(s)
  ) {
    return 'An ninh';
  }
  if (
    /(wifi|modem|router|bơm|đèn hành lang|thang máy)/.test(s)
  ) {
    return 'Thiết bị chung';
  }
  if (
    /(bàn|ghế|giường|nệm|tủ|rèm|kệ|sofa|chăn|ga|gối)/.test(s)
  ) {
    return 'Nội thất';
  }
  return 'Khác';
}

interface RowDraft {
  tempId: string;
  name: string;
  category: string;
  quantity: string;
  condition: AssetCondition;
  note: string;
}

interface AssetGroupCardProps {
  buildingId: string;
  buildingName?: string;
  scope: AssetScope;
  roomId?: string;
  roomCode?: string;
  title: string;
  subtitle?: string;
  /** Optional condition filter when rendered on AssetsPage */
  conditionFilter?: 'all' | AssetCondition;
  /** Embedded mode removes outer card border/shadow (used inside RoomActionModal) */
  embedded?: boolean;
  /** Hide internal card header when parent already renders a header */
  hideHeader?: boolean;
  /** Override permissions if needed */
  canCreateOverride?: boolean;
  canEditOverride?: boolean;
  canDeleteOverride?: boolean;
}

function parseNonNegativeQty(val: string | number | undefined): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.floor(num));
}

function createEmptyDraft(): RowDraft {
  return {
    tempId: createSafeId('draft'),
    name: '',
    category: '',
    quantity: '1',
    condition: 'good',
    note: '',
  };
}

export function AssetGroupCard({
  buildingId,
  buildingName,
  scope,
  roomId = '',
  roomCode = 'Chung tòa nhà',
  title,
  subtitle,
  conditionFilter = 'all',
  embedded = false,
  hideHeader = false,
  canCreateOverride,
  canEditOverride,
  canDeleteOverride,
}: AssetGroupCardProps) {
  const {
    assets,
    activePermissions,
    saveAssetsBatch,
    deleteAsset,
  } = useStore();
  const { requestConfirm } = useConfirmDelete();
  const datalistId = useId();

  const canCreate = canCreateOverride ?? activePermissions.assets.create;
  const canEdit = canEditOverride ?? activePermissions.assets.edit;
  const canDelete = canDeleteOverride ?? activePermissions.assets.delete;

  const suggestions =
    scope === 'building' ? BUILDING_ASSET_SUGGESTIONS : ROOM_ASSET_SUGGESTIONS;

  const groupAssets = useMemo(() => {
    return assets
      .filter((a) => {
        if (a.buildingId !== buildingId) return false;
        if (scope === 'building') return a.scope === 'building';
        return a.scope === 'room' && a.roomId === roomId;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [assets, buildingId, scope, roomId]);

  const visibleSavedAssets = useMemo(() => {
    if (conditionFilter === 'all') return groupAssets;
    return groupAssets.filter((a) => a.condition === conditionFilter);
  }, [groupAssets, conditionFilter]);

  const totalUnits = useMemo(
    () => groupAssets.reduce((sum, a) => sum + parseNonNegativeQty(a.quantity), 0),
    [groupAssets]
  );

  const [editsMap, setEditsMap] = useState<Record<string, Partial<RowDraft>>>({});
  const [draftRows, setDraftRows] = useState<RowDraft[]>(() => [createEmptyDraft()]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openCatRowId, setOpenCatRowId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const catPopoverRef = useRef<HTMLDivElement | null>(null);

  // Drop stale edits and selections if an asset was deleted remotely
  useEffect(() => {
    const existingIds = new Set(groupAssets.map((a) => a.id));
    setEditsMap((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((k) => existingIds.has(k))) return prev;
      const next: Record<string, Partial<RowDraft>> = {};
      keys.forEach((k) => {
        if (existingIds.has(k)) next[k] = prev[k];
      });
      return next;
    });
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (existingIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [groupAssets]);

  useEffect(() => {
    if (!openCatRowId) return;
    const handleOutside = (e: MouseEvent) => {
      if (catPopoverRef.current?.contains(e.target as Node)) return;
      setOpenCatRowId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openCatRowId]);

  const getSavedRowValue = (ast: AssetItem) => {
    const patch = editsMap[ast.id];
    return {
      name: patch?.name ?? ast.name,
      category: patch?.category ?? ast.category,
      quantity: patch?.quantity ?? String(parseNonNegativeQty(ast.quantity)),
      condition: patch?.condition ?? ast.condition,
      note: patch?.note ?? ast.note,
    };
  };

  const isSavedRowDirty = (ast: AssetItem): boolean => {
    const patch = editsMap[ast.id];
    if (!patch) return false;
    const val = getSavedRowValue(ast);
    return (
      val.name.trim() !== ast.name.trim() ||
      val.category !== ast.category ||
      parseNonNegativeQty(val.quantity) !== parseNonNegativeQty(ast.quantity) ||
      val.condition !== ast.condition ||
      val.note.trim() !== ast.note.trim()
    );
  };

  const updateSavedRow = (ast: AssetItem, patch: Partial<RowDraft>) => {
    setEditsMap((prev) => {
      const current = prev[ast.id] || {};
      const merged = { ...current, ...patch };
      const checkName = (merged.name ?? ast.name).trim();
      const checkCat = merged.category ?? ast.category;
      const checkQty = parseNonNegativeQty(merged.quantity ?? ast.quantity);
      const checkCond = merged.condition ?? ast.condition;
      const checkNote = (merged.note ?? ast.note).trim();

      if (
        checkName === ast.name.trim() &&
        checkCat === ast.category &&
        checkQty === parseNonNegativeQty(ast.quantity) &&
        checkCond === ast.condition &&
        checkNote === ast.note.trim()
      ) {
        const next = { ...prev };
        delete next[ast.id];
        return next;
      }
      return { ...prev, [ast.id]: merged };
    });
  };

  const updateDraftRow = (tempId: string, patch: Partial<RowDraft>) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row))
    );
  };

  const addDraftRow = () => {
    setDraftRows((prev) => [...prev, createEmptyDraft()]);
  };

  const removeDraftRow = (tempId: string) => {
    setDraftRows((prev) => {
      if (prev.length <= 1) return [createEmptyDraft()];
      return prev.filter((row) => row.tempId !== tempId);
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    visibleSavedAssets.length > 0 &&
    visibleSavedAssets.every((ast) => selectedIds.has(ast.id));

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleSavedAssets.forEach((ast) => next.delete(ast.id));
      else visibleSavedAssets.forEach((ast) => next.add(ast.id));
      return next;
    });
  };

  const dirtyEditedAssets = useMemo(
    () => groupAssets.filter((ast) => isSavedRowDirty(ast)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupAssets, editsMap]
  );

  const filledDraftRows = useMemo(
    () => draftRows.filter((d) => d.name.trim().length > 0),
    [draftRows]
  );

  const pendingChangeCount = dirtyEditedAssets.length + filledDraftRows.length;
  const hasAnyPendingChanges = pendingChangeCount > 0;

  const handleReset = () => {
    setEditsMap({});
    setDraftRows([createEmptyDraft()]);
  };

  const handleSaveAll = async () => {
    if (saving || !hasAnyPendingChanges) return;

    const batchItems: { asset: AssetItem; isNew: boolean }[] = [];

    if (canEdit) {
      dirtyEditedAssets.forEach((ast) => {
        const val = getSavedRowValue(ast);
        const cleanName = val.name.trim();
        if (!cleanName) return;
        const finalCategory = val.category.trim() || inferAssetCategory(cleanName);
        batchItems.push({
          isNew: false,
          asset: {
            ...ast,
            roomCode: scope === 'room' ? roomCode : 'Chung tòa nhà',
            name: cleanName,
            category: finalCategory,
            quantity: parseNonNegativeQty(val.quantity),
            condition: val.condition,
            note: val.note.trim(),
          },
        });
      });
    }

    if (canCreate) {
      filledDraftRows.forEach((draft) => {
        const cleanName = draft.name.trim();
        if (!cleanName) return;
        const finalCategory = draft.category.trim() || inferAssetCategory(cleanName);
        batchItems.push({
          isNew: true,
          asset: {
            id: createSafeId('ast'),
            ownerId: '',
            buildingId,
            scope,
            roomId: scope === 'room' ? roomId : '',
            roomCode: scope === 'room' ? roomCode : 'Chung tòa nhà',
            name: cleanName,
            category: finalCategory,
            quantity: parseNonNegativeQty(draft.quantity),
            condition: draft.condition,
            note: draft.note.trim(),
          },
        });
      });
    }

    if (batchItems.length === 0) return;

    setSaving(true);
    const ok = await saveAssetsBatch(batchItems);
    setSaving(false);

    if (ok) {
      setEditsMap({});
      setDraftRows([createEmptyDraft()]);
    }
  };

  const handleDeleteSavedAsset = (ast: AssetItem) => {
    requestConfirm({
      title: 'Xác nhận xóa tài sản',
      subtitle:
        scope === 'building'
          ? buildingName || 'Tài sản chung tòa nhà'
          : `${buildingName ? `${buildingName} · ` : ''}${title}`,
      targetName: `${ast.name} (SL: ${parseNonNegativeQty(ast.quantity)})`,
      tone: 'danger',
      confirmLabel: 'Đồng ý',
      cancelLabel: 'Không đồng ý',
      description:
        'Tài sản này sẽ bị xóa khỏi cả trang Tài sản tòa nhà & Phòng và chi tiết phòng tương ứng trên Cloud Firestore.',
      onConfirm: async () => {
        await deleteAsset(ast.id);
      },
    });
  };

  const handleBulkDeleteSelected = () => {
    const targets = groupAssets.filter((a) => selectedIds.has(a.id));
    if (targets.length === 0) return;
    requestConfirm({
      title: `Xóa ${targets.length} tài sản đã chọn`,
      subtitle:
        scope === 'building'
          ? buildingName || 'Tài sản chung tòa nhà'
          : `${buildingName ? `${buildingName} · ` : ''}${title}`,
      targetName: targets.map((t) => t.name).join(', '),
      tone: 'danger',
      confirmLabel: 'Đồng ý xóa',
      cancelLabel: 'Hủy',
      description:
        'Các tài sản đã chọn sẽ bị xóa khỏi Cloud Firestore và đồng bộ toàn hệ thống.',
      onConfirm: async () => {
        for (const t of targets) {
          await deleteAsset(t.id);
        }
        setSelectedIds(new Set());
      },
    });
  };

  const handleBulkAssignCategory = (category: string) => {
    const targets = groupAssets.filter((a) => selectedIds.has(a.id));
    targets.forEach((ast) => updateSavedRow(ast, { category }));
  };

  const cardShellClass = embedded
    ? 'rounded-2xl border border-[#B2E5E8] bg-white overflow-hidden min-w-0 max-w-full'
    : 'zin-card overflow-hidden min-w-0 max-w-full';

  return (
    <section className={cardShellClass}>
      <datalist id={datalistId}>
        {suggestions.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>

      {/* Card Header */}
      {!hideHeader && (
        <div
          className={`px-3 py-2.5 sm:px-4 sm:py-3 border-b border-[#D9EFF1] flex items-center justify-between gap-2 min-w-0 ${
            scope === 'building'
              ? 'bg-gradient-to-r from-[#E6F7F8]/90 via-[#F4FAFB] to-[#FEF3C7]/35'
              : 'bg-[#F4FAFB]/85'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                scope === 'building'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                  : 'bg-white border-[#B2E5E8] text-[#0FA9B3]'
              }`}
            >
              {scope === 'building' ? (
                <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <DoorClosed className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-[#0F292E] truncate leading-tight">
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <span className="text-[11px] font-semibold text-[#0B8A93] bg-white border border-[#B2E5E8] px-2 py-0.5 rounded-lg tabular-nums whitespace-nowrap shrink-0">
            {groupAssets.length} loại · {totalUnits} món
          </span>
        </div>
      )}

      {/* Selected Quick Bar */}
      {selectedIds.size > 0 && (canEdit || canDelete) && (
        <div className="px-2.5 sm:px-3.5 py-2 bg-[#0F292E] text-white flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-bold tabular-nums">Đã chọn {selectedIds.size} món</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-[11px] font-semibold"
            >
              Bỏ chọn
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {canEdit && (
              <select
                aria-label="Gán nhanh nhóm cho các món đã chọn"
                defaultValue=""
                onChange={(e) => {
                  if (!e.target.value) return;
                  handleBulkAssignCategory(e.target.value);
                  e.target.value = '';
                }}
                className="h-7 px-2 rounded-lg bg-white/10 border border-white/20 text-[11px] font-semibold text-white focus:outline-none"
              >
                <option value="" className="text-[#0F292E]">
                  Gán nhóm...
                </option>
                {ASSET_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} className="text-[#0F292E]">
                    {cat}
                  </option>
                ))}
              </select>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={handleBulkDeleteSelected}
                className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Xóa chọn</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Horizontal Scroll Container for Ultra-Narrow Mobile */}
      <div className="overflow-x-auto min-w-0 max-w-full">
        {/* Compact Column Header (1 row matching exact widths) */}
        {(visibleSavedAssets.length > 0 || canCreate) && (
          <div className="flex items-center gap-1.5 min-w-0 px-2.5 sm:px-3 py-1.5 bg-slate-50/80 border-b border-slate-100 text-[10.5px] font-semibold text-slate-500">
            <button
              type="button"
              role="checkbox"
              aria-checked={allVisibleSelected}
              aria-label="Chọn tất cả tài sản"
              onClick={toggleSelectAll}
              disabled={visibleSavedAssets.length === 0}
              className={`w-4 h-4 shrink-0 inline-flex items-center justify-center rounded-[4px] border transition-colors disabled:opacity-40 ${
                allVisibleSelected
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                  : 'bg-white border-slate-300 text-transparent hover:border-[#0FA9B3]'
              }`}
            >
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </button>
            <span className="flex-1 min-w-[96px]">Tên tài sản</span>
            <span className="w-12 shrink-0 text-center">SL</span>
            <span className="w-[112px] shrink-0">Trạng thái</span>
            <span className="w-6 shrink-0 text-center sr-only">Xóa</span>
          </div>
        )}

        {/* Single-Row Asset Items */}
        <div className="divide-y divide-slate-100 min-w-0">
          {visibleSavedAssets.length === 0 && !canCreate && (
            <div className="px-4 py-5 text-center text-xs text-slate-400">
              Chưa có tài sản nào được ghi nhận.
            </div>
          )}

          {visibleSavedAssets.map((ast) => {
            const val = getSavedRowValue(ast);
            const dirty = isSavedRowDirty(ast);
            const isSelected = selectedIds.has(ast.id);
            const displayCat = val.category.trim() || inferAssetCategory(val.name);
            const isCatOpen = openCatRowId === ast.id;

            return (
              <div
                key={ast.id}
                className={`px-2.5 sm:px-3 py-1.5 transition-colors min-w-0 ${
                  isSelected
                    ? 'bg-[#E6F7F8]/60'
                    : dirty
                      ? 'bg-[#FEF3C7]/30'
                      : 'bg-white hover:bg-[#F9FCFD]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {/* 1. Checkbox */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    aria-label={`Chọn ${ast.name}`}
                    onClick={() => toggleSelectRow(ast.id)}
                    className="w-4 h-4 shrink-0 inline-flex items-center justify-center rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0FA9B3]"
                  >
                    <span
                      className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                          : 'bg-white border-slate-300 hover:border-[#0FA9B3] text-transparent'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  </button>

                  {/* 2. Name textbox (flex-1 min-w-[96px]) + subtle category popover icon */}
                  <div className="relative flex-1 min-w-[96px] flex items-center">
                    {canEdit ? (
                      <input
                        type="text"
                        list={datalistId}
                        aria-label={`Tên tài sản ${ast.name}`}
                        value={val.name}
                        onChange={(e) => updateSavedRow(ast, { name: e.target.value })}
                        placeholder="Tên tài sản..."
                        className="w-full min-w-0 h-[34px] pl-2 pr-7 py-1 rounded-lg border border-transparent hover:border-[#D9EFF1] focus:border-[#0FA9B3] focus:bg-white bg-slate-50/70 text-xs sm:text-sm font-medium text-[#0F292E] truncate focus:outline-none transition-colors"
                      />
                    ) : (
                      <span className="block w-full min-w-0 pl-1.5 pr-6 py-1 text-xs sm:text-sm font-medium text-[#0F292E] truncate">
                        {ast.name}
                      </span>
                    )}

                    {canEdit && (
                      <div
                        ref={isCatOpen ? catPopoverRef : undefined}
                        className="absolute right-1 top-1/2 -translate-y-1/2"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenCatRowId(isCatOpen ? null : ast.id)}
                          title={`Nhóm: ${displayCat} (bấm để đổi)`}
                          aria-label={`Chọn nhóm cho ${ast.name} (hiện tại: ${displayCat})`}
                          className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-colors ${
                            val.category
                              ? 'text-[#0FA9B3] bg-[#E6F7F8]'
                              : 'text-slate-300 hover:text-[#0FA9B3] hover:bg-slate-100'
                          }`}
                        >
                          <Tag className="w-3 h-3" />
                        </button>

                        {isCatOpen && (
                          <div
                            role="menu"
                            className="fixed sm:absolute right-3 sm:right-0 top-auto sm:top-full mt-1 z-50 w-40 rounded-xl border border-[#B2E5E8] bg-white shadow-xl p-1.5 space-y-0.5"
                          >
                            <p className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                              Nhóm tài sản
                            </p>
                            {ASSET_CATEGORIES.map((cat) => {
                              const active = displayCat === cat;
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => {
                                    updateSavedRow(ast, { category: cat });
                                    setOpenCatRowId(null);
                                  }}
                                  className={`w-full px-2 py-1.5 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-1 ${
                                    active
                                      ? 'bg-[#E6F7F8] text-[#0B8A93]'
                                      : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span className="truncate">{cat}</span>
                                  {active && <Check className="w-3 h-3 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. Quantity textbox (w-12 shrink-0 text-center tabular-nums) */}
                  {canEdit ? (
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      aria-label={`Số lượng ${ast.name}`}
                      value={val.quantity}
                      onChange={(e) => updateSavedRow(ast, { quantity: e.target.value })}
                      className="w-12 shrink-0 h-[34px] px-1 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs font-semibold text-center text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  ) : (
                    <span className="w-12 shrink-0 py-1 text-xs font-semibold text-center text-[#0F292E] tabular-nums">
                      {parseNonNegativeQty(ast.quantity)}
                    </span>
                  )}

                  {/* 4. Condition combobox (w-[112px] shrink-0) */}
                  <div className="w-[112px] shrink-0 flex items-center gap-1 rounded-lg border border-[#D9EFF1] bg-white px-1.5 h-[34px]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${CONDITION_DOT[val.condition]}`}
                    />
                    {canEdit ? (
                      <select
                        aria-label={`Tình trạng của ${ast.name}`}
                        value={val.condition}
                        onChange={(e) =>
                          updateSavedRow(ast, {
                            condition: e.target.value as AssetCondition,
                          })
                        }
                        className={`w-full min-w-0 py-0.5 bg-transparent text-[11px] font-semibold truncate focus:outline-none cursor-pointer ${CONDITION_TEXT[val.condition]}`}
                      >
                        {(Object.keys(ASSET_CONDITION_LABELS) as AssetCondition[]).map(
                          (cond) => (
                            <option key={cond} value={cond} className="text-[#0F292E]">
                              {ASSET_CONDITION_LABELS[cond]}
                            </option>
                          )
                        )}
                      </select>
                    ) : (
                      <span
                        className={`text-[11px] font-semibold truncate ${CONDITION_TEXT[ast.condition]}`}
                      >
                        {ASSET_CONDITION_LABELS[ast.condition]}
                      </span>
                    )}
                  </div>

                  {/* 5. Delete button (w-6 shrink-0) */}
                  <div className="w-6 shrink-0 flex items-center justify-center">
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedAsset(ast)}
                        aria-label={`Xóa ${ast.name}`}
                        title="Xóa tài sản"
                        className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Single-Row Draft Input Row(s) at the bottom */}
          {canCreate &&
            draftRows.map((draft, idx) => {
              const displayCat = draft.category.trim() || inferAssetCategory(draft.name);
              const isCatOpen = openCatRowId === draft.tempId;

              return (
                <div
                  key={draft.tempId}
                  className="px-2.5 sm:px-3 py-1.5 bg-[#F9FCFD] min-w-0"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {/* 1. Checkbox placeholder (aligned with rows above) */}
                    <span className="w-4 h-4 shrink-0 inline-flex items-center justify-center">
                      <span className="w-4 h-4 rounded-[4px] border border-dashed border-slate-300 bg-white/60" />
                    </span>

                    {/* 2. Name textbox (flex-1 min-w-[96px]) + subtle category popover */}
                    <div className="relative flex-1 min-w-[96px] flex items-center">
                      <input
                        type="text"
                        list={datalistId}
                        aria-label={`Thêm tài sản mới dòng ${idx + 1} cho ${title}`}
                        value={draft.name}
                        onChange={(e) =>
                          updateDraftRow(draft.tempId, { name: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && draft.name.trim()) {
                            e.preventDefault();
                            void handleSaveAll();
                          }
                        }}
                        placeholder="+ Tên tài sản..."
                        className="w-full min-w-0 h-[34px] pl-2 pr-7 py-1 rounded-lg border border-dashed border-[#9FDDE1] focus:border-solid focus:border-[#0FA9B3] bg-white text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400 truncate focus:outline-none transition-colors"
                      />

                      <div
                        ref={isCatOpen ? catPopoverRef : undefined}
                        className="absolute right-1 top-1/2 -translate-y-1/2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setOpenCatRowId(isCatOpen ? null : draft.tempId)
                          }
                          title={`Nhóm dự kiến: ${displayCat} (bấm để chọn)`}
                          aria-label={`Chọn nhóm cho tài sản mới (hiện tại: ${displayCat})`}
                          className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-colors ${
                            draft.category
                              ? 'text-[#0FA9B3] bg-[#E6F7F8]'
                              : 'text-slate-300 hover:text-[#0FA9B3] hover:bg-slate-100'
                          }`}
                        >
                          <Tag className="w-3 h-3" />
                        </button>

                        {isCatOpen && (
                          <div
                            role="menu"
                            className="fixed sm:absolute right-3 sm:right-0 top-auto sm:top-full mt-1 z-50 w-40 rounded-xl border border-[#B2E5E8] bg-white shadow-xl p-1.5 space-y-0.5"
                          >
                            <p className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                              Nhóm tài sản
                            </p>
                            {ASSET_CATEGORIES.map((cat) => {
                              const active = displayCat === cat;
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => {
                                    updateDraftRow(draft.tempId, { category: cat });
                                    setOpenCatRowId(null);
                                  }}
                                  className={`w-full px-2 py-1.5 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-1 ${
                                    active
                                      ? 'bg-[#E6F7F8] text-[#0B8A93]'
                                      : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span className="truncate">{cat}</span>
                                  {active && <Check className="w-3 h-3 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 3. Quantity textbox (w-12 shrink-0) */}
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      aria-label="Số lượng tài sản mới"
                      value={draft.quantity}
                      onChange={(e) =>
                        updateDraftRow(draft.tempId, { quantity: e.target.value })
                      }
                      className="w-12 shrink-0 h-[34px] px-1 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs font-semibold text-center text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />

                    {/* 4. Condition combobox (w-[112px] shrink-0) */}
                    <div className="w-[112px] shrink-0 flex items-center gap-1 rounded-lg border border-[#D9EFF1] bg-white px-1.5 h-[34px]">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${CONDITION_DOT[draft.condition]}`}
                      />
                      <select
                        aria-label="Tình trạng tài sản mới"
                        value={draft.condition}
                        onChange={(e) =>
                          updateDraftRow(draft.tempId, {
                            condition: e.target.value as AssetCondition,
                          })
                        }
                        className={`w-full min-w-0 py-0.5 bg-transparent text-[11px] font-semibold truncate focus:outline-none cursor-pointer ${CONDITION_TEXT[draft.condition]}`}
                      >
                        {(Object.keys(ASSET_CONDITION_LABELS) as AssetCondition[]).map(
                          (cond) => (
                            <option key={cond} value={cond} className="text-[#0F292E]">
                              {ASSET_CONDITION_LABELS[cond]}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    {/* 5. Remove draft button (w-6 shrink-0) */}
                    <div className="w-6 shrink-0 flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => removeDraftRow(draft.tempId)}
                        aria-label="Xóa dòng nhập"
                        title={draftRows.length > 1 ? 'Xóa dòng này' : 'Xóa nội dung dòng'}
                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                          draftRows.length > 1 || draft.name.trim()
                            ? 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                            : 'text-slate-200 cursor-default'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* Footer Actions: + Thêm dòng & Lưu */}
      {(canCreate || hasAnyPendingChanges) && (
        <div className="px-2.5 sm:px-3.5 py-2.5 bg-[#F4FAFB]/60 border-t border-[#D9EFF1] flex flex-wrap items-center justify-between gap-2">
          {canCreate ? (
            <button
              type="button"
              onClick={addDraftRow}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-dashed border-[#0FA9B3]/60 bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dòng</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 ml-auto">
            {hasAnyPendingChanges && (
              <button
                type="button"
                disabled={saving}
                onClick={handleReset}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Hoàn tác</span>
              </button>
            )}

            <button
              type="button"
              disabled={!hasAnyPendingChanges || saving}
              onClick={() => void handleSaveAll()}
              className={`min-h-[36px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                hasAnyPendingChanges
                  ? 'bg-[#0FA9B3] hover:bg-[#0B8A93] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {hasAnyPendingChanges ? `Lưu (${pendingChangeCount})` : 'Lưu'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
