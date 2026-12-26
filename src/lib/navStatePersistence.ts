import { NavTab } from '../types';

export const NAV_STATE_STORAGE_KEY = 'zinhome_nav_state_v1';
const LEGACY_ROOM_VIEW_KEY = 'zinhome_room_view_v2';

export type OverviewDirTab = 'vacant' | 'unpaid' | 'expiring' | 'all';
export type RoomsViewType = 'cards' | 'rows';
export type UtilityViewType = 'excel' | 'cards';
export type TenantsVehicleFilter = 'all' | 'with_vehicle';
export type AccountsViewType = 'cards' | 'grid';
export type HistoryViewType = 'cards' | 'table';

export interface PersistedNavState {
  tab: NavTab;
  // Overview
  ovDistrict: string;
  ovBuilding: string;
  ovDir: OverviewDirTab;
  // Buildings
  bldDistrict: string;
  // Rooms
  roomsDistrict: string;
  roomsBuilding: string;
  roomsView: RoomsViewType;
  roomsStatus: string;
  roomsMonth: string;
  // Utility Closing (Chốt điện nước)
  utilDistrict: string;
  utilBuilding: string;
  utilView: UtilityViewType;
  utilMonth: string;
  // Room History
  histDistrict: string;
  histBuilding: string;
  histRoom: string;
  histYear: string;
  histMonth: string;
  histType: string;
  histView: HistoryViewType;
  histFromDate: string;
  histToDate: string;
  // Tenants
  tenDistrict: string;
  tenBuilding: string;
  tenVeh: TenantsVehicleFilter;
  // Residence
  resDistrict: string;
  resBuilding: string;
  resStatus: string;
  // Assets
  astBuilding: string;
  astScope: string;
  astCond: string;
  // Documents Archive
  docDistrict: string;
  docBuilding: string;
  docRoom: string;
  docCat: string;
  // SEO Portal
  seoDistrict: string;
  seoBuilding: string;
  seoPrice: string;
  // Shareholders
  shBuilding: string;
  shMonth: string;
  // Accounts
  accRole: string;
  accStatus: string;
  accView: AccountsViewType;
}

const VALID_TABS: readonly NavTab[] = [
  'overview',
  'todos',
  'buildings',
  'tenants',
  'rooms',
  'utility_closing',
  'room_history',
  'residence',
  'assets',
  'documents',
  'seo_portal',
  'cashflow_report',
  'shareholders',
  'shareholder_portal',
  'shareholder_projects',
  'shareholder_team',
  'accounts',
  'profile',
  'tenant_billing',
  'maintenance_reports',
  'building_rules',
];

const VALID_OV_DIRS: readonly OverviewDirTab[] = ['vacant', 'unpaid', 'expiring', 'all'];
const VALID_ROOMS_VIEWS: readonly RoomsViewType[] = ['cards', 'rows'];
const VALID_UTILITY_VIEWS: readonly UtilityViewType[] = ['excel', 'cards'];
const VALID_TEN_VEH: readonly TenantsVehicleFilter[] = ['all', 'with_vehicle'];
const VALID_ACCOUNTS_VIEWS: readonly AccountsViewType[] = ['cards', 'grid'];
const VALID_HISTORY_VIEWS: readonly HistoryViewType[] = ['cards', 'table'];

export function getCurrentMonthIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getDefaultPersistedNavState(): PersistedNavState {
  let legacyView: RoomsViewType = 'cards';
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(LEGACY_ROOM_VIEW_KEY) === 'rows'
    ) {
      legacyView = 'rows';
    }
  } catch {
    // Ignore storage error
  }

  return {
    tab: 'overview',
    ovDistrict: 'all',
    ovBuilding: 'all',
    ovDir: 'vacant',
    bldDistrict: 'all',
    roomsDistrict: 'all',
    roomsBuilding: '',
    roomsView: legacyView,
    roomsStatus: 'all',
    roomsMonth: getCurrentMonthIso(),
    utilDistrict: 'all',
    utilBuilding: '',
    utilView: 'excel',
    utilMonth: getCurrentMonthIso(),
    histDistrict: 'all',
    histBuilding: 'all',
    histRoom: 'all',
    histYear: 'all',
    histMonth: 'all',
    histType: 'all',
    histView: 'table',
    histFromDate: '',
    histToDate: '',
    tenDistrict: 'all',
    tenBuilding: 'all',
    tenVeh: 'all',
    resDistrict: 'all',
    resBuilding: 'all',
    resStatus: 'all',
    astBuilding: 'all',
    astScope: 'all',
    astCond: 'all',
    docDistrict: 'all',
    docBuilding: 'all',
    docRoom: 'all',
    docCat: 'all',
    seoDistrict: 'all',
    seoBuilding: 'all',
    seoPrice: 'all',
    shBuilding: 'all',
    shMonth: getCurrentMonthIso(),
    accRole: 'all',
    accStatus: 'all',
    accView: 'cards',
  };
}

