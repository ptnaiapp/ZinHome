import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Loader2, Trash2, X } from 'lucide-react';

export interface BulkDeleteItem {
  id: string;
  label: string;
  sublabel?: string;
}

export interface BulkDeleteConfirmModalProps {
  open: boolean;
  title?: string;
  entityLabel?: string;
  items: BulkDeleteItem[];
  note?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmDisabled?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

async function copyCodeWithFallback(text: string): Promise<boolean> {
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

export function BulkDeleteConfirmModal({
  open,
  title = 'Xác nhận xóa hàng loạt',
  entityLabel = 'mục',
  items,
  note,
  confirmLabel = 'Xác nhận xóa',
  cancelLabel = 'Hủy',
  confirmDisabled = false,
  onClose,
  onConfirm,
}: BulkDeleteConfirmModalProps) {
  const [inputValue, setInputValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const count = items.length;
  const verificationCode = useMemo(() => {
    if (count === 1) return (items[0]?.label || '').trim();
    if (count >= 2) return `XOA ${count}`;
    return '';
  }, [count, items]);

  const trimmedInput = inputValue.trim();
  const isMatch = verificationCode.length > 0 && trimmedInput === verificationCode;
  const hasMismatch = trimmedInput.length > 0 && !isMatch;

  useEffect(() => {
    if (!open) return;
    setInputValue('');
    setCopied(false);
    setSubmitting(false);
    setErrorMsg('');

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [open, verificationCode]);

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

  const handleCopyCode = async () => {
    if (!verificationCode) return;
    const ok = await copyCodeWithFallback(verificationCode);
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
    if (!isMatch || submitting || confirmDisabled || count === 0) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await onConfirm();
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể xóa dữ liệu lúc này. Vui lòng thử lại.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-[#0F292E]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-x-hidden"
      onClick={() => {
        if (!submitting) onClose();
      }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="bulk-delete-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg max-w-full rounded-t-2xl sm:rounded-2xl border border-rose-200 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Red Warning Header */}
        <div className="px-4 sm:px-5 py-4 bg-rose-50/90 border-b border-rose-200 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-100 border border-rose-300 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h2
                id="bulk-delete-modal-title"
                className="text-base font-bold text-rose-900 leading-snug break-words"
              >
                {title}
              </h2>
              <p className="text-xs font-semibold text-rose-700 mt-0.5 tabular-nums">
                Sắp xóa vĩnh viễn {count} {entityLabel} đã chọn
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Đóng hộp thoại xác nhận xóa"
            className="min-h-[36px] min-w-[36px] rounded-xl text-rose-500 hover:bg-rose-100 disabled:opacity-50 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 space-y-4 overflow-y-auto overflow-x-hidden flex-1 min-w-0"
        >
          {/* Warning banner */}
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800 leading-relaxed min-w-0">
            <Trash2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="min-w-0 break-words">
              <strong>Cảnh báo:</strong> Thao tác này sẽ xóa dữ liệu trực tiếp trên Cloud Firestore
              và <strong>không thể hoàn tác</strong>.
            </div>
          </div>

          {note && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed break-words">
              {note}
            </div>
          )}

          {/* Scrollable List of Selected Items */}
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-bold text-[#0F292E] tabular-nums">
              Danh sách {entityLabel} sẽ xóa ({count}):
            </p>
            <ul className="max-h-40 sm:max-h-44 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50/40 divide-y divide-rose-100">
              {items.map((item, idx) => (
                <li
                  key={`${item.id}_${idx}`}
                  className="px-3 py-2 flex items-start gap-2 text-xs min-w-0"
                >
                  <span className="text-[11px] font-bold text-rose-500 tabular-nums shrink-0 mt-px">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#0F292E] break-words leading-snug">
                      {item.label}
                    </p>
                    {item.sublabel && (
                      <p className="text-[11px] text-slate-500 break-words mt-0.5">
                        {item.sublabel}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Verification Code Box + Copy Button */}
          <div className="space-y-2.5 min-w-0">
            <div className="rounded-xl bg-[#F4FAFB] border border-[#B2E5E8] p-3 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <p className="text-xs font-semibold text-slate-700 leading-snug">
                  Nhập chính xác mã xác thực bên dưới để mở khóa nút <strong>{confirmLabel}</strong>:
                </p>
                <div className="inline-flex items-center gap-1.5 max-w-full min-w-0">
                  <span className="font-mono text-xs sm:text-sm font-bold text-rose-700 bg-white border border-rose-200 px-2.5 py-1 rounded-lg select-all break-all min-w-0">
                    {verificationCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    title="Sao chép mã xác thực"
                    aria-label="Sao chép mã xác thực"
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition-colors ${
                      copied
                        ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B8A93]'
                        : 'bg-white border-[#D9EFF1] text-slate-700 hover:border-[#0FA9B3] hover:text-[#0B8A93]'
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Đã copy</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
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
                placeholder={`Nhập hoặc dán "${verificationCode}" để xác nhận...`}
                aria-label="Nhập mã xác thực xóa"
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-medium text-[#0F292E] bg-white focus:outline-none transition-colors disabled:bg-slate-50 ${
                  isMatch
                    ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                    : hasMismatch
                      ? 'border-rose-400 focus:border-rose-500'
                      : 'border-[#D9EFF1] focus:border-[#0FA9B3]'
                }`}
              />
              {isMatch ? (
                <p className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Mã khớp chính xác — bạn có thể bấm {confirmLabel}.</span>
                </p>
              ) : hasMismatch ? (
                <p className="text-[11px] font-medium text-rose-600">
                  Mã chưa khớp chính xác (phân biệt chữ hoa/thường và dấu).
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Gợi ý: bấm nút <strong>Copy</strong> rồi dán trực tiếp vào ô trên.
                </p>
              )}
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 break-words">
              {errorMsg}
            </p>
          )}

          {/* Footer Buttons */}
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-1 pb-safe">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] disabled:opacity-50 text-sm font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>{cancelLabel}</span>
            </button>
            <button
              type="submit"
              disabled={!isMatch || submitting || confirmDisabled || count === 0}
              className="min-h-[44px] sm:min-h-[42px] px-4 sm:px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-rose-200 disabled:text-rose-400 disabled:cursor-not-allowed text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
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
          </div>
        </form>
      </div>
    </div>
  );
}
