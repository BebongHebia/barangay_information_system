import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Edit2,
  FileDown,
  Lock,
  Plus,
  Printer,
  ShieldAlert,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  apiFetch,
  apiFetchBlob,
  downloadCsv,
  formatDate,
  formatPHP,
  readFileAsDataUrl,
} from '../lib/api';
import { triggerModalPrint } from '../lib/print';
import { useSystemSettings } from '../lib/settings';
import type {
  CedulaRecord,
  DocumentRequest,
  DocumentType,
  PaymentRecord,
  Resident,
  StaffOfficial,
  UserRole,
} from '../types';
import { BarangaySeal } from './BarangaySeal';
import { PrintableCedulaModal } from './PrintableCedulaModal';

const PURPOSE_CATALOG: Record<string, string[]> = {
  'Employment & Professional Development': [
    'Local Job Application (Private Sector)',
    'Government Employment (Public Sector)',
    'First-Time Job Seeker (RA 11261)',
    'Overseas Employment (OFW)',
    'PRC Board Examination',
    'Military, PNP, BFP, or BJMP Enlistment',
    'Promotion Requirements (201 File Update)',
  ],
  'Business, Trade & Finance': [
    'New Business Permit Application',
    'Annual Business Permit Renewal',
    'Opening a Corporate or Personal Bank Account',
    'Commercial Loan Application',
    'Microfinance or Livelihood Loan Application',
    'Tricycle Franchise (MTOP/TODA) Application',
    'E-Commerce Merchant Registration',
  ],
  'Government Clearances & Identification': [
    'National Police Clearance Application',
    'NBI Clearance Application',
    'Philippine Passport Application (DFA)',
    "Voter's Registration (COMELEC)",
    'National ID / Postal ID Address Verification',
  ],
  'Financial Aid & Social Welfare': [
    'Hospitalization or Medical Assistance (DSWD/Malasakit)',
    'Scholarship or Educational Assistance Application',
    'Burial or Funeral Assistance',
    '4Ps or Social Amelioration Program Enrollment',
    'Financial Assistance',
    'Senior Citizen or PWD Card Application',
  ],
  'Civil, Legal & Property Logistics': [
    'Electric, Water, or Internet Utility Connection',
    'Fencing, Building, or Renovation Permit',
    'Marriage License Application',
    'Vehicle or Property Deed of Sale Verification',
    'School or Court Certificate of Good Moral Character',
    'Certificate to File Action (Katarungang Pambarangay)',
  ],
};

const PURPOSE_CATEGORIES = Object.keys(PURPOSE_CATALOG);
const DEFAULT_PURPOSE_CATEGORY = PURPOSE_CATEGORIES[0];
const DEFAULT_PURPOSE_TYPE = PURPOSE_CATALOG[DEFAULT_PURPOSE_CATEGORY][0];

interface DocumentsModuleProps {
  activeRole: UserRole;
  navSection?: 'requests' | 'cedulas' | 'templates' | 'payments';
}