function isValidTab(val: string | null | undefined): val is NavTab {
  return Boolean(val && (VALID_TABS as readonly string[]).includes(val));
}

function sanitizeMonth(val: string | null | undefined, fallback: string): string {
  if (val && /^\d{4}-\d{2}$/.test(val)) return val;
  return fallback;
}

function readStateFromStorage(): Partial<PersistedNavState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(NAV_STATE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedNavState> | null;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function readStateFromUrl(): Partial<PersistedNavState> {
  if (typeof window === 'undefined') return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const patch: Partial<PersistedNavState> = {};

    const tab = params.get('tab');
    if (isValidTab(tab)) patch.tab = tab;

    // Overview
    const ovd = params.get('ovd');
    if (ovd !== null) patch.ovDistrict = ovd || 'all';
    const ovb = params.get('ovb');
    if (ovb !== null) patch.ovBuilding = ovb || 'all';
    const ovtab = params.get('ovtab');
    if (ovtab && (VALID_OV_DIRS as readonly string[]).includes(ovtab)) {
      patch.ovDir = ovtab as OverviewDirTab;
    }

    // Buildings
    const bd = params.get('bd');
    if (bd !== null) patch.bldDistrict = bd || 'all';

    // Rooms
    const rd = params.get('rd');
    if (rd !== null) patch.roomsDistrict = rd || 'all';
    const rb = params.get('rb');
    if (rb !== null) patch.roomsBuilding = rb;
    const view = params.get('view');
    if (view && (VALID_ROOMS_VIEWS as readonly string[]).includes(view)) {
      patch.roomsView = view as RoomsViewType;
    }
    const rs = params.get('rs');
    if (rs !== null) patch.roomsStatus = rs || 'all';
    const rm = params.get('rm');
    if (rm && /^\d{4}-\d{2}$/.test(rm)) patch.roomsMonth = rm;

    // Utility Closing
    const ud = params.get('ud');
    if (ud !== null) patch.utilDistrict = ud || 'all';
    const ub = params.get('ub');
    if (ub !== null) patch.utilBuilding = ub;
    const uv = params.get('uv');
    if (uv && (VALID_UTILITY_VIEWS as readonly string[]).includes(uv)) {
      patch.utilView = uv as UtilityViewType;
    }
    const um = params.get('um');
    if (um && /^\d{4}-\d{2}$/.test(um)) patch.utilMonth = um;

    // Room History
    const hd = params.get('hd');
    if (hd !== null) patch.histDistrict = hd || 'all';
    const hb = params.get('hb');
    if (hb !== null) patch.histBuilding = hb || 'all';
    const hr = params.get('hr');
    if (hr !== null) patch.histRoom = hr || 'all';
    const hy = params.get('hy');
    if (hy !== null) patch.histYear = hy || 'all';
    const hm = params.get('hm');
    if (hm !== null) patch.histMonth = hm || 'all';
    const ht = params.get('ht');
    if (ht !== null) patch.histType = ht || 'all';
    const hv = params.get('hv');
    if (hv && (VALID_HISTORY_VIEWS as readonly string[]).includes(hv)) {
      patch.histView = hv as HistoryViewType;
    }
    const hfd = params.get('hfd');
    if (hfd !== null) patch.histFromDate = hfd;
    const htd = params.get('htd');
    if (htd !== null) patch.histToDate = htd;

    // Tenants
    const td = params.get('td');
    if (td !== null) patch.tenDistrict = td || 'all';
    const tb = params.get('tb');
    if (tb !== null) patch.tenBuilding = tb || 'all';
    const tv = params.get('tv');
    if (tv && (VALID_TEN_VEH as readonly string[]).includes(tv)) {
      patch.tenVeh = tv as TenantsVehicleFilter;
    }

    // Residence
    const zd = params.get('zd');
    if (zd !== null) patch.resDistrict = zd || 'all';
    const zb = params.get('zb');
    if (zb !== null) patch.resBuilding = zb || 'all';
    const zs = params.get('zs');
    if (zs !== null) patch.resStatus = zs || 'all';

    // Assets
    const ab = params.get('ab');
    if (ab !== null) patch.astBuilding = ab || 'all';
    const asc = params.get('as');
    if (asc !== null) patch.astScope = asc || 'all';
    const ac = params.get('ac');
    if (ac !== null) patch.astCond = ac || 'all';

    // Documents Archive
    const dd = params.get('dd');
    if (dd !== null) patch.docDistrict = dd || 'all';
    const dbld = params.get('dbld');
    if (dbld !== null) patch.docBuilding = dbld || 'all';
    const dr = params.get('dr');
    if (dr !== null) patch.docRoom = dr || 'all';
    const dc = params.get('dc');
    if (dc !== null) patch.docCat = dc || 'all';

    // SEO Portal
    const sd = params.get('sd');
    if (sd !== null) patch.seoDistrict = sd || 'all';
    const sb = params.get('sb');
    if (sb !== null) patch.seoBuilding = sb || 'all';
    const sp = params.get('sp');
    if (sp !== null) patch.seoPrice = sp || 'all';

    // Shareholders
    const shb = params.get('shb');
    if (shb !== null) patch.shBuilding = shb;
    const shm = params.get('shm');
    if (shm && /^\d{4}-\d{2}$/.test(shm)) patch.shMonth = shm;

    // Accounts
    const ar = params.get('ar');
    if (ar !== null) patch.accRole = ar || 'all';
    const ast = params.get('ast');
    if (ast !== null) patch.accStatus = ast || 'all';
    const av = params.get('av');
    if (av && (VALID_ACCOUNTS_VIEWS as readonly string[]).includes(av)) {
      patch.accView = av as AccountsViewType;
    }

    return patch;
  } catch {
    return {};
  }
}

