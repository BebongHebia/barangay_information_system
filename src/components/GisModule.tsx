import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { Building2, ExternalLink, Home, Landmark, MapPin, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Household, UserRole } from '../types';

interface GisResident {
  code: string;
  firstName: string;
  middleName: string;
  lastName: string;
  houseHoldCode: string | null;
  resType: string;
  sex: string;
  bday: string;
  isPWD: number;
  isIPMember: number;
}

interface GisBusiness {
  businessCode: string;
  businessName: string;
  address: string;
  productService: string;
  latt: number;
  long: number;
  status: string;
  categoryName: string;
  ownerName: string;
  validity: string | null;
}

interface GisFacility {
  id: string;
  name: string;
  type: string;
  address: string;
  latt: number;
  long: number;
}

interface GisOverviewPayload {
  households: Household[];
  residents: GisResident[];
  businesses: GisBusiness[];
  facilities: GisFacility[];
}

interface GisModuleProps {
  activeRole: UserRole;
  initialFocus?: { residentCode?: string; householdCode?: string } | null;
  onClearInitialFocus?: () => void;
  navSection?: 'all' | 'households' | 'businesses' | 'facilities';
}

type SelectedPin =
  | { kind: 'household'; item: Household }
  | { kind: 'business'; item: GisBusiness }
  | { kind: 'facility'; item: GisFacility };

const DEFAULT_CENTER = { lat: 14.1494, lng: 121.3145 };
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

function CameraController({ lat, lng, zoom }: { lat: number | null; lng: number | null; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    if (!map || lat === null || lng === null) return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);
  return null;
}

