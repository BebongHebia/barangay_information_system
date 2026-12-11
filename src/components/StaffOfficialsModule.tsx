import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Edit2, GitFork, Plus, Printer, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import { OFFICIAL_POSITIONS, type Resident, type StaffOfficial, type UserRole } from '../types';
import { AuthImage } from './AuthImage';
import { BarangaySeal } from './BarangaySeal';

interface StaffOfficialsModuleProps {
  activeRole: UserRole;
  compactHeader?: boolean;
  onOpenOrgChart?: () => void;
}

const DEFAULT_COMMITTEES: Record<string, string> = {
  'Punong Barangay': 'Executive & Governance',
  'Barangay Kagawad': 'Peace, Order & Public Safety',
  'SK Chairman': 'Youth & Sports Development',
  'Barangay Secretary': 'Records, Ordinances & Council Minutes',
  'Barangay Treasurer': 'Treasury, Collections & Disbursements',
};

function honorificPrefix(position: string): string {
  if (
    position === 'Punong Barangay' ||
    position === 'Barangay Kagawad' ||
    position === 'SK Chairman'
  ) {
    return 'Hon. ';
  }
  return '';
}

function getInitials(name?: string): string {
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

export function StaffOfficialsModule({
  activeRole,
  compactHeader,
  onOpenOrgChart,
}: StaffOfficialsModuleProps) {
  const { settings } = useSystemSettings();
  const [officials, setOfficials] = useState<StaffOfficial[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [posFilter, setPosFilter] = useState<string>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState({
    resCode: '',
    position: 'Barangay Kagawad' as string,
    customPosition: '',
    committee: '',
    status: 'Active' as 'Active' | 'Inactive',
  });

  const isAdmin = activeRole === 'Admin';

  async function loadAll() {
    setLoading(true);
    try {
      const [oRows, rRows] = await Promise.all([
        apiFetch<StaffOfficial[]>('/api/officials'),
        isAdmin ? apiFetch<Resident[]>('/api/residents') : Promise.resolve([] as Resident[]),
      ]);
      setOfficials(oRows);
      setResidents(rRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load barangay officials.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [isAdmin]);

  const counts = useMemo(() => {
    const active = officials.filter((o) => o.status === 'Active');
    return {
      total: active.length,
      punong: active.filter((o) => o.position === 'Punong Barangay').length,
      kagawad: active.filter((o) => o.position === 'Barangay Kagawad').length,
      sk: active.filter((o) => o.position === 'SK Chairman').length,
      secretary: active.filter((o) => o.position === 'Barangay Secretary').length,
      treasurer: active.filter((o) => o.position === 'Barangay Treasurer').length,
    };
  }, [officials]);

  const filtered = useMemo(() => {
    if (posFilter === 'All') return officials;
    return officials.filter((o) => o.position === posFilter);
  }, [officials, posFilter]);

  const punongBarangay = officials.find(
    (o) => o.position === 'Punong Barangay' && o.status === 'Active'
  );
  const executiveStaff = officials.filter(
    (o) =>
      o.status === 'Active' &&
      (o.position === 'SK Chairman' ||
        o.position === 'Barangay Secretary' ||
        o.position === 'Barangay Treasurer')
  );
  const kagawads = officials.filter(
    (o) => o.status === 'Active' && o.position === 'Barangay Kagawad'
  );

  function openCreate() {
    setEditingCode(null);
    setForm({
      resCode: residents[0]?.code || '',
      position: 'Barangay Kagawad',
      customPosition: '',
      committee: DEFAULT_COMMITTEES['Barangay Kagawad'],
      status: 'Active',
    });
    setModalOpen(true);
  }

  function openEdit(off: StaffOfficial) {
    setEditingCode(off.code);
    const isStandard = (OFFICIAL_POSITIONS as readonly string[]).includes(off.position);
    setForm({
      resCode: off.resCode,
      position: isStandard ? off.position : 'Other',
      customPosition: isStandard ? '' : off.position,
      committee: off.committee || '',
      status: off.status,
    });
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError('');
    const finalPosition =
      form.position === 'Other' ? form.customPosition.trim() : form.position;
    if (!finalPosition) {
      setError('Please enter an official position title.');
      return;
    }
    try {
      const payload = {
        resCode: form.resCode,
        position: finalPosition,
        committee: form.committee.trim(),
        status: form.status,
      };
      if (editingCode) {
        await apiFetch(`/api/officials/${encodeURIComponent(editingCode)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setNotice(`Updated official record ${editingCode}.`);
      } else {
        await apiFetch('/api/officials', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(`Appointed ${finalPosition} to the Sangguniang Barangay roster.`);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save official record.');
    }
  }

  async function handleToggleStatus(off: StaffOfficial) {
    try {
      const next = off.status === 'Active' ? 'Inactive' : 'Active';
      await apiFetch(`/api/officials/${encodeURIComponent(off.code)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setNotice(`${off.fullName} marked as ${next}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  async function handleDelete(off: StaffOfficial) {
    try {
      await apiFetch(`/api/officials/${encodeURIComponent(off.code)}`, { method: 'DELETE' });
      setNotice(`Removed ${off.fullName} (${off.position}) from the roster.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove official.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Sangguniang Barangay · Punong Barangay, Kagawads, SK Chairman, Secretary & Treasurer
          </p>
          <h1
            className={`font-display font-bold tracking-tight text-[#0F2137] mt-1 ${
              compactHeader ? 'text-xl' : 'text-2xl'
            }`}
          >
            Barangay Staff Officials
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenOrgChart && (
            <button
              type="button"
              onClick={onOpenOrgChart}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
            >
              <GitFork className="w-3.5 h-3.5" />
              Org Chart
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Roster
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Appoint Official
            </button>
          )}
        </div>
      </div>

      {/* Print-only letterhead */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-[#0F2137] pb-4 mb-6">
        <div className="flex items-center gap-3">
          <BarangaySeal className="w-12 h-12" />
          <div>
            <p className="text-xs text-slate-600">
              Republic of the Philippines · Province of {settings.province}
            </p>
            <h2 className="font-display text-lg font-bold text-[#0F2137]">
              Official Roster of {settings.barangayName}
            </h2>
            <p className="text-xs text-slate-600">Municipality of {settings.municipality}</p>
          </div>
        </div>
        <p className="text-xs font-mono text-slate-600 tabular-nums">
          Active Officials: {counts.total}
        </p>
      </div>

      {error && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Position Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { label: 'Punong Barangay', value: counts.punong },
          { label: 'Barangay Kagawad', value: counts.kagawad },
          { label: 'SK Chairman', value: counts.sk },
          { label: 'Barangay Secretary', value: counts.secretary },
          { label: 'Barangay Treasurer', value: counts.treasurer },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white border border-slate-200 rounded-lg px-4 py-3.5"
          >
            <p className="text-xs text-slate-500 truncate">{item.label}</p>
            <p className="font-display text-2xl font-bold text-[#0F2137] mt-1 tabular-nums">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Organizational Overview (only shown when viewing All) */}
      {posFilter === 'All' && !loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Punong Barangay */}
          <div className="lg:col-span-5 bg-[#0F2137] text-white border border-[#1E3A5F] rounded-lg p-6 flex flex-col justify-between">
            <div>
              <p className="text-xs text-emerald-200 font-medium">Head of the Barangay</p>
              {punongBarangay ? (
                <div className="mt-4 flex items-center gap-4">
                  <AuthImage
                    src={punongBarangay.photoUrl}
                    alt={punongBarangay.fullName || 'Punong Barangay'}
                    initials={getInitials(punongBarangay.fullName)}
                    className="w-16 h-16 rounded-md border border-white/20 text-lg"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-bold tracking-tight truncate">
                      Hon. {punongBarangay.fullName}
                    </h2>
                    <p className="text-sm text-slate-200 mt-0.5">{punongBarangay.position}</p>
                    <p className="text-xs text-slate-400 font-mono mt-1 tabular-nums">
                      {punongBarangay.code} · {punongBarangay.resCode}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-300">No active Punong Barangay assigned.</p>
              )}
            </div>
            {punongBarangay && (
              <div className="mt-6 pt-4 border-t border-white/15 flex items-center justify-between text-xs text-slate-300">
                <span>{punongBarangay.committee || 'Executive & Governance'}</span>
                <span className="text-emerald-300 font-medium">Primary Signatory</span>
              </div>
            )}
          </div>

          {/* Key Appointed & Ex-Officio Officers (SK Chairman, Secretary, Treasurer) */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="px-6 py-3.5 bg-slate-50 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#0F2137]">
                Executive & Ex-Officio Officers
              </h2>
              <span className="text-xs text-slate-500">SK Chairman · Secretary · Treasurer</span>
            </div>
            {executiveStaff.length === 0 ? (
              <p className="px-6 py-6 text-sm text-slate-500">
                No SK Chairman, Secretary, or Treasurer assigned yet.
              </p>
            ) : (
              executiveStaff.map((off) => (
                <div
                  key={off.code}
                  className="px-6 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AuthImage
                      src={off.photoUrl}
                      alt={off.fullName || off.position}
                      initials={getInitials(off.fullName)}
                      className="w-10 h-10 rounded-md border border-slate-200 text-xs"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F2137] truncate">
                        {honorificPrefix(off.position)}
                        {off.fullName}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {off.position}
                        {off.committee ? ` · ${off.committee}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                    {off.code}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Filter Bar & Full Roster Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="no-print px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {['All', ...OFFICIAL_POSITIONS].map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setPosFilter(pos)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  posFilter === pos
                    ? 'bg-white text-[#0F2137] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F2137]'
                }`}
              >
                {pos === 'Barangay Kagawad'
                  ? `Kagawad (${kagawads.length})`
                  : pos === 'Barangay Secretary'
                    ? 'Secretary'
                    : pos === 'Barangay Treasurer'
                      ? 'Treasurer'
                      : pos}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            Showing {filtered.length} of {officials.length} records
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6">Official Code</th>
                <th className="py-3 px-4">Official Name</th>
                <th className="py-3 px-4">Position</th>
                <th className="py-3 px-4">Committee / Office</th>
                <th className="py-3 px-4">Status</th>
                {isAdmin && <th className="no-print py-3 px-6 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-10 text-center text-xs text-slate-500">
                    Loading staff officials roster...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-10 text-center text-xs text-slate-500">
                    No barangay officials found for this position filter.
                  </td>
                </tr>
              ) : (
                filtered.map((off) => (
                  <tr key={off.code} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-6 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {off.code}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <AuthImage
                          src={off.photoUrl}
                          alt={off.fullName || off.code}
                          initials={getInitials(off.fullName)}
                          className="w-8 h-8 rounded border border-slate-200 text-[11px] no-print"
                        />
                        <div>
                          <div className="font-medium text-[#0F2137]">
                            {honorificPrefix(off.position)}
                            {off.fullName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                            {off.resCode}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#0F2137] whitespace-nowrap">
                      {off.position}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {off.committee || 'General Administration'}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          off.status === 'Active' ? 'text-[#15803D]' : 'text-slate-400'
                        }
                      >
                        {off.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="no-print py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => openEdit(off)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0F2137] cursor-pointer"
                            title="Edit official"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(off)}
                            className="text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            {off.status === 'Active' ? 'Set Inactive' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(off)}
                            className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                            title="Remove official"
                            aria-label={`Remove ${off.fullName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Official Modal (Admin only) */}
      {modalOpen && isAdmin && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                {editingCode ? `Edit Official (${editingCode})` : 'Appoint Barangay Official'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-[#0F2137] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Resident Record *
                </label>
                <select
                  required
                  value={form.resCode}
                  onChange={(e) => setForm({ ...form, resCode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {residents.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.lastName}, {r.firstName} ({r.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Position *</label>
                <select
                  required
                  value={form.position}
                  onChange={(e) => {
                    const nextPos = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      position: nextPos,
                      committee:
                        !editingCode && DEFAULT_COMMITTEES[nextPos]
                          ? DEFAULT_COMMITTEES[nextPos]
                          : prev.committee,
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {OFFICIAL_POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                  <option value="Other">Other Position...</option>
                </select>
              </div>
              {form.position === 'Other' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Custom Position Title *
                  </label>
                  <input
                    required
                    value={form.customPosition}
                    onChange={(e) => setForm({ ...form, customPosition: e.target.value })}
                    placeholder="e.g. Lupon Member, Chief Tanod"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Committee / Office Assignment
                </label>
                <input
                  value={form.committee}
                  onChange={(e) => setForm({ ...form, committee: e.target.value })}
                  placeholder="e.g. Health, Sanitation & Social Services"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer"
                >
                  {editingCode ? 'Save Changes' : 'Appoint Official'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
