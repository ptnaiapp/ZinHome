import React, { useState } from 'react';
import { Check, Copy, KeyRound, Phone, Plus, Trash2, UserCheck } from 'lucide-react';
import {
  RoomMember,
  StaffAccount,
  TENANT_DEFAULT_PASSWORD,
  createSafeId,
} from '../types';
import {
  LightboxState,
  MemberResidenceDraft,
  MemberResidenceFields,
} from './MemberResidenceFields';

export const VEHICLE_TYPES = [
  'Không có xe',
  'Xe tay ga',
  'Xe số',
  'Xe máy',
  'Xe điện',
  'Ô tô',
] as const;

export function createEmptyMemberDraft(isFirst: boolean): RoomMember {
  return {
    id: createSafeId('mem'),
    fullName: '',
    phone: '',
    vehicleType: 'Xe tay ga',
    licensePlate: '',
    isRepresentative: isFirst,
  };
}

interface MemberUnifiedFormProps {
  mode: 'create' | 'edit';
  index?: number;
  member: RoomMember;
  residenceDraft: MemberResidenceDraft;
  buildingId: string;
  roomId: string;
  roomCode: string;
  canEditMember: boolean;
  canViewResidence: boolean;
  canEditResidence: boolean;
  hasExistingResidence: boolean;
  isFirstMember?: boolean;
  onChangeMember: (patch: Partial<RoomMember>) => void;
  onChangeResidence: (updater: (prev: MemberResidenceDraft) => MemberResidenceDraft) => void;
  onSetRepresentative?: () => void;
  onRemove?: () => void;
  onOpenLightbox: (state: LightboxState) => void;
  onUploadingChange?: (busy: boolean) => void;
  onCancelCreate?: () => void;
  onSubmitCreate?: () => void;
  cancelLabel?: string;
  allowEmptySubmit?: boolean;
  autoFocusName?: boolean;
  saving?: boolean;
  uploading?: boolean;
  tenantAccount?: StaffAccount | null;
  accountPreviewUsername?: string;
}

