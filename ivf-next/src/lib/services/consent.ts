import { apiFetch } from '@/lib/api';

export type ConsentSearchMode = 'uhid' | 'name' | 'mobile' | 'registration';

export interface ConsentCatalogForm {
  relativePath: string;
  displayName: string;
}

export interface ConsentCatalogCategory {
  title: string;
  letter: string;
  forms: ConsentCatalogForm[];
}

export interface ConsentCatalogPreset {
  id: string;
  title: string;
  paths: string[];
  missing?: string[];
}

export interface ConsentCatalogData {
  categories: ConsentCatalogCategory[];
  presets: ConsentCatalogPreset[];
}

export interface ConsentPatientHit {
  id: number;
  uhid?: string;
  name: string;
  partner?: string;
  age?: number | string;
  mobile?: string;
  phone?: string;
  aadhar?: string;
  registrationNo?: string;
  satelliteId?: number;
}

export interface ConsentCycleOption {
  cycleId: string;
  cycleDate?: string;
  category?: string;
  displayText?: string;
}

export interface ConsentSavedCycle {
  module: 'IVF' | 'IUI';
  cycleId: string;
  cycleDate: string;
  categoryDisplay: string;
  displayText: string;
  presetId: string;
  extraFormPaths: string[];
}

export interface ConsentClinicProfile {
  name: string;
  address: string;
  consultant1: string;
  consultant2: string;
  consultant1Reg: string;
  consultant2Reg: string;
  consultantAddress: string;
  consultantReg: string;
  facilityType: string;
  artRegNo: string;
  pcpndtRegNo: string;
  witnessName: string;
  witnessAddress: string;
  doctorConsentForms: string;
  independentCounsellor: string;
  reportAddressHint?: string;
  sofficePath?: string;
  gotenbergConfigured?: boolean;
}

export interface ConsentPatientContext {
  patient: {
    id: number;
    name: string;
    partner: string;
    uhid: string;
    age: number | string;
    aadhar: string;
    maleAadhar: string;
    mobile: string;
    email: string;
    address: string;
    city?: string;
    category?: string;
    satelliteId: number;
    dob: string;
    registrationNo: string;
    diagnosis: string;
    referredBy: string;
    parentGuardian?: string;
    partnerAge?: string;
    partnerDob?: string;
    maritalStatus?: string;
    doctor?: string;
  };
  cycles: ConsentCycleOption[];
  savedCycles: ConsentSavedCycle[];
  clinic: ConsentClinicProfile;
}

export interface ConsentRecentBook {
  id: string;
  bookName: string;
  patientId: number;
  patientName: string;
  uhid: string;
  fileName: string;
  generatedOn: string;
  forms: number;
  pages: number;
  createdBy: string;
}

export interface ConsentBookJobPayload {
  patId?: number;
  satId?: number;
  paths: string[];
  patientName?: string;
  cycleId?: string;
  patientType?: string;
  strictCycleSelection?: boolean;
  parentGuardian?: string;
  independentCounsellor?: string;
  stampHeader?: boolean;
  consentDate?: string;
}

export interface ConsentBookJobResult {
  fileName: string;
  patientName: string;
  uhid: string;
  formsCount: number;
  pageCount: number;
  downloadUrl: string;
  previewUrl: string;
  printUrl: string;
  pdfBase64?: string;
  recentBooks: ConsentRecentBook[];
}

export async function fetchConsentCatalog(token: string | null, moduleName: string): Promise<ConsentCatalogData> {
  const res = await apiFetch<{ success: boolean; data: ConsentCatalogData }>(
    `/consent/catalog?module=${encodeURIComponent(moduleName)}`,
    {},
    token
  );
  return res.data || { categories: [], presets: [] };
}

export async function searchConsentPatientsByMode(
  token: string | null,
  params: { search: string; mode?: ConsentSearchMode; satelliteId?: number }
): Promise<ConsentPatientHit[]> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.mode) qs.set('mode', params.mode);
  if (params.satelliteId) qs.set('satelliteId', String(params.satelliteId));
  const res = await apiFetch<{ success: boolean; data: ConsentPatientHit[] }>(
    `/consent/search?${qs.toString()}`,
    {},
    token
  );
  return res.data || [];
}

export async function searchConsentPatientsApi(
  token: string | null,
  search: string,
  satelliteId = 0
): Promise<ConsentPatientHit[]> {
  return searchConsentPatientsByMode(token, { search, mode: 'name', satelliteId });
}

export async function fetchConsentPatientContext(
  token: string | null,
  patId: number,
  satId = 0
): Promise<ConsentPatientContext> {
  const res = await apiFetch<{ success: boolean; data: ConsentPatientContext }>(
    `/consent/patient-context?patId=${encodeURIComponent(String(patId))}&satId=${encodeURIComponent(String(satId))}`,
    {},
    token
  );
  return res.data;
}

export async function fetchConsentClinic(token: string | null): Promise<ConsentClinicProfile> {
  const res = await apiFetch<{ success: boolean; data: ConsentClinicProfile }>('/consent/clinic', {}, token);
  return res.data;
}

export async function saveConsentClinic(
  token: string | null,
  overrides: Partial<ConsentClinicProfile>
): Promise<{ data: ConsentClinicProfile; message?: string }> {
  const res = await apiFetch<{ success: boolean; data: ConsentClinicProfile; message?: string }>(
    '/consent/clinic',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'saveclinic', overrides }),
    },
    token
  );
  return { data: res.data, message: res.message };
}

export async function saveParentGuardianApi(
  token: string | null,
  patId: number,
  parentGuardian: string
): Promise<{ success: boolean; message?: string }> {
  return apiFetch<{ success: boolean; message?: string }>(
    '/consent/clinic',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'saveparentguardian', patId, parentGuardian }),
    },
    token
  );
}

export async function saveIndependentCounsellorApi(
  token: string | null,
  independentCounsellor: string
): Promise<{ data: ConsentClinicProfile; message?: string }> {
  const res = await apiFetch<{ success: boolean; data: ConsentClinicProfile; message?: string }>(
    '/consent/clinic',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'saveindependentcounsellor', independentCounsellor }),
    },
    token
  );
  return { data: res.data, message: res.message };
}

export async function fetchRecentConsentBooks(token: string | null): Promise<ConsentRecentBook[]> {
  const res = await apiFetch<{ success: boolean; data: ConsentRecentBook[] }>(
    '/consent/book?action=recent',
    {},
    token
  );
  return res.data || [];
}

export async function generateConsentBookJob(
  token: string | null,
  payload: ConsentBookJobPayload
): Promise<ConsentBookJobResult> {
  const res = await apiFetch<{ success: boolean; data: ConsentBookJobResult; message?: string }>(
    '/consent/book',
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, returnJson: true }),
    },
    token
  );
  if (!res.data) {
    throw new Error(res.message || 'Consent book generation returned no metadata.');
  }
  return res.data;
}
