import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckSquare,
  Columns3,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  ARCHIVE_CATEGORY_LABELS,
  ArchiveDocument,
  ArchiveDocumentCategory,
  ArchiveDocumentMediaKind,
  createSafeId,
  getEffectiveBuildingDistrict,
  getResidenceContractRefs,
  isAdminOrSuperAdmin,
} from '../types';
import { DistrictFilterBar } from '../components/DistrictFilterBar';
import { ConfirmDeleteModal, useConfirmDelete } from '../components/ConfirmDeleteModal';
import {
  extractDataUrlMime,
  formatFileSize,
  getLocalDocImage,
  readArchiveUploadFile,
  triggerBrowserDownload,
} from '../lib/documentStorage';
import {
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';
import { formatDateDDMMYY } from '../lib/dateFormat';
import { ViewModeIconToggle } from '../components/ViewModeIconToggle';
import { BulkDeleteConfirmModal } from '../components/BulkDeleteConfirmModal';
import {
  BulkSelectionBar,
  ItemCheckbox,
} from '../components/BulkSelectionBar';
import { ExcelColumnDef, exportToExcelXlsx } from '../lib/excelExport';

type ArchiveViewMode = 'tiles' | 'grid';
type ArchiveColKey =
  | 'category'
  | 'location'
  | 'tenant'
  | 'size'
  | 'createdAt'
  | 'note'
  | 'actions';

interface ArchiveColDef {
  key: ArchiveColKey;
  label: string;
  colClass: string;
  headerAlignClass: string;
  widthPx: number;
}

const ARCHIVE_TABLE_COLUMNS: ArchiveColDef[] = [
  { key: 'category', label: 'Loại', colClass: 'w-[122px]', headerAlignClass: 'text-left', widthPx: 122 },
  { key: 'location', label: 'Tòa / Phòng', colClass: 'w-[132px]', headerAlignClass: 'text-left', widthPx: 132 },
  { key: 'tenant', label: 'Khách thuê', colClass: 'w-[126px]', headerAlignClass: 'text-left', widthPx: 126 },
  { key: 'size', label: 'Dung lượng', colClass: 'w-[92px]', headerAlignClass: 'text-center', widthPx: 92 },
  { key: 'createdAt', label: 'Ngày', colClass: 'w-[88px]', headerAlignClass: 'text-center', widthPx: 88 },
  { key: 'note', label: 'Mô tả', colClass: 'w-[164px]', headerAlignClass: 'text-left', widthPx: 164 },
  { key: 'actions', label: 'Thao tác', colClass: 'w-[144px]', headerAlignClass: 'text-center', widthPx: 144 },
];

const ALL_ARCHIVE_COL_KEYS: ArchiveColKey[] = ARCHIVE_TABLE_COLUMNS.map((c) => c.key);
const COMPACT_ARCHIVE_COL_KEYS: ArchiveColKey[] = ['category', 'location', 'actions'];

function readStoredArchiveViewMode(key: string): ArchiveViewMode {
  try {
    return window.localStorage.getItem(key) === 'grid' ? 'grid' : 'tiles';
  } catch {
    return 'tiles';
  }
}

function readStoredArchiveCols(key: string): ArchiveColKey[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [...ALL_ARCHIVE_COL_KEYS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...ALL_ARCHIVE_COL_KEYS];
    const valid = parsed.filter((k): k is ArchiveColKey =>
      ALL_ARCHIVE_COL_KEYS.includes(k as ArchiveColKey)
    );
    return valid.length > 0 ? ALL_ARCHIVE_COL_KEYS.filter((k) => valid.includes(k)) : [...ALL_ARCHIVE_COL_KEYS];
  } catch {
    return [...ALL_ARCHIVE_COL_KEYS];
  }
}

function resolveArchiveTableMinWidthClass(totalWidthPx: number): string {
  if (totalWidthPx <= 480) return 'min-w-[440px]';
  if (totalWidthPx <= 620) return 'min-w-[580px]';
  if (totalWidthPx <= 760) return 'min-w-[720px]';
  if (totalWidthPx <= 900) return 'min-w-[860px]';
  if (totalWidthPx <= 1040) return 'min-w-[980px]';
  return 'min-w-[1080px]';
}

interface DisplayArchiveItem {
  id: string;
  sourceType: 'archive' | 'building_lease' | 'residence';
  sourceLabel: string;
  buildingId: string;
  buildingName: string;
  district: string;
  roomId: string;
  roomCode: string;
  tenantName: string;
  category: ArchiveDocumentCategory;
  fileName: string;
  mimeType: string;
  mediaKind: ArchiveDocumentMediaKind;
  sizeLabel: string;
  inlineDataUrl?: string;
  localFileKey?: string;
  externalUrl?: string;
  legacyRef?: string;
  note: string;
  uploadedBy: string;
  createdAt: string;
  canDelete: boolean;
}

const CATEGORY_FILTER_OPTIONS: { id: 'all' | ArchiveDocumentCategory; label: string }[] = [
  { id: 'all', label: 'Tất cả loại' },
  { id: 'contract', label: 'Hợp đồng' },
  { id: 'cccd', label: 'CCCD' },
  { id: 'media', label: 'Hình ảnh / Video' },
  { id: 'building_doc', label: 'Giấy tờ tòa nhà' },
  { id: 'other', label: 'Khác' },
];

function detectMediaKindFromMimeOrName(mime: string, name: string): ArchiveDocumentMediaKind {
  const m = (mime || '').toLowerCase();
  const n = (name || '').toLowerCase();
  if (m.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(n)) {
    return 'video';
  }
  if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp|heic)$/i.test(n)) {
    return 'image';
  }
  return 'document';
}

function getCategoryBadgeClass(cat: ArchiveDocumentCategory): string {
  switch (cat) {
    case 'contract':
      return 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]';
    case 'cccd':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'media':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'building_doc':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function renderItemTypeIcon(item: DisplayArchiveItem) {
  if (item.mediaKind === 'video') {
    return <Film className="w-5 h-5 text-sky-600" />;
  }
  if (item.mediaKind === 'image') {
    return <ImageIcon className="w-5 h-5 text-[#0FA9B3]" />;
  }
  const lower = item.fileName.toLowerCase();
  if (/\.(xlsx|xls|csv)$/i.test(lower)) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-600" />;
  }
  if (item.category === 'cccd') {
    return <FileCheck2 className="w-5 h-5 text-[#F59E0B]" />;
  }
  return <FileText className="w-5 h-5 text-[#0B8A93]" />;
}

function ensureSafeDownloadFileName(rawName: string, mimeType: string, fallbackExt = ''): string {
  const base = (rawName || 'ho-so-zinhome').trim();
  if (/\.[a-z0-9]{2,5}$/i.test(base)) return base;
  if (mimeType === 'application/pdf') return `${base}.pdf`;
  if (mimeType === 'image/svg+xml') return `${base}.svg`;
  if (mimeType.startsWith('image/png')) return `${base}.png`;
  if (mimeType.startsWith('image/')) return `${base}.jpg`;
  if (mimeType.startsWith('video/')) return `${base}.mp4`;
  return fallbackExt ? `${base}.${fallbackExt}` : base;
}

