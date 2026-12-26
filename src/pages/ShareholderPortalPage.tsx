import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Shareholder2PaybackSchedule } from '../types';
import { Shareholder2ScheduleEditor } from '../components/Shareholder2ScheduleEditor';
import { createDefaultShareholder2Schedule, getScheduleTotals } from '../lib/shareholder2Schedule';
import {
  AlertCircle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MapPin,
  PieChart as PieChartIcon,
  Plus,
  Rocket,
  Search,
  Trash2,
  TrendingUp,
  Unlock,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useStore } from '../context/StoreContext';
import {
  ACCOUNT_ROLE_META,
  AccountStatus,
  CapitalProject,
  CapitalRegistration,
  DEFAULT_MIN_REPORT_MONTH,
  StaffAccount,
  canAccountManageShareholder2,
  getAllowedManagedShareholderRoles,
  formatDateDdMmYy,
  formatVND,
} from '../types';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';

const CHART_COLORS = [
  '#0FA9B3',
  '#F59E0B',
  '#0B8A93',
  '#10B981',
  '#6366F1',
  '#EC4899',
  '#14B8A6',
  '#F97316',
];

function formatGrouped(n: number): string {
  const safe = Math.max(0, Math.round(Number(n) || 0));
  return safe > 0 ? safe.toLocaleString('vi-VN') : '';
}

function parseGrouped(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Math.max(0, Number(digits) || 0);
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return DEFAULT_MIN_REPORT_MONTH;
  const d = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  return `T${match[2]}/${match[1]}`;
}

function formatShortMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  return `T${match[2]}/${match[1].slice(2)}`;
}

