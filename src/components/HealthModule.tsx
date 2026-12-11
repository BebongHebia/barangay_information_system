import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  FileHeart,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, calcAge, formatDate } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import type {
  BasicMedRec,
  HealthDirectoryRow,
  HospitalizationRecord,
  MaintenanceMed,
  Resident,
  VaccinationRecord,
} from '../types';
import { AuthImage } from './AuthImage';
import { BarangaySeal } from './BarangaySeal';

type HealthSection = 'all' | 'basic' | 'maintenance' | 'vaccination' | 'hospitalization';

interface HealthPayload {
  resident: Resident & { address?: string };
  basicMedRec: BasicMedRec;
  maintenance: MaintenanceMed[];
  vaccinationHistory: VaccinationRecord[];
  hospitalizationHistory: HospitalizationRecord[];
}

function isMeaningfulNote(value: string | null | undefined): boolean {
  const cleaned = (value || '').trim().toLowerCase();
  return Boolean(
    cleaned &&
      cleaned !== 'none' &&
      cleaned !== 'none reported' &&
      cleaned !== 'n/a' &&
      cleaned !== 'na' &&
      cleaned !== '—' &&
      cleaned !== '-'
  );
}

function getInitials(firstName: string, lastName: string): string {
  return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || 'R';
}

