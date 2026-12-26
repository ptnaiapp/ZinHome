import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Power,
  Rocket,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  CapitalProject,
  formatDateDdMmYy,
  formatVND,
} from '../types';
import { useConfirmDelete } from './ConfirmDeleteModal';

function formatGrouped(n: number): string {
  const safe = Math.max(0, Math.round(Number(n) || 0));
  return safe > 0 ? safe.toLocaleString('vi-VN') : '';
}

function parseGrouped(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  return digits ? Math.max(0, Number(digits) || 0) : 0;
}

interface AdminCapitalProjectsModalProps {
  open: boolean;
  onClose: () => void;
}

export function AdminCapitalProjectsModal({
  open,
  onClose,
}: AdminCapitalProjectsModalProps) {
  const {
    allBuildings,
    capitalProjects,
    capitalRegistrations,
    capitalCloudError,
    saveCapitalProject,
    toggleCapitalProjectActive,
    deleteCapitalProject,
    approveCapitalRegistration,
    rejectCapitalRegistration,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  const [tab, setTab] = useState<'registrations' | 'projects'>('registrations');
  const [editing, setEditing] = useState<CapitalProject | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [totalTarget, setTotalTarget] = useState('');
  const [raisedAmount, setRaisedAmount] = useState('');
  const [deadline, setDeadline] = useState('');
  const [expectedReturnNote, setExpectedReturnNote] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [linkedBuildingId, setLinkedBuildingId] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyRegId, setBusyRegId] = useState<string | null>(null);

  const pendingCount = useMemo(
    () => capitalRegistrations.filter((r) => r.status === 'pending').length,
    [capitalRegistrations]
  );

  if (!open) return null;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setLocation('');
    setImageUrl('');
    setTotalTarget('');
    setRaisedAmount('');
    setDeadline('');
    setExpectedReturnNote('');
    setBankName('');
    setBankAccountNumber('');
    setBankAccountHolder('');
    setLinkedBuildingId('');
    setActive(true);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (p: CapitalProject) => {
    setEditing(p);
    setName(p.name);
    setLocation(p.location);
    setImageUrl(p.imageUrl || '');
    setTotalTarget(formatGrouped(p.totalTargetCapital));
    setRaisedAmount(formatGrouped(p.raisedAmount));
    setDeadline(p.deadline || '');
    setExpectedReturnNote(p.expectedReturnNote || '');
    setBankName(p.bankName || '');
    setBankAccountNumber(p.bankAccountNumber || '');
    setBankAccountHolder(p.bankAccountHolder || '');
    setLinkedBuildingId(p.linkedBuildingId || '');
    setActive(p.active);
    setFormError(null);
    setShowForm(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const res = await saveCapitalProject({
      id: editing?.id,
      name,
      location,
      imageUrl: imageUrl || undefined,
      totalTargetCapital: parseGrouped(totalTarget),
      raisedAmount: parseGrouped(raisedAmount),
      deadline,
      expectedReturnNote,
      bankName,
      bankAccountNumber,
      bankAccountHolder,
      linkedBuildingId: linkedBuildingId || undefined,
      active,
    });
    setSaving(false);
    if (!res.ok) {
      setFormError(res.error || 'Không thể lưu dự án.');
      return;
    }
    setShowForm(false);
  };

  const handleApprove = async (regId: string) => {
    setBusyRegId(regId);
    await approveCapitalRegistration(regId);
    setBusyRegId(null);
  };

  const handleReject = async (regId: string) => {
    setBusyRegId(regId);
    await rejectCapitalRegistration(regId);
    setBusyRegId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F292E]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b border-[#D9EFF1] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
              <Rocket className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#0F292E] truncate">
                Dự án gọi vốn & Duyệt góp vốn online
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Quản lý dự án hiển thị trên Cổng Cổ đông và duyệt yêu cầu góp vốn mới.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-500 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 pt-3 flex items-center justify-between gap-2 border-b border-[#D9EFF1]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTab('registrations');
                setShowForm(false);
              }}
              className={`pb-2.5 px-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === 'registrations'
                  ? 'border-[#0FA9B3] text-[#0B8A93]'
                  : 'border-transparent text-slate-500'
              }`}
            >
              Duyệt đăng ký ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('projects')}
              className={`pb-2.5 px-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === 'projects'
                  ? 'border-[#0FA9B3] text-[#0B8A93]'
                  : 'border-transparent text-slate-500'
              }`}
            >
              Dự án ({capitalProjects.length})
            </button>
          </div>
          {tab === 'projects' && !showForm && (
            <button
              type="button"
              onClick={openCreate}
              className="mb-2 min-h-[34px] px-3 rounded-xl bg-[#0FA9B3] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dự án</span>
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
          {capitalCloudError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <span>{capitalCloudError}</span>
            </div>
          )}

          {tab === 'registrations' && (
            capitalRegistrations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D9EFF1] p-8 text-center text-xs text-slate-500">
                Chưa có yêu cầu đăng ký góp vốn online nào từ cổ đông.
              </div>
            ) : (
              <div className="space-y-2.5">
                {capitalRegistrations.map((reg) => {
                  const busy = busyRegId === reg.id;
                  return (
                    <div
                      key={reg.id}
                      className="rounded-xl border border-[#D9EFF1] p-3.5 space-y-2 bg-white"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F292E] truncate">
                            {reg.fullName} <span className="text-xs font-normal text-slate-500">(@{reg.username})</span>
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            Dự án: <strong className="text-[#0F292E]">{reg.projectName}</strong>
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                            reg.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : reg.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-[#B45309] border-amber-200'
                          }`}
                        >
                          {reg.status === 'approved' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : reg.status === 'rejected' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {reg.status === 'approved'
                            ? 'Đã duyệt'
                            : reg.status === 'rejected'
                              ? 'Đã từ chối'
                              : 'Chờ duyệt'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-sm font-bold text-[#0B8A93] tabular-nums">
                          {formatVND(reg.amount)}
                        </span>
                        <span className="text-slate-500">
                          {formatDateDdMmYy(reg.createdAt)} · CK: <strong>{reg.transferContent}</strong>
                        </span>
                      </div>
                      {(reg.payoutFrequencyNote || reg.note) && (
                        <p className="text-xs text-slate-600 bg-[#F4FAFB] rounded-lg px-2.5 py-1.5">
                          {[reg.payoutFrequencyNote, reg.note].filter(Boolean).join(' — ')}
                        </p>
                      )}

                      {reg.status === 'pending' && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApprove(reg.id)}
                            className="flex-1 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Duyệt & cộng vốn</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReject(reg.id)}
                            className="min-h-[38px] px-4 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50 text-xs font-semibold"
                          >
                            Từ chối
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}

          {tab === 'projects' && showForm && (
            <form onSubmit={handleSaveProject} className="space-y-3 rounded-2xl border border-[#B2E5E8] bg-[#F4FAFB]/50 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F292E]">
                  {editing ? 'Chỉnh sửa dự án' : 'Tạo dự án gọi vốn mới'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-[#0F292E]"
                >
                  Đóng form
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Tên dự án *</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Zin Home — Lê Văn Sỹ"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Địa chỉ / Khu vực</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="VD: Quận 3, TP.HCM"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Tổng vốn dự kiến (VNĐ) *</label>
                  <input
                    required
                    inputMode="numeric"
                    value={totalTarget}
                    onChange={(e) => setTotalTarget(formatGrouped(parseGrouped(e.target.value)))}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Đã huy động (VNĐ)</label>
                  <input
                    inputMode="numeric"
                    value={raisedAmount}
                    onChange={(e) => setRaisedAmount(formatGrouped(parseGrouped(e.target.value)))}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Hạn nhận vốn</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Gắn tòa nhà (tự cộng vốn khi duyệt)</label>
                  <select
                    value={linkedBuildingId}
                    onChange={(e) => setLinkedBuildingId(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  >
                    <option value="">-- Chưa gắn tòa nhà --</option>
                    {allBuildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#0F292E]">Chính sách / Lợi nhuận kỳ vọng</label>
                  <input
                    value={expectedReturnNote}
                    onChange={(e) => setExpectedReturnNote(e.target.value)}
                    placeholder="VD: Chia lợi nhuận theo tỷ lệ vốn góp hoặc lãi cố định theo thỏa thuận"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#0F292E]">Link ảnh minh họa (tùy chọn)</label>
                  <input
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Ngân hàng nhận vốn</label>
                  <input
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="VD: Vietcombank"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Số tài khoản</label>
                  <input
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#0F292E]">Chủ tài khoản</label>
                  <input
                    value={bankAccountHolder}
                    onChange={(e) => setBankAccountHolder(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F292E]">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-[#0FA9B3] text-[#0FA9B3]"
                />
                <span>Đang mở nhận vốn trên Cổng Cổ đông</span>
              </label>

              {formError && (
                <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 min-h-[40px] rounded-xl border border-[#D9EFF1] bg-white text-xs font-semibold text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[40px] rounded-xl bg-[#0FA9B3] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'Đang lưu...' : editing ? 'Lưu cập nhật' : 'Tạo dự án'}
                </button>
              </div>
            </form>
          )}

          {tab === 'projects' && !showForm && (
            capitalProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D9EFF1] p-8 text-center text-xs text-slate-500">
                Chưa có dự án gọi vốn nào. Bấm "Thêm dự án" để mở đợt gọi vốn mới cho cổ đông.
              </div>
            ) : (
              <div className="space-y-2.5">
                {capitalProjects.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-[#D9EFF1] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#0F292E] truncate">{p.name}</p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            p.active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {p.active ? 'Đang mở' : 'Tạm đóng'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatVND(p.raisedAmount)} / {formatVND(p.totalTargetCapital)}
                        {p.deadline ? ` · Hạn: ${formatDateDdMmYy(p.deadline)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="min-h-[34px] px-2.5 rounded-xl border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        title={p.active ? 'Tạm đóng dự án' : 'Mở lại dự án'}
                        onClick={() => void toggleCapitalProjectActive(p.id, !p.active)}
                        className="min-h-[34px] w-9 rounded-xl border border-amber-200 text-[#B45309] flex items-center justify-center"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Xóa dự án"
                        onClick={() =>
                          requestDelete({
                            title: 'Xóa dự án gọi vốn',
                            subtitle: p.name,
                            description: 'Dự án sẽ bị gỡ khỏi Cổng Cổ đông.',
                            confirmText: p.name,
                            onConfirm: async () => {
                              await deleteCapitalProject(p.id);
                            },
                          })
                        }
                        className="min-h-[34px] w-9 rounded-xl border border-rose-200 text-rose-600 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
