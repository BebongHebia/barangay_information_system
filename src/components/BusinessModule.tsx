import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Edit2,
  FileWarning,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatDate } from '../lib/api';
import { triggerModalPrint } from '../lib/print';
import { useSystemSettings } from '../lib/settings';
import type { BusinessCategory, BusinessRecord, Resident } from '../types';
import { BarangaySeal } from './BarangaySeal';
import { LocationPickerMap } from './LocationPickerMap';

const PRODUCT_SERVICE_CATALOG: Record<string, string[]> = {
  '1. Food & Beverage (F&B)': [
    'Sari-sari stores and micro-convenience shops',
    'Carinderias, eateries, and turo-turo stalls',
    'Bakeries and panaderias',
    'Food carts, kiosks, and food trucks (street food, milk tea, juice bars)',
    'Cafes and specialty coffee shops',
    'Casual & fine dining restaurants',
    'Catering services',
    'Home-based food production (native delicacies, baked goods, preserved meats)',
    'Meat, fish, and produce markets (palengke stalls)',
  ],
  '2. Real Estate & Property': [
    'Residential leasing (apartments, boarding houses, dormitories, condo rentals)',
    'Commercial leasing (office spaces, retail stalls, warehouses)',
    'Real estate brokerage and sales agencies',
    'Property management services',
    'Land development and subdivision construction',
    'Co-working spaces and event venue rentals',
  ],
  '3. Retail & Wholesale Trade': [
    'Hardware and construction supply stores',
    'Agri-vet supplies (feeds, fertilizers, farm equipment)',
    'Pharmacy and medical supply stores',
    'Apparel, footwear, and accessory boutiques',
    'Auto and motorcycle parts shops',
    'Electronic and appliance retail',
    'E-commerce and online buy-and-sell shops',
    'Wholesale distribution hubs (beverages, dry goods, consumer goods)',
    'LPG and fuel distribution stations',
  ],
  '4. Personal & Wellness Services': [
    'Barbershops and beauty salons',
    'Spas, massage centers, and nail care salons',
    'Fitness gyms and sports facilities',
    'Tailoring and dressmaking shops',
    'Tattoo and body art studios',
  ],
  '5. Essential Household & Repair Services': [
    'Laundromats (self-service and full-service)',
    'Water refilling stations',
    'Automotive repair, vulcanizing, and car washes',
    'Electronics and appliance repair shops',
    'Junk shops and recycling centers',
    'Pest control and disinfection services',
  ],
  '6. Professional & Technical Services': [
    'Printing, signage, and advertising hubs',
    'Accounting, auditing, and bookkeeping services',
    'Legal practices and notary offices',
    'Architecture, engineering, and construction firms',
    'IT, web development, and digital marketing agencies',
    'Photography and videography studios',
  ],
  '7. Financial, Administrative & Logistics': [
    'Payment hubs and remittance centers',
    'Pawnshops and micro-lending offices',
    'Courier, delivery, and logistics agents',
    'Travel, tour, and ticketing agencies',
    'Security agencies and manpower staffing',
  ],
  '8. Agriculture, Livestock & Natural Resources': [
    'Crop farming (rice, corn, high-value vegetables, fruits)',
    'Livestock and poultry raising (hog raising, egg farms, broiler production)',
    'Aquaculture (fishponds, fish cages, hatcheries)',
    'Nursery and ornamental plant trade',
  ],
};

const PRODUCT_SERVICE_CATEGORIES = Object.keys(PRODUCT_SERVICE_CATALOG);
const DEFAULT_PS_CATEGORY = PRODUCT_SERVICE_CATEGORIES[0];
const DEFAULT_PS_ITEM = PRODUCT_SERVICE_CATALOG[DEFAULT_PS_CATEGORY][0];

function findProductServiceCategory(productService: string): string {
  for (const [cat, items] of Object.entries(PRODUCT_SERVICE_CATALOG)) {
    if (items.includes(productService)) return cat;
  }
  return DEFAULT_PS_CATEGORY;
}

