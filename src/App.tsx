import { useCallback, useEffect, useState } from 'react';
import { AdminConsoleShell } from './components/AdminConsoleShell';
import { BarangaySeal } from './components/BarangaySeal';
import { BlotterModule } from './components/BlotterModule';
import { BusinessModule } from './components/BusinessModule';
import { DatabaseConfigModule } from './components/DatabaseConfigModule';
import { DocumentsModule } from './components/DocumentsModule';
import { GisModule } from './components/GisModule';
import { HealthModule } from './components/HealthModule';
import { IdentificationModule } from './components/IdentificationModule';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { OverviewModule } from './components/OverviewModule';
import { ResidentsModule, type ResidentNavSection } from './components/ResidentsModule';
import { SYSTEM_NAV_ITEMS, SystemNavShell } from './components/SystemNavShell';
import { SystemSelectPage } from './components/SystemSelectPage';
import { SystemSettingsModule } from './components/SystemSettingsModule';
import { UsersModule } from './components/UsersModule';
import { apiFetch, setAuthToken, setUnauthorizedHandler } from './lib/api';
import { SystemSettingsProvider } from './lib/settings';
import {
  ROLE_MODULES,
  type AuthUser,
  type ModuleKey,
  type SystemKey,
  type UserRole,
} from './types';

const SYSTEM_KEYS: SystemKey[] = [
  'documents',
  'residents',
  'blotter',
  'businesses',
  'gis',
  'identification',
  'health',
];

function isSystemKey(mod: string): mod is SystemKey {
  return (SYSTEM_KEYS as string[]).includes(mod);
}

const DEFAULT_SECTIONS: Record<SystemKey, string> = {
  documents: 'requests',
  residents: 'residents',
  blotter: 'all',
  businesses: 'list',
  gis: 'all',
  identification: 'all',
  health: 'all',
};

function parseRouteHash(): { mod?: ModuleKey; section?: string; view?: 'select-system' } {
  if (typeof window === 'undefined') return {};
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return {};
  const [first, second] = raw.split('/');
  if (first === 'select-system') return { view: 'select-system' };
  if (first === 'overview' || first === 'users' || first === 'database' || first === 'settings') {
    return { mod: first };
  }
  if (first === 'officials') return { mod: 'residents', section: 'officials' };
  if (isSystemKey(first)) {
    const validSections = SYSTEM_NAV_ITEMS[first].map((i) => i.key);
    const sec = second && validSections.includes(second) ? second : validSections[0];
    return { mod: first, section: sec };
  }
  return {};
}

function writeRouteHash(path: string): void {
  if (typeof window === 'undefined') return;
  const next = path ? `#/${path}` : '';
  if (window.location.hash !== next) {
    window.history.replaceState(null, '', next || window.location.pathname + window.location.search);
  }
}

