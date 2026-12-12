export type UserRole =
  | 'Admin'
  | 'Clerk'
  | 'Survey Personnel'
  | 'Treasurer'
  | 'Barangay Responder'
  | 'Barangay Health Worker';

export type SystemKey =
  | 'documents'
  | 'residents'
  | 'blotter'
  | 'businesses'
  | 'gis'
  | 'identification'
  | 'health';

export type ModuleKey =
  | 'overview'
  | SystemKey
  | 'officials'
  | 'users'
  | 'database'
  | 'settings';

export interface SystemSettings {
  barangayName: string;
  systemTitle: string;
  municipality: string;
  province: string;
  region: string;
  address: string;
  zipCode: string;
  contactNo: string;
  email: string;
  officeHours: string;
  punongBarangay: string;
  tagline: string;
  logoUrl: string | null;
  updatedAt?: string;
}

export const OFFICIAL_POSITIONS = [
  'Punong Barangay',
  'Barangay Kagawad',
  'SK Chairman',
  'Barangay Secretary',
  'Barangay Treasurer',
] as const;

export interface AuthUser {
  id: number;
  complete_name: string;
  contact: string;
  role: UserRole;
  status: string;
  username: string;
}

export interface Household {
  id: number;
  code: string;
  status: string;
  address: string;
  long: number;
  latt: number;
  lastName: string;
  memberCount?: number;
}

export interface Resident {
  id: number;
  firstName: string;
  middleName: string;
  lastName: string;
  sex: string;
  bday: string;
  birthPlace: string;
  bloodType: string;
  civilStatus: string;
  citizenship: string;
  religion: string;
  height: string;
  weight: string;
  fatherName: string;
  motherMaidenName: string;
  educationalAttainment: string;
  code: string;
  houseHoldCode: string | null;
  status: string;
  isPWD: number;
  isIPMember: number;
  resType: 'Resident' | 'Non-Resident';
  photoUrl: string | null;
  householdAddress?: string | null;
  householdLat?: number | null;
  householdLong?: number | null;
}

export interface AddressRecord {
  id: number;
  bldg_no: string;
  street_purok: string;
  barangay: string;
  cityMunicipal: string;
  Province: string;
  residentCode: string;
  status: 'Current' | 'Previous';
  recordedAt: string;
}

export interface EducationRecord {
  id: number;
  level: string;
  schoolName: string;
  schoolAddress: string;
  yearGraduated: string;
  residentCode: string;
}

export interface JobRecord {
  id: number;
  jobDescription: string;
  residentCode: string;
  companyAgency: string;
  status: 'Current' | 'Previous';
  startedAt: string;
}

export interface StaffOfficial {
  id: number;
  resCode: string;
  position: string;
  committee: string;
  code: string;
  status: 'Active' | 'Inactive';
  fullName?: string;
  photoUrl?: string | null;
  sex?: string;
  civilStatus?: string;
}

export interface DocumentType {
  id: number;
  docCode: string;
  document: string;
  templateFile: string | null;
  templateOriginalName: string | null;
  amount: number;
  description: string;
}

export interface DocumentRequest {
  id: number;
  docCode: string;
  documentName?: string;
  documentAmount?: number;
  hasTemplate?: boolean;
  resCode: string;
  residentName?: string;
  resType?: string;
  residentAddress?: string;
  purposeType: string;
  purpose: string;
  requestStatus: 'Pending Payment' | 'Paid' | 'Bypassed (Free)' | 'Free' | 'Printed' | 'Cancelled';
  attendingClerk: number;
  attendingClerkName?: string;
  isBypass: number;
  bypassReason: string;
  onDutyOfficial: string | null;
  officialName?: string | null;
  officialPosition?: string | null;
  cedulaNo: string | null;
  cedulaBypassed: number;
  status: string;
  reqCode: string;
  validity: string;
  createdAt: string;
  payment?: PaymentRecord | null;
}

export interface PaymentRecord {
  id: number;
  reqCode: string;
  orNo: string;
  cedNo: string;
  amount: number;
  recieveBy: string;
  paidAt: string;
  documentName?: string;
  residentName?: string;
}

export interface CedulaRecord {
  id: number;
  cedNo: string;
  resCode: string;
  residentName?: string;
  residentFullName?: string;
  residentAddress?: string;
  sex?: string;
  bday?: string;
  birthPlace?: string;
  civilStatus?: string;
  citizenship?: string;
  height?: string;
  weight?: string;
  amount: number;
  validity: string;
  dateAcquired: string;
  issuedBy: string;
}