let cachedNavState: PersistedNavState | null = null;

export function loadPersistedNavState(): PersistedNavState {
  if (cachedNavState) return cachedNavState;

  const defaults = getDefaultPersistedNavState();
  const stored = readStateFromStorage();
  const fromUrl = readStateFromUrl();

  const merged: PersistedNavState = {
    tab: isValidTab(fromUrl.tab)
      ? fromUrl.tab
      : isValidTab(stored.tab)
        ? stored.tab
        : defaults.tab,

    ovDistrict: fromUrl.ovDistrict ?? stored.ovDistrict ?? defaults.ovDistrict,
    ovBuilding: fromUrl.ovBuilding ?? stored.ovBuilding ?? defaults.ovBuilding,
    ovDir:
      fromUrl.ovDir ??
      (stored.ovDir && (VALID_OV_DIRS as readonly string[]).includes(stored.ovDir)
        ? stored.ovDir
        : defaults.ovDir),

    bldDistrict: fromUrl.bldDistrict ?? stored.bldDistrict ?? defaults.bldDistrict,

    roomsDistrict: fromUrl.roomsDistrict ?? stored.roomsDistrict ?? defaults.roomsDistrict,
    roomsBuilding: fromUrl.roomsBuilding ?? stored.roomsBuilding ?? defaults.roomsBuilding,
    roomsView:
      fromUrl.roomsView ??
      (stored.roomsView && (VALID_ROOMS_VIEWS as readonly string[]).includes(stored.roomsView)
        ? stored.roomsView
        : defaults.roomsView),
    roomsStatus: fromUrl.roomsStatus ?? stored.roomsStatus ?? defaults.roomsStatus,
    roomsMonth: sanitizeMonth(fromUrl.roomsMonth ?? stored.roomsMonth, defaults.roomsMonth),

    utilDistrict: fromUrl.utilDistrict ?? stored.utilDistrict ?? defaults.utilDistrict,
    utilBuilding: fromUrl.utilBuilding ?? stored.utilBuilding ?? defaults.utilBuilding,
    utilView:
      fromUrl.utilView ??
      (stored.utilView && (VALID_UTILITY_VIEWS as readonly string[]).includes(stored.utilView)
        ? stored.utilView
        : defaults.utilView),
    utilMonth: sanitizeMonth(fromUrl.utilMonth ?? stored.utilMonth, defaults.utilMonth),

    histDistrict: fromUrl.histDistrict ?? stored.histDistrict ?? defaults.histDistrict,
    histBuilding: fromUrl.histBuilding ?? stored.histBuilding ?? defaults.histBuilding,
    histRoom: fromUrl.histRoom ?? stored.histRoom ?? defaults.histRoom,
    histYear: fromUrl.histYear ?? stored.histYear ?? defaults.histYear,
    histMonth: fromUrl.histMonth ?? stored.histMonth ?? defaults.histMonth,
    histType: fromUrl.histType ?? stored.histType ?? defaults.histType,
    histView:
      fromUrl.histView ??
      (stored.histView && (VALID_HISTORY_VIEWS as readonly string[]).includes(stored.histView)
        ? stored.histView
        : defaults.histView),
    histFromDate: fromUrl.histFromDate ?? stored.histFromDate ?? defaults.histFromDate,
    histToDate: fromUrl.histToDate ?? stored.histToDate ?? defaults.histToDate,

    tenDistrict: fromUrl.tenDistrict ?? stored.tenDistrict ?? defaults.tenDistrict,
    tenBuilding: fromUrl.tenBuilding ?? stored.tenBuilding ?? defaults.tenBuilding,
    tenVeh:
      fromUrl.tenVeh ??
      (stored.tenVeh && (VALID_TEN_VEH as readonly string[]).includes(stored.tenVeh)
        ? stored.tenVeh
        : defaults.tenVeh),

    resDistrict: fromUrl.resDistrict ?? stored.resDistrict ?? defaults.resDistrict,
    resBuilding: fromUrl.resBuilding ?? stored.resBuilding ?? defaults.resBuilding,
    resStatus: fromUrl.resStatus ?? stored.resStatus ?? defaults.resStatus,

    astBuilding: fromUrl.astBuilding ?? stored.astBuilding ?? defaults.astBuilding,
    astScope: fromUrl.astScope ?? stored.astScope ?? defaults.astScope,
    astCond: fromUrl.astCond ?? stored.astCond ?? defaults.astCond,

    docDistrict: fromUrl.docDistrict ?? stored.docDistrict ?? defaults.docDistrict,
    docBuilding: fromUrl.docBuilding ?? stored.docBuilding ?? defaults.docBuilding,
    docRoom: fromUrl.docRoom ?? stored.docRoom ?? defaults.docRoom,
    docCat: fromUrl.docCat ?? stored.docCat ?? defaults.docCat,

    seoDistrict: fromUrl.seoDistrict ?? stored.seoDistrict ?? defaults.seoDistrict,
    seoBuilding: fromUrl.seoBuilding ?? stored.seoBuilding ?? defaults.seoBuilding,
    seoPrice: fromUrl.seoPrice ?? stored.seoPrice ?? defaults.seoPrice,

    shBuilding: fromUrl.shBuilding ?? stored.shBuilding ?? defaults.shBuilding,
    shMonth: sanitizeMonth(fromUrl.shMonth ?? stored.shMonth, defaults.shMonth),

    accRole: fromUrl.accRole ?? stored.accRole ?? defaults.accRole,
    accStatus: fromUrl.accStatus ?? stored.accStatus ?? defaults.accStatus,
    accView:
      fromUrl.accView ??
      (stored.accView && (VALID_ACCOUNTS_VIEWS as readonly string[]).includes(stored.accView)
        ? stored.accView
        : defaults.accView),
  };

  cachedNavState = merged;
  return merged;
}

