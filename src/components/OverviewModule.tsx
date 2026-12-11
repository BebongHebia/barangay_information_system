import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { apiFetch, formatDate, formatPHP } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import type { DashboardSummary, ModuleKey, UserRole } from '../types';
import { ROLE_MODULES } from '../types';

interface OverviewModuleProps {
  activeRole: UserRole;
  userName: string;
  onNavigate: (mod: ModuleKey) => void;
}

const MODULE_META: Array<{ key: ModuleKey; num: string; title: string; subtitle: string }> = [
  { key: 'residents', num: '01', title: 'Resident Information', subtitle: 'Residents, non-residents, households, addresses & job history' },
  { key: 'documents', num: '02', title: 'Document Management', subtitle: 'Clearances, fillable PDF templates, payments & cedula reports' },
  { key: 'blotter', num: '03', title: 'Incident & Blotter', subtitle: 'Complaints, summons log, mediation progress & verdicts' },
  { key: 'businesses', num: '04', title: 'Business Permits', subtitle: 'Establishments, clearance requirements & closure certificates' },
  { key: 'gis', num: '05', title: 'Geographic Info (GIS)', subtitle: 'Google Maps household coordinates, businesses & facilities' },
  { key: 'identification', num: '06', title: 'Identification System', subtitle: 'QR-based resident ID cards, printing & renewals' },
  { key: 'health', num: '07', title: 'Health Information', subtitle: 'Medical profiles, maintenance meds, vaccines & admissions' },
];

