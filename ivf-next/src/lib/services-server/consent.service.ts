import fs from 'fs';
import os from 'os';
import path from 'path';
import { consentFormsRoot } from '@/lib/consent/xml-helpers';
import { isDbConfigured } from '@/lib/db/pool';
import { executeDRL, executeText, buildParams } from '@/lib/db/spExecutor';
import * as patientService from './patient.service';
import * as masterService from './master.service';
import { getDemoPatients } from '@/lib/data/demoClinic';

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
  reportAddressHint: string;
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

const PRESETS = [
  { id: '1', title: 'Self Oocytes + Husband Sample + Self ET + Embryo Freezing', art: '6,9,12,14B,18', icmr: 'I', pcpndt: 'D' },
  { id: '2', title: 'Self Oocytes + Husband Sample + NO ET + Freeze All', art: '6,9,12,14B,18', icmr: 'I', pcpndt: 'D' },
  { id: '3', title: 'Self Oocytes + Husband Sample + FET', art: '6,9,12,14B,18', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '4', title: 'Self Oocyte Freezing', art: '6,10,12', icmr: 'I', pcpndt: 'D' },
  { id: '5', title: 'Self Oocyte Thaw + Husband Sample + Self ET', art: '6', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '6', title: 'Self Oocytes Thaw + Donor Sample + ET', art: '6,8', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '7', title: 'Oocyte Donor', art: '12,13', icmr: 'I', pcpndt: 'D' },
  { id: '8', title: 'Donor Oocyte Freezing', art: '6,10', icmr: 'I', pcpndt: 'D' },
  { id: '9', title: 'Oocyte Recipient', art: '6,9,AFFIDAVIT', icmr: 'I', pcpndt: 'D' },
  { id: '10', title: 'Donor Oocyte Thaw + Donor Sample + ET Recipient', art: '6,8', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
  { id: '11', title: 'Donor Oocyte Thaw + Husband Sample + ET Recipient', art: '6,8', icmr: 'I', pcpndt: 'D', misc: 'Thaw Sheet' },
];

const FORM_GROUPS = [
  {
    id: 'art',
    label: 'ART Act Forms',
    forms: [
      { id: '6', label: 'Form 6 – Consent for ART' },
      { id: '8', label: 'Form 8 – Donor Semen Consent' },
      { id: '9', label: 'Form 9 – Embryo Transfer' },
      { id: '10', label: 'Form 10 – Oocyte Freezing' },
      { id: '12', label: 'Form 12 – Cryopreservation' },
      { id: '13', label: 'Form 13 – Oocyte Donor' },
      { id: '14B', label: 'Form 14B – Embryo Freezing' },
      { id: '18', label: 'Form 18 – Additional Consent' },
      { id: 'AFFIDAVIT', label: 'Affidavit' },
    ],
  },
  { id: 'icmr', label: 'ICMR Forms', forms: [{ id: 'I', label: 'ICMR Consent Pack' }] },
  { id: 'pcpndt', label: 'PCPNDT Forms', forms: [{ id: 'D', label: 'PCPNDT Form D' }] },
  { id: 'misc', label: 'Additional', forms: [{ id: 'Thaw Sheet', label: 'Thaw Sheet' }] },
];

const DEFAULT_REPORT_ADDRESS =
  process.env.CONSENT_CLINIC_ADDRESS ||
  '301, Krimson Park, Near Corporation Bank, S.V.Road, Amboli Naka Andheri(W), Mumbai-400058';

let cachedWritableDataDir: string | null = null;

function bundledDataDir(): string {
  return path.join(process.cwd(), 'data');
}

function writableDataDir(): string {
  if (cachedWritableDataDir) {
    if (!fs.existsSync(cachedWritableDataDir)) fs.mkdirSync(cachedWritableDataDir, { recursive: true });
    return cachedWritableDataDir;
  }

  const localDir = bundledDataDir();
  if (process.env.VERCEL !== '1') {
    try {
      if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
      fs.accessSync(localDir, fs.constants.W_OK);
      cachedWritableDataDir = localDir;
      return localDir;
    } catch {
      // Fall through to tmpdir when process.cwd() is read-only
    }
  }

  const tmpDir = path.join(os.tmpdir(), 'fertitrace-data');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  cachedWritableDataDir = tmpDir;
  return tmpDir;
}

function resolveDataFileForRead(fileName: string): string {
  const writableFile = path.join(writableDataDir(), fileName);
  if (fs.existsSync(writableFile)) return writableFile;
  return path.join(bundledDataDir(), fileName);
}

export function consentBooksDir() {
  const dir = path.join(writableDataDir(), 'consent-books');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function clinicOverridesPath() {
  return path.join(writableDataDir(), 'consent-clinic-overrides.json');
}

function smartClinicOverridesSeedPath() {
  return path.join('D:\\smart\\App_Data', 'ConsentClinicOverrides.json');
}

function recentBooksPath() {
  return path.join(writableDataDir(), 'consent-recent-books.json');
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readRawClinicOverrides(): Record<string, string> {
  const localPath = resolveDataFileForRead('consent-clinic-overrides.json');
  if (fs.existsSync(localPath)) {
    return readJsonFile<Record<string, string>>(localPath, {});
  }
  const smartSeed = smartClinicOverridesSeedPath();
  if (fs.existsSync(smartSeed)) {
    const seed = readJsonFile<Record<string, string>>(smartSeed, {});
    try {
      fs.writeFileSync(localPath, JSON.stringify(seed, null, 2), 'utf8');
    } catch {
      // ignore seed copy error
    }
    return seed;
  }
  return {};
}

export function clinicProfile(): ConsentClinicProfile {
  const o = readRawClinicOverrides();
  const pick = (key: string, envVal: string | undefined, fallback: string) => {
    const val = (o[key] ?? '').trim();
    if (val) return val;
    if (envVal && envVal.trim()) return envVal.trim();
    return fallback;
  };

  let witnessName = (o.ConsentWitnessName || '').trim() || process.env.CONSENT_WITNESS_NAME?.trim() || '';
  let witnessAddress = (o.ConsentWitnessAddress || '').trim() || process.env.CONSENT_WITNESS_ADDRESS?.trim() || '';
  if (!witnessName && !witnessAddress) {
    const combined =
      (o.ConsentWitnessNameAddress || '').trim() ||
      process.env.CONSENT_WITNESS_NAME_ADDRESS ||
      'Mr./Mrs./Ms: Hetal Jayesh Marfatia, Room No9, Suresh Nagar, Seven Hills Road, Chatrapati Sambhajinagar, Maharashtra, India';
    const comma = combined.indexOf(',');
    if (comma < 0) {
      witnessName = combined.trim();
    } else {
      witnessName = combined.slice(0, comma).trim();
      witnessAddress = combined.slice(comma + 1).trim();
    }
  } else if (witnessName && !witnessAddress && witnessName.includes(',')) {
    const comma = witnessName.indexOf(',');
    witnessAddress = witnessName.slice(comma + 1).trim();
    witnessName = witnessName.slice(0, comma).trim();
  }

  return {
    name: pick('ConsentClinicName', process.env.CONSENT_CLINIC_NAME, 'IVF CRAAFT India Pvt. Ltd.'),
    address: pick('ConsentClinicAddress', process.env.CONSENT_CLINIC_ADDRESS, DEFAULT_REPORT_ADDRESS),
    consultant1: pick('ConsentConsultant1', process.env.CONSENT_CONSULTANT1, 'Dr. Sanjay Kumar Pagare'),
    consultant2: pick('ConsentConsultant2', process.env.CONSENT_CONSULTANT2, 'Dr. Satish Kumar Sharma'),
    consultant1Reg: pick('ConsentConsultant1RegNo', process.env.CONSENT_CONSULTANT1_REG, 'MMC/8765'),
    consultant2Reg: pick('ConsentConsultant2RegNo', process.env.CONSENT_CONSULTANT2_REG, 'MMC/63291'),
    consultantAddress: pick('ConsentConsultantAddress', process.env.CONSENT_CONSULTANT_ADDRESS, DEFAULT_REPORT_ADDRESS),
    consultantReg: pick('ConsentConsultantRegistrationNo', process.env.CONSENT_CONSULTANT_REG, 'MMC/8765'),
    facilityType: pick('ConsentFacilityType', process.env.CONSENT_FACILITY_TYPE, 'ART CLINIC Level 2'),
    artRegNo: pick('ConsentArtClinicRegNo', process.env.CONSENT_ART_REG_NO, 'MH/AC/2022/12195/L2/Andheri/97'),
    pcpndtRegNo: pick('ConsentPcpndtClinicRegNo', process.env.CONSENT_PCPNDT_REG_NO, 'AMC/Health/PCPNDT/3234/2024'),
    witnessName,
    witnessAddress,
    doctorConsentForms: (o.ConsentDoctorConsentForms || '').trim(),
    independentCounsellor: (o.ConsentIndependentCounsellor || '').trim(),
    reportAddressHint: DEFAULT_REPORT_ADDRESS,
  };
}

export function saveClinicOverrides(payload: Partial<Record<string, string>>): ConsentClinicProfile {
  const cur = readRawClinicOverrides();
  const next: Record<string, string> = { ...cur };
  const aliasMap: Record<string, string> = {
    name: 'ConsentClinicName',
    address: 'ConsentClinicAddress',
    artRegNo: 'ConsentArtClinicRegNo',
    pcpndtRegNo: 'ConsentPcpndtClinicRegNo',
    facilityType: 'ConsentFacilityType',
    consultant1: 'ConsentConsultant1',
    consultant2: 'ConsentConsultant2',
    consultant1Reg: 'ConsentConsultant1RegNo',
    consultant2Reg: 'ConsentConsultant2RegNo',
    consultantAddress: 'ConsentConsultantAddress',
    consultantReg: 'ConsentConsultantRegistrationNo',
    witnessName: 'ConsentWitnessName',
    witnessAddress: 'ConsentWitnessAddress',
    doctorConsentForms: 'ConsentDoctorConsentForms',
    independentCounsellor: 'ConsentIndependentCounsellor',
  };
  for (const [k, rawVal] of Object.entries(payload || {})) {
    if (typeof rawVal !== 'string') continue;
    const targetKey = aliasMap[k] || k;
    if (targetKey.startsWith('Consent')) {
      next[targetKey] = rawVal.trim();
    }
  }
  if (
    typeof payload.ConsentWitnessName === 'string' ||
    typeof payload.ConsentWitnessAddress === 'string' ||
    typeof payload.witnessName === 'string' ||
    typeof payload.witnessAddress === 'string'
  ) {
    const wn = (next.ConsentWitnessName || '').trim();
    const wa = (next.ConsentWitnessAddress || '').trim();
    next.ConsentWitnessNameAddress = wn && wa ? `${wn}, ${wa}` : wn || wa;
  }
  try {
    fs.writeFileSync(clinicOverridesPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // non-fatal on read-only environments
  }
  return clinicProfile();
}

export function getPresets() {
  return PRESETS;
}

export function getFormGroups() {
  return FORM_GROUPS;
}

export function resolvePreset(presetId: string | number) {
  const preset = PRESETS.find((p) => p.id === String(presetId));
  if (!preset) return null;
  const selected = [
    ...(preset.art || '').split(',').map((s) => s.trim()).filter(Boolean),
    ...(preset.icmr || '').split(',').map((s) => s.trim()).filter(Boolean),
    ...(preset.pcpndt || '').split(',').map((s) => s.trim()).filter(Boolean),
    ...(preset.misc || '').split(',').map((s) => s.trim()).filter(Boolean),
  ];
  return { ...preset, selected };
}

function calcAgeDisplay(rawAge: unknown, dobObj: unknown): string {
  const num = Number(rawAge);
  if (Number.isFinite(num) && num > 0) return `${Math.round(num)} Years`;
  if (dobObj) {
    const dt = new Date(String(dobObj));
    if (!Number.isNaN(dt.getTime()) && dt.getFullYear() > 1900) {
      const today = new Date();
      let years = today.getFullYear() - dt.getFullYear();
      const m = today.getMonth() - dt.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < dt.getDate())) years -= 1;
      if (years > 0) return `${years} Years`;
    }
  }
  return '';
}

function formatDateDdMmmYyyy(val: unknown): string {
  if (!val) return '';
  const str = String(val).trim();
  if (!str) return '';
  const dt = new Date(str);
  if (!Number.isNaN(dt.getTime()) && dt.getFullYear() > 1900) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${String(dt.getDate()).padStart(2, '0')}/${months[dt.getMonth()]}/${dt.getFullYear()}`;
  }
  return str;
}

function formatDobDdMmYyyy(val: unknown): string {
  if (!val) return '';
  const dt = new Date(String(val));
  if (Number.isNaN(dt.getTime()) || dt.getFullYear() <= 1905) return '';
  return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
}

function combineAddressAndCity(address: string, city: string): string {
  const a = (address || '').trim();
  const c = (city || '').trim();
  if (!a) return c;
  if (!c) return a;
  if (a.toLowerCase().includes(c.toLowerCase())) return a;
  return `${a}, ${c}`;
}

function patientOverridesPath(): string {
  return path.join(writableDataDir(), 'consent-patient-overrides.json');
}

function readParentGuardianOverride(patId: number): string {
  const map = readJsonFile<Record<string, string>>(resolveDataFileForRead('consent-patient-overrides.json'), {});
  return (map[String(patId)] || '').trim();
}

function writeParentGuardianOverride(patId: number, value: string) {
  const map = readJsonFile<Record<string, string>>(resolveDataFileForRead('consent-patient-overrides.json'), {});
  map[String(patId)] = value.trim();
  try {
    fs.writeFileSync(patientOverridesPath(), JSON.stringify(map, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
}

async function loadConsentIdentity(patId: number) {
  const empty = {
    name: '',
    partner: '',
    uhid: '',
    age: '',
    aadhar: '',
    maleAadhar: '',
    dob: '',
    mobile: '',
    email: '',
    address: '',
    city: '',
    registrationNo: '',
    diagnosis: '',
    referredBy: '',
    parentGuardian: '',
    partnerAge: '',
    partnerDob: '',
    maritalStatus: 'Married',
    doctorName: '',
    satelliteId: 0,
  };
  if (!patId || !isDbConfigured()) return empty;
  try {
    const [detail, lookups] = await Promise.all([
      masterService.getPatientById(Number(patId)),
      masterService.getPatientLookups().catch(() => ({
        satellites: [],
        doctors: [],
        diagnosis: [],
        refBy: [],
      })),
    ]);

    if (!detail) return { ...empty, uhid: `IVF${patId}` };

    const raw = (detail.raw || {}) as Record<string, unknown>;
    const diagName =
      lookups.diagnosis.find((d) => Number(d.id) === Number(detail.diagId))?.name || '';
    const refName =
      lookups.refBy.find((r) => Number(r.id) === Number(detail.refId))?.name || '';
    const docName =
      lookups.doctors.find((d) => Number(d.id) === Number(detail.docId))?.name || '';

    const docCreationStr = formatDobDdMmYyyy(detail.dateOfCreation);
    const dobStr = formatDobDdMmYyyy(detail.dob);
    const rawHusbDobStr = formatDobDdMmYyyy(detail.husbandDob);
    const partnerDobStr = rawHusbDobStr && rawHusbDobStr !== docCreationStr ? rawHusbDobStr : '';

    const savedPg = String(raw.PatParentGuardian ?? '').trim() || readParentGuardianOverride(patId);

    return {
      name: (detail.name || '').trim(),
      partner: (detail.husbandName || '').trim(),
      uhid: `IVF${patId}`,
      age: calcAgeDisplay(detail.age, detail.dob),
      aadhar: (detail.aadhar || '').trim(),
      maleAadhar: (detail.husbandAadhar || '').trim(),
      dob: dobStr,
      mobile: (detail.mobile || detail.phone || '').trim(),
      email: (detail.email || '').trim(),
      address: combineAddressAndCity(detail.address, detail.city),
      city: (detail.city || '').trim(),
      registrationNo: (detail.refNo || '').trim(),
      diagnosis: diagName,
      referredBy: refName,
      parentGuardian: savedPg,
      partnerAge: calcAgeDisplay(detail.husbandAge, partnerDobStr ? detail.husbandDob : null),
      partnerDob: partnerDobStr,
      maritalStatus: detail.maritalStatus || 'Married',
      doctorName: docName,
      satelliteId: Number(detail.satId || raw.SatId || 0),
    };
  } catch {
    return {
      ...empty,
      uhid: `IVF${patId}`,
      parentGuardian: readParentGuardianOverride(patId),
    };
  }
}

export async function savePatientParentGuardian(patId: number, parentGuardian: string): Promise<boolean> {
  if (!patId) return false;
  writeParentGuardianOverride(patId, parentGuardian);
  if (!isDbConfigured()) return true;
  try {
    await executeText(
      `UPDATE PatientMaster SET PatParentGuardian = @Val WHERE PatID = @PatID`,
      [
        { name: '@Val', value: parentGuardian.trim() },
        { name: '@PatID', value: patId },
      ]
    );
  } catch {
    // Saved in local override JSON even if SQL role restricts direct UPDATE
  }
  return true;
}

function inferIvfPresetId(cat: string): string {
  const c = (cat || '').toLowerCase();
  if (c.includes('donor') && c.includes('oocyte') && c.includes('thaw') && c.includes('donor')) return '10';
  if (c.includes('donor') && c.includes('oocyte') && c.includes('thaw')) return '11';
  if (c.includes('recipient')) return '9';
  if (c.includes('donor') && c.includes('oocyte') && c.includes('freez')) return '8';
  if (c.includes('donor') && c.includes('oocyte')) return '7';
  if (c.includes('oocyte') && c.includes('thaw') && c.includes('donor')) return '6';
  if (c.includes('oocyte') && c.includes('thaw')) return '5';
  if (c.includes('oocyte') && c.includes('freez')) return '4';
  if (c.includes('fet') || (c.includes('frozen') && c.includes('embryo'))) return '3';
  if (c.includes('freeze all')) return '2';
  return '1';
}

function addIfExists(list: string[], relPath: string) {
  const full = path.join(consentFormsRoot(), relPath.replace(/\//g, path.sep));
  if (fs.existsSync(full) && !list.includes(relPath)) list.push(relPath);
}

export async function searchConsentPatients({
  search = '',
  mode = 'uhid',
  satelliteId = 0,
}: {
  search?: string;
  mode?: 'uhid' | 'name' | 'mobile' | 'registration';
  satelliteId?: number;
}) {
  const term = search.trim();
  const sat = Number(satelliteId) || 1;
  let all: Array<{
    id: number;
    uhid: string;
    name: string;
    partner: string;
    age: string | number | null;
    mobile: string;
    phone: string;
    aadhar: string;
    registrationNo?: string;
    satelliteId: number;
  }> = [];

  if (mode === 'uhid' && term) {
    const digits = term.toUpperCase().startsWith('IVF') ? term.slice(3).trim() : term;
    if (/^\d+$/.test(digits)) {
      try {
        const direct = await masterService.getPatientById(Number(digits));
        if (direct) {
          return [
            {
              id: direct.id,
              uhid: `IVF${direct.id}`,
              name: direct.name,
              partner: direct.husbandName,
              age: direct.age || '',
              mobile: direct.mobile || direct.phone || '',
              aadhar: direct.aadhar,
              registrationNo: direct.refNo || '',
              satelliteId: Number(direct.satId || sat),
            },
          ];
        }
      } catch {
        // continue to full patient list
      }
    }
  }

  try {
    const rows = await masterService.listPatients({ satId: satelliteId > 0 ? sat : 0 });
    all = rows.map((p) => ({
      id: p.id,
      uhid: `IVF${p.id}`,
      name: p.name,
      partner: p.husbandName || '',
      age: '',
      mobile: p.mobile || '',
      phone: p.mobile || '',
      aadhar: p.aadhar || '',
      registrationNo: p.refNo || '',
      satelliteId: Number(p.satId || sat),
    }));
  } catch {
    try {
      const listed = await patientService.listPatientsBySatellite(sat);
      all = listed.map((p) => ({
        id: p.id,
        uhid: p.uhid || `IVF${p.id}`,
        name: p.name,
        partner: p.partner || '',
        age: p.age ?? '',
        mobile: p.mobile || '',
        phone: p.mobile || '',
        aadhar: p.aadhar || '',
        registrationNo: p.uhid || '',
        satelliteId: Number(p.satelliteId ?? sat),
      }));
    } catch {
      const demo = getDemoPatients(String(sat), term);
      all = demo.map((p) => ({
        id: p.id,
        uhid: p.uhid || `IVF${p.id}`,
        name: p.name,
        partner: p.partner || '',
        age: p.age ?? '',
        mobile: p.mobile || '',
        phone: p.mobile || '',
        aadhar: p.aadhar || '',
        registrationNo: p.uhid || '',
        satelliteId: Number(p.satelliteId ?? sat),
      }));
    }
  }

  const lower = term.toLowerCase();
  if (!term) return all.slice(0, 30);
  if (mode === 'uhid') {
    const digits = term.toUpperCase().startsWith('IVF') ? term.slice(3).trim() : term;
    return all.filter(
      (p) =>
        p.uhid.toLowerCase().includes(lower) ||
        `ivf${p.id}` === lower ||
        String(p.id) === digits
    );
  }
  if (mode === 'mobile') {
    return all.filter((p) => (p.mobile || p.phone || '').toLowerCase().includes(lower));
  }
  if (mode === 'registration') {
    return all.filter((p) => (p.registrationNo || p.uhid || '').toLowerCase().includes(lower));
  }
  return all.filter(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      (p.partner && p.partner.toLowerCase().includes(lower))
  );
}

export async function getPatientConsentContext({ patId, satId }: { patId: number; satId: number }) {
  const identity = await loadConsentIdentity(Number(patId));

  let fallbackPatient: {
    id: number;
    name: string;
    partner: string;
    age: number | string;
    aadhar: string;
    mobile: string;
    email: string;
    address: string;
    city: string;
    category: string;
    satelliteId: number;
  } | null = null;

  if (!identity.name) {
    try {
      const found =
        (await patientService.getPatientById(Number(patId), Number(satId))) ||
        (!satId ? await patientService.getPatientById(Number(patId), 1) : null);
      if (found) {
        fallbackPatient = {
          id: found.id,
          name: found.name,
          partner: found.partner,
          age: found.age ?? '',
          aadhar: found.aadhar,
          mobile: found.mobile,
          email: found.email,
          address: found.address,
          city: found.city,
          category: found.category,
          satelliteId: Number(found.satelliteId ?? satId ?? 0),
        };
      }
    } catch {
      // ignore if restricted
    }
  }

  if (!identity.name && !fallbackPatient) return null;

  const resolvedSatId = Number(identity.satelliteId || fallbackPatient?.satelliteId || satId || 1);

  const savedCycles: ConsentSavedCycle[] = [];
  const cycles: Array<{ cycleId: string; id: string; date: unknown; type: string }> = [];

  if (isDbConfigured()) {
    try {
      const result = await executeDRL<Record<string, unknown>>(
        'spCycOutComeExtDRL',
        buildParams('@PatID,@SatID,@QueryIndex,@UserId', [Number(patId), resolvedSatId, 1, 0])
      );
      const ivfRows = [...(result.recordset || [])].sort((a, b) => {
        const da = new Date(String(a.CycODate ?? a.CycODateOfCreation ?? 0)).getTime() || 0;
        const db = new Date(String(b.CycODate ?? b.CycODateOfCreation ?? 0)).getTime() || 0;
        if (db !== da) return db - da;
        return Number(b.CycOID ?? 0) - Number(a.CycOID ?? 0);
      });

      for (const row of ivfRows.slice(0, 20)) {
        const cid = String(row.CycID ?? row.CycleID ?? '').trim();
        if (!cid) continue;
        const dateVal = row.CycODate ?? row.CycODateOfCreation ?? row.CycDateOfCreation ?? row.CycDate ?? null;
        const cat = String(row.CycOType ?? row.CycType ?? row.CycleType ?? 'IVF Cycle').trim() || 'IVF Cycle';
        const dtStr = formatDateDdMmmYyyy(dateVal);
        cycles.push({ cycleId: cid, id: cid, date: dateVal, type: cat });

        const extra: string[] = [];
        addIfExists(extra, 'IVF/H. Miscellaneous/1.Monitoring Chart Beige.docx');
        if (cat.toLowerCase().includes('fet') || cat.toLowerCase().includes('frozen')) {
          addIfExists(extra, 'IVF/H. Miscellaneous/8.1st Thaw Details of Frozen Embryos Light Violet.docx');
        }
        savedCycles.push({
          module: 'IVF',
          cycleId: cid,
          cycleDate: dtStr,
          categoryDisplay: cat,
          displayText: `[IVF] ${cid}${dtStr ? ` - ${dtStr}` : ''} (${cat})`,
          presetId: inferIvfPresetId(cat),
          extraFormPaths: extra,
        });
      }
    } catch {
      // keep empty
    }

    try {
      const iuiRes = await executeDRL<Record<string, unknown>>(
        'spIUIOutComeExtDRL',
        buildParams('@PatID,@SatID,@QueryIndex,@UserId', [Number(patId), resolvedSatId, 1, 0])
      );
      for (const row of (iuiRes.recordset || []).slice(0, 20)) {
        const iid = String(row.IUIID ?? '').trim();
        if (!iid) continue;
        const ind = String(row.Indication ?? 'IUI').trim();
        const dtStr = formatDateDdMmmYyyy(row.IUIODateOfCreation ?? row.IUIODate);
        const isDonor = ind.toLowerCase().includes('donor');
        const extra: string[] = [];
        addIfExists(
          extra,
          isDonor ? 'IUI/IUI FORMS/ART ACT 2022 FORM 8 D IUI.docx' : 'IUI/IUI FORMS/ART ACT 2022 FORM 7 SELF IUI.docx'
        );
        savedCycles.push({
          module: 'IUI',
          cycleId: iid,
          cycleDate: dtStr,
          categoryDisplay: ind,
          displayText: `[IUI] ${iid}${dtStr ? ` - ${dtStr}` : ''} (${ind})`,
          presetId: '',
          extraFormPaths: extra,
        });
      }
    } catch {
      // keep empty
    }
  }

  const clinic = clinicProfile();

  return {
    patient: {
      id: Number(patId),
      name: identity.name || fallbackPatient?.name || '',
      partner: identity.partner || fallbackPatient?.partner || '',
      uhid: identity.uhid || `IVF${patId}`,
      age: identity.age || fallbackPatient?.age || '',
      aadhar: identity.aadhar || fallbackPatient?.aadhar || '',
      maleAadhar: identity.maleAadhar,
      mobile: identity.mobile || fallbackPatient?.mobile || '',
      email: identity.email || fallbackPatient?.email || '',
      address: identity.address || fallbackPatient?.address || '',
      city: identity.city || fallbackPatient?.city || '',
      category: fallbackPatient?.category || '',
      satelliteId: resolvedSatId,
      dob: identity.dob,
      registrationNo: identity.registrationNo,
      diagnosis: identity.diagnosis,
      referredBy: identity.referredBy || clinic.consultant1,
      parentGuardian: identity.parentGuardian,
      partnerAge: identity.partnerAge,
      partnerDob: identity.partnerDob,
      maritalStatus: identity.maritalStatus,
      doctor: clinic.doctorConsentForms || identity.doctorName || clinic.consultant1,
    },
    cycles,
    savedCycles,
    clinic,
  };
}

export function listRecentConsentBooks(): ConsentRecentBook[] {
  const list = readJsonFile<ConsentRecentBook[]>(resolveDataFileForRead('consent-recent-books.json'), []);
  return list
    .filter((b) => {
      const name = path.basename(b.fileName);
      return (
        fs.existsSync(path.join(consentBooksDir(), name)) ||
        fs.existsSync(path.join(bundledDataDir(), 'consent-books', name))
      );
    })
    .slice(0, 20);
}

export function recordConsentBookHistory(entry: ConsentRecentBook) {
  const list = listRecentConsentBooks();
  const next = [entry, ...list.filter((b) => b.fileName !== entry.fileName)].slice(0, 20);
  try {
    fs.writeFileSync(recentBooksPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
  return next;
}

export async function logConsentDownloadAudit(params: {
  actionType: 'Generate' | 'Preview' | 'Print' | 'Download';
  patientId: number;
  uhid: string;
  pdfName: string;
  pdfPath: string;
  consentIds: string;
  formCount: number;
  pageCount: number;
  userId?: number;
  userName?: string;
  roleName?: string;
}) {
  if (!isDbConfigured()) return;
  try {
    const now = new Date();
    await executeDRL('SaveConsentDownloadLog', [
      { name: '@PatientID', value: params.patientId },
      { name: '@UHID', value: params.uhid },
      { name: '@ConsentIDs', value: params.consentIds },
      { name: '@GeneratedPDFName', value: params.pdfName },
      { name: '@PdfPath', value: params.pdfPath },
      { name: '@VersionNo', value: 1 },
      { name: '@ParentLogID', value: null },
      { name: '@GeneratedDate', value: now },
      { name: '@DownloadedDate', value: params.actionType === 'Download' ? now : null },
      { name: '@DownloadedByUserID', value: params.userId || 1 },
      { name: '@Username', value: params.userName || 'Dr. Admin' },
      { name: '@RoleName', value: params.roleName || 'Administrator' },
      { name: '@MachineIP', value: '127.0.0.1' },
      { name: '@MachineName', value: 'FERTITRACE' },
      { name: '@Browser', value: 'NextJS' },
      { name: '@ClinicID', value: 1 },
      { name: '@ActionType', value: params.actionType },
      { name: '@FormCount', value: params.formCount },
      { name: '@PageCount', value: params.pageCount },
    ]);
  } catch {
    // Non-blocking audit
  }
}
