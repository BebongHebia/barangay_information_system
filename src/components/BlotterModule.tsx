import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  Edit2,
  FileText,
  Gavel,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatDate } from '../lib/api';
import { triggerModalPrint } from '../lib/print';
import { useSystemSettings } from '../lib/settings';
import type { Complaint, ComplaintStatusLog, ComplaintSummon } from '../types';
import { BarangaySeal } from './BarangaySeal';

const STATUS_OPTIONS = [
  'Filed',
  'Action Taken',
  'Summon Served',
  'Discussed',
  'Escalated',
  'Resolved',
  'Dismissed',
] as const;

const SUMMON_ORDINALS = [
  '1st Summon',
  '2nd Summon',
  '3rd / Final Summon',
  'Re-Scheduled Mediation Summon',
] as const;

function formatHearingTime(raw: string): string {
  if (!raw) return '9:00 AM';
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return raw;
  const h = Number(match[1]);
  const m = match[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${suffix}`;
}

function defaultHearingDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return d.toISOString().slice(0, 10);
}

export function BlotterModule({ navSection }: { navSection?: 'all' | 'open' | 'resolved' }) {
  const { settings } = useSystemSettings();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [logs, setLogs] = useState<ComplaintStatusLog[]>([]);
  const [summons, setSummons] = useState<ComplaintSummon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>(navSection || 'all');

  useEffect(() => {
    if (navSection) setFilter(navSection);
  }, [navSection]);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState({
    complainant: '',
    respondent: '',
    issue: 'Noise Complaint',
    description: '',
    createdAt: new Date().toISOString().slice(0, 10),
  });

  // Add status update form
  const [logForm, setLogForm] = useState({
    status: 'Action Taken' as (typeof STATUS_OPTIONS)[number],
    actions: 'Action Taken',
    description: '',
  });

  // Issue Summon modal + printable Summon sheet
  const [summonModalOpen, setSummonModalOpen] = useState(false);
  const [summonSaving, setSummonSaving] = useState(false);
  const [summonForm, setSummonForm] = useState({
    summonNo: '1st Summon',
    hearingDate: defaultHearingDate(),
    hearingTime: '09:00',
    venue: '',
    presidingOfficial: '',
    notes: '',
    logAsStatus: true,
  });
  const [printSummon, setPrintSummon] = useState<ComplaintSummon | null>(null);

  // Verdict form
  const [verdictText, setVerdictText] = useState('');
  const [verdictStatus, setVerdictStatus] = useState<'Resolved' | 'Escalated' | 'Dismissed'>('Resolved');
  const [printVerdictOpen, setPrintVerdictOpen] = useState(false);

  // Close printable modals on Escape key
  useEffect(() => {
    if (!printSummon && !printVerdictOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPrintSummon(null);
        setPrintVerdictOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printSummon, printVerdictOpen]);

  async function loadCaseDetails(compCode: string) {
    const [lRows, sRows] = await Promise.all([
      apiFetch<ComplaintStatusLog[]>(`/api/complaints/${encodeURIComponent(compCode)}/logs`),
      apiFetch<ComplaintSummon[]>(`/api/complaints/${encodeURIComponent(compCode)}/summons`),
    ]);
    setLogs(lRows);
    setSummons(sRows);
  }

  async function loadComplaints(selectCode?: string | null) {
    setLoading(true);
    try {
      const rows = await apiFetch<Complaint[]>('/api/complaints');
      setComplaints(rows);
      const target = selectCode !== undefined ? selectCode : selectedCode || rows[0]?.compCode || null;
      setSelectedCode(target);
      if (target) {
        const current = rows.find((r) => r.compCode === target);
        setVerdictText(current?.verdict || '');
        await loadCaseDetails(target);
      } else {
        setLogs([]);
        setSummons([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load blotter records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadComplaints();
  }, []);

  async function selectComplaint(c: Complaint) {
    setSelectedCode(c.compCode);
    setVerdictText(c.verdict || '');
    try {
      await loadCaseDetails(c.compCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load case details.');
    }
  }

  async function saveComplaint(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (editingCode) {
        await apiFetch(`/api/complaints/${encodeURIComponent(editingCode)}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setNotice(`Updated blotter entry ${editingCode}.`);
        setModalOpen(false);
        await loadComplaints(editingCode);
      } else {
        const created = await apiFetch<Complaint>('/api/complaints', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setNotice(`Logged new complaint ${created.compCode}.`);
        setModalOpen(false);
        await loadComplaints(created.compCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save complaint.');
    }
  }

  async function deleteComplaint(compCode: string) {
    try {
      await apiFetch(`/api/complaints/${encodeURIComponent(compCode)}`, { method: 'DELETE' });
      setNotice(`Deleted blotter record ${compCode}.`);
      await loadComplaints(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete complaint.');
    }
  }

  async function addStatusUpdate(e: FormEvent) {
    e.preventDefault();
    if (!selectedCode) return;
    setError('');
    try {
      await apiFetch(`/api/complaints/${encodeURIComponent(selectedCode)}/status`, {
        method: 'POST',
        body: JSON.stringify(logForm),
      });
      setLogForm({ status: 'Summon Served', actions: 'Summon Served', description: '' });
      setNotice(`Recorded case progress update on ${selectedCode}.`);
      await loadComplaints(selectedCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log status update.');
    }
  }

  function openCreateSummon() {
    const nextOrdinal =
      summons.length === 0
        ? '1st Summon'
        : summons.length === 1
          ? '2nd Summon'
          : '3rd / Final Summon';
    setSummonForm({
      summonNo: nextOrdinal,
      hearingDate: defaultHearingDate(),
      hearingTime: '09:00',
      venue: `${settings.barangayName} Hall — Lupon Session Room`,
      presidingOfficial: settings.punongBarangay,
      notes: 'Both parties are advised to bring any supporting documents, witnesses, and a valid government or barangay ID.',
      logAsStatus: true,
    });
    setSummonModalOpen(true);
  }

  async function submitSummon(e: FormEvent) {
    e.preventDefault();
    if (!selectedCode) return;
    setError('');
    setSummonSaving(true);
    try {
      const created = await apiFetch<ComplaintSummon>(
        `/api/complaints/${encodeURIComponent(selectedCode)}/summons`,
        {
          method: 'POST',
          body: JSON.stringify(summonForm),
        }
      );
      setSummonModalOpen(false);
      setNotice(`Issued ${created.summonNo} (${created.summonCode}) scheduled for ${formatDate(created.hearingDate)}.`);
      await loadComplaints(selectedCode);
      setPrintSummon(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create summon.');
    } finally {
      setSummonSaving(false);
    }
  }

  async function saveVerdict(e: FormEvent) {
    e.preventDefault();
    if (!selectedCode) return;
    setError('');
    try {
      await apiFetch(`/api/complaints/${encodeURIComponent(selectedCode)}/verdict`, {
        method: 'POST',
        body: JSON.stringify({ verdict: verdictText, status: verdictStatus }),
      });
      setNotice(`Official verdict saved for ${selectedCode}.`);
      await loadComplaints(selectedCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record verdict.');
    }
  }

  const filtered = complaints.filter((c) => {
    if (filter === 'open') return !['Resolved', 'Dismissed'].includes(c.status);
    if (filter === 'resolved') return ['Resolved', 'Dismissed'].includes(c.status);
    return true;
  });

  const selected = complaints.find((c) => c.compCode === selectedCode) || null;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Sub-System 03 · Katarungang Pambarangay, Summons & Dispute Tracking
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Incident & Blotter Management
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingCode(null);
            setForm({
              complainant: '',
              respondent: '',
              issue: 'Noise Complaint',
              description: '',
              createdAt: new Date().toISOString().slice(0, 10),
            });
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Complaint / Incident
        </button>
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

      <div className="no-print inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        {(
          [
            ['all', `All Cases (${complaints.length})`],
            [
              'open',
              `Active (${complaints.filter((c) => !['Resolved', 'Dismissed'].includes(c.status)).length})`,
            ],
            [
              'resolved',
              `Resolved / Closed (${complaints.filter((c) => ['Resolved', 'Dismissed'].includes(c.status)).length})`,
            ],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
              filter === k ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Panel: List of Incident and Blotter */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F2137]">
                List of Incident and Blotter
              </h2>
              <p className="text-[11px] text-slate-500">
                Respondent vs. Complainant · Nature of Complaint
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
              {filtered.length}
            </span>
          </div>

          <div className="divide-y divide-slate-200 max-h-[740px] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-xs text-slate-500 text-center">Loading blotter registry...</p>
            ) : filtered.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">No cases match this filter.</p>
            ) : (
              filtered.map((c) => {
                const isSelected = c.compCode === selectedCode;
                const isClosed = c.status === 'Resolved' || c.status === 'Dismissed';
                return (
                  <button
                    key={c.compCode}
                    type="button"
                    onClick={() => selectComplaint(c)}
                    className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/75' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-500">{c.compCode}</span>
                      <span className={`font-semibold ${isClosed ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                        {c.status}
                      </span>
                    </div>
                    {/* Main title: Respondent and Complainant */}
                    <h3 className="font-display font-bold text-sm text-[#0F2137] mt-1 leading-snug">
                      {c.respondent}{' '}
                      <span className="font-normal text-slate-400">vs.</span>{' '}
                      {c.complainant}
                    </h3>
                    {/* Subtitle: Nature of Complaint */}
                    <p className="text-xs font-medium text-slate-600 mt-0.5 truncate">
                      {c.issue}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 mt-1.5 tabular-nums">
                      Filed {formatDate(c.createdAt)} · {c.daysElapsed ?? 0} day
                      {(c.daysElapsed ?? 0) === 1 ? '' : 's'} elapsed
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Panel: Case Details, Summons, Action Tracking & Verdict */}
        <div className="lg:col-span-7 space-y-6">
          {selected ? (
            <>
              {/* Panel 1: Complaint & Case Details */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-600">
                    Complaint & Case Details
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {selected.compCode}
                  </span>
                </div>

                <div className="p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        Filed {formatDate(selected.createdAt)} · {selected.daysElapsed ?? 0} days elapsed ·{' '}
                        <strong
                          className={
                            selected.status === 'Resolved' ? 'text-[#15803D]' : 'text-[#B45309]'
                          }
                        >
                          {selected.status}
                        </strong>
                      </p>
                      <h2 className="font-display text-xl font-bold text-[#0F2137] mt-1">
                        {selected.respondent}{' '}
                        <span className="font-normal text-slate-400">vs.</span>{' '}
                        {selected.complainant}
                      </h2>
                      <p className="text-sm text-slate-600 mt-0.5">
                        Nature of Complaint: <strong className="text-[#0F2137]">{selected.issue}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={openCreateSummon}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        Create Summon
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCode(selected.compCode);
                          setForm({
                            complainant: selected.complainant,
                            respondent: selected.respondent,
                            issue: selected.issue,
                            description: selected.description,
                            createdAt: selected.createdAt.slice(0, 10),
                          });
                          setModalOpen(true);
                        }}
                        className="p-2 text-slate-500 hover:text-[#0F2137] border border-slate-200 rounded-md cursor-pointer"
                        title="Edit complaint"
                        aria-label="Edit complaint"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteComplaint(selected.compCode)}
                        className="p-2 text-slate-500 hover:text-[#B91C1C] border border-slate-200 rounded-md cursor-pointer"
                        title="Delete complaint"
                        aria-label="Delete complaint"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Respondent</p>
                      <p className="font-semibold text-[#0F2137] mt-0.5">{selected.respondent}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Complainant</p>
                      <p className="font-semibold text-[#0F2137] mt-0.5">{selected.complainant}</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">Incident Narrative / Filed Statement</p>
                    <p className="text-sm text-slate-700 leading-relaxed mt-1 whitespace-pre-wrap">
                      {selected.description}
                    </p>
                  </div>
                </div>
              </section>

              {/* Panel 2: Issued Barangay Summons (KP Form No. 9) */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-[#991B1B]" />
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-600">
                      Issued Summons ({summons.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateSummon}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#991B1B] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Issue New Summon
                  </button>
                </div>

                <div className="p-6">
                  {summons.length === 0 ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
                      <span>
                        No barangay summon has been issued for this complaint yet. Generate a
                        templated KP Form No. 9 summon with hearing date and nature of complaint.
                      </span>
                      <button
                        type="button"
                        onClick={openCreateSummon}
                        className="px-3.5 py-2 font-semibold text-[#991B1B] border border-rose-200 hover:bg-rose-50 rounded-md whitespace-nowrap cursor-pointer shrink-0"
                      >
                        Create 1st Summon
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                      {summons.map((s) => (
                        <div
                          key={s.summonCode}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-semibold text-[#0F2137]">
                              {s.summonNo}{' '}
                              <span className="font-mono font-normal text-slate-400">
                                · {s.summonCode}
                              </span>
                            </p>
                            <p className="text-slate-600 tabular-nums">
                              Hearing: <strong className="text-[#0F2137]">{formatDate(s.hearingDate)}</strong> at{' '}
                              <strong className="text-[#0F2137]">{formatHearingTime(s.hearingTime)}</strong> · {s.venue}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Issued {formatDate(s.issuedAt)} by {s.issuedBy}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPrintSummon(s)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#1D4ED8] border border-blue-200 hover:bg-blue-50 rounded-md whitespace-nowrap cursor-pointer shrink-0"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            View / Print Summon
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Panel 3: Chronological Action / Status Timeline */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3 bg-slate-50 border-b border-slate-200">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-600">
                    Action Taken & Case Tracking ({logs.length})
                  </h3>
                </div>
                <div className="p-6 space-y-5">
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {logs.map((log, idx) => (
                      <div key={log.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                        <div>
                          <p className="font-semibold text-[#0F2137]">
                            {idx + 1}. {log.actions} ·{' '}
                            <span className="text-[#1D4ED8]">{log.status}</span>
                          </p>
                          {log.description && <p className="text-slate-600 mt-1">{log.description}</p>}
                          <p className="text-slate-400 mt-1">Logged by {log.loggedBy}</p>
                        </div>
                        <span className="font-mono text-slate-400 whitespace-nowrap tabular-nums">
                          {formatDate(log.loggedAt)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={addStatusUpdate}
                    className="space-y-3 pt-2 border-t border-slate-200 text-xs"
                  >
                    <p className="font-semibold text-[#0F2137]">Append Progress Entry</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={logForm.status}
                        onChange={(e) => {
                          const val = e.target.value as (typeof STATUS_OPTIONS)[number];
                          setLogForm({ ...logForm, status: val, actions: val });
                        }}
                        className="px-3 py-2 border border-slate-300 rounded-md bg-white"
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        placeholder="Action label (e.g. 2nd Summon Served)"
                        value={logForm.actions}
                        onChange={(e) => setLogForm({ ...logForm, actions: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-md"
                      />
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Details of action taken, tanod patrol, or mediation discussion..."
                      value={logForm.description}
                      onChange={(e) => setLogForm({ ...logForm, description: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md cursor-pointer"
                    >
                      Log Status Update
                    </button>
                  </form>
                </div>
              </section>

              {/* Panel 4: Official Verdict / Settlement Panel */}
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Gavel className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-600">
                      Official Verdict / Amicable Settlement
                    </h3>
                  </div>
                  {selected.verdict && (
                    <button
                      type="button"
                      onClick={() => setPrintVerdictOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#1D4ED8] bg-white border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Verdict Sheet
                    </button>
                  )}
                </div>

                <form onSubmit={saveVerdict} className="p-6 space-y-3 text-xs">
                  <textarea
                    rows={4}
                    required
                    minLength={5}
                    placeholder="Enter the Lupon Tagapamayapa decision, settlement terms, restitution schedule, or escalation order..."
                    value={verdictText}
                    onChange={(e) => setVerdictText(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">Final Disposition:</span>
                      <select
                        value={verdictStatus}
                        onChange={(e) =>
                          setVerdictStatus(
                            e.target.value as 'Resolved' | 'Escalated' | 'Dismissed'
                          )
                        }
                        className="px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                      >
                        <option value="Resolved">Resolved (Amicable Settlement)</option>
                        <option value="Escalated">Escalated (CFA to Municipal Court)</option>
                        <option value="Dismissed">Dismissed</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                    >
                      Record Official Verdict
                    </button>
                  </div>
                  {selected.verdictDate && (
                    <p className="text-[11px] text-slate-400 font-mono">
                      Last verdict recorded: {formatDate(selected.verdictDate)}
                    </p>
                  )}
                </form>
              </section>
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
              Select a blotter case from the List of Incident and Blotter to view details, issue summons, and record verdicts.
            </div>
          )}
        </div>
      </div>

      {/* ADD / EDIT COMPLAINT MODAL */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                {editingCode ? `Edit Complaint (${editingCode})` : 'Log New Complaint / Incident'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveComplaint} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Complainant *</label>
                  <input
                    required
                    value={form.complainant}
                    onChange={(e) => setForm({ ...form, complainant: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Respondent *</label>
                  <input
                    required
                    value={form.respondent}
                    onChange={(e) => setForm({ ...form, respondent: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Nature of Complaint / Issue *
                  </label>
                  <input
                    required
                    value={form.issue}
                    onChange={(e) => setForm({ ...form, issue: e.target.value })}
                    placeholder="e.g. Noise Complaint, Boundary Dispute"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date Filed *</label>
                  <input
                    type="date"
                    required
                    value={form.createdAt}
                    onChange={(e) => setForm({ ...form, createdAt: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Incident Description *
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={5}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  {editingCode ? 'Save Changes' : 'Log Blotter Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE / ISSUE SUMMON MODAL */}
      {summonModalOpen && selected && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-[#0F2137]">
                  Create Barangay Summon (KP Form No. 9)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Auto-filled from Case {selected.compCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSummonModalOpen(false)}
                className="cursor-pointer text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitSummon} className="p-6 space-y-4 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <p className="text-[11px] text-slate-500">
                  Filed Complaint Summary
                </p>
                <p className="font-semibold text-[#0F2137]">
                  {selected.respondent} (Respondent) vs. {selected.complainant} (Complainant)
                </p>
                <p className="text-slate-600">
                  Nature of Complaint: <strong>{selected.issue}</strong> · Filed {formatDate(selected.createdAt)}
                </p>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Summon Notice Type *</label>
                <select
                  value={summonForm.summonNo}
                  onChange={(e) => setSummonForm({ ...summonForm, summonNo: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {SUMMON_ORDINALS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Date to be Discussed *
                  </label>
                  <input
                    type="date"
                    required
                    value={summonForm.hearingDate}
                    onChange={(e) => setSummonForm({ ...summonForm, hearingDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Hearing Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={summonForm.hearingTime}
                    onChange={(e) => setSummonForm({ ...summonForm, hearingTime: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Venue / Location *</label>
                <input
                  required
                  value={summonForm.venue}
                  onChange={(e) => setSummonForm({ ...summonForm, venue: e.target.value })}
                  placeholder="e.g. Barangay Hall — Lupon Session Room"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Presiding Official / Lupon Chair
                </label>
                <input
                  value={summonForm.presidingOfficial}
                  onChange={(e) =>
                    setSummonForm({ ...summonForm, presidingOfficial: e.target.value })
                  }
                  placeholder={settings.punongBarangay}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Additional Instructions / Remarks
                </label>
                <textarea
                  rows={2}
                  value={summonForm.notes}
                  onChange={(e) => setSummonForm({ ...summonForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={summonForm.logAsStatus}
                  onChange={(e) =>
                    setSummonForm({ ...summonForm, logAsStatus: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Also record &ldquo;Summon Served&rdquo; in case timeline</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setSummonModalOpen(false)}
                  className="px-4 py-2 text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={summonSaving}
                  className="px-5 py-2 font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {summonSaving ? 'Generating...' : 'Generate & Preview Summon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE OFFICIAL SUMMON (KP FORM NO. 9) */}
      {printSummon && selected && (
        <div
          className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/60 flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrintSummon(null);
          }}
        >
          <div className="bg-white rounded-lg max-w-3xl w-full shadow-xl print-surface my-auto overflow-hidden">
            <div className="no-print sticky top-0 z-10 bg-white px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#0F2137]">
                Official Summon Preview · {printSummon.summonCode} ({printSummon.summonNo})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerModalPrint()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Summon
                </button>
                <button
                  type="button"
                  onClick={() => setPrintSummon(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
              </div>
            </div>

            <div className="p-8 sm:p-12">
              <div className="border-2 border-[#0F2137] p-8 space-y-6">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#0F2137]">
                  <BarangaySeal className="w-16 h-16 shrink-0" />
                  <div className="text-center flex-1">
                    <p className="text-[11px] font-mono text-slate-500">KP FORM NO. 9</p>
                    <p className="text-xs text-slate-600">
                      Republic of the Philippines · Province of {settings.province}
                    </p>
                    <p className="text-xs text-slate-600">
                      Municipality of {settings.municipality} · {settings.barangayName}
                    </p>
                    <h2 className="font-display text-lg font-bold text-[#0F2137] mt-0.5">
                      OFFICE OF THE LUPONG TAGAPAMAYAPA
                    </h2>
                    {settings.address && (
                      <p className="text-[10px] text-slate-500">{settings.address}</p>
                    )}
                  </div>
                  <div className="w-16 shrink-0" />
                </div>

                {/* Case Header Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <p className="font-bold text-[#0F2137] text-sm">{selected.complainant}</p>
                    <p className="text-slate-500">Complainant/s</p>
                    <p className="text-slate-400 italic py-0.5">— against —</p>
                    <p className="font-bold text-[#0F2137] text-sm">{selected.respondent}</p>
                    <p className="text-slate-500">Respondent/s</p>
                  </div>
                  <div className="space-y-1.5 sm:border-l sm:border-slate-200 sm:pl-4 font-mono text-[11px]">
                    <p>
                      <span className="text-slate-500">Barangay Case No.:</span>{' '}
                      <strong className="text-[#0F2137]">{selected.compCode}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Summon Ref.:</span>{' '}
                      <strong className="text-[#0F2137]">{printSummon.summonCode}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Notice:</span>{' '}
                      <strong className="text-[#991B1B]">{printSummon.summonNo}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">For:</span>{' '}
                      <strong className="text-[#0F2137] font-sans">{selected.issue}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Date Filed:</span>{' '}
                      <span className="text-[#0F2137]">{formatDate(selected.createdAt)}</span>
                    </p>
                  </div>
                </div>

                <div className="text-center">
                  <h3 className="font-display text-2xl font-bold tracking-[0.18em] text-[#0F2137]">
                    S U M M O N S
                  </h3>
                </div>

                <div className="text-sm leading-7 text-slate-800 space-y-4">
                  <p>
                    <strong>TO: {selected.respondent.toUpperCase()}</strong> (Respondent)
                  </p>
                  <p className="indent-8">
                    You are hereby summoned to appear before me in person, together with your
                    witnesses, on{' '}
                    <strong className="text-[#0F2137]">
                      {formatDate(printSummon.hearingDate)}
                    </strong>{' '}
                    at{' '}
                    <strong className="text-[#0F2137]">
                      {formatHearingTime(printSummon.hearingTime)}
                    </strong>{' '}
                    at <strong className="text-[#0F2137]">{printSummon.venue}</strong>, then and
                    there to answer and discuss the complaint filed before this Office by{' '}
                    <strong className="text-[#0F2137]">{selected.complainant}</strong> on{' '}
                    <strong>{formatDate(selected.createdAt)}</strong> for the nature of complaint:{' '}
                    <strong className="text-[#0F2137]">{selected.issue}</strong>.
                  </p>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded text-xs leading-6">
                    <p className="font-semibold text-[#0F2137] mb-1">
                      Summary of Filed Complaint ({selected.issue}):
                    </p>
                    <p className="text-slate-700 whitespace-pre-wrap">{selected.description}</p>
                  </div>

                  {printSummon.notes && (
                    <p className="text-xs text-slate-600 italic">
                      <strong>Note / Instructions:</strong> {printSummon.notes}
                    </p>
                  )}

                  <p className="indent-8">
                    You are hereby warned that if you refuse or willfully fail to appear in
                    obedience to this summons, you may be barred from filing any counterclaim
                    arising from said complaint, and appropriate action may be taken pursuant to
                    Republic Act No. 7160 (Katarungang Pambarangay Law).
                  </p>

                  <p className="font-semibold text-[#0F2137]">
                    FAIL NOT or else face punishment as for indirect contempt of court.
                  </p>

                  <p className="text-xs text-slate-600 pt-2">
                    Issued this <strong>{formatDate(printSummon.issuedAt)}</strong> at{' '}
                    {settings.barangayName}, {settings.municipality}, {settings.province}.
                  </p>
                </div>

                <div className="pt-10 grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs items-end">
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <p className="font-semibold text-[#0F2137]">Proof of Service / Received By:</p>
                    <div className="pt-5 border-b border-slate-400" />
                    <p className="text-[11px] text-slate-500">
                      Signature over Printed Name & Date Received
                    </p>
                  </div>
                  <div className="text-center">
                    <div className="border-b border-[#0F2137] pb-1 font-display font-bold text-sm text-[#0F2137]">
                      {(printSummon.presidingOfficial || settings.punongBarangay).toUpperCase()}
                    </div>
                    <p className="text-slate-600 mt-1">Punong Barangay / Lupon Chairman</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="no-print px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                Press Esc or click Close to return to the case file
              </span>
              <button
                type="button"
                onClick={() => setPrintSummon(null)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close Summon
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE VERDICT SHEET */}
      {printVerdictOpen && selected && (
        <div
          className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/60 flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrintVerdictOpen(false);
          }}
        >
          <div className="bg-white rounded-lg max-w-3xl w-full shadow-xl print-surface my-auto overflow-hidden">
            <div className="no-print sticky top-0 z-10 bg-white px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#0F2137]">
                Lupon Verdict Sheet · {selected.compCode}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerModalPrint()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Verdict
                </button>
                <button
                  type="button"
                  onClick={() => setPrintVerdictOpen(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
              </div>
            </div>
            <div className="p-8 sm:p-10">
              <div className="border-2 border-[#0F2137] p-8 space-y-6">
                <div className="flex items-center justify-between pb-4 border-b border-[#0F2137]">
                  <BarangaySeal className="w-14 h-14 shrink-0" />
                  <div className="text-center flex-1">
                    <p className="text-xs text-slate-600">
                      Republic of the Philippines · Province of {settings.province}
                    </p>
                    <h2 className="font-display text-lg font-bold text-[#0F2137]">
                      OFFICE OF THE LUPONG TAGAPAMAYAPA
                    </h2>
                    <p className="text-xs text-slate-600">
                      {settings.barangayName}, Municipality of {settings.municipality}
                    </p>
                  </div>
                  <div className="w-14 shrink-0" />
                </div>
                <div className="text-center">
                  <h3 className="font-display text-xl font-bold text-[#0F2137]">
                    OFFICIAL VERDICT & SETTLEMENT RECORD
                  </h3>
                  <p className="font-mono text-xs text-slate-500 mt-1">
                    Barangay Case No.: {selected.compCode} · Disposition: {selected.status}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm border-y border-slate-200 py-4">
                  <div>
                    <p className="text-xs text-slate-500">Complainant</p>
                    <p className="font-semibold text-[#0F2137]">{selected.complainant}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Respondent</p>
                    <p className="font-semibold text-[#0F2137]">{selected.respondent}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Subject / Nature of Dispute</p>
                    <p className="text-[#0F2137]">{selected.issue}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Date Filed / Verdict Date</p>
                    <p className="font-mono text-xs text-[#0F2137]">
                      {formatDate(selected.createdAt)} → {formatDate(selected.verdictDate)}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-600">RESOLUTION / VERDICT TERMS:</p>
                  <p className="text-sm leading-7 text-slate-800 whitespace-pre-wrap">
                    {selected.verdict}
                  </p>
                </div>
                <div className="pt-12 grid grid-cols-3 gap-6 text-center text-xs">
                  <div>
                    <div className="border-b border-[#0F2137] pb-1 font-semibold">
                      {selected.complainant}
                    </div>
                    <p className="text-slate-500 mt-1">Complainant Signature</p>
                  </div>
                  <div>
                    <div className="border-b border-[#0F2137] pb-1 font-semibold">
                      {selected.respondent}
                    </div>
                    <p className="text-slate-500 mt-1">Respondent Signature</p>
                  </div>
                  <div>
                    <div className="border-b border-[#0F2137] pb-1 font-semibold">
                      {settings.punongBarangay.toUpperCase()}
                    </div>
                    <p className="text-slate-500 mt-1">Punong Barangay / Lupon Chair</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="no-print px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setPrintVerdictOpen(false)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close Verdict Sheet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