export function OverviewModule({ activeRole, userName, onNavigate }: OverviewModuleProps) {
  const { settings } = useSystemSettings();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const allowed = ROLE_MODULES[activeRole];

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardSummary>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard summary.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-slate-200 rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg p-5" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
        <p className="text-sm text-[#B91C1C]">{error || 'Dashboard data unavailable.'}</p>
        <button
          type="button"
          onClick={load}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  const totalPermitAlerts = data.expiredBusinesses.length + data.expiringBusinesses.length;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            {settings.barangayName} · Active Role: {activeRole}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Welcome back, {userName}
          </h1>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Summary
        </button>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs text-slate-500">Population Registry</p>
          <p className="font-display text-3xl font-bold text-[#0F2137] mt-1.5 tabular-nums">
            {data.totalResidents}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {data.totalHouseholds} households · {data.totalNonResidents} non-residents
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs text-slate-500">Document Queue</p>
          <p className="font-display text-3xl font-bold text-[#0F2137] mt-1.5 tabular-nums">
            {data.pendingRequests}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            Pending payment · {data.paidOrReadyRequests} paid / ready to print
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs text-slate-500">Total Collections</p>
          <p className="font-display text-3xl font-bold text-[#0F2137] mt-1.5 tabular-nums">
            {formatPHP(data.documentRevenue + data.cedulaRevenue)}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            Docs {formatPHP(data.documentRevenue)} · Cedula {formatPHP(data.cedulaRevenue)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs text-slate-500">Open Blotter Cases</p>
          <p className="font-display text-3xl font-bold text-[#0F2137] mt-1.5 tabular-nums">
            {data.activeComplaints}
          </p>
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {data.resolvedComplaints} resolved · {data.pwdCount} PWD · {data.ipCount} IP
          </p>
        </div>
      </div>

      {/* Business Permit Expiry Notifications (PDF Business Requirement #3) */}
      {totalPermitAlerts > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 bg-amber-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
              <div>
                <h2 className="font-display text-sm font-semibold text-[#0F2137]">
                  Business Permit Expiry Notifications
                </h2>
                <p className="text-xs text-slate-600 tabular-nums">
                  {data.expiredBusinesses.length} expired permit{data.expiredBusinesses.length === 1 ? '' : 's'} requiring closure or renewal · {data.expiringBusinesses.length} expiring within 30 days
                </p>
              </div>
            </div>
            {allowed.includes('businesses') && (
              <button
                type="button"
                onClick={() => onNavigate('businesses')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage Permits & Closures
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/60">
                  <th className="py-2.5 px-6">Business Name</th>
                  <th className="py-2.5 px-4">Proprietor</th>
                  <th className="py-2.5 px-4">Permit No.</th>
                  <th className="py-2.5 px-4">Valid Until</th>
                  <th className="py-2.5 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {[...data.expiredBusinesses, ...data.expiringBusinesses].map((biz) => {
                  const isExpired = biz.expiryState === 'Expired';
                  const daysAbs = Math.abs(biz.daysRemaining ?? 0);
                  return (
                    <tr key={biz.businessCode} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6">
                        <div className="font-medium text-[#0F2137]">{biz.businessName}</div>
                        <div className="text-xs text-slate-500">{biz.categoryName} · {biz.address}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {biz.ownerName}
                        <span className="text-xs text-slate-500"> · {biz.ownerResType}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {biz.permitNo || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDate(biz.validity)}
                      </td>
                      <td className="py-3 px-6 text-right text-xs font-semibold tabular-nums whitespace-nowrap">
                        {isExpired ? (
                          <span className="text-[#B91C1C]">Expired · {daysAbs}d overdue</span>
                        ) : (
                          <span className="text-[#B45309]">Expiring · {daysAbs}d left</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Two-column activity tables */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="font-display text-sm font-semibold text-[#0F2137]">
              Recent Document Requests
            </h2>
            {allowed.includes('documents') && (
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
              >
                Open Document Queue
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/60">
                  <th className="py-2.5 px-6">Control No.</th>
                  <th className="py-2.5 px-4">Resident / Document</th>
                  <th className="py-2.5 px-4 text-right">Fee</th>
                  <th className="py-2.5 px-6 text-right">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.recentRequests.map((req) => (
                  <tr key={req.reqCode} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {req.reqCode}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#0F2137]">{req.residentName}</div>
                      <div className="text-xs text-slate-500">{req.documentName}</div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {req.documentAmount === 0 ? 'Free' : formatPHP(req.documentAmount)}
                    </td>
                    <td className="py-2.5 px-6 text-right text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          req.requestStatus === 'Pending Payment'
                            ? 'text-[#B45309]'
                            : req.requestStatus === 'Cancelled'
                            ? 'text-[#B91C1C]'
                            : 'text-[#15803D]'
                        }
                      >
                        {req.requestStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="font-display text-sm font-semibold text-[#0F2137]">
              Active Blotter & ID Watchlist
            </h2>
            {allowed.includes('blotter') && (
              <button
                type="button"
                onClick={() => onNavigate('blotter')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
              >
                Open Blotter
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-200">
            {data.recentComplaints.map((c) => (
              <div key={c.compCode} className="px-6 py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[#0F2137] truncate">
                    {c.issue} · <span className="font-mono text-xs text-slate-500">{c.compCode}</span>
                  </p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {c.complainant} vs. {c.respondent}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-xs font-medium ${
                      c.status === 'Resolved' ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {c.status}
                  </p>
                  <p className="text-xs font-mono text-slate-400 tabular-nums">
                    {c.daysElapsed}d elapsed
                  </p>
                </div>
              </div>
            ))}
            {data.expiringIds.length > 0 && (
              <div className="px-6 py-3 bg-slate-50/70 flex items-center justify-between gap-4 text-xs">
                <span className="text-slate-600 tabular-nums">
                  {data.expiringIds.length} Barangay ID card{data.expiringIds.length === 1 ? '' : 's'} expired or renewing soon
                </span>
                {allowed.includes('identification') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('identification')}
                    className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Review IDs
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Authorized Sub-Systems Directory */}
      <section>
        <h2 className="font-display text-sm font-semibold text-[#0F2137] mb-3">
          Authorized Sub-Systems ({MODULE_META.filter((m) => allowed.includes(m.key)).length} of 7)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {MODULE_META.filter((m) => allowed.includes(m.key)).map((mod) => (
            <button
              key={mod.key}
              type="button"
              onClick={() => onNavigate(mod.key)}
              className="text-left bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-lg p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                <span>{mod.num}.</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1D4ED8] transition-colors" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#0F2137] mt-2">
                {mod.title}
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{mod.subtitle}</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
