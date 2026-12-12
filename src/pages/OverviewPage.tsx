import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Home,
  Plus,
  Receipt,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  EXPENSE_CATEGORY_LABELS,
  ExpenseCategory,
  NavTab,
  Room,
  createSafeId,
  formatVND,
} from '../types';

interface OverviewPageProps {
  onNavigate: (tab: NavTab) => void;
}

export function OverviewPage({ onNavigate }: OverviewPageProps) {
  const { buildings, rooms, expenses, addExpense, deleteExpense, showToast } = useStore();
  const [selectedBuildingFilter, setSelectedBuildingFilter] = useState<string>('all');
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Expense form state
  const [expBuildingId, setExpBuildingId] = useState<string>(buildings[0]?.id || '');
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('maintenance');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState('2026-12-12');

  const stats = useMemo(() => {
    const totalRooms = rooms.length;
    const occupiedRooms = rooms.filter(
      (r) => r.status === 'occupied' || r.status === 'expiring'
    ).length;
    const vacantRooms = rooms.filter((r) => r.status === 'vacant').length;
    const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;

    const paidRooms = rooms.filter((r) => r.isPaidThisMonth);
    const totalIncome = paidRooms.reduce((sum, r) => sum + (r.paidAmount || 0), 0);
    const totalExpense = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const netProfit = totalIncome - totalExpense;

    return {
      totalRooms,
      occupiedRooms,
      vacantRooms,
      occupancyRate,
      paidCount: paidRooms.length,
      totalIncome,
      totalExpense,
      netProfit,
    };
  }, [rooms, expenses]);

  const vacantList = useMemo(() => {
    return rooms.filter((r) => {
      if (r.status !== 'vacant') return false;
      if (selectedBuildingFilter !== 'all' && r.buildingId !== selectedBuildingFilter) {
        return false;
      }
      return true;
    });
  }, [rooms, selectedBuildingFilter]);

  const buildingMap = useMemo(() => {
    const map = new Map<string, (typeof buildings)[number]>();
    buildings.forEach((b) => map.set(b.id, b));
    return map;
  }, [buildings]);

  const handleCopyListing = async (room: Room) => {
    const bld = buildingMap.get(room.buildingId);
    const listingText = [
      `CHO THUÊ PHÒNG ĐẸP ${room.code} — ${bld?.name || 'Zin Home'}`,
      `Địa chỉ: ${bld?.address || 'Trung tâm TP.HCM'}`,
      `Diện tích: ${room.area} m² (Tầng ${room.floor})`,
      `Giá thuê: ${formatVND(room.rentPrice)}/tháng`,
      `Chi phí dịch vụ: Điện ${formatVND(bld?.defaultElecPrice || 3800)}/kWh · Nước ${formatVND(bld?.defaultWaterPrice || 22000)}/m³ · Phí sinh hoạt ${formatVND(bld?.defaultServiceFee || 150000)}/tháng · Gửi xe ${formatVND(bld?.defaultParkingFee || 120000)}/xe`,
      `Mô tả: ${room.description || 'Phòng sạch đẹp, thoáng mát, giờ giấc tự do.'}`,
      `Liên hệ xem phòng trực tiếp ngay hôm nay!`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(listingText);
      setCopiedRoomId(room.id);
      showToast(`Đã sao chép tin đăng phòng ${room.code}`);
      setTimeout(() => {
        setCopiedRoomId((prev) => (prev === room.id ? null : prev));
      }, 2200);
    } catch {
      showToast('Không thể truy cập bộ nhớ tạm trên trình duyệt này');
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBuildingId = expBuildingId || buildings[0]?.id;
    if (!targetBuildingId || !expTitle.trim() || !expAmount) return;

    await addExpense({
      id: createSafeId('exp'),
      ownerId: '',
      buildingId: targetBuildingId,
      title: expTitle.trim(),
      category: expCategory,
      amount: Number(expAmount) || 0,
      expenseDate: expDate || '2026-12-12',
    });

    setExpTitle('');
    setExpAmount('');
  };

  return (
    <div className="space-y-7">
      {/* Page Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
            Tổng quan vận hành
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tỷ lệ lấp phòng, dòng tiền tháng hiện tại và các phòng sẵn sàng cho thuê.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setExpBuildingId(buildings[0]?.id || '');
            setShowExpenseModal(true);
          }}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-[#E2E8F0] hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Receipt className="w-4 h-4 text-[#0D9488]" />
          <span>Quản lý chi phí tháng</span>
        </button>
      </div>

      {/* Top KPI Cards */}
      <section aria-label="Thống kê tổng quan" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Tỷ lệ lấp phòng */}
        <div className="zin-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">Tỷ lệ lấp phòng</span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#0D9488] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p className="text-2xl sm:text-[28px] font-bold text-slate-900 tabular-nums tracking-tight">
              {stats.occupancyRate}%
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {stats.occupiedRooms}/{stats.totalRooms} phòng đang ở · Còn{' '}
              <span className="font-semibold text-[#0D9488]">{stats.vacantRooms} phòng trống</span>
            </p>
          </div>
        </div>

        {/* Card 2: Tổng thu nhập trong tháng */}
        <div className="zin-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">Tổng thu nhập tháng</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p className="text-2xl sm:text-[28px] font-bold text-slate-900 tabular-nums tracking-tight">
              {formatVND(stats.totalIncome)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Đã thu từ {stats.paidCount} phòng (tiền phòng, điện nước, dịch vụ)
            </p>
          </div>
        </div>

        {/* Card 3: Tổng chi phí trong tháng */}
        <div className="zin-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">Tổng chi phí tháng</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p className="text-2xl sm:text-[28px] font-bold text-slate-900 tabular-nums tracking-tight">
              {formatVND(stats.totalExpense)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Gồm {expenses.length} khoản chi vận hành & bảo trì
            </p>
          </div>
        </div>

        {/* Card 4: Lợi nhuận ròng */}
        <div className="zin-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-500">Lợi nhuận ròng</span>
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                stats.netProfit >= 0
                  ? 'bg-emerald-50 text-[#0D9488]'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div>
            <p
              className={`text-2xl sm:text-[28px] font-bold tabular-nums tracking-tight ${
                stats.netProfit >= 0 ? 'text-[#0D9488]' : 'text-rose-600'
              }`}
            >
              {formatVND(stats.netProfit)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              {stats.netProfit >= 0 ? 'Lãi ròng = Tổng thu trừ tổng chi' : 'Chi phí đang vượt khoản đã thu'}
            </p>
          </div>
        </div>
      </section>

      {/* Vacant Rooms Showcase */}
      <section aria-label="Danh sách phòng đang còn trống" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Phòng đang còn trống ({vacantList.length})
            </h2>
            <p className="text-sm text-slate-500">
              Sao chép nhanh tin đăng chuẩn thông tin để đăng Facebook hoặc gửi khách qua Zalo.
            </p>
          </div>

          {buildings.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setSelectedBuildingFilter('all')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedBuildingFilter === 'all'
                    ? 'bg-[#0D9488] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả tòa nhà
              </button>
              {buildings.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBuildingFilter(b.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedBuildingFilter === b.id
                      ? 'bg-[#0D9488] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {b.name.replace('Zin Home — ', '')}
                </button>
              ))}
            </div>
          )}
        </div>

        {vacantList.length === 0 ? (
          <div className="zin-card p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 text-[#0D9488] flex items-center justify-center mx-auto">
              <Home className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">
              Hiện chưa có phòng trống
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Tất cả các phòng thuộc khu vực đang chọn đều đã có khách thuê hoặc đang bảo trì.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('buildings')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition-colors"
            >
              Xem sơ đồ phòng
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {vacantList.map((room) => {
              const bld = buildingMap.get(room.buildingId);
              const isCopied = copiedRoomId === room.id;
              const imgFailed = failedImages[room.id] || !room.imageUrl;

              return (
                <article key={room.id} className="zin-card overflow-hidden flex flex-col">
                  {/* 4:3 Room Photo */}
                  <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden relative">
                    {!imgFailed ? (
                      <img
                        src={room.imageUrl}
                        alt={`Hình ảnh ${room.code} - ${bld?.name || 'Zin Home'}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [room.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-100 to-teal-50 flex flex-col items-center justify-center gap-2 text-slate-400">
                        <Building2 className="w-8 h-8 text-[#0D9488]/60" />
                        <span className="text-xs font-medium text-slate-500">
                          {room.code}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            Phòng {room.code}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {bld?.name || 'Zin Home'}
                          </p>
                        </div>
                        <span className="text-base font-bold text-[#0D9488] tabular-nums whitespace-nowrap shrink-0">
                          {formatVND(room.rentPrice)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="tabular-nums">Tầng {room.floor}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{room.area} m²</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-medium">Sẵn sàng ở ngay</span>
                      </div>

                      <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                        {room.description || 'Phòng thoáng sáng, đầy đủ tiện nghi cơ bản.'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleCopyListing(room)}
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#0D9488] hover:bg-[#0F766E] text-white'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-4 h-4" />
                            <span>Đã sao chép tin đăng</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            <span>Copy tin đăng</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Monthly Expenses Modal */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Chi phí vận hành tháng</h2>
                <p className="text-xs text-slate-500">
                  Tổng chi hiện tại:{' '}
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {formatVND(stats.totalExpense)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                aria-label="Đóng hộp thoại chi phí"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-6">
              {/* Add Expense Form */}
              <form onSubmit={handleCreateExpense} className="space-y-3 pb-5 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Thêm khoản chi mới</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tòa nhà
                    </label>
                    <select
                      value={expBuildingId || buildings[0]?.id || ''}
                      onChange={(e) => setExpBuildingId(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0D9488]"
                    >
                      {buildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Nhóm chi phí
                    </label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0D9488]"
                    >
                      {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Nội dung chi
                    </label>
                    <input
                      type="text"
                      required
                      value={expTitle}
                      onChange={(e) => setExpTitle(e.target.value)}
                      placeholder="Ví dụ: Sửa máy bơm nước, tiền rác tháng 12..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm text-slate-900 focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Số tiền (VNĐ)
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      step={1000}
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="500000"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm text-slate-900 tabular-nums focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Ngày chi
                    </label>
                    <input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] text-sm text-slate-900 focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={buildings.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ghi nhận chi phí</span>
                </button>
              </form>

              {/* Expense List */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Danh sách đã chi</h3>
                {expenses.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4 text-center">
                    Chưa có khoản chi phí nào trong tháng.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {expenses.map((exp) => {
                      const bld = buildingMap.get(exp.buildingId);
                      return (
                        <div
                          key={exp.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {exp.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {bld?.name || 'Toàn hệ thống'} · {EXPENSE_CATEGORY_LABELS[exp.category]} · {exp.expenseDate}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-semibold text-slate-900 tabular-nums">
                              {formatVND(exp.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => deleteExpense(exp.id)}
                              aria-label={`Xóa khoản chi ${exp.title}`}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
