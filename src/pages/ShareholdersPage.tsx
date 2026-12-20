import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Loader2,
  Lock,
  Percent,
  PieChart,
  Plus,
  Receipt,
  RotateCcw,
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
import { getBuildingMonthCashflowSummary } from '../lib/cashflowLedger';
import {
  ACCOUNT_ROLE_META,
  Building,
  BuildingShareholder,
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
  getEffectiveBuildingDistrict,
  getShareholderReportEntries,
  isSeoRestrictedAccount,
  isSuperAdminAccount,
  isTenantAccount,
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
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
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
    showToast,
  } = useStore();
  const { requestDelete, requestConfirm } = useConfirmDelete();

  const initialNav = useMemo(() => loadPersistedNavState(), []);
  const [lifecycleTab, setLifecycleTab] = useState<'active' | 'archived'>('active');
  const [inspectingArchivedBuilding, setInspectingArchivedBuilding] = useState<Building | null>(
    null
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(initialNav.shBuilding || '');
  const [selectedMonth, setSelectedMonth] = useState<string>(
    initialNav.shMonth || getCurrentMonthIso()
  );

  // Capital edit state (Super Admin only)
  const [capitalInput, setCapitalInput] = useState<string>('');
  const [savingCapital, setSavingCapital] = useState(false);

  // Add shareholder form state (Super Admin only)
  const [showAddForm, setShowAddForm] = useState(false);
  const [addUserId, setAddUserId] = useState('');
  const [addAmountInput, setAddAmountInput] = useState('');
  const [addNote, setAddNote] = useState('');
  const [savingShareholder, setSavingShareholder] = useState(false);
  const [showAccountPickerModal, setShowAccountPickerModal] = useState(false);
  const [accountPickerSearch, setAccountPickerSearch] = useState('');
  const [accountPickerRole, setAccountPickerRole] = useState<
    'all' | 'admin' | 'manager' | 'seo'
  >('all');
  const [accountPickerShowTenants, setAccountPickerShowTenants] = useState(false);

  // Inline edit shareholder state (Super Admin only)
  const [editingShareholderId, setEditingShareholderId] = useState<string | null>(null);
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editNote, setEditNote] = useState('');

  // Revenue breakdown toggle
  const [showRevenueDetails, setShowRevenueDetails] = useState(false);

  // Dynamic cashflow (Chi / Thu) draft state (default type: 'expense' / Chi; saves via button)
  const [cashflowDraft, setCashflowDraft] = useState<ShareholderCashflowEntry[]>([]);
  const [savingExpenses, setSavingExpenses] = useState(false);
  const [togglingPayoutId, setTogglingPayoutId] = useState<string | null>(null);

  // Multi-building portfolio state (Super Admin can switch target investor)
  const [portfolioUserId, setPortfolioUserId] = useState<string>('');
  const [portfolioExpandedOverride, setPortfolioExpandedOverride] = useState<boolean | null>(null);

  // Unlimited lifetime history bounds — starts from earliest recorded project/building date
  const todayIso = getTodayDateIso();
  const earliestProjectDateIso = useMemo(() => {
    let earliest = '';
    const consider = (raw?: string) => {
      if (!raw) return;
      const iso = /^\d{4}-\d{2}-\d{2}/.test(raw)
        ? raw.slice(0, 10)
        : /^\d{4}-\d{2}$/.test(raw)
          ? `${raw}-01`
          : '';
      if (!iso) return;
      if (!earliest || iso < earliest) earliest = iso;
    };
    shareholderBuildings.forEach((b) => consider(b.leaseStart));
    shareholderReports.forEach((r) => consider(r.monthKey));
    shareholderInvoices.forEach((inv) => consider(inv.monthKey));
    shareholderExpenses.forEach((e) => consider(getExpenseMonthKey(e)));
    const fallback = `${todayIso.slice(0, 7)}-01`;
    if (!earliest || earliest > todayIso) return fallback;
    return earliest;
  }, [shareholderBuildings, shareholderReports, shareholderInvoices, shareholderExpenses, todayIso]);
  const minDateIso = '2020-01-01';

  // Per-shareholder detail breakdown view (opened by clicking any shareholder name)
  const [detailShareholder, setDetailShareholder] = useState<{
    userId: string;
    fallbackName: string;
  } | null>(null);
  const [detailBuildingFilter, setDetailBuildingFilter] = useState<string>('all');
  const [detailStartDate, setDetailStartDate] = useState<string>(
    () =>
      getMonthRangeClamped(initialNav.shMonth || getCurrentMonthIso(), minDateIso, todayIso).start
  );
  const [detailEndDate, setDetailEndDate] = useState<string>(
    () => getMonthRangeClamped(initialNav.shMonth || getCurrentMonthIso(), minDateIso, todayIso).end
  );
  const [detailStartInput, setDetailStartInput] = useState<string>(detailStartDate);
  const [detailEndInput, setDetailEndInput] = useState<string>(detailEndDate);
  const [detailDateNotice, setDetailDateNotice] = useState<
    'none' | 'min_clamped' | 'max_clamped'
  >('none');

  const effectiveDetailStart = clampDateIso(detailStartDate, minDateIso, todayIso);
  const effectiveDetailEnd = clampDateIso(detailEndDate, effectiveDetailStart, todayIso);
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
      const safeStart = clampDateIso(nextStart, minDateIso, todayIso);
      const safeEnd = clampDateIso(nextEnd, safeStart, todayIso);
      setDetailStartDate(safeStart);
      setDetailEndDate(safeEnd);
      setDetailStartInput(safeStart);
      setDetailEndInput(safeEnd);
      setDetailDateNotice(notice);
    },
    [minDateIso, todayIso]
  );

  const handleDetailStartChange = (raw: string, inputEl?: HTMLInputElement | null) => {
    setDetailStartInput(raw);
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return;
    // Allow completing all 4 digits when manually typing a year (e.g. 2 -> 20 -> 202 -> 2025)
    if (Number(raw.slice(0, 4)) < 1000) return;
    const valid = parseValidIsoDate(raw);
    if (!valid) return;

    let clamped = valid;
    let notice: 'none' | 'min_clamped' | 'max_clamped' = 'none';
    if (valid < minDateIso) {
      clamped = minDateIso;
      notice = 'min_clamped';
    } else if (valid > todayIso) {
      clamped = todayIso;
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
    if (valid > todayIso) {
      commitDetailDateRange(todayIso, todayIso, 'max_clamped');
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
    } else if (valid > todayIso) {
      clamped = todayIso;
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
    if (valid > todayIso) {
      commitDetailDateRange(effectiveDetailStart, todayIso, 'max_clamped');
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
      const latestToday = getTodayDateIso();
      const latestMin = '2020-01-01';
      const initialRange = getMonthRangeClamped(selectedMonth, latestMin, latestToday);
      setDetailStartDate(initialRange.start);
      setDetailEndDate(initialRange.end);
      setDetailStartInput(initialRange.start);
      setDetailEndInput(initialRange.end);
      setDetailDateNotice(initialRange.wasMaxClamped ? 'max_clamped' : 'none');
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

  // Keep selectedBuildingId strictly inside permitted shareholderBuildings
  const activeBuilding = useMemo(() => {
    if (shareholderBuildings.length === 0) return null;
    const found = shareholderBuildings.find((b) => b.id === selectedBuildingId);
    return found || shareholderBuildings[0];
  }, [shareholderBuildings, selectedBuildingId]);

  useEffect(() => {
    if (!activeBuilding) return;
    if (selectedBuildingId !== activeBuilding.id) {
      setSelectedBuildingId(activeBuilding.id);
    }
    updatePersistedNavState({ shBuilding: activeBuilding.id }, { syncUrl: true });
  }, [activeBuilding, selectedBuildingId]);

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

  const savedTotalCapital = Math.max(0, Number(activeBuilding?.totalCapital) || 0);
  const draftTotalCapital = parseGroupedNumber(capitalInput);
  const isCapitalDirty = isSuperAdmin && draftTotalCapital !== savedTotalCapital;

  const shareholders = useMemo<BuildingShareholder[]>(
    () => activeBuilding?.shareholders || [],
    [activeBuilding]
  );

  const totalContributed = useMemo(
    () => shareholders.reduce((sum, s) => sum + Math.max(0, Number(s.contributedAmount) || 0), 0),
    [shareholders]
  );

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
    if (!isSuperAdmin) return [];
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
  }, [isSuperAdmin, accounts, existingShareholderUserIds]);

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

  // Monthly collected revenue strictly scoped to activeBuilding
  const revenueSummary = useMemo<BuildingRevenueSummary>(() => {
    if (!activeBuilding) {
      return { totalRevenue: 0, paidCount: 0, totalRooms: 0, paidItems: [] };
    }
    return computeBuildingMonthlyRevenue(
      activeBuilding,
      shareholderRooms,
      shareholderInvoices,
      selectedMonth
    );
  }, [activeBuilding, shareholderRooms, shareholderInvoices, selectedMonth]);

  const activeCashflowEntries = isSuperAdmin ? cashflowDraft : savedEntries;
  const activeCashflowSummary = useMemo(
    () => sumShareholderCashflowEntries(activeCashflowEntries),
    [activeCashflowEntries]
  );
  const totalManualIncome = activeCashflowSummary.totalIncome;
  const totalManualExpense = activeCashflowSummary.totalExpense;
  const ledgerCashflowForActiveMonth = useMemo(
    () =>
      activeBuilding
        ? getBuildingMonthCashflowSummary(
            shareholderExpenses,
            activeBuilding,
            shareholderInvoices,
            selectedMonth,
            shareholderRooms
          )
        : null,
    [activeBuilding, shareholderExpenses, shareholderInvoices, selectedMonth, shareholderRooms]
  );

  const effectiveMonthRevenue = Math.max(
    0,
    revenueSummary.totalRevenue +
      totalManualIncome +
      (ledgerCashflowForActiveMonth?.extraIncomeForShareholders || 0)
  );

  const ledgerMaintenanceForMonth = useMemo(
    () =>
      activeBuilding
        ? getBuildingLedgerMaintenanceTotal(shareholderExpenses, activeBuilding.id, selectedMonth)
        : 0,
    [activeBuilding, shareholderExpenses, selectedMonth]
  );
  const autoLinkedBreakdown = useMemo(() => {
    if (!ledgerCashflowForActiveMonth) {
      return { total: 0, rent: 0, maintenance: 0, other: 0 };
    }
    let total = 0;
    let rent = 0;
    let maintenance = 0;
    let other = 0;
    (Object.keys(ledgerCashflowForActiveMonth.expenseByShareholderKey) as ShareholderExpenseKey[]).forEach(
      (key) => {
        const ledgerVal = ledgerCashflowForActiveMonth.expenseByShareholderKey[key] || 0;
        const manualVal = Math.max(0, Number(activeCashflowSummary.expenseByCategory[key]) || 0);
        const diff = Math.max(0, ledgerVal - manualVal);
        total += diff;
        if (key === 'rent') rent += diff;
        else if (key === 'maintenance') maintenance += diff;
        else other += diff;
      }
    );
    return { total, rent, maintenance, other };
  }, [activeCashflowSummary.expenseByCategory, ledgerCashflowForActiveMonth]);
  const autoLinkedMaintenanceExtra = autoLinkedBreakdown.total;

  const totalExpenses = useMemo(
    () => totalManualExpense + autoLinkedBreakdown.total,
    [totalManualExpense, autoLinkedBreakdown.total]
  );
  const nonZeroEntryCount = useMemo(
    () =>
      activeCashflowEntries.filter(
        (entry) => entry.amount > 0 || Boolean((entry.note || '').trim())
      ).length,
    [activeCashflowEntries]
  );

  const isExpensesDirty = useMemo(() => {
    if (!isSuperAdmin) return false;
    const serialize = (list: ShareholderCashflowEntry[]) =>
      list
        .filter((e) => e.amount > 0 || Boolean((e.note || '').trim()))
        .map((e) => `${e.type}|${e.category}|${Math.max(0, Math.round(e.amount))}|${(e.note || '').trim()}`);
    const draftNorm = serialize(cashflowDraft);
    const savedNorm = serialize(savedEntries);
    if (draftNorm.length !== savedNorm.length) return true;
    return draftNorm.some((item, idx) => item !== savedNorm[idx]);
  }, [isSuperAdmin, cashflowDraft, savedEntries]);

  const netProfit = effectiveMonthRevenue - totalExpenses;
  const isLoss = netProfit < 0;

  // Cumulative (lifetime) profit across all recorded periods for activeBuilding — never resets per month
  const cumulativeStats = useMemo(() => {
    if (!activeBuilding) {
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

    const bId = activeBuilding.id;
    const bRooms = shareholderRooms.filter((r) => r.buildingId === bId);
    const bInvoices = shareholderInvoices.filter((inv) => inv.buildingId === bId);
    const bReports = shareholderReports.filter((r) => r.buildingId === bId);
    const bExpenses = shareholderExpenses.filter(
      (e) => e.buildingId === bId
    );

    const currentMonthKey = getCurrentMonthIso();
    const leaseEndMonth =
      activeBuilding.leaseEnd && /^\d{4}-\d{2}/.test(activeBuilding.leaseEnd)
        ? activeBuilding.leaseEnd.slice(0, 7)
        : '';
    const isLeaseEnded = Boolean(leaseEndMonth && leaseEndMonth < currentMonthKey);

    const monthKeySet = new Set<string>();
    for (const r of bReports) {
      if (/^\d{4}-\d{2}$/.test(r.monthKey)) monthKeySet.add(r.monthKey);
    }
    for (const inv of bInvoices) {
      if (/^\d{4}-\d{2}$/.test(inv.monthKey)) monthKeySet.add(inv.monthKey);
    }
    for (const exp of bExpenses) {
      const mKey = getExpenseMonthKey(exp);
      if (/^\d{4}-\d{2}$/.test(mKey)) monthKeySet.add(mKey);
    }
    if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
      monthKeySet.add(selectedMonth);
    }
    if (!isLeaseEnded) {
      monthKeySet.add(currentMonthKey);
    }

    const reportByMonth = new Map(bReports.map((r) => [r.monthKey, r]));
    const sortedMonths = Array.from(monthKeySet).sort();

    let totalRevenue = 0;
    let totalExp = 0;
    let periodCount = 0;
    let firstMonthKey = '';
    let lastMonthKey = '';

    for (const mKey of sortedMonths) {
      const isSelected = mKey === selectedMonth;
      const rep = reportByMonth.get(mKey);
      const baseRevenue = isSelected
        ? revenueSummary.totalRevenue
        : computeBuildingMonthlyRevenue(activeBuilding, bRooms, bInvoices, mKey).totalRevenue;

      let mRevenue = baseRevenue;
      let mExpenses = 0;
      if (isSelected) {
        mRevenue = effectiveMonthRevenue;
        mExpenses = totalExpenses;
      } else {
        const repEntries = getShareholderReportEntries(rep);
        const repSum = sumShareholderCashflowEntries(repEntries);
        const monthLedger = getBuildingMonthCashflowSummary(
          shareholderExpenses,
          activeBuilding,
          bInvoices,
          mKey,
          bRooms
        );
        let extraLedgerExp = 0;
        (Object.keys(monthLedger.expenseByShareholderKey) as ShareholderExpenseKey[]).forEach(
          (key) => {
            const ledgerVal = monthLedger.expenseByShareholderKey[key] || 0;
            const repVal = Math.max(0, Number(repSum.expenseByCategory[key]) || 0);
            extraLedgerExp += Math.max(0, ledgerVal - repVal);
          }
        );
        mRevenue = Math.max(
          0,
          baseRevenue + repSum.totalIncome + monthLedger.extraIncomeForShareholders
        );
        mExpenses = repSum.totalExpense + extraLedgerExp;
      }

      if (mRevenue > 0 || mExpenses > 0 || Boolean(rep)) {
        periodCount += 1;
        if (!firstMonthKey) firstMonthKey = mKey;
        lastMonthKey = mKey;
      }
      totalRevenue += mRevenue;
      totalExp += mExpenses;
    }

    const totalProfit = totalRevenue - totalExp;
    const roiPercent = savedTotalCapital > 0 ? (totalProfit / savedTotalCapital) * 100 : null;

    return {
      totalRevenue,
      totalExpenses: totalExp,
      totalProfit,
      periodCount,
      firstMonthKey,
      lastMonthKey,
      isLeaseEnded,
      leaseEndMonth,
      roiPercent,
    };
  }, [
    activeBuilding,
    shareholderRooms,
    shareholderInvoices,
    shareholderReports,
    shareholderExpenses,
    selectedMonth,
    revenueSummary.totalRevenue,
    effectiveMonthRevenue,
    totalExpenses,
    savedTotalCapital,
  ]);
  const isCumulativeLoss = cumulativeStats.totalProfit < 0;

  const profitRows = useMemo(() => {
    const payouts = savedReport?.payouts || {};
    return shareholdersWithPct.map((s) => {
      const shareAmount = Math.round(netProfit * (s.effectivePercentage / 100));
      const payout = payouts[s.id] || payouts[s.userId];
      const status = payout?.status === 'paid' ? 'paid' : 'unpaid';
      return {
        ...s,
        shareAmount,
        status: status as 'paid' | 'unpaid',
        paidAt: payout?.paidAt || '',
      };
    });
  }, [shareholdersWithPct, netProfit, savedReport]);

  const totalDistributed = useMemo(
    () => profitRows.reduce((sum, r) => sum + r.shareAmount, 0),
    [profitRows]
  );
  const paidShareholderCount = useMemo(
    () => profitRows.filter((r) => r.status === 'paid').length,
    [profitRows]
  );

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
        if (!sh.userId || seenInBuilding.has(sh.userId)) continue;
        seenInBuilding.add(sh.userId);
        const existing = map.get(sh.userId);
        if (existing) {
          existing.buildingCount += 1;
        } else {
          const acc = accountById.get(sh.userId);
          map.set(sh.userId, {
            userId: sh.userId,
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
  }, [isSuperAdmin, shareholderBuildings, accountById]);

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
        if (!sh.userId || seen.has(sh.userId)) continue;
        seen.add(sh.userId);
        counts.set(sh.userId, (counts.get(sh.userId) || 0) + 1);
      }
    }
    return counts;
  }, [shareholderBuildings]);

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

      for (const b of shareholderBuildings) {
        const sh = (b.shareholders || []).find((s) => s.userId === targetUserId);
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

        for (const mKey of effectiveMonths) {
          const isActiveMonthDraft = isCurrentlyActive && mKey === selectedMonth;
          const report = shareholderReports.find(
            (r) => r.buildingId === b.id && r.monthKey === mKey
          );
          const baseRevenue = isActiveMonthDraft
            ? revenueSummary.totalRevenue
            : computeBuildingMonthlyRevenue(b, bRooms, bInvoices, mKey).totalRevenue;
          const repEntries = getShareholderReportEntries(report);
          const repSum = sumShareholderCashflowEntries(repEntries);
          const monthLedger = getBuildingMonthCashflowSummary(
            shareholderExpenses,
            b,
            bInvoices,
            mKey,
            bRooms
          );
          let extraLedgerExp = 0;
          (Object.keys(monthLedger.expenseByShareholderKey) as ShareholderExpenseKey[]).forEach(
            (key) => {
              const ledgerVal = monthLedger.expenseByShareholderKey[key] || 0;
              const repVal = Math.max(0, Number(repSum.expenseByCategory[key]) || 0);
              extraLedgerExp += Math.max(0, ledgerVal - repVal);
            }
          );
          const mRevenue =
            isActiveMonthDraft && isSuperAdmin
              ? effectiveMonthRevenue
              : Math.max(
                  0,
                  baseRevenue + repSum.totalIncome + monthLedger.extraIncomeForShareholders
                );
          const mExpenses =
            isActiveMonthDraft && isSuperAdmin
              ? totalExpenses
              : repSum.totalExpense + extraLedgerExp;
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
      shareholderReports,
      selectedMonth,
      activeBuilding?.id,
      revenueSummary.totalRevenue,
      shareholderRooms,
      shareholderInvoices,
      shareholderExpenses,
      isSuperAdmin,
      effectiveMonthRevenue,
      totalExpenses,
      isExpensesDirty,
      portfolioInvestors,
      accountById,
      activeAccount.id,
      activeAccount.fullName,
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
    if (!isSuperAdmin || !activeBuilding) return;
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
    const targetCapital = isCapitalDirty ? draftTotalCapital : savedTotalCapital;
    const nextItem: BuildingShareholder = {
      id: createSafeId('sh'),
      userId: picked.id,
      fullName: picked.fullName || picked.username,
      username: picked.username,
      contributedAmount: amount,
      percentage: calculateShareholderPercentage(amount, targetCapital),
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
      setAddNote('');
      setShowAddForm(false);
      setShowAccountPickerModal(false);
      setAccountPickerSearch('');
    }
  };

  const handleStartEditShareholder = (sh: BuildingShareholder) => {
    setEditingShareholderId(sh.id);
    setEditAmountInput(formatGroupedNumber(sh.contributedAmount));
    setEditNote(sh.note || '');
  };

  const handleSaveEditShareholder = async (sh: BuildingShareholder) => {
    if (!isSuperAdmin || !activeBuilding) return;
    const amount = parseGroupedNumber(editAmountInput);
    if (amount <= 0) {
      showToast('Số tiền góp vốn phải lớn hơn 0.');
      return;
    }
    const nextList = shareholders.map((item) =>
      item.id === sh.id
        ? {
            ...item,
            contributedAmount: amount,
            percentage: calculateShareholderPercentage(amount, savedTotalCapital),
            note: editNote.trim() || undefined,
          }
        : item
    );
    setSavingShareholder(true);
    const ok = await saveBuildingShareholders(activeBuilding.id, savedTotalCapital, nextList);
    setSavingShareholder(false);
    if (ok) {
      setEditingShareholderId(null);
    }
  };

  const handleDeleteShareholder = (sh: BuildingShareholder) => {
    if (!isSuperAdmin || !activeBuilding) return;
    const shortBuilding = activeBuilding.name.replace('Zin Home — ', '');
    requestDelete({
      title: 'Xóa cổ đông khỏi tòa nhà',
      subtitle: `${shortBuilding} · Góp ${formatVND(sh.contributedAmount)}`,
      description: (
        <span>
          Tài khoản <strong>{sh.fullName}</strong> sẽ bị gỡ khỏi danh sách cổ đông của tòa nhà{' '}
          <strong>{shortBuilding}</strong> và không còn quyền xem dữ liệu cổ đông/lợi nhuận của tòa
          nhà này.
        </span>
      ),
      confirmText: sh.fullName.trim(),
      onConfirm: async () => {
        const nextList = shareholders.filter((item) => item.id !== sh.id);
        await saveBuildingShareholders(activeBuilding.id, savedTotalCapital, nextList);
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
    if (!isSuperAdmin || !resolvedBuilding) return;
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

  if (lifecycleTab === 'archived' || (!activeBuilding && shareholderArchivedBuildings.length > 0)) {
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
                ? s?.shareholders?.find((sh) => sh.userId === activeAccount.id)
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

  if (!activeBuilding) {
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

  const shortBuildingName = activeBuilding.name.replace('Zin Home — ', '');
  const buildingDistrict = getEffectiveBuildingDistrict(activeBuilding);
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
        effectiveDetailEnd !== todayIso);

    const detailLinkedAccount = isSuperAdmin ? accountById.get(detailSummary.userId) : undefined;
    const detailIsSuper = detailLinkedAccount ? isSuperAdminAccount(detailLinkedAccount) : false;

    const allDetailItems = detailSummary.items;
    const effectiveDetailBuildingFilter =
      detailBuildingFilter !== 'all' &&
      allDetailItems.some((it) => it.building.id === detailBuildingFilter)
        ? detailBuildingFilter
        : 'all';
    const scopedDetailItems =
      effectiveDetailBuildingFilter === 'all'
        ? allDetailItems
        : allDetailItems.filter((it) => it.building.id === effectiveDetailBuildingFilter);

    // All-buildings totals (never affected by building scope filter — used in KPI #4)
    const allCapital = detailSummary.totalCapitalContributed;
    const allShareProfit = detailSummary.totalShareProfit;
    const isAllTotalLoss = allShareProfit < 0;
    const allRoiPercent = allCapital > 0 ? (allShareProfit / allCapital) * 100 : null;

    // Scoped totals (affected by building scope filter — used in KPI #1–#3, list & TỔNG row)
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

    const thisMonthStart = clampDateIso(`${todayIso.slice(0, 7)}-01`, minDateIso, todayIso);
    const prevMonthRange = getMonthRangeClamped(
      shiftMonthKey(currentMonthIso, -1),
      minDateIso,
      todayIso
    );
    const threeMonthsStart = clampDateIso(
      `${shiftMonthKey(currentMonthIso, -2)}-01`,
      minDateIso,
      todayIso
    );
    const oneYearStart = clampDateIso(shiftDateIso(todayIso, -365), minDateIso, todayIso);
    const rangePresets = [
      { key: 'this_month', label: 'Tháng này', start: thisMonthStart, end: todayIso },
      { key: 'prev_month', label: 'Tháng trước', start: prevMonthRange.start, end: prevMonthRange.end },
      { key: '3_months', label: '3 tháng', start: threeMonthsStart, end: todayIso },
      { key: '1_year', label: '1 năm', start: oneYearStart, end: todayIso },
      { key: 'all_time', label: 'Tất cả', start: earliestProjectDateIso, end: todayIso },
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
                <span>Super Admin</span>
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
                        ? 'Super Admin'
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
                    max={todayIso}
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
                    max={todayIso}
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
                  <span>Chỉ hỗ trợ xem lịch sử đến ngày hôm nay ({formatDateVn(todayIso)})</span>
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

          {/* 4. Tổng lợi nhuận tất cả các căn (không bị ảnh hưởng bởi bộ lọc căn lẻ) */}
          <div
            className={`zin-card p-3 sm:p-4 flex flex-col justify-between gap-2 min-w-0 ${
              isAllTotalLoss ? 'border-rose-200 bg-rose-50/45' : 'border-[#0FA9B3]/50 bg-[#E6F7F8]/55'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-snug">
                Tổng lợi nhuận tất cả các căn
              </span>
              <span
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isAllTotalLoss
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
                  isAllTotalLoss
                    ? 'text-rose-600'
                    : allShareProfit > 0
                      ? 'text-[#0B8A93]'
                      : 'text-[#0F292E]'
                }`}
              >
                {allShareProfit > 0 ? `+${formatVND(allShareProfit)}` : formatVND(allShareProfit)}
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold tabular-nums ${
                    isAllTotalLoss
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-white border border-[#B2E5E8] text-[#0B8A93]'
                  }`}
                >
                  {allCapital > 0 ? formatSignedPercent(allRoiPercent) : '—'}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-600 truncate tabular-nums">
                  {allDetailItems.length} căn · / vốn cá nhân
                </span>
              </div>
            </div>
          </div>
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

          {isSuperAdmin ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-semibold">
              <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Toàn quyền Super Admin</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6F7F8] border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold">
              <Eye className="w-3.5 h-3.5" />
              <span>Chế độ xem cổ đông (Chỉ xem)</span>
            </span>
          )}
        </div>
      </header>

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
              value={activeBuilding.id}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-[#F4FAFB]/70 text-sm font-semibold text-[#0F292E] focus:outline-none focus:ring-2 focus:ring-[#0FA9B3] focus:bg-white"
            >
              {shareholderBuildings.map((b) => {
                const dist = getEffectiveBuildingDistrict(b);
                const count = b.shareholders?.length || 0;
                return (
                  <option key={b.id} value={b.id}>
                    {dist ? `[${dist}] ` : ''}
                    {b.name.replace('Zin Home — ', '')} ({count} cổ đông)
                  </option>
                );
              })}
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
              {selectedMonth !== currentMonthIso && (
                <button
                  type="button"
                  onClick={() => handleChangeMonth(currentMonthIso)}
                  className="text-[11px] font-semibold text-[#0B8A93] hover:underline"
                >
                  Về tháng này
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

        {/* Active Building Metadata Strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 border-t border-slate-100 text-xs text-slate-600">
          <span className="font-bold text-[#0F292E]">{shortBuildingName}</span>
          {buildingDistrict && (
            <span className="px-2 py-0.5 rounded-lg bg-[#E6F7F8] text-[#0B8A93] font-semibold">
              {buildingDistrict}
            </span>
          )}
          {activeBuilding.address && (
            <span className="text-slate-500 truncate max-w-full sm:max-w-md">
              {activeBuilding.address}
            </span>
          )}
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
              {shareholders.length} cổ đông · Đã góp{' '}
              <span className="font-semibold text-[#0B8A93]">{formatPercent(totalPercent)}</span>
            </p>
          </div>
        </div>

        {/* 2. Tổng lợi nhuận tháng */}
        <div className="zin-card p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 leading-snug">
              Tổng lợi nhuận tháng
            </span>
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
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
              <span
                className={`font-semibold ${
                  isLoss ? 'text-rose-600' : netProfit > 0 ? 'text-[#0B8A93]' : 'text-slate-600'
                }`}
              >
                {isLoss ? 'Lỗ' : 'Lãi'} T{formatMonthLabel(selectedMonth)}
              </span>
              {autoLinkedBreakdown.total > 0 && (
                <span className="text-slate-400">
                  ·{' '}
                  {autoLinkedBreakdown.rent > 0 && autoLinkedBreakdown.maintenance > 0
                    ? 'gồm thuê HĐ & bảo trì'
                    : autoLinkedBreakdown.rent > 0
                      ? 'gồm thuê nhà HĐ'
                      : 'gồm bảo trì'}
                </span>
              )}
              {isExpensesDirty && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[10px]">
                  Chưa lưu
                </span>
              )}
            </p>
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

      {/* SECTION 1: Unified Capital, Shareholders & Monthly Profit Sharing */}
      <section className="zin-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F292E]">
              1. Cổ đông & Chia lợi nhuận tháng {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Vốn góp, tỷ lệ sở hữu và lãi/lỗ được chia (Lợi nhuận cuối cùng × % góp vốn) · Bấm vào
              tên cổ đông để xem thống kê từng căn nhà
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto shrink-0">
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
                  Đã chuyển khoản: {paidShareholderCount}/{profitRows.length} cổ đông
                </span>
              </span>
            )}
            {isSuperAdmin && (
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
                Tổng vốn đầu tư lấy nhà (VNĐ)
              </label>
              {isSuperAdmin ? (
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
                <p className="text-lg sm:text-xl font-bold text-[#0F292E] tabular-nums">
                  {formatVND(savedTotalCapital)}
                </p>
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

        {/* Add Shareholder Inline Form (Super Admin only) */}
        {isSuperAdmin && showAddForm && (
          <form
            onSubmit={(e) => void handleAddShareholder(e)}
            className="rounded-2xl border-2 border-[#0FA9B3]/35 bg-white p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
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
              <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5">
                Tất cả tài khoản trong hệ thống đều đã có trong danh sách cổ đông của tòa nhà này.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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

                  <div className="space-y-1 min-w-0">
                    <label
                      htmlFor="sh-add-note"
                      className="text-xs font-semibold text-slate-600 block"
                    >
                      Ghi chú (tùy chọn)
                    </label>
                    <input
                      id="sh-add-note"
                      type="text"
                      value={addNote}
                      onChange={(e) => setAddNote(e.target.value)}
                      placeholder="VD: Góp đợt 1..."
                      maxLength={200}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D9EFF1] bg-white text-sm text-[#0F292E] focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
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
        {isSuperAdmin && showAccountPickerModal && (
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

        {isExpensesDirty && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              Đang tạm tính theo chi phí vừa chỉnh sửa ở mục bên dưới. Hãy bấm{' '}
              <strong>Lưu chi phí tháng</strong> để chốt số liệu lên Cloud.
            </span>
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
            {/* Mobile 2-Column Compact Shareholder Cards (all fields preserved) */}
            <div className="md:hidden grid grid-cols-2 gap-2.5 min-w-0">
              {profitRows.map((row) => {
                const linkedAccount = accountById.get(row.userId);
                const isMe = row.userId === activeAccount.id;
                const isEditing = isSuperAdmin && editingShareholderId === row.id;
                const linkedIsSuper = linkedAccount ? isSuperAdminAccount(linkedAccount) : false;
                const isPaid = row.status === 'paid';
                const isBusy = togglingPayoutId === `${activeBuilding.id}:${row.id}`;

                return (
                  <div
                    key={row.id}
                    className={`min-w-0 rounded-2xl border p-2.5 flex flex-col justify-between gap-2 transition-colors overflow-hidden ${
                      isEditing ? 'col-span-2' : ''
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
                            <p className="text-xs text-slate-500">@{row.username}</p>
                          </div>
                        </div>
                        <div className="space-y-2">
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
                          {savedTotalCapital > 0 && parseGroupedNumber(editAmountInput) > 0 && (
                            <p className="text-[11px] text-[#0B8A93] font-medium tabular-nums">
                              Tỷ lệ dự kiến:{' '}
                              {formatPercent(
                                calculateShareholderPercentage(
                                  parseGroupedNumber(editAmountInput),
                                  savedTotalCapital
                                )
                              )}
                            </p>
                          )}
                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            placeholder="Ghi chú (tùy chọn)"
                            maxLength={200}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingShareholderId(null)}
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
                              onClick={() => handleOpenShareholderDetail(row.userId, row.fullName)}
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
                                title={`Xem thống kê từng căn nhà (${visibleBuildingCountByUserId.get(row.userId) || 1} căn)`}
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
                                {isSuperAdmin && linkedAccount && (
                                  <span className="px-1 py-0 rounded bg-slate-100 text-slate-600 text-[9px] font-semibold truncate max-w-full">
                                    {linkedIsSuper
                                      ? 'Super Admin'
                                      : ACCOUNT_ROLE_META[linkedAccount.role]?.shortLabel ||
                                        linkedAccount.role}
                                  </span>
                                )}
                                {isSuperAdmin && !linkedAccount && (
                                  <span className="px-1 py-0 rounded bg-rose-50 text-rose-700 text-[9px] font-semibold">
                                    TK đã xóa
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* @username / note */}
                          <p
                            title={`${row.username ? `@${row.username}` : 'Cổ đông góp vốn'}${row.note ? ` · ${row.note}` : ''}`}
                            className="text-[10px] text-slate-500 truncate"
                          >
                            {isSuperAdmin && row.username
                              ? `@${row.username}`
                              : 'Cổ đông góp vốn'}
                            {(visibleBuildingCountByUserId.get(row.userId) || 0) >= 2
                              ? ` · ${visibleBuildingCountByUserId.get(row.userId)} căn`
                              : ''}
                            {row.note ? ` · ${row.note}` : ''}
                          </p>

                          {/* Profit / Loss this month */}
                          <div
                            className={`rounded-lg px-2 py-1 flex items-center justify-between gap-1 text-[10px] tabular-nums min-w-0 ${
                              row.shareAmount < 0
                                ? 'bg-rose-50 border border-rose-200/80'
                                : 'bg-[#E6F7F8]/65 border border-[#B2E5E8]/80'
                            }`}
                          >
                            <span className="text-slate-600 shrink-0">
                              {row.shareAmount < 0 ? 'Lỗ' : 'Lãi'}
                            </span>
                            <span
                              className={`text-[11px] font-bold truncate ${
                                row.shareAmount < 0 ? 'text-rose-600' : 'text-[#0B8A93]'
                              }`}
                            >
                              {formatVND(row.shareAmount)}
                            </span>
                          </div>

                          {/* Contributed Amount & Equity % */}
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

                        {/* Footer: Status badge + Edit/Delete buttons */}
                        <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-1 min-w-0">
                          <div className="min-w-0">
                            {isSuperAdmin ? (
                              <button
                                type="button"
                                onClick={() => handleTogglePayout(row)}
                                disabled={isBusy}
                                title={isPaid && row.paidAt ? `Đã chi lúc ${formatPaidAt(row.paidAt)}` : undefined}
                                className={`min-h-[28px] px-1.5 py-0.5 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap ${
                                  isPaid
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                }`}
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                ) : isPaid ? (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                <span>{isPaid ? 'Đã chi' : 'Chưa chi'}</span>
                              </button>
                            ) : (
                              <span
                                className={`px-1.5 py-0.5 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                  isPaid
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-amber-50 border-amber-200 text-amber-800'
                                }`}
                              >
                                {isPaid ? (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                <span>{isPaid ? 'Đã chi' : 'Chưa chi'}</span>
                              </span>
                            )}
                          </div>

                          {isSuperAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditShareholder(row)}
                                aria-label={`Sửa góp vốn của ${row.fullName}`}
                                title="Sửa"
                                className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#D9EFF1] text-slate-600 hover:bg-[#E6F7F8] hover:text-[#0B8A93] transition-colors"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteShareholder(row)}
                                aria-label={`Xóa cổ đông ${row.fullName}`}
                                title="Xóa"
                                className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {/* Mobile Total Summary Card (full width across 2 columns) */}
              <div className="col-span-2 rounded-2xl border border-[#B2E5E8] bg-[#F4FAFB] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs min-w-0">
                <div className="min-w-0">
                  <p className="font-bold text-[#0F292E]">Tổng cộng</p>
                  <p className="text-slate-600 tabular-nums truncate">
                    {formatVND(totalContributed)} ·{' '}
                    <strong className="text-[#0B8A93]">{formatPercent(totalPercent)}</strong>
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
                    Đã chuyển khoản: {paidShareholderCount}/{profitRows.length} cổ đông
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

            {/* Desktop Unified Table */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-[#D9EFF1]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F4FAFB] border-b border-[#D9EFF1] text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Họ tên / Tài khoản</th>
                    <th className="px-4 py-3 text-right">Số tiền góp</th>
                    <th className="px-4 py-3 text-right">Tỷ lệ (%)</th>
                    <th className="px-4 py-3 text-right">
                      {isLoss
                        ? `Lỗ T${formatMonthLabel(selectedMonth)}`
                        : `Lợi nhuận T${formatMonthLabel(selectedMonth)}`}
                    </th>
                    <th className="px-4 py-3 text-right">Trạng thái chi trả</th>
                    {isSuperAdmin && <th className="px-3 py-3 text-right">Thao tác</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {profitRows.map((row) => {
                    const linkedAccount = accountById.get(row.userId);
                    const isMe = row.userId === activeAccount.id;
                    const isEditing = isSuperAdmin && editingShareholderId === row.id;
                    const linkedIsSuper = linkedAccount ? isSuperAdminAccount(linkedAccount) : false;
                    const isPaid = row.status === 'paid';
                    const isBusy = togglingPayoutId === `${activeBuilding.id}:${row.id}`;

                    if (isEditing) {
                      return (
                        <tr key={row.id} className="bg-[#E6F7F8]/40">
                          <td colSpan={isSuperAdmin ? 6 : 5} className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="flex items-center gap-2 min-w-[180px]">
                                <span className="w-8 h-8 rounded-xl bg-[#0FA9B3] text-white text-xs font-bold flex items-center justify-center shrink-0">
                                  {getInitials(row.fullName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[#0F292E] truncate">
                                    {row.fullName}
                                  </p>
                                  <p className="text-xs text-slate-500">@{row.username}</p>
                                </div>
                              </div>
                              <div className="relative w-48">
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
                                  className="w-full min-h-[38px] pl-3 pr-11 py-1.5 rounded-xl border border-[#0FA9B3] bg-white text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                                  VNĐ
                                </span>
                              </div>
                              <input
                                type="text"
                                value={editNote}
                                onChange={(e) => setEditNote(e.target.value)}
                                placeholder="Ghi chú (tùy chọn)"
                                maxLength={200}
                                className="flex-1 min-w-[160px] min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                              />
                              <div className="flex items-center gap-1.5 ml-auto">
                                <button
                                  type="button"
                                  onClick={() => setEditingShareholderId(null)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs font-semibold text-slate-600 hover:bg-[#F4FAFB]"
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
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={row.id} className={isMe ? 'bg-[#E6F7F8]/35' : 'bg-white'}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleOpenShareholderDetail(row.userId, row.fullName)}
                              aria-label={`Xem thống kê từng căn nhà của ${row.fullName}`}
                              className={`w-8 h-8 rounded-xl text-xs font-bold flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
                                isMe
                                  ? 'bg-[#0FA9B3] text-white'
                                  : 'bg-[#E6F7F8] text-[#0B8A93] border border-[#B2E5E8] hover:bg-[#D4F1F3]'
                              }`}
                            >
                              {getInitials(row.fullName)}
                            </button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenShareholderDetail(row.userId, row.fullName)
                                  }
                                  title={`Xem thống kê từng căn nhà (${visibleBuildingCountByUserId.get(row.userId) || 1} căn)`}
                                  className="font-bold text-[#0F292E] hover:text-[#0B8A93] underline decoration-[#0FA9B3]/50 underline-offset-2 hover:decoration-[#0FA9B3] inline-flex items-center gap-0.5 text-left transition-colors"
                                >
                                  <span>{row.fullName}</span>
                                  <ChevronRight className="w-3.5 h-3.5 text-[#0FA9B3] shrink-0" />
                                </button>
                                {isMe && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-[#0FA9B3] text-white text-[10px] font-semibold">
                                    Bạn
                                  </span>
                                )}
                                {isSuperAdmin && linkedAccount && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                    {linkedIsSuper
                                      ? 'Super Admin'
                                      : ACCOUNT_ROLE_META[linkedAccount.role]?.shortLabel ||
                                        linkedAccount.role}
                                  </span>
                                )}
                                {isSuperAdmin && !linkedAccount && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-semibold">
                                    TK đã xóa
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500">
                                {isSuperAdmin && row.username
                                  ? `@${row.username}`
                                  : 'Cổ đông góp vốn'}
                                {(visibleBuildingCountByUserId.get(row.userId) || 0) >= 2
                                  ? ` · ${visibleBuildingCountByUserId.get(row.userId)} căn`
                                  : ''}
                                {row.note ? ` · ${row.note}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          {formatVND(row.contributedAmount)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#0B8A93] tabular-nums whitespace-nowrap">
                          {formatPercent(row.effectivePercentage)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              row.shareAmount < 0 ? 'text-rose-600' : 'text-[#0FA9B3]'
                            }`}
                          >
                            {formatVND(row.shareAmount)}
                          </span>
                          {row.shareAmount < 0 && (
                            <p className="text-[11px] font-medium text-rose-600">
                              Lỗ theo tỷ lệ
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex flex-col items-end gap-0.5">
                            {isSuperAdmin ? (
                              <button
                                type="button"
                                onClick={() => handleTogglePayout(row)}
                                disabled={isBusy}
                                className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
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
                                className={`px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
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
                            {isPaid && row.paidAt && (
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {formatPaidAt(row.paidAt)}
                              </span>
                            )}
                          </div>
                        </td>
                        {isSuperAdmin && (
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleStartEditShareholder(row)}
                                aria-label={`Sửa góp vốn của ${row.fullName}`}
                                title="Sửa số tiền góp"
                                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg border border-[#D9EFF1] text-slate-600 hover:bg-[#E6F7F8] hover:text-[#0B8A93] transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteShareholder(row)}
                                aria-label={`Xóa cổ đông ${row.fullName}`}
                                title="Xóa cổ đông"
                                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F4FAFB] border-t border-[#D9EFF1] text-sm font-bold text-[#0F292E]">
                    <td className="px-4 py-3">Tổng cộng</td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      {formatVND(totalContributed)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#0B8A93] tabular-nums whitespace-nowrap">
                      {formatPercent(totalPercent)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right tabular-nums whitespace-nowrap ${
                        totalDistributed < 0 ? 'text-rose-600' : 'text-[#0F292E]'
                      }`}
                    >
                      {formatVND(totalDistributed)}
                    </td>
                    <td
                      colSpan={isSuperAdmin ? 2 : 1}
                      className="px-4 py-3 text-right text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap"
                    >
                      Đã chuyển khoản: {paidShareholderCount}/{profitRows.length} cổ đông
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {savedTotalCapital > 0 && Math.abs(totalPercent - 100) > 0.01 && netProfit !== 0 && (
              <p className="text-xs text-slate-500 tabular-nums">
                Lưu ý: Phần chênh lệch chưa phân bổ ({formatVND(netProfit - totalDistributed)}) do
                tổng tỷ lệ góp vốn hiện tại là {formatPercent(totalPercent)} (khác 100%).
              </p>
            )}
          </>
        )}
      </section>

      {/* SECTION 2: Monthly Revenue & 9 Operating Expenses */}
      <section className="zin-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F292E]">
              2. Doanh thu & Chi phí vận hành tháng {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Doanh thu tự động tổng hợp từ tiền phòng & dịch vụ đã thu thực tế trong tháng
            </p>
          </div>
          {savedReport?.updatedAt && (
            <span className="text-[11px] text-slate-400 tabular-nums self-start sm:self-auto">
              Cập nhật: {formatPaidAt(savedReport.updatedAt)}
            </span>
          )}
        </div>

        {/* Auto-aggregated Revenue Block */}
        <div className="rounded-2xl border border-[#B2E5E8] bg-[#E6F7F8]/55 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0B8A93]">
                Tổng doanh thu tháng {formatMonthLabel(selectedMonth)}
              </p>
              <p className="text-lg sm:text-2xl font-bold text-[#0F292E] tabular-nums mt-0.5">
                {formatVND(effectiveMonthRevenue)}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {revenueSummary.paidCount > 0
                  ? `Đã thu thực tế ${revenueSummary.paidCount}/${revenueSummary.totalRooms} phòng (${formatVND(revenueSummary.totalRevenue)})`
                  : `Chưa có phòng nào ghi nhận đã thanh toán trong tháng ${formatMonthLabel(selectedMonth)}`}
                {totalManualIncome > 0 && (
                  <span className="font-semibold text-[#0B8A93]">
                    {' '}
                    + Thu bổ sung {formatVND(totalManualIncome)}
                  </span>
                )}
                .
              </p>
            </div>
            {revenueSummary.paidCount > 0 && (
              <button
                type="button"
                onClick={() => setShowRevenueDetails((prev) => !prev)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#B2E5E8] text-[#0B8A93] text-xs font-semibold inline-flex items-center justify-center gap-1.5 self-start sm:self-auto shrink-0 hover:bg-[#F4FAFB] transition-colors"
              >
                <span>{showRevenueDetails ? 'Ẩn chi tiết' : 'Xem chi tiết phòng'}</span>
                {showRevenueDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {showRevenueDetails && revenueSummary.paidItems.length > 0 && (
            <div className="divide-y divide-[#D9EFF1] rounded-xl border border-[#B2E5E8] bg-white overflow-hidden">
              {revenueSummary.paidItems.map((item) => (
                <div
                  key={item.roomId}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-[#0F292E]">Phòng {item.roomCode}</span>
                    <span className="text-slate-500"> · {item.tenantName}</span>
                    <p className="text-[11px] text-slate-400">
                      {item.sourceLabel}
                      {item.paidAt ? ` · Thu ngày ${item.paidAt.slice(0, 10)}` : ''}
                    </p>
                  </div>
                  <span className="font-bold text-[#0B8A93] tabular-nums shrink-0">
                    {formatVND(item.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dynamic Cashflow (Chi / Thu) List */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F292E] flex items-center gap-2">
              <span>Thu / Chi vận hành tháng</span>
              <span className="px-2 py-0.5 rounded-lg bg-[#F4FAFB] border border-[#D9EFF1] text-[11px] font-semibold text-slate-600 tabular-nums">
                {nonZeroEntryCount} mục
              </span>
            </h3>
            <div className="flex items-center gap-2.5 flex-wrap text-xs sm:text-sm font-bold tabular-nums">
              {totalManualIncome > 0 && (
                <span className="text-[#0FA9B3]">+{formatVND(totalManualIncome)}</span>
              )}
              <span className="text-rose-600">-{formatVND(totalExpenses)}</span>
            </div>
          </div>

          {autoLinkedMaintenanceExtra > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] sm:text-xs text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
              <span className="tabular-nums">
                Đã tự động cộng thêm{' '}
                <strong className="font-bold">{formatVND(autoLinkedMaintenanceExtra)}</strong> từ sổ
                Thu – Chi tháng {formatMonthLabel(selectedMonth)}
                {autoLinkedBreakdown.rent > 0
                  ? ` (gồm tiền thuê nhà theo HĐ: ${formatVND(autoLinkedBreakdown.rent)})`
                  : ''}
                {autoLinkedBreakdown.maintenance > 0
                  ? `${autoLinkedBreakdown.rent > 0 ? ', ' : ' ('}bảo trì / sửa chữa: ${formatVND(autoLinkedBreakdown.maintenance)}${autoLinkedBreakdown.rent > 0 ? '' : ')'}`
                  : ''}
                {autoLinkedBreakdown.rent > 0 && autoLinkedBreakdown.maintenance > 0 ? ')' : ''} —
                không cộng trùng với các mục đã nhập tay bên dưới.
              </span>
            </div>
          )}

          {isSuperAdmin ? (
            <div className="space-y-2.5">
              {cashflowDraft.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#B2E5E8] bg-[#F4FAFB]/40 px-4 py-5 text-center text-xs text-slate-500">
                  Chưa có khoản thu/chi bổ sung nào trong tháng {formatMonthLabel(selectedMonth)}.
                </div>
              ) : (
                <div className="space-y-2">
                  {cashflowDraft.map((entry) => {
                    const cat = SHAREHOLDER_EXPENSE_CATEGORIES.find(
                      (c) => c.key === entry.category
                    );
                    const catLabel = cat?.label || entry.category;
                    const isIncome = entry.type === 'income';
                    const isOther = entry.category === 'other';

                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl border p-2 sm:p-2.5 space-y-2 min-w-0 max-w-full transition-colors ${
                          isIncome
                            ? 'border-[#B2E5E8] bg-[#E6F7F8]/45'
                            : 'border-[#D9EFF1] bg-[#F4FAFB]/60'
                        }`}
                      >
                        {/* 3 required controls in exact order: Loại (Chi/Thu) | Hạng mục | Số tiền VNĐ (+ Xóa) */}
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          {/* Ô 1: Combobox loại (Chi | Thu) */}
                          <select
                            aria-label="Loại khoản (Chi hoặc Thu)"
                            value={entry.type}
                            onChange={(e) =>
                              handleCashflowTypeChange(
                                entry.id,
                                e.target.value as ShareholderCashflowType
                              )
                            }
                            className={`w-[60px] sm:w-[74px] shrink-0 min-h-[40px] px-1.5 sm:px-2 py-1.5 rounded-xl border text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 ${
                              isIncome
                                ? 'border-[#0FA9B3] bg-[#E6F7F8] text-[#0B8A93] focus:ring-[#0FA9B3]'
                                : 'border-rose-200 bg-rose-50 text-rose-600 focus:ring-rose-400'
                            }`}
                          >
                            <option value="expense">Chi</option>
                            <option value="income">Thu</option>
                          </select>

                          {/* Ô 2: Combobox hạng mục */}
                          <select
                            aria-label="Hạng mục thu/chi"
                            value={entry.category}
                            onChange={(e) =>
                              handleCashflowCategoryChange(
                                entry.id,
                                e.target.value as ShareholderExpenseKey
                              )
                            }
                            className="flex-1 min-w-0 min-h-[40px] px-1.5 sm:px-2.5 py-1.5 rounded-xl border border-[#D9EFF1] bg-white text-xs sm:text-sm font-semibold text-[#0F292E] truncate focus:outline-none focus:ring-2 focus:ring-[#0FA9B3]"
                          >
                            {SHAREHOLDER_EXPENSE_CATEGORIES.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {/* Ô 3: Ô nhập số tiền VNĐ */}
                          <div className="w-[104px] sm:w-[158px] shrink-0 relative">
                            <span
                              className={`pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold ${
                                isIncome ? 'text-[#0FA9B3]' : 'text-rose-500'
                              }`}
                            >
                              {isIncome ? '+' : '-'}
                            </span>
                            <input
                              id={`sh-cf-${entry.id}`}
                              type="text"
                              inputMode="numeric"
                              value={formatGroupedNumber(entry.amount)}
                              onChange={(e) =>
                                handleCashflowAmountChange(entry.id, e.target.value)
                              }
                              placeholder="0"
                              aria-label={`Số tiền ${isIncome ? 'Thu' : 'Chi'} ${catLabel}`}
                              className={`w-full min-h-[40px] pl-4 pr-5 sm:pl-5 sm:pr-10 py-1.5 rounded-xl border bg-white text-right text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                                isIncome
                                  ? 'border-[#B2E5E8] text-[#0B8A93] focus:ring-[#0FA9B3]'
                                  : 'border-[#D9EFF1] text-rose-600 focus:ring-[#0FA9B3]'
                              }`}
                            />
                            <span className="sm:hidden pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400">
                              đ
                            </span>
                            <span className="hidden sm:inline pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                              VNĐ
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveCashflowRow(entry)}
                            aria-label={`Xóa dòng ${isIncome ? 'Thu' : 'Chi'} ${catLabel}`}
                            title={`Xóa ${isIncome ? 'Thu' : 'Chi'} · ${catLabel}`}
                            className="w-8 sm:w-9 min-h-[40px] shrink-0 inline-flex items-center justify-center rounded-xl border border-rose-200/80 bg-white text-rose-500 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          </button>
                        </div>

                        {isOther && (
                          <input
                            id={`sh-cf-note-${entry.id}`}
                            type="text"
                            value={entry.note || ''}
                            onChange={(e) => handleCashflowNoteChange(entry.id, e.target.value)}
                            maxLength={1000}
                            placeholder="Nội dung chi tiết..."
                            aria-label={`Ghi chú chi tiết cho ${catLabel}`}
                            className="w-full min-h-[36px] px-3 py-1.5 rounded-lg border border-dashed border-[#B2E5E8] bg-white text-xs sm:text-sm text-[#0F292E] placeholder:text-slate-400 focus:outline-none focus:border-solid focus:ring-2 focus:ring-[#0FA9B3]"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleAddCashflowRow}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl border border-dashed border-[#0FA9B3] bg-[#E6F7F8]/60 hover:bg-[#E6F7F8] text-[#0B8A93] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm khoản thu / chi</span>
              </button>
            </div>
          ) : (() => {
            const visibleSaved = savedEntries.filter(
              (e) => e.amount > 0 || Boolean((e.note || '').trim())
            );
            if (visibleSaved.length === 0) {
              return (
                <div className="rounded-xl border border-dashed border-[#B2E5E8] bg-[#F4FAFB]/40 px-4 py-5 text-center text-xs text-slate-500">
                  Chưa có khoản thu/chi bổ sung nào trong tháng {formatMonthLabel(selectedMonth)}.
                </div>
              );
            }
            return (
              <div className="divide-y divide-slate-100 rounded-xl border border-[#D9EFF1] bg-white overflow-hidden">
                {visibleSaved.map((entry) => {
                  const cat = SHAREHOLDER_EXPENSE_CATEGORIES.find((c) => c.key === entry.category);
                  const isIncome = entry.type === 'income';
                  return (
                    <div
                      key={entry.id}
                      className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs sm:text-sm"
                    >
                      <div className="min-w-0 flex items-start gap-2">
                        <span
                          className={`mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                            isIncome
                              ? 'bg-[#E6F7F8] text-[#0B8A93]'
                              : 'bg-rose-50 text-rose-600'
                          }`}
                        >
                          {isIncome ? 'Thu' : 'Chi'}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0F292E] break-words">
                            {cat?.label || entry.category}
                          </p>
                          {entry.note && (
                            <p className="text-xs text-slate-500 mt-0.5 break-words whitespace-pre-wrap">
                              {entry.note}
                            </p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`font-bold tabular-nums shrink-0 ${
                          isIncome ? 'text-[#0FA9B3]' : 'text-rose-600'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {formatVND(entry.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Save Bar (Super Admin only) */}
          {isSuperAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="text-xs">
                {isExpensesDirty ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                    Có thay đổi thu/chi chưa lưu lên Cloud
                  </span>
                ) : (
                  <span className="text-slate-500">
                    Số liệu thu/chi đã đồng bộ với Cloud Firestore
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isExpensesDirty && (
                  <button
                    type="button"
                    onClick={handleResetExpenseDraft}
                    disabled={savingExpenses}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D9EFF1] bg-white hover:bg-[#F4FAFB] text-xs sm:text-sm font-semibold text-slate-600 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Hoàn tác</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveExpenses()}
                  disabled={savingExpenses || !isExpensesDirty}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0FA9B3] hover:bg-[#0B8A93] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  {savingExpenses ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Lưu thu / chi tháng</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Final Net Profit Summary Banner */}
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
            isLoss
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-[#E6F7F8]/70 border-[#B2E5E8] text-[#0F292E]'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold flex items-center gap-1.5">
              {isLoss ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="text-rose-700">Lợi nhuận cuối cùng (Cảnh báo lỗ trong tháng)</span>
                </>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4 text-[#0FA9B3] shrink-0" />
                  <span className="text-[#0B8A93]">Lợi nhuận cuối cùng (Tổng Thu − Tổng Chi)</span>
                </>
              )}
            </p>
            <p className="text-xs text-slate-600 tabular-nums">
              {totalManualIncome > 0
                ? `(${formatVND(revenueSummary.totalRevenue)} + ${formatVND(totalManualIncome)}) − ${formatVND(totalExpenses)}`
                : `${formatVND(revenueSummary.totalRevenue)} − ${formatVND(totalExpenses)}`}
            </p>
          </div>
          <p
            className={`text-xl sm:text-2xl font-bold tabular-nums shrink-0 ${
              isLoss ? 'text-rose-600' : netProfit > 0 ? 'text-[#0FA9B3]' : 'text-[#0F292E]'
            }`}
          >
            {netProfit > 0 ? `+${formatVND(netProfit)}` : formatVND(netProfit)}
          </p>
        </div>
      </section>
    </div>
  );
}
