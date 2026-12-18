import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ROOM_STATUS_META,
  ResidenceRecord,
  Room,
  RoomMember,
  RoomStatus,
  calculateRoomMonthlyTotal,
  calculateRoomParkingFee,
  countRoomVehicles,
  createSafeId,
  generateUniqueTenantUsername,
  getRoomPaymentStatus,
} from '../types';
import {
  DocumentLightbox,
  LightboxState,
  MemberResidenceDraft,
  createEmptyMemberResidenceDraft,
  hasMeaningfulResidenceDraft,
} from './MemberResidenceFields';
import { MemberUnifiedForm, createEmptyMemberDraft } from './MemberUnifiedForm';

export interface AddedTenantInfo {
  buildingId: string;
  roomId: string;
  hasVehicle: boolean;
}

interface AddTenantModalProps {
  defaultBuildingId?: string;
  onSaved?: (info: AddedTenantInfo) => void;
  onClose: () => void;
}

function getRoomExistingMembers(room: Room): RoomMember[] {
  if (room.members && room.members.length > 0) return room.members;
  if (room.tenantName && room.tenantName.trim()) {
    return [
      {
        id: `mem_${room.id}_1`,
        fullName: room.tenantName.trim(),
        phone: (room.tenantPhone || '').trim(),
        vehicleType:
          (Number(room.parkingFee) || 0) > 0 || (Number(room.vehicleCount) || 0) > 0
            ? 'Xe máy'
            : 'Không có xe',
        licensePlate: '',
        isRepresentative: true,
        residenceExpiryDate: room.residenceExpiry || undefined,
      },
    ];
  }
  return [];
}