export function DocumentsModule({ activeRole, navSection }: DocumentsModuleProps) {
  const { settings } = useSystemSettings();
  const [tab, setTab] = useState<'requests' | 'cedulas' | 'templates' | 'payments'>(
    navSection || 'requests'
  );

  useEffect(() => {
    if (navSection) setTab(navSection);
  }, [navSection]);
  const [documents, setDocuments] = useState<DocumentType[]>([]);
  const [requests, setRequests] = useState<DocumentRequest[]>([]);
  const [cedulas, setCedulas] = useState<CedulaRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [officials, setOfficials] = useState<StaffOfficial[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'ready'>('all');

  // New Request Modal
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqForm, setReqForm] = useState({
    docCode: '',
    resCode: '',
    purposeType: DEFAULT_PURPOSE_CATEGORY,
    purpose: DEFAULT_PURPOSE_TYPE,
    isBypass: false,
    bypassReason: '',
    onDutyOfficial: '',
    cedulaNo: '',
    cedulaBypassed: false,
    validity: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
  });
  const [cedulaCheck, setCedulaCheck] = useState<{
    checking: boolean;
    hasValidCedula: boolean;
    validCedula: CedulaRecord | null;
    latestCedula: CedulaRecord | null;
  } | null>(null);

  // Payment Modal (Treasurer / Admin)
  const [payTarget, setPayTarget] = useState<DocumentRequest | null>(null);
  const [payForm, setPayForm] = useState({ orNo: '', cedNo: '', amount: '0' });

  // Bypass Modal on existing unpaid request
  const [bypassTarget, setBypassTarget] = useState<DocumentRequest | null>(null);
  const [bypassForm, setBypassForm] = useState({ onDutyOfficial: '', bypassReason: '' });

  // Printable Certificate Modal
  const [printTarget, setPrintTarget] = useState<DocumentRequest | null>(null);

  // Cedula Print Confirmation Prompt & Printable Cedula Modal
  const [cedulaPrintPrompt, setCedulaPrintPrompt] = useState<CedulaRecord | null>(null);
  const [printCedulaTarget, setPrintCedulaTarget] = useState<CedulaRecord | null>(null);

  // New Cedula Modal
  const [cedModalOpen, setCedModalOpen] = useState(false);
  const [cedForm, setCedForm] = useState({
    resCode: '',
    cedNo: '',
    amount: '50',
    dateAcquired: new Date().toISOString().slice(0, 10),
    validity: `${new Date().getUTCFullYear()}-12-31`,
  });

  // Document Template CRUD Modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDocCode, setEditingDocCode] = useState<string | null>(null);
  const [docForm, setDocForm] = useState({ document: '', amount: '50', description: '' });

  const canPay = activeRole === 'Admin' || activeRole === 'Treasurer';
  const canManageTemplates = activeRole === 'Admin' || activeRole === 'Clerk';
  const canDeleteTemplate = activeRole === 'Admin';
  const activeOfficials = useMemo(() => {
    return officials
      .filter((o) => o.status === 'Active')
      .sort((a, b) => {
        const aIsKagawad = a.position.toLowerCase().includes('kagawad') ? 0 : 1;
        const bIsKagawad = b.position.toLowerCase().includes('kagawad') ? 0 : 1;
        return aIsKagawad - bIsKagawad;
      });
  }, [officials]);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [docs, reqs, ceds, pays, ress, offs] = await Promise.all([
        apiFetch<DocumentType[]>('/api/documents'),
        apiFetch<DocumentRequest[]>('/api/requests'),
        apiFetch<CedulaRecord[]>('/api/cedulas'),
        apiFetch<PaymentRecord[]>('/api/payments'),
        apiFetch<Resident[]>('/api/residents'),
        apiFetch<StaffOfficial[]>('/api/officials'),
      ]);
      setDocuments(docs);
      setRequests(reqs);
      setCedulas(ceds);
      setPayments(pays);
      setResidents(ress);
      setOfficials(offs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load document management data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Auto-detect valid cedula whenever resident selection changes in request modal
  async function checkResidentCedula(resCode: string) {
    if (!resCode) {
      setCedulaCheck(null);
      return;
    }
    setCedulaCheck({ checking: true, hasValidCedula: false, validCedula: null, latestCedula: null });
    try {
      const res = await apiFetch<{
        hasValidCedula: boolean;
        validCedula: CedulaRecord | null;
        latestCedula: CedulaRecord | null;
      }>(`/api/cedulas/check/${encodeURIComponent(resCode)}`);
      setCedulaCheck({ checking: false, ...res });
      setReqForm((prev) => ({
        ...prev,
        cedulaNo: res.validCedula ? res.validCedula.cedNo : '',
        cedulaBypassed: false,
      }));
    } catch {
      setCedulaCheck(null);
    }
  }

  const selectedDocForRequest = documents.find((d) => d.docCode === reqForm.docCode) || null;

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter === 'pending') return r.requestStatus === 'Pending Payment';
      if (statusFilter === 'ready') return ['Paid', 'Bypassed (Free)', 'Free', 'Printed'].includes(r.requestStatus);
      return true;
    });
  }, [requests, statusFilter]);

  function openNewRequest() {
    setReqForm({
      docCode: documents[0]?.docCode || '',
      resCode: '',
      purposeType: DEFAULT_PURPOSE_CATEGORY,
      purpose: DEFAULT_PURPOSE_TYPE,
      isBypass: false,
      bypassReason: '',
      onDutyOfficial: activeOfficials[0]?.code || '',
      cedulaNo: '',
      cedulaBypassed: false,
      validity: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    });
    setCedulaCheck(null);
    setReqModalOpen(true);
  }

  async function submitRequest(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ reqCode: string; requestStatus: string }>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          ...reqForm,
          onDutyOfficial: reqForm.onDutyOfficial || null,
          cedulaNo: reqForm.cedulaNo.trim() || null,
        }),
      });
      setReqModalOpen(false);
      setNotice(
        res.requestStatus === 'Pending Payment'
          ? `Request ${res.reqCode} created. Resident must settle payment at the Treasurer before printing.`
          : `Request ${res.reqCode} created (${res.requestStatus}) and ready for printing.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create document request.');
    }
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setError('');
    try {
      const res = await apiFetch<{ orNo: string }>(`/api/requests/${encodeURIComponent(payTarget.reqCode)}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          orNo: payForm.orNo.trim() || undefined,
          cedNo: payForm.cedNo.trim(),
          amount: Number(payForm.amount),
        }),
      });
      setPayTarget(null);
      setNotice(`Payment recorded (${res.orNo}). Document is now unlocked for printing.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment recording failed.');
    }
  }

  async function submitBypass(e: FormEvent) {
    e.preventDefault();
    if (!bypassTarget) return;
    setError('');
    try {
      await apiFetch(`/api/requests/${encodeURIComponent(bypassTarget.reqCode)}/bypass`, {
        method: 'POST',
        body: JSON.stringify(bypassForm),
      });
      setBypassTarget(null);
      setNotice(`Fee waived under attending official authority. Document unlocked for printing.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bypass authorization failed.');
    }
  }

  async function downloadPdf(req: DocumentRequest) {
    setError('');
    try {
      const blob = await apiFetchBlob(`/api/requests/${encodeURIComponent(req.reqCode)}/pdf`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${req.reqCode}_${(req.documentName || 'certificate').replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      await apiFetch(`/api/requests/${encodeURIComponent(req.reqCode)}/mark-printed`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF certificate.');
    }
  }

  async function handlePrintCertificate(req: DocumentRequest) {
    try {
      await apiFetch(`/api/requests/${encodeURIComponent(req.reqCode)}/mark-printed`, { method: 'POST' });
      await loadAll();
      triggerModalPrint();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare certificate for printing.');
    }
  }

  async function deleteRequest(reqCode: string) {
    try {
      await apiFetch(`/api/requests/${encodeURIComponent(reqCode)}`, { method: 'DELETE' });
      setNotice(`Deleted request ${reqCode}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete request.');
    }
  }

  async function submitCedula(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const created = await apiFetch<CedulaRecord>('/api/cedulas', {
        method: 'POST',
        body: JSON.stringify({
          resCode: cedForm.resCode,
          cedNo: cedForm.cedNo.trim() || undefined,
          amount: Number(cedForm.amount),
          dateAcquired: cedForm.dateAcquired,
          validity: cedForm.validity,
        }),
      });
      setCedModalOpen(false);
      await loadAll();
      setCedulaPrintPrompt(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue cedula.');
    }
  }

  async function saveDocumentType(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        document: docForm.document,
        amount: Number(docForm.amount),
        description: docForm.description,
      };
      if (editingDocCode) {
        await apiFetch(`/api/documents/${encodeURIComponent(editingDocCode)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Updated document type ${editingDocCode}.`);
      } else {
        await apiFetch('/api/documents', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('Added new document type.');
      }
      setDocModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save document type.');
    }
  }

  async function uploadPdfTemplate(e: ChangeEvent<HTMLInputElement>, docCode: string) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const base64Data = await readFileAsDataUrl(file);
      await apiFetch(`/api/documents/${encodeURIComponent(docCode)}/template`, {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      setNotice(`Uploaded fillable PDF template for ${docCode} (${file.name}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF template upload failed.');
    }
  }

  async function deleteDocType(docCode: string) {
    try {
      await apiFetch(`/api/documents/${encodeURIComponent(docCode)}`, { method: 'DELETE' });
      setNotice(`Deleted document type ${docCode}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete document type.');
    }
  }

  const totalCedulaAmount = cedulas.reduce((s, c) => s + Number(c.amount || 0), 0);
  const totalPaymentAmount = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs text-slate-500">
            Sub-System 02 · Certificates, Payment Gate & Separate Cedula Registry
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Document Management System
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCedForm({
                resCode: residents[0]?.code || '',
                cedNo: '',
                amount: '50',
                dateAcquired: todayIso,
                validity: `${new Date().getUTCFullYear()}-12-31`,
              });
              setCedModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2137] bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Issue Cedula
          </button>
          <button
            type="button"
            onClick={openNewRequest}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Document Request
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Segmented Navigation */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              ['requests', `Requests Queue (${requests.length})`],
              ['cedulas', `Cedulas & Report (${cedulas.length})`],
              ['templates', `Templates & Fees (${documents.length})`],
              ['payments', `Payment Report (${payments.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === k ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600 hover:text-[#0F2137]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'requests' && (
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
            {(
              [
                ['all', 'All'],
                ['pending', 'Pending Payment'],
                ['ready', 'Ready / Printed'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                  statusFilter === k ? 'bg-white text-[#0F2137]' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: REQUESTS QUEUE */}
      {tab === 'requests' && (
        <div className="no-print bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>
              Workflow: Clerk submits request → Resident pays at Treasurer (or Kagawad approves bypass) → Print / Download PDF unlocked.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Control No.</th>
                  <th className="py-3 px-4">Requester</th>
                  <th className="py-3 px-4">Document & Purpose</th>
                  <th className="py-3 px-4">Cedula</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr><td colSpan={7} className="py-10 text-center text-xs text-slate-500">Loading document requests...</td></tr>
                ) : filteredRequests.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-xs text-slate-500">No requests in this queue.</td></tr>
                ) : (
                  filteredRequests.map((req) => {
                    const isPrintable = ['Paid', 'Bypassed (Free)', 'Free', 'Printed'].includes(req.requestStatus);
                    return (
                      <tr key={req.reqCode} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {req.reqCode}
                          {req.payment?.orNo && (
                            <div className="text-[11px] text-slate-400">OR: {req.payment.orNo}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F2137]">{req.residentName}</div>
                          <div className="text-xs text-slate-500">{req.resCode} · {req.resType}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F2137]">
                            {req.documentName}
                            {req.hasTemplate && <span className="text-xs font-normal text-[#1D4ED8]"> · PDF tpl</span>}
                          </div>
                          <div className="text-xs text-slate-500">{req.purposeType} — {req.purpose}</div>
                          {req.isBypass === 1 ? (
                            <div className="text-xs text-[#15803D] mt-0.5">
                              Fee waived by {req.officialPosition || 'Kagawad'} {req.officialName}
                            </div>
                          ) : req.officialName ? (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              On duty: {req.officialPosition || 'Official'} {req.officialName}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {req.cedulaNo || (req.cedulaBypassed ? <span className="text-slate-400 font-sans">Bypassed</span> : '—')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {req.documentAmount === 0
                            ? 'Free'
                            : req.isBypass === 1
                            ? '₱0.00 (Waived)'
                            : formatPHP(req.documentAmount)}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              req.requestStatus === 'Pending Payment'
                                ? 'text-[#B45309]'
                                : 'text-[#15803D]'
                            }
                          >
                            {req.requestStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {!isPrintable ? (
                              <>
                                {canPay && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayTarget(req);
                                      setPayForm({
                                        orNo: '',
                                        cedNo: req.cedulaNo || '',
                                        amount: String(req.documentAmount ?? 0),
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#15803D] hover:bg-emerald-800 rounded cursor-pointer"
                                  >
                                    <Wallet className="w-3 h-3" />
                                    Record Payment
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBypassTarget(req);
                                    setBypassForm({
                                      onDutyOfficial: activeOfficials.find((o) => o.position.toLowerCase().includes('kagawad'))?.code || activeOfficials[0]?.code || '',
                                      bypassReason: '',
                                    });
                                  }}
                                  className="px-2 py-1 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                                >
                                  Bypass
                                </button>
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-400"
                                  title="Unpaid documents cannot be printed until settled at Treasurer or bypassed by a Kagawad"
                                >
                                  <Lock className="w-3 h-3" />
                                  Locked
                                </span>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPrintTarget(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F2137] border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                  Print
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadPdf(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] border border-blue-200 hover:bg-blue-50 rounded cursor-pointer"
                                  title="Download filled PDF certificate"
                                >
                                  <FileDown className="w-3 h-3" />
                                  PDF
                                </button>
                              </>
                            )}
                            {canManageTemplates && (
                              <button
                                type="button"
                                onClick={() => deleteRequest(req.reqCode)}
                                className="p-1 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                                title="Delete request"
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

      {/* TAB 2: SEPARATE CEDULA (CTC) REGISTRY & REPORT */}
      {tab === 'cedulas' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-surface">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                Community Tax Certificate (Cedula) Separate Report
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {cedulas.length} issued · Total Cedula Collections: <strong className="text-[#0F2137] font-mono">{formatPHP(totalCedulaAmount)}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `bmis-cedula-report-${todayIso}.csv`,
                    ['Cedula No.', 'Resident Code', 'Resident Name', 'Date Acquired', 'Valid Until', 'Amount (PHP)', 'Status', 'Issued By'],
                    cedulas.map((c) => [
                      c.cedNo,
                      c.resCode,
                      c.residentName,
                      c.dateAcquired,
                      c.validity,
                      c.amount.toFixed(2),
                      c.validity >= todayIso ? 'Valid' : 'Expired',
                      c.issuedBy,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2137] hover:bg-slate-800 rounded-md cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Report
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Cedula No.</th>
                  <th className="py-3 px-4">Taxpayer / Resident</th>
                  <th className="py-3 px-4">Date Acquired</th>
                  <th className="py-3 px-4">Valid Until</th>
                  <th className="py-3 px-4">Validity</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-6 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {cedulas.map((c) => {
                  const isValid = c.validity >= todayIso;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-6 font-mono text-xs text-[#0F2137] whitespace-nowrap">{c.cedNo}</td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-[#0F2137]">{c.residentName}</span>
                        <span className="text-xs font-mono text-slate-400"> · {c.resCode}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{formatDate(c.dateAcquired)}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{formatDate(c.validity)}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={isValid ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                          {isValid ? 'Valid' : 'Expired'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-medium whitespace-nowrap">
                        {formatPHP(c.amount)}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap no-print">
                        <button
                          type="button"
                          onClick={() => setPrintCedulaTarget(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F2137] border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          Print
                        </button>
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-50 font-semibold text-sm">
                  <td colSpan={5} className="py-3 px-6 text-right text-xs text-slate-600">
                    Total Cedula Collection
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F2137]">
                    {formatPHP(totalCedulaAmount)}
                  </td>
                  <td className="no-print" />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DOCUMENT TYPES & FILLABLE PDF TEMPLATES */}
      {tab === 'templates' && (
        <div className="no-print bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                Document Types, Pricing & Fillable PDF Templates
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload fillable AcroForm PDF files (matching fields like residentName, address, purpose, date, orNo, cedulaNo).
              </p>
            </div>
            {canManageTemplates && (
              <button
                type="button"
                onClick={() => {
                  setEditingDocCode(null);
                  setDocForm({ document: '', amount: '50', description: '' });
                  setDocModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Document Type
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Code</th>
                  <th className="py-3 px-4">Document Name</th>
                  <th className="py-3 px-4">PDF Template</th>
                  <th className="py-3 px-4 text-right">Fee</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {documents.map((doc) => (
                  <tr key={doc.docCode} className="hover:bg-slate-50/60">
                    <td className="py-3 px-6 font-mono text-xs text-slate-500 whitespace-nowrap">{doc.docCode}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F2137]">{doc.document}</div>
                      <div className="text-xs text-slate-500">{doc.description}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {doc.templateOriginalName ? (
                        <span className="font-mono text-[#15803D]">{doc.templateOriginalName}</span>
                      ) : (
                        <span className="text-slate-400">Built-in official layout</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap">
                      {doc.amount === 0 ? <span className="text-[#15803D]">Free</span> : formatPHP(doc.amount)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {canManageTemplates && (
                          <>
                            <label className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1D4ED8] border border-blue-200 hover:bg-blue-50 rounded cursor-pointer">
                              <Upload className="w-3 h-3" />
                              Upload PDF
                              <input
                                type="file"
                                accept="application/pdf"
                                className="hidden"
                                onChange={(e) => uploadPdfTemplate(e, doc.docCode)}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDocCode(doc.docCode);
                                setDocForm({
                                  document: doc.document,
                                  amount: String(doc.amount),
                                  description: doc.description || '',
                                });
                                setDocModalOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-[#0F2137] cursor-pointer"
                              title="Edit document type"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {canDeleteTemplate && (
                          <button
                            type="button"
                            onClick={() => deleteDocType(doc.docCode)}
                            className="p-1.5 text-slate-500 hover:text-[#B91C1C] cursor-pointer"
                            title="Delete document type"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: DOCUMENT PAYMENT COLLECTIONS REPORT */}
      {tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-surface">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                Official Document Payments Report (Excludes Cedulas)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {payments.length} official receipts · Total Collected: <strong className="font-mono text-[#0F2137]">{formatPHP(totalPaymentAmount)}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `bmis-document-payments-${todayIso}.csv`,
                    ['OR No.', 'Request Code', 'Resident', 'Document', 'Cedula No.', 'Amount (PHP)', 'Received By', 'Paid At'],
                    payments.map((p) => [
                      p.orNo,
                      p.reqCode,
                      p.residentName,
                      p.documentName,
                      p.cedNo,
                      p.amount.toFixed(2),
                      p.recieveBy,
                      p.paidAt,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2137] rounded-md cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Report
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">OR No.</th>
                  <th className="py-3 px-4">Request</th>
                  <th className="py-3 px-4">Payor & Document</th>
                  <th className="py-3 px-4">Cedula No.</th>
                  <th className="py-3 px-4">Received By</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-6 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-6 font-mono text-xs text-[#0F2137]">{p.orNo}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500">{p.reqCode}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F2137]">{p.residentName}</div>
                      <div className="text-xs text-slate-500">{p.documentName}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{p.cedNo || '—'}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{p.recieveBy}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">{formatDate(p.paidAt)}</td>
                    <td className="py-3 px-6 text-right font-mono text-xs tabular-nums font-medium">{formatPHP(p.amount)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold text-sm">
                  <td colSpan={6} className="py-3 px-6 text-right text-xs text-slate-600">Total Document Collections</td>
                  <td className="py-3 px-6 text-right font-mono tabular-nums text-[#0F2137]">{formatPHP(totalPaymentAmount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* NEW REQUEST MODAL */}
      {reqModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">Create Document Request</h2>
              <button type="button" onClick={() => setReqModalOpen(false)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submitRequest} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Document Type *</label>
                <select
                  required
                  value={reqForm.docCode}
                  onChange={(e) => setReqForm({ ...reqForm, docCode: e.target.value, isBypass: false })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {documents.map((d) => (
                    <option key={d.docCode} value={d.docCode}>
                      {d.document} — {d.amount === 0 ? 'Free' : formatPHP(d.amount)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Resident / Non-Resident *</label>
                <select
                  required
                  value={reqForm.resCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    setReqForm({ ...reqForm, resCode: code });
                    checkResidentCedula(code);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select individual...</option>
                  {residents.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.lastName}, {r.firstName} ({r.code} · {r.resType})
                    </option>
                  ))}
                </select>
              </div>

              {/* Automatic Cedula Detection Banner */}
              {cedulaCheck && !cedulaCheck.checking && (
                <div
                  className={`p-3 rounded-md border text-xs ${
                    cedulaCheck.hasValidCedula
                      ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
                      : 'bg-amber-50 border-amber-200 text-[#B45309]'
                  }`}
                >
                  {cedulaCheck.hasValidCedula && cedulaCheck.validCedula ? (
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Valid Cedula detected: <strong className="font-mono">{cedulaCheck.validCedula.cedNo}</strong> (valid until {formatDate(cedulaCheck.validCedula.validity)})
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        No valid Cedula on file
                        {cedulaCheck.latestCedula ? ` (last expired ${formatDate(cedulaCheck.latestCedula.validity)})` : ''}.
                        Enter a Cedula No.# below or enable bypass.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cedula No.#</label>
                  <input
                    type="text"
                    disabled={reqForm.cedulaBypassed}
                    value={reqForm.cedulaNo}
                    onChange={(e) => setReqForm({ ...reqForm, cedulaNo: e.target.value })}
                    placeholder="Auto-filled or enter manual CTC #"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md disabled:bg-slate-100"
                  />
                </div>
                <label className="inline-flex items-center gap-2 pb-2.5 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={reqForm.cedulaBypassed}
                    onChange={(e) => setReqForm({ ...reqForm, cedulaBypassed: e.target.checked, cedulaNo: e.target.checked ? '' : reqForm.cedulaNo })}
                  />
                  <span>Bypass Cedula Check</span>
                </label>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Purpose Category *</label>
                  <select
                    required
                    value={reqForm.purposeType}
                    onChange={(e) => {
                      const nextCategory = e.target.value;
                      const options = PURPOSE_CATALOG[nextCategory] || [];
                      setReqForm({
                        ...reqForm,
                        purposeType: nextCategory,
                        purpose: options[0] || '',
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {PURPOSE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Purpose Type *</label>
                  <select
                    required
                    value={reqForm.purpose}
                    onChange={(e) => setReqForm({ ...reqForm, purpose: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {(PURPOSE_CATALOG[reqForm.purposeType] || []).map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    On-Duty Kagawad / Barangay Official *
                  </label>
                  <select
                    required={activeOfficials.length > 0}
                    value={reqForm.onDutyOfficial}
                    onChange={(e) => setReqForm({ ...reqForm, onDutyOfficial: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">
                      {activeOfficials.length > 0
                        ? 'Select on-duty official...'
                        : 'No active officials on file'}
                    </option>
                    {activeOfficials.map((o) => (
                      <option key={o.code} value={o.code}>
                        Hon. {o.fullName} — {o.position}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Valid Until *</label>
                  <input
                    type="date"
                    required
                    value={reqForm.validity}
                    onChange={(e) => setReqForm({ ...reqForm, validity: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {/* Payment Bypass Section (only for paid documents) */}
              {selectedDocForRequest && selectedDocForRequest.amount > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <label className="inline-flex items-center gap-2 font-medium text-[#0F2137] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reqForm.isBypass}
                      onChange={(e) => setReqForm({ ...reqForm, isBypass: e.target.checked })}
                    />
                    <span>Bypass Payment (Free via On-Duty Kagawad / Official Approval)</span>
                  </label>
                  {reqForm.isBypass && (
                    <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-md p-3">
                      <p className="text-[11px] text-slate-600">
                        This fee waiver will be authorized under the selected On-Duty Kagawad / Barangay Official above.
                      </p>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Reason for Fee Waiver *</label>
                        <input
                          required
                          value={reqForm.bypassReason}
                          onChange={(e) => setReqForm({ ...reqForm, bypassReason: e.target.value })}
                          placeholder="e.g. Indigent / emergency assistance requested to Kagawad on duty"
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setReqModalOpen(false)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer">
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TREASURER PAYMENT MODAL */}
      {payTarget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">Record Payment · {payTarget.reqCode}</h2>
              <button type="button" onClick={() => setPayTarget(null)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submitPayment} className="p-6 space-y-4 text-xs">
              <p className="text-slate-600">
                Payor: <strong className="text-[#0F2137]">{payTarget.residentName}</strong> · {payTarget.documentName}
              </p>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Official Receipt (OR) No. (auto if blank)</label>
                <input value={payForm.orNo} onChange={(e) => setPayForm({ ...payForm, orNo: e.target.value })} placeholder="Auto-generated OR-2026-XXXX" className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Cedula No.</label>
                <input value={payForm.cedNo} onChange={(e) => setPayForm({ ...payForm, cedNo: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount Collected (PHP) *</label>
                <input type="number" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#15803D] hover:bg-emerald-800 rounded-md cursor-pointer">
                  Confirm Payment & Unlock Print
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* KAGAWAD BYPASS MODAL */}
      {bypassTarget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">Authorize Payment Bypass</h2>
              <button type="button" onClick={() => setBypassTarget(null)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submitBypass} className="p-6 space-y-4 text-xs">
              <p className="text-slate-600">
                Waive fee of <strong className="font-mono text-[#0F2137]">{formatPHP(bypassTarget.documentAmount)}</strong> for {bypassTarget.residentName} ({bypassTarget.documentName}). An attending Kagawad or official must authorize this waiver.
              </p>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Attending Kagawad / Councilor *</label>
                <select required value={bypassForm.onDutyOfficial} onChange={(e) => setBypassForm({ ...bypassForm, onDutyOfficial: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                  <option value="">Select official...</option>
                  {activeOfficials.map((o) => (
                    <option key={o.code} value={o.code}>Hon. {o.fullName} — {o.position}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Reason / Justification *</label>
                <input required minLength={3} value={bypassForm.bypassReason} onChange={(e) => setBypassForm({ ...bypassForm, bypassReason: e.target.value })} placeholder="Approved fee waiver reason..." className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setBypassTarget(null)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer">
                  Approve Waiver & Unlock Print
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ISSUE CEDULA MODAL */}
      {cedModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">Issue Community Tax Certificate (Cedula)</h2>
              <button type="button" onClick={() => setCedModalOpen(false)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submitCedula} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Resident *</label>
                <select required value={cedForm.resCode} onChange={(e) => setCedForm({ ...cedForm, resCode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                  {residents.map((r) => (
                    <option key={r.code} value={r.code}>{r.lastName}, {r.firstName} ({r.code})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cedula No. (auto if blank)</label>
                  <input value={cedForm.cedNo} onChange={(e) => setCedForm({ ...cedForm, cedNo: e.target.value })} placeholder="CTC-2026-XXXX" className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tax Amount (PHP) *</label>
                  <input type="number" step="0.01" required min="1" value={cedForm.amount} onChange={(e) => setCedForm({ ...cedForm, amount: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date Acquired *</label>
                  <input type="date" required value={cedForm.dateAcquired} onChange={(e) => setCedForm({ ...cedForm, dateAcquired: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Valid Until *</label>
                  <input type="date" required value={cedForm.validity} onChange={(e) => setCedForm({ ...cedForm, validity: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setCedModalOpen(false)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer">Issue Cedula</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT DOCUMENT TYPE MODAL */}
      {docModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                {editingDocCode ? `Edit Document (${editingDocCode})` : 'Add Document Type'}
              </h2>
              <button type="button" onClick={() => setDocModalOpen(false)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveDocumentType} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Document Title *</label>
                <input required value={docForm.document} onChange={(e) => setDocForm({ ...docForm, document: e.target.value })} placeholder="e.g. Barangay Solo Parent Certification" className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Price (PHP — set 0 for Free) *</label>
                <input type="number" step="0.01" min="0" required value={docForm.amount} onChange={(e) => setDocForm({ ...docForm, amount: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea rows={3} value={docForm.description} onChange={(e) => setDocForm({ ...docForm, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setDocModalOpen(false)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer">Save Document</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE OFFICIAL CERTIFICATE MODAL */}
      {printTarget && (
        <div
          className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/60 flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Printable certificate ${printTarget.reqCode}`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPrintTarget(null);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrintTarget(null);
          }}
        >
          <div className="bg-white rounded-lg max-w-3xl w-full shadow-xl print-surface my-auto overflow-hidden">
            <div className="no-print sticky top-0 z-10 bg-white px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#0F2137]">
                Official Certificate Preview · {printTarget.reqCode}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadPdf(printTarget)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintCertificate(printTarget)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Certificate
                </button>
                <button
                  type="button"
                  onClick={() => setPrintTarget(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                  aria-label="Close printable certificate"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
              </div>
            </div>

            <div className="p-8 sm:p-12">
              <div className="border-2 border-[#0F2137] p-8 sm:p-10">
                <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#0F2137]">
                  <BarangaySeal className="w-16 h-16 shrink-0" />
                  <div className="text-center flex-1">
                    <p className="text-xs text-slate-600">Republic of the Philippines</p>
                    <p className="text-xs text-slate-600">
                      Province of {settings.province} · Municipality of {settings.municipality}
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#0F2137] mt-1">
                      {settings.barangayName.toUpperCase()}
                    </h2>
                    <p className="text-xs font-semibold text-[#1D4ED8] mt-0.5">
                      Office of the Punong Barangay
                    </p>
                    {settings.address && (
                      <p className="text-[10px] text-slate-500 mt-0.5">{settings.address}</p>
                    )}
                  </div>
                  <div className="w-16 shrink-0" />
                </div>

                <div className="text-center my-8">
                  <h3 className="font-display text-2xl font-bold tracking-tight text-[#0F2137]">
                    {printTarget.documentName}
                  </h3>
                  <p className="font-mono text-xs text-slate-500 mt-1">
                    Control No.: {printTarget.reqCode}
                  </p>
                </div>

                <div className="space-y-5 text-sm leading-7 text-slate-800">
                  <p className="font-semibold text-[#0F2137]">TO WHOM IT MAY CONCERN:</p>
                  <p className="indent-8">
                    This is to certify that <strong className="text-[#0F2137]">{printTarget.residentName}</strong>,
                    registered as a <strong>{printTarget.resType}</strong> with recorded address at{' '}
                    <strong>{printTarget.residentAddress}</strong>, is personally known to be of good moral
                    standing and has no pending derogatory record on file in this Barangay as of the date of issuance.
                  </p>
                  <p className="indent-8">
                    This <strong>{printTarget.documentName}</strong> is issued upon request for the purpose of{' '}
                    <strong>{printTarget.purpose}</strong> ({printTarget.purposeType}).
                  </p>
                  <p className="indent-8">
                    Issued this <strong>{formatDate(new Date().toISOString())}</strong> at {settings.barangayName},{' '}
                    {settings.municipality}, {settings.province}. Valid until{' '}
                    <strong>{formatDate(printTarget.validity)}</strong>.
                  </p>
                </div>

                <div className="mt-16 flex justify-end">
                  <div className="text-center w-64">
                    <div className="border-b border-[#0F2137] pb-1 font-display font-bold text-sm text-[#0F2137]">
                      {printTarget.officialName
                        ? `HON. ${printTarget.officialName.toUpperCase()}`
                        : settings.punongBarangay.toUpperCase()}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {printTarget.officialPosition || 'Punong Barangay'}
                    </p>
                    {printTarget.isBypass === 1 && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Authorized Fee Waiver Approver
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-12 pt-4 border-t border-slate-200 grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-600">
                  <div>OR No.: {printTarget.payment?.orNo || (printTarget.isBypass ? 'WAIVED (BYPASS)' : 'FREE / EXEMPT')}</div>
                  <div className="text-right">Cedula No.: {printTarget.cedulaNo || 'Bypassed'}</div>
                  <div>Amount Paid: {printTarget.isBypass ? '₱0.00 (Waived)' : formatPHP(printTarget.payment?.amount ?? printTarget.documentAmount)}</div>
                  <div className="text-right">Valid Until: {formatDate(printTarget.validity)}</div>
                </div>
              </div>
            </div>

            <div className="no-print px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                Press Esc or click Close to exit printable preview
              </span>
              <button
                type="button"
                onClick={() => setPrintTarget(null)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                Close Printable
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ASK BEFORE PRINTING CEDULA MODAL */}
      {cedulaPrintPrompt && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cedula-print-prompt-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setNotice(`Community Tax Certificate (${cedulaPrintPrompt.cedNo}) recorded without printing.`);
              setCedulaPrintPrompt(null);
            }
          }}
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="cedula-print-prompt-title" className="font-display text-base font-bold text-[#0F2137]">
                Print Community Tax Certificate?
              </h2>
              <button
                type="button"
                onClick={() => {
                  setNotice(`Community Tax Certificate (${cedulaPrintPrompt.cedNo}) recorded without printing.`);
                  setCedulaPrintPrompt(null);
                }}
                className="text-slate-400 hover:text-[#0F2137] cursor-pointer"
                aria-label="Close prompt"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-4 text-xs text-slate-600 space-y-2 leading-relaxed">
              <p>
                Cedula <strong className="font-mono text-[#0F2137]">{cedulaPrintPrompt.cedNo}</strong> for{' '}
                <strong className="text-[#0F2137]">{cedulaPrintPrompt.residentName || cedulaPrintPrompt.resCode}</strong> has been saved to the registry.
              </p>
              <p>
                Would you like to print this Cedula now? Choose <strong>No, Record Only</strong> if the resident already obtained a printed Cedula from another barangay.
              </p>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setNotice(`Community Tax Certificate (${cedulaPrintPrompt.cedNo}) recorded without printing.`);
                  setCedulaPrintPrompt(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
              >
                No, Record Only
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = cedulaPrintPrompt;
                  setCedulaPrintPrompt(null);
                  setNotice(`Community Tax Certificate (${target.cedNo}) issued and logged.`);
                  setPrintCedulaTarget(target);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Yes, Print Cedula
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE CEDULA MODAL */}
      {printCedulaTarget && (
        <PrintableCedulaModal
          cedula={printCedulaTarget}
          onClose={() => setPrintCedulaTarget(null)}
        />
      )}
    </div>
  );
}
