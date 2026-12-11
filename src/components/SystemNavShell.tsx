import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileText,
  FolderKanban,
  Gavel,
  GitFork,
  HeartPulse,
  Home,
  Hospital,
  Landmark,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Pill,
  Receipt,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Stethoscope,
  Syringe,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useSystemSettings } from '../lib/settings';
import {
  getSystemDef,
  SYSTEM_CATALOG,
  type AuthUser,
  type ModuleKey,
  type SystemDefinition,
  type SystemKey,
  type UserRole,
} from '../types';
import { BarangaySeal } from './BarangaySeal';

export interface SubNavItem {
  key: string;
  label: string;
  icon: typeof FileText;
  group?: string;
}

export const SYSTEM_NAV_ITEMS: Record<SystemKey, SubNavItem[]> = {
  documents: [
    { key: 'requests', label: 'Requests Queue', icon: ClipboardList },
    { key: 'cedulas', label: 'Cedula Registry', icon: ScrollText },
    { key: 'templates', label: 'Official Templates', icon: FileCheck2 },
    { key: 'payments', label: 'Payment Ledger', icon: Receipt },
  ],
  residents: [
    { key: 'residents', label: 'Resident Directory', icon: Users, group: 'Population Registry' },
    { key: 'households', label: 'Households', icon: Home, group: 'Population Registry' },
    { key: 'unassigned', label: 'Unassigned', icon: UserMinus, group: 'Population Registry' },
    { key: 'non-residents', label: 'Non-Residents', icon: UserCheck, group: 'Population Registry' },
    { key: 'officials', label: 'Staff & Officials', icon: Landmark, group: 'Barangay Leadership' },
    { key: 'org-chart', label: 'Organizational Chart', icon: GitFork, group: 'Barangay Leadership' },
  ],
  blotter: [
    { key: 'all', label: 'All Cases', icon: ShieldAlert },
    { key: 'open', label: 'Open & Active', icon: AlertTriangle },
    { key: 'resolved', label: 'Resolved & Verdicts', icon: Gavel },
  ],
  businesses: [
    { key: 'list', label: 'Establishments', icon: Building2 },
    { key: 'alerts', label: 'Expiry & Closures', icon: AlertTriangle },
    { key: 'categories', label: 'Categories & Rules', icon: FolderKanban },
  ],
  gis: [
    { key: 'all', label: 'All Layers', icon: Layers },
    { key: 'households', label: 'Households', icon: Home },
    { key: 'businesses', label: 'Businesses', icon: Building2 },
    { key: 'facilities', label: 'Facilities', icon: MapPin },
  ],
  identification: [
    { key: 'all', label: 'Issued ID Registry', icon: CreditCard },
    { key: 'expiring', label: 'Renewals & Expired', icon: RefreshCw },
    { key: 'verify', label: 'Verify ID Code', icon: CheckCircle2 },
  ],
  health: [
    { key: 'all', label: 'All Records', icon: HeartPulse },
    { key: 'basic', label: 'Medical Profile', icon: Stethoscope },
    { key: 'maintenance', label: 'Maintenance Meds', icon: Pill },
    { key: 'vaccination', label: 'Vaccinations', icon: Syringe },
    { key: 'hospitalization', label: 'Hospitalizations', icon: Hospital },
  ],
};

interface SystemNavShellProps {
  systemKey: SystemKey;
  activeSection: string;
  onSelectSection: (section: string) => void;
  user: AuthUser;
  effectiveRole: UserRole;
  isAdminSession: boolean;
  onAdminNavigate: (mod: ModuleKey, residentSection?: string) => void;
  onSwitchSystem: () => void;
  onLogout: () => void;
  quotaBanner: ReactNode;
  children: ReactNode;
}