export interface Complaint {
  id: number;
  compCode: string;
  complainant: string;
  respondent: string;
  description: string;
  issue: string;
  status: string;
  verdict: string;
  verdictDate: string | null;
  createdAt: string;
  daysElapsed?: number;
  latestAction?: string;
}

export interface ComplaintStatusLog {
  id: number;
  compCode: string;
  actions: string;
  description: string;
  status: string;
  loggedBy: string;
  loggedAt: string;
}

export interface ComplaintSummon {
  id: number;
  summonCode: string;
  compCode: string;
  summonNo: string;
  hearingDate: string;
  hearingTime: string;
  venue: string;
  presidingOfficial: string;
  notes: string;
  issuedBy: string;
  issuedAt: string;
}

export interface BusinessCategory {
  id: number;
  categoryName: string;
  categoryCode: string;
  requirements: BusinessRequirement[];
}

export interface BusinessRequirement {
  id: number;
  categoryCode: string;
  requirements: string;
}

export interface BusinessRecord {
  id: number;
  resCode: string;
  ownerName?: string;
  ownerResType?: string;
  businessName: string;
  description: string;
  address: string;
  category: string;
  categoryName?: string;
  productService: string;
  businessCode: string;
  status: string;
  long: number | null;
  latt: number | null;
  checkedRequirements: string[];
  requiredList?: BusinessRequirement[];
  permitNo?: string | null;
  validity?: string | null;
  issuedAt?: string | null;
  closureIssuedAt?: string | null;
  closureReason?: string | null;
  expiryState?: 'Active' | 'Expiring Soon' | 'Expired' | 'Unissued' | 'Closed';
  daysRemaining?: number | null;
}

export interface ResidentIdCard {
  id: number;
  cardCode: string;
  resCode: string;
  residentName?: string;
  bday?: string;
  sex?: string;
  bloodType?: string;
  civilStatus?: string;
  address?: string;
  photoUrl?: string | null;
  issuedAt: string;
  expiryDate: string;
  status: string;
  emergencyContact: string;
  emergencyPhone: string;
  renewalCount: number;
  issuedBy: string;
  computedState?: 'Active' | 'Expiring Soon' | 'Expired' | 'Revoked';
}

export interface BasicMedRec {
  id?: number;
  resCode: string;
  allergies: string;
  chronicCondition: string;
  famMedHistory: string;
  currentMedication: string;
  updatedAt?: string;
}

export interface MaintenanceMed {
  id: number;
  resCode: string;
  medicine: string;
  medicationFor: string;
  dosage: string;
  status: string;
}

export interface VaccinationRecord {
  id: number;
  resCode: string;
  dateVaccinated: string;
  vaccine: string;
  dose: string;
  administeredBy: string;
}

export interface HospitalizationRecord {
  id: number;
  resCode: string;
  dateAdmit: string;
  dateRelease: string;
  hospitalName: string;
  diagnosis: string;
}

export interface HealthDirectoryRow {
  code: string;
  firstName: string;
  middleName: string;
  lastName: string;
  sex: string;
  bday: string;
  bloodType: string;
  height: string;
  weight: string;
  isPWD: number;
  isIPMember: number;
  resType: 'Resident' | 'Non-Resident';
  photoUrl: string | null;
  allergies: string;
  chronicCondition: string;
  profileUpdatedAt: string;
  maintenanceCount: number;
  vaccinationCount: number;
  hospitalizationCount: number;
}

export interface DashboardSummary {
  totalResidents: number;
  totalNonResidents: number;
  totalHouseholds: number;
  pwdCount: number;
  ipCount: number;
  pendingRequests: number;
  paidOrReadyRequests: number;
  documentRevenue: number;
  cedulaRevenue: number;
  activeComplaints: number;
  resolvedComplaints: number;
  activeBusinesses: number;
  expiringBusinesses: BusinessRecord[];
  expiredBusinesses: BusinessRecord[];
  expiringIds: ResidentIdCard[];
  recentRequests: DocumentRequest[];
  recentComplaints: Complaint[];
}

export interface PublicSummary {
  barangayName: string;
  municipality: string;
  province: string;
  totalHouseholds: number;
  totalResidents: number;
  activeBusinesses: number;
  documentTypes: Array<{
    docCode: string;
    document: string;
    amount: number;
    description: string;
  }>;
  officials: Array<{
    fullName: string;
    position: string;
    committee: string;
  }>;
}

