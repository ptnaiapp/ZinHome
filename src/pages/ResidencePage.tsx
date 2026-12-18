import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileCheck2,
  FileText,
  IdCard,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  RESIDENCE_STATUS_LABELS,
  ResidenceOpenTarget,
  ResidenceStatus,
  Room,
  getEffectiveBuildingDistrict,
  getResidenceContractRefs,
} from '../types';
import { getLocalDocImage } from '../lib/documentStorage';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { RoomActionModal } from '../components/RoomActionModal';
import {
  DocumentLightbox,
  LightboxItem,
  LightboxState,
} from '../components/MemberResidenceFields';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

type FilterTab = 'all' | ResidenceStatus;

const STATUS_STYLE: Record<ResidenceStatus, string> = {
  unregistered: 'text-rose-700',
  registered: 'text-[#0FA9B3]',
  expiring: 'text-amber-700',
};

const STATUS_DOT: Record<ResidenceStatus, string> = {
  unregistered: 'bg-rose-600',
  registered: 'bg-[#0FA9B3]',
  expiring: 'bg-amber-600',
};

interface ResidencePageProps {
  initialResidenceId?: string | null;
  initialRoomId?: string | null;
  initialTarget?: ResidenceOpenTarget | null;
  onConsumeInitial?: () => void;
}