export function GisModule({
  activeRole,
  initialFocus,
  onClearInitialFocus,
  navSection,
}: GisModuleProps) {
  const [data, setData] = useState<GisOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [listMode, setListMode] = useState<'residents' | 'households' | 'businesses'>('residents');
  const [showHouseholds, setShowHouseholds] = useState(true);
  const [showBusinesses, setShowBusinesses] = useState(true);
  const [showFacilities, setShowFacilities] = useState(true);

  useEffect(() => {
    if (!navSection) return;
    if (navSection === 'all') {
      setShowHouseholds(true);
      setShowBusinesses(true);
      setShowFacilities(true);
      setListMode('residents');
    } else if (navSection === 'households') {
      setShowHouseholds(true);
      setShowBusinesses(false);
      setShowFacilities(false);
      setListMode('households');
    } else if (navSection === 'businesses') {
      setShowHouseholds(false);
      setShowBusinesses(true);
      setShowFacilities(false);
      setListMode('businesses');
    } else if (navSection === 'facilities') {
      setShowHouseholds(false);
      setShowBusinesses(false);
      setShowFacilities(true);
    }
  }, [navSection]);

  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);
  const [highlightedResCode, setHighlightedResCode] = useState<string | null>(null);
  const [focusLat, setFocusLat] = useState<number | null>(null);
  const [focusLng, setFocusLng] = useState<number | null>(null);
  const [focusZoom, setFocusZoom] = useState(16);

  // Coordinate reassignment mode for Admin / Clerk
  const [repinningHousehold, setRepinningHousehold] = useState<Household | null>(null);
  const canEditCoords = activeRole === 'Admin' || activeRole === 'Clerk';

  async function loadGis() {
    setLoading(true);
    try {
      const res = await apiFetch<GisOverviewPayload>('/api/gis/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load GIS dataset.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadGis();
  }, []);

  // Build plain dictionary lookup (never shadow global Map)
  const householdByCode = useMemo(() => {
    const dict: Record<string, Household> = {};
    for (const h of data?.households || []) dict[h.code] = h;
    return dict;
  }, [data]);

  const membersByHousehold = useMemo(() => {
    const dict: Record<string, GisResident[]> = {};
    for (const r of data?.residents || []) {
      if (!r.houseHoldCode) continue;
      if (!dict[r.houseHoldCode]) dict[r.houseHoldCode] = [];
      dict[r.houseHoldCode].push(r);
    }
    return dict;
  }, [data]);

  // Honor jump-from-Residents focus request
  useEffect(() => {
    if (!data || !initialFocus?.householdCode) return;
    const hh = householdByCode[initialFocus.householdCode];
    if (hh) {
      setSelectedPin({ kind: 'household', item: hh });
      setHighlightedResCode(initialFocus.residentCode || null);
      setFocusLat(hh.latt);
      setFocusLng(hh.long);
      setFocusZoom(18);
      setShowHouseholds(true);
    }
    onClearInitialFocus?.();
  }, [data, initialFocus?.householdCode, initialFocus?.residentCode, householdByCode, onClearInitialFocus]);

  function locateResident(r: GisResident) {
    if (!r.houseHoldCode) {
      setError(`${r.firstName} ${r.lastName} does not have an assigned household with GPS coordinates yet.`);
      return;
    }
    const hh = householdByCode[r.houseHoldCode];
    if (!hh) return;
    setError('');
    setShowHouseholds(true);
    setHighlightedResCode(r.code);
    setSelectedPin({ kind: 'household', item: hh });
    setFocusLat(hh.latt);
    setFocusLng(hh.long);
    setFocusZoom(18);
  }

  function locateHousehold(hh: Household) {
    setError('');
    setShowHouseholds(true);
    setHighlightedResCode(null);
    setSelectedPin({ kind: 'household', item: hh });
    setFocusLat(hh.latt);
    setFocusLng(hh.long);
    setFocusZoom(18);
  }

  function locateBusiness(biz: GisBusiness) {
    setError('');
    setShowBusinesses(true);
    setHighlightedResCode(null);
    setSelectedPin({ kind: 'business', item: biz });
    setFocusLat(biz.latt);
    setFocusLng(biz.long);
    setFocusZoom(18);
  }

  async function handleMapClick(lat: number, lng: number) {
    if (!repinningHousehold || !canEditCoords) return;
    try {
      await apiFetch(`/api/households/${encodeURIComponent(repinningHousehold.code)}`, {
        method: 'PUT',
        body: JSON.stringify({
          lastName: repinningHousehold.lastName,
          address: repinningHousehold.address,
          status: repinningHousehold.status,
          latt: Number(lat.toFixed(6)),
          long: Number(lng.toFixed(6)),
        }),
      });
      const updated = { ...repinningHousehold, latt: Number(lat.toFixed(6)), long: Number(lng.toFixed(6)) };
      setNotice(`Updated ${repinningHousehold.code} coordinates to ${updated.latt}, ${updated.long}.`);
      setRepinningHousehold(null);
      setSelectedPin({ kind: 'household', item: updated });
      await loadGis();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update household coordinates.');
    }
  }

  const q = search.trim().toLowerCase();
  const filteredResidents = (data?.residents || []).filter((r) => {
    if (!q) return true;
    return `${r.firstName} ${r.lastName} ${r.code} ${r.houseHoldCode || ''}`.toLowerCase().includes(q);
  });
  const filteredHouseholds = (data?.households || []).filter((h) => {
    if (!q) return true;
    return `${h.lastName} ${h.code} ${h.address}`.toLowerCase().includes(q);
  });
  const filteredBusinesses = (data?.businesses || []).filter((b) => {
    if (!q) return true;
    return `${b.businessName} ${b.ownerName} ${b.address}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Sub-System 05 · Administrative Household, Establishment & Facility Mapping
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2137] mt-1">
            Barangay Geographic Information System (GIS)
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowHouseholds((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-medium whitespace-nowrap cursor-pointer ${
              showHouseholds
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                : 'bg-white text-slate-600 border-slate-300'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            Households ({data?.households.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setShowBusinesses((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-medium whitespace-nowrap cursor-pointer ${
              showBusinesses
                ? 'bg-[#B45309] text-white border-[#B45309]'
                : 'bg-white text-slate-600 border-slate-300'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Businesses ({data?.businesses.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setShowFacilities((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-medium whitespace-nowrap cursor-pointer ${
              showFacilities
                ? 'bg-[#0F2137] text-white border-[#0F2137]'
                : 'bg-white text-slate-600 border-slate-300'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            Facilities ({data?.facilities.length ?? 0})
          </button>
        </div>
      </div>

      {repinningHousehold && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded-md">
          <span>
            Click any point on the map to update coordinates for <strong>{repinningHousehold.lastName} Household ({repinningHousehold.code})</strong>.
          </span>
          <button type="button" onClick={() => setRepinningHousehold(null)} className="font-semibold underline cursor-pointer">
            Cancel
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-md">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Searchable Resident / Household / Business Locator Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg flex flex-col h-[620px] overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="inline-flex w-full gap-1 p-1 bg-slate-100 rounded-md text-xs">
              {(
                [
                  ['residents', 'Residents'],
                  ['households', 'Households'],
                  ['businesses', 'Businesses'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setListMode(k)}
                  className={`flex-1 py-1.5 font-semibold rounded transition-colors cursor-pointer ${
                    listMode === k ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Click a ${listMode.slice(0, -1)} to locate...`}
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
            {loading ? (
              <p className="p-6 text-xs text-slate-500 text-center">Loading directory...</p>
            ) : listMode === 'residents' ? (
              filteredResidents.map((r) => {
                const hh = r.houseHoldCode ? householdByCode[r.houseHoldCode] : null;
                const active = highlightedResCode === r.code;
                return (
                  <button
                    key={r.code}
                    type="button"
                    onClick={() => locateResident(r)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      active ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#0F2137]">
                        {r.lastName}, {r.firstName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">{r.code}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {hh ? `${hh.code} · ${hh.address}` : 'No assigned household'}
                    </p>
                    {hh && (
                      <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                        {hh.latt.toFixed(5)}, {hh.long.toFixed(5)}
                      </p>
                    )}
                  </button>
                );
              })
            ) : listMode === 'households' ? (
              filteredHouseholds.map((h) => {
                const active = selectedPin?.kind === 'household' && selectedPin.item.code === h.code;
                const members = membersByHousehold[h.code] || [];
                return (
                  <button
                    key={h.code}
                    type="button"
                    onClick={() => locateHousehold(h)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      active ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[#0F2137]">{h.lastName} Household</span>
                      <span className="font-mono text-[11px] text-slate-400">{h.code}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{h.address}</p>
                    <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                      {members.length} member{members.length === 1 ? '' : 's'} · {h.latt.toFixed(5)}, {h.long.toFixed(5)}
                    </p>
                  </button>
                );
              })
            ) : (
              filteredBusinesses.map((b) => {
                const active = selectedPin?.kind === 'business' && selectedPin.item.businessCode === b.businessCode;
                return (
                  <button
                    key={b.businessCode}
                    type="button"
                    onClick={() => locateBusiness(b)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      active ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[#0F2137]">{b.businessName}</span>
                      <span className="font-mono text-[11px] text-slate-400">{b.businessCode}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{b.categoryName} · {b.address}</p>
                    <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                      {b.latt.toFixed(5)}, {b.long.toFixed(5)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Google Maps Platform Interactive Viewport (explicit height prevents 0x0 collapse) */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden h-[620px] relative">
          {MAPS_API_KEY ? (
            <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language="en" region="PH">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={16}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
                onClick={(ev) => {
                  const ll = ev.detail.latLng;
                  if (ll && repinningHousehold) {
                    handleMapClick(ll.lat, ll.lng);
                  } else {
                    setSelectedPin(null);
                  }
                }}
              >
                <CameraController lat={focusLat} lng={focusLng} zoom={focusZoom} />

                {showHouseholds &&
                  (data?.households || []).map((hh) => {
                    const isFocused = selectedPin?.kind === 'household' && selectedPin.item.code === hh.code;
                    return (
                      <AdvancedMarker
                        key={hh.code}
                        position={{ lat: hh.latt, lng: hh.long }}
                        title={`${hh.lastName} Household (${hh.code})`}
                        zIndex={isFocused ? 50 : 10}
                        onClick={() => {
                          setSelectedPin({ kind: 'household', item: hh });
                          setHighlightedResCode(null);
                        }}
                      >
                        <Pin
                          background={isFocused ? '#1E40AF' : '#1D4ED8'}
                          borderColor="#0F2137"
                          glyphColor="#FFFFFF"
                          scale={isFocused ? 1.25 : 1}
                        />
                      </AdvancedMarker>
                    );
                  })}

                {showBusinesses &&
                  (data?.businesses || []).map((biz) => {
                    const isFocused = selectedPin?.kind === 'business' && selectedPin.item.businessCode === biz.businessCode;
                    return (
                      <AdvancedMarker
                        key={biz.businessCode}
                        position={{ lat: biz.latt, lng: biz.long }}
                        title={biz.businessName}
                        zIndex={isFocused ? 50 : 8}
                        onClick={() => setSelectedPin({ kind: 'business', item: biz })}
                      >
                        <Pin
                          background="#B45309"
                          borderColor="#78350F"
                          glyphColor="#FFFFFF"
                          scale={isFocused ? 1.2 : 0.95}
                        />
                      </AdvancedMarker>
                    );
                  })}

                {showFacilities &&
                  (data?.facilities || []).map((fac) => (
                    <AdvancedMarker
                      key={fac.id}
                      position={{ lat: fac.latt, lng: fac.long }}
                      title={fac.name}
                      zIndex={15}
                      onClick={() => setSelectedPin({ kind: 'facility', item: fac })}
                    >
                      <Pin background="#0F2137" borderColor="#C8A24A" glyphColor="#F8FAFC" scale={1.1} />
                    </AdvancedMarker>
                  ))}

                {selectedPin && (
                  <InfoWindow
                    position={{
                      lat: selectedPin.item.latt,
                      lng: selectedPin.item.long,
                    }}
                    onCloseClick={() => setSelectedPin(null)}
                  >
                    <div className="max-w-xs p-1 text-[#0F2137] space-y-2">
                      {selectedPin.kind === 'household' && (
                        <>
                          <div>
                            <p className="text-[11px] font-mono text-slate-500">{selectedPin.item.code} · Household</p>
                            <h3 className="font-display font-bold text-sm">{selectedPin.item.lastName} Household</h3>
                            <p className="text-xs text-slate-600 mt-0.5">{selectedPin.item.address}</p>
                            <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                              {selectedPin.item.latt.toFixed(6)}, {selectedPin.item.long.toFixed(6)}
                            </p>
                          </div>
                          <div className="border-t border-slate-200 pt-1.5">
                            <p className="text-[11px] font-semibold text-slate-500 mb-1">
                              Members ({(membersByHousehold[selectedPin.item.code] || []).length})
                            </p>
                            <ul className="space-y-0.5 text-xs">
                              {(membersByHousehold[selectedPin.item.code] || []).map((m) => (
                                <li
                                  key={m.code}
                                  className={highlightedResCode === m.code ? 'font-bold text-[#1D4ED8]' : 'text-slate-700'}
                                >
                                  {m.firstName} {m.lastName}
                                  {m.isPWD ? ' (PWD)' : ''}
                                  {m.isIPMember ? ' (IP)' : ''}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 text-[11px]">
                            <a
                              href={`https://www.google.com/maps?q=${encodeURIComponent(selectedPin.item.latt)},${encodeURIComponent(selectedPin.item.long)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
                            >
                              Open Google Maps
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            {canEditCoords && (
                              <button
                                type="button"
                                onClick={() => setRepinningHousehold(selectedPin.item)}
                                className="text-slate-600 hover:text-[#0F2137] underline cursor-pointer"
                              >
                                Move Pin
                              </button>
                            )}
                          </div>
                        </>
                      )}

                      {selectedPin.kind === 'business' && (
                        <>
                          <p className="text-[11px] font-mono text-slate-500">
                            {selectedPin.item.businessCode} · {selectedPin.item.categoryName}
                          </p>
                          <h3 className="font-display font-bold text-sm">{selectedPin.item.businessName}</h3>
                          <p className="text-xs text-slate-600">{selectedPin.item.address}</p>
                          <p className="text-xs text-slate-600">Owner: {selectedPin.item.ownerName}</p>
                          <a
                            href={`https://www.google.com/maps?q=${encodeURIComponent(selectedPin.item.latt)},${encodeURIComponent(selectedPin.item.long)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[#1D4ED8] font-semibold hover:underline"
                          >
                            Open Google Maps <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      )}

                      {selectedPin.kind === 'facility' && (
                        <>
                          <p className="text-[11px] font-mono text-slate-500">{selectedPin.item.type}</p>
                          <h3 className="font-display font-bold text-sm">{selectedPin.item.name}</h3>
                          <p className="text-xs text-slate-600">{selectedPin.item.address}</p>
                        </>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-50">
              <MapPin className="w-8 h-8 text-slate-400 mb-3" />
              <h3 className="font-display text-base font-semibold text-[#0F2137]">
                Google Maps API Key Required
              </h3>
              <p className="text-xs text-slate-600 max-w-md mt-1.5 leading-relaxed">
                Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in Secrets to display the interactive map.
                You can still open any selected household or establishment in Google Maps directly.
              </p>
              {selectedPin && (
                <a
                  href={`https://www.google.com/maps?q=${encodeURIComponent(selectedPin.item.latt)},${encodeURIComponent(selectedPin.item.long)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md"
                >
                  Open Selected Pin ({selectedPin.item.latt.toFixed(4)}, {selectedPin.item.long.toFixed(4)})
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-slate-400">
        GIS displays administrative location references (households, registered businesses, and public facilities) stored in the barangay registry. Confidential medical records are kept strictly isolated in the Health Information System.
      </p>
    </div>
  );
}