export function HealthModule({
  navSection = 'all',
}: {
  navSection?: HealthSection;
}) {
  const { settings } = useSystemSettings();
  const defaultFacility = `${settings.barangayName} Health Center`;

  const [directory, setDirectory] = useState<HealthDirectoryRow[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'flagged' | 'pwd' | 'meds'>('all');

  // When activeResCode is set, navigate to the dedicated Patient Medical Record page
  const [activeResCode, setActiveResCode] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [loadingPatient, setLoadingPatient] = useState(false);
  const [activeSection, setActiveSection] = useState<HealthSection>(navSection);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [basicForm, setBasicForm] = useState({
    allergies: '',
    chronicCondition: '',
    famMedHistory: '',
    currentMedication: '',
  });
  const [maintForm, setMaintForm] = useState({ medicine: '', medicationFor: '', dosage: '' });
  const [vaxForm, setVaxForm] = useState({
    dateVaccinated: new Date().toISOString().slice(0, 10),
    vaccine: '',
    dose: '1st Dose',
    administeredBy: defaultFacility,
  });
  const [hospForm, setHospForm] = useState({
    dateAdmit: new Date().toISOString().slice(0, 10),
    dateRelease: '',
    hospitalName: '',
    diagnosis: '',
  });

  useEffect(() => {
    setActiveSection(navSection);
  }, [navSection]);

  useEffect(() => {
    setVaxForm((prev) => ({
      ...prev,
      administeredBy: prev.administeredBy || defaultFacility,
    }));
  }, [defaultFacility]);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    try {
      const rows = await apiFetch<HealthDirectoryRow[]>('/api/health');
      setDirectory(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load health records directory.');
    } finally {
      setLoadingDirectory(false);
    }
  }, []);

  const loadPatient = useCallback(async (resCode: string) => {
    setLoadingPatient(true);
    setError('');
    try {
      const payload = await apiFetch<HealthPayload>(`/api/health/${encodeURIComponent(resCode)}`);
      setHealth(payload);
      setBasicForm({
        allergies: payload.basicMedRec.allergies || '',
        chronicCondition: payload.basicMedRec.chronicCondition || '',
        famMedHistory: payload.basicMedRec.famMedHistory || '',
        currentMedication: payload.basicMedRec.currentMedication || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load resident medical record.');
    } finally {
      setLoadingPatient(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  function openPatientRecord(resCode: string, section?: HealthSection) {
    setNotice('');
    setError('');
    setActiveResCode(resCode);
    setActiveSection(section || navSection || 'all');
    setVaxForm((prev) => ({ ...prev, administeredBy: defaultFacility }));
    loadPatient(resCode);
  }

  function backToDirectory() {
    setActiveResCode(null);
    setHealth(null);
    setNotice('');
    setError('');
    loadDirectory();
  }

  async function saveBasic(e: FormEvent) {
    e.preventDefault();
    if (!activeResCode) return;
    setError('');
    try {
      await apiFetch(`/api/health/${encodeURIComponent(activeResCode)}/basic`, {
        method: 'PUT',
        body: JSON.stringify(basicForm),
      });
      setNotice('Basic medical profile saved.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save basic medical profile.');
    }
  }

  async function addMaintenance(e: FormEvent) {
    e.preventDefault();
    if (!activeResCode) return;
    setError('');
    try {
      await apiFetch(`/api/health/${encodeURIComponent(activeResCode)}/maintenance`, {
        method: 'POST',
        body: JSON.stringify(maintForm),
      });
      setMaintForm({ medicine: '', medicationFor: '', dosage: '' });
      setNotice('Maintenance medication added.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add maintenance medication.');
    }
  }

  async function deleteMaintenance(id: number) {
    if (!activeResCode) return;
    try {
      await apiFetch(`/api/health/maintenance/${id}`, { method: 'DELETE' });
      setNotice('Maintenance medication removed.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete record.');
    }
  }

  async function addVaccination(e: FormEvent) {
    e.preventDefault();
    if (!activeResCode) return;
    setError('');
    try {
      await apiFetch(`/api/health/${encodeURIComponent(activeResCode)}/vaccinations`, {
        method: 'POST',
        body: JSON.stringify(vaxForm),
      });
      setVaxForm({
        dateVaccinated: new Date().toISOString().slice(0, 10),
        vaccine: '',
        dose: '1st Dose',
        administeredBy: defaultFacility,
      });
      setNotice('Vaccination record logged.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log vaccination.');
    }
  }

  async function deleteVaccination(id: number) {
    if (!activeResCode) return;
    try {
      await apiFetch(`/api/health/vaccinations/${id}`, { method: 'DELETE' });
      setNotice('Vaccination record removed.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete vaccination.');
    }
  }

  async function addHospitalization(e: FormEvent) {
    e.preventDefault();
    if (!activeResCode) return;
    setError('');
    try {
      await apiFetch(`/api/health/${encodeURIComponent(activeResCode)}/hospitalizations`, {
        method: 'POST',
        body: JSON.stringify(hospForm),
      });
      setHospForm({
        dateAdmit: new Date().toISOString().slice(0, 10),
        dateRelease: '',
        hospitalName: '',
        diagnosis: '',
      });
      setNotice('Hospitalization history logged.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log hospitalization.');
    }
  }

  async function deleteHospitalization(id: number) {
    if (!activeResCode) return;
    try {
      await apiFetch(`/api/health/hospitalizations/${id}`, { method: 'DELETE' });
      setNotice('Hospitalization record removed.');
      await loadPatient(activeResCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete hospitalization.');
    }
  }

  const stats = useMemo(() => {
    const flagged = directory.filter(
      (r) => isMeaningfulNote(r.allergies) || isMeaningfulNote(r.chronicCondition)
    ).length;
    const totalMeds = directory.reduce((sum, r) => sum + (r.maintenanceCount || 0), 0);
    const totalVax = directory.reduce((sum, r) => sum + (r.vaccinationCount || 0), 0);
    return { total: directory.length, flagged, totalMeds, totalVax };
  }, [directory]);

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return directory.filter((r) => {
      if (
        filterMode === 'flagged' &&
        !isMeaningfulNote(r.allergies) &&
        !isMeaningfulNote(r.chronicCondition)
      ) {
        return false;
      }
      if (filterMode === 'pwd' && !r.isPWD) return false;
      if (filterMode === 'meds' && (r.maintenanceCount || 0) === 0) return false;
      if (!q) return true;
      return `${r.firstName} ${r.middleName} ${r.lastName} ${r.code} ${r.bloodType} ${r.allergies} ${r.chronicCondition}`
        .toLowerCase()
        .includes(q);
    });
  }, [directory, filterMode, search]);

  // ========================= VIEW 2: DEDICATED PATIENT MEDICAL RECORD PAGE =========================
  if (activeResCode) {
    const res = health?.resident;
    const sectionTabs: Array<{ key: HealthSection; label: string }> = [
      { key: 'all', label: 'All Clinical Records' },
      { key: 'basic', label: 'Basic Medical Profile' },
      {
        key: 'maintenance',
        label: `Maintenance Meds (${health?.maintenance.length ?? 0})`,
      },
      {
        key: 'vaccination',
        label: `Vaccinations (${health?.vaccinationHistory.length ?? 0})`,
      },
      {
        key: 'hospitalization',
        label: `Hospitalizations (${health?.hospitalizationHistory.length ?? 0})`,
      },
    ];

    return (
      <div className="space-y-6">
        {/* Top Action & Breadcrumb Bar */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={backToDirectory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Health Table
            </button>
            <nav className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
              <button
                type="button"
                onClick={backToDirectory}
                className="hover:text-[#0F2137] cursor-pointer whitespace-nowrap"
              >
                Health Directory
              </button>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="font-mono font-semibold text-[#0F2137] truncate">
                {activeResCode}
              </span>
            </nav>
          </div>

          {health && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md whitespace-nowrap cursor-pointer shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Medical Record
            </button>
          )}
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

        {loadingPatient && !health ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
            Loading medical record for {activeResCode}...
          </div>
        ) : health && res ? (
          <div className="space-y-6 print-surface">
            {/* Print-only Barangay Health Center Letterhead */}
            <div className="hidden print:flex items-center justify-between border-b-2 border-[#0F2137] pb-4 mb-4">
              <div className="flex items-center gap-3">
                <BarangaySeal className="w-14 h-14 shrink-0" />
                <div>
                  <p className="text-xs text-slate-600">
                    Republic of the Philippines · Province of {settings.province} · Municipality of{' '}
                    {settings.municipality}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#0F2137]">
                    {settings.barangayName} Health Center
                  </h2>
                  <p className="text-xs text-slate-600">
                    Confidential Resident Medical Record Summary
                  </p>
                </div>
              </div>
              <p className="text-[11px] font-mono text-slate-600 tabular-nums">
                Printed {formatDate(new Date().toISOString())}
              </p>
            </div>

            {/* Patient Banner Card */}
            <section className="bg-white border border-slate-200 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <AuthImage
                  src={res.photoUrl}
                  alt={`${res.firstName} ${res.lastName}`}
                  initials={getInitials(res.firstName, res.lastName)}
                  className="w-16 h-20 rounded-md border border-slate-300 text-lg shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-mono text-[#0369A1] font-semibold">
                    Patient Record · {res.code} · {res.resType}
                    {res.isPWD ? ' · PWD' : ''}
                    {res.isIPMember ? ' · IP Member' : ''}
                  </p>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-0.5">
                    {res.firstName} {res.middleName} {res.lastName}
                  </h1>
                  {res.address && (
                    <p className="text-xs text-slate-500 mt-0.5">{res.address}</p>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0 tabular-nums">
                  <div>
                    <span className="block text-[11px] text-slate-400">Sex / Age</span>
                    <span className="font-semibold text-[#0F2137]">
                      {res.sex} · {calcAge(res.bday)} yrs
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400">Birthdate</span>
                    <span className="font-mono text-[#0F2137]">{formatDate(res.bday)}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400">Blood Type</span>
                    <span className="font-mono font-bold text-[#B91C1C]">
                      {res.bloodType || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-400">Height / Weight</span>
                    <span className="font-mono text-[#0F2137]">
                      {res.height || '—'} / {res.weight || '—'}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* In-page Section Switcher */}
            <div className="no-print flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200">
              {sectionTabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveSection(t.key)}
                  className={`px-3.5 py-2 text-xs rounded-t-md whitespace-nowrap cursor-pointer transition-colors border-b-2 ${
                    activeSection === t.key
                      ? 'border-[#0369A1] text-[#0369A1] font-semibold bg-sky-50/70'
                      : 'border-transparent text-slate-600 hover:text-[#0F2137]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* 1. basicMedRecs */}
            {(activeSection === 'all' || activeSection === 'basic') && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <form onSubmit={saveBasic} className="text-xs">
                  <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-sm font-bold text-[#0F2137]">
                        1. Basic Medical Profile
                      </h2>
                      {health.basicMedRec.updatedAt && (
                        <p className="text-[11px] text-slate-400 font-mono">
                          Last updated: {formatDate(health.basicMedRec.updatedAt)}
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="no-print px-4 py-1.5 font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-md cursor-pointer whitespace-nowrap"
                    >
                      Save Profile
                    </button>
                  </div>
                  <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Allergies</label>
                      <textarea
                        rows={3}
                        value={basicForm.allergies}
                        onChange={(e) => setBasicForm({ ...basicForm, allergies: e.target.value })}
                        placeholder="Drug / food allergies..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Chronic Conditions
                      </label>
                      <textarea
                        rows={3}
                        value={basicForm.chronicCondition}
                        onChange={(e) =>
                          setBasicForm({ ...basicForm, chronicCondition: e.target.value })
                        }
                        placeholder="Hypertension, diabetes, asthma..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Family Medical History
                      </label>
                      <textarea
                        rows={3}
                        value={basicForm.famMedHistory}
                        onChange={(e) =>
                          setBasicForm({ ...basicForm, famMedHistory: e.target.value })
                        }
                        placeholder="Hereditary conditions..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Current Medication Summary
                      </label>
                      <textarea
                        rows={3}
                        value={basicForm.currentMedication}
                        onChange={(e) =>
                          setBasicForm({ ...basicForm, currentMedication: e.target.value })
                        }
                        placeholder="Active prescriptions..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                      />
                    </div>
                  </div>
                </form>
              </section>
            )}

            {/* 2. maintenance */}
            {(activeSection === 'all' || activeSection === 'maintenance') && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200">
                  <h2 className="font-display text-sm font-bold text-[#0F2137]">
                    2. Maintenance Medications ({health.maintenance.length})
                  </h2>
                </div>
                <div className="p-6 space-y-4">
                  {health.maintenance.length === 0 ? (
                    <p className="text-xs text-slate-500">No maintenance medications recorded.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3">Medicine</th>
                            <th className="py-2 px-3">Condition / For</th>
                            <th className="py-2 px-3">Dosage</th>
                            <th className="py-2 pl-3 text-right no-print">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {health.maintenance.map((m) => (
                            <tr key={m.id}>
                              <td className="py-2.5 pr-3 font-medium text-[#0F2137]">
                                {m.medicine}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{m.medicationFor}</td>
                              <td className="py-2.5 px-3 text-slate-600">{m.dosage || '—'}</td>
                              <td className="py-2.5 pl-3 text-right no-print">
                                <button
                                  type="button"
                                  onClick={() => deleteMaintenance(m.id)}
                                  className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                                  title="Delete medication"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <form
                    onSubmit={addMaintenance}
                    className="no-print grid grid-cols-1 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100 text-xs"
                  >
                    <input
                      required
                      placeholder="Medicine *"
                      value={maintForm.medicine}
                      onChange={(e) => setMaintForm({ ...maintForm, medicine: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <input
                      required
                      placeholder="Medication For *"
                      value={maintForm.medicationFor}
                      onChange={(e) =>
                        setMaintForm({ ...maintForm, medicationFor: e.target.value })
                      }
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <input
                      placeholder="Dosage (e.g. 50mg OD)"
                      value={maintForm.dosage}
                      onChange={(e) => setMaintForm({ ...maintForm, dosage: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md cursor-pointer"
                    >
                      Add Med
                    </button>
                  </form>
                </div>
              </section>
            )}

            {/* 3. vaccinationHistory */}
            {(activeSection === 'all' || activeSection === 'vaccination') && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200">
                  <h2 className="font-display text-sm font-bold text-[#0F2137]">
                    3. Vaccination History ({health.vaccinationHistory.length})
                  </h2>
                </div>
                <div className="p-6 space-y-4">
                  {health.vaccinationHistory.length === 0 ? (
                    <p className="text-xs text-slate-500">No immunization entries logged.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3">Date</th>
                            <th className="py-2 px-3">Vaccine</th>
                            <th className="py-2 px-3">Dose</th>
                            <th className="py-2 px-3">Facility</th>
                            <th className="py-2 pl-3 text-right no-print">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {health.vaccinationHistory.map((v) => (
                            <tr key={v.id}>
                              <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {formatDate(v.dateVaccinated)}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-[#0F2137]">
                                {v.vaccine}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{v.dose}</td>
                              <td className="py-2.5 px-3 text-slate-600">{v.administeredBy}</td>
                              <td className="py-2.5 pl-3 text-right no-print">
                                <button
                                  type="button"
                                  onClick={() => deleteVaccination(v.id)}
                                  className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                                  title="Delete vaccination"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <form
                    onSubmit={addVaccination}
                    className="no-print grid grid-cols-1 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100 text-xs"
                  >
                    <input
                      type="date"
                      required
                      value={vaxForm.dateVaccinated}
                      onChange={(e) => setVaxForm({ ...vaxForm, dateVaccinated: e.target.value })}
                      className="px-2.5 py-2 border border-slate-300 rounded-md"
                    />
                    <input
                      required
                      placeholder="Vaccine Name *"
                      value={vaxForm.vaccine}
                      onChange={(e) => setVaxForm({ ...vaxForm, vaccine: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <input
                      placeholder="Dose"
                      value={vaxForm.dose}
                      onChange={(e) => setVaxForm({ ...vaxForm, dose: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <input
                      placeholder="Facility"
                      value={vaxForm.administeredBy}
                      onChange={(e) => setVaxForm({ ...vaxForm, administeredBy: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md cursor-pointer"
                    >
                      Add Vaccine
                    </button>
                  </form>
                </div>
              </section>
            )}

            {/* 4. hospitalizationHistory */}
            {(activeSection === 'all' || activeSection === 'hospitalization') && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200">
                  <h2 className="font-display text-sm font-bold text-[#0F2137]">
                    4. Hospitalization History ({health.hospitalizationHistory.length})
                  </h2>
                </div>
                <div className="p-6 space-y-4">
                  {health.hospitalizationHistory.length === 0 ? (
                    <p className="text-xs text-slate-500">No hospital admissions recorded.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3">Admitted / Released</th>
                            <th className="py-2 px-3">Hospital Name</th>
                            <th className="py-2 px-3">Diagnosis / Notes</th>
                            <th className="py-2 pl-3 text-right no-print">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {health.hospitalizationHistory.map((h) => (
                            <tr key={h.id}>
                              <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {formatDate(h.dateAdmit)} →{' '}
                                {h.dateRelease ? formatDate(h.dateRelease) : 'Ongoing'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-[#0F2137]">
                                {h.hospitalName}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{h.diagnosis || '—'}</td>
                              <td className="py-2.5 pl-3 text-right no-print">
                                <button
                                  type="button"
                                  onClick={() => deleteHospitalization(h.id)}
                                  className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                                  title="Delete hospitalization"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <form
                    onSubmit={addHospitalization}
                    className="no-print grid grid-cols-1 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100 text-xs"
                  >
                    <input
                      type="date"
                      required
                      value={hospForm.dateAdmit}
                      onChange={(e) => setHospForm({ ...hospForm, dateAdmit: e.target.value })}
                      className="px-2.5 py-2 border border-slate-300 rounded-md"
                      title="Date Admitted"
                    />
                    <input
                      type="date"
                      value={hospForm.dateRelease}
                      onChange={(e) => setHospForm({ ...hospForm, dateRelease: e.target.value })}
                      className="px-2.5 py-2 border border-slate-300 rounded-md"
                      title="Date Released"
                    />
                    <input
                      required
                      placeholder="Hospital Name *"
                      value={hospForm.hospitalName}
                      onChange={(e) => setHospForm({ ...hospForm, hospitalName: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <input
                      placeholder="Diagnosis / Reason"
                      value={hospForm.diagnosis}
                      onChange={(e) => setHospForm({ ...hospForm, diagnosis: e.target.value })}
                      className="px-3 py-2 border border-slate-300 rounded-md"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md cursor-pointer"
                    >
                      Add Record
                    </button>
                  </form>
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
            Medical record could not be loaded.
          </div>
        )}
      </div>
    );
  }

  // ========================= VIEW 1: RESIDENTS HEALTH RECORDS TABLE =========================
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Sub-System 07 · Confidential Clinical Records · {settings.barangayName} Health Center
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Barangay Health Information System
          </h1>
        </div>
        <p className="text-xs text-slate-500">
          Select a resident&rsquo;s action button to open their complete medical record page.
        </p>
      </div>

      {error && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Registered Profiles</p>
          <p className="font-display text-2xl font-bold text-[#0F2137] mt-1 tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Allergies / Chronic Notes</p>
          <p className="font-display text-2xl font-bold text-[#B45309] mt-1 tabular-nums">
            {stats.flagged}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Active Maintenance Meds</p>
          <p className="font-display text-2xl font-bold text-[#0369A1] mt-1 tabular-nums">
            {stats.totalMeds}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Logged Vaccinations</p>
          <p className="font-display text-2xl font-bold text-[#15803D] mt-1 tabular-nums">
            {stats.totalVax}
          </p>
        </div>
      </div>

      {/* Table Container */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0F2137]">
              Resident Health Records Directory
            </h2>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Showing {filteredDirectory.length} of {directory.length} residents
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, code, condition..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-60"
              />
            </div>
            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All Residents</option>
              <option value="flagged">With Allergies / Chronic</option>
              <option value="meds">With Maintenance Meds</option>
              <option value="pwd">PWD Only</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-3 px-4 whitespace-nowrap">Resident Code</th>
                <th className="py-3 px-4 whitespace-nowrap">Resident Name</th>
                <th className="py-3 px-4 whitespace-nowrap">Sex / Age</th>
                <th className="py-3 px-4 whitespace-nowrap">Blood</th>
                <th className="py-3 px-4">Allergies / Chronic Conditions</th>
                <th className="py-3 px-4 whitespace-nowrap">Recorded Logs</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingDirectory ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Loading resident health directory...
                  </td>
                </tr>
              ) : filteredDirectory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No residents match your current search or filter.
                  </td>
                </tr>
              ) : (
                filteredDirectory.map((r) => {
                  const hasAllergy = isMeaningfulNote(r.allergies);
                  const hasChronic = isMeaningfulNote(r.chronicCondition);
                  return (
                    <tr key={r.code} className="hover:bg-sky-50/40 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {r.code}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-sm text-[#0F2137]">
                          {r.lastName}, {r.firstName} {r.middleName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {r.resType}
                          {r.isPWD ? ' · PWD' : ''}
                          {r.isIPMember ? ' · IP' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap tabular-nums">
                        {r.sex} · {calcAge(r.bday)} yrs
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-[#0F2137] whitespace-nowrap">
                        {r.bloodType || '—'}
                      </td>
                      <td className="py-3.5 px-4 max-w-[280px]">
                        {hasAllergy || hasChronic ? (
                          <div className="space-y-0.5 text-[11px]">
                            {hasAllergy && (
                              <p className="text-[#B45309] truncate">
                                <strong>Allergy:</strong> {r.allergies}
                              </p>
                            )}
                            {hasChronic && (
                              <p className="text-slate-700 truncate">
                                <strong>Chronic:</strong> {r.chronicCondition}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">None reported</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                        {r.maintenanceCount} meds · {r.vaccinationCount} vax ·{' '}
                        {r.hospitalizationCount} hosp
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openPatientRecord(r.code, navSection)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0369A1] hover:bg-[#075985] rounded-md cursor-pointer whitespace-nowrap"
                        >
                          <FileHeart className="w-3.5 h-3.5" />
                          View Medical Record
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
