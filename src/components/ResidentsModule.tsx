import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Edit2,
  ExternalLink,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, calcAge, formatDate, readFileAsDataUrl } from '../lib/api';
import { useSystemSettings } from '../lib/settings';
import type {
  AddressRecord,
  EducationRecord,
  Household,
  JobRecord,
  Resident,
  SystemSettings,
  UserRole,
} from '../types';
import { AuthImage } from './AuthImage';
import { LocationPickerMap } from './LocationPickerMap';
import { OrgChartModule } from './OrgChartModule';
import { StaffOfficialsModule } from './StaffOfficialsModule';

function parseHouseholdAddress(address: string, settings: SystemSettings) {
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  let bldg_no = '';
  let barangay = settings.barangayName || 'Barangay San Isidro';
  let cityMunicipal = settings.municipality || 'Calauan';
  let Province = settings.province || 'Laguna';
  const streetParts: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i === 0) {
      const blkLotMatch = part.match(/^((?:blk|block)\s*[\w-]+\s*,?\s*(?:lot)\s*[\w-]+)\s+(.+)$/i);
      const unitNoMatch = part.match(/^((?:no\.?|#|unit|bldg\.?|lot|blk\.?|block)\s*[\w-]+|\d+[\w-]*)\s+(.+)$/i);
      if (blkLotMatch) {
        bldg_no = blkLotMatch[1].trim();
        streetParts.push(blkLotMatch[2].trim());
      } else if (unitNoMatch && !/^(purok|zone|sitio|phase)\b/i.test(part)) {
        bldg_no = unitNoMatch[1].trim();
        streetParts.push(unitNoMatch[2].trim());
      } else {
        streetParts.push(part);
      }
      continue;
    }

    if (/^(brgy\.?|barangay)\b/i.test(part)) {
      barangay = part;
      if (parts[i + 1]) {
        cityMunicipal = parts[i + 1];
        i += 1;
      }
      if (parts[i + 1]) {
        Province = parts[i + 1];
        i += 1;
      }
      continue;
    }

    streetParts.push(part);
  }

  return {
    bldg_no,
    street_purok: streetParts.join(', ') || address.trim(),
    barangay,
    cityMunicipal,
    Province,
  };
}

export type ResidentNavSection =
  | 'residents'
  | 'households'
  | 'unassigned'
  | 'non-residents'
  | 'officials'
  | 'org-chart';

interface ResidentsModuleProps {
  activeRole: UserRole;
  onLocateInGis?: (residentCode: string, householdCode: string) => void;
  navSection?: ResidentNavSection;
  onChangeNavSection?: (section: ResidentNavSection) => void;
}

interface ResidentDetailPayload {
  resident: Resident;
  addresses: AddressRecord[];
  jobs: JobRecord[];
  education: EducationRecord[];
}

const EMPTY_RESIDENT = {
  firstName: '',
  middleName: '',
  lastName: '',
  sex: 'Male' as 'Male' | 'Female',
  bday: '1995-01-01',
  birthPlace: 'Calauan, Laguna',
  bloodType: 'O+',
  civilStatus: 'Single',
  citizenship: 'Filipino',
  religion: 'Roman Catholic',
  height: '',
  weight: '',
  fatherName: '',
  motherMaidenName: '',
  educationalAttainment: 'College Graduate',
  houseHoldCode: '' as string,
  status: 'Active',
  isPWD: false,
  isIPMember: false,
  resType: 'Resident' as 'Resident' | 'Non-Resident',
  street_purok: '',
  bldg_no: '',
  barangay: 'Barangay San Isidro',
  cityMunicipal: 'Calauan',
  Province: 'Laguna',
  jobDescription: '',
  companyAgency: '',
};

export function ResidentsModule({
  activeRole,
  onLocateInGis,
  navSection,
  onChangeNavSection,
}: ResidentsModuleProps) {
  const { settings } = useSystemSettings();
  const [tab, setTab] = useState<'residents' | 'households' | 'officials' | 'org-chart'>(
    navSection === 'households'
      ? 'households'
      : navSection === 'officials'
        ? 'officials'
        : navSection === 'org-chart'
          ? 'org-chart'
          : 'residents'
  );
  const [residents, setResidents] = useState<Resident[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Resident' | 'Non-Resident' | 'unassigned' | 'pwd' | 'ip'>('all');

  useEffect(() => {
    if (!navSection) return;
    if (navSection === 'households') {
      setTab('households');
    } else if (navSection === 'officials') {
      setTab('officials');
    } else if (navSection === 'org-chart') {
      setTab('org-chart');
    } else if (navSection === 'unassigned') {
      setTab('residents');
      setTypeFilter('unassigned');
    } else if (navSection === 'non-residents') {
      setTab('residents');
      setTypeFilter('Non-Resident');
    } else {
      setTab('residents');
      setTypeFilter('all');
    }
  }, [navSection]);

  // Modals / Drawers
  const [resModalOpen, setResModalOpen] = useState(false);
  const [editingResCode, setEditingResCode] = useState<string | null>(null);
  const [resForm, setResForm] = useState(EMPTY_RESIDENT);
  const [addressAutoFilledFrom, setAddressAutoFilledFrom] = useState<string | null>(null);

  const [detail, setDetail] = useState<ResidentDetailPayload | null>(null);
  const [detailTab, setDetailTab] = useState<'profile' | 'addresses' | 'jobs' | 'education'>('profile');

  // Sub-record forms inside detail drawer
  const [newAddr, setNewAddr] = useState({
    bldg_no: '',
    street_purok: '',
    barangay: 'Barangay San Isidro',
    cityMunicipal: 'Calauan',
    Province: 'Laguna',
  });
  const [newJob, setNewJob] = useState({
    jobDescription: '',
    companyAgency: '',
    status: 'Current' as 'Current' | 'Previous',
    startedAt: new Date().toISOString().slice(0, 10),
  });
  const [newEdu, setNewEdu] = useState({
    level: 'College',
    schoolName: '',
    schoolAddress: '',
    yearGraduated: '',
  });

  // Household modal & selected household
  const [hhModalOpen, setHhModalOpen] = useState(false);
  const [editingHhCode, setEditingHhCode] = useState<string | null>(null);
  const [hhForm, setHhForm] = useState({
    lastName: '',
    address: '',
    latt: '14.1494',
    long: '121.3145',
    status: 'Active',
  });
  const [selectedHhCode, setSelectedHhCode] = useState<string | null>(null);
  const [assignResCode, setAssignResCode] = useState('');

  const canDelete = activeRole === 'Admin' || activeRole === 'Clerk';
  const canUploadPhoto = ['Admin', 'Clerk', 'Survey Personnel'].includes(activeRole);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [rRows, hRows] = await Promise.all([
        apiFetch<Resident[]>('/api/residents'),
        apiFetch<Household[]>('/api/households'),
      ]);
      setResidents(rRows);
      setHouseholds(hRows);
      if (!selectedHhCode && hRows.length > 0) {
        setSelectedHhCode(hRows[0].code);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resident registry.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function openDetail(code: string) {
    try {
      const payload = await apiFetch<ResidentDetailPayload>(`/api/residents/${encodeURIComponent(code)}`);
      setDetail(payload);
      setDetailTab('profile');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch resident profile.');
    }
  }

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return residents.filter((r) => {
      if (typeFilter === 'Resident' && r.resType !== 'Resident') return false;
      if (typeFilter === 'Non-Resident' && r.resType !== 'Non-Resident') return false;
      if (typeFilter === 'unassigned' && r.houseHoldCode) return false;
      if (typeFilter === 'pwd' && !r.isPWD) return false;
      if (typeFilter === 'ip' && !r.isIPMember) return false;
      if (!q) return true;
      const hay = `${r.firstName} ${r.middleName} ${r.lastName} ${r.code} ${r.houseHoldCode || ''} ${r.householdAddress || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [residents, search, typeFilter]);

  function openCreateResident(presetHousehold = '') {
    setEditingResCode(null);
    const baseDefaults = {
      ...EMPTY_RESIDENT,
      barangay: settings.barangayName || EMPTY_RESIDENT.barangay,
      cityMunicipal: settings.municipality || EMPTY_RESIDENT.cityMunicipal,
      Province: settings.province || EMPTY_RESIDENT.Province,
      birthPlace: [settings.municipality, settings.province].filter(Boolean).join(', ') || EMPTY_RESIDENT.birthPlace,
      houseHoldCode: presetHousehold,
    };
    const matchedHh = presetHousehold ? households.find((h) => h.code === presetHousehold) : undefined;
    if (matchedHh && matchedHh.address.trim()) {
      const parsed = parseHouseholdAddress(matchedHh.address, settings);
      setResForm({ ...baseDefaults, ...parsed });
      setAddressAutoFilledFrom(matchedHh.code);
    } else {
      setResForm(baseDefaults);
      setAddressAutoFilledFrom(null);
    }
    setResModalOpen(true);
  }

  function handleResidentHouseholdChange(nextHhCode: string) {
    if (editingResCode) {
      setResForm((prev) => ({ ...prev, houseHoldCode: nextHhCode }));
      return;
    }
    const matchedHh = nextHhCode ? households.find((h) => h.code === nextHhCode) : undefined;
    if (matchedHh && matchedHh.address.trim()) {
      const parsed = parseHouseholdAddress(matchedHh.address, settings);
      setResForm((prev) => ({ ...prev, houseHoldCode: nextHhCode, ...parsed }));
      setAddressAutoFilledFrom(matchedHh.code);
    } else {
      setResForm((prev) => ({
        ...prev,
        houseHoldCode: nextHhCode,
        ...(addressAutoFilledFrom
          ? {
              bldg_no: '',
              street_purok: '',
              barangay: settings.barangayName || EMPTY_RESIDENT.barangay,
              cityMunicipal: settings.municipality || EMPTY_RESIDENT.cityMunicipal,
              Province: settings.province || EMPTY_RESIDENT.Province,
            }
          : {}),
      }));
      setAddressAutoFilledFrom(null);
    }
  }

  function openEditResident(r: Resident) {
    setEditingResCode(r.code);
    setAddressAutoFilledFrom(null);
    setResForm({
      ...EMPTY_RESIDENT,
      firstName: r.firstName,
      middleName: r.middleName || '',
      lastName: r.lastName,
      sex: (r.sex as 'Male' | 'Female') || 'Male',
      bday: r.bday,
      birthPlace: r.birthPlace || '',
      bloodType: r.bloodType || 'Unknown',
      civilStatus: r.civilStatus || 'Single',
      citizenship: r.citizenship || 'Filipino',
      religion: r.religion || '',
      height: r.height || '',
      weight: r.weight || '',
      fatherName: r.fatherName || '',
      motherMaidenName: r.motherMaidenName || '',
      educationalAttainment: r.educationalAttainment || '',
      houseHoldCode: r.houseHoldCode || '',
      status: r.status || 'Active',
      isPWD: Boolean(r.isPWD),
      isIPMember: Boolean(r.isIPMember),
      resType: r.resType,
    });
    setResModalOpen(true);
  }

  async function saveResident(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const body: Record<string, unknown> = {
        firstName: resForm.firstName,
        middleName: resForm.middleName,
        lastName: resForm.lastName,
        sex: resForm.sex,
        bday: resForm.bday,
        birthPlace: resForm.birthPlace,
        bloodType: resForm.bloodType,
        civilStatus: resForm.civilStatus,
        citizenship: resForm.citizenship,
        religion: resForm.religion,
        height: resForm.height,
        weight: resForm.weight,
        fatherName: resForm.fatherName,
        motherMaidenName: resForm.motherMaidenName,
        educationalAttainment: resForm.educationalAttainment,
        houseHoldCode: resForm.houseHoldCode || null,
        status: resForm.status,
        isPWD: resForm.isPWD,
        isIPMember: resForm.isIPMember,
        resType: resForm.resType,
      };
      if (!editingResCode && (resForm.street_purok.trim() || resForm.bldg_no.trim())) {
        body.initialAddress = {
          bldg_no: resForm.bldg_no,
          street_purok: resForm.street_purok,
          barangay: resForm.barangay,
          cityMunicipal: resForm.cityMunicipal,
          Province: resForm.Province,
        };
      }
      if (!editingResCode && resForm.jobDescription.trim()) {
        body.initialJob = {
          jobDescription: resForm.jobDescription,
          companyAgency: resForm.companyAgency,
        };
      }

      if (editingResCode) {
        await apiFetch(`/api/residents/${encodeURIComponent(editingResCode)}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        setNotice(`Updated record ${editingResCode}.`);
      } else {
        await apiFetch('/api/residents', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setNotice('New individual record added to the registry.');
      }
      setResModalOpen(false);
      await loadAll();
      if (detail && editingResCode === detail.resident.code) {
        await openDetail(editingResCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save resident record.');
    }
  }

  async function deleteResident(code: string) {
    try {
      await apiFetch(`/api/residents/${encodeURIComponent(code)}`, { method: 'DELETE' });
      if (detail?.resident.code === code) setDetail(null);
      setNotice(`Removed record ${code}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete record.');
    }
  }

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>, resCode: string) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await apiFetch(`/api/residents/${encodeURIComponent(resCode)}/photo`, {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setNotice('Resident portrait uploaded.');
      await loadAll();
      await openDetail(resCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    }
  }

  async function addAddressRecord(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      await apiFetch(`/api/residents/${encodeURIComponent(detail.resident.code)}/addresses`, {
        method: 'POST',
        body: JSON.stringify({ ...newAddr, status: 'Current' }),
      });
      setNewAddr({
        bldg_no: '',
        street_purok: '',
        barangay: 'Barangay San Isidro',
        cityMunicipal: 'Calauan',
        Province: 'Laguna',
      });
      await openDetail(detail.resident.code);
      setNotice('Recorded new current address; prior address preserved in history.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add address.');
    }
  }

  async function addJobRecord(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      await apiFetch(`/api/residents/${encodeURIComponent(detail.resident.code)}/jobs`, {
        method: 'POST',
        body: JSON.stringify(newJob),
      });
      setNewJob({
        jobDescription: '',
        companyAgency: '',
        status: 'Current',
        startedAt: new Date().toISOString().slice(0, 10),
      });
      await openDetail(detail.resident.code);
      setNotice('Employment record saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add job record.');
    }
  }

  async function toggleJobStatus(job: JobRecord) {
    if (!detail) return;
    const next = job.status === 'Current' ? 'Previous' : 'Current';
    await apiFetch(`/api/jobs/${job.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    await openDetail(detail.resident.code);
  }

  async function addEducationRecord(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      await apiFetch(`/api/residents/${encodeURIComponent(detail.resident.code)}/education`, {
        method: 'POST',
        body: JSON.stringify(newEdu),
      });
      setNewEdu({ level: 'College', schoolName: '', schoolAddress: '', yearGraduated: '' });
      await openDetail(detail.resident.code);
      setNotice('Education entry added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save education entry.');
    }
  }

  async function assignResidentToHousehold(resCode: string, hhCode: string | null) {
    try {
      await apiFetch(`/api/residents/${encodeURIComponent(resCode)}/household`, {
        method: 'PATCH',
        body: JSON.stringify({ houseHoldCode: hhCode }),
      });
      setAssignResCode('');
      setNotice(hhCode ? `Assigned ${resCode} to ${hhCode}.` : `Unassigned ${resCode} from household.`);
      await loadAll();
      if (detail?.resident.code === resCode) await openDetail(resCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Household assignment failed.');
    }
  }

  function openCreateHousehold() {
    setEditingHhCode(null);
    setHhForm({ lastName: '', address: '', latt: '14.1494', long: '121.3145', status: 'Active' });
    setHhModalOpen(true);
  }

  function openEditHousehold(h: Household) {
    setEditingHhCode(h.code);
    setHhForm({
      lastName: h.lastName,
      address: h.address,
      latt: String(h.latt),
      long: String(h.long),
      status: h.status,
    });
    setHhModalOpen(true);
  }

  async function saveHousehold(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        lastName: hhForm.lastName,
        address: hhForm.address,
        latt: Number(hhForm.latt),
        long: Number(hhForm.long),
        status: hhForm.status,
      };
      if (editingHhCode) {
        await apiFetch(`/api/households/${encodeURIComponent(editingHhCode)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Updated household ${editingHhCode}.`);
      } else {
        const created = await apiFetch<Household>('/api/households', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSelectedHhCode(created.code);
        setNotice(`Created household ${created.code}.`);
      }
      setHhModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save household.');
    }
  }

  async function deleteHousehold(code: string) {
    try {
      await apiFetch(`/api/households/${encodeURIComponent(code)}`, { method: 'DELETE' });
      setNotice(`Deleted household ${code}. Former members remain in the resident registry.`);
      setSelectedHhCode(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete household.');
    }
  }

  const selectedHousehold = households.find((h) => h.code === selectedHhCode) || null;
  const householdMembers = residents.filter((r) => r.houseHoldCode === selectedHhCode);
  const unassignedOrOther = residents.filter((r) => r.houseHoldCode !== selectedHhCode);

  if (tab === 'officials') {
    return (
      <StaffOfficialsModule
        activeRole={activeRole}
        onOpenOrgChart={() => {
          setTab('org-chart');
          onChangeNavSection?.('org-chart');
        }}
      />
    );
  }

  if (tab === 'org-chart') {
    return (
      <OrgChartModule
        activeRole={activeRole}
        onOpenRoster={() => {
          setTab('officials');
          onChangeNavSection?.('officials');
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Sub-System 01 · Centralized Population Registry</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Resident Information System
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCreateHousehold}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Household
          </button>
          <button
            type="button"
            onClick={() => openCreateResident()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Individual
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Segmented View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('residents')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'residents' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600 hover:text-[#0F2137]'
            }`}
          >
            Individuals ({residents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('households')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'households' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600 hover:text-[#0F2137]'
            }`}
          >
            Households & Coordinates ({households.length})
          </button>
        </div>

        {tab === 'residents' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, code, household..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-60 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
              {(
                [
                  ['all', 'All'],
                  ['Resident', 'Residents'],
                  ['Non-Resident', 'Non-Residents'],
                  ['unassigned', 'No Household'],
                  ['pwd', 'PWD'],
                  ['ip', 'IP'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTypeFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                    typeFilter === key ? 'bg-white text-[#0F2137]' : 'text-slate-600 hover:text-[#0F2137]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RESIDENTS TABLE */}
      {tab === 'residents' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Demographics</th>
                  <th className="py-3 px-4">Household</th>
                  <th className="py-3 px-4">Flags</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      Loading population records...
                    </td>
                  </tr>
                ) : filteredResidents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No matching records found. Adjust filters or click Add Individual.
                    </td>
                  </tr>
                ) : (
                  filteredResidents.map((r) => {
                    const flags = [r.isPWD ? 'PWD' : null, r.isIPMember ? 'IP Member' : null]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <tr key={r.code} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {r.code}
                        </td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => openDetail(r.code)}
                            className="text-left font-medium text-[#0F2137] hover:text-[#1D4ED8] cursor-pointer"
                          >
                            {r.lastName}, {r.firstName} {r.middleName ? `${r.middleName[0]}.` : ''}
                          </button>
                          <div className="text-xs text-slate-500">{r.civilStatus} · {r.bloodType}</div>
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          <span className={r.resType === 'Non-Resident' ? 'text-[#B45309] font-medium' : 'text-slate-700'}>
                            {r.resType}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {r.sex} · {calcAge(r.bday)} yrs
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          {r.houseHoldCode ? (
                            <span className="font-mono text-[#0F2137]">{r.houseHoldCode}</span>
                          ) : (
                            <span className="text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {flags || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openDetail(r.code)}
                              className="px-2 py-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                            >
                              History
                            </button>
                            {r.houseHoldCode && onLocateInGis && (
                              <button
                                type="button"
                                onClick={() => onLocateInGis(r.code, r.houseHoldCode!)}
                                className="p-1.5 text-slate-500 hover:text-[#1D4ED8] cursor-pointer"
                                title="Locate household on GIS Map"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditResident(r)}
                              className="p-1.5 text-slate-500 hover:text-[#0F2137] cursor-pointer"
                              title="Edit record"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => deleteResident(r.code)}
                                className="p-1.5 text-slate-500 hover:text-[#B91C1C] cursor-pointer"
                                title="Delete record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* HOUSEHOLDS SPLIT VIEW */}
      {tab === 'households' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
            {households.map((h) => {
              const active = h.code === selectedHhCode;
              return (
                <button
                  key={h.code}
                  type="button"
                  onClick={() => setSelectedHhCode(h.code)}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                    active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-semibold text-sm text-[#0F2137]">
                      {h.lastName} Household
                    </span>
                    <span className="font-mono text-xs text-slate-500">{h.code}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{h.address}</p>
                  <p className="text-xs font-mono text-slate-400 mt-1.5 tabular-nums">
                    {h.memberCount ?? 0} member{(h.memberCount ?? 0) === 1 ? '' : 's'} · {Number(h.latt).toFixed(4)}, {Number(h.long).toFixed(4)}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
            {selectedHousehold ? (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <p className="text-xs font-mono text-slate-500">
                      {selectedHousehold.code} · {selectedHousehold.status}
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#0F2137] mt-1">
                      {selectedHousehold.lastName} Household
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">{selectedHousehold.address}</p>
                    <p className="text-xs font-mono text-slate-500 mt-2 tabular-nums">
                      Lat {Number(selectedHousehold.latt).toFixed(6)} · Lng {Number(selectedHousehold.long).toFixed(6)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onLocateInGis && (
                      <button
                        type="button"
                        onClick={() => onLocateInGis('', selectedHousehold.code)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Open on GIS
                      </button>
                    )}
                    <a
                      href={`https://www.google.com/maps?q=${encodeURIComponent(selectedHousehold.latt)},${encodeURIComponent(selectedHousehold.long)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Online Map
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => openEditHousehold(selectedHousehold)}
                      className="p-1.5 text-slate-500 hover:text-[#0F2137] border border-slate-200 rounded-md cursor-pointer"
                      title="Edit household"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteHousehold(selectedHousehold.code)}
                        className="p-1.5 text-slate-500 hover:text-[#B91C1C] border border-slate-200 rounded-md cursor-pointer"
                        title="Delete household"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Assign Existing Resident OR Create New Member */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={assignResCode}
                    onChange={(e) => setAssignResCode(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Assign an existing resident to this household...</option>
                    {unassignedOrOther.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.lastName}, {r.firstName} ({r.code} · {r.houseHoldCode || 'Unassigned'})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!assignResCode}
                    onClick={() => assignResidentToHousehold(assignResCode, selectedHousehold.code)}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    Assign Member
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateResident(selectedHousehold.code)}
                    className="px-3.5 py-2 text-xs font-medium text-[#1D4ED8] border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                  >
                    + New Member
                  </button>
                </div>

                {/* Members list */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-3">
                    Household Members ({householdMembers.length})
                  </h3>
                  {householdMembers.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-md">
                      No residents assigned to this household yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                      {householdMembers.map((m) => (
                        <div key={m.code} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                          <div>
                            <button
                              type="button"
                              onClick={() => openDetail(m.code)}
                              className="font-medium text-[#0F2137] hover:text-[#1D4ED8] cursor-pointer"
                            >
                              {m.firstName} {m.middleName} {m.lastName}
                            </button>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {m.code} · {m.sex} · {calcAge(m.bday)} yrs · {m.civilStatus} · {m.educationalAttainment || 'N/A'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => assignResidentToHousehold(m.code, null)}
                            className="text-xs text-slate-500 hover:text-[#B91C1C] cursor-pointer whitespace-nowrap"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Select a household to inspect its members and coordinates.</p>
            )}
          </div>
        </div>
      )}

      {/* RESIDENT DETAIL SLIDE-OVER (Addresses, Jobs, Education History) */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-slate-200 flex flex-col">
            <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-4">
                <AuthImage
                  src={detail.resident.photoUrl}
                  alt={`${detail.resident.firstName} ${detail.resident.lastName}`}
                  initials={`${detail.resident.firstName[0] || ''}${detail.resident.lastName[0] || ''}`}
                  className="w-14 h-14 rounded-md border border-slate-200 text-base"
                />
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    {detail.resident.code} · {detail.resident.resType} · {detail.resident.status}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#0F2137]">
                    {detail.resident.firstName} {detail.resident.middleName} {detail.resident.lastName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {detail.resident.houseHoldCode
                      ? `Household ${detail.resident.houseHoldCode} · ${detail.resident.householdAddress || ''}`
                      : 'No assigned household'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="p-2 text-slate-500 hover:text-[#0F2137] cursor-pointer"
                aria-label="Close resident profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 pt-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-5 text-xs font-semibold">
                {(
                  [
                    ['profile', 'Profile'],
                    ['addresses', `Address History (${detail.addresses.length})`],
                    ['jobs', `Job History (${detail.jobs.length})`],
                    ['education', `Education (${detail.education.length})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDetailTab(k)}
                    className={`pb-3 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      detailTab === k
                        ? 'border-[#1D4ED8] text-[#1D4ED8]'
                        : 'border-transparent text-slate-500 hover:text-[#0F2137]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {canUploadPhoto && (
                <label className="pb-2 inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => handlePhotoUpload(e, detail.resident.code)}
                  />
                </label>
              )}
            </div>

            <div className="p-6 flex-1 space-y-6">
              {detailTab === 'profile' && (
                <>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    {[
                      ['Sex / Age', `${detail.resident.sex} · ${calcAge(detail.resident.bday)} yrs`],
                      ['Birthdate', formatDate(detail.resident.bday)],
                      ['Birthplace', detail.resident.birthPlace || '—'],
                      ['Civil Status', detail.resident.civilStatus],
                      ['Blood Type', detail.resident.bloodType],
                      ['Citizenship', detail.resident.citizenship],
                      ['Religion', detail.resident.religion || '—'],
                      ['Height / Weight', `${detail.resident.height || '—'} / ${detail.resident.weight || '—'}`],
                      ['Father', detail.resident.fatherName || '—'],
                      ['Mother (Maiden)', detail.resident.motherMaidenName || '—'],
                      ['Education', detail.resident.educationalAttainment || '—'],
                      ['Special Classifications', [detail.resident.isPWD ? 'PWD' : null, detail.resident.isIPMember ? 'IP Member' : null].filter(Boolean).join(', ') || 'None'],
                    ].map(([k, v]) => (
                      <div key={k} className="pb-2.5 border-b border-slate-100">
                        <p className="text-xs text-slate-500">{k}</p>
                        <p className="text-sm font-medium text-[#0F2137] mt-0.5">{v}</p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <select
                      value={detail.resident.houseHoldCode || ''}
                      onChange={(e) =>
                        assignResidentToHousehold(detail.resident.code, e.target.value || null)
                      }
                      className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">Unassigned (No Household)</option>
                      {households.map((h) => (
                        <option key={h.code} value={h.code}>
                          {h.code} · {h.lastName} — {h.address}
                        </option>
                      ))}
                    </select>
                    {detail.resident.houseHoldCode && onLocateInGis && (
                      <button
                        type="button"
                        onClick={() => {
                          const hh = detail.resident.houseHoldCode!;
                          const rc = detail.resident.code;
                          setDetail(null);
                          onLocateInGis(rc, hh);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Locate on GIS Map
                      </button>
                    )}
                  </div>
                </>
              )}

              {detailTab === 'addresses' && (
                <div className="space-y-6">
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {detail.addresses.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">No address history recorded yet.</p>
                    ) : (
                      detail.addresses.map((a) => (
                        <div key={a.id} className="p-4 flex items-start justify-between gap-4 text-sm">
                          <div>
                            <p className="font-medium text-[#0F2137]">
                              {[a.bldg_no, a.street_purok].filter(Boolean).join(' ')}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {a.barangay}, {a.cityMunicipal}, {a.Province}
                            </p>
                          </div>
                          <div className="text-right text-xs shrink-0">
                            <p className={a.status === 'Current' ? 'font-semibold text-[#15803D]' : 'text-slate-500'}>
                              {a.status}
                            </p>
                            <p className="font-mono text-slate-400 tabular-nums mt-0.5">
                              {formatDate(a.recordedAt)}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={addAddressRecord} className="space-y-3 pt-4 border-t border-slate-200">
                    <h3 className="text-xs font-semibold text-[#0F2137]">
                      Record Address Transfer (marks prior address as Previous)
                    </h3>
                    <div className="grid grid-cols-3 gap-3">
                      <input
                        type="text"
                        placeholder="Bldg / House No."
                        value={newAddr.bldg_no}
                        onChange={(e) => setNewAddr({ ...newAddr, bldg_no: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Street / Purok *"
                        value={newAddr.street_purok}
                        onChange={(e) => setNewAddr({ ...newAddr, street_purok: e.target.value })}
                        className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={newAddr.barangay}
                        onChange={(e) => setNewAddr({ ...newAddr, barangay: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={newAddr.cityMunicipal}
                        onChange={(e) => setNewAddr({ ...newAddr, cityMunicipal: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={newAddr.Province}
                        onChange={(e) => setNewAddr({ ...newAddr, Province: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                    >
                      Save New Current Address
                    </button>
                  </form>
                </div>
              )}

              {detailTab === 'jobs' && (
                <div className="space-y-6">
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {detail.jobs.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">No employment history logged yet.</p>
                    ) : (
                      detail.jobs.map((j) => (
                        <div key={j.id} className="p-4 flex items-center justify-between gap-4 text-sm">
                          <div>
                            <p className="font-medium text-[#0F2137]">{j.jobDescription}</p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {j.companyAgency || 'Self-employed / Unspecified'} · Since {formatDate(j.startedAt)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleJobStatus(j)}
                            className={`text-xs font-semibold cursor-pointer hover:underline ${
                              j.status === 'Current' ? 'text-[#15803D]' : 'text-slate-500'
                            }`}
                            title="Toggle Current / Previous"
                          >
                            {j.status}
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={addJobRecord} className="space-y-3 pt-4 border-t border-slate-200">
                    <h3 className="text-xs font-semibold text-[#0F2137]">Add Job History Entry</h3>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        placeholder="Job Description / Title *"
                        value={newJob.jobDescription}
                        onChange={(e) => setNewJob({ ...newJob, jobDescription: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        placeholder="Company / Agency"
                        value={newJob.companyAgency}
                        onChange={(e) => setNewJob({ ...newJob, companyAgency: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <select
                        value={newJob.status}
                        onChange={(e) => setNewJob({ ...newJob, status: e.target.value as 'Current' | 'Previous' })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value="Current">Current</option>
                        <option value="Previous">Previous</option>
                      </select>
                      <input
                        type="date"
                        value={newJob.startedAt}
                        onChange={(e) => setNewJob({ ...newJob, startedAt: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                    >
                      Add Employment Record
                    </button>
                  </form>
                </div>
              )}

              {detailTab === 'education' && (
                <div className="space-y-6">
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {detail.education.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">No education history logged yet.</p>
                    ) : (
                      detail.education.map((ed) => (
                        <div key={ed.id} className="p-4 flex items-center justify-between gap-4 text-sm">
                          <div>
                            <p className="font-medium text-[#0F2137]">{ed.schoolName}</p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {ed.level} · {ed.schoolAddress || 'N/A'}
                            </p>
                          </div>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {ed.yearGraduated || '—'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={addEducationRecord} className="space-y-3 pt-4 border-t border-slate-200">
                    <h3 className="text-xs font-semibold text-[#0F2137]">Add Education Entry</h3>
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={newEdu.level}
                        onChange={(e) => setNewEdu({ ...newEdu, level: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option>Elementary</option>
                        <option>Secondary</option>
                        <option>Senior High</option>
                        <option>Vocational</option>
                        <option>College</option>
                        <option>Post-Graduate</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Year Graduated"
                        value={newEdu.yearGraduated}
                        onChange={(e) => setNewEdu({ ...newEdu, yearGraduated: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        required
                        placeholder="School Name *"
                        value={newEdu.schoolName}
                        onChange={(e) => setNewEdu({ ...newEdu, schoolName: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        placeholder="School Address"
                        value={newEdu.schoolAddress}
                        onChange={(e) => setNewEdu({ ...newEdu, schoolAddress: e.target.value })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                    >
                      Save Education Record
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT RESIDENT MODAL */}
      {resModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                {editingResCode ? `Edit Individual (${editingResCode})` : 'Register Individual Record'}
              </h2>
              <button type="button" onClick={() => setResModalOpen(false)} className="cursor-pointer text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveResident} className="p-6 space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">First Name *</label>
                  <input required value={resForm.firstName} onChange={(e) => setResForm({ ...resForm, firstName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Middle Name</label>
                  <input value={resForm.middleName} onChange={(e) => setResForm({ ...resForm, middleName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Last Name *</label>
                  <input required value={resForm.lastName} onChange={(e) => setResForm({ ...resForm, lastName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Resident Type *</label>
                  <select value={resForm.resType} onChange={(e) => setResForm({ ...resForm, resType: e.target.value as 'Resident' | 'Non-Resident' })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    <option value="Resident">Resident</option>
                    <option value="Non-Resident">Non-Resident</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Sex *</label>
                  <select value={resForm.sex} onChange={(e) => setResForm({ ...resForm, sex: e.target.value as 'Male' | 'Female' })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Birthdate *</label>
                  <input type="date" required value={resForm.bday} onChange={(e) => setResForm({ ...resForm, bday: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Blood Type</label>
                  <select value={resForm.bloodType} onChange={(e) => setResForm({ ...resForm, bloodType: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'Unknown'].map((bt) => <option key={bt}>{bt}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Assign Household (Optional)</label>
                  <select value={resForm.houseHoldCode} onChange={(e) => handleResidentHouseholdChange(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    <option value="">None (Assign Later)</option>
                    {households.map((h) => (
                      <option key={h.code} value={h.code}>{h.code} · {h.lastName} — {h.address}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Civil Status</label>
                  <select value={resForm.civilStatus} onChange={(e) => setResForm({ ...resForm, civilStatus: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    {['Single', 'Married', 'Widowed', 'Separated'].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Education Attainment</label>
                  <input value={resForm.educationalAttainment} onChange={(e) => setResForm({ ...resForm, educationalAttainment: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input placeholder="Birthplace" value={resForm.birthPlace} onChange={(e) => setResForm({ ...resForm, birthPlace: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                <input placeholder="Religion" value={resForm.religion} onChange={(e) => setResForm({ ...resForm, religion: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                <input placeholder="Height (e.g. 168 cm)" value={resForm.height} onChange={(e) => setResForm({ ...resForm, height: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                <input placeholder="Weight (e.g. 64 kg)" value={resForm.weight} onChange={(e) => setResForm({ ...resForm, weight: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input placeholder="Father's Full Name" value={resForm.fatherName} onChange={(e) => setResForm({ ...resForm, fatherName: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                <input placeholder="Mother's Maiden Name" value={resForm.motherMaidenName} onChange={(e) => setResForm({ ...resForm, motherMaidenName: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
              </div>

              {!editingResCode && (
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[#0F2137]">Initial Address &amp; Employment (Optional)</p>
                    {addressAutoFilledFrom && (
                      <span className="text-[11px] font-medium text-[#15803D]">
                        Pre-filled from household {addressAutoFilledFrom} — edit if needed
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <input placeholder="Bldg / House No." value={resForm.bldg_no} onChange={(e) => setResForm({ ...resForm, bldg_no: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                    <input placeholder="Street / Purok" value={resForm.street_purok} onChange={(e) => setResForm({ ...resForm, street_purok: e.target.value })} className="col-span-2 px-3 py-2 border border-slate-300 rounded-md" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input placeholder="Barangay" value={resForm.barangay} onChange={(e) => setResForm({ ...resForm, barangay: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                    <input placeholder="City / Municipality" value={resForm.cityMunicipal} onChange={(e) => setResForm({ ...resForm, cityMunicipal: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                    <input placeholder="Province" value={resForm.Province} onChange={(e) => setResForm({ ...resForm, Province: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input placeholder="Current Job Description" value={resForm.jobDescription} onChange={(e) => setResForm({ ...resForm, jobDescription: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                    <input placeholder="Company / Agency" value={resForm.companyAgency} onChange={(e) => setResForm({ ...resForm, companyAgency: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-md" />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-6 pt-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={resForm.isPWD} onChange={(e) => setResForm({ ...resForm, isPWD: e.target.checked })} />
                  <span>Person with Disability (PWD)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={resForm.isIPMember} onChange={(e) => setResForm({ ...resForm, isIPMember: e.target.checked })} />
                  <span>Indigenous Peoples (IP) Member</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setResModalOpen(false)} className="px-4 py-2 text-slate-600 hover:text-[#0F2137] cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer">
                  {editingResCode ? 'Save Changes' : 'Register Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HOUSEHOLD MODAL */}
      {hhModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                {editingHhCode ? `Edit Household (${editingHhCode})` : 'Create Household'}
              </h2>
              <button type="button" onClick={() => setHhModalOpen(false)} className="cursor-pointer text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveHousehold} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Household Family Name *</label>
                  <input required value={hhForm.lastName} onChange={(e) => setHhForm({ ...hhForm, lastName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" placeholder="e.g. Dela Cruz" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select value={hhForm.status} onChange={(e) => setHhForm({ ...hhForm, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    <option>Active</option>
                    <option>Relocated</option>
                    <option>Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Address *</label>
                <input required value={hhForm.address} onChange={(e) => setHhForm({ ...hhForm, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" placeholder="14 Mabini St., Purok 1" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Latitude *</label>
                  <input type="number" step="any" min="-90" max="90" required value={hhForm.latt} onChange={(e) => setHhForm({ ...hhForm, latt: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md tabular-nums" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Longitude *</label>
                  <input type="number" step="any" min="-180" max="180" required value={hhForm.long} onChange={(e) => setHhForm({ ...hhForm, long: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md tabular-nums" />
                </div>
              </div>
              <LocationPickerMap
                lat={hhForm.latt}
                lng={hhForm.long}
                pinLabel={hhForm.lastName ? `${hhForm.lastName} Household` : 'Household Location'}
                onChange={(nextLat, nextLng) =>
                  setHhForm((prev) => ({ ...prev, latt: nextLat, long: nextLng }))
                }
              />
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setHhModalOpen(false)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer">
                  {editingHhCode ? 'Save Household' : 'Create Household'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