export function DocumentArchivePage() {
  const {
    buildings,
    rooms,
    residences,
    documents,
    activeAccount,
    activePermissions,
    saveArchiveDocumentsBatch,
    saveArchiveDocument,
    deleteArchiveDocument,
    deleteArchiveDocumentsBatch,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const isAdmin = isAdminOrSuperAdmin(activeAccount);
  const canUpload =
    isAdmin ||
    Boolean(activePermissions.documents?.create) ||
    activePermissions.residence.create ||
    activePermissions.buildings.edit;
  const canDelete =
    isAdmin ||
    Boolean(activePermissions.documents?.delete) ||
    activePermissions.buildings.delete;

  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    () => loadPersistedNavState().docDistrict || 'all'
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    () => loadPersistedNavState().docBuilding || 'all'
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    () => loadPersistedNavState().docRoom || 'all'
  );
  const [selectedCategory, setSelectedCategory] = useState<'all' | ArchiveDocumentCategory>(
    () => (loadPersistedNavState().docCat as 'all' | ArchiveDocumentCategory) || 'all'
  );
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    updatePersistedNavState({
      docDistrict: selectedDistrict,
      docBuilding: selectedBuildingId,
      docRoom: selectedRoomId,
      docCat: selectedCategory,
    });
  }, [selectedDistrict, selectedBuildingId, selectedRoomId, selectedCategory]);

  const safeAccountStorageKey = useMemo(
    () => (activeAccount.id || activeAccount.username || 'default').replace(/[^a-zA-Z0-9_-]/g, '_'),
    [activeAccount.id, activeAccount.username]
  );
  const viewModeStorageKey = `zinhome_archive_view_${safeAccountStorageKey}`;
  const colsStorageKey = `zinhome_archive_cols_${safeAccountStorageKey}`;

  const [viewMode, setViewMode] = useState<ArchiveViewMode>(() =>
    readStoredArchiveViewMode(viewModeStorageKey)
  );
  const [visibleCols, setVisibleCols] = useState<ArchiveColKey[]>(() =>
    readStoredArchiveCols(colsStorageKey)
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setViewMode(readStoredArchiveViewMode(viewModeStorageKey));
    setVisibleCols(readStoredArchiveCols(colsStorageKey));
    setShowColPicker(false);
  }, [viewModeStorageKey, colsStorageKey]);

  useEffect(() => {
    if (!showColPicker) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (colPickerRef.current?.contains(e.target as Node)) return;
      setShowColPicker(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColPicker(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColPicker]);

  const handleChangeViewMode = (next: ArchiveViewMode) => {
    setViewMode(next);
    if (next !== 'grid') setShowColPicker(false);
    try {
      window.localStorage.setItem(viewModeStorageKey, next);
    } catch {
      // Ignore storage quota errors
    }
  };

  const applyVisibleCols = (next: ArchiveColKey[]) => {
    const normalized = ALL_ARCHIVE_COL_KEYS.filter((k) => next.includes(k));
    const safeNext = normalized.length > 0 ? normalized : [...COMPACT_ARCHIVE_COL_KEYS];
    setVisibleCols(safeNext);
    try {
      window.localStorage.setItem(colsStorageKey, JSON.stringify(safeNext));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleCol = (key: ArchiveColKey) => {
    setVisibleCols((prev) => {
      const exists = prev.includes(key);
      if (exists && prev.length <= 1) return prev;
      const next = exists
        ? prev.filter((k) => k !== key)
        : ALL_ARCHIVE_COL_KEYS.filter((k) => k === key || prev.includes(k));
      try {
        window.localStorage.setItem(colsStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const visibleColsSet = useMemo(() => new Set(visibleCols), [visibleCols]);
  const isAllColsVisible = visibleCols.length === ALL_ARCHIVE_COL_KEYS.length;
  const isCompactPresetActive =
    visibleCols.length === COMPACT_ARCHIVE_COL_KEYS.length &&
    COMPACT_ARCHIVE_COL_KEYS.every((k) => visibleColsSet.has(k));

  const tableMinWidthClass = useMemo(() => {
    const colsWidth = ARCHIVE_TABLE_COLUMNS.filter((c) => visibleColsSet.has(c.key)).reduce(
      (sum, c) => sum + c.widthPx,
      0
    );
    return resolveArchiveTableMinWidthClass(colsWidth + 206);
  }, [visibleColsSet]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadingBulk, setDownloadingBulk] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<DisplayArchiveItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Upload modal states
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [upBuildingId, setUpBuildingId] = useState<string>(buildings[0]?.id || '');
  const [upRoomId, setUpRoomId] = useState<string>('');
  const [upCategory, setUpCategory] = useState<ArchiveDocumentCategory>('contract');
  const [upTenantName, setUpTenantName] = useState('');
  const [upNote, setUpNote] = useState('');
  const [upExternalUrl, setUpExternalUrl] = useState('');
  const [upExternalName, setUpExternalName] = useState('');
  const [upFiles, setUpFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<DisplayArchiveItem | null>(null);

  const buildingMap = useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const buildingsInDistrict = useMemo(() => {
    if (selectedDistrict === 'all') return buildings;
    if (selectedDistrict === '__unassigned__') {
      return buildings.filter((b) => !getEffectiveBuildingDistrict(b));
    }
    return buildings.filter((b) => getEffectiveBuildingDistrict(b) === selectedDistrict);
  }, [buildings, selectedDistrict]);

  const roomsInSelectedBuilding = useMemo(() => {
    const base =
      selectedBuildingId !== 'all'
        ? rooms.filter((r) => r.buildingId === selectedBuildingId)
        : selectedDistrict !== 'all'
          ? rooms.filter((r) => buildingsInDistrict.some((b) => b.id === r.buildingId))
          : rooms;
    return [...base].sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
  }, [rooms, selectedBuildingId, selectedDistrict, buildingsInDistrict]);

  // Combine uploaded ArchiveDocument items + synced Building leaseFiles + synced Residence CCCD/Contract files
  const allArchiveItems = useMemo<DisplayArchiveItem[]>(() => {
    const items: DisplayArchiveItem[] = [];

    // 1. Uploaded ArchiveDocument records from Firestore
    documents.forEach((docItem: ArchiveDocument) => {
      const bld = buildingMap.get(docItem.buildingId);
      const rm = docItem.roomId ? roomMap.get(docItem.roomId) : undefined;
      items.push({
        id: docItem.id,
        sourceType: 'archive',
        sourceLabel: 'Kho lưu trữ',
        buildingId: docItem.buildingId,
        buildingName: bld?.name.replace('Zin Home — ', '') || 'Chưa gắn tòa nhà',
        district: bld ? getEffectiveBuildingDistrict(bld) : '',
        roomId: docItem.roomId || '',
        roomCode: docItem.roomCode || rm?.code || '',
        tenantName: docItem.tenantName || rm?.tenantName || '',
        category: docItem.category,
        fileName: docItem.fileName,
        mimeType: docItem.mimeType,
        mediaKind: docItem.mediaKind,
        sizeLabel: docItem.fileSize ? formatFileSize(docItem.fileSize) : docItem.externalUrl ? 'Link Cloud' : 'Tệp đính kèm',
        inlineDataUrl: docItem.inlineDataUrl,
        localFileKey: docItem.localFileKey,
        externalUrl: docItem.externalUrl,
        note: docItem.note || '',
        uploadedBy: docItem.uploadedBy || 'Quản trị viên',
        createdAt: docItem.createdAt || '',
        canDelete: canDelete,
      });
    });

    // 2. Existing Building master lease files
    buildings.forEach((b) => {
      const bShort = b.name.replace('Zin Home — ', '');
      const dist = getEffectiveBuildingDistrict(b);
      (b.leaseFiles || []).forEach((lf) => {
        const kind = detectMediaKindFromMimeOrName(lf.mimeType, lf.name);
        items.push({
          id: `bld_lease_${b.id}_${lf.id}`,
          sourceType: 'building_lease',
          sourceLabel: 'Hồ sơ Tòa nhà',
          buildingId: b.id,
          buildingName: bShort,
          district: dist,
          roomId: '',
          roomCode: 'Nguyên căn',
          tenantName: b.landlordName || 'Chủ nhà',
          category: 'contract',
          fileName: lf.name,
          mimeType: lf.mimeType || 'application/octet-stream',
          mediaKind: kind,
          sizeLabel: lf.sizeLabel || 'Đính kèm',
          legacyRef: lf.fileRef,
          note: `Hợp đồng thuê nguyên căn ${bShort}`,
          uploadedBy: 'Hệ thống',
          createdAt: lf.uploadedAt || '',
          canDelete: false,
        });
      });
    });

    // 3. Existing Residence CCCD & Contract files
    residences.forEach((res) => {
      const bld = buildingMap.get(res.buildingId);
      const bShort = bld?.name.replace('Zin Home — ', '') || 'Zin Home';
      const dist = bld ? getEffectiveBuildingDistrict(bld) : '';
      const baseCreated = res.registeredDate || res.completedAt || '';

      const resolveRefMime = (ref: string) =>
        ref.startsWith('sample:') ? 'image/svg+xml' : extractDataUrlMime(ref, 'image/jpeg');

      if (res.cccdFrontRef) {
        const mimeType = resolveRefMime(res.cccdFrontRef);
        items.push({
          id: `res_cccd_front_${res.id}`,
          sourceType: 'residence',
          sourceLabel: 'Tạm trú & CCCD',
          buildingId: res.buildingId,
          buildingName: bShort,
          district: dist,
          roomId: res.roomId,
          roomCode: res.roomCode,
          tenantName: res.tenantName,
          category: 'cccd',
          fileName: ensureSafeDownloadFileName(
            `CCCD_MatTruoc_${res.roomCode}_${res.tenantName}`,
            mimeType
          ),
          mimeType,
          mediaKind: 'image',
          sizeLabel: res.cccdFrontRef.startsWith('sample:') ? 'Bản mẫu' : 'Ảnh CCCD',
          legacyRef: res.cccdFrontRef,
          note: res.cccdNumber ? `Số CCCD: ${res.cccdNumber}` : 'Ảnh CCCD mặt trước',
          uploadedBy: 'Tạm trú',
          createdAt: baseCreated,
          canDelete: false,
        });
      }
      if (res.cccdBackRef) {
        const mimeType = resolveRefMime(res.cccdBackRef);
        items.push({
          id: `res_cccd_back_${res.id}`,
          sourceType: 'residence',
          sourceLabel: 'Tạm trú & CCCD',
          buildingId: res.buildingId,
          buildingName: bShort,
          district: dist,
          roomId: res.roomId,
          roomCode: res.roomCode,
          tenantName: res.tenantName,
          category: 'cccd',
          fileName: ensureSafeDownloadFileName(
            `CCCD_MatSau_${res.roomCode}_${res.tenantName}`,
            mimeType
          ),
          mimeType,
          mediaKind: 'image',
          sizeLabel: res.cccdBackRef.startsWith('sample:') ? 'Bản mẫu' : 'Ảnh CCCD',
          legacyRef: res.cccdBackRef,
          note: res.cccdNumber ? `Số CCCD: ${res.cccdNumber}` : 'Ảnh CCCD mặt sau',
          uploadedBy: 'Tạm trú',
          createdAt: baseCreated,
          canDelete: false,
        });
      }
      const contractList = getResidenceContractRefs(res);
      contractList.forEach((contractRef, idx) => {
        const mimeType = resolveRefMime(contractRef);
        const pageSuffix = contractList.length > 1 ? `_Trang${idx + 1}` : '';
        items.push({
          id: idx === 0 ? `res_contract_${res.id}` : `res_contract_${res.id}_${idx}`,
          sourceType: 'residence',
          sourceLabel: 'Tạm trú & CCCD',
          buildingId: res.buildingId,
          buildingName: bShort,
          district: dist,
          roomId: res.roomId,
          roomCode: res.roomCode,
          tenantName: res.tenantName,
          category: 'contract',
          fileName: ensureSafeDownloadFileName(
            `HopDong_${res.roomCode}_${res.tenantName}${pageSuffix}`,
            mimeType
          ),
          mimeType,
          mediaKind: 'image',
          sizeLabel: contractRef.startsWith('sample:')
            ? 'Bản mẫu'
            : contractList.length > 1
              ? `Trang ${idx + 1}/${contractList.length}`
              : 'Ảnh hợp đồng',
          legacyRef: contractRef,
          note:
            contractList.length > 1
              ? `Hợp đồng thuê phòng (trang ${idx + 1}/${contractList.length})`
              : 'Hợp đồng thuê phòng khách lưu trú',
          uploadedBy: 'Tạm trú',
          createdAt: baseCreated,
          canDelete: false,
        });
      });
    });

    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [documents, buildings, residences, buildingMap, roomMap, canDelete]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allArchiveItems.filter((item) => {
      if (selectedDistrict !== 'all') {
        if (selectedDistrict === '__unassigned__') {
          if (item.district) return false;
        } else if (item.district !== selectedDistrict) {
          return false;
        }
      }
      if (selectedBuildingId !== 'all' && item.buildingId !== selectedBuildingId) {
        return false;
      }
      if (selectedRoomId !== 'all' && item.roomId !== selectedRoomId) {
        return false;
      }
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.fileName.toLowerCase().includes(q) ||
        item.buildingName.toLowerCase().includes(q) ||
        item.roomCode.toLowerCase().includes(q) ||
        item.tenantName.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        ARCHIVE_CATEGORY_LABELS[item.category].toLowerCase().includes(q)
      );
    });
  }, [
    allArchiveItems,
    selectedDistrict,
    selectedBuildingId,
    selectedRoomId,
    selectedCategory,
    searchText,
  ]);

  // Scope for quick "Chọn tất cả Hợp đồng" / "Chọn tất cả CCCD" within the selected building (or current district)
  const buildingScopedItems = useMemo(() => {
    return allArchiveItems.filter((item) => {
      if (selectedDistrict !== 'all') {
        if (selectedDistrict === '__unassigned__') {
          if (item.district) return false;
        } else if (item.district !== selectedDistrict) {
          return false;
        }
      }
      if (selectedBuildingId !== 'all' && item.buildingId !== selectedBuildingId) {
        return false;
      }
      if (selectedRoomId !== 'all' && item.roomId !== selectedRoomId) {
        return false;
      }
      return true;
    });
  }, [allArchiveItems, selectedDistrict, selectedBuildingId, selectedRoomId]);

  const contractCountInScope = useMemo(
    () => buildingScopedItems.filter((i) => i.category === 'contract').length,
    [buildingScopedItems]
  );

  const cccdCountInScope = useMemo(
    () => buildingScopedItems.filter((i) => i.category === 'cccd').length,
    [buildingScopedItems]
  );

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedIds.has(item.id));

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredItems.forEach((item) => next.delete(item.id));
      } else {
        filteredItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  };

  const handleSelectByCategory = (cat: 'contract' | 'cccd') => {
    const matches = buildingScopedItems.filter((i) => i.category === cat);
    if (matches.length === 0) {
      showToast(
        cat === 'contract'
          ? 'Không tìm thấy tệp Hợp đồng nào trong phạm vi đang lọc'
          : 'Không tìm thấy tệp CCCD nào trong phạm vi đang lọc'
      );
      return;
    }
    setSelectedCategory(cat);
    setSelectedIds(new Set(matches.map((m) => m.id)));
    showToast(
      `Đã chọn ${matches.length} tệp ${cat === 'contract' ? 'Hợp đồng' : 'CCCD'}`
    );
  };

  const resolveItemDownloadSource = async (item: DisplayArchiveItem): Promise<string | null> => {
    if (item.inlineDataUrl) return item.inlineDataUrl;
    if (item.localFileKey) {
      const local = await getLocalDocImage(item.localFileKey);
      if (local) return local;
    }
    if (item.legacyRef) {
      const resolved = await getLocalDocImage(item.legacyRef);
      if (resolved) return resolved;
    }
    if (item.externalUrl) return item.externalUrl;
    return null;
  };

  const handleDownloadSingle = async (item: DisplayArchiveItem) => {
    const src = await resolveItemDownloadSource(item);
    if (!src) {
      showToast(`Tệp "${item.fileName}" được lưu cục bộ trên thiết bị khác hoặc chưa có dữ liệu tải về`);
      return;
    }
    const ok = await triggerBrowserDownload(src, item.fileName);
    if (ok) {
      showToast(`Đang tải xuống "${item.fileName}"`);
    } else {
      showToast(`Không thể tải tệp "${item.fileName}"`);
    }
  };

  const handleQuickSaveSelected = async () => {
    const targets = allArchiveItems.filter((item) => selectedIds.has(item.id));
    if (targets.length === 0 || downloadingBulk) return;

    setDownloadingBulk(true);
    let successCount = 0;
    let missingCount = 0;
    let syncedCloudCount = 0;

    try {
      const archiveDocsToSync = targets
        .filter((item) => item.sourceType === 'archive')
        .map((item) => documents.find((d) => d.id === item.id))
        .filter((d): d is ArchiveDocument => Boolean(d));

      if (archiveDocsToSync.length > 0 && canUpload) {
        const synced = await saveArchiveDocumentsBatch(archiveDocsToSync);
        if (synced) syncedCloudCount = archiveDocsToSync.length;
      }

      for (const item of targets) {
        const src = await resolveItemDownloadSource(item);
        if (!src) {
          missingCount += 1;
          continue;
        }
        const ok = await triggerBrowserDownload(src, item.fileName);
        if (ok) {
          successCount += 1;
        } else {
          missingCount += 1;
        }
        await new Promise((r) => setTimeout(r, 200));
      }

      const parts: string[] = [];
      if (syncedCloudCount > 0) parts.push(`đồng bộ ${syncedCloudCount} hồ sơ Cloud`);
      if (successCount > 0) parts.push(`tải ${successCount} tệp`);
      if (missingCount > 0) parts.push(`${missingCount} tệp chưa có sẵn trên máy này`);
      showToast(parts.length > 0 ? `Đã ${parts.join(' · ')}` : 'Không có tệp hợp lệ để lưu trên thiết bị này');
    } finally {
      setDownloadingBulk(false);
    }
  };

  const handleExportSelectedExcel = () => {
    const targets = filteredItems.filter((item) => selectedIds.has(item.id));
    if (targets.length === 0) return;

    const cols: ExcelColumnDef<DisplayArchiveItem>[] = [
      { key: 'fileName', header: 'Tên tệp', getValue: (i) => i.fileName, width: 34 },
    ];
    if (visibleColsSet.has('category') || viewMode === 'tiles') {
      cols.push({
        key: 'category',
        header: 'Loại hồ sơ',
        getValue: (i) => ARCHIVE_CATEGORY_LABELS[i.category],
        width: 18,
      });
    }
    if (visibleColsSet.has('location') || viewMode === 'tiles') {
      cols.push({
        key: 'location',
        header: 'Tòa / Phòng',
        getValue: (i) => `${i.buildingName}${i.roomCode ? ` · ${i.roomCode}` : ''}`,
        width: 22,
      });
    }
    if (visibleColsSet.has('tenant') || viewMode === 'tiles') {
      cols.push({
        key: 'tenant',
        header: 'Khách thuê',
        getValue: (i) => i.tenantName || '',
        width: 20,
      });
    }
    if (visibleColsSet.has('size') || viewMode === 'tiles') {
      cols.push({
        key: 'size',
        header: 'Dung lượng',
        getValue: (i) => i.sizeLabel,
        width: 14,
      });
    }
    if (visibleColsSet.has('createdAt') || viewMode === 'tiles') {
      cols.push({
        key: 'createdAt',
        header: 'Ngày',
        getValue: (i) => (i.createdAt ? formatDateDDMMYY(i.createdAt) : ''),
        width: 12,
      });
    }
    if (visibleColsSet.has('note') || viewMode === 'tiles') {
      cols.push({
        key: 'note',
        header: 'Mô tả',
        getValue: (i) => i.note || '',
        width: 34,
      });
    }

    const res = exportToExcelXlsx({
      rows: targets,
      columns: cols,
      sheetName: 'LuuTruHoSo',
      filePrefix: 'zinhome-luu-tru-ho-so',
    });
    if (res.ok) {
      showToast(`Đã xuất ${res.rowCount} hồ sơ ra file ${res.fileName}`);
    }
  };

  const handleOpenPreview = async (item: DisplayArchiveItem) => {
    setPreviewItem(item);
    setPreviewUrl(null);
    setPreviewLoading(true);
    try {
      const src = await resolveItemDownloadSource(item);
      setPreviewUrl(src);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openUploadModal = () => {
    setUpBuildingId(
      selectedBuildingId !== 'all'
        ? selectedBuildingId
        : buildingsInDistrict[0]?.id || buildings[0]?.id || ''
    );
    setUpRoomId(selectedRoomId !== 'all' ? selectedRoomId : '');
    setUpCategory(selectedCategory !== 'all' ? selectedCategory : 'contract');
    setUpTenantName('');
    setUpNote('');
    setUpExternalUrl('');
    setUpExternalName('');
    setUpFiles([]);
    setShowUploadModal(true);
  };

  const uploadRoomsForBuilding = useMemo(
    () =>
      rooms
        .filter((r) => !upBuildingId || r.buildingId === upBuildingId)
        .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true })),
    [rooms, upBuildingId]
  );

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    if (!upBuildingId) {
      showToast('Vui lòng chọn tòa nhà lưu trữ');
      return;
    }
    const cleanExtUrl = upExternalUrl.trim();
    if (upFiles.length === 0 && !cleanExtUrl) {
      showToast('Vui lòng chọn ít nhất 1 tệp/ảnh/video hoặc nhập link Google Drive');
      return;
    }

    setUploading(true);
    try {
      const selectedRoom = upRoomId ? roomMap.get(upRoomId) : undefined;
      const resolvedTenant =
        upTenantName.trim() || selectedRoom?.tenantName || '';
      const nowIso = new Date().toISOString();

      if (upFiles.length > 0) {
        const docsToSave: ArchiveDocument[] = [];
        let localOnlyCount = 0;

        for (const file of upFiles) {
          const docId = createSafeId('doc');
          const processed = await readArchiveUploadFile(file, docId);
          if (!processed.syncedToCloudContent) {
            localOnlyCount += 1;
          }
          docsToSave.push({
            id: docId,
            ownerId: activeAccount.ownerId || 'zinhome_shared',
            buildingId: upBuildingId,
            roomId: upRoomId || '',
            roomCode: selectedRoom?.code || '',
            tenantName: resolvedTenant,
            category: upCategory,
            fileName: file.name,
            mimeType: processed.mimeType,
            mediaKind: processed.mediaKind,
            fileSize: processed.fileSize,
            inlineDataUrl: processed.inlineDataUrl,
            localFileKey: processed.localFileKey,
            externalUrl: cleanExtUrl || undefined,
            note: upNote.trim(),
            uploadedBy: activeAccount.fullName,
            createdAt: nowIso,
          });
        }

        const ok = await saveArchiveDocumentsBatch(docsToSave);
        if (ok) {
          if (localOnlyCount > 0) {
            showToast(
              `Đã lưu ${docsToSave.length} tệp (${localOnlyCount} tệp video/nặng lưu cục bộ & đồng bộ metadata lên Cloud)`
            );
          }
          setShowUploadModal(false);
        }
      } else if (cleanExtUrl) {
        const docItem: ArchiveDocument = {
          id: createSafeId('doc'),
          ownerId: activeAccount.ownerId || 'zinhome_shared',
          buildingId: upBuildingId,
          roomId: upRoomId || '',
          roomCode: selectedRoom?.code || '',
          tenantName: resolvedTenant,
          category: upCategory,
          fileName: upExternalName.trim() || `Liên kết ${ARCHIVE_CATEGORY_LABELS[upCategory]}`,
          mimeType: 'text/uri-list',
          mediaKind: 'document',
          fileSize: 0,
          externalUrl: cleanExtUrl,
          note: upNote.trim(),
          uploadedBy: activeAccount.fullName,
          createdAt: nowIso,
        };
        const ok = await saveArchiveDocument(docItem, true);
        if (ok) {
          setShowUploadModal(false);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc tệp tải lên');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F292E]">
            Lưu trữ hồ sơ
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Kho lưu trữ tập trung hợp đồng, CCCD, hình ảnh, video & giấy tờ theo từng tòa nhà và phòng.
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={openUploadModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 shadow-[0_6px_16px_rgba(15,169,179,0.22)]"
          >
            <Upload className="w-4 h-4" />
            <span>Tải lên hồ sơ</span>
          </button>
        )}
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Tổng hồ sơ</span>
            <FileArchive className="w-4 h-4 text-[#0FA9B3]" />
          </div>
          <p className="text-2xl font-bold text-[#0F292E] mt-1.5 tabular-nums">
            {allArchiveItems.length}
          </p>
        </div>
        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Hợp đồng</span>
            <FileText className="w-4 h-4 text-[#0FA9B3]" />
          </div>
          <p className="text-2xl font-bold text-[#0F292E] mt-1.5 tabular-nums">
            {allArchiveItems.filter((i) => i.category === 'contract').length}
          </p>
        </div>
        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Hồ sơ CCCD</span>
            <FileCheck2 className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <p className="text-2xl font-bold text-[#0F292E] mt-1.5 tabular-nums">
            {allArchiveItems.filter((i) => i.category === 'cccd').length}
          </p>
        </div>
        <div className="zin-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Hình ảnh / Video</span>
            <ImageIcon className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold text-[#0F292E] mt-1.5 tabular-nums">
            {allArchiveItems.filter((i) => i.category === 'media').length}
          </p>
        </div>
      </div>

      {/* Filters + Search + Quick Selection Toolbar */}
      <div className="zin-card p-4 space-y-3.5">
        {buildings.length > 0 && (
          <DistrictFilterBar
            buildings={buildings}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={(d) => {
              setSelectedDistrict(d);
              setSelectedBuildingId('all');
              setSelectedRoomId('all');
            }}
            compact
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Search Input */}
          <div className="relative flex items-center rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] focus-within:border-[#0FA9B3] focus-within:bg-white transition-colors">
            <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm tên tệp, phòng, khách thuê..."
              className="w-full min-h-[42px] bg-transparent pl-2.5 pr-3 py-2 text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Building Filter */}
          <select
            value={selectedBuildingId}
            onChange={(e) => {
              setSelectedBuildingId(e.target.value);
              setSelectedRoomId('all');
            }}
            aria-label="Lọc theo tòa nhà"
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] font-medium focus:outline-none focus:border-[#0FA9B3]"
          >
            <option value="all">Tất cả tòa nhà ({buildingsInDistrict.length})</option>
            {buildingsInDistrict.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name.replace('Zin Home — ', '')}
              </option>
            ))}
          </select>

          {/* Room Filter */}
          <select
            value={selectedRoomId}
            onChange={(e) => setSelectedRoomId(e.target.value)}
            aria-label="Lọc theo phòng"
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] font-medium focus:outline-none focus:border-[#0FA9B3]"
          >
            <option value="all">Tất cả phòng ({roomsInSelectedBuilding.length})</option>
            {roomsInSelectedBuilding.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} {r.tenantName ? `· ${r.tenantName}` : ''}
              </option>
            ))}
          </select>

          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) =>
              setSelectedCategory(e.target.value as 'all' | ArchiveDocumentCategory)
            }
            aria-label="Lọc theo loại hồ sơ"
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm text-[#0F292E] font-medium focus:outline-none focus:border-[#0FA9B3]"
          >
            {CATEGORY_FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Category Pills + Building-Scoped Quick Select Buttons */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_FILTER_OPTIONS.map((opt) => {
              const active = selectedCategory === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedCategory(opt.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                      : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSelectAllFiltered}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-xs font-semibold text-[#0F292E] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {allFilteredSelected ? (
                <CheckSquare className="w-3.5 h-3.5 text-[#0FA9B3]" />
              ) : (
                <Square className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>
                {allFilteredSelected
                  ? 'Bỏ chọn tất cả'
                  : `Chọn tất cả (${filteredItems.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectByCategory('contract')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#B2E5E8] bg-[#E6F7F8] hover:bg-[#D1F2F4] text-xs font-semibold text-[#0B8A93] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Chọn tất cả Hợp đồng ({contractCountInScope})</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectByCategory('cccd')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Chọn tất cả CCCD ({cccdCountInScope})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Display Bar: Count on left, Column Picker (in Lưới mode) + Icon View Toggle on right */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <p className="text-xs text-slate-500 font-medium truncate tabular-nums min-w-0">
          Hiển thị <span className="font-bold text-[#0F292E]">{filteredItems.length}</span> hồ sơ
        </p>

        <div className="flex items-center gap-1.5 shrink-0">
          {viewMode === 'grid' && (
            <div ref={colPickerRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={showColPicker}
                aria-label="Ẩn hoặc hiện cột bảng lưu trữ hồ sơ"
                onClick={() => setShowColPicker((prev) => !prev)}
                className={`h-[34px] sm:h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  showColPicker || !isAllColsVisible
                    ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                    : 'bg-white border-[#D9EFF1] hover:bg-[#F4FAFB] text-slate-700'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                <span>Ẩn/hiện cột</span>
                {!isAllColsVisible && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#92400E] text-[10px] font-bold tabular-nums leading-none">
                    {visibleCols.length}/{ALL_ARCHIVE_COL_KEYS.length}
                  </span>
                )}
              </button>

              {showColPicker && (
                <div
                  role="dialog"
                  aria-label="Chọn cột hiển thị"
                  className="absolute right-0 top-full mt-1.5 z-40 w-[min(310px,calc(100vw-2rem))] rounded-xl border border-[#B2E5E8] bg-white shadow-lg p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-[#0F292E] truncate">
                        Cột hiển thị
                      </span>
                      <span className="text-[11px] font-semibold text-[#0B8A93] tabular-nums shrink-0">
                        ({visibleCols.length}/{ALL_ARCHIVE_COL_KEYS.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowColPicker(false)}
                      aria-label="Đóng bảng chọn cột"
                      className="w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyVisibleCols(COMPACT_ARCHIVE_COL_KEYS)}
                      className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                        isCompactPresetActive
                          ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                          : 'bg-amber-50/50 border-amber-200 hover:bg-amber-50 text-amber-800'
                      }`}
                    >
                      Gọn
                    </button>
                    <button
                      type="button"
                      onClick={() => applyVisibleCols(ALL_ARCHIVE_COL_KEYS)}
                      className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors leading-tight ${
                        isAllColsVisible
                          ? 'bg-[#0FA9B3] border-[#0B8A93] text-white'
                          : 'bg-[#E6F7F8]/60 border-[#B2E5E8] hover:bg-[#E6F7F8] text-[#0B8A93]'
                      }`}
                    >
                      Hiện tất cả
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] text-slate-600">
                    <Lock className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                    <span className="font-semibold text-[#0F292E]">Tên tệp</span>
                    <span>luôn hiển thị &amp; ghim trái</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {ARCHIVE_TABLE_COLUMNS.map((col) => {
                      const active = visibleColsSet.has(col.key);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleCol(col.key)}
                          className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 text-left transition-colors min-w-0 ${
                            active
                              ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0F292E]'
                              : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${
                              active
                                ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {active && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span className="truncate">{col.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[10px] text-slate-400 leading-snug pt-1 border-t border-[#E6F2F3]">
                    Tự động lưu theo tài khoản trên thiết bị này.
                  </p>
                </div>
              )}
            </div>
          )}

          <ViewModeIconToggle
            value={viewMode === 'grid' ? 'table' : 'cards'}
            onChange={(next) => handleChangeViewMode(next === 'table' ? 'grid' : 'tiles')}
            size="sm"
            cardsLabel="Chế độ Ô (2 thẻ/hàng)"
            tableLabel="Chế độ Lưới (bảng Excel)"
            ariaLabel="Chuyển đổi chế độ hiển thị Ô hoặc Lưới"
          />
        </div>
      </div>

      {/* Bulk Action Bar */}
      <BulkSelectionBar
        selectedCount={selectedIds.size}
        subtitle="Lưu nhanh (tải gói tệp & đồng bộ Cloud) hoặc xuất Excel"
        saving={downloadingBulk}
        saveLabel="Lưu nhanh"
        showDelete={isAdmin}
        onClear={() => setSelectedIds(new Set())}
        onQuickSave={() => void handleQuickSaveSelected()}
        onExportExcel={handleExportSelectedExcel}
        onDeleteSelected={() => setBulkDeleteOpen(true)}
      />

      {/* Document List: Empty / Lưới (Excel) / Ô (Fixed 2-col) */}
      {filteredItems.length === 0 ? (
        <div className="zin-card p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <FolderOpen className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#0F292E]">
            Chưa có hồ sơ phù hợp với bộ lọc
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Bạn có thể tải lên hợp đồng PDF/Word, ảnh CCCD, hình ảnh bàn giao hoặc video kiểm tra phòng để lưu trữ tập trung.
          </p>
          {canUpload && (
            <button
              type="button"
              onClick={openUploadModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Tải lên hồ sơ ngay</span>
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="zin-card overflow-hidden min-w-0 max-w-full">
          <div className="w-full max-w-full overflow-x-auto max-h-[70vh] overflow-y-auto">
            <table
              className={`w-full table-fixed border-collapse text-left text-xs ${tableMinWidthClass}`}
            >
              <colgroup>
                <col className="w-[34px]" />
                <col className="w-[152px] sm:w-[180px]" />
                {ARCHIVE_TABLE_COLUMNS.map((col) =>
                  visibleColsSet.has(col.key) ? (
                    <col key={col.key} className={col.colClass} />
                  ) : null
                )}
              </colgroup>
              <thead className="sticky top-0 z-20 bg-[#0F292E] text-white">
                <tr>
                  <th className="sticky left-0 top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-center">
                    <ItemCheckbox
                      checked={allFilteredSelected}
                      onToggle={handleToggleSelectAllFiltered}
                      ariaLabel="Chọn tất cả hồ sơ"
                    />
                  </th>
                  <th className="sticky left-[34px] top-0 z-30 bg-[#0F292E] border-b border-r border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap">
                    Tên tệp
                  </th>
                  {ARCHIVE_TABLE_COLUMNS.map((col) =>
                    visibleColsSet.has(col.key) ? (
                      <th
                        key={col.key}
                        className={`border-b border-r last:border-r-0 border-white/15 px-1.5 py-2 text-[11px] font-bold whitespace-nowrap ${col.headerAlignClass}`}
                      >
                        {col.label}
                      </th>
                    ) : null
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6F2F3]">
                {filteredItems.map((item) => {
                  const isSelected = selectedIds.has(item.id);
                  const isLocalOnly = Boolean(item.localFileKey && !item.inlineDataUrl && !item.externalUrl);
                  return (
                    <tr
                      key={item.id}
                      className={`group transition-colors ${
                        isSelected
                          ? 'bg-[#E6F7F8]/60'
                          : 'bg-white even:bg-[#F9FCFD] hover:bg-[#EDF8F9]'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 border-r border-[#D9EFF1] px-1.5 py-2 text-center align-middle ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <ItemCheckbox
                          checked={isSelected}
                          onToggle={() => toggleSelectItem(item.id)}
                          ariaLabel={`Chọn tệp ${item.fileName}`}
                        />
                      </td>
                      <td
                        className={`sticky left-[34px] z-10 border-r border-[#D9EFF1] px-1.5 py-2 align-middle ${
                          isSelected
                            ? 'bg-[#E6F7F8]'
                            : 'bg-white group-even:bg-[#F9FCFD] group-hover:bg-[#EDF8F9]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(item)}
                          className="text-left min-w-0 max-w-full"
                          title={item.fileName}
                        >
                          <p className="font-bold text-[#0F292E] hover:text-[#0FA9B3] truncate leading-tight">
                            {item.fileName}
                          </p>
                          {(item.sourceType !== 'archive' || isLocalOnly) && (
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              {isLocalOnly ? 'Lưu cục bộ' : item.sourceLabel}
                            </p>
                          )}
                        </button>
                      </td>

                      {visibleColsSet.has('category') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle">
                          <span
                            className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${getCategoryBadgeClass(
                              item.category
                            )}`}
                          >
                            {ARCHIVE_CATEGORY_LABELS[item.category]}
                          </span>
                        </td>
                      )}

                      {visibleColsSet.has('location') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-700 truncate"
                          title={`${item.buildingName}${item.roomCode ? ` · ${item.roomCode}` : ''}`}
                        >
                          <span className="font-semibold text-[#0F292E]">{item.buildingName}</span>
                          {item.roomCode ? ` · ${item.roomCode}` : ''}
                        </td>
                      )}

                      {visibleColsSet.has('tenant') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-700 truncate">
                          {item.tenantName || <span className="text-slate-300">—</span>}
                        </td>
                      )}

                      {visibleColsSet.has('size') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center text-slate-600 tabular-nums whitespace-nowrap">
                          {item.sizeLabel}
                        </td>
                      )}

                      {visibleColsSet.has('createdAt') && (
                        <td className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-center text-slate-600 tabular-nums whitespace-nowrap">
                          {item.createdAt ? (
                            formatDateDDMMYY(item.createdAt)
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      )}

                      {visibleColsSet.has('note') && (
                        <td
                          className="border-r border-[#E6F2F3] px-1.5 py-2 align-middle text-slate-500 truncate"
                          title={item.note || undefined}
                        >
                          {item.note || <span className="text-slate-300">—</span>}
                        </td>
                      )}

                      {visibleColsSet.has('actions') && (
                        <td className="px-1.5 py-2 align-middle text-center">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleOpenPreview(item)}
                              className="h-7 px-2 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Eye className="w-3 h-3 text-[#0FA9B3]" />
                              <span>Xem</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadSingle(item)}
                              className="h-7 px-2 rounded-lg bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Download className="w-3 h-3" />
                              <span>Tải</span>
                            </button>
                            {item.canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteItem(item)}
                                aria-label={`Xóa tệp ${item.fileName}`}
                                className="h-7 w-7 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 min-w-0 w-full">
          {filteredItems.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const isLocalOnly = Boolean(item.localFileKey && !item.inlineDataUrl && !item.externalUrl);
            return (
              <article
                key={item.id}
                className={`zin-card p-2 sm:p-3 flex flex-col justify-between gap-2 min-w-0 transition-colors ${
                  isSelected
                    ? 'bg-[#E6F7F8]/45 border-[#0FA9B3] ring-1 ring-[#0FA9B3]/30'
                    : 'bg-white hover:border-[#0FA9B3]/60'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  {/* Top row: Checkbox + File Icon + Category Badge */}
                  <div className="flex items-start justify-between gap-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ItemCheckbox
                        checked={isSelected}
                        onToggle={() => toggleSelectItem(item.id)}
                        ariaLabel={`Chọn tệp ${item.fileName}`}
                      />
                      <button
                        type="button"
                        onClick={() => void handleOpenPreview(item)}
                        className="w-8 h-8 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] flex items-center justify-center shrink-0 hover:border-[#0FA9B3] transition-colors"
                        title="Xem trước tệp"
                      >
                        {renderItemTypeIcon(item)}
                      </button>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded-md border text-[9.5px] sm:text-[10.5px] font-semibold whitespace-nowrap shrink-0 leading-tight ${getCategoryBadgeClass(
                        item.category
                      )}`}
                    >
                      {ARCHIVE_CATEGORY_LABELS[item.category]}
                    </span>
                  </div>

                  {/* File Name */}
                  <button
                    type="button"
                    onClick={() => void handleOpenPreview(item)}
                    className="block w-full text-left text-[11.5px] sm:text-xs font-bold text-[#0F292E] hover:text-[#0FA9B3] leading-tight break-words line-clamp-2 transition-colors"
                    title={item.fileName}
                  >
                    {item.fileName}
                  </button>

                  {/* Badges */}
                  {(item.sourceType !== 'archive' || isLocalOnly) && (
                    <div className="flex flex-wrap items-center gap-1">
                      {item.sourceType !== 'archive' && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9.5px] font-semibold whitespace-nowrap">
                          {item.sourceLabel}
                        </span>
                      )}
                      {isLocalOnly && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9.5px] font-semibold whitespace-nowrap">
                          Lưu cục bộ
                        </span>
                      )}
                    </div>
                  )}

                  {/* Meta */}
                  <div className="space-y-0.5 text-[10.5px] sm:text-[11px] text-slate-500 leading-tight min-w-0">
                    <p className="inline-flex items-center gap-1 font-medium text-slate-700 max-w-full min-w-0">
                      <Building2 className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                      <span className="truncate">
                        {item.buildingName}
                        {item.roomCode ? ` · ${item.roomCode}` : ''}
                      </span>
                    </p>
                    {item.tenantName && (
                      <p className="truncate">Khách: {item.tenantName}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span>{item.sizeLabel}</span>
                      {item.createdAt && (
                        <span className="font-medium text-slate-600">
                          {formatDateDDMMYY(item.createdAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  {item.note && (
                    <p className="text-[10.5px] text-slate-500 line-clamp-2 leading-snug break-words">
                      {item.note}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center flex-wrap gap-1 pt-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => void handleOpenPreview(item)}
                    className="min-h-[28px] px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-700 text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-3 h-3 text-[#0FA9B3]" />
                    <span>Xem</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadSingle(item)}
                    className="min-h-[28px] px-2 py-1 rounded-lg bg-[#E6F7F8] hover:bg-[#D1F2F4] border border-[#B2E5E8] text-[#0B8A93] text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" />
                    <span>Tải về</span>
                  </button>
                  {item.canDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteItem(item)}
                      aria-label={`Xóa tệp ${item.fileName}`}
                      className="min-h-[28px] min-w-[28px] rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center transition-colors ml-auto"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !uploading && setShowUploadModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-archive-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-lg rounded-2xl border border-[#D9EFF1] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-[#D9EFF1] flex items-center justify-between gap-3 bg-[#F4FAFB]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                  <Upload className="w-4 h-4" />
                </div>
                <div>
                  <h2 id="upload-archive-title" className="text-base font-bold text-[#0F292E]">
                    Tải lên Lưu trữ hồ sơ
                  </h2>
                  <p className="text-xs text-slate-500">
                    Hỗ trợ ảnh, video, PDF, Word, Excel hoặc link Google Drive
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setShowUploadModal(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tòa nhà *
                  </label>
                  <select
                    required
                    value={upBuildingId}
                    onChange={(e) => {
                      setUpBuildingId(e.target.value);
                      setUpRoomId('');
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="">-- Chọn tòa nhà --</option>
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name.replace('Zin Home — ', '')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phòng (nếu có)
                  </label>
                  <select
                    value={upRoomId}
                    onChange={(e) => {
                      const rid = e.target.value;
                      setUpRoomId(rid);
                      const rm = rid ? roomMap.get(rid) : undefined;
                      if (rm?.tenantName && !upTenantName.trim()) {
                        setUpTenantName(rm.tenantName);
                      }
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  >
                    <option value="">Hồ sơ chung cả tòa nhà</option>
                    {uploadRoomsForBuilding.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} {r.tenantName ? `· ${r.tenantName}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phân loại hồ sơ *
                  </label>
                  <select
                    value={upCategory}
                    onChange={(e) => setUpCategory(e.target.value as ArchiveDocumentCategory)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  >
                    {(Object.keys(ARCHIVE_CATEGORY_LABELS) as ArchiveDocumentCategory[]).map(
                      (cat) => (
                        <option key={cat} value={cat}>
                          {ARCHIVE_CATEGORY_LABELS[cat]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên khách / Người liên quan
                  </label>
                  <input
                    type="text"
                    value={upTenantName}
                    onChange={(e) => setUpTenantName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  />
                </div>
              </div>

              {/* File Drop / Picker */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Chọn tệp tải lên (có thể chọn nhiều tệp cùng lúc)
                </label>
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#B2E5E8] bg-[#F4FAFB] hover:bg-[#E6F7F8]/60 p-5 cursor-pointer transition-colors text-center">
                  <Upload className="w-6 h-6 text-[#0FA9B3]" />
                  <span className="text-xs sm:text-sm font-semibold text-[#0F292E]">
                    Bấm để chọn ảnh, video, PDF, Word, Excel...
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Ảnh & tài liệu nhỏ tự động đồng bộ đa thiết bị qua Cloud Firestore
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    className="sr-only"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      if (picked.length > 0) {
                        setUpFiles((prev) => [...prev, ...picked]);
                      }
                    }}
                  />
                </label>

                {upFiles.length > 0 && (
                  <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
                    {upFiles.map((f, idx) => (
                      <div
                        key={`${f.name}_${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-[#D9EFF1] text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                          <span className="font-semibold text-[#0F292E] truncate">
                            {f.name}
                          </span>
                          <span className="text-slate-400 shrink-0 tabular-nums">
                            ({formatFileSize(f.size)})
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Xóa tệp ${f.name}`}
                          onClick={() => {
                            const confirmName = f.name.trim() || `Tệp #${idx + 1}`;
                            requestDelete({
                              title: 'Xóa tệp khỏi danh sách tải lên',
                              subtitle: formatFileSize(f.size),
                              description: (
                                <>
                                  Tệp <strong className="break-all">{confirmName}</strong> sẽ bị xóa
                                  khỏi danh sách chuẩn bị tải lên.
                                </>
                              ),
                              confirmText: confirmName,
                              onConfirm: () => {
                                setUpFiles((prev) => prev.filter((_, i) => i !== idx));
                              },
                            });
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Cloud Link (useful for big videos / multi-GB archives) */}
              <div className="rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/60 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B8A93]">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Hoặc đính kèm link Google Drive / Cloud (khuyên dùng cho Video dài)</span>
                </div>
                <input
                  type="url"
                  value={upExternalUrl}
                  onChange={(e) => setUpExternalUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
                {upExternalUrl.trim() && upFiles.length === 0 && (
                  <input
                    type="text"
                    value={upExternalName}
                    onChange={(e) => setUpExternalName(e.target.value)}
                    placeholder="Tên hiển thị của hồ sơ (VD: Video bàn giao P.201)..."
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú
                </label>
                <input
                  type="text"
                  value={upNote}
                  onChange={(e) => setUpNote(e.target.value)}
                  placeholder="VD: Bản scan đã ký 2 bên, ảnh hiện trạng nhận phòng..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:border-[#0FA9B3]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setShowUploadModal(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-xs font-semibold text-slate-700 hover:bg-[#F4FAFB]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{uploading ? 'Đang lưu & đồng bộ...' : 'Lưu vào kho hồ sơ'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl rounded-2xl border border-[#D9EFF1] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-3.5 border-b border-[#D9EFF1] flex items-center justify-between gap-3 bg-[#F4FAFB]">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                  {previewItem.fileName}
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  {previewItem.buildingName}
                  {previewItem.roomCode ? ` · ${previewItem.roomCode}` : ''} ·{' '}
                  {ARCHIVE_CATEGORY_LABELS[previewItem.category]}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadSingle(previewItem)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải về</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-auto bg-slate-50 flex-1 flex items-center justify-center min-h-[260px]">
              {previewLoading ? (
                <div className="flex flex-col items-center gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-6 h-6 animate-spin text-[#0FA9B3]" />
                  <span>Đang tải dữ liệu tệp...</span>
                </div>
              ) : !previewUrl ? (
                <div className="text-center space-y-2 max-w-sm">
                  <FileArchive className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-[#0F292E]">
                    Không thể xem trước tệp trên thiết bị này
                  </p>
                  <p className="text-xs text-slate-500">
                    Tệp có dung lượng lớn được lưu cục bộ tại thiết bị lúc tải lên, hoặc chưa gắn link tải trực tiếp.
                  </p>
                </div>
              ) : previewItem.mediaKind === 'image' ? (
                <img
                  src={previewUrl}
                  alt={previewItem.fileName}
                  className="max-h-[68vh] w-auto rounded-xl border border-slate-200 shadow-xs object-contain"
                />
              ) : previewItem.mediaKind === 'video' ? (
                <video
                  src={previewUrl}
                  controls
                  className="max-h-[68vh] w-full rounded-xl bg-black"
                />
              ) : previewItem.mimeType === 'application/pdf' ||
                previewUrl.startsWith('data:application/pdf') ? (
                <iframe
                  src={previewUrl}
                  title={previewItem.fileName}
                  className="w-full h-[66vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : previewItem.externalUrl ? (
                <div className="text-center space-y-3">
                  <Link2 className="w-10 h-10 text-[#0FA9B3] mx-auto" />
                  <p className="text-sm font-semibold text-[#0F292E]">
                    Liên kết lưu trữ đám mây
                  </p>
                  <a
                    href={previewItem.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Mở liên kết gốc</span>
                  </a>
                </div>
              ) : (
                <div className="text-center space-y-3">
                  <FileText className="w-10 h-10 text-[#0FA9B3] mx-auto" />
                  <p className="text-sm font-semibold text-[#0F292E]">
                    {previewItem.fileName}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleDownloadSingle(previewItem)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    <span>Tải xuống tệp để mở</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Dialog */}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteItem)}
        title="Xóa hồ sơ lưu trữ"
        description={
          confirmDeleteItem ? (
            <>
              Tệp{' '}
              <strong className="text-[#0F292E] break-all">
                {confirmDeleteItem.fileName}
              </strong>{' '}
              sẽ bị xóa khỏi Lưu trữ hồ sơ trên toàn hệ thống.
            </>
          ) : null
        }
        confirmText={confirmDeleteItem?.fileName.trim() || 'XOA TEP'}
        onClose={() => setConfirmDeleteItem(null)}
        onConfirm={async () => {
          if (!confirmDeleteItem) return;
          const id = confirmDeleteItem.id;
          await deleteArchiveDocument(id);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          setConfirmDeleteItem(null);
        }}
      />

      {/* Bulk Delete Confirm Modal (Admin+) */}
      {(() => {
        const selectedDisplayItems = filteredItems.filter((item) => selectedIds.has(item.id));
        const deletableItems = selectedDisplayItems.filter((item) => item.canDelete);
        const linkedCount = selectedDisplayItems.length - deletableItems.length;
        const noteText =
          linkedCount > 0 && deletableItems.length > 0
            ? `Lưu ý: ${linkedCount} tệp liên kết từ Hồ sơ tòa nhà / Tạm trú sẽ được giữ nguyên; chỉ xóa ${deletableItems.length} tệp tải lên trong Lưu trữ hồ sơ.`
            : linkedCount > 0 && deletableItems.length === 0
              ? 'Các tệp đã chọn là tệp liên kết từ Hồ sơ tòa nhà / Tạm trú nên không thể xóa trực tiếp tại đây. Vui lòng xóa ở trang nguồn.'
              : 'Các tệp đã chọn sẽ bị xóa khỏi Lưu trữ hồ sơ trên Cloud Firestore.';
        return (
          <BulkDeleteConfirmModal
            open={bulkDeleteOpen && isAdmin}
            title="Xác nhận xóa tệp hồ sơ đã chọn"
            entityLabel="tệp hồ sơ"
            items={selectedDisplayItems.map((item) => ({
              id: item.id,
              label: item.fileName,
              sublabel: `${item.sourceLabel} · ${item.buildingName}${item.roomCode ? ` · P.${item.roomCode}` : ''}`,
            }))}
            note={noteText}
            confirmDisabled={deletableItems.length === 0}
            onClose={() => setBulkDeleteOpen(false)}
            onConfirm={async () => {
              const idsToDelete = deletableItems.map((item) => item.id);
              if (idsToDelete.length === 0) return;
              const res = await deleteArchiveDocumentsBatch(idsToDelete);
              if (!res.ok) {
                throw new Error(res.error || 'Không thể xóa tệp hồ sơ đã chọn.');
              }
              setSelectedIds(new Set());
              setBulkDeleteOpen(false);
            }}
          />
        );
      })()}
    </div>
  );
}
