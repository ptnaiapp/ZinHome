import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Building2,
  DoorClosed,
  Loader2,
  Plus,
  RotateCcw,
  Save,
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
  'Bàn làm việc',
  'Ghế',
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
    quantity: '0',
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

  // Single source of truth: always read directly from live Firestore-synced store assets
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

  // Local edits keyed by asset.id so live updates to untouched rows stay instant
  const [editsMap, setEditsMap] = useState<Record<string, Partial<RowDraft>>>({});
  const [draftRows, setDraftRows] = useState<RowDraft[]>(() => [createEmptyDraft()]);
  const [saving, setSaving] = useState(false);

  // Drop stale edit entries if an asset was deleted remotely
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
  }, [groupAssets]);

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
      if (prev.length <= 1) {
        return [createEmptyDraft()];
      }
      return prev.filter((row) => row.tempId !== tempId);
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
        batchItems.push({
          isNew: false,
          asset: {
            ...ast,
            roomCode: scope === 'room' ? roomCode : 'Chung tòa nhà',
            name: cleanName,
            category: val.category.trim(),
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
            category: draft.category.trim(),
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

  const renderCategoryOptions = (currentValue: string) => {
    const inList = (ASSET_CATEGORIES as readonly string[]).includes(currentValue);
    return (
      <>
        <option value="">Chọn nhóm</option>
        {!inList && currentValue && (
          <option value={currentValue}>{currentValue}</option>
        )}
        {ASSET_CATEGORIES.map((cat) => (
          <option key={cat} value={cat}>
            {cat}
          </option>
        ))}
      </>
    );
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
          className={`px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-[#D9EFF1] flex items-center justify-between gap-2 min-w-0 ${
            scope === 'building'
              ? 'bg-gradient-to-r from-[#E6F7F8]/90 via-[#F4FAFB] to-[#FEF3C7]/35'
              : 'bg-[#F4FAFB]/85'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                scope === 'building'
                  ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                  : 'bg-white border-[#B2E5E8] text-[#0FA9B3]'
              }`}
            >
              {scope === 'building' ? (
                <Building2 className="w-4 h-4" />
              ) : (
                <DoorClosed className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0F292E] truncate leading-tight">
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-[#0B8A93] bg-white border border-[#B2E5E8] px-2 py-0.5 rounded-lg tabular-nums whitespace-nowrap">
              {groupAssets.length} loại · {totalUnits} món
            </span>
          </div>
        </div>
      )}

      {/* Desktop Column Header (1 compact horizontal row) */}
      {(visibleSavedAssets.length > 0 || canCreate) && (
        <div className="hidden sm:grid sm:grid-cols-[minmax(0,1.75fr)_minmax(118px,0.95fr)_52px_minmax(122px,0.9fr)_30px] gap-1.5 px-3.5 py-1.5 bg-slate-50/75 border-b border-slate-100 text-[11px] font-semibold text-slate-500">
          <span>Tên tài sản</span>
          <span>Nhóm</span>
          <span className="text-center">SL</span>
          <span>Tình trạng</span>
          <span className="sr-only">Xóa</span>
        </div>
      )}

      {/* Asset Rows */}
      <div className="divide-y divide-slate-100">
        {visibleSavedAssets.length === 0 && !canCreate && (
          <div className="px-4 py-5 text-center text-xs text-slate-400">
            Chưa có tài sản nào được ghi nhận.
          </div>
        )}

        {visibleSavedAssets.map((ast) => {
          const val = getSavedRowValue(ast);
          const dirty = isSavedRowDirty(ast);

          return (
            <div
              key={ast.id}
              className={`px-2.5 sm:px-3.5 py-2 transition-colors min-w-0 ${
                dirty ? 'bg-[#FEF3C7]/25' : 'bg-white hover:bg-[#F9FCFD]'
              }`}
            >
              {/* Mobile: 2 tight paired clusters ([Tên | SL | ×] + [Nhóm | Tình trạng]); Desktop: 1 balanced row */}
              <div className="grid grid-cols-[minmax(0,1fr)_48px_30px] sm:grid-cols-[minmax(0,1.75fr)_minmax(118px,0.95fr)_52px_minmax(122px,0.9fr)_30px] gap-1.5 items-center min-w-0">
                {/* 1. Name (Desktop col 1, Mobile row 1 col 1) */}
                <div className="min-w-0 order-1">
                  {canEdit ? (
                    <input
                      type="text"
                      list={datalistId}
                      aria-label={`Tên tài sản ${ast.name}`}
                      value={val.name}
                      onChange={(e) => updateSavedRow(ast, { name: e.target.value })}
                      placeholder="Tên tài sản..."
                      className="w-full min-w-0 min-h-[34px] px-2 py-1 rounded-lg border border-transparent hover:border-[#D9EFF1] focus:border-[#0FA9B3] focus:bg-white bg-slate-50/60 sm:bg-transparent text-xs sm:text-sm font-medium text-[#0F292E] truncate focus:outline-none transition-colors"
                    />
                  ) : (
                    <span className="block w-full min-w-0 px-1 py-1 text-xs sm:text-sm font-medium text-[#0F292E] truncate">
                      {ast.name}
                    </span>
                  )}
                </div>

                {/* 2. Category (Desktop col 2, Mobile row 2 left half) */}
                <div className="min-w-0 order-4 col-span-3 grid grid-cols-2 gap-1.5 sm:contents">
                  <div className="min-w-0 sm:order-2">
                    {canEdit ? (
                      <select
                        aria-label={`Nhóm của ${ast.name}`}
                        value={val.category}
                        onChange={(e) => updateSavedRow(ast, { category: e.target.value })}
                        className={`w-full min-w-0 min-h-[34px] px-1.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs truncate focus:outline-none focus:border-[#0FA9B3] ${
                          val.category ? 'text-slate-700' : 'text-slate-400'
                        }`}
                      >
                        {renderCategoryOptions(val.category)}
                      </select>
                    ) : (
                      <span className="block px-1 py-1 text-xs text-slate-600 truncate">
                        {ast.category || 'Chưa chọn nhóm'}
                      </span>
                    )}
                  </div>

                  {/* Condition (Desktop col 4, Mobile row 2 right half) */}
                  <div className="flex items-center gap-1 min-w-0 rounded-lg border border-[#D9EFF1] bg-white px-1.5 min-h-[34px] sm:order-4">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${CONDITION_DOT[val.condition]}`}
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
                        className={`w-full min-w-0 py-1 bg-transparent text-xs font-semibold truncate focus:outline-none cursor-pointer ${CONDITION_TEXT[val.condition]}`}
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
                        className={`text-xs font-semibold truncate ${CONDITION_TEXT[ast.condition]}`}
                      >
                        {ASSET_CONDITION_LABELS[ast.condition]}
                      </span>
                    )}
                  </div>
                </div>

                {/* 3. Quantity (Desktop col 3, Mobile row 1 col 2) */}
                <div className="min-w-0 order-2 sm:order-3">
                  {canEdit ? (
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      aria-label={`Số lượng ${ast.name}`}
                      value={val.quantity}
                      onChange={(e) => updateSavedRow(ast, { quantity: e.target.value })}
                      className="w-full min-w-0 min-h-[34px] px-1 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs font-semibold text-center text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                    />
                  ) : (
                    <span className="block py-1 text-xs font-semibold text-center text-[#0F292E] tabular-nums">
                      {parseNonNegativeQty(ast.quantity)}
                    </span>
                  )}
                </div>

                {/* 4. Delete button (Desktop col 5, Mobile row 1 col 3) */}
                <div className="flex items-center justify-center order-3 sm:order-5">
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedAsset(ast)}
                      aria-label={`Xóa ${ast.name}`}
                      title="Xóa tài sản"
                      className="w-[30px] h-[30px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Always-available Draft Input Row(s) at the bottom */}
        {canCreate &&
          draftRows.map((draft, idx) => (
            <div
              key={draft.tempId}
              className="px-2.5 sm:px-3.5 py-2 bg-[#F9FCFD] min-w-0"
            >
              <div className="grid grid-cols-[minmax(0,1fr)_48px_30px] sm:grid-cols-[minmax(0,1.75fr)_minmax(118px,0.95fr)_52px_minmax(122px,0.9fr)_30px] gap-1.5 items-center min-w-0">
                {/* 1. Name */}
                <div className="min-w-0 order-1">
                  <input
                    type="text"
                    list={datalistId}
                    aria-label={`Thêm tài sản mới dòng ${idx + 1} cho ${title}`}
                    value={draft.name}
                    onChange={(e) => updateDraftRow(draft.tempId, { name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && draft.name.trim()) {
                        e.preventDefault();
                        void handleSaveAll();
                      }
                    }}
                    placeholder="+ Tên tài sản..."
                    className="w-full min-w-0 min-h-[34px] px-2 py-1 rounded-lg border border-dashed border-[#9FDDE1] focus:border-solid focus:border-[#0FA9B3] bg-white text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400 truncate focus:outline-none transition-colors"
                  />
                </div>

                {/* 2. Category + Condition (wrapped on mobile row 2, unboxed via sm:contents on desktop) */}
                <div className="min-w-0 order-4 col-span-3 grid grid-cols-2 gap-1.5 sm:contents">
                  <div className="min-w-0 sm:order-2">
                    <select
                      aria-label="Nhóm tài sản mới"
                      value={draft.category}
                      onChange={(e) =>
                        updateDraftRow(draft.tempId, { category: e.target.value })
                      }
                      className={`w-full min-w-0 min-h-[34px] px-1.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs truncate focus:outline-none focus:border-[#0FA9B3] ${
                        draft.category ? 'text-slate-700' : 'text-slate-400'
                      }`}
                    >
                      {renderCategoryOptions(draft.category)}
                    </select>
                  </div>

                  <div className="flex items-center gap-1 min-w-0 rounded-lg border border-[#D9EFF1] bg-white px-1.5 min-h-[34px] sm:order-4">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${CONDITION_DOT[draft.condition]}`}
                    />
                    <select
                      aria-label="Tình trạng tài sản mới"
                      value={draft.condition}
                      onChange={(e) =>
                        updateDraftRow(draft.tempId, {
                          condition: e.target.value as AssetCondition,
                        })
                      }
                      className={`w-full min-w-0 py-1 bg-transparent text-xs font-semibold truncate focus:outline-none cursor-pointer ${CONDITION_TEXT[draft.condition]}`}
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
                </div>

                {/* 3. Quantity (default 0) */}
                <div className="min-w-0 order-2 sm:order-3">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    aria-label="Số lượng tài sản mới"
                    value={draft.quantity}
                    onChange={(e) =>
                      updateDraftRow(draft.tempId, { quantity: e.target.value })
                    }
                    className="w-full min-w-0 min-h-[34px] px-1 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs font-semibold text-center text-[#0F292E] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                {/* 4. Remove Draft button */}
                <div className="flex items-center justify-center order-3 sm:order-5">
                  <button
                    type="button"
                    onClick={() => removeDraftRow(draft.tempId)}
                    aria-label="Xóa dòng nhập"
                    title={draftRows.length > 1 ? 'Xóa dòng này' : 'Xóa nội dung dòng'}
                    className={`w-[30px] h-[30px] rounded-lg flex items-center justify-center transition-colors ${
                      draftRows.length > 1 || draft.name.trim()
                        ? 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                        : 'text-slate-200 cursor-default'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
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
