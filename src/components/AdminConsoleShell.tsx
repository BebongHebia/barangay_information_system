import { useState, type ReactNode } from 'react';
import {
  Building2,
  CreditCard,
  Database,
  FileText,
  GitFork,
  HeartPulse,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Settings,
  ShieldAlert,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useSystemSettings } from '../lib/settings';
import type { AuthUser, ModuleKey, UserRole } from '../types';
import { BarangaySeal } from './BarangaySeal';

interface AdminConsoleShellProps {
  user: AuthUser;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  onChangePreviewRole: (role: UserRole | null) => void;
  allowedModules: ModuleKey[];
  activeModule: ModuleKey;
  onNavigate: (mod: ModuleKey, residentSection?: string) => void;
  onLogout: () => void;
  quotaBanner: ReactNode;
  children: ReactNode;
}

const PREVIEW_ROLES: UserRole[] = [
  'Admin',
  'Clerk',
  'Treasurer',
  'Survey Personnel',
  'Barangay Responder',
  'Barangay Health Worker',
];

const CORE_SYSTEMS: Array<{
  key: ModuleKey;
  label: string;
  short: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'overview', label: 'Dashboard Overview', short: 'Overview', icon: LayoutDashboard },
  { key: 'documents', label: 'Document Management', short: '01. Documents', icon: FileText },
  { key: 'residents', label: 'Resident Information', short: '02. Residents', icon: Users },
  { key: 'blotter', label: 'Incident & Blotter', short: '03. Blotter', icon: ShieldAlert },
  { key: 'businesses', label: 'Business Permits', short: '04. Businesses', icon: Building2 },
  { key: 'gis', label: 'Geographic Info (GIS)', short: '05. GIS Map', icon: MapPin },
  { key: 'identification', label: 'Identification System', short: '06. ID Cards', icon: CreditCard },
  { key: 'health', label: 'Health Information', short: '07. Health', icon: HeartPulse },
  { key: 'users', label: 'Staff User Accounts', short: 'Staff Accounts', icon: UserCog },
  { key: 'database', label: 'Database Configuration', short: 'Database Config', icon: Database },
  { key: 'settings', label: 'System Configuration', short: 'System Settings', icon: Settings },
];

export function AdminConsoleShell({
  user,
  effectiveRole,
  previewRole,
  onChangePreviewRole,
  allowedModules,
  activeModule,
  onNavigate,
  onLogout,
  quotaBanner,
  children,
}: AdminConsoleShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { settings } = useSystemSettings();

  const currentNav =
    CORE_SYSTEMS.find((n) => n.key === activeModule) ||
    (activeModule === 'officials'
      ? { label: 'Resident Info / Staff & Officials' }
      : CORE_SYSTEMS[0]);

  function handleNavClick(mod: ModuleKey, residentSection?: string) {
    setMobileNavOpen(false);
    onNavigate(mod, residentSection);
  }

  const sidebarNavList = (
    <nav className="flex-1 min-h-0 px-3 py-3 space-y-0.5 overflow-y-auto flex flex-col">
      {CORE_SYSTEMS.filter((item) => allowedModules.includes(item.key)).map((item) => {
        const Icon = item.icon;
        const active = activeModule === item.key;
        return (
          <div key={item.key}>
            <button
              type="button"
              onClick={() => handleNavClick(item.key, item.key === 'residents' ? 'residents' : undefined)}
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors text-left cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.short}</span>
            </button>

            {/* Staff & Officials + Organizational Chart nested directly under Resident Information */}
            {item.key === 'residents' && (
              <div className="mt-0.5 ml-4 pl-3 border-l border-white/15 space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleNavClick('residents', 'officials')}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white hover:bg-white/10 rounded-md text-left cursor-pointer whitespace-nowrap"
                >
                  <Landmark className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate">Staff & Officials</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('residents', 'org-chart')}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white hover:bg-white/10 rounded-md text-left cursor-pointer whitespace-nowrap"
                >
                  <GitFork className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate">Org Chart</span>
                </button>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="h-dvh w-full overflow-hidden bg-[#F7F8FA] flex flex-col print:h-auto print:overflow-visible">
      {quotaBanner}

      <div className="flex flex-1 min-h-0 overflow-hidden print:overflow-visible">
        {/* Fixed Non-Scrolling Desktop Sidebar */}
        <aside className="no-print hidden lg:flex lg:flex-col w-[264px] h-full overflow-hidden shrink-0 bg-[#0F2137] text-white border-r border-[#1E3A5F]">
          <div className="h-14 px-5 border-b border-white/10 flex items-center gap-3 shrink-0">
            <BarangaySeal className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight truncate">
                {settings.barangayName}
              </p>
              <p className="text-[11px] text-slate-400 truncate">Administrator Console</p>
            </div>
          </div>

          {sidebarNavList}

          {/* Admin downward-only Role View Preview */}
          {user.role === 'Admin' && (
            <div className="px-4 py-2.5 border-t border-white/10 space-y-1 shrink-0">
              <label htmlFor="role-preview" className="block text-[11px] text-slate-400">
                Preview Role View
              </label>
              <select
                id="role-preview"
                value={effectiveRole}
                onChange={(e) => {
                  const val = e.target.value as UserRole;
                  onChangePreviewRole(val === 'Admin' ? null : val);
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-[#172E4A] text-white border border-white/15 rounded focus:outline-none"
              >
                {PREVIEW_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Signed-in account */}
          <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.complete_name}</p>
              <p className="text-[11px] text-slate-400 truncate">{user.role}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-md cursor-pointer shrink-0"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="no-print fixed inset-0 z-40 lg:hidden flex">
            <div className="w-64 bg-[#0F2137] text-white flex flex-col h-full overflow-hidden">
              <div className="h-14 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
                <span className="font-display text-sm font-bold truncate">{settings.barangayName}</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-1 text-slate-300 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {sidebarNavList}
              <div className="p-4 border-t border-white/10 flex items-center justify-between shrink-0">
                <span className="text-xs truncate">{user.complete_name}</span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="text-xs text-slate-300 underline cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-900/50" onClick={() => setMobileNavOpen(false)} />
          </div>
        )}

        {/* Independently Scrollable Right Content Area */}
        <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden print:h-auto print:overflow-visible">
          <header className="no-print h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-1.5 text-slate-600 hover:text-[#0F2137] cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <nav className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <button
                  type="button"
                  onClick={() => onNavigate('overview')}
                  className="hover:text-[#0F2137] whitespace-nowrap cursor-pointer"
                >
                  Admin Console
                </button>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-[#0F2137] truncate">{currentNav.label}</span>
              </nav>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              {previewRole && (
                <button
                  type="button"
                  onClick={() => onChangePreviewRole(null)}
                  className="text-[#B45309] font-medium hover:underline whitespace-nowrap cursor-pointer"
                >
                  Viewing as {previewRole} · Exit preview
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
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