function buildUrlSearchForState(state: PersistedNavState): string {
  const params = new URLSearchParams();
  params.set('tab', state.tab);

  const defaultMonth = getCurrentMonthIso();

  switch (state.tab) {
    case 'overview':
      if (state.ovDistrict && state.ovDistrict !== 'all') params.set('ovd', state.ovDistrict);
      if (state.ovBuilding && state.ovBuilding !== 'all') params.set('ovb', state.ovBuilding);
      if (state.ovDir && state.ovDir !== 'vacant') params.set('ovtab', state.ovDir);
      break;
    case 'buildings':
      if (state.bldDistrict && state.bldDistrict !== 'all') params.set('bd', state.bldDistrict);
      break;
    case 'rooms':
      params.set('view', state.roomsView);
      if (state.roomsDistrict && state.roomsDistrict !== 'all') params.set('rd', state.roomsDistrict);
      if (state.roomsBuilding) params.set('rb', state.roomsBuilding);
      if (state.roomsStatus && state.roomsStatus !== 'all') params.set('rs', state.roomsStatus);
      if (state.roomsMonth && state.roomsMonth !== defaultMonth) params.set('rm', state.roomsMonth);
      break;
    case 'utility_closing':
      params.set('uv', state.utilView || 'excel');
      if (state.utilDistrict && state.utilDistrict !== 'all') params.set('ud', state.utilDistrict);
      if (state.utilBuilding) params.set('ub', state.utilBuilding);
      if (state.utilMonth && state.utilMonth !== defaultMonth) params.set('um', state.utilMonth);
      break;
    case 'room_history':
      if (state.histDistrict && state.histDistrict !== 'all') params.set('hd', state.histDistrict);
      if (state.histBuilding && state.histBuilding !== 'all') params.set('hb', state.histBuilding);
      if (state.histRoom && state.histRoom !== 'all') params.set('hr', state.histRoom);
      if (state.histYear && state.histYear !== 'all') params.set('hy', state.histYear);
      if (state.histMonth && state.histMonth !== 'all') params.set('hm', state.histMonth);
      if (state.histType && state.histType !== 'all') params.set('ht', state.histType);
      if (state.histView && state.histView !== 'table') params.set('hv', state.histView);
      if (state.histFromDate) params.set('hfd', state.histFromDate);
      if (state.histToDate) params.set('htd', state.histToDate);
      break;
    case 'tenants':
      if (state.tenDistrict && state.tenDistrict !== 'all') params.set('td', state.tenDistrict);
      if (state.tenBuilding && state.tenBuilding !== 'all') params.set('tb', state.tenBuilding);
      if (state.tenVeh && state.tenVeh !== 'all') params.set('tv', state.tenVeh);
      break;
    case 'residence':
      if (state.resDistrict && state.resDistrict !== 'all') params.set('zd', state.resDistrict);
      if (state.resBuilding && state.resBuilding !== 'all') params.set('zb', state.resBuilding);
      if (state.resStatus && state.resStatus !== 'all') params.set('zs', state.resStatus);
      break;
    case 'assets':
      if (state.astBuilding && state.astBuilding !== 'all') params.set('ab', state.astBuilding);
      if (state.astScope && state.astScope !== 'all') params.set('as', state.astScope);
      if (state.astCond && state.astCond !== 'all') params.set('ac', state.astCond);
      break;
    case 'documents':
      if (state.docDistrict && state.docDistrict !== 'all') params.set('dd', state.docDistrict);
      if (state.docBuilding && state.docBuilding !== 'all') params.set('dbld', state.docBuilding);
      if (state.docRoom && state.docRoom !== 'all') params.set('dr', state.docRoom);
      if (state.docCat && state.docCat !== 'all') params.set('dc', state.docCat);
      break;
    case 'seo_portal':
      if (state.seoDistrict && state.seoDistrict !== 'all') params.set('sd', state.seoDistrict);
      if (state.seoBuilding && state.seoBuilding !== 'all') params.set('sb', state.seoBuilding);
      if (state.seoPrice && state.seoPrice !== 'all') params.set('sp', state.seoPrice);
      break;
    case 'shareholders':
      if (state.shBuilding) params.set('shb', state.shBuilding);
      if (state.shMonth && state.shMonth !== defaultMonth) params.set('shm', state.shMonth);
      break;
    case 'accounts':
      if (state.accRole && state.accRole !== 'all') params.set('ar', state.accRole);
      if (state.accStatus && state.accStatus !== 'all') params.set('ast', state.accStatus);
      if (state.accView && state.accView !== 'cards') params.set('av', state.accView);
      break;
  }

  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function syncUrlWithState(state: PersistedNavState): void {
  if (typeof window === 'undefined') return;
  try {
    const nextSearch = buildUrlSearchForState(state);
    const nextUrl = `${window.location.pathname}${nextSearch}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  } catch {
    // Ignore history API restrictions
  }
}

export function syncNavUrlFromSaved(): void {
  syncUrlWithState(loadPersistedNavState());
}

export function updatePersistedNavState(
  patch: Partial<PersistedNavState>,
  options: { syncUrl?: boolean } = {}
): PersistedNavState {
  const prev = loadPersistedNavState();
  let changed = false;
  const next: PersistedNavState = { ...prev };

  (Object.keys(patch) as (keyof PersistedNavState)[]).forEach((key) => {
    const val = patch[key];
    if (val !== undefined && next[key] !== val) {
      (next as unknown as Record<string, unknown>)[key] = val;
      changed = true;
    }
  });

  if (changed) {
    cachedNavState = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(NAV_STATE_STORAGE_KEY, JSON.stringify(next));
        if (patch.roomsView !== undefined) {
          window.localStorage.setItem(LEGACY_ROOM_VIEW_KEY, next.roomsView);
        }
      } catch {
        // Ignore storage error
      }
    }
  }

  if (options.syncUrl !== false) {
    syncUrlWithState(next);
  }

  return next;
}

export function clearPersistedNavState(): void {
  cachedNavState = {
    ...getDefaultPersistedNavState(),
    roomsView: 'cards',
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(NAV_STATE_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_ROOM_VIEW_KEY);
    } catch {
      // Ignore storage error
    }
    try {
      const cleanPath = window.location.pathname || '/';
      if (window.location.search || window.location.hash) {
        window.history.replaceState(null, '', cleanPath);
      }
    } catch {
      // Ignore history error
    }
  }
}
