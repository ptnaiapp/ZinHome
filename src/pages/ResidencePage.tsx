import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  FileCheck2,
  FileText,
  IdCard,
  Link2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  RESIDENCE_STATUS_LABELS,
  ResidenceRecord,
  ResidenceStatus,
  createSafeId,
  getEffectiveBuildingDistrict,
} from '../types';
import {
  compressImageFile,
  getLocalDocImage,
} from '../lib/documentStorage';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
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
  onConsumeInitial?: () => void;
}

export function ResidencePage({
  initialResidenceId,
  initialRoomId,
  onConsumeInitial,
}: ResidencePageProps) {
  const {
    buildings,
    rooms,
    residences,
    activePermissions,
    saveResidence,
    deleteResidence,
    showToast,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();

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

  // Detail/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<ResidenceRecord | null>(null);
  const [formBuildingId, setFormBuildingId] = useState('');
  const [formRoomId, setFormRoomId] = useState('');
  const [formTenantName, setFormTenantName] = useState('');
  const [formCccd, setFormCccd] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formStatus, setFormStatus] = useState<ResidenceStatus>('unregistered');
  const [formRegDate, setFormRegDate] = useState('');
  const [formExpDate, setFormExpDate] = useState('');
  const [formFrontRef, setFormFrontRef] = useState('');
  const [formBackRef, setFormBackRef] = useState('');
  const [formContractRef, setFormContractRef] = useState('');
  const [formNote, setFormNote] = useState('');
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  // Preview map for modal thumbnails
  const [previewUrls, setPreviewUrls] = useState<Record<string, string | null>>({});

  // Lightbox Viewer
  const [lightbox, setLightbox] = useState<{ title: string; url: string } | null>(null);

  const buildingMap = useMemo(() => {
    const m = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => m.set(b.id, b));
    return m;
  }, [buildings]);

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

  const roomsForBuilding = useMemo(() => {
    return rooms.filter((r) => r.buildingId === formBuildingId);
  }, [rooms, formBuildingId]);

  useEffect(() => {
    if (!modalOpen) return;
    let cancelled = false;
    const load = async () => {
      const [front, back, contract] = await Promise.all([
        formFrontRef ? getLocalDocImage(formFrontRef) : Promise.resolve(null),
        formBackRef ? getLocalDocImage(formBackRef) : Promise.resolve(null),
        formContractRef ? getLocalDocImage(formContractRef) : Promise.resolve(null),
      ]);
      if (!cancelled) {
        setPreviewUrls({
          front,
          back,
          contract,
        });
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [modalOpen, formFrontRef, formBackRef, formContractRef]);

  const openNewModal = () => {
    const defaultBld = buildings[0]?.id || '';
    const firstRoom = rooms.find((r) => r.buildingId === defaultBld) || rooms[0];
    setEditingRecord(null);
    setFormBuildingId(defaultBld);
    setFormRoomId(firstRoom?.id || '');
    setFormTenantName(firstRoom?.tenantName || '');
    setFormCccd('');
    setFormPhone(firstRoom?.tenantPhone || '');
    setFormStatus('unregistered');
    setFormRegDate('');
    setFormExpDate(firstRoom?.contractEnd || '');
    setFormFrontRef('');
    setFormBackRef('');
    setFormContractRef('');
    setFormNote('');
    setModalOpen(true);
  };

  const openEditModal = (rec: ResidenceRecord) => {
    setEditingRecord(rec);
    setFormBuildingId(rec.buildingId);
    setFormRoomId(rec.roomId);
    setFormTenantName(rec.tenantName);
    setFormCccd(rec.cccdNumber);
    setFormPhone(rec.phone);
    setFormStatus(rec.status);
    setFormRegDate(rec.registeredDate);
    setFormExpDate(rec.expiryDate);
    setFormFrontRef(rec.cccdFrontRef);
    setFormBackRef(rec.cccdBackRef);
    setFormContractRef(rec.contractRef);
    setFormNote(rec.note);
    setModalOpen(true);
  };

  useEffect(() => {
    if (!initialResidenceId && !initialRoomId) return;
    if (initialResidenceId) {
      const match = residences.find((r) => r.id === initialResidenceId);
      if (match) {
        openEditModal(match);
      }
      onConsumeInitial?.();
      return;
    }
    if (initialRoomId) {
      const matchByRoom = residences.find((r) => r.roomId === initialRoomId);
      if (matchByRoom) {
        openEditModal(matchByRoom);
      } else {
        const targetRoom = rooms.find((rm) => rm.id === initialRoomId);
        if (targetRoom) {
          setEditingRecord(null);
          setFormBuildingId(targetRoom.buildingId);
          setFormRoomId(targetRoom.id);
          setFormTenantName(
            targetRoom.tenantName || targetRoom.members?.[0]?.fullName || ''
          );
          setFormCccd('');
          setFormPhone(
            targetRoom.tenantPhone || targetRoom.members?.[0]?.phone || ''
          );
          setFormStatus('unregistered');
          setFormRegDate('');
          setFormExpDate(targetRoom.residenceExpiry || targetRoom.contractEnd || '');
          setFormFrontRef('');
          setFormBackRef('');
          setFormContractRef('');
          setFormNote('');
          setModalOpen(true);
        }
      }
      onConsumeInitial?.();
    }
  }, [initialResidenceId, initialRoomId, residences, rooms, onConsumeInitial]);

  const handleOpenDocDirect = async (title: string, refKey: string) => {
    if (!refKey) {
      showToast('Hồ sơ này chưa tải lên tài liệu');
      return;
    }
    const url = await getLocalDocImage(refKey);
    if (!url) {
      showToast('Không tìm thấy tệp ảnh trên thiết bị này. Vui lòng tải lại ảnh.');
      return;
    }
    setLightbox({ title, url });
  };

  const handleFileUpload = async (
    slot: 'front' | 'back' | 'contract',
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const compressed = await compressImageFile(file, 165_000);
      if (slot === 'front') setFormFrontRef(compressed);
      if (slot === 'back') setFormBackRef(compressed);
      if (slot === 'contract') setFormContractRef(compressed);
      setPreviewUrls((prev) => ({ ...prev, [slot]: compressed }));
      showToast('Đã nén & đính kèm ảnh đồng bộ Cloud thành công');
    } catch {
      showToast('Không thể xử lý tệp ảnh này');
    } finally {
      setUploadingSlot(null);
    }
  };

  const canSubmitModal = editingRecord ? canEdit : canCreate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitModal) return;
    const roomObj = rooms.find((r) => r.id === formRoomId);
    if (!formBuildingId || !roomObj || !formTenantName.trim()) return;

    const record: ResidenceRecord = {
      id: editingRecord?.id || createSafeId('res'),
      ownerId: '',
      buildingId: formBuildingId,
      roomId: roomObj.id,
      roomCode: roomObj.code,
      tenantName: formTenantName.trim(),
      cccdNumber: formCccd.trim(),
      phone: formPhone.trim(),
      status: formStatus,
      registeredDate: formRegDate,
      expiryDate: formExpDate,
      cccdFrontRef: formFrontRef,
      cccdBackRef: formBackRef,
      contractRef: formContractRef,
      note: formNote.trim(),
    };

    await saveResidence(record, !editingRecord);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Tạm trú & Giấy tờ
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý khai báo tạm trú theo từng phòng, lưu trữ và xem trực tiếp ảnh CCCD cùng hợp đồng thuê.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openNewModal}
            disabled={rooms.length === 0}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm hồ sơ tạm trú</span>
          </button>
        )}
      </div>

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
          {/* 3 Quick Status Filters + All */}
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

          {/* Building Selector */}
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
            Chọn bộ lọc khác hoặc thêm hồ sơ khai báo tạm trú mới cho khách thuê.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredList.map((rec) => {
            const bld = buildingMap.get(rec.buildingId);
            return (
              <article key={rec.id} className="zin-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#0F292E] truncate">
                        {rec.tenantName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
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
                        handleOpenDocDirect(`CCCD mặt trước — ${rec.tenantName}`, rec.cccdFrontRef)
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
                        handleOpenDocDirect(`CCCD mặt sau — ${rec.tenantName}`, rec.cccdBackRef)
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
                        handleOpenDocDirect(`Hợp đồng thuê — ${rec.roomCode}`, rec.contractRef)
                      }
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        rec.contractRef
                          ? 'border-[#D9EFF1] text-slate-700 hover:bg-[#F4FAFB]'
                          : 'border-dashed border-slate-200 text-slate-400'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5 text-[#0FA9B3]" />
                      <span>Hợp đồng</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditModal(rec)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {canEdit ? 'Cập nhật / Tải ảnh' : 'Xem hồ sơ'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Residence Edit / Upload Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F292E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F292E]">
                {editingRecord ? `Hồ sơ tạm trú — ${editingRecord.roomCode}` : 'Thêm hồ sơ tạm trú mới'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng hồ sơ"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#F4FAFB]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tòa nhà
                  </label>
                  <select
                    disabled={Boolean(editingRecord)}
                    value={formBuildingId}
                    onChange={(e) => {
                      const bId = e.target.value;
                      setFormBuildingId(bId);
                      const firstR = rooms.find((r) => r.buildingId === bId);
                      setFormRoomId(firstR?.id || '');
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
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
                    Phòng
                  </label>
                  <select
                    disabled={Boolean(editingRecord)}
                    value={formRoomId}
                    onChange={(e) => {
                      const rId = e.target.value;
                      setFormRoomId(rId);
                      const rm = rooms.find((r) => r.id === rId);
                      if (rm?.tenantName && !formTenantName) {
                        setFormTenantName(rm.tenantName);
                      }
                      if (rm?.tenantPhone && !formPhone) {
                        setFormPhone(rm.tenantPhone);
                      }
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {roomsForBuilding.map((rm) => (
                      <option key={rm.id} value={rm.id}>
                        {rm.code} {rm.tenantName ? `(${rm.tenantName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ tên người thuê *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canSubmitModal}
                    value={formTenantName}
                    onChange={(e) => setFormTenantName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái tạm trú
                  </label>
                  <select
                    disabled={!canSubmitModal}
                    value={formStatus}
                    onChange={(e) => {
                      const nextStatus = e.target.value as ResidenceStatus;
                      if (nextStatus === formStatus) return;
                      if (!editingRecord) {
                        setFormStatus(nextStatus);
                        return;
                      }
                      requestConfirm({
                        title: 'Xác nhận đổi trạng thái tạm trú',
                        subtitle: editingRecord.roomCode ? `Phòng ${editingRecord.roomCode}` : undefined,
                        targetName: formTenantName.trim() || editingRecord.tenantName,
                        tone:
                          nextStatus === 'registered'
                            ? 'teal'
                            : nextStatus === 'expiring'
                              ? 'amber'
                              : 'danger',
                        changes: [
                          {
                            label: 'Trạng thái tạm trú',
                            from: RESIDENCE_STATUS_LABELS[formStatus],
                            to: RESIDENCE_STATUS_LABELS[nextStatus],
                          },
                        ],
                        description:
                          'Hãy bấm lưu hồ sơ sau khi đồng ý để đồng bộ lên Cloud Firestore.',
                        onConfirm: () => {
                          setFormStatus(nextStatus);
                        },
                      });
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="unregistered">Chưa đăng ký</option>
                    <option value="registered">Đã đăng ký</option>
                    <option value="expiring">Sắp hết hạn</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số CCCD / CMND
                  </label>
                  <input
                    type="text"
                    disabled={!canSubmitModal}
                    value={formCccd}
                    onChange={(e) => setFormCccd(e.target.value)}
                    placeholder="07909xxxxxxx"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    disabled={!canSubmitModal}
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày đăng ký tạm trú
                  </label>
                  <input
                    type="date"
                    disabled={!canSubmitModal}
                    value={formRegDate}
                    onChange={(e) => setFormRegDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày hết hạn tạm trú
                  </label>
                  <input
                    type="date"
                    disabled={!canSubmitModal}
                    value={formExpDate}
                    onChange={(e) => setFormExpDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              {/* Document Upload & Direct Preview Slots */}
              <div className="pt-4 border-t border-[#D9EFF1] space-y-3">
                <h3 className="text-sm font-semibold text-[#0F292E]">
                  Ảnh CCCD & Hợp đồng thuê nhà
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      { key: 'front', label: 'CCCD Mặt trước', refVal: formFrontRef, url: previewUrls.front },
                      { key: 'back', label: 'CCCD Mặt sau', refVal: formBackRef, url: previewUrls.back },
                      { key: 'contract', label: 'Hợp đồng thuê', refVal: formContractRef, url: previewUrls.contract },
                    ] as const
                  ).map((docSlot) => (
                    <div
                      key={docSlot.key}
                      className="rounded-xl border border-[#D9EFF1] p-3 flex flex-col justify-between gap-2.5 bg-[#F4FAFB]"
                    >
                      <span className="text-xs font-semibold text-slate-700">
                        {docSlot.label}
                      </span>

                      {docSlot.url ? (
                        docSlot.url.startsWith('http://') || docSlot.url.startsWith('https://') ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({ title: docSlot.label, url: docSlot.url! })
                            }
                            className="aspect-[4/3] w-full rounded-lg border border-[#D9EFF1] bg-white p-3 flex flex-col items-center justify-center gap-1.5 text-center hover:bg-[#F4FAFB]"
                          >
                            <Link2 className="w-6 h-6 text-[#0FA9B3]" />
                            <span className="text-[11px] font-semibold text-[#0F292E]">
                              Link tài liệu đã lưu
                            </span>
                            <span className="text-[10px] text-slate-400 truncate max-w-full">
                              Nhấn để mở liên kết
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({ title: docSlot.label, url: docSlot.url! })
                            }
                            className="relative aspect-[4/3] w-full rounded-lg overflow-hidden border border-[#D9EFF1] bg-white group"
                          >
                            <img
                              src={docSlot.url}
                              alt={docSlot.label}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-[#0F292E]/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <span className="px-2.5 py-1 rounded-lg bg-white text-[#0F292E] text-xs font-semibold inline-flex items-center gap-1">
                                <Eye className="w-3.5 h-3.5" />
                                Xem lớn
                              </span>
                            </div>
                          </button>
                        )
                      ) : (
                        <div className="aspect-[4/3] w-full rounded-lg border border-dashed border-[#B2E5E8] bg-white flex flex-col items-center justify-center text-slate-400 text-xs">
                          <span>Chưa có ảnh</span>
                        </div>
                      )}

                      {canSubmitModal && (
                        <div className="space-y-1.5">
                          <label className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5 text-[#0FA9B3]" />
                            <span>
                              {uploadingSlot === docSlot.key
                                ? 'Đang tải...'
                                : docSlot.url
                                ? 'Thay ảnh mới'
                                : 'Tải ảnh lên'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                handleFileUpload(docSlot.key, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <input
                            type="url"
                            value={
                              docSlot.refVal.startsWith('http://') ||
                              docSlot.refVal.startsWith('https://')
                                ? docSlot.refVal
                                : ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (docSlot.key === 'front') setFormFrontRef(val);
                              if (docSlot.key === 'back') setFormBackRef(val);
                              if (docSlot.key === 'contract') setFormContractRef(val);
                            }}
                            placeholder="Hoặc dán link Drive (https://...)"
                            className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-[11px] focus:outline-none focus:border-[#0FA9B3]"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú hồ sơ
                </label>
                <textarea
                  rows={2}
                  disabled={!canSubmitModal}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Ví dụ: Đã nộp công an phường qua VNeID..."
                  className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] disabled:bg-slate-50 text-sm focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {editingRecord && canDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      const confirmName = editingRecord.tenantName.trim() || 'XOA HO SO';
                      requestDelete({
                        title: 'Xóa hồ sơ tạm trú',
                        subtitle: editingRecord.tenantName || undefined,
                        description: (
                          <>
                            Hồ sơ tạm trú của khách{' '}
                            <strong>{editingRecord.tenantName || confirmName}</strong> cùng ảnh giấy tờ đính kèm sẽ bị xóa khỏi hệ thống.
                          </>
                        ),
                        confirmText: confirmName,
                        onConfirm: async () => {
                          await deleteResidence(editingRecord.id);
                          setModalOpen(false);
                        },
                      });
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Xóa hồ sơ</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-medium text-slate-700"
                  >
                    {canSubmitModal ? 'Hủy' : 'Đóng'}
                  </button>
                  {canSubmitModal && (
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold"
                    >
                      Lưu hồ sơ
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Document Lightbox Viewer */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[60] bg-[#0F292E]/85 backdrop-blur-xs flex flex-col p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="flex items-center justify-between text-white max-w-4xl w-full mx-auto pb-3">
            <h3 className="text-sm sm:text-base font-semibold truncate">{lightbox.title}</h3>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Đóng trình xem tài liệu"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div
            className="flex-1 flex items-center justify-center overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.url.startsWith('http://') || lightbox.url.startsWith('https://') ? (
              <div className="bg-white rounded-2xl border border-[#D9EFF1] p-6 max-w-md w-full text-center space-y-4">
                <FileText className="w-10 h-10 text-[#0FA9B3] mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#0F292E]">{lightbox.title}</p>
                  <p className="text-xs text-slate-500 break-all">{lightbox.url}</p>
                </div>
                <a
                  href={lightbox.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Mở liên kết tài liệu</span>
                </a>
              </div>
            ) : (
              <img
                src={lightbox.url}
                alt={lightbox.title}
                className="max-w-full max-h-[82vh] rounded-xl shadow-2xl object-contain bg-white"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
