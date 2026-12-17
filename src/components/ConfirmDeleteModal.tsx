import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AlertTriangle, Check, Copy, Loader2, Trash2, X } from 'lucide-react';

export interface ConfirmDeleteRequest {
  title: string;
  subtitle?: string;
  description?: React.ReactNode;
  confirmText: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => Promise<void> | void;
}

export interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  description?: React.ReactNode;
  confirmText: string;
  confirmLabel?: string;
  cancelLabel?: string;
  extraContent?: React.ReactNode;
  confirmDisabled?: boolean;
  hideConfirmInput?: boolean;
  primaryAction?: React.ReactNode;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy for iframe/mobile browsers
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed -top-[9999px] -left-[9999px] opacity-0 pointer-events-none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ConfirmDeleteModal({
  open,
  title,
  subtitle,
  description,
  confirmText,
  confirmLabel = 'Đồng ý xóa',
  cancelLabel = 'Hủy',
  extraContent,
  confirmDisabled = false,
  hideConfirmInput = false,
  primaryAction,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const [inputValue, setInputValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const targetText = confirmText.trim();
  const trimmedInput = inputValue.trim();
  const isMatch = targetText.length > 0 && trimmedInput === targetText;
  const hasMismatch = trimmedInput.length > 0 && !isMatch;

  useEffect(() => {
    if (!open) return;
    setInputValue('');
    setCopied(false);
    setSubmitting(false);
    setErrorMsg('');

    if (!hideConfirmInput) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [open, targetText, hideConfirmInput]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleCopyTarget = async () => {
    if (!targetText) return;
    const ok = await copyTextWithFallback(targetText);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hideConfirmInput || !isMatch || submitting || confirmDisabled) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await onConfirm();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể xóa lúc này. Vui lòng thử lại.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#0F292E]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md max-w-full rounded-t-2xl sm:rounded-2xl border border-[#D9EFF1] shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E8F4F5] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h2
                id="confirm-delete-modal-title"
                className="text-base font-bold text-[#0F292E] leading-snug break-words"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Đóng hộp thoại xác nhận xóa"
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {description && (
            <div className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
              {description}
            </div>
          )}

          {!hideConfirmInput && (
            <div className="rounded-xl bg-rose-50/90 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800 leading-relaxed">
              <Trash2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>Cảnh báo:</strong> Dữ liệu sẽ bị xóa vĩnh viễn và{' '}
                <strong>không thể hoàn tác</strong> sau khi xác nhận.
              </span>
            </div>
          )}

          {extraContent}

          {!hideConfirmInput && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#F4FAFB] border border-[#B2E5E8] p-3 space-y-1.5">
                <p className="text-xs font-semibold text-slate-600">
                  Vui lòng nhập chính xác:
                </p>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#0F292E] bg-white border border-[#D9EFF1] px-2.5 py-1.5 rounded-lg select-all break-all flex-1 min-w-0">
                    {targetText}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyTarget()}
                    title="Sao chép nhanh chuỗi xác nhận"
                    className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                      copied
                        ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B8A93]'
                        : 'bg-white border-[#D9EFF1] text-slate-700 hover:border-[#0FA9B3] hover:text-[#0B8A93]'
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <input
                  ref={inputRef}
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={submitting}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={`Nhập "${targetText}" để xác nhận...`}
                  aria-label="Nhập chính xác tên đối tượng cần xóa"
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-medium text-[#0F292E] bg-white focus:outline-none transition-colors disabled:bg-slate-50 ${
                    isMatch
                      ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                      : hasMismatch
                        ? 'border-rose-300 focus:border-rose-500'
                        : 'border-[#D9EFF1] focus:border-[#0FA9B3]'
                  }`}
                />
                {isMatch ? (
                  <p className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Đã khớp chính xác — bạn có thể bấm {confirmLabel}.</span>
                  </p>
                ) : hasMismatch ? (
                  <p className="text-[11px] font-medium text-rose-600">
                    Chuỗi chưa khớp chính xác (phân biệt chữ hoa/thường và dấu).
                  </p>
                ) : null}
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1 pb-safe">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] disabled:opacity-50 text-sm font-semibold text-slate-700 transition-colors"
            >
              {cancelLabel}
            </button>
            {primaryAction ? (
              primaryAction
            ) : (
              <button
                type="submit"
                disabled={!isMatch || submitting || confirmDisabled}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-rose-200 disabled:text-rose-400 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Đang xóa...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{confirmLabel}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmDeleteContextValue {
  requestDelete: (options: ConfirmDeleteRequest) => void;
}

const ConfirmDeleteContext = createContext<ConfirmDeleteContextValue | null>(null);

export function ConfirmDeleteProvider({ children }: { children: React.ReactNode }) {
  const [activeRequest, setActiveRequest] = useState<ConfirmDeleteRequest | null>(null);

  const requestDelete = useCallback((options: ConfirmDeleteRequest) => {
    setActiveRequest(options);
  }, []);

  const handleClose = useCallback(() => {
    setActiveRequest(null);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!activeRequest) return;
    await activeRequest.onConfirm();
    setActiveRequest(null);
  }, [activeRequest]);

  return (
    <ConfirmDeleteContext.Provider value={{ requestDelete }}>
      {children}
      <ConfirmDeleteModal
        open={Boolean(activeRequest)}
        title={activeRequest?.title || 'Xác nhận xóa'}
        subtitle={activeRequest?.subtitle}
        description={activeRequest?.description}
        confirmText={activeRequest?.confirmText || ''}
        confirmLabel={activeRequest?.confirmLabel}
        cancelLabel={activeRequest?.cancelLabel}
        onClose={handleClose}
        onConfirm={handleConfirm}
      />
    </ConfirmDeleteContext.Provider>
  );
}

export function useConfirmDelete(): ConfirmDeleteContextValue {
  const ctx = useContext(ConfirmDeleteContext);
  if (!ctx) {
    throw new Error('useConfirmDelete must be used inside ConfirmDeleteProvider');
  }
  return ctx;
}
