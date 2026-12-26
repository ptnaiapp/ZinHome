import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateDDMMYY } from '../lib/dateFormat';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Crown,
  Edit3,
  Eye,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  Percent,
  PieChart,
  Plus,
  Receipt,
  Rocket,
  RotateCcw,
  Rows3,
  Save,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { ArchivedBuildingReportModal } from '../components/ArchivedBuildingReportModal';
import { AdminCapitalProjectsModal } from '../components/AdminCapitalProjectsModal';
import { getBuildingMonthCashflowSummary } from '../lib/cashflowLedger';
import {
  ACCOUNT_ROLE_META,
  Building,
  BuildingShareholder,
  DEFAULT_MIN_REPORT_MONTH,
  Expense,
  Room,
  RoomInvoice,
  SHAREHOLDER_EXPENSE_CATEGORIES,
  ShareholderCashflowEntry,
  ShareholderCashflowType,
  ShareholderExpenseBreakdown,
  ShareholderExpenseKey,
  calculateRoomMonthlyTotal,
  calculateShareholderPercentage,
  createEmptyShareholderExpenses,
  createSafeId,
  formatVND,
  getBuildingEffectiveFromMonth,
  getEffectiveBuildingDistrict,
  getShareholderReportEntries,
  getShareholderStartMonth,
  isSeoRestrictedAccount,
  isShareholderActiveInMonth,
  isSuperAdminAccount,
  isTenantAccount,
  matchShareholderToUser,
  normalizeMonthKey,
  resolveShareholderUserAccount,
  sumShareholderCashflowEntries,
  sumShareholderExpenses,
} from '../types';
import {
  getCurrentMonthIso,
  loadPersistedNavState,
  updatePersistedNavState,
} from '../lib/navStatePersistence';

interface ShareholdersPageProps {
  onBackOverview?: () => void;
}

function formatGroupedNumber(value: number): string {
  const safe = Math.max(0, Math.round(Number(value) || 0));
  if (safe === 0) return '';
  return safe.toLocaleString('vi-VN');
}

function parseGroupedNumber(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, 1_000_000_000_000);
}

function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0%';
  const rounded = Math.round(value * 100) / 100;
  return `${rounded.toLocaleString('vi-VN', {
    minimumFractionDigits: rounded % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  })}%`;
}

function formatSignedPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '0,0%';
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return '0,0%';
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${Math.abs(rounded).toLocaleString('vi-VN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function getExpenseMonthKey(exp: Expense): string {
  if (exp.monthKey && /^\d{4}-\d{2}$/.test(exp.monthKey)) return exp.monthKey;
  if (exp.expenseDate && /^\d{4}-\d{2}/.test(exp.expenseDate)) {
    return exp.expenseDate.slice(0, 7);
  }
  return '';
}

function getBuildingLedgerMaintenanceTotal(
  expenses: Expense[],
  buildingId: string,
  monthKey: string
): number {
  return expenses.reduce((sum, exp) => {
    if (exp.buildingId !== buildingId) return sum;
    if (exp.category !== 'maintenance') return sum;
    if (getExpenseMonthKey(exp) !== monthKey) return sum;
    return sum + Math.max(0, Math.round(Number(exp.amount) || 0));
  }, 0);
}

function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, month] = monthKey.split('-');
  return `${month}/${year}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  const now = new Date();
  const baseYear = match ? Number(match[1]) : now.getFullYear();
  const baseMonth = match ? Number(match[2]) - 1 : now.getMonth();
  const next = new Date(baseYear, baseMonth + delta, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

function toLocalDateIso(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayDateIso(): string {
  return toLocalDateIso(new Date());
}

function parseValidIsoDate(raw: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(0);
  d.setFullYear(year, month - 1, day);
  d.setHours(12, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return toLocalDateIso(d);
}

function shiftDateIso(iso: string, deltaDays: number): string {
  const valid = parseValidIsoDate(iso);
  const d = new Date();
  if (valid) {
    const [y, m, day] = valid.split('-').map(Number);
    d.setFullYear(y, m - 1, day);
  }
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateIso(d);
}

function clampDateIso(iso: string, minIso: string, maxIso: string): string {
  if (iso < minIso) return minIso;
  if (iso > maxIso) return maxIso;
  return iso;
}

function formatDateVn(iso: string): string {
  return formatDateDDMMYY(iso, iso || '—');
}

function getMonthEndIso(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return getTodayDateIso();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(year, month, 0);
  return toLocalDateIso(lastDay);
}

function getMonthRangeClamped(
  monthKey: string,
  minIso: string,
  maxIso: string
): { start: string; end: string; wasMinClamped: boolean; wasMaxClamped: boolean } {
  const validMonth = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : maxIso.slice(0, 7);
  const rawStart = `${validMonth}-01`;
  const rawEnd = getMonthEndIso(validMonth);

  if (rawEnd < minIso) {
    const fallbackEnd = getMonthEndIso(minIso.slice(0, 7));
    return {
      start: minIso,
      end: fallbackEnd > maxIso ? maxIso : fallbackEnd,
      wasMinClamped: true,
      wasMaxClamped: false,
    };
  }
  if (rawStart > maxIso) {
    const curStart = `${maxIso.slice(0, 7)}-01`;
    return {
      start: curStart < minIso ? minIso : curStart,
      end: maxIso,
      wasMinClamped: false,
      wasMaxClamped: true,
    };
  }

  let start = rawStart;
  let end = rawEnd;
  let wasMinClamped = false;
  let wasMaxClamped = false;

  if (start < minIso) {
    start = minIso;
    wasMinClamped = true;
  }
  if (end > maxIso) {
    end = maxIso;
    if (validMonth !== maxIso.slice(0, 7)) {
      wasMaxClamped = true;
    }
  }
  if (start > end) {
    start = end;
  }
  return { start, end, wasMinClamped, wasMaxClamped };
}

function getMonthKeysInRange(startIso: string, endIso: string): string[] {
  const startMatch = /^(\d{4})-(\d{2})/.exec(startIso);
  const endMatch = /^(\d{4})-(\d{2})/.exec(endIso);
  if (!startMatch || !endMatch) return [getCurrentMonthIso()];
  let year = Number(startMatch[1]);
  let month = Number(startMatch[2]);
  const endYear = Number(endMatch[1]);
  const endMonth = Number(endMatch[2]);

  if (year > endYear || (year === endYear && month > endMonth)) {
    return [`${endMatch[1]}-${endMatch[2]}`];
  }

  const keys: string[] = [];
  let guard = 0;
  while ((year < endYear || (year === endYear && month <= endMonth)) && guard < 24) {
    keys.push(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    guard += 1;
  }
  return keys;
}

function formatPaidAt(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function getInitials(name: string): string {
  const parts = (name || 'CĐ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CĐ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface PaidRevenueItem {
  roomId: string;
  roomCode: string;
  tenantName: string;
  amount: number;
  paidAt: string;
  sourceLabel: string;
}

interface BuildingRevenueSummary {
  totalRevenue: number;
  paidCount: number;
  totalRooms: number;
  paidItems: PaidRevenueItem[];
}

interface ShareholderPortfolioItem {
  building: Building;
  shareholderId: string;
  shortName: string;
  district: string;
  address: string;
  contributedAmount: number;
  percentage: number;
  buildingTotalCapital: number;
  buildingRevenue: number;
  buildingExpenses: number;
  buildingNetProfit: number;
  shareAmount: number;
  status: 'paid' | 'unpaid';
  paidAt: string;
  paidMonthsCount: number;
  totalMonthsCount: number;
  paidShareAmount: number;
  hasUnsavedExpenses: boolean;
}

interface ShareholderPortfolioSummary {
  userId: string;
  displayName: string;
  username: string;
  isSelf: boolean;
  monthKeys: string[];
  items: ShareholderPortfolioItem[];
  totalCapitalContributed: number;
  totalBuildingRevenue: number;
  totalBuildingExpenses: number;
  totalBuildingNetProfit: number;
  totalShareProfit: number;
  paidCount: number;
  paidShareProfit: number;
  totalPaidSlots: number;
  totalPayoutSlots: number;
}

function computeBuildingMonthlyRevenue(
  building: Building,
  allRooms: Room[],
  allInvoices: RoomInvoice[],
  monthKey: string
): BuildingRevenueSummary {
  const buildingRooms = allRooms.filter((r) => r.buildingId === building.id);
  const buildingInvoices = allInvoices.filter(
    (inv) => inv.buildingId === building.id && inv.monthKey === monthKey
  );

  const invoicedRoomIds = new Set<string>();
  const paidItems: PaidRevenueItem[] = [];

  for (const inv of buildingInvoices) {
    invoicedRoomIds.add(inv.roomId);
    const isPaid = inv.isPaid || inv.paymentStatus === 'paid' || (Number(inv.paidAmount) || 0) > 0;
    if (!isPaid) continue;
    const amount = Math.max(
      0,
      Number(inv.paidAmount) > 0
        ? Math.round(Number(inv.paidAmount))
        : Math.round(Number(inv.totalAmount) || 0)
    );
    if (amount <= 0) continue;
    paidItems.push({
      roomId: inv.roomId,
      roomCode: inv.roomCode || '—',
      tenantName: inv.tenantName || 'Khách thuê',
      amount,
      paidAt: inv.paidAt || '',
      sourceLabel: 'Hóa đơn tháng',
    });
  }

  // Fallback for current month if a room was marked paid directly without an invoice record yet
  if (monthKey === getCurrentMonthIso()) {
    for (const room of buildingRooms) {
      if (invoicedRoomIds.has(room.id)) continue;
      if (!room.isPaidThisMonth && room.paymentStatus !== 'paid') continue;
      const amount = Math.max(
        0,
        Number(room.paidAmount) > 0
          ? Math.round(Number(room.paidAmount))
          : Math.round(calculateRoomMonthlyTotal(room, building).total)
      );
      if (amount <= 0) continue;
      paidItems.push({
        roomId: room.id,
        roomCode: room.code || '—',
        tenantName: room.tenantName || 'Khách thuê',
        amount,
        paidAt: '',
        sourceLabel: 'Đã thu trực tiếp',
      });
    }
  }

  paidItems.sort((a, b) => a.roomCode.localeCompare(b.roomCode, 'vi', { numeric: true }));
  const totalRevenue = paidItems.reduce((sum, item) => sum + item.amount, 0);

  return {
    totalRevenue,
    paidCount: paidItems.length,
    totalRooms: buildingRooms.length,
    paidItems,
  };
}

export function ShareholdersPage({ onBackOverview }: ShareholdersPageProps) {
  const {
    activeAccount,
    accounts,
    isSuperAdmin,
    canAccessShareholders,
    shareholderBuildings,
    shareholderArchivedBuildings,
    shareholderReports,
    shareholderInvoices,
    shareholderRooms,
    shareholderExpenses,
    shareholderCloudError,
    saveBuildingShareholders,
    saveShareholderMonthlyReport,
    toggleShareholderPayout,
    unlockBuildingPeriodsEarly,
    capitalRegistrations,
    showToast,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();
  const [unlockingEarly, setUnlockingEarly] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const pendingCapitalRegCount = useMemo(
    () => capitalRegistrations.filter((r) => r.status === 'pending').length,
    [capitalRegistrations]
  );

  const initialNav = useMemo(() => loadPersistedNavState(), []);
  const [lifecycleTab, setLifecycleTab] = useState<'active' | 'archived'>('active');
  const [inspectingArchivedBuilding, setInspectingArchivedBuilding] = useState<Building | null>(
    null
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const raw = initialNav.shMonth || getCurrentMonthIso();
    return raw < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : raw;
  });

  // Capital edit state (Super Admin only)
  const [capitalInput, setCapitalInput] = useState<string>('');
  const [savingCapital, setSavingCapital] = useState(false);

  // Add shareholder form state (Admin / Super Admin)
  const [showAddForm, setShowAddForm] = useState(false);
  const [addUserId, setAddUserId] = useState('');
  const [addAmountInput, setAddAmountInput] = useState('');
  const [addStartMonth, setAddStartMonth] = useState(DEFAULT_MIN_REPORT_MONTH);
  const [addEndMonth, setAddEndMonth] = useState('');
  const [addNote, setAddNote] = useState('');
  const [savingShareholder, setSavingShareholder] = useState(false);
  const [showAccountPickerModal, setShowAccountPickerModal] = useState(false);
  const [accountPickerSearch, setAccountPickerSearch] = useState('');
  const [accountPickerRole, setAccountPickerRole] = useState<
    'all' | 'admin' | 'manager' | 'seo'
  >('all');
  const [accountPickerShowTenants, setAccountPickerShowTenants] = useState(false);

  // Inline edit shareholder state (Admin / Super Admin)
  const [editingShareholderId, setEditingShareholderId] = useState<string | null>(null);
  const [editBuildingId, setEditBuildingId] = useState<string>('');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editStartMonth, setEditStartMonth] = useState(DEFAULT_MIN_REPORT_MONTH);
  const [editEndMonth, setEditEndMonth] = useState('');
  const [editNote, setEditNote] = useState('');

  const canManageShareholders = isSuperAdmin || activeAccount.role === 'admin';

  // Revenue breakdown toggle
  const [showRevenueDetails, setShowRevenueDetails] = useState(false);

  // Dynamic cashflow (Chi / Thu) draft state (default type: 'expense' / Chi; saves via button)
  const [cashflowDraft, setCashflowDraft] = useState<ShareholderCashflowEntry[]>([]);
  const [savingExpenses, setSavingExpenses] = useState(false);
  const [togglingPayoutId, setTogglingPayoutId] = useState<string | null>(null);

  // View mode toggle for Section 1 shareholder list ('card' = 1-col / table, 'grid' = Excel spreadsheet table)
  const [shareholderViewMode, setShareholderViewMode] = useState<'card' | 'grid'>(() => {
    try {
      return localStorage.getItem('zin_sh_view_mode') === 'grid' ? 'grid' : 'card';
    } catch {
      return 'card';
    }
  });
  const handleChangeShareholderViewMode = (mode: 'card' | 'grid') => {
    setShareholderViewMode(mode);
    try {
      localStorage.setItem('zin_sh_view_mode', mode);
    } catch {
      // Ignore storage errors
    }
  };

  // Profit reconciliation mode: 'estimated' (Tạm tính synced with Thu-Chi) | 'actual' (Thực thu - Thực chi)
  const [profitMode, setProfitMode] = useState<'estimated' | 'actual'>(() => {
    try {
      return localStorage.getItem('zin_sh_profit_mode') === 'actual' ? 'actual' : 'estimated';
    } catch {
      return 'estimated';
    }
  });
  const handleChangeProfitMode = (mode: 'estimated' | 'actual') => {
    setProfitMode(mode);
    try {
      localStorage.setItem('zin_sh_profit_mode', mode);
    } catch {
      // Ignore storage errors
    }
  };
  const [showReconciliation, setShowReconciliation] = useState(false);

  // Multi-building portfolio state (Super Admin can switch target investor)
  const [portfolioUserId, setPortfolioUserId] = useState<string>('');
  const [portfolioExpandedOverride, setPortfolioExpandedOverride] = useState<boolean | null>(null);

  // Lifetime history bounds — starts from 2027-01-01 (or earliest effectiveFromMonth >= 2027-01)
  const todayIso = getTodayDateIso();
  const minDateIso = `${DEFAULT_MIN_REPORT_MONTH}-01`;
  const selectedMonthEndIso = getMonthEndIso(selectedMonth);
  const maxDetailDateIso = selectedMonthEndIso > todayIso ? selectedMonthEndIso : todayIso;

  const earliestProjectDateIso = useMemo(() => {
    let earliest = '';
    const considerMonth = (raw?: string) => {
      if (!raw || !/^\d{4}-\d{2}/.test(raw)) return;
      const iso = `${raw.slice(0, 7)}-01`;
      if (iso < minDateIso) return;
      if (!earliest || iso < earliest) earliest = iso;
    };
    shareholderBuildings.forEach((b) => considerMonth(getBuildingEffectiveFromMonth(b)));
    shareholderReports.forEach((r) => considerMonth(r.monthKey));
    shareholderInvoices.forEach((inv) => considerMonth(inv.monthKey));
    shareholderExpenses.forEach((e) => considerMonth(getExpenseMonthKey(e)));
    if (!earliest || earliest < minDateIso) return minDateIso;
    if (earliest > maxDetailDateIso) return minDateIso;
    return earliest;
  }, [
    shareholderBuildings,
    shareholderReports,
    shareholderInvoices,
    shareholderExpenses,
    minDateIso,
    maxDetailDateIso,
  ]);

  // Per-shareholder detail breakdown view (opened by clicking any shareholder name)
  const [detailShareholder, setDetailShareholder] = useState<{
    userId: string;
    fallbackName: string;
  } | null>(null);
  const [detailBuildingFilter, setDetailBuildingFilter] = useState<string>('all');
  const initialDetailMonth =
    initialNav.shMonth &&
    /^\d{4}-\d{2}$/.test(initialNav.shMonth) &&
    initialNav.shMonth >= DEFAULT_MIN_REPORT_MONTH
      ? initialNav.shMonth
      : DEFAULT_MIN_REPORT_MONTH;
  const [detailStartDate, setDetailStartDate] = useState<string>(
    () => `${initialDetailMonth}-01`
  );
  const [detailEndDate, setDetailEndDate] = useState<string>(() =>
    getMonthEndIso(initialDetailMonth)
  );
  const [detailStartInput, setDetailStartInput] = useState<string>(detailStartDate);
  const [detailEndInput, setDetailEndInput] = useState<string>(detailEndDate);
  const [detailDateNotice, setDetailDateNotice] = useState<
    'none' | 'min_clamped' | 'max_clamped'
  >('none');

  const effectiveDetailStart = clampDateIso(detailStartDate, minDateIso, maxDetailDateIso);
  const effectiveDetailEnd = clampDateIso(
    detailEndDate,
    effectiveDetailStart,
    maxDetailDateIso
  );
  const detailMonthKeys = useMemo(
    () => getMonthKeysInRange(effectiveDetailStart, effectiveDetailEnd),
    [effectiveDetailStart, effectiveDetailEnd]
  );

  const commitDetailDateRange = useCallback(
    (
      nextStart: string,
      nextEnd: string,
      notice: 'none' | 'min_clamped' | 'max_clamped' = 'none'
    ) => {
      const safeStart = clampDateIso(nextStart, minDateIso, maxDetailDateIso);
      const safeEnd = clampDateIso(nextEnd, safeStart, maxDetailDateIso);
      setDetailStartDate(safeStart);
      setDetailEndDate(safeEnd);
      setDetailStartInput(safeStart);
      setDetailEndInput(safeEnd);
      setDetailDateNotice(notice);
    },
    [minDateIso, maxDetailDateIso]
  );

  const handleDetailStartChange = (raw: string, inputEl?: HTMLInputElement | null) => {
    setDetailStartInput(raw);
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return;
    // Allow completing all 4 digits when manually typing a year (e.g. 2 -> 20 -> 202 -> 2027)
    if (Number(raw.slice(0, 4)) < 1000) return;
    const valid = parseValidIsoDate(raw);
    if (!valid) return;

    let clamped = valid;
    let notice: 'none' | 'min_clamped' | 'max_clamped' = 'none';
    if (valid < minDateIso) {
      clamped = minDateIso;
      notice = 'min_clamped';
    } else if (valid > maxDetailDateIso) {
      clamped = maxDetailDateIso;
      notice = 'max_clamped';
    }
    const nextEnd = clamped > effectiveDetailEnd ? clamped : effectiveDetailEnd;
    if (inputEl && inputEl.value !== clamped) {
      inputEl.value = clamped;
    }
    commitDetailDateRange(clamped, nextEnd, notice);
  };

  const handleDetailStartBlur = (raw: string) => {
    const valid = parseValidIsoDate(raw);
    if (!valid) {
      setDetailStartInput(effectiveDetailStart);
      return;
    }
    if (valid < minDateIso) {
      const nextEnd = minDateIso > effectiveDetailEnd ? minDateIso : effectiveDetailEnd;
      commitDetailDateRange(minDateIso, nextEnd, 'min_clamped');
      return;
    }
    if (valid > maxDetailDateIso) {
      commitDetailDateRange(maxDetailDateIso, maxDetailDateIso, 'max_clamped');
      return;
    }
    if (valid !== effectiveDetailStart) {
      const nextEnd = valid > effectiveDetailEnd ? valid : effectiveDetailEnd;
      commitDetailDateRange(valid, nextEnd, 'none');
    } else if (detailStartInput !== valid) {
      setDetailStartInput(valid);
    }
  };

  const handleDetailEndChange = (raw: string, inputEl?: HTMLInputElement | null) => {
    setDetailEndInput(raw);
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return;
    if (Number(raw.slice(0, 4)) < 1000) return;
    const valid = parseValidIsoDate(raw);
    if (!valid) return;

    let clamped = valid;
    let notice: 'none' | 'min_clamped' | 'max_clamped' = 'none';
    if (valid < minDateIso) {
      clamped = minDateIso;
      notice = 'min_clamped';
    } else if (valid > maxDetailDateIso) {
      clamped = maxDetailDateIso;
      notice = 'max_clamped';
    }
    const nextStart = clamped < effectiveDetailStart ? clamped : effectiveDetailStart;
    if (inputEl && inputEl.value !== clamped) {
      inputEl.value = clamped;
    }
    commitDetailDateRange(nextStart, clamped, notice);
  };

  const handleDetailEndBlur = (raw: string) => {
    const valid = parseValidIsoDate(raw);
    if (!valid) {
      setDetailEndInput(effectiveDetailEnd);
      return;
    }
    if (valid < minDateIso) {
      commitDetailDateRange(minDateIso, minDateIso, 'min_clamped');
      return;
    }
    if (valid > maxDetailDateIso) {
      commitDetailDateRange(effectiveDetailStart, maxDetailDateIso, 'max_clamped');
      return;
    }
    if (valid !== effectiveDetailEnd) {
      const nextStart = valid < effectiveDetailStart ? valid : effectiveDetailStart;
      commitDetailDateRange(nextStart, valid, 'none');
    } else if (detailEndInput !== valid) {
      setDetailEndInput(valid);
    }
  };

  // Reset detail view if signed-in account or access scope changes
  useEffect(() => {
    setDetailShareholder(null);
  }, [activeAccount.id, canAccessShareholders]);

  const handleOpenShareholderDetail = useCallback(
    (userId: string, fallbackName: string) => {
      if (!userId) return;
      const safeMonth =
        /^\d{4}-\d{2}$/.test(selectedMonth) && selectedMonth >= DEFAULT_MIN_REPORT_MONTH
          ? selectedMonth
          : DEFAULT_MIN_REPORT_MONTH;
      const initialRangeStart = `${safeMonth}-01`;
      const initialRangeEnd = getMonthEndIso(safeMonth);
      setDetailStartDate(initialRangeStart);
      setDetailEndDate(initialRangeEnd);
      setDetailStartInput(initialRangeStart);
      setDetailEndInput(initialRangeEnd);
      setDetailDateNotice('none');
      setDetailBuildingFilter('all');
      setDetailShareholder({ userId, fallbackName });
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // Ignore scroll errors in embedded views
      }
    },
    [selectedMonth]
  );

  const isAllBuildingsMode =
    shareholderBuildings.length > 0 &&
    (selectedBuildingId === 'all' ||
      !selectedBuildingId ||
      !shareholderBuildings.some((b) => b.id === selectedBuildingId));

  // Keep selectedBuildingId strictly inside permitted shareholderBuildings (or 'all')
  const activeBuilding = useMemo(() => {
    if (shareholderBuildings.length === 0 || isAllBuildingsMode) return null;
    return shareholderBuildings.find((b) => b.id === selectedBuildingId) || null;
  }, [shareholderBuildings, isAllBuildingsMode, selectedBuildingId]);

  useEffect(() => {
    if (shareholderBuildings.length === 0) return;
    if (isAllBuildingsMode) {
      if (selectedBuildingId !== 'all') {
        setSelectedBuildingId('all');
      }
      updatePersistedNavState({ shBuilding: 'all' }, { syncUrl: true });
      return;
    }
    if (!activeBuilding) return;
    updatePersistedNavState({ shBuilding: activeBuilding.id }, { syncUrl: true });
  }, [shareholderBuildings.length, isAllBuildingsMode, activeBuilding, selectedBuildingId]);

  const allUniqueShareholderCount = useMemo(() => {
    const ids = new Set<string>();
    for (const b of shareholderBuildings) {
      for (const sh of b.shareholders || []) {
        if (sh.userId) ids.add(sh.userId);
      }
    }
    return ids.size;
  }, [shareholderBuildings]);

  const handleChangeMonth = (nextMonth: string) => {
    if (!/^\d{4}-\d{2}$/.test(nextMonth)) return;
    setSelectedMonth(nextMonth);
    updatePersistedNavState({ shMonth: nextMonth }, { syncUrl: true });
  };

  // Sync capital input when activeBuilding changes
  useEffect(() => {
    setCapitalInput(formatGroupedNumber(activeBuilding?.totalCapital || 0));
    setShowAddForm(false);
    setEditingShareholderId(null);
    setShowRevenueDetails(false);
  }, [activeBuilding?.id, activeBuilding?.totalCapital]);

  const savedReport = useMemo(() => {
    if (!activeBuilding) return null;
    return (
      shareholderReports.find(
        (r) => r.buildingId === activeBuilding.id && r.monthKey === selectedMonth
      ) || null
    );
  }, [shareholderReports, activeBuilding, selectedMonth]);

  const savedEntries = useMemo(
    () => getShareholderReportEntries(savedReport),
    [savedReport]
  );

  // Sync cashflow draft when building/month/report updates
  useEffect(() => {
    setCashflowDraft(savedEntries);
  }, [activeBuilding?.id, selectedMonth, savedEntries]);

  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  const savedTotalCapital = useMemo(() => {
    if (isAllBuildingsMode) {
      return shareholderBuildings.reduce(
        (sum, b) => sum + Math.max(0, Number(b.totalCapital) || 0),
        0
      );
    }
    return Math.max(0, Number(activeBuilding?.totalCapital) || 0);
  }, [isAllBuildingsMode, shareholderBuildings, activeBuilding]);
  const draftTotalCapital = parseGroupedNumber(capitalInput);
  const isCapitalDirty =
    isSuperAdmin && !isAllBuildingsMode && draftTotalCapital !== savedTotalCapital;

  const shareholders = useMemo<BuildingShareholder[]>(
    () => activeBuilding?.shareholders || [],
    [activeBuilding]
  );

  const totalContributed = useMemo(() => {
    if (isAllBuildingsMode) {
      return shareholderBuildings.reduce(
        (bSum, b) =>
          bSum +
          (b.shareholders || []).reduce(
            (sum, s) => sum + Math.max(0, Number(s.contributedAmount) || 0),
            0
          ),
        0
      );
    }
    return shareholders.reduce((sum, s) => sum + Math.max(0, Number(s.contributedAmount) || 0), 0);
  }, [isAllBuildingsMode, shareholderBuildings, shareholders]);

  const effectiveCapitalForCalc = savedTotalCapital;

  const shareholdersWithPct = useMemo(
    () =>
      shareholders.map((s) => ({
        ...s,
        effectivePercentage:
          effectiveCapitalForCalc > 0
            ? calculateShareholderPercentage(s.contributedAmount, effectiveCapitalForCalc)
            : 0,
      })),
    [shareholders, effectiveCapitalForCalc]
  );

  const totalPercent = useMemo(
    () =>
      effectiveCapitalForCalc > 0
        ? Math.round((totalContributed / effectiveCapitalForCalc) * 10000) / 100
        : 0,
    [totalContributed, effectiveCapitalForCalc]
  );

  const existingShareholderUserIds = useMemo(
    () => new Set(shareholders.map((s) => s.userId)),
    [shareholders]
  );

  // Strictly hide superadmin (@admin / Super Admin) from the Add Shareholder picker
  const selectableShareholderAccounts = useMemo(() => {
    if (!canManageShareholders) return [];
    return accounts
      .filter((a) => !isSuperAdminAccount(a) && a.username.toLowerCase() !== 'admin')
      .sort((a, b) => {
        const aExists = existingShareholderUserIds.has(a.id);
        const bExists = existingShareholderUserIds.has(b.id);
        if (aExists !== bExists) return aExists ? 1 : -1;
        const aTenant = isTenantAccount(a);
        const bTenant = isTenantAccount(b);
        if (aTenant !== bTenant) return aTenant ? 1 : -1;
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.fullName.localeCompare(b.fullName, 'vi');
      });
  }, [canManageShareholders, accounts, existingShareholderUserIds]);

  const availableAccountsToAdd = useMemo(
    () => selectableShareholderAccounts.filter((a) => !existingShareholderUserIds.has(a.id)),
    [selectableShareholderAccounts, existingShareholderUserIds]
  );

  const filteredPickerAccounts = useMemo(() => {
    const q = accountPickerSearch.trim().toLowerCase();
    return selectableShareholderAccounts.filter((acc) => {
      const tenant = isTenantAccount(acc);
      if (tenant && !accountPickerShowTenants) return false;
      if (accountPickerRole === 'admin' && acc.role !== 'admin') return false;
      if (
        accountPickerRole === 'manager' &&
        acc.role !== 'manager' &&
        acc.role !== 'accountant' &&
        acc.role !== 'staff'
      ) {
        return false;
      }
      if (
        accountPickerRole === 'seo' &&
        acc.role !== 'seo_leader' &&
        acc.role !== 'seo' &&
        acc.role !== 'viewer'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        acc.fullName.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q) ||
        `@${acc.username.toLowerCase()}`.includes(q)
      );
    });
  }, [
    selectableShareholderAccounts,
    accountPickerShowTenants,
    accountPickerRole,
    accountPickerSearch,
  ]);

  // Helper: compute exact monthly revenue/expense/profit snapshot synced with Thu – Chi & Lãi/Lỗ
  const computeBuildingMonthFinancials = useCallback(
    (b: Building, mKey: string, overrideEntries?: ShareholderCashflowEntry[]) => {
      const bRooms = shareholderRooms.filter((r) => r.buildingId === b.id);
      const bInvoices = shareholderInvoices.filter(
        (inv) => inv.buildingId === b.id && inv.monthKey === mKey
      );
      const rep =
        shareholderReports.find((r) => r.buildingId === b.id && r.monthKey === mKey) || null;
      const effFrom = getBuildingEffectiveFromMonth(b);
      const ledger = getBuildingMonthCashflowSummary(
        shareholderExpenses,
        b,
        bInvoices,
        mKey,
        bRooms,
        shareholderReports
      );
      if (
        ledger.isBeforeEffectiveMonth ||
        ledger.isPeriodLocked ||
        ledger.isFutureWithoutActivity ||
        mKey < effFrom
      ) {
        const emptyRev = {
          roomRentTotal: 0,
          electricityTotal: 0,
          waterTotal: 0,
          serviceFeeTotal: 0,
          parkingFeeTotal: 0,
          otherTotal: 0,
          totalRevenue: 0,
          paidCount: 0,
          totalRooms: bRooms.length,
          paidItems: [],
        };
        const emptyEntrySum = sumShareholderCashflowEntries([]);
        return {
          report: null,
          rev: emptyRev,
          entrySum: emptyEntrySum,
          ledger,
          activeRoomsCount: 0,
          hasRealCashActivity: false,
          isBeforeEffectiveMonth: ledger.isBeforeEffectiveMonth || mKey < effFrom,
          isPeriodLocked: ledger.isPeriodLocked || ledger.isFutureWithoutActivity,
          lockedLabel: ledger.lockedLabel || 'Chưa tới kỳ',
          unlockDisplayVi: ledger.unlockDisplayVi,
          effectiveFromMonth: effFrom,
          estimated: {
            revenue: 0,
            expenses: 0,
            netProfit: 0,
            autoBreakdown: { total: 0, rent: 0, maintenance: 0, other: 0 },
          },
          actual: {
            revenue: 0,
            expenses: 0,
            netProfit: 0,
            autoBreakdown: { total: 0, rent: 0, maintenance: 0, other: 0 },
          },
          monthRevenue: 0,
          monthExpenses: 0,
          netProfit: 0,
          autoBreakdown: { total: 0, rent: 0, maintenance: 0, other: 0 },
        };
      }
      const rev = computeBuildingMonthlyRevenue(b, bRooms, bInvoices, mKey);
      const entries = overrideEntries ?? getShareholderReportEntries(rep);
      const entrySum = sumShareholderCashflowEntries(entries);

      // 1. Estimated (Tạm tính): exact sync with Báo cáo Thu – Chi & Lãi/Lỗ (includes auto Thu tiền phòng, fees & master rent)
      let estAutoTotal = 0;
      let estAutoRent = 0;
      let estAutoMaintenance = 0;
      let estAutoOther = 0;
      (Object.keys(ledger.expenseByShareholderKey) as ShareholderExpenseKey[]).forEach((key) => {
        const ledgerVal = ledger.expenseByShareholderKey[key] || 0;
        const manualVal = Math.max(0, Number(entrySum.expenseByCategory[key]) || 0);
        const diff = Math.max(0, ledgerVal - manualVal);
        estAutoTotal += diff;
        if (key === 'rent') estAutoRent += diff;
        else if (key === 'maintenance') estAutoMaintenance += diff;
        else estAutoOther += diff;
      });
      const estimatedRevenue = Math.max(
        0,
        rev.totalRevenue + entrySum.totalIncome + ledger.extraIncomeForShareholders
      );
      const estimatedExpenses = entrySum.totalExpense + estAutoTotal;

      // 2. Actual (Thực thu - Thực chi): only collected invoices/direct-paid rooms, manual income/expenses,
      // saved end-of-month bills, maintenance, and master rent (avoid phantom negative loss on empty new month)
      const actualRevenue = Math.max(
        0,
        rev.totalRevenue + entrySum.totalIncome + ledger.manualIncomeTotal
      );
      const savedLedgerElec = ledger.electricityBillManual.isSaved
        ? ledger.electricityBillAmount
        : 0;
      const savedLedgerMgmt = ledger.propertyManagementFeeManual.isSaved
        ? ledger.propertyManagementFeeAmount
        : 0;
      const actualNonRentLedgerByKey = createEmptyShareholderExpenses();
      actualNonRentLedgerByKey.maintenance = ledger.maintenanceTotal;
      actualNonRentLedgerByKey.electricity = savedLedgerElec;
      actualNonRentLedgerByKey.management = savedLedgerMgmt;
      for (const r of ledger.manualExpenseRows) {
        const mapped =
          r.category === 'maintenance'
            ? 'maintenance'
            : r.category === 'electricity_water'
              ? 'electricity'
              : r.category === 'management' || r.category === 'internet_cleaning'
                ? 'management'
                : 'other';
        actualNonRentLedgerByKey[mapped] += Math.max(0, Math.round(Number(r.amount) || 0));
      }
      let actualAutoMaintenance = 0;
      let actualAutoOther = 0;
      let actualAutoNonRentExtra = 0;
      (Object.keys(actualNonRentLedgerByKey) as ShareholderExpenseKey[]).forEach((key) => {
        if (key === 'rent') return;
        const ledgerVal = actualNonRentLedgerByKey[key] || 0;
        const manualVal = Math.max(0, Number(entrySum.expenseByCategory[key]) || 0);
        const diff = Math.max(0, ledgerVal - manualVal);
        actualAutoNonRentExtra += diff;
        if (key === 'maintenance') actualAutoMaintenance += diff;
        else actualAutoOther += diff;
      });
      const manualRentEntry = Math.max(0, Number(entrySum.expenseByCategory.rent) || 0);
      const manualNonRent = Math.max(0, entrySum.totalExpense - manualRentEntry);
      const hasRealCashActivity =
        actualRevenue > 0 ||
        manualNonRent > 0 ||
        actualAutoNonRentExtra > 0 ||
        manualRentEntry > 0 ||
        ledger.autoMasterRent.isOverridden;
      const actualAutoRent = hasRealCashActivity
        ? Math.max(0, (ledger.expenseByShareholderKey.rent || 0) - manualRentEntry)
        : 0;
      const actualExpenses = hasRealCashActivity
        ? entrySum.totalExpense + actualAutoNonRentExtra + actualAutoRent
        : 0;
      const actualAutoTotal = actualAutoNonRentExtra + actualAutoRent;

      const isActual = profitMode === 'actual';
      const monthRevenue = isActual ? actualRevenue : estimatedRevenue;
      const monthExpenses = isActual ? actualExpenses : estimatedExpenses;

      return {
        report: rep,
        rev,
        entrySum,
        ledger,
        activeRoomsCount: ledger.autoRoomRent.activeRoomsCount,
        hasRealCashActivity,
        isBeforeEffectiveMonth: false,
        isPeriodLocked: false,
        lockedLabel: '',
        unlockDisplayVi: ledger.unlockDisplayVi,
        effectiveFromMonth: effFrom,
        estimated: {
          revenue: estimatedRevenue,
          expenses: estimatedExpenses,
          netProfit: estimatedRevenue - estimatedExpenses,
          autoBreakdown: {
            total: estAutoTotal,
            rent: estAutoRent,
            maintenance: estAutoMaintenance,
            other: estAutoOther,
          },
        },
        actual: {
          revenue: actualRevenue,
          expenses: actualExpenses,
          netProfit: actualRevenue - actualExpenses,
          autoBreakdown: {
            total: actualAutoTotal,
            rent: actualAutoRent,
            maintenance: actualAutoMaintenance,
            other: actualAutoOther,
          },
        },
        monthRevenue,
        monthExpenses,
        netProfit: monthRevenue - monthExpenses,
        autoBreakdown: isActual
          ? {
              total: actualAutoTotal,
              rent: actualAutoRent,
              maintenance: actualAutoMaintenance,
              other: actualAutoOther,
            }
          : {
              total: estAutoTotal,
              rent: estAutoRent,
              maintenance: estAutoMaintenance,
              other: estAutoOther,
            },
      };
    },
    [shareholderRooms, shareholderInvoices, shareholderReports, shareholderExpenses, profitMode]
  );

  // Monthly collected revenue strictly scoped to activeBuilding (or aggregated in 'all' mode)
  const revenueSummary = useMemo<BuildingRevenueSummary>(() => {
    if (isAllBuildingsMode) {
      return shareholderBuildings.reduce<BuildingRevenueSummary>(
        (acc, b) => {
          const r = computeBuildingMonthlyRevenue(b, shareholderRooms, shareholderInvoices, selectedMonth);
          return {
            totalRevenue: acc.totalRevenue + r.totalRevenue,
            paidCount: acc.paidCount + r.paidCount,
            totalRooms: acc.totalRooms + r.totalRooms,
            paidItems: acc.paidItems.concat(r.paidItems),
          };
        },
        { totalRevenue: 0, paidCount: 0, totalRooms: 0, paidItems: [] }
      );
    }
    if (!activeBuilding) {
      return { totalRevenue: 0, paidCount: 0, totalRooms: 0, paidItems: [] };
    }
    return computeBuildingMonthlyRevenue(
      activeBuilding,
      shareholderRooms,
      shareholderInvoices,
      selectedMonth
    );
  }, [isAllBuildingsMode, shareholderBuildings, activeBuilding, shareholderRooms, shareholderInvoices, selectedMonth]);

  const activeCashflowEntries = isSuperAdmin && !isAllBuildingsMode ? cashflowDraft : savedEntries;
  const activeCashflowSummary = useMemo(
    () => sumShareholderCashflowEntries(activeCashflowEntries),
    [activeCashflowEntries]
  );
  const totalManualIncome = activeCashflowSummary.totalIncome;
  const totalManualExpense = activeCashflowSummary.totalExpense;
  const ledgerCashflowForActiveMonth = useMemo(
    () =>
      !isAllBuildingsMode && activeBuilding
        ? getBuildingMonthCashflowSummary(
            shareholderExpenses,
            activeBuilding,
            shareholderInvoices,
            selectedMonth,
            shareholderRooms
          )
        : null,
    [isAllBuildingsMode, activeBuilding, shareholderExpenses, shareholderInvoices, selectedMonth, shareholderRooms]
  );

  const activeBuildingSnapshot = useMemo(
    () =>
      !isAllBuildingsMode && activeBuilding
        ? computeBuildingMonthFinancials(activeBuilding, selectedMonth, activeCashflowEntries)
        : null,
    [isAllBuildingsMode, activeBuilding, computeBuildingMonthFinancials, selectedMonth, activeCashflowEntries]
  );

  const allBuildingsMonthAggregate = useMemo(() => {
    if (!isAllBuildingsMode) return null;
    let totalRevenue = 0;
    let totalExpenses = 0;
    let estimatedRevenue = 0;
    let estimatedExpenses = 0;
    let actualRevenue = 0;
    let actualExpenses = 0;
    let activeRoomsCount = 0;
    let rent = 0;
    let maintenance = 0;
    let other = 0;
    let total = 0;
    const buildingBreakdownRows: Array<{
      building: Building;
      shortName: string;
      estimatedRevenue: number;
      estimatedExpenses: number;
      estimatedProfit: number;
      actualRevenue: number;
      actualExpenses: number;
      actualProfit: number;
      displayRevenue: number;
      displayExpenses: number;
      displayProfit: number;
      activeRoomsCount: number;
      paidCount: number;
      shareholdersCount: number;
      paidShareholdersCount: number;
    }> = [];

    for (const b of shareholderBuildings) {
      const snap = computeBuildingMonthFinancials(b, selectedMonth);
      if (!snap.isBeforeEffectiveMonth && !snap.isPeriodLocked) {
        totalRevenue += snap.monthRevenue;
        totalExpenses += snap.monthExpenses;
        estimatedRevenue += snap.estimated.revenue;
        estimatedExpenses += snap.estimated.expenses;
        actualRevenue += snap.actual.revenue;
        actualExpenses += snap.actual.expenses;
        activeRoomsCount += snap.activeRoomsCount;
        rent += snap.autoBreakdown.rent;
        maintenance += snap.autoBreakdown.maintenance;
        other += snap.autoBreakdown.other;
        total += snap.autoBreakdown.total;
      }

      const bPayouts = snap.report?.payouts || {};
      const shList = b.shareholders || [];
      const paidShCount = shList.filter(
        (sh) => (bPayouts[sh.id] || bPayouts[sh.userId])?.status === 'paid'
      ).length;

      buildingBreakdownRows.push({
        building: b,
        shortName: b.name.replace('Zin Home — ', ''),
        estimatedRevenue: snap.estimated.revenue,
        estimatedExpenses: snap.estimated.expenses,
        estimatedProfit: snap.estimated.netProfit,
        actualRevenue: snap.actual.revenue,
        actualExpenses: snap.actual.expenses,
        actualProfit: snap.actual.netProfit,
        displayRevenue: snap.monthRevenue,
        displayExpenses: snap.monthExpenses,
        displayProfit: snap.netProfit,
        activeRoomsCount: snap.activeRoomsCount,
        paidCount: snap.rev.paidCount,
        shareholdersCount: shList.length,
        paidShareholdersCount: paidShCount,
      });
    }
    return {
      totalRevenue,
      totalExpenses,
      estimatedRevenue,
      estimatedExpenses,
      actualRevenue,
      actualExpenses,
      activeRoomsCount,
      autoBreakdown: { total, rent, maintenance, other },
      buildingBreakdownRows,
    };
  }, [isAllBuildingsMode, shareholderBuildings, computeBuildingMonthFinancials, selectedMonth]);

  const effectiveMonthRevenue = useMemo(() => {
    if (isAllBuildingsMode && allBuildingsMonthAggregate) {
      return allBuildingsMonthAggregate.totalRevenue;
    }
    if (activeBuildingSnapshot) {
      return activeBuildingSnapshot.monthRevenue;
    }
    return 0;
  }, [isAllBuildingsMode, allBuildingsMonthAggregate, activeBuildingSnapshot]);

  const ledgerMaintenanceForMonth = useMemo(
    () =>
      !isAllBuildingsMode && activeBuilding
        ? getBuildingLedgerMaintenanceTotal(shareholderExpenses, activeBuilding.id, selectedMonth)
        : 0,
    [isAllBuildingsMode, activeBuilding, shareholderExpenses, selectedMonth]
  );
  const autoLinkedBreakdown = useMemo(() => {
    if (isAllBuildingsMode && allBuildingsMonthAggregate) {
      return allBuildingsMonthAggregate.autoBreakdown;
    }
    if (activeBuildingSnapshot) {
      return activeBuildingSnapshot.autoBreakdown;
    }
    return { total: 0, rent: 0, maintenance: 0, other: 0 };
  }, [isAllBuildingsMode, allBuildingsMonthAggregate, activeBuildingSnapshot]);
  const autoLinkedMaintenanceExtra = autoLinkedBreakdown.total;

  const totalExpenses = useMemo(() => {
    if (isAllBuildingsMode && allBuildingsMonthAggregate) {
      return allBuildingsMonthAggregate.totalExpenses;
    }
    if (activeBuildingSnapshot) {
      return activeBuildingSnapshot.monthExpenses;
    }
    return 0;
  }, [isAllBuildingsMode, allBuildingsMonthAggregate, activeBuildingSnapshot]);
  const nonZeroEntryCount = useMemo(
    () =>
      activeCashflowEntries.filter(
        (entry) => entry.amount > 0 || Boolean((entry.note || '').trim())
      ).length,
    [activeCashflowEntries]
  );

  const isExpensesDirty = useMemo(() => {
    if (!isSuperAdmin || isAllBuildingsMode) return false;
    const serialize = (list: ShareholderCashflowEntry[]) =>
      list
        .filter((e) => e.amount > 0 || Boolean((e.note || '').trim()))
        .map((e) => `${e.type}|${e.category}|${Math.max(0, Math.round(e.amount))}|${(e.note || '').trim()}`);
    const draftNorm = serialize(cashflowDraft);
    const savedNorm = serialize(savedEntries);
    if (draftNorm.length !== savedNorm.length) return true;
    return draftNorm.some((item, idx) => item !== savedNorm[idx]);
  }, [isSuperAdmin, isAllBuildingsMode, cashflowDraft, savedEntries]);

  const netProfit = effectiveMonthRevenue - totalExpenses;
  const isLoss = netProfit < 0;

  // Cumulative (lifetime) profit across all recorded periods for activeBuilding (or all buildings)
  const cumulativeStats = useMemo(() => {
    const targetBuildings = isAllBuildingsMode
      ? shareholderBuildings
      : activeBuilding
        ? [activeBuilding]
        : [];
    if (targetBuildings.length === 0) {
      return {
        totalRevenue: 0,
        totalExpenses: 0,
        totalProfit: 0,
        periodCount: 0,
        firstMonthKey: '',
        lastMonthKey: '',
        isLeaseEnded: false,
        leaseEndMonth: '',
        roiPercent: null as number | null,
      };
    }

    const currentMonthKey = getCurrentMonthIso();
    const maxMonthKey = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : currentMonthKey;
    let totalRevenue = 0;
    let totalExp = 0;
    const activeMonthSet = new Set<string>();
    let allEnded = true;
    let latestLeaseEndMonth = '';

    for (const b of targetBuildings) {
      const bId = b.id;
      const effFrom = getBuildingEffectiveFromMonth(b);
      const minValidMonth =
        effFrom > DEFAULT_MIN_REPORT_MONTH ? effFrom : DEFAULT_MIN_REPORT_MONTH;
      const bInvoices = shareholderInvoices.filter((inv) => inv.buildingId === bId);
      const bReports = shareholderReports.filter((r) => r.buildingId === bId);
      const bExpenses = shareholderExpenses.filter((e) => e.buildingId === bId);

      const leaseEndMonth =
        b.leaseEnd && /^\d{4}-\d{2}/.test(b.leaseEnd) ? b.leaseEnd.slice(0, 7) : '';
      const bEnded = Boolean(leaseEndMonth && leaseEndMonth < currentMonthKey);
      if (!bEnded) allEnded = false;
      if (leaseEndMonth && (!latestLeaseEndMonth || leaseEndMonth > latestLeaseEndMonth)) {
        latestLeaseEndMonth = leaseEndMonth;
      }

      const monthKeySet = new Set<string>();
      const addIfInRange = (mKey: string) => {
        if (
          /^\d{4}-\d{2}$/.test(mKey) &&
          mKey >= minValidMonth &&
          mKey <= maxMonthKey
        ) {
          monthKeySet.add(mKey);
        }
      };

      for (const r of bReports) addIfInRange(r.monthKey);
      for (const inv of bInvoices) addIfInRange(inv.monthKey);
      for (const exp of bExpenses) addIfInRange(getExpenseMonthKey(exp));
      addIfInRange(selectedMonth);
      if (!bEnded) addIfInRange(currentMonthKey);

      const reportByMonth = new Map(bReports.map((r) => [r.monthKey, r]));
      const sortedMonths = Array.from(monthKeySet).sort();

      for (const mKey of sortedMonths) {
        if (mKey < minValidMonth || mKey > maxMonthKey) continue;
        const isSingleSelected = !isAllBuildingsMode && mKey === selectedMonth;
        const rep = reportByMonth.get(mKey);

        let mRevenue = 0;
        let mExpenses = 0;
        if (isSingleSelected) {
          if (
            activeBuildingSnapshot?.isBeforeEffectiveMonth ||
            activeBuildingSnapshot?.isPeriodLocked
          ) {
            continue;
          }
          mRevenue = effectiveMonthRevenue;
          mExpenses = totalExpenses;
        } else {
          const snap = computeBuildingMonthFinancials(b, mKey);
          if (snap.isBeforeEffectiveMonth || snap.isPeriodLocked) {
            continue;
          }
          mRevenue = snap.monthRevenue;
          mExpenses = snap.monthExpenses;
        }

        if (mRevenue > 0 || mExpenses > 0 || Boolean(rep)) {
          activeMonthSet.add(mKey);
        }
        totalRevenue += mRevenue;
        totalExp += mExpenses;
      }
    }

    const sortedActiveMonths = Array.from(activeMonthSet).sort();
    const totalProfit = totalRevenue - totalExp;
    const roiPercent = savedTotalCapital > 0 ? (totalProfit / savedTotalCapital) * 100 : null;

    return {
      totalRevenue,
      totalExpenses: totalExp,
      totalProfit,
      periodCount: sortedActiveMonths.length,
      firstMonthKey: sortedActiveMonths[0] || '',
      lastMonthKey: sortedActiveMonths[sortedActiveMonths.length - 1] || '',
      isLeaseEnded: !isAllBuildingsMode && allEnded && Boolean(latestLeaseEndMonth),
      leaseEndMonth: latestLeaseEndMonth,
      roiPercent,
    };
  }, [
    isAllBuildingsMode,
    shareholderBuildings,
    activeBuilding,
    activeBuildingSnapshot,
    shareholderInvoices,
    shareholderReports,
    shareholderExpenses,
    selectedMonth,
    effectiveMonthRevenue,
    totalExpenses,
    savedTotalCapital,
    computeBuildingMonthFinancials,
  ]);
  const isCumulativeLoss = cumulativeStats.totalProfit < 0;

  type ProfitRowItem = BuildingShareholder & {
    effectivePercentage: number;
    shareAmount: number;
    status: 'paid' | 'unpaid';
    paidAt: string;
    paidBuildingsCount?: number;
    totalBuildingsCount?: number;
  };

  const profitRows = useMemo<ProfitRowItem[]>(() => {
    if (isAllBuildingsMode) {
      const map = new Map<
        string,
        {
          userId: string;
          fullName: string;
          username: string;
          contributedAmount: number;
          shareAmount: number;
          paidBuildingsCount: number;
          totalBuildingsCount: number;
          lastPaidAt: string;
          addedAt: string;
        }
      >();
      for (const b of shareholderBuildings) {
        const snap = computeBuildingMonthFinancials(b, selectedMonth);
        const bBlocked = Boolean(snap.isBeforeEffectiveMonth || snap.isPeriodLocked);
        const bCapital = Math.max(0, Number(b.totalCapital) || 0);
        const bPayouts = snap.report?.payouts || {};
        for (const sh of b.shareholders || []) {
          const linkedAcc = resolveShareholderUserAccount(sh, accounts);
          const rowKey =
            linkedAcc?.id ||
            String(sh.userId || sh.shareholderId || '').trim() ||
            `unlinked_${sh.id}`;
          const shPct =
            bCapital > 0 ? calculateShareholderPercentage(sh.contributedAmount, bCapital) : 0;
          const bActive = !bBlocked && isShareholderActiveInMonth(sh, selectedMonth);
          const bShare = bActive ? Math.round((snap.netProfit * shPct) / 100) : 0;
          const payout = bPayouts[sh.id] || bPayouts[rowKey] || bPayouts[sh.userId];
          const isPaid = payout?.status === 'paid';
          const existing = map.get(rowKey);
          if (existing) {
            existing.contributedAmount += Math.max(0, Number(sh.contributedAmount) || 0);
            existing.shareAmount += bShare;
            existing.totalBuildingsCount += 1;
            if (isPaid) {
              existing.paidBuildingsCount += 1;
              if (payout?.paidAt && (!existing.lastPaidAt || payout.paidAt > existing.lastPaidAt)) {
                existing.lastPaidAt = payout.paidAt;
              }
            }
          } else {
            map.set(rowKey, {
              userId: rowKey,
              fullName: linkedAcc?.fullName || sh.fullName || sh.username || 'Cổ đông',
              username: linkedAcc?.username || sh.username || '',
              contributedAmount: Math.max(0, Number(sh.contributedAmount) || 0),
              shareAmount: bShare,
              paidBuildingsCount: isPaid ? 1 : 0,
              totalBuildingsCount: 1,
              lastPaidAt: isPaid ? payout?.paidAt || '' : '',
              addedAt: sh.addedAt || '',
            });
          }
        }
      }
      return Array.from(map.values())
        .sort((a, b) => b.contributedAmount - a.contributedAmount || a.fullName.localeCompare(b.fullName, 'vi'))
        .map((item) => {
          const effectivePercentage =
            savedTotalCapital > 0
              ? calculateShareholderPercentage(item.contributedAmount, savedTotalCapital)
              : 0;
          const allPaid =
            item.totalBuildingsCount > 0 && item.paidBuildingsCount === item.totalBuildingsCount;
          return {
            id: item.userId,
            userId: item.userId,
            fullName: item.fullName,
            username: item.username,
            contributedAmount: item.contributedAmount,
            percentage: effectivePercentage,
            effectivePercentage,
            addedAt: item.addedAt,
            shareAmount: item.shareAmount,
            status: allPaid ? ('paid' as const) : ('unpaid' as const),
            paidAt: item.lastPaidAt,
            paidBuildingsCount: item.paidBuildingsCount,
            totalBuildingsCount: item.totalBuildingsCount,
          };
        });
    }

    const payouts = savedReport?.payouts || {};
    const bBlocked = Boolean(
      activeBuildingSnapshot?.isBeforeEffectiveMonth || activeBuildingSnapshot?.isPeriodLocked
    );

    return shareholdersWithPct.map((s) => {
      const payout = payouts[s.id] || payouts[s.userId];
      const isPaid = payout?.status === 'paid';
      const isActive = !bBlocked && isShareholderActiveInMonth(s, selectedMonth);
      const shareAmount = isActive ? Math.round((netProfit * s.effectivePercentage) / 100) : 0;
      return {
        ...s,
        shareAmount,
        status: isPaid ? ('paid' as const) : ('unpaid' as const),
        paidAt: payout?.paidAt || '',
      };
    });
  }, [
    isAllBuildingsMode,
    shareholderBuildings,
    computeBuildingMonthFinancials,
    selectedMonth,
    accounts,
    savedTotalCapital,
    shareholdersWithPct,
    activeBuildingSnapshot,
    netProfit,
    savedReport,
  ]);

  const totalDistributed = useMemo(
    () => profitRows.reduce((sum, r) => sum + r.shareAmount, 0),
    [profitRows]
  );
  const paidShareholderCount = useMemo(
    () => profitRows.filter((r) => r.status === 'paid').length,
    [profitRows]
  );

  // Period reconciliation status badge & formula explanation for Tổng lợi nhuận tháng + Chia lợi nhuận
  const profitStatusMeta = useMemo(() => {
    const estRev = isAllBuildingsMode
      ? allBuildingsMonthAggregate?.estimatedRevenue || 0
      : activeBuildingSnapshot?.estimated.revenue || 0;
    const actRev = isAllBuildingsMode
      ? allBuildingsMonthAggregate?.actualRevenue || 0
      : activeBuildingSnapshot?.actual.revenue || 0;
    const totalActiveRooms = isAllBuildingsMode
      ? allBuildingsMonthAggregate?.activeRoomsCount || 0
      : activeBuildingSnapshot?.activeRoomsCount || 0;

    const allPayoutsDone =
      profitRows.length > 0 &&
      paidShareholderCount === profitRows.length &&
      (effectiveMonthRevenue > 0 || totalExpenses > 0);

    const allPreEffective = isAllBuildingsMode
      ? shareholderBuildings.length > 0 &&
        shareholderBuildings.every((b) => selectedMonth < getBuildingEffectiveFromMonth(b))
      : Boolean(activeBuildingSnapshot?.isBeforeEffectiveMonth);

    const lockedMeta = isAllBuildingsMode
      ? (() => {
          const snaps = shareholderBuildings.map((b) =>
            computeBuildingMonthFinancials(b, selectedMonth)
          );
          const eligibleSnaps = snaps.filter((s) => !s.isBeforeEffectiveMonth);
          const lockedSnaps = eligibleSnaps.filter((s) => s.isPeriodLocked);
          return {
            allLocked: eligibleSnaps.length > 0 && lockedSnaps.length === eligibleSnaps.length,
            firstLockedLabel: lockedSnaps[0]?.lockedLabel || '',
          };
        })()
      : {
          allLocked: Boolean(activeBuildingSnapshot?.isPeriodLocked),
          firstLockedLabel: activeBuildingSnapshot?.lockedLabel || '',
        };

    if (allPreEffective) {
      return {
        label: 'Chưa đến kỳ thu',
        shortLabel: 'Chưa đến kỳ',
        badgeClass: 'bg-[#FEF3C7] border-[#F59E0B]/45 text-[#92400E]',
        estRev: 0,
        actRev: 0,
      };
    }

    if (lockedMeta.allLocked) {
      return {
        label: lockedMeta.firstLockedLabel || `Chưa mở kỳ ${selectedMonth.slice(5, 7)}/${selectedMonth.slice(0, 4)}`,
        shortLabel: 'Chưa mở kỳ',
        badgeClass: 'bg-[#FEF3C7] border-[#F59E0B]/45 text-[#92400E]',
        estRev: 0,
        actRev: 0,
      };
    }

    if (allPayoutsDone) {
      return {
        label: 'Đã chốt kỳ',
        shortLabel: 'Đã chốt kỳ',
        badgeClass: 'bg-emerald-50 border-emerald-200 text-emerald-700',
        estRev,
        actRev,
      };
    }
    if (
      totalActiveRooms === 0 &&
      estRev === 0 &&
      actRev === 0 &&
      effectiveMonthRevenue === 0 &&
      totalExpenses === 0
    ) {
      return {
        label: 'Chưa phát sinh',
        shortLabel: 'Chưa phát sinh',
        badgeClass: 'bg-slate-100 border-slate-200 text-slate-600',
        estRev,
        actRev,
      };
    }
    if (actRev === 0 && estRev > 0) {
      return {
        label: 'Tạm tính (chưa chốt thu)',
        shortLabel: 'Tạm tính (chưa thu)',
        badgeClass: 'bg-[#FEF3C7] border-[#F59E0B]/45 text-[#92400E]',
        estRev,
        actRev,
      };
    }
    if (actRev === 0 && estRev === 0 && totalExpenses > 0) {
      return {
        label: 'Chưa có thu kỳ này',
        shortLabel: 'Chưa có thu',
        badgeClass: 'bg-rose-50 border-rose-200 text-rose-700',
        estRev,
        actRev,
      };
    }
    if (estRev > actRev) {
      return {
        label: 'Tạm tính (thu một phần)',
        shortLabel: 'Thu 1 phần',
        badgeClass: 'bg-[#FEF3C7] border-[#F59E0B]/45 text-[#92400E]',
        estRev,
        actRev,
      };
    }
    return {
      label: 'Đã thu đủ (chờ chi)',
      shortLabel: 'Đã thu đủ',
      badgeClass: 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]',
      estRev,
      actRev,
    };
  }, [
    isAllBuildingsMode,
    shareholderBuildings,
    selectedMonth,
    allBuildingsMonthAggregate,
    activeBuildingSnapshot,
    profitRows.length,
    paidShareholderCount,
    effectiveMonthRevenue,
    totalExpenses,
  ]);

  // List of all unique shareholders across scoped buildings (used only by Super Admin picker)
  const portfolioInvestors = useMemo(() => {
    if (!isSuperAdmin) return [];
    const map = new Map<
      string,
      { userId: string; fullName: string; username: string; buildingCount: number }
    >();
    for (const b of shareholderBuildings) {
      const seenInBuilding = new Set<string>();
      for (const sh of b.shareholders || []) {
        const acc = resolveShareholderUserAccount(sh, accounts);
        const resolvedId = acc?.id || String(sh.userId || sh.shareholderId || '').trim();
        if (!resolvedId || seenInBuilding.has(resolvedId)) continue;
        seenInBuilding.add(resolvedId);
        const existing = map.get(resolvedId);
        if (existing) {
          existing.buildingCount += 1;
        } else {
          map.set(resolvedId, {
            userId: resolvedId,
            fullName: acc?.fullName || sh.fullName || sh.username || 'Cổ đông',
            username: acc?.username || sh.username || '',
            buildingCount: 1,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.buildingCount !== a.buildingCount) return b.buildingCount - a.buildingCount;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });
  }, [isSuperAdmin, shareholderBuildings, accounts]);

  const effectivePortfolioUserId = useMemo(() => {
    if (!isSuperAdmin) return activeAccount.id;
    if (portfolioUserId && portfolioInvestors.some((inv) => inv.userId === portfolioUserId)) {
      return portfolioUserId;
    }
    const selfInv = portfolioInvestors.find((inv) => inv.userId === activeAccount.id);
    if (selfInv && selfInv.buildingCount >= 2) return selfInv.userId;
    return portfolioInvestors[0]?.userId || '';
  }, [isSuperAdmin, activeAccount.id, portfolioUserId, portfolioInvestors]);

  // Count how many permitted buildings each shareholder participates in (strictly inside shareholderBuildings)
  const visibleBuildingCountByUserId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of shareholderBuildings) {
      const seen = new Set<string>();
      for (const sh of b.shareholders || []) {
        const acc = isSuperAdmin ? resolveShareholderUserAccount(sh, accounts) : undefined;
        const resolvedId = acc?.id || String(sh.userId || sh.shareholderId || '').trim();
        if (!resolvedId || seen.has(resolvedId)) continue;
        seen.add(resolvedId);
        counts.set(resolvedId, (counts.get(resolvedId) || 0) + 1);
      }
    }
    return counts;
  }, [shareholderBuildings, isSuperAdmin, accounts]);

  // Shared per-shareholder aggregation across strictly whitelist-scoped shareholderBuildings
  const buildShareholderPortfolio = useCallback(
    (
      targetUserId: string,
      monthKeys: string[],
      fallbackName?: string
    ): ShareholderPortfolioSummary | null => {
      if (!targetUserId) return null;
      const validMonths = monthKeys.filter((m) => /^\d{4}-\d{2}$/.test(m));
      const effectiveMonths = validMonths.length > 0 ? validMonths : [selectedMonth];

      const items: ShareholderPortfolioItem[] = [];
      let matchedFullName = '';
      let matchedUsername = '';

      const targetUserObj =
        accountById.get(targetUserId) ||
        (targetUserId === activeAccount.id ? activeAccount : undefined);
      const allowAllUsers = isSuperAdmin ? accounts : undefined;

      for (const b of shareholderBuildings) {
        const sh = (b.shareholders || []).find((s) =>
          targetUserObj
            ? matchShareholderToUser(s, targetUserObj, { allUsers: allowAllUsers })
            : s.userId === targetUserId || (s.shareholderId && s.shareholderId === targetUserId)
        );
        if (!sh) continue;
        if (!matchedFullName && sh.fullName) matchedFullName = sh.fullName;
        if (!matchedUsername && sh.username) matchedUsername = sh.username;

        const bCapital = Math.max(0, Number(b.totalCapital) || 0);
        const contributedAmount = Math.max(0, Number(sh.contributedAmount) || 0);
        const percentage =
          bCapital > 0 ? calculateShareholderPercentage(contributedAmount, bCapital) : 0;

        const isCurrentlyActive = activeBuilding?.id === b.id;
        const bRooms = shareholderRooms.filter((r) => r.buildingId === b.id);
        const bInvoices = shareholderInvoices.filter((inv) => inv.buildingId === b.id);

        let bRevenue = 0;
        let bExpenses = 0;
        let shareAmount = 0;
        let paidMonthsCount = 0;
        let paidShareAmount = 0;
        let lastPaidAt = '';
        let hasUnsavedExpenses = false;

        const effFrom = getBuildingEffectiveFromMonth(b);
        const minValidMonth =
          effFrom > DEFAULT_MIN_REPORT_MONTH ? effFrom : DEFAULT_MIN_REPORT_MONTH;

        for (const mKey of effectiveMonths) {
          if (mKey < minValidMonth) continue;
          const isActiveMonthDraft = isCurrentlyActive && mKey === selectedMonth;
          const snap = computeBuildingMonthFinancials(
            b,
            mKey,
            isActiveMonthDraft && isSuperAdmin ? activeCashflowEntries : undefined
          );
          if (snap.isBeforeEffectiveMonth || snap.isPeriodLocked) continue;

          const report = snap.report;
          const mRevenue =
            isActiveMonthDraft && isSuperAdmin ? effectiveMonthRevenue : snap.monthRevenue;
          const mExpenses =
            isActiveMonthDraft && isSuperAdmin ? totalExpenses : snap.monthExpenses;
          const mNetProfit = mRevenue - mExpenses;
          const mShareAmount = Math.round(mNetProfit * (percentage / 100));
          const payout = report?.payouts?.[sh.id] || report?.payouts?.[sh.userId];
          const isMonthPaid = payout?.status === 'paid';

          bRevenue += mRevenue;
          bExpenses += mExpenses;
          shareAmount += mShareAmount;
          if (isMonthPaid) {
            paidMonthsCount += 1;
            paidShareAmount += mShareAmount;
            if (payout?.paidAt && (!lastPaidAt || payout.paidAt > lastPaidAt)) {
              lastPaidAt = payout.paidAt;
            }
          }
          if (isActiveMonthDraft && isSuperAdmin && isExpensesDirty) {
            hasUnsavedExpenses = true;
          }
        }

        const buildingNetProfit = bRevenue - bExpenses;
        const totalMonthsCount = effectiveMonths.length;

        items.push({
          building: b,
          shareholderId: sh.id,
          shortName: b.name.replace('Zin Home — ', ''),
          district: getEffectiveBuildingDistrict(b),
          address: b.address || '',
          contributedAmount,
          percentage,
          buildingTotalCapital: bCapital,
          buildingRevenue: bRevenue,
          buildingExpenses: bExpenses,
          buildingNetProfit,
          shareAmount,
          status: paidMonthsCount === totalMonthsCount && totalMonthsCount > 0 ? 'paid' : 'unpaid',
          paidAt: lastPaidAt,
          paidMonthsCount,
          totalMonthsCount,
          paidShareAmount,
          hasUnsavedExpenses,
        });
      }

      const totalCapitalContributed = items.reduce((sum, it) => sum + it.contributedAmount, 0);
      const totalBuildingRevenue = items.reduce((sum, it) => sum + it.buildingRevenue, 0);
      const totalBuildingExpenses = items.reduce((sum, it) => sum + it.buildingExpenses, 0);
      const totalBuildingNetProfit = items.reduce((sum, it) => sum + it.buildingNetProfit, 0);
      const totalShareProfit = items.reduce((sum, it) => sum + it.shareAmount, 0);
      const paidCount = items.filter((it) => it.status === 'paid').length;
      const paidShareProfit = items.reduce((sum, it) => sum + it.paidShareAmount, 0);
      const totalPaidSlots = items.reduce((sum, it) => sum + it.paidMonthsCount, 0);
      const totalPayoutSlots = items.length * effectiveMonths.length;

      const targetInvestor = portfolioInvestors.find((inv) => inv.userId === targetUserId);
      const linkedAcc = isSuperAdmin ? accountById.get(targetUserId) : undefined;
      const isSelf = targetUserId === activeAccount.id;
      const displayName = isSelf
        ? activeAccount.fullName
        : matchedFullName ||
          targetInvestor?.fullName ||
          linkedAcc?.fullName ||
          fallbackName ||
          'Cổ đông';
      const username = isSuperAdmin
        ? linkedAcc?.username || targetInvestor?.username || matchedUsername || ''
        : '';

      return {
        userId: targetUserId,
        displayName,
        username,
        isSelf,
        monthKeys: effectiveMonths,
        items,
        totalCapitalContributed,
        totalBuildingRevenue,
        totalBuildingExpenses,
        totalBuildingNetProfit,
        totalShareProfit,
        paidCount,
        paidShareProfit,
        totalPaidSlots,
        totalPayoutSlots,
      };
    },
    [
      shareholderBuildings,
      selectedMonth,
      activeBuilding?.id,
      computeBuildingMonthFinancials,
      activeCashflowEntries,
      isSuperAdmin,
      effectiveMonthRevenue,
      totalExpenses,
      isExpensesDirty,
      portfolioInvestors,
      accountById,
      accounts,
      activeAccount,
    ]
  );

  const portfolioMonthKeys = useMemo(() => [selectedMonth], [selectedMonth]);

  // Multi-building portfolio aggregation (strictly inside whitelist-scoped shareholderBuildings)
  const portfolioSummary = useMemo(
    () => buildShareholderPortfolio(effectivePortfolioUserId, portfolioMonthKeys),
    [buildShareholderPortfolio, effectivePortfolioUserId, portfolioMonthKeys]
  );

  // Selected shareholder detail breakdown aggregation across the selected date range
  const detailSummary = useMemo(
    () =>
      detailShareholder
        ? buildShareholderPortfolio(
            detailShareholder.userId,
            detailMonthKeys,
            detailShareholder.fallbackName
          )
        : null,
    [buildShareholderPortfolio, detailShareholder, detailMonthKeys]
  );

  const showPortfolioCard = isSuperAdmin
    ? portfolioInvestors.length > 0 && Boolean(portfolioSummary)
    : Boolean(portfolioSummary && portfolioSummary.items.length >= 2);
  const isPortfolioExpanded = isSuperAdmin
    ? (portfolioExpandedOverride ?? Boolean(portfolioSummary && portfolioSummary.items.length >= 2))
    : portfolioExpandedOverride !== false;

  const handleSaveCapital = async () => {
    if (!isSuperAdmin || !activeBuilding) return;
    setSavingCapital(true);
    await saveBuildingShareholders(activeBuilding.id, draftTotalCapital, shareholders);
    setSavingCapital(false);
  };

  const handleAddShareholder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageShareholders || !activeBuilding) return;
    const picked = accountById.get(addUserId);
    if (!picked || isSuperAdminAccount(picked) || picked.username.toLowerCase() === 'admin') {
      showToast('Vui lòng chọn tài khoản cổ đông.');
      return;
    }
    if (existingShareholderUserIds.has(picked.id)) {
      showToast('Tài khoản này đã có trong danh sách cổ đông của tòa nhà.');
      return;
    }
    const amount = parseGroupedNumber(addAmountInput);
    if (amount <= 0) {
      showToast('Vui lòng nhập số tiền góp vốn lớn hơn 0.');
      return;
    }
    const cleanStartMonth =
      normalizeMonthKey(addStartMonth) ||
      getBuildingEffectiveFromMonth(activeBuilding) ||
      DEFAULT_MIN_REPORT_MONTH;
    const rawEndMonth = normalizeMonthKey(addEndMonth);
    if (rawEndMonth && rawEndMonth < cleanStartMonth) {
      showToast('Kỳ kết thúc (Đến kỳ) phải lớn hơn hoặc bằng Từ kỳ.');
      return;
    }
    const targetCapital = isCapitalDirty ? draftTotalCapital : savedTotalCapital;
    const nextItem: BuildingShareholder = {
      id: createSafeId('sh'),
      userId: picked.id,
      fullName: picked.fullName || picked.username,
      username: picked.username,
      contributedAmount: amount,
      percentage: calculateShareholderPercentage(amount, targetCapital),
      startMonth: cleanStartMonth,
      endMonth: rawEndMonth,
      note: addNote.trim() || undefined,
      addedAt: new Date().toISOString(),
    };
    setSavingShareholder(true);
    const ok = await saveBuildingShareholders(activeBuilding.id, targetCapital, [
      ...shareholders,
      nextItem,
    ]);
    setSavingShareholder(false);
    if (ok) {
      setAddUserId('');
      setAddAmountInput('');
      setAddStartMonth(DEFAULT_MIN_REPORT_MONTH);
      setAddEndMonth('');
      setAddNote('');
      setShowAddForm(false);
      setShowAccountPickerModal(false);
      setAccountPickerSearch('');
    }
  };

  const getShareholderMemberships = useCallback(
    (userId: string) => {
      const targetUserObj =
        accountById.get(userId) || (userId === activeAccount.id ? activeAccount : undefined);
      const allowAllUsers = isSuperAdmin ? accounts : undefined;
      const list: Array<{ building: Building; entry: BuildingShareholder }> = [];
      for (const b of shareholderBuildings) {
        const entry = (b.shareholders || []).find((s) =>
          targetUserObj
            ? matchShareholderToUser(s, targetUserObj, { allUsers: allowAllUsers })
            : s.userId === userId || (s.shareholderId && s.shareholderId === userId)
        );
        if (entry) list.push({ building: b, entry });
      }
      return list;
    },
    [shareholderBuildings, accountById, activeAccount, isSuperAdmin, accounts]
  );

  const handleStartEditShareholder = (sh: BuildingShareholder) => {
    if (!canManageShareholders) return;
    if (!isAllBuildingsMode && activeBuilding) {
      setEditBuildingId(activeBuilding.id);
      setEditingShareholderId(sh.id);
      setEditAmountInput(formatGroupedNumber(sh.contributedAmount));
      setEditStartMonth(getShareholderStartMonth(sh));
      setEditEndMonth(normalizeMonthKey(sh.endMonth) || '');
      setEditNote(sh.note || '');
      return;
    }
    const memberships = getShareholderMemberships(sh.userId);
    if (memberships.length === 0) return;
    const first = memberships[0];
    setEditBuildingId(first.building.id);
    setEditingShareholderId(sh.id);
    setEditAmountInput(formatGroupedNumber(first.entry.contributedAmount));
    setEditStartMonth(getShareholderStartMonth(first.entry));
    setEditEndMonth(normalizeMonthKey(first.entry.endMonth) || '');
    setEditNote(first.entry.note || '');
  };

  const handleChangeEditBuilding = (userId: string, nextBuildingId: string) => {
    setEditBuildingId(nextBuildingId);
    const memberships = getShareholderMemberships(userId);
    const picked = memberships.find((m) => m.building.id === nextBuildingId);
    if (picked) {
      setEditAmountInput(formatGroupedNumber(picked.entry.contributedAmount));
      setEditStartMonth(getShareholderStartMonth(picked.entry));
      setEditEndMonth(normalizeMonthKey(picked.entry.endMonth) || '');
      setEditNote(picked.entry.note || '');
    }
  };

  const handleSaveEditShareholder = async (sh: BuildingShareholder) => {
    if (!canManageShareholders) return;
    const targetBuilding = isAllBuildingsMode
      ? shareholderBuildings.find((b) => b.id === editBuildingId) ||
        getShareholderMemberships(sh.userId)[0]?.building ||
        null
      : activeBuilding;
    if (!targetBuilding) return;

    const amount = parseGroupedNumber(editAmountInput);
    if (amount <= 0) {
      showToast('Số tiền góp vốn phải lớn hơn 0.');
      return;
    }
    const cleanStartMonth =
      normalizeMonthKey(editStartMonth) ||
      getBuildingEffectiveFromMonth(targetBuilding) ||
      DEFAULT_MIN_REPORT_MONTH;
    const rawEndMonth = normalizeMonthKey(editEndMonth);
    if (rawEndMonth && rawEndMonth < cleanStartMonth) {
      showToast('Kỳ kết thúc (Đến kỳ) phải lớn hơn hoặc bằng Từ kỳ.');
      return;
    }
    const targetCapital = Math.max(0, Number(targetBuilding.totalCapital) || 0);
    const targetList = targetBuilding.shareholders || [];
    const nextList = targetList.map((item) =>
      item.id === sh.id || item.userId === sh.userId
        ? {
            ...item,
            contributedAmount: amount,
            percentage: calculateShareholderPercentage(amount, targetCapital),
            startMonth: cleanStartMonth,
            endMonth: rawEndMonth,
            note: editNote.trim() || undefined,
          }
        : item
    );
    setSavingShareholder(true);
    const ok = await saveBuildingShareholders(targetBuilding.id, targetCapital, nextList);
    setSavingShareholder(false);
    if (ok) {
      setEditingShareholderId(null);
      setEditBuildingId('');
    }
  };

  const handleDeleteShareholder = (sh: BuildingShareholder) => {
    if (!canManageShareholders) return;
    if (!isAllBuildingsMode && activeBuilding) {
      const shortBuilding = activeBuilding.name.replace('Zin Home — ', '');
      requestDelete({
        title: 'Xóa cổ đông khỏi tòa nhà',
        subtitle: `${shortBuilding} · Góp ${formatVND(sh.contributedAmount)}`,
        description: (
          <span>
            Tài khoản <strong>{sh.fullName}</strong> sẽ bị gỡ khỏi danh sách cổ đông của tòa nhà{' '}
            <strong>{shortBuilding}</strong> và không còn quyền xem dữ liệu cổ đông/lợi nhuận của
            tòa nhà này.
          </span>
        ),
        confirmText: sh.fullName.trim(),
        onConfirm: async () => {
          const nextList = shareholders.filter((item) => item.id !== sh.id);
          await saveBuildingShareholders(activeBuilding.id, savedTotalCapital, nextList);
        },
      });
      return;
    }

    const memberships = getShareholderMemberships(sh.userId);
    if (memberships.length === 0) return;
    const buildingNames = memberships
      .map((m) => m.building.name.replace('Zin Home — ', ''))
      .join(', ');
    requestDelete({
      title:
        memberships.length === 1
          ? 'Xóa cổ đông khỏi tòa nhà'
          : `Xóa cổ đông khỏi ${memberships.length} tòa nhà`,
      subtitle: `${buildingNames} · Góp ${formatVND(sh.contributedAmount)}`,
      description: (
        <span>
          Tài khoản <strong>{sh.fullName}</strong> sẽ bị gỡ khỏi danh sách cổ đông tại{' '}
          <strong>{buildingNames}</strong> và hệ thống sẽ tự động tính lại tổng vốn, tỷ lệ % và
          phân bổ lợi nhuận trên Cloud Firestore.
        </span>
      ),
      confirmText: sh.fullName.trim(),
      onConfirm: async () => {
        for (const m of memberships) {
          const bCapital = Math.max(0, Number(m.building.totalCapital) || 0);
          const nextList = (m.building.shareholders || []).filter(
            (item) => item.userId !== sh.userId && item.id !== m.entry.id
          );
          await saveBuildingShareholders(m.building.id, bCapital, nextList);
        }
      },
    });
  };

  const handleCashflowTypeChange = (rowId: string, nextType: ShareholderCashflowType) => {
    setCashflowDraft((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, type: nextType } : row))
    );
  };

  const handleCashflowCategoryChange = (rowId: string, nextCategory: ShareholderExpenseKey) => {
    setCashflowDraft((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              category: nextCategory,
              note: nextCategory === 'other' ? row.note : undefined,
            }
          : row
      )
    );
  };

  const handleCashflowAmountChange = (rowId: string, raw: string) => {
    const parsed = parseGroupedNumber(raw);
    setCashflowDraft((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, amount: parsed } : row))
    );
  };

  const handleCashflowNoteChange = (rowId: string, note: string) => {
    setCashflowDraft((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, note } : row))
    );
  };

  const handleAddCashflowRow = () => {
    if (!isSuperAdmin) return;
    const usedExpenseCats = new Set(
      cashflowDraft.filter((e) => e.type === 'expense').map((e) => e.category)
    );
    const nextCat =
      SHAREHOLDER_EXPENSE_CATEGORIES.find((c) => !usedExpenseCats.has(c.key))?.key || 'other';
    setCashflowDraft((prev) => [
      ...prev,
      {
        id: createSafeId('cf'),
        type: 'expense',
        category: nextCat,
        amount: 0,
      },
    ]);
  };

  const handleRemoveCashflowRow = (entry: ShareholderCashflowEntry) => {
    if (!isSuperAdmin) return;
    const cat = SHAREHOLDER_EXPENSE_CATEGORIES.find((c) => c.key === entry.category);
    const label = cat?.label || entry.category;
    const typeLabel = entry.type === 'income' ? 'Thu' : 'Chi';
    const isSaved = savedEntries.some((s) => s.id === entry.id);

    requestDelete({
      title: `Xóa khoản ${typeLabel.toLowerCase()} tháng`,
      subtitle: isSaved
        ? `Tháng ${formatMonthLabel(selectedMonth)} · Đã lưu ${typeLabel} ${formatVND(entry.amount)}`
        : `Tháng ${formatMonthLabel(selectedMonth)} · Chưa lưu (${formatVND(entry.amount)})`,
      description: (
        <span>
          Khoản <strong>{typeLabel} · {label}</strong> ({formatVND(entry.amount)}) sẽ bị xóa khỏi
          danh sách thu/chi tháng <strong>{formatMonthLabel(selectedMonth)}</strong>.
          {isSaved ? (
            <>
              {' '}
              Sau khi bấm <strong>Đồng ý</strong>, hãy bấm <strong>Lưu thu / chi tháng</strong> để
              cập nhật lên Cloud.
            </>
          ) : null}
        </span>
      ),
      confirmText: label,
      onConfirm: () => {
        setCashflowDraft((prev) => prev.filter((row) => row.id !== entry.id));
        if (isSaved) {
          showToast(`Đã xóa "${typeLabel} · ${label}". Bấm "Lưu thu / chi tháng" để đồng bộ Cloud.`);
        }
      },
    });
  };

  const handleResetExpenseDraft = () => {
    setCashflowDraft(savedEntries);
  };

  const handleSaveExpenses = async () => {
    if (!isSuperAdmin || !activeBuilding) return;
    setSavingExpenses(true);
    const cleanRows = cashflowDraft.filter(
      (e) => e.amount > 0 || Boolean((e.note || '').trim())
    );
    const summed = sumShareholderCashflowEntries(cleanRows);
    const mergedOtherNote = cleanRows
      .filter((e) => e.category === 'other' && (e.note || '').trim())
      .map((e) => (e.note || '').trim())
      .join(' · ');
    const ok = await saveShareholderMonthlyReport(
      activeBuilding.id,
      selectedMonth,
      summed.expenseByCategory,
      mergedOtherNote,
      cleanRows
    );
    if (ok) {
      setCashflowDraft(cleanRows);
    }
    setSavingExpenses(false);
  };

  const handleTogglePayout = (
    row: {
      id: string;
      fullName: string;
      shareAmount: number;
      status: 'paid' | 'unpaid';
    },
    targetBuilding?: { id: string; name: string },
    targetMonthKey?: string
  ) => {
    const resolvedBuilding = targetBuilding || activeBuilding;
    const resolvedMonthKey = targetMonthKey || selectedMonth;
    if (!canManageShareholders || !resolvedBuilding) return;
    const nextStatus = row.status === 'paid' ? 'unpaid' : 'paid';
    const shortBld = resolvedBuilding.name.replace('Zin Home — ', '');
    const monthLabel = formatMonthLabel(resolvedMonthKey);
    const busyKey = `${resolvedBuilding.id}:${row.id}`;
    requestConfirm({
      title: 'Xác nhận đổi trạng thái chi trả',
      subtitle: `${shortBld} · Kỳ T${monthLabel}`,
      targetName: row.fullName,
      tone: nextStatus === 'paid' ? 'teal' : 'amber',
      changes: [
        {
          label: `Chi trả cổ đông tháng ${monthLabel}`,
          from: row.status === 'paid' ? 'Đã chuyển khoản' : 'Chưa chi',
          to: nextStatus === 'paid' ? 'Đã chuyển khoản' : 'Chưa chi',
        },
      ],
      description: (
        <span>
          Số tiền phân bổ kỳ T{monthLabel}:{' '}
          <strong className="text-[#0F292E] tabular-nums">{formatVND(row.shareAmount)}</strong>. Bạn
          có muốn cập nhật trạng thái chi trả này lên Cloud Firestore không?
        </span>
      ),
      onConfirm: async () => {
        setTogglingPayoutId(busyKey);
        try {
          await toggleShareholderPayout(resolvedBuilding.id, resolvedMonthKey, row.id, nextStatus);
        } finally {
          setTogglingPayoutId(null);
        }
      },
    });
  };

  // Unauthorized direct access state
  if (!canAccessShareholders) {
    return (
      <div className="max-w-full overflow-x-clip px-4 py-8 md:px-0 md:py-12">
        <div className="zin-card max-w-lg mx-auto p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200/80 text-[#F59E0B] flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-[#0F292E]">Cổ đông & Góp vốn</h1>
            <p className="text-sm font-medium text-slate-700 leading-relaxed">
              Bạn chưa được cấp quyền xem dữ liệu cổ đông của tòa nhà nào.
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Vui lòng liên hệ Super Admin để được thêm vào danh sách cổ đông của tòa nhà tương ứng.
            </p>
          </div>
          {onBackOverview && (
            <button
              type="button"
              onClick={onBackOverview}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay về Tổng quan</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (
    lifecycleTab === 'archived' ||
    (!isAllBuildingsMode && !activeBuilding && shareholderArchivedBuildings.length > 0)
  ) {
    return (
      <div className="max-w-full overflow-x-clip px-4 py-4 md:px-0 md:py-0 space-y-5">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F59E0B] to-amber-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0F292E] tracking-tight">
                Cổ đông &amp; Góp vốn
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">
                Báo cáo tổng kết và lịch sử xuyên suốt của các tòa nhà đã kết thúc HĐ / trả nhà
              </p>
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setLifecycleTab('active')}
              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#0B8A93] transition-colors whitespace-nowrap"
            >
              Đang kinh doanh ({shareholderBuildings.length})
            </button>
            <button
              type="button"
              onClick={() => setLifecycleTab('archived')}
              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F59E0B] text-white shadow-xs transition-colors whitespace-nowrap"
            >
              Đã lưu trữ ({shareholderArchivedBuildings.length})
            </button>
          </div>
        </header>

        {shareholderArchivedBuildings.length === 0 ? (
          <div className="zin-card p-10 text-center space-y-2.5">
            <Archive className="w-10 h-10 text-[#F59E0B]/70 mx-auto" />
            <h2 className="text-base font-bold text-[#0F292E]">
              Chưa có tòa nhà nào được lưu trữ
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Khi Admin kết thúc hợp đồng / trả nhà, bản tổng kết lợi nhuận, ROI % và lịch sử xuyên suốt sẽ tự động xuất hiện tại đây.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {shareholderArchivedBuildings.map((bld) => {
              const s = bld.archivedSummary;
              const shortName = bld.name.replace('Zin Home — ', '');
              const district = getEffectiveBuildingDistrict(bld);
              const totalCapital = s?.totalCapital ?? Math.max(0, Number(bld.totalCapital) || 0);
              const masterDeposit =
                s?.masterDeposit ?? Math.max(0, Number(bld.masterDeposit) || 0);
              const cumProfit = s?.cumulativeProfit ?? 0;
              const roi = s?.roiPercent ?? null;
              const isLoss = cumProfit < 0;
              const ownRow = !isSuperAdmin
                ? s?.shareholders?.find((sh) => matchShareholderToUser(sh, activeAccount))
                : undefined;

              return (
                <article
                  key={bld.id}
                  onClick={() => setInspectingArchivedBuilding(bld)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setInspectingArchivedBuilding(bld);
                    }
                  }}
                  className="zin-card p-4 space-y-3 cursor-pointer hover:border-[#F59E0B]/70 transition-all min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                        {shortName}
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                        {district ? `${district} · ` : ''}
                        {s ? `${formatDateVn(s.startDate)} → ${formatDateVn(s.endDate)}` : 'Đã thanh lý'}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap shrink-0">
                      Đã lưu trữ
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div className="rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] p-2.5 min-w-0">
                      <span className="text-[10px] font-semibold text-slate-500 block">
                        Tổng vốn đầu tư
                      </span>
                      <span className="font-bold text-[#0F292E] truncate block">
                        {formatVND(totalCapital)}
                      </span>
                      <span className="text-[10px] font-semibold text-[#0B8A93] truncate block">
                        Cọc: {formatVND(masterDeposit)}
                      </span>
                    </div>
                    <div
                      className={`rounded-xl border p-2.5 min-w-0 ${
                        isLoss
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-[#E6F7F8]/65 border-[#B2E5E8]'
                      }`}
                    >
                      <span className="text-[10px] font-semibold text-slate-600 block">
                        {ownRow ? 'LN của bạn' : 'LN lũy kế'}
                      </span>
                      <span
                        className={`font-extrabold truncate block ${
                          (ownRow ? ownRow.shareProfit : cumProfit) < 0
                            ? 'text-rose-600'
                            : 'text-[#0B8A93]'
                        }`}
                      >
                        {formatVND(ownRow ? ownRow.shareProfit : cumProfit)}
                      </span>
                      <span
                        className={`text-[10px] font-bold truncate block ${
                          (ownRow ? ownRow.shareProfit : cumProfit) < 0
                            ? 'text-rose-600'
                            : 'text-[#0B8A93]'
                        }`}
                      >
                        ROI:{' '}
                        {(ownRow ? ownRow.roiPercent : roi) !== null
                          ? `${(ownRow ? ownRow.roiPercent! : roi!) > 0 ? '+' : ''}${(ownRow ? ownRow.roiPercent! : roi!).toFixed(2)}%`
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-[#0B8A93]">
                    <span>Xem tổng kết &amp; lịch sử trọn đời</span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {inspectingArchivedBuilding && (
          <ArchivedBuildingReportModal
            building={inspectingArchivedBuilding}
            onClose={() => setInspectingArchivedBuilding(null)}
          />
        )}
      </div>
    );
  }

  if (!isAllBuildingsMode && !activeBuilding) {
    return (
      <div className="max-w-full overflow-x-clip px-4 py-8 md:px-0 md:py-12">
        <div className="zin-card max-w-lg mx-auto p-6 sm:p-8 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center mx-auto">
            <Building2 className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-bold text-[#0F292E]">Chưa có tòa nhà nào</h1>
          <p className="text-sm text-slate-600">
            Hãy tạo tòa nhà trước để thiết lập tổng vốn đầu tư và danh sách cổ đông góp vốn.
          </p>
        </div>
      </div>
    );
  }

  const shortBuildingName = isAllBuildingsMode
    ? `Tất cả (${shareholderBuildings.length} tòa nhà)`
    : activeBuilding!.name.replace('Zin Home — ', '');
  const buildingDistrict = isAllBuildingsMode ? '' : getEffectiveBuildingDistrict(activeBuilding!);
  const currentMonthIso = getCurrentMonthIso();
  const capitalDiff = totalContributed - savedTotalCapital;
  const progressWidth = Math.min(100, Math.max(0, totalPercent));

  // Dedicated Shareholder Per-Building Detail Screen
  if (detailSummary) {
    const activeMonths = detailSummary.monthKeys;
    const isSingleMonthRange = activeMonths.length === 1;
    const singleMonthKey = activeMonths[0] || selectedMonth;
    const rangeLabelVn = `${formatDateVn(effectiveDetailStart)} – ${formatDateVn(effectiveDetailEnd)}`;
    const monthsSpanLabel = isSingleMonthRange
      ? `T${formatMonthLabel(singleMonthKey)}`
      : `${activeMonths.length} kỳ tháng (T${formatMonthLabel(activeMonths[0])} – T${formatMonthLabel(activeMonths[activeMonths.length - 1])})`;
    const isPartialMonthSelection =
      (effectiveDetailStart !== `${effectiveDetailStart.slice(0, 7)}-01` &&
        effectiveDetailStart !== minDateIso) ||
      (effectiveDetailEnd !== getMonthEndIso(effectiveDetailEnd.slice(0, 7)) &&
        effectiveDetailEnd !== maxDetailDateIso);

    const detailLinkedAccount = isSuperAdmin ? accountById.get(detailSummary.userId) : undefined;
    const detailIsSuper = detailLinkedAccount ? isSuperAdminAccount(detailLinkedAccount) : false;

    const allDetailItems = detailSummary.items;
    const effectiveDetailBuildingFilter =
      detailBuildingFilter !== 'all' &&
      allDetailItems.some((it) => it.building.id === detailBuildingFilter)
        ? detailBuildingFilter
        : 'all';
    const isSingleBuildingFiltered = effectiveDetailBuildingFilter !== 'all';
    const scopedDetailItems = isSingleBuildingFiltered
      ? allDetailItems.filter((it) => it.building.id === effectiveDetailBuildingFilter)
      : allDetailItems;

    // All-buildings totals (used when Phạm vi căn nhà = Tất cả)
    const allCapital = detailSummary.totalCapitalContributed;
    const allShareProfit = detailSummary.totalShareProfit;
    const isAllTotalLoss = allShareProfit < 0;
    const allRoiPercent = allCapital > 0 ? (allShareProfit / allCapital) * 100 : null;

    // Scoped totals (affected 100% by building scope filter — matches KPI #1–#3, list & TỔNG row)
    const scopedCapital = scopedDetailItems.reduce((sum, it) => sum + it.contributedAmount, 0);
    const scopedBuildingCapital = scopedDetailItems.reduce(
      (sum, it) => sum + it.buildingTotalCapital,
      0
    );
    const scopedBuildingExpenses = scopedDetailItems.reduce(
      (sum, it) => sum + it.buildingExpenses,
      0
    );
    const scopedShareExpenses = scopedDetailItems.reduce(
      (sum, it) => sum + Math.round(it.buildingExpenses * (it.percentage / 100)),
      0
    );
    const scopedShareRevenue = scopedDetailItems.reduce(
      (sum, it) => sum + Math.round(it.buildingRevenue * (it.percentage / 100)),
      0
    );
    const scopedShareProfit = scopedDetailItems.reduce((sum, it) => sum + it.shareAmount, 0);
    const scopedEstimatedDeposit = scopedDetailItems.reduce(
      (sum, it) =>
        sum +
        Math.round(
          Math.max(0, Number(it.building.masterDeposit) || 0) * (it.percentage / 100)
        ),
      0
    );
    const isScopedLoss = scopedShareProfit < 0;
    const scopedPct =
      scopedDetailItems.length === 1
        ? scopedDetailItems[0].percentage
        : scopedBuildingCapital > 0
          ? Math.round((scopedCapital / scopedBuildingCapital) * 10000) / 100
          : scopedDetailItems.length > 0
            ? Math.round(
                (scopedDetailItems.reduce((sum, it) => sum + it.percentage, 0) /
                  scopedDetailItems.length) *
                  100
              ) / 100
            : 0;
    const scopedRoiPercent = scopedCapital > 0 ? (scopedShareProfit / scopedCapital) * 100 : null;

    // KPI #4 dynamic calculation:
    // - 'Tất cả': Tổng lợi nhuận tất cả các căn (matches TỔNG row)
    // - 1 căn cụ thể: Lợi nhuận lũy kế căn này (>= 2027-01, >= effectiveFromMonth, <= kỳ đang xem, / vốn riêng căn này)
    const singleFilteredItem =
      isSingleBuildingFiltered && scopedDetailItems.length === 1 ? scopedDetailItems[0] : null;
    const singleBuildingCumulative = (() => {
      if (!singleFilteredItem) {
        return {
          profit: 0,
          roiPercent: null as number | null,
          periodCount: 0,
          firstMonthKey: '',
          minValidMonth: DEFAULT_MIN_REPORT_MONTH,
        };
      }
      const b = singleFilteredItem.building;
      const effFrom = getBuildingEffectiveFromMonth(b);
      const minValidMonth =
        effFrom > DEFAULT_MIN_REPORT_MONTH ? effFrom : DEFAULT_MIN_REPORT_MONTH;
      const maxValidMonth = effectiveDetailEnd.slice(0, 7);
      const monthKeySet = new Set<string>();
      const addIfValid = (mKey: string) => {
        if (
          /^\d{4}-\d{2}$/.test(mKey) &&
          mKey >= minValidMonth &&
          mKey <= maxValidMonth
        ) {
          monthKeySet.add(mKey);
        }
      };
      shareholderReports
        .filter((r) => r.buildingId === b.id)
        .forEach((r) => addIfValid(r.monthKey));
      shareholderInvoices
        .filter((inv) => inv.buildingId === b.id)
        .forEach((inv) => addIfValid(inv.monthKey));
      shareholderExpenses
        .filter((e) => e.buildingId === b.id)
        .forEach((e) => addIfValid(getExpenseMonthKey(e)));
      addIfValid(maxValidMonth);

      const sortedMonths = Array.from(monthKeySet).sort();
      let cumShareProfit = 0;
      const countedMonths: string[] = [];
      for (const mKey of sortedMonths) {
        const isLiveDraft = isSuperAdmin && activeBuilding?.id === b.id && mKey === selectedMonth;
        const snap = computeBuildingMonthFinancials(
          b,
          mKey,
          isLiveDraft ? activeCashflowEntries : undefined
        );
        if (snap.isBeforeEffectiveMonth || snap.isPeriodLocked) continue;
        const mRev = isLiveDraft ? effectiveMonthRevenue : snap.monthRevenue;
        const mExp = isLiveDraft ? totalExpenses : snap.monthExpenses;
        const mNet = mRev - mExp;
        const mShare = Math.round(mNet * (singleFilteredItem.percentage / 100));
        if (mRev > 0 || mExp > 0 || Boolean(snap.report)) {
          countedMonths.push(mKey);
        }
        cumShareProfit += mShare;
      }
      const roi =
        singleFilteredItem.contributedAmount > 0
          ? (cumShareProfit / singleFilteredItem.contributedAmount) * 100
          : null;
      return {
        profit: cumShareProfit,
        roiPercent: roi,
        periodCount: countedMonths.length,
        firstMonthKey: countedMonths[0] || '',
        minValidMonth,
      };
    })();

    const scopedPaidCount = scopedDetailItems.filter((it) => it.status === 'paid').length;
    const scopedPaidSlots = scopedDetailItems.reduce((sum, it) => sum + it.paidMonthsCount, 0);
    const scopedTotalSlots = scopedDetailItems.length * activeMonths.length;

    const hasAnyUnsaved = scopedDetailItems.some((it) => it.hasUnsavedExpenses);
    const allPayoutsComplete = isSingleMonthRange
      ? scopedDetailItems.length > 0 && scopedPaidCount === scopedDetailItems.length
      : scopedTotalSlots > 0 && scopedPaidSlots === scopedTotalSlots;
    const payoutSummaryText = isSingleMonthRange
      ? `Đã chuyển khoản: ${scopedPaidCount}/${scopedDetailItems.length} căn`
      : `Đã chuyển khoản: ${scopedPaidSlots}/${scopedTotalSlots} kỳ`;
    const payoutSummaryShort = isSingleMonthRange
      ? `Đã CK: ${scopedPaidCount}/${scopedDetailItems.length} căn`
      : `Đã CK: ${scopedPaidSlots}/${scopedTotalSlots} kỳ`;

    const presetBaseMonth =
      selectedMonth >= DEFAULT_MIN_REPORT_MONTH ? selectedMonth : DEFAULT_MIN_REPORT_MONTH;
    const presetBaseStart = `${presetBaseMonth}-01`;
    const presetBaseEnd = clampDateIso(
      getMonthEndIso(presetBaseMonth),
      minDateIso,
      maxDetailDateIso
    );
    const prevMonthRange = getMonthRangeClamped(
      shiftMonthKey(presetBaseMonth, -1),
      minDateIso,
      maxDetailDateIso
    );
    const threeMonthsStart = clampDateIso(
      `${shiftMonthKey(presetBaseMonth, -2)}-01`,
      minDateIso,
      maxDetailDateIso
    );
    const oneYearStart = clampDateIso(
      shiftDateIso(presetBaseEnd, -365),
      minDateIso,
      maxDetailDateIso
    );
    const rangePresets = [
      { key: 'this_month', label: 'Tháng đang xem', start: presetBaseStart, end: presetBaseEnd },
      { key: 'prev_month', label: 'Tháng trước', start: prevMonthRange.start, end: prevMonthRange.end },
      { key: '3_months', label: '3 tháng', start: threeMonthsStart, end: presetBaseEnd },
      { key: '1_year', label: '1 năm', start: oneYearStart, end: presetBaseEnd },
      { key: 'all_time', label: 'Tất cả', start: earliestProjectDateIso, end: maxDetailDateIso },
    ];

    const handleJumpToBuilding = (buildingId: string) => {
      setSelectedBuildingId(buildingId);
      if (isSingleMonthRange && singleMonthKey !== selectedMonth) {
        handleChangeMonth(singleMonthKey);
      }
      setDetailShareholder(null);
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // Ignore scroll errors
      }
    };

    const renderPayoutControl = (
      item: ShareholderPortfolioItem,
      isBusy: boolean,
      align: 'mobile' | 'desktop'
    ) => {
      const padClass = align === 'desktop' ? 'px-3 py-1' : 'px-2.5 py-1';
      if (!isSingleMonthRange) {
        const isAllPaid = item.paidMonthsCount === item.totalMonthsCount && item.totalMonthsCount > 0;
        const isPartialPaid = item.paidMonthsCount > 0 && item.paidMonthsCount < item.totalMonthsCount;
        const badgeStyle = isAllPaid
          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
          : isPartialPaid
            ? 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]'
            : 'bg-amber-50 border-amber-200 text-amber-800';
        const badgeText = isAllPaid
          ? `Đã CK đủ ${item.paidMonthsCount}/${item.totalMonthsCount} kỳ`
          : isPartialPaid
            ? `Đã CK ${item.paidMonthsCount}/${item.totalMonthsCount} kỳ`
            : `Chưa chi (0/${item.totalMonthsCount} kỳ)`;
        return (
          <>
            <span
              className={`${padClass} rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${badgeStyle}`}
            >
              {isAllPaid ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{badgeText}</span>
            </span>
            {isSuperAdmin ? (
              <p className="text-[10px] text-slate-400 mt-0.5">Chọn 1 tháng để đổi</p>
            ) : item.paidMonthsCount > 0 ? (
              <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                Đã chi {formatVND(item.paidShareAmount)}
              </p>
            ) : null}
          </>
        );
      }

      const isPaid = item.status === 'paid';
      return (
        <>
          {isSuperAdmin ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                handleTogglePayout(
                  {
                    id: item.shareholderId,
                    fullName: detailSummary.displayName,
                    shareAmount: item.shareAmount,
                    status: item.status,
                  },
                  { id: item.building.id, name: item.building.name },
                  singleMonthKey
                )
              }
              className={`min-h-[34px] ${padClass} rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
                isPaid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isPaid ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              <span>{isPaid ? 'Đã chuyển khoản' : 'Chưa chi'}</span>
            </button>
          ) : (
            <span
              className={`${padClass} rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${
                isPaid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {isPaid ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              <span>{isPaid ? 'Đã chuyển khoản' : 'Chưa chi'}</span>
            </span>
          )}
          {isPaid && item.paidAt && (
            <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
              {formatPaidAt(item.paidAt)}
            </p>
          )}
        </>
      );
    };

    return (
      <div className="max-w-full overflow-x-clip px-4 py-4 md:px-0 md:py-0 space-y-4 sm:space-y-5">
        {/* Top Bar: Back Button + Optional Super Admin Switcher / Role Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setDetailShareholder(null)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#B2E5E8] bg-white hover:bg-[#E6F7F8]/70 text-[#0B8A93] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Quay lại</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap max-w-full">
            {isSuperAdmin && portfolioInvestors.length > 1 && (
              <select
                aria-label="Chuyển nhanh sang cổ đông khác"
                value={
                  portfolioInvestors.some((inv) => inv.userId === detailSummary.userId)
                    ? detailSummary.userId
                    : ''
                }
                onChange={(e) => {
                  const nextInv = portfolioInvestors.find((inv) => inv.userId === e.target.value);
                  if (nextInv) {
                    setDetailBuildingFilter('all');
                    setDetailShareholder({ userId: nextInv.userId, fallbackName: nextInv.fullName });
                  }
                }}
                className="min-w-0 max-w-[220px] min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs font-semibold text-[#0F292E] truncate focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
              >
                {!portfolioInvestors.some((inv) => inv.userId === detailSummary.userId) && (
                  <option value="">{detailSummary.displayName}</option>
                )}
                {portfolioInvestors.map((inv) => (
                  <option key={inv.userId} value={inv.userId}>
                    {inv.fullName} ({inv.buildingCount} căn)
                  </option>
                ))}
              </select>
            )}
            {isSuperAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-semibold shrink-0">
                <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Quản trị viên</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold shrink-0">
                <Eye className="w-3.5 h-3.5" />
                <span>Chỉ xem</span>
              </span>
            )}
          </div>
        </div>

        {/* Shareholder Header & Date-Range History Filter Card */}
        <section className="zin-card border-[#0FA9B3]/35 bg-gradient-to-br from-white via-white to-[#F4FAFB] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0FA9B3] to-[#0B8A93] text-white text-sm sm:text-base font-bold flex items-center justify-center shadow-sm shrink-0">
                {getInitials(detailSummary.displayName)}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#0B8A93]">
                  Thống kê chi tiết theo từng căn nhà
                </p>
                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                  <h1 className="text-lg sm:text-2xl font-bold text-[#0F292E] tracking-tight break-words leading-snug">
                    {detailSummary.displayName}
                  </h1>
                  {detailSummary.isSelf && (
                    <span className="px-2 py-0.5 rounded-md bg-[#0FA9B3] text-white text-[10px] font-semibold">
                      Bạn
                    </span>
                  )}
                  {isSuperAdmin && detailLinkedAccount && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      {detailIsSuper
                        ? 'Quản trị viên'
                        : ACCOUNT_ROLE_META[detailLinkedAccount.role]?.shortLabel ||
                          detailLinkedAccount.role}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  {detailSummary.username ? `@${detailSummary.username} · ` : ''}
                  Đang góp vốn tại{' '}
                  <strong className="text-[#0F292E] tabular-nums">
                    {detailSummary.items.length} căn nhà
                  </strong>
                  {!isSuperAdmin ? ' (trong phạm vi bạn được cấp quyền xem)' : ''}
                </p>
              </div>
            </div>

            {/* History Date-Range Filter (Từ ngày – Đến ngày, max 365 days) */}
            <div className="w-full lg:w-[390px] xl:w-[420px] shrink-0 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                  <span>Lọc lịch sử (dd/mm/yyyy)</span>
                </span>
                <span className="text-[11px] font-medium text-[#0B8A93] tabular-nums">
                  Xuyên suốt không giới hạn
                </span>
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="sh-detail-start-date"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Từ ngày
                  </label>
                  <input
                    id="sh-detail-start-date"
                    type="date"
                    lang="vi"
                    min={minDateIso}
                    max={maxDetailDateIso}
                    value={detailStartInput}
                    onChange={(e) => handleDetailStartChange(e.target.value, e.currentTarget)}
                    onBlur={(e) => handleDetailStartBlur(e.currentTarget.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <label
                    htmlFor="sh-detail-end-date"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Đến ngày
                  </label>
                  <input
                    id="sh-detail-end-date"
                    type="date"
                    lang="vi"
                    min={minDateIso}
                    max={maxDetailDateIso}
                    value={detailEndInput}
                    onChange={(e) => handleDetailEndChange(e.target.value, e.currentTarget)}
                    onBlur={(e) => handleDetailEndBlur(e.currentTarget.value)}
                    className="w-full min-w-0 max-w-full min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                  />
                </div>
              </div>

              {/* Quick Range Shortcuts */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {rangePresets.map((preset) => {
                  const isActive =
                    effectiveDetailStart === preset.start && effectiveDetailEnd === preset.end;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => commitDetailDateRange(preset.start, preset.end, 'none')}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                        isActive
                          ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                          : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#E6F7F8]/70 hover:text-[#0B8A93]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {detailDateNotice === 'max_clamped' ? (
                <p
                  role="status"
                  className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5 leading-snug"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                  <span>Chỉ hỗ trợ xem dữ liệu đến ngày {formatDateVn(maxDetailDateIso)}</span>
                </p>
              ) : detailDateNotice === 'min_clamped' ? (
                <p
                  role="status"
                  className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5 leading-snug"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                  <span>Dữ liệu báo cáo bắt đầu từ ngày {formatDateVn(minDateIso)}</span>
                </p>
              ) : null}

              <p className="text-[11px] text-slate-500 leading-snug tabular-nums">
                Đang xem: <strong className="text-[#0F292E]">{rangeLabelVn}</strong> ·{' '}
                {monthsSpanLabel}
                {isPartialMonthSelection
                  ? ' (chi phí & doanh thu chốt trọn theo kỳ tháng nằm trong khoảng chọn)'
                  : ''}
              </p>
            </div>
          </div>

          {!isSuperAdmin && (
            <p className="text-[11px] text-slate-500 pt-2.5 border-t border-[#D9EFF1]/80 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
              <span>
                Chỉ hiển thị các căn nhà mà tài khoản của bạn nằm trong danh sách cổ đông được phép
                xem.
              </span>
            </p>
          )}
        </section>

        {shareholderCloudError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold">
                Lưu ý đồng bộ bảng chi phí cổ đông (shareholder_reports)
              </p>
              <p className="text-xs text-rose-700 leading-relaxed">{shareholderCloudError}</p>
            </div>
          </div>
        )}

        {hasAnyUnsaved && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
            <span>
              Căn nhà <strong>{shortBuildingName}</strong> đang có thu/chi tháng T
              {formatMonthLabel(selectedMonth)} chỉnh sửa chưa lưu — số liệu bên dưới đang tạm tính
              theo bản nháp đó. Quay lại để bấm <strong>Lưu thu / chi tháng</strong> lên Cloud.
            </span>
          </div>
        )}

        {/* Building Scope Filter */}
        {allDetailItems.length > 0 && (
          <section className="zin-card p-3 sm:p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <label
                htmlFor="sh-detail-building-filter"
                className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 shrink-0"
              >
                <Building2 className="w-3.5 h-3.5 text-[#0FA9B3]" />
                <span>Phạm vi căn nhà:</span>
              </label>
              <select
                id="sh-detail-building-filter"
                value={effectiveDetailBuildingFilter}
                onChange={(e) => setDetailBuildingFilter(e.target.value)}
                className="flex-1 min-w-[170px] max-w-full sm:max-w-xs min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] text-xs sm:text-sm font-semibold text-[#0F292E] truncate focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
              >
                <option value="all">Tất cả các căn ({allDetailItems.length})</option>
                {allDetailItems.map((it) => (
                  <option key={it.building.id} value={it.building.id}>
                    {it.shortName} ({formatPercent(it.percentage)})
                  </option>
                ))}
              </select>
            </div>

            {allDetailItems.length >= 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setDetailBuildingFilter('all')}
                  className={`shrink-0 px-3 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    effectiveDetailBuildingFilter === 'all'
                      ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                      : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                  }`}
                >
                  Tất cả ({allDetailItems.length})
                </button>
                {allDetailItems.map((it) => {
                  const isActive = effectiveDetailBuildingFilter === it.building.id;
                  return (
                    <button
                      key={it.building.id}
                      type="button"
                      onClick={() => setDetailBuildingFilter(it.building.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                          : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
                      }`}
                    >
                      {it.shortName} · {formatPercent(it.percentage)}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 4 Personal ROI KPI Cards (strict 2x2 grid on mobile & desktop, min-w-0) */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
          {/* 1. Tổng vốn đầu tư (cá nhân theo phạm vi đang chọn) */}
          <div className="zin-card p-3 sm:p-4 flex flex-col justify-between gap-2 min-w-0">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
                Tổng vốn đầu tư
              </span>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
                <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-sm sm:text-xl font-bold text-[#0F292E] tabular-nums break-words leading-tight">
                {formatVND(scopedCapital)}
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 rounded-md bg-[#E6F7F8] text-[#0B8A93] text-[10px] sm:text-[11px] font-bold tabular-nums">
                  {scopedDetailItems.length === 1
                    ? `${formatPercent(scopedPct)}`
                    : `TB ${formatPercent(scopedPct)}`}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                  {scopedDetailItems.length === 1
                    ? scopedDetailItems[0].shortName
                    : `${scopedDetailItems.length} căn`}
                </span>
              </div>
              <p className="pt-1 border-t border-slate-100 text-[10px] sm:text-[11px] text-slate-600 leading-snug min-w-0 break-words">
                Cọc dự tính thu về:{' '}
                <span className="font-bold text-[#0FA9B3] tabular-nums">
                  {formatVND(scopedEstimatedDeposit)}
                </span>
              </p>
            </div>
          </div>

          {/* 2. Chi phí theo % góp vốn */}
          <div className="zin-card p-3 sm:p-4 flex flex-col justify-between gap-2 min-w-0">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
                Chi phí theo % góp vốn
              </span>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-amber-50 text-[#F59E0B] flex items-center justify-center shrink-0">
                <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-sm sm:text-xl font-bold text-amber-700 tabular-nums break-words leading-tight">
                {formatVND(scopedShareExpenses)}
              </p>
              <p className="text-[10px] sm:text-[11px] text-slate-500 tabular-nums truncate">
                {scopedDetailItems.length === 1
                  ? `${formatPercent(scopedPct)} × ${formatVND(scopedBuildingExpenses)}`
                  : `Góp ${formatPercent(scopedPct)} · DT %: ${formatVND(scopedShareRevenue)}`}
              </p>
              {scopedDetailItems.length === 1 && (
                <p className="text-[10px] text-slate-400 tabular-nums truncate">
                  DT %: {formatVND(scopedShareRevenue)}
                </p>
              )}
            </div>
          </div>

          {/* 3. Lợi nhuận theo % góp vốn (theo phạm vi căn đang chọn) */}
          <div
            className={`zin-card p-3 sm:p-4 flex flex-col justify-between gap-2 min-w-0 ${
              isScopedLoss ? 'border-rose-200 bg-rose-50/35' : 'border-[#B2E5E8] bg-[#E6F7F8]/35'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">
                Lợi nhuận theo % góp vốn
              </span>
              <span
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isScopedLoss
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-white text-[#0FA9B3] border border-[#B2E5E8]'
                }`}
              >
                {isScopedLoss ? (
                  <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </span>
            </div>
            <div className="min-w-0 space-y-1">
              <p
                className={`text-sm sm:text-xl font-bold tabular-nums break-words leading-tight ${
                  isScopedLoss
                    ? 'text-rose-600'
                    : scopedShareProfit > 0
                      ? 'text-[#0FA9B3]'
                      : 'text-[#0F292E]'
                }`}
              >
                {scopedShareProfit > 0
                  ? `+${formatVND(scopedShareProfit)}`
                  : formatVND(scopedShareProfit)}
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold tabular-nums ${
                    isScopedLoss
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-[#E6F7F8] text-[#0B8A93]'
                  }`}
                >
                  {scopedCapital > 0 ? formatSignedPercent(scopedRoiPercent) : '—'}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 truncate tabular-nums">
                  % vốn: {formatPercent(scopedPct)}
                </span>
              </div>
            </div>
          </div>

          {/* 4. Dynamic: Tổng lợi nhuận tất cả các căn (Tất cả) | Lợi nhuận lũy kế căn này (1 căn cụ thể) */}
          {(() => {
            const kpi4Profit = singleFilteredItem
              ? singleBuildingCumulative.profit
              : allShareProfit;
            const kpi4Loss = kpi4Profit < 0;
            const kpi4Roi = singleFilteredItem
              ? singleBuildingCumulative.roiPercent
              : allRoiPercent;
            const kpi4Capital = singleFilteredItem
              ? singleFilteredItem.contributedAmount
              : allCapital;
            const kpi4Subtitle = singleFilteredItem
              ? singleBuildingCumulative.periodCount === 0
                ? `Chưa có kỳ hợp lệ · ${singleFilteredItem.shortName}`
                : `Từ T${formatMonthLabel(singleBuildingCumulative.firstMonthKey)} · ${singleBuildingCumulative.periodCount} kỳ · ${singleFilteredItem.shortName}`
              : `${allDetailItems.length} căn · / vốn cá nhân`;

            return (
              <div
                className={`zin-card p-3 sm:p-4 flex flex-col justify-between gap-2 min-w-0 ${
                  kpi4Loss
                    ? 'border-rose-200 bg-rose-50/45'
                    : 'border-[#0FA9B3]/50 bg-[#E6F7F8]/55'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-snug">
                    {singleFilteredItem
                      ? 'Lợi nhuận lũy kế căn này'
                      : 'Tổng lợi nhuận tất cả các căn'}
                  </span>
                  <span
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      kpi4Loss
                        ? 'bg-rose-100 text-rose-600'
                        : 'bg-[#0FA9B3] text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <p
                    className={`text-sm sm:text-xl font-bold tabular-nums break-words leading-tight ${
                      kpi4Loss
                        ? 'text-rose-600'
                        : kpi4Profit > 0
                          ? 'text-[#0B8A93]'
                          : 'text-[#0F292E]'
                    }`}
                  >
                    {kpi4Profit > 0 ? `+${formatVND(kpi4Profit)}` : formatVND(kpi4Profit)}
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold tabular-nums ${
                        kpi4Loss
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-white border border-[#B2E5E8] text-[#0B8A93]'
                      }`}
                    >
                      {kpi4Capital > 0 ? formatSignedPercent(kpi4Roi) : '—'}
                    </span>
                    <span className="text-[10px] sm:text-[11px] text-slate-600 truncate tabular-nums">
                      {kpi4Subtitle}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Per-Building Breakdown List / Table + Prominent TỔNG Row */}
        <section className="zin-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#0F292E]">
                Danh sách từng căn nhà tham gia
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {rangeLabelVn} ({isSingleMonthRange ? `T${formatMonthLabel(singleMonthKey)}` : `${activeMonths.length} kỳ tháng`}) · Chi phí & Lợi nhuận đã nhân theo % góp vốn từng căn · Bấm tên căn để mở chi tiết
              </p>
            </div>
            {scopedDetailItems.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] text-xs font-semibold text-[#0F292E] tabular-nums self-start sm:self-auto shrink-0">
                <CheckCircle2
                  className={`w-3.5 h-3.5 ${
                    allPayoutsComplete ? 'text-emerald-600' : 'text-[#F59E0B]'
                  }`}
                />
                <span>{payoutSummaryText}</span>
              </span>
            )}
          </div>

          {scopedDetailItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#B2E5E8] bg-[#F4FAFB]/40 px-4 py-10 text-center space-y-2">
              <Building2 className="w-8 h-8 text-[#0FA9B3] mx-auto opacity-75" />
              <p className="text-sm font-semibold text-[#0F292E]">
                Không có căn nhà nào trong phạm vi hiển thị
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Cổ đông này hiện chưa góp vốn tại căn nhà nào thuộc quyền xem của tài khoản bạn.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="md:hidden space-y-3">
                {scopedDetailItems.map((item, idx) => {
                  const isItemLoss = item.shareAmount < 0;
                  const itemShareExpense = Math.round(
                    item.buildingExpenses * (item.percentage / 100)
                  );
                  const itemShareRevenue = Math.round(
                    item.buildingRevenue * (item.percentage / 100)
                  );
                  const itemEstimatedDeposit = Math.round(
                    Math.max(0, Number(item.building.masterDeposit) || 0) *
                      (item.percentage / 100)
                  );
                  const isBusy = togglingPayoutId === `${item.building.id}:${item.shareholderId}`;

                  return (
                    <article
                      key={item.building.id}
                      className="rounded-2xl border border-[#D9EFF1] bg-white p-3.5 space-y-2.5 min-w-0 max-w-full"
                    >
                      {/* Building Name & Ownership % */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                              {idx + 1}.
                            </span>
                            <button
                              type="button"
                              onClick={() => handleJumpToBuilding(item.building.id)}
                              className="text-left text-sm font-bold text-[#0F292E] hover:text-[#0B8A93] underline decoration-[#0FA9B3]/45 underline-offset-2 inline-flex items-center gap-0.5 break-words min-w-0"
                            >
                              <span className="break-words">{item.shortName}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.district && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600">
                                {item.district}
                              </span>
                            )}
                            {item.hasUnsavedExpenses && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[10px] font-semibold text-amber-800">
                                Thu/chi chưa lưu
                              </span>
                            )}
                          </div>
                        </div>

                        <span className="px-2 py-1 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-bold tabular-nums shrink-0">
                          {formatPercent(item.percentage)}
                        </span>
                      </div>

                      {/* Contributed Capital & Proportional Expenses */}
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1]/80 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-slate-500">Vốn đầu tư</p>
                          <p className="font-bold text-[#0F292E] tabular-nums break-words mt-0.5">
                            {formatVND(item.contributedAmount)}
                          </p>
                          {item.buildingTotalCapital > 0 && (
                            <p className="text-[10px] text-slate-400 tabular-nums truncate">
                              / {formatVND(item.buildingTotalCapital)}
                            </p>
                          )}
                        </div>
                        <div className="text-right min-w-0">
                          <p className="text-[10px] font-medium text-slate-500">
                            Chi phí theo % góp vốn
                          </p>
                          <p className="font-bold text-amber-700 tabular-nums break-words mt-0.5">
                            {formatVND(itemShareExpense)}
                          </p>
                          <p className="text-[10px] text-slate-400 tabular-nums truncate">
                            DT %: {formatVND(itemShareRevenue)}
                          </p>
                        </div>
                        <div className="col-span-2 flex items-center justify-between gap-2 pt-1.5 mt-0.5 border-t border-[#D9EFF1]/70 text-[11px] min-w-0">
                          <span className="text-slate-500 font-medium truncate">
                            Cọc dự tính thu về
                          </span>
                          <span className="font-bold text-[#0B8A93] tabular-nums shrink-0">
                            {formatVND(itemEstimatedDeposit)}
                          </span>
                        </div>
                      </div>

                      {/* Proportional Profit/Loss & Payout Status */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-slate-500">
                            {isItemLoss ? 'Lỗ theo % góp vốn' : 'Lợi nhuận theo % góp vốn'}
                          </p>
                          <p
                            className={`text-sm font-bold tabular-nums break-words ${
                              isItemLoss ? 'text-rose-600' : 'text-[#0FA9B3]'
                            }`}
                          >
                            {item.shareAmount > 0
                              ? `+${formatVND(item.shareAmount)}`
                              : formatVND(item.shareAmount)}
                          </p>
                          <p className="text-[10px] text-slate-400 tabular-nums">
                            Ròng {formatVND(item.buildingNetProfit)} ×{' '}
                            {formatPercent(item.percentage)}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          {renderPayoutControl(item, isBusy, 'mobile')}
                        </div>
                      </div>
                    </article>
                  );
                })}

                {/* Mobile Prominent TỔNG Card */}
                <div className="rounded-2xl border-2 border-[#0FA9B3] bg-[#E6F7F8]/80 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold uppercase tracking-wide text-[#0F292E]">
                        TỔNG
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-[#B2E5E8] text-[11px] font-bold text-[#0B8A93] tabular-nums">
                        {scopedDetailItems.length} căn nhà
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                      {payoutSummaryShort}
                    </span>
                  </div>

                  <div className="border-t border-[#B2E5E8] pt-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-600">Tổng vốn đầu tư</span>
                      <span className="font-bold text-[#0F292E] tabular-nums text-right">
                        {formatVND(scopedCapital)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-600">Tiền cọc dự tính thu về</span>
                      <span className="font-bold text-[#0B8A93] tabular-nums text-right">
                        {formatVND(scopedEstimatedDeposit)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-600">Chi phí theo % góp vốn</span>
                      <span className="font-bold text-amber-800 tabular-nums text-right">
                        {formatVND(scopedShareExpenses)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#B2E5E8]/80">
                      <span className="font-bold text-[#0F292E]">
                        {isScopedLoss ? 'Tổng lỗ (% góp vốn)' : 'Tổng lợi nhuận (% góp vốn)'}
                      </span>
                      <span
                        className={`text-base font-extrabold tabular-nums text-right ${
                          isScopedLoss ? 'text-rose-600' : 'text-[#0B8A93]'
                        }`}
                      >
                        {scopedShareProfit > 0
                          ? `+${formatVND(scopedShareProfit)}`
                          : formatVND(scopedShareProfit)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto rounded-2xl border border-[#D9EFF1]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F4FAFB] border-b border-[#D9EFF1] text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3">Tên căn nhà / Tỷ lệ (%)</th>
                      <th className="px-4 py-3 text-right">Vốn đầu tư</th>
                      <th className="px-4 py-3 text-right">Chi phí theo % góp vốn</th>
                      <th className="px-4 py-3 text-right">Lợi nhuận theo % góp vốn</th>
                      <th className="px-4 py-3 text-right">Trạng thái chi trả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {scopedDetailItems.map((item, idx) => {
                      const isItemLoss = item.shareAmount < 0;
                      const itemShareExpense = Math.round(
                        item.buildingExpenses * (item.percentage / 100)
                      );
                      const itemShareRevenue = Math.round(
                        item.buildingRevenue * (item.percentage / 100)
                      );
                      const itemEstimatedDeposit = Math.round(
                        Math.max(0, Number(item.building.masterDeposit) || 0) *
                          (item.percentage / 100)
                      );
                      const isBusy =
                        togglingPayoutId === `${item.building.id}:${item.shareholderId}`;

                      return (
                        <tr key={item.building.id} className="bg-white hover:bg-[#F4FAFB]/60">
                          <td className="px-4 py-3">
                            <div className="flex items-start gap-2 min-w-0">
                              <span className="text-xs font-bold text-slate-400 tabular-nums mt-0.5 shrink-0">
                                {idx + 1}.
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleJumpToBuilding(item.building.id)}
                                    title="Mở chi tiết căn nhà"
                                    className="font-bold text-[#0F292E] hover:text-[#0B8A93] underline decoration-[#0FA9B3]/45 underline-offset-2 inline-flex items-center gap-0.5 text-left transition-colors"
                                  >
                                    <span>{item.shortName}</span>
                                    <ChevronRight className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                                  </button>
                                  <span className="px-2 py-0.5 rounded-lg bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-bold tabular-nums">
                                    {formatPercent(item.percentage)}
                                  </span>
                                  {item.hasUnsavedExpenses && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                      Chưa lưu
                                    </span>
                                  )}
                                </div>
                                {item.district && (
                                  <p className="text-xs text-slate-400 mt-0.5">{item.district}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                            <p className="font-bold text-[#0F292E]">
                              {formatVND(item.contributedAmount)}
                            </p>
                            {item.buildingTotalCapital > 0 && (
                              <p className="text-[11px] text-slate-400">
                                / {formatVND(item.buildingTotalCapital)}
                              </p>
                            )}
                            <p className="text-[11px] font-semibold text-[#0B8A93] mt-0.5">
                              Cọc dự tính: {formatVND(itemEstimatedDeposit)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                            <p className="font-semibold text-amber-700">
                              {formatVND(itemShareExpense)}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              DT %: {formatVND(itemShareRevenue)} · Tòa:{' '}
                              {formatVND(item.buildingExpenses)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                            <p
                              className={`font-bold ${
                                isItemLoss ? 'text-rose-600' : 'text-[#0FA9B3]'
                              }`}
                            >
                              {item.shareAmount > 0
                                ? `+${formatVND(item.shareAmount)}`
                                : formatVND(item.shareAmount)}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Ròng {formatVND(item.buildingNetProfit)} ×{' '}
                              {formatPercent(item.percentage)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex flex-col items-end">
                              {renderPayoutControl(item, isBusy, 'desktop')}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#E6F7F8]/85 border-t-2 border-[#0FA9B3]/60 text-sm font-bold text-[#0F292E]">
                      <td className="px-4 py-3.5">
                        <span className="uppercase tracking-wide">TỔNG</span>
                        <span className="ml-2 px-2 py-0.5 rounded-lg bg-white border border-[#B2E5E8] text-xs font-semibold text-[#0B8A93] tabular-nums">
                          {scopedDetailItems.length} căn nhà
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                        <p>{formatVND(scopedCapital)}</p>
                        <p className="text-[11px] font-semibold text-[#0B8A93] mt-0.5">
                          Cọc dự tính: {formatVND(scopedEstimatedDeposit)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right text-amber-800 tabular-nums whitespace-nowrap">
                        {formatVND(scopedShareExpenses)}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right tabular-nums whitespace-nowrap text-base font-extrabold ${
                          isScopedLoss ? 'text-rose-600' : 'text-[#0B8A93]'
                        }`}
                      >
                        {scopedShareProfit > 0
                          ? `+${formatVND(scopedShareProfit)}`
                          : formatVND(scopedShareProfit)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                        {payoutSummaryText}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    );
  }

  const selectedAddAccount = addUserId ? accountById.get(addUserId) : undefined;
  const addPreviewAmount = parseGroupedNumber(addAmountInput);
  const addPreviewCapital = isCapitalDirty ? draftTotalCapital : savedTotalCapital;
  const addPreviewPct = calculateShareholderPercentage(addPreviewAmount, addPreviewCapital);

  return (
    <div className="max-w-full overflow-x-clip px-4 py-4 md:px-0 md:py-0 space-y-5">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0FA9B3] to-[#0B8A93] text-white flex items-center justify-center shadow-sm shrink-0">
            <PieChart className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F292E] tracking-tight">
              Cổ đông & Góp vốn
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">
              Quản lý vốn đầu tư, tỷ lệ góp vốn và chia lợi nhuận ròng theo từng tòa nhà
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]">
            <button
              type="button"
              onClick={() => setLifecycleTab('active')}
              className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold bg-[#0FA9B3] text-white shadow-xs transition-colors whitespace-nowrap"
            >
              Đang kinh doanh ({shareholderBuildings.length})
            </button>
            <button
              type="button"
              onClick={() => setLifecycleTab('archived')}
              className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-amber-700 transition-colors whitespace-nowrap"
            >
              Đã lưu trữ ({shareholderArchivedBuildings.length})
            </button>
          </div>

          {canManageShareholders && (
            <button
              type="button"
              onClick={() => setShowProjectsModal(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold shadow-xs transition-colors whitespace-nowrap"
            >
              <Rocket className="w-3.5 h-3.5" />
              <span>Dự án & Duyệt góp vốn</span>
              {pendingCapitalRegCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F59E0B] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                  {pendingCapitalRegCount}
                </span>
              )}
            </button>
          )}

          {isSuperAdmin ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-semibold">
              <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Toàn quyền quản trị</span>
            </span>
          ) : canManageShareholders ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Quản trị cổ đông (Admin)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold">
              <Eye className="w-3.5 h-3.5" />
              <span>Chế độ xem cổ đông (Chỉ xem)</span>
            </span>
          )}
        </div>
      </header>

      <AdminCapitalProjectsModal
        open={showProjectsModal}
        onClose={() => setShowProjectsModal(false)}
      />

      {/* Optional Cloud Error Banner for shareholder_reports */}
      {shareholderCloudError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              Lưu ý đồng bộ bảng chi phí cổ đông (shareholder_reports)
            </p>
            <p className="text-xs text-rose-700 leading-relaxed">{shareholderCloudError}</p>
          </div>
        </div>
      )}

      {/* Building & Month Selector Card */}
      <section className="zin-card p-4 sm:p-5 space-y-3.5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          {/* Building Picker */}
          <div className="lg:col-span-7 min-w-0 space-y-1.5">
            <label
              htmlFor="sh-building-select"
              className="text-xs font-semibold text-slate-600 flex items-center gap-1.5"
            >
              <Building2 className="w-3.5 h-3.5 text-[#0FA9B3]" />
              <span>
                Tòa nhà được phép xem ({shareholderBuildings.length})
              </span>
            </label>
            <select
              id="sh-building-select"
              value={isAllBuildingsMode ? 'all' : activeBuilding?.id || ''}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 text-sm font-semibold text-[#0F292E] focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] focus:bg-white"
            >
              <option value="all">Tất cả ({shareholderBuildings.length})</option>
              {shareholderBuildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name.replace('Zin Home — ', '')}
                </option>
              ))}
            </select>
          </div>

          {/* Month Picker */}
          <div className="lg:col-span-5 min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sh-month-input"
                className="text-xs font-semibold text-slate-600 flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Kỳ báo cáo tháng / năm</span>
              </label>
              {selectedMonth !== (currentMonthIso < DEFAULT_MIN_REPORT_MONTH ? DEFAULT_MIN_REPORT_MONTH : currentMonthIso) && (
                <button
                  type="button"
                  onClick={() =>
                    handleChangeMonth(
                      currentMonthIso < DEFAULT_MIN_REPORT_MONTH
                        ? DEFAULT_MIN_REPORT_MONTH
                        : currentMonthIso
                    )
                  }
                  className="text-[11px] font-semibold text-[#0B8A93] hover:underline"
                >
                  {currentMonthIso < DEFAULT_MIN_REPORT_MONTH ? 'Về T01/2027' : 'Về tháng này'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleChangeMonth(shiftMonthKey(selectedMonth, -1))}
                aria-label="Tháng trước"
                className="min-h-[44px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 shrink-0 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                id="sh-month-input"
                type="month"
                value={selectedMonth}
                onChange={(e) => handleChangeMonth(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => handleChangeMonth(shiftMonthKey(selectedMonth, 1))}
                aria-label="Tháng sau"
                className="min-h-[44px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-600 shrink-0 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Locked Future Period Banner (synced with Báo cáo Thu – Chi & Lãi/Lỗ) */}
        {(() => {
          const lockedBuildings = (isAllBuildingsMode
            ? shareholderBuildings
            : activeBuilding
              ? [activeBuilding]
              : []
          )
            .map((b) => ({ building: b, snap: computeBuildingMonthFinancials(b, selectedMonth) }))
            .filter((item) => item.snap.isPeriodLocked);
          if (lockedBuildings.length === 0) return null;
          const label = lockedBuildings[0].snap.lockedLabel;
          const unlockVi = lockedBuildings[0].snap.unlockDisplayVi;
          const shortMk = `${selectedMonth.slice(5, 7)}/${selectedMonth.slice(0, 4)}`;
          return (
            <div className="rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7]/75 px-3 py-2.5 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex items-start gap-2 min-w-0">
                <Lock className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold">{label}</p>
                  <p className="text-[11px] text-[#92400E]/90 mt-0.5">
                    Đã tắt tự tính/chia lãi cho {lockedBuildings.length} tòa chưa mở kỳ (hiển thị 0 ₫).
                  </p>
                </div>
              </div>
              {canManageShareholders && (
                <button
                  type="button"
                  disabled={unlockingEarly}
                  onClick={() =>
                    requestConfirm({
                      title: `Mở sớm kỳ ${shortMk}`,
                      subtitle: `${
                        lockedBuildings.length === 1
                          ? lockedBuildings[0].building.name.replace('Zin Home — ', '')
                          : `${lockedBuildings.length} tòa nhà đang khóa`
                      } · Lịch mở tự động: ${unlockVi || 'ngày 25 tháng trước'}`,
                      tone: 'amber',
                      confirmLabel: 'Xác nhận mở kỳ',
                      description: `Kỳ ${shortMk} chưa tới ngày mở theo quy tắc ngày 25. Xác nhận sẽ mở khóa kỳ này trên Cloud Firestore để tính Thu – Chi và chia lãi cổ đông.`,
                      onConfirm: async () => {
                        setUnlockingEarly(true);
                        await unlockBuildingPeriodsEarly(
                          lockedBuildings.map((x) => x.building.id),
                          selectedMonth
                        );
                        setUnlockingEarly(false);
                      },
                    })
                  }
                  className="min-h-[32px] px-3 rounded-lg bg-white border border-[#F59E0B]/60 text-[#92400E] font-bold hover:bg-amber-50 whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {unlockingEarly ? 'Đang mở...' : 'Mở kỳ sớm (có xác nhận)'}
                </button>
              )}
            </div>
          );
        })()}

        {/* Active Building Metadata Strip + Profit Reconciliation Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs text-slate-600 min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="font-bold text-[#0F292E] truncate">{shortBuildingName}</span>
            {isAllBuildingsMode ? (
              <span className="text-slate-500 truncate">
                Gộp toàn bộ các tòa nhà được phép xem
              </span>
            ) : (
              <>
                {buildingDistrict && (
                  <span className="px-2 py-0.5 rounded-lg bg-[#E6F7F8] text-[#0B8A93] font-semibold">
                    {buildingDistrict}
                  </span>
                )}
                {activeBuilding?.address && (
                  <span className="text-slate-500 truncate max-w-full sm:max-w-xs">
                    {activeBuilding.address}
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0 max-w-full">
            <div
              className="inline-flex items-center p-0.5 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] shrink-0"
              role="group"
              aria-label="Chế độ tính lợi nhuận tháng"
            >
              <button
                type="button"
                onClick={() => handleChangeProfitMode('estimated')}
                aria-pressed={profitMode === 'estimated'}
                className={`min-h-[30px] px-2 sm:px-2.5 py-0.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  profitMode === 'estimated'
                    ? 'bg-[#0FA9B3] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                Tạm tính
              </button>
              <button
                type="button"
                onClick={() => handleChangeProfitMode('actual')}
                aria-pressed={profitMode === 'actual'}
                className={`min-h-[30px] px-2 sm:px-2.5 py-0.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  profitMode === 'actual'
                    ? 'bg-[#F59E0B] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                Thực thu - Thực chi
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowReconciliation((prev) => !prev)}
              aria-expanded={showReconciliation}
              className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                showReconciliation
                  ? 'bg-[#E6F7F8] border-[#0FA9B3] text-[#0B8A93]'
                  : 'bg-white border-[#D9EFF1] text-slate-600 hover:bg-[#F4FAFB]'
              }`}
            >
              <span>Đối soát</span>
              {showReconciliation ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* 4 ROI KPI Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. Tổng vốn đầu tư */}
        <div className="zin-card p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 leading-snug">
              Tổng vốn đầu tư
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E6F7F8] text-[#0FA9B3] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-base sm:text-xl font-bold text-[#0F292E] tabular-nums break-words">
              {formatVND(savedTotalCapital)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {isAllBuildingsMode ? allUniqueShareholderCount : shareholders.length} cổ đông · Đã góp{' '}
              <span className="font-semibold text-[#0B8A93]">{formatPercent(totalPercent)}</span>
            </p>
          </div>
        </div>

        {/* 2. Tổng lợi nhuận tháng */}
        <div className="zin-card p-3.5 sm:p-4 flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0 space-y-1">
              <span className="text-xs font-medium text-slate-500 leading-snug block">
                Tổng lợi nhuận tháng
              </span>
              <span
                title={profitStatusMeta.label}
                className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[9px] sm:text-[10px] font-bold leading-tight max-w-full truncate ${profitStatusMeta.badgeClass}`}
              >
                {profitStatusMeta.shortLabel}
              </span>
            </div>
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isLoss ? 'bg-rose-50 text-rose-600' : 'bg-[#E6F7F8] text-[#0FA9B3]'
              }`}
            >
              {isLoss ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
            </span>
          </div>
          <div className="min-w-0">
            <p
              className={`text-base sm:text-xl font-bold tabular-nums break-words ${
                isLoss ? 'text-rose-600' : netProfit > 0 ? 'text-[#0FA9B3]' : 'text-[#0F292E]'
              }`}
            >
              {netProfit > 0 ? `+${formatVND(netProfit)}` : formatVND(netProfit)}
            </p>
            <button
              type="button"
              onClick={() => setShowReconciliation((prev) => !prev)}
              className="mt-0.5 text-left w-full group min-w-0"
              title="Bấm để xem đối soát chi tiết từng khoản thu/chi"
            >
              <span className="block text-[10px] sm:text-[11px] text-slate-500 tabular-nums truncate group-hover:text-[#0B8A93]">
                {profitMode === 'actual'
                  ? `Thực thu ${formatVND(effectiveMonthRevenue)} − Chi ${formatVND(totalExpenses)}`
                  : `Thu ${formatVND(effectiveMonthRevenue)} − Chi ${formatVND(totalExpenses)}`}
              </span>
              <span className="block text-[10px] text-slate-400 tabular-nums truncate">
                {profitMode === 'actual'
                  ? `T${formatMonthLabel(selectedMonth)} · chỉ khoản đã thu/ghi nhận`
                  : `T${formatMonthLabel(selectedMonth)} · Thu tự động − Chi phí kỳ`}
              </span>
            </button>
          </div>
        </div>

        {/* 3. Tổng lợi nhuận lũy kế */}
        <div className="zin-card p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 leading-snug">
              Tổng lợi nhuận lũy kế
            </span>
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isCumulativeLoss
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-[#E6F7F8] text-[#0FA9B3]'
              }`}
            >
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div className="min-w-0">
            <p
              className={`text-base sm:text-xl font-bold tabular-nums break-words ${
                isCumulativeLoss
                  ? 'text-rose-600'
                  : cumulativeStats.totalProfit > 0
                    ? 'text-[#0FA9B3]'
                    : 'text-[#0F292E]'
              }`}
            >
              {cumulativeStats.totalProfit > 0
                ? `+${formatVND(cumulativeStats.totalProfit)}`
                : formatVND(cumulativeStats.totalProfit)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
              {cumulativeStats.periodCount === 0
                ? 'Chưa có kỳ phát sinh'
                : cumulativeStats.isLeaseEnded
                  ? `Chốt HĐ T${formatMonthLabel(cumulativeStats.leaseEndMonth)} · ${cumulativeStats.periodCount} kỳ`
                  : `Từ T${formatMonthLabel(cumulativeStats.firstMonthKey)} · ${cumulativeStats.periodCount} kỳ`}
            </p>
          </div>
        </div>

        {/* 4. Tỷ lệ lợi nhuận (%) */}
        <div className="zin-card p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 leading-snug">
              Tỷ lệ lợi nhuận (%)
            </span>
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                savedTotalCapital <= 0
                  ? 'bg-amber-50 text-[#F59E0B]'
                  : isCumulativeLoss
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-[#E6F7F8] text-[#0FA9B3]'
              }`}
            >
              <Percent className="w-4 h-4" />
            </span>
          </div>
          <div className="min-w-0">
            <p
              className={`text-base sm:text-xl font-bold tabular-nums break-words ${
                savedTotalCapital <= 0
                  ? 'text-slate-400'
                  : isCumulativeLoss
                    ? 'text-rose-600'
                    : (cumulativeStats.roiPercent ?? 0) > 0
                      ? 'text-[#0FA9B3]'
                      : 'text-[#0F292E]'
              }`}
            >
              {savedTotalCapital > 0 ? formatSignedPercent(cumulativeStats.roiPercent) : '—'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {savedTotalCapital > 0
                ? 'ROI lũy kế / Vốn đầu tư'
                : 'Chưa nhập vốn đầu tư'}
            </p>
          </div>
        </div>
      </section>

      {/* Expandable Monthly Reconciliation Panel */}
      {showReconciliation && (
        <section className="zin-card p-3.5 sm:p-4 space-y-3 min-w-0 border border-[#B2E5E8]">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-1.5 flex-wrap">
                <span>Đối soát Thu – Chi tháng {formatMonthLabel(selectedMonth)}</span>
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-tight ${profitStatusMeta.badgeClass}`}
                >
                  {profitStatusMeta.label}
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isAllBuildingsMode
                  ? 'Bấm vào từng tòa nhà để xem chi tiết từng dòng thu/chi tự động và hóa đơn đã thu.'
                  : 'So sánh trực tiếp giữa số Tạm tính (tự động từ phòng/hợp đồng) và Thực thu - Thực chi đã ghi nhận.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReconciliation(false)}
              className="w-7 h-7 rounded-lg border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-slate-500 flex items-center justify-center shrink-0"
              aria-label="Đóng đối soát"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {isAllBuildingsMode && allBuildingsMonthAggregate ? (
            <div className="rounded-xl border border-[#B2E5E8] overflow-x-auto bg-white min-w-0">
              <table className="w-full text-[11px] sm:text-xs border-collapse min-w-[520px]">
                <thead>
                  <tr className="bg-[#E6F7F8] text-[#0B8A93] text-left">
                    <th className="px-2.5 py-2 border-b border-[#B2E5E8] font-bold">Tòa nhà</th>
                    <th className="px-2 py-2 border-b border-[#B2E5E8] font-bold text-right">Thu tạm tính</th>
                    <th className="px-2 py-2 border-b border-[#B2E5E8] font-bold text-right">Thực thu</th>
                    <th className="px-2 py-2 border-b border-[#B2E5E8] font-bold text-right">Chi ({profitMode === 'actual' ? 'Thực' : 'Tạm tính'})</th>
                    <th className="px-2.5 py-2 border-b border-[#B2E5E8] font-bold text-right">Lãi / Lỗ</th>
                    <th className="px-2 py-2 border-b border-[#B2E5E8] font-bold text-center">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {allBuildingsMonthAggregate.buildingBreakdownRows.map((item) => {
                    const rowStatus =
                      item.shareholdersCount > 0 &&
                      item.paidShareholdersCount === item.shareholdersCount &&
                      (item.displayRevenue > 0 || item.displayExpenses > 0)
                        ? { label: 'Đã chốt kỳ', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                        : item.actualRevenue === 0 && item.estimatedRevenue > 0
                          ? { label: 'Chưa thu', cls: 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/45' }
                          : item.actualRevenue === 0 && item.estimatedRevenue === 0 && item.displayExpenses === 0
                            ? { label: 'Trống', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
                            : item.estimatedRevenue > item.actualRevenue
                              ? { label: 'Thu 1 phần', cls: 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/45' }
                              : { label: 'Đã thu đủ', cls: 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]' };
                    return (
                      <tr
                        key={item.building.id}
                        onClick={() => setSelectedBuildingId(item.building.id)}
                        className="hover:bg-[#F4FAFB] cursor-pointer transition-colors"
                      >
                        <td className="px-2.5 py-2 font-bold text-[#0F292E] whitespace-nowrap">
                          {item.shortName}{' '}
                          <span className="text-[10px] font-medium text-slate-400">
                            ({item.paidCount}/{item.activeRoomsCount}p)
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-700 whitespace-nowrap">
                          {formatVND(item.estimatedRevenue)}
                        </td>
                        <td className="px-2 py-2 text-right font-semibold text-[#0B8A93] whitespace-nowrap">
                          {formatVND(item.actualRevenue)}
                        </td>
                        <td className="px-2 py-2 text-right text-slate-700 whitespace-nowrap">
                          {formatVND(item.displayExpenses)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-bold whitespace-nowrap ${
                            item.displayProfit < 0
                              ? 'text-rose-600'
                              : item.displayProfit > 0
                                ? 'text-[#0FA9B3]'
                                : 'text-slate-500'
                          }`}
                        >
                          {item.displayProfit > 0 ? `+${formatVND(item.displayProfit)}` : formatVND(item.displayProfit)}
                        </td>
                        <td className="px-2 py-2 text-center whitespace-nowrap">
                          <span className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-semibold ${rowStatus.cls}`}>
                            {rowStatus.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F4FAFB] border-t border-[#B2E5E8] font-bold tabular-nums">
                    <td className="px-2.5 py-2 text-[#0F292E]">Tổng cộng</td>
                    <td className="px-2 py-2 text-right text-[#0F292E] whitespace-nowrap">
                      {formatVND(allBuildingsMonthAggregate.estimatedRevenue)}
                    </td>
                    <td className="px-2 py-2 text-right text-[#0B8A93] whitespace-nowrap">
                      {formatVND(allBuildingsMonthAggregate.actualRevenue)}
                    </td>
                    <td className="px-2 py-2 text-right text-[#0F292E] whitespace-nowrap">
                      {formatVND(allBuildingsMonthAggregate.totalExpenses)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right whitespace-nowrap ${
                        netProfit < 0 ? 'text-rose-600' : netProfit > 0 ? 'text-[#0FA9B3]' : 'text-slate-600'
                      }`}
                    >
                      {netProfit > 0 ? `+${formatVND(netProfit)}` : formatVND(netProfit)}
                    </td>
                    <td className="px-2 py-2 text-center text-[10px] text-slate-500">
                      {profitMode === 'actual' ? 'Thực tế' : 'Tạm tính'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : activeBuildingSnapshot ? (
            (() => {
              const l = activeBuildingSnapshot.ledger;
              const rows: Array<{
                key: string;
                kind: 'income' | 'expense';
                label: string;
                note: string;
                badge?: string;
                estimated: number;
                actual: number;
              }> = [
                {
                  key: 'room_rent',
                  kind: 'income',
                  label: 'Thu tiền phòng',
                  note: l.autoRoomRent.note,
                  badge: l.autoRoomRent.isOverridden ? 'Ghi đè' : 'Tự động',
                  estimated: l.autoRoomRent.amount,
                  actual: l.autoRoomRent.paidInInvoices,
                },
                {
                  key: 'elec_inc',
                  kind: 'income',
                  label: 'Thu tiền điện',
                  note: l.autoElectricity.note || 'Chưa có chỉ số chốt điện',
                  badge: l.autoElectricity.isOverridden ? 'Ghi đè' : 'Tự động',
                  estimated: l.autoElectricity.amount,
                  actual: l.autoElectricity.paidElecInInvoices,
                },
                {
                  key: 'svc_inc',
                  kind: 'income',
                  label: 'Phí dịch vụ',
                  note: l.autoServiceFee.note,
                  badge: l.autoServiceFee.isOverridden ? 'Ghi đè' : 'Tự động',
                  estimated: l.autoServiceFee.amount,
                  actual: l.autoServiceFee.paidInInvoices,
                },
                {
                  key: 'pkg_inc',
                  kind: 'income',
                  label: 'Phí xe',
                  note: l.autoParkingFee.note,
                  badge: l.autoParkingFee.isOverridden ? 'Ghi đè' : 'Tự động',
                  estimated: l.autoParkingFee.amount,
                  actual: l.autoParkingFee.paidInInvoices,
                },
                {
                  key: 'wtr_inc',
                  kind: 'income',
                  label: 'Thu tiền nước',
                  note: l.autoWaterFee.note,
                  badge: l.autoWaterFee.isOverridden ? 'Ghi đè' : 'Tự động',
                  estimated: l.autoWaterFee.amount,
                  actual: l.autoWaterFee.paidInInvoices,
                },
                ...(l.manualIncomeTotal > 0 || activeBuildingSnapshot.entrySum.totalIncome > 0
                  ? [
                      {
                        key: 'manual_inc',
                        kind: 'income' as const,
                        label: 'Khoản thu nhập tay',
                        note: `${l.manualIncomeRows.length} dòng thu sổ Thu – Chi`,
                        badge: 'Nhập tay',
                        estimated: l.manualIncomeTotal + activeBuildingSnapshot.entrySum.totalIncome,
                        actual: l.manualIncomeTotal + activeBuildingSnapshot.entrySum.totalIncome,
                      },
                    ]
                  : []),
                {
                  key: 'master_rent',
                  kind: 'expense',
                  label: 'Phí thuê mặt bằng',
                  note: l.autoMasterRent.cycleLabel || 'Theo chu kỳ HĐ tòa nhà',
                  badge: l.autoMasterRent.isOverridden ? 'Ghi đè' : 'Hợp đồng',
                  estimated: l.autoMasterRent.effectiveAmount,
                  actual: activeBuildingSnapshot.hasRealCashActivity
                    ? l.autoMasterRent.effectiveAmount
                    : 0,
                },
                {
                  key: 'elec_bill',
                  kind: 'expense',
                  label: 'Chi điện',
                  note: l.electricityBillManual.isSaved ? 'Đã lưu cuối tháng' : 'Chưa nhập cuối tháng',
                  badge: l.electricityBillManual.isSaved ? 'Đã lưu' : 'Chưa nhập',
                  estimated: l.electricityBillAmount,
                  actual: l.electricityBillManual.isSaved ? l.electricityBillAmount : 0,
                },
                {
                  key: 'mgmt_fee',
                  kind: 'expense',
                  label: 'Phí quản lý hộ',
                  note: l.propertyManagementFeeManual.isSaved ? 'Đã lưu cuối tháng' : 'Chưa nhập cuối tháng',
                  badge: l.propertyManagementFeeManual.isSaved ? 'Đã lưu' : 'Chưa nhập',
                  estimated: l.propertyManagementFeeAmount,
                  actual: l.propertyManagementFeeManual.isSaved ? l.propertyManagementFeeAmount : 0,
                },
                ...(l.maintenanceTotal > 0
                  ? [
                      {
                        key: 'maint',
                        kind: 'expense' as const,
                        label: 'Sửa chữa / Bảo trì',
                        note: `${l.maintenanceAutoRows.length} dòng bảo trì trong kỳ`,
                        badge: 'Bảo trì',
                        estimated: l.maintenanceTotal,
                        actual: l.maintenanceTotal,
                      },
                    ]
                  : []),
                ...(l.manualExpenseTotal > 0
                  ? [
                      {
                        key: 'manual_exp',
                        kind: 'expense' as const,
                        label: 'Chi nhập tay khác',
                        note: `${l.manualExpenseRows.length} dòng chi trong sổ Thu – Chi`,
                        badge: 'Nhập tay',
                        estimated: l.manualExpenseTotal,
                        actual: l.manualExpenseTotal,
                      },
                    ]
                  : []),
              ];
              return (
                <div className="rounded-xl border border-[#B2E5E8] overflow-x-auto bg-white min-w-0">
                  <table className="w-full text-[11px] sm:text-xs border-collapse min-w-[460px]">
                    <thead>
                      <tr className="bg-[#E6F7F8] text-[#0B8A93] text-left">
                        <th className="px-2.5 py-2 border-b border-[#B2E5E8] font-bold">Hạng mục</th>
                        <th className="px-2 py-2 border-b border-[#B2E5E8] font-bold text-right">Tạm tính</th>
                        <th className="px-2.5 py-2 border-b border-[#B2E5E8] font-bold text-right">Thực thu / chi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {rows.map((r) => (
                        <tr key={r.key} className={r.kind === 'income' ? 'bg-[#E6F7F8]/15' : 'bg-white'}>
                          <td className="px-2.5 py-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[9px] px-1 py-px rounded font-bold border ${
                                  r.badge === 'Ghi đè'
                                    ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/45'
                                    : r.kind === 'income'
                                      ? 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {r.badge}
                              </span>
                              <span className="font-semibold text-[#0F292E]">{r.label}</span>
                            </div>
                            <p className="text-[10px] text-slate-500 truncate max-w-[260px] mt-0.5">
                              {r.note}
                            </p>
                          </td>
                          <td
                            className={`px-2 py-1.5 text-right whitespace-nowrap font-semibold ${
                              r.kind === 'income' ? 'text-[#0B8A93]' : 'text-slate-700'
                            }`}
                          >
                            {r.kind === 'income' ? '+' : '-'}
                            {formatVND(r.estimated)}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right whitespace-nowrap font-bold ${
                              r.actual === 0
                                ? 'text-slate-400'
                                : r.kind === 'income'
                                  ? 'text-[#0FA9B3]'
                                  : 'text-slate-800'
                            }`}
                          >
                            {r.actual === 0 ? formatVND(0) : `${r.kind === 'income' ? '+' : '-'}${formatVND(r.actual)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#F4FAFB] border-t border-[#B2E5E8] font-bold tabular-nums">
                        <td className="px-2.5 py-2 text-[#0F292E]">Chênh lệch (Lãi / Lỗ)</td>
                        <td
                          className={`px-2 py-2 text-right whitespace-nowrap ${
                            activeBuildingSnapshot.estimated.netProfit < 0
                              ? 'text-rose-600'
                              : 'text-[#0B8A93]'
                          }`}
                        >
                          {activeBuildingSnapshot.estimated.netProfit > 0
                            ? `+${formatVND(activeBuildingSnapshot.estimated.netProfit)}`
                            : formatVND(activeBuildingSnapshot.estimated.netProfit)}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right whitespace-nowrap ${
                            activeBuildingSnapshot.actual.netProfit < 0
                              ? 'text-rose-600'
                              : 'text-[#0FA9B3]'
                          }`}
                        >
                          {activeBuildingSnapshot.actual.netProfit > 0
                            ? `+${formatVND(activeBuildingSnapshot.actual.netProfit)}`
                            : formatVND(activeBuildingSnapshot.actual.netProfit)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              );
            })()
          ) : null}
        </section>
      )}

      {/* SECTION 1: Unified Capital, Shareholders & Monthly Profit Sharing */}
      <section className="zin-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F292E] flex items-center gap-2 flex-wrap">
              <span>Cổ đông &amp; Chia lợi nhuận tháng {formatMonthLabel(selectedMonth)}</span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold leading-tight whitespace-nowrap ${profitStatusMeta.badgeClass}`}
              >
                {profitStatusMeta.label}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {profitMode === 'actual'
                ? 'Đang tính theo Thực thu − Thực chi đã ghi nhận trong kỳ · '
                : 'Đang tính Tạm tính (Thu tự động/đã ghi nhận − Chi phí kỳ) · '}
              Bấm vào tên cổ đông để xem chi tiết từng căn nhà
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto shrink-0">
            {/* Compact View Mode Toggle: Thẻ / Lưới */}
            <div
              className="inline-flex items-center p-0.5 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] shrink-0"
              role="group"
              aria-label="Chế độ xem danh sách cổ đông"
            >
              <button
                type="button"
                onClick={() => handleChangeShareholderViewMode('card')}
                aria-pressed={shareholderViewMode === 'card'}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  shareholderViewMode === 'card'
                    ? 'bg-[#0FA9B3] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5 shrink-0" />
                <span>Thẻ</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeShareholderViewMode('grid')}
                aria-pressed={shareholderViewMode === 'grid'}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  shareholderViewMode === 'grid'
                    ? 'bg-[#0FA9B3] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0F292E]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Lưới</span>
              </button>
            </div>

            {profitRows.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4FAFB] border border-[#D9EFF1] text-xs font-semibold text-[#0F292E] tabular-nums">
                <CheckCircle2
                  className={`w-3.5 h-3.5 ${
                    paidShareholderCount === profitRows.length
                      ? 'text-emerald-600'
                      : 'text-[#F59E0B]'
                  }`}
                />
                <span>
                  Đã chi: {paidShareholderCount}/{profitRows.length}
                </span>
              </span>
            )}
            {canManageShareholders && !isAllBuildingsMode && (
              <button
                type="button"
                onClick={() => {
                  setShowAddForm((prev) => !prev);
                  setEditingShareholderId(null);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{showAddForm ? 'Đóng khung thêm' : 'Thêm cổ đông'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Total Investment Capital Box */}
        <div className="rounded-2xl border border-[#D9EFF1] bg-[#F4FAFB]/70 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1">
              <label
                htmlFor="sh-total-capital"
                className="text-xs font-semibold text-[#0F292E] block"
              >
                {isAllBuildingsMode
                  ? `Tổng vốn đầu tư cộng gộp (${shareholderBuildings.length} tòa nhà)`
                  : 'Tổng vốn đầu tư lấy nhà (VNĐ)'}
              </label>
              {isSuperAdmin && !isAllBuildingsMode ? (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <input
                      id="sh-total-capital"
                      type="text"
                      inputMode="numeric"
                      value={capitalInput}
                      onChange={(e) =>
                        setCapitalInput(formatGroupedNumber(parseGroupedNumber(e.target.value)))
                      }
                      placeholder="VD: 500.000.000"
                      className="w-full min-h-[42px] pl-3.5 pr-12 py-2 rounded-xl border border-[#B2E5E8] bg-white text-sm font-bold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                      VNĐ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveCapital()}
                    disabled={!isCapitalDirty || savingCapital}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    {savingCapital ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>Lưu tổng vốn</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <p className="text-lg sm:text-xl font-bold text-[#0F292E] tabular-nums">
                    {formatVND(savedTotalCapital)}
                  </p>
                  {isAllBuildingsMode && isSuperAdmin && (
                    <p className="text-[11px] text-slate-500">
                      Chọn 1 tòa nhà cụ thể ở trên để chỉnh tổng vốn, thêm/sửa cổ đông hoặc chốt chi trả.
                    </p>
                  )}
                </div>
              )}
              {isCapitalDirty && (
                <p className="text-[11px] text-amber-700">
                  Khi lưu tổng vốn mới ({formatVND(draftTotalCapital)}), tỷ lệ % của tất cả cổ đông
                  sẽ tự động tính lại.
                </p>
              )}
            </div>

            <div className="text-left sm:text-right shrink-0">
              <p className="text-[11px] text-slate-500">Tổng đã góp</p>
              <p className="text-sm sm:text-base font-bold text-[#0F292E] tabular-nums">
                {formatVND(totalContributed)}{' '}
                <span className="text-xs font-semibold text-[#0B8A93]">
                  ({formatPercent(totalPercent)})
                </span>
              </p>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 rounded-full bg-white border border-[#D9EFF1] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                savedTotalCapital <= 0
                  ? 'bg-slate-300'
                  : capitalDiff === 0
                    ? 'bg-[#0FA9B3]'
                    : capitalDiff < 0
                      ? 'bg-[#F59E0B]'
                      : 'bg-rose-500'
              }`}
              style={{ width: `${savedTotalCapital > 0 ? progressWidth : 0}%` }}
            />
          </div>

          {/* Shortfall / Excess / Complete Banner */}
          {savedTotalCapital <= 0 ? (
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <span>
                Chưa thiết lập tổng vốn đầu tư lấy nhà.{' '}
                {isSuperAdmin
                  ? 'Hãy nhập tổng vốn và bấm Lưu tổng vốn để hệ thống tính tự động tỷ lệ %.'
                  : 'Đang chờ Super Admin cập nhật tổng vốn đầu tư.'}
              </span>
            </div>
          ) : capitalDiff === 0 ? (
            <div className="flex items-center gap-2 text-xs text-[#0B8A93] bg-[#E6F7F8] border border-[#B2E5E8] rounded-xl px-3 py-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Đã góp đủ 100% tổng vốn đầu tư ({formatVND(savedTotalCapital)}).</span>
            </div>
          ) : capitalDiff < 0 ? (
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <span>
                Tổng tiền góp chưa đủ 100% — còn thiếu{' '}
                <strong className="tabular-nums">{formatVND(Math.abs(capitalDiff))}</strong> (
                {formatPercent(Math.max(0, 100 - totalPercent))}).
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                Tổng tiền góp đang vượt 100% tổng vốn — dư{' '}
                <strong className="tabular-nums">{formatVND(capitalDiff)}</strong> (tổng{' '}
                {formatPercent(totalPercent)}).
              </span>
            </div>
          )}
        </div>

        {/* Add Shareholder Inline Form (Admin / Super Admin, single building mode) */}
        {canManageShareholders && !isAllBuildingsMode && showAddForm && (
          <form
            onSubmit={(e) => void handleAddShareholder(e)}
            className="rounded-2xl border-2 border-[#0FA9B3]/35 bg-white p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#0FA9B3]" />
                <span>Thêm cổ đông vào {shortBuildingName}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {availableAccountsToAdd.length === 0 ? (
              <div className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5">
                Tất cả tài khoản hiện có đều đã có trong danh sách cổ đông của tòa nhà này.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1 min-w-0">
                    <span className="text-xs font-semibold text-slate-600 block">
                      Chọn tài khoản cổ đông *
                    </span>
                    <button
                      id="sh-add-user"
                      type="button"
                      onClick={() => {
                        setAccountPickerSearch('');
                        setShowAccountPickerModal(true);
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] hover:border-[#0FA9B3] bg-white text-left flex items-center justify-between gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    >
                      {selectedAddAccount ? (
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#0F292E] truncate leading-tight">
                            {selectedAddAccount.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                            @{selectedAddAccount.username} ·{' '}
                            {ACCOUNT_ROLE_META[selectedAddAccount.role]?.shortLabel ||
                              selectedAddAccount.role}
                          </p>
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400 truncate">
                          -- Chọn tài khoản cổ đông --
                        </span>
                      )}
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <label
                      htmlFor="sh-add-amount"
                      className="text-xs font-semibold text-slate-600 block"
                    >
                      Số tiền góp vốn (VNĐ) *
                    </label>
                    <div className="relative">
                      <input
                        id="sh-add-amount"
                        type="text"
                        inputMode="numeric"
                        value={addAmountInput}
                        onChange={(e) =>
                          setAddAmountInput(
                            formatGroupedNumber(parseGroupedNumber(e.target.value))
                          )
                        }
                        placeholder="VD: 150.000.000"
                        required
                        className="w-full min-h-[42px] pl-3 pr-11 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                        VNĐ
                      </span>
                    </div>
                    {addPreviewCapital > 0 && addPreviewAmount > 0 && (
                      <p className="text-[11px] text-[#0B8A93] font-medium tabular-nums">
                        Tỷ lệ dự kiến: {formatPercent(addPreviewPct)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <label
                      htmlFor="sh-add-start-month"
                      className="text-xs font-semibold text-slate-600 block"
                    >
                      Từ kỳ (hiệu lực) *
                    </label>
                    <input
                      id="sh-add-start-month"
                      type="month"
                      value={addStartMonth}
                      onChange={(e) => setAddStartMonth(e.target.value || DEFAULT_MIN_REPORT_MONTH)}
                      className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label
                      htmlFor="sh-add-end-month"
                      className="text-xs font-semibold text-slate-600 block"
                    >
                      Đến kỳ (tùy chọn)
                    </label>
                    <input
                      id="sh-add-end-month"
                      type="month"
                      value={addEndMonth}
                      onChange={(e) => setAddEndMonth(e.target.value)}
                      className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label
                      htmlFor="sh-add-note"
                      className="text-xs font-semibold text-slate-600 block"
                    >
                      Ghi chú đợt góp (tùy chọn)
                    </label>
                    <input
                      id="sh-add-note"
                      type="text"
                      value={addNote}
                      onChange={(e) => setAddNote(e.target.value)}
                      placeholder="VD: Góp đợt 2..."
                      maxLength={200}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                    />
                  </div>
                </div>

                {selectedAddAccount && isSeoRestrictedAccount(selectedAddAccount) && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
                    Lưu ý: Tài khoản này đang có vai trò SEO (khóa cứng ở trang Thông tin SEO), nên
                    họ sẽ không thấy menu Cổ đông trừ khi đổi vai trò quản trị/nhân viên.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9EFF1] text-xs sm:text-sm font-semibold text-slate-600 hover:bg-[#F4FAFB]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingShareholder}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    {savingShareholder ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    <span>Lưu cổ đông</span>
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* Searchable Account Picker Modal for Add Shareholder */}
        {canManageShareholders && showAccountPickerModal && (
          <div
            className="fixed inset-0 z-50 bg-[#0F292E]/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowAccountPickerModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Chọn tài khoản cổ đông"
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full sm:max-w-md max-h-[84vh] sm:rounded-2xl rounded-t-2xl border border-[#D9EFF1] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-4 py-3.5 border-b border-[#D9EFF1] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-[#0F292E] truncate">
                    Chọn tài khoản cổ đông
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    Tòa nhà: {shortBuildingName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAccountPickerModal(false)}
                  aria-label="Đóng danh sách chọn tài khoản"
                  className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-500 inline-flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Search + Filters */}
              <div className="p-3.5 border-b border-[#D9EFF1] space-y-2.5 shrink-0 bg-[#F4FAFB]/55">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={accountPickerSearch}
                    onChange={(e) => setAccountPickerSearch(e.target.value)}
                    placeholder="Tìm theo tên hoặc @username..."
                    className="w-full min-h-[40px] pl-9 pr-8 rounded-xl border border-[#B2E5E8] bg-white text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]/35 focus:border-[#0FA9B3]"
                  />
                  {accountPickerSearch && (
                    <button
                      type="button"
                      onClick={() => setAccountPickerSearch('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="w-5 h-5 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-600 inline-flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Role filter chips + Tenant toggle */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0">
                    {(
                      [
                        { id: 'all', label: 'Tất cả' },
                        { id: 'admin', label: 'Admin' },
                        { id: 'manager', label: 'Quản lý' },
                        { id: 'seo', label: 'SEO' },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setAccountPickerRole(chip.id)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ${
                          accountPickerRole === chip.id
                            ? 'bg-[#0FA9B3] border-[#0FA9B3] text-white'
                            : 'bg-white border-[#D9EFF1] text-slate-600 hover:border-[#B2E5E8]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={accountPickerShowTenants}
                    onClick={() => setAccountPickerShowTenants((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 shrink-0"
                  >
                    <span
                      className={`relative inline-flex h-4.5 w-8 rounded-full transition-colors ${
                        accountPickerShowTenants ? 'bg-[#F59E0B]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                          accountPickerShowTenants ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                    <span>Hiện cả người thuê</span>
                  </button>
                </div>
              </div>

              {/* Account Rows */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
                {filteredPickerAccounts.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-1.5">
                    <Users className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-600">
                      Không tìm thấy tài khoản phù hợp
                    </p>
                    <p className="text-xs text-slate-400">
                      {accountPickerShowTenants
                        ? 'Thử đổi từ khóa hoặc chọn chip vai trò khác.'
                        : 'Thử đổi từ khóa, vai trò hoặc bật "Hiện cả người thuê".'}
                    </p>
                  </div>
                ) : (
                  filteredPickerAccounts.map((acc) => {
                    const alreadyAdded = existingShareholderUserIds.has(acc.id);
                    const isSelected = addUserId === acc.id;
                    const roleMeta = ACCOUNT_ROLE_META[acc.role];
                    const roleLabel = roleMeta?.shortLabel || acc.role;
                    const isLocked = acc.status === 'locked';
                    const roleBadgeClass =
                      acc.role === 'admin'
                        ? 'bg-[#E6F7F8] text-[#0B8A93] border-[#B2E5E8]'
                        : acc.role === 'seo_leader' || acc.role === 'seo'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : isTenantAccount(acc)
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-[#F4FAFB] text-slate-700 border-[#D9EFF1]';

                    return (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => {
                          if (alreadyAdded) return;
                          setAddUserId(acc.id);
                          setShowAccountPickerModal(false);
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors min-w-0 ${
                          alreadyAdded
                            ? 'opacity-55 cursor-not-allowed bg-slate-50/70'
                            : isSelected
                              ? 'bg-[#E6F7F8]/80 ring-1 ring-[#0FA9B3]'
                              : 'hover:bg-[#F4FAFB]'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-semibold text-[#0F292E] truncate leading-snug">
                            {acc.fullName}
                          </p>
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="text-xs text-slate-500 truncate max-w-[160px]">
                              @{acc.username}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap shrink-0 ${roleBadgeClass}`}
                            >
                              {roleLabel}
                            </span>
                            {isLocked && (
                              <span className="px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-600 text-[10px] font-semibold whitespace-nowrap shrink-0">
                                Đang khóa
                              </span>
                            )}
                          </div>
                        </div>

                        {alreadyAdded ? (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-200/80 text-slate-600 text-[11px] font-semibold shrink-0 whitespace-nowrap">
                            Đã có
                          </span>
                        ) : isSelected ? (
                          <span className="w-6 h-6 rounded-full bg-[#0FA9B3] text-white inline-flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Unified Shareholders & Profit Sharing List */}
        {profitRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#B2E5E8] bg-[#F4FAFB]/40 px-4 py-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-[#0F292E]">
              Chưa có cổ đông nào cho tòa nhà này
            </p>
            <p className="text-xs text-slate-500">
              {isSuperAdmin
                ? 'Bấm "Thêm cổ đông" để chọn tài khoản và nhập số tiền góp vốn.'
                : 'Danh sách cổ đông đang được cập nhật.'}
            </p>
          </div>
        ) : (
          <>
            {/* 'card' mode: 2-column compact cards matching reference 1000009566.jpg */}
            {shareholderViewMode === 'card' && (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 min-w-0">
                {profitRows.map((row) => {
                  const linkedAccount =
                    accountById.get(row.userId) || resolveShareholderUserAccount(row, accounts);
                  const isMe =
                    row.userId === activeAccount.id || linkedAccount?.id === activeAccount.id;
                  const memberships = isAllBuildingsMode
                    ? getShareholderMemberships(row.userId)
                    : [];
                  const singleMembership =
                    isAllBuildingsMode && memberships.length === 1 ? memberships[0] : null;
                  const canToggleSinglePayout =
                    canManageShareholders &&
                    ((!isAllBuildingsMode && Boolean(activeBuilding)) || Boolean(singleMembership));
                  const payoutBuilding = !isAllBuildingsMode
                    ? activeBuilding
                    : singleMembership?.building || null;
                  const payoutRowId = singleMembership ? singleMembership.entry.id : row.id;
                  const isEditing = canManageShareholders && editingShareholderId === row.id;
                  const editTargetBuilding = isAllBuildingsMode
                    ? memberships.find((m) => m.building.id === editBuildingId)?.building ||
                      memberships[0]?.building ||
                      null
                    : activeBuilding;
                  const editTargetCapital = Math.max(
                    0,
                    Number(editTargetBuilding?.totalCapital) || 0
                  );
                  const linkedIsSuper = linkedAccount ? isSuperAdminAccount(linkedAccount) : false;
                  const isPaid = row.status === 'paid';
                  const isBusy = Boolean(
                    payoutBuilding && togglingPayoutId === `${payoutBuilding.id}:${payoutRowId}`
                  );
                  const buildingCount = visibleBuildingCountByUserId.get(row.userId) || 0;
                  const roleBadgeText = linkedAccount
                    ? linkedIsSuper
                      ? 'Admin'
                      : ACCOUNT_ROLE_META[linkedAccount.role]?.shortLabel || linkedAccount.role
                    : 'TK đã xóa';

                  return (
                    <div
                      key={row.id}
                      className={`min-w-0 rounded-2xl border p-2.5 flex flex-col justify-between gap-2 transition-colors overflow-hidden ${
                        isEditing ? 'col-span-2 md:col-span-3 lg:col-span-4' : ''
                      } ${
                        isMe
                          ? 'border-[#0FA9B3]/60 bg-[#E6F7F8]/35'
                          : 'border-[#D9EFF1] bg-white'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-xl bg-[#0FA9B3] text-white text-xs font-bold flex items-center justify-center shrink-0">
                              {getInitials(row.fullName)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0F292E] truncate">
                                {row.fullName}
                              </p>
                              <p className="text-xs text-slate-500">
                                {row.username ? `@${row.username}` : 'Cổ đông góp vốn'}
                              </p>
                            </div>
                          </div>
                          <div className="space-y-2">
                            {isAllBuildingsMode && memberships.length > 0 && (
                              <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-slate-600 block">
                                  Chọn tòa nhà cần sửa vốn góp
                                </label>
                                <select
                                  value={editTargetBuilding?.id || ''}
                                  onChange={(e) =>
                                    handleChangeEditBuilding(row.userId, e.target.value)
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB] text-xs font-semibold text-[#0F292E] focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] focus:bg-white"
                                >
                                  {memberships.map((m) => (
                                    <option key={m.building.id} value={m.building.id}>
                                      {m.building.name.replace('Zin Home — ', '')} (
                                      {formatVND(m.entry.contributedAmount)})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <div className="relative">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={editAmountInput}
                                onChange={(e) =>
                                  setEditAmountInput(
                                    formatGroupedNumber(parseGroupedNumber(e.target.value))
                                  )
                                }
                                placeholder="Số tiền góp vốn"
                                className="w-full min-h-[40px] pl-3 pr-11 py-1.5 rounded-xl border border-[#0FA9B3] bg-white text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                                VNĐ
                              </span>
                            </div>
                            {editTargetCapital > 0 && parseGroupedNumber(editAmountInput) > 0 && (
                              <p className="text-[11px] text-[#0B8A93] font-medium tabular-nums">
                                Tỷ lệ dự kiến:{' '}
                                {formatPercent(
                                  calculateShareholderPercentage(
                                    parseGroupedNumber(editAmountInput),
                                    editTargetCapital
                                  )
                                )}
                              </p>
                            )}
                            <div className="grid grid-cols-2 gap-1.5 min-w-0">
                              <input
                                type="month"
                                aria-label="Từ kỳ hiệu lực"
                                value={editStartMonth}
                                onChange={(e) =>
                                  setEditStartMonth(e.target.value || DEFAULT_MIN_REPORT_MONTH)
                                }
                                className="w-full min-w-0 min-h-[36px] px-2 py-1 rounded-xl border border-[#D9EFF1] bg-white text-[11px] font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                              />
                              <input
                                type="month"
                                aria-label="Đến kỳ (tùy chọn)"
                                value={editEndMonth}
                                onChange={(e) => setEditEndMonth(e.target.value)}
                                className="w-full min-w-0 min-h-[36px] px-2 py-1 rounded-xl border border-[#D9EFF1] bg-white text-[11px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                              />
                            </div>
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="Ghi chú đợt góp (tùy chọn)"
                              maxLength={200}
                              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingShareholderId(null);
                                setEditBuildingId('');
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] text-xs font-semibold text-slate-600 hover:bg-[#F4FAFB]"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEditShareholder(row)}
                              disabled={savingShareholder}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                            >
                              {savingShareholder ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>Lưu</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1.5 min-w-0">
                            {/* Avatar + Name (clickable) + Role badge */}
                            <div className="flex items-start gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenShareholderDetail(row.userId, row.fullName)
                                }
                                aria-label={`Xem thống kê từng căn nhà của ${row.fullName}`}
                                className={`w-7 h-7 rounded-lg text-[10px] font-bold flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
                                  isMe
                                    ? 'bg-[#0FA9B3] text-white'
                                    : 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8] hover:bg-[#D4F1F3]'
                                }`}
                              >
                                {getInitials(row.fullName)}
                              </button>
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenShareholderDetail(row.userId, row.fullName)
                                  }
                                  title={`Xem thống kê từng căn nhà (${buildingCount || 1} căn)`}
                                  className="w-full text-left text-xs font-bold text-[#0F292E] hover:text-[#0B8A93] leading-tight inline-flex items-center gap-0.5 min-w-0"
                                >
                                  <span className="truncate">{row.fullName}</span>
                                  <ChevronRight className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                                </button>
                                <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                  {isMe && (
                                    <span className="px-1 py-0 rounded bg-[#0FA9B3] text-white text-[9px] font-semibold">
                                      Bạn
                                    </span>
                                  )}
                                  {canManageShareholders && (
                                    <span
                                      className={`px-1 py-0 rounded text-[9px] font-semibold truncate max-w-full ${
                                        linkedAccount
                                          ? 'bg-slate-100 text-slate-600'
                                          : 'bg-rose-50 text-rose-700'
                                      }`}
                                    >
                                      {roleBadgeText}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Subtitle: @username · số căn */}
                            <p
                              title={`${row.username ? `@${row.username}` : 'Cổ đông góp vốn'}${row.note ? ` · ${row.note}` : ''}`}
                              className="text-[10px] text-slate-500 truncate tabular-nums"
                            >
                              {canManageShareholders && row.username
                                ? `@${row.username}`
                                : 'Cổ đông góp vốn'}
                              {buildingCount >= 2 ? ` · ${buildingCount} căn` : ''}
                              {row.note ? ` · ${row.note}` : ''}
                            </p>

                            {/* 3 slim rows: Thực nhận / Góp / Tỷ lệ */}
                            <div
                              className={`rounded-lg px-2 py-1 flex items-center justify-between gap-1 text-[10px] tabular-nums min-w-0 ${
                                row.shareAmount < 0
                                  ? 'bg-rose-50 border border-rose-200/80'
                                  : 'bg-[#E6F7F8]/65 border border-[#B2E5E8]/80'
                              }`}
                            >
                              <span className="text-slate-600 shrink-0">
                                {row.shareAmount < 0 ? 'Lỗ' : 'Thực nhận'}
                              </span>
                              <span
                                className={`text-[11px] font-bold truncate ${
                                  row.shareAmount < 0 ? 'text-rose-600' : 'text-[#0B8A93]'
                                }`}
                              >
                                {formatVND(row.shareAmount)}
                              </span>
                            </div>

                            <div className="rounded-lg bg-[#F4FAFB] border border-[#D9EFF1]/80 px-2 py-1.5 space-y-0.5 text-[10px] tabular-nums min-w-0">
                              <div className="flex items-center justify-between gap-1 min-w-0">
                                <span className="text-slate-500 shrink-0">Góp</span>
                                <span className="font-bold text-[#0F292E] truncate">
                                  {formatVND(row.contributedAmount)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-1 min-w-0">
                                <span className="text-slate-500 shrink-0">Tỷ lệ</span>
                                <span className="font-bold text-[#0B8A93] truncate">
                                  {formatPercent(row.effectivePercentage)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Footer: Status pill + compact Edit/Delete icons on the same row */}
                          <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-1 min-w-0">
                            <div className="min-w-0 overflow-hidden">
                              {canToggleSinglePayout && payoutBuilding ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleTogglePayout(
                                      {
                                        id: payoutRowId,
                                        fullName: row.fullName,
                                        shareAmount: row.shareAmount,
                                        status: row.status,
                                      },
                                      payoutBuilding
                                    )
                                  }
                                  disabled={isBusy}
                                  title={
                                    isPaid && row.paidAt
                                      ? `Đã chi trả lúc ${formatPaidAt(row.paidAt)}`
                                      : undefined
                                  }
                                  className={`min-h-[24px] px-1.5 py-0.5 text-[9.5px] sm:text-[10px] rounded-lg border font-semibold inline-flex items-center gap-0.5 transition-colors disabled:opacity-60 whitespace-nowrap max-w-full ${
                                    isPaid
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                      : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                  }`}
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                                  ) : isPaid ? (
                                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                  ) : (
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {isPaid ? 'Đã chi trả' : 'Chờ chi trả'}
                                  </span>
                                </button>
                              ) : (
                                <span
                                  className={`min-h-[24px] px-1.5 py-0.5 text-[9.5px] sm:text-[10px] rounded-lg border font-semibold inline-flex items-center gap-0.5 whitespace-nowrap max-w-full ${
                                    isPaid
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                  }`}
                                >
                                  {isPaid ? (
                                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                  ) : (
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {isPaid ? 'Đã chi trả' : 'Chờ chi trả'}
                                    {isAllBuildingsMode && (row.totalBuildingsCount || 0) >= 2
                                      ? ` (${row.paidBuildingsCount || 0}/${row.totalBuildingsCount})`
                                      : ''}
                                  </span>
                                </span>
                              )}
                            </div>

                            {canManageShareholders && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditShareholder(row)}
                                  aria-label={`Sửa góp vốn của ${row.fullName}`}
                                  title="Sửa"
                                  className="w-[22px] h-[22px] sm:w-6 sm:h-6 inline-flex items-center justify-center rounded-md border border-[#D9EFF1] text-slate-600 hover:bg-[#E6F7F8] hover:text-[#0B8A93] transition-colors shrink-0"
                                >
                                  <Edit3 className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteShareholder(row)}
                                  aria-label={`Xóa cổ đông ${row.fullName}`}
                                  title="Xóa"
                                  className="w-[22px] h-[22px] sm:w-6 sm:h-6 inline-flex items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                                >
                                  <Trash2 className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Full-width Tổng cộng summary strip */}
                <div className="col-span-2 md:col-span-3 lg:col-span-4 rounded-2xl border border-[#B2E5E8] bg-[#F4FAFB] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs min-w-0">
                  <div className="min-w-0">
                    <p className="font-bold text-[#0F292E]">Tổng cộng</p>
                    <p className="text-slate-600 tabular-nums truncate">
                      {formatVND(totalContributed)} ·{' '}
                      <strong className="text-[#0B8A93]">{formatPercent(totalPercent)}</strong>
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
                      Đã chi: {paidShareholderCount}/{profitRows.length} cổ đông
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] text-slate-500">Tổng phân bổ</p>
                    <p
                      className={`text-sm font-bold tabular-nums ${
                        totalDistributed < 0 ? 'text-rose-600' : 'text-[#0F292E]'
                      }`}
                    >
                      {formatVND(totalDistributed)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* 'grid' mode: Excel-style Spreadsheet Table across all viewports */}
            {shareholderViewMode === 'grid' && (() => {
              const showActionsCol = canManageShareholders && !isAllBuildingsMode;
              const totalCols = showActionsCol ? 6 : 5;
              return (
                <div className="overflow-x-auto max-h-[70vh] overflow-y-auto rounded-xl border border-[#B2E5E8] bg-white min-w-0">
                  <table className="w-full min-w-[620px] text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-[#E6F7F8] text-[#0F292E] font-bold">
                        <th className="sticky left-0 z-20 bg-[#E6F7F8] px-2.5 py-2 border-b border-r border-[#B2E5E8] whitespace-nowrap">
                          Cổ đông
                        </th>
                        <th className="px-2.5 py-2 border-b border-r border-[#B2E5E8] text-right whitespace-nowrap">
                          Vốn góp
                        </th>
                        <th className="px-2.5 py-2 border-b border-r border-[#B2E5E8] text-right whitespace-nowrap">
                          {isLoss ? 'Lỗ / Thực nhận' : 'Thực nhận kỳ'}
                        </th>
                        <th className="px-2.5 py-2 border-b border-r border-[#B2E5E8] text-right whitespace-nowrap">
                          Tỷ lệ vốn
                        </th>
                        <th
                          className={`px-2.5 py-2 border-b border-[#B2E5E8] text-center whitespace-nowrap ${
                            showActionsCol ? 'border-r' : ''
                          }`}
                        >
                          Trạng thái
                        </th>
                        {showActionsCol && (
                          <th className="px-2 py-2 border-b border-[#B2E5E8] text-center whitespace-nowrap">
                            Thao tác
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="text-[#0F292E]">
                      {profitRows.map((row, idx) => {
                        const linkedAccount =
                          accountById.get(row.userId) || resolveShareholderUserAccount(row, accounts);
                        const isMe =
                          row.userId === activeAccount.id || linkedAccount?.id === activeAccount.id;
                        const canMutateRow = canManageShareholders && !isAllBuildingsMode;
                        const isEditing = canMutateRow && editingShareholderId === row.id;
                        const linkedIsSuper = linkedAccount
                          ? isSuperAdminAccount(linkedAccount)
                          : false;
                        const isPaid = row.status === 'paid';
                        const isBusy = Boolean(
                          activeBuilding && togglingPayoutId === `${activeBuilding.id}:${row.id}`
                        );
                        const rowBgClass = isMe
                          ? 'bg-[#E6F7F8]/40'
                          : idx % 2 === 1
                            ? 'bg-[#F8FCFC]'
                            : 'bg-white';
                        const stickyBgClass = isMe
                          ? 'bg-[#EEF9FA]'
                          : idx % 2 === 1
                            ? 'bg-[#F8FCFC]'
                            : 'bg-white';
                        const roleLabel = linkedAccount
                          ? linkedIsSuper
                            ? 'Admin'
                            : ACCOUNT_ROLE_META[linkedAccount.role]?.shortLabel ||
                              linkedAccount.role
                          : 'TK đã xóa';

                        if (isEditing) {
                          return (
                            <tr key={row.id} className="bg-[#E6F7F8]/50">
                              <td colSpan={totalCols} className="px-2.5 py-2.5 border-b border-[#B2E5E8]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-[#0F292E] whitespace-nowrap">
                                    {row.fullName}
                                  </span>
                                  <div className="relative w-32">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={editAmountInput}
                                      onChange={(e) =>
                                        setEditAmountInput(
                                          formatGroupedNumber(parseGroupedNumber(e.target.value))
                                        )
                                      }
                                      placeholder="Số tiền góp vốn"
                                      className="w-full min-h-[34px] pl-2.5 pr-6 py-1 rounded-lg border border-[#0FA9B3] bg-white text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                                    />
                                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400">
                                      đ
                                    </span>
                                  </div>
                                  <input
                                    type="month"
                                    aria-label="Từ kỳ hiệu lực"
                                    value={editStartMonth}
                                    onChange={(e) =>
                                      setEditStartMonth(e.target.value || DEFAULT_MIN_REPORT_MONTH)
                                    }
                                    className="w-[120px] min-h-[34px] px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white text-[11px] font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                                  />
                                  <input
                                    type="month"
                                    aria-label="Đến kỳ"
                                    value={editEndMonth}
                                    onChange={(e) => setEditEndMonth(e.target.value)}
                                    className="w-[120px] min-h-[34px] px-2 py-1 rounded-lg border border-[#D9EFF1] bg-white text-[11px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                                  />
                                  <input
                                    type="text"
                                    value={editNote}
                                    onChange={(e) => setEditNote(e.target.value)}
                                    placeholder="Ghi chú"
                                    maxLength={200}
                                    className="flex-1 min-w-[100px] min-h-[34px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                                  />
                                  <div className="flex items-center gap-1 ml-auto">
                                    <button
                                      type="button"
                                      onClick={() => setEditingShareholderId(null)}
                                      className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#D9EFF1] bg-white text-[11px] font-semibold text-slate-600 hover:bg-[#F4FAFB]"
                                    >
                                      Hủy
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEditShareholder(row)}
                                      disabled={savingShareholder}
                                      className="min-h-[32px] px-3 py-1 rounded-lg bg-[#0FA9B3] hover:bg-[#0B8A93] text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                                    >
                                      {savingShareholder ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Check className="w-3 h-3" />
                                      )}
                                      <span>Lưu</span>
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.id} className={`${rowBgClass} hover:bg-[#E6F7F8]/45 transition-colors`}>
                            <td
                              className={`sticky left-0 z-[5] ${stickyBgClass} px-2.5 py-2 border-b border-r border-[#D9EFF1] min-w-[140px] max-w-[200px]`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenShareholderDetail(row.userId, row.fullName)
                                }
                                className="w-full text-left font-bold text-[#0F292E] hover:text-[#0B8A93] inline-flex items-center gap-0.5 min-w-0"
                              >
                                <span className="truncate">{row.fullName}</span>
                                <ChevronRight className="w-3 h-3 text-[#0FA9B3] shrink-0" />
                              </button>
                              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                {isMe && (
                                  <span className="px-1 py-0 rounded bg-[#0FA9B3] text-white text-[9px] font-semibold">
                                    Bạn
                                  </span>
                                )}
                                {canManageShareholders ? (
                                  <span
                                    className={`text-[10px] font-medium truncate ${
                                      linkedAccount ? 'text-slate-500' : 'text-rose-600'
                                    }`}
                                  >
                                    {roleLabel}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-500">Cổ đông</span>
                                )}
                                {(visibleBuildingCountByUserId.get(row.userId) || 0) >= 2 && (
                                  <span className="text-[10px] font-semibold text-[#0B8A93] tabular-nums">
                                    · {visibleBuildingCountByUserId.get(row.userId)} căn
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-2.5 py-2 border-b border-r border-[#D9EFF1] text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                              {formatVND(row.contributedAmount)}
                            </td>
                            <td
                              className={`px-2.5 py-2 border-b border-r border-[#D9EFF1] text-right font-bold tabular-nums whitespace-nowrap ${
                                row.shareAmount < 0 ? 'text-rose-600' : 'text-[#0FA9B3]'
                              }`}
                            >
                              {formatVND(row.shareAmount)}
                            </td>
                            <td className="px-2.5 py-2 border-b border-r border-[#D9EFF1] text-right font-semibold text-[#0B8A93] tabular-nums whitespace-nowrap">
                              {formatPercent(row.effectivePercentage)}
                            </td>
                            <td
                              className={`px-2 py-2 border-b border-[#D9EFF1] text-center whitespace-nowrap ${
                                showActionsCol ? 'border-r' : ''
                              }`}
                            >
                              {canMutateRow ? (
                                <button
                                  type="button"
                                  onClick={() => handleTogglePayout(row)}
                                  disabled={isBusy}
                                  title={
                                    isPaid && row.paidAt
                                      ? `Đã chi trả lúc ${formatPaidAt(row.paidAt)}`
                                      : 'Bấm để đổi trạng thái chi'
                                  }
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap ${
                                    isPaid
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                      : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                  }`}
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                                  ) : isPaid ? (
                                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                  ) : (
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  <span>{isPaid ? 'Đã chi trả' : 'Chờ chi trả'}</span>
                                </button>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                    isPaid
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                  }`}
                                >
                                  {isPaid ? (
                                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                  ) : (
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                  )}
                                  <span>
                                    {isPaid ? 'Đã chi trả' : 'Chờ chi trả'}
                                    {isAllBuildingsMode && (row.totalBuildingsCount || 0) >= 2
                                      ? ` (${row.paidBuildingsCount || 0}/${row.totalBuildingsCount})`
                                      : ''}
                                  </span>
                                </span>
                              )}
                            </td>
                            {showActionsCol && (
                              <td className="px-2 py-2 border-b border-[#D9EFF1] text-center whitespace-nowrap">
                                <div className="inline-flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditShareholder(row)}
                                    aria-label={`Sửa góp vốn của ${row.fullName}`}
                                    title="Sửa"
                                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-[#D9EFF1] bg-white text-slate-600 hover:bg-[#E6F7F8] hover:text-[#0B8A93] transition-colors"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteShareholder(row)}
                                    aria-label={`Xóa cổ đông ${row.fullName}`}
                                    title="Xóa"
                                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 transition-colors"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#F4FAFB] font-bold text-[#0F292E]">
                        <td className="sticky left-0 z-[5] bg-[#F4FAFB] px-2.5 py-2 border-t border-r border-[#B2E5E8] whitespace-nowrap">
                          Tổng cộng
                        </td>
                        <td className="px-2.5 py-2 border-t border-r border-[#B2E5E8] text-right tabular-nums whitespace-nowrap">
                          {formatVND(totalContributed)}
                        </td>
                        <td
                          className={`px-2.5 py-2 border-t border-r border-[#B2E5E8] text-right tabular-nums whitespace-nowrap ${
                            totalDistributed < 0 ? 'text-rose-600' : 'text-[#0F292E]'
                          }`}
                        >
                          {formatVND(totalDistributed)}
                        </td>
                        <td className="px-2.5 py-2 border-t border-r border-[#B2E5E8] text-right text-[#0B8A93] tabular-nums whitespace-nowrap">
                          {formatPercent(totalPercent)}
                        </td>
                        <td
                          colSpan={showActionsCol ? 2 : 1}
                          className="px-2.5 py-2 border-t border-[#B2E5E8] text-center text-[11px] font-semibold text-slate-600 tabular-nums whitespace-nowrap"
                        >
                          Đã chi: {paidShareholderCount}/{profitRows.length}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              );
            })()}

            {savedTotalCapital > 0 && Math.abs(totalPercent - 100) > 0.01 && netProfit !== 0 && (
              <p className="text-xs text-slate-500 tabular-nums">
                Lưu ý: Phần chênh lệch chưa phân bổ ({formatVND(netProfit - totalDistributed)}) do
                tổng tỷ lệ góp vốn hiện tại là {formatPercent(totalPercent)} (khác 100%).
              </p>
            )}

            {/* Compact Effective Period & Contribution Batch Table */}
            {(() => {
              const periodEntries = (isAllBuildingsMode
                ? shareholderBuildings
                : activeBuilding
                  ? [activeBuilding]
                  : []
              ).flatMap((b) => {
                const effFrom = getBuildingEffectiveFromMonth(b);
                const shortB = b.name.replace('Zin Home — ', '');
                return (b.shareholders || []).map((sh) => {
                  const startM = getShareholderStartMonth(sh);
                  const endM = normalizeMonthKey(sh.endMonth) || '';
                  const isBefore = selectedMonth < startM || selectedMonth < effFrom;
                  const isEnded = Boolean(endM && selectedMonth > endM);
                  const statusLabel = isBefore
                    ? 'Chưa đến kỳ'
                    : isEnded
                      ? 'Đã kết thúc'
                      : 'Đang hiệu lực';
                  const statusClass = isBefore
                    ? 'bg-[#FEF3C7] border-[#F59E0B]/40 text-[#92400E]'
                    : isEnded
                      ? 'bg-slate-100 border-slate-200 text-slate-600'
                      : 'bg-[#E6F7F8] border-[#B2E5E8] text-[#0B8A93]';
                  return {
                    key: `${b.id}_${sh.id}`,
                    buildingName: shortB,
                    buildingEffFrom: effFrom,
                    fullName: sh.fullName,
                    startMonth: startM,
                    endMonth: endM,
                    note: sh.note || '',
                    statusLabel,
                    statusClass,
                  };
                });
              });
              if (periodEntries.length === 0) return null;
              return (
                <div className="pt-2 space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#0F292E] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                      <span>Thời gian hiệu lực & đợt góp vốn</span>
                    </h3>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      Kỳ đang xem: T{formatMonthLabel(selectedMonth)}
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-[#D9EFF1] bg-white min-w-0">
                    <table className="w-full text-[11px] sm:text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#F4FAFB] text-slate-600 font-bold">
                          <th className="text-left px-2.5 py-2 border-b border-r border-[#D9EFF1] whitespace-nowrap">
                            Cổ đông
                          </th>
                          <th className="text-center px-2 py-2 border-b border-r border-[#D9EFF1] whitespace-nowrap">
                            Từ kỳ
                          </th>
                          <th className="text-center px-2 py-2 border-b border-r border-[#D9EFF1] whitespace-nowrap">
                            Đến kỳ
                          </th>
                          <th className="text-left px-2.5 py-2 border-b border-r border-[#D9EFF1] whitespace-nowrap">
                            Ghi chú đợt góp
                          </th>
                          <th className="text-center px-2 py-2 border-b border-[#D9EFF1] whitespace-nowrap">
                            Trạng thái
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodEntries.map((pe) => (
                          <tr key={pe.key} className="hover:bg-[#F4FAFB]/60">
                            <td className="px-2.5 py-1.5 border-b border-r border-slate-100 font-semibold text-[#0F292E] whitespace-nowrap">
                              {pe.fullName}
                              {isAllBuildingsMode && (
                                <span className="ml-1 text-[10px] font-normal text-slate-500">
                                  ({pe.buildingName})
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-1.5 border-b border-r border-slate-100 text-center tabular-nums whitespace-nowrap">
                              T{formatMonthLabel(pe.startMonth)}
                            </td>
                            <td className="px-2 py-1.5 border-b border-r border-slate-100 text-center text-slate-500 tabular-nums whitespace-nowrap">
                              {pe.endMonth ? `T${formatMonthLabel(pe.endMonth)}` : '—'}
                            </td>
                            <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-slate-600 max-w-[180px] truncate">
                              {pe.note || '—'}
                            </td>
                            <td className="px-2 py-1.5 border-b border-slate-100 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${pe.statusClass}`}
                              >
                                {pe.statusLabel}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </section>
    </div>
  );
}
