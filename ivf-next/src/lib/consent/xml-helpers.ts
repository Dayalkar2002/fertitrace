import fs from 'fs';
import path from 'path';
import type { ConsentClinicProfile } from '@/lib/services-server/consent.service';
import type { ConsentCycleData } from './cycle-data';

/**
 * Resolves the root folder containing consent form templates (IVF/ and IUI/).
 * Prefers CONSENT_FORMS_ROOT env override, then bundled data/ConsentForms, then legacy D:\smart\ConsentForms.
 */
export function consentFormsRoot(): string {
  const envRoot = process.env.CONSENT_FORMS_ROOT?.trim();
  if (envRoot) return envRoot;

  const candidates = [
    path.join(process.cwd(), 'data', 'ConsentForms'),
    path.join(process.cwd(), 'ivf-next', 'data', 'ConsentForms'),
    'D:\\smart\\ConsentForms',
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

export interface ConsentFillFields {
  patientName: string;
  partnerName: string;
  uhid: string;
  age: string;
  dob: string;
  femaleAadhar: string;
  maleAadhar: string;
  mobile: string;
  email: string;
  address: string;
  registrationNo: string;
  diagnosis: string;
  cycleNo: string;
  consentDate: string;
  referredBy: string;
  parentGuardian?: string;
  independentCounsellor?: string;
  doctor?: string;
  partnerAge?: string;
  partnerDob?: string;
  category?: string;
  patientType?: string;
  strictCycleSelection?: boolean;
  cycleData?: ConsentCycleData | null;
}

export function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#38;/g, '&');
}

export function escapeXml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function normalizePlainText(innerXml: string): string {
  if (!innerXml) return '';
  const stripped = innerXml.replace(/<[^>]+>/g, '');
  return decodeXml(stripped)
    .replace(/[\r\n\u0007]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function paragraphPlainText(paragraphXml: string): string {
  const texts = [...paragraphXml.matchAll(/<w:t(\s[^>]*)?>([^<]*)<\/w:t>/g)];
  if (texts.length === 0) return '';
  return decodeXml(texts.map((match) => match[2]).join(''))
    .replace(/\s+/g, ' ')
    .trim();
}

export function rewriteParagraphPlainText(paragraphXml: string, filled: string): string {
  let used = false;
  return paragraphXml.replace(/<w:t(\s[^>]*)?>([^<]*)<\/w:t>/g, (_node, attrs) => {
    if (used) return `<w:t${attrs || ''}></w:t>`;
    used = true;
    const attrOut = attrs && /xml:space=/.test(attrs) ? attrs : `${attrs || ''} xml:space="preserve"`;
    return `<w:t${attrOut}>${escapeXml(filled)}</w:t>`;
  });
}

export function rebuildParagraphInner(inner: string, escapedPlainText: string): string {
  if (!inner) return `<w:r><w:t xml:space="preserve">${escapedPlainText}</w:t></w:r>`;
  const pPrMatch = inner.match(/<w:pPr[\s\S]*?<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[0] : '';
  const rPrMatch = inner.match(/<w:r\b[^>]*>(\s*<w:rPr[\s\S]*?<\/w:rPr>)/);
  const runProps = rPrMatch ? rPrMatch[1] : '';
  return `${pPr}<w:r>${runProps}<w:t xml:space="preserve">${escapedPlainText}</w:t></w:r>`;
}

export function rebuildWholeParagraph(paragraphXml: string, escapedPlainText: string): string {
  const openEnd = paragraphXml.indexOf('>') + 1;
  const closeIdx = paragraphXml.lastIndexOf('</w:p>');
  if (openEnd <= 0 || closeIdx < openEnd) return paragraphXml;
  const open = paragraphXml.slice(0, openEnd);
  const inner = paragraphXml.slice(openEnd, closeIdx);
  return `${open}${rebuildParagraphInner(inner, escapedPlainText)}</w:p>`;
}

export const TNR_12_FONTS =
  '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/>';
export const TNR_11_FONTS =
  '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/>';
export const TNR_10_FONTS =
  '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="20"/><w:szCs w:val="20"/>';

export function docPPr(
  rFonts: string,
  jc: string | null,
  before: number,
  after: number,
  line: number,
  extraXml = ''
): string {
  const jcXml = jc ? `<w:jc w:val="${jc}"/>` : '';
  return `<w:pPr><w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>${jcXml}<w:rPr>${rFonts}</w:rPr>${extraXml}</w:pPr>`;
}

export function docRun(rFonts: string, text: string, bold = false, underline = false): string {
  const weight = bold ? '<w:b/><w:bCs/>' : '';
  const u = underline ? '<w:u w:val="single"/>' : '';
  return `<w:r><w:rPr>${rFonts}${weight}${u}</w:rPr><w:t xml:space="preserve">${escapeXml(text || '')}</w:t></w:r>`;
}

export function docPara(pPr: string, inner: string): string {
  return `<w:p>${pPr}${inner}</w:p>`;
}

export function tightenParagraph(paragraphXml: string): string {
  if (!paragraphXml) return '';
  const plain = paragraphPlainText(paragraphXml);
  return rebuildWholeParagraph(paragraphXml, escapeXml(plain));
}

export function normalizeAddress(address: string): string {
  if (!address || !address.trim()) return '';
  const rawParts = address.split(',').map((p) => p.trim().replace(/\s{2,}/g, ' ')).filter(Boolean);
  const tokens: string[] = [];
  for (const part of rawParts) {
    const idx = tokens.findIndex((t) => t.toLowerCase() === part.toLowerCase());
    if (idx >= 0) {
      if (/^[A-Z]/.test(part) && !/^[A-Z]/.test(tokens[idx])) {
        tokens[idx] = part;
      }
    } else {
      tokens.push(part);
    }
  }
  return tokens.length > 0 ? tokens.join(', ') : address.trim().replace(/\s{2,}/g, ' ');
}

export function splitAddress(address: string): { line1: string; line2: string; city: string } {
  const norm = normalizeAddress(address);
  if (!norm) return { line1: '', line2: '', city: '' };
  const parts = norm.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 1) return { line1: parts[0], line2: '', city: '' };
  if (parts.length === 2) return { line1: parts[0], line2: '', city: parts[1] };
  return {
    line1: parts.slice(0, Math.ceil(parts.length / 2)).join(', '),
    line2: parts.slice(Math.ceil(parts.length / 2), parts.length - 1).join(', '),
    city: parts[parts.length - 1],
  };
}

export function normalizeAgeYears(rawAge: string): string {
  const s = (rawAge || '').trim().replace(/\s*(?:years?|yrs?)\.?\s*$/i, '').trim();
  if (!s || s === '0') return '';
  return `${s} Years`;
}

export function compactDob(value: string): string {
  const v = (value || '').trim();
  if (!v) return '';
  const m = v.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const dt = new Date(v);
  if (!Number.isNaN(dt.getTime()) && dt.getFullYear() > 1905) {
    return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
  }
  return v;
}

export function formatConsentDate(value: string): string {
  const v = (value || '').trim();
  if (!v) {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  }
  const dmy = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const mmm = v.match(/^(\d{1,2})[-/\s]([A-Za-z]{3})[-/\s](\d{4})$/);
  if (mmm && months[mmm[2].toLowerCase()]) {
    return `${mmm[1].padStart(2, '0')}/${months[mmm[2].toLowerCase()]}/${mmm[3]}`;
  }
  return v;
}

export function resolveDoctorWithoutTitle(fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const candidates = [fields.doctor, clinic.doctorConsentForms, fields.referredBy, clinic.consultant1, clinic.consultant2];
  for (const raw of candidates) {
    let d = (raw || '').trim();
    if (!d || d === '-') continue;
    d = d.replace(/^(Dr\.?\s*|Doctor\.?\s*)+/i, '').trim();
    if (d && d !== '-') return d;
  }
  return '';
}

export function resolveDoctorWithTitle(fields: ConsentFillFields, clinic: ConsentClinicProfile): string {
  const bare = resolveDoctorWithoutTitle(fields, clinic);
  return bare ? `Dr. ${bare}` : '';
}

export function resolvePatientHonorific(name: string): string {
  const lower = (name || '').trim().toLowerCase();
  if (lower.startsWith('mr.') || lower.startsWith('mr ')) return 'Mr.';
  if (lower.startsWith('ms.') || lower.startsWith('ms ')) return 'Ms.';
  return 'Mrs.';
}

export function buildPatientNameWithHonorific(name: string): string {
  const n = (name || '').trim();
  if (!n) return '';
  if (/^(Mrs\.|Ms\.|Mr\.|Miss|Dr\.)\s+/i.test(n)) return n;
  return `${resolvePatientHonorific(n)} ${n}`;
}

export function getWitnessParts(clinic: ConsentClinicProfile): { witnessName: string; witnessAddress: string } {
  let witnessName = (clinic.witnessName || '').trim();
  let witnessAddress = (clinic.witnessAddress || '').replace(/^[:\s]+/, '').trim();
  if (witnessName && !witnessAddress && witnessName.includes(',')) {
    const idx = witnessName.indexOf(',');
    witnessAddress = witnessName.slice(idx + 1).trim();
    witnessName = witnessName.slice(0, idx).trim();
  }
  return { witnessName: formatWitnessDisplayName(witnessName), witnessAddress };
}

export function formatWitnessDisplayName(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^Mr\.\/Mrs\.\/Ms\s*:/i.test(trimmed)) {
    return trimmed.replace(/^Mr\.\/Mrs\.\/Ms\s*:\s*/i, 'Mrs. ').trim();
  }
  return trimmed;
}

export function buildWitnessNameAndAddress(clinic: ConsentClinicProfile): string {
  const { witnessName, witnessAddress } = getWitnessParts(clinic);
  return [witnessName, witnessAddress].filter(Boolean).join(', ');
}

export function buildClinicNameAddress(clinic: ConsentClinicProfile): string {
  return [clinic.name, clinic.address].map((s) => (s || '').trim()).filter(Boolean).join(', ');
}

export function buildNameAddress(name: string, address: string): string {
  const n = (name || '').trim();
  const a = normalizeAddress(address);
  if (!n) return a;
  if (!a) return n;
  return `${n} (${a})`;
}

export function buildIndoorSmartUhidLine(fields: ConsentFillFields): string {
  const smart = (fields.uhid || '').trim();
  const indoor = (fields.registrationNo || '').trim();
  if (smart && indoor && smart.toLowerCase() !== indoor.toLowerCase()) {
    return `smART: ${smart} / UHID: ${indoor}`;
  }
  return smart || indoor;
}

export function buildCoupleSignatureLine(fields: ConsentFillFields): string {
  if (fields.partnerName && fields.patientName) {
    return `${fields.partnerName.trim()} (Husband) / ${fields.patientName.trim()} (Wife)`;
  }
  return (fields.patientName || fields.partnerName || '').trim();
}

export function paragraphIsLabelOnly(plain: string, label: string): boolean {
  if (!plain || !label) return false;
  const p = plain.trim();
  const l = label.trim();
  if (l.toLowerCase().startsWith('date') && !l.toLowerCase().startsWith('date of birth') && /birth/i.test(p)) {
    return false;
  }
  if (p.toLowerCase() === l.toLowerCase()) return true;
  const escaped = l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}[:.\\s_\\u00A0\\u2026-]*$`, 'i');
  return re.test(p);
}

export function buildModuleLabelRules(fields: ConsentFillFields, clinic: ConsentClinicProfile): Array<[string, string]> {
  const clinicNameAddress = buildClinicNameAddress(clinic);
  const coupleSig = buildCoupleSignatureLine(fields);
  const addr = normalizeAddress(fields.address);
  const dob = compactDob(fields.dob);
  const date = formatConsentDate(fields.consentDate);
  const indoor = buildIndoorSmartUhidLine(fields);
  const patientLine = buildNameAddress(fields.patientName, fields.address);
  const husbandLine = buildNameAddress(fields.partnerName, fields.address);
  const doctorWithClinic = [resolveDoctorWithTitle(fields, clinic), clinicNameAddress].filter(Boolean).join(' ');

  const rules: Array<[string, string]> = [
    ['Name of Female/wife/woman', fields.patientName],
    ['Name of Female/wife/ woman', fields.patientName],
    ['Name of Female', fields.patientName],
    ['Name of Male/Husband/man', fields.partnerName],
    ['Name of Male/Husband /man', fields.partnerName],
    ['Name of Male', fields.partnerName],
    ['Name and address of clinic', clinicNameAddress],
    ['Art Registration Number', clinic.artRegNo],
    ['Art R egistration N umber', clinic.artRegNo],
    ['ART Registration Number', clinic.artRegNo],
    ['ART Registration of Clinic No.', clinic.artRegNo],
    ['Pcpndt Registration Number', clinic.pcpndtRegNo],
    ['PCPNDT Registration Number', clinic.pcpndtRegNo],
    ['PCPNDT Registration of the Clinic No.', clinic.pcpndtRegNo],
    ['Name and Signature of the couple (husband and wife) or Woman', coupleSig],
    ['Name, address and signature:', husbandLine],
    ['Name and address of the ART clinic', clinicNameAddress],
    ['Name and address of ART clinic', clinicNameAddress],
    ['Name and address of Genetic Counselling centre.', clinicNameAddress],
    ['1. Name and address of Genetic Counselling centre.', clinicNameAddress],
    ['Parent / Guardian', fields.parentGuardian || ''],
    ['Parent/Guardian', fields.parentGuardian || ''],
    ["Husband's/Father's name:", fields.partnerName],
    ["Husband's/Father's name", fields.partnerName],
    ['Adhar card Male/Husband/man', fields.maleAadhar],
    ['Aadhar card Male/Husband/man', fields.maleAadhar],
    ['Adhar card Female/wife/woman', fields.femaleAadhar],
    ['Aadhar card Female/wife/woman', fields.femaleAadhar],
    ['Consultant Name', fields.referredBy || clinic.consultant1],
    ['Consultant 1 Registration No.', clinic.consultant1Reg],
    ['Consultant 1 Registration No', clinic.consultant1Reg],
    ['Consultant 2 Registration No.', clinic.consultant2Reg],
    ['Consultant 2 Registration No', clinic.consultant2Reg],
    ['Consultant 1', clinic.consultant1],
    ['Consultant 2', clinic.consultant2],
    ['Consultant Address', clinic.consultantAddress],
    ['Consultant Registration No.', clinic.consultantReg],
    ['Residence Address', addr],
    ['Registration No.', fields.registrationNo],
    ['UHID', fields.uhid],
    ['Dated:', date],
    ['Date of Birth (DD-MM-YYYY):', dob],
    ['Date of Birth (DD-MM-YYYY)', dob],
    ['Date of Birth', dob],
    ['Name and address of commissioning woman', patientLine],
    ['Type of Facility:', clinic.facilityType],
    ['Type of Facility', clinic.facilityType],
    ['Clinic Address:', clinic.address],
    ['Clinic Address', clinic.address],
    ['Name(s) and address(es) of patient', patientLine],
    ['Name, address and signature (Husband)', husbandLine],
    ['Age (in years)', fields.age],
    ['Age', fields.age],
    ['Mobile No', fields.mobile],
    ['Mobile Number', fields.mobile],
    ['Mobile', fields.mobile],
    ['Email ID', fields.email],
    ['Email', fields.email],
    ['Diagnosis', fields.diagnosis],
    ['Cycle Number', fields.cycleNo],
    ['Cycle No', fields.cycleNo],
    ['Cycle Id', fields.cycleNo],
    ['Cycle ID', fields.cycleNo],
    ['INDOOR NO / smART NO', indoor],
    ['INDOOR NO / smART No', indoor],
    ['smART NO', fields.uhid],
    ['smART No', fields.uhid],
    ['Name of the Patient', fields.patientName],
    ['Name of the patient', fields.patientName],
    ['Patient Full Name', fields.patientName],
    ['Patient name', fields.patientName],
    ['Patient Name', fields.patientName],
    ['Husband/Partner Name', fields.partnerName],
    ['Husband name', fields.partnerName],
    ['Wife name', fields.patientName],
    ['Patient Adhar Card number', fields.femaleAadhar],
    ['Patient Aadhar Card number', fields.femaleAadhar],
    ['Husband/Partner Adhar Card number', fields.maleAadhar],
    ['Husband/Partner Aadhar Card number', fields.maleAadhar],
    ['Name and Signature of the Doctor Name and Address of the ART Clinic', doctorWithClinic],
    ['Name and Signature of the Doctor', resolveDoctorWithTitle(fields, clinic)],
    ['Witness Name and Address:', buildWitnessNameAndAddress(clinic)],
  ];

  return rules.filter(([, val]) => Boolean(val && val.trim()));
}

export function normalizePageMargins(xml: string): string {
  if (!xml) return xml;
  return xml.replace(
    /<w:pgMar\b[^>]*\/>/g,
    '<w:pgMar w:top="1440" w:right="1083" w:bottom="1440" w:left="1083" w:header="720" w:footer="720" w:gutter="0"/>'
  );
}

/**
 * Bolds filled patient/clinic/cycle values inside non-bold runs while preserving existing formatting.
 * Mirrors smart ConsentDocxOpenXmlFill.ApplyBoldToFilledValues.
 */
export function applyBoldToFilledValues(
  xml: string,
  fields: ConsentFillFields,
  clinic: ConsentClinicProfile
): string {
  if (!xml) return xml;
  const isForm6 =
    (/\bFORM\s*6\b/i.test(xml) || /I\/We have requested the clinic/i.test(xml)) &&
    /Consent Form to be Signed by the Couple or Woman/i.test(xml);

  const doctorRaw = (fields.doctor || '').trim();
  const resolvedDoc = resolveDoctorWithTitle(fields, clinic);
  const clinicStr = buildClinicNameAddress(clinic);
  const witness = buildWitnessNameAndAddress(clinic);
  const { witnessName, witnessAddress } = getWitnessParts(clinic);

  const rawValues = [
    fields.patientName,
    fields.partnerName,
    fields.uhid,
    fields.registrationNo,
    normalizeAddress(fields.address),
    fields.mobile,
    fields.email,
    fields.diagnosis,
    fields.cycleNo,
    compactDob(fields.dob),
    compactDob(fields.partnerDob || ''),
    fields.femaleAadhar,
    fields.maleAadhar,
    fields.parentGuardian || '',
    fields.independentCounsellor || clinic.independentCounsellor || '',
    fields.referredBy || '',
    clinicStr,
    clinic.name,
    clinic.address,
    clinic.artRegNo,
    clinic.pcpndtRegNo,
    clinic.consultant1,
    clinic.consultant2,
    clinic.consultantReg,
    witness,
    witnessName,
    witnessAddress,
    formatConsentDate(fields.consentDate),
    ...(isForm6 ? [] : [doctorRaw, resolvedDoc]),
  ];

  const seen = new Set<string>();
  const values: string[] = [];
  for (const v of rawValues) {
    const t = (v || '').trim();
    if (t.length < 3) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    if (isForm6 && (key === doctorRaw.toLowerCase() || key === resolvedDoc.toLowerCase())) continue;
    seen.add(key);
    values.push(t);
  }
  values.sort((a, b) => b.length - a.length);
  if (!values.length) return xml;

  return xml.replace(/<w:r\b([^>]*)>([\s\S]*?)<\/w:r>/g, (fullRun, rAttrs: string, inner: string) => {
    if (/<w:drawing|<w:pict|<w:tab|<w:br|<w:b\s*\/>|<w:b\s+|<w:b>|<w:bCs\s*\/>/i.test(inner)) {
      return fullRun;
    }
    const textMatches = [...inner.matchAll(/<w:t(\s+xml:space="preserve")?>([\s\S]*?)<\/w:t>/g)];
    if (!textMatches.length) return fullRun;

    const plain = textMatches.map((m) => decodeXml(m[2])).join('');
    if (!plain.trim() || plain.length < 3) return fullRun;

    const plainLower = plain.toLowerCase();
    const spans: Array<[number, number]> = [];
    for (const v of values) {
      const vl = v.toLowerCase();
      let start = 0;
      while (start < plainLower.length) {
        const idx = plainLower.indexOf(vl, start);
        if (idx < 0) break;
        const end = idx + v.length;
        if (!spans.some(([s, e]) => idx < e && end > s)) {
          spans.push([idx, end]);
        }
        start = end;
      }
    }
    if (!spans.length) return fullRun;
    spans.sort((a, b) => a[0] - b[0]);

    const rPrMatch = inner.match(/<w:rPr[\s\S]*?<\/w:rPr>/i);
    const baseRPr = rPrMatch
      ? rPrMatch[0].replace(/<w:b\s*\/>|<w:b>[\s\S]*?<\/w:b>|<w:bCs\s*\/>/gi, '')
      : '';
    const boldRPr = !baseRPr
      ? '<w:rPr><w:b/></w:rPr>'
      : /<w:b/i.test(baseRPr)
      ? baseRPr
      : baseRPr.replace(/<\/w:rPr>/i, '<w:b/></w:rPr>');

    let out = '';
    let pos = 0;
    for (const [s, e] of spans) {
      if (s > pos) {
        out += `<w:r${rAttrs}>${baseRPr}<w:t xml:space="preserve">${escapeXml(plain.slice(pos, s))}</w:t></w:r>`;
      }
      out += `<w:r${rAttrs}>${boldRPr}<w:t xml:space="preserve">${escapeXml(plain.slice(s, e))}</w:t></w:r>`;
      pos = e;
    }
    if (pos < plain.length) {
      out += `<w:r${rAttrs}>${baseRPr}<w:t xml:space="preserve">${escapeXml(plain.slice(pos))}</w:t></w:r>`;
    }
    return out;
  });
}
