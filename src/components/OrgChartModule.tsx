import { useEffect, useMemo, useState } from 'react';
import { Printer, Users, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import type { StaffOfficial, UserRole } from '../types';
import { AuthImage } from './AuthImage';
import { BarangaySeal } from './BarangaySeal';

interface OrgChartModuleProps {
  activeRole: UserRole;
  onOpenRoster?: () => void;
}

function honorific(position: string): string {
  if (
    position === 'Punong Barangay' ||
    position === 'Barangay Kagawad' ||
    position === 'SK Chairman'
  ) {
    return 'Hon. ';
  }
  return '';
}

function initialsOf(name?: string): string {
  if (!name) return 'BO';
  const parts = name
    .replace(/[^A-Za-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function OrgNodeCard({
  official,
  variant = 'default',
  selected,
  onSelect,
}: {
  official: StaffOfficial;
  variant?: 'apex' | 'officer' | 'kagawad' | 'sk' | 'default';
  selected: boolean;
  onSelect: (off: StaffOfficial) => void;
}) {
  const isApex = variant === 'apex';
  const isOfficer = variant === 'officer';
  const isSk = variant === 'sk';

  const frameClass = isApex
    ? 'bg-[#0F3D24] text-white border-[#1A5936] hover:bg-[#134a2c]'
    : isOfficer
      ? 'bg-[#F8FAFC] text-[#0F2137] border-slate-300 hover:border-[#15803D]'
      : isSk
        ? 'bg-[#F0FDF4] text-[#0F2137] border-emerald-200 hover:border-[#15803D]'
        : 'bg-white text-[#0F2137] border-slate-200 hover:border-[#15803D]';

  const selectedRing = selected ? 'ring-2 ring-[#15803D] ring-offset-2' : '';

  return (
    <button
      type="button"
      onClick={() => onSelect(official)}
      className={`w-full text-left border rounded-lg p-4 transition-colors cursor-pointer ${frameClass} ${selectedRing}`}
    >
      <div className="flex items-center gap-3.5">
        <AuthImage
          src={official.photoUrl}
          alt={official.fullName || official.position}
          initials={initialsOf(official.fullName)}
          className={`${
            isApex ? 'w-14 h-14 text-base border-white/25' : 'w-11 h-11 text-xs border-slate-200'
          } rounded-md border shrink-0`}
        />
        <div className="min-w-0 flex-1">
          <p
            className={`text-[11px] font-medium truncate ${
              isApex ? 'text-emerald-200' : 'text-[#15803D]'
            }`}
          >
            {official.position}
          </p>
          <p
            className={`font-display font-bold leading-snug truncate mt-0.5 ${
              isApex ? 'text-base text-white' : 'text-sm text-[#0F2137]'
            }`}
          >
            {honorific(official.position)}
            {official.fullName}
          </p>
          <p
            className={`text-[11px] truncate mt-0.5 ${
              isApex ? 'text-emerald-100/80' : 'text-slate-500'
            }`}
          >
            {official.committee || 'General Administration'}
          </p>
        </div>
      </div>
      <div
        className={`mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] font-mono tabular-nums ${
          isApex
            ? 'border-white/15 text-emerald-100/75'
            : 'border-slate-100 text-slate-400'
        }`}
      >
        <span>{official.code}</span>
        <span>
          {official.resCode} · {official.status}
        </span>
      </div>
    </button>
  );
}

export function OrgChartModule({ activeRole, onOpenRoster }: OrgChartModuleProps) {
  const { settings } = useSystemSettings();
  const [officials, setOfficials] = useState<StaffOfficial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [selected, setSelected] = useState<StaffOfficial | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<StaffOfficial[]>('/api/officials')
      .then((rows) => {
        if (active) setOfficials(rows);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load organizational chart.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(
    () => (includeInactive ? officials : officials.filter((o) => o.status === 'Active')),
    [officials, includeInactive]
  );

  const punong = visible.filter((o) => o.position === 'Punong Barangay');
  const secretary = visible.filter((o) => o.position === 'Barangay Secretary');
  const treasurer = visible.filter((o) => o.position === 'Barangay Treasurer');
  const kagawads = visible.filter((o) => o.position === 'Barangay Kagawad');
  const skChair = visible.filter((o) => o.position === 'SK Chairman');
  const others = visible.filter(
    (o) =>
      ![
        'Punong Barangay',
        'Barangay Secretary',
        'Barangay Treasurer',
        'Barangay Kagawad',
        'SK Chairman',
      ].includes(o.position)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Resident Information System · Sangguniang Barangay Structure (RA 7160)
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Barangay Organizational Chart
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-md cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="rounded border-slate-300 text-[#15803D] focus:ring-[#15803D]"
            />
            Show inactive
          </label>
          {onOpenRoster && (
            <button
              type="button"
              onClick={onOpenRoster}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              {activeRole === 'Admin' ? 'Manage Staff & Officials' : 'View Roster Table'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Org Chart
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Printable Chart Canvas */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 lg:p-10 print-surface">
        {/* Institutional Letterhead inside chart */}
        <div className="flex flex-col items-center text-center pb-8 border-b border-slate-200">
          <BarangaySeal className="w-14 h-14 mb-3" />
          <p className="text-xs text-slate-500">
            Republic of the Philippines · Province of {settings.province} · Municipality of {settings.municipality}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F2137] mt-1">
            {settings.barangayName} — Sangguniang Barangay & Staff Officials
          </h2>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {visible.length} {includeInactive ? 'total' : 'active'} official
            {visible.length === 1 ? '' : 's'} displayed · Click any card to inspect details
          </p>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">
            Loading barangay organizational chart...
          </div>
        ) : visible.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No barangay officials found. Use Staff & Officials to appoint council members.
          </div>
        ) : (
          <div className="mt-10 flex flex-col items-center">
            {/* TIER 1: PUNONG BARANGAY */}
            <div className="w-full max-w-sm">
              <p className="text-[11px] font-medium text-slate-500 text-center mb-2">
                Office of the Chief Executive
              </p>
              {punong.length > 0 ? (
                <div className="space-y-3">
                  {punong.map((off) => (
                    <OrgNodeCard
                      key={off.code}
                      official={off}
                      variant="apex"
                      selected={selected?.code === off.code}
                      onSelect={setSelected}
                    />
                  ))}
                </div>
              ) : (
                <div className="border border-dashed border-slate-300 rounded-lg p-5 text-center text-xs text-slate-500">
                  Punong Barangay seat vacant
                </div>
              )}
            </div>

            {/* Vertical spine down from Punong Barangay */}
            <div className="w-px h-8 bg-slate-300" aria-hidden="true" />

            {/* TIER 2: APPOINTED ADMINISTRATIVE OFFICERS (Secretary & Treasurer) */}
            <div className="w-full max-w-4xl">
              <div className="hidden md:block relative h-px bg-slate-300 mx-[24%]" aria-hidden="true">
                <span className="absolute left-0 top-0 w-px h-5 bg-slate-300" />
                <span className="absolute right-0 top-0 w-px h-5 bg-slate-300" />
                <span className="absolute left-1/2 -translate-x-1/2 top-0 w-px h-full bg-slate-300" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:pt-5">
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-slate-500 text-center">
                    Office of the Barangay Secretary
                  </p>
                  {secretary.length > 0 ? (
                    secretary.map((off) => (
                      <OrgNodeCard
                        key={off.code}
                        official={off}
                        variant="officer"
                        selected={selected?.code === off.code}
                        onSelect={setSelected}
                      />
                    ))
                  ) : (
                    <div className="border border-dashed border-slate-300 rounded-lg p-4 text-center text-xs text-slate-400">
                      Vacant — Barangay Secretary
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-slate-500 text-center">
                    Office of the Barangay Treasurer
                  </p>
                  {treasurer.length > 0 ? (
                    treasurer.map((off) => (
                      <OrgNodeCard
                        key={off.code}
                        official={off}
                        variant="officer"
                        selected={selected?.code === off.code}
                        onSelect={setSelected}
                      />
                    ))
                  ) : (
                    <div className="border border-dashed border-slate-300 rounded-lg p-4 text-center text-xs text-slate-400">
                      Vacant — Barangay Treasurer
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Vertical spine to Legislative Council */}
            <div className="w-px h-10 bg-slate-300" aria-hidden="true" />

            {/* TIER 3: SANGGUNIANG BARANGAY (KAGAWADS) */}
            <div className="w-full">
              <div className="flex items-center justify-center gap-3 mb-4">
                <span className="h-px flex-1 max-w-[160px] bg-slate-300" aria-hidden="true" />
                <p className="text-xs font-semibold text-[#0F2137] whitespace-nowrap">
                  Sangguniang Barangay Members (Kagawads · {kagawads.length})
                </p>
                <span className="h-px flex-1 max-w-[160px] bg-slate-300" aria-hidden="true" />
              </div>

              {kagawads.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {kagawads.map((off) => (
                    <OrgNodeCard
                      key={off.code}
                      official={off}
                      variant="kagawad"
                      selected={selected?.code === off.code}
                      onSelect={setSelected}
                    />
                  ))}
                </div>
              ) : (
                <div className="max-w-md mx-auto border border-dashed border-slate-300 rounded-lg p-4 text-center text-xs text-slate-400">
                  No active Barangay Kagawads assigned
                </div>
              )}
            </div>

            {/* Vertical spine to Ex-Officio SK Chairman */}
            <div className="w-px h-10 bg-slate-300" aria-hidden="true" />

            {/* TIER 4: SK CHAIRMAN (EX-OFFICIO YOUTH COUNCIL) */}
            <div className="w-full max-w-sm">
              <p className="text-[11px] font-medium text-slate-500 text-center mb-2">
                Sangguniang Kabataan (Ex-Officio Member)
              </p>
              {skChair.length > 0 ? (
                <div className="space-y-3">
                  {skChair.map((off) => (
                    <OrgNodeCard
                      key={off.code}
                      official={off}
                      variant="sk"
                      selected={selected?.code === off.code}
                      onSelect={setSelected}
                    />
                  ))}
                </div>
              ) : (
                <div className="border border-dashed border-slate-300 rounded-lg p-4 text-center text-xs text-slate-400">
                  Vacant — SK Chairman
                </div>
              )}
            </div>

            {/* TIER 5: OTHER APPOINTED BARANGAY OFFICIALS (if any) */}
            {others.length > 0 && (
              <>
                <div className="w-px h-10 bg-slate-300" aria-hidden="true" />
                <div className="w-full">
                  <div className="flex items-center justify-center gap-3 mb-4">
                    <span className="h-px flex-1 max-w-[160px] bg-slate-300" aria-hidden="true" />
                    <p className="text-xs font-semibold text-[#0F2137] whitespace-nowrap">
                      Auxiliary & Special Appointments ({others.length})
                    </p>
                    <span className="h-px flex-1 max-w-[160px] bg-slate-300" aria-hidden="true" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {others.map((off) => (
                      <OrgNodeCard
                        key={off.code}
                        official={off}
                        variant="default"
                        selected={selected?.code === off.code}
                        onSelect={setSelected}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Selected Official Detail Strip */}
      {selected && (
        <div className="no-print bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <AuthImage
              src={selected.photoUrl}
              alt={selected.fullName || selected.position}
              initials={initialsOf(selected.fullName)}
              className="w-12 h-12 rounded-md border border-slate-200 text-sm shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#15803D]">{selected.position}</p>
              <h3 className="font-display text-base font-bold text-[#0F2137] truncate">
                {honorific(selected.position)}
                {selected.fullName}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {selected.code} · Resident {selected.resCode}
                {selected.committee ? ` · ${selected.committee}` : ''} · {selected.status}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {onOpenRoster && activeRole === 'Admin' && (
              <button
                type="button"
                onClick={onOpenRoster}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer whitespace-nowrap"
              >
                Edit in Roster
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="p-2 text-slate-400 hover:text-[#0F2137] cursor-pointer"
              aria-label="Close official details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
