import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Edit3,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ASSET_CONDITION_LABELS,
  AssetCondition,
  AssetItem,
  AssetScope,
  createSafeId,
} from '../types';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';

const CONDITION_COLOR: Record<AssetCondition, string> = {
  good: 'text-[#0FA9B3]',
  maintenance: 'text-amber-700',
  broken: 'text-rose-700',
};

const CONDITION_DOT: Record<AssetCondition, string> = {
  good: 'bg-[#0FA9B3]',
  maintenance: 'bg-amber-600',
  broken: 'bg-rose-600',
};

const ASSET_CATEGORIES = [
  'Điện lạnh',
  'Thiết bị chung',
  'Nội thất',
  'An ninh',
  'Thiết bị vệ sinh',
  'Khác',
];

export function AssetsPage() {
  const {
    buildings,
    rooms,
    assets,
    activePermissions,
    saveAsset,
    updateAssetCondition,
    deleteAsset,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();

  const canCreate = activePermissions.assets.create;
  const canEdit = activePermissions.assets.edit;
  const canDelete = activePermissions.assets.delete;

  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().astBuilding || 'all'
  );
  const [scopeFilter, setScopeFilter] = useState<'all' | AssetScope>(
    () => (loadPersistedNavState().astScope as 'all' | AssetScope) || 'all'
  );
  const [conditionFilter, setConditionFilter] = useState<'all' | AssetCondition>(
    () => (loadPersistedNavState().astCond as 'all' | AssetCondition) || 'all'
  );

  useEffect(() => {
    updatePersistedNavState({
      astBuilding: selectedBuildingId,
      astScope: scopeFilter,
      astCond: conditionFilter,
    });
  }, [selectedBuildingId, scopeFilter, conditionFilter]);

  // Add/Edit Asset Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [formBuildingId, setFormBuildingId] = useState('');
  const [formScope, setFormScope] = useState<AssetScope>('room');
  const [formRoomId, setFormRoomId] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Điện lạnh');
  const [formQty, setFormQty] = useState('1');
  const [formCondition, setFormCondition] = useState<AssetCondition>('good');
  const [formNote, setFormNote] = useState('');

  const buildingMap = useMemo(() => {
    const m = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => m.set(b.id, b));
    return m;
  }, [buildings]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (selectedBuildingId !== 'all' && a.buildingId !== selectedBuildingId) return false;
      if (scopeFilter !== 'all' && a.scope !== scopeFilter) return false;
      if (conditionFilter !== 'all' && a.condition !== conditionFilter) return false;
      return true;
    });
  }, [assets, selectedBuildingId, scopeFilter, conditionFilter]);

  const roomsInFormBuilding = useMemo(() => {
    return rooms
      .filter((r) => r.buildingId === formBuildingId)
      .sort((a, b) => a.code.localeCompare(b.code, 'vi'));
  }, [rooms, formBuildingId]);

  const openCreateModal = () => {
    const defaultBld =
      selectedBuildingId !== 'all' ? selectedBuildingId : buildings[0]?.id || '';
    const firstRoom = rooms.find((r) => r.buildingId === defaultBld);
    setEditingAsset(null);
    setFormBuildingId(defaultBld);
    setFormScope('room');
    setFormRoomId(firstRoom?.id || '');
    setFormName('');
    setFormCategory('Điện lạnh');
    setFormQty('1');
    setFormCondition('good');
    setFormNote('');
    setModalOpen(true);
  };

  const openEditModal = (asset: AssetItem) => {
    setEditingAsset(asset);
    setFormBuildingId(asset.buildingId);
    setFormScope(asset.scope);
    setFormRoomId(asset.roomId);
    setFormName(asset.name);
    setFormCategory(asset.category);
    setFormQty(String(asset.quantity));
    setFormCondition(asset.condition);
    setFormNote(asset.note);
    setModalOpen(true);
  };

  const canSubmitModal = editingAsset ? canEdit : canCreate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitModal) return;
    if (!formBuildingId || !formName.trim()) return;

    const assignedRoom =
      formScope === 'room'
        ? rooms.find((r) => r.id === formRoomId) || roomsInFormBuilding[0]
        : null;

    if (formScope === 'room' && !assignedRoom) return;

    const payload: AssetItem = {
      id: editingAsset?.id || createSafeId('ast'),
      ownerId: '',
      buildingId: formBuildingId,
      scope: formScope,
      roomId: formScope === 'room' && assignedRoom ? assignedRoom.id : '',
      roomCode: formScope === 'room' && assignedRoom ? assignedRoom.code : 'Chung tòa nhà',
      name: formName.trim(),
      category: formCategory,
      quantity: Math.max(1, Number(formQty) || 1),
      condition: formCondition,
      note: formNote.trim(),
    };

    await saveAsset(payload, !editingAsset);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Tài sản tòa nhà & Phòng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi máy giặt chung, hệ thống an ninh và nội thất gắn riêng từng phòng.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={buildings.length === 0}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm tài sản</span>
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'Tất cả tài sản' },
              { id: 'building', label: 'Chung tòa nhà' },
              { id: 'room', label: 'Theo từng phòng' },
            ] as const
          ).map((s) => {
            const active = scopeFilter === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setScopeFilter(s.id)}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                    : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedBuildingId}
            onChange={(e) => setSelectedBuildingId(e.target.value)}
            aria-label="Lọc theo tòa nhà"
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
          >
            <option value="all">Tất cả tòa nhà</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value as 'all' | AssetCondition)}
            aria-label="Lọc theo tình trạng"
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
          >
            <option value="all">Mọi tình trạng</option>
            <option value="good">Hoạt động tốt</option>
            <option value="maintenance">Cần bảo trì</option>
            <option value="broken">Hư hỏng</option>
          </select>
        </div>
      </div>

      {/* Assets Grid / Table */}
      {filteredAssets.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <Package className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Chưa có tài sản phù hợp
          </h2>
          <p className="text-sm text-slate-500">
            Hãy thêm mới thiết bị dùng chung cho tòa nhà hoặc nội thất riêng cho từng phòng.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAssets.map((ast) => {
            const bld = buildingMap.get(ast.buildingId);
            return (
              <article key={ast.id} className="zin-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#0F292E] leading-snug">
                        {ast.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{bld?.name || 'Zin Home'}</span>
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[#0F292E] bg-[#F4FAFB] border border-[#D9EFF1] px-2.5 py-1 rounded-lg shrink-0 tabular-nums">
                      SL: {ast.quantity}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {ast.scope === 'building' ? 'Tài sản chung tòa nhà' : `Phòng ${ast.roomCode}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ast.category}</span>
                  </div>

                  {ast.note && (
                    <p className="text-xs text-slate-500 leading-relaxed">{ast.note}</p>
                  )}
                </div>

                {/* Condition Quick Switcher + Edit/Delete */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${CONDITION_DOT[ast.condition]}`} />
                    {canEdit ? (
                      <select
                        aria-label={`Tình trạng của ${ast.name}`}
                        value={ast.condition}
                        onChange={(e) => {
                          const nextCondition = e.target.value as AssetCondition;
                          if (nextCondition === ast.condition) return;
                          requestConfirm({
                            title: 'Xác nhận đổi tình trạng tài sản',
                            subtitle: ast.roomCode || undefined,
                            targetName: ast.name,
                            tone:
                              nextCondition === 'broken'
                                ? 'danger'
                                : nextCondition === 'maintenance'
                                  ? 'amber'
                                  : 'teal',
                            changes: [
                              {
                                label: 'Tình trạng tài sản',
                                from: ASSET_CONDITION_LABELS[ast.condition],
                                to: ASSET_CONDITION_LABELS[nextCondition],
                              },
                            ],
                            description:
                              'Tình trạng mới của tài sản sẽ được cập nhật ngay lên Cloud Firestore.',
                            onConfirm: async () => {
                              await updateAssetCondition(ast.id, nextCondition, ast.note);
                            },
                          });
                        }}
                        className={`min-h-[38px] pr-2 py-1 text-xs font-semibold bg-transparent focus:outline-none cursor-pointer ${CONDITION_COLOR[ast.condition]}`}
                      >
                        {(Object.keys(ASSET_CONDITION_LABELS) as AssetCondition[]).map((c) => (
                          <option key={c} value={c} className="text-[#0F292E]">
                            {ASSET_CONDITION_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={`py-1 text-xs font-semibold ${CONDITION_COLOR[ast.condition]}`}>
                        {ASSET_CONDITION_LABELS[ast.condition]}
                      </span>
                    )}
                  </div>

                  {(canEdit || canDelete) && (
                    <div className="flex items-center gap-1 shrink-0">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(ast)}
                          aria-label={`Chỉnh sửa ${ast.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#F4FAFB] hover:text-[#0F292E] transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            const confirmName = ast.name.trim() || 'XOA TAI SAN';
                            requestDelete({
                              title: `Xóa tài sản ${ast.name}`,
                              description: (
                                <>
                                  Tài sản <strong>{ast.name || confirmName}</strong> sẽ bị xóa khỏi danh sách quản lý tài sản.
                                </>
                              ),
                              confirmText: confirmName,
                              onConfirm: async () => {
                                await deleteAsset(ast.id);
                              },
                            });
                          }}
                          aria-label={`Xóa ${ast.name}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Asset Modal */}
      {modalOpen && canSubmitModal && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F292E]">
                {editingAsset ? 'Chỉnh sửa tài sản' : 'Thêm tài sản mới'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng biểu mẫu tài sản"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#F4FAFB]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên tài sản / Thiết bị *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ví dụ: Máy giặt LG 10kg, Máy lạnh Daikin, Tủ lạnh..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Thuộc tòa nhà
                  </label>
                  <select
                    value={formBuildingId}
                    onChange={(e) => {
                      const bId = e.target.value;
                      setFormBuildingId(bId);
                      const firstR = rooms.find((r) => r.buildingId === bId);
                      setFormRoomId(firstR?.id || '');
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phạm vi gán
                  </label>
                  <select
                    value={formScope}
                    onChange={(e) => setFormScope(e.target.value as AssetScope)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="building">Chung tòa nhà</option>
                    <option value="room">Gán riêng vào phòng</option>
                  </select>
                </div>
              </div>

              {formScope === 'room' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chọn phòng cụ thể
                  </label>
                  {roomsInFormBuilding.length === 0 ? (
                    <p className="text-xs text-rose-600">
                      Tòa nhà này chưa có phòng nào. Vui lòng chọn "Chung tòa nhà" hoặc thêm phòng trước.
                    </p>
                  ) : (
                    <select
                      value={formRoomId}
                      onChange={(e) => setFormRoomId(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                    >
                      {roomsInFormBuilding.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.code} {rm.tenantName ? `— ${rm.tenantName}` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nhóm
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {ASSET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số lượng
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formQty}
                    onChange={(e) => setFormQty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tình trạng
                  </label>
                  <select
                    value={formCondition}
                    onChange={(e) => {
                      const nextCondition = e.target.value as AssetCondition;
                      if (nextCondition === formCondition) return;
                      if (!editingAsset) {
                        setFormCondition(nextCondition);
                        return;
                      }
                      requestConfirm({
                        title: 'Xác nhận đổi tình trạng tài sản',
                        targetName: formName.trim() || editingAsset.name,
                        tone:
                          nextCondition === 'broken'
                            ? 'danger'
                            : nextCondition === 'maintenance'
                              ? 'amber'
                              : 'teal',
                        changes: [
                          {
                            label: 'Tình trạng tài sản',
                            from: ASSET_CONDITION_LABELS[formCondition],
                            to: ASSET_CONDITION_LABELS[nextCondition],
                          },
                        ],
                        description:
                          'Hãy bấm lưu tài sản sau khi đồng ý để đồng bộ lên Cloud Firestore.',
                        onConfirm: () => {
                          setFormCondition(nextCondition);
                        },
                      });
                    }}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="good">Hoạt động tốt</option>
                    <option value="maintenance">Cần bảo trì</option>
                    <option value="broken">Hư hỏng</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú bảo dưỡng / tình trạng
                </label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Ví dụ: Mới vệ sinh định kỳ, còn bảo hành..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={formScope === 'room' && roomsInFormBuilding.length === 0}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {editingAsset ? 'Lưu thay đổi' : 'Thêm tài sản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