export type DatabaseMode = 'dual' | 'mysql' | 'json';

export interface DatabaseDiagnostics {
  requestedMode: DatabaseMode;
  activeEngine: DatabaseMode;
  initiationMessage: string;
  config: {
    mysqlHost: string;
    mysqlPort: number;
    mysqlUser: string;
    mysqlDatabase: string;
    autoSyncJson: boolean;
    hasEnvPassword: boolean;
    hasRuntimePassword: boolean;
  };
  mysqlStatus: {
    connected: boolean;
    version: string | null;
    error: string | null;
    tablesReady: number;
    totalTables: number;
    lastCheckedAt: string;
  };
  jsonStatus: {
    exists: boolean;
    filePath: string;
    sizeBytes: number;
    updatedAt: string;
    tableCounts: Record<string, number>;
  };
  activeTableCounts: Record<string, number>;
}

export const ROLE_MODULES: Record<UserRole, ModuleKey[]> = {
  Admin: ['overview', 'residents', 'documents', 'blotter', 'businesses', 'gis', 'identification', 'health', 'officials', 'users', 'database', 'settings'],
  Clerk: ['overview', 'residents', 'documents', 'blotter', 'businesses', 'gis', 'identification', 'officials'],
  'Survey Personnel': ['overview', 'residents', 'officials'],
  Treasurer: ['overview', 'residents', 'documents', 'officials'],
  'Barangay Responder': ['overview', 'gis'],
  'Barangay Health Worker': ['overview', 'residents', 'health', 'officials'],
};

export interface SystemDefinition {
  key: SystemKey;
  index: string;
  name: string;
  shortName: string;
  description: string;
  allowedRoles: UserRole[];
  accentHex: string;
  barBgClass: string;
  barTextClass: string;
  activeLinkClass: string;
  inactiveLinkClass: string;
  actionBtnClass: string;
  accentTextClass: string;
  borderAccentClass: string;
  navStyle: 'top-dark' | 'top-light' | 'rail-left' | 'split-bar';
}