export function MemberUnifiedForm({
  mode,
  index = 0,
  member,
  residenceDraft,
  buildingId,
  roomId,
  roomCode,
  canEditMember,
  canViewResidence,
  canEditResidence,
  hasExistingResidence,
  isFirstMember = false,
  onChangeMember,
  onChangeResidence,
  onSetRepresentative,
  onRemove,
  onOpenLightbox,
  onUploadingChange,
  onCancelCreate,
  onSubmitCreate,
  cancelLabel = 'Hủy',
  allowEmptySubmit = false,
  autoFocusName = true,
  saving = false,
  uploading = false,
  tenantAccount = null,
  accountPreviewUsername = '',
}: MemberUnifiedFormProps) {
  const [copiedCreds, setCopiedCreds] = useState(false);
  const isCreate = mode === 'create';
  const showRepresentative = Boolean(member.isRepresentative || (isCreate && isFirstMember));
  const noVehicle = member.vehicleType === 'Không có xe';
  const isDefaultTenantPassword =
    tenantAccount &&
    (tenantAccount.password || tenantAccount.accessCode || '') === TENANT_DEFAULT_PASSWORD;

  const handleCopyCredentials = async () => {
    if (!tenantAccount) return;
    const text = isDefaultTenantPassword
      ? `Tài khoản: ${tenantAccount.username} | Mật khẩu: ${TENANT_DEFAULT_PASSWORD}`
      : `Tài khoản: ${tenantAccount.username} (người thuê đã đổi mật khẩu)`;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedCreds(true);
      window.setTimeout(() => setCopiedCreds(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };
  const containerClass = `p-3 sm:p-3.5 rounded-xl border space-y-2.5 min-w-0 max-w-full overflow-hidden ${
    isCreate ? 'border-[#0FA9B3]/60 bg-white' : 'border-[#D9EFF1] bg-[#F4FAFB]/70'
  }`;

  const fieldsContent = (
    <>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {isCreate && !isFirstMember ? (
            <span className="text-xs font-bold text-[#0F292E] inline-flex items-center gap-1 whitespace-nowrap">
              <Plus className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
              Thành viên mới
            </span>
          ) : (
            <span className="text-xs font-bold text-slate-500 tabular-nums whitespace-nowrap">
              Thành viên #{isCreate ? 1 : index + 1}
            </span>
          )}

          {showRepresentative ? (
            <span className="text-xs font-bold text-[#0FA9B3] inline-flex items-center gap-1 whitespace-nowrap">
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              Đại diện
            </span>
          ) : !isCreate && canEditMember && onSetRepresentative ? (
            <button
              type="button"
              onClick={onSetRepresentative}
              className="text-xs font-medium text-slate-500 hover:text-[#0FA9B3] underline truncate"
            >
              Đặt làm đại diện
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isCreate ? (
            <span className="text-[11px] font-semibold text-slate-400 tabular-nums whitespace-nowrap">
              Phòng {roomCode}
            </span>
          ) : (
            <>
              {member.phone.trim() && (
                <a
                  href={`tel:${member.phone.replace(/\s+/g, '')}`}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#D9EFF1] hover:border-[#0FA9B3] text-[#0FA9B3] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Phone className="w-3 h-3 shrink-0" />
                  <span>Gọi</span>
                </a>
              )}
              {canEditMember && onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-500 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>Xóa</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Auto-created Tenant Account Preview (Create) or Credentials Badge (Edit) */}
      {isCreate && accountPreviewUsername && (
        <div className="rounded-lg border border-[#B2E5E8] bg-[#E6F7F8]/70 px-2.5 py-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs text-[#0B8A93] min-w-0">
          <KeyRound className="w-3.5 h-3.5 shrink-0 text-[#0FA9B3]" />
          <span className="truncate">
            Tự động tạo TK:{' '}
            <strong className="font-mono text-[#0F292E]">{accountPreviewUsername}</strong>
          </span>
          <span className="text-slate-500 whitespace-nowrap">
            · MK mặc định:{' '}
            <strong className="font-mono text-[#0F292E]">{TENANT_DEFAULT_PASSWORD}</strong>
          </span>
        </div>
      )}

      {!isCreate && tenantAccount && (
        <div className="rounded-lg border border-[#B2E5E8] bg-white px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <KeyRound className="w-3.5 h-3.5 shrink-0 text-[#0FA9B3]" />
            <span className="font-mono font-bold text-[#0F292E] truncate">
              @{tenantAccount.username}
            </span>
            <span
              className={`whitespace-nowrap font-medium ${
                isDefaultTenantPassword ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {isDefaultTenantPassword
                ? `MK: ${TENANT_DEFAULT_PASSWORD}`
                : 'Đã đổi mật khẩu'}
            </span>
            {tenantAccount.status === 'locked' && (
              <span className="text-rose-600 font-semibold whitespace-nowrap">· Đang khóa</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCredentials()}
            className="min-h-[28px] px-2 py-1 rounded-md border border-[#D9EFF1] hover:border-[#0FA9B3] bg-[#F4FAFB] text-[#0B8A93] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            {copiedCreds ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" />
                <span>Đã sao chép</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy TK</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Thông tin & Xe (2 columns on both mobile & desktop) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Họ và tên {canEditMember ? '*' : ''}
          </label>
          <input
            type="text"
            required={isCreate && !allowEmptySubmit}
            autoFocus={isCreate && autoFocusName}
            disabled={!canEditMember}
            value={member.fullName}
            onChange={(e) => onChangeMember({ fullName: e.target.value })}
            placeholder="Nguyễn Văn A"
            className="w-full min-w-0 max-w-full min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>
        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Số điện thoại
          </label>
          <input
            type="tel"
            disabled={!canEditMember}
            value={member.phone}
            onChange={(e) => onChangeMember({ phone: e.target.value })}
            placeholder="09xx xxx xxx"
            className="w-full min-w-0 max-w-full min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>
        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Loại xe
          </label>
          <select
            disabled={!canEditMember}
            value={member.vehicleType || 'Không có xe'}
            onChange={(e) =>
              onChangeMember({
                vehicleType: e.target.value,
                licensePlate: e.target.value === 'Không có xe' ? '' : member.licensePlate,
              })
            }
            className="w-full min-w-0 max-w-full min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white disabled:bg-slate-100 text-xs sm:text-sm focus:outline-none focus:border-[#0FA9B3]"
          >
            {VEHICLE_TYPES.map((vt) => (
              <option key={vt} value={vt}>
                {vt}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label className="block text-[11px] sm:text-xs font-semibold text-slate-600 truncate leading-tight mb-1">
            Biển số xe
          </label>
          <input
            type="text"
            value={member.licensePlate}
            disabled={!canEditMember || noVehicle}
            onChange={(e) => onChangeMember({ licensePlate: e.target.value.toUpperCase() })}
            placeholder={noVehicle ? 'Không có xe' : '59B1-123.45'}
            className="w-full min-w-0 max-w-full min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#D9EFF1] bg-white text-xs sm:text-sm font-mono uppercase disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-[#0FA9B3]"
          />
        </div>
      </div>

      {/* Tạm trú & Giấy tờ (inline) */}
      {canViewResidence && (
        <MemberResidenceFields
          memberId={member.id}
          memberName={member.fullName}
          memberPhone={member.phone}
          buildingId={buildingId}
          roomId={roomId}
          roomCode={roomCode}
          draft={residenceDraft}
          hasExistingRecord={hasExistingResidence}
          canEdit={canEditResidence}
          onChange={onChangeResidence}
          onOpenLightbox={onOpenLightbox}
          onUploadingChange={onUploadingChange}
        />
      )}

      {isCreate && (
        <div className="pt-2 border-t border-[#D9EFF1] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onCancelCreate}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="min-h-[42px] px-4 sm:px-5 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>
              {saving
                ? 'Đang lưu...'
                : uploading
                  ? 'Đang nén ảnh...'
                  : 'Lưu thành viên & Tạm trú'}
            </span>
          </button>
        </div>
      )}
    </>
  );

  if (isCreate) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmitCreate?.();
        }}
        className={containerClass}
      >
        {fieldsContent}
      </form>
    );
  }

  return <div className={containerClass}>{fieldsContent}</div>;
}
