import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import {
  ASSET_CONDITION_LABELS,
  AssetCondition,
  isAdminOrSuperAdmin,
} from '../types';
import { useStore } from '../context/StoreContext';
import { useConfirmDelete } from './ConfirmDeleteModal';

const CONDITION_DOT_CLASS: Record<AssetCondition, string> = {
  good: 'bg-[#0FA9B3]',
  maintenance: 'bg-[#F59E0B]',
  broken: 'bg-rose-500',
};

const CONDITION_TEXT_CLASS: Record<AssetCondition, string> = {
  good: 'text-[#0B8A93]',
  maintenance: 'text-amber-700',
  broken: 'text-rose-700',
};

function formatRoomLabel(code: string): string {
  const clean = code.trim();
  if (!clean) return 'Phòng';
  if (/^(phòng|p\.|p\s)/i.test(clean)) return clean;
  if (/^\d{1,3}\s*-\s*/.test(clean) || /mặt bằng|kiot|shophouse/i.test(clean)) {
    return clean;
  }
  return `Phòng ${clean}`;
}

export interface CopyRoomAssetsModalProps {
  open: boolean;
  onClose: () => void;
  /** Pre-selected source room ID (template) */
  initialSourceRoomId?: string;
  /** Pre-selected building ID for source & target selectors */
  initialBuildingId?: string;
  /** Optional pre-selected target room ID (used when opening from an empty room) */
  initialTargetRoomId?: string;
}

