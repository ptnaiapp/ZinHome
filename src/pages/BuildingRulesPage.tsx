import React, { useMemo } from 'react';
import { Building2, MapPin, ScrollText } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function BuildingRulesPage() {
  const { activeAccount, buildings, rooms } = useStore();

  const building = useMemo(
    () => buildings.find((b) => b.id === activeAccount.linkedBuildingId) || buildings[0] || null,
    [buildings, activeAccount.linkedBuildingId]
  );

  const room = useMemo(
    () => rooms.find((r) => r.id === activeAccount.linkedRoomId) || rooms[0] || null,
    [rooms, activeAccount.linkedRoomId]
  );

  const lines = useMemo(() => {
    const raw = (building?.houseRules || '').trim();
    if (!raw) return [];
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [building?.houseRules]);

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-clip space-y-4 sm:space-y-5">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F292E] flex items-center gap-2">
          <ScrollText className="w-5 h-5 sm:w-6 sm:h-6 text-[#0FA9B3] shrink-0" />
          <span className="truncate">Nội quy tòa nhà</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Thông tin nội quy sinh hoạt chung áp dụng cho tòa nhà bạn đang lưu trú (chỉ xem).
        </p>
      </div>

      {building ? (
        <>
          <div className="rounded-2xl border border-[#B2E5E8] bg-gradient-to-r from-[#E6F7F8] via-white to-[#FEF3C7]/35 px-4 py-4 flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-base sm:text-lg font-bold text-[#0F292E] break-words">
                  {building.name}
                </h2>
                {building.address && (
                  <p className="text-xs text-slate-600 flex items-start gap-1 break-words">
                    <MapPin className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                    <span>{building.address}</span>
                  </p>
                )}
              </div>
            </div>
            {room && (
              <span className="px-3 py-1 rounded-lg bg-white border border-[#D9EFF1] text-xs font-bold text-[#0B8A93] whitespace-nowrap">
                Phòng {room.code}
              </span>
            )}
          </div>

          <div className="zin-card p-5 sm:p-6 space-y-4 min-w-0">
            {lines.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#F4FAFB] text-slate-400 flex items-center justify-center mx-auto">
                  <ScrollText className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0F292E]">
                  Ban quản lý chưa cập nhật nội quy
                </p>
                <p className="text-xs text-slate-500">
                  Nội quy tòa nhà sẽ hiển thị tại đây ngay khi Ban quản lý đăng tải.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5 min-w-0">
                {lines.map((line, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 p-3 rounded-xl bg-[#F4FAFB]/80 border border-[#D9EFF1] min-w-0"
                  >
                    <span className="w-6 h-6 rounded-lg bg-[#0FA9B3]/15 text-[#0B8A93] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                      {idx + 1}
                    </span>
                    <p className="text-sm text-[#0F292E] leading-relaxed break-words min-w-0 flex-1">
                      {line}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <p className="rounded-xl bg-amber-50/75 border border-[#F59E0B]/30 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
              Nếu cần hỗ trợ hoặc có thắc mắc về nội quy sinh hoạt, vui lòng gửi thông tin qua mục{' '}
              <strong>Báo cáo sự cố</strong> hoặc liên hệ trực tiếp Ban quản lý tòa nhà.
            </p>
          </div>
        </>
      ) : (
        <div className="zin-card p-8 text-center space-y-2">
          <p className="text-sm font-bold text-[#0F292E]">
            Chưa tìm thấy thông tin tòa nhà liên kết
          </p>
          <p className="text-xs text-slate-500">
            Vui lòng liên hệ Ban quản lý để kiểm tra thông tin phòng của tài khoản này.
          </p>
        </div>
      )}
    </div>
  );
}
