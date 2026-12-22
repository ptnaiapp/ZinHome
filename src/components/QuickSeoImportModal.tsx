import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ImagePlus,
  Link2,
  Megaphone,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  Building,
  ROOM_STATUS_META,
  Room,
  createSafeId,
  formatVND,
  getDefaultFloorLabel,
  getEffectiveBuildingFloors,
  getRoomSeoImages,
  normalizeBillingDay,
} from '../types';
import { useStore } from '../context/StoreContext';
import { compressImageFile } from '../lib/documentStorage';
import { estimateFirestoreDocBytes, MAX_FIRESTORE_DOC_BYTES } from '../lib/firebase';
import { parseRawSeoListingText } from '../lib/seoListingParser';
import { useConfirmDelete } from './ConfirmDeleteModal';

interface QuickSeoImportModalProps {
  initialBuildingId?: string;
  initialRoomId?: string;
  onClose: () => void;
}

export function QuickSeoImportModal({
  initialBuildingId,
  initialRoomId,
  onClose,
}: QuickSeoImportModalProps) {
  const {
    buildings,
    rooms,
    saveRoom,
    updateBuildingSeoCommission,
    showToast,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();

  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => initialBuildingId || buildings[0]?.id || ''
  );

  const selectedBuilding = useMemo<Building | undefined>(
    () => buildings.find((b) => b.id === selectedBuildingId) || buildings[0],
    [buildings, selectedBuildingId]
  );

  const buildingRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.buildingId === (selectedBuilding?.id || ''))
        .sort((a, b) => {
          if (a.status === 'vacant' && b.status !== 'vacant') return -1;
          if (a.status !== 'vacant' && b.status === 'vacant') return 1;
          return a.code.localeCompare(b.code, 'vi', { numeric: true, sensitivity: 'base' });
        }),
    [rooms, selectedBuilding?.id]
  );

  const initialTargetRoom = useMemo(
    () => (initialRoomId ? buildingRooms.find((r) => r.id === initialRoomId) : undefined),
    [initialRoomId, buildingRooms]
  );

  const [mode, setMode] = useState<'new' | 'existing'>(
    initialTargetRoom ? 'existing' : 'new'
  );
  const [targetRoomId, setTargetRoomId] = useState<string>(
    () => initialTargetRoom?.id || buildingRooms[0]?.id || ''
  );

  const [rawText, setRawText] = useState('');
  const [parsedHint, setParsedHint] = useState<string>('');
  const [code, setCode] = useState(initialTargetRoom?.code || '');
  const [floor, setFloor] = useState(
    initialTargetRoom ? String(initialTargetRoom.floor) : '1'
  );
  const [area, setArea] = useState(
    initialTargetRoom ? String(initialTargetRoom.area) : '25'
  );
  const [rentPrice, setRentPrice] = useState(
    initialTargetRoom ? String(initialTargetRoom.rentPrice) : '4500000'
  );
  const [seoCommission, setSeoCommission] = useState(
    initialTargetRoom?.seoCommission || ''
  );
  const [applyCommissionToBuilding, setApplyCommissionToBuilding] = useState(false);
  const [description, setDescription] = useState(initialTargetRoom?.description || '');
  const [seoEnabled, setSeoEnabled] = useState(true);
  const [images, setImages] = useState<string[]>(() =>
    initialTargetRoom ? getRoomSeoImages(initialTargetRoom) : []
  );
  const [urlInput, setUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectBuilding = (bId: string) => {
    setSelectedBuildingId(bId);
    const bRooms = rooms.filter((r) => r.buildingId === bId);
    if (mode === 'existing') {
      const firstVacant = bRooms.find((r) => r.status === 'vacant') || bRooms[0];
      if (firstVacant) {
        loadExistingRoom(firstVacant);
      } else {
        setTargetRoomId('');
      }
    }
  };

  const loadExistingRoom = (rm: Room) => {
    setTargetRoomId(rm.id);
    setCode(rm.code);
    setFloor(String(rm.floor));
    setArea(String(rm.area));
    setRentPrice(String(rm.rentPrice));
    setSeoCommission(rm.seoCommission || '');
    setDescription(rm.description || '');
    setSeoEnabled(rm.seoEnabled !== false);
    setImages(getRoomSeoImages(rm));
  };

  const handleParseRawText = () => {
    if (!rawText.trim()) {
      showToast('Hãy dán đoạn tin thô trước khi phân tích tự động');
      return;
    }
    const parsed = parseRawSeoListingText(rawText);
    if (parsed.code) setCode(parsed.code);
    if (parsed.floor !== null) setFloor(String(parsed.floor));
    if (parsed.area !== null) setArea(String(parsed.area));
    if (parsed.rentPrice !== null) setRentPrice(String(parsed.rentPrice));
    if (parsed.seoCommission) setSeoCommission(parsed.seoCommission);
    if (parsed.description) setDescription(parsed.description);

    if (parsed.detectedFields.length > 0) {
      setParsedHint(`Đã tự điền: ${parsed.detectedFields.join(', ')}`);
      showToast(`Đã phân tích ${parsed.detectedFields.length} trường thông tin phòng`);
    } else {
      setParsedHint('Đã đưa nội dung vào phần mô tả — bạn kiểm tra thêm mã phòng & giá thuê');
    }
  };

  const handleUploadImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    if (images.length >= 10) {
      showToast('Tối đa 10 ảnh cho mỗi phòng để đồng bộ nhanh lên Cloud');
      return;
    }

    setUploading(true);
    try {
      const next = [...images];
      for (const file of files) {
        if (next.length >= 10) break;
        const compressed = await compressImageFile(file, 145_000);
        const testBytes = estimateFirestoreDocBytes({
          code,
          description,
          seoImages: [...next, compressed],
        });
        if (testBytes > MAX_FIRESTORE_DOC_BYTES - 50_000) {
          showToast(
            'Đã đạt giới hạn dung lượng đồng bộ Firestore cho bộ ảnh — bạn có thể thêm thêm bằng link URL ảnh HD.'
          );
          break;
        }
        next.push(compressed);
      }
      setImages(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xử lý một số ảnh đã chọn');
    } finally {
      setUploading(false);
    }
  };

  const handleAddUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean)) {
      showToast('Link ảnh cần bắt đầu bằng http:// hoặc https://');
      return;
    }
    if (images.length >= 10) {
      showToast('Tối đa 10 ảnh cho mỗi phòng');
      return;
    }
    if (!images.includes(clean)) {
      setImages((prev) => [...prev, clean]);
    }
    setUrlInput('');
  };

  const handleSetPrimaryImage = (idx: number) => {
    if (idx <= 0 || idx >= images.length) return;
    const picked = images[idx];
    const reordered = [picked, ...images.filter((_, i) => i !== idx)];
    setImages(reordered);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBuilding) {
      showToast('Vui lòng chọn tòa nhà');
      return;
    }
    if (!code.trim()) {
      showToast('Vui lòng nhập mã phòng (VD: P.302)');
      return;
    }

    const existingRoom =
      mode === 'existing'
        ? buildingRooms.find((r) => r.id === targetRoomId)
        : undefined;

    const executeSave = async () => {
      setSaving(true);
      try {
        const targetFloor =
          floor.trim() !== '' && !Number.isNaN(Number(floor))
            ? Math.max(0, Math.round(Number(floor)))
            : 1;
        const cleanArea = Math.max(1, Number(area) || 25);
        const cleanRent = Math.max(0, Number(rentPrice) || 0);
        const cleanImages = images.slice(0, 10);
        const primaryImage = cleanImages[0] || '';
        const nowIso = new Date().toISOString();

      if (existingRoom) {
        await saveRoom(
          {
            ...existingRoom,
            code: code.trim(),
            floor: targetFloor,
            area: cleanArea,
            rentPrice: cleanRent,
            status: 'vacant',
            occupants: 0,
            vehicleCount: 0,
            tenantName: '',
            tenantPhone: '',
            members: [],
            imageUrl: primaryImage,
            seoImages: cleanImages,
            description: description.trim(),
            seoEnabled,
            seoCommission:
              seoCommission.trim() || (selectedBuilding.seoCommission || '').trim(),
            seoCommissionOverride:
              !applyCommissionToBuilding &&
              Boolean(seoCommission.trim()) &&
              seoCommission.trim() !== (selectedBuilding.seoCommission || '').trim(),
            seoUpdatedAt: nowIso,
          },
          false
        );
      } else {
        const sameFloorRooms = buildingRooms.filter((r) => r.floor === targetFloor);
        const nextSortOrder =
          sameFloorRooms.length > 0
            ? Math.max(
                ...sameFloorRooms.map((r, idx) =>
                  typeof r.sortOrder === 'number' ? r.sortOrder : idx
                )
              ) + 1
            : 0;

        await saveRoom(
          {
            id: createSafeId('rm'),
            ownerId: '',
            buildingId: selectedBuilding.id,
            code: code.trim(),
            floor: targetFloor,
            sortOrder: nextSortOrder,
            area: cleanArea,
            occupants: 0,
            vehicleCount: 0,
            rentPrice: cleanRent,
            billingDay: normalizeBillingDay(selectedBuilding.defaultBillingDay ?? 5),
            depositAmount: cleanRent,
            status: 'vacant',
            tenantName: '',
            tenantPhone: '',
            contractStart: '',
            contractEnd: '',
            residenceExpiry: '',
            paymentStatus: 'upcoming',
            members: [],
            imageUrl: primaryImage,
            seoImages: cleanImages,
            description: description.trim(),
            elecOld: 0,
            elecNew: 0,
            waterOld: 0,
            waterNew: 0,
            waterBillingMode: 'building_default',
            waterBillingType: 'building_default',
            serviceFee: selectedBuilding.defaultServiceFee,
            parkingFee: 0,
            isPaidThisMonth: false,
            paidAmount: 0,
            seoEnabled,
            seoCommission:
              seoCommission.trim() || (selectedBuilding.seoCommission || '').trim(),
            seoCommissionOverride:
              !applyCommissionToBuilding &&
              Boolean(seoCommission.trim()) &&
              seoCommission.trim() !== (selectedBuilding.seoCommission || '').trim(),
            seoUpdatedAt: nowIso,
          },
          true
        );
      }

      if (applyCommissionToBuilding && seoCommission.trim()) {
        await updateBuildingSeoCommission(selectedBuilding.id, seoCommission.trim());
      }

      onClose();
      } finally {
        setSaving(false);
      }
    };

    if (existingRoom && existingRoom.status !== 'vacant') {
      requestConfirm({
        title: 'Xác nhận chuyển phòng sang Phòng trống',
        subtitle: selectedBuilding.name.replace('Zin Home — ', ''),
        targetName: `Phòng ${existingRoom.code}${existingRoom.tenantName ? ` · Khách ${existingRoom.tenantName}` : ''}`,
        tone: 'amber',
        changes: [
          {
            label: 'Trạng thái phòng',
            from: ROOM_STATUS_META[existingRoom.status].label,
            to: ROOM_STATUS_META.vacant.label,
          },
          {
            label: 'Mở cho SEO',
            from: existingRoom.seoEnabled === false ? 'Đang tắt SEO' : 'Theo trạng thái phòng',
            to: seoEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
          },
        ],
        description:
          'Thao tác này sẽ chuyển phòng sang trạng thái Phòng trống và xóa thông tin khách thuê/thành viên hiện tại để nhập nguồn hàng SEO.',
        onConfirm: executeSave,
      });
      return;
    }

    await executeSave();
  };

  const floorOptions = useMemo(() => {
    if (!selectedBuilding) return [{ floor: 1, name: 'Lầu 1' }];
    const base = getEffectiveBuildingFloors(selectedBuilding, buildingRooms);
    const map = new Map(base.map((f) => [f.floor, f.name]));
    if (!map.has(0)) map.set(0, 'Trệt');
    const numFloor =
      floor.trim() !== '' && !Number.isNaN(Number(floor))
        ? Math.max(0, Math.round(Number(floor)))
        : 1;
    if (!map.has(numFloor)) {
      map.set(numFloor, getDefaultFloorLabel(numFloor));
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([f, name]) => ({ floor: f, name }));
  }, [selectedBuilding, buildingRooms, floor]);

  return (
    <div className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nhập nhanh nguồn hàng SEO"
        className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl max-h-[93vh] flex flex-col"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between gap-3 bg-gradient-to-r from-[#E6F7F8]/70 via-white to-[#FEF3C7]/35 rounded-t-2xl">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#0F292E] truncate">
                Nhập nhanh nguồn hàng lên SEO
              </h2>
              <p className="text-xs text-slate-600 truncate">
                Dán tin thô + bộ ảnh HD để tạo/cập nhật phòng trống và đẩy ngay sang Thông tin SEO.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ nhập nhanh"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Building & Mode Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tòa nhà áp dụng *
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-[#0FA9B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedBuilding?.id || ''}
                  onChange={(e) => handleSelectBuilding(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                >
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Thao tác nguồn hàng
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1]">
                <button
                  type="button"
                  onClick={() => setMode('new')}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                    mode === 'new'
                      ? 'bg-[#0FA9B3] text-white'
                      : 'text-slate-600 hover:text-[#0F292E]'
                  }`}
                >
                  + Phòng trống mới
                </button>
                <button
                  type="button"
                  disabled={buildingRooms.length === 0}
                  onClick={() => {
                    setMode('existing');
                    const candidate =
                      buildingRooms.find((r) => r.id === targetRoomId) || buildingRooms[0];
                    if (candidate) loadExistingRoom(candidate);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-40 ${
                    mode === 'existing'
                      ? 'bg-[#0FA9B3] text-white'
                      : 'text-slate-600 hover:text-[#0F292E]'
                  }`}
                >
                  Cập nhật phòng có sẵn
                </button>
              </div>
            </div>
          </div>

          {mode === 'existing' && buildingRooms.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chọn phòng muốn đẩy/cập nhật tin SEO
              </label>
              <select
                value={targetRoomId}
                onChange={(e) => {
                  const found = buildingRooms.find((r) => r.id === e.target.value);
                  if (found) loadExistingRoom(found);
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/45 text-sm font-semibold text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              >
                {buildingRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Phòng {r.code} · {getDefaultFloorLabel(r.floor)} · {formatVND(r.rentPrice)} (
                    {r.status === 'vacant' ? 'Trống' : 'Sẽ chuyển về Trống'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Raw Text Auto-Parser */}
          <div className="rounded-2xl border border-[#B2E5E8] bg-[#E6F7F8]/45 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Wand2 className="w-4 h-4 text-[#0FA9B3]" />
                <span className="text-xs font-bold text-[#0F292E]">
                  Dán đoạn tin thô (Zalo / Facebook) để tự động bóc tách
                </span>
              </div>
              <button
                type="button"
                onClick={handleParseRawText}
                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Phân tích tự động</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Ví dụ: P.302 - 28m2 - Lầu 3 - Giá 5tr2 - Full nội thất máy lạnh, tủ lạnh, máy giặt riêng, ban công thoáng - Hoa hồng 50-70-100%, thưởng nóng 1tr"
              className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
            />
            {parsedHint && (
              <p className="text-[11px] font-semibold text-[#0B8A93] flex items-center gap-1">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{parsedHint}</span>
              </p>
            )}
          </div>

          {/* Structured Fields */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mã phòng *
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VD: P.302"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm font-bold text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tầng
              </label>
              <select
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:border-[#0FA9B3]"
              >
                {floorOptions.map((opt) => (
                  <option key={opt.floor} value={String(opt.floor)}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Diện tích (m²)
              </label>
              <input
                type="number"
                min={1}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Giá thuê (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                value={rentPrice}
                onChange={(e) => setRentPrice(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-sm font-bold text-[#0FA9B3] tabular-nums focus:outline-none focus:border-[#0FA9B3]"
              />
            </div>
          </div>

          {/* Commission & Hot Bonus */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/55 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-amber-900">
                Hoa hồng & Thưởng nóng (chỉ hiển thị cho Đội SEO, không lộ khi copy cho khách)
              </label>
              {selectedBuilding?.seoCommission && !seoCommission && (
                <span className="text-[11px] font-medium text-amber-800">
                  Mặc định tòa: {selectedBuilding.seoCommission}
                </span>
              )}
            </div>
            <input
              type="text"
              value={seoCommission}
              onChange={(e) => setSeoCommission(e.target.value)}
              placeholder={
                selectedBuilding?.seoCommission ||
                'VD: Hoa hồng 50-70-100%, thưởng nóng 1tr'
              }
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-amber-200 bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#F59E0B]"
            />
            {seoCommission.trim() && (
              <label className="inline-flex items-center gap-2 text-xs text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyCommissionToBuilding}
                  onChange={(e) => setApplyCommissionToBuilding(e.target.checked)}
                  className="w-4 h-4 accent-[#F59E0B]"
                />
                <span>Áp dụng mức hoa hồng này làm mặc định cho cả {selectedBuilding?.name}</span>
              </label>
            )}
          </div>

          {/* Furnishings / Clean Listing Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nội thất & Tiện ích phòng (dùng để đội SEO copy đăng bài)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Full nội thất mới 100%, máy lạnh, tủ lạnh, máy giặt riêng, ban công thoáng mát..."
              className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>

          {/* HD Photo Set Manager */}
          <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[#0F292E] flex items-center gap-1.5">
                  <ImagePlus className="w-4 h-4 text-[#0FA9B3]" />
                  <span>Bộ ảnh phòng HD đồng bộ SEO ({images.length}/10)</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Chọn nhiều ảnh từ máy hoặc dán link ảnh HD để đội SEO tải xuống và đăng tin ngay.
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleUploadImages}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading || images.length >= 10}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Đang xử lý...' : 'Tải bộ ảnh'}</span>
                </button>
              </div>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {images.map((img, idx) => (
                  <div
                    key={`${idx}_${img.slice(0, 28)}`}
                    className={`relative aspect-[4/3] rounded-xl overflow-hidden border-2 bg-slate-100 group ${
                      idx === 0 ? 'border-[#0FA9B3]' : 'border-[#D9EFF1]'
                    }`}
                  >
                    <img
                      src={img}
                      alt={`Ảnh phòng ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {idx === 0 ? (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#0FA9B3] text-white text-[9px] font-bold">
                        Ảnh chính
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSetPrimaryImage(idx)}
                        title="Đặt làm ảnh chính"
                        className="absolute top-1 left-1 w-6 h-6 rounded-md bg-white/90 text-[#0FA9B3] flex items-center justify-center opacity-85 hover:opacity-100"
                      >
                        <Star className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const label = `Ảnh ${idx + 1}`;
                        requestDelete({
                          title: `Xóa ${label.toLowerCase()}`,
                          subtitle: code.trim() ? `Phòng ${code.trim()}` : selectedBuilding?.name,
                          description: (
                            <>
                              <strong>{label}</strong> sẽ bị xóa khỏi danh sách hình ảnh đang nhập.
                            </>
                          ),
                          confirmText: label,
                          onConfirm: () => {
                            setImages((prev) => prev.filter((_, i) => i !== idx));
                          },
                        });
                      }}
                      aria-label="Xóa ảnh"
                      className="absolute top-1 right-1 w-6 h-6 rounded-md bg-white/90 text-rose-600 flex items-center justify-center opacity-85 hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Hoặc dán link ảnh HD (https://...)"
                  className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>
              <button
                type="button"
                onClick={handleAddUrl}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
              >
                + Thêm link
              </button>
            </div>
          </div>

          {/* Toggle Mở cho SEO */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8]/60 px-3.5 py-2.5">
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#0F292E]">
                Mở cho SEO ngay sau khi lưu
              </p>
              <p className="text-[11px] text-slate-600">
                Đẩy phòng lên trang Thông tin SEO với nhãn Mới cập nhật theo thời gian thực.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={seoEnabled}
              onClick={() => {
                const nextEnabled = !seoEnabled;
                requestConfirm({
                  title: 'Xác nhận đổi trạng thái Mở cho SEO',
                  subtitle: selectedBuilding?.name.replace('Zin Home — ', '') || undefined,
                  targetName: code.trim() ? `Phòng ${code.trim()}` : 'Phòng đang nhập',
                  tone: nextEnabled ? 'teal' : 'amber',
                  changes: [
                    {
                      label: 'Mở cho SEO sau khi lưu',
                      from: seoEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                      to: nextEnabled ? 'Đang mở cho SEO' : 'Đang tắt SEO',
                    },
                  ],
                  onConfirm: () => {
                    setSeoEnabled(nextEnabled);
                  },
                });
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                seoEnabled ? 'bg-[#0FA9B3]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  seoEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#D9EFF1]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-1.5"
            >
              <Megaphone className="w-4 h-4" />
              <span>{saving ? 'Đang đồng bộ...' : 'Lưu & Đẩy lên SEO ngay'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