export function AddTenantModal({ defaultBuildingId, onSaved, onClose }: AddTenantModalProps) {
  const { accounts, buildings, rooms, activePermissions, saveRoom, showToast } = useStore();

  const canEditMembers = activePermissions.rooms.editMembers;
  const canEditResidence =
    activePermissions.residence.create || activePermissions.residence.edit;
  const canViewResidence =
    activePermissions.residence.view || canEditResidence || canEditMembers;

  const initialBuildingId = useMemo(() => {
    if (defaultBuildingId && buildings.some((b) => b.id === defaultBuildingId)) {
      return defaultBuildingId;
    }
    return buildings[0]?.id || '';
  }, [buildings, defaultBuildingId]);

  const [selectedBuildingId, setSelectedBuildingId] = useState(initialBuildingId);

  const roomsInBuilding = useMemo(() => {
    return rooms
      .filter((r) => r.buildingId === selectedBuildingId)
      .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [rooms, selectedBuildingId]);

  const pickPreferredRoomId = useCallback((list: Room[]) => {
    const vacant = list.find((r) => r.status === 'vacant');
    return vacant?.id || list[0]?.id || '';
  }, []);

  const [selectedRoomId, setSelectedRoomId] = useState(() =>
    pickPreferredRoomId(
      rooms
        .filter((r) => r.buildingId === initialBuildingId)
        .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }))
    )
  );

  useEffect(() => {
    if (roomsInBuilding.length === 0) {
      if (selectedRoomId !== '') setSelectedRoomId('');
      return;
    }
    if (!roomsInBuilding.some((r) => r.id === selectedRoomId)) {
      setSelectedRoomId(pickPreferredRoomId(roomsInBuilding));
    }
  }, [roomsInBuilding, selectedRoomId, pickPreferredRoomId]);

  const selectedBuilding = useMemo(
    () => buildings.find((b) => b.id === selectedBuildingId) || null,
    [buildings, selectedBuildingId]
  );

  const selectedRoom = useMemo(
    () => roomsInBuilding.find((r) => r.id === selectedRoomId) || null,
    [roomsInBuilding, selectedRoomId]
  );

  const existingMembers = useMemo(
    () => (selectedRoom ? getRoomExistingMembers(selectedRoom) : []),
    [selectedRoom]
  );
  const isFirstMember = existingMembers.length === 0;

  const [memberDraft, setMemberDraft] = useState<RoomMember>(() => createEmptyMemberDraft(true));
  const [resDraft, setResDraft] = useState<MemberResidenceDraft>(() =>
    createEmptyMemberResidenceDraft()
  );
  const resTouchedRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const handleChangeMember = useCallback((patch: Partial<RoomMember>) => {
    setMemberDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeResidence = useCallback(
    (updater: (prev: MemberResidenceDraft) => MemberResidenceDraft) => {
      resTouchedRef.current = true;
      setResDraft((prev) => updater(prev));
    },
    []
  );

  const handleSave = async () => {
    if (saving || uploading || !canEditMembers) return;
    if (!selectedBuilding || !selectedRoom) {
      showToast('Vui lòng chọn tòa nhà và phòng');
      return;
    }
    const cleanName = memberDraft.fullName.trim();
    if (!cleanName) {
      showToast('Vui lòng nhập họ và tên người thuê');
      return;
    }

    const cleanPhone = memberDraft.phone.trim();
    const vehicleType = memberDraft.vehicleType || 'Không có xe';
    const cleanPlate =
      vehicleType === 'Không có xe' ? '' : memberDraft.licensePlate.trim().toUpperCase();
    const shouldSaveRes =
      canEditResidence &&
      (resTouchedRef.current || hasMeaningfulResidenceDraft(resDraft)) &&
      hasMeaningfulResidenceDraft(resDraft);

    const newMember: RoomMember = {
      ...memberDraft,
      fullName: cleanName,
      phone: cleanPhone,
      vehicleType,
      licensePlate: cleanPlate,
      isRepresentative: isFirstMember,
      ...(shouldSaveRes
        ? {
            cccdNumber: resDraft.cccdNumber.trim() || undefined,
            residenceStatus: resDraft.status,
            residenceRegisteredDate: resDraft.registeredDate.trim() || undefined,
            residenceExpiryDate: resDraft.expiryDate.trim() || undefined,
          }
        : {}),
    };

    const nextMembers = [...existingMembers, newMember];
    const namedMembers = nextMembers.filter((m) => m.fullName.trim().length > 0);
    const firstRep = namedMembers.find((m) => m.isRepresentative) || namedMembers[0];
    const nextOccupants = nextMembers.length;
    const nextVehicles = countRoomVehicles(nextMembers);
    const resolvedStatus: RoomStatus =
      selectedRoom.status === 'vacant' ? 'occupied' : selectedRoom.status;
    const resolvedSeoEnabled = false;
    const resolvedTenantName = firstRep?.fullName.trim() || selectedRoom.tenantName;
    const resolvedTenantPhone = firstRep?.phone.trim() || selectedRoom.tenantPhone;
    const nextParkingFee = calculateRoomParkingFee(
      {
        ...selectedRoom,
        status: resolvedStatus,
        tenantName: resolvedTenantName,
        tenantPhone: resolvedTenantPhone,
        members: nextMembers,
        vehicleCount: nextVehicles,
      },
      selectedBuilding
    ).parkingFee;

    const draftExpiry = resDraft.expiryDate.trim();
    const resolvedResidenceExpiry =
      isFirstMember && draftExpiry
        ? draftExpiry
        : (selectedRoom.residenceExpiry || '').trim() || draftExpiry;

    const isPaid = getRoomPaymentStatus(selectedRoom) === 'paid';
    const provisionalRoom: Room = {
      ...selectedRoom,
      status: resolvedStatus,
      tenantName: resolvedTenantName,
      tenantPhone: resolvedTenantPhone,
      occupants: nextOccupants,
      vehicleCount: nextVehicles,
      parkingFee: nextParkingFee,
      residenceExpiry: resolvedResidenceExpiry,
      members: nextMembers,
      seoEnabled: resolvedSeoEnabled,
    };
    const nextRoomPayload: Room = {
      ...provisionalRoom,
      paidAmount: isPaid
        ? calculateRoomMonthlyTotal(provisionalRoom, selectedBuilding).total
        : selectedRoom.paidAmount,
    };

    const residencesToUpsert: ResidenceRecord[] = [];
    if (shouldSaveRes) {
      const cleanContracts = resDraft.contractRefs.map((r) => r.trim()).filter(Boolean);
      residencesToUpsert.push({
        id: createSafeId('res'),
        ownerId: selectedRoom.ownerId || '',
        buildingId: selectedBuilding.id,
        roomId: selectedRoom.id,
        roomCode: selectedRoom.code,
        memberId: newMember.id,
        tenantName: cleanName,
        cccdNumber: resDraft.cccdNumber.trim(),
        phone: cleanPhone,
        status: resDraft.status,
        registeredDate: resDraft.registeredDate.trim(),
        expiryDate: draftExpiry,
        cccdFrontRef: resDraft.cccdFrontRef.trim(),
        cccdBackRef: resDraft.cccdBackRef.trim(),
        contractRef: cleanContracts[0] || '',
        contractRefs: cleanContracts,
        note: resDraft.note.trim(),
      });
    }

    setSaving(true);
    try {
      const ok = await saveRoom(nextRoomPayload, false, {
        residencesToUpsert,
        residenceIdsToDelete: [],
        skipAutoResidenceSync: true,
      });
      if (ok) {
        onSaved?.({
          buildingId: selectedBuilding.id,
          roomId: selectedRoom.id,
          hasVehicle: vehicleType !== 'Không có xe' || cleanPlate !== '',
        });
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={() => {
          if (!saving && !uploading) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-tenant-modal-title"
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-xl max-h-[92vh] flex flex-col min-w-0 max-w-full overflow-hidden"
        >
          {/* Modal Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#D9EFF1] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                <UserPlus className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2
                  id="add-tenant-modal-title"
                  className="text-base font-bold text-[#0F292E] truncate"
                >
                  Thêm người thuê mới
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  Đồng bộ 2 chiều sang phòng, sơ đồ tầng và hồ sơ tạm trú
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={onClose}
              aria-label="Đóng hộp thoại thêm người thuê"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-600 inline-flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3 min-w-0 max-w-full">
            {/* Building & Room Selector (2 balanced columns on mobile & desktop) */}
            <div className="p-3 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] space-y-2 min-w-0">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
                    Tòa nhà *
                  </label>
                  <select
                    value={selectedBuildingId}
                    onChange={(e) => setSelectedBuildingId(e.target.value)}
                    disabled={saving || buildings.length === 0}
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-100"
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
                    Phòng *
                  </label>
                  <select
                    value={selectedRoomId}
                    onChange={(e) => setSelectedRoomId(e.target.value)}
                    disabled={saving || roomsInBuilding.length === 0}
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs sm:text-sm font-medium text-[#0F292E] focus:outline-none focus:border-[#0FA9B3] disabled:bg-slate-100"
                  >
                    {roomsInBuilding.length === 0 ? (
                      <option value="">Chưa có phòng</option>
                    ) : (
                      roomsInBuilding.map((r) => {
                        const count = getRoomExistingMembers(r).length;
                        const statusLabel = ROOM_STATUS_META[r.status]?.label || r.status;
                        const detail =
                          r.status === 'vacant'
                            ? `Trống · ${r.area}m²`
                            : count > 0
                              ? `${statusLabel} · ${count} người`
                              : statusLabel;
                        return (
                          <option key={r.id} value={r.id}>
                            Phòng {r.code} ({detail})
                          </option>
                        );
                      })
                    )}
                  </select>
                </div>
              </div>

              {selectedRoom ? (
                <p
                  className={`text-[11px] leading-snug ${
                    selectedRoom.status === 'vacant' ? 'text-[#0B8A93]' : 'text-slate-500'
                  }`}
                >
                  {selectedRoom.status === 'vacant'
                    ? `Phòng ${selectedRoom.code} đang trống — lưu xong sẽ tự chuyển sang Đang ở, gắn làm đại diện và tắt cờ SEO.`
                    : existingMembers.length > 0
                      ? `Phòng ${selectedRoom.code} hiện có ${existingMembers.length} người — người thuê mới sẽ được thêm vào danh sách thành viên.`
                      : `Người thuê mới sẽ được gắn làm đại diện của phòng ${selectedRoom.code}.`}
                </p>
              ) : (
                <p className="text-[11px] text-amber-700 leading-snug">
                  Tòa nhà này chưa có phòng nào. Hãy tạo phòng ở mục Sơ đồ phòng trước khi thêm người thuê.
                </p>
              )}
            </div>

            {/* Unified Full Member Form */}
            {selectedBuilding && selectedRoom && (
              <MemberUnifiedForm
                key={memberDraft.id}
                mode="create"
                member={{ ...memberDraft, isRepresentative: isFirstMember }}
                residenceDraft={resDraft}
                buildingId={selectedBuilding.id}
                roomId={selectedRoom.id}
                roomCode={selectedRoom.code}
                canEditMember={canEditMembers}
                canViewResidence={canViewResidence}
                canEditResidence={canEditResidence}
                hasExistingResidence={false}
                isFirstMember={isFirstMember}
                cancelLabel="Đóng"
                autoFocusName={false}
                onChangeMember={handleChangeMember}
                onChangeResidence={handleChangeResidence}
                onOpenLightbox={setLightbox}
                onUploadingChange={setUploading}
                onCancelCreate={onClose}
                onSubmitCreate={() => void handleSave()}
                saving={saving}
                uploading={uploading}
                accountPreviewUsername={
                  memberDraft.fullName.trim()
                    ? generateUniqueTenantUsername(
                        memberDraft.fullName,
                        selectedRoom.code,
                        accounts.map((a) => a.username)
                      )
                    : ''
                }
              />
            )}
          </div>
        </div>
      </div>

      <DocumentLightbox lightbox={lightbox} onChange={setLightbox} />
    </>
  );
}