export function ResidencePage({
  initialResidenceId,
  initialRoomId,
  initialTarget,
  onConsumeInitial,
}: ResidencePageProps) {
  const {
    buildings,
    rooms,
    residences,
    activePermissions,
    deleteResidence,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const canCreate = activePermissions.residence.create;
  const canEdit = activePermissions.residence.edit;
  const canDelete = activePermissions.residence.delete;

  const [filter, setFilter] = useState<FilterTab>(
    () => (loadPersistedNavState().resStatus as FilterTab) || 'all'
  );
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().resDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().resBuilding || 'all'
  );

  useEffect(() => {
    updatePersistedNavState({
      resDistrict: selectedDistrict,
      resBuilding: selectedBuildingId,
      resStatus: filter,
    });
  }, [selectedDistrict, selectedBuildingId, filter]);

  // Unified room modal (opens directly on "Thành viên, Xe & Tạm trú" tab)
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  // Compact inline room picker (replaces separate residence creation modal)
  const [showRoomPicker, setShowRoomPicker] = useState(false);
  const [pickerBuildingId, setPickerBuildingId] = useState('');
  const [pickerRoomId, setPickerRoomId] = useState('');

  // Quick-view fullscreen lightbox for CCCD / contract photos on cards
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const buildingMap = useMemo(() => {
    const m = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => m.set(b.id, b));
    return m;
  }, [buildings]);

  const roomMap = useMemo(() => {
    const m = new Map<string, Room>();
    rooms.forEach((r) => m.set(r.id, r));
    return m;
  }, [rooms]);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  const counts = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    const scoped = residences.filter((r) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(r.buildingId)) return false;
      return selectedBuildingId === 'all' || r.buildingId === selectedBuildingId;
    });
    return {
      all: scoped.length,
      unregistered: scoped.filter((r) => r.status === 'unregistered').length,
      registered: scoped.filter((r) => r.status === 'registered').length,
      expiring: scoped.filter((r) => r.status === 'expiring').length,
    };
  }, [residences, buildingsInDistrict, selectedDistrict, selectedBuildingId]);

  const filteredList = useMemo(() => {
    const allowedBuildingIds = new Set(buildingsInDistrict.map((b) => b.id));
    return residences.filter((r) => {
      if (selectedDistrict !== 'all' && !allowedBuildingIds.has(r.buildingId)) return false;
      if (selectedBuildingId !== 'all' && r.buildingId !== selectedBuildingId) return false;
      if (filter !== 'all' && r.status !== filter) return false;
      return true;
    });
  }, [residences, buildingsInDistrict, selectedDistrict, selectedBuildingId, filter]);

  const pickDefaultRoomForBuilding = useCallback(
    (buildingId: string): Room | undefined => {
      const list = rooms.filter((r) => r.buildingId === buildingId);
      return list.find((r) => r.status === 'occupied' || r.status === 'expiring') || list[0];
    },
    [rooms]
  );

  const pickerRooms = useMemo(
    () => rooms.filter((r) => r.buildingId === pickerBuildingId),
    [rooms, pickerBuildingId]
  );

  const openRoomForResidence = useCallback(
    (roomId: string | undefined | null) => {
      if (!roomId || !roomMap.has(roomId)) {
        showToast('Không tìm thấy phòng gắn với hồ sơ này.');
        return;
      }
      setShowRoomPicker(false);
      setActiveRoomId(roomId);
    },
    [roomMap, showToast]
  );

  const handleToggleRoomPicker = () => {
    if (showRoomPicker) {
      setShowRoomPicker(false);
      return;
    }
    const preferredBldId =
      selectedBuildingId !== 'all'
        ? selectedBuildingId
        : buildingsInDistrict[0]?.id || buildings[0]?.id || '';
    const defaultRoom = pickDefaultRoomForBuilding(preferredBldId) || rooms[0];
    setPickerBuildingId(defaultRoom?.buildingId || preferredBldId);
    setPickerRoomId(defaultRoom?.id || '');
    setShowRoomPicker(true);
  };

  useEffect(() => {
    if (!initialTarget && !initialResidenceId && !initialRoomId) return;

    let resolvedRoomId: string | undefined;
    if (initialTarget) {
      if (initialTarget.roomId) {
        resolvedRoomId = initialTarget.roomId;
      } else if (initialTarget.residenceId) {
        resolvedRoomId = residences.find((r) => r.id === initialTarget.residenceId)?.roomId;
      } else if (initialTarget.buildingId) {
        resolvedRoomId = pickDefaultRoomForBuilding(initialTarget.buildingId)?.id;
      }
    } else if (initialRoomId) {
      resolvedRoomId = initialRoomId;
    } else if (initialResidenceId) {
      resolvedRoomId = residences.find((r) => r.id === initialResidenceId)?.roomId;
    }

    if (resolvedRoomId && roomMap.has(resolvedRoomId)) {
      setActiveRoomId(resolvedRoomId);
    }
    onConsumeInitial?.();
  }, [
    initialTarget,
    initialResidenceId,
    initialRoomId,
    residences,
    roomMap,
    pickDefaultRoomForBuilding,
    onConsumeInitial,
  ]);

  const handleOpenSingleDoc = async (title: string, refKey: string) => {
    if (!refKey) {
      showToast('Hồ sơ này chưa tải lên tài liệu');
      return;
    }
    const url = await getLocalDocImage(refKey);
    if (!url) {
      showToast('Không tìm thấy tệp ảnh trên thiết bị này. Vui lòng tải lại ảnh.');
      return;
    }
    setLightbox({ title, items: [{ url, label: title }], index: 0 });
  };

  const handleOpenContractGallery = async (
    title: string,
    refs: string[],
    startIndex = 0
  ) => {
    if (refs.length === 0) {
      showToast('Hồ sơ này chưa tải lên ảnh hợp đồng');
      return;
    }
    const resolved = await Promise.all(
      refs.map(async (ref, idx) => {
        const url = await getLocalDocImage(ref);
        return url
          ? {
              url,
              label: refs.length > 1 ? `Trang ${idx + 1} / ${refs.length}` : title,
            }
          : null;
      })
    );
    const items: LightboxItem[] = resolved.filter(
      (item): item is NonNullable<typeof item> => item !== null
    );
    if (items.length === 0) {
      showToast('Không tìm thấy tệp hợp đồng trên thiết bị này. Vui lòng tải lại ảnh.');
      return;
    }
    setLightbox({
      title,
      items,
      index: Math.max(0, Math.min(startIndex, items.length - 1)),
    });
  };

  const activeRoom = activeRoomId ? roomMap.get(activeRoomId) : undefined;
  const activeRoomBuilding = activeRoom ? buildingMap.get(activeRoom.buildingId) : undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Tạm trú & Giấy tờ
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tình trạng tạm trú và mở trực tiếp tab Thành viên, Xe & Tạm trú của từng phòng để cập nhật giấy tờ.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={handleToggleRoomPicker}
            disabled={rooms.length === 0}
            aria-expanded={showRoomPicker}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {showRoomPicker ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showRoomPicker ? 'Đóng chọn phòng' : 'Thêm hồ sơ tạm trú'}</span>
          </button>
        )}
      </div>

      {/* Inline Room Picker Bar (no separate residence modal) */}
      {canCreate && showRoomPicker && (
        <div className="zin-card p-3.5 sm:p-4 border-[#B2E5E8] bg-[#F4FAFB]/80 space-y-2.5">
          <p className="text-xs font-bold text-[#0F292E]">
            Chọn phòng để thêm hoặc cập nhật tạm trú
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2.5 items-end">
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 truncate mb-1">
                Tòa nhà
              </label>
              <select
                value={pickerBuildingId}
                onChange={(e) => {
                  const bId = e.target.value;
                  setPickerBuildingId(bId);
                  setPickerRoomId(pickDefaultRoomForBuilding(bId)?.id || '');
                }}
                className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 truncate mb-1">
                Phòng
              </label>
              <select
                value={pickerRoomId}
                onChange={(e) => setPickerRoomId(e.target.value)}
                className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
              >
                {pickerRooms.length === 0 ? (
                  <option value="">Chưa có phòng</option>
                ) : (
                  pickerRooms.map((rm) => (
                    <option key={rm.id} value={rm.id}>
                      {rm.code} {rm.tenantName ? `(${rm.tenantName})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            <button
              type="button"
              disabled={!pickerRoomId}
              onClick={() => openRoomForResidence(pickerRoomId)}
              className="col-span-2 sm:col-span-1 min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              Mở phòng
            </button>
          </div>
        </div>
      )}

      {/* District Quick Filter + Filters Row */}
      <div className="space-y-3">
        {buildings.length > 0 && (
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={(d) => {
              setSelectedDistrict(d);
              setSelectedBuildingId('all');
            }}
            compact
          />
        )}

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'unregistered', label: 'Chưa đăng ký', count: counts.unregistered },
                { id: 'registered', label: 'Đã đăng ký', count: counts.registered },
                { id: 'expiring', label: 'Sắp hết hạn', count: counts.expiring },
                { id: 'all', label: 'Tất cả hồ sơ', count: counts.all },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                      : 'bg-white border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {buildingsInDistrict.length > 0 && (
            <select
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              aria-label="Lọc theo tòa nhà"
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-slate-800 focus:outline-none focus:border-[#0FA9B3]"
            >
              <option value="all">Tất cả tòa nhà ({buildingsInDistrict.length})</option>
              {buildingsInDistrict.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Records List */}
      {filteredList.length === 0 ? (
        <div className="zin-card p-10 text-center space-y-3">
          <FileCheck2 className="w-10 h-10 text-[#0FA9B3] mx-auto" />
          <h2 className="text-base font-bold text-[#0F292E]">
            Không có hồ sơ trong mục này
          </h2>
          <p className="text-sm text-slate-500">
            Chọn bộ lọc khác hoặc mở một phòng để thêm hồ sơ khai báo tạm trú mới.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredList.map((rec) => {
            const bld = buildingMap.get(rec.buildingId);
            const contractList = getResidenceContractRefs(rec);
            const hasRoom = roomMap.has(rec.roomId);
            return (
              <article
                key={rec.id}
                className="zin-card p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#0F292E] truncate">
                        {rec.tenantName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        Phòng <span className="font-semibold text-slate-800">{rec.roomCode}</span> ·{' '}
                        {bld?.name || 'Zin Home'}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${STATUS_STYLE[rec.status]}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${STATUS_DOT[rec.status]}`} />
                      {RESIDENCE_STATUS_LABELS[rec.status]}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span>CCCD: {rec.cccdNumber || 'Chưa cập nhật'}</span>
                    <span aria-hidden="true">·</span>
                    <span>SĐT: {rec.phone || '—'}</span>
                    {rec.expiryDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Hết hạn: {rec.expiryDate}</span>
                      </>
                    )}
                  </div>

                  {rec.note && (
                    <p className="text-xs text-slate-500 leading-relaxed">{rec.note}</p>
                  )}
                </div>

                {/* Direct Document View & Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenSingleDoc(
                          `CCCD mặt trước — ${rec.tenantName}`,
                          rec.cccdFrontRef
                        )
                      }
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        rec.cccdFrontRef
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <IdCard className="w-3.5 h-3.5 text-[#0FA9B3]" />
                      <span>CCCD trước</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenSingleDoc(
                          `CCCD mặt sau — ${rec.tenantName}`,
                          rec.cccdBackRef
                        )
                      }
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        rec.cccdBackRef
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <IdCard className="w-3.5 h-3.5 text-[#0FA9B3]" />
                      <span>CCCD sau</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenContractGallery(
                          `Hợp đồng thuê — ${rec.roomCode}`,
                          contractList,
                          0
                        )
                      }
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        contractList.length > 0
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5 text-[#0FA9B3]" />
                      <span>
                        {contractList.length > 1
                          ? `Hợp đồng (${contractList.length})`
                          : 'Hợp đồng'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!hasRoom && canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          const confirmName = rec.tenantName.trim() || 'XOA HO SO';
                          requestDelete({
                            title: 'Xóa hồ sơ tạm trú',
                            subtitle: rec.tenantName || undefined,
                            description: (
                              <>
                                Hồ sơ tạm trú của khách{' '}
                                <strong>{rec.tenantName || confirmName}</strong> sẽ bị xóa khỏi hệ thống.
                              </>
                            ),
                            confirmText: confirmName,
                            onConfirm: async () => {
                              await deleteResidence(rec.id);
                            },
                          });
                        }}
                        aria-label={`Xóa hồ sơ ${rec.tenantName}`}
                        className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    )}
                    {hasRoom && (
                      <button
                        type="button"
                        onClick={() => openRoomForResidence(rec.roomId)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        {canEdit ? 'Cập nhật / Tải ảnh' : 'Xem hồ sơ'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Unified Room Detail Modal (opens directly on Thành viên, Xe & Tạm trú) */}
      {activeRoom && activeRoomBuilding && (
        <RoomActionModal
          key={activeRoom.id}
          room={activeRoom}
          building={activeRoomBuilding}
          initialTab="members"
          onClose={() => setActiveRoomId(null)}
        />
      )}

      {/* Shared Fullscreen Document Lightbox Viewer */}
      <DocumentLightbox lightbox={lightbox} onChange={setLightbox} />
    </div>
  );
}
