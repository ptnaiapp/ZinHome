import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import {
  compressAvatarFile,
  formatFileSize,
  sanitizeAvatarUrl,
} from '../lib/documentStorage';
import { UserAvatar } from './UserAvatar';

interface AvatarUploadFieldProps {
  avatarUrl?: string;
  name?: string;
  onChange: (nextAvatarUrl: string) => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
  compact?: boolean;
  error?: string | null;
  onError?: (msg: string | null) => void;
}

interface CompressedInfo {
  dataUrl: string;
  sizeBytes: number;
  originalSizeBytes: number;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

export function AvatarUploadField({
  avatarUrl,
  name,
  onChange,
  onBusyChange,
  disabled = false,
  compact = false,
  error: externalError,
  onError,
}: AvatarUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [compressedInfo, setCompressedInfo] = useState<CompressedInfo | null>(null);

  const safeUrl = sanitizeAvatarUrl(avatarUrl);
  const displayError = externalError ?? internalError;
  const activeCompressedInfo =
    compressedInfo && safeUrl && compressedInfo.dataUrl === safeUrl
      ? compressedInfo
      : null;

  const setErrorMessage = (msg: string | null) => {
    setInternalError(msg);
    onError?.(msg);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setCompressedInfo(null);
    setProcessing(true);
    onBusyChange?.(true);
    try {
      const compressed = await compressAvatarFile(file);
      setCompressedInfo({
        dataUrl: compressed.dataUrl,
        sizeBytes: compressed.sizeBytes,
        originalSizeBytes: compressed.originalSizeBytes,
        width: compressed.width,
        height: compressed.height,
        mimeType: compressed.mimeType,
      });
      onChange(compressed.dataUrl);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Không thể tải ảnh đại diện. Vui lòng thử lại.';
      setErrorMessage(message);
    } finally {
      setProcessing(false);
      onBusyChange?.(false);
    }
  };

  const handleResetDefault = () => {
    if (disabled || processing) return;
    setErrorMessage(null);
    setCompressedInfo(null);
    onChange('');
  };

  return (
    <div
      className={`rounded-2xl bg-[#F4FAFB] border border-[#D9EFF1] min-w-0 max-w-full ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      }`}
    >
      <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
        <UserAvatar
          avatarUrl={safeUrl}
          name={name}
          sizeClass={compact ? 'w-14 h-14' : 'w-16 h-16'}
          textClass={compact ? 'text-lg' : 'text-xl'}
          iconClass={compact ? 'w-6 h-6' : 'w-7 h-7'}
          roundedClass="rounded-2xl"
          className="ring-2 ring-white shadow-xs"
        />

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-[#0F292E] truncate">
              Ảnh đại diện
            </p>
            <p className="text-[11px] text-slate-500 leading-snug">
              JPG, PNG, WebP · tự cắt vuông 256×256 &amp; nén gọn
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleFileChange(e)}
              disabled={disabled || processing}
              className="hidden"
              aria-label="Chọn ảnh đại diện"
            />
            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => inputRef.current?.click()}
              className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              {processing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Đang nén...</span>
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>{safeUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}</span>
                </>
              )}
            </button>

            {safeUrl && (
              <button
                type="button"
                disabled={disabled || processing}
                onClick={handleResetDefault}
                className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 border border-[#D9EFF1] hover:border-[#F59E0B]/50 disabled:opacity-60 text-slate-600 hover:text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Về mặc định</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {activeCompressedInfo && !displayError && (
        <p className="mt-2.5 rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3 py-1.5 text-[11px] font-medium text-emerald-800 inline-flex flex-wrap items-center gap-1.5 tabular-nums max-w-full min-w-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="min-w-0">
            Đã nén: <strong>{formatFileSize(activeCompressedInfo.sizeBytes)}</strong> ·{' '}
            {activeCompressedInfo.width}×{activeCompressedInfo.height} ·{' '}
            {activeCompressedInfo.mimeType === 'image/webp' ? 'WebP' : 'JPEG'}
            {activeCompressedInfo.originalSizeBytes > activeCompressedInfo.sizeBytes
              ? ` (từ ${formatFileSize(activeCompressedInfo.originalSizeBytes)})`
              : ''}
          </span>
        </p>
      )}

      {displayError && (
        <p
          role="alert"
          className="mt-2.5 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] sm:text-xs font-medium text-rose-700 leading-snug"
        >
          {displayError}
        </p>
      )}
    </div>
  );
}