export function BusinessModule({ navSection }: { navSection?: 'list' | 'alerts' | 'categories' }) {
  const { settings } = useSystemSettings();
  const [tab, setTab] = useState<'list' | 'alerts' | 'categories'>(navSection || 'list');

  useEffect(() => {
    if (navSection) setTab(navSection);
  }, [navSection]);
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [categories, setCategories] = useState<BusinessCategory[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Business modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [productServiceGroup, setProductServiceGroup] = useState(DEFAULT_PS_CATEGORY);
  const [form, setForm] = useState({
    resCode: '',
    businessName: '',
    description: '',
    address: '',
    category: '',
    productService: DEFAULT_PS_ITEM,
    latt: '14.1494',
    long: '121.3145',
    checkedRequirements: [] as string[],
    validity: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
  });

  // Closure Certificate Modal
  const [closureTarget, setClosureTarget] = useState<BusinessRecord | null>(null);
  const [closureReason, setClosureReason] = useState('Failure to renew expired Barangay Business Permit despite grace period.');
  const [printDoc, setPrintDoc] = useState<{ mode: 'permit' | 'closure'; biz: BusinessRecord } | null>(null);

  // Category & Requirements forms
  const [newCatName, setNewCatName] = useState('');
  const [newCatReqs, setNewCatReqs] = useState('Sanitary Clearance, DTI Business Name Registration');
  const [addReqDraft, setAddReqDraft] = useState<Record<string, string>>({});

  async function loadAll() {
    setLoading(true);
    try {
      const [bRows, cRows, rRows] = await Promise.all([
        apiFetch<BusinessRecord[]>('/api/businesses'),
        apiFetch<BusinessCategory[]>('/api/business-categories'),
        apiFetch<Resident[]>('/api/residents'),
      ]);
      setBusinesses(bRows);
      setCategories(cRows);
      setResidents(rRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load businesses.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const expiring = businesses.filter((b) => b.expiryState === 'Expiring Soon');
  const expired = businesses.filter((b) => b.expiryState === 'Expired');
  const selectedCategoryObj = categories.find((c) => c.categoryCode === form.category) || null;

  function openCreate() {
    setEditingCode(null);
    setProductServiceGroup(DEFAULT_PS_CATEGORY);
    setForm({
      resCode: residents[0]?.code || '',
      businessName: '',
      description: '',
      address: '',
      category: categories[0]?.categoryCode || '',
      productService: DEFAULT_PS_ITEM,
      latt: '14.1494',
      long: '121.3145',
      checkedRequirements: [],
      validity: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    });
    setModalOpen(true);
  }

  function openEdit(b: BusinessRecord) {
    setEditingCode(b.businessCode);
    const matchedGroup = b.productService ? findProductServiceCategory(b.productService) : DEFAULT_PS_CATEGORY;
    setProductServiceGroup(matchedGroup);
    setForm({
      resCode: b.resCode,
      businessName: b.businessName,
      description: b.description || '',
      address: b.address,
      category: b.category,
      productService: b.productService || DEFAULT_PS_ITEM,
      latt: b.latt !== null ? String(b.latt) : '',
      long: b.long !== null ? String(b.long) : '',
      checkedRequirements: b.checkedRequirements || [],
      validity: b.validity || new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    });
    setModalOpen(true);
  }

  async function saveBusiness(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...form,
        latt: form.latt ? Number(form.latt) : null,
        long: form.long ? Number(form.long) : null,
      };
      if (editingCode) {
        await apiFetch(`/api/businesses/${encodeURIComponent(editingCode)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Updated business ${editingCode}.`);
      } else {
        await apiFetch('/api/businesses', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('Registered new business and issued active permit.');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save business.');
    }
  }

  async function renewBusiness(b: BusinessRecord) {
    const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    await apiFetch(`/api/businesses/${encodeURIComponent(b.businessCode)}/renew`, {
      method: 'POST',
      body: JSON.stringify({ validity: nextYear }),
    });
    setNotice(`Renewed ${b.businessName} until ${formatDate(nextYear)}.`);
    await loadAll();
  }

  async function confirmClosure(e: FormEvent) {
    e.preventDefault();
    if (!closureTarget) return;
    try {
      await apiFetch(`/api/businesses/${encodeURIComponent(closureTarget.businessCode)}/closure`, {
        method: 'POST',
        body: JSON.stringify({ reason: closureReason }),
      });
      const updated = {
        ...closureTarget,
        status: 'Closed',
        expiryState: 'Closed' as const,
        closureIssuedAt: new Date().toISOString().slice(0, 10),
        closureReason,
      };
      setClosureTarget(null);
      setPrintDoc({ mode: 'closure', biz: updated });
      setNotice(`Issued closure order for ${closureTarget.businessName}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue closure certificate.');
    }
  }

  async function deleteBusiness(code: string) {
    await apiFetch(`/api/businesses/${encodeURIComponent(code)}`, { method: 'DELETE' });
    setNotice(`Removed business record ${code}.`);
    await loadAll();
  }

  async function createCategory(e: FormEvent) {
    e.preventDefault();
    const list = newCatReqs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await apiFetch('/api/business-categories', {
      method: 'POST',
      body: JSON.stringify({ categoryName: newCatName, requirements: list }),
    });
    setNewCatName('');
    setNewCatReqs('');
    setNotice('Created new business category and requirements.');
    await loadAll();
  }

  async function addRequirement(catCode: string) {
    const text = (addReqDraft[catCode] || '').trim();
    if (!text) return;
    await apiFetch(`/api/business-categories/${encodeURIComponent(catCode)}/requirements`, {
      method: 'POST',
      body: JSON.stringify({ requirements: text }),
    });
    setAddReqDraft({ ...addReqDraft, [catCode]: '' });
    await loadAll();
  }

  async function removeRequirement(reqId: number) {
    await apiFetch(`/api/business-requirements/${reqId}`, { method: 'DELETE' });
    await loadAll();
  }

  function toggleReq(label: string) {
    setForm((prev) => ({
      ...prev,
      checkedRequirements: prev.checkedRequirements.includes(label)
        ? prev.checkedRequirements.filter((x) => x !== label)
        : [...prev.checkedRequirements, label],
    }));
  }

  const displayedList = tab === 'alerts' ? [...expired, ...expiring] : businesses;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Sub-System 04 · Establishments, Clearance Requirements & Closure Certificates
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Business Permit & Registration
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Register Business
        </button>
      </div>

      {error && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="no-print flex items-center justify-between px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {(expired.length > 0 || expiring.length > 0) && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#0F2137]">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
            <span className="tabular-nums">
              <strong className="text-[#B91C1C]">{expired.length} expired</strong> permit{expired.length === 1 ? '' : 's'} eligible for closure certificate · <strong className="text-[#B45309]">{expiring.length} expiring soon</strong> (within 30 days)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className="font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
          >
            View Expiry Queue
          </button>
        </div>
      )}

      <div className="no-print inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('list')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
            tab === 'list' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
          }`}
        >
          All Businesses ({businesses.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
            tab === 'alerts' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
          }`}
        >
          Expiring & Expired ({expired.length + expiring.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
            tab === 'categories' ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
          }`}
        >
          Categories & Requirements ({categories.length})
        </button>
      </div>

      {/* BUSINESSES TABLE */}
      {(tab === 'list' || tab === 'alerts') && (
        <div className="no-print bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Business & Permit</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Requirements</th>
                  <th className="py-3 px-4">Validity</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">Loading business records...</td></tr>
                ) : displayedList.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">No businesses in this view.</td></tr>
                ) : (
                  displayedList.map((b) => {
                    const reqTotal = b.requiredList?.length ?? 0;
                    const reqDone = (b.requiredList || []).filter((rq) =>
                      b.checkedRequirements.includes(rq.requirements)
                    ).length;
                    const stateClass =
                      b.expiryState === 'Expired' || b.expiryState === 'Closed'
                        ? 'text-[#B91C1C]'
                        : b.expiryState === 'Expiring Soon'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]';
                    return (
                      <tr key={b.businessCode} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F2137]">{b.businessName}</div>
                          <div className="text-xs text-slate-500 font-mono">
                            {b.businessCode} · {b.permitNo || 'No permit'} · <span className="font-sans">{b.address}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-[#0F2137]">{b.ownerName}</div>
                          <div className="text-slate-500">{b.ownerResType}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-slate-700">{b.categoryName}</div>
                          {b.productService && (
                            <div className="text-slate-500 mt-0.5 max-w-xs truncate" title={b.productService}>
                              {b.productService}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums">
                          <span className={reqDone < reqTotal ? 'text-[#B45309]' : 'text-[#15803D]'}>
                            {reqDone}/{reqTotal} cleared
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <div className="font-mono tabular-nums text-[#0F2137]">{formatDate(b.validity)}</div>
                          <div className={`font-semibold tabular-nums ${stateClass}`}>
                            {b.expiryState}
                            {b.expiryState === 'Expired' && b.daysRemaining != null ? ` · ${Math.abs(b.daysRemaining)}d overdue` : ''}
                            {b.expiryState === 'Expiring Soon' && b.daysRemaining != null ? ` · ${b.daysRemaining}d left` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {(b.expiryState === 'Expired' || b.expiryState === 'Expiring Soon' || b.expiryState === 'Closed') && (
                              <button
                                type="button"
                                onClick={() => renewBusiness(b)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#15803D] border border-emerald-200 hover:bg-emerald-50 rounded cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Renew
                              </button>
                            )}
                            {b.expiryState === 'Expired' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setClosureTarget(b);
                                  setClosureReason('Expired Barangay Business Permit not renewed within the prescribed renewal window.');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-red-800 rounded cursor-pointer"
                              >
                                <FileWarning className="w-3 h-3" />
                                Serve Closure
                              </button>
                            )}
                            {b.expiryState === 'Closed' ? (
                              <button
                                type="button"
                                onClick={() => setPrintDoc({ mode: 'closure', biz: b })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#B91C1C] border border-red-200 rounded cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                Closure Cert.
                              </button>
                            ) : (
                              b.expiryState !== 'Expired' && (
                                <button
                                  type="button"
                                  onClick={() => setPrintDoc({ mode: 'permit', biz: b })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F2137] border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                  Permit
                                </button>
                              )
                            )}
                            <button type="button" onClick={() => openEdit(b)} className="p-1.5 text-slate-500 hover:text-[#0F2137] cursor-pointer" title="Edit business">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => deleteBusiness(b.businessCode)} className="p-1.5 text-slate-500 hover:text-[#B91C1C] cursor-pointer" title="Delete business">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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

      {/* CATEGORIES & DYNAMIC REQUIREMENTS MANAGER */}
      {tab === 'categories' && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            {categories.map((cat) => (
              <div key={cat.categoryCode} className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0F2137]">{cat.categoryName}</h3>
                    <p className="text-xs font-mono text-slate-400">{cat.categoryCode}</p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {cat.requirements.length} requirement{cat.requirements.length === 1 ? '' : 's'}
                  </span>
                </div>
                <ul className="divide-y divide-slate-100 my-2 text-xs">
                  {cat.requirements.map((rq) => (
                    <li key={rq.id} className="py-2 flex items-center justify-between gap-2 text-slate-700">
                      <span>{rq.requirements}</span>
                      <button
                        type="button"
                        onClick={() => removeRequirement(rq.id)}
                        className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                        title="Remove requirement"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 mt-3">
                  <input
                    type="text"
                    value={addReqDraft[cat.categoryCode] || ''}
                    onChange={(e) => setAddReqDraft({ ...addReqDraft, [cat.categoryCode]: e.target.value })}
                    placeholder="Add required clearance (e.g. Sanitary Clearance)..."
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => addRequirement(cat.categoryCode)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2137] rounded-md cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4">
            <form onSubmit={createCategory} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
              <h3 className="font-display text-sm font-bold text-[#0F2137]">New Business Category</h3>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category Name *</label>
                <input required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="e.g. Water Refilling Station" className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Initial Requirements (comma-separated)</label>
                <textarea rows={3} value={newCatReqs} onChange={(e) => setNewCatReqs(e.target.value)} placeholder="Sanitary Clearance, Potability Test, DTI Registration" className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <button type="submit" className="w-full py-2 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer">
                Create Category
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REGISTER / EDIT BUSINESS MODAL */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F2137]">
                {editingCode ? `Edit Business (${editingCode})` : 'Register Business Establishment'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveBusiness} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Business Name *</label>
                  <input required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Owner (Resident or Non-Resident) *</label>
                  <select required value={form.resCode} onChange={(e) => setForm({ ...form, resCode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    {residents.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.lastName}, {r.firstName} ({r.resType})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Business Category (for Permit Requirements) *
                  </label>
                  <select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value, checkedRequirements: [] })} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
                    {categories.map((c) => (
                      <option key={c.categoryCode} value={c.categoryCode}>{c.categoryName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Permit Valid Until *</label>
                  <input type="date" required value={form.validity} onChange={(e) => setForm({ ...form, validity: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product &amp; Service Industry *</label>
                  <select
                    required
                    value={productServiceGroup}
                    onChange={(e) => {
                      const nextGroup = e.target.value;
                      setProductServiceGroup(nextGroup);
                      const firstItem = PRODUCT_SERVICE_CATALOG[nextGroup]?.[0] || '';
                      setForm({ ...form, productService: firstItem });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {PRODUCT_SERVICE_CATEGORIES.map((group) => (
                      <option key={group} value={group}>{group}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Product &amp; Service Type *</label>
                  <select
                    required
                    value={form.productService}
                    onChange={(e) => setForm({ ...form, productService: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {form.productService &&
                      !(PRODUCT_SERVICE_CATALOG[productServiceGroup] || []).includes(form.productService) && (
                        <option value={form.productService}>{form.productService} (Existing)</option>
                      )}
                    {(PRODUCT_SERVICE_CATALOG[productServiceGroup] || []).map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Establishment Address *</label>
                <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" placeholder="e.g. Stall 4, Public Market, Brgy. San Isidro" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Latitude (GIS)</label>
                  <input type="number" step="any" min="-90" max="90" value={form.latt} onChange={(e) => setForm({ ...form, latt: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md tabular-nums" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Longitude (GIS)</label>
                  <input type="number" step="any" min="-180" max="180" value={form.long} onChange={(e) => setForm({ ...form, long: e.target.value })} className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md tabular-nums" />
                </div>
              </div>
              <LocationPickerMap
                lat={form.latt}
                lng={form.long}
                pinLabel={form.businessName ? form.businessName : 'Business Location'}
                pinColor="#B45309"
                onChange={(nextLat, nextLng) =>
                  setForm((prev) => ({ ...prev, latt: nextLat, long: nextLng }))
                }
              />

              {selectedCategoryObj && (
                <div className="pt-3 border-t border-slate-200">
                  <p className="font-semibold text-[#0F2137] mb-2">
                    Category Requirements Checklist ({selectedCategoryObj.categoryName})
                  </p>
                  <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-md p-3">
                    {selectedCategoryObj.requirements.map((rq) => (
                      <label key={rq.id} className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={form.checkedRequirements.includes(rq.requirements)}
                          onChange={() => toggleReq(rq.requirements)}
                        />
                        <span>{rq.requirements}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md cursor-pointer">
                  {editingCode ? 'Save Changes' : 'Register & Issue Permit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SERVE CLOSURE CONFIRMATION MODAL */}
      {closureTarget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#B91C1C]">Issue Closure Certificate</h2>
              <button type="button" onClick={() => setClosureTarget(null)} className="cursor-pointer text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={confirmClosure} className="p-6 space-y-4 text-xs">
              <p className="text-slate-600">
                Generate an official Notice & Certificate of Closure for <strong className="text-[#0F2137]">{closureTarget.businessName}</strong> (expired {formatDate(closureTarget.validity)}).
              </p>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Grounds for Closure *</label>
                <textarea rows={3} required minLength={5} value={closureReason} onChange={(e) => setClosureReason(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setClosureTarget(null)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-semibold text-white bg-[#B91C1C] hover:bg-red-800 rounded-md cursor-pointer">
                  Confirm & Generate Certificate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE PERMIT / CLOSURE CERTIFICATE */}
      {printDoc && (
        <div
          className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/60 flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrintDoc(null);
          }}
        >
          <div className="bg-white rounded-lg max-w-3xl w-full shadow-xl print-surface my-auto overflow-hidden">
            <div className="no-print sticky top-0 z-10 bg-white px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#0F2137]">
                {printDoc.mode === 'closure' ? 'Certificate of Closure' : 'Barangay Business Permit'} · {printDoc.biz.businessCode}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerModalPrint()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Document
                </button>
                <button
                  type="button"
                  onClick={() => setPrintDoc(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
              </div>
            </div>
            <div className="p-8 sm:p-10">
              <div className={`border-2 p-8 space-y-6 ${printDoc.mode === 'closure' ? 'border-[#B91C1C]' : 'border-[#0F2137]'}`}>
                <div className="flex items-center justify-between pb-4 border-b border-slate-300">
                  <BarangaySeal className="w-16 h-16 shrink-0" />
                  <div className="text-center flex-1">
                    <p className="text-xs text-slate-600">
                      Republic of the Philippines · Province of {settings.province}
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#0F2137]">
                      {settings.barangayName.toUpperCase()}
                    </h2>
                    <p className="text-xs text-slate-600">
                      Municipality of {settings.municipality} · Office of the Punong Barangay
                    </p>
                  </div>
                  <div className="w-16 shrink-0" />
                </div>

                <div className="text-center py-2">
                  <h3 className={`font-display text-2xl font-bold ${printDoc.mode === 'closure' ? 'text-[#B91C1C]' : 'text-[#0F2137]'}`}>
                    {printDoc.mode === 'closure'
                      ? 'NOTICE & CERTIFICATE OF BUSINESS CLOSURE'
                      : 'BARANGAY BUSINESS CLEARANCE & PERMIT'}
                  </h3>
                  <p className="font-mono text-xs text-slate-500 mt-1">
                    Permit No.: {printDoc.biz.permitNo} · Business Code: {printDoc.biz.businessCode}
                  </p>
                </div>

                <div className="space-y-4 text-sm leading-7 text-slate-800">
                  {printDoc.mode === 'closure' ? (
                    <>
                      <p>
                        Notice is hereby served that the commercial establishment operating under the trade name{' '}
                        <strong>{printDoc.biz.businessName}</strong>, owned/operated by{' '}
                        <strong>{printDoc.biz.ownerName}</strong> ({printDoc.biz.ownerResType}) at{' '}
                        <strong>{printDoc.biz.address}</strong>, is hereby ordered to <strong>CEASE COMMERCIAL OPERATIONS</strong> effective{' '}
                        <strong>{formatDate(printDoc.biz.closureIssuedAt || new Date().toISOString())}</strong>.
                      </p>
                      <p>
                        <strong>Prior Permit Expiry Date:</strong> {formatDate(printDoc.biz.validity)}
                      </p>
                      <p>
                        <strong>Grounds for Closure:</strong> {printDoc.biz.closureReason}
                      </p>
                      <p>
                        Operations may only resume upon full compliance with category clearance requirements and renewal of the Barangay Business Permit at the Office of the Punong Barangay.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        Clearance is hereby granted to <strong>{printDoc.biz.businessName}</strong>, located at{' '}
                        <strong>{printDoc.biz.address}</strong>, owned and operated by{' '}
                        <strong>{printDoc.biz.ownerName}</strong> ({printDoc.biz.ownerResType}), under the category{' '}
                        <strong>{printDoc.biz.categoryName}</strong> ({printDoc.biz.productService}).
                      </p>
                      <p>
                        Issued on <strong>{formatDate(printDoc.biz.issuedAt)}</strong> and valid until{' '}
                        <strong>{formatDate(printDoc.biz.validity)}</strong>, unless sooner revoked for non-compliance with barangay ordinances.
                      </p>
                    </>
                  )}
                </div>

                <div className="pt-14 flex justify-end">
                  <div className="text-center w-64">
                    <div className="border-b border-[#0F2137] pb-1 font-display font-bold text-sm text-[#0F2137]">
                      {settings.punongBarangay.toUpperCase()}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">Punong Barangay</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="no-print px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setPrintDoc(null)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