function formatCompactVND(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const num = abs / 1_000_000_000;
    return `${sign}${num.toLocaleString('vi-VN', { maximumFractionDigits: num >= 10 ? 0 : 1 })}tỷ`;
  }
  if (abs >= 1_000_000) {
    const num = abs / 1_000_000;
    return `${sign}${num.toLocaleString('vi-VN', { maximumFractionDigits: num >= 10 ? 0 : 1 })}tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

function formatPct(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0%';
  return `${value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;
}

function formatPct2(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0%';
  const rounded = Math.round(value * 100) / 100;
  return `${rounded.toLocaleString('vi-VN', {
    minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}%`;
}

function getCurrentOperatingMonth(): string {
  const now = new Date();
  const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return cur >= DEFAULT_MIN_REPORT_MONTH ? cur : DEFAULT_MIN_REPORT_MONTH;
}

export type ShareholderPortalView = 'report' | 'projects' | 'team';

interface ShareholderPortalPageProps {
  view: ShareholderPortalView;
}

export function ShareholderPortalPage({ view }: ShareholderPortalPageProps) {
  const {
    activeAccount,
    myShareholderContributions,
    myShareholderPayoutHistory,
    capitalProjects,
    capitalRegistrations,
    capitalCloudError,
    submitCapitalRegistration,
    managedShareholder2Accounts,
    saveShareholder2Account,
    toggleShareholder2Status,
    deleteShareholder2Account,
    showToast,
  } = useStore();
  const { requestDelete } = useConfirmDelete();

  // ---- TAB 1: REPORT STATE ----
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [periodMode, setPeriodMode] = useState<'month' | 'all'>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentOperatingMonth());
  const hasAutoSelectedMonthRef = React.useRef(false);
  const [activeChartTab, setActiveChartTab] = useState<'payback' | 'monthly' | 'structure'>('payback');

  // Unique buildings where the logged-in user personally holds capital
  const myBuildings = useMemo(() => {
    const map = new Map<
      string,
      {
        buildingId: string;
        buildingName: string;
        shortName: string;
        totalAmount: number;
        percentage: number;
        earliestStart: string;
      }
    >();
    for (const c of myShareholderContributions) {
      const pct = Math.max(0, Number(c.percentage) || 0);
      const existing = map.get(c.buildingId);
      if (existing) {
        existing.totalAmount += c.contributedAmount;
        existing.percentage = Math.round((existing.percentage + pct) * 100) / 100;
        if (c.startMonth && (!existing.earliestStart || c.startMonth < existing.earliestStart)) {
          existing.earliestStart = c.startMonth;
        }
      } else {
        map.set(c.buildingId, {
          buildingId: c.buildingId,
          buildingName: c.buildingName,
          shortName: c.buildingName.replace('Zin Home — ', '').trim(),
          totalAmount: c.contributedAmount,
          percentage: Math.round(pct * 100) / 100,
          earliestStart: c.startMonth || '',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  }, [myShareholderContributions]);

  const effectiveBuildingId = useMemo(() => {
    if (selectedBuildingId === 'all') return 'all';
    return myBuildings.some((b) => b.buildingId === selectedBuildingId)
      ? selectedBuildingId
      : 'all';
  }, [selectedBuildingId, myBuildings]);

  const filteredContributions = useMemo(() => {
    if (effectiveBuildingId === 'all') return myShareholderContributions;
    return myShareholderContributions.filter((c) => c.buildingId === effectiveBuildingId);
  }, [myShareholderContributions, effectiveBuildingId]);

  const myTotalCapital = useMemo(
    () => filteredContributions.reduce((sum, c) => sum + c.contributedAmount, 0),
    [filteredContributions]
  );

  const earliestStartMonth = useMemo(() => {
    const starts = filteredContributions.map((c) => c.startMonth).filter(Boolean).sort();
    return starts[0] || '';
  }, [filteredContributions]);

  const historyByBuilding = useMemo(() => {
    if (effectiveBuildingId === 'all') return myShareholderPayoutHistory;
    return myShareholderPayoutHistory.filter((row) => row.buildingId === effectiveBuildingId);
  }, [myShareholderPayoutHistory, effectiveBuildingId]);

  const realizedHistoryByBuilding = useMemo(
    () => historyByBuilding.filter((row) => !row.isUpcoming),
    [historyByBuilding]
  );

  // Default to latest active period with real data on initial load
  React.useEffect(() => {
    if (hasAutoSelectedMonthRef.current) return;
    if (myShareholderPayoutHistory.length === 0) return;
    const realizedMonths = myShareholderPayoutHistory
      .filter((r) => !r.isUpcoming)
      .map((r) => r.monthKey)
      .sort((a, b) => b.localeCompare(a));
    if (realizedMonths.length > 0) {
      setSelectedMonth(realizedMonths[0]);
      hasAutoSelectedMonthRef.current = true;
    } else {
      const anyMonths = myShareholderPayoutHistory
        .map((r) => r.monthKey)
        .sort((a, b) => a.localeCompare(b));
      if (anyMonths.length > 0) {
        setSelectedMonth(anyMonths[0]);
        hasAutoSelectedMonthRef.current = true;
      }
    }
  }, [myShareholderPayoutHistory]);

  const filteredHistory = useMemo(() => {
    if (periodMode === 'all') return historyByBuilding;
    return historyByBuilding.filter((row) => row.monthKey === selectedMonth);
  }, [historyByBuilding, periodMode, selectedMonth]);

  const realizedFilteredHistory = useMemo(
    () => filteredHistory.filter((row) => !row.isUpcoming),
    [filteredHistory]
  );

  const periodProfit = useMemo(
    () => realizedFilteredHistory.reduce((sum, row) => sum + row.shareAmount, 0),
    [realizedFilteredHistory]
  );

  const activePeriodMonthsCount = useMemo(() => {
    const set = new Set(realizedFilteredHistory.map((r) => r.monthKey));
    return Math.max(1, set.size);
  }, [realizedFilteredHistory]);

  const monthlyReturnPct = useMemo(() => {
    if (myTotalCapital <= 0 || realizedFilteredHistory.length === 0) return 0;
    const avgMonthlyProfit =
      periodMode === 'month' ? periodProfit : periodProfit / activePeriodMonthsCount;
    return Math.round((avgMonthlyProfit / myTotalCapital) * 10000) / 100;
  }, [myTotalCapital, realizedFilteredHistory.length, periodMode, periodProfit, activePeriodMonthsCount]);

  const paidRowsByBuilding = useMemo(
    () => realizedHistoryByBuilding.filter((row) => row.status === 'paid'),
    [realizedHistoryByBuilding]
  );

  const totalPaidCumulative = useMemo(
    () => paidRowsByBuilding.reduce((sum, row) => sum + row.shareAmount, 0),
    [paidRowsByBuilding]
  );

  const paidMonthsCount = useMemo(
    () => new Set(paidRowsByBuilding.map((r) => r.monthKey)).size,
    [paidRowsByBuilding]
  );

  const paybackPct = useMemo(() => {
    if (myTotalCapital <= 0) return 0;
    return Math.round((totalPaidCumulative / myTotalCapital) * 10000) / 100;
  }, [myTotalCapital, totalPaidCumulative]);

  const paybackBarWidth = Math.max(0, Math.min(100, paybackPct));

  // Chronological monthly series for ComposedChart (Theo tháng) & AreaChart (Hoàn vốn) — strictly realized periods only
  const monthlySeries = useMemo(() => {
    const map = new Map<string, { monthKey: string; profit: number; paidAmount: number; capital: number }>();
    for (const row of realizedHistoryByBuilding) {
      const existing = map.get(row.monthKey);
      if (existing) {
        existing.profit += row.shareAmount;
        if (row.status === 'paid') existing.paidAmount += row.shareAmount;
        existing.capital += row.contributedAmount;
      } else {
        map.set(row.monthKey, {
          monthKey: row.monthKey,
          profit: row.shareAmount,
          paidAmount: row.status === 'paid' ? row.shareAmount : 0,
          capital: row.contributedAmount,
        });
      }
    }
    const sorted = Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    let runningPaid = 0;
    return sorted.map((m) => {
      runningPaid += m.paidAmount;
      const baseCap = m.capital > 0 ? m.capital : myTotalCapital;
      const yieldPct = baseCap > 0 ? Math.round((m.profit / baseCap) * 10000) / 100 : 0;
      return {
        monthKey: m.monthKey,
        label: formatShortMonthLabel(m.monthKey),
        profit: m.profit,
        yieldPct,
        paidCumulative: runningPaid,
      };
    });
  }, [realizedHistoryByBuilding, myTotalCapital]);

  const maxPaybackChartY = useMemo(() => {
    const maxCum = monthlySeries.reduce((mx, d) => Math.max(mx, d.paidCumulative), 0);
    return Math.max(myTotalCapital, maxCum, 1);
  }, [monthlySeries, myTotalCapital]);

  // Donut chart data: all buildings = capital share per building; single building = recovered vs remaining capital
  const pieData = useMemo(() => {
    if (effectiveBuildingId === 'all') {
      return myBuildings
        .filter((b) => b.totalAmount > 0)
        .map((b) => ({
          name: b.shortName,
          value: b.totalAmount,
        }));
    }
    const recovered = Math.max(0, Math.min(totalPaidCumulative, myTotalCapital));
    const remaining = Math.max(0, myTotalCapital - recovered);
    const items: Array<{ name: string; value: number }> = [];
    if (recovered > 0) {
      items.push({ name: 'Vốn đã thu hồi', value: recovered });
    }
    if (remaining > 0) {
      items.push({ name: 'Vốn còn lại', value: remaining });
    }
    return items;
  }, [effectiveBuildingId, myBuildings, totalPaidCumulative, myTotalCapital]);

  const pieTotal = useMemo(
    () => pieData.reduce((sum, item) => sum + item.value, 0),
    [pieData]
  );

  // Per-building summary for compact interactive contributions table
  const buildingContributionRows = useMemo(() => {
    const paidByBuilding = new Map<string, number>();
    for (const row of myShareholderPayoutHistory) {
      if (row.status === 'paid') {
        paidByBuilding.set(row.buildingId, (paidByBuilding.get(row.buildingId) || 0) + row.shareAmount);
      }
    }
    return myBuildings.map((b) => {
      const paid = paidByBuilding.get(b.buildingId) || 0;
      const pct = b.totalAmount > 0 ? Math.round((paid / b.totalAmount) * 10000) / 100 : 0;
      return {
        buildingId: b.buildingId,
        shortName: b.shortName,
        capital: b.totalAmount,
        ownershipPct: b.percentage,
        paidCumulative: paid,
        paybackPct: pct,
      };
    });
  }, [myBuildings, myShareholderPayoutHistory]);

  const handleExportExcel = () => {
    if (filteredHistory.length === 0) {
      showToast('Chưa có lịch sử nhận lãi để xuất Excel.');
      return;
    }
    const rows = filteredHistory.map((item, idx) => {
      const yieldPct =
        item.contributedAmount > 0
          ? Math.round((item.shareAmount / item.contributedAmount) * 10000) / 100
          : 0;
      return {
        STT: idx + 1,
        Kỳ: formatMonthLabel(item.monthKey),
        'Tòa nhà': item.buildingName,
        'Vốn góp (VNĐ)': item.contributedAmount,
        'Thực lãnh (VNĐ)': item.isUpcoming ? 0 : item.shareAmount,
        '%/tháng': item.isUpcoming ? 0 : yieldPct,
        'Ngày chi trả': item.paidAt ? formatDateDdMmYy(item.paidAt) : '',
        'Trạng thái': item.isUpcoming
          ? 'Chưa tới kỳ'
          : item.status === 'paid'
            ? 'Đã chi trả'
            : 'Chờ chi trả',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BaoCaoGopVon');
    const suffix = periodMode === 'all' ? 'tat_ca_ky' : selectedMonth;
    XLSX.writeFile(wb, `ZinHome_BaoCaoGopVon_${activeAccount.username}_${suffix}.xlsx`);
    showToast('Đã xuất báo cáo Excel (.xlsx)');
  };

  // ---- TAB 2: PROJECTS STATE ----
  const openProjects = useMemo(
    () => capitalProjects.filter((p) => p.active),
    [capitalProjects]
  );
  const [registerProject, setRegisterProject] = useState<CapitalProject | null>(null);
  const [regAmountInput, setRegAmountInput] = useState('');
  const [regPayoutNote, setRegPayoutNote] = useState('Nhận lãi hàng tháng');
  const [regNote, setRegNote] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [submittedReg, setSubmittedReg] = useState<CapitalRegistration | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('Đã sao chép');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      showToast('Không thể sao chép tự động, vui lòng bôi đen sao chép.');
    }
  };

  const handleOpenRegister = (project: CapitalProject) => {
    setRegisterProject(project);
    setRegAmountInput('');
    setRegPayoutNote('Nhận lãi hàng tháng');
    setRegNote('');
    setRegError(null);
    setSubmittedReg(null);
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerProject) return;
    const amount = parseGrouped(regAmountInput);
    if (amount <= 0) {
      setRegError('Vui lòng nhập số tiền góp vốn hợp lệ.');
      return;
    }
    setRegSubmitting(true);
    setRegError(null);
    const res = await submitCapitalRegistration({
      projectId: registerProject.id,
      amount,
      payoutFrequencyNote: regPayoutNote,
      note: regNote,
    });
    setRegSubmitting(false);
    if (!res.ok) {
      setRegError(res.error || 'Không thể gửi đăng ký góp vốn.');
      return;
    }
    if (res.registration) {
      setSubmittedReg(res.registration);
    }
  };

  // ---- TAB 4: SUB-SHAREHOLDER MANAGEMENT STATE (Cổ đông 1 & Cổ đông 2) ----
  const canManageSh2 = canAccountManageShareholder2(activeAccount);
  const allowedManagedRoles = useMemo(
    () => getAllowedManagedShareholderRoles(activeAccount),
    [activeAccount]
  );
  const canManageBothSubRoles =
    allowedManagedRoles.includes('shareholder_1') &&
    allowedManagedRoles.includes('shareholder_2');
  const managedScopeLabel = canManageBothSubRoles ? 'Cổ đông 1 & 2' : 'Cổ đông 2';

  const [teamSearch, setTeamSearch] = useState('');
  const [teamRoleFilter, setTeamRoleFilter] = useState<'all' | 'shareholder_1' | 'shareholder_2'>('all');
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffAccount | null>(null);
  const [mRole, setMRole] = useState<'shareholder_1' | 'shareholder_2'>('shareholder_2');
  const [mFullName, setMFullName] = useState('');
  const [mUsername, setMUsername] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mPassword, setMPassword] = useState('');
  const [mShowPass, setMShowPass] = useState(false);
  const [mStatus, setMStatus] = useState<AccountStatus>('active');
  const [mNote, setMNote] = useState('');
  const [mSchedule, setMSchedule] = useState<Shareholder2PaybackSchedule | undefined>(undefined);
  const [mError, setMError] = useState<string | null>(null);
  const [mSaving, setMSaving] = useState(false);

  const filteredSh2Accounts = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return managedShareholder2Accounts.filter((a) => {
      if (canManageBothSubRoles && teamRoleFilter !== 'all' && a.role !== teamRoleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.username.toLowerCase().includes(q) ||
        (a.phone || '').includes(q)
      );
    });
  }, [managedShareholder2Accounts, teamSearch, canManageBothSubRoles, teamRoleFilter]);

  const openCreateMember = () => {
    const defaultRole: 'shareholder_1' | 'shareholder_2' = canManageBothSubRoles
      ? 'shareholder_1'
      : 'shareholder_2';
    setEditingMember(null);
    setMRole(defaultRole);
    setMFullName('');
    setMUsername('');
    setMPhone('');
    setMEmail('');
    setMPassword('');
    setMShowPass(false);
    setMStatus('active');
    setMNote('');
    setMSchedule(defaultRole === 'shareholder_1' ? createDefaultShareholder2Schedule() : undefined);
    setMError(null);
    setShowMemberModal(true);
  };

  const openEditMember = (acc: StaffAccount) => {
    const resolvedRole: 'shareholder_1' | 'shareholder_2' =
      acc.role === 'shareholder_1' ? 'shareholder_1' : 'shareholder_2';
    setEditingMember(acc);
    setMRole(resolvedRole);
    setMFullName(acc.fullName);
    setMUsername(acc.username);
    setMPhone(acc.phone || '');
    setMEmail(acc.email || '');
    setMPassword('');
    setMShowPass(false);
    setMStatus(acc.status);
    setMNote(acc.note || '');
    setMSchedule(
      resolvedRole === 'shareholder_1'
        ? acc.paybackSchedule ?? acc.shareholder2Schedule ?? createDefaultShareholder2Schedule()
        : undefined
    );
    setMError(null);
    setShowMemberModal(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMSaving(true);
    setMError(null);
    const res = await saveShareholder2Account(
      {
        id: editingMember?.id,
        role: mRole,
        fullName: mFullName,
        username: mUsername,
        email: mEmail,
        phone: mPhone,
        password: mPassword,
        status: mStatus,
        note: mNote,
        paybackSchedule: mRole === 'shareholder_1' ? mSchedule : undefined,
      },
      !editingMember
    );
    setMSaving(false);
    if (!res.ok) {
      setMError(res.error || `Không thể lưu tài khoản ${ACCOUNT_ROLE_META[mRole].shortLabel}.`);
      return;
    }
    setShowMemberModal(false);
  };

  const roleMeta = ACCOUNT_ROLE_META[activeAccount.role] || ACCOUNT_ROLE_META.shareholder;

  // =========================================================
  // VIEW 1: BÁO CÁO GÓP VỐN (Compact Fintech Dashboard)
  // =========================================================
  if (view === 'report') {
    return (
      <div className="space-y-3 min-w-0 max-w-full">
        {/* 1. Compact Filter Bar */}
        <section className="zin-card p-2.5 sm:p-3 border-[#B2E5E8] min-w-0">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
            <div className="flex-1 min-w-[140px]">
              <label className="sr-only" htmlFor="sh-building-filter">Chọn tòa nhà</label>
              <select
                id="sh-building-filter"
                value={effectiveBuildingId}
                onChange={(e) => setSelectedBuildingId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#B2E5E8] bg-white text-xs font-semibold text-[#0F292E] focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
              >
                <option value="all">
                  Tất cả tòa nhà ({myBuildings.length})
                </option>
                {myBuildings.map((b) => (
                  <option key={b.buildingId} value={b.buildingId}>
                    {b.shortName}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredHistory.length === 0}
              aria-label="Xuất Excel"
              title="Xuất Excel (.xlsx)"
              className="sm:hidden h-9 w-9 rounded-lg bg-white border border-[#0FA9B3]/45 text-[#0B8A93] hover:bg-[#E6F7F8] disabled:opacity-40 inline-flex items-center justify-center shrink-0 transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end shrink-0">
              <div className="inline-flex items-center rounded-lg border border-[#B2E5E8] bg-white overflow-hidden h-9">
                <button
                  type="button"
                  aria-label="Kỳ trước"
                  disabled={periodMode === 'month' && selectedMonth <= DEFAULT_MIN_REPORT_MONTH}
                  onClick={() => {
                    setPeriodMode('month');
                    setSelectedMonth((prev) => {
                      const next = shiftMonthKey(prev, -1);
                      return next < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : next;
                    });
                  }}
                  className="h-full w-8 flex items-center justify-center text-slate-600 hover:bg-[#E6F7F8] disabled:opacity-35"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('month')}
                  className={`px-2 h-full text-xs font-bold tabular-nums whitespace-nowrap ${
                    periodMode === 'month' ? 'text-[#0B8A93]' : 'text-slate-500'
                  }`}
                >
                  {formatMonthLabel(selectedMonth)}
                </button>
                <button
                  type="button"
                  aria-label="Kỳ sau"
                  onClick={() => {
                    setPeriodMode('month');
                    setSelectedMonth((prev) => shiftMonthKey(prev, 1));
                  }}
                  className="h-full w-8 flex items-center justify-center text-slate-600 hover:bg-[#E6F7F8]"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPeriodMode(periodMode === 'all' ? 'month' : 'all')}
                className={`h-9 px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                  periodMode === 'all'
                    ? 'bg-[#0FA9B3] text-white border-[#0FA9B3]'
                    : 'bg-white text-slate-600 border-[#D9EFF1] hover:border-[#0FA9B3]/60'
                }`}
              >
                Tất cả kỳ
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredHistory.length === 0}
                title="Xuất Excel (.xlsx)"
                className="hidden sm:inline-flex h-9 px-2.5 rounded-lg bg-white border border-[#0FA9B3]/45 text-[#0B8A93] hover:bg-[#E6F7F8] disabled:opacity-40 text-xs font-semibold items-center gap-1 shrink-0 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
            </div>
          </div>
        </section>

        {/* 2. Compact 2x2 KPI Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2 min-w-0">
          {/* KPI 1: Tổng vốn góp */}
          <div className="zin-card p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[11px] font-medium text-slate-500 truncate">Tổng vốn góp</span>
              <Wallet className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
            </div>
            <p className="text-sm sm:text-base font-bold text-[#0F292E] tabular-nums truncate">
              {formatVND(myTotalCapital)}
            </p>
            <p className="text-[10px] mt-0.5 truncate tabular-nums">
              {effectiveBuildingId === 'all' ? (
                <span className="text-slate-500">
                  {myBuildings.length} tòa
                  {earliestStartMonth ? ` · từ ${formatShortMonthLabel(earliestStartMonth)}` : ''}
                </span>
              ) : (
                <span className="font-semibold text-[#0B8A93]">
                  Chiếm{' '}
                  {formatPct2(
                    myBuildings.find((b) => b.buildingId === effectiveBuildingId)?.percentage || 0
                  )}{' '}
                  vốn tòa nhà
                </span>
              )}
            </p>
          </div>

          {/* KPI 2: Thực lãnh kỳ này + %/tháng */}
          <div className="zin-card p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[11px] font-medium text-slate-500 truncate">
                {periodMode === 'all' ? 'Thực lãnh tổng kỳ' : `Thực lãnh ${formatShortMonthLabel(selectedMonth)}`}
              </span>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-1 min-w-0">
              <p
                className={`text-sm sm:text-base font-bold tabular-nums truncate ${
                  periodProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {formatVND(periodProfit)}
              </p>
            </div>
            <p className="text-[10px] mt-0.5 truncate tabular-nums">
              <span
                className={`font-bold ${
                  monthlyReturnPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {formatPct(monthlyReturnPct)}/tháng
              </span>
              <span className="text-slate-400">
                {periodMode === 'all' ? ' (TB)' : ''}
              </span>
            </p>
          </div>

          {/* KPI 3: Lũy kế tiền đã nhận */}
          <div className="zin-card p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[11px] font-medium text-slate-500 truncate">Lũy kế đã nhận</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
            </div>
            <p className="text-sm sm:text-base font-bold text-[#B45309] tabular-nums truncate">
              {formatVND(totalPaidCumulative)}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5 truncate tabular-nums">
              {paidMonthsCount} kỳ đã chi trả
            </p>
          </div>

          {/* KPI 4: Tiến độ hoàn vốn (%) + progress bar */}
          <div className="zin-card p-2.5 sm:p-3 min-w-0 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[11px] font-medium text-slate-500 truncate">Tiến độ hoàn vốn</span>
                <PieChartIcon className="w-3.5 h-3.5 text-[#0B8A93] shrink-0" />
              </div>
              <p className="text-sm sm:text-base font-bold text-[#0B8A93] tabular-nums truncate">
                {formatPct(paybackPct)}
              </p>
            </div>
            <div className="mt-1.5 space-y-0.5">
              <div className="h-1.5 w-full rounded-full bg-[#E6F7F8] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0FA9B3] transition-all duration-300"
                  style={{ width: `${paybackBarWidth}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3. Dynamic 3-Chart Suite (Segmented Tab Card) */}
        <section className="zin-card p-3 sm:p-4 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <h2 className="text-xs sm:text-sm font-bold text-[#0F292E] truncate">
              {activeChartTab === 'payback'
                ? 'Tiến độ hoàn vốn lũy kế'
                : activeChartTab === 'monthly'
                  ? 'Thực lãnh & tỷ suất lãi theo tháng'
                  : effectiveBuildingId === 'all'
                    ? 'Cơ cấu vốn theo tòa nhà'
                    : 'Vốn đã thu hồi vs còn lại'}
            </h2>
            <div className="inline-flex p-0.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] shrink-0">
              {(
                [
                  { id: 'payback' as const, label: 'Hoàn vốn' },
                  { id: 'monthly' as const, label: 'Theo tháng' },
                  { id: 'structure' as const, label: 'Cơ cấu' },
                ]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveChartTab(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap ${
                    activeChartTab === tab.id
                      ? 'bg-[#0FA9B3] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0B8A93]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeChartTab === 'payback' && (
            monthlySeries.length === 0 ? (
              <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-[#D9EFF1] rounded-xl">
                Chưa có dữ liệu kỳ tháng để hiển thị đường hoàn vốn.
              </div>
            ) : (
              <div className="space-y-1.5 min-w-0">
                <div className="w-full h-[200px] sm:h-[225px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={monthlySeries} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="paybackFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0FA9B3" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#0FA9B3" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E6F0F1" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickLine={false}
                        axisLine={{ stroke: '#D9EFF1' }}
                      />
                      <YAxis
                        domain={[0, Math.round(maxPaybackChartY * 1.1)]}
                        tickFormatter={(v) => formatCompactVND(Number(v) || 0)}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickLine={false}
                        axisLine={false}
                        width={54}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [formatVND(Number(value) || 0), 'Lũy kế đã nhận']}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #D9EFF1',
                          fontSize: '11px',
                          padding: '6px 10px',
                        }}
                      />
                      {myTotalCapital > 0 && (
                        <ReferenceLine
                          y={myTotalCapital}
                          stroke="#F59E0B"
                          strokeDasharray="4 4"
                          strokeWidth={1.6}
                          label={{
                            value: `Vốn gốc ${formatCompactVND(myTotalCapital)}`,
                            position: 'insideTopRight',
                            fill: '#B45309',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="paidCumulative"
                        stroke="#0FA9B3"
                        strokeWidth={2.2}
                        fill="url(#paybackFill)"
                        activeDot={{ r: 4, fill: '#0FA9B3' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-4 text-[10px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#0FA9B3] rounded-full" />
                    Lũy kế đã nhận
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 border-t-2 border-dashed border-[#F59E0B]" />
                    Mốc tổng vốn góp
                  </span>
                </div>
              </div>
            )
          )}

          {activeChartTab === 'monthly' && (
            monthlySeries.length === 0 ? (
              <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-[#D9EFF1] rounded-xl">
                Chưa có dữ liệu kỳ tháng để hiển thị biểu đồ.
              </div>
            ) : (
              <div className="space-y-1.5 min-w-0">
                <div className="w-full h-[200px] sm:h-[225px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={monthlySeries} margin={{ top: 10, right: -8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E6F0F1" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickLine={false}
                        axisLine={{ stroke: '#D9EFF1' }}
                      />
                      <YAxis
                        yAxisId="left"
                        tickFormatter={(v) => formatCompactVND(Number(v) || 0)}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickLine={false}
                        axisLine={false}
                        width={54}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 10, fill: '#B45309' }}
                        tickLine={false}
                        axisLine={false}
                        width={42}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => {
                          const num = Number(value) || 0;
                          if (name === 'yieldPct') return [`${formatPct(num)}/tháng`, 'Tỷ suất lãi'];
                          return [formatVND(num), 'Thực lãnh'];
                        }}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #D9EFF1',
                          fontSize: '11px',
                          padding: '6px 10px',
                        }}
                      />
                      <Bar yAxisId="left" dataKey="profit" maxBarSize={28} radius={[4, 4, 0, 0]}>
                        {monthlySeries.map((entry) => (
                          <Cell
                            key={entry.monthKey}
                            fill={entry.profit >= 0 ? '#0FA9B3' : '#EF4444'}
                          />
                        ))}
                      </Bar>
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="yieldPct"
                        stroke="#F59E0B"
                        strokeWidth={2.2}
                        dot={{ r: 3, fill: '#F59E0B', strokeWidth: 0 }}
                        activeDot={{ r: 4.5, fill: '#F59E0B' }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-4 text-[10px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0FA9B3]" />
                    Thực lãnh dương
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                    Âm
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#F59E0B] rounded-full" />
                    %/tháng
                  </span>
                </div>
              </div>
            )
          )}

          {activeChartTab === 'structure' && (
            pieData.length === 0 ? (
              <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-[#D9EFF1] rounded-xl">
                Chưa có khoản vốn góp nào được ghi nhận.
              </div>
            ) : (
              <div className="space-y-2.5 min-w-0">
                <div className="w-full h-[185px] sm:h-[205px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={78}
                        paddingAngle={2}
                      >
                        {pieData.map((entry, idx) => (
                          <Cell
                            key={`${entry.name}-${idx}`}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: unknown) => {
                          const num = Number(value) || 0;
                          const pct = pieTotal > 0 ? ((num / pieTotal) * 100).toFixed(1) : '0';
                          return [`${formatVND(num)} (${pct}%)`, 'Giá trị'];
                        }}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #D9EFF1',
                          fontSize: '11px',
                          padding: '6px 10px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-2 gap-1.5 min-w-0">
                  {pieData.map((item, idx) => {
                    const pct = pieTotal > 0 ? ((item.value / pieTotal) * 100).toFixed(1) : '0';
                    return (
                      <div
                        key={`${item.name}-${idx}`}
                        className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1]/70 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          <span className="text-[11px] font-semibold text-[#0F292E] truncate">
                            {item.name}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-slate-600 tabular-nums shrink-0">
                          {pct}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}
        </section>

        {/* 4. Compact Interactive Contributions Table */}
        <section className="zin-card p-3 sm:p-4 min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-[#0F292E]">
              Khoản góp vốn
            </h2>
            {effectiveBuildingId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedBuildingId('all')}
                className="text-[11px] font-semibold text-[#0B8A93] hover:underline"
              >
                Xem tất cả
              </button>
            )}
          </div>

          {buildingContributionRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D9EFF1] p-4 text-center text-xs text-slate-400">
              Chưa có khoản góp vốn nào liên kết với @{activeAccount.username}.
            </div>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-left border-collapse text-xs min-w-[350px]">
                <thead>
                  <tr className="border-b border-[#D9EFF1] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <th className="py-1.5 pr-1.5">Mã tòa</th>
                    <th className="py-1.5 px-1.5 text-right">Vốn góp</th>
                    <th className="py-1.5 px-1.5 text-center">% góp</th>
                    <th className="py-1.5 px-1.5 text-right">Lũy kế nhận</th>
                    <th className="py-1.5 pl-1.5 text-right">% hoàn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF6F7]">
                  {buildingContributionRows.map((row) => {
                    const isSelected = effectiveBuildingId === row.buildingId;
                    return (
                      <tr
                        key={row.buildingId}
                        onClick={() =>
                          setSelectedBuildingId((prev) =>
                            prev === row.buildingId ? 'all' : row.buildingId
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#E6F7F8]/80'
                            : 'hover:bg-[#F4FAFB]'
                        }`}
                      >
                        <td className="py-2 pr-1.5 font-bold text-[#0F292E] whitespace-nowrap">
                          {row.shortName}
                        </td>
                        <td className="py-2 px-1.5 text-right font-semibold text-[#0F292E] tabular-nums whitespace-nowrap">
                          {formatVND(row.capital)}
                        </td>
                        <td className="py-2 px-1.5 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#0FA9B3]/12 text-[#0FA9B3] text-[10.5px] font-bold tabular-nums">
                            {formatPct2(row.ownershipPct)}
                          </span>
                        </td>
                        <td className="py-2 px-1.5 text-right font-semibold text-[#B45309] tabular-nums whitespace-nowrap">
                          {formatVND(row.paidCumulative)}
                        </td>
                        <td className="py-2 pl-1.5 text-right font-bold text-[#0B8A93] tabular-nums whitespace-nowrap">
                          {formatPct(row.paybackPct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 5. Compact Payout History Table */}
        <section className="zin-card p-3 sm:p-4 min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-[#0F292E]">
              Lịch sử thu & nhận lãi
            </h2>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {filteredHistory.length} kỳ
            </span>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D9EFF1] p-4 text-center text-xs text-slate-400">
              Chưa có dữ liệu chi trả lợi nhuận trong kỳ đang chọn.
            </div>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-left border-collapse text-xs min-w-[330px]">
                <thead>
                  <tr className="border-b border-[#D9EFF1] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <th className="py-1.5 pr-1.5">Kỳ</th>
                    <th className="py-1.5 px-1.5">Tòa</th>
                    <th className="py-1.5 px-1.5 text-right">Thực lãnh</th>
                    <th className="py-1.5 px-1.5 text-right">%/th</th>
                    <th className="py-1.5 pl-1.5 text-right">TT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF6F7]">
                  {filteredHistory.map((item) => {
                    const isUpcoming = Boolean(item.isUpcoming);
                    const yieldPct =
                      !isUpcoming && item.contributedAmount > 0
                        ? Math.round((item.shareAmount / item.contributedAmount) * 10000) / 100
                        : 0;
                    const paidTitle = isUpcoming
                      ? item.periodLabelVi
                        ? `Chưa tới kỳ (${item.periodLabelVi})`
                        : 'Chưa tới kỳ — chưa phát sinh thu/chi thực tế'
                      : item.paidAt
                        ? `Đã chi trả ${formatDateDdMmYy(item.paidAt)}`
                        : 'Chờ chi trả';
                    return (
                      <tr key={item.id} className={isUpcoming ? 'bg-slate-50/60 opacity-80' : 'hover:bg-[#F4FAFB]/70'}>
                        <td className="py-2 pr-1.5 font-bold text-[#0B8A93] tabular-nums whitespace-nowrap">
                          {formatShortMonthLabel(item.monthKey)}
                        </td>
                        <td className="py-2 px-1.5 font-medium text-[#0F292E] truncate max-w-[100px]">
                          {item.buildingName.replace('Zin Home — ', '')}
                        </td>
                        <td
                          className={`py-2 px-1.5 text-right font-bold tabular-nums whitespace-nowrap ${
                            isUpcoming
                              ? 'text-slate-400'
                              : item.shareAmount >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                          }`}
                        >
                          {isUpcoming ? '---' : formatVND(item.shareAmount)}
                        </td>
                        <td className="py-2 px-1.5 text-right text-[11px] font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                          {isUpcoming ? '---' : formatPct(yieldPct)}
                        </td>
                        <td className="py-2 pl-1.5 text-right whitespace-nowrap">
                          <span
                            title={paidTitle}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                              isUpcoming
                                ? 'bg-slate-100 text-slate-500 border border-slate-200'
                                : item.status === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-[#B45309] border border-amber-200'
                            }`}
                          >
                            {isUpcoming
                              ? 'Chưa tới kỳ'
                              : item.status === 'paid'
                                ? 'Đã trả'
                                : 'Chờ trả'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================
  // VIEW 2: DỰ ÁN MỚI & ĐĂNG KÝ GÓP VỐN ONLINE
  // =========================================================
  if (view === 'projects') {
    return (
      <div className="space-y-5 min-w-0 max-w-full">
        <section className="zin-card p-4 sm:p-5 bg-gradient-to-br from-[#0FA9B3]/10 via-white to-[#F59E0B]/10 border-[#B2E5E8]">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
              <Rocket className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-[#0F292E]">
                Dự án mới & Góp vốn online
              </h1>
              <p className="text-xs text-slate-600">
                Chọn dự án đang mở gọi vốn, đăng ký số tiền và chuyển khoản theo đúng nội dung để Admin duyệt.
              </p>
            </div>
          </div>
        </section>

        {capitalCloudError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
            <span>{capitalCloudError}</span>
          </div>
        )}

        {openProjects.length === 0 ? (
          <div className="zin-card p-8 text-center space-y-2">
            <Rocket className="w-9 h-9 text-[#B2E5E8] mx-auto" />
            <p className="text-sm font-semibold text-[#0F292E]">
              Hiện chưa có dự án nào đang mở gọi vốn
            </p>
            <p className="text-xs text-slate-500">
              Khi Admin mở dự án mới, thông tin và tiến độ gọi vốn sẽ hiển thị tại đây.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {openProjects.map((proj) => {
              const remaining = Math.max(0, proj.totalTargetCapital - proj.raisedAmount);
              const pct =
                proj.totalTargetCapital > 0
                  ? Math.min(100, Math.round((proj.raisedAmount / proj.totalTargetCapital) * 100))
                  : 0;
              return (
                <article
                  key={proj.id}
                  className="zin-card overflow-hidden flex flex-col min-w-0 border-[#D9EFF1]"
                >
                  <div className="h-36 bg-gradient-to-br from-[#0FA9B3]/20 via-[#E6F7F8] to-[#FEF3C7]/60 relative overflow-hidden">
                    {proj.imageUrl ? (
                      <img
                        src={proj.imageUrl}
                        alt={proj.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Building2 className="w-12 h-12 text-[#0FA9B3]/50" />
                      </div>
                    )}
                    <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/95 text-[#0B8A93] border border-[#B2E5E8] shadow-xs">
                      Đang gọi vốn
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col gap-3 min-w-0">
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-base font-bold text-[#0F292E] truncate">
                        {proj.name}
                      </h2>
                      {proj.location && (
                        <p className="text-xs text-slate-500 flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                          <span className="truncate">{proj.location}</span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-slate-500">Tiến độ gọi vốn</span>
                        <span className="text-[#0B8A93] tabular-nums">{pct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#E6F7F8] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#0FA9B3] to-[#14BCC6] rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                        <span className="text-slate-500">Tổng dự kiến</span>
                        <span className="font-bold text-[#0F292E] tabular-nums">
                          {formatVND(proj.totalTargetCapital)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">Còn thiếu</span>
                        <span className="font-bold text-[#B45309] tabular-nums">
                          {formatVND(remaining)}
                        </span>
                      </div>
                    </div>

                    {proj.expectedReturnNote && (
                      <div className="rounded-xl bg-[#FEF3C7]/45 border border-[#F59E0B]/30 p-2.5 text-xs text-[#92400E]">
                        <span className="font-semibold">Lợi nhuận kỳ vọng: </span>
                        {proj.expectedReturnNote}
                      </div>
                    )}

                    {proj.deadline && (
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        Hạn nhận vốn: <strong className="text-[#0F292E]">{formatDateDdMmYy(proj.deadline)}</strong>
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenRegister(proj)}
                      className="mt-auto min-h-[42px] w-full rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Đăng ký góp vốn</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* My own registrations only */}
        <section className="zin-card p-4 sm:p-5 space-y-3 min-w-0">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F292E]">
              Đăng ký góp vốn của tôi ({capitalRegistrations.length})
            </h2>
            <p className="text-xs text-slate-500">
              Chỉ hiển thị các yêu cầu do chính tài khoản @{activeAccount.username} gửi.
            </p>
          </div>

          {capitalRegistrations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D9EFF1] p-6 text-center text-xs text-slate-500">
              Bạn chưa gửi yêu cầu đăng ký góp vốn online nào.
            </div>
          ) : (
            <div className="space-y-2.5">
              {capitalRegistrations.map((reg) => {
                const statusBadge =
                  reg.status === 'approved'
                    ? {
                        label: 'Đã duyệt',
                        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                        icon: CheckCircle2,
                      }
                    : reg.status === 'rejected'
                      ? {
                          label: 'Từ chối',
                          cls: 'bg-rose-50 text-rose-700 border-rose-200',
                          icon: XCircle,
                        }
                      : {
                          label: 'Chờ Admin duyệt',
                          cls: 'bg-amber-50 text-[#B45309] border-amber-200',
                          icon: Clock,
                        };
                const StatusIcon = statusBadge.icon;
                return (
                  <div
                    key={reg.id}
                    className="rounded-xl border border-[#D9EFF1] bg-white p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        {reg.projectName}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${statusBadge.cls}`}
                      >
                        <StatusIcon className="w-3 h-3" />
                        {statusBadge.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#0B8A93] tabular-nums text-sm">
                        {formatVND(reg.amount)}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        Ngày gửi: {formatDateDdMmYy(reg.createdAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 bg-[#F4FAFB] px-2.5 py-1.5 rounded-lg">
                      <span className="truncate">
                        Nội dung CK: <strong className="text-[#0F292E]">{reg.transferContent}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(reg.id, reg.transferContent)}
                        className="ml-auto inline-flex items-center gap-1 text-[#0B8A93] font-semibold shrink-0"
                      >
                        {copiedKey === reg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === reg.id ? 'Đã copy' : 'Copy'}</span>
                      </button>
                    </div>
                    {reg.reviewNote && (
                      <p className="text-xs text-slate-500 italic">Phản hồi Admin: {reg.reviewNote}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Registration Modal */}
        {registerProject && (
          <div
            className="fixed inset-0 z-50 bg-[#0F292E]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setRegisterProject(null)}
          >
            <div
              className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#0FA9B3] uppercase tracking-wide">
                    Đăng ký góp vốn online
                  </p>
                  <h3 className="text-lg font-bold text-[#0F292E] truncate">
                    {registerProject.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRegisterProject(null)}
                  className="w-9 h-9 rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-500 hover:bg-slate-50 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {submittedReg ? (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-1.5">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                    <p className="text-sm font-bold text-emerald-900">
                      Đã ghi nhận yêu cầu góp vốn!
                    </p>
                    <p className="text-xs text-emerald-800">
                      Trạng thái: <strong>Chờ Admin duyệt</strong>. Vui lòng chuyển khoản đúng thông tin bên dưới.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#B2E5E8] bg-[#F4FAFB] p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Số tiền</span>
                      <span className="font-bold text-sm text-[#0F292E] tabular-nums">
                        {formatVND(submittedReg.amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Ngân hàng</span>
                      <span className="font-semibold text-[#0F292E]">
                        {registerProject.bankName || 'Liên hệ Admin'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Chủ tài khoản</span>
                      <span className="font-semibold text-[#0F292E]">
                        {registerProject.bankAccountHolder || 'Liên hệ Admin'}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-[#D9EFF1] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-slate-500 block text-[11px]">Số tài khoản</span>
                        <span className="font-bold text-sm text-[#0B8A93] tabular-nums">
                          {registerProject.bankAccountNumber || '---'}
                        </span>
                      </div>
                      {registerProject.bankAccountNumber && (
                        <button
                          type="button"
                          onClick={() => void copyText('stk', registerProject.bankAccountNumber)}
                          className="min-h-[36px] px-3 rounded-xl bg-white border border-[#0FA9B3]/50 text-[#0B8A93] font-semibold inline-flex items-center gap-1.5 shrink-0"
                        >
                          {copiedKey === 'stk' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKey === 'stk' ? 'Đã copy' : 'Copy STK'}</span>
                        </button>
                      )}
                    </div>
                    <div className="pt-1 border-t border-[#D9EFF1] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-slate-500 block text-[11px]">Nội dung chuyển khoản</span>
                        <span className="font-bold text-sm text-[#B45309] break-all">
                          {submittedReg.transferContent}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText('content', submittedReg.transferContent)}
                        className="min-h-[36px] px-3 rounded-xl bg-[#F59E0B] text-white font-semibold inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copiedKey === 'content' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === 'content' ? 'Đã copy' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRegisterProject(null)}
                    className="w-full min-h-[44px] rounded-xl bg-[#0FA9B3] text-white text-sm font-semibold"
                  >
                    Đóng
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitRegistration} className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#0F292E] block">
                      Số tiền muốn góp vốn (VNĐ) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={regAmountInput}
                      onChange={(e) => setRegAmountInput(formatGrouped(parseGrouped(e.target.value)))}
                      placeholder="Ví dụ: 50.000.000"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#B2E5E8] text-base font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#0F292E] block">
                      Kỳ nhận lãi mong muốn
                    </label>
                    <select
                      value={regPayoutNote}
                      onChange={(e) => setRegPayoutNote(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    >
                      <option value="Nhận lãi hàng tháng">Nhận lãi hàng tháng</option>
                      <option value="Nhận lãi theo quý">Nhận lãi theo quý</option>
                      <option value="Theo chính sách dự án">Theo chính sách dự án</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#0F292E] block">
                      Ghi chú thêm (không bắt buộc)
                    </label>
                    <textarea
                      rows={2}
                      value={regNote}
                      onChange={(e) => setRegNote(e.target.value)}
                      placeholder="Thời gian dự kiến chuyển khoản hoặc ghi chú khác..."
                      className="w-full px-3 py-2 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    />
                  </div>

                  {registerProject.bankAccountNumber && (
                    <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-3 text-xs space-y-1">
                      <p className="font-semibold text-[#0F292E]">
                        Tài khoản nhận vốn: {registerProject.bankName}
                      </p>
                      <p className="text-slate-600">
                        STK: <strong className="tabular-nums">{registerProject.bankAccountNumber}</strong> ·{' '}
                        {registerProject.bankAccountHolder}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Mã nội dung chuyển khoản sẽ được cấp tự động ngay sau khi gửi đăng ký.
                      </p>
                    </div>
                  )}

                  {regError && (
                    <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                      {regError}
                    </p>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setRegisterProject(null)}
                      className="flex-1 min-h-[44px] rounded-xl border border-[#D9EFF1] text-sm font-semibold text-slate-600"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={regSubmitting}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold"
                    >
                      {regSubmitting ? 'Đang gửi...' : 'Gửi đăng ký góp vốn'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================
  // VIEW 4: QUẢN LÝ CỔ ĐÔNG 1 & 2 (Scoped Strictly)
  // =========================================================
  if (!canManageSh2) {
    return (
      <div className="zin-card p-8 text-center space-y-2 max-w-lg mx-auto">
        <Lock className="w-9 h-9 text-[#F59E0B] mx-auto" />
        <h2 className="text-base font-bold text-[#0F292E]">
          Chưa được cấp quyền Quản lý Cổ đông tuyến dưới
        </h2>
        <p className="text-xs text-slate-500">
          Vui lòng liên hệ Admin để bật quyền quản lý tài khoản Cổ đông 1 &amp; Cổ đông 2 cho tài khoản của bạn.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      <section className="zin-card p-4 sm:p-5 bg-gradient-to-br from-[#0FA9B3]/10 via-white to-[#F59E0B]/10 border-[#B2E5E8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#0FA9B3] text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#0F292E]">
              Quản lý {managedScopeLabel}
            </h1>
            <p className="text-xs text-slate-600">
              Bạn chỉ được phép thêm, sửa, khóa, đặt lại mật khẩu và xóa tài khoản thuộc nhóm{' '}
              <strong>{managedScopeLabel}</strong> do bạn quản lý.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateMember}
          className="min-h-[42px] px-4 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{canManageBothSubRoles ? 'Thêm tài khoản' : 'Thêm Cổ đông 2'}</span>
        </button>
      </section>

      <div className="flex flex-col sm:flex-row gap-2 min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={teamSearch}
            onChange={(e) => setTeamSearch(e.target.value)}
            placeholder="Tìm theo họ tên, username hoặc số điện thoại..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
          />
        </div>
        {canManageBothSubRoles && (
          <div className="flex items-center gap-1 p-1 rounded-xl border border-[#D9EFF1] bg-white shrink-0">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'shareholder_1', label: 'Cổ đông 1' },
                { id: 'shareholder_2', label: 'Cổ đông 2' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTeamRoleFilter(opt.id)}
                className={`px-2.5 h-8 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  teamRoleFilter === opt.id
                    ? 'bg-[#0FA9B3] text-white'
                    : 'text-slate-600 hover:bg-[#E6F7F8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {filteredSh2Accounts.length === 0 ? (
        <div className="zin-card p-8 text-center space-y-2">
          <Users className="w-9 h-9 text-[#B2E5E8] mx-auto" />
          <p className="text-sm font-semibold text-[#0F292E]">
            Chưa có tài khoản {managedScopeLabel} nào
          </p>
          <p className="text-xs text-slate-500">
            Bấm nút thêm mới ở trên để cấp tài khoản truy cập Cổng Cổ đông trong phạm vi bạn quản lý.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredSh2Accounts.map((acc) => {
            const locked = acc.status === 'locked';
            const isSh1 = acc.role === 'shareholder_1';
            const sh1Schedule = isSh1 ? acc.paybackSchedule ?? acc.shareholder2Schedule : undefined;
            return (
              <div
                key={acc.id}
                className="zin-card p-4 space-y-3 min-w-0 border-[#D9EFF1]"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-sm font-bold text-[#0F292E] truncate">
                        {acc.fullName}
                      </p>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                          isSh1
                            ? 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]'
                            : 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/40'
                        }`}
                      >
                        {isSh1 ? 'Cổ đông 1' : 'Cổ đông 2'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      @{acc.username} {acc.phone ? `· ${acc.phone}` : ''}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      locked
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {locked ? 'Đã khóa' : 'Hoạt động'}
                  </span>
                </div>

                {isSh1 && sh1Schedule && (() => {
                  const t = getScheduleTotals(sh1Schedule);
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] tabular-nums">
                      <span className="font-bold text-[#0B8A93]">
                        {formatVND(sh1Schedule.totalCapital)}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600 font-semibold">
                        {sh1Schedule.installmentCount} đợt ({t.totalMonths} th)
                      </span>
                      {sh1Schedule.monthlyInterestPct > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-[#B45309] font-semibold">
                            {sh1Schedule.monthlyInterestPct}%/th
                          </span>
                        </>
                      )}
                    </div>
                  );
                })()}

                {!isSh1 && (
                  <p className="text-[11px] text-slate-400 italic">
                    Chưa cấu hình lộ trình hoàn vốn riêng.
                  </p>
                )}

                {acc.note && (
                  <p className="text-xs text-slate-600 line-clamp-2">{acc.note}</p>
                )}

                <div className="flex items-center gap-1.5 pt-2 border-t border-[#D9EFF1]">
                  <button
                    type="button"
                    onClick={() => openEditMember(acc)}
                    className="flex-1 min-h-[36px] px-2.5 rounded-xl border border-[#B2E5E8] text-[#0B8A93] hover:bg-[#E6F7F8] text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Sửa / Đổi MK</span>
                  </button>
                  <button
                    type="button"
                    title={locked ? 'Mở khóa' : 'Tạm khóa'}
                    onClick={() => void toggleShareholder2Status(acc.id, locked ? 'active' : 'locked')}
                    className={`min-h-[36px] w-9 rounded-xl border flex items-center justify-center shrink-0 ${
                      locked
                        ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        : 'border-amber-200 text-[#B45309] hover:bg-amber-50'
                    }`}
                  >
                    {locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    title="Xóa tài khoản"
                    onClick={() =>
                      requestDelete({
                        title: `Xóa tài khoản ${isSh1 ? 'Cổ đông 1' : 'Cổ đông 2'}`,
                        subtitle: `${acc.fullName} (@${acc.username})`,
                        description: 'Tài khoản sẽ bị xóa khỏi hệ thống và không thể đăng nhập Cổng Cổ đông.',
                        confirmText: acc.username,
                        onConfirm: async () => {
                          await deleteShareholder2Account(acc.id);
                        },
                      })
                    }
                    className="min-h-[36px] w-9 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showMemberModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F292E]/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowMemberModal(false)}
        >
          <div
            className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#0F292E]">
                {editingMember
                  ? `Cập nhật ${ACCOUNT_ROLE_META[mRole].shortLabel}`
                  : `Thêm tài khoản ${ACCOUNT_ROLE_META[mRole].shortLabel}`}
              </h3>
              <button
                type="button"
                onClick={() => setShowMemberModal(false)}
                className="w-8 h-8 rounded-xl border border-[#D9EFF1] flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="space-y-3">
              {canManageBothSubRoles && !editingMember && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Nhóm tài khoản</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['shareholder_1', 'shareholder_2'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setMRole(r);
                          setMSchedule(
                            r === 'shareholder_1'
                              ? mSchedule ?? createDefaultShareholder2Schedule()
                              : undefined
                          );
                        }}
                        className={`min-h-[38px] rounded-xl border text-xs font-bold transition-colors ${
                          mRole === r
                            ? r === 'shareholder_1'
                              ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                              : 'bg-[#F59E0B] border-[#F59E0B] text-white'
                            : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                        }`}
                      >
                        {ACCOUNT_ROLE_META[r].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0F292E]">Họ tên *</label>
                <input
                  type="text"
                  required
                  value={mFullName}
                  onChange={(e) => setMFullName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Tên đăng nhập *</label>
                  <input
                    type="text"
                    required
                    value={mUsername}
                    onChange={(e) => setMUsername(e.target.value.replace(/\s+/g, ''))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F292E]">Số điện thoại</label>
                  <input
                    type="tel"
                    value={mPhone}
                    onChange={(e) => setMPhone(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0F292E]">Email</label>
                <input
                  type="email"
                  value={mEmail}
                  onChange={(e) => setMEmail(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0F292E] flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#0FA9B3]" />
                  <span>{editingMember ? 'Đặt lại mật khẩu (để trống nếu giữ nguyên)' : 'Mật khẩu đăng nhập *'}</span>
                </label>
                <div className="relative">
                  <input
                    type={mShowPass ? 'text' : 'password'}
                    required={!editingMember}
                    value={mPassword}
                    onChange={(e) => setMPassword(e.target.value)}
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-xl border border-[#D9EFF1] text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                  />
                  <button
                    type="button"
                    onClick={() => setMShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {mShowPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0F292E]">Trạng thái</label>
                <select
                  value={mStatus}
                  onChange={(e) => setMStatus(e.target.value as AccountStatus)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] bg-white text-sm"
                >
                  <option value="active">Hoạt động</option>
                  <option value="locked">Tạm khóa</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0F292E]">Ghi chú</label>
                <input
                  type="text"
                  value={mNote}
                  onChange={(e) => setMNote(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D9EFF1] text-sm"
                />
              </div>

              {mRole === 'shareholder_1' ? (
                <Shareholder2ScheduleEditor
                  value={mSchedule}
                  onChange={setMSchedule}
                />
              ) : (
                <div className="rounded-xl border border-dashed border-[#B2E5E8] bg-[#F4FAFB]/70 px-3 py-2.5 text-[11px] text-slate-500">
                  Tạm thời chưa cấu hình lãi và lộ trình hoàn vốn riêng cho <strong className="text-slate-700">Cổ đông 2</strong>. Phần này sẽ được thiết lập sau.
                </div>
              )}

              {mError && (
                <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {mError}
                </p>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="flex-1 min-h-[42px] rounded-xl border border-[#D9EFF1] text-sm font-semibold text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={mSaving}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {mSaving ? 'Đang lưu...' : editingMember ? 'Lưu thay đổi' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