export const SYSTEM_CATALOG: SystemDefinition[] = [
  {
    key: 'documents',
    index: '01',
    name: 'Barangay Document Management System',
    shortName: 'Document Management',
    description: 'Clearances, certificates, fillable PDF templates, Treasury payment gating, and Cedula issuance.',
    allowedRoles: ['Admin', 'Clerk', 'Treasurer'],
    accentHex: '#1D4ED8',
    barBgClass: 'bg-white border-b border-slate-200',
    barTextClass: 'text-[#0F2137]',
    activeLinkClass: 'text-[#1D4ED8] border-b-2 border-[#1D4ED8] font-semibold',
    inactiveLinkClass: 'text-slate-600 hover:text-[#0F2137] border-b-2 border-transparent',
    actionBtnClass: 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white',
    accentTextClass: 'text-[#1D4ED8]',
    borderAccentClass: 'border-[#1D4ED8]/30 hover:border-[#1D4ED8]',
    navStyle: 'top-light',
  },
  {
    key: 'residents',
    index: '02',
    name: 'Barangay Resident Information System',
    shortName: 'Resident Information',
    description: 'Resident and non-resident census profiles, households, address/job histories, and Staff Officials.',
    allowedRoles: ['Admin', 'Clerk', 'Survey Personnel', 'Treasurer', 'Barangay Health Worker'],
    accentHex: '#15803D',
    barBgClass: 'bg-[#0F3D24] border-b border-[#1A5936]',
    barTextClass: 'text-white',
    activeLinkClass: 'bg-white/15 text-white font-semibold',
    inactiveLinkClass: 'text-emerald-100/80 hover:text-white hover:bg-white/10',
    actionBtnClass: 'bg-emerald-500 hover:bg-emerald-400 text-[#072616]',
    accentTextClass: 'text-[#15803D]',
    borderAccentClass: 'border-[#15803D]/30 hover:border-[#15803D]',
    navStyle: 'rail-left',
  },
  {
    key: 'blotter',
    index: '03',
    name: 'Barangay Incident and Blotter Management System',
    shortName: 'Incident & Blotter',
    description: 'Complaint logging, elapsed-day tracking, Lupon mediation action history, and printable verdicts.',
    allowedRoles: ['Admin', 'Clerk'],
    accentHex: '#991B1B',
    barBgClass: 'bg-[#3B1219] border-b border-[#5A1E28]',
    barTextClass: 'text-white',
    activeLinkClass: 'text-white border-b-2 border-rose-300 font-semibold',
    inactiveLinkClass: 'text-rose-100/75 hover:text-white border-b-2 border-transparent',
    actionBtnClass: 'bg-[#DC2626] hover:bg-[#B91C1C] text-white',
    accentTextClass: 'text-[#991B1B]',
    borderAccentClass: 'border-[#991B1B]/30 hover:border-[#991B1B]',
    navStyle: 'top-dark',
  },
  {
    key: 'businesses',
    index: '04',
    name: 'Barangay Business Permit and Registration System',
    shortName: 'Business Permits',
    description: 'Commercial registrations, dynamic clearance checklists, expiry alerts, permits, and closures.',
    allowedRoles: ['Admin', 'Clerk'],
    accentHex: '#B45309',
    barBgClass: 'bg-[#FFFDF9] border-b border-amber-200',
    barTextClass: 'text-[#451A03]',
    activeLinkClass: 'text-[#B45309] bg-amber-100/80 font-semibold',
    inactiveLinkClass: 'text-stone-600 hover:text-[#451A03] hover:bg-amber-50',
    actionBtnClass: 'bg-[#B45309] hover:bg-[#92400E] text-white',
    accentTextClass: 'text-[#B45309]',
    borderAccentClass: 'border-[#B45309]/30 hover:border-[#B45309]',
    navStyle: 'split-bar',
  },
  {
    key: 'gis',
    index: '05',
    name: 'Barangay Geographic Information System',
    shortName: 'Geographic Info (GIS)',
    description: 'Interactive mapping of households, businesses, and barangay facilities with coordinate locator.',
    allowedRoles: ['Admin', 'Clerk', 'Barangay Responder'],
    accentHex: '#0F766E',
    barBgClass: 'bg-[#0F3333] border-b border-[#1B4D4D]',
    barTextClass: 'text-white',
    activeLinkClass: 'bg-teal-500/25 text-teal-100 font-semibold',
    inactiveLinkClass: 'text-teal-100/75 hover:text-white hover:bg-white/10',
    actionBtnClass: 'bg-teal-500 hover:bg-teal-400 text-[#042322]',
    accentTextClass: 'text-[#0F766E]',
    borderAccentClass: 'border-[#0F766E]/30 hover:border-[#0F766E]',
    navStyle: 'top-dark',
  },
  {
    key: 'identification',
    index: '06',
    name: 'Barangay Identification System',
    shortName: 'Identification System',
    description: 'Printable photo-bearing QR Barangay ID cards with expiry tracking, renewals, and verification.',
    allowedRoles: ['Admin', 'Clerk'],
    accentHex: '#4338CA',
    barBgClass: 'bg-[#1E1B4B] border-b border-[#312E81]',
    barTextClass: 'text-white',
    activeLinkClass: 'bg-indigo-500/30 text-white font-semibold',
    inactiveLinkClass: 'text-indigo-200 hover:text-white hover:bg-white/10',
    actionBtnClass: 'bg-indigo-500 hover:bg-indigo-400 text-white',
    accentTextClass: 'text-[#4338CA]',
    borderAccentClass: 'border-[#4338CA]/30 hover:border-[#4338CA]',
    navStyle: 'rail-left',
  },
  {
    key: 'health',
    index: '07',
    name: 'Barangay Health Information System',
    shortName: 'Health Information',
    description: 'Confidential medical profiles, maintenance medications, immunization, and hospitalization logs.',
    allowedRoles: ['Admin', 'Barangay Health Worker'],
    accentHex: '#0369A1',
    barBgClass: 'bg-[#F0F9FF] border-b border-sky-200',
    barTextClass: 'text-[#0C4A6E]',
    activeLinkClass: 'text-[#0369A1] border-b-2 border-[#0369A1] font-semibold',
    inactiveLinkClass: 'text-slate-600 hover:text-[#0C4A6E] border-b-2 border-transparent',
    actionBtnClass: 'bg-[#0369A1] hover:bg-[#075985] text-white',
    accentTextClass: 'text-[#0369A1]',
    borderAccentClass: 'border-[#0369A1]/30 hover:border-[#0369A1]',
    navStyle: 'top-light',
  },
];

export function getSystemDef(key: SystemKey): SystemDefinition {
  return SYSTEM_CATALOG.find((s) => s.key === key) || SYSTEM_CATALOG[0];
}

