import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CreditCard,
  FileText,
  HeartPulse,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import { SYSTEM_CATALOG, type SystemKey } from '../types';
import { BarangaySeal } from './BarangaySeal';

interface SystemSelectPageProps {
  onBackHome: () => void;
  onSelectSystem: (target: SystemKey | 'admin') => void;
}

const SYSTEM_ICONS: Record<SystemKey, typeof FileText> = {
  documents: FileText,
  residents: Users,
  blotter: ShieldAlert,
  businesses: Building2,
  gis: MapPin,
  identification: CreditCard,
  health: HeartPulse,
};

export function SystemSelectPage({ onBackHome, onSelectSystem }: SystemSelectPageProps) {
  const { settings } = useSystemSettings();
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean }>('/api/auth/bootstrap-status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false));
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F7F9] text-[#0F2137] flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <BarangaySeal className="w-8 h-8 shrink-0" />
            <span className="font-display text-base font-bold tracking-tight text-[#0F2137] whitespace-nowrap">
              {settings.barangayName}
            </span>
          </div>

          <span className="hidden md:inline text-xs font-medium text-slate-500 whitespace-nowrap truncate max-w-md">
            {settings.systemTitle} · Portal Gateway
          </span>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Home
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1240px] w-full mx-auto px-6 py-10 lg:py-14">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-slate-500 mb-2">
            Step 1 of 2 · Select Destination System
          </p>
          <h1 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-bold tracking-tight text-[#0F2137] [text-wrap:balance]">
            Which system would you like to enter?
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
            Authorized staff members select the specific barangay sub-system below before signing
            in. System Administrators may sign in once to access all seven systems from a unified
            console.
          </p>
        </div>

        {/* Dedicated System Administrator Single-Login Card */}
        <section className="mt-8 bg-[#0F2137] text-white rounded-lg border border-[#1E3A5F] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-200">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {needsSetup
                  ? 'First-Run Setup Available · System Administrator'
                  : 'All 7 Systems · Single Login'}
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              System Administrator Console
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {needsSetup
                ? 'No administrator password is configured yet. Open the Administrator sign-in to claim your primary Admin account and unlock all seven sub-systems, staff accounts, and Barangay Staff Officials.'
                : 'The System Administrator role does not need separate logins per module. Sign in once to switch freely across all seven sub-systems, manage staff accounts, and maintain the Barangay Staff Officials roster.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectSystem('admin')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-[#0F2137] bg-white hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {needsSetup ? 'Set Up Admin Account' : 'Admin Login (All Systems)'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>

        {/* 7 Individual Sub-Systems */}
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <h2 className="font-display text-base font-bold text-[#0F2137]">
              Select a Barangay Sub-System
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">7 sub-systems</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {SYSTEM_CATALOG.map((sys) => {
              const Icon = SYSTEM_ICONS[sys.key];
              const nonAdminRoles = sys.allowedRoles.filter((r) => r !== 'Admin');
              return (
                <button
                  key={sys.key}
                  type="button"
                  onClick={() => onSelectSystem(sys.key)}
                  className={`group text-left bg-white border border-slate-200 ${sys.borderAccentClass} rounded-lg p-6 flex flex-col justify-between transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F2137]`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <span
                        className="w-10 h-10 rounded-md inline-flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: sys.accentHex }}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {sys.index}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-[#0F2137] leading-snug group-hover:underline underline-offset-4 decoration-slate-300">
                      {sys.name}
                    </h3>

                    <p className="mt-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {sys.description}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-500 truncate">
                      {nonAdminRoles.join(' · ')}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${sys.accentTextClass}`}
                    >
                      Enter
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-5">
        <div className="max-w-[1240px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {settings.barangayName} · {settings.address}
          </span>
          <span>Each sub-system opens with its own dedicated navigation bar</span>
        </div>
      </footer>
    </div>
  );
}