function AppContent() {
  const [bootingSession, setBootingSession] = useState(true);
  const [view, setView] = useState<'landing' | 'select-system' | 'login' | 'portal'>('landing');
  const [selectedSystem, setSelectedSystem] = useState<SystemKey | 'admin'>('admin');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleKey>('overview');
  const [systemSections, setSystemSections] = useState<Record<SystemKey, string>>(DEFAULT_SECTIONS);
  const [gisFocus, setGisFocus] = useState<{ residentCode?: string; householdCode?: string } | null>(
    null
  );
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  // Restore authenticated session via HttpOnly cookie on page reload
  useEffect(() => {
    let active = true;
    const parsedHash = parseRouteHash();

    apiFetch<{ user: AuthUser; targetSystem: SystemKey | 'admin' }>('/api/auth/me')
      .then((res) => {
        if (!active) return;
        const authUser = res.user;
        const sessionTarget = res.targetSystem || 'admin';
        const userAllowed = ROLE_MODULES[authUser.role] || [];

        setUser(authUser);
        setSelectedSystem(sessionTarget);

        if (authUser.role === 'Admin') {
          // Admin restores exact module/section from URL hash, else session target, else overview
          if (parsedHash.mod && userAllowed.includes(parsedHash.mod)) {
            setActiveModule(parsedHash.mod);
            if (isSystemKey(parsedHash.mod) && parsedHash.section) {
              setSystemSections((prev) => ({
                ...prev,
                [parsedHash.mod as SystemKey]: parsedHash.section!,
              }));
            }
          } else if (sessionTarget !== 'admin' && isSystemKey(sessionTarget)) {
            setActiveModule(sessionTarget);
          } else {
            setActiveModule('overview');
          }
        } else {
          // Non-Admin stays strictly scoped to the chosen system in their session
          const lockedSys: SystemKey | null =
            sessionTarget !== 'admin' &&
            isSystemKey(sessionTarget) &&
            userAllowed.includes(sessionTarget)
              ? sessionTarget
              : (SYSTEM_KEYS.find((k) => userAllowed.includes(k)) ?? null);

          if (lockedSys) {
            setActiveModule(lockedSys);
            if (parsedHash.mod === lockedSys && parsedHash.section) {
              setSystemSections((prev) => ({ ...prev, [lockedSys]: parsedHash.section! }));
            }
          } else {
            setActiveModule('overview');
          }
        }
        setView('portal');
      })
      .catch(() => {
        if (!active) return;
        if (parsedHash.view === 'select-system') {
          setView('select-system');
        } else {
          setView('landing');
        }
      })
      .finally(() => {
        if (active) setBootingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Listen for Google Maps Platform quota events (Case A requirement)
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setPreviewRole(null);
      setView('select-system');
      writeRouteHash('select-system');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Keep URL hash synced with current portal module/section for seamless reloads
  useEffect(() => {
    if (bootingSession) return;
    if (view === 'landing') {
      writeRouteHash('');
    } else if (view === 'select-system') {
      writeRouteHash('select-system');
    } else if (view === 'portal' && user) {
      if (isSystemKey(activeModule)) {
        const sec = systemSections[activeModule] || SYSTEM_NAV_ITEMS[activeModule][0].key;
        writeRouteHash(`${activeModule}/${sec}`);
      } else {
        writeRouteHash(activeModule);
      }
    }
  }, [bootingSession, view, user, activeModule, systemSections]);

  const isAdminSession = user?.role === 'Admin';
  const effectiveRole: UserRole =
    isAdminSession && previewRole ? previewRole : user?.role || 'Clerk';
  const allowedModules = ROLE_MODULES[effectiveRole];

  const handleNavigate = useCallback(
    (mod: ModuleKey, residentSection?: string) => {
      // Redirect legacy 'officials' key directly under Resident Information System
      const resolvedMod: ModuleKey = mod === 'officials' ? 'residents' : mod;
      const resolvedSection = mod === 'officials' ? 'officials' : residentSection;

      if (allowedModules.includes(resolvedMod)) {
        setActiveModule(resolvedMod);
        if (isSystemKey(resolvedMod)) {
          setSystemSections((prev) => ({
            ...prev,
            [resolvedMod]:
              resolvedSection || prev[resolvedMod] || SYSTEM_NAV_ITEMS[resolvedMod][0].key,
          }));
        }
      }
    },
    [allowedModules]
  );

  // Keep activeModule inside allowedModules if Admin previews a narrower role
  useEffect(() => {
    if (user && !allowedModules.includes(activeModule)) {
      setActiveModule(isAdminSession ? 'overview' : allowedModules[0] || 'overview');
    }
  }, [user, allowedModules, activeModule, isAdminSession]);

  async function clearSession(nextView: 'landing' | 'select-system') {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error
    }
    setAuthToken(null);
    setUser(null);
    setPreviewRole(null);
    setActiveModule('overview');
    setView(nextView);
    writeRouteHash(nextView === 'select-system' ? 'select-system' : '');
  }

  const handleLocateInGis = useCallback(
    (residentCode: string, householdCode: string) => {
      if (!allowedModules.includes('gis')) return;
      setGisFocus({ residentCode, householdCode });
      setSystemSections((prev) => ({ ...prev, gis: 'all' }));
      setActiveModule('gis');
    },
    [allowedModules]
  );

  const clearGisFocus = useCallback(() => setGisFocus(null), []);

  const quotaBanner = gmpQuotaExceeded ? (
    <div className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  const signOutModal = signOutConfirmOpen ? (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-out-modal-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setSignOutConfirmOpen(false);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setSignOutConfirmOpen(false);
      }}
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-sm w-full shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 id="sign-out-modal-title" className="font-display text-base font-bold text-[#0F2137]">
            Confirm Sign Out
          </h2>
        </div>
        <div className="px-6 py-4 text-xs text-slate-600 leading-relaxed">
          Are you sure you want to sign out
          {user?.complete_name ? (
            <>
              {' '}
              from <strong className="text-[#0F2137]">{user.complete_name}</strong>
            </>
          ) : null}
          ? Any unsaved changes on the current screen will be lost.
        </div>
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setSignOutConfirmOpen(false)}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setSignOutConfirmOpen(false);
              void clearSession('landing');
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-red-800 rounded-md cursor-pointer whitespace-nowrap"
          >
            Yes, Sign Out
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (bootingSession) {
    return (
      <div className="h-dvh w-screen bg-[#0F2137] text-white flex flex-col items-center justify-center gap-4">
        <BarangaySeal className="w-12 h-12" />
        <p className="text-xs font-medium text-slate-300 tracking-wide">
          Restoring session...
        </p>
      </div>
    );
  }

  // 1. Landing Page: Full-viewport, non-scrollable nature carousel
  if (view === 'landing') {
    return (
      <>
        {quotaBanner}
        <LandingPage onGoToLogin={() => setView('select-system')} />
      </>
    );
  }

  // 2. System Selection Gateway (before Login)
  if (view === 'select-system') {
    return (
      <>
        {quotaBanner}
        <SystemSelectPage
          onBackHome={() => setView('landing')}
          onSelectSystem={(target) => {
            setSelectedSystem(target);
            setView('login');
          }}
        />
      </>
    );
  }

  // 3. System-Scoped Login Page (or unified Admin login)
  if (view === 'login' || !user) {
    return (
      <>
        {quotaBanner}
        <LoginPage
          selectedSystem={selectedSystem}
          onBackToSelector={() => setView('select-system')}
          onBackHome={() => setView('landing')}
          onAuthenticated={(authUser, target) => {
            setUser(authUser);
            setSelectedSystem(target);
            setPreviewRole(null);
            if (target === 'admin') {
              setActiveModule('overview');
            } else {
              setSystemSections((prev) => ({
                ...prev,
                [target]: SYSTEM_NAV_ITEMS[target][0].key,
              }));
              setActiveModule(target);
            }
            setView('portal');
          }}
        />
      </>
    );
  }

  // 4A. Individual Sub-System Page — each has its OWN unique navigation bar!
  if (isSystemKey(activeModule)) {
    const activeSection = systemSections[activeModule] || SYSTEM_NAV_ITEMS[activeModule][0].key;
    const setSection = (sec: string) =>
      setSystemSections((prev) => ({ ...prev, [activeModule]: sec }));

    return (
      <>
        <SystemNavShell
          systemKey={activeModule}
          activeSection={activeSection}
          onSelectSection={setSection}
          user={user}
          effectiveRole={effectiveRole}
          isAdminSession={isAdminSession}
          onAdminNavigate={handleNavigate}
          onSwitchSystem={() => clearSession('select-system')}
          onLogout={() => setSignOutConfirmOpen(true)}
          quotaBanner={quotaBanner}
        >
        {activeModule === 'residents' && (
          <ResidentsModule
            activeRole={effectiveRole}
            navSection={activeSection as ResidentNavSection}
            onChangeNavSection={(sec) => setSection(sec)}
            onLocateInGis={
              isAdminSession && allowedModules.includes('gis') ? handleLocateInGis : undefined
            }
          />
        )}
        {activeModule === 'documents' && (
          <DocumentsModule
            activeRole={effectiveRole}
            navSection={activeSection as 'requests' | 'cedulas' | 'templates' | 'payments'}
          />
        )}
        {activeModule === 'blotter' && (
          <BlotterModule navSection={activeSection as 'all' | 'open' | 'resolved'} />
        )}
        {activeModule === 'businesses' && (
          <BusinessModule navSection={activeSection as 'list' | 'alerts' | 'categories'} />
        )}
        {activeModule === 'gis' && (
          <GisModule
            activeRole={effectiveRole}
            initialFocus={gisFocus}
            onClearInitialFocus={clearGisFocus}
            navSection={activeSection as 'all' | 'households' | 'businesses' | 'facilities'}
          />
        )}
        {activeModule === 'identification' && (
          <IdentificationModule navSection={activeSection as 'all' | 'expiring' | 'verify'} />
        )}
        {activeModule === 'health' && (
          <HealthModule
            navSection={
              activeSection as
                | 'all'
                | 'basic'
                | 'maintenance'
                | 'vaccination'
                | 'hospitalization'
            }
          />
        )}
        </SystemNavShell>
        {signOutModal}
      </>
    );
  }

  // 4B. Unified System Administrator Console (Fixed non-scrolling sidebar)
  return (
    <>
      <AdminConsoleShell
        user={user}
        effectiveRole={effectiveRole}
        previewRole={previewRole}
        onChangePreviewRole={setPreviewRole}
        allowedModules={allowedModules}
        activeModule={activeModule}
        onNavigate={handleNavigate}
        onLogout={() => setSignOutConfirmOpen(true)}
        quotaBanner={quotaBanner}
      >
      {activeModule === 'overview' && (
        <OverviewModule
          activeRole={effectiveRole}
          userName={user.complete_name}
          onNavigate={(mod) => handleNavigate(mod)}
        />
      )}
      {activeModule === 'users' && isAdminSession && (
        <UsersModule
          currentUserId={user.id}
          onOpenOfficials={() => handleNavigate('residents', 'officials')}
          onOpenOrgChart={() => handleNavigate('residents', 'org-chart')}
        />
      )}
      {activeModule === 'database' && isAdminSession && (
        <DatabaseConfigModule
          onSessionWiped={() => {
            setAuthToken(null);
            setUser(null);
            setPreviewRole(null);
            setActiveModule('overview');
            setView('select-system');
            writeRouteHash('select-system');
          }}
        />
      )}
      {activeModule === 'settings' && isAdminSession && <SystemSettingsModule />}
      </AdminConsoleShell>
      {signOutModal}
    </>
  );
}

export default function App() {
  return (
    <SystemSettingsProvider>
      <AppContent />
    </SystemSettingsProvider>
  );
}
