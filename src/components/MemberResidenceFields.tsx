import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  FileText,
  ImageOff,
  Link2,
  Maximize2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LIMITS,
  RESIDENCE_STATUS_LABELS,
  ResidenceRecord,
  ResidenceStatus,
  RoomMember,
  getResidenceContractRefs,
} from '../types';
import { useStore } from '../context/StoreContext';
import {
  deleteLocalFileData,
  formatFileSize,
  getLocalDocImage,
  smartCompressImageFile,
} from '../lib/documentStorage';
import { estimateFirestoreDocBytes } from '../lib/firebase';
import { useConfirmDelete } from './ConfirmDeleteModal';

export const RESIDENCE_DOC_SOFT_LIMIT = 920_000;
export const MAX_CONTRACT_IMAGES = 12;

export interface MemberResidenceDraft {
  existingId?: string;
  cccdNumber: string;
  status: ResidenceStatus;
  registeredDate: string;
  expiryDate: string;
  cccdFrontRef: string;
  cccdBackRef: string;
  contractRefs: string[];
  note: string;
  profileCompleted?: boolean;
  completedAt?: string;
  ownerId?: string;
}

export interface LightboxItem {
  url: string;
  label?: string;
}

export interface LightboxState {
  title: string;
  items: LightboxItem[];
  index: number;
}

export function isExternalHttpUrl(value?: string | null): boolean {
  return /^https?:\/\//i.test((value || '').trim());
}

export function safeExternalHref(value?: string | null): string | undefined {
  const trimmed = (value || '').trim();
  return isExternalHttpUrl(trimmed) ? trimmed : undefined;
}

function isEditableUrlRef(value?: string | null): boolean {
  const v = value || '';
  return !v.startsWith('data:') && !v.startsWith('idb_') && !v.startsWith('sample:');
}

export function createEmptyMemberResidenceDraft(
  seed?: Partial<RoomMember> & { fallbackExpiry?: string }
): MemberResidenceDraft {
  return {
    cccdNumber: seed?.cccdNumber || '',
    status: seed?.residenceStatus || 'unregistered',
    registeredDate: seed?.residenceRegisteredDate || '',
    expiryDate: seed?.residenceExpiryDate || seed?.fallbackExpiry || '',
    cccdFrontRef: '',
    cccdBackRef: '',
    contractRefs: [],
    note: '',
  };
}

export function createDraftFromResidence(rec: ResidenceRecord): MemberResidenceDraft {
  return {
    existingId: rec.id,
    cccdNumber: rec.cccdNumber || '',
    status: rec.status || 'unregistered',
    registeredDate: rec.registeredDate || '',
    expiryDate: rec.expiryDate || '',
    cccdFrontRef: rec.cccdFrontRef || '',
    cccdBackRef: rec.cccdBackRef || '',
    contractRefs: getResidenceContractRefs(rec),
    note: rec.note || '',
    profileCompleted: rec.profileCompleted,
    completedAt: rec.completedAt,
    ownerId: rec.ownerId,
  };
}

export function hasMeaningfulResidenceDraft(draft: MemberResidenceDraft): boolean {
  return Boolean(
    draft.existingId ||
      draft.cccdNumber.trim() ||
      draft.registeredDate.trim() ||
      draft.expiryDate.trim() ||
      draft.cccdFrontRef.trim() ||
      draft.cccdBackRef.trim() ||
      draft.contractRefs.some((r) => r.trim().length > 0) ||
      draft.note.trim() ||
      draft.status !== 'unregistered'
  );
}

const STATUS_DOT_CLASS: Record<ResidenceStatus, string> = {
  unregistered: 'bg-rose-600',
  registered: 'bg-[#0FA9B3]',
  expiring: 'bg-amber-600',
};

const STATUS_TEXT_CLASS: Record<ResidenceStatus, string> = {
  unregistered: 'text-rose-700',
  registered: 'text-[#0B8A93]',
  expiring: 'text-amber-700',
};

interface DocumentLightboxProps {
  lightbox: LightboxState | null;
  onChange: React.Dispatch<React.SetStateAction<LightboxState | null>>;
}