function AdminQuickSwitcher({
  currentSystem,
  dark,
  onNavigate,
}: {
  currentSystem: SystemKey;
  dark: boolean;
  onNavigate: (mod: ModuleKey, residentSection?: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          dark
            ? 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
            : 'bg-slate-100 hover:bg-slate-200/80 text-[#0F2137] border border-slate-200'
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
        All Systems
        <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-72 bg-white text-[#0F2137] border border-slate-200 rounded-lg shadow-lg z-40 py-2">
            <div className="px-3.5 py-1.5 border-b border-slate-100">
              <p className="text-[11px] font-semibold text-slate-500">
                Administrator Single-Login Switcher
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigate('overview');
              }}
              className="w-full text-left px-3.5 py-2 text-xs font-semibold text-[#0F2137] hover:bg-slate-50 flex items-center justify-between cursor-pointer"
            >
              <span>Admin Dashboard Overview</span>
              <span className="text-[10px] text-slate-400">Hub</span>
            </button>
            <div className="my-1 border-t border-slate-100" />
            {SYSTEM_CATALOG.map((sys) => {
              const active = sys.key === currentSystem;
              return (
                <div key={sys.key}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigate(sys.key, sys.key === 'residents' ? 'residents' : undefined);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs flex items-center gap-2.5 cursor-pointer ${
                      active
                        ? 'bg-slate-100 font-semibold text-[#0F2137]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F2137]'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                      {sys.index}
                    </span>
                    <span className="truncate">{sys.shortName}</span>
                  </button>
                  {sys.key === 'residents' && (
                    <div className="pl-9 pr-3 pb-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onNavigate('residents', 'officials');
                        }}
                        className="w-full text-left px-2 py-1 text-[11px] text-slate-500 hover:text-[#0F2137] hover:bg-slate-50 rounded cursor-pointer"
                      >
                        Staff & Officials
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onNavigate('residents', 'org-chart');
                        }}
                        className="w-full text-left px-2 py-1 text-[11px] text-slate-500 hover:text-[#0F2137] hover:bg-slate-50 rounded cursor-pointer"
                      >
                        Organizational Chart
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigate('users');
              }}
              className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Staff User Accounts
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigate('settings');
              }}
              className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              System Configuration
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Fixed non-scrolling left vertical sidebar shell (used by Residents & Identification).
 */
function RailSidebarShell({
  sys,
  navItems,
  activeSection,
  onSelectSection,
  user,
  effectiveRole,
  isAdminSession,
  onAdminNavigate,
  onSwitchSystem,
  onLogout,
  quotaBanner,
  children,
}: SystemNavShellProps & { sys: SystemDefinition; navItems: SubNavItem[] }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { settings } = useSystemSettings();
  const isResidents = sys.key === 'residents';
  const asideBg = isResidents
    ? 'bg-[#0F3D24] border-r border-[#1A5936]'
    : 'bg-[#1E1B4B] border-r border-[#312E81]';
  const activeBtn = isResidents
    ? 'bg-emerald-500/25 text-white font-semibold'
    : 'bg-indigo-500/35 text-white font-semibold';
  const inactiveBtn = isResidents
    ? 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
    : 'text-indigo-200 hover:bg-white/10 hover:text-white';
  const subText = isResidents ? 'text-emerald-200/75' : 'text-indigo-300/80';

  const renderNavItems = (closeOnPick = false) => {
    let lastGroup: string | undefined;
    return navItems.map((item) => {
      const Icon = item.icon;
      const active = activeSection === item.key;
      const showGroupHeader = item.group && item.group !== lastGroup;
      lastGroup = item.group;
      return (
        <div key={item.key}>
          {showGroupHeader && (
            <p
              className={`px-3.5 text-[11px] font-medium ${subText} ${
                item.key === navItems[0].key ? 'mb-1.5' : 'mt-4 mb-1.5 pt-3 border-t border-white/10'
              }`}
            >
              {item.group}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              onSelectSection(item.key);
              if (closeOnPick) setMobileOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2 text-xs rounded-md transition-colors text-left cursor-pointer whitespace-nowrap ${
              active ? activeBtn : inactiveBtn
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        </div>
      );
    });
  };

  return (
    <div className="h-dvh w-full overflow-hidden bg-[#F6F8F7] flex flex-col print:h-auto print:overflow-visible">
      {quotaBanner}
      <div className="flex flex-1 min-h-0 overflow-hidden print:overflow-visible">
        {/* Fixed Non-Scrolling System Sidebar */}
        <aside
          className={`no-print hidden lg:flex lg:flex-col w-[256px] h-full overflow-hidden shrink-0 text-white ${asideBg}`}
        >
          <div className="px-5 h-16 border-b border-white/12 flex items-center gap-3 shrink-0">
            <BarangaySeal className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <p className={`text-[11px] font-medium truncate ${subText}`}>
                {settings.barangayName}
              </p>
              <p className="font-display text-sm font-bold leading-tight truncate">
                {sys.shortName}
              </p>
            </div>
          </div>

          <nav className="flex-1 min-h-0 px-3 py-4 space-y-0.5 overflow-hidden flex flex-col">
            {renderNavItems(false)}

            {isAdminSession && (
              <div className="mt-auto pt-4 border-t border-white/12">
                <button
                  type="button"
                  onClick={() => onAdminNavigate('overview')}
                  className={`w-full flex items-center gap-3 px-3.5 py-2 text-xs rounded-md transition-colors text-left cursor-pointer whitespace-nowrap ${inactiveBtn}`}
                >
                  <LayoutGrid className="w-4 h-4 shrink-0" />
                  <span>Back to Admin Hub</span>
                </button>
              </div>
            )}
          </nav>

          <div className="p-4 border-t border-white/12 space-y-2.5 shrink-0">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.complete_name}</p>
              <p className={`text-[11px] truncate ${subText}`}>{effectiveRole}</p>
            </div>
            <div className="flex items-center gap-2">
              {!isAdminSession && (
                <button
                  type="button"
                  onClick={onSwitchSystem}
                  className="flex-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-white/10 hover:bg-white/20 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Switch System
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white/90 hover:bg-white/15 border border-white/15 rounded-md cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-40 lg:hidden flex">
            <div className={`w-64 text-white flex flex-col h-full overflow-hidden ${asideBg}`}>
              <div className="h-14 px-4 border-b border-white/15 flex items-center justify-between shrink-0">
                <span className="font-display text-sm font-bold truncate">{sys.shortName}</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 min-h-0 px-3 py-4 space-y-0.5 overflow-hidden flex flex-col">
                {renderNavItems(true)}
              </nav>
              <div className="p-4 border-t border-white/15 flex items-center justify-between text-xs shrink-0">
                <span className="truncate">{user.complete_name}</span>
                <button type="button" onClick={onLogout} className="underline cursor-pointer">
                  Sign out
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        {/* Independently Scrollable Main Content */}
        <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden print:h-auto print:overflow-visible">
          <header className="no-print h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-1.5 text-slate-600 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="text-xs font-semibold text-[#0F2137] truncate">{sys.name}</span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-300">/</span>
              <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
                {navItems.find((i) => i.key === activeSection)?.label || navItems[0].label}
              </span>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {isAdminSession && (
                <AdminQuickSwitcher
                  currentSystem={sys.key}
                  dark={false}
                  onNavigate={onAdminNavigate}
                />
              )}
              <button
                type="button"
                onClick={onLogout}
                className="lg:hidden px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </header>

          <main className="flex-1 min-h-0 overflow-y-auto print:overflow-visible">
            <div className="p-5 lg:p-8 max-w-[1380px] w-full mx-auto">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}

/**
 * Two-tier fixed header shell (used by Business Permits).
 */
function SplitCommerceShell({
  sys,
  navItems,
  activeSection,
  onSelectSection,
  user,
  effectiveRole,
  isAdminSession,
  onAdminNavigate,
  onSwitchSystem,
  onLogout,
  quotaBanner,
  children,
}: SystemNavShellProps & { sys: SystemDefinition; navItems: SubNavItem[] }) {
  return (
    <div className="h-dvh w-full overflow-hidden bg-[#FBF9F5] flex flex-col print:h-auto print:overflow-visible">
      {quotaBanner}
      <header className="no-print shrink-0 z-20">
        <div className="bg-[#451A03] text-white">
          <div className="max-w-[1380px] mx-auto px-4 lg:px-8 h-14 flex items-center justify-between gap-6">
            <div className="flex items-center gap-3 min-w-0">
              <BarangaySeal className="w-8 h-8 shrink-0" />
              <span className="font-display text-sm sm:text-base font-bold tracking-tight truncate whitespace-nowrap">
                {sys.name}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs text-amber-200/85 whitespace-nowrap">
                {user.complete_name} · {effectiveRole}
              </span>
              {isAdminSession ? (
                <AdminQuickSwitcher currentSystem={sys.key} dark onNavigate={onAdminNavigate} />
              ) : (
                <button
                  type="button"
                  onClick={onSwitchSystem}
                  className="px-3 py-1.5 text-xs font-medium text-amber-100 border border-white/20 hover:bg-white/10 rounded-md whitespace-nowrap cursor-pointer"
                >
                  Switch System
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="px-3 py-1.5 text-xs font-medium text-[#451A03] bg-amber-100 hover:bg-white rounded-md whitespace-nowrap cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>

        <div className="bg-[#FFFDF9] border-b border-amber-200">
          <nav className="max-w-[1380px] mx-auto px-4 lg:px-8 h-12 flex items-center gap-2 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectSection(item.key)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-100 text-[#92400E] font-semibold'
                      : 'text-stone-600 hover:text-[#451A03] hover:bg-amber-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto print:overflow-visible">
        <div className="p-5 lg:p-8 max-w-[1380px] w-full mx-auto">{children}</div>
      </main>
    </div>
  );
}

/**
 * Fixed horizontal single-row 3-zone top bar shell (Documents, Blotter, GIS, Health).
 */
function TopBarShell({
  sys,
  navItems,
  activeSection,
  onSelectSection,
  effectiveRole,
  isAdminSession,
  onAdminNavigate,
  onSwitchSystem,
  onLogout,
  quotaBanner,
  children,
}: SystemNavShellProps & { sys: SystemDefinition; navItems: SubNavItem[] }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isDark = sys.navStyle === 'top-dark';

  return (
    <div
      className={`h-dvh w-full overflow-hidden flex flex-col print:h-auto print:overflow-visible ${
        sys.key === 'health' ? 'bg-[#F4F8FB]' : 'bg-[#F7F8FA]'
      }`}
    >
      {quotaBanner}
      <header
        className={`no-print shrink-0 z-20 ${sys.barBgClass} ${sys.barTextClass}`}
        style={!isDark ? { borderTop: `3px solid ${sys.accentHex}` } : undefined}
      >
        <div className="max-w-[1380px] mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              className="lg:hidden p-1.5 rounded-md cursor-pointer"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <BarangaySeal className="w-8 h-8 shrink-0" />
            <span className="font-display text-sm sm:text-base font-bold tracking-tight whitespace-nowrap truncate max-w-[240px] sm:max-w-none">
              {sys.shortName}
            </span>
          </div>

          <nav className="hidden lg:flex items-center gap-1 h-full">
            {navItems.map((item) => {
              const active = activeSection === item.key;
              if (sys.key === 'gis') {
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectSection(item.key)}
                    className={`px-3.5 py-2 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? sys.activeLinkClass : sys.inactiveLinkClass
                    }`}
                  >
                    {item.label}
                  </button>
                );
              }
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectSection(item.key)}
                  className={`h-full inline-flex items-center px-3.5 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? sys.activeLinkClass : sys.inactiveLinkClass
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`hidden xl:inline text-xs whitespace-nowrap ${
                isDark ? 'text-white/70' : 'text-slate-500'
              }`}
            >
              {effectiveRole}
            </span>
            {isAdminSession ? (
              <AdminQuickSwitcher
                currentSystem={sys.key}
                dark={isDark}
                onNavigate={onAdminNavigate}
              />
            ) : (
              <button
                type="button"
                onClick={onSwitchSystem}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isDark
                    ? 'text-white border border-white/25 hover:bg-white/10'
                    : 'text-slate-700 border border-slate-300 hover:bg-slate-50'
                }`}
              >
                Switch System
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDark ? 'bg-white text-[#0F2137] hover:bg-slate-100' : sys.actionBtnClass
              }`}
            >
              Sign Out
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            className={`lg:hidden px-4 pb-3 pt-2 border-t flex flex-wrap gap-1.5 ${
              isDark ? 'border-white/15' : 'border-slate-200 bg-white'
            }`}
          >
            {navItems.map((item) => {
              const active = activeSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectSection(item.key);
                    setMobileOpen(false);
                  }}
                  className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-white/20 text-white font-semibold'
                        : 'bg-slate-900 text-white font-semibold'
                      : isDark
                        ? 'text-white/80 hover:bg-white/10'
                        : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto print:overflow-visible">
        <div className="p-5 lg:p-8 max-w-[1380px] w-full mx-auto">{children}</div>
      </main>
    </div>
  );
}

export function SystemNavShell(props: SystemNavShellProps) {
  const sys = getSystemDef(props.systemKey);
  const navItems = SYSTEM_NAV_ITEMS[props.systemKey];

  if (sys.navStyle === 'rail-left') {
    return <RailSidebarShell {...props} sys={sys} navItems={navItems} />;
  }
  if (sys.navStyle === 'split-bar') {
    return <SplitCommerceShell {...props} sys={sys} navItems={navItems} />;
  }
  return <TopBarShell {...props} sys={sys} navItems={navItems} />;
}