export function CopyRoomAssetsModal({
  open,
  onClose,
  initialSourceRoomId,
  initialBuildingId,
  initialTargetRoomId,
}: CopyRoomAssetsModalProps) {
  const { buildings, rooms, assets, activeAccount, copyRoomAssetsBatch } = useStore();
  const { requestConfirm } = useConfirmDelete();

  const canBulkCopy = isAdminOrSuperAdmin(activeAccount);

  const [sourceBuildingId, setSourceBuildingId] = useState<string>('');
  const [sourceRoomId, setSourceRoomId] = useState<string>('');
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [targetBuildingId, setTargetBuildingId] = useState<string>('');
  const [selectedTargetRoomIds, setSelectedTargetRoomIds] = useState<string[]>([]);
  const [applyMode, setApplyMode] = useState<'append' | 'overwrite'>('append');
  const [submitting, setSubmitting] = useState(false);

  // Room asset count lookup map
  const roomAssetsMap = useMemo(() => {
    const map = new Map<string, typeof assets>();
    assets.forEach((a) => {
      if (a.scope !== 'room' || !a.roomId) return;
      const list = map.get(a.roomId) || [];
      list.push(a);
      map.set(a.roomId, list);
    });
    map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'vi')));
    return map;
  }, [assets]);

  // Initialize state cleanly every time modal opens
  useEffect(() => {
    if (!open) return;
    const initRoom = initialSourceRoomId
      ? rooms.find((r) => r.id === initialSourceRoomId)
      : undefined;
    const resolvedBldId =
      initRoom?.buildingId ||
      (initialBuildingId && initialBuildingId !== 'all' ? initialBuildingId : '') ||
      buildings[0]?.id ||
      '';

    let resolvedSourceId = initRoom?.id || '';
    if (!resolvedSourceId) {
      const candidateWithAssets = rooms
        .filter(
          (r) =>
            (!resolvedBldId || r.buildingId === resolvedBldId) &&
            (roomAssetsMap.get(r.id)?.length || 0) > 0
        )
        .sort((a, b) =>
          a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' })
        )[0];
      const fallbackRoom = rooms
        .filter((r) => !resolvedBldId || r.buildingId === resolvedBldId)
        .sort((a, b) =>
          a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' })
        )[0];
      resolvedSourceId = candidateWithAssets?.id || fallbackRoom?.id || '';
    }

    const srcRoomObj = rooms.find((r) => r.id === resolvedSourceId);
    setSourceBuildingId(srcRoomObj?.buildingId || resolvedBldId);
    setSourceRoomId(resolvedSourceId);
    setSelectedAssetIds((roomAssetsMap.get(resolvedSourceId) || []).map((a) => a.id));
    setTargetBuildingId(
      (initialBuildingId && initialBuildingId !== 'all' ? initialBuildingId : '') ||
        srcRoomObj?.buildingId ||
        resolvedBldId
    );
    setSelectedTargetRoomIds(
      initialTargetRoomId && initialTargetRoomId !== resolvedSourceId
        ? [initialTargetRoomId]
        : []
    );
    setApplyMode('append');
    setSubmitting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSourceRoomId, initialBuildingId, initialTargetRoomId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  const sourceBuildingRooms = useMemo(() => {
    return rooms
      .filter((r) => !sourceBuildingId || r.buildingId === sourceBuildingId)
      .sort((a, b) => {
        const aCount = roomAssetsMap.get(a.id)?.length || 0;
        const bCount = roomAssetsMap.get(b.id)?.length || 0;
        if (aCount > 0 && bCount === 0) return -1;
        if (aCount === 0 && bCount > 0) return 1;
        return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
      });
  }, [rooms, sourceBuildingId, roomAssetsMap]);

  const sourceAssets = useMemo(
    () => (sourceRoomId ? roomAssetsMap.get(sourceRoomId) || [] : []),
    [sourceRoomId, roomAssetsMap]
  );

  const targetRooms = useMemo(() => {
    return rooms
      .filter(
        (r) =>
          r.id !== sourceRoomId &&
          (targetBuildingId === 'all' || !targetBuildingId || r.buildingId === targetBuildingId)
      )
      .sort((a, b) => {
        if (a.buildingId !== b.buildingId) {
          const bNameA = buildings.find((bld) => bld.id === a.buildingId)?.name || '';
          const bNameB = buildings.find((bld) => bld.id === b.buildingId)?.name || '';
          return bNameA.localeCompare(bNameB, 'vi');
        }
        return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
      });
  }, [rooms, buildings, sourceRoomId, targetBuildingId]);

  const selectedAssets = useMemo(() => {
    const idSet = new Set(selectedAssetIds);
    return sourceAssets.filter((a) => idSet.has(a.id));
  }, [sourceAssets, selectedAssetIds]);

  const emptyTargetRooms = useMemo(
    () => targetRooms.filter((r) => (roomAssetsMap.get(r.id)?.length || 0) === 0),
    [targetRooms, roomAssetsMap]
  );

  const handleChangeSourceBuilding = (nextBldId: string) => {
    setSourceBuildingId(nextBldId);
    const nextRooms = rooms
      .filter((r) => r.buildingId === nextBldId)
      .sort((a, b) =>
        a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' })
      );
    const preferred =
      nextRooms.find((r) => (roomAssetsMap.get(r.id)?.length || 0) > 0) || nextRooms[0];
    const nextId = preferred?.id || '';
    setSourceRoomId(nextId);
    setSelectedAssetIds((roomAssetsMap.get(nextId) || []).map((a) => a.id));
    setSelectedTargetRoomIds((prev) => prev.filter((id) => id !== nextId));
    setTargetBuildingId(nextBldId);
  };

  const handleChangeSourceRoom = (nextRoomId: string) => {
    setSourceRoomId(nextRoomId);
    setSelectedAssetIds((roomAssetsMap.get(nextRoomId) || []).map((a) => a.id));
    setSelectedTargetRoomIds((prev) => prev.filter((id) => id !== nextRoomId));
  };

  const toggleAssetId = (assetId: string) => {
    setSelectedAssetIds((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId]
    );
  };

  const toggleTargetRoomId = (roomId: string) => {
    setSelectedTargetRoomIds((prev) =>
      prev.includes(roomId) ? prev.filter((id) => id !== roomId) : [...prev, roomId]
    );
  };

  const handleSelectEmptyTargets = () => {
    setSelectedTargetRoomIds(emptyTargetRooms.map((r) => r.id));
  };

  const handleSelectAllTargets = () => {
    setSelectedTargetRoomIds(targetRooms.map((r) => r.id));
  };

  const executeCopy = async () => {
    if (submitting || selectedAssets.length === 0 || selectedTargetRoomIds.length === 0) {
      return;
    }
    setSubmitting(true);
    const ok = await copyRoomAssetsBatch({
      targetRoomIds: selectedTargetRoomIds,
      sourceItems: selectedAssets.map((a) => ({
        name: a.name,
        category: a.category,
        quantity: a.quantity,
        condition: a.condition,
        note: a.note,
      })),
      mode: applyMode,
    });
    setSubmitting(false);
    if (ok) onClose();
  };

  const handleSubmit = () => {
    if (submitting || selectedAssets.length === 0 || selectedTargetRoomIds.length === 0) {
      return;
    }
    if (applyMode === 'overwrite') {
      const targetRoomsWithAssets = selectedTargetRoomIds.filter(
        (id) => (roomAssetsMap.get(id)?.length || 0) > 0
      ).length;
      const sourceRoomObj = rooms.find((r) => r.id === sourceRoomId);
      requestConfirm({
        title: 'Xác nhận ghi đè tài sản',
        subtitle: sourceRoomObj
          ? `Mẫu từ ${formatRoomLabel(sourceRoomObj.code)} (${selectedAssets.length} món)`
          : `${selectedAssets.length} món từ phòng mẫu`,
        targetName: `${selectedTargetRoomIds.length} phòng đích${
          targetRoomsWithAssets > 0 ? ` (${targetRoomsWithAssets} phòng đang có tài sản)` : ''
        }`,
        tone: 'danger',
        confirmLabel: 'Đồng ý ghi đè',
        cancelLabel: 'Quay lại',
        description:
          'Toàn bộ tài sản hiện có trong các phòng đích đã chọn sẽ bị thay thế hoàn toàn bằng danh sách từ phòng mẫu và đồng bộ lên Cloud Firestore.',
        onConfirm: executeCopy,
      });
      return;
    }
    void executeCopy();
  };

  if (!open || !canBulkCopy) return null;

  const buildingNameMap = new Map(buildings.map((b) => [b.id, b.name]));
  const canSubmit =
    !submitting && selectedAssets.length > 0 && selectedTargetRoomIds.length > 0;
  const selectedTargetSet = new Set(selectedTargetRoomIds);
  const selectedAssetSet = new Set(selectedAssetIds);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sao chép tài sản từ phòng mẫu"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col overflow-hidden min-w-0"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-between gap-2 shrink-0 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
              <Copy className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate leading-tight">
                Sao chép tài sản từ phòng mẫu
              </h2>
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                Thêm nhanh hàng loạt sang nhiều phòng, đồng bộ Firestore real-time.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Đóng cửa sổ sao chép tài sản"
            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-white transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto overflow-x-hidden flex-1 space-y-4 min-w-0">
          {/* Step 1: Choose Source Template Room & Assets */}
          <section className="space-y-2.5 min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#0FA9B3] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                1
              </span>
              <h3 className="text-xs sm:text-sm font-bold text-[#0F292E]">
                Chọn phòng nguồn (mẫu) & món cần copy
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
              <select
                value={sourceBuildingId}
                onChange={(e) => handleChangeSourceBuilding(e.target.value)}
                aria-label="Tòa nhà chứa phòng mẫu"
                className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                value={sourceRoomId}
                onChange={(e) => handleChangeSourceRoom(e.target.value)}
                aria-label="Phòng nguồn làm mẫu"
                className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
              >
                {sourceBuildingRooms.length === 0 ? (
                  <option value="">Không có phòng</option>
                ) : (
                  sourceBuildingRooms.map((r) => {
                    const count = roomAssetsMap.get(r.id)?.length || 0;
                    return (
                      <option key={r.id} value={r.id}>
                        {formatRoomLabel(r.code)} ({count} loại)
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            {sourceAssets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 px-3 py-3 text-xs text-amber-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>
                  Phòng nguồn này chưa có tài sản. Hãy chọn phòng khác đã có danh sách tài sản làm mẫu.
                </span>
              </div>
            ) : (
              <div className="rounded-xl border border-[#D9EFF1] bg-[#F9FCFD] overflow-hidden min-w-0">
                <div className="px-3 py-1.5 bg-[#F4FAFB] border-b border-[#D9EFF1] flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#0F292E] tabular-nums">
                    Đã chọn {selectedAssets.length}/{sourceAssets.length} loại tài sản
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedAssetIds(sourceAssets.map((a) => a.id))}
                      className="font-semibold text-[#0B8A93] hover:underline"
                    >
                      Chọn hết
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAssetIds([])}
                      className="font-semibold text-slate-500 hover:underline"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>

                <div className="max-h-40 overflow-y-auto divide-y divide-[#E6F2F3]">
                  {sourceAssets.map((ast) => {
                    const checked = selectedAssetSet.has(ast.id);
                    return (
                      <button
                        key={ast.id}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => toggleAssetId(ast.id)}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                          checked ? 'bg-white' : 'bg-slate-50/60 opacity-65'
                        } hover:bg-[#EDF8F9]`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              checked
                                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F292E] truncate">
                              {ast.name}
                            </p>
                            {ast.category && (
                              <p className="text-[10px] text-slate-400 truncate">
                                {ast.category}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[11px] tabular-nums">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${CONDITION_DOT_CLASS[ast.condition]}`}
                            />
                            <span className={CONDITION_TEXT_CLASS[ast.condition]}>
                              {ASSET_CONDITION_LABELS[ast.condition]}
                            </span>
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#E6F7F8] text-[#0B8A93] font-bold">
                            ×{Math.max(0, Math.floor(Number(ast.quantity) || 0))}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Step 2: Select Target Rooms */}
          <section className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#0FA9B3] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-[#0F292E]">
                  Chọn phòng đích ({selectedTargetRoomIds.length})
                </h3>
              </div>

              <select
                value={targetBuildingId}
                onChange={(e) => {
                  setTargetBuildingId(e.target.value);
                  setSelectedTargetRoomIds([]);
                }}
                aria-label="Lọc tòa nhà cho phòng đích"
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs text-slate-700 focus:outline-none focus:border-[#0FA9B3]"
              >
                <option value="all">Tất cả tòa nhà</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={emptyTargetRooms.length === 0}
                onClick={handleSelectEmptyTargets}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#B2E5E8] bg-[#E6F7F8] hover:bg-[#D1F2F4] text-[#0B8A93] text-[11px] font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Chọn tất cả phòng chưa có tài sản ({emptyTargetRooms.length})
              </button>
              <button
                type="button"
                disabled={targetRooms.length === 0}
                onClick={handleSelectAllTargets}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-[11px] font-semibold transition-colors disabled:opacity-45"
              >
                Chọn tất cả ({targetRooms.length})
              </button>
              {selectedTargetRoomIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTargetRoomIds([])}
                  className="min-h-[32px] px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-700"
                >
                  Bỏ chọn
                </button>
              )}
            </div>

            {targetRooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D9EFF1] px-3 py-4 text-center text-xs text-slate-500">
                Không có phòng đích nào khác trong phạm vi đang chọn.
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1.5 rounded-xl border border-[#D9EFF1] bg-[#F9FCFD]">
                {targetRooms.map((r) => {
                  const checked = selectedTargetSet.has(r.id);
                  const existingCount = roomAssetsMap.get(r.id)?.length || 0;
                  const bldName =
                    targetBuildingId === 'all' ? buildingNameMap.get(r.buildingId) : '';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggleTargetRoomId(r.id)}
                      className={`min-w-0 px-2 py-1.5 rounded-lg border text-left flex items-center gap-1.5 transition-colors ${
                        checked
                          ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                          : 'bg-white border-[#D9EFF1] text-slate-700 hover:border-[#0FA9B3]/50'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                          checked
                            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="text-[11px] font-bold truncate">
                          {formatRoomLabel(r.code)}
                        </p>
                        <p
                          className={`text-[10px] truncate tabular-nums ${
                            existingCount > 0 ? 'text-slate-500' : 'text-amber-700 font-semibold'
                          }`}
                        >
                          {bldName ? `${bldName} · ` : ''}
                          {existingCount > 0 ? `${existingCount} loại` : 'Chưa có TS'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 3: Apply Mode */}
          <section className="space-y-2 min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#0FA9B3] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                3
              </span>
              <h3 className="text-xs sm:text-sm font-bold text-[#0F292E]">
                Chế độ áp dụng
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={applyMode === 'append'}
                onClick={() => setApplyMode('append')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  applyMode === 'append'
                    ? 'bg-[#E6F7F8] border-[#0FA9B3] ring-1 ring-[#0FA9B3]/30'
                    : 'bg-white border-[#D9EFF1] hover:bg-[#F9FCFD]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                  <span className="text-xs font-bold text-[#0F292E]">
                    Thêm vào (giữ món hiện có)
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Giữ nguyên tài sản cũ và bổ sung các món vừa chọn vào từng phòng đích.
                </p>
              </button>

              <button
                type="button"
                aria-pressed={applyMode === 'overwrite'}
                onClick={() => setApplyMode('overwrite')}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  applyMode === 'overwrite'
                    ? 'bg-amber-50 border-[#F59E0B] ring-1 ring-[#F59E0B]/40'
                    : 'bg-white border-[#D9EFF1] hover:bg-amber-50/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
                  <span className="text-xs font-bold text-[#0F292E]">
                    Ghi đè toàn bộ tài sản phòng đích
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Xóa tài sản cũ và thay bằng đúng danh sách từ phòng mẫu (có xác nhận trước khi lưu).
                </p>
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#D9EFF1] bg-[#F4FAFB] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            Hủy
          </button>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={handleSubmit}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
              applyMode === 'overwrite'
                ? 'bg-[#F59E0B] hover:bg-amber-600'
                : 'bg-[#0FA9B3] hover:bg-[#0B8A93]'
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang sao chép...</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {selectedTargetRoomIds.length > 0
                    ? `Sao chép sang ${selectedTargetRoomIds.length} phòng`
                    : 'Chọn phòng đích'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