export function DocumentLightbox({ lightbox, onChange }: DocumentLightboxProps) {
  const touchStartX = useRef<number | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const markFailed = useCallback((url: string) => {
    if (!url) return;
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onChange(null);
      } else if (e.key === 'ArrowLeft' && lightbox.items.length > 1) {
        onChange((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
            : null
        );
      } else if (e.key === 'ArrowRight' && lightbox.items.length > 1) {
        onChange((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightbox, onChange]);

  const activeItem = lightbox ? lightbox.items[lightbox.index] : undefined;
  if (!lightbox || !activeItem) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#0F292E]/90 backdrop-blur-xs flex flex-col p-3 sm:p-4"
      onClick={() => onChange(null)}
    >
      <div className="flex items-center justify-between gap-2 text-white max-w-5xl w-full mx-auto pb-3">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-semibold truncate">{lightbox.title}</h3>
          {lightbox.items.length > 1 && (
            <p className="text-xs text-white/75 tabular-nums">
              {lightbox.index + 1} / {lightbox.items.length}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Đóng trình xem tài liệu"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        className="relative flex-1 flex items-center justify-center overflow-auto"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null || lightbox.items.length <= 1) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
          const delta = endX - touchStartX.current;
          touchStartX.current = null;
          if (Math.abs(delta) < 40) return;
          onChange((prev) =>
            prev
              ? {
                  ...prev,
                  index:
                    delta > 0
                      ? (prev.index - 1 + prev.items.length) % prev.items.length
                      : (prev.index + 1) % prev.items.length,
                }
              : null
          );
        }}
      >
        {lightbox.items.length > 1 && (
          <button
            type="button"
            onClick={() =>
              onChange((prev) =>
                prev
                  ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
                  : null
              )
            }
            aria-label="Trang trước"
            className="absolute left-1 sm:left-4 top-1/2 -translate-y-1/2 z-10 min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {isExternalHttpUrl(activeItem.url) ? (
          <div className="bg-white rounded-2xl border border-[#D9EFF1] p-6 max-w-md w-full text-center space-y-4">
            <FileText className="w-10 h-10 text-[#0FA9B3] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#0F292E]">
                {activeItem.label || lightbox.title}
              </p>
              <p className="text-xs text-slate-500 break-all">{activeItem.url}</p>
            </div>
            {safeExternalHref(activeItem.url) && (
              <a
                href={safeExternalHref(activeItem.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Link2 className="w-4 h-4" />
                <span>Mở liên kết tài liệu</span>
              </a>
            )}
          </div>
        ) : failedUrls[activeItem.url] ? (
          <div className="bg-white rounded-2xl border border-[#D9EFF1] p-6 max-w-sm w-full text-center space-y-2 text-slate-500">
            <ImageOff className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-semibold text-[#0F292E]">Không thể hiển thị ảnh</p>
            <p className="text-xs">Tệp ảnh có thể bị hỏng hoặc không còn khả dụng.</p>
          </div>
        ) : (
          <img
            src={activeItem.url}
            alt={activeItem.label || lightbox.title}
            referrerPolicy="no-referrer"
            onError={() => markFailed(activeItem.url)}
            className="max-w-full max-h-[82vh] rounded-xl shadow-2xl object-contain bg-white"
          />
        )}

        {lightbox.items.length > 1 && (
          <button
            type="button"
            onClick={() =>
              onChange((prev) =>
                prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
              )
            }
            aria-label="Trang tiếp theo"
            className="absolute right-1 sm:right-4 top-1/2 -translate-y-1/2 z-10 min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>
    </div>
  );
}

interface MemberResidenceFieldsProps {
  memberId: string;
  memberName: string;
  memberPhone: string;
  buildingId: string;
  roomId: string;
  roomCode: string;
  draft: MemberResidenceDraft;
  hasExistingRecord: boolean;
  canEdit: boolean;
  onChange: (updater: (prev: MemberResidenceDraft) => MemberResidenceDraft) => void;
  onOpenLightbox: (state: LightboxState) => void;
  onUploadingChange?: (busy: boolean) => void;
}

export function MemberResidenceFields({
  memberId,
  memberName,
  memberPhone,
  buildingId,
  roomId,
  roomCode,
  draft,
  hasExistingRecord,
  canEdit,
  onChange,
  onOpenLightbox,
  onUploadingChange,
}: MemberResidenceFieldsProps) {
  const { showToast } = useStore();
  const { requestConfirm, requestDelete } = useConfirmDelete();

  const [uploadingSlot, setUploadingSlot] = useState<'front' | 'back' | 'contract' | null>(null);
  const [contractSlideIdx, setContractSlideIdx] = useState(0);
  const [contractLinkInput, setContractLinkInput] = useState('');
  const [resolvedPreviews, setResolvedPreviews] = useState<Record<string, string | null>>({});
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});

  const resolvedPreviewsRef = useRef(resolvedPreviews);
  resolvedPreviewsRef.current = resolvedPreviews;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const carouselTouchStartX = useRef<number | null>(null);
  const onUploadingChangeRef = useRef(onUploadingChange);
  onUploadingChangeRef.current = onUploadingChange;

  useEffect(() => {
    onUploadingChangeRef.current?.(uploadingSlot !== null);
  }, [uploadingSlot]);

  useEffect(() => {
    return () => {
      onUploadingChangeRef.current?.(false);
    };
  }, []);

  const markImageFailed = useCallback((url: string) => {
    if (!url) return;
    setFailedImageUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  }, []);

  const clearImageFailed = useCallback((url: string) => {
    if (!url) return;
    setFailedImageUrls((prev) => {
      if (!prev[url]) return prev;
      const copy = { ...prev };
      delete copy[url];
      return copy;
    });
  }, []);

  // Resolve previews for CCCD & every contract slide
  useEffect(() => {
    const refs = Array.from(
      new Set(
        [draft.cccdFrontRef, draft.cccdBackRef, ...draft.contractRefs].filter((r) =>
          Boolean(r && r.trim())
        )
      )
    );
    const missing = refs.filter((ref) => !(ref in resolvedPreviewsRef.current));
    if (missing.length === 0) return;

    let cancelled = false;
    const load = async () => {
      const entries = await Promise.all(
        missing.map(async (ref) => [ref, await getLocalDocImage(ref)] as const)
      );
      if (cancelled) return;
      setResolvedPreviews((prev) => {
        const next = { ...prev };
        for (const [ref, url] of entries) {
          next[ref] = url;
        }
        return next;
      });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [draft.cccdFrontRef, draft.cccdBackRef, draft.contractRefs]);

  // Clamp slide index when slides shrink
  useEffect(() => {
    if (draft.contractRefs.length === 0) {
      if (contractSlideIdx !== 0) setContractSlideIdx(0);
    } else if (contractSlideIdx >= draft.contractRefs.length) {
      setContractSlideIdx(draft.contractRefs.length - 1);
    }
  }, [draft.contractRefs.length, contractSlideIdx]);

  const estimateDraftBytes = useCallback(
    (overrides?: {
      cccdFrontRef?: string;
      cccdBackRef?: string;
      contractRefs?: string[];
      contractRef?: string;
    }) => {
      const cur = draftRef.current;
      const nextContracts = overrides?.contractRefs ?? cur.contractRefs;
      return estimateFirestoreDocBytes({
        id: cur.existingId || 'res_draft_placeholder_id',
        ownerId: cur.ownerId || 'owner_placeholder_id',
        buildingId,
        roomId,
        roomCode,
        memberId,
        tenantName: memberName.trim(),
        cccdNumber: cur.cccdNumber.trim(),
        phone: memberPhone.trim(),
        status: cur.status,
        registeredDate: cur.registeredDate,
        expiryDate: cur.expiryDate,
        cccdFrontRef: overrides?.cccdFrontRef ?? cur.cccdFrontRef,
        cccdBackRef: overrides?.cccdBackRef ?? cur.cccdBackRef,
        contractRef: overrides?.contractRef ?? nextContracts[0] ?? '',
        contractRefs: nextContracts,
        note: cur.note.trim(),
      });
    },
    [buildingId, roomId, roomCode, memberId, memberName, memberPhone]
  );

  const openSingleDoc = async (title: string, refKey: string) => {
    if (!refKey) return;
    const url = await getLocalDocImage(refKey);
    if (!url) {
      showToast('Không tìm thấy tệp ảnh trên thiết bị này. Vui lòng tải lại ảnh.');
      return;
    }
    onOpenLightbox({ title, items: [{ url, label: title }], index: 0 });
  };

  const openContractGallery = async (startIndex = 0) => {
    const refs = draftRef.current.contractRefs;
    if (refs.length === 0) return;
    const title = `Hợp đồng — ${roomCode}${memberName.trim() ? ` · ${memberName.trim()}` : ''}`;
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
    onOpenLightbox({
      title,
      items,
      index: Math.max(0, Math.min(startIndex, items.length - 1)),
    });
  };

  const handleStatusChange = (nextStatus: ResidenceStatus) => {
    if (nextStatus === draft.status) return;
    if (!hasExistingRecord) {
      onChange((prev) => ({ ...prev, status: nextStatus }));
      return;
    }
    const displayName = memberName.trim() || `Phòng ${roomCode}`;
    requestConfirm({
      title: 'Xác nhận đổi trạng thái tạm trú',
      subtitle: `Phòng ${roomCode}`,
      targetName: displayName,
      tone: nextStatus === 'registered' ? 'teal' : 'amber',
      changes: [
        {
          label: 'Trạng thái tạm trú',
          from: RESIDENCE_STATUS_LABELS[draft.status],
          to: RESIDENCE_STATUS_LABELS[nextStatus],
        },
      ],
      description:
        'Trạng thái tạm trú của thành viên sẽ được cập nhật trên biểu mẫu. Hãy bấm "Lưu" ở cuối khung để đồng bộ lên Cloud Firestore.',
      onConfirm: () => {
        onChange((prev) => ({ ...prev, status: nextStatus }));
      },
    });
  };

  const handleCccdUpload = async (slot: 'front' | 'back', file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const baseBytes = estimateDraftBytes(
        slot === 'front' ? { cccdFrontRef: '' } : { cccdBackRef: '' }
      );
      const budget = Math.min(
        LIMITS.URL_MAX,
        Math.max(95_000, RESIDENCE_DOC_SOFT_LIMIT - baseBytes - 20_000)
      );
      const result = await smartCompressImageFile(file, {
        maxLongEdge: 1920,
        quality: 0.84,
        maxDataUrlChars: budget,
      });

      const nextBytes = estimateDraftBytes(
        slot === 'front' ? { cccdFrontRef: result.dataUrl } : { cccdBackRef: result.dataUrl }
      );
      if (nextBytes > RESIDENCE_DOC_SOFT_LIMIT) {
        showToast(
          'Hồ sơ thành viên chạm ngưỡng 1 MB của Firestore. Vui lòng bớt ảnh hoặc dán link Google Drive.'
        );
        return;
      }

      const prevRef =
        slot === 'front' ? draftRef.current.cccdFrontRef : draftRef.current.cccdBackRef;
      if (prevRef.startsWith('idb_')) {
        await deleteLocalFileData(prevRef);
      }

      setResolvedPreviews((prev) => ({ ...prev, [result.dataUrl]: result.dataUrl }));
      clearImageFailed(result.dataUrl);
      onChange((prev) =>
        slot === 'front'
          ? { ...prev, cccdFrontRef: result.dataUrl }
          : { ...prev, cccdBackRef: result.dataUrl }
      );

      showToast(
        result.skipped
          ? `Đã đính kèm ảnh (giữ nguyên bản gốc ${formatFileSize(result.originalSize)})`
          : `Đã nén & đính kèm (${formatFileSize(result.originalSize)} → ${formatFileSize(result.outputSize)})`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xử lý tệp ảnh này');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleDeleteCccd = (slot: 'front' | 'back') => {
    const label = slot === 'front' ? 'CCCD Mặt trước' : 'CCCD Mặt sau';
    const currentRef = slot === 'front' ? draft.cccdFrontRef : draft.cccdBackRef;
    if (!currentRef) return;
    requestDelete({
      title: `Xóa ${label}`,
      subtitle: memberName.trim() || `Phòng ${roomCode}`,
      description: (
        <>
          Ảnh/liên kết <strong>{label}</strong> sẽ bị gỡ khỏi hồ sơ tạm trú khi bạn bấm Lưu.
        </>
      ),
      confirmText: label,
      onConfirm: async () => {
        if (currentRef.startsWith('idb_')) {
          await deleteLocalFileData(currentRef);
        }
        onChange((prev) =>
          slot === 'front' ? { ...prev, cccdFrontRef: '' } : { ...prev, cccdBackRef: '' }
        );
      },
    });
  };

  const handleContractFilesUpload = async (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    if (draftRef.current.contractRefs.length >= MAX_CONTRACT_IMAGES) {
      showToast(`Tối đa ${MAX_CONTRACT_IMAGES} ảnh hợp đồng cho mỗi thành viên.`);
      return;
    }

    setUploadingSlot('contract');
    try {
      const working = [...draftRef.current.contractRefs];
      let addedCount = 0;
      let totalOriginal = 0;
      let totalOutput = 0;
      let allSkipped = true;
      let hitFirestoreCap = false;
      let hitMaxSlides = false;
      let firstError: string | null = null;
      const newPreviews: Record<string, string> = {};

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const slotsLeft = MAX_CONTRACT_IMAGES - working.length;
        if (slotsLeft <= 0) {
          hitMaxSlides = true;
          break;
        }

        const usedBytes = estimateDraftBytes({
          contractRefs: working,
          contractRef: working[0] || '',
        });
        const remainingBytes = RESIDENCE_DOC_SOFT_LIMIT - usedBytes - 16_000;
        if (remainingBytes < 70_000) {
          hitFirestoreCap = true;
          break;
        }

        const filesLeft = Math.max(1, Math.min(files.length - i, slotsLeft));
        const budget = Math.min(
          LIMITS.URL_MAX,
          Math.max(85_000, Math.min(300_000, Math.floor(remainingBytes / filesLeft)))
        );

        try {
          const result = await smartCompressImageFile(file, {
            maxLongEdge: 1920,
            quality: 0.84,
            maxDataUrlChars: budget,
          });

          const candidate = [...working, result.dataUrl];
          const nextBytes = estimateDraftBytes({
            contractRefs: candidate,
            contractRef: candidate[0] || '',
          });
          if (nextBytes > RESIDENCE_DOC_SOFT_LIMIT) {
            hitFirestoreCap = true;
            break;
          }

          working.push(result.dataUrl);
          newPreviews[result.dataUrl] = result.dataUrl;
          addedCount += 1;
          totalOriginal += result.originalSize;
          totalOutput += result.outputSize;
          allSkipped = allSkipped && result.skipped;
        } catch (err) {
          if (!firstError) {
            firstError = err instanceof Error ? err.message : `Không thể đọc ảnh "${file.name}".`;
          }
        }
      }

      if (addedCount > 0) {
        setResolvedPreviews((prev) => ({ ...prev, ...newPreviews }));
        onChange((prev) => ({ ...prev, contractRefs: working }));
        setContractSlideIdx(working.length - 1);

        const sizeNote = allSkipped
          ? `giữ nguyên bản gốc ${formatFileSize(totalOriginal)}`
          : `${formatFileSize(totalOriginal)} → ${formatFileSize(totalOutput)}`;
        if (hitFirestoreCap) {
          showToast(
            `Đã thêm ${addedCount} ảnh (${sizeNote}). Chạm ngưỡng 1 MB Firestore, các trang còn lại hãy dán link Google Drive.`
          );
        } else if (hitMaxSlides) {
          showToast(
            `Đã thêm ${addedCount} ảnh (${sizeNote}). Đã đạt tối đa ${MAX_CONTRACT_IMAGES} ảnh.`
          );
        } else if (firstError) {
          showToast(`Đã thêm ${addedCount} ảnh (${sizeNote}). Một số tệp lỗi: ${firstError}`);
        } else {
          showToast(`Đã thêm ${addedCount} ảnh hợp đồng (${sizeNote}).`);
        }
      } else if (hitFirestoreCap) {
        showToast(
          'Hồ sơ đã đạt ngưỡng 1 MB của Firestore. Vui lòng xóa bớt ảnh hoặc dán link Google Drive.'
        );
      } else if (firstError) {
        showToast(firstError);
      }
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleAddContractLink = () => {
    const clean = contractLinkInput.trim();
    if (!clean) return;
    if (!isExternalHttpUrl(clean)) {
      showToast('Link hợp đồng cần bắt đầu bằng http:// hoặc https://');
      return;
    }
    if (draft.contractRefs.length >= MAX_CONTRACT_IMAGES) {
      showToast(`Tối đa ${MAX_CONTRACT_IMAGES} mục hợp đồng cho mỗi thành viên.`);
      return;
    }
    if (draft.contractRefs.includes(clean)) {
      showToast('Liên kết này đã có trong danh sách hợp đồng.');
      return;
    }
    const next = [...draft.contractRefs, clean];
    setResolvedPreviews((prev) => ({ ...prev, [clean]: clean }));
    onChange((prev) => ({ ...prev, contractRefs: [...prev.contractRefs, clean] }));
    setContractSlideIdx(next.length - 1);
    setContractLinkInput('');
  };

  const handleDeleteContractSlide = (idx: number) => {
    const targetRef = draft.contractRefs[idx];
    if (!targetRef) return;
    const label = `Hợp đồng ${idx + 1}`;
    requestDelete({
      title: `Xóa ảnh ${label.toLowerCase()}`,
      subtitle: memberName.trim() || `Phòng ${roomCode}`,
      description: (
        <>
          <strong>{label}</strong> sẽ bị xóa khỏi bộ ảnh hợp đồng khi bạn bấm Lưu.
        </>
      ),
      confirmText: label,
      onConfirm: async () => {
        if (targetRef.startsWith('idb_')) {
          await deleteLocalFileData(targetRef);
        }
        onChange((prev) => {
          const next = prev.contractRefs.filter((_, i) => i !== idx);
          setContractSlideIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
          return { ...prev, contractRefs: next };
        });
      },
    });
  };

  const resolvePreviewUrl = (ref: string): string | null => {
    if (!ref) return null;
    if (ref in resolvedPreviews) return resolvedPreviews[ref];
    if (ref.startsWith('data:') || isExternalHttpUrl(ref)) return ref;
    return null;
  };

  const safeContractIdx =
    draft.contractRefs.length > 0
      ? Math.max(0, Math.min(contractSlideIdx, draft.contractRefs.length - 1))
      : 0;
  const activeContractRef = draft.contractRefs[safeContractIdx] || '';
  const activeContractUrl = resolvePreviewUrl(activeContractRef);

  const renderCccdSlot = (slot: 'front' | 'back') => {
    const label = slot === 'front' ? 'CCCD Mặt trước' : 'CCCD Mặt sau';
    const ref = slot === 'front' ? draft.cccdFrontRef : draft.cccdBackRef;
    const previewUrl = resolvePreviewUrl(ref);
    const isBusy = uploadingSlot === slot;
    const docTitle = `${label}${memberName.trim() ? ` — ${memberName.trim()}` : ''}`;

    return (
      <div className="p-2 rounded-xl border border-[#D9EFF1] bg-white space-y-1.5 min-w-0 max-w-full overflow-hidden">
        <div className="flex items-center justify-between gap-1 min-w-0">
          <span className="text-[11px] font-semibold text-slate-700 truncate">{label}</span>
          {canEdit && ref && (
            <button
              type="button"
              onClick={() => handleDeleteCccd(slot)}
              aria-label={`Xóa ${label}`}
              title={`Xóa ${label}`}
              className="w-6 h-6 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="h-20 sm:h-24 w-full rounded-lg overflow-hidden border border-slate-200/80 bg-[#F4FAFB] flex items-center justify-center relative">
          {ref && isExternalHttpUrl(ref) ? (
            <button
              type="button"
              onClick={() => void openSingleDoc(docTitle, ref)}
              className="w-full h-full px-2 flex flex-col items-center justify-center gap-1 text-[#0B8A93] hover:bg-[#E6F7F8]/60 transition-colors"
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-semibold truncate max-w-full">Mở link CCCD</span>
            </button>
          ) : previewUrl && !failedImageUrls[previewUrl] ? (
            <img
              src={previewUrl}
              alt={docTitle}
              referrerPolicy="no-referrer"
              onError={() => markImageFailed(previewUrl)}
              onClick={() => void openSingleDoc(docTitle, ref)}
              className="w-full h-full object-cover cursor-zoom-in"
            />
          ) : ref ? (
            <div className="flex flex-col items-center justify-center gap-0.5 text-slate-400 text-[10px] px-1 text-center">
              <ImageOff className="w-4 h-4" />
              <span>{ref in resolvedPreviews ? 'Lỗi ảnh' : 'Đang tải...'}</span>
            </div>
          ) : canEdit ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-400 px-1 text-center">
              <Camera className="w-4 h-4 text-[#0FA9B3]/70" />
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 truncate max-w-full">
                {isBusy ? 'Đang nén ảnh...' : 'Chưa có ảnh'}
              </span>
            </div>
          ) : (
            <span className="text-[10px] text-slate-400">Chưa có ảnh</span>
          )}
        </div>

        {canEdit && (
          <div className="space-y-1.5 min-w-0">
            <div className="flex gap-1.5 min-w-0">
              <label
                aria-label={`${ref ? 'Chụp lại' : 'Chụp ảnh'} ${label}`}
                title={`${ref ? 'Chụp lại' : 'Chụp ảnh'} bằng camera`}
                className={`flex-1 min-w-0 min-h-[30px] px-1 sm:px-2 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-[10px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-0.5 sm:gap-1 whitespace-nowrap overflow-hidden cursor-pointer transition-colors ${
                  uploadingSlot !== null ? 'opacity-55 pointer-events-none' : ''
                }`}
              >
                <Camera className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="truncate">
                  {isBusy ? 'Đang nén...' : ref ? 'Chụp lại' : 'Chụp ảnh'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploadingSlot !== null}
                  className="sr-only"
                  onChange={(e) => {
                    void handleCccdUpload(slot, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>

              <label
                aria-label={`${ref ? 'Tải lại' : 'Tải ảnh'} ${label}`}
                title={`${ref ? 'Tải lại' : 'Tải ảnh'} từ thiết bị`}
                className={`flex-1 min-w-0 min-h-[30px] px-1 sm:px-2 rounded-lg border border-[#B2E5E8] bg-[#F4FAFB] hover:bg-[#E6F7F8] text-[#0B8A93] text-[10px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-0.5 sm:gap-1 whitespace-nowrap overflow-hidden cursor-pointer transition-colors ${
                  uploadingSlot !== null ? 'opacity-55 pointer-events-none' : ''
                }`}
              >
                <Upload className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="truncate">
                  {isBusy ? '...' : ref ? 'Tải lại' : 'Tải ảnh'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingSlot !== null}
                  className="sr-only"
                  onChange={(e) => {
                    void handleCccdUpload(slot, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <input
              type="url"
              value={isEditableUrlRef(ref) ? ref : ''}
              onChange={(e) => {
                const val = e.target.value;
                onChange((prev) =>
                  slot === 'front' ? { ...prev, cccdFrontRef: val } : { ...prev, cccdBackRef: val }
                );
              }}
              placeholder="Hoặc link Drive..."
              aria-label={`Link Google Drive ${label}`}
              className="w-full min-w-0 max-w-full min-h-[30px] px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white text-[10px] sm:text-[11px] focus:outline-none focus:border-[#0FA9B3]"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pt-2.5 border-t border-[#D9EFF1] space-y-2.5 min-w-0 max-w-full">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] sm:text-xs font-bold text-[#0F292E] truncate">
          Tạm trú & Giấy tờ
        </span>
        <span
          className={`text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${STATUS_TEXT_CLASS[draft.status]}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_CLASS[draft.status]}`} />
          {RESIDENCE_STATUS_LABELS[draft.status]}
        </span>
      </div>

      {/* Paired 2-column residence fields on both mobile & desktop */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Số CCCD/CMND
          </label>
          <input
            type="text"
            inputMode="numeric"
            disabled={!canEdit}
            value={draft.cccdNumber}
            onChange={(e) => {
              const val = e.target.value;
              onChange((prev) => ({ ...prev, cccdNumber: val }));
            }}
            placeholder="0790xxxxxxxx"
            className="w-full min-w-0 max-w-full min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Trạng thái tạm trú
          </label>
          <select
            disabled={!canEdit}
            value={draft.status}
            onChange={(e) => handleStatusChange(e.target.value as ResidenceStatus)}
            className="w-full min-w-0 max-w-full min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm truncate focus:outline-none focus:border-[#0FA9B3]"
          >
            <option value="unregistered">{RESIDENCE_STATUS_LABELS.unregistered}</option>
            <option value="registered">{RESIDENCE_STATUS_LABELS.registered}</option>
            <option value="expiring">{RESIDENCE_STATUS_LABELS.expiring}</option>
          </select>
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Ngày đăng ký
          </label>
          <input
            type="date"
            lang="vi"
            disabled={!canEdit}
            value={draft.registeredDate}
            onChange={(e) => {
              const val = e.target.value;
              onChange((prev) => ({ ...prev, registeredDate: val }));
            }}
            className="w-full min-w-0 max-w-full min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Ngày hết hạn tạm trú
          </label>
          <input
            type="date"
            lang="vi"
            disabled={!canEdit}
            value={draft.expiryDate}
            onChange={(e) => {
              const val = e.target.value;
              onChange((prev) => ({ ...prev, expiryDate: val }));
            }}
            className="w-full min-w-0 max-w-full min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>
      </div>

      {/* Compact side-by-side CCCD cards */}
      <div className="grid grid-cols-2 gap-2.5">
        {renderCccdSlot('front')}
        {renderCccdSlot('back')}
      </div>

      {/* Multi-file Contract Photo Carousel */}
      <div className="space-y-1.5 min-w-0 max-w-full">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-700 truncate">
              Ảnh hợp đồng
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
              {draft.contractRefs.length > 0
                ? `${safeContractIdx + 1}/${draft.contractRefs.length}`
                : 'Chưa có'}
            </span>
          </div>
          {canEdit && (
            <label
              className={`min-h-[32px] px-2.5 py-1 rounded-lg border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                uploadingSlot !== null || draft.contractRefs.length >= MAX_CONTRACT_IMAGES
                  ? 'opacity-50 pointer-events-none'
                  : ''
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{uploadingSlot === 'contract' ? 'Đang nén...' : 'Thêm ảnh'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={
                  uploadingSlot !== null || draft.contractRefs.length >= MAX_CONTRACT_IMAGES
                }
                className="sr-only"
                onChange={(e) => {
                  void handleContractFilesUpload(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>

        {draft.contractRefs.length > 0 ? (
          <div className="space-y-1.5 min-w-0">
            <div
              className="relative h-44 sm:h-52 w-full rounded-xl overflow-hidden border border-[#D9EFF1] bg-white"
              onTouchStart={(e) => {
                carouselTouchStartX.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (carouselTouchStartX.current === null || draft.contractRefs.length <= 1) return;
                const endX = e.changedTouches[0]?.clientX ?? carouselTouchStartX.current;
                const delta = endX - carouselTouchStartX.current;
                carouselTouchStartX.current = null;
                if (Math.abs(delta) < 40) return;
                setContractSlideIdx((prev) =>
                  delta > 0
                    ? (prev - 1 + draft.contractRefs.length) % draft.contractRefs.length
                    : (prev + 1) % draft.contractRefs.length
                );
              }}
            >
              {activeContractRef && isExternalHttpUrl(activeContractRef) ? (
                <button
                  type="button"
                  onClick={() => void openContractGallery(safeContractIdx)}
                  className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center text-[#0B8A93] hover:bg-[#F4FAFB] transition-colors"
                >
                  <Link2 className="w-6 h-6" />
                  <span className="text-xs font-semibold">Mở liên kết hợp đồng</span>
                  <span className="text-[10px] text-slate-500 break-all line-clamp-2 max-w-full">
                    {activeContractRef}
                  </span>
                </button>
              ) : activeContractUrl && !failedImageUrls[activeContractUrl] ? (
                <img
                  src={activeContractUrl}
                  alt={`Hợp đồng trang ${safeContractIdx + 1}`}
                  referrerPolicy="no-referrer"
                  onError={() => markImageFailed(activeContractUrl)}
                  onClick={() => void openContractGallery(safeContractIdx)}
                  className="w-full h-full object-contain bg-white cursor-zoom-in"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-400 text-xs">
                  <ImageOff className="w-5 h-5" />
                  <span>
                    {activeContractRef in resolvedPreviews
                      ? 'Không tải được ảnh'
                      : 'Đang tải ảnh...'}
                  </span>
                </div>
              )}

              <div className="absolute top-2 right-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void openContractGallery(safeContractIdx)}
                  aria-label="Phóng to ảnh hợp đồng"
                  title="Xem phóng to"
                  className="min-h-[32px] min-w-[32px] rounded-lg bg-[#0F292E]/70 hover:bg-[#0F292E]/90 text-white flex items-center justify-center transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleDeleteContractSlide(safeContractIdx)}
                    aria-label={`Xóa ảnh hợp đồng ${safeContractIdx + 1}`}
                    title="Xóa ảnh này"
                    className="min-h-[32px] min-w-[32px] rounded-lg bg-rose-600/85 hover:bg-rose-700 text-white flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {draft.contractRefs.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setContractSlideIdx(
                        (prev) =>
                          (prev - 1 + draft.contractRefs.length) % draft.contractRefs.length
                      )
                    }
                    aria-label="Ảnh hợp đồng trước"
                    className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] rounded-full bg-[#0F292E]/65 hover:bg-[#0F292E]/85 text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setContractSlideIdx((prev) => (prev + 1) % draft.contractRefs.length)
                    }
                    aria-label="Ảnh hợp đồng tiếp theo"
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] rounded-full bg-[#0F292E]/65 hover:bg-[#0F292E]/85 text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#0F292E]/70 text-white text-[11px] font-semibold tabular-nums pointer-events-none">
                    {safeContractIdx + 1} / {draft.contractRefs.length}
                  </div>
                </>
              )}
            </div>

            {draft.contractRefs.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
                {draft.contractRefs.map((ref, idx) => {
                  const thumbUrl = resolvePreviewUrl(ref);
                  const isActive = idx === safeContractIdx;
                  return (
                    <button
                      key={`${idx}_${ref.slice(0, 24)}`}
                      type="button"
                      onClick={() => setContractSlideIdx(idx)}
                      aria-label={`Chọn trang hợp đồng ${idx + 1}`}
                      className={`relative w-11 h-11 shrink-0 rounded-lg overflow-hidden border-2 bg-white transition-colors ${
                        isActive
                          ? 'border-[#0FA9B3]'
                          : 'border-[#D9EFF1] opacity-75 hover:opacity-100'
                      }`}
                    >
                      {thumbUrl && isExternalHttpUrl(thumbUrl) ? (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[#0FA9B3] bg-[#F4FAFB]">
                          <Link2 className="w-3 h-3" />
                          <span className="text-[9px] font-semibold tabular-nums">{idx + 1}</span>
                        </div>
                      ) : thumbUrl && !failedImageUrls[thumbUrl] ? (
                        <img
                          src={thumbUrl}
                          alt={`Trang ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          onError={() => markImageFailed(thumbUrl)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-semibold text-slate-400 tabular-nums">
                          {idx + 1}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : canEdit ? (
          <label
            className={`h-20 w-full rounded-xl border border-dashed border-[#B2E5E8] bg-white/80 hover:bg-[#E6F7F8]/50 flex flex-col items-center justify-center gap-0.5 px-3 text-center cursor-pointer transition-colors ${
              uploadingSlot !== null ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <Upload className="w-4 h-4 text-[#0FA9B3]" />
            <span className="text-[11px] sm:text-xs font-semibold text-[#0F292E]">
              {uploadingSlot === 'contract'
                ? 'Đang nén ảnh hợp đồng...'
                : 'Chọn 1 hoặc nhiều ảnh hợp đồng'}
            </span>
            <span className="text-[10px] text-slate-500">
              Tối đa {MAX_CONTRACT_IMAGES} ảnh · 200 MB/ảnh
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploadingSlot !== null}
              className="sr-only"
              onChange={(e) => {
                void handleContractFilesUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        ) : (
          <div className="h-14 w-full rounded-xl border border-dashed border-slate-200 bg-white/60 flex items-center justify-center text-xs text-slate-400">
            Chưa có ảnh hợp đồng
          </div>
        )}

        {canEdit && (
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <input
                type="url"
                value={contractLinkInput}
                onChange={(e) => setContractLinkInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddContractLink();
                  }
                }}
                placeholder="Hoặc dán link Google Drive hợp đồng (https://...)"
                className="flex-1 min-w-0 max-w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-[11px] sm:text-xs focus:outline-none focus:border-[#0FA9B3]"
              />
              <button
                type="button"
                onClick={handleAddContractLink}
                disabled={
                  !contractLinkInput.trim() || draft.contractRefs.length >= MAX_CONTRACT_IMAGES
                }
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#E6F7F8] disabled:opacity-50 text-[#0B8A93] text-[11px] font-semibold whitespace-nowrap shrink-0"
              >
                + Link
              </button>
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-500">
              Nhận ảnh tối đa 200 MB · Tự nén WebP/JPEG giữ nét chữ (≤ 1920px).
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
